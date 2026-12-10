/**
 * Pruebas del handler CalculatorFunction (calculator.ts).
 *
 * Verifica que el handler gestiona exclusivamente POST /v1/calculos/documento,
 * rechaza rutas ajenas con 404, y preserva todos los contratos HTTP existentes.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { mapearError } from '../../../src/infrastructure/http/error-mapper.js';
import {
  handler,
  type APIGatewayProxyEventV2,
} from '../../../src/infrastructure/http/calculator.js';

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

async function post(path: string, body: unknown): ReturnType<typeof handler> {
  return handler(makeEvent('POST', path, body));
}

// ─── Suite 1: Separación de responsabilidades ─────────────────────────────────

describe('CalculatorFunction — separación de responsabilidades', () => {
  it('POST /v1/calculos/documento retorna 200 con resumen correcto', async () => {
    // 1 × 1000 = 1000; IVA 13% = 130; total = 1130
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
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    const resumen = body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('1000.00000');
    expect(resumen['totalImpuesto']).toBe('130.00000');
    expect(resumen['totalComprobante']).toBe('1130.00000');
  });

  it('POST /v1/calculos/lineas retorna 404 — no es responsabilidad de esta Lambda', async () => {
    const res = await post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(404);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('GET /health retorna 404 — no expuesto en esta Lambda', async () => {
    const res = await handler(makeEvent('GET', '/health'));
    expect(res.statusCode).toBe(404);
  });

  it('ruta inexistente retorna 404', async () => {
    const res = await handler(makeEvent('GET', '/v1/inexistente'));
    expect(res.statusCode).toBe(404);
  });
});

// ─── Suite 2: Contratos HTTP preservados ─────────────────────────────────────

describe('CalculatorFunction — contratos HTTP', () => {
  it('JSON inválido → 400 INVALID_JSON', async () => {
    const res = await handler({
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

  it('Content-Type incorrecto → 400 INVALID_CONTENT_TYPE', async () => {
    const res = await handler(makeEvent('POST', '/v1/calculos/documento', {}, 'text/plain'));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('tipoDocumento inválido → 400 INVALID_REQUEST', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'XX',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('error normativo AMB-5C-01 → 422 con ambiguityId', async () => {
    // Categoría mixta: línea exonerada + línea gravada en misma categoría CAByS
    const res = await post('/v1/calculos/documento', {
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

  it('todas las respuestas incluyen Content-Type: application/json', async () => {
    const responses = await Promise.all([
      post('/v1/calculos/documento', {
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      }),
      handler(makeEvent('GET', '/inexistente')),
    ]);
    for (const res of responses) {
      expect((res as { headers: Record<string, string> }).headers['Content-Type']).toBe(
        'application/json',
      );
    }
  });
});

// ─── Suite 3: Funcionalidades Fase 2 ─────────────────────────────────────────

describe('CalculatorFunction — Fase 2', () => {
  it('con lineasConCABYS: categorias presente en resumen', async () => {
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
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    const categorias = resumen['categorias'] as Record<string, unknown>;
    expect(categorias['totalServGravados']).toBe('1000.00000');
  });

  it('con otrosCargos: totalOtrosCargos y totalComprobante actualizados', async () => {
    // 1000 + 130 + 500 = 1630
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

  it('REP: totalDescuentos e totalImpuesto ausentes (Condición 4)', async () => {
    const res = await post('/v1/calculos/documento', {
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

describe('CalculatorFunction — DEV sin autenticación', () => {
  it('solicitud sin headers de autenticación es procesada correctamente', async () => {
    const res = await handler({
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

describe('CalculatorFunction — regresión de rutas', () => {
  it('path /v1/calculos/documento (con stage) retorna 200 — ruta correcta', async () => {
    const res = await handler({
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

  it('path /v1/v1/calculos/documento (stage duplicado) retorna 404 — regresión detectada', async () => {
    // Si la ruta SAM incluyera /v1, API Gateway entregaría /v1/v1/calculos/documento.
    const res = await handler({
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

  it('path /calculos/documento (sin stage) retorna 404 — no debe funcionar sin stage', async () => {
    const res = await handler({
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

// ─── Suite 6: Validación de transporte ─────────────────────────────────────────────────

describe('CalculatorFunction — validación de transporte', () => {
  it('payload > 1 MiB → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await handler({
      routeKey: 'POST /v1/calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'big',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(1_048_577),
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(413);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('PAYLOAD_TOO_LARGE');
  });

  it('Content-Type con charset es aceptado', async () => {
    const res = await handler(
      makeEvent(
        'POST',
        '/v1/calculos/documento',
        { tipoDocumento: 'FE', lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }] },
        'application/json; charset=utf-8',
      ),
    );
    expect(res.statusCode).toBe(200);
  });

  it('body vacío → 400 INVALID_JSON', async () => {
    const res = await handler({
      routeKey: 'POST /v1/calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'empty',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: '',
      isBase64Encoded: false,
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('isBase64Encoded=true → 400 INVALID_JSON', async () => {
    const res = await handler({
      routeKey: 'POST /v1/calculos/documento',
      rawPath: '/v1/calculos/documento',
      requestContext: {
        requestId: 'b64',
        http: { method: 'POST', path: '/v1/calculos/documento' },
      },
      headers: { 'content-type': 'application/json' },
      body: Buffer.from('{"tipoDocumento":"FE"}').toString('base64'),
      isBase64Encoded: true,
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('campo desconocido en raíz → 400 INVALID_REQUEST', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      campoDesconocido: 'valor',
    });
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('error 500 no expone stack trace ni detalles internos', () => {
    const mapped = mapearError(new TypeError('error interno simulado'), 'req-500');
    expect(mapped.statusCode).toBe(500);
    expect(mapped.body.error).toBe('INTERNAL_ERROR');
    expect(mapped.body.message).not.toContain('error interno simulado');
    expect(JSON.stringify(mapped.body)).not.toContain('stack');
  });
});

// ─── Suite 7: Invariantes documentales ───────────────────────────────────────────────

describe('CalculatorFunction — invariantes documentales', () => {
  it('TotalVentaNeta = TotalVenta - TotalDescuentos', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '200',
          descuentos: [{ montoDescuento: '30', codigoDescuento: '07' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    expect(resumen['totalVenta']).toBe('200.00000');
    expect(resumen['totalDescuentos']).toBe('30.00000');
    expect(resumen['totalVentaNeta']).toBe('170.00000');
  });

  it('TotalComprobante = TotalVentaNeta + TotalImpuesto', async () => {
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
    });
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    expect(resumen['totalVentaNeta']).toBe('1000.00000');
    expect(resumen['totalImpuesto']).toBe('130.00000');
    expect(resumen['totalComprobante']).toBe('1130.00000');
  });

  it('respuesta incluye lineas[] y resumen en el mismo response', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(Array.isArray(body['lineas'])).toBe(true);
    expect(typeof body['resumen']).toBe('object');
  });

  it('FE, FEE, FEC, TE, NC, ND, REP: todos retornan 200', async () => {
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
      const res = await post('/v1/calculos/documento', caso);
      expect(res.statusCode, `tipoDocumento=${caso.tipoDocumento}`).toBe(200);
    }
  });

  it('montos serializados como strings con 5 decimales', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '3',
          precioUnitario: '333.33333',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const linea = (
      (JSON.parse(res.body) as Record<string, unknown>)['lineas'] as Array<Record<string, unknown>>
    )[0];
    expect(typeof linea?.['montoTotal']).toBe('string');
    expect(linea?.['montoTotal'] as string).toMatch(/^\d+\.\d{5}$/);
  });

  it('bloqueo normativo AMB-SIN-IVA-01 con lineasConCABYS → 422', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '500' }],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(422);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-SIN-IVA-01');
  });

  it('numeroLinea duplicado → 422 UNPROCESSABLE_REQUEST sin ambiguityId', async () => {
    const res = await post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
          numeroLinea: 1,
          cantidad: '2',
          precioUnitario: '200',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(422);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect('ambiguityId' in body).toBe(false);
  });
});

// ─── Suite 8: Pruebas estructurales de seguridad (template SAM) ───────────────
//
// Analizan template.yaml directamente para detectar regresiones de configuración
// sin depender de infraestructura AWS desplegada.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Seguridad — configuración de autenticación en template SAM', () => {
  const templatePath = resolve(process.cwd(), 'template.yaml');
  let template: string;

  beforeAll(() => {
    template = readFileSync(templatePath, 'utf-8');
  });

  it('EnableIamAuth no existe en template.yaml', () => {
    expect(template).not.toContain('EnableIamAuth');
  });

  it('IsProd derivada de Environment=prod', () => {
    expect(template).toMatch(/IsProd:\s*!Equals\s*\[!Ref Environment,\s*prod\]/);
  });

  it('IsDev derivada de Environment (negación de IsProd)', () => {
    expect(template).toMatch(/IsDev:/);
    expect(template).toMatch(/!Not\s*\[!Equals\s*\[!Ref Environment,\s*prod\]\]/);
  });

  it('CalculatorRouteProd tiene AuthorizationType: AWS_IAM y Condition: IsProd', () => {
    expect(template).toContain('CalculatorRouteProd:');
    expect(template).toContain('AuthorizationType: AWS_IAM');
    expect(template).toContain('Condition: IsProd');
  });

  it('CalculatorRouteDev tiene AuthorizationType: NONE y Condition: IsDev', () => {
    expect(template).toContain('CalculatorRouteDev:');
    expect(template).toContain('AuthorizationType: NONE');
    expect(template).toContain('Condition: IsDev');
  });

  it('no existe evento HttpApi Calculate en CalculatorFunction', () => {
    // El evento SAM generaría una ruta sin AuthorizationType definido
    expect(template).not.toMatch(/Events:\s*\n\s+Calculate:/);
  });

  it('no existe ruta con RouteKey que incluya /v1/', () => {
    expect(template).not.toMatch(/RouteKey:.*\/v1\//);
  });

  it('ambas rutas apuntan a POST /calculos/documento', () => {
    const matches = [...template.matchAll(/RouteKey:\s*POST \/calculos\/documento/g)];
    expect(matches.length).toBe(2);
  });
});
