import { DomainError } from '../errors/domain.error.js';
import type { NormativeReference } from '../types/normative-status.js';

/**
 * Los 7 tipos de comprobante electrónico oficiales de Factura Zen 3.0
 * según el Anexo y Estructuras v4.4 del Ministerio de Hacienda (Nota 1, pág. 67).
 */
export const DOCUMENT_TYPES = ['FE', 'FEE', 'FEC', 'TE', 'NC', 'ND', 'REP'] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/**
 * Códigos de condición por campo según la nomenclatura del Anexo 1 v4.4 (pág. 12):
 * - 1: Obligatorio
 * - 2: Condicional (obligatorio si se cumple la condición técnica/normativa)
 * - 3: Opcional
 * - 4: Inexistente (no existe dentro del XSD de ese tipo de comprobante; debe omitirse del XML/JSON)
 */
export const FIELD_CONDITIONS = [1, 2, 3, 4] as const;

export type FieldConditionCode = (typeof FIELD_CONDITIONS)[number];

export interface DocumentTypeMetadata {
  readonly code: DocumentType;
  readonly haciendaKeyTypeCode: '01' | '02' | '03' | '04' | '08' | '09' | '10';
  readonly xmlRootNode: string;
  readonly name: string;
  readonly requiresReferenceInfo: boolean;
  readonly allowsOtrosCargosWithoutDetalleServicio: boolean;
  readonly normativeReference: NormativeReference;
}

const DOCUMENT_TYPE_NORMATIVE_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [12, 26, 47, 57, 67],
  sectionOrNote: 'Sección 4.2 (Condiciones 1..4 por comprobante) y Nota 1 (Tipo de Comprobante)',
  status: 'VERIFICADA',
});

/**
 * Catálogo oficial verificado de los 7 tipos de comprobante electrónico.
 */
