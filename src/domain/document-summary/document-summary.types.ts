import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';
import type { LineCalculationResult } from '../pipeline/line-calculation.types.js';
import type { DecimalMoney } from '../value-objects/decimal-values.js';

/**
 * Códigos de tipo de documento para OtrosCargos (Nota 16, pág. 80).
 *
 * Fundamento: Anexo 1 v4.4, Nota 16, pág. 80.
 */
export const OTROS_CARGOS_TIPOS = [
  '01', // Contribución parafiscal
  '02', // Timbre de la Cruz Roja
  '03', // Timbre de Benemérito Cuerpo de Bomberos de Costa Rica
  '04', // Cobro de un tercero
  '05', // Costos de Exportación
  '06', // Impuesto de servicio 10%
  '07', // Timbre de Colegios Profesionales
  '08', // Depósitos de Garantía
  '09', // Multas o Penalizaciones
  '10', // Intereses Moratorios
  '99', // Otros Cargos
] as const;

export type OtrosCargosTipo = (typeof OTROS_CARGOS_TIPOS)[number];

/**
 * Identificación de un tercero para OtrosCargos con código 04 (Cobro de un tercero).
 *
 * Fundamento: Anexo 1 v4.4, pág. 48 — IdentificacionTercero.
 * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
 * Obligatorio cuando TipoDocumentoOC = "04".
 */
export interface IdentificacionTercero {
  /**
   * Tipo de identificación del tercero (Nota 4).
   * String fijo de 2 posiciones.
   */
  readonly tipo: string;
  /**
   * Número de cédula física/jurídica/NITE/DIMEX/Extranjero No Domiciliado.
   * Máximo 20 caracteres.
   */
  readonly numero: string;
}

/**
 * Un cargo adicional del nodo OtrosCargos.
 *
 * Fundamento: Anexo 1 v4.4, págs. 47–49.
 * El nodo OtrosCargos tiene cardinalidad {0,15}: de 0 a 15 repeticiones.
 * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
 *
 * MontoCargo es un importe INFORMADO por el emisor, no calculado por la API.
 * El Anexo 1 no define fórmula para derivar MontoCargo desde PorcentajeOC.
 */
export interface OtroCargo {
  /**
   * Tipo de documento del cargo (Nota 16, pág. 80).
   * Obligatorio. String fijo de 2 posiciones.
   * Fundamento: pág. 47 — TipoDocumentoOC, Condición 1.
   */
  readonly tipoDocumentoOC: OtrosCargosTipo;
  /**
   * Descripción del tipo de cargo cuando tipoDocumentoOC = "99".
   * Obligatorio si tipoDocumentoOC = "99". Mínimo 5, máximo 100 caracteres.
   * Fundamento: pág. 48 — TipoDocumentoOTROS, Condición 2.
   */
  readonly tipoDocumentoOTROS?: string | undefined;
  /**
   * Identificación del tercero. Obligatorio cuando tipoDocumentoOC = "04".
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 48 — IdentificacionTercero.
   */
  readonly identificacionTercero?: IdentificacionTercero | undefined;
  /**
   * Nombre o razón social del tercero. Obligatorio cuando tipoDocumentoOC = "04".
   * Condición 2 en FE/FEC/TE/NC/ND; 4 en FEE y REP.
   * Fundamento: pág. 49 — NombreTercero.
   */
  readonly nombreTercero?: string | undefined;
  /**
   * Descripción del cargo. Obligatorio.
   * Máximo 160 caracteres. Sin mínimo normativo (pág. 49 no establece longitud mínima).
   * Fundamento: pág. 49 — Detalle, Condición 1.
   */
  readonly detalle: string;
  /**
   * Porcentaje del cargo cuando aplica. Opcional.
   * Decimal(9,5). Informativo/referencial — no se usa para calcular MontoCargo.
   * Fundamento: pág. 49 — PorcentajeOC, Condición 2.
   */
  readonly porcentajeOC?: string | undefined;
  /**
   * Monto total del cargo. Obligatorio. Debe ser > 0.
   * Decimal(18,5). Importe informado por el emisor.
   * Fundamento: pág. 49 — MontoCargo, Condición 1.
   */
  readonly montoCargo: string;
}

/**
 * Asociación explícita entre un resultado de línea calculado (Fase 1) y su código CAByS.
 *
 * Diseño: registro vinculado explícitamente (no dos arreglos paralelos por posición).
 * El `numeroLinea` debe coincidir con el `numeroLinea` del `LineCalculationResult`
 * correspondiente. La unicidad de `numeroLinea` en `lineasCalculadas` se valida
 * en el dominio (`calcularResumenDocumental`) antes de cualquier modalidad de cálculo.
 *
 * Fundamento: Decisión arquitectónica aprobada — `codigoCABYS` no se propaga en
 * `LineCalculationResult`; la clasificación servicio/mercancía pertenece a la
 * agregación documental de Fase 2.
 *
 * Referencia normativa: Anexo 1 v4.4, pág. 26 — CodigoCABYS String(13).
 */
