import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { calcularLinea } from '../../../src/domain/pipeline/line-calculator.js';
import type { LineCalculationInput } from '../../../src/domain/pipeline/line-calculation.types.js';

describe('calcularLinea — Pipeline de dominio (interno)', () => {
  describe('FE: Línea sin descuentos ni impuestos', () => {
    it('calcula MontoTotalLinea = SubTotal cuando no hay impuestos', () => {
      // 5 × 200.00000 = 1000.00000
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '5.000',
        precioUnitario: '200.00000',
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('1000.00000');
      expect(result.subTotal.toFixedString()).toBe('1000.00000');
      expect(result.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1000.00000');
    });
  });

  describe('FE: IVA General 13%', () => {
    it('calcula pipeline completo con IVA 13%', () => {
      // 1 × 1000.00000 = 1000.00000
      // IVA = 1000.00000 × 0.13 = 130.00000
      // MontoTotalLinea = 1000.00000 + 130.00000 = 1130.00000
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('1000.00000');
      expect(result.subTotal.toFixedString()).toBe('1000.00000');
      expect(result.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('130.00000');
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });
  });

  describe('FE: Descuentos comerciales sucesivos + IVA', () => {
    it('dos descuentos en cascada + IVA 13%', () => {
      // MontoTotal = 2000.00000
      // D₁ = 200.00000 → saldo = 1800.00000
      // D₂ = 180.00000 → SubTotal = 1620.00000
      // IVA = 1620.00000 × 0.13 = 210.60000
      // MontoTotalLinea = 1620.00000 + 210.60000 = 1830.60000
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '1000.00000',
        descuentos: [
          { montoDescuento: '200.00000', codigoDescuento: '07' },
          { montoDescuento: '180.00000', codigoDescuento: '08' },
        ],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('2000.00000');
      expect(result.descuentos).toHaveLength(2);
      expect(result.subTotal.toFixedString()).toBe('1620.00000');
      expect(result.baseImponible?.toFixedString()).toBe('1620.00000');
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('210.60000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1830.60000');
    });
  });

  describe('FE: Tarifa Exenta (CodigoTarifaIVA = "10")', () => {
    it('IVA exento: ImpuestoNeto = 0, MontoTotalLinea = SubTotal', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '500.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '10' }],
      };
      const result = calcularLinea(input);
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('500.00000');
    });
  });

  describe('FE: Regalía al 100% (R-IVA-05)', () => {
    it('regalía completa: BaseImponible=0, IVA sobre MontoTotal, ImpuestoAsumido=IVA', () => {
      // MontoTotal = 1000.00000, Descuento 01 = 1000.00000 → SubTotal = 0.00000
      // BaseImponible (campo XML) = 0.00000 (R-BAS-01)
      // IVA (base interna = MontoTotal) = 1000.00000 × 0.13 = 130.00000 (R-IVA-05)
      // ImpuestoAsumidoEmisorFabrica = 130.00000, ImpuestoNeto = 0.00000
      // MontoTotalLinea = 0.00000 + 0.00000 = 0.00000
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('1000.00000');
      expect(result.subTotal.toFixedString()).toBe('0.00000');
      expect(result.baseImponible?.toFixedString()).toBe('0.00000');
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('0.00000');
    });

    it('bonificación (03) completa: mismo comportamiento que regalía (01)', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '500.00000',
        descuentos: [{ montoDescuento: '500.00000', codigoDescuento: '03' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
      };
      const result = calcularLinea(input);
      expect(result.baseImponible?.toFixedString()).toBe('0.00000');
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('20.00000');
      expect(result.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
      expect(result.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('20.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('0.00000');
    });
  });

  describe('AMB-07: Regalía parcial bloqueada', () => {
    it('lanza error si regalía (01) no cubre el 100% de MontoTotal', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        descuentos: [{ montoDescuento: '500.00000', codigoDescuento: '01' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      expect(() => calcularLinea(input)).toThrow(DomainError);
    });
  });

  describe('FEE: Exportación — BaseImponible e ImpuestoNeto Condición 4', () => {
    it('FEE sin impuesto: BaseImponible = undefined, ImpuestoNeto = undefined', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FEE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
      };
      const result = calcularLinea(input);
      expect(result.baseImponible).toBeUndefined();
      expect(result.impuestoNeto).toBeUndefined();
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(result.montoTotalLinea.toFixedString()).toBe('1000.00000');
    });

    it('FEE con IVA 13% (tarifa positiva): bloqueado — AMB-FEE-01 (INFERIDA)', () => {
      // Pág. 42: fórmula general Monto = Tarifa × BaseImponible.
      // Excepción explícita solo para REP. No existe excepción para FEE con tarifa positiva.
      const input: LineCalculationInput = {
        tipoDocumento: 'FEE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      expect(() => calcularLinea(input)).toThrow(DomainError);
    });

    it('FEE con IVA codigoTarifaIVA 01 (0%): Monto = 0 — R-IVA-FEE-01 (VERIFICADA)', () => {
      // 0 × cualquier_base = 0 — trivialmente verificado
      // ImpuestoNeto e ImpuestoAsumidoEmisorFabrica son Condición 4 en FEE
      // MontoTotalLinea = SubTotal = 1000 (R-TOT-01)
      const input: LineCalculationInput = {
        tipoDocumento: 'FEE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
      };
      const result = calcularLinea(input);
      expect(result.baseImponible).toBeUndefined();
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.impuestoNeto).toBeUndefined();
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(result.montoTotalLinea.toFixedString()).toBe('1000.00000');
      expect(result.reglasAplicadas).toContain('R-IVA-FEE-01');
    });
  });

  describe('REP: Estrategia especial (R-LIN-02, R-IVA-06)', () => {
    it('REP sin impuestos: MontoTotal = SubTotal = MontoTotalLinea', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '2500.00000',
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('2500.00000');
      expect(result.subTotal.toFixedString()).toBe('2500.00000');
      expect(result.baseImponible).toBeUndefined();
      expect(result.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(result.montoTotalLinea.toFixedString()).toBe('2500.00000');
    });

    it('REP con IVA 13%: Monto = SubTotal × 0.13 (R-IVA-06, fórmula)', () => {
      // SubTotal = 1000.00000, IVA = 1000.00000 × 0.13 = 130.00000
      // MontoTotalLinea = 1000.00000 + 130.00000 = 1130.00000
      const input: LineCalculationInput = {
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '1000.00000',
        impuestosREP: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result.impuestos[0]?.codigo).toBe('01');
      expect(result.impuestoNeto?.toFixedString()).toBe('130.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });

    it('REP rechaza campo cantidad (Condición 4)', () => {
      expect(() =>
        calcularLinea({
          tipoDocumento: 'REP',
          numeroLinea: 1,
          montoTotalREP: '1000.00000',
          cantidad: '1.000',
        }),
      ).toThrow(DomainError);
    });

    it('REP rechaza descuentos (Condición 4)', () => {
      expect(() =>
        calcularLinea({
          tipoDocumento: 'REP',
          numeroLinea: 1,
          montoTotalREP: '1000.00000',
          descuentos: [{ montoDescuento: '100.00000', codigoDescuento: '07' }],
        }),
      ).toThrow(DomainError);
    });
  });

  describe('NC/ND: Tarifas transitorias', () => {
    it('NC con Transitorio 0% (CodigoTarifaIVA = "05"): IVA = 0', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'NC',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '05', tarifa: '0.00' }],
      };
      const result = calcularLinea(input);
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1000.00000');
    });

    it('ND con Transitorio 4% (CodigoTarifaIVA = "06"): IVA = 40.00000', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'ND',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '06', tarifa: '4.00' }],
      };
      const result = calcularLinea(input);
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('40.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('1040.00000');
    });
  });

  describe('Precisión decimal y límites', () => {
    it('1.500 × 333.33333 = 499.999995 → ROUND_HALF_UP → 500.00000', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.500',
        precioUnitario: '333.33333',
      };
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('500.00000');
    });

    it('IVA con resultado que requiere redondeo ROUND_HALF_UP', () => {
      // 100.00001 × 0.13 = 13.0000013 → round₅ = 13.00000
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100.00001',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('13.00000');
    });
  });

  describe('Trazabilidad de reglas', () => {
    it('registra las reglas aplicadas en el pipeline', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const result = calcularLinea(input);
      expect(result.reglasAplicadas).toContain('R-LIN-01');
      expect(result.reglasAplicadas).toContain('R-LIN-03');
      expect(result.reglasAplicadas).toContain('R-BAS-01');
      expect(result.reglasAplicadas).toContain('R-IVA-03');
      expect(result.reglasAplicadas).toContain('R-NET-01');
      expect(result.reglasAplicadas).toContain('R-TOT-01');
    });
  });

  describe('Determinismo y no mutación', () => {
    it('es determinista: misma entrada produce mismo resultado', () => {
      const input: LineCalculationInput = {
        tipoDocumento: 'FE',
        numeroLinea: 1,
        cantidad: '3.141',
        precioUnitario: '271.82818',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      };
      const r1 = calcularLinea(input);
      const r2 = calcularLinea(input);
      expect(r1.montoTotal.toFixedString()).toBe(r2.montoTotal.toFixedString());
      expect(r1.montoTotalLinea.toFixedString()).toBe(r2.montoTotalLinea.toFixedString());
    });

    it('no muta la entrada', () => {
      const input = Object.freeze({
        tipoDocumento: 'FE' as const,
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '500.00000',
      });
      const result = calcularLinea(input);
      expect(result.montoTotal.toFixedString()).toBe('1000.00000');
    });
  });

  describe('Escenarios normativos bloqueados', () => {
    it('lanza error si se usa código de impuesto "03" (fuera del alcance del Incremento 2)', () => {
      expect(() =>
        calcularLinea({
          tipoDocumento: 'FE',
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '1000.00000',
          impuestos: [{ codigo: '03', codigoTarifaIVA: '08', tarifa: '13.00' }],
        }),
      ).toThrow(DomainError);
    });

    it('lanza error si se usa Transitorio "05" en FE (solo NC/ND)', () => {
      expect(() =>
        calcularLinea({
          tipoDocumento: 'FE',
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '1000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '05', tarifa: '0.00' }],
        }),
      ).toThrow(DomainError);
    });
  });
});

