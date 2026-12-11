/**
 * Tests de pilot-plan.ts
 *
 * Usa exclusivamente fixtures sintéticos. No accede a MongoDB ni a AWS.
 */
import { describe, expect, it } from 'vitest';
import type { ValidatedUser } from '../../scripts/migration/cognito/models.js';
import { buildPilotPlan } from '../../scripts/migration/cognito/pilot-plan.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const ID_1 = '507f1f77bcf86cd799439011';
const ID_2 = '507f1f77bcf86cd799439012';
const ID_3 = '507f1f77bcf86cd799439013';
const ID_4 = '507f1f77bcf86cd799439014';
const ID_5 = '507f1f77bcf86cd799439015';
const ID_6 = '507f1f77bcf86cd799439016'; // fuera del lote — para duplicados externos

function makeReady(id: string, email: string): ValidatedUser {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: HASH_COST_10,
    bcryptCost: 10,
    status: 'READY',
    reasons: [],
  };
}

function makeRequiresReview(id: string, email: string): ValidatedUser {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: '',
    bcryptCost: 0,
    status: 'REQUIRES_REVIEW',
    reasons: ['usuario inactivo (active=false): requiere revisión antes de migrar'],
  };
}

function makeUnsupportedHash(id: string, email: string): ValidatedUser {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: '',
    bcryptCost: 0,
    status: 'UNSUPPORTED_HASH',
    reasons: ['hash incompatible: formato no reconocido (longitud 121)'],
  };
}

// ─── Estructura del resultado ─────────────────────────────────────────────────

describe('estructura del resultado', () => {
  it('retorna batchId, planDigest, generatedAt y cognitoCollisionCheck', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.batchId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(plan.planDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(plan.generatedAt).toBeTruthy();
    expect(plan.cognitoCollisionCheck).toBe('NOT_EXECUTED');
  });

  it('totalRequested refleja la cantidad de ObjectIds solicitados', () => {
    const plan = buildPilotPlan(
      [ID_1, ID_2],
      [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')],
    );
    expect(plan.totalRequested).toBe(2);
  });
});

// ─── Usuario ELIGIBLE ─────────────────────────────────────────────────────────

describe('usuario ELIGIBLE', () => {
  it('clasifica como ELIGIBLE un usuario READY sin email duplicado', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('ELIGIBLE');
    expect(plan.eligible).toBe(1);
  });

  it('ELIGIBLE no tiene razones', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.reasons).toHaveLength(0);
  });

  it('ELIGIBLE incluye cognitoUsername y normalizedEmail', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'User@Example.COM')]);
    expect(plan.entries[0]?.cognitoUsername).toBe(`fz-${ID_1}`);
    expect(plan.entries[0]?.normalizedEmail).toBe('user@example.com');
  });

  it('ELIGIBLE incluye bcryptCost', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.bcryptCost).toBe(10);
  });
});

// ─── Usuario NOT_FOUND ────────────────────────────────────────────────────────

describe('usuario NOT_FOUND', () => {
  it('clasifica como NOT_FOUND si el ObjectId no existe en MongoDB', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_2, 'b@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('NOT_FOUND');
    expect(plan.notFound).toBe(1);
  });

  it('NOT_FOUND incluye razón', () => {
    const plan = buildPilotPlan([ID_1], []);
    expect(plan.entries[0]?.reasons.length).toBeGreaterThan(0);
  });
});

// ─── Usuario INELIGIBLE ───────────────────────────────────────────────────────

