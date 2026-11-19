# Estado del Proyecto — `facturazen-api` (Factura Zen 3.0)

- **Fase actual:** Fase 2 — Incremento 5A verificado (incluyendo semántica REP)
- **Último incremento concluido:** Incremento 5A (Totales Documentales Básicos — corrección normativa + verificación REP)
- **Última actualización:** 2026-11-20
- **Estado de ejecución:** Incremento 5A verificado. 555 pruebas, 100% pass. Pendiente de autorización para Incremento 5B.

---

## Nomenclatura de fases e incrementos

Este proyecto usa dos ejes de nomenclatura que son independientes:

| Eje | Descripción |
| :--- | :--- |
| **Fase funcional** | Agrupa el alcance de negocio: Fase 1 = cálculo por línea; Fase 2 = cálculo documental (ResumenFactura). |
| **Número de incremento** | Identifica la unidad de entrega técnica dentro del plan. La numeración es histórica y no se renumera. |

### Secuencia de incrementos

| Incremento | Fase | Estado | Contenido resumido |
| :--- | :--- | :--- | :--- |
| Incremento 1 | Fase 1 | ✅ Completado | Infraestructura, aritmética decimal, catálogos v4.4, Guardia Normativa. |
| Incremento 2 | Fase 1 | ✅ Completado | Pipeline base: MontoTotal, descuentos, SubTotal, IVA general (01), REP. |
| Incremento 3.1 | Fase 1 | ✅ Completado | Impuestos específicos verificados (03, 05, 06, 12). |
| Incremento 3.2A | Fase 1 | ✅ Completado | IVA en FEE: tarifa 0% habilitada; tarifa positiva bloqueada (AMB-FEE-01). |
| Incremento 3.2B | Fase 1 | ✅ Completado | Exoneraciones verificadas (R-EXO-01) para IVA 01 estándar. |
| Incremento 3.2C | Fase 1 | ✅ Completado | IVA de cálculo especial (código 07, R-IVA-07). Auditoría de integración. |
| Incremento 3.2D | Fase 1 | ✅ Completado | IVA régimen de bienes usados (código 08, R-IVA-08). Corrección normativa de FactorCalculoIVA. |
| Incremento 4 | Fase 1 | ⏳ Pendiente | Endpoint HTTP (`POST /v1/calculos/lineas`), serializador sin `null`, handler AWS Lambda. |
| Incremento 5A | Fase 2 | ✅ Completado (corregido) | Totales documentales sin categorías: TotalVenta, TotalDescuentos, TotalVentaNeta, TotalDesgloseImpuesto, TotalImpuesto, TotalImpAsumEmisorFabrica, TotalComprobante. |
| Incremento 5B | Fase 2 | 🔒 Bloqueado | Categorías por servicio/mercancía — requiere autorización para propagar `codigoCABYS` en `LineCalculationResult`. |
| Incremento 5C | Fase 2 | 🔒 Bloqueado | Campos exonerados — requiere confirmación de fórmula con división (escala del cociente intermedio). |
| Incremento 5D | Fase 2 | 🔒 Bloqueado | OtrosCargos y TotalIVADevuelto — requiere diseño del nodo OtrosCargos. |

> **Nota sobre el salto del Incremento 3 al 4:** El Incremento 3 se subdividió en 3.1 y 3.2 (con sub-incrementos A, B, C, D) para gestionar la complejidad normativa de los impuestos específicos, IVA especial y exoneraciones. El Incremento 4 es el siguiente número en la secuencia original del plan y corresponde al cierre HTTP de Fase 1. No existe un "Incremento 3.3" ni un "Incremento 3.5"; la numeración salta directamente de 3.2D a 4.

> **Nota sobre el salto del Incremento 4 al 5:** El Incremento 5 corresponde a Fase 2 (ResumenFactura), que es una fase funcional distinta. El número 5 fue asignado en el plan original antes de que Fase 2 se subdividiera en sub-incrementos 5A–5D. No existe un "Incremento 5" monolítico; la unidad implementable más pequeña es el Incremento 5A.

---

## Incremento 5A — Totales Documentales Básicos (ResumenFactura) — Corrección Normativa

### Verificación normativa

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno
```

### Causa raíz del defecto corregido

La implementación inicial del Incremento 5A usaba `TotalVenta = Σ MontoTotalLinea` para todos los tipos de comprobante. Esta fórmula es incorrecta para FE/FEE/FEC/TE/NC/ND porque `MontoTotalLinea = SubTotal + ImpuestoNeto`, lo que incluye impuestos en el total de venta.

El Anexo 1 (pág. 52–53) define `TotalVenta` como la suma de categorías de venta (gravado + exento + exonerado + no sujeto), que son valores **sin impuestos**. La excepción explícita `Σ MontoTotalLinea` aplica **únicamente a REP**.

### Fórmulas definitivas (5A)

| Campo | Fórmula 5A | Estado | Fundamento |
| :--- | :--- | :--- | :--- |
| `TotalVenta` (FE/FEE/FEC/TE/NC/ND) | Σ MontoTotal | INFERIDA (aprobada) | Venta bruta antes de descuentos e impuestos. Fórmula oficial por categorías en 5B. |
| `TotalVenta` (REP) | Σ MontoTotalLinea | VERIFICADA | Pág. 52–53: excepción explícita del Anexo. |
| `TotalDescuentos` | Σ MontoDescuento | VERIFICADA | Pág. 53. Condición 4 en REP. |
| `TotalVentaNeta` | Σ SubTotal (= TotalVenta − TotalDescuentos) | VERIFICADA | Pág. 53. Calculado como Σ SubTotal para evitar redondeo intermedio. |
| `TotalDesgloseImpuesto` | Σ ImpuestoNeto por (Codigo, CodigoTarifaIVA) | VERIFICADA | Págs. 53–54. |
| `TotalImpuesto` | Σ ImpuestoNeto | VERIFICADA | Pág. 54. Condición 4 en REP. |
| `TotalImpAsumEmisorFabrica` | Σ ImpuestoAsumidoEmisorFabrica | VERIFICADA | Pág. 54. Condición 4 en FEE, FEC, REP. |
| `TotalComprobante` | TotalVentaNeta + TotalImpuesto | VERIFICADA | Pág. 56. REP: = TotalVenta. |

### Invariantes verificadas

- `TotalVenta` no incluye impuestos: `TotalVenta < TotalComprobante` cuando hay impuestos.
- `TotalVentaNeta = TotalVenta − TotalDescuentos` (algebraicamente).
- `TotalVentaNeta + TotalImpuesto = TotalComprobante`.
- `TotalVentaNeta ≥ 0` en regalías al 100% (no se produce venta neta negativa).

### Evidencia normativa por campo implementado

| Campo | Pág. | Texto literal (Anexo 1 v4.4) | Estado |
| :--- | :--- | :--- | :--- |
| `TotalVenta` (5A) | 52–53 | *"Se obtiene de la sumatoria de los campos 'total gravado', 'total exento', 'Total Exonerado' y 'Total No Sujeto'. En caso del 'Recibo Electrónico de Pago' se obtiene de la suma de los montos totales de las líneas de detalle."* En 5A se usa Σ MontoTotal para no-REP (INFERIDA aprobada). | `INFERIDA` (aprobada) |
| `TotalDescuentos` | 53 | *"Se obtiene de la suma de todos los campos de 'monto de descuentos concedidos'."* | `VERIFICADA` |
| `TotalVentaNeta` | 53 | *"Se obtiene de la resta de los campos 'total venta' menos 'total descuento'."* En 5A: Σ SubTotal. | `VERIFICADA` |
| `TotalDesgloseImpuesto` | 53–54 | *"Se obtiene de la sumatoria del monto por código de impuesto cobrado en el comprobante electrónico [...] en los casos en que el impuesto sea asumido por el emisor o cobrado a nivel de fábrica, se indicará la tarifa y el monto igual a 0."* | `VERIFICADA` |
| `TotalImpuesto` | 54 | *"El mismo se obtiene de la suma de todos los campos denominados 'Monto del impuesto' de las líneas que no poseen exoneración más todos los campos 'Impuesto Neto' de las líneas que si poseen exoneración o se hayan calculado 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'."* | `VERIFICADA` |
| `TotalImpAsumEmisorFabrica` | 54 | *"el mismo se obtiene de la suma de todos los campos denominados 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'."* | `VERIFICADA` |
| `TotalComprobante` | 56 | *"se obtiene de la suma de los campos 'total venta neta', 'monto total del impuesto' [...] En caso de Recibo Electrónico de Pago se obtiene de la suma de los campos 'Total de la venta'."* | `VERIFICADA` |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/document-summary/document-summary-calculator.ts` | `calcularTotalVenta`: corregido a Σ MontoTotal (FE/FEE/FEC/TE/NC/ND) y Σ MontoTotalLinea (REP). |
| `src/domain/document-summary/document-summary.types.ts` | JSDoc de `totalVenta` actualizado con la fórmula correcta. |
| `tests/unit/application/document-summary.test.ts` | Suites 1, 2, 5, 6, 7, 8, 9, 14, 15 corregidas. Suite 16 agregada con invariantes algebraicas. |

