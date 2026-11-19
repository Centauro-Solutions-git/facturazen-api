import type { DiscountCode } from '../../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../../catalogs/document-types.js';
import { DecimalMoney } from '../../value-objects/decimal-values.js';
import { DomainError } from '../../errors/domain.error.js';

/**
 * Tipos de comprobante donde BaseImponible es Condición 4 (Inexistente).
 * Fundamento: LINE_FIELD_CONDITION_MATRIX, campo 'baseImponible', FEE = 4, REP = 4.
 */
const BASE_IMPONIBLE_INEXISTENTE_DOCS: readonly DocumentType[] = ['FEE', 'REP'];

const R_BAS_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [37],
  sectionOrNote:
    'Pág. 37 — BaseImponible: editable cuando IVACobradoFabrica=01 o Codigo=07; debe ser > 0.',
  status: 'VERIFICADA' as const,
});

/**
 * Etapa 3b del pipeline de línea: determinación de BaseImponible.
 *
 * R-BAS-01 (Cálculo estándar sin impuestos específicos):
 *   BaseImponible = SubTotal.
 *   En regalías/bonificaciones (CodigoDescuento ∈ {"01","03"} único):
 *     SubTotal = 0 → BaseImponible = 0.
 *     La base INTERNA del IVA es MontoTotal (R-IVA-05), no este campo XML.
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *
 * R-BAS-02 (Con impuestos específicos que suman a BaseImponible):
 *   BaseImponible = SubTotal + Σ(Monto_j) para impuestos con addsToIvaBaseImponible = true.
 *   Aplica cuando hay impuestos específicos de códigos 05 o 12 en la línea
 *   (pág. 37: BaseImponible = SubTotal + Monto_02 + Monto_04 + Monto_05 + Monto_12).
 *   Los códigos 03 y 06 NO integran BaseImponible (no están listados en pág. 37).
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *
 * R-BAS-02 (BaseImponible editable — IVACobradoFabrica='01' o Codigo='07'):
 *   Cuando ivaCobradoFabrica='01' o la línea tiene un impuesto con codigo='07',
 *   se usa el valor `baseImponibleEspecial` provisto por el cliente.
 *   Validación: baseImponibleEspecial > 0 (pág. 37).
 *   Fundamento: Anexo 1 v4.4, pág. 37.
 *
 * R-BAS-03 (Inexistente en FEE y REP):
 *   BaseImponible tiene Condición 4 → se omite del resultado (undefined).
 *   Fundamento: Anexo 1 v4.4, pág. 37; LINE_FIELD_CONDITION_MATRIX.
 *
 * Nota crítica de diseño:
 *   El campo XML BaseImponible SIEMPRE se calcula por la fórmula de la pág. 37
 *   (SubTotal + impuestos específicos que la integran). En regalías/bonificaciones
 *   al 100%, SubTotal = 0 → BaseImponible = 0. La base interna del IVA en ese
 *   escenario es MontoTotal (R-IVA-05), pero eso NO modifica este campo XML.
 *   Son conceptos distintos e independientes.
 *
 * @param tipoDocumento Tipo de comprobante.
 * @param subTotal SubTotal calculado en Etapa 2.
 * @param codigosDescuento Códigos de descuento de la línea (para documentar el escenario).
 * @param sumaImpuestosEspecificos Suma de montos de impuestos específicos con addsToIvaBaseImponible = true.
 * @param baseImponibleEspecial Valor editado provisto por el cliente (R-BAS-02 editable).
 * @param ivaCobradoFabrica Código de IVA cobrado a nivel de fábrica.
 * @param tieneImpuesto07 Indica si la línea tiene un impuesto con codigo='07'.
 * @param numeroLinea Número de línea para mensajes de error.
 * @returns BaseImponible redondeada a 5 decimales, o undefined si es Condición 4.
 */
export function calcularBaseImponible(
  tipoDocumento: DocumentType,
  subTotal: DecimalMoney,
  codigosDescuento: readonly DiscountCode[],
  sumaImpuestosEspecificos: DecimalMoney = DecimalMoney.ZERO,
  baseImponibleEspecial?: string | null,
  ivaCobradoFabrica?: '01' | '02' | null,
  tieneImpuesto07 = false,
  numeroLinea = 0,
): {
  readonly baseImponible: DecimalMoney | undefined;
  readonly regla: string;
} {
  // R-BAS-03: Condición 4 en FEE y REP
  if (BASE_IMPONIBLE_INEXISTENTE_DOCS.includes(tipoDocumento)) {
    return { baseImponible: undefined, regla: 'R-BAS-03' };
  }

  // R-BAS-02 (editable): IVACobradoFabrica='01' o Codigo='07' → usar baseImponibleEspecial
  // Fundamento: pág. 37 — "Este campo se podrá editar cuando se seleccione en el campo
  // 'IVA cobrado a nivel de fábrica' el Código 01 o en el campo de 'Código del impuesto' el código 07."
  const requiereBaseEditable = ivaCobradoFabrica === '01' || tieneImpuesto07;

  if (requiereBaseEditable) {
    if (!baseImponibleEspecial) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: 'baseImponibleEspecial' es obligatorio cuando IVACobradoFabrica='01' o Codigo='07' (R-BAS-02, pág. 37 del Anexo 1 v4.4).`,
        [
          {
            numeroLinea,
            campo: 'baseImponibleEspecial',
            regla: 'R-BAS-02',
            descripcion:
              "BaseImponible editable requerida para IVACobradoFabrica='01' o Codigo='07'.",
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_BAS_REF,
          },
        ],
      );
    }
    const baseImponible = DecimalMoney.of(baseImponibleEspecial, 'baseImponibleEspecial');
    if (baseImponible.isZero()) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: 'baseImponibleEspecial' debe ser mayor a cero (R-BAS-02, pág. 37 del Anexo 1 v4.4).`,
        [
          {
            numeroLinea,
            campo: 'baseImponibleEspecial',
            regla: 'R-BAS-02',
            descripcion: 'BaseImponible editable debe ser > 0 (pág. 37).',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_BAS_REF,
          },
        ],
      );
    }
    return {
      baseImponible: DecimalMoney.fromCheckpoint(
        baseImponible.toRawDecimal(),
        'STAGE_4_BASE_IMPONIBLE',
      ),
      regla: 'R-BAS-02 (editable)',
    };
  }

  const esRegalia =
    codigosDescuento.length === 1 && (codigosDescuento[0] === '01' || codigosDescuento[0] === '03');

  const hayEspecificos = !sumaImpuestosEspecificos.isZero();

  // R-BAS-02: BaseImponible = SubTotal + Σ(ImpuestosEspecíficos)
  if (hayEspecificos) {
    const baseRaw = subTotal.toRawDecimal().plus(sumaImpuestosEspecificos.toRawDecimal());
    const baseImponible = DecimalMoney.fromCheckpoint(baseRaw, 'STAGE_4_BASE_IMPONIBLE');
    return { baseImponible, regla: 'R-BAS-02' };
  }

  // R-BAS-01: BaseImponible = SubTotal (caso general, sin impuestos específicos)
  // En regalías/bonificaciones al 100%: SubTotal = 0 → BaseImponible = 0 (correcto por R-BAS-01).
  const regla = esRegalia
    ? 'R-BAS-01 (regalía/bonificación: BaseImponible=SubTotal=0)'
    : 'R-BAS-01';

  const baseImponible = DecimalMoney.fromCheckpoint(
    subTotal.toRawDecimal(),
    'STAGE_4_BASE_IMPONIBLE',
  );

  return { baseImponible, regla };
}
