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
 *     Verifica que el User Pool ID tenga el prefijo de región correcto y que
 *     no coincida con ningún patrón de User Pool PROD conocido.
 *     No realiza llamadas AWS — solo validación estructural.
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

// ─── Verificación estructural del User Pool DEV ───────────────────────────────

export type VerifyCognitoDevTargetResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: string };

/**
 * Verifica que el User Pool ID tenga la estructura esperada para DEV.
 *
 * Comprobaciones estructurales (sin llamadas AWS):
 *   - El ID tiene el formato <region>_<AlphaNum> (ej. us-west-2_pIZfZtFpx).
 *   - El prefijo de región coincide con config.region.
 *   - El ID no coincide con patrones de User Pool PROD conocidos.
 *
 * Limitación conocida: esta función no puede verificar que el User Pool
 * exista realmente en AWS ni que corresponda al ambiente DEV de Factura Zen.
 * La verificación definitiva requiere una llamada AWS de solo lectura
 * (DescribeUserPool) que se realiza en el flujo operativo real.
 *
 * @param config Configuración validada por parseCognitoConfig.
 */
export function verifyCognitoDevTarget(config: CognitoConfig): VerifyCognitoDevTargetResult {
  const { userPoolId, region } = config;

  // Formato: <region>_<AlphaNum> (sin espacios, sin caracteres especiales)
  const USER_POOL_ID_REGEX = /^[a-z0-9-]+_[A-Za-z0-9]+$/;
  if (!USER_POOL_ID_REGEX.test(userPoolId)) {
    return {
      ok: false,
      reason:
        'COGNITO_USER_POOL_ID no tiene el formato esperado (<región>_<AlphaNum>). ' +
        'Verifique la configuración.',
    };
  }

  // El prefijo de región debe coincidir con COGNITO_REGION
  const regionPrefix = userPoolId.split('_')[0];
  if (regionPrefix !== region) {
    return {
      ok: false,
      reason:
        `El User Pool ID tiene prefijo de región "${regionPrefix}" ` +
        `pero COGNITO_REGION es "${region}". ` +
        'Verifique que la configuración apunte al ambiente correcto.',
    };
  }

  // Bloqueo explícito de patrones PROD conocidos.
  // Esta lista se extiende cuando se conozcan los IDs de PROD.
  // El bloqueo es por prefijo de sufijo para no exponer IDs completos en código.
  const PROD_POOL_SUFFIXES: readonly string[] = [
    // Agregar sufijos de User Pools PROD cuando se conozcan.
    // Ejemplo: 'AbCdEfGhI' para us-west-2_AbCdEfGhI
  ];

  const suffix = userPoolId.split('_')[1] ?? '';
  if (PROD_POOL_SUFFIXES.includes(suffix)) {
    return {
      ok: false,
      reason:
        'El User Pool ID configurado corresponde a un ambiente PROD. ' +
        'Esta operación solo está autorizada para DEV.',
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
