/**
 * Pruebas del handler especializado CalculadoraLineaFunction (lambda.linea.ts).
 *
 * Verifica que el handler gestiona exclusivamente POST /v1/calculos/lineas,
 * rechaza rutas ajenas con 404, y preserva todos los contratos HTTP existentes.
 *
 * El helper de prueba invoca el handler directamente (sin servidor HTTP externo).
 */
import { describe, expect, it } from 'vitest';
import {
  handler,
  type APIGatewayProxyEventV2,
} from '../../../src/infrastructure/http/lambda.linea.js';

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
      requestId: `linea-test-${Date.now()}`,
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

describe('CalculadoraLineaFunction — separación de responsabilidades', () => {
  it('POST /v1/calculos/lineas retorna 200 con resultado correcto', () => {
    // 1 × 1000 = 1000; IVA 13% = 130; total = 1130
    const res = post('/v1/calculos/lineas', {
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
    const lineas = body['lineas'] as Array<Record<string, unknown>>;
    expect(lineas[0]?.['montoTotal']).toBe('1000.00000');
    expect(lineas[0]?.['montoTotalLinea']).toBe('1130.00000');
  });

  it('POST /v1/calculos/documento retorna 404 — no es responsabilidad de esta Lambda', () => {
    const res = post('/v1/calculos/documento', {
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

  it('método no permitido en ruta conocida retorna 404', () => {
    const res = handler(makeEvent('GET', '/v1/calculos/lineas'));
    expect(res.statusCode).toBe(404);
  });
});

// ─── Suite 2: Contratos HTTP preservados ─────────────────────────────────────

describe('CalculadoraLineaFunction — contratos HTTP', () => {
  it('JSON inválido → 400 INVALID_JSON', () => {
    const res = handler({
      routeKey: 'POST /v1/calculos/lineas',
      rawPath: '/v1/calculos/lineas',
      requestContext: { requestId: 'test', http: { method: 'POST', path: '/v1/calculos/lineas' } },
      headers: { 'content-type': 'application/json' },
      body: '{invalid}',
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('Content-Type incorrecto → 400 INVALID_CONTENT_TYPE', () => {
    const res = handler(makeEvent('POST', '/v1/calculos/lineas', {}, 'text/plain'));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('body base64 → 400 INVALID_JSON', () => {
    const res = handler({
      routeKey: 'POST /v1/calculos/lineas',
      rawPath: '/v1/calculos/lineas',
      requestContext: { requestId: 'test', http: { method: 'POST', path: '/v1/calculos/lineas' } },
      headers: { 'content-type': 'application/json' },
      body: Buffer.from('{}').toString('base64'),
      isBase64Encoded: true,
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('tipoDocumento inválido → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'XX',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('error normativo AMB-02 → 422 UNPROCESSABLE_REQUEST con ambiguityId', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          impuestos: [{ codigo: '02', tarifa: '10' }],
        },
      ],
    });
    expect(res.statusCode).toBe(422);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-02');
  });

  it('todas las respuestas incluyen Content-Type: application/json', () => {
    const responses = [
      post('/v1/calculos/lineas', {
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

// ─── Suite 3: Todos los tipos de comprobante ──────────────────────────────────

describe('CalculadoraLineaFunction — todos los tipos de comprobante', () => {
  it('FE, FEE, FEC, TE, NC, ND, REP retornan 200', () => {
    const casos = [
      { tipoDocumento: 'FE', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
      { tipoDocumento: 'FEC', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
      { tipoDocumento: 'TE', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
      { tipoDocumento: 'NC', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
      { tipoDocumento: 'ND', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
      {
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '100',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
          },
        ],
      },
      { tipoDocumento: 'REP', lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '100' }] },
    ];
    for (const caso of casos) {
      const res = post('/v1/calculos/lineas', caso);
      expect(res.statusCode, `tipoDocumento=${caso.tipoDocumento}`).toBe(200);
    }
  });
});

// ─── Suite 4: DEV sin autenticación (verificación de contrato) ────────────────
//
// En DEV, API Gateway está configurado con AuthorizationType: NONE (condición IsProd=false).
// El handler no implementa autenticación propia — la autenticación es
// responsabilidad exclusiva de la infraestructura (API Gateway).
// Esta suite verifica que el handler procesa solicitudes sin credenciales.

describe('CalculadoraLineaFunction — DEV sin autenticación', () => {
  it('solicitud sin headers de autenticación es procesada correctamente', () => {
    // Simula una solicitud DEV sin x-amz-date ni Authorization
    const res = handler({
      routeKey: 'POST /calculos/lineas',
      rawPath: '/v1/calculos/lineas',
      requestContext: {
        requestId: 'dev-test',
        http: { method: 'POST', path: '/v1/calculos/lineas' },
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
// La ruta SAM es POST /calculos/lineas (sin stage).
// El path recibido por Lambda es /v1/calculos/lineas (con stage).
//
// Si la ruta SAM volviera a incluir /v1 (POST /v1/calculos/lineas),
// el path recibido sería /v1/v1/calculos/lineas — estas pruebas lo detectan.

describe('CalculadoraLineaFunction — regresión de rutas', () => {
  it('path /v1/calculos/lineas (con stage) retorna 200 — ruta correcta', () => {
    // requestContext.http.path incluye el stage: /v1/calculos/lineas
    const res = handler({
      routeKey: 'POST /calculos/lineas',
      rawPath: '/v1/calculos/lineas',
      requestContext: {
        requestId: 'route-test',
        http: { method: 'POST', path: '/v1/calculos/lineas' },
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

  it('path /v1/v1/calculos/lineas (stage duplicado) retorna 404 — regresión detectada', () => {
    // Si la ruta SAM incluyera /v1, API Gateway entregaría /v1/v1/calculos/lineas.
    // El handler debe rechazarlo con 404 — no debe procesar rutas con stage duplicado.
    const res = handler({
      routeKey: 'POST /v1/calculos/lineas',
      rawPath: '/v1/v1/calculos/lineas',
      requestContext: {
        requestId: 'duplicate-stage-test',
        http: { method: 'POST', path: '/v1/v1/calculos/lineas' },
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

  it('path /calculos/lineas (sin stage) retorna 404 — no debe funcionar sin stage', () => {
    // Si API Gateway no incluyera el stage (configuración incorrecta),
    // el handler rechaza la ruta — fuerza la presencia del stage en el path.
    const res = handler({
      routeKey: 'POST /calculos/lineas',
      rawPath: '/calculos/lineas',
      requestContext: {
        requestId: 'no-stage-test',
        http: { method: 'POST', path: '/calculos/lineas' },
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