### Verificación de calidad — Incremento 5A (verificación REP)

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `23` suites, `555` pruebas (`100%` pass), **97.29% Stmts, 94.21% Branch, 100% Funcs, 98.22% Lines**.

### Verificación semántica de REP

**Hallazgo:** El reporte anterior presentaba `TotalVenta = 56500` para REP con `montoTotal = 56500` e IVA 13%. Esto era una contradicción documental, no un defecto de código.

**Evidencia normativa (Anexo 1 v4.4):**

| Campo | Pág. | Texto literal | Valor para montoTotal=56500, IVA 13% |
| :--- | :--- | :--- | :--- |
| `MontoTotal` (entrada) | 35 | *"se debe incluir el monto a pagar sobre el bien o servicio originalmente facturado **sin incluir impuestos**"* | 56500.00000 (base sin IVA) |
| `SubTotal` | 36 | *"será editable y corresponderá al monto del pago a registrar para el cálculo del IVA respectivo"* | 56500.00000 (= MontoTotal en REP sin descuentos) |
| `Monto` IVA | 42 | *"En el Recibo Electrónico de Pago, se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Subtotal'"* | 7345.00000 (56500 × 0.13) |
| `MontoTotalLinea` | 47 | *"Es la sumatoria de los campos 'Subtotal' e 'Impuesto Neto'"* | 63845.00000 (56500 + 7345) |
| `TotalVenta` (REP) | 52–53 | *"se obtiene de la suma de los montos totales de las líneas de detalle"* | 63845.00000 (Σ MontoTotalLinea) |
| `TotalComprobante` (REP) | 56 | *"se obtiene de la suma de los campos 'Total de la venta'"* | 63845.00000 (= TotalVenta) |

**Conclusión:** El código es correcto. `TotalVenta = 63845` en REP es el valor normativo correcto porque `TotalVenta = Σ MontoTotalLinea` y `MontoTotalLinea = SubTotal + ImpuestoNeto = 56500 + 7345 = 63845`. El documento de diseño (Caso 4 del plan de pruebas) tenía los valores incorrectos y fue corregido.

**Archivos corregidos (solo documentación):**

| Archivo | Cambio |
| :--- | :--- |
| `docs/arquitectura/diseno-fase2-resumen-factura.md` | Caso 4 del plan de pruebas: valores corregidos (56500 → 63845) con semántica explicada. |
| `docs/arquitectura/contrato-api.md` | Descripción de `montoTotal` en REP: aclarado que es sin impuestos (texto literal pág. 35). Ejemplo 3 actualizado. |
| `tests/unit/application/document-summary.test.ts` | Suite 3 ampliada con invariantes de semántica REP. Suite 3B agregada (REP sin IVA). |

---



### Verificación normativa

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno
```

### Hallazgo normativo: error en `LINE_FIELD_CONDITION_MATRIX` para `FactorCalculoIVA`

| Campo | Condición anterior (incorrecta) | Condición correcta | Fuente |
| :--- | :--- | :--- | :--- |
| `impuesto.factorCalculoIVA` en FEE | 4 (Inexistente) | **2 (Condicional)** | Pág. 39 del PDF: Condición 2 en todos los comprobantes sin excepción |
| `impuesto.factorCalculoIVA` en REP | 4 (Inexistente) | **2 (Condicional)** | Pág. 39 del PDF: Condición 2 en todos los comprobantes sin excepción |

El bloqueo de código 08 en FEE y REP se gestiona correctamente mediante `forbiddenDocumentTypes` en el catálogo de códigos de impuesto, no mediante Condición 4 en la matriz.

### Clasificación normativa de FEE y REP para código 08

| Comprobante | Clasificación | Razón |
| :--- | :--- | :--- |
| **REP** | Bloqueo conservador por fórmula incompleta (AMB-REP-08) | `Codigo` es Condición **1** en REP (pág. 37), no Condición 4. El nodo `Impuesto` es Condición 2 (condicional). Sin embargo, la pág. 42 define la fórmula de IVA en REP exclusivamente como `SubTotal × Tarifa`; no hay excepción explícita para el factor de bienes usados. Usar código 08 en REP requiere una fórmula no definida para ese contexto. |
| **FEE** | Bloqueo conservador por cálculo incompleto (AMB-FEE-08) | `FactorCalculoIVA` es Condición 2 en FEE (pág. 39). `Monto` es Condición 1 en FEE (pág. 42). Sin embargo, `ImpuestoNeto` e `ImpuestoAsumidoEmisorFabrica` son Condición 4 en FEE (págs. 46–47). El monto calculado no fluiría a ningún campo de totales. Análogo a AMB-FEE-01. |

### Estado de las combinaciones 08+01 y 08+07

| Combinación | Estado | Fundamento |
| :--- | :--- | :--- |
| **08 + 01** | Permitida | Pág. 37: *"Se pueden utilizar para una misma línea la cantidad de códigos de impuestos que se requieran para cada producto."* Las fórmulas son independientes: código 08 usa `SubTotal × FactorCalculoIVA`; código 01 usa `BaseImponible × (Tarifa/100)`. No hay contradicción normativa. |
| **08 + 07** | Permitida | Misma base normativa. Código 08 usa `SubTotal`; código 07 usa `BaseImponible` editable. Bases independientes, fórmulas no se contradicen. |

### Validaciones de `FactorCalculoIVA`

| Restricción | Tipo | Fundamento |
| :--- | :--- | :--- |
| Decimal(5,4): máximo 1 entero y 4 decimales | Explícita en el Anexo | Pág. 39: tipo `Decimal 5,4` |
| Obligatorio cuando `codigo=08` | Explícita en el Anexo | Pág. 39: *"En caso de utilizar el código 08 de la nota 08, se verificará que este campo se encuentre en el comprobante, caso contrario se rechazará"* |
| Condición 2 en todos los comprobantes | Explícita en el Anexo | Pág. 39: columnas FE=2, FEE=2, FEC=2, TE=2, NC=2, ND=2, REP=2 |
| `> 0` | Validación de dominio conservadora | El Anexo no dice explícitamente `> 0`, pero un factor multiplicador ≤ 0 es matemáticamente inválido para calcular un impuesto. Restricción correcta. |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/catalogs/document-types.ts` | `'impuesto.factorCalculoIVA'`: FEE y REP corregidos de Condición 4 a Condición 2. Comentario actualizado. |
| `src/domain/catalogs/tax-codes.ts` | Comentario del código 08 actualizado: FEE bloqueado por AMB-FEE-08 (no por Condición 4 de `FactorCalculoIVA`). |
| `src/domain/rules/normative-guard.ts` | Comentario de `AMB_05_EXONERATION_REF` actualizado para referenciar AMB-05 Escenario 3 explícitamente. |
| `docs/normativa/ambiguedades.md` | **Nueva sección `AMB-FEE-08`** registrada con evidencia normativa completa. |
| `docs/normativa/matriz-reglas.md` | `R-IVA-08` actualizada con clasificación correcta de FEE (AMB-FEE-08) y REP (prohibición explícita). |
| `tests/unit/catalogs-and-conditions.test.ts` | Aserción de `FactorCalculoIVA` en FEE corregida: `isLineFieldInexistent` = `false`, condición = 2. |
| `tests/unit/line-field-condition-matrix.test.ts` | Fixture de `FactorCalculoIVA` corregido (FEE=2, REP=2). Listas de inexistentes de FEE y REP actualizadas. |
| `tests/unit/application/iva-bienes-usados-08.test.ts` | Comentario del test de FEE (suite 6) corregido: rechazo por `TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT`, no por Condición 4. |

### Escenarios todavía pendientes

| Escenario | Identificador | Razón |
| :--- | :--- | :--- |
| Código 08 en FEE | AMB-FEE-08 | Cálculo incompleto: `ImpuestoNeto` Condición 4 en FEE |
| Código 08 en REP | AMB-REP-08 | Fórmula incompleta: pág. 42 define IVA en REP como `SubTotal × Tarifa`; sin excepción para factor de bienes usados |
| `ivaCobradoFabrica='01'` | R-ASU-01 / IVA-FABRICA-01-PENDIENTE | Propagación de `esAsumidoPorEmisor=true` no implementada |
| AMB-01, AMB-02, AMB-03, AMB-05, AMB-06, AMB-07, AMB-FEE-01, R-ESP-99 | Sin cambio | Sin cambio |

