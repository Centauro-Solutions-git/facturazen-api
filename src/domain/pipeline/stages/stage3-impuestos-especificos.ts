import type { DocumentType } from '../../catalogs/document-types.js';
import { TAX_CODE_CATALOG } from '../../catalogs/tax-codes.js';
import { DomainError } from '../../errors/domain.error.js';
import { DecimalMoney, DecimalQuantity, DecimalRate } from '../../value-objects/decimal-values.js';
import { FiscalDecimal } from '../../value-objects/rounding-policy.js';
import type { TaxInput, TaxResult } from '../line-calculation.types.js';

/**
 * Referencia normativa compartida para impuestos específicos (págs. 37–44).
 */
const ESP_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [37, 39, 40, 43, 44, 71],
  sectionOrNote: 'Sección 4.2 — Impuesto > DatosImpuestoEspecifico (págs. 39–44); Nota 8 (pág. 71)',
  status: 'VERIFICADA' as const,
});

/**
 * R-ESP-03 / R-ESP-06: Fórmula para Combustibles (03) y Tabaco (06).
 *
 * Monto = round₅(CantidadUnidadMedida × ImpuestoUnidad)
 *
 * Fundamento:
 * - Código 03 (Combustibles): Anexo 1 v4.4, pág. 43.
 * - Código 06 (Tabaco): Anexo 1 v4.4, pág. 44.
 */
