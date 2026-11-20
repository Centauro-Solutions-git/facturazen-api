# Historial Técnico — Fase 2

Reportes de implementación de los Incrementos 5A y 5B, incluyendo la auditoría de invariantes post-5B.

> Este documento es de solo lectura. No modifiques retrospectivamente los resultados históricos ni las decisiones tomadas.

---

## Incremento 5A — Totales Documentales Básicos (ResumenFactura)

### Verificación normativa

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno
```

### Corrección normativa aplicada

La implementación inicial usaba `TotalVenta = Σ MontoTotalLinea` para todos los tipos de comprobante. Esta fórmula es incorrecta para FE/FEE/FEC/TE/NC/ND porque `MontoTotalLinea = SubTotal + ImpuestoNeto`, lo que incluye impuestos en el total de venta.

El Anexo 1 (pág. 52–53) define `TotalVenta` como la suma de categorías de venta (gravado + exento + exonerado + no sujeto), que son valores sin impuestos. La excepción `Σ MontoTotalLinea` aplica únicamente a REP.

### Fórmulas definitivas

| Campo | Fórmula | Estado | Fundamento |
| :--- | :--- | :--- | :--- |
| `TotalVenta` (FE/FEE/FEC/TE/NC/ND) | Σ MontoTotal | INFERIDA (aprobada) | Venta bruta antes de descuentos e impuestos |
| `TotalVenta` (REP) | Σ MontoTotalLinea | VERIFICADA | Pág. 52–53: excepción explícita |
| `TotalDescuentos` | Σ MontoDescuento | VERIFICADA | Pág. 53. Condición 4 en REP |
| `TotalVentaNeta` | Σ SubTotal | VERIFICADA | Pág. 53. Calculado como Σ SubTotal para evitar redondeo intermedio |
| `TotalDesgloseImpuesto` | Σ ImpuestoNeto por (Codigo, CodigoTarifaIVA) | VERIFICADA | Págs. 53–54 |
| `TotalImpuesto` | Σ ImpuestoNeto | VERIFICADA | Pág. 54. Condición 4 en REP |
| `TotalImpAsumEmisorFabrica` | Σ ImpuestoAsumidoEmisorFabrica | VERIFICADA | Pág. 54. Condición 4 en FEE, FEC, REP |
| `TotalComprobante` | TotalVentaNeta + TotalImpuesto | VERIFICADA | Pág. 56. REP: = TotalVenta |

### Verificación semántica de REP

| Campo | Pág. | Texto literal | Valor para montoTotal=56500, IVA 13% |
| :--- | :--- | :--- | :--- |
| `MontoTotal` (entrada) | 35 | *"monto a pagar sobre el bien o servicio originalmente facturado sin incluir impuestos"* | 56500.00000 |
| `SubTotal` | 36 | *"corresponderá al monto del pago a registrar para el cálculo del IVA respectivo"* | 56500.00000 |
| `Monto` IVA | 42 | *"En el Recibo Electrónico de Pago, se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Subtotal'"* | 7345.00000 |
| `MontoTotalLinea` | 47 | *"Es la sumatoria de los campos 'Subtotal' e 'Impuesto Neto'"* | 63845.00000 |
| `TotalVenta` (REP) | 52–53 | *"se obtiene de la suma de los montos totales de las líneas de detalle"* | 63845.00000 |

### Invariantes verificadas

- `TotalVenta` no incluye impuestos: `TotalVenta < TotalComprobante` cuando hay impuestos.
- `TotalVentaNeta = TotalVenta − TotalDescuentos` (algebraicamente).
- `TotalVentaNeta + TotalImpuesto = TotalComprobante`.

### Verificación de calidad

- Pruebas: 555 pruebas, 100% pass. 97.29% Stmts, 94.21% Branch, 100% Funcs, 98.22% Lines.

---

## Incremento 5B — Clasificación CAByS y Totales por Categoría

### Verificación normativa

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno
```

### Decisión arquitectónica

