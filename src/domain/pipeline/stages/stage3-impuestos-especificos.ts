import type { DocumentType } from '../../catalogs/document-types.js';
import { TAX_CODE_CATALOG } from '../../catalogs/tax-codes.js';
import { DomainError } from '../../errors/domain.error.js';
import {
  DecimalMoney,
  DecimalQuantity,
  DecimalSpecificQuantity,
} from '../../value-objects/decimal-values.js';
import { FiscalDecimal } from '../../value-objects/rounding-policy.js';
import type { TaxInput, TaxResult } from '../line-calculation.types.js';

/**
 * Referencia normativa compartida para impuestos específicos (págs. 37–44).
 */
const ESP_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [37, 39, 40, 41, 43, 44, 71],
  sectionOrNote: 'Sección 4.2 — Impuesto > DatosImpuestoEspecifico (págs. 39–44); Nota 8 (pág. 71)',
  status: 'VERIFICADA' as const,
});

/**
 * R-ESP-03: Impuesto Único a los Combustibles (código 03).
 *
 * Monto = round₅(CantidadUnidadMedida × ImpuestoUnidad)
 *
 * - CantidadUnidadMedida: total de litros gravados en la transacción (Decimal 7,2, pág. 39).
 *   El cliente expresa directamente el volumen total; no se multiplica por Cantidad de la línea.
 * - ImpuestoUnidad: monto fijo por litro (Decimal 18,5, pág. 41).
 *
 * No integra BaseImponible (pág. 37 no lo lista en la fórmula de BaseImponible).
 * Fundamento: Anexo 1 v4.4, pág. 43; matriz-reglas.md R-IMP-03.
 */
function calcularEsp03(
  _numeroLinea: number,
  impIdx: number,
  cantidadUnidadMedida: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cantUm = DecimalSpecificQuantity.of(
    cantidadUnidadMedida,
    `impuestos[${impIdx}].datosImpuestoEspecifico.cantidadUnidadMedida`,
  );
  const impUnit = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );
  const montoRaw = cantUm.toRawDecimal().times(impUnit.toRawDecimal());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-05A: Bebidas envasadas sin contenido alcohólico (código 05, BEBIDA_SIN_ALCOHOL).
 *
 * Monto = round₅(Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo))
 *
 * - Cantidad: unidades de la línea (Decimal 16,3, pág. 27).
 * - CantidadUnidadMedida: mililitros por envase (Decimal 7,2, pág. 39).
 * - ImpuestoUnidad: monto fijo por mililitro de referencia (Decimal 18,5, pág. 41).
 * - VolumenUnidadConsumo: mililitros de referencia (Decimal 7,2, pág. 41). Debe ser > 0.
 *
 * Integra BaseImponible (pág. 37 lista código 05 en la fórmula de BaseImponible).
 * Fundamento: Anexo 1 v4.4, pág. 43 (Nota al pie 10).
 */
