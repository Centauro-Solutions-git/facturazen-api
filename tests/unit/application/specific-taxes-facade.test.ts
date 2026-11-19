import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { NormativePendingValidationError } from '../../../src/domain/errors/domain.error.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';

/**
 * Payload base FE válido para pruebas de impuestos específicos.
 * Cantidad = 10.000, PrecioUnitario = 100.00000 → MontoTotal = 1000.00000
 */
function feBase(impuestos: unknown[]): object {
  return {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '10.000',
        precioUnitario: '100.00000',
        impuestos,
      },
    ],
  };
}

describe('Integración — Impuestos Específicos (Incremento 3.1)', () => {
  // ─── R-ESP-03: Combustibles ───────────────────────────────────────────────

  describe('R-ESP-03: Combustibles (código 03)', () => {
    it('FE con código 03: Monto = CantidadUnidadMedida × ImpuestoUnidad', () => {
      // MontoTotal = 10.000 × 100.00000 = 1000.00000
      // SubTotal = 1000.00000 (sin descuentos)
      // Impuesto 03: 10.000 × 5.00000 = 50.00000
      // BaseImponible = SubTotal + Esp03 = 1000.00000 + 50.00000 = 1050.00000
      // IVA 13%: 1050.00000 × 0.13 = 136.50000
      // ImpuestoNeto = 50.00000 + 136.50000 = 186.50000
      // MontoTotalLinea = 1000.00000 + 186.50000 = 1186.50000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      expect(linea).toBeDefined();
      const esp03 = linea?.impuestos.find((t) => t.codigo === '03');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp03?.monto.toFixedString()).toBe('50.00000');
      expect(iva01?.monto.toFixedString()).toBe('136.50000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1050.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('186.50000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1186.50000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-03');
      expect(linea?.reglasAplicadas).toContain('R-BAS-02');
    });

    it('FE con código 03 sin IVA: BaseImponible incluye el impuesto específico', () => {
      // MontoTotal = 1000.00000, Esp03 = 50.00000
      // BaseImponible = 1050.00000, ImpuestoNeto = 50.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1050.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('50.00000');
    });

    it('NormativeGuard bloquea código 04 (AMB-01) antes del pipeline', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '04',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '5.00000',
              },
            },
          ]),
        ),
      ).toThrow(NormativePendingValidationError);
    });

    it('NormativeGuard bloquea código 02 (AMB-02) antes del pipeline', () => {
      expect(() => LineCalculationService.calcularLineas(feBase([{ codigo: '02' }]))).toThrow(
        NormativePendingValidationError,
      );
    });
  });

  // ─── R-ESP-05: Bebidas sin alcohol ────────────────────────────────────────

  describe('R-ESP-05: Bebidas sin alcohol y jabones (código 05)', () => {
    it('FE con código 05: Monto = (CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad', () => {
      // MontoTotal = 1000.00000
      // Esp05: (10.000 / 500.00) × 10.00000 = 0.20000
      // BaseImponible = 1000.00000 + 0.20000 = 1000.20000
      // IVA 13%: 1000.20000 × 0.13 = 130.02600
      // ImpuestoNeto = 0.20000 + 130.02600 = 130.22600
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '05',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '10.000',
              volumenUnidadConsumo: '500.00',
              impuestoUnidad: '10.00000',
            },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp05 = linea?.impuestos.find((t) => t.codigo === '05');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp05?.monto.toFixedString()).toBe('0.20000');
      expect(iva01?.monto.toFixedString()).toBe('130.02600');
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.20000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-05');
    });

    it('FE con código 05: división no entera redondeada correctamente', () => {
      // (24.000 / 355.00) × 6.00000 = 0.40563...
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '05',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '24.000',
              volumenUnidadConsumo: '355.00',
              impuestoUnidad: '6.00000',
            },
          },
        ]),
      );
      const esp05 = result[0]?.impuestos.find((t) => t.codigo === '05');
      expect(esp05?.monto.toFixedString()).toBe('0.40563');
    });
  });

  // ─── R-ESP-06: Tabaco ─────────────────────────────────────────────────────

  describe('R-ESP-06: Tabaco (código 06)', () => {
    it('FE con código 06: Monto = CantidadUnidadMedida × ImpuestoUnidad', () => {
      // MontoTotal = 1000.00000
      // Esp06: 10.000 × 2.50000 = 25.00000
      // BaseImponible = 1000.00000 + 25.00000 = 1025.00000
      // IVA 13%: 1025.00000 × 0.13 = 133.25000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '2.50000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp06 = linea?.impuestos.find((t) => t.codigo === '06');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp06?.monto.toFixedString()).toBe('25.00000');
      expect(iva01?.monto.toFixedString()).toBe('133.25000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1025.00000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-06');
    });
  });

  // ─── R-ESP-12: Cemento ────────────────────────────────────────────────────

  describe('R-ESP-12: Cemento (código 12)', () => {
    it('FE con código 12: Monto = SubTotal × (Tarifa / 100)', () => {
      // MontoTotal = 1000.00000, SubTotal = 1000.00000
      // Esp12: 1000.00000 × 0.01 = 10.00000
      // BaseImponible = 1000.00000 + 10.00000 = 1010.00000
      // IVA 13%: 1010.00000 × 0.13 = 131.30000
      const result = LineCalculationService.calcularLineas(
        feBase([
          { codigo: '12', tarifa: '1.00' },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp12 = linea?.impuestos.find((t) => t.codigo === '12');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp12?.monto.toFixedString()).toBe('10.00000');
      expect(iva01?.monto.toFixedString()).toBe('131.30000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1010.00000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-12');
      expect(linea?.reglasAplicadas).toContain('R-BAS-02');
    });

    it('FE con código 12 sin IVA: MontoTotalLinea = SubTotal + Esp12', () => {
      // SubTotal = 1000.00000, Esp12 = 10.00000
      // ImpuestoNeto = 10.00000, MontoTotalLinea = 1010.00000
      const result = LineCalculationService.calcularLineas(
        feBase([{ codigo: '12', tarifa: '1.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestoNeto?.toFixedString()).toBe('10.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1010.00000');
    });

    it('código 12 con tarifa faltante: rechazado por el pipeline', () => {
      expect(() => LineCalculationService.calcularLineas(feBase([{ codigo: '12' }]))).toThrow(
        DomainError,
      );
    });
  });

  // ─── Impuestos múltiples ──────────────────────────────────────────────────

  describe('Impuestos múltiples en la misma línea', () => {
    it('03 + 12 + IVA 13%: BaseImponible acumula ambos específicos', () => {
      // MontoTotal = 1000.00000
      // Esp03: 10.000 × 5.00000 = 50.00000
      // Esp12: 1000.00000 × 0.01 = 10.00000
      // BaseImponible = 1000.00000 + 50.00000 + 10.00000 = 1060.00000
      // IVA 13%: 1060.00000 × 0.13 = 137.80000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000', impuestoUnidad: '5.00000' },
          },
          { codigo: '12', tarifa: '1.00' },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1060.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '137.80000',
      );
    });
  });

  // ─── Campos faltantes e incompatibles ────────────────────────────────────

  describe('Campos faltantes e incompatibles', () => {
    it('código 03 sin datosImpuestoEspecifico: rechazado con DomainError', () => {
      expect(() => LineCalculationService.calcularLineas(feBase([{ codigo: '03' }]))).toThrow(
        DomainError,
      );
    });

    it('código 05 con volumenUnidadConsumo = 0: rechazado con DomainError', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '5.00000',
              },
            },
          ]),
        ),
      ).toThrow(DomainError);
    });

    it('código 06 sin impuestoUnidad: rechazado con DomainError', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '06',
              datosImpuestoEspecifico: { cantidadUnidadMedida: '10.000' },
            },
          ]),
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── Regresión FE e IVA General ──────────────────────────────────────────

  describe('Regresión — FE con IVA General (sin impuestos específicos)', () => {
    it('FE con IVA 13%: BaseImponible = SubTotal (R-BAS-01, sin cambio)', () => {
      // MontoTotal = 1000.00000, SubTotal = 1000.00000
      // BaseImponible = 1000.00000 (R-BAS-01, sin específicos)
      // IVA 13%: 130.00000
      const result = LineCalculationService.calcularLineas(
        feBase([{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1130.00000');
      expect(linea?.reglasAplicadas).toContain('R-BAS-01');
      expect(linea?.reglasAplicadas).not.toContain('R-BAS-02');
    });

    it('FE sin impuestos: MontoTotalLinea = SubTotal (sin cambio)', () => {
      const result = LineCalculationService.calcularLineas(feBase([]));
      const linea = result[0];
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos).toHaveLength(0);
    });
  });

  // ─── Regresión REP ────────────────────────────────────────────────────────

  describe('Regresión — REP (sin cambio)', () => {
    it('REP con IVA 13%: cálculo correcto sin impuestos específicos', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            montoTotal: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });
  });

  // ─── Ausencia de resultados parciales en errores ──────────────────────────

  describe('Ausencia de resultados parciales en errores', () => {
    it('error en impuesto específico no devuelve resultados financieros parciales', () => {
      let result: unknown = null;
      try {
        result = LineCalculationService.calcularLineas(feBase([{ codigo: '03' }]));
      } catch {
        // esperado
      }
      expect(result).toBeNull();
    });
  });
});
