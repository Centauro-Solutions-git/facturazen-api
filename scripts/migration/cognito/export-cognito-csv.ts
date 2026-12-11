/**
 * Exportador CSV para importación en Amazon Cognito User Pool.
 *
 * Produce el CSV con el formato oficial de Cognito. Solo escribe archivos
 * cuando la ejecución está explícitamente autorizada (dryRun=false).
 *
 * El CSV contiene hashes bcrypt y debe tratarse como material sensible.
 * Nunca se genera dentro del repositorio.
 *
 * Manifests y reportes contienen ObjectIds y emails — también se protegen
 * con permisos restrictivos (0o600).
 */
import { chmod, writeFile } from 'node:fs/promises';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type {
  ExportManifest,
  MigrationManifestEntry,
  MigrationReport,
  ValidatedUser,
} from './models.js';
import { escapeCsvValue, findDuplicateEmails, validateOutputPath } from './utils.js';

// ─── Cabecera oficial del CSV de Cognito ─────────────────────────────────────
//
// Columnas exactas y en el orden devuelto por:
//   aws cognito-idp get-csv-header --user-pool-id us-west-2_pIZfZtFpx
//
// Todas las columnas deben estar presentes en la cabecera y en cada fila.
// Las columnas no utilizadas en la importación se dejan vacías.
//
// Columnas pobladas:
//   cognito:username    — username técnico (fz-<objectId>)
//   cognito:mfa_enabled — FALSE: MFA deshabilitado en importación
//   password_hash       — hash bcrypt $2a$ (costo 10 o 12)
//   email               — dirección de correo normalizada
//   email_verified      — FALSE: no se asume verificación sin evidencia de titularidad
export const CSV_HEADER =
  'profile,address,birthdate,gender,preferred_username,updated_at,website,picture,' +
  'email_verified,phone_number_verified,phone_number,zoneinfo,locale,email,' +
  'given_name,family_name,middle_name,name,nickname,cognito:mfa_enabled,cognito:username,password_hash';

// Índices de columnas pobladas dentro de la fila de 22 campos (base 0)
// Orden: profile(0) address(1) birthdate(2) gender(3) preferred_username(4)
//        updated_at(5) website(6) picture(7) email_verified(8)
//        phone_number_verified(9) phone_number(10) zoneinfo(11) locale(12)
//        email(13) given_name(14) family_name(15) middle_name(16) name(17)
//        nickname(18) cognito:mfa_enabled(19) cognito:username(20) password_hash(21)
const COL_COUNT = 22;
const COL_EMAIL_VERIFIED = 8;
const COL_EMAIL = 13;
const COL_MFA_ENABLED = 19;
const COL_USERNAME = 20;
const COL_PASSWORD_HASH = 21;

function buildCsvRow(username: string, email: string, passwordHash: string): string {
  const row = new Array<string>(COL_COUNT).fill('');
  row[COL_EMAIL_VERIFIED] = 'FALSE'; // no se asume verificación sin evidencia de titularidad
  row[COL_EMAIL] = escapeCsvValue(email);
  row[COL_MFA_ENABLED] = 'FALSE';
  row[COL_USERNAME] = escapeCsvValue(username);
  row[COL_PASSWORD_HASH] = escapeCsvValue(passwordHash);
  return row.join(',');
}

/**
 * Escribe un archivo con creación exclusiva (flag 'wx') y permisos 0o600.
 * Lanza si el archivo ya existe o si la ruta es un enlace simbólico.
 * Evita sobrescrituras accidentales de archivos sensibles.
 */
