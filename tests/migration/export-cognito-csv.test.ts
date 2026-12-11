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
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportCognitoCsv,
  CSV_HEADER,
} from '../../scripts/migration/cognito/export-cognito-csv.js';
import type { ValidatedUser } from '../../scripts/migration/cognito/models.js';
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

// ─── Setup / teardown ─────────────────────────────────────────────────────────

let testBase: string; // raíz de todos los fixtures del test
let fakeRoot: string; // simula la raíz del repositorio
let testOutputDir: string; // directorio de salida legítimo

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
  const APPROVED_IDS = new Set(['507f1f77bcf86cd799439011']);
  const PLAN_ID = 'test-plan-id-001';
  const PLAN_DIGEST = 'a'.repeat(64);

  it('genera CSV con permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    expect(result.csvPath).not.toBeNull();
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const fileStat = await stat(csvPath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  });

  it('CSV contiene cabecera oficial de Cognito (22 columnas, orden exacto)', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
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
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv.split('\n')[0]).not.toContain('cognito:password');
  });

  it('CSV contiene el username correcto', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv).toContain('fz-507f1f77bcf86cd799439011');
  });

  it('email_verified es FALSE en posición correcta (columna 8)', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    const dataLines = csv.split('\n').slice(1).filter(Boolean);
    expect(dataLines.every((l) => l.split(',')[8] === 'FALSE')).toBe(true);
  });

  it('exportedCount refleja usuarios exportados', async () => {
    const result = await exportCognitoCsv(
      [
        makeReady({
          mongoId: '507f1f77bcf86cd799439011',
          cognitoUsername: 'fz-507f1f77bcf86cd799439011',
          email: 'a@example.com',
          normalizedEmail: 'a@example.com',
        }),
        makeReady({
          mongoId: '507f1f77bcf86cd799439012',
          cognitoUsername: 'fz-507f1f77bcf86cd799439012',
          email: 'b@example.com',
          normalizedEmail: 'b@example.com',
        }),
      ],
      {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: new Set(['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012']),
        approvedPlanId: PLAN_ID,
        approvedPlanDigest: PLAN_DIGEST,
      },
    );
    expect(result.exportedCount).toBe(2);
  });

  it('genera export-manifest con csvSha256 y planId', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    expect(result.exportManifestPath).not.toBeNull();
    const manifestContent = JSON.parse(
      await readFile(result.exportManifestPath ?? '', 'utf-8'),
    ) as Record<string, unknown>;
    expect(manifestContent['csvSha256']).toBe(result.csvSha256);
    expect(manifestContent['planId']).toBe(PLAN_ID);
    expect(manifestContent['planDigest']).toBe(PLAN_DIGEST);
    expect(manifestContent['exportedCount']).toBe(1);
  });

  it('export-manifest tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    if (!result.exportManifestPath) throw new Error('exportManifestPath es null');
    const manifestStat = await stat(result.exportManifestPath);
    expect(manifestStat.mode & 0o777).toBe(0o600);
  });

  it('export-manifest no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: APPROVED_IDS,
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    if (!result.exportManifestPath) throw new Error('exportManifestPath es null');
    const content = await readFile(result.exportManifestPath, 'utf-8');
    expect(content).not.toContain('$2a$');
  });

  it('lanza si dryRun=false sin approvedMongoIds', async () => {
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
      }),
    ).rejects.toThrow('approvedMongoIds');
  });

  it('lanza si dryRun=false sin approvedPlanId', async () => {
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: testOutputDir,
        projectRoot: fakeRoot,
        dryRun: false,
        approvedMongoIds: APPROVED_IDS,
      }),
    ).rejects.toThrow('approvedPlanId');
  });

  it('excluye usuarios no aprobados aunque sean READY', async () => {
    const users = [
      makeReady({
        mongoId: '507f1f77bcf86cd799439011',
        cognitoUsername: 'fz-507f1f77bcf86cd799439011',
        normalizedEmail: 'a@example.com',
      }),
      makeReady({
        mongoId: '507f1f77bcf86cd799439012',
        cognitoUsername: 'fz-507f1f77bcf86cd799439012',
        normalizedEmail: 'b@example.com',
      }),
    ];
    const result = await exportCognitoCsv(users, {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: false,
      approvedMongoIds: new Set(['507f1f77bcf86cd799439011']),
      approvedPlanId: PLAN_ID,
      approvedPlanDigest: PLAN_DIGEST,
    });
    expect(result.exportedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv).toContain('fz-507f1f77bcf86cd799439011');
    expect(csv).not.toContain('fz-507f1f77bcf86cd799439012');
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
    // fakeRoot/tmp-output existe (creado en beforeEach)
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: join(fakeRoot, 'tmp-output'),
        projectRoot: fakeRoot,
        dryRun: true,
      }),
    ).rejects.toThrow('dentro del repositorio');
  });

  it('una ruta rechazada no crea el directorio', async () => {
    // Subdirectorio nuevo dentro de fakeRoot — no existe aún
    const rejectedDir = join(fakeRoot, 'new-internal-dir');
    expect(existsSync(rejectedDir)).toBe(false);
    await expect(
      exportCognitoCsv([makeReady()], {
        outputDir: rejectedDir,
        projectRoot: fakeRoot,
        dryRun: true,
      }),
    ).rejects.toThrow();
    // La validación rechazó antes de crear el directorio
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

  it('el directorio de salida tiene permisos 0o700', async () => {
    await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: fakeRoot,
      dryRun: true,
    });
    const dirStat = await stat(testOutputDir);
    expect(dirStat.mode & 0o777).toBe(0o700);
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
      // Segunda llamada con mismo timestamp → EEXIST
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

  it('lanza si la ruta del reporte es un symlink', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2024-01-15T11:00:00.000Z'));
    const timestamp = '2024-01-15T11-00-00';
    const reportPath = join(testOutputDir, `migration-report-${timestamp}.json`);
    const targetPath = join(testOutputDir, 'symlink-target.json');

    await writeFile(targetPath, '{}', { encoding: 'utf-8', mode: 0o600 });
    await symlink(targetPath, reportPath);

    try {
      await expect(
        exportCognitoCsv([makeReady()], {
          outputDir: testOutputDir,
          projectRoot: fakeRoot,
          dryRun: true,
        }),
      ).rejects.toThrow('enlace simbólico');
    } finally {
      vi.useRealTimers();
    }
  });
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function readdir(dir: string): Promise<string[]> {
  const { readdir: fsReaddir } = await import('node:fs/promises');
  return fsReaddir(dir).catch(() => []);
}
