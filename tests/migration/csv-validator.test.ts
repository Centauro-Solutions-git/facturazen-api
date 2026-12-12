/**
 * Tests de csv-validator.ts
 *
 * Todos los tests usan directorios temporales creados con mkdtemp.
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
function buildRow(
  username: string,
  email: string,
  hash: string,
  emailVerified = 'FALSE',
  mfaEnabled = 'FALSE',
): string {
  const cols = new Array<string>(22).fill('');
  cols[8] = emailVerified;
  cols[13] = email;
  cols[19] = mfaEnabled;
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
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
    const path = await writeCsv('missing.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes(`fz-${ID_2}`) && e.includes('no encontrado'))).toBe(
      true,
    );
  });
});

// ─── Verificación de email por fila ──────────────────────────────────────────

describe('verificación de email por fila', () => {
  it('acepta el email correcto para el username', async () => {
    const users = [makeReady(ID_1, 'correct@example.com')];
    const path = await writeCsv('email-ok.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('falla si el email del CSV no coincide con el esperado para ese username', async () => {
    const users = [makeReady(ID_1, 'correct@example.com')];
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'wrong@example.com', HASH_COST_10);
    const path = await writeCsv('email-mismatch.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email') && e.includes('no coincide'))).toBe(true);
  });

  it('falla si el email está vacío cuando se espera uno', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, '', HASH_COST_10);
    const path = await writeCsv('email-empty.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email'))).toBe(true);
  });

  it('verifica email de cada usuario independientemente', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    // ID_1 correcto, ID_2 con email incorrecto
    const content =
      CSV_HEADER +
      '\n' +
      buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10) +
      '\n' +
      buildRow(`fz-${ID_2}`, 'wrong@example.com', HASH_COST_10);
    const path = await writeCsv('email-partial.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes(`fz-${ID_2}`))).toBe(true);
    // ID_1 no debe tener error de email
    expect(result.errors.some((e) => e.includes(`fz-${ID_1}`) && e.includes('email'))).toBe(false);
  });
});

// ─── Verificación de cognito:mfa_enabled ─────────────────────────────────────

describe('cognito:mfa_enabled', () => {
  it('acepta mfa_enabled=FALSE', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const path = await writeCsv('mfa-ok.csv', buildValidCsv(users));
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('falla si cognito:mfa_enabled no es FALSE', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'FALSE', 'TRUE');
    const path = await writeCsv('mfa-true.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('mfa_enabled'))).toBe(true);
  });

  it('falla si cognito:mfa_enabled está vacío', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'FALSE', '');
    const path = await writeCsv('mfa-empty.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('mfa_enabled'))).toBe(true);
  });
});

// ─── Preservación exacta de hashes ───────────────────────────────────────────

describe('preservación de hashes', () => {
  it('acepta hash cost 10 correcto', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_10)];
    const path = await writeCsv('hash10.csv', buildValidCsv(users));
    expect(validateCsv(path, users).ok).toBe(true);
  });

  it('acepta hash cost 12 correcto', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_12)];
    const path = await writeCsv('hash12.csv', buildValidCsv(users));
    expect(validateCsv(path, users).ok).toBe(true);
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

// ─── Filas vacías ─────────────────────────────────────────────────────────────

describe('filas vacías', () => {
  it('falla si hay filas vacías internas en el CSV', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const row = buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10);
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
    expect(computeFileSha256(path)).toMatch(/^[0-9a-f]{64}$/);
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
    expect(validationResult.csvSha256).toBe(computeFileSha256(path));
  });
});

// ─── Bloqueo de exportación no autorizada ────────────────────────────────────

describe('bloqueo de exportación no autorizada', () => {
  it('un CSV con usuarios no autorizados falla la validación', async () => {
    const authorized = [makeReady(ID_1, 'a@example.com')];
    const content = CSV_HEADER + '\n' + buildRow(`fz-${ID_2}`, 'b@example.com', HASH_COST_10);
    const path = await writeCsv('unauth.csv', content);
    expect(validateCsv(path, authorized).ok).toBe(false);
  });
});

// ─── Parser RFC 4180 — casos válidos ─────────────────────────────────────────

describe('parser RFC 4180 — casos válidos', () => {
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
    const path = await writeCsv('quoted-comma.csv', CSV_HEADER + '\n' + cols.join(','));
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
    const path = await writeCsv('quoted-hash.csv', CSV_HEADER + '\n' + cols.join(','));
    const result = validateCsv(path, users);
    expect(result.errors.some((e) => e.includes('columnas'))).toBe(false);
  });
});

// ─── Parser RFC 4180 — casos malformados ─────────────────────────────────────

describe('parser RFC 4180 — casos malformados', () => {
  it('rechaza CSV con comilla sin cerrar al final del archivo', async () => {
    const content =
      CSV_HEADER + '\n' + ',,,,,,,,FALSE,,,,,a@example.com,,,,,,,fz-id,"hash_sin_cerrar';
    const path = await writeCsv('unclosed-quote.csv', content);
    const result = validateCsv(path, [makeReady(ID_1, 'a@example.com')]);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('malformado') || e.includes('comilla'))).toBe(true);
  });

  it('rechaza CSV con carácter inesperado después del cierre de comillas', async () => {
    // "valor"X — X después del cierre es inválido
    const content = CSV_HEADER + '\n' + ',,,,,,,,FALSE,,,,,a@example.com,,,,,,,fz-id,"hash"EXTRA';
    const path = await writeCsv('char-after-close.csv', content);
    const result = validateCsv(path, [makeReady(ID_1, 'a@example.com')]);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('malformado'))).toBe(true);
  });

  it('rechaza CSV con comilla de apertura en medio de campo sin comillas', async () => {
    // campo iniciado sin comillas y luego aparece una comilla
    const content = CSV_HEADER + '\n' + ',,,,,,,,FALSE,,,,,a@example.com,,,,,,,fz-id,hash"medio';
    const path = await writeCsv('mid-quote.csv', content);
    const result = validateCsv(path, [makeReady(ID_1, 'a@example.com')]);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('malformado'))).toBe(true);
  });
});

// ─── Política de email_verified según atestaciones ────────────────────────────
// Regresión AUTH-MIG-06A: CloudWatch line 2 — email_verified=FALSE rechazado
// cuando email está en AutoVerifiedAttributes del User Pool.

import type { EmailVerificationAttestation } from '../../scripts/migration/cognito/models.js';

function makeAttestation(
  mongoId: string,
  normalizedEmail: string,
  planDigest: string,
): EmailVerificationAttestation {
  return {
    mongoId,
    normalizedEmail,
    planDigest,
    attestedBy: 'test-operador',
    attestedAt: '2024-01-15T10:00:00.000Z',
  };
}

describe('email_verified — regresión AUTH-MIG-06A (CloudWatch line 2)', () => {
  it('rechaza email_verified=FALSE cuando hay atestación (pool requiere TRUE)', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    // CSV con FALSE pero hay atestación — debe rechazarse
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'FALSE');
    const path = await writeCsv('regression-false.csv', content);
    const verifications = new Map([
      [ID_1, makeAttestation(ID_1, 'a@example.com', 'plan-digest-test')],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
    expect(result.errors.some((e) => e.includes('TRUE'))).toBe(true);
  });

  it('acepta email_verified=TRUE cuando hay atestación válida', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('attested-true.csv', content);
    const verifications = new Map([
      [ID_1, makeAttestation(ID_1, 'a@example.com', 'plan-digest-test')],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('acepta email_verified=FALSE cuando no hay atestación', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'FALSE');
    const path = await writeCsv('no-attest-false.csv', content);
    // Sin emailVerifications — se espera FALSE
    const result = validateCsv(path, users);
    expect(result.ok).toBe(true);
  });

  it('rechaza email_verified=TRUE cuando no hay atestación', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('no-attest-true.csv', content);
    const result = validateCsv(path, users);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('atestación de otro mongoId no aplica al usuario actual', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('wrong-id-attest.csv', content);
    // Atestación para ID_2, no para ID_1
    const verifications = new Map([
      [ID_2, makeAttestation(ID_2, 'b@example.com', 'plan-digest-test')],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('múltiples usuarios: cada uno validado independientemente según su atestación', async () => {
    const users = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    // ID_1 con atestación → TRUE; ID_2 sin atestación → FALSE
    const content =
      CSV_HEADER +
      '\n' +
      buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE') +
      '\n' +
      buildRow(`fz-${ID_2}`, 'b@example.com', HASH_COST_10, 'FALSE');
    const path = await writeCsv('mixed-attest.csv', content);
    const verifications = new Map([
      [ID_1, makeAttestation(ID_1, 'a@example.com', 'plan-digest-test')],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(true);
  });

  it('no modifica el hash bcrypt al cambiar email_verified', async () => {
    const users = [makeReady(ID_1, 'a@example.com', HASH_COST_12)];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_12, 'TRUE');
    const path = await writeCsv('hash-preserved.csv', content);
    const verifications = new Map([
      [ID_1, makeAttestation(ID_1, 'a@example.com', 'plan-digest-test')],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

// ─── Verificación de contenido de atestación (AUTH-MIG-06B bloqueante 2) ──────
// El validador debe verificar el contenido de la atestación, no solo su
// existencia en el Map. Una atestación con mongoId o normalizedEmail incorrectos
// no debe considerarse válida.

describe('email_verified — verificación de contenido de atestación (AUTH-MIG-06B)', () => {
  it('rechaza email_verified=TRUE cuando la atestación tiene mongoId incorrecto', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('wrong-mongoid-att.csv', content);
    // Atestación con mongoId diferente al del usuario
    const verifications = new Map([
      [
        ID_1,
        {
          mongoId: ID_2, // mongoId incorrecto
          normalizedEmail: 'a@example.com',
          planDigest: 'plan-digest-test',
          attestedBy: 'ops',
          attestedAt: '2024-01-15T10:00:00.000Z',
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('rechaza email_verified=TRUE cuando la atestación tiene normalizedEmail incorrecto', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('wrong-email-att.csv', content);
    const verifications = new Map([
      [
        ID_1,
        {
          mongoId: ID_1,
          normalizedEmail: 'other@example.com', // email incorrecto
          planDigest: 'plan-digest-test',
          attestedBy: 'ops',
          attestedAt: '2024-01-15T10:00:00.000Z',
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('rechaza email_verified=TRUE cuando la atestación tiene attestedBy vacío', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('empty-attestedby.csv', content);
    const verifications = new Map([
      [
        ID_1,
        {
          mongoId: ID_1,
          normalizedEmail: 'a@example.com',
          planDigest: 'plan-digest-test',
          attestedBy: '   ', // vacío
          attestedAt: '2024-01-15T10:00:00.000Z',
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('rechaza email_verified=TRUE cuando la atestación tiene planDigest vacío', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('empty-plandigest.csv', content);
    const verifications = new Map([
      [
        ID_1,
        {
          mongoId: ID_1,
          normalizedEmail: 'a@example.com',
          planDigest: '', // vacío
          attestedBy: 'ops',
          attestedAt: '2024-01-15T10:00:00.000Z',
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes('email_verified'))).toBe(true);
  });

  it('acepta email_verified=TRUE cuando todos los campos de la atestación son correctos', async () => {
    const users = [makeReady(ID_1, 'a@example.com')];
    const content =
      CSV_HEADER + '\n' + buildRow(`fz-${ID_1}`, 'a@example.com', HASH_COST_10, 'TRUE');
    const path = await writeCsv('full-valid-att.csv', content);
    const verifications = new Map([
      [
        ID_1,
        {
          mongoId: ID_1,
          normalizedEmail: 'a@example.com',
          planDigest: 'plan-digest-test',
          attestedBy: 'ops',
          attestedAt: '2024-01-15T10:00:00.000Z',
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = validateCsv(path, users, verifications);
    expect(result.ok).toBe(true);
  });
});
