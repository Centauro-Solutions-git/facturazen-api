import { DISCOUNT_CODE_CATALOG } from '../../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../../catalogs/document-types.js';
import { DomainError } from '../../errors/domain.error.js';
import { DecimalMoney } from '../../value-objects/decimal-values.js';
import { FiscalDecimal, RoundingPolicy } from '../../value-objects/rounding-policy.js';
import type { DiscountInput, DiscountResult } from '../line-calculation.types.js';

const R_DES_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [35, 36, 37],
  sectionOrNote: 'Sección 4.2 — Descuento (págs. 35–36) y SubTotal (pág. 36); Nota 20 (pág. 81)',
  status: 'VERIFICADA' as const,
});

/**
 * Tipos de comprobante donde el campo Descuento es Condición 4 (Inexistente).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'descuento', REP = 4.
 */
const DESCUENTO_INEXISTENTE_DOCS: readonly DocumentType[] = ['REP'];

/**
 * Etapa 2 del pipeline de línea: descuentos en cascada y SubTotal.
 *
 * R-DES-01 (Estructura y validación de Descuento {0,5}):
 *   - De 0 a 5 repeticiones.
 *   - Cada descuento exige montoDescuento > 0 y codigoDescuento válido.
 *   - Código "99" exige codigoDescuentoOTRO y naturalezaDescuento (validado en Zod/condiciones).
 *   - Código "02" y mezcla "01"/"03" con otros descuentos bloqueados por NormativeGuard.
 *   Fundamento: Anexo 1 v4.4, págs. 35–36; Nota 20 pág. 81.
 *
 * R-DES-02 (Acumulación en cascada):
 *   Sea B₀ = MontoTotal. Para cada descuento i:
 *     - Validar 0 < Dᵢ ≤ Bᵢ₋₁.
 *     - Bᵢ = Bᵢ₋₁ − Dᵢ (redondeado a 5 decimales en STAGE_2_DESCUENTO_INDIVIDUAL).
 *   Fundamento: Anexo 1 v4.4, págs. 35–36.
 *
 * R-LIN-03 (SubTotal):
 *   SubTotal = MontoTotal − Σ(MontoDescuentoᵢ) ≥ 0
 *   Redondeado en STAGE_2_SUBTOTAL.
 *   Fundamento: Anexo 1 v4.4, pág. 36.
 *
 * @returns Descuentos calculados y SubTotal redondeado a 5 decimales.
 */
