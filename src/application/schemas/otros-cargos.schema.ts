/**
 * Esquemas Zod compartidos para el cálculo documental (Fase 2).
 *
 * Usados por DocumentSummaryService y DocumentoCalculationService.
 * Extraídos para eliminar duplicación entre ambos servicios de aplicación.
 *
 * Fundamento normativo: Anexo 1 v4.4, págs. 47–49 (OtrosCargos), pág. 26 (CAByS).
 */
import { z } from 'zod';
import { esCodigoCABYSValido } from '../../domain/catalogs/cabys-classification.js';
import { OTROS_CARGOS_TIPOS } from '../../domain/document-summary/document-summary.types.js';

export const LineaConCABYSSchema = z
  .object({
    numeroLinea: z.number().int().positive(),
    codigoCABYS: z.string().min(1).max(13).refine(esCodigoCABYSValido, {
      message: 'codigoCABYS debe contener entre 1 y 13 dígitos numéricos.',
    }),
  })
  .strict();

/**
 * Esquema Zod para IdentificacionTercero.
 * Fundamento: Anexo 1 v4.4, pág. 48.
 */
export const IdentificacionTerceroSchema = z
  .object({
    tipo: z.string().length(2),
    numero: z.string().min(1).max(20),
  })
  .strict();

/**
 * Esquema Zod para un OtroCargo individual.
 * Fundamento: Anexo 1 v4.4, págs. 47–49 y Nota 16, pág. 80.
 *
 * MontoCargo debe ser > 0 (validación explícita del Anexo 1, pág. 49).
 * TipoDocumentoOTROS obligatorio cuando tipoDocumentoOC = "99".
 * IdentificacionTercero y NombreTercero obligatorios cuando tipoDocumentoOC = "04".
 */
export const OtroCargoSchema = z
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
      .refine((v) => !/^0+(\.0+)?$/.test(v), { message: 'montoCargo debe ser mayor a cero.' }),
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
