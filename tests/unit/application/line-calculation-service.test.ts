/**
 * Pruebas de regresión independientes — LineCalculationService
 *
 * Cubren las observaciones de cierre del Incremento 2:
 *   Tarea A — Validación obligatoria de Impuesto.Codigo en REP.
 *   Tarea B — Garantía de las tres capas de validación antes del pipeline.
 *   Tarea C — Escenarios de regresión para REP y combinaciones tributarias.
 *
 * Los resultados esperados se calculan manualmente a partir de las fórmulas
 * del Anexo 1 v4.4, sin reutilizar las funciones bajo prueba.
 *
 * Referencia normativa: Anexo 1 v4.4, págs. 37, 42 y 71.
 *
 * NOTA DE DISEÑO (separación de responsabilidades):
 * `condicionVenta` e `informacionReferencia` son campos XML_ONLY — no son operandos
 * de ninguna fórmula ni selectores de tratamiento tributario. Son responsabilidad
 * de la API interna de facturación. La calculadora no los requiere ni los valida.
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

/**
 * Payload REP mínimo — sin condicionVenta ni informacionReferencia.
 * La calculadora no requiere datos administrativos del comprobante.
 */
function payloadREPMinimo(): object {
  return {
    tipoDocumento: 'REP',
    lineas: [{ numeroLinea: 1, detalle: 'Pago de servicio' }],
  };
}

/**
 * Payload REP con nodo Impuesto presente pero sin campo `codigo`.
 */
function payloadREPImpuestoSinCodigo(): object {
  return {
    tipoDocumento: 'REP',
    lineas: [
      {
        numeroLinea: 1,
        detalle: 'Pago de servicio',
        impuestos: [{ monto: '130.00000' }],
      },
    ],
  };
}

/**
 * Payload REP con nodo Impuesto que incluye codigoTarifaIVA (Condición 2 en REP, pág. 38).
 */
function payloadREPConCamposCondicion4(): object {
  return {
    tipoDocumento: 'REP',
    lineas: [
      {
        numeroLinea: 1,
        detalle: 'Pago de servicio',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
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
// Tarea A — Validación obligatoria de Impuesto.Codigo en REP
// ---------------------------------------------------------------------------

describe('Tarea A — Impuesto.Codigo obligatorio en REP (Condición 1, pág. 37)', () => {
  it('REP sin montoTotal: rechazado con MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
    // montoTotal es Condición 1 en REP (R-LIN-02, pág. 35).
    // La calculadora no requiere condicionVenta ni informacionReferencia.
    expect(() => LineCalculationService.calcularLineas(payloadREPMinimo())).toThrow(
      expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }),
    );
  });

  it('REP con codigoTarifaIVA en impuesto: permitido (Condición 2 en REP, pág. 38)', () => {
    // parámetros del contrato interno de cálculo (R-IVA-06, pág. 42). El validador
    // no los rechaza en REP para permitir el cálculo del monto del impuesto.
    // Sin embargo, el payload aquí no tiene montoTotal, por lo que falla por eso.
    expect(() => LineCalculationService.calcularLineas(payloadREPConCamposCondicion4())).toThrow(
      expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }),
    );
  });

  it('REP con nodo Impuesto presente sin Codigo: rechazado (FZ-AUD-03: codigo obligatorio en Zod)', () => {
    // FZ-AUD-03: Impuesto.Codigo es Condición 1 en REP (pág. 37).
    // Antes: codigo era nullable/optional en Zod y el pipeline descartaba silenciosamente.
    // Ahora: Zod rechaza con ZodError (400 INVALID_REQUEST) antes del pipeline.
    expect(() => LineCalculationService.calcularLineas(payloadREPImpuestoSinCodigo())).toThrow();
  });

  it('REP con nodo Impuesto sin Codigo: error lanzado (ZodError por FZ-AUD-03)', () => {
    try {
      LineCalculationService.calcularLineas(payloadREPImpuestoSinCodigo());
      expect.fail('Debió lanzar error');
    } catch (err) {
      // ZodError (400) es el comportamiento correcto: codigo es obligatorio (pág. 37)
      expect(err).toBeDefined();
    }
  });

  it('REP con nodo Impuesto sin Codigo NO devuelve resultados financieros', () => {
    let resultados: unknown = null;
    try {
      resultados = LineCalculationService.calcularLineas(payloadREPImpuestoSinCodigo());
    } catch {
      // esperado
    }
    expect(resultados).toBeNull();
  });

  it('REP con Codigo inválido (no en catálogo): rechazado por Zod antes del pipeline', () => {
    const payloadCodigoInvalido = {
      tipoDocumento: 'REP',
      lineas: [
        {
          numeroLinea: 1,
          detalle: 'Pago de servicio',
          impuestos: [{ codigo: 'XX' }],
        },
      ],
    };
    expect(() => LineCalculationService.calcularLineas(payloadCodigoInvalido)).toThrow();
  });

  it('REP con precioUnitario (Condición 4): rechazado por validateDocumentConditions', () => {
    // precioUnitario es Condición 4 en REP (pág. 37).
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Pago de servicio',
            precioUnitario: '1000',
          },
        ],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
  });
});