export function calcularDescuentosYSubTotal(
  tipoDocumento: DocumentType,
  numeroLinea: number,
  montoTotal: DecimalMoney,
  descuentos: readonly DiscountInput[] | null | undefined,
): {
  readonly descuentosCalculados: readonly DiscountResult[];
  readonly subTotal: DecimalMoney;
  readonly reglas: readonly string[];
} {
  // Descuento es Condición 4 en REP
  if (DESCUENTO_INEXISTENTE_DOCS.includes(tipoDocumento)) {
    if (descuentos && descuentos.length > 0) {
      throw new DomainError(
        'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El campo 'descuentos' tiene Condición 4 (Inexistente) en REP.`,
        [
          {
            numeroLinea,
            campo: 'descuentos',
            regla: 'CONDICION_4_DESCUENTO_REP',
            descripcion: 'Descuento es Condición 4 (Inexistente) en REP.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_DES_REF,
          },
        ],
      );
    }
    // En REP: SubTotal = MontoTotal (R-LIN-02)
    const subTotalREP = DecimalMoney.fromCheckpoint(montoTotal.toRawDecimal(), 'STAGE_2_SUBTOTAL');
    return { descuentosCalculados: [], subTotal: subTotalREP, reglas: ['R-LIN-02'] };
  }

  if (!descuentos || descuentos.length === 0) {
    // Sin descuentos: SubTotal = MontoTotal
    const subTotal = DecimalMoney.fromCheckpoint(montoTotal.toRawDecimal(), 'STAGE_2_SUBTOTAL');
    return { descuentosCalculados: [], subTotal, reglas: ['R-LIN-03'] };
  }

  if (descuentos.length > 5) {
    throw new DomainError(
      'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
      `Línea ${numeroLinea}: Se recibieron ${descuentos.length} descuentos; el máximo permitido es 5 (R-DES-01).`,
      [
        {
          numeroLinea,
          campo: 'descuentos',
          regla: 'R-DES-01',
          descripcion: 'Máximo 5 descuentos por línea (Anexo 1, pág. 35).',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_DES_REF,
        },
      ],
    );
  }

  const descuentosCalculados: DiscountResult[] = [];
  // Saldo acumulado en precisión extendida para evitar pérdida de precisión intermedia
  let saldoRaw = montoTotal.toRawDecimal();

  for (let i = 0; i < descuentos.length; i++) {
    const desc = descuentos[i];
    if (desc === undefined) continue;

    const discountMeta = DISCOUNT_CODE_CATALOG[desc.codigoDescuento];

    // Verificar que el código de descuento esté verificado (AMB-06 ya bloqueado por NormativeGuard)
    if (discountMeta.status !== 'VERIFICADA') {
      throw new DomainError(
        'NORMATIVE_RULE_PENDING_VALIDATION',
        `Línea ${numeroLinea}: El código de descuento '${desc.codigoDescuento}' no está verificado (${discountMeta.status}).`,
        [
          {
            numeroLinea,
            campo: `descuentos[${i}].codigoDescuento`,
            regla: 'AMB-06',
            descripcion: `Código de descuento '${desc.codigoDescuento}' bloqueado.`,
            estadoNormativo: discountMeta.status,
            referenciaNormativa: discountMeta.normativeReference,
          },
        ],
      );
    }

    const montoDescuentoRaw = new FiscalDecimal(desc.montoDescuento);

    // Validar 0 < Dᵢ ≤ Bᵢ₋₁ (R-DES-02)
    if (montoDescuentoRaw.lessThanOrEqualTo(0)) {
      throw new DomainError(
        'DECIMAL_OUT_OF_RANGE',
        `Línea ${numeroLinea}: El descuento [${i}] debe ser mayor que cero (R-DES-02).`,
        [
          {
            numeroLinea,
            campo: `descuentos[${i}].montoDescuento`,
            regla: 'R-DES-02',
            descripcion: 'MontoDescuento debe ser > 0.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_DES_REF,
          },
        ],
      );
    }

    if (montoDescuentoRaw.greaterThan(saldoRaw)) {
      throw new DomainError(
        'DISCOUNT_EXCEEDS_SUBTOTAL',
        `Línea ${numeroLinea}: El descuento [${i}] (${desc.montoDescuento}) supera el saldo disponible (${saldoRaw.toFixed(5)}) (R-DES-02).`,
        [
          {
            numeroLinea,
            campo: `descuentos[${i}].montoDescuento`,
            regla: 'R-DES-02',
            descripcion: `MontoDescuento ${desc.montoDescuento} > saldo ${saldoRaw.toFixed(5)}.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_DES_REF,
          },
        ],
      );
    }

    // Redondear MontoDescuento individual a 5 decimales (STAGE_2_DESCUENTO_INDIVIDUAL)
    const montoDescuentoRedondeado = RoundingPolicy.roundAtCheckpoint(
      montoDescuentoRaw,
      'STAGE_2_DESCUENTO_INDIVIDUAL',
    );
    const montoDescuento = DecimalMoney.fromCheckpoint(
      montoDescuentoRedondeado,
      'STAGE_2_DESCUENTO_INDIVIDUAL',
    );

    descuentosCalculados.push({ codigoDescuento: desc.codigoDescuento, montoDescuento });

    // Actualizar saldo con precisión extendida
    saldoRaw = saldoRaw.minus(montoDescuentoRedondeado);
  }

  // SubTotal = saldo final redondeado a 5 decimales (STAGE_2_SUBTOTAL)
  const subTotal = DecimalMoney.fromCheckpoint(saldoRaw, 'STAGE_2_SUBTOTAL');

  return { descuentosCalculados, subTotal, reglas: ['R-DES-01', 'R-DES-02', 'R-LIN-03'] };
}
