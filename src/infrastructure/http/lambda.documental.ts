/**
 * Handler AWS Lambda — Cálculo documental (CalculadoraDocumentalFunction).
 *
 * Expone el endpoint:
 * - POST /calculos/documento (ruta SAM) → URL pública: /v1/calculos/documento
 *
 * Nota sobre rutas (API Gateway HTTP API payload v2.0):
 * La ruta registrada en SAM es POST /calculos/documento (sin stage).
 * API Gateway incluye el stage en el path entregado a Lambda:
 *   requestContext.http.path = /v1/calculos/documento
 * El handler verifica este path con stage incluido.
 *
 * Responsabilidades:
 * - Recibir el evento API Gateway HTTP API v2.
 * - Validar Content-Type y tamaño del payload.
 * - Parsear el body JSON.
 * - Invocar DocumentoCalculationService (orquesta Fase 1 + Fase 2 internamente).
 * - Serializar el resultado al contrato HTTP externo.
 * - Traducir errores a respuestas HTTP coherentes.
 *
 * No implementa reglas tributarias, fórmulas fiscales ni lógica de emisión.
 * No gestiona rutas de cálculo por línea (responsabilidad de lambda.linea.ts).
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
import { DocumentoCalculationService } from '../../application/services/documento-calculation.service.js';
import { mapearError } from './error-mapper.js';
import { parseBody, jsonResponse } from './http-utils.js';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from './http-utils.js';
import { serializarDocumento } from './response-serializer.js';
import type { HttpErrorResponse } from './http.types.js';

export type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 };

// ─── Handler principal ───────────────────────────────────────────────────────

export function handler(event: APIGatewayProxyEventV2): APIGatewayProxyResultV2 {
  const requestId = event.requestContext.requestId;
  const method = event.requestContext.http.method.toUpperCase();
  const path = event.requestContext.http.path;

  // POST /v1/calculos/documento
  // API Gateway HTTP API (payload v2.0) incluye el stage en requestContext.http.path.
  // La ruta SAM es /calculos/documento; el path recibido es /v1/calculos/documento.
  if (method === 'POST' && path === '/v1/calculos/documento') {
    return handleCalcularDocumento(event, requestId);
  }

  return jsonResponse(404, {
    error: 'INVALID_REQUEST' as const,
    message: `Ruta no encontrada: ${method} ${path}`,
  } satisfies HttpErrorResponse);
}

// ─── Handler del endpoint ────────────────────────────────────────────────────

function handleCalcularDocumento(
  event: APIGatewayProxyEventV2,
  requestId: string,
): APIGatewayProxyResultV2 {
  try {
    const body = parseBody(event);
    const resultado = DocumentoCalculationService.calcularDocumento(body);
    return jsonResponse(
      200,
      serializarDocumento(resultado.tipoDocumento, resultado.lineas, resultado.resumen),
    );
  } catch (error) {
    const mapped = mapearError(error, requestId);
    return jsonResponse(mapped.statusCode, mapped.body);
  }
}