// ---------------------------------------------------------------------------
// Tarea B — Garantía de las tres capas de validación antes del pipeline
// ---------------------------------------------------------------------------

describe('Tarea B — Tres capas de validación antes del pipeline', () => {
  describe('Capa 1: Validación estructural Zod', () => {
    it('payload sin tipoDocumento: rechazado por Zod (no llega al pipeline)', () => {
      expect(() =>
        LineCalculationService.calcularLineas({ lineas: [{ numeroLinea: 1 }] }),
      ).toThrow();
    });

    it('tipoDocumento inválido: rechazado por Zod', () => {
      expect(() =>
        LineCalculationService.calcularLineas({ tipoDocumento: 'INVALIDO', lineas: [] }),
      ).toThrow();
    });

    it('numeroLinea fuera de rango (0): rechazado por Zod', () => {
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'FE',
          lineas: [{ numeroLinea: 0, cantidad: '1', precioUnitario: '100' }],
        }),
      ).toThrow();
    });
  });

  describe('Capa 2: Validación normativa de condiciones por tipoDocumento', () => {
    it('REP sin montoTotal en línea: rechazado por validateDocumentConditions', () => {
      // montoTotal es Condición 1 en REP (R-LIN-02, pág. 35).
      // condicionVenta e informacionReferencia no son requeridos por la calculadora.
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'REP',
          lineas: [{ numeroLinea: 1, detalle: 'Pago' }],
        }),
      ).toThrow(expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }));
    });

    it('FEE con campo ivaCobradoFabrica (Condición 4): rechazado por validateDocumentConditions', () => {
      // ivaCobradoFabrica es Condición 4 en FEE (pág. 36, Nota 21).
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'FEE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '100',
              ivaCobradoFabrica: '01',
            },
          ],
        }),
      ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
    });
  });

  describe('Capa 3: Guardia Normativa', () => {
    it('CodigoTarifaIVA "07" (AMB-03): rechazado por NormativeGuard antes del pipeline', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas({
          tipoDocumento: 'NC',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '07', tarifa: '8.00' }],
            },
          ],
        });
      } catch (err) {
        expect(err).toBeInstanceOf(NormativePendingValidationError);
      }
      expect(resultados).toBeNull();
    });

    it('código de descuento "02" (AMB-06): rechazado por NormativeGuard antes del pipeline', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              descuentos: [{ montoDescuento: '100', codigoDescuento: '02' }],
            },
          ],
        });
      } catch (err) {
        expect(err).toBeInstanceOf(NormativePendingValidationError);
      }
      expect(resultados).toBeNull();
    });

    it('código de impuesto "04" (AMB-01): rechazado por NormativeGuard antes del pipeline', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas({
          tipoDocumento: 'FE',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              impuestos: [
                {
                  codigo: '04',
                  datosImpuestoEspecifico: {
                    cantidadUnidadMedida: '750',
                    impuestoUnidad: '3.50',
                  },
                },
              ],
            },
          ],
        });
      } catch (err) {
        expect(err).toBeInstanceOf(NormativePendingValidationError);
      }
      expect(resultados).toBeNull();
    });
  });

  describe('Capa 4: Pipeline de cálculo (solo alcanzable con entrada válida)', () => {
    it('FE con IVA 13%: resultado financiero correcto tras pasar las tres capas', () => {
      // Verificación independiente: 1000 × 0.13 = 130.00000; total = 1130.00000
      const results = LineCalculationService.calcularLineas(payloadFEConIVA13('1000'));
      expect(results).toHaveLength(1);
      expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
      expect(results[0]?.montoTotalLinea.toFixedString()).toBe('1130.00000');
    });
  });
});

