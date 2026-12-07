---
title: "Validación comparativa del cálculo documental — Factura Zen 3.0 vs. OutSystems — Ronda 1"
date: 2026-11-27
updated: 2026-11-30
version: "1.2"
status: "Para revisión del equipo de Arquitectura"
classification: "Uso interno"
scope: "Cálculo documental /v1/calculos/documento"
---

# Validación comparativa del cálculo documental — Factura Zen 3.0 vs. OutSystems

**Sesión:** viernes 27 de noviembre de 2026 · **Ronda:** 1  
**Participantes:** Eduardo Trejos Navarro y Ricardo Alvarado Carvajal  
**Sistemas comparados:** calculadora tributaria Factura Zen 3.0 (**FZ**) y sistema de facturación existente en **OutSystems (OS)**  
**Propósito:** presentar al equipo de Arquitectura los escenarios evaluados, los **resultados de cálculo de documento** y los comentarios relevantes surgidos durante la reunión.

> **Alcance:** Este documento se concentra en los resultados del comprobante (`ResumenFactura` y, principalmente, `TotalComprobante`) y las validaciones que impiden generarlo. **No evalúa por separado el endpoint `/v1/calculos/lineas`**, la construcción de XML, la firma digital ni la aceptación por Hacienda. Los campos de línea mencionados se usan solamente cuando explican un resultado documental.

## 1. Resultado ejecutivo

La comparación conjunta evidenció **coincidencia de los resultados documentales en los 14 escenarios que obtuvieron un total numérico**. Se registró **un caso rechazado por una restricción normativa de FZ (caso 10)** y **un caso sin resultado de cálculo documental comparable (caso 14)**.

| Clasificación | Casos | Resultado |
|---|---|---|
| **Coincidencia de cálculo documental en la sesión** | 01–09, 11–13, **15–16** | **14 casos**; sin diferencias monetarias reportadas entre OS y FZ |
| **Validación normativa / cálculo no generado** | 10 | FZ devuelve `UNPROCESSABLE_REQUEST` con `AMB-03` |
| **No evaluado con resultado comparable** | 14 | Descuentos múltiples/cascada; en la evidencia figura como no implementado en FZ |

**Aclaración expresa de los casos 15 y 16:** **ambos coinciden con OutSystems** en los importes de exoneración, impuesto neto y total del comprobante. **No constituyen defectos, diferencias ni casos pendientes de corrección.**

El resultado es una **validación comparativa manual en reunión** basada en capturas y notas. No se presenta como una comparación automatizada de payloads exportados desde ambos sistemas ni como una certificación fiscal externa.

## 2. Contexto y evidencia

### 2.1 Metodología de la sesión

1. Se prepararon escenarios tributarios de complejidad creciente.
2. Ricardo reprodujo las operaciones en la aplicación actual de OutSystems.
3. Eduardo ejecutó los escenarios equivalentes en FZ y contrastó los importes del comprobante.
4. Se registraron las coincidencias, el rechazo normativo, el escenario no ejecutado y comentarios sobre el comportamiento histórico de OS.

Los escenarios básicos emplearon **cantidad 5 × precio unitario ₡800 = ₡4.000**, salvo las modificaciones indicadas en cada caso. Se trabajó con la versión normativa `4.4`, según las respuestas conservadas.

### 2.2 Fuentes

| ID | Documento | Evidencia |
|---|---|---|
| **E1** | `Calculadora vs OS.pdf` (32 páginas) : https://docs.google.com/document/d/1a7JWy9Av1W2XZMbWBp_1NyZpe-lDeVsOTnsSe31iLuQ/edit?usp=sharing| Casos 1–16, pantallas de OS y salidas de FZ, incluyendo `resumen.totalComprobante` y otros totales documentales |
| **E2** | `Pruebas _ Calculadora vs OS _ Round 1 - 2026_11_27 13_31 CST - Notas de Gemini (1).pdf` (4 páginas): https://docs.google.com/document/d/1vi4AIoMY8byuM4p4s4Je-o04ufW63U_Y92eA65_GpnU/edit?usp=sharing| Desarrollo de la reunión, resultados comentados, observaciones y tiempos aproximados |
| **E3** | Confirmación de Eduardo posterior a la sesión | Los resultados de los **casos 15 y 16 coincidieron**; el interés de la revisión es exclusivamente el **cálculo de documento** |

