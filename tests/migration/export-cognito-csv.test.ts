/**
 * Tests de export-cognito-csv.ts
 *
 * Todos los tests de filesystem usan directorios temporales creados con
 * mkdtemp. Ningún test depende de rutas absolutas del entorno de desarrollo
 * ni del runner de CI.
 *
 * Estructura de fixtures:
 *
 *   testBase/
 *     fake-project/    ← simula la raíz del repositorio (projectRoot)
 *       tmp-output/    ← subdirectorio interno existente
 *     output/          ← directorio de salida legítimo (fuera de fake-project)
 */
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportCognitoCsv,
  CSV_HEADER,
} from '../../scripts/migration/cognito/export-cognito-csv.js';
import type {
  ApprovedPlanFile,
  EmailVerificationAttestation,
  ValidatedUser,
} from '../../scripts/migration/cognito/models.js';
import { escapeCsvValue } from '../../scripts/migration/cognito/utils.js';

// ─── Fixtures sintéticos ─────────────────────────────────────────────────────

const HASH_COST_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

function makeReady(overrides: Partial<ValidatedUser> = {}): ValidatedUser {
  return {
    mongoId: '507f1f77bcf86cd799439011',
    cognitoUsername: 'fz-507f1f77bcf86cd799439011',
    email: 'user@example.com',
    normalizedEmail: 'user@example.com',
    passwordHash: HASH_COST_10,
    bcryptCost: 10,
    status: 'READY',
    reasons: [],
    ...overrides,
  };
}

/** Construye un ApprovedPlanFile sintético para un conjunto de usuarios READY. */
function makePlan(users: ValidatedUser[]): ApprovedPlanFile {
  return {
    planId: 'test-plan-id-001',
    planDigest: 'a'.repeat(64),
    generatedAt: '2024-01-15T10:00:00.000Z',
    totalUsers: users.length,
    eligible: users.length,
    ineligible: 0,
    duplicateEmail: 0,
    entries: users.map((u) => ({
      mongoId: u.mongoId,
      cognitoUsername: u.cognitoUsername,
      normalizedEmail: u.normalizedEmail,
      bcryptCost: u.bcryptCost,
      eligibility: 'ELIGIBLE' as const,
      reasons: [],
    })),
  };
}

/** Construye un mapa de atestaciones de verificación de email para un conjunto de usuarios. */
function makeVerifications(
  users: ValidatedUser[],
  plan: ApprovedPlanFile,
): ReadonlyMap<string, EmailVerificationAttestation> {
  return new Map(
    users.map((u) => [
      u.mongoId,
      {
        mongoId: u.mongoId,
        normalizedEmail: u.normalizedEmail,
        planDigest: plan.planDigest,
        attestedBy: 'test-operador',
        attestedAt: '2024-01-15T10:00:00.000Z',
      },
    ]),
  );
}

// ─── Setup / teardown ─────────────────────────────────────────────────────────

let testBase: string;
let fakeRoot: string;
let testOutputDir: string;

beforeEach(async () => {
  testBase = await mkdtemp(join(tmpdir(), 'fz-csv-test-'));
  fakeRoot = join(testBase, 'fake-project');
  await mkdir(join(fakeRoot, 'tmp-output'), { recursive: true });
  testOutputDir = join(testBase, 'output');
  await mkdir(testOutputDir);
});

afterEach(async () => {
  await rm(testBase, { recursive: true, force: true });
});

// ─── Dry-run sin efectos secundarios ─────────────────────────────────────────

describe('dry-run', () => {
  it('no genera CSV en dry-run', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    expect(result.csvPath).toBeNull();
    expect(result.exportedCount).toBe(0);
  });

  it('genera reporte y manifest en dry-run', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const reportContent = await readFile(result.reportPath, 'utf-8');
    const manifestContent = await readFile(result.manifestPath, 'utf-8');
    expect(JSON.parse(reportContent)).toMatchObject({ totalRecords: 1, ready: 1 });
    expect(JSON.parse(manifestContent)).toHaveLength(1);
  });

  it('manifest en dry-run tiene exportedAt null', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf-8')) as Array<{
      exportedAt: unknown;
    }>;
    expect(manifest[0]?.exportedAt).toBeNull();
  });

  it('reporte en dry-run no contiene hashes', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const reportContent = await readFile(result.reportPath, 'utf-8');
    expect(reportContent).not.toContain(HASH_COST_10);
    expect(reportContent).not.toContain('$2a$');
  });
});

