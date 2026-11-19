import type { NormativeReference, NormativeStatus } from '../types/normative-status.js';
import type { DocumentType } from './document-types.js';

/**
 * Códigos oficiales del Impuesto — Nota 8 del Anexo 1 v4.4 (pág. 71).
 *
 * Se distingue estrictamente `Impuesto > Codigo` (Nota 8) de `Impuesto > CodigoTarifaIVA` (Nota 8.1).
 * Nota: El código `"09"` de la tabla original fue derogado el 8 de enero de 2021 (llamada 24, pág. 71).
 */
export const TAX_CODES = ['01', '02', '03', '04', '05', '06', '07', '08', '12', '99'] as const;

export type TaxCode = (typeof TAX_CODES)[number];

export type TaxCategory = 'IVA' | 'ESPECIFICO_AD_VALOREM' | 'ESPECIFICO_UNIDAD' | 'OTRO';

export interface TaxCodeEntry {
  readonly code: TaxCode;
  readonly description: string;
  readonly category: TaxCategory;
  /** Indica si este código suma a la BaseImponible cuando en la misma línea coexiste con IVA (pág. 37). */
  readonly addsToIvaBaseImponible: boolean;
  /** Indica si requiere `CodigoTarifaIVA` (Nota 8.1, pág. 38). */
  readonly requiresCodigoTarifaIVA: boolean;
  /** Indica si requiere `FactorCalculoIVA` (pág. 39). */
  readonly requiresFactorCalculoIVA: boolean;
  /** Indica si requiere el nodo `DatosImpuestoEspecifico` (pág. 39). */
  readonly requiresDatosImpuestoEspecifico: boolean;
  /** Comprobantes donde está prohibido este código de impuesto (ej. "08" en FEE según llamada 25, pág. 71; todos en REP porque `Codigo` es Condición 4 en REP). */
  readonly forbiddenDocumentTypes: readonly DocumentType[];
  /** Estado normativo de la regla de cálculo asociada a este código. */
  readonly calculationStatus: NormativeStatus;
  readonly normativeReference: NormativeReference;
}

