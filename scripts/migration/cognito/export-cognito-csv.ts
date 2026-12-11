/**
 * Exportador CSV para importación en Amazon Cognito User Pool.
 *
 * Produce el CSV con el formato oficial de Cognito. Solo escribe archivos
 * cuando la ejecución está explícitamente autorizada (dryRun=false).
 *
 * El CSV contiene hashes bcrypt y debe tratarse como material sensible.
 * Nunca se genera dentro del repositorio.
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

function buildCsvRow(username: string, email: string, passwordHash: string): string {
  const row = new Array<string>(COL_COUNT).fill('');
  row[COL_EMAIL_VERIFIED] = 'FALSE';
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

// ─── Opciones de exportación ─────────────────────────────────────────────────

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

// ─── Función principal ───────────────────────────────────────────────────────

export async function exportCognitoCsv(
  validatedUsers: readonly ValidatedUser[],
  options: ExportOptions,
): Promise<ExportResult> {
  const { dryRun, outputDir, projectRoot, approvedMongoIds, approvedPlan } = options;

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
  //
  // El lote final se publica como un único directorio con nombre único:
  //   <outputDir>/batch-<timestamp>-<runId>/
  //
  // La publicación es un único rename() del directorio completo — atómico en
  // sistemas POSIX. Ante cualquier fallo se elimina solo el staging dir.
  // Dos procesos concurrentes obtienen runIds distintos (UUID v4) y publican
  // en directorios de lote distintos sin posibilidad de colisión.
  const runId = randomUUID();
  const batchName = `batch-${timestamp}-${runId}`;
  const stagingDir = join(safeOutputDir, `.staging-${runId}`);
  const batchDir = join(safeOutputDir, batchName);

  // mkdir exclusivo del staging — UUID hace colisión prácticamente imposible
  await mkdir(stagingDir, { mode: 0o700 });

  const csvName = 'cognito-import.csv';
  const exportManifestName = 'export-manifest.json';

  try {
    // ── Generar todos los artefactos en staging ───────────────────────────
    await writeExclusive(join(stagingDir, reportName), JSON.stringify(report, null, 2));
    await writeExclusive(join(stagingDir, manifestName), JSON.stringify(manifest, null, 2));
    await writeExclusive(join(stagingDir, exceptionsName), JSON.stringify(exceptions, null, 2));

    // CSV sensible
    const csvLines = [CSV_HEADER];
    for (const user of exportableUsers) {
      csvLines.push(buildCsvRow(user.cognitoUsername, user.normalizedEmail, user.passwordHash));
    }
    await writeExclusive(join(stagingDir, csvName), csvLines.join('\n'));

    // Validación independiente del CSV en staging
    const stagingCsv = join(stagingDir, csvName);
    const validateCsvFn = options._validateCsvFn ?? validateCsv;
    const csvValidation = validateCsvFn(stagingCsv, exportableUsers);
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

    // Export manifest — vincula CSV al plan aprobado
    // approvedPlan y approvedMongoIds ya fueron verificados no-undefined arriba
    const plan = approvedPlan as ApprovedPlanFile;
    const ids = approvedMongoIds as ReadonlySet<string>;
    const exportManifest: ExportManifest = {
      exportedAt: now,
      planId: plan.planId,
      planDigest: plan.planDigest,
      // csvPath apunta al destino final (dentro del batchDir publicado)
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
    // Un único rename() mueve el staging dir al nombre de lote final.
    // Si batchDir ya existe (colisión de UUID — imposible en práctica),
    // rename falla y el staging se limpia en el catch.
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
    // Limpiar exclusivamente el staging dir de esta ejecución.
    // Los lotes ya publicados en safeOutputDir no se tocan.
    await rm(stagingDir, { recursive: true, force: true });
    throw err;
  }
}
