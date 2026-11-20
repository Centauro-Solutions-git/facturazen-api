/**
 * Handler AWS Lambda para el adaptador HTTP de facturazen-api.
 *
 * Expone tres endpoints:
 * - POST /v1/calculos/lineas    → LineCalculationService (Fase 1)
 * - POST /v1/calculos/documento → DocumentoCalculationService (Fase 1 + Fase 2)
 * - GET  /health                → salud del proceso
 *
 * Responsabilidades de este handler:
 * - Recibir el evento API Gateway v2 (HTTP API).
 * - Validar Content-Type y tamaño del payload.
 * - Parsear el body JSON.
 * - Invocar el servicio de aplicación correspondiente.
 * - Serializar el resultado al contrato HTTP externo.
 * - Traducir errores a respuestas HTTP coherentes.
 *
 * No implementa reglas tributarias, fórmulas fiscales ni lógica de emisión.
 *
 * Seguridad implementada:
 * - Validación de Content-Type (application/json).
 * - Límite de payload: 1 MiB.
 * - Sin exposición de stack traces ni datos internos en errores 500.
 * - Identificador de solicitud (requestId) en logs de error.
 *
 * Controles pendientes de infraestructura:
 * - Autenticación/autorización: debe implementarse en API Gateway (IAM, JWT, API Key).
 * - TLS: gestionado por API Gateway.
 * - CORS: configurable en API Gateway; no se declara en el handler.
 * - Rate limiting: configurable en API Gateway.
 *
 * Fundamento: ADR-001, Decisión 3.
 */
import { DocumentoCalculationService } from '../../application/services/documento-calculation.service.js';
import { LineCalculationService } from '../../application/services/line-calculation.service.js';
import {
  InvalidContentTypeError,
  MAX_PAYLOAD_BYTES,
  PayloadTooLargeError,
  mapearError,
} from './error-mapper.js';
import { serializarDocumento, serializarLineas } from './response-serializer.js';
import type { HttpErrorResponse, HealthResponse } from './http.types.js';
import { NORMATIVA_VERSION } from './http.types.js';

// ─── Tipos mínimos de API Gateway v2 (sin SDK de AWS) ───────────────────────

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

// ─── Handler principal ───────────────────────────────────────────────────────

export function handler(event: APIGatewayProxyEventV2): APIGatewayProxyResultV2 {
  const requestId = event.requestContext.requestId;
  const method = event.requestContext.http.method.toUpperCase();
  const path = event.requestContext.http.path;

  // GET /health
  if (method === 'GET' && path === '/health') {
    return jsonResponse(200, {
      status: 'ok',
      versionNormativa: NORMATIVA_VERSION,
    } satisfies HealthResponse);
  }

  // POST /v1/calculos/lineas
  if (method === 'POST' && path === '/v1/calculos/lineas') {
    return handleCalcularLineas(event, requestId);
  }

  // POST /v1/calculos/documento
  if (method === 'POST' && path === '/v1/calculos/documento') {
    return handleCalcularDocumento(event, requestId);
  }

  return jsonResponse(404, {
    error: 'INVALID_REQUEST' as const,
    message: `Ruta no encontrada: ${method} ${path}`,
  } satisfies HttpErrorResponse);
}

// ─── Handlers por endpoint ───────────────────────────────────────────────────

function handleCalcularLineas(
  event: APIGatewayProxyEventV2,
  requestId: string,
): APIGatewayProxyResultV2 {
  try {
    const body = parseBody(event);
    const resultados = LineCalculationService.calcularLineas(body);
    const tipoDocumento = extractTipoDocumento(body);
    const response = serializarLineas(tipoDocumento, resultados);
    return jsonResponse(200, response);
  } catch (error) {
    const mapped = mapearError(error, requestId);
    return jsonResponse(mapped.statusCode, mapped.body);
  }
}

function handleCalcularDocumento(
  event: APIGatewayProxyEventV2,
  requestId: string,
): APIGatewayProxyResultV2 {
  try {
    const body = parseBody(event);
    const resultado = DocumentoCalculationService.calcularDocumento(body);
    const response = serializarDocumento(
      resultado.tipoDocumento,
      resultado.lineas,
      resultado.resumen,
    );
    return jsonResponse(200, response);
  } catch (error) {
    const mapped = mapearError(error, requestId);
    return jsonResponse(mapped.statusCode, mapped.body);
  }
}

// ─── Utilidades de transporte ────────────────────────────────────────────────

/**
 * Parsea y valida el body del evento Lambda.
 * Lanza errores de transporte que el mapeador convierte a respuestas HTTP.
 *
 * Content-Type: se acepta `application/json` con parámetros opcionales (p. ej. `charset=utf-8`).
 * Se rechaza cualquier tipo de medio distinto.
 */
function parseBody(event: APIGatewayProxyEventV2): unknown {
  const contentType = event.headers?.['content-type'] ?? event.headers?.['Content-Type'] ?? '';
  // Extraer el tipo de medio base antes del primer ';' (parámetros como charset=utf-8 son válidos)
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'application/json') {
    throw new InvalidContentTypeError();
  }

  const rawBody = event.body ?? '';

  // Rechazar cuerpos codificados en base64: el handler espera texto UTF-8 directo.
  // API Gateway debe configurarse sin binaryMediaTypes para este endpoint.
  // Aceptar base64 silenciosamente produciría JSON inválido o datos incorrectos.
  if (event.isBase64Encoded === true) {
    throw new SyntaxError(
      'El cuerpo de la solicitud está codificado en base64. Configure API Gateway para pasar el body como texto.',
    );
  }

  // Verificar tamaño antes de parsear
  const byteLength = Buffer.byteLength(rawBody, 'utf8');
  if (byteLength > MAX_PAYLOAD_BYTES) {
    throw new PayloadTooLargeError();
  }

  // SyntaxError si el JSON es inválido — el mapeador lo convierte a 400 INVALID_JSON
  return JSON.parse(rawBody) as unknown;
}

/**
 * Extrae tipoDocumento del body ya parseado para la serialización.
 * Si no existe, retorna cadena vacía — Zod ya habrá rechazado el request antes.
 */
function extractTipoDocumento(body: unknown): string {
  if (body !== null && typeof body === 'object' && 'tipoDocumento' in body) {
    const td = (body as Record<string, unknown>)['tipoDocumento'];
    if (typeof td === 'string') return td;
  }
  return '';
}

function jsonResponse(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}