**Integridad de archivos de evidencia:**

- E1 — SHA-256 `2d82aa79ec53e8962d0023ac371a9ec4385b8ada1b8a509da7016e6761759d8e`
- E2 — SHA-256 `906c8c171f40aa8b6da22e114f634d0a221c232a7972487e1680d2fcd5a02afb`

Las notas E2 son una síntesis generada por Gemini; los comentarios se parafrasean y deben contrastarse con la grabación si se necesita una cita literal. No se conservaron en estas fuentes el commit exacto de FZ ni una exportación estructurada completa del resultado de OS.

## 3. Matriz de los 16 casos — cálculo de documento

**Importes en colones (CRC), expresados con cinco decimales, como aparecen en FZ.** En los escenarios con IVA, `IVA bruto` es un dato explicativo; el principal resultado contrastado es **`resumen.totalComprobante`**. Los campos sin importe exonerado se indican con `—`.

| Caso | Tipo | Escenario | IVA bruto | Exoneración | Impuesto documental neto (`TotalImpuesto`) | **TotalComprobante FZ** | Evaluación de reunión | E1 |
|---:|---|---|---:|---:|---:|---:|---|---|
| **01** | FE | IVA 13 %, tarifa `08` | 520.00000 | — | 520.00000 | **4520.00000** | Coincide con OS | pp. 1–2 |
| **02** | FE | IVA 0,5 %, tarifa `09` | 20.00000 | — | 20.00000 | **4020.00000** | Coincide con OS | pp. 3–4 |
| **03** | FE | Exento, tarifa `10` | 0.00000 | — | 0.00000 | **4000.00000** | Coincide con OS | pp. 5–6 |
| **04** | FE | IVA 1 %, tarifa `02` | 40.00000 | — | 40.00000 | **4040.00000** | Coincide con OS | pp. 7–8 |
| **05** | FE | IVA 2 %, tarifa `03` | 80.00000 | — | 80.00000 | **4080.00000** | Coincide con OS | pp. 9–10 |
| **06** | FE | IVA 4 %, tarifa `04` | 160.00000 | — | 160.00000 | **4160.00000** | Coincide con OS | pp. 11–12 |
| **07** | FE | Tarifa cero `01` | 0.00000 | — | 0.00000 | **4000.00000** | Coincide con OS | pp. 13–15 |
| **08** | NC | Transitoria 0 %, tarifa `05` | 0.00000 | — | 0.00000 | **4000.00000** | Coincide con OS, bajo NC | pp. 15–17 |
| **09** | NC | Transitoria 4 %, tarifa `06` | 160.00000 | — | 160.00000 | **4160.00000** | Coincide con OS, bajo NC | pp. 18–20 |
| **10** | NC | Transitoria 8 %, tarifa `07` | — | — | — | **No generado** | Bloqueo normativo de FZ (`AMB-03`) | pp. 20–21 |
| **11** | FE | No sujeto, tarifa `11` | 0.00000 | — | 0.00000 | **4000.00000** | Coincide con OS | pp. 22–23 |
| **12** | FE | Regalía 100 %, descuento `01` | 520.00000 | — | 0.00000 | **0.00000** | Coincide con OS; IVA asumido por emisor | pp. 24–25 |
| **13** | FE | Descuento comercial 50 %, código `07` | 260.00000 | — | 260.00000 | **2260.00000** | Coincide con OS | pp. 26–27 |
| **14** | FE | Dos descuentos `07 + 05` | — | — | — | **Sin resultado** | No evaluado como cálculo documental comparable | pp. 27–28 |
| **15** | FE | Exoneración tipo `02`, 5 puntos de IVA | 520.00000 | **200.00000** | **320.00000** | **4320.00000** | **Coincide con OS; aprobado en la comparación** | pp. 28–30 |
| **16** | FE | Exoneración tipo `03`, 7 puntos de IVA | 520.00000 | **280.00000** | **240.00000** | **4240.00000** | **Coincide con OS; aprobado en la comparación** | pp. 31–32 |

