/**
 * Exportador CSV para importación en Amazon Cognito User Pool.
 *
 * Produce el CSV con el formato oficial de Cognito. Solo escribe archivos
 * cuando la ejecución está explícitamente autorizada (dryRun=false).
 *
 * El CSV contiene hashes bcrypt y debe tratarse como material sensible.
 * Nunca se genera dentro del repositorio.
 *
 * Política de email_verified:
 *   AWS exige que al menos un AutoVerifiedAttribute esté marcado como
 *   verificado en cada fila del CSV. Para el pool DEV (us-west-2_pIZfZtFpx),
 *   email es el único AutoVerifiedAttribute.
 *
 *   email_verified=TRUE requiere una EmailVerificationAttestation explícita
 *   vinculada al mongoId, normalizedEmail y planDigest exactos del usuario.
 *   Sin atestación válida para un usuario aprobado, la exportación aborta
 *   antes de generar el CSV. Nunca se inventa una verificación.
 *
 * Estrategia de publicación segura:
 *   1. Se crea un directorio de staging privado y exclusivo por ejecución
 *      (<outputDir>/<runId>/, 0o700) usando mkdir con flag exclusivo.
 *   2. Todos los artefactos se generan y validan dentro del staging dir.
 *   3. Solo cuando todos los artefactos son válidos se publica el lote:
 *      cada archivo se mueve con rename atómico al outputDir final.
 *   4. Ante cualquier fallo, se elimina únicamente el staging dir creado
 *      por esta ejecución. Los archivos ya publicados en outputDir no se tocan.
 *   5. Dos procesos concurrentes obtienen staging dirs distintos (UUID) y
 *      no pueden colisionar entre sí ni sobrescribir archivos ya publicados.
 */
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type {
  ApprovedPlanFile,
  EmailVerificationAttestation,
  ExportManifest,
  MigrationManifestEntry,
  MigrationReport,
  ValidatedUser,
} from './models.js';
import { escapeCsvValue, findDuplicateEmails, validateOutputPath, CSV_HEADER } from './utils.js';
import { verifyBatchExact } from './export-authorization.js';
import { validateCsv } from './csv-validator.js';

// Re-export para compatibilidad con importadores existentes
export { CSV_HEADER } from './utils.js';

// Índices de columnas pobladas dentro de la fila de 22 campos (base 0)
const COL_COUNT = 22;
const COL_EMAIL_VERIFIED = 8;
const COL_EMAIL = 13;
const COL_MFA_ENABLED = 19;
const COL_USERNAME = 20;
const COL_PASSWORD_HASH = 21;

function buildCsvRow(
  username: string,
  email: string,
  passwordHash: string,
  emailVerified: 'TRUE' | 'FALSE',
): string {
  const row = new Array<string>(COL_COUNT).fill('');
  row[COL_EMAIL_VERIFIED] = emailVerified;
  row[COL_EMAIL] = escapeCsvValue(email);
  row[COL_MFA_ENABLED] = 'FALSE';
  row[COL_USERNAME] = escapeCsvValue(username);
  row[COL_PASSWORD_HASH] = escapeCsvValue(passwordHash);
  return row.join(',');
}

/**
 * Escribe contenido en un archivo con permisos 0o600, creación exclusiva.
 * Lanza si el destino ya existe o es un symlink.
 */
