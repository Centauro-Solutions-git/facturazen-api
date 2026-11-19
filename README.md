# `facturazen-api` — Motor Tributario y Monetario (Factura Zen 3.0)

Motor determinista de cálculo tributario y monetario para comprobantes electrónicos de Costa Rica, construido en **Node.js + TypeScript estricto** conforme al **Anexo y Estructuras v4.4** del Ministerio de Hacienda de Costa Rica.

---

## Qué es y qué responsabilidad tiene

`facturazen-api` es una **calculadora tributaria de línea de detalle y resumen documental**. Su responsabilidad es recibir los datos de un comprobante electrónico y devolver todos los importes calculados con precisión decimal exacta: `MontoTotal`, descuentos, `SubTotal`, `BaseImponible`, impuestos específicos, IVA, exoneraciones, `ImpuestoNeto`, `MontoTotalLinea` y los totales del `ResumenFactura`.

**No es** una API de emisión de comprobantes. No construye el XML, no firma digitalmente, no envía comprobantes a Hacienda ni gestiona claves criptográficas. Esas responsabilidades pertenecen al servicio de emisión, que es independiente de la calculadora.

### Contexto arquitectónico

#### Arquitectura actual

En la arquitectura actual, OutSystems ejecuta los procesos internos que calculan los impuestos y los importes del comprobante, y entrega esos importes ya calculados a la API interna de facturación. La API interna construye el XML, firma el comprobante y lo envía al Ministerio de Hacienda.

```
OutSystems                   ←── calcula impuestos e importes (lógica actual)
       │
       ▼
API interna de facturación   ←── construye XML, firma, envía a Hacienda
```

#### Arquitectura objetivo (Factura Zen 3.0)

`facturazen-api` desacopla, moderniza y sustituye progresivamente la lógica tributaria que actualmente reside en OutSystems. La nueva calculadora puede ser consumida desde los distintos componentes de la arquitectura futura. El servicio responsable de construir, firmar y enviar comprobantes permanece separado de la responsabilidad de cálculo; no se asume que la API interna actual sea necesariamente el servicio definitivo de emisión.

```
Cliente / Componente futuro
       │
       ▼
facturazen-api               ←── calcula importes por línea y ResumenFactura (este repositorio)
       │
       ▼
Servicio de emisión          ←── construye XML, firma, envía a Hacienda
```

Los campos administrativos del comprobante (`condicionVenta`, `informacionReferencia`, datos del emisor/receptor) son responsabilidad del servicio de emisión y no forman parte del contrato de `facturazen-api`.

---

## Comprobantes soportados

| Código | Nombre oficial |
| :--- | :--- |
| `FE` | Factura Electrónica |
| `FEE` | Factura Electrónica de Exportación |
| `FEC` | Factura Electrónica de Compra |
| `TE` | Tiquete Electrónico |
| `NC` | Nota de Crédito Electrónica |
| `ND` | Nota de Débito Electrónica |
| `REP` | Recibo Electrónico de Pago |

---

## Estado de implementación

### Completado

| Incremento | Contenido |
| :--- | :--- |
| **Incremento 1** | Infraestructura TypeScript estricta, aritmética decimal (`decimal.js`), catálogos normativos v4.4, validador de condiciones por `tipoDocumento`, Guardia Normativa. |
| **Incremento 2** | Pipeline base: `MontoTotal`, descuentos en cascada, `SubTotal`, IVA general (código `01`), regalías y bonificaciones, flujo especial `REP`. |
| **Incremento 3.1** | Impuestos específicos verificados: combustibles (`03`), bebidas sin alcohol y jabones (`05`), tabaco (`06`), cemento (`12`). Integración en `BaseImponible`. |
| **Incremento 3.2A** | IVA en `FEE`: tarifa 0% habilitada (R-IVA-FEE-01); tarifa positiva bloqueada (AMB-FEE-01). |
| **Incremento 3.2B** | Exoneraciones verificadas (R-EXO-01) para IVA `01` estándar. |
| **Incremento 3.2C** | IVA de cálculo especial (código `07`, R-IVA-07). Auditoría de integración. |
| **Incremento 5A** | Totales documentales sin categorías: `TotalVenta` (Σ MontoTotal, INFERIDA), `TotalDescuentos`, `TotalVentaNeta`, `TotalDesgloseImpuesto`, `TotalImpuesto`, `TotalImpAsumEmisorFabrica`, `TotalComprobante`. Corrección normativa: `TotalVenta` usa Σ MontoTotal (no Σ MontoTotalLinea). |

