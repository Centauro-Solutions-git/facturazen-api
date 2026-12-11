/**
 * cognito-config.test.ts — Pruebas unitarias de validación de configuración Cognito DEV.
 *
 * Cubre:
 *   - Configuración DEV válida (User Pool ID exacto).
 *   - Otro User Pool de la misma región rechazado.
 *   - Región incorrecta rechazada.
 *   - Variables de entorno faltantes.
 *   - summarizeCognitoConfig no expone el ID completo.
 */
import { describe, expect, it } from 'vitest';
import {
  parseCognitoConfig,
  verifyCognitoDevTarget,
  summarizeCognitoConfig,
  COGNITO_DEV_USER_POOL_ID,
  COGNITO_DEV_REGION,
} from '../../scripts/migration/cognito/cognito-config.js';

const VALID_ENV = {
  COGNITO_USER_POOL_ID: COGNITO_DEV_USER_POOL_ID,
  COGNITO_REGION: COGNITO_DEV_REGION,
};

// ─── parseCognitoConfig ───────────────────────────────────────────────────────

describe('parseCognitoConfig — configuración válida', () => {
  it('retorna ok=true con configuración DEV completa', () => {
    const result = parseCognitoConfig(VALID_ENV);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.userPoolId).toBe(COGNITO_DEV_USER_POOL_ID);
    expect(result.config.region).toBe(COGNITO_DEV_REGION);
  });

  it('elimina espacios en blanco de los valores', () => {
    const result = parseCognitoConfig({
      COGNITO_USER_POOL_ID: `  ${COGNITO_DEV_USER_POOL_ID}  `,
      COGNITO_REGION: `  ${COGNITO_DEV_REGION}  `,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.config.userPoolId).toBe(COGNITO_DEV_USER_POOL_ID);
    expect(result.config.region).toBe(COGNITO_DEV_REGION);
  });
});

describe('parseCognitoConfig — COGNITO_USER_POOL_ID faltante', () => {
  it('retorna ok=false cuando COGNITO_USER_POOL_ID no está definido', () => {
    const result = parseCognitoConfig({ COGNITO_REGION: COGNITO_DEV_REGION });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('COGNITO_USER_POOL_ID');
  });

  it('retorna ok=false cuando COGNITO_USER_POOL_ID está vacío', () => {
    const result = parseCognitoConfig({
      COGNITO_USER_POOL_ID: '   ',
      COGNITO_REGION: COGNITO_DEV_REGION,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('COGNITO_USER_POOL_ID');
  });
});

describe('parseCognitoConfig — COGNITO_REGION faltante', () => {
  it('retorna ok=false cuando COGNITO_REGION no está definido', () => {
    const result = parseCognitoConfig({ COGNITO_USER_POOL_ID: COGNITO_DEV_USER_POOL_ID });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('COGNITO_REGION');
  });

  it('retorna ok=false cuando COGNITO_REGION está vacío', () => {
    const result = parseCognitoConfig({
      COGNITO_USER_POOL_ID: COGNITO_DEV_USER_POOL_ID,
      COGNITO_REGION: '',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('COGNITO_REGION');
  });
});

describe('parseCognitoConfig — región incorrecta', () => {
  it('retorna ok=false cuando la región es us-east-1', () => {
    const result = parseCognitoConfig({
      COGNITO_USER_POOL_ID: 'us-east-1_AbCdEfGhI',
      COGNITO_REGION: 'us-east-1',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('us-east-1');
    expect(result.reason).toContain('us-west-2');
  });

  it('retorna ok=false cuando la región es eu-west-1', () => {
    const result = parseCognitoConfig({
      COGNITO_USER_POOL_ID: 'eu-west-1_AbCdEfGhI',
      COGNITO_REGION: 'eu-west-1',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('us-west-2');
  });
});

// ─── verifyCognitoDevTarget ───────────────────────────────────────────────────

describe('verifyCognitoDevTarget — User Pool DEV exacto', () => {
  it('retorna ok=true únicamente para el User Pool DEV autorizado', () => {
    const result = parseCognitoConfig(VALID_ENV);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const verify = verifyCognitoDevTarget(result.config);
    expect(verify.ok).toBe(true);
  });
});

describe('verifyCognitoDevTarget — otro User Pool de la misma región rechazado', () => {
  it('retorna ok=false para un User Pool diferente en us-west-2', () => {
    const verify = verifyCognitoDevTarget({
      userPoolId: 'us-west-2_OtroPoolId',
      region: 'us-west-2',
    });
    expect(verify.ok).toBe(false);
    if (verify.ok) return;
    expect(verify.reason).toContain('User Pool DEV autorizado');
  });

  it('retorna ok=false para us-west-2_XyZ12345 (no es el DEV autorizado)', () => {
    const verify = verifyCognitoDevTarget({
      userPoolId: 'us-west-2_XyZ12345',
      region: 'us-west-2',
    });
    expect(verify.ok).toBe(false);
  });
});

describe('verifyCognitoDevTarget — región incorrecta', () => {
  it('retorna ok=false cuando la región no es us-west-2', () => {
    const verify = verifyCognitoDevTarget({
      userPoolId: COGNITO_DEV_USER_POOL_ID,
      region: 'us-east-1',
    });
    expect(verify.ok).toBe(false);
    if (verify.ok) return;
    expect(verify.reason).toContain('us-east-1');
    expect(verify.reason).toContain(COGNITO_DEV_REGION);
  });

  it('retorna ok=false para eu-west-1 aunque el ID sea el correcto', () => {
    const verify = verifyCognitoDevTarget({
      userPoolId: COGNITO_DEV_USER_POOL_ID,
      region: 'eu-west-1',
    });
    expect(verify.ok).toBe(false);
  });
});

describe('verifyCognitoDevTarget — prefijo de región incorrecto', () => {
  it('retorna ok=false cuando el prefijo del User Pool ID no coincide con la región', () => {
    const verify = verifyCognitoDevTarget({
      userPoolId: 'us-east-1_pIZfZtFpx',
      region: 'us-west-2',
    });
    expect(verify.ok).toBe(false);
  });
});

// ─── summarizeCognitoConfig ───────────────────────────────────────────────────

describe('summarizeCognitoConfig — enmascaramiento del User Pool ID', () => {
  it('no expone el sufijo del User Pool ID en el resumen', () => {
    const result = parseCognitoConfig(VALID_ENV);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const summary = summarizeCognitoConfig(result.config);
    expect(summary).toContain('us-west-2');
    expect(summary).not.toContain('pIZfZtFpx');
    expect(summary).toContain('*');
  });

  it('incluye la región en el resumen', () => {
    const result = parseCognitoConfig(VALID_ENV);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const summary = summarizeCognitoConfig(result.config);
    expect(summary).toContain('región=us-west-2');
  });
});
