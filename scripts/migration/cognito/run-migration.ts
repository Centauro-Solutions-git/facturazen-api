/**
 * run-migration.ts — CLI del migrador MongoDB → Amazon Cognito DEV.
 *
 * Uso:
 *   npm run migration:plan
 *   npm run migration:export   (bloqueado — requiere autorización explícita)
 *
 * Modos disponibles:
 *   --plan      Lee MongoDB, valida usuarios, clasifica elegibilidad y genera
 *               plan completo con planDigest. Sin hashes. Sin modificaciones.
 *
 * Modos bloqueados (requieren autorización explícita y cambio de código):
 *   --export    Bloqueado hasta validar mecanismos con fixtures sintéticos
 *               y recibir autorización operativa.
 *   --reconcile Bloqueado hasta implementar integración Cognito SDK (03-C).
 *
 * Variables de entorno requeridas:
 *   MONGO_URI   URI de conexión MongoDB (TLS obligatorio)
 *   MONGO_DB    Nombre de la base de datos
 *
 * Variables de entorno opcionales:
 *   OUTPUT_DIR  Directorio de salida fuera del repositorio
 *               (predeterminado: /tmp/fz-migration)
 *
 * Restricciones:
 *   - Solo lectura en MongoDB. No modifica ningún documento.
 *   - No accede a Cognito en esta fase.
 *   - No exporta hashes en modo plan.
 *   - No registra URIs de conexión ni credenciales en logs.
 *   - No imprime ObjectIds en logs generales.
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

// Raíz del repositorio — tres niveles arriba de scripts/migration/cognito/
const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

// ─── Parseo de argumentos ─────────────────────────────────────────────────────

type Mode = 'plan';

function parseArgs(argv: string[]): { mode: Mode } {
  if (argv.includes('--export')) {
    console.error(
      '[ERROR] --export está bloqueado. Requiere autorización explícita y cambio de código.',
    );
    process.exit(1);
  }
  if (argv.includes('--reconcile')) {
    console.error(
      '[ERROR] --reconcile está bloqueado hasta implementar integración Cognito SDK (03-C).',
    );
    process.exit(1);
  }

  const KNOWN_FLAGS = new Set(['--plan']);
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      if (!KNOWN_FLAGS.has(arg)) {
        console.error(`[ERROR] Argumento desconocido: ${arg}`);
        console.error('  Uso: --plan');
        process.exit(1);
      }
    } else {
      console.error(`[ERROR] Argumento posicional inesperado: ${arg}`);
      console.error('  Uso: --plan');
      process.exit(1);
    }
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

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  parseArgs(process.argv.slice(2));

  const mongoUri = process.env['MONGO_URI'];
  const mongoDb = process.env['MONGO_DB'];
  const outputDir = process.env['OUTPUT_DIR'] ?? '/tmp/fz-migration';

  if (!mongoUri || !mongoDb) {
    console.error('[ERROR] Variables de entorno requeridas: MONGO_URI, MONGO_DB');
    console.error('        OUTPUT_DIR es opcional (predeterminado: /tmp/fz-migration)');
    process.exit(1);
  }

  console.log('[INFO] Modo: plan');
  console.log(`[INFO] Base de datos: ${mongoDb}`);
  console.log(`[INFO] Directorio de salida: ${outputDir}`);

  // ── Leer y validar usuarios ───────────────────────────────────────────────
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

  // ── Construir plan ────────────────────────────────────────────────────────
  console.log('[INFO] Construyendo plan...');
  const plan = buildFullPlan(summary.validated);

  console.log('[INFO] Resultados del plan:');
  console.log(`  planId           : ${plan.planId}`);
  console.log(`  planDigest       : ${plan.planDigest}`);
  console.log(`  Total usuarios   : ${plan.totalUsers}`);
  console.log(`  ELIGIBLE         : ${plan.eligible}`);
  console.log(`  INELIGIBLE       : ${plan.ineligible}`);
  console.log(`  DUPLICATE_EMAIL  : ${plan.duplicateEmail}`);

  // ── Escribir plan ─────────────────────────────────────────────────────────
  const safeOutputDir = validateOutputPath(outputDir, PROJECT_ROOT);
  const timestamp = plan.generatedAt.replace(/[:.]/g, '-').slice(0, 19);

  // Plan público: sin hashes, con elegibilidad y estadísticas
  // FullPlanEntry no contiene passwordHash por diseño — salvaguarda adicional
  const planPath = join(safeOutputDir, `migration-plan-${timestamp}.json`);
  await writeExclusive(planPath, JSON.stringify(plan, null, 2));

  console.log('[OK] Archivos generados:');
  console.log(`  Plan: ${planPath}`);
  console.log('[OK] Plan completado. No se escribieron hashes ni se modificó MongoDB.');
  console.log('[NOTA] Para exportar, se requiere autorización explícita (--export bloqueado).');
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'error desconocido';
  console.error(`[ERROR] ${message}`);
  process.exit(1);
});
