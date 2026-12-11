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
| **Incremento 5C** | Fase 2 | ✅ **Completado (parcial)** | Categorías exoneradas — bloqueo selectivo AMB-5C-01; implementado para categorías con solo líneas exoneradas; bloqueado cuando categoría mixta, denominador cero, IVA exonerado + específico, o inconsistencia de TotalVentaNeta |
| **Incremento 5D** | Fase 2 | ✅ **Completado (parcial)** | OtrosCargos y TotalOtrosCargos — TotalIVADevuelto bloqueado (AMB-5D-01) |
| **AUTH-MIG-03** | Migración | ✅ **QA-E2E-01 aprobado** | Flujo completo Plan → Aprobación → Exportación → Validación → Publicación atómica. Exportación real habilitada en AUTH-MIG-04. Reconciliación no implementada (03-C). |
| **AUTH-MIG-04** | Migración | ✅ **Completado** | CLI `--export` habilitado. Validación Cognito DEV. Flujo operativo completo. 46 suites / 1410 tests. `--reconcile` bloqueado (03-C). |

> La numeración es histórica y no se renumera. El salto de 3.2D a 4 refleja el cierre de Fase 1 antes del adaptador HTTP. El salto de 4 a 5A refleja el cambio de fase funcional. No existe un "Incremento 5" monolítico; la unidad implementable más pequeña es el Incremento 5A.

---

## Incremento 4 — Adaptador HTTP y Handler AWS Lambda

**Estado: Completado.**

**Objetivo:** Exponer `LineCalculationService` y `DocumentSummaryService` mediante el contrato HTTP validado por Zod, garantizando la omisión estricta de propiedades de Condición 4 en el JSON de salida y el mapeo de errores normativos.

### Alcance implementado

1. `src/infrastructure/http/http.types.ts` — tipos del contrato HTTP externo.
2. `src/infrastructure/http/response-serializer.ts` — serializa `DecimalMoney` a strings, omite Condición 4.
3. `src/infrastructure/http/error-mapper.ts` — mapea errores de dominio/Zod a respuestas HTTP.
4. `src/infrastructure/http/calculator.ts` — handler AWS Lambda (`CalculatorFunction`, API Gateway v2), endpoint `POST /v1/calculos/documento`.
5. `src/application/services/document-calculation.service.ts` — orquestación Fase 1 + Fase 2.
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

**Estado: Completado (parcial). Bloqueo selectivo activo (AMB-5C-01).**

**Objetivo:** Implementar `TotalServExonerado`, `TotalMercExonerada` y `TotalExonerado`.

### Implementación completada (5C-I1)

Subconjunto habilitado mediante bloqueo selectivo en `categoriaEsAmbigua()`:
- Categoría con **solo líneas exoneradas** (sin gravadas sin exoneración en la misma categoría): **IMPLEMENTADO**.
- Categoría con líneas exoneradas **y** gravadas sin exoneración: **BLOQUEADO** (denominador ambiguo).

Bloqueos adicionales implementados (QA-5C-01 y QA-5C-03):
- **Denominador cero** (`R-5C-DENOMINADOR-CERO-SVC`/`MER`): cuando `MontoIVA` se redondea a `0.00000` en Fase 1.
- **IVA exonerado + específico** (`R-5C-IVA-EXO-ESPECIFICO`): combinación no cubierta por REQ-MS-7413.
- **Inconsistencia TotalVentaNeta** (`R-5C-TVENTA-NETA-INCONSISTENTE`): cuando el redondeo independiente produce `TotalVenta − TotalDescuentos ≠ Σ SubTotal`.

Decisiones arquitectónicas internas aprobadas: (1) cociente agregado `pct = Σ MontoExo / Σ MontoIVA`; (2) solo IVA en el cociente (específicos excluidos); (3) redondeo independiente de cada campo; (4) base = `Σ MontoTotal`.

### Ambigüedades registradas (AMB-5C-01)

El análisis normativo del Incremento 5C (verificado contra el PDF SHA-256 `6e093226...`) identificó dos ambigüedades materiales en las fórmulas de las págs. 50–52:

**Ambigüedad 1 — Nivel de agregación del porcentaje:** Resuelta por REQ-MS-7413 (7 dic 2026) — confirmado cálculo por categoría. Sub-ambigüedad pendiente: si el denominador incluye solo las líneas exoneradas de la categoría o todas las líneas con IVA de la categoría (el ejemplo de REQ-MS-7413 tenía una sola línea exonerada y no discrimina entre las dos interpretaciones).

