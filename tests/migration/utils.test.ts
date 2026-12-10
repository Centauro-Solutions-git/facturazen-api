/**
 * Tests de utils.ts — validateOutputPath y funciones auxiliares.
 *
 * Todos los tests de filesystem usan directorios temporales creados con
 * mkdtemp. Ningún test depende de rutas absolutas del entorno de desarrollo
 * ni del runner de CI.
 *
 * Estructura de fixtures para tests de validateOutputPath:
 *
 *   fakeRoot/          ← simula la raíz del repositorio (projectRoot)
 *     src/             ← subdirectorio interno
 *     tmp-output/      ← subdirectorio interno existente
 *   outputDir/         ← directorio de salida legítimo (fuera de fakeRoot)
 */
import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  analyzeBcryptHash,
  buildCognitoUsername,
  escapeCsvValue,
  findDuplicateEmails,
  isValidEmail,
  isValidObjectId,
  normalizeEmail,
  validateOutputPath,
} from '../../scripts/migration/cognito/utils.js';

// ─── Fixtures temporales ──────────────────────────────────────────────────────

let testBase: string; // directorio raíz de todos los fixtures del test
let fakeRoot: string; // simula la raíz del repositorio
let outputDir: string; // directorio de salida legítimo (fuera de fakeRoot)

beforeEach(async () => {
  testBase = await mkdtemp(join(tmpdir(), 'fz-utils-test-'));
  // fakeRoot simula el repositorio: tiene subdirectorios internos reales
  fakeRoot = join(testBase, 'fake-project');
  await mkdir(join(fakeRoot, 'src'), { recursive: true });
  await mkdir(join(fakeRoot, 'tmp-output'), { recursive: true });
  // outputDir es un directorio hermano de fakeRoot — fuera del "repositorio"
  outputDir = join(testBase, 'output');
  await mkdir(outputDir);
});

afterEach(async () => {
  await rm(testBase, { recursive: true, force: true });
});

// ─── validateOutputPath — directorio nuevo ────────────────────────────────────

describe('validateOutputPath — directorio nuevo', () => {
  it('crea el directorio con permisos 0o700', () => {
    const newDir = join(outputDir, 'new-subdir');
    validateOutputPath(newDir, fakeRoot);
    expect(statSync(newDir).mode & 0o777).toBe(0o700);
  });

  it('retorna la ruta absoluta del directorio creado', () => {
    const newDir = join(outputDir, 'new-subdir-abs');
    const result = validateOutputPath(newDir, fakeRoot);
    expect(result).toBe(newDir);
  });
});

// ─── validateOutputPath — directorio existente ───────────────────────────────

describe('validateOutputPath — directorio existente', () => {
  it('aplica chmod 0o700 a directorio existente con permisos más amplios', async () => {
    const existingDir = join(outputDir, 'existing-755');
    await mkdir(existingDir, { mode: 0o755 });
    validateOutputPath(existingDir, fakeRoot);
    expect(statSync(existingDir).mode & 0o777).toBe(0o700);
  });

  it('acepta directorio existente con permisos ya correctos', async () => {
    const existingDir = join(outputDir, 'existing-700');
    await mkdir(existingDir, { mode: 0o700 });
    expect(() => validateOutputPath(existingDir, fakeRoot)).not.toThrow();
  });
});

// ─── validateOutputPath — symlinks ───────────────────────────────────────────

describe('validateOutputPath — symlinks', () => {
  it('lanza si outputPath es un symlink', async () => {
    const realDir = join(testBase, 'real-target');
    const linkPath = join(testBase, 'link-to-real');
    await mkdir(realDir);
    await symlink(realDir, linkPath);
    expect(() => validateOutputPath(linkPath, fakeRoot)).toThrow('enlace simbólico');
  });

  it('lanza si un componente intermedio de la ruta es un symlink', async () => {
    // testBase/link-parent → testBase/real-parent
    // La ruta testBase/link-parent/child tiene un symlink en el medio
    const realParent = join(testBase, 'real-parent');
    const linkParent = join(testBase, 'link-parent');
    await mkdir(realParent);
    await symlink(realParent, linkParent);
    const childPath = join(linkParent, 'child');
    expect(() => validateOutputPath(childPath, fakeRoot)).toThrow('enlace simbólico');
  });

  it('lanza si symlink apunta dentro del fakeRoot', async () => {
    // Un symlink fuera de fakeRoot que apunta a fakeRoot
    const linkPath = join(testBase, 'link-to-root');
    await symlink(fakeRoot, linkPath);
    expect(() => validateOutputPath(linkPath, fakeRoot)).toThrow();
  });

  it('una ruta rechazada por symlink no crea ni modifica el directorio destino', async () => {
    const realTarget = join(testBase, 'real-target-2');
    const linkPath = join(testBase, 'link-no-create');
    await mkdir(realTarget);
    await symlink(realTarget, linkPath);
    expect(() => validateOutputPath(linkPath, fakeRoot)).toThrow();
    // El directorio real existía antes y no debe tener contenido nuevo
    expect(existsSync(realTarget)).toBe(true);
    expect(readdirSync(realTarget)).toHaveLength(0);
  });
});

// ─── validateOutputPath — rutas internas al repositorio ──────────────────────

