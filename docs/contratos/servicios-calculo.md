# Contrato de Servicios de Cálculo — `facturazen-api`

Especifica los contratos TypeScript de los tres servicios de aplicación implementados.

> Para el contrato HTTP externo (endpoints, JSON, códigos de estado, seguridad), ver [`http-api.md`](http-api.md).

---

## 1. LineCalculationService

### 1.1. Firma

```typescript
LineCalculationService.calcularLineas(rawRequest: unknown): readonly LineCalculationResult[]
```

Valida y calcula todas las líneas de detalle de un comprobante. Es el único punto de entrada al pipeline de Fase 1.

Ejecuta tres capas de validación antes de invocar el dominio:
1. Validación estructural con Zod.
2. Validación de condiciones normativas por `tipoDocumento`.
3. Guardia Normativa (bloquea reglas `CONFLICTIVA` o `PENDIENTE`).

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

> **Contrato de cálculo vs. contrato XML:** `codigoCABYS`, `unidadMedida` y `detalle` son obligatorios en el XML de Hacienda pero no son operandos de ninguna fórmula de cálculo. La calculadora los acepta como opcionales; el servicio de emisión es responsable de validar su presencia antes de construir el XML.

| Campo | FE/FEE/FEC/TE/NC/ND | REP | Validación |
| :--- | :--- | :--- | :--- |
| `numeroLinea` | Obligatorio | Condicional | Entero 1–1000 |
| `codigoCABYS` | Opcional (XML: obligatorio en FE/FEE/FEC/TE) | **Inexistente** | 13 dígitos numéricos |
| `cantidad` | Obligatorio | **Inexistente** | Decimal > 0 (string) |
| `unidadMedida` | Opcional (XML: obligatorio) | **Inexistente** | 1–15 chars |
| `detalle` | Opcional (XML: obligatorio) | Opcional (XML: obligatorio) | 3–200 chars |
| `precioUnitario` | Obligatorio | **Inexistente** | Decimal ≥ 0 (string) |
| `montoTotal` | **Inexistente** | Obligatorio | Decimal > 0 (string). Monto sin impuestos (pág. 35) |
| `descuentos` | Opcional (máx 5) | **Inexistente** | Ver tabla de descuentos |
| `impuestos` | Obligatorio/Condicional | Condicional | Ver tabla de impuestos |
| `baseImponibleEspecial` | Condicional | **Inexistente** | Decimal > 0. Requerido con `codigo="07"` o `ivaCobradoFabrica="01"` |
| `ivaCobradoFabrica` | Condicional | **Inexistente** | `"01"` o `"02"` (Nota 21). `"01"` implementado (R-ASU-01): IVA va a `ImpuestoAsumidoEmisorFabrica` |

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

Resultado verificado contra el código (2 × 500000, descuento 50000, IVA 13%, exoneración 5%):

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

### 1.6. Errores

| Código de dominio | Causa |
| :--- | :--- |
| `ZodError` | Estructura inválida: campo faltante, tipo incorrecto, propiedad desconocida |
| `FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE` | Campo con Condición 4 enviado para el `tipoDocumento` |
| `MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE` | Campo obligatorio ausente para el `tipoDocumento` |
| `TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT` | Código de impuesto bloqueado para el tipo (`"08"` en FEE/REP) |
| `DISCOUNT_EXCEEDS_SUBTOTAL` | Suma de descuentos supera el `MontoTotal` |
| `NORMATIVE_RULE_PENDING_VALIDATION` | Escenario `CONFLICTIVA` o `PENDIENTE` — ver [`normativa/ambiguedades.md`](../normativa/ambiguedades.md) |

---

## 2. DocumentSummaryService

### 2.1. Firma

```typescript
DocumentSummaryService.calcularResumen(
  tipoDocumento: string,
  lineasCalculadas: readonly LineCalculationResult[],
  lineasConCABYS?: readonly LineaConCABYS[],
  otrosCargos?: readonly OtroCargo[]
): DocumentSummaryResult
```

Recibe los resultados de `LineCalculationService` (Fase 1) y produce los totales del `ResumenFactura`.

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
| `totalVenta` | Siempre presente | Σ MontoTotal (FE/…/ND); Σ MontoTotalLinea (REP) |
| `totalDescuentos` | Condición 4 en REP; `undefined` cuando no hay descuentos | Σ MontoDescuento. Ausente del JSON cuando no hay descuentos o en REP |
| `totalVentaNeta` | Siempre presente | TotalVenta − TotalDescuentos |
| `totalDesgloseImpuesto` | Siempre presente (array vacío si no hay impuestos) | Desglose por (Codigo, CodigoTarifaIVA) |
| `totalImpuesto` | Condición 4 en REP | Σ ImpuestoNeto |
| `totalImpAsumEmisorFabrica` | Condición 4 en FEE, FEC, REP | Σ ImpuestoAsumidoEmisorFabrica |
| `totalComprobante` | Siempre presente | TotalVentaNeta + TotalImpuesto + TotalOtrosCargos; REP: = TotalVenta |
| `totalOtrosCargos` | Condición 4 en REP; `undefined` cuando no se proveen `otrosCargos` | Σ MontoCargo |
| `totalIVADevuelto` | Siempre `undefined` | Pendiente (AMB-5D-01) |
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

