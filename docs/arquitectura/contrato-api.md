# Contrato HTTP de la API (`facturazen-api`)

Este documento especifica el contrato de comunicación HTTP (`JSON`) para los cálculos tributarios y monetarios de **Factura Zen 3.0**, manteniendo una separación estricta entre las **decisiones de diseño de nuestra API (`CONTRATO_API`)** y las **exigencias del esquema XML oficial v4.4 del Ministerio de Hacienda (`XML_HACIENDA`)**.

---

## 1. Separación entre Decisiones de Diseño de la API y Exigencias del XML Oficial

| Aspecto | Exigencia del XML Oficial v4.4 (`XML_HACIENDA`) | Decisión de Diseño de la API (`CONTRATO_API`) |
| :--- | :--- | :--- |
| **Tipo de comprobante** | Se identifica por el nodo raíz XML y por `TipoDocumento` en la clave numérica (Nota 1). | Parámetro explícito y obligatorio `tipoDocumento` en la raíz del request JSON con valores enum: `"FE"`, `"FEE"`, `"FEC"`, `"TE"`, `"NC"`, `"ND"`, `"REP"`. |
| **Representación numérica decimal** | `DecimalDineroType` / `DecimalType` con hasta 5 decimales en el texto del nodo XML. | Strings decimales exactos en el response JSON (`"1000.00000"`) para preservar precisión sin pérdida IEEE 754. En el request se aceptan `string` validados por expresión regular. |
| **Campos con Condición `4` (Inexistente)** | Ausencia total del nodo XML. Incluir una etiqueta vacía provoca rechazo del XSD de Hacienda. | Omisión completa de la propiedad en el JSON de salida (`undefined`). Nunca se serializa `null` para campos inexistentes. |
| **Campos obligatorios cuyo valor calculado es cero** | El nodo XML debe existir con valor `0.00000`. | La propiedad se incluye en el JSON de salida con el string `"0.00000"`. |
| **`condicionVenta` e `informacionReferencia`** | Campos obligatorios/condicionales del comprobante XML ante Hacienda (págs. 24 y 57–58). | **XML_ONLY — eliminados del contrato de la calculadora.** No son operandos de ninguna fórmula ni selectores de tratamiento tributario. Son responsabilidad de la API interna de facturación. `DocumentCalculationRequestSchema` usa `.strict()` y los rechazará si se envían. Los catálogos `condicion-venta.ts` y `reference-info.ts` permanecen exportados desde `src/index.ts` para uso de la API interna. |
| **Estructura de `REP`** | Solo `NumeroLinea`, `Detalle` e `Impuesto > Monto` son Condición `3`; el resto es Condición `4`. | El endpoint recibe `montoTotal` por línea (R-LIN-02) como campo de entrada explícito. `codigoTarifaIVA` y `tarifa` son parámetros internos de cálculo (no campos XML del REP) requeridos para ejecutar R-IVA-06. Todos los campos de Condición `4` se omiten del response. |
| **Documentos sin `DetalleServicio`** | Permitidos en `FE`, `TE`, `NC` y `ND` solo con `OtrosCargos` códigos `"04"`, `"08"`, `"09"` o `"10"` (Nota 16, págs. 26 y 47). | El endpoint de Fase 1 exige al menos una línea; `lineas: []` retorna `422 OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1`. |
| **Escenarios con ambigüedad normativa** | El Anexo 1 v4.4 presenta contradicciones internas en ciertos impuestos/descuentos (`AMB-01` a `AMB-07`). | La API bloquea cualquier escenario `CONFLICTIVA` o `PENDIENTE` con `422 NORMATIVE_RULE_PENDING_VALIDATION`. |

---

## 2. Punto de entrada actual y endpoints planificados

| Fase | Componente | Propósito | Estado |
| :--- | :--- | :--- | :--- |
| **Fase 1** | `LineCalculationService.calcularLineas()` | Calcula importes monetarios, descuentos, bases imponibles, impuestos específicos, IVA, exoneraciones y totales por línea de detalle, respetando las restricciones de `tipoDocumento`. | **Implementado** |
| **Fase 1 HTTP** | `POST /v1/calculos/lineas` | Expone `LineCalculationService` mediante handler AWS Lambda + API Gateway con validación Zod y serialización de respuesta. | **Propuesto — Incremento 4** |
| **Fase 2** | `POST /v1/calculos/comprobante` | Ejecuta Fase 1 + `OtrosCargos` + `ResumenFactura` (totales grabados, exentos, exonerados, desglose de impuestos y `TotalComprobante`). | **Propuesto — Fase 2** |

