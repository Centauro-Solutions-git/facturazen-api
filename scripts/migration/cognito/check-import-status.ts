/**
 * check-import-status.ts — Consulta de estado de un Import Job de Cognito.
 *
 * Uso:
 *   npm run migration:status -- --batch-dir <directorio-del-lote>
 *
 * Lee el export-manifest.json del lote para obtener el JobId y consulta
 * DescribeUserImportJob en AWS Cognito. Solo operaciones de lectura.
 *
 * Nunca invoca CreateUserImportJob, StartUserImportJob ni ninguna API de
 * escritura. No expone la URL prefirmada almacenada en los artefactos.
 *
 * Variables de entorno requeridas:
 *   COGNITO_USER_POOL_ID  ID del User Pool DEV (us-west-2_pIZfZtFpx)
 *   COGNITO_REGION        Región AWS (us-west-2)
 *
 * Salida de estado:
 *   SUCCEEDED       — job completado sin filas fallidas ni omitidas
 *   NEEDS_REVIEW    — job completado pero con filas fallidas u omitidas
 *   IN_PROGRESS     — job en ejecución
 *   PENDING         — job creado pero no iniciado
 *   FAILED          — job terminó con error
 *   STOPPED         — job detenido manualmente
 *   UNKNOWN         — estado no reconocido
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CognitoIdentityProviderClient,
  DescribeUserImportJobCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { parseCognitoConfig, verifyCognitoDevTarget } from './cognito-config.js';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type ImportJobStatus =
  'SUCCEEDED' | 'NEEDS_REVIEW' | 'IN_PROGRESS' | 'PENDING' | 'FAILED' | 'STOPPED' | 'UNKNOWN';

export interface ImportJobStatusResult {
  readonly jobId: string;
  readonly status: ImportJobStatus;
  readonly rawStatus: string;
  readonly importedUsers: number;
  readonly failedUsers: number;
  readonly skippedUsers: number;
  readonly completionMessage: string | null;
}

// ─── Estructura mínima del export-manifest ────────────────────────────────────

interface ExportManifestMinimal {
  readonly jobId?: string | undefined;
  readonly planId: string;
  readonly planDigest: string;
  readonly exportedCount: number;
}

// ─── Carga del manifest ───────────────────────────────────────────────────────

export function loadExportManifest(batchDir: string): ExportManifestMinimal {
  const manifestPath = resolve(batchDir, 'export-manifest.json');
  let raw: string;
  try {
    raw = readFileSync(manifestPath, 'utf-8');
  } catch {
    throw new Error(`No se pudo leer export-manifest.json en: ${batchDir}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('export-manifest.json no es JSON válido.');
  }
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('export-manifest.json no tiene la estructura esperada.');
  }
  const p = parsed as Record<string, unknown>;
  if (typeof p['planId'] !== 'string' || typeof p['planDigest'] !== 'string') {
    throw new Error('export-manifest.json no contiene planId o planDigest válidos.');
  }
  const planId = p['planId'];
  const planDigest = p['planDigest'];
  if (typeof planId !== 'string' || typeof planDigest !== 'string') {
    throw new Error('export-manifest.json: planId o planDigest inválidos.');
  }
  return {
    jobId: typeof p['jobId'] === 'string' ? p['jobId'] : undefined,
    planId,
    planDigest,
    exportedCount: typeof p['exportedCount'] === 'number' ? p['exportedCount'] : 0,
  };
}

// ─── Consulta de estado ───────────────────────────────────────────────────────

/**
 * Consulta el estado de un Import Job en Cognito.
 * Solo invoca DescribeUserImportJob — ninguna API de escritura.
 *
 * @param jobId      ID del Import Job (ej. "import-LRSr5CESBq").
 * @param userPoolId ID del User Pool.
 * @param region     Región AWS.
 * @param client     Cliente Cognito inyectable para tests.
 */
export async function describeImportJob(
  jobId: string,
  userPoolId: string,
  region: string,
  client?: CognitoIdentityProviderClient,
): Promise<ImportJobStatusResult> {
  const cognitoClient = client ?? new CognitoIdentityProviderClient({ region });

  const command = new DescribeUserImportJobCommand({
    UserPoolId: userPoolId,
    JobId: jobId,
  });

  const response = await cognitoClient.send(command);
  const job = response.UserImportJob;

  if (!job) {
    throw new Error(`DescribeUserImportJob no retornó datos para el job: ${jobId}`);
  }

  const rawStatus = job.Status ?? 'Unknown';
  const importedUsers = job.ImportedUsers ?? 0;
  const failedUsers = job.FailedUsers ?? 0;
  const skippedUsers = job.SkippedUsers ?? 0;
  const completionMessage = job.CompletionMessage ?? null;

  const status = resolveStatus(rawStatus, failedUsers, skippedUsers);

  return {
    jobId,
    status,
    rawStatus,
    importedUsers,
    failedUsers,
    skippedUsers,
    completionMessage,
  };
}

