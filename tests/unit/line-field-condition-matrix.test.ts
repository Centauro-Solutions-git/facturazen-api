/**
 * Pruebas de validación independiente de LINE_FIELD_CONDITION_MATRIX.
 *
 * Los valores esperados en este archivo se derivan DIRECTAMENTE de las tablas
 * del Anexo 1 v4.4 del Ministerio de Hacienda (págs. 26–47), NO del código
 * de producción. Cada fixture documenta su referencia normativa exacta.
 *
 * Convención de condiciones (pág. 12 del Anexo 1 v4.4):
 *   1 = Obligatorio
 *   2 = Condicional
 *   3 = Opcional
 *   4 = Inexistente (no debe aparecer en el XML/JSON de ese comprobante)
 */
import { describe, expect, it } from 'vitest';
import {
  getLineFieldCondition,
  isLineFieldInexistent,
  type DocumentType,
  type FieldConditionCode,
  type LineFieldKey,
} from '../../src/domain/catalogs/document-types.js';

// ---------------------------------------------------------------------------
// Fixtures normativos — fuente: Anexo 1 v4.4, págs. 26–47
// Cada entrada: [campo, FE, FEE, FEC, TE, NC, ND, REP, referencia]
// ---------------------------------------------------------------------------
type MatrixFixture = [
  field: LineFieldKey,
  FE: FieldConditionCode,
  FEE: FieldConditionCode,
  FEC: FieldConditionCode,
  TE: FieldConditionCode,
  NC: FieldConditionCode,
  ND: FieldConditionCode,
  REP: FieldConditionCode,
  normativeRef: string,
];

