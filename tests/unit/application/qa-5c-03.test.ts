/**
 * QA-5C-03 — Consistencia fiscal de ResumenFactura
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 *
 * Hallazgo: En modalidad 5C, el redondeo independiente de campos de categorías
 * exoneradas puede producir TotalVenta > Σ MontoTotal, violando la identidad
 * normativa TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53).
 *
 * Decisión: Alternativa D — bloqueo preventivo selectivo (R-5C-TVENTA-NETA-INCONSISTENTE).
 * Condición: TotalVenta − TotalDescuentos ≠ Σ SubTotal (comparación exacta con Decimal).
 * No afecta: 5A, 5B, Fase 1, escenarios 5C sin inconsistencia.
 *
 * Valores esperados calculados independientemente con decimal.js (precisión 40 dígitos).
 */
import { Decimal } from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { NormativePendingValidationError } from '../../../src/domain/errors/domain.error.js';
import type { LineaConCABYS } from '../../../src/domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';
import { handler } from '../../../src/infrastructure/http/calculator.js';

async function post(
  path: string,
  body: unknown,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const res = await handler({
    routeKey: `POST ${path}`,
    rawPath: path,
    requestContext: { requestId: 'qa-test', http: { method: 'POST', path } },
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    isBase64Encoded: false,
  });
  return { statusCode: res.statusCode, body: JSON.parse(res.body) as Record<string, unknown> };
}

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

function exo(tarifaExonerada: string): Record<string, unknown> {
  return {
    tipoDocumentoEX1: '01',
    numeroDocumento: 'EXO-QA03',
    nombreInstitucion: 'MI',
    fechaEmisionEX: '2025-01-01',
    tarifaExonerada,
  };
}

function verificarIdentidades(r: ReturnType<typeof DocumentSummaryService.calcularResumen>): void {
  const tv = new Decimal(r.totalVenta.toFixedString());
  const tvn = new Decimal(r.totalVentaNeta.toFixedString());
  const td = r.totalDescuentos ? new Decimal(r.totalDescuentos.toFixedString()) : new Decimal(0);
  const ti = r.totalImpuesto ? new Decimal(r.totalImpuesto.toFixedString()) : new Decimal(0);
  const tc = new Decimal(r.totalComprobante.toFixedString());
  expect(tv.minus(td).toFixed(5)).toBe(tvn.toFixed(5));
  expect(tvn.plus(ti).toFixed(5)).toBe(tc.toFixed(5));
}

// ─── QA-5C-03-A: Reproducción de la inconsistencia ──────────────────────────
// MT=100000.00001, IVA 4%, TarifaExo=2%, pct=0.5
// TotalVenta=200000.00004 ≠ Σ MontoTotal=200000.00002 → BLOQUEADO
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03-A — Reproducción: inconsistencia TotalVentaNeta en 5C', () => {
  const lineasA = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00001',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.00',
      precioUnitario: '100000.00001',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
  ];
  const cabysA: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_MER },
  ];

  it('Fase 1 produce MontoTotal=100000.00001 por línea', () => {
    const r = calcular('FE', lineasA);
    expect((r[0] as LineCalculationResult).montoTotal.toFixedString()).toBe('100000.00001');
    expect((r[1] as LineCalculationResult).montoTotal.toFixedString()).toBe('100000.00001');
  });

  it('5C lanza NormativePendingValidationError', () => {
    expect(() => resumen('FE', lineasA, cabysA)).toThrow(NormativePendingValidationError);
  });

  it('el mensaje menciona la identidad normativa del Anexo 1 pág. 53', () => {
    let caught: unknown;
    try {
      resumen('FE', lineasA, cabysA);
    } catch (e) {
      caught = e;
    }
    expect((caught as Error).message).toContain('TotalVentaNeta = TotalVenta');
  });

  it('el error incluye ambiguityId = AMB-5C-01', () => {
    let caught: unknown;
    try {
      resumen('FE', lineasA, cabysA);
    } catch (e) {
      caught = e;
    }
    type E = { detalles?: Array<{ referenciaNormativa?: { ambiguityId?: string } }> };
    expect((caught as E).detalles?.[0]?.referenciaNormativa?.ambiguityId).toBe('AMB-5C-01');
  });

  it('modalidad 5A no es bloqueada: TotalVenta=200000.00002', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineasA));
    expect(r.totalVenta.toFixedString()).toBe('200000.00002');
    expect(r.totalVentaNeta.toFixedString()).toBe('200000.00002');
    expect(r.totalComprobante.toFixedString()).toBe('204000.00002');
  });

  it('5A: identidades normativas satisfechas', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineasA));
    verificarIdentidades(r);
  });
});