**Ambigüedad 2 — Escala del cociente intermedio:** Resuelta como decisión interna — precisión completa (FiscalDecimal 40 dígitos), redondeo ROUND_HALF_UP solo al resultado monetario final. REQ-MS-7413 confirmó que el redondeo del cociente es política interna.

Ver análisis completo en [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).

### Pendiente para desbloqueo completo

Para habilitar el cálculo en categorías mixtas (exoneradas + gravadas sin exoneración) se requiere confirmación de Hacienda sobre si el denominador del cociente incluye solo las líneas exoneradas de la categoría o todas las líneas con IVA de la categoría. Un comprobante XML real aceptado por Hacienda con ambas categorías y cocientes efectivos distintos también sería suficiente.

### Criterios de aceptación (para desbloqueo completo)

- [x] `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado` calculados con fórmula verificada (implementado para categorías sin mezcla).
- [x] `TotalVenta` (5C) = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto.
- [x] Invariante `TotalVentaNeta = TotalVenta − TotalDescuentos` preservada (bloqueo preventivo cuando no se satisface).
- [ ] Bloqueo AMB-5C-01 eliminado para categorías mixtas — pendiente de confirmación normativa.
- [x] Pruebas con casos numéricos independientes del código bajo prueba.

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

---

## AUTH-MIG-03 — Piloto de exportación MongoDB → Cognito DEV

**Estado: QA-E2E-01 aprobado. Exportación real bloqueada (03-B). Reconciliación no implementada (03-C).**

### Capacidades implementadas y verificadas

- `validateUsers` (AUTH-MIG-02): clasificación READY / INVALID_EMAIL / UNSUPPORTED_HASH / INCOMPLETE_RECORD / REQUIRES_REVIEW.
- `buildFullPlan`: clasificación ELIGIBLE / INELIGIBLE / DUPLICATE_EMAIL; `planDigest` SHA-256 determinista.
- `loadAndVerifyPlan`: integridad interna del archivo (Paso A) + consistencia con MongoDB actual (Paso B).
- `createApproval`: archivo de aprobación operativa (`0o600`, exclusivo), vinculado al `planDigest`.
- `loadAndVerifyApproval`: verifica que la aprobación corresponde al plan verificado.
- `verifyBatchExact`: lote aprobado ⊆ ELIGIBLE, sin DUPLICATE_EMAIL, usernames únicos.
- `authorizeAndExport`: coordinadora única; ejecuta los 4 pasos en secuencia sin permitir bypass.
- `exportCognitoCsv`: staging privado → artefactos → `validateCsv` → SHA-256 → `rename` atómico.
- `validateCsv`: verificación independiente RFC 4180, hash byte a byte, 22 columnas.
- Guard de piloto: máximo 5 usuarios en `approvedMongoIds`.
- Publicación atómica: `batch-<timestamp>-<uuid>/`, `0o700`; sin lotes parciales.

### Pendiente 03-B — Desbloquear exportación real

1. Desbloquear `--export` en `run-migration.ts` (cambio de código explícito).
2. Invocar `authorizeAndExport` con `planPath` y `approvalPath` desde CLI.
3. Autorización operativa explícita del equipo.

### Pendiente 03-C — Reconciliación Cognito

1. Integrar `@aws-sdk/client-cognito-identity-provider`.
2. Implementar adaptador real en `reconcile-users.ts`.
3. Verificar username, `sub`, estado de cuenta y conflictos de identidad.

---

## AUTH-MIG-04 — Habilitación operativa CLI --export

**Estado: Completado.**

### Capacidades implementadas

- `cognito-config.ts`: `parseCognitoConfig` (valida región `us-west-2` y variables obligatorias),
  `verifyCognitoDevTarget` (verifica prefijo de región y bloqueo PROD estructural),
  `summarizeCognitoConfig` (resumen sin exponer el ID completo).
- `run-migration.ts`: `--export` habilitado con flujo operativo completo:
  verifica configuración Cognito DEV, lee `PLAN_PATH` y `APPROVAL_PATH`,
  conecta MongoDB (solo lectura), revalida usuarios actuales, llama `authorizeAndExport()`,
  cierra MongoDB en `finally`, registra resultado sin datos sensibles.
- `--reconcile` permanece bloqueado (03-C pendiente).

### Pendiente 03-C — Reconciliación Cognito

1. Integrar `@aws-sdk/client-cognito-identity-provider`.
2. Implementar adaptador real en `reconcile-users.ts` (interfaz ya definida).
3. Verificar username, `sub`, estado de cuenta y conflictos de identidad.
4. Habilitar `--reconcile` en `run-migration.ts`.

**Los usuarios no deben declararse migrados hasta completar la reconciliación.**
