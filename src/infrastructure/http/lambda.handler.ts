/**
 * Handler AWS Lambda — Adaptador HTTP monolítico (legado DT-04).
 *
 * NOTA: Este archivo se mantiene para compatibilidad con las pruebas unitarias
 * existentes (http-adapter.test.ts, lambda-function-url.test.ts) mientras se
 * migran a los handlers especializados lambda.linea.ts y lambda.documental.ts.
 *
 * En producción (template.yaml) se usan los handlers especializados:
 * - CalculadoraLineaFunction     → infrastructure/http/lambda.linea.handler
 * - CalculadoraDocumentalFunction → infrastructure/http/lambda.documental.handler
 *
 * No eliminar hasta completar la migración de pruebas.
 *
 * Controles de infraestructura (DT-04):
 * - Autenticación/autorización: gestionada por API Gateway HTTP API.
 *   DEV: NONE (sin credenciales). PROD: AWS_IAM (SigV4).
 * - TLS: gestionado por API Gateway (termina TLS).
 * - CORS: configurado en SAM template.yaml (HttpApi.CorsConfiguration).
 * - Throttling: configurado en API Gateway (DefaultRouteSettings).
 *
 * Fundamento: ADR-001, Decisión 3. ADR-002 (DT-04).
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

  // GET /health — solo para diagnóstico interno; no expuesto en API Gateway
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

function parseBody(event: APIGatewayProxyEventV2): unknown {
  const contentType = event.headers?.['content-type'] ?? event.headers?.['Content-Type'] ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'application/json') {
    throw new InvalidContentTypeError();
  }

  const rawBody = event.body ?? '';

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
