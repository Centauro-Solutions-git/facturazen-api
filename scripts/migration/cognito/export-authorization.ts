/**
 * export-authorization.ts — Verificación de autorización previa a la exportación CSV.
 *
 * Funciones exportadas:
 *
 *   loadAndVerifyPlan(planPath, currentValidated)
 *     Carga el plan desde disco y verifica integridad en dos pasos:
 *     A) digest interno del archivo vs planDigest declarado.
 *     B) consistencia con el estado actual de MongoDB.
 *
 *   createApproval(approvalPath, planDigest, approvedMongoIds, approvedBy)
 *     Escribe el archivo de aprobación operativa (0o600). El operador lo
 *     firma con su identificador. Falla si el archivo ya existe.
 *
 *   loadAndVerifyApproval(approvalPath, planDigest)
 *     Carga el archivo de aprobación y verifica:
 *     - planDigest coincide con el del plan verificado.
 *     - approvedMongoIds no está vacío.
 *     - approvedBy y approvedAt son strings no vacíos.
 *
 *   verifyBatchExact(approvedMongoIds, planEntries)
 *     Verifica que el subconjunto aprobado sea válido (ELIGIBLE, sin
 *     DUPLICATE_EMAIL, usernames únicos). Permite subconjuntos del total.
 *
 *   authorizeAndExport(planPath, approvalPath, validatedUsers, exportOptions, confirmedMongoIds?)
 *     Función coordinadora única para exportación real. Ejecuta en secuencia:
 *     1. loadAndVerifyPlan  — integridad del plan + consistencia MongoDB.
 *     2. loadAndVerifyApproval — aprobación operativa vinculada al planDigest.
 *     3. verifyBatchExact   — lote aprobado ⊆ ELIGIBLE del plan.
 *     3b. verifyConfirmedBatch — si se provee confirmedMongoIds, identidad exacta.
 *     4. exportCognitoCsv   — genera artefactos con el plan verificado.
 *
 * No accede a MongoDB ni a Cognito directamente.
 * No contiene hashes de contraseñas en ningún output.
 */
import { writeFileSync, readFileSync, statSync, lstatSync } from 'node:fs';
import type {
  ApprovalFile,
  ApprovedPlanFile,
  EmailVerificationAttestation,
  FullPlanEntry,
  ValidatedUser,
} from './models.js';
import { computePlanDigest, verifyPlanConsistency } from './migration-plan.js';
import type { ExportOptions, ExportResult } from './export-cognito-csv.js';
import { exportCognitoCsv } from './export-cognito-csv.js';

// ─── Carga estructural del plan (solo Paso A — sin consistencia MongoDB) ─────

/**
 * Carga el plan desde disco y verifica únicamente su integridad interna
 * (Paso A: digest recalculado == planDigest declarado).
 *
 * No verifica consistencia con MongoDB (Paso B). Se usa en el CLI para
 * obtener planId y planDigest antes de conectar a MongoDB, de modo que
 * la confirmación interactiva muestre datos reales verificados.
 *
 * @param planPath Ruta al archivo JSON del plan.
 */
