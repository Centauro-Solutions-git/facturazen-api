import type { DocumentType } from '../../catalogs/document-types.js';
import { DomainError } from '../../errors/domain.error.js';
import { DecimalMoney, DecimalQuantity } from '../../value-objects/decimal-values.js';
import type { LineCalculationInput } from '../line-calculation.types.js';

/**
 * Tipos de comprobante donde MontoTotal = Cantidad × PrecioUnitario (R-LIN-01).
 * REP usa R-LIN-02 (MontoTotal recibido directamente).
 */
const STANDARD_MONTO_TOTAL_DOCS: readonly DocumentType[] = ['FE', 'FEE', 'FEC', 'TE', 'NC', 'ND'];

const R_LIN_01_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [27, 35],
  sectionOrNote: 'Sección 4.2 — MontoTotal = Cantidad × PrecioUnitario (págs. 27 y 35)',
  status: 'VERIFICADA' as const,
});

const R_LIN_02_REF = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf' as const,
  pages: [27, 35, 36],
  sectionOrNote:
    'Sección 4.2 — REP: Cantidad (4), PrecioUnitario (4) y Descuento (4) son Inexistentes; MontoTotal = SubTotal recibido (págs. 27, 35 y 36)',
  status: 'VERIFICADA' as const,
});

/**
 * Etapa 1 del pipeline de línea.
 *
 * R-LIN-01 (FE, FEE, FEC, TE, NC, ND):
 *   MontoTotal = round₅(Cantidad × PrecioUnitario)
 *   Fundamento: Anexo 1 v4.4, págs. 27 y 35.
 *
 * R-LIN-02 (REP):
 *   MontoTotal = montoTotalREP recibido directamente (> 0).
 *   Cantidad, PrecioUnitario y Descuento son Condición 4 (Inexistente) en REP.
 *   Fundamento: Anexo 1 v4.4, págs. 27, 35 y 36.
 *
 * @returns MontoTotal redondeado a 5 decimales (STAGE_1_MONTO_TOTAL).
 */
export function calcularMontoTotal(input: LineCalculationInput): {
  readonly montoTotal: DecimalMoney;
  readonly regla: string;
} {
  const { tipoDocumento, numeroLinea } = input;

  if (tipoDocumento === 'REP') {
    // R-LIN-02: REP recibe MontoTotal directamente
    if (!input.montoTotalREP) {
      throw new DomainError(
        'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: En REP el campo 'montoTotalREP' es obligatorio (R-LIN-02).`,
        [
          {
            numeroLinea,
            campo: 'montoTotalREP',
            regla: 'R-LIN-02',
            descripcion: 'MontoTotal es obligatorio en REP y debe ser mayor que cero.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_LIN_02_REF,
          },
        ],
      );
    }

    // Validar que no se envíen campos Condición 4 en REP
    if (input.cantidad) {
      throw new DomainError(
        'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El campo 'cantidad' tiene Condición 4 (Inexistente) en REP (R-LIN-02).`,
        [
          {
            numeroLinea,
            campo: 'cantidad',
            regla: 'R-LIN-02 / CONDICION_4_REP',
            descripcion: 'Cantidad es Condición 4 (Inexistente) en REP.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_LIN_02_REF,
          },
        ],
      );
    }

    if (input.precioUnitario) {
      throw new DomainError(
        'FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE',
        `Línea ${numeroLinea}: El campo 'precioUnitario' tiene Condición 4 (Inexistente) en REP (R-LIN-02).`,
        [
          {
            numeroLinea,
            campo: 'precioUnitario',
            regla: 'R-LIN-02 / CONDICION_4_REP',
            descripcion: 'PrecioUnitario es Condición 4 (Inexistente) en REP.',
            estadoNormativo: 'VERIFICADA',
            referenciaNormativa: R_LIN_02_REF,
          },
        ],
      );
    }

    const montoTotal = DecimalMoney.of(input.montoTotalREP, 'montoTotal', { allowZero: false });
    return { montoTotal, regla: 'R-LIN-02' };
  }

  // R-LIN-01: FE, FEE, FEC, TE, NC, ND
  if (!STANDARD_MONTO_TOTAL_DOCS.includes(tipoDocumento)) {
    throw new DomainError(
      'INVALID_DOCUMENT_TYPE',
      `Línea ${numeroLinea}: tipoDocumento '${tipoDocumento}' no reconocido en Etapa 1.`,
      [
        {
          numeroLinea,
          campo: 'tipoDocumento',
          regla: 'R-LIN-01',
          descripcion: `tipoDocumento '${tipoDocumento}' no soportado en Etapa 1.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_LIN_01_REF,
        },
      ],
    );
  }

  if (!input.cantidad) {
    throw new DomainError(
      'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
      `Línea ${numeroLinea}: El campo 'cantidad' es obligatorio en ${tipoDocumento} (R-LIN-01).`,
      [
        {
          numeroLinea,
          campo: 'cantidad',
          regla: 'R-LIN-01',
          descripcion: `'cantidad' es Condición 1 (Obligatorio) en ${tipoDocumento}.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_LIN_01_REF,
        },
      ],
    );
  }

  if (!input.precioUnitario) {
    throw new DomainError(
      'MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE',
      `Línea ${numeroLinea}: El campo 'precioUnitario' es obligatorio en ${tipoDocumento} (R-LIN-01).`,
      [
        {
          numeroLinea,
          campo: 'precioUnitario',
          regla: 'R-LIN-01',
          descripcion: `'precioUnitario' es Condición 1 (Obligatorio) en ${tipoDocumento}.`,
          estadoNormativo: 'VERIFICADA',
          referenciaNormativa: R_LIN_01_REF,
        },
      ],
    );
  }

  const cantidad = DecimalQuantity.of(input.cantidad, 'cantidad');
  const precioUnitario = DecimalMoney.of(input.precioUnitario, 'precioUnitario', {
    allowZero: false,
  });

  const montoTotal = precioUnitario.multiplyAndRoundAt(
    cantidad,
    'STAGE_1_MONTO_TOTAL',
    'STAGE_1_MONTO_TOTAL',
  );

  return { montoTotal, regla: 'R-LIN-01' };
}
