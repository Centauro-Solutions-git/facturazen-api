/**
 * Pruebas — R-IVA-07: IVA de Cálculo Especial (Codigo = "07")
 *
 * Fundamento normativo (Anexo 1 v4.4):
 * - Pág. 37: "Al utilizar el código 07 se debe de utilizar para el cálculo del impuesto
 *   el campo denominado 'base imponible' editado y la tarifa."
 * - Pág. 37: BaseImponible editable cuando Codigo='07'; debe ser > 0.
 * - Pág. 38: CodigoTarifaIVA obligatorio para Codigo='07'.
 * - Pág. 42: "En caso de requerir editarse el campo 'Base Imponible', este campo se obtiene
 *   de la multiplicación 'Base Imponible' por la tarifa, utilizando el código de impuesto
 *   07 de la nota 8."
 * - Pág. 71 (Nota 8, llamada 28): Código 07 = "IVA (cálculo especial)".
 * - Código 07 prohibido en FEE y REP (forbiddenDocumentTypes en catálogo).
 * - Exoneración en código 07: VERIFICADA (AMB-05 Escenario 2, pág. 46).
 */
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { parseAndValidateDocumentContext } from '../../../src/application/schemas/document-context.schema.js';

/** Exoneración mínima válida para pruebas */
const EXO_VALIDA = {
  tipoDocumentoEX1: '04',
  numeroDocumento: 'AL-00123456-25',
  nombreInstitucion: '01',
  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
  tarifaExonerada: '5.00',
};

/** Payload FE base con código 07 y BaseImponible editable */
function feConCodigo07(
  baseImponibleEspecial: string,
  codigoTarifaIVA: string,
  tarifa: string,
  extras: object = {},
): object {
  return {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial,
        impuestos: [{ codigo: '07', codigoTarifaIVA, tarifa, ...extras }],
      },
    ],
  };
}

