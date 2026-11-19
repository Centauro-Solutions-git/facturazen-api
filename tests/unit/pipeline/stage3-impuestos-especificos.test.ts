import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { calcularImpuestosEspecificos } from '../../../src/domain/pipeline/stages/stage3-impuestos-especificos.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';

function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

describe('Etapa 3a — calcularImpuestosEspecificos', () => {
  describe('Sin impuestos específicos', () => {
    it('array vacío: retorna resultados vacíos y suma cero', () => {
      const result = calcularImpuestosEspecificos('FE', 1, [], money('1000.00000'));
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
      expect(result.reglas).toHaveLength(0);
    });

    it('null: retorna resultados vacíos y suma cero', () => {
      const result = calcularImpuestosEspecificos('FE', 1, null, money('1000.00000'));
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });

    it('solo IVA (codigo 01): no produce resultados específicos', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        money('1000.00000'),
      );
      expect(result.especificosResults).toHaveLength(0);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.00000');
    });
  });

  // ─── R-ESP-03: Combustibles ───────────────────────────────────────────────

  describe('R-ESP-03: Combustibles (código 03)', () => {
    it('cálculo exacto: 100.000 litros × 0.50000 ₡/litro = 50.00000', () => {
      // Verificación independiente: 100.000 × 0.50000 = 50.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '100.000', impuestoUnidad: '0.50000' },
          },
        ],
        money('1000.00000'),
      );
      expect(result.especificosResults).toHaveLength(1);
      expect(result.especificosResults[0]?.codigo).toBe('03');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('50.00000');
      expect(result.especificosResults[0]?.codigoTarifaIVA).toBeNull();
      expect(result.especificosResults[0]?.esAsumidoPorEmisor).toBe(false);
      expect(result.reglas).toContain('R-ESP-03');
    });

    it('cálculo con fracción: 3.500 litros × 125.00000 ₡/litro = 437.50000', () => {
      // 3.500 × 125.00000 = 437.50000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '3.500', impuestoUnidad: '125.00000' },
          },
        ],
        money('500.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('437.50000');
    });

    it('redondeo ROUND_HALF_UP: 1.001 × 0.33333 = 0.33366... → 0.33366', () => {
      // 1.001 × 0.33333 = 0.33366333 → round₅ = 0.33366
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '1.001', impuestoUnidad: '0.33333' },
          },
        ],
        money('1.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.33366');
    });

    it('suma a BaseImponible: addsToIvaBaseImponible = true', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
        ],
        money('1000.00000'),
      );
      // 10.000 × 5.00000 = 50.00000
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('50.00000');
    });

    it('lanza error si falta cantidadUnidadMedida', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [{ codigo: '03', datosImpuestoEspecifico: { impuestoUnidad: '5.00000' } }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta impuestoUnidad', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [{ codigo: '03', datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000' } }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta datosImpuestoEspecifico completo', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '03' }], money('1000.00000')),
      ).toThrow(DomainError);
    });

    it('lanza error si impuestoUnidad = 0 (no puede ser cero)', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [
            {
              codigo: '03',
              datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '0' },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('el error de campo faltante tiene código MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '03' }], money('1000.00000'));
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE');
      }
    });
  });

  // ─── R-ESP-05: Bebidas sin alcohol y jabones ──────────────────────────────

  describe('R-ESP-05: Bebidas sin alcohol y jabones (código 05)', () => {
    it('cálculo exacto: 24 unidades / 355 ml × 6.00000 ₡/ml = 0.40563', () => {
      // (24.000 / 355.00) × 6.00000 = 0.405633... → round₅ = 0.40563
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '05',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '24.000',
              volumenUnidadConsumo: '355.00',
              impuestoUnidad: '6.00000',
            },
          },
        ],
        money('500.00000'),
      );
      expect(result.especificosResults[0]?.codigo).toBe('05');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.40563');
      expect(result.reglas).toContain('R-ESP-05');
    });

    it('cálculo exacto: 1 unidad / 500 ml × 10.00000 ₡/ml = 0.02000', () => {
      // (1.000 / 500.00) × 10.00000 = 0.02000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '05',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '1.000',
              volumenUnidadConsumo: '500.00',
              impuestoUnidad: '10.00000',
            },
          },
        ],
        money('100.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.02000');
    });

    it('suma a BaseImponible: addsToIvaBaseImponible = true', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '05',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '1.000',
              volumenUnidadConsumo: '500.00',
              impuestoUnidad: '10.00000',
            },
          },
        ],
        money('100.00000'),
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('0.02000');
    });

    it('lanza error si volumenUnidadConsumo = 0 (división por cero)', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('el error de volumen cero tiene código DECIMAL_OUT_OF_RANGE', () => {
      try {
        calcularImpuestosEspecificos(
          'FE',
          1,
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        );
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('DECIMAL_OUT_OF_RANGE');
      }
    });

    it('lanza error si falta volumenUnidadConsumo', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('lanza error si falta cantidadUnidadMedida', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'FE',
          1,
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                volumenUnidadConsumo: '355.00',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── R-ESP-06: Tabaco ─────────────────────────────────────────────────────

  describe('R-ESP-06: Tabaco (código 06)', () => {
    it('cálculo exacto: 200.000 unidades × 2.50000 ₡/unidad = 500.00000', () => {
      // 200.000 × 2.50000 = 500.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '200.000', impuestoUnidad: '2.50000' },
          },
        ],
        money('2000.00000'),
      );
      expect(result.especificosResults[0]?.codigo).toBe('06');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('500.00000');
      expect(result.reglas).toContain('R-ESP-06');
    });

    it('cálculo fraccionario: 1.500 cajetillas × 3.33333 ₡/unidad = 4.99999... → 5.00000', () => {
      // 1.500 × 3.33333 = 4.999995 → round₅ = 5.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '1.500', impuestoUnidad: '3.33333' },
          },
        ],
        money('100.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('5.00000');
    });

    it('suma a BaseImponible: addsToIvaBaseImponible = true', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '200.000', impuestoUnidad: '2.50000' },
          },
        ],
        money('2000.00000'),
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('500.00000');
    });

    it('lanza error si falta datosImpuestoEspecifico', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '06' }], money('1000.00000')),
      ).toThrow(DomainError);
    });

    it('el error de campo faltante tiene código MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '06' }], money('1000.00000'));
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE');
      }
    });
  });

  // ─── R-ESP-12: Cemento ────────────────────────────────────────────────────

  describe('R-ESP-12: Cemento (código 12)', () => {
    it('cálculo exacto: SubTotal 1000.00000 × 1% = 10.00000', () => {
      // 1000.00000 × (1.00 / 100) = 10.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '12', tarifa: '1.00' }],
        money('1000.00000'),
      );
      expect(result.especificosResults[0]?.codigo).toBe('12');
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('10.00000');
      expect(result.especificosResults[0]?.codigoTarifaIVA).toBeNull();
      expect(result.reglas).toContain('R-ESP-12');
    });

    it('cálculo exacto: SubTotal 750.00000 × 2% = 15.00000', () => {
      // 750.00000 × 0.02 = 15.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '12', tarifa: '2.00' }],
        money('750.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('15.00000');
    });

    it('redondeo ROUND_HALF_UP: SubTotal 333.33333 × 1% = 3.33333... → 3.33333', () => {
      // 333.33333 × 0.01 = 3.3333333 → round₅ = 3.33333
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '12', tarifa: '1.00' }],
        money('333.33333'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('3.33333');
    });

    it('SubTotal = 0 produce Monto = 0 (sin error)', () => {
      // SubTotal = 0 es válido (regalía al 100%); Monto = 0 × tarifa = 0
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '12', tarifa: '1.00' }],
        money('0.00000'),
      );
      expect(result.especificosResults[0]?.monto.toFixedString()).toBe('0.00000');
    });

    it('suma a BaseImponible: addsToIvaBaseImponible = true', () => {
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [{ codigo: '12', tarifa: '1.00' }],
        money('1000.00000'),
      );
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('10.00000');
    });

    it('lanza error si falta tarifa', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '12' }], money('1000.00000')),
      ).toThrow(DomainError);
    });

    it('lanza error si tarifa = 0 (impuesto específico no puede ser cero)', () => {
      expect(() =>
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '12', tarifa: '0' }], money('1000.00000')),
      ).toThrow(DomainError);
    });

    it('el error de tarifa faltante tiene código MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos('FE', 1, [{ codigo: '12' }], money('1000.00000'));
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE');
      }
    });
  });

  // ─── Impuestos múltiples ──────────────────────────────────────────────────

  describe('Impuestos múltiples en la misma línea', () => {
    it('03 + 06 en la misma línea: suma correcta para BaseImponible', () => {
      // Combustibles: 10.000 × 5.00000 = 50.00000
      // Tabaco: 200.000 × 2.50000 = 500.00000
      // Suma = 550.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '200.000', impuestoUnidad: '2.50000' },
          },
        ],
        money('2000.00000'),
      );
      expect(result.especificosResults).toHaveLength(2);
      expect(result.especificosResults[0]?.codigo).toBe('03');
      expect(result.especificosResults[1]?.codigo).toBe('06');
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('550.00000');
      expect(result.reglas).toContain('R-ESP-03');
      expect(result.reglas).toContain('R-ESP-06');
    });

    it('03 + 12 en la misma línea: suma correcta para BaseImponible', () => {
      // Combustibles: 10.000 × 5.00000 = 50.00000
      // Cemento: 1000.00000 × 1% = 10.00000
      // Suma = 60.00000
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
          { codigo: '12', tarifa: '1.00' },
        ],
        money('1000.00000'),
      );
      expect(result.especificosResults).toHaveLength(2);
      expect(result.sumaParaBaseImponible.toFixedString()).toBe('60.00000');
    });

    it('específico + IVA en la misma línea: IVA es ignorado en Etapa 3a', () => {
      // El IVA (codigo 01) no produce resultado en la Etapa 3a
      const result = calcularImpuestosEspecificos(
        'FE',
        1,
        [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ],
        money('1000.00000'),
      );
      expect(result.especificosResults).toHaveLength(1);
      expect(result.especificosResults[0]?.codigo).toBe('03');
    });
  });

  // ─── Tipos de comprobante prohibidos ─────────────────────────────────────

  describe('Tipos de comprobante prohibidos', () => {
    it('código 03 en REP: lanza error FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
      try {
        calcularImpuestosEspecificos(
          'REP',
          1,
          [
            {
              codigo: '03',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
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
          [
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                volumenUnidadConsumo: '355.00',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('código 06 en REP: lanza error', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'REP',
          1,
          [
            {
              codigo: '06',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '5.00000',
              },
            },
          ],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('código 12 en REP: lanza error', () => {
      expect(() =>
        calcularImpuestosEspecificos(
          'REP',
          1,
          [{ codigo: '12', tarifa: '1.00' }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── Determinismo y ausencia de mutación ─────────────────────────────────

  describe('Determinismo y ausencia de mutación', () => {
    it('misma entrada produce mismo resultado (determinismo)', () => {
      const input = [
        {
          codigo: '03' as const,
          datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
        },
      ];
      const subTotal = money('1000.00000');
      const r1 = calcularImpuestosEspecificos('FE', 1, input, subTotal);
      const r2 = calcularImpuestosEspecificos('FE', 1, input, subTotal);
      expect(r1.especificosResults[0]?.monto.toFixedString()).toBe(
        r2.especificosResults[0]?.monto.toFixedString(),
      );
    });

    it('el array de entrada no es mutado', () => {
      const input = [
        {
          codigo: '03' as const,
          datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
        },
      ];
      const originalLength = input.length;
      calcularImpuestosEspecificos('FE', 1, input, money('1000.00000'));
      expect(input).toHaveLength(originalLength);
    });
  });
});
