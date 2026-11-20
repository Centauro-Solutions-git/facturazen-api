import { z } from 'zod';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import { calcularResumenDocumental } from '../../domain/document-summary/document-summary-calculator.js';
import type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  LineaConCABYS,
  OtroCargo,
} from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';
import { LineaConCABYSSchema, OtroCargoSchema } from '../schemas/otros-cargos.schema.js';

/**
 * Esquema Zod para validar la entrada del servicio de cálculo documental.
 */
const DocumentSummaryRequestSchema = z
  .object({
    tipoDocumento: z.enum(DOCUMENT_TYPES),
    lineasCalculadas: z.array(z.unknown()).min(1),
    lineasConCABYS: z.array(LineaConCABYSSchema).optional(),
    otrosCargos: z.array(OtroCargoSchema).min(1).max(15).optional(),
  })
  .strict();

/**
 * Servicio de aplicación para el cálculo documental (Fase 2 — Incrementos 5A, 5B, 5D).
 *
 * Punto de entrada público al cálculo de `ResumenFactura`.
 * Recibe los resultados de `LineCalculationService` (Fase 1) y produce
 * los totales documentales.
 *
 * @throws ZodError si la estructura del payload es inválida.
 * @throws DomainError si la entrada es incoherente.
 * @throws NormativePendingValidationError si se activa AMB-5C-01.
 */
export const DocumentSummaryService = Object.freeze({
  calcularResumen(
    tipoDocumento: string,
    lineasCalculadas: readonly LineCalculationResult[],
    lineasConCABYS?: readonly LineaConCABYS[],
    otrosCargos?: readonly OtroCargo[],
  ): DocumentSummaryResult {
    DocumentSummaryRequestSchema.parse({
      tipoDocumento,
      lineasCalculadas,
      lineasConCABYS,
      otrosCargos,
    });

    const input: DocumentSummaryInput = {
      tipoDocumento: tipoDocumento as DocumentSummaryInput['tipoDocumento'],
      lineasCalculadas,
      lineasConCABYS,
      otrosCargos,
    };

    return calcularResumenDocumental(input);
  },
});
