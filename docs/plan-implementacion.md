# Plan de Implementación por Incrementos — `facturazen-api`

Este plan estructura la construcción de `facturazen-api` en incrementos verificables e independientes, garantizando que **ninguna regla tributaria clasificada como `CONFLICTIVA` o `PENDIENTE` se implemente como comportamiento productivo confirmado**.

---

## Incremento 1: Cimiento Técnico, Aritmética Decimal, Catálogos v4.4 y Guardia Normativa ✅ (Completado)
**Objetivo:** Inicializar el proyecto TypeScript estricto, el motor de precisión decimal (`decimal.js`), los catálogos normativos v4.4 con su estado de verificación (`VERIFICADA`, `INFERIDA`, `CONFLICTIVA`, `PENDIENTE`) y la Guardia Normativa (`Normative Guardrail`).

### Alcance Técnico Implementado (100% Reglas `VERIFICADA` + Bloqueo de Ambigüedades)
1. Configuración de `package.json`, `tsconfig.json` (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`), `vitest`, `eslint`, `prettier`, `zod` y `decimal.js` con versiones fijas en `package-lock.json`.
2. Implementación de `RoundingPolicy` (`src/domain/value-objects/rounding-policy.ts`) y los Value Objects decimales (`DecimalMoney`, `DecimalQuantity`, `DecimalRate`, `DecimalFactorIVA` en `src/domain/value-objects/decimal-values.ts`) con redondeo `ROUND_HALF_UP` aplicado en los puntos de control oficiales.
3. Implementación de las tablas de decisión oficiales verificadas en `src/domain/catalogs/`:
   - Tipos de comprobante (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`) y matriz de condiciones (`1`, `2`, `3`, `4`).
   - Nota 5 (`CondicionVenta`: restricción de `"09"` y `"11"` exclusivos para `REP`, `"08"` y `"10"` exclusivos para `FE`/`NC`/`ND`).
   - Nota 8 (`Codigo` de Impuesto `"01"`..`"12"`, `"99"` con su estado normativo).
   - Nota 8.1 (`CodigoTarifaIVA` `"01"`..`"11"`, habilitando `"05"` y `"06"` exclusivamente para `NC`/`ND` y marcando `"07"` como `CONFLICTIVA`).
   - Nota 9 y Nota 10 (`InformacionReferencia`: código `"17"` exclusivo para `REP`).
   - Nota 20 (`CodigoDescuento` `"01"`..`"09"`, `"99"`, marcando `"02"` como `CONFLICTIVA`) y Nota 21 (`IVACobradoFabrica` `"01"`, `"02"`).
4. Implementación de `validateDocumentConditions` (`src/domain/rules/document-condition-validator.ts`) y `NormativeGuard` (`src/domain/rules/normative-guard.ts`), totalmente desacoplados de HTTP.

### Criterios de Aceptación Verificados
- [x] Cero uso de aritmética nativa `number` para cálculos monetarios.
- [x] Suite unitaria en Vitest (20 pruebas en 3 archivos, 98.45% de cobertura de sentencias) validando redondeos `ROUND_HALF_UP`, restricciones de catálogos por `tipoDocumento` y disparo determinista de `NORMATIVE_RULE_PENDING_VALIDATION` en todos los casos `CONFLICTIVA` y `PENDIENTE`.

---

## Incremento 2: Pipeline Base de Línea (`MontoTotal`, Descuentos en Cascada, IVA General y `REP`) ✅ (Completado)
**Objetivo:** Implementar el flujo completo de cálculo para líneas de detalle con reglas 100% **`VERIFICADA`**: descuentos comerciales estándar, regalías/bonificaciones (`01`/`03` individuales), IVA General (`01`) y el flujo especial de `REP`.