export interface LineaConCABYS {
  /**
   * Número de línea. Debe coincidir con el `numeroLinea` del `LineCalculationResult`
   * correspondiente en `lineasCalculadas`.
   */
  readonly numeroLinea: number;
  /**
   * Código CAByS de la línea (String 1–13 dígitos numéricos).
   * El primer dígito determina la clasificación servicio/mercancía.
   * Fundamento: Anexo 1 v4.4, págs. 26 y 50–52.
   */
  readonly codigoCABYS: string;
}

/**
 * Entrada del servicio de cálculo documental (Fase 2).
 *
 * Recibe los resultados ya calculados por `LineCalculationService` (Fase 1)
 * y los agrega para producir los totales del `ResumenFactura`.
 *
 * El campo `lineasConCABYS` es opcional. Cuando se provee:
 * - Habilita el cálculo de totales por categoría (5B).
 * - Debe contener exactamente una entrada por cada línea en `lineasCalculadas`.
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
  /**
   * Asociación explícita de código CAByS por línea (Incremento 5B).
   * Opcional. Cuando se provee, habilita los totales por categoría.
   * Debe contener exactamente una entrada por cada `numeroLinea` en `lineasCalculadas`.
   */
  readonly lineasConCABYS?: readonly LineaConCABYS[] | undefined;
  /**
   * Cargos adicionales del nodo OtrosCargos (Incremento 5D).
   * Opcional. Máximo 15 elementos.
   * Condición 4 en REP: si se proveen cargos con tipoDocumento=REP, se rechaza.
   * Fundamento: Anexo 1 v4.4, págs. 47–49.
   */
  readonly otrosCargos?: readonly OtroCargo[] | undefined;
}

/**
 * Totales por categoría de venta (Incremento 5B).
 *
 * Campos calculados cuando se provee `lineasConCABYS` en la entrada.
 * Todos son Condición 2 (Condicional) — se emiten solo cuando aplica la condición.
 * Condición 4 (Inexistente) en REP para todos estos campos (págs. 50–52).
 *
 * Fundamento: Anexo 1 v4.4, págs. 50–52.
 */
export interface TotalesCategorias {
  /**
   * Total servicios gravados con IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 50 — "cuando se seleccionen códigos CAByS que correspondan
   * a un servicio y el servicio este gravado con IVA".
   * Fórmula (sin exoneración): Σ MontoTotal de líneas servicio con IVA > 0%,
   * menos líneas con IVACobradoFabrica=02.
   */
  readonly totalServGravados?: DecimalMoney | undefined;

  /**
   * Total servicios exentos de IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 51 — "cuando se seleccionen códigos CAByS que correspondan
   * a un servicio y el servicio este exento de IVA (código 10 de tarifa exenta)".
   */
  readonly totalServExentos?: DecimalMoney | undefined;

  /**
   * Total servicios exonerados del IVA.
   * Implementado parcialmente en 5C (bloqueo selectivo AMB-5C-01).
   * Se calcula cuando la categoría tiene solo líneas exoneradas (sin gravadas sin
   * exoneración, sin denominador cero, sin específico, sin inconsistencia TotalVentaNeta).
   * Bloqueado con NormativePendingValidationError en los demás casos.
   */
  readonly totalServExonerado?: DecimalMoney | undefined;

  /**
   * Total servicios no sujetos de IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 51 — "cuando se seleccionen códigos CAByS que correspondan
   * a un servicio y el servicio sea No Sujeto de IVA (códigos 01 y 11 de la nota 8.1)".
   */
  readonly totalServNoSujeto?: DecimalMoney | undefined;

  /**
   * Total mercancías gravadas con IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 51 — "cuando se seleccionen códigos CAByS que correspondan
   * a una mercancía y la mercancía este gravada con IVA, con excepción de las
   * mercancías que indiquen 'IVA cobrado a nivel de fábrica' código 02".
   */
  readonly totalMercanciasGravadas?: DecimalMoney | undefined;

  /**
   * Total mercancías exentas de IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 52 — "cuando se seleccionen códigos CAByS que correspondan
   * a una mercancía y la mercancía este exenta de IVA (código 10)".
   */
  readonly totalMercanciasExentas?: DecimalMoney | undefined;

  /**
   * Total mercancías exoneradas del IVA.
   * Implementado parcialmente en 5C (bloqueo selectivo AMB-5C-01).
   * Se calcula cuando la categoría tiene solo líneas exoneradas (sin gravadas sin
   * exoneración, sin denominador cero, sin específico, sin inconsistencia TotalVentaNeta).
   * Bloqueado con NormativePendingValidationError en los demás casos.
   */
  readonly totalMercExonerada?: DecimalMoney | undefined;

