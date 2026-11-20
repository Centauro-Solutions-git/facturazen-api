# Cálculo por Línea — Pipeline de Fase 1

## Responsabilidad

`LineCalculationService.calcularLineas()` calcula todos los importes de cada `LineaDetalle` de un comprobante electrónico. Soporta los 7 tipos de comprobante: `FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`.

**Punto de entrada:** `src/application/services/line-calculation.service.ts`

---

## Entradas y salidas

**Entrada:** payload sin tipar con `tipoDocumento` y arreglo de `lineas`.

**Salida:** `readonly LineCalculationResult[]` — un resultado por línea, en el mismo orden.

Cada `LineCalculationResult` contiene:

| Campo | Tipo | Condición |
| :--- | :--- | :--- |
| `numeroLinea` | `number` | Siempre |
| `tipoDocumento` | `DocumentType` | Siempre |
| `montoTotal` | `DecimalMoney` | Siempre |
| `descuentos` | `DiscountResult[]` | Siempre (vacío si no hay) |
| `subTotal` | `DecimalMoney` | Siempre |
| `baseImponible` | `DecimalMoney` | Condición 4 en FEE y REP |
| `impuestos` | `TaxResult[]` | Siempre (vacío si no hay) |
| `impuestoAsumidoEmisorFabrica` | `DecimalMoney` | Condición 4 en FEE, FEC, REP |
| `impuestoNeto` | `DecimalMoney` | Condición 4 en FEE |
| `montoTotalLinea` | `DecimalMoney` | Siempre |
| `reglasAplicadas` | `string[]` | Siempre — trazabilidad normativa |

Los campos con Condición 4 se omiten del resultado (`undefined`), nunca se devuelven como `null`.

---

## Capas de validación previas al pipeline

Antes de invocar `calcularLinea()`, el servicio ejecuta tres capas en orden:

1. **Zod** — validación estructural del payload (tipos, rangos, formatos)
2. **`validateDocumentConditions`** — verifica que los campos enviados sean compatibles con el `tipoDocumento` (Condición 1/2/3/4 del Anexo 1)
3. **`NormativeGuard.assertAllRulesVerified`** — bloquea cualquier escenario `CONFLICTIVA` o `PENDIENTE`

Si cualquier capa falla, se lanza una excepción y no se produce ningún resultado parcial.

---

## Pipeline DAG — orden de etapas

El pipeline es un grafo acíclico dirigido (DAG) de 6 etapas secuenciales. Cada etapa recibe el estado acumulado de las anteriores:

```
Entrada: LineCalculationInput
    │
    ▼
Etapa 1 — MontoTotal
  FE/FEE/…: MontoTotal = Cantidad × PrecioUnitario  (R-LIN-01)
  REP:       MontoTotal = montoTotal de entrada       (R-LIN-02)
    │
    ▼
Etapa 2 — Descuentos y SubTotal
  SubTotal = MontoTotal − Σ Descuentos               (R-LIN-03)
  Descuentos aplicados en cascada (hasta 5)
    │
    ▼
Etapa 3a — Impuestos Específicos (03, 05, 06, 12)
  Calculados sobre SubTotal o Cantidad según código
    │
    ▼
Etapa 3b — BaseImponible
  BaseImponible = SubTotal + Σ(específicos que integran)  (R-BAS-01/02)
  Condición 4 en FEE y REP
    │
    ▼
Etapa 4 — IVA (01, 07, 08)
  IVA 01:  BaseImponible × (Tarifa / 100)            (R-IVA-03)
  IVA 07:  BaseImponibleEspecial × (Tarifa / 100)    (R-IVA-07)
  IVA 08:  SubTotal × FactorCalculoIVA               (R-IVA-08)
  REP:     SubTotal × (Tarifa / 100)                 (R-IVA-06)
    │
    ▼
Etapa 6 — Exoneraciones (R-EXO-01)
  MontoExoneracion = BaseImponible × (TarifaExonerada / 100)
  Solo para IVA 01 estándar e IVA 07
    │
    ▼
Etapa 5 — Totales de línea
  ImpuestoNeto = Σ montos no asumidos por emisor      (R-NET-01)
  MontoTotalLinea = SubTotal + ImpuestoNeto            (R-TOT-01)
    │
    ▼
Salida: LineCalculationResult
```

