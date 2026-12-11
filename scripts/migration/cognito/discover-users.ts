/**
 * discover-users.ts — Lee usuarios de MongoDB y genera un reporte de descubrimiento.
 *
 * Uso:
 *   npx tsx scripts/migration/cognito/discover-users.ts
 *
 * Variables de entorno requeridas:
 *   MONGO_URI      — URI de conexión MongoDB (con credenciales, TLS habilitado)
 *   MONGO_DB       — Nombre de la base de datos
 *
 * Este script es de solo lectura. No modifica ningún documento.
 * No accede a AWS ni a Cognito.
 *
 * La salida es un reporte de descubrimiento sin datos sensibles (sin hashes).
 */
import { createInterface } from 'node:readline';
import { createMongoClient, sanitizeMongoError } from './mongo-client.js';

async function main(): Promise<void> {
  const mongoUri = process.env['MONGO_URI'];
  const mongoDb = process.env['MONGO_DB'];

  if (!mongoUri || !mongoDb) {
    console.error('[ERROR] Variables de entorno requeridas: MONGO_URI, MONGO_DB');
    process.exit(1);
  }

  // No registrar la URI — puede contener credenciales
  console.log('[INFO] Conectando a MongoDB...');

  // createMongoClient valida TLS y lanza si la URI no es segura
  const client = await createMongoClient(mongoUri);

  try {
    await client.connect();
    console.log('[OK] Conectado a MongoDB (solo lectura)');

    const db = client.db(mongoDb);
    const collection = db.collection('users');

    const total = await collection.countDocuments();
    console.log(`[INFO] Total de documentos en users: ${total}`);

    // Estadísticas de hashes — sin registrar valores de hash
    const pipeline = [
      {
        $group: {
          _id: {
            $cond: {
              if: { $regexMatch: { input: '$password', regex: /^\$2a\$10\$/ } },
              then: 'bcrypt_cost_10',
              else: {
                $cond: {
                  if: { $regexMatch: { input: '$password', regex: /^\$2a\$12\$/ } },
                  then: 'bcrypt_cost_12',
                  else: 'other',
                },
              },
            },
          },
          count: { $sum: 1 },
        },
      },
    ];

    const hashStats = await collection.aggregate(pipeline).toArray();
    console.log('[INFO] Distribución de hashes:');
    for (const stat of hashStats) {
      console.log(`  ${String(stat['_id'])}: ${String(stat['count'])}`);
    }

    // Emails únicos
    const uniqueEmails = await collection.distinct('email');
    console.log(`[INFO] Emails distintos: ${uniqueEmails.length}`);

    // Duplicados por email normalizado
    const emailPipeline = [
      {
        $group: {
          _id: { $toLower: { $trim: { input: '$email' } } },
          count: { $sum: 1 },
          ids: { $push: { $toString: '$_id' } },
        },
      },
      { $match: { count: { $gt: 1 } } },
    ];

    const duplicates = await collection.aggregate(emailPipeline).toArray();
    console.log(`[INFO] Grupos de email duplicado: ${duplicates.length}`);
    const duplicateRecords = duplicates.reduce(
      (acc: number, g) => acc + (typeof g['count'] === 'number' ? g['count'] : 0),
      0,
    );
    console.log(`[INFO] Registros en grupos duplicados: ${duplicateRecords}`);

    console.log('[OK] Descubrimiento completado. No se modificó ningún documento.');
  } catch (err) {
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

// Confirmar ejecución interactiva
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question(
  '[CONFIRM] Este script se conectará a MongoDB en modo lectura. ¿Continuar? (s/N): ',
  (answer) => {
    rl.close();
    if (answer.toLowerCase() !== 's') {
      console.log('[ABORTADO] Operación cancelada por el usuario.');
      process.exit(0);
    }
    main().catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'error desconocido';
      console.error(`[ERROR] ${message}`);
      process.exit(1);
    });
  },
);
