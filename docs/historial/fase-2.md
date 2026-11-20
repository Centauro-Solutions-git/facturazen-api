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

---

## Incremento 5D — OtrosCargos y TotalOtrosCargos (2026-11-22)

**Estado:** Completado parcialmente. `TotalOtrosCargos` implementado. `TotalIVADevuelto` bloqueado (AMB-5D-01).

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Evidencia normativa

| Campo | Pág. | Fórmula | Estado |
| :--- | :--- | :--- | :--- |
| `OtrosCargos {0,15}` | 47–49 | Nodo condicional. Condición 4 en REP. | VERIFICADA |
| `MontoCargo` | 49 | Importe informado por el emisor. Debe ser > 0. | VERIFICADA |
| `TotalOtrosCargos` | 54 | Σ MontoCargo | VERIFICADA |
| `TotalComprobante` | 56 | TotalVentaNeta + TotalImpuesto + TotalOtrosCargos | VERIFICADA |
| `TotalIVADevuelto` | 54–55 | Requiere MedioPago y CAByS de servicios de salud | PENDIENTE (AMB-5D-01) |

### Decisión sobre MontoCargo

El Anexo 1 (pág. 49) define `MontoCargo` como «Monto total del cargo» sin fórmula de cálculo. `PorcentajeOC` es informativo/referencial. La API recibe `MontoCargo` como entrada y lo suma para `TotalOtrosCargos`.

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/types/normative-status.ts` | `ambiguityId` extendido con `'AMB-5D-01'` |
| `src/domain/document-summary/document-summary.types.ts` | Tipos `OtrosCargosTipo`, `IdentificacionTercero`, `OtroCargo`; campo `otrosCargos` en `DocumentSummaryInput`; campos `totalOtrosCargos` y `totalIVADevuelto` en `DocumentSummaryResult` |
| `src/domain/document-summary/document-summary-calculator.ts` | `calcularTotalOtrosCargos()`, `calcularTotalComprobante()` actualizado, validación REP, `totalOtrosCargos` y `totalIVADevuelto` en resultado |
| `src/application/services/document-summary.service.ts` | Parámetro `otrosCargos`, esquemas Zod `OtroCargoSchema` e `IdentificacionTerceroSchema` |
| `tests/unit/application/document-summary-5d.test.ts` | 56 pruebas nuevas en 15 suites |

### Verificación de calidad

- Build: exitoso.
- Typecheck: exitoso.
- Lint: exitoso.
- Formato: exitoso.
- Pruebas: 739 pruebas, 100% pass, 25 suites. 97.29% Stmts, 94.02% Branch, 100% Funcs, 98.39% Lines.

---

## Revisión Normativa y Corrección de OtrosCargos (2026-11-22)

**Resultado:** AMB-5D-01 reclasificada. Corrección de validación sin respaldo normativo en `detalle`. 5 pruebas nuevas, 744/744 total.

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Reclasificación de AMB-5D-01

AMB-5D-01 fue registrada como ambigüedad normativa. La revisión del Anexo 1 v4.4 (págs. 54–55, Nota 16) confirma que la fórmula de `TotalIVADevuelto` está completamente definida. El bloqueo no es una ambigüedad sino una **dependencia de catálogo externo**:

| Dependencia | Estado |
| :--- | :--- |
| Fórmula caso simple: `Σ IVA(líneas de salud con tarifa 4%)` | VERIFICADA (pág. 54–55) |
| Fórmula caso mixto: `(montoPagadoTarjeta / TotalVentaNeta) × Σ IVA(salud 4%)` | VERIFICADA (pág. 55, Nota 16) |
| Límite: `TotalIVADevuelto ≤ Σ IVA(salud 4%)` | VERIFICADA (Nota 16) |
| Código de Tarjeta en MedioPago: `TipoMedioPago = "02"` | VERIFICADA (Nota 6, pág. 70) |
| Catálogo de CAByS de servicios médicos | **PENDIENTE** — el Anexo 1 dice «según lo que establezca la norma» sin listar los códigos |

La dependencia bloqueante es el catálogo de CAByS médicos. Sin él no es posible filtrar las líneas aplicables ni validar que el comprobante contiene servicios de salud.

El contrato mínimo requerido para implementar `TotalIVADevuelto` es:
- Nuevo campo `montoPagadoTarjeta?: string` en `DocumentSummaryInput`.
- Catálogo de códigos CAByS de servicios de salud con tarifa al 4%.

### Corrección de validación en `detalle` de OtroCargo

El campo `Detalle` (pág. 49) dice *«Se debe de indicar la descripción del cargo»* sin establecer longitud mínima. La implementación de 5D aplicaba `min(3)` sin respaldo normativo. Corregido a `min(1)` (campo obligatorio no vacío).

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/application/services/document-summary.service.ts` | `detalle: z.string().min(3)` → `min(1)` |
| `src/domain/document-summary/document-summary.types.ts` | Comentario de `detalle` corregido |
| `docs/normativa/ambiguedades.md` | AMB-5D-01 reescrita: fórmula verificada, dependencia bloqueante identificada, contrato mínimo requerido |
| `docs/arquitectura/calculo-documental.md` | Descripción de AMB-5D-01 actualizada, duplicación eliminada |
| `docs/estado-proyecto.md` | Conteos actualizados (744 pruebas), descripción AMB-5D-01 corregida |
| `tests/unit/application/document-summary-5d.test.ts` | Suite 16 agregada (5 pruebas para `detalle` sin mínimo normativo) |

