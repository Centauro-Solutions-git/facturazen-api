/**
 * pilot-allowlist.ts — Lectura y validación del archivo allowlist del piloto.
 *
 * El archivo allowlist es un JSON privado fuera del repositorio que contiene
 * los ObjectIds de MongoDB autorizados para el lote piloto.
 *
 * Formato esperado:
 *   { "objectIds": ["<24 hex chars>", ...] }
 *
 * Restricciones:
 *   - Permisos del archivo: 0o600 (rechaza si son más permisivos).
 *   - Máximo MAX_PILOT_BATCH_SIZE ObjectIds.
 *   - Sin duplicados.
 *   - Todos deben ser ObjectIds válidos (24 hex chars).
 *   - No imprime ObjectIds en logs de error generales.
 */
import { readFileSync, statSync, lstatSync } from 'node:fs';
import { sep } from 'node:path';
import { isValidObjectId } from './utils.js';

export const MAX_PILOT_BATCH_SIZE = 5;

export interface AllowlistFile {
  readonly objectIds: readonly string[];
}

export interface AllowlistValidationError {
  readonly code:
    | 'FILE_NOT_FOUND'
    | 'SYMLINK_REJECTED'
    | 'NOT_REGULAR_FILE'
    | 'PERMISSIONS_TOO_OPEN'
    | 'INVALID_JSON'
    | 'INVALID_SCHEMA'
    | 'EMPTY_LIST'
    | 'BATCH_TOO_LARGE'
    | 'INVALID_OBJECT_ID'
    | 'DUPLICATE_OBJECT_ID';
  readonly message: string;
}

export type AllowlistResult =
  | { readonly ok: true; readonly objectIds: readonly string[] }
  | { readonly ok: false; readonly error: AllowlistValidationError };

/**
 * Lee y valida el archivo allowlist.
 *
 * No lanza excepciones: retorna un resultado discriminado.
 * No imprime ObjectIds inválidos en el mensaje de error.
 */
