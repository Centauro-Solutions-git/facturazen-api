import { DISCOUNT_CODE_CATALOG } from '../catalogs/discount-and-factory-codes.js';
import { IVA_TARIFF_CATALOG } from '../catalogs/iva-tariffs.js';
import { TAX_CODE_CATALOG } from '../catalogs/tax-codes.js';
import {
  type DomainViolationDetail,
  NormativePendingValidationError,
} from '../errors/domain.error.js';
import type {
  DocumentCalculationContextInput,
  LineDetailInput,
} from '../types/calculation-context.js';
import type { NormativeReference } from '../types/normative-status.js';

const AMB_05_EXONERATION_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [37, 39, 45],
  sectionOrNote:
    'Sección 4.2 — MontoExoneracion (pág. 45): Hacienda solo define SubTotal o BaseImponible * TarifaExonerada; sin respaldo oficial para Bienes Usados (08) — AMB-05 Escenario 3, regalías/bonificaciones (01/03) o impuestos específicos (02..06, 12)',
  status: 'CONFLICTIVA',
  ambiguityId: 'AMB-05',
});

const AMB_08_ROYALTY_FACTORY_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [37, 42, 46, 81, 82],
  sectionOrNote:
    'Nota 20 (pág. 81) y Nota 21 (pág. 82): la combinación simultánea de descuento de regalía/bonificación ("01"/"03") e IVACobradoFabrica="01" activa dos mecanismos con bases internas distintas (MontoTotal vs BaseImponible editable). El Anexo 1 v4.4 no define cuál tiene precedencia ni cómo se calcula ImpuestoAsumidoEmisorFabrica en ese escenario (AMB-08).',
  status: 'PENDIENTE',
  ambiguityId: 'AMB-08',
});

const AMB_06_MIXED_ROYALTY_DISCOUNTS_REF: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [35, 37, 42, 46, 81],
  sectionOrNote:
    'Sección 4.2 — Descuento y BaseImponible (págs. 35 y 37) y Nota 20 (pág. 81): falta regla de precedencia cuando coexisten descuentos 01/03 con descuentos comerciales en la misma línea',
  status: 'CONFLICTIVA',
  ambiguityId: 'AMB-06',
});

/**
 * Guardia Normativa Independiente (`NormativeGuard`).
 *
 * Garantizar que ninguna regla tributaria clasificada como `CONFLICTIVA`, `PENDIENTE`
 * o `INFERIDA` (no aprobada) pueda ejecutarse como comportamiento confirmado en producción.
 *
 * Esta guardia es 100% agnóstica a HTTP o AWS Lambda: inspecciona el contexto de dominio
 * y arroja un `NormativePendingValidationError` con código `NORMATIVE_RULE_PENDING_VALIDATION`
 * y las referencias exactas al Anexo 1 v4.4 (`AMB-01`, `AMB-02`, `AMB-03`, `AMB-05`, `AMB-06`, `AMB-07`, `AMB-08`, `R-ESP-99`).
 */
