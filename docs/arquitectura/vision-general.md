# Visión General — `facturazen-api`

## Propósito

`facturazen-api` es una calculadora tributaria determinista para comprobantes electrónicos de Costa Rica, conforme al **Anexo y Estructuras v4.4** del Ministerio de Hacienda.

Calcula con precisión decimal exacta todos los importes de un comprobante: `MontoTotal`, descuentos, `SubTotal`, `BaseImponible`, impuestos específicos, IVA, exoneraciones, `ImpuestoNeto`, `MontoTotalLinea` y los totales del `ResumenFactura`.

**No es** un servicio de emisión. No construye XML, no firma digitalmente ni envía comprobantes a Hacienda.

---

## Arquitectura actual

OutSystems ejecuta los cálculos tributarios y entrega los importes a la API interna de facturación:

```
OutSystems                   ← calcula impuestos e importes
       │
       ▼
API interna de facturación   ← construye XML, firma, envía a Hacienda
```

---

## Arquitectura objetivo (Factura Zen 3.0)

`facturazen-api` desacopla y sustituye progresivamente la lógica tributaria de OutSystems. El servicio de emisión permanece separado:

```
Cliente / Componente futuro
       │
       ▼
facturazen-api               ← calcula importes por línea y ResumenFactura
       │
       ▼
Servicio de emisión          ← construye XML, firma, envía a Hacienda
```

El adaptador HTTP (`POST /v1/calculos/lineas`, `POST /v1/calculos/documento`, `GET /health`) y el handler AWS Lambda están implementados en `src/infrastructure/http/` (Incremento 4).

---

## Separación de responsabilidades

| Responsabilidad | `facturazen-api` | Servicio de emisión |
| :--- | :--- | :--- |
| Calcular `MontoTotal`, `SubTotal`, `BaseImponible` | ✅ | — |
| Calcular IVA, impuestos específicos, exoneraciones | ✅ | — |
| Calcular totales del `ResumenFactura` | ✅ | — |
| Bloquear escenarios normativos no verificados | ✅ | — |
| Construir el XML del comprobante | — | ✅ |
| Firmar digitalmente | — | ✅ |
| Enviar a Hacienda | — | ✅ |
| Validar `condicionVenta` e `informacionReferencia` | — | ✅ |

---

## Capas del proyecto

```
src/
├── application/          ← Validación de entrada (Zod) y fachadas públicas
│   ├── schemas/          ← Esquemas Zod con condiciones por tipoDocumento
│   └── services/         ← LineCalculationService, DocumentSummaryService, DocumentoCalculationService
├── domain/               ← Núcleo puro — sin dependencias de AWS ni HTTP
│   ├── catalogs/         ← Tablas de decisión normativas (Notas 5, 8, 8.1, 9, 10, 20, 21)
│   ├── document-summary/ ← Fase 2: calculador de ResumenFactura
│   ├── errors/           ← DomainError, NormativePendingValidationError
│   ├── pipeline/         ← Pipeline DAG de Fase 1 (etapas 1–6)
│   ├── rules/            ← Guardia Normativa y validador de condiciones
│   ├── types/            ← Tipos de contexto y estado normativo
│   └── value-objects/    ← DecimalMoney, DecimalRate, política de redondeo
└── infrastructure/
    └── http/             ← Adaptador HTTP: handler Lambda, serializador, mapeador de errores
```

---

## Componentes principales

### LineCalculationService

Punto de entrada público de Fase 1. Recibe el payload sin tipar, ejecuta tres capas de validación y delega al pipeline de dominio:

1. Validación estructural con Zod
2. Validación de condiciones normativas por `tipoDocumento`
3. Guardia Normativa (bloquea reglas `CONFLICTIVA` o `PENDIENTE`)

Ver [`calculo-por-linea.md`](calculo-por-linea.md) para el detalle del pipeline.

### DocumentSummaryService

Punto de entrada público de Fase 2. Recibe los resultados de `LineCalculationService` y produce los totales del `ResumenFactura`.

Ver [`calculo-documental.md`](calculo-documental.md) para el detalle del agregador.

### DocumentoCalculationService

