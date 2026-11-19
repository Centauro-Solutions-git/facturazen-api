/**
 * Pruebas — IVA en Factura Electrónica de Exportación (FEE)
 *
 * Fundamento normativo (Anexo 1 v4.4):
 * - BaseImponible: Condición 4 (Inexistente) en FEE (pág. 37).
 * - ImpuestoNeto: Condición 4 en FEE (pág. 47).
 * - ImpuestoAsumidoEmisorFabrica: Condición 4 en FEE (pág. 46).
 * - Monto IVA: Condición 1 en FEE (pág. 42).
 * - Fórmula general IVA (pág. 42): Monto = Tarifa × BaseImponible.
 * - Excepción explícita solo para REP (pág. 42): Monto = Tarifa × SubTotal.
 * - No existe excepción explícita para FEE con tarifa positiva → AMB-FEE-01 (INFERIDA, bloqueada).
 * - Tarifa 0% (codigoTarifaIVA 01, 11): Monto = 0 (trivialmente verificado, R-IVA-FEE-01).
 * - Tarifa Exenta (codigoTarifaIVA 10): Monto = 0 (R-IVA-04, explícitamente documentado pág. 42).
 * - MontoTotalLinea = SubTotal (ImpuestoNeto es Condición 4, R-TOT-01).
 */
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { parseAndValidateDocumentContext } from '../../../src/application/schemas/document-context.schema.js';

/** Payload FEE base: Cantidad=10, PrecioUnitario=5000 → MontoTotal=50000, SubTotal=50000 */
function feeBase(impuestos: unknown[]): object {
  return {
    tipoDocumento: 'FEE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '10.000',
        precioUnitario: '5000.00000',
        impuestos,
      },
    ],
  };
}

