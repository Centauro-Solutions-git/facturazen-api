/**
 * Tipos del contrato HTTP externo del adaptador.
 *
 * Estos tipos son independientes de los tipos internos del dominio.
 * El serializador convierte entre ambos mundos.
 *
 * Fundamento: ADR-001, Decisión 3 — src/infrastructure/ contiene adaptadores
 * delgados para AWS Lambda + API Gateway y mapeo de errores de dominio.
 */

/**
 * Versión del Anexo y Estructuras de Hacienda implementada por este servicio.
 * No es la versión de la API ni del software.
 */
export const NORMATIVA_VERSION = '4.4' as const;
export type NormativaVersion = typeof NORMATIVA_VERSION;

// ─── Tipos de error HTTP ────────────────────────────────────────────────────

/**
 * Códigos de error del contrato HTTP público.
 * Distintos de los DomainErrorCode internos para no exponer detalles de implementación.
 */
export type HttpErrorCode =
  | 'INVALID_JSON' // Body no es JSON válido
  | 'INVALID_CONTENT_TYPE' // Content-Type no es application/json
  | 'PAYLOAD_TOO_LARGE' // Body supera el límite de tamaño
  | 'INVALID_REQUEST' // Falla de validación Zod (400)
  | 'UNPROCESSABLE_REQUEST' // Error de dominio o normativo (422)
  | 'INTERNAL_ERROR'; // Error inesperado (500)

/**
 * Cuerpo de respuesta de error HTTP.
 * No expone stack traces, credenciales ni detalles internos.
 */
export interface HttpErrorResponse {
  readonly error: HttpErrorCode;
  readonly message: string;
  /** Identificador de ambigüedad normativa cuando aplica (AMB-5C-01, AMB-5D-01, etc.). */
  readonly ambiguityId?: string;
  /** Detalles de validación cuando error = INVALID_REQUEST. */
  readonly detalles?: readonly HttpValidationDetail[];
}

export interface HttpValidationDetail {
  readonly campo: string;
  readonly mensaje: string;
}

// ─── Tipos de request HTTP ──────────────────────────────────────────────────

/**
 * Request para POST /v1/calculos/lineas.
 * Estructura idéntica al contrato de LineCalculationService.
 * El handler pasa el body sin tipar directamente al servicio (Zod valida internamente).
 */
export type CalcularLineasRequest = unknown;

/**
 * Request para POST /v1/calculos/documento.
 * Combina el payload de líneas con los parámetros de Fase 2.
 * El handler orquesta LineCalculationService → DocumentSummaryService.
 */
export interface CalcularDocumentoRequest {
  readonly tipoDocumento: string;
  readonly lineas: unknown[];
  readonly lineasConCABYS?: unknown[];
  readonly otrosCargos?: unknown[];
}

// ─── Tipos de response HTTP ─────────────────────────────────────────────────

/**
 * Respuesta de GET /health.
 * `versionNormativa` identifica la versión del Anexo y Estructuras de Hacienda
 * que implementa este servicio. No es la versión de la API ni del software.
 */
export interface HealthResponse {
  readonly status: 'ok';
  readonly versionNormativa: NormativaVersion;
}

/**
 * Respuesta de POST /v1/calculos/lineas.
 * Todos los montos son strings decimales a 5 decimales ("1234.56000").
 * Los campos con Condición 4 se omiten (nunca null).
 */
export interface CalcularLineasResponse {
  readonly tipoDocumento: string;
  readonly versionNormativa: NormativaVersion;
  readonly lineas: readonly LineaResponse[];
}

export interface LineaResponse {
  readonly numeroLinea: number;
  readonly montoTotal: string;
  readonly descuentos: readonly DescuentoResponse[];
  readonly subTotal: string;
  readonly baseImponible?: string; // Condición 4 en FEE y REP
  readonly impuestos: readonly ImpuestoResponse[];
  readonly impuestoAsumidoEmisorFabrica?: string; // Condición 4 en FEE, FEC, REP
  readonly impuestoNeto?: string; // Condición 4 en FEE
  readonly montoTotalLinea: string;
  readonly reglasAplicadas: readonly string[];
}

export interface DescuentoResponse {
  readonly codigoDescuento: string;
  readonly montoDescuento: string;
}

export interface ImpuestoResponse {
  readonly codigo: string;
  readonly codigoTarifaIVA: string | null;
  readonly monto: string;
  readonly montoExoneracion?: string; // Presente solo cuando hay exoneración
  readonly esAsumidoPorEmisor: boolean;
}

/**
 * Respuesta de POST /v1/calculos/documento.
 * Incluye los resultados de línea (Fase 1) y el resumen documental (Fase 2).
 * Los campos con Condición 4 se omiten (nunca null).
 */
export interface CalcularDocumentoResponse {
  readonly tipoDocumento: string;
  readonly versionNormativa: NormativaVersion;
  readonly lineas: readonly LineaResponse[];
  readonly resumen: ResumenResponse;
}

export interface ResumenResponse {
  readonly totalVenta: string;
  readonly totalDescuentos?: string; // Condición 4 en REP
  readonly totalVentaNeta: string;
  readonly totalDesgloseImpuesto: readonly ImpuestoDesgloseResponse[];
  readonly totalImpuesto?: string; // Condición 4 en REP
  readonly totalImpAsumEmisorFabrica?: string; // Condición 4 en FEE, FEC, REP
  readonly totalOtrosCargos?: string; // Presente solo cuando se proveen otrosCargos
  readonly totalComprobante: string;
  readonly categorias?: CategoriasResponse; // Presente solo con lineasConCABYS y tipo ≠ REP
  readonly reglasAplicadas: readonly string[];
}

export interface ImpuestoDesgloseResponse {
  readonly codigo: string;
  readonly codigoTarifaIVA: string | null;
  readonly totalMontoImpuesto: string;
}

export interface CategoriasResponse {
  readonly totalServGravados?: string;
  readonly totalMercanciasGravadas?: string;
  readonly totalServExentos?: string;
  readonly totalMercanciasExentas?: string;
  readonly totalServNoSujeto?: string;
  readonly totalMercNoSujeta?: string;
  readonly totalGravado?: string;
  readonly totalExento?: string;
  readonly totalNoSujeto?: string;
}
