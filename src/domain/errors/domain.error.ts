import type { NormativeReference, NormativeStatus } from '../types/normative-status.js';

/**
 * Códigos tipados de errores del dominio tributario y monetario.
 * Independientes de cualquier protocolo de transporte (HTTP, Lambda, etc.).
 */
export const DOMAIN_ERROR_CODES = [
  'INVALID_DECIMAL_FORMAT',
  'DECIMAL_PRECISION_EXCEEDED',
  'DECIMAL_OUT_OF_RANGE',
  'INVALID_DOCUMENT_TYPE',
  /** Tipo de documento inconsistente entre líneas calculadas y el comprobante. */
  'DOCUMENT_TYPE_MISMATCH',
  /** numeroLinea duplicado en lineasCalculadas. */
  'DUPLICATE_LINE_NUMBER',
  /** numeroLinea duplicado en lineasConCABYS, o numeroLinea sin correspondencia. */
  'DUPLICATE_CABYS_ASSOCIATION',
  'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
  'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
  'INVALID_REP_CONDICION_VENTA',
  'INVALID_CONDICION_VENTA_FOR_DOCUMENT',
  'MISSING_REQUIRED_REFERENCE_INFO',
  'INVALID_REFERENCE_INFO_FOR_REP',
  'OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1',
  'TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT',
  'TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT',
  'EXONERATION_EXCEEDS_TAX_TARIFF',
  'DISCOUNT_EXCEEDS_SUBTOTAL',
  'MISSING_SPECIAL_TAX_PARAMETERS',
  'NORMATIVE_RULE_PENDING_VALIDATION',
] as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

/**
 * Detalle individual de una violación normativa o de validación de dominio.
 */
export interface DomainViolationDetail {
  /** Número de línea de detalle (1..1000) cuando el error ocurre a nivel de línea. */
  readonly numeroLinea?: number;
  /** Ruta o nombre del campo afectado. */
  readonly campo: string;
  /** Identificador de la regla normativa o de validación aplicada. */
  readonly regla: string;
  /** Mensaje explicativo en español latinoamericano profesional. */
  readonly descripcion: string;
  /** Estado normativo de la regla involucrada. */
  readonly estadoNormativo: NormativeStatus;
  /** Referencia trazable al Anexo 1 v4.4 de Hacienda. */
  readonly referenciaNormativa: NormativeReference;
}

/**
 * Error base del núcleo de dominio.
 * No contiene códigos de estado HTTP ni acoplamiento con infraestructura.
 */
export class DomainError extends Error {
  public readonly codigo: DomainErrorCode;
  public readonly detalles: readonly DomainViolationDetail[];

  public constructor(
    codigo: DomainErrorCode,
    mensaje: string,
    detalles: readonly DomainViolationDetail[] = [],
  ) {
    super(mensaje);
    this.name = 'DomainError';
    this.codigo = codigo;
    this.detalles = Object.freeze([...detalles]);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Error especializado emitido por la Guardia Normativa cuando una operación
 * intenta invocar un escenario clasificado como INFERIDA (no aprobada),
 * CONFLICTIVA o PENDIENTE en el Anexo 1 v4.4.
 */
export class NormativePendingValidationError extends DomainError {
  public constructor(mensaje: string, detalles: readonly DomainViolationDetail[]) {
    super('NORMATIVE_RULE_PENDING_VALIDATION', mensaje, detalles);
    this.name = 'NormativePendingValidationError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
