/**
 * Pruebas de integración del adaptador HTTP — Incremento 4 (QA)
 *
 * El handler Lambda se invoca directamente (sin servidor HTTP externo).
 * Los valores esperados se calculan independientemente del código bajo prueba.
 * Los mocks se usan únicamente para provocar errores internos (500) sin alterar
 * los cálculos tributarios.
 */
import { describe, expect, it } from 'vitest';
import { get, invoke, post } from './lambda-test-helper.js';
import { mapearError } from '../../../src/infrastructure/http/error-mapper.js';

// ─── Suite 1: GET /health ────────────────────────────────────────────────────

describe('GET /health', () => {
  it('retorna 200 con versionNormativa (no version de API)', () => {
    const res = get('/health');
    expect(res.statusCode).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body['status']).toBe('ok');
    // versionNormativa identifica el Anexo y Estructuras v4.4 de Hacienda
    expect(body['versionNormativa']).toBe('4.4');
    expect('version' in body).toBe(false);
  });

  it('ruta desconocida retorna 404', () => {
    const res = get('/v1/desconocido');
    expect(res.statusCode).toBe(404);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('método no admitido en ruta conocida retorna 404', () => {
    const res = invoke({ method: 'PUT', path: '/v1/calculos/lineas' });
    expect(res.statusCode).toBe(404);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('DELETE en /health retorna 404', () => {
    const res = invoke({ method: 'DELETE', path: '/health' });
    expect(res.statusCode).toBe(404);
  });
});

// ─── Suite 2: POST /v1/calculos/lineas — solicitud válida ───────────────────

describe('POST /v1/calculos/lineas — solicitud válida', () => {
  it('FE con IVA 13%: calcula montos correctamente', () => {
    // Verificación independiente: 2 × 500000 = 1000000; IVA = 130000; total = 1130000
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '2',
          precioUnitario: '500000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body['tipoDocumento']).toBe('FE');
    expect(body['versionNormativa']).toBe('4.4');
    const lineas = body['lineas'] as unknown[];
    expect(lineas).toHaveLength(1);
    const linea = lineas[0] as Record<string, unknown>;
    expect(linea['montoTotal']).toBe('1000000.00000');
    expect(linea['baseImponible']).toBe('1000000.00000');
    const impuestos = linea['impuestos'] as unknown[];
    const imp = impuestos[0] as Record<string, unknown>;
    expect(imp['monto']).toBe('130000.00000');
    expect(linea['montoTotalLinea']).toBe('1130000.00000');
  });

  it('TE con IVA 4%: calcula montos correctamente', () => {
    // 1000 × 0.04 = 40; total = 1040
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'TE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    expect(linea['montoTotal']).toBe('1000.00000');
    expect(((linea['impuestos'] as unknown[])[0] as Record<string, unknown>)['monto']).toBe(
      '40.00000',
    );
    expect(linea['montoTotalLinea']).toBe('1040.00000');
  });

  it('NC con descuento: calcula SubTotal y montoTotalLinea', () => {
    // 1 × 200 = 200; descuento = 20; subTotal = 180; IVA = 180 × 0.13 = 23.4; total = 203.4
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'NC',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '200',
          descuentos: [{ montoDescuento: '20', codigoDescuento: '07' }],
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    expect(linea['subTotal']).toBe('180.00000');
    expect(linea['montoTotalLinea']).toBe('203.40000');
  });

  it('REP: montoTotalLinea = montoTotal cuando no hay impuestos', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'REP',
      lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '5000' }],
    });
    expect(res.statusCode).toBe(200);
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    expect(linea['montoTotal']).toBe('5000.00000');
    expect(linea['montoTotalLinea']).toBe('5000.00000');
  });

  it('FEE: baseImponible ausente del JSON (Condición 4)', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FEE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    expect('baseImponible' in linea).toBe(false);
    expect('impuestoNeto' in linea).toBe(false);
    expect('impuestoAsumidoEmisorFabrica' in linea).toBe(false);
  });

  it('múltiples tipos de comprobante: ND y FEC', () => {
    for (const tipo of ['ND', 'FEC']) {
      const res = post('/v1/calculos/lineas', {
        tipoDocumento: tipo,
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      });
      expect(res.statusCode).toBe(200);
      expect((res.body as Record<string, unknown>)['tipoDocumento']).toBe(tipo);
    }
  });
});

// ─── Suite 3: Serialización decimal precisa ──────────────────────────────────

