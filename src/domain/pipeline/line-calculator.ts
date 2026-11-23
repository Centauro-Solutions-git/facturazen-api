import type { DiscountCode } from '../catalogs/discount-and-factory-codes.js';
import type { LineCalculationInput, LineCalculationResult } from './line-calculation.types.js';
import { calcularMontoTotal } from './stages/stage1-monto-total.js';
import { calcularDescuentosYSubTotal } from './stages/stage2-descuentos.js';
import { calcularBaseImponible } from './stages/stage3-base-imponible.js';
import { calcularImpuestosEspecificos } from './stages/stage3-impuestos-especificos.js';
import { calcularIVA } from './stages/stage4-iva.js';
import { calcularExoneraciones } from './stages/stage6-exoneracion.js';
import { calcularTotalesLinea } from './stages/stage5-totales.js';

/**
 * Función interna de cálculo de una línea de detalle.
 *
 * NO debe invocarse directamente desde fuera del módulo de pipeline.
 * El punto de entrada público es `LineCalculationService.calcularLineas` en la capa
 * de aplicación, que garantiza la ejecución previa de Zod, `validateDocumentConditions`
 * y `NormativeGuard.assertAllRulesVerified` antes de llegar aquí.
 *
 * Garantías:
 *   - Sin mutación de la entrada.
 *   - Sin estado mutable compartido entre llamadas.
 *   - Determinista: misma entrada → mismo resultado.
 *   - Toda aritmética usa FiscalDecimal (decimal.js, 40 dígitos de precisión).
 *   - Redondeo ROUND_HALF_UP a 5 decimales únicamente en los checkpoints oficiales.
 *
 * @throws DomainError si alguna etapa detecta una violación normativa o de dominio.
 */
export function calcularLinea(input: LineCalculationInput): LineCalculationResult {
  const { tipoDocumento, numeroLinea } = input;

  // Etapa 1: MontoTotal
  const { montoTotal, regla: reglaMontoTotal } = calcularMontoTotal(input);

  // Etapa 2: Descuentos en cascada + SubTotal
  const {
    descuentosCalculados,
    subTotal,
    reglas: reglasDes,
  } = calcularDescuentosYSubTotal(tipoDocumento, numeroLinea, montoTotal, input.descuentos);

  // Códigos de descuento para las etapas siguientes
  const codigosDescuento: readonly DiscountCode[] = descuentosCalculados.map(
    (d) => d.codigoDescuento,
  );

  // Etapa 3a: Impuestos específicos (03, 05, 06, 12)
  const {
    especificosResults,
    sumaParaBaseImponible,
    reglas: reglasEsp,
  } = calcularImpuestosEspecificos(
    tipoDocumento,
    numeroLinea,
    input.cantidad,
    input.impuestos,
    subTotal,
  );

  // Etapa 3b: BaseImponible (R-BAS-01 / R-BAS-02 / R-BAS-02-editable / R-BAS-03)
  // Detectar si la línea tiene un impuesto con codigo='07' para activar BaseImponible editable
  const tieneImpuesto07 = input.impuestos?.some((imp) => imp.codigo === '07') ?? false;

  const { baseImponible, regla: reglaBase } = calcularBaseImponible(
    tipoDocumento,
    subTotal,
    codigosDescuento,
    sumaParaBaseImponible,
    input.baseImponibleEspecial,
    input.ivaCobradoFabrica,
    tieneImpuesto07,
    numeroLinea,
  );

  // Etapa 4: IVA (código 01)
  const { taxResults: ivaResults, reglas: reglasIVA } = calcularIVA(
    tipoDocumento,
    numeroLinea,
    input.impuestos,
    input.impuestosREP,
    baseImponible,
    subTotal,
    montoTotal,
    codigosDescuento,
    input.ivaCobradoFabrica,
  );

  // Etapa 6: Exoneraciones (R-EXO-01) — IVA General (01) e IVA Especial (07)
  // FZ-AUD-01: stage6 correlaciona taxResults[i] con impuestosInput[i] por índice.
  // taxResultsPreExo reordena (específicos primero, luego IVA), pero impuestosInput
  // mantiene el orden original del cliente. Para que los índices coincidan, se pasan
  // únicamente los inputs IVA (01/07/08) y los taxResults IVA en el mismo orden.
  // Los específicos (03/05/06/12) nunca tienen exoneración (NormativeGuard AMB-05
  // Escenario 5 los bloquea), por lo que excluirlos de ambos arrays es correcto.
  // stage6 agrega los específicos sin modificar al resultado final.
  const impuestosIVAInput = input.impuestos?.filter(
    (imp) => imp.codigo === '01' || imp.codigo === '07' || imp.codigo === '08',
  );
  const { taxResultsConExoneracion: ivaResultsConExo, reglas: reglasExo } = calcularExoneraciones(
    tipoDocumento,
    numeroLinea,
    impuestosIVAInput,
    ivaResults,
    baseImponible,
    input.ivaCobradoFabrica,
  );
  // Recombinar: específicos (sin exoneración) + IVA (con exoneración aplicada)
  const taxResultsConExoneracion = [...especificosResults, ...ivaResultsConExo];

  // Etapa 5 (ahora Etapa 7): Totales finales
  const {
    impuestoAsumidoEmisorFabrica,
    impuestoNeto,
    montoTotalLinea,
    reglas: reglasTot,
  } = calcularTotalesLinea(tipoDocumento, subTotal, taxResultsConExoneracion);

  const reglasAplicadas: string[] = [
    reglaMontoTotal,
    ...reglasDes,
    ...reglasEsp,
    reglaBase,
    ...reglasIVA,
    ...reglasExo,
    ...reglasTot,
  ];

  return Object.freeze({
    numeroLinea,
    tipoDocumento,
    montoTotal,
    descuentos: Object.freeze([...descuentosCalculados]),
    subTotal,
    baseImponible,
    impuestos: Object.freeze([...taxResultsConExoneracion]),
    impuestoAsumidoEmisorFabrica,
    impuestoNeto,
    montoTotalLinea,
    reglasAplicadas: Object.freeze(reglasAplicadas),
  });
}
