/**
 * check-import-status.ts — Consulta de estado de un Import Job de Cognito.
 *
 * Uso:
 *   npm run migration:status -- --batch-dir <directorio-del-lote>
 *   npm run migration:status -- --job-id <jobId>
 *
 * --batch-dir lee el export-manifest.json del lote para obtener el JobId.
 * --job-id permite consultar un job existente sin necesitar el manifest
 *   (útil para jobs históricos como import-LRSr5CESBq cuyo manifest no
 *   tiene campo jobId).
 *
 * Ambos modos verifican la cuenta AWS mediante STS antes de consultar
 * Cognito, y validan que la respuesta corresponde al UserPool y JobId
 * solicitados.
 *
 * Solo operaciones de lectura. Nunca invoca CreateUserImportJob,
 * StartUserImportJob ni ninguna API de escritura.
 * No expone la URL prefirmada almacenada en los artefactos.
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
import { STSClient, GetCallerIdentityCommand } from '@aws-sdk/client-sts';
import { parseCognitoConfig, verifyCognitoDevTarget } from './cognito-config.js';

// ─── Cuenta AWS DEV autorizada ────────────────────────────────────────────────────────────────────────────────

/**
 * Único Account ID de AWS autorizado para operaciones de migración DEV.
 * Exportado para que las pruebas puedan verificar el valor exacto.
 */
export const COGNITO_DEV_AWS_ACCOUNT_ID = '191127002560';

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type ImportJobStatus =
  | 'SUCCEEDED'
  | 'SUCCEEDED_ZERO_IMPORTED'
  | 'NEEDS_REVIEW'
  | 'IN_PROGRESS'
  | 'PENDING'
  | 'FAILED'
  | 'STOPPED'
  | 'UNKNOWN';

export interface ImportJobStatusResult {
  readonly jobId: string;
  readonly status: ImportJobStatus;
  readonly rawStatus: string;
  readonly importedUsers: number;
  readonly failedUsers: number;
  readonly skippedUsers: number;
  readonly completionMessage: string | null;
}

export interface AwsAccountInfo {
  readonly accountId: string;
  readonly userId: string;
  readonly arn: string;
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
  return {
    jobId: typeof p['jobId'] === 'string' ? p['jobId'] : undefined,
    planId: p['planId'],
    planDigest: p['planDigest'],
    exportedCount: typeof p['exportedCount'] === 'number' ? p['exportedCount'] : 0,
  };
}

// ─── Verificación de cuenta AWS ───────────────────────────────────────────────

/**
 * Verifica la identidad de la cuenta AWS activa mediante STS GetCallerIdentity
 * y compara contra la cuenta DEV autorizada.
 *
 * Aborta si la cuenta no coincide con expectedAccountId, antes de cualquier
 * consulta Cognito. Solo lectura. No expone credenciales en el resultado.
 *
 * @param region             Región AWS.
 * @param expectedAccountId  Cuenta esperada (predeterminado: COGNITO_DEV_AWS_ACCOUNT_ID).
 * @param client             Cliente STS inyectable para tests.
 */
export async function verifyAwsAccount(
  region: string,
  expectedAccountId: string = COGNITO_DEV_AWS_ACCOUNT_ID,
  client?: STSClient,
): Promise<AwsAccountInfo> {
  const stsClient = client ?? new STSClient({ region });
  const response = await stsClient.send(new GetCallerIdentityCommand({}));

  if (!response.Account || !response.UserId || !response.Arn) {
    throw new Error('STS GetCallerIdentity no retornó Account, UserId o Arn.');
  }

  if (response.Account !== expectedAccountId) {
    throw new Error(
      `La cuenta AWS activa (${response.Account}) no es la cuenta DEV autorizada. ` +
        'Verifique las credenciales antes de continuar.',
    );
  }

  return {
    accountId: response.Account,
    userId: response.UserId,
    // ARN se incluye para trazabilidad operativa pero no se imprime en logs generales
    arn: response.Arn,
  };
}

// ─── Consulta de estado ───────────────────────────────────────────────────────

