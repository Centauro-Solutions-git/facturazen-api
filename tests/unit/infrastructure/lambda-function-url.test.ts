/**
 * Pruebas de compatibilidad del handler con Lambda Function URL (DT-04).
 *
 * Lambda Function URL emite eventos con el mismo formato HTTP v2 que
 * API Gateway HTTP API, con diferencias menores en el requestContext:
 * - routeKey siempre es "$default" (no "$connect" ni rutas específicas)
 * - headers normalizados a minúsculas
 * - host es el dominio de la Function URL (*.lambda-url.*.on.aws)
 *
 * Referencia: https://docs.aws.amazon.com/lambda/latest/dg/urls-invocation.html
 */
import { describe, expect, it } from 'vitest';
import {
  handler,
  type APIGatewayProxyEventV2,
} from '../../../src/infrastructure/http/lambda.handler.js';

// ─── Fábrica de eventos Function URL ─────────────────────────────────────────

function makeFunctionUrlEvent(
  method: string,
  path: string,
  body?: string,
  contentType = 'application/json',
  isBase64Encoded = false,
): APIGatewayProxyEventV2 {
  const base: APIGatewayProxyEventV2 = {
    routeKey: '$default',
    rawPath: path,
    requestContext: {
      requestId: `furl-test-${Date.now()}`,
      http: { method, path },
    },
    headers: {
      'content-type': contentType,
      host: 'abcdefghij.lambda-url.us-west-2.on.aws',
      'x-forwarded-for': '1.2.3.4',
      'x-forwarded-port': '443',
      'x-forwarded-proto': 'https',
    },
    isBase64Encoded,
  };
  if (body !== undefined) return { ...base, body };
  return base;
}

// ─── Suite 1: Formato de evento Function URL ──────────────────────────────────

describe('Lambda Function URL — formato de evento', () => {
  it('GET /health con routeKey=$default retorna 200', () => {
    const res = handler(makeFunctionUrlEvent('GET', '/health'));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['status']).toBe('ok');
    expect(body['versionNormativa']).toBe('4.4');
  });

  it('headers en minúsculas son reconocidos (Function URL normaliza a minúsculas)', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/lineas',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
        'application/json',
      ),
    );
    expect(res.statusCode).toBe(200);
  });

  it('Content-Type con charset es aceptado', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/lineas',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '500',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
        'application/json; charset=utf-8',
      ),
    );
    expect(res.statusCode).toBe(200);
  });

  it('ruta inexistente retorna 404', () => {
    const res = handler(makeFunctionUrlEvent('GET', '/v1/inexistente'));
    expect(res.statusCode).toBe(404);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('método no permitido en ruta conocida retorna 404', () => {
    const res = handler(makeFunctionUrlEvent('DELETE', '/v1/calculos/lineas'));
    expect(res.statusCode).toBe(404);
  });
});

// ─── Suite 2: Cuerpo base64 ───────────────────────────────────────────────────

describe('Lambda Function URL — cuerpo base64', () => {
  it('isBase64Encoded=true retorna 400 INVALID_JSON (JSON debe enviarse como texto)', () => {
    const base64Body = Buffer.from(JSON.stringify({ tipoDocumento: 'FE', lineas: [] })).toString(
      'base64',
    );
    const res = handler(
      makeFunctionUrlEvent('POST', '/v1/calculos/lineas', base64Body, 'application/json', true),
    );
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('isBase64Encoded=false con JSON válido es procesado correctamente', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/lineas',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '2',
              precioUnitario: '1000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
        'application/json',
        false,
      ),
    );
    expect(res.statusCode).toBe(200);
  });
});

// ─── Suite 3: POST /v1/calculos/lineas ───────────────────────────────────────

describe('Lambda Function URL — POST /v1/calculos/lineas', () => {
  it('solicitud válida FE retorna 200 con montos correctos', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/lineas',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '2.000',
              precioUnitario: '500000.00000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
      ),
    );
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body) as Record<string, unknown>;
    expect(body['tipoDocumento']).toBe('FE');
    const lineas = body['lineas'] as Array<Record<string, unknown>>;
    expect(lineas[0]?.['montoTotal']).toBe('1000000.00000');
    expect(lineas[0]?.['montoTotalLinea']).toBe('1130000.00000');
  });

  it('error normativo 422 — código 02 (selectivo de consumo) bloqueado por Guardia Normativa', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/lineas',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              impuestos: [{ codigo: '02', tarifa: '10' }],
            },
          ],
        }),
      ),
    );
    expect(res.statusCode).toBe(422);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe(
      'UNPROCESSABLE_REQUEST',
    );
  });

  it('JSON inválido retorna 400 INVALID_JSON', () => {
    const res = handler(
      makeFunctionUrlEvent('POST', '/v1/calculos/lineas', '{tipoDocumento: FE, lineas: [}'),
    );
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('Content-Type incorrecto retorna 400 INVALID_CONTENT_TYPE', () => {
    const res = handler(makeFunctionUrlEvent('POST', '/v1/calculos/lineas', '{}', 'text/plain'));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('body vacío retorna 400 INVALID_JSON', () => {
    const res = handler(makeFunctionUrlEvent('POST', '/v1/calculos/lineas', ''));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('body undefined retorna 400 INVALID_JSON', () => {
    const res = handler(makeFunctionUrlEvent('POST', '/v1/calculos/lineas'));
    expect(res.statusCode).toBe(400);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });
});

// ─── Suite 4: POST /v1/calculos/documento ────────────────────────────────────

describe('Lambda Function URL — POST /v1/calculos/documento', () => {
  it('solicitud válida FE retorna 200 con resumen documental', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/documento',
        JSON.stringify({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000000.00000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
        }),
      ),
    );
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    expect(resumen['totalVenta']).toBe('1000000.00000');
    expect(resumen['totalComprobante']).toBe('1130000.00000');
  });

  it('escenario 5C permitido — categoría con solo líneas exoneradas retorna 200', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/documento',
        JSON.stringify({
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
                    numeroDocumento: 'EXO-001-2026',
                    nombreInstitucion: 'CR',
                    fechaEmisionEX: '2026-01-01',
                    tarifaExonerada: '13.00',
                  },
                },
              ],
            },
          ],
          lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
        }),
      ),
    );
    expect(res.statusCode).toBe(200);
    const resumen = (JSON.parse(res.body) as Record<string, unknown>)['resumen'] as Record<
      string,
      unknown
    >;
    const categorias = resumen['categorias'] as Record<string, unknown> | undefined;
    expect(categorias).toBeDefined();
  });

  it('escenario 5C bloqueado — categoría mixta retorna 422', () => {
    const res = handler(
      makeFunctionUrlEvent(
        'POST',
        '/v1/calculos/documento',
        JSON.stringify({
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
                    numeroDocumento: 'EXO-001-2026',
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
              precioUnitario: '50000.00000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
            },
          ],
          lineasConCABYS: [
            { numeroLinea: 1, codigoCABYS: '9000000000000' },
            { numeroLinea: 2, codigoCABYS: '9000000000000' },
          ],
        }),
      ),
    );
    expect(res.statusCode).toBe(422);
    expect((JSON.parse(res.body) as Record<string, unknown>)['error']).toBe(
      'UNPROCESSABLE_REQUEST',
    );
  });
});