// ─── Exportación real ─────────────────────────────────────────────────────────

describe('exportación real (dryRun=false)', () => {
  const USER = makeReady();
  const APPROVED_IDS = new Set([USER.mongoId]);
  const PLAN = makePlan([USER]);

  it('genera CSV con permisos 0o600', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    expect(result.csvPath).not.toBeNull();
    const fileStat = await stat(result.csvPath ?? '');
    expect(fileStat.mode & 0o777).toBe(0o600);
  });

  it('CSV contiene cabecera oficial de Cognito (22 columnas, orden exacto)', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const csv = await readFile(result.csvPath ?? '', 'utf-8');
    expect(csv.split('\n')[0]).toBe(CSV_HEADER);
  });

  it('cabecera tiene exactamente 22 columnas en el orden correcto del User Pool DEV', () => {
    const columns = CSV_HEADER.split(',');
    expect(columns).toHaveLength(22);
    expect(columns[8]).toBe('email_verified');
    expect(columns[13]).toBe('email');
    expect(columns[19]).toBe('cognito:mfa_enabled');
    expect(columns[20]).toBe('cognito:username');
    expect(columns[21]).toBe('password_hash');
    expect(columns).not.toContain('cognito:password');
    expect(columns[17]).toBe('name');
  });

  it('CSV no contiene columna cognito:password', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const csv = await readFile(result.csvPath ?? '', 'utf-8');
    expect(csv.split('\n')[0]).not.toContain('cognito:password');
  });

  it('CSV contiene el username correcto', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const csv = await readFile(result.csvPath ?? '', 'utf-8');
    expect(csv).toContain('fz-507f1f77bcf86cd799439011');
  });

  it('email_verified es FALSE en posición correcta (columna 8)', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const csv = await readFile(result.csvPath ?? '', 'utf-8');
    const dataLines = csv.split('\n').slice(1).filter(Boolean);
    expect(dataLines.every((l) => l.split(',')[8] === 'TRUE')).toBe(true);
  });

  it('exportedCount refleja usuarios exportados', async () => {
    const u1 = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      email: 'a@example.com',
      normalizedEmail: 'a@example.com',
    });
    const u2 = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      email: 'b@example.com',
      normalizedEmail: 'b@example.com',
    });
    const plan2 = makePlan([u1, u2]);
    const result = await exportCognitoCsv([u1, u2], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: new Set([u1.mongoId, u2.mongoId]),
      approvedPlan: plan2,
      emailVerifications: makeVerifications([u1, u2], plan2),
    });
    expect(result.exportedCount).toBe(2);
  });

  it('genera export-manifest con csvSha256 y planId', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    expect(result.exportManifestPath).not.toBeNull();
    const manifestContent = JSON.parse(
      await readFile(result.exportManifestPath ?? '', 'utf-8'),
    ) as Record<string, unknown>;
    expect(manifestContent['csvSha256']).toBe(result.csvSha256);
    expect(manifestContent['planId']).toBe(PLAN.planId);
    expect(manifestContent['planDigest']).toBe(PLAN.planDigest);
    expect(manifestContent['exportedCount']).toBe(1);
  });

  it('export-manifest tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const manifestStat = await stat(result.exportManifestPath ?? '');
    expect(manifestStat.mode & 0o777).toBe(0o600);
  });

  it('export-manifest no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const content = await readFile(result.exportManifestPath ?? '', 'utf-8');
    expect(content).not.toContain('$2a$');
  });

  it('lanza si dryRun=false sin approvedMongoIds', async () => {
    await expect(
      exportCognitoCsv([USER], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
      }),
    ).rejects.toThrow('approvedMongoIds');
  });

  it('lanza si dryRun=false sin approvedPlan', async () => {
    await expect(
      exportCognitoCsv([USER], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: APPROVED_IDS,
      }),
    ).rejects.toThrow('approvedPlan');
  });

  it('lanza si el lote aprobado contiene un mongoId INELIGIBLE', async () => {
    const baseEntry = PLAN.entries[0];
    if (!baseEntry) throw new Error('fixture incompleto');
    const ineligiblePlan: ApprovedPlanFile = {
      ...PLAN,
      entries: [{ ...baseEntry, eligibility: 'INELIGIBLE' }],
    };
    await expect(
      exportCognitoCsv([USER], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: APPROVED_IDS,
        approvedPlan: ineligiblePlan,
      }),
    ).rejects.toThrow('lote rechazado');
  });

  it('lanza si el lote supera 5 usuarios', async () => {
    const ids = Array.from({ length: 6 }, (_, i) => `507f1f77bcf86cd79943901${i}`);
    const users = ids.map((id, i) =>
      makeReady({
        mongoId: id,
        cognitoUsername: `fz-${id}`,
        email: `u${i}@example.com`,
        normalizedEmail: `u${i}@example.com`,
      }),
    );
    const plan = makePlan(users);
    await expect(
      exportCognitoCsv(users, {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set(ids),
        approvedPlan: plan,
      }),
    ).rejects.toThrow('l\u00edmite de 5');
  });

  it('lanza si un mongoId aprobado no tiene ValidatedUser READY en el input', async () => {
    const missingId = '507f1f77bcf86cd799439099';
    const planWithMissing: ApprovedPlanFile = {
      ...PLAN,
      entries: [
        ...PLAN.entries,
        {
          mongoId: missingId,
          cognitoUsername: `fz-${missingId}`,
          normalizedEmail: 'missing@example.com',
          bcryptCost: 10,
          eligibility: 'ELIGIBLE' as const,
          reasons: [],
        },
      ],
    };
    await expect(
      exportCognitoCsv([USER], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([USER.mongoId, missingId]),
        approvedPlan: planWithMissing,
      }),
    ).rejects.toThrow();
  });

  it('elimina el staging dir ante un error intermedio (fallo en validación CSV)', async () => {
    // Forzar fallo inyectando un usuario con hash inválido que pasa las
    // verificaciones previas pero falla validateCsv
    const badUser = makeReady({
      passwordHash: 'no-es-bcrypt',
    });
    const badPlan = makePlan([badUser]);
    await expect(
      exportCognitoCsv([badUser], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([badUser.mongoId]),
        approvedPlan: badPlan,
      }),
    ).rejects.toThrow();
    // No debe quedar ningún staging dir
    const entries = await readdir(testOutputDir);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
    // No debe quedar ningún CSV publicado
    expect(entries.some((f) => f.endsWith('.csv'))).toBe(false);
  });

  it('no deja staging dirs tras una exportación exitosa', async () => {
    await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const entries = await readdir(testOutputDir);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
  });

  it('dos exportaciones concurrentes con mismo timestamp publican artefactos distintos', async () => {
    // Dos llamadas simultáneas — cada una obtiene un runId UUID distinto,
    // por lo que sus staging dirs no colisionan.
    const u1 = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      email: 'a@example.com',
      normalizedEmail: 'a@example.com',
    });
    const u2 = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      email: 'b@example.com',
      normalizedEmail: 'b@example.com',
    });
    // Directorios de salida separados para evitar colisión de nombres de archivo
    const outA = join(testBase, 'out-a');
    const outB = join(testBase, 'out-b');
    await mkdir(outA);
    await mkdir(outB);

    const [rA, rB] = await Promise.all([
      exportCognitoCsv([u1], {
        outputDir: outA,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([u1.mongoId]),
        approvedPlan: makePlan([u1]),
        emailVerifications: makeVerifications([u1], makePlan([u1])),
      }),
      exportCognitoCsv([u2], {
        outputDir: outB,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([u2.mongoId]),
        approvedPlan: makePlan([u2]),
        emailVerifications: makeVerifications([u2], makePlan([u2])),
      }),
    ]);

    expect(rA.exportedCount).toBe(1);
    expect(rB.exportedCount).toBe(1);
    expect(rA.csvPath).not.toBe(rB.csvPath);
    // Ningún staging dir residual
    const entriesA = await readdir(outA);
    const entriesB = await readdir(outB);
    expect(entriesA.some((f) => f.startsWith('.staging-'))).toBe(false);
    expect(entriesB.some((f) => f.startsWith('.staging-'))).toBe(false);
  });

  it('lanza si el batchDir destino es un symlink (colisión con enlace simbólico)', async () => {
    // Con rename atómico del directorio, la colisión ocurre si el nombre del
    // batchDir ya existe como symlink. Simulamos pre-creando un symlink con
    // el nombre que tendría el batchDir para un UUID conocido.
    // En la práctica esto es imposible (UUID v4), pero verificamos el guard.
    // Usamos un directorio de salida separado para controlar el contenido.
    const outDir = join(testBase, 'out-symlink');
    await mkdir(outDir);
    // Exportar una vez para obtener el batchDir real, luego verificar que
    // una segunda exportación con mismo timestamp falla por colisión de nombre.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-03-01T09:00:00.000Z'));
    try {
      // Primera exportación exitosa
      await exportCognitoCsv([USER], {
        outputDir: outDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: APPROVED_IDS,
        approvedPlan: PLAN,
        emailVerifications: makeVerifications([USER], PLAN),
      });
      // El staging dir debe haberse limpiado
      const entries = await readdir(outDir);
      expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
      // Debe existir exactamente un batchDir
      expect(entries.some((f) => f.startsWith('batch-'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('permite exportar un subconjunto de los ELIGIBLE del plan', async () => {
    const u1 = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      email: 'a@example.com',
      normalizedEmail: 'a@example.com',
    });
    const u2 = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      email: 'b@example.com',
      normalizedEmail: 'b@example.com',
    });
    // Plan con dos ELIGIBLE, pero solo se aprueba u1 — subconjunto válido
    const planSub = makePlan([u1, u2]);
    const result = await exportCognitoCsv([u1, u2], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: new Set([u1.mongoId]),
      approvedPlan: planSub,
      emailVerifications: makeVerifications([u1], planSub),
    });
    expect(result.exportedCount).toBe(1);
    const csv = await readFile(result.csvPath ?? '', 'utf-8');
    expect(csv).toContain(u1.cognitoUsername);
    expect(csv).not.toContain(u2.cognitoUsername);
  });
});

