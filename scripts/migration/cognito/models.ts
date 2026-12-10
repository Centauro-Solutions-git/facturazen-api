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
  readonly status: boolean | null | undefined;
  readonly name?: string | null;
  readonly identification?: string | null;
}

// ─── Clasificación de validación ────────────────────────────────────────────

export type ValidationStatus =
  | 'READY'
  | 'INVALID_EMAIL'
  | 'UNSUPPORTED_HASH'
  | 'INCOMPLETE_RECORD'
  | 'REQUIRES_REVIEW';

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
