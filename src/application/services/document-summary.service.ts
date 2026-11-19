import { z } from 'zod';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import { calcularResumenDocumental } from '../../domain/document-summary/document-summary-calculator.js';
import type {
  DocumentSummaryInput,
  DocumentSummaryResult,
} from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';

/**
 * Esquema Zod para validar la entrada del servicio de cálculo documental.
 *
 * Recibe los resultados ya calculados por `LineCalculationService` (Fase 1)
 * como objetos `LineCalculationResult`. La validación estructural de cada línea
 * ya fue realizada en Fase 1; aquí solo se valida la coherencia del conjunto.
 */
const DocumentSummaryRequestSchema = z
  .object({
    tipoDocumento: z.enum(DOCUMENT_TYPES),
    lineasCalculadas: z.array(z.unknown()).min(1),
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
   * Calcula los totales documentales básicos del `ResumenFactura`.
   *
   * @param tipoDocumento Tipo de comprobante electrónico.
   * @param lineasCalculadas Resultados calculados por `LineCalculationService`.
   * @returns Totales documentales del `ResumenFactura`.
   */
  calcularResumen(
    tipoDocumento: string,
    lineasCalculadas: readonly LineCalculationResult[],
  ): DocumentSummaryResult {
    // Validación estructural mínima con Zod
    DocumentSummaryRequestSchema.parse({ tipoDocumento, lineasCalculadas });

    const input: DocumentSummaryInput = {
      tipoDocumento: tipoDocumento as DocumentSummaryInput['tipoDocumento'],
      lineasCalculadas,
    };

    return calcularResumenDocumental(input);
  },
});