// ─── Escenario 1: Una categoría parcialmente exonerada, sin inconsistencia ───
// MT=100000.00000, IVA 13%, TarifaExo=5%
// pct=5000/13000=0.38461..., TotalServExo=38461.53846, TotalServGrav=61538.46154
// Suma=100000.00000=MT → identidad satisfecha
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 1: una categoría parcialmente exonerada', () => {
  const lineas1 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
  ];
  const cabys1: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas1, cabys1)).not.toThrow();
  });

  it('TotalServExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas1, cabys1).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });

  it('TotalServGravados = 61538.46154', () => {
    expect(resumen('FE', lineas1, cabys1).categorias?.totalServGravados?.toFixedString()).toBe(
      '61538.46154',
    );
  });

  it('TotalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas1, cabys1).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas1, cabys1));
  });

  it('TotalVenta = TotalGravado + TotalExonerado', () => {
    const r = resumen('FE', lineas1, cabys1);
    const tv = new Decimal(r.totalVenta.toFixedString());
    const grav = new Decimal(r.categorias?.totalGravado?.toFixedString() ?? '0');
    const exon = new Decimal(r.categorias?.totalExonerado?.toFixedString() ?? '0');
    expect(grav.plus(exon).toFixed(5)).toBe(tv.toFixed(5));
  });
});

// ─── Escenario 2: Proporción exactamente 0.5, MT exacto (sin inconsistencia) ─
// MT=100000.00000, IVA 4%, TarifaExo=2%, pct=0.5
// TotalServExo=50000.00000, TotalServGrav=50000.00000 → sin inconsistencia
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 2: proporción exactamente 0.5, MT exacto', () => {
  const lineas2 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
  ];
  const cabys2: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error (pct=0.5 con MT exacto no produce inconsistencia)', () => {
    expect(() => resumen('FE', lineas2, cabys2)).not.toThrow();
  });

  it('TotalServExonerado = 50000.00000', () => {
    expect(resumen('FE', lineas2, cabys2).categorias?.totalServExonerado?.toFixedString()).toBe(
      '50000.00000',
    );
  });

  it('TotalServGravados = 50000.00000', () => {
    expect(resumen('FE', lineas2, cabys2).categorias?.totalServGravados?.toFixedString()).toBe(
      '50000.00000',
    );
  });

  it('TotalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas2, cabys2).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas2, cabys2));
  });
});

// ─── Escenario 3: Cociente periódico, sin inconsistencia ─────────────────────
// MT=300000.00000, IVA 13%, TarifaExo=4%
// pct=12000/39000=4/13=0.307692..., TotalServExo=92307.69231, TotalServGrav=207692.30769
// Suma=300000.00000=MT → identidad satisfecha
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 3: cociente periódico', () => {
  const lineas3 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '300000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('4.00') },
      ],
    },
  ];
  const cabys3: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas3, cabys3)).not.toThrow();
  });

  it('TotalServExonerado = 92307.69231', () => {
    expect(resumen('FE', lineas3, cabys3).categorias?.totalServExonerado?.toFixedString()).toBe(
      '92307.69231',
    );
  });

  it('TotalServGravados = 207692.30769', () => {
    expect(resumen('FE', lineas3, cabys3).categorias?.totalServGravados?.toFixedString()).toBe(
      '207692.30769',
    );
  });

  it('TotalVenta = 300000.00000', () => {
    expect(resumen('FE', lineas3, cabys3).totalVenta.toFixedString()).toBe('300000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas3, cabys3));
  });
});