### Alcance Técnico Implementado (100% Reglas `VERIFICADA`)
1. **Etapa 1 (`R-LIN-01`):** `MontoTotal = Cantidad * PrecioUnitario` (5 decimales). `src/domain/pipeline/stages/stage1-monto-total.ts`.
2. **Etapa 2 (`R-DES-01`, `R-DES-02`, `R-LIN-02`, `R-LIN-03`):** Descuentos acumulativos en cascada (hasta 5 descuentos) para códigos `"04"`..`"09"` y `"99"`, y descuento `"01"` o `"03"` individual. Validación de que ningún descuento supere el saldo disponible. `src/domain/pipeline/stages/stage2-descuentos.ts`.
3. **Etapa 3 (`R-BAS-01`, `R-BAS-03`):** `BaseImponible = SubTotal` en el caso general. En regalías/bonificaciones al 100%, `BaseImponible = SubTotal = 0` (campo XML). Condición 4 en FEE y REP. `src/domain/pipeline/stages/stage3-base-imponible.ts`.
4. **Etapa 4 (`R-IVA-03`, `R-IVA-04`, `R-IVA-05`, `R-IVA-06`):** Cálculo de IVA General (`Codigo = "01"`) con todas las tarifas verificadas de la Nota 8.1. Regalías/bonificaciones calculan IVA sobre `MontoTotal` (base interna). REP recibe monto directamente. AMB-07 bloqueada. `src/domain/pipeline/stages/stage4-iva.ts`.
5. **Etapa 5 (`R-ASU-01`, `R-NET-01`, `R-TOT-01`):** `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto` y `MontoTotalLinea` con condiciones por `tipoDocumento`. `src/domain/pipeline/stages/stage5-totales.ts`.
6. **Orquestador DAG** (`src/domain/pipeline/line-calculator.ts`): función pura `calcularLinea` que integra las 5 etapas con trazabilidad de reglas.

### Criterios de Aceptación Verificados
- [x] Casos de prueba con 1 a 5 descuentos en cascada verificados a 5 decimales.
- [x] Verificación de regalías (`01`) y bonificaciones (`03`): campo XML `BaseImponible = 0`, IVA calculado sobre `MontoTotal` (R-IVA-05), registrado en `ImpuestoAsumidoEmisorFabrica`, sin sumarse a `ImpuestoNeto` ni a `MontoTotalLinea`.
- [x] Prueba explícita que demuestra `BaseImponible ≠ MontoTotal` en regalías.
- [x] Verificación de `REP` rechazando campos Condición 4 y recibiendo monto directamente.
- [x] AMB-07 bloqueada con `NORMATIVE_RULE_PENDING_VALIDATION`.

---

## Incremento 3: Impuestos Específicos Verificados (`03, 05, 06, 12`), IVA Especial (`07`), Bienes Usados (`08`) y Exoneraciones Verificadas (`R-EXO-01`)
**Objetivo:** Incorporar al pipeline los impuestos específicos con fórmula 100% **`VERIFICADA`** en el Anexo 1 v4.4, su integración en `BaseImponible` (`R-BAS-02`), los regímenes de IVA `"07"` y `"08"`, y la exoneración verificada (`R-EXO-01`).

### Incremento 3.1: Impuestos Específicos ✅ (Completado)

**Alcance implementado:**
- `R-ESP-03` (Combustibles): `CantidadUnidadMedida × ImpuestoUnidad` (pág. 43).
- `R-ESP-05A` (Bebidas sin alcohol): `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)` (pág. 43, Nota 10).
- `R-ESP-05B` (Jabones de tocador): `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` (pág. 43, Nota 13).
- `R-ESP-06` (Tabaco): `CantidadUnidadMedida × ImpuestoUnidad` (pág. 44).
- `R-ESP-12` (Cemento): `SubTotal × (Tarifa / 100)` (pág. 44).
- `R-BAS-02` (BaseImponible con específicos): `SubTotal + Σ(ImpuestosEspecíficos)` (pág. 37).

**Bloqueados (permanecen en NormativeGuard):**
- `02` (Selectivo de Consumo): PENDIENTE — AMB-02.
- `04` (Bebidas Alcohólicas): CONFLICTIVA — AMB-01.
- `99` (Otros): PENDIENTE — R-ESP-99.

### Incremento 3.2: IVA Especial, Bienes Usados y Exoneraciones ✅ (Completado)

**Alcance implementado:**
1. **`R-IVA-07`** (IVA Cálculo Especial `"07"`): `BaseImponible_editada × (Tarifa / 100)`. Requiere `baseImponibleEspecial` cuando `Codigo = "07"` (R-BAS-02 extendido). Bloqueado en `FEE` y `REP` (`forbiddenDocumentTypes`).
2. **`R-IVA-08`** (Bienes Usados `"08"`): `SubTotal × FactorCalculoIVA`. `FactorCalculoIVA` es Condición 2 en todos los comprobantes (pág. 39). Bloqueado en `FEE` (AMB-FEE-08) y `REP` (AMB-REP-08).
3. **`R-EXO-01`** (Exoneración verificada): `MontoExoneracion = BaseImponible × (TarifaExonerada / 100)`. Solo para IVA `"01"` estándar e IVA `"07"`. Bloqueado en `FEE` y `REP` (Condición 4) y por AMB-05 en otros escenarios.
4. **AMB-FEE-08** registrada: bloqueo conservador de código `"08"` en `FEE`.
5. **AMB-REP-08** registrada: bloqueo conservador de código `"08"` en `REP`.
6. **Corrección normativa:** `FactorCalculoIVA` es Condición 2 en `FEE` y `REP` (no Condición 4 como se registraba incorrectamente).

