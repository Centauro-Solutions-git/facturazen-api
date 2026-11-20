/**
 * Pruebas de regresión — Riesgos de integridad R-01, R-02 y R-03
 *
 * Estas pruebas verifican el comportamiento PROTEGIDO del sistema tras la
 * implementación de los bloqueos normativos para los tres riesgos identificados
 * en la auditoría de mantenibilidad.
 *
 * R-01 (AMB-SIN-IVA-01): Líneas SIN_IVA en cálculo categorizado 5B
 *   Bloqueo preventivo: cuando hay líneas sin impuesto IVA y se solicita
 *   clasificación 5B, el servicio lanza NormativePendingValidationError.
 *   La modalidad 5A (sin lineasConCABYS) permanece disponible y calcula
 *   TotalVenta = Σ MontoTotal correctamente.
 *
 * R-02 (AMB-MULTI-IVA-01): Varios impuestos IVA en una misma línea
 *   Bloqueo preventivo: cuando una línea tiene más de un impuesto IVA y se
 *   solicita clasificación 5B, el servicio lanza NormativePendingValidationError.
 *   La modalidad 5A permanece disponible.
 *
 * R-03: unicidad de numeroLinea en lineasCalculadas
 *   Validación explícita: cuando lineasCalculadas contiene dos líneas con el
 *   mismo numeroLinea, el servicio lanza DomainError en todas las modalidades.
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { DocumentoCalculationService } from '../../../src/application/services/documento-calculation.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import {
  DomainError,
  NormativePendingValidationError,
} from '../../../src/domain/errors/domain.error.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

function calcularLineas(
  tipoDocumento: string,
  lineas: unknown[],
): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

/** Línea FE con IVA 13% gravado. */
const lineaGravada = {
  numeroLinea: 1,
  cantidad: '10.000',
  precioUnitario: '100.00000',
  impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
};

/** Línea FE con solo impuesto específico código 03 (sin IVA). */
const lineaSinIVA = {
  numeroLinea: 1,
  cantidad: '10.000',
  precioUnitario: '100.00000',
  impuestos: [
    {
      codigo: '03',
      datosImpuestoEspecifico: {
        cantidadUnidadMedida: '500.00',
        impuestoUnidad: '2.00000',
      },
    },
  ],
};

/** Línea FE sin impuestos. */
const lineaSinImpuestos = {
  numeroLinea: 1,
  cantidad: '5.000',
  precioUnitario: '200.00000',
  impuestos: [],
};

// ─── R-01: Bloqueo AMB-SIN-IVA-01 ───────────────────────────────────────────