### Verificación de calidad

- Build: exitoso.
- Typecheck: exitoso.
- Lint: exitoso.
- Formato: exitoso.
- Pruebas: 744 pruebas, 100% pass, 25 suites. 97.29% Stmts, 94.02% Branch, 100% Funcs, 98.39% Lines.

---

## Spike Normativo AMB-5D-01: Catálogo CAByS de Servicios Médicos (2026-11-20)

**Resultado:** AMB-5D-01 permanece bloqueada. Regla de elegibilidad derivada. Dos preguntas pendientes de confirmación.

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Fuentes consultadas

1. **Anexo 1 v4.4, págs. 54–56 y Nota 16** — fórmula y condiciones de TotalIVADevuelto.
2. **Anexo 1 v4.4, pág. 26 y Nota 17 (pág. 80)** — referencia al catálogo BCCR como fuente oficial de validación de códigos CAByS.
3. **Nota 8.1 (pág. 72)** — código 04 = "Tarifa reducida 4%", sin nota al pie explicativa ni restricción de uso.
4. **API pública `api.hacienda.go.cr/fe/cabys`** — expone campo `impuesto` (tarifa IVA) por código CAByS. Dominio `hacienda.go.cr` confirma origen oficial.
5. **Portal BCCR** — no accesible en las URLs probadas (HTTP 404/503).

### Hallazgos

**La tarifa IVA no es uniforme por familia CAByS.** Dentro de la familia 93 (servicios de salud), coexisten códigos con `impuesto = 4` y códigos con `impuesto = 13`. No existe regla de prefijo que identifique los elegibles.

Ejemplos verificados:

| Código | Descripción | `impuesto` |
| :--- | :--- | :--- |
| `9310100000100` | Consulta de médico general | 4 |
| `9310206050807` | Oclusión quirúrgica de la aorta | 4 |
| `9319999000000` | Servicios de salud humana, n.c.p. | 4 |
| `9310300009900` | Servicios adicionales relacionados con intervenciones, n.c.p. | **13** |
| `9112200000000` | Administración pública relacionada con la salud | **13** |
| `7132200000000` | Servicios de seguros de salud | **2** |

### Regla de elegibilidad derivada

Un código CAByS es elegible para `TotalIVADevuelto` si y solo si:
1. La línea usa `CodigoTarifaIVA = "04"` (verificable en Fase 1).
2. El código CAByS tiene `impuesto = 4` en la API de Hacienda.

La condición (1) es suficiente para identificar las líneas en los resultados de Fase 1 sin propagar el código CAByS al resultado de línea. La condición (2) es la que requiere confirmación.

### Preguntas pendientes

1. ¿Es `CodigoTarifaIVA = "04"` condición suficiente (sin verificar el CAByS), o se requiere adicionalmente `impuesto = 4` en la API?
2. ¿El caso simple (solo servicios de salud, un único medio de pago tarjeta) usa `Σ IVA` directamente o también aplica el cociente `montoPagadoTarjeta / TotalVentaNeta`?

### Sin cambios en código productivo

No se modificó código productivo. AMB-5D-01 permanece bloqueada. Documentación actualizada en `docs/normativa/ambiguedades.md`.