### Pendiente de implementación

Estos ítems son incrementos planificados, no ambigüedades normativas:

| Incremento | Fase | Contenido |
| :--- | :--- | :--- |
| **Incremento 4** | Fase 1 | Endpoint HTTP (`POST /v1/calculos/lineas`), serializador sin `null`, handler AWS Lambda. |
| **Incremento 5B** | Fase 2 | Categorías por servicio/mercancía — bloqueado hasta autorización para propagar `codigoCABYS`. |
| **Incremento 5C** | Fase 2 | Campos exonerados — bloqueado hasta confirmación de fórmula con división. |
| **Incremento 5D** | Fase 2 | `OtrosCargos` y `TotalIVADevuelto` — bloqueado hasta diseño del nodo `OtrosCargos`. |

> Ver [`docs/plan-implementacion.md`](docs/plan-implementacion.md) para la secuencia completa y la nota sobre la numeración de incrementos.

### Escenarios normativos bloqueados

Estos escenarios tienen ambigüedad o pendencia normativa y son rechazados por la Guardia Normativa:

| Escenario | Identificador | Razón |
| :--- | :--- | :--- |
| Bebidas alcohólicas (código `04`) | AMB-01 | Contradicción dimensional en `Proporcion` |
| Selectivo de consumo (código `02`) | AMB-02 | Fórmula no definida en el Anexo 1 |
| `CodigoTarifaIVA = "07"` en NC/ND | AMB-03 | Contradicción entre Bitácora ítem 67 y Nota 8.1 |
| Exoneración en bienes usados, regalías o específicos | AMB-05 | Sin respaldo oficial para esos escenarios |
| Descuento `"02"` o mezcla `"01"`/`"03"` con otros | AMB-06 | Falta regla de precedencia en `BaseImponible` |
| Regalía/bonificación parcial | AMB-07 | Tratamiento de `ImpuestoAsumidoEmisorFabrica` no definido |
| IVA tarifa positiva en `FEE` | AMB-FEE-01 | Base de cálculo no definida explícitamente para `FEE` |
| Código `08` en `FEE` | AMB-FEE-08 | `ImpuestoNeto` es Condición 4 en `FEE`; cálculo incompleto |
| Código `08` en `REP` | AMB-REP-08 | Fórmula de IVA en REP definida como `SubTotal × Tarifa`; sin excepción para factor |
| `ivaCobradoFabrica = "01"` | R-ASU-01 | Propagación de `esAsumidoPorEmisor` no implementada |
| Otros impuestos (código `99`) | R-ESP-99 | Sin fórmula normativa definida |

---

## Arquitectura

### Stack tecnológico

| Componente | Tecnología |
| :--- | :--- |
| Lenguaje | TypeScript 6 estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| Aritmética decimal | `decimal.js` 10.6 — 40 dígitos significativos, `ROUND_HALF_UP` |
| Validación de esquemas | `zod` 4 |
| Pruebas | `vitest` 5 con cobertura `v8` |
| Linting | ESLint 10 con `typescript-eslint` (`strictTypeChecked`) |
| Formato | Prettier 3 |
| Entorno objetivo | Node.js ≥ 20, AWS Lambda (Incremento 4) |

### Organización del proyecto

