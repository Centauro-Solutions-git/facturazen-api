import type { DiscountCode } from '../../catalogs/discount-and-factory-codes.js';
import type { DocumentType } from '../../catalogs/document-types.js';
import { IVA_TARIFF_CATALOG } from '../../catalogs/iva-tariffs.js';
import { DomainError } from '../../errors/domain.error.js';
import { DecimalFactorIVA, DecimalMoney, DecimalRate } from '../../value-objects/decimal-values.js';
import { FiscalDecimal } from '../../value-objects/rounding-policy.js';
import type { TaxInput, TaxInputREP, TaxResult } from '../line-calculation.types.js';

const R_IVA_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [37, 38, 39, 41, 42, 70, 71, 72],
  sectionOrNote:
    'Sección 4.2 — Impuesto > Monto (págs. 41–42); Nota 8 (pág. 70); Nota 8.1 (pág. 71)',
  status: 'VERIFICADA' as const,
});

const AMB_07_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [37, 42, 46, 81],
  sectionOrNote:
    'Anexo 1 v4.4, págs. 37, 42 y 46: tratamiento de ImpuestoAsumidoEmisorFabrica en regalía parcial no definido (AMB-07)',
  status: 'PENDIENTE' as const,
  ambiguityId: 'AMB-07' as const,
});

/**
 * R-IVA-TARIFA-01: Política de consistencia de tarifa.
 *
 * Cuando el cliente provee `tarifa` junto con `codigoTarifaIVA`, el valor debe
 * coincidir con el porcentaje oficial de la Nota 8.1 (pág. 72).
 *
 * No existe ninguna excepción verificada en el Incremento 2 que permita una tarifa
 * distinta a la oficial para los códigos soportados. Si en el futuro se identifica
 * una excepción (ej. tarifa editable para código "07"), debe documentarse con
 * referencia normativa explícita antes de habilitarse.
 *
 * Fundamento: Anexo 1 v4.4, pág. 38 y Nota 8.1 (pág. 72).
 */
function validarConsistenciaTarifa(
  numeroLinea: number,
  impuestoIdx: number,
  codigoTarifaIVA: string,
  tarifaProvista: string,
  tarifaOficial: string,
): void {
  const provista = new FiscalDecimal(tarifaProvista);
  const oficial = new FiscalDecimal(tarifaOficial);

  if (!provista.equals(oficial)) {
    throw new DomainError(
      'NORMATIVE_RULE_PENDING_VALIDATION',
      `Línea ${numeroLinea}: La tarifa '${tarifaProvista}' no es consistente con CodigoTarifaIVA '${codigoTarifaIVA}' (tarifa oficial: '${tarifaOficial}'). Conforme a la Nota 8.1 del Anexo 1 v4.4 (pág. 72), la tarifa debe coincidir con el porcentaje oficial del código de tarifa IVA (R-IVA-TARIFA-01).`,
      [
        {
          numeroLinea,
          campo: `impuestos[${impuestoIdx}].tarifa`,
          regla: 'R-IVA-TARIFA-01',
          descripcion: `Tarifa '${tarifaProvista}' incompatible con CodigoTarifaIVA '${codigoTarifaIVA}' (oficial: '${tarifaOficial}').`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_IVA_REF,
        },
      ],
    );
  }
}

/**
 * AMB-07: Verifica que una regalía/bonificación cubra el 100% de MontoTotal.
 *
 * La detección se basa en SubTotal > 0 con descuento único "01"/"03":
 * - Si SubTotal = 0 → el descuento cubrió el 100% → regalía completa (R-IVA-05 aplica).
 * - Si SubTotal > 0 → el descuento no cubrió el 100% → regalía parcial → bloqueada.
 *
 * La verificación ocurre antes de ejecutar cualquier fórmula de IVA para garantizar
 * que ningún cálculo financiero se produzca en un escenario no verificado.
 *
 * Fundamento: Anexo 1 v4.4, págs. 37, 42 y 46; AMB-07.
 */
