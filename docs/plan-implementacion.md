# Plan de Implementación — `facturazen-api`

Este plan estructura la construcción de `facturazen-api` en incrementos verificables e independientes. Ninguna regla tributaria clasificada como `CONFLICTIVA` o `PENDIENTE` puede implementarse como comportamiento productivo confirmado.

Para el historial detallado de incrementos completados, consultar [Fase 1](historial/fase-1.md) y [Fase 2](historial/fase-2.md).

---

## Estado de incrementos

| Incremento | Fase | Estado | Contenido |
| :--- | :--- | :--- | :--- |
| Incremento 1 | Fase 1 | ✅ Completado | Infraestructura, aritmética decimal, catálogos v4.4, Guardia Normativa |
| Incremento 2 | Fase 1 | ✅ Completado | Pipeline base: MontoTotal, descuentos, SubTotal, IVA general (01), REP |
| Incremento 3.1 | Fase 1 | ✅ Completado | Impuestos específicos verificados (03, 05, 06, 12) |
| Incremento 3.2A | Fase 1 | ✅ Completado | IVA en FEE: tarifa 0% habilitada; tarifa positiva bloqueada (AMB-FEE-01) |
| Incremento 3.2B | Fase 1 | ✅ Completado | Exoneraciones verificadas (R-EXO-01) para IVA 01 estándar |
| Incremento 3.2C | Fase 1 | ✅ Completado | IVA de cálculo especial (código 07, R-IVA-07) |
| Incremento 3.2D | Fase 1 | ✅ Completado | IVA régimen de bienes usados (código 08, R-IVA-08) |
| **Incremento 4** | Fase 1 | ✅ **Completado** | Adaptador HTTP, handler AWS Lambda |
| Incremento 5A | Fase 2 | ✅ Completado | Totales documentales básicos |
| Incremento 5B | Fase 2 | ✅ Completado | Clasificación CAByS, totales por categoría |
| **Incremento 5C** | Fase 2 | 🔒 **Bloqueado** | Categorías exoneradas (AMB-5C-01) |
| **Incremento 5D** | Fase 2 | ✅ **Completado (parcial)** | OtrosCargos y TotalOtrosCargos — TotalIVADevuelto bloqueado (AMB-5D-01) |

> La numeración es histórica y no se renumera. El salto de 3.2D a 4 refleja el cierre de Fase 1 antes del adaptador HTTP. El salto de 4 a 5A refleja el cambio de fase funcional. No existe un "Incremento 5" monolítico; la unidad implementable más pequeña es el Incremento 5A.

---

## Incremento 4 — Adaptador HTTP y Handler AWS Lambda

**Estado: Completado.**

**Objetivo:** Exponer `LineCalculationService` y `DocumentSummaryService` mediante el contrato HTTP validado por Zod, garantizando la omisión estricta de propiedades de Condición 4 en el JSON de salida y el mapeo de errores normativos.

### Alcance implementado

1. `src/infrastructure/http/http.types.ts` — tipos del contrato HTTP externo.
2. `src/infrastructure/http/response-serializer.ts` — serializa `DecimalMoney` a strings, omite Condición 4.
3. `src/infrastructure/http/error-mapper.ts` — mapea errores de dominio/Zod a respuestas HTTP.
4. `src/infrastructure/http/lambda.handler.ts` — handler AWS Lambda (API Gateway v2), tres endpoints.
5. `src/application/services/documento-calculation.service.ts` — orquestación Fase 1 + Fase 2.
6. `tests/unit/infrastructure/http-adapter.test.ts` — 35 pruebas de integración HTTP.
7. `tests/unit/infrastructure/lambda-test-helper.ts` — helper de invocación directa del handler.
8. `docs/contratos/http-api.md` — contrato HTTP externo.

### Criterios de aceptación

- [x] Las respuestas de `FEE` y `REP` omiten completamente las llaves JSON de Condición 4 (sin emitir `null`).
- [x] Respuestas HTTP `200`, `400`, `413`, `422` y `500` verificadas para los 7 tipos de comprobante.
- [x] Typecheck, lint, formato y build sin errores.
- [x] 779/779 pruebas (100% pass), 26 suites.
- [x] Cobertura del adaptador: 97.33% Stmts, 82.92% Branch, 100% Funcs, 97.26% Lines.

---

## Incremento 5C — Categorías Exoneradas