// ─── Escenario 4: Importes con dos decimales, sin inconsistencia ──────────────
// MT=100000.00, IVA 13%, TarifaExo=5%
// pct=5000/13000, TotalServExo=38461.53846, TotalServGrav=61538.46154
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 4: importes con dos decimales', () => {
  const lineas4 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
  ];
  const cabys4: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas4, cabys4)).not.toThrow();
  });

  it('TotalServExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas4, cabys4).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });

  it('TotalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas4, cabys4).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas4, cabys4));
  });
});

// ─── Escenario 5: Exoneración total (pct=1), sin inconsistencia ──────────────
// MT=100000.00000, IVA 13%, TarifaExo=13%
// pct=1, TotalServExo=100000.00000, TotalServGrav=0.00000
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 5: exoneración total', () => {
  const lineas5 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('13.00') },
      ],
    },
  ];
  const cabys5: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas5, cabys5)).not.toThrow();
  });

  it('TotalServExonerado = 100000.00000', () => {
    expect(resumen('FE', lineas5, cabys5).categorias?.totalServExonerado?.toFixedString()).toBe(
      '100000.00000',
    );
  });

  it('TotalServGravados = 0.00000', () => {
    expect(resumen('FE', lineas5, cabys5).categorias?.totalServGravados?.toFixedString()).toBe(
      '0.00000',
    );
  });

  it('TotalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas5, cabys5).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas5, cabys5));
  });
});

// ─── Escenario 6: Exoneración con descuento comercial, sin inconsistencia ────
// MT=100000.00000, Desc=5000.00000, SubTotal=95000.00000
// IVA 13%, TarifaExo=5%
// pct=4750/12350=0.38461..., TotalServExo=38461.53846, TotalServGrav=61538.46154
// TotalVenta=100000.00000, TotalDescuentos=5000.00000
// TotalVentaNeta=95000.00000 = TotalVenta − TotalDescuentos → identidad satisfecha
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 6: exoneración con descuento comercial', () => {
  const lineas6 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      descuentos: [{ codigoDescuento: '04', montoDescuento: '5000.00000' }],
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
  ];
  const cabys6: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas6, cabys6)).not.toThrow();
  });

  it('TotalServExonerado = 38461.53846 (base = MontoTotal, no SubTotal)', () => {
    expect(resumen('FE', lineas6, cabys6).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });

  it('TotalVenta = 100000.00000', () => {
    expect(resumen('FE', lineas6, cabys6).totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalDescuentos = 5000.00000', () => {
    expect(resumen('FE', lineas6, cabys6).totalDescuentos?.toFixedString()).toBe('5000.00000');
  });

  it('TotalVentaNeta = 95000.00000', () => {
    expect(resumen('FE', lineas6, cabys6).totalVentaNeta.toFixedString()).toBe('95000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas6, cabys6));
  });
});

// ─── Escenario 7: Múltiples líneas exoneradas, sin inconsistencia ─────────────
// 3 líneas SVC, MT=100000.00000 cada una, IVA 13%, TarifaExo=5%
// pct=5000/13000, TotalServExo=3×38461.53846=115384.61538
// TotalServGrav=3×61538.46154=184615.38462
// TotalVenta=300000.00000 → identidad satisfecha
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 7: múltiples líneas exoneradas', () => {
  const lineas7 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
    {
      numeroLinea: 3,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
  ];
  const cabys7: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_SVC },
    { numeroLinea: 3, codigoCABYS: CABYS_SVC },
  ];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas7, cabys7)).not.toThrow();
  });

  it('TotalServExonerado = 115384.61538', () => {
    expect(resumen('FE', lineas7, cabys7).categorias?.totalServExonerado?.toFixedString()).toBe(
      '115384.61538',
    );
  });

  it('TotalServGravados = 184615.38462', () => {
    expect(resumen('FE', lineas7, cabys7).categorias?.totalServGravados?.toFixedString()).toBe(
      '184615.38462',
    );
  });

  it('TotalVenta = 300000.00000', () => {
    expect(resumen('FE', lineas7, cabys7).totalVenta.toFixedString()).toBe('300000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas7, cabys7));
  });
});