async function writeExclusive(filePath: string, content: string): Promise<void> {
  // Rechazar symlinks antes de que open() los resuelva
  if (existsSync(filePath) && lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Ruta de archivo es un enlace simbólico: ${filePath}`);
  }
  // flag 'wx': falla con EEXIST si el archivo ya existe
  await writeFile(filePath, content, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
  // chmod adicional para garantizar permisos independientemente del umask
  await chmod(filePath, 0o600);
}

// ─── Opciones de exportación ─────────────────────────────────────────────────

export interface ExportOptions {
  /** Directorio de salida fuera del repositorio. */
  readonly outputDir: string;
  /** Raíz del repositorio para validar que outputDir esté fuera. */
  readonly projectRoot: string;
  /**
   * Si true (predeterminado), no escribe archivos con credenciales.
   * Solo genera el reporte agregado y el manifest.
   */
  readonly dryRun: boolean;
  /**
   * Conjunto de mongoIds explícitamente aprobados para exportar.
   * Requerido cuando dryRun=false. Si se provee en dry-run, también se valida.
   *
   * Garantiza que exportCognitoCsv() nunca exporte automáticamente todos los
   * usuarios READY sin una autorización explícita por lote.
   */
  readonly approvedMongoIds?: ReadonlySet<string>;
  /**
   * planId y planDigest del plan aprobado.
   * Requeridos cuando dryRun=false para vincular el CSV al plan.
   */
  readonly approvedPlanId?: string;
  readonly approvedPlanDigest?: string;
}

export interface ExportResult {
  readonly csvPath: string | null;
  readonly csvSha256: string | null;
  readonly exportManifestPath: string | null; // manifest privado con csvSha256; null en dry-run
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
  const { dryRun, outputDir, projectRoot, approvedMongoIds, approvedPlanId, approvedPlanDigest } =
    options;

  // ── Validar autorización del lote cuando no es dry-run ────────────────────
  if (!dryRun) {
    if (!approvedMongoIds || approvedMongoIds.size === 0) {
      throw new Error(
        'exportCognitoCsv: se requiere approvedMongoIds para exportar (dryRun=false). ' +
          'No se permite exportar sin un lote explícitamente aprobado.',
      );
    }
    if (!approvedPlanId || !approvedPlanDigest) {
      throw new Error(
        'exportCognitoCsv: se requieren approvedPlanId y approvedPlanDigest para exportar.',
      );
    }
  }

  // Validar ruta de salida — lanza si está dentro del repositorio
  const safeOutputDir = validateOutputPath(outputDir, projectRoot);

  const now = new Date().toISOString();
  const timestamp = now.replace(/[:.]/g, '-').slice(0, 19);

  // Separar READY de los demás
  const readyUsers = validatedUsers.filter((u) => u.status === 'READY');
  const skippedUsers = validatedUsers.filter((u) => u.status !== 'READY');

  // Detectar duplicados sobre todos los usuarios con email válido (no solo READY)
  const usersWithEmail = validatedUsers.filter((u) => u.normalizedEmail !== '');
  const allDuplicateGroups = findDuplicateEmails(
    usersWithEmail.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
  );
  const allDuplicateIds = new Set(allDuplicateGroups.flatMap((g) => g.mongoIds));

  // Usuarios READY sin duplicados de email — filtrados además por aprobación explícita
  const exportableUsers = readyUsers.filter((u) => {
    if (allDuplicateIds.has(u.mongoId)) return false;
    // Si se provee approvedMongoIds, solo exportar los aprobados
    if (approvedMongoIds) return approvedMongoIds.has(u.mongoId);
    // En dry-run sin approvedMongoIds: incluir todos los elegibles (solo para reporte)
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

  // ── Manifest (sin hashes, con ObjectIds y emails — sensible) ─────────────
  const exportedAt = dryRun ? null : now;
  const manifest: MigrationManifestEntry[] = [
    ...exportableUsers.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: u.status,
      bcryptCost: u.bcryptCost,
      exportedAt,
    })),
    ...[...skippedUsers, ...duplicateReadyUsers].map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      validationStatus: u.status,
      bcryptCost: u.bcryptCost > 0 ? u.bcryptCost : null,
      exportedAt: null,
    })),
  ];

  // ── Reporte de excepciones (sin hashes) ───────────────────────────────────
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

  // ── Escribir archivos — creación exclusiva, permisos 0o600 ───────────────
  // Manifests y reportes contienen ObjectIds y emails (información de identidad).
  const reportPath = join(safeOutputDir, `migration-report-${timestamp}.json`);
  const manifestPath = join(safeOutputDir, `migration-manifest-${timestamp}.json`);
  const exceptionsPath = join(safeOutputDir, `migration-exceptions-${timestamp}.json`);

  await writeExclusive(reportPath, JSON.stringify(report, null, 2));
  await writeExclusive(manifestPath, JSON.stringify(manifest, null, 2));
  await writeExclusive(exceptionsPath, JSON.stringify(exceptions, null, 2));

  // ── CSV sensible — solo si no es dry-run ─────────────────────────────────
  let csvPath: string | null = null;
  let csvSha256: string | null = null;
  let exportManifestPath: string | null = null;

  if (!dryRun) {
    const csvLines = [CSV_HEADER];
    for (const user of exportableUsers) {
      csvLines.push(buildCsvRow(user.cognitoUsername, user.normalizedEmail, user.passwordHash));
    }

    csvPath = join(safeOutputDir, `cognito-import-${timestamp}.csv`);
    await writeExclusive(csvPath, csvLines.join('\n'));
    csvSha256 = createHash('sha256').update(readFileSync(csvPath)).digest('hex');

    // Manifest privado: vincula el CSV al plan aprobado y registra su SHA-256
    const exportManifest: ExportManifest = {
      exportedAt: now,
      planId: approvedPlanId ?? '',
      planDigest: approvedPlanDigest ?? '',
      csvPath,
      csvSha256,
      exportedCount: exportableUsers.length,
      approvedMongoIds: approvedMongoIds ? [...approvedMongoIds].sort() : [],
    };
    exportManifestPath = join(safeOutputDir, `export-manifest-${timestamp}.json`);
    await writeExclusive(exportManifestPath, JSON.stringify(exportManifest, null, 2));
  }

  return {
    csvPath,
    csvSha256,
    exportManifestPath,
    manifestPath,
    reportPath,
    exceptionsPath,
    report,
    manifest,
    exportedCount: dryRun ? 0 : exportableUsers.length,
    skippedCount: skippedUsers.length + duplicateReadyUsers.length + notApprovedUsers.length,
  };
}