describe('IVA en FEE — R-IVA-FEE-01 y AMB-FEE-01', () => {
  // ── 1. FEE sin impuestos ──────────────────────────────────────────────────
  describe('1. FEE sin impuestos', () => {
    it('FEE sin impuestos: MontoTotal=SubTotal=MontoTotalLinea, sin baseImponible', () => {
      const result = LineCalculationService.calcularLineas(feeBase([]));
      const linea = result[0];
      expect(linea?.montoTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.subTotal.toFixedString()).toBe('50000.00000');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestos).toHaveLength(0);
      expect(linea?.impuestoNeto).toBeUndefined();
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
    });
  });

  // ── 2. FEE con tarifa 0% — VERIFICADA (R-IVA-FEE-01) ────────────────────
  describe('2. FEE con tarifa 0% — VERIFICADA (R-IVA-FEE-01)', () => {
    it('FEE codigoTarifaIVA 01 (0%): Monto = 0.00000', () => {
      // 0 × cualquier_base = 0 — trivialmente verificado
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(linea?.impuestos[0]?.codigoTarifaIVA).toBe('01');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestoNeto).toBeUndefined();
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
      expect(linea?.reglasAplicadas).toContain('R-IVA-FEE-01');
    });

    it('FEE codigoTarifaIVA 11 (0% sin crédito): Monto = 0.00000', () => {
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(linea?.impuestos[0]?.codigoTarifaIVA).toBe('11');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestoNeto).toBeUndefined();
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
      expect(linea?.reglasAplicadas).toContain('R-IVA-FEE-01');
    });
  });

  // ── 3. FEE con tarifa exenta — VERIFICADA (R-IVA-04) ─────────────────────
  describe('3. FEE con tarifa exenta — VERIFICADA (R-IVA-04)', () => {
    it('FEE codigoTarifaIVA 10 (Exenta): Monto = 0.00000 (R-IVA-04, pág. 42)', () => {
      // Pág. 42: "Cuando se utilice el código 10 de tarifa exenta, se deberá de indicar '0' en este campo."
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(linea?.impuestos[0]?.codigoTarifaIVA).toBe('10');
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestoNeto).toBeUndefined();
      expect(linea?.montoTotalLinea.toFixedString()).toBe('50000.00000');
    });
  });

  // ── 4. FEE con tarifa positiva — AMB-FEE-01 (INFERIDA, bloqueada) ────────
  describe('4. FEE con tarifa positiva — AMB-FEE-01 (INFERIDA, bloqueada)', () => {
    it('FEE codigoTarifaIVA 08 (13%): bloqueado — base de cálculo no definida en pág. 42', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]),
        ),
      ).toThrow(DomainError);
    });

    it('FEE codigoTarifaIVA 04 (4%): bloqueado — AMB-FEE-01', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }]),
        ),
      ).toThrow(DomainError);
    });

    it('FEE codigoTarifaIVA 02 (1%): bloqueado — AMB-FEE-01', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '02', tarifa: '1.00' }]),
        ),
      ).toThrow(DomainError);
    });

    it('FEE codigoTarifaIVA 03 (2%): bloqueado — AMB-FEE-01', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '03', tarifa: '2.00' }]),
        ),
      ).toThrow(DomainError);
    });

    it('FEE codigoTarifaIVA 08 (13%): no devuelve resultados financieros parciales', () => {
      let result: unknown = null;
      try {
        result = LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]),
        );
      } catch {
        // esperado
      }
      expect(result).toBeNull();
    });
  });

  // ── 5. Tarifas incompatibles con FEE (catálogo) ───────────────────────────
  describe('5. Tarifas incompatibles con FEE (catálogo)', () => {
    it('FEE codigoTarifaIVA 09 (0.5%): rechazado — no permitido en FEE (DOMESTIC_IVA_DOCS)', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '09', tarifa: '0.50' }]),
        ),
      ).toThrow();
    });

    it('FEE codigoTarifaIVA 05 (Transitorio 0%): rechazado — solo NC/ND', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '05', tarifa: '0.00' }]),
        ),
      ).toThrow();
    });

    it('FEE codigoTarifaIVA 06 (Transitorio 4%): rechazado — solo NC/ND', () => {
      expect(() =>
        LineCalculationService.calcularLineas(
          feeBase([{ codigo: '01', codigoTarifaIVA: '06', tarifa: '4.00' }]),
        ),
      ).toThrow();
    });
  });

  // ── 6. Omisión correcta de campos Condición 4 ────────────────────────────
  describe('6. Omisión de campos Condición 4 en FEE (tarifa 0%)', () => {
    it('FEE codigoTarifaIVA 01: baseImponible siempre undefined (Condición 4, pág. 37)', () => {
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
      );
      expect(result[0]?.baseImponible).toBeUndefined();
    });

    it('FEE codigoTarifaIVA 01: impuestoNeto siempre undefined (Condición 4, pág. 47)', () => {
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
      );
      expect(result[0]?.impuestoNeto).toBeUndefined();
    });

    it('FEE codigoTarifaIVA 01: impuestoAsumidoEmisorFabrica siempre undefined (Condición 4, pág. 46)', () => {
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
      );
      expect(result[0]?.impuestoAsumidoEmisorFabrica).toBeUndefined();
    });

    it('FEE codigoTarifaIVA 01: MontoTotalLinea = SubTotal (R-TOT-01, ImpuestoNeto Condición 4)', () => {
      const result = LineCalculationService.calcularLineas(
        feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
      );
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('50000.00000');
    });
  });

  // ── 7. Regresión FE ───────────────────────────────────────────────────────
  describe('7. Regresión — FE no afectada', () => {
    it('FE IVA 13%: BaseImponible presente, fórmula R-IVA-03 sin cambio', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '2.000',
            precioUnitario: '500.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('130.00000');
      expect(linea?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('1130.00000');
      expect(linea?.reglasAplicadas).toContain('R-IVA-03');
      expect(linea?.reglasAplicadas).not.toContain('R-IVA-FEE-01');
    });
  });

  // ── 8. Regresión REP ──────────────────────────────────────────────────────
  describe('8. Regresión — REP no afectado', () => {
    it('REP IVA 13%: fórmula R-IVA-06 sin cambio', () => {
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
      expect(linea?.baseImponible).toBeUndefined();
      expect(linea?.impuestoAsumidoEmisorFabrica).toBeUndefined();
      expect(linea?.reglasAplicadas).toContain('R-IVA-06');
      expect(linea?.reglasAplicadas).not.toContain('R-IVA-FEE-01');
    });
  });

  // ── 9. Regresión impuestos específicos ────────────────────────────────────
  describe('9. Regresión — Impuestos específicos Incremento 3.1 no afectados', () => {
    it('FE código 03 + IVA 13%: fórmulas R-ESP-03 y R-IVA-03 sin cambio', () => {
      const result = LineCalculationService.calcularLineas({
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
      });
      const linea = result[0];
      expect(linea?.impuestos.find((t) => t.codigo === '03')?.monto.toFixedString()).toBe(
        '1000.00000',
      );
      expect(linea?.baseImponible?.toFixedString()).toBe('1000.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '130.00000',
      );
      expect(linea?.reglasAplicadas).toContain('R-ESP-03');
      expect(linea?.reglasAplicadas).toContain('R-IVA-03');
    });
  });

  // ── 10. Validación del esquema Zod ────────────────────────────────────────
  describe('10. Validación del esquema Zod — requests FEE', () => {
    it('request FEE con IVA codigoTarifaIVA 01 (0%) es aceptado por el esquema Zod', () => {
      expect(() =>
        parseAndValidateDocumentContext(
          feeBase([{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }]),
        ),
      ).not.toThrow();
    });

    it('request FEE sin impuestos es aceptado por el esquema Zod', () => {
      expect(() => parseAndValidateDocumentContext(feeBase([]))).not.toThrow();
    });

    it('FEE con exoneracion: rechazado por validateDocumentConditions (Condición 4)', () => {
      expect(() =>
        parseAndValidateDocumentContext(
          feeBase([
            {
              codigo: '01',
              codigoTarifaIVA: '01',
              tarifa: '0.00',
              exoneracion: {
                tipoDocumentoEX1: '04',
                numeroDocumento: 'AL-00123456-25',
                nombreInstitucion: '01',
                fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                tarifaExonerada: '0.00',
              },
            },
          ]),
        ),
      ).toThrow();
    });
  });
});
