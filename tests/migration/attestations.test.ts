/**
 * attestations.test.ts — Pruebas de loadAndVerifyAttestations (AUTH-MIG-06B).
 *
 * Cubre:
 *   - Carga válida de un archivo de atestaciones.
 *   - Rechazo por planDigest incorrecto.
 *   - Rechazo por campos obligatorios ausentes (issuedBy, issuedAt, attestedBy, attestedAt).
 *   - Rechazo por mongoId no ELIGIBLE en el plan.
 *   - Rechazo por normalizedEmail que no coincide con el plan.
 *   - Rechazo por mongoId duplicado en el archivo.
 *   - Rechazo cuando falta atestación para un usuario aprobado.
 *   - Integración: atestaciones válidas fluyen a authorizeAndExport.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateUsers } from '../../scripts/migration/cognito/validate-users.js';
import { buildFullPlan } from '../../scripts/migration/cognito/migration-plan.js';
import {
  loadAndVerifyAttestations,
  createApproval,
  authorizeAndExport,
} from '../../scripts/migration/cognito/export-authorization.js';
import type {
  AttestationFile,
  EmailVerificationAttestation,
  FullPlanEntry,
  MongoUser,
} from '../../scripts/migration/cognito/models.js';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const ID1 = '507f1f77bcf86cd799439011';
const ID2 = '507f1f77bcf86cd799439012';

const USER1: MongoUser = { _id: ID1, email: 'alice@example.com', password: HASH, active: true };
const USER2: MongoUser = { _id: ID2, email: 'bob@example.com', password: HASH, active: true };

function makePlanEntries(users: MongoUser[]): {
  entries: readonly FullPlanEntry[];
  planDigest: string;
} {
  const summary = validateUsers(users);
  const plan = buildFullPlan(summary.validated);
  return { entries: plan.entries, planDigest: plan.planDigest };
}

function makeAttestationFile(
  planDigest: string,
  attestations: EmailVerificationAttestation[],
): AttestationFile {
  return {
    planDigest,
    attestations,
    issuedBy: 'test-operador',
    issuedAt: '2024-01-15T10:00:00.000Z',
  };
}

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

let testDir: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-attest-test-'));
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

async function writeAttestations(name: string, data: unknown): Promise<string> {
  const path = join(testDir, name);
  await writeFile(path, JSON.stringify(data), { encoding: 'utf-8', mode: 0o600 });
  return path;
}

// ─── Carga válida ─────────────────────────────────────────────────────────────

describe('loadAndVerifyAttestations — carga válida', () => {
  it('retorna ok=true y el mapa de verificaciones para un archivo válido', async () => {
    const { entries, planDigest } = makePlanEntries([USER1, USER2]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation(ID1, 'alice@example.com', planDigest),
      makeAttestation(ID2, 'bob@example.com', planDigest),
    ]);
    const path = await writeAttestations('valid.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.verifications.size).toBe(2);
    expect(result.verifications.has(ID1)).toBe(true);
    expect(result.verifications.has(ID2)).toBe(true);
  });

  it('acepta un subconjunto de usuarios ELIGIBLE (no requiere todos)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1, USER2]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation(ID1, 'alice@example.com', planDigest),
    ]);
    const path = await writeAttestations('subset.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.verifications.size).toBe(1);
  });

  it('acepta un array de atestaciones vacío', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = await writeAttestations('empty.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.verifications.size).toBe(0);
  });
});

// ─── Rechazo por planDigest incorrecto ────────────────────────────────────────

describe('loadAndVerifyAttestations — planDigest incorrecto', () => {
  it('retorna ok=false cuando el planDigest del archivo no coincide', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile('f'.repeat(64), [
      makeAttestation(ID1, 'alice@example.com', 'f'.repeat(64)),
    ]);
    const path = await writeAttestations('wrong-digest.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('planDigest');
  });

  it('retorna ok=false cuando el planDigest de una atestación individual no coincide', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation(ID1, 'alice@example.com', 'e'.repeat(64)), // planDigest incorrecto en la atestación
    ]);
    const path = await writeAttestations('att-wrong-digest.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('planDigest');
  });
});

// ─── Rechazo por campos obligatorios ausentes ─────────────────────────────────

describe('loadAndVerifyAttestations — campos obligatorios', () => {
  it('retorna ok=false cuando falta issuedBy', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const path = await writeAttestations('no-issuedby.json', {
      planDigest,
      attestations: [],
      issuedAt: '2024-01-15T10:00:00.000Z',
    });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('issuedBy');
  });

  it('retorna ok=false cuando falta issuedAt', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const path = await writeAttestations('no-issuedat.json', {
      planDigest,
      attestations: [],
      issuedBy: 'ops',
    });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('issuedAt');
  });

  it('retorna ok=false cuando una atestación no tiene attestedBy', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = {
      planDigest,
      issuedBy: 'ops',
      issuedAt: '2024-01-15T10:00:00.000Z',
      attestations: [
        {
          mongoId: ID1,
          normalizedEmail: 'alice@example.com',
          planDigest,
          attestedAt: '2024-01-15T10:00:00.000Z',
        },
      ],
    };
    const path = await writeAttestations('no-attestedby.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('attestedBy');
  });

  it('retorna ok=false cuando una atestación no tiene attestedAt', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = {
      planDigest,
      issuedBy: 'ops',
      issuedAt: '2024-01-15T10:00:00.000Z',
      attestations: [
        { mongoId: ID1, normalizedEmail: 'alice@example.com', planDigest, attestedBy: 'ops' },
      ],
    };
    const path = await writeAttestations('no-attestedat.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('attestedAt');
  });

  it('retorna ok=false cuando el archivo no existe', () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const result = loadAndVerifyAttestations(join(testDir, 'no-existe.json'), planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('atestaciones');
  });

  it('retorna ok=false cuando el archivo no es JSON válido', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const path = join(testDir, 'bad.json');
    await writeFile(path, 'no-es-json', { encoding: 'utf-8', mode: 0o600 });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('JSON');
  });
});

// ─── Rechazo por mongoId no ELIGIBLE ─────────────────────────────────────────

describe('loadAndVerifyAttestations — mongoId no ELIGIBLE', () => {
  it('retorna ok=false cuando el mongoId no existe en el plan', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation('000000000000000000000099', 'other@example.com', planDigest),
    ]);
    const path = await writeAttestations('unknown-id.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('ELIGIBLE');
  });
});

// ─── Rechazo por normalizedEmail incorrecto ───────────────────────────────────

describe('loadAndVerifyAttestations — normalizedEmail incorrecto', () => {
  it('retorna ok=false cuando el email de la atestación no coincide con el del plan', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation(ID1, 'wrong@example.com', planDigest),
    ]);
    const path = await writeAttestations('wrong-email.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('normalizedEmail');
  });
});

// ─── Rechazo por mongoId duplicado ────────────────────────────────────────────

describe('loadAndVerifyAttestations — mongoId duplicado', () => {
  it('retorna ok=false cuando el mismo mongoId aparece dos veces', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, [
      makeAttestation(ID1, 'alice@example.com', planDigest),
      makeAttestation(ID1, 'alice@example.com', planDigest),
    ]);
    const path = await writeAttestations('dup-id.json', file);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('duplicado');
  });
});

// ─── Integración: atestaciones válidas fluyen a authorizeAndExport ────────────

describe('loadAndVerifyAttestations — integración con authorizeAndExport', () => {
  it('exporta correctamente cuando las atestaciones son válidas para todos los aprobados', async () => {
    const summary = validateUsers([USER1, USER2]);
    const plan = buildFullPlan(summary.validated);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });
    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([ID1, ID2]), 'ops');

    const file = makeAttestationFile(plan.planDigest, [
      makeAttestation(ID1, 'alice@example.com', plan.planDigest),
      makeAttestation(ID2, 'bob@example.com', plan.planDigest),
    ]);
    const attestPath = await writeAttestations('attestations.json', file);

    const attestResult = loadAndVerifyAttestations(attestPath, plan.planDigest, plan.entries);
    expect(attestResult.ok).toBe(true);
    if (!attestResult.ok) return;

    const outputDir = join(testDir, 'output');
    const fakeRoot = join(testDir, 'fake-repo');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outputDir);
    await mkdir(fakeRoot);

    const exportResult = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: attestResult.verifications,
    });
    expect(exportResult.ok).toBe(true);
    if (!exportResult.ok) return;
    expect(exportResult.result.exportedCount).toBe(2);
  });

  it('authorizeAndExport falla cuando falta atestación para un usuario aprobado', async () => {
    const summary = validateUsers([USER1, USER2]);
    const plan = buildFullPlan(summary.validated);
    const planPath = join(testDir, 'plan2.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });
    const approvalPath = join(testDir, 'approval2.json');
    createApproval(approvalPath, plan.planDigest, new Set([ID1, ID2]), 'ops');

    // Solo atestación para ID1, falta ID2
    const file = makeAttestationFile(plan.planDigest, [
      makeAttestation(ID1, 'alice@example.com', plan.planDigest),
    ]);
    const attestPath = await writeAttestations('partial-att.json', file);
    const attestResult = loadAndVerifyAttestations(attestPath, plan.planDigest, plan.entries);
    expect(attestResult.ok).toBe(true);
    if (!attestResult.ok) return;

    const outputDir = join(testDir, 'output2');
    const fakeRoot = join(testDir, 'fake-repo2');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(outputDir);
    await mkdir(fakeRoot);

    const exportResult = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: attestResult.verifications,
    });
    expect(exportResult.ok).toBe(false);
    if (exportResult.ok) return;
    expect(exportResult.reason).toContain('atestacion');
  });
});

// ─── FIX AUTH-MIG-06B hallazgo 3: permisos POSIX y symlinks ──────────────────

import { chmod, symlink } from 'node:fs/promises';

describe('loadAndVerifyAttestations — permisos POSIX', () => {
  it('rechaza archivo con permisos 0o644 (legible por grupo)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-644.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o644 });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
    expect(result.reason).toContain('0o600');
  });

  it('rechaza archivo con permisos 0o640 (legible por grupo)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-640.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o640 });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
  });

  it('rechaza archivo con permisos 0o604 (legible por otros)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-604.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o604 });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
  });

  it('rechaza archivo con permisos 0o620 (escritura por grupo)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-620.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o600 });
    await chmod(path, 0o620);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
  });

  it('rechaza archivo con permisos 0o610 (ejecucion por grupo)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-610.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o600 });
    await chmod(path, 0o610);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
  });

  it('rechaza archivo con permisos 0o601 (ejecucion por otros)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-601.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o600 });
    await chmod(path, 0o601);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('permisos');
  });

  it('acepta archivo con permisos exactos 0o600', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-600.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o600 });
    // Forzar 0o600 explícitamente por si umask interfiere
    await chmod(path, 0o600);
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(true);
  });

  it('acepta archivo con permisos 0o400 (solo lectura propietario)', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const path = join(testDir, 'perms-400.json');
    await writeFile(path, JSON.stringify(file), { encoding: 'utf-8', mode: 0o400 });
    const result = loadAndVerifyAttestations(path, planDigest, entries);
    expect(result.ok).toBe(true);
  });
});

describe('loadAndVerifyAttestations — rechazo de symlinks', () => {
  it('rechaza un enlace simbólico aunque apunte a un archivo válido con 0o600', async () => {
    const { entries, planDigest } = makePlanEntries([USER1]);
    const file = makeAttestationFile(planDigest, []);
    const realPath = join(testDir, 'real-attest.json');
    await writeFile(realPath, JSON.stringify(file), { encoding: 'utf-8', mode: 0o600 });
    await chmod(realPath, 0o600);
    const linkPath = join(testDir, 'link-attest.json');
    await symlink(realPath, linkPath);
    const result = loadAndVerifyAttestations(linkPath, planDigest, entries);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('simb');
  });
});
