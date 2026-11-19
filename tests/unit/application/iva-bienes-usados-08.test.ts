/**
 * Pruebas — R-IVA-08: IVA Régimen de Bienes Usados (Codigo = "08")
 *
 * Fundamento normativo (Anexo 1 v4.4):
 * - Pág. 37: "Al utilizar el código 08, se debe utilizar para el cálculo de
 *   factor del IVA por el subtotal."
 * - Pág. 39: FactorCalculoIVA — Decimal(5,4): 1 entero y 4 decimales.
 *   Condición 2 en todos los comprobantes. Obligatorio cuando codigo=08.
 * - Pág. 42: "En caso de utilizar el factor establecido para el régimen de
 *   bienes usados, este campo se obtiene de la multiplicación del factor
 *   por el subtotal."
 * - Nota 8 (pág. 70): Código 08 = "IVA Régimen de Bienes Usados (Factor)".
 * - Pág. 37: Código 08 NO integra BaseImponible.
 * - AMB-05 Escenario 3: Exoneración en código 08 — PENDIENTE (bloqueada).
 * - FEE bloqueado conservadoramente (AMB-FEE-08: ImpuestoNeto Condición 4 en FEE, pág. 47).
 * - REP bloqueado conservadoramente (AMB-REP-08: fórmula de IVA en REP es SubTotal × Tarifa,
 *   pág. 42, sin excepción para factor de bienes usados; Codigo es Condición 1 en REP).
 *
 * Todos los valores esperados se calculan manualmente, sin reutilizar el código bajo prueba.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import {
  DomainError,
  NormativePendingValidationError,
} from '../../../src/domain/errors/domain.error.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

function feConCodigo08(
  precioUnitario: string,
  factorCalculoIVA: string,
  extras: object = {},
): object {
  return {
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario,
        impuestos: [{ codigo: '08', factorCalculoIVA, ...extras }],
      },
    ],
  };
}

// ── 1. Cálculo nominal ────────────────────────────────────────────────────────

describe('1. Cálculo nominal — R-IVA-08', () => {
  it('FE código 08, SubTotal=100000, Factor=0.0650: Monto=6500', () => {
    // SubTotal = 1 × 100000 = 100000.00000
    // Monto = 100000 × 0.0650 = 6500.00000
    // ImpuestoNeto = 6500.00000
    // MontoTotalLinea = 100000 + 6500 = 106500.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '0.0650'));
    const linea = result[0];
    expect(linea?.subTotal.toFixedString()).toBe('100000.00000');
    expect(linea?.baseImponible?.toFixedString()).toBe('100000.00000');
    expect(linea?.impuestos[0]?.codigo).toBe('08');
    expect(linea?.impuestos[0]?.codigoTarifaIVA).toBeNull();
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
    expect(linea?.impuestoNeto?.toFixedString()).toBe('6500.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('106500.00000');
    expect(linea?.reglasAplicadas).toContain('R-IVA-08');
  });

  it('FE código 08, SubTotal=50000, Factor=0.1300: Monto=6500', () => {
    // Monto = 50000 × 0.1300 = 6500.00000
    // MontoTotalLinea = 50000 + 6500 = 56500.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('50000.00000', '0.1300'));
    const linea = result[0];
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('56500.00000');
  });

  it('FE código 08, SubTotal=200000, Factor=0.0500: Monto=10000', () => {
    // Monto = 200000 × 0.0500 = 10000.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('200000.00000', '0.0500'));
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('10000.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('210000.00000');
  });
});

// ── 2. FactorCalculoIVA — validación de formato Decimal(5,4) ─────────────────

describe('2. FactorCalculoIVA — validación Decimal(5,4)', () => {
  it('Factor=0.0001 (mínimo válido): Monto=round₅(100000×0.0001)=10', () => {
    // 100000 × 0.0001 = 10.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '0.0001'));
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('10.00000');
  });

  it('Factor=9.9999 (máximo válido Decimal 5,4): Monto=round₅(10000×9.9999)=99999', () => {
    // 10000 × 9.9999 = 99999.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('10000.00000', '9.9999'));
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('99999.00000');
  });

  it('Factor=0 (cero): rechazado con DomainError (> 0 requerido)', () => {
    expect(() => LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '0'))).toThrow(
      DomainError,
    );
  });

  it('Factor con 5 decimales (viola Decimal 5,4): rechazado con DomainError', () => {
    // Decimal(5,4) permite máximo 4 decimales
    expect(() =>
      LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '0.06500')),
    ).toThrow(DomainError);
  });

  it('Factor con 2 enteros (viola Decimal 5,4): rechazado con DomainError', () => {
    // Decimal(5,4) permite máximo 1 entero
    expect(() =>
      LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '10.0000')),
    ).toThrow(DomainError);
  });

  it('Factor ausente: rechazado con MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [{ codigo: '08' }],
          },
        ],
      }),
    ).toThrow(expect.objectContaining({ codigo: 'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE' }));
  });
});

// ── 3. Redondeo ROUND_HALF_UP ─────────────────────────────────────────────────

describe('3. Redondeo ROUND_HALF_UP', () => {
  it('SubTotal=333.33333, Factor=0.0650: Monto=round₅(21.6666664...)=21.66667', () => {
    // 333.33333 × 0.0650 = 21.6666664... → ROUND_HALF_UP → 21.66667
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '333.33333',
          impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('21.66667');
  });

  it('SubTotal=1000, Factor=0.0333: Monto=round₅(33.3)=33.30000', () => {
    // 1000 × 0.0333 = 33.3 → 33.30000
    const result = LineCalculationService.calcularLineas(feConCodigo08('1000.00000', '0.0333'));
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('33.30000');
  });
});

// ── 4. Con descuentos comerciales ─────────────────────────────────────────────

describe('4. Con descuentos comerciales', () => {
  it('FE código 08 con descuento: Factor aplica sobre SubTotal (post-descuento)', () => {
    // MontoTotal = 1 × 150000 = 150000
    // Descuento = 50000; SubTotal = 100000
    // Monto = 100000 × 0.0650 = 6500.00000
    // MontoTotalLinea = 100000 + 6500 = 106500.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '150000.00000',
          descuentos: [{ montoDescuento: '50000.00000', codigoDescuento: '07' }],
          impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.subTotal.toFixedString()).toBe('100000.00000');
    expect(linea?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('106500.00000');
  });
});

// ── 5. Tipos de documento admitidos ──────────────────────────────────────────

describe('5. Tipos de documento admitidos', () => {
  const docTypes = ['FE', 'FEC', 'TE', 'NC', 'ND'] as const;

  docTypes.forEach((tipoDocumento) => {
    it(`${tipoDocumento} código 08: Monto = SubTotal × Factor`, () => {
      // SubTotal = 100000; Factor = 0.0650; Monto = 6500.00000
      const result = LineCalculationService.calcularLineas({
        tipoDocumento,
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
          },
        ],
      });
      expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
      expect(result[0]?.reglasAplicadas).toContain('R-IVA-08');
    });
  });
});

// ── 6. Tipos de documento prohibidos ─────────────────────────────────────────

describe('6. Tipos de documento prohibidos', () => {
  it('FEE código 08: rechazado por validateDocumentConditions (TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT)', () => {
    // Código 08 está en forbiddenDocumentTypes para FEE (AMB-FEE-08: bloqueo conservador
    // porque ImpuestoNeto e ImpuestoAsumidoEmisorFabrica son Condición 4 en FEE, págs. 46–47,
    // y el monto calculado no fluiría a ningún campo de totales del comprobante).
    // FactorCalculoIVA es Condición 2 en FEE (pág. 39), no Condición 4.
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
          },
        ],
      }),
    ).toThrow(DomainError);
  });

  it('REP código 08: rechazado por validateDocumentConditions (TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT)', () => {
    // Código 08 está en forbiddenDocumentTypes para REP (AMB-REP-08: bloqueo conservador
    // porque la pág. 42 define la fórmula de IVA en REP como SubTotal × Tarifa sin excepción
    // para el factor de bienes usados. Codigo es Condición 1 en REP, no Condición 4).
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            montoTotal: '100000.00000',
            impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
          },
        ],
      }),
    ).toThrow(DomainError);
  });

  it('FEE código 08 no devuelve resultados financieros', () => {
    let resultado: unknown = null;
    try {
      resultado = LineCalculationService.calcularLineas({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
          },
        ],
      });
    } catch {
      // esperado
    }
    expect(resultado).toBeNull();
  });
});

// ── 7. Exoneración bloqueada (AMB-05 Escenario 3) ────────────────────────────

describe('7. Exoneración bloqueada en código 08 (AMB-05 Escenario 3)', () => {
  it('FE código 08 con exoneracion: rechazado por NormativeGuard (AMB-05)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '08',
                factorCalculoIVA: '0.0650',
                exoneracion: {
                  tipoDocumentoEX1: '04',
                  numeroDocumento: 'AL-00123456-25',
                  nombreInstitucion: '01',
                  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                  tarifaExonerada: '5.00',
                },
              },
            ],
          },
        ],
      }),
    ).toThrow(NormativePendingValidationError);
  });

  it('Exoneración en código 08 no devuelve resultados financieros', () => {
    let resultado: unknown = null;
    try {
      resultado = LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            impuestos: [
              {
                codigo: '08',
                factorCalculoIVA: '0.0650',
                exoneracion: {
                  tipoDocumentoEX1: '04',
                  numeroDocumento: 'AL-00123456-25',
                  nombreInstitucion: '01',
                  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                  tarifaExonerada: '5.00',
                },
              },
            ],
          },
        ],
      });
    } catch {
      // esperado
    }
    expect(resultado).toBeNull();
  });
});

// ── 8. Combinaciones de impuestos ─────────────────────────────────────────────

describe('8. Combinaciones de impuestos', () => {
  it('FE código 08 + código 01: ambos calculados, bases independientes', () => {
    // SubTotal = 100000
    // Monto08 = 100000 × 0.0650 = 6500.00000  (R-IVA-08: SubTotal × Factor)
    // Monto01 = 100000 × 0.13  = 13000.00000  (R-IVA-03: BaseImponible × Tarifa)
    // BaseImponible = SubTotal = 100000 (código 08 NO integra BaseImponible, pág. 37)
    // ImpuestoNeto = 6500 + 13000 = 19500.00000
    // MontoTotalLinea = 100000 + 19500 = 119500.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [
            { codigo: '08', factorCalculoIVA: '0.0650' },
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
          ],
        },
      ],
    });
    const linea = result[0];
    // Código 08 NO integra BaseImponible
    expect(linea?.baseImponible?.toFixedString()).toBe('100000.00000');
    expect(linea?.impuestos.find((t) => t.codigo === '08')?.monto.toFixedString()).toBe(
      '6500.00000',
    );
    expect(linea?.impuestos.find((t) => t.codigo === '01')?.monto.toFixedString()).toBe(
      '13000.00000',
    );
    expect(linea?.impuestoNeto?.toFixedString()).toBe('19500.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('119500.00000');
    expect(linea?.reglasAplicadas).toContain('R-IVA-08');
    expect(linea?.reglasAplicadas).toContain('R-IVA-03');
  });

  it('FE código 08 + código 07: ambos calculados sobre sus respectivas bases', () => {
    // SubTotal = 200000; BaseImponibleEspecial = 80000
    // Monto08 = 200000 × 0.0650 = 13000.00000  (SubTotal)
    // Monto07 = 80000  × 0.13   = 10400.00000  (BaseImponible editable)
    // ImpuestoNeto = 13000 + 10400 = 23400.00000
    // MontoTotalLinea = 200000 + 23400 = 223400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '200000.00000',
          baseImponibleEspecial: '80000.00000',
          impuestos: [
            { codigo: '08', factorCalculoIVA: '0.0650' },
            { codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' },
          ],
        },
      ],
    });
    const linea = result[0];
    expect(linea?.impuestos.find((t) => t.codigo === '08')?.monto.toFixedString()).toBe(
      '13000.00000',
    );
    expect(linea?.impuestos.find((t) => t.codigo === '07')?.monto.toFixedString()).toBe(
      '10400.00000',
    );
    expect(linea?.impuestoNeto?.toFixedString()).toBe('23400.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('223400.00000');
  });
});

// ── 9. ImpuestoNeto y MontoTotalLinea ─────────────────────────────────────────

describe('9. ImpuestoNeto y MontoTotalLinea', () => {
  it('FE código 08: ImpuestoNeto = Monto08, MontoTotalLinea = SubTotal + ImpuestoNeto', () => {
    // SubTotal = 75000; Factor = 0.0650; Monto = 4875.00000
    // ImpuestoNeto = 4875.00000; MontoTotalLinea = 75000 + 4875 = 79875.00000
    const result = LineCalculationService.calcularLineas(feConCodigo08('75000.00000', '0.0650'));
    const linea = result[0];
    expect(linea?.impuestoNeto?.toFixedString()).toBe('4875.00000');
    expect(linea?.montoTotalLinea.toFixedString()).toBe('79875.00000');
  });

  it('FE código 08: ImpuestoAsumidoEmisorFabrica = 0 (código 08 no es asumido)', () => {
    // esAsumidoPorEmisor = false → ImpuestoAsumidoEmisorFabrica = 0.00000 en FE
    const result = LineCalculationService.calcularLineas(feConCodigo08('100000.00000', '0.0650'));
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(false);
  });

  it('FEC código 08: ImpuestoAsumidoEmisorFabrica ausente (Condición 4 en FEC)', () => {
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FEC',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [{ codigo: '08', factorCalculoIVA: '0.0650' }],
        },
      ],
    });
    expect(result[0]?.impuestoAsumidoEmisorFabrica).toBeUndefined();
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('6500.00000');
  });
});

// ── 10. Regresiones ───────────────────────────────────────────────────────────

describe('10. Regresiones', () => {
  it('FE código 01 sin código 08: R-IVA-03 intacta', () => {
    // SubTotal = 10000; Monto = 10000 × 0.13 = 1300.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '10.000',
          precioUnitario: '1000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('1300.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('11300.00000');
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-03');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-08');
  });

  it('FE código 07 sin código 08: R-IVA-07 intacta', () => {
    // BaseImponible = 80000; Monto = 80000 × 0.13 = 10400.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          baseImponibleEspecial: '80000.00000',
          impuestos: [{ codigo: '07', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-07');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-08');
  });

  it('FE código 01 con exoneración: R-EXO-01 intacta', () => {
    // SubTotal = 10000; Monto = 1300; MontoExo = 500; ImpuestoNeto = 800
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '10.000',
          precioUnitario: '1000.00000',
          impuestos: [
            {
              codigo: '01',
              codigoTarifaIVA: '08',
              tarifa: '13.00',
              exoneracion: {
                tipoDocumentoEX1: '04',
                numeroDocumento: 'AL-00123456-25',
                nombreInstitucion: '01',
                fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                tarifaExonerada: '5.00',
              },
            },
          ],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('500.00000');
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('800.00000');
    expect(result[0]?.reglasAplicadas).toContain('R-EXO-01');
  });

  it('FEE código 01 tarifa 0%: R-IVA-FEE-01 intacta', () => {
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FEE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '01', tarifa: '0.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it('REP código 01 13%: R-IVA-06 intacta', () => {
    // SubTotal = 50000; Monto = 50000 × 0.13 = 6500.00000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'REP',
      lineas: [
        {
          numeroLinea: 1,
          montoTotal: '50000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('6500.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('56500.00000');
  });
});
