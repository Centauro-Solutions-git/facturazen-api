/**
 * run-migration-export.test.ts — Pruebas de coordinación del CLI de exportación.
 *
 * Ejercita la coordinación real de runExport() mediante dependencias externas
 * simuladas (plan y aprobación en disco, authorizeAndExport real).
 *
 * Verifica:
 *   - Plan válido de dos usuarios → prevalidación muestra dos aprobados.
 *   - Aprobación inválida → aborta antes de confirmar y antes de MongoDB.
 *   - Plan alterado → aborta antes de confirmar.
 *   - Aprobación con cero usuarios → aborta.
 *   - Aprobación de más de cinco usuarios → aborta.
 *   - Diferencia entre aprobados y exportados → no se publica lote.
 *   - Cambio de aprobación entre confirmación y exportación → aborta.
 *   - Flujo exitoso → APPROVED = EXPORTED = 2.
 *   - Identidad exacta del lote confirmado (confirmedMongoIds).
 *
 * Sin MongoDB ni AWS reales.
 * Directorios temporales aislados por prueba, limpiados en afterEach.
 */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateUsers } from '../../scripts/migration/cognito/validate-users.js';
import { buildFullPlan } from '../../scripts/migration/cognito/migration-plan.js';
import {
  createApproval,
  loadPlanStructure,
  loadAndVerifyApproval,
  verifyBatchExact,
  authorizeAndExport,
} from '../../scripts/migration/cognito/export-authorization.js';
import type {
  EmailVerificationAttestation,
  MongoUser,
} from '../../scripts/migration/cognito/models.js';

// ─── Fixtures sintéticos ──────────────────────────────────────────────────────

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const HASH_COST_12 = '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.s5uO9G';

const ID1 = '507f1f77bcf86cd799439011';
const ID2 = '507f1f77bcf86cd799439012';
const ID3 = '507f1f77bcf86cd799439013';
const ID4 = '507f1f77bcf86cd799439014';

const USER1: MongoUser = {
  _id: ID1,
  email: 'alice@example.com',
  password: HASH_COST_10,
  active: true,
};
const USER2: MongoUser = {
  _id: ID2,
  email: 'bob@example.com',
  password: HASH_COST_12,
  active: true,
};
const USER3: MongoUser = {
  _id: ID3,
  email: 'carol@example.com',
  password: HASH_COST_10,
  active: true,
};
const USER4: MongoUser = {
  _id: ID4,
  email: 'dave@example.com',
  password: HASH_COST_12,
  active: true,
};

function makeVerifications(
  users: { mongoId: string; normalizedEmail: string }[],
  planDigest: string,
): ReadonlyMap<string, EmailVerificationAttestation> {
  return new Map(
    users.map((u) => [
      u.mongoId,
      {
        mongoId: u.mongoId,
        normalizedEmail: u.normalizedEmail,
        planDigest,
        attestedBy: 'test-operador',
        attestedAt: '2024-01-15T10:00:00.000Z',
      },
    ]),
  );
}

// ─── Setup / teardown ─────────────────────────────────────────────────────────

let testDir: string;
let outputDir: string;
let fakeRoot: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-cli-coord-'));
  outputDir = join(testDir, 'output');
  fakeRoot = join(testDir, 'fake-repo');
  await mkdir(outputDir);
  await mkdir(fakeRoot);
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function writePlan(
  users: MongoUser[],
  name = 'plan.json',
): Promise<{ planPath: string; planDigest: string; planId: string }> {
  const summary = validateUsers(users);
  const plan = buildFullPlan(summary.validated);
  const planPath = join(testDir, name);
  await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });
  return { planPath, planDigest: plan.planDigest, planId: plan.planId };
}

function writeApproval(planDigest: string, ids: string[], name = 'approval.json'): string {
  const approvalPath = join(testDir, name);
  createApproval(approvalPath, planDigest, new Set(ids), 'test-operador');
  return approvalPath;
}

async function readdirSafe(dir: string): Promise<string[]> {
  const { readdir } = await import('node:fs/promises');
  return readdir(dir).catch(() => []);
}

// ─── Plan válido de dos usuarios → prevalidación muestra dos aprobados ────────

