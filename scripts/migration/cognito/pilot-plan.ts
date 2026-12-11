/**
 * pilot-plan.ts — Lógica pura de planificación del lote piloto.
 *
 * Recibe la allowlist de ObjectIds y el universo completo de usuarios validados
 * de MongoDB, y produce un PilotPlanResult con la elegibilidad de cada registro.
 *
 * Responsabilidades:
 *   - Cruzar la allowlist contra el universo validado.
 *   - Aplicar reglas de elegibilidad técnica (reutiliza ValidatedUser de AUTH-MIG-02).
 *   - Detectar duplicados de email dentro del lote Y contra el universo completo.
 *   - Generar batchId (identificador de ejecución) y planDigest (huella de contenido).
 *
 * No accede a MongoDB, Cognito ni al filesystem.
 * No contiene hashes de contraseñas en ningún output.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { PilotBatchEntry, PilotEligibility, PilotPlanResult } from './models.js';
import type { ValidatedUser } from './models.js';
import { findDuplicateEmails } from './utils.js';

/**
 * Genera el plan del lote piloto.
 *
 * @param allowedIds   ObjectIds autorizados (ya validados por readAllowlist).
 * @param allValidated Universo completo de usuarios validados de MongoDB.
 * @returns PilotPlanResult con elegibilidad, batchId y planDigest.
 */
export function buildPilotPlan(
  allowedIds: readonly string[],
  allValidated: readonly ValidatedUser[],
): PilotPlanResult {
  const batchId = randomUUID();
  const generatedAt = new Date().toISOString();

  // Índice del universo completo por mongoId (minúsculas)
  const universe = new Map<string, ValidatedUser>();
  for (const u of allValidated) {
    universe.set(u.mongoId.toLowerCase(), u);
  }

  // Detectar emails duplicados en el universo completo (no solo en el lote)
  const usersWithEmail = allValidated.filter((u) => u.normalizedEmail !== '');
  const universeDuplicateGroups = findDuplicateEmails(
    usersWithEmail.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
  );
  const universeDuplicateIds = new Set(universeDuplicateGroups.flatMap((g) => g.mongoIds));

  // Evaluar cada ObjectId de la allowlist
  const entries: PilotBatchEntry[] = [];

  for (const rawId of allowedIds) {
    const id = rawId.toLowerCase();
    const user = universe.get(id);

    if (!user) {
      entries.push({
        mongoId: id,
        cognitoUsername: `fz-${id}`,
        normalizedEmail: '',
        bcryptCost: null,
        eligibility: 'NOT_FOUND',
        reasons: ['ObjectId no encontrado en MongoDB'],
      });
      continue;
    }

    const reasons: string[] = [];
    let eligibility: PilotEligibility;

    if (user.status !== 'READY') {
      // Inelegible por validación técnica — incluir razón sin exponer hash
      reasons.push(...user.reasons);
      if (reasons.length === 0) {
        reasons.push(`estado de validación: ${user.status}`);
      }
      eligibility = 'INELIGIBLE';
    } else if (universeDuplicateIds.has(user.mongoId)) {
      // Email duplicado en el universo — bloquear hasta resolver titularidad
      reasons.push(
        'el correo electrónico aparece en más de un registro de MongoDB; ' +
          'se requiere resolución de titularidad antes de migrar',
      );
      eligibility = 'DUPLICATE_EMAIL';
    } else {
      eligibility = 'ELIGIBLE';
    }

    entries.push({
      mongoId: user.mongoId,
      cognitoUsername: user.cognitoUsername,
      normalizedEmail: user.normalizedEmail,
      bcryptCost: user.bcryptCost > 0 ? user.bcryptCost : null,
      eligibility,
      reasons,
    });
  }

  const eligible = entries.filter((e) => e.eligibility === 'ELIGIBLE').length;
  const ineligible = entries.filter((e) => e.eligibility === 'INELIGIBLE').length;
  const duplicateEmail = entries.filter((e) => e.eligibility === 'DUPLICATE_EMAIL').length;
  const notFound = entries.filter((e) => e.eligibility === 'NOT_FOUND').length;

  // Huella determinista del contenido del plan.
  //
  // Propiedades del digest:
  //   - Excluye batchId y generatedAt (variables entre ejecuciones).
  //   - Excluye hashes de contraseñas (nunca presentes en PilotBatchEntry).
  //   - Orden estable: entradas ordenadas por mongoId (independiente del orden de la allowlist).
  //   - Versionado: campo "v" permite detectar cambios de esquema del digest.
  //
  // Dos ejecuciones con la misma allowlist y el mismo estado de MongoDB
  // producen el mismo planDigest, independientemente del batchId o timestamp.
  const digestEntries = [...entries]
    .sort((a, b) => a.mongoId.localeCompare(b.mongoId))
    .map((e) => ({
      mongoId: e.mongoId,
      cognitoUsername: e.cognitoUsername,
      normalizedEmail: e.normalizedEmail,
      eligibility: e.eligibility,
      bcryptCost: e.bcryptCost,
    }));

  const digestInput = JSON.stringify({ v: 1, entries: digestEntries });
  const planDigest = createHash('sha256').update(digestInput, 'utf-8').digest('hex');

  return {
    batchId,
    planDigest,
    generatedAt,
    totalRequested: allowedIds.length,
    eligible,
    ineligible,
    duplicateEmail,
    notFound,
    cognitoCollisionCheck: 'NOT_EXECUTED',
    entries,
  };
}
