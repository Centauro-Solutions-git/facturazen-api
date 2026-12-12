/**
 * csv-validator.ts — Verificación independiente del CSV de importación Cognito.
 *
 * Comprueba la integridad estructural y de contenido del CSV generado por
 * exportCognitoCsv, sin depender del estado interno del exportador.
 *
 * Política de email_verified:
 *   AWS exige que al menos un AutoVerifiedAttribute esté marcado como
 *   verificado en cada fila. Para el pool DEV (us-west-2_pIZfZtFpx), email
 *   es el único AutoVerifiedAttribute.
 *
 *   - Si se provee emailVerifications para un usuario: se espera TRUE.
 *   - Si no se provee: se espera FALSE (y la exportación ya habrá abortado
 *     antes de llegar aquí, porque exportCognitoCsv exige atestación).
 *
 * El parser CSV respeta RFC 4180: los campos entre comillas dobles pueden
 * contener comas, comillas dobles escapadas ("") y saltos de línea.
 * Rechaza CSV malformado: comillas sin cerrar, comillas mal posicionadas.
 *
 * No imprime hashes ni contraseñas durante las verificaciones.
 * No modifica el archivo CSV.
 *
 * Limitación conocida de planDigest:
 *   planDigest incluye bcryptCost pero no el valor del hash. No detecta una
 *   modificación de contraseña que conserve el mismo costo bcrypt.
 *   La verificación byte a byte del hash se realiza aquí, en validateCsv().
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CSV_HEADER } from './utils.js';
import type { EmailVerificationAttestation, ValidatedUser } from './models.js';

// Índices de columnas pobladas (deben coincidir con export-cognito-csv.ts)
const COL_EMAIL_VERIFIED = 8;
const COL_EMAIL = 13;
const COL_MFA_ENABLED = 19;
const COL_USERNAME = 20;
const COL_PASSWORD_HASH = 21;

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
 * Verifica por cada fila: username, email, email_verified (según atestación),
 * mfa_enabled, formato bcrypt y preservación exacta del hash.
 *
 * @param csvPath             Ruta al archivo CSV a verificar.
 * @param authorizedUsers     Usuarios ELIGIBLE que deben aparecer en el CSV.
 * @param emailVerifications  Atestaciones de verificación de email por mongoId.
 *                            Si se provee para un usuario, se espera TRUE en el CSV.
 *                            Si no se provee, se espera FALSE.
 * @returns CsvValidationResult con ok=true solo si todas las verificaciones pasan.
 */
