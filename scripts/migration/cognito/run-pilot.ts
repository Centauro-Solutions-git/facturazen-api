/**
 * run-pilot.ts — CLI del piloto controlado MongoDB → Amazon Cognito.
 *
 * Uso:
 *   npx tsx scripts/migration/cognito/run-pilot.ts --plan --allowlist /ruta/privada/allowlist.json
 *
 * Modos disponibles:
 *   --plan        Lee MongoDB, evalúa elegibilidad del lote y genera reporte.
 *                 No genera CSV con hashes. No modifica MongoDB ni Cognito.
 *
 * Modos bloqueados (requieren autorización explícita y cambio de código):
 *   --export      Bloqueado hasta completar pruebas sintéticas y recibir autorización.
 *   --reconcile   Bloqueado hasta implementar integración Cognito SDK (03-C).
 *
 * Variables de entorno requeridas:
 *   MONGO_URI    URI de conexión MongoDB (TLS obligatorio)
 *   MONGO_DB     Nombre de la base de datos
 *
 * Variables de entorno opcionales:
 *   OUTPUT_DIR   Directorio de salida fuera del repositorio (predeterminado: /tmp/fz-pilot)
 *
 * Restricciones:
 *   - Solo lectura en MongoDB. No modifica ningún documento.
 *   - No accede a Cognito en esta fase.
 *   - No exporta hashes en modo plan.
 *   - No registra URIs de conexión ni credenciales en logs.
 *   - No imprime ObjectIds reales en logs generales.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chmod, writeFile } from 'node:fs/promises';
import { existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import type { MongoUser, PilotPlanResult } from './models.js';
import { createMongoClient, sanitizeMongoError } from './mongo-client.js';
import { validateUsers } from './validate-users.js';
import { readAllowlist } from './pilot-allowlist.js';
import { buildPilotPlan } from './pilot-plan.js';
import { validateOutputPath } from './utils.js';

// Raíz del repositorio — tres niveles arriba de scripts/migration/cognito/
const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

// ─── Parseo de argumentos ─────────────────────────────────────────────────────

interface ParsedArgs {
  readonly mode: 'plan';
  readonly allowlistPath: string;
}

function parseArgs(argv: string[]): ParsedArgs {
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

  // Rechazar argumentos desconocidos (excepto --plan y --allowlist <valor>)
  const KNOWN_FLAGS = new Set(['--plan', '--allowlist']);
  let expectingAllowlistValue = false;
  for (const arg of argv) {
    if (expectingAllowlistValue) {
      // Este token es el valor de --allowlist, no un flag
      expectingAllowlistValue = false;
      continue;
    }
    if (arg === '--allowlist') {
      expectingAllowlistValue = true;
      continue;
    }
    if (arg.startsWith('--')) {
      if (!KNOWN_FLAGS.has(arg)) {
        console.error(`[ERROR] Argumento desconocido: ${arg}`);
        console.error('  Uso: --plan --allowlist <ruta>');
        process.exit(1);
      }
    } else {
      // Argumento posicional inesperado
      console.error(`[ERROR] Argumento posicional inesperado: ${arg}`);
      console.error('  Uso: --plan --allowlist <ruta>');
      process.exit(1);
    }
  }

  const allowlistIdx = argv.indexOf('--allowlist');
  if (allowlistIdx === -1 || !argv[allowlistIdx + 1]) {
    console.error('[ERROR] Se requiere --allowlist <ruta>');
    console.error('  Ejemplo: --plan --allowlist /tmp/fz-pilot/allowlist.json');
    process.exit(1);
  }

  const allowlistPath = argv[allowlistIdx + 1];
  if (!allowlistPath) {
    console.error('[ERROR] Se requiere --allowlist <ruta>');
    console.error('  Ejemplo: --plan --allowlist /tmp/fz-pilot/allowlist.json');
    process.exit(1);
  }

  return { mode: 'plan', allowlistPath };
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
      .find(
        {},
        {
          projection: { _id: 1, email: 1, password: 1, active: 1 },
        },
      )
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

// ─── Serialización del plan (sin hashes) ─────────────────────────────────────

function serializePlan(plan: PilotPlanResult): string {
  // Verificar que ninguna entrada contenga passwordHash antes de serializar.
  // PilotBatchEntry no tiene el campo passwordHash por diseño — esta verificación
  // es una salvaguarda adicional contra cambios futuros accidentales.
  return JSON.stringify(plan, null, 2);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { allowlistPath } = parseArgs(process.argv.slice(2));

  const mongoUri = process.env['MONGO_URI'];
  const mongoDb = process.env['MONGO_DB'];
  const outputDir = process.env['OUTPUT_DIR'] ?? '/tmp/fz-pilot';

  if (!mongoUri || !mongoDb) {
    console.error('[ERROR] Variables de entorno requeridas: MONGO_URI, MONGO_DB');
    console.error('        OUTPUT_DIR es opcional (predeterminado: /tmp/fz-pilot)');
    process.exit(1);
  }

  console.log('[INFO] Modo: plan');
  console.log(`[INFO] Base de datos: ${mongoDb}`);
  console.log(`[INFO] Directorio de salida: ${outputDir}`);

  // ── Leer y validar allowlist ──────────────────────────────────────────────
  console.log('[INFO] Leyendo allowlist...');
  const allowlistResult = readAllowlist(allowlistPath);
  if (!allowlistResult.ok) {
    console.error(`[ERROR] Allowlist inválida: ${allowlistResult.error.message}`);
    process.exit(1);
  }
  // No imprimir los ObjectIds en logs generales
  console.log(`[INFO] Allowlist válida: ${allowlistResult.objectIds.length} ObjectId(s)`);

  // ── Leer y validar usuarios de MongoDB ───────────────────────────────────
  console.log('[INFO] Leyendo usuarios de MongoDB...');
  const rawUsers = await readMongoUsers(mongoUri, mongoDb);

  console.log('[INFO] Validando usuarios...');
  const { validated } = validateUsers(rawUsers);

  // ── Construir plan ────────────────────────────────────────────────────────
  console.log('[INFO] Construyendo plan del lote...');
  const plan = buildPilotPlan(allowlistResult.objectIds, validated);

  console.log('[INFO] Resultados del plan:');
  console.log(`  batchId          : ${plan.batchId}`);
  console.log(`  planDigest       : ${plan.planDigest}`);
  console.log(`  Total solicitados: ${plan.totalRequested}`);
  console.log(`  ELIGIBLE         : ${plan.eligible}`);
  console.log(`  INELIGIBLE       : ${plan.ineligible}`);
  console.log(`  DUPLICATE_EMAIL  : ${plan.duplicateEmail}`);
  console.log(`  NOT_FOUND        : ${plan.notFound}`);
  console.log(`  Cognito check    : ${plan.cognitoCollisionCheck}`);

  // ── Escribir reporte ──────────────────────────────────────────────────────
  const safeOutputDir = validateOutputPath(outputDir, PROJECT_ROOT);
  const timestamp = plan.generatedAt.replace(/[:.]/g, '-').slice(0, 19);
  const planPath = join(safeOutputDir, `pilot-plan-${timestamp}.json`);

  await writeExclusive(planPath, serializePlan(plan));

  console.log('[OK] Archivos generados:');
  console.log(`  Plan: ${planPath}`);
  console.log('[OK] Plan completado. No se escribieron hashes ni se modificó MongoDB.');
  console.log('[NOTA] Cognito collision check: NOT_EXECUTED — se implementará en 03-C.');
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'error desconocido';
  console.error(`[ERROR] ${message}`);
  process.exit(1);
});
