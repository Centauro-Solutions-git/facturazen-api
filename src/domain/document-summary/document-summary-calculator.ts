import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';
import { DomainError } from '../errors/domain.error.js';
import type { LineCalculationResult } from '../pipeline/line-calculation.types.js';
import { DecimalMoney } from '../value-objects/decimal-values.js';
import {
  FiscalDecimal,
  type FiscalDecimalInstance,
  OFFICIAL_DECIMAL_SCALES,
  RoundingPolicy,
} from '../value-objects/rounding-policy.js';
import {
  calcularTotalesCategorias,
  calcularTotalVentaDesdeCategorias,
} from './document-summary-categories.js';
import type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  ImpuestoDesglose,
  TotalesCategorias,
} from './document-summary.types.js';

/**
 * Tipos de comprobante donde `TotalDescuentos` es Condición 4 (Inexistente).
 * Fundamento: Anexo 1 v4.4, pág. 53 — columna REP = 4.
 */
const TOTAL_DESCUENTOS_INEXISTENTE: ReadonlySet<DocumentType> = new Set(['REP']);

/**
 * Tipos de comprobante donde `TotalImpuesto` es Condición 4 (Inexistente).
 * Fundamento: Anexo 1 v4.4, pág. 54 — columna REP = 4.
 */
const TOTAL_IMPUESTO_INEXISTENTE: ReadonlySet<DocumentType> = new Set(['REP']);

/**
 * Tipos de comprobante donde `TotalImpAsumEmisorFabrica` es Condición 4 (Inexistente).
 * Fundamento: Anexo 1 v4.4, pág. 54 — columnas FEE = 4, FEC = 4, REP = 4.
 */
const TOTAL_IMASUM_INEXISTENTE: ReadonlySet<DocumentType> = new Set(['FEE', 'FEC', 'REP']);

/**
 * Materializa un acumulador FiscalDecimal como DecimalMoney con ROUND_HALF_UP a 5 decimales.
 * Usado en todos los totales documentales de Fase 2.
 */
function materializarTotal(acum: FiscalDecimalInstance): DecimalMoney {
  const rounded = RoundingPolicy.formatToScale(acum, OFFICIAL_DECIMAL_SCALES.MONETARY);
  return DecimalMoney.of(rounded, 'totalDocumental');
}

/**
 * Clave de agrupación para `TotalDesgloseImpuesto`.
 */
function desgloseKey(codigo: TaxCode, codigoTarifaIVA: IvaTariffCode | null): string {
  return `${codigo}:${codigoTarifaIVA ?? 'null'}`;
}

/**
 * Valida que la entrada del cálculo documental sea coherente.
 * @throws DomainError si la entrada es inválida.
 */
