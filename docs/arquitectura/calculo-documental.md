# Cálculo Documental — Fase 2 (`ResumenFactura`)

## Responsabilidad

`DocumentSummaryService.calcularResumen()` agrega los resultados de Fase 1 para producir los totales del `ResumenFactura` del comprobante electrónico.

**Punto de entrada:** `src/application/services/document-summary.service.ts`

---

## Flujo de datos

```
LineCalculationResult[]  (resultados de Fase 1)
        │
        ▼
DocumentSummaryService.calcularResumen(tipoDocumento, lineasCalculadas, lineasConCABYS?, otrosCargos?)
        │
        ├─ Sin lineasConCABYS → modalidad 5A (totales básicos)
        └─ Con lineasConCABYS → modalidad 5B (totales + categorías CAByS)
        │
        ▼
DocumentSummaryResult
```

No hay recálculo de líneas. El servicio solo agrega resultados ya calculados por Fase 1.

---

## Modalidad 5A — Totales básicos (sin CAByS)

Cuando se llama sin `lineasConCABYS`:

| Campo | Fórmula | Condición |
| :--- | :--- | :--- |
| `totalVenta` | Σ MontoTotal (FE/FEE/FEC/TE/NC/ND); Σ MontoTotalLinea (REP) | Siempre |
| `totalDescuentos` | Σ MontoDescuento | Condición 4 en REP |
| `totalVentaNeta` | TotalVenta − TotalDescuentos | Siempre |
| `totalDesgloseImpuesto` | Agrupado por (Codigo, CodigoTarifaIVA) | Siempre |
| `totalImpuesto` | Σ ImpuestoNeto | Condición 4 en REP |
| `totalImpAsumEmisorFabrica` | Σ ImpuestoAsumidoEmisorFabrica | Condición 4 en FEE, FEC, REP |
| `totalComprobante` | TotalVentaNeta + TotalImpuesto (sin OtrosCargos); REP: = TotalVenta | Siempre |
| `categorias` | `undefined` | — |

Compatible con líneas exoneradas.

---

## Modalidad 5B — Totales por categoría CAByS

Cuando se provee `lineasConCABYS`, se calculan adicionalmente los totales por categoría:

| Campo | Descripción |
| :--- | :--- |
| `totalServGravados` | Σ MontoTotal de líneas servicio con IVA > 0% y sin exoneración |
| `totalMercanciasGravadas` | Σ MontoTotal de líneas mercancía con IVA > 0% y sin exoneración |
| `totalServExentos` | Σ MontoTotal de líneas servicio con `CodigoTarifaIVA = "10"` |
| `totalMercanciasExentas` | Σ MontoTotal de líneas mercancía con `CodigoTarifaIVA = "10"` |
| `totalServNoSujeto` | Σ MontoTotal de líneas servicio con `CodigoTarifaIVA ∈ {"01", "11"}` |
| `totalMercNoSujeta` | Σ MontoTotal de líneas mercancía con `CodigoTarifaIVA ∈ {"01", "11"}` |
| `totalGravado` | TotalServGravados + TotalMercanciasGravadas |
| `totalExento` | TotalServExentos + TotalMercanciasExentas |
| `totalNoSujeto` | TotalServNoSujeto + TotalMercNoSujeta |

En la modalidad 5B/5C, `TotalVenta = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto` (fórmula oficial completa del Anexo 1, pág. 52–53). Cuando no hay líneas exoneradas, `TotalExonerado` es `undefined` y no se suma. Si hay líneas exoneradas y la categoría es ambigua (exoneradas + gravadas sin exoneración en la misma categoría), se bloquea con `AMB-5C-01`.

## Modalidad 5D — OtrosCargos

Cuando se provee `otrosCargos` en la entrada:

| Campo | Fórmula | Condición |
| :--- | :--- | :--- |
| `totalOtrosCargos` | Σ MontoCargo | Condición 4 en REP |
| `totalComprobante` | TotalVentaNeta + TotalImpuesto + TotalOtrosCargos | Siempre |

`MontoCargo` es un importe informado por el emisor. El Anexo 1 no define fórmula para calcularlo desde `PorcentajeOC`.

Cuando no se proveen cargos, `totalOtrosCargos = undefined` y `TotalComprobante` se calcula sin cargos (igual que 5A).

