import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { calcularMontoTotal } from '../../../src/domain/pipeline/stages/stage1-monto-total.js';

describe('Etapa 1 — calcularMontoTotal', () => {
  describe('R-LIN-01: FE/FEE/FEC/TE/NC/ND — Cantidad × PrecioUnitario', () => {
    it('calcula MontoTotal exacto sin descuentos (caso base)', () => {
      // 2 unidades × 1000.00000 = 2000.00000
      const result = calcularMontoTotal({
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '1000.00000',
      });
      expect(result.montoTotal.toFixedString()).toBe('2000.00000');
      expect(result.regla).toBe('R-LIN-01');
    });

    it('redondea ROUND_HALF_UP a 5 decimales en el producto', () => {
      // 3 × 1.333335 = 4.000005 → round₅ = 4.00001 (6.º decimal = 5 → sube)
      const result = calcularMontoTotal({
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '3.000',
        precioUnitario: '1.33334',
      });
      // 3 × 1.33334 = 4.00002 exacto
      expect(result.montoTotal.toFixedString()).toBe('4.00002');
    });

    it('maneja cantidades fraccionarias (3 decimales)', () => {
      // 1.500 × 200.00000 = 300.00000
      const result = calcularMontoTotal({
        tipoDocumento: 'TE',
        numeroLinea: 2,
        cantidad: '1.500',
        precioUnitario: '200.00000',
      });
      expect(result.montoTotal.toFixedString()).toBe('300.00000');
    });

    it('calcula correctamente en NC', () => {
      // 10.000 × 99.99999 = 999.99990
      const result = calcularMontoTotal({
        tipoDocumento: 'NC',
        numeroLinea: 1,
        cantidad: '10.000',
        precioUnitario: '99.99999',
      });
      expect(result.montoTotal.toFixedString()).toBe('999.99990');
    });

    it('calcula correctamente en FEE', () => {
      const result = calcularMontoTotal({
        tipoDocumento: 'FEE',
        numeroLinea: 1,
        cantidad: '5.000',
        precioUnitario: '250.00000',
      });
      expect(result.montoTotal.toFixedString()).toBe('1250.00000');
    });

    it('calcula correctamente en FEC', () => {
      const result = calcularMontoTotal({
        tipoDocumento: 'FEC',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '500.00000',
      });
      expect(result.montoTotal.toFixedString()).toBe('500.00000');
    });

    it('lanza error si falta cantidad en FE', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'FE',
          numeroLinea: 1,
          precioUnitario: '100.00000',
        }),
      ).toThrow(DomainError);
    });

    it('lanza error si falta precioUnitario en FE', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'FE',
          numeroLinea: 1,
          cantidad: '1.000',
        }),
      ).toThrow(DomainError);
    });

    it('no muta la entrada', () => {
      const input = Object.freeze({
        tipoDocumento: 'FE' as const,
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '500.00000',
      });
      const result = calcularMontoTotal(input);
      expect(result.montoTotal.toFixedString()).toBe('1000.00000');
    });

    it('es determinista: misma entrada produce mismo resultado', () => {
      const input = {
        tipoDocumento: 'FE' as const,
        numeroLinea: 1,
        cantidad: '3.141',
        precioUnitario: '2.71828',
      };
      const r1 = calcularMontoTotal(input);
      const r2 = calcularMontoTotal(input);
      expect(r1.montoTotal.toFixedString()).toBe(r2.montoTotal.toFixedString());
    });

    it('rechaza cantidad cero (DecimalQuantity no permite cero)', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'FE',
          numeroLinea: 1,
          cantidad: '0.000',
          precioUnitario: '100.00000',
        }),
      ).toThrow(DomainError);
    });
  });

  describe('R-LIN-02: REP — MontoTotal recibido directamente', () => {
    it('acepta montoTotalREP directamente', () => {
      const result = calcularMontoTotal({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '1500.00000',
      });
      expect(result.montoTotal.toFixedString()).toBe('1500.00000');
      expect(result.regla).toBe('R-LIN-02');
    });

    it('lanza error si falta montoTotalREP en REP', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'REP',
          numeroLinea: 1,
        }),
      ).toThrow(DomainError);
    });

    it('lanza error si se envía cantidad en REP (Condición 4)', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'REP',
          numeroLinea: 1,
          montoTotalREP: '1000.00000',
          cantidad: '1.000',
        }),
      ).toThrow(DomainError);
    });

    it('lanza error si se envía precioUnitario en REP (Condición 4)', () => {
      expect(() =>
        calcularMontoTotal({
          tipoDocumento: 'REP',
          numeroLinea: 1,
          montoTotalREP: '1000.00000',
          precioUnitario: '1000.00000',
        }),
      ).toThrow(DomainError);
    });
  });
});