// ─── Escenario 8: Servicios y mercancías independientes, sin inconsistencia ───
// SVC: MT=100000.00000, IVA 13%, TarifaExo=5% → pct=5000/13000
// MER: MT=200000.00000, IVA 4%, TarifaExo=2% → pct=4000/8000=0.5
// TotalVenta=300000.00000 → identidad satisfecha
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 8: servicios y mercancías independientes', () => {
  const lineas8 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
      ],
    },
    {
      numeroLinea: 2,
      cantidad: '1.00',
      precioUnitario: '200000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
  ];
  const cabys8: LineaConCABYS[] = [
    { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    { numeroLinea: 2, codigoCABYS: CABYS_MER },
  ];

  it('5C calcula sin error', () => {
    expect(() => resumen('FE', lineas8, cabys8)).not.toThrow();
  });

  it('TotalServExonerado = 38461.53846', () => {
    expect(resumen('FE', lineas8, cabys8).categorias?.totalServExonerado?.toFixedString()).toBe(
      '38461.53846',
    );
  });

  it('TotalMercExonerada = 100000.00000 (pct=0.5, MT=200000.00000)', () => {
    expect(resumen('FE', lineas8, cabys8).categorias?.totalMercExonerada?.toFixedString()).toBe(
      '100000.00000',
    );
  });

  it('TotalVenta = 300000.00000', () => {
    expect(resumen('FE', lineas8, cabys8).totalVenta.toFixedString()).toBe('300000.00000');
  });

  it('identidades normativas satisfechas', () => {
    verificarIdentidades(resumen('FE', lineas8, cabys8));
  });
});

// ─── Escenario 9: Inconsistencia con una sola categoría (SVC) ────────────────
// MT=100000.00001, IVA 4%, TarifaExo=2%, pct=0.5
// TotalVenta=100000.00002 ≠ Σ MontoTotal=100000.00001 → BLOQUEADO
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 9: inconsistencia con una sola categoría SVC', () => {
  const lineas9 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00001',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
  ];

  it('5C SVC lanza NormativePendingValidationError', () => {
    expect(() => resumen('FE', lineas9, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }])).toThrow(
      NormativePendingValidationError,
    );
  });

  it('5C MER lanza NormativePendingValidationError', () => {
    expect(() => resumen('FE', lineas9, [{ numeroLinea: 1, codigoCABYS: CABYS_MER }])).toThrow(
      NormativePendingValidationError,
    );
  });

  it('5A no es bloqueada: TotalVenta=100000.00001', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas9));
    expect(r.totalVenta.toFixedString()).toBe('100000.00001');
    verificarIdentidades(r);
  });
});

// ─── Escenario 10: Inconsistencia con MT=100000.00003, pct=0.5 ───────────────
// round5(0.5 × 100000.00003) = round5(50000.000015) = 50000.00002
// Suma = 100000.00004 ≠ MT=100000.00003 → BLOQUEADO
// ─────────────────────────────────────────────────────────────────────────────

describe('QA-5C-03 — Escenario 10: inconsistencia con MT=100000.00003', () => {
  const lineas10 = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00003',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
      ],
    },
  ];

  it('5C lanza NormativePendingValidationError', () => {
    expect(() => resumen('FE', lineas10, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }])).toThrow(
      NormativePendingValidationError,
    );
  });

  it('5A no es bloqueada: TotalVenta=100000.00003', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas10));
    expect(r.totalVenta.toFixedString()).toBe('100000.00003');
    verificarIdentidades(r);
  });
});

// ─── Identidades documentales: verificación sistemática ──────────────────────