function verificarRegaliaParcial(
  numeroLinea: number,
  codigosDescuento: readonly DiscountCode[],
  montoTotal: DecimalMoney,
  subTotal: DecimalMoney,
): void {
  const esDescuentoUnicoRegalia =
    codigosDescuento.length === 1 && (codigosDescuento[0] === '01' || codigosDescuento[0] === '03');

  if (!esDescuentoUnicoRegalia) return;

  // SubTotal > 0 con descuento único de regalía/bonificación indica regalía parcial.
  // MontoTotal > 0 es siempre verdadero por validación previa (DecimalQuantity > 0).
  if (!subTotal.isZero()) {
    throw new DomainError(
      'NORMATIVE_RULE_PENDING_VALIDATION',
      `Línea ${numeroLinea}: Regalía/bonificación parcial bloqueada (AMB-07). El descuento '${codigosDescuento[0]}' no cubre el 100% de MontoTotal (${montoTotal.toFixedString()}); SubTotal resultante = ${subTotal.toFixedString()}. El tratamiento de ImpuestoAsumidoEmisorFabrica en este escenario no está definido en el Anexo 1 v4.4.`,
      [
        {
          numeroLinea,
          campo: 'descuentos[0].montoDescuento',
          regla: 'AMB-07',
          descripcion: `Regalía/bonificación parcial: SubTotal (${subTotal.toFixedString()}) > 0 con descuento único '${codigosDescuento[0]}'. Bloqueado hasta confirmación normativa.`,
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: AMB_07_REF,
        },
      ],
    );
  }
}

/**
 * Cálculo de IVA para REP (R-IVA-06).
 *
 * Fórmula: Monto = round₅(SubTotal × (Tarifa / 100))
 * Impuesto.Codigo es Condición 1 en REP cuando el nodo Impuesto está presente (pág. 37).
 * CodigoTarifaIVA y Tarifa son Condición 4 en el XML del REP; el contrato interno
 * TaxInputREP los requiere para ejecutar la fórmula.
 *
 * Fundamento: Anexo 1 v4.4, págs. 37 y 42.
 */
function calcularIVAParaREP(
  numeroLinea: number,
  impuestosREP: readonly TaxInputREP[],
  subTotal: DecimalMoney,
): {
  readonly taxResults: readonly TaxResult[];
  readonly reglas: readonly string[];
} {
  const taxResults: TaxResult[] = [];

  for (let i = 0; i < impuestosREP.length; i++) {
    const imp = impuestosREP[i];
    if (imp === undefined) continue;

    const tariffEntry = IVA_TARIFF_CATALOG[imp.codigoTarifaIVA];

    if (tariffEntry.status !== 'VERIFICADA') {
      throw new DomainError(
        'NORMATIVE_RULE_PENDING_VALIDATION',
        `Línea ${numeroLinea}: CodigoTarifaIVA '${imp.codigoTarifaIVA}' no está verificado en REP (${tariffEntry.status}).`,
        [
          {
            numeroLinea,
            campo: `impuestosREP[${i}].codigoTarifaIVA`,
            regla: 'AMB-03',
            descripcion: `CodigoTarifaIVA '${imp.codigoTarifaIVA}' bloqueado.`,
            estadoNormativo: tariffEntry.status,
            referenciaNormativa: tariffEntry.normativeReference,
          },
        ],
      );
    }

    // R-IVA-TARIFA-01: Validar consistencia de tarifa en REP
    validarConsistenciaTarifa(
      numeroLinea,
      i,
      imp.codigoTarifaIVA,
      imp.tarifa,
      tariffEntry.percentageRate,
    );

    // R-IVA-04: Tarifa Exenta → Monto = 0
    if (imp.codigoTarifaIVA === '10') {
      taxResults.push({
        codigo: imp.codigo,
        codigoTarifaIVA: '10',
        monto: DecimalMoney.ZERO,
        esAsumidoPorEmisor: false,
      });
      continue;
    }

    // R-IVA-06: Monto = SubTotal × (Tarifa / 100)
    const tarifa = DecimalRate.of(tariffEntry.percentageRate, 'tarifa', { allowZero: true });
    const montoIVARaw = subTotal.toRawDecimal().times(tarifa.asUnitFraction());
    const monto = DecimalMoney.fromCheckpoint(montoIVARaw, 'STAGE_5_MONTO_IVA');

    taxResults.push({
      codigo: imp.codigo,
      codigoTarifaIVA: imp.codigoTarifaIVA,
      monto,
      esAsumidoPorEmisor: false,
    });
  }

  return { taxResults, reglas: ['R-IVA-06'] };
}

