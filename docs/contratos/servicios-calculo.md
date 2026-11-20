# Contrato de Servicios de Cálculo — `facturazen-api`

Este documento especifica los contratos de los dos servicios de aplicación implementados.

> **Nota sobre HTTP:** El adaptador HTTP está implementado en `src/infrastructure/http/`. Ver [`docs/contratos/http-api.md`](http-api.md) para el contrato HTTP externo. Los contratos aquí descritos son de la API TypeScript directa.

---

## 1. LineCalculationService

### 1.1. Punto de entrada

```typescript
LineCalculationService.calcularLineas(rawRequest: unknown): readonly LineCalculationResult[]
```

Valida y calcula todas las líneas de detalle de un comprobante.

### 1.2. Estructura de entrada

```json
{
  "tipoDocumento": "FE",
  "lineas": [
    {
      "numeroLinea": 1,
      "codigoCABYS": "4321150300000",
      "cantidad": "2.000",
      "unidadMedida": "Unid",
      "detalle": "Computadora portátil",
      "precioUnitario": "500000.00000",
      "descuentos": [
        {
          "montoDescuento": "50000.00000",
          "codigoDescuento": "07",
          "naturalezaDescuento": "Descuento promocional"
        }
      ],
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "tarifa": "13.00",
          "exoneracion": {
            "tipoDocumentoEX1": "04",
            "numeroDocumento": "AL-00123456-25",
            "articulo": 11,
            "inciso": 2,
            "nombreInstitucion": "01",
            "fechaEmisionEX": "2025-09-01T00:00:00-06:00",
            "tarifaExonerada": "5.00"
          }
        }
      ]
    }
  ]
}
```

### 1.3. Campos de entrada

#### Nivel raíz

| Campo | Tipo | Obligatoriedad | Validación |
| :--- | :--- | :--- | :--- |
| `tipoDocumento` | `string` (enum) | Obligatorio | `"FE"`, `"FEE"`, `"FEC"`, `"TE"`, `"NC"`, `"ND"`, `"REP"` |
| `lineas` | `array` | Obligatorio | 1 a 1000 elementos |

#### Nivel `lineas[]`

| Campo | FE/FEE/FEC/TE/NC/ND | REP | Validación |
| :--- | :--- | :--- | :--- |
| `numeroLinea` | Obligatorio | Condicional | Entero 1–1000 |
| `codigoCABYS` | Obligatorio | **Inexistente** | 13 dígitos numéricos |
| `cantidad` | Obligatorio | **Inexistente** | Decimal > 0 (string) |
| `unidadMedida` | Obligatorio | **Inexistente** | 1–15 chars |
| `detalle` | Obligatorio | Condicional | 3–200 chars |
| `precioUnitario` | Obligatorio | **Inexistente** | Decimal ≥ 0 (string) |
| `montoTotal` | **Inexistente** | Obligatorio | Decimal > 0 (string). Monto sin impuestos (pág. 35) |
| `descuentos` | Opcional (máx 5) | **Inexistente** | Ver tabla de descuentos |
| `impuestos` | Obligatorio/Condicional | Condicional | Ver tabla de impuestos |
| `baseImponibleEspecial` | Condicional | **Inexistente** | Decimal > 0. Requerido con `codigo="07"` o `ivaCobradoFabrica="01"` |
| `ivaCobradoFabrica` | Condicional | **Inexistente** | `"01"` o `"02"` (Nota 21). `"01"` bloqueado (R-ASU-01 pendiente) |

#### Nivel `descuentos[]`

| Campo | Obligatoriedad | Validación |
| :--- | :--- | :--- |
| `montoDescuento` | Obligatorio | Decimal > 0 (string) |
| `codigoDescuento` | Obligatorio | Nota 20: `"01"`–`"09"`, `"99"`. Guardia AMB-06: `"02"` o mezcla `"01"`/`"03"` bloqueados |
| `codigoDescuentoOTRO` | Condicional | Obligatorio si `codigoDescuento = "99"` |
| `naturalezaDescuento` | Condicional | Obligatorio si `codigoDescuento = "99"` |

#### Nivel `impuestos[]`

| Campo | Condición | Validación |
| :--- | :--- | :--- |
| `codigo` | Obligatorio | Nota 8: `"01"`, `"03"`, `"05"`, `"06"`, `"07"`, `"08"`, `"12"`. `"02"`, `"04"`, `"99"` bloqueados |
| `codigoTarifaIVA` | Condicional | Nota 8.1. Obligatorio para `"01"` y `"07"`. En REP: requerido internamente para R-IVA-06 |
| `tarifa` | Condicional | Resuelto desde `codigoTarifaIVA`; si se envía debe coincidir. Obligatorio para `"12"` |
| `factorCalculoIVA` | Condicional | Decimal(1,4). Obligatorio para `"08"`. Bloqueado en FEE y REP |
| `tipoProductoEspecifico` | Condicional | `"BEBIDA_SIN_ALCOHOL"` o `"JABON_TOCADOR"`. Obligatorio para `"05"` |
| `datosImpuestoEspecifico` | Condicional | Obligatorio para `"03"`, `"05"`, `"06"` |
| `exoneracion` | Opcional | Prohibido en FEE y REP. Solo para `"01"` (sin regalías) y `"07"` |