export const DOCUMENT_TYPE_CATALOG: Readonly<Record<DocumentType, DocumentTypeMetadata>> =
  Object.freeze({
    FE: {
      code: 'FE',
      haciendaKeyTypeCode: '01',
      xmlRootNode: 'FacturaElectronica',
      name: 'Factura Electrónica',
      requiresReferenceInfo: false,
      allowsOtrosCargosWithoutDetalleServicio: true,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    ND: {
      code: 'ND',
      haciendaKeyTypeCode: '02',
      xmlRootNode: 'NotaDebitoElectronica',
      name: 'Nota de Débito Electrónica',
      requiresReferenceInfo: true,
      allowsOtrosCargosWithoutDetalleServicio: true,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    NC: {
      code: 'NC',
      haciendaKeyTypeCode: '03',
      xmlRootNode: 'NotaCreditoElectronica',
      name: 'Nota de Crédito Electrónica',
      requiresReferenceInfo: true,
      allowsOtrosCargosWithoutDetalleServicio: true,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    TE: {
      code: 'TE',
      haciendaKeyTypeCode: '04',
      xmlRootNode: 'TiqueteElectronico',
      name: 'Tiquete Electrónico',
      requiresReferenceInfo: false,
      allowsOtrosCargosWithoutDetalleServicio: true,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    FEC: {
      code: 'FEC',
      haciendaKeyTypeCode: '08',
      xmlRootNode: 'FacturaElectronicaCompra',
      name: 'Factura Electrónica de Compra',
      requiresReferenceInfo: false,
      allowsOtrosCargosWithoutDetalleServicio: false,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    FEE: {
      code: 'FEE',
      haciendaKeyTypeCode: '09',
      xmlRootNode: 'FacturaElectronicaExportacion',
      name: 'Factura Electrónica de Exportación',
      requiresReferenceInfo: false,
      allowsOtrosCargosWithoutDetalleServicio: false,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
    REP: {
      code: 'REP',
      haciendaKeyTypeCode: '10',
      xmlRootNode: 'ReciboElectronicoPago',
      name: 'Recibo Electrónico de Pago',
      requiresReferenceInfo: true,
      allowsOtrosCargosWithoutDetalleServicio: false,
      normativeReference: DOCUMENT_TYPE_NORMATIVE_REF,
    },
  });

/**
 * Campos de `LineaDetalle` (y sus subestructuras `Descuento`, `Impuesto`, `Exoneracion`)
 * cuya condición normativa (`1`, `2`, `3`, `4`) varía según el `tipoDocumento`.
 */
export const LINE_FIELDS = [
  'numeroLinea',
  'codigoCABYS',
  'cantidad',
  'unidadMedida',
  'detalle',
  'precioUnitario',
  'montoTotal',
  'descuento',
  'subTotal',
  'ivaCobradoFabrica',
  'baseImponible',
  'impuesto',
  'impuesto.codigo',
  'impuesto.codigoImpuestoOTRO',
  'impuesto.codigoTarifaIVA',
  'impuesto.tarifa',
  'impuesto.factorCalculoIVA',
  'impuesto.datosImpuestoEspecifico',
  'impuesto.monto',
  'impuesto.exoneracion',
  'impuestoNeto',
  'impuestoAsumidoEmisorFabrica',
  'montoTotalLinea',
] as const;

export type LineFieldKey = (typeof LINE_FIELDS)[number];

/**
 * Matriz verificada de condiciones (`1`, `2`, `3`, `4`) por campo de `LineaDetalle`
 * y `tipoDocumento`, extraída fielmente de las columnas FE, ND, NC, TE, FEC, FEE y REP
 * de la Sección 4.2 del Anexo 1 v4.4 (págs. 26–46).
 */
export const LINE_FIELD_CONDITION_MATRIX: Readonly<
  Record<LineFieldKey, Readonly<Record<DocumentType, FieldConditionCode>>>
> = Object.freeze({
  // pág. 26 — NumeroLinea: condición 1 en los 7 comprobantes.
  numeroLinea: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // pág. 26, Nota 17 (pág. 80) — CodigoCABYS: condición 2 en NC y ND (no obligatorio si referencia
  // comprobante anterior al 01/12/2020 o si es NC/ND financiera códigos 09/10 de Nota 9).
  codigoCABYS: { FE: 1, ND: 2, NC: 2, TE: 1, FEC: 1, FEE: 1, REP: 4 },
  // pág. 27 — Cantidad: condición 4 en REP (Inexistente).
  cantidad: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 4 },
  // pág. 27 — UnidadMedida: condición 4 en REP (Inexistente).
  unidadMedida: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 4 },
  // pág. 27 — Detalle: condición 1 en los 7 comprobantes.
  detalle: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // pág. 35 — PrecioUnitario: condición 4 en REP (Inexistente).
  precioUnitario: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 4 },
  // pág. 35 — MontoTotal: condición 1 en los 7 comprobantes (en REP = monto del pago).
  montoTotal: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // pág. 35 — Descuento: condición 2 en NC y ND (condicional cuando la nota ajusta descuentos
  // del comprobante original); condición 4 en REP (Inexistente).
  descuento: { FE: 3, ND: 2, NC: 2, TE: 3, FEC: 3, FEE: 3, REP: 4 },
  // pág. 36 — SubTotal: condición 1 en los 7 comprobantes (en REP = monto del pago sin impuestos).
  subTotal: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // pág. 36, Nota 21 (pág. 82) — IVACobradoFabrica: condición 4 en FEC (Inexistente), FEE y REP.
  ivaCobradoFabrica: { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 4, FEE: 4, REP: 4 },
  // pág. 37 — BaseImponible: condición 1 cuando el bien/servicio está gravado en FE, FEC, TE, NC, ND;
  // condición 4 en FEE y REP (Inexistente).
  baseImponible: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 4, REP: 4 },
  // pág. 37 — Impuesto (nodo): condición 1 en FE, FEE, FEC, TE, NC, ND; condición 2 en REP
  // (condicional: obligatorio cuando condicionVenta del REP es "09" o "11").
  impuesto: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 2 },
  // pág. 37, Nota 8 (pág. 71) — Impuesto > Codigo: condición 1 en todos los comprobantes donde
  // el nodo Impuesto existe, incluido REP (Condición 1 en REP, pág. 37).
  'impuesto.codigo': { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // pág. 38 — Impuesto > CodigoImpuestoOTRO: condicional (2) cuando Codigo = "99".
  'impuesto.codigoImpuestoOTRO': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 2, FEE: 2, REP: 4 },
  // pág. 38, Nota 8.1 (pág. 72) — Impuesto > CodigoTarifaIVA: condicional (2) para códigos 01 y 07
  // en todos los comprobantes donde aplica IVA, incluido REP (pág. 38).
  'impuesto.codigoTarifaIVA': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 2, FEE: 2, REP: 2 },
  // pág. 38 — Impuesto > Tarifa: condicional (2) para códigos 01, 07 y 12
  // en todos los comprobantes donde aplica IVA, incluido REP (pág. 38).
  'impuesto.tarifa': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 2, FEE: 2, REP: 2 },
  // pág. 39 — Impuesto > FactorCalculoIVA: condicional (2) para código 08 en todos los comprobantes.
  // El PDF (pág. 39) muestra Condición 2 en FE, FEE, FEC, TE, NC, ND y REP sin excepción.
  // El bloqueo de código 08 en FEE y REP se gestiona mediante forbiddenDocumentTypes en tax-codes.ts,
  // no mediante Condición 4 en esta matriz.
  'impuesto.factorCalculoIVA': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 2, FEE: 2, REP: 2 },
  // págs. 39–41 — Impuesto > DatosImpuestoEspecifico: condicional (2) para códigos 03, 04, 05, 06;
  // condición 4 en FEE, FEC y REP.
  'impuesto.datosImpuestoEspecifico': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 4, FEE: 4, REP: 4 },
  // pág. 42 — Impuesto > Monto: condición 1 dentro del nodo Impuesto en todos los comprobantes
  // donde el nodo existe; en REP condición 1 cuando el nodo Impuesto está presente (condición 2).
  'impuesto.monto': { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
  // págs. 44–46 — Impuesto > Exoneracion: condicional (2) en FE, FEC, TE, NC, ND;
  // condición 4 en FEE y REP (Inexistente).
  'impuesto.exoneracion': { FE: 2, ND: 2, NC: 2, TE: 2, FEC: 2, FEE: 4, REP: 4 },
  // pág. 47 — ImpuestoNeto: condición 1 en FE, FEC, TE, NC, ND, REP; condición 4 en FEE (Inexistente).
  impuestoNeto: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 4, REP: 1 },
  // págs. 46–47 — ImpuestoAsumidoEmisorFabrica: condición 1 en FE y TE; condición 2 en NC y ND;
  // condición 4 en FEE, FEC y REP (Inexistente).
  impuestoAsumidoEmisorFabrica: { FE: 1, ND: 2, NC: 2, TE: 1, FEC: 4, FEE: 4, REP: 4 },
  // pág. 47 — MontoTotalLinea: condición 1 en los 7 comprobantes.
  montoTotalLinea: { FE: 1, ND: 1, NC: 1, TE: 1, FEC: 1, FEE: 1, REP: 1 },
});

