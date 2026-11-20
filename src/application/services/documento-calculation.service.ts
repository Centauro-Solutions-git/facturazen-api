/**
 * Servicio de orquestación para el cálculo documental completo.
 *
 * Combina LineCalculationService (Fase 1) y DocumentSummaryService (Fase 2)
 * en una sola operación para el endpoint POST /v1/calculos/documento.
 *
 * La orquestación vive en la capa de aplicación, no en el handler HTTP.
 * Esto evita que el consumidor pueda inyectar resultados fiscales arbitrarios
 * como si fueran confiables sin pasar por la validación del dominio.
 *
 * Sin dependencias de AWS ni de frameworks HTTP.
 */
import { z } from 'zod';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import type { DocumentSummaryResult } from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';
import { LineaConCABYSSchema, OtroCargoSchema } from '../schemas/otros-cargos.schema.js';
import { DocumentSummaryService } from './document-summary.service.js';
import { LineCalculationService } from './line-calculation.service.js';

// ─── Esquema de validación del request documental ───────────────────────────

/**
 * Esquema de validación del request para POST /v1/calculos/documento.
 * Solo valida los campos de Fase 2; los campos de línea son validados
 * internamente por LineCalculationService.
 */
const DocumentoRequestSchema = z
  .object({
    tipoDocumento: z.enum(DOCUMENT_TYPES),
    lineas: z.array(z.unknown()).min(1),
    lineasConCABYS: z.array(LineaConCABYSSchema).optional(),
    otrosCargos: z.array(OtroCargoSchema).min(1).max(15).optional(),
  })
  .strict();

// ─── Resultado de la orquestación ───────────────────────────────────────────

export interface DocumentoCalculadoResult {
  readonly tipoDocumento: string;
  readonly lineas: readonly LineCalculationResult[];
  readonly resumen: DocumentSummaryResult;
}

// ─── Servicio de orquestación ────────────────────────────────────────────────

/**
 * Servicio de orquestación para el cálculo documental completo.
 *
 * @throws ZodError si la estructura del payload es inválida.
 * @throws DomainError si alguna condición normativa es violada.
 * @throws NormativePendingValidationError si se activa AMB-5C-01 u otro bloqueo.
 */
export const DocumentoCalculationService = Object.freeze({
  calcularDocumento(rawRequest: unknown): DocumentoCalculadoResult {
    // Validar la estructura del request completo antes de invocar los servicios
    const parsed = DocumentoRequestSchema.parse(rawRequest);

    // Fase 1: calcular líneas (incluye validación Zod + condiciones + Guardia Normativa)
    const lineas = LineCalculationService.calcularLineas({
      tipoDocumento: parsed.tipoDocumento,
      lineas: parsed.lineas,
    });

    // Fase 2: calcular resumen documental
    const resumen = DocumentSummaryService.calcularResumen(
      parsed.tipoDocumento,
      lineas,
      parsed.lineasConCABYS,
      parsed.otrosCargos,
    );

    return { tipoDocumento: parsed.tipoDocumento, lineas, resumen };
  },
});
