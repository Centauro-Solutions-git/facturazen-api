import { z } from 'zod';
import { esCodigoCABYSValido } from '../../domain/catalogs/cabys-classification.js';
import { DOCUMENT_TYPES } from '../../domain/catalogs/document-types.js';
import { calcularResumenDocumental } from '../../domain/document-summary/document-summary-calculator.js';
import type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  LineaConCABYS,
  OtroCargo,
} from '../../domain/document-summary/document-summary.types.js';
import { OTROS_CARGOS_TIPOS } from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';

const LineaConCABYSSchema = z.object({
  numeroLinea: z.number().int().positive(),
  codigoCABYS: z.string().min(1).max(13).refine(esCodigoCABYSValido, {
    message: 'codigoCABYS debe contener entre 1 y 13 dígitos numéricos.',
  }),
});

/**
 * Esquema Zod para IdentificacionTercero.
 * Fundamento: Anexo 1 v4.4, pág. 48.
 */
const IdentificacionTerceroSchema = z.object({
  tipo: z.string().length(2),
  numero: z.string().min(1).max(20),
});

/**
 * Esquema Zod para un OtroCargo individual.
 * Fundamento: Anexo 1 v4.4, págs. 47–49 y Nota 16, pág. 80.
 *
 * MontoCargo debe ser > 0 (validación explícita del Anexo 1, pág. 49).
 * TipoDocumentoOTROS obligatorio cuando tipoDocumentoOC = "99".
 * IdentificacionTercero y NombreTercero obligatorios cuando tipoDocumentoOC = "04".
 */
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
