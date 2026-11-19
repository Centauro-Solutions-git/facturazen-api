import type { DiscountCode } from '../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';
import type { DecimalMoney } from '../value-objects/decimal-values.js';

/**
 * Entrada de un descuento de línea para el pipeline de cálculo.
 * Los montos se reciben como strings decimales exactos (sin IEEE 754).
 */
export interface DiscountInput {
  readonly montoDescuento: string;
  readonly codigoDescuento: DiscountCode;
}

/**
 * Entrada de un impuesto de línea para comprobantes FE, FEE, FEC, TE, NC, ND.
 *
 * Campos obligatorios según Nota 8 y Nota 8.1 del Anexo 1 v4.4:
 * - codigo: Condición 1 (Obligatorio) en FE/FEE/FEC/TE/NC/ND (pág. 37).
 * - codigoTarifaIVA: Condición 2 (Condicional) cuando codigo = "01" o "07" (pág. 38).
 * - tarifa: Condición 2 (Condicional) cuando codigo = "01", "07" o "12" (pág. 38).
 * - datosImpuestoEspecifico: Condición 2 (Condicional) cuando codigo ∈ {03, 04, 05, 06} (pág. 39).
 */
export interface TaxInput {
  /** Código de impuesto (Nota 8, pág. 71). Condición 1 en FE/FEE/FEC/TE/NC/ND. */
  readonly codigo?: TaxCode | null | undefined;
  /** Código de tarifa IVA (Nota 8.1, pág. 72). Obligatorio cuando codigo = "01" o "07". */
  readonly codigoTarifaIVA?: IvaTariffCode | null | undefined;
  /**
   * Tarifa porcentual (Decimal 4,2, pág. 38).
   * Cuando se provee, debe ser consistente con el porcentaje oficial de CodigoTarifaIVA
   * (Nota 8.1). Solo se permiten excepciones normativas explícitas (ver R-IVA-TARIFA-01).
   * Obligatorio para código 12 (Cemento, R-ESP-12).
   */
  readonly tarifa?: string | null | undefined;
  /**
   * Datos del impuesto específico (págs. 39–41).
   * Requerido para códigos 03, 04, 05, 06 (requiresDatosImpuestoEspecifico = true).
   */
  readonly datosImpuestoEspecifico?:
    | {
        readonly cantidadUnidadMedida?: string | null | undefined;
        readonly volumenUnidadConsumo?: string | null | undefined;
        readonly impuestoUnidad?: string | null | undefined;
      }
    | null
    | undefined;
  /**
   * Factor de cálculo IVA para el Régimen de Bienes Usados (`Codigo = "08"`).
   * Decimal(5,4): 1 entero y 4 decimales, estrictamente > 0 (pág. 39).
   * Obligatorio cuando `codigo = "08"`. Prohibido para otros códigos.
   * Fundamento: Anexo 1 v4.4, pág. 39.
   */
  readonly factorCalculoIVA?: string | null | undefined;
  /**
   * Selector de tratamiento para código 05 (pág. 43).
   * Obligatorio cuando codigo = "05" para distinguir entre:
   * - "BEBIDA_SIN_ALCOHOL": Monto = Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)
   * - "JABON_TOCADOR": Monto = Cantidad × VolumenUnidadConsumo × ImpuestoUnidad
   * Fundamento: Anexo 1 v4.4, pág. 43 (Notas al pie 10 y 13).
   */
  readonly tipoProductoEspecifico?: 'BEBIDA_SIN_ALCOHOL' | 'JABON_TOCADOR' | null | undefined;
  /**
   * Datos de exoneración del impuesto (págs. 44–46).
   * Solo el campo `tarifaExonerada` es operando de la fórmula R-EXO-01.
   * Los demás campos son administrativos (XML_ONLY) y se ignoran en el cálculo.
   * Condición 4 en FEE y REP (pág. 44).
   */
  readonly exoneracion?:
    | {
        readonly tarifaExonerada: string;
      }
    | null
    | undefined;
}