> El handler HTTP no existe aún en el repositorio. No hay `src/infrastructure/`. El punto de entrada público actual es `LineCalculationService.calcularLineas()` exportado desde `src/index.ts`.

---

## 3. Especificación de Request — `LineCalculationService.calcularLineas()`

### 3.1. Cuerpo de la Petición (Ejemplo `FE` con Exoneración)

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
          "naturalezaDescuento": "Descuento promocional de temporada"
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


### 3.2. Detalle de Campos de Entrada y Reglas de Validación

#### Nivel Raíz del Request

| Campo JSON | Tipo | Obligatoriedad | Regla de Validación |
| :--- | :--- | :--- | :--- |
| `tipoDocumento` | `string` (enum) | **Obligatorio** | Valores: `"FE"`, `"FEE"`, `"FEC"`, `"TE"`, `"NC"`, `"ND"`, `"REP"`. |
| `lineas` | `array` | **Obligatorio** | De `1` a `1000` elementos. `lineas: []` retorna `422 OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1`. |

> **`condicionVenta` e `informacionReferencia` — XML_ONLY (no forman parte del contrato de la calculadora):** Estos campos no son operandos de ninguna fórmula ni selectores de tratamiento tributario. Son responsabilidad de la API interna de facturación. `DocumentCalculationRequestSchema` usa `.strict()` y los rechazará si se envían. Los catálogos `condicion-venta.ts` y `reference-info.ts` permanecen exportados desde `src/index.ts` para uso de la API interna.

#### Nivel `lineas[]` (`LineaDetalle`)

| Campo JSON | Condición en `FE/TE/NC/ND/FEC/FEE` | Condición en `REP` | Reglas de Validación |
| :--- | :--- | :--- | :--- |
| `numeroLinea` | Obligatorio (`1`) | Condicional (`3`) | Entero entre `1` y `1000`. |
| `codigoCABYS` | Obligatorio (`1`) | **Inexistente (`4`)** | Exactamente 13 dígitos numéricos. En `REP` debe omitirse. ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** `R-IVA-02` (`INFERIDA`, aprobada) lo define como fallback para resolver `codigoTarifaIVA`/`tarifa` consultando `CabysRepositoryPort`. No activo en Fase 1. |
| `cantidad` | Obligatorio (`1`) | **Inexistente (`4`)** | Decimal `> 0` (string). En `REP` debe omitirse. ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** Podría usarse en el futuro para validar coherencia semántica con unidades de impuestos específicos. |
| `unidadMedida` | Obligatorio (`1`) | **Inexistente (`4`)** | Código del catálogo oficial de unidades (1–15 chars). En `REP` debe omitirse. |
| `detalle` | Obligatorio (`1`) | Condicional (`3`) | String de 3 a 200 caracteres. |
| `precioUnitario` | Obligatorio (`1`) | **Inexistente (`4`)** | Decimal `>= 0` (string). En `REP` debe omitirse. |
| `montoTotal` | **Inexistente (`4`)** | **Obligatorio (`1`)** | Decimal `> 0` (string). Exclusivo de `REP` (R-LIN-02, pág. 35). Representa el monto a pagar sobre el bien o servicio originalmente facturado **sin incluir impuestos** (texto literal pág. 35). El IVA se calcula internamente como `SubTotal × Tarifa/100` (R-IVA-06) y se suma en `MontoTotalLinea`. En `FE/FEE/FEC/TE/NC/ND` se rechaza con `422 FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE`; en `REP` su ausencia retorna `422 MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE`. |
| `ivaCobradoFabrica` | Condicional (`2`) | **Inexistente (`4`)** | Valores `"01"` o `"02"` (Nota 21). `"01"` habilita edición de `BaseImponible > 0` y suma el IVA a `ImpuestoAsumidoEmisorFabrica`; `"02"` exige tarifa exenta (`CodigoTarifaIVA = "10"`). **Bloqueado cuando `"01"`:** la propagación de `esAsumidoPorEmisor=true` no está implementada en el pipeline (R-ASU-01 pendiente). |
| `baseImponibleEspecial` | Condicional (`2`) | **Inexistente (`4`)** | Decimal `> 0`. Suministrado por el cliente cuando `codigo === "07"` o `ivaCobradoFabrica === "01"`. Prohibido en `FEE`. |
| `descuentos` | Opcional (`3`, máx 5) | **Inexistente (`4`)** | Arreglo de hasta 5 descuentos. Ver tabla de descuentos. |
| `impuestos` | Obligatorio/Condicional (`1`/`2`) | Condicional (`3`) | En `REP`, cada impuesto requiere `codigo`, `codigoTarifaIVA` y `tarifa` como parámetros internos de cálculo (R-IVA-06). Ver tabla de impuestos. |