describe('QA-5C-03 — Identidades documentales: TotalVenta = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto', () => {
  it('5C con solo exoneradas: TotalVenta = TotalGravado + TotalExonerado', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00000',
          impuestos: [
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
          ],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    const tv = new Decimal(r.totalVenta.toFixedString());
    const grav = new Decimal(r.categorias?.totalGravado?.toFixedString() ?? '0');
    const exon = new Decimal(r.categorias?.totalExonerado?.toFixedString() ?? '0');
    expect(grav.plus(exon).toFixed(5)).toBe(tv.toFixed(5));
  });

  it('5B con gravadas y exentas: TotalVenta = TotalGravado + TotalExento', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '60000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
          numeroLinea: 2,
          cantidad: '1.00',
          precioUnitario: '40000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
      [
        { numeroLinea: 1, codigoCABYS: CABYS_SVC },
        { numeroLinea: 2, codigoCABYS: CABYS_SVC },
      ],
    );
    const tv = new Decimal(r.totalVenta.toFixedString());
    const grav = new Decimal(r.categorias?.totalGravado?.toFixedString() ?? '0');
    const exento = new Decimal(r.categorias?.totalExento?.toFixedString() ?? '0');
    expect(grav.plus(exento).toFixed(5)).toBe(tv.toFixed(5));
    verificarIdentidades(r);
  });

  it('TotalVentaNeta = TotalVenta − TotalDescuentos (con descuento, 5C)', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00000',
          descuentos: [{ codigoDescuento: '04', montoDescuento: '5000.00000' }],
          impuestos: [
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
          ],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    verificarIdentidades(r);
    expect(r.totalVentaNeta.toFixedString()).toBe('95000.00000');
  });

  it('TotalComprobante = TotalVentaNeta + TotalImpuesto (5C sin OtrosCargos)', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00000',
          impuestos: [
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
          ],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    const tvn = new Decimal(r.totalVentaNeta.toFixedString());
    const ti = new Decimal(r.totalImpuesto?.toFixedString() ?? '0');
    const tc = new Decimal(r.totalComprobante.toFixedString());
    expect(tvn.plus(ti).toFixed(5)).toBe(tc.toFixed(5));
  });

  it('TotalImpuesto = Σ ImpuestoNeto (5C)', () => {
    const lineas = calcular('FE', [
      {
        numeroLinea: 1,
        cantidad: '1.00',
        precioUnitario: '100000.00000',
        impuestos: [
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
        ],
      },
    ]);
    const r = DocumentSummaryService.calcularResumen('FE', lineas, [
      { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    ]);
    const sumaImpNeto = lineas.reduce((acc, l) => {
      return acc.plus(new Decimal(l.impuestoNeto?.toFixedString() ?? '0'));
    }, new Decimal(0));
    expect(r.totalImpuesto?.toFixedString()).toBe(sumaImpNeto.toDecimalPlaces(5).toFixed(5));
  });
});

// ─── Bloqueos existentes preservados ─────────────────────────────────────────

describe('QA-5C-03 — Regresiones: bloqueos existentes preservados', () => {
  it('AMB-5C-01 mixta: sigue bloqueada', () => {
    expect(() =>
      resumen(
        'FE',
        [
          {
            numeroLinea: 1,
            cantidad: '1.00',
            precioUnitario: '100000.00000',
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
            ],
          },
          {
            numeroLinea: 2,
            cantidad: '1.00',
            precioUnitario: '100000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
        [
          { numeroLinea: 1, codigoCABYS: CABYS_SVC },
          { numeroLinea: 2, codigoCABYS: CABYS_SVC },
        ],
      ),
    ).toThrow(NormativePendingValidationError);
  });

  it('AMB-SIN-IVA-01: sigue bloqueada', () => {
    expect(() =>
      resumen(
        'FE',
        [
          {
            numeroLinea: 1,
            cantidad: '10',
            precioUnitario: '100',
            impuestos: [
              {
                codigo: '03',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '100.00',
                  impuestoUnidad: '1.00000',
                },
              },
            ],
          },
        ],
        [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
      ),
    ).toThrow(NormativePendingValidationError);
  });

  it('AMB-MULTI-IVA-01: sigue bloqueada', () => {
    expect(() =>
      resumen(
        'FE',
        [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            baseImponibleEspecial: '800',
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
              { codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' },
            ],
          },
        ],
        [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
      ),
    ).toThrow(NormativePendingValidationError);
  });

  it('denominador cero SVC: sigue bloqueado', () => {
    expect(() =>
      resumen(
        'FE',
        [
          {
            numeroLinea: 1,
            cantidad: '1.00',
            precioUnitario: '0.00001',
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
            ],
          },
        ],
        [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
      ),
    ).toThrow(NormativePendingValidationError);
  });

  it('IVA exonerado + específico: sigue bloqueado', () => {
    expect(() =>
      resumen(
        'FE',
        [
          {
            numeroLinea: 1,
            cantidad: '1.00',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '06',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '20.00',
                  impuestoUnidad: '2.50000',
                },
              },
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exo('5.00') },
            ],
          },
        ],
        [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
      ),
    ).toThrow(NormativePendingValidationError);
  });

  it('5B gravado estándar: no afectado', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
    verificarIdentidades(r);
  });

  it('5A con líneas exoneradas: no afectado', () => {
    const r = DocumentSummaryService.calcularResumen(
      'FE',
      calcular('FE', [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00001',
          impuestos: [
            { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exo('2.00') },
          ],
        },
      ]),
    );
    expect(r.totalVenta.toFixedString()).toBe('100000.00001');
    verificarIdentidades(r);
  });
});