describe('LineCalculationService — Fachada de aplicación (T2: Guardia Normativa garantizada)', () => {
  describe('Validación estructural Zod', () => {
    it('lanza error si el payload no tiene tipoDocumento', () => {
      expect(() => LineCalculationService.calcularLineas({ lineas: [] })).toThrow();
    });

    it('lanza error si tipoDocumento no es válido', () => {
      expect(() =>
        LineCalculationService.calcularLineas({ tipoDocumento: 'XX', lineas: [] }),
      ).toThrow();
    });
  });

  describe('Guardia Normativa bloqueada antes del cálculo', () => {
    it('solicitud con CodigoTarifaIVA "07" (AMB-03) no produce resultados financieros', () => {
      // AMB-03: CodigoTarifaIVA "07" está bloqueado por NormativeGuard
      const payload = {
        tipoDocumento: 'NC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '07', tarifa: '8.00' }],
          },
        ],
      };
      expect(() => LineCalculationService.calcularLineas(payload)).toThrow();
    });

    it('solicitud con código de descuento "02" (AMB-06) no produce resultados financieros', () => {
      const payload = {
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            descuentos: [{ montoDescuento: '100', codigoDescuento: '02' }],
          },
        ],
      };
      expect(() => LineCalculationService.calcularLineas(payload)).toThrow();
    });
  });

  describe('Cálculo correcto a través de la fachada', () => {
    it('FE con IVA 13% produce resultado correcto', () => {
      const payload = {
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      };
      const results = LineCalculationService.calcularLineas(payload);
      expect(results).toHaveLength(1);
      expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });
  });
});