---


La clasificación servicio/mercancía se determina por el primer dígito del `codigoCABYS`:

| Primer dígito | Clasificación | Fundamento |
| :--- | :--- | :--- |
| 5, 6, 7, 8, 9 | SERVICIO | Anexo 1 v4.4, págs. 50–52 |
| 0, 1, 2, 3, 4 | MERCANCIA | Anexo 1 v4.4, págs. 50–52 |

La asociación entre líneas y códigos CAByS se hace por `numeroLinea`, no por posición de arreglo.

---

## Bloqueo AMB-5C-01

Cuando se provee `lineasConCABYS` y alguna línea tiene exoneración (`montoExoneracion` presente), el comportamiento depende de la categoría:

- **Bloqueo selectivo**: si una categoría (SERVICIO o MERCANCIA) tiene simultáneamente líneas exoneradas y líneas gravadas sin exoneración, se lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'`.
- **Cálculo habilitado**: si la categoría tiene solo líneas exoneradas (sin gravadas sin exoneración), se calcula `TotalServExonerado` / `TotalMercExonerada` con la fórmula aprobada.

**Bloqueos adicionales en 5C (QA-5C-01 y QA-5C-03):**

- **Denominador cero** (`R-5C-DENOMINADOR-CERO-SVC` / `R-5C-DENOMINADOR-CERO-MER`): cuando `MontoTotal` es tan pequeño que `MontoIVA` se redondea a `0.00000` en Fase 1, el cociente es indefinido. Se lanza error de dominio explícito. Una venta positiva no puede desaparecer silenciosamente del resumen documental.
- **IVA exonerado + específico** (`R-5C-IVA-EXO-ESPECIFICO`): cuando una línea tiene simultáneamente IVA exonerado e impuesto específico (códigos 03, 05, 06, 12), el tratamiento del específico en el cociente de exoneración es una inferencia técnica no cubierta por REQ-MS-7413. Bloqueado en 5C; Fase 1 y modalidad 5A no se afectan.
- **Inconsistencia TotalVentaNeta** (`R-5C-TVENTA-NETA-INCONSISTENTE`, QA-5C-03): cuando el redondeo independiente de los campos de categorías exoneradas produce `TotalVenta > Σ MontoTotal`, la identidad normativa `TotalVentaNeta = TotalVenta − TotalDescuentos` (Anexo 1 v4.4, pág. 53) no se satisface. Detección exacta con Decimal (sin tolerancias). Modalidad 5A no afectada.

**Razón:** La fórmula del Anexo 1 para categorías exoneradas incluye una división cuya escala no está definida:

```
Porcentaje de exoneración = Σ MontoExonerado / Σ MontoImpuesto
TotalServExonerado  = PorcentajeExoneración × MontoTotalVentaServicios
TotalServGravados   = (1 − PorcentajeExoneración) × MontoTotalVentaServicios
```

> Fuente: Anexo 1 v4.4, págs. 50–52. Ver análisis completo en [`normativa/ambiguedades.md — AMB-5C-01`](../normativa/ambiguedades.md).

**Alternativa disponible:** Omitir `lineasConCABYS` y usar la modalidad 5A, que calcula `TotalVenta = Σ MontoTotal` correctamente incluso con líneas exoneradas.

---

## Bloqueo AMB-SIN-IVA-01

Cuando se provee `lineasConCABYS` y alguna línea no tiene impuesto IVA (solo impuestos específicos como código `03`, `06`, etc., o sin impuestos), el servicio lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-SIN-IVA-01'`.

**Razón:** El Anexo 1 v4.4 págs. 50–52 define las categorías de venta exclusivamente para líneas con IVA. No existe categoría para líneas sin IVA. Sin categoría asignada, `TotalVenta` calculado desde categorías quedaría incompleto.

**Alternativa disponible:** Omitir `lineasConCABYS` y usar la modalidad 5A.

---

## Bloqueo AMB-MULTI-IVA-01

Cuando se provee `lineasConCABYS` y alguna línea tiene más de un impuesto IVA (códigos `01`, `07`, `08`), el servicio lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-MULTI-IVA-01'`.