---

## Corrección del Spike AMB-5D-01: Elegibilidad CAByS Médica (2026-11-20)

**Resultado:** Corrección de error en la regla de elegibilidad propuesta. AMB-5D-01 permanece bloqueada. Sin cambios en código productivo.

**PDF verificado:** SHA-256 `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Error corregido

El spike anterior concluía que `CodigoTarifaIVA = "04"` era condición suficiente para identificar líneas elegibles. Esta conclusión no está respaldada por el Anexo 1 v4.4.

La pág. 55 establece **dos condiciones acumulativas e independientes**:

- **Condición A**: *«líneas de detalle con códigos CAByS de servicios médicos»* — requiere verificar el CAByS.
- **Condición B**: *«tarifa al 4%»* (Nota 16) — requiere `CodigoTarifaIVA = "04"`.

`CodigoTarifaIVA = "04"` solo no es suficiente porque un emisor podría declarar tarifa 4% en un código CAByS que no sea servicio médico. Hacienda valida explícitamente el CAByS.

### Ambigüedad normativa menor identificada

La Nota 16 dice *«IVA calculado»*, que corresponde al campo `Monto` (IVA bruto, pág. 42). Cuando una línea elegible tiene exoneración, `ImpuestoNeto = Monto − MontoExoneracion`. El Anexo 1 no especifica si se usa `Monto` o `ImpuestoNeto` en `Σ IVA(líneas elegibles)`. Esta ambigüedad solo se activa con líneas médicas exoneradas.

### Reutilización de `lineasConCABYS`

`lineasConCABYS` (Incremento 5B) ya provee la asociación `numeroLinea → codigoCABYS` necesaria para verificar la condición A. No se requiere propagar `codigoCABYS` a `LineCalculationResult` ni crear un nuevo campo de entrada para los CAByS.

### Contrato mínimo propuesto

Un único campo nuevo en `DocumentSummaryInput`:

```typescript
montoPagadoTarjeta?: string | undefined  // Decimal(18,5), > 0
```

`lineasConCABYS` se reutiliza sin cambios. El contrato existente no se modifica.

### Estrategia de catálogo

Catálogo local versionado en `src/domain/catalogs/` derivado de la API de Hacienda en el momento de construcción. Sin llamadas HTTP en tiempo de cálculo. Actualización controlada cuando Hacienda actualice el catálogo CAByS.

### Información requerida para desbloqueo

1. Confirmación de que `impuesto = 4` en la API `api.hacienda.go.cr/fe/cabys` es el criterio oficial de elegibilidad CAByS para `TotalIVADevuelto`.
2. Tratamiento de IVA bruto vs. neto cuando una línea elegible tiene exoneración.

### Documentación actualizada

- `docs/normativa/ambiguedades.md`: AMB-5D-01 reescrita con dos condiciones acumulativas, ambigüedad bruto/neto, reutilización de `lineasConCABYS`, contrato mínimo y estrategia de catálogo.
- `docs/estado-proyecto.md`: descripción AMB-5D-01 corregida.
- `docs/contratos/servicios-calculo.md`: descripción de `totalIVADevuelto` actualizada.

---

## Incremento 4 — Adaptador HTTP y Handler AWS Lambda

**Fecha:** 2026-11-22
**SHA-256 PDF:** `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Decisión de framework HTTP

Se evaluaron tres opciones: handler Lambda puro, Express/Fastify, Hono. Se adoptó **handler Lambda puro** (sin framework HTTP adicional), conforme a ADR-001 (AWS Lambda + API Gateway) y ADR-002 (sin dependencias innecesarias). Para pruebas de integración HTTP reales dentro del proceso se usa invocación directa del handler, sin servidor HTTP externo.

### Endpoints implementados

| Método | Ruta | Servicio |
| :--- | :--- | :--- |
| `POST` | `/v1/calculos/lineas` | `LineCalculationService` |
| `POST` | `/v1/calculos/documento` | `DocumentoCalculationService` (Fase 1 + Fase 2) |
| `GET` | `/health` | Salud del proceso |

### Decisión sobre endpoint documental

`POST /v1/calculos/documento` orquesta internamente `LineCalculationService` → `DocumentSummaryService`. El consumidor no puede inyectar resultados fiscales precalculados. La orquestación vive en `DocumentoCalculationService` (capa de aplicación), no en el handler HTTP.

