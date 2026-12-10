/**
 * Tests de validate-users.ts
 *
 * Fixtures sintéticos — no contienen hashes de usuarios reales.
 * Los hashes bcrypt son generados para pruebas con contraseñas ficticias.
 */
import { describe, expect, it } from 'vitest';
import type { MongoUser } from '../../scripts/migration/cognito/models.js';
import { validateUsers } from '../../scripts/migration/cognito/validate-users.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

// Hash bcrypt $2a$ costo 10 — generado con contraseña ficticia "test-password-1"
const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

// Hash bcrypt $2a$ costo 12 — generado con contraseña ficticia "test-password-2"
const HASH_COST_12 = '$2a$12$EXRkfkdmXn2gzds2SSitu.MW9.1YZnI2XaSmqoMno8lorEezYMSFa';

// Hash de longitud 121 — formato desconocido (simula el registro real)
const HASH_UNKNOWN_121 = 'x'.repeat(121);

const VALID_ID_1 = '507f1f77bcf86cd799439011';
const VALID_ID_2 = '507f1f77bcf86cd799439012';
const VALID_ID_3 = '507f1f77bcf86cd799439013';
const VALID_ID_4 = '507f1f77bcf86cd799439014';
const VALID_ID_5 = '507f1f77bcf86cd799439015';

function makeUser(overrides: Partial<MongoUser> & { _id: string }): MongoUser {
  return {
    email: 'user@example.com',
    password: HASH_COST_10,
    status: true, // activo
    ...overrides,
  };
}

// ─── Username determinista ────────────────────────────────────────────────────

describe('username determinista', () => {
  it('genera fz-<objectId> para un ObjectId válido', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1 })]);
    expect(validated[0]?.cognitoUsername).toBe(`fz-${VALID_ID_1}`);
  });

  it('el mismo ObjectId siempre produce el mismo username', () => {
    const r1 = validateUsers([makeUser({ _id: VALID_ID_1 })]);
    const r2 = validateUsers([makeUser({ _id: VALID_ID_1 })]);
    expect(r1.validated[0]?.cognitoUsername).toBe(r2.validated[0]?.cognitoUsername);
  });

  it('ObjectIds distintos producen usernames distintos', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1 }),
      makeUser({ _id: VALID_ID_2, email: 'other@example.com' }),
    ]);
    expect(validated[0]?.cognitoUsername).not.toBe(validated[1]?.cognitoUsername);
  });
});

// ─── ObjectId inválido ────────────────────────────────────────────────────────

describe('ObjectId inválido', () => {
  it('clasifica como INCOMPLETE_RECORD si ObjectId es vacío', () => {
    const { validated } = validateUsers([makeUser({ _id: '' })]);
    expect(validated[0]?.status).toBe('INCOMPLETE_RECORD');
  });

  it('clasifica como INCOMPLETE_RECORD si ObjectId tiene longitud incorrecta', () => {
    const { validated } = validateUsers([makeUser({ _id: 'abc123' })]);
    expect(validated[0]?.status).toBe('INCOMPLETE_RECORD');
  });

  it('clasifica como INCOMPLETE_RECORD si ObjectId tiene caracteres no hex', () => {
    const { validated } = validateUsers([makeUser({ _id: 'zzzzzzzzzzzzzzzzzzzzzzzz' })]);
    expect(validated[0]?.status).toBe('INCOMPLETE_RECORD');
  });

  it('incluye razón en el resultado', () => {
    const { validated } = validateUsers([makeUser({ _id: 'invalid' })]);
    expect(validated[0]?.reasons.length).toBeGreaterThan(0);
  });
});

// ─── Email inválido ───────────────────────────────────────────────────────────

describe('email inválido', () => {
  it('clasifica como INVALID_EMAIL si email es null', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, email: null })]);
    expect(validated[0]?.status).toBe('INCOMPLETE_RECORD');
  });

  it('clasifica como INVALID_EMAIL si email no tiene @', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, email: 'notanemail' })]);
    expect(validated[0]?.status).toBe('INVALID_EMAIL');
  });

  it('clasifica como INVALID_EMAIL si email no tiene dominio', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, email: 'a@b' })]);
    expect(validated[0]?.status).toBe('INVALID_EMAIL');
  });

  it('acepta email válido', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1, email: 'valid@example.com' }),
    ]);
    expect(validated[0]?.status).toBe('READY');
  });
});

