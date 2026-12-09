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
 * Detecta si una categoría específica (SERVICIO o MERCANCIA) tiene simultáneamente:
 * - Líneas con IVA y exoneración (EXONERADAS), Y
 * - Líneas con IVA gravadas sin exoneración (GRAVADAS)
 *
 * Cuando esto ocurre, el denominador del cociente de exoneración es ambiguo
 * (AMB-5C-01: no se puede determinar si incluye solo líneas exoneradas o todas
 * las líneas con IVA de la categoría). REQ-MS-7413 no resolvió esta sub-ambigüedad.
 *
 * Fundamento: análisis 5C-D1 aprobado — bloqueo selectivo por categoría.
 */
function categoriaEsAmbigua(
  lineasCalculadas: readonly LineCalculationResult[],
  clasificacion: 'SERVICIO' | 'MERCANCIA',
  mapaCABYS: ReadonlyMap<number, string>,
): boolean {
  const lineasCategoria = lineasCalculadas.filter((l) => {
    const cabys = mapaCABYS.get(l.numeroLinea);
    return cabys !== undefined && clasificarCABYS(cabys) === clasificacion;
  });

  const tieneExoneradas = lineasCategoria.some((l) =>
    l.impuestos.some((imp) => IVA_CODES.has(imp.codigo) && imp.montoExoneracion !== undefined),
  );
  if (!tieneExoneradas) return false;

  const tieneGravadasSinExo = lineasCategoria.some((l) =>
    l.impuestos.some(
      (imp) =>
        IVA_CODES.has(imp.codigo) &&
        imp.montoExoneracion === undefined &&
        imp.codigoTarifaIVA !== '10' &&
        imp.codigoTarifaIVA !== '01' &&
        imp.codigoTarifaIVA !== '11',
    ),
  );
  return tieneGravadasSinExo;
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

/** Códigos de impuesto específico (no IVA). */
const ESPECIFICO_CODES: ReadonlySet<string> = new Set(['03', '05', '06', '12']);

/**
 * Detecta si alguna línea EXONERADA tiene simultáneamente un impuesto específico
 * (códigos 03, 05, 06, 12) en la misma línea.
 *
 * Esta combinación está fuera del alcance aprobado de 5C-I1:
 * - El cociente usa MontoExo calculado sobre BaseImponible (que puede incluir el
 *   específico cuando addsToIvaBaseImponible=true, p. ej. código 05 y 12).
 * - La base de distribución de TotalServExonerado/TotalMercExonerada es MontoTotal
 *   (que no incluye el específico).
 * - REQ-MS-7413 no abordó esta combinación; su tratamiento en el denominador
 *   es una inferencia técnica sin respaldo normativo.
 *
 * Fundamento: AGENTS.md §6 — no ejecutar escenarios PENDIENTES como verificados.
 * Bloqueo focalizado en 5C: no afecta Fase 1 ni la modalidad 5A.
 */
function hayLineasExoneradasConEspecifico(
  lineasCalculadas: readonly LineCalculationResult[],
): boolean {
  return lineasCalculadas.some((linea) => {
    const tieneIVAExonerado = linea.impuestos.some(
      (imp) => IVA_CODES.has(imp.codigo) && imp.montoExoneracion !== undefined,
    );
    if (!tieneIVAExonerado) return false;
    return linea.impuestos.some((imp) => ESPECIFICO_CODES.has(imp.codigo));
  });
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
 *   Implementado en 5C (parcialmente): se acumula cuando la categoría no es ambigua,
 *   el denominador es > 0 y no hay impuesto específico en la misma línea.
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

  // Exonerada: tiene montoExoneracion — implementado en 5C (bloqueo selectivo AMB-5C-01)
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
 * TotalServExonerado / TotalMercExonerada / TotalExonerado (5C — implementado parcialmente):
 *   Habilitado cuando la categoría tiene solo líneas exoneradas (sin gravadas sin exoneración).
 *   Bloqueado (AMB-5C-01) cuando la categoría es mixta (exoneradas + gravadas sin exoneración).
 *   Fundamento: Anexo 1 v4.4, págs. 50–52; REQ-MS-7413 (7 dic 2026).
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

  const mapaCABYS = construirMapaCABYS(lineasConCABYS, lineasCalculadas);

  // Bloqueo selectivo AMB-5C-01: solo cuando una categoría tiene simultáneamente
  // líneas exoneradas y líneas gravadas sin exoneración (denominador ambiguo).
  // Fundamento: 5C-D1 aprobado — REQ-MS-7413 confirmó separación por categoría
  // pero no resolvió si el denominador incluye solo líneas exoneradas o todas
  // las líneas con IVA de la categoría.
  const svcAmbigua = categoriaEsAmbigua(lineasCalculadas, 'SERVICIO', mapaCABYS);
  const merAmbigua = categoriaEsAmbigua(lineasCalculadas, 'MERCANCIA', mapaCABYS);
  if (svcAmbigua || merAmbigua) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5C) no puede calcularse cuando una categoría contiene ' +
        'simultáneamente líneas con exoneración y líneas gravadas sin exoneración. ' +
        'El denominador del porcentaje de exoneración es ambiguo en ese caso (AMB-5C-01). ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5C-DENOMINADOR-AMBIGUO',
          descripcion:
            'Categoría con líneas exoneradas y gravadas sin exoneración: denominador del cociente ambiguo (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto). ' +
              'REQ-MS-7413 confirmó separación por categoría pero no definió si el denominador incluye ' +
              'solo líneas exoneradas o todas las líneas con IVA de la categoría.',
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

  // Bloqueo QA-5C-01-C: línea con IVA exonerado + impuesto específico en la misma línea.
  // El cociente de 5C usa MontoExo calculado sobre BaseImponible (que puede incluir el
  // específico cuando addsToIvaBaseImponible=true), pero la base de distribución es
  // MontoTotal (que no incluye el específico). Esta combinación no fue cubierta por
  // REQ-MS-7413 y su tratamiento en el denominador es una inferencia técnica.
  // Bloqueo focalizado en 5C: no afecta Fase 1 ni la modalidad 5A (sin lineasConCABYS).
  // Fundamento: AGENTS.md §6 — no ejecutar escenarios PENDIENTES como verificados.
  if (hayLineasExoneradasConEspecifico(lineasCalculadas)) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5C) no puede calcularse cuando una línea tiene ' +
        'simultáneamente IVA exonerado e impuesto específico (códigos 03, 05, 06, 12). ' +
        'El cociente de exoneración usa MontoExo calculado sobre BaseImponible (que puede ' +
        'incluir el específico), pero la base de distribución es MontoTotal (que no lo incluye). ' +
        'Esta combinación no fue cubierta por REQ-MS-7413 (AMB-5C-01). ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5C-IVA-EXO-ESPECIFICO',
          descripcion:
            'Línea con IVA exonerado e impuesto específico detectada. ' +
            'Tratamiento del específico en el cociente de exoneración es una inferencia técnica (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — fórmula de categorías exoneradas. ' +
              'REQ-MS-7413 (7 dic 2026) no abordó la combinación IVA exonerado + específico.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-5C-01',
          },
        },
      ],
    );
  }

  // Acumuladores por clasificación y tipo (servicio/mercancía)
  let servGravados: FiscalDecimalInstance = new FiscalDecimal(0);
  let servExentos: FiscalDecimalInstance = new FiscalDecimal(0);
  let servNoSujeto: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercGravadas: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercExentas: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercNoSujeta: FiscalDecimalInstance = new FiscalDecimal(0);
  // Acumuladores 5C: base (MontoTotal), numerador (MontoExo IVA), denominador (MontoIVA)
  let servExoBase: FiscalDecimalInstance = new FiscalDecimal(0);
  let servExoNum: FiscalDecimalInstance = new FiscalDecimal(0);
  let servExoDen: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercExoBase: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercExoNum: FiscalDecimalInstance = new FiscalDecimal(0);
  let mercExoDen: FiscalDecimalInstance = new FiscalDecimal(0);

  let hayServGravados = false;
  let hayServExentos = false;
  let hayServNoSujeto = false;
  let hayMercGravadas = false;
  let hayMercExentas = false;
  let hayMercNoSujeta = false;
  let hayServExonerado = false;
  let hayMercExonerada = false;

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
      } else if (tributaria === 'EXONERADA') {
        // 5C: acumular base (MontoTotal), numerador y denominador del cociente.
        // Solo impuestos IVA (01, 07) participan en el cociente (R-EXO-01/R-EXO-02).
        // Fundamento: Anexo 1 v4.4, pág. 51 — "monto total del servicio" como base;
        // "Suma de los montos exonerados / Suma de los montos de impuesto" como cociente.
        servExoBase = servExoBase.plus(monto);
        for (const imp of linea.impuestos) {
          if (!IVA_CODES.has(imp.codigo)) continue;
          servExoDen = servExoDen.plus(imp.monto.toRawDecimal());
          if (imp.montoExoneracion !== undefined) {
            servExoNum = servExoNum.plus(imp.montoExoneracion.toRawDecimal());
          }
        }
        hayServExonerado = true;
      }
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
      } else if (tributaria === 'EXONERADA') {
        // 5C: análogo a servicios.
        // Fundamento: Anexo 1 v4.4, pág. 52 — "monto total de la venta de mercancías".
        mercExoBase = mercExoBase.plus(monto);
        for (const imp of linea.impuestos) {
          if (!IVA_CODES.has(imp.codigo)) continue;
          mercExoDen = mercExoDen.plus(imp.monto.toRawDecimal());
          if (imp.montoExoneracion !== undefined) {
            mercExoNum = mercExoNum.plus(imp.montoExoneracion.toRawDecimal());
          }
        }
        hayMercExonerada = true;
      }
    }
  }

  // Totales no exonerados
  const totalServExentos = hayServExentos ? materializar(servExentos) : undefined;
  const totalServNoSujeto = hayServNoSujeto ? materializar(servNoSujeto) : undefined;
  const totalMercanciasExentas = hayMercExentas ? materializar(mercExentas) : undefined;
  const totalMercNoSujeta = hayMercNoSujeta ? materializar(mercNoSujeta) : undefined;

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

  // 5C: TotalServExonerado y TotalMercExonerada
  // Fórmula (Anexo 1 v4.4, págs. 50–52, confirmada por REQ-MS-7413):
  //   pct = Σ MontoExoneracion(IVA) / Σ MontoIVA  (cociente sin redondeo intermedio)
  //   TotalServExonerado = round5(pct × Σ MontoTotal(líneas SVC exoneradas))
  //   TotalServGravados  = round5((1 − pct) × Σ MontoTotal(líneas SVC exoneradas))
  //     [se suma al acumulador servGravados ya calculado]
  // Decisión arquitectónica: cociente con precisión completa (FiscalDecimal 40 dígitos);
  // redondeo ROUND_HALF_UP a 5 decimales solo al materializar cada campo monetario.
  // Fundamento: REQ-MS-7413 resp. 2 — el cociente no es un campo del comprobante;
  // "el redondeo a menos decimales correspondería a una política interna de cada negocio".
  let totalServExonerado: DecimalMoney | undefined;
  let totalMercExonerada: DecimalMoney | undefined;

  // QA-5C-01-B: denominador cero — ocurre cuando MontoTotal es tan pequeño que
  // MontoIVA se redondea a 0.00000 en Fase 1. En ese caso el cociente es indefinido
  // y la venta no puede clasificarse sin inventar una proporción.
  // R-EXO-01 garantiza MontoExo ≤ Monto; si Monto=0 entonces MontoExo=0 también.
  // Una venta positiva no puede desaparecer silenciosamente del resumen documental.
  // Fundamento: AGENTS.md §6 — no ejecutar escenarios PENDIENTES como verificados.
  if (hayServExonerado && servExoDen.isZero()) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5C) no puede calcularse cuando el denominador del ' +
        'porcentaje de exoneración es cero para la categoría SERVICIO. ' +
        'Esto ocurre cuando MontoTotal es tan pequeño que MontoIVA se redondea a 0.00000 ' +
        'en Fase 1, haciendo indefinido el cociente Σ MontoExo / Σ MontoIVA. ' +
        'Una venta positiva no puede desaparecer silenciosamente del resumen documental. ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5C-DENOMINADOR-CERO-SVC',
          descripcion:
            'Denominador cero en categoría SERVICIO: Σ MontoIVA = 0.00000 tras redondeo de Fase 1. ' +
            'El cociente de exoneración es indefinido (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto). ' +
              'Denominador cero hace indefinida la división.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-5C-01',
          },
        },
      ],
    );
  }

  if (hayMercExonerada && mercExoDen.isZero()) {
    throw new NormativePendingValidationError(
      'La agregación categorizada (5C) no puede calcularse cuando el denominador del ' +
        'porcentaje de exoneración es cero para la categoría MERCANCIA. ' +
        'Esto ocurre cuando MontoTotal es tan pequeño que MontoIVA se redondea a 0.00000 ' +
        'en Fase 1, haciendo indefinido el cociente Σ MontoExo / Σ MontoIVA. ' +
        'Una venta positiva no puede desaparecer silenciosamente del resumen documental. ' +
        'Omita lineasConCABYS para obtener TotalVenta mediante la fórmula 5A (Σ MontoTotal).',
      [
        {
          campo: 'lineasConCABYS',
          regla: 'R-5C-DENOMINADOR-CERO-MER',
          descripcion:
            'Denominador cero en categoría MERCANCIA: Σ MontoIVA = 0.00000 tras redondeo de Fase 1. ' +
            'El cociente de exoneración es indefinido (AMB-5C-01).',
          estadoNormativo: 'PENDIENTE',
          referenciaNormativa: {
            document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
            pages: [50, 51, 52],
            sectionOrNote:
              'Págs. 50–52 — Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto). ' +
              'Denominador cero hace indefinida la división.',
            status: 'PENDIENTE',
            ambiguityId: 'AMB-5C-01',
          },
        },
      ],
    );
  }

  if (hayServExonerado) {
    const pctSvc = servExoNum.div(servExoDen);
    const exoSvc = materializar(pctSvc.times(servExoBase));
    const gravSvcExo = materializar(new FiscalDecimal(1).minus(pctSvc).times(servExoBase));
    totalServExonerado = exoSvc;
    // Sumar la porción gravada de las líneas exoneradas al acumulador de gravados
    servGravados = servGravados.plus(gravSvcExo.toRawDecimal());
    hayServGravados = true;
  }

  if (hayMercExonerada) {
    const pctMer = mercExoNum.div(mercExoDen);
    const exoMer = materializar(pctMer.times(mercExoBase));
    const gravMerExo = materializar(new FiscalDecimal(1).minus(pctMer).times(mercExoBase));
    totalMercExonerada = exoMer;
    mercGravadas = mercGravadas.plus(gravMerExo.toRawDecimal());
    hayMercGravadas = true;
  }

  // Recalcular TotalServGravados y TotalMercanciasGravadas con la porción gravada de exoneradas
  const totalServGravadosFinal = hayServGravados ? materializar(servGravados) : undefined;
  const totalMercanciasGravadasFinal = hayMercGravadas ? materializar(mercGravadas) : undefined;

  // TotalExonerado = TotalServExonerado + TotalMercExonerada (pág. 52)
  let totalExonerado: DecimalMoney | undefined;
  if (totalServExonerado !== undefined || totalMercExonerada !== undefined) {
    let acumExo: FiscalDecimalInstance = new FiscalDecimal(0);
    if (totalServExonerado !== undefined) acumExo = acumExo.plus(totalServExonerado.toRawDecimal());
    if (totalMercExonerada !== undefined) acumExo = acumExo.plus(totalMercExonerada.toRawDecimal());
    totalExonerado = materializar(acumExo);
  }

  // TotalGravado final (incluye porción gravada de exoneradas)
  let totalGravadoFinal: DecimalMoney | undefined;
  if (hayServGravados || hayMercGravadas) {
    totalGravadoFinal = materializar(servGravados.plus(mercGravadas));
  }

  return Object.freeze({
    totalServGravados: totalServGravadosFinal,
    totalServExentos,
    totalServExonerado,
    totalServNoSujeto,
    totalMercanciasGravadas: totalMercanciasGravadasFinal,
    totalMercanciasExentas,
    totalMercExonerada,
    totalMercNoSujeta,
    totalGravado: totalGravadoFinal,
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
 * En 5C (implementado parcialmente), TotalExonerado se suma cuando está presente.
 * La fórmula completa es: TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto.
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
  // totalExonerado: implementado en 5C — se suma cuando está presente
  if (categorias.totalExonerado !== undefined) {
    acum = acum.plus(categorias.totalExonerado.toRawDecimal());
  }
  if (categorias.totalNoSujeto !== undefined) {
    acum = acum.plus(categorias.totalNoSujeto.toRawDecimal());
  }
  const rounded = RoundingPolicy.formatToScale(acum, OFFICIAL_DECIMAL_SCALES.MONETARY);
  return DecimalMoney.of(rounded, 'totalVenta5B');
}
