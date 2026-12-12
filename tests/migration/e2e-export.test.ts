/**
 * QA-E2E-01 — Prueba integral sintética de exportación AUTH-MIG-03
 *
 * Ejecuta el flujo completo con dos usuarios sintéticos:
 *   1. Validación AUTH-MIG-02 (validateUsers)
 *   2. Plan completo (buildFullPlan)
 *   3. Aprobación operativa (createApproval)
 *   4. Exportación coordinada (authorizeAndExport)
 *   5. Validación CSV independiente (validateCsv)
 *   6. Verificación de integridad SHA-256 y manifest
 *
 * Casos negativos: plan alterado, aprobación incorrecta, usuario inexistente,
 * cambio de elegibilidad, cambio de email, email duplicado en lote, lote > 5,
 * CSV inválido, fallo de publicación.
 *
 * Sin conexión real a MongoDB ni a AWS.
 * Sin hashes de clientes reales.
 * Directorios temporales aislados por prueba, limpiados en afterEach.
 */
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateUsers } from '../../scripts/migration/cognito/validate-users.js';
import { buildFullPlan } from '../../scripts/migration/cognito/migration-plan.js';
import {
  createApproval,
  authorizeAndExport,
} from '../../scripts/migration/cognito/export-authorization.js';
import { validateCsv } from '../../scripts/migration/cognito/csv-validator.js';
import { CSV_HEADER } from '../../scripts/migration/cognito/export-cognito-csv.js';
import type {
  EmailVerificationAttestation,
  MongoUser,
} from '../../scripts/migration/cognito/models.js';

// ─── Fixtures sintéticos ──────────────────────────────────────────────────────
//
// Hashes bcrypt sintéticos — no corresponden a ningún usuario real.
// Costo 10 y 12 verificados como compatibles con Cognito.

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const HASH_COST_12 = '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewdBPj/RK.s5uO9G';

const MONGO_ID_1 = '507f1f77bcf86cd799439011';
const MONGO_ID_2 = '507f1f77bcf86cd799439012';
const MONGO_ID_3 = '507f1f77bcf86cd799439013';

const MONGO_USER_1: MongoUser = {
  _id: MONGO_ID_1,
  email: 'alice@example.com',
  password: HASH_COST_10,
  active: true,
};

const MONGO_USER_2: MongoUser = {
  _id: MONGO_ID_2,
  email: 'Bob@Example.com', // mayúsculas — debe normalizarse
  password: HASH_COST_12,
  active: true,
};

// ─── Setup / teardown ─────────────────────────────────────────────────────────

let testDir: string;
let outputDir: string;
let fakeRoot: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-e2e-'));
  outputDir = join(testDir, 'output');
  fakeRoot = join(testDir, 'fake-repo');
  await mkdir(outputDir);
  await mkdir(fakeRoot);
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function readdirSafe(dir: string): Promise<string[]> {
  const { readdir } = await import('node:fs/promises');
  return readdir(dir).catch(() => []);
}

function makeVerifications(
  mongoIds: string[],
  normalizedEmails: string[],
  planDigest: string,
): ReadonlyMap<string, EmailVerificationAttestation> {
  return new Map(
    mongoIds.map((id, i) => [
      id,
      {
        mongoId: id,
        normalizedEmail: normalizedEmails[i] ?? '',
        planDigest,
        attestedBy: 'qa-e2e-operador',
        attestedAt: '2024-01-15T10:00:00.000Z',
      },
    ]),
  );
}

// ─── FLUJO POSITIVO COMPLETO ──────────────────────────────────────────────────

