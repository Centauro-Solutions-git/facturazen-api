/**
 * Pruebas de integración — Incremento 5B: Clasificación CAByS y Totales por Categoría
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 * Fecha vigencia: Rige a partir del 01 de setiembre del 2025
 *
 * Evidencia normativa de clasificación CAByS (págs. 50–52):
 * - Primer dígito 5,6,7,8,9 → SERVICIO
 * - Primer dígito 0,1,2,3,4 → MERCANCIA
 */
import { describe, expect, it } from 'vitest';
import {
  clasificarCABYS,
  esCodigoCABYSValido,
} from '../../../src/domain/catalogs/cabys-classification.js';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';
import type { LineaConCABYS } from '../../../src/domain/document-summary/document-summary.types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function calcularLineas(
  tipoDocumento: string,
  lineas: unknown[],
): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

function resumenConCABYS(
  tipoDocumento: string,
  lineas: unknown[],
  cabys: LineaConCABYS[],
): ReturnType<typeof DocumentSummaryService.calcularResumen> {
  const calculadas = calcularLineas(tipoDocumento, lineas);
  return DocumentSummaryService.calcularResumen(tipoDocumento, calculadas, cabys);
}

function resumenSinCABYS(
  tipoDocumento: string,
  lineas: unknown[],
): ReturnType<typeof DocumentSummaryService.calcularResumen> {
  const calculadas = calcularLineas(tipoDocumento, lineas);
  return DocumentSummaryService.calcularResumen(tipoDocumento, calculadas);
}

// CAByS de prueba por tipo
const CABYS_SERVICIO = '9999999999999'; // primer dígito 9 → servicio
const CABYS_MERCANCIA = '0000000000000'; // primer dígito 0 → mercancía
const CABYS_SERVICIO_2 = '5000000000000'; // primer dígito 5 → servicio
const CABYS_MERCANCIA_2 = '4000000000000'; // primer dígito 4 → mercancía

// ---------------------------------------------------------------------------
// Suite 1 — Clasificación CAByS: función clasificarCABYS
// Fundamento: Anexo 1 v4.4, págs. 50–52
// ---------------------------------------------------------------------------
describe('Suite 1 — clasificarCABYS: regla de primer dígito', () => {
  it.each(['5', '6', '7', '8', '9'])('dígito %s → SERVICIO', (d) => {
    expect(clasificarCABYS(`${d}000000000000`)).toBe('SERVICIO');
  });

  it.each(['0', '1', '2', '3', '4'])('dígito %s → MERCANCIA', (d) => {
    expect(clasificarCABYS(`${d}000000000000`)).toBe('MERCANCIA');
  });

  it('lanza error para código vacío', () => {
    expect(() => clasificarCABYS('')).toThrow();
  });

  it('lanza error para primer dígito no numérico', () => {
    expect(() => clasificarCABYS('A000000000000')).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 2 — Validación de formato CAByS: esCodigoCABYSValido
// ---------------------------------------------------------------------------
describe('Suite 2 — esCodigoCABYSValido: formato', () => {
  it('acepta código de 13 dígitos', () => {
    expect(esCodigoCABYSValido('9999999999999')).toBe(true);
  });

  it('acepta código de 1 dígito', () => {
    expect(esCodigoCABYSValido('5')).toBe(true);
  });

  it('rechaza código vacío', () => {
    expect(esCodigoCABYSValido('')).toBe(false);
  });

  it('rechaza código con letras', () => {
    expect(esCodigoCABYSValido('999999999999A')).toBe(false);
  });

  it('rechaza código de 14 dígitos', () => {
    expect(esCodigoCABYSValido('99999999999999')).toBe(false);
  });

  it('rechaza código con espacios', () => {
    expect(esCodigoCABYSValido('999 9999999999')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Suite 3 — Mercancía gravada (IVA 13%)
// Valores esperados:
//   precioUnitario=100000, IVA 13%, CAByS mercancía (dígito 0)
//   TotalMercanciasGravadas = 100000.00000
//   TotalGravado = 100000.00000
//   TotalVenta = 100000.00000 (fórmula oficial 5B)
// ---------------------------------------------------------------------------
describe('Suite 3 — Mercancía gravada (IVA 13%)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA }];

  it('categorias.totalMercanciasGravadas = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('100000.00000');
  });

  it('categorias.totalServGravados = undefined', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados).toBeUndefined();
  });

  it('categorias.totalGravado = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalGravado?.toFixedString()).toBe('100000.00000');
  });

  it('TotalVenta = 100000.00000 (fórmula oficial 5B: TotalGravado)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 13000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('13000.00000');
  });

  it('TotalComprobante = 113000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('113000.00000');
  });

  it('reglasAplicadas incluye R-RES-05-5B', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.reglasAplicadas).toContain('R-RES-05-5B');
  });
});

