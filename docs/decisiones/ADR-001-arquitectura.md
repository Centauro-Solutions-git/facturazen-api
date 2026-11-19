# ADR-001: Arquitectura del Motor de Cálculo Tributario y Aritmética Decimal (`facturazen-api`)

- **Estado:** Aprobado Preliminarmente (Enfoque Técnico Confirmado; Reglas Normativas Gobernadas por Clasificación de Verificación)
- **Fecha:** 2025-07-23
- **Autoridad Normativa:** Ministerio de Hacienda de Costa Rica — *Anexos y Estructuras v4.4*

---

## 1. Contexto y Problema

El sistema **Factura Zen 3.0** requiere un servicio backend en Node.js + TypeScript desplegado sobre AWS Lambda y API Gateway (`facturazen-api`), consumido desde **OutSystems**, para ejecutar los cálculos tributarios y monetarios de los 7 comprobantes electrónicos oficiales de Costa Rica (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND` y `REP`).

Durante la auditoría normativa de Fase 0 se identificaron cinco hechos críticos:

1. **Prevalencia normativa e inconsistencias del Excel de referencia:** El archivo `Facturador v4.4.xlsx` presenta fórmulas rotas (`#¡REF!`) en `BaseImponible` y en el impuesto de bebidas sin alcohol/jabones, aplica fórmulas simplificadas para exoneraciones y regalías, y carece de validaciones por `tipoDocumento`.
2. **Riesgo de punto flotante binario:** Los tipos numéricos estándar de JavaScript (`number`, IEEE 754) introducen errores de representación binaria que provocan rechazos en el validador del Ministerio de Hacienda.
3. **Evaluación de `nools`:** Se sugirió evaluar `nools` como motor de reglas, pero el cálculo de Hacienda v4.4 es un flujo secuencial determinista de 7 etapas y `nools` se encuentra abandonado.
4. **Existencia de ambigüedades normativas en el propio Anexo 1 v4.4:** Existen escenarios específicos donde el documento oficial de Hacienda presenta contradicciones internas u omite la fórmula explícita (`AMB-01` a `AMB-06`). Ninguna regla no verificada puede ejecutarse en producción como si fuera comportamiento oficial confirmado.
5. **Diferencia entre ausencia de nodo XML (`Condición 4`) y valor cero:** En el esquema XSD de Hacienda v4.4, enviar una etiqueta con condición `4` (Inexistente) vacía o con `0.00000` invalida el comprobante; en cambio, otras etiquetas son obligatorias (`1`) con valor `0.00000`.

---

## 2. Decisiones Arquitectónicas

### Decisión 1: Descartar `nools` y adoptar un Motor de Reglas Tipado Basado en Estrategias, Tablas de Decisión y Pipeline Secuencial
- Se descarta `nools` por obsolescencia, falta de tipado estricto y sobrecarga innecesaria del algoritmo Rete.
- Se adopta un **Pipeline Funcional Determinista de 7 Etapas** en TypeScript estricto, apoyado en **Tablas de Decisión Inmutables** (Notas 5, 8, 8.1, 9, 10, 20 y 21) y el **Patrón Strategy** por código de impuesto y tipo de comprobante.

### Decisión 2: Aritmética Decimal Exacta con `decimal.js` y Transporte como Strings Decimales
- Toda operación aritmética dentro del dominio utilizará exclusivamente `decimal.js` con redondeo `ROUND_HALF_UP` a 5 decimales al cierre de cada etapa oficial (`MontoTotal`, cada `Descuento`, `SubTotal`, cada `Impuesto Específico`, `BaseImponible`, `Monto IVA`, `MontoExoneracion`, `ImpuestoNeto`, `ImpuestoAsumidoEmisorFabrica`, `MontoTotalLinea`).
- En las respuestas HTTP (`JSON`), todos los montos calculados se serializarán como **strings decimales formateados a 5 decimales** (`"1234.56000"`).

### Decisión 3: Arquitectura Hexagonal Ligera (Ports & Adapters) con Núcleo Funcional Puro
- **`src/domain/`**: Cero dependencias de infraestructura (sin SDK de AWS, sin lógica HTTP). Contiene objetos de valor (`DecimalMoney`), catálogos normativos con clasificación de verificación, guardia normativa y funciones puras de cálculo.
- **`src/application/`**: Validación estructural y condicional por `tipoDocumento` mediante **Zod**, casos de uso de Fase 1 (`CalcularLineasDetalleUseCase`) y Fase 2 (`CalcularComprobanteCompletoUseCase`), y serializador de respuesta.
- **`src/infrastructure/`**: Adaptadores delgados para AWS Lambda + API Gateway y mapeo de errores de dominio a respuestas HTTP (`400` / `422`).

### Decisión 4: Patrón de Guardia Normativa (`Normative Guardrail`) para Reglas No Verificadas
- Cada regla tributaria en el código de dominio llevará asociada su clasificación normativa explícita: `VERIFICADA`, `INFERIDA`, `CONFLICTIVA` o `PENDIENTE` (en correspondencia exacta con [`matriz-reglas.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/matriz-reglas.md) y [`ambiguedades.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/ambiguedades.md)).
- Solo las reglas con estado **`VERIFICADA`** (y las reglas de contrato **`INFERIDA`** explícitamente aprobadas) tienen permitida su ejecución en producción.
- Si una petición intenta invocar una regla en estado **`CONFLICTIVA`** o **`PENDIENTE`** (`AMB-01` código `04`, `AMB-02` código `02`, `AMB-03` `CodigoTarifaIVA = "07"`, `AMB-05` exoneraciones no estándar, `AMB-06` descuento `02` o mezcla de regalías, o impuesto `99`), la Guardia Normativa aborta el cálculo y retorna `422 Unprocessable Entity` con código `NORMATIVE_RULE_PENDING_VALIDATION`, indicando la referencia exacta de la ambigüedad.

### Decisión 5: Omisión Estricta de Propiedades JSON para `Condición 4 (Inexistente)` frente a `"0.00000"`
- Cuando un campo tiene **Condición `4` (Inexistente)** para el `tipoDocumento` solicitado (ej. `baseImponible`, `factorCalculoIVA`, `exoneracion` e `impuestoAsumidoEmisorFabrica` en `FEE`; o casi todos los campos de línea en `REP`), o cuando un nodo condicional (`2`/`3`) no aplica, **el serializador de respuesta omite por completo la propiedad del objeto JSON** (`undefined`).
- Queda prohibido serializar `null` en el response para campos de Condición `4`, evitando que el generador XML en OutSystems emita etiquetas vacías (`<Nodo/>` o `xsi:nil="true"`).
- Cuando el nodo XML sí es obligatorio (`1`) o condicional aplicable (`2`) y su valor calculado es cero, la propiedad se incluye explícitamente con el string `"0.00000"`.

### Decisión 6: Stack de Validación y Pruebas Automatizadas
- **Validación de Contratos:** `Zod` con esquemas discriminados por `tipoDocumento`.
- **Framework de Pruebas:** `Vitest` con suites separadas para reglas `VERIFICADA` y para el bloqueo (`422`) de escenarios `CONFLICTIVA` / `PENDIENTE`.

---

## 3. Consecuencias

### Positivas
- **Cero ejecución de reglas tributarias supuestas:** Se elimina el riesgo de emitir comprobantes fiscalmente inválidos en escenarios donde el propio Anexo 1 v4.4 es contradictorio o incompleto (`AMB-01` a `AMB-06`), sin retrasar la puesta en marcha de los escenarios 100% verificados.
- **Mapeo directo a XML en OutSystems:** La distinción entre propiedad omitida (nodo XML ausente) y `"0.00000"` (nodo XML con valor cero) evita rechazos de esquema XSD en Hacienda.
- **Trazabilidad 1:1:** Cada función y guardia en `src/domain/rules/` referencia su ID de regla (`R-LIN-*`, `R-BAS-*`, `R-ESP-*`, `R-IVA-*`, `R-EXO-*`, `R-REP-01`) y las páginas del Anexo 1 v4.4.

### Compromisos (Trade-offs)
- Los escenarios bloqueados por la Guardia Normativa (`AMB-01`, `AMB-02`, `AMB-03` para tarifa `07`, `AMB-05` en regímenes especiales y `AMB-06`) requerirán confirmación del contador/tributarista o verificación contra el XSD oficial v4.4 antes de habilitarse en el catálogo de reglas.