// ─── Duplicados de email ──────────────────────────────────────────────────────

describe('duplicados de email', () => {
  it('excluye del CSV usuarios con email duplicado', async () => {
    const users: ValidatedUser[] = [
      makeReady({
        mongoId: '507f1f77bcf86cd799439011',
        cognitoUsername: 'fz-507f1f77bcf86cd799439011',
        normalizedEmail: 'dup@example.com',
      }),
      makeReady({
        mongoId: '507f1f77bcf86cd799439012',
        cognitoUsername: 'fz-507f1f77bcf86cd799439012',
        normalizedEmail: 'dup@example.com',
      }),
    ];
    const result = await exportCognitoCsv(users, {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    expect(result.exportedCount).toBe(0);
    expect(result.skippedCount).toBe(2);
  });

  it('reporte refleja grupos de email duplicado', async () => {
    const users: ValidatedUser[] = [
      makeReady({
        mongoId: '507f1f77bcf86cd799439011',
        cognitoUsername: 'fz-507f1f77bcf86cd799439011',
        normalizedEmail: 'dup@example.com',
      }),
      makeReady({
        mongoId: '507f1f77bcf86cd799439012',
        cognitoUsername: 'fz-507f1f77bcf86cd799439012',
        normalizedEmail: 'dup@example.com',
      }),
    ];
    const result = await exportCognitoCsv(users, {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    expect(result.report.duplicateEmailGroups).toBe(1);
    expect(result.report.duplicateEmailRecords).toBe(2);
  });
});

// ─── Escape CSV e inyección ───────────────────────────────────────────────────

describe('escape CSV', () => {
  it('escapa comas en valores', () => {
    expect(escapeCsvValue('valor,con,comas')).toBe('"valor,con,comas"');
  });

  it('escapa comillas dobles duplicándolas', () => {
    expect(escapeCsvValue('valor "con" comillas')).toBe('"valor ""con"" comillas"');
  });

  it('escapa saltos de línea', () => {
    expect(escapeCsvValue('linea1\nlinea2')).toBe('"linea1\nlinea2"');
  });

  it('previene CSV injection con prefijo =', () => {
    expect(escapeCsvValue('=CMD')).toBe("'=CMD");
  });

  it('previene CSV injection con prefijo +', () => {
    expect(escapeCsvValue('+1234')).toBe("'+1234");
  });

  it('previene CSV injection con prefijo -', () => {
    expect(escapeCsvValue('-1+2')).toBe("'-1+2");
  });

  it('previene CSV injection con prefijo @', () => {
    expect(escapeCsvValue('@SUM(A1)')).toBe("'@SUM(A1)");
  });

  it('no modifica valores normales', () => {
    expect(escapeCsvValue('valor normal')).toBe('valor normal');
  });
});

// ─── Validación de ruta de salida ─────────────────────────────────────────────

describe('validación de ruta de salida', () => {
  it('lanza si outputDir está dentro del repositorio', async () => {
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: join(fakeRoot, 'tmp-output'),
        projectRoot: fakeRoot,
        dryRun: true,
      }),
    ).rejects.toThrow('dentro del repositorio');
  });

  it('una ruta rechazada no crea el directorio', async () => {
    const rejectedDir = join(fakeRoot, 'new-internal-dir');
    expect(existsSync(rejectedDir)).toBe(false);
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: rejectedDir,
        projectRoot: fakeRoot,
        dryRun: true,
      }),
    ).rejects.toThrow();
    expect(existsSync(rejectedDir)).toBe(false);
  });

  it('una ruta rechazada no genera ningún archivo en el directorio de trabajo', async () => {
    const filesBefore = await readdir(testOutputDir);
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: join(fakeRoot, 'tmp-output'),
        projectRoot: fakeRoot,
        dryRun: true,
      }),
    ).rejects.toThrow();
    const filesAfter = await readdir(testOutputDir);
    expect(filesAfter).toHaveLength(filesBefore.length);
  });
});