function calcularEsp05Bebida(
  numeroLinea: number,
  impIdx: number,
  cantidad: string,
  cantidadUnidadMedida: string,
  volumenUnidadConsumo: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cant = DecimalQuantity.of(cantidad, `línea ${numeroLinea} cantidad`);
  const cantUm = DecimalSpecificQuantity.of(
    cantidadUnidadMedida,
    `impuestos[${impIdx}].datosImpuestoEspecifico.cantidadUnidadMedida`,
  );
  const impUnit = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );
  const volumen = new FiscalDecimal(volumenUnidadConsumo);
  if (!volumen.isFinite() || volumen.isZero() || volumen.isNegative()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `Línea ${numeroLinea}: 'datosImpuestoEspecifico.volumenUnidadConsumo' debe ser un decimal positivo mayor que cero (código 05 bebida, R-ESP-05A). Valor recibido: '${volumenUnidadConsumo}'.`,
      [
        {
          numeroLinea,
          campo: `impuestos[${impIdx}].datosImpuestoEspecifico.volumenUnidadConsumo`,
          regla: 'R-ESP-05A',
          descripcion: 'VolumenUnidadConsumo debe ser > 0 para evitar división por cero.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: ESP_REF,
        },
      ],
    );
  }
  // Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)
  const montoRaw = cant
    .toRawDecimal()
    .times(cantUm.toRawDecimal())
    .times(impUnit.toRawDecimal().dividedBy(volumen));
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-05B: Jabones de tocador (código 05, JABON_TOCADOR).
 *
 * Monto = round₅(Cantidad × VolumenUnidadConsumo × ImpuestoUnidad)
 *
 * - Cantidad: unidades de la línea (Decimal 16,3, pág. 27).
 * - VolumenUnidadConsumo: gramos de jabón (Decimal 7,2, pág. 41). Debe ser > 0.
 * - ImpuestoUnidad: monto fijo por gramo (Decimal 18,5, pág. 41).
 *
 * Integra BaseImponible (pág. 37 lista código 05 en la fórmula de BaseImponible).
 * Fundamento: Anexo 1 v4.4, pág. 43 (Nota al pie 13).
 */
function calcularEsp05Jabon(
  numeroLinea: number,
  impIdx: number,
  cantidad: string,
  volumenUnidadConsumo: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cant = DecimalQuantity.of(cantidad, `línea ${numeroLinea} cantidad`);
  const impUnit = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );
  const volumen = new FiscalDecimal(volumenUnidadConsumo);
  if (!volumen.isFinite() || volumen.isZero() || volumen.isNegative()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `Línea ${numeroLinea}: 'datosImpuestoEspecifico.volumenUnidadConsumo' debe ser un decimal positivo mayor que cero (código 05 jabón, R-ESP-05B). Valor recibido: '${volumenUnidadConsumo}'.`,
      [
        {
          numeroLinea,
          campo: `impuestos[${impIdx}].datosImpuestoEspecifico.volumenUnidadConsumo`,
          regla: 'R-ESP-05B',
          descripcion: 'VolumenUnidadConsumo (gramos) debe ser > 0.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: ESP_REF,
        },
      ],
    );
  }
  // Cantidad × VolumenUnidadConsumo × ImpuestoUnidad
  const montoRaw = cant.toRawDecimal().times(volumen).times(impUnit.toRawDecimal());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-06: Impuesto a los Productos de Tabaco (código 06).
 *
 * Monto = round₅(Cantidad × CantidadUnidadMedida × ImpuestoUnidad)
 *
 * - Cantidad: unidades de la línea (Decimal 16,3, pág. 27).
 * - CantidadUnidadMedida: unidades por empaque (Decimal 7,2, pág. 39).
 * - ImpuestoUnidad: monto fijo por unidad (Decimal 18,5, pág. 41).
 *
 * No integra BaseImponible (pág. 37 no lo lista en la fórmula de BaseImponible).
 * Fundamento: Anexo 1 v4.4, pág. 44.
 */
function calcularEsp06(
  numeroLinea: number,
  impIdx: number,
  cantidad: string,
  cantidadUnidadMedida: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cant = DecimalQuantity.of(cantidad, `línea ${numeroLinea} cantidad`);
  const cantUm = DecimalSpecificQuantity.of(
    cantidadUnidadMedida,
    `impuestos[${impIdx}].datosImpuestoEspecifico.cantidadUnidadMedida`,
  );
  const impUnit = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );
  const montoRaw = cant.toRawDecimal().times(cantUm.toRawDecimal()).times(impUnit.toRawDecimal());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-12: Impuesto Específico al Cemento (código 12).
 *
 * Monto = round₅(SubTotal × (Tarifa / 100))
 *
 * - SubTotal: calculado en Etapa 2 (Decimal 18,5).
 * - Tarifa: porcentaje oficial del cemento (Decimal 4,2, pág. 38–39). Debe ser > 0.
 *
 * Integra BaseImponible (pág. 37 lista código 12 en la fórmula de BaseImponible).
 * Fundamento: Anexo 1 v4.4, pág. 44.
 */