**Nota sobre el caso 12:** el IVA bruto (`520.00000`) se clasifica como asumido por el emisor; el `TotalImpuesto` que contribuye al total pagadero es `0.00000`. E1 registra `TotalImpAsumEmisorFabrica=520.00000` y `TotalComprobante=0.00000`.

### 3.1 Casos 15 y 16 — Exoneraciones: resultado validado

Se registran separadamente para evitar cualquier interpretación de que quedaron pendientes o fallaron:

| Campo del cálculo documental | Caso 15 — Exoneración 5 puntos | Caso 16 — Exoneración 7 puntos |
|---|---:|---:|
| `TotalVenta` | 4000.00000 | 4000.00000 |
| `TotalVentaNeta` | 4000.00000 | 4000.00000 |
| IVA bruto antes de exoneración | 520.00000 | 520.00000 |
| `MontoExoneracion` aplicado | 200.00000 | 280.00000 |
| `TotalImpuesto` | **320.00000** | **240.00000** |
| `TotalImpAsumEmisorFabrica` | 0.00000 | 0.00000 |
| **`TotalComprobante`** | **4320.00000** | **4240.00000** |
| **Comparación con OS** | **Coincidente** | **Coincidente** |

En ambos casos, la diferencia respecto del IVA original es precisamente el monto exonerado: `520 − 200 = 320` y `520 − 280 = 240`. Los resultados documentales de FZ son los presentados en E1; E2 comenta los mismos resultados y el participante confirmó su coincidencia con OS. **No se requiere corrección de estos casos.**

## 4. Excepciones y caso no evaluado

### 4.1 Caso 10 — Restricción normativa del código de tarifa `07`

En la solicitud con tarifa transitoria 8 % (código `07`), el endpoint documental de FZ devuelve un error en lugar de calcular `TotalComprobante`:

```json
{
  "error": "UNPROCESSABLE_REQUEST",
  "ambiguityId": "AMB-03"
}
```

El mensaje detallado de la restricción consta en E1, pp. 20–21. Se registró la contradicción normativa discutida durante la reunión. **Es un caso de validación/rechazo, no un fallo de suma de totales.**

La documentación E1 menciona la bitácora, ítem `67`; E2 la resume como `76`. Si se requiere citar este punto en un dictamen normativo, deberá cotejarse con el Anexo oficial. Esta discrepancia de referencias **no afecta los importes de los 14 casos coincidentes**.

### 4.2 Caso 14 — Descuentos múltiples

La evidencia dice **«NO IMPLEMENTADO EN FZ»**; en este contexto «FZ» se refiere a **OutSystems, que es el sistema de facturación actualmente en producción**. OutSystems no tiene implementados los descuentos múltiples/cascada, por lo que no existe resultado del sistema actual con qué comparar. No es un pendiente de la calculadora Factura Zen 3.0.

Adicionalmente, el comentario del ejemplo utiliza una venta de `100000`, mientras el fragmento de solicitud declara cantidad `5` y precio `800`, que producen `4000`. **Antes de usar este escenario como prueba documental, hay que ajustar las entradas.**

Este caso se clasifica como **no evaluado**, no como discrepancia numérica confirmada.

## 5. Comentarios relevantes expresados durante la reunión

Los siguientes comentarios se basan en E2 y no deben interpretarse como decisiones aprobadas formalmente por Arquitectura.