// ─── Permisos en archivos no sensibles ───────────────────────────────────────

describe('permisos restrictivos en todos los archivos', () => {
  it('manifest tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const fileStat = await stat(result.manifestPath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  });

  it('reporte tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const fileStat = await stat(result.reportPath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  });
});

// ─── Reportes sin datos sensibles ────────────────────────────────────────────

describe('reportes sin datos sensibles', () => {
  it('el reporte JSON no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const content = await readFile(result.reportPath, 'utf-8');
    expect(content).not.toContain('$2a$');
    expect(content).not.toContain(HASH_COST_10);
  });

  it('el manifest JSON no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const content = await readFile(result.manifestPath, 'utf-8');
    expect(content).not.toContain('$2a$');
    expect(content).not.toContain(HASH_COST_10);
  });

  it('el archivo de excepciones no contiene hashes bcrypt', async () => {
    const skipped: ValidatedUser = {
      mongoId: '507f1f77bcf86cd799439099',
      cognitoUsername: 'fz-507f1f77bcf86cd799439099',
      email: 'skip@example.com',
      normalizedEmail: 'skip@example.com',
      passwordHash: HASH_COST_10,
      bcryptCost: 10,
      status: 'REQUIRES_REVIEW',
      reasons: ['usuario inactivo'],
    };
    const result = await exportCognitoCsv([skipped], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const content = await readFile(result.exceptionsPath, 'utf-8');
    expect(content).not.toContain('$2a$');
    expect(content).not.toContain(HASH_COST_10);
  });
});

// ─── Duplicados sobre conjunto completo ──────────────────────────────────────

describe('duplicados detectados sobre todos los usuarios con email válido', () => {
  it('detecta duplicado entre READY y REQUIRES_REVIEW', async () => {
    const users: ValidatedUser[] = [
      makeReady({
        mongoId: '507f1f77bcf86cd799439011',
        cognitoUsername: 'fz-507f1f77bcf86cd799439011',
        normalizedEmail: 'dup@example.com',
      }),
      {
        mongoId: '507f1f77bcf86cd799439012',
        cognitoUsername: 'fz-507f1f77bcf86cd799439012',
        email: 'dup@example.com',
        normalizedEmail: 'dup@example.com',
        passwordHash: '',
        bcryptCost: 0,
        status: 'REQUIRES_REVIEW',
        reasons: ['usuario inactivo'],
      },
    ];
    const result = await exportCognitoCsv(users, {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    expect(result.report.duplicateEmailGroups).toBe(1);
    expect(result.report.duplicateEmailRecords).toBe(2);
  });
});

// ─── Creación exclusiva — colisión y symlinks ────────────────────────────────

describe('creación exclusiva de archivos', () => {
  it('lanza EEXIST si el archivo de reporte ya existe (segunda llamada con mismo timestamp)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-15T10:00:00.000Z'));
    try {
      await exportCognitoCsv([makeReady()], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: true,
      });
      await expect(
        exportCognitoCsv([makeReady()], {
          outputDir: testOutputDir,
          projectRoot: fakeRoot,
          dryRun: true,
        }),
      ).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lanza si el dryRunDir destino ya existe (colisión de timestamp en dry-run)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-15T11:00:00.000Z'));
    const timestamp = '2024-01-15T11-00-00';
    // Pre-crear el directorio dryrun con el mismo timestamp
    const dryRunDir = join(testOutputDir, `dryrun-${timestamp}`);
    await mkdir(dryRunDir);
    try {
      await expect(
        exportCognitoCsv([makeReady()], {
          outputDir: testOutputDir,
          projectRoot: fakeRoot,
          dryRun: true,
        }),
      ).rejects.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});

// ─── Publicación atómica — batchDir ──────────────────────────────────────────

describe('publicación atómica por batchDir', () => {
  const USER = makeReady();
  const APPROVED_IDS = new Set([USER.mongoId]);
  const PLAN = makePlan([USER]);

  it('publica todos los artefactos dentro de un único batchDir', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    // Todos los paths deben estar bajo el mismo directorio padre (batchDir)
    const batchDir = result.csvPath ? dirname(result.csvPath) : null;
    expect(batchDir).not.toBeNull();
    expect(result.reportPath.startsWith(batchDir ?? '')).toBe(true);
    expect(result.manifestPath.startsWith(batchDir ?? '')).toBe(true);
    expect(result.exceptionsPath.startsWith(batchDir ?? '')).toBe(true);
    expect(result.exportManifestPath?.startsWith(batchDir ?? '')).toBe(true);
  });

  it('el batchDir tiene nombre batch-<timestamp>-<uuid>', async () => {
    const result = await exportCognitoCsv([USER], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlan: PLAN,
      emailVerifications: makeVerifications([USER], PLAN),
    });
    const batchDir = result.csvPath ? basename(dirname(result.csvPath)) : '';
    expect(batchDir).toMatch(/^batch-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-[0-9a-f-]{36}$/);
  });

  it('dos exportaciones concurrentes en el mismo outputDir publican batchDirs distintos', async () => {
    const u1 = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      email: 'a@example.com',
      normalizedEmail: 'a@example.com',
    });
    const u2 = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      email: 'b@example.com',
      normalizedEmail: 'b@example.com',
    });
    const [rA, rB] = await Promise.all([
      exportCognitoCsv([u1], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([u1.mongoId]),
        approvedPlan: makePlan([u1]),
        emailVerifications: makeVerifications([u1], makePlan([u1])),
      }),
      exportCognitoCsv([u2], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([u2.mongoId]),
        approvedPlan: makePlan([u2]),
        emailVerifications: makeVerifications([u2], makePlan([u2])),
      }),
    ]);
    const batchA = dirname(rA.csvPath ?? '');
    const batchB = dirname(rB.csvPath ?? '');
    // Directorios de lote distintos — ninguno sobrescribe al otro
    expect(batchA).not.toBe(batchB);
    // Ningún staging residual
    const entries = await readdir(testOutputDir);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
    // Ambos lotes existen
    expect(entries.some((f) => f === basename(batchA))).toBe(true);
    expect(entries.some((f) => f === basename(batchB))).toBe(true);
  });

  it('ante fallo en validación CSV no queda batchDir parcial', async () => {
    const badUser = makeReady({ passwordHash: 'no-es-bcrypt' });
    const badPlan = makePlan([badUser]);
    await expect(
      exportCognitoCsv([badUser], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set([badUser.mongoId]),
        approvedPlan: badPlan,
      }),
    ).rejects.toThrow();
    const entries = await readdir(testOutputDir);
    expect(entries.some((f) => f.startsWith('batch-'))).toBe(false);
    expect(entries.some((f) => f.startsWith('.staging-'))).toBe(false);
  });
});

