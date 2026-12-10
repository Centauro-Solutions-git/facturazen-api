/**
 * QA-5C-02 — Cierre de arquitectura del incremento 5C
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 * Respuesta oficial: REQ-MS-7413, 7 de diciembre de 2026
 *
 * Hallazgos cubiertos:
 *   QA-5C-02-A: Redondeo acumulado con dos categorías exoneradas simultáneas
 *   QA-5C-02-C: Contrato HTTP de los nuevos errores normativos de QA-5C-01
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { NormativePendingValidationError } from '../../../src/domain/errors/domain.error.js';
import type { LineaConCABYS } from '../../../src/domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

const CABYS_SVC = '9000000000000'; // primer dígito 9 → SERVICIO
const CABYS_MER = '0000000000000'; // primer dígito 0 → MERCANCIA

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
    numeroDocumento: 'EXO-QA02',
    nombreInstitucion: 'MI',
    fechaEmisionEX: '2025-01-01',
    tarifaExonerada,
  };
}

// ─── QA-5C-02-A: Redondeo acumulado — dos categorías exoneradas simultáneas ──
//
// Escenario: dos líneas con MontoTotal=100000.00001, IVA 4%, TarifaExonerada=2%
//   Línea 1: SERVICIO (CAByS 9000000000000)
//   Línea 2: MERCANCIA (CAByS 0000000000000)
//
// Fase 1 (verificado en QA-5C-01-A):
//   MontoIVA = round5(100000.00001 × 0.04) = 4000.00000
//   MontoExo = round5(100000.00001 × 0.02) = 2000.00000
//
// 5C por categoría (pct = 2000/4000 = 0.5 exacto):
//   TotalServExonerado = round5(0.5 × 100000.00001) = 50000.00001
//   TotalServGravados  = round5(0.5 × 100000.00001) = 50000.00001
//   TotalMercExonerada = round5(0.5 × 100000.00001) = 50000.00001
//   TotalMercGravadas  = round5(0.5 × 100000.00001) = 50000.00001
//
// Totales documentales:
//   TotalExonerado = round5(50000.00001 + 50000.00001) = 100000.00002
//   TotalGravado   = round5(50000.00001 + 50000.00001) = 100000.00002
//   TotalVenta     = round5(100000.00002 + 100000.00002) = 200000.00004
//   Σ MontoTotal   = 200000.00002
//   Diferencia     = +0.00002 (redondeo acumulado de dos categorías)
//
// TotalVentaNeta = Σ SubTotal = 200000.00002 (sin descuentos)
// TotalImpuesto  = Σ ImpuestoNeto = 2 × (4000 - 2000) = 4000.00000
// TotalComprobante = 200000.00002 + 4000.00000 = 204000.00002
// ─────────────────────────────────────────────────────────────────────────────

const lineasDosCategoriasExo = [
  {
    numeroLinea: 1,
    cantidad: '1.000',
    precioUnitario: '100000.00001',
    impuestos: [
      { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exoneracion('2.00') },
    ],
  },
  {
    numeroLinea: 2,
    cantidad: '1.000',
    precioUnitario: '100000.00001',
    impuestos: [
      { codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00', exoneracion: exoneracion('2.00') },
    ],
  },
];

const cabysDosCategorias: LineaConCABYS[] = [
  { numeroLinea: 1, codigoCABYS: CABYS_SVC },
  { numeroLinea: 2, codigoCABYS: CABYS_MER },
];

// QA-5C-02-A: El escenario original (PrecioUnitario=100000.00001, pct=0.5, dos categorías)
// produce TotalVenta=200000.00004 ≠ Σ MontoTotal=200000.00002, violando la identidad
// normativa TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53).
// Tras QA-5C-03, este escenario es bloqueado con R-5C-TVENTA-NETA-INCONSISTENTE.
// Las pruebas originales se actualizan para reflejar el nuevo comportamiento.

describe('QA-5C-02-A (actualizado QA-5C-03) — Dos categorías exoneradas con inconsistencia: bloqueado', () => {
  it('5C lanza NormativePendingValidationError cuando TotalVenta ≠ Σ MontoTotal (pct=0.5, MT con 5to decimal impar)', () => {
    // PrecioUnitario=100000.00001, pct=0.5 → TotalVenta=200000.00004 ≠ Σ MontoTotal=200000.00002
    // Viola TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53)
    expect(() => resumen('FE', lineasDosCategoriasExo, cabysDosCategorias)).toThrow(
      NormativePendingValidationError,
    );
  });

  it('el error incluye ambiguityId = AMB-5C-01', () => {
    let caught: unknown;
    try {
      resumen('FE', lineasDosCategoriasExo, cabysDosCategorias);
    } catch (e) {
      caught = e;
    }
    const e = caught as { detalles?: Array<{ referenciaNormativa?: { ambiguityId?: string } }> };
    expect(e.detalles?.[0]?.referenciaNormativa?.ambiguityId).toBe('AMB-5C-01');
  });

  it('modalidad 5A (sin lineasConCABYS) sigue funcionando con el mismo escenario', () => {
    const lineas = calcular('FE', lineasDosCategoriasExo);
    const r = DocumentSummaryService.calcularResumen('FE', lineas);
    expect(r.totalVenta.toFixedString()).toBe('200000.00002');
    expect(r.totalVentaNeta.toFixedString()).toBe('200000.00002');
    expect(r.totalComprobante.toFixedString()).toBe('204000.00002');
  });
});

describe('QA-5C-02-A (actualizado QA-5C-03) — Regresión: una sola categoría con inconsistencia también bloqueada', () => {
  // Con una sola categoría y pct=0.5, MT=100000.00001:
  // TotalVenta=100000.00002 ≠ Σ MontoTotal=100000.00001 → bloqueado
  it('SVC sola con pct=0.5 y MT=100000.00001: bloqueado por R-5C-TVENTA-NETA-INCONSISTENTE', () => {
    expect(() =>
      resumen('FE', [lineasDosCategoriasExo[0]], [{ numeroLinea: 1, codigoCABYS: CABYS_SVC }]),
    ).toThrow(NormativePendingValidationError);
  });

  it('MER sola con pct=0.5 y MT=100000.00001: bloqueado por R-5C-TVENTA-NETA-INCONSISTENTE', () => {
    expect(() =>
      resumen('FE', [lineasDosCategoriasExo[1]], [{ numeroLinea: 2, codigoCABYS: CABYS_MER }]),
    ).toThrow(NormativePendingValidationError);
  });
});

// ─── QA-5C-02-C: Contrato HTTP de los nuevos errores normativos ──────────────
//
// Verifica que los bloqueos introducidos en QA-5C-01 (denominador cero e IVA
// exonerado + específico) producen la respuesta HTTP correcta según el contrato
// vigente del adaptador Lambda.
//
// Contrato vigente (error-mapper.ts):
//   NormativePendingValidationError → 422 UNPROCESSABLE_REQUEST
//   Si firstDetail.referenciaNormativa.ambiguityId está presente → incluye ambiguityId
//   DomainError ordinario → 422 UNPROCESSABLE_REQUEST (sin ambiguityId)
// ─────────────────────────────────────────────────────────────────────────────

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

// ─── Suite: Denominador cero en servicios ────────────────────────────────────

describe('QA-5C-02-C — HTTP: denominador cero en SERVICIO → 422', () => {
  // MontoTotal=0.00001, IVA 13% → MontoIVA=0.00000 → denominador cero
  const payload = {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '0.00001',
        impuestos: [
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: {
              tipoDocumentoEX1: '01',
              numeroDocumento: 'EXO-QA02',
              nombreInstitucion: 'MI',
              fechaEmisionEX: '2025-01-01',
              tarifaExonerada: '5.00',
            },
          },
        ],
      },
    ],
    lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
  };

  it('retorna 422 UNPROCESSABLE_REQUEST', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect(res.statusCode).toBe(422);
    expect(res.body['error']).toBe('UNPROCESSABLE_REQUEST');
  });

  it('incluye ambiguityId = AMB-5C-01', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('el mensaje menciona el denominador', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect(res.body['message']).toContain('denominador');
  });

  it('no devuelve resumen exitoso con importes incompletos', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect('resumen' in res.body).toBe(false);
  });

  it('Fase 1 sola (sin lineasConCABYS) retorna 200 — no bloqueado', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payload.lineas,
    });
    expect(res.statusCode).toBe(200);
  });

  it('modalidad 5A (sin lineasConCABYS) retorna 200 — no bloqueado', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payload.lineas,
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('0.00001');
  });
});

// ─── Suite: Denominador cero en mercancías ───────────────────────────────────

describe('QA-5C-02-C — HTTP: denominador cero en MERCANCIA → 422', () => {
  const payload = {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '0.00002',
        impuestos: [
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: {
              tipoDocumentoEX1: '01',
              numeroDocumento: 'EXO-QA02',
              nombreInstitucion: 'MI',
              fechaEmisionEX: '2025-01-01',
              tarifaExonerada: '5.00',
            },
          },
        ],
      },
    ],
    lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '0000000000000' }],
  };

  it('retorna 422 UNPROCESSABLE_REQUEST', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect(res.statusCode).toBe(422);
    expect(res.body['error']).toBe('UNPROCESSABLE_REQUEST');
  });

  it('incluye ambiguityId = AMB-5C-01', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('no devuelve resumen exitoso', async () => {
    const res = await post('/v1/calculos/documento', payload);
    expect('resumen' in res.body).toBe(false);
  });

  it('modalidad 5A retorna 200 — no bloqueado', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payload.lineas,
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('0.00002');
  });
});

// ─── Suite: IVA exonerado + impuesto específico ──────────────────────────────

describe('QA-5C-02-C — HTTP: IVA exonerado + específico 06 → 422 en 5C', () => {
  const payloadConCABYS = {
    tipoDocumento: 'FE',
    lineas: [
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
            exoneracion: {
              tipoDocumentoEX1: '01',
              numeroDocumento: 'EXO-QA02',
              nombreInstitucion: 'MI',
              fechaEmisionEX: '2025-01-01',
              tarifaExonerada: '5.00',
            },
          },
        ],
      },
    ],
    lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
  };

  it('retorna 422 UNPROCESSABLE_REQUEST cuando se provee lineasConCABYS', async () => {
    const res = await post('/v1/calculos/documento', payloadConCABYS);
    expect(res.statusCode).toBe(422);
    expect(res.body['error']).toBe('UNPROCESSABLE_REQUEST');
  });

  it('incluye ambiguityId = AMB-5C-01', async () => {
    const res = await post('/v1/calculos/documento', payloadConCABYS);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('el mensaje menciona impuesto específico', async () => {
    const res = await post('/v1/calculos/documento', payloadConCABYS);
    expect(res.body['message']).toContain('específico');
  });

  it('no devuelve resumen exitoso', async () => {
    const res = await post('/v1/calculos/documento', payloadConCABYS);
    expect('resumen' in res.body).toBe(false);
  });

  it('Fase 1 sola retorna 200 — IVA exonerado + específico no bloqueado en Fase 1', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payloadConCABYS.lineas,
    });
    expect(res.statusCode).toBe(200);
  });

  it('modalidad 5A (sin lineasConCABYS) retorna 200 — no bloqueado', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: payloadConCABYS.lineas,
    });
    expect(res.statusCode).toBe(200);
    const resumen = res.body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('100000.00000');
  });
});

// ─── Suite: Regresiones — bloqueos existentes preservados ────────────────────

describe('QA-5C-02-C — Regresiones HTTP: bloqueos existentes preservados', () => {
  it('AMB-5C-01 mixta: SVC exonerada + SVC gravada → 422 con ambiguityId', async () => {
    const res = await post('/v1/calculos/documento', {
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
              exoneracion: {
                tipoDocumentoEX1: '01',
                numeroDocumento: 'EXO-QA02',
                nombreInstitucion: 'MI',
                fechaEmisionEX: '2025-01-01',
                tarifaExonerada: '5.00',
              },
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
      lineasConCABYS: [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
        { numeroLinea: 2, codigoCABYS: '9000000000000' },
      ],
    });
    expect(res.statusCode).toBe(422);
    expect(res.body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('AMB-SIN-IVA-01: sigue bloqueada', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '10',
          precioUnitario: '100',
          impuestos: [
            {
              codigo: '03',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '500.00',
                impuestoUnidad: '2.00000',
              },
            },
          ],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.body['ambiguityId']).toBe('AMB-SIN-IVA-01');
  });

  it('AMB-MULTI-IVA-01: sigue bloqueada', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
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
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(422);
    expect(res.body['ambiguityId']).toBe('AMB-MULTI-IVA-01');
  });

  it('5B sin exoneración: sigue funcionando correctamente', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const categorias = (res.body['resumen'] as Record<string, unknown>)['categorias'] as Record<
      string,
      unknown
    >;
    expect(categorias['totalServGravados']).toBe('1000.00000');
  });

  it('5C exoneración estándar (sin específico, denominador > 0): sigue funcionando', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100000.00000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '01',
                numeroDocumento: 'EXO-QA02',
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
    const categorias = (res.body['resumen'] as Record<string, unknown>)['categorias'] as Record<
      string,
      unknown
    >;
    expect(categorias['totalServExonerado']).toBe('38461.53846');
  });
});