export const TAX_CODE_CATALOG: Readonly<Record<TaxCode, TaxCodeEntry>> = Object.freeze({
  '01': {
    code: '01',
    description: 'Impuesto al Valor Agregado',
    category: 'IVA',
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: true,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: false,
    // Codigo '01' (IVA) es Condición 1 en REP cuando el nodo Impuesto está presente
    // (Condición 2, pág. 37). No está prohibido en ningún comprobante.
    forbiddenDocumentTypes: [],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 38, 41, 71],
      sectionOrNote: 'Sección 4.2 (Impuesto > Codigo = 01) y Nota 8',
      status: 'VERIFICADA',
    },
  },
  '02': {
    code: '02',
    description: 'Impuesto Selectivo de Consumo',
    category: 'ESPECIFICO_AD_VALOREM',
    addsToIvaBaseImponible: true,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: false,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'PENDIENTE',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 38, 43, 71],
      sectionOrNote:
        'Nota 8 y pág. 43 (remite a la norma legal del impuesto sin definir fórmula ni cargos previos al SubTotal)',
      status: 'PENDIENTE',
      ambiguityId: 'AMB-02',
    },
  },
  '03': {
    code: '03',
    description: 'Impuesto Único a los Combustibles',
    category: 'ESPECIFICO_UNIDAD',
    // Pág. 37: BaseImponible = SubTotal + Monto_02 + Monto_04 + Monto_05 + Monto_12.
    // Código 03 NO está listado en esa fórmula → no integra BaseImponible.
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: true,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 39, 41, 43, 71],
      sectionOrNote:
        'Nota 8 y pág. 43 (CantidadUnidadMedida × ImpuestoUnidad; CantidadUnidadMedida = total de litros gravados)',
      status: 'VERIFICADA',
    },
  },
  '04': {
    code: '04',
    description: 'Impuesto específico de Bebidas Alcohólicas',
    category: 'ESPECIFICO_UNIDAD',
    addsToIvaBaseImponible: true,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: true,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'CONFLICTIVA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [39, 40, 43, 71, 74, 75],
      sectionOrNote:
        'Nota 8, Notas 10, 11 y 12 y pág. 43 (contradicción dimensional en el factor Proporcion)',
      status: 'CONFLICTIVA',
      ambiguityId: 'AMB-01',
    },
  },
  '05': {
    code: '05',
    description:
      'Impuesto Específico sobre las bebidas envasadas sin contenido alcohólico y jabones de tocador',
    category: 'ESPECIFICO_UNIDAD',
    // Pág. 37: BaseImponible = SubTotal + Monto_02 + Monto_04 + Monto_05 + Monto_12.
    // Código 05 SÍ está listado → integra BaseImponible.
    addsToIvaBaseImponible: true,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: true,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 39, 40, 41, 43, 71],
      sectionOrNote:
        'Nota 8 y pág. 43. Bebidas: Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo). Jabones: Cantidad × VolumenUnidadConsumo × ImpuestoUnidad.',
      status: 'VERIFICADA',
    },
  },
  '06': {
    code: '06',
    description: 'Impuesto a los Productos de Tabaco',
    category: 'ESPECIFICO_UNIDAD',
    // Pág. 37: BaseImponible = SubTotal + Monto_02 + Monto_04 + Monto_05 + Monto_12.
    // Código 06 NO está listado en esa fórmula → no integra BaseImponible.
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: true,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 39, 41, 44, 71],
      sectionOrNote: 'Nota 8 y pág. 44 (Cantidad × CantidadUnidadMedida × ImpuestoUnidad)',
      status: 'VERIFICADA',
    },
  },
  '07': {
    code: '07',
    description: 'IVA (cálculo especial)',
    category: 'IVA',
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: true,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: false,
    forbiddenDocumentTypes: ['FEE', 'REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 38, 42, 71],
      sectionOrNote:
        'Nota 8 y págs. 37 y 42 (BaseImponible * Tarifa; BaseImponible es Condición 4 en FEE)',
      status: 'VERIFICADA',
    },
  },
  '08': {
    code: '08',
    description: 'IVA Régimen de Bienes Usados (Factor)',
    category: 'IVA',
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: true,
    requiresDatosImpuestoEspecifico: false,
    // REP: El nodo Impuesto es Condición 2 en REP (pág. 37) y Codigo es Condición 1 cuando
    // el nodo está presente. No hay prohibición explícita de código 08 en REP por Condición 4.
    // Sin embargo, la pág. 42 define la fórmula de IVA en REP exclusivamente como
    // SubTotal × Tarifa, sin excepción para el factor de bienes usados. Usar código 08
    // en REP requiere una fórmula no definida en el Anexo 1 para ese contexto.
    // Bloqueado de forma conservadora (AMB-REP-08), análogo a AMB-FEE-08.
    // FEE: FactorCalculoIVA es Condición 2 en FEE (pág. 39) — no está prohibido por Condición 4.
    // Sin embargo, ImpuestoNeto es Condición 4 en FEE (pág. 47) e ImpuestoAsumidoEmisorFabrica
    // es Condición 4 en FEE (pág. 46). El monto calculado no fluiría a ningún campo de totales
    // del comprobante FEE. Situación análoga a AMB-FEE-01: no hay prohibición explícita pero
    // el cálculo queda incompleto. Bloqueado de forma conservadora (AMB-FEE-08).
    // Nota: la referencia anterior a "llamada 25" era incorrecta; en v4.4 la llamada 25
    // corresponde a arrendamiento financiero (pág. 82), no a restricción de código 08 en FEE.
    forbiddenDocumentTypes: ['FEE', 'REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 39, 42, 47, 70],
      sectionOrNote:
        'Pág. 37: fórmula factor × subtotal. Pág. 39: FactorCalculoIVA Decimal(5,4), Condición 2 en todos los comprobantes. Pág. 42: Monto = FactorCalculoIVA × SubTotal. Nota 8 pág. 70: código 08 = IVA Régimen de Bienes Usados (Factor). FEE bloqueado conservadoramente (AMB-FEE-08: ImpuestoNeto Condición 4 en FEE, pág. 47). REP bloqueado conservadoramente (AMB-REP-08: fórmula de IVA en REP definida como SubTotal × Tarifa en pág. 42, sin excepción para factor de bienes usados).',
      status: 'VERIFICADA',
    },
  },
  '12': {
    code: '12',
    description: 'Impuesto Específico al Cemento',
    category: 'ESPECIFICO_AD_VALOREM',
    addsToIvaBaseImponible: true,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: false,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'VERIFICADA',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 39, 44, 71],
      sectionOrNote: 'Nota 8 y pág. 44 (SubTotal * Tarifa)',
      status: 'VERIFICADA',
    },
  },
  '99': {
    code: '99',
    description: 'Otros',
    category: 'OTRO',
    addsToIvaBaseImponible: false,
    requiresCodigoTarifaIVA: false,
    requiresFactorCalculoIVA: false,
    requiresDatosImpuestoEspecifico: false,
    forbiddenDocumentTypes: ['REP'],
    calculationStatus: 'PENDIENTE',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [38, 44, 71],
      sectionOrNote: 'Nota 8 y pág. 44 (sin fórmula normativa definida en el Anexo 1)',
      status: 'PENDIENTE',
    },
  },
});

export function isTaxCode(value: string): value is TaxCode {
  return (TAX_CODES as readonly string[]).includes(value);
}
