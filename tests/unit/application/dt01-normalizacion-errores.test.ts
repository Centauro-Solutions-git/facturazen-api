/**
 * Pruebas DT-01 — Normalización de errores y validaciones
 *
 * Verifica:
 * A. Códigos de dominio semánticamente precisos (DUPLICATE_LINE_NUMBER,
 *    DUPLICATE_CABYS_ASSOCIATION, DOCUMENT_TYPE_MISMATCH).
 * B. Comportamiento de propiedades desconocidas en esquemas Zod (raíz,
 *    objetos anidados, arreglos).
 * C. Propagación de errores por servicios.
 * D. Compatibilidad con clientes existentes (INVALID_DOCUMENT_TYPE preservado
 *    para tipoDocumento inválido).
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { DocumentoCalculationService } from '../../../src/application/services/documento-calculation.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import type { LineCalculationResult } from '../../../src/domain/pipeline/line-calculation.types.js';
import { ZodError } from 'zod';

// ─── Helpers ────────────────────────────────────────────────────────────────

function calcularLineas(
  tipoDocumento: string,
  lineas: unknown[],
): readonly LineCalculationResult[] {
  return LineCalculationService.calcularLineas({ tipoDocumento, lineas });
}

const lineaBase = {
  numeroLinea: 1,
  cantidad: '1',
  precioUnitario: '100',
  impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
};

// ─── Bloque A: Códigos de dominio semánticamente precisos ────────────────────

describe('Bloque A — DUPLICATE_LINE_NUMBER', () => {
  it('numeroLinea duplicado en lineasCalculadas → DomainError con código DUPLICATE_LINE_NUMBER', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaBase, numeroLinea: 1 },
      { ...lineaBase, numeroLinea: 1 },
    ]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_LINE_NUMBER');
      expect(error.detalles[0]?.regla).toBe('R-RES-LINEA-UNICA');
    }
  });

  it('DUPLICATE_LINE_NUMBER no es NormativePendingValidationError (no lleva ambiguityId)', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaBase, numeroLinea: 5 },
      { ...lineaBase, numeroLinea: 5 },
    ]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_LINE_NUMBER');
      // No es NormativePendingValidationError: no tiene ambiguityId en detalles
      const detalle = error.detalles[0];
      expect(detalle?.referenciaNormativa.ambiguityId).toBeUndefined();
    }
  });

  it('numeroLinea único → no lanza DUPLICATE_LINE_NUMBER (caso de control)', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaBase, numeroLinea: 1 },
      { ...lineaBase, numeroLinea: 2 },
    ]);

    expect(() => DocumentSummaryService.calcularResumen('FE', lineas)).not.toThrow();
  });
});

describe('Bloque A — DUPLICATE_CABYS_ASSOCIATION', () => {
  it('numeroLinea duplicado en lineasConCABYS → DomainError con código DUPLICATE_CABYS_ASSOCIATION', () => {
    const lineas = calcularLineas('FE', [
      { ...lineaBase, numeroLinea: 1 },
      { ...lineaBase, numeroLinea: 2 },
    ]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000' },
        { numeroLinea: 1, codigoCABYS: '9000000000000' }, // duplicado
      ]);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_CABYS_ASSOCIATION');
      expect(error.detalles[0]?.regla).toBe('R-5B-LINEA-UNICA');
    }
  });

  it('numeroLinea en lineasConCABYS sin correspondencia → DomainError con código DUPLICATE_CABYS_ASSOCIATION', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 99, codigoCABYS: '9000000000000' }, // no existe en lineasCalculadas
      ]);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_CABYS_ASSOCIATION');
      expect(error.detalles[0]?.regla).toBe('R-5B-LINEA-CORRESPONDENCIA');
    }
  });
});

describe('Bloque A — DOCUMENT_TYPE_MISMATCH', () => {
  it('tipoDocumento inconsistente entre líneas → DomainError con código DOCUMENT_TYPE_MISMATCH', () => {
    // Construir manualmente dos LineCalculationResult con tipoDocumento diferente
    const lineaFE = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);
    const lineaNC = calcularLineas('NC', [{ ...lineaBase, numeroLinea: 2 }]);
    const lineasMixtas = [...lineaFE, ...lineaNC] as readonly LineCalculationResult[];

    let error: unknown;
    try {
      DocumentSummaryService.calcularResumen('FE', lineasMixtas);
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DOCUMENT_TYPE_MISMATCH');
      expect(error.detalles[0]?.regla).toBe('R-RES-TIPO-DOCUMENTO-CONSISTENTE');
    }
  });
});

describe('Bloque A — INVALID_DOCUMENT_TYPE preservado para tipoDocumento inválido', () => {
  it('tipoDocumento inválido en LineCalculationService → ZodError (no DomainError)', () => {
    // Zod rechaza antes de llegar al dominio
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'XX',
        lineas: [lineaBase],
      }),
    ).toThrow(ZodError);
  });

  it('INVALID_DOCUMENT_TYPE sigue en DOMAIN_ERROR_CODES (compatibilidad)', async () => {
    // Verificar que el código público no fue eliminado
    const { DOMAIN_ERROR_CODES } = await import('../../../src/domain/errors/domain.error.js');
    expect(DOMAIN_ERROR_CODES).toContain('INVALID_DOCUMENT_TYPE');
    expect(DOMAIN_ERROR_CODES).toContain('DUPLICATE_LINE_NUMBER');
    expect(DOMAIN_ERROR_CODES).toContain('DUPLICATE_CABYS_ASSOCIATION');
    expect(DOMAIN_ERROR_CODES).toContain('DOCUMENT_TYPE_MISMATCH');
  });
});

// ─── Bloque B: Propiedades desconocidas en esquemas Zod ─────────────────────

describe('Bloque B — Propiedades desconocidas en raíz', () => {
  it('propiedad desconocida en raíz de calcularLineas → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [lineaBase],
        campoDesconocido: 'valor',
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en raíz de calcularDocumento → ZodError', () => {
    expect(() =>
      DocumentoCalculationService.calcularDocumento({
        tipoDocumento: 'FE',
        lineas: [lineaBase],
        campoDesconocido: 'valor',
      }),
    ).toThrow(ZodError);
  });
});

describe('Bloque B — Propiedades desconocidas en objetos anidados', () => {
  it('propiedad desconocida en línea → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [{ ...lineaBase, campoExtra: true }],
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en impuesto → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            ...lineaBase,
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', campoExtra: 'x' }],
          },
        ],
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en descuento → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            ...lineaBase,
            descuentos: [{ montoDescuento: '10', codigoDescuento: '07', campoExtra: 'x' }],
          },
        ],
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en exoneracion → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            ...lineaBase,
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
                  campoExtra: 'x',
                },
              },
            ],
          },
        ],
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en datosImpuestoEspecifico → ZodError', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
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
                  campoExtra: 'x',
                },
              },
            ],
          },
        ],
      }),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en LineaConCABYS → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000', campoExtra: 'x' } as never,
      ]),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en OtroCargo → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        {
          tipoDocumentoOC: '01',
          detalle: 'Cargo',
          montoCargo: '100',
          campoExtra: 'x',
        } as never,
      ]),
    ).toThrow(ZodError);
  });

  it('propiedad desconocida en IdentificacionTercero → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        {
          tipoDocumentoOC: '04',
          detalle: 'Cobro tercero',
          montoCargo: '100',
          nombreTercero: 'Empresa XYZ',
          identificacionTercero: { tipo: '01', numero: '123456789', campoExtra: 'x' } as never,
        },
      ]),
    ).toThrow(ZodError);
  });
});

describe('Bloque B — Propiedades desconocidas en arreglos', () => {
  it('objeto desconocido en arreglo lineasConCABYS → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    // Objeto completamente desconocido en el arreglo
    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, [
        { numeroLinea: 1, codigoCABYS: '9000000000000', extra: true } as never,
      ]),
    ).toThrow(ZodError);
  });
});

// ─── Bloque C: Validaciones condicionales de OtroCargo ──────────────────────

describe('Bloque C — Validaciones condicionales OtroCargo', () => {
  it('tipoDocumentoOC=99 sin tipoDocumentoOTROS → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        { tipoDocumentoOC: '99', detalle: 'Cargo', montoCargo: '50' },
      ]),
    ).toThrow(ZodError);
  });

  it('tipoDocumentoOC=99 con tipoDocumentoOTROS → no lanza error', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        {
          tipoDocumentoOC: '99',
          tipoDocumentoOTROS: 'Descripcion del cargo especial',
          detalle: 'Cargo',
          montoCargo: '50',
        },
      ]),
    ).not.toThrow();
  });

  it('tipoDocumentoOC=04 sin identificacionTercero → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        {
          tipoDocumentoOC: '04',
          detalle: 'Cobro tercero',
          montoCargo: '50',
          nombreTercero: 'Empresa XYZ',
        },
      ]),
    ).toThrow(ZodError);
  });

  it('tipoDocumentoOC=04 sin nombreTercero → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        {
          tipoDocumentoOC: '04',
          detalle: 'Cobro tercero',
          montoCargo: '50',
          identificacionTercero: { tipo: '01', numero: '123456789' },
        },
      ]),
    ).toThrow(ZodError);
  });

  it('montoCargo = 0 → ZodError', () => {
    const lineas = calcularLineas('FE', [{ ...lineaBase, numeroLinea: 1 }]);

    expect(() =>
      DocumentSummaryService.calcularResumen('FE', lineas, undefined, [
        { tipoDocumentoOC: '01', detalle: 'Cargo', montoCargo: '0' },
      ]),
    ).toThrow(ZodError);
  });
});

// ─── Bloque D: Propagación de errores por servicios ─────────────────────────

describe('Bloque D — Propagación de errores', () => {
  it('DocumentoCalculationService propaga DUPLICATE_LINE_NUMBER de Fase 2', () => {
    let error: unknown;
    try {
      DocumentoCalculationService.calcularDocumento({
        tipoDocumento: 'FE',
        lineas: [
          { ...lineaBase, numeroLinea: 1 },
          { ...lineaBase, numeroLinea: 1 },
        ],
      });
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_LINE_NUMBER');
    }
  });

  it('DocumentoCalculationService propaga ZodError de Fase 1', () => {
    expect(() =>
      DocumentoCalculationService.calcularDocumento({
        tipoDocumento: 'FE',
        lineas: [{ ...lineaBase, campoExtra: true }],
      }),
    ).toThrow(ZodError);
  });

  it('DocumentoCalculationService propaga DUPLICATE_CABYS_ASSOCIATION de Fase 2', () => {
    let error: unknown;
    try {
      DocumentoCalculationService.calcularDocumento({
        tipoDocumento: 'FE',
        lineas: [
          { ...lineaBase, numeroLinea: 1 },
          { ...lineaBase, numeroLinea: 2 },
        ],
        lineasConCABYS: [
          { numeroLinea: 1, codigoCABYS: '9000000000000' },
          { numeroLinea: 1, codigoCABYS: '9000000000000' }, // duplicado
        ],
      });
    } catch (e) {
      error = e;
    }

    expect(error).toBeInstanceOf(DomainError);
    if (error instanceof DomainError) {
      expect(error.codigo).toBe('DUPLICATE_CABYS_ASSOCIATION');
    }
  });
});