// ─── HTTP: contrato del nuevo bloqueo ────────────────────────────────────────

describe('QA-5C-03 — HTTP: R-5C-TVENTA-NETA-INCONSISTENTE → 422', () => {
  const payloadInconsistente = {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.00',
        precioUnitario: '100000.00001',
        impuestos: [
          {
            codigo: '01',
            codigoTarifaIVA: '04',
            tarifa: '4.00',
            exoneracion: {
              tipoDocumentoEX1: '01',
              numeroDocumento: 'EXO-QA03',
              nombreInstitucion: 'MI',
              fechaEmisionEX: '2025-01-01',
              tarifaExonerada: '2.00',
            },
          },
        ],
      },
      {
        numeroLinea: 2,
        cantidad: '1.00',
        precioUnitario: '100000.00001',
        impuestos: [
          {
            codigo: '01',
            codigoTarifaIVA: '04',
            tarifa: '4.00',
            exoneracion: {
              tipoDocumentoEX1: '01',
              numeroDocumento: 'EXO-QA03',
              nombreInstitucion: 'MI',
              fechaEmisionEX: '2025-01-01',
              tarifaExonerada: '2.00',
            },
          },
        ],
      },
    ],
    lineasConCABYS: [
      { numeroLinea: 1, codigoCABYS: '9000000000000' },
      { numeroLinea: 2, codigoCABYS: '0000000000000' },
    ],
  };

  it('retorna 422 UNPROCESSABLE_REQUEST', async () => {
    const res = await post('/v1/calculos/documento', payloadInconsistente);
    expect(res.statusCode).toBe(422);
    expect(res.body['error']).toBe('UNPROCESSABLE_REQUEST');
  });

  it('incluye ambiguityId = AMB-5C-01', async () => {
    const res = await post('/v1/calculos/documento', payloadInconsistente);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('el mensaje menciona la identidad normativa', async () => {
    const res = await post('/v1/calculos/documento', payloadInconsistente);
    expect(res.body['message']).toContain('TotalVentaNeta');
  });

  it('no devuelve resumen exitoso', async () => {
    const res = await post('/v1/calculos/documento', payloadInconsistente);
    expect('resumen' in res.body).toBe(false);
  });

  it('modalidad 5A (sin lineasConCABYS) retorna 200', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payloadInconsistente.lineas,
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('200000.00002');
  });

  it('Fase 1 sola retorna 200 — no bloqueado', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payloadInconsistente.lineas,
    });
    expect(res.statusCode).toBe(200);
  });

  it('5C sin inconsistencia retorna 200', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.00',
          precioUnitario: '100000.00000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '01',
                numeroDocumento: 'EXO-QA03',
                nombreInstitucion: 'MI',
                fechaEmisionEX: '2025-01-01',
                tarifaExonerada: '5.00',
              },
            },
          ],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect((resumen['categorias'] as Record<string, unknown>)['totalServExonerado']).toBe(
      '38461.53846',
    );
  });
});

// ─── Ajuste A — Prueba de regresión: proporción del 25 % ─────────────────────
//
// Escenario: PrecioUnitario=100000.00002, IVA 4%, TarifaExonerada=1%
//   MontoTotal = 100000.00002
//   MontoIVA   = round5(100000.00002 × 0.04) = 4000.00000
//   MontoExo   = round5(100000.00002 × 0.01) = 1000.00000
//   pct        = 1000/4000 = 0.25 (exacto)
//   TotalServExonerado = round5(0.25 × 100000.00002) = round5(25000.000005) = 25000.00001
//   TotalServGravados  = round5(0.75 × 100000.00002) = round5(75000.000015) = 75000.00002
//   TotalVenta = 25000.00001 + 75000.00002 = 100000.00003
//   Σ MontoTotal = 100000.00002
//   Diferencia = +0.00001
//   TotalVenta − TotalDescuentos = 100000.00003 ≠ Σ SubTotal = 100000.00002
//   → BLOQUEADO por R-5C-TVENTA-NETA-INCONSISTENTE
//
// Valores calculados independientemente con decimal.js (precisión 40 dígitos).
// ─────────────────────────────────────────────────────────────────────────────

