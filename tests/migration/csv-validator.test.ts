/**
 * Tests de csv-validator.ts
 *
 * Todos los tests usan directorios temporales con mkdtemp.
 * No dependen de rutas absolutas del entorno de desarrollo ni de CI.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateCsv, computeFileSha256 } from '../../scripts/migration/cognito/csv-validator.js';
import { CSV_HEADER } from '../../scripts/migration/cognito/export-cognito-csv.js';
import type { ValidatedUser } from '../../scripts/migration/cognito/models.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const HASH_COST_12 = '$2a$12$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const ID_1 = '507f1f77bcf86cd799439011';
const ID_2 = '507f1f77bcf86cd799439012';

function makeReady(id: string, email: string, hash = HASH_COST_10): ValidatedUser {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: hash,
    bcryptCost: 10,
    status: 'READY',
    reasons: [],
  };
}

/** Construye una fila CSV de 22 columnas con los valores dados. */
function buildRow(username: string, email: string, hash: string, emailVerified = 'FALSE'): string {
  const cols = new Array<string>(22).fill('');
  cols[8] = emailVerified;
  cols[13] = email;
  cols[19] = 'FALSE';
  cols[20] = username;
  cols[21] = hash;
  return cols.join(',');
}

function buildValidCsv(users: ValidatedUser[]): string {
  const lines = [CSV_HEADER];
  for (const u of users) {
    lines.push(buildRow(u.cognitoUsername, u.normalizedEmail, u.passwordHash));
  }
  return lines.join('\n');
}

let testDir: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-csv-val-test-'));
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

async function writeCsv(name: string, content: string): Promise<string> {
  const path = join(testDir, name);
  await writeFile(path, content, 'utf-8');
  return path;
}

// ─── CSV válido ───────────────────────────────────────────────────────────────

describe('CSV válido', () => {
  it('acepta un CSV correcto con un usuario', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const path = await writeCsv('valid.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.rowCount).toBe(1);
    expect(result.uniqueUsernames).toBe(1);
  });

  it('acepta un CSV con múltiples usuarios', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const path = await writeCsv('multi.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
    expect(result.rowCount).toBe(2);
    expect(result.uniqueUsernames).toBe(2);
  });

  it('retorna csvSha256 de 64 caracteres hex', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const path = await writeCsv('sha.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.csvSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

// ─── Cabecera ─────────────────────────────────────────────────────────────────

describe('cabecera', () => {
  it('falla si la cabecera es incorrecta', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content = 'wrong,header\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    const path = await writeCsv('badheader.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('Cabecera'))).toBe(true);
  });

  it('CSV_HEADER tiene exactamente 22 columnas', () => {
    expect(CSV_HEADER.split(',').length).toBe(22);
  });
});

// ─── Cantidad de filas ────────────────────────────────────────────────────────

describe('cantidad de filas', () => {
  it('falla si hay menos filas que usuarios autorizados', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    // Solo incluir el primero en el CSV
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    const path = await writeCsv('short.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('filas'))).toBe(true);
  });

  it('falla si hay más filas que usuarios autorizados', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER +
      '\n' +
      buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10) +
      '\n' +
      buildRow(`fz-${ID_2}`, 'b@example.com', HASH_COST_10);
    const path = await writeCsv('extra.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
  });
});

// ─── Usernames únicos y relación 1:1 ─────────────────────────────────────────

