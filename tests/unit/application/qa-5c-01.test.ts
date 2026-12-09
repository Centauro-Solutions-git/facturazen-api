/**
 * QA-5C-01 — Correcciones de revisión independiente
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 * Respuesta oficial: REQ-MS-7413, 7 de diciembre de 2026
 *
 * Hallazgos cubiertos:
 *   QA-5C-01-A: Redondeo con MontoTotal=100000.00001, pct=0.5
 *   QA-5C-01-B: Denominador cero (MontoIVA=0.00000 tras redondeo de Fase 1)
 *   QA-5C-01-C: IVA exonerado + impuesto específico en la misma línea
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import type { LineaConCABYS } from '../../../src/domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';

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
    numeroDocumento: 'EXO-QA',
    nombreInstitucion: 'MI',
    fechaEmisionEX: '2025-01-01',
    tarifaExonerada,
  };
}

function lanzaConMensaje(fn: () => unknown, fragmento: string): void {
  let err: unknown;
  try {
    fn();
  } catch (e) {
    err = e;
  }
  expect(err).toBeDefined();
  expect((err as Error).message).toContain(fragmento);
}

// ---------------------------------------------------------------------------
// QA-5C-01-A — Redondeo con MontoTotal=100000.00001, pct=0.5
//
// Escenario: Cantidad=1.000, PrecioUnitario=100000.00001
//   MontoTotal = 100000.00001 (alcanzable: 5 decimales en PrecioUnitario)
//   IVA 4% (codigoTarifaIVA='04'): BaseImponible=100000.00001
//     MontoIVA = round5(100000.00001 × 0.04) = round5(4000.000004) = 4000.00000
//     MontoExo = round5(100000.00001 × 0.02) = round5(2000.000002) = 2000.00000
//   pct = 2000.00000 / 4000.00000 = 0.5 (exacto)
//   TotalServExonerado = round5(0.5 × 100000.00001) = round5(50000.000005) = 50000.00001
//   TotalServGravados  = round5(0.5 × 100000.00001) = round5(50000.000005) = 50000.00001
//   Suma = 100000.00002 → TotalVenta = 100000.00002 ≠ Σ MontoTotal = 100000.00001
//
// Análisis normativo (QA-5C-03):
//   TotalVenta − TotalDescuentos = 100000.00002 ≠ Σ SubTotal = 100000.00001
//   Viola la identidad normativa TotalVentaNeta = TotalVenta − TotalDescuentos
//   (Anexo 1 v4.4, pág. 53). Bloqueado con R-5C-TVENTA-NETA-INCONSISTENTE.
//   La modalidad 5A (sin lineasConCABYS) no se ve afectada.
// ---------------------------------------------------------------------------
describe('QA-5C-01-A (actualizado QA-5C-03) — Redondeo MontoTotal=100000.00001, pct=0.5', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00001',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exoneracion('2.00') },
      ],
    },
  ];
  const cabys: LineaConCABYS[] = [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }];

  it('Fase 1 acepta PrecioUnitario=100000.00001 y produce MontoTotal=100000.00001', () => {
    const r = calcular('FE', lineas);
    expect((r.at(0) as LineCalculationResult).montoTotal.toFixedString()).toBe('100000.00001');
  });

  it('MontoIVA se redondea a 4000.00000 (no 4000.000004)', () => {
    const r = calcular('FE', lineas);
    expect((r.at(0) as LineCalculationResult).impuestos.at(0)?.monto.toFixedString()).toBe(
      '4000.00000',
    );
  });

  it('MontoExo se redondea a 2000.00000 (no 2000.000002)', () => {
    const r = calcular('FE', lineas);
    expect(
      (r.at(0) as LineCalculationResult).impuestos.at(0)?.montoExoneracion?.toFixedString(),
    ).toBe('2000.00000');
  });

  it('5C con pct=0.5 y MT=100000.00001 lanza R-5C-TVENTA-NETA-INCONSISTENTE (QA-5C-03)', () => {
    // TotalVenta = 100000.00002 ≠ Σ SubTotal = 100000.00001
    // Viola TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53)
    lanzaConMensaje(() => resumen('FE', lineas, cabys), 'identidad normativa');
  });

  it('5C bloqueado: el error menciona la identidad normativa', () => {
    lanzaConMensaje(() => resumen('FE', lineas, cabys), 'TotalVentaNeta = TotalVenta');
  });

  it('5A sin CAByS: TotalVenta = 100000.00001 (Σ MontoTotal, sin diferencia)', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas));
    expect(r.totalVenta.toFixedString()).toBe('100000.00001');
    expect(r.categorias).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// QA-5C-01-B — Denominador cero
//
// Cuando MontoTotal es tan pequeño que MontoIVA se redondea a 0.00000 en Fase 1,
// el denominador del cociente es cero y la división es indefinida.
// Una venta positiva no puede desaparecer silenciosamente del resumen documental.
// El sistema debe lanzar un error de dominio explícito.
//
// Umbral para IVA 13%: MontoTotal < 0.00004 → MontoIVA = 0.00000
//   0.00001 × 0.13 = 0.0000013 → round5 = 0.00000 ✓ (denominador cero)
//   0.00004 × 0.13 = 0.0000052 → round5 = 0.00001 ✓ (denominador > 0)
// ---------------------------------------------------------------------------
describe('QA-5C-01-B — Denominador cero: MontoTotal mínimo con IVA 13%', () => {
  const lineasDenCero = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '0.00001',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];

  it('Fase 1 acepta MontoTotal=0.00001 y produce MontoIVA=0.00000', () => {
    const r = calcular('FE', lineasDenCero);
    expect((r.at(0) as LineCalculationResult).montoTotal.toFixedString()).toBe('0.00001');
    expect((r.at(0) as LineCalculationResult).impuestos.at(0)?.monto.toFixedString()).toBe(
      '0.00000',
    );
    expect(
      (r.at(0) as LineCalculationResult).impuestos.at(0)?.montoExoneracion?.toFixedString(),
    ).toBe('0.00000');
  });

  it('5C con CAByS SVC lanza error cuando denominador=0 (venta no desaparece silenciosamente)', () => {
    lanzaConMensaje(
      () => resumen('FE', lineasDenCero, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
      'denominador del',
    );
  });

  it('5C con CAByS MER lanza error cuando denominador=0', () => {
    lanzaConMensaje(
      () => resumen('FE', lineasDenCero, [{ numeroLinea: 1, codigoCABYS: CABYS_MER }]),
      'denominador del',
    );
  });

  it('El mensaje de error menciona AMB-5C-01', () => {
    lanzaConMensaje(
      () => resumen('FE', lineasDenCero, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
      'venta positiva no puede desaparecer',
    );
  });

  it('5A sin CAByS: MontoTotal=0.00001 produce TotalVenta=0.00001 (no bloqueado)', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineasDenCero));
    expect(r.totalVenta.toFixedString()).toBe('0.00001');
    expect(r.categorias).toBeUndefined();
  });
});

describe('QA-5C-01-B — Límite positivo: MontoTotal=0.00004 con IVA 13% (denominador > 0)', () => {
  const lineasDenPositivo = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '0.00004',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];

  it('Fase 1: MontoIVA=0.00001 (denominador > 0)', () => {
    const r = calcular('FE', lineasDenPositivo);
    expect((r.at(0) as LineCalculationResult).impuestos.at(0)?.monto.toFixedString()).toBe(
      '0.00001',
    );
  });

  it('Fase 1: MontoExo=0.00000 (numerador = 0, pct = 0)', () => {
    const r = calcular('FE', lineasDenPositivo);
    expect(
      (r.at(0) as LineCalculationResult).impuestos.at(0)?.montoExoneracion?.toFixedString(),
    ).toBe('0.00000');
  });

  it('5C calcula sin error: pct=0 → TotalServExonerado=0.00000, TotalServGravados=0.00004', () => {
    const r = resumen('FE', lineasDenPositivo, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]);
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('0.00000');
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('0.00004');
    expect(r.totalVenta.toFixedString()).toBe('0.00004');
  });
});

describe('QA-5C-01-B — Denominador cero en MER: MontoTotal=0.00002 con IVA 13%', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '0.00002',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];

  it('5C con CAByS MER lanza error de denominador cero', () => {
    lanzaConMensaje(
      () => resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_MER }]),
      'denominador del',
    );
  });

  it('5A sin CAByS: TotalVenta=0.00002 (no bloqueado)', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas));
    expect(r.totalVenta.toFixedString()).toBe('0.00002');
  });
});

// ---------------------------------------------------------------------------
// QA-5C-01-C — IVA exonerado + impuesto específico
//
// Una línea con IVA exonerado (código 01) + impuesto específico (código 05)
// pasa todos los bloqueos de Fase 1 y de 5B, pero en 5C el cociente usa
// MontoExo calculado sobre BaseImponible (que incluye el específico 05),
// mientras que la base de distribución es MontoTotal (que no lo incluye).
// Esta combinación no fue cubierta por REQ-MS-7413.
// Bloqueo focalizado: solo en 5C (con lineasConCABYS). Fase 1 y 5A no se afectan.
// ---------------------------------------------------------------------------
describe('QA-5C-01-C — IVA exonerado + específico 06 (tabaco): bloqueado en 5C', () => {
  // Línea: Cantidad=1, PrecioUnitario=100000
  // Específico 06 (tabaco): CantidadUnidadMedida=20.00, ImpuestoUnidad=2.50000
  //   Monto06 = 20 × 2.5 = 50.00000 (NO integra BaseImponible: addsToIvaBaseImponible=false)
  // SubTotal = 100000.00000
  // BaseImponible = 100000.00000 (sin el específico 06)
  // IVA 13%: Monto = 100000 × 0.13 = 13000.00000
  // TarifaExonerada 5%: MontoExo = 100000 × 0.05 = 5000.00000
  // En 5C: el cociente usa MontoExo/MontoIVA calculados sobre BaseImponible sin el específico.
  // Pero el específico 06 está presente en la línea junto con el IVA exonerado.
  // Esta combinación no fue cubierta por REQ-MS-7413 → bloqueada.
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        {
          codigo: '06',
          datosImpuestoEspecifico: {
            cantidadUnidadMedida: '20.00',
            impuestoUnidad: '2.50000',
          },
        },
        {
          codigo: '01',
          codigoTarifaIVA: '08',
          tarifa: '13.00',
          exoneracion: exoneracion('5.00'),
        },
      ],
    },
  ];

  it('Fase 1 acepta IVA exonerado + específico 06 (no bloqueado en Fase 1)', () => {
    const r = calcular('FE', lineas);
    expect((r.at(0) as LineCalculationResult).montoTotal.toFixedString()).toBe('100000.00000');
    const imp06 = (r.at(0) as LineCalculationResult).impuestos.find((i) => i.codigo === '06');
    const imp01 = (r.at(0) as LineCalculationResult).impuestos.find((i) => i.codigo === '01');
    expect(imp06?.monto.toFixedString()).toBe('50.00000');
    expect(imp01?.monto.toFixedString()).toBe('13000.00000');
    expect(imp01?.montoExoneracion?.toFixedString()).toBe('5000.00000');
  });

  it('5A sin CAByS: TotalVenta=100000.00000 (no bloqueado)', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas));
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
    expect(r.categorias).toBeUndefined();
  });

  it('5C con CAByS SVC lanza error de IVA exonerado + específico', () => {
    lanzaConMensaje(
      () => resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
      'impuesto específico',
    );
  });

  it('5C con CAByS MER lanza error de IVA exonerado + específico', () => {
    lanzaConMensaje(
      () => resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_MER }]),
      'impuesto específico',
    );
  });

  it('El mensaje de error menciona AMB-5C-01', () => {
    lanzaConMensaje(
      () => resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
      'AMB-5C-01',
    );
  });
});

describe('QA-5C-01-C — IVA exonerado + específico 12 (cemento): bloqueado en 5C', () => {
  const lineas = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '50000.00000',
      impuestos: [
        { codigo: '12', tarifa: '2.00' },
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: exoneracion('5.00') },
      ],
    },
  ];

  it('5C con CAByS lanza error de IVA exonerado + específico', () => {
    lanzaConMensaje(
      () => resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_MER }]),
      'impuesto específico',
    );
  });

  it('5A sin CAByS: no bloqueado', () => {
    const r = DocumentSummaryService.calcularResumen('FE', calcular('FE', lineas));
    expect(r.totalVenta.toFixedString()).toBe('50000.00000');
  });
});

describe('QA-5C-01-C — IVA exonerado SIN específico: NO bloqueado por R-5C-IVA-EXO-ESPECIFICO', () => {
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

  it('5C calcula correctamente cuando no hay específico', () => {
    const r = resumen('FE', lineas, [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]);
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('38461.53846');
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });
});

describe('QA-5C-01-C — Específico SIN exoneración: NO bloqueado por R-5C-IVA-EXO-ESPECIFICO', () => {
  // Línea con IVA gravado (sin exoneración) + específico 06 → no activa R-5C-IVA-EXO-ESPECIFICO
  const lineasIVAGravadoConEspecifico = [
    {
      numeroLinea: 1,
      cantidad: '1.000',
      precioUnitario: '100000.00000',
      impuestos: [
        {
          codigo: '06',
          datosImpuestoEspecifico: {
            cantidadUnidadMedida: '20.00',
            impuestoUnidad: '2.50000',
          },
        },
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
      ],
    },
  ];

  it('IVA gravado (sin exoneración) + específico 06: 5B calcula correctamente (no bloqueado por 5C)', () => {
    // Esta línea tiene un solo IVA (código 01) y un específico (06), sin exoneración.
    // No activa R-5C-IVA-EXO-ESPECIFICO (no hay exoneración en el IVA).
    // Debe calcular correctamente en 5B (GRAVADA).
    const r = resumen('FE', lineasIVAGravadoConEspecifico, [
      { numeroLinea: 1, codigoCABYS: CABYS_SVC },
    ]);
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
    expect(r.categorias?.totalServExonerado).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Regresiones 5A, 5B, 5C — verificar que los bloqueos nuevos no afectan
// escenarios válidos existentes
// ---------------------------------------------------------------------------
describe('QA-5C-01 — Regresiones: bloqueos nuevos no afectan escenarios válidos', () => {
  it('5B gravado estándar: no afectado por ningún bloqueo nuevo', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('5C exoneración parcial estándar: no afectado por bloqueos nuevos', () => {
    const r = resumen(
      'FE',
      [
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
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('38461.53846');
    expect(r.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('5C exoneración total: no afectado por bloqueos nuevos', () => {
    const r = resumen(
      'FE',
      [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: exoneracion('13.00'),
            },
          ],
        },
      ],
      [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
    );
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('100000.00000');
    expect(r.categorias?.totalServGravados?.toFixedString()).toBe('0.00000');
  });

  it('5C categorías independientes (SVC exo + MER gravada): no afectado', () => {
    const r = resumen(
      'FE',
      [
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
        {
          numeroLinea: 2,
          cantidad: '1.000',
          precioUnitario: '80000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      [
        { numeroLinea: 1, codigoCABYS: CABYS_SVC },
        { numeroLinea: 2, codigoCABYS: CABYS_MER },
      ],
    );
    expect(r.categorias?.totalServExonerado?.toFixedString()).toBe('38461.53846');
    expect(r.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('80000.00000');
    expect(r.totalVenta.toFixedString()).toBe('180000.00000');
  });

  it('AMB-5C-01 mixta: sigue bloqueada (regresión)', () => {
    lanzaConMensaje(
      () =>
        resumen(
          'FE',
          [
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
            {
              numeroLinea: 2,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
          [
            { numeroLinea: 1, codigoCABYS: CABYS_SVC },
            { numeroLinea: 2, codigoCABYS: CABYS_SVC },
          ],
        ),
      'AMB-5C-01',
    );
  });

  it('AMB-SIN-IVA-01: sigue bloqueada (regresión)', () => {
    lanzaConMensaje(
      () =>
        DocumentSummaryService.calcularResumen(
          'FE',
          calcular('FE', [
            {
              numeroLinea: 1,
              cantidad: '1.000',
              precioUnitario: '100000.00000',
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
          ]),
          [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }],
        ),
      'AMB-SIN-IVA-01',
    );
  });
});
