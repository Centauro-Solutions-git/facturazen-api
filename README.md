# `facturazen-api` — Motor Tributario y Monetario (Factura Zen 3.0)

Calculadora tributaria determinista para comprobantes electrónicos de Costa Rica, construida en **Node.js + TypeScript estricto** conforme al **Anexo y Estructuras v4.4** del Ministerio de Hacienda.

---

## Qué es y qué responsabilidad tiene

`facturazen-api` calcula con precisión decimal exacta todos los importes de un comprobante electrónico: `MontoTotal`, descuentos, `SubTotal`, `BaseImponible`, impuestos específicos, IVA, exoneraciones, `ImpuestoNeto`, `MontoTotalLinea` y los totales del `ResumenFactura`.

**No es** una API de emisión. No construye XML, no firma digitalmente ni envía comprobantes a Hacienda.

### Arquitectura actual

OutSystems ejecuta los cálculos tributarios y entrega los importes a la API interna de facturación, que construye el XML, firma y envía a Hacienda.

```
OutSystems                   ← calcula impuestos e importes
       │
       ▼
API interna de facturación   ← construye XML, firma, envía a Hacienda
```

### Arquitectura objetivo (Factura Zen 3.0)

`facturazen-api` desacopla y sustituye progresivamente la lógica tributaria de OutSystems. El servicio de emisión permanece separado.

```
Cliente / Componente futuro
       │
       ▼
facturazen-api               ← calcula importes por línea y ResumenFactura
       │
       ▼
Servicio de emisión          ← construye XML, firma, envía a Hacienda
```

---

## Capacidades actuales

### Fase 1 — Cálculo por línea (completada)