// ---------------------------------------------------------------------------
// Suite 4 — Servicio gravado (IVA 13%)
// Valores esperados:
//   precioUnitario=50000, IVA 13%, CAByS servicio (dígito 9)
//   TotalServGravados = 50000.00000
//   TotalGravado = 50000.00000
//   TotalVenta = 50000.00000
// ---------------------------------------------------------------------------
describe('Suite 4 — Servicio gravado (IVA 13%)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('categorias.totalServGravados = 50000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('50000.00000');
  });

  it('categorias.totalMercanciasGravadas = undefined', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasGravadas).toBeUndefined();
  });

  it('categorias.totalGravado = 50000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalGravado?.toFixedString()).toBe('50000.00000');
  });

  it('TotalVenta = 50000.00000 (fórmula oficial 5B)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('50000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 5 — Mercancía exenta (CodigoTarifaIVA=10)
// Valores esperados:
//   precioUnitario=80000, IVA exento, CAByS mercancía
//   TotalMercanciasExentas = 80000.00000
//   TotalExento = 80000.00000
//   TotalVenta = 80000.00000
// ---------------------------------------------------------------------------
describe('Suite 5 — Mercancía exenta (CodigoTarifaIVA=10)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA }];

  it('categorias.totalMercanciasExentas = 80000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasExentas?.toFixedString()).toBe('80000.00000');
  });

  it('categorias.totalMercanciasGravadas = undefined', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasGravadas).toBeUndefined();
  });

  it('categorias.totalExento = 80000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalExento?.toFixedString()).toBe('80000.00000');
  });

  it('TotalVenta = 80000.00000 (fórmula oficial 5B: TotalExento)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('80000.00000');
  });

  it('TotalImpuesto = 0.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalComprobante = 80000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('80000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 6 — Servicio exento (CodigoTarifaIVA=10)
// Valores esperados:
//   precioUnitario=60000, IVA exento, CAByS servicio
//   TotalServExentos = 60000.00000
//   TotalExento = 60000.00000
// ---------------------------------------------------------------------------
describe('Suite 6 — Servicio exento (CodigoTarifaIVA=10)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '60000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('categorias.totalServExentos = 60000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServExentos?.toFixedString()).toBe('60000.00000');
  });

  it('categorias.totalExento = 60000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalExento?.toFixedString()).toBe('60000.00000');
  });

  it('TotalVenta = 60000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('60000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 7 — Servicio no sujeto (CodigoTarifaIVA=01, tarifa 0%)
// Valores esperados:
//   precioUnitario=40000, tarifa 0% (no sujeto), CAByS servicio
//   TotalServNoSujeto = 40000.00000
//   TotalNoSujeto = 40000.00000
//   TotalVenta = 40000.00000
// ---------------------------------------------------------------------------
describe('Suite 7 — Servicio no sujeto (CodigoTarifaIVA=01)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '40000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('categorias.totalServNoSujeto = 40000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServNoSujeto?.toFixedString()).toBe('40000.00000');
  });

  it('categorias.totalNoSujeto = 40000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalNoSujeto?.toFixedString()).toBe('40000.00000');
  });

  it('categorias.totalServGravados = undefined', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados).toBeUndefined();
  });

  it('TotalVenta = 40000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('40000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 8 — Mercancía no sujeta (CodigoTarifaIVA=11, tarifa 0%)
// Valores esperados:
//   precioUnitario=30000, tarifa 0% (no sujeto), CAByS mercancía
//   TotalMercNoSujeta = 30000.00000
//   TotalNoSujeto = 30000.00000
// ---------------------------------------------------------------------------
describe('Suite 8 — Mercancía no sujeta (CodigoTarifaIVA=11)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '30000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA }];

  it('categorias.totalMercNoSujeta = 30000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercNoSujeta?.toFixedString()).toBe('30000.00000');
  });

  it('categorias.totalNoSujeto = 30000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalNoSujeto?.toFixedString()).toBe('30000.00000');
  });

  it('TotalVenta = 30000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('30000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 9 — Documento mixto: servicio + mercancía, diferentes categorías
// Valores esperados:
//   Línea 1: servicio gravado, precioUnitario=100000, IVA 13%
//     TotalServGravados += 100000
//   Línea 2: mercancía gravada, precioUnitario=200000, IVA 13%
//     TotalMercanciasGravadas += 200000
//   Línea 3: servicio exento, precioUnitario=50000, IVA exento
//     TotalServExentos += 50000
//   Línea 4: mercancía no sujeta, precioUnitario=30000, tarifa 0%
//     TotalMercNoSujeta += 30000
//   TotalGravado = 100000 + 200000 = 300000.00000
//   TotalExento = 50000.00000
//   TotalNoSujeto = 30000.00000
//   TotalVenta = 300000 + 50000 + 30000 = 380000.00000
//   TotalImpuesto = 100000*0.13 + 200000*0.13 = 13000 + 26000 = 39000.00000
//   TotalComprobante = (100000+200000+50000+30000) - 0 + 39000 = 419000.00000
//     (TotalVentaNeta = Σ SubTotal = 380000, TotalComprobante = 380000 + 39000 = 419000)
// ---------------------------------------------------------------------------
describe('Suite 9 — Documento mixto: servicio + mercancía, múltiples categorías', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '200000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 3,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
    {
      numeroLinea: 4,
      cantidad: '1.000',
      precioUnitario: '30000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
    { numeroLinea: 2, codigoCABYS: CABYS_MERCANCIA },
    { numeroLinea: 3, codigoCABYS: CABYS_SERVICIO_2 },
    { numeroLinea: 4, codigoCABYS: CABYS_MERCANCIA_2 },
  ];

  it('categorias.totalServGravados = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
  });

  it('categorias.totalMercanciasGravadas = 200000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('200000.00000');
  });

  it('categorias.totalServExentos = 50000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServExentos?.toFixedString()).toBe('50000.00000');
  });

  it('categorias.totalMercNoSujeta = 30000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercNoSujeta?.toFixedString()).toBe('30000.00000');
  });

  it('categorias.totalGravado = 300000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalGravado?.toFixedString()).toBe('300000.00000');
  });

  it('categorias.totalExento = 50000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalExento?.toFixedString()).toBe('50000.00000');
  });

  it('categorias.totalNoSujeto = 30000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalNoSujeto?.toFixedString()).toBe('30000.00000');
  });

  it('TotalVenta = 380000.00000 (TotalGravado + TotalExento + TotalNoSujeto)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('380000.00000');
  });

  it('TotalImpuesto = 39000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('39000.00000');
  });

  it('TotalComprobante = 419000.00000 (TotalVentaNeta + TotalImpuesto)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('419000.00000');
  });

  it('invariante: TotalGravado + TotalExento + TotalNoSujeto = TotalVenta', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const g = parseFloat(r.categorias?.totalGravado?.toFixedString() ?? '0');
    const e = parseFloat(r.categorias?.totalExento?.toFixedString() ?? '0');
    const ns = parseFloat(r.categorias?.totalNoSujeto?.toFixedString() ?? '0');
    const venta = parseFloat(r.totalVenta.toFixedString());
    expect(g + e + ns).toBeCloseTo(venta, 5);
  });
});

