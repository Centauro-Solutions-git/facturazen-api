# Contrato HTTP — `facturazen-api`

Contrato externo del adaptador HTTP implementado en el Incremento 4.

El handler Lambda se encuentra en `src/infrastructure/http/lambda.handler.ts`.

> Para el contrato TypeScript de los servicios (campos, validaciones, errores de dominio), ver [`servicios-calculo.md`](servicios-calculo.md).

---

## Tipo de evento AWS requerido

El handler espera el formato **API Gateway HTTP API (v2)** (`APIGatewayProxyEventV2`), no el formato REST API (v1). Los campos relevantes son:

- `requestContext.http.method` — método HTTP en mayúsculas
- `requestContext.http.path` — ruta sin stage prefix
- `requestContext.requestId` — identificador de solicitud para logs de error internos
- `headers` — mapa de encabezados (el handler acepta `content-type` y `Content-Type`)
- `body` — string del cuerpo (puede ser `undefined` cuando no hay payload)
- `isBase64Encoded` — el handler rechaza cuerpos base64 con `400 INVALID_JSON`; API Gateway debe configurarse para pasar el body como texto UTF-8

---

## Endpoints

| Método | Ruta | Descripción |
| :--- | :--- | :--- |
| `POST` | `/v1/calculos/lineas` | Cálculo por línea (Fase 1) |
| `POST` | `/v1/calculos/documento` | Cálculo documental completo (Fase 1 + Fase 2) |
| `GET` | `/health` | Salud del proceso |

---

## Convenciones generales

- **Content-Type:** `application/json` obligatorio en todos los `POST`. Se toleran parámetros como `charset=utf-8`.
- **Montos:** strings decimales a 5 decimales (`"1234.56000"`). Nunca `number` IEEE 754.
- **Campos Condición 4:** omitidos del JSON (nunca `null`).
- **Campos opcionales sin valor:** omitidos del JSON (nunca `null`). Por ejemplo, `totalDescuentos` se omite cuando no hay descuentos.
- **Campos obligatorios con valor cero:** incluidos como `"0.00000"`.
- **Propiedades desconocidas:** rechazadas con `400 INVALID_REQUEST` en todos los objetos del payload (raíz, líneas, impuestos, descuentos, exoneración, `datosImpuestoEspecifico`, `lineasConCABYS[]`, `otrosCargos[]`, `identificacionTercero`).
- **Límite de payload:** 1 MiB.
- **Versión normativa:** `"versionNormativa": "4.4"` en todas las respuestas exitosas.

---

## GET /health

### Response 200

```json
{ "status": "ok", "versionNormativa": "4.4" }
```

`versionNormativa` identifica la versión del Anexo y Estructuras de Hacienda que implementa el servicio. No es la versión de la API ni del software.

---

## POST /v1/calculos/lineas