Calcula todos los importes de cada `LineaDetalle` para los 7 tipos de comprobante (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`):

- `MontoTotal`, descuentos en cascada, `SubTotal`
- Impuestos específicos verificados: combustibles (`03`), bebidas sin alcohol y jabones (`05`), tabaco (`06`), cemento (`12`)
- IVA general (`01`), IVA cálculo especial (`07`), IVA bienes usados (`08`)
- Exoneraciones verificadas (`R-EXO-01`) para IVA `01` e IVA `07`
- Flujo especial `REP`

### Fase 2 — Cálculo documental (en desarrollo)

Agrega los resultados de Fase 1 para producir el `ResumenFactura`:

- **Incremento 5A** (completado): `TotalVenta`, `TotalDescuentos`, `TotalVentaNeta`, `TotalDesgloseImpuesto`, `TotalImpuesto`, `TotalImpAsumEmisorFabrica`, `TotalComprobante`
- **Incremento 5B** (completado): clasificación CAByS (servicio/mercancía), totales por categoría (`TotalServGravados`, `TotalMercanciasGravadas`, `TotalServExentos`, `TotalMercanciasExentas`, `TotalServNoSujeto`, `TotalMercNoSujeta`, `TotalGravado`, `TotalExento`, `TotalNoSujeto`)
- **Incremento 5C** (completado, parcial): categorías exoneradas — bloqueo selectivo AMB-5C-01; implementado para categorías con solo líneas exoneradas; bloqueado cuando categoría mixta, denominador cero, IVA exonerado + específico, o inconsistencia de `TotalVentaNeta`
- **Incremento 5D** (completado, parcial): `TotalOtrosCargos` y actualización de `TotalComprobante` — `TotalIVADevuelto` bloqueado (AMB-5D-01)
- **Incremento 4** (completado): adaptador HTTP (`POST /v1/calculos/lineas`, `POST /v1/calculos/documento`, `GET /health`), handler AWS Lambda

### Escenarios bloqueados

Varios escenarios tienen ambigüedad normativa y son rechazados con `422 NORMATIVE_RULE_PENDING_VALIDATION`. Ver [`docs/normativa/ambiguedades.md`](docs/normativa/ambiguedades.md).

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

### Comandos

```bash
npm run build          # Compila TypeScript en ./dist
npm run typecheck      # Verifica tipos sin emitir archivos
npm run lint           # ESLint con análisis de tipos estricto
npm run format         # Formatea con Prettier
npm run format:check   # Verifica formato
npm test               # Pruebas unitarias con Vitest
npm run test:coverage  # Pruebas con reporte de cobertura v8
npm run test:watch     # Pruebas en modo observador
```

> El handler Lambda se encuentra en `src/infrastructure/http/lambda.handler.ts`. No existe servidor HTTP ejecutable local; el despliegue es mediante AWS Lambda + API Gateway.

---

## Uso HTTP (Incremento 4)

### POST /v1/calculos/lineas

```bash
curl -X POST https://<api-gateway>/v1/calculos/lineas \
  -H 'Content-Type: application/json' \
  -d '{
    "tipoDocumento": "FE",
    "lineas": [{
      "numeroLinea": 1,
      "cantidad": "2",
      "precioUnitario": "500000",
      "impuestos": [{ "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }]
    }]
  }'
```

### POST /v1/calculos/documento

```bash
curl -X POST https://<api-gateway>/v1/calculos/documento \
  -H 'Content-Type: application/json' \
  -d '{
    "tipoDocumento": "FE",
    "lineas": [{
      "numeroLinea": 1,
      "cantidad": "1",
      "precioUnitario": "1000000",
      "impuestos": [{ "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }]
    }],
    "lineasConCABYS": [{ "numeroLinea": 1, "codigoCABYS": "9000000000000" }],
    "otrosCargos": [{ "tipoDocumentoOC": "01", "detalle": "Cargo adicional", "montoCargo": "500" }]
  }'
```

`lineasConCABYS` y `otrosCargos` son opcionales.

Ver [`docs/contratos/http-api.md`](docs/contratos/http-api.md) para el contrato HTTP completo.

---

## Uso

### Fase 1 — Cálculo por línea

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

// resultados[0].montoTotal.toFixedString()      → "1000000.00000"
// resultados[0].impuestos[0].monto.toFixedString() → "130000.00000"
// resultados[0].montoTotalLinea.toFixedString() → "1130000.00000"
```

### Fase 2 — Totales documentales (sin categorías)

```typescript
import { DocumentSummaryService } from './src/application/services/document-summary.service.js';

const resumen = DocumentSummaryService.calcularResumen('FE', resultados);

// resumen.totalVenta.toFixedString()       → "1000000.00000"
// resumen.totalImpuesto?.toFixedString()   → "130000.00000"
// resumen.totalComprobante.toFixedString() → "1130000.00000"
```

### Fase 2 — Totales por categoría CAByS (Incremento 5B)

```typescript
const resumen = DocumentSummaryService.calcularResumen('FE', resultados, [
  { numeroLinea: 1, codigoCABYS: '9000000000000' } // dígito 9 → servicio
]);

// resumen.categorias?.totalServGravados?.toFixedString() → "1000000.00000"
// resumen.categorias?.totalGravado?.toFixedString()      → "1000000.00000"
```

> Cuando hay líneas con exoneración y se proveen `lineasConCABYS`, la calculadora calcula `TotalServExonerado`/`TotalMercExonerada` si la categoría tiene solo líneas exoneradas (sin mezcla, sin denominador cero, sin específico, sin inconsistencia de `TotalVentaNeta`). En los demás casos rechaza con `AMB-5C-01`. Omitir `lineasConCABYS` produce los totales básicos de 5A sin restricción.

### Fase 2 — OtrosCargos (Incremento 5D)

```typescript
const resumen = DocumentSummaryService.calcularResumen('FE', resultados, undefined, [
  { tipoDocumentoOC: '01', detalle: 'Cargo adicional', montoCargo: '500' }
]);

// resumen.totalOtrosCargos?.toFixedString() → "500.00000"
// resumen.totalComprobante.toFixedString()  → "1130500.00000"
```

Para el contrato completo de entrada y salida, ver [`docs/contratos/servicios-calculo.md`](docs/contratos/servicios-calculo.md).

---

## Estructura del repositorio

```
facturazen-api/
├── src/
│   ├── domain/          # Núcleo puro — sin dependencias de AWS ni HTTP
│   │   ├── catalogs/    # Tablas de decisión normativas (Notas 5, 8, 8.1, 9, 10, 20, 21)
│   │   ├── document-summary/  # Fase 2: calculador de ResumenFactura
│   │   ├── pipeline/    # Pipeline DAG de Fase 1 (etapas 1–6)
│   │   ├── rules/       # Guardia Normativa y validador de condiciones
│   │   ├── types/       # Tipos de contexto y estado normativo
│   │   └── value-objects/     # DecimalMoney, DecimalRate, etc.
│   ├── application/
│   │   ├── schemas/     # Esquemas Zod de validación de entrada
│   │   └── services/    # LineCalculationService, DocumentSummaryService, DocumentoCalculationService
│   ├── infrastructure/
│   │   └── http/        # Adaptador HTTP: handler Lambda, serializador, mapeador de errores
│   └── index.ts         # Exportaciones públicas del paquete
├── tests/unit/          # Pruebas unitarias y de integración
├── docs/                # Documentación técnica — ver docs/README.md
└── experiments/         # Experimentos de evaluación tecnológica (ADR-002)
```

---

## Documentación

Ver [`docs/README.md`](docs/README.md) para el índice completo y rutas de navegación por perfil.

| Documento | Contenido |
| :--- | :--- |
| [`docs/estado-proyecto.md`](docs/estado-proyecto.md) | Estado vigente, capacidades y próximos pasos |
| [`docs/plan-implementacion.md`](docs/plan-implementacion.md) | Hoja de ruta e incrementos |
| [`docs/arquitectura/vision-general.md`](docs/arquitectura/vision-general.md) | Arquitectura, capas y componentes |
| [`docs/contratos/servicios-calculo.md`](docs/contratos/servicios-calculo.md) | Contrato detallado de entrada y salida (API TypeScript) |
| [`docs/contratos/http-api.md`](docs/contratos/http-api.md) | Contrato HTTP externo (endpoints, errores, seguridad) |
| [`docs/normativa/matriz-reglas.md`](docs/normativa/matriz-reglas.md) | Catálogo de reglas tributarias |
| [`docs/normativa/ambiguedades.md`](docs/normativa/ambiguedades.md) | Escenarios bloqueados y ambigüedades |
| [`docs/decisiones/ADR-001-arquitectura.md`](docs/decisiones/ADR-001-arquitectura.md) | Decisiones arquitectónicas |
