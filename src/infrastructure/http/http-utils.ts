/**
 * Utilidades HTTP compartidas entre los handlers Lambda.
 *
 * Contiene únicamente lógica de transporte reutilizable:
 * - Parseo y validación del body del evento.
 * - Construcción de respuestas JSON.
 *
 * Sin dependencias de AWS ni de frameworks HTTP.
 * Sin lógica tributaria ni de dominio.
 */
import {
  InvalidContentTypeError,
  MAX_PAYLOAD_BYTES,
  PayloadTooLargeError,
} from './error-mapper.js';

// ─── Tipos mínimos de API Gateway HTTP API v2 (sin SDK de AWS) ───────────────

export interface APIGatewayProxyEventV2 {
  readonly routeKey: string;
  readonly rawPath: string;
  readonly requestContext: {
    readonly requestId: string;
    readonly http: {
      readonly method: string;
      readonly path: string;
    };
  };
  readonly headers?: Record<string, string | undefined>;
  readonly body?: string;
  readonly isBase64Encoded?: boolean;
}

export interface APIGatewayProxyResultV2 {
  readonly statusCode: number;
  readonly headers: Record<string, string>;
  readonly body: string;
}

// ─── Parseo del body ─────────────────────────────────────────────────────────

/**
 * Parsea y valida el body del evento Lambda.
 * Lanza errores de transporte que el mapeador convierte a respuestas HTTP.
 *
 * Content-Type: se acepta `application/json` con parámetros opcionales (p. ej. `charset=utf-8`).
 * Se rechaza cualquier tipo de medio distinto.
 */
export function parseBody(event: APIGatewayProxyEventV2): unknown {
  const contentType = event.headers?.['content-type'] ?? event.headers?.['Content-Type'] ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'application/json') {
    throw new InvalidContentTypeError();
  }

  const rawBody = event.body ?? '';

  // Rechazar cuerpos codificados en base64: el handler espera texto UTF-8 directo.
  if (event.isBase64Encoded === true) {
    throw new SyntaxError(
      'El cuerpo de la solicitud está codificado en base64. Configure API Gateway para pasar el body como texto.',
    );
  }

  const byteLength = Buffer.byteLength(rawBody, 'utf8');
  if (byteLength > MAX_PAYLOAD_BYTES) {
    throw new PayloadTooLargeError();
  }

  return JSON.parse(rawBody) as unknown;
}

// ─── Construcción de respuestas ──────────────────────────────────────────────

export function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