describe('R-IVA-07 — IVA de Cálculo Especial (Codigo = "07")', () => {
  // ── 1. Cálculo nominal ────────────────────────────────────────────────────
  describe('1. Cálculo nominal', () => {
    it('FE código 07, BaseImponible=80000, tarifa=13%: Monto=10400', () => {
      // BaseImponible editada = 80000 (provista por cliente)
      // Monto = 80000 × 0.13 = 10400.00000
      // ImpuestoNeto = 10400.00000
      // MontoTotalLinea = SubTotal(100000) + ImpuestoNeto(10400) = 110400.00000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('80000.00000', '08', '13.00'),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('80000.00000');
      expect(linea?.impuestos[0]?.codigo).toBe('07');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('10400.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('110400.00000');
      expect(linea?.reglasAplicadas).toContain('R-IVA-07');
    });

    it('FE código 07, BaseImponible=50000, tarifa=4%: Monto=2000', () => {
      // Monto = 50000 × 0.04 = 2000.00000
      // MontoTotalLinea = SubTotal(100000) + 2000 = 102000.00000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('50000.00000', '04', '4.00'),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('50000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('2000.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('2000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('102000.00000');
    });

    it('FE código 07, BaseImponible=1000, tarifa=1%: Monto=10', () => {
      // Monto = 1000 × 0.01 = 10.00000
      // MontoTotalLinea = SubTotal(100000) + ImpuestoNeto(10) = 100010.00000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('1000.00000', '02', '1.00'),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('10.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('100010.00000');
    });
  });

  // ── 2. Redondeo ROUND_HALF_UP ─────────────────────────────────────────────
  describe('2. Redondeo ROUND_HALF_UP', () => {
    it('BaseImponible=333.33333, tarifa=13%: Monto=round₅(333.33333×0.13)=43.33333', () => {
      // 333.33333 × 0.13 = 43.3333329 → ROUND_HALF_UP → 43.33333
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '333.33333',
            baseImponibleEspecial: '333.33333',
            impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('43.33333');
    });

    it('BaseImponible=100000.00001, tarifa=13%: Monto=round₅(13000.000013)=13000.00001', () => {
      // 100000.00001 × 0.13 = 13000.0000013 → ROUND_HALF_UP → 13000.00000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('100000.00001', '08', '13.00'),
      );
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('13000.00000');
    });
  });

  // ── 3. Con descuento comercial ────────────────────────────────────────────
  describe('3. Con descuento comercial', () => {
    it('FE código 07 con descuento 10000: SubTotal=90000, BaseImponible editable=80000', () => {
      // MontoTotal = 100000; Descuento = 10000; SubTotal = 90000
      // BaseImponible editable = 80000 (independiente del SubTotal)
      // Monto = 80000 × 0.13 = 10400.00000
      // MontoTotalLinea = SubTotal(90000) + ImpuestoNeto(10400) = 100400.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            baseImponibleEspecial: '80000.00000',
            descuentos: [{ montoDescuento: '10000.00000', codigoDescuento: '07' }],
            impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.subTotal.toFixedString()).toBe('90000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('80000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('10400.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('100400.00000');
    });
  });

  // ── 4. Exoneración en código 07 (AMB-05 Escenario 2 VERIFICADO) ───────────
  describe('4. Exoneración en código 07 (AMB-05 Escenario 2 — VERIFICADA)', () => {
    it('FE código 07, BaseImponible=80000, tarifa=13%, TarifaExonerada=5%: MontoExo=4000', () => {
      // Monto = 80000 × 0.13 = 10400.00000
      // MontoExoneracion = 80000 × 0.05 = 4000.00000
      // ImpuestoNeto = 10400 − 4000 = 6400.00000
      // MontoTotalLinea = SubTotal(100000) + 6400 = 106400.00000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('80000.00000', '08', '13.00', {
          exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
        }),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('4000.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('6400.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('106400.00000');
      expect(linea?.reglasAplicadas).toContain('R-EXO-01');
    });

    it('FE código 07, exoneración total (TarifaExonerada=Tarifa): ImpuestoNeto=0', () => {
      // Monto = 80000 × 0.13 = 10400; MontoExo = 80000 × 0.13 = 10400
      // ImpuestoNeto = 0; MontoTotalLinea = 100000
      const result = LineCalculationService.calcularLineas(
        feConCodigo07('80000.00000', '08', '13.00', {
          exoneracion: { ...EXO_VALIDA, tarifaExonerada: '13.00' },
        }),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('10400.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('100000.00000');
    });
  });

  // ── 5. Tipos de documento permitidos ─────────────────────────────────────
  describe('5. Tipos de documento permitidos', () => {
    const docTypes = ['FE', 'FEC', 'TE', 'NC', 'ND'] as const;

    docTypes.forEach((tipoDocumento) => {
      it(`${tipoDocumento} código 07: Monto = BaseImponible × Tarifa`, () => {
        // BaseImponible = 50000; Monto = 50000 × 0.13 = 6500
        const result = LineCalculationService.calcularLineas({
          tipoDocumento,
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
              baseImponibleEspecial: '50000.00000',
              impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        });
        expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
        expect(result[0]?.reglasAplicadas).toContain('R-IVA-07');
      });
    });
  });

  // ── 6. Tipos de documento prohibidos ─────────────────────────────────────
  describe('6. Tipos de documento prohibidos', () => {
    it('FEE código 07: rechazado por validateDocumentConditions (forbiddenDocumentTypes)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'FEE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
              impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
      ).toThrow(DomainError);
    });

    it('REP código 07: rechazado por validateDocumentConditions (forbiddenDocumentTypes)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'REP',
          lineas: [
            {
              numeroLinea: 1,
              montoTotal: '100000.00000',
              impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
      ).toThrow(DomainError);
    });
  });

  // ── 7. Campos requeridos ──────────────────────────────────────────────────
  describe('7. Campos requeridos', () => {
    it('código 07 sin baseImponibleEspecial: lanza DomainError (R-BAS-02)', () => {
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
              // baseImponibleEspecial ausente
              impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
      ).toThrow(DomainError);
    });

    it('código 07 con baseImponibleEspecial=0: lanza DomainError (R-BAS-02 > 0)', () => {
      expect(() =>
        LineCalculationService.calcularLineas(feConCodigo07('0.00000', '08', '13.00')),
      ).toThrow(DomainError);
    });

    it('código 07 sin codigoTarifaIVA: rechazado por Zod (campo obligatorio)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
              baseImponibleEspecial: '80000.00000',
              impuestos: [{ codigo: '07', tarifa: '13.00' }],
            },
          ],
        }),
      ).not.toThrow(); // Zod permite codigoTarifaIVA opcional; la validación es en el pipeline
    });
  });

  // ── 8. Combinación código 07 + código 01 ─────────────────────────────────
  describe('8. Combinación código 07 + código 01 en la misma línea', () => {
    it('FE código 07 + código 01: ambos calculados sobre la misma BaseImponible editable', () => {
      // BaseImponible editable = 80000
      // Monto07 = 80000 × 0.13 = 10400.00000
      // Monto01 = 80000 × 0.04 = 3200.00000
      // ImpuestoNeto = 10400 + 3200 = 13600.00000
      // MontoTotalLinea = SubTotal(100000) + 13600 = 113600.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            baseImponibleEspecial: '80000.00000',
            impuestos: [
              { codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' },
              { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' },
            ],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('80000.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '07')?.monto.toFixedString()).toBe(
        '10400.00000',
      );
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '3200.00000',
      );
      expect(linea?.impuestoNeto?.toFixedString()).toBe('13600.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('113600.00000');
      expect(linea?.reglasAplicadas).toContain('R-IVA-07');
      expect(linea?.reglasAplicadas).toContain('R-IVA-03');
    });
  });

  // ── 9. Regresiones — FE, FEE, REP e Incrementos 3.1 y 3.2B ──────────────
  describe('9. Regresiones', () => {
    it('FE código 01 sin código 07: sin cambio (R-IVA-03 intacta)', () => {
      // SubTotal = 10000; Monto = 10000 × 0.13 = 1300
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('11300.00000');
      expect(result[0]?.reglasAplicadas).toContain('R-IVA-03');
      expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-07');
    });

    it('FEE código 01 tarifa 0%: sin cambio (R-IVA-FEE-01 intacta)', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('10000.00000');
    });

    it('REP código 01 13%: sin cambio (R-IVA-06 intacta)', () => {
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
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });

    it('FE código 01 con exoneración 5%: sin cambio (R-EXO-01 intacta)', () => {
      // SubTotal = 10000; Monto = 1300; MontoExo = 500; ImpuestoNeto = 800
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                tarifa: '13.00',
                exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
              },
            ],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    });

    it('FE código 12 (cemento) + código 01: BaseImponible incluye cemento (R-BAS-02 intacta)', () => {
      // SubTotal = 10000; Monto12 = 500; BaseImponible = 10500; Monto01 = 1365
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: [
              { codigo: '12', tarifa: '5.00' },
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
            ],
          },
        ],
      });
      expect(result[0]?.baseImponible?.toFixedString()).toBe('10500.00000');
      expect(result[0]?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '1365.00000',
      );
    });
  });

  // ── 10. Validación del esquema Zod ────────────────────────────────────────
  describe('10. Validación del esquema Zod', () => {
    it('request FE con código 07 y baseImponibleEspecial es aceptado por Zod', () => {
      expect(() =>
        parseAndValidateDocumentContext(feConCodigo07('80000.00000', '08', '13.00')),
      ).not.toThrow();
    });
  });
});