function validarEntrada(input: DocumentSummaryInput): void {
  if (input.lineasCalculadas.length === 0) {
    throw new DomainError(
      'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
      'El cálculo documental requiere al menos una línea calculada. El array `lineasCalculadas` está vacío.',
      [
        {
          campo: 'lineasCalculadas',
          regla: 'R-RES-LINEAS-REQUERIDAS',
          descripcion: 'Se requiere al menos una línea calculada para producir el ResumenFactura.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [49],
            sectionOrNote: 'Sección 4.3 — ResumenFactura: requiere al menos una línea de detalle.',
            status: 'VERIFICADA',
          },
        },
      ],
    );
  }

  for (const linea of input.lineasCalculadas) {
    if (linea.tipoDocumento !== input.tipoDocumento) {
      throw new DomainError(
        'INVALID_DOCUMENT_TYPE',
        `La línea ${linea.numeroLinea} tiene tipoDocumento '${linea.tipoDocumento}' pero el comprobante es '${input.tipoDocumento}'. Todas las líneas deben pertenecer al mismo tipo de comprobante.`,
        [
          {
            numeroLinea: linea.numeroLinea,
            campo: 'tipoDocumento',
            regla: 'R-RES-TIPO-DOCUMENTO-CONSISTENTE',
            descripcion: `tipoDocumento inconsistente: línea tiene '${linea.tipoDocumento}', comprobante es '${input.tipoDocumento}'.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [49],
              sectionOrNote:
                'Sección 4.3 — ResumenFactura: todas las líneas deben ser del mismo comprobante.',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }
  }
}

/**
 * R-RES-05: TotalVenta.
 *
 * - Con CAByS (5B): TotalGravado + TotalExento + TotalNoSujeto (fórmula oficial, VERIFICADA).
 *   Cuando 5C esté implementado se sumará TotalExonerado.
 * - Sin CAByS (5A): Σ MontoTotal para FE/FEE/FEC/TE/NC/ND (INFERIDA, aprobada).
 * - REP: Σ MontoTotalLinea (excepción explícita, pág. 52–53, VERIFICADA).
 */
function calcularTotalVenta(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
  categorias: TotalesCategorias | undefined,
): DecimalMoney {
  // REP: excepción explícita del Anexo 1 pág. 52–53.
  if (tipoDocumento === 'REP') {
    let acum: FiscalDecimalInstance = new FiscalDecimal(0);
    for (const linea of lineas) {
      acum = acum.plus(linea.montoTotalLinea.toRawDecimal());
    }
    return materializarTotal(acum);
  }

  // Con CAByS (5B): fórmula oficial por categorías.
  if (categorias !== undefined) {
    return calcularTotalVentaDesdeCategorias(categorias);
  }

  // Sin CAByS (5A): Σ MontoTotal (INFERIDA, aprobada).
  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const linea of lineas) {
    acum = acum.plus(linea.montoTotal.toRawDecimal());
  }
  return materializarTotal(acum);
}

/**
 * R-RES-06: TotalDescuentos = Σ MontoDescuento de todas las líneas.
 * Fundamento: Anexo 1 v4.4, pág. 53.
 * Condición 4 en REP → devuelve undefined.
 */
function calcularTotalDescuentos(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
): DecimalMoney | undefined {
  if (TOTAL_DESCUENTOS_INEXISTENTE.has(tipoDocumento)) return undefined;

  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  let hayDescuentos = false;
  for (const linea of lineas) {
    for (const descuento of linea.descuentos) {
      acum = acum.plus(descuento.montoDescuento.toRawDecimal());
      hayDescuentos = true;
    }
  }
  // TotalDescuentos es Condición 2 (condicional): solo se emite cuando hay descuentos.
  if (!hayDescuentos) return undefined;
  return materializarTotal(acum);
}

/**
 * R-RES-07: TotalVentaNeta = TotalVenta − TotalDescuentos.
 * En REP: TotalVentaNeta = TotalVenta (no hay descuentos, Condición 4).
 *
 * Fundamento: Anexo 1 v4.4, pág. 53.
 * En 5A: TotalVenta = Σ MontoTotal, TotalDescuentos = Σ MontoDescuento.
 * Por lo tanto: TotalVentaNeta = Σ MontoTotal − Σ MontoDescuento = Σ SubTotal.
 * Se calcula directamente como Σ SubTotal para evitar redondeo intermedio.
 */
function calcularTotalVentaNeta(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
  totalVenta: DecimalMoney,
): DecimalMoney {
  // REP: TotalVentaNeta = TotalVenta (sin descuentos, Condición 4).
  if (tipoDocumento === 'REP') return totalVenta;

  // FE/FEE/FEC/TE/NC/ND: Σ SubTotal = TotalVenta − TotalDescuentos.
  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const linea of lineas) {
    acum = acum.plus(linea.subTotal.toRawDecimal());
  }
  return materializarTotal(acum);
}

/**
 * R-RES-08 (TotalDesgloseImpuesto): Desglose de impuestos por código y tarifa.
 *
 * Fundamento: Anexo 1 v4.4, págs. 53–54.
 * - Se agrupa por (Codigo, CodigoTarifaIVA).
 * - Cuando el impuesto es asumido por el emisor, el monto en el desglose es 0
 *   (pág. 54: "se indicará la tarifa y el monto igual a 0").
 * - Para impuestos con exoneración: monto efectivo = monto − montoExoneracion.
 * - Para impuestos sin exoneración ni asumidos: monto efectivo = monto.
 */
function calcularTotalDesgloseImpuesto(
  lineas: readonly LineCalculationResult[],
): readonly ImpuestoDesglose[] {
  const acumuladores = new Map<string, FiscalDecimalInstance>();
  const metadatos = new Map<string, { codigo: TaxCode; codigoTarifaIVA: IvaTariffCode | null }>();
  const orden: string[] = [];

  for (const linea of lineas) {
    for (const imp of linea.impuestos) {
      const key = desgloseKey(imp.codigo, imp.codigoTarifaIVA);

      if (!acumuladores.has(key)) {
        acumuladores.set(key, new FiscalDecimal(0));
        metadatos.set(key, { codigo: imp.codigo, codigoTarifaIVA: imp.codigoTarifaIVA });
        orden.push(key);
      }

      // Impuesto asumido por el emisor: monto en el desglose = 0 (pág. 54).
      if (imp.esAsumidoPorEmisor) continue;

      const montoEfectivo = imp.montoExoneracion
        ? imp.monto.toRawDecimal().minus(imp.montoExoneracion.toRawDecimal())
        : imp.monto.toRawDecimal();

      const prevAcum = acumuladores.get(key);
      if (prevAcum === undefined) continue;
      acumuladores.set(key, prevAcum.plus(montoEfectivo));
    }
  }

  return orden.map((key) => {
    const meta = metadatos.get(key);
    const acum = acumuladores.get(key);
    if (meta === undefined || acum === undefined) {
      // Invariante: orden solo contiene claves insertadas en ambos mapas.
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        'Error interno: clave de desglose sin metadatos o acumulador.',
        [],
      );
    }
    return {
      codigo: meta.codigo,
      codigoTarifaIVA: meta.codigoTarifaIVA,
      totalMontoImpuesto: materializarTotal(acum),
    };
  });
}

/**
 * R-RES-09: TotalImpuesto = Σ ImpuestoNeto de todas las líneas donde ImpuestoNeto existe.
 * Fundamento: Anexo 1 v4.4, pág. 54.
 * Condición 4 en REP → devuelve undefined.
 */
function calcularTotalImpuesto(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
): DecimalMoney | undefined {
  if (TOTAL_IMPUESTO_INEXISTENTE.has(tipoDocumento)) return undefined;

  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const linea of lineas) {
    if (linea.impuestoNeto !== undefined) {
      acum = acum.plus(linea.impuestoNeto.toRawDecimal());
    }
  }
  return materializarTotal(acum);
}

/**
 * R-RES-10: TotalImpAsumEmisorFabrica = Σ ImpuestoAsumidoEmisorFabrica.
 * Fundamento: Anexo 1 v4.4, pág. 54.
 * Condición 4 en FEE, FEC y REP → devuelve undefined.
 */
function calcularTotalImpAsumEmisorFabrica(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
): DecimalMoney | undefined {
  if (TOTAL_IMASUM_INEXISTENTE.has(tipoDocumento)) return undefined;

  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const linea of lineas) {
    if (linea.impuestoAsumidoEmisorFabrica !== undefined) {
      acum = acum.plus(linea.impuestoAsumidoEmisorFabrica.toRawDecimal());
    }
  }
  return materializarTotal(acum);
}

/**
 * R-RES-11: TotalComprobante = TotalVentaNeta + TotalImpuesto.
 * En REP: TotalComprobante = TotalVenta (pág. 56).
 * Sin OtrosCargos ni IVADevuelto en 5A.
 * Fundamento: Anexo 1 v4.4, pág. 56.
 */
function calcularTotalComprobante(
  tipoDocumento: DocumentType,
  totalVenta: DecimalMoney,
  totalVentaNeta: DecimalMoney,
  totalImpuesto: DecimalMoney | undefined,
): DecimalMoney {
  if (tipoDocumento === 'REP') return totalVenta;
  const impuesto = totalImpuesto ? totalImpuesto.toRawDecimal() : new FiscalDecimal(0);
  return materializarTotal(totalVentaNeta.toRawDecimal().plus(impuesto));
}

/**
 * Calcula los totales documentales básicos del `ResumenFactura` (Fase 2 — Incremento 5A).
 *
 * Función pura de dominio. Sin dependencias de AWS, HTTP ni frameworks.
 *
 * @throws DomainError si la entrada es inválida.
 */
export function calcularResumenDocumental(input: DocumentSummaryInput): DocumentSummaryResult {
  validarEntrada(input);

  const { tipoDocumento, lineasCalculadas, lineasConCABYS } = input;

  // Incremento 5B: calcular categorías cuando se proveen CAByS y el tipo no es REP.
  const categorias =
    lineasConCABYS !== undefined && tipoDocumento !== 'REP'
      ? calcularTotalesCategorias(lineasCalculadas, lineasConCABYS, tipoDocumento)
      : undefined;

  const totalVenta = calcularTotalVenta(lineasCalculadas, tipoDocumento, categorias);
  const totalDescuentos = calcularTotalDescuentos(lineasCalculadas, tipoDocumento);
  const totalVentaNeta = calcularTotalVentaNeta(lineasCalculadas, tipoDocumento, totalVenta);
  const totalDesgloseImpuesto = calcularTotalDesgloseImpuesto(lineasCalculadas);
  const totalImpuesto = calcularTotalImpuesto(lineasCalculadas, tipoDocumento);
  const totalImpAsumEmisorFabrica = calcularTotalImpAsumEmisorFabrica(
    lineasCalculadas,
    tipoDocumento,
  );
  const totalComprobante = calcularTotalComprobante(
    tipoDocumento,
    totalVenta,
    totalVentaNeta,
    totalImpuesto,
  );

  const reglasAplicadas = [
    categorias !== undefined ? 'R-RES-05-5B' : 'R-RES-05-PARCIAL-5A',
    'R-RES-06',
    'R-RES-07',
    'R-RES-08',
    'R-RES-09',
    'R-RES-10',
    'R-RES-11',
  ];

  return Object.freeze({
    tipoDocumento,
    totalVenta,
    totalDescuentos,
    totalVentaNeta,
    totalDesgloseImpuesto: Object.freeze(totalDesgloseImpuesto),
    totalImpuesto,
    totalImpAsumEmisorFabrica,
    totalComprobante,
    reglasAplicadas: Object.freeze(reglasAplicadas),
    categorias: categorias !== undefined ? Object.freeze(categorias) : undefined,
  });
}

export type {
  DocumentSummaryInput,
  DocumentSummaryResult,
  ImpuestoDesglose,
  LineaConCABYS,
  TotalesCategorias,
} from './document-summary.types.js';