export function loadPlanStructure(planPath: string): LoadPlanResult {
  let raw: string;
  try {
    raw = readFileSync(planPath, 'utf-8');
  } catch {
    return { ok: false, reason: `No se pudo leer el archivo del plan: ${planPath}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, reason: 'El archivo del plan no es JSON válido.' };
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>)['planId'] !== 'string' ||
    typeof (parsed as Record<string, unknown>)['planDigest'] !== 'string' ||
    !Array.isArray((parsed as Record<string, unknown>)['entries'])
  ) {
    return {
      ok: false,
      reason: 'El archivo del plan no tiene la estructura esperada (planId, planDigest, entries).',
    };
  }

  const plan = parsed as ApprovedPlanFile;
  const recomputedDigest = computePlanDigest(plan.entries);
  if (recomputedDigest !== plan.planDigest) {
    return {
      ok: false,
      reason:
        'El planDigest del archivo no coincide con el digest recalculado desde sus entries. ' +
        'El archivo del plan puede haber sido modificado.',
    };
  }

  return { ok: true, plan };
}

// ─── Resultado de loadAndVerifyPlan ──────────────────────────────────────────

export type LoadPlanResult =
  | { readonly ok: true; readonly plan: ApprovedPlanFile }
  | { readonly ok: false; readonly reason: string };

/**
 * Carga el plan aprobado desde disco y verifica su integridad en dos pasos:
 *
 *   Paso A — Integridad interna del archivo:
 *     Recalcula el digest desde las entries almacenadas y lo compara con el
 *     planDigest declarado en el mismo archivo.
 *
 *   Paso B — Consistencia con MongoDB actual:
 *     Recalcula el plan desde los usuarios actuales de MongoDB y compara el
 *     digest. Detecta cambios en MongoDB entre planificación y exportación.
 */
export function loadAndVerifyPlan(
  planPath: string,
  currentValidated: readonly ValidatedUser[],
): LoadPlanResult {
  let raw: string;
  try {
    raw = readFileSync(planPath, 'utf-8');
  } catch {
    return { ok: false, reason: `No se pudo leer el archivo del plan: ${planPath}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, reason: 'El archivo del plan no es JSON válido.' };
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as Record<string, unknown>)['planId'] !== 'string' ||
    typeof (parsed as Record<string, unknown>)['planDigest'] !== 'string' ||
    !Array.isArray((parsed as Record<string, unknown>)['entries'])
  ) {
    return {
      ok: false,
      reason: 'El archivo del plan no tiene la estructura esperada (planId, planDigest, entries).',
    };
  }

  const p = parsed as Record<string, unknown>;
  const entries = p['entries'] as unknown[];

  const seenMongoIds = new Set<string>();
  const seenUsernames = new Set<string>();

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (
      typeof e !== 'object' ||
      e === null ||
      typeof (e as Record<string, unknown>)['mongoId'] !== 'string' ||
      typeof (e as Record<string, unknown>)['cognitoUsername'] !== 'string' ||
      typeof (e as Record<string, unknown>)['normalizedEmail'] !== 'string' ||
      typeof (e as Record<string, unknown>)['eligibility'] !== 'string'
    ) {
      return { ok: false, reason: `Entrada ${i} del plan tiene estructura inválida.` };
    }
    const entry = e as Record<string, unknown>;
    const mongoId = entry['mongoId'] as string;
    const username = entry['cognitoUsername'] as string;

    if (seenMongoIds.has(mongoId)) {
      return { ok: false, reason: `mongoId duplicado en el plan: "${mongoId}".` };
    }
    seenMongoIds.add(mongoId);

    if (seenUsernames.has(username)) {
      return { ok: false, reason: `cognitoUsername duplicado en el plan: "${username}".` };
    }
    seenUsernames.add(username);
  }

  const plan = parsed as ApprovedPlanFile;

  // Paso A: integridad interna
  const recomputedDigest = computePlanDigest(plan.entries);
  if (recomputedDigest !== plan.planDigest) {
    return {
      ok: false,
      reason:
        'El planDigest del archivo no coincide con el digest recalculado desde sus entries. ' +
        'El archivo del plan puede haber sido modificado.',
    };
  }

  // Paso B: consistencia con MongoDB actual
  const consistency = verifyPlanConsistency(currentValidated, plan.planDigest);
  if (!consistency.consistent) {
    return { ok: false, reason: consistency.reason };
  }

  return { ok: true, plan };
}

// ─── Aprobación operativa ─────────────────────────────────────────────────────

export type CreateApprovalResult =
  | { readonly ok: true; readonly approvalPath: string }
  | { readonly ok: false; readonly reason: string };

/**
 * Escribe el archivo de aprobación operativa en disco (0o600, exclusivo).
 *
 * El operador llama a esta función para registrar explícitamente qué conjunto
 * de mongoIds aprueba exportar, vinculado al planDigest del plan verificado.
 * El archivo resultante es la única fuente de autorización que acepta
 * authorizeAndExport().
 *
 * @param approvalPath     Ruta de destino (fuera del repositorio, 0o600).
 * @param planDigest       planDigest del plan verificado por loadAndVerifyPlan.
 * @param approvedMongoIds Subconjunto de mongoIds a exportar (≤ 5 para piloto).
 * @param approvedBy       Identificador declarativo del operador (no autenticado).
 *                         Es una declaración de responsabilidad para trazabilidad.
 *                         Para DEV: nombre o alias del operador que ejecuta.
 */
