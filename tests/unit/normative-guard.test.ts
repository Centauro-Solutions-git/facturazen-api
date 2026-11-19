import { describe, expect, it } from 'vitest';
import {
  parseAndValidateDocumentContext,
  parseDocumentType,
} from '../../src/application/schemas/document-context.schema.js';
import { NormativePendingValidationError } from '../../src/domain/errors/domain.error.js';
import { NormativeGuard } from '../../src/domain/rules/normative-guard.js';

describe('Guardia Normativa independiente (NormativeGuard) y bloqueo de reglas CONFLICTIVA / PENDIENTE', () => {
  it('permite la ejecución de escenarios 100% VERIFICADOS (IVA 01, 07, 08, impuestos 03, 05, 06, 12, exoneración en 01/07, descuentos 01/03 individuales y 04..09)', () => {
    expect(() =>
      parseAndValidateDocumentContext({
        tipoDocumento: 'FE',

        lineas: [
          {
            numeroLinea: 1,
            codigoCABYS: '4321150300000',
            cantidad: '2.000',
            unidadMedida: 'Unid',
            detalle: 'Equipo informático',
            precioUnitario: '500000.00000',
            descuentos: [
              {
                montoDescuento: '25000.00000',
                codigoDescuento: '07',
              },
            ],
            impuestos: [
              {
                codigo: '03',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '10.000',
                  impuestoUnidad: '250.00000',
                },
              },
              {
                codigo: '01',
                codigoTarifaIVA: '08',
                exoneracion: {
                  tipoDocumentoEX1: '04',
                  numeroDocumento: 'AL-00123-25',
                  articulo: 11,
                  inciso: 2,
                  nombreInstitucion: '01',
                  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
                  tarifaExonerada: '5.00',
                },
              },
            ],
          },
        ],
      }),
    ).not.toThrow();

    expect(parseDocumentType('NC')).toBe('NC');
  });

  it('bloquea AMB-01: Impuesto Específico de Bebidas Alcohólicas (código 04) con estado CONFLICTIVA', () => {
    try {
      NormativeGuard.assertAllRulesVerified({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            impuestos: [
              {
                codigo: '04',
                datosImpuestoEspecifico: {
                  cantidadUnidadMedida: '750.000',
                  porcentaje: 40,
                  proporcion: '0.4000',
                  impuestoUnidad: '3.50000',
                },
              },
            ],
          },
        ],
      });
      expect.fail('Debió lanzar NormativePendingValidationError para AMB-01');
    } catch (error) {
      expect(error).toBeInstanceOf(NormativePendingValidationError);
      const err = error as NormativePendingValidationError;
      expect(err.codigo).toBe('NORMATIVE_RULE_PENDING_VALIDATION');
      expect(err.detalles[0]?.regla).toBe('R-ESP-04 / AMB-01');
      expect(err.detalles[0]?.estadoNormativo).toBe('CONFLICTIVA');
      expect(err.detalles[0]?.referenciaNormativa.ambiguityId).toBe('AMB-01');
    }
  });

  it('bloquea AMB-02 (Selectivo de Consumo código 02) y R-ESP-99 (Impuesto Otros código 99) con estado PENDIENTE', () => {
    const violations02 = NormativeGuard.inspectLine({
      numeroLinea: 1,
      impuestos: [{ codigo: '02', tarifa: '15.00' }],
    });
    expect(violations02).toHaveLength(1);
    expect(violations02[0]?.regla).toBe('R-ESP-02 / AMB-02');
    expect(violations02[0]?.estadoNormativo).toBe('PENDIENTE');
    expect(violations02[0]?.referenciaNormativa.ambiguityId).toBe('AMB-02');

    const violations99 = NormativeGuard.inspectLine({
      numeroLinea: 2,
      impuestos: [{ codigo: '99', codigoImpuestoOTRO: 'Impuesto municipal' }],
    });
    expect(violations99).toHaveLength(1);
    expect(violations99[0]?.regla).toBe('R-ESP-99');
    expect(violations99[0]?.estadoNormativo).toBe('PENDIENTE');
  });

  it('bloquea AMB-03: CodigoTarifaIVA = 07 (Transitorio 8%) en NC/ND por contradicción Bitácora ítem 67 vs Nota 8.1', () => {
    const violations = NormativeGuard.inspectLine({
      numeroLinea: 1,
      impuestos: [{ codigo: '01', codigoTarifaIVA: '07' }],
    });
    expect(violations).toHaveLength(1);
    expect(violations[0]?.regla).toBe('R-IVA-02 / AMB-03');
    expect(violations[0]?.estadoNormativo).toBe('CONFLICTIVA');
    expect(violations[0]?.referenciaNormativa.ambiguityId).toBe('AMB-03');
  });

  it('bloquea AMB-05: Exoneración sobre Bienes Usados (08), Impuestos Específicos (03, 05, 06, 12) o líneas con Regalías/Bonificaciones (01/03)', () => {
    const violationsBienesUsados = NormativeGuard.inspectLine({
      numeroLinea: 1,
      impuestos: [
        {
          codigo: '08',
          factorCalculoIVA: '0.0385',
          exoneracion: {
            tipoDocumentoEX1: '04',
            numeroDocumento: 'AL-01',
            nombreInstitucion: '01',
            fechaEmisionEX: '2025-09-01',
            tarifaExonerada: '2.00',
          },
        },
      ],
    });
    expect(violationsBienesUsados).toHaveLength(1);
    expect(violationsBienesUsados[0]?.regla).toBe('R-EXO-02 / AMB-05');
    expect(violationsBienesUsados[0]?.estadoNormativo).toBe('CONFLICTIVA');

    const violationsEspecifico = NormativeGuard.inspectLine({
      numeroLinea: 2,
      impuestos: [
        {
          codigo: '12',
          tarifa: '5.00',
          exoneracion: {
            tipoDocumentoEX1: '04',
            numeroDocumento: 'AL-02',
            nombreInstitucion: '01',
            fechaEmisionEX: '2025-09-01',
            tarifaExonerada: '2.00',
          },
        },
      ],
    });
    expect(violationsEspecifico).toHaveLength(1);
    expect(violationsEspecifico[0]?.regla).toBe('R-EXO-02 / AMB-05');
    expect(violationsEspecifico[0]?.estadoNormativo).toBe('PENDIENTE');

    const violationsRegaliaExonerada = NormativeGuard.inspectLine({
      numeroLinea: 3,
      descuentos: [{ montoDescuento: '100.00000', codigoDescuento: '01' }],
      impuestos: [
        {
          codigo: '01',
          codigoTarifaIVA: '08',
          exoneracion: {
            tipoDocumentoEX1: '04',
            numeroDocumento: 'AL-03',
            nombreInstitucion: '01',
            fechaEmisionEX: '2025-09-01',
            tarifaExonerada: '5.00',
          },
        },
      ],
    });
    expect(violationsRegaliaExonerada).toHaveLength(1);
    expect(violationsRegaliaExonerada[0]?.regla).toBe('R-EXO-02 / AMB-05');
    expect(violationsRegaliaExonerada[0]?.estadoNormativo).toBe('CONFLICTIVA');
  });

  it('bloquea AMB-06: Descuento código 02 o mezcla de descuentos 01/03 con descuentos comerciales en la misma línea', () => {
    const violationsCodigo02 = NormativeGuard.inspectLine({
      numeroLinea: 1,
      descuentos: [{ montoDescuento: '50.00000', codigoDescuento: '02' }],
    });
    expect(violationsCodigo02).toHaveLength(1);
    expect(violationsCodigo02[0]?.regla).toBe('AMB-06 / NOTA-20-CODIGO-02');
    expect(violationsCodigo02[0]?.referenciaNormativa.ambiguityId).toBe('AMB-06');

    const violationsMixto = NormativeGuard.inspectLine({
      numeroLinea: 2,
      descuentos: [
        { montoDescuento: '50.00000', codigoDescuento: '07' },
        { montoDescuento: '50.00000', codigoDescuento: '03' },
      ],
    });
    expect(violationsMixto).toHaveLength(1);
    expect(violationsMixto[0]?.regla).toBe('AMB-06 / DESCUENTOS-MIXTOS-REGALIA');
    expect(violationsMixto[0]?.referenciaNormativa.ambiguityId).toBe('AMB-06');
  });
});
