/**
 * csv-validator.ts — Verificación independiente del CSV de importación Cognito.
 *
 * Comprueba la integridad estructural y de contenido del CSV generado por
 * exportCognitoCsv, sin depender del estado interno del exportador.
 *
 * No imprime hashes ni contraseñas durante las verificaciones.
 * No modifica el archivo CSV.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CSV_HEADER } from './export-cognito-csv.js';
import type { ValidatedUser } from './models.js';
import { escapeCsvValue } from './utils.js';

export interface CsvValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly rowCount: number;
  readonly uniqueUsernames: number;
  readonly csvSha256: string;
}

/**
 * Valida el CSV generado contra el conjunto de usuarios autorizados.
 *
 * @param csvPath       Ruta al archivo CSV a verificar.
 * @param authorizedUsers Usuarios ELIGIBLE que deben aparecer en el CSV.
 * @returns CsvValidationResult con ok=true solo si todas las verificaciones pasan.
 */
export function validateCsv(
  csvPath: string,
  authorizedUsers: readonly ValidatedUser[],
): CsvValidationResult {
  const errors: string[] = [];

  // ── Leer el archivo ───────────────────────────────────────────────────────
  let raw: string;
  try {
    raw = readFileSync(csvPath, 'utf-8');
  } catch {
    return {
      ok: false,
      errors: ['No se pudo leer el archivo CSV.'],
      rowCount: 0,
      uniqueUsernames: 0,
      csvSha256: '',
    };
  }

  const csvSha256 = createHash('sha256').update(raw, 'utf-8').digest('hex');

  const lines = raw.split('\n');
  const header = lines[0] ?? '';
  const dataLines = lines.slice(1).filter((l) => l.trim() !== '');

  // ── Cabecera exacta ───────────────────────────────────────────────────────
  if (header !== CSV_HEADER) {
    errors.push(`Cabecera incorrecta. Esperada: "${CSV_HEADER}". Encontrada: "${header}".`);
  }

  const headerCols = CSV_HEADER.split(',');
  if (headerCols.length !== 22) {
    errors.push(`La cabecera tiene ${headerCols.length} columnas; se esperan 22.`);
  }

  // ── Cantidad de filas ─────────────────────────────────────────────────────
  const rowCount = dataLines.length;
  if (rowCount !== authorizedUsers.length) {
    errors.push(
      `El CSV tiene ${rowCount} filas de datos; se esperan ${authorizedUsers.length} (usuarios autorizados).`,
    );
  }

  // ── Usernames únicos y relación 1:1 ──────────────────────────────────────
  const authorizedUsernames = new Set(authorizedUsers.map((u) => u.cognitoUsername));
  const foundUsernames = new Set<string>();

  for (let i = 0; i < dataLines.length; i++) {
    const line = dataLines[i] ?? '';
    const cols = splitCsvRow(line);

    if (cols.length !== 22) {
      errors.push(`Fila ${i + 2}: tiene ${cols.length} columnas; se esperan 22.`);
      continue;
    }

    const username = cols[20] ?? '';
    const emailVerified = cols[8] ?? '';
    const passwordHash = cols[21] ?? '';

    // Username en el conjunto autorizado
    if (!authorizedUsernames.has(username)) {
      errors.push(`Fila ${i + 2}: username "${username}" no está en el conjunto autorizado.`);
    }

    // Sin duplicados de username
    if (foundUsernames.has(username)) {
      errors.push(`Fila ${i + 2}: username duplicado "${username}".`);
    }
    foundUsernames.add(username);

    // email_verified debe ser FALSE
    if (emailVerified !== 'FALSE') {
      errors.push(`Fila ${i + 2}: email_verified es "${emailVerified}"; se espera "FALSE".`);
    }

    // Formato bcrypt básico — sin imprimir el hash
    if (!passwordHash.startsWith('$2a$')) {
      errors.push(`Fila ${i + 2}: password_hash no tiene formato bcrypt $2a$.`);
    }
  }

  // ── Todos los usuarios autorizados están en el CSV ────────────────────────
  for (const username of authorizedUsernames) {
    if (!foundUsernames.has(username)) {
      errors.push(`Usuario autorizado "${username}" no encontrado en el CSV.`);
    }
  }

  // ── Preservación exacta de hashes ────────────────────────────────────────
  // Construir índice username → hash esperado
  const expectedHashes = new Map<string, string>();
  for (const u of authorizedUsers) {
    expectedHashes.set(u.cognitoUsername, u.passwordHash);
  }

  for (let i = 0; i < dataLines.length; i++) {
    const line = dataLines[i] ?? '';
    const cols = splitCsvRow(line);
    if (cols.length !== 22) continue;

    const username = cols[20] ?? '';
    const rawHash = cols[21] ?? '';
    // Desescapar el hash si fue envuelto en comillas por escapeCsvValue
    const hash = unescapeCsvValue(rawHash);
    const expected = expectedHashes.get(username);

    if (expected !== undefined && hash !== expected) {
      // No imprimir el hash en el error
      errors.push(
        `Fila ${i + 2}: el hash de "${username}" no coincide con el original de MongoDB.`,
      );
    }
  }

  // ── Verificar que el CSV no contiene filas vacías internas ────────────────
  const internalBlanks = lines.slice(1, lines.length - 1).filter((l) => l.trim() === '');
  if (internalBlanks.length > 0) {
    errors.push(`El CSV contiene ${internalBlanks.length} fila(s) vacía(s) internas.`);
  }

  return {
    ok: errors.length === 0,
    errors,
    rowCount,
    uniqueUsernames: foundUsernames.size,
    csvSha256,
  };
}

/**
 * Divide una fila CSV respetando valores entre comillas dobles.
 * Maneja comillas dobles escapadas ("").
 */
function splitCsvRow(line: string): string[] {
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(current);
      current = '';
    } else {
      current += ch ?? '';
    }
  }
  cols.push(current);
  return cols;
}

/**
 * Invierte el escape CSV aplicado por escapeCsvValue.
 * Solo desenvuelve comillas externas y desdobla comillas internas.
 */
function unescapeCsvValue(value: string): string {
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/""/g, '"');
  }
  return value;
}

/**
 * Genera la huella SHA-256 del contenido de un archivo.
 * Usada para almacenar en el manifest privado y verificar integridad posterior.
 */
export function computeFileSha256(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}

// Re-exportar escapeCsvValue para que los tests puedan verificar el escape
// sin importar desde utils directamente.
export { escapeCsvValue };
