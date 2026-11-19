import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { calcularIVA } from '../../../src/domain/pipeline/stages/stage4-iva.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';

function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

/** Invocación estándar para comprobantes no-REP sin descuentos de regalía */
function ivaEstandar(
  tipoDoc: Parameters<typeof calcularIVA>[0],
  impuestos: Parameters<typeof calcularIVA>[2],
  baseImponible: DecimalMoney,
): ReturnType<typeof calcularIVA> {
  return calcularIVA(tipoDoc, 1, impuestos, null, baseImponible, baseImponible, baseImponible, []);
}

describe('Etapa 4 — calcularIVA', () => {
  describe('R-IVA-03: IVA estándar (Codigo = "01")', () => {
    it('IVA 13% sobre BaseImponible = 1000.00000 → Monto = 130.00000', () => {
      // 1000.00000 × 0.13 = 130.00000
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.taxResults[0]?.esAsumidoPorEmisor).toBe(false);
      expect(result.reglas).toContain('R-IVA-03');
    });

    it('IVA 1% sobre BaseImponible = 500.00000 → Monto = 5.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '02', tarifa: '1.00' }],
        money('500.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('5.00000');
    });

    it('IVA 2% sobre BaseImponible = 750.00000 → Monto = 15.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '03', tarifa: '2.00' }],
        money('750.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('15.00000');
    });

    it('IVA 4% sobre BaseImponible = 1000.00000 → Monto = 40.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('40.00000');
    });

    it('IVA 0% (CodigoTarifaIVA = "01") → Monto = 0.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
    });

    it('IVA 0.5% sobre BaseImponible = 200.00000 → Monto = 1.00000', () => {
      // 200.00000 × 0.005 = 1.00000
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '09', tarifa: '0.50' }],
        money('200.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('1.00000');
    });

    it('IVA 0% sin crédito (CodigoTarifaIVA = "11") → Monto = 0.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
    });

    it('Transitorio 0% (CodigoTarifaIVA = "05") en NC → Monto = 0.00000', () => {
      const result = ivaEstandar(
        'NC',
        [{ codigo: '01', codigoTarifaIVA: '05', tarifa: '0.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
    });

    it('Transitorio 4% (CodigoTarifaIVA = "06") en ND → Monto = 40.00000', () => {
      // 1000.00000 × 0.04 = 40.00000
      const result = ivaEstandar(
        'ND',
        [{ codigo: '01', codigoTarifaIVA: '06', tarifa: '4.00' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('40.00000');
    });

    it('redondeo ROUND_HALF_UP en el cálculo de IVA', () => {
      // 100.00001 × 0.13 = 13.0000013 → round₅ = 13.00000
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        money('100.00001'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('13.00000');
    });

    it('lanza error si falta codigoTarifaIVA para Codigo = "01"', () => {
      expect(() => ivaEstandar('FE', [{ codigo: '01' }], money('1000.00000'))).toThrow(DomainError);
    });

    it('lanza error si Transitorio "05" se usa en FE (solo NC/ND)', () => {
      expect(() =>
        ivaEstandar(
          'FE',
          [{ codigo: '01', codigoTarifaIVA: '05', tarifa: '0.00' }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });
  });

  describe('R-IVA-04: Tarifa Exenta (CodigoTarifaIVA = "10")', () => {
    it('Tarifa Exenta → Monto = 0.00000', () => {
      const result = ivaEstandar(
        'FE',
        [{ codigo: '01', codigoTarifaIVA: '10' }],
        money('1000.00000'),
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.reglas).toContain('R-IVA-04');
    });
  });

  describe('R-IVA-05: Regalía/bonificación al 100% — base interna = MontoTotal', () => {
    it('regalía (01) al 100%: IVA calculado sobre MontoTotal, esAsumidoPorEmisor = true', () => {
      // MontoTotal = 1000.00000, SubTotal = 0.00000 (descuento 01 al 100%)
      // Monto_IVA = round₅(1000.00000 × 0.13) = 130.00000
      const result = calcularIVA(
        'FE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        null,
        money('0.00000'), // baseImponible (campo XML = 0)
        money('0.00000'), // subTotal = 0 → regalía completa
        money('1000.00000'), // montoTotal
        ['01'],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.taxResults[0]?.esAsumidoPorEmisor).toBe(true);
      expect(result.reglas).toContain('R-IVA-05');
    });

    it('bonificación (03) al 100%: IVA calculado sobre MontoTotal', () => {
      // 500.00000 × 0.04 = 20.00000
      const result = calcularIVA(
        'FE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        null,
        money('0.00000'),
        money('0.00000'),
        money('500.00000'),
        ['03'],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('20.00000');
      expect(result.taxResults[0]?.esAsumidoPorEmisor).toBe(true);
    });

    it('SEPARACIÓN CRÍTICA: IVA en regalía ≠ BaseImponible × Tarifa', () => {
      // BaseImponible (campo XML) = 0.00000
      // IVA calculado sobre MontoTotal = 1000.00000 × 0.13 = 130.00000
      // Si se calculara sobre BaseImponible: 0.00000 × 0.13 = 0.00000 (INCORRECTO)
      const result = calcularIVA(
        'FE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        null,
        money('0.00000'),
        money('0.00000'),
        money('1000.00000'),
        ['01'],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.taxResults[0]?.monto.toFixedString()).not.toBe('0.00000');
    });
  });

  describe('AMB-07: Regalía/bonificación parcial — bloqueada', () => {
    it('lanza error si regalía (01) no cubre el 100% (SubTotal > 0)', () => {
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('500.00000'),
          money('500.00000'), // subTotal > 0 → regalía parcial
          money('1000.00000'),
          ['01'],
        ),
      ).toThrow(DomainError);
    });

    it('el error de regalía parcial tiene código NORMATIVE_RULE_PENDING_VALIDATION', () => {
      try {
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('500.00000'),
          money('500.00000'),
          money('1000.00000'),
          ['01'],
        );
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('NORMATIVE_RULE_PENDING_VALIDATION');
      }
    });

    it('regalía completa (SubTotal = 0) NO lanza error AMB-07', () => {
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('0.00000'),
          money('0.00000'), // subTotal = 0 → regalía completa → OK
          money('1000.00000'),
          ['01'],
        ),
      ).not.toThrow();
    });

    it('descuento comercial con SubTotal > 0 NO activa AMB-07 (solo aplica a "01"/"03")', () => {
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('900.00000'),
          money('900.00000'), // subTotal > 0 pero descuento es comercial
          money('1000.00000'),
          ['07'], // código comercial, no regalía
        ),
      ).not.toThrow();
    });
  });

  describe('R-IVA-06: REP — fórmula SubTotal × (Tarifa / 100)', () => {
    it('REP con IVA 13%: Monto = SubTotal × 0.13', () => {
      // SubTotal = 1000.00000, Tarifa = 13% → 1000.00000 × 0.13 = 130.00000
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.taxResults[0]?.esAsumidoPorEmisor).toBe(false);
      expect(result.reglas).toContain('R-IVA-06');
    });

    it('REP con IVA 4%: Monto = SubTotal × 0.04', () => {
      // 500.00000 × 0.04 = 20.00000
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        undefined,
        money('500.00000'),
        money('500.00000'),
        [],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('20.00000');
    });

    it('REP sin impuestosREP: retorna array vacío', () => {
      const result = calcularIVA(
        'REP',
        1,
        null,
        null,
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(0);
    });

    it('REP: codigo es el código real del impuesto (Condición 1 en REP, pág. 37)', () => {
      // Impuesto.Codigo es Condición 1 en REP — debe propagarse al resultado, no ser null.
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults[0]?.codigo).toBe('01');
    });
  });

  describe('T5 — FEE con impuesto: R-IVA-FEE-01 y AMB-FEE-01', () => {
    it('FEE con IVA 13% (tarifa positiva): bloqueado — AMB-FEE-01 (INFERIDA)', () => {
      // Pág. 42: fórmula general Monto = Tarifa × BaseImponible.
      // Excepción explícita solo para REP. No existe excepción para FEE con tarifa positiva.
      expect(() =>
        calcularIVA(
          'FEE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          undefined,
          money('1000.00000'),
          money('1000.00000'),
          [],
        ),
      ).toThrow(DomainError);
    });

    it('FEE con IVA codigoTarifaIVA 01 (0%): Monto = 0 — R-IVA-FEE-01 (VERIFICADA)', () => {
      // 0 × cualquier_base = 0 — trivialmente verificado
      const result = calcularIVA(
        'FEE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
        null,
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(1);
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.reglas).toContain('R-IVA-FEE-01');
    });

    it('FEE con IVA codigoTarifaIVA 11 (0% sin crédito): Monto = 0 — R-IVA-FEE-01 (VERIFICADA)', () => {
      const result = calcularIVA(
        'FEE',
        1,
        [{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }],
        null,
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.reglas).toContain('R-IVA-FEE-01');
    });

    it('FEE sin impuesto: retorna array vacío (sin error)', () => {
      const result = calcularIVA(
        'FEE',
        1,
        null,
        null,
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(0);
    });
  });

  describe('T4 — R-IVA-TARIFA-01: Consistencia de tarifa', () => {
    it('tarifa consistente con CodigoTarifaIVA "08" (13.00) no lanza error', () => {
      expect(() =>
        ivaEstandar(
          'FE',
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          money('1000.00000'),
        ),
      ).not.toThrow();
    });

    it('tarifa inconsistente con CodigoTarifaIVA "08" lanza error', () => {
      // CodigoTarifaIVA "08" = 13%, pero se envía tarifa = "4.00"
      expect(() =>
        ivaEstandar(
          'FE',
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '4.00' }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('tarifa inconsistente con CodigoTarifaIVA "04" lanza error', () => {
      // CodigoTarifaIVA "04" = 4%, pero se envía tarifa = "13.00"
      expect(() =>
        ivaEstandar(
          'FE',
          [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '13.00' }],
          money('1000.00000'),
        ),
      ).toThrow(DomainError);
    });

    it('sin tarifa explícita usa la oficial del catálogo (no lanza error)', () => {
      // Sin tarifa → usa tariffEntry.percentageRate directamente
      expect(() =>
        ivaEstandar('FE', [{ codigo: '01', codigoTarifaIVA: '08' }], money('1000.00000')),
      ).not.toThrow();
    });

    it('el error de tarifa inconsistente tiene código NORMATIVE_RULE_PENDING_VALIDATION', () => {
      try {
        ivaEstandar(
          'FE',
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '4.00' }],
          money('1000.00000'),
        );
        expect.fail('Debería haber lanzado DomainError');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).codigo).toBe('NORMATIVE_RULE_PENDING_VALIDATION');
      }
    });
  });

  describe('Sin impuestos', () => {
    it('retorna array vacío si no hay impuestos', () => {
      const result = calcularIVA(
        'FE',
        1,
        null,
        null,
        money('1000.00000'),
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(0);
      expect(result.reglas).toHaveLength(0);
    });
  });

  describe('Restricciones por tipoDocumento', () => {
    it('código de impuesto específico "03" es omitido silenciosamente en stage4-iva (ya procesado en Etapa 3a)', () => {
      // En el Incremento 3.1, los códigos 03/05/06/12 se calculan en la Etapa 3a.
      // stage4-iva los omite silenciosamente (continue) para no duplicar el cálculo.
      // El NormativeGuard bloquea los códigos CONFLICTIVOS/PENDIENTES (02, 04, 99)
      // antes de que lleguen al pipeline.
      const result = ivaEstandar(
        'FE',
        [{ codigo: '03', codigoTarifaIVA: '08', tarifa: '13.00' }],
        money('1000.00000'),
      );
      // stage4-iva omite el código 03 — retorna array vacío de IVA
      expect(result.taxResults).toHaveLength(0);
    });
  });
});