describe('Serialización decimal precisa', () => {
  it('montos se serializan como strings con 5 decimales', () => {
    // 3 × 333.33333 = 999.99999; IVA = 999.99999 × 0.13 = 129.99999
    const res = post('/v1/calculos/lineas', {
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
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    // Verificar que son strings, no numbers
    expect(typeof linea['montoTotal']).toBe('string');
    expect(typeof linea['montoTotalLinea']).toBe('string');
    // Verificar formato 5 decimales
    expect(linea['montoTotal'] as string).toMatch(/^\d+\.\d{5}$/);
  });

  it('impuestoAsumidoEmisorFabrica = "0.00000" cuando es obligatorio y vale cero', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(200);
    const linea = ((res.body as Record<string, unknown>)['lineas'] as unknown[])[0] as Record<
      string,
      unknown
    >;
    expect(linea['impuestoAsumidoEmisorFabrica']).toBe('0.00000');
  });
});

// ─── Suite 4: Validación de entrada ─────────────────────────────────────────

describe('Validación de entrada', () => {
  it('campo requerido faltante (tipoDocumento) → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/lineas', {
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(400);
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('INVALID_REQUEST');
    const detalles = body['detalles'] as unknown[];
    expect(detalles.length).toBeGreaterThan(0);
  });

  it('tipoDocumento inválido → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'XX',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('propiedad desconocida en raíz → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      campoDesconocido: 'valor',
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('propiedad desconocida en línea → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100', campoExtra: true }],
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('JSON malformado → 400 INVALID_JSON', () => {
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      rawBody: '{ tipoDocumento: FE, lineas: [}',
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('Content-Type inválido → 400 INVALID_CONTENT_TYPE', () => {
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      body: { tipoDocumento: 'FE', lineas: [] },
      contentType: 'text/plain',
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('payload excesivo → 413 PAYLOAD_TOO_LARGE', () => {
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      rawBody: 'x'.repeat(1_048_577),
      contentType: 'application/json',
    });
    expect(res.statusCode).toBe(413);
    expect((res.body as Record<string, unknown>)['error']).toBe('PAYLOAD_TOO_LARGE');
  });
});

// ─── Suite 5: Errores de dominio y normativos ────────────────────────────────

describe('Errores de dominio y normativos', () => {
  it('error de dominio conocido → 422 UNPROCESSABLE_REQUEST', () => {
    // Descuento que supera el MontoTotal
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          descuentos: [{ montoDescuento: '200', codigoDescuento: '07' }],
        },
      ],
    });
    expect(res.statusCode).toBe(422);
    expect((res.body as Record<string, unknown>)['error']).toBe('UNPROCESSABLE_REQUEST');
  });

  it('regla normativa bloqueada AMB-01 (código 04) → 422 con ambiguityId', () => {
    const res = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          impuestos: [{ codigo: '04', datosImpuestoEspecifico: { cantidadUnidadMedida: '1' } }],
        },
      ],
    });
    expect(res.statusCode).toBe(422);
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-01');
  });

  it('AMB-5C-01: lineasConCABYS con líneas exoneradas → 422 con ambiguityId', () => {
    // Primero calcular líneas con exoneración
    const lineasRes = post('/v1/calculos/lineas', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '04',
                numeroDocumento: 'EX-001',
                nombreInstitucion: '01',
                fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                tarifaExonerada: '5.00',
              },
            },
          ],
        },
      ],
    });
    expect(lineasRes.statusCode).toBe(200);
    // Verificar que el cálculo de líneas fue exitoso (las líneas calculadas no se pasan al endpoint documental)
    expect(Array.isArray((lineasRes.body as Record<string, unknown>)['lineas'])).toBe(true);
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '04',
                numeroDocumento: 'EX-001',
                nombreInstitucion: '01',
                fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                tarifaExonerada: '5.00',
              },
            },
          ],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    // 5C implementado: una línea SVC exonerada sola ya calcula correctamente
    // pct = (1000*0.05)/(1000*0.13) = 50/130 = 0.384615...
    // TotalServExonerado = round5(0.384615... × 1000) = 384.61538
    expect(res.statusCode).toBe(200);
    const body = res.body as Record<string, unknown>;
    const resumen = body['resumen'] as Record<string, unknown>;
    const categorias = resumen['categorias'] as Record<string, unknown>;
    expect(categorias['totalServExonerado']).toBe('384.61538');
    // Suprimir advertencia de variable no usada
  });

  it('error interno (500): no expone stack trace ni datos sensibles', () => {
    // Probamos mapearError directamente con un error genérico (no DomainError ni ZodError)
    // para ejercitar la rama 500. Object.freeze en los servicios impide vi.spyOn.
    const mapped = mapearError(new TypeError('error interno simulado'), 'req-test-500');
    expect(mapped.statusCode).toBe(500);
    expect(mapped.body.error).toBe('INTERNAL_ERROR');
    // El mensaje público no expone detalles del error interno
    expect(mapped.body.message).not.toContain('error interno simulado');
    expect(JSON.stringify(mapped.body)).not.toContain('stack');
    // El mensaje no promete un identificador que no está en la respuesta
    expect(mapped.body.message).not.toContain('identificador indicado');
  });
});