// ---------------------------------------------------------------------------
// Suite 10 — Documento mixto con descuento
// Valores esperados:
//   Línea 1: servicio gravado, precioUnitario=100000, descuento=10000, IVA 13%
//     montoTotal=100000, subTotal=90000, IVA=90000*0.13=11700
//     TotalServGravados += montoTotal = 100000 (Σ MontoTotal, no SubTotal)
//   Línea 2: mercancía gravada, precioUnitario=50000, sin descuento, IVA 13%
//     montoTotal=50000, IVA=6500
//     TotalMercanciasGravadas += 50000
//   TotalGravado = 100000 + 50000 = 150000.00000
//   TotalVenta = 150000.00000
//   TotalDescuentos = 10000.00000
//   TotalVentaNeta = Σ SubTotal = 90000 + 50000 = 140000.00000
//   TotalImpuesto = 11700 + 6500 = 18200.00000
//   TotalComprobante = 140000 + 18200 = 158200.00000
// ---------------------------------------------------------------------------
describe('Suite 10 — Documento mixto con descuento', () => {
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
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
    { numeroLinea: 2, codigoCABYS: CABYS_MERCANCIA },
  ];

  it('categorias.totalServGravados = 100000.00000 (Σ MontoTotal, no SubTotal)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
  });

  it('categorias.totalMercanciasGravadas = 50000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('50000.00000');
  });

  it('TotalVenta = 150000.00000 (TotalGravado)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('150000.00000');
  });

  it('TotalDescuentos = 10000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalDescuentos?.toFixedString()).toBe('10000.00000');
  });

  it('TotalVentaNeta = 140000.00000 (Σ SubTotal)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVentaNeta.toFixedString()).toBe('140000.00000');
  });

  it('TotalImpuesto = 18200.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('18200.00000');
  });

  it('TotalComprobante = 158200.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('158200.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 11 — Exoneración bloqueada: rechazo explícito de agregación categorizada
// Suite 11 — Exoneración con CAByS: ahora calcula correctamente (5C implementado parcialmente)
// Una línea SVC exonerada sola (sin gravadas sin exoneración en la misma categoría)
// ya no lanza AMB-5C-01. El bloqueo es selectivo: solo cuando la categoría es mixta.
// Valores esperados:
//   MontoTotal=100000, IVA 13% (13000), TarifaExonerada=5% (5000)
//   pct = 5000/13000 = 0.384615384615...
//   TotalServExonerado = round5(pct × 100000) = 38461.53846
//   TotalServGravados  = round5((1-pct) × 100000) = 61538.46154
//   TotalExonerado = 38461.53846
//   TotalVenta = TotalServGravados + TotalServExonerado = 100000.00000
//   TotalImpuesto = ImpuestoNeto = 13000 - 5000 = 8000.00000
// ---------------------------------------------------------------------------
describe('Suite 11 — Exoneración con CAByS: cálculo 5C (una línea SVC exonerada)', () => {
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
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('con CAByS: calcula TotalServExonerado = 38461.53846', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('38461.53846');
  });

  it('con CAByS: calcula TotalServGravados = 61538.46154', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('61538.46154');
  });

  it('con CAByS: TotalExonerado = 38461.53846', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalExonerado?.toFixedString()).toBe('38461.53846');
  });

  it('con CAByS: TotalVenta = 100000.00000 (TotalServGravados + TotalServExonerado)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('con CAByS: TotalImpuesto = 8000.00000 (ImpuestoNeto = 13000 - 5000)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('8000.00000');
  });

  it('con CAByS: reglasAplicadas incluye R-RES-05-5C', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.reglasAplicadas).toContain('R-RES-05-5C');
  });

  it('sin CAByS (5A): línea exonerada produce TotalVenta correcto (Σ MontoTotal)', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
    expect(r.categorias).toBeUndefined();
  });

  it('sin CAByS (5A): TotalImpuesto = ImpuestoNeto con exoneración = 8000.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalImpuesto?.toFixedString()).toBe('8000.00000');
  });

  it('sin CAByS (5A): invariante TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    const r = resumenSinCABYS('FE', lineas);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 12 — REP: categorias = undefined (Condición 4 en REP)
// ---------------------------------------------------------------------------
describe('Suite 12 — REP: categorias = undefined (Condición 4)', () => {
  const lineas = [
    {
      numeroLinea: 1,
      montoTotal: '56500.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('categorias = undefined en REP aunque se provean CAByS', () => {
    const calculadas = calcularLineas('REP', lineas);
    const r = DocumentSummaryService.calcularResumen('REP', calculadas, [
      { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
    ]);
    expect(r.categorias).toBeUndefined();
  });

  it('TotalVenta = 63845.00000 en REP (excepción Σ MontoTotalLinea)', () => {
    const calculadas = calcularLineas('REP', lineas);
    const r = DocumentSummaryService.calcularResumen('REP', calculadas, [
      { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
    ]);
    expect(r.totalVenta.toFixedString()).toBe('63845.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 13 — Sin CAByS: comportamiento 5A preservado
// Verifica que sin lineasConCABYS el resultado es idéntico al de 5A
// ---------------------------------------------------------------------------
describe('Suite 13 — Sin CAByS: comportamiento 5A preservado', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('categorias = undefined cuando no se proveen CAByS', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.categorias).toBeUndefined();
  });

  it('TotalVenta = 100000.00000 (Σ MontoTotal, fórmula 5A)', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('reglasAplicadas incluye R-RES-05-PARCIAL-5A cuando no hay CAByS', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.reglasAplicadas).toContain('R-RES-05-PARCIAL-5A');
  });
});

// ---------------------------------------------------------------------------
// Suite 14 — Validación: CAByS inválido rechazado por Zod
// ---------------------------------------------------------------------------
describe('Suite 14 — CAByS inválido rechazado', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('lanza ZodError cuando codigoCABYS tiene letras', () => {
    const calculadas = calcularLineas('FE', lineas);
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: 'INVALIDO' },
      ]),
    ).toThrow();
  });

  it('lanza ZodError cuando codigoCABYS está vacío', () => {
    const calculadas = calcularLineas('FE', lineas);
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: '' },
      ]),
    ).toThrow();
  });

  it('lanza ZodError cuando codigoCABYS tiene 14 dígitos', () => {
    const calculadas = calcularLineas('FE', lineas);
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: '99999999999999' },
      ]),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 15 — Validación: identificadores duplicados en lineasConCABYS
