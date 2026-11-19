/**
 * Pruebas — R-EXO-01: Exoneración de IVA General (Código 01) estándar
 *
 * Fundamento normativo (Anexo 1 v4.4):
 * - Exoneracion: Condición 2 en FE, FEC, TE, NC, ND (pág. 44).
 * - Exoneracion: Condición 4 en FEE y REP (pág. 44) → bloqueado por validateDocumentConditions.
 * - MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100)) (pág. 46).
 * - Restricción: MontoExoneracion ≤ Monto del impuesto (pág. 46).
 * - ImpuestoNeto = Monto − MontoExoneracion (pág. 47).
 * - MontoTotalLinea = SubTotal + ImpuestoNeto (pág. 47).
 * - Bloqueado en regalías/bonificaciones (AMB-05, Escenario 4).
 * - Bloqueado en bienes usados código 08 (AMB-05, Escenario 3).
 * - Bloqueado en impuestos específicos (AMB-05, Escenario 5).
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

/** Payload FE base: Cantidad=10, PrecioUnitario=1000 → MontoTotal=10000, SubTotal=10000, BaseImponible=10000 */
function feBase(impuestos: unknown[]): object {
  return {
    tipoDocumento: 'FE',
    lineas: [{ numeroLinea: 1, cantidad: '10.000', precioUnitario: '1000.00000', impuestos }],
  };
}

