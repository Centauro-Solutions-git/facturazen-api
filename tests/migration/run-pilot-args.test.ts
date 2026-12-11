/**
 * Tests de validación de argumentos CLI de run-pilot.ts
 *
 * Usa spawnSync para invocar el script real y verificar que el proceso
 * termina con código 1 y el mensaje de error esperado en stderr.
 * No requiere MongoDB ni variables de entorno reales.
 */
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SCRIPT = resolve(
  fileURLToPath(import.meta.url),
  '..',
  '..',
  '..',
  'scripts',
  'migration',
  'cognito',
  'run-pilot.ts',
);

function runPilot(args: string[]): { exitCode: number; stderr: string } {
  const result = spawnSync('npx', ['tsx', SCRIPT, ...args], {
    encoding: 'utf-8',
    env: { ...process.env, MONGO_URI: undefined, MONGO_DB: undefined },
  });
  return {
    exitCode: result.status ?? 1,
    stderr: result.stderr,
  };
}

// ─── Flags bloqueados ─────────────────────────────────────────────────────────

describe('flags bloqueados', () => {
  it('rechaza --export con código 1', () => {
    const { exitCode, stderr } = runPilot(['--export', '--allowlist', '/tmp/x.json']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('--export');
  });

  it('rechaza --reconcile con código 1', () => {
    const { exitCode, stderr } = runPilot(['--reconcile', '--allowlist', '/tmp/x.json']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('--reconcile');
  });
});

// ─── Flags desconocidos ───────────────────────────────────────────────────────

describe('flags desconocidos', () => {
  it('rechaza un flag desconocido con código 1', () => {
    const { exitCode, stderr } = runPilot(['--plan', '--allowlist', '/tmp/x.json', '--verbose']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('--verbose');
  });

  it('rechaza --dry-run como flag desconocido', () => {
    const { exitCode, stderr } = runPilot(['--plan', '--allowlist', '/tmp/x.json', '--dry-run']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('--dry-run');
  });
});

// ─── Argumentos posicionales inesperados ──────────────────────────────────────

describe('argumentos posicionales inesperados', () => {
  it('rechaza un argumento posicional suelto con código 1', () => {
    const { exitCode, stderr } = runPilot(['--plan', '--allowlist', '/tmp/x.json', 'extra']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('posicional');
  });

  it('rechaza un argumento posicional antes de los flags con código 1', () => {
    const { exitCode, stderr } = runPilot(['extra', '--plan', '--allowlist', '/tmp/x.json']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('posicional');
  });

  it('no rechaza el valor de --allowlist como posicional', () => {
    // Con MONGO_URI ausente el proceso falla por variables de entorno,
    // no por argumento posicional — el mensaje de error es diferente.
    const { exitCode, stderr } = runPilot(['--plan', '--allowlist', '/tmp/x.json']);
    expect(exitCode).toBe(1);
    expect(stderr).not.toContain('posicional');
  });
});

// ─── --allowlist ausente ──────────────────────────────────────────────────────

describe('--allowlist ausente', () => {
  it('rechaza invocación sin --allowlist con código 1', () => {
    const { exitCode, stderr } = runPilot(['--plan']);
    expect(exitCode).toBe(1);
    expect(stderr).toContain('--allowlist');
  });
});
