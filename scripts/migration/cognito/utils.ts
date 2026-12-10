/**
 * Utilidades compartidas del migrador MongoDB → Amazon Cognito.
 *
 * Funciones puras sin efectos secundarios ni dependencias de AWS o MongoDB.
 */

// ─── Modelo de identidad ─────────────────────────────────────────────────────

const OBJECT_ID_REGEX = /^[0-9a-f]{24}$/i;

/**
 * Genera el username Cognito determinista a partir del ObjectId de MongoDB.
 * Formato: fz-<objectId hex en minúsculas>
 *
 * El formato es estable: el mismo ObjectId siempre produce el mismo username.
 */
export function buildCognitoUsername(mongoId: string): string {
  return `fz-${mongoId.toLowerCase()}`;
}

/** Verifica que un string sea un ObjectId MongoDB válido (24 hex chars). */
export function isValidObjectId(id: string): boolean {
  return OBJECT_ID_REGEX.test(id);
}

// ─── Validación de email ─────────────────────────────────────────────────────

// RFC 5322 simplificado — suficiente para detectar formatos claramente inválidos
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email) && email.length <= 320;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// ─── Validación de hash bcrypt ───────────────────────────────────────────────

// Cognito acepta $2a$ con costo 10 o 12 (verificado en PoC)
const BCRYPT_2A_REGEX = /^\$2a\$(\d{2})\$[./A-Za-z0-9]{53}$/;
const ALLOWED_COSTS = new Set([10, 12]);

export interface BcryptAnalysis {
  readonly compatible: boolean;
  readonly cost: number | null;
  readonly reason: string | null;
}

export function analyzeBcryptHash(hash: string): BcryptAnalysis {
  const match = BCRYPT_2A_REGEX.exec(hash);
  if (!match) {
    return {
      compatible: false,
      cost: null,
      reason: `formato no reconocido (longitud ${hash.length})`,
    };
  }
  const cost = parseInt(match[1] ?? '0', 10);
  if (!ALLOWED_COSTS.has(cost)) {
    return { compatible: false, cost, reason: `costo ${cost} no permitido` };
  }
  return { compatible: true, cost, reason: null };
}

// ─── Escape CSV ──────────────────────────────────────────────────────────────

/**
 * Escapa un valor para inclusión segura en CSV.
 *
 * - Envuelve en comillas dobles si contiene coma, comilla doble, salto de línea
 *   o retorno de carro.
 * - Duplica las comillas dobles internas.
 * - Prefija con comilla simple valores que inicien con =, +, -, @ para prevenir
 *   CSV injection.
 */
export function escapeCsvValue(value: string): string {
  // Prevenir CSV injection
  const sanitized = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

// ─── Detección de duplicados por email ───────────────────────────────────────

export interface DuplicateEmailGroup {
  readonly normalizedEmail: string;
  readonly mongoIds: readonly string[];
}

export function findDuplicateEmails(
  users: ReadonlyArray<{ mongoId: string; normalizedEmail: string }>,
): DuplicateEmailGroup[] {
  const groups = new Map<string, string[]>();
  for (const u of users) {
    const existing = groups.get(u.normalizedEmail) ?? [];
    existing.push(u.mongoId);
    groups.set(u.normalizedEmail, existing);
  }
  return Array.from(groups.entries())
    .filter(([, ids]) => ids.length > 1)
    .map(([email, ids]) => ({ normalizedEmail: email, mongoIds: ids }));
}

// ─── Validación de ruta de salida ────────────────────────────────────────────

import { realpathSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, isAbsolute, sep } from 'node:path';

/**
 * Valida que la ruta de salida no apunte dentro del repositorio.
 *
 * - Resuelve rutas relativas desde cwd.
 * - Resuelve enlaces simbólicos con realpathSync cuando el directorio existe.
 * - Compara con límites de directorio reales (sep) para evitar falsos positivos
 *   del tipo /repo-extra vs /repo.
 * - Crea el directorio si no existe.
 * - Lanza si la ruta resuelta está dentro del repositorio.
 */
export function validateOutputPath(outputPath: string, projectRoot: string): string {
  const abs = isAbsolute(outputPath) ? outputPath : resolve(process.cwd(), outputPath);

  // Crear directorio si no existe (necesario para realpathSync)
  if (!existsSync(abs)) {
    mkdirSync(abs, { recursive: true });
  }

  // Resolver symlinks en ambas rutas
  const realAbs = realpathSync(abs);
  const realRoot = realpathSync(resolve(projectRoot));

  // Comparar con separador para evitar /repo-extra ⊃ /repo
  const normalizedAbs = realAbs.endsWith(sep) ? realAbs : realAbs + sep;
  const normalizedRoot = realRoot.endsWith(sep) ? realRoot : realRoot + sep;

  if (normalizedAbs.startsWith(normalizedRoot)) {
    throw new Error(
      `Ruta de salida inválida: "${realAbs}" está dentro del repositorio. ` +
        `Los archivos sensibles no deben generarse dentro del proyecto.`,
    );
  }
  return realAbs;
}
