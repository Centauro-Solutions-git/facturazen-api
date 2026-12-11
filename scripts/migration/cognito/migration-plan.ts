/**
 * migration-plan.ts — Lógica pura del plan completo de migración.
 *
 * Recibe el universo completo de usuarios validados y produce un FullPlanResult
 * con la elegibilidad de cada registro, sin requerir allowlist.
 *
 * Responsabilidades:
 *   - Clasificar cada usuario como ELIGIBLE, INELIGIBLE o DUPLICATE_EMAIL.
 *   - Detectar duplicados de email sobre el universo completo.
 *   - Generar planId (identificador de ejecución) y planDigest (huella de contenido).
 *
 * No accede a MongoDB, Cognito ni al filesystem.
 * No contiene hashes de contraseñas en ningún output.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { FullPlanEntry, FullPlanResult } from './models.js';
import type { ValidatedUser } from './models.js';
import { findDuplicateEmails } from './utils.js';

/**
 * Calcula el digest determinista del contenido de un plan a partir de sus entradas.
 *
 * Exportada para que loadAndVerifyPlan() pueda verificar la integridad interna
 * del archivo del plan sin depender de buildFullPlan().
 *
 * Orden estable por mongoId. Excluye planId, generatedAt y passwordHash.
 */
export function computePlanDigest(entries: readonly FullPlanEntry[]): string {
  const digestEntries = [...entries]
    .sort((a, b) => a.mongoId.localeCompare(b.mongoId))
    .map((e) => ({
      mongoId: e.mongoId,
      cognitoUsername: e.cognitoUsername,
      normalizedEmail: e.normalizedEmail,
      eligibility: e.eligibility,
      bcryptCost: e.bcryptCost,
    }));
  return createHash('sha256')
    .update(JSON.stringify({ v: 1, entries: digestEntries }), 'utf-8')
    .digest('hex');
}

/**
 * Genera el plan completo de migración a partir del universo validado.
 *
 * @param allValidated Universo completo de usuarios validados de MongoDB.
 * @returns FullPlanResult con elegibilidad, planId y planDigest.
 */
export function buildFullPlan(allValidated: readonly ValidatedUser[]): FullPlanResult {
  const planId = randomUUID();
  const generatedAt = new Date().toISOString();

  // Detectar emails duplicados sobre todos los usuarios con email válido
  const usersWithEmail = allValidated.filter((u) => u.normalizedEmail !== '');
  const duplicateGroups = findDuplicateEmails(
    usersWithEmail.map((u) => ({ mongoId: u.mongoId, normalizedEmail: u.normalizedEmail })),
  );
  const duplicateIds = new Set(duplicateGroups.flatMap((g) => g.mongoIds));

  const entries: FullPlanEntry[] = [];

  for (const user of allValidated) {
    const reasons: string[] = [];
    let eligibility: FullPlanEntry['eligibility'];

    if (user.status !== 'READY') {
      reasons.push(...user.reasons);
      if (reasons.length === 0) reasons.push(`estado de validación: ${user.status}`);
      eligibility = 'INELIGIBLE';
    } else if (duplicateIds.has(user.mongoId)) {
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

  // Huella determinista del contenido del plan.
  // Excluye planId y generatedAt (variables entre ejecuciones).
  // Excluye passwordHash (nunca presente en FullPlanEntry).
  // LIMITACIÓN CONOCIDA: el digest incluye bcryptCost pero no el valor del hash.
  // No detecta una modificación de contraseña que conserve el mismo costo bcrypt.
  // La verificación de integridad byte a byte del hash se realiza en validateCsv().
  const planDigest = computePlanDigest(entries);

  return {
    planId,
    planDigest,
    generatedAt,
    totalUsers: allValidated.length,
    eligible,
    ineligible,
    duplicateEmail,
    entries,
  };
}

/**
 * Verifica que el universo actual de MongoDB sea consistente con el plan aprobado.
 *
 * Recalcula el planDigest sobre los usuarios actuales y lo compara con el
 * digest del plan. Si difieren, algún registro cambió entre planificación
 * y exportación.
 *
 * @returns { consistent: true } si el digest coincide.
 * @returns { consistent: false, reason } si hay discrepancia.
 */
export function verifyPlanConsistency(
  currentValidated: readonly ValidatedUser[],
  approvedPlanDigest: string,
): { consistent: true } | { consistent: false; reason: string } {
  const currentPlan = buildFullPlan(currentValidated);
  if (currentPlan.planDigest === approvedPlanDigest) {
    return { consistent: true };
  }
  return {
    consistent: false,
    reason:
      'El estado actual de MongoDB difiere del plan aprobado. ' +
      'Algún registro fue modificado entre la planificación y la exportación. ' +
      'Genere un nuevo plan antes de exportar.',
  };
}