#### Nivel `lineas[].descuentos[]`

| Campo JSON | Obligatoriedad | Reglas de Validación |
| :--- | :--- | :--- |
| `montoDescuento` | Obligatorio | Decimal `> 0` (string). |
| `codigoDescuento` | Obligatorio | Catálogo Nota 20: `"01"`..`"09"`, `"99"`. **Guardia `AMB-06`:** código `"02"` o mezcla de `"01"`/`"03"` con otros en la misma línea → `422 NORMATIVE_RULE_PENDING_VALIDATION`. |
| `codigoDescuentoOTRO` | Condicional | String (5–100 chars). Obligatorio si `codigoDescuento === "99"`. |
| `naturalezaDescuento` | Condicional | String (3–80 chars). Obligatorio si `codigoDescuento === "99"`. ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** actualmente solo validación estructural; podría convertirse en selector de tratamiento tributario futuro. |

#### Nivel `lineas[].impuestos[]` (`Impuesto`)

| Campo JSON | Condición | Reglas de Validación |
| :--- | :--- | :--- |
| `codigo` | Obligatorio (`1` en `FE..FEE`; `1` en `REP` cuando el nodo está presente) | Catálogo Nota 8: `"01"`, `"02"`, `"03"`, `"04"`, `"05"`, `"06"`, `"07"`, `"08"`, `"12"`, `"99"`. Si `tipoDocumento === "FEE"` y `codigo === "08"`, se rechaza (AMB-FEE-08: bloqueo conservador, `ImpuestoNeto` es Condición 4 en `FEE`). Si `tipoDocumento === "REP"` y `codigo === "08"`, se rechaza (AMB-REP-08: fórmula de IVA en REP no define excepción para factor). **Guardia `AMB-01`, `AMB-02` y `99`:** códigos `"02"`, `"04"`, `"99"` → `422 NORMATIVE_RULE_PENDING_VALIDATION`. |
| `codigoImpuestoOTRO` | Condicional (`2`) | String (5–100 chars). Obligatorio si `codigo === "99"`. |
| `codigoTarifaIVA` | Condicional (`2`) | Catálogo Nota 8.1 (`"01"` a `"11"`). Obligatorio si `codigo` es `"01"` o `"07"`. En `REP`: Condición `4` en el XML, pero **requerido como parámetro interno de cálculo** para R-IVA-06 (`SubTotal × Tarifa/100`). **Guardia `AMB-03`:** `codigoTarifaIVA === "07"` → `422 NORMATIVE_RULE_PENDING_VALIDATION`. `"05"` y `"06"` solo en `NC`/`ND`. |
| `tarifa` | Condicional (`2`) | Para `codigo` `"01"` o `"07"`: la API resuelve la tarifa oficial desde `codigoTarifaIVA`; si el cliente la envía debe coincidir. Para `codigo === "12"` (Cemento): obligatorio (`5.00`). En `REP`: Condición `4` en el XML, pero **requerido como parámetro interno de cálculo**. |
| `factorCalculoIVA` | Condicional (`2`) | Decimal con formato `Decimal(5,4)`: máximo 1 entero y 4 decimales (ej. `0.0650`, `9.9999`). Valor `> 0`. Obligatorio si `codigo === "08"` (Bienes Usados). Bloqueado en `FEE` (AMB-FEE-08: `ImpuestoNeto` es Condición 4 en `FEE`) y en `REP` (AMB-REP-08: fórmula de IVA en REP definida como `SubTotal × Tarifa` sin excepción para factor). `FactorCalculoIVA` es Condición 2 en todos los comprobantes según pág. 39; el bloqueo se gestiona mediante `forbiddenDocumentTypes` en el catálogo. |
| `tipoProductoEspecifico` | Condicional (`2`) | `"BEBIDA_SIN_ALCOHOL"` o `"JABON_TOCADOR"`. **Obligatorio cuando `codigo === "05"`** para distinguir R-ESP-05A (bebidas) de R-ESP-05B (jabones). Pág. 43. |
| `datosImpuestoEspecifico` | Condicional (`2`) | Obligatorio para códigos `"03"`, `"05"`, `"06"`. Ver tabla de datos específicos. |
| `exoneracion` | Opcional (`3`) | Prohibido en `FEE` y `REP`. **Guardia `AMB-05`:** solo en `codigo === "01"` (sin descuentos `"01"`/`"03"`) o `codigo === "07"`. |

