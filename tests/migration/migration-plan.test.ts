/**
 * Tests de migration-plan.ts
 *
 * Usa exclusivamente fixtures sintéticos. No accede a MongoDB ni a AWS.
 */
import { describe, expect, it } from 'vitest';
import type { ValidatedUser } from '../../scripts/migration/cognito/models.js';
import {
  buildFullPlan,
  verifyPlanConsistency,
} from '../../scripts/migration/cognito/migration-plan.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const ID_1 = '507f1f77bcf86cd799439011';
const ID_2 = '507f1f77bcf86cd799439012';
const ID_3 = '507f1f77bcf86cd799439013';
const ID_4 = '507f1f77bcf86cd799439014';
const ID_5 = '507f1f77bcf86cd799439015';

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

function makeInactive(id: string, email: string): ValidatedUser {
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
    reasons: ['hash incompatible: formato no reconocido'],
  };
}

// ─── Estructura del resultado ─────────────────────────────────────────────────

describe('estructura del resultado', () => {
  it('retorna planId UUID v4, planDigest SHA-256 y generatedAt', () => {
    const plan = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    expect(plan.planId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(plan.planDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(plan.generatedAt).toBeTruthy();
  });

  it('totalUsers refleja el universo completo', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'a@example.com'),
      makeReady(ID_2, 'b@example.com'),
      makeInactive(ID_3, 'c@example.com'),
    ]);
    expect(plan.totalUsers).toBe(3);
  });

  it('contadores suman totalUsers', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'a@example.com'),
      makeInactive(ID_2, 'b@example.com'),
      makeReady(ID_3, 'dup@example.com'),
      makeReady(ID_4, 'dup@example.com'),
    ]);
    expect(plan.eligible + plan.ineligible + plan.duplicateEmail).toBe(plan.totalUsers);
  });
});

// ─── Lectura de todos los usuarios ───────────────────────────────────────────

describe('plan completo sin allowlist', () => {
  it('incluye todos los usuarios del universo', () => {
    const universe = [
      makeReady(ID_1, 'a@example.com'),
      makeReady(ID_2, 'b@example.com'),
      makeInactive(ID_3, 'c@example.com'),
    ];
    const plan = buildFullPlan(universe);
    expect(plan.entries).toHaveLength(3);
    const ids = plan.entries.map((e) => e.mongoId);
    expect(ids).toContain(ID_1);
    expect(ids).toContain(ID_2);
    expect(ids).toContain(ID_3);
  });

  it('universo vacío produce plan con cero entradas', () => {
    const plan = buildFullPlan([]);
    expect(plan.entries).toHaveLength(0);
    expect(plan.totalUsers).toBe(0);
    expect(plan.eligible).toBe(0);
  });
});

// ─── Clasificación correcta ───────────────────────────────────────────────────

describe('clasificación de elegibilidad', () => {
  it('READY sin email duplicado → ELIGIBLE', () => {
    const plan = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('ELIGIBLE');
    expect(plan.eligible).toBe(1);
  });

  it('REQUIRES_REVIEW → INELIGIBLE', () => {
    const plan = buildFullPlan([makeInactive(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('INELIGIBLE');
    expect(plan.ineligible).toBe(1);
  });

  it('UNSUPPORTED_HASH → INELIGIBLE', () => {
    const plan = buildFullPlan([makeUnsupportedHash(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.eligibility).toBe('INELIGIBLE');
  });

  it('INELIGIBLE incluye las razones del validador', () => {
    const plan = buildFullPlan([makeInactive(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.reasons.join(' ')).toContain('inactivo');
  });

  it('ELIGIBLE no tiene razones', () => {
    const plan = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    expect(plan.entries[0]?.reasons).toHaveLength(0);
  });
});

// ─── Emails duplicados ────────────────────────────────────────────────────────

describe('emails duplicados', () => {
  it('dos READY con mismo email → ambos DUPLICATE_EMAIL', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'dup@example.com'),
      makeReady(ID_2, 'dup@example.com'),
    ]);
    expect(plan.entries[0]?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.entries[1]?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.duplicateEmail).toBe(2);
  });

  it('READY con email único no se ve afectado por duplicados de otros', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'unique@example.com'),
      makeReady(ID_2, 'dup@example.com'),
      makeReady(ID_3, 'dup@example.com'),
    ]);
    const byId = new Map(plan.entries.map((e) => [e.mongoId, e]));
    expect(byId.get(ID_1)?.eligibility).toBe('ELIGIBLE');
    expect(byId.get(ID_2)?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(byId.get(ID_3)?.eligibility).toBe('DUPLICATE_EMAIL');
  });

  it('DUPLICATE_EMAIL incluye razón de titularidad', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'dup@example.com'),
      makeReady(ID_2, 'dup@example.com'),
    ]);
    expect(plan.entries[0]?.reasons.join(' ')).toContain('titularidad');
  });

  it('duplicado entre READY e INELIGIBLE: el READY queda DUPLICATE_EMAIL', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'shared@example.com'),
      makeInactive(ID_2, 'shared@example.com'),
    ]);
    const byId = new Map(plan.entries.map((e) => [e.mongoId, e]));
    expect(byId.get(ID_1)?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(byId.get(ID_2)?.eligibility).toBe('INELIGIBLE');
  });
});

// ─── Usuarios inválidos ───────────────────────────────────────────────────────