describe('REP — Condiciones normativas pág. 37 (Anexo 1 v4.4)', () => {
  // Nodo Impuesto: Condición 2 (Condicional en REP)
  describe('Condición 2 — Nodo Impuesto condicional en REP', () => {
    it('REP sin nodo Impuesto: retorna array vacío (nodo ausente es válido)', () => {
      const result = calcularIVA(
        'REP',
        1,
        null,
        null,
        undefined,
        money('2500.00000'),
        money('2500.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(0);
      expect(result.reglas).toHaveLength(0);
    });

    it('REP con nodo Impuesto presente: calcula correctamente (nodo presente es válido)', () => {
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults).toHaveLength(1);
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('130.00000');
    });
  });

  // Impuesto.Codigo: Condición 1 (Obligatorio cuando el nodo Impuesto está presente)
  describe('Condición 1 — Impuesto.Codigo obligatorio en REP cuando el nodo existe', () => {
    it('codigo se propaga al TaxResult (no es null)', () => {
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults[0]?.codigo).toBe('01');
    });

    it('codigo se propaga correctamente para tarifa exenta (CodigoTarifaIVA = "10")', () => {
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        undefined,
        money('1000.00000'),
        money('1000.00000'),
        [],
      );
      expect(result.taxResults[0]?.codigo).toBe('01');
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('0.00000');
    });
  });

  // BaseImponible: Condición 4 (Inexistente en REP)
  describe('Condición 4 — BaseImponible inexistente en REP', () => {
    it('baseImponible no se usa en la fórmula REP (se pasa undefined sin error)', () => {
      // La fórmula REP usa SubTotal, no BaseImponible. Pasar undefined no lanza error.
      expect(() =>
        calcularIVA(
          'REP',
          1,
          null,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          undefined, // baseImponible = undefined (Condición 4 en REP)
          money('1000.00000'),
          money('1000.00000'),
          [],
        ),
      ).not.toThrow();
    });

    it('fórmula REP usa SubTotal, no BaseImponible: resultado correcto con baseImponible=undefined', () => {
      // SubTotal = 800.00000, baseImponible = undefined
      // Monto = 800.00000 × 0.13 = 104.00000
      const result = calcularIVA(
        'REP',
        1,
        null,
        [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        undefined,
        money('800.00000'),
        money('800.00000'),
        [],
      );
      expect(result.taxResults[0]?.monto.toFixedString()).toBe('104.00000');
    });
  });

  // AMB-07: verificación por naturaleza e importe del descuento
  describe('AMB-07 — Verificación por naturaleza e importe del descuento', () => {
    it('línea sin impuestos con regalía parcial (01) lanza AMB-07 igualmente', () => {
      // AMB-07 se evalúa antes de cualquier cálculo de IVA, incluso sin impuestos
      expect(() =>
        calcularIVA(
          'FE',
          1,
          null, // sin impuestos
          null,
          money('500.00000'),
          money('500.00000'), // subTotal > 0 → regalía parcial
          money('1000.00000'),
          ['01'],
        ),
      ).toThrow(DomainError);
    });

    it('descuento comercial único (07) con SubTotal > 0 no activa AMB-07', () => {
      // Solo códigos "01" y "03" activan AMB-07; "07" es descuento comercial
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('900.00000'),
          money('900.00000'),
          money('1000.00000'),
          ['07'],
        ),
      ).not.toThrow();
    });

    it('dos descuentos comerciales (07, 08) con SubTotal > 0 no activan AMB-07', () => {
      // AMB-07 solo aplica cuando hay exactamente UN descuento de código "01" o "03"
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          null,
          money('800.00000'),
          money('800.00000'),
          money('1000.00000'),
          ['07', '08'],
        ),
      ).not.toThrow();
    });

    it('bonificación (03) parcial con SubTotal > 0 lanza AMB-07', () => {
      expect(() =>
        calcularIVA(
          'FE',
          1,
          [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
          null,
          money('300.00000'),
          money('300.00000'),
          money('500.00000'),
          ['03'],
        ),
      ).toThrow(DomainError);
    });
  });
});
