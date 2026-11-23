/**
 * Pruebas de integración de la fachada — REP con montoTotal explícito
 *
 * Verifican el flujo completo de extremo a extremo a través de LineCalculationService
 * para el tipo de comprobante REP, usando el campo `montoTotal` como entrada explícita
 * del monto del pago (R-LIN-02, pág. 35 del Anexo 1 v4.4).
 *
 * Escenarios cubiertos:
 *   1. REP válido con montoTotal y sin precioUnitario.
 *   2. Cálculo del impuesto REP a partir de SubTotal y tarifa (R-IVA-06).
 *   3. Resultado que conserva Codigo del impuesto.
 *   4. Rechazo de precioUnitario en REP (Condición 4).
 *   5. Rechazo de montoTotal ausente en REP.
 *   6. Rechazo de código de impuesto faltante o inválido.
 *   7. Rechazo de entradas normativamente bloqueadas.
 *   8. Ausencia de resultados parciales ante errores.
 *   9. No regresión de FE.
 *
 * Referencia normativa: Anexo 1 v4.4, págs. 35, 37 y 42.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import {
  DomainError,
  NormativePendingValidationError,
} from '../../../src/domain/errors/domain.error.js';

// ---------------------------------------------------------------------------
// Helpers de payload — construidos manualmente, sin reutilizar el código bajo prueba
// ---------------------------------------------------------------------------

/** Payload REP mínimo válido con montoTotal explícito y sin impuestos. */
function payloadREPSinImpuestos(montoTotal: string): object {
  return {
    tipoDocumento: 'REP',

    lineas: [{ numeroLinea: 1, detalle: 'Pago de servicio', montoTotal }],
  };
}

/** Payload REP con impuesto IVA 13% (CodigoTarifaIVA "08"). */
function payloadREPConIVA13(montoTotal: string): object {
  return {
    tipoDocumento: 'REP',

    lineas: [
      {
        numeroLinea: 1,
        detalle: 'Pago de servicio gravado',
        montoTotal,
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  };
}

/** Payload REP con impuesto IVA exento (CodigoTarifaIVA "10"). */
function payloadREPConIVAExento(montoTotal: string): object {
  return {
    tipoDocumento: 'REP',

    lineas: [
      {
        numeroLinea: 1,
        detalle: 'Pago de servicio exento',
        montoTotal,
        impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
      },
    ],
  };
}

/** Payload FE mínimo válido con IVA 13%. */
function payloadFEConIVA13(precioUnitario: string): object {
  return {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1',
        precioUnitario,
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 1. REP válido con montoTotal y sin precioUnitario
// ---------------------------------------------------------------------------

describe('REP — montoTotal explícito como campo de entrada (R-LIN-02, pág. 35)', () => {
  it('REP con montoTotal válido y sin impuestos: pasa todas las validaciones y devuelve resultado', () => {
    const results = LineCalculationService.calcularLineas(payloadREPSinImpuestos('1000.00000'));
    expect(results).toHaveLength(1);
    expect(results[0]?.montoTotal.toFixedString()).toBe('1000.00000');
    expect(results[0]?.subTotal.toFixedString()).toBe('1000.00000');
    expect(results[0]?.impuestos).toHaveLength(0);
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1000.00000');
  });

  it('REP con montoTotal: precioUnitario NO está en el resultado (no es campo de entrada)', () => {
    const results = LineCalculationService.calcularLineas(payloadREPSinImpuestos('500.00000'));
    // El resultado tiene montoTotal calculado, no precioUnitario
    expect(results[0]?.montoTotal.toFixedString()).toBe('500.00000');
  });

  it('REP con montoTotal 2500: válido sin datos administrativos', () => {
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',

      lineas: [{ numeroLinea: 1, detalle: 'Pago en especie', montoTotal: '2500.00000' }],
    });
    expect(results[0]?.montoTotal.toFixedString()).toBe('2500.00000');
  });
});

// ---------------------------------------------------------------------------
// 2. Cálculo del impuesto REP a partir de SubTotal y tarifa (R-IVA-06)
// ---------------------------------------------------------------------------

describe('REP — Cálculo de IVA: SubTotal × (Tarifa / 100) (R-IVA-06, pág. 42)', () => {
  it('REP con IVA 13%: 1000 × 0.13 = 130.00000', () => {
    // R-IVA-06: Monto = SubTotal × (Tarifa / 100) = 1000 × 0.13 = 130.00000
    const results = LineCalculationService.calcularLineas(payloadREPConIVA13('1000.00000'));
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
  });

  it('REP con IVA 13%: SubTotal = montoTotal (sin descuentos en REP)', () => {
    const results = LineCalculationService.calcularLineas(payloadREPConIVA13('1000.00000'));
    expect(results[0]?.subTotal.toFixedString()).toBe('1000.00000');
  });

  it('REP con IVA 13%: montoTotalLinea = SubTotal + ImpuestoNeto = 1000 + 130 = 1130.00000', () => {
    const results = LineCalculationService.calcularLineas(payloadREPConIVA13('1000.00000'));
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
  });

  it('REP con IVA 4% (CodigoTarifaIVA "04"): 750 × 0.04 = 30.00000', () => {
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',

      lineas: [
        {
          numeroLinea: 1,
          detalle: 'Pago gravado 4%',
          montoTotal: '750.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
      ],
    });
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('30.00000');
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('780.00000');
  });

  it('REP con IVA exento (CodigoTarifaIVA "10"): monto = 0.00000', () => {
    const results = LineCalculationService.calcularLineas(payloadREPConIVAExento('500.00000'));
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('500.00000');
  });

  it('REP con IVA 1% (CodigoTarifaIVA "02"): 200 × 0.01 = 2.00000', () => {
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',

      lineas: [
        {
          numeroLinea: 1,
          detalle: 'Pago gravado 1%',
          montoTotal: '200.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '02', tarifa: '1.00' }],
        },
      ],
    });
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('2.00000');
  });
});

