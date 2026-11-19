import type { DiscountCode, FactoryIvaCode } from '../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';

/**
 * Representa un ítem de `InformacionReferencia` en el modelo de dominio (págs. 57–58).
 */
export interface ReferenceInfoInput {
  readonly tipoDocIR: string;
  readonly numero: string;
  readonly fechaEmisionIR: string;
  readonly codigo: string;
  readonly razon?: string | undefined;
}

/**
 * Representa un descuento de línea en el modelo de dominio (`LineaDetalle > Descuento`, págs. 35–36).
 */
export interface LineDiscountInput {
  readonly montoDescuento: string;
  readonly codigoDescuento: DiscountCode;
  readonly codigoDescuentoOTRO?: string | null | undefined;
  readonly naturalezaDescuento?: string | null | undefined;
}

/**
 * Subestructura `DatosImpuestoEspecifico` (`LineaDetalle > Impuesto > DatosImpuestoEspecifico`, págs. 39–41).
 */
export interface SpecificTaxDataInput {
  readonly cantidadUnidadMedida?: string | null | undefined;
  readonly porcentaje?: number | null | undefined;
  readonly proporcion?: string | null | undefined;
  readonly volumenUnidadConsumo?: string | null | undefined;
  readonly impuestoUnidad?: string | null | undefined;
}

/**
 * Subestructura `Exoneracion` (`LineaDetalle > Impuesto > Exoneracion`, págs. 44–45).
 */
export interface TaxExonerationInput {
  readonly tipoDocumentoEX1: string;
  readonly tipoDocumentoOTRO?: string | null | undefined;
  readonly numeroDocumento: string;
  readonly articulo?: number | null | undefined;
  readonly inciso?: number | null | undefined;
  readonly nombreInstitucion: string;
  readonly nombreInstitucionOTRO?: string | null | undefined;
  readonly fechaEmisionEX: string;
  readonly tarifaExonerada: string;
}

/**
 * Representa un impuesto de línea en el modelo de dominio (`LineaDetalle > Impuesto`, págs. 37–45).
 */
export interface LineTaxInput {
  readonly codigo?: TaxCode | null | undefined;
  readonly codigoImpuestoOTRO?: string | null | undefined;
  readonly codigoTarifaIVA?: IvaTariffCode | null | undefined;
  readonly tarifa?: string | null | undefined;
  readonly factorCalculoIVA?: string | null | undefined;
  readonly datosImpuestoEspecifico?: SpecificTaxDataInput | null | undefined;
  readonly exoneracion?: TaxExonerationInput | null | undefined;
  /**
   * Selector de tratamiento para código 05 (pág. 43).
   * Obligatorio cuando codigo = "05" para distinguir entre:
   * - "BEBIDA_SIN_ALCOHOL": Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)
   * - "JABON_TOCADOR": Cantidad × VolumenUnidadConsumo × ImpuestoUnidad
   */
  readonly tipoProductoEspecifico?: 'BEBIDA_SIN_ALCOHOL' | 'JABON_TOCADOR' | null | undefined;
  /** Monto manual de IVA pagado aplicable exclusivamente cuando `tipoDocumento === "REP"`. */
  readonly monto?: string | null | undefined;
}

/**
 * Representa una línea de detalle (`LineaDetalle`, págs. 26–46) para evaluación normativa.
 *
 * El campo `montoTotal` es la entrada explícita del monto del pago en REP (R-LIN-02).
 * Es distinto del `montoTotal` calculado que devuelve el pipeline como resultado.
 * En FE/FEE/FEC/TE/NC/ND este campo no aplica; el MontoTotal se calcula como
 * Cantidad × PrecioUnitario (R-LIN-01).
 */
export interface LineDetailInput {
  readonly numeroLinea: number;
  readonly codigoCABYS?: string | null | undefined;
  readonly cantidad?: string | null | undefined;
  readonly unidadMedida?: string | null | undefined;
  readonly detalle?: string | null | undefined;
  readonly precioUnitario?: string | null | undefined;
  /**
   * MontoTotal de entrada para REP (R-LIN-02, pág. 35).
   * Obligatorio en REP; Condición 4 (Inexistente) en FE/FEE/FEC/TE/NC/ND.
   * Representa el monto del pago recibido directamente, sin Cantidad × PrecioUnitario.
   */
  readonly montoTotal?: string | null | undefined;
  readonly ivaCobradoFabrica?: FactoryIvaCode | null | undefined;
  readonly baseImponibleEspecial?: string | null | undefined;
  readonly descuentos?: readonly LineDiscountInput[] | null | undefined;
  readonly impuestos?: readonly LineTaxInput[] | null | undefined;
}

/**
 * Contexto completo de solicitud de Fase 1 para evaluación por la Guardia Normativa
 * y las validaciones de condiciones por tipo de comprobante.
 *
 * Solo contiene los campos necesarios para seleccionar tratamientos tributarios
 * y ejecutar fórmulas de cálculo. Los campos de construcción del comprobante
 * ante Hacienda (`condicionVenta`, `informacionReferencia`) son responsabilidad
 * de la API interna de facturación y no forman parte del contrato de la calculadora.
 */
export interface DocumentCalculationContextInput {
  readonly tipoDocumento: DocumentType;
  readonly lineas: readonly LineDetailInput[];
}
