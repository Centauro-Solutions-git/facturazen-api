import { clasificarCABYS } from '../catalogs/cabys-classification.js';
import type { DocumentType } from '../catalogs/document-types.js';
import { DomainError, NormativePendingValidationError } from '../errors/domain.error.js';
import type { LineCalculationResult } from '../pipeline/line-calculation.types.js';
import { DecimalMoney } from '../value-objects/decimal-values.js';
import {
  FiscalDecimal,
  type FiscalDecimalInstance,
  OFFICIAL_DECIMAL_SCALES,
  RoundingPolicy,
} from '../value-objects/rounding-policy.js';
import type { LineaConCABYS, TotalesCategorias } from './document-summary.types.js';

/**
 * Tipos de comprobante donde los campos de categoría son Condición 4 (Inexistente).
 * Fundamento: Anexo 1 v4.4, págs. 50–52 — columna REP = 4 en todos los campos de categoría.
 */
const CATEGORIAS_INEXISTENTES: ReadonlySet<DocumentType> = new Set(['REP']);

/**
 * Materializa un acumulador FiscalDecimal como DecimalMoney con ROUND_HALF_UP a 5 decimales.
 */
function materializar(acum: FiscalDecimalInstance): DecimalMoney {
  const rounded = RoundingPolicy.formatToScale(acum, OFFICIAL_DECIMAL_SCALES.MONETARY);
  return DecimalMoney.of(rounded, 'totalCategoria');
}

/** Códigos de impuesto IVA que determinan la clasificación tributaria en 5B. */
const IVA_CODES: ReadonlySet<string> = new Set(['01', '07', '08']);

/**
 * Detecta si alguna línea calculada tiene exoneración en alguno de sus impuestos.
 * Cuando hay líneas exoneradas, la agregación categorizada no puede producir
 * TotalVenta correcto sin TotalExonerado (AMB-5C-01).
 */
function hayLineasExoneradas(lineasCalculadas: readonly LineCalculationResult[]): boolean {
  return lineasCalculadas.some((linea) =>
    linea.impuestos.some((imp) => imp.montoExoneracion !== undefined),
  );
}

/**
 * Detecta si alguna línea calculada no tiene impuesto IVA (solo impuestos específicos
 * o sin impuestos). Estas líneas son SIN_IVA y no pueden clasificarse en ninguna
 * categoría de 5B (AMB-SIN-IVA-01).
 */
function hayLineasSinIVA(lineasCalculadas: readonly LineCalculationResult[]): boolean {
  return lineasCalculadas.some(
    (linea) => !linea.impuestos.some((imp) => IVA_CODES.has(imp.codigo)),
  );
}

/**
 * Detecta si alguna línea calculada tiene más de un impuesto IVA (códigos 01, 07, 08).
 * Con múltiples IVA, la clasificación tributaria depende del orden del arreglo (find()),
 * lo que produce resultados no deterministas desde la perspectiva del contrato.
 * Fundamento: el Anexo 1 v4.4 no define cómo clasificar una línea con dos IVA distintos.
 */
function hayLineasConMultiplesIVA(lineasCalculadas: readonly LineCalculationResult[]): boolean {
  return lineasCalculadas.some(
    (linea) => linea.impuestos.filter((imp) => IVA_CODES.has(imp.codigo)).length > 1,
  );
}

/**
 * Construye el mapa de codigoCABYS indexado por numeroLinea a partir del array de asociaciones.
 * Valida unicidad de numeroLinea y que cada numeroLinea tenga correspondencia en lineasCalculadas.
 *
 * @throws DomainError si hay duplicados, líneas sin CAByS o CAByS sin línea calculada.
 */