function calcularEsp12(
  _numeroLinea: number,
  impIdx: number,
  tarifa: string,
  subTotal: DecimalMoney,
): DecimalMoney {
  const tarifaDecimal = new FiscalDecimal(tarifa);
  if (!tarifaDecimal.isFinite() || tarifaDecimal.isZero() || tarifaDecimal.isNegative()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `impuestos[${impIdx}].tarifa debe ser un decimal positivo mayor que cero para código 12 (Cemento, R-ESP-12). Valor recibido: '${tarifa}'.`,
      [
        {
          campo: `impuestos[${impIdx}].tarifa`,
          regla: 'R-ESP-12',
          descripcion: 'Tarifa debe ser > 0 para código 12.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: ESP_REF,
        },
      ],
    );
  }
  const montoRaw = subTotal.toRawDecimal().times(tarifaDecimal.dividedBy(100));
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * Etapa 3a del pipeline de línea: cálculo de impuestos específicos verificados.
 *
 * Fórmulas verificadas (Anexo 1 v4.4):
 * - `03` Combustibles (pág. 43): CantidadUnidadMedida × ImpuestoUnidad. R-ESP-03.
 *   CantidadUnidadMedida = total de litros gravados en la transacción (no litros/unidad).
 *   No integra BaseImponible (pág. 37).
 * - `05` Bebidas sin alcohol (pág. 43): Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo). R-ESP-05A.
 *   Integra BaseImponible (pág. 37).
 * - `05` Jabones de tocador (pág. 43): Cantidad × VolumenUnidadConsumo × ImpuestoUnidad. R-ESP-05B.
 *   Integra BaseImponible (pág. 37).
 * - `06` Tabaco (pág. 44): Cantidad × CantidadUnidadMedida × ImpuestoUnidad. R-ESP-06.
 *   No integra BaseImponible (pág. 37).
 * - `12` Cemento (pág. 44): SubTotal × (Tarifa / 100). R-ESP-12.
 *   Integra BaseImponible (pág. 37).
 *
 * Impuestos bloqueados (permanecen en NormativeGuard):
 * - `02` (Selectivo de Consumo): PENDIENTE — AMB-02.
 * - `04` (Bebidas Alcohólicas): CONFLICTIVA — AMB-01.
 * - `99` (Otros): PENDIENTE — R-ESP-99.
 *
 * Integración con BaseImponible (R-BAS-02):
 * Los impuestos con `addsToIvaBaseImponible = true` (05, 12) suman al SubTotal para
 * conformar la BaseImponible del IVA (pág. 37). Los códigos 03 y 06 no integran
 * BaseImponible pero sí integran ImpuestoNeto y MontoTotalLinea.
 *
 * @param tipoDocumento Tipo de comprobante.
 * @param numeroLinea Número de línea para mensajes de error.
 * @param cantidad Cantidad de la línea (Decimal 16,3). Requerida para 05 y 06; no usada en 03.
 * @param impuestos Array de impuestos de entrada (puede incluir IVA y específicos).
 * @param subTotal SubTotal calculado en Etapa 2 (requerido por R-ESP-12).
 * @returns Resultados de impuestos específicos y suma para BaseImponible.
 */