export function validateCsv(
  csvPath: string,
  authorizedUsers: readonly ValidatedUser[],
  emailVerifications?: ReadonlyMap<string, EmailVerificationAttestation>,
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
  const parseResult = parseCsv(raw);
  if (!parseResult.ok) {
    return {
      ok: false,
      errors: [parseResult.error],
      rowCount: 0,
      uniqueUsernames: 0,
      csvSha256,
    };
  }

  const allRows = parseResult.rows;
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
  const authorizedByUsername = new Map<string, ValidatedUser>();
  for (const u of authorizedUsers) {
    authorizedByUsername.set(u.cognitoUsername, u);
  }

  const foundUsernames = new Set<string>();

  for (let i = 0; i < nonEmptyRows.length; i++) {
    const cols = nonEmptyRows[i] ?? [];
    const rowNum = i + 2; // +1 cabecera, +1 base-1

    if (cols.length !== 22) {
      errors.push(`Fila ${rowNum}: tiene ${cols.length} columnas; se esperan 22.`);
      continue;
    }

    const username = cols[COL_USERNAME] ?? '';
    const emailInCsv = cols[COL_EMAIL] ?? '';
    const emailVerified = cols[COL_EMAIL_VERIFIED] ?? '';
    const mfaEnabled = cols[COL_MFA_ENABLED] ?? '';
    const passwordHash = cols[COL_PASSWORD_HASH] ?? '';

    // Username en el conjunto autorizado
    const authorizedUser = authorizedByUsername.get(username);
    if (!authorizedUser) {
      errors.push(`Fila ${rowNum}: username "${username}" no está en el conjunto autorizado.`);
    }

    // Sin duplicados de username
    if (foundUsernames.has(username)) {
      errors.push(`Fila ${rowNum}: username duplicado "${username}".`);
    }
    foundUsernames.add(username);

    // Email coincide exactamente con el esperado para este username
    if (authorizedUser && emailInCsv !== authorizedUser.normalizedEmail) {
      errors.push(
        `Fila ${rowNum}: el email de "${username}" no coincide con el registrado en MongoDB.`,
      );
    }

    // email_verified: TRUE si hay atestación válida para este usuario, FALSE si no
    // Regresión AUTH-MIG-06A: el pool DEV tiene email en AutoVerifiedAttributes.
    // Un valor FALSE cuando se requiere TRUE causa rechazo de AWS (CloudWatch line 2).
    if (authorizedUser) {
      const attestation = emailVerifications?.get(authorizedUser.mongoId);
      const hasValidAttestation =
        attestation !== undefined &&
        attestation.mongoId === authorizedUser.mongoId &&
        attestation.normalizedEmail === authorizedUser.normalizedEmail &&
        typeof attestation.planDigest === 'string' &&
        attestation.planDigest.length > 0 &&
        typeof attestation.attestedBy === 'string' &&
        attestation.attestedBy.trim().length > 0 &&
        typeof attestation.attestedAt === 'string' &&
        attestation.attestedAt.trim().length > 0;
      const expectedEmailVerified = hasValidAttestation ? 'TRUE' : 'FALSE';
      if (emailVerified !== expectedEmailVerified) {
        errors.push(
          `Fila ${rowNum}: email_verified es "${emailVerified}"; se espera "${expectedEmailVerified}" ` +
            `(${hasValidAttestation ? 'atestación presente' : 'sin atestación — el pool requiere TRUE'}).`,
        );
      }
    } else if (emailVerified !== 'TRUE' && emailVerified !== 'FALSE') {
      errors.push(
        `Fila ${rowNum}: email_verified es "${emailVerified}"; debe ser "TRUE" o "FALSE".`,
      );
    }

    // cognito:mfa_enabled debe ser FALSE
    if (mfaEnabled !== 'FALSE') {
      errors.push(`Fila ${rowNum}: cognito:mfa_enabled es "${mfaEnabled}"; se espera "FALSE".`);
    }

    // Formato bcrypt básico — sin imprimir el hash
    if (!passwordHash.startsWith('$2a$')) {
      errors.push(`Fila ${rowNum}: password_hash no tiene formato bcrypt $2a$.`);
    }

    // Preservación exacta del hash — sin imprimir el valor
    if (authorizedUser && passwordHash !== authorizedUser.passwordHash) {
      errors.push(
        `Fila ${rowNum}: el hash de "${username}" no coincide con el original de MongoDB.`,
      );
    }
  }

  // ── Todos los usuarios autorizados están en el CSV ────────────────────────
  for (const username of authorizedByUsername.keys()) {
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

// ─── Parser RFC 4180 ─────────────────────────────────────────────────────────

type ParseCsvResult =
  { readonly ok: true; readonly rows: string[][] } | { readonly ok: false; readonly error: string };

/**
 * Parsea un string CSV completo conforme a RFC 4180.
 *
 * Rechaza CSV malformado:
 *   - Comillas sin cerrar al final del archivo.
 *   - Caracteres después del cierre de comillas (antes de coma o fin de línea).
 *
 * Acepta:
 *   - Campos entre comillas con comas, saltos de línea y comillas dobles ("").
 *   - Terminadores LF y CRLF.
 */
function parseCsv(raw: string): ParseCsvResult {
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
          // Comilla doble escapada ("")
          field += '"';
          i += 2;
        } else {
          // Cierre de campo entre comillas — el siguiente debe ser , \r \n o EOF
          const next = raw[i + 1];
          if (next !== undefined && next !== ',' && next !== '\r' && next !== '\n') {
            return {
              ok: false,
              error: `CSV malformado: carácter inesperado después del cierre de comillas en posición ${i + 1}.`,
            };
          }
          inQuotes = false;
          i++;
        }
      } else {
        field += ch ?? '';
        i++;
      }
    } else {
      if (ch === '"') {
        if (field !== '') {
          // Comilla de apertura en medio de un campo sin comillas
          return {
            ok: false,
            error: `CSV malformado: comilla de apertura inesperada en posición ${i} (campo ya iniciado sin comillas).`,
          };
        }
        inQuotes = true;
        i++;
      } else if (ch === ',') {
        row.push(field);
        field = '';
        i++;
      } else if (ch === '\r' && raw[i + 1] === '\n') {
        row.push(field);
        field = '';
        rows.push(row);
        row = [];
        i += 2;
      } else if (ch === '\n') {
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

  // Comilla sin cerrar al final del archivo
  if (inQuotes) {
    return {
      ok: false,
      error: 'CSV malformado: comilla sin cerrar al final del archivo.',
    };
  }

  // Última fila (sin terminador final)
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return { ok: true, rows };
}

/**
 * Genera la huella SHA-256 del contenido binario de un archivo.
 * Usada para almacenar en el manifest privado y verificar integridad posterior.
 */
export function computeFileSha256(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}
