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
import { join } from 'node:path';
import type { MigrationManifestEntry, MigrationReport, ValidatedUser } from './models.js';
import { escapeCsvValue, findDuplicateEmails, validateOutputPath } from './utils.js';

// ─── Cabecera oficial del CSV de Cognito ─────────────────────────────────────
//
// Columnas según la plantilla oficial del User Pool utilizada en la PoC DEV.
// Orden y nombres exactos requeridos por la API de importación de Cognito.
//
// cognito:username     — username técnico (fz-<objectId>)
// cognito:mfa_enabled  — MFA deshabilitado en importación
// cognito:password     — hash bcrypt $2a$ (costo 10 o 12)
// email                — dirección de correo normalizada
// email_verified       — FALSE: no se asume verificación sin evidencia de titularidad
const CSV_HEADER = 'cognito:username,cognito:mfa_enabled,cognito:password,email,email_verified';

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
}

export interface ExportResult {
  readonly csvPath: string | null; // null en dry-run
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
  const { dryRun, outputDir, projectRoot } = options;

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

  // Usuarios READY sin duplicados de email
  const exportableUsers = readyUsers.filter((u) => !allDuplicateIds.has(u.mongoId));
  const duplicateReadyUsers = readyUsers.filter((u) => allDuplicateIds.has(u.mongoId));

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
  ];

  // ── Escribir archivos — todos con permisos 0o600 ──────────────────────────
  // Manifests y reportes contienen ObjectIds y emails (información de identidad).
  const reportPath = join(safeOutputDir, `migration-report-${timestamp}.json`);
  const manifestPath = join(safeOutputDir, `migration-manifest-${timestamp}.json`);
  const exceptionsPath = join(safeOutputDir, `migration-exceptions-${timestamp}.json`);

  await writeFile(reportPath, JSON.stringify(report, null, 2), { encoding: 'utf-8', mode: 0o600 });
  await chmod(reportPath, 0o600);
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await chmod(manifestPath, 0o600);
  await writeFile(exceptionsPath, JSON.stringify(exceptions, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  });
  await chmod(exceptionsPath, 0o600);

  // ── CSV sensible — solo si no es dry-run ─────────────────────────────────
  let csvPath: string | null = null;

  if (!dryRun) {
    const csvLines = [CSV_HEADER];

    for (const user of exportableUsers) {
      const line = [
        escapeCsvValue(user.cognitoUsername),
        'FALSE', // mfa_enabled
        escapeCsvValue(user.passwordHash), // hash bcrypt
        escapeCsvValue(user.normalizedEmail),
        'FALSE', // email_verified — no se asume verificación
      ].join(',');
      csvLines.push(line);
    }

    csvPath = join(safeOutputDir, `cognito-import-${timestamp}.csv`);
    await writeFile(csvPath, csvLines.join('\n'), { encoding: 'utf-8', mode: 0o600 });
    await chmod(csvPath, 0o600);
  }

  return {
    csvPath,
    manifestPath,
    reportPath,
    exceptionsPath,
    report,
    manifest,
    exportedCount: dryRun ? 0 : exportableUsers.length,
    skippedCount: skippedUsers.length + duplicateReadyUsers.length,
  };
}