// ─── Suite 6: Envelope del handler vs respuesta HTTP de Function URL ─────────
//
// El handler retorna siempre un envelope { statusCode, headers, body }.
// Lambda Function URL transforma ese envelope en una respuesta HTTP real:
//   - envelope.statusCode  → código HTTP de la respuesta
//   - envelope.headers     → headers HTTP de la respuesta
//   - envelope.body        → body HTTP de la respuesta (string JSON)
//
// El smoke test HTTPS debe parsear el body directo, NO el envelope.
// aws lambda invoke retorna el envelope; la Function URL retorna el body.

describe('Lambda Function URL — envelope del handler vs respuesta HTTP', () => {
  it('el handler retorna un envelope con statusCode, headers y body como string', () => {
    const res = handler(makeFunctionUrlEvent('GET', '/health'));
    expect(res).toHaveProperty('statusCode');
    expect(res).toHaveProperty('headers');
    expect(res).toHaveProperty('body');
    expect(typeof res.body).toBe('string');
  });

  it('el body del envelope es JSON parseable — simula lo que recibe el cliente HTTP', () => {
    const res = handler(makeFunctionUrlEvent('GET', '/health'));
    // Function URL envía res.body como body HTTP; el cliente parsea esto directamente
    const clientBody = JSON.parse(res.body) as Record<string, unknown>;
    expect(clientBody['status']).toBe('ok');
    expect(clientBody['versionNormativa']).toBe('4.4');
    // El cliente NO recibe el envelope
    expect(clientBody['statusCode']).toBeUndefined();
    expect(clientBody['headers']).toBeUndefined();
  });

  it('el body del envelope en error es JSON parseable — simula respuesta HTTP de error', () => {
    const res = handler(makeFunctionUrlEvent('GET', '/v1/inexistente'));
    expect(res.statusCode).toBe(404);
    // Function URL envía HTTP 404 con este body como body HTTP
    const clientBody = JSON.parse(res.body) as Record<string, unknown>;
    expect(clientBody['error']).toBe('INVALID_REQUEST');
    expect(clientBody['statusCode']).toBeUndefined();
  });

  it('aws lambda invoke retorna el envelope; Function URL retorna solo el body', () => {
    // aws lambda invoke → escribe el envelope en archivo: {statusCode, headers, body}
    // Function URL      → el cliente recibe directamente envelope.body como body HTTP
    const envelope = handler(makeFunctionUrlEvent('GET', '/health'));

    // Simula lo que aws lambda invoke escribe en el archivo de salida
    const invokeResult = JSON.parse(JSON.stringify(envelope)) as typeof envelope;
    expect(invokeResult.statusCode).toBe(200); // smoke test invoke lee esto

    // Simula lo que el cliente HTTP recibe de Function URL
    const httpClientBody = JSON.parse(envelope.body) as Record<string, unknown>;
    expect(httpClientBody['status']).toBe('ok'); // smoke test HTTPS lee esto
    expect(httpClientBody['statusCode']).toBeUndefined(); // NO está en el body HTTP
  });
});

// ─── Suite 5: Headers de respuesta ───────────────────────────────────────────

describe('Lambda Function URL — headers de respuesta', () => {
  it('todas las respuestas incluyen Content-Type: application/json', () => {
    const responses = [
      handler(makeFunctionUrlEvent('GET', '/health')),
      handler(
        makeFunctionUrlEvent(
          'POST',
          '/v1/calculos/lineas',
          JSON.stringify({
            tipoDocumento: 'FE',
            lineas: [
              {
                numeroLinea: 1,
                cantidad: '1',
                precioUnitario: '1000',
                impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
              },
            ],
          }),
        ),
      ),
      handler(makeFunctionUrlEvent('GET', '/inexistente')),
      handler(makeFunctionUrlEvent('POST', '/v1/calculos/lineas', 'invalid-json')),
    ];
    for (const res of responses) {
      expect(res.headers['Content-Type']).toBe('application/json');
    }
  });
});
