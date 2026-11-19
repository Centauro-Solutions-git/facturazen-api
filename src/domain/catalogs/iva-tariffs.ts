import type { NormativeReference, NormativeStatus } from '../types/normative-status.js';
import type { DocumentType } from './document-types.js';

/**
 * Códigos de Tarifa del IVA — Nota 8.1 del Anexo 1 v4.4 (pág. 72) y Bitácora v4.4.0 (pág. 6).
 *
 * Distinción normativa:
 * - Este catálogo corresponde al campo `Impuesto > CodigoTarifaIVA` (Nota 8.1), obligatorio
 *   cuando `Impuesto > Codigo` (Nota 8) es `"01"` o `"07"`.
 * - Los códigos `"05"` (Transitorio 0%) y `"06"` (Transitorio 4%) están VERIFICADOS para uso
 *   exclusivo en `NC` y `ND` (Bitácora ítem 66, pág. 6 y Nota 8.1 llamadas 30 y 31, pág. 72).
 * - El código `"07"` (Transitorio 8%) se encuentra clasificado como `CONFLICTIVA` (`AMB-03`)
 *   debido a la contradicción entre la Bitácora ítem 67 (pág. 6, que lo declara `(Código Inhabilitado)`)
 *   y la Nota 8.1 llamada 32 (pág. 72).
 */
export const IVA_TARIFF_CODES = [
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
] as const;

export type IvaTariffCode = (typeof IVA_TARIFF_CODES)[number];

export interface IvaTariffEntry {
  readonly code: IvaTariffCode;
  readonly description: string;
  /** Porcentaje oficial de tarifa (escala de 2 decimales, ej. `"13.00"`, `"0.50"`, `"0.00"`). */
  readonly percentageRate: string;
  /** Tipos de comprobante donde se permite este código de tarifa IVA. */
  readonly allowedDocumentTypes: readonly DocumentType[];
  /** Indica si permite incluir el nodo `Exoneracion`. */
  readonly allowsExoneracion: boolean;
  /** Límite máximo específico para `TarifaExonerada` si aplica (ej. `"0.50"` para código `"09"`, pág. 45). */
  readonly maxTarifaExonerada: string;
  /** Indica si exige `IVACobradoFabrica` a nivel de línea (ej. código `"09"`, pág. 37). */
  readonly requiresIvaCobradoFabrica: boolean;
  /** Estado de verificación normativa del código de tarifa. */
  readonly status: NormativeStatus;
  readonly normativeReference: NormativeReference;
}

const ALL_IVA_DOCS: readonly DocumentType[] = Object.freeze([
  'FE',
  'ND',
  'NC',
  'TE',
  'FEC',
  'FEE',
  'REP',
]);
const NC_ND_ONLY_DOCS: readonly DocumentType[] = Object.freeze(['NC', 'ND']);
const DOMESTIC_IVA_DOCS: readonly DocumentType[] = Object.freeze([
  'FE',
  'ND',
  'NC',
  'TE',
  'FEC',
  'REP',
]);