describe('R-01 — Bloqueo AMB-SIN-IVA-01: líneas SIN_IVA con lineasConCABYS', () => {
  it('línea con solo código 03 (SIN_IVA) + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [lineaSinIVA]);

    // MontoTotal calculado correctamente en Fase 1
    expect(lineas[0]?.montoTotal.toFixedString()).toBe('1000.00000');

    // 5B bloqueado: la línea SIN_IVA no tiene categoría normativa
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('línea con solo código 06 (tabaco, SIN_IVA) + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [
      {
        numeroLinea: 1,
        cantidad: '2.000',
        precioUnitario: '500.00000',
        impuestos: [
          {
            codigo: '06',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '20.00',
              impuestoUnidad: '10.00000',
            },
          },
        ],
      },
    ]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '1000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('línea sin impuestos + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [lineaSinImpuestos]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('documento mixto (IVA + SIN_IVA) + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaGravada, numeroLinea: 1 },
      {
        numeroLinea: 2,
        cantidad: '5.000',
        precioUnitario: '100.00000',
        impuestos: [
          {
            codigo: '03',
            datosImpuestoEspecifico: {
              cantidadUnidadMedida: '100.00',
              impuestoUnidad: '1.00000',
            },
          },
        ],
      },
    ]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
        { numeroLinea: 2, codigoCABYS: '1000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('modalidad 5A (sin lineasConCABYS) calcula TotalVenta = Σ MontoTotal con línea SIN_IVA', () => {
    const lineas = calcularLineas('FE', [lineaSinIVA]);

    // 5A no tiene restricción: usa Σ MontoTotal directamente
    const resumen = DocumentSummaryService.calcularResumen('FE', lineas);

    expect(resumen.totalVenta.toFixedString()).toBe('1000.00000');
    expect(resumen.totalVentaNeta.toFixedString()).toBe('1000.00000');
    // TotalImpuesto = ImpuestoNeto del código 03 = 1000
    expect(resumen.totalImpuesto?.toFixedString()).toBe('1000.00000');
    // TotalComprobante = TotalVentaNeta + TotalImpuesto = 2000
    expect(resumen.totalComprobante.toFixedString()).toBe('2000.00000');
    expect(resumen.categorias).toBeUndefined();
  });

  it('modalidad 5A con línea sin impuestos: TotalVenta = MontoTotal, TotalImpuesto = 0', () => {
    const lineas = calcularLineas('FE', [lineaSinImpuestos]);

    const resumen = DocumentSummaryService.calcularResumen('FE', lineas);

    expect(resumen.totalVenta.toFixedString()).toBe('1000.00000');
    expect(resumen.totalVentaNeta.toFixedString()).toBe('1000.00000');
    expect(resumen.totalImpuesto?.toFixedString()).toBe('0.00000');
    expect(resumen.totalComprobante.toFixedString()).toBe('1000.00000');
  });

  it('línea con IVA gravado + lineasConCABYS → 5B funciona correctamente (caso de control)', () => {
    const lineas = calcularLineas('FE', [lineaGravada]);

    const resumen = DocumentSummaryService.calcularResumen('FE', lineas, [
      { numeroLinea: 1, codigoCABYS: '9000000000000' }, // servicio
    ]);

    // Invariante: TotalVenta = TotalGravado (única categoría)
    expect(resumen.totalVenta.toFixedString()).toBe('1000.00000');
    expect(resumen.categorias?.totalServGravados?.toFixedString()).toBe('1000.00000');
    expect(resumen.categorias?.totalGravado?.toFixedString()).toBe('1000.00000');

    // Invariante: TotalVentaNeta = TotalVenta − TotalDescuentos
    expect(resumen.totalVentaNeta.toFixedString()).toBe('1000.00000');

    // Invariante: TotalComprobante = TotalVentaNeta + TotalImpuesto
    const totalVentaNeta = DecimalMoney.of('1000.00000', 'test');
    const totalImpuesto = resumen.totalImpuesto;
    expect(totalImpuesto).toBeDefined();
    if (totalImpuesto !== undefined) {
      const esperado = totalVentaNeta.toRawDecimal().plus(totalImpuesto.toRawDecimal()).toFixed(5);
      expect(resumen.totalComprobante.toFixedString()).toBe(esperado);
    }
  });

  it('mensaje de error AMB-SIN-IVA-01 contiene el identificador de ambigüedad', () => {
    const lineas = calcularLineas('FE', [lineaSinIVA]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(NormativePendingValidationError);
    if (error instanceof NormativePendingValidationError) {
      const detalle = error.detalles[0];
      expect(detalle?.referenciaNormativa.ambiguityId).toBe('AMB-SIN-IVA-01');
    }
  });
});

// ─── R-02: Bloqueo AMB-MULTI-IVA-01 ─────────────────────────────────────────

describe('R-02 — Bloqueo AMB-MULTI-IVA-01: múltiples impuestos IVA en una línea con lineasConCABYS', () => {
  it('línea con IVA 01 + IVA 07 + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [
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
    ]);

    // Fase 1 calcula ambos impuestos correctamente
    expect(lineas[0]?.impuestos).toHaveLength(2);

    // 5B bloqueado: clasificación no determinista con dos IVA
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('línea con dos IVA 01 (distinta tarifa) + lineasConCABYS → NormativePendingValidationError', () => {
    const lineas = calcularLineas('FE', [
      {
        numeroLinea: 1,
        cantidad: '1',
        precioUnitario: '1000',
        impuestos: [
          { codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }, // exenta
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }, // gravada
        ],
      },
    ]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).toThrow(NormativePendingValidationError);
  });

  it('modalidad 5A con múltiples IVA → no lanza error (5A no clasifica)', () => {
    const lineas = calcularLineas('FE', [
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
    ]);

    // 5A no clasifica por categoría → no hay ambigüedad de orden
    expect(() => DocumentSummaryService.calcularResumen('FE', lineas)).not.toThrow();
    const resumen = DocumentSummaryService.calcularResumen('FE', lineas);
    expect(resumen.totalVenta.toFixedString()).toBe('1000.00000');
    expect(resumen.categorias).toBeUndefined();
  });

  it('mensaje de error AMB-MULTI-IVA-01 contiene el identificador de ambigüedad', () => {
    const lineas = calcularLineas('FE', [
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
    ]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(NormativePendingValidationError);
    if (error instanceof NormativePendingValidationError) {
      const detalle = error.detalles[0];
      expect(detalle?.referenciaNormativa.ambiguityId).toBe('AMB-MULTI-IVA-01');
    }
  });

  it('línea con un solo IVA + lineasConCABYS → 5B funciona (caso de control)', () => {
    const lineas = calcularLineas('FE', [lineaGravada]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).not.toThrow();
  });
});

