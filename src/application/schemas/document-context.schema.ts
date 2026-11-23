import { z } from 'zod';
import {
  DISCOUNT_CODES,
  FACTORY_IVA_CODES,
} from '../../domain/catalogs/discount-and-factory-codes.js';
import { DOCUMENT_TYPES, type DocumentType } from '../../domain/catalogs/document-types.js';
import { IVA_TARIFF_CODES } from '../../domain/catalogs/iva-tariffs.js';
import { TAX_CODES } from '../../domain/catalogs/tax-codes.js';
import { validateDocumentConditions } from '../../domain/rules/document-condition-validator.js';
import { NormativeGuard } from '../../domain/rules/normative-guard.js';
import type { DocumentCalculationContextInput } from '../../domain/types/calculation-context.js';

const DECIMAL_STRING_REGEX = /^\d+(?:\.\d+)?$/;
const CABYS_CODE_REGEX = /^\d{13}$/;
/**
 * Decimal(7,2): hasta 5 enteros y exactamente 0–2 decimales. Pág. 41 del Anexo 1 v4.4.
 * Ejemplos válidos: "355", "355.00", "99999.99".
 * Ejemplos inválidos: "355.001" (3 decimales), "1000000" (7 enteros).
 */
const DECIMAL_7_2_REGEX = /^\d{1,5}(?:\.\d{1,2})?$/;

/**
 * Esquema Zod para validar el `tipoDocumento` obligatorio (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`).
 */
export const DocumentTypeSchema = z.enum(DOCUMENT_TYPES);

export const LineDiscountSchema = z
  .object({
    montoDescuento: z.string().regex(DECIMAL_STRING_REGEX),
    codigoDescuento: z.enum(DISCOUNT_CODES),
    codigoDescuentoOTRO: z.string().min(5).max(100).nullable().optional(),
    naturalezaDescuento: z.string().min(3).max(80).nullable().optional(),
  })
  .strict();

export const SpecificTaxDataSchema = z
  .object({
    /**
     * CantidadUnidadMedida: Decimal(7,2) — hasta 5 enteros y máximo 2 decimales.
     * Pág. 39 del Anexo 1 v4.4. Usado en códigos 03 (litros), 05 (mL/g) y 06 (unidades).
     * FZ-AUD-02: corregido de DECIMAL_STRING_REGEX a DECIMAL_7_2_REGEX.
     */
    cantidadUnidadMedida: z.string().regex(DECIMAL_7_2_REGEX).nullable().optional(),
    porcentaje: z.number().int().positive().nullable().optional(),
    proporcion: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    /**
     * VolumenUnidadConsumo: Decimal(7,2) — hasta 5 enteros y máximo 2 decimales.
     * Pág. 41 del Anexo 1 v4.4. Usado en código 05 (bebidas y jabones).
     */
    volumenUnidadConsumo: z.string().regex(DECIMAL_7_2_REGEX).nullable().optional(),
    impuestoUnidad: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
  })
  .strict();

export const TaxExonerationSchema = z
  .object({
    tipoDocumentoEX1: z.string().min(2).max(2),
    tipoDocumentoOTRO: z.string().min(5).max(100).nullable().optional(),
    numeroDocumento: z.string().min(3).max(40),
    articulo: z.number().int().positive().nullable().optional(),
    inciso: z.number().int().positive().nullable().optional(),
    nombreInstitucion: z.string().min(2).max(2),
    nombreInstitucionOTRO: z.string().min(5).max(160).nullable().optional(),
    fechaEmisionEX: z.string().min(10),
    tarifaExonerada: z.string().regex(DECIMAL_STRING_REGEX),
  })
  .strict();

export const LineTaxSchema = z
  .object({
    /**
     * Impuesto > Codigo: Condición 1 (Obligatorio) cuando existe el nodo Impuesto.
     * Fundamento: Anexo 1 v4.4, pág. 37. FZ-AUD-03: cambiado de nullable/optional a obligatorio.
     */
    codigo: z.enum(TAX_CODES),
    codigoImpuestoOTRO: z.string().min(5).max(100).nullable().optional(),
    codigoTarifaIVA: z.enum(IVA_TARIFF_CODES).nullable().optional(),
    tarifa: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    factorCalculoIVA: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    tipoProductoEspecifico: z.enum(['BEBIDA_SIN_ALCOHOL', 'JABON_TOCADOR']).nullable().optional(),
    datosImpuestoEspecifico: SpecificTaxDataSchema.nullable().optional(),
    exoneracion: TaxExonerationSchema.nullable().optional(),
    monto: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
  })
  .strict();

export const LineDetailSchema = z
  .object({
    numeroLinea: z.number().int().min(1).max(1000),
    codigoCABYS: z.string().regex(CABYS_CODE_REGEX).nullable().optional(),
    cantidad: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    unidadMedida: z.string().min(1).max(15).nullable().optional(),
    detalle: z.string().min(3).max(200).nullable().optional(),
    precioUnitario: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    montoTotal: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    ivaCobradoFabrica: z.enum(FACTORY_IVA_CODES).nullable().optional(),
    baseImponibleEspecial: z.string().regex(DECIMAL_STRING_REGEX).nullable().optional(),
    descuentos: z.array(LineDiscountSchema).max(5).nullable().optional(),
    impuestos: z.array(LineTaxSchema).nullable().optional(),
  })
  .strict();

/**
 * Esquema estructural de entrada para el contexto de cálculo de líneas.
 * No incrusta fórmulas ni reglas tributarias: valida la forma estructural y delega
 * las condiciones por comprobante y la Guardia Normativa al núcleo de dominio.
 *
 * Campos excluidos del contrato de la calculadora (responsabilidad de la API interna):
 * - `condicionVenta`: no es operando de ninguna fórmula ni selector de tratamiento tributario.
 * - `informacionReferencia`: datos de construcción del comprobante ante Hacienda (XML_ONLY).
 */
export const DocumentCalculationRequestSchema = z
  .object({
    tipoDocumento: DocumentTypeSchema,
    lineas: z.array(LineDetailSchema).max(1000),
  })
  .strict();

export type ValidatedDocumentRequest = z.infer<typeof DocumentCalculationRequestSchema>;

/**
 * Valida estructuralmente un payload con Zod y posteriormente ejecuta:
 * 1. El validador de condiciones normativas por `tipoDocumento` (`validateDocumentConditions`).
 * 2. La Guardia Normativa independiente (`NormativeGuard.assertAllRulesVerified`).
 */
export function parseAndValidateDocumentContext(input: unknown): DocumentCalculationContextInput {
  const parsed = DocumentCalculationRequestSchema.parse(input);
  validateDocumentConditions(parsed);
  NormativeGuard.assertAllRulesVerified(parsed);
  return parsed;
}

export function parseDocumentType(input: unknown): DocumentType {
  return DocumentTypeSchema.parse(input);
}
