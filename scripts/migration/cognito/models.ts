/**
 * Modelos de datos para el migrador MongoDB → Amazon Cognito.
 *
 * Estos tipos son exclusivos del migrador y no forman parte del dominio
 * tributario ni del bundle de CalculatorFunction.
 */

// ─── Registro MongoDB (solo lectura) ────────────────────────────────────────

/** Representación mínima de un documento users de MongoDB. */
export interface MongoUser {
  readonly _id: string; // ObjectId como string hexadecimal (24 chars)
  readonly email: string | null | undefined;
  readonly password: string | null | undefined;
  /**
   * Estado del usuario en MongoDB.
   * true  = activo
   * false = inactivo — no se migra automáticamente
   * null / undefined = campo ausente — requiere revisión
   */
  readonly active: boolean | null | undefined;
  readonly name?: string | null;
  readonly identification?: string | null;
}

// ─── Clasificación de validación ────────────────────────────────────────────

export type ValidationStatus =
  'READY' | 'INVALID_EMAIL' | 'UNSUPPORTED_HASH' | 'INCOMPLETE_RECORD' | 'REQUIRES_REVIEW';

export interface ValidatedUser {
  readonly mongoId: string;
  readonly cognitoUsername: string; // fz-<objectId hex>
  readonly email: string;
  readonly normalizedEmail: string;
  readonly passwordHash: string;
  readonly bcryptCost: number;
  readonly status: ValidationStatus;
  readonly reasons: readonly string[];
}

// ─── Manifest de migración (sin hashes) ─────────────────────────────────────

export interface MigrationManifestEntry {
  readonly mongoId: string;
  readonly cognitoUsername: string;
  readonly normalizedEmail: string;
  /**
   * Clasificación de exportación del registro.
   * Extiende ValidationStatus con dos categorías adicionales:
   *   DUPLICATE_EMAIL — usuario READY excluido por email duplicado.
   *   NOT_APPROVED    — usuario READY excluido por no estar en el lote aprobado.
   */
  readonly validationStatus: ValidationStatus | 'DUPLICATE_EMAIL' | 'NOT_APPROVED';
  readonly bcryptCost: number | null;
  readonly exportedAt: string | null; // ISO 8601, null si no exportado
}

// ─── Resultado de reconciliación ────────────────────────────────────────────

export type ReconciliationStatus =
  | 'CONFIRMED' // username existe en Cognito, sub registrado
  | 'MISSING' // username no encontrado en Cognito
  | 'CONFLICT' // sub en Cognito difiere del registrado
  | 'ALREADY_RECONCILED' // sub ya registrado, coincide
  | 'ERROR'; // error al consultar Cognito

export interface ReconciliationResult {
  readonly mongoId: string;
  readonly cognitoUsername: string;
  readonly status: ReconciliationStatus;
  readonly cognitoSub: string | null;
  readonly cognitoUserStatus: string | null;
  readonly reason: string | null;
}

// ─── Reporte agregado (sin datos sensibles) ──────────────────────────────────

export interface MigrationReport {
  readonly generatedAt: string;
  readonly totalRecords: number;
  readonly ready: number;
  readonly invalidEmail: number;
  readonly unsupportedHash: number;
  readonly incompleteRecord: number;
  readonly requiresReview: number;
  readonly duplicateEmailGroups: number;
  readonly duplicateEmailRecords: number;
  readonly bcryptCost10: number;
  readonly bcryptCost12: number;
}

// ─── Archivo de aprobación operativa ───────────────────────────────────────

/**
 * Registro de aprobación explícita de un lote de exportación.
 *
 * Escrito por el operador (o herramienta de autorización) con permisos 0o600
 * fuera del repositorio. Vincula el subconjunto aprobado al planDigest del
 * plan técnico verificado.
 *
 * authorizeAndExport() lo carga y verifica antes de exportar:
 *   - planDigest debe coincidir con el del plan cargado desde disco.
 *   - approvedMongoIds debe ser un subconjunto no vacío de ELIGIBLE.
 *   - approvedBy y approvedAt deben ser strings no vacíos.
 */
export interface ApprovalFile {
  readonly planDigest: string;
  readonly approvedMongoIds: readonly string[];
  /**
   * Identificador declarativo del operador que aprueba el lote.
   *
   * Es una declaración de responsabilidad, no una credencial autenticada.
   * No reemplaza controles de acceso al sistema de archivos (0o600) ni
   * la revisión manual del plan antes de crear este archivo.
   * Para DEV: el operador escribe su nombre o alias manualmente.
   */
  readonly approvedBy: string;
  readonly approvedAt: string; // ISO 8601
}

// ─── Manifest privado de exportación ───────────────────────────────────────────────────────

/**
 * Manifest privado generado junto al CSV de exportación.
 *
 * Almacena el SHA-256 del CSV y los identificadores del lote aprobado.
 * Se escribe con permisos 0o600 en el mismo directorio que el CSV.
 * No contiene hashes de contraseñas.
 */
