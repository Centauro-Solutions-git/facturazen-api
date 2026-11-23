import type { DocumentType } from '../../catalogs/document-types.js';
import { DomainError } from '../../errors/domain.error.js';
import { DecimalMoney, DecimalRate } from '../../value-objects/decimal-values.js';
import type { TaxInput, TaxResult } from '../line-calculation.types.js';

const R_EXO_01_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [7, 10, 45, 46],
  sectionOrNote:
    'Pág. 46 — MontoExoneracion: TarifaExonerada × (SubTotal o BaseImponible); no puede superar Monto del impuesto. Pág. 47 — ImpuestoNeto = Monto − MontoExoneracion.',
  status: 'VERIFICADA' as const,
});

/**
 * Etapa 6 del pipeline de línea: cálculo de MontoExoneracion (R-EXO-01).
 *
 * Aplica a IVA General (Codigo = "01") e IVA Especial (Codigo = "07") en
 * {FE, FEC, TE, NC, ND} — los únicos comprobantes donde Exoneracion
 * tiene Condición 2 (Condicional) y BaseImponible existe (Condición 1).
 *
 * Precondición de correlación (FZ-AUD-01):
 *   `impuestosInput` debe contener únicamente los impuestos IVA (01/07/08)
 *   en el mismo orden que `taxResults`. `line-calculator.ts` garantiza esto
 *   filtrando `input.impuestos` antes de llamar a esta función. Los impuestos
 *   específicos (03/05/06/12) nunca tienen exoneración (NormativeGuard AMB-05
 *   Escenario 5 los bloquea) y no deben incluirse en `impuestosInput`.
 *
 * Fórmula verificada (Anexo 1 v4.4, pág. 46):
 *   MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100))
 *
 * Restricción verificada (pág. 46):
 *   MontoExoneracion ≤ Monto del impuesto
 *
 * Restricción verificada (pág. 45):
 *   0 < TarifaExonerada ≤ Tarifa del impuesto
 *
 * Condiciones por tipoDocumento:
 *   - Exoneracion Condición 4 en FEE y REP (pág. 44) → bloqueado por
 *     validateDocumentConditions antes de llegar aquí.
 *   - Aplica a códigos "01" y "07" con o sin esAsumidoPorEmisor.
 *   - Regalías/bonificaciones con exoneración (AMB-05 Escenario 4) son bloqueadas
 *     por NormativeGuard antes de llegar aquí.
 *   - La combinación regalía/bonificación + IVACobradoFabrica='01' (AMB-08) también
 *     es bloqueada por NormativeGuard antes de llegar aquí.
 *   - Por tanto, si esAsumidoPorEmisor=true y hay exoneración al llegar a esta etapa,
 *     la causa única es IVACobradoFabrica='01' sin regalía/bonificación (AMB-05
 *     Escenario 2, VERIFICADO). La guarda `esRegalia` es correcta en ese contexto.
 *
 * Nota sobre MontoExoneracion en impuestos asumidos:
 *   - Regalías/bonificaciones (esAsumidoPorEmisor=true por R-IVA-05): MontoExoneracion
 *     siempre es undefined porque NormativeGuard bloquea la exoneración en ese escenario
 *     (AMB-05 Escenario 4). La guarda `esRegalia` en esta función refuerza ese invariante.
 *   - IVACobradoFabrica='01' (esAsumidoPorEmisor=true por R-ASU-01): MontoExoneracion
 *     puede existir (AMB-05 Escenario 2, VERIFICADO). ImpuestoAsumidoEmisorFabrica =
 *     Monto - MontoExoneracion (pág. 46). La guarda `esRegalia` resulta false en este
 *     caso (ivaCobradoFabrica==='01'), permitiendo correctamente el cálculo.
 *
 * Fundamento: Anexo 1 v4.4, págs. 7 (ítem 92), 10 (cambio 21/05/2020),
 * 45–46 (MontoExoneracion, ImpuestoAsumidoEmisorFabrica).
 */