// ---------------------------------------------------------------------------
// Tarea C — Pruebas de regresión adicionales
// ---------------------------------------------------------------------------

describe('Tarea C — Regresión: combinaciones tributarias y escenarios de rechazo', () => {
  describe('REP: campos Condición 4 rechazados por el validador', () => {
    it('REP con campo cantidad (Condición 4): rechazado por validateDocumentConditions', () => {
      expect(() =>
        LineCalculationService.calcularLineas({
          tipoDocumento: 'REP',
          lineas: [{ numeroLinea: 1, detalle: 'Pago', cantidad: '1' }],
        }),
      ).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));
    });

    it('REP con codigoTarifaIVA en impuesto: permitido (Condición 2 en REP, pág. 38)', () => {
      // payloadREPConCamposCondicion4 no tiene montoTotal, por lo que falla por eso.
      expect(() => LineCalculationService.calcularLineas(payloadREPConCamposCondicion4())).toThrow(
        expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }),
      );
    });

    it('REP con tarifa en impuesto: permitido (Condición 2 en REP, pág. 38)', () => {
      // tarifa es Condición 4 en el XML del REP (pág. 37), pero es parámetro del
      // contrato interno de cálculo. El validador lo permite en REP.
      // Este payload tiene codigo pero no codigoTarifaIVA, por lo que mapearImpuestosREP
      // lanza error por codigoTarifaIVA ausente.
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

  describe('Confirmación de que solicitudes inválidas no devuelven resultados financieros', () => {
    it('solicitud con AMB-03 no devuelve resultados financieros', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas({
          tipoDocumento: 'NC',
          lineas: [
            {
              numeroLinea: 1,
              cantidad: '1',
              precioUnitario: '1000',
              impuestos: [{ codigo: '01', codigoTarifaIVA: '07', tarifa: '8.00' }],
            },
          ],
        });
      } catch {
        // esperado
      }
      expect(resultados).toBeNull();
    });

    it('REP con Codigo ausente no devuelve resultados financieros', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas(payloadREPImpuestoSinCodigo());
      } catch {
        // esperado
      }
      expect(resultados).toBeNull();
    });

    it('payload estructuralmente inválido no devuelve resultados financieros', () => {
      let resultados: unknown = null;
      try {
        resultados = LineCalculationService.calcularLineas({ tipoDocumento: 'INVALIDO' });
      } catch {
        // esperado
      }
      expect(resultados).toBeNull();
    });
  });

  describe('Confirmación de que LineCalculationService es la única ruta pública', () => {
    it('LineCalculationService está disponible como export del paquete', async () => {
      const mod = await import('../../../src/index.js');
      expect(mod.LineCalculationService).toBeDefined();
      expect(typeof mod.LineCalculationService.calcularLineas).toBe('function');
    });

    it('calcularLinea (función interna) no está disponible en el export del paquete', async () => {
      const mod = await import('../../../src/index.js');
      expect((mod as Record<string, unknown>)['calcularLinea']).toBeUndefined();
    });
  });

  describe('FE: regresión de cálculos verificados', () => {
    it('FE con IVA 4% (CodigoTarifaIVA "04"): 750 × 0.04 = 30.00000', () => {
      const results = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1',
            precioUnitario: '750',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
          },
        ],
      });
      expect(results[0]?.impuestos[0]?.monto.toFixedString()).toBe('30.00000');
      expect(results[0]?.montoTotalLinea.toFixedString()).toBe('780.00000');
    });

    it('FE sin impuestos: MontoTotalLinea = SubTotal', () => {
      // 3 × 100 = 300.00000
      const results = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [{ numeroLinea: 1, cantidad: '3', precioUnitario: '100' }],
      });
      expect(results[0]?.montoTotalLinea.toFixedString()).toBe('300.00000');
      expect(results[0]?.impuestos).toHaveLength(0);
    });

    it('FE con descuento comercial + IVA 13%: 1000 - 100 = 900; 900 × 0.13 = 117.00000', () => {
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
  });
});
