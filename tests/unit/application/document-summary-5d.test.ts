/**
 * Pruebas de integración — Incremento 5D: OtrosCargos y TotalIVADevuelto
 *
 * Valores esperados calculados de forma independiente del algoritmo.
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 *
 * Fundamento normativo:
 *   OtrosCargos {0,15}: Anexo 1 v4.4, págs. 47–49, Nota 16 pág. 80.
 *   TotalOtrosCargos = Σ MontoCargo: pág. 54.
 *   TotalComprobante = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos: pág. 56.
 *   TotalIVADevuelto: PENDIENTE (AMB-5D-01) — siempre undefined.
 *   OtrosCargos Condición 4 en REP: pág. 47.
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';

function calcularLineas(
  tipoDocumento: string,
  lineas: unknown[],
): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

function resumenConCargos(
  tipoDocumento: string,
  lineas: unknown[],
  otrosCargos?: unknown[],
): ReturnType<typeof DocumentSummaryService.calcularResumen> {
  const calculadas = calcularLineas(tipoDocumento, lineas);
  return DocumentSummaryService.calcularResumen(
    tipoDocumento,
    calculadas,
    undefined,
    otrosCargos as never,
  );
}

const lineaFE = {
  numeroLinea: 1,
  cantidad: '1.000',
  precioUnitario: '100000.00000',
  impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
};

// ---------------------------------------------------------------------------
// Suite 1 — Documento sin OtrosCargos: comportamiento 5A sin cambios
// TotalVenta=100000, TotalImpuesto=13000, TotalComprobante=113000
// TotalOtrosCargos=undefined, TotalIVADevuelto=undefined
// ---------------------------------------------------------------------------
describe('Suite 1 — Sin OtrosCargos: comportamiento 5A preservado', () => {
  it('TotalOtrosCargos = undefined cuando no se proveen cargos', () => {
    const r = resumenConCargos('FE', [lineaFE]);
    expect(r.totalOtrosCargos).toBeUndefined();
  });

  it('TotalIVADevuelto = undefined (AMB-5D-01 pendiente)', () => {
    const r = resumenConCargos('FE', [lineaFE]);
    expect(r.totalIVADevuelto).toBeUndefined();
  });

  it('TotalComprobante = 113000.00000 (sin cargos, igual que 5A)', () => {
    const r = resumenConCargos('FE', [lineaFE]);
    expect(r.totalComprobante.toFixedString()).toBe('113000.00000');
  });

  it('TotalVenta = 100000.00000 (sin cambios)', () => {
    const r = resumenConCargos('FE', [lineaFE]);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 2 — Un cargo válido (código 01 — Contribución parafiscal)
// Valores esperados (independientes):
//   TotalVentaNeta = 100000, TotalImpuesto = 13000
//   MontoCargo = 5000
//   TotalOtrosCargos = 5000.00000
//   TotalComprobante = 100000 + 13000 + 5000 = 118000.00000
// ---------------------------------------------------------------------------
describe('Suite 2 — Un cargo válido (código 01)', () => {
  const cargo = {
    tipoDocumentoOC: '01',
    detalle: 'Contribución parafiscal FODESAF',
    montoCargo: '5000.00000',
  };

  it('TotalOtrosCargos = 5000.00000', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('5000.00000');
  });

  it('TotalComprobante = 118000.00000 (TotalVentaNeta + TotalImpuesto + TotalOtrosCargos)', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalComprobante.toFixedString()).toBe('118000.00000');
  });

  it('TotalVenta no cambia con cargos (100000.00000)', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalVentaNeta no cambia con cargos (100000.00000)', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto no cambia con cargos (13000.00000)', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalImpuesto?.toFixedString()).toBe('13000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 3 — Múltiples cargos
// Valores esperados:
//   Cargo 1: MontoCargo = 5000 (código 01)
//   Cargo 2: MontoCargo = 3500.50000 (código 06 — Impuesto de servicio 10%)
//   Cargo 3: MontoCargo = 1200.75000 (código 09 — Multas)
//   TotalOtrosCargos = 5000 + 3500.50 + 1200.75 = 9701.25000
//   TotalComprobante = 100000 + 13000 + 9701.25 = 122701.25000
// ---------------------------------------------------------------------------
describe('Suite 3 — Múltiples cargos', () => {
  const cargos = [
    { tipoDocumentoOC: '01', detalle: 'Contribución parafiscal', montoCargo: '5000.00000' },
    { tipoDocumentoOC: '06', detalle: 'Impuesto de servicio 10%', montoCargo: '3500.50000' },
    { tipoDocumentoOC: '09', detalle: 'Penalización por incumplimiento', montoCargo: '1200.75000' },
  ];

  it('TotalOtrosCargos = 9701.25000 (suma de 3 cargos)', () => {
    const r = resumenConCargos('FE', [lineaFE], cargos);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('9701.25000');
  });

  it('TotalComprobante = 122701.25000', () => {
    const r = resumenConCargos('FE', [lineaFE], cargos);
    expect(r.totalComprobante.toFixedString()).toBe('122701.25000');
  });

  it('invariante: TotalComprobante = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos', () => {
    const r = resumenConCargos('FE', [lineaFE], cargos);
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    const imp = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const cargosTotal = parseFloat(r.totalOtrosCargos?.toFixedString() ?? '0');
    const comp = parseFloat(r.totalComprobante.toFixedString());
    expect(neta + imp + cargosTotal).toBeCloseTo(comp, 5);
  });
});

// ---------------------------------------------------------------------------
// Suite 4 — Códigos de cargo diferentes (todos los códigos válidos)
// ---------------------------------------------------------------------------
describe('Suite 4 — Todos los códigos de cargo válidos', () => {
  const codigos = ['01', '02', '03', '05', '06', '07', '08', '09', '10'] as const;

  for (const codigo of codigos) {
    it(`código ${codigo} es aceptado`, () => {
      const cargo = {
        tipoDocumentoOC: codigo,
        detalle: `Cargo código ${codigo}`,
        montoCargo: '1000.00000',
      };
      expect(() => resumenConCargos('FE', [lineaFE], [cargo])).not.toThrow();
    });
  }

  it('código 99 con tipoDocumentoOTROS es aceptado', () => {
    const cargo = {
      tipoDocumentoOC: '99',
      tipoDocumentoOTROS: 'Cargo especial de prueba',
      detalle: 'Cargo otros',
      montoCargo: '500.00000',
    };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 5 — Código 04 (Cobro de un tercero) con identificacionTercero
// ---------------------------------------------------------------------------
describe('Suite 5 — Código 04 con identificacionTercero', () => {
  const cargoTercero = {
    tipoDocumentoOC: '04',
    identificacionTercero: { tipo: '01', numero: '123456789' },
    nombreTercero: 'Empresa Tercera S.A.',
    detalle: 'Cobro por servicios de tercero',
    montoCargo: '25000.00000',
  };

  it('cargo código 04 con tercero completo es aceptado', () => {
    expect(() => resumenConCargos('FE', [lineaFE], [cargoTercero])).not.toThrow();
  });

  it('TotalOtrosCargos = 25000.00000', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargoTercero]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('25000.00000');
  });

  it('TotalComprobante = 138000.00000 (100000 + 13000 + 25000)', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargoTercero]);
    expect(r.totalComprobante.toFixedString()).toBe('138000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 6 — Validaciones: campos obligatorios faltantes
// ---------------------------------------------------------------------------
describe('Suite 6 — Campos obligatorios faltantes', () => {
  it('lanza ZodError cuando falta tipoDocumentoOC', () => {
    const cargo = { detalle: 'Sin tipo', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando falta detalle', () => {
    const cargo = { tipoDocumentoOC: '01', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando falta montoCargo', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'Sin monto' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando código 99 no tiene tipoDocumentoOTROS', () => {
    const cargo = {
      tipoDocumentoOC: '99',
      detalle: 'Cargo sin descripción',
      montoCargo: '1000.00000',
    };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando código 04 no tiene identificacionTercero', () => {
    const cargo = {
      tipoDocumentoOC: '04',
      nombreTercero: 'Empresa S.A.',
      detalle: 'Sin identificacion',
      montoCargo: '1000.00000',
    };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando código 04 no tiene nombreTercero', () => {
    const cargo = {
      tipoDocumentoOC: '04',
      identificacionTercero: { tipo: '01', numero: '123456789' },
      detalle: 'Sin nombre tercero',
      montoCargo: '1000.00000',
    };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 7 — Importes inválidos
// ---------------------------------------------------------------------------
describe('Suite 7 — Importes inválidos', () => {
  it('lanza ZodError cuando montoCargo = 0', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'Monto cero', montoCargo: '0.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando montoCargo es negativo', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'Monto negativo', montoCargo: '-100.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('lanza ZodError cuando tipoDocumentoOC es inválido', () => {
    const cargo = { tipoDocumentoOC: '11', detalle: 'Código inválido', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 8 — Importes decimales
// Valores esperados:
//   MontoCargo = 1234.56789
//   TotalOtrosCargos = 1234.56789
//   TotalComprobante = 100000 + 13000 + 1234.56789 = 114234.56789
// ---------------------------------------------------------------------------
describe('Suite 8 — Importes decimales', () => {
  const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo decimal', montoCargo: '1234.56789' };

  it('TotalOtrosCargos = 1234.56789', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('1234.56789');
  });

  it('TotalComprobante = 114234.56789', () => {
    const r = resumenConCargos('FE', [lineaFE], [cargo]);
    expect(r.totalComprobante.toFixedString()).toBe('114234.56789');
  });
});

// ---------------------------------------------------------------------------
// Suite 9 — Documento con descuentos y OtrosCargos
// Valores esperados:
//   precioUnitario=100000, descuento=10000
//   TotalVenta=100000, TotalDescuentos=10000, TotalVentaNeta=90000
//   TotalImpuesto = 90000 × 0.13 = 11700
//   MontoCargo = 5000
//   TotalOtrosCargos = 5000
//   TotalComprobante = 90000 + 11700 + 5000 = 106700.00000
// ---------------------------------------------------------------------------
describe('Suite 9 — Documento con descuentos y OtrosCargos', () => {
  const lineaConDescuento = {
    numeroLinea: 1,
    cantidad: '1.000',
    precioUnitario: '100000.00000',
    descuentos: [{ montoDescuento: '10000.00000', codigoDescuento: '04' }],
    impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
  };
  const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo parafiscal', montoCargo: '5000.00000' };

  it('TotalVentaNeta = 90000.00000 (con descuento)', () => {
    const r = resumenConCargos('FE', [lineaConDescuento], [cargo]);
    expect(r.totalVentaNeta.toFixedString()).toBe('90000.00000');
  });

  it('TotalOtrosCargos = 5000.00000', () => {
    const r = resumenConCargos('FE', [lineaConDescuento], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('5000.00000');
  });

  it('TotalComprobante = 106700.00000', () => {
    const r = resumenConCargos('FE', [lineaConDescuento], [cargo]);
    expect(r.totalComprobante.toFixedString()).toBe('106700.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 10 — Documento con múltiples impuestos y OtrosCargos
// Valores esperados:
//   cemento 5% + IVA 13% sobre BaseImponible
//   TotalVentaNeta=100000, TotalImpuesto=18650
//   MontoCargo=2000
//   TotalComprobante = 100000 + 18650 + 2000 = 120650.00000
// ---------------------------------------------------------------------------
describe('Suite 10 — Múltiples impuestos y OtrosCargos', () => {
  const lineaCementoIVA = {
    numeroLinea: 1,
    cantidad: '1.000',
    precioUnitario: '100000.00000',
    impuestos: [
      { codigo: '12', tarifa: '5.00' },
      { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
    ],
  };
  const cargo = { tipoDocumentoOC: '02', detalle: 'Timbre Cruz Roja', montoCargo: '2000.00000' };

  it('TotalOtrosCargos = 2000.00000', () => {
    const r = resumenConCargos('FE', [lineaCementoIVA], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('2000.00000');
  });

  it('TotalComprobante = 120650.00000', () => {
    const r = resumenConCargos('FE', [lineaCementoIVA], [cargo]);
    expect(r.totalComprobante.toFixedString()).toBe('120650.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 11 — REP: OtrosCargos Condición 4 (inexistente)
// Fundamento: Anexo 1 v4.4, pág. 47 — columna REP = 4.
// ---------------------------------------------------------------------------
describe('Suite 11 — REP: OtrosCargos Condición 4', () => {
  const lineaREP = {
    numeroLinea: 1,
    montoTotal: '56500.00000',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
  };

  it('lanza ZodError cuando se proveen OtrosCargos con REP', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo en REP', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('REP', [lineaREP], [cargo])).toThrow();
  });

  it('TotalOtrosCargos = undefined en REP sin cargos', () => {
    const r = resumenConCargos('REP', [lineaREP]);
    expect(r.totalOtrosCargos).toBeUndefined();
  });

  it('TotalComprobante REP = TotalVenta (sin cargos)', () => {
    const r = resumenConCargos('REP', [lineaREP]);
    expect(r.totalComprobante.toFixedString()).toBe(r.totalVenta.toFixedString());
  });
});

// ---------------------------------------------------------------------------
// Suite 12 — FEE con OtrosCargos
// Valores esperados:
//   precioUnitario=200000, IVA 0%
//   TotalVentaNeta=200000, TotalImpuesto=0
//   MontoCargo=8000
//   TotalOtrosCargos=8000
//   TotalComprobante = 200000 + 0 + 8000 = 208000.00000
// ---------------------------------------------------------------------------
describe('Suite 12 — FEE con OtrosCargos', () => {
  const lineaFEE = {
    numeroLinea: 1,
    cantidad: '1.000',
    precioUnitario: '200000.00000',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
  };
  const cargo = {
    tipoDocumentoOC: '05',
    detalle: 'Costos de exportación',
    montoCargo: '8000.00000',
  };

  it('TotalOtrosCargos = 8000.00000 en FEE', () => {
    const r = resumenConCargos('FEE', [lineaFEE], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('8000.00000');
  });

  it('TotalComprobante = 208000.00000 en FEE', () => {
    const r = resumenConCargos('FEE', [lineaFEE], [cargo]);
    expect(r.totalComprobante.toFixedString()).toBe('208000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 13 — TotalIVADevuelto siempre undefined (AMB-5D-01)
// ---------------------------------------------------------------------------
describe('Suite 13 — TotalIVADevuelto siempre undefined (AMB-5D-01)', () => {
  it('TotalIVADevuelto = undefined en FE sin cargos', () => {
    expect(resumenConCargos('FE', [lineaFE]).totalIVADevuelto).toBeUndefined();
  });

  it('TotalIVADevuelto = undefined en FE con cargos', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo', montoCargo: '1000.00000' };
    expect(resumenConCargos('FE', [lineaFE], [cargo]).totalIVADevuelto).toBeUndefined();
  });

  it('TotalIVADevuelto = undefined en REP', () => {
    const lineaREP = { numeroLinea: 1, montoTotal: '56500.00000' };
    expect(resumenConCargos('REP', [lineaREP]).totalIVADevuelto).toBeUndefined();
  });

  it('TotalIVADevuelto = undefined en FEE', () => {
    const lineaFEE = {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '200000.00000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
    };
    expect(resumenConCargos('FEE', [lineaFEE]).totalIVADevuelto).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Suite 14 — 5C con OtrosCargos: calcula correctamente
// Una línea SVC exonerada sola con CAByS + cargos ya no lanza AMB-5C-01.
// ---------------------------------------------------------------------------
describe('Suite 14 — 5C con OtrosCargos: cálculo correcto', () => {
  const lineaConExoneracion = {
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
  };
  const cabys = [{ numeroLinea: 1, codigoCABYS: '9000000000000' }];
  const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo parafiscal', montoCargo: '1000.00000' };

  it('5C con CAByS + exoneración + cargos: calcula TotalServExonerado', () => {
    // pct = 5000/13000 = 0.384615...
    // TotalServExonerado = round5(0.384615... × 100000) = 38461.53846
    const calculadas = calcularLineas('FE', [lineaConExoneracion]);
    const r = DocumentSummaryService.calcularResumen('FE', calculadas, cabys, [cargo] as never);
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('38461.53846');
    expect(r.totalOtrosCargos?.toFixedString()).toBe('1000.00000');
  });

  it('5A con exoneración y cargos funciona (sin CAByS)', () => {
    const r = resumenConCargos('FE', [lineaConExoneracion], [cargo]);
    expect(r.totalOtrosCargos?.toFixedString()).toBe('1000.00000');
    expect(r.totalComprobante.toFixedString()).toBe('109000.00000');
  });
});

// ---------------------------------------------------------------------------
// Suite 16 — Validación de detalle: sin mínimo normativo (pág. 49)
// El Anexo 1 v4.4 pág. 49 no establece longitud mínima para el campo Detalle.
// ---------------------------------------------------------------------------
describe('Suite 16 — Detalle sin mínimo normativo', () => {
  it('detalle de 1 carácter es aceptado', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'X', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).not.toThrow();
  });

  it('detalle de 2 caracteres es aceptado', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'AB', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).not.toThrow();
  });

  it('detalle vacío lanza ZodError (campo obligatorio)', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: '', montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });

  it('detalle de 160 caracteres es aceptado (máximo)', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'A'.repeat(160), montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).not.toThrow();
  });

  it('detalle de 161 caracteres lanza ZodError (supera máximo)', () => {
    const cargo = { tipoDocumentoOC: '01', detalle: 'A'.repeat(161), montoCargo: '1000.00000' };
    expect(() => resumenConCargos('FE', [lineaFE], [cargo])).toThrow();
  });
});

// ---------------------------------------------------------------------------
// Suite 15 — Regresión 5A y 5B: OtrosCargos no afecta comportamientos previos
// ---------------------------------------------------------------------------
describe('Suite 15 — Regresión 5A y 5B', () => {
  it('5A sin cargos: TotalComprobante = TotalVentaNeta + TotalImpuesto', () => {
    const r = resumenConCargos('FE', [lineaFE]);
    const neta = parseFloat(r.totalVentaNeta.toFixedString());
    const imp = parseFloat(r.totalImpuesto?.toFixedString() ?? '0');
    const comp = parseFloat(r.totalComprobante.toFixedString());
    expect(neta + imp).toBeCloseTo(comp, 5);
  });

  it('5B sin exoneración y sin cargos: categorías calculadas correctamente', () => {
    const calculadas = calcularLineas('FE', [lineaFE]);
    const cabys = [{ numeroLinea: 1, codigoCABYS: '9000000000000' }];
    const r = DocumentSummaryService.calcularResumen('FE', calculadas, cabys);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
    expect(r.totalOtrosCargos).toBeUndefined();
  });

  it('5B con cargos: categorías y TotalOtrosCargos coexisten', () => {
    const calculadas = calcularLineas('FE', [lineaFE]);
    const cabys = [{ numeroLinea: 1, codigoCABYS: '9000000000000' }];
    const cargo = { tipoDocumentoOC: '01', detalle: 'Cargo', montoCargo: '2000.00000' };
    const r = DocumentSummaryService.calcularResumen('FE', calculadas, cabys, [cargo] as never);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
    expect(r.totalOtrosCargos?.toFixedString()).toBe('2000.00000');
    expect(r.totalComprobante.toFixedString()).toBe('115000.00000');
  });

  it('Fase 1 sin cambios: LineCalculationService produce resultados correctos', () => {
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