```
facturazen-api/
├── src/
│   ├── domain/                    # Núcleo puro — sin dependencias de AWS ni HTTP
│   │   ├── catalogs/              # Tablas de decisión inmutables (Notas 5, 8, 8.1, 9, 10, 20, 21)
│   │   ├── document-summary/      # Fase 2: calculador de ResumenFactura
│   │   │   ├── document-summary-calculator.ts
│   │   │   └── document-summary.types.ts
│   │   ├── errors/                # Jerarquía de errores de dominio
│   │   ├── pipeline/
│   │   │   ├── stages/            # Etapas del pipeline (stage1 a stage6)
│   │   │   ├── line-calculator.ts # Orquestador DAG
│   │   │   └── line-calculation.types.ts
│   │   ├── rules/
│   │   │   ├── normative-guard.ts         # Guardia Normativa
│   │   │   └── document-condition-validator.ts
│   │   ├── types/                 # Tipos de contexto y estado normativo
│   │   └── value-objects/         # DecimalMoney, DecimalRate, DecimalFactorIVA, etc.
│   ├── application/
│   │   ├── schemas/               # Esquemas Zod de validación de entrada
│   │   └── services/
│   │       ├── line-calculation.service.ts     # Punto de entrada público (Fase 1)
│   │       └── document-summary.service.ts     # Punto de entrada público (Fase 2)
│   └── index.ts                   # Exportaciones públicas del paquete
├── tests/unit/                    # Pruebas unitarias y de integración
├── docs/                          # Documentación normativa, arquitectónica y ADR
└── experiments/gorules-zen/       # Experimento de evaluación de GoRules ZEN (ADR-002)
```

### Arquitectura hexagonal

El dominio (`src/domain/`) no tiene dependencias de AWS, HTTP ni frameworks externos. Contiene exclusivamente funciones puras, catálogos normativos tipados y Value Objects decimales.

La capa de aplicación (`src/application/`) valida la entrada con Zod, invoca el pipeline de dominio y serializa el resultado. El handler Lambda (Incremento 4) vivirá en `src/infrastructure/` como adaptador delgado.

### Pipeline de cálculo (DAG determinista)

Cada línea de detalle atraviesa seis etapas secuenciales. Solo se ejecutan reglas con estado `VERIFICADA` o reglas de contrato `INFERIDA` aprobadas:

```
Etapa 1 — MontoTotal          R-LIN-01: Cantidad × PrecioUnitario
Etapa 2 — Descuentos          R-DES-01/02: cascada de hasta 5 descuentos → SubTotal
Etapa 3a — Impuestos específicos  R-ESP-03/05/06/12: combustibles, bebidas, tabaco, cemento
Etapa 3b — BaseImponible      R-BAS-01/02: SubTotal + Σ(específicos que integran)
Etapa 4 — IVA                 R-IVA-03/04/05/06/07/08: según código y tipoDocumento
Etapa 6 — Exoneraciones       R-EXO-01: BaseImponible × (TarifaExonerada / 100)
Etapa 5 — Totales             R-ASU-01 / R-NET-01 / R-TOT-01
```

> El flujo de `REP` sigue el mismo pipeline pero con `MontoTotal` recibido directamente y sin `BaseImponible` (Condición 4 en REP).

### Aritmética decimal

Toda operación aritmética usa `decimal.js` con 40 dígitos significativos y redondeo `ROUND_HALF_UP` a 5 decimales al materializar cada campo calculado del XML. Está prohibido el uso de `number` IEEE 754 para operaciones monetarias o tributarias.

Los importes se transportan como strings decimales exactos (`"1234.56000"`) para evitar pérdida de precisión en la frontera JSON.

### Guardia Normativa

`NormativeGuard` es una función pura de dominio que inspecciona cada línea antes de ejecutar el pipeline. Si detecta un escenario clasificado como `CONFLICTIVA` o `PENDIENTE`, lanza `NormativePendingValidationError` con el identificador de ambigüedad (`AMB-01` a `AMB-REP-08`) y la referencia normativa exacta (páginas del PDF, campo, texto literal).

Ninguna regla no verificada puede ejecutarse en producción.

### Decisiones arquitectónicas

| ADR | Decisión |
| :--- | :--- |
| [ADR-001](docs/decisiones/ADR-001-arquitectura.md) | Pipeline DAG tipado + Guardia Normativa + aritmética `decimal.js` |
| [ADR-002](docs/decisiones/ADR-002-evaluacion-motor-reglas.md) | Rechazo de GoRules ZEN Engine por incompatibilidad con aritmética decimal y strings numéricos |

---

## Inicio rápido

### Requisitos

- Node.js ≥ 20
- npm ≥ 10

### Instalación

```bash
git clone <repositorio>
cd facturazen-api
npm install
```

### Comandos disponibles

```bash
npm run build          # Compila TypeScript en ./dist
npm run typecheck      # Verifica tipos sin emitir archivos
npm run lint           # Ejecuta ESLint con análisis de tipos estricto
npm run format         # Formatea el código con Prettier
npm run format:check   # Verifica el formato con Prettier
npm test               # Ejecuta las pruebas unitarias con Vitest
npm run test:coverage  # Ejecuta pruebas con reporte de cobertura v8
npm run test:watch     # Ejecuta pruebas en modo observador
```

