import type { DocumentType } from '../catalogs/document-types.js';
import type { IvaTariffCode } from '../catalogs/iva-tariffs.js';
import type { TaxCode } from '../catalogs/tax-codes.js';
import { DomainError, NormativePendingValidationError } from '../errors/domain.error.js';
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
  OtroCargo,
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
 * Tipos de comprobante donde OtrosCargos es Condición 4 (Inexistente).
 * Fundamento: Anexo 1 v4.4, pág. 47 — columna REP = 4.
 */
const OTROS_CARGOS_INEXISTENTE: ReadonlySet<DocumentType> = new Set(['REP']);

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

  // OtrosCargos es Condición 4 en REP (pág. 47).
  if (
    input.tipoDocumento === 'REP' &&
    input.otrosCargos !== undefined &&
    input.otrosCargos.length > 0
  ) {
    throw new DomainError(
      'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
      'OtrosCargos es Condición 4 (Inexistente) en REP. No se pueden incluir cargos adicionales en un Recibo Electrónico de Pago.',
      [
        {
          campo: 'otrosCargos',
          regla: 'R-RES-OC-REP',
          descripcion: 'OtrosCargos tiene Condición 4 en REP según Anexo 1 v4.4, pág. 47.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [47],
            sectionOrNote: 'OtrosCargos {0,15} — columna REP = 4 (Inexistente).',
            status: 'VERIFICADA',
          },
        },
      ],
    );
  }

  // Unicidad de numeroLinea en lineasCalculadas.
  // Fundamento: invariante de integridad del contrato interno.
  // El Anexo 1 v4.4, pág. 26, define NumeroLinea como PositiveInteger (1–1000)
  // pero no usa la palabra "único" de forma explícita. La unicidad es necesaria
  // para que la asociación por numeroLinea en lineasConCABYS sea determinista
  // y para que los totales documentales sean coherentes. Estado: INFERIDA.
  const numerosLinea = new Set<number>();
  for (const linea of input.lineasCalculadas) {
    if (numerosLinea.has(linea.numeroLinea)) {
      throw new DomainError(
        'DUPLICATE_LINE_NUMBER',
        `numeroLinea ${linea.numeroLinea} aparece más de una vez en lineasCalculadas. Cada línea debe tener un número único dentro del comprobante.`,
        [
          {
            numeroLinea: linea.numeroLinea,
            campo: 'lineasCalculadas',
            regla: 'R-RES-LINEA-UNICA',
            descripcion: `numeroLinea ${linea.numeroLinea} duplicado en lineasCalculadas.`,
            estadoNormativo: 'INFERIDA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [26],
              sectionOrNote:
                'LineaDetalle — NumeroLinea: PositiveInteger 1–1000 (pág. 26). ' +
                'La unicidad no está enunciada literalmente; es una invariante de integridad ' +
                'del contrato interno necesaria para la asociación determinista por numeroLinea.',
              status: 'INFERIDA',
            },
          },
        ],
      );
    }
    numerosLinea.add(linea.numeroLinea);
  }

  for (const linea of input.lineasCalculadas) {
    if (linea.tipoDocumento !== input.tipoDocumento) {
      throw new DomainError(
        'DOCUMENT_TYPE_MISMATCH',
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
 * - Con CAByS (5B/5C): TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto
 *   (fórmula oficial, VERIFICADA). TotalExonerado se suma cuando está presente (5C).
 * - Sin CAByS (5A): Σ MontoTotal para FE/FEE/FEC/TE/NC/ND (INFERIDA, aprobada).
 * - REP: Σ MontoTotalLinea (excepción explícita, pág. 52–53, VERIFICADA).
 */
function calcularTotalVenta(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
  categorias: TotalesCategorias | undefined,
): DecimalMoney {
  if (tipoDocumento === 'REP') {
    let acum: FiscalDecimalInstance = new FiscalDecimal(0);
    for (const linea of lineas) {
      acum = acum.plus(linea.montoTotalLinea.toRawDecimal());
    }
    return materializarTotal(acum);
  }

  if (categorias !== undefined) {
    return calcularTotalVentaDesdeCategorias(categorias);
  }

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
  if (!hayDescuentos) return undefined;
  return materializarTotal(acum);
}

/**
 * R-RES-07: TotalVentaNeta = TotalVenta − TotalDescuentos.
 * En REP: TotalVentaNeta = TotalVenta (no hay descuentos, Condición 4).
 * Fundamento: Anexo 1 v4.4, pág. 53.
 *
 * Implementación: se calcula como Σ SubTotal (equivalente a TotalVenta − TotalDescuentos
 * en 5A y 5B, donde TotalVenta = Σ MontoTotal). En 5C, cuando el redondeo independiente
 * de las categorías exoneradas produce TotalVenta > Σ MontoTotal, la identidad normativa
 * TotalVentaNeta = TotalVenta − TotalDescuentos no se satisface. En ese caso se lanza
 * NormativePendingValidationError (R-5C-TVENTA-NETA-INCONSISTENTE) antes de retornar.
 */
function calcularTotalVentaNeta(
  lineas: readonly LineCalculationResult[],
  tipoDocumento: DocumentType,
  totalVenta: DecimalMoney,
  totalDescuentos: DecimalMoney | undefined,
): DecimalMoney {
  if (tipoDocumento === 'REP') return totalVenta;

  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const linea of lineas) {
    acum = acum.plus(linea.subTotal.toRawDecimal());
  }
  const totalVentaNeta = materializarTotal(acum);

  // R-5C-TVENTA-NETA-INCONSISTENTE: verificar identidad normativa
  // TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53).
  // En 5A y 5B esta identidad se cumple exactamente porque TotalVenta = Σ MontoTotal.
  // En 5C, el redondeo independiente de los campos de categorías exoneradas puede
  // producir TotalVenta > Σ MontoTotal, violando la identidad normativa.
  // Detección exacta con Decimal (sin tolerancias): si TotalVenta − TotalDescuentos ≠ Σ SubTotal,
  // el ResumenFactura sería normativamente inconsistente.
  // Fundamento: Anexo 1 v4.4, pág. 53 — «Se obtiene de la resta de los campos
  // 'total venta' menos 'total descuento'.»
  const totalDescuentosRaw =
    totalDescuentos !== undefined ? totalDescuentos.toRawDecimal() : new FiscalDecimal(0);
  const totalVentaNetaNormativa = materializarTotal(
    totalVenta.toRawDecimal().minus(totalDescuentosRaw),
  );
  if (!totalVentaNetaNormativa.toRawDecimal().equals(totalVentaNeta.toRawDecimal())) {
    throw new NormativePendingValidationError(
      'El ResumenFactura no puede materializarse porque la identidad normativa ' +
        'TotalVentaNeta = TotalVenta − TotalDescuentos (Anexo 1 v4.4, pág. 53) ' +
        'no se satisface. Esto ocurre en la modalidad 5C cuando el redondeo independiente ' +
        'de los campos de categorías exoneradas (TotalServExonerado, TotalServGravados, ' +
        'TotalMercExonerada, TotalMercGravadas) produce TotalVenta > Σ MontoTotal. ' +
        'Omita lineasConCABYS para obtener un ResumenFactura normativamente consistente ' +
        'mediante la modalidad 5A (TotalVenta = Σ MontoTotal, TotalVentaNeta = Σ SubTotal).',
      [
        {
          campo: 'totalVentaNeta',
          regla: 'R-5C-TVENTA-NETA-INCONSISTENTE',
          descripcion:
            'TotalVenta − TotalDescuentos ≠ Σ SubTotal en modalidad 5C. ' +
            'El redondeo independiente de categorías exoneradas produce TotalVenta > Σ MontoTotal, ' +
            'violando la identidad normativa del Anexo 1 v4.4, pág. 53 (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [53],
            sectionOrNote:
              'Pág. 53 — TotalVentaNeta: «Se obtiene de la resta de los campos ' +
              "'total venta' menos 'total descuento'.» " +
              'La identidad no se satisface cuando el redondeo de categorías exoneradas ' +
              'produce TotalVenta > Σ MontoTotal.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-5C-01',
          },
        },
      ],
    );
  }

  return totalVentaNeta;
}

/**
 * R-RES-08 (TotalDesgloseImpuesto): Desglose de impuestos por código y tarifa.
 * Fundamento: Anexo 1 v4.4, págs. 53–54.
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
 * R-RES-09: TotalImpuesto = Σ ImpuestoNeto.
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
 * R-RES-OC: TotalOtrosCargos = Σ MontoCargo.
 *
 * Fundamento: Anexo 1 v4.4, pág. 54:
 * «Este campo será de condición obligatoria, cuando se posean otros cargos.
 * Se obtiene de la suma de todos los campos Monto del cargo»
 *
 * MontoCargo es un importe informado por el emisor (no calculado por la API).
 * Condición 4 en REP → devuelve undefined.
 */
function calcularTotalOtrosCargos(
  otrosCargos: readonly OtroCargo[] | undefined,
  tipoDocumento: DocumentType,
): DecimalMoney | undefined {
  if (OTROS_CARGOS_INEXISTENTE.has(tipoDocumento)) return undefined;
  if (otrosCargos === undefined || otrosCargos.length === 0) return undefined;

  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  for (const cargo of otrosCargos) {
    acum = acum.plus(new FiscalDecimal(cargo.montoCargo));
  }
  return materializarTotal(acum);
}

/**
 * R-RES-11: TotalComprobante = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos.
 * En REP: TotalComprobante = TotalVenta (pág. 56).
 * TotalIVADevuelto pendiente (AMB-5D-01) — no se resta en esta implementación.
 *
 * Fundamento: Anexo 1 v4.4, pág. 56:
 * «se obtiene de la suma de los campos 'total venta neta', 'monto total del impuesto'
 * y 'total otros cargos' menos 'total IVA devuelto' en caso de contar con dichos campos.»
 */
function calcularTotalComprobante(
  tipoDocumento: DocumentType,
  totalVenta: DecimalMoney,
  totalVentaNeta: DecimalMoney,
  totalImpuesto: DecimalMoney | undefined,
  totalOtrosCargos: DecimalMoney | undefined,
): DecimalMoney {
  if (tipoDocumento === 'REP') return totalVenta;
  let acum: FiscalDecimalInstance = totalVentaNeta.toRawDecimal();
  if (totalImpuesto !== undefined) acum = acum.plus(totalImpuesto.toRawDecimal());
  if (totalOtrosCargos !== undefined) acum = acum.plus(totalOtrosCargos.toRawDecimal());
  return materializarTotal(acum);
}

/**
 * Calcula los totales documentales del `ResumenFactura` (Fase 2 — Incrementos 5A, 5B, 5D).
 *
 * Función pura de dominio. Sin dependencias de AWS, HTTP ni frameworks.
 *
 * @throws DomainError si la entrada es inválida.
 */
export function calcularResumenDocumental(input: DocumentSummaryInput): DocumentSummaryResult {
  validarEntrada(input);

  const { tipoDocumento, lineasCalculadas, lineasConCABYS, otrosCargos } = input;

  const categorias =
    lineasConCABYS !== undefined && tipoDocumento !== 'REP'
      ? calcularTotalesCategorias(lineasCalculadas, lineasConCABYS, tipoDocumento)
      : undefined;

  const totalVenta = calcularTotalVenta(lineasCalculadas, tipoDocumento, categorias);
  const totalDescuentos = calcularTotalDescuentos(lineasCalculadas, tipoDocumento);
  const totalVentaNeta = calcularTotalVentaNeta(
    lineasCalculadas,
    tipoDocumento,
    totalVenta,
    totalDescuentos,
  );
  const totalDesgloseImpuesto = calcularTotalDesgloseImpuesto(lineasCalculadas);
  const totalImpuesto = calcularTotalImpuesto(lineasCalculadas, tipoDocumento);
  const totalImpAsumEmisorFabrica = calcularTotalImpAsumEmisorFabrica(
    lineasCalculadas,
    tipoDocumento,
  );
  const totalOtrosCargos = calcularTotalOtrosCargos(otrosCargos, tipoDocumento);
  const totalComprobante = calcularTotalComprobante(
    tipoDocumento,
    totalVenta,
    totalVentaNeta,
    totalImpuesto,
    totalOtrosCargos,
  );

  const reglasAplicadas = [
    categorias !== undefined
      ? categorias.totalExonerado !== undefined
        ? 'R-RES-05-5C'
        : 'R-RES-05-5B'
      : 'R-RES-05-PARCIAL-5A',
    'R-RES-06',
    'R-RES-07',
    'R-RES-08',
    'R-RES-09',
    'R-RES-10',
    totalOtrosCargos !== undefined ? 'R-RES-11-5D' : 'R-RES-11',
    ...(totalOtrosCargos !== undefined ? ['R-RES-OC'] : []),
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
    totalOtrosCargos,
    totalIVADevuelto: undefined,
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
