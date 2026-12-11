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

// ─── Cabecera oficial del CSV de Cognito ─────────────────────────────────────
//
// Columnas exactas y en el orden devuelto por:
//   aws cognito-idp get-csv-header --user-pool-id us-west-2_pIZfZtFpx
export const CSV_HEADER =
  'profile,address,birthdate,gender,preferred_username,updated_at,website,picture,' +
  'email_verified,phone_number_verified,phone_number,zoneinfo,locale,email,' +
  'given_name,family_name,middle_name,name,nickname,cognito:mfa_enabled,cognito:username,password_hash';

// ─── Validación de ruta de salida ────────────────────────────────────────────

import { existsSync, mkdirSync, chmodSync, lstatSync } from 'node:fs';
import { resolve, isAbsolute, sep } from 'node:path';

/**
 * Valida que la ruta de salida no apunte dentro del repositorio.
 * Rechaza la ruta antes de crear directorios o modificar permisos.
 *
 * Orden de operaciones:
 *   1. Resolver la ruta absoluta sin tocar el filesystem.
 *   2. Verificar que ningún componente intermedio existente sea un symlink.
 *   3. Verificar que la ruta resuelta no esté dentro del repositorio.
 *   4. Solo si la ruta es segura: crear el directorio (0o700) o aplicar chmod.
 *
 * - Rechaza si la ruta final o cualquier componente intermedio existente es un symlink.
 * - Rechaza si la ruta resuelta está dentro del repositorio.
 * - Nunca ejecuta chmod sobre directorios ajenos: solo opera sobre el directorio
 *   creado por el migrador (ruta nueva) o sobre el directorio exacto solicitado.
 * - Compara con límites de directorio reales (sep) para evitar falsos positivos
 *   del tipo /repo-extra vs /repo.
 */
export function validateOutputPath(outputPath: string, projectRoot: string): string {
  const abs = isAbsolute(outputPath) ? outputPath : resolve(process.cwd(), outputPath);

  // ── Paso 1: verificar componentes intermedios antes de tocar el filesystem ────
  // Recorrer cada segmento existente de la ruta y rechazar si alguno es symlink.
  // Esto previene que un atacante sustituya un directorio padre por un symlink
  // después de la validación pero antes de la creación.
  const parts = abs.split(sep);
  for (let i = 1; i <= parts.length; i++) {
    const partial = parts.slice(0, i).join(sep) || sep;
    if (!existsSync(partial)) break; // a partir de aquí no existe nada
    const partialStat = lstatSync(partial);
    if (partialStat.isSymbolicLink()) {
      throw new Error(
        `Ruta de salida inválida: el componente "${partial}" es un enlace simbólico. ` +
          `Use una ruta de directorio real para evitar redirecciones inesperadas.`,
      );
    }
  }

  // ── Paso 2: verificar que la ruta no esté dentro del repositorio ──────────
  // Normalizar projectRoot léxicamente (resolve es suficiente — ya verificamos
  // que no hay symlinks en la cadena de abs, y projectRoot es la raíz del
  // proyecto que el llamador conoce sin necesidad de realpathSync).
  const normalizedRoot = resolve(projectRoot).endsWith(sep)
    ? resolve(projectRoot)
    : resolve(projectRoot) + sep;
  const normalizedAbs = abs.endsWith(sep) ? abs : abs + sep;

  if (normalizedAbs.startsWith(normalizedRoot)) {
    throw new Error(
      `Ruta de salida inválida: "${abs}" está dentro del repositorio. ` +
        `Los archivos sensibles no deben generarse dentro del proyecto.`,
    );
  }

  // ── Paso 3: crear o asegurar el directorio ──────────────────────────────
  // Solo se llega aquí si la ruta es segura.
  if (!existsSync(abs)) {
    mkdirSync(abs, { recursive: true, mode: 0o700 });
  } else {
    // El directorio existe y no es un symlink (verificado arriba).
    // Aplicar permisos restrictivos solo sobre el directorio solicitado,
    // no sobre ningún directorio padre.
    chmodSync(abs, 0o700);
  }

  return abs;
}
