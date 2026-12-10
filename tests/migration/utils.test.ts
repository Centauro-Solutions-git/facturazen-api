/**
 * Tests de utils.ts — validateOutputPath y funciones auxiliares.
 *
 * Cubre: permisos 0o700, symlinks, rutas hermanas, rutas internas,
 * sanitización de errores y funciones puras.
 */
import { mkdir, rm, symlink } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

// Raíz del repositorio derivada dinámicamente — funciona en cualquier entorno CI
const PROJECT_ROOT = resolve(fileURLToPath(import.meta.url), '..', '..', '..', '..');
let testBase: string;

beforeEach(async () => {
  testBase = join(tmpdir(), `fz-utils-test-${Date.now()}`);
  await mkdir(testBase, { recursive: true });
});

afterEach(async () => {
  await rm(testBase, { recursive: true, force: true });
});

// ─── validateOutputPath — directorio nuevo ────────────────────────────────────

describe('validateOutputPath — directorio nuevo', () => {
  it('crea el directorio con permisos 0o700', () => {
    const newDir = join(testBase, 'output-new');
    validateOutputPath(newDir, PROJECT_ROOT);
    const s = statSync(newDir);
    expect(s.mode & 0o777).toBe(0o700);
  });

  it('retorna la ruta absoluta real', () => {
    const newDir = join(testBase, 'output-abs');
    const result = validateOutputPath(newDir, PROJECT_ROOT);
    expect(result).toBe(newDir);
  });
});

// ─── validateOutputPath — directorio existente ───────────────────────────────

describe('validateOutputPath — directorio existente', () => {
  it('aplica chmod 0o700 a directorio existente con permisos más amplios', async () => {
    const existingDir = join(testBase, 'output-existing');
    await mkdir(existingDir, { mode: 0o755 });
    validateOutputPath(existingDir, PROJECT_ROOT);
    const s = statSync(existingDir);
    expect(s.mode & 0o777).toBe(0o700);
  });

  it('acepta directorio existente con permisos ya correctos', async () => {
    const existingDir = join(testBase, 'output-700');
    await mkdir(existingDir, { mode: 0o700 });
    expect(() => validateOutputPath(existingDir, PROJECT_ROOT)).not.toThrow();
  });
});

// ─── validateOutputPath — symlinks ───────────────────────────────────────────

describe('validateOutputPath — symlinks', () => {
  it('lanza si outputPath es un symlink', async () => {
    const realDir = join(testBase, 'real-dir');
    const linkPath = join(testBase, 'link-to-real');
    await mkdir(realDir);
    await symlink(realDir, linkPath);
    expect(() => validateOutputPath(linkPath, PROJECT_ROOT)).toThrow('enlace simbólico');
  });

  it('lanza si un componente intermedio de la ruta es un symlink', async () => {
    // /testBase/link-parent/child — link-parent es un symlink
    const realParent = join(testBase, 'real-parent');
    const linkParent = join(testBase, 'link-parent');
    await mkdir(realParent);
    await symlink(realParent, linkParent);
    const childPath = join(linkParent, 'child');
    expect(() => validateOutputPath(childPath, PROJECT_ROOT)).toThrow('enlace simbólico');
  });

  it('lanza si symlink apunta dentro del repositorio', async () => {
    const linkPath = join(testBase, 'link-to-repo');
    await symlink(PROJECT_ROOT, linkPath);
    expect(() => validateOutputPath(linkPath, PROJECT_ROOT)).toThrow();
  });

  it('una ruta rechazada por symlink no crea el directorio destino', async () => {
    const realDir = join(testBase, 'real-dir-2');
    const linkPath = join(testBase, 'link-no-create');
    await mkdir(realDir);
    await symlink(realDir, linkPath);
    expect(() => validateOutputPath(linkPath, PROJECT_ROOT)).toThrow();
    // El directorio real no debe haber sido modificado por validateOutputPath
    expect(existsSync(realDir)).toBe(true); // existía antes
    // No se creó ningún directorio adicional dentro de realDir
    const { readdirSync } = await import('node:fs');
    expect(readdirSync(realDir)).toHaveLength(0);
  });
});

// ─── validateOutputPath — rutas internas al repositorio ──────────────────────

describe('validateOutputPath — rutas internas', () => {
  it('lanza si outputDir es la raíz del repositorio', () => {
    expect(() => validateOutputPath(PROJECT_ROOT, PROJECT_ROOT)).toThrow('dentro del repositorio');
  });

  it('lanza si outputDir es un subdirectorio del repositorio', () => {
    expect(() => validateOutputPath(join(PROJECT_ROOT, 'tmp-output'), PROJECT_ROOT)).toThrow(
      'dentro del repositorio',
    );
  });

  it('lanza si outputDir es src/ dentro del repositorio', () => {
    expect(() => validateOutputPath(join(PROJECT_ROOT, 'src'), PROJECT_ROOT)).toThrow(
      'dentro del repositorio',
    );
  });
  it('una ruta interna rechazada no crea el directorio', () => {
    const rejectedDir = join(PROJECT_ROOT, 'tmp-output-rejected');
    const existedBefore = existsSync(rejectedDir);
    expect(() => validateOutputPath(rejectedDir, PROJECT_ROOT)).toThrow();
    if (!existedBefore) {
      expect(existsSync(rejectedDir)).toBe(false);
    }
  });
});

// ─── validateOutputPath — rutas hermanas ─────────────────────────────────────

describe('validateOutputPath — rutas hermanas', () => {
  it('acepta ruta hermana al repositorio (no confunde prefijo de nombre)', async () => {
    // /tmp/fz-utils-test-xxx/facturazen-api-extra no está dentro de PROJECT_ROOT
    const siblingDir = join(testBase, 'facturazen-api-extra');
    await mkdir(siblingDir);
    // No debe lanzar — es una ruta hermana, no interna
    expect(() => validateOutputPath(siblingDir, PROJECT_ROOT)).not.toThrow();
  });

  it('acepta /tmp como directorio de salida', async () => {
    const tmpOut = join(testBase, 'fz-migration');
    await mkdir(tmpOut);
    expect(() => validateOutputPath(tmpOut, PROJECT_ROOT)).not.toThrow();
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