export function readAllowlist(filePath: string): AllowlistResult {
  // ── Verificar componentes intermedios de la ruta ──────────────────────────
  // Recorrer cada segmento existente y rechazar si alguno es symlink.
  // Previene que un directorio padre sea sustituido por un symlink.
  const parts = filePath.split(sep);
  for (let i = 1; i <= parts.length; i++) {
    const partial = parts.slice(0, i).join(sep) || sep;
    try {
      if (lstatSync(partial).isSymbolicLink()) {
        return {
          ok: false,
          error: {
            code: 'SYMLINK_REJECTED',
            message: `Componente de ruta es un enlace simbólico. Use una ruta de archivo real.`,
          },
        };
      }
    } catch {
      break; // a partir de aquí no existe nada
    }
  }

  // ── Verificar que el archivo en sí no sea symlink ─────────────────────────
  let lstats: ReturnType<typeof lstatSync>;
  try {
    lstats = lstatSync(filePath);
  } catch {
    return {
      ok: false,
      error: { code: 'FILE_NOT_FOUND', message: `Archivo allowlist no encontrado.` },
    };
  }

  if (lstats.isSymbolicLink()) {
    return {
      ok: false,
      error: {
        code: 'SYMLINK_REJECTED',
        message: `El archivo allowlist es un enlace simbólico. Use una ruta de archivo real.`,
      },
    };
  }

  // ── Exigir archivo regular ────────────────────────────────────────────────
  // Rechaza FIFOs, sockets, dispositivos de bloque/carácter y cualquier
  // entrada especial que no sea un archivo regular.
  if (!lstats.isFile()) {
    return {
      ok: false,
      error: {
        code: 'NOT_REGULAR_FILE',
        message: `El archivo allowlist no es un archivo regular (FIFO, socket u otro tipo especial).`,
      },
    };
  }

  // ── Verificar permisos restrictivos (0o600) ───────────────────────────────
  // En sistemas Unix, el modo incluye el tipo de archivo en los bits altos.
  // Enmascarar con 0o777 para obtener solo los bits de permisos.
  const mode = lstats.mode & 0o777;
  if (mode !== 0o600) {
    return {
      ok: false,
      error: {
        code: 'PERMISSIONS_TOO_OPEN',
        message: `El archivo allowlist debe tener permisos 0o600. Permisos actuales: 0o${mode.toString(8)}.`,
      },
    };
  }

  // ── Leer y parsear JSON ───────────────────────────────────────────────────
  let raw: string;
  try {
    raw = readFileSync(filePath, 'utf-8');
  } catch {
    return {
      ok: false,
      error: { code: 'FILE_NOT_FOUND', message: `No se pudo leer el archivo allowlist.` },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return {
      ok: false,
      error: { code: 'INVALID_JSON', message: `El archivo allowlist no es JSON válido.` },
    };
  }

  // ── Validar esquema ───────────────────────────────────────────────────────
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('objectIds' in parsed) ||
    !Array.isArray((parsed as Record<string, unknown>)['objectIds'])
  ) {
    return {
      ok: false,
      error: {
        code: 'INVALID_SCHEMA',
        message: `El archivo allowlist debe tener la forma: { "objectIds": ["<id>", ...] }`,
      },
    };
  }

  const ids = (parsed as Record<string, unknown>)['objectIds'] as unknown[];

  if (!ids.every((id): id is string => typeof id === 'string')) {
    return {
      ok: false,
      error: {
        code: 'INVALID_SCHEMA',
        message: `Todos los elementos de "objectIds" deben ser strings.`,
      },
    };
  }

  const objectIds = ids;

  // ── Lista vacía ───────────────────────────────────────────────────────────
  if (objectIds.length === 0) {
    return {
      ok: false,
      error: { code: 'EMPTY_LIST', message: `La allowlist no contiene ObjectIds.` },
    };
  }

  // ── Límite de tamaño ──────────────────────────────────────────────────────
  if (objectIds.length > MAX_PILOT_BATCH_SIZE) {
    return {
      ok: false,
      error: {
        code: 'BATCH_TOO_LARGE',
        message: `La allowlist contiene ${objectIds.length} ObjectIds. El máximo permitido es ${MAX_PILOT_BATCH_SIZE}.`,
      },
    };
  }

  // ── Validar formato de cada ObjectId ─────────────────────────────────────
  // No incluir el ObjectId inválido en el mensaje para no exponerlo en logs.
  for (let i = 0; i < objectIds.length; i++) {
    if (!isValidObjectId(objectIds[i] ?? '')) {
      return {
        ok: false,
        error: {
          code: 'INVALID_OBJECT_ID',
          message: `El elemento en posición ${i} no es un ObjectId válido (se esperan 24 caracteres hexadecimales).`,
        },
      };
    }
  }

  // ── Detectar duplicados ───────────────────────────────────────────────────
  const seen = new Set<string>();
  for (let i = 0; i < objectIds.length; i++) {
    const id = (objectIds[i] ?? '').toLowerCase();
    if (seen.has(id)) {
      return {
        ok: false,
        error: {
          code: 'DUPLICATE_OBJECT_ID',
          message: `La allowlist contiene ObjectIds duplicados (posición ${i}).`,
        },
      };
    }
    seen.add(id);
  }

  return { ok: true, objectIds: objectIds.map((id) => id.toLowerCase()) };
}

/**
 * Verifica que el archivo allowlist tenga permisos 0o600.
 * Usado por el CLI para informar al operador antes de leer el contenido.
 * Retorna true si los permisos son correctos, false en caso contrario.
 */
export function checkAllowlistPermissions(filePath: string): boolean {
  try {
    const s = statSync(filePath);
    return (s.mode & 0o777) === 0o600;
  } catch {
    return false;
  }
}
