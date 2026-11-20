# [DOCUMENTO HISTÓRICO] Propuesta Arquitectónica — `facturazen-api`

> **Documento histórico.** Este archivo preserva la propuesta arquitectónica original y el diseño del pipeline de Fase 1.
>
> Contiene diagramas de infraestructura futura (Lambda, API Gateway) que aún no están implementados.
> La arquitectura vigente está en [`docs/arquitectura/vision-general.md`](../../arquitectura/vision-general.md).
> El pipeline de cálculo por línea está documentado en [`docs/arquitectura/calculo-por-linea.md`](../../arquitectura/calculo-por-linea.md).
>
> No actualizar este documento para que coincida con el código actual.

---

# Propuesta Arquitectónica — `facturazen-api` (Factura Zen 3.0)

## 1. Principios Rectores y Restricciones de Diseño

La arquitectura de `facturazen-api` ha sido aprobada preliminarmente sobre la base de los siguientes principios técnicos y normativos:

1. **Conformidad Normativa Estricta con Hacienda v4.4:** El núcleo de dominio modela fielmente la jerarquía, precedencia de cálculo y restricciones por `tipoDocumento` del *Anexo y Estructuras v4.4* del Ministerio de Hacienda de Costa Rica.
2. **Guardia Normativa en Producción (`Normative Guardrail`):** Ninguna regla clasificada como **`CONFLICTIVA`** o **`PENDIENTE`** en [`matriz-reglas.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/matriz-reglas.md) y [`ambiguedades.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/ambiguedades.md) puede ejecutarse en producción como comportamiento oficialmente confirmado. Dichos escenarios son interceptados por una guardia de dominio que devuelve un error determinista (`422 NORMATIVE_RULE_PENDING_VALIDATION`).
3. **Aritmética Decimal Determinista:** Queda prohibido el uso de aritmética binaria de punto flotante (`number` IEEE 754) para cualquier operación monetaria o tributaria. Todo cálculo se ejecuta mediante `decimal.js` con redondeo explícito `ROUND_HALF_UP` a 5 decimales por etapa.
4. **Núcleo Funcional Puro e Independiente de Infraestructura:** La lógica tributaria reside en funciones puras sin efectos secundarios, desacoplada de AWS Lambda, API Gateway o cualquier base de datos.
5. **Separación Estricta entre Ausencia de Nodo XML y Valor Cero:** Los campos con Condición `4` (Inexistente) para un `tipoDocumento` se omiten completamente del JSON de salida (`undefined`), sin usar `null`, diferenciándolos de los nodos obligatorios/condicionales cuyo cálculo da `"0.00000"`.
6. **Separación Clara entre Fase 1 y Fase 2:** El motor de cálculo de líneas de detalle (`LineaDetalle`, Fase 1) produce estructuras inmutables que alimentan por composición funcional al agregador de comprobante (`OtrosCargos` y `ResumenFactura`, Fase 2).

---

## 2. Evaluación de `nools` vs. Motor de Reglas Tipado en TypeScript

En las conversaciones preliminares con el equipo de OutSystems se mencionó la librería `nools` como posible motor de reglas. Tras la auditoría técnica y normativa, **se descarta `nools`** por las siguientes razones:

| Criterio | `nools` (Motor Rete DSL) | Motor Tipado con Estrategias y Tablas de Decisión (Aprobado) |
| :--- | :--- | :--- |
| **Mantenimiento y Seguridad** | Librería **abandonada** (sin soporte para Node.js moderno ni TypeScript estricto). | **100% nativo en TypeScript estricto**, sin dependencias externas obsoletas. |
| **Naturaleza del Problema Tributario** | El algoritmo Rete está diseñado para inferencia no determinista de grafos de hechos mutables. | El cálculo de una línea de factura de Hacienda v4.4 es un **DAG (Grafo Acíclico Dirigido) secuencial y determinista de 7 etapas** con orden regulatorio obligatorio. |
| **Control de Reglas Verificadas vs. Bloqueadas** | Difícil de auditar y propenso a ejecutar reglas implícitas. | Cada regla en la tabla de decisión declara su estado normativo (`VERIFICADA`, `INFERIDA`, `CONFLICTIVA`, `PENDIENTE`) y bloquea automáticamente las no verificadas. |
| **Rendimiento en AWS Lambda** | Compilación dinámica en frío (`eval`) que penaliza el *Cold Start*. | Ejecución síncrona en microsegundos, cero sobrecarga de arranque en frío. |