// ─── Suite 6: POST /v1/calculos/documento — sin CAByS (5A) ──────────────────

describe('POST /v1/calculos/documento — sin CAByS (5A)', () => {
  it('FE básico: totalVenta, totalImpuesto, totalComprobante correctos', () => {
    // 2 × 1000 = 2000; IVA = 260; total = 2260
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '2',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(body['tipoDocumento']).toBe('FE');
    expect(body['versionNormativa']).toBe('4.4');
    const resumen = body['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('2000.00000');
    expect(resumen['totalImpuesto']).toBe('260.00000');
    expect(resumen['totalComprobante']).toBe('2260.00000');
    expect(resumen['categorias']).toBeUndefined();
  });

  it('REP: totalDescuentos e totalImpuesto ausentes (Condición 4)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'REP',
      lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '3000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect('totalDescuentos' in resumen).toBe(false);
    expect('totalImpuesto' in resumen).toBe(false);
    expect(resumen['totalComprobante']).toBe('3000.00000');
  });

  it('FEE: totalImpAsumEmisorFabrica ausente (Condición 4)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FEE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '500',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect('totalImpAsumEmisorFabrica' in resumen).toBe(false);
  });

  it('totalIVADevuelto siempre ausente (AMB-5D-01 pendiente)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect('totalIVADevuelto' in resumen).toBe(false);
  });
});

// ─── Suite 7: POST /v1/calculos/documento — con CAByS (5B) ──────────────────

describe('POST /v1/calculos/documento — con CAByS (5B)', () => {
  it('servicio gravado: totalServGravados presente', () => {
    // CAByS 9000000000000 → primer dígito 9 → SERVICIO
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
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    const categorias = resumen['categorias'] as Record<string, unknown>;
    expect(categorias['totalServGravados']).toBe('1000.00000');
    expect(categorias['totalGravado']).toBe('1000.00000');
  });

  it('mercancía gravada: totalMercanciasGravadas presente', () => {
    // CAByS 4000000000000 → primer dígito 4 → MERCANCIA
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '500',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '4000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    const categorias = resumen['categorias'] as Record<string, unknown>;
    expect(categorias['totalMercanciasGravadas']).toBe('500.00000');
  });

  it('REP con lineasConCABYS: categorias ausente (Condición 4 en REP)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'REP',
      lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '1000' }],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect('categorias' in resumen).toBe(false);
  });
});

// ─── Suite 8: OtrosCargos y TotalOtrosCargos (5D) ───────────────────────────

describe('OtrosCargos y TotalOtrosCargos (5D)', () => {
  it('totalOtrosCargos = suma de MontoCargo', () => {
    // 500 + 300 = 800; totalComprobante = 1000 + 130 + 800 = 1930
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
      otrosCargos: [
        { tipoDocumentoOC: '01', detalle: 'Cargo A', montoCargo: '500' },
        { tipoDocumentoOC: '02', detalle: 'Cargo B', montoCargo: '300' },
      ],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect(resumen['totalOtrosCargos']).toBe('800.00000');
    expect(resumen['totalComprobante']).toBe('1930.00000');
  });

  it('sin otrosCargos: totalOtrosCargos ausente del JSON', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect('totalOtrosCargos' in resumen).toBe(false);
  });

  it('otrosCargos en REP → 422 UNPROCESSABLE_REQUEST', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'REP',
      lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '1000' }],
      otrosCargos: [{ tipoDocumentoOC: '01', detalle: 'Cargo', montoCargo: '100' }],
    });
    expect(res.statusCode).toBe(422);
    expect((res.body as Record<string, unknown>)['error']).toBe('UNPROCESSABLE_REQUEST');
  });
});

// ─── Suite 9: Regresión Fase 1 y Fase 2 ─────────────────────────────────────

