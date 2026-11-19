import type { NormativeReference } from '../types/normative-status.js';

/**
 * Códigos de Referencia — Nota 9 del Anexo 1 v4.4 (págs. 57–58 y 73).
 *
 * Llamada 35 de Nota 9 (pág. 73):
 * El código `"17"` ("Referencia a factura electrónica con Condición de venta 08 o 10")
 * es de uso exclusivo en el comprobante `REP` (Recibo Electrónico de Pago).
 */
export const REFERENCE_CODES = ['01', '02', '04', '05', '06', '17', '99'] as const;

export type ReferenceCode = (typeof REFERENCE_CODES)[number];

/**
 * Tipos de Documento de Referencia permitidos en `InformacionReferencia > TipoDocIR`
 * cuando el comprobante es un `REP` (Anexo 1 v4.4, pág. 57 y Nota 10, pág. 74):
 * - `"01"`: Factura electrónica
 * - `"04"`: Tiquete electrónico
 * - `"07"`: Comprobante provisional (contingencia)
 * - `"08"`: Factura electrónica de compra
 * - `"10"`: Recibo electrónico de pago
 * - `"20"`: Otros documentos
 */
export const REP_ALLOWED_REFERENCE_DOC_TYPES = ['01', '04', '07', '08', '10', '20'] as const;

export type RepAllowedReferenceDocType = (typeof REP_ALLOWED_REFERENCE_DOC_TYPES)[number];

export const REFERENCE_INFO_NORMATIVE_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [57, 58, 73, 74],
  sectionOrNote:
    'Sección 4.2 (InformacionReferencia, págs. 57–58), Nota 9 llamada 35 (pág. 73) y Nota 10 (pág. 74)',
  status: 'VERIFICADA',
});

export function isReferenceCode(value: string): value is ReferenceCode {
  return (REFERENCE_CODES as readonly string[]).includes(value);
}

export function isRepAllowedReferenceDocType(value: string): value is RepAllowedReferenceDocType {
  return (REP_ALLOWED_REFERENCE_DOC_TYPES as readonly string[]).includes(value);
}
