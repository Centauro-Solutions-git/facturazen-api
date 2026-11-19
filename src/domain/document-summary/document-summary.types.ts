import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';
import type { LineCalculationResult } from '../pipeline/line-calculation.types.js';
import type { DecimalMoney } from '../value-objects/decimal-values.js';

/**
 * Entrada del servicio de cálculo documental (Fase 2 — Incremento 5A).
 *
 * Recibe los resultados ya calculados por `LineCalculationService` (Fase 1)
 * y los agrega para producir los totales del `ResumenFactura`.
 *
 * Fundamento: Anexo 1 v4.4, págs. 49–56.
 */
export interface DocumentSummaryInput {
  readonly tipoDocumento: DocumentType;
  /**
   * Resultados calculados por `LineCalculationService` (Fase 1).
   * Deben corresponder todos al mismo `tipoDocumento`.
   * No puede estar vacío.
   */
  readonly lineasCalculadas: readonly LineCalculationResult[];
}

/**
 * Desglose de impuesto por código (nodo `TotalDesgloseImpuesto` del XML).
 *
 * Fundamento: Anexo 1 v4.4, págs. 53–54.
 * - `TotalMontoImpuesto`: Σ Monto por código de impuesto cobrado en el comprobante.
 *   Cuando el impuesto es asumido por el emisor, se indica tarifa y monto igual a 0.
 */
export interface ImpuestoDesglose {
  /** Código de impuesto (Nota 8, pág. 71). */
  readonly codigo: TaxCode;
  /**
   * Código de tarifa IVA (Nota 8.1, pág. 72).
   * Null para impuestos específicos (03, 05, 06, 12) que no tienen CodigoTarifaIVA.
   */
  readonly codigoTarifaIVA: IvaTariffCode | null;
  /**
   * Suma de montos de impuesto por código en el comprobante.
   * Cuando el impuesto es asumido por el emisor, este valor es 0.
   * Fundamento: pág. 54 — "en los casos en que el impuesto sea asumido por el emisor
   * o cobrado a nivel de fábrica, se indicará la tarifa y el monto igual a 0".
   */
  readonly totalMontoImpuesto: DecimalMoney;
}

/**
 * Resultado del cálculo documental (Fase 2 — Incremento 5A).
 *
 * Contiene los totales del `ResumenFactura` calculables sin clasificación
 * por servicio/mercancía (sin `codigoCABYS`).
 *
 * Campos con Condición 4 (Inexistente) para ciertos `tipoDocumento` se omiten (undefined):
 * - `totalDescuentos`: Condición 4 en REP (pág. 53).
 * - `totalImpuesto`: Condición 4 en REP (pág. 54).
 * - `totalImpAsumEmisorFabrica`: Condición 4 en FEE, FEC y REP (pág. 54).
 *
 * Campos pendientes de implementación (Incrementos 5B–5D):
 * - `TotalServGravados`, `TotalMercanciasGravadas` y variantes: requieren `codigoCABYS` (5B).
 * - `TotalGravado`, `TotalExento`, `TotalExonerado`, `TotalNoSujeto`: derivados de 5B.
 * - `TotalOtrosCargos`: requiere nodo `OtrosCargos` (5D).
 * - `TotalIVADevuelto`: requiere `MedioPago` y CAByS de servicios de salud (5D).
 *
 * Fundamento: Anexo 1 v4.4, págs. 49–56.
 */
export interface DocumentSummaryResult {
  readonly tipoDocumento: DocumentType;

  /**
   * R-RES-05 (parcial, 5A): Suma de MontoTotal de todas las líneas (venta bruta).
   *
   * Nota de implementación (5A): El Anexo 1 (pág. 52–53) define TotalVenta como
   * TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto para FE/FEE/FEC/TE/NC/ND,
   * y como Σ MontoTotalLinea para REP. En 5A, sin clasificación por CAByS, se usa
   * Σ MontoTotal para FE/FEE/FEC/TE/NC/ND (venta bruta antes de descuentos e impuestos)
   * y Σ MontoTotalLinea para REP (excepción explícita del Anexo). Esta es una decisión
   * de contrato interno (INFERIDA, aprobada). La fórmula oficial por categorías se
   * implementará en el Incremento 5B.
   *
   * Condición: 1 (Obligatorio) en todos los comprobantes.
   */
  readonly totalVenta: DecimalMoney;

  /**
   * R-RES-06: Suma de todos los MontoDescuento de todas las líneas.
   * Fundamento: pág. 53 — "Se obtiene de la suma de todos los campos de
   * 'monto de descuentos concedidos'."
   *
   * Condición: 2 (Condicional) en FE/FEE/FEC/TE/NC/ND; 4 (Inexistente) en REP.
   * Undefined cuando tipoDocumento es REP.
   */
  readonly totalDescuentos: DecimalMoney | undefined;

  /**
   * R-RES-07: TotalVenta − TotalDescuentos.
   * Fundamento: pág. 53 — "Se obtiene de la resta de los campos 'total venta'
   * menos 'total descuento'."
   * En REP: TotalVentaNeta = TotalVenta (no hay descuentos).
   *
   * Condición: 1 (Obligatorio) en todos los comprobantes.
   */
  readonly totalVentaNeta: DecimalMoney;

  /**
   * R-RES-08 (TotalDesgloseImpuesto): Desglose de impuestos por código.
   * Fundamento: págs. 53–54.
   * Array vacío cuando no hay impuestos en el comprobante.
   *
   * Condición: 2 (Condicional) en todos los comprobantes.
   */
  readonly totalDesgloseImpuesto: readonly ImpuestoDesglose[];

  /**
   * R-RES-09: Suma de ImpuestoNeto de todas las líneas donde ImpuestoNeto existe.
   * Fundamento: pág. 54 — "El mismo se obtiene de la suma de todos los campos
   * denominados 'Monto del impuesto' de las líneas que no poseen exoneración más
   * todos los campos 'Impuesto Neto' de las líneas que si poseen exoneración o se
   * hayan calculado 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'."
   *
   * Condición: 2 (Condicional) en FE/FEE/FEC/TE/NC/ND; 4 (Inexistente) en REP.
   * Undefined cuando tipoDocumento es REP.
   */
  readonly totalImpuesto: DecimalMoney | undefined;

  /**
   * R-RES-10: Suma de ImpuestoAsumidoEmisorFabrica de todas las líneas.
   * Fundamento: pág. 54 — "el mismo se obtiene de la suma de todos los campos
   * denominados 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'."
   *
   * Condición: 2 (Condicional) en FE y TE; 4 (Inexistente) en FEE, FEC y REP.
   * Undefined cuando tipoDocumento es FEE, FEC o REP.
   */
  readonly totalImpAsumEmisorFabrica: DecimalMoney | undefined;

  /**
   * R-RES-11: TotalVentaNeta + TotalImpuesto (sin OtrosCargos ni IVADevuelto en 5A).
   * Fundamento: pág. 56 — "se obtiene de la suma de los campos 'total venta neta',
   * 'monto total del impuesto' y 'total otros cargos' menos 'total IVA devuelto'
   * en caso de contar con dichos campos."
   * En REP: TotalComprobante = TotalVenta (pág. 56).
   *
   * Condición: 1 (Obligatorio) en todos los comprobantes.
   */
  readonly totalComprobante: DecimalMoney;

  /** Reglas aplicadas en el cálculo documental (trazabilidad). */
  readonly reglasAplicadas: readonly string[];
}
