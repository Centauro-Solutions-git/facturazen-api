# Glosario de Convenciones — `facturazen-api`

Este documento explica los prefijos, identificadores y términos técnicos usados en el código, las pruebas y la documentación del proyecto. Es el punto de entrada recomendado para desarrolladores nuevos.

---

## Prefijos de reglas tributarias

Las reglas tributarias tienen identificadores con prefijo que indica su categoría funcional. Se definen en [`normativa/matriz-reglas.md`](matriz-reglas.md).

| Prefijo | Significado | Ejemplos |
| :--- | :--- | :--- |
| `R-GEN` | Reglas generales de precisión, redondeo y perfil documental | `R-GEN-01` (aritmética decimal), `R-GEN-03` (validación de perfil) |
| `R-LIN` | Cálculo de importes base de línea: `MontoTotal` y `SubTotal` | `R-LIN-01` (MontoTotal estándar), `R-LIN-02` (MontoTotal en REP) |
| `R-DES` | Descuentos: estructura, cascada y restricciones | `R-DES-01` (validación), `R-DES-02` (cascada), `R-DES-03` (porcentaje) |
| `R-BAS` | `BaseImponible`: cálculo estándar, editable e inexistente | `R-BAS-01` (estándar), `R-BAS-02` (editable), `R-BAS-03` (FEE/REP) |
| `R-IMP` | Impuestos específicos (códigos 02, 03, 04, 05, 06, 12, 99) | `R-IMP-03` (combustibles), `R-IMP-05A` (bebidas), `R-IMP-12` (cemento) |

> **Nota de equivalencia R-IMP / R-ESP:** Los identificadores `R-IMP-*` son los identificadores documentales usados en `docs/normativa/matriz-reglas.md`. El código fuente y el campo `reglasAplicadas` de la salida pública usan `R-ESP-*` (p. ej. `R-ESP-03`, `R-ESP-05A`, `R-ESP-12`). Ambos identificadores son equivalentes y se refieren a las mismas reglas. Los identificadores públicos (`R-ESP-*`) no se renombran para no romper consumidores existentes.
| `R-IVA` | Impuesto al Valor Agregado (códigos 01, 07, 08) | `R-IVA-03` (IVA estándar), `R-IVA-07` (especial), `R-IVA-08` (bienes usados) |
| `R-EXO` | Exoneraciones de impuesto | `R-EXO-01` (cálculo verificado), `R-EXO-02` (bloqueo de escenarios ambiguos) |
| `R-ASU` | `ImpuestoAsumidoEmisorFabrica` | `R-ASU-01` |
| `R-NET` | `ImpuestoNeto` | `R-NET-01` |
| `R-TOT` | `MontoTotalLinea` | `R-TOT-01` |
| `R-RES` | Totales del `ResumenFactura` (Fase 2) | `R-RES-05` (TotalVenta), `R-RES-11` (TotalComprobante), `R-RES-OC` (OtrosCargos) |
| `R-REP` | Reglas específicas del tipo de comprobante REP | `R-REP-01` (CondicionVenta) |
| `AMB` | Ambigüedad normativa registrada — escenario bloqueado en producción | `AMB-01` (bebidas alcohólicas), `AMB-5C-01` (categorías exoneradas) |

---

## Estados normativos

Cada regla tiene un estado que determina si puede ejecutarse en producción. Ver política completa en [`normativa/ambiguedades.md`](ambiguedades.md).

| Estado | Significado | Ejecutable en producción |
| :--- | :--- | :--- |
| `VERIFICADA` | Regla y fórmula explícitamente sustentadas en el Anexo 1 v4.4 sin contradicción | ✅ Sí |
| `INFERIDA` | Regla derivada del contrato interno de la API o de fuentes secundarias; no enunciada literalmente en el Anexo 1 | Solo si está aprobada expresamente como decisión de contrato |
| `CONFLICTIVA` | El propio PDF oficial presenta disposiciones contradictorias | ❌ No — bloqueada con `422 NORMATIVE_RULE_PENDING_VALIDATION` |
| `PENDIENTE` | Remite a leyes externas, carece de fórmula explícita o requiere confirmación de Hacienda | ❌ No — bloqueada con `422 NORMATIVE_RULE_PENDING_VALIDATION` |