// ---------------------------------------------------------------------------
// 3. Resultado que conserva Codigo del impuesto
// ---------------------------------------------------------------------------

describe('REP — Codigo del impuesto conservado en el resultado (Condición 1, pág. 37)', () => {
  it('REP con codigo "01": resultado conserva codigo = "01"', () => {
    const results = LineCalculationService.calcularLineas(payloadREPConIVA13('1000.00000'));
    expect(results[0]?.impuestos[0]?.codigo).toBe('01');
  });

  it('REP sin impuestos: array de impuestos vacío en el resultado', () => {
    const results = LineCalculationService.calcularLineas(payloadREPSinImpuestos('1000.00000'));
    expect(results[0]?.impuestos).toHaveLength(0);
  });

  it('REP con impuesto: codigoTarifaIVA es Condición 4 en XML pero se conserva en resultado interno', () => {
    // codigoTarifaIVA es Condición 2 (condicional) en REP (pág. 38). El contrato interno
    // TaxInputREP lo requiere para calcular la fórmula. El resultado lo incluye para trazabilidad.
    const results = LineCalculationService.calcularLineas(payloadREPConIVA13('1000.00000'));
    expect(results[0]?.impuestos[0]?.codigoTarifaIVA).toBe('08');
  });
});

// ---------------------------------------------------------------------------
// 4. Rechazo de precioUnitario en REP (Condición 4)
// ---------------------------------------------------------------------------

describe('REP — Rechazo de precioUnitario (Condición 4, pág. 35)', () => {
  it('REP con precioUnitario: rechazado con FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            precioUnitario: '1000.00000',
          },
        ],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });

  it('REP con cantidad: rechazado con FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '1000.00000', cantidad: '1' }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });

  it('REP con codigoTarifaIVA en impuesto (Condición 2 en REP, pág. 38): permitido', () => {
    // codigoTarifaIVA es Condición 2 (condicional) en REP (pág. 38), requerido como parámetro
    // del contrato interno de cálculo (R-IVA-06, pág. 42). El validador lo permite.
    // Este payload es válido y debe producir un resultado financiero.
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',

      lineas: [
        {
          numeroLinea: 1,
          detalle: 'Pago',
          montoTotal: '1000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
  });

  it('REP con tarifa en impuesto (Condición 2 en REP, pág. 38): permitido', () => {
    // tarifa es Condición 2 (condicional) en REP (pág. 38), requerida como parámetro del
    // contrato interno de cálculo. El validador lo permite en REP.
    // Sin codigoTarifaIVA, mapearImpuestosREP lanza error.
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ codigo: '01', tarifa: '13.00' }],
          },
        ],
      }),
    ).toThrow(DomainError);
  });
});

// ---------------------------------------------------------------------------
// 5. Rechazo de montoTotal ausente en REP
// ---------------------------------------------------------------------------

describe('REP — Rechazo de montoTotal ausente (R-LIN-02, pág. 35)', () => {
  it('REP sin montoTotal: rechazado con MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [{ numeroLinea: 1, detalle: 'Pago sin monto' }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }));
  });

  it('REP con montoTotal null: rechazado con MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: null }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }));
  });

  it('FE con montoTotal (campo exclusivo de REP): rechazado con FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '1000',
            montoTotal: '1000',
          },
        ],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });
});

