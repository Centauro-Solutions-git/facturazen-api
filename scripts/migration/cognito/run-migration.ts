/**
 * run-migration.ts — CLI del migrador MongoDB → Amazon Cognito DEV.
 *
 * Uso:
 *   npm run migration:plan
 *   npm run migration:export
 *
 * Modos disponibles:
 *   --plan      Lee MongoDB, valida usuarios, clasifica elegibilidad y genera
 *               plan completo con planDigest. Sin hashes. Sin modificaciones.
 *
 *   --export    Exportación controlada. Requiere:
 *               - PLAN_PATH: ruta al plan generado por --plan
 *               - APPROVAL_PATH: ruta al archivo de aprobación operativa
 *               - COGNITO_USER_POOL_ID: ID del User Pool DEV
 *               - COGNITO_REGION: región AWS (us-west-2)
 *               Ejecuta authorizeAndExport() con los controles completos.
 *               Máximo 5 usuarios por lote (piloto).
 *
 * Modos bloqueados:
 *   --reconcile Bloqueado hasta implementar integración Cognito SDK (03-C).
 *
 * Variables de entorno requeridas (todos los modos):
 *   MONGO_URI   URI de conexión MongoDB (TLS obligatorio)
 *   MONGO_DB    Nombre de la base de datos
 *
 * Variables de entorno adicionales para --export:
 *   PLAN_PATH          Ruta al archivo JSON del plan (0o600, fuera del repo)
 *   APPROVAL_PATH      Ruta al archivo de aprobación operativa (0o600)
 *   COGNITO_USER_POOL_ID  ID del User Pool DEV (us-west-2_pIZfZtFpx)
 *   COGNITO_REGION     Región AWS (us-west-2)
 *
 * Variables de entorno opcionales:
 *   OUTPUT_DIR  Directorio de salida fuera del repositorio
 *               (predeterminado: /tmp/fz-migration)
 *
 * Restricciones:
 *   - Solo lectura en MongoDB. No modifica ningún documento.
 *   - No crea ni modifica recursos Cognito.
 *   - No exporta hashes en modo plan.
 *   - No registra URIs de conexión ni credenciales en logs.
 *   - No imprime ObjectIds en logs generales.
 *   - No acepta hooks _validateCsvFn ni _renameFn desde el CLI.
 *   - No exporta automáticamente todos los usuarios READY.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chmod, writeFile } from 'node:fs/promises';
import { existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import type { MongoUser } from './models.js';
import { createMongoClient, sanitizeMongoError } from './mongo-client.js';
import { validateUsers } from './validate-users.js';
import { buildFullPlan } from './migration-plan.js';
import { validateOutputPath } from './utils.js';
import { authorizeAndExport } from './export-authorization.js';
import {
  parseCognitoConfig,
  verifyCognitoDevTarget,
  summarizeCognitoConfig,
} from './cognito-config.js';

// Raíz del repositorio — tres niveles arriba de scripts/migration/cognito/
const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

// ─── Parseo de argumentos ─────────────────────────────────────────────────────

type Mode = 'plan' | 'export';

function parseArgs(argv: string[]): { mode: Mode } {
  if (argv.includes('--reconcile')) {
    console.error(
      '[ERROR] --reconcile está bloqueado hasta implementar integración Cognito SDK (03-C).',
    );
    process.exit(1);
  }

  const KNOWN_FLAGS = new Set(['--plan', '--export']);
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      if (!KNOWN_FLAGS.has(arg)) {
        console.error(`[ERROR] Argumento desconocido: ${arg}`);
        console.error('  Uso: --plan | --export');
        process.exit(1);
      }
    } else {
      console.error(`[ERROR] Argumento posicional inesperado: ${arg}`);
      console.error('  Uso: --plan | --export');
      process.exit(1);
    }
  }

  if (argv.includes('--export')) {
    return { mode: 'export' };
  }

  return { mode: 'plan' };
}

// ─── Lectura de usuarios MongoDB ──────────────────────────────────────────────

async function readMongoUsers(mongoUri: string, mongoDb: string): Promise<MongoUser[]> {
  console.log('[INFO] Conectando a MongoDB...');
  const client = await createMongoClient(mongoUri);

  try {
    await client.connect();
    console.log('[OK] Conectado a MongoDB (solo lectura)');

    const collection = client.db(mongoDb).collection('users');
    const total = await collection.countDocuments();
    console.log(`[INFO] Total de documentos en users: ${total}`);

    const docs = await collection
      .find({}, { projection: { _id: 1, email: 1, password: 1, active: 1 } })
      .toArray();

    return docs.map((doc) => ({
      _id: doc._id.toString(),
      email: typeof doc.email === 'string' ? doc.email : null,
      password: typeof doc.password === 'string' ? doc.password : null,
      active: typeof doc.active === 'boolean' ? doc.active : doc.active === null ? null : undefined,
    }));
  } catch (err) {
    if (err instanceof Error) {
      throw new Error(`Error al leer MongoDB: ${sanitizeMongoError(err.message)}`, { cause: err });
    }
    throw new Error('Error desconocido al leer MongoDB', { cause: err });
  } finally {
    await client.close();
    console.log('[INFO] Conexión MongoDB cerrada');
  }
}

// ─── Escritura exclusiva de archivos sensibles ────────────────────────────────

async function writeExclusive(filePath: string, content: string): Promise<void> {
  if (existsSync(filePath) && lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Ruta de archivo es un enlace simbólico: ${filePath}`);
  }
  await writeFile(filePath, content, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });
  await chmod(filePath, 0o600);
}

// ─── Modo plan ────────────────────────────────────────────────────────────────

async function runPlan(mongoUri: string, mongoDb: string, outputDir: string): Promise<void> {
  console.log('[INFO] Modo: plan');
  console.log(`[INFO] Base de datos: ${mongoDb}`);
  console.log(`[INFO] Directorio de salida: ${outputDir}`);

  const rawUsers = await readMongoUsers(mongoUri, mongoDb);

  console.log('[INFO] Validando usuarios...');
  const summary = validateUsers(rawUsers);

  console.log('[INFO] Resultados de validación:');
  console.log(`  Total            : ${summary.total}`);
  console.log(`  READY            : ${summary.ready}`);
  console.log(`  INVALID_EMAIL    : ${summary.invalidEmail}`);
  console.log(`  UNSUPPORTED_HASH : ${summary.unsupportedHash}`);
  console.log(`  INCOMPLETE_RECORD: ${summary.incompleteRecord}`);
  console.log(`  REQUIRES_REVIEW  : ${summary.requiresReview}`);
  console.log(`  Grupos email dup : ${summary.duplicateEmailGroups}`);
  console.log(`  Registros dup    : ${summary.duplicateEmailRecords}`);

  console.log('[INFO] Construyendo plan...');
  const plan = buildFullPlan(summary.validated);

  console.log('[INFO] Resultados del plan:');
  console.log(`  planId           : ${plan.planId}`);
  console.log(`  planDigest       : ${plan.planDigest}`);
  console.log(`  Total usuarios   : ${plan.totalUsers}`);
  console.log(`  ELIGIBLE         : ${plan.eligible}`);
  console.log(`  INELIGIBLE       : ${plan.ineligible}`);
  console.log(`  DUPLICATE_EMAIL  : ${plan.duplicateEmail}`);

  const safeOutputDir = validateOutputPath(outputDir, PROJECT_ROOT);
  const timestamp = plan.generatedAt.replace(/[:.]/g, '-').slice(0, 19);
  const planPath = join(safeOutputDir, `migration-plan-${timestamp}.json`);
  await writeExclusive(planPath, JSON.stringify(plan, null, 2));

  console.log('[OK] Archivos generados:');
  console.log(`  Plan: ${planPath}`);
  console.log('[OK] Plan completado. No se escribieron hashes ni se modificó MongoDB.');
  console.log('[NOTA] Para exportar: configure PLAN_PATH, APPROVAL_PATH, COGNITO_USER_POOL_ID,');
  console.log('       COGNITO_REGION y ejecute npm run migration:export');
}

// ─── Modo export ──────────────────────────────────────────────────────────────

async function runExport(mongoUri: string, mongoDb: string, outputDir: string): Promise<void> {
  console.log('[INFO] Modo: export');
  console.log(`[INFO] Base de datos: ${mongoDb}`);
  console.log(`[INFO] Directorio de salida: ${outputDir}`);

  // ── Verificar configuración obligatoria ──────────────────────────────────
  const planPath = process.env['PLAN_PATH'];
  const approvalPath = process.env['APPROVAL_PATH'];

  if (!planPath || !planPath.trim()) {
    console.error('[ERROR] Variable de entorno PLAN_PATH no configurada.');
    console.error('        Genere un plan con: npm run migration:plan');
    process.exit(1);
  }
  if (!approvalPath || !approvalPath.trim()) {
    console.error('[ERROR] Variable de entorno APPROVAL_PATH no configurada.');
    console.error('        Cree el archivo de aprobación con createApproval() antes de exportar.');
    process.exit(1);
  }

  // ── Verificar configuración Cognito DEV ──────────────────────────────────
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

  console.log(
    `[OK] Configuración Cognito DEV verificada: ${summarizeCognitoConfig(cognitoResult.config)}`,
  );
  console.log(`[INFO] Plan: ${planPath.trim()}`);
  console.log(`[INFO] Aprobación: ${approvalPath.trim()}`);

  // ── Leer usuarios actuales de MongoDB ────────────────────────────────────
  const rawUsers = await readMongoUsers(mongoUri, mongoDb);

  console.log('[INFO] Validando usuarios actuales...');
  const summary = validateUsers(rawUsers);

  console.log('[INFO] Resultados de validación (estado actual):');
  console.log(`  Total            : ${summary.total}`);
  console.log(`  READY            : ${summary.ready}`);
  console.log(`  INVALID_EMAIL    : ${summary.invalidEmail}`);
  console.log(`  UNSUPPORTED_HASH : ${summary.unsupportedHash}`);
  console.log(`  INCOMPLETE_RECORD: ${summary.incompleteRecord}`);
  console.log(`  REQUIRES_REVIEW  : ${summary.requiresReview}`);
  console.log(`  Grupos email dup : ${summary.duplicateEmailGroups}`);
  console.log(`  Registros dup    : ${summary.duplicateEmailRecords}`);

  // ── Ejecutar exportación autorizada ──────────────────────────────────────
  // authorizeAndExport ejecuta en secuencia:
  //   1. loadAndVerifyPlan   — integridad del plan + consistencia MongoDB
  //   2. loadAndVerifyApproval — aprobación vinculada al planDigest
  //   3. verifyBatchExact    — lote ⊆ ELIGIBLE, sin duplicados
  //   4. exportCognitoCsv    — staging → artefactos → validateCsv → rename atómico
  //
  // No se pasan _validateCsvFn ni _renameFn: el CLI siempre usa las
  // implementaciones reales. Los hooks son exclusivos de los tests.
  console.log('[INFO] Ejecutando exportación autorizada...');
  const safeOutputDir = validateOutputPath(outputDir, PROJECT_ROOT);

  const exportResult = await authorizeAndExport(
    planPath.trim(),
    approvalPath.trim(),
    summary.validated,
    {
      outputDir: safeOutputDir,
      projectRoot: PROJECT_ROOT,
    },
  );

  if (!exportResult.ok) {
    console.error(`[ERROR] Exportación rechazada: ${exportResult.reason}`);
    process.exit(1);
  }

  const result = exportResult.result;

  // ── Verificar resultados ──────────────────────────────────────────────────
  if (result.exportedCount === 0) {
    console.error('[ERROR] La exportación completó pero no exportó ningún usuario.');
    console.error('        Verifique que el lote aprobado contenga usuarios ELIGIBLE.');
    process.exit(1);
  }

  // ── Registrar resultados (sin hashes, sin emails, sin contenido CSV) ──────
  console.log('[OK] Exportación completada:');
  console.log(
    `  Lote             : ${result.csvPath ? result.csvPath.split('/').slice(-2, -1)[0] : 'desconocido'}`,
  );
  console.log(`  Usuarios aprobados: ${result.exportedCount + result.skippedCount}`);
  console.log(`  Exportados       : ${result.exportedCount}`);
  console.log(`  Omitidos         : ${result.skippedCount}`);
  console.log(`  Integridad CSV   : SHA-256 verificado`);
  console.log(
    `  Artefactos en    : ${result.csvPath ? result.csvPath.split('/').slice(0, -1).join('/') : 'desconocido'}`,
  );
  console.log('[OK] CSV listo para importación manual en Cognito DEV.');
  console.log(
    '[NOTA] El CSV contiene hashes bcrypt. Elimínelo inmediatamente después de importar.',
  );
  console.log('[NOTA] La reconciliación post-importación requiere AUTH-MIG-04 03-C (pendiente).');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { mode } = parseArgs(process.argv.slice(2));

  const mongoUri = process.env['MONGO_URI'];
  const mongoDb = process.env['MONGO_DB'];
  const outputDir = process.env['OUTPUT_DIR'] ?? '/tmp/fz-migration';

  if (!mongoUri || !mongoDb) {
    console.error('[ERROR] Variables de entorno requeridas: MONGO_URI, MONGO_DB');
    console.error('        OUTPUT_DIR es opcional (predeterminado: /tmp/fz-migration)');
    process.exit(1);
  }

  if (mode === 'export') {
    await runExport(mongoUri, mongoDb, outputDir);
  } else {
    await runPlan(mongoUri, mongoDb, outputDir);
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'error desconocido';
  console.error(`[ERROR] ${message}`);
  process.exit(1);
});
