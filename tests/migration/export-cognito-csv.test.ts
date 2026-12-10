/**
 * Tests de export-cognito-csv.ts
 *
 * Usa un directorio temporal fuera del repositorio para las pruebas.
 * No almacena hashes de usuarios reales.
 */
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportCognitoCsv } from '../../scripts/migration/cognito/export-cognito-csv.js';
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

let testOutputDir: string;
const PROJECT_ROOT = '/home/eduardo/git/centauro/facturazen-api';

beforeEach(async () => {
  testOutputDir = join(tmpdir(), `fz-migration-test-${Date.now()}`);
  await mkdir(testOutputDir, { recursive: true });
});

afterEach(async () => {
  await rm(testOutputDir, { recursive: true, force: true });
});

// ─── Dry-run sin efectos secundarios ─────────────────────────────────────────

describe('dry-run', () => {
  it('no genera CSV en dry-run', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    expect(result.csvPath).toBeNull();
    expect(result.exportedCount).toBe(0);
  });

  it('genera reporte y manifest en dry-run', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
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
      projectRoot: PROJECT_ROOT,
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
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const reportContent = await readFile(result.reportPath, 'utf-8');
    expect(reportContent).not.toContain(HASH_COST_10);
    expect(reportContent).not.toContain('$2a$');
  });
});

// ─── Exportación real ─────────────────────────────────────────────────────────

describe('exportación real (dryRun=false)', () => {
  it('genera CSV con permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: false,
    });
    expect(result.csvPath).not.toBeNull();
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const fileStat = await stat(csvPath);
    // Verificar permisos restrictivos (0o600 = 384 decimal)
    expect(fileStat.mode & 0o777).toBe(0o600);
  });

  it('CSV contiene cabecera oficial de Cognito', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: false,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv.split('\n')[0]).toBe(
      'cognito:username,cognito:mfa_enabled,cognito:password,email,email_verified',
    );
  });

  it('CSV no contiene columna name', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: false,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv.split('\n')[0]).not.toContain(',name,');
  });

  it('CSV contiene el username correcto', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: false,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    expect(csv).toContain('fz-507f1f77bcf86cd799439011');
  });

  it('email_verified es FALSE', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: false,
    });
    const csvPath = result.csvPath;
    if (!csvPath) throw new Error('csvPath es null');
    const csv = await readFile(csvPath, 'utf-8');
    // La última columna de cada fila de datos debe ser FALSE
    const dataLines = csv.split('\n').slice(1).filter(Boolean);
    expect(dataLines.every((l) => l.endsWith(',FALSE'))).toBe(true);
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
      { outputDir: testOutputDir, projectRoot: PROJECT_ROOT, dryRun: false },
    );
    expect(result.exportedCount).toBe(2);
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
      projectRoot: PROJECT_ROOT,
      dryRun: false,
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
      projectRoot: PROJECT_ROOT,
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
        outputDir: join(PROJECT_ROOT, 'tmp-output'),
        projectRoot: PROJECT_ROOT,
        dryRun: true,
      }),
    ).rejects.toThrow('dentro del repositorio');
  });
});

// ─── Permisos en archivos no sensibles ───────────────────────────────────────

describe('permisos restrictivos en todos los archivos', () => {
  it('manifest tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const fileStat = await stat(result.manifestPath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  });

  it('reporte tiene permisos 0o600', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const fileStat = await stat(result.reportPath);
    expect(fileStat.mode & 0o777).toBe(0o600);
  });
});

// ─── Reportes sin datos sensibles ──────────────────────────────────────────

describe('reportes sin datos sensibles', () => {
  it('el reporte JSON no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const content = await readFile(result.reportPath, 'utf-8');
    expect(content).not.toContain('$2a$');
    expect(content).not.toContain(HASH_COST_10);
  });

  it('el manifest JSON no contiene hashes bcrypt', async () => {
    const result = await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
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
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const content = await readFile(result.exceptionsPath, 'utf-8');
    expect(content).not.toContain('$2a$');
    expect(content).not.toContain(HASH_COST_10);
  });

  it('el directorio de salida tiene permisos 0o700', async () => {
    await exportCognitoCsv([makeReady()], {
      outputDir: testOutputDir,
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    const dirStat = await stat(testOutputDir);
    expect(dirStat.mode & 0o777).toBe(0o700);
  });
});

// ─── Duplicados sobre conjunto completo ─────────────────────────────────────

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
      projectRoot: PROJECT_ROOT,
      dryRun: true,
    });
    expect(result.report.duplicateEmailGroups).toBe(1);
    expect(result.report.duplicateEmailRecords).toBe(2);
  });
});
