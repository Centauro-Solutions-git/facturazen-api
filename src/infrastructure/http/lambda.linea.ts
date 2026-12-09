/**
 * Handler AWS Lambda — Cálculo tributario por línea (CalculadoraLineaFunction).
 *
 * Expone el endpoint:
 * - POST /calculos/lineas (ruta SAM) → URL pública: /v1/calculos/lineas
 *
 * Nota sobre rutas (API Gateway HTTP API payload v2.0):
 * La ruta registrada en SAM es POST /calculos/lineas (sin stage).
 * API Gateway incluye el stage en el path entregado a Lambda:
 *   requestContext.http.path = /v1/calculos/lineas
 * El handler verifica este path con stage incluido.
 *
 * Responsabilidades:
 * - Recibir el evento API Gateway HTTP API v2.
 * - Validar Content-Type y tamaño del payload.
 * - Parsear el body JSON.
 * - Invocar LineCalculationService.
 * - Serializar el resultado al contrato HTTP externo.
 * - Traducir errores a respuestas HTTP coherentes.
 *
 * No implementa reglas tributarias, fórmulas fiscales ni lógica de emisión.
 * No gestiona rutas de cálculo documental (responsabilidad de lambda.documental.ts).
 *
 * Seguridad implementada en el handler:
 * - Validación de Content-Type (application/json).
 * - Límite de payload: 1 MiB.
 * - Sin exposición de stack traces ni datos internos en errores 500.
 * - Identificador de solicitud (requestId) en logs de error.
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
import { LineCalculationService } from '../../application/services/line-calculation.service.js';
import { mapearError } from './error-mapper.js';
import { parseBody, jsonResponse } from './http-utils.js';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from './http-utils.js';
import { serializarLineas } from './response-serializer.js';
import type { HttpErrorResponse } from './http.types.js';

export type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 };

// ─── Handler principal ───────────────────────────────────────────────────────

export function handler(event: APIGatewayProxyEventV2): APIGatewayProxyResultV2 {
  const requestId = event.requestContext.requestId;
  const method = event.requestContext.http.method.toUpperCase();
  const path = event.requestContext.http.path;

  // POST /v1/calculos/lineas
  // API Gateway HTTP API (payload v2.0) incluye el stage en requestContext.http.path.
  // La ruta SAM es /calculos/lineas; el path recibido es /v1/calculos/lineas.
  if (method === 'POST' && path === '/v1/calculos/lineas') {
    return handleCalcularLineas(event, requestId);
  }

  return jsonResponse(404, {
    error: 'INVALID_REQUEST' as const,
    message: `Ruta no encontrada: ${method} ${path}`,
  } satisfies HttpErrorResponse);
}

// ─── Handler del endpoint ────────────────────────────────────────────────────

function handleCalcularLineas(
  event: APIGatewayProxyEventV2,
  requestId: string,
): APIGatewayProxyResultV2 {
  try {
    const body = parseBody(event);
    const resultados = LineCalculationService.calcularLineas(body);
    const tipoDocumento = extractTipoDocumento(body);
    return jsonResponse(200, serializarLineas(tipoDocumento, resultados));
  } catch (error) {
    const mapped = mapearError(error, requestId);
    return jsonResponse(mapped.statusCode, mapped.body);
  }
}

// ─── Utilidad de extracción ──────────────────────────────────────────────────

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