describe('QA-E2E-01 — flujo completo con dos usuarios sintéticos', () => {
  it('ejecuta el flujo completo y produce exactamente dos filas en el CSV', async () => {
    // Paso 1: validación AUTH-MIG-02
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    expect(summary.total).toBe(2);
    expect(summary.ready).toBe(2);
    expect(summary.invalidEmail).toBe(0);
    expect(summary.unsupportedHash).toBe(0);
    expect(summary.incompleteRecord).toBe(0);
    expect(summary.requiresReview).toBe(0);
    expect(summary.duplicateEmailGroups).toBe(0);

    const validated = summary.validated;

    // Paso 2: plan completo
    const plan = buildFullPlan(validated);
    expect(plan.totalUsers).toBe(2);
    expect(plan.eligible).toBe(2);
    expect(plan.ineligible).toBe(0);
    expect(plan.duplicateEmail).toBe(0);
    expect(plan.entries).toHaveLength(2);
    expect(plan.entries.every((e) => e.eligibility === 'ELIGIBLE')).toBe(true);

    // Paso 3: guardar plan en directorio temporal privado
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });
    const planStat = await stat(planPath);
    expect(planStat.mode & 0o777).toBe(0o600);

    // Paso 4: crear aprobación para exactamente los dos usuarios
    const approvalPath = join(testDir, 'approval.json');
    const approvalResult = createApproval(
      approvalPath,
      plan.planDigest,
      new Set([MONGO_ID_1, MONGO_ID_2]),
      'qa-e2e-operador',
    );
    expect(approvalResult.ok).toBe(true);
    const approvalStat = await stat(approvalPath);
    expect(approvalStat.mode & 0o777).toBe(0o600);

    // Paso 5: exportación coordinada (authorizeAndExport)
    const emailVerifications = makeVerifications(
      [MONGO_ID_1, MONGO_ID_2],
      ['alice@example.com', 'bob@example.com'],
      plan.planDigest,
    );
    const exportResult = await authorizeAndExport(planPath, approvalPath, validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications,
    });
    expect(exportResult.ok).toBe(true);
    if (!exportResult.ok) throw new Error(exportResult.reason);

    const result = exportResult.result;

    // ── Verificación: exactamente dos usuarios exportados ─────────────────
    expect(result.exportedCount).toBe(2);
    expect(result.skippedCount).toBe(0);
    expect(result.csvPath).not.toBeNull();
    expect(result.csvSha256).not.toBeNull();

    // ── Verificación: publicación atómica — batchDir ──────────────────────
    const batchDir = dirname(result.csvPath ?? '');
    expect(basename(batchDir)).toMatch(/^batch-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f-]{36}$/);
    // Todos los artefactos bajo el mismo batchDir
    expect(result.reportPath.startsWith(batchDir)).toBe(true);
    expect(result.manifestPath.startsWith(batchDir)).toBe(true);
    expect(result.exceptionsPath.startsWith(batchDir)).toBe(true);
    expect(result.exportManifestPath?.startsWith(batchDir)).toBe(true);
    // Sin staging dirs residuales
    const outputEntries = await readdirSafe(outputDir);
    expect(outputEntries.some((f) => f.startsWith('.staging-'))).toBe(false);

    // ── Verificación: permisos 0o700 en batchDir ──────────────────────────
    const batchStat = await stat(batchDir);
    expect(batchStat.mode & 0o777).toBe(0o700);

    // ── Verificación: permisos 0o600 en archivos sensibles ────────────────
    const csvStat = await stat(result.csvPath ?? '');
    expect(csvStat.mode & 0o777).toBe(0o600);
    const manifestStat = await stat(result.exportManifestPath ?? '');
    expect(manifestStat.mode & 0o777).toBe(0o600);

    // ── Verificación: cabecera oficial de 22 columnas ─────────────────────
    const csvContent = await readFile(result.csvPath ?? '', 'utf-8');
    const lines = csvContent.split('\n');
    expect(lines[0]).toBe(CSV_HEADER);
    expect(CSV_HEADER.split(',').length).toBe(22);

    // ── Verificación: exactamente dos filas de datos ──────────────────────
    const dataLines = lines.slice(1).filter(Boolean);
    expect(dataLines).toHaveLength(2);

    // ── Verificación: usernames deterministas correctos ───────────────────
    expect(csvContent).toContain(`fz-${MONGO_ID_1}`);
    expect(csvContent).toContain(`fz-${MONGO_ID_2}`);

    // ── Verificación: emails correctos (normalizados) ─────────────────────
    expect(csvContent).toContain('alice@example.com');
    expect(csvContent).toContain('bob@example.com'); // normalizado a minúsculas
    expect(csvContent).not.toContain('Bob@Example.com'); // sin normalizar

    // ── Verificación: hashes bcrypt conservados byte a byte ───────────────
    // Verificamos presencia sin imprimir los valores en el output del test
    expect(csvContent).toContain(HASH_COST_10);
    expect(csvContent).toContain(HASH_COST_12);

    // ── Verificación: sin usuarios adicionales ni duplicados ──────────────
    const usernameMatches = csvContent.match(/fz-[0-9a-f]{24}/g) ?? [];
    expect(usernameMatches).toHaveLength(2);
    expect(new Set(usernameMatches).size).toBe(2);

    // ── Verificación: SHA-256 correcto ────────────────────────────────────
    const recomputedSha256 = createHash('sha256').update(csvContent, 'utf-8').digest('hex');
    expect(result.csvSha256).toBe(recomputedSha256);

    // ── Verificación: export-manifest consistente con el CSV ──────────────
    const exportManifest = JSON.parse(
      await readFile(result.exportManifestPath ?? '', 'utf-8'),
    ) as Record<string, unknown>;
    expect(exportManifest['csvSha256']).toBe(result.csvSha256);
    expect(exportManifest['planId']).toBe(plan.planId);
    expect(exportManifest['planDigest']).toBe(plan.planDigest);
    expect(exportManifest['exportedCount']).toBe(2);
    expect(Array.isArray(exportManifest['approvedMongoIds'])).toBe(true);
    expect((exportManifest['approvedMongoIds'] as string[]).sort()).toEqual(
      [MONGO_ID_1, MONGO_ID_2].sort(),
    );

    // ── Verificación: manifest de migración consistente ───────────────────
    const migManifest = JSON.parse(await readFile(result.manifestPath, 'utf-8')) as Array<{
      mongoId: string;
      validationStatus: string;
      exportedAt: string | null;
    }>;
    expect(migManifest).toHaveLength(2);
    expect(migManifest.every((e) => e.validationStatus === 'READY')).toBe(true);
    expect(migManifest.every((e) => e.exportedAt !== null)).toBe(true);

    // ── Verificación: validación CSV independiente ────────────────────────
    const csvValidation = validateCsv(result.csvPath ?? '', validated, emailVerifications);
    expect(csvValidation.ok).toBe(true);
    expect(csvValidation.errors).toHaveLength(0);
    expect(csvValidation.rowCount).toBe(2);
    expect(csvValidation.uniqueUsernames).toBe(2);
    expect(csvValidation.csvSha256).toBe(result.csvSha256);

    // ── Verificación: ningún hash en reportes generales ───────────────────
    const reportContent = await readFile(result.reportPath, 'utf-8');
    expect(reportContent).not.toContain('$2a$');
    const manifestContent = await readFile(result.manifestPath, 'utf-8');
    expect(manifestContent).not.toContain('$2a$');
    const exportManifestContent = await readFile(result.exportManifestPath ?? '', 'utf-8');
    expect(exportManifestContent).not.toContain('$2a$');
  });
});