describe('CLI coordinación — plan válido de dos usuarios', () => {
  it('loadPlanStructure retorna ok=true y planId correcto', async () => {
    const { planPath, planId } = await writePlan([USER1, USER2]);
    const result = loadPlanStructure(planPath);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.planId).toBe(planId);
    expect(result.plan.entries).toHaveLength(2);
  });

  it('loadAndVerifyApproval retorna approvedMongoIds con dos IDs', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;
    const approvalResult = loadAndVerifyApproval(approvalPath, planResult.plan.planDigest);
    expect(approvalResult.ok).toBe(true);
    if (!approvalResult.ok) return;
    expect(approvalResult.approval.approvedMongoIds).toHaveLength(2);
  });

  it('verifyBatchExact retorna ok=true para los dos IDs ELIGIBLE', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;
    const approvalResult = loadAndVerifyApproval(approvalPath, planResult.plan.planDigest);
    expect(approvalResult.ok).toBe(true);
    if (!approvalResult.ok) return;
    const batchResult = verifyBatchExact(
      new Set(approvalResult.approval.approvedMongoIds),
      planResult.plan.entries,
    );
    expect(batchResult.ok).toBe(true);
  });
});

// ─── Aprobación inválida → aborta antes de confirmar y antes de MongoDB ───────