export function calcularExoneraciones(
  tipoDocumento: DocumentType,
  numeroLinea: number,
  impuestosInput: readonly TaxInput[] | null | undefined,
  taxResults: readonly TaxResult[],
  baseImponible: DecimalMoney | undefined,
  ivaCobradoFabrica?: '01' | '02' | null,
): {
  readonly taxResultsConExoneracion: readonly TaxResult[];
  readonly reglas: readonly string[];
} {
  // FEE y REP: Exoneracion es Condición 4 — no debe llegar aquí con exoneracion,
  // pero si no hay exoneraciones en ningún impuesto, retornamos sin cambios.
  if (!impuestosInput || impuestosInput.length === 0) {
    return { taxResultsConExoneracion: taxResults, reglas: [] };
  }

  const hayExoneracion = impuestosInput.some((imp) => imp.exoneracion != null);
  if (!hayExoneracion) {
    return { taxResultsConExoneracion: taxResults, reglas: [] };
  }

  // BaseImponible es requerida para calcular MontoExoneracion (pág. 46).
  // En FEE y REP es Condición 4 y el validador ya rechazó la exoneracion antes.
  // Si llegamos aquí sin baseImponible en un comprobante que sí la tiene, es un error interno.
  if (baseImponible === undefined) {
    throw new DomainError(
      'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
      `Línea ${numeroLinea}: BaseImponible es requerida para calcular MontoExoneracion en '${tipoDocumento}' (R-EXO-01, pág. 46).`,
      [
        {
          numeroLinea,
          campo: 'baseImponible',
          regla: 'R-EXO-01',
          descripcion: 'BaseImponible no disponible para calcular MontoExoneracion.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_EXO_01_REF,
        },
      ],
    );
  }

  const updatedResults: TaxResult[] = [];
  let aplicoExoneracion = false;

  for (let i = 0; i < taxResults.length; i++) {
    const taxResult = taxResults[i];
    if (taxResult === undefined) continue;

    const impInput = impuestosInput[i];

    // Solo procesar exoneracion si el impuesto de entrada la tiene.
    // Aplica a IVA General (01) e IVA Especial (07) — AMB-05 Escenarios 1 y 2.
    // Regalías/bonificaciones (esAsumidoPorEmisor=true por R-IVA-05) con exoneración
    // son bloqueadas por NormativeGuard (AMB-05 Escenario 4) antes de llegar aquí.
    // IVACobradoFabrica='01' (esAsumidoPorEmisor=true por R-ASU-01) sí admite
    // exoneración (AMB-05 Escenario 2, VERIFICADO). Se distingue por ivaCobradoFabrica.
    const esRegalia = taxResult.esAsumidoPorEmisor && ivaCobradoFabrica !== '01';
    if (impInput?.exoneracion == null || esRegalia) {
      updatedResults.push(taxResult);
      continue;
    }

    // Solo códigos 01 y 07 admiten exoneración (AMB-05 Escenarios 1 y 2 VERIFICADOS)
    if (taxResult.codigo !== '01' && taxResult.codigo !== '07') {
      updatedResults.push(taxResult);
      continue;
    }

    const tarifaExoneradaStr = impInput.exoneracion.tarifaExonerada;

    // Validar que TarifaExonerada > 0
    const tarifaExonerada = DecimalRate.of(tarifaExoneradaStr, 'tarifaExonerada', {
      allowZero: false,
    });

    // Calcular MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100))
    const montoExoneracionRaw = baseImponible
      .toRawDecimal()
      .times(tarifaExonerada.asUnitFraction());
    const montoExoneracion = DecimalMoney.fromCheckpoint(
      montoExoneracionRaw,
      'STAGE_6_MONTO_EXONERACION',
    );

    // Restricción: MontoExoneracion ≤ Monto del impuesto (pág. 46)
    if (montoExoneracion.toRawDecimal().greaterThan(taxResult.monto.toRawDecimal())) {
      throw new DomainError(
        'NORMATIVE_RULE_PENDING_VALIDATION',
        `Línea ${numeroLinea}: MontoExoneracion (${montoExoneracion.toFixedString()}) no puede ser superior al Monto del impuesto (${taxResult.monto.toFixedString()}) según el Anexo 1 v4.4, pág. 46 (R-EXO-01).`,
        [
          {
            numeroLinea,
            campo: `impuestos[${i}].exoneracion.tarifaExonerada`,
            regla: 'R-EXO-01',
            descripcion: `MontoExoneracion ${montoExoneracion.toFixedString()} > Monto ${taxResult.monto.toFixedString()}.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_EXO_01_REF,
          },
        ],
      );
    }

    updatedResults.push({ ...taxResult, montoExoneracion });
    aplicoExoneracion = true;
  }

  return {
    taxResultsConExoneracion: Object.freeze(updatedResults),
    reglas: aplicoExoneracion ? ['R-EXO-01'] : [],
  };
}
