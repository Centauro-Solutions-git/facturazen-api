import { describe, expect, it } from 'vitest';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';
import { calcularBaseImponible } from '../../../src/domain/pipeline/stages/stage3-base-imponible.js';

function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

describe('Etapa 3b — calcularBaseImponible', () => {
  describe('R-BAS-01: BaseImponible = SubTotal (caso general, sin impuestos específicos)', () => {
    it('BaseImponible = SubTotal sin descuentos', () => {
      const result = calcularBaseImponible('FE', money('1000.00000'), []);
      expect(result.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(result.regla).toContain('R-BAS-01');
    });

    it('BaseImponible = SubTotal con descuento comercial', () => {
      const result = calcularBaseImponible('FE', money('900.00000'), ['07']);
      expect(result.baseImponible?.toFixedString()).toBe('900.00000');
    });

    it('BaseImponible = SubTotal en TE', () => {
      const result = calcularBaseImponible('TE', money('500.00000'), []);
      expect(result.baseImponible?.toFixedString()).toBe('500.00000');
    });

    it('BaseImponible = SubTotal en NC', () => {
      const result = calcularBaseImponible('NC', money('250.00000'), []);
      expect(result.baseImponible?.toFixedString()).toBe('250.00000');
    });

    it('BaseImponible = SubTotal en ND', () => {
      const result = calcularBaseImponible('ND', money('750.00000'), []);
      expect(result.baseImponible?.toFixedString()).toBe('750.00000');
    });

    it('BaseImponible = SubTotal en FEC', () => {
      const result = calcularBaseImponible('FEC', money('300.00000'), []);
      expect(result.baseImponible?.toFixedString()).toBe('300.00000');
    });
  });

  describe('R-BAS-01: Regalía/bonificación — BaseImponible = SubTotal = 0', () => {
    it('regalía (01) al 100%: BaseImponible = 0 (campo XML)', () => {
      const result = calcularBaseImponible('FE', money('0.00000'), ['01']);
      expect(result.baseImponible?.toFixedString()).toBe('0.00000');
      expect(result.regla).toContain('regalía/bonificación');
    });

    it('bonificación (03) al 100%: BaseImponible = 0 (campo XML)', () => {
      const result = calcularBaseImponible('FE', money('0.00000'), ['03']);
      expect(result.baseImponible?.toFixedString()).toBe('0.00000');
      expect(result.regla).toContain('regalía/bonificación');
    });

    it('SEPARACIÓN CRÍTICA: BaseImponible ≠ MontoTotal en regalías', () => {
      const baseImponibleXML = calcularBaseImponible('FE', money('0.00000'), ['01']);
      expect(baseImponibleXML.baseImponible?.toFixedString()).toBe('0.00000');
      expect(baseImponibleXML.baseImponible?.toFixedString()).not.toBe('1000.00000');
    });
  });

  describe('R-BAS-02: BaseImponible = SubTotal + Σ(ImpuestosEspecíficos)', () => {
    it('SubTotal 1000 + impuesto específico 50 = BaseImponible 1050.00000', () => {
      // Verificación independiente: 1000.00000 + 50.00000 = 1050.00000
      const result = calcularBaseImponible('FE', money('1000.00000'), [], money('50.00000'));
      expect(result.baseImponible?.toFixedString()).toBe('1050.00000');
      expect(result.regla).toBe('R-BAS-02');
    });

    it('SubTotal 750 + impuesto específico 10 = BaseImponible 760.00000', () => {
      const result = calcularBaseImponible('FE', money('750.00000'), [], money('10.00000'));
      expect(result.baseImponible?.toFixedString()).toBe('760.00000');
    });

    it('suma cero no activa R-BAS-02 (usa R-BAS-01)', () => {
      const result = calcularBaseImponible('FE', money('1000.00000'), [], money('0.00000'));
      expect(result.regla).toContain('R-BAS-01');
    });

    it('R-BAS-02 aplica en FEC con impuesto específico', () => {
      const result = calcularBaseImponible('FEC', money('500.00000'), [], money('25.00000'));
      expect(result.baseImponible?.toFixedString()).toBe('525.00000');
      expect(result.regla).toBe('R-BAS-02');
    });

    it('R-BAS-02 aplica en NC con impuesto específico', () => {
      const result = calcularBaseImponible('NC', money('300.00000'), [], money('15.00000'));
      expect(result.baseImponible?.toFixedString()).toBe('315.00000');
    });
  });

  describe('R-BAS-03: BaseImponible Condición 4 en FEE y REP', () => {
    it('FEE: BaseImponible = undefined (Condición 4)', () => {
      const result = calcularBaseImponible('FEE', money('1000.00000'), []);
      expect(result.baseImponible).toBeUndefined();
      expect(result.regla).toBe('R-BAS-03');
    });

    it('REP: BaseImponible = undefined (Condición 4)', () => {
      const result = calcularBaseImponible('REP', money('2000.00000'), []);
      expect(result.baseImponible).toBeUndefined();
      expect(result.regla).toBe('R-BAS-03');
    });

    it('FEE con impuesto específico: sigue siendo undefined (R-BAS-03 prevalece)', () => {
      const result = calcularBaseImponible('FEE', money('1000.00000'), [], money('50.00000'));
      expect(result.baseImponible).toBeUndefined();
      expect(result.regla).toBe('R-BAS-03');
    });
  });
});