describe('Ajuste A — Regresión: proporción del 25 % (pct=0.25, MT=100000.00002)', () => {
  const lineasAjusteA = [
    {
      numeroLinea: 1,
      cantidad: '1.00',
      precioUnitario: '100000.00002',
      impuestos: [
        {
          codigo: '01',
          codigoTarifaIVA: '04',
          tarifa: '4.00',
          exoneracion: {
            tipoDocumentoEX1: '01',
            numeroDocumento: 'EXO-ADJ-A',
            nombreInstitucion: 'MI',
            fechaEmisionEX: '2025-01-01',
            tarifaExonerada: '1.00',
          },
        },
      ],
    },
  ];

  it('Fase 1: MontoTotal=100000.00002, MontoIVA=4000.00000, MontoExo=1000.00000', () => {
    const r = calcular('FE', lineasAjusteA);
    const l = r[0] as LineCalculationResult;
    expect(l.montoTotal.toFixedString()).toBe('100000.00002');
    expect(l.impuestos[0]?.monto.toFixedString()).toBe('4000.00000');
    expect(l.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('1000.00000');
  });

  it('pct=0.25: TotalServExonerado esperado = 25000.00001 (verificado con Decimal)', () => {
    // round5(0.25 × 100000.00002) = round5(25000.000005) = 25000.00001
    const mt = new Decimal('100000.00002');
    const pct = new Decimal('0.25');
    const exo = pct.times(mt).toDecimalPlaces(5);
    expect(exo.toFixed(5)).toBe('25000.00001');
  });

  it('pct=0.25: TotalServGravados esperado = 75000.00002 (verificado con Decimal)', () => {
    // round5(0.75 × 100000.00002) = round5(75000.000015) = 75000.00002
    const mt = new Decimal('100000.00002');
    const pct = new Decimal('0.25');
    const grav = new Decimal(1).minus(pct).times(mt).toDecimalPlaces(5);
    expect(grav.toFixed(5)).toBe('75000.00002');
  });

  it('TotalVenta esperado = 100000.00003 ≠ Σ MontoTotal = 100000.00002 (inconsistencia)', () => {
    const mt = new Decimal('100000.00002');
    const pct = new Decimal('0.25');
    const exo = pct.times(mt).toDecimalPlaces(5);
    const grav = new Decimal(1).minus(pct).times(mt).toDecimalPlaces(5);
    const tv = exo.plus(grav).toDecimalPlaces(5);
    expect(tv.toFixed(5)).toBe('100000.00003');
    expect(tv.equals(mt)).toBe(false);
  });

  it('5C lanza NormativePendingValidationError (R-5C-TVENTA-NETA-INCONSISTENTE)', () => {
    expect(() =>
      resumen('FE', lineasAjusteA, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
    ).toThrow(NormativePendingValidationError);
  });

  it('el error incluye ambiguityId = AMB-5C-01', () => {
    let caught: unknown;
    try {
      resumen('FE', lineasAjusteA, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]);
    } catch (e) {
      caught = e;
    }
    type E = { detalles?: Array<{ referenciaNormativa?: { ambiguityId?: string } }> };
    expect((caught as E).detalles?.[0]?.referenciaNormativa?.ambiguityId).toBe('AMB-5C-01');
  });

  it('5A no es bloqueada: TotalVenta=100000.00002, identidades satisfechas', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineasAjusteA));
    expect(r.totalVenta.toFixedString()).toBe('100000.00002');
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00002');
    verificarIdentidades(r);
  });

  it('HTTP 5C retorna 422 con ambiguityId = AMB-5C-01', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: lineasAjusteA,
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('HTTP 5A retorna 200 con TotalVenta=100000.00002', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: lineasAjusteA,
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('100000.00002');
  });
});
