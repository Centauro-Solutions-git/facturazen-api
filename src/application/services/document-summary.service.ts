import { z } from 'zod';
import { esCodigoCABYSValido } from '../../domain/catalogs/cabys-classification.js';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import { calcularResumenDocumental } from '../../domain/document-summary/document-summary-calculator.js';
import type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  LineaConCABYS,
} from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';

/**
 * Esquema Zod para una asociación línea-CAByS.
 * Valida formato del código CAByS y presencia de numeroLinea.
 */
const LineaConCABYSSchema = z.object({
  numeroLinea: z.number().int().positive(),
  codigoCABYS: z.string().min(1).max(13).refine(esCodigoCABYSValido, {
    message: 'codigoCABYS debe contener entre 1 y 13 dígitos numéricos.',
  }),
});

/**
 * Esquema Zod para validar la entrada del servicio de cálculo documental.
 */
const DocumentSummaryRequestSchema = z
  .object({
    tipoDocumento: z.enum(DOCUMENT_TYPES),
    lineasCalculadas: z.array(z.unknown()).min(1),
    lineasConCABYS: z.array(LineaConCABYSSchema).optional(),
  })
  .strict();

/**
 * Servicio de aplicación para el cálculo documental (Fase 2 — Incremento 5A).
 *
 * Es el punto de entrada público al cálculo de `ResumenFactura`.
 * Recibe los resultados de `LineCalculationService` (Fase 1) y produce
 * los totales documentales básicos.
 *
 * Garantiza atomicidad: si cualquier validación falla, no se devuelven
 * resultados parciales.
 *
 * Sin dependencias de AWS, HTTP ni frameworks.
 *
 * @throws ZodError si la estructura del payload es inválida.
 * @throws DomainError si la entrada es incoherente (tipoDocumento inconsistente,
 *   array vacío, etc.).
 */
export const DocumentSummaryService = Object.freeze({
  /**
   * Calcula los totales documentales del `ResumenFactura`.
   *
   * @param tipoDocumento Tipo de comprobante electrónico.
   * @param lineasCalculadas Resultados calculados por `LineCalculationService`.
   * @param lineasConCABYS Asociación explícita de código CAByS por línea (opcional).
   *   Cuando se provee, habilita los totales por categoría (Incremento 5B).
   * @returns Totales documentales del `ResumenFactura`.
   */
  calcularResumen(
    tipoDocumento: string,
    lineasCalculadas: readonly LineCalculationResult[],
    lineasConCABYS?: readonly LineaConCABYS[],
  ): DocumentSummaryResult {
    DocumentSummaryRequestSchema.parse({ tipoDocumento, lineasCalculadas, lineasConCABYS });

    const input: DocumentSummaryInput = {
      tipoDocumento: tipoDocumento as DocumentSummaryInput['tipoDocumento'],
      lineasCalculadas,
      lineasConCABYS,
    };

    return calcularResumenDocumental(input);
  },
});