---

## Verificación de calidad — Cierre Incremento 3.2D

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `22` suites, `483` pruebas (`100%` pass), **97.38% Stmts, 94.67% Branch, 100% Funcs, 98.31% Lines**.

---

## Incremento 3.2D — IVA Régimen de Bienes Usados (R-IVA-08)

### Evidencia normativa

| Página | Campo | Texto literal |
| :--- | :--- | :--- |
| 37 | `Codigo` (Nota 8) | *"Al utilizar el código 08, se debe utilizar para el cálculo de factor del IVA por el subtotal."* |
| 39 | `FactorCalculoIVA` | Decimal(5,4): 1 entero y 4 decimales. Condición 2 en todos los comprobantes. Obligatorio cuando `codigo=08`. |
| 42 | `Monto` | *"En caso de utilizar el factor establecido para el régimen de bienes usados, este campo se obtiene de la multiplicación del factor por el subtotal."* |
| 70 | Nota 8 | Código 08 = *"IVA Régimen de Bienes Usados (Factor)"*. |

### Fórmula implementada

`Monto₀₈ = round₅(SubTotal × FactorCalculoIVA)`

### Hallazgo normativo: referencia incorrecta en catálogo

El catálogo `tax-codes.ts` referenciaba "Nota 8 llamada 25" para justificar la prohibición del código 08 en FEE. En v4.4, la llamada 25 corresponde a arrendamiento financiero (pág. 82), no a restricción de código 08 en FEE. La restricción de FEE se mantiene de forma conservadora porque `ImpuestoNeto` es Condición 4 en FEE (pág. 47), análogo a AMB-FEE-01. La referencia normativa fue corregida.

### Restricciones verificadas

| Restricción | Fundamento |
| :--- | :--- |
| `FactorCalculoIVA` obligatorio cuando `codigo=08` | Pág. 39 |
| `FactorCalculoIVA` > 0, Decimal(5,4) | Pág. 39 |
| Código 08 NO integra `BaseImponible` | Pág. 37 (lista explícita: 02, 04, 05, 12) |
| No requiere `CodigoTarifaIVA` ni `Tarifa` | Pág. 38 (solo obligatorio para códigos 01 y 07) |
| FEE bloqueado conservadoramente | `ImpuestoNeto` Condición 4 en FEE (pág. 47) |
| REP bloqueado | `Codigo` Condición 4 en REP (pág. 37) |
| Exoneración bloqueada | AMB-05 Escenario 3 — PENDIENTE |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/catalogs/tax-codes.ts` | Referencia normativa del código 08 corregida (eliminada "llamada 25" incorrecta). |
| `src/domain/pipeline/line-calculation.types.ts` | `TaxInput` extendido con `factorCalculoIVA?: string`. |
| `src/domain/pipeline/stages/stage4-iva.ts` | R-IVA-08 implementada: filtro ampliado a códigos 01/07/08; rama `codigo=08` con validación de `factorCalculoIVA` y fórmula `SubTotal × FactorCalculoIVA`. |
| `src/application/services/line-calculation.service.ts` | Mapeo de `factorCalculoIVA` al pipeline. |
| `tests/unit/application/iva-bienes-usados-08.test.ts` | **Nuevo** — 32 pruebas en 10 suites. |

---

## Verificación de calidad — Incremento 3.2D

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `22` suites, `483` pruebas (`100%` pass), **97.38% Stmts, 94.67% Branch, 100% Funcs, 98.31% Lines**.

---

## Incremento 3.2C — Cierre de integración (auditoría IVA código 07)

### Hallazgos de la auditoría

| # | Aspecto | Hallazgo | Acción |
| :--- | :--- | :--- | :--- |
| 1 | Combinación 07+01 — base compartida | El Anexo 1 v4.4 define un único campo `BaseImponible` por línea. Cuando está en modo editable (por código 07), ese valor aplica a todos los impuestos IVA de la línea. El pipeline es correcto. `SubTotal` y `BaseImponibleEspecial` son independientes entre sí. | Sin cambio en código de producción. Pruebas agregadas con `SubTotal ≠ BaseImponibleEspecial`. |
| 2 | `ivaCobradoFabrica='01'` — ruta incompleta | El pipeline calcula `Monto` sobre `BaseImponible` editable (correcto), pero `stage4-iva.ts` no recibe `ivaCobradoFabrica` y no puede marcar `esAsumidoPorEmisor=true`. El IVA iría a `ImpuestoNeto` en lugar de `ImpuestoAsumidoEmisorFabrica` (incorrecto, pág. 46). | **Defecto bloqueado** en `NormativeGuard` con `PENDIENTE`. |
| 3 | `ivaCobradoFabrica='02'` | R-IVA-04 implementada: `CodigoTarifaIVA='10'`, `Monto=0`. Ruta completa y correcta. | Sin cambio. |
| 4 | Restricción `BaseImponible > 0` | Aplica exclusivamente cuando `ivaCobradoFabrica='01'` o `Codigo='07'` (pág. 37). No aplica al código 01 estándar. | Sin cambio. |

### Defecto corregido: bloqueo de `ivaCobradoFabrica='01'`

**Archivo:** `src/domain/rules/normative-guard.ts`

**Problema:** Una solicitud con `ivaCobradoFabrica='01'` pasaba todas las validaciones y producía un resultado financiero incorrecto: el IVA calculado sobre `BaseImponible` editable iba a `ImpuestoNeto` en lugar de `ImpuestoAsumidoEmisorFabrica` (pág. 46, R-ASU-01).

**Causa raíz:** `stage4-iva.ts` no recibe `ivaCobradoFabrica` como parámetro. No puede marcar `esAsumidoPorEmisor=true` para ese escenario. La propagación completa requiere un incremento dedicado.

**Corrección:** Agregado bloqueo en `NormativeGuard.inspectLine()` para `linea.ivaCobradoFabrica === '01'` con estado `PENDIENTE` y referencia normativa a págs. 37, 46 y 82 (Nota 21).

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/rules/normative-guard.ts` | Bloqueo de `ivaCobradoFabrica='01'` con `PENDIENTE` (ruta incompleta en pipeline). |
| `tests/unit/application/integracion-codigo07-fabrica.test.ts` | **Nuevo** — 15 pruebas en 5 suites: aislamiento de bases, combinación 07+01, preservación código 01, bloqueo `ivaCobradoFabrica='01'`, regresión FEE/REP. |

### Escenarios bloqueados (actualizados)

| Escenario | Razón |
| :--- | :--- |
| `ivaCobradoFabrica='01'` | `NormativeGuard` — ruta incompleta: `esAsumidoPorEmisor` no se propaga desde `stage4-iva.ts` |
| Código 07 en FEE | `forbiddenDocumentTypes` en catálogo |
| Código 07 en REP | `forbiddenDocumentTypes` en catálogo |
| AMB-FEE-01, AMB-01, AMB-02, AMB-03, AMB-05, AMB-06, AMB-07, R-ESP-99 | Sin cambio |

---

## Verificación de calidad — Cierre integración 3.2C

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `21` suites, `451` pruebas (`100%` pass), **97.34% Stmts, 94.60% Branch, 100% Funcs, 98.28% Lines**.

---

## Incremento 3.2C — IVA de Cálculo Especial (R-IVA-07)

### Evidencia normativa

| Página | Campo | Texto literal |
| :--- | :--- | :--- |
| 37 | `Codigo` (Nota 8) | *"Al utilizar el código 07 se debe de utilizar para el cálculo del impuesto el campo denominado 'base imponible' editado y la tarifa."* |
| 37 | `BaseImponible` | *"Este campo se podrá editar cuando se seleccione en el campo 'IVA cobrado a nivel de fábrica' el Código 01 o en el campo de 'Código del impuesto' el código 07."* |
| 38 | `CodigoTarifaIVA` | *"Se convierte en obligatorio para los Códigos 01, 07 de la nota 8."* |
| 42 | `Monto` | *"En caso de requerir editarse el campo 'Base Imponible', este campo se obtiene de la multiplicación 'Base Imponible' por la tarifa, utilizando el código de impuesto 07 de la nota 8."* |
| 71 | Nota 8, llamada 28 | Código 07 = *"IVA (cálculo especial)"* |

### Fórmulas implementadas

