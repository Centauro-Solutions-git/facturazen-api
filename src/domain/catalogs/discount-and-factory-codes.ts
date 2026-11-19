import type { NormativeReference, NormativeStatus } from '../types/normative-status.js';

/**
 * Códigos de Descuento — Nota 20 del Anexo 1 v4.4 (págs. 35, 36, 37, 46 y 81).
 *
 * Reglas normativas verificadas vs conflictivas:
 * - Códigos `"01"` (Regalías) y `"03"` (Bonificaciones): cuando se usan como descuento
 *   único de la línea, la base interna de cálculo del IVA es `MontoTotal` (pág. 42, R-IVA-05)
 *   y el IVA se traslada a `ImpuestoAsumidoEmisorFabrica` (pág. 46). El campo XML
 *   `BaseImponible` se calcula por la fórmula estándar de la pág. 37 (= SubTotal + específicos),
 *   resultando en 0 cuando el descuento cubre el 100% de MontoTotal.
 * - Código `"02"` (Regalías o bonificaciones IVA cobrado en fábrica): clasificado como
 *   `CONFLICTIVA` (`AMB-06`) porque la descripción de `BaseImponible` (pág. 37) solo cita
 *   `"01"` y `"03"`, omitiendo `"02"`.
 * - Códigos `"04"` a `"09"` y `"99"`: descuentos comerciales estándar que reducen
 *   en cascada el `MontoTotal` hasta conformar el `SubTotal` (`VERIFICADA`).
 */
export const DISCOUNT_CODES = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '99'] as const;

export type DiscountCode = (typeof DISCOUNT_CODES)[number];

export interface DiscountCodeEntry {
  readonly code: DiscountCode;
  readonly description: string;
  /** Indica si la base INTERNA de cálculo del IVA es MontoTotal (pág. 42, R-IVA-05).
   * IMPORTANTE: esto NO modifica el campo XML BaseImponible, que siempre se calcula
   * por la fórmula de la pág. 37 (SubTotal + específicos). Son conceptos distintos. */
  readonly usesMontoTotalAsIvaCalculationBase: boolean;
  /** Indica si el IVA calculado es asumido por el emisor (`ImpuestoAsumidoEmisorFabrica`) según pág. 46. */
  readonly issuerAssumesIva: boolean;
  /** Indica si requiere `CodigoDescuentoOTRO` y `NaturalezaDescuento` obligatorios (págs. 35–36). */
  readonly requiresOtherDescription: boolean;
  readonly status: NormativeStatus;
  readonly normativeReference: NormativeReference;
}

export const DISCOUNT_CODE_CATALOG: Readonly<Record<DiscountCode, DiscountCodeEntry>> =
  Object.freeze({
    '01': {
      code: '01',
      description: 'Descuento por Regalía',
      usesMontoTotalAsIvaCalculationBase: true,
      issuerAssumesIva: true,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 42, 46, 81],
        sectionOrNote:
          'Nota 20 — Código 01 (base interna del IVA = MontoTotal por pág. 42 R-IVA-05; campo XML BaseImponible = SubTotal por pág. 37; IVA en ImpuestoAsumidoEmisorFabrica en pág. 46)',
        status: 'VERIFICADA',
      },
    },
    '02': {
      code: '02',
      description: 'Descuento por Regalías o bonificaciones IVA cobrado en fábrica',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'CONFLICTIVA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [37, 46, 81],
        sectionOrNote:
          'Nota 20 — Código 02 omitido en la condición de BaseImponible (pág. 37) frente a 01 y 03',
        status: 'CONFLICTIVA',
        ambiguityId: 'AMB-06',
      },
    },
    '03': {
      code: '03',
      description: 'Descuento por Bonificación',
      usesMontoTotalAsIvaCalculationBase: true,
      issuerAssumesIva: true,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 42, 46, 81],
        sectionOrNote:
          'Nota 20 — Código 03 (base interna del IVA = MontoTotal por pág. 42 R-IVA-05; campo XML BaseImponible = SubTotal por pág. 37; IVA en ImpuestoAsumidoEmisorFabrica en pág. 46)',
        status: 'VERIFICADA',
      },
    },
    '04': {
      code: '04',
      description: 'Descuento por volumen',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 04 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '05': {
      code: '05',
      description: 'Descuento por Temporada (estacional)',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 05 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '06': {
      code: '06',
      description: 'Descuento promocional',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 06 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '07': {
      code: '07',
      description: 'Descuento Comercial',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 07 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '08': {
      code: '08',
      description: 'Descuento por frecuencia',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 08 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '09': {
      code: '09',
      description: 'Descuento sostenido',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: false,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 37, 81],
        sectionOrNote: 'Nota 20 — Código 09 (Descuento comercial escalonado)',
        status: 'VERIFICADA',
      },
    },
    '99': {
      code: '99',
      description: 'Otros descuentos',
      usesMontoTotalAsIvaCalculationBase: false,
      issuerAssumesIva: false,
      requiresOtherDescription: true,
      status: 'VERIFICADA',
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [35, 36, 37, 81],
        sectionOrNote: 'Nota 20 — Código 99 (Exige CodigoDescuentoOTRO y NaturalezaDescuento)',
        status: 'VERIFICADA',
      },
    },
  });

export function isDiscountCode(value: string): value is DiscountCode {
  return (DISCOUNT_CODES as readonly string[]).includes(value);
}

/**
 * Códigos de Indicador de IVA Cobrado en Fábrica — Nota 21 del Anexo 1 v4.4 (págs. 37, 46 y 82).
 */
export const FACTORY_IVA_CODES = ['01', '02'] as const;

export type FactoryIvaCode = (typeof FACTORY_IVA_CODES)[number];

export interface FactoryIvaEntry {
  readonly code: FactoryIvaCode;
  readonly description: string;
  readonly requiresBaseImponible: boolean;
  readonly issuerAssumesIvaInFactory: boolean;
  readonly normativeReference: NormativeReference;
}

export const FACTORY_IVA_CATALOG: Readonly<Record<FactoryIvaCode, FactoryIvaEntry>> = Object.freeze(
  {
    '01': {
      code: '01',
      description: 'Ventas exentas o con IVA cobrado en fábrica (régimen monofásico / mayorista)',
      requiresBaseImponible: true,
      issuerAssumesIvaInFactory: true,
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [37, 46, 82],
        sectionOrNote:
          'Nota 21 — Código 01 (Exige BaseImponible en pág. 37 y traslada impuesto a ImpuestoAsumidoEmisorFabrica en pág. 46)',
        status: 'VERIFICADA',
      },
    },
    '02': {
      code: '02',
      description: 'Ventas en las cuales el IVA ya fue cobrado en fábrica (monto impuesto en 0)',
      requiresBaseImponible: false,
      issuerAssumesIvaInFactory: false,
      normativeReference: {
        document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
        pages: [37, 46, 82],
        sectionOrNote: 'Nota 21 — Código 02',
        status: 'VERIFICADA',
      },
    },
  },
);

export function isFactoryIvaCode(value: string): value is FactoryIvaCode {
  return (FACTORY_IVA_CODES as readonly string[]).includes(value);
}
