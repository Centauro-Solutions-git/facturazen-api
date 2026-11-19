import type { DiscountCode } from '../../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../../catalogs/document-types.js';
import { DecimalMoney } from '../../value-objects/decimal-values.js';

/**
 * Tipos de comprobante donde BaseImponible es Condición 4 (Inexistente).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'baseImponible', FEE = 4, REP = 4.
 */
const BASE_IMPONIBLE_INEXISTENTE_DOCS: readonly DocumentType[] = ['FEE', 'REP'];

/**
 * Etapa 3b del pipeline de línea: determinación de BaseImponible.
 *
 * R-BAS-01 (Cálculo estándar sin impuestos específicos):
 *   BaseImponible = SubTotal.
 *   En regalías/bonificaciones (CodigoDescuento ∈ {"01","03"} único):
 *     SubTotal = 0 → BaseImponible = 0.
 *     La base INTERNA del IVA es MontoTotal (R-IVA-05), no este campo XML.
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *
 * R-BAS-02 (Con impuestos específicos que suman a BaseImponible):
 *   BaseImponible = SubTotal + Σ(Monto_j) para impuestos con addsToIvaBaseImponible = true.
 *   Aplica cuando hay impuestos específicos de códigos 05 o 12 en la línea
 *   (pág. 37: BaseImponible = SubTotal + Monto_02 + Monto_04 + Monto_05 + Monto_12).
 *   Los códigos 03 y 06 NO integran BaseImponible (no están listados en pág. 37).
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *
 * R-BAS-03 (Inexistente en FEE y REP):
 *   BaseImponible tiene Condición 4 → se omite del resultado (undefined).
 *   Fundamento: Anexo 1 v4.4, pág. 37; LINE_FIELD_CONDITION_MATRIX.
 *
 * Nota crítica de diseño:
 *   El campo XML BaseImponible SIEMPRE se calcula por la fórmula de la pág. 37
 *   (SubTotal + impuestos específicos que la integran). En regalías/bonificaciones
 *   al 100%, SubTotal = 0 → BaseImponible = 0. La base interna del IVA en ese
 *   escenario es MontoTotal (R-IVA-05), pero eso NO modifica este campo XML.
 *   Son conceptos distintos e independientes.
 *
 * @param tipoDocumento Tipo de comprobante.
 * @param subTotal SubTotal calculado en Etapa 2.
 * @param codigosDescuento Códigos de descuento de la línea (para documentar el escenario).
 * @param sumaImpuestosEspecificos Suma de montos de impuestos específicos con addsToIvaBaseImponible = true.
 * @returns BaseImponible redondeada a 5 decimales, o undefined si es Condición 4.
 */
export function calcularBaseImponible(
  tipoDocumento: DocumentType,
  subTotal: DecimalMoney,
  codigosDescuento: readonly DiscountCode[],
  sumaImpuestosEspecificos: DecimalMoney = DecimalMoney.ZERO,
): {
  readonly baseImponible: DecimalMoney | undefined;
  readonly regla: string;
} {
  // R-BAS-03: Condición 4 en FEE y REP
  if (BASE_IMPONIBLE_INEXISTENTE_DOCS.includes(tipoDocumento)) {
    return { baseImponible: undefined, regla: 'R-BAS-03' };
  }

  const esRegalia =
    codigosDescuento.length === 1 && (codigosDescuento[0] === '01' || codigosDescuento[0] === '03');

  const hayEspecificos = !sumaImpuestosEspecificos.isZero();

  // R-BAS-02: BaseImponible = SubTotal + Σ(ImpuestosEspecíficos)
  if (hayEspecificos) {
    const baseRaw = subTotal.toRawDecimal().plus(sumaImpuestosEspecificos.toRawDecimal());
    const baseImponible = DecimalMoney.fromCheckpoint(baseRaw, 'STAGE_4_BASE_IMPONIBLE');
    return { baseImponible, regla: 'R-BAS-02' };
  }

  // R-BAS-01: BaseImponible = SubTotal (caso general, sin impuestos específicos)
  // En regalías/bonificaciones al 100%: SubTotal = 0 → BaseImponible = 0 (correcto por R-BAS-01).
  const regla = esRegalia
    ? 'R-BAS-01 (regalía/bonificación: BaseImponible=SubTotal=0)'
    : 'R-BAS-01';

  const baseImponible = DecimalMoney.fromCheckpoint(
    subTotal.toRawDecimal(),
    'STAGE_4_BASE_IMPONIBLE',
  );

  return { baseImponible, regla };
}
