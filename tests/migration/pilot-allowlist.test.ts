/**
 * Tests de pilot-allowlist.ts
 *
 * Todos los tests usan directorios temporales creados con mkdtemp.
 * No dependen de rutas absolutas del entorno de desarrollo ni de CI.
 */
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  readAllowlist,
  MAX_PILOT_BATCH_SIZE,
} from '../../scripts/migration/cognito/pilot-allowlist.js';

// ObjectIds sintéticos válidos
const ID_1 = '507f1f77bcf86cd799439011';
const ID_2 = '507f1f77bcf86cd799439012';
const ID_3 = '507f1f77bcf86cd799439013';
const ID_4 = '507f1f77bcf86cd799439014';
const ID_5 = '507f1f77bcf86cd799439015';
const ID_6 = '507f1f77bcf86cd799439016';

let testDir: string;

beforeEach(async () => {
  testDir = await mkdtemp(join(tmpdir(), 'fz-allowlist-test-'));
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

async function writeAllowlist(filename: string, content: string, mode = 0o600): Promise<string> {
  const path = join(testDir, filename);
  await writeFile(path, content, { encoding: 'utf-8', mode });
  chmodSync(path, mode);
  return path;
}

// ─── Allowlist válida ─────────────────────────────────────────────────────────

describe('allowlist válida', () => {
  it('acepta un ObjectId válido', async () => {
    const path = await writeAllowlist('valid.json', JSON.stringify({ objectIds: [ID_1] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.objectIds).toEqual([ID_1]);
  });

  it('acepta hasta MAX_PILOT_BATCH_SIZE ObjectIds', async () => {
    const ids = [ID_1, ID_2, ID_3, ID_4, ID_5];
    expect(ids.length).toBe(MAX_PILOT_BATCH_SIZE);
    const path = await writeAllowlist('max.json', JSON.stringify({ objectIds: ids }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(true);
  });

  it('normaliza ObjectIds a minúsculas', async () => {
    const upper = ID_1.toUpperCase();
    const path = await writeAllowlist('upper.json', JSON.stringify({ objectIds: [upper] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.objectIds[0]).toBe(ID_1.toLowerCase());
  });
});

// ─── Archivo no encontrado ────────────────────────────────────────────────────

describe('archivo no encontrado', () => {
  it('retorna FILE_NOT_FOUND si la ruta no existe', () => {
    const result = readAllowlist(join(testDir, 'nonexistent.json'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('FILE_NOT_FOUND');
  });
});

// ─── Symlink rechazado ────────────────────────────────────────────────────────

describe('symlink rechazado', () => {
  it('retorna SYMLINK_REJECTED si el archivo es un symlink', async () => {
    const real = await writeAllowlist('real.json', JSON.stringify({ objectIds: [ID_1] }));
    const link = join(testDir, 'link.json');
    await symlink(real, link);
    const result = readAllowlist(link);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('SYMLINK_REJECTED');
  });

  it('retorna SYMLINK_REJECTED si un directorio intermedio es un symlink', async () => {
    const { mkdir } = await import('node:fs/promises');
    const realDir = join(testDir, 'real-dir');
    await mkdir(realDir);
    const linkDir = join(testDir, 'link-dir');
    await symlink(realDir, linkDir);
    const filePath = join(linkDir, 'allowlist.json');
    const result = readAllowlist(filePath);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('SYMLINK_REJECTED');
  });
});

// ─── Archivo no regular ───────────────────────────────────────────────────────

describe('archivo no regular', () => {
  it('retorna NOT_REGULAR_FILE si la ruta apunta a un FIFO (named pipe)', async () => {
    const { execSync } = await import('node:child_process');
    const fifoPath = join(testDir, 'test.fifo');
    execSync(`mkfifo ${fifoPath}`);
    // Ajustar permisos a 0o600 para que no falle antes por PERMISSIONS_TOO_OPEN
    chmodSync(fifoPath, 0o600);
    const result = readAllowlist(fifoPath);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_REGULAR_FILE');
  });
});

// ─── Permisos demasiado abiertos ──────────────────────────────────────────────

describe('permisos demasiado abiertos', () => {
  it('retorna PERMISSIONS_TOO_OPEN si el archivo tiene permisos 0o644', async () => {
    const path = await writeAllowlist('open.json', JSON.stringify({ objectIds: [ID_1] }), 0o644);
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSIONS_TOO_OPEN');
  });

  it('retorna PERMISSIONS_TOO_OPEN si el archivo tiene permisos 0o640', async () => {
    const path = await writeAllowlist('open2.json', JSON.stringify({ objectIds: [ID_1] }), 0o640);
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSIONS_TOO_OPEN');
  });
});

// ─── JSON inválido ────────────────────────────────────────────────────────────

describe('JSON inválido', () => {
  it('retorna INVALID_JSON si el contenido no es JSON', async () => {
    const path = await writeAllowlist('bad.json', 'esto no es json');
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_JSON');
  });
});

// ─── Esquema inválido ─────────────────────────────────────────────────────────

describe('esquema inválido', () => {
  it('retorna INVALID_SCHEMA si falta la clave objectIds', async () => {
    const path = await writeAllowlist('nokey.json', JSON.stringify({ ids: [ID_1] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_SCHEMA');
  });

  it('retorna INVALID_SCHEMA si objectIds no es un array', async () => {
    const path = await writeAllowlist('notarray.json', JSON.stringify({ objectIds: ID_1 }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_SCHEMA');
  });

  it('retorna INVALID_SCHEMA si un elemento no es string', async () => {
    const path = await writeAllowlist('notstring.json', JSON.stringify({ objectIds: [1, 2] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_SCHEMA');
  });
});

// ─── Lista vacía ──────────────────────────────────────────────────────────────

describe('lista vacía', () => {
  it('retorna EMPTY_LIST si objectIds está vacío', async () => {
    const path = await writeAllowlist('empty.json', JSON.stringify({ objectIds: [] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('EMPTY_LIST');
  });
});

// ─── Lote demasiado grande ────────────────────────────────────────────────────

describe('lote demasiado grande', () => {
  it('retorna BATCH_TOO_LARGE si hay más de MAX_PILOT_BATCH_SIZE ObjectIds', async () => {
    const ids = [ID_1, ID_2, ID_3, ID_4, ID_5, ID_6];
    expect(ids.length).toBeGreaterThan(MAX_PILOT_BATCH_SIZE);
    const path = await writeAllowlist('toolarge.json', JSON.stringify({ objectIds: ids }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('BATCH_TOO_LARGE');
      expect(result.error.message).toContain(String(MAX_PILOT_BATCH_SIZE));
    }
  });
});

// ─── ObjectId inválido ────────────────────────────────────────────────────────

describe('ObjectId inválido', () => {
  it('retorna INVALID_OBJECT_ID si un ObjectId tiene longitud incorrecta', async () => {
    const path = await writeAllowlist('badid.json', JSON.stringify({ objectIds: ['abc123'] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_OBJECT_ID');
  });

  it('retorna INVALID_OBJECT_ID si un ObjectId tiene caracteres no hex', async () => {
    const path = await writeAllowlist(
      'badhex.json',
      JSON.stringify({ objectIds: ['zzzzzzzzzzzzzzzzzzzzzzzz'] }),
    );
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_OBJECT_ID');
  });

  it('el mensaje de error no expone el ObjectId inválido', async () => {
    const badId = 'zzzzzzzzzzzzzzzzzzzzzzzz';
    const path = await writeAllowlist('badhex2.json', JSON.stringify({ objectIds: [badId] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).not.toContain(badId);
  });
});

// ─── ObjectId duplicado ───────────────────────────────────────────────────────

describe('ObjectId duplicado', () => {
  it('retorna DUPLICATE_OBJECT_ID si hay ObjectIds repetidos', async () => {
    const path = await writeAllowlist('dup.json', JSON.stringify({ objectIds: [ID_1, ID_1] }));
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DUPLICATE_OBJECT_ID');
  });

  it('detecta duplicados insensibles a mayúsculas', async () => {
    const path = await writeAllowlist(
      'dupcase.json',
      JSON.stringify({ objectIds: [ID_1, ID_1.toUpperCase()] }),
    );
    const result = readAllowlist(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DUPLICATE_OBJECT_ID');
  });
});
