/**
 * csv-validator.ts — Verificación independiente del CSV de importación Cognito.
 *
 * Comprueba la integridad estructural y de contenido del CSV generado por
 * exportCognitoCsv, sin depender del estado interno del exportador.
 *
 * El parser CSV respeta el estándar RFC 4180: los campos entre comillas dobles
 * pueden contener comas, comillas dobles escapadas ("") y saltos de línea.
 * No asume que cada línea física corresponde a un registro.
 *
 * No imprime hashes ni contraseñas durante las verificaciones.
 * No modifica el archivo CSV.
 *
 * Limitación conocida de planDigest:
 *   El planDigest no incluye el valor de passwordHash — solo incluye bcryptCost.
 *   Por tanto, no detecta una modificación de contraseña que conserve el mismo
 *   costo bcrypt. La verificación de preservación byte a byte del hash se realiza
 *   aquí, en validateCsv(), comparando el CSV contra los usuarios autorizados.
 *   No afirmar que planDigest garantiza integridad de contraseñas.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CSV_HEADER } from './export-cognito-csv.js';
import type { ValidatedUser } from './models.js';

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
 * @param csvPath         Ruta al archivo CSV a verificar.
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

  // ── Parsear el CSV completo respetando RFC 4180 ───────────────────────────
  // El parser maneja campos entre comillas que pueden contener \n, \r\n y comas.
  const allRows = parseCsv(raw);
  if (allRows.length === 0) {
    return {
      ok: false,
      errors: ['El archivo CSV está vacío.'],
      rowCount: 0,
      uniqueUsernames: 0,
      csvSha256,
    };
  }

  // ── Cabecera exacta ───────────────────────────────────────────────────────
  const headerRow = allRows[0] ?? [];
  const headerLine = headerRow.join(',');
  if (headerLine !== CSV_HEADER) {
    errors.push(`Cabecera incorrecta. Esperada: "${CSV_HEADER}". Encontrada: "${headerLine}".`);
  }
  if (headerRow.length !== 22) {
    errors.push(`La cabecera tiene ${headerRow.length} columnas; se esperan 22.`);
  }

  const dataRows = allRows.slice(1);

  // ── Filas vacías internas ─────────────────────────────────────────────────
  // Una fila "vacía" es aquella donde todos los campos son cadena vacía.
  const internalBlanks = dataRows.filter((r) => r.every((c) => c === ''));
  if (internalBlanks.length > 0) {
    errors.push(`El CSV contiene ${internalBlanks.length} fila(s) vacía(s) internas.`);
  }

  const nonEmptyRows = dataRows.filter((r) => !r.every((c) => c === ''));

  // ── Cantidad de filas ─────────────────────────────────────────────────────
  const rowCount = nonEmptyRows.length;
  if (rowCount !== authorizedUsers.length) {
    errors.push(
      `El CSV tiene ${rowCount} filas de datos; se esperan ${authorizedUsers.length} (usuarios autorizados).`,
    );
  }

  // ── Índices de verificación ───────────────────────────────────────────────
  const authorizedUsernames = new Set(authorizedUsers.map((u) => u.cognitoUsername));
  const expectedHashes = new Map<string, string>();
  for (const u of authorizedUsers) {
    expectedHashes.set(u.cognitoUsername, u.passwordHash);
  }

  const foundUsernames = new Set<string>();

  for (let i = 0; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i] ?? [];
    const rowNum = i + 2; // +1 cabecera, +1 base-1

    if (cols.length !== 22) {
      errors.push(`Fila ${rowNum}: tiene ${cols.length} columnas; se esperan 22.`);
      continue;
    }

    const username = cols[20] ?? '';
    const emailVerified = cols[8] ?? '';
    const passwordHash = cols[21] ?? '';

    // Username en el conjunto autorizado
    if (!authorizedUsernames.has(username)) {
      errors.push(`Fila ${rowNum}: username "${username}" no está en el conjunto autorizado.`);
    }

    // Sin duplicados de username
    if (foundUsernames.has(username)) {
      errors.push(`Fila ${rowNum}: username duplicado "${username}".`);
    }
    foundUsernames.add(username);

    // email_verified debe ser FALSE
    if (emailVerified !== 'FALSE') {
      errors.push(`Fila ${rowNum}: email_verified es "${emailVerified}"; se espera "FALSE".`);
    }

    // Formato bcrypt básico — sin imprimir el hash
    if (!passwordHash.startsWith('$2a$')) {
      errors.push(`Fila ${rowNum}: password_hash no tiene formato bcrypt $2a$.`);
    }

    // Preservación exacta del hash — sin imprimir el valor
    const expected = expectedHashes.get(username);
    if (expected !== undefined && passwordHash !== expected) {
      errors.push(
        `Fila ${rowNum}: el hash de "${username}" no coincide con el original de MongoDB.`,
      );
    }
  }

  // ── Todos los usuarios autorizados están en el CSV ────────────────────────
  for (const username of authorizedUsernames) {
    if (!foundUsernames.has(username)) {
      errors.push(`Usuario autorizado "${username}" no encontrado en el CSV.`);
    }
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
 * Parsea un string CSV completo conforme a RFC 4180.
 *
 * - Los campos entre comillas dobles pueden contener comas, saltos de línea
 *   y comillas dobles escapadas ("").
 * - No asume que cada línea física es un registro.
 * - Retorna un array de filas, cada fila es un array de strings sin escapar.
 */
function parseCsv(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < raw.length) {
    const ch = raw[i];

    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          // Comilla doble escapada
          field += '"';
          i += 2;
        } else {
          // Cierre de campo entre comillas
          inQuotes = false;
          i++;
        }
      } else {
        field += ch ?? '';
        i++;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        i++;
      } else if (ch === '\r' && raw[i + 1] === '\n') {
        // CRLF
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        i += 2;
      } else if (ch === '\n') {
        // LF
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        i++;
      } else {
        field += ch ?? '';
        i++;
      }
    }
  }

  // Última fila (sin terminador final)
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Genera la huella SHA-256 del contenido binario de un archivo.
 * Usada para almacenar en el manifest privado y verificar integridad posterior.
 */
export function computeFileSha256(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}