const NORMATIVE_FIXTURES: MatrixFixture[] = [
  // pág. 26 — NumeroLinea: obligatorio (1) en los 7 comprobantes.
  ['numeroLinea', 1, 1, 1, 1, 1, 1, 1, 'Anexo 1 v4.4, pág. 26 — NumeroLinea'],

  // pág. 26, Nota 17 (pág. 80) — CodigoCABYS: obligatorio en FE, FEE, FEC, TE;
  // condicional (2) en NC y ND (no requerido si referencia comprobante anterior
  // al 01/12/2020 o si es NC/ND financiera códigos 09/10 de Nota 9);
  // inexistente (4) en REP.
  ['codigoCABYS', 1, 1, 1, 1, 2, 2, 4, 'Anexo 1 v4.4, pág. 26 y Nota 17 (pág. 80) — CodigoCABYS'],

  // pág. 27 — Cantidad: obligatorio en FE, FEE, FEC, TE, NC, ND; inexistente (4) en REP.
  ['cantidad', 1, 1, 1, 1, 1, 1, 4, 'Anexo 1 v4.4, pág. 27 — Cantidad'],

  // pág. 27 — UnidadMedida: obligatorio en FE, FEE, FEC, TE, NC, ND; inexistente (4) en REP.
  ['unidadMedida', 1, 1, 1, 1, 1, 1, 4, 'Anexo 1 v4.4, pág. 27 — UnidadMedida'],

  // pág. 27 — Detalle: obligatorio (1) en los 7 comprobantes.
  ['detalle', 1, 1, 1, 1, 1, 1, 1, 'Anexo 1 v4.4, pág. 27 — Detalle'],

  // pág. 35 — PrecioUnitario: obligatorio en FE, FEE, FEC, TE, NC, ND; inexistente (4) en REP.
  ['precioUnitario', 1, 1, 1, 1, 1, 1, 4, 'Anexo 1 v4.4, pág. 35 — PrecioUnitario'],

  // pág. 35 — MontoTotal: obligatorio (1) en los 7 comprobantes.
  // En REP es el monto del pago (condición 1, no 4).
  [
    'montoTotal',
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    'Anexo 1 v4.4, pág. 35 — MontoTotal (en REP = monto del pago)',
  ],

  // pág. 35 — Descuento: opcional (3) en FE, FEE, FEC, TE;
  // condicional (2) en NC y ND (cuando la nota ajusta descuentos del comprobante original);
  // inexistente (4) en REP.
  ['descuento', 3, 3, 3, 3, 2, 2, 4, 'Anexo 1 v4.4, págs. 35–36 — Descuento'],

  // pág. 36 — SubTotal: obligatorio (1) en los 7 comprobantes.
  // En REP es el monto del pago sin impuestos (condición 1, no 4).
  [
    'subTotal',
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    'Anexo 1 v4.4, pág. 36 — SubTotal (en REP = monto sin impuestos)',
  ],

  // pág. 36, Nota 21 (pág. 82) — IVACobradoFabrica: condicional (2) en FE, TE, NC, ND;
  // inexistente (4) en FEC, FEE y REP.
  [
    'ivaCobradoFabrica',
    2,
    4,
    4,
    2,
    2,
    2,
    4,
    'Anexo 1 v4.4, pág. 36 y Nota 21 (pág. 82) — IVACobradoFabrica',
  ],

  // pág. 37 — BaseImponible: obligatorio (1) cuando el bien/servicio está gravado
  // en FE, FEC, TE, NC, ND; inexistente (4) en FEE y REP.
  // NOTA: la condición 1 no significa que siempre se calcule; significa que cuando
  // la línea está gravada, el campo DEBE estar presente. La editabilidad (IVACobradoFabrica="01"
  // o Codigo="07") es una propiedad del campo, no cambia su condición de presencia.
  ['baseImponible', 1, 4, 1, 1, 1, 1, 4, 'Anexo 1 v4.4, pág. 37 — BaseImponible'],

  // pág. 37 — Impuesto (nodo): obligatorio (1) en FE, FEE, FEC, TE, NC, ND;
  // condicional (2) en REP (obligatorio cuando condicionVenta es "09" o "11").
  ['impuesto', 1, 1, 1, 1, 1, 1, 2, 'Anexo 1 v4.4, pág. 37 — Impuesto (nodo)'],

  // pág. 37, Nota 8 (pág. 71) — Impuesto > Codigo: obligatorio (1) dentro del nodo
  // en todos los comprobantes donde el nodo existe, incluido REP (pág. 37).
  // Condición 1 en REP: cuando el nodo Impuesto está presente, Codigo es obligatorio.
  [
    'impuesto.codigo',
    1,
    1,
    1,
    1,
    1,
    1,
    1,
    'Anexo 1 v4.4, pág. 37 y Nota 8 (pág. 71) — Impuesto > Codigo',
  ],

  // pág. 38 — Impuesto > CodigoImpuestoOTRO: condicional (2) cuando Codigo = "99";
  // inexistente (4) en REP.
  [
    'impuesto.codigoImpuestoOTRO',
    2,
    2,
    2,
    2,
    2,
    2,
    4,
    'Anexo 1 v4.4, pág. 38 — Impuesto > CodigoImpuestoOTRO',
  ],

  // pág. 38, Nota 8.1 (pág. 72) — Impuesto > CodigoTarifaIVA: condicional (2) para
  // códigos 01 y 07 en todos los comprobantes donde aplica IVA, incluido REP (pág. 38).
  [
    'impuesto.codigoTarifaIVA',
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    'Anexo 1 v4.4, pág. 38 y Nota 8.1 (pág. 72) — Impuesto > CodigoTarifaIVA',
  ],

  // pág. 38 — Impuesto > Tarifa: condicional (2) para códigos 01, 07 y 12
  // en todos los comprobantes donde aplica IVA, incluido REP (pág. 38).
  ['impuesto.tarifa', 2, 2, 2, 2, 2, 2, 2, 'Anexo 1 v4.4, págs. 38–39 — Impuesto > Tarifa'],

  // pág. 39 — Impuesto > FactorCalculoIVA: condicional (2) para código 08
  // en todos los comprobantes, incluidos FEE y REP (Condición 2 en todos).
  // El bloqueo de código 08 en FEE (AMB-FEE-08) y REP (Condición 4 de Codigo)
  // se gestiona mediante forbiddenDocumentTypes en tax-codes.ts, no por Condición 4 aquí.
  [
    'impuesto.factorCalculoIVA',
    2,
    2,
    2,
    2,
    2,
    2,
    2,
    'Anexo 1 v4.4, pág. 39 — Impuesto > FactorCalculoIVA (Condición 2 en todos los comprobantes)',
  ],

  // págs. 39–41 — Impuesto > DatosImpuestoEspecifico: condicional (2) para códigos
  // 03, 04, 05, 06 en FE, TE, NC, ND; inexistente (4) en FEC, FEE y REP.
  [
    'impuesto.datosImpuestoEspecifico',
    2,
    4,
    4,
    2,
    2,
    2,
    4,
    'Anexo 1 v4.4, págs. 39–41 — Impuesto > DatosImpuestoEspecifico',
  ],

  // pág. 42 — Impuesto > Monto: obligatorio (1) dentro del nodo Impuesto en todos
  // los comprobantes donde el nodo existe, incluido REP.
  ['impuesto.monto', 1, 1, 1, 1, 1, 1, 1, 'Anexo 1 v4.4, págs. 42–44 — Impuesto > Monto'],

  // págs. 44–46 — Impuesto > Exoneracion: condicional (2) en FE, FEC, TE, NC, ND;
  // inexistente (4) en FEE y REP.
  [
    'impuesto.exoneracion',
    2,
    4,
    2,
    2,
    2,
    2,
    4,
    'Anexo 1 v4.4, págs. 44–46 — Impuesto > Exoneracion',
  ],

  // pág. 47 — ImpuestoNeto: obligatorio (1) en FE, FEC, TE, NC, ND, REP;
  // inexistente (4) en FEE.
  ['impuestoNeto', 1, 4, 1, 1, 1, 1, 1, 'Anexo 1 v4.4, pág. 47 — ImpuestoNeto'],

  // págs. 46–47 — ImpuestoAsumidoEmisorFabrica: obligatorio (1) en FE y TE;
  // condicional (2) en NC y ND; inexistente (4) en FEC, FEE y REP.
  [
    'impuestoAsumidoEmisorFabrica',
    1,
    4,
    4,
    1,
    2,
    2,
    4,
    'Anexo 1 v4.4, págs. 46–47 — ImpuestoAsumidoEmisorFabrica',
  ],

  // pág. 47 — MontoTotalLinea: obligatorio (1) en los 7 comprobantes.
  ['montoTotalLinea', 1, 1, 1, 1, 1, 1, 1, 'Anexo 1 v4.4, pág. 47 — MontoTotalLinea'],
];