Servicio de orquestación de aplicación para el endpoint documental. Combina `LineCalculationService` y `DocumentSummaryService` en una sola operación. Garantiza que el consumidor no pueda inyectar resultados fiscales arbitrarios sin pasar por la validación del dominio.

### Adaptador HTTP (`src/infrastructure/http/`)

Capa delgada que expone las capacidades de cálculo mediante tres endpoints:

- `POST /v1/calculos/lineas` → `LineCalculationService` (Fase 1)
- `POST /v1/calculos/documento` → `DocumentoCalculationService` (Fase 1 + Fase 2)
- `GET /health` → salud del proceso

Componentes:
- `lambda.handler.ts`: handler AWS Lambda (API Gateway v2), enrutamiento, validación de transporte
- `response-serializer.ts`: convierte tipos internos al contrato HTTP externo (strings decimales, omisión de Condición 4)
- `error-mapper.ts`: traduce errores de dominio a respuestas HTTP coherentes (400/413/422/500)
- `http.types.ts`: tipos del contrato HTTP externo, independientes del dominio

### Guardia Normativa (`normative-guard.ts`)

Intercepta cualquier escenario clasificado como `CONFLICTIVA` o `PENDIENTE` y lanza `NormativePendingValidationError` con código `NORMATIVE_RULE_PENDING_VALIDATION`. Ninguna regla no verificada puede ejecutarse en producción.

### Catálogos (`catalogs/`)

Tablas de decisión inmutables derivadas del Anexo 1 v4.4. Incluyen los 7 tipos de comprobante, códigos de impuesto con estado normativo, tarifas IVA, códigos de descuento y clasificación CAByS.

---

## Flujo entre Fase 1 y Fase 2

```
LineCalculationService.calcularLineas(payload)
  │
  ├─ Zod + condiciones + Guardia Normativa
  │
  └─► calcularLinea() × N líneas
        │
        └─► LineCalculationResult[] (montoTotal, subTotal, impuestos[], montoTotalLinea, ...)
              │
              ▼
DocumentSummaryService.calcularResumen(tipoDocumento, resultados, lineasConCABYS?)
  │
  └─► DocumentSummaryResult (totalVenta, totalImpuesto, totalComprobante, categorias?, ...)
```

Los resultados de Fase 1 son la única entrada de Fase 2. No hay recálculo interno.

---

## Tecnologías clave

| Tecnología | Rol |
| :--- | :--- |
| **TypeScript estricto** | Tipado completo del dominio tributario |
| **decimal.js** | Aritmética decimal exacta (40 dígitos, `ROUND_HALF_UP` a 5 decimales) |
| **Zod** | Validación de entrada con condiciones por `tipoDocumento` |
| **Vitest** | Pruebas unitarias y de integración |

Queda prohibido el uso de `number` IEEE 754 para cualquier operación monetaria o tributaria.

---

## Estado de implementación

| Componente | Estado |
| :--- | :--- |
| Pipeline de Fase 1 (7 tipos de comprobante) | ✅ Implementado |
| `LineCalculationService` | ✅ Implementado |
| `DocumentSummaryService` — totales básicos (5A) | ✅ Implementado |
| `DocumentSummaryService` — categorías CAByS (5B) | ✅ Implementado |
| `OtrosCargos` y `TotalOtrosCargos` (5D) | ✅ Implementado |
| Categorías exoneradas (5C) | 🔒 Bloqueado — AMB-5C-01 |
| `TotalIVADevuelto` (5D) | 🔒 Bloqueado — AMB-5D-01 |
| Adaptador HTTP + handler Lambda (Incremento 4) | ✅ Implementado |

Ver [`docs/estado-proyecto.md`](../estado-proyecto.md) para el estado completo.

---

## Navegación

- [Cálculo por línea](calculo-por-linea.md) — pipeline DAG, etapas, estrategias
- [Cálculo documental](calculo-documental.md) — agregador ResumenFactura
- [Contrato de servicios](../contratos/servicios-calculo.md) — entradas, salidas, errores
- [Matriz de reglas](../normativa/matriz-reglas.md) — reglas tributarias con estado normativo
- [ADR-001](../decisiones/ADR-001-arquitectura.md) — decisiones arquitectónicas
