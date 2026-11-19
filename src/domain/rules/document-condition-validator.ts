import {
  type DocumentType,
  isLineFieldInexistent,
  type LineFieldKey,
} from '../catalogs/document-types.js';
import { IVA_TARIFF_CATALOG } from '../catalogs/iva-tariffs.js';
import { TAX_CODE_CATALOG } from '../catalogs/tax-codes.js';
import { DomainError, type DomainViolationDetail } from '../errors/domain.error.js';
import type {
  DocumentCalculationContextInput,
  LineDetailInput,
} from '../types/calculation-context.js';
import type { NormativeReference } from '../types/normative-status.js';

const CONDITION_4_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [12, 26, 33, 34, 35, 37, 39, 44, 46],
  sectionOrNote: 'Sección 4.2 — Condición 4 (Inexistente) por tipo de comprobante',
  status: 'VERIFICADA',
});

const OTROS_CARGOS_ONLY_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [26, 47, 80],
  sectionOrNote:
    'Sección 4.2 — DetalleServicio condicional (pág. 26) y OtrosCargos códigos 04, 08, 09, 10 de Nota 16 (págs. 47 y 80)',
  status: 'VERIFICADA',
});

const MONTO_TOTAL_REP_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [27, 35, 36],
  sectionOrNote:
    'Sección 4.2 — REP: MontoTotal Condición 1 (pág. 35); Cantidad y PrecioUnitario Condición 4 (págs. 27 y 35)',
  status: 'VERIFICADA',
});
function hasDefinedValue(val: unknown): boolean {
  if (val === undefined || val === null) {
    return false;
  }
  if (Array.isArray(val)) {
    return val.length > 0;
  }
  return true;
}

/**
 * Valida las condiciones estructurales y normativas verificadas que dependen
 * del `tipoDocumento` (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`):
 * 1. Presencia de líneas (y rechazo explícito en Fase 1 de comprobantes vacíos).
 * 2. Prohibición de enviar campos con Condición `4` (Inexistente) para el `tipoDocumento`.
 * 3. Prohibición de `Codigo = "08"` en `FEE` (Nota 8, llamada 25) y restricción de tarifas `"05"` y `"06"` a `NC`/`ND`.
 * 4. Obligatoriedad de `montoTotal` en cada línea REP (R-LIN-02, pág. 35).
 * 5. Rechazo de `montoTotal` en FE/FEE/FEC/TE/NC/ND (campo de entrada exclusivo de REP).
 *
 * Campos excluidos de esta validación (responsabilidad de la API interna de facturación):
 * - `condicionVenta`: no es operando de ninguna fórmula ni selector de tratamiento tributario.
 * - `informacionReferencia`: datos de construcción del comprobante ante Hacienda (XML_ONLY).
 */
