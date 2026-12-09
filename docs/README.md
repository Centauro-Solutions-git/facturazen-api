# Documentación — `facturazen-api`

## Empezar aquí

| Paso | Documento |
| :--- | :--- |
| 1. Qué es y cómo usarlo | [`../README.md`](../README.md) |
| 2. Arquitectura, capas y componentes | [`arquitectura/vision-general.md`](arquitectura/vision-general.md) |
| 3. Pipeline de cálculo por línea | [`arquitectura/calculo-por-linea.md`](arquitectura/calculo-por-linea.md) |
| 4. Agregador documental (ResumenFactura) | [`arquitectura/calculo-documental.md`](arquitectura/calculo-documental.md) |
| 5. Contrato de entrada y salida | [`contratos/servicios-calculo.md`](contratos/servicios-calculo.md) |

---

## Documentación por tema

### Arquitectura vigente

| Documento | Contenido |
| :--- | :--- |
| [`arquitectura/vision-general.md`](arquitectura/vision-general.md) | Propósito, capas, componentes, flujo Fase 1 → Fase 2, estado de implementación |
| [`arquitectura/calculo-por-linea.md`](arquitectura/calculo-por-linea.md) | Pipeline DAG: etapas, impuestos específicos, exoneraciones, REP |
| [`arquitectura/calculo-documental.md`](arquitectura/calculo-documental.md) | Agregador: modalidades 5A/5B/5C, clasificación CAByS, bloqueos selectivos AMB-5C-01 |

### Contratos

| Documento | Contenido |
| :--- | :--- |
| [`contratos/servicios-calculo.md`](contratos/servicios-calculo.md) | Entradas, salidas, validaciones y errores de `LineCalculationService` y `DocumentSummaryService` |
| [`contratos/http-api.md`](contratos/http-api.md) | Contrato HTTP externo: endpoints, request/response, errores, seguridad |

### Normativa

| Documento | Contenido |
| :--- | :--- |
| [`normativa/matriz-reglas.md`](normativa/matriz-reglas.md) | Reglas tributarias con estado normativo, fórmulas y fundamento en el Anexo 1 |
| [`normativa/ambiguedades.md`](normativa/ambiguedades.md) | Escenarios bloqueados: AMB-01 a AMB-07, AMB-FEE-01, AMB-FEE-08, AMB-REP-08, AMB-5C-01, AMB-5D-01 |
| [`normativa/glosario.md`](normativa/glosario.md) | Prefijos de reglas, estados normativos, condiciones de campo, tipos de comprobante y términos técnicos |
| [`normativa/matriz-campos.md`](normativa/matriz-campos.md) | Campos de LineaDetalle con condiciones por comprobante |
| [`normativa/matriz-comprobantes.md`](normativa/matriz-comprobantes.md) | Condiciones del ResumenFactura por tipo de comprobante |
| [`normativa/fuentes.md`](normativa/fuentes.md) | Fuentes oficiales y política de verificación SHA-256 |

### Estado y planificación

| Documento | Contenido |
| :--- | :--- |
| [`estado-proyecto.md`](estado-proyecto.md) | Capacidades implementadas, pendientes, calidad |
| [`plan-implementacion.md`](plan-implementacion.md) | Incrementos pendientes con criterios de aceptación |

### Validaciones comparativas

| Documento | Contenido |
| :--- | :--- |
| [`evidencias/2026-11-27-calculadora-vs-outsystems-ronda-1.md`](evidencias/2026-11-27-calculadora-vs-outsystems-ronda-1.md) | Ronda 1 — Comparación FZ vs OutSystems: 14 casos coincidentes, caso 10 bloqueado (AMB-03), caso 14 no evaluado |

### Decisiones arquitectónicas

| Documento | Decisión |
| :--- | :--- |
| [`decisiones/ADR-001-arquitectura.md`](decisiones/ADR-001-arquitectura.md) | Pipeline DAG tipado + Guardia Normativa + `decimal.js` |
| [`decisiones/ADR-002-evaluacion-motor-reglas.md`](decisiones/ADR-002-evaluacion-motor-reglas.md) | Rechazo de GoRules ZEN Engine |

---

## Historial y referencias

| Documento | Contenido |
| :--- | :--- |
| [`historial/fase-1.md`](historial/fase-1.md) | Reportes de Incrementos 1, 2, 3.1, 3.2A–D |
| [`historial/fase-2.md`](historial/fase-2.md) | Reportes de Incrementos 5A, 5B y auditoría de invariantes |
| [`historial/disenos/diseno-original-fase2.md`](historial/disenos/diseno-original-fase2.md) | Diseño previo a la implementación de 5A y 5B |
| [`historial/disenos/propuesta-original.md`](historial/disenos/propuesta-original.md) | Propuesta arquitectónica original |
| [`historial/evaluaciones/evaluacion-gorules-zen.md`](historial/evaluaciones/evaluacion-gorules-zen.md) | Evaluación técnica de GoRules ZEN Engine |
| [`referencias/hacienda/fuente-oficial.md`](referencias/hacienda/fuente-oficial.md) | Enlace y SHA-256 del PDF oficial de Hacienda |

---

## Mantenimiento documental

| Evento | Documentos a actualizar |
| :--- | :--- |
| Se implementa o corrige una regla tributaria | `normativa/matriz-reglas.md`, `contratos/servicios-calculo.md`, `estado-proyecto.md` |
| Cambia el contrato de entrada/salida | `contratos/servicios-calculo.md`, `README.md` |
| Se completa un incremento | `estado-proyecto.md`, `plan-implementacion.md`, `historial/` |
| Se identifica una ambigüedad | `normativa/ambiguedades.md`, `estado-proyecto.md` |
| Se toma una decisión arquitectónica | `decisiones/ADR-NNN-*.md`, `arquitectura/vision-general.md` |
| Se detecta actualización oficial de Hacienda | `normativa/fuentes.md`, `estado-proyecto.md` |
| Se realiza una ronda de validación comparativa | `evidencias/`, `estado-proyecto.md` |
