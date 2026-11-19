import { describe, expect, it } from 'vitest';
import { DomainError } from '../../src/domain/errors/domain.error.js';
import {
  DecimalFactorIVA,
  DecimalMoney,
  DecimalQuantity,
  DecimalRate,
} from '../../src/domain/value-objects/decimal-values.js';
import {
  FiscalDecimal,
  OFFICIAL_DECIMAL_SCALES,
  ROUNDING_CHECKPOINT_POLICIES,
  ROUNDING_CHECKPOINTS,
  RoundingPolicy,
} from '../../src/domain/value-objects/rounding-policy.js';

describe('Política centralizada de redondeo (RoundingPolicy) y Value Objects decimales', () => {
  it('verifica que los 10 puntos de control tienen ROUND_HALF_UP a 5 decimales; modo y escala son VERIFICADA, momento de aplicación por nodo es INFERIDA (R-GEN-02)', () => {
    expect(ROUNDING_CHECKPOINTS).toHaveLength(10);
    for (const checkpoint of ROUNDING_CHECKPOINTS) {
      const rule = ROUNDING_CHECKPOINT_POLICIES[checkpoint];
      expect(rule.scale).toBe(OFFICIAL_DECIMAL_SCALES.MONETARY);
      expect(rule.roundingMode).toBe('ROUND_HALF_UP');
      // El modo ROUND_HALF_UP (pág. 14) y la escala Decimal(18,5) (págs. 34–47) son VERIFICADA.
      // El momento exacto de aplicación por nodo intermedio es INFERIDA (R-GEN-02):
      // Hacienda exige consistencia entre nodos (pág. 17) pero no prescribe
      // literálmente "redondea en este punto del pipeline".
      expect(rule.normativeReference.status).toBe('VERIFICADA');
      expect(rule.normativeReference.document).toBe('ANEXOS_Y_ESTRUCTURAS_V4.4.pdf');
    }
  });

  it('aplica ROUND_HALF_UP exactamente en el 6.º decimal al cerrar cada etapa oficial', () => {
    const halfWayUp = new FiscalDecimal('100.123455');
    const belowHalfWay = new FiscalDecimal('100.1234549');

    const roundedUp = DecimalMoney.fromCheckpoint(halfWayUp, 'STAGE_1_MONTO_TOTAL');
    const roundedDown = DecimalMoney.fromCheckpoint(belowHalfWay, 'STAGE_1_MONTO_TOTAL');

    expect(roundedUp.toFixedString()).toBe('100.12346');
    expect(roundedDown.toFixedString()).toBe('100.12345');
  });

  it('conserva precisión intermedia (40 dígitos) durante divisiones/multiplicaciones y redondea solo al llegar al checkpoint', () => {
    const cantidadUnidad = DecimalQuantity.of('1000.000', 'cantidadUnidadMedida');
    const volumenConsumo = DecimalRate.of('35.50', 'volumenUnidadConsumo');
    const impuestoUnidad = DecimalMoney.of('21.50000', 'impuestoUnidad');

    const ratioSinRedondeoPrematuro = cantidadUnidad
      .toRawDecimal()
      .dividedBy(volumenConsumo.toRawDecimal());
    const montoCalculado = impuestoUnidad.multiplyAndRoundAt(
      ratioSinRedondeoPrematuro,
      'STAGE_3_IMPUESTO_ESPECIFICO',
    );

    expect(montoCalculado.toFixedString()).toBe('605.63380');
  });

  it('opera correctamente con DecimalMoney (add, subtract, comparaciones, serialización JSON)', () => {
    const a = DecimalMoney.of('0.10000');
    const b = DecimalMoney.of('0.20000');
    const sum = a.add(b);
    const diff = b.subtract(a);

    expect(sum.toFixedString()).toBe('0.30000');
    expect(JSON.stringify(sum)).toBe('"0.30000"');
    expect(diff.toFixedString()).toBe('0.10000');
    expect(DecimalMoney.ZERO.isZero()).toBe(true);
    expect(b.greaterThan(a)).toBe(true);
    expect(a.lessThan(b)).toBe(true);
    expect(sum.greaterThanOrEqualTo(DecimalMoney.of('0.30000'))).toBe(true);
    expect(sum.equals(DecimalMoney.of('0.30000'))).toBe(true);
  });

  it('calcula IVA con DecimalRate.asUnitFraction() y DecimalFactorIVA sin errores de punto flotante', () => {
    const base = DecimalMoney.of('950000.00000', 'baseImponible');
    const tarifa13 = DecimalRate.of('13.00', 'tarifa');
    const montoIva = base.multiplyAndRoundAt(tarifa13.asUnitFraction(), 'STAGE_5_MONTO_IVA');
    expect(montoIva.toFixedString()).toBe('123500.00000');
    expect(tarifa13.toFixedString()).toBe('13.00');
    expect(tarifa13.greaterThan(DecimalRate.of('8.00'))).toBe(true);
    expect(tarifa13.equals(DecimalRate.of('13.0'))).toBe(true);

    const factorBienesUsados = DecimalFactorIVA.of('0.0385', 'factorCalculoIVA');
    expect(factorBienesUsados.toFixedString()).toBe('0.0385');
    const montoBienesUsados = base.multiplyAndRoundAt(factorBienesUsados, 'STAGE_5_MONTO_IVA');
    expect(montoBienesUsados.toFixedString()).toBe('36575.00000');
  });

  it('valida DecimalQuantity (hasta 13 enteros y 3 decimales, estrictamente mayor que cero)', () => {
    const qty = DecimalQuantity.of('12.5', 'cantidad');
    expect(qty.toFixedString()).toBe('12.500');
    expect(RoundingPolicy.roundToScale(qty.toRawDecimal(), 3).toFixed(3)).toBe('12.500');

    expect(() => DecimalQuantity.of('0.000', 'cantidad')).toThrow(DomainError);
    expect(() => DecimalQuantity.of('1.1234', 'cantidad')).toThrow(DomainError);
  });

  it('rechaza formatos inválidos, notación científica, negativos, exceso de enteros (>13) y exceso de decimales (>5)', () => {
    expect(() => DecimalMoney.of('1e5', 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_DECIMAL_FORMAT' }),
    );
    expect(() => DecimalMoney.of('abc', 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_DECIMAL_FORMAT' }),
    );
    expect(() => DecimalMoney.of('-10.00000', 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'DECIMAL_OUT_OF_RANGE' }),
    );
    expect(() => DecimalMoney.of('0.00000', 'montoDescuento', { allowZero: false })).toThrow(
      expect.objectContaining({ codigo: 'DECIMAL_OUT_OF_RANGE' }),
    );
    expect(() => DecimalMoney.of('12345678901234.00', 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'DECIMAL_PRECISION_EXCEEDED' }),
    );
    expect(() => DecimalMoney.of('100.123456', 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'DECIMAL_PRECISION_EXCEEDED' }),
    );
    expect(() => DecimalFactorIVA.of('0.0000', 'factorCalculoIVA')).toThrow(
      expect.objectContaining({ codigo: 'DECIMAL_OUT_OF_RANGE' }),
    );
  });

  it('rechaza valores no finitos o primitivos inválidos pasados por coerción de tipos', () => {
    const nanDecimal = new FiscalDecimal(NaN);
    expect(() => DecimalMoney.fromCheckpoint(nanDecimal, 'STAGE_1_MONTO_TOTAL')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_DECIMAL_FORMAT' }),
    );
    expect(() => DecimalMoney.of(123.45 as unknown as string, 'precioUnitario')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_DECIMAL_FORMAT' }),
    );
  });
});
