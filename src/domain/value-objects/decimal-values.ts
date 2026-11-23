import { DomainError } from '../errors/domain.error.js';
import type { NormativeReference } from '../types/normative-status.js';
import {
  FiscalDecimal,
  type FiscalDecimalInstance,
  OFFICIAL_DECIMAL_SCALES,
  type OfficialDecimalScale,
  type RoundingCheckpoint,
  RoundingPolicy,
} from './rounding-policy.js';

/**
 * Expresión regular estricta para validar representaciones decimales sin notación científica,
 * sin espacios y sin caracteres espurios.
 */
const STRICT_DECIMAL_PATTERN = /^-?\d+(?:\.\d+)?$/;

export interface BoundedDecimalRules {
  readonly fieldName: string;
  readonly maxIntegerDigits: number;
  readonly maxFractionDigits: OfficialDecimalScale;
  readonly allowZero: boolean;
  readonly allowNegative: boolean;
  readonly maxValue?: string;
  readonly normativeReference: NormativeReference;
}

/**
 * Función interna de validación y construcción de un `FiscalDecimal` con restricciones
 * estrictas de dígitos enteros, escala decimal y signos conforme al Anexo 1 v4.4.
 *
 * Nota crítica de diseño:
 * No se admiten valores de tipo `number` en constructores monetarios para impedir
 * errores silenciosos de coma flotante binaria IEEE 754 antes de entrar al dominio.
 * Toda entrada externa debe ingresar como `string` decimal exacto (o instancia `FiscalDecimal`).
 */