describe('CLI coordinación — aprobación inválida aborta en prevalidación', () => {
  it('loadAndVerifyApproval retorna ok=false cuando el planDigest no coincide', async () => {
    const { planPath } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval('a'.repeat(64), [ID1, ID2]);
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;
    const approvalResult = loadAndVerifyApproval(approvalPath, planResult.plan.planDigest);
    expect(approvalResult.ok).toBe(false);
    if (approvalResult.ok) return;
    expect(approvalResult.reason).toContain('planDigest');
  });

  it('loadAndVerifyApproval retorna ok=false cuando el archivo no existe', async () => {
    const { planPath } = await writePlan([USER1, USER2]);
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;
    const result = loadAndVerifyApproval(
      join(testDir, 'no-existe.json'),
      planResult.plan.planDigest,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('aprobación');
  });
});

// ─── Plan alterado → aborta antes de confirmar ────────────────────────────────

describe('CLI coordinación — plan alterado aborta en prevalidación', () => {
  it('loadPlanStructure retorna ok=false cuando el planDigest fue manipulado', async () => {
    const summary = validateUsers([USER1, USER2]);
    const plan = buildFullPlan(summary.validated);
    const tampered = { ...plan, planDigest: 'f'.repeat(64) };
    const planPath = join(testDir, 'plan-tampered.json');
    await writeFile(planPath, JSON.stringify(tampered), { encoding: 'utf-8', mode: 0o600 });

    const result = loadPlanStructure(planPath);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('no coincide');
  });

  it('loadPlanStructure retorna ok=false cuando el archivo no existe', () => {
    const result = loadPlanStructure(join(testDir, 'no-existe.json'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('plan');
  });
});

// ─── Aprobación con cero usuarios → aborta ───────────────────────────────────

describe('CLI coordinación — aprobación con cero usuarios aborta', () => {
  it('loadAndVerifyApproval retorna ok=false cuando approvedMongoIds está vacío', async () => {
    const { planDigest } = await writePlan([USER1, USER2]);
    // Escribir manualmente un archivo de aprobación con array vacío
    const approvalPath = join(testDir, 'approval-empty.json');
    await writeFile(
      approvalPath,
      JSON.stringify({
        planDigest,
        approvedMongoIds: [],
        approvedBy: 'ops',
        approvedAt: new Date().toISOString(),
      }),
      { encoding: 'utf-8', mode: 0o600 },
    );
    const result = loadAndVerifyApproval(approvalPath, planDigest);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('approvedMongoIds');
  });
});

// ─── Aprobación de más de cinco usuarios → aborta ────────────────────────────

describe('CLI coordinación — aprobación de más de cinco usuarios aborta', () => {
  it('authorizeAndExport retorna ok=false cuando el lote supera 5', async () => {
    const ids = Array.from({ length: 6 }, (_, i) => `507f1f77bcf86cd79943901${i}`);
    const users: MongoUser[] = ids.map((id, i) => ({
      _id: id,
      email: `user${i}@example.com`,
      password: HASH_COST_10,
      active: true,
    }));
    const { planPath, planDigest } = await writePlan(users);
    const approvalPath = writeApproval(planDigest, ids);
    const summary = validateUsers(users);

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('límite de 5');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

// ─── Diferencia entre aprobados y exportados → no se publica lote ─────────────

describe('CLI coordinación — diferencia APPROVED vs EXPORTED no publica lote', () => {
  it('authorizeAndExport retorna ok=false cuando un aprobado no está en validatedUsers', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);
    // Solo pasamos USER1 — USER2 está aprobado pero ausente en validatedUsers
    const partialSummary = validateUsers([USER1]);

    const result = await authorizeAndExport(planPath, approvalPath, partialSummary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });
    expect(result.ok).toBe(false);
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

// ─── Cambio de aprobación entre confirmación y exportación → aborta ───────────

describe('CLI coordinación — cambio de aprobación entre confirmación y exportación', () => {
  it('authorizeAndExport detecta que la aprobación cambió (digest diferente)', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    // Aprobación original con planDigest correcto
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    // Simular que la aprobación fue reemplazada por una con digest incorrecto
    // (el archivo en disco ahora tiene un digest diferente)
    await writeFile(
      approvalPath,
      JSON.stringify({
        planDigest: 'b'.repeat(64),
        approvedMongoIds: [ID1, ID2],
        approvedBy: 'ops',
        approvedAt: new Date().toISOString(),
      }),
      { encoding: 'utf-8', mode: 0o600, flag: 'w' },
    );

    const summary = validateUsers([USER1, USER2]);
    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('planDigest');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

// ─── Flujo exitoso → APPROVED = EXPORTED = 2 ─────────────────────────────────

describe('CLI coordinación — flujo exitoso APPROVED = EXPORTED = 2', () => {
  it('authorizeAndExport exporta exactamente los dos usuarios aprobados', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);
    const summary = validateUsers([USER1, USER2]);

    const verif1 = makeVerifications(
      summary.validated.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
      planDigest,
    );
    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: verif1,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // APPROVED (del conjunto aprobado verificado) = 2
    const approvedCount = new Set([ID1, ID2]).size;
    // EXPORTED (del resultado real) = 2
    expect(result.result.exportedCount).toBe(2);
    // APPROVED === EXPORTED
    expect(result.result.exportedCount).toBe(approvedCount);

    // Sin staging residual
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
    expect(entries.filter((f) => f.startsWith('batch-'))).toHaveLength(1);
  });

  it('prevalidación: approvedCount es 2 antes de conectar a MongoDB', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    // Simular la prevalidación del CLI sin conectar a MongoDB
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;

    const approvalResult = loadAndVerifyApproval(approvalPath, planResult.plan.planDigest);
    expect(approvalResult.ok).toBe(true);
    if (!approvalResult.ok) return;

    const approvedSet = new Set(approvalResult.approval.approvedMongoIds);
    const batchResult = verifyBatchExact(approvedSet, planResult.plan.entries);
    expect(batchResult.ok).toBe(true);

    // approvedCount real = 2, nunca 0
    expect(approvedSet.size).toBe(2);
  });
});

// ─── Identidad exacta del lote confirmado (confirmedMongoIds) ─────────────────
//
// Cubre el defecto: authorizeAndExport() re-lee la aprobación desde disco.
// Si el archivo es reemplazado entre CONFIRMAR y la exportación, el conjunto
// puede diferir del confirmado aunque planDigest y cantidad sean iguales.
// confirmedMongoIds vincula el conjunto prevalidado a la ejecución real.

describe('identidad del lote confirmado — confirmar A y B; exportar A y B: éxito', () => {
  it('authorizeAndExport con confirmedMongoIds={A,B} y aprobación {A,B} exporta ok', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);
    const summary = validateUsers([USER1, USER2]);

    const verifAB = makeVerifications(
      summary.validated.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
      planDigest,
    );
    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot, emailVerifications: verifAB },
      new Set([ID1, ID2]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.result.exportedCount).toBe(2);
  });
});

describe('identidad del lote confirmado — confirmar A y B; sustituir por C y D: rechazo', () => {
  it('rechaza cuando el archivo de aprobación fue reemplazado por {C,D} con mismo planDigest', async () => {
    // Plan con los cuatro usuarios para que C y D sean ELIGIBLE
    const { planPath, planDigest } = await writePlan([USER1, USER2, USER3, USER4]);
    // Aprobación original: {A, B}
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    // Reemplazar el archivo de aprobación con {C, D} — mismo planDigest
    await writeFile(
      approvalPath,
      JSON.stringify({
        planDigest,
        approvedMongoIds: [ID3, ID4],
        approvedBy: 'atacante',
        approvedAt: new Date().toISOString(),
      }),
      { encoding: 'utf-8', mode: 0o600, flag: 'w' },
    );

    const summary = validateUsers([USER1, USER2, USER3, USER4]);
    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot },
      new Set([ID1, ID2]), // conjunto confirmado original
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('difiere del confirmado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('identidad del lote confirmado — confirmar A y B; sustituir por A y C: rechazo', () => {
  it('rechaza cuando el archivo de aprobación fue reemplazado por {A,C}', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2, USER3]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    await writeFile(
      approvalPath,
      JSON.stringify({
        planDigest,
        approvedMongoIds: [ID1, ID3],
        approvedBy: 'atacante',
        approvedAt: new Date().toISOString(),
      }),
      { encoding: 'utf-8', mode: 0o600, flag: 'w' },
    );

    const summary = validateUsers([USER1, USER2, USER3]);
    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot },
      new Set([ID1, ID2]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('difiere del confirmado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('identidad del lote confirmado — cambiar orden de A y B: éxito', () => {
  it('acepta cuando confirmedMongoIds tiene los mismos IDs en orden diferente', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    // Aprobación escrita con [ID2, ID1] (orden invertido)
    const approvalPath = writeApproval(planDigest, [ID2, ID1]);
    const summary = validateUsers([USER1, USER2]);

    // confirmedMongoIds con orden diferente — el conjunto es el mismo
    const verifOrder = makeVerifications(
      summary.validated.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
      planDigest,
    );
    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot, emailVerifications: verifOrder },
      new Set([ID1, ID2]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.result.exportedCount).toBe(2);
  });
});

describe('identidad del lote confirmado — modificar planDigest: rechazo', () => {
  it('rechaza cuando el archivo de aprobación tiene planDigest diferente al del plan', async () => {
    const { planPath } = await writePlan([USER1, USER2]);
    // Aprobación con planDigest incorrecto
    const approvalPath = writeApproval('c'.repeat(64), [ID1, ID2]);
    const summary = validateUsers([USER1, USER2]);

    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot },
      new Set([ID1, ID2]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('planDigest');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('identidad del lote confirmado — aprobación con distinta cantidad: rechazo', () => {
  it('rechaza cuando el archivo de aprobación tiene más IDs que los confirmados', async () => {
    const { planPath, planDigest } = await writePlan([USER1, USER2, USER3]);
    // Aprobación original: {A, B}
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    // Reemplazar con {A, B, C} — mismo planDigest, cantidad diferente
    await writeFile(
      approvalPath,
      JSON.stringify({
        planDigest,
        approvedMongoIds: [ID1, ID2, ID3],
        approvedBy: 'atacante',
        approvedAt: new Date().toISOString(),
      }),
      { encoding: 'utf-8', mode: 0o600, flag: 'w' },
    );

    const summary = validateUsers([USER1, USER2, USER3]);
    const result = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot },
      new Set([ID1, ID2]),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('difiere del confirmado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('identidad del lote confirmado — flujo completo de coordinación', () => {
  it('prevalidación + confirmación simulada + exportación produce APPROVED === EXPORTED', async () => {
    // Simula la secuencia real del CLI:
    //   1. loadPlanStructure (prevalidación, sin MongoDB)
    //   2. loadAndVerifyApproval (prevalidación)
    //   3. verifyBatchExact (prevalidación)
    //   4. confirmedMongoIds = approvedSet (el operador confirma)
    //   5. authorizeAndExport con confirmedMongoIds (post-MongoDB)

    const { planPath, planDigest } = await writePlan([USER1, USER2]);
    const approvalPath = writeApproval(planDigest, [ID1, ID2]);

    // ── Prevalidación (sin MongoDB) ──────────────────────────────────────────
    const planResult = loadPlanStructure(planPath);
    expect(planResult.ok).toBe(true);
    if (!planResult.ok) return;

    const approvalResult = loadAndVerifyApproval(approvalPath, planResult.plan.planDigest);
    expect(approvalResult.ok).toBe(true);
    if (!approvalResult.ok) return;

    const approvedSet = new Set(approvalResult.approval.approvedMongoIds);
    const batchResult = verifyBatchExact(approvedSet, planResult.plan.entries);
    expect(batchResult.ok).toBe(true);
    expect(approvedSet.size).toBe(2); // approvedCount nunca es 0

    // ── Confirmación simulada (el operador escribe CONFIRMAR) ────────────────
    const confirmedMongoIds = new Set(approvedSet);

    // ── Exportación con confirmedMongoIds vinculado ──────────────────────────
    const summary = validateUsers([USER1, USER2]);
    const verifFull = makeVerifications(
      summary.validated.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
      planDigest,
    );
    const exportResult = await authorizeAndExport(
      planPath,
      approvalPath,
      summary.validated,
      { outputDir, projectRoot: fakeRoot, emailVerifications: verifFull },
      confirmedMongoIds,
    );

    expect(exportResult.ok).toBe(true);
    if (!exportResult.ok) return;

    // APPROVED (confirmedMongoIds.size) === EXPORTED (exportedCount)
    expect(exportResult.result.exportedCount).toBe(confirmedMongoIds.size);
    expect(exportResult.result.exportedCount).toBe(2);

    // Sin staging residual
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
    expect(entries.filter((f) => f.startsWith('batch-'))).toHaveLength(1);
  });
});