/**
 * Verifica si un string corresponde a uno de los 7 `tipoDocumento` oficiales.
 */
export function isDocumentType(value: string): value is DocumentType {
  return (DOCUMENT_TYPES as readonly string[]).includes(value);
}

/**
 * Valida y devuelve el `DocumentType` tipado, o lanza `DomainError` (`INVALID_DOCUMENT_TYPE`).
 */
export function assertValidDocumentType(value: string): DocumentType {
  if (!isDocumentType(value)) {
    throw new DomainError(
      'INVALID_DOCUMENT_TYPE',
      `El tipo de documento '${value}' no es válido. Debe ser uno de: ${DOCUMENT_TYPES.join(', ')}.`,
      [
        {
          campo: 'tipoDocumento',
          regla: 'CATALOGO_TIPO_DOCUMENTO_OFICIAL',
          descripcion: `Valor '${value}' fuera del catálogo oficial [${DOCUMENT_TYPES.join(', ')}].`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: DOCUMENT_TYPE_NORMATIVE_REF,
        },
      ],
    );
  }
  return value;
}

/**
 * Obtiene el código de condición (`1`, `2`, `3` o `4`) de un campo de línea para un `tipoDocumento`.
 */
export function getLineFieldCondition(
  documentType: DocumentType,
  field: LineFieldKey,
): FieldConditionCode {
  return LINE_FIELD_CONDITION_MATRIX[field][documentType];
}

/**
 * Determina si un campo de línea es Inexistente (`Condición 4`) para el `tipoDocumento` dado.
 */
export function isLineFieldInexistent(documentType: DocumentType, field: LineFieldKey): boolean {
  return getLineFieldCondition(documentType, field) === 4;
}