/**
 * Etapa 4 del pipeline de línea: cálculo de IVA General (Codigo = "01").
 *
 * R-IVA-03 (IVA estándar, FE/FEC/TE/NC/ND):
 *   Monto₀₁ = round₅(BaseImponible × (Tarifa / 100))
 *   Fundamento: Anexo 1 v4.4, pág. 42.
 *
 * R-IVA-04 (Tarifa Exenta, CodigoTarifaIVA = "10"):
 *   Monto₀₁ = 0.00000
 *   Fundamento: Anexo 1 v4.4, págs. 37 y 42; Bitácora ítem 68.
 *
 * R-IVA-05 (Regalía/Bonificación, CodigoDescuento ∈ {"01","03"} único al 100%):
 *   Monto₀₁ = round₅(MontoTotal × (Tarifa / 100))
 *   Base INTERNA del IVA = MontoTotal (no el campo XML BaseImponible).
 *   El IVA calculado se registra en ImpuestoAsumidoEmisorFabrica (R-ASU-01).
 *   Fundamento: Anexo 1 v4.4, págs. 37 y 42; Nota 20 pág. 81.
 *
 * R-IVA-06 (REP):
 *   Monto₀₁ = round₅(SubTotal × (Tarifa / 100))
 *   Impuesto.Codigo es Condición 1 en REP cuando el nodo Impuesto está presente (pág. 37).
 *   CodigoTarifaIVA y Tarifa son Condición 4 en el XML del REP; el contrato interno
 *   TaxInputREP los requiere para ejecutar la fórmula.
 *   Fundamento: Anexo 1 v4.4, pág. 37 y 42.
 *
 * R-IVA-07 (IVA Cálculo Especial, Codigo = "07"):
 *   Monto₀₇ = round₅(BaseImponible_editada × (Tarifa / 100))
 *   Requiere BaseImponible editable (R-BAS-02 editable) provista por el cliente.
 *   Fundamento: Anexo 1 v4.4, págs. 37 y 42; Nota 8 pág. 71.
 *
 * R-IVA-08 (IVA Régimen de Bienes Usados, Codigo = "08"):
 *   Monto₀₈ = round₅(SubTotal × FactorCalculoIVA)
 *   Requiere `factorCalculoIVA` > 0 (Decimal 5,4, pág. 39).
 *   No requiere CodigoTarifaIVA ni Tarifa (pág. 38: solo obligatorio para códigos 01 y 07).
 *   No integra BaseImponible (pág. 37).
 *   Prohibido en FEE (ImpuestoNeto Condición 4) y REP (AMB-REP-08: fórmula no definida para factor en REP).
 *   Exoneración bloqueada (AMB-05 Escenario 3).
 *   Fundamento: Anexo 1 v4.4, págs. 37, 39 y 42; Nota 8 pág. 70.
 *
 * R-IVA-FEE-01 (IVA en FEE, Codigo = "01", tarifa = 0):
 *   Monto₀₁ = 0.00000
 *   Aplica cuando CodigoTarifaIVA ∈ {"01", "11"} (tarifa 0%) o CodigoTarifaIVA = "10" (Exenta).
 *   El resultado es matemáticamente trivial (0 × cualquier_base = 0) e independiente
 *   de la base de cálculo. VERIFICADA.
 *   Fundamento: Anexo 1 v4.4, págs. 37 y 42.
 *
 * AMB-FEE-01 (IVA en FEE con tarifa positiva — INFERIDA, BLOQUEADA):
 *   La pág. 42 establece la fórmula general: Monto = Tarifa × BaseImponible.
 *   La excepción explícita para REP (Monto = Tarifa × SubTotal) no se extiende a FEE.
 *   No existe disposición oficial que establezca la base de cálculo del IVA en FEE
 *   cuando la tarifa es positiva. La analogía con REP es una inferencia sin respaldo
 *   normativo directo. Bloqueado con NORMATIVE_RULE_PENDING_VALIDATION hasta
 *   confirmación oficial del Ministerio de Hacienda.
 *   Fundamento: Anexo 1 v4.4, pág. 42 (ausencia de excepción explícita para FEE).
 *
 * R-IVA-TARIFA-01 (Consistencia de tarifa):
 *   Cuando se provee `tarifa`, debe coincidir con el porcentaje oficial de CodigoTarifaIVA
 *   según la Nota 8.1 (pág. 72). No se permite tarifa arbitraria.
 *
 * AMB-07: Regalía/bonificación parcial bloqueada.
 *   Se detecta comparando SubTotal > 0 con descuento único "01"/"03".
 *   La verificación ocurre antes de ejecutar cualquier fórmula de IVA.
 */