/**
 * Entrada de un impuesto de línea para REP (Recibo Electrónico de Pago).
 *
 * En REP (pág. 37, 42):
 * - Nodo Impuesto: Condición 2 (Condicional — obligatorio cuando CondicionVenta = "09" o "11").
 * - Impuesto.Codigo: Condición 1 (Obligatorio cuando el nodo Impuesto está presente, pág. 37).
 * - CodigoTarifaIVA: Condición 4 (Inexistente en el XML del REP, pág. 37).
 * - Tarifa: Condición 4 (Inexistente en el XML del REP, pág. 37).
 * - El monto del impuesto se calcula: SubTotal × (Tarifa / 100) (pág. 42, R-IVA-06).
 * - codigoTarifaIVA y tarifa son requeridos por el contrato interno para ejecutar la
 *   fórmula, aunque no aparezcan como campos XML en el comprobante REP.
 *
 * Fundamento: Anexo 1 v4.4, págs. 37 y 42.
 */
export interface TaxInputREP {
  /**
   * Código de impuesto (Nota 8, pág. 71). Condición 1 en REP cuando el nodo Impuesto
   * está presente (pág. 37). Obligatorio en el contrato interno.
   */
  readonly codigo: TaxCode;
  /**
   * Código de tarifa IVA (Nota 8.1). Condición 4 en el XML del REP.
   * Requerido por el contrato interno para calcular SubTotal × (Tarifa / 100).
   */
  readonly codigoTarifaIVA: IvaTariffCode;
  /**
   * Tarifa porcentual (Decimal 4,2). Condición 4 en el XML del REP.
   * Requerido por el contrato interno para calcular el monto del impuesto.
   */
  readonly tarifa: string;
}

/**
 * Entrada completa de una línea de detalle para el pipeline de cálculo del Incremento 2.
 *
 * El campo `impuestosREP` es exclusivo de REP; `impuestos` aplica a los demás comprobantes.
 * Ambos son mutuamente excluyentes por tipoDocumento.
 */
export interface LineCalculationInput {
  readonly tipoDocumento: DocumentType;
  readonly numeroLinea: number;
  /** Cantidad (Decimal 16,3). Condición 4 en REP. */
  readonly cantidad?: string | null | undefined;
  /** PrecioUnitario (Decimal 18,5). Condición 4 en REP. */
  readonly precioUnitario?: string | null | undefined;
  /**
   * MontoTotal recibido directamente. Exclusivo de REP (R-LIN-02).
   * En FE/FEE/FEC/TE/NC/ND se calcula como Cantidad × PrecioUnitario (R-LIN-01).
   */
  readonly montoTotalREP?: string | null | undefined;
  /** Descuentos de línea (0..5). Condición 4 en REP. */
  readonly descuentos?: readonly DiscountInput[] | null | undefined;
  /**
   * Impuestos para FE, FEE, FEC, TE, NC, ND.
   * Mutuamente excluyente con impuestosREP.
   */
  readonly impuestos?: readonly TaxInput[] | null | undefined;
  /**
   * Impuestos para REP. Mutuamente excluyente con impuestos.
   * El monto se calcula internamente: SubTotal × (Tarifa / 100) (R-IVA-06).
   */
  readonly impuestosREP?: readonly TaxInputREP[] | null | undefined;
  /**
   * BaseImponible editada por el cliente (R-BAS-02).
   * Requerida cuando `ivaCobradoFabrica = '01'` o cuando algún impuesto tiene `codigo = '07'`.
   * Condición 4 en FEE y REP (pág. 37).
   * Fundamento: Anexo 1 v4.4, pág. 37.
   */
  readonly baseImponibleEspecial?: string | null | undefined;
  /**
   * IVA cobrado a nivel de fábrica (Nota 21, pág. 82).
   * '01' = IVA cobrado en fábrica (activa BaseImponible editable).
   * '02' = IVA exento cobrado en fábrica (exige CodigoTarifaIVA = '10').
   * Condición 4 en FEE y REP.
   * Fundamento: Anexo 1 v4.4, pág. 37; Nota 21 pág. 82.
   */
  readonly ivaCobradoFabrica?: '01' | '02' | null | undefined;
}