function resolveStatus(
  rawStatus: string,
  failedUsers: number,
  skippedUsers: number,
): ImportJobStatus {
  switch (rawStatus) {
    case 'Succeeded':
      // Job completado — verificar si hay filas fallidas u omitidas
      if (failedUsers > 0 || skippedUsers > 0) return 'NEEDS_REVIEW';
      return 'SUCCEEDED';
    case 'InProgress':
      return 'IN_PROGRESS';
    case 'Pending':
      return 'PENDING';
    case 'Failed':
      return 'FAILED';
    case 'Stopped':
      return 'STOPPED';
    default:
      return 'UNKNOWN';
  }
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const batchDirIdx = args.indexOf('--batch-dir');
  if (batchDirIdx === -1 || !args[batchDirIdx + 1]) {
    console.error('[ERROR] Uso: npm run migration:status -- --batch-dir <directorio-del-lote>');
    process.exit(1);
  }
  const batchDir = args[batchDirIdx + 1] as string;

  // Verificar configuración Cognito DEV
  const cognitoResult = parseCognitoConfig(process.env);
  if (!cognitoResult.ok) {
    console.error(`[ERROR] Configuración Cognito inválida: ${cognitoResult.reason}`);
    process.exit(1);
  }
  const devTargetResult = verifyCognitoDevTarget(cognitoResult.config);
  if (!devTargetResult.ok) {
    console.error(`[ERROR] Verificación de destino DEV fallida: ${devTargetResult.reason}`);
    process.exit(1);
  }

  const { userPoolId, region } = cognitoResult.config;

  // Cargar manifest del lote
  let manifest: ExportManifestMinimal;
  try {
    manifest = loadExportManifest(batchDir);
  } catch (err) {
    console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }

  if (!manifest.jobId) {
    console.error('[ERROR] export-manifest.json no contiene jobId.');
    console.error('        El Import Job debe registrarse en el manifest después de crearlo.');
    process.exit(1);
  }

  console.log(`[INFO] Consultando Import Job: ${manifest.jobId}`);
  console.log(`[INFO] User Pool: ${userPoolId} (${region})`);
  console.log(`[INFO] Plan ID: ${manifest.planId}`);

  let result: ImportJobStatusResult;
  try {
    result = await describeImportJob(manifest.jobId, userPoolId, region);
  } catch (err) {
    console.error(
      `[ERROR] No se pudo consultar el Import Job: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }

  console.log('');
  console.log('[INFO] Estado del Import Job:');
  console.log(`  JobId            : ${result.jobId}`);
  console.log(`  Estado           : ${result.status} (raw: ${result.rawStatus})`);
  console.log(`  Importados       : ${result.importedUsers}`);
  console.log(`  Fallidos         : ${result.failedUsers}`);
  console.log(`  Omitidos         : ${result.skippedUsers}`);
  if (result.completionMessage) {
    console.log(`  Mensaje          : ${result.completionMessage}`);
  }

  if (result.status === 'NEEDS_REVIEW') {
    console.log('');
    console.log('[ALERTA] El job completó pero tiene filas fallidas u omitidas.');
    console.log('         Revisar los logs de CloudWatch del Import Job antes de continuar.');
    console.log('         No declarar la migración exitosa con esta discrepancia.');
  } else if (result.status === 'SUCCEEDED') {
    console.log('');
    console.log('[OK] Import Job completado sin errores.');
    console.log('     Proceder con la reconciliación (AUTH-MIG-04 03-C pendiente).');
  } else if (result.status === 'FAILED' || result.status === 'STOPPED') {
    console.log('');
    console.log(`[ERROR] El Import Job terminó con estado ${result.status}.`);
    console.log('        Revisar CloudWatch y corregir antes de reintentar.');
  }
}

// Guarda ESM: solo ejecutar main() cuando este archivo es el punto de entrada directo
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'error desconocido';
    console.error(`[ERROR] ${message}`);
    process.exit(1);
  });
}