---

## 3. Estilo Arquitectónico: Hexagonal Ligera + Núcleo Funcional Puro

```mermaid
flowchart TB
    subgraph Infraestructura ["Capa de Infraestructura (Adaptadores Primarios)"]
        APIGW["AWS API Gateway (HTTP API)"]
        LambdaLineas["Lambda Handler: POST /v1/calculos/lineas (Fase 1)"]
        LambdaComprobante["Lambda Handler: POST /v1/calculos/comprobante (Fase 2)"]
    end

    subgraph Aplicacion ["Capa de Aplicación (Validación y Casos de Uso)"]
        ZodValidator["Validador de Esquema y Condiciones por Comprobante (Zod)"]
        NormativeGuard["Guardia Normativa (Bloqueo de reglas CONFLICTIVA / PENDIENTE)"]
        UseCaseFase1["Caso de Uso: CalcularLineasDetalleUseCase"]
        UseCaseFase2["Caso de Uso: CalcularComprobanteCompletoUseCase (Fase 2)"]
        ResponseSerializer["Serializador: Omisión de Condición 4 vs '0.00000'"]
    end

    subgraph Dominio ["Núcleo de Dominio Tributario (Funciones Puras + decimal.js)"]
        PipelineLinea["Pipeline Determinista de Línea (Etapas 1 a 7)"]
        Catalogos["Tablas de Decisión Oficiales (Notas 5, 8, 8.1, 9, 10, 20, 21)"]
        EstrategiaDescuentos["Estrategia de Descuentos Escalonados y Regalías (01/03)"]
        EstrategiaEspecificos["Estrategias de Impuestos Específicos Verificados (03, 05, 06, 12)"]
        EstrategiaIVA["Estrategias de IVA (01 Estándar, 07 Especial, 08 Bienes Usados)"]
        EstrategiaExoneracion["Estrategia de Exoneración Verificada (R-EXO-01) y Neto"]
        EstrategiaREP["Estrategia Especial para REP (CondicionVenta 09/11)"]
        AgregadorResumen["Agregador de ResumenFactura y OtrosCargos (Fase 2)"]
    end

    APIGW --> LambdaLineas
    APIGW --> LambdaComprobante
    LambdaLineas --> ZodValidator
    LambdaComprobante --> ZodValidator
    ZodValidator --> NormativeGuard
    NormativeGuard --> UseCaseFase1
    NormativeGuard --> UseCaseFase2
    UseCaseFase1 --> PipelineLinea
    UseCaseFase2 --> PipelineLinea
    UseCaseFase2 --> AgregadorResumen
    PipelineLinea --> ResponseSerializer
    PipelineLinea --> Catalogos
    PipelineLinea --> EstrategiaDescuentos
    PipelineLinea --> EstrategiaEspecificos
    PipelineLinea --> EstrategiaIVA
    PipelineLinea --> EstrategiaExoneracion
    PipelineLinea --> EstrategiaREP
```

---

## 4. Pipeline Determinista de Cálculo de Línea (Fase 1)