function calcularEsp03o06(
  _numeroLinea: number,
  impIdx: number,
  _codigo: '03' | '06',
  cantidadUnidadMedida: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cantidad = DecimalQuantity.of(
    cantidadUnidadMedida,
    `impuestos[${impIdx}].datosImpuestoEspecifico.cantidadUnidadMedida`,
  );
  const tarifa = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );

  const montoRaw = cantidad.toRawDecimal().times(tarifa.toRawDecimal());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-05: Fórmula para Bebidas sin alcohol y jabones de tocador (05).
 *
 * Monto = round₅((CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad)
 *
 * Fundamento: Anexo 1 v4.4, pág. 43.
 *
 * Nota sobre VolumenUnidadConsumo:
 * Definido como Decimal 4,2 en pág. 40 (máx. 2 decimales). Se valida que sea > 0
 * para evitar división por cero. No se usa DecimalRate porque ese Value Object
 * está reservado para tarifas porcentuales (0–99.99).
 */
function calcularEsp05(
  numeroLinea: number,
  impIdx: number,
  cantidadUnidadMedida: string,
  volumenUnidadConsumo: string,
  impuestoUnidad: string,
): DecimalMoney {
  const cantidad = DecimalQuantity.of(
    cantidadUnidadMedida,
    `impuestos[${impIdx}].datosImpuestoEspecifico.cantidadUnidadMedida`,
  );
  const tarifa = DecimalMoney.of(
    impuestoUnidad,
    `impuestos[${impIdx}].datosImpuestoEspecifico.impuestoUnidad`,
    { allowZero: false },
  );

  const volumen = new FiscalDecimal(volumenUnidadConsumo);
  if (!volumen.isFinite() || volumen.isZero() || volumen.isNegative()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `Línea ${numeroLinea}: 'datosImpuestoEspecifico.volumenUnidadConsumo' debe ser un decimal positivo mayor que cero (código 05, R-ESP-05). Valor recibido: '${volumenUnidadConsumo}'.`,
      [
        {
          numeroLinea,
          campo: `impuestos[${impIdx}].datosImpuestoEspecifico.volumenUnidadConsumo`,
          regla: 'R-ESP-05',
          descripcion: 'VolumenUnidadConsumo debe ser > 0 para evitar división por cero.',
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: ESP_REF,
        },
      ],
    );
  }

  // (CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad
  const montoRaw = cantidad.toRawDecimal().dividedBy(volumen).times(tarifa.toRawDecimal());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * R-ESP-12: Fórmula para Cemento (12).
 *
 * Monto = round₅(SubTotal × (Tarifa / 100))
 *
 * Fundamento: Anexo 1 v4.4, pág. 44.
 *
 * Nota: `Tarifa` se lee del campo `tarifa` del nodo Impuesto (pág. 38–39),
 * no de DatosImpuestoEspecifico. El código 12 no requiere DatosImpuestoEspecifico.
 */
function calcularEsp12(
  _numeroLinea: number,
  impIdx: number,
  tarifa: string,
  subTotal: DecimalMoney,
): DecimalMoney {
  const tarifaRate = DecimalRate.of(tarifa, `impuestos[${impIdx}].tarifa`, { allowZero: false });
  const montoRaw = subTotal.toRawDecimal().times(tarifaRate.asUnitFraction());
  return DecimalMoney.fromCheckpoint(montoRaw, 'STAGE_3_IMPUESTO_ESPECIFICO');
}

/**
 * Etapa 3a del pipeline de línea: cálculo de impuestos específicos verificados.
 *
 * Impuestos soportados en el Incremento 3.1:
 * - `03` (Combustibles): CantidadUnidadMedida × ImpuestoUnidad (pág. 43). R-ESP-03.
 * - `05` (Bebidas sin alcohol / Jabones): (CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad (pág. 43). R-ESP-05.
 * - `06` (Tabaco): CantidadUnidadMedida × ImpuestoUnidad (pág. 44). R-ESP-06.
 * - `12` (Cemento): SubTotal × (Tarifa / 100) (pág. 44). R-ESP-12.
 *
 * Impuestos bloqueados (permanecen en NormativeGuard):
 * - `02` (Selectivo de Consumo): PENDIENTE — AMB-02.
 * - `04` (Bebidas Alcohólicas): CONFLICTIVA — AMB-01.
 * - `99` (Otros): PENDIENTE — R-ESP-99.
 *
 * Integración con BaseImponible (R-BAS-02):
 * Los impuestos con `addsToIvaBaseImponible = true` suman al SubTotal para
 * conformar la BaseImponible del IVA (pág. 37). Esta suma se realiza en
 * `calcularBaseImponible` (Etapa 3b) usando `sumaImpuestosEspecificos`.
 *
 * @param tipoDocumento Tipo de comprobante.
 * @param numeroLinea Número de línea para mensajes de error.
 * @param impuestos Array de impuestos de entrada (puede incluir IVA y específicos).
 * @param subTotal SubTotal calculado en Etapa 2 (requerido por R-ESP-12).
 * @returns Resultados de impuestos específicos y suma para BaseImponible.
 */
export function calcularImpuestosEspecificos(
  tipoDocumento: DocumentType,
  numeroLinea: number,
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

    if (codigo === '03' || codigo === '06') {
      // R-ESP-03 / R-ESP-06: CantidadUnidadMedida × ImpuestoUnidad
      const datos = imp.datosImpuestoEspecifico;
      if (!datos?.cantidadUnidadMedida || !datos.impuestoUnidad) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '${codigo}' requiere 'datosImpuestoEspecifico.cantidadUnidadMedida' e 'datosImpuestoEspecifico.impuestoUnidad'.`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].datosImpuestoEspecifico`,
              regla: codigo === '03' ? 'R-ESP-03' : 'R-ESP-06',
              descripcion: `Campos requeridos para código '${codigo}': cantidadUnidadMedida e impuestoUnidad.`,
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      monto = calcularEsp03o06(
        numeroLinea,
        i,
        codigo,
        datos.cantidadUnidadMedida,
        datos.impuestoUnidad,
      );
      reglaId = codigo === '03' ? 'R-ESP-03' : 'R-ESP-06';
    } else if (codigo === '05') {
      // R-ESP-05: (CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad
      const datos = imp.datosImpuestoEspecifico;
      if (!datos?.cantidadUnidadMedida || !datos.volumenUnidadConsumo || !datos.impuestoUnidad) {
        throw new DomainError(
          'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
          `Línea ${numeroLinea}: El código de impuesto '05' requiere 'datosImpuestoEspecifico.cantidadUnidadMedida', 'datosImpuestoEspecifico.volumenUnidadConsumo' e 'datosImpuestoEspecifico.impuestoUnidad'.`,
          [
            {
              numeroLinea,
              campo: `impuestos[${i}].datosImpuestoEspecifico`,
              regla: 'R-ESP-05',
              descripcion:
                'Campos requeridos para código 05: cantidadUnidadMedida, volumenUnidadConsumo e impuestoUnidad.',
              estadoNormativo: 'VERIFICADA',
              referenciaNormativa: taxMeta.normativeReference,
            },
          ],
        );
      }
      monto = calcularEsp05(
        numeroLinea,
        i,
        datos.cantidadUnidadMedida,
        datos.volumenUnidadConsumo,
        datos.impuestoUnidad,
      );
      reglaId = 'R-ESP-05';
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