#### Nivel `lineas[].impuestos[].datosImpuestoEspecifico`

| Campo JSON | Usado en código | Obligatoriedad | Reglas de Validación |
| :--- | :--- | :--- | :--- |
| `cantidadUnidadMedida` | `03`, `05` (bebidas), `06` | Obligatorio | Decimal `> 0` (string). En código `03`: total de litros gravados en la transacción (no litros/unidad de empaque). |
| `impuestoUnidad` | `03`, `05`, `06` | Obligatorio | Decimal `> 0` (string). Monto fijo por unidad de impuesto. |
| `volumenUnidadConsumo` | `05` | Obligatorio para código `05` | Decimal(7,2): hasta 5 enteros y máximo 2 decimales (pág. 41). Regex: `^\d{1,5}(?:\.\d{1,2})?$`. |
| `porcentaje` | `04` | Obligatorio para código `04` | Entero positivo. Código `04` bloqueado por AMB-01. |
| `proporcion` | `04` | Obligatorio para código `04` | Decimal (string). Código `04` bloqueado por AMB-01. |


---

## 4. Especificación de Response — `200 OK`

### 4.1. Regla de Serialización de Campos Condicionales e Inexistentes

1. **Omisión de campos Inexistentes (`Condición 4`) y Opcionales no presentes (`Condición 2/3`):** Si un campo tiene Condición `4` para el `tipoDocumento` evaluado, o es un nodo condicional que no aplica, **la propiedad se omite por completo del JSON de respuesta**. Nunca se devuelve `null` para representar ausencia de nodo XML.
2. **Representación de valores cero cuando el nodo XML sí aplica:** Cuando el nodo es Obligatorio (`1`) o Condicional (`2`) aplicable y su resultado matemático es cero, la propiedad **sí se incluye** con el valor `"0.00000"`.
3. **Campos de entrada no devueltos:** `codigoCABYS`, `unidadMedida`, `detalle` y otros campos de entrada que no son resultados de cálculo no se incluyen en el response. El response contiene exclusivamente los resultados calculados por el pipeline.

### 4.2. Estructura del Response por Línea

El response de `POST /v1/calculos/lineas` devuelve un arreglo de resultados por línea. Cada elemento contiene:

