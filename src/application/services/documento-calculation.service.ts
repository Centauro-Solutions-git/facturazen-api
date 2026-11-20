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
import { esCodigoCABYSValido } from '../../domain/catalogs/cabys-classification.js';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import { OTROS_CARGOS_TIPOS } from '../../domain/document-summary/document-summary.types.js';
import type { DocumentSummaryResult } from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';
import { DocumentSummaryService } from './document-summary.service.js';
import { LineCalculationService } from './line-calculation.service.js';

// ─── Esquema de validación del request documental ───────────────────────────

const LineaConCABYSSchema = z.object({
  numeroLinea: z.number().int().positive(),
  codigoCABYS: z.string().min(1).max(13).refine(esCodigoCABYSValido, {
    message: 'codigoCABYS debe contener entre 1 y 13 dígitos numéricos.',
  }),
});

const IdentificacionTerceroSchema = z.object({
  tipo: z.string().length(2),
  numero: z.string().min(1).max(20),
});

const OtroCargoSchema = z
  .object({
    tipoDocumentoOC: z.enum(OTROS_CARGOS_TIPOS),
    tipoDocumentoOTROS: z.string().min(5).max(100).optional(),
    identificacionTercero: IdentificacionTerceroSchema.optional(),
    nombreTercero: z.string().min(5).max(100).optional(),
    detalle: z.string().min(1).max(160),
    porcentajeOC: z
      .string()
      .regex(/^\d{1,9}(\.\d{1,5})?$/, 'porcentajeOC debe ser Decimal(9,5)')
      .optional(),
    montoCargo: z
      .string()
      .regex(/^\d{1,13}(\.\d{1,5})?$/, 'montoCargo debe ser Decimal(18,5)')
      .refine((v) => parseFloat(v) > 0, { message: 'montoCargo debe ser mayor a cero.' }),
  })
  .strict()
  .superRefine((cargo, ctx) => {
    if (cargo.tipoDocumentoOC === '99' && cargo.tipoDocumentoOTROS === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['tipoDocumentoOTROS'],
        message: 'tipoDocumentoOTROS es obligatorio cuando tipoDocumentoOC es "99".',
      });
    }
    if (cargo.tipoDocumentoOC === '04') {
      if (cargo.identificacionTercero === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['identificacionTercero'],
          message: 'identificacionTercero es obligatorio cuando tipoDocumentoOC es "04".',
        });
      }
      if (cargo.nombreTercero === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['nombreTercero'],
          message: 'nombreTercero es obligatorio cuando tipoDocumentoOC es "04".',
        });
      }
    }
  });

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