| Regla | Fórmula | Referencia |
| :--- | :--- | :--- |
| R-IVA-07 | `Monto = round₅(BaseImponible_editada × (Tarifa / 100))` | Pág. 42 |
| R-BAS-02 (editable) | `BaseImponible = baseImponibleEspecial` (provista por cliente, > 0) | Pág. 37 |
| R-EXO-01 (código 07) | `MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100))` | Pág. 46 (AMB-05 Escenario 2) |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/pipeline/line-calculation.types.ts` | `LineCalculationInput` extendido con `baseImponibleEspecial` e `ivaCobradoFabrica`. |
| `src/domain/pipeline/stages/stage3-base-imponible.ts` | R-BAS-02 editable: nuevos parámetros `baseImponibleEspecial`, `ivaCobradoFabrica`, `tieneImpuesto07`, `numeroLinea`. Validación de presencia y valor > 0. |
| `src/domain/pipeline/stages/stage4-iva.ts` | R-IVA-07 implementada: rama `imp.codigo === '07'` con fórmula `BaseImponible × (Tarifa/100)`. JSDoc actualizado. |
| `src/domain/pipeline/stages/stage6-exoneracion.ts` | Exoneración extendida a código 07 (AMB-05 Escenario 2 VERIFICADO). |
| `src/domain/pipeline/line-calculator.ts` | Detección de `tieneImpuesto07`; nuevos parámetros pasados a `calcularBaseImponible`. |
| `src/application/services/line-calculation.service.ts` | Mapeo de `baseImponibleEspecial` e `ivaCobradoFabrica` al pipeline. |
| `tests/unit/application/iva-especial-07.test.ts` | **Nuevo** — 25 pruebas de integración en 10 suites. |

### Escenarios bloqueados (sin cambio)

| Escenario | Razón |
| :--- | :--- |
| Código 07 en FEE | `forbiddenDocumentTypes` en catálogo; `BaseImponible` es Condición 4 en FEE |
| Código 07 en REP | `forbiddenDocumentTypes` en catálogo |
| Exoneración en regalías/bonificaciones (AMB-05 Escenario 4) | `NormativeGuard` bloquea antes del pipeline |
| Exoneración en bienes usados código 08 (AMB-05 Escenario 3) | `NormativeGuard` bloquea antes del pipeline |
| Bienes usados código 08 (R-IVA-08) | Fuera del alcance del Incremento 3.2C |
| AMB-FEE-01, AMB-01, AMB-02, AMB-03, AMB-05, AMB-06, AMB-07, R-ESP-99 | Sin cambio |

---

## Verificación de calidad — Incremento 3.2C

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `20` suites, `436` pruebas (`100%` pass), **97.33% Stmts, 94.57% Branch, 100% Funcs, 98.27% Lines**.

---

## Incremento 3.2B — Exoneraciones de IVA General (R-EXO-01)

### Evidencia normativa

| Página | Campo | Condición | Texto literal |
| :--- | :--- | :--- | :--- |
| 44 | `Exoneracion` | FE=2, **FEE=4**, FEC=2, TE=2, NC=2, ND=2, **REP=4** | Condición obligatoria cuando la venta tenga alguna exoneración |
| 46 | `MontoExoneracion` | FE=1, **FEE=4**, FEC=1, TE=1, NC=1, ND=1, **REP=4** | *"Dicho monto se obtiene de la multiplicación del campo 'Tarifa exonerada' por el campo 'Subtotal' o base imponible en caso de contar con esta. [...] el mismo no podrá ser superior al campo 'monto del impuesto'."* |
| 47 | `ImpuestoNeto` | FE=1, **FEE=4**, FEC=1, TE=1, NC=1, ND=1, REP=1 | *"Este monto se obtiene al restar el campo 'Monto del Impuesto' menos 'Monto del Impuesto Exonerado' [...] cuando corresponda."* |

### Fórmulas implementadas

| Regla | Fórmula | Referencia |
| :--- | :--- | :--- |
| R-EXO-01 | `MontoExoneracion = round₅(BaseImponible × (TarifaExonerada / 100))` | Pág. 46 |
| R-EXO-01 (restricción) | `MontoExoneracion ≤ Monto` | Pág. 46 |
| R-NET-01 (actualizado) | `ImpuestoNeto = Σ(Monto_i − MontoExoneracion_i)` para impuestos no asumidos | Pág. 47 |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/pipeline/line-calculation.types.ts` | `TaxResult` extendido con `montoExoneracion?: DecimalMoney`. `TaxInput` extendido con `exoneracion?: { tarifaExonerada: string }`. |
| `src/domain/pipeline/stages/stage6-exoneracion.ts` | **Nuevo** — `calcularExoneraciones()`: R-EXO-01 pura. |
| `src/domain/pipeline/stages/stage5-totales.ts` | R-NET-01 actualizado: resta `montoExoneracion` de cada impuesto al calcular `ImpuestoNeto`. |
| `src/domain/pipeline/line-calculator.ts` | Etapa 6 integrada entre IVA y totales. |
| `src/application/services/line-calculation.service.ts` | Mapeo de `exoneracion.tarifaExonerada` al pipeline. |
| `tests/unit/application/exoneracion.test.ts` | **Nuevo** — 22 pruebas de integración (11 suites). |
| `tests/unit/pipeline/stage6-exoneracion.test.ts` | **Nuevo** — 4 pruebas unitarias de `calcularExoneraciones`. |
| `tests/unit/application/contract-doc-examples.test.ts` | Test Sección 3.1 actualizado con valores correctos post-R-EXO-01. |

### Escenarios bloqueados (sin cambio)

| Escenario | Razón |
| :--- | :--- |
| Exoneración en regalías/bonificaciones (AMB-05 Escenario 4) | `NormativeGuard` bloquea antes del pipeline |
| Exoneración en bienes usados código 08 (AMB-05 Escenario 3) | `NormativeGuard` bloquea antes del pipeline |
| Exoneración en impuestos específicos (AMB-05 Escenario 5) | `NormativeGuard` bloquea antes del pipeline |
| Exoneración en FEE (Condición 4, pág. 44) | `validateDocumentConditions` bloquea |
| Exoneración en REP (Condición 4, pág. 44) | `validateDocumentConditions` bloquea |
| IVA especial código 07 con exoneración | No implementado (fuera del alcance del Incremento 3.2B) |

---

## Verificación de calidad — Incremento 3.2B

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `19` suites, `398` pruebas (`100%` pass), **97.74% Stmts, 94.64% Branch, 100% Funcs, 98.74% Lines**.

---

## Incremento 3.2A — Verificación normativa final (IVA en FEE)

### Evidencia normativa consultada

Se descargó y analizó directamente el PDF oficial del Ministerio de Hacienda (`ANEXOS_Y_ESTRUCTURAS_V4.4.pdf`). Páginas relevantes:

| Página | Campo | Condición FEE | Texto literal relevante |
| :--- | :--- | :--- | :--- |
| 37 | `BaseImponible` | **4** (Inexistente) | — |
| 42 | `Monto` (IVA) | **1** (Obligatorio) | *"Cálculo del IVA: Se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Base Imponible'."* |
| 42 | `Monto` — excepción REP | — | *"En el Recibo Electrónico de Pago, se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Subtotal'."* |
| 47 | `ImpuestoNeto` | **4** (Inexistente) | — |
| 47 | `MontoTotalLinea` | **1** (Obligatorio) | *"Es la sumatoria de los campos 'Subtotal' e 'Impuesto Neto'."* |

### Hallazgo normativo

La pág. 42 establece la fórmula general `Monto = Tarifa × BaseImponible` y una excepción explícita únicamente para REP (`Monto = Tarifa × SubTotal`). **No existe ninguna excepción explícita para FEE.** La fórmula `SubTotal × (Tarifa/100)` implementada en el Incremento 3.2A fue deducida por analogía con REP. Esa analogía no constituye evidencia normativa suficiente.

### Reclasificación aplicada

| Escenario | Clasificación anterior | Clasificación correcta | Acción |
| :--- | :--- | :--- | :--- |
| FEE + IVA tarifa positiva (02, 03, 04, 08) | `VERIFICADA` | `INFERIDA` (AMB-FEE-01) | **Bloqueado** con `422 NORMATIVE_RULE_PENDING_VALIDATION` |
| FEE + IVA tarifa 0% (codigoTarifaIVA 01, 11) | `VERIFICADA` | `VERIFICADA` | Sin cambio — `0 × cualquier_base = 0` es trivialmente correcto |
| FEE + IVA exento (codigoTarifaIVA 10) | `VERIFICADA` | `VERIFICADA` | Sin cambio — pág. 42 lo establece explícitamente |

### Tarea 3 — MontoTotalLinea en FEE

