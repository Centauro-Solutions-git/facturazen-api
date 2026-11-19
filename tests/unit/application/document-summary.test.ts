/**
 * Pruebas de integración — Incremento 5A: Totales Documentales Básicos
 *
 * Valores esperados calculados de forma independiente del algoritmo.
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function calcularLineas(
  tipoDocumento: string,
  lineas: unknown[],
): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

function resumen(
  tipoDocumento: string,
  lineas: unknown[],
): ReturnType<typeof DocumentSummaryService.calcularResumen> {
  const calculadas = calcularLineas(tipoDocumento, lineas);
  return DocumentSummaryService.calcularResumen(tipoDocumento, calculadas);
}

// ---------------------------------------------------------------------------
// Suite 1 — FE, una línea, sin descuento, IVA 13% (Caso A del enunciado)
// Valores esperados (independientes):
//   montoTotal = 1 × 100000 = 100000.00000
//   subTotal   = 100000.00000  (sin descuentos)
//   IVA        = 100000 × 0.13 = 13000.00000
//   montoTotalLinea = 113000.00000
//   TotalVenta      = Σ MontoTotal = 100000.00000  (venta bruta, sin impuestos)
//   TotalDescuentos = undefined (0 descuentos)
//   TotalVentaNeta  = TotalVenta − TotalDescuentos = 100000.00000
//   TotalImpuesto   = 13000.00000
//   TotalComprobante = TotalVentaNeta + TotalImpuesto = 113000.00000
// ---------------------------------------------------------------------------
describe('Suite 1 — FE, una línea, sin descuento, IVA 13%', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('TotalVenta = 100000.00000 (Σ MontoTotal, venta bruta sin impuestos)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalDescuentos = undefined (sin descuentos)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDescuentos).toBeUndefined();
  });

  it('TotalVentaNeta = 100000.00000 (= TotalVenta sin descuentos)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 13000.00000', () => {
    const r = resumen('FE', lineas);
    expect(r.totalImpuesto?.toFixedString()).toBe('13000.00000');
  });

  it('TotalComprobante = 113000.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalComprobante.toFixedString()).toBe('113000.00000');
  });

  it('TotalDesgloseImpuesto tiene una entrada código 01', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDesgloseImpuesto).toHaveLength(1);
    expect(r.totalDesgloseImpuesto[0]?.codigo).toBe('01');
    expect(r.totalDesgloseImpuesto[0]?.totalMontoImpuesto.toFixedString()).toBe('13000.00000');
  });

  it('TotalImpAsumEmisorFabrica = 0.00000 (FE sin asumidos)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalImpAsumEmisorFabrica?.toFixedString()).toBe('0.00000');
  });

  it('invariante: TotalVenta no incluye impuestos (TotalVenta < TotalComprobante)', () => {
    const r = resumen('FE', lineas);
    const venta = parseFloat(r.totalVenta.toFixedString());
    const comprobante = parseFloat(r.totalComprobante.toFixedString());
    expect(venta).toBeLessThan(comprobante);
  });
});

// ---------------------------------------------------------------------------
// Suite 2 — FE, dos líneas, con descuento (Caso B del enunciado)
// Valores esperados (independientes):
//   Línea 1: precioUnitario=100000, descuento=10000
//     montoTotal=100000, subTotal=90000, IVA=90000×0.13=11700, montoTotalLinea=101700
//   Línea 2: precioUnitario=200000, sin descuento
//     montoTotal=200000, subTotal=200000, IVA=200000×0.13=26000, montoTotalLinea=226000
//   TotalVenta      = Σ MontoTotal = 100000 + 200000 = 300000.00000
//   TotalDescuentos = 10000.00000
//   TotalVentaNeta  = TotalVenta − TotalDescuentos = 290000.00000 (= Σ SubTotal)
//   TotalImpuesto   = 11700 + 26000 = 37700.00000
//   TotalComprobante = 290000 + 37700 = 327700.00000
// ---------------------------------------------------------------------------
describe('Suite 2 — FE, dos líneas, con descuento', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      descuentos: [{ montoDescuento: '10000.00000', codigoDescuento: '04' }],
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '200000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('TotalVenta = 300000.00000 (Σ MontoTotal, venta bruta)', () => {
    expect(resumen('FE', lineas).totalVenta.toFixedString()).toBe('300000.00000');
  });

  it('TotalDescuentos = 10000.00000', () => {
    expect(resumen('FE', lineas).totalDescuentos?.toFixedString()).toBe('10000.00000');
  });

  it('TotalVentaNeta = 290000.00000 (TotalVenta − TotalDescuentos = Σ SubTotal)', () => {
    expect(resumen('FE', lineas).totalVentaNeta.toFixedString()).toBe('290000.00000');
  });

  it('TotalImpuesto = 37700.00000', () => {
    expect(resumen('FE', lineas).totalImpuesto?.toFixedString()).toBe('37700.00000');
  });

  it('TotalComprobante = 327700.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    expect(resumen('FE', lineas).totalComprobante.toFixedString()).toBe('327700.00000');
  });

  it('TotalDesgloseImpuesto agrupa ambas líneas en código 01', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDesgloseImpuesto).toHaveLength(1);
    expect(r.totalDesgloseImpuesto[0]?.totalMontoImpuesto.toFixedString()).toBe('37700.00000');
  });

  it('invariante: TotalVentaNeta = TotalVenta − TotalDescuentos', () => {
    const r = resumen('FE', lineas);
    const venta = parseFloat(r.totalVenta.toFixedString());
    const desc = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    expect(neta).toBeCloseTo(venta - desc, 5);
  });
});

// ---------------------------------------------------------------------------
// Suite 3 — REP, una línea (Caso D del enunciado)
// Semántica verificada en Anexo 1 v4.4:
//   montoTotal (entrada) = monto SIN impuestos (pág. 35: "sin incluir impuestos")
//   subTotal = montoTotal (editable en REP, pág. 36; base para IVA)
//   IVA = SubTotal × 13% = 56500 × 0.13 = 7345.00000 (R-IVA-06)
//   montoTotalLinea = SubTotal + ImpuestoNeto = 56500 + 7345 = 63845.00000
//   TotalVenta = Σ MontoTotalLinea = 63845.00000 (pág. 52–53: excepción REP)
//   TotalDescuentos = undefined (Condición 4 en REP)
//   TotalVentaNeta = TotalVenta = 63845.00000
//   TotalImpuesto = undefined (Condición 4 en REP)
//   TotalComprobante = TotalVenta = 63845.00000 (pág. 56)
// ---------------------------------------------------------------------------
describe('Suite 3 — REP, una línea', () => {
  const lineas = [
    {
      numeroLinea: 1,
      montoTotal: '56500.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('TotalVenta = 63845.00000 (Σ MontoTotalLinea en REP, incluye IVA)', () => {
    expect(resumen('REP', lineas).totalVenta.toFixedString()).toBe('63845.00000');
  });

  it('TotalDescuentos = undefined (Condición 4 en REP)', () => {
    expect(resumen('REP', lineas).totalDescuentos).toBeUndefined();
  });

  it('TotalVentaNeta = 63845.00000 (= TotalVenta en REP)', () => {
    expect(resumen('REP', lineas).totalVentaNeta.toFixedString()).toBe('63845.00000');
  });

  it('TotalImpuesto = undefined (Condición 4 en REP)', () => {
    expect(resumen('REP', lineas).totalImpuesto).toBeUndefined();
  });

  it('TotalComprobante = 63845.00000 (= TotalVenta en REP)', () => {
    expect(resumen('REP', lineas).totalComprobante.toFixedString()).toBe('63845.00000');
  });

  it('TotalImpAsumEmisorFabrica = undefined (Condición 4 en REP)', () => {
    expect(resumen('REP', lineas).totalImpAsumEmisorFabrica).toBeUndefined();
  });

  it('invariante REP: TotalVenta ≠ montoTotal de entrada (TotalVenta incluye IVA)', () => {
    // montoTotal de entrada = 56500 (sin IVA)
    // TotalVenta = 63845 (con IVA, = MontoTotalLinea)
    // Verifica que no se confunde montoTotal con MontoTotalLinea
    const r = resumen('REP', lineas);
    expect(r.totalVenta.toFixedString()).not.toBe('56500.00000');
    expect(r.totalVenta.toFixedString()).toBe('63845.00000');
  });

  it('invariante REP: TotalComprobante = TotalVenta (no TotalVentaNeta + TotalImpuesto)', () => {
    const r = resumen('REP', lineas);
    expect(r.totalComprobante.toFixedString()).toBe(r.totalVenta.toFixedString());
  });
});

// ---------------------------------------------------------------------------
// Suite 3B — REP, una línea sin IVA
// Semántica: montoTotal = monto sin impuestos; sin IVA, MontoTotalLinea = montoTotal
//   montoTotal = 56500, sin impuestos
//   montoTotalLinea = 56500 (SubTotal + 0)
//   TotalVenta = 56500 (= Σ MontoTotalLinea)
//   TotalComprobante = 56500
// ---------------------------------------------------------------------------
describe('Suite 3B — REP, una línea sin IVA', () => {
  const lineas = [{ numeroLinea: 1, montoTotal: '56500.00000' }];

  it('TotalVenta = 56500.00000 (sin IVA, MontoTotalLinea = montoTotal)', () => {
    expect(resumen('REP', lineas).totalVenta.toFixedString()).toBe('56500.00000');
  });

  it('TotalComprobante = 56500.00000', () => {
    expect(resumen('REP', lineas).totalComprobante.toFixedString()).toBe('56500.00000');
  });

  it('invariante REP sin IVA: TotalVenta = montoTotal de entrada', () => {
    // Sin IVA: MontoTotalLinea = SubTotal = montoTotal
    // TotalVenta = Σ MontoTotalLinea = montoTotal
    const r = resumen('REP', lineas);
    expect(r.totalVenta.toFixedString()).toBe('56500.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 4 — FEE, una línea, IVA 0%
// Valores esperados:
//   montoTotal=200000, IVA=0 (tarifa 0%), montoTotalLinea=200000
//   TotalVenta = Σ MontoTotal = 200000.00000
//   TotalDescuentos = undefined (0 descuentos)
//   TotalVentaNeta = 200000.00000
//   TotalImpuesto = 0.00000
//   TotalComprobante = 200000.00000
//   TotalImpAsumEmisorFabrica = undefined (Condición 4 en FEE)
// ---------------------------------------------------------------------------
describe('Suite 4 — FEE, una línea, IVA 0%', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '200000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    },
  ];

  it('TotalVenta = 200000.00000', () => {
    expect(resumen('FEE', lineas).totalVenta.toFixedString()).toBe('200000.00000');
  });

  it('TotalVentaNeta = 200000.00000', () => {
    expect(resumen('FEE', lineas).totalVentaNeta.toFixedString()).toBe('200000.00000');
  });

  it('TotalImpuesto = 0.00000 (IVA 0% en FEE)', () => {
    expect(resumen('FEE', lineas).totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalComprobante = 200000.00000', () => {
    expect(resumen('FEE', lineas).totalComprobante.toFixedString()).toBe('200000.00000');
  });

  it('TotalImpAsumEmisorFabrica = undefined (Condición 4 en FEE)', () => {
    expect(resumen('FEE', lineas).totalImpAsumEmisorFabrica).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Suite 5 — FE, línea con exoneración
// Valores esperados:
//   precioUnitario=100000, IVA 13%, exoneración 5%
//   montoTotal=100000, subTotal=100000
//   IVA=13000, MontoExoneracion=100000×0.05=5000
//   ImpuestoNeto = 13000 − 5000 = 8000
//   montoTotalLinea = 100000 + 8000 = 108000
//   TotalVenta = Σ MontoTotal = 100000.00000
//   TotalVentaNeta = 100000.00000
//   TotalImpuesto = 8000.00000
//   TotalComprobante = 100000 + 8000 = 108000.00000
//   TotalDesgloseImpuesto[01] = 8000 (monto − exoneración)
// ---------------------------------------------------------------------------
describe('Suite 5 — FE, línea con exoneración', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        {
          codigo: '01',
          codigoTarifaIVA: '08',
          tarifa: '13.00',
          exoneracion: {
            tipoDocumentoEX1: '01',
            numeroDocumento: 'EXO-001',
            nombreInstitucion: 'MI',
            fechaEmisionEX: '2025-01-01',
            tarifaExonerada: '5.00',
          },
        },
      ],
    },
  ];

  it('TotalImpuesto = 8000.00000', () => {
    expect(resumen('FE', lineas).totalImpuesto?.toFixedString()).toBe('8000.00000');
  });

  it('TotalVenta = 100000.00000 (Σ MontoTotal, sin impuestos)', () => {
    expect(resumen('FE', lineas).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalComprobante = 108000.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    expect(resumen('FE', lineas).totalComprobante.toFixedString()).toBe('108000.00000');
  });

  it('TotalDesgloseImpuesto[01] = 8000.00000 (monto neto)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDesgloseImpuesto[0]?.totalMontoImpuesto.toFixedString()).toBe('8000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 6 — FE, línea con regalía (Caso C del enunciado)
// Valores esperados:
//   precioUnitario=50000, descuento regalía 01 al 100%
//   montoTotal=50000, subTotal=0
//   IVA sobre montoTotal=50000×0.13=6500 (asumido por emisor)
//   ImpuestoAsumidoEmisorFabrica=6500, ImpuestoNeto=0
//   montoTotalLinea = 0 + 0 = 0.00000
//   TotalVenta = Σ MontoTotal = 50000.00000 (venta bruta antes de descuentos)
//   TotalDescuentos = 50000.00000
//   TotalVentaNeta = TotalVenta − TotalDescuentos = 0.00000 (= Σ SubTotal)
//   TotalImpuesto = 0.00000 (ImpuestoNeto=0, impuesto asumido no va a ImpuestoNeto)
//   TotalImpAsumEmisorFabrica = 6500.00000
//   TotalComprobante = TotalVentaNeta + TotalImpuesto = 0.00000
//   TotalDesgloseImpuesto[01] = 0 (asumido → monto=0 en desglose)
//   Invariante: NO se produce venta neta negativa
// ---------------------------------------------------------------------------
describe('Suite 6 — FE, línea con regalía (impuesto asumido)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      descuentos: [{ montoDescuento: '50000.00000', codigoDescuento: '01' }],
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('TotalVenta = 50000.00000 (Σ MontoTotal, venta bruta antes de descuentos)', () => {
    expect(resumen('FE', lineas).totalVenta.toFixedString()).toBe('50000.00000');
  });

  it('TotalDescuentos = 50000.00000', () => {
    expect(resumen('FE', lineas).totalDescuentos?.toFixedString()).toBe('50000.00000');
  });

  it('TotalVentaNeta = 0.00000 (TotalVenta − TotalDescuentos, no negativo)', () => {
    expect(resumen('FE', lineas).totalVentaNeta.toFixedString()).toBe('0.00000');
  });

  it('TotalImpAsumEmisorFabrica = 6500.00000', () => {
    expect(resumen('FE', lineas).totalImpAsumEmisorFabrica?.toFixedString()).toBe('6500.00000');
  });

  it('TotalImpuesto = 0.00000 (impuesto asumido no va a ImpuestoNeto)', () => {
    expect(resumen('FE', lineas).totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalDesgloseImpuesto[01] = 0.00000 (asumido → monto=0)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDesgloseImpuesto[0]?.totalMontoImpuesto.toFixedString()).toBe('0.00000');
  });

  it('TotalComprobante = 0.00000', () => {
    expect(resumen('FE', lineas).totalComprobante.toFixedString()).toBe('0.00000');
  });

  it('invariante: TotalVentaNeta no es negativa en regalía al 100%', () => {
    const r = resumen('FE', lineas);
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    expect(neta).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// Suite 7 — FE, múltiples códigos de impuesto (01 + 12 cemento)
// Valores esperados:
//   precioUnitario=100000, IVA 13% + cemento 5%
//   montoTotal=100000, subTotal=100000
//   cemento = 100000 × 0.05 = 5000
//   BaseImponible = 100000 + 5000 = 105000
//   IVA = 105000 × 0.13 = 13650
//   ImpuestoNeto = 5000 + 13650 = 18650
//   montoTotalLinea = 100000 + 18650 = 118650
//   TotalVenta = Σ MontoTotal = 100000.00000 (venta bruta, sin impuestos)
//   TotalVentaNeta = 100000.00000
//   TotalImpuesto = 18650.00000
//   TotalComprobante = 100000 + 18650 = 118650.00000
//   TotalDesgloseImpuesto: código 12 → 5000, código 01 → 13650
// ---------------------------------------------------------------------------
describe('Suite 7 — FE, impuestos específicos (cemento + IVA)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '12', tarifa: '5.00' },
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
      ],
    },
  ];

  it('TotalVenta = 100000.00000 (Σ MontoTotal, sin impuestos)', () => {
    expect(resumen('FE', lineas).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 18650.00000', () => {
    expect(resumen('FE', lineas).totalImpuesto?.toFixedString()).toBe('18650.00000');
  });

  it('TotalDesgloseImpuesto tiene dos entradas (12 y 01)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalDesgloseImpuesto).toHaveLength(2);
    const d12 = r.totalDesgloseImpuesto.find((d) => d.codigo === '12');
    const d01 = r.totalDesgloseImpuesto.find((d) => d.codigo === '01');
    expect(d12?.totalMontoImpuesto.toFixedString()).toBe('5000.00000');
    expect(d01?.totalMontoImpuesto.toFixedString()).toBe('13650.00000');
  });

  it('TotalComprobante = 118650.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    expect(resumen('FE', lineas).totalComprobante.toFixedString()).toBe('118650.00000');
  });

  it('invariante: TotalVenta no incluye impuestos (TotalVenta + TotalImpuesto = TotalComprobante)', () => {
    const r = resumen('FE', lineas);
    const venta = parseFloat(r.totalVentaNeta.toFixedString());
    const imp = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const comp = parseFloat(r.totalComprobante.toFixedString());
    expect(venta + imp).toBeCloseTo(comp, 5);
  });
});

// ---------------------------------------------------------------------------
// Suite 8 — Redondeo acumulado (3 líneas con fracciones)
// Valores esperados (independientes):
//   Cada línea: precioUnitario=333.33333, IVA 13%
//   montoTotal = 1 × 333.33333 = 333.33333
//   subTotal = 333.33333 (sin descuentos)
//   IVA = 333.33333 × 0.13 = 43.33333 (round5)
//   montoTotalLinea = 333.33333 + 43.33333 = 376.66666
//   TotalVenta = Σ MontoTotal = 3 × 333.33333 = 999.99999
//   TotalVentaNeta = Σ SubTotal = 999.99999
//   TotalImpuesto = 3 × 43.33333 = 129.99999
//   TotalComprobante = 999.99999 + 129.99999 = 1129.99998
// ---------------------------------------------------------------------------
describe('Suite 8 — Redondeo acumulado (3 líneas con fracciones)', () => {
  const lineas = [1, 2, 3].map((n) => ({
    numeroLinea: n,
    cantidad: '1.000',
    precioUnitario: '333.33333',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
  }));

  it('TotalVenta = 999.99999 (Σ MontoTotal de 3 líneas)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('999.99999');
  });

  it('TotalVentaNeta = 999.99999 (Σ SubTotal de 3 líneas)', () => {
    const r = resumen('FE', lineas);
    expect(r.totalVentaNeta.toFixedString()).toBe('999.99999');
  });

  it('TotalImpuesto = suma exacta de 3 × ImpuestoNeto', () => {
    const r = resumen('FE', lineas);
    expect(r.totalImpuesto?.toFixedString()).toBe('129.99999');
  });

  it('TotalComprobante = TotalVentaNeta + TotalImpuesto', () => {
    const r = resumen('FE', lineas);
    expect(r.totalComprobante.toFixedString()).toBe('1129.99998');
  });
});

// ---------------------------------------------------------------------------
// Suite 9 — FEC, TotalImpAsumEmisorFabrica = undefined (Condición 4)
// ---------------------------------------------------------------------------
describe('Suite 9 — FEC, TotalImpAsumEmisorFabrica Condición 4', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('TotalImpAsumEmisorFabrica = undefined en FEC', () => {
    expect(resumen('FEC', lineas).totalImpAsumEmisorFabrica).toBeUndefined();
  });

  it('TotalVenta = 50000.00000 (Σ MontoTotal)', () => {
    expect(resumen('FEC', lineas).totalVenta.toFixedString()).toBe('50000.00000');
  });

  it('TotalComprobante = 56500.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    expect(resumen('FEC', lineas).totalComprobante.toFixedString()).toBe('56500.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 10 — Documento vacío (array de líneas vacío)
// ---------------------------------------------------------------------------
describe('Suite 10 — Documento vacío', () => {
  it('lanza DomainError cuando lineasCalculadas está vacío', () => {
    const calculadas: readonly never[] = [];
    expect(() => DocumentSummaryService.calcularResumen('FE', calculadas)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 11 — Datos inválidos (tipoDocumento inválido)
// ---------------------------------------------------------------------------
describe('Suite 11 — Datos inválidos', () => {
  it('lanza ZodError cuando tipoDocumento es inválido', () => {
    const calculadas = calcularLineas('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    expect(() => DocumentSummaryService.calcularResumen('INVALIDO', calculadas)).toThrow();
  });

  it('lanza DomainError cuando tipoDocumento de línea no coincide con el del resumen', () => {
    const lineasFE = calcularLineas('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    // Intentamos calcular resumen TE con líneas FE
    expect(() => DocumentSummaryService.calcularResumen('TE', lineasFE)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 12 — Fallo de línea intermedia: sin resultados parciales
// ---------------------------------------------------------------------------
describe('Suite 12 — Fallo de línea intermedia: atomicidad', () => {
  it('lanza error sin devolver resultados parciales cuando una línea es inválida', () => {
    // La línea 2 tiene un escenario bloqueado (código 04 = AMB-01)
    expect(() =>
      resumen('FE', [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '1000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
          numeroLinea: 2,
          cantidad: '1.000',
          precioUnitario: '500.00000',
          impuestos: [
            {
              codigo: '04',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '1000.00',
                porcentaje: 40,
                proporcion: '400.00000',
                impuestoUnidad: '1.50000',
              },
            },
          ],
        },
      ]),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 13 — Regresión: LineCalculationService sigue funcionando
// ---------------------------------------------------------------------------
describe('Suite 13 — Regresión Fase 1', () => {
  it('LineCalculationService.calcularLineas sigue produciendo resultados correctos', () => {
    const resultados = calcularLineas('FE', [
      {
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '500000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    expect(resultados[0]?.montoTotal.toFixedString()).toBe('1000000.00000');
    expect(resultados[0]?.impuestoNeto?.toFixedString()).toBe('130000.00000');
    expect(resultados[0]?.montoTotalLinea.toFixedString()).toBe('1130000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 14 — NC, múltiples líneas, diferentes tarifas IVA
// Valores esperados:
//   Línea 1: precioUnitario=10000, IVA 13% → montoTotal=10000, IVA=1300
//   Línea 2: precioUnitario=20000, IVA 4%  → montoTotal=20000, IVA=800
//   TotalVenta = Σ MontoTotal = 30000.00000
//   TotalVentaNeta = 30000.00000
//   TotalImpuesto = 1300 + 800 = 2100.00000
//   TotalComprobante = 30000 + 2100 = 32100.00000
//   TotalDesgloseImpuesto: código 01/08 → 1300, código 01/04 → 800
// ---------------------------------------------------------------------------
describe('Suite 14 — NC, diferentes tarifas IVA en desglose', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '10000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '20000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
    },
  ];

  it('TotalVenta = 30000.00000 (Σ MontoTotal)', () => {
    expect(resumen('NC', lineas).totalVenta.toFixedString()).toBe('30000.00000');
  });

  it('TotalImpuesto = 2100.00000', () => {
    expect(resumen('NC', lineas).totalImpuesto?.toFixedString()).toBe('2100.00000');
  });

  it('TotalComprobante = 32100.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    expect(resumen('NC', lineas).totalComprobante.toFixedString()).toBe('32100.00000');
  });

  it('TotalDesgloseImpuesto tiene dos entradas (01/08 y 01/04)', () => {
    const r = resumen('NC', lineas);
    expect(r.totalDesgloseImpuesto).toHaveLength(2);
    const d08 = r.totalDesgloseImpuesto.find((d) => d.codigoTarifaIVA === '08');
    const d04 = r.totalDesgloseImpuesto.find((d) => d.codigoTarifaIVA === '04');
    expect(d08?.totalMontoImpuesto.toFixedString()).toBe('1300.00000');
    expect(d04?.totalMontoImpuesto.toFixedString()).toBe('800.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 15 — TE, sin impuestos (solo SubTotal)
// Valores esperados:
//   precioUnitario=75000, sin impuestos
//   montoTotal=75000, subTotal=75000, montoTotalLinea=75000
//   TotalVenta = Σ MontoTotal = 75000.00000
//   TotalVentaNeta = 75000.00000
//   TotalImpuesto = 0.00000
//   TotalComprobante = 75000.00000
// ---------------------------------------------------------------------------
describe('Suite 15 — TE, sin impuestos', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '75000.00000',
    },
  ];

  it('TotalVenta = 75000.00000 (Σ MontoTotal)', () => {
    expect(resumen('TE', lineas).totalVenta.toFixedString()).toBe('75000.00000');
  });

  it('TotalImpuesto = 0.00000 (sin impuestos)', () => {
    expect(resumen('TE', lineas).totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalDesgloseImpuesto vacío', () => {
    expect(resumen('TE', lineas).totalDesgloseImpuesto).toHaveLength(0);
  });

  it('TotalComprobante = 75000.00000', () => {
    expect(resumen('TE', lineas).totalComprobante.toFixedString()).toBe('75000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 16 — Invariante: TotalVenta no incluye impuestos
// Verifica que TotalVenta = Σ MontoTotal (sin IVA) para detectar regresiones
// de la fórmula incorrecta (Σ MontoTotalLinea que incluía impuestos).
// ---------------------------------------------------------------------------
describe('Suite 16 — Invariante: TotalVenta no incluye impuestos', () => {
  it('TotalVenta < TotalComprobante cuando hay impuestos (IVA no está en TotalVenta)', () => {
    const r = resumen('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    const venta = parseFloat(r.totalVenta.toFixedString());
    const comprobante = parseFloat(r.totalComprobante.toFixedString());
    // TotalVenta = 100000 (sin IVA), TotalComprobante = 113000 (con IVA)
    expect(venta).toBe(100000);
    expect(comprobante).toBe(113000);
    expect(venta).toBeLessThan(comprobante);
  });

  it('TotalVenta = TotalComprobante cuando no hay impuestos', () => {
    const r = resumen('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '50000.00000',
      },
    ]);
    expect(r.totalVenta.toFixedString()).toBe('50000.00000');
    expect(r.totalComprobante.toFixedString()).toBe('50000.00000');
  });

  it('TotalVentaNeta + TotalImpuesto = TotalComprobante (invariante algebraica)', () => {
    const r = resumen('FE', [
      {
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '75000.00000',
        descuentos: [{ montoDescuento: '5000.00000', codigoDescuento: '04' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    const imp = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const comp = parseFloat(r.totalComprobante.toFixedString());
    expect(neta + imp).toBeCloseTo(comp, 5);
  });

  it('TotalVenta - TotalDescuentos = TotalVentaNeta (invariante algebraica)', () => {
    const r = resumen('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        descuentos: [{ montoDescuento: '15000.00000', codigoDescuento: '04' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    const venta = parseFloat(r.totalVenta.toFixedString());
    const desc = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    expect(venta - desc).toBeCloseTo(neta, 5);
  });
});