---

## Condiciones de campo (Anexo 1 v4.4)

El Anexo 1 define cuatro condiciones para cada campo según el tipo de comprobante:

| Condición | Nombre | Significado en el código |
| :--- | :--- | :--- |
| 1 | Obligatorio | El campo debe estar presente y con valor válido |
| 2 | Condicional | El campo es opcional; su presencia depende de otros campos o del contexto |
| 4 | Inexistente | El campo no existe para ese tipo de comprobante; se omite del JSON de salida (nunca `null`) |

> La condición 3 (Opcional sin restricción) no aparece en los campos implementados actualmente.

---

## Tipos de comprobante

| Código | Nombre completo |
| :--- | :--- |
| `FE` | Factura Electrónica |
| `FEE` | Factura Electrónica de Exportación |
| `FEC` | Factura Electrónica de Compra |
| `TE` | Tiquete Electrónico |
| `NC` | Nota de Crédito Electrónica |
| `ND` | Nota de Débito Electrónica |
| `REP` | Recibo Electrónico de Pago |

---

## Términos técnicos del proyecto

| Término | Definición |
| :--- | :--- |
| **Fase funcional** | Agrupación de capacidades: Fase 1 = cálculo por línea; Fase 2 = cálculo documental (ResumenFactura). Independiente del número de incremento. |
| **Incremento** | Unidad de trabajo implementable y verificable. La numeración es histórica y no se renumera. |
| **Guardia Normativa** | Componente en `src/domain/rules/normative-guard.ts` que intercepta cualquier escenario `CONFLICTIVA` o `PENDIENTE` y lanza `NormativePendingValidationError`. Ninguna regla no verificada puede ejecutarse en producción. |
| **Pipeline DAG** | Grafo acíclico dirigido de etapas de cálculo por línea (Fase 1). Cada etapa recibe el contexto de la anterior y produce campos nuevos. |
| **CAByS** | Catálogo de Bienes y Servicios del Ministerio de Hacienda. Código de 13 dígitos que identifica el bien o servicio. El primer dígito determina la clasificación: 5–9 → SERVICIO; 0–4 → MERCANCIA. |
| **Decimal(18,5)** | Tipo numérico de los campos monetarios del Anexo 1: hasta 18 dígitos totales con exactamente 5 decimales. Implementado con `decimal.js` (40 dígitos de precisión, `ROUND_HALF_UP`). Prohibido usar `number` IEEE 754 para operaciones monetarias. |
| **Campo XML vs campo interno** | Los campos XML son los nodos del comprobante electrónico que Hacienda valida (p. ej. `MontoTotal`, `BaseImponible`). Los campos internos de cálculo son valores intermedios que no aparecen en el XML (p. ej. acumuladores de etapa). Las fórmulas del Anexo 1 se refieren siempre a campos XML. |
| **`toFixedString()`** | Método de `DecimalMoney` que serializa el valor a string con exactamente 5 decimales (p. ej. `"1000000.00000"`). Usado en el serializador HTTP para cumplir el contrato externo. |
| **`AMB-NN`** | Identificador de ambigüedad normativa registrada. Formato: `AMB-` seguido de número secuencial o sufijo descriptivo (p. ej. `AMB-5C-01`, `AMB-FEE-01`). Ver [`normativa/ambiguedades.md`](ambiguedades.md). |

---

## Navegación relacionada

- [`normativa/matriz-reglas.md`](matriz-reglas.md) — catálogo completo de reglas con estado normativo y fórmulas
- [`normativa/ambiguedades.md`](ambiguedades.md) — escenarios bloqueados con análisis detallado
- [`arquitectura/vision-general.md`](../arquitectura/vision-general.md) — capas, componentes y flujo del sistema
- [`contratos/servicios-calculo.md`](../contratos/servicios-calculo.md) — contrato TypeScript de entrada y salida