`Monto` del IVA es Condición 1 en FEE (el campo existe en el XML del nodo `Impuesto`). `ImpuestoNeto` es Condición 4 (no existe en el XML). La fórmula `MontoTotalLinea = SubTotal + ImpuestoNeto` (pág. 47) se reduce a `MontoTotalLinea = SubTotal` cuando `ImpuestoNeto` es Condición 4. El `Monto` calculado del IVA en FEE no fluye a `ImpuestoNeto` ni a `MontoTotalLinea`. La implementación de `stage5-totales.ts` ya era correcta; no se requirió ningún cambio.

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/pipeline/stages/stage4-iva.ts` | Bloque FEE reemplazado: tarifa positiva lanza `DomainError(NORMATIVE_RULE_PENDING_VALIDATION, AMB-FEE-01)`; tarifa 0% retorna `Monto = 0` (R-IVA-FEE-01). JSDoc actualizado. |
| `src/domain/types/normative-status.ts` | `ambiguityId` extendido con `'AMB-FEE-01'`. |
| `docs/normativa/matriz-reglas.md` | R-IVA-FEE-01 actualizada: VERIFICADA solo para tarifa 0%. AMB-FEE-01 agregada: INFERIDA, bloqueada para tarifa positiva. |
| `docs/normativa/ambiguedades.md` | Sección AMB-FEE-01 agregada con evidencia normativa, análisis del vacío y comportamiento del sistema. |
| `tests/unit/application/fee-iva.test.ts` | Reescrito: tarifas positivas verifican bloqueo (`DomainError`); tarifa 0% y exenta verifican `Monto = 0`. |
| `tests/unit/pipeline/stage4-iva.test.ts` | T5 actualizado: tarifa positiva bloqueada; tarifa 0% (codigoTarifaIVA 01 y 11) verificada. |
| `tests/unit/pipeline/line-calculator.test.ts` | Test FEE actualizado: tarifa positiva bloqueada; tarifa 0% verificada. |
| `tests/unit/application/contract-doc-examples.test.ts` | Comentario del test FEE actualizado (R-IVA-04, no R-IVA-FEE-01). |

---

## Verificación de calidad — Incremento 3.2A

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `17` suites, `372` pruebas (`100%` pass), **97.79% Stmts, 93.67% Branch, 100% Funcs, 97.63% Lines**.

---

## Incremento 3.1 — Auditoría de fórmulas (correcciones)

### Discrepancias encontradas y causa raíz

| # | Campo / Regla | Implementación anterior (incorrecta) | Implementación corregida | Referencia normativa |
| :--- | :--- | :--- | :--- | :--- |
| 1 | R-ESP-03 fórmula | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` (Incremento 3.1 anterior) | `CantidadUnidadMedida × ImpuestoUnidad` — `CantidadUnidadMedida` es el total de litros gravados en la transacción, no litros por unidad de empaque | Pág. 43; `matriz-reglas.md` R-IMP-03 |
| 2 | R-ESP-05 fórmula | `(CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad` (una sola fórmula) | R-ESP-05A bebidas: `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)`. R-ESP-05B jabones: `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | Pág. 43 (Notas 10 y 13) |
| 3 | R-ESP-06 fórmula | `CantidadUnidadMedida × ImpuestoUnidad` | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | Pág. 44 |
| 4 | `addsToIvaBaseImponible` código 03 | `true` | `false` — pág. 37 lista explícitamente 02, 04, 05, 12; 03 no está | Pág. 37 |
| 5 | `addsToIvaBaseImponible` código 06 | `true` | `false` — pág. 37 lista explícitamente 02, 04, 05, 12; 06 no está | Pág. 37 |
| 6 | Distinción bebidas/jabones | No implementada | `tipoProductoEspecifico: 'BEBIDA_SIN_ALCOHOL' | 'JABON_TOCADOR'` obligatorio para código 05 | Pág. 43 |
| 7 | JSDoc `stage3-base-imponible.ts` | Mencionaba "03, 05, 06 o 12" | Corregido a "05 o 12" (los que realmente integran BaseImponible) | Pág. 37 |
| 8 | Nota `VolumenUnidadConsumo` | "Decimal 4,2 en pág. 40" | Corregido a "Decimal 7,2 en pág. 41" | Pág. 41 |

### Fórmulas verificadas (Anexo 1 v4.4)

| Regla | Código | Fórmula verificada | Integra BaseImponible | Referencia |
| :--- | :--- | :--- | :--- | :--- |
| R-ESP-03 | Código 03 Combustibles | `CantidadUnidadMedida × ImpuestoUnidad` | **No** | Pág. 43 |
| R-ESP-05A | 05 Bebidas sin alcohol | `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)` | **Sí** | Pág. 43 (Nota 10) |
| R-ESP-05B | 05 Jabones de tocador | `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | **Sí** | Pág. 43 (Nota 13) |
| R-ESP-06 | 06 Tabaco | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | **No** | Pág. 44 |
| R-ESP-12 | 12 Cemento | `SubTotal × (Tarifa / 100)` | **Sí** | Pág. 44 |
| R-BAS-01 | BaseImponible estándar | `SubTotal` (sin específicos que integren) | — | Pág. 37 |
| R-BAS-02 | BaseImponible con específicos | `SubTotal + Σ(Monto_05, Monto_12)` | — | Pág. 37 |

### Archivos modificados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/catalogs/tax-codes.ts` | `addsToIvaBaseImponible` corregido a `false` para códigos 03 y 06. Referencias normativas actualizadas con fórmulas correctas. |
| `src/domain/pipeline/stages/stage3-impuestos-especificos.ts` | Reescrito: fórmulas 03, 05A, 05B y 06 incluyen `Cantidad`. Separación R-ESP-05A/05B. `tipoProductoEspecifico` obligatorio para código 05. Validación de `cantidad` nula. Nota `VolumenUnidadConsumo` corregida a Decimal(7,2). |
| `src/domain/pipeline/stages/stage3-base-imponible.ts` | JSDoc corregido: "05 o 12" en lugar de "03, 05, 06 o 12". |
| `src/domain/pipeline/line-calculator.ts` | Pasa `input.cantidad` a `calcularImpuestosEspecificos`. |
| `src/domain/pipeline/line-calculation.types.ts` | `TaxInput` extendido con `tipoProductoEspecifico`. |
| `src/domain/types/calculation-context.ts` | `LineTaxInput` extendido con `tipoProductoEspecifico`. |
| `src/application/schemas/document-context.schema.ts` | `LineTaxSchema` extendido con `tipoProductoEspecifico`. |
| `src/application/services/line-calculation.service.ts` | Mapeo de `tipoProductoEspecifico` incluido. |
| `tests/unit/pipeline/stage3-impuestos-especificos.test.ts` | Reescrito con fórmulas correctas, `cantidad` en todos los calls, suites R-ESP-05A y R-ESP-05B separadas, verificación de `addsToIvaBaseImponible` para 03 y 06. |
| `tests/unit/application/specific-taxes-facade.test.ts` | Reescrito con fórmulas correctas, `tipoProductoEspecifico` en payloads, verificación de BaseImponible correcta para 03/06 vs 05/12. |

---

## Auditoría de contrato — Cierre de revisión (pre-Incremento 3.1)

### Decisión arquitectónica

`facturazen-api` es una **calculadora tributaria**, no una API de emisión. Su responsabilidad es reemplazar la lógica matemática de OutSystems. Los datos de construcción del comprobante ante Hacienda son responsabilidad del servicio de emisión.

`DocumentCalculationRequestSchema` mantiene `.strict()`. El servicio de emisión proyectará exclusivamente los campos del contrato de la calculadora antes de invocarla.

### Matriz de clasificación de campos

| Campo | Clasificación | Acción |
| :--- | :--- | :--- |
| `tipoDocumento` | CALCULATION_REQUIRED | Conservado — determina qué fórmulas y etapas aplican |
| `condicionVenta` | XML_ONLY | **Eliminado** del contrato de la calculadora |
| `informacionReferencia` | XML_ONLY | **Eliminado** del contrato de la calculadora |
| `cantidad`, `precioUnitario`, `montoTotal` | CALCULATION_REQUIRED | Conservados |
| `descuentos[].montoDescuento` | CALCULATION_REQUIRED | Conservado |
| `descuentos[].codigoDescuento` | CALCULATION_CONDITIONAL | Conservado |
| `descuentos[].naturalezaDescuento` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — ver nota (1) |
| `impuestos[].codigo` | CALCULATION_CONDITIONAL | Conservado |
| `impuestos[].tarifa`, `factorCalculoIVA` | CALCULATION_REQUIRED | Conservados |
| `impuestos[].datosImpuestoEspecifico.*` | CALCULATION_REQUIRED | Conservados |
| `impuestos[].exoneracion.tarifaExonerada` | CALCULATION_REQUIRED | Conservado |
| `codigoCABYS` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — ver nota (2) |
| `unidadMedida` | FUNCTIONAL_DEPENDENCY_POTENTIAL | Conservado — ver nota (3) |
| `detalle` | XML_ONLY | Sin cambio (`nullable().optional()`, ignorado) |
| `impuestos[].exoneracion.*` (excepto `tarifaExonerada`) | XML_ONLY | Sin cambio (`nullable().optional()`, ignorados) |

