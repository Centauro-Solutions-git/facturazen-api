import { Decimal } from 'decimal.js';
import type { NormativeReference } from '../types/normative-status.js';

/**
 * Configuración inmutable de instancia dedicada de Decimal.js
 * para evitar mutar el estado global de la librería y garantizar
 * precisión determinista en operaciones intermedias de división/multiplicación.
 */
export const FiscalDecimal = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export type FiscalDecimalInstance = InstanceType<typeof FiscalDecimal>;

/**
 * Escalas decimales oficiales exigidas por el Anexo y Estructuras v4.4 de Hacienda:
 * - 5 decimales: Importes monetarios (`DecimalDineroType`: PrecioUnitario, MontoTotal,
 *   MontoDescuento, SubTotal, BaseImponible, Monto de impuesto, MontoExoneracion,
 *   ImpuestoNeto, ImpuestoAsumidoEmisorFabrica, MontoTotalLinea, ImpuestoUnidad).
 * - 4 decimales: FactorCalculoIVA para Bienes Usados (pág. 39) y Proporcion (pág. 40).
 * - 3 decimales: Cantidad de línea (pág. 33) y CantidadUnidadMedida (pág. 39).
 * - 2 decimales: Tarifas porcentuales (`Tarifa`, `TarifaExonerada`, `VolumenUnidadConsumo`, págs. 38, 40, 45).
 * - 0 decimales: Porcentaje entero de alcohol (pág. 40).
 */
export const OFFICIAL_DECIMAL_SCALES = {
  MONETARY: 5,
  FACTOR_IVA: 4,
  QUANTITY: 3,
  PERCENTAGE_RATE: 2,
  INTEGER_PERCENTAGE: 0,
} as const;

export type OfficialDecimalScale =
  (typeof OFFICIAL_DECIMAL_SCALES)[keyof typeof OFFICIAL_DECIMAL_SCALES];

/**
 * Etapas oficiales de cierre de cálculo en LineaDetalle donde Hacienda exige
 * la materialización y redondeo de un nodo XML de 5 decimales (`DecimalDineroType`).
 *
 * Fundamento normativo:
 * Anexo 1 v4.4, págs. 34–46: cada etiqueta XML de monto monetario posee
 * un máximo de 18 dígitos totales (13 enteros y 5 decimales) y los campos
 * subsecuentes (`SubTotal`, `BaseImponible`, `ImpuestoNeto`, `MontoTotalLinea`)
 * se definen en función de los nodos redondeados de las etapas previas.
 */
export const ROUNDING_CHECKPOINTS = [
  'STAGE_1_MONTO_TOTAL',
  'STAGE_2_DESCUENTO_INDIVIDUAL',
  'STAGE_2_SUBTOTAL',
  'STAGE_3_IMPUESTO_ESPECIFICO',
  'STAGE_4_BASE_IMPONIBLE',
  'STAGE_5_MONTO_IVA',
  'STAGE_6_MONTO_EXONERACION',
  'STAGE_6_IMPUESTO_NETO',
  'STAGE_7_IMPUESTO_ASUMIDO_EMISOR',
  'STAGE_7_MONTO_TOTAL_LINEA',
] as const;

export type RoundingCheckpoint = (typeof ROUNDING_CHECKPOINTS)[number];

export interface RoundingCheckpointRule {
  readonly checkpoint: RoundingCheckpoint;
  readonly xmlNodeName: string;
  readonly scale: OfficialDecimalScale;
  readonly roundingMode: 'ROUND_HALF_UP';
  readonly description: string;
  readonly normativeReference: NormativeReference;
}

/**
 * Tabla oficial de puntos de aplicación de redondeo en el pipeline de línea (Fase 1).
 *
 * Nota sobre el momento de aplicación:
 * - Dentro de una misma fórmula (ej. `(CantidadUnidadMedida / VolumenUnidadConsumo) * ImpuestoUnidad`
 *   o `BaseImponible * (Tarifa / 100)`), la aritmética intermedia conserva precisión extendida
 *   (40 dígitos significativos en `FiscalDecimal`) y el redondeo a 5 decimales se aplica
 *   únicamente al materializar el resultado del punto de control (`Checkpoint`).
 * - En descuentos escalonados (hasta 5 repeticiones), cada descuento individual y su saldo
 *   intermedio se cierran a 5 decimales antes de calcular el siguiente descuento, garantizando
 *   que `MontoTotal - Σ(MontoDescuento_i) === SubTotal`.
 */
export const ROUNDING_CHECKPOINT_POLICIES: Readonly<
  Record<RoundingCheckpoint, RoundingCheckpointRule>
