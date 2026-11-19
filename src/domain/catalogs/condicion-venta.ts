import { DomainError } from '../errors/domain.error.js';
import type { NormativeReference } from '../types/normative-status.js';
import { DOCUMENT_TYPES, type DocumentType } from './document-types.js';

/**
 * Catálogo oficial de Condiciones de la Venta — Nota 5 del Anexo 1 v4.4 (págs. 24 y 70).
 *
 * Restricciones normativas verificadas (pág. 24 y llamadas 19, 20, 21 y 22 de Nota 5, pág. 70):
 * - En `REP` (Recibo Electrónico de Pago), el campo propio `CondicionVenta` SOLO puede usar
 *   los códigos `"09"` (Pago del servicios prestado al Estado) y `"11"` (Pago de venta a crédito
 *   en IVA hasta 90 días).
 * - Los códigos `"08"` (Servicios prestados al Estado a crédito) y `"10"` (Venta a crédito en IVA
 *   hasta 90 días) son exclusivos para `FE`, `NC` y `ND` (la factura original que luego es pagada
 *   mediante un `REP`), y están prohibidos en el campo `CondicionVenta` propio del `REP`.
 */
export const CONDICION_VENTA_CODES = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
  '99',
] as const;

export type CondicionVentaCode = (typeof CONDICION_VENTA_CODES)[number];

export interface CondicionVentaEntry {
  readonly code: CondicionVentaCode;
  readonly description: string;
  readonly allowedDocumentTypes: readonly DocumentType[];
  readonly requiresCondicionVentaOtros: boolean;
  readonly normativeReference: NormativeReference;
}

const NOTA_5_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [24, 70],
  sectionOrNote:
    'Sección 4.2 (CondicionVenta, pág. 24) y Nota 5 (Condiciones de la venta, llamadas 19–22, pág. 70)',
  status: 'VERIFICADA',
});

const STANDARD_NON_REP_DOCS: readonly DocumentType[] = Object.freeze([
  'FE',
  'ND',
  'NC',
  'TE',
  'FEC',
  'FEE',
]);

const CREDIT_STATE_OR_90D_DOCS: readonly DocumentType[] = Object.freeze(['FE', 'ND', 'NC']);

const REP_ONLY_DOCS: readonly DocumentType[] = Object.freeze(['REP']);

export const CONDICION_VENTA_CATALOG: Readonly<Record<CondicionVentaCode, CondicionVentaEntry>> =
  Object.freeze({
    '01': {
      code: '01',
      description: 'Contado',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '02': {
      code: '02',
      description: 'Crédito',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '03': {
      code: '03',
      description: 'Consignación',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '04': {
      code: '04',
      description: 'Apartado',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '05': {
      code: '05',
      description: 'Arrendamiento con opción de compra',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '06': {
      code: '06',
      description: 'Arrendamiento en función financiera',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '07': {
      code: '07',
      description: 'Cobro a favor de un tercero',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '08': {
      code: '08',
      description: 'Servicios prestados al Estado a crédito',
      allowedDocumentTypes: CREDIT_STATE_OR_90D_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '09': {
      code: '09',
      description: 'Pago del servicios prestado al Estado',
      allowedDocumentTypes: REP_ONLY_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '10': {
      code: '10',
      description: 'Venta a crédito en IVA hasta 90 días (Artículo 27, LIVA)',
      allowedDocumentTypes: CREDIT_STATE_OR_90D_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '11': {
      code: '11',
      description: 'Pago de venta a crédito en IVA hasta 90 días (Artículo 27, LIVA)',
      allowedDocumentTypes: REP_ONLY_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '12': {
      code: '12',
      description: 'Venta Mercancía No Nacionalizada',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: false,
      normativeReference: NOTA_5_REF,
    },
    '99': {
      code: '99',
      description: 'Otros',
      allowedDocumentTypes: STANDARD_NON_REP_DOCS,
      requiresCondicionVentaOtros: true,
      normativeReference: NOTA_5_REF,
    },
  });

export function isCondicionVentaCode(value: string): value is CondicionVentaCode {
  return (CONDICION_VENTA_CODES as readonly string[]).includes(value);
}

/**
 * Valida que el código de `CondicionVenta` exista en la Nota 5 y sea compatible
 * con el `tipoDocumento` del comprobante.
 *
 * Para `REP`, rechaza cualquier código distinto de `"09"` u `"11"` con el código
 * `INVALID_REP_CONDICION_VENTA` (resolución verificada de AMB-04).
 */
export function assertCondicionVentaAllowedForDocument(
  code: string,
  documentType: DocumentType,
): CondicionVentaEntry {
  if (!isCondicionVentaCode(code)) {
    throw new DomainError(
      'INVALID_CONDICION_VENTA_FOR_DOCUMENT',
      `El código de condición de venta '${code}' no existe en la Nota 5 del Anexo 1 v4.4.`,
      [
        {
          campo: 'condicionVenta',
          regla: 'NOTA_5_CONDICION_VENTA',
          descripcion: `Código '${code}' inexistente en catálogo Nota 5.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: NOTA_5_REF,
        },
      ],
    );
  }

  const entry = CONDICION_VENTA_CATALOG[code];

  if (documentType === 'REP' && !entry.allowedDocumentTypes.includes('REP')) {
    throw new DomainError(
      'INVALID_REP_CONDICION_VENTA',
      `En un Recibo Electrónico de Pago (REP), el campo 'condicionVenta' solo admite los códigos '09' y '11' (recibido: '${code}'). Los códigos '08' y '10' pertenecen exclusivamente a la Factura Electrónica original referenciada.`,
      [
        {
          campo: 'condicionVenta',
          regla: 'R-REP-01',
          descripcion: `Código '${code}' (${entry.description}) no permitido en REP; solo se admiten '09' y '11'.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: NOTA_5_REF,
        },
      ],
    );
  }

  if (!entry.allowedDocumentTypes.includes(documentType)) {
    const validForAll = DOCUMENT_TYPES.filter((doc) => entry.allowedDocumentTypes.includes(doc));
    throw new DomainError(
      'INVALID_CONDICION_VENTA_FOR_DOCUMENT',
      `El código de condición de venta '${code}' (${entry.description}) no está permitido para el comprobante '${documentType}'. Solo se admite en: ${validForAll.join(', ')}.`,
      [
        {
          campo: 'condicionVenta',
          regla: 'NOTA_5_CONDICION_VENTA',
          descripcion: `Código '${code}' permitido únicamente en [${validForAll.join(', ')}].`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: NOTA_5_REF,
        },
      ],
    );
  }

  return entry;
}
