/**
 * cognito-config.ts — Validación de configuración Cognito DEV para el migrador.
 *
 * Verifica que la configuración apunte exclusivamente al User Pool DEV previsto
 * y a la región us-west-2. No crea usuarios ni Import Jobs. No accede a PROD.
 *
 * Funciones exportadas:
 *
 *   parseCognitoConfig(env)
 *     Lee y valida las variables de entorno de Cognito. Retorna ok=false si
 *     falta alguna variable obligatoria o si la región no es us-west-2.
 *
 *   verifyCognitoDevTarget(config)
 *     Verifica que el User Pool ID sea exactamente el autorizado para DEV
 *     (COGNITO_DEV_USER_POOL_ID). Rechaza cualquier otro identificador,
 *     incluso dentro de us-west-2. No realiza llamadas AWS.
 *
 * Variables de entorno requeridas:
 *   COGNITO_USER_POOL_ID   ID del User Pool DEV (us-west-2_pIZfZtFpx)
 *   COGNITO_REGION         Región AWS (debe ser us-west-2)
 *
 * Restricciones:
 *   - No accede a AWS en ninguna función de este módulo.
 *   - No crea ni modifica recursos Cognito.
 *   - No registra el User Pool ID completo en logs de error.
 */

// ─── Configuración Cognito DEV ────────────────────────────────────────────────

export interface CognitoConfig {
  readonly userPoolId: string;
  readonly region: string;
}

export type ParseCognitoConfigResult =
  | { readonly ok: true; readonly config: CognitoConfig }
  | { readonly ok: false; readonly reason: string };

/**
 * Lee y valida las variables de entorno de Cognito DEV.
 *
 * Verifica:
 *   - COGNITO_USER_POOL_ID está presente y no vacío.
 *   - COGNITO_REGION está presente y es exactamente "us-west-2".
 *
 * @param env Variables de entorno (process.env o inyección para tests).
 */
export function parseCognitoConfig(
  env: Readonly<Record<string, string | undefined>>,
): ParseCognitoConfigResult {
  const userPoolId = env['COGNITO_USER_POOL_ID'];
  const region = env['COGNITO_REGION'];

  if (!userPoolId || !userPoolId.trim()) {
    return {
      ok: false,
      reason:
        'Variable de entorno COGNITO_USER_POOL_ID no configurada. ' +
        'Ejemplo DEV: us-west-2_pIZfZtFpx',
    };
  }

  if (!region || !region.trim()) {
    return {
      ok: false,
      reason: 'Variable de entorno COGNITO_REGION no configurada. ' + 'Valor requerido: us-west-2',
    };
  }

  if (region.trim() !== 'us-west-2') {
    return {
      ok: false,
      reason:
        `COGNITO_REGION="${region.trim()}" no es la región DEV autorizada. ` +
        'Solo se permite us-west-2 para esta operación.',
    };
  }

  return {
    ok: true,
    config: {
      userPoolId: userPoolId.trim(),
      region: region.trim(),
    },
  };
}

// ─── Identificador autorizado del User Pool DEV ──────────────────────────────

/**
 * Único User Pool ID autorizado para operaciones de migración DEV.
 * Exportado para que las pruebas puedan verificar el valor exacto.
 */
export const COGNITO_DEV_USER_POOL_ID = 'us-west-2_pIZfZtFpx';
export const COGNITO_DEV_REGION = 'us-west-2';

// ─── Verificación exacta del User Pool DEV ────────────────────────────────────

export type VerifyCognitoDevTargetResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Verifica que el User Pool ID sea exactamente el autorizado para DEV.
 *
 * Acepta únicamente COGNITO_DEV_USER_POOL_ID (us-west-2_pIZfZtFpx).
 * Rechaza cualquier otro identificador, incluso dentro de us-west-2.
 * No realiza llamadas AWS.
 *
 * @param config Configuración validada por parseCognitoConfig.
 */
export function verifyCognitoDevTarget(config: CognitoConfig): VerifyCognitoDevTargetResult {
  const { userPoolId, region } = config;

  if (region !== COGNITO_DEV_REGION) {
    return {
      ok: false,
      reason: `La región "${region}" no es la región DEV autorizada (${COGNITO_DEV_REGION}).`,
    };
  }

  if (userPoolId !== COGNITO_DEV_USER_POOL_ID) {
    return {
      ok: false,
      reason:
        'COGNITO_USER_POOL_ID no corresponde al User Pool DEV autorizado. ' +
        'Solo se permite el User Pool DEV de Factura Zen para esta operación.',
    };
  }

  return { ok: true };
}

// ─── Resumen de configuración (sin datos sensibles) ───────────────────────────

/**
 * Genera un resumen de la configuración Cognito para logging.
 * Enmascara el sufijo del User Pool ID para no exponerlo en logs.
 */
export function summarizeCognitoConfig(config: CognitoConfig): string {
  const parts = config.userPoolId.split('_');
  const maskedId =
    parts.length === 2 ? `${parts[0]}_${'*'.repeat((parts[1] ?? '').length)}` : '<id-enmascarado>';
  return `región=${config.region} userPoolId=${maskedId}`;
}
