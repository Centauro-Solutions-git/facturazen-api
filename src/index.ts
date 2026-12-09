// Tipos y estado normativo
export {
  NORMATIVE_STATUSES,
  type NormativeReference,
  type NormativeStatus,
} from './domain/types/normative-status.js';
export type {
  DocumentCalculationContextInput,
  LineDetailInput,
  LineDiscountInput,
  LineTaxInput,
  SpecificTaxDataInput,
  TaxExonerationInput,
} from './domain/types/calculation-context.js';

// Errores del dominio
export {
  DOMAIN_ERROR_CODES,
  DomainError,
  type DomainErrorCode,
  type DomainViolationDetail,
  NormativePendingValidationError,
} from './domain/errors/domain.error.js';

// Política de redondeo y Value Objects decimales
export {
  FiscalDecimal,
  type FiscalDecimalInstance,
  OFFICIAL_DECIMAL_SCALES,
  type OfficialDecimalScale,
  ROUNDING_CHECKPOINT_POLICIES,
  ROUNDING_CHECKPOINTS,
  type RoundingCheckpoint,
  type RoundingCheckpointRule,
  RoundingPolicy,
} from './domain/value-objects/rounding-policy.js';
export {
  type BoundedDecimalRules,
  DecimalFactorIVA,
  DecimalMoney,
  DecimalQuantity,
  DecimalRate,
} from './domain/value-objects/decimal-values.js';

// Catálogos normativos verificados (Anexo 1 v4.4)
export {
  assertValidDocumentType,
  DOCUMENT_TYPE_CATALOG,
  DOCUMENT_TYPES,
  type DocumentType,
  type DocumentTypeMetadata,
  FIELD_CONDITIONS,
  type FieldConditionCode,
  getLineFieldCondition,
  isDocumentType,
  isLineFieldInexistent,
  LINE_FIELD_CONDITION_MATRIX,
  LINE_FIELDS,
  type LineFieldKey,
} from './domain/catalogs/document-types.js';
export {
  assertCondicionVentaAllowedForDocument,
  CONDICION_VENTA_CATALOG,
  CONDICION_VENTA_CODES,
  type CondicionVentaCode,
  type CondicionVentaEntry,
  isCondicionVentaCode,
} from './domain/catalogs/condicion-venta.js';
export {
  isTaxCode,
  TAX_CODE_CATALOG,
  TAX_CODES,
  type TaxCategory,
  type TaxCode,
  type TaxCodeEntry,
} from './domain/catalogs/tax-codes.js';
export {
  isIvaTariffCode,
  IVA_TARIFF_CATALOG,
  IVA_TARIFF_CODES,
  type IvaTariffCode,
  type IvaTariffEntry,
} from './domain/catalogs/iva-tariffs.js';
export {
  DISCOUNT_CODE_CATALOG,
  DISCOUNT_CODES,
  type DiscountCode,
  type DiscountCodeEntry,
  FACTORY_IVA_CATALOG,
  FACTORY_IVA_CODES,
  type FactoryIvaCode,
  type FactoryIvaEntry,
  isDiscountCode,
  isFactoryIvaCode,
} from './domain/catalogs/discount-and-factory-codes.js';
export {
  isReferenceCode,
  isRepAllowedReferenceDocType,
  REFERENCE_CODES,
  type ReferenceCode,
  REFERENCE_INFO_NORMATIVE_REF,
  REP_ALLOWED_REFERENCE_DOC_TYPES,
  type RepAllowedReferenceDocType,
} from './domain/catalogs/reference-info.js';

// Reglas de validación por comprobante y Guardia Normativa
export { validateDocumentConditions } from './domain/rules/document-condition-validator.js';
export { NormativeGuard } from './domain/rules/normative-guard.js';

// Esquemas estructurales Zod (capa de aplicación)
export {
  DocumentCalculationRequestSchema,
  DocumentTypeSchema,
  LineDetailSchema,
  LineDiscountSchema,
  LineTaxSchema,
  parseAndValidateDocumentContext,
  parseDocumentType,
  SpecificTaxDataSchema,
  TaxExonerationSchema,
  type ValidatedDocumentRequest,
} from './application/schemas/document-context.schema.js';

// Fachada de cálculo (punto de entrada único al pipeline de dominio)
export { LineCalculationService } from './application/services/line-calculation.service.js';

// Fase 2 — Incrementos 5A, 5B y 5C (parcial): cálculo documental (ResumenFactura)
export { DocumentSummaryService } from './application/services/document-summary.service.js';
export type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  ImpuestoDesglose,
  LineaConCABYS,
  TotalesCategorias,
} from './domain/document-summary/document-summary.types.js';
export {
  clasificarCABYS,
  type ClasificacionCABYS,
  esCodigoCABYSValido,
} from './domain/catalogs/cabys-classification.js';