export function validateDocumentConditions(context: DocumentCalculationContextInput): void {
  const { tipoDocumento, lineas } = context;

  if (lineas.length === 0) {
    throw new DomainError(
      'OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1',
      `El comprobante '${tipoDocumento}' fue recibido sin líneas de detalle. En el Anexo 1 v4.4 (págs. 26 y 47), omitir DetalleServicio solo es válido en FE, TE, NC y ND cuando se facturan exclusivamente OtrosCargos (códigos 04, 08, 09 o 10 de la Nota 16), lo cual pertenece a la Fase 2.`,
      [
        {
          campo: 'lineas',
          regla: 'DETALLE_SERVICIO_REQUERIDO_EN_FASE_1',
          descripcion: `Se requiere al menos 1 línea en Fase 1 para '${tipoDocumento}'.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: OTROS_CARGOS_ONLY_REF,
        },
      ],
    );
  }

  // Validación línea por línea de campos Condición 4 (Inexistente) y reglas por tipoDocumento
  const condition4Violations: DomainViolationDetail[] = [];

  for (const linea of lineas) {
    collectLineCondition4Violations(tipoDocumento, linea, condition4Violations);
  }

  if (condition4Violations.length > 0) {
    throw new DomainError(
      'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
      `Se enviaron campos que tienen Condición 4 (Inexistente) para el comprobante '${tipoDocumento}' según el Anexo 1 v4.4.`,
      condition4Violations,
    );
  }

  // Validación de montoTotal por línea:
  // - REP: obligatorio (R-LIN-02, pág. 35).
  // - FE/FEE/FEC/TE/NC/ND: campo de entrada exclusivo de REP; rechazado si se envía.
  for (const linea of lineas) {
    validateMontoTotalInput(tipoDocumento, linea);
  }

  // Validación de restricciones de códigos de impuesto y tarifas transitorias por tipoDocumento
  for (const linea of lineas) {
    validateLineTaxCatalogConstraints(tipoDocumento, linea);
  }
}

/**
 * Valida el campo de entrada `montoTotal` según el tipo de comprobante.
 *
 * En REP (R-LIN-02, pág. 35): obligatorio en cada línea.
 * En FE/FEE/FEC/TE/NC/ND: campo exclusivo de REP; rechazado si se envía.
 *
 * Fundamento: Anexo 1 v4.4, págs. 27, 35 y 36.
 */
function validateMontoTotalInput(tipoDocumento: DocumentType, linea: LineDetailInput): void {
  if (tipoDocumento === 'REP') {
    if (!hasDefinedValue(linea.montoTotal)) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${linea.numeroLinea}: El campo 'montoTotal' es obligatorio en REP (R-LIN-02, pág. 35 del Anexo 1 v4.4). Representa el monto del pago recibido directamente.`,
        [
          {
            numeroLinea: linea.numeroLinea,
            campo: 'montoTotal',
            regla: 'R-LIN-02',
            descripcion:
              'MontoTotal es Condición 1 (Obligatorio) en REP. Cantidad y PrecioUnitario son Condición 4 (Inexistente).',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: MONTO_TOTAL_REP_REF,
          },
        ],
      );
    }
  } else {
    if (hasDefinedValue(linea.montoTotal)) {
      throw new DomainError(
        'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
        `Línea ${linea.numeroLinea}: El campo 'montoTotal' es de entrada exclusiva para REP y no puede enviarse en un comprobante '${tipoDocumento}'. En ${tipoDocumento}, MontoTotal se calcula como Cantidad × PrecioUnitario (R-LIN-01).`,
        [
          {
            numeroLinea: linea.numeroLinea,
            campo: 'montoTotal',
            regla: 'R-LIN-01',
            descripcion: `'montoTotal' como campo de entrada es exclusivo de REP. En '${tipoDocumento}' se calcula internamente.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: MONTO_TOTAL_REP_REF,
          },
        ],
      );
    }
  }
}

function checkFieldCondition4(
  tipoDocumento: DocumentType,
  numeroLinea: number,
  fieldKey: LineFieldKey,
  fieldPath: string,
  value: unknown,
  violations: DomainViolationDetail[],
): void {
  if (hasDefinedValue(value) && isLineFieldInexistent(tipoDocumento, fieldKey)) {
    violations.push({
      numeroLinea,
      campo: fieldPath,
      regla: `CONDICION_4_INEXISTENTE_EN_${tipoDocumento}`,
      descripcion: `El campo '${fieldKey}' tiene Condición 4 (Inexistente) en un comprobante '${tipoDocumento}' y debe omitirse.`,
      estadoNormativo: 'VERIFICADA',
      referenciaNormativa: CONDITION_4_REF,
    });
  }
}

function collectLineCondition4Violations(
  tipoDocumento: DocumentType,
  linea: LineDetailInput,
  violations: DomainViolationDetail[],
): void {
  const n = linea.numeroLinea;
  checkFieldCondition4(
    tipoDocumento,
    n,
    'codigoCABYS',
    'codigoCABYS',
    linea.codigoCABYS,
    violations,
  );
  checkFieldCondition4(tipoDocumento, n, 'cantidad', 'cantidad', linea.cantidad, violations);
  checkFieldCondition4(
    tipoDocumento,
    n,
    'unidadMedida',
    'unidadMedida',
    linea.unidadMedida,
    violations,
  );
  checkFieldCondition4(
    tipoDocumento,
    n,
    'precioUnitario',
    'precioUnitario',
    linea.precioUnitario,
    violations,
  );
  checkFieldCondition4(tipoDocumento, n, 'descuento', 'descuentos', linea.descuentos, violations);
  checkFieldCondition4(
    tipoDocumento,
    n,
    'ivaCobradoFabrica',
    'ivaCobradoFabrica',
    linea.ivaCobradoFabrica,
    violations,
  );
  checkFieldCondition4(
    tipoDocumento,
    n,
    'baseImponible',
    'baseImponibleEspecial',
    linea.baseImponibleEspecial,
    violations,
  );

  if (linea.impuestos) {
    linea.impuestos.forEach((imp, idx) => {
      const prefix = `impuestos[${idx}]`;
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.codigo',
        `${prefix}.codigo`,
        imp.codigo,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.codigoImpuestoOTRO',
        `${prefix}.codigoImpuestoOTRO`,
        imp.codigoImpuestoOTRO,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.codigoTarifaIVA',
        `${prefix}.codigoTarifaIVA`,
        imp.codigoTarifaIVA,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.tarifa',
        `${prefix}.tarifa`,
        imp.tarifa,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.factorCalculoIVA',
        `${prefix}.factorCalculoIVA`,
        imp.factorCalculoIVA,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.datosImpuestoEspecifico',
        `${prefix}.datosImpuestoEspecifico`,
        imp.datosImpuestoEspecifico,
        violations,
      );
      checkFieldCondition4(
        tipoDocumento,
        n,
        'impuesto.exoneracion',
        `${prefix}.exoneracion`,
        imp.exoneracion,
        violations,
      );
    });
  }
}

function validateLineTaxCatalogConstraints(
  tipoDocumento: DocumentType,
  linea: LineDetailInput,
): void {
  if (!linea.impuestos) {
    return;
  }

  linea.impuestos.forEach((imp, idx) => {
    const prefix = `impuestos[${idx}]`;

    if (imp.codigo) {
      const taxMeta = TAX_CODE_CATALOG[imp.codigo];
      if (taxMeta.forbiddenDocumentTypes.includes(tipoDocumento)) {
        throw new DomainError(
          'TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT',
          `El código de impuesto '${imp.codigo}' (${taxMeta.description}) no está permitido en un comprobante '${tipoDocumento}' (Nota 8 del Anexo 1 v4.4).`,
          [
            {
              numeroLinea: linea.numeroLinea,
              campo: `${prefix}.codigo`,
              regla: 'NOTA_8_RESTRICCION_COMPROBANTE',
              descripcion: `El código de impuesto '${imp.codigo}' está prohibido en '${tipoDocumento}'.`,
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
    }

    if (imp.codigoTarifaIVA && imp.codigoTarifaIVA !== '07') {
      const tariffMeta = IVA_TARIFF_CATALOG[imp.codigoTarifaIVA];
      if (!tariffMeta.allowedDocumentTypes.includes(tipoDocumento)) {
        throw new DomainError(
          'TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT',
          `El código de tarifa IVA '${imp.codigoTarifaIVA}' (${tariffMeta.description}) solo está permitido en los comprobantes [${tariffMeta.allowedDocumentTypes.join(', ')}] y no puede utilizarse en '${tipoDocumento}' (Bitácora ítem 66 y Nota 8.1 del Anexo 1 v4.4).`,
          [
            {
              numeroLinea: linea.numeroLinea,
              campo: `${prefix}.codigoTarifaIVA`,
              regla: 'NOTA_8_1_RESTRICCION_TARIFA_IVA',
              descripcion: `Tarifa IVA '${imp.codigoTarifaIVA}' inválida para '${tipoDocumento}'.`,
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: tariffMeta.normativeReference,
            },
          ],
        );
      }
    }
  });
}
