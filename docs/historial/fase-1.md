# Historial Técnico — Fase 1

Reportes de implementación de los Incrementos 1, 2, 3.1 y 3.2 (A–D).

> Este documento es de solo lectura. No modifiques retrospectivamente los resultados históricos ni las decisiones tomadas.

---

## Incremento 1 — Cimiento Técnico, Aritmética Decimal, Catálogos v4.4 y Guardia Normativa

### Alcance implementado

1. Configuración de `package.json`, `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), Vitest, ESLint, Prettier, Zod y `decimal.js`.
2. `RoundingPolicy` y Value Objects decimales (`DecimalMoney`, `DecimalQuantity`, `DecimalRate`, `DecimalFactorIVA`) con redondeo `ROUND_HALF_UP`.
3. Catálogos normativos: tipos de comprobante y matriz de condiciones, Nota 5, Nota 8, Nota 8.1, Nota 9, Nota 10, Nota 20, Nota 21.
4. `validateDocumentConditions` y `NormativeGuard`, desacoplados de HTTP.

### Verificación de calidad

- Build: exitoso.
- Typecheck: exitoso.
- Lint: exitoso.
- Pruebas: 20 pruebas en 3 archivos, 98.45% Stmts.

---

## Incremento 2 — Pipeline Base de Línea

### Alcance implementado

- Etapa 1 (R-LIN-01): `MontoTotal = Cantidad × PrecioUnitario`.
- Etapa 2 (R-DES-01, R-DES-02): descuentos acumulativos en cascada, regalías/bonificaciones.
- Etapa 3 (R-BAS-01): `BaseImponible = SubTotal`.
- Etapa 4 (R-IVA-03 a R-IVA-06): IVA General (`01`) con todas las tarifas verificadas. REP recibe monto directamente.
- Etapa 5 (R-ASU-01, R-NET-01, R-TOT-01): `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto`, `MontoTotalLinea`.
- Orquestador DAG (`line-calculator.ts`).

### Correcciones aplicadas durante el incremento

| Corrección | Descripción |
| :--- | :--- |
| `Impuesto.Codigo` en REP | Condición 1 (no 4) cuando el nodo Impuesto está presente (pág. 37). |
| `CodigoTarifaIVA` y `Tarifa` en REP | Condición 2 (no 4) en el XML (pág. 38). Son parámetros internos de cálculo para R-IVA-06. |
| Flujo REP de extremo a extremo | `montoTotal` como campo de entrada explícito (R-LIN-02). `precioUnitario` es Condición 4 en REP. |
| `forbiddenDocumentTypes` código `01` | IVA no está prohibido en REP; el nodo Impuesto es Condición 2. |

### Verificación de calidad

- Pruebas: 216 pruebas, 100% pass. 97.33% Stmts, 92.52% Branch, 97.94% Lines.

---

## Auditoría de Contrato (pre-Incremento 3.1)

### Decisión

`facturazen-api` es una calculadora tributaria, no una API de emisión. `condicionVenta` e `informacionReferencia` son `XML_ONLY` y se eliminaron del contrato de entrada.

### Campos reclasificados

| Campo | Clasificación | Acción |
| :--- | :--- | :--- |
| `condicionVenta` | XML_ONLY | Eliminado del contrato de la calculadora |
| `informacionReferencia` | XML_ONLY | Eliminado del contrato de la calculadora |
| `codigoCABYS` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — fallback R-IVA-02 (no activo) |
| `unidadMedida` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — validación semántica futura |
| `naturalezaDescuento` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — selector de tratamiento futuro |

Los catálogos `condicion-venta.ts` y `reference-info.ts` permanecen exportados desde `src/index.ts` para uso del servicio de emisión.

### Verificación de calidad

- Pruebas: 319 pruebas, 100% pass. 97.80% Stmts, 94.19% Branch, 98.76% Lines.

---

## Incremento 3.1 — Impuestos Específicos Verificados

### Correcciones normativas aplicadas

| # | Campo / Regla | Implementación anterior | Implementación corregida | Referencia |
| :--- | :--- | :--- | :--- | :--- |
| 1 | R-ESP-03 fórmula | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | `CantidadUnidadMedida × ImpuestoUnidad` | Pág. 43 |
| 2 | R-ESP-05 fórmula | Una sola fórmula | R-ESP-05A bebidas: `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)`. R-ESP-05B jabones: `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | Pág. 43 |
| 3 | R-ESP-06 fórmula | `CantidadUnidadMedida × ImpuestoUnidad` | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | Pág. 44 |
| 4 | `addsToIvaBaseImponible` código 03 | `true` | `false` — pág. 37 lista explícitamente 02, 04, 05, 12 | Pág. 37 |
| 5 | `addsToIvaBaseImponible` código 06 | `true` | `false` | Pág. 37 |
| 6 | Distinción bebidas/jabones | No implementada | `tipoProductoEspecifico` obligatorio para código 05 | Pág. 43 |
| 7 | `VolumenUnidadConsumo` | Decimal(4,2) | Decimal(7,2) | Pág. 41 |

### Fórmulas verificadas