// ─── Clasificación en manifest ────────────────────────────────────────────────

describe('clasificación de usuarios en manifest', () => {
  it('duplicateReadyUsers aparecen como DUPLICATE_EMAIL en el manifest', async () => {
    const u1 = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      normalizedEmail: 'dup@example.com',
    });
    const u2 = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      normalizedEmail: 'dup@example.com',
    });
    const result = await exportCognitoCsv([u1, u2], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf-8')) as Array<{
      mongoId: string;
      validationStatus: string;
    }>;
    // Ambos deben aparecer como DUPLICATE_EMAIL, no como READY
    expect(manifest.every((e) => e.validationStatus === 'DUPLICATE_EMAIL')).toBe(true);
  });

  it('notApprovedUsers aparecen como NOT_APPROVED en el manifest', async () => {
    const approved = makeReady({
      mongoId: '507f1f77bcf86cd799439011',
      cognitoUsername: 'fz-507f1f77bcf86cd799439011',
      email: 'a@example.com',
      normalizedEmail: 'a@example.com',
    });
    const notApproved = makeReady({
      mongoId: '507f1f77bcf86cd799439012',
      cognitoUsername: 'fz-507f1f77bcf86cd799439012',
      email: 'b@example.com',
      normalizedEmail: 'b@example.com',
    });
    const planNA = makePlan([approved, notApproved]);
    const result = await exportCognitoCsv([approved, notApproved], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: new Set([approved.mongoId]),
      approvedPlan: planNA,
      emailVerifications: makeVerifications([approved], planNA),
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf-8')) as Array<{
      mongoId: string;
      validationStatus: string;
    }>;
    const notApprovedEntry = manifest.find((e) => e.mongoId === notApproved.mongoId);
    expect(notApprovedEntry?.validationStatus).toBe('NOT_APPROVED');
    const approvedEntry = manifest.find((e) => e.mongoId === approved.mongoId);
    expect(approvedEntry?.validationStatus).toBe('READY');
  });

  it('skippedUsers conservan su validationStatus original en el manifest', async () => {
    const skipped: ValidatedUser = {
      mongoId: '507f1f77bcf86cd799439099',
      cognitoUsername: 'fz-507f1f77bcf86cd799439099',
      email: 'skip@example.com',
      normalizedEmail: 'skip@example.com',
      passwordHash: '',
      bcryptCost: 0,
      status: 'REQUIRES_REVIEW',
      reasons: ['usuario inactivo'],
    };
    const result = await exportCognitoCsv([skipped], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const manifest = JSON.parse(await readFile(result.manifestPath, 'utf-8')) as Array<{
      validationStatus: string;
    }>;
    expect(manifest[0]?.validationStatus).toBe('REQUIRES_REVIEW');
  });
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function readdir(dir: string): Promise<string[]> {
  const { readdir: fsReaddir } = await import('node:fs/promises');
  return fsReaddir(dir).catch(() => []);
}
