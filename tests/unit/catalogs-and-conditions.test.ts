import { describe, expect, it } from 'vitest';
import {
  assertCondicionVentaAllowedForDocument,
  CONDICION_VENTA_CATALOG,
  isCondicionVentaCode,
} from '../../src/domain/catalogs/condicion-venta.js';
import {
  DISCOUNT_CODE_CATALOG,
  FACTORY_IVA_CATALOG,
  isDiscountCode,
  isFactoryIvaCode,
} from '../../src/domain/catalogs/discount-and-factory-codes.js';
import {
  assertValidDocumentType,
  DOCUMENT_TYPE_CATALOG,
  DOCUMENT_TYPES,
  getLineFieldCondition,
  isDocumentType,
  isLineFieldInexistent,
} from '../../src/domain/catalogs/document-types.js';
import { IVA_TARIFF_CATALOG, isIvaTariffCode } from '../../src/domain/catalogs/iva-tariffs.js';
import {
  isReferenceCode,
  isRepAllowedReferenceDocType,
} from '../../src/domain/catalogs/reference-info.js';
import { isTaxCode, TAX_CODE_CATALOG } from '../../src/domain/catalogs/tax-codes.js';
import { validateDocumentConditions } from '../../src/domain/rules/document-condition-validator.js';

describe('Catálogos oficiales v4.4 y validador de condiciones por tipoDocumento', () => {
  it('reconoce exactamente los 7 tipos de comprobante obligatorios (FE, FEE, FEC, TE, NC, ND, REP)', () => {
    expect(DOCUMENT_TYPES).toEqual(['FE', 'FEE', 'FEC', 'TE', 'NC', 'ND', 'REP']);
    for (const docType of DOCUMENT_TYPES) {
      expect(isDocumentType(docType)).toBe(true);
      expect(assertValidDocumentType(docType)).toBe(docType);
      expect(DOCUMENT_TYPE_CATALOG[docType].normativeReference.status).toBe('VERIFICADA');
    }

    expect(isDocumentType('FEX')).toBe(false);
    expect(() => assertValidDocumentType('INVALIDO')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_DOCUMENT_TYPE' }),
    );
  });

  it('verifica la matriz de Condición 4 (Inexistente) en FEE y REP conforme a la Sección 4.2 del Anexo 1 v4.4', () => {
    expect(isLineFieldInexistent('FEE', 'ivaCobradoFabrica')).toBe(true);
    expect(isLineFieldInexistent('FEE', 'baseImponible')).toBe(true);
    // FactorCalculoIVA es Condición 2 en FEE (pág. 39), no Condición 4.
    // El bloqueo de código 08 en FEE es conservador (AMB-FEE-08), no por Condición 4.
    expect(isLineFieldInexistent('FEE', 'impuesto.factorCalculoIVA')).toBe(false);
    expect(getLineFieldCondition('FEE', 'impuesto.factorCalculoIVA')).toBe(2);
    expect(isLineFieldInexistent('FEE', 'impuesto.exoneracion')).toBe(true);
    expect(isLineFieldInexistent('FEE', 'impuestoAsumidoEmisorFabrica')).toBe(true);
    expect(getLineFieldCondition('FEE', 'precioUnitario')).toBe(1);

    expect(getLineFieldCondition('REP', 'numeroLinea')).toBe(1);
    expect(getLineFieldCondition('REP', 'detalle')).toBe(1);
    expect(getLineFieldCondition('REP', 'impuesto.monto')).toBe(1);
    expect(isLineFieldInexistent('REP', 'codigoCABYS')).toBe(true);
    expect(isLineFieldInexistent('REP', 'cantidad')).toBe(true);
    expect(isLineFieldInexistent('REP', 'precioUnitario')).toBe(true);
    expect(getLineFieldCondition('REP', 'montoTotal')).toBe(1);
    expect(getLineFieldCondition('REP', 'subTotal')).toBe(1);
    expect(getLineFieldCondition('REP', 'impuesto.codigo')).toBe(1);
    expect(getLineFieldCondition('REP', 'impuestoNeto')).toBe(1);
    expect(getLineFieldCondition('REP', 'montoTotalLinea')).toBe(1);
  });

  it('restringe CondicionVenta en REP exclusivamente a 09 y 11, y 08/10 a FE, NC y ND (AMB-04 verificada)', () => {
    expect(isCondicionVentaCode('09')).toBe(true);
    expect(isCondicionVentaCode('98')).toBe(false);

    expect(assertCondicionVentaAllowedForDocument('09', 'REP')).toEqual(
      CONDICION_VENTA_CATALOG['09'],
    );
    expect(assertCondicionVentaAllowedForDocument('11', 'REP')).toEqual(
      CONDICION_VENTA_CATALOG['11'],
    );

    for (const forbiddenInRep of ['01', '02', '08', '10']) {
      expect(() => assertCondicionVentaAllowedForDocument(forbiddenInRep, 'REP')).toThrow(
        expect.objectContaining({ codigo: 'INVALID_REP_CONDICION_VENTA' }),
      );
    }

    expect(() => assertCondicionVentaAllowedForDocument('09', 'FE')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_CONDICION_VENTA_FOR_DOCUMENT' }),
    );

    expect(assertCondicionVentaAllowedForDocument('08', 'FE').code).toBe('08');
    expect(assertCondicionVentaAllowedForDocument('10', 'NC').code).toBe('10');
    expect(() => assertCondicionVentaAllowedForDocument('08', 'TE')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_CONDICION_VENTA_FOR_DOCUMENT' }),
    );
    expect(() => assertCondicionVentaAllowedForDocument('00', 'FE')).toThrow(
      expect.objectContaining({ codigo: 'INVALID_CONDICION_VENTA_FOR_DOCUMENT' }),
    );
  });

  it('verifica la integridad de los catálogos Nota 8, Nota 8.1, Nota 9, Nota 10, Nota 20 y Nota 21', () => {
    expect(isTaxCode('01')).toBe(true);
    expect(isTaxCode('09')).toBe(false);
    expect(TAX_CODE_CATALOG['04'].calculationStatus).toBe('CONFLICTIVA');
    expect(TAX_CODE_CATALOG['02'].calculationStatus).toBe('PENDIENTE');
    expect(TAX_CODE_CATALOG['99'].calculationStatus).toBe('PENDIENTE');

    expect(isIvaTariffCode('08')).toBe(true);
    expect(IVA_TARIFF_CATALOG['05'].allowedDocumentTypes).toEqual(['NC', 'ND']);
    expect(IVA_TARIFF_CATALOG['06'].allowedDocumentTypes).toEqual(['NC', 'ND']);
    expect(IVA_TARIFF_CATALOG['07'].status).toBe('CONFLICTIVA');

    expect(isDiscountCode('01')).toBe(true);
    expect(DISCOUNT_CODE_CATALOG['02'].status).toBe('CONFLICTIVA');
    expect(isFactoryIvaCode('01')).toBe(true);
    expect(FACTORY_IVA_CATALOG['01'].requiresBaseImponible).toBe(true);

    expect(isReferenceCode('17')).toBe(true);
    expect(isRepAllowedReferenceDocType('01')).toBe(true);
    expect(isRepAllowedReferenceDocType('02')).toBe(false);
  });

  it('valida exitosamente contextos válidos de FE, FEE, NC y REP', () => {
    // FE: sin condicionVenta ni informacionReferencia — la calculadora no los requiere
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            codigoCABYS: '4321150300000',
            cantidad: '1.000',
            unidadMedida: 'Unid',
            detalle: 'Portátil',
            precioUnitario: '1000.00000',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08' }],
          },
        ],
      });
    }).not.toThrow();

    // REP: sin condicionVenta ni informacionReferencia — la calculadora no los requiere
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'REP',
        lineas: [
          {
            numeroLinea: 1,
            detalle: 'Abono factura Estado',
            montoTotal: '100000.00000',
            impuestos: [{ monto: '13000.00000' }],
          },
        ],
      });
    }).not.toThrow();

    // NC: sin informacionReferencia — la calculadora no la requiere
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'NC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '500.00000',
          },
        ],
      });
    }).not.toThrow();
  });

  it('rechaza documentos sin líneas y campos Condición 4 en FEE/REP', () => {
    // Sin líneas
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'FE',
        lineas: [],
      });
    }).toThrow(
      expect.objectContaining({
        codigo: 'OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1',
      }),
    );

    // FEE con exoneración (Condición 4 en FEE)
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            impuestos: [
              {
                codigo: '01',
                codigoTarifaIVA: '10',
                exoneracion: {
                  tipoDocumentoEX1: '04',
                  numeroDocumento: 'AL-123',
                  nombreInstitucion: '01',
                  fechaEmisionEX: '2025-09-01',
                  tarifaExonerada: '13.00',
                },
              },
            ],
          },
        ],
      });
    }).toThrow(expect.objectContaining({ codigo: 'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE' }));

    // FEE con codigo 08 (prohibido en FEE)
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'FEE',
        lineas: [
          {
            numeroLinea: 1,
            impuestos: [{ codigo: '08' }],
          },
        ],
      });
    }).toThrow(expect.objectContaining({ codigo: 'TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT' }));

    // FE con tarifa transitoria 06 (solo NC/ND)
    expect(() => {
      validateDocumentConditions({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            impuestos: [{ codigo: '01', codigoTarifaIVA: '06' }],
          },
        ],
      });
    }).toThrow(expect.objectContaining({ codigo: 'TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT' }));
  });
});
