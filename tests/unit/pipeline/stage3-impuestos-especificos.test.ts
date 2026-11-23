import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { calcularImpuestosEspecificos } from '../../../src/domain/pipeline/stages/stage3-impuestos-especificos.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';

function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

// Cantidad de línea usada en la mayoría de los tests
const CANTIDAD_10 = '10.000';
const SUBTOTAL_1000 = money('1000.00000');

describe('Etapa 3a — calcularImpuestosEspecificos', () => {
  describe('Sin impuestos específicos', () => {
    it('array vacío: retorna resultados vacíos y suma cero', () => {
      const result = calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [], SUBTOTAL_1000);
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
      expect(result.reglas).toHaveLength(0);
    });

    it('null: retorna resultados vacíos y suma cero', () => {
      const result = calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, null, SUBTOTAL_1000);
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });

    it('solo IVA (codigo 01): no produce resultados específicos', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });
  });

  // ─── R-ESP-03: Combustibles ───────────────────────────────────────────────

  describe('R-ESP-03: Combustibles (código 03)', () => {
    it('cálculo exacto: 500.00 litros × 2.00000 ₡/litro = 1000.00000', () => {
      // CantidadUnidadMedida = total de litros gravados en la transacción (no litros/unidad)
      // Verificación independiente: 500.00 × 2.00000 = 1000.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(1);
      expect(result.especificosResults[0]?.codigo).toBe('03');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('1000.00000');
      expect(result.especificosResults[0]?.codigoTarifaIVA).toBeNull();
      expect(result.especificosResults[0]?.esAsumidoPorEmisor).toBe(false);
      expect(result.reglas).toContain('R-ESP-03');
    });

    it('Cantidad de línea diferente de 1 NO afecta el resultado (R-ESP-03 no usa Cantidad)', () => {
      // Con cantidad=1.000 y cantidad=10.000, el resultado debe ser idéntico
      // porque R-ESP-03 = CantidadUnidadMedida × ImpuestoUnidad (sin Cantidad de línea)
      const impuestos = [
        {
          codigo: '03' as const,
          datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
        },
      ];
      const r1 = calcularImpuestosEspecificos('FE', 1, '1.000', impuestos, SUBTOTAL_1000);
      const r10 = calcularImpuestosEspecificos('FE', 1, '10.000', impuestos, SUBTOTAL_1000);
      expect(r1.especificosResults[0]?.monto.toFixedString()).toBe('1000.00000');
      expect(r10.especificosResults[0]?.monto.toFixedString()).toBe('1000.00000');
    });

    it('NO suma a BaseImponible: addsToIvaBaseImponible = false (pág. 37)', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });

    it('redondeo ROUND_HALF_UP: 1.00 × 0.33333 = 0.33333 (FZ-AUD-02: cantidadUnidadMedida Decimal 7,2)', () => {
      // 1.00 × 0.33333 = 0.33333 (exacto, sin redondeo)
      // Nota FZ-AUD-02: cantidadUnidadMedida es Decimal(7,2) — máximo 2 decimales.
      // El valor anterior '1.001' (3 decimales) era incorrecto y ahora es rechazado.
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '1.00', impuestoUnidad: '0.33333' },
          },
        ],
        money('1.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.33333');
    });

    it('lanza error si falta cantidadUnidadMedida', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [{ codigo: '03', datosImpuestoEspecifico: { impuestoUnidad: '5.00000' } }],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta impuestoUnidad', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [{ codigo: '03', datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00' } }],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta datosImpuestoEspecifico completo', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [{ codigo: '03' }], SUBTOTAL_1000),
      ).toThrow(DomainError);
    });

    it('lanza error si impuestoUnidad = 0', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '03',
              datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '0' },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('error de campo faltante tiene código MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [{ codigo: '03' }], SUBTOTAL_1000);
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE');
      }
    });
  });

  // ─── R-ESP-05A: Bebidas sin alcohol ──────────────────────────────────────

  describe('R-ESP-05A: Bebidas sin alcohol (código 05, BEBIDA_SIN_ALCOHOL)', () => {
    it('cálculo exacto: 10.000 × 350.00 mL × (6.00000 / 350.00) = 60.00000', () => {
      // 10.000 × 350.00 × (6.00000 / 350.00) = 10.000 × 6.00000 = 60.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '10.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '350.00',
              volumenUnidadConsumo: '350.00',
              impuestoUnidad: '6.00000',
            },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.codigo).toBe('05');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('60.00000');
      expect(result.reglas).toContain('R-ESP-05A');
    });

    it('cálculo con división no entera: 1.000 × 355.00 × (6.00000 / 355.00) = 6.00000', () => {
      // 1.000 × 355.00 × (6.00000 / 355.00) = 6.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '1.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '355.00',
              volumenUnidadConsumo: '355.00',
              impuestoUnidad: '6.00000',
            },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('6.00000');
    });

    it('cálculo con volumen diferente: 2.000 × 500.00 × (10.00000 / 250.00) = 40.00000', () => {
      // 2.000 × 500.00 × (10.00000 / 250.00) = 2.000 × 500.00 × 0.04 = 40.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '500.00',
              volumenUnidadConsumo: '250.00',
              impuestoUnidad: '10.00000',
            },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('40.00000');
    });

    it('SÍ suma a BaseImponible: addsToIvaBaseImponible = true (pág. 37)', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '10.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '350.00',
              volumenUnidadConsumo: '350.00',
              impuestoUnidad: '6.00000',
            },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('60.00000');
    });

    it('lanza error si volumenUnidadConsumo = 0 (división por cero)', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '6.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('error de volumen cero tiene código DECIMAL_OUT_OF_RANGE', () => {
      try {
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '6.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        );
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('DECIMAL_OUT_OF_RANGE');
      }
    });

    it('lanza error si falta tipoProductoEspecifico', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '350.00',
                impuestoUnidad: '6.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta cantidadUnidadMedida en bebida', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                volumenUnidadConsumo: '350.00',
                impuestoUnidad: '6.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── R-ESP-05B: Jabones de tocador ───────────────────────────────────────

  describe('R-ESP-05B: Jabones de tocador (código 05, JABON_TOCADOR)', () => {
    it('cálculo exacto: 5.000 unidades × 100.00 g × 0.50000 ₡/g = 250.00000', () => {
      // 5.000 × 100.00 × 0.50000 = 250.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '5.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'JABON_TOCADOR',
            datosImpuestoEspecifico: { volumenUnidadConsumo: '100.00', impuestoUnidad: '0.50000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.codigo).toBe('05');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('250.00000');
      expect(result.reglas).toContain('R-ESP-05B');
    });

    it('cálculo fraccionario: 1.000 × 75.50 g × 0.33333 ₡/g = 25.16642', () => {
      // 1.000 × 75.50 × 0.33333 = 25.166415 → round₅ = 25.16642
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '1.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'JABON_TOCADOR',
            datosImpuestoEspecifico: { volumenUnidadConsumo: '75.50', impuestoUnidad: '0.33333' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('25.16642');
    });

    it('SÍ suma a BaseImponible: addsToIvaBaseImponible = true (pág. 37)', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '5.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'JABON_TOCADOR',
            datosImpuestoEspecifico: { volumenUnidadConsumo: '100.00', impuestoUnidad: '0.50000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('250.00000');
    });

    it('lanza error si falta volumenUnidadConsumo en jabón', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'JABON_TOCADOR',
              datosImpuestoEspecifico: { impuestoUnidad: '0.50000' },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si volumenUnidadConsumo = 0 en jabón', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'JABON_TOCADOR',
              datosImpuestoEspecifico: { volumenUnidadConsumo: '0', impuestoUnidad: '0.50000' },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── R-ESP-06: Tabaco ─────────────────────────────────────────────────────

  describe('R-ESP-06: Tabaco (código 06)', () => {
    it('cálculo exacto: 2.000 cajetillas × 20.00 cigarrillos × 2.50000 ₡/cigarrillo = 100.00000 (FZ-AUD-02)', () => {
      // 2.000 × 20.00 × 2.50000 = 100.00000
      // Nota FZ-AUD-02: cantidadUnidadMedida es Decimal(7,2). '20.000' era incorrecto.
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '20.00', impuestoUnidad: '2.50000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.codigo).toBe('06');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('100.00000');
      expect(result.reglas).toContain('R-ESP-06');
    });

    it('NO suma a BaseImponible: addsToIvaBaseImponible = false (pág. 37)', () => {
      // Código 06 no está en la fórmula de BaseImponible de pág. 37
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '20.00', impuestoUnidad: '2.50000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });

    it('redondeo: 1.500 × 1.00 × 3.33333 = 4.99999... → 5.00000 (FZ-AUD-02)', () => {
      // 1.500 × 1.00 × 3.33333 = 4.999995 → round₅ = 5.00000
      // Nota FZ-AUD-02: cantidadUnidadMedida '1.000' era incorrecto (3 decimales).
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '1.500',
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '1.00', impuestoUnidad: '3.33333' },
          },
        ],
        money('100.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('5.00000');
    });

    it('lanza error si falta datosImpuestoEspecifico', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [{ codigo: '06' }], SUBTOTAL_1000),
      ).toThrow(DomainError);
    });

    it('lanza error si cantidad de línea es null', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          null,
          [
            {
              codigo: '06',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '20.00',
                impuestoUnidad: '2.50000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── R-ESP-12: Cemento ────────────────────────────────────────────────────

  describe('R-ESP-12: Cemento (código 12)', () => {
    it('cálculo exacto: SubTotal 1000.00000 × 1% = 10.00000', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '12', tarifa: '1.00' }],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults[0]?.codigo).toBe('12');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('10.00000');
      expect(result.especificosResults[0]?.codigoTarifaIVA).toBeNull();
      expect(result.reglas).toContain('R-ESP-12');
    });

    it('cálculo exacto: SubTotal 750.00000 × 2% = 15.00000', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '12', tarifa: '2.00' }],
        money('750.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('15.00000');
    });

    it('redondeo ROUND_HALF_UP: SubTotal 333.33333 × 1% = 3.33333', () => {
      // 333.33333 × 0.01 = 3.3333333 → round₅ = 3.33333
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '12', tarifa: '1.00' }],
        money('333.33333'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('3.33333');
    });

    it('SubTotal = 0 produce Monto = 0 (sin error)', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '12', tarifa: '1.00' }],
        money('0.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.00000');
    });

    it('SÍ suma a BaseImponible: addsToIvaBaseImponible = true (pág. 37)', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        CANTIDAD_10,
        [{ codigo: '12', tarifa: '1.00' }],
        SUBTOTAL_1000,
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('10.00000');
    });

    it('lanza error si falta tarifa', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [{ codigo: '12' }], SUBTOTAL_1000),
      ).toThrow(DomainError);
    });

    it('lanza error si tarifa = 0', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          CANTIDAD_10,
          [{ codigo: '12', tarifa: '0' }],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('error de tarifa faltante tiene código MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, [{ codigo: '12' }], SUBTOTAL_1000);
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE');
      }
    });
  });

  // ─── Impuestos múltiples ──────────────────────────────────────────────────

  describe('Impuestos múltiples en la misma línea', () => {
    it('03 + 06: ninguno suma a BaseImponible (pág. 37)', () => {
      // 03: CantidadUnidadMedida=10.00 × ImpuestoUnidad=2.00000 = 20.00000 (no suma)
      // 06: Cantidad=2.000 × CantidadUnidadMedida=20.00 × ImpuestoUnidad=2.50000 = 100.00000 (no suma)
      // sumaParaBaseImponible = 0 (ninguno integra BaseImponible)
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.00', impuestoUnidad: '2.00000' },
          },
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '20.00', impuestoUnidad: '2.50000' },
          },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(2);
      expect(result.especificosResults[0]?.codigo).toBe('03');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('20.00000');
      expect(result.especificosResults[1]?.codigo).toBe('06');
      expect(result.especificosResults[1]?.monto.toFixedString()).toBe('100.00000');
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });

    it('05 bebida + 12: ambos suman a BaseImponible (pág. 37)', () => {
      // 05: 2.000 × 350.00 × (6.00000 / 350.00) = 12.00000
      // 12: 1000.00000 × 1% = 10.00000
      // sumaParaBaseImponible = 22.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '350.00',
              volumenUnidadConsumo: '350.00',
              impuestoUnidad: '6.00000',
            },
          },
          { codigo: '12', tarifa: '1.00' },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(2);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('22.00000');
    });

    it('03 + 05 jabón + 12: solo 05 y 12 suman a BaseImponible', () => {
      // 03: CantidadUnidadMedida=5.00 × ImpuestoUnidad=2.00000 = 10.00000 (no suma)
      // 05 jabón: Cantidad=1.000 × VolumenUnidadConsumo=100.00 × ImpuestoUnidad=0.50000 = 50.00000 (sí suma)
      // 12: 1000.00000 × 1% = 10.00000 (sí suma)
      // sumaParaBaseImponible = 60.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '1.000',
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '5.00', impuestoUnidad: '2.00000' },
          },
          {
            codigo: '05',
            tipoProductoEspecifico: 'JABON_TOCADOR',
            datosImpuestoEspecifico: { volumenUnidadConsumo: '100.00', impuestoUnidad: '0.50000' },
          },
          { codigo: '12', tarifa: '1.00' },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(3);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('60.00000');
    });

    it('específico + IVA en la misma línea: IVA es ignorado en Etapa 3a', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        '2.000',
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '5.00', impuestoUnidad: '2.00000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ],
        SUBTOTAL_1000,
      );
      expect(result.especificosResults).toHaveLength(1);
      expect(result.especificosResults[0]?.codigo).toBe('03');
    });
  });

  // ─── Tipos de comprobante prohibidos ─────────────────────────────────────

  describe('Tipos de comprobante prohibidos', () => {
    it('código 03 en REP: lanza FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos(
          'REP',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '03',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        );
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE');
      }
    });

    it('código 05 en REP: lanza error', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'REP',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '350.00',
                impuestoUnidad: '6.00000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('código 06 en REP: lanza error', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'REP',
          1,
          CANTIDAD_10,
          [
            {
              codigo: '06',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '20.000',
                impuestoUnidad: '2.50000',
              },
            },
          ],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });

    it('código 12 en REP: lanza error', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'REP',
          1,
          CANTIDAD_10,
          [{ codigo: '12', tarifa: '1.00' }],
          SUBTOTAL_1000,
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── Determinismo y ausencia de mutación ─────────────────────────────────

  describe('Determinismo y ausencia de mutación', () => {
    it('misma entrada produce mismo resultado', () => {
      const input = [{ codigo: '12' as const, tarifa: '1.00' }];
      const r1 = calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, input, SUBTOTAL_1000);
      const r2 = calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, input, SUBTOTAL_1000);
      expect(r1.especificosResults[0]?.monto.toFixedString()).toBe(
        r2.especificosResults[0]?.monto.toFixedString(),
      );
    });

    it('el array de entrada no es mutado', () => {
      const input = [{ codigo: '12' as const, tarifa: '1.00' }];
      const originalLength = input.length;
      calcularImpuestosEspecificos('FE', 1, CANTIDAD_10, input, SUBTOTAL_1000);
      expect(input).toHaveLength(originalLength);
    });
  });
});
