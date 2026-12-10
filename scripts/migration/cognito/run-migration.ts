/**
 * run-migration.ts — CLI del migrador MongoDB → Amazon Cognito.
 *
 * Uso:
 *   npx tsx scripts/migration/cognito/run-migration.ts --dry-run
 *
 * Modos disponibles:
 *   --dry-run    Valida usuarios y genera reporte/manifest sin escribir CSV con hashes.
 *                Predeterminado y único modo habilitado en esta fase.
 *
 * Variables de entorno requeridas:
 *   MONGO_URI    URI de conexión MongoDB (con credenciales, TLS habilitado)
 *   MONGO_DB     Nombre de la base de datos
 *   OUTPUT_DIR   Directorio de salida fuera del repositorio (predeterminado: /tmp/fz-migration)
 *
 * Restricciones:
 *   - Solo lectura en MongoDB. No modifica ningún documento.
 *   - No accede a Cognito ni a AWS en esta fase.
 *   - No exporta hashes en modo dry-run.
 *   - No registra URIs de conexión ni credenciales en logs.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { MongoUser } from './models.js';
import { validateUsers } from './validate-users.js';
import { exportCognitoCsv } from './export-cognito-csv.js';

// Raíz del repositorio — dos niveles arriba de scripts/migration/cognito/
const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');

// ─── Parseo de argumentos ─────────────────────────────────────────────────────

function parseArgs(argv: string[]): { mode: 'dry-run' | 'export' | 'reconcile' } {
  if (argv.includes('--export')) {
    console.error('[ERROR] --export no está habilitado en esta fase. Use --dry-run.');
    process.exit(1);
  }
  if (argv.includes('--reconcile')) {
    console.error('[ERROR] --reconcile no está habilitado en esta fase. Use --dry-run.');
    process.exit(1);
  }
  return { mode: 'dry-run' };
}

// ─── Carga de MongoDB ─────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/consistent-type-imports
async function loadMongo(): Promise<typeof import('mongodb')> {
  try {
    return await import('mongodb');
  } catch {
    console.error('[ERROR] mongodb no está instalado. Ejecuta: npm install --save-dev mongodb');
    process.exit(1);
  }
}

// ─── Lectura de usuarios MongoDB ──────────────────────────────────────────────

async function readMongoUsers(mongoUri: string, mongoDb: string): Promise<MongoUser[]> {
  const { MongoClient } = await loadMongo();

  // No registrar la URI — puede contener credenciales
  console.log('[INFO] Conectando a MongoDB...');

  const client = new MongoClient(mongoUri, {
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    await client.connect();
    console.log('[OK] Conectado a MongoDB (solo lectura)');

    const collection = client.db(mongoDb).collection('users');
    const total = await collection.countDocuments();
    console.log(`[INFO] Total de documentos en users: ${total}`);

    // Proyección explícita — solo los campos necesarios para la migración
    const docs = await collection
      .find(
        {},
        {
          projection: {
            _id: 1,
            email: 1,
            password: 1,
            status: 1,
          },
        },
      )
      .toArray();

    // Mapear ObjectId a string hexadecimal
    return docs.map((doc) => ({
      _id: doc._id.toString(),
      email: typeof doc.email === 'string' ? doc.email : null,
      password: typeof doc.password === 'string' ? doc.password : null,
      // MongoDB almacena status como booleano
      status:
        typeof doc.status === 'boolean'
          ? doc.status
          : doc.status === null
            ? null
            : undefined,
    }));
  } finally {
    await client.close();
    console.log('[INFO] Conexión MongoDB cerrada');
  }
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

  console.log(`[INFO] Modo: ${mode}`);
  console.log(`[INFO] Base de datos: ${mongoDb}`);
  console.log(`[INFO] Directorio de salida: ${outputDir}`);
  console.log('[INFO] Iniciando lectura de usuarios...');

  const rawUsers = await readMongoUsers(mongoUri, mongoDb);

  console.log('[INFO] Validando usuarios...');
  const summary = validateUsers(rawUsers);

  console.log('[INFO] Resultados de validación:');
  console.log(`  Total          : ${summary.total}`);
  console.log(`  READY          : ${summary.ready}`);
  console.log(`  INVALID_EMAIL  : ${summary.invalidEmail}`);
  console.log(`  UNSUPPORTED_HASH: ${summary.unsupportedHash}`);
  console.log(`  INCOMPLETE_RECORD: ${summary.incompleteRecord}`);
  console.log(`  REQUIRES_REVIEW: ${summary.requiresReview}`);
  console.log(`  Grupos email dup: ${summary.duplicateEmailGroups}`);
  console.log(`  Registros dup  : ${summary.duplicateEmailRecords}`);

  console.log('[INFO] Generando reporte y manifest (dry-run — sin hashes)...');

  const result = await exportCognitoCsv(summary.validated, {
    outputDir,
    projectRoot: PROJECT_ROOT,
    dryRun: true, // siempre dry-run en esta fase
  });

  console.log('[OK] Archivos generados:');
  console.log(`  Reporte    : ${result.reportPath}`);
  console.log(`  Manifest   : ${result.manifestPath}`);
  console.log(`  Excepciones: ${result.exceptionsPath}`);
  console.log('[OK] Dry-run completado. No se escribieron hashes ni se modificó MongoDB.');
}

main().catch((err: unknown) => {
  // No registrar el error completo si puede contener credenciales (p.ej. URI en stack trace)
  const message = err instanceof Error ? err.message : 'error desconocido';
  console.error(`[ERROR] ${message}`);
  process.exit(1);
});
