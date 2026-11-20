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
| **Incremento 4** | Fase 1 | ⏳ **Pendiente** | Endpoint HTTP, handler AWS Lambda |
| Incremento 5A | Fase 2 | ✅ Completado | Totales documentales básicos |
| Incremento 5B | Fase 2 | ✅ Completado | Clasificación CAByS, totales por categoría |
| **Incremento 5C** | Fase 2 | 🔒 **Bloqueado** | Categorías exoneradas (AMB-5C-01) |
| **Incremento 5D** | Fase 2 | 🔒 **Bloqueado** | OtrosCargos y TotalIVADevuelto |

> La numeración es histórica y no se renumera. El salto de 3.2D a 4 refleja el cierre de Fase 1 antes del adaptador HTTP. El salto de 4 a 5A refleja el cambio de fase funcional. No existe un "Incremento 5" monolítico; la unidad implementable más pequeña es el Incremento 5A.

---

## Incremento 4 — Adaptador HTTP y Handler AWS Lambda

**Objetivo:** Exponer `LineCalculationService` mediante el contrato HTTP validado por Zod, garantizando la omisión estricta de propiedades de Condición 4 en el JSON de salida y el mapeo de errores normativos.

**Sin bloqueo normativo.** Puede iniciarse en cualquier momento.

### Alcance técnico

1. Esquemas Zod (`calculate-lines.schema.ts`) con validaciones condicionales por `tipoDocumento`.
2. Serializador (`line-response.serializer.ts`) que omite del JSON cualquier propiedad con Condición 4 o condicional no aplicable (`undefined`), y formatea como `"0.00000"` los nodos obligatorios cuyo cálculo es cero.
3. Handler AWS Lambda (`calculate-lines.handler.ts`) y middleware de errores (`400` y `422`).
4. Suite de pruebas de contrato e integración HTTP.

### Criterios de aceptación

- [ ] Las respuestas de `FEE` y `REP` omiten completamente las llaves JSON de Condición 4 (sin emitir `null`).
- [ ] Respuestas HTTP `200`, `400` y `422` verificadas para los 7 tipos de comprobante.
- [ ] Typecheck, lint, formato y build sin errores.
- [ ] Pruebas con cobertura ≥ 95% en el adaptador.

---

## Incremento 5C — Categorías Exoneradas

**Objetivo:** Implementar `TotalServExonerado`, `TotalMercExonerada` y `TotalExonerado`.

**Bloqueado por AMB-5C-01.** No puede iniciarse sin la decisión previa.

### Ambigüedad registrada (AMB-5C-01)

La fórmula del Anexo 1 (págs. 50–52) para campos exonerados es:

```
Porcentaje de exoneración = Σ MontoExonerado / Σ MontoImpuesto
TotalServExonerado = (1 - PorcentajeExoneración) × MontoTotalVentaServicios
```

Esta división puede producir un cociente no exacto. El Anexo 1 no especifica la escala ni el redondeo del cociente intermedio.

### Decisión previa requerida

Confirmar con Hacienda o mediante un comprobante real aceptado la escala y el redondeo del cociente intermedio `Σ MontoExonerado / Σ MontoImpuesto`.

### Criterios de aceptación (una vez desbloqueado)

- [ ] `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado` calculados con fórmula verificada.
- [ ] `TotalVenta` (5C) = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto.
- [ ] Invariante `TotalVentaNeta = TotalVenta − TotalDescuentos` preservada con exoneradas.
- [ ] Bloqueo AMB-5C-01 eliminado del `NormativeGuard` para los escenarios habilitados.
- [ ] Pruebas con casos numéricos independientes del código bajo prueba.

---

## Incremento 5D — OtrosCargos y TotalIVADevuelto

**Objetivo:** Implementar `TotalOtrosCargos` y `TotalIVADevuelto`, y actualizar `TotalComprobante`.

**Bloqueado** hasta diseño del nodo `OtrosCargos`.

### Decisiones previas requeridas

1. Diseño del nodo `OtrosCargos` (estructura, validaciones, tipos de cargo).
2. Confirmar alcance de `TotalIVADevuelto` — si aplica solo a servicios de salud con tarjeta o tiene otros escenarios.
3. Confirmar si `MedioPago` es `XML_ONLY` para la calculadora o si algún campo es operando de una fórmula.

---

## Notas sobre nomenclatura

- **Fase funcional** y **número de incremento** son ejes independientes.
- Fase 1 = cálculo por línea (Incrementos 1–4).
- Fase 2 = cálculo documental (Incrementos 5A–5D).
- El Incremento 4 pertenece a Fase 1 aunque se implemente después de los Incrementos 5A y 5B.