`codigoCABYS` NO se propaga en `LineCalculationResult`. La clasificación servicio/mercancía pertenece a la agregación documental de Fase 2. El contrato usa registros vinculados explícitamente (`LineaConCABYS`) en lugar de arreglos paralelos por posición.

### Evidencia normativa de clasificación CAByS

| Campo | Pág. | Texto literal | Estado |
| :--- | :--- | :--- | :--- |
| `TotalServGravados` | 50 | *"códigos que empiecen con: 5,6,7,8,9 del CAByS y que este gravado con IVA"* | VERIFICADA |
| `TotalMercanciasGravadas` | 51 | *"códigos que empiecen con: 0,1,2,3,4 del CAByS y que este gravado con IVA"* | VERIFICADA |
| `TotalServExentos` | 51 | *"códigos que empiecen con: 5,6,7,8,9 del CAByS y que estén exentos de IVA"* | VERIFICADA |
| `TotalMercanciasExentas` | 52 | *"códigos que empiecen con: 0,1,2,3,4 del CAByS y que este exento de IVA"* | VERIFICADA |
| `TotalServNoSujeto` | 51 | *"códigos que empiecen con: 5,6,7,8,9 del CAByS y que este no sujeto de IVA"* | VERIFICADA |
| `TotalMercNoSujeta` | 52 | *"códigos que empiecen con: 0,1,2,3,4 del CAByS y que este no sujeto de IVA"* | VERIFICADA |
| `TotalGravado` | 52 | *"Se obtiene de la suma de los campos 'total servicios gravados con IVA' mas 'total de mercancías gravadas con IVA'."* | VERIFICADA |
| `TotalExento` | 52 | *"Se obtiene de la suma de los campos 'total servicios exentos de IVA' mas 'total de mercancías exentas de IVA'."* | VERIFICADA |
| `TotalNoSujeto` | 52 | *"Se obtiene de la suma de los campos 'Total servicios No Sujetos de IVA' mas 'Total mercancías No Sujetas de IVA'."* | VERIFICADA |
| `TotalVenta` (5B) | 52–53 | *"Se obtiene de la sumatoria de los campos 'total gravado', 'total exento', 'Total Exonerado' y 'Total No Sujeto'."* En 5B sin TotalExonerado (AMB-5C-01): TotalGravado + TotalExento + TotalNoSujeto. | VERIFICADA |

### Campos pospuestos (AMB-5C-01)

| Campo | Razón |
| :--- | :--- |
| `TotalServExonerado` | Fórmula con división: `(1 - ΣMontoExonerado/ΣMontoImpuesto) × MontoTotalServicio`. Escala del cociente intermedio no definida. |
| `TotalMercExonerada` | Misma razón. |
| `TotalExonerado` | Derivado de los dos anteriores. |

### Verificación de calidad

- Pruebas: 643 pruebas, 100% pass. 97.30% Stmts, 94.07% Branch, 100% Funcs, 98.33% Lines.

---

## Auditoría de Invariantes — Incremento 5B (post-entrega)

### Verificación normativa

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno
```

### Defecto confirmado y corregido

**Defecto:** Cuando una línea tenía exoneración y se proveían `lineasConCABYS`, la calculadora clasificaba la línea como `EXONERADA` y no la acumulaba en ninguna categoría. Esto producía:

- `TotalVenta = 0` (o menor que el real) porque la venta exonerada no aparecía en ninguna categoría.
- `TotalVentaNeta = Σ SubTotal` (correcto, calculado independientemente).
- `TotalVentaNeta > TotalVenta` — invariante algebraica rota.
- `TotalComprobante` permanecía correcto (calculado desde `TotalVentaNeta + TotalImpuesto`).

**Causa raíz:** La fórmula oficial (pág. 52–53) exige `TotalVenta = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto`. Sin `TotalExonerado` implementado (AMB-5C-01), la fórmula 5B no puede producir `TotalVenta` correcto cuando hay líneas exoneradas.

**Corrección aplicada:** `calcularTotalesCategorias` detecta líneas con `montoExoneracion` presente y lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'` antes de ejecutar la agregación.