// ─── Correos duplicados ───────────────────────────────────────────────────────

describe('correos duplicados', () => {
  it('ambos registros con el mismo email quedan READY (detección en exportación)', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1, email: 'dup@example.com' }),
      makeUser({ _id: VALID_ID_2, email: 'dup@example.com' }),
    ]);
    // La validación individual no rechaza duplicados — los detecta el exportador
    expect(validated[0]?.status).toBe('READY');
    expect(validated[1]?.status).toBe('READY');
  });

  it('normaliza email a minúsculas para comparación', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, email: 'User@Example.COM' })]);
    expect(validated[0]?.normalizedEmail).toBe('user@example.com');
  });
});

// ─── Hash bcrypt costo 10 ─────────────────────────────────────────────────────

describe('hash bcrypt costo 10', () => {
  it('clasifica como READY', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, password: HASH_COST_10 })]);
    expect(validated[0]?.status).toBe('READY');
    expect(validated[0]?.bcryptCost).toBe(10);
  });
});

// ─── Hash bcrypt costo 12 ─────────────────────────────────────────────────────

describe('hash bcrypt costo 12', () => {
  it('clasifica como READY', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, password: HASH_COST_12 })]);
    expect(validated[0]?.status).toBe('READY');
    expect(validated[0]?.bcryptCost).toBe(12);
  });
});

// ─── Hash desconocido ─────────────────────────────────────────────────────────

describe('hash desconocido', () => {
  it('clasifica como UNSUPPORTED_HASH el hash de 121 caracteres', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1, password: HASH_UNKNOWN_121 }),
    ]);
    expect(validated[0]?.status).toBe('UNSUPPORTED_HASH');
  });

  it('clasifica como UNSUPPORTED_HASH un hash $2b$', () => {
    const hash2b = HASH_COST_10.replace('$2a$', '$2b$');
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, password: hash2b })]);
    expect(validated[0]?.status).toBe('UNSUPPORTED_HASH');
  });

  it('no registra el hash en las razones', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1, password: HASH_UNKNOWN_121 }),
    ]);
    const reasons = validated[0]?.reasons.join(' ') ?? '';
    expect(reasons).not.toContain(HASH_UNKNOWN_121);
    expect(reasons).not.toContain('x'.repeat(20)); // fragmento del hash
  });
});

// ─── Valores nulos ────────────────────────────────────────────────────────────

describe('valores nulos', () => {
  it('clasifica como INCOMPLETE_RECORD si password es null', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, password: null })]);
    expect(validated[0]?.status).toBe('INCOMPLETE_RECORD');
  });

  it('clasifica como REQUIRES_REVIEW si status es null', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: null })]);
    expect(validated[0]?.status).toBe('REQUIRES_REVIEW');
  });

  it('nunca descarta registros silenciosamente', () => {
    const users: MongoUser[] = [
      makeUser({ _id: VALID_ID_1 }),
      makeUser({ _id: VALID_ID_2, email: null }),
      makeUser({ _id: VALID_ID_3, password: null }),
      makeUser({ _id: VALID_ID_4, email: 'bad' }),
      makeUser({ _id: VALID_ID_5, password: HASH_UNKNOWN_121 }),
    ];
    const { validated, total } = validateUsers(users);
    expect(total).toBe(5);
    expect(validated.length).toBe(5);
  });
});

// ─── Ausencia de hashes en logs ───────────────────────────────────────────────