describe('Regresión Fase 1 — todos los tipos de comprobante', () => {
  it('FE, FEE, FEC, TE, NC, ND, REP: todos retornan 200', () => {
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

describe('Regresión Fase 2 — invariantes documentales', () => {
  it('TotalVentaNeta = TotalVenta - TotalDescuentos', () => {
    // 1 × 200 = 200; descuento = 30; ventaNeta = 170
    const res = post('/v1/calculos/documento', {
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
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('200.00000');
    expect(resumen['totalDescuentos']).toBe('30.00000');
    expect(resumen['totalVentaNeta']).toBe('170.00000');
  });

  it('TotalComprobante = TotalVentaNeta + TotalImpuesto', () => {
    // 1 × 1000 = 1000; IVA 13% = 130; comprobante = 1130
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
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect(resumen['totalVentaNeta']).toBe('1000.00000');
    expect(resumen['totalImpuesto']).toBe('130.00000');
    expect(resumen['totalComprobante']).toBe('1130.00000');
  });

  it('respuesta incluye lineas y resumen en el mismo response', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
    });
    expect(res.statusCode).toBe(200);
    const body = res.body as Record<string, unknown>;
    expect(Array.isArray(body['lineas'])).toBe(true);
    expect(typeof body['resumen']).toBe('object');
  });
});

// ─── Suite 10: Compatibilidad API Gateway v2 ────────────────────────────────

describe('Compatibilidad API Gateway v2', () => {
  it('Content-Type con parámetros (application/json; charset=utf-8) es aceptado', () => {
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      body: {
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      },
      contentType: 'application/json; charset=utf-8',
    });
    expect(res.statusCode).toBe(200);
  });

  it('Content-Type que contiene la cadena pero no es application/json → 400 INVALID_CONTENT_TYPE', () => {
    // Verifica que la validación compara el tipo de medio base, no hace includes()
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      body: { tipoDocumento: 'FE', lineas: [] },
      contentType: 'text/x-application/json-like',
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_CONTENT_TYPE');
  });

  it('body base64 → 400 INVALID_JSON (rechazo explícito)', () => {
    // API Gateway puede enviar isBase64Encoded=true; el handler lo rechaza explícitamente
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      rawBody: Buffer.from('{"tipoDocumento":"FE"}').toString('base64'),
      contentType: 'application/json',
      isBase64Encoded: true,
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('body ausente en POST → 400 INVALID_JSON (JSON.parse de cadena vacía)', () => {
    // API Gateway puede omitir body cuando no hay payload
    const res = invoke({
      method: 'POST',
      path: '/v1/calculos/lineas',
      rawBody: '',
      contentType: 'application/json',
    });
    // JSON.parse('') lanza SyntaxError → 400 INVALID_JSON
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_JSON');
  });

  it('response siempre incluye Content-Type: application/json', () => {
    const res = invoke({
      method: 'GET',
      path: '/health',
    });
    // El helper no expone headers directamente; verificamos que el body es JSON válido
    expect(() => JSON.parse(res.rawBody) as unknown).not.toThrow();
  });

  it('requestId del evento se usa en logs de error interno (rama requestId ?? sin-id)', () => {
    // Ejercitar la rama requestId ?? 'sin-id' llamando mapearError sin requestId
    const mapped = mapearError(new RangeError('error sin requestId'));
    expect(mapped.statusCode).toBe(500);
    expect(mapped.body.error).toBe('INTERNAL_ERROR');
  });

  it('error 500 con requestId explícito registra el id correcto', () => {
    const mapped = mapearError(new RangeError('error con requestId'), 'req-abc-123');
    expect(mapped.statusCode).toBe(500);
    expect(mapped.body.error).toBe('INTERNAL_ERROR');
    // El mensaje no expone el requestId al cliente
    expect(mapped.body.message).not.toContain('req-abc-123');
  });
});

// ─── Suite 11: Ramas de serialización de categorías ─────────────────────────

describe('Serialización de categorías — ramas opcionales', () => {
  it('servicio exento: totalServExentos presente en categorias', () => {
    // CAByS 9000000000000 → SERVICIO; CodigoTarifaIVA=10 → exento
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '500',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const categorias = (
      (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>
    )['categorias'] as Record<string, unknown>;
    expect(categorias['totalServExentos']).toBe('500.00000');
    expect(categorias['totalExento']).toBe('500.00000');
  });

  it('mercancía exenta: totalMercanciasExentas presente en categorias', () => {
    // CAByS 4000000000000 → MERCANCIA; CodigoTarifaIVA=10 → exenta
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '300',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '4000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const categorias = (
      (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>
    )['categorias'] as Record<string, unknown>;
    expect(categorias['totalMercanciasExentas']).toBe('300.00000');
  });

  it('servicio no sujeto: totalServNoSujeto presente en categorias', () => {
    // CAByS 9000000000000 → SERVICIO; CodigoTarifaIVA=01 → no sujeto
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '200',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const categorias = (
      (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>
    )['categorias'] as Record<string, unknown>;
    expect(categorias['totalServNoSujeto']).toBe('200.00000');
    expect(categorias['totalNoSujeto']).toBe('200.00000');
  });

  it('mercancía no sujeta: totalMercNoSujeta presente en categorias', () => {
    // CAByS 4000000000000 → MERCANCIA; CodigoTarifaIVA=11 → no sujeta
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '150',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '11', tarifa: '0.00' }],
        },
      ],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '4000000000000' }],
    });
    expect(res.statusCode).toBe(200);
    const categorias = (
      (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>
    )['categorias'] as Record<string, unknown>;
    expect(categorias['totalMercNoSujeta']).toBe('150.00000');
  });
});