const DOC_TYPES: DocumentType[] = ['FE', 'FEE', 'FEC', 'TE', 'NC', 'ND', 'REP'];

describe('LINE_FIELD_CONDITION_MATRIX — validación independiente contra Anexo 1 v4.4', () => {
  it('cubre exactamente los 23 campos de LineaDetalle definidos en el Anexo 1 v4.4', () => {
    expect(NORMATIVE_FIXTURES).toHaveLength(23);
  });

  it.each(NORMATIVE_FIXTURES)(
    'campo "%s": condiciones [FE=%i, FEE=%i, FEC=%i, TE=%i, NC=%i, ND=%i, REP=%i] — %s',
    (field, fe, fee, fec, te, nc, nd, rep) => {
      const expected: Record<DocumentType, FieldConditionCode> = {
        FE: fe,
        FEE: fee,
        FEC: fec,
        TE: te,
        NC: nc,
        ND: nd,
        REP: rep,
      };
      for (const docType of DOC_TYPES) {
        expect(getLineFieldCondition(docType, field)).toBe(expected[docType]);
      }
    },
  );

  it('identifica correctamente todos los campos Inexistentes (condición 4) por comprobante', () => {
    // FEE: campos inexistentes según págs. 36, 37, 44–46 y 47
    const feeInexistentes: LineFieldKey[] = [
      'ivaCobradoFabrica',
      'baseImponible',
      'impuesto.datosImpuestoEspecifico',
      'impuesto.exoneracion',
      'impuestoNeto',
      'impuestoAsumidoEmisorFabrica',
    ];
    for (const field of feeInexistentes) {
      expect(isLineFieldInexistent('FEE', field)).toBe(true);
    }
    // FactorCalculoIVA es Condición 2 en FEE (pág. 39), no Condición 4.
    expect(isLineFieldInexistent('FEE', 'impuesto.factorCalculoIVA')).toBe(false);
    expect(getLineFieldCondition('FEE', 'impuesto.factorCalculoIVA')).toBe(2);

    // FEC: campos inexistentes según págs. 36, 39–41 y 46–47
    const fecInexistentes: LineFieldKey[] = [
      'ivaCobradoFabrica',
      'impuesto.datosImpuestoEspecifico',
      'impuestoAsumidoEmisorFabrica',
    ];
    for (const field of fecInexistentes) {
      expect(isLineFieldInexistent('FEC', field)).toBe(true);
    }

    // REP: campos inexistentes según págs. 26–47
    const repInexistentes: LineFieldKey[] = [
      'codigoCABYS',
      'cantidad',
      'unidadMedida',
      'precioUnitario',
      'ivaCobradoFabrica',
      'baseImponible',
      'impuesto.codigoImpuestoOTRO',
      'impuesto.datosImpuestoEspecifico',
      'impuesto.exoneracion',
      'impuestoAsumidoEmisorFabrica',
    ];
    for (const field of repInexistentes) {
      expect(isLineFieldInexistent('REP', field)).toBe(true);
    }
    // FactorCalculoIVA es Condición 2 en REP (pág. 39), no Condición 4.
    expect(isLineFieldInexistent('REP', 'impuesto.factorCalculoIVA')).toBe(false);
    expect(getLineFieldCondition('REP', 'impuesto.factorCalculoIVA')).toBe(2);
  });

  it('confirma campos obligatorios (condición 1) en REP que la versión anterior tenía incorrectos', () => {
    // Estos campos estaban marcados como 3 o 4 en la versión anterior — son condición 1.
    expect(getLineFieldCondition('REP', 'numeroLinea')).toBe(1);
    expect(getLineFieldCondition('REP', 'detalle')).toBe(1);
    expect(getLineFieldCondition('REP', 'montoTotal')).toBe(1);
    expect(getLineFieldCondition('REP', 'subTotal')).toBe(1);
    expect(getLineFieldCondition('REP', 'montoTotalLinea')).toBe(1);
    expect(getLineFieldCondition('REP', 'impuesto.monto')).toBe(1);
    expect(getLineFieldCondition('REP', 'impuestoNeto')).toBe(1);
    // impuesto.codigo: Condición 1 en REP (pág. 37) — corregido en esta iteración.
    expect(getLineFieldCondition('REP', 'impuesto.codigo')).toBe(1);
  });

  it('confirma condición 2 (condicional) en NC/ND para codigoCABYS y descuento', () => {
    // codigoCABYS: condicional en NC y ND (Nota 17, pág. 80)
    expect(getLineFieldCondition('NC', 'codigoCABYS')).toBe(2);
    expect(getLineFieldCondition('ND', 'codigoCABYS')).toBe(2);
    // descuento: condicional en NC y ND (págs. 35–36)
    expect(getLineFieldCondition('NC', 'descuento')).toBe(2);
    expect(getLineFieldCondition('ND', 'descuento')).toBe(2);
    // pero opcional (3) en FE, FEE, FEC, TE
    expect(getLineFieldCondition('FE', 'descuento')).toBe(3);
    expect(getLineFieldCondition('FEE', 'descuento')).toBe(3);
    expect(getLineFieldCondition('FEC', 'descuento')).toBe(3);
    expect(getLineFieldCondition('TE', 'descuento')).toBe(3);
  });

  it('confirma condición 1 (obligatorio) para baseImponible en FE, FEC, TE, NC, ND — no condición 2', () => {
    // BaseImponible es obligatorio (1) cuando la línea está gravada, no condicional (2).
    // La editabilidad bajo IVACobradoFabrica="01" o Codigo="07" es una propiedad
    // del campo, no cambia su condición de presencia en el XML.
    expect(getLineFieldCondition('FE', 'baseImponible')).toBe(1);
    expect(getLineFieldCondition('FEC', 'baseImponible')).toBe(1);
    expect(getLineFieldCondition('TE', 'baseImponible')).toBe(1);
    expect(getLineFieldCondition('NC', 'baseImponible')).toBe(1);
    expect(getLineFieldCondition('ND', 'baseImponible')).toBe(1);
    // Inexistente en FEE y REP
    expect(isLineFieldInexistent('FEE', 'baseImponible')).toBe(true);
    expect(isLineFieldInexistent('REP', 'baseImponible')).toBe(true);
  });

  it('confirma condición 4 (inexistente) para ivaCobradoFabrica en FEC — no condición 2', () => {
    // FEC no admite IVACobradoFabrica (pág. 36, Nota 21 pág. 82).
    expect(isLineFieldInexistent('FEC', 'ivaCobradoFabrica')).toBe(true);
    // FEE y REP también inexistente
    expect(isLineFieldInexistent('FEE', 'ivaCobradoFabrica')).toBe(true);
    expect(isLineFieldInexistent('REP', 'ivaCobradoFabrica')).toBe(true);
    // Condicional (2) en FE, TE, NC, ND
    expect(getLineFieldCondition('FE', 'ivaCobradoFabrica')).toBe(2);
    expect(getLineFieldCondition('TE', 'ivaCobradoFabrica')).toBe(2);
  });

  it('confirma condición 2 (condicional) para impuesto.exoneracion — no condición 3 (opcional)', () => {
    // Exoneracion es condicional (2), no opcional (3): es obligatoria cuando
    // el comprobante incluye una autorización de exoneración.
    expect(getLineFieldCondition('FE', 'impuesto.exoneracion')).toBe(2);
    expect(getLineFieldCondition('FEC', 'impuesto.exoneracion')).toBe(2);
    expect(getLineFieldCondition('TE', 'impuesto.exoneracion')).toBe(2);
    expect(getLineFieldCondition('NC', 'impuesto.exoneracion')).toBe(2);
    expect(getLineFieldCondition('ND', 'impuesto.exoneracion')).toBe(2);
    expect(isLineFieldInexistent('FEE', 'impuesto.exoneracion')).toBe(true);
    expect(isLineFieldInexistent('REP', 'impuesto.exoneracion')).toBe(true);
  });

  it('confirma condición 4 (inexistente) para impuestoNeto en FEE — no condición 1', () => {
    // ImpuestoNeto es inexistente en FEE (pág. 47).
    expect(isLineFieldInexistent('FEE', 'impuestoNeto')).toBe(true);
    // Obligatorio (1) en REP
    expect(getLineFieldCondition('REP', 'impuestoNeto')).toBe(1);
  });

  it('confirma condición 4 (inexistente) para impuestoAsumidoEmisorFabrica en FEC — no condición 2', () => {
    // ImpuestoAsumidoEmisorFabrica es inexistente en FEC (pág. 46).
    expect(isLineFieldInexistent('FEC', 'impuestoAsumidoEmisorFabrica')).toBe(true);
    // Obligatorio (1) en FE y TE
    expect(getLineFieldCondition('FE', 'impuestoAsumidoEmisorFabrica')).toBe(1);
    expect(getLineFieldCondition('TE', 'impuestoAsumidoEmisorFabrica')).toBe(1);
  });

  it('confirma condición 4 (inexistente) para datosImpuestoEspecifico en FEC — no condición 2', () => {
    // DatosImpuestoEspecifico aplica en FE, TE, NC, ND; inexistente en FEC, FEE y REP.
    expect(isLineFieldInexistent('FEC', 'impuesto.datosImpuestoEspecifico')).toBe(true);
    expect(isLineFieldInexistent('FEE', 'impuesto.datosImpuestoEspecifico')).toBe(true);
    expect(isLineFieldInexistent('REP', 'impuesto.datosImpuestoEspecifico')).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Validaciones condicionales todavía no implementadas en el pipeline
  // (documentadas aquí para trazabilidad; se implementarán en Incremento 2+)
  // ---------------------------------------------------------------------------
  it('PENDIENTE-IMPL: codigoCABYS condición 2 en NC/ND — la validación condicional no está implementada en el pipeline', () => {
    // La matriz registra correctamente la condición 2.
    // El validador de condiciones del Incremento 1 no verifica si el campo
    // está presente cuando es obligatorio por la condición 2 (eso es tarea del pipeline).
    expect(getLineFieldCondition('NC', 'codigoCABYS')).toBe(2);
    expect(getLineFieldCondition('ND', 'codigoCABYS')).toBe(2);
  });

  it('PENDIENTE-IMPL: descuento condición 2 en NC/ND — la validación condicional no está implementada en el pipeline', () => {
    expect(getLineFieldCondition('NC', 'descuento')).toBe(2);
    expect(getLineFieldCondition('ND', 'descuento')).toBe(2);
  });

  it('PENDIENTE-IMPL: impuesto condición 2 en REP — la validación condicional no está implementada en el pipeline', () => {
    // El nodo Impuesto en REP es condicional (2): obligatorio cuando condicionVenta
    // es "09" o "11". El pipeline del Incremento 2 debe implementar esta verificación.
    expect(getLineFieldCondition('REP', 'impuesto')).toBe(2);
  });
});
