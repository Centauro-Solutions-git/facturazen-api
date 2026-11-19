/**
 * Pruebas de regresión — Separación de responsabilidades del contrato
 *
 * Demuestran que la calculadora opera correctamente sin recibir datos
 * administrativos del comprobante (`condicionVenta`, `informacionReferencia`).
 *
 * Fundamento de la separación:
 * - `condicionVenta`: no es operando de ninguna fórmula ni selector de
 *   tratamiento tributario. Es responsabilidad de la API interna de facturación.
 * - `informacionReferencia`: datos de construcción del comprobante ante Hacienda
 *   (XML_ONLY). Ninguno de sus campos afecta ningún cálculo.
 *
 * Referencia normativa: Anexo 1 v4.4, págs. 24, 35, 37, 42, 57–58, 70, 73–74.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';

describe('Regresión — Contrato mínimo sin datos administrativos', () => {
  describe('FE: calcula correctamente sin condicionVenta', () => {
    it('FE con IVA 13%: resultado correcto sin condicionVenta', () => {
      // Verificación independiente: 1000 × 0.13 = 130.00000; total = 1130.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      expect(result[0]?.montoTotal.toFixedString()).toBe('1000.00000');
      expect(result[0]?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });

    it('NC: calcula correctamente sin informacionReferencia', () => {
      // NC requería informacionReferencia en el contrato anterior.
      // La calculadora no la necesita para calcular.
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'NC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '2',
            precioUnitario: '500',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      // 2 × 500 = 1000; IVA = 130; total = 1130
      expect(result[0]?.montoTotal.toFixedString()).toBe('1000.00000');
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });

    it('ND: calcula correctamente sin condicionVenta ni informacionReferencia', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'ND',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '250',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
          },
        ],
      });
      // 250 × 0.04 = 10; total = 260
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('10.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('260.00000');
    });
  });

  describe('REP: calcula correctamente sin condicionVenta ni informacionReferencia', () => {
    it('REP con montoTotal y sin impuestos: MontoTotalLinea = montoTotal', () => {
      // REP requería condicionVenta e informacionReferencia en el contrato anterior.
      // La calculadora no los necesita para calcular.
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago de servicio',
            montoTotal: '5000.00000',
          },
        ],
      });
      expect(result[0]?.montoTotal.toFixedString()).toBe('5000.00000');
      expect(result[0]?.subTotal.toFixedString()).toBe('5000.00000');
      expect(result[0]?.impuestos).toHaveLength(0);
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('5000.00000');
    });

    it('REP con IVA 13%: Monto = SubTotal × 0.13 (R-IVA-06) sin datos administrativos', () => {
      // Verificación independiente: 1000 × 0.13 = 130.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago de servicio gravado',
            montoTotal: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });

    it('REP con IVA 4%: Monto = SubTotal × 0.04 sin datos administrativos', () => {
      // 2500 × 0.04 = 100.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago de servicio reducido',
            montoTotal: '2500.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('100.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('2600.00000');
    });
  });

  describe('Múltiples líneas sin datos administrativos', () => {
    it('FE con 3 líneas: cada línea calcula independientemente', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '100',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
          {
            numeroLinea: 2,
            cantidad: '2',
            precioUnitario: '200',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
          },
          {
            numeroLinea: 3,
            cantidad: '1',
            precioUnitario: '50',
          },
        ],
      });
      expect(result).toHaveLength(3);
      // Línea 1: 100 × 0.13 = 13; total = 113
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('13.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('113.00000');
      // Línea 2: 400 × 0.04 = 16; total = 416
      expect(result[1]?.impuestos[0]?.monto.toFixedString()).toBe('16.00000');
      expect(result[1]?.montoTotalLinea.toFixedString()).toBe('416.00000');
      // Línea 3: sin impuesto; total = 50
      expect(result[2]?.montoTotalLinea.toFixedString()).toBe('50.00000');
    });
  });
});
