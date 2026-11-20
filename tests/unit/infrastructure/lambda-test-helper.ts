/**
 * Helper para pruebas de integración del handler Lambda.
 *
 * Invoca el handler directamente (sin servidor HTTP) simulando el contrato
 * de API Gateway v2. Permite pruebas de integración reales dentro del proceso
 * sin necesitar un entorno de despliegue externo.
 */
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from '../../../src/infrastructure/http/lambda.handler.js';
import { handler } from '../../../src/infrastructure/http/lambda.handler.js';

let requestCounter = 0;

export interface TestRequest {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  readonly contentType?: string;
  readonly rawBody?: string;
  readonly isBase64Encoded?: boolean;
}

export interface TestResponse {
  readonly statusCode: number;
  readonly body: unknown;
  readonly rawBody: string;
}

export function invoke(req: TestRequest): TestResponse {
  const requestId = `test-${++requestCounter}`;
  const contentType = req.contentType ?? 'application/json';

  let rawBody: string;
  if (req.rawBody !== undefined) {
    rawBody = req.rawBody;
  } else if (req.body !== undefined) {
    rawBody = JSON.stringify(req.body);
  } else {
    rawBody = '';
  }

  const event: APIGatewayProxyEventV2 = {
    routeKey: `${req.method} ${req.path}`,
    rawPath: req.path,
    requestContext: {
      requestId,
      http: { method: req.method, path: req.path },
    },
    headers: { 'content-type': contentType },
    body: rawBody,
    isBase64Encoded: req.isBase64Encoded ?? false,
  };

  const result: APIGatewayProxyResultV2 = handler(event);
  const parsedBody: unknown = ((): unknown => {
    try {
      return JSON.parse(result.body) as unknown;
    } catch {
      return result.body;
    }
  })();

  return { statusCode: result.statusCode, body: parsedBody, rawBody: result.body };
}

export function post(path: string, body: unknown): TestResponse {
  return invoke({ method: 'POST', path, body });
}

export function get(path: string): TestResponse {
  return invoke({ method: 'GET', path });
}