export function createApproval(
  approvalPath: string,
  planDigest: string,
  approvedMongoIds: ReadonlySet<string>,
  approvedBy: string,
): CreateApprovalResult {
  if (!approvedBy.trim()) {
    return { ok: false, reason: 'createApproval: approvedBy no puede estar vacío.' };
  }
  if (approvedMongoIds.size === 0) {
    return { ok: false, reason: 'createApproval: approvedMongoIds no puede estar vacío.' };
  }

  const approval: ApprovalFile = {
    planDigest,
    approvedMongoIds: [...approvedMongoIds].sort(),
    approvedBy: approvedBy.trim(),
    approvedAt: new Date().toISOString(),
  };

  try {
    writeFileSync(approvalPath, JSON.stringify(approval, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
      flag: 'wx', // falla si ya existe
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, reason: `createApproval: no se pudo escribir el archivo: ${msg}` };
  }

  return { ok: true, approvalPath };
}

export type LoadApprovalResult =
  | { readonly ok: true; readonly approval: ApprovalFile }
  | { readonly ok: false; readonly reason: string };

/**
 * Carga y verifica el archivo de aprobación operativa.
 *
 * Verifica:
 *   - El archivo existe y es JSON válido.
 *   - planDigest coincide con el del plan verificado.
 *   - approvedMongoIds es un array no vacío de strings.
 *   - approvedBy y approvedAt son strings no vacíos.
 *
 * @param approvalPath Ruta al archivo de aprobación.
 * @param planDigest   planDigest del plan ya verificado por loadAndVerifyPlan.
 */
export function loadAndVerifyApproval(
  approvalPath: string,
  planDigest: string,
): LoadApprovalResult {
  let raw: string;
  try {
    raw = readFileSync(approvalPath, 'utf-8');
  } catch {
    return { ok: false, reason: `No se pudo leer el archivo de aprobación: ${approvalPath}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, reason: 'El archivo de aprobación no es JSON válido.' };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, reason: 'El archivo de aprobación no tiene la estructura esperada.' };
  }

  const a = parsed as Record<string, unknown>;

  if (typeof a['planDigest'] !== 'string' || !a['planDigest']) {
    return { ok: false, reason: 'El archivo de aprobación no contiene planDigest válido.' };
  }
  if (!Array.isArray(a['approvedMongoIds']) || (a['approvedMongoIds'] as unknown[]).length === 0) {
    return { ok: false, reason: 'El archivo de aprobación no contiene approvedMongoIds válidos.' };
  }
  if (typeof a['approvedBy'] !== 'string' || !a['approvedBy'].trim()) {
    return { ok: false, reason: 'El archivo de aprobación no contiene approvedBy válido.' };
  }
  if (typeof a['approvedAt'] !== 'string' || !a['approvedAt'].trim()) {
    return { ok: false, reason: 'El archivo de aprobación no contiene approvedAt válido.' };
  }

  // Verificar que la aprobación corresponde al plan que se está usando
  if (a['planDigest'] !== planDigest) {
    return {
      ok: false,
      reason:
        'El planDigest de la aprobación no coincide con el del plan verificado. ' +
        'La aprobación fue emitida para un plan diferente.',
    };
  }

  return { ok: true, approval: parsed as ApprovalFile };
}

// ─── Resultado de verifyBatchExact ────────────────────────────────────────────

export type BatchVerificationResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Verifica que el subconjunto de mongoIds aprobados sea válido para exportar.
 *
 * Permite subconjuntos explícitos del total de ELIGIBLE del plan.
 *
 * Comprobaciones:
 *   - El lote no está vacío.
 *   - Cada mongoId aprobado existe en el plan.
 *   - Cada mongoId aprobado tiene eligibility=ELIGIBLE.
 *   - Ningún mongoId aprobado tiene eligibility=DUPLICATE_EMAIL.
 *   - Los cognitoUsernames son únicos dentro del lote aprobado.
 */
export function verifyBatchExact(
  approvedMongoIds: ReadonlySet<string>,
  planEntries: readonly FullPlanEntry[],
): BatchVerificationResult {
  if (approvedMongoIds.size === 0) {
    return { ok: false, reason: 'El conjunto de mongoIds aprobados está vacío.' };
  }

  const entryByMongoId = new Map<string, FullPlanEntry>();
  for (const entry of planEntries) {
    entryByMongoId.set(entry.mongoId, entry);
  }

  const seenUsernames = new Set<string>();
  const problems: string[] = [];

  for (const mongoId of approvedMongoIds) {
    const entry = entryByMongoId.get(mongoId);

    if (!entry) {
      problems.push(`mongoId "${mongoId}" no existe en el plan aprobado.`);
      continue;
    }

    if (entry.eligibility === 'DUPLICATE_EMAIL') {
      problems.push(
        `mongoId "${mongoId}" pertenece a un grupo de email duplicado y no puede exportarse.`,
      );
      continue;
    }

    if (entry.eligibility !== 'ELIGIBLE') {
      problems.push(
        `mongoId "${mongoId}" tiene eligibility="${entry.eligibility}"; se requiere ELIGIBLE.`,
      );
      continue;
    }

    if (seenUsernames.has(entry.cognitoUsername)) {
      problems.push(`Username duplicado "${entry.cognitoUsername}" en el lote aprobado.`);
    }
    seenUsernames.add(entry.cognitoUsername);
  }

  if (problems.length > 0) {
    return {
      ok: false,
      reason: `El lote aprobado no es válido:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    };
  }

  return { ok: true };
}

// ─── Atestaciones de verificación de email ───────────────────────────────────

export type LoadAttestationsResult =
  | { readonly ok: true; readonly verifications: ReadonlyMap<string, EmailVerificationAttestation> }
  | { readonly ok: false; readonly reason: string };

/**
 * Carga y verifica el archivo de atestaciones de verificación de email.
 *
 * Verifica:
 *   - El archivo no es un enlace simbólico (podría eludir restricciones).
 *   - El archivo tiene permisos 0o600 (solo propietario puede leer/escribir).
 *   - El archivo existe y es JSON válido.
 *   - planDigest coincide con el del plan aprobado.
 *   - issuedBy e issuedAt son strings no vacíos.
 *   - Cada atestación tiene mongoId, normalizedEmail, attestedBy y attestedAt no vacíos.
 *   - Cada mongoId declarado existe en el plan con eligibility=ELIGIBLE.
 *   - El normalizedEmail de cada atestación coincide con el del plan.
 *   - No hay mongoIds duplicados en el archivo.
 *
 * Política operativa para declarar email_verified=TRUE:
 *   Una atestación es válida únicamente cuando:
 *   1. FUENTE DE EVIDENCIA: el operador verificó directamente con el titular
 *      que el email le pertenece (ej. respuesta a correo de confirmación,
 *      verificación telefónica documentada, o registro de soporte).
 *   2. AUTORIZACIÓN: el responsable del proceso de migración aprobó
 *      explícitamente la atestación antes de escribir el archivo.
 *   3. TRAZABILIDAD: attestedBy identifica al operador responsable;
 *      attestedAt registra el momento de la atestación.
 *   4. CIRCUNSTANCIAS DE RECHAZO: no atestar si el email no fue verificado
 *      directamente, si el usuario no respondeó la confirmación, si hay
 *      duda sobre la titularidad, o si el email cambió desde la verificación.
 *
 * La simple existencia de un JSON no constituye prueba de verificación.
 * El operador es responsable de que cada atestación refleje una verificación
 * real del email por su titular antes de escribir este archivo.
 *
 * @param attestationsPath Ruta al archivo JSON de atestaciones (0o600, fuera del repo).
 * @param planDigest       planDigest del plan aprobado verificado.
 * @param planEntries      Entradas del plan para validar mongoId y normalizedEmail.
 */
export function loadAndVerifyAttestations(
  attestationsPath: string,
  planDigest: string,
  planEntries: readonly FullPlanEntry[],
): LoadAttestationsResult {
  // Rechazar enlaces simbólicos — pueden eludir restricciones de permisos
  try {
    const lstat = lstatSync(attestationsPath);
    if (lstat.isSymbolicLink()) {
      return {
        ok: false,
        reason:
          'El archivo de atestaciones es un enlace simbólico. ' +
          'Proporcione la ruta directa al archivo (0o600).',
      };
    }
  } catch {
    return {
      ok: false,
      reason: `No se pudo leer el archivo de atestaciones: ${attestationsPath}`,
    };
  }

  // Verificar permisos restrictivos en sistemas POSIX
  // Rechazar si grupo u otros tienen cualquier permiso (lectura, escritura o ejecución)
  try {
    const stat = statSync(attestationsPath);
    const mode = stat.mode & 0o777;
    if ((mode & 0o077) !== 0) {
      return {
        ok: false,
        reason:
          `El archivo de atestaciones tiene permisos inseguros (${mode.toString(8).padStart(4, '0')}). ` +
          'Se requieren permisos 0o600 (solo propietario). ' +
          'Ejecute: chmod 600 <ruta-atestaciones>',
      };
    }
  } catch {
    return {
      ok: false,
      reason: `No se pudo verificar los permisos del archivo de atestaciones: ${attestationsPath}`,
    };
  }

  let raw: string;
  try {
    raw = readFileSync(attestationsPath, 'utf-8');
  } catch {
    return {
      ok: false,
      reason: `No se pudo leer el archivo de atestaciones: ${attestationsPath}`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { ok: false, reason: 'El archivo de atestaciones no es JSON válido.' };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, reason: 'El archivo de atestaciones no tiene la estructura esperada.' };
  }

  const f = parsed as Record<string, unknown>;

  if (typeof f['planDigest'] !== 'string' || !f['planDigest']) {
    return { ok: false, reason: 'El archivo de atestaciones no contiene planDigest válido.' };
  }
  if (f['planDigest'] !== planDigest) {
    return {
      ok: false,
      reason:
        'El planDigest del archivo de atestaciones no coincide con el del plan aprobado. ' +
        'Las atestaciones fueron emitidas para un plan diferente.',
    };
  }
  if (typeof f['issuedBy'] !== 'string' || !f['issuedBy'].trim()) {
    return { ok: false, reason: 'El archivo de atestaciones no contiene issuedBy válido.' };
  }
  if (typeof f['issuedAt'] !== 'string' || !f['issuedAt'].trim()) {
    return { ok: false, reason: 'El archivo de atestaciones no contiene issuedAt válido.' };
  }
  if (!Array.isArray(f['attestations'])) {
    return { ok: false, reason: 'El archivo de atestaciones no contiene el array attestations.' };
  }

  const eligibleByMongoId = new Map<string, FullPlanEntry>();
  for (const entry of planEntries) {
    if (entry.eligibility === 'ELIGIBLE') {
      eligibleByMongoId.set(entry.mongoId, entry);
    }
  }

  const verifications = new Map<string, EmailVerificationAttestation>();
  const problems: string[] = [];

  for (let i = 0; i < (f['attestations'] as unknown[]).length; i++) {
    const a = (f['attestations'] as unknown[])[i];
    if (typeof a !== 'object' || a === null) {
      problems.push(`Atestación ${i}: no es un objeto.`);
      continue;
    }
    const att = a as Record<string, unknown>;
    if (typeof att['mongoId'] !== 'string' || !att['mongoId']) {
      problems.push(`Atestación ${i}: mongoId ausente o vacío.`);
      continue;
    }
    if (typeof att['normalizedEmail'] !== 'string' || !att['normalizedEmail']) {
      problems.push(`Atestación ${i}: normalizedEmail ausente o vacío.`);
      continue;
    }
    if (typeof att['planDigest'] !== 'string' || att['planDigest'] !== planDigest) {
      problems.push(`Atestación ${i} (mongoId=${att['mongoId']}): planDigest no coincide.`);
      continue;
    }
    if (typeof att['attestedBy'] !== 'string' || !att['attestedBy'].trim()) {
      problems.push(`Atestación ${i} (mongoId=${att['mongoId']}): attestedBy ausente o vacío.`);
      continue;
    }
    if (typeof att['attestedAt'] !== 'string' || !att['attestedAt'].trim()) {
      problems.push(`Atestación ${i} (mongoId=${att['mongoId']}): attestedAt ausente o vacío.`);
      continue;
    }

    const mongoId = att['mongoId'];
    const normalizedEmail = att['normalizedEmail'];

    if (verifications.has(mongoId)) {
      problems.push(`mongoId duplicado en atestaciones: "${mongoId}".`);
      continue;
    }

    const planEntry = eligibleByMongoId.get(mongoId);
    if (!planEntry) {
      problems.push(
        `Atestación para mongoId "${mongoId}" no corresponde a un usuario ELIGIBLE del plan.`,
      );
      continue;
    }
    if (normalizedEmail !== planEntry.normalizedEmail) {
      problems.push(
        `Atestación para mongoId "${mongoId}": normalizedEmail no coincide con el del plan.`,
      );
      continue;
    }

    verifications.set(mongoId, {
      mongoId,
      normalizedEmail,
      planDigest,
      attestedBy: att['attestedBy'].trim(),
      attestedAt: att['attestedAt'],
    });
  }

  if (problems.length > 0) {
    return {
      ok: false,
      reason: `El archivo de atestaciones contiene errores:\n${problems.map((p) => `  - ${p}`).join('\n')}`,
    };
  }

  return { ok: true, verifications };
}

// ─── Resultado de authorizeAndExport ─────────────────────────────────────────

export type AuthorizeAndExportResult =
  | { readonly ok: true; readonly result: ExportResult }
  | { readonly ok: false; readonly reason: string };

/**
 * Función coordinadora única para exportación real.
 *
 * Ejecuta en secuencia:
 *   1. loadAndVerifyPlan     — integridad del plan + consistencia MongoDB.
 *   2. loadAndVerifyApproval — aprobación operativa vinculada al planDigest.
 *   3. verifyBatchExact      — lote aprobado ⊆ ELIGIBLE del plan.
 *   3b. verifyConfirmedBatch — si se provee confirmedMongoIds, verifica identidad
 *       exacta con el conjunto leído del archivo (mismo planDigest + mismos IDs).
 *   4. exportCognitoCsv      — genera artefactos con el plan verificado.
 *
 * No acepta ApprovedPlanFile ni approvedMongoIds arbitrarios: ambos provienen
 * exclusivamente de los archivos verificados en los pasos 1 y 2.
 *
 * @param planPath          Ruta al archivo JSON del plan (0o600, fuera del repo).
 * @param approvalPath      Ruta al archivo de aprobación operativa (0o600).
 * @param validatedUsers    Usuarios actuales leídos de MongoDB en esta ejecución.
 * @param exportOptions     Opciones de exportación (sin approvedPlan/approvedMongoIds/dryRun).
 * @param confirmedMongoIds Conjunto exacto de mongoIds que el operador confirmó
 *                          durante la prevalidación. Si se provee, se verifica que
 *                          el archivo de aprobación en disco contenga exactamente
 *                          los mismos IDs antes de exportar. Rechaza sustituciones
 *                          aunque planDigest y cantidad sean iguales.
 */
export async function authorizeAndExport(
  planPath: string,
  approvalPath: string,
  validatedUsers: readonly ValidatedUser[],
  exportOptions: Omit<ExportOptions, 'approvedPlan' | 'approvedMongoIds' | 'dryRun'> & {
    readonly outputDir: string;
    readonly projectRoot: string;
  },
  confirmedMongoIds?: ReadonlySet<string>,
): Promise<AuthorizeAndExportResult> {
  // Paso 1: cargar y verificar el plan desde disco
  const loadResult = loadAndVerifyPlan(planPath, validatedUsers);
  if (!loadResult.ok) {
    return { ok: false, reason: loadResult.reason };
  }

  // Paso 2: cargar y verificar la aprobación operativa
  const approvalResult = loadAndVerifyApproval(approvalPath, loadResult.plan.planDigest);
  if (!approvalResult.ok) {
    return { ok: false, reason: approvalResult.reason };
  }

  const approvedMongoIds = new Set(approvalResult.approval.approvedMongoIds);

  // Paso 3: verificar el lote aprobado contra el plan verificado
  const batchResult = verifyBatchExact(approvedMongoIds, loadResult.plan.entries);
  if (!batchResult.ok) {
    return { ok: false, reason: batchResult.reason };
  }

  // Paso 3b: verificar identidad exacta con el conjunto confirmado por el operador
  if (confirmedMongoIds !== undefined) {
    if (approvedMongoIds.size !== confirmedMongoIds.size) {
      return {
        ok: false,
        reason:
          'El conjunto de mongoIds en el archivo de aprobación difiere del confirmado: ' +
          `tamaño confirmado=${confirmedMongoIds.size}, tamaño actual=${approvedMongoIds.size}.`,
      };
    }
    for (const id of confirmedMongoIds) {
      if (!approvedMongoIds.has(id)) {
        return {
          ok: false,
          reason:
            'El conjunto de mongoIds en el archivo de aprobación difiere del confirmado: ' +
            `el ID confirmado "${id}" no está presente en la aprobación actual.`,
        };
      }
    }
  }

  // Paso 4: exportar — plan y lote provienen exclusivamente de los archivos verificados
  try {
    const result = await exportCognitoCsv(validatedUsers, {
      ...exportOptions,
      dryRun: false,
      approvedMongoIds,
      approvedPlan: loadResult.plan,
    });
    return { ok: true, result };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Error desconocido durante la exportación.',
    };
  }
}
