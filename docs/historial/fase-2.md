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

---

## Spike de Validación Normativa 5C (2026-11-22)

**Resultado:** AMB-5C-01 permanece bloqueado. No se implementó código productivo.

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Hallazgos del spike

#### Corrección de nomenclatura en el ejemplo existente

El ejemplo anterior describía la mercancía como "exo 8%" con `montoExo=10400`. Verificación numérica:

- `10400 / 200000 = 5.2%` de MontoTotal → no es 8 puntos de tarifa.
- `10400 / 26000 = 0.4` → 40% del IVA exonerado, equivalente a `TarifaExonerada=5.2`.
- Si `TarifaExonerada=8`: `MontoExo = 200000 × 8/100 = 16000` (no 10400).

Los valores numéricos del ejemplo eran internamente consistentes (la diferencia de ±1025 es correcta para `montoExo=10400`). Solo la etiqueta "exo 8%" era imprecisa. El ejemplo se conserva con la descripción corregida a `TarifaExonerada=5.2`.

#### Análisis semántico de la Ambigüedad 1

Lectura comparada de los cuatro campos afectados:

| Campo | Multiplicando (texto literal) | Sumando del cociente |
| :--- | :--- | :--- |
| `TotalServExonerado` | "monto total **del servicio**" | "Suma de los montos exonerados / Suma de los montos de impuesto" |
| `TotalServGravados` | "monto total de la venta **de servicios**" | ídem |
| `TotalMercExonerada` | "monto total de la venta **de mercancías**" | ídem |
| `TotalMercGravadas` | "monto total de la venta **de mercancías**" | ídem |

El multiplicando está calificado por categoría en los cuatro campos. Si el porcentaje fuera global, el multiplicando sería "monto total de la venta" sin calificador. La coherencia semántica apunta a Interpretación A (por categoría), pero el texto del cociente no lo establece explícitamente.

#### Análisis de la Ambigüedad 2

La pág. 14 define la política de redondeo para campos numéricos del comprobante. El cociente es un valor intermedio de cálculo, no un campo del XML. La opción técnicamente preferible es no redondear el cociente y aplicar `ROUND_HALF_UP` a 5 decimales solo al resultado final. Esto minimiza el error acumulado y es coherente con la práctica estándar de aritmética decimal de precisión.

#### Evaluación de las ambigüedades

| Ambigüedad | ¿Resoluble por inferencia? | Riesgo si se implementa sin confirmación |
| :--- | :--- | :--- |
| 1 — Nivel de agregación | No — inferencia fuerte, no certeza normativa | Hacienda rechaza el comprobante si el porcentaje es incorrecto |
| 2 — Escala del cociente | Parcialmente — "sin redondeo" es la opción más conservadora | Diferencia de hasta 0.46 (r5) a 461 (r2) en el campo final |

#### Disponibilidad de sandbox y XML de prueba

- XSD oficiales: bloqueados (HTTP 403 desde CloudFront/Cloudflare, registrado en `docs/normativa/fuentes.md`).
- XML de prueba aceptados: no disponibles en el repositorio.
- Sandbox de Hacienda: no configurado en el proyecto.
- Credenciales ATV: no presentes en el repositorio.

Para ejecutar validación empírica se requiere: acceso autorizado al portal ATV o al ambiente de pruebas de Hacienda, y un comprobante con líneas de servicio y mercancía ambas exoneradas con distintos porcentajes de tarifa.

### Decisión

AMB-5C-01 permanece bloqueado. La Ambigüedad 1 no puede resolverse por inferencia sin riesgo tributario. La Ambigüedad 2 tiene una respuesta técnicamente preferible pero requiere confirmación para garantizar que Hacienda no aplique redondeo al cociente.

El registro completo de AMB-5C-01 fue actualizado en `docs/normativa/ambiguedades.md` con: texto literal del PDF para los cuatro campos, fórmula derivada, corrección de nomenclatura del ejemplo, análisis semántico de la Ambigüedad 1, tabla de impacto de escala para la Ambigüedad 2, invariante algebraica, denominador cero y evaluación comparativa.

---

## Corrección del Análisis de Equivalencia 5C (2026-11-22)

**Resultado:** Corrección de un error en la recomendación del spike anterior. AMB-5C-01 permanece bloqueado. No se modificó código productivo.

### Error corregido

El spike anterior afirmaba que los documentos con exoneración en una sola categoría no presentan ambigüedad de agregación. Esto es incorrecto.

**Contraejemplo verificado:**

- Servicio: montoTotal=100000, IVA=13000, exo=5000
- Mercancía: montoTotal=100000, IVA=13000, exo=0 (no exonerada)

| Interpretación | `TotalServExonerado` | Diferencia |
| :--- | :--- | :--- |
| A (por categoría): pct = 5000/13000 | 38461.53846 | — |
| B (global): pct = 5000/26000 | 19230.76923 | −19230.76923 |

La diferencia existe porque en Interpretación B el denominador incluye el IVA de la mercancía (13000), aunque la mercancía no tenga exoneración.

### Condición de equivalencia derivada algebraicamente

Las interpretaciones A y B producen el mismo resultado si y solo si:

```
Σ MontoExonerado(servicios) / Σ MontoImpuesto(servicios)
  =
Σ MontoExonerado(mercancías) / Σ MontoImpuesto(mercancías)
```

Los únicos casos donde esto se garantiza sin verificación empírica son:

1. El documento tiene líneas de una sola categoría (sin líneas de la otra con IVA).
2. Exoneración total en ambas categorías (cociente = 1 en ambas).
3. Mismo cociente efectivo en ambas categorías (condición no verificable a priori sin conocer los valores).

### Impacto en la recomendación

La recomendación de implementación parcial del spike anterior (habilitar documentos con una sola categoría exonerada) era incorrecta. La ambigüedad se activa en cualquier documento con líneas de IVA en ambas categorías con cocientes efectivos distintos, incluyendo el caso de una sola categoría exonerada.

El único subconjunto implementable sin confirmación externa es el de documentos con una única categoría en el documento (sin líneas de la otra categoría con IVA en absoluto). Este subconjunto es demasiado restrictivo para ser útil en producción.

**Recomendación definitiva:** mantener AMB-5C-01 completamente bloqueado hasta confirmación de Hacienda o XML empírico discriminante.

### Documentación actualizada

- `docs/normativa/ambiguedades.md`: sección AMB-5C-01 actualizada con condición de equivalencia algebraica, tabla de casos divergentes verificados numéricamente, corrección de la afirmación sobre una sola categoría exonerada.
- `docs/plan-implementacion.md`: decisiones previas y descripción de Ambigüedad 1 actualizadas.
- `docs/estado-proyecto.md`: próximos pasos actualizados.