| ID | Comentario registrado | Relevancia para el cálculo documental | Fuente |
|---|---|---|---|
| **OBS-01** | Se propuso reproducir operaciones desde tarifas habituales hasta escenarios especiales, contrastando FZ con OS durante la misma sesión. | Es la base de la comparación manual de los 16 casos. | E2 pp. 1–2 |
| **OBS-02** | Los comprobantes con IVA 13 %, 0,5 %, 1 %, 2 %, 4 %, exento y cero produjeron los totales esperados. | Evidencia de coincidencia en el importe total del comprobante. | E2 pp. 2–3, 00:03:09–00:19:11 |
| **OBS-03** | OS permitió al menos un uso de tarifa transitoria en FE que FZ restringe; se cambió a NC para continuar ciertas pruebas. | Diferencia de **validación de entrada/tipo documental**, no de cálculo aritmético para los casos comparados. | E2 p. 3, 00:20:21–00:23:33 |
| **OBS-04** | El código de tarifa `07` quedó bloqueado en FZ por `AMB-03`. | El caso 10 no genera total documental; no se considera un resultado numérico discordante. | E1 pp. 20–21; E2 p. 3, 00:24:32–00:25:48 |
| **OBS-05** | Se comprobó regalía al 100 %: total a cobrar `0` e IVA asumido por el emisor `520`. | Coincidencia en el resultado documental del caso 12. | E1 pp. 24–25; E2 p. 3, 00:34:26 |
| **OBS-06** | El descuento comercial de `2000` produjo IVA `260` y total `2260`. | Coincidencia en el resultado documental del caso 13. | E1 pp. 26–27; E2 p. 3, 00:37:06 |
| **OBS-07** | Se probaron exoneraciones tipo `02` y `03`, obteniendo respectivamente totales `4320` y `4240`. | **Casos 15 y 16 coincidentes; sin hallazgo de cálculo.** | E1 pp. 28–32; E2 p. 3, 00:41:02–00:45:29 |
| **OBS-08** | OutSystems no tiene implementados los descuentos múltiples/cascada en el escenario mostrado; no existe resultado de OS con qué comparar. | Caso 14 quedó sin cálculo documental comparable. | E1 pp. 27–28; E2 p. 3, 00:39:33 |
| **OBS-09** | Ricardo explicó una solución histórica exclusiva de OutSystems: agregar un impuesto exento adicional («impuesto fantasma») ante rechazos de Hacienda relacionados con ciertos impuestos especiales. | **Antecedente técnico del sistema actual (OS), fuera del alcance de la calculadora FZ.** No se identificó ni se atribuye un defecto de FZ; no se requiere replicar este mecanismo en la nueva calculadora. | E2 p. 4, 00:48:53 |
| **OBS-10** | Se comentó la necesidad de consultar discrepancias normativas con Hacienda y realizar una revisión adicional de Karen. | Seguimiento externo a la comparación aritmética de esta ronda. | E2 p. 4, 00:52:52–00:53:49 |

## 6. Hallazgos y acciones para Arquitectura

