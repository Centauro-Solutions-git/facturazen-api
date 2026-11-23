/**
 * Pruebas de corrección QA-API-01 — FZ-AUD-01, FZ-AUD-02, FZ-AUD-03
 *
 * FZ-AUD-01: Asociación estable entre impuestos y exoneraciones.
 *   Antes de la corrección, stage6-exoneracion.ts correlacionaba taxResults[i]
 *   con impuestosInput[i] por índice. Al concatenar específicos+IVA en
 *   taxResultsPreExo, los índices dejaban de coincidir cuando el cliente enviaba
 *   IVA antes del específico. La exoneración se descartaba silenciosamente.
 *   Corrección: line-calculator.ts pasa solo ivaResults e impuestosIVAInput a
 *   calcularExoneraciones, garantizando correlación 1:1 independiente del orden.
 *
 * FZ-AUD-02: CantidadUnidadMedida es Decimal(7,2) — máximo 5 enteros y 2 decimales.
 *   Fundamento: Anexo 1 v4.4, pág. 39.
 *   Antes: SpecificTaxDataSchema usaba DECIMAL_STRING_REGEX (sin límite de decimales)
 *   y DecimalQuantity (Decimal 16,3). Ahora: DECIMAL_7_2_REGEX en Zod y
 *   DecimalSpecificQuantity (Decimal 7,2) en el dominio.
 *
 * FZ-AUD-03: Impuesto > Codigo es Condición 1 (Obligatorio) cuando existe el nodo.
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *   Antes: codigo era nullable/optional en LineTaxSchema — impuestos sin código
 *   eran descartados silenciosamente. Ahora: Zod rechaza con ZodError (400).
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 *
 * Todos los valores esperados se calculan independientemente del código bajo prueba.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';

const EXO_5PCT = {
  tipoDocumentoEX1: '04',
  numeroDocumento: 'AL-00123456-25',
  nombreInstitucion: '01',
  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
  tarifaExonerada: '5.00',
};

// ── FZ-AUD-01: Asociación estable de exoneraciones ───────────────────────────

describe('FZ-AUD-01: exoneración estable independiente del orden de impuestos', () => {
  // Escenario canónico del informe de auditoría:
  // SubTotal = 10000; Monto12 = 10000 × 0.05 = 500
  // BaseImponible = 10000 + 500 = 10500
  // Monto IVA = 10500 × 0.13 = 1365
  // MontoExoneracion = 10500 × 0.05 = 525
  // ImpuestoNeto = 500 + (1365 − 525) = 1340
  // MontoTotalLinea = 10000 + 1340 = 11340

  const ENTRADA_CEMENTO_PRIMERO = {
    tipoDocumento: 'FE' as const,
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '10000.00000',
        impuestos: [
          { codigo: '12' as const, tarifa: '5.00' },
          {
            codigo: '01' as const,
            codigoTarifaIVA: '08' as const,
            tarifa: '13.00',
            exoneracion: EXO_5PCT,
          },
        ],
      },
    ],
  };

  const ENTRADA_IVA_PRIMERO = {
    tipoDocumento: 'FE' as const,
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '10000.00000',
        impuestos: [
          {
            codigo: '01' as const,
            codigoTarifaIVA: '08' as const,
            tarifa: '13.00',
            exoneracion: EXO_5PCT,
          },
          { codigo: '12' as const, tarifa: '5.00' },
        ],
      },
    ],
  };

  it('orden [cemento, IVA+exo]: MontoExoneracion = 525.00000', () => {
    const result = LineCalculationService.calcularLineas(ENTRADA_CEMENTO_PRIMERO);
    const iva = result[0]?.impuestos.find((t) => t.codigo === '01');
    expect(iva?.montoExoneracion?.toFixedString()).toBe('525.00000');
  });

  it('orden [IVA+exo, cemento]: MontoExoneracion = 525.00000 (mismo resultado)', () => {
    const result = LineCalculationService.calcularLineas(ENTRADA_IVA_PRIMERO);
    const iva = result[0]?.impuestos.find((t) => t.codigo === '01');
    expect(iva?.montoExoneracion?.toFixedString()).toBe('525.00000');
  });

  it('ambos órdenes producen ImpuestoNeto = 1340.00000', () => {
    const r1 = LineCalculationService.calcularLineas(ENTRADA_CEMENTO_PRIMERO);
    const r2 = LineCalculationService.calcularLineas(ENTRADA_IVA_PRIMERO);
    expect(r1[0]?.impuestoNeto?.toFixedString()).toBe('1340.00000');
    expect(r2[0]?.impuestoNeto?.toFixedString()).toBe('1340.00000');
  });

  it('ambos órdenes producen MontoTotalLinea = 11340.00000', () => {
    const r1 = LineCalculationService.calcularLineas(ENTRADA_CEMENTO_PRIMERO);
    const r2 = LineCalculationService.calcularLineas(ENTRADA_IVA_PRIMERO);
    expect(r1[0]?.montoTotalLinea.toFixedString()).toBe('11340.00000');
    expect(r2[0]?.montoTotalLinea.toFixedString()).toBe('11340.00000');
  });

  it('exoneración aplicada exactamente una vez (no duplicada)', () => {
    const result = LineCalculationService.calcularLineas(ENTRADA_CEMENTO_PRIMERO);
    const impuestosConExo = result[0]?.impuestos.filter((t) => t.montoExoneracion !== undefined);
    expect(impuestosConExo).toHaveLength(1);
    expect(impuestosConExo?.[0]?.codigo).toBe('01');
  });

  it('IVA cobrado en fábrica + específico: exoneración sobre IVA asumido (AMB-05 Escenario 2)', () => {
    // SubTotal = 10000; Monto12 = 500; BaseImponible = 10500 (editable provista)
    // Monto IVA = 10500 × 0.13 = 1365; MontoExo = 10500 × 0.05 = 525
    // ImpAsumido = 1365 − 525 = 840; ImpNeto = 500 (solo cemento)
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '10000.00000',
          baseImponibleEspecial: '10500.00000',
          ivaCobradoFabrica: '01',
          impuestos: [
            { codigo: '12', tarifa: '5.00' },
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: EXO_5PCT,
            },
          ],
        },
      ],
    });
    const iva = result[0]?.impuestos.find((t) => t.codigo === '01');
    expect(iva?.montoExoneracion?.toFixedString()).toBe('525.00000');
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('840.00000');
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('500.00000');
  });

  it('Resumen 5A con exoneración y específico: TotalComprobante correcto', () => {
    // TotalVenta = 10000; TotalVentaNeta = 10000; TotalImpuesto = 1340
    // TotalComprobante = 10000 + 1340 = 11340
    const lineas = LineCalculationService.calcularLineas(ENTRADA_CEMENTO_PRIMERO);
    const resumen = DocumentSummaryService.calcularResumen('FE', lineas);
    expect(resumen.totalVenta.toFixedString()).toBe('10000.00000');
    expect(resumen.totalImpuesto?.toFixedString()).toBe('1340.00000');
    expect(resumen.totalComprobante.toFixedString()).toBe('11340.00000');
  });
});

// ── FZ-AUD-02: CantidadUnidadMedida Decimal(7,2) ─────────────────────────────

describe('FZ-AUD-02: CantidadUnidadMedida Decimal(7,2) — frontera de validación', () => {
  const base03 = (cantidadUnidadMedida: string): object => ({
    tipoDocumento: 'FE' as const,
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        impuestos: [
          {
            codigo: '03' as const,
            datosImpuestoEspecifico: { cantidadUnidadMedida, impuestoUnidad: '2.00000' },
          },
        ],
      },
    ],
  });

  it('"1.00" es válido (Decimal 7,2)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('1.00'))).not.toThrow();
  });

  it('"99999.99" es válido (máximo Decimal 7,2)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('99999.99'))).not.toThrow();
  });

  it('"500" es válido (sin decimales)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('500'))).not.toThrow();
  });

  it('"1.001" es inválido (3 decimales — excede Decimal 7,2)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('1.001'))).toThrow();
  });

  it('"100000.00" es inválido (6 enteros — excede Decimal 7,2)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('100000.00'))).toThrow();
  });

  it('"20.000" es inválido (3 decimales — excede Decimal 7,2)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('20.000'))).toThrow();
  });

  it('"abc" es inválido (no numérico)', () => {
    expect(() => LineCalculationService.calcularLineas(base03('abc'))).toThrow();
  });

  it('código 06 con "20.00" es válido', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '2.000',
            precioUnitario: '1000.00000',
            impuestos: [
              {
                codigo: '06',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '20.00',
                  impuestoUnidad: '2.50000',
                },
              },
            ],
          },
        ],
      }),
    ).not.toThrow();
  });

  it('código 06 con "20.000" es inválido (3 decimales)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '2.000',
            precioUnitario: '1000.00000',
            impuestos: [
              {
                codigo: '06',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '20.000',
                  impuestoUnidad: '2.50000',
                },
              },
            ],
          },
        ],
      }),
    ).toThrow();
  });
});

// ── FZ-AUD-03: Impuesto > Codigo obligatorio ──────────────────────────────────

describe('FZ-AUD-03: Impuesto > Codigo obligatorio (Condición 1, pág. 37)', () => {
  it('impuestos: [{}] es rechazado (codigo faltante)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            impuestos: [{}],
          },
        ],
      }),
    ).toThrow();
  });

  it('impuestos: [{ codigo: null }] es rechazado', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            impuestos: [{ codigo: null }],
          },
        ],
      }),
    ).toThrow();
  });

  it('impuestos: [{ codigo: "01", ... }] es válido', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      }),
    ).not.toThrow();
  });

  it('impuestos ausente: comportamiento existente preservado (sin impuestos)', () => {
    // Una línea sin impuestos es válida en el contrato de la calculadora
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('impuestos: [] es válido (array vacío)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            impuestos: [],
          },
        ],
      }),
    ).not.toThrow();
  });

  it('REP con impuesto sin codigo: rechazado (no descartado silenciosamente)', () => {
    let threw = false;
    try {
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            montoTotal: '1000.00000',
            impuestos: [{ monto: '130.00000' }],
          },
        ],
      });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });
});