/**
 * Consulta el estado de un Import Job en Cognito.
 * Solo invoca DescribeUserImportJob — ninguna API de escritura.
 * Valida que la respuesta corresponde al UserPool y JobId solicitados.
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

  // Validar que la respuesta corresponde al UserPool y JobId solicitados
  if (job.UserPoolId !== undefined && job.UserPoolId !== userPoolId) {
    throw new Error(
      `La respuesta de AWS corresponde al UserPool "${job.UserPoolId}", no al solicitado "${userPoolId}".`,
    );
  }
  if (job.JobId !== undefined && job.JobId !== jobId) {
    throw new Error(
      `La respuesta de AWS corresponde al JobId "${job.JobId}", no al solicitado "${jobId}".`,
    );
  }

  const rawStatus = job.Status ?? 'Unknown';
  const importedUsers = job.ImportedUsers ?? 0;
  const failedUsers = job.FailedUsers ?? 0;
  const skippedUsers = job.SkippedUsers ?? 0;
  const completionMessage = job.CompletionMessage ?? null;

  const status = resolveStatus(rawStatus, importedUsers, failedUsers, skippedUsers);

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
  importedUsers: number,
  failedUsers: number,
  skippedUsers: number,
): ImportJobStatus {
  switch (rawStatus) {
    case 'Succeeded':
      if (failedUsers > 0 || skippedUsers > 0) return 'NEEDS_REVIEW';
      // Succeeded con cero importados no constituye evidencia de importación exitosa
      if (importedUsers === 0) return 'SUCCEEDED_ZERO_IMPORTED';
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

  // Resolver jobId desde --job-id o --batch-dir
  let jobId: string;
  let planInfo: string | null = null;

  const jobIdIdx = args.indexOf('--job-id');
  const batchDirIdx = args.indexOf('--batch-dir');

  if (jobIdIdx !== -1 && args[jobIdIdx + 1]) {
    jobId = args[jobIdIdx + 1] as string;
  } else if (batchDirIdx !== -1 && args[batchDirIdx + 1]) {
    const batchDir = args[batchDirIdx + 1] as string;
    let manifest: ExportManifestMinimal;
    try {
      manifest = loadExportManifest(batchDir);
    } catch (err) {
      console.error(`[ERROR] ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
    if (!manifest.jobId) {
      console.error('[ERROR] export-manifest.json no contiene jobId.');
      console.error('        Use --job-id <jobId> para consultar un job sin manifest actualizado.');
      process.exit(1);
    }
    jobId = manifest.jobId;
    planInfo = `${manifest.planId} (exportedCount=${manifest.exportedCount})`;
  } else {
    console.error('[ERROR] Uso: npm run migration:status -- --job-id <jobId>');
    console.error('             npm run migration:status -- --batch-dir <directorio-del-lote>');
    process.exit(1);
  }

  // Verificar cuenta AWS antes de consultar Cognito
  console.log('[INFO] Verificando cuenta AWS...');
  let accountInfo: AwsAccountInfo;
  try {
    accountInfo = await verifyAwsAccount(region);
  } catch (err) {
    console.error(
      `[ERROR] No se pudo verificar la cuenta AWS: ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(1);
  }
  // Mostrar solo accountId — no ARN ni userId en logs generales
  console.log(`[OK] Cuenta AWS DEV verificada: ${accountInfo.accountId} (${region})`);

  console.log(`[INFO] Consultando Import Job: ${jobId}`);
  console.log(`[INFO] User Pool: ${userPoolId}`);
  if (planInfo) console.log(`[INFO] Plan: ${planInfo}`);

  let result: ImportJobStatusResult;
  try {
    result = await describeImportJob(jobId, userPoolId, region);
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
  } else if (result.status === 'SUCCEEDED_ZERO_IMPORTED') {
    console.log('');
    console.log('[ALERTA] AWS reporta Succeeded pero importedUsers=0.');
    console.log('         No existe evidencia de que se importaron identidades.');
    console.log('         Revisar CloudWatch y reconciliar antes de declarar éxito.');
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