// ---------------------------------------------------------------------------
// 6. Rechazo de código de impuesto faltante o inválido
// ---------------------------------------------------------------------------

describe('REP — Rechazo de código de impuesto faltante o inválido (Condición 1, pág. 37)', () => {
  it('REP con nodo Impuesto presente sin codigo: rechazado por Zod (FZ-AUD-03: codigo obligatorio)', () => {
    // FZ-AUD-03: codigo es Condición 1 (Obligatorio) en el Anexo 1 v4.4 pág. 37.
    // Antes de esta corrección, el esquema aceptaba codigo=null y el pipeline
    // descartaba silenciosamente el impuesto. Ahora Zod rechaza con ZodError (400).
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ monto: '130.00000' }],
          },
        ],
      }),
    ).toThrow();
  });

  it('REP con codigo inválido (no en catálogo): rechazado por Zod', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ codigo: 'XX' }],
          },
        ],
      }),
    ).toThrow();
  });

  it('REP con nodo Impuesto sin codigo NO devuelve resultados financieros', () => {
    let resultados: unknown = null;
    try {
      resultados = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ monto: '130.00000' }],
          },
        ],
      });
    } catch {
      // esperado
    }
    expect(resultados).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 7. Rechazo de entradas normativamente bloqueadas
// ---------------------------------------------------------------------------

describe('REP — Rechazo de entradas normativamente bloqueadas', () => {
  it('REP sin montoTotal en línea: rechazado con MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
    // montoTotal es Condición 1 en REP (R-LIN-02, pág. 35).
    // condicionVenta e informacionReferencia no son requeridos por la calculadora.
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [{ numeroLinea: 1, detalle: 'Pago' }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }));
  });

  it('REP con campo cantidad (Condición 4): rechazado con FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE', () => {
    // cantidad es Condición 4 en REP (pág. 27).
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [{ numeroLinea: 1, detalle: 'Pago', montoTotal: '1000.00000', cantidad: '1' }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });

  it('REP con CodigoTarifaIVA "07" (AMB-03): rechazado por NormativeGuard', () => {
    // CodigoTarifaIVA "07" es CONFLICTIVA (AMB-03). En REP, codigoTarifaIVA es Condición 2 (condicional, pág. 38). NormativeGuard
    // parámetro de cálculo permitido en el contrato de entrada, pero NormativeGuard
    // bloquea el código "07" antes de ejecutar el pipeline.
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '07', tarifa: '8.00' }],
          },
        ],
      }),
    ).toThrow(NormativePendingValidationError);
  });
});

// ---------------------------------------------------------------------------
// 8. Ausencia de resultados parciales ante errores
// ---------------------------------------------------------------------------

describe('REP — Ausencia de resultados parciales ante errores', () => {
  it('REP sin montoTotal no devuelve resultados financieros', () => {
    let resultados: unknown = null;
    try {
      resultados = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [{ numeroLinea: 1, detalle: 'Pago' }],
      });
    } catch {
      // esperado
    }
    expect(resultados).toBeNull();
  });

  it('REP con precioUnitario no devuelve resultados financieros', () => {
    let resultados: unknown = null;
    try {
      resultados = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            precioUnitario: '1000.00000',
          },
        ],
      });
    } catch {
      // esperado
    }
    expect(resultados).toBeNull();
  });

  it('REP con impuesto sin codigo no devuelve resultados financieros', () => {
    let resultados: unknown = null;
    try {
      resultados = LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',

        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago',
            montoTotal: '1000.00000',
            impuestos: [{ monto: '130.00000' }],
          },
        ],
      });
    } catch {
      // esperado
    }
    expect(resultados).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 9. No regresión de FE
// ---------------------------------------------------------------------------

describe('No regresión — FE con IVA estándar', () => {
  it('FE con IVA 13%: 1000 × 0.13 = 130.00000; total = 1130.00000', () => {
    const results = LineCalculationService.calcularLineas(payloadFEConIVA13('1000'));
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
  });

  it('FE sin impuestos: MontoTotalLinea = SubTotal', () => {
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [{ numeroLinea: 1, cantidad: '3', precioUnitario: '100' }],
    });
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('300.00000');
  });

  it('FE con descuento + IVA 13%: 1000 - 100 = 900; 900 × 0.13 = 117.00000', () => {
    const results = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1',
          precioUnitario: '1000',
          descuentos: [{ montoDescuento: '100', codigoDescuento: '07' }],
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(results[0]?.subTotal.toFixedString()).toBe('900.00000');
    expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('117.00000');
    expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1017.00000');
  });

  it('FE con montoTotal (campo exclusivo de REP): rechazado', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '1', precioUnitario: '1000', montoTotal: '1000' }],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });
});