// ---------------------------------------------------------------------------
describe('Suite 15 — Identificadores duplicados en lineasConCABYS', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('lanza DomainError cuando numeroLinea está duplicado en lineasConCABYS', () => {
    const calculadas = calcularLineas('FE', lineas);
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
        { numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA },
      ]),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 16 — Validación: asociación inconsistente
// ---------------------------------------------------------------------------
describe('Suite 16 — Asociación de líneas inconsistente', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];

  it('lanza DomainError cuando lineasConCABYS tiene numeroLinea que no existe en lineasCalculadas', () => {
    const calculadas = calcularLineas('FE', lineas);
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 99, codigoCABYS: CABYS_SERVICIO },
      ]),
    ).toThrow();
  });

  it('lanza DomainError cuando falta CAByS para una línea calculada', () => {
    const lineasDos = [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
      {
        numeroLinea: 2,
        cantidad: '1.000',
        precioUnitario: '50000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ];
    const calculadas = calcularLineas('FE', lineasDos);
    // Solo se provee CAByS para la línea 1, falta la línea 2
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
      ]),
    ).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 17 — Regresión: Incremento 5A sigue funcionando sin cambios
// ---------------------------------------------------------------------------
describe('Suite 17 — Regresión Incremento 5A', () => {
  it('TotalVenta 5A = Σ MontoTotal sin CAByS (FE, IVA 13%)', () => {
    const r = resumenSinCABYS('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
    expect(r.totalComprobante.toFixedString()).toBe('113000.00000');
  });

  it('TotalVenta REP = Σ MontoTotalLinea (excepción normativa)', () => {
    const r = resumenSinCABYS('REP', [
      {
        numeroLinea: 1,
        montoTotal: '56500.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ]);
    expect(r.totalVenta.toFixedString()).toBe('63845.00000');
  });

  it('TotalDescuentos = undefined en REP (Condición 4)', () => {
    const r = resumenSinCABYS('REP', [{ numeroLinea: 1, montoTotal: '56500.00000' }]);
    expect(r.totalDescuentos).toBeUndefined();
  });

  it('TotalImpAsumEmisorFabrica = undefined en FEE (Condición 4)', () => {
    const r = resumenSinCABYS('FEE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
      },
    ]);
    expect(r.totalImpAsumEmisorFabrica).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Suite 18 — FEE con CAByS: TotalServExonerado Condición 4
// ---------------------------------------------------------------------------
describe('Suite 18 — FEE: TotalServExonerado Condición 4', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('categorias.totalServExonerado = undefined en FEE (Condición 4)', () => {
    const r = resumenConCABYS('FEE', lineas, cabys);
    expect(r.categorias?.totalServExonerado).toBeUndefined();
  });

  it('categorias.totalMercExonerada = undefined en FEE (Condición 4)', () => {
    const r = resumenConCABYS('FEE', lineas, cabys);
    expect(r.categorias?.totalMercExonerada).toBeUndefined();
  });

  it('categorias.totalServNoSujeto = 100000.00000 (tarifa 0% = no sujeto)', () => {
    const r = resumenConCABYS('FEE', lineas, cabys);
    expect(r.categorias?.totalServNoSujeto?.toFixedString()).toBe('100000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 19 — Múltiples líneas, diferentes tarifas, mismo tipo
// Valores esperados:
//   Línea 1: servicio, IVA 13%, precioUnitario=100000
//   Línea 2: servicio, IVA 4%, precioUnitario=50000
//   TotalServGravados = 100000 + 50000 = 150000.00000
//   TotalGravado = 150000.00000
//   TotalVenta = 150000.00000
//   TotalImpuesto = 100000*0.13 + 50000*0.04 = 13000 + 2000 = 15000.00000
// ---------------------------------------------------------------------------
describe('Suite 19 — Múltiples líneas servicio, diferentes tarifas', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
    { numeroLinea: 2, codigoCABYS: CABYS_SERVICIO_2 },
  ];

  it('categorias.totalServGravados = 150000.00000 (suma de ambas líneas)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('150000.00000');
  });

  it('TotalVenta = 150000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('150000.00000');
  });

  it('TotalImpuesto = 15000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('15000.00000');
  });

  it('TotalDesgloseImpuesto tiene dos entradas (01/08 y 01/04)', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalDesgloseImpuesto).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// Suite 20 — Caso A: venta gravada 100000 + IVA 13000, sin descuentos
// ---------------------------------------------------------------------------
describe('Suite 20 — Caso A: venta gravada 100000 + IVA 13000', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('TotalVenta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalDescuentos = undefined', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalDescuentos).toBeUndefined();
  });

  it('TotalVentaNeta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 13000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('13000.00000');
  });

  it('TotalComprobante = 113000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('113000.00000');
  });

  it('invariante: TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 21 — Caso B: venta gravada 100000, descuento 10000, IVA 11700
// SubTotal = 90000, IVA = 90000 * 0.13 = 11700
// TotalVenta = 100000 (Σ MontoTotal), TotalDescuentos = 10000
// TotalVentaNeta = 90000, TotalImpuesto = 11700, TotalComprobante = 101700
// ---------------------------------------------------------------------------
describe('Suite 21 — Caso B: venta gravada 100000, descuento 10000, IVA 11700', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      descuentos: [{ montoDescuento: '10000.00000', codigoDescuento: '04' }],
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('TotalVenta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalDescuentos = 10000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalDescuentos?.toFixedString()).toBe('10000.00000');
  });

  it('TotalVentaNeta = 90000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVentaNeta.toFixedString()).toBe('90000.00000');
  });

  it('TotalImpuesto = 11700.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('11700.00000');
  });

  it('TotalComprobante = 101700.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('101700.00000');
  });

  it('invariante: TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });

  it('invariante: TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 22 — Caso C: venta exenta 100000
// ---------------------------------------------------------------------------
describe('Suite 22 — Caso C: venta exenta 100000', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA }];

  it('TotalVenta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalVentaNeta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 0.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalComprobante = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('100000.00000');
  });

  it('categorias.totalMercanciasExentas = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalMercanciasExentas?.toFixedString()).toBe('100000.00000');
  });

  it('invariante: TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 23 — Caso D: venta no sujeta 100000
// ---------------------------------------------------------------------------
describe('Suite 23 — Caso D: venta no sujeta 100000', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }];

  it('TotalVenta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalVentaNeta = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalComprobante = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.totalComprobante.toFixedString()).toBe('100000.00000');
  });

  it('categorias.totalServNoSujeto = 100000.00000', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    expect(r.categorias?.totalServNoSujeto?.toFixedString()).toBe('100000.00000');
  });

  it('invariante: TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenConCABYS('FE', lineas, cabys);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 24 — Caso E: venta 100000, IVA 13000, exoneración 8000
// Con CAByS: rechaza (AMB-5C-01). Sin CAByS (5A): correcto.
// ImpuestoNeto = 13000 - 8000 = 5000, TotalComprobante = 105000
// ---------------------------------------------------------------------------
describe('Suite 24 — Caso E: venta 100000, IVA 13000, exoneración 8000', () => {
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
            tarifaExonerada: '8.00',
          },
        },
      ],
    },
  ];

  it('con CAByS: calcula TotalServExonerado (5C implementado)', () => {
    // pct = 8000/13000 = 0.615384...
    // TotalServExonerado = round5(0.615384... × 100000) = 61538.46154
    const r = resumenConCABYS('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SERVICIO }]);
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('61538.46154');
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('sin CAByS (5A): TotalVenta = 100000.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('sin CAByS (5A): TotalImpuesto = 5000.00000 (ImpuestoNeto = 13000 - 8000)', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalImpuesto?.toFixedString()).toBe('5000.00000');
  });

  it('sin CAByS (5A): TotalComprobante = 105000.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalComprobante.toFixedString()).toBe('105000.00000');
  });

  it('sin CAByS (5A): invariante TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    const r = resumenSinCABYS('FE', lineas);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });

  it('sin CAByS (5A): invariante TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenSinCABYS('FE', lineas);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 25 — Caso F: documento mixto con gravadas, exentas, no sujetas y exoneradas
// Con CAByS (5C): calcula correctamente — no hay categoría mixta (exonerada+gravada sin exo).
//   Línea 1: SERVICIO gravada (100000)
//   Línea 2: SERVICIO exenta (50000)
//   Línea 3: MERCANCIA no sujeta (30000)
//   Línea 4: MERCANCIA exonerada (80000, IVA=10400, exo=4000)
//   pct_mer = 4000/10400 = 0.384615...
//   TotalMercExonerada = round5(0.384615... × 80000) = 30769.23077
//   TotalMercGravadas  = round5(0.615384... × 80000) = 49230.76923
//   TotalServGravados = 100000, TotalServExentos = 50000, TotalMercNoSujeta = 30000
//   TotalVenta = 100000 + 50000 + 30000 + 30769.23077 + 49230.76923 = 260000.00000
// Sin CAByS (5A): TotalVenta = 260000, TotalImpuesto = 13000+0+0+6400 = 19400
// ---------------------------------------------------------------------------
describe('Suite 25 — Caso F: documento mixto con gravadas, exentas, no sujetas y exoneradas', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
    {
      numeroLinea: 3,
      cantidad: '1.000',
      precioUnitario: '30000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    },
    {
      numeroLinea: 4,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [
        {
          codigo: '01',
          codigoTarifaIVA: '08',
          tarifa: '13.00',
          exoneracion: {
            tipoDocumentoEX1: '01',
            numeroDocumento: 'EXO-002',
            nombreInstitucion: 'MI',
            fechaEmisionEX: '2025-01-01',
            tarifaExonerada: '5.00',
          },
        },
      ],
    },
  ];

  it('con CAByS (5C): calcula TotalMercExonerada = 30769.23077', () => {
    const r = resumenConCABYS('FE', lineas, [
      { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
      { numeroLinea: 2, codigoCABYS: CABYS_SERVICIO },
      { numeroLinea: 3, codigoCABYS: CABYS_MERCANCIA },
      { numeroLinea: 4, codigoCABYS: CABYS_MERCANCIA },
    ]);
    expect(r.categorias?.totalMercExonerada?.toFixedString()).toBe('30769.23077');
  });

  it('con CAByS (5C): TotalVenta = 260000.00000', () => {
    const r = resumenConCABYS('FE', lineas, [
      { numeroLinea: 1, codigoCABYS: CABYS_SERVICIO },
      { numeroLinea: 2, codigoCABYS: CABYS_SERVICIO },
      { numeroLinea: 3, codigoCABYS: CABYS_MERCANCIA },
      { numeroLinea: 4, codigoCABYS: CABYS_MERCANCIA },
    ]);
    expect(r.totalVenta.toFixedString()).toBe('260000.00000');
  });

  it('sin CAByS (5A): TotalVenta = 260000.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('260000.00000');
  });

  it('sin CAByS (5A): TotalImpuesto = 19400.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalImpuesto?.toFixedString()).toBe('19400.00000');
  });

  it('sin CAByS (5A): TotalComprobante = 279400.00000', () => {
    const r = resumenSinCABYS('FE', lineas);
    expect(r.totalComprobante.toFixedString()).toBe('279400.00000');
  });

  it('sin CAByS (5A): invariante TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    const r = resumenSinCABYS('FE', lineas);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });

  it('sin CAByS (5A): invariante TotalVentaNeta + TotalImpuesto = TotalComprobante', () => {
    const r = resumenSinCABYS('FE', lineas);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 26 — Asociación por numeroLinea: orden diferente en lineasConCABYS
// Verifica que la asociación es por numeroLinea y no por posición de arreglo
// ---------------------------------------------------------------------------
describe('Suite 26 — Asociación por numeroLinea: orden diferente en lineasConCABYS', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
    },
  ];

  it('CAByS en orden inverso: línea 1 = mercancía gravada, línea 2 = servicio exento', () => {
    const calculadas = calcularLineas('FE', lineas);
    const r = DocumentSummaryService.calcularResumen('FE', calculadas, [
      { numeroLinea: 2, codigoCABYS: CABYS_SERVICIO },
      { numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA },
    ]);
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('100000.00000');
    expect(r.categorias?.totalServExentos?.toFixedString()).toBe('50000.00000');
  });

  it('CAByS en orden normal: mismos resultados que en orden inverso', () => {
    const calculadas = calcularLineas('FE', lineas);
    const r = DocumentSummaryService.calcularResumen('FE', calculadas, [
      { numeroLinea: 1, codigoCABYS: CABYS_MERCANCIA },
      { numeroLinea: 2, codigoCABYS: CABYS_SERVICIO },
    ]);
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('100000.00000');
    expect(r.categorias?.totalServExentos?.toFixedString()).toBe('50000.00000');
  });
});
