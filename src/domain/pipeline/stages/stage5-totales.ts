import type { DocumentType } from '../../catalogs/document-types.js';
import { DecimalMoney } from '../../value-objects/decimal-values.js';
import { FiscalDecimal } from '../../value-objects/rounding-policy.js';
import type { TaxResult } from '../line-calculation.types.js';

/**
 * Tipos de comprobante donde ImpuestoAsumidoEmisorFabrica es Condición 4 (Inexistente).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'impuestoAsumidoEmisorFabrica'.
 * FEE = 4, FEC = 4, REP = 4.
 */
const IMPUESTO_ASUMIDO_INEXISTENTE_DOCS: readonly DocumentType[] = ['FEE', 'FEC', 'REP'];

/**
 * Tipos de comprobante donde ImpuestoAsumidoEmisorFabrica es Condición 1 (Obligatorio).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'impuestoAsumidoEmisorFabrica'.
 * FE = 1, TE = 1.
 */
const IMPUESTO_ASUMIDO_OBLIGATORIO_DOCS: readonly DocumentType[] = ['FE', 'TE'];

/**
 * Tipos de comprobante donde ImpuestoNeto es Condición 4 (Inexistente).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'impuestoNeto'.
 * FEE = 4.
 */
const IMPUESTO_NETO_INEXISTENTE_DOCS: readonly DocumentType[] = ['FEE'];

/**
 * Etapa 5 del pipeline de línea: totales finales de la línea.
 *
 * R-ASU-01 (ImpuestoAsumidoEmisorFabrica):
 *   Suma de (Montoⱼ − MontoExoneracionⱼ) para impuestos donde esAsumidoPorEmisor = true.
 *   Fundamento literal (pág. 46): "en caso de aplicarse una exoneración se calculará como
 *   la resta entre el Monto del Impuesto menos el Monto Exonerado".
 *   - Condición 4 (Inexistente) en FEE, FEC y REP → undefined.
 *   - Condición 1 (Obligatorio) en FE y TE → "0.00000" si no hay impuestos asumidos.
 *   - Condición 2 (Condicional) en NC y ND → undefined si no hay impuestos asumidos.
 *   Fundamento: Anexo 1 v4.4, págs. 46–47.
 *
 * R-NET-01 (ImpuestoNeto):
 *   Suma de Montoᵢ para impuestos donde esAsumidoPorEmisor = false.
 *   - Condición 4 (Inexistente) en FEE → undefined.
 *   Fundamento: Anexo 1 v4.4, págs. 46–47.
 *
 * R-TOT-01 (MontoTotalLinea):
 *   MontoTotalLinea = SubTotal + ImpuestoNeto
 *   En FEE (ImpuestoNeto Condición 4): MontoTotalLinea = SubTotal.
 *   Fundamento: Anexo 1 v4.4, pág. 47; Bitácora 4.4.0 ítem 95.
 */
export function calcularTotalesLinea(
  tipoDocumento: DocumentType,
  subTotal: DecimalMoney,
  taxResults: readonly TaxResult[],
): {
  readonly impuestoAsumidoEmisorFabrica: DecimalMoney | undefined;
  readonly impuestoNeto: DecimalMoney | undefined;
  readonly montoTotalLinea: DecimalMoney;
  readonly reglas: readonly string[];
} {
  const reglas: string[] = [];

  // R-ASU-01: ImpuestoAsumidoEmisorFabrica
  let impuestoAsumidoEmisorFabrica: DecimalMoney | undefined;

  if (!IMPUESTO_ASUMIDO_INEXISTENTE_DOCS.includes(tipoDocumento)) {
    // R-ASU-01: ImpuestoAsumidoEmisorFabrica = Σ(Monto_j − MontoExoneracion_j)
    // Fundamento: pág. 46 — "en caso de aplicarse una exoneración se calculará como
    // la resta entre el Monto del Impuesto menos el Monto Exonerado".
    const sumaAsumidosRaw = taxResults
      .filter((t) => t.esAsumidoPorEmisor)
      .reduce((acc, t) => {
        const exo = t.montoExoneracion?.toRawDecimal() ?? new FiscalDecimal(0);
        return acc.plus(t.monto.toRawDecimal()).minus(exo);
      }, new FiscalDecimal(0));

    const hayAsumidos = taxResults.some((t) => t.esAsumidoPorEmisor);

    if (hayAsumidos) {
      impuestoAsumidoEmisorFabrica = DecimalMoney.fromCheckpoint(
        sumaAsumidosRaw,
        'STAGE_7_IMPUESTO_ASUMIDO_EMISOR',
      );
      reglas.push('R-ASU-01');
    } else if (IMPUESTO_ASUMIDO_OBLIGATORIO_DOCS.includes(tipoDocumento)) {
      // FE y TE: obligatorio aunque sea cero
      impuestoAsumidoEmisorFabrica = DecimalMoney.ZERO;
      reglas.push('R-ASU-01');
    }
    // NC y ND (Condición 2): undefined si no hay impuestos asumidos
  }

  // R-NET-01: ImpuestoNeto
  let impuestoNeto: DecimalMoney | undefined;

  if (!IMPUESTO_NETO_INEXISTENTE_DOCS.includes(tipoDocumento)) {
    // ImpuestoNeto = Σ(Monto_i - MontoExoneracion_i) para impuestos no asumidos por el emisor
    // Fundamento: pág. 47 — "Monto del Impuesto menos Monto del Impuesto Exonerado"
    const sumaNetosRaw = taxResults
      .filter((t) => !t.esAsumidoPorEmisor)
      .reduce((acc, t) => {
        const exo = t.montoExoneracion?.toRawDecimal() ?? new FiscalDecimal(0);
        return acc.plus(t.monto.toRawDecimal()).minus(exo);
      }, new FiscalDecimal(0));

    impuestoNeto = DecimalMoney.fromCheckpoint(sumaNetosRaw, 'STAGE_6_IMPUESTO_NETO');
    reglas.push('R-NET-01');
  }

  // R-TOT-01: MontoTotalLinea = SubTotal + ImpuestoNeto
  // En FEE (ImpuestoNeto Condición 4): MontoTotalLinea = SubTotal
  const impuestoNetoRaw =
    impuestoNeto !== undefined ? impuestoNeto.toRawDecimal() : new FiscalDecimal(0);

  const montoTotalLineaRaw = subTotal.toRawDecimal().plus(impuestoNetoRaw);
  const montoTotalLinea = DecimalMoney.fromCheckpoint(
    montoTotalLineaRaw,
    'STAGE_7_MONTO_TOTAL_LINEA',
  );
  reglas.push('R-TOT-01');

  return { impuestoAsumidoEmisorFabrica, impuestoNeto, montoTotalLinea, reglas };
}
