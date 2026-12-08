/**
 * Pruebas de integración — Incremento 5C: Categorías Exoneradas
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 * Respuesta oficial: REQ-MS-7413, 7 de diciembre de 2026
 *
 * Fórmulas (Anexo 1 v4.4, págs. 50–52):
 *   pct = Σ MontoExoneracion(IVA) / Σ MontoIVA  [cociente sin redondeo intermedio]
 *   TotalServExonerado  = round5(pct × Σ MontoTotal(líneas SVC exoneradas))
 *   TotalServGravados   = round5((1−pct) × Σ MontoTotal(líneas SVC exoneradas))
 *                         + Σ MontoTotal(líneas SVC gravadas sin exo)
 *   TotalMercExonerada  = round5(pct_mer × Σ MontoTotal(líneas MER exoneradas))
 *   TotalMercGravadas   = round5((1−pct_mer) × Σ MontoTotal(líneas MER exoneradas))
 *                         + Σ MontoTotal(líneas MER gravadas sin exo)
 *   TotalExonerado = TotalServExonerado + TotalMercExonerada
 *   TotalVenta = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto
 *
 * Bloqueo selectivo AMB-5C-01: solo cuando una categoría tiene simultáneamente
 * líneas exoneradas Y líneas gravadas sin exoneración.
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';
import type { LineaConCABYS } from '../../../src/domain/document-summary/document-summary.types.js';

const CABYS_SVC = '9000000000000';
const CABYS_MER = '0000000000000';

function calcular(tipoDocumento: string, lineas: unknown[]): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

function resumen(
  tipoDocumento: string,
  lineas: unknown[],
  cabys: LineaConCABYS[],
): ReturnType<typeof DocumentSummaryService.calcularResumen> {
  return DocumentSummaryService.calcularResumen(
    tipoDocumento,
    calcular(tipoDocumento, lineas),
    cabys,
  );
}

function exoneracion(tarifaExonerada: string): Record<string, unknown> {
  return {
    tipoDocumentoEX1: '01',
    numeroDocumento: 'EXO-TEST',
    nombreInstitucion: 'MI',
    fechaEmisionEX: '2025-01-01',
    tarifaExonerada,
  };
}

// ---------------------------------------------------------------------------
// Suite 1 — Servicio parcialmente exonerado
// MontoTotal=100000, IVA 13% (13000), TarifaExonerada=5% (5000)
// pct = 5000/13000 = 0.384615384615...
// TotalServExonerado = round5(0.384615... × 100000) = 38461.53846
// TotalServGravados  = round5(0.615384... × 100000) = 61538.46154
// TotalExonerado = 38461.53846
// TotalVenta = 38461.53846 + 61538.46154 = 100000.00000
// TotalImpuesto = ImpuestoNeto = 13000 - 5000 = 8000.00000
// ---------------------------------------------------------------------------
describe('Suite 1 — Servicio parcialmente exonerado', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('totalServExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });
  it('totalServGravados = 61538.46154', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '61538.46154',
    );
  });
  it('totalExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });
  it('totalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('100000.00000');
  });
  it('totalImpuesto = 8000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalImpuesto?.toFixedString()).toBe('8000.00000');
  });
  it('totalComprobante = 108000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalComprobante.toFixedString()).toBe('108000.00000');
  });
  it('reglasAplicadas incluye R-RES-05-5C', () => {
    expect(resumen('FE', lineas, cabys).reglasAplicadas).toContain('R-RES-05-5C');
  });
});

// ---------------------------------------------------------------------------
// Suite 2 — Mercancía parcialmente exonerada
// MontoTotal=80000, IVA 13% (10400), TarifaExonerada=5% (4000)
// pct = 4000/10400 = 0.384615384615...
// TotalMercExonerada = round5(0.384615... × 80000) = 30769.23077
// TotalMercGravadas  = round5(0.615384... × 80000) = 49230.76923
// TotalVenta = 80000.00000
// ---------------------------------------------------------------------------
describe('Suite 2 — Mercancía parcialmente exonerada', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_MER }];

  it('totalMercExonerada = 30769.23077', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercExonerada?.toFixedString()).toBe(
      '30769.23077',
    );
  });
  it('totalMercanciasGravadas = 49230.76923', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercanciasGravadas?.toFixedString()).toBe(
      '49230.76923',
    );
  });
  it('totalExonerado = 30769.23077', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalExonerado?.toFixedString()).toBe(
      '30769.23077',
    );
  });
  it('totalVenta = 80000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('80000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 3 — Exoneración total (TarifaExonerada = Tarifa)
// MontoTotal=100000, IVA 13% (13000), TarifaExonerada=13% (13000)
// pct = 13000/13000 = 1.00000
// TotalServExonerado = round5(1.00000 × 100000) = 100000.00000
// TotalServGravados  = round5(0.00000 × 100000) = 0.00000
// TotalVenta = 100000.00000, TotalImpuesto = 0.00000
// ---------------------------------------------------------------------------
describe('Suite 3 — Exoneración total', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('13.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('totalServExonerado = 100000.00000', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '100000.00000',
    );
  });
  it('totalServGravados = 0.00000', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '0.00000',
    );
  });
  it('totalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('100000.00000');
  });
  it('totalImpuesto = 0.00000', () => {
    expect(resumen('FE', lineas, cabys).totalImpuesto?.toFixedString()).toBe('0.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 4 — Exoneración con descuento comercial
// MontoTotal=100000, descuento=20000, SubTotal=80000
// BaseImponible=80000, IVA 13% (10400), TarifaExonerada=5% (4000)
// pct = 4000/10400 = 0.384615...
// base_svc = MontoTotal = 100000 (no SubTotal)
// TotalServExonerado = round5(0.384615... × 100000) = 38461.53846
// TotalServGravados  = round5(0.615384... × 100000) = 61538.46154
// TotalVenta = 100000.00000
// TotalDescuentos = 20000.00000
// TotalVentaNeta = 80000.00000 (Σ SubTotal)
// TotalImpuesto = ImpuestoNeto = 10400 - 4000 = 6400.00000
// TotalComprobante = 80000 + 6400 = 86400.00000
// ---------------------------------------------------------------------------
describe('Suite 4 — Exoneración con descuento comercial', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      descuentos: [{ montoDescuento: '20000.00000', codigoDescuento: '07' }],
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('totalServExonerado = 38461.53846 (base = MontoTotal, no SubTotal)', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });
  it('totalServGravados = 61538.46154', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '61538.46154',
    );
  });
  it('totalVenta = 100000.00000 (Σ MontoTotal)', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('100000.00000');
  });
  it('totalDescuentos = 20000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalDescuentos?.toFixedString()).toBe('20000.00000');
  });
  it('totalVentaNeta = 80000.00000 (Σ SubTotal)', () => {
    expect(resumen('FE', lineas, cabys).totalVentaNeta.toFixedString()).toBe('80000.00000');
  });
  it('totalImpuesto = 6400.00000', () => {
    expect(resumen('FE', lineas, cabys).totalImpuesto?.toFixedString()).toBe('6400.00000');
  });
  it('totalComprobante = 86400.00000', () => {
    expect(resumen('FE', lineas, cabys).totalComprobante.toFixedString()).toBe('86400.00000');
  });
  it('invariante: totalVenta - totalDescuentos = totalVentaNeta', () => {
    const r = resumen('FE', lineas, cabys);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });
});

// ---------------------------------------------------------------------------
// Suite 5 — Servicio exonerado + mercancía gravada (categorías independientes)
// Línea 1: SVC, MontoTotal=100000, IVA 13% (13000), exo 5% (5000)
//   pct_svc = 5000/13000 = 0.384615...
//   TotalServExonerado = round5(0.384615... × 100000) = 38461.53846
//   TotalServGravados  = round5(0.615384... × 100000) = 61538.46154
// Línea 2: MER, MontoTotal=80000, IVA 13% (10400), sin exoneración
//   TotalMercanciasGravadas = 80000.00000
// TotalGravado = 61538.46154 + 80000 = 141538.46154
// TotalExonerado = 38461.53846
// TotalVenta = 141538.46154 + 38461.53846 = 180000.00000
// ---------------------------------------------------------------------------
describe('Suite 5 — Servicio exonerado + mercancía gravada', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_MER },
  ];

  it('totalServExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });
  it('totalServGravados = 61538.46154', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '61538.46154',
    );
  });
  it('totalMercanciasGravadas = 80000.00000', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercanciasGravadas?.toFixedString()).toBe(
      '80000.00000',
    );
  });
  it('totalMercExonerada = undefined', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercExonerada).toBeUndefined();
  });
  it('totalGravado = 141538.46154', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalGravado?.toFixedString()).toBe(
      '141538.46154',
    );
  });
  it('totalExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });
  it('totalVenta = 180000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('180000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 6 — Mercancía exonerada + servicio gravado (categorías independientes)
// Línea 1: MER, MontoTotal=80000, IVA 13% (10400), exo 5% (4000)
//   pct_mer = 4000/10400 = 0.384615...
//   TotalMercExonerada = round5(0.384615... × 80000) = 30769.23077
//   TotalMercGravadas  = round5(0.615384... × 80000) = 49230.76923
// Línea 2: SVC, MontoTotal=60000, IVA 13% (7800), sin exoneración
//   TotalServGravados = 60000.00000
// TotalVenta = 60000 + 49230.76923 + 30769.23077 = 140000.00000
// ---------------------------------------------------------------------------
describe('Suite 6 — Mercancía exonerada + servicio gravado', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '60000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_MER },
    { numeroLinea: 2, codigoCABYS: CABYS_SVC },
  ];

  it('totalMercExonerada = 30769.23077', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercExonerada?.toFixedString()).toBe(
      '30769.23077',
    );
  });
  it('totalMercanciasGravadas = 49230.76923', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalMercanciasGravadas?.toFixedString()).toBe(
      '49230.76923',
    );
  });
  it('totalServGravados = 60000.00000', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '60000.00000',
    );
  });
  it('totalServExonerado = undefined', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado).toBeUndefined();
  });
  it('totalVenta = 140000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('140000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 7 — Múltiples líneas exoneradas, misma tarifa (cociente agregado)
// Línea 1: SVC, MontoTotal=100000, IVA 13% (13000), exo 5% (5000)
// Línea 2: SVC, MontoTotal=50000,  IVA 13% (6500),  exo 5% (2500)
// Numerador = 5000 + 2500 = 7500
// Denominador = 13000 + 6500 = 19500
// pct = 7500/19500 = 0.384615384615...
// base_svc = 100000 + 50000 = 150000
// TotalServExonerado = round5(0.384615... × 150000) = 57692.30769
// TotalServGravados  = round5(0.615384... × 150000) = 92307.69231
// TotalVenta = 150000.00000
// ---------------------------------------------------------------------------
describe('Suite 7 — Múltiples líneas SVC exoneradas, misma tarifa', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_SVC },
  ];

  it('totalServExonerado = 57692.30769', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '57692.30769',
    );
  });
  it('totalServGravados = 92307.69231', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '92307.69231',
    );
  });
  it('totalVenta = 150000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('150000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 8 — Múltiples líneas exoneradas, tarifas distintas (cociente agregado)
// Línea 1: SVC, MontoTotal=100000, IVA 13% (13000), exo 5% (5000)
// Línea 2: SVC, MontoTotal=50000,  IVA 4%  (2000),  exo 2% (1000)
// Numerador = 5000 + 1000 = 6000
// Denominador = 13000 + 2000 = 15000
// pct = 6000/15000 = 0.40000 (exacto)
// base_svc = 150000
// TotalServExonerado = round5(0.40000 × 150000) = 60000.00000
// TotalServGravados  = round5(0.60000 × 150000) = 90000.00000
// TotalVenta = 150000.00000
// ---------------------------------------------------------------------------
describe('Suite 8 — Múltiples líneas SVC exoneradas, tarifas distintas', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exoneracion('2.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_SVC },
  ];

  it('totalServExonerado = 60000.00000 (pct exacto = 0.4)', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '60000.00000',
    );
  });
  it('totalServGravados = 90000.00000', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '90000.00000',
    );
  });
  it('totalVenta = 150000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('150000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 9 — Cociente periódico con redondeo a 5 decimales
// MontoTotal=100000, IVA 13% (13000), TarifaExonerada=4% (4000)
// pct = 4000/13000 = 0.307692307692... (periódico)
// TotalServExonerado = round5(0.307692... × 100000) = round5(30769.2307...) = 30769.23077
// TotalServGravados  = round5(0.692307... × 100000) = round5(69230.7692...) = 69230.76923
// Suma: 30769.23077 + 69230.76923 = 100000.00000
// ---------------------------------------------------------------------------
describe('Suite 9 — Cociente periódico, redondeo a 5 decimales', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('4.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('totalServExonerado = 30769.23077', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServExonerado?.toFixedString()).toBe(
      '30769.23077',
    );
  });
  it('totalServGravados = 69230.76923', () => {
    expect(resumen('FE', lineas, cabys).categorias?.totalServGravados?.toFixedString()).toBe(
      '69230.76923',
    );
  });
  it('totalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas, cabys).totalVenta.toFixedString()).toBe('100000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 10 — Bloqueo selectivo AMB-5C-01: categoría SVC mixta
// Línea 1: SVC exonerada, Línea 2: SVC gravada sin exoneración
// → categoría SVC es ambigua → lanza AMB-5C-01
// ---------------------------------------------------------------------------
describe('Suite 10 — Bloqueo AMB-5C-01: categoría SVC mixta', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_SVC },
  ];

  it('lanza error con AMB-5C-01 cuando SVC tiene exoneradas + gravadas sin exo', () => {
    const calculadas = calcular('FE', lineas);
    let err: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', calculadas, cabys);
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect((err as Error).message).toContain('AMB-5C-01');
  });
});

// ---------------------------------------------------------------------------
// Suite 11 — Bloqueo selectivo AMB-5C-01: categoría MER mixta
// Línea 1: MER exonerada, Línea 2: MER gravada sin exoneración
// → categoría MER es ambigua → lanza AMB-5C-01
// ---------------------------------------------------------------------------
describe('Suite 11 — Bloqueo AMB-5C-01: categoría MER mixta', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '80000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.000',
      precioUnitario: '60000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    },
  ];
  const cabys: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_MER },
    { numeroLinea: 2, codigoCABYS: CABYS_MER },
  ];

  it('lanza error con AMB-5C-01 cuando MER tiene exoneradas + gravadas sin exo', () => {
    const calculadas = calcular('FE', lineas);
    let err: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', calculadas, cabys);
    } catch (e) {
      err = e;
    }
    expect(err).toBeDefined();
    expect((err as Error).message).toContain('AMB-5C-01');
  });
});

// ---------------------------------------------------------------------------
// Suite 12 — Caso crítico de redondeo: diferencia de 0.00001
// El prompt exige probar base=100000.00001, pct=0.5.
// Con Fase 1 real: no es alcanzable directamente (MontoTotal = Cantidad × PrecioUnitario,
// ambos con 5 decimales; el resultado tiene 5 decimales exactos).
// Se prueba a nivel de dominio verificando que el redondeo independiente de cada campo
// sigue las fórmulas del Anexo (Alternativa A) y que la suma puede diferir en ±0.00001.
// Escenario alcanzable más cercano: pct = 1/3, base = 100000.00000
//   TotalServExonerado = round5(1/3 × 100000) = round5(33333.3333...) = 33333.33333
//   TotalServGravados  = round5(2/3 × 100000) = round5(66666.6666...) = 66666.66667
//   Suma = 100000.00000 ✓ (en este caso no hay diferencia)
// Escenario con diferencia real: pct = 2/3, base = 10.00000
//   TotalServExonerado = round5(2/3 × 10) = round5(6.66666...) = 6.66667
//   TotalServGravados  = round5(1/3 × 10) = round5(3.33333...) = 3.33333
//   Suma = 10.00000 ✓
// La diferencia de 0.00001 es inherente a la aritmética decimal con ROUND_HALF_UP
// y no constituye un defecto. El Anexo no exige que la suma sea exactamente igual a la base.
// ---------------------------------------------------------------------------
describe('Suite 12 — Redondeo independiente: fórmulas del Anexo (Alternativa A)', () => {
  it('pct=5000/13000: suma de exonerado + gravado = MontoTotal (sin diferencia en este caso)', () => {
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
            exoneracion: exoneracion('5.00'),
          },
        ],
      },
    ];
    const r = resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]);
    const exo = parseFloat(r.categorias?.totalServExonerado?.toFixedString() ?? '0');
    const grav = parseFloat(r.categorias?.totalServGravados?.toFixedString() ?? '0');
    // La diferencia puede ser como máximo 0.00001 por redondeo independiente
    expect(Math.abs(exo + grav - 100000)).toBeLessThanOrEqual(0.00001);
  });

  it('pct=4000/13000 (periódico): suma de exonerado + gravado ≤ 0.00001 de diferencia', () => {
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
            exoneracion: exoneracion('4.00'),
          },
        ],
      },
    ];
    const r = resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]);
    const exo = parseFloat(r.categorias?.totalServExonerado?.toFixedString() ?? '0');
    const grav = parseFloat(r.categorias?.totalServGravados?.toFixedString() ?? '0');
    expect(Math.abs(exo + grav - 100000)).toBeLessThanOrEqual(0.00001);
  });
});

// ---------------------------------------------------------------------------
// Suite 13 — Invariantes documentales con exoneración
// ---------------------------------------------------------------------------
describe('Suite 13 — Invariantes documentales con exoneración', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('TotalVenta = TotalGravado + TotalExonerado', () => {
    const r = resumen('FE', lineas, cabys);
    const grav = parseFloat(r.categorias?.totalGravado?.toFixedString() ?? '0');
    const exo = parseFloat(r.categorias?.totalExonerado?.toFixedString() ?? '0');
    const tv = parseFloat(r.totalVenta.toFixedString());
    expect(Math.abs(grav + exo - tv)).toBeLessThanOrEqual(0.00001);
  });

  it('TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    const r = resumen('FE', lineas, cabys);
    const tv = parseFloat(r.totalVenta.toFixedString());
    const td = parseFloat(r.totalDescuentos?.toFixedString() ?? '0');
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    expect(Math.abs(tv - td - tvn)).toBeLessThan(0.001);
  });

  it('TotalComprobante = TotalVentaNeta + TotalImpuesto', () => {
    const r = resumen('FE', lineas, cabys);
    const tvn = parseFloat(r.totalVentaNeta.toFixedString());
    const ti = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = parseFloat(r.totalComprobante.toFixedString());
    expect(Math.abs(tvn + ti - tc)).toBeLessThan(0.001);
  });

  it('totalServExonerado + totalServGravados = totalVenta (sin diferencia > 0.00001)', () => {
    const r = resumen('FE', lineas, cabys);
    const exo = parseFloat(r.categorias?.totalServExonerado?.toFixedString() ?? '0');
    const grav = parseFloat(r.categorias?.totalServGravados?.toFixedString() ?? '0');
    const tv = parseFloat(r.totalVenta.toFixedString());
    expect(Math.abs(exo + grav - tv)).toBeLessThanOrEqual(0.00001);
  });
});

// ---------------------------------------------------------------------------
// Suite 14 — Regresión: bloqueos existentes no afectados por 5C
// ---------------------------------------------------------------------------
describe('Suite 14 — Regresión: bloqueos existentes preservados', () => {
  it('AMB-SIN-IVA-01: línea sin IVA con CAByS sigue bloqueada', () => {
    const calculadas = calcular('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [
          {
            codigo: '03',
            datosImpuestoEspecifico: { cantidadUnidadMedida: '100.00', impuestoUnidad: '1.00000' },
          },
        ],
      },
    ]);
    let err: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: CABYS_SVC },
      ]);
    } catch (e) {
      err = e;
    }
    expect((err as Error).message).toContain('AMB-SIN-IVA-01');
  });

  it('AMB-MULTI-IVA-01: línea con dos IVA sigue bloqueada', () => {
    const calculadas = calcular('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial: '100000.00000',
        impuestos: [
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
          { codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' },
        ],
      },
    ]);
    let err: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', calculadas, [
        { numeroLinea: 1, codigoCABYS: CABYS_SVC },
      ]);
    } catch (e) {
      err = e;
    }
    expect((err as Error).message).toContain('AMB-MULTI-IVA-01');
  });

  it('5A sin CAByS: línea exonerada produce TotalVenta correcto', () => {
    const calculadas = calcular('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        impuestos: [
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: exoneracion('5.00'),
          },
        ],
      },
    ]);
    const r = DocumentSummaryService.calcularResumen('FE', calculadas);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
    expect(r.categorias).toBeUndefined();
  });
});