function construirMapaCABYS(
  lineasConCABYS: readonly LineaConCABYS[],
  lineasCalculadas: readonly LineCalculationResult[],
): ReadonlyMap<number, string> {
  const numerosCalculados = new Set(lineasCalculadas.map((l) => l.numeroLinea));
  const mapa = new Map<number, string>();

  for (const entrada of lineasConCABYS) {
    if (mapa.has(entrada.numeroLinea)) {
      throw new DomainError(
        'DUPLICATE_CABYS_ASSOCIATION',
        `Número de línea duplicado en lineasConCABYS: ${entrada.numeroLinea}. Cada línea debe aparecer exactamente una vez.`,
        [
          {
            numeroLinea: entrada.numeroLinea,
            campo: 'lineasConCABYS',
            regla: 'R-5B-LINEA-UNICA',
            descripcion: `numeroLinea ${entrada.numeroLinea} aparece más de una vez en lineasConCABYS.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [26],
              sectionOrNote: 'CodigoCABYS — unicidad por línea de detalle.',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }
    if (!numerosCalculados.has(entrada.numeroLinea)) {
      throw new DomainError(
        'DUPLICATE_CABYS_ASSOCIATION',
        `lineasConCABYS contiene numeroLinea ${entrada.numeroLinea} que no existe en lineasCalculadas.`,
        [
          {
            numeroLinea: entrada.numeroLinea,
            campo: 'lineasConCABYS',
            regla: 'R-5B-LINEA-CORRESPONDENCIA',
            descripcion: `numeroLinea ${entrada.numeroLinea} no tiene resultado calculado en lineasCalculadas.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [26],
              sectionOrNote: 'CodigoCABYS — debe corresponder a una línea de detalle existente.',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }
    mapa.set(entrada.numeroLinea, entrada.codigoCABYS);
  }

  // Verificar que todas las líneas calculadas tienen CAByS
  for (const linea of lineasCalculadas) {
    if (!mapa.has(linea.numeroLinea)) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `La línea ${linea.numeroLinea} no tiene codigoCABYS en lineasConCABYS. Cuando se provee lineasConCABYS, debe incluir una entrada por cada línea calculada.`,
        [
          {
            numeroLinea: linea.numeroLinea,
            campo: 'lineasConCABYS',
            regla: 'R-5B-LINEA-COMPLETA',
            descripcion: `Falta codigoCABYS para la línea ${linea.numeroLinea}.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: {
              document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
              pages: [26],
              sectionOrNote: 'CodigoCABYS — requerido para clasificación servicio/mercancía.',
              status: 'VERIFICADA',
            },
          },
        ],
      );
    }
  }

  return mapa;
}

/**
 * Determina la clasificación tributaria de una línea según sus impuestos.
 *
 * Clasificaciones posibles:
 * - GRAVADA: tiene IVA con tarifa > 0% y sin exoneración total (codigoTarifaIVA ∉ {01,10,11})
 *   y no es IVACobradoFabrica=02.
 * - EXENTA: codigoTarifaIVA = "10" (tarifa exenta).
 * - NO_SUJETA: codigoTarifaIVA ∈ {"01", "11"} (tarifa 0%).
 * - EXONERADA: tiene IVA con tarifa > 0% y con exoneración (montoExoneracion presente).
 *   PENDIENTE (AMB-5C-01): no se implementa en 5B.
 * - SIN_IVA: no tiene impuesto IVA (solo específicos o sin impuestos).
 *
 * Fundamento: Anexo 1 v4.4, págs. 50–52 (condiciones de cada campo de categoría).
 *
 * Nota: Una línea con IVACobradoFabrica=02 tiene CodigoTarifaIVA=10 (Monto=0, R-IVA-04).
 * El Anexo 1 (pág. 51) excluye explícitamente las líneas con IVACobradoFabrica=02 de
 * TotalMercanciasGravadas. Para servicios, la exclusión es implícita (Monto=0 → no gravado).
 * Se detecta por CodigoTarifaIVA=10 en el resultado (ya calculado correctamente en Fase 1).
 */
type ClasificacionTributaria = 'GRAVADA' | 'EXENTA' | 'NO_SUJETA' | 'EXONERADA' | 'SIN_IVA';

function clasificarTributariamente(linea: LineCalculationResult): ClasificacionTributaria {
  // Buscar el impuesto IVA (código 01, 07 u 08) en los resultados de la línea.
  // Los impuestos específicos (03, 05, 06, 12) no determinan la clasificación tributaria.
  const impuestoIVA = linea.impuestos.find((imp) => IVA_CODES.has(imp.codigo));

  if (impuestoIVA === undefined) return 'SIN_IVA';

  const tarifa = impuestoIVA.codigoTarifaIVA;

  // Exenta: CodigoTarifaIVA = "10"
  if (tarifa === '10') return 'EXENTA';

  // No sujeta: CodigoTarifaIVA ∈ {"01", "11"} (tarifa 0%)
  if (tarifa === '01' || tarifa === '11') return 'NO_SUJETA';

  // Exonerada: tiene montoExoneracion (PENDIENTE AMB-5C-01 — se detecta pero no se acumula)
  if (impuestoIVA.montoExoneracion !== undefined) return 'EXONERADA';

  // Gravada: tarifa positiva sin exoneración
  return 'GRAVADA';
}

/**
 * Calcula los totales por categoría de venta (Incremento 5B).
 *
 * Fórmulas verificadas (Anexo 1 v4.4, págs. 50–52):
 *
 * TotalServGravados / TotalMercanciasGravadas (sin exoneración):
 *   Σ MontoTotal de líneas con IVA gravado (tarifa > 0%, sin exoneración),
 *   excluyendo líneas con IVACobradoFabrica=02 (detectado por CodigoTarifaIVA=10).
 *   Fundamento: pág. 51 — "sumatoria de los campos de Monto Total de cada línea de
 *   detalle que contenga IVA, menos las líneas de detalle que contengan el código de
 *   'IVA cobrado a nivel de Fábrica' código 02 de la nota 21".
 *
 * TotalServExentos / TotalMercanciasExentas:
 *   Σ MontoTotal de líneas con CodigoTarifaIVA=10.
 *   Fundamento: pág. 51 — "cuando se seleccionen códigos CAByS que correspondan a un
 *   servicio y el servicio este exento de IVA (código 10 de tarifa exenta del IVA)".
 *
 * TotalServNoSujeto / TotalMercNoSujeta:
 *   Σ MontoTotal de líneas con CodigoTarifaIVA ∈ {"01", "11"}.
 *   Fundamento: pág. 51 — "cuando se seleccionen códigos CAByS que correspondan a un
 *   servicio y el servicio sea No Sujeto de IVA (códigos de tarifa del IVA 01 y 11)".
 *
 * TotalGravado = TotalServGravados + TotalMercanciasGravadas (pág. 52).
 * TotalExento  = TotalServExentos + TotalMercanciasExentas (pág. 52).
 * TotalNoSujeto = TotalServNoSujeto + TotalMercNoSujeta (pág. 52).
 *
 * TotalServExonerado / TotalMercExonerada / TotalExonerado:
 *   PENDIENTE (AMB-5C-01) — fórmula con división de escala no definida.
 *   No se calculan en 5B.
 *
 * @throws DomainError si lineasConCABYS es inconsistente con lineasCalculadas.
 */
export function calcularTotalesCategorias(
  lineasCalculadas: readonly LineCalculationResult[],
  lineasConCABYS: readonly LineaConCABYS[],
  tipoDocumento: DocumentType,
): TotalesCategorias {
  // REP: todos los campos de categoría son Condición 4.
  if (CATEGORIAS_INEXISTENTES.has(tipoDocumento)) {
    return Object.freeze({});
  }

  // Bloqueo AMB-5C-01: si hay líneas exoneradas, TotalVenta requiere TotalExonerado
  // (fórmula oficial pág. 52–53). Sin TotalExonerado implementado, la agregación
  // categorizada produciría TotalVenta incorrecto y rompería la invariante
  // TotalVentaNeta = TotalVenta − TotalDescuentos.
  if (hayLineasExoneradas(lineasCalculadas)) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5B) no puede calcularse cuando hay líneas con exoneración. ' +
        'TotalVenta requiere TotalExonerado (fórmula oficial pág. 52–53), cuya fórmula con ' +
        'división de escala no está definida en el Anexo 1 v4.4 (AMB-5C-01). ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5B-EXONERADO-BLOQUEADO',
          descripcion:
            'Líneas con exoneración detectadas. TotalExonerado pendiente de implementación (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52, 53],
            sectionOrNote:
              'TotalVenta = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto (pág. 52–53). ' +
              'TotalServExonerado/TotalMercExonerada: fórmula con división de escala no definida.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-5C-01',
          },
        },
      ],
    );
  }

  // Bloqueo AMB-SIN-IVA-01: si hay líneas sin impuesto IVA (solo específicos o sin
  // impuestos), no existe categoría normativa para clasificarlas en 5B.
  // El Anexo 1 v4.4 págs. 50–52 define las categorías exclusivamente para líneas
  // con IVA (gravadas, exentas, exoneradas, no sujetas). Una línea con solo
  // impuesto específico (03, 05, 06, 12) o sin impuestos no encaja en ninguna
  // categoría, por lo que TotalVenta calculado desde categorías quedaría incompleto.
  if (hayLineasSinIVA(lineasCalculadas)) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5B) no puede calcularse cuando hay líneas sin impuesto IVA ' +
        '(solo impuestos específicos o sin impuestos). El Anexo 1 v4.4 págs. 50–52 define las ' +
        'categorías únicamente para líneas con IVA. Sin categoría asignada, TotalVenta ' +
        'quedaría incompleto (AMB-SIN-IVA-01). ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5B-SIN-IVA-BLOQUEADO',
          descripcion:
            'Líneas sin impuesto IVA detectadas. No existe categoría normativa para clasificarlas en 5B (AMB-SIN-IVA-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — TotalServGravados, TotalServExentos, TotalServNoSujeto, ' +
              'TotalMercanciasGravadas, TotalMercanciasExentas, TotalMercNoSujeta: ' +
              'todas las categorías requieren IVA. Sin categoría para líneas con solo ' +
              'impuestos específicos (03, 05, 06, 12) o sin impuestos.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-SIN-IVA-01',
          },
        },
      ],
    );
  }

  // Bloqueo R-02: si hay líneas con más de un impuesto IVA (01, 07, 08),
  // la clasificación tributaria depende del orden del arreglo (find()), lo que
  // produce resultados no deterministas. El Anexo 1 v4.4 no define cómo clasificar
  // una línea con dos IVA distintos en las categorías de 5B.
  if (hayLineasConMultiplesIVA(lineasCalculadas)) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5B) no puede calcularse cuando una línea tiene más de un ' +
        'impuesto IVA (códigos 01, 07, 08). El Anexo 1 v4.4 no define cómo clasificar una ' +
        'línea con dos IVA distintos en las categorías de 5B (AMB-MULTI-IVA-01). ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5B-MULTI-IVA-BLOQUEADO',
          descripcion:
            'Línea con más de un impuesto IVA detectada. Clasificación tributaria en 5B no determinista (AMB-MULTI-IVA-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — las categorías de 5B clasifican cada línea por su tratamiento IVA. ' +
              'El Anexo 1 no define cómo clasificar una línea con dos impuestos IVA distintos.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-MULTI-IVA-01',
          },
        },
      ],
    );
  }

  const mapaCABYS = construirMapaCABYS(lineasConCABYS, lineasCalculadas);

  // Acumuladores por clasificación y tipo (servicio/mercancía)
  let servGravados: FiscalDecimalInstance = new FiscalDecimal(0);
  let servExentos: FiscalDecimalInstance = new FiscalDecimal(0);
  let servNoSujeto: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercGravadas: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercExentas: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercNoSujeta: FiscalDecimalInstance = new FiscalDecimal(0);

  let hayServGravados = false;
  let hayServExentos = false;
  let hayServNoSujeto = false;
  let hayMercGravadas = false;
  let hayMercExentas = false;
  let hayMercNoSujeta = false;

  for (const linea of lineasCalculadas) {
    const cabys = mapaCABYS.get(linea.numeroLinea);
    if (cabys === undefined) continue; // invariante: ya validado en construirMapaCABYS

    const clasificacion = clasificarCABYS(cabys);
    const tributaria = clasificarTributariamente(linea);
    const monto = linea.montoTotal.toRawDecimal();

    if (clasificacion === 'SERVICIO') {
      if (tributaria === 'GRAVADA') {
        servGravados = servGravados.plus(monto);
        hayServGravados = true;
      } else if (tributaria === 'EXENTA') {
        servExentos = servExentos.plus(monto);
        hayServExentos = true;
      } else if (tributaria === 'NO_SUJETA') {
        servNoSujeto = servNoSujeto.plus(monto);
        hayServNoSujeto = true;
      }
      // EXONERADA y SIN_IVA: no acumulan en 5B (exonerada pendiente AMB-5C-01)
    } else {
      // MERCANCIA
      if (tributaria === 'GRAVADA') {
        mercGravadas = mercGravadas.plus(monto);
        hayMercGravadas = true;
      } else if (tributaria === 'EXENTA') {
        mercExentas = mercExentas.plus(monto);
        hayMercExentas = true;
      } else if (tributaria === 'NO_SUJETA') {
        mercNoSujeta = mercNoSujeta.plus(monto);
        hayMercNoSujeta = true;
      }
    }
  }

  // Totales agregados (solo cuando hay valores)
  const totalServGravados = hayServGravados ? materializar(servGravados) : undefined;
  const totalServExentos = hayServExentos ? materializar(servExentos) : undefined;
  const totalServNoSujeto = hayServNoSujeto ? materializar(servNoSujeto) : undefined;
  const totalMercanciasGravadas = hayMercGravadas ? materializar(mercGravadas) : undefined;
  const totalMercanciasExentas = hayMercExentas ? materializar(mercExentas) : undefined;
  const totalMercNoSujeta = hayMercNoSujeta ? materializar(mercNoSujeta) : undefined;

  // TotalGravado = TotalServGravados + TotalMercanciasGravadas (pág. 52)
  let totalGravado: DecimalMoney | undefined;
  if (hayServGravados || hayMercGravadas) {
    totalGravado = materializar(servGravados.plus(mercGravadas));
  }

  // TotalExento = TotalServExentos + TotalMercanciasExentas (pág. 52)
  let totalExento: DecimalMoney | undefined;
  if (hayServExentos || hayMercExentas) {
    totalExento = materializar(servExentos.plus(mercExentas));
  }

  // TotalNoSujeto = TotalServNoSujeto + TotalMercNoSujeta (pág. 52)
  let totalNoSujeto: DecimalMoney | undefined;
  if (hayServNoSujeto || hayMercNoSujeta) {
    totalNoSujeto = materializar(servNoSujeto.plus(mercNoSujeta));
  }

  // TotalServExonerado, TotalMercExonerada, TotalExonerado: PENDIENTE (AMB-5C-01)
  // Siempre undefined en 5B independientemente del tipo de comprobante.
  // En 5C se implementará la fórmula con el cociente de exoneración.
  const totalServExonerado = undefined;
  const totalMercExonerada = undefined;
  const totalExonerado = undefined;

  return Object.freeze({
    totalServGravados,
    totalServExentos,
    totalServExonerado,
    totalServNoSujeto,
    totalMercanciasGravadas,
    totalMercanciasExentas,
    totalMercExonerada,
    totalMercNoSujeta,
    totalGravado,
    totalExento,
    totalExonerado,
    totalNoSujeto,
  });
}

/**
 * Calcula TotalVenta a partir de los totales por categoría (fórmula oficial 5B).
 *
 * Fundamento: Anexo 1 v4.4, pág. 52–53:
 * "Se obtiene de la sumatoria de los campos 'total gravado', 'total exento',
 * 'Total Exonerado' y 'Total No Sujeto'."
 *
 * En 5B, TotalExonerado no está implementado (AMB-5C-01), por lo que la fórmula
 * es: TotalGravado + TotalExento + TotalNoSujeto.
 * Cuando 5C esté implementado, se sumará TotalExonerado.
 *
 * Solo se usa cuando se proveen CAByS. Para REP se usa Σ MontoTotalLinea (excepción).
 */
export function calcularTotalVentaDesdeCategorias(categorias: TotalesCategorias): DecimalMoney {
  let acum: FiscalDecimalInstance = new FiscalDecimal(0);
  if (categorias.totalGravado !== undefined) {
    acum = acum.plus(categorias.totalGravado.toRawDecimal());
  }
  if (categorias.totalExento !== undefined) {
    acum = acum.plus(categorias.totalExento.toRawDecimal());
  }
  // totalExonerado: pendiente AMB-5C-01 — no se suma en 5B
  if (categorias.totalNoSujeto !== undefined) {
    acum = acum.plus(categorias.totalNoSujeto.toRawDecimal());
  }
  const rounded = RoundingPolicy.formatToScale(acum, OFFICIAL_DECIMAL_SCALES.MONETARY);
  return DecimalMoney.of(rounded, 'totalVenta5B');
}
