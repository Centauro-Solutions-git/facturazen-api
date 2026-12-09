/**
 * Serializador de respuestas HTTP.
 *
 * Convierte los tipos internos del dominio (DecimalMoney, LineCalculationResult,
 * DocumentSummaryResult) al contrato HTTP externo.
 *
 * Reglas de serialización (ADR-001, Decisión 2 y 5):
 * - Todos los montos se serializan como strings decimales a 5 decimales ("1234.56000").
 * - Los campos con Condición 4 (undefined en el dominio) se omiten del JSON (nunca null).
 * - Los campos obligatorios con valor cero se incluyen como "0.00000".
 *
 * Sin dependencias de AWS ni de frameworks HTTP.
 */
import type { DocumentSummaryResult } from '../../domain/document-summary/document-summary.types.js';
import type { LineCalculationResult } from '../../domain/pipeline/line-calculation.types.js';
import type {
  CalcularDocumentoResponse,
  CalcularLineasResponse,
  CategoriasResponse,
  ImpuestoDesgloseResponse,
  ImpuestoResponse,
  LineaResponse,
  ResumenResponse,
} from './http.types.js';
import { NORMATIVA_VERSION } from './http.types.js';

export function serializarLineas(
  tipoDocumento: string,
  resultados: readonly LineCalculationResult[],
): CalcularLineasResponse {
  return {
    tipoDocumento,
    versionNormativa: NORMATIVA_VERSION,
    lineas: resultados.map(serializarLinea),
  };
}

export function serializarDocumento(
  tipoDocumento: string,
  lineas: readonly LineCalculationResult[],
  resumen: DocumentSummaryResult,
): CalcularDocumentoResponse {
  return {
    tipoDocumento,
    versionNormativa: NORMATIVA_VERSION,
    lineas: lineas.map(serializarLinea),
    resumen: serializarResumen(resumen),
  };
}

function serializarLinea(r: LineCalculationResult): LineaResponse {
  const linea: LineaResponse = {
    numeroLinea: r.numeroLinea,
    montoTotal: r.montoTotal.toFixedString(),
    descuentos: r.descuentos.map((d) => ({
      codigoDescuento: d.codigoDescuento,
      montoDescuento: d.montoDescuento.toFixedString(),
    })),
    subTotal: r.subTotal.toFixedString(),
    ...(r.baseImponible !== undefined && { baseImponible: r.baseImponible.toFixedString() }),
    impuestos: r.impuestos.map(serializarImpuesto),
    ...(r.impuestoAsumidoEmisorFabrica !== undefined && {
      impuestoAsumidoEmisorFabrica: r.impuestoAsumidoEmisorFabrica.toFixedString(),
    }),
    ...(r.impuestoNeto !== undefined && { impuestoNeto: r.impuestoNeto.toFixedString() }),
    montoTotalLinea: r.montoTotalLinea.toFixedString(),
    reglasAplicadas: r.reglasAplicadas,
  };
  return linea;
}

function serializarImpuesto(imp: LineCalculationResult['impuestos'][number]): ImpuestoResponse {
  return {
    codigo: imp.codigo,
    codigoTarifaIVA: imp.codigoTarifaIVA,
    monto: imp.monto.toFixedString(),
    ...(imp.montoExoneracion !== undefined && {
      montoExoneracion: imp.montoExoneracion.toFixedString(),
    }),
    esAsumidoPorEmisor: imp.esAsumidoPorEmisor,
  };
}

function serializarResumen(r: DocumentSummaryResult): ResumenResponse {
  const desgloseImpuesto: readonly ImpuestoDesgloseResponse[] = r.totalDesgloseImpuesto.map(
    (d) => ({
      codigo: d.codigo,
      codigoTarifaIVA: d.codigoTarifaIVA,
      totalMontoImpuesto: d.totalMontoImpuesto.toFixedString(),
    }),
  );

  const resumen: ResumenResponse = {
    totalVenta: r.totalVenta.toFixedString(),
    ...(r.totalDescuentos !== undefined && { totalDescuentos: r.totalDescuentos.toFixedString() }),
    totalVentaNeta: r.totalVentaNeta.toFixedString(),
    totalDesgloseImpuesto: desgloseImpuesto,
    ...(r.totalImpuesto !== undefined && { totalImpuesto: r.totalImpuesto.toFixedString() }),
    ...(r.totalImpAsumEmisorFabrica !== undefined && {
      totalImpAsumEmisorFabrica: r.totalImpAsumEmisorFabrica.toFixedString(),
    }),
    ...(r.totalOtrosCargos !== undefined && {
      totalOtrosCargos: r.totalOtrosCargos.toFixedString(),
    }),
    totalComprobante: r.totalComprobante.toFixedString(),
    ...(r.categorias !== undefined && { categorias: serializarCategorias(r.categorias) }),
    reglasAplicadas: r.reglasAplicadas,
  };
  return resumen;
}

function serializarCategorias(
  c: NonNullable<DocumentSummaryResult['categorias']>,
): CategoriasResponse {
  return {
    ...(c.totalServGravados !== undefined && {
      totalServGravados: c.totalServGravados.toFixedString(),
    }),
    ...(c.totalMercanciasGravadas !== undefined && {
      totalMercanciasGravadas: c.totalMercanciasGravadas.toFixedString(),
    }),
    ...(c.totalServExentos !== undefined && {
      totalServExentos: c.totalServExentos.toFixedString(),
    }),
    ...(c.totalMercanciasExentas !== undefined && {
      totalMercanciasExentas: c.totalMercanciasExentas.toFixedString(),
    }),
    ...(c.totalServNoSujeto !== undefined && {
      totalServNoSujeto: c.totalServNoSujeto.toFixedString(),
    }),
    ...(c.totalMercNoSujeta !== undefined && {
      totalMercNoSujeta: c.totalMercNoSujeta.toFixedString(),
    }),
    ...(c.totalGravado !== undefined && { totalGravado: c.totalGravado.toFixedString() }),
    ...(c.totalExento !== undefined && { totalExento: c.totalExento.toFixedString() }),
    ...(c.totalServExonerado !== undefined && {
      totalServExonerado: c.totalServExonerado.toFixedString(),
    }),
    ...(c.totalMercExonerada !== undefined && {
      totalMercExonerada: c.totalMercExonerada.toFixedString(),
    }),
    ...(c.totalExonerado !== undefined && { totalExonerado: c.totalExonerado.toFixedString() }),
    ...(c.totalNoSujeto !== undefined && { totalNoSujeto: c.totalNoSujeto.toFixedString() }),
  };
}