export const NormativeGuard = Object.freeze({
  /**
   * Evalúa una línea de detalle e identifica todos los escenarios normativos no verificados.
   */
  inspectLine(linea: LineDetailInput): readonly DomainViolationDetail[] {
    const violations: DomainViolationDetail[] = [];
    const numeroLinea = linea.numeroLinea;
    const descuentos = linea.descuentos ?? [];
    const impuestos = linea.impuestos ?? [];

    // 1. Verificación de AMB-06 en descuentos:
    // 1a) Código de descuento "02" (Regalías o bonificaciones IVA cobrado en fábrica)
    descuentos.forEach((desc, idx) => {
      const discountMeta = DISCOUNT_CODE_CATALOG[desc.codigoDescuento];
      if (discountMeta.status !== 'VERIFICADA') {
        violations.push({
          numeroLinea,
          campo: `descuentos[${idx}].codigoDescuento`,
          regla: 'AMB-06 / NOTA-20-CODIGO-02',
          descripcion: `El código de descuento '${desc.codigoDescuento}' (${discountMeta.description}) se encuentra bloqueado porque el Anexo 1 v4.4 (pág. 37) omite su tratamiento en la determinación de BaseImponible (AMB-06).`,
          estadoNormativo: discountMeta.status,
          referenciaNormativa: discountMeta.normativeReference,
        });
      }
    });

    // 1b) Coexistencia de descuentos de regalía/bonificación ("01" o "03") con otros descuentos en la misma línea (AMB-06)
    const hasRoyaltyOrBonusDiscount = descuentos.some(
      (d) => d.codigoDescuento === '01' || d.codigoDescuento === '03',
    );
    if (hasRoyaltyOrBonusDiscount && descuentos.length > 1) {
      violations.push({
        numeroLinea,
        campo: 'descuentos',
        regla: 'AMB-06 / DESCUENTOS-MIXTOS-REGALIA',
        descripcion:
          "La combinación de descuentos de regalía/bonificación ('01' o '03') con descuentos adicionales en una misma línea está bloqueada porque el Anexo 1 v4.4 (pág. 37) no define si la BaseImponible debe tomar el MontoTotal bruto o el saldo tras descuentos comerciales (AMB-06).",
        estadoNormativo: 'CONFLICTIVA',
        referenciaNormativa: AMB_06_MIXED_ROYALTY_DISCOUNTS_REF,
      });
    }

    // 1e) AMB-08: combinación simultánea de regalía/bonificación ("01"/"03") e IVACobradoFabrica='01'.
    // Ambos mecanismos producen esAsumidoPorEmisor=true pero con bases internas distintas
    // (MontoTotal para R-IVA-05 vs BaseImponible editable para R-ASU-01). El Anexo 1 v4.4
    // no define cuál tiene precedencia ni cómo se calcula ImpuestoAsumidoEmisorFabrica.
    // BLOQUEADA PREVENTIVAMENTE — pendiente de criterio normativo.
    if (hasRoyaltyOrBonusDiscount && linea.ivaCobradoFabrica === '01') {
      violations.push({
        numeroLinea,
        campo: 'ivaCobradoFabrica + descuentos',
        regla: 'AMB-08 / REGALIA-FABRICA-COMBINACION',
        descripcion:
          "La combinación simultánea de descuento de regalía ('01') o bonificación ('03') con IVACobradoFabrica='01' está bloqueada porque el Anexo 1 v4.4 (Nota 20 pág. 81 y Nota 21 pág. 82) no define cuál mecanismo tiene precedencia para determinar la base interna del IVA ni cómo se calcula ImpuestoAsumidoEmisorFabrica en ese escenario (AMB-08).",
        estadoNormativo: 'PENDIENTE',
        referenciaNormativa: AMB_08_ROYALTY_FACTORY_REF,
      });
    }

    // 1d) IVACobradoFabrica='02': exige CodigoTarifaIVA='10' (R-IVA-04, Monto=0).
    // IVACobradoFabrica='01': implementado (R-ASU-01). El IVA se calcula sobre BaseImponible
    // editable y se traslada a ImpuestoAsumidoEmisorFabrica (pág. 46).

    // 1c) Regalía/bonificación parcial (AMB-07): el bloqueo de descuento único "01"/"03" que no
    // cubre el 100% de MontoTotal se delega al pipeline de cálculo del Incremento 2, donde
    // MontoTotal ya está materializado y puede compararse con MontoDescuento.
    // La guardia no puede resolver esta comparación sin MontoTotal en el contexto de entrada.

    // 2. Verificación de impuestos: AMB-01 (04), AMB-02 (02), R-ESP-99 (99), AMB-03 (CodigoTarifaIVA = 07) y AMB-05 (Exoneraciones no verificadas)
    impuestos.forEach((imp, idx) => {
      const prefix = `impuestos[${idx}]`;

      if (imp.codigo) {
        const taxMeta = TAX_CODE_CATALOG[imp.codigo];
        if (taxMeta.calculationStatus !== 'VERIFICADA') {
          const ruleId =
            imp.codigo === '04'
              ? 'R-ESP-04 / AMB-01'
              : imp.codigo === '02'
                ? 'R-ESP-02 / AMB-02'
                : `R-ESP-${imp.codigo}`;

          violations.push({
            numeroLinea,
            campo: `${prefix}.codigo`,
            regla: ruleId,
            descripcion: `El cálculo del impuesto con código '${imp.codigo}' (${taxMeta.description}) se encuentra bloqueado en producción por tener estado normativo '${taxMeta.calculationStatus}'.`,
            estadoNormativo: taxMeta.calculationStatus,
            referenciaNormativa: taxMeta.normativeReference,
          });
        }
      }

      // AMB-03: CodigoTarifaIVA = "07" (Transitorio 8% marcado como Código Inhabilitado en Bitácora ítem 67 vs Nota 8.1 llamada 32)
      if (imp.codigoTarifaIVA) {
        const tariffMeta = IVA_TARIFF_CATALOG[imp.codigoTarifaIVA];
        if (tariffMeta.status !== 'VERIFICADA') {
          violations.push({
            numeroLinea,
            campo: `${prefix}.codigoTarifaIVA`,
            regla: 'R-IVA-02 / AMB-03',
            descripcion: `El código de tarifa IVA '${imp.codigoTarifaIVA}' (${tariffMeta.description}) se encuentra bloqueado por contradicción interna en el Anexo 1 v4.4 entre la Bitácora ítem 67 (pág. 6) y la Nota 8.1 llamada 32 (pág. 72) (AMB-03).`,
            estadoNormativo: tariffMeta.status,
            referenciaNormativa: tariffMeta.normativeReference,
          });
        }
      }

      // AMB-05: Exoneraciones fuera de IVA General ("01" estándar sin descuentos "01"/"03") o IVA Especial ("07")
      if (imp.exoneracion) {
        const isStandardOrSpecialIva = imp.codigo === '01' || imp.codigo === '07';

        if (!isStandardOrSpecialIva) {
          violations.push({
            numeroLinea,
            campo: `${prefix}.exoneracion`,
            regla: 'R-EXO-02 / AMB-05',
            descripcion: `La aplicación de exoneración sobre el impuesto código '${imp.codigo ?? 'N/A'}' está bloqueada porque el Anexo 1 v4.4 (pág. 45) solo verifica la fórmula sobre SubTotal o BaseImponible para IVA estándar ('01') e IVA especial ('07') (AMB-05).`,
            estadoNormativo: imp.codigo === '08' ? 'CONFLICTIVA' : 'PENDIENTE',
            referenciaNormativa: AMB_05_EXONERATION_REF,
          });
        } else if (hasRoyaltyOrBonusDiscount) {
          violations.push({
            numeroLinea,
            campo: `${prefix}.exoneracion`,
            regla: 'R-EXO-02 / AMB-05',
            descripcion:
              "La aplicación simultánea de exoneración e IVA sobre líneas con descuento de regalía ('01') o bonificación ('03') está bloqueada porque el impuesto es asumido por el emisor sobre MontoTotal y carece de regla oficial de exoneración en el Anexo 1 v4.4 (AMB-05).",
            estadoNormativo: 'CONFLICTIVA',
            referenciaNormativa: AMB_05_EXONERATION_REF,
          });
        }
      }
    });

    return violations;
  },

  /**
   * Evalúa el contexto completo de un comprobante y lanza `NormativePendingValidationError`
   * si detecta cualquier escenario clasificado como `CONFLICTIVA` o `PENDIENTE`.
   */
  assertAllRulesVerified(context: DocumentCalculationContextInput): void {
    const allViolations: DomainViolationDetail[] = [];

    for (const linea of context.lineas) {
      const lineViolations = NormativeGuard.inspectLine(linea);
      allViolations.push(...lineViolations);
    }

    if (allViolations.length > 0) {
      const firstViolation = allViolations[0];
      const summary =
        firstViolation !== undefined
          ? firstViolation.descripcion
          : 'Se detectó al menos una regla tributaria pendiente de validación normativa.';

      throw new NormativePendingValidationError(summary, allViolations);
    }
  },
});