describe('usuario INELIGIBLE', () => {
  it('clasifica como INELIGIBLE un usuario REQUIRES_REVIEW', () => {
    const plan = buildPilotPlan([ID_1], [makeRequiresReview(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('INELIGIBLE');
    expect(plan.ineligible).toBe(1);
  });

  it('clasifica como INELIGIBLE un usuario UNSUPPORTED_HASH', () => {
    const plan = buildPilotPlan([ID_1], [makeUnsupportedHash(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('INELIGIBLE');
  });

  it('INELIGIBLE incluye las razones del validador original', () => {
    const plan = buildPilotPlan([ID_1], [makeRequiresReview(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.reasons.join(' ')).toContain('inactivo');
  });

  it('INELIGIBLE no expone passwordHash', () => {
    const plan = buildPilotPlan([ID_1], [makeRequiresReview(ID_1, 'a@example.com')]);
    const serialized = JSON.stringify(plan);
    expect(serialized).not.toContain('$2a$');
    expect(serialized).not.toContain(HASH_COST_10);
  });
});

// ─── Email duplicado dentro del lote ─────────────────────────────────────────

describe('email duplicado dentro del lote', () => {
  it('clasifica como DUPLICATE_EMAIL ambos registros con email compartido', () => {
    const universe = [makeReady(ID_1, 'dup@example.com'), makeReady(ID_2, 'dup@example.com')];
    const plan = buildPilotPlan([ID_1, ID_2], universe);
    expect(plan.entries[0]?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.entries[1]?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.duplicateEmail).toBe(2);
  });

  it('DUPLICATE_EMAIL incluye razón de titularidad', () => {
    const universe = [makeReady(ID_1, 'dup@example.com'), makeReady(ID_2, 'dup@example.com')];
    const plan = buildPilotPlan([ID_1], universe);
    expect(plan.entries[0]?.reasons.join(' ')).toContain('titularidad');
  });
});

// ─── Email duplicado fuera del lote ──────────────────────────────────────────

describe('email duplicado fuera del lote', () => {
  it('clasifica como DUPLICATE_EMAIL si el email aparece en un registro fuera del lote', () => {
    // ID_1 está en el lote; ID_6 no está en el lote pero comparte email
    const universe = [
      makeReady(ID_1, 'shared@example.com'),
      makeReady(ID_6, 'shared@example.com'), // fuera del lote
    ];
    const plan = buildPilotPlan([ID_1], universe);
    expect(plan.entries[0]?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.duplicateEmail).toBe(1);
  });

  it('no afecta a usuarios con email único aunque haya duplicados en el universo', () => {
    const universe = [
      makeReady(ID_1, 'unique@example.com'),
      makeReady(ID_2, 'dup@example.com'),
      makeReady(ID_6, 'dup@example.com'),
    ];
    const plan = buildPilotPlan([ID_1], universe);
    expect(plan.entries[0]?.eligibility).toBe('ELIGIBLE');
  });
});

// ─── Lote mixto ───────────────────────────────────────────────────────────────

describe('lote mixto', () => {
  it('clasifica correctamente un lote con todos los estados', () => {
    const universe = [
      makeReady(ID_1, 'a@example.com'),
      makeRequiresReview(ID_2, 'b@example.com'),
      makeUnsupportedHash(ID_3, 'c@example.com'),
      makeReady(ID_4, 'dup@example.com'),
      makeReady(ID_5, 'dup@example.com'),
    ];
    const plan = buildPilotPlan([ID_1, ID_2, ID_3, ID_4, ID_6], universe);

    const byId = new Map(plan.entries.map((e) => [e.mongoId, e]));
    expect(byId.get(ID_1)?.eligibility).toBe('ELIGIBLE');
    expect(byId.get(ID_2)?.eligibility).toBe('INELIGIBLE');
    expect(byId.get(ID_3)?.eligibility).toBe('INELIGIBLE');
    expect(byId.get(ID_4)?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(byId.get(ID_6)?.eligibility).toBe('NOT_FOUND');

    expect(plan.eligible).toBe(1);
    expect(plan.ineligible).toBe(2);
    expect(plan.duplicateEmail).toBe(1);
    expect(plan.notFound).toBe(1);
  });
});

// ─── Huella determinista ──────────────────────────────────────────────────────

describe('huella determinista', () => {
  it('planDigest es un SHA-256 de 64 caracteres hex', () => {
    const plan = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.planDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('dos ejecuciones equivalentes generan la misma huella', () => {
    const universe = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const plan1 = buildPilotPlan([ID_1, ID_2], universe);
    const plan2 = buildPilotPlan([ID_1, ID_2], universe);
    expect(plan1.planDigest).toBe(plan2.planDigest);
  });

  it('dos ejecuciones equivalentes tienen batchId diferentes', () => {
    const universe = [makeReady(ID_1, 'a@example.com')];
    const plan1 = buildPilotPlan([ID_1], universe);
    const plan2 = buildPilotPlan([ID_1], universe);
    expect(plan1.batchId).not.toBe(plan2.batchId);
  });

  it('cambiar el orden de la allowlist no altera la huella', () => {
    const universe = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const plan1 = buildPilotPlan([ID_1, ID_2], universe);
    const plan2 = buildPilotPlan([ID_2, ID_1], universe);
    expect(plan1.planDigest).toBe(plan2.planDigest);
  });

  it('cambiar el email altera la huella', () => {
    const plan1 = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    const plan2 = buildPilotPlan([ID_1], [makeReady(ID_1, 'b@example.com')]);
    expect(plan1.planDigest).not.toBe(plan2.planDigest);
  });

  it('cambiar la elegibilidad altera la huella', () => {
    const plan1 = buildPilotPlan([ID_1], [makeReady(ID_1, 'a@example.com')]);
    const plan2 = buildPilotPlan([ID_1], [makeRequiresReview(ID_1, 'a@example.com')]);
    expect(plan1.planDigest).not.toBe(plan2.planDigest);
  });

  it('la huella no incluye hashes ni contraseñas', () => {
    const userWithHash: ValidatedUser = {
      ...makeReady(ID_1, 'a@example.com'),
      passwordHash: HASH_COST_10,
    };
    const userWithoutHash: ValidatedUser = {
      ...makeReady(ID_1, 'a@example.com'),
      passwordHash: '',
    };
    const plan1 = buildPilotPlan([ID_1], [userWithHash]);
    const plan2 = buildPilotPlan([ID_1], [userWithoutHash]);
    expect(plan1.planDigest).toBe(plan2.planDigest);
  });
});

// ─── Ausencia de hashes en outputs ───────────────────────────────────────────

describe('ausencia de hashes en outputs', () => {
  it('el plan serializado no contiene hashes bcrypt', () => {
    const universe = [makeReady(ID_1, 'a@example.com'), makeRequiresReview(ID_2, 'b@example.com')];
    const plan = buildPilotPlan([ID_1, ID_2], universe);
    const serialized = JSON.stringify(plan);
    expect(serialized).not.toContain('$2a$');
    expect(serialized).not.toContain(HASH_COST_10);
  });

  it('las entradas NOT_FOUND no exponen el ObjectId en razones', () => {
    const plan = buildPilotPlan([ID_1], []);
    // La razón puede mencionar "ObjectId" genéricamente pero no el valor específico
    const reasons = plan.entries[0]?.reasons.join(' ') ?? '';
    // El mongoId sí aparece en la entrada (es necesario para identificar el registro),
    // pero no debe aparecer en los mensajes de razón
    expect(reasons).not.toContain(ID_1);
  });
});

// ─── Allowlist vacía ──────────────────────────────────────────────────────────

describe('allowlist vacía', () => {
  it('retorna plan con cero entradas si la allowlist está vacía', () => {
    const plan = buildPilotPlan([], [makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries).toHaveLength(0);
    expect(plan.totalRequested).toBe(0);
    expect(plan.eligible).toBe(0);
  });
});

// ─── Sin escrituras a MongoDB ni Cognito ─────────────────────────────────────

describe('sin efectos secundarios', () => {
  it('buildPilotPlan es una función pura — no modifica el universo de entrada', () => {
    const universe = [makeReady(ID_1, 'a@example.com')];
    const originalLength = universe.length;
    buildPilotPlan([ID_1], universe);
    expect(universe.length).toBe(originalLength);
    expect(universe[0]?.status).toBe('READY');
  });
});
