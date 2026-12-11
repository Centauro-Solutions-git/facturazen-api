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

  // TLS requerido: rechazar conexiones sin cifrado en tránsito.
  //
  // Reglas:
  //   mongodb+srv://  → TLS obligatorio por protocolo. Aceptar salvo que
  //                    tls=false esté explícito en el query string.
  //   mongodb://      → Solo aceptar si tls=true está en el query string.
  //
  // Se parsea la URI para extraer el query string sin registrar credenciales.
  const tlsStatus = evaluateTls(mongoUri);
  if (!tlsStatus.allowed) {
    throw new Error(
      `Conexión MongoDB rechazada: ${tlsStatus.reason} ` +
        `Use mongodb+srv:// (Atlas), o mongodb:// con tls=true o ssl=true en el query string.`,
    );
  }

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
            active: 1,
          },
        },
      )
      .toArray();

    // Mapear ObjectId a string hexadecimal
    return docs.map((doc) => ({
      _id: doc._id.toString(),
      email: typeof doc.email === 'string' ? doc.email : null,
      password: typeof doc.password === 'string' ? doc.password : null,
      // MongoDB almacena active como booleano
      active: typeof doc.active === 'boolean' ? doc.active : doc.active === null ? null : undefined,
    }));
  } catch (err) {
    // Sanitizar errores del driver: pueden contener la URI con credenciales.
    // Se pasa cause para satisfacer la regla preserve-caught-error, pero main()
    // solo imprime err.message (el mensaje sanitizado), nunca el cause.
    if (err instanceof Error) {
      const sanitized = sanitizeMongoError(err.message);
      throw new Error(`Error al leer MongoDB: ${sanitized}`, { cause: err });
    }
    throw new Error('Error desconocido al leer MongoDB', { cause: err });
  } finally {
    await client.close();
    console.log('[INFO] Conexión MongoDB cerrada');
  }
}

/**
 * Evalúa si la URI de MongoDB tiene TLS/SSL habilitado.
 *
 * Casos aceptados:
 *   - mongodb+srv://...              → TLS obligatorio por protocolo
 *   - mongodb://...?tls=true         → TLS explícito
 *   - mongodb://...?ssl=true         → SSL (sinónimo de TLS en el driver)
 *
 * Casos rechazados:
 *   - mongodb://... sin tls/ssl      → sin cifrado
 *   - mongodb://...?tls=false        → cifrado deshabilitado explícitamente
 *   - mongodb://...?ssl=false        → cifrado deshabilitado explícitamente
 *   - mongodb+srv://...?tls=false    → override inseguro del protocolo
 *   - mongodb+srv://...?ssl=false    → override inseguro del protocolo
 *
 * No registra la URI ni ningún componente de ella.
 */
function evaluateTls(uri: string): { allowed: boolean; reason: string } {
  // Extraer solo el query string sin registrar credenciales ni host
  const queryStart = uri.indexOf('?');
  const query = queryStart >= 0 ? uri.slice(queryStart + 1).toLowerCase() : '';

  // Detectar override explícito a false (tls=false o ssl=false)
  const tlsDisabled = /(?:^|&)tls=false(?:&|$)/.test(query);
  const sslDisabled = /(?:^|&)ssl=false(?:&|$)/.test(query);
  if (tlsDisabled || sslDisabled) {
    return {
      allowed: false,
      reason: 'TLS/SSL está deshabilitado explícitamente en el query string.',
    };
  }

  // mongodb+srv:// → TLS obligatorio por protocolo
  if (uri.startsWith('mongodb+srv://')) {
    return { allowed: true, reason: '' };
  }

  // mongodb:// → requerir tls=true o ssl=true en el query string
  const tlsEnabled = /(?:^|&)tls=true(?:&|$)/.test(query);
  const sslEnabled = /(?:^|&)ssl=true(?:&|$)/.test(query);
  if (tlsEnabled || sslEnabled) {
    return { allowed: true, reason: '' };
  }

  return {
    allowed: false,
    reason: 'La URI usa mongodb:// sin tls=true ni ssl=true en el query string.',
  };
}

/**
 * Elimina URIs, credenciales y datos sensibles de mensajes de error del driver MongoDB.
 * Reemplaza mongodb://... y mongodb+srv://... con un marcador genérico.
 */
function sanitizeMongoError(message: string): string {
  return message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s"')]+/gi, '<mongodb-uri>')
    .replace(/password[^\s"',;]*/gi, '<redacted>')
    .replace(/credentials?[^\s"',;]*/gi, '<redacted>');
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