describe('validateOutputPath — rutas internas', () => {
  it('lanza si outputDir es la raíz del repositorio', () => {
    expect(() => validateOutputPath(fakeRoot, fakeRoot)).toThrow('dentro del repositorio');
  });

  it('lanza si outputDir es un subdirectorio existente del repositorio', () => {
    // fakeRoot/tmp-output existe (creado en beforeEach)
    expect(() => validateOutputPath(join(fakeRoot, 'tmp-output'), fakeRoot)).toThrow(
      'dentro del repositorio',
    );
  });

  it('lanza si outputDir es src/ dentro del repositorio', () => {
    // fakeRoot/src existe (creado en beforeEach)
    expect(() => validateOutputPath(join(fakeRoot, 'src'), fakeRoot)).toThrow(
      'dentro del repositorio',
    );
  });

  it('lanza si outputDir es un subdirectorio nuevo dentro del repositorio', () => {
    // fakeRoot/new-internal no existe aún — la validación debe rechazar antes de crear
    const internalNew = join(fakeRoot, 'new-internal');
    expect(existsSync(internalNew)).toBe(false);
    expect(() => validateOutputPath(internalNew, fakeRoot)).toThrow('dentro del repositorio');
    // No debe haberse creado
    expect(existsSync(internalNew)).toBe(false);
  });
});

// ─── validateOutputPath — rutas hermanas ─────────────────────────────────────

describe('validateOutputPath — rutas hermanas', () => {
  it('acepta ruta hermana que comparte prefijo de nombre con el repositorio', async () => {
    // fake-project-extra es hermano de fake-project, no está dentro de él
    const siblingDir = join(testBase, 'fake-project-extra');
    await mkdir(siblingDir);
    expect(() => validateOutputPath(siblingDir, fakeRoot)).not.toThrow();
  });

  it('acepta directorio de salida fuera del repositorio', () => {
    // outputDir ya existe y está fuera de fakeRoot
    expect(() => validateOutputPath(outputDir, fakeRoot)).not.toThrow();
  });
});

// ─── buildCognitoUsername ─────────────────────────────────────────────────────

describe('buildCognitoUsername', () => {
  it('produce fz-<objectId en minúsculas>', () => {
    expect(buildCognitoUsername('507F1F77BCF86CD799439011')).toBe('fz-507f1f77bcf86cd799439011');
  });

  it('es determinista', () => {
    const id = '507f1f77bcf86cd799439011';
    expect(buildCognitoUsername(id)).toBe(buildCognitoUsername(id));
  });
});

// ─── isValidObjectId ──────────────────────────────────────────────────────────

describe('isValidObjectId', () => {
  it('acepta 24 hex chars', () => {
    expect(isValidObjectId('507f1f77bcf86cd799439011')).toBe(true);
  });

  it('rechaza longitud incorrecta', () => {
    expect(isValidObjectId('507f1f77')).toBe(false);
  });

  it('rechaza caracteres no hex', () => {
    expect(isValidObjectId('zzzzzzzzzzzzzzzzzzzzzzzz')).toBe(false);
  });
});

// ─── isValidEmail ─────────────────────────────────────────────────────────────

describe('isValidEmail', () => {
  it('acepta email válido', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
  });

  it('rechaza sin @', () => {
    expect(isValidEmail('notanemail')).toBe(false);
  });

  it('rechaza sin dominio con punto', () => {
    expect(isValidEmail('a@b')).toBe(false);
  });

  it('rechaza email mayor a 320 chars', () => {
    const long = 'a'.repeat(310) + '@example.com';
    expect(isValidEmail(long)).toBe(false);
  });
});

// ─── normalizeEmail ───────────────────────────────────────────────────────────

describe('normalizeEmail', () => {
  it('convierte a minúsculas y elimina espacios', () => {
    expect(normalizeEmail('  User@Example.COM  ')).toBe('user@example.com');
  });
});

// ─── analyzeBcryptHash ────────────────────────────────────────────────────────

describe('analyzeBcryptHash', () => {
  const HASH_10 = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
  const HASH_12 = '$2a$12$EXRkfkdmXn2gzds2SSitu.MW9.1YZnI2XaSmqoMno8lorEezYMSFa';

  it('acepta costo 10', () => {
    const r = analyzeBcryptHash(HASH_10);
    expect(r.compatible).toBe(true);
    expect(r.cost).toBe(10);
  });

  it('acepta costo 12', () => {
    const r = analyzeBcryptHash(HASH_12);
    expect(r.compatible).toBe(true);
    expect(r.cost).toBe(12);
  });

  it('rechaza $2b$', () => {
    const r = analyzeBcryptHash(HASH_10.replace('$2a$', '$2b$'));
    expect(r.compatible).toBe(false);
  });

  it('rechaza costo 14', () => {
    const r = analyzeBcryptHash(HASH_10.replace('$10$', '$14$'));
    expect(r.compatible).toBe(false);
    expect(r.reason).toContain('14');
  });

  it('no expone el hash en el mensaje de razón', () => {
    const unknown = 'x'.repeat(121);
    const r = analyzeBcryptHash(unknown);
    expect(r.reason).not.toContain(unknown.slice(0, 20));
  });
});

// ─── escapeCsvValue ───────────────────────────────────────────────────────────

describe('escapeCsvValue', () => {
  it('no modifica valores normales', () => {
    expect(escapeCsvValue('normal')).toBe('normal');
  });

  it('escapa comas', () => {
    expect(escapeCsvValue('a,b')).toBe('"a,b"');
  });

  it('previene CSV injection con =', () => {
    expect(escapeCsvValue('=CMD')).toBe("'=CMD");
  });
});

// ─── findDuplicateEmails ──────────────────────────────────────────────────────

describe('findDuplicateEmails', () => {
  it('detecta grupo duplicado', () => {
    const groups = findDuplicateEmails([
      { mongoId: 'id1', normalizedEmail: 'dup@example.com' },
      { mongoId: 'id2', normalizedEmail: 'dup@example.com' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.mongoIds).toHaveLength(2);
  });

  it('no reporta emails únicos', () => {
    const groups = findDuplicateEmails([{ mongoId: 'id1', normalizedEmail: 'a@example.com' }]);
    expect(groups).toHaveLength(0);
  });
});
