/**
 * Reconciliador post-importación: verifica que los usuarios importados
 * existan en Cognito y registra el sub real.
 *
 * La reconciliación es idempotente: ejecutarla múltiples veces sobre el
 * mismo manifest produce el mismo resultado sin efectos secundarios.
 *
 * No modifica datos comerciales ni reemplaza asociaciones existentes
 * sin detectar y reportar el conflicto.
 */
import type {
  MigrationManifestEntry,
  ReconciliationResult,
  ReconciliationStatus,
} from './models.js';

// ─── Interfaz del cliente Cognito (inyectable para pruebas) ──────────────────

export interface CognitoUserInfo {
  readonly username: string;
  readonly sub: string;
  readonly userStatus: string;
}

export interface CognitoClient {
  /** Busca un usuario por username. Retorna null si no existe. */
  getUser(username: string): Promise<CognitoUserInfo | null>;
}

// ─── Registro de asociaciones previas ────────────────────────────────────────

export interface ExistingAssociation {
  readonly cognitoUsername: string;
  readonly cognitoSub: string;
}

// ─── Función principal ───────────────────────────────────────────────────────

export async function reconcileUsers(
  manifest: readonly MigrationManifestEntry[],
  cognitoClient: CognitoClient,
  existingAssociations: ReadonlyMap<string, ExistingAssociation>,
): Promise<readonly ReconciliationResult[]> {
  // Solo reconciliar entradas que fueron exportadas
  const exported = manifest.filter((e) => e.exportedAt !== null);

  const results: ReconciliationResult[] = [];

  for (const entry of exported) {
    results.push(await reconcileEntry(entry, cognitoClient, existingAssociations));
  }

  return results;
}

async function reconcileEntry(
  entry: MigrationManifestEntry,
  cognitoClient: CognitoClient,
  existingAssociations: ReadonlyMap<string, ExistingAssociation>,
): Promise<ReconciliationResult> {
  const existing = existingAssociations.get(entry.mongoId);

  let cognitoInfo: CognitoUserInfo | null;
  try {
    cognitoInfo = await cognitoClient.getUser(entry.cognitoUsername);
  } catch (err) {
    return {
      mongoId: entry.mongoId,
      cognitoUsername: entry.cognitoUsername,
      status: 'ERROR',
      cognitoSub: existing?.cognitoSub ?? null,
      cognitoUserStatus: null,
      reason: err instanceof Error ? err.message : 'error desconocido al consultar Cognito',
    };
  }

  if (!cognitoInfo) {
    return {
      mongoId: entry.mongoId,
      cognitoUsername: entry.cognitoUsername,
      status: 'MISSING',
      cognitoSub: null,
      cognitoUserStatus: null,
      reason: 'usuario no encontrado en Cognito',
    };
  }

  // Si ya existe una asociación previa, verificar que el sub coincida
  if (existing) {
    if (existing.cognitoSub !== cognitoInfo.sub) {
      return {
        mongoId: entry.mongoId,
        cognitoUsername: entry.cognitoUsername,
        status: 'CONFLICT',
        cognitoSub: cognitoInfo.sub,
        cognitoUserStatus: cognitoInfo.userStatus,
        reason: `sub en Cognito (${cognitoInfo.sub}) difiere del registrado (${existing.cognitoSub})`,
      };
    }
    return {
      mongoId: entry.mongoId,
      cognitoUsername: entry.cognitoUsername,
      status: 'ALREADY_RECONCILED',
      cognitoSub: cognitoInfo.sub,
      cognitoUserStatus: cognitoInfo.userStatus,
      reason: null,
    };
  }

  return {
    mongoId: entry.mongoId,
    cognitoUsername: entry.cognitoUsername,
    status: 'CONFIRMED',
    cognitoSub: cognitoInfo.sub,
    cognitoUserStatus: cognitoInfo.userStatus,
    reason: null,
  };
}

// ─── Resumen de reconciliación ────────────────────────────────────────────────

export interface ReconciliationSummary {
  readonly total: number;
  readonly confirmed: number;
  readonly missing: number;
  readonly conflict: number;
  readonly alreadyReconciled: number;
  readonly errors: number;
}

export function summarizeReconciliation(
  results: readonly ReconciliationResult[],
): ReconciliationSummary {
  return {
    total: results.length,
    confirmed: count(results, 'CONFIRMED'),
    missing: count(results, 'MISSING'),
    conflict: count(results, 'CONFLICT'),
    alreadyReconciled: count(results, 'ALREADY_RECONCILED'),
    errors: count(results, 'ERROR'),
  };
}

function count(results: readonly ReconciliationResult[], status: ReconciliationStatus): number {
  return results.filter((r) => r.status === status).length;
}