**Bloqueados (permanecen en NormativeGuard):**
- `ivaCobradoFabrica = "01"`: propagación de `esAsumidoPorEmisor=true` no implementada.
- AMB-FEE-01: IVA tarifa positiva en `FEE`.
- AMB-05 Escenarios 3, 4 y 5: exoneración en bienes usados, regalías y específicos.

### Criterios de Aceptación (Incremento 3.2) ✅ Verificados

- [x] Pruebas unitarias que demuestran la corrección de los errores `#¡REF!` del Excel en `BaseImponible` (col. `P`) y Bebidas sin alcohol (col. `AC`).
- [x] Validación de rechazo en `FEE` cuando se envía `exoneracion`, `codigo = "08"`, `baseImponibleEspecial` o `ivaCobradoFabrica`.
- [x] Validación de rechazo en `REP` cuando se envía `codigo = "08"`.
- [x] 483 pruebas, 100% pass. 97.38% Stmts, 94.67% Branch, 100% Funcs, 98.31% Lines.

---

## Incremento 4: Contrato HTTP (`POST /v1/calculos/lineas`), Serializador sin `null` y Handler AWS Lambda (Cierre de Fase 1)
**Objetivo:** Exponer el motor de Fase 1 mediante el contrato HTTP validado por Zod, garantizando la omisión estricta de propiedades de Condición `4` en el JSON de salida y el mapeo de errores normativos.

### Alcance Técnico
1. Esquemas Zod (`calculate-lines.schema.ts`) con validaciones condicionales por `tipoDocumento` y detección del caso de documentos sin `LineaDetalle` (`422 OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1`).
2. Serializador (`line-response.serializer.ts`) que omite del JSON cualquier propiedad con Condición `4` o condicional no aplicable (`undefined`), y formatea como `"0.00000"` los nodos obligatorios/condicionales cuyo cálculo es cero.
3. Handler de AWS Lambda (`calculate-lines.handler.ts`) y middleware de errores (`400` y `422`).
4. Suite de pruebas de contrato e integración HTTP.

### Criterios de Aceptación
- [ ] Verificación de que las respuestas de `FEE` y `REP` omiten por completo las llaves JSON de Condición `4` (sin emitir `null`).
- [ ] Verificación de respuestas HTTP `200`, `400` y `422` para los 7 tipos de comprobante (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`).

---

## Incrementos 5A–5D (Fase 2): Cálculo Documental y `ResumenFactura` (`POST /v1/calculos/comprobante`)

> **Nota de nomenclatura:** El número 5 fue asignado en el plan original a toda la Fase 2. Al subdividirse en sub-incrementos independientes (5A, 5B, 5C, 5D), no existe un "Incremento 5" monolítico. El salto del Incremento 4 al 5A refleja el cambio de fase funcional: Fase 1 (cálculo por línea) → Fase 2 (cálculo documental). No hay incrementos omitidos entre el 4 y el 5A.

**Objetivo:** Agregar los resultados de las líneas calculadas en Fase 1, calcular `OtrosCargos` (incluyendo el caso de documentos sin `DetalleServicio` con códigos `04, 08, 09, 10` de Nota 16) y construir todos los totales de `ResumenFactura`.

**Análisis de diseño:** Ver [`docs/arquitectura/diseno-fase2-resumen-factura.md`](../arquitectura/diseno-fase2-resumen-factura.md) para la matriz normativa completa, fórmulas verificadas, datos faltantes y propuesta de incrementos.

**Incrementos:**
- **5A** — Totales documentales sin categorías (sin CAByS): `TotalVenta` (Σ MontoTotal para FE/FEE/FEC/TE/NC/ND; Σ MontoTotalLinea para REP), `TotalDescuentos`, `TotalVentaNeta`, `TotalDesgloseImpuesto`, `TotalImpuesto`, `TotalImpAsumEmisorFabrica`, `TotalComprobante`. ✅ **Completado (corregido).** Ver `docs/estado-proyecto.md` para evidencia normativa y cobertura.
- **5B** — Categorías por servicio/mercancía: requiere autorización para propagar `codigoCABYS` en `LineCalculationResult`.
- **5C** — Campos exonerados: requiere confirmación de fórmula con división (escala del cociente intermedio).
- **5D** — `OtrosCargos` y `TotalIVADevuelto`: requiere diseño del nodo `OtrosCargos`.

**Decisiones pendientes de autorización:** Ver sección 14 del documento de diseño.
