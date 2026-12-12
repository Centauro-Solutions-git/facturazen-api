/**
 * Tests de export-authorization.ts
 *
 * Cubre los escenarios de regresión del spec AUTH-MIG-03:
 *   - Plan inexistente o alterado
 *   - Digest incorrecto
 *   - Usuarios aprobados que desaparecieron
 *   - Usuario aprobado que cambia de estado
 *   - Email duplicado en lote aprobado
 *   - Exportación parcial rechazada
 *   - mongoId INELIGIBLE aprobado
 *   - Lote vacío
 *   - JSON malformado
 *   - Estructura incompleta
 *
 * Todos los tests usan fixtures sintéticos y directorios temporales.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  authorizeAndExport,
  createApproval,
  loadAndVerifyApproval,
  loadAndVerifyPlan,
  verifyBatchExact,
} from '../../scripts/migration/cognito/export-authorization.js';
import type {
  EmailVerificationAttestation,
  FullPlanEntry,
  ValidatedUser,
} from '../../scripts/migration/cognito/models.js';
import { buildFullPlan } from '../../scripts/migration/cognito/migration-plan.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

const HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const ID_1 = '507f1f77bcf86cd799439011';
const ID_2 = '507f1f77bcf86cd799439012';
const ID_3 = '507f1f77bcf86cd799439013';

function makeValidated(
  id: string,
  email: string,
  status: ValidatedUser['status'] = 'READY',
): ValidatedUser {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    email,
    normalizedEmail: email.toLowerCase(),
    passwordHash: HASH,
    bcryptCost: 10,
    status,
    reasons: status === 'READY' ? [] : [`estado: ${status}`],
  };
}

function makeEntry(
  id: string,
  email: string,
  eligibility: FullPlanEntry['eligibility'] = 'ELIGIBLE',
): FullPlanEntry {
  return {
    mongoId: id,
    cognitoUsername: `fz-${id}`,
    normalizedEmail: email,
    bcryptCost: 10,
    eligibility,
    reasons: [],
  };
}

let testDir: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-auth-test-'));
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

async function writePlan(name: string, content: string): Promise<string> {
  const path = join(testDir, name);
  await writeFile(path, content, { encoding: 'utf-8', mode: 0o600 });
  return path;
}

// ─── loadAndVerifyPlan — plan inexistente ─────────────────────────────────────

describe('loadAndVerifyPlan — plan inexistente', () => {
  it('retorna ok=false si el archivo no existe', () => {
    const validated = [makeValidated(ID_1, 'a@example.com')];
    const result = loadAndVerifyPlan(join(testDir, 'nonexistent.json'), validated);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('No se pudo leer');
  });
});

// ─── loadAndVerifyPlan — JSON malformado ──────────────────────────────────────

describe('loadAndVerifyPlan — JSON malformado', () => {
  it('retorna ok=false si el archivo no es JSON válido', async () => {
    const path = await writePlan('bad.json', '{ not valid json }');
    const result = loadAndVerifyPlan(path, [makeValidated(ID_1, 'a@example.com')]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('JSON');
  });
});

// ─── loadAndVerifyPlan — estructura incompleta ────────────────────────────────

describe('loadAndVerifyPlan — estructura incompleta', () => {
  it('retorna ok=false si falta planDigest', async () => {
    const path = await writePlan('incomplete.json', JSON.stringify({ planId: 'x', entries: [] }));
    const result = loadAndVerifyPlan(path, []);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('estructura');
  });

  it('retorna ok=false si falta entries', async () => {
    const path = await writePlan(
      'noentries.json',
      JSON.stringify({ planId: 'x', planDigest: 'y' }),
    );
    const result = loadAndVerifyPlan(path, []);
    expect(result.ok).toBe(false);
  });

  it('retorna ok=false si planDigest no es string', async () => {
    const path = await writePlan(
      'baddigest.json',
      JSON.stringify({ planId: 'x', planDigest: 42, entries: [] }),
    );
    const result = loadAndVerifyPlan(path, []);
    expect(result.ok).toBe(false);
  });
});

// ─── loadAndVerifyPlan — digest incorrecto (plan alterado) ────────────────────

describe('loadAndVerifyPlan — digest incorrecto', () => {
  it('retorna ok=false si el planDigest no coincide con el estado actual de MongoDB', async () => {
    const validated = [makeValidated(ID_1, 'a@example.com')];
    const plan = buildFullPlan(validated);

    // Guardar plan con digest correcto, luego simular que MongoDB cambió
    const planFile = { ...plan };
    const path = await writePlan('plan.json', JSON.stringify(planFile));

    // Estado actual diferente: un usuario más
    const changedValidated = [
      makeValidated(ID_1, 'a@example.com'),
      makeValidated(ID_2, 'b@example.com'),
    ];
    const result = loadAndVerifyPlan(path, changedValidated);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('difiere del plan aprobado');
  });

  it('retorna ok=false si el digest fue manipulado en el archivo', async () => {
    const validated = [makeValidated(ID_1, 'a@example.com')];
    const plan = buildFullPlan(validated);
    const tampered = { ...plan, planDigest: 'a'.repeat(64) };
    const path = await writePlan('tampered.json', JSON.stringify(tampered));

    const result = loadAndVerifyPlan(path, validated);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('no coincide');
  });

  it('retorna ok=true cuando el plan y el estado de MongoDB coinciden', async () => {
    const validated = [makeValidated(ID_1, 'a@example.com')];
    const plan = buildFullPlan(validated);
    const path = await writePlan('valid.json', JSON.stringify(plan));

    const result = loadAndVerifyPlan(path, validated);
    expect(result.ok).toBe(true);
  });
});

// ─── loadAndVerifyPlan — usuario aprobado que desapareció ────────────────────

describe('loadAndVerifyPlan — usuarios que desaparecieron', () => {
  it('retorna ok=false si un usuario del plan ya no existe en MongoDB', async () => {
    const validated = [makeValidated(ID_1, 'a@example.com'), makeValidated(ID_2, 'b@example.com')];
    const plan = buildFullPlan(validated);
    const path = await writePlan('plan.json', JSON.stringify(plan));

    // ID_2 desapareció de MongoDB
    const currentValidated = [makeValidated(ID_1, 'a@example.com')];
    const result = loadAndVerifyPlan(path, currentValidated);
    expect(result.ok).toBe(false);
  });
});

// ─── loadAndVerifyPlan — usuario que cambia de estado ────────────────────────

describe('loadAndVerifyPlan — usuario que cambia de estado', () => {
  it('retorna ok=false si un usuario READY pasa a REQUIRES_REVIEW entre plan y exportación', async () => {
    const validated = [makeValidated(ID_1, 'a@example.com', 'READY')];
    const plan = buildFullPlan(validated);
    const path = await writePlan('plan.json', JSON.stringify(plan));

    // El mismo usuario ahora está REQUIRES_REVIEW
    const changedValidated = [makeValidated(ID_1, 'a@example.com', 'REQUIRES_REVIEW')];
    const result = loadAndVerifyPlan(path, changedValidated);
    expect(result.ok).toBe(false);
  });
});

// ─── verifyBatchExact — lote vacío ────────────────────────────────────────────

describe('verifyBatchExact — lote vacío', () => {
  it('retorna ok=false si approvedMongoIds está vacío', () => {
    const entries = [makeEntry(ID_1, 'a@example.com')];
    const result = verifyBatchExact(new Set(), entries);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('vacío');
  });
});

// ─── verifyBatchExact — mongoId no existe en el plan ─────────────────────────

describe('verifyBatchExact — mongoId inexistente en el plan', () => {
  it('retorna ok=false si un mongoId aprobado no existe en el plan', () => {
    const entries = [makeEntry(ID_1, 'a@example.com')];
    const result = verifyBatchExact(new Set([ID_1, ID_2]), entries);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain(ID_2);
  });
});

// ─── verifyBatchExact — mongoId INELIGIBLE aprobado ──────────────────────────

describe('verifyBatchExact — mongoId INELIGIBLE', () => {
  it('retorna ok=false si un mongoId aprobado tiene eligibility=INELIGIBLE', () => {
    const entries = [
      makeEntry(ID_1, 'a@example.com', 'ELIGIBLE'),
      makeEntry(ID_2, 'b@example.com', 'INELIGIBLE'),
    ];
    const result = verifyBatchExact(new Set([ID_1, ID_2]), entries);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('INELIGIBLE');
  });
});

// ─── verifyBatchExact — email duplicado en lote aprobado ─────────────────────

describe('verifyBatchExact — email duplicado en lote aprobado', () => {
  it('retorna ok=false si un mongoId aprobado tiene eligibility=DUPLICATE_EMAIL', () => {
    const entries = [
      makeEntry(ID_1, 'dup@example.com', 'DUPLICATE_EMAIL'),
      makeEntry(ID_2, 'dup@example.com', 'DUPLICATE_EMAIL'),
    ];
    const result = verifyBatchExact(new Set([ID_1, ID_2]), entries);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('duplicado');
  });
});

// ─── verifyBatchExact — subconjunto explícito permitido ──────────────────────────────────

describe('verifyBatchExact — subconjunto explícito permitido', () => {
  it('retorna ok=true con un subconjunto de los ELIGIBLE del plan', () => {
    const entries = [
      makeEntry(ID_1, 'a@example.com', 'ELIGIBLE'),
      makeEntry(ID_2, 'b@example.com', 'ELIGIBLE'),
      makeEntry(ID_3, 'c@example.com', 'ELIGIBLE'),
    ];
    const result = verifyBatchExact(new Set([ID_1]), entries);
    expect(result.ok).toBe(true);
  });

  it('retorna ok=true cuando el lote aprobado coincide con todos los ELIGIBLE', () => {
    const entries = [
      makeEntry(ID_1, 'a@example.com', 'ELIGIBLE'),
      makeEntry(ID_2, 'b@example.com', 'ELIGIBLE'),
      makeEntry(ID_3, 'c@example.com', 'INELIGIBLE'),
    ];
    const result = verifyBatchExact(new Set([ID_1, ID_2]), entries);
    expect(result.ok).toBe(true);
  });

  it('INELIGIBLE y DUPLICATE_EMAIL en el plan no afectan la validez del subconjunto', () => {
    const entries = [
      makeEntry(ID_1, 'a@example.com', 'ELIGIBLE'),
      makeEntry(ID_2, 'dup@example.com', 'DUPLICATE_EMAIL'),
      makeEntry(ID_3, 'c@example.com', 'INELIGIBLE'),
    ];
    const result = verifyBatchExact(new Set([ID_1]), entries);
    expect(result.ok).toBe(true);
  });
});

// ─── verifyBatchExact — usernames duplicados en el lote ──────────────────────

describe('verifyBatchExact — usernames duplicados', () => {
  it('retorna ok=false si dos mongoIds aprobados producen el mismo cognitoUsername', () => {
    // Dos entradas con el mismo cognitoUsername (situación anómala en el plan)
    const entries: FullPlanEntry[] = [
      {
        mongoId: ID_1,
        cognitoUsername: 'fz-duplicado',
        normalizedEmail: 'a@example.com',
        bcryptCost: 10,
        eligibility: 'ELIGIBLE',
        reasons: [],
      },
      {
        mongoId: ID_2,
        cognitoUsername: 'fz-duplicado',
        normalizedEmail: 'b@example.com',
        bcryptCost: 10,
        eligibility: 'ELIGIBLE',
        reasons: [],
      },
    ];
    const result = verifyBatchExact(new Set([ID_1, ID_2]), entries);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('duplicado');
  });
});

// ─── authorizeAndExport ───────────────────────────────────────────────────────

describe('authorizeAndExport', () => {
  const HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

  function makeReadyUser(id: string, email: string): ValidatedUser {
    return {
      mongoId: id,
      cognitoUsername: `fz-${id}`,
      email,
      normalizedEmail: email,
      passwordHash: HASH,
      bcryptCost: 10,
      status: 'READY',
      reasons: [],
    };
  }

  let outputDir: string;
  let fakeRoot: string;

  beforeEach(async () => {
    fakeRoot = await mkdtemp(join(tmpdir(), 'fz-root-'));
    outputDir = await mkdtemp(join(tmpdir(), 'fz-out-'));
  });

  afterEach(async () => {
    await rm(fakeRoot, { recursive: true, force: true });
    await rm(outputDir, { recursive: true, force: true });
  });

  it('retorna ok=false si el archivo del plan no existe (bypass de verificación bloqueado)', async () => {
    const user = makeReadyUser(ID_1, 'a@example.com');
    const approvalPath = join(testDir, 'approval.json');
    const result = await authorizeAndExport(
      join(testDir, 'nonexistent.json'),
      approvalPath,
      [user],
      { outputDir, projectRoot: fakeRoot },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('No se pudo leer');
  });

  it('retorna ok=false si el archivo de aprobación no existe', async () => {
    const user = makeReadyUser(ID_1, 'a@example.com');
    const plan = buildFullPlan([user]);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const result = await authorizeAndExport(
      planPath,
      join(testDir, 'nonexistent-approval.json'),
      [user],
      { outputDir, projectRoot: fakeRoot },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('aprobación');
  });

  it('retorna ok=false si la aprobación tiene un planDigest diferente', async () => {
    const user = makeReadyUser(ID_1, 'a@example.com');
    const plan = buildFullPlan([user]);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    // Aprobación con planDigest incorrecto
    const approvalPath = join(testDir, 'approval.json');
    const badApproval = createApproval(approvalPath, 'a'.repeat(64), new Set([ID_1]), 'operador');
    expect(badApproval.ok).toBe(true);

    const result = await authorizeAndExport(planPath, approvalPath, [user], {
      outputDir,
      projectRoot: fakeRoot,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('planDigest');
  });

  it('retorna ok=true y exporta cuando plan, aprobación y usuarios son consistentes', async () => {
    const user = makeReadyUser(ID_1, 'a@example.com');
    const plan = buildFullPlan([user]);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([ID_1]), 'operador-test');

    const emailVerifications = new Map([
      [
        user.mongoId,
        {
          mongoId: user.mongoId,
          normalizedEmail: user.normalizedEmail,
          planDigest: plan.planDigest,
          attestedBy: 'operador-test',
          attestedAt: new Date().toISOString(),
        } satisfies EmailVerificationAttestation,
      ],
    ]);
    const result = await authorizeAndExport(planPath, approvalPath, [user], {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.result.exportedCount).toBe(1);
      expect(result.result.csvPath).not.toBeNull();
    }
  });

  it('retorna ok=false si el usuario aprobado está ausente en validatedUsers', async () => {
    const user = makeReadyUser(ID_1, 'a@example.com');
    const plan = buildFullPlan([user]);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([ID_1]), 'operador-test');

    // validatedUsers vacío — loadAndVerifyPlan falla (MongoDB cambió)
    const result = await authorizeAndExport(planPath, approvalPath, [], {
      outputDir,
      projectRoot: fakeRoot,
    });
    expect(result.ok).toBe(false);
  });
});

// ─── createApproval / loadAndVerifyApproval ─────────────────────────────────────

describe('createApproval', () => {
  it('escribe el archivo con los campos correctos', async () => {
    const path = join(testDir, 'approval.json');
    const result = createApproval(path, 'digest-abc', new Set([ID_1, ID_2]), 'ops-team');
    expect(result.ok).toBe(true);
    const content = JSON.parse(await readFile(path, 'utf-8')) as Record<string, unknown>;
    expect(content['planDigest']).toBe('digest-abc');
    expect(content['approvedBy']).toBe('ops-team');
    expect(Array.isArray(content['approvedMongoIds'])).toBe(true);
    expect(typeof content['approvedAt']).toBe('string');
  });

  it('retorna ok=false si approvedBy está vacío', () => {
    const path = join(testDir, 'approval2.json');
    const result = createApproval(path, 'digest', new Set([ID_1]), '  ');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('approvedBy');
  });

  it('retorna ok=false si approvedMongoIds está vacío', () => {
    const path = join(testDir, 'approval3.json');
    const result = createApproval(path, 'digest', new Set(), 'ops');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('approvedMongoIds');
  });

  it('retorna ok=false si el archivo ya existe', () => {
    const path = join(testDir, 'approval4.json');
    createApproval(path, 'digest', new Set([ID_1]), 'ops');
    const result = createApproval(path, 'digest', new Set([ID_1]), 'ops');
    expect(result.ok).toBe(false);
  });
});

describe('loadAndVerifyApproval', () => {
  it('retorna ok=false si el archivo no existe', () => {
    const result = loadAndVerifyApproval(join(testDir, 'nope.json'), 'digest');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('aprobación');
  });

  it('retorna ok=false si el planDigest no coincide', () => {
    const path = join(testDir, 'approval.json');
    createApproval(path, 'digest-real', new Set([ID_1]), 'ops');
    const result = loadAndVerifyApproval(path, 'digest-diferente');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('planDigest');
  });

  it('retorna ok=true cuando todo es válido', () => {
    const path = join(testDir, 'approval.json');
    createApproval(path, 'digest-ok', new Set([ID_1]), 'ops');
    const result = loadAndVerifyApproval(path, 'digest-ok');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.approval.approvedBy).toBe('ops');
      expect(result.approval.approvedMongoIds).toContain(ID_1);
    }
  });
});