export function calcularImpuestosEspecificos(
  tipoDocumento: DocumentType,
  numeroLinea: number,
  cantidad: string | null | undefined,
  impuestos: readonly TaxInput[] | null | undefined,
  subTotal: DecimalMoney,
): {
  readonly especificosResults: readonly TaxResult[];
  readonly sumaParaBaseImponible: DecimalMoney;
  readonly reglas: readonly string[];
} {
  if (!impuestos || impuestos.length === 0) {
    return {
      especificosResults: [],
      sumaParaBaseImponible: DecimalMoney.ZERO,
      reglas: [],
    };
  }

  const especificosResults: TaxResult[] = [];
  const reglas = new Set<string>();
  let sumaRaw = new FiscalDecimal(0);

  for (let i = 0; i < impuestos.length; i++) {
    const imp = impuestos[i];
    if (imp === undefined) continue;

    const codigo = imp.codigo;
    if (codigo === undefined || codigo === null) continue;

    // Solo procesar impuestos específicos verificados en este incremento
    if (codigo !== '03' && codigo !== '05' && codigo !== '06' && codigo !== '12') continue;

    const taxMeta = TAX_CODE_CATALOG[codigo];

    // Verificar que el tipo de comprobante no esté prohibido
    if (taxMeta.forbiddenDocumentTypes.includes(tipoDocumento)) {
      throw new DomainError(
        'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El código de impuesto '${codigo}' (${taxMeta.description}) no está permitido en '${tipoDocumento}'.`,
        [
          {
            numeroLinea,
            campo: `impuestos[${i}].codigo`,
            regla: `R-ESP-${codigo}`,
            descripcion: `Código '${codigo}' prohibido en '${tipoDocumento}'.`,
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: taxMeta.normativeReference,
          },
        ],
      );
    }

    let monto: DecimalMoney;
    let reglaId: string;

    if (codigo === '03') {
      // R-ESP-03: CantidadUnidadMedida × ImpuestoUnidad
      // CantidadUnidadMedida = total de litros gravados (no litros/unidad de empaque).
      const cantUm03 = imp.datosImpuestoEspecifico?.cantidadUnidadMedida;
      const impUnit03 = imp.datosImpuestoEspecifico?.impuestoUnidad;
      if (!cantUm03 || !impUnit03) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '03' requiere 'datosImpuestoEspecifico.cantidadUnidadMedida' e 'datosImpuestoEspecifico.impuestoUnidad' (R-ESP-03, pág. 43).`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].datosImpuestoEspecifico`,
              regla: 'R-ESP-03',
              descripcion:
                'Campos requeridos para código 03: cantidadUnidadMedida (total litros gravados) e impuestoUnidad.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      monto = calcularEsp03(numeroLinea, i, cantUm03, impUnit03);
      reglaId = 'R-ESP-03';
    } else if (codigo === '05') {
      // R-ESP-05A / R-ESP-05B: requiere tipoProductoEspecifico
      const tipo = imp.tipoProductoEspecifico ?? undefined;

      if (!tipo) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '05' requiere 'tipoProductoEspecifico' con valor 'BEBIDA_SIN_ALCOHOL' o 'JABON_TOCADOR' para seleccionar la fórmula correcta (R-ESP-05A/05B, pág. 43).`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].tipoProductoEspecifico`,
              regla: 'R-ESP-05',
              descripcion: 'tipoProductoEspecifico es obligatorio para código 05.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }

      if (!cantidad) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: 'cantidad' es requerida para calcular el impuesto código '05' (R-ESP-05, pág. 43).`,
          [
            {
              numeroLinea,
              campo: 'cantidad',
              regla: 'R-ESP-05',
              descripcion: 'Cantidad de la línea requerida para las fórmulas de código 05.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }

      const datos05 = imp.datosImpuestoEspecifico;
      if (tipo === 'BEBIDA_SIN_ALCOHOL') {
        const cantUm05 = datos05?.cantidadUnidadMedida;
        const vol05 = datos05?.volumenUnidadConsumo;
        const impUnit05 = datos05?.impuestoUnidad;
        if (!cantUm05 || !vol05 || !impUnit05) {
          throw new DomainError(
            'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
            `Línea ${numeroLinea}: Código '05' (bebida) requiere 'cantidadUnidadMedida', 'volumenUnidadConsumo' e 'impuestoUnidad' en 'datosImpuestoEspecifico' (R-ESP-05A, pág. 43).`,
            [
              {
                numeroLinea,
                campo: `impuestos[${i}].datosImpuestoEspecifico`,
                regla: 'R-ESP-05A',
                descripcion: 'Campos requeridos para código 05 bebida.',
                estadoNormativo: 'VERIFICADA',
                referenciaNormativa: taxMeta.normativeReference,
              },
            ],
          );
        }
        monto = calcularEsp05Bebida(numeroLinea, i, cantidad, cantUm05, vol05, impUnit05);
        reglaId = 'R-ESP-05A';
      } else {
        // JABON_TOCADOR
        const vol05j = datos05?.volumenUnidadConsumo;
        const impUnit05j = datos05?.impuestoUnidad;
        if (!vol05j || !impUnit05j) {
          throw new DomainError(
            'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
            `Línea ${numeroLinea}: Código '05' (jabón) requiere 'volumenUnidadConsumo' e 'impuestoUnidad' en 'datosImpuestoEspecifico' (R-ESP-05B, pág. 43).`,
            [
              {
                numeroLinea,
                campo: `impuestos[${i}].datosImpuestoEspecifico`,
                regla: 'R-ESP-05B',
                descripcion: 'Campos requeridos para código 05 jabón.',
                estadoNormativo: 'VERIFICADA',
                referenciaNormativa: taxMeta.normativeReference,
              },
            ],
          );
        }
        monto = calcularEsp05Jabon(numeroLinea, i, cantidad, vol05j, impUnit05j);
        reglaId = 'R-ESP-05B';
      }
    } else if (codigo === '06') {
      // R-ESP-06: Cantidad × CantidadUnidadMedida × ImpuestoUnidad
      const cantUm06 = imp.datosImpuestoEspecifico?.cantidadUnidadMedida;
      const impUnit06 = imp.datosImpuestoEspecifico?.impuestoUnidad;
      if (!cantUm06 || !impUnit06) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '06' requiere 'datosImpuestoEspecifico.cantidadUnidadMedida' e 'datosImpuestoEspecifico.impuestoUnidad' (R-ESP-06, pág. 44).`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].datosImpuestoEspecifico`,
              regla: 'R-ESP-06',
              descripcion:
                'Campos requeridos para código 06: cantidadUnidadMedida e impuestoUnidad.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      if (!cantidad) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: 'cantidad' es requerida para calcular el impuesto código '06' (R-ESP-06, pág. 44).`,
          [
            {
              numeroLinea,
              campo: 'cantidad',
              regla: 'R-ESP-06',
              descripcion:
                'Cantidad de la línea requerida para Cantidad × CantidadUnidadMedida × ImpuestoUnidad.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      monto = calcularEsp06(numeroLinea, i, cantidad, cantUm06, impUnit06);
      reglaId = 'R-ESP-06';
    } else {
      // codigo === '12': R-ESP-12: SubTotal × (Tarifa / 100)
      if (!imp.tarifa) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '12' requiere el campo 'tarifa' (Decimal 4,2, pág. 38–39 del Anexo 1 v4.4).`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].tarifa`,
              regla: 'R-ESP-12',
              descripcion: 'Tarifa es obligatoria para código 12 (Cemento).',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      monto = calcularEsp12(numeroLinea, i, imp.tarifa, subTotal);
      reglaId = 'R-ESP-12';
    }

    especificosResults.push({
      codigo,
      codigoTarifaIVA: null,
      monto,
      esAsumidoPorEmisor: false,
    });

    if (taxMeta.addsToIvaBaseImponible) {
      sumaRaw = sumaRaw.plus(monto.toRawDecimal());
    }

    reglas.add(reglaId);
  }

  const sumaParaBaseImponible = DecimalMoney.fromCheckpoint(sumaRaw, 'STAGE_4_BASE_IMPONIBLE');

  return {
    especificosResults,
    sumaParaBaseImponible,
    reglas: [...reglas],
  };
}