// ─── R-03: Unicidad de numeroLinea ───────────────────────────────────────────

describe('R-03 — Unicidad de numeroLinea en lineasCalculadas', () => {
  /**
   * Obtiene dos LineCalculationResult con el mismo numeroLinea.
   * LineCalculationService acepta el duplicado en Fase 1 (Zod valida rango, no unicidad).
   * La validación de unicidad ocurre en Fase 2 (calcularResumenDocumental).
   */
  function calcularLineasDuplicadas(): readonly LineCalculationResult[] {
    return calcularLineas('FE', [
      { ...lineaGravada, numeroLinea: 1 },
      { ...lineaGravada, numeroLinea: 1 }, // mismo numeroLinea
    ]);
  }

  it('dos líneas con el mismo numeroLinea → DomainError en modalidad 5A', () => {
    const lineas = calcularLineasDuplicadas();

    // Fase 1 acepta el duplicado: devuelve dos resultados con numeroLinea=1
    expect(lineas).toHaveLength(2);
    expect(lineas[0]?.numeroLinea).toBe(1);
    expect(lineas[1]?.numeroLinea).toBe(1);

    // Fase 2 rechaza el duplicado en modalidad 5A
    expect(() => DocumentSummaryService.calcularResumen('FE', lineas)).toThrow(DomainError);
  });

  it('DomainError de duplicado contiene el código y la regla correctos', () => {
    const lineas = calcularLineasDuplicadas();

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      // Código de dominio observable para consumidores TypeScript
      expect(error.codigo).toBe('INVALID_DOCUMENT_TYPE');
      // Regla de trazabilidad
      const detalle = error.detalles[0];
      expect(detalle?.regla).toBe('R-RES-LINEA-UNICA');
      // El mensaje identifica el número de línea duplicado
      expect(error.message).toContain('1');
    }
  });

  it('dos líneas con el mismo numeroLinea → DomainError en modalidad 5B', () => {
    const lineas = calcularLineasDuplicadas();

    // Fase 2 rechaza el duplicado también en modalidad 5B
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
      ]),
    ).toThrow(DomainError);
  });

  it('DocumentoCalculationService rechaza entradas con numeroLinea duplicado', () => {
    // El servicio de orquestación propaga el error de Fase 2
    expect(() =>
      DocumentoCalculationService.calcularDocumento({
        tipoDocumento: 'FE',
        lineas: [
          { ...lineaGravada, numeroLinea: 1 },
          { ...lineaGravada, numeroLinea: 1 },
        ],
      }),
    ).toThrow(DomainError);
  });

  it('lineasConCABYS con numeroLinea duplicado → DomainError (duplicado en lineasConCABYS)', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaGravada, numeroLinea: 1 },
      { ...lineaGravada, numeroLinea: 2 },
    ]);

    // Duplicado en lineasConCABYS (no en lineasCalculadas)
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
        { numeroLinea: 1, codigoCABYS: '9000000000000' }, // duplicado
      ]),
    ).toThrow(DomainError);
  });

  it('líneas con numeroLinea único y lineasConCABYS completo → 5B funciona (caso de control)', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaGravada, numeroLinea: 1 },
      { ...lineaGravada, numeroLinea: 2 },
    ]);

    const resumen = DocumentSummaryService.calcularResumen('FE', lineas, [
      { numeroLinea: 1, codigoCABYS: '9000000000000' }, // servicio
      { numeroLinea: 2, codigoCABYS: '1000000000000' }, // mercancía
    ]);

    // Invariante: TotalVenta = TotalGravado (ambas líneas gravadas)
    expect(resumen.totalVenta.toFixedString()).toBe('2000.00000');
    expect(resumen.categorias?.totalServGravados?.toFixedString()).toBe('1000.00000');
    expect(resumen.categorias?.totalMercanciasGravadas?.toFixedString()).toBe('1000.00000');
    expect(resumen.categorias?.totalGravado?.toFixedString()).toBe('2000.00000');
  });

  it('límite de 1000 líneas con numeroLinea único → 5A funciona', () => {
    const lineasInput = Array.from({ length: 1000 }, (_, i) => ({
      numeroLinea: i + 1,
      cantidad: '1',
      precioUnitario: '100',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
    }));

    const lineas = calcularLineas('FE', lineasInput);
    expect(lineas).toHaveLength(1000);

    const resumen = DocumentSummaryService.calcularResumen('FE', lineas);
    // TotalVenta = 1000 × 100 = 100000
    expect(resumen.totalVenta.toFixedString()).toBe('100000.00000');
  });
});