export const IVA_TARIFF_CATALOG: Readonly<Record<IvaTariffCode, IvaTariffEntry>> = Object.freeze({
  '01': {
    code: '01',
    description: 'Tarifa 0% (Artículo 32, num 1, RLIVA)',
    percentageRate: '0.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: false,
    maxTarifaExonerada: '0.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 72],
      sectionOrNote: 'Nota 8.1 — Código 01 (Tarifa 0% con derecho a crédito)',
      status: 'VERIFICADA',
    },
  },
  '02': {
    code: '02',
    description: 'Tarifa reducida 1%',
    percentageRate: '1.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '1.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 45, 72],
      sectionOrNote: 'Nota 8.1 — Código 02 (Tarifa reducida 1%)',
      status: 'VERIFICADA',
    },
  },
  '03': {
    code: '03',
    description: 'Tarifa reducida 2%',
    percentageRate: '2.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '2.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 45, 72],
      sectionOrNote: 'Nota 8.1 — Código 03 (Tarifa reducida 2%)',
      status: 'VERIFICADA',
    },
  },
  '04': {
    code: '04',
    description: 'Tarifa reducida 4%',
    percentageRate: '4.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '4.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 45, 72],
      sectionOrNote: 'Nota 8.1 — Código 04 (Tarifa reducida 4%)',
      status: 'VERIFICADA',
    },
  },
  '05': {
    code: '05',
    description: 'Transitorio 0%',
    percentageRate: '0.00',
    allowedDocumentTypes: NC_ND_ONLY_DOCS,
    allowsExoneracion: false,
    maxTarifaExonerada: '0.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [6, 72],
      sectionOrNote:
        'Bitácora v4.4.0 ítem 66 (pág. 6) y Nota 8.1 llamada 30 (pág. 72): habilitado exclusivamente para NC y ND',
      status: 'VERIFICADA',
    },
  },
  '06': {
    code: '06',
    description: 'Transitorio 4%',
    percentageRate: '4.00',
    allowedDocumentTypes: NC_ND_ONLY_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '4.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [6, 72],
      sectionOrNote:
        'Bitácora v4.4.0 ítem 66 (pág. 6) y Nota 8.1 llamada 31 (pág. 72): habilitado exclusivamente para NC y ND',
      status: 'VERIFICADA',
    },
  },
  '07': {
    code: '07',
    description: 'Tarifa transitoria 8% (Código Inhabilitado en Bitácora v4.4.0 vs Nota 8.1)',
    percentageRate: '8.00',
    allowedDocumentTypes: NC_ND_ONLY_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '8.00',
    requiresIvaCobradoFabrica: false,
    status: 'CONFLICTIVA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [6, 72],
      sectionOrNote:
        'Contradicción entre Bitácora v4.4.0 ítem 67 (pág. 6: Código Inhabilitado) y Nota 8.1 llamada 32 (pág. 72)',
      status: 'CONFLICTIVA',
      ambiguityId: 'AMB-03',
    },
  },
  '08': {
    code: '08',
    description: 'Tarifa general 13%',
    percentageRate: '13.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '13.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 45, 72],
      sectionOrNote: 'Nota 8.1 — Código 08 (Tarifa general 13%)',
      status: 'VERIFICADA',
    },
  },
  '09': {
    code: '09',
    description: 'Tarifa reducida 0.5%',
    percentageRate: '0.50',
    allowedDocumentTypes: DOMESTIC_IVA_DOCS,
    allowsExoneracion: true,
    maxTarifaExonerada: '0.50',
    requiresIvaCobradoFabrica: true,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 38, 45, 72],
      sectionOrNote:
        'Nota 8.1 — Código 09 (Tarifa reducida 0.5%; exige IVACobradoFabrica en pág. 37 y limita TarifaExonerada a <= 0.50 en pág. 45)',
      status: 'VERIFICADA',
    },
  },
  '10': {
    code: '10',
    description: 'Tarifa Exenta',
    percentageRate: '0.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: false,
    maxTarifaExonerada: '0.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [6, 38, 42, 72],
      sectionOrNote:
        'Bitácora ítem 68 y Nota 8.1 llamada 33 — Código 10 (Tarifa Exenta, Monto = 0)',
      status: 'VERIFICADA',
    },
  },
  '11': {
    code: '11',
    description: 'Tarifa 0% sin derecho a crédito',
    percentageRate: '0.00',
    allowedDocumentTypes: ALL_IVA_DOCS,
    allowsExoneracion: false,
    maxTarifaExonerada: '0.00',
    requiresIvaCobradoFabrica: false,
    status: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [6, 38, 42, 72],
      sectionOrNote:
        'Bitácora ítem 69 y Nota 8.1 llamada 34 — Código 11 (Tarifa 0% sin derecho a crédito)',
      status: 'VERIFICADA',
    },
  },
});

export function isIvaTariffCode(value: string): value is IvaTariffCode {
  return (IVA_TARIFF_CODES as readonly string[]).includes(value);
}