| Campo | Tipo | Condición | Descripción |
| :--- | :--- | :--- | :--- |
| `numeroLinea` | `number` | Siempre | Número de línea (espejo de la entrada). |
| `tipoDocumento` | `string` | Siempre | Tipo de comprobante (espejo de la entrada). |
| `montoTotal` | `DecimalMoney` | Siempre | R-LIN-01: `Cantidad × PrecioUnitario`. En REP: `montoTotal` de entrada (R-LIN-02). |
| `descuentos` | `array` | Siempre (vacío si no hay) | Descuentos calculados en cascada (R-DES-02). |
| `subTotal` | `DecimalMoney` | Siempre | R-LIN-03: `MontoTotal − ΣDescuentos`. |
| `baseImponible` | `DecimalMoney` | Condición `4` en `FEE` y `REP` | R-BAS-01/R-BAS-02. `undefined` en `FEE` y `REP`. |
| `impuestos` | `array` | Siempre (vacío si no hay) | Impuestos calculados (específicos primero, IVA después). |
| `impuestoAsumidoEmisorFabrica` | `DecimalMoney` | Condición `4` en `FEE`, `FEC` y `REP` | R-ASU-01. `"0.00000"` en `FE`/`TE` sin impuestos asumidos. |
| `impuestoNeto` | `DecimalMoney` | Condición `4` en `FEE` | R-NET-01. |
| `montoTotalLinea` | `DecimalMoney` | Siempre | R-TOT-01: `SubTotal + ImpuestoNeto`. |
| `reglasAplicadas` | `string[]` | Siempre | Trazabilidad de reglas normativas activadas. |

### 4.3. Ejemplo 1: Response para `FE` (con Exoneración)

En `FE`, `baseImponible` aparece porque el nodo XML es Condición `2` aplicable. `impuestoAsumidoEmisorFabrica` se serializa como `"0.00000"` porque en `FE` es Condición `1` (Obligatorio). `montoExoneracion` se incluye en el nodo `impuestos[]` cuando R-EXO-01 aplica.

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000000.00000",
      "descuentos": [
        {
          "codigoDescuento": "07",
          "montoDescuento": "50000.00000"
        }
      ],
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

> **Cálculo verificado (R-EXO-01, Incremento 3.2B):**
> - `Monto IVA = 950000 × 0.13 = 123500.00000`
> - `MontoExoneracion = 950000 × (5/100) = 47500.00000`
> - `ImpuestoNeto = 123500 − 47500 = 76000.00000`
> - `MontoTotalLinea = 950000 + 76000 = 1026000.00000`
>
> Los campos administrativos de la exoneración (`tipoDocumentoEX1`, `numeroDocumento`, `articulo`, `inciso`, `nombreInstitucion`, `fechaEmisionEX`) son XML_ONLY y no se devuelven en el response de la calculadora.

### 4.4. Ejemplo 2: Response para `FEE` (Factura Electrónica de Exportación)

En `FEE`, `baseImponible`, `factorCalculoIVA`, `exoneracion` e `impuestoAsumidoEmisorFabrica` son Condición `4` (Inexistente) según el Anexo 1 (págs. 37, 39, 44–46). Se omiten completamente.

> **Estado del Incremento 3.2B:** `FEE` con `codigoTarifaIVA` en `{"01", "11"}` (tarifa 0%) retorna `Monto = 0.00000` (R-IVA-FEE-01 VERIFICADA). `FEE` con tarifa positiva está bloqueado (AMB-FEE-01). `ImpuestoNeto` es Condición `4` en `FEE` y se omite del response. El ejemplo siguiente corresponde a `FEE` con IVA exento (`codigoTarifaIVA = "10"`):

```json
{
  "tipoDocumento": "FEE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "50000.00000",
      "subTotal": "50000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "10",
          "monto": "0.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "montoTotalLinea": "50000.00000",
      "reglasAplicadas": ["R-LIN-01", "R-LIN-03", "R-IVA-04", "R-TOT-01"]
    }
  ]
}
```

### 4.5. Ejemplo 3: Response para `REP` (Recibo Electrónico de Pago)

En `REP`, casi todos los campos de `LineaDetalle` e `Impuesto` son Condición `4`. Solo existen `numeroLinea`, `detalle` e `impuestos[].monto` (Condición `3`). `baseImponible` e `impuestoAsumidoEmisorFabrica` son Condición `4` y se omiten.

**Semántica de `montoTotal` en REP (pág. 35):** El campo de entrada `montoTotal` representa el monto a pagar **sin incluir impuestos** (texto literal: *"se debe incluir el monto a pagar sobre el bien o servicio originalmente facturado sin incluir impuestos"*). El IVA se calcula internamente como `SubTotal × (Tarifa / 100)` (R-IVA-06, pág. 42) y se suma en `MontoTotalLinea`. `codigoTarifaIVA` y `tarifa` son parámetros del contrato interno de cálculo, no campos XML del REP:

