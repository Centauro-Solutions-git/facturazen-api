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
  readonly validationStatus: ValidationStatus;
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

// ─── Piloto controlado ───────────────────────────────────────────────────────

/**
 * Estado de elegibilidad de un registro dentro de un lote piloto.
 *
 * ELIGIBLE        — supera todas las validaciones técnicas y no tiene conflictos
 *                   de email. Requiere autorización operativa adicional para exportar.
 * INELIGIBLE      — no cumple las validaciones técnicas (no READY, hash incompatible, etc.)
 * DUPLICATE_EMAIL — el email aparece en más de un registro del universo MongoDB,
 *                   independientemente de si el otro registro está en el lote.
 * NOT_FOUND       — el ObjectId no existe en MongoDB.
 */
export type PilotEligibility = 'ELIGIBLE' | 'INELIGIBLE' | 'DUPLICATE_EMAIL' | 'NOT_FOUND';

/** Entrada del lote piloto con su evaluación de elegibilidad. */
export interface PilotBatchEntry {
  readonly mongoId: string;
  readonly cognitoUsername: string;
  readonly normalizedEmail: string;
  readonly bcryptCost: number | null;
  readonly eligibility: PilotEligibility;
  /** Razones de inelegibilidad. Vacío si ELIGIBLE. */
  readonly reasons: readonly string[];
}

/** Resultado completo del modo plan. */
export interface PilotPlanResult {
  /** Identificador único de esta ejecución del plan. */
  readonly batchId: string;
  /**
   * Huella SHA-256 determinista del contenido del plan.
   *
   * Cubre: mongoIds, emails normalizados, elegibilidad y bcryptCost de cada
   * entrada, ordenadas por mongoId. Versionada con { v: 1 }.
   *
   * Excluye deliberadamente: batchId, generatedAt y passwordHash.
   * Dos ejecuciones sobre el mismo universo y la misma allowlist producen
   * la misma huella, independientemente del momento de ejecución.
   */
  readonly planDigest: string;
  readonly generatedAt: string;
  readonly totalRequested: number;
  readonly eligible: number;
  readonly ineligible: number;
  readonly duplicateEmail: number;
  readonly notFound: number;
  /** Nota fija: la verificación contra Cognito no se ejecuta en 03-A. */
  readonly cognitoCollisionCheck: 'NOT_EXECUTED';
  readonly entries: readonly PilotBatchEntry[];
}