  /**
   * Total mercancías no sujetas de IVA.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 52 — "cuando se seleccionen códigos CAByS que correspondan
   * a una mercancía y la mercancía sea No Sujeta de IVA (códigos 01 y 11)".
   */
  readonly totalMercNoSujeta?: DecimalMoney | undefined;

  /**
   * Total gravado = TotalServGravados + TotalMercanciasGravadas.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 52 — "Se obtiene de la suma de los campos 'total servicios
   * gravados con IVA' mas 'total de mercancías gravadas con IVA'".
   */
  readonly totalGravado?: DecimalMoney | undefined;

  /**
   * Total exento = TotalServExentos + TotalMercanciasExentas.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 52.
   */
  readonly totalExento?: DecimalMoney | undefined;

  /**
   * Total exonerado = TotalServExonerado + TotalMercExonerada.
   * Implementado parcialmente en 5C (bloqueo selectivo AMB-5C-01).
   * Presente cuando al menos una categoría tiene líneas exoneradas habilitadas.
   */
  readonly totalExonerado?: DecimalMoney | undefined;

  /**
   * Total no sujeto = TotalServNoSujeto + TotalMercNoSujeta.
   * Condición 2 en FE/FEE/FEC/TE/NC/ND; 4 en REP.
   * Fundamento: pág. 52.
   */
  readonly totalNoSujeto?: DecimalMoney | undefined;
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
 * Resultado del cálculo documental (Fase 2 — Incrementos 5A, 5B y 5C parcial).
 *
 * Contiene los totales del `ResumenFactura`.
 *
 * Campos con Condición 4 (Inexistente) para ciertos `tipoDocumento` se omiten (undefined):
 * - `totalDescuentos`: Condición 4 en REP (pág. 53).
 * - `totalImpuesto`: Condición 4 en REP (pág. 54).
 * - `totalImpAsumEmisorFabrica`: Condición 4 en FEE, FEC y REP (pág. 54).
 * - Todos los campos de `categorias`: Condición 4 en REP (págs. 50–52).
 *
 * Campos con implementación parcial o pendiente:
 * - `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`: implementados en 5C
 *   para categorías con solo líneas exoneradas; bloqueados selectivamente (AMB-5C-01).
 * - `TotalIVADevuelto`: requiere `MedioPago` y CAByS de servicios de salud (AMB-5D-01).
 *
 * Fundamento: Anexo 1 v4.4, págs. 49–56.
 */
export interface DocumentSummaryResult {
  readonly tipoDocumento: DocumentType;

  /**
   * R-RES-05: Total de venta.
   *
   * - Sin `lineasConCABYS` (5A): Σ MontoTotal para FE/FEE/FEC/TE/NC/ND (INFERIDA, aprobada).
   * - Con `lineasConCABYS` (5B/5C): TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto
   *   (VERIFICADA). TotalExonerado se suma cuando está presente (5C, bloqueo selectivo AMB-5C-01).
   * - REP: Σ MontoTotalLinea (excepción explícita, pág. 52–53, VERIFICADA).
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
   * R-RES-11: TotalVentaNeta + TotalImpuesto + TotalOtrosCargos − TotalIVADevuelto.
   * En REP: TotalComprobante = TotalVenta (pág. 56).
   *
   * Condición: 1 (Obligatorio) en todos los comprobantes.
   */
  readonly totalComprobante: DecimalMoney;

  /**
   * R-RES-OC: TotalOtrosCargos = Σ MontoCargo.
   * Fundamento: Anexo 1 v4.4, pág. 54 — "Se obtiene de la suma de todos los
   * campos Monto del cargo".
   *
   * Condición: 2 (Condicional) en FE/FEE/FEC/TE/NC/ND; 4 (Inexistente) en REP.
   * Presente solo cuando se proveen `otrosCargos` y tipoDocumento ≠ REP.
   */
  readonly totalOtrosCargos: DecimalMoney | undefined;

  /**
   * R-RES-IVA-DEV: TotalIVADevuelto.
   * Fundamento: Anexo 1 v4.4, pág. 54–55.
   *
   * PENDIENTE (AMB-5D-01): requiere MedioPago (monto pagado con tarjeta)
   * y CAByS de servicios de salud. No implementado en 5D.
   * Siempre undefined en la implementación actual.
   */
  readonly totalIVADevuelto: DecimalMoney | undefined;

  /** Reglas aplicadas en el cálculo documental (trazabilidad). */
  readonly reglasAplicadas: readonly string[];

  /**
   * Totales por categoría de venta (Incremento 5B).
   * Presente solo cuando se provee `lineasConCABYS` en la entrada y
   * `tipoDocumento` no es REP (Condición 4 en REP para todos estos campos).
   * Undefined cuando no se proveen CAByS o el comprobante es REP.
   */
  readonly categorias?: TotalesCategorias | undefined;
}