/**
 * Resultado del cálculo de un descuento individual (R-DES-02).
 */
export interface DiscountResult {
  readonly codigoDescuento: DiscountCode;
  /** Monto del descuento redondeado a 5 decimales (STAGE_2_DESCUENTO_INDIVIDUAL). */
  readonly montoDescuento: DecimalMoney;
}

/**
 * Resultado del cálculo de un impuesto de línea (IVA General, Exento, REP).
 */
export interface TaxResult {
  /**
   * Código de impuesto (Nota 8). Condición 1 en todos los comprobantes donde el nodo
   * Impuesto existe, incluido REP (pág. 37). Nunca null cuando el nodo Impuesto está presente.
   */
  readonly codigo: TaxCode;
  readonly codigoTarifaIVA: IvaTariffCode | null;
  /** Monto del impuesto redondeado a 5 decimales (STAGE_5_MONTO_IVA). */
  readonly monto: DecimalMoney;
  /**
   * MontoExoneracion calculado por R-EXO-01 (STAGE_6_MONTO_EXONERACION).
   * Undefined cuando no hay exoneración en este impuesto.
   * Condición 4 en FEE y REP (pág. 44).
   */
  readonly montoExoneracion?: DecimalMoney | undefined;
  /**
   * Indica si este impuesto es asumido por el emisor (regalía/bonificación).
   * Cuando es true, el monto se suma a ImpuestoAsumidoEmisorFabrica y NO a ImpuestoNeto.
   * R-ASU-01 / R-IVA-05.
   */
  readonly esAsumidoPorEmisor: boolean;
}

/**
 * Resultado completo del pipeline de cálculo de una línea de detalle (Incremento 2).
 * Todos los montos están redondeados a 5 decimales conforme a R-GEN-01 / R-GEN-02.
 *
 * Campos con Condición 4 (Inexistente) para ciertos tipoDocumento se omiten (undefined):
 * - baseImponible: Condición 4 en FEE y REP (R-BAS-03).
 * - impuestoNeto: Condición 4 en FEE.
 * - impuestoAsumidoEmisorFabrica: Condición 4 en FEE, FEC y REP.
 */
export interface LineCalculationResult {
  readonly numeroLinea: number;
  readonly tipoDocumento: DocumentType;
  /** R-LIN-01 / R-LIN-02. Redondeado en STAGE_1_MONTO_TOTAL. */
  readonly montoTotal: DecimalMoney;
  /** Descuentos individuales calculados (R-DES-02). Vacío si no hay descuentos. */
  readonly descuentos: readonly DiscountResult[];
  /** R-LIN-03. Redondeado en STAGE_2_SUBTOTAL. */
  readonly subTotal: DecimalMoney;
  /**
   * R-BAS-01. Redondeado en STAGE_4_BASE_IMPONIBLE.
   * Undefined cuando tipoDocumento es FEE o REP (Condición 4, R-BAS-03).
   */
  readonly baseImponible: DecimalMoney | undefined;
  /** Impuestos calculados por el pipeline. */
  readonly impuestos: readonly TaxResult[];
  /**
   * R-ASU-01. Redondeado en STAGE_7_IMPUESTO_ASUMIDO_EMISOR.
   * Undefined cuando tipoDocumento es FEE, FEC o REP (Condición 4).
   * "0.00000" cuando es obligatorio (FE, TE) pero no hay impuestos asumidos.
   */
  readonly impuestoAsumidoEmisorFabrica: DecimalMoney | undefined;
  /**
   * R-NET-01. Redondeado en STAGE_6_IMPUESTO_NETO.
   * Undefined cuando tipoDocumento es FEE (Condición 4).
   */
  readonly impuestoNeto: DecimalMoney | undefined;
  /** R-TOT-01. Redondeado en STAGE_7_MONTO_TOTAL_LINEA. */
  readonly montoTotalLinea: DecimalMoney;
  /**
   * Trazabilidad de reglas aplicadas en el pipeline.
   * Permite auditar qué reglas normativas se activaron y en qué orden.
   */
  readonly reglasAplicadas: readonly string[];
}
