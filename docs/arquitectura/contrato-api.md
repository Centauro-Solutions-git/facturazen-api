# Contrato HTTP de la API (`facturazen-api`)

Este documento especifica el contrato de comunicación HTTP (`JSON`) para los cálculos tributarios y monetarios de **Factura Zen 3.0**, manteniendo una separación estricta entre las **decisiones de diseño de nuestra API (`CONTRATO_API`)** y las **exigencias del esquema XML oficial v4.4 del Ministerio de Hacienda (`XML_HACIENDA`)**.

---

## 1. Separación entre Decisiones de Diseño de la API y Exigencias del XML Oficial

| Aspecto | Exigencia del XML Oficial v4.4 (`XML_HACIENDA`) | Decisión de Diseño de la API (`CONTRATO_API`) |
| :--- | :--- | :--- |
| **Tipo de comprobante** | Se identifica por el nodo raíz XML (`FacturaElectronica`, `TiqueteElectronico`, `ReciboElectronicoPago`, etc.) y por `TipoDocumento` en la clave numérica (Nota 1). | Parámetro explícito y obligatorio `tipoDocumento` en la raíz del request JSON con valores enum: `"FE"`, `"FEE"`, `"FEC"`, `"TE"`, `"NC"`, `"ND"`, `"REP"`. |
| **Representación numérica decimal** | Tipo ` DecimalDineroType` / `DecimalType` con hasta 5 decimales en el texto del nodo XML (`1000.00000`). | Strings decimales exactos en el response JSON (`"1000.00000"`) para preservar los 5 decimales exactos sin pérdida de precisión IEEE 754 al consumir desde OutSystems. En el request se aceptan `string` o `number` validados por expresión regular. |
| **Campos con Condición `4` (Inexistente) o Condicionales `2`/`3` que no aplican** | **Ausencia total del nodo XML.** Incluir una etiqueta vacía (`<Descuento/>` o `xsi:nil="true"`) o con valor cero cuando el campo es Condición `4` provoca rechazo del esquema XSD de Hacienda. | **Omisión completa de la propiedad en el objeto JSON de salida (`undefined`).** Nunca se serializa `null` en el response para campos inexistentes, evitando que el cliente (OutSystems) confunda `null` con un nodo XML vacío o con `"0.00000"`. |
| **Campos obligatorios/condicionales cuyo valor calculado es cero** | El nodo XML debe existir con valor numérico cero (`0` o `0.00000`), por ejemplo `<ImpuestoAsumidoEmisorFabrica>0.00000</ImpuestoAsumidoEmisorFabrica>` en `FE` o `<Monto>0.00000</Monto>` en `CodigoTarifaIVA = "10"` (Exento). | La propiedad se incluye en el JSON de salida con el string `"0.00000"`. |
| **Estructura de `REP` (Recibo Electrónico de Pago)** | En v4.4, el `REP` no posee `DetalleServicio` completo (solo `NumeroLinea`, `Detalle` e `Impuesto > Monto` son Condición `3`; el resto es Condición `4`), exige `CondicionVenta` en `{"09", "11"}` y requiere `InformacionReferencia` con `Codigo = "17"`. | El endpoint valida estrictamente `condicionVenta` en `{"09", "11"}` (rechazando `"08"` y `"10"`), valida `informacionReferencia` y omite todos los campos de Condición `4` (`cantidad`, `precioUnitario`, `montoTotal`, `subTotal`, `baseImponible`, `impuestoNeto`, etc.). |
| **Documentos sin `DetalleServicio` (`OtrosCargos` exclusivos)** | Permitidos en `FE`, `TE`, `NC` y `ND` únicamente cuando se facturan solos los códigos `"04"`, `"08"`, `"09"` o `"10"` de la Nota 16 en `OtrosCargos` (Anexo 1, págs. 26 y 47). | El endpoint de Fase 1 (`/v1/calculos/lineas`) exige al menos una línea o rechaza un arreglo `lineas: []` con el error específico `422 OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1`, ya que `OtrosCargos` pertenece a la Fase 2. |
| **Escenarios tributarios con ambigüedad normativa (`CONFLICTIVA` / `PENDIENTE`)** | El Anexo 1 v4.4 presenta omisiones o contradicciones internas en ciertos impuestos/descuentos (`AMB-01` a `AMB-06`). | La API **bloquea** la ejecución productiva de cualquier escenario clasificado como `CONFLICTIVA` o `PENDIENTE`, respondiendo `422 NORMATIVE_RULE_PENDING_VALIDATION` en lugar de aplicar fórmulas supuestas. |