**Objetivo:** Implementar `TotalServExonerado`, `TotalMercExonerada` y `TotalExonerado`.

**Bloqueado por AMB-5C-01.** No puede iniciarse sin las decisiones previas.

### Ambigüedades registradas (AMB-5C-01)

El análisis normativo del Incremento 5C (verificado contra el PDF SHA-256 `6e093226...`) identificó dos ambigüedades materiales en las fórmulas de las págs. 50–52:

**Ambigüedad 1 — Nivel de agregación del porcentaje:**

El texto dice *"Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto)"* sin especificar si la suma incluye solo las líneas de la categoría (servicios o mercancías) o todas las líneas del comprobante. Las dos interpretaciones divergen en cualquier documento que tenga líneas con IVA en ambas categorías con cocientes efectivos distintos. Esto incluye el caso de una sola categoría exonerada cuando la otra tiene líneas con IVA. La diferencia puede superar los 19000 en documentos con una categoría exonerada y otra no.

**Ambigüedad 2 — Escala del cociente intermedio:**

El cociente `Σ MontoExonerado / Σ MontoImpuesto` no es un campo monetario ni una tarifa. El Anexo 1 no especifica su escala. Las diferencias entre opciones van de 0.46 (5 decimales) a 461 (2 decimales) en casos con cocientes no exactos.

Ver análisis completo en [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).

### Decisiones previas requeridas

1. Confirmar si el porcentaje de exoneración se calcula por categoría (solo líneas de servicio para `TotalServExonerado`) o globalmente (todas las líneas del comprobante). La evidencia semántica del Anexo 1 apunta a por categoría, pero no es certeza normativa.
2. Confirmar la escala del cociente intermedio `Σ MontoExonerado / Σ MontoImpuesto`. La opción técnicamente preferible es sin redondeo intermedio, pero requiere confirmación.
3. Alternativamente: proveer un comprobante XML real aceptado por Hacienda con líneas de servicio **y** mercancía, donde al menos una categoría tenga exoneración y la otra tenga líneas con IVA. Un comprobante con una única categoría (solo servicios o solo mercancías) no discrimina entre las dos interpretaciones.

### Criterios de aceptación (una vez desbloqueado)

- [ ] `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado` calculados con fórmula verificada.
- [ ] `TotalVenta` (5C) = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto.
- [ ] Invariante `TotalVentaNeta = TotalVenta − TotalDescuentos` preservada con exoneradas.
- [ ] Bloqueo AMB-5C-01 eliminado o refinado para los escenarios habilitados.
- [ ] Pruebas con casos numéricos independientes del código bajo prueba, incluyendo documentos mixtos.

---

## Incremento 5D — OtrosCargos y TotalIVADevuelto

**Objetivo:** Implementar `TotalOtrosCargos` y `TotalIVADevuelto`, y actualizar `TotalComprobante`.

**Estado parcial:** `TotalOtrosCargos` implementado. `TotalIVADevuelto` bloqueado (AMB-5D-01).

### Capacidades implementadas

- Nodo `OtrosCargos {0,15}` con validación Zod estricta por código (Nota 16, pág. 80).
- `TotalOtrosCargos = Σ MontoCargo` (fórmula verificada, pág. 54).
- `TotalComprobante = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos` (pág. 56).
- Condición 4 en REP: rechazo explícito cuando se proveen cargos con REP.
- `MontoCargo` es importe informado por el emisor (no calculado).

### Capacidad bloqueada (AMB-5D-01)

`TotalIVADevuelto` requiere `MedioPago` (monto pagado con tarjeta) y CAByS de servicios de salud. Ver [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).

### Criterios de aceptación para TotalIVADevuelto (una vez desbloqueado)

- [ ] Extensión del contrato de entrada con `montoPagadoTarjeta`.
- [ ] Identificación de líneas de servicios de salud por CAByS (tarifa 4%).
- [ ] `TotalComprobante = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos − TotalIVADevuelto`.
- [ ] `TotalIVADevuelto ≤ Σ IVA(líneas de salud al 4%)`.

---

## Notas sobre nomenclatura

- **Fase funcional** y **número de incremento** son ejes independientes.
- Fase 1 = cálculo por línea (Incrementos 1–4).
- Fase 2 = cálculo documental (Incrementos 5A–5D).
- El Incremento 4 pertenece a Fase 1 aunque se implemente después de los Incrementos 5A y 5B.