// ─── CASOS NEGATIVOS ─────────────────────────────────────────────────────────

describe('QA-E2E-01 — caso negativo: plan alterado', () => {
  it('aborta y no produce lote cuando el planDigest fue manipulado', async () => {
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    // Alterar el digest en el archivo del plan
    const tampered = { ...plan, planDigest: 'f'.repeat(64) };
    const planPath = join(testDir, 'plan-tampered.json');
    await writeFile(planPath, JSON.stringify(tampered), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, tampered.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('no coincide');
    // Sin lote publicado
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: aprobación no corresponde al plan', () => {
  it('aborta cuando la aprobación tiene un planDigest diferente al del plan', async () => {
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    // Aprobación con digest incorrecto
    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, 'a'.repeat(64), new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('planDigest');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: aprobación contiene usuario inexistente', () => {
  it('aborta cuando un mongoId aprobado no existe en el plan', async () => {
    const summary = validateUsers([MONGO_USER_1]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    // Aprobación incluye MONGO_ID_3 que no está en el plan
    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_3]), 'ops');

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain(MONGO_ID_3);
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: usuario cambia de elegibilidad', () => {
  it('aborta cuando un usuario READY pasa a REQUIRES_REVIEW entre plan y exportación', async () => {
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    // Simular que MONGO_USER_2 ahora está inactivo (REQUIRES_REVIEW)
    const changedUser2: MongoUser = { ...MONGO_USER_2, active: false };
    const changedSummary = validateUsers([MONGO_USER_1, changedUser2]);

    const result = await authorizeAndExport(planPath, approvalPath, changedSummary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('difiere del plan aprobado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: email cambia entre planificación y exportación', () => {
  it('aborta cuando el email de un usuario cambia después de generar el plan', async () => {
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    // Simular cambio de email en MONGO_USER_1
    const changedUser1: MongoUser = { ...MONGO_USER_1, email: 'alice-new@example.com' };
    const changedSummary = validateUsers([changedUser1, MONGO_USER_2]);

    const result = await authorizeAndExport(planPath, approvalPath, changedSummary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('difiere del plan aprobado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: usuario aprobado con email duplicado', () => {
  it('aborta cuando un usuario aprobado pertenece a un grupo con email duplicado', async () => {
    // Dos usuarios con el mismo email — ambos quedan DUPLICATE_EMAIL en el plan
    const dupUser1: MongoUser = { ...MONGO_USER_1, email: 'dup@example.com' };
    const dupUser2: MongoUser = { ...MONGO_USER_2, email: 'dup@example.com' };
    const summary = validateUsers([dupUser1, dupUser2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('duplicado');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: lote supera cinco usuarios', () => {
  it('aborta cuando el lote aprobado contiene más de cinco usuarios', async () => {
    // Crear 6 usuarios sintéticos válidos
    const ids = Array.from({ length: 6 }, (_, i) => `507f1f77bcf86cd79943901${i}`);
    const mongoUsers: MongoUser[] = ids.map((id, i) => ({
      _id: id,
      email: `user${i}@example.com`,
      password: HASH_COST_10,
      active: true,
    }));
    const summary = validateUsers(mongoUsers);
    expect(summary.ready).toBe(6);

    const plan = buildFullPlan(summary.validated);
    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set(ids), 'ops');

    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('límite de 5');
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: CSV falla la validación', () => {
  it('el exportador invoca validateCsv y propaga su rechazo sin publicar lote', async () => {
    // Usuarios completamente válidos — el flujo llega hasta validateCsv dentro
    // del exportador. Inyectamos _validateCsvFn para que retorne ok=false en
    // la primera llamada (la interna del exportador), demostrando que:
    //   a) el exportador invoca validateCsv (validateCsvInvoked=true),
    //   b) propaga el rechazo como error,
    //   c) el catch elimina el staging dir,
    //   d) no se publica ningún lote.
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    const approvalPath = join(testDir, 'approval.json');
    createApproval(approvalPath, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');

    // _validateCsvFn inyectada: retorna fallo controlado sin leer el archivo
    let validateCsvInvoked = false;
    const failingValidateCsv: typeof validateCsv = () => {
      validateCsvInvoked = true;
      return {
        ok: false,
        errors: ['[test] fallo controlado de validateCsv para QA-E2E-01'],
        rowCount: 0,
        uniqueUsernames: 0,
        csvSha256: '',
      };
    };

    const validateTestVerifications = makeVerifications(
      [MONGO_ID_1, MONGO_ID_2],
      ['alice@example.com', 'bob@example.com'],
      plan.planDigest,
    );
    const result = await authorizeAndExport(planPath, approvalPath, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: validateTestVerifications,
      _validateCsvFn: failingValidateCsv,
    });

    // validateCsv fue invocada — el flujo llegó a la etapa de validación CSV
    expect(validateCsvInvoked).toBe(true);

    // El flujo debe abortar por el rechazo de validateCsv
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain('validación independiente');

    // Sin lote publicado ni staging residual
    const entries = await readdirSafe(outputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
  });
});

describe('QA-E2E-01 — caso negativo: fallo de publicación final', () => {
  it('el catch elimina el staging y no deja batchDir parcial cuando rename() falla', async () => {
    // Usuarios completamente válidos — el flujo completa generación y validación
    // CSV, y llega al rename() final. Inyectamos _renameFn para forzar un fallo
    // ENOENT controlado en esa llamada específica, demostrando que:
    //   a) el flujo alcanzó efectivamente la etapa de publicación (rename fue invocado),
    //   b) el catch elimina el staging dir,
    //   c) no queda ningún batchDir parcial,
    //   d) los lotes publicados previamente no se modifican.
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const plan = buildFullPlan(summary.validated);

    const planPath = join(testDir, 'plan.json');
    await writeFile(planPath, JSON.stringify(plan), { encoding: 'utf-8', mode: 0o600 });

    // Publicar un lote previo exitoso para verificar que no se toca ante el fallo
    const approvalPath1 = join(testDir, 'approval1.json');
    createApproval(approvalPath1, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');
    const priorVerifications = makeVerifications(
      [MONGO_ID_1, MONGO_ID_2],
      ['alice@example.com', 'bob@example.com'],
      plan.planDigest,
    );
    const priorResult = await authorizeAndExport(planPath, approvalPath1, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: priorVerifications,
    });
    expect(priorResult.ok).toBe(true);
    const priorBatchDir = priorResult.ok ? dirname(priorResult.result.csvPath ?? '') : '';
    expect(priorBatchDir).not.toBe('');

    // Segunda exportación: _renameFn inyectada lanza en la primera invocación.
    // Esto demuestra que el flujo llegó al rename() y que el catch funciona.
    let renameInvoked = false;
    const failingRename = (): Promise<void> => {
      renameInvoked = true;
      return Promise.reject(
        Object.assign(new Error('rename simulado: ENOENT'), { code: 'ENOENT' }),
      );
    };

    const approvalPath2 = join(testDir, 'approval2.json');
    createApproval(approvalPath2, plan.planDigest, new Set([MONGO_ID_1, MONGO_ID_2]), 'ops');
    const result = await authorizeAndExport(planPath, approvalPath2, summary.validated, {
      outputDir,
      projectRoot: fakeRoot,
      emailVerifications: priorVerifications,
      _renameFn: failingRename,
    });

    // rename fue invocado — el flujo llegó a la etapa de publicación
    expect(renameInvoked).toBe(true);

    // El flujo debe abortar por el fallo en rename
    expect(result.ok).toBe(false);

    const entries = await readdirSafe(outputDir);

    // Sin staging residual de esta ejecución
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);

    // Sin batchDir nuevo (el rename falló antes de publicar)
    // El único batch existente debe ser el lote previo exitoso
    const batchDirs = entries.filter((f) => f.startsWith('batch-'));
    expect(batchDirs).toHaveLength(1);
    expect(batchDirs[0]).toBe(basename(priorBatchDir));
  });
});

// ─── Verificación adicional: bcryptCost por usuario ──────────────────────────

describe('QA-E2E-01 — integridad: bcryptCost por usuario', () => {
  it('detecta correctamente costo 10 y costo 12 en los dos usuarios sintéticos', () => {
    const summary = validateUsers([MONGO_USER_1, MONGO_USER_2]);
    const user1 = summary.validated.find((u) => u.mongoId === MONGO_ID_1);
    const user2 = summary.validated.find((u) => u.mongoId === MONGO_ID_2);
    expect(user1?.bcryptCost).toBe(10);
    expect(user2?.bcryptCost).toBe(12);
    expect(summary.validated.filter((u) => u.bcryptCost === 10)).toHaveLength(1);
    expect(summary.validated.filter((u) => u.bcryptCost === 12)).toHaveLength(1);
  });
});