| ID | Asunto | Resultado / impacto | Acción propuesta | Estado |
|---|---|---|---|---|
| **ARQ-01** | **Coincidencia de los 14 totales documentales** | Evidencia favorable de equivalencia de cálculo en los escenarios ejecutados. **Casos 15 y 16 incluidos sin reservas aritméticas.** | Revisar y aceptar el registro de esta ronda. | Para validación de Arquitectura |
| **ARQ-02** | Restricciones de tarifas transitorias por tipo documental | En reunión se identificó una diferencia de validación OS vs FZ. | Validar criterio normativo y conservar las restricciones justificadas. | Pendiente de decisión normativa |
| **ARQ-03** | Tarifa `07`, `AMB-03` | FZ rechaza el caso 10; no existe total documental que comparar. | Mantener trazabilidad del bloqueo hasta obtener criterio normativo. | Pendiente de criterio |
| **ARQ-04** | Descuentos múltiples/cascada | Caso 14 sin resultado comparable porque OutSystems (sistema actual en producción) no tiene esa funcionalidad implementada. Los datos del ejemplo también son inconsistentes. | Corregir entrada y planificar prueba posterior cuando OutSystems tenga la funcionalidad o se defina el escenario de referencia. | No evaluado |
| **ARQ-05** | Antecedente histórico exclusivo de OutSystems: «impuesto fantasma» | Se registró como contexto de OS. **No es hallazgo, defecto, riesgo de compatibilidad ni trabajo pendiente de FZ** en esta validación documental. | Sin acción requerida para la calculadora FZ; cualquier revisión de ese mecanismo corresponde por separado al equipo responsable de OutSystems. | Informativo — fuera del alcance de FZ |
| **ARQ-06** | Cobertura y trazabilidad | La evidencia registra los resultados comentados, pero no incluye exportación OS campo por campo ni ID de versión de ambos sistemas. | En rondas posteriores capturar entradas completas y totales documentales de ambos motores. | Mejora de evidencia, **no defecto de los casos 15–16** |

**Fuera del alcance de esta ronda:** validación de XML/Hacienda; implementación de categorías CAByS; conclusión de `AMB-5C-01` y otras ambigüedades no probadas; comportamiento en comprobantes con varias líneas. Estas exclusiones **no invalidan la coincidencia del `TotalComprobante` en los escenarios efectivamente comparados**.

## 7. Conclusión para el equipo de Arquitectura

**Resultado de la ronda 1: FAVORABLE para el cálculo documental en los escenarios ejecutados.**

- **14 casos con importes documentales coincidentes** según la comparación realizada durante la sesión.
- **Casos 15 y 16: coincidencia confirmada**, tanto en exoneración como en impuesto neto y total del comprobante; no hay corrección pendiente sobre sus resultados.
- **Caso 10:** bloqueo normativo deliberado (`AMB-03`), no discrepancia de cálculo.
- **Caso 14:** sin resultado comparable; se mantiene fuera del recuento de coincidencias.
- El «impuesto fantasma» se registra únicamente como antecedente del sistema OutSystems. No representa un defecto ni un pendiente de implementación de FZ y no altera el dictamen sobre los totales coincidentes.

**Dictamen propuesto:** **Aceptar esta reunión como evidencia favorable de validación manual del cálculo de documento**, con las excepciones y límites de alcance declarados. La aprobación formal corresponde a Arquitectura.

| Aprobación / revisión | Estado |
|---|---|
| Confirmación de resultados de reunión | Casos 15–16 confirmados por participante; resto conforme a las notas |
| Validación formal por Arquitectura | Pendiente |
| Homologación integral del motor | No solicitada en este documento |
| Autorización de producción | No evaluada |

### Ubicación sugerida en `facturazen-api`

`docs/validaciones/2026-11-27-calculadora-vs-outsystems-ronda-1.md`

Se recomienda enlazar este informe desde `docs/README.md`. Los PDF originales deben conservarse en el repositorio documental corporativo autorizado y referenciarse por su nombre y SHA-256, sin incorporar capturas potencialmente sensibles al repositorio de código.

---

## Control de cambios

| Versión | Fecha | Descripción |
|---|---|---|
| **1.0** | 2026-11-30 | Primera consolidación documental de las pruebas y comentarios. |
| **1.1** | 2026-11-30 | Alcance restringido al **cálculo de documento**; resultados 15–16 registrados explícitamente como **coincidentes con OS**; distinción entre casos numéricos, bloqueo normativo y caso sin ejecución. |
| **1.2** | 2026-11-30 | «Impuesto fantasma» reclasificado correctamente como antecedente exclusivo de OutSystems, sin riesgo ni trabajo pendiente atribuible a FZ. |