### Invariantes verificadas tras la corrección

| Invariante | 5A (sin CAByS) | 5B (con CAByS, sin exoneradas) | 5B (con exoneradas) |
| :--- | :--- | :--- | :--- |
| `TotalVentaNeta = TotalVenta − TotalDescuentos` | ✅ | ✅ | — (rechazado) |
| `TotalVentaNeta + TotalImpuesto = TotalComprobante` | ✅ | ✅ | — (rechazado) |
| `TotalGravado + TotalExento + TotalNoSujeto = TotalVenta` | N/A | ✅ | — (rechazado) |
| Asociación por `numeroLinea` (no por posición) | N/A | ✅ | N/A |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/types/normative-status.ts` | `ambiguityId` extendido con `'AMB-5C-01'` |
| `src/domain/document-summary/document-summary-categories.ts` | `hayLineasExoneradas()` + bloqueo AMB-5C-01 |
| `tests/unit/application/document-summary-5b.test.ts` | Suite 11 reemplazada; suites 20–26 agregadas |

### Verificación de calidad — Auditoría 5B

- Build: exitoso.
- Typecheck: exitoso.
- Lint: exitoso.
- Formato: exitoso.
- Pruebas: 683 pruebas, 100% pass. 97.20% Stmts, 93.71% Branch, 100% Funcs, 98.34% Lines.

---

## Análisis Normativo del Incremento 5C (2026-11-22)

**Resultado:** AMB-5C-01 permanece bloqueado. No se implementó código productivo.

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Hallazgos del análisis

El análisis del texto literal de las páginas 50–52 del Anexo 1 v4.4 identificó **dos ambigüedades materiales** en la fórmula de categorías exoneradas, no una sola como se registró en 5B:

**Ambigüedad 1 — Nivel de agregación del porcentaje de exoneración:**

El texto de pág. 51 dice *"Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto)"* sin especificar si la suma incluye solo las líneas de la categoría (servicios) o todas las líneas del comprobante. En documentos mixtos (servicios y mercancías ambos exonerados con distintos porcentajes), las dos interpretaciones producen diferencias de hasta ±1025 en `TotalServExonerado`.

Ejemplo verificado numéricamente:
- Servicio: montoTotal=100000, monto IVA=13000, montoExoneracion=5000 (exo 5%)
- Mercancía: montoTotal=200000, monto IVA=26000, montoExoneracion=10400 (exo 8%)
- Interpretación A (por categoría): TotalServExonerado = 38461.53846
- Interpretación B (global): TotalServExonerado = 39487.17949
- Diferencia: 1025.64103

**Ambigüedad 2 — Escala del cociente intermedio:**

El cociente `Σ MontoExonerado / Σ MontoImpuesto` no es un campo monetario ni una tarifa. El Anexo 1 no especifica su escala. Ejemplo con 5000/13000:
- Sin redondeo: TotalServExonerado = 38461.53846
- Redondeado a 5 dec: TotalServExonerado = 38462.00000 (diferencia: 0.46154)
- Redondeado a 4 dec: TotalServExonerado = 38460.00000 (diferencia: 1.53846)
- Redondeado a 2 dec: TotalServExonerado = 38000.00000 (diferencia: 461.53846)

### Invariante algebraica verificada

Independientemente de la interpretación, se cumple:
```
TotalServGravados + TotalServExonerado = MontoTotalVentaServicios
```
Esta invariante se cumple con cualquier escala del cociente, siempre que se use el mismo cociente para ambos campos de la misma categoría.

### Decisión

AMB-5C-01 permanece bloqueado. Se requiere confirmación de Hacienda sobre:
1. Si el porcentaje se calcula por categoría o globalmente.
2. La escala del cociente intermedio.

Alternativamente: un comprobante XML real aceptado con líneas de servicio y mercancía ambas exoneradas.

El registro completo de AMB-5C-01 fue actualizado en `docs/normativa/ambiguedades.md`.
