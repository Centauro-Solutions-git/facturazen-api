/**
 * Mapeador de errores de dominio a respuestas HTTP.
 *
 * Distingue:
 * - JSON inválido → 400 INVALID_JSON
 * - Content-Type inválido → 400 INVALID_CONTENT_TYPE
 * - Payload excesivo → 413 PAYLOAD_TOO_LARGE
 * - Falla de validación Zod → 400 INVALID_REQUEST
 * - Error de dominio conocido → 422 UNPROCESSABLE_REQUEST
 * - Error normativo bloqueado → 422 UNPROCESSABLE_REQUEST (con ambiguityId)
 * - Error inesperado → 500 INTERNAL_ERROR (sin detalles internos)
 *
 * No expone stack traces, credenciales ni datos internos sensibles.
 * Los errores internos se registran en stderr con identificador de solicitud.
 *
 * Fundamento: ADR-001, Decisión 3.
 */
import { ZodError } from 'zod';
import { DomainError, NormativePendingValidationError } from '../../domain/errors/domain.error.js';
import type { HttpErrorResponse, HttpValidationDetail } from './http.types.js';

export interface MappedError {
  readonly statusCode: number;
  readonly body: HttpErrorResponse;
}

export function mapearError(error: unknown, requestId?: string): MappedError {
  if (error instanceof SyntaxError) {
    return {
      statusCode: 400,
      body: { error: 'INVALID_JSON', message: 'El cuerpo de la solicitud no es JSON válido.' },
    };
  }

  if (error instanceof InvalidContentTypeError) {
    return {
      statusCode: 400,
      body: {
        error: 'INVALID_CONTENT_TYPE',
        message: 'El Content-Type debe ser application/json.',
      },
    };
  }

  if (error instanceof PayloadTooLargeError) {
    return {
      statusCode: 413,
      body: {
        error: 'PAYLOAD_TOO_LARGE',
        message: `El cuerpo de la solicitud supera el límite de ${MAX_PAYLOAD_BYTES_LABEL}.`,
      },
    };
  }

  if (error instanceof ZodError) {
    const detalles: HttpValidationDetail[] = error.issues.map((issue) => ({
      campo: issue.path.join('.') || '(raíz)',
      mensaje: issue.message,
    }));
    return {
      statusCode: 400,
      body: {
        error: 'INVALID_REQUEST',
        message: 'La solicitud no cumple con el esquema esperado.',
        detalles,
      },
    };
  }

  if (error instanceof NormativePendingValidationError) {
    const firstDetail = error.detalles[0];
    const ambiguityId = firstDetail?.referenciaNormativa.ambiguityId;
    return {
      statusCode: 422,
      body: {
        error: 'UNPROCESSABLE_REQUEST',
        message: error.message,
        ...(ambiguityId !== undefined && { ambiguityId }),
      },
    };
  }

  if (error instanceof DomainError) {
    return {
      statusCode: 422,
      body: {
        error: 'UNPROCESSABLE_REQUEST',
        message: error.message,
      },
    };
  }

  // Error inesperado: registrar internamente, no exponer detalles
  const id = requestId ?? 'sin-id';
  console.error(`[facturazen-api] Error interno [requestId=${id}]:`, error);
  return {
    statusCode: 500,
    body: {
      error: 'INTERNAL_ERROR',
      message: 'Error interno del servidor. Consulte los registros con el identificador indicado.',
    },
  };
}

// ─── Errores de transporte (no son errores de dominio) ──────────────────────

export const MAX_PAYLOAD_BYTES = 1_048_576; // 1 MiB
const MAX_PAYLOAD_BYTES_LABEL = '1 MiB';

export class InvalidContentTypeError extends Error {
  public constructor() {
    super('Content-Type inválido');
    this.name = 'InvalidContentTypeError';
  }
}

export class PayloadTooLargeError extends Error {
  public constructor() {
    super('Payload demasiado grande');
    this.name = 'PayloadTooLargeError';
  }
}
