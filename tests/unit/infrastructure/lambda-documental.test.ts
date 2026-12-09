/**
 * Pruebas del handler especializado CalculadoraDocumentalFunction (lambda.documental.ts).
 *
 * Verifica que el handler gestiona exclusivamente POST /v1/calculos/documento,
 * rechaza rutas ajenas con 404, y preserva todos los contratos HTTP existentes.
 */
import { describe, expect, it } from 'vitest';
import {
  handler,
  type APIGatewayProxyEventV2,
} from '../../../src/infrastructure/http/lambda.documental.js';

// ─── Helper de invocación ─────────────────────────────────────────────────────

function makeEvent(
  method: string,
  path: string,
  body?: unknown,
  contentType = 'application/json',
  isBase64Encoded = false,
): APIGatewayProxyEventV2 {
  const base: APIGatewayProxyEventV2 = {
    routeKey: `${method} ${path}`,
    rawPath: path,
    requestContext: {
      requestId: `documental-test-${Date.now()}`,
      http: { method, path },
    },
    headers: { 'content-type': contentType },
    isBase64Encoded,
  };
  if (body !== undefined) return { ...base, body: JSON.stringify(body) };
  return base;
}

function post(path: string, body: unknown): ReturnType<typeof handler> {
  return handler(makeEvent('POST', path, body));
}

// ─── Suite 1: Separación de responsabilidades ─────────────────────────────────

describe('CalculadoraDocumentalFunction — separación de responsabilidades', () => {
  it('POST /v1/calculos/documento retorna 200 con resumen correcto', () => {
    // 1 × 1000 = 1000; IVA 13% = 130; total = 1130
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    const resumen = body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('1000.00000');
    expect(resumen['totalImpuesto']).toBe('130.00000');
    expect(resumen['totalComprobante']).toBe('1130.00000');
  });

  it('POST /v1/calculos/lineas retorna 404 — no es responsabilidad de esta Lambda', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(404);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('GET /health retorna 404 — no expuesto en esta Lambda', () => {
    const res = handler(makeEvent('GET', '/health'));
    expect(res.statusCode).toBe(404);
  });

  it('ruta inexistente retorna 404', () => {
    const res = handler(makeEvent('GET', '/v1/inexistente'));
    expect(res.statusCode).toBe(404);
  });
});

// ─── Suite 2: Contratos HTTP preservados ─────────────────────────────────────

describe('CalculadoraDocumentalFunction — contratos HTTP', () => {
  it('JSON inválido → 400 INVALID_JSON', () => {
    const res = handler({
      routeKey: 'POST /v1/calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'test',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: '{invalid}',
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('Content-Type incorrecto → 400 INVALID_CONTENT_TYPE', () => {
    const res = handler(makeEvent('POST', '/v1/calculos/documento', {}, 'text/plain'));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('tipoDocumento inválido → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'XX',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('error normativo AMB-5C-01 → 422 con ambiguityId', () => {
    // Categoría mixta: línea exonerada + línea gravada en misma categoría CAByS
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '01',
                numeroDocumento: 'EXO-001',
                nombreInstitucion: 'CR',
                fechaEmisionEX: '2026-01-01',
                tarifaExonerada: '13.00',
              },
            },
          ],
        },
        {
          numeroLinea: 2,
          cantidad: '1',
          precioUnitario: '50000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      lineasConCABYS: [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
        { numeroLinea: 2, codigoCABYS: '9000000000000' },
      ],
    });
    expect(res.statusCode).toBe(422);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-5C-01');
  });

  it('todas las respuestas incluyen Content-Type: application/json', () => {
    const responses = [
      post('/v1/calculos/documento', {
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      }),
      handler(makeEvent('GET', '/inexistente')),
    ];
    for (const res of responses) {
      expect(res.headers['Content-Type']).toBe('application/json');
    }
  });
});

// ─── Suite 3: Funcionalidades Fase 2 ─────────────────────────────────────────

describe('CalculadoraDocumentalFunction — Fase 2', () => {
  it('con lineasConCABYS: categorias presente en resumen', () => {
    const res = post('/v1/calculos/documento', {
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
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    const categorias = resumen['categorias'] as Record<string, unknown>;
    expect(categorias['totalServGravados']).toBe('1000.00000');
  });

  it('con otrosCargos: totalOtrosCargos y totalComprobante actualizados', () => {
    // 1000 + 130 + 500 = 1630
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      otrosCargos: [{ tipoDocumentoOC: '01', detalle: 'Cargo', montoCargo: '500' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    expect(resumen['totalOtrosCargos']).toBe('500.00000');
    expect(resumen['totalComprobante']).toBe('1630.00000');
  });

  it('REP: totalDescuentos e totalImpuesto ausentes (Condición 4)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'REP',
      lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '3000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    expect('totalDescuentos' in resumen).toBe(false);
    expect('totalImpuesto' in resumen).toBe(false);
    expect(resumen['totalComprobante']).toBe('3000.00000');
  });
});

// ─── Suite 4: DEV sin autenticación ──────────────────────────────────────────
//
// En DEV, API Gateway está configurado con AuthorizationType: NONE (condición IsProd=false).
// El handler no implementa autenticación propia — es responsabilidad de API Gateway.

describe('CalculadoraDocumentalFunction — DEV sin autenticación', () => {
  it('solicitud sin headers de autenticación es procesada correctamente', () => {
    const res = handler({
      routeKey: 'POST /calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'dev-test',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '500' }],
      }),
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(200);
  });
});

// ─── Suite 5: Regresión de rutas — detección de duplicación /v1 ───────────────
//
// API Gateway HTTP API (payload v2.0) incluye el stage en requestContext.http.path.
// La ruta SAM es POST /calculos/documento (sin stage).
// El path recibido por Lambda es /v1/calculos/documento (con stage).
//
// Si la ruta SAM volviera a incluir /v1 (POST /v1/calculos/documento),
// el path recibido sería /v1/v1/calculos/documento — estas pruebas lo detectan.

describe('CalculadoraDocumentalFunction — regresión de rutas', () => {
  it('path /v1/calculos/documento (con stage) retorna 200 — ruta correcta', () => {
    const res = handler({
      routeKey: 'POST /calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'route-test',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      }),
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(200);
  });

  it('path /v1/v1/calculos/documento (stage duplicado) retorna 404 — regresión detectada', () => {
    // Si la ruta SAM incluyera /v1, API Gateway entregaría /v1/v1/calculos/documento.
    const res = handler({
      routeKey: 'POST /v1/calculos/documento',
      rawPath: '/v1/v1/calculos/documento',
      requestContext: {
        requestId: 'duplicate-stage-test',
        http: { method: 'POST', path: '/v1/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      }),
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(404);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['error']).toBe('INVALID_REQUEST');
  });

  it('path /calculos/documento (sin stage) retorna 404 — no debe funcionar sin stage', () => {
    const res = handler({
      routeKey: 'POST /calculos/documento',
      rawPath: '/calculos/documento',
      requestContext: {
        requestId: 'no-stage-test',
        http: { method: 'POST', path: '/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      }),
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(404);
  });
});