export interface ExportManifest {
  readonly exportedAt: string;
  readonly planId: string;
  readonly planDigest: string;
  readonly csvPath: string;
  readonly csvSha256: string;
  readonly exportedCount: number;
  readonly approvedMongoIds: readonly string[];
}

// ─── Atestación de verificación de email ──────────────────────────────────

/**
 * Atestación operativa explícita de que un email fue verificado por su titular.
 *
 * Permite marcar email_verified=TRUE en el CSV de importación Cognito.
 * Sin esta atestación, el exportador no puede generar email_verified=TRUE.
 *
 * Controles de integridad:
 *   - mongoId y normalizedEmail deben coincidir con la entrada del plan.
 *   - planDigest debe coincidir con el del plan aprobado en uso.
 *   - attestedBy es declarativo (trazabilidad operativa, no credencial).
 *
 * Vinculación: una atestación es válida únicamente para el mongoId,
 * normalizedEmail y planDigest exactos que declara. No puede reutilizarse
 * con otra identidad, email o plan.
 */
export interface EmailVerificationAttestation {
  /** mongoId del usuario en MongoDB. */
  readonly mongoId: string;
  /** Email normalizado (lowercase) del usuario, tal como aparece en el plan. */
  readonly normalizedEmail: string;
  /** planDigest del plan aprobado al que está vinculada esta atestación. */
  readonly planDigest: string;
  /** Identificador declarativo del operador que atestigua la verificación. */
  readonly attestedBy: string;
  /** Fecha y hora de la atestación (ISO 8601). */
  readonly attestedAt: string;
}

// ─── Archivo de atestaciones de verificación de email ───────────────────────

/**
 * Archivo privado de atestaciones de verificación de email.
 *
 * Escrito por el operador (o herramienta de atestación) con permisos 0o600
 * fuera del repositorio. Vincula cada atestación al planDigest del plan
 * aprobado en uso.
 *
 * loadAndVerifyAttestations() lo carga y verifica antes de exportar:
 *   - planDigest debe coincidir con el del plan aprobado.
 *   - Cada atestación debe tener mongoId, normalizedEmail, attestedBy y
 *     attestedAt no vacíos.
 *   - Cada mongoId declarado debe existir en el plan con eligibility=ELIGIBLE.
 *   - attestedBy y attestedAt son declarativos (trazabilidad operativa).
 *
 * La simple existencia del archivo no constituye prueba de verificación.
 * El operador es responsable de que cada atestación refleje una verificación
 * real del email por su titular antes de escribir este archivo.
 */
export interface AttestationFile {
  /** planDigest del plan aprobado al que están vinculadas estas atestaciones. */
  readonly planDigest: string;
  /** Lista de atestaciones individuales. */
  readonly attestations: readonly EmailVerificationAttestation[];
  /**
   * Identificador declarativo del operador que emite el archivo.
   * Trazabilidad operativa — no es una credencial autenticada.
   */
  readonly issuedBy: string;
  /** Fecha y hora de emisión del archivo (ISO 8601). */
  readonly issuedAt: string;
}

// ─── Archivo de plan aprobado (fuente de autorización) ────────────────────

/**
 * Formato del archivo JSON que persiste un FullPlanResult aprobado en disco.
 *
 * Se escribe con permisos 0o600 fuera del repositorio.
 * Se usa como fuente de autorización en el flujo de exportación:
 *   1. Se carga desde disco.
 *   2. Se verifica que planDigest coincida con el digest recalculado.
 *   3. Se comprueba que approvedMongoIds ⊆ ELIGIBLE del plan.
 *
 * No contiene passwordHash.
 */
export interface ApprovedPlanFile {
  readonly planId: string;
  readonly planDigest: string;
  readonly generatedAt: string;
  readonly totalUsers: number;
  readonly eligible: number;
  readonly ineligible: number;
  readonly duplicateEmail: number;
  readonly entries: readonly FullPlanEntry[];
}

// ─── Plan completo (sin allowlist) ─────────────────────────────────────────

/**
 * Entrada del plan completo con su evaluación de elegibilidad.
 * No contiene passwordHash.
 */
export interface FullPlanEntry {
  readonly mongoId: string;
  readonly cognitoUsername: string;
  readonly normalizedEmail: string;
  readonly bcryptCost: number | null;
  readonly eligibility: 'ELIGIBLE' | 'INELIGIBLE' | 'DUPLICATE_EMAIL';
  readonly reasons: readonly string[];
}

/**
 * Resultado del plan completo.
 *
 * planDigest: SHA-256 determinista sobre mongoIds, emails normalizados,
 * elegibilidad y bcryptCost de cada entrada, ordenadas por mongoId.
 * Excluye planId, generatedAt y passwordHash.
 * Permite detectar cambios en MongoDB entre planificación y exportación.
 */
export interface FullPlanResult {
  readonly planId: string;
  readonly planDigest: string;
  readonly generatedAt: string;
  readonly totalUsers: number;
  readonly eligible: number;
  readonly ineligible: number;
  readonly duplicateEmail: number;
  readonly entries: readonly FullPlanEntry[];
}