> La numeración de etapas en el código refleja el orden de implementación histórico (etapa 6 antes de etapa 5). El orden de ejecución es el descrito arriba.

---

## Impuestos específicos

| Código | Producto | Fórmula | Integra BaseImponible |
| :--- | :--- | :--- | :--- |
| `03` | Combustibles | `CantidadUnidadMedida × ImpuestoUnidad` | No |
| `05A` | Bebidas sin alcohol | `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)` | Sí |
| `05B` | Jabones de tocador | `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | Sí |
| `06` | Tabaco | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | No |
| `12` | Cemento | `SubTotal × (Tarifa / 100)` | Sí |

Los códigos `02` (Selectivo de consumo) y `04` (Bebidas alcohólicas) están bloqueados por la Guardia Normativa (AMB-01, AMB-02).

---

## Exoneraciones

La exoneración reduce el IVA efectivo a pagar:

```
MontoExoneracion = BaseImponible × (TarifaExonerada / 100)
ImpuestoNeto     = MontoIVA − MontoExoneracion
```

Habilitada para IVA `01` estándar e IVA `07`. Bloqueada en FEE y REP, y para IVA `08`, regalías o impuestos específicos (AMB-05).

---

## Caso especial REP

En `REP` (Recibo Electrónico de Pago):

- `montoTotal` de entrada es el monto **sin impuestos** (pág. 35 del Anexo 1).
- `Cantidad`, `PrecioUnitario`, `descuentos` y `BaseImponible` son Condición 4.
- El IVA se calcula como `SubTotal × (Tarifa / 100)` (R-IVA-06).
- `MontoTotalLinea = SubTotal + ImpuestoNeto` incluye el IVA calculado.

---

## Política de redondeo

Toda aritmética usa `FiscalDecimal` (decimal.js, 40 dígitos de precisión). El redondeo `ROUND_HALF_UP` a 5 decimales se aplica únicamente en los checkpoints oficiales al cierre de cada etapa. No se redondea en operaciones intermedias.

---

## Validaciones y bloqueos normativos

Los escenarios bloqueados por la Guardia Normativa lanzan `NormativePendingValidationError` con código `NORMATIVE_RULE_PENDING_VALIDATION`. Ver el catálogo completo en [`docs/normativa/ambiguedades.md`](../normativa/ambiguedades.md).

Las fórmulas verificadas con su fundamento normativo están en [`docs/normativa/matriz-reglas.md`](../normativa/matriz-reglas.md).

---

## Ubicación del código

| Componente | Archivo |
| :--- | :--- |
| Punto de entrada público | `src/application/services/line-calculation.service.ts` |
| Orquestador del pipeline | `src/domain/pipeline/line-calculator.ts` |
| Etapa 1 — MontoTotal | `src/domain/pipeline/stages/stage1-monto-total.ts` |
| Etapa 2 — Descuentos | `src/domain/pipeline/stages/stage2-descuentos.ts` |
| Etapa 3a — Específicos | `src/domain/pipeline/stages/stage3-impuestos-especificos.ts` |
| Etapa 3b — BaseImponible | `src/domain/pipeline/stages/stage3-base-imponible.ts` |
| Etapa 4 — IVA | `src/domain/pipeline/stages/stage4-iva.ts` |
| Etapa 6 — Exoneraciones | `src/domain/pipeline/stages/stage6-exoneracion.ts` |
| Etapa 5 — Totales | `src/domain/pipeline/stages/stage5-totales.ts` |
| Tipos de resultado | `src/domain/pipeline/line-calculation.types.ts` |
| Guardia Normativa | `src/domain/rules/normative-guard.ts` |
| Validador de condiciones | `src/domain/rules/document-condition-validator.ts` |

Las pruebas de integración por escenario tributario están en `tests/unit/application/`. Las pruebas unitarias por etapa están en `tests/unit/pipeline/`.