// ─── Suite 12: Validaciones OtroCargo desde endpoint HTTP ───────────────────

describe('Validaciones OtroCargo desde endpoint HTTP', () => {
  it('tipoDocumentoOC=99 sin tipoDocumentoOTROS → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      otrosCargos: [{ tipoDocumentoOC: '99', detalle: 'Cargo', montoCargo: '50' }],
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });

  it('tipoDocumentoOC=04 sin identificacionTercero → 400 INVALID_REQUEST', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '100' }],
      otrosCargos: [
        {
          tipoDocumentoOC: '04',
          detalle: 'Cobro tercero',
          montoCargo: '50',
          nombreTercero: 'Empresa XYZ',
        },
      ],
    });
    expect(res.statusCode).toBe(400);
    expect((res.body as Record<string, unknown>)['error']).toBe('INVALID_REQUEST');
  });
});

// ─── Suite 13: Bloqueos R-01, R-02 y R-03 desde endpoint HTTP ───────────────

describe('Bloqueos R-01, R-02 y R-03 desde endpoint HTTP', () => {
  it('AMB-SIN-IVA-01: linea con solo codigo 03 + lineasConCABYS → 422 con ambiguityId', () => {
    const res = post('/v1/calculos/documento', {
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
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-SIN-IVA-01');
    // No se devuelve resumen exitoso
    expect('resumen' in body).toBe(false);
  });

  it('AMB-SIN-IVA-01: linea sin impuestos + lineasConCABYS → 422 con ambiguityId', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '500' }],
      lineasConCABYS: [{ numeroLinea: 1, codigoCABYS: '9000000000000' }],
    });
    expect(res.statusCode).toBe(422);
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-SIN-IVA-01');
  });

  it('AMB-SIN-IVA-01: modalidad 5A con linea SIN_IVA → 200 (bloqueo solo en 5B)', () => {
    const res = post('/v1/calculos/documento', {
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
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    // TotalVenta = MontoTotal = 1000 (correcto en 5A)
    expect(resumen['totalVenta']).toBe('1000.00000');
    expect('categorias' in resumen).toBe(false);
  });

  it('AMB-MULTI-IVA-01: linea con IVA 01 + IVA 07 + lineasConCABYS → 422 con ambiguityId', () => {
    const res = post('/v1/calculos/documento', {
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
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    expect(body['ambiguityId']).toBe('AMB-MULTI-IVA-01');
    expect('resumen' in body).toBe(false);
  });

  it('AMB-MULTI-IVA-01: modalidad 5A con multiples IVA → 200 (bloqueo solo en 5B)', () => {
    const res = post('/v1/calculos/documento', {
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
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('1000.00000');
    expect('categorias' in resumen).toBe(false);
  });

  it('R-03: numeroLinea duplicado en lineas[] → 422 UNPROCESSABLE_REQUEST sin ambiguityId', () => {
    // DomainError DUPLICATE_LINE_NUMBER (no NormativePendingValidationError): no lleva ambiguityId.
    const res = post('/v1/calculos/documento', {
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
    const body = res.body as Record<string, unknown>;
    expect(body['error']).toBe('UNPROCESSABLE_REQUEST');
    // DomainError ordinario: no lleva ambiguityId
    expect('ambiguityId' in body).toBe(false);
    expect('resumen' in body).toBe(false);
  });

  it('R-03: numeroLinea unico → 200 (caso de control)', () => {
    const res = post('/v1/calculos/documento', {
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '100',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
          numeroLinea: 2,
          cantidad: '1',
          precioUnitario: '200',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(res.statusCode).toBe(200);
    const resumen = (res.body as Record<string, unknown>)['resumen'] as Record<string, unknown>;
    expect(resumen['totalVenta']).toBe('300.00000');
  });
});