describe('R-EXO-01 — Exoneración de IVA General (Código 01)', () => {
  // ── 1. Sin exoneración — comportamiento base sin cambio ───────────────────
  describe('1. Sin exoneración — regresión R-IVA-03', () => {
    it('FE IVA 13% sin exoneración: ImpuestoNeto = Monto, MontoTotalLinea = SubTotal + Monto', () => {
      // BaseImponible = 10000; Monto = 10000 × 0.13 = 1300
      // Sin exoneración: ImpuestoNeto = 1300; MontoTotalLinea = 10000 + 1300 = 11300
      const result = LineCalculationService.calcularLineas(
        feBase([{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
      expect(linea?.impuestos[0]?.montoExoneracion).toBeUndefined();
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1300.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('11300.00000');
      expect(linea?.reglasAplicadas).not.toContain('R-EXO-01');
    });
  });

  // ── 2. Exoneración parcial ────────────────────────────────────────────────
  describe('2. Exoneración parcial', () => {
    it('FE IVA 13%, TarifaExonerada 5%: MontoExoneracion = BaseImponible × 0.05', () => {
      // BaseImponible = 10000
      // Monto IVA = 10000 × 0.13 = 1300.00000
      // MontoExoneracion = 10000 × 0.05 = 500.00000
      // ImpuestoNeto = 1300 − 500 = 800.00000
      // MontoTotalLinea = 10000 + 800 = 10800.00000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('10000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('800.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('10800.00000');
      expect(linea?.reglasAplicadas).toContain('R-EXO-01');
    });

    it('FE IVA 4%, TarifaExonerada 2%: MontoExoneracion = BaseImponible × 0.02', () => {
      // BaseImponible = 10000; Monto = 400; MontoExoneracion = 200; ImpuestoNeto = 200
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '01',
            codigoTarifaIVA: '04',
            tarifa: '4.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '2.00' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('400.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('200.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('200.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('10200.00000');
    });

    it('FE IVA 13% con descuento comercial: BaseImponible = SubTotal reducido', () => {
      // MontoTotal = 10000; Descuento = 1000; SubTotal = 9000; BaseImponible = 9000
      // Monto = 9000 × 0.13 = 1170; MontoExoneracion = 9000 × 0.05 = 450
      // ImpuestoNeto = 1170 − 450 = 720; MontoTotalLinea = 9000 + 720 = 9720
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '07' }],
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
      const linea = result[0];
      expect(linea?.subTotal.toFixedString()).toBe('9000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('9000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1170.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('450.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('720.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('9720.00000');
    });
  });

  // ── 3. Exoneración total (TarifaExonerada = Tarifa) ───────────────────────
  describe('3. Exoneración total (TarifaExonerada = Tarifa)', () => {
    it('FE IVA 13%, TarifaExonerada 13%: MontoExoneracion = Monto, ImpuestoNeto = 0', () => {
      // MontoExoneracion = 10000 × 0.13 = 1300 = Monto → ImpuestoNeto = 0
      // MontoTotalLinea = 10000 + 0 = 10000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '13.00' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('1300.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('10000.00000');
    });
  });

  // ── 4. TarifaExonerada mayor que Tarifa → bloqueado ──────────────────────
  describe('4. TarifaExonerada mayor que Tarifa → MontoExoneracion > Monto → error', () => {
    it('FE IVA 13%, TarifaExonerada 20%: MontoExoneracion > Monto → DomainError', () => {
      // MontoExoneracion = 10000 × 0.20 = 2000 > Monto 1300 → error
      expect(() =>
        LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: { ...EXO_VALIDA, tarifaExonerada: '20.00' },
            },
          ]),
        ),
      ).toThrow(DomainError);
    });

    it('error de TarifaExonerada > Tarifa no devuelve resultados financieros parciales', () => {
      let result: unknown = null;
      try {
        result = LineCalculationService.calcularLineas(
          feBase([
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: { ...EXO_VALIDA, tarifaExonerada: '20.00' },
            },
          ]),
        );
      } catch {
        // esperado
      }
      expect(result).toBeNull();
    });
  });

  // ── 5. Redondeo ROUND_HALF_UP ─────────────────────────────────────────────
  describe('5. Redondeo ROUND_HALF_UP en MontoExoneracion', () => {
    it('MontoExoneracion con resultado no exacto: redondeo a 5 decimales', () => {
      // Cantidad=1, PrecioUnitario=333.33333 → SubTotal=333.33333; BaseImponible=333.33333
      // Monto = 333.33333 × 0.13 = 43.33333290 → 43.33333
      // MontoExoneracion = 333.33333 × 0.05 = 16.66666650 → 16.66667 (ROUND_HALF_UP)
      // ImpuestoNeto = 43.33333 − 16.66667 = 26.66666
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '333.33333',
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
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('43.33333');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('16.66667');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('26.66666');
    });
  });

  // ── 6. Múltiples impuestos con exoneración ────────────────────────────────
  describe('6. Múltiples impuestos — solo el que tiene exoneracion la aplica', () => {
    it('FE dos impuestos IVA: solo el primero tiene exoneracion', () => {
      // Imp[0]: codigoTarifaIVA 08 (13%), TarifaExonerada 5%
      //   Monto = 10000 × 0.13 = 1300; MontoExoneracion = 10000 × 0.05 = 500
      // Imp[1]: codigoTarifaIVA 04 (4%), sin exoneracion
      //   Monto = 10000 × 0.04 = 400; MontoExoneracion = undefined
      // ImpuestoNeto = (1300 − 500) + (400 − 0) = 800 + 400 = 1200
      // MontoTotalLinea = 10000 + 1200 = 11200
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
          },
          { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' },
        ]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(linea?.impuestos[1]?.monto.toFixedString()).toBe('400.00000');
      expect(linea?.impuestos[1]?.montoExoneracion).toBeUndefined();
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1200.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('11200.00000');
    });

    it('FE dos impuestos IVA: ambos con exoneracion', () => {
      // Imp[0]: 13%, TarifaExonerada 5% → Monto=1300, Exo=500, Neto=800
      // Imp[1]: 4%, TarifaExonerada 2% → Monto=400, Exo=200, Neto=200
      // ImpuestoNeto = 800 + 200 = 1000; MontoTotalLinea = 10000 + 1000 = 11000
      const result = LineCalculationService.calcularLineas(
        feBase([
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
          },
          {
            codigo: '01',
            codigoTarifaIVA: '04',
            tarifa: '4.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '2.00' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(linea?.impuestos[1]?.montoExoneracion?.toFixedString()).toBe('200.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('11000.00000');
    });
  });

  // ── 7. Impuesto específico + IVA con exoneración ──────────────────────────
  describe('7. Impuesto específico + IVA con exoneración (BaseImponible incluye específico)', () => {
    it('FE código 12 (cemento 5%) + IVA 13% con exoneración 5%: BaseImponible incluye cemento', () => {
      // SubTotal = 10000; Monto12 = 10000 × 0.05 = 500
      // BaseImponible = 10000 + 500 = 10500
      // Monto IVA = 10500 × 0.13 = 1365
      // MontoExoneracion = 10500 × 0.05 = 525
      // ImpuestoNeto = Monto12 + (Monto IVA − MontoExoneracion) = 500 + (1365 − 525) = 500 + 840 = 1340
      // MontoTotalLinea = 10000 + 1340 = 11340
      const result = LineCalculationService.calcularLineas(
        feBase([
          { codigo: '12', tarifa: '5.00' },
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
          },
        ]),
      );
      const linea = result[0];
      expect(linea?.baseImponible?.toFixedString()).toBe('10500.00000');
      expect(linea?.impuestos.find((t) => t.codigo === '12')?.monto.toFixedString()).toBe(
        '500.00000',
      );
      expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
        '1365.00000',
      );
      expect(
        linea?.impuestos.find((t) => t.codigo === '01')?.montoExoneracion?.toFixedString(),
      ).toBe('525.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('1340.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('11340.00000');
      expect(linea?.reglasAplicadas).toContain('R-EXO-01');
    });
  });

  // ── 8. Exoneraciones prohibidas (AMB-05) ──────────────────────────────────
  describe('8. Exoneraciones prohibidas — AMB-05', () => {
    it('FE regalía (codigoDescuento 01) + exoneracion: bloqueado por NormativeGuard (AMB-05)', () => {
      // Regalía al 100% + exoneracion → AMB-05 Escenario 4
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '1000.00000',
              descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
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
        }),
      ).toThrow(DomainError);
    });

    it('FEE con exoneracion: rechazado por validateDocumentConditions (Condición 4, pág. 44)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'FEE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '1000.00000',
              impuestos: [
                {
                  codigo: '01',
                  codigoTarifaIVA: '01',
                  tarifa: '0.00',
                  exoneracion: { ...EXO_VALIDA, tarifaExonerada: '0.00' },
                },
              ],
            },
          ],
        }),
      ).toThrow(DomainError);
    });

    it('REP con exoneracion: rechazado por validateDocumentConditions (Condición 4, pág. 44)', () => {
      expect(() =>
        parseAndValidateDocumentContext({
          tipoDocumento: 'REP',
          lineas: [
            {
              numeroLinea: 1,
              montoTotal: '1000.00000',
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
        }),
      ).toThrow(DomainError);
    });
  });

  // ── 9. Tipos de comprobante verificados ───────────────────────────────────
  describe('9. Exoneración en todos los comprobantes verificados', () => {
    const impConExo = [
      {
        codigo: '01',
        codigoTarifaIVA: '08',
        tarifa: '13.00',
        exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
      },
    ];

    it('FEC IVA 13% con exoneración 5%: MontoExoneracion = BaseImponible × 0.05', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FEC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: impConExo,
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    });

    it('TE IVA 13% con exoneración 5%: MontoExoneracion = BaseImponible × 0.05', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'TE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: impConExo,
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    });

    it('NC IVA 13% con exoneración 5%: MontoExoneracion = BaseImponible × 0.05', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'NC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: impConExo,
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    });

    it('ND IVA 13% con exoneración 5%: MontoExoneracion = BaseImponible × 0.05', () => {
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'ND',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '10.000',
            precioUnitario: '1000.00000',
            impuestos: impConExo,
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    });
  });

  // ── 10. Regresiones ───────────────────────────────────────────────────────
  describe('10. Regresiones — FEE y REP no afectados', () => {
    it('FEE codigoTarifaIVA 01 (0%): sin exoneración, sin cambio', () => {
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
      expect(result[0]?.impuestos[0]?.montoExoneracion).toBeUndefined();
      expect(result[0]?.impuestoNeto).toBeUndefined();
      expect(result[0]?.montoTotalLinea.toFixedString()).toBe('10000.00000');
    });

    it('REP IVA 13%: sin exoneración, sin cambio', () => {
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
      expect(result[0]?.impuestos[0]?.montoExoneracion).toBeUndefined();
      expect(result[0]?.impuestoNeto?.toFixedString()).toBe('130.00000');
    });

    it('FE IVA 13% sin exoneración: ImpuestoAsumidoEmisorFabrica = 0 (sin cambio)', () => {
      const result = LineCalculationService.calcularLineas(
        feBase([{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]),
      );
      expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    });
  });

  // ── 11. Casos canónicos del mandato (valores independientes) ──────────────
  describe('11. Casos canónicos con valores independientes', () => {
    it('SubTotal=100000, IVA=13%, TarifaExonerada=8%: valores esperados independientes', () => {
      // Cantidad=1, PrecioUnitario=100000 → MontoTotal=100000, SubTotal=100000, BaseImponible=100000
      // Monto IVA = 100000 × 0.13 = 13000.00000
      // MontoExoneracion = 100000 × 0.08 = 8000.00000
      // ImpuestoNeto = 13000 − 8000 = 5000.00000
      // MontoTotalLinea = 100000 + 5000 = 105000.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                tarifa: '13.00',
                exoneracion: { ...EXO_VALIDA, tarifaExonerada: '8.00' },
              },
            ],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.subTotal.toFixedString()).toBe('100000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('100000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('13000.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('8000.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('5000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('105000.00000');
    });

    it('Exoneración total: SubTotal=100000, IVA=13%, TarifaExonerada=13%: ImpuestoNeto=0', () => {
      // Monto IVA = 100000 × 0.13 = 13000.00000
      // MontoExoneracion = 100000 × 0.13 = 13000.00000 (= Monto)
      // ImpuestoNeto = 13000 − 13000 = 0.00000
      // MontoTotalLinea = 100000 + 0 = 100000.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                tarifa: '13.00',
                exoneracion: { ...EXO_VALIDA, tarifaExonerada: '13.00' },
              },
            ],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('13000.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('13000.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('0.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('100000.00000');
    });

    it('Con descuento: SubTotal=90000, IVA=13%, TarifaExonerada=8%: BaseImponible reducida', () => {
      // MontoTotal = 1 × 100000 = 100000; Descuento = 10000; SubTotal = 90000
      // BaseImponible = 90000
      // Monto IVA = 90000 × 0.13 = 11700.00000
      // MontoExoneracion = 90000 × 0.08 = 7200.00000
      // ImpuestoNeto = 11700 − 7200 = 4500.00000
      // MontoTotalLinea = 90000 + 4500 = 94500.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            descuentos: [{ montoDescuento: '10000.00000', codigoDescuento: '07' }],
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                tarifa: '13.00',
                exoneracion: { ...EXO_VALIDA, tarifaExonerada: '8.00' },
              },
            ],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.subTotal.toFixedString()).toBe('90000.00000');
      expect(linea?.baseImponible?.toFixedString()).toBe('90000.00000');
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('11700.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('7200.00000');
      expect(linea?.impuestoNeto?.toFixedString()).toBe('4500.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('94500.00000');
    });

    it('Múltiples impuestos: IVA 13% con exo 8% + IVA 4% sin exo: ImpuestoNeto correcto', () => {
      // BaseImponible = 100000
      // Imp[0]: Monto = 100000 × 0.13 = 13000; MontoExoneracion = 100000 × 0.08 = 8000; Neto = 5000
      // Imp[1]: Monto = 100000 × 0.04 = 4000; sin exoneracion; Neto = 4000
      // ImpuestoNeto = 5000 + 4000 = 9000.00000
      // MontoTotalLinea = 100000 + 9000 = 109000.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                tarifa: '13.00',
                exoneracion: { ...EXO_VALIDA, tarifaExonerada: '8.00' },
              },
              { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' },
            ],
          },
        ],
      });
      const linea = result[0];
      expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('13000.00000');
      expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('8000.00000');
      expect(linea?.impuestos[1]?.monto.toFixedString()).toBe('4000.00000');
      expect(linea?.impuestos[1]?.montoExoneracion).toBeUndefined();
      expect(linea?.impuestoNeto?.toFixedString()).toBe('9000.00000');
      expect(linea?.montoTotalLinea.toFixedString()).toBe('109000.00000');
    });
  });

  // ── 12. Validación del esquema Zod ────────────────────────────────────────
  describe('12. Validación del esquema Zod', () => {
    it('request FE con exoneracion válida es aceptado por el esquema Zod', () => {
      expect(() =>
        parseAndValidateDocumentContext(
          feBase([
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
            },
          ]),
        ),
      ).not.toThrow();
    });
  });
});