function parseAndValidateDecimal(
  rawInput: string | FiscalDecimalInstance,
  rules: BoundedDecimalRules,
): FiscalDecimalInstance {
  let normalizedString: string;
  let decimalValue: FiscalDecimalInstance;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!STRICT_DECIMAL_PATTERN.test(trimmed)) {
      throw new DomainError(
        'INVALID_DECIMAL_FORMAT',
        `El campo '${rules.fieldName}' contiene un formato decimal inválido ('${rawInput}'). Debe ser una cadena numérica decimal exacta sin notación científica.`,
        [
          {
            campo: rules.fieldName,
            regla: 'FORMATO_DECIMAL_ESTRICTO',
            descripcion: `Formato inválido '${rawInput}'.`,
            estadoNormativo: rules.normativeReference.status,
            referenciaNormativa: rules.normativeReference,
          },
        ],
      );
    }
    normalizedString = trimmed;
    decimalValue = new FiscalDecimal(trimmed);
  } else if (rawInput instanceof FiscalDecimal) {
    if (!rawInput.isFinite()) {
      throw new DomainError(
        'INVALID_DECIMAL_FORMAT',
        `El campo '${rules.fieldName}' debe ser un número decimal finito.`,
        [
          {
            campo: rules.fieldName,
            regla: 'FORMATO_DECIMAL_ESTRICTO',
            descripcion: 'Valor decimal no finito (NaN o Infinity).',
            estadoNormativo: rules.normativeReference.status,
            referenciaNormativa: rules.normativeReference,
          },
        ],
      );
    }
    decimalValue = rawInput;
    normalizedString = rawInput.toFixed();
  } else {
    throw new DomainError(
      'INVALID_DECIMAL_FORMAT',
      `El campo '${rules.fieldName}' no admite tipos primitivos de punto flotante binario.`,
      [
        {
          campo: rules.fieldName,
          regla: 'PROHIBICION_IEEE_754',
          descripcion: 'Se rechazó un tipo no decimal exacto.',
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  if (!rules.allowNegative && decimalValue.isNegative()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `El campo '${rules.fieldName}' no admite valores negativos ('${normalizedString}').`,
      [
        {
          campo: rules.fieldName,
          regla: 'RANGO_NO_NEGATIVO',
          descripcion: `El valor '${normalizedString}' es negativo.`,
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  if (!rules.allowZero && decimalValue.isZero()) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `El campo '${rules.fieldName}' debe ser estrictamente mayor que cero.`,
      [
        {
          campo: rules.fieldName,
          regla: 'RANGO_MAYOR_A_CERO',
          descripcion: `El valor de '${rules.fieldName}' no puede ser cero.`,
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  if (rules.maxValue !== undefined && decimalValue.greaterThan(new FiscalDecimal(rules.maxValue))) {
    throw new DomainError(
      'DECIMAL_OUT_OF_RANGE',
      `El campo '${rules.fieldName}' ('${normalizedString}') supera el valor máximo permitido de ${rules.maxValue}.`,
      [
        {
          campo: rules.fieldName,
          regla: 'RANGO_MAXIMO_PERMITIDO',
          descripcion: `El valor '${normalizedString}' supera el límite máximo '${rules.maxValue}'.`,
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  const unsigned = normalizedString.startsWith('-') ? normalizedString.slice(1) : normalizedString;
  const parts = unsigned.split('.');
  const integerPartRaw = parts[0] ?? '0';
  const fractionPartRaw = parts[1] ?? '';

  const integerPartNormalized = integerPartRaw.replace(/^0+(?=\d)/, '');
  const integerDigitsCount = integerPartNormalized === '0' ? 1 : integerPartNormalized.length;

  if (integerDigitsCount > rules.maxIntegerDigits) {
    throw new DomainError(
      'DECIMAL_PRECISION_EXCEEDED',
      `El campo '${rules.fieldName}' ('${normalizedString}') tiene ${integerDigitsCount} dígitos enteros y excede el máximo de ${rules.maxIntegerDigits} permitidos por Hacienda v4.4.`,
      [
        {
          campo: rules.fieldName,
          regla: 'LIMITE_DIGITOS_ENTEROS_HACIENDA',
          descripcion: `Máximo ${rules.maxIntegerDigits} dígitos enteros permitidos; recibidos ${integerDigitsCount}.`,
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  if (fractionPartRaw.length > rules.maxFractionDigits) {
    throw new DomainError(
      'DECIMAL_PRECISION_EXCEEDED',
      `El campo '${rules.fieldName}' ('${normalizedString}') tiene ${fractionPartRaw.length} decimales y excede la escala máxima de ${rules.maxFractionDigits} decimales permitida por Hacienda v4.4.`,
      [
        {
          campo: rules.fieldName,
          regla: 'LIMITE_ESCALA_DECIMAL_HACIENDA',
          descripcion: `Máximo ${rules.maxFractionDigits} decimales permitidos; recibidos ${fractionPartRaw.length}.`,
          estadoNormativo: rules.normativeReference.status,
          referenciaNormativa: rules.normativeReference,
        },
      ],
    );
  }

  return decimalValue;
}

const MONETARY_REFERENCE: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [34, 35, 37, 41, 45, 46],
  sectionOrNote:
    'Sección 4.2 — Tipo DecimalDineroType (18 dígitos totales: 13 enteros y 5 decimales)',
  status: 'VERIFICADA',
});

const QUANTITY_REFERENCE: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [33, 39],
  sectionOrNote:
    'Sección 4.2 — Cantidad / CantidadUnidadMedida (16 dígitos totales: 13 enteros y 3 decimales)',
  status: 'VERIFICADA',
});

const RATE_REFERENCE: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [38, 45],
  sectionOrNote:
    'Sección 4.2 — Tarifa y TarifaExonerada (4 dígitos totales: 2 enteros y 2 decimales)',
  status: 'VERIFICADA',
});

const FACTOR_IVA_REFERENCE: NormativeReference = Object.freeze({
  document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
  pages: [39],
  sectionOrNote:
    'Sección 4.2 — FactorCalculoIVA para Bienes Usados (5 dígitos: 1 entero y 4 decimales)',
  status: 'VERIFICADA',
});

/**
 * Value Object inmutable para importes monetarios oficiales de Hacienda (`DecimalDineroType`):
 * hasta 13 dígitos enteros y 5 posiciones decimales exactas.
 *
 * Proporciona operaciones aritméticas puras y métodos explícitos para aplicar el redondeo
 * únicamente en los puntos de control oficiales (`RoundingCheckpoint`).
 */
export class DecimalMoney {
  public static readonly ZERO = new DecimalMoney(new FiscalDecimal(0), 'ZERO', true);

  private readonly value: FiscalDecimalInstance;

  private constructor(
    rawInput: string | FiscalDecimalInstance,
    fieldName = 'montoMonetario',
    allowZero = true,
  ) {
    this.value = parseAndValidateDecimal(rawInput, {
      fieldName,
      maxIntegerDigits: 13,
      maxFractionDigits: OFFICIAL_DECIMAL_SCALES.MONETARY,
      allowZero,
      allowNegative: false,
      normativeReference: MONETARY_REFERENCE,
    });
    Object.freeze(this);
  }

  /**
   * Crea un importe monetario validado (hasta 13 enteros y 5 decimales, >= 0).
   */
  public static of(
    rawInput: string,
    fieldName = 'montoMonetario',
    options?: { readonly allowZero?: boolean },
  ): DecimalMoney {
    return new DecimalMoney(rawInput, fieldName, options?.allowZero ?? true);
  }

  /**
   * Crea un `DecimalMoney` aplicando la política de redondeo de un punto de control
   * oficial de Hacienda (`ROUND_HALF_UP` a 5 decimales) sobre un resultado intermedio.
   */
  public static fromCheckpoint(
    intermediateValue: FiscalDecimalInstance,
    checkpoint: RoundingCheckpoint,
    fieldName = checkpoint,
  ): DecimalMoney {
    const rounded = RoundingPolicy.roundAtCheckpoint(intermediateValue, checkpoint);
    return new DecimalMoney(rounded, fieldName, true);
  }

  public add(other: DecimalMoney, fieldName = 'sumaMonetaria'): DecimalMoney {
    return new DecimalMoney(this.value.plus(other.value), fieldName, true);
  }

  public subtract(other: DecimalMoney, fieldName = 'restaMonetaria'): DecimalMoney {
    const diff = this.value.minus(other.value);
    return new DecimalMoney(diff, fieldName, true);
  }

  /**
   * Ejecuta una multiplicación manteniendo toda la precisión intermedia (40 dígitos)
   * y aplica el redondeo oficial de 5 decimales en el `RoundingCheckpoint` indicado.
   */
  public multiplyAndRoundAt(
    multiplier: FiscalDecimalInstance | DecimalQuantity | DecimalRate | DecimalFactorIVA,
    checkpoint: RoundingCheckpoint,
    fieldName = checkpoint,
  ): DecimalMoney {
    const rawMultiplier =
      multiplier instanceof FiscalDecimal ? multiplier : multiplier.toRawDecimal();
    const product = this.value.times(rawMultiplier);
    return DecimalMoney.fromCheckpoint(product, checkpoint, fieldName);
  }

  public isZero(): boolean {
    return this.value.isZero();
  }

  public equals(other: DecimalMoney): boolean {
    return this.value.equals(other.value);
  }

  public greaterThan(other: DecimalMoney): boolean {
    return this.value.greaterThan(other.value);
  }

  public lessThan(other: DecimalMoney): boolean {
    return this.value.lessThan(other.value);
  }

  public greaterThanOrEqualTo(other: DecimalMoney): boolean {
    return this.value.greaterThanOrEqualTo(other.value);
  }

  public toRawDecimal(): FiscalDecimalInstance {
    return this.value;
  }

  /**
   * Devuelve la representación string exacta con 5 posiciones decimales (`"0.00000"`).
   */
  public toFixedString(): string {
    return RoundingPolicy.formatToScale(this.value, OFFICIAL_DECIMAL_SCALES.MONETARY);
  }

  public toJSON(): string {
    return this.toFixedString();
  }
}

/**
 * Value Object inmutable para `CantidadUnidadMedida` en impuestos específicos
 * (códigos 03, 05, 06): Decimal(7,2) — hasta 5 dígitos enteros y 2 decimales.
 *
 * Fundamento: Anexo 1 v4.4, pág. 39 — `DatosImpuestoEspecifico > CantidadUnidadMedida`.
 * Distinto de `DecimalQuantity` (Decimal 16,3) que aplica a `Cantidad` de la línea.
 */
export class DecimalSpecificQuantity {
  private readonly value: FiscalDecimalInstance;

  private static readonly SPECIFIC_QUANTITY_REFERENCE: NormativeReference = Object.freeze({
    document: 'ANEXOS_Y_ESTRUCTURAS_V4.4.pdf',
    pages: [39],
    sectionOrNote:
      'Sección 4.2 — DatosImpuestoEspecifico > CantidadUnidadMedida (Decimal 7,2: hasta 5 enteros y 2 decimales)',
    status: 'VERIFICADA',
  });

  private constructor(rawInput: string, fieldName: string) {
    this.value = parseAndValidateDecimal(rawInput, {
      fieldName,
      maxIntegerDigits: 5,
      maxFractionDigits: OFFICIAL_DECIMAL_SCALES.PERCENTAGE_RATE,
      allowZero: false,
      allowNegative: false,
      normativeReference: DecimalSpecificQuantity.SPECIFIC_QUANTITY_REFERENCE,
    });
    Object.freeze(this);
  }

  public static of(rawInput: string, fieldName = 'cantidadUnidadMedida'): DecimalSpecificQuantity {
    return new DecimalSpecificQuantity(rawInput, fieldName);
  }

  public toRawDecimal(): FiscalDecimalInstance {
    return this.value;
  }

  public toFixedString(): string {
    return RoundingPolicy.formatToScale(this.value, OFFICIAL_DECIMAL_SCALES.PERCENTAGE_RATE);
  }
}

/**
 * Value Object inmutable para cantidades comerciales (`Cantidad` y `CantidadUnidadMedida`):
 * estrictamente mayor que cero, hasta 13 dígitos enteros y 3 posiciones decimales.
 */
export class DecimalQuantity {
  private readonly value: FiscalDecimalInstance;

  private constructor(rawInput: string, fieldName: string) {
    this.value = parseAndValidateDecimal(rawInput, {
      fieldName,
      maxIntegerDigits: 13,
      maxFractionDigits: OFFICIAL_DECIMAL_SCALES.QUANTITY,
      allowZero: false,
      allowNegative: false,
      normativeReference: QUANTITY_REFERENCE,
    });
    Object.freeze(this);
  }

  public static of(rawInput: string, fieldName = 'cantidad'): DecimalQuantity {
    return new DecimalQuantity(rawInput, fieldName);
  }

  public toRawDecimal(): FiscalDecimalInstance {
    return this.value;
  }

  public toFixedString(): string {
    return RoundingPolicy.formatToScale(this.value, OFFICIAL_DECIMAL_SCALES.QUANTITY);
  }
}

/**
 * Value Object inmutable para tarifas porcentuales (`Tarifa` y `TarifaExonerada`):
 * de 0.00 a 99.99 (hasta 2 enteros y 2 decimales).
 */
export class DecimalRate {
  private static readonly ONE_HUNDRED = new FiscalDecimal(100);
  private readonly value: FiscalDecimalInstance;

  private constructor(rawInput: string, fieldName: string, allowZero: boolean) {
    this.value = parseAndValidateDecimal(rawInput, {
      fieldName,
      maxIntegerDigits: 2,
      maxFractionDigits: OFFICIAL_DECIMAL_SCALES.PERCENTAGE_RATE,
      allowZero,
      allowNegative: false,
      normativeReference: RATE_REFERENCE,
    });
    Object.freeze(this);
  }

  public static of(
    rawInput: string,
    fieldName = 'tarifa',
    options?: { readonly allowZero?: boolean },
  ): DecimalRate {
    return new DecimalRate(rawInput, fieldName, options?.allowZero ?? true);
  }

  /**
   * Devuelve el factor unitario exacto (`tarifa / 100`) con precisión extendida
   * para su uso dentro de fórmulas antes del redondeo en el checkpoint.
   */
  public asUnitFraction(): FiscalDecimalInstance {
    return this.value.dividedBy(DecimalRate.ONE_HUNDRED);
  }

  public greaterThan(other: DecimalRate): boolean {
    return this.value.greaterThan(other.value);
  }

  public equals(other: DecimalRate): boolean {
    return this.value.equals(other.value);
  }

  public toRawDecimal(): FiscalDecimalInstance {
    return this.value;
  }

  public toFixedString(): string {
    return RoundingPolicy.formatToScale(this.value, OFFICIAL_DECIMAL_SCALES.PERCENTAGE_RATE);
  }
}

/**
 * Value Object inmutable para `FactorCalculoIVA` en el Régimen Especial de Bienes Usados (`Codigo = "08"`):
 * estrictamente mayor que 0 y menor o igual a 9.9999 (1 entero y 4 decimales, Anexo 1 pág. 39).
 */
export class DecimalFactorIVA {
  private readonly value: FiscalDecimalInstance;

  private constructor(rawInput: string, fieldName: string) {
    this.value = parseAndValidateDecimal(rawInput, {
      fieldName,
      maxIntegerDigits: 1,
      maxFractionDigits: OFFICIAL_DECIMAL_SCALES.FACTOR_IVA,
      allowZero: false,
      allowNegative: false,
      normativeReference: FACTOR_IVA_REFERENCE,
    });
    Object.freeze(this);
  }

  public static of(rawInput: string, fieldName = 'factorCalculoIVA'): DecimalFactorIVA {
    return new DecimalFactorIVA(rawInput, fieldName);
  }

  public toRawDecimal(): FiscalDecimalInstance {
    return this.value;
  }

  public toFixedString(): string {
    return RoundingPolicy.formatToScale(this.value, OFFICIAL_DECIMAL_SCALES.FACTOR_IVA);
  }
}