| Regla | Código | Fórmula | Integra BaseImponible |
| :--- | :--- | :--- | :--- |
| R-ESP-03 | Combustibles | `CantidadUnidadMedida × ImpuestoUnidad` | No |
| R-ESP-05A | Bebidas sin alcohol | `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)` | Sí |
| R-ESP-05B | Jabones de tocador | `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | Sí |
| R-ESP-06 | Tabaco | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | No |
| R-ESP-12 | Cemento | `SubTotal × (Tarifa / 100)` | Sí |
| R-BAS-02 | BaseImponible con específicos | `SubTotal + Σ(ImpuestosEspecíficos)` | — |

### Verificación de calidad

- Pruebas: 335 pruebas, 100% pass. 97.75% Stmts, 94.57% Branch, 98.65% Lines.

---

## Incremento 3.2A — IVA en FEE

### Hallazgo normativo

La fórmula general del IVA (pág. 42) usa `BaseImponible` como base. En `FEE`, `BaseImponible` es Condición 4. La pág. 42 establece excepción explícita solo para REP. No existe excepción explícita para FEE.

### Reclasificación aplicada

| Escenario | Clasificación anterior | Clasificación correcta | Acción |
| :--- | :--- | :--- | :--- |
| FEE + IVA tarifa positiva | VERIFICADA | INFERIDA (AMB-FEE-01) | Bloqueado |
| FEE + IVA tarifa 0% | VERIFICADA | VERIFICADA | Sin cambio |
| FEE + IVA exento (código 10) | VERIFICADA | VERIFICADA | Sin cambio |

### Verificación de calidad

- Pruebas: 372 pruebas, 100% pass. 97.79% Stmts, 93.67% Branch, 97.63% Lines.

---

## Incremento 3.2B — Exoneraciones Verificadas (R-EXO-01)

### Fórmulas implementadas

| Regla | Fórmula | Referencia |
| :--- | :--- | :--- |
| R-EXO-01 | `MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100))` | Pág. 46 |
| R-EXO-01 (restricción) | `MontoExoneracion ≤ Monto` | Pág. 46 |
| R-NET-01 (actualizado) | `ImpuestoNeto = Σ(Monto_i − MontoExoneracion_i)` para impuestos no asumidos | Pág. 47 |

### Escenarios bloqueados

- Exoneración en regalías/bonificaciones (AMB-05 Escenario 4)
- Exoneración en bienes usados código 08 (AMB-05 Escenario 3)
- Exoneración en impuestos específicos (AMB-05 Escenario 5)
- Exoneración en FEE (Condición 4, pág. 44)
- Exoneración en REP (Condición 4, pág. 44)

### Verificación de calidad

- Pruebas: 398 pruebas, 100% pass. 97.74% Stmts, 94.64% Branch, 98.74% Lines.

---

## Incremento 3.2C — IVA de Cálculo Especial (R-IVA-07)

### Fórmulas implementadas

| Regla | Fórmula | Referencia |
| :--- | :--- | :--- |
| R-IVA-07 | `Monto = round₅(BaseImponible_editada × (Tarifa / 100))` | Pág. 42 |
| R-BAS-02 (editable) | `BaseImponible = baseImponibleEspecial` (provista por cliente, > 0) | Pág. 37 |

### Hallazgo de auditoría: `ivaCobradoFabrica='01'`

El pipeline calcula `Monto` sobre `BaseImponible` editable (correcto), pero `stage4-iva.ts` no recibe `ivaCobradoFabrica` y no puede marcar `esAsumidoPorEmisor=true`. El IVA iría a `ImpuestoNeto` en lugar de `ImpuestoAsumidoEmisorFabrica`. **Defecto bloqueado** en `NormativeGuard` con estado `PENDIENTE`.

### Verificación de calidad

- Pruebas: 451 pruebas, 100% pass. 97.34% Stmts, 94.60% Branch, 98.28% Lines.

---

## Incremento 3.2D — IVA Régimen de Bienes Usados (R-IVA-08)

### Fórmula implementada

`Monto₀₈ = round₅(SubTotal × FactorCalculoIVA)`

### Hallazgo normativo: referencia incorrecta en catálogo

El catálogo `tax-codes.ts` referenciaba "Nota 8 llamada 25" para justificar la prohibición del código 08 en FEE. En v4.4, la llamada 25 corresponde a arrendamiento financiero (pág. 82), no a restricción de código 08 en FEE. La restricción se mantiene conservadoramente porque `ImpuestoNeto` es Condición 4 en FEE (análogo a AMB-FEE-01). La referencia fue corregida.

### Corrección normativa: `FactorCalculoIVA` en FEE y REP

| Campo | Condición anterior (incorrecta) | Condición correcta | Fuente |
| :--- | :--- | :--- | :--- |
| `impuesto.factorCalculoIVA` en FEE | 4 (Inexistente) | 2 (Condicional) | Pág. 39: Condición 2 en todos los comprobantes |
| `impuesto.factorCalculoIVA` en REP | 4 (Inexistente) | 2 (Condicional) | Pág. 39: Condición 2 en todos los comprobantes |

El bloqueo de código 08 en FEE y REP se gestiona mediante `forbiddenDocumentTypes` en el catálogo, no mediante Condición 4.

### Ambigüedades registradas

| Escenario | Identificador | Razón |
| :--- | :--- | :--- |
| Código 08 en FEE | AMB-FEE-08 | `ImpuestoNeto` Condición 4 en FEE; monto calculado no fluye a totales |
| Código 08 en REP | AMB-REP-08 | Fórmula de IVA en REP definida como `SubTotal × Tarifa`; sin excepción para factor |

### Verificación de calidad

- Pruebas: 483 pruebas, 100% pass. 97.38% Stmts, 94.67% Branch, 98.31% Lines.

---

## Verificación normativa (todas las sesiones de Fase 1)

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno en todas las sesiones
```
