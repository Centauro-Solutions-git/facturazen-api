import { describe, expect, it } from 'vitest';
import { calcularTotalesLinea } from '../../../src/domain/pipeline/stages/stage5-totales.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';
import type { TaxResult } from '../../../src/domain/pipeline/line-calculation.types.js';

function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

function taxResult(monto: string, esAsumidoPorEmisor: boolean): TaxResult {
  return {
    codigo: '01',
    codigoTarifaIVA: '08',
    monto: money(monto),
    esAsumidoPorEmisor,
  };
}

function taxResultConExo(
  monto: string,
  esAsumidoPorEmisor: boolean,
  montoExoneracion?: string,
): TaxResult {
  return {
    codigo: '01',
    codigoTarifaIVA: '08',
    monto: money(monto),
    esAsumidoPorEmisor,
    montoExoneracion: montoExoneracion !== undefined ? money(montoExoneracion) : undefined,
  };
}

describe('Etapa 5 — calcularTotalesLinea', () => {
  describe('R-TOT-01: MontoTotalLinea = SubTotal + ImpuestoNeto', () => {
    it('sin impuestos: MontoTotalLinea = SubTotal', () => {
      const result = calcularTotalesLinea('FE', money('1000.00000'), []);
      expect(result.montoTotalLinea.toFixedString()).toBe('1000.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.reglas).toContain('R-TOT-01');
    });

    it('con IVA 13%: MontoTotalLinea = 1000.00000 + 130.00000 = 1130.00000', () => {
      const result = calcularTotalesLinea('FE', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.montoTotalLinea.toFixedString()).toBe('1130.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('130.00000');
    });

    it('FEE: MontoTotalLinea = SubTotal (ImpuestoNeto Condición 4)', () => {
      const result = calcularTotalesLinea('FEE', money('500.00000'), []);
      expect(result.montoTotalLinea.toFixedString()).toBe('500.00000');
      expect(result.impuestoNeto).toBeUndefined();
    });
  });

  describe('R-NET-01: ImpuestoNeto = suma de impuestos no asumidos', () => {
    it('ImpuestoNeto incluye solo impuestos no asumidos por el emisor', () => {
      const result = calcularTotalesLinea('FE', money('1000.00000'), [
        taxResult('130.00000', false), // no asumido → va a ImpuestoNeto
      ]);
      expect(result.impuestoNeto?.toFixedString()).toBe('130.00000');
    });

    it('ImpuestoNeto = 0 cuando todos los impuestos son asumidos por el emisor', () => {
      const result = calcularTotalesLinea('FE', money('0.00000'), [
        taxResult('130.00000', true), // asumido → va a ImpuestoAsumidoEmisorFabrica
      ]);
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
    });

    it('ImpuestoNeto es Condición 4 en FEE → undefined', () => {
      const result = calcularTotalesLinea('FEE', money('1000.00000'), []);
      expect(result.impuestoNeto).toBeUndefined();
    });
  });

  describe('R-ASU-01: ImpuestoAsumidoEmisorFabrica', () => {
    it('FE sin impuestos asumidos: ImpuestoAsumidoEmisorFabrica = 0.00000 (Condición 1)', () => {
      const result = calcularTotalesLinea('FE', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    });

    it('TE sin impuestos asumidos: ImpuestoAsumidoEmisorFabrica = 0.00000 (Condición 1)', () => {
      const result = calcularTotalesLinea('TE', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    });

    it('FE con regalía: ImpuestoAsumidoEmisorFabrica = monto del IVA asumido', () => {
      // Regalía al 100%: SubTotal = 0, IVA calculado sobre MontoTotal = 130.00000
      // IVA es asumido por el emisor → ImpuestoAsumidoEmisorFabrica = 130.00000
      const result = calcularTotalesLinea('FE', money('0.00000'), [taxResult('130.00000', true)]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
      expect(result.reglas).toContain('R-ASU-01');
    });

    it('NC sin impuestos asumidos: ImpuestoAsumidoEmisorFabrica = undefined (Condición 2)', () => {
      const result = calcularTotalesLinea('NC', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('ND con regalía: ImpuestoAsumidoEmisorFabrica = monto asumido (Condición 2 activada)', () => {
      const result = calcularTotalesLinea('ND', money('0.00000'), [taxResult('40.00000', true)]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('40.00000');
    });

    it('FEE: ImpuestoAsumidoEmisorFabrica = undefined (Condición 4)', () => {
      const result = calcularTotalesLinea('FEE', money('1000.00000'), []);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('FEC: ImpuestoAsumidoEmisorFabrica = undefined (Condición 4)', () => {
      const result = calcularTotalesLinea('FEC', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('REP: ImpuestoAsumidoEmisorFabrica = undefined (Condición 4)', () => {
      const result = calcularTotalesLinea('REP', money('1000.00000'), [
        taxResult('130.00000', false),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });
  });

  describe('Escenario completo: regalía al 100%', () => {
    it('regalía: MontoTotalLinea = SubTotal + ImpuestoNeto = 0 + 0 = 0', () => {
      // SubTotal = 0 (descuento 01 al 100%)
      // IVA = 130.00000 (asumido por emisor, R-IVA-05)
      // ImpuestoNeto = 0 (IVA asumido no va a ImpuestoNeto)
      // ImpuestoAsumidoEmisorFabrica = 130.00000
      // MontoTotalLinea = 0 + 0 = 0.00000
      const result = calcularTotalesLinea('FE', money('0.00000'), [taxResult('130.00000', true)]);
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('0.00000');
    });
  });

  // ── R-ASU-01 con MontoExoneracion — pág. 46 Anexo 1 v4.4 ─────────────────
  // Evidencia normativa: "en caso de aplicarse una exoneración se calculará como
  // la resta entre el Monto del Impuesto menos el Monto Exonerado" (pág. 46).

  describe('R-ASU-01 con MontoExoneracion — regresiones sin exoneración', () => {
    it('impuesto asumido sin exoneración: ImpuestoAsumidoEmisorFabrica = Monto', () => {
      // Monto = 1300.00000; sin MontoExoneracion → resta 0
      // ImpuestoAsumidoEmisorFabrica = 1300.00000
      const result = calcularTotalesLinea('FE', money('0.00000'), [
        taxResultConExo('1300.00000', true, undefined),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('1300.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('0.00000');
    });

    it('impuesto no asumido sin exoneración: ImpuestoNeto = Monto (sin cambio)', () => {
      // Monto = 1300.00000; sin MontoExoneracion
      // ImpuestoNeto = 1300.00000; ImpuestoAsumidoEmisorFabrica = 0
      const result = calcularTotalesLinea('FE', money('10000.00000'), [
        taxResultConExo('1300.00000', false, undefined),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('1300.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('11300.00000');
    });
  });

  describe('R-ASU-01 con MontoExoneracion — exoneración parcial en impuesto asumido', () => {
    it('Monto=1300, MontoExoneracion=500: ImpuestoAsumidoEmisorFabrica = 800', () => {
      // Pág. 46: ImpuestoAsumidoEmisorFabrica = Monto − MontoExoneracion = 1300 − 500 = 800
      // ImpuestoNeto = 0 (impuesto asumido no va a ImpuestoNeto)
      // MontoTotalLinea = SubTotal(0) + ImpuestoNeto(0) = 0
      const result = calcularTotalesLinea('FE', money('0.00000'), [
        taxResultConExo('1300.00000', true, '500.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('800.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('0.00000');
      expect(result.reglas).toContain('R-ASU-01');
    });

    it('Monto=400, MontoExoneracion=200: ImpuestoAsumidoEmisorFabrica = 200', () => {
      // ImpuestoAsumidoEmisorFabrica = 400 − 200 = 200.00000
      const result = calcularTotalesLinea('FE', money('0.00000'), [
        taxResultConExo('400.00000', true, '200.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('200.00000');
    });
  });

  describe('R-ASU-01 con MontoExoneracion — exoneración total en impuesto asumido', () => {
    it('Monto=1300, MontoExoneracion=1300: ImpuestoAsumidoEmisorFabrica = 0', () => {
      // Exoneración total: ImpuestoAsumidoEmisorFabrica = 1300 − 1300 = 0.00000
      const result = calcularTotalesLinea('FE', money('0.00000'), [
        taxResultConExo('1300.00000', true, '1300.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
    });
  });

  describe('R-ASU-01 — sin doble resta: impuestos asumidos e ImpuestoNeto son disjuntos', () => {
    it('asumido con exo + no asumido sin exo: cada campo resta solo su propia exoneración', () => {
      // Imp[0]: Monto=1300, Exo=500, asumido → ImpuestoAsumidoEmisorFabrica += 800
      // Imp[1]: Monto=400, sin exo, no asumido → ImpuestoNeto += 400
      // MontoTotalLinea = SubTotal(10000) + ImpuestoNeto(400) = 10400
      const result = calcularTotalesLinea('FE', money('10000.00000'), [
        taxResultConExo('1300.00000', true, '500.00000'),
        taxResultConExo('400.00000', false, undefined),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('800.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('400.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('10400.00000');
    });

    it('asumido con exo + no asumido con exo: cada campo resta solo su propia exoneración', () => {
      // Imp[0]: Monto=1300, Exo=500, asumido → ImpuestoAsumidoEmisorFabrica += 800
      // Imp[1]: Monto=400, Exo=200, no asumido → ImpuestoNeto += 200
      // MontoTotalLinea = SubTotal(10000) + ImpuestoNeto(200) = 10200
      const result = calcularTotalesLinea('FE', money('10000.00000'), [
        taxResultConExo('1300.00000', true, '500.00000'),
        taxResultConExo('400.00000', false, '200.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('800.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('200.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('10200.00000');
    });
  });

  describe('R-ASU-01 con MontoExoneracion — Condición 4 en FEE y FEC', () => {
    it('FEE con impuesto asumido con exo: ImpuestoAsumidoEmisorFabrica = undefined (Condición 4)', () => {
      const result = calcularTotalesLinea('FEE', money('1000.00000'), [
        taxResultConExo('130.00000', true, '50.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('FEC con impuesto asumido con exo: ImpuestoAsumidoEmisorFabrica = undefined (Condición 4)', () => {
      const result = calcularTotalesLinea('FEC', money('1000.00000'), [
        taxResultConExo('130.00000', true, '50.00000'),
      ]);
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });
  });
});
