/**
 * Pruebas de documentación — Ejemplos del contrato-api.md
 *
 * Verifica que los ejemplos JSON documentados en contrato-api.md sean:
 * 1. Aceptados por el esquema Zod (parseAndValidateDocumentContext).
 * 2. Produzcan los resultados documentados mediante LineCalculationService.
 *
 * Referencia: docs/arquitectura/contrato-api.md, secciones 3.1, 4.3–4.6.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { parseAndValidateDocumentContext } from '../../../src/application/schemas/document-context.schema.js';

describe('Documentación — Ejemplos de contrato-api.md', () => {
  // ── Sección 3.1: Request FE con exoneración ──────────────────────────────
  describe('Sección 3.1 — Request FE con descuento y exoneración', () => {
    const requestFE = {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          codigoCABYS: '4321150300000',
          cantidad: '2.000',
          unidadMedida: 'Unid',
          detalle: 'Computadora portátil',
          precioUnitario: '500000.00000',
          descuentos: [
            {
              montoDescuento: '50000.00000',
              codigoDescuento: '07',
              naturalezaDescuento: 'Descuento promocional de temporada',
            },
          ],
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '04',
                numeroDocumento: 'AL-00123456-25',
                articulo: 11,
                inciso: 2,
                nombreInstitucion: '01',
                fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                tarifaExonerada: '5.00',
              },
            },
          ],
        },
      ],
    };

    it('el request FE documentado es aceptado por el esquema Zod', () => {
      expect(() => parseAndValidateDocumentContext(requestFE)).not.toThrow();
    });

    it('FE con descuento 50000 e IVA 13%: MontoTotal=1000000, SubTotal=950000, Monto IVA=123500', () => {
      // MontoTotal = 2 × 500000 = 1000000
      // SubTotal = 1000000 − 50000 = 950000
      // BaseImponible = 950000
      // Monto IVA = 950000 × 0.13 = 123500 (R-IVA-03)
      // MontoExoneracion = 950000 × (5/100) = 47500 (R-EXO-01)
      // ImpuestoNeto = 123500 − 47500 = 76000 (R-NET-01)
      // MontoTotalLinea = 950000 + 76000 = 1026000
      const result = LineCalculationService.calcularLineas(requestFE);
      const linea = result[0];
      expect(linea?.montoTotal.toFixedString()).toBe('1000000.00000');
      expect(linea?.subTotal.toFixedString()).toBe('950000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('950000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('123500.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('47500.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('76000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1026000.00000');
      expect(linea?.reglasAplicadas).toContain('R-EXO-01');
    });
  });

  // ── Sección 4.4: Request FEE exento ─────────────────────────────────────
  describe('Sección 4.4 — Request FEE con IVA exento (codigoTarifaIVA 10)', () => {
    const requestFEE = {
      tipoDocumento: 'FEE',
      lineas: [
        {
          numeroLinea: 1,
          codigoCABYS: '0111100000000',
          cantidad: '10.000',
          unidadMedida: 'Kg',
          detalle: 'Café en grano exportación',
          precioUnitario: '5000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
    };

    it('el request FEE documentado es aceptado por el esquema Zod', () => {
      expect(() => parseAndValidateDocumentContext(requestFEE)).not.toThrow();
    });

    it('FEE IVA exento (codigoTarifaIVA 10): Monto=0, baseImponible ausente (R-IVA-04)', () => {
      // R-IVA-04: tarifa exenta → Monto = 0 (pág. 42, explícitamente documentado)
      // MontoTotalLinea = SubTotal = 50000 (ImpuestoNeto es Condición 4 en FEE)
      const result = LineCalculationService.calcularLineas(requestFEE);
      const linea = result[0];
      expect(linea?.montoTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.subTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(linea?.impuestos[0]?.codigoTarifaIVA).toBe('10');
      expect(linea?.impuestoNeto).toBeUndefined();
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('FEE sin impuestos: MontoTotal=50000, MontoTotalLinea=50000', () => {
      // FEE sin impuestos sí funciona en el Incremento actual.
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '5000.00000',
          },
        ],
      });
      const linea = result[0];
      expect(linea?.montoTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.subTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestos).toHaveLength(0);
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });
  });

  // ── Sección 4.5: Request REP ─────────────────────────────────────────────
  describe('Sección 4.5 — Request REP con IVA 13%', () => {
    const requestREP = {
      tipoDocumento: 'REP',
      lineas: [
        {
          numeroLinea: 1,
          detalle: 'Abono parcial a factura de venta a crédito IVA 13%',
          montoTotal: '1000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    };

    it('el request REP documentado es aceptado por el esquema Zod', () => {
      expect(() => parseAndValidateDocumentContext(requestREP)).not.toThrow();
    });

    it('REP IVA 13%: SubTotal=1000, Monto=130 (R-IVA-06), MontoTotalLinea=1130', () => {
      // R-IVA-06: Monto = SubTotal × (Tarifa / 100) = 1000 × 0.13 = 130
      const result = LineCalculationService.calcularLineas(requestREP);
      const linea = result[0];
      expect(linea?.montoTotal.toFixedString()).toBe('1000.00000');
      expect(linea?.subTotal.toFixedString()).toBe('1000.00000');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('130.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1130.00000');
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('REP sin impuestos: MontoTotalLinea = montoTotal', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [{ numeroLinea: 1, detalle: 'Pago sin IVA', montoTotal: '5000.00000' }],
      });
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('5000.00000');
      expect(result[0]?.impuestos).toHaveLength(0);
    });

    it('REP rechaza condicionVenta si se envía (strict)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'REP',
          condicionVenta: '09',
          lineas: [{ numeroLinea: 1, montoTotal: '1000.00000' }],
        }),
      ).toThrow();
    });

    it('REP rechaza informacionReferencia si se envía (strict)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'REP',
          informacionReferencia: [
            { tipoDocIR: '01', numero: '123', fechaEmisionIR: '2025-01-01', codigo: '17' },
          ],
          lineas: [{ numeroLinea: 1, montoTotal: '1000.00000' }],
        }),
      ).toThrow();
    });
  });

  // ── Sección 4.6: Request FE con código 03 + IVA ──────────────────────────
  describe('Sección 4.6 — Request FE con impuesto específico código 03 + IVA', () => {
    const requestEsp03 = {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '10.000',
          precioUnitario: '100.00000',
          impuestos: [
            {
              codigo: '03',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '500.00',
                impuestoUnidad: '2.00000',
              },
            },
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
          ],
        },
      ],
    };

    it('el request FE con código 03 documentado es aceptado por el esquema Zod', () => {
      expect(() => parseAndValidateDocumentContext(requestEsp03)).not.toThrow();
    });

    it('FE código 03: Monto03=1000, BaseImponible=1000 (03 no integra), IVA=130, MontoTotalLinea=2130', () => {
      // MontoTotal = 10 × 100 = 1000
      // Monto03 = 500.00 × 2.00000 = 1000 (R-ESP-03, sin Cantidad)
      // BaseImponible = 1000 (R-BAS-01, código 03 no integra)
      // IVA = 1000 × 0.13 = 130
      // ImpuestoNeto = 1000 + 130 = 1130
      // MontoTotalLinea = 1000 + 1130 = 2130
      const result = LineCalculationService.calcularLineas(requestEsp03);
      const linea = result[0];
      expect(linea?.impuestos.find((t) => t.codigo === '03')?.monto.toFixedString()).toBe(
        '1000.00000',
      );
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '130.00000',
      );
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1130.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('2130.00000');
    });
  });
});