> = Object.freeze({
  STAGE_1_MONTO_TOTAL: {
    checkpoint: 'STAGE_1_MONTO_TOTAL',
    xmlNodeName: 'MontoTotal',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales al obtener el producto de Cantidad (3 dec) por PrecioUnitario (5 dec).',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [34],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > MontoTotal (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_2_DESCUENTO_INDIVIDUAL: {
    checkpoint: 'STAGE_2_DESCUENTO_INDIVIDUAL',
    xmlNodeName: 'MontoDescuento',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales de cada descuento individual aplicado en cascada sobre el saldo remanente.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [35],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > Descuento > MontoDescuento (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_2_SUBTOTAL: {
    checkpoint: 'STAGE_2_SUBTOTAL',
    xmlNodeName: 'SubTotal',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales del resultado de restar la sumatoria de MontoDescuento al MontoTotal.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > SubTotal (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_3_IMPUESTO_ESPECIFICO: {
    checkpoint: 'STAGE_3_IMPUESTO_ESPECIFICO',
    xmlNodeName: 'Monto',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales del monto de cada impuesto específico al finalizar su fórmula completa (antes de sumarlo a la BaseImponible del IVA).',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37, 43, 44],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > Impuesto > Monto (códigos 03, 05, 06, 12)',
      status: 'VERIFICADA',
    },
  },
  STAGE_4_BASE_IMPONIBLE: {
    checkpoint: 'STAGE_4_BASE_IMPONIBLE',
    xmlNodeName: 'BaseImponible',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales de la BaseImponible (SubTotal + impuestos específicos que la integran, o base especial editada). En regalías/bonificaciones (01/03), BaseImponible = SubTotal = 0; la base interna del IVA es MontoTotal por R-IVA-05, no este campo.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [37],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > BaseImponible (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_5_MONTO_IVA: {
    checkpoint: 'STAGE_5_MONTO_IVA',
    xmlNodeName: 'Monto',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales al finalizar el cálculo de IVA (BaseImponible * Tarifa / 100 o SubTotal * FactorCalculoIVA).',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [41, 42],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > Impuesto > Monto (códigos 01, 07, 08)',
      status: 'VERIFICADA',
    },
  },
  STAGE_6_MONTO_EXONERACION: {
    checkpoint: 'STAGE_6_MONTO_EXONERACION',
    xmlNodeName: 'MontoExoneracion',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales del monto exonerado (BaseImponible * TarifaExonerada / 100) antes de restarlo al Monto del impuesto.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [45],
      sectionOrNote:
        'Sección 4.2 — LineaDetalle > Impuesto > Exoneracion > MontoExoneracion (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_6_IMPUESTO_NETO: {
    checkpoint: 'STAGE_6_IMPUESTO_NETO',
    xmlNodeName: 'ImpuestoNeto',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales de la sumatoria de impuestos trasladables al cliente menos MontoExoneracion.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [46],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > ImpuestoNeto (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_7_IMPUESTO_ASUMIDO_EMISOR: {
    checkpoint: 'STAGE_7_IMPUESTO_ASUMIDO_EMISOR',
    xmlNodeName: 'ImpuestoAsumidoEmisorFabrica',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description:
      'Redondeo a 5 decimales de los impuestos asumidos por el emisor o cobrados a nivel de fábrica.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [46],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > ImpuestoAsumidoEmisorFabrica (18,5)',
      status: 'VERIFICADA',
    },
  },
  STAGE_7_MONTO_TOTAL_LINEA: {
    checkpoint: 'STAGE_7_MONTO_TOTAL_LINEA',
    xmlNodeName: 'MontoTotalLinea',
    scale: OFFICIAL_DECIMAL_SCALES.MONETARY,
    roundingMode: 'ROUND_HALF_UP',
    description: 'Redondeo a 5 decimales de la suma final de SubTotal + ImpuestoNeto.',
    normativeReference: {
      document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
      pages: [46],
      sectionOrNote: 'Sección 4.2 — LineaDetalle > MontoTotalLinea (18,5)',
      status: 'VERIFICADA',
    },
  },
});

/**
 * Política centralizada y pura de redondeo conforme al Anexo 1 v4.4 de Hacienda.
 */
export const RoundingPolicy = Object.freeze({
  /**
   * Redondea un valor `FiscalDecimal` a la escala correspondiente a un punto de control
   * oficial del pipeline de línea (`ROUND_HALF_UP`).
   */
  roundAtCheckpoint(
    value: FiscalDecimalInstance,
    checkpoint: RoundingCheckpoint,
  ): FiscalDecimalInstance {
    const policy = ROUNDING_CHECKPOINT_POLICIES[checkpoint];
    return value.toDecimalPlaces(policy.scale, FiscalDecimal.ROUND_HALF_UP);
  },

  /**
   * Redondea un valor `FiscalDecimal` a una escala oficial específica usando `ROUND_HALF_UP`.
   */
  roundToScale(value: FiscalDecimalInstance, scale: OfficialDecimalScale): FiscalDecimalInstance {
    return value.toDecimalPlaces(scale, FiscalDecimal.ROUND_HALF_UP);
  },

  /**
   * Formatea un valor `FiscalDecimal` como string con la cantidad exacta de decimales
   * de la escala oficial indicada (ej. `"1250.50000"` para escala 5).
   */
  formatToScale(value: FiscalDecimalInstance, scale: OfficialDecimalScale): string {
    return value
      .toDecimalPlaces(scale, FiscalDecimal.ROUND_HALF_UP)
      .toFixed(scale, FiscalDecimal.ROUND_HALF_UP);
  },
});