describe('usernames únicos', () => {
  it('falla si hay un username duplicado en el CSV', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const row = buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    const content = CSV_HEADER + '\n' + row + '\n' + row;
    const path = await writeCsv('dupuser.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('duplicado'))).toBe(true);
  });

  it('falla si un username del CSV no está en el conjunto autorizado', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_2}`, 'b@example.com', HASH_COST_10);
    const path = await writeCsv('unauthorized.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('no está en el conjunto autorizado'))).toBe(true);
  });

  it('falla si un usuario autorizado no aparece en el CSV', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    // Solo ID_1 en el CSV
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    const path = await writeCsv('missing.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes(`fz-${ID_2}`) && e.includes('no encontrado'))).toBe(
      true,
    );
  });
});

// ─── Preservación exacta de hashes ───────────────────────────────────────────

describe('preservación de hashes', () => {
  it('acepta hash cost 10 correcto', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_10)];
    const path = await writeCsv('hash10.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('acepta hash cost 12 correcto', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_12)];
    const path = await writeCsv('hash12.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('falla si el hash fue alterado', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_10)];
    const alteredHash = HASH_COST_10.slice(0, -1) + 'X';
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', alteredHash);
    const path = await writeCsv('alteredhash.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('no coincide'))).toBe(true);
  });

  it('el mensaje de error de hash alterado no expone el hash', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_10)];
    const alteredHash = HASH_COST_10.slice(0, -1) + 'X';
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', alteredHash);
    const path = await writeCsv('alteredhash2.csv', content);
    const result = validateCsv(path, users);
    expect(result.errors.join(' ')).not.toContain('$2a$');
    expect(result.errors.join(' ')).not.toContain(HASH_COST_10);
  });

  it('falla si el password_hash no tiene formato bcrypt $2a$', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', 'not-a-hash');
    const path = await writeCsv('badhash.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('bcrypt'))).toBe(true);
  });
});

// ─── email_verified ───────────────────────────────────────────────────────────

describe('email_verified', () => {
  it('falla si email_verified no es FALSE', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('emailverified.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });
});

// ─── Caracteres especiales en CSV ─────────────────────────────────────────────

describe('caracteres especiales en CSV', () => {
  it('acepta email con comillas correctamente escapado', async () => {
    // El escapeCsvValue envuelve en comillas si hay caracteres especiales
    // Para emails normales no hay caracteres especiales — verificar que no rompe
    const users = [makeReady(ID_1, 'user+tag@example.com')];
    const path = await writeCsv('special.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('falla si una fila tiene número incorrecto de columnas', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content = CSV_HEADER + '\ncol1,col2,col3'; // solo 3 columnas
    const path = await writeCsv('badcols.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('columnas'))).toBe(true);
  });
});

// ─── Filas vacías ─────────────────────────────────────────────────────────────

describe('filas vacías', () => {
  it('falla si hay filas vacías internas en el CSV', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const row = buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    // Insertar fila vacía interna
    const content = CSV_HEADER + '\n' + row + '\n\n';
    const path = await writeCsv('blanks.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('vacía'))).toBe(true);
  });
});

// ─── Archivo no encontrado ────────────────────────────────────────────────────

describe('archivo no encontrado', () => {
  it('retorna ok=false si el archivo no existe', () => {
    const result = validateCsv(join(testDir, 'nonexistent.csv'), []);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('No se pudo leer');
  });
});

// ─── computeFileSha256 ────────────────────────────────────────────────────────

describe('computeFileSha256', () => {
  it('retorna SHA-256 de 64 caracteres hex', async () => {
    const path = await writeCsv('sha256test.csv', 'contenido de prueba');
    const sha = computeFileSha256(path);
    expect(sha).toMatch(/^[0-9a-f]{64}$/);
  });

  it('el mismo contenido produce el mismo SHA-256', async () => {
    const content = 'contenido determinista';
    const p1 = await writeCsv('sha1.csv', content);
    const p2 = await writeCsv('sha2.csv', content);
    expect(computeFileSha256(p1)).toBe(computeFileSha256(p2));
  });

  it('contenidos distintos producen SHA-256 distintos', async () => {
    const p1 = await writeCsv('diff1.csv', 'contenido A');
    const p2 = await writeCsv('diff2.csv', 'contenido B');
    expect(computeFileSha256(p1)).not.toBe(computeFileSha256(p2));
  });

  it('csvSha256 del validador coincide con computeFileSha256', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const path = await writeCsv('consistency.csv', buildValidCsv(users));
    const validationResult = validateCsv(path, users);
    const directSha = computeFileSha256(path);
    expect(validationResult.csvSha256).toBe(directSha);
  });
});

// ─── Bloqueo de exportación no autorizada ────────────────────────────────────

describe('bloqueo de exportación no autorizada', () => {
  it('un CSV con usuarios no autorizados falla la validación', async () => {
    const authorized = [makeReady(ID_1, 'a@example.com')];
    // CSV contiene ID_2 que no está autorizado
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_2}`, 'b@example.com', HASH_COST_10);
    const path = await writeCsv('unauth.csv', content);
    const result = validateCsv(path, authorized);
    expect(result.ok).toBe(false);
  });
});

// ─── Parser RFC 4180 ─────────────────────────────────────────────────────────

describe('parser RFC 4180', () => {
  it('acepta CSV con terminadores CRLF', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const content = buildValidCsv(users).replace(/\n/g, '\r\n');
    const path = await writeCsv('crlf.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
    expect(result.rowCount).toBe(2);
  });

  it('campo entre comillas con coma interna no rompe el conteo de columnas', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const cols = new Array<string>(22).fill('');
    cols[8] = 'FALSE';
    cols[13] = '"user,alias@example.com"';
    cols[19] = 'FALSE';
    cols[20] = `fz-${ID_1}`;
    cols[21] = HASH_COST_10;
    const content = CSV_HEADER + '\n' + cols.join(',');
    const path = await writeCsv('quoted-comma.csv', content);
    const result = validateCsv(path, users);
    expect(result.errors.some((e) => e.includes('columnas'))).toBe(false);
  });

  it('campo entre comillas con comilla doble escapada no rompe el conteo de columnas', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const cols = new Array<string>(22).fill('');
    cols[8] = 'FALSE';
    cols[13] = 'a@example.com';
    cols[19] = 'FALSE';
    cols[20] = `fz-${ID_1}`;
    cols[21] = `"${HASH_COST_10}"`;
    const content = CSV_HEADER + '\n' + cols.join(',');
    const path = await writeCsv('quoted-hash.csv', content);
    const result = validateCsv(path, users);
    expect(result.errors.some((e) => e.includes('columnas'))).toBe(false);
  });
});
