/**
 * Pruebas de integración — Cierre Incremento 3.2C
 *
 * Cubre los dos aspectos de integración del IVA código 07:
 *
 * 1. Aislamiento de bases imponibles (combinación 07+01):
 *    - Ambos impuestos usan la misma BaseImponible editable (único campo XML).
 *    - SubTotal y BaseImponibleEspecial son independientes entre sí.
 *    - Preservación del cálculo normal de código 01 sin código 07.
 *
 * 2. IVACobradoFabrica='01' — implementado (R-ASU-01):
 *    - El pipeline calcula Monto sobre BaseImponible editable (R-BAS-02 + R-IVA-03).
 *    - esAsumidoPorEmisor=true traslada el IVA a ImpuestoAsumidoEmisorFabrica (pág. 46).
 *    - IVACobradoFabrica='02' sigue implementado (R-IVA-04, Monto=0).
 *
 * Fundamento normativo: Anexo 1 v4.4, págs. 37, 42, 46 y 82 (Nota 21).
 *
 * Todos los valores esperados se calculan manualmente, sin reutilizar el código bajo prueba.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { DomainError } from '../../../src/domain/errors/domain.error.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const EXO_VALIDA = {
  tipoDocumentoEX1: '04',
  numeroDocumento: 'AL-00123456-25',
  nombreInstitucion: '01',
  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
  tarifaExonerada: '5.00',
};

// ── 1. Aislamiento de bases imponibles ───────────────────────────────────────

describe('1. Aislamiento de bases imponibles — código 07 solo', () => {
  it('FE código 07: BaseImponible editable independiente del SubTotal', () => {
    // MontoTotal = 1 × 200000 = 200000
    // SubTotal = 200000 (sin descuentos)
    // BaseImponibleEspecial = 80000 (distinta del SubTotal)
    // Monto07 = 80000 × 0.13 = 10400.00000
    // ImpuestoNeto = 10400.00000
    // MontoTotalLinea = SubTotal(200000) + ImpuestoNeto(10400) = 210400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '200000.00000',
          baseImponibleEspecial: '80000.00000',
          impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    const linea = result[0];
    // SubTotal ≠ BaseImponible: son independientes
    expect(linea?.subTotal.toFixedString()).toBe('200000.00000');
    expect(linea?.baseImponible?.toFixedString()).toBe('80000.00000');
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
    expect(linea?.impuestoNeto?.toFixedString()).toBe('10400.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('210400.00000');
  });

  it('FE código 07 con descuento: SubTotal reducido, BaseImponible editable sin cambio', () => {
    // MontoTotal = 1 × 150000 = 150000
    // Descuento = 50000; SubTotal = 100000
    // BaseImponibleEspecial = 60000 (independiente del SubTotal)
    // Monto07 = 60000 × 0.04 = 2400.00000
    // MontoTotalLinea = SubTotal(100000) + ImpuestoNeto(2400) = 102400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '150000.00000',
          baseImponibleEspecial: '60000.00000',
          descuentos: [{ montoDescuento: '50000.00000', codigoDescuento: '07' }],
          impuestos: [{ codigo: '07', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.subTotal.toFixedString()).toBe('100000.00000');
    expect(linea?.baseImponible?.toFixedString()).toBe('60000.00000');
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('2400.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('102400.00000');
  });
});

describe('2. Combinación 07+01 — base compartida (único campo BaseImponible en XML)', () => {
  it('FE código 07 + código 01: ambos usan la misma BaseImponible editable', () => {
    // El Anexo 1 v4.4 define un único campo BaseImponible por línea (pág. 37).
    // Cuando está en modo editable (por código 07), ese valor aplica a todos los IVA.
    //
    // MontoTotal = 1 × 300000 = 300000
    // SubTotal = 300000 (sin descuentos)
    // BaseImponibleEspecial = 120000 (distinta del SubTotal)
    //
    // Monto07 = 120000 × 0.13 = 15600.00000  (R-IVA-07)
    // Monto01 = 120000 × 0.04 = 4800.00000   (R-IVA-03, misma base)
    //
    // ImpuestoNeto = 15600 + 4800 = 20400.00000
    // MontoTotalLinea = SubTotal(300000) + ImpuestoNeto(20400) = 320400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '300000.00000',
          baseImponibleEspecial: '120000.00000',
          impuestos: [
            { codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' },
            { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' },
          ],
        },
      ],
    });
    const linea = result[0];
    // SubTotal ≠ BaseImponible: independientes
    expect(linea?.subTotal.toFixedString()).toBe('300000.00000');
    expect(linea?.baseImponible?.toFixedString()).toBe('120000.00000');
    // Ambos impuestos calculados sobre la misma BaseImponible editable
    expect(linea?.impuestos.find((t) => t.codigo === '07')?.monto.toFixedString()).toBe(
      '15600.00000',
    );
    expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
      '4800.00000',
    );
    expect(linea?.impuestoNeto?.toFixedString()).toBe('20400.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('320400.00000');
    expect(linea?.reglasAplicadas).toContain('R-IVA-07');
    expect(linea?.reglasAplicadas).toContain('R-IVA-03');
  });

  it('FE código 07 + código 01 con exoneración en 07: exoneración usa BaseImponible editable', () => {
    // BaseImponibleEspecial = 120000
    // Monto07 = 120000 × 0.13 = 15600.00000
    // MontoExo07 = 120000 × 0.05 = 6000.00000
    // Monto01 = 120000 × 0.04 = 4800.00000 (sin exoneración)
    // ImpuestoNeto = (15600 − 6000) + 4800 = 14400.00000
    // MontoTotalLinea = SubTotal(300000) + 14400 = 314400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '300000.00000',
          baseImponibleEspecial: '120000.00000',
          impuestos: [
            {
              codigo: '07',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: { ...EXO_VALIDA, tarifaExonerada: '5.00' },
            },
            { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' },
          ],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.impuestos.find((t) => t.codigo === '07')?.montoExoneracion?.toFixedString()).toBe(
      '6000.00000',
    );
    expect(linea?.impuestos.find((t) => t.codigo === '01')?.montoExoneracion).toBeUndefined();
    expect(linea?.impuestoNeto?.toFixedString()).toBe('14400.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('314400.00000');
  });
});

describe('3. Preservación del cálculo normal de código 01 sin código 07', () => {
  it('FE código 01 solo: BaseImponible = SubTotal (R-BAS-01, sin cambio)', () => {
    // MontoTotal = 1 × 500000 = 500000; SubTotal = 500000
    // BaseImponible = SubTotal = 500000 (R-BAS-01)
    // Monto01 = 500000 × 0.13 = 65000.00000
    // MontoTotalLinea = 500000 + 65000 = 565000.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '500000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.baseImponible?.toFixedString()).toBe('500000.00000');
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('65000.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('565000.00000');
    expect(linea?.reglasAplicadas).toContain('R-IVA-03');
    expect(linea?.reglasAplicadas).not.toContain('R-IVA-07');
  });

  it('FE código 01 con exoneración: sin cambio (R-EXO-01 intacta)', () => {
    // SubTotal = 10000; Monto01 = 1300; MontoExo = 500; ImpuestoNeto = 800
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
    const linea = result[0];
    expect(linea?.baseImponible?.toFixedString()).toBe('10000.00000');
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
    expect(linea?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
    expect(linea?.impuestoNeto?.toFixedString()).toBe('800.00000');
  });
});

// ── 4. IVACobradoFabrica='01' — implementado (R-ASU-01) ──────────────────────

describe("4. IVACobradoFabrica='01' — implementado: IVA va a ImpuestoAsumidoEmisorFabrica", () => {
  it("FE con ivaCobradoFabrica='01': ImpuestoAsumidoEmisorFabrica=10400, ImpuestoNeto=0", () => {
    // BaseImponible = 80000; Monto = 80000 × 0.13 = 10400; esAsumidoPorEmisor = true
    // ImpuestoAsumidoEmisorFabrica = 10400; ImpuestoNeto = 0; MontoTotalLinea = 100000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          baseImponibleEspecial: '80000.00000',
          ivaCobradoFabrica: '01',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('10400.00000');
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it("TE con ivaCobradoFabrica='01': ImpuestoAsumidoEmisorFabrica=1600, ImpuestoNeto=0", () => {
    // BaseImponible = 40000; Monto = 40000 × 0.04 = 1600; ImpuestoAsumidoEmisorFabrica = 1600
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'TE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '50000.00000',
          baseImponibleEspecial: '40000.00000',
          ivaCobradoFabrica: '01',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('1600.00000');
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it("ivaCobradoFabrica='01' devuelve resultados financieros correctos", () => {
    const resultado = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          baseImponibleEspecial: '80000.00000',
          ivaCobradoFabrica: '01',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(resultado).toHaveLength(1);
    expect(resultado[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('10400.00000');
  });

  it("ivaCobradoFabrica='02' (R-IVA-04): permitido — CodigoTarifaIVA=10, Monto=0", () => {
    // IVACobradoFabrica='02' exige CodigoTarifaIVA='10' (R-IVA-04, pág. 37 y 42).
    // Monto = 0.00000; ImpuestoNeto = 0.00000; MontoTotalLinea = SubTotal = 100000.
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          ivaCobradoFabrica: '02',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
    expect(linea?.impuestoNeto?.toFixedString()).toBe('0.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it('FEE con ivaCobradoFabrica (Condición 4): rechazado por validateDocumentConditions', () => {
    // ivaCobradoFabrica es Condición 4 en FEE (pág. 36, Nota 21).
    // El rechazo ocurre antes de NormativeGuard.
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            ivaCobradoFabrica: '01',
          },
        ],
      }),
    ).toThrow(DomainError);
  });
});

// ── 5. Regresión — FEE y REP ─────────────────────────────────────────────────

describe('5. Regresión — FEE y REP sin cambio', () => {
  it('FEE código 01 tarifa 0%: Monto=0, MontoTotalLinea=SubTotal (R-IVA-FEE-01)', () => {
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FEE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '5.000',
          precioUnitario: '20000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.subTotal.toFixedString()).toBe('100000.00000');
    expect(linea?.baseImponible).toBeUndefined();
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
    expect(linea?.impuestoNeto).toBeUndefined();
    expect(linea?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it('REP código 01 13%: Monto=SubTotal×0.13, MontoTotalLinea=SubTotal+ImpuestoNeto (R-IVA-06)', () => {
    // SubTotal = 50000; Monto = 50000 × 0.13 = 6500.00000
    // MontoTotalLinea = 50000 + 6500 = 56500.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',
      lineas: [
        {
          numeroLinea: 1,
          montoTotal: '50000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.subTotal.toFixedString()).toBe('50000.00000');
    expect(linea?.baseImponible).toBeUndefined();
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
    expect(linea?.impuestoNeto?.toFixedString()).toBe('6500.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('56500.00000');
  });

  it('FEE código 07: rechazado por validateDocumentConditions (forbiddenDocumentTypes)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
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
      LineCalculationService.calcularLineas({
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