export function calcularIVA(
  tipoDocumento: DocumentType,
  numeroLinea: number,
  impuestos: readonly TaxInput[] | null | undefined,
  impuestosREP: readonly TaxInputREP[] | null | undefined,
  baseImponible: DecimalMoney | undefined,
  subTotal: DecimalMoney,
  montoTotal: DecimalMoney,
  codigosDescuento: readonly DiscountCode[],
  ivaCobradoFabrica?: '01' | '02' | null,
): {
  readonly taxResults: readonly TaxResult[];
  readonly reglas: readonly string[];
} {
  // AMB-07: verificar antes de cualquier cálculo de IVA
  verificarRegaliaParcial(numeroLinea, codigosDescuento, montoTotal, subTotal);

  const esRegalia =
    codigosDescuento.length === 1 && (codigosDescuento[0] === '01' || codigosDescuento[0] === '03');

  // REP: usa impuestosREP con fórmula SubTotal × (Tarifa / 100) (R-IVA-06)
  if (tipoDocumento === 'REP') {
    if (!impuestosREP || impuestosREP.length === 0) {
      return { taxResults: [], reglas: [] };
    }
    return calcularIVAParaREP(numeroLinea, impuestosREP, subTotal);
  }

  if (!impuestos || impuestos.length === 0) {
    return { taxResults: [], reglas: [] };
  }

  const taxResults: TaxResult[] = [];
  const reglas = new Set<string>();

  for (let i = 0; i < impuestos.length; i++) {
    const imp = impuestos[i];
    if (imp === undefined) continue;

    // Solo se procesan códigos IVA (01, 07, 08) en esta etapa.
    // Los impuestos específicos (03, 05, 06, 12) ya fueron calculados en la Etapa 3a.
    // Los códigos bloqueados (02, 04, 99) son rechazados por NormativeGuard antes de llegar aquí.
    if (imp.codigo !== '01' && imp.codigo !== '07' && imp.codigo !== '08') {
      // Impuesto específico ya procesado en Etapa 3a — omitir silenciosamente
      continue;
    }

    // R-IVA-08: IVA Régimen de Bienes Usados (Codigo = "08")
    // Fórmula: Monto = round₅(SubTotal × FactorCalculoIVA)
    // Fundamento: pág. 37 — "Al utilizar el código 08, se debe utilizar para el cálculo de
    // factor del IVA por el subtotal."
    // Pág. 42 — "En caso de utilizar el factor establecido para el régimen de bienes usados,
    // este campo se obtiene de la multiplicación del factor por el subtotal."
    // FactorCalculoIVA: Decimal(5,4), obligatorio, > 0 (pág. 39).
    // No requiere CodigoTarifaIVA ni Tarifa (pág. 38: solo obligatorio para códigos 01 y 07).
    if (imp.codigo === '08') {
      if (!imp.factorCalculoIVA) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: 'factorCalculoIVA' es obligatorio cuando Codigo = "08" (R-IVA-08, pág. 39 del Anexo 1 v4.4).`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].factorCalculoIVA`,
              regla: 'R-IVA-08',
              descripcion: 'FactorCalculoIVA es obligatorio para Codigo = "08" (Bienes Usados).',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: R_IVA_REF,
            },
          ],
        );
      }
      const factor = DecimalFactorIVA.of(imp.factorCalculoIVA, 'factorCalculoIVA');
      const montoRaw = subTotal.toRawDecimal().times(factor.toRawDecimal());
      const monto = DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_5_MONTO_IVA');
      taxResults.push({
        codigo: '08',
        codigoTarifaIVA: null,
        monto,
        esAsumidoPorEmisor: false,
      });
      reglas.add('R-IVA-08');
      continue;
    }

    // A partir de aquí solo códigos 01 y 07 (requieren CodigoTarifaIVA)
    if (!imp.codigoTarifaIVA) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: 'codigoTarifaIVA' es obligatorio cuando Codigo = "01" (R-IVA-01).`,
        [
          {
            numeroLinea,
            campo: `impuestos[${i}].codigoTarifaIVA`,
            regla: 'R-IVA-01',
            descripcion: 'CodigoTarifaIVA es obligatorio para Codigo = "01".',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_IVA_REF,
          },
        ],
      );
    }

    const tariffEntry = IVA_TARIFF_CATALOG[imp.codigoTarifaIVA];

    if (tariffEntry.status !== 'VERIFICADA') {
      throw new DomainError(
        'NORMATIVE_RULE_PENDING_VALIDATION',
        `Línea ${numeroLinea}: CodigoTarifaIVA '${imp.codigoTarifaIVA}' no está verificado (${tariffEntry.status}).`,
        [
          {
            numeroLinea,
            campo: `impuestos[${i}].codigoTarifaIVA`,
            regla: 'AMB-03',
            descripcion: `CodigoTarifaIVA '${imp.codigoTarifaIVA}' bloqueado.`,
            estadoNormativo: tariffEntry.status,
            referenciaNormativa: tariffEntry.normativeReference,
          },
        ],
      );
    }

    if (!tariffEntry.allowedDocumentTypes.includes(tipoDocumento)) {
      throw new DomainError(
        'TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT',
        `Línea ${numeroLinea}: CodigoTarifaIVA '${imp.codigoTarifaIVA}' no está permitido en '${tipoDocumento}'.`,
        [
          {
            numeroLinea,
            campo: `impuestos[${i}].codigoTarifaIVA`,
            regla: 'R-IVA-01',
            descripcion: `Tarifa '${imp.codigoTarifaIVA}' inválida para '${tipoDocumento}'.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: tariffEntry.normativeReference,
          },
        ],
      );
    }

    // R-IVA-TARIFA-01: Validar consistencia de tarifa cuando se provee explícitamente
    if (imp.tarifa != null) {
      validarConsistenciaTarifa(
        numeroLinea,
        i,
        imp.codigoTarifaIVA,
        imp.tarifa,
        tariffEntry.percentageRate,
      );
    }

    // R-IVA-04: Tarifa Exenta (CodigoTarifaIVA = "10") → Monto = 0
    if (imp.codigoTarifaIVA === '10') {
      taxResults.push({
        codigo: imp.codigo,
        codigoTarifaIVA: '10',
        monto: DecimalMoney.ZERO,
        esAsumidoPorEmisor: false,
      });
      reglas.add('R-IVA-04');
      continue;
    }

    // Usar siempre la tarifa oficial del catálogo (R-IVA-TARIFA-01 ya validó consistencia)
    const tarifa = DecimalRate.of(tariffEntry.percentageRate, 'tarifa', { allowZero: true });

    // R-IVA-07: IVA Cálculo Especial (Codigo = "07")
    // Fórmula: Monto = round₅(BaseImponible_editada × (Tarifa / 100))
    // Fundamento: pág. 42 — "En caso de requerir editarse el campo 'Base Imponible', este campo
    // se obtiene de la multiplicación 'Base Imponible' por la tarifa, utilizando el código de
    // impuesto 07 de la nota 8."
    // BaseImponible editable ya fue validada y materializada en Etapa 3b (R-BAS-02 editable).
    if (imp.codigo === '07') {
      if (baseImponible === undefined) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: BaseImponible editable es requerida para calcular IVA con Codigo='07' (R-IVA-07, pág. 42 del Anexo 1 v4.4).`,
          [
            {
              numeroLinea,
              campo: 'baseImponibleEspecial',
              regla: 'R-IVA-07',
              descripcion: 'BaseImponible no disponible para calcular IVA código 07.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: R_IVA_REF,
            },
          ],
        );
      }
      const montoIVARaw = baseImponible.toRawDecimal().times(tarifa.asUnitFraction());
      const montoIVA = DecimalMoney.fromCheckpoint(montoIVARaw, 'STAGE_5_MONTO_IVA');
      taxResults.push({
        codigo: '07',
        codigoTarifaIVA: imp.codigoTarifaIVA,
        monto: montoIVA,
        esAsumidoPorEmisor: false,
      });
      reglas.add('R-IVA-07');
      continue;
    }

    // R-IVA-05: Regalía/bonificación al 100% → base interna = MontoTotal
    if (esRegalia) {
      const montoIVARaw = montoTotal.toRawDecimal().times(tarifa.asUnitFraction());
      const montoIVA = DecimalMoney.fromCheckpoint(montoIVARaw, 'STAGE_5_MONTO_IVA');
      taxResults.push({
        codigo: '01',
        codigoTarifaIVA: imp.codigoTarifaIVA,
        monto: montoIVA,
        esAsumidoPorEmisor: true,
      });
      reglas.add('R-IVA-05');
      continue;
    }

    // AMB-FEE-01: FEE con tarifa positiva — INFERIDA, bloqueada.
    // La pág. 42 no establece excepción explícita para FEE (solo para REP).
    // CodigoTarifaIVA "10" ya fue manejado por R-IVA-04 arriba.
    // CodigoTarifaIVA "01" y "11" tienen tarifa 0.00 → Monto = 0 (trivial, VERIFICADA).
    // Cualquier tarifa positiva en FEE carece de base de cálculo normativa explícita.
    if (tipoDocumento === 'FEE') {
      const tarifaDecimal = new FiscalDecimal(tariffEntry.percentageRate);
      if (!tarifaDecimal.isZero()) {
        throw new DomainError(
          'NORMATIVE_RULE_PENDING_VALIDATION',
          `Línea ${numeroLinea}: IVA con tarifa positiva en FEE no tiene base de cálculo normativa explícita (AMB-FEE-01). La pág. 42 del Anexo 1 v4.4 establece la fórmula general Monto = Tarifa × BaseImponible; la excepción explícita para REP (Monto = Tarifa × SubTotal) no se extiende a FEE. Bloqueado hasta confirmación oficial del Ministerio de Hacienda.`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].codigoTarifaIVA`,
              regla: 'AMB-FEE-01',
              descripcion: `CodigoTarifaIVA '${imp.codigoTarifaIVA}' (tarifa ${tariffEntry.percentageRate}%) en FEE: base de cálculo no definida explícitamente en el Anexo 1 v4.4.`,
              estadoNormativo: 'INFERIDA',
              referenciaNormativa: {
                document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
                pages: [37, 42],
                sectionOrNote:
                  'Pág. 42: fórmula general Monto = Tarifa × BaseImponible; excepción REP explícita; sin excepción explícita para FEE',
                status: 'INFERIDA',
                ambiguityId: 'AMB-FEE-01',
              },
            },
          ],
        );
      }
      // Tarifa 0% (codigoTarifaIVA "01" o "11"): Monto = 0 (trivialmente verificado)
      taxResults.push({
        codigo: '01',
        codigoTarifaIVA: imp.codigoTarifaIVA,
        monto: DecimalMoney.ZERO,
        esAsumidoPorEmisor: false,
      });
      reglas.add('R-IVA-FEE-01');
      continue;
    }

    if (baseImponible === undefined) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: BaseImponible es requerida para calcular IVA en '${tipoDocumento}' (R-IVA-03).`,
        [
          {
            numeroLinea,
            campo: 'baseImponible',
            regla: 'R-IVA-03',
            descripcion: 'BaseImponible no disponible para calcular IVA.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_IVA_REF,
          },
        ],
      );
    }

    const montoIVARaw = baseImponible.toRawDecimal().times(tarifa.asUnitFraction());
    const montoIVA = DecimalMoney.fromCheckpoint(montoIVARaw, 'STAGE_5_MONTO_IVA');
    // R-ASU-01: cuando IVACobradoFabrica='01', el IVA calculado va a ImpuestoAsumidoEmisorFabrica
    // y no a ImpuestoNeto (Anexo 1 v4.4, pág. 46 y Nota 21 pág. 82).
    taxResults.push({
      codigo: '01',
      codigoTarifaIVA: imp.codigoTarifaIVA,
      monto: montoIVA,
      esAsumidoPorEmisor: ivaCobradoFabrica === '01',
    });
    reglas.add('R-IVA-03');
  }

  return { taxResults, reglas: [...reglas] };
}