**Razón:** El Anexo 1 v4.4 no define cómo clasificar una línea con dos impuestos IVA distintos en las categorías de 5B. La clasificación sería dependiente del orden del arreglo, produciendo resultados no deterministas.

**Alternativa disponible:** Omitir `lineasConCABYS` y usar la modalidad 5A.

---

## REP con lineasConCABYS

En REP, `categorias` siempre es `undefined` (los campos de categoría son Condición 4 en REP). Proveer `lineasConCABYS` con un REP no produce error pero tampoco genera categorías.

---

## Invariantes garantizadas

```
numeroLinea único en lineasCalculadas                  (todas las modalidades — invariante de contrato interno, INFERIDA)
TotalVentaNeta = TotalVenta − TotalDescuentos          (todos excepto REP — VERIFICADA, Anexo 1 v4.4, pág. 53)
TotalVentaNeta + TotalImpuesto + TotalOtrosCargos = TotalComprobante  (todos excepto REP)
TotalGravado + TotalExento + TotalNoSujeto = TotalVenta  (5B sin exoneradas, sin SIN_IVA, sin multi-IVA)
TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto = TotalVenta  (5C habilitado)
```

Cuando no se proveen `otrosCargos`, `TotalOtrosCargos` es `undefined` y no se suma a `TotalComprobante`.

La calculadora nunca devuelve un `ResumenFactura` con identidades normativas insatisfechas.

**Nota sobre redondeo en 5C (QA-5C-03):** Cuando el redondeo independiente de los campos de categorías exoneradas produce `TotalVenta > Σ MontoTotal`, la identidad normativa `TotalVentaNeta = TotalVenta − TotalDescuentos` (Anexo 1 v4.4, pág. 53) no se satisface. En ese caso el sistema lanza `NormativePendingValidationError` con regla `R-5C-TVENTA-NETA-INCONSISTENTE` y `ambiguityId: 'AMB-5C-01'`. La modalidad 5A no se ve afectada. Ver sección de bloqueos adicionales en 5C.

---

## Límites actuales y funcionalidades pendientes

| Funcionalidad | Estado | Bloqueo |
| :--- | :--- | :--- |
| Categorías exoneradas (`TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`) | ✅ Implementado parcialmente (5C) | AMB-5C-01 (selectivo): bloqueado cuando una categoría tiene líneas exoneradas y gravadas sin exoneración simultáneamente; bloqueado cuando denominador=0 (QA-5C-01-B); bloqueado cuando IVA exonerado + específico (QA-5C-01-C); bloqueado cuando redondeo produce inconsistencia TotalVentaNeta (`R-5C-TVENTA-NETA-INCONSISTENTE`, QA-5C-03) |
| Líneas SIN_IVA con `lineasConCABYS` | 🔒 Bloqueado | AMB-SIN-IVA-01: sin categoría normativa para líneas sin IVA en 5B |
| Múltiples IVA por línea con `lineasConCABYS` | 🔒 Bloqueado | AMB-MULTI-IVA-01: clasificación no determinista |
| `TotalOtrosCargos` | ✅ Implementado (5D) | — |
| `TotalIVADevuelto` | 🔒 Bloqueado | AMB-5D-01: fórmula verificada; requiere catálogo de CAByS de servicios médicos (no listado en el Anexo 1) y `montoPagadoTarjeta` como entrada |

---

## Ubicación del código

| Componente | Archivo |
| :--- | :--- |
| Punto de entrada público | `src/application/services/document-summary.service.ts` |
| Orquestador del agregador | `src/domain/document-summary/document-summary-calculator.ts` |
| Totales por categoría CAByS | `src/domain/document-summary/document-summary-categories.ts` |
| Tipos de resultado | `src/domain/document-summary/document-summary.types.ts` |
| Clasificación CAByS | `src/domain/catalogs/cabys-classification.ts` |

Las pruebas están en `tests/unit/application/document-summary.test.ts`, `tests/unit/application/document-summary-5b.test.ts` y `tests/unit/application/document-summary-5d.test.ts`.

---

## Navegación

- [Contrato completo de DocumentSummaryService](../contratos/servicios-calculo.md#2-documentsummaryservice)
- [Ambigüedad AMB-5C-01](../normativa/ambiguedades.md)
- [Historial de Fase 2](../historial/fase-2.md)