**Notas de clasificación FUNCTIONAL_DEPENDENCY_POTENTIAL:**

1. **`naturalezaDescuento`**: Actualmente solo es operando de validación estructural (obligatorio cuando `codigoDescuento === "99"`). No interviene en ninguna fórmula de cálculo. Sin embargo, si en el futuro se implementa lógica de selección de reglas basada en la naturaleza del descuento (ej. distinguir descuentos comerciales de financieros para tratamiento tributario diferenciado), podría convertirse en selector de tratamiento. Se conserva en el contrato; su clasificación definitiva se revisará en el Incremento que requiera esa lógica.

2. **`codigoCABYS`**: Actualmente no es operando de ninguna fórmula activa. Sin embargo, `R-IVA-02` (`INFERIDA`, aprobada) lo define como fallback para resolver `codigoTarifaIVA`/`tarifa` cuando el cliente los omite, consultando `CabysRepositoryPort`. Esta regla no está implementada en Fase 1 (el cliente siempre envía `codigoTarifaIVA`), pero el campo ya está en el contrato y en la `LINE_FIELD_CONDITION_MATRIX` con sus condiciones por `tipoDocumento`. Se conserva; su activación como operando depende de la implementación de `R-IVA-02`.

3. **`unidadMedida`**: Actualmente no es operando de ninguna fórmula. En el futuro podría ser necesario para validar la coherencia entre la unidad de medida de la línea y las unidades de los impuestos específicos (ej. confirmar que `CantidadUnidadMedida` en combustibles corresponde a litros, o que `VolumenUnidadConsumo` en bebidas corresponde a mL). Esta validación no está implementada ni es requerida por el Anexo 1 v4.4 de forma explícita, pero es una dependencia funcional potencial si se implementa validación semántica de unidades. Se conserva en el contrato.

### Cambios implementados (Auditoría de Contrato)

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/types/calculation-context.ts` | Eliminados `condicionVenta` e `informacionReferencia` de `DocumentCalculationContextInput`. Eliminado `ReferenceInfoInput` del tipo exportado. |
| `src/application/schemas/document-context.schema.ts` | Eliminados `condicionVenta`, `informacionReferencia` y `ReferenceInfoSchema` del esquema Zod. Eliminados imports de `CONDICION_VENTA_CODES` y `REFERENCE_CODES`. |
| `src/domain/rules/document-condition-validator.ts` | Eliminadas validaciones de `condicionVenta` (R-REP-01, Nota 5) e `informacionReferencia` (Nota 9, Nota 10). Eliminados imports de `condicion-venta.ts` y `reference-info.ts`. |
| `src/index.ts` | Eliminados `ReferenceInfoInput` y `ReferenceInfoSchema` de los exports públicos. |
| `tests/unit/application/contract-regression.test.ts` | **Nueva** — 9 pruebas de regresión que demuestran FE, NC, ND y REP calculando correctamente sin datos administrativos. |
| `tests/unit/application/line-calculation-service.test.ts` | Actualizados payloads y pruebas para eliminar `condicionVenta` e `informacionReferencia`. |
| `tests/unit/application/rep-monto-total-facade.test.ts` | Eliminados `condicionVenta`, `informacionReferencia` y `REP_REF_VALIDA`. Reemplazadas 2 pruebas de rechazo obsoletas por pruebas de comportamiento correcto. |
| `tests/unit/application/specific-taxes-facade.test.ts` | Eliminados `condicionVenta` e `informacionReferencia` de todos los payloads. |
| `tests/unit/catalogs-and-conditions.test.ts` | Actualizadas pruebas de `validateDocumentConditions` para reflejar el contrato simplificado. |
| `tests/unit/normative-guard.test.ts` | Eliminado `condicionVenta` del payload de prueba. |

### Catálogos conservados

`condicion-venta.ts` y `reference-info.ts` **permanecen en el código** como catálogos normativos verificados. Sus funciones (`assertCondicionVentaAllowedForDocument`, `isReferenceCode`, etc.) siguen exportadas desde `src/index.ts` para uso del servicio de emisión. Solo se retiraron del contrato de entrada de la calculadora.

### Decisiones de cierre de revisión

1. **`.strict()` confirmado**: `DocumentCalculationRequestSchema` mantiene `.strict()`. El servicio de emisión proyectará exclusivamente los campos del contrato de la calculadora.

2. **`codigoCABYS`, `unidadMedida` y `naturalezaDescuento` reclasificados**: Ninguno es XML_ONLY. Los tres se clasifican como `FUNCTIONAL_DEPENDENCY_POTENTIAL` — no son operandos activos de ninguna fórmula en el estado actual, pero tienen dependencias funcionales potenciales documentadas que justifican su permanencia en el contrato. Ver notas (1), (2) y (3) en la matriz de clasificación.

### Escenarios todavía bloqueados (sin cambio)

| Regla | Código | Razón |
| :--- | :--- | :--- |
| AMB-01 | 04 Bebidas Alcohólicas | Contradicción dimensional en `Proporcion` |
| AMB-02 | 02 Selectivo de Consumo | Fórmula no definida en el Anexo 1 |
| R-ESP-99 | 99 Otros | Sin fórmula normativa |

---

## Verificación de calidad — Incremento 3.1 (correcciones)

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `15` suites, `335` pruebas (`100%` pass), **97.75% Stmts, 94.57% Branch, 100% Funcs, 98.65% Lines**.

---

## Verificación de calidad — Auditoría de contrato

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `15` suites, `319` pruebas (`100%` pass), **97.80% Stmts, 94.19% Branch, 100% Funcs, 98.76% Lines**.

---

## Incremento 3.1 — Impuestos Específicos Verificados (resumen)

### Objetivo

Implementar los impuestos específicos con fórmula 100% **VERIFICADA** en el Anexo 1 v4.4 (págs. 43–44) e integrarlos en el pipeline mediante la nueva Etapa 3a y la regla R-BAS-02.

### Reglas implementadas

| Regla | Código | Fórmula | Referencia normativa | Estado |
| :--- | :--- | :--- | :--- | :--- |
| `R-ESP-03` | `03` Combustibles | `CantidadUnidadMedida × ImpuestoUnidad` | Pág. 43 | **VERIFICADA** |
| `R-ESP-05` | `05` Bebidas sin alcohol / Jabones | `(CantidadUnidadMedida / VolumenUnidadConsumo) × ImpuestoUnidad` | Pág. 43 | **VERIFICADA** |
| `R-ESP-06` | `06` Tabaco | `CantidadUnidadMedida × ImpuestoUnidad` | Pág. 44 | **VERIFICADA** |
| `R-ESP-12` | `12` Cemento | `SubTotal × (Tarifa / 100)` | Pág. 44 | **VERIFICADA** |
| `R-BAS-02` | BaseImponible con específicos | `SubTotal + Σ(ImpuestosEspecíficos)` | Pág. 37 | **VERIFICADA** |

### Reglas bloqueadas (sin cambio)

| Regla | Código | Razón |
| :--- | :--- | :--- |
| `AMB-01` | `04` Bebidas Alcohólicas | Contradicción dimensional en `Proporcion` |
| `AMB-02` | `02` Selectivo de Consumo | Fórmula no definida en el Anexo 1 |
| `R-ESP-99` | `99` Otros | Sin fórmula normativa |

### Cambios implementados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/pipeline/stages/stage3-impuestos-especificos.ts` | **Nuevo** — Etapa 3a: cálculo de impuestos específicos 03, 05, 06, 12. |
| `src/domain/pipeline/stages/stage3-base-imponible.ts` | Agregada R-BAS-02: `BaseImponible = SubTotal + sumaImpuestosEspecificos`. Nuevo parámetro `sumaImpuestosEspecificos`. |
| `src/domain/pipeline/line-calculator.ts` | Integrada Etapa 3a antes de Etapa 3b; resultados específicos combinados con IVA. |
| `src/domain/pipeline/line-calculation.types.ts` | `TaxInput` extendido con `datosImpuestoEspecifico` (campos `cantidadUnidadMedida`, `volumenUnidadConsumo`, `impuestoUnidad`). |
| `src/domain/pipeline/stages/stage4-iva.ts` | Eliminado bloqueo de códigos distintos de `'01'`; los específicos se omiten silenciosamente (ya procesados en Etapa 3a). |
| `src/application/services/line-calculation.service.ts` | Mapeo de `datosImpuestoEspecifico` incluido en el mapeo de impuestos. |
| `tests/unit/pipeline/stage3-impuestos-especificos.test.ts` | **Nueva** — 40 pruebas unitarias de la Etapa 3a. |
| `tests/unit/pipeline/stage3-base-imponible.test.ts` | Actualizado — Agregadas pruebas de R-BAS-02; renombrado describe a "Etapa 3b". |
| `tests/unit/application/specific-taxes-facade.test.ts` | **Nueva** — 18 pruebas de integración de fachada. |
| `tests/unit/pipeline/stage4-iva.test.ts` | Actualizada prueba obsoleta del Incremento 2 (código 03 ya no lanza error en stage4-iva). |