```json
{
  "tipoDocumento": "REP",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000.00000",
      "subTotal": "1000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": null,
          "monto": "130.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "impuestoNeto": "130.00000",
      "montoTotalLinea": "1130.00000",
      "reglasAplicadas": ["R-LIN-02", "R-LIN-03", "R-IVA-06", "R-NET-01", "R-TOT-01"]
    }
  ]
}
```

> **Request correspondiente para el REP anterior:**
> ```json
> {
>   "tipoDocumento": "REP",
>   "lineas": [
>     {
>       "numeroLinea": 1,
>       "detalle": "Abono parcial a factura de venta a crédito IVA 13%",
>       "montoTotal": "1000.00000",
>       "impuestos": [
>         { "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }
>       ]
>     }
>   ]
> }
> ```

### 4.6. Ejemplo 4: Response para `FE` con Impuestos Específicos (código 03 + IVA)

Combustibles: `Monto03 = CantidadUnidadMedida × ImpuestoUnidad`. Código `03` **no** integra `BaseImponible`.

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "montoTotal": "1000.00000",
      "subTotal": "1000.00000",
      "baseImponible": "1000.00000",
      "impuestos": [
        {
          "codigo": "03",
          "codigoTarifaIVA": null,
          "monto": "1000.00000",
          "esAsumidoPorEmisor": false
        },
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "monto": "130.00000",
          "esAsumidoPorEmisor": false
        }
      ],
      "impuestoAsumidoEmisorFabrica": "0.00000",
      "impuestoNeto": "1130.00000",
      "montoTotalLinea": "2130.00000",
      "reglasAplicadas": ["R-LIN-01", "R-LIN-03", "R-ESP-03", "R-BAS-01", "R-IVA-03", "R-NET-01", "R-ASU-01", "R-TOT-01"]
    }
  ]
}
```

> **Request correspondiente:**
> ```json
> {
>   "tipoDocumento": "FE",
>   "lineas": [
>     {
>       "numeroLinea": 1,
>       "cantidad": "10.000",
>       "precioUnitario": "100.00000",
>       "impuestos": [
>         {
>           "codigo": "03",
>           "datosImpuestoEspecifico": { "cantidadUnidadMedida": "500.00", "impuestoUnidad": "2.00000" }
>         },
>         { "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }
>       ]
>     }
>   ]
> }
> ```


---

## 5. Contrato de Errores y Escenarios No Soportados

Todas las respuestas de error devuelven un objeto JSON determinista:

```json
{
  "error": {
    "codigo": "NORMATIVE_RULE_PENDING_VALIDATION",
    "mensaje": "El cálculo del Impuesto Específico de Bebidas Alcohólicas (código 04) se encuentra bloqueado porque el factor Proporción presenta una contradicción normativa pendiente de aclaración (AMB-01).",
    "detalles": [
      {
        "numeroLinea": 1,
        "campo": "lineas[0].impuestos[0].codigo",
        "regla": "R-ESP-04 / AMB-01",
        "referenciaNormativa": "Anexo 1 v4.4, págs. 39, 40 y 43 (Notas 10, 11 y 12)"
      }
    ]
  }
}
```

### Catálogo de Códigos de Error HTTP

| HTTP Status | Código de Error | Causa |
| :--- | :--- | :--- |
| `400 Bad Request` | `INVALID_PAYLOAD_FORMAT` | JSON malformado, tipos de datos inválidos, strings numéricos que exceden la escala permitida, o falta de campos requeridos (error Zod). |
| `422 Unprocessable Entity` | `FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE` | Se envió un campo cuya condición en el Anexo 1 v4.4 es `4` (Inexistente) para el `tipoDocumento` indicado (ej. `descuentos`, `precioUnitario` o `cantidad` en `REP`; `exoneracion` o `factorCalculoIVA` en `FEE`; `montoTotal` como entrada en `FE/FEE/FEC/TE/NC/ND`). |
| `422 Unprocessable Entity` | `MISSING_REQUIRED_FIELD_FOR_DOCUMENT_TYPE` | Falta un campo obligatorio para el `tipoDocumento`: `montoTotal` ausente en `REP` (R-LIN-02); nodo `Impuesto` presente en `REP` sin `codigo` (Condición 1, pág. 37); `codigoTarifaIVA` o `tarifa` ausentes en impuesto REP (requeridos para R-IVA-06). |
| `422 Unprocessable Entity` | `TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT` | Código de impuesto bloqueado para el `tipoDocumento`: `codigo === "08"` en `FEE` (AMB-FEE-08) o en `REP` (AMB-REP-08); `codigo === "07"` en `FEE` o `REP` (`BaseImponible` Condición 4 en `FEE`; `forbiddenDocumentTypes` en catálogo). |
| `422 Unprocessable Entity` | `OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1` | Se envió `lineas: []`. Omitir `DetalleServicio` solo es válido con `OtrosCargos` exclusivos (Nota 16, págs. 26 y 47), lo cual pertenece a Fase 2. |
| `422 Unprocessable Entity` | `DISCOUNT_EXCEEDS_SUBTOTAL` | La suma de descuentos supera el `MontoTotal` o el saldo remanente de la línea (Anexo 1, pág. 35). |
| `422 Unprocessable Entity` | `MISSING_SPECIAL_TAX_PARAMETERS` | Se solicitó calcular un impuesto específico (`"03"`, `"05"`, `"06"`, `"12"`) sin los parámetros condicionales obligatorios (`datosImpuestoEspecifico`, `tipoProductoEspecifico` para código `05`, `tarifa` para código `12`). |
| `422 Unprocessable Entity` | `TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT` | Se usó `codigoTarifaIVA` `"05"` o `"06"` en un documento que no es `"NC"` ni `"ND"` (Bitácora ítem 66, Nota 8.1 llamadas 30 y 31). |
| `422 Unprocessable Entity` | `EXONERATION_EXCEEDS_TAX_TARIFF` | `tarifaExonerada` es mayor que la tarifa del impuesto o supera `0.50` cuando `codigoTarifaIVA === "09"` (Anexo 1, pág. 45). |
| `422 Unprocessable Entity` | `NORMATIVE_RULE_PENDING_VALIDATION` | La petición activa una regla `CONFLICTIVA` o `PENDIENTE`:<br>- `AMB-01`: código `"04"` (Bebidas alcohólicas).<br>- `AMB-02`: código `"02"` (Selectivo de consumo).<br>- `AMB-03`: `codigoTarifaIVA === "07"` (Transitorio 8%).<br>- `AMB-05`: Exoneración sobre código `"08"`, impuestos específicos (`02..06, 12`) o líneas con descuentos `"01"`/`"03"`.<br>- `AMB-06`: Descuento código `"02"` o mezcla de `"01"`/`"03"` con otros en la misma línea.<br>- `AMB-07`: Regalía/bonificación parcial (descuento `"01"`/`"03"` que no cubre el 100% de `MontoTotal`).<br>- `R-ESP-99`: código `"99"` (Otros). |

> **Errores eliminados del contrato de la calculadora:** `INVALID_REP_CONDICION_VENTA` y `MISSING_REQUIRED_REFERENCE_INFO` ya no son errores de esta API. La validación de `condicionVenta` e `informacionReferencia` es responsabilidad de la API interna de facturación.

---

## 6. Fórmulas de Cálculo Implementadas (Referencia)

| Regla | Código | Fórmula | Integra `BaseImponible` | Referencia |
| :--- | :--- | :--- | :--- | :--- |
| R-LIN-01 | — | `MontoTotal = Cantidad × PrecioUnitario` | — | Pág. 35 |
| R-LIN-02 | REP | `MontoTotal = montoTotal` (entrada directa) | — | Pág. 35 |
| R-LIN-03 | — | `SubTotal = MontoTotal − ΣDescuentos` | — | Pág. 35 |
| R-BAS-01 | — | `BaseImponible = SubTotal` (sin específicos que integren) | — | Pág. 37 |
| R-BAS-02 | — | `BaseImponible = SubTotal + Σ(Monto_05, Monto_12)` | — | Pág. 37 |
| R-ESP-03 | `03` Combustibles | `CantidadUnidadMedida × ImpuestoUnidad` | **No** | Pág. 43 |
| R-ESP-05A | `05` Bebidas sin alcohol | `Cantidad × CantidadUnidadMedida × (ImpuestoUnidad / VolumenUnidadConsumo)` | **Sí** | Pág. 43 (Nota 10) |
| R-ESP-05B | `05` Jabones de tocador | `Cantidad × VolumenUnidadConsumo × ImpuestoUnidad` | **Sí** | Pág. 43 (Nota 13) |
| R-ESP-06 | `06` Tabaco | `Cantidad × CantidadUnidadMedida × ImpuestoUnidad` | **No** | Pág. 44 |
| R-ESP-12 | `12` Cemento | `SubTotal × (Tarifa / 100)` | **Sí** | Pág. 44 |
| R-IVA-03 | `01` IVA General | `BaseImponible × (Tarifa / 100)` | — | Pág. 42 |
| R-IVA-06 | `01` en REP | `SubTotal × (Tarifa / 100)` | — | Pág. 42 |
| R-IVA-07 | `07` IVA Cálculo Especial | `BaseImponible_editada × (Tarifa / 100)` | — | Pág. 42 |
| R-IVA-08 | `08` Bienes Usados | `SubTotal × FactorCalculoIVA` | — | Págs. 37, 39 y 42 |
| R-NET-01 | — | `ImpuestoNeto = Σ(Montos no asumidos por emisor)` | — | Pág. 46 |
| R-TOT-01 | — | `MontoTotalLinea = SubTotal + ImpuestoNeto` | — | Pág. 46 |

### Reglas bloqueadas por la Guardia Normativa

| Regla | Código | Razón del bloqueo |
| :--- | :--- | :--- |
| AMB-01 | `04` Bebidas Alcohólicas | Contradicción dimensional en `Proporcion` (págs. 39–43) |
| AMB-02 | `02` Selectivo de Consumo | Fórmula no definida en el Anexo 1 |
| AMB-03 | `codigoTarifaIVA = "07"` | Contradicción entre Bitácora ítem 67 y Nota 8.1 llamada 32 |
| AMB-05 | Exoneración fuera de IVA `01`/`07` | Sin respaldo oficial para Bienes Usados, regalías o específicos |
| AMB-06 | Descuento `"02"` o mezcla `"01"`/`"03"` | Falta regla de precedencia en BaseImponible (pág. 37) |
| AMB-07 | Regalía/bonificación parcial | Descuento `"01"`/`"03"` que no cubre el 100% de `MontoTotal` |
| R-ESP-99 | `99` Otros | Sin fórmula normativa definida |

---

## 7. Escenarios Implementados y Pendientes (Incremento 3.2)

### Implementados en el Incremento 3.2

| Regla | Código | Estado |
| :--- | :--- | :--- |
| R-IVA-07: IVA Cálculo Especial | `"07"` | **Implementado** (Incremento 3.2C) |
| R-IVA-08: Bienes Usados | `"08"` | **Implementado** (Incremento 3.2D) |
| R-EXO-01: Exoneración verificada IVA `"01"` estándar e IVA `"07"` | `"01"`, `"07"` | **Implementado** (Incremento 3.2B) |

### Pendientes o bloqueados

| Escenario | Identificador | Razón |
| :--- | :--- | :--- |
| Código `"08"` en `FEE` | AMB-FEE-08 | Cálculo incompleto: `ImpuestoNeto` Condición 4 en `FEE` |
| Código `"08"` en `REP` | AMB-REP-08 | Fórmula de IVA en REP definida como `SubTotal × Tarifa`; sin excepción para factor |
| `ivaCobradoFabrica = "01"` | R-ASU-01 | Propagación de `esAsumidoPorEmisor=true` no implementada en el pipeline |
| R-IVA-02: Resolución de tarifa por `codigoCABYS` (fallback) | Futuro | `INFERIDA` — aprobada, no activa |
| `POST /v1/calculos/lineas` (handler HTTP) | Incremento 4 | Handler Lambda no implementado |
| `POST /v1/calculos/comprobante` (Fase 2) | Fase 2 | Propuesto |