Para los comprobantes con cálculo de detalle (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`), cada línea atraviesa una tubería inmutable de **7 etapas secuenciales**, donde solo se ejecutan reglas con estado **`VERIFICADA`** (o reglas de contrato **`INFERIDA`** aprobadas):

```mermaid
sequenceDiagram
    autonumber
    participant UC as Caso de Uso + Guardia Normativa
    participant E1 as Etapa 1: MontoTotal
    participant E2 as Etapa 2: Descuentos
    participant E3 as Etapa 3: Impuestos Específicos
    participant E4 as Etapa 4: BaseImponible
    participant E5 as Etapa 5: IVA (01, 07, 08)
    participant E6 as Etapa 6: Exoneración e ImpuestoNeto
    participant E7 as Etapa 7: Asumido Emisor y MontoTotalLinea

    UC->>UC: Validar Condición 4 por tipoDocumento y bloquear reglas CONFLICTIVA/PENDIENTE
    UC->>E1: calcularMontoTotal(cantidad, precioUnitario) [R-LIN-01 VERIFICADA]
    E1-->>UC: montoTotal (5 dec)
    UC->>E2: aplicarDescuentosEnCascada(montoTotal, descuentos[]) [R-LIN-02/03 VERIFICADA]
    E2-->>UC: subTotal (5 dec), tieneRegaliaOBonificacion (01/03)
    UC->>E3: calcularImpuestosEspecificos(subTotal, impuestosEspecificos[]) [R-ESP-03/05/06/12 VERIFICADA]
    E3-->>UC: impuestosEspecificosCalculados[], sumaImpuestosEspecificos
    UC->>E4: resolverBaseImponible(montoTotal, subTotal, sumaEsp, baseEspecial) [R-BAS-01..04 VERIFICADA]
    E4-->>UC: baseImponibleEfectiva (5 dec), emitirNodoBaseImponible (boolean)
    UC->>E5: calcularIVA(baseImponibleEfectiva, subTotal, impuestoIVA) [R-IVA-01..04 VERIFICADA]
    E5-->>UC: impuestoIVACalculado (5 dec)
    UC->>E6: calcularExoneracionYNeto(baseImponibleEfectiva, todosLosImpuestos) [R-EXO-01 / R-NET-01 VERIFICADA]
    E6-->>UC: montoExoneracion (5 dec), impuestoNeto (5 dec)
    UC->>E7: calcularTotalesFinalesLinea(subTotal, impuestoNeto, ivaCobradoFabrica, codigosDescuento, tipoDoc) [R-ASU-01 / R-TOT-01 VERIFICADA]
    E7-->>UC: LineaDetalleCalculada (omitiendo campos Condición 4)
```

> **Caso especial `REP`:** Cuando `tipoDocumento === "REP"`, la guardia valida que el nodo `Impuesto` sea condicional (Condición 2). El pipeline sigue las mismas etapas, pero la Etapa 1 recibe `montoTotalREP` directamente (R-LIN-02) en lugar de calcular `Cantidad × PrecioUnitario`. `BaseImponible` es Condición 4 en REP y no se emite.

---

## 5. Estructura de Directorios del Proyecto

Esta es la estructura real del repositorio al cierre del Incremento 5B:

```text
facturazen-api/
├── docs/                                # Documentación normativa, arquitectónica y ADR
├── experiments/gorules-zen/             # Experimento de evaluación de GoRules ZEN (ADR-002)
├── src/
│   ├── domain/                          # Núcleo puro (sin dependencias de AWS ni HTTP)
│   │   ├── catalogs/                    # Tablas de decisión inmutables (Notas 5, 8, 8.1, 9, 10, 20, 21)
│   │   │   ├── cabys-classification.ts      # Incremento 5B: clasificación servicio/mercancía
│   │   │   ├── condicion-venta.ts
│   │   │   ├── discount-and-factory-codes.ts
│   │   │   ├── document-types.ts        # 7 comprobantes y matriz de condiciones 1/2/3/4
│   │   │   ├── iva-tariffs.ts
│   │   │   ├── reference-info.ts
│   │   │   └── tax-codes.ts             # Nota 8: códigos de impuesto con estado normativo
│   │   ├── document-summary/            # Fase 2: calculador de ResumenFactura
│   │   │   ├── document-summary-calculator.ts
│   │   │   ├── document-summary-categories.ts  # Incremento 5B: clasificación CAByS
│   │   │   └── document-summary.types.ts
│   │   ├── errors/
│   │   │   └── domain.error.ts          # DomainError y NormativePendingValidationError
│   │   ├── pipeline/
│   │   │   ├── stages/
│   │   │   │   ├── stage1-monto-total.ts
│   │   │   │   ├── stage2-descuentos.ts
│   │   │   │   ├── stage3-base-imponible.ts
│   │   │   │   ├── stage3-impuestos-especificos.ts
│   │   │   │   ├── stage4-iva.ts
│   │   │   │   ├── stage5-totales.ts
│   │   │   │   └── stage6-exoneracion.ts
│   │   │   ├── line-calculation.types.ts
│   │   │   └── line-calculator.ts       # Orquestador DAG
│   │   ├── rules/
│   │   │   ├── document-condition-validator.ts
│   │   │   └── normative-guard.ts       # Guardia Normativa
│   │   ├── types/
│   │   │   ├── calculation-context.ts
│   │   │   └── normative-status.ts
│   │   └── value-objects/
│   │       ├── decimal-values.ts        # DecimalMoney, DecimalRate, DecimalFactorIVA, etc.
│   │       └── rounding-policy.ts
│   ├── application/
│   │   ├── schemas/
│   │   │   └── document-context.schema.ts
│   │   └── services/
│   │       ├── line-calculation.service.ts     # Punto de entrada público (Fase 1)
│   │       └── document-summary.service.ts     # Punto de entrada público (Fase 2)
│   └── index.ts                         # Exportaciones públicas del paquete
└── tests/unit/
    ├── application/                     # Pruebas de integración por escenario tributario
    ├── pipeline/                        # Pruebas unitarias por etapa del pipeline
    ├── catalogs-and-conditions.test.ts
    ├── decimal-and-rounding.test.ts
    ├── line-field-condition-matrix.test.ts
    └── normative-guard.test.ts
```

> `src/infrastructure/` no existe aún. El handler AWS Lambda se implementará en el Incremento 4.

---

## 6. Cobertura del Motor v4.4 frente al Excel de Referencia y Estado Normativo

| Capacidad Tributaria (Hacienda v4.4) | Excel Funcional (`Facturador v4.4.xlsx`) | Estado Normativo | Comportamiento en `facturazen-api` |
| :--- | :--- | :--- | :--- |
| Validación de campos `Condición 4 (Inexistente)` por `tipoDocumento` y omisión en JSON | No valida ni diferencia tipos de comprobante | `VERIFICADA` | Validación en entrada y omisión total de la propiedad en salida JSON (nunca `null`). |
| `MontoTotal`, Descuentos escalonados estándar (`04`..`09`, `99`) y `SubTotal` (`R-LIN-01` a `R-LIN-03`) | Soportado | `VERIFICADA` | Ejecución habilitada en producción con precisión de 5 decimales. |
| Impuestos específicos verificados (`03` Combustibles, `05` Bebidas sin alcohol/Jabón, `06` Tabaco, `12` Cemento) | **Corrupto (`#¡REF!`)** en col. `AC` | `VERIFICADA` | Ejecución habilitada en producción e integrada con `BaseImponible` (`R-BAS-02`). |
| `BaseImponible` con suma de impuestos específicos (`R-BAS-02`), IVA Especial (`R-BAS-03`) y Regalías/Bonificaciones (`R-BAS-04`) | **Corrupto (`#¡REF!`)** en col. `P`; no cambia a `MontoTotal` en `"01"`/`"03"` | `VERIFICADA` | Ejecución habilitada en producción según Anexo 1, págs. 35, 37 y 42. |
| IVA General (`01`), IVA Especial (`07`) y Bienes Usados (`08` con `FactorCalculoIVA`) (`R-IVA-01` a `R-IVA-04`) | Parcial | `VERIFICADA` | Ejecución habilitada en producción (restringiendo `08` en `FEE` y `05`/`06` a `NC`/`ND`). |
| Exoneración sobre IVA `01` estándar e IVA `07` (`R-EXO-01`) | Calcula siempre sobre `SubTotal` | `VERIFICADA` | Ejecución habilitada en producción sobre `BaseImponible` (Anexo 1, pág. 45). |
| Tratamiento de `REP` con `CondicionVenta` `09`/`11` e `InformacionReferencia` código `17` (`R-REP-01`) | No contemplado | `VERIFICADA` | Ejecución habilitada en producción (rechazando `"08"` y `"10"` en el campo propio del `REP`). |
| Impuesto Específico de Bebidas Alcohólicas (`04` - `AMB-01`) e Impuesto Selectivo de Consumo (`02` - `AMB-02`) | Parcial / Corrupto | `CONFLICTIVA` / `PENDIENTE` | **Bloqueado por Guardia Normativa** (`422 NORMATIVE_RULE_PENDING_VALIDATION`). |
| `CodigoTarifaIVA = "07"` (Transitorio 8% - `AMB-03`) | No valida vigencia | `CONFLICTIVA` | **Bloqueado por Guardia Normativa** (`422 NORMATIVE_RULE_PENDING_VALIDATION`). |
| Exoneración sobre Bienes Usados (`08`), Regalías (`01`/`03`) o Impuestos Específicos (`AMB-05`) | No contemplado | `CONFLICTIVA` / `PENDIENTE` | **Bloqueado por Guardia Normativa** (`422 NORMATIVE_RULE_PENDING_VALIDATION`). |
| Descuento `"02"` o mezcla de `"01"`/`"03"` con otros descuentos en una línea (`AMB-06`) | No contemplado | `CONFLICTIVA` | **Bloqueado por Guardia Normativa** (`422 NORMATIVE_RULE_PENDING_VALIDATION`). |