> **Evolución contractual DT-01:** Los códigos `DUPLICATE_LINE_NUMBER`, `DUPLICATE_CABYS_ASSOCIATION` y `DOCUMENT_TYPE_MISMATCH` reemplazan el uso de `INVALID_DOCUMENT_TYPE` en Fase 2. El código `INVALID_DOCUMENT_TYPE` se preserva en `DOMAIN_ERROR_CODES` y sigue siendo lanzado por `assertValidDocumentType()` (tipo de documento literalmente inválido) y por la guardia defensiva de `stage1-monto-total.ts`. Los tres nuevos códigos producen `422 UNPROCESSABLE_REQUEST` sin `ambiguityId`, igual que cualquier `DomainError` ordinario. Los esquemas `LineaConCABYSSchema` e `IdentificacionTerceroSchema` ahora rechazan propiedades desconocidas con `ZodError → 400 INVALID_REQUEST`, consistente con todos los demás esquemas y con el contrato HTTP documentado.

| Condición | Error |
| :--- | :--- |
| `tipoDocumento` inválido | `ZodError` |
| `lineasCalculadas` vacío | `DomainError(MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE)` |
| `tipoDocumento` inconsistente entre líneas | `DomainError(DOCUMENT_TYPE_MISMATCH)` |
| `codigoCABYS` con formato inválido | `ZodError` |
| `numeroLinea` duplicado en `lineasCalculadas` | `DomainError(DUPLICATE_LINE_NUMBER)` — regla `R-RES-LINEA-UNICA` (invariante de contrato interno, `INFERIDA`) |
| `numeroLinea` duplicado en `lineasConCABYS` | `DomainError(DUPLICATE_CABYS_ASSOCIATION)` |
| `numeroLinea` en `lineasConCABYS` sin correspondencia en `lineasCalculadas` | `DomainError(DUPLICATE_CABYS_ASSOCIATION)` |
| Línea en `lineasCalculadas` sin entrada en `lineasConCABYS` | `DomainError(MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE)` |
| Líneas con exoneración cuando se provee `lineasConCABYS` | `NormativePendingValidationError(AMB-5C-01)` |
| Líneas sin impuesto IVA cuando se provee `lineasConCABYS` | `NormativePendingValidationError(AMB-SIN-IVA-01)` |
| Línea con más de un impuesto IVA cuando se provee `lineasConCABYS` | `NormativePendingValidationError(AMB-MULTI-IVA-01)` |
| `otrosCargos` con `tipoDocumento = REP` | `DomainError(FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE)` |
| `montoCargo ≤ 0` en algún cargo | `ZodError` |
| `tipoDocumentoOC` inválido | `ZodError` |
| Código `99` sin `tipoDocumentoOTROS` | `ZodError` |
| Código `04` sin `identificacionTercero` o `nombreTercero` | `ZodError` |
| Propiedad desconocida en `lineasConCABYS[]` | `ZodError` |
| Propiedad desconocida en `identificacionTercero` | `ZodError` |

### 2.6. Invariantes garantizadas

```
TotalVentaNeta = TotalVenta − TotalDescuentos          (todos excepto REP)
TotalVentaNeta + TotalImpuesto + TotalOtrosCargos = TotalComprobante  (todos excepto REP)
TotalGravado + TotalExento + TotalNoSujeto = TotalVenta  (5B sin exoneradas)
```

---

## 3. DocumentoCalculationService

### 3.1. Firma

```typescript
DocumentoCalculationService.calcularDocumento(rawRequest: unknown): DocumentoCalculadoResult
```

Orquesta `LineCalculationService` (Fase 1) → `DocumentSummaryService` (Fase 2) en una sola operación. Garantiza que el consumidor no pueda inyectar resultados de Fase 1 precalculados sin pasar por la validación del dominio.

### 3.2. Estructura de entrada

```json
{
  "tipoDocumento": "FE",
  "lineas": [
    {
      "numeroLinea": 1,
      "cantidad": "1",
      "precioUnitario": "1000000",
      "impuestos": [{ "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }]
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

`lineasConCABYS` y `otrosCargos` son opcionales. El campo `lineas` acepta el mismo contrato que `LineCalculationService.calcularLineas()` (ver §1.3).

### 3.3. Estructura de salida

```typescript
interface DocumentoCalculadoResult {
  readonly tipoDocumento: string;
  readonly lineas: readonly LineCalculationResult[];
  readonly resumen: DocumentSummaryResult;
}
```

`lineas` contiene los resultados de Fase 1 (mismo contrato que §1.4). `resumen` contiene los totales de Fase 2 (mismo contrato que §2.4).

### 3.4. Errores

Propaga todos los errores de `LineCalculationService` (§1.6) y `DocumentSummaryService` (§2.5). La validación Zod del request documental ocurre antes de invocar los servicios internos.

---

## Navegación relacionada

- [`http-api.md`](http-api.md) — contrato HTTP externo: endpoints, JSON, códigos de estado, seguridad
- [`normativa/ambiguedades.md`](../normativa/ambiguedades.md) — catálogo de bloqueos normativos con `ambiguityId`
- [`normativa/matriz-reglas.md`](../normativa/matriz-reglas.md) — reglas tributarias con fórmulas y estado normativo
- [`normativa/glosario.md`](../normativa/glosario.md) — prefijos de reglas, condiciones de campo, tipos de comprobante