describe('usuarios inválidos', () => {
  it('lote mixto clasifica correctamente todos los estados', () => {
    const universe = [
      makeReady(ID_1, 'a@example.com'),
      makeInactive(ID_2, 'b@example.com'),
      makeUnsupportedHash(ID_3, 'c@example.com'),
      makeReady(ID_4, 'dup@example.com'),
      makeReady(ID_5, 'dup@example.com'),
    ];
    const plan = buildFullPlan(universe);
    const byId = new Map(plan.entries.map((e) => [e.mongoId, e]));
    expect(byId.get(ID_1)?.eligibility).toBe('ELIGIBLE');
    expect(byId.get(ID_2)?.eligibility).toBe('INELIGIBLE');
    expect(byId.get(ID_3)?.eligibility).toBe('INELIGIBLE');
    expect(byId.get(ID_4)?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(byId.get(ID_5)?.eligibility).toBe('DUPLICATE_EMAIL');
    expect(plan.eligible).toBe(1);
    expect(plan.ineligible).toBe(2);
    expect(plan.duplicateEmail).toBe(2);
  });
});

// ─── Ausencia de hashes en outputs ───────────────────────────────────────────

describe('ausencia de hashes en outputs', () => {
  it('el plan serializado no contiene hashes bcrypt', () => {
    const plan = buildFullPlan([
      makeReady(ID_1, 'a@example.com'),
      makeInactive(ID_2, 'b@example.com'),
    ]);
    const serialized = JSON.stringify(plan);
    expect(serialized).not.toContain('$2a$');
    expect(serialized).not.toContain(HASH_COST_10);
  });

  it('las entradas no exponen passwordHash', () => {
    const plan = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    const entry = plan.entries[0];
    expect(entry).not.toHaveProperty('passwordHash');
  });
});

// ─── Huella determinista ──────────────────────────────────────────────────────

describe('huella determinista', () => {
  it('planDigest es SHA-256 de 64 caracteres hex', () => {
    const plan = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    expect(plan.planDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('dos ejecuciones equivalentes producen la misma huella', () => {
    const universe = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    expect(buildFullPlan(universe).planDigest).toBe(buildFullPlan(universe).planDigest);
  });

  it('dos ejecuciones equivalentes tienen planId diferentes', () => {
    const universe = [makeReady(ID_1, 'a@example.com')];
    expect(buildFullPlan(universe).planId).not.toBe(buildFullPlan(universe).planId);
  });

  it('cambiar el email altera la huella', () => {
    const p1 = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    const p2 = buildFullPlan([makeReady(ID_1, 'b@example.com')]);
    expect(p1.planDigest).not.toBe(p2.planDigest);
  });

  it('cambiar la elegibilidad altera la huella', () => {
    const p1 = buildFullPlan([makeReady(ID_1, 'a@example.com')]);
    const p2 = buildFullPlan([makeInactive(ID_1, 'a@example.com')]);
    expect(p1.planDigest).not.toBe(p2.planDigest);
  });

  it('el orden de entrada en el universo no altera la huella', () => {
    const u1 = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const u2 = [makeReady(ID_2, 'b@example.com'), makeReady(ID_1, 'a@example.com')];
    expect(buildFullPlan(u1).planDigest).toBe(buildFullPlan(u2).planDigest);
  });

  it('la huella no depende del passwordHash', () => {
    const withHash: ValidatedUser = {
      ...makeReady(ID_1, 'a@example.com'),
      passwordHash: HASH_COST_10,
    };
    const withoutHash: ValidatedUser = { ...makeReady(ID_1, 'a@example.com'), passwordHash: '' };
    expect(buildFullPlan([withHash]).planDigest).toBe(buildFullPlan([withoutHash]).planDigest);
  });
});

// ─── Verificación de consistencia ────────────────────────────────────────────

describe('verifyPlanConsistency', () => {
  it('retorna consistent=true si el universo no cambió', () => {
    const universe = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const plan = buildFullPlan(universe);
    const result = verifyPlanConsistency(universe, plan.planDigest);
    expect(result.consistent).toBe(true);
  });

  it('retorna consistent=false si un email cambió', () => {
    const original = [makeReady(ID_1, 'a@example.com')];
    const plan = buildFullPlan(original);
    const modified = [makeReady(ID_1, 'changed@example.com')];
    const result = verifyPlanConsistency(modified, plan.planDigest);
    expect(result.consistent).toBe(false);
    if (!result.consistent) expect(result.reason).toContain('difiere del plan aprobado');
  });

  it('retorna consistent=false si un usuario fue desactivado', () => {
    const original = [makeReady(ID_1, 'a@example.com')];
    const plan = buildFullPlan(original);
    const modified = [makeInactive(ID_1, 'a@example.com')];
    const result = verifyPlanConsistency(modified, plan.planDigest);
    expect(result.consistent).toBe(false);
  });

  it('retorna consistent=false si se agregó un usuario nuevo', () => {
    const original = [makeReady(ID_1, 'a@example.com')];
    const plan = buildFullPlan(original);
    const modified = [makeReady(ID_1, 'a@example.com'), makeReady(ID_2, 'b@example.com')];
    const result = verifyPlanConsistency(modified, plan.planDigest);
    expect(result.consistent).toBe(false);
  });

  it('la verificación no modifica el universo de entrada', () => {
    const universe = [makeReady(ID_1, 'a@example.com')];
    const plan = buildFullPlan(universe);
    const originalLength = universe.length;
    verifyPlanConsistency(universe, plan.planDigest);
    expect(universe.length).toBe(originalLength);
    expect(universe[0]?.status).toBe('READY');
  });
});

// ─── Pureza de función ────────────────────────────────────────────────────────

describe('pureza de función', () => {
  it('buildFullPlan no modifica el universo de entrada', () => {
    const universe = [makeReady(ID_1, 'a@example.com')];
    const originalLength = universe.length;
    buildFullPlan(universe);
    expect(universe.length).toBe(originalLength);
    expect(universe[0]?.status).toBe('READY');
  });
});