---

## 2. Endpoints por Fase

| Fase | Método y Ruta | Propósito | Estado en Fase 1 |
| :--- | :--- | :--- | :--- |
| **Fase 1** | `POST /v1/calculos/lineas` | Calcula importes monetarios, descuentos escalonados, bases imponibles, impuestos específicos, IVA, exoneraciones y totales por línea de detalle (`LineaDetalle`), respetando las restricciones de `tipoDocumento`. | **Alcance principal de Fase 1** |
| **Fase 2** | `POST /v1/calculos/comprobante` | Ejecuta Fase 1 + cálculo de `OtrosCargos` + `ResumenFactura` (totales grabados, exentos, exonerados, desglose de impuestos del comprobante y `TotalComprobante`). | Planificado para Fase 2 |

---

## 3. Especificación de Request — `POST /v1/calculos/lineas`

### 3.1. Cuerpo de la Petición (JSON Schema Conceptual)

Colorimetría de trazabilidad respecto al Excel de referencia:
- 🟢 **Verde:** Entrada estándar del usuario/sistema.
- 🟠 **Naranja:** Entrada condicional para casos especiales.
- 🔵 **Azul (Anexo 1 v4.4):** Entrada condicional exigida por Hacienda que fue omitida en el Excel funcional.

```json
{
  "tipoDocumento": "FE",
  "condicionVenta": "01",
  "informacionReferencia": [
    {
      "tipoDocIR": "01",
      "numero": "50601012500310112345600100001010000000001199999999",
      "fechaEmisionIR": "2025-09-01T10:00:00-06:00",
      "codigo": "01",
      "razon": "Referencia opcional o requerida según tipoDocumento"
    }
  ],
  "lineas": [
    {
      "numeroLinea": 1,
      "codigoCABYS": "4321150300000",
      "cantidad": "2.000",
      "unidadMedida": "Unid",
      "detalle": "Computadora portátil",
      "precioUnitario": "500000.00000",
      "ivaCobradoFabrica": null,
      "baseImponibleEspecial": null,
      "descuentos": [
        {
          "montoDescuento": "50000.00000",
          "codigoDescuento": "07",
          "codigoDescuentoOTRO": null,
          "naturalezaDescuento": "Descuento promocional de temporada"
        }
      ],
      "impuestos": [
        {
          "codigo": "01",
          "codigoImpuestoOTRO": null,
          "codigoTarifaIVA": "08",
          "tarifa": null,
          "factorCalculoIVA": null,
          "datosImpuestoEspecifico": null,
          "exoneracion": {
            "tipoDocumentoEX1": "04",
            "tipoDocumentoOTRO": null,
            "numeroDocumento": "AL-00123456-25",
            "articulo": 11,
            "inciso": 2,
            "nombreInstitucion": "01",
            "nombreInstitucionOTRO": null,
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
| Campo JSON | Origen | Tipo | Obligatoriedad | Regla de Validación (Zod + Anexo 1 v4.4) |
| :--- | :--- | :--- | :--- | :--- |
| `tipoDocumento` | Requisito Aprobado | `string` (enum) | **Obligatorio** | Valores permitidos: `"FE"`, `"FEE"`, `"FEC"`, `"TE"`, `"NC"`, `"ND"`, `"REP"`. |
| `lineas` | 🟢 Verde | `array` | **Obligatorio** | De `1` a `1000` elementos. Si se envía vacío (`[]`), retorna `422 OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1` o `400 VALIDATION_ERROR`. |

> **`condicionVenta` e `informacionReferencia` — XML_ONLY (eliminados del contrato de la calculadora):** Estos campos no son operandos de ninguna fórmula ni selectores de tratamiento tributario. Son responsabilidad de la API interna de facturación. `DocumentCalculationRequestSchema` usa `.strict()` y los rechazará si se envían. Los catálogos `condicion-venta.ts` y `reference-info.ts` permanecen exportados desde `src/index.ts` para uso de la API interna.

#### Nivel `lineas[]` (`LineaDetalle`)
| Campo JSON | Origen | Condición en `FE/TE/NC/ND/FEC/FEE` | Condición en `REP` | Reglas de Validación |
| :--- | :--- | :--- | :--- | :--- |
| `numeroLinea` | 🟢 Verde | Obligatorio (`1`) | Condicional (`3`) | Entero entre `1` y `1000`, único por línea. |
| `codigoCABYS` | 🟢 Verde | Obligatorio (`1`) | **Inexistente (`4`)** | Exactamente 13 dígitos numéricos (`^\d{13}$`). En `REP` debe omitirse. ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** `R-IVA-02` (`INFERIDA`, aprobada) lo define como fallback para resolver `codigoTarifaIVA`/`tarifa` cuando el cliente los omite, consultando `CabysRepositoryPort`. No activo en Fase 1, pero el campo permanece en el contrato para cuando se implemente `R-IVA-02`. |
| `cantidad` | 🟢 Verde | Obligatorio (`1`) | **Inexistente (`4`)** | Decimal `> 0` (hasta 13 enteros y 3 decimales). En `REP` debe omitirse. |
| `unidadMedida` | 🟢 Verde | Obligatorio (`1`) | **Inexistente (`4`)** | Código del catálogo oficial de unidades. En `REP` debe omitirse. ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** Podría ser necesario en el futuro para validar coherencia semántica entre la unidad de medida de la línea y las unidades de los impuestos específicos (ej. litros en combustibles, mL en bebidas). No activo en ninguna fórmula actual. |
| `detalle` | 🟢 Verde | Obligatorio (`1`) | Condicional (`3`) | String de 3 a 200 caracteres. |
| `precioUnitario` | 🟢 Verde | Obligatorio (`1`) | **Inexistente (`4`)** | Decimal `>= 0` (hasta 13 enteros y 5 decimales). En `REP` debe omitirse. |
| `ivaCobradoFabrica` | 🟠 Naranja | Condicional (`2`) | **Inexistente (`4`)** | Valores `"01"` o `"02"` (Nota 21). Obligatorio si la línea tiene un impuesto con `codigo === "07"` o `codigoTarifaIVA === "09"`. |
| `baseImponibleEspecial` | 🟠 Naranja | Condicional (`2`) | **Inexistente (`4`)** | Decimal `> 0` suministrado por el cliente cuando `codigo === "07"` o `ivaCobradoFabrica === "01"`. Prohibido en `FEE` (Condición `4` en `FEE`). |
| `descuentos` | 🟢 Verde | Opcional (`3`, máx 5) | **Inexistente (`4`)** | Arreglo de hasta 5 descuentos: `montoDescuento` (`> 0`), `codigoDescuento` (Nota 20: `"01"`..`"09"`, `"99"`), `codigoDescuentoOTRO` (obligatorio si `"99"`, 5–100 chars), `naturalezaDescuento` (obligatorio si `"99"`, ⚠️ **FUNCTIONAL_DEPENDENCY_POTENTIAL:** actualmente solo es operando de validación estructural; podría convertirse en selector de tratamiento tributario si se implementa lógica diferenciada por naturaleza de descuento).<br>- **Guardia `AMB-06`:** Si `codigoDescuento === "02"` o si se mezclan descuentos `"01"`/`"03"` con otros descuentos en la misma línea, se rechaza con `422 NORMATIVE_RULE_PENDING_VALIDATION`. |
| `impuestos` | 🟢 Verde | Obligatorio/Condicional (`1`/`2`) | Condicional (`3`) | En `REP`, si se incluye `impuestos`, cada elemento solo admite `monto` directo (`montoManualREP`) cuando `condicionVenta` de la factura original fue `"08"` o `"10"`; todos los demás subcampos de `Impuesto` son Condición `4` en `REP`. |

#### Nivel `lineas[].impuestos[]` (`Impuesto`)
| Campo JSON | Origen | Condición | Reglas de Validación |
| :--- | :--- | :--- | :--- |
| `codigo` | 🟢 Verde | Obligatorio (`1` en `FE..FEE`, `4` en `REP`) | Catálogo Nota 8: `"01"`, `"02"`, `"03"`, `"04"`, `"05"`, `"06"`, `"07"`, `"08"`, `"12"`, `"99"`.<br>- Si `tipoDocumento === "FEE"` y `codigo === "08"`, se rechaza (Nota 8, llamada 25).<br>- **Guardia `AMB-01`, `AMB-02` y `99`:** Si `codigo` está en `{"02", "04", "99"}`, se rechaza con `422 NORMATIVE_RULE_PENDING_VALIDATION` hasta que exista definición normativa verificada. |
| `codigoImpuestoOTRO` | 🔵 Anexo 1 | Condicional (`2`, `4` en `REP`) | String (5–100 chars), obligatorio si `codigo === "99"`. |
| `codigoTarifaIVA` | 🟢 Verde | Condicional (`2`, `4` en `REP`) | Catálogo Nota 8.1 (`"01"` a `"11"`). Obligatorio si `codigo` es `"01"` o `"07"`.<br>- Si `codigoTarifaIVA` está en `{"05", "06"}`: permitido **únicamente** cuando `tipoDocumento` es `"NC"` o `"ND"` (Bitácora ítem 66 y Nota 8.1 llamadas 30 y 31).<br>- **Guardia `AMB-03`:** Si `codigoTarifaIVA === "07"`, se rechaza con `422 NORMATIVE_RULE_PENDING_VALIDATION` por contradicción interna del Anexo 1 (Bitácora ítem 67 vs Nota 8.1 llamada 32). |
| `tarifa` | 🟢 Verde / Calculado | Condicional (`2`, `4` en `REP`) |- Para `codigo` `"01"` o `"07"`: la API resuelve automáticamente la tarifa oficial a partir de `codigoTarifaIVA`; si el cliente la envía, debe coincidir exactamente con la Nota 8.1.<br>- Para `codigo === "12"` (Cemento): obligatorio en el request (`5.00`). |
| `factorCalculoIVA` | 🟠 Naranja | Condicional (`2`, `4` en `FEE` y `REP`) | Decimal con 4 decimales (`0 < factor <= 1`). Obligatorio si `codigo === "08"` (Bienes Usados). Prohibido en `FEE` y `REP`. |
| `datosImpuestoEspecifico` | 🟠 Naranja / 🔵 Anexo 1 | Condicional (`2`, `4` en `REP`) | Obligatorio para códigos `"03"`, `"04"`, `"05"` y `"06"`:<br>- `cantidadUnidadMedida`: Decimal `> 0` (volume/unidades de empaque).<br>- `impuestoUnidad`: Decimal `> 0` (monto fijo por unidad de impuesto para `"03"`, `"05"`, `"06"`).<br>- `porcentaje`: Entero (exclusivo `"04"`).<br>- `proporcion`: Decimal (exclusivo `"04"`).<br>- `volumenUnidadConsumo`: Decimal (exclusivo `"05"`). |
| `exoneracion` | 🟠 Naranja / 🔵 Anexo 1 | Opcional (`3`, `4` en `FEE` y `REP`) | Prohibido en `FEE` y `REP` (Condición `4` en todas sus etiquetas).<br>- **Guardia `AMB-05`:** Solo se permite `exoneracion` en impuestos con `codigo === "01"` (sin descuentos `"01"` o `"03"`) o `codigo === "07"`. Si se envía `exoneracion` en `codigo === "08"`, en impuestos específicos (`02..06, 12`) o en líneas con descuentos `"01"`/`"03"`, se rechaza con `422 NORMATIVE_RULE_PENDING_VALIDATION`.<br>- Valida `tarifaExonerada <= tarifa` del impuesto y que cuando `codigoTarifaIVA === "09"` sea `<= 0.50`. |

---

## 4. Especificación de Response — `200 OK`

### 4.1. Regla de Serialización de Campos Condicionales e Inexistentes

1. **Omisión de campos Inexistentes (`Condición 4`) y Opcionales no presentes (`Condición 2/3`):**
   - Si un campo tiene **Condición `4` (Inexistente)** para el `tipoDocumento` evaluado, o es un nodo condicional (`2` o `3`) que no aplica a la línea, **la propiedad se omite por completo del JSON de respuesta**.
   - **Nunca se devuelve `null`** para representar la ausencia de un nodo XML.
2. **Representación de valores cero cuando el nodo XML sí aplica:**
   - Cuando el nodo XML es **Obligatorio (`1`)** o **Condicional (`2`) aplicable** para el comprobante y su resultado matemático es cero (por ejemplo, `impuestoAsumidoEmisorFabrica` en una `FE` normal sin cobro en fábrica ni regalías, o `monto` en una línea exenta con `codigoTarifaIVA = "10"`), la propiedad **sí se incluye en el JSON** con el valor `"0.00000"`.

### 4.2. Ejemplo 1: Respuesta para `FE` (Factura Electrónica Estándar con Exoneración)

En `FE`, `baseImponible` aparece porque el nodo XML es Condición `2` (exigido si se usa `codigo="07"`, `ivaCobradoFabrica="01"`, o si el generador XML lo incluye cuando difiere de `subTotal`), e `impuestoAsumidoEmisorFabrica` se serializa como `"0.00000"` porque en `FE` es Condición `1` (Obligatorio).

```json
{
  "tipoDocumento": "FE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "codigoCABYS": "4321150300000",
      "cantidad": "2.000",
      "unidadMedida": "Unid",
      "detalle": "Computadora portátil",
      "precioUnitario": "500000.00000",
      "montoTotal": "1000000.00000",
      "descuentos": [
        {
          "orden": 1,
          "codigoDescuento": "07",
          "montoDescuento": "50000.00000",
          "baseAntesDescuento": "1000000.00000",
          "saldoDespuesDescuento": "950000.00000"
        }
      ],
      "subTotal": "950000.00000",
      "baseImponible": "950000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "08",
          "tarifa": "13.00",
          "monto": "123500.00000",
          "exoneracion": {
            "tipoDocumentoEX1": "04",
            "numeroDocumento": "AL-00123456-25",
            "articulo": 11,
            "inciso": 2,
            "nombreInstitucion": "01",
            "fechaEmisionEX": "2025-09-01T00:00:00-06:00",
            "tarifaExonerada": "5.00",
            "montoExoneracion": "47500.00000",
            "tarifaNetaAplicada": "8.00"
          }
        }
      ],
      "impuestoAsumidoEmisorFabrica": "0.00000",
      "impuestoNeto": "76000.00000",
      "montoTotalLinea": "1026000.00000"
    }
  ]
}
```

### 4.3. Ejemplo 2: Respuesta para `FEE` (Factura Electrónica de Exportación)

En `FEE`, `baseImponible`, `factorCalculoIVA`, `exoneracion` e `impuestoAsumidoEmisorFabrica` son **Condición `4` (Inexistente)** según el Anexo 1 (págs. 37, 39, 44–46). Por lo tanto, **se omiten completamente del JSON de respuesta**:

```json
{
  "tipoDocumento": "FEE",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "codigoCABYS": "0111100000000",
      "cantidad": "10.000",
      "unidadMedida": "Kg",
      "detalle": "Café en grano exportación",
      "precioUnitario": "5000.00000",
      "montoTotal": "50000.00000",
      "subTotal": "50000.00000",
      "impuestos": [
        {
          "codigo": "01",
          "codigoTarifaIVA": "10",
          "tarifa": "0.00",
          "monto": "0.00000"
        }
      ],
      "impuestoNeto": "0.00000",
      "montoTotalLinea": "50000.00000"
    }
  ]
}
```

### 4.4. Ejemplo 3: Respuesta para `REP` (Recibo Electrónico de Pago)

En `REP`, casi todos los campos de `LineaDetalle` e `Impuesto` son **Condición `4` (Inexistente)** (solo existen `numeroLinea`, `detalle` e `impuestos[].monto`, todos Condición `3`). El JSON de salida **omite por completo** todos los campos de Condición `4`:

```json
{
  "tipoDocumento": "REP",
  "condicionVenta": "09",
  "versionNormativa": "4.4",
  "lineas": [
    {
      "numeroLinea": 1,
      "detalle": "Abono parcial a factura de venta a crédito IVA hasta 90 días",
      "impuestos": [
        {
          "monto": "65000.00000"
        }
      ]
    }
  ]
}
```

---

## 5. Contrato de Errores y Escenarios No Soportados

Todas las respuestas de error devuelven un objeto JSON determinista que permite a OutSystems identificar la línea, el campo, el código de error y la referencia normativa exacta:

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

| HTTP Status | Código de Error | Causa y Fundamento Normativo |
| :--- | :--- | :--- |
| `400 Bad Request` | `INVALID_PAYLOAD_FORMAT` | JSON malformado, tipos de datos inválidos, strings numéricos que exceden `13` enteros o la escala decimal permitida, o falta de campos requeridos. |
| `422 Unprocessable Entity` | `FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE` | Se envió un campo cuya condición en el Anexo 1 v4.4 es `4` (Inexistente) para el `tipoDocumento` indicado (ej. `exoneracion`, `baseImponibleEspecial` o `factorCalculoIVA` en `FEE`; o `precioUnitario`/`cantidad`/`codigoCABYS` en `REP`). |
| `422 Unprocessable Entity` | `INVALID_REP_CONDICION_VENTA` | Se envió un `REP` con `condicionVenta` distinta de `"09"` o `"11"` (por ejemplo, `"08"` o `"10"`, los cuales pertenecen exclusivamente a la `FE` original según pág. 24 y Nota 5, pág. 70). |
| `422 Unprocessable Entity` | `MISSING_REQUIRED_REFERENCE_INFO` | Se envió `NC`, `ND` o `REP` sin `informacionReferencia`, o un `REP` sin `codigo = "17"` o con `tipoDocIR` fuera de `{"01", "04", "07", "08", "10", "20"}` (págs. 57–58 y Nota 9). |
| `422 Unprocessable Entity` | `OTROS_CARGOS_ONLY_DOCUMENT_NOT_SUPPORTED_IN_PHASE_1` | Se envió `lineas: []` para un comprobante `FE`, `TE`, `NC` o `ND`. En el Anexo 1 (págs. 26 y 47), omitir `DetalleServicio` solo es válido cuando se facturan exclusivamente `OtrosCargos` con códigos `"04"`, `"08"`, `"09"` o `"10"` (Nota 16), lo cual corresponde al endpoint de Fase 2. |
| `422 Unprocessable Entity` | `DISCOUNT_EXCEEDS_SUBTOTAL` | La suma de descuentos (o un descuento individual en cascada) es mayor al `MontoTotal` o al saldo remanente de la línea (Anexo 1, pág. 35). |
| `422 Unprocessable Entity` | `MISSING_SPECIAL_TAX_PARAMETERS` | Se solicitó calcular IVA Especial (`"07"`), Bienes Usados (`"08"`), o Impuestos Específicos (`"03"`, `"05"`, `"06"`, `"12"`) sin proporcionar los parámetros condicionales obligatorios. |
| `422 Unprocessable Entity` | `TRANSITORY_TARIFF_INVALID_FOR_DOCUMENT` | Se utilizó `codigoTarifaIVA` `"05"` o `"06"` en un documento que no es `"NC"` ni `"ND"` (Bitácora ítem 66, pág. 6 y Nota 8.1 llamadas 30 y 31, pág. 72). |
| `422 Unprocessable Entity` | `EXONERATION_EXCEEDS_TAX_TARIFF` | `tarifaExonerada` es mayor que la tarifa del impuesto o supera `0.50` cuando `codigoTarifaIVA === "09"` (Anexo 1, pág. 45). |
| `422 Unprocessable Entity` | `NORMATIVE_RULE_PENDING_VALIDATION` | La petición activa una regla clasificada como **`CONFLICTIVA`** o **`PENDIENTE`** en [`ambiguedades.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/ambiguedades.md) y [`matriz-reglas.md`](file:///home/eduardo/git/centauro/facturazen-api/docs/normativa/matriz-reglas.md):<br>- `AMB-01`: Impuesto código `"04"` (Bebidas alcohólicas).<br>- `AMB-02`: Impuesto código `"02"` (Selectivo de consumo).<br>- `AMB-03`: `codigoTarifaIVA === "07"` (Transitorio 8% inhabilitado en Bitácora vs Nota 8.1).<br>- `AMB-05`: Exoneración aplicada sobre código `"08"` (Bienes usados), impuestos específicos (`02..06, 12`) o líneas con descuentos `"01"`/`"03"` (regalías/bonificaciones).<br>- `AMB-06`: Descuento código `"02"` o mezcla de descuentos `"01"`/`"03"` con otros códigos en la misma línea.<br>- Impuesto código `"99"` (Otros). |