### Decisiones de arquitectura

1. **Etapa 3a separada de Etapa 3b**: Los impuestos específicos se calculan en un módulo independiente (`stage3-impuestos-especificos.ts`) antes de la BaseImponible. Esto mantiene la cohesión y permite que R-BAS-02 reciba la suma ya calculada.

2. **`stage4-iva.ts` omite silenciosamente los específicos**: En lugar de lanzar error, los códigos 03/05/06/12 se saltan con `continue`. El NormativeGuard sigue bloqueando los códigos CONFLICTIVOS/PENDIENTES (02, 04, 99) antes de llegar al pipeline.

3. **`TaxResult` unificado**: Los impuestos específicos y el IVA comparten el mismo tipo `TaxResult`. Los específicos tienen `codigoTarifaIVA: null` y `esAsumidoPorEmisor: false`. El orden en el array es: específicos primero, IVA después.

4. **`sumaParaBaseImponible` usa `STAGE_4_BASE_IMPONIBLE`**: La suma intermedia de impuestos específicos se redondea en el mismo checkpoint que BaseImponible para mantener consistencia con la política de redondeo.

---

## Verificación de calidad — Incremento 3.1

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `14` suites, `313` pruebas (`100%` pass), **97.88% Stmts, 94.61% Branch, 100% Funcs, 98.80% Lines**.

---

## Incremento 2 — Corrección final del contrato REP

### Problema resuelto

El Incremento 2 documentaba una limitación: `LineCalculationService` usaba `linea.precioUnitario` como proxy para `montoTotalREP`, pero `precioUnitario` es Condición 4 en REP y el validador lo rechazaba. El flujo REP no era funcional de extremo a extremo a través de la fachada pública.

### Cambios implementados

| Archivo | Cambio |
| :--- | :--- |
| `src/domain/types/calculation-context.ts` | Agregado `montoTotal?: string` a `LineDetailInput` — campo de entrada explícito para REP (R-LIN-02). |
| `src/application/schemas/document-context.schema.ts` | Agregado `montoTotal` a `LineDetailSchema` (opcional en Zod; la obligatoriedad en REP se valida en la capa de condiciones). |
| `src/domain/rules/document-condition-validator.ts` | Agregada `validateMontoTotalInput()`: obliga `montoTotal` en REP y lo rechaza en FE/FEE/FEC/TE/NC/ND. Excluye `codigoTarifaIVA` y `tarifa` de la verificación de Condición 4 en REP (son parámetros del contrato interno de cálculo, no campos XML). Excluye REP de la validación de `allowedDocumentTypes` para `codigoTarifaIVA`. |
| `src/application/services/line-calculation.service.ts` | Mapea `linea.montoTotal` → `montoTotalREP` (reemplaza el incorrecto `linea.precioUnitario`). |
| `src/domain/catalogs/tax-codes.ts` | Corregido `forbiddenDocumentTypes` para código `'01'`: IVA no está prohibido en REP (el nodo Impuesto es Condición 2 y `Codigo` es Condición 1 cuando el nodo está presente, pág. 37). |
| `tests/unit/application/rep-monto-total-facade.test.ts` | Nueva suite de 32 pruebas de integración de la fachada para REP. |
| `tests/unit/application/line-calculation-service.test.ts` | Actualizados 3 tests que esperaban rechazo de `codigoTarifaIVA`/`tarifa` en REP. |
| `tests/unit/catalogs-and-conditions.test.ts` | Agregado `montoTotal` al payload REP válido del test. |

### Decisión de diseño: parámetros de cálculo vs. campos XML

`codigoTarifaIVA` y `tarifa` son Condición 4 en el **XML del REP** (pág. 37), pero son **parámetros del contrato interno de cálculo** requeridos por la fórmula R-IVA-06 (`SubTotal × Tarifa/100`, pág. 42). El validador de Condición 4 aplica exclusivamente a campos que representan nodos XML del comprobante; los parámetros de cálculo internos se validan en la capa de servicio (`mapearImpuestosREP`).

---

## Verificación de calidad — Corrección final REP

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `12` suites, `248` pruebas (`100%` pass), **98.03% Stmts, 94.13% Branch, 100% Funcs, 98.66% Lines**.

---

## Incremento 2 — Resumen (cerrado)