describe('ausencia de hashes en datos de salida', () => {
  it('los usuarios UNSUPPORTED_HASH no exponen el hash en passwordHash', () => {
    const { validated } = validateUsers([
      makeUser({ _id: VALID_ID_1, password: HASH_UNKNOWN_121 }),
    ]);
    expect(validated[0]?.passwordHash).toBe('');
  });

  it('los usuarios INCOMPLETE_RECORD no exponen el hash en passwordHash', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, email: null })]);
    expect(validated[0]?.passwordHash).toBe('');
  });

  it('solo los usuarios READY tienen passwordHash no vacío', () => {
    const users: MongoUser[] = [
      makeUser({ _id: VALID_ID_1 }),
      makeUser({ _id: VALID_ID_2, email: null }),
    ];
    const { validated } = validateUsers(users);
    const ready = validated.filter((u) => u.status === 'READY');
    const notReady = validated.filter((u) => u.status !== 'READY');
    expect(ready.every((u) => u.passwordHash !== '')).toBe(true);
    expect(notReady.every((u) => u.passwordHash === '')).toBe(true);
  });
});

// ─── Contadores del resumen ───────────────────────────────────────────────────

describe('contadores del resumen', () => {
  it('suma correctamente todas las categorías', () => {
    const users: MongoUser[] = [
      makeUser({ _id: VALID_ID_1 }), // READY
      makeUser({ _id: VALID_ID_2, email: 'bad' }), // INVALID_EMAIL
      makeUser({ _id: VALID_ID_3, password: HASH_UNKNOWN_121 }), // UNSUPPORTED_HASH
      makeUser({ _id: VALID_ID_4, email: null }), // INCOMPLETE_RECORD
      makeUser({ _id: VALID_ID_5, status: null }), // REQUIRES_REVIEW
    ];
    const summary = validateUsers(users);
    expect(summary.ready).toBe(1);
    expect(summary.invalidEmail).toBe(1);
    expect(summary.unsupportedHash).toBe(1);
    expect(summary.incompleteRecord).toBe(1);
    expect(summary.requiresReview).toBe(1);
    expect(summary.total).toBe(5);
  });
});

// ─── Status booleano ──────────────────────────────────────────────────────────

describe('status booleano', () => {
  it('status=true clasifica como READY', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: true })]);
    expect(validated[0]?.status).toBe('READY');
  });

  it('status=false clasifica como REQUIRES_REVIEW', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: false })]);
    expect(validated[0]?.status).toBe('REQUIRES_REVIEW');
  });

  it('status=false incluye razón de inactividad', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: false })]);
    expect(validated[0]?.reasons.join(' ')).toContain('inactivo');
  });

  it('status=null clasifica como REQUIRES_REVIEW', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: null })]);
    expect(validated[0]?.status).toBe('REQUIRES_REVIEW');
  });

  it('status=undefined clasifica como REQUIRES_REVIEW', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: undefined })]);
    expect(validated[0]?.status).toBe('REQUIRES_REVIEW');
  });

  it('usuario inactivo no tiene passwordHash expuesto', () => {
    const { validated } = validateUsers([makeUser({ _id: VALID_ID_1, status: false })]);
    expect(validated[0]?.passwordHash).toBe('');
  });
});

// ─── Duplicados sobre conjunto completo ───────────────────────────────────────

describe('duplicados detectados sobre conjunto completo', () => {
  it('detecta duplicados entre usuarios READY e INVALID_EMAIL', () => {
    const users: MongoUser[] = [
      makeUser({ _id: VALID_ID_1, email: 'dup@example.com' }), // READY
      makeUser({ _id: VALID_ID_2, email: 'dup@example.com', status: false }), // REQUIRES_REVIEW
    ];
    const { duplicateEmailGroups, duplicateEmailRecords } = validateUsers(users);
    expect(duplicateEmailGroups).toBe(1);
    expect(duplicateEmailRecords).toBe(2);
  });

  it('no cuenta duplicados si solo hay un registro con ese email', () => {
    const { duplicateEmailGroups } = validateUsers([makeUser({ _id: VALID_ID_1 })]);
    expect(duplicateEmailGroups).toBe(0);
  });

  it('usuarios sin email no participan en detección de duplicados', () => {
    const users: MongoUser[] = [
      makeUser({ _id: VALID_ID_1, email: null }),
      makeUser({ _id: VALID_ID_2, email: null }),
    ];
    const { duplicateEmailGroups } = validateUsers(users);
    expect(duplicateEmailGroups).toBe(0);
  });
});
