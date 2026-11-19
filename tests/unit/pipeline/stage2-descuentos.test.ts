import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';
import { calcularDescuentosYSubTotal } from '../../../src/domain/pipeline/stages/stage2-descuentos.js';

/** Crea un DecimalMoney desde string para los fixtures de prueba */
function money(value: string): DecimalMoney {
  return DecimalMoney.of(value, 'test');
}

describe('Etapa 2 — calcularDescuentosYSubTotal', () => {
  describe('R-LIN-03: Sin descuentos — SubTotal = MontoTotal', () => {
    it('SubTotal = MontoTotal cuando no hay descuentos', () => {
      const result = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), null);
      expect(result.subTotal.toFixedString()).toBe('1000.00000');
      expect(result.descuentosCalculados).toHaveLength(0);
      expect(result.reglas).toContain('R-LIN-03');
    });

    it('SubTotal = MontoTotal con array vacío de descuentos', () => {
      const result = calcularDescuentosYSubTotal('FE', 1, money('500.00000'), []);
      expect(result.subTotal.toFixedString()).toBe('500.00000');
    });
  });

  describe('R-DES-02: Descuentos en cascada', () => {
    it('un descuento comercial reduce SubTotal correctamente', () => {
      // MontoTotal = 1000.00000, Descuento = 100.00000 → SubTotal = 900.00000
      const result = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
        { montoDescuento: '100.00000', codigoDescuento: '07' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('900.00000');
      expect(result.descuentosCalculados[0]?.montoDescuento.toFixedString()).toBe('100.00000');
      expect(result.reglas).toContain('R-DES-02');
    });

    it('dos descuentos en cascada acumulan correctamente', () => {
      // B₀ = 1000.00000
      // D₁ = 100.00000 → B₁ = 900.00000
      // D₂ = 90.00000  → B₂ = 810.00000 = SubTotal
      const result = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
        { montoDescuento: '100.00000', codigoDescuento: '07' },
        { montoDescuento: '90.00000', codigoDescuento: '08' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('810.00000');
      expect(result.descuentosCalculados).toHaveLength(2);
    });

    it('cinco descuentos en cascada (máximo permitido)', () => {
      // B₀ = 1000.00000
      // D₁ = 200.00000 → B₁ = 800.00000
      // D₂ = 100.00000 → B₂ = 700.00000
      // D₃ = 50.00000  → B₃ = 650.00000
      // D₄ = 25.00000  → B₄ = 625.00000
      // D₅ = 25.00000  → B₅ = 600.00000 = SubTotal
      const result = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
        { montoDescuento: '200.00000', codigoDescuento: '04' },
        { montoDescuento: '100.00000', codigoDescuento: '05' },
        { montoDescuento: '50.00000', codigoDescuento: '06' },
        { montoDescuento: '25.00000', codigoDescuento: '07' },
        { montoDescuento: '25.00000', codigoDescuento: '08' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('600.00000');
      expect(result.descuentosCalculados).toHaveLength(5);
    });

    it('descuento que cubre exactamente MontoTotal → SubTotal = 0', () => {
      const result = calcularDescuentosYSubTotal('FE', 1, money('500.00000'), [
        { montoDescuento: '500.00000', codigoDescuento: '07' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('0.00000');
    });

    it('descuento de regalía (01) único → SubTotal = 0', () => {
      const result = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
        { montoDescuento: '1000.00000', codigoDescuento: '01' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('0.00000');
      expect(result.descuentosCalculados[0]?.codigoDescuento).toBe('01');
    });

    it('descuento de bonificación (03) único → SubTotal = 0', () => {
      const result = calcularDescuentosYSubTotal('FE', 1, money('750.00000'), [
        { montoDescuento: '750.00000', codigoDescuento: '03' },
      ]);
      expect(result.subTotal.toFixedString()).toBe('0.00000');
    });

    it('redondea MontoDescuento individual a 5 decimales (STAGE_2_DESCUENTO_INDIVIDUAL)', () => {
      // Descuento con más de 5 decimales en la entrada → se redondea
      const result = calcularDescuentosYSubTotal('FE', 1, money('100.00000'), [
        { montoDescuento: '10.123456', codigoDescuento: '07' },
      ]);
      // 10.123456 → round₅ = 10.12346 (6.º decimal = 6 ≥ 5 → sube)
      expect(result.descuentosCalculados[0]?.montoDescuento.toFixedString()).toBe('10.12346');
    });
  });

  describe('R-DES-02: Validaciones de límites', () => {
    it('lanza error si descuento supera el saldo disponible', () => {
      expect(() =>
        calcularDescuentosYSubTotal('FE', 1, money('100.00000'), [
          { montoDescuento: '150.00000', codigoDescuento: '07' },
        ]),
      ).toThrow(DomainError);
    });

    it('lanza error si segundo descuento supera el saldo remanente', () => {
      expect(() =>
        calcularDescuentosYSubTotal('FE', 1, money('100.00000'), [
          { montoDescuento: '80.00000', codigoDescuento: '07' },
          { montoDescuento: '30.00000', codigoDescuento: '08' }, // saldo = 20.00000
        ]),
      ).toThrow(DomainError);
    });

    it('lanza error si se envían más de 5 descuentos', () => {
      expect(() =>
        calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
          { montoDescuento: '10.00000', codigoDescuento: '04' },
          { montoDescuento: '10.00000', codigoDescuento: '05' },
          { montoDescuento: '10.00000', codigoDescuento: '06' },
          { montoDescuento: '10.00000', codigoDescuento: '07' },
          { montoDescuento: '10.00000', codigoDescuento: '08' },
          { montoDescuento: '10.00000', codigoDescuento: '09' },
        ]),
      ).toThrow(DomainError);
    });

    it('lanza error si codigoDescuento "02" (AMB-06 bloqueado)', () => {
      expect(() =>
        calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), [
          { montoDescuento: '100.00000', codigoDescuento: '02' },
        ]),
      ).toThrow(DomainError);
    });
  });

  describe('REP: Descuento Condición 4', () => {
    it('REP sin descuentos: SubTotal = MontoTotal (R-LIN-02)', () => {
      const result = calcularDescuentosYSubTotal('REP', 1, money('2000.00000'), null);
      expect(result.subTotal.toFixedString()).toBe('2000.00000');
      expect(result.reglas).toContain('R-LIN-02');
    });

    it('lanza error si se envían descuentos en REP (Condición 4)', () => {
      expect(() =>
        calcularDescuentosYSubTotal('REP', 1, money('1000.00000'), [
          { montoDescuento: '100.00000', codigoDescuento: '07' },
        ]),
      ).toThrow(DomainError);
    });
  });

  describe('Determinismo y no mutación', () => {
    it('es determinista: misma entrada produce mismo resultado', () => {
      const descuentos = [{ montoDescuento: '150.00000', codigoDescuento: '07' as const }];
      const r1 = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), descuentos);
      const r2 = calcularDescuentosYSubTotal('FE', 1, money('1000.00000'), descuentos);
      expect(r1.subTotal.toFixedString()).toBe(r2.subTotal.toFixedString());
    });
  });
});
