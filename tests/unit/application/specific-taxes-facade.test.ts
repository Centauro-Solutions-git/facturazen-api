import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { NormativePendingValidationError } from '../../../src/domain/errors/domain.error.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';

/**
 * Payload base FE válido.
 * Cantidad = 10.000, PrecioUnitario = 100.00000 → MontoTotal = 1000.00000
 */
function feBase(impuestos: unknown[]): object {
  return {
    tipoDocumento: 'FE',
    lineas: [{ numeroLinea: 1, cantidad: '10.000', precioUnitario: '100.00000', impuestos }],
  };
}

describe('Integración — Impuestos Específicos (Incremento 3.1 corregido)', () => {
  // ─── R-ESP-03: Combustibles ───────────────────────────────────────────────

  describe('R-ESP-03: Combustibles (código 03)', () => {
    it('FE con código 03: Monto = CantidadUnidadMedida × ImpuestoUnidad (sin Cantidad de línea)', () => {
      // CantidadUnidadMedida = total de litros gravados = 500.00
      // ImpuestoUnidad = 2.00000 ₡/litro
      // Monto03 = 500.00 × 2.00000 = 1000.00000
      // 03 NO integra BaseImponible → BaseImponible = SubTotal = 1000.00000
      // IVA 13%: 1000.00000 × 0.13 = 130.00000
      // ImpuestoNeto = 1000.00000 + 130.00000 = 1130.00000
      // MontoTotalLinea = 1000.00000 + 1130.00000 = 2130.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      expect(linea).toBeDefined();
      const esp03 = linea?.impuestos.find((t) => t.codigo === '03');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp03?.monto.toFixedString()).toBe('1000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(iva01?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1130.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('2130.00000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-03');
      expect(linea?.reglasAplicadas).toContain('R-BAS-01');
      expect(linea?.reglasAplicadas).not.toContain('R-BAS-02');
    });

    it('Cantidad de línea diferente de 1 NO afecta Monto03 (R-ESP-03 no usa Cantidad)', () => {
      // feBase usa cantidad=10.000; el resultado debe ser idéntico a cantidad=1.000
      // porque Monto03 = CantidadUnidadMedida × ImpuestoUnidad
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
        ]),
      );
      const esp03 = result[0]?.impuestos.find((t) => t.codigo === '03');
      // Con cantidad=10.000: Monto03 = 500.00 × 2.00000 = 1000.00000 (igual que con cantidad=1)
      expect(esp03?.monto.toFixedString()).toBe('1000.00000');
    });

    it('FE con código 03 sin IVA: BaseImponible = SubTotal (03 no integra BaseImponible)', () => {
      // Monto03 = 500.00 × 2.00000 = 1000.00000
      // BaseImponible = 1000.00000 (R-BAS-01, 03 no suma)
      // ImpuestoNeto = 1000.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('2000.00000');
    });

    it('NormativeGuard bloquea código 04 (AMB-01)', () => {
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

    it('NormativeGuard bloquea código 02 (AMB-02)', () => {
      expect(() => LineCalculationService.calcularLineas(feBase([{ codigo: '02' }]))).toThrow(
        NormativePendingValidationError,
      );
    });
  });

  // ─── R-ESP-05A: Bebidas sin alcohol ──────────────────────────────────────

  describe('R-ESP-05A: Bebidas sin alcohol (código 05, BEBIDA_SIN_ALCOHOL)', () => {
    it('FE con código 05 bebida: Monto = Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)', () => {
      // Cantidad = 10.000, CantidadUnidadMedida = 350.00, VolumenUnidadConsumo = 350.00, ImpuestoUnidad = 6.00000
      // Monto05 = 10.000 × 350.00 × (6.00000 / 350.00) = 60.00000
      // 05 SÍ integra BaseImponible → BaseImponible = 1000.00000 + 60.00000 = 1060.00000
      // IVA 13%: 1060.00000 × 0.13 = 137.80000
      // ImpuestoNeto = 60.00000 + 137.80000 = 197.80000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '350.00',
              volumenUnidadConsumo: '350.00',
              impuestoUnidad: '6.00000',
            },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp05 = linea?.impuestos.find((t) => t.codigo === '05');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp05?.monto.toFixedString()).toBe('60.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1060.00000');
      expect(iva01?.monto.toFixedString()).toBe('137.80000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-05A');
      expect(linea?.reglasAplicadas).toContain('R-BAS-02');
    });

    it('FE con código 05 bebida: división no entera redondeada correctamente', () => {
      // Cantidad = 10.000, CantidadUnidadMedida = 355.00, VolumenUnidadConsumo = 355.00, ImpuestoUnidad = 6.00000
      // Monto05 = 10.000 × 355.00 × (6.00000 / 355.00) = 60.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '05',
            tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '355.00',
              volumenUnidadConsumo: '355.00',
              impuestoUnidad: '6.00000',
            },
          },
        ]),
      );
      const esp05 = result[0]?.impuestos.find((t) => t.codigo === '05');
      expect(esp05?.monto.toFixedString()).toBe('60.00000');
    });

    it('código 05 sin tipoProductoEspecifico: rechazado con DomainError', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '350.00',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── R-ESP-05B: Jabones de tocador ───────────────────────────────────────

  describe('R-ESP-05B: Jabones de tocador (código 05, JABON_TOCADOR)', () => {
    it('FE con código 05 jabón: Monto = Cantidad × VolumenUnidadConsumo × ImpuestoUnidad', () => {
      // Cantidad = 10.000, VolumenUnidadConsumo = 100.00 g, ImpuestoUnidad = 0.50000
      // Monto05 = 10.000 × 100.00 × 0.50000 = 500.00000
      // 05 SÍ integra BaseImponible → BaseImponible = 1000.00000 + 500.00000 = 1500.00000
      // IVA 13%: 1500.00000 × 0.13 = 195.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '05',
            tipoProductoEspecifico: 'JABON_TOCADOR',
            datosImpuestoEspecifico: { volumenUnidadConsumo: '100.00', impuestoUnidad: '0.50000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp05 = linea?.impuestos.find((t) => t.codigo === '05');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp05?.monto.toFixedString()).toBe('500.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1500.00000');
      expect(iva01?.monto.toFixedString()).toBe('195.00000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-05B');
      expect(linea?.reglasAplicadas).toContain('R-BAS-02');
    });
  });

  // ─── R-ESP-06: Tabaco ─────────────────────────────────────────────────────

  describe('R-ESP-06: Tabaco (código 06)', () => {
    it('FE con código 06: Monto = Cantidad × CantidadUnidadMedida × ImpuestoUnidad', () => {
      // Cantidad = 10.000, CantidadUnidadMedida = 20.000, ImpuestoUnidad = 2.50000
      // Monto06 = 10.000 × 20.000 × 2.50000 = 500.00000
      // 06 NO integra BaseImponible → BaseImponible = 1000.00000
      // IVA 13%: 1000.00000 × 0.13 = 130.00000
      // ImpuestoNeto = 500.00000 + 130.00000 = 630.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '20.000', impuestoUnidad: '2.50000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      const esp06 = linea?.impuestos.find((t) => t.codigo === '06');
      const iva01 = linea?.impuestos.find((t) => t.codigo === '01');
      expect(esp06?.monto.toFixedString()).toBe('500.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(iva01?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-06');
      expect(linea?.reglasAplicadas).not.toContain('R-BAS-02');
    });
  });

  // ─── R-ESP-12: Cemento ────────────────────────────────────────────────────

  describe('R-ESP-12: Cemento (código 12)', () => {
    it('FE con código 12: Monto = SubTotal × (Tarifa / 100)', () => {
      // SubTotal = 1000.00000, Tarifa = 1.00
      // Monto12 = 1000.00000 × 0.01 = 10.00000
      // 12 SÍ integra BaseImponible → BaseImponible = 1010.00000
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
      expect(linea?.baseImponible?.toFixedString()).toBe('1010.00000');
      expect(iva01?.monto.toFixedString()).toBe('131.30000');
      expect(linea?.reglasAplicadas).toContain('R-ESP-12');
      expect(linea?.reglasAplicadas).toContain('R-BAS-02');
    });

    it('FE con código 12 sin IVA: MontoTotalLinea = SubTotal + Monto12', () => {
      const result = LineCalculationService.calcularLineas(
        feBase([{ codigo: '12', tarifa: '1.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestoNeto?.toFixedString()).toBe('10.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1010.00000');
    });

    it('código 12 con tarifa faltante: rechazado con DomainError', () => {
      expect(() => LineCalculationService.calcularLineas(feBase([{ codigo: '12' }]))).toThrow(
        DomainError,
      );
    });
  });

  // ─── Impuestos múltiples ──────────────────────────────────────────────────

  describe('Impuestos múltiples en la misma línea', () => {
    it('05 bebida + 12 + IVA 13%: BaseImponible acumula solo 05 y 12', () => {
      // Cantidad = 10.000
      // Monto05 = 10.000 × 350.00 × (6.00000 / 350.00) = 60.00000 (suma a BaseImponible)
      // Monto12 = 1000.00000 × 0.01 = 10.00000 (suma a BaseImponible)
      // BaseImponible = 1000.00000 + 60.00000 + 10.00000 = 1070.00000
      // IVA 13%: 1070.00000 × 0.13 = 139.10000
      const result = LineCalculationService.calcularLineas(
        feBase([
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
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1070.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '139.10000',
      );
    });

    it('03 + 06 + IVA 13%: BaseImponible = SubTotal (03 y 06 no integran)', () => {
      // Monto03 = 500.00 × 2.00000 = 1000.00000 (no suma a BaseImponible)
      // Monto06 = 10.000 × 20.000 × 2.50000 = 500.00000 (no suma a BaseImponible)
      // BaseImponible = 1000.00000 (R-BAS-01, ninguno de los dos integra)
      // IVA 13%: 1000.00000 × 0.13 = 130.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '500.00', impuestoUnidad: '2.00000' },
          },
          {
            codigo: '06',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '20.000', impuestoUnidad: '2.50000' },
          },
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '130.00000',
      );
      expect(linea?.reglasAplicadas).toContain('R-BAS-01');
      expect(linea?.reglasAplicadas).not.toContain('R-BAS-02');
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
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '350.00',
                volumenUnidadConsumo: '0',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).toThrow(DomainError);
    });

    it('código 06 sin impuestoUnidad: rechazado con DomainError', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([{ codigo: '06', datosImpuestoEspecifico: { cantidadUnidadMedida: '20.000' } }]),
        ),
      ).toThrow(DomainError);
    });
  });

  // ─── Regresión FE e IVA General ──────────────────────────────────────────

  describe('Regresión — FE con IVA General (sin impuestos específicos)', () => {
    it('FE con IVA 13%: BaseImponible = SubTotal (R-BAS-01, sin cambio)', () => {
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

    it('FE sin impuestos: MontoTotalLinea = SubTotal', () => {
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

  // ─── Validación Decimal(7,2) de VolumenUnidadConsumo ────────────────────

  describe('Validación Decimal(7,2) — VolumenUnidadConsumo (pág. 41)', () => {
    it('acepta valor con 2 decimales: "355.00"', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '355.00',
                volumenUnidadConsumo: '355.00',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).not.toThrow();
    });

    it('acepta valor sin decimales: "355"', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '355.00',
                volumenUnidadConsumo: '355',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).not.toThrow();
    });

    it('acepta valor con 1 decimal: "99999.9"', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '355.00',
                volumenUnidadConsumo: '99999.9',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).not.toThrow();
    });

    it('rechaza 3 decimales: "355.001" viola Decimal(7,2)', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '355.00',
                volumenUnidadConsumo: '355.001',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).toThrow();
    });

    it('rechaza 6 enteros: "100000.00" viola Decimal(7,2) — máximo 5 enteros', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '05',
              tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '355.00',
                volumenUnidadConsumo: '100000.00',
                impuestoUnidad: '6.00000',
              },
            },
          ]),
        ),
      ).toThrow();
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
