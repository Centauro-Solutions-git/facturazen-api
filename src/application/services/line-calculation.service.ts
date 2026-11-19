import type {
  LineCalculationInput,
  LineCalculationResult,
  TaxInputREP,
} from '../../domain/pipeline/line-calculation.types.js';
import { calcularLinea } from '../../domain/pipeline/line-calculator.js';
import { DomainError } from '../../domain/errors/domain.error.js';
import type {
  DocumentCalculationContextInput,
  LineTaxInput,
} from '../../domain/types/calculation-context.js';
import { parseAndValidateDocumentContext } from '../schemas/document-context.schema.js';

/**
 * Fachada de aplicación para el cálculo de líneas de detalle.
 *
 * Es el ÚNICO punto de entrada público al pipeline de cálculo.
 * Garantiza que toda solicitud pase por las tres capas de validación antes
 * de invocar el motor de dominio:
 *
 *   1. Validación estructural con Zod (`DocumentCalculationRequestSchema`).
 *   2. Validación de condiciones normativas por `tipoDocumento`
 *      (`validateDocumentConditions`).
 *   3. Guardia Normativa (`NormativeGuard.assertAllRulesVerified`).
 *
 * `calcularLinea` no está exportada desde el índice del paquete; solo es accesible
 * internamente. Esta fachada es la única ruta hacia el motor de dominio.
 *
 * Sin dependencias de AWS, HTTP ni frameworks.
 *
 * @throws ZodError si la estructura del payload es inválida.
 * @throws DomainError si alguna condición normativa o regla tributaria es violada.
 * @throws NormativePendingValidationError si algún escenario está bloqueado.
 */
export const LineCalculationService = Object.freeze({
  /**
   * Valida y calcula todas las líneas de detalle de un comprobante.
   *
   * @param rawRequest Payload sin tipar recibido desde la capa de transporte.
   * @returns Resultados de cálculo por línea, en el mismo orden que la entrada.
   */
  calcularLineas(rawRequest: unknown): readonly LineCalculationResult[] {
    // Pasos 1–3: Zod + validateDocumentConditions + NormativeGuard
    const context: DocumentCalculationContextInput = parseAndValidateDocumentContext(rawRequest);

    const { tipoDocumento } = context;
    const esREP = tipoDocumento === 'REP';

    const inputs: LineCalculationInput[] = context.lineas.map((linea) => {
      const base: LineCalculationInput = {
        tipoDocumento,
        numeroLinea: linea.numeroLinea,
        cantidad: esREP ? undefined : linea.cantidad,
        precioUnitario: esREP ? undefined : linea.precioUnitario,
        // En REP, montoTotal es el campo de entrada explícito (R-LIN-02, pág. 35).
        // El validador garantiza que esté presente antes de llegar aquí.
        montoTotalREP: esREP ? (linea.montoTotal ?? undefined) : undefined,
        descuentos: esREP
          ? undefined
          : linea.descuentos?.map((d) => ({
              montoDescuento: d.montoDescuento,
              codigoDescuento: d.codigoDescuento,
            })),
        impuestos: esREP
          ? undefined
          : linea.impuestos?.map((imp) => ({
              codigo: imp.codigo,
              codigoTarifaIVA: imp.codigoTarifaIVA,
              tarifa: imp.tarifa,
              factorCalculoIVA: imp.factorCalculoIVA,
              tipoProductoEspecifico: imp.tipoProductoEspecifico,
              datosImpuestoEspecifico: imp.datosImpuestoEspecifico
                ? {
                    cantidadUnidadMedida: imp.datosImpuestoEspecifico.cantidadUnidadMedida,
                    volumenUnidadConsumo: imp.datosImpuestoEspecifico.volumenUnidadConsumo,
                    impuestoUnidad: imp.datosImpuestoEspecifico.impuestoUnidad,
                  }
                : undefined,
              // Solo tarifaExonerada es operando de la fórmula R-EXO-01 (pág. 46).
              // Los demás campos de exoneracion son administrativos (XML_ONLY).
              exoneracion: imp.exoneracion?.tarifaExonerada
                ? { tarifaExonerada: imp.exoneracion.tarifaExonerada }
                : undefined,
            })),
        impuestosREP: esREP ? mapearImpuestosREP(linea.impuestos, linea.numeroLinea) : undefined,
        // R-BAS-02 editable: BaseImponible provista por el cliente cuando
        // IVACobradoFabrica='01' o Codigo='07' (pág. 37 del Anexo 1 v4.4).
        baseImponibleEspecial: esREP ? undefined : (linea.baseImponibleEspecial ?? undefined),
        ivaCobradoFabrica: esREP ? undefined : (linea.ivaCobradoFabrica ?? undefined),
      };
      return base;
    });

    return Object.freeze(inputs.map((input) => calcularLinea(input)));
  },
});

/**
 * Convierte los impuestos de entrada de una línea REP al contrato interno `TaxInputREP`.
 *
 * Reglas (Anexo 1 v4.4, pág. 37):
 * - Nodo Impuesto ausente (array vacío o null): permitido (Condición 2 — condicional).
 * - Nodo Impuesto presente con `codigo` válido: se mapea al contrato interno.
 * - Nodo Impuesto presente sin `codigo`: rechazado con `DomainError`
 *   (`MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE`). Impuesto.Codigo es Condición 1 en REP.
 * - Nodo Impuesto presente con `codigo` inválido: rechazado por Zod antes de llegar aquí.
 *
 * @throws DomainError si algún nodo Impuesto presente no tiene `codigo`.
 */
function mapearImpuestosREP(
  impuestos: readonly LineTaxInput[] | null | undefined,
  numeroLinea: number,
): readonly TaxInputREP[] | undefined {
  if (!impuestos || impuestos.length === 0) return undefined;

  return impuestos.map((imp, idx) => {
    if (imp.codigo == null) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El nodo Impuesto[${idx}] en REP requiere el campo 'Codigo' (Condición 1, pág. 37 del Anexo 1 v4.4). El nodo está presente pero 'codigo' es nulo o ausente.`,
        [
          {
            numeroLinea,
            campo: `impuestos[${idx}].codigo`,
            regla: 'R-REP-CODIGO-OBLIGATORIO',
            descripcion:
              'Impuesto.Codigo es Condición 1 en REP cuando el nodo Impuesto está presente (pág. 37).',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [37, 71],
              sectionOrNote:
                'Sección 4.2 — Impuesto > Codigo: Condición 1 en REP (pág. 37); Nota 8 (pág. 71)',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }

    if (imp.codigoTarifaIVA == null || imp.tarifa == null) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El nodo Impuesto[${idx}] en REP requiere 'codigoTarifaIVA' y 'tarifa' para calcular el monto (SubTotal × Tarifa/100, pág. 42 del Anexo 1 v4.4).`,
        [
          {
            numeroLinea,
            campo: `impuestos[${idx}].codigoTarifaIVA`,
            regla: 'R-IVA-06',
            descripcion:
              'codigoTarifaIVA y tarifa son requeridos internamente para calcular el monto del impuesto en REP (pág. 42).',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [42],
              sectionOrNote: 'Sección 4.2 — Impuesto > Monto en REP: SubTotal × (Tarifa / 100)',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }

    return { codigo: imp.codigo, codigoTarifaIVA: imp.codigoTarifaIVA, tarifa: imp.tarifa };
  });
}
