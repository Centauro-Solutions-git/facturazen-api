/**
 * Pruebas unitarias — stage6-exoneracion.ts (calcularExoneraciones)
 *
 * Complementa las pruebas de integración en exoneracion.test.ts.
 * Cubre la rama de error interno (baseImponible undefined con exoneracion presente).
 */
import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../src/domain/errors/domain.error.js';
import { calcularExoneraciones } from '../../../src/domain/pipeline/stages/stage6-exoneracion.js';
import { DecimalMoney } from '../../../src/domain/value-objects/decimal-values.js';

function money(val: string): DecimalMoney {
  return DecimalMoney.of(val, 'monto');
}

const BASE_RESULT = Object.freeze({
  codigo: '01' as const,
  codigoTarifaIVA: '08' as const,
  monto: money('1300.00000'),
  esAsumidoPorEmisor: false,
});

describe('calcularExoneraciones — stage6', () => {
  it('sin impuestos de entrada: retorna taxResults sin cambio', () => {
    const { taxResultsConExoneracion, reglas } = calcularExoneraciones(
      'FE',
      1,
      null,
      [BASE_RESULT],
      money('10000.00000'),
    );
    expect(taxResultsConExoneracion).toHaveLength(1);
    expect(reglas).toHaveLength(0);
  });

  it('sin exoneracion en ningún impuesto: retorna taxResults sin cambio', () => {
    const { taxResultsConExoneracion, reglas } = calcularExoneraciones(
      'FE',
      1,
      [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      [BASE_RESULT],
      money('10000.00000'),
    );
    expect(taxResultsConExoneracion[0]?.montoExoneracion).toBeUndefined();
    expect(reglas).toHaveLength(0);
  });

  it('baseImponible undefined con exoneracion presente: lanza DomainError interno', () => {
    // Este caso no debería ocurrir en producción (el validador bloquea exoneracion en FEE/REP),
    // pero la guardia interna lo detecta si llegara a ocurrir.
    expect(() =>
      calcularExoneraciones(
        'FE',
        1,
        [
          {
            codigo: '01',
            codigoTarifaIVA: '08',
            tarifa: '13.00',
            exoneracion: { tarifaExonerada: '5.00' },
          },
        ],
        [BASE_RESULT],
        undefined, // baseImponible ausente — error interno
      ),
    ).toThrow(DomainError);
  });

  it('impuesto asumido por emisor: no aplica exoneracion (esAsumidoPorEmisor = true)', () => {
    const resultAsumido = { ...BASE_RESULT, esAsumidoPorEmisor: true };
    const { taxResultsConExoneracion, reglas } = calcularExoneraciones(
      'FE',
      1,
      [
        {
          codigo: '01',
          codigoTarifaIVA: '08',
          tarifa: '13.00',
          exoneracion: { tarifaExonerada: '5.00' },
        },
      ],
      [resultAsumido],
      money('10000.00000'),
    );
    expect(taxResultsConExoneracion[0]?.montoExoneracion).toBeUndefined();
    expect(reglas).toHaveLength(0);
  });
});