Expone `LineCalculationService`. Ver [`servicios-calculo.md §1`](servicios-calculo.md#1-linecalculationservice) para el detalle completo de campos, validaciones y errores de dominio.

### Request

Ejemplo verificado: FE, 2 unidades a 500 000, IVA 13%.

```json
{
  "tipoDocumento": "FE",
  "lineas": [
    {
      "numeroLinea": 1,
      "cantidad": "2",
      "precioUnitario": "500000",
      "impuestos": [
        { "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }
      ]
    }
  ]
}
```

### Response 200

Resultado verificado contra el código (2 × 500 000 = 1 000 000; IVA = 130 000; total = 1 130 000):

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000000.00000",
      "descuentos": [],
      "subTotal": "1000000.00000",
      "baseImponible": "1000000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "monto": "130000.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "impuestoAsumidoEmisorFabrica": "0.00000",
      "impuestoNeto": "130000.00000",
      "montoTotalLinea": "1130000.00000",
      "reglasAplicadas": ["R-LIN-01", "R-LIN-03", "R-BAS-01", "R-IVA-03", "R-ASU-01", "R-NET-01", "R-TOT-01"]
    }
  ]
}
```

**Campos omitidos por Condición 4:**
- `FEE`: `baseImponible`, `impuestoNeto`, `impuestoAsumidoEmisorFabrica`
- `REP`: `baseImponible`, `impuestoAsumidoEmisorFabrica`
- `FEC`: `impuestoAsumidoEmisorFabrica`

---

## POST /v1/calculos/documento

Orquesta `LineCalculationService` → `DocumentSummaryService` internamente mediante `DocumentoCalculationService`. El consumidor no puede inyectar resultados de Fase 1 precalculados.

Ver [`servicios-calculo.md §2`](servicios-calculo.md#2-documentsummaryservice) y [`servicios-calculo.md §3`](servicios-calculo.md#3-documentocalculationservice) para el detalle de campos, validaciones y errores de dominio.

### Request

Ejemplo verificado: FE, 1 unidad a 1 000 000, IVA 13%, servicio (CAByS 9…), cargo adicional 500.

```json
{
  "tipoDocumento": "FE",
  "lineas": [
    {
      "numeroLinea": 1,
      "cantidad": "1",
      "precioUnitario": "1000000",
      "impuestos": [
        { "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }
      ]
    }
  ],
  "lineasConCABYS": [
    { "numeroLinea": 1, "codigoCABYS": "9000000000000" }
  ],
  "otrosCargos": [
    { "tipoDocumentoOC": "01", "detalle": "Cargo adicional", "montoCargo": "500" }
  ]
}
```

`lineasConCABYS` y `otrosCargos` son opcionales.

### Response 200

Resultado verificado contra el código (totalVenta=1 000 000; IVA=130 000; cargo=500; total=1 130 500):

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000000.00000",
      "descuentos": [],
      "subTotal": "1000000.00000",
      "baseImponible": "1000000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "monto": "130000.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "impuestoAsumidoEmisorFabrica": "0.00000",
      "impuestoNeto": "130000.00000",
      "montoTotalLinea": "1130000.00000",
      "reglasAplicadas": ["R-LIN-01", "R-LIN-03", "R-BAS-01", "R-IVA-03", "R-ASU-01", "R-NET-01", "R-TOT-01"]
    }
  ],
  "resumen": {
    "totalVenta": "1000000.00000",
    "totalVentaNeta": "1000000.00000",
    "totalDesgloseImpuesto": [
      { "codigo": "01", "codigoTarifaIVA": "08", "totalMontoImpuesto": "130000.00000" }
    ],
    "totalImpuesto": "130000.00000",
    "totalImpAsumEmisorFabrica": "0.00000",
    "totalOtrosCargos": "500.00000",
    "totalComprobante": "1130500.00000",
    "categorias": {
      "totalServGravados": "1000000.00000",
      "totalGravado": "1000000.00000"
    },
    "reglasAplicadas": ["R-RES-05-5B", "R-RES-06", "R-RES-07", "R-RES-08", "R-RES-09", "R-RES-10", "R-RES-11-5D", "R-RES-OC"]
  }
}
```

> `totalDescuentos` está ausente porque no hay descuentos en este ejemplo. Cuando hay descuentos, aparece como `"totalDescuentos": "50000.00000"`. Ver convenciones generales.

**Campos omitidos por Condición 4 en `resumen`:**
- `REP`: `totalDescuentos`, `totalImpuesto`, `totalImpAsumEmisorFabrica`, `totalOtrosCargos`, `categorias`
- `FEE`, `FEC`: `totalImpAsumEmisorFabrica`
- Sin `otrosCargos`: `totalOtrosCargos`
- Sin `lineasConCABYS` o tipo REP: `categorias`
- `totalIVADevuelto`: siempre ausente (AMB-5D-01 pendiente)

**Sufijos en `reglasAplicadas` del resumen:**
- `R-RES-05-5B`: TotalVenta calculado desde categorías CAByS (con `lineasConCABYS`)
- `R-RES-05-PARCIAL-5A`: TotalVenta calculado como Σ MontoTotal (sin `lineasConCABYS`)
- `R-RES-11-5D`: TotalComprobante incluye TotalOtrosCargos
- `R-RES-11`: TotalComprobante sin OtrosCargos

---

## Contrato de errores

Todas las respuestas de error tienen la misma estructura:

```json
{
  "error": "INVALID_REQUEST",
  "message": "La solicitud no cumple con el esquema esperado.",
  "detalles": [
    { "campo": "tipoDocumento", "mensaje": "Invalid enum value" }
  ]
}
```

`detalles` solo aparece en `INVALID_REQUEST`. `ambiguityId` solo aparece en errores normativos.

| HTTP | `error` | Causa |
| :--- | :--- | :--- |
| `400` | `INVALID_JSON` | Body no es JSON válido o está codificado en base64 |
| `400` | `INVALID_CONTENT_TYPE` | Content-Type no es `application/json` |
| `400` | `INVALID_REQUEST` | Falla de validación Zod (campo faltante, tipo inválido, propiedad desconocida) |
| `413` | `PAYLOAD_TOO_LARGE` | Body supera 1 MiB |
| `422` | `UNPROCESSABLE_REQUEST` | Error de dominio o regla normativa bloqueada |
| `500` | `INTERNAL_ERROR` | Error inesperado (sin detalles internos) |

### Errores normativos con `ambiguityId`

```json
{
  "error": "UNPROCESSABLE_REQUEST",
  "message": "...",
  "ambiguityId": "AMB-5C-01"
}
```

| `ambiguityId` | Escenario |
| :--- | :--- |
| `AMB-01` | Impuesto código `04` (bebidas alcohólicas) |
| `AMB-02` | Impuesto código `02` (selectivo de consumo) |
| `AMB-03` | `CodigoTarifaIVA = "07"` en NC/ND |
| `AMB-05` | Exoneración en bienes usados, regalías o específicos |
| `AMB-06` | Descuento `"02"` o mezcla `"01"`/`"03"` con otros |
| `AMB-07` | Regalía/bonificación parcial (descuento único `"01"`/`"03"` que no cubre el 100% de MontoTotal) |
| `AMB-08` | Regalía/bonificación (`"01"`/`"03"`) combinada con `IVACobradoFabrica = "01"` en la misma línea |
| `AMB-5C-01` | `lineasConCABYS` con líneas exoneradas |
| `AMB-SIN-IVA-01` | `lineasConCABYS` con líneas sin impuesto IVA (solo específicos o sin impuestos) |
| `AMB-MULTI-IVA-01` | `lineasConCABYS` con línea que tiene más de un impuesto IVA |

> Los errores de dominio ordinarios (`DomainError`) como `numeroLinea` duplicado en `lineasCalculadas` (`DUPLICATE_LINE_NUMBER`), `numeroLinea` duplicado en `lineasConCABYS` (`DUPLICATE_CABYS_ASSOCIATION`) o `tipoDocumento` inconsistente entre líneas (`DOCUMENT_TYPE_MISMATCH`) producen `422 UNPROCESSABLE_REQUEST` sin `ambiguityId`.

Ver descripción completa de cada bloqueo en [`normativa/ambiguedades.md`](../normativa/ambiguedades.md).

---

## Seguridad

**Implementado en el handler:**
- Validación de Content-Type (tipo de medio base exacto)
- Rechazo de cuerpos base64 (`isBase64Encoded = true`)
- Límite de payload (1 MiB)
- Sin exposición de stack traces en errores 500
- Identificador de solicitud (`requestId`) en logs de error internos

**Pendiente de infraestructura (API Gateway):**
- Autenticación y autorización (IAM, JWT, API Key)
- TLS
- CORS
- Rate limiting

El servicio no debe exponerse públicamente sin protección de acceso configurada en API Gateway.