async function writeExclusive(finalPath: string, content: string): Promise<void> {
  if (existsSync(finalPath) && lstatSync(finalPath).isSymbolicLink()) {
    throw new Error(`Ruta de archivo es un enlace simbólico: ${finalPath}`);
  }
  if (existsSync(finalPath)) {
    throw new Error(`El archivo ya existe: ${finalPath}`);
  }
  await writeFile(finalPath, content, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
  await chmod(finalPath, 0o600);
}

// ─── Opciones de exportación ──────────────────────────────────────────────────

export interface ExportOptions {
  readonly outputDir: string;
  readonly projectRoot: string;
  readonly dryRun: boolean;
  /**
   * Conjunto de mongoIds explícitamente aprobados para exportar.
   * Requerido cuando dryRun=false. Para el piloto: máximo 5 cuentas.
   */
  readonly approvedMongoIds?: ReadonlySet<string>;
  /**
   * Plan aprobado cargado y verificado por loadAndVerifyPlan().
   * Requerido cuando dryRun=false.
   */
  readonly approvedPlan?: ApprovedPlanFile;
  /**
   * Atestaciones de verificación de email por mongoId.
   *
   * Requerido cuando dryRun=false. Cada atestación debe estar vinculada al
   * planDigest del plan aprobado, al mongoId y al normalizedEmail exactos del
   * usuario. Sin atestación válida para un usuario aprobado, la exportación
   * aborta antes de generar el CSV.
   *
   * Nunca se genera email_verified=TRUE sin evidencia autorizada.
   */
  readonly emailVerifications?: ReadonlyMap<string, EmailVerificationAttestation>;
  /**
   * Función de validación independiente del CSV.
   * Solo para tests: permite inyectar un fallo controlado en validateCsv().
   * En producción se omite y se usa validateCsv() del módulo csv-validator.
   * @internal
   */
  readonly _validateCsvFn?: typeof validateCsv;
  /**
   * Función de publicación del directorio de staging al batchDir final.
   * Solo para tests: permite inyectar un fallo controlado en el rename().
   * En producción se omite y se usa el rename() nativo de node:fs/promises.
   * @internal
   */
  readonly _renameFn?: (src: string, dst: string) => Promise<void>;
}

export interface ExportResult {
  readonly csvPath: string | null;
  readonly csvSha256: string | null;
  readonly exportManifestPath: string | null;
  readonly manifestPath: string;
  readonly reportPath: string;
  readonly exceptionsPath: string;
  readonly report: MigrationReport;
  readonly manifest: readonly MigrationManifestEntry[];
  readonly exportedCount: number;
  readonly skippedCount: number;
}

// ─── Función principal ────────────────────────────────────────────────────────

export async function exportCognitoCsv(
  validatedUsers: readonly ValidatedUser[],
  options: ExportOptions,
): Promise<ExportResult> {
  const { dryRun, outputDir, projectRoot, approvedMongoIds, approvedPlan, emailVerifications } =
    options;

  // ── Validar autorización del lote cuando no es dry-run ────────────────────
  if (!dryRun) {
    if (!approvedMongoIds || approvedMongoIds.size === 0) {
      throw new Error(
        'exportCognitoCsv: se requiere approvedMongoIds para exportar (dryRun=false).',
      );
    }
    if (!approvedPlan) {
      throw new Error(
        'exportCognitoCsv: se requiere approvedPlan para exportar (dryRun=false). ' +
          'Use authorizeAndExport() para el flujo completo de autorización.',
      );
    }

    // ── Límite de fase piloto ─────────────────────────────────────────────────
    if (approvedMongoIds.size > 5) {
      throw new Error(
        `exportCognitoCsv: el lote supera el límite de 5 usuarios para esta fase (recibidos: ${approvedMongoIds.size}).`,
      );
    }

    // ── Verificar el subconjunto aprobado ─────────────────────────────────────
    const batchCheck = verifyBatchExact(approvedMongoIds, approvedPlan.entries);
    if (!batchCheck.ok) {
      throw new Error(`exportCognitoCsv: lote rechazado — ${batchCheck.reason}`);
    }

    // ── Verificar atestaciones de email para cada usuario aprobado ────────────
    // AWS exige email_verified=TRUE cuando email está en AutoVerifiedAttributes.
    // Sin atestación válida vinculada al plan, mongoId y email exactos, se aborta.
    const missingAttestations: string[] = [];
    const invalidAttestations: string[] = [];

    for (const mongoId of approvedMongoIds) {
      const attestation = emailVerifications?.get(mongoId);
      if (!attestation) {
        missingAttestations.push(mongoId);
        continue;
      }
      // Verificar vinculación: planDigest, mongoId y normalizedEmail deben coincidir
      if (attestation.planDigest !== approvedPlan.planDigest) {
        invalidAttestations.push(
          `mongoId ${mongoId}: planDigest de la atestación no coincide con el plan aprobado.`,
        );
        continue;
      }
      if (attestation.mongoId !== mongoId) {
        invalidAttestations.push(`mongoId ${mongoId}: la atestación pertenece a otro mongoId.`);
        continue;
      }
      // Verificar que el email de la atestación coincide con el del plan
      const planEntry = approvedPlan.entries.find((e) => e.mongoId === mongoId);
      if (planEntry && attestation.normalizedEmail !== planEntry.normalizedEmail) {
        invalidAttestations.push(
          `mongoId ${mongoId}: el email de la atestación no coincide con el del plan.`,
        );
      }
    }

    if (missingAttestations.length > 0) {
      throw new Error(
        `exportCognitoCsv: atestaciones de verificación de email ausentes para ${missingAttestations.length} usuario(s). ` +
          `El User Pool DEV requiere email_verified=TRUE (email está en AutoVerifiedAttributes). ` +
          `Proporcione EmailVerificationAttestation para cada usuario aprobado.`,
      );
    }
    if (invalidAttestations.length > 0) {
      throw new Error(
        `exportCognitoCsv: atestaciones de verificación de email inválidas:\n` +
          invalidAttestations.map((e) => `  - ${e}`).join('\n'),
      );
    }

    // ── Verificar correspondencia exacta approvedMongoIds ↔ validatedUsers ───
    const readyById = new Map<string, number>();
    for (const u of validatedUsers) {
      if (u.status === 'READY') {
        readyById.set(u.mongoId, (readyById.get(u.mongoId) ?? 0) + 1);
      }
    }
    const missingFromInput: string[] = [];
    const duplicatedInInput: string[] = [];
    for (const mongoId of approvedMongoIds) {
      const count = readyById.get(mongoId) ?? 0;
      if (count === 0) missingFromInput.push(mongoId);
      else if (count > 1) duplicatedInInput.push(mongoId);
    }
    if (missingFromInput.length > 0 || duplicatedInInput.length > 0) {
      const parts: string[] = [];
      if (missingFromInput.length > 0)
        parts.push(`ausentes en validatedUsers: ${missingFromInput.join(', ')}`);
      if (duplicatedInInput.length > 0)
        parts.push(`duplicados en validatedUsers: ${duplicatedInInput.join(', ')}`);
      throw new Error(`exportCognitoCsv: correspondencia exacta fallida — ${parts.join('; ')}.`);
    }
  }

  // Validar ruta de salida — lanza si está dentro del repositorio
  const safeOutputDir = validateOutputPath(outputDir, projectRoot);

  const now = new Date().toISOString();
  const timestamp = now.replace(/[:.]/g, '-').slice(0, 19);

  // Separar READY de los demás
  const readyUsers = validatedUsers.filter((u) => u.status === 'READY');
  const skippedUsers = validatedUsers.filter((u) => u.status !== 'READY');

  // Detectar duplicados sobre todos los usuarios con email válido
  const usersWithEmail = validatedUsers.filter((u) => u.normalizedEmail !== '');
  const allDuplicateGroups = findDuplicateEmails(
    usersWithEmail.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
  );
  const allDuplicateIds = new Set(allDuplicateGroups.flatMap((g) => g.mongoIds));

  const exportableUsers = readyUsers.filter((u) => {
    if (allDuplicateIds.has(u.mongoId)) return false;
    if (approvedMongoIds) return approvedMongoIds.has(u.mongoId);
    return true;
  });
  const duplicateReadyUsers = readyUsers.filter((u) => allDuplicateIds.has(u.mongoId));
  const notApprovedUsers = approvedMongoIds
    ? readyUsers.filter((u) => !allDuplicateIds.has(u.mongoId) && !approvedMongoIds.has(u.mongoId))
    : [];

  // ── Reporte agregado ──────────────────────────────────────────────────────
  const report: MigrationReport = {
    generatedAt: now,
    totalRecords: validatedUsers.length,
    ready: readyUsers.length,
    invalidEmail: validatedUsers.filter((u) => u.status === 'INVALID_EMAIL').length,
    unsupportedHash: validatedUsers.filter((u) => u.status === 'UNSUPPORTED_HASH').length,
    incompleteRecord: validatedUsers.filter((u) => u.status === 'INCOMPLETE_RECORD').length,
    requiresReview: validatedUsers.filter((u) => u.status === 'REQUIRES_REVIEW').length,
    duplicateEmailGroups: allDuplicateGroups.length,
    duplicateEmailRecords: allDuplicateGroups.reduce((acc, g) => acc + g.mongoIds.length, 0),
    bcryptCost10: validatedUsers.filter((u) => u.bcryptCost === 10).length,
    bcryptCost12: validatedUsers.filter((u) => u.bcryptCost === 12).length,
  };

  // ── Manifest ──────────────────────────────────────────────────────────────
  const exportedAt = dryRun ? null : now;
  const manifest: MigrationManifestEntry[] = [
    // Exportados: READY sin duplicado, dentro del lote aprobado
    ...exportableUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: u.status,
      bcryptCost: u.bcryptCost,
      exportedAt,
    })),
    // No exportados por estado de validacion
    ...skippedUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: u.status,
      bcryptCost: u.bcryptCost > 0 ? u.bcryptCost : null,
      exportedAt: null,
    })),
    // No exportados por email duplicado — clasificados como DUPLICATE_EMAIL
    ...duplicateReadyUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: 'DUPLICATE_EMAIL' as const,
      bcryptCost: u.bcryptCost,
      exportedAt: null,
    })),
    // No exportados por no estar en el lote aprobado
    ...notApprovedUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: 'NOT_APPROVED' as const,
      bcryptCost: u.bcryptCost,
      exportedAt: null,
    })),
  ];

  // ── Excepciones ───────────────────────────────────────────────────────────
  const exceptions = [
    ...skippedUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      status: u.status,
      reasons: u.reasons,
    })),
    ...duplicateReadyUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      status: 'DUPLICATE_EMAIL' as const,
      reasons: [`email duplicado: ${u.normalizedEmail}`],
    })),
    ...notApprovedUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      status: 'NOT_APPROVED' as const,
      reasons: ['usuario no incluido en el lote aprobado'],
    })),
  ];

  // ── Nombres de archivo dentro del lote ───────────────────────────────────
  const reportName = 'migration-report.json';
  const manifestName = 'migration-manifest.json';
  const exceptionsName = 'migration-exceptions.json';

  // ── Dry-run: directorio de diagnóstico con timestamp, sin CSV ─────────────
  if (dryRun) {
    const dryRunDir = join(safeOutputDir, `dryrun-${timestamp}`);
    // mkdir exclusivo — falla si ya existe un dryrun con el mismo timestamp
    await mkdir(dryRunDir, { mode: 0o700 });
    try {
      await writeExclusive(join(dryRunDir, reportName), JSON.stringify(report, null, 2));
      await writeExclusive(join(dryRunDir, manifestName), JSON.stringify(manifest, null, 2));
      await writeExclusive(join(dryRunDir, exceptionsName), JSON.stringify(exceptions, null, 2));
    } catch (err) {
      await rm(dryRunDir, { recursive: true, force: true });
      throw err;
    }

    return {
      csvPath: null,
      csvSha256: null,
      exportManifestPath: null,
      manifestPath: join(dryRunDir, manifestName),
      reportPath: join(dryRunDir, reportName),
      exceptionsPath: join(dryRunDir, exceptionsName),
      report,
      manifest,
      exportedCount: 0,
      skippedCount: skippedUsers.length + duplicateReadyUsers.length,
    };
  }

  // ── Exportación real: staging privado → rename atómico del directorio ─────
  const runId = randomUUID();
  const batchName = `batch-${timestamp}-${runId}`;
  const stagingDir = join(safeOutputDir, `.staging-${runId}`);
  const batchDir = join(safeOutputDir, batchName);

  await mkdir(stagingDir, { mode: 0o700 });

  const csvName = 'cognito-import.csv';
  const exportManifestName = 'export-manifest.json';

  try {
    // ── Generar todos los artefactos en staging ───────────────────────────
    await writeExclusive(join(stagingDir, reportName), JSON.stringify(report, null, 2));
    await writeExclusive(join(stagingDir, manifestName), JSON.stringify(manifest, null, 2));
    await writeExclusive(join(stagingDir, exceptionsName), JSON.stringify(exceptions, null, 2));

    // CSV sensible — email_verified=TRUE para cada usuario con atestación válida
    // (ya verificadas arriba; aquí solo se consulta el mapa)
    const csvLines = [CSV_HEADER];
    for (const user of exportableUsers) {
      const emailVerified = emailVerifications?.has(user.mongoId) ? 'TRUE' : 'FALSE';
      csvLines.push(
        buildCsvRow(user.cognitoUsername, user.normalizedEmail, user.passwordHash, emailVerified),
      );
    }
    await writeExclusive(join(stagingDir, csvName), csvLines.join('\n'));

    // Validación independiente del CSV en staging
    const stagingCsv = join(stagingDir, csvName);
    const validateCsvFn = options._validateCsvFn ?? validateCsv;
    const csvValidation = validateCsvFn(stagingCsv, exportableUsers, emailVerifications);
    if (!csvValidation.ok) {
      throw new Error(
        `exportCognitoCsv: el CSV no superó la validación independiente:\n` +
          csvValidation.errors.map((e) => `  - ${e}`).join('\n'),
      );
    }
    if (csvValidation.rowCount !== exportableUsers.length) {
      throw new Error(
        `exportCognitoCsv: el CSV tiene ${csvValidation.rowCount} filas; se esperan ${exportableUsers.length}.`,
      );
    }
    if (csvValidation.uniqueUsernames !== exportableUsers.length) {
      throw new Error(
        `exportCognitoCsv: el CSV tiene ${csvValidation.uniqueUsernames} usernames únicos; se esperan ${exportableUsers.length}.`,
      );
    }

    // Verificar SHA-256 releyendo el archivo en staging
    const recomputedSha256 = createHash('sha256').update(readFileSync(stagingCsv)).digest('hex');
    if (recomputedSha256 !== csvValidation.csvSha256) {
      throw new Error(
        'exportCognitoCsv: el SHA-256 del CSV no coincide entre el validador y la relectura.',
      );
    }

    const csvSha256 = csvValidation.csvSha256;

    const plan = approvedPlan as ApprovedPlanFile;
    const ids = approvedMongoIds as ReadonlySet<string>;
    const exportManifest: ExportManifest = {
      exportedAt: now,
      planId: plan.planId,
      planDigest: plan.planDigest,
      csvPath: join(batchDir, csvName),
      csvSha256,
      exportedCount: exportableUsers.length,
      approvedMongoIds: [...ids].sort(),
    };
    await writeExclusive(
      join(stagingDir, exportManifestName),
      JSON.stringify(exportManifest, null, 2),
    );

    // ── Publicar: rename atómico del directorio completo ──────────────────
    const renameFn = options._renameFn ?? rename;
    await renameFn(stagingDir, batchDir);

    return {
      csvPath: join(batchDir, csvName),
      csvSha256,
      exportManifestPath: join(batchDir, exportManifestName),
      manifestPath: join(batchDir, manifestName),
      reportPath: join(batchDir, reportName),
      exceptionsPath: join(batchDir, exceptionsName),
      report,
      manifest,
      exportedCount: exportableUsers.length,
      skippedCount: skippedUsers.length + duplicateReadyUsers.length + notApprovedUsers.length,
    };
  } catch (err) {
    await rm(stagingDir, { recursive: true, force: true });
    throw err;
  }
}