| Componente | Archivo Principal | Estado | Cobertura v8 |
| :--- | :--- | :--- | :--- |
| **Tipos del Pipeline** | [`src/domain/pipeline/line-calculation.types.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/line-calculation.types.ts) | **Cerrado** | N/A (solo tipos) |
| **Etapa 1 — MontoTotal** | [`src/domain/pipeline/stages/stage1-monto-total.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage1-monto-total.ts) | **Cerrado** | 95.65% |
| **Etapa 2 — Descuentos + SubTotal** | [`src/domain/pipeline/stages/stage2-descuentos.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage2-descuentos.ts) | **Cerrado** | 93.75% |
| **Etapa 3 — BaseImponible** | [`src/domain/pipeline/stages/stage3-base-imponible.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage3-base-imponible.ts) | **Cerrado** | 100% |
| **Etapa 4 — IVA General** | [`src/domain/pipeline/stages/stage4-iva.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage4-iva.ts) | **Cerrado** | 93.15% |
| **Etapa 5 — Totales** | [`src/domain/pipeline/stages/stage5-totales.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage5-totales.ts) | **Cerrado** | 100% |
| **Orquestador DAG** | [`src/domain/pipeline/line-calculator.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/line-calculator.ts) | **Cerrado** | 100% |
| **Fachada de Aplicación** | [`src/application/services/line-calculation.service.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/application/services/line-calculation.service.ts) | **Cerrado** | 84.21% |
| **Índice del Paquete** | [`src/index.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/index.ts) | **Actualizado** | N/A |

---

## Verificación de calidad — Cierre definitivo Incremento 2

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `11` suites, `216` pruebas (`100%` pass), **97.33% Stmts, 92.52% Branch, 100% Funcs, 97.94% Lines**.

---

## Incremento 2 — Correcciones del cierre definitivo

### Correción normativa: `Impuesto.Codigo` en REP

- **Error:** `LINE_FIELD_CONDITION_MATRIX` tenía `'impuesto.codigo': { ..., REP: 4 }` (Condición 4).
- **Correcto:** Pág. 37 del Anexo 1 v4.4 establece Condición 1 en REP cuando el nodo Impuesto está presente.
- **Archivos corregidos:** `document-types.ts`, `line-calculation.types.ts` (`TaxInputREP` con `codigo: TaxCode` obligatorio; `TaxResult.codigo: TaxCode` no nullable), `stage4-iva.ts` (propaga `imp.codigo` en lugar de `null`), `line-calculation.service.ts` (mapeo incluye `codigo`).

### Tarea A: Rechazo explícito de nodo Impuesto sin `Codigo` en REP

- **Problema:** El `flatMap` en `line-calculation.service.ts` descartaba silenciosamente impuestos REP sin `codigo`.
- **Corrección:** Reemplazado por `mapearImpuestosREP()` que lanza `DomainError(MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE)` cuando el nodo Impuesto está presente sin `codigo`.

### Tarea B: `LineCalculationService` exportado como API pública

- **Problema:** `LineCalculationService` no estaba exportado desde `src/index.ts`.
- **Corrección:** Agregado al índice del paquete. `calcularLinea` (función interna) sigue sin exportarse.

### Corrección normativa: `CodigoTarifaIVA` y `Tarifa` en REP

- **Error anterior:** `LINE_FIELD_CONDITION_MATRIX` tenía `'impuesto.codigoTarifaIVA': { ..., REP: 4 }` y `'impuesto.tarifa': { ..., REP: 4 }` (Condición 4).
- **Correcto:** Pág. 38 del Anexo 1 v4.4 establece Condición 2 (condicional) en REP para ambos campos, igual que en los demás comprobantes.
- **Archivos corregidos:**
  - `document-types.ts`: `LINE_FIELD_CONDITION_MATRIX` — `REP: 2` para `impuesto.codigoTarifaIVA` e `impuesto.tarifa`.
  - `iva-tariffs.ts`: `ALL_IVA_DOCS` y `DOMESTIC_IVA_DOCS` incluyen `'REP'`.
  - `document-condition-validator.ts`: eliminados los workarounds `if (tipoDocumento !== 'REP')` — ya no son necesarios con la matriz correcta.
  - `line-field-condition-matrix.test.ts`: fixtures corregidos a `REP: 2`; `repInexistentes` actualizado.
  - Comentarios desactualizados en suites de prueba actualizados.

- **Antes:** El servicio mapeaba `linea.precioUnitario` a `montoTotalREP`, pero `precioUnitario` es Condición 4 en REP y el validador lo rechazaba. El flujo REP no era funcional de extremo a extremo.
- **Ahora:** `LineDetailInput` tiene `montoTotal` como campo de entrada explícito. El validador lo exige en REP y lo rechaza en otros tipos. El servicio lo mapea correctamente a `montoTotalREP`. **Limitación resuelta.**

---

## Incremento 1 — Resumen (cerrado)

| Componente | Archivo Principal | Estado | Cobertura v8 |
| :--- | :--- | :--- | :--- |
| **Matriz de Condiciones `LINE_FIELD_CONDITION_MATRIX`** | [`src/domain/catalogs/document-types.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/catalogs/document-types.ts) | **Cerrado** | 100% |
| **Trazabilidad y Estado Normativo** | [`src/domain/types/normative-status.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/types/normative-status.ts) | **Cerrado** | 100% |
| **Jerarquía de Errores de Dominio** | [`src/domain/errors/domain.error.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/errors/domain.error.ts) | **Cerrado** | 100% |
| **Política Centralizada de Redondeo** | [`src/domain/value-objects/rounding-policy.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/value-objects/rounding-policy.ts) | **Cerrado** | 100% |
| **Value Objects Decimales** | [`src/domain/value-objects/decimal-values.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/value-objects/decimal-values.ts) | **Cerrado** | 98.63% |
| **Catálogos Oficiales v4.4** | `src/domain/catalogs/` | **Cerrado** | 100% |
| **Validador de Condiciones Normativas** | [`src/domain/rules/document-condition-validator.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/rules/document-condition-validator.ts) | **Cerrado** | 100% |
| **Guardia Normativa Independiente** | [`src/domain/rules/normative-guard.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/rules/normative-guard.ts) | **Cerrado** | 100% |
| **Esquemas Estructurales Zod** | [`src/application/schemas/document-context.schema.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/application/schemas/document-context.schema.ts) | **Cerrado** | 100% |

---

## Incremento 1 — Reglas bloqueadas por `NormativeGuard` al cierre

Ninguna de las siguientes reglas se ejecuta en producción; todas disparan `NormativePendingValidationError` (`NORMATIVE_RULE_PENDING_VALIDATION`):

1. **`AMB-01` (`CONFLICTIVA`):** Impuesto Específico de Bebidas Alcohólicas (`Codigo = "04"`).
2. **`AMB-02` (`PENDIENTE`):** Impuesto Selectivo de Consumo (`Codigo = "02"`).
3. **`AMB-03` (`CONFLICTIVA` en tarifa `"07"`):** `CodigoTarifaIVA = "07"` (Transitorio 8%) en `NC`/`ND`.
4. **`AMB-05` (`CONFLICTIVA` / `PENDIENTE`):** Exoneración sobre Bienes Usados, regalías/bonificaciones o impuestos específicos.
5. **`AMB-06` (`CONFLICTIVA`):** Descuento código `"02"` y combinación de descuentos `"01"`/`"03"` con otros descuentos.
6. **`AMB-07` (`PENDIENTE`):** Regalía/bonificación parcial — descuento único `"01"`/`"03"` que no cubre el 100% de `MontoTotal`. Bloqueado en el pipeline (Etapa 4, `stage4-iva.ts`).
7. **`R-ESP-99` (`PENDIENTE`):** Impuesto código `"99"` (*Otros*).
8. **Incremento 2 — Scope:** Códigos de impuesto distintos de `"01"` (IVA General) rechazan con `NORMATIVE_RULE_PENDING_VALIDATION` hasta el Incremento 3.

> **Nota:** Esta lista corresponde al estado al cierre del Incremento 1. Los bloqueos adicionales agregados en los Incrementos 3.x están documentados en las secciones correspondientes de este archivo y en `docs/normativa/ambiguedades.md`.

---

## Incremento 2 — Resumen con correcciones bloqueantes

| Componente | Archivo Principal | Estado | Cobertura v8 |
| :--- | :--- | :--- | :--- |
| **Tipos del Pipeline** | [`src/domain/pipeline/line-calculation.types.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/line-calculation.types.ts) | **Corregido** | N/A (solo tipos) |
| **Etapa 1 — MontoTotal** | [`src/domain/pipeline/stages/stage1-monto-total.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage1-monto-total.ts) | **Sin cambios** | 95.65% |
| **Etapa 2 — Descuentos + SubTotal** | [`src/domain/pipeline/stages/stage2-descuentos.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage2-descuentos.ts) | **Sin cambios** | 93.75% |
| **Etapa 3 — BaseImponible** | [`src/domain/pipeline/stages/stage3-base-imponible.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage3-base-imponible.ts) | **Sin cambios** | 100% |
| **Etapa 4 — IVA General** | [`src/domain/pipeline/stages/stage4-iva.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage4-iva.ts) | **Corregido (T1, T3, T4, T5)** | 90.41% |
| **Etapa 5 — Totales** | [`src/domain/pipeline/stages/stage5-totales.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/stages/stage5-totales.ts) | **Sin cambios** | 100% |
| **Orquestador DAG** | [`src/domain/pipeline/line-calculator.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/pipeline/line-calculator.ts) | **Corregido (T2)** | 100% |
| **Fachada de Aplicación** | [`src/application/services/line-calculation.service.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/application/services/line-calculation.service.ts) | **Nuevo (T2)** | 71.42% |

---

## Verificación de calidad — Incremento 2 (post-correcciones)

- **Build (`npm run build`):** Exitoso (`0` errores).
- **Typecheck (`npm run typecheck`):** Exitoso (`0` errores).
- **Lint (`npm run lint`):** Exitoso (`0` errores).
- **Formato (`npm run format:check`):** Exitoso.
- **Pruebas y Cobertura (`npm run test:coverage`):** `10` suites, `173` pruebas (`100%` pass), **96.4% Stmts, 88.72% Branch, 97.64% Funcs, 97.23% Lines**.

---

## Incremento 1 — Resumen (cerrado, referencia histórica)

> Esta sección es una referencia histórica del estado al cierre del Incremento 1. El Incremento 2 ya está completado; ver sección anterior.

| Componente | Archivo Principal | Estado | Cobertura v8 |
| :--- | :--- | :--- | :--- |
| **Matriz de Condiciones `LINE_FIELD_CONDITION_MATRIX`** | [`src/domain/catalogs/document-types.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/catalogs/document-types.ts) | **Cerrado** | 100% |
| **Trazabilidad y Estado Normativo** | [`src/domain/types/normative-status.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/types/normative-status.ts) | **Cerrado** | 100% |
| **Jerarquía de Errores de Dominio** | [`src/domain/errors/domain.error.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/errors/domain.error.ts) | **Cerrado** | 100% |
| **Política Centralizada de Redondeo** | [`src/domain/value-objects/rounding-policy.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/value-objects/rounding-policy.ts) | **Cerrado** | 100% |
| **Value Objects Decimales** | [`src/domain/value-objects/decimal-values.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/value-objects/decimal-values.ts) | **Cerrado** | 98.63% |
| **Catálogos Oficiales v4.4** | `src/domain/catalogs/` | **Cerrado** | 100% |
| **Validador de Condiciones Normativas** | [`src/domain/rules/document-condition-validator.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/rules/document-condition-validator.ts) | **Cerrado** | 98.46% |
| **Guardia Normativa Independiente** | [`src/domain/rules/normative-guard.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/domain/rules/normative-guard.ts) | **Cerrado** | 100% |
| **Esquemas Estructurales Zod** | [`src/application/schemas/document-context.schema.ts`](file:///home/eduardo/git/centauro/facturazen-api/src/application/schemas/document-context.schema.ts) | **Cerrado** | 100% |