### Archivos creados

| Archivo | Descripción |
| :--- | :--- |
| `src/infrastructure/http/http.types.ts` | Tipos del contrato HTTP externo |
| `src/infrastructure/http/response-serializer.ts` | Serialización decimal, omisión Condición 4 |
| `src/infrastructure/http/error-mapper.ts` | Mapeo de errores a respuestas HTTP |
| `src/infrastructure/http/lambda.handler.ts` | Handler AWS Lambda (API Gateway v2) |
| `src/application/services/documento-calculation.service.ts` | Orquestación Fase 1 + Fase 2 |
| `tests/unit/infrastructure/http-adapter.test.ts` | 35 pruebas de integración HTTP |
| `tests/unit/infrastructure/lambda-test-helper.ts` | Helper de invocación directa |
| `docs/contratos/http-api.md` | Contrato HTTP externo |

### Archivos modificados

`tsconfig.build.json` (agregado `types: ["node"]`), `docs/arquitectura/vision-general.md`, `docs/contratos/servicios-calculo.md`, `docs/estado-proyecto.md`, `docs/plan-implementacion.md`, `README.md`.

### Resultados

- 779/779 pruebas (100% pass), 26 suites
- Cobertura total: 96.81% Stmts, 91.61% Branch, 100% Funcs, 97.77% Lines
- Cobertura `src/infrastructure/http/`: 97.33% Stmts, 82.92% Branch, 100% Funcs, 97.26% Lines
- Typecheck, lint, formato y build sin errores

---

## QA Final — Incremento 4

**Fecha:** 2026-11-22
**SHA-256 PDF:** `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` — sin cambios.

### Defectos confirmados y corregidos

| # | Defecto | Corrección |
| :--- | :--- | :--- |
| 1 | `GET /health` retornaba `version: "4.4"` confundiendo versión normativa con versión de API | Cambiado a `versionNormativa: "4.4"`. Tipo `HealthResponse` agregado a `http.types.ts` |
| 2 | Prueba de error 500 era un caso exitoso disfrazado | Reemplazada por prueba real de `mapearError` con `TypeError` genérico |
| 3 | Rama `requestId ?? 'sin-id'` en `error-mapper.ts` sin cubrir | Cubierta con prueba que llama `mapearError` sin `requestId` |
| 4 | Ramas de categorías opcionales en `serializarCategorias` sin cubrir (exentos, no sujetos) | Cubiertas con pruebas de servicios exentos, mercancías exentas, servicios no sujetos, mercancías no sujetas |
| 5 | Validaciones de OtroCargo código `99` y `04` no ejercitadas desde HTTP | Cubiertas con pruebas de endpoint documental |
| 6 | Content-Type con parámetros no probado | Cubierto con prueba `application/json; charset=utf-8` |
| 7 | Body ausente/vacío en POST no probado | Cubierto: `JSON.parse('')` → `SyntaxError` → 400 INVALID_JSON |
| 8 | Métodos HTTP no admitidos no probados | Cubiertos: PUT en ruta conocida, DELETE en /health → 404 |
| 9 | Tipo de evento AWS no documentado | Documentado en `docs/contratos/http-api.md` |

### Archivos modificados

- `src/infrastructure/http/lambda.handler.ts` — `version` → `versionNormativa`, import `HealthResponse`
- `src/infrastructure/http/http.types.ts` — tipo `HealthResponse` agregado
- `tests/unit/infrastructure/http-adapter.test.ts` — 13 pruebas nuevas (35 → 48)
- `docs/contratos/http-api.md` — sección de tipo de evento AWS, corrección de `/health`
- `docs/estado-proyecto.md` — métricas actualizadas

### Resultados finales

- 792/792 pruebas (100% pass), 26 suites
- Cobertura total: 97.34% Stmts, 93.78% Branch, 100% Funcs, 98.33% Lines
- Cobertura `src/infrastructure/http/`: 98.66% Stmts, 93.9% Branch, 100% Funcs, 98.63% Lines
- `error-mapper.ts`: 100% en todas las métricas
- `response-serializer.ts`: 100% en todas las métricas
- Rama sin cubrir restante: `extractTipoDocumento` fallback `''` (L165 lambda.handler) — defensiva, Zod rechaza antes de llegar ahí