describe('REP — Condiciones normativas pág. 37 (pipeline completo)', () => {
  describe('Condición 2 — Nodo Impuesto condicional', () => {
    it('REP sin impuestosREP: ImpuestoNeto = 0, MontoTotalLinea = SubTotal', () => {
      const result = calcularLinea({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '3000.00000',
      });
      expect(result.impuestos).toHaveLength(0);
      expect(result.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(result.montoTotalLinea.toFixedString()).toBe('3000.00000');
    });

    it('REP con impuestosREP presente: calcula IVA y suma a MontoTotalLinea', () => {
      const result = calcularLinea({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '1000.00000',
        impuestosREP: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      });
      expect(result.impuestos).toHaveLength(1);
      expect(result.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });
  });

  describe('Condición 1 — Impuesto.Codigo obligatorio en resultado', () => {
    it('codigo en TaxResult es "01" (no null) cuando el nodo Impuesto está presente', () => {
      const result = calcularLinea({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '1000.00000',
        impuestosREP: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      });
      expect(result.impuestos[0]?.codigo).toBe('01');
    });
  });

  describe('Condición 4 — BaseImponible inexistente en REP', () => {
    it('baseImponible es undefined en REP (Condición 4)', () => {
      const result = calcularLinea({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '1000.00000',
        impuestosREP: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      });
      expect(result.baseImponible).toBeUndefined();
    });

    it('IVA se calcula sobre SubTotal (no BaseImponible) en REP', () => {
      // SubTotal = 500.00000, IVA = 500.00000 × 0.04 = 20.00000
      const result = calcularLinea({
        tipoDocumento: 'REP',
        numeroLinea: 1,
        montoTotalREP: '500.00000',
        impuestosREP: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
      });
      expect(result.baseImponible).toBeUndefined();
      expect(result.impuestos[0]?.monto.toFixedString()).toBe('20.00000');
    });
  });
});