> No existe un servidor HTTP ejecutable en el estado actual. El Incremento 4 implementará el handler AWS Lambda. Los puntos de entrada públicos son `LineCalculationService.calcularLineas()` (Fase 1) y `DocumentSummaryService.calcularResumen()` (Fase 2).

---

## Uso de la calculadora

### Punto de entrada

El servicio de aplicación `LineCalculationService` es el punto de entrada público de Fase 1:

```typescript
import { LineCalculationService } from './src/application/services/line-calculation.service.js';

const resultados = LineCalculationService.calcularLineas({
  tipoDocumento: 'FE',
  lineas: [
    {
      numeroLinea: 1,
      cantidad: '2.000',
      precioUnitario: '500000.00000',
      impuestos: [
        { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }
      ],
    },
  ],
});

// resultados[0].montoTotal.toFixedString()     → "1000000.00000"
// resultados[0].subTotal.toFixedString()       → "1000000.00000"
// resultados[0].baseImponible?.toFixedString() → "1000000.00000"
// resultados[0].impuestos[0].monto.toFixedString() → "130000.00000"
// resultados[0].impuestoNeto?.toFixedString()  → "130000.00000"
// resultados[0].montoTotalLinea.toFixedString() → "1130000.00000"
```

### Contrato de entrada

El campo `tipoDocumento` es obligatorio. Los campos `condicionVenta` e `informacionReferencia` no forman parte del contrato de la calculadora (son responsabilidad del servicio de emisión).

Para el detalle completo del contrato de entrada y salida, consulta [`docs/arquitectura/contrato-api.md`](docs/arquitectura/contrato-api.md).

### Escenarios habilitados y bloqueados

Los escenarios con ambigüedad normativa se rechazan con un error estructurado que incluye el identificador de ambigüedad y la referencia exacta al Anexo 1 v4.4. Ver la tabla de escenarios pendientes en la sección anterior.

---

## Calidad y contribuciones

### Ejecutar las pruebas

```bash
npm test               # Ejecución rápida
npm run test:coverage  # Con reporte de cobertura
```

### Requisitos de calidad

Toda contribución debe pasar sin errores:

```bash
npm run typecheck
npm run lint
npm run format:check
npm run build
npm test
```

### Política de verificación normativa

Toda regla tributaria nueva o modificada debe:

1. Tener respaldo en el **Anexo y Estructuras v4.4** del Ministerio de Hacienda (URL oficial en `AGENTS.md`).
2. Incluir referencia exacta: página, campo, nota y texto literal.
3. Clasificarse como `VERIFICADA`, `INFERIDA`, `CONFLICTIVA` o `PENDIENTE`.
4. Si es `CONFLICTIVA` o `PENDIENTE`: registrarse en `docs/normativa/ambiguedades.md` y bloquearse en `NormativeGuard` antes de escribir código de cálculo.

Ver [`AGENTS.md`](AGENTS.md) para el protocolo completo, incluyendo la política de verificación SHA-256 del PDF oficial.

### Convenciones

- Toda la documentación y los comentarios de código se redactan en español latinoamericano profesional.
- Los identificadores técnicos y nombres de campos oficiales de Hacienda se conservan en su forma original.
- Los importes monetarios se representan siempre como strings decimales con 5 decimales (`"1234.56000"`).
- Está prohibido el uso de `number` IEEE 754 para operaciones monetarias.

### Referencias

- [`AGENTS.md`](AGENTS.md) — Rol del agente, principios obligatorios y política normativa.
- [`docs/normativa/matriz-reglas.md`](docs/normativa/matriz-reglas.md) — Catálogo completo de reglas tributarias con estado normativo.
- [`docs/normativa/ambiguedades.md`](docs/normativa/ambiguedades.md) — Registro de ambigüedades y escenarios bloqueados.
- [`docs/arquitectura/contrato-api.md`](docs/arquitectura/contrato-api.md) — Contrato detallado de entrada y salida.
- [`docs/decisiones/ADR-001-arquitectura.md`](docs/decisiones/ADR-001-arquitectura.md) — Decisiones arquitectónicas.