### 1.4. Estructura de salida

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000000.00000",
      "descuentos": [{ "codigoDescuento": "07", "montoDescuento": "50000.00000" }],
      "subTotal": "950000.00000",
      "baseImponible": "950000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "monto": "123500.00000",
          "montoExoneracion": "47500.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "impuestoAsumidoEmisorFabrica": "0.00000",
      "impuestoNeto": "76000.00000",
      "montoTotalLinea": "1026000.00000",
      "reglasAplicadas": ["R-LIN-01", "R-DES-01", "R-DES-02", "R-LIN-03", "R-BAS-01", "R-IVA-03", "R-EXO-01", "R-ASU-01", "R-NET-01", "R-TOT-01"]
    }
  ]
}
```

Los campos con Condición 4 se omiten completamente (nunca `null`). Los campos obligatorios con valor cero se incluyen como `"0.00000"`.

### 1.5. Restricciones por tipo de comprobante

**FEE:** `baseImponible`, `factorCalculoIVA`, `exoneracion` e `impuestoAsumidoEmisorFabrica` son Condición 4. `impuestoNeto` es Condición 4. IVA con tarifa positiva bloqueado (AMB-FEE-01).

**REP:** `cantidad`, `precioUnitario`, `descuentos`, `baseImponible`, `impuestoAsumidoEmisorFabrica` son Condición 4. IVA calculado como `SubTotal × (Tarifa / 100)` (R-IVA-06).

---

## 2. DocumentSummaryService {#documentSummaryService}

### 2.1. Punto de entrada

```typescript
DocumentSummaryService.calcularResumen(
  tipoDocumento: string,
  lineasCalculadas: readonly LineCalculationResult[],
  lineasConCABYS?: readonly LineaConCABYS[],
  otrosCargos?: readonly OtroCargo[]
): DocumentSummaryResult
```

### 2.2. Parámetros

| Parámetro | Tipo | Obligatoriedad | Descripción |
| :--- | :--- | :--- | :--- |
| `tipoDocumento` | `string` (enum) | Obligatorio | Mismo valor usado en Fase 1 |
| `lineasCalculadas` | `LineCalculationResult[]` | Obligatorio | Resultados de `LineCalculationService`. No puede estar vacío |
| `lineasConCABYS` | `LineaConCABYS[]` | Opcional | Habilita totales por categoría (5B). Debe tener una entrada por cada `numeroLinea` |
| `otrosCargos` | `OtroCargo[]` | Opcional | Cargos adicionales (5D). Máximo 15. Condición 4 en REP |

```typescript
interface LineaConCABYS {
  readonly numeroLinea: number;  // debe coincidir con un numeroLinea en lineasCalculadas
  readonly codigoCABYS: string;  // 1–13 dígitos numéricos
}
```

La asociación es por `numeroLinea`, no por posición de arreglo.

### 2.3. Comportamiento según modalidad

**Sin `lineasConCABYS` (5A):** Totales básicos. Compatible con líneas exoneradas. `categorias = undefined`.

**Con `lineasConCABYS` (5B):** Totales básicos + categorías CAByS. Si alguna línea tiene exoneración, lanza `NormativePendingValidationError` (AMB-5C-01). Para documentos con exoneración, omitir `lineasConCABYS`.

**Con `otrosCargos` (5D):** `TotalOtrosCargos = Σ MontoCargo`. `TotalComprobante` incluye los cargos. Condición 4 en REP: lanza `DomainError` si se proveen cargos con REP.

**REP con `lineasConCABYS`:** `categorias = undefined` (Condición 4 en REP).

### 2.4. Estructura del resultado

| Campo | Condición | Descripción |
| :--- | :--- | :--- |
| `totalVenta` | Siempre | Σ MontoTotal (FE/…/ND); Σ MontoTotalLinea (REP) |
| `totalDescuentos` | Condición 4 en REP | Σ MontoDescuento |
| `totalVentaNeta` | Siempre | TotalVenta − TotalDescuentos |
| `totalDesgloseImpuesto` | Siempre | Desglose por (Codigo, CodigoTarifaIVA) |
| `totalImpuesto` | Condición 4 en REP | Σ ImpuestoNeto |
| `totalImpAsumEmisorFabrica` | Condición 4 en FEE, FEC, REP | Σ ImpuestoAsumidoEmisorFabrica |
| `totalComprobante` | Siempre | TotalVentaNeta + TotalImpuesto + TotalOtrosCargos; REP: = TotalVenta |
| `totalOtrosCargos` | Condición 4 en REP | Σ MontoCargo. Presente solo cuando se proveen `otrosCargos` |
| `totalIVADevuelto` | Siempre `undefined` | Pendiente (AMB-5D-01): dos condiciones acumulativas de elegibilidad (CAByS médico + tarifa 4%) y ambigüedad IVA bruto/neto con exoneración |
| `categorias` | Solo con `lineasConCABYS` y tipo ≠ REP | Totales por categoría (5B) |

#### Campos de `categorias`

| Campo | Descripción |
| :--- | :--- |
| `totalServGravados` | Σ MontoTotal líneas servicio con IVA > 0% sin exoneración |
| `totalMercanciasGravadas` | Σ MontoTotal líneas mercancía con IVA > 0% sin exoneración |
| `totalServExentos` | Σ MontoTotal líneas servicio con `CodigoTarifaIVA = "10"` |
| `totalMercanciasExentas` | Σ MontoTotal líneas mercancía con `CodigoTarifaIVA = "10"` |
| `totalServNoSujeto` | Σ MontoTotal líneas servicio con `CodigoTarifaIVA ∈ {"01", "11"}` |
| `totalMercNoSujeta` | Σ MontoTotal líneas mercancía con `CodigoTarifaIVA ∈ {"01", "11"}` |
| `totalGravado` | TotalServGravados + TotalMercanciasGravadas |
| `totalExento` | TotalServExentos + TotalMercanciasExentas |
| `totalNoSujeto` | TotalServNoSujeto + TotalMercNoSujeta |
| `totalServExonerado` | **Pendiente** (AMB-5C-01) — siempre `undefined` |
| `totalMercExonerada` | **Pendiente** (AMB-5C-01) — siempre `undefined` |
| `totalExonerado` | **Pendiente** (AMB-5C-01) — siempre `undefined` |

### 2.5. Validaciones y errores

| Condición | Error |
| :--- | :--- |
| `tipoDocumento` inválido | `ZodError` |
| `lineasCalculadas` vacío | `DomainError(MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE)` |
| `tipoDocumento` inconsistente entre líneas | `DomainError(INVALID_DOCUMENT_TYPE)` |
| `codigoCABYS` con formato inválido | `ZodError` |
| `numeroLinea` duplicado en `lineasConCABYS` | `DomainError(INVALID_DOCUMENT_TYPE)` |
| `numeroLinea` en `lineasConCABYS` sin correspondencia | `DomainError(INVALID_DOCUMENT_TYPE)` |
| Líneas con exoneración cuando se provee `lineasConCABYS` | `NormativePendingValidationError(AMB-5C-01)` |
| `otrosCargos` con `tipoDocumento = REP` | `DomainError(FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE)` |
| `montoCargo ≤ 0` en algún cargo | `ZodError` |
| `tipoDocumentoOC` inválido | `ZodError` |
| Código `99` sin `tipoDocumentoOTROS` | `ZodError` |
| Código `04` sin `identificacionTercero` o `nombreTercero` | `ZodError` |

### 2.6. Invariantes garantizadas

```
TotalVentaNeta = TotalVenta − TotalDescuentos          (todos excepto REP)
TotalVentaNeta + TotalImpuesto + TotalOtrosCargos = TotalComprobante  (todos excepto REP)
TotalGravado + TotalExento + TotalNoSujeto = TotalVenta  (5B sin exoneradas)
```

---

## 3. Errores comunes de LineCalculationService

| HTTP (futuro) | Código | Causa |
| :--- | :--- | :--- |
| 400 | `INVALID_PAYLOAD_FORMAT` | JSON malformado o tipos inválidos (error Zod) |
| 422 | `FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE` | Campo con Condición 4 enviado para el `tipoDocumento` |
| 422 | `MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE` | Campo obligatorio ausente para el `tipoDocumento` |
| 422 | `TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT` | Código de impuesto bloqueado para el tipo (`"08"` en FEE/REP) |
| 422 | `DISCOUNT_EXCEEDS_SUBTOTAL` | Suma de descuentos supera el `MontoTotal` |
| 422 | `NORMATIVE_RULE_PENDING_VALIDATION` | Escenario `CONFLICTIVA` o `PENDIENTE` (AMB-01 a AMB-5C-01) |

Ver catálogo completo en [`docs/normativa/ambiguedades.md`](../normativa/ambiguedades.md).

---

## 4. Endpoint HTTP

El Incremento 4 implementó:

- `POST /v1/calculos/lineas` — expone `LineCalculationService` mediante handler AWS Lambda
- `POST /v1/calculos/documento` — orquesta `LineCalculationService` + `DocumentSummaryService`
- `GET /health` — salud del proceso
- Validación Zod con condiciones por `tipoDocumento`
- Serialización que omite propiedades de Condición 4 del JSON de salida
- Mapeo de errores a `400`, `413`, `422` y `500`

Ver [`docs/contratos/http-api.md`](http-api.md) para el contrato HTTP externo completo.
