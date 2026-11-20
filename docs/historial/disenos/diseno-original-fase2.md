# [DOCUMENTO HISTÓRICO] Diseño de Fase 2 — Cálculo Documental

> **Documento histórico.** Este archivo preserva el diseño previo a la implementación de los Incrementos 5A y 5B.
>
> Algunos contratos y estructuras propuestos aquí difieren de la implementación actual:
> - La arquitectura vigente está en [`docs/arquitectura/calculo-documental.md`](../../arquitectura/calculo-documental.md).
> - El contrato vigente de `DocumentSummaryService` está en [`docs/contratos/servicios-calculo.md`](../../contratos/servicios-calculo.md).
>
> No actualizar este documento para que coincida con el código actual. Su valor es la trazabilidad del proceso de diseño.

---

**Versión normativa:** Anexo y Estructuras v4.4 (SHA-256: `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769`)
**Páginas consultadas:** 49–56 (ResumenFactura), 37, 42, 46–47 (LineaDetalle)

---

## 1. Resumen ejecutivo

La Fase 1 de `facturazen-api` calcula los importes de cada línea de detalle de forma independiente. La Fase 2 agrega esos resultados para producir el `ResumenFactura` del comprobante electrónico: totales por categoría (gravado, exento, exonerado, no sujeto), desglose de impuestos por código y tarifa, impuestos asumidos por el emisor, y el total del comprobante.

El plan de implementación vigente (`docs/plan-implementacion.md`, Incrementos 5A–5D) define esta fase como: *"Agregar los resultados de las líneas calculadas en Fase 1, calcular `OtrosCargos` y construir todos los totales de `ResumenFactura`."*

Este documento analiza los requisitos normativos, identifica los datos faltantes, propone el diseño de contratos y arquitectura, y define los criterios de aceptación. **No implementa código productivo.**

---

## 2. Estado actual de la calculadora

La Fase 1 produce, por cada línea, un `LineCalculationResult` con:

| Campo | Tipo | Notas |
| :--- | :--- | :--- |
| `montoTotal` | `DecimalMoney` | R-LIN-01 / R-LIN-02 |
| `descuentos[]` | `DiscountResult[]` | Cada descuento con `montoDescuento` |
| `subTotal` | `DecimalMoney` | R-LIN-03 |
| `baseImponible` | `DecimalMoney \| undefined` | Condición 4 en FEE y REP |
| `impuestos[]` | `TaxResult[]` | `codigo`, `monto`, `montoExoneracion?`, `esAsumidoPorEmisor` |
| `impuestoAsumidoEmisorFabrica` | `DecimalMoney \| undefined` | Condición 4 en FEE, FEC, REP |
| `impuestoNeto` | `DecimalMoney \| undefined` | Condición 4 en FEE |
| `montoTotalLinea` | `DecimalMoney` | R-TOT-01 |

Lo que **no** produce la Fase 1 y es necesario para Fase 2:

- Clasificación de cada línea como **servicio** o **mercancía** (requiere `codigoCABYS`).
- Clasificación de cada línea como **gravada**, **exenta**, **exonerada** o **no sujeta**.
- `OtrosCargos` (fuera del alcance de Fase 1).
- `MedioPago` (campo administrativo, no de cálculo).
- `TotalIVADevuelto` (requiere `MedioPago` y CAByS de servicios de salud).

---

## 3. Matriz normativa de `ResumenFactura`

Fuente: Anexo 1 v4.4, págs. 49–56.

### 3.1. Condiciones por tipo de comprobante

| Campo XML | FE | FEE | FEC | TE | NC | ND | REP | Tipo |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ResumenFactura` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | ComplexType |
| `CodigoTipoMoneda` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | ComplexType |
| `TotalServGravados` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalServExentos` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalServExonerado` | 2 | **4** | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalServNoSujeto` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalMercanciasGravadas` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalMercanciasExentas` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalMercExonerada` | 2 | **4** | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalMercNoSujeta` | 2 | **4** | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalGravado` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalExento` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalExonerado` | 2 | **4** | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalNoSujeto` | 2 | **4** | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalVenta` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | Decimal 18,5 |
| `TotalDescuentos` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalVentaNeta` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | Decimal 18,5 |
| `TotalDesgloseImpuesto` | 2 | 2 | 2 | 2 | 2 | 2 | 2 | ComplexType |
| `TotalImpuesto` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalImpAsumEmisorFabrica` | 2 | **4** | **4** | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalIVADevuelto` | 2 | **4** | **4** | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `TotalOtrosCargos` | 2 | 2 | 2 | 2 | 2 | 2 | **4** | Decimal 18,5 |
| `MedioPago` | 2 | 2 | 2 | 2 | 2 | 2 | 1 | ComplexType |
| `TotalComprobante` | 1 | 1 | 1 | 1 | 1 | 1 | 1 | Decimal 18,5 |

> Condición 4 = Inexistente (no debe emitirse en el XML ni en el JSON de respuesta).
> Condición 2 = Condicional (obligatorio cuando aplica la condición normativa).
> Condición 1 = Obligatorio siempre.


## 4. Fórmulas y dependencias

### 4.1. Evidencia normativa por campo

| Campo | Pág. | Texto literal (Anexo 1 v4.4) | Estado |
| :--- | :--- | :--- | :--- |
| `TotalServGravados` | 50 | *"sumatoria de los campos de Monto Total de cada línea de detalle que contenga IVA, menos las líneas de detalle que contengan el código de 'IVA cobrado a nivel de Fábrica' código 02 de la nota 21. En el caso que exista una exoneración este campo se obtiene de la multiplicación (1-porcentaje de exoneración) por el monto total de la venta de servicios."* | `PENDIENTE` — ver §6 |
| `TotalServExentos` | 51 | *"cuando se seleccionen códigos CAByS que correspondan a un servicio y el servicio este exento de IVA (código 10 de tarifa exenta del IVA de la nota 8.1)"* | `PENDIENTE` — requiere CAByS |
| `TotalServExonerado` | 51 | *"Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total del servicio. Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto)"* | `PENDIENTE` — fórmula con división |
| `TotalServNoSujeto` | 51 | *"cuando se seleccionen códigos CAByS que correspondan a un servicio y el servicio sea No Sujeto de IVA (códigos de tarifa del IVA 01 y 11 de la nota 8.1)"* | `PENDIENTE` — requiere CAByS |
| `TotalMercanciasGravadas` | 51 | *"sumatoria de los campos de Monto Total de cada línea de detalle que contenga IVA, menos las líneas de detalle que contengan el código de 'IVA cobrado a nivel de Fábrica' código 02 de la nota 21"* | `PENDIENTE` — ver §6 |
| `TotalMercanciasExentas` | 52 | *"cuando se seleccionen códigos CAByS que correspondan a una mercancía y la mercancía este exenta de IVA (código 10 de tarifa exenta del IVA de la nota 8.1)"* | `PENDIENTE` — requiere CAByS |
| `TotalMercExonerada` | 52 | *"Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total de la venta de mercancías. Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto)"* | `PENDIENTE` — fórmula con división |
| `TotalMercNoSujeta` | 52 | *"cuando se seleccionen códigos CAByS que correspondan a una mercancía y la mercancía sea No Sujeta de IVA (códigos de tarifa del IVA 01 y 11 de la nota 8.1)"* | `PENDIENTE` — requiere CAByS |
| `TotalGravado` | 52 | *"Se obtiene de la suma de los campos 'total servicios gravados con IVA' mas 'total de mercancías gravadas con IVA'."* | `VERIFICADA` |
| `TotalExento` | 52 | *"Se obtiene de la suma de los campos 'total servicios exentos de IVA' mas 'total de mercancías exentas de IVA'."* | `VERIFICADA` |
| `TotalExonerado` | 52 | *"Se obtiene de la suma de los campos 'total servicios exonerados de IVA' mas 'total de mercancías exoneradas del IVA'."* | `VERIFICADA` |
| `TotalNoSujeto` | 52 | *"Se obtiene de la suma de los campos 'Total servicios No Sujetos de IVA' mas 'Total mercancías No Sujetas de IVA'."* | `VERIFICADA` |
| `TotalVenta` | 52–53 | *"Se obtiene de la sumatoria de los campos 'total gravado', 'total exento', 'Total Exonerado' y 'Total No Sujeto'. En caso del 'Recibo Electrónico de Pago' se obtiene de la suma de los montos totales de las líneas de detalle."* | `VERIFICADA` |
| `TotalDescuentos` | 53 | *"Se obtiene de la suma de todos los campos de 'monto de descuentos concedidos'."* | `VERIFICADA` |
| `TotalVentaNeta` | 53 | *"Se obtiene de la resta de los campos 'total venta' menos 'total descuento'."* | `VERIFICADA` |
| `TotalDesgloseImpuesto.TotalMontoImpuesto` | 53–54 | *"Se obtiene de la sumatoria del monto por código de impuesto cobrado en el comprobante electrónico [...] En los casos en que el impuesto sea asumido por el emisor o cobrado a nivel de fábrica, se indicará la tarifa y el monto igual a 0"* | `VERIFICADA` |
| `TotalImpuesto` | 54 | *"El mismo se obtiene de la suma de todos los campos denominados 'Monto del impuesto' de las líneas que no poseen exoneración más todos los campos 'Impuesto Neto' de las líneas que si poseen exoneración o se hayan calculado 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'."* | `VERIFICADA` |
| `TotalImpAsumEmisorFabrica` | 54 | *"el mismo se obtiene de la suma de todos los campos denominados 'Impuestos Asumidos por el Emisor o cobrado a Nivel de Fábrica'"* | `VERIFICADA` |
| `TotalIVADevuelto` | 54–55 | Fórmula: `(monto pagado tarjeta / venta neta) * Monto del impuesto` — requiere `MedioPago` y CAByS de servicios de salud | `PENDIENTE` |
| `TotalOtrosCargos` | 55 | *"Se obtiene de la suma de todos los campos 'Monto del cargo'"* | `PENDIENTE` — OtrosCargos fuera de Fase 1 |
| `TotalComprobante` | 56 | *"se obtiene de la suma de los campos 'total venta neta', 'monto total del impuesto' y 'total otros cargos' menos 'total IVA devuelto' en caso de contar con dichos campos. En caso de Recibo Electrónico de Pago se obtiene de la suma de los campos 'Total de la venta'."* | `VERIFICADA` (sin OtrosCargos ni IVADevuelto) |

### 4.2. Fórmulas verificadas

```
R-RES-01: TotalGravado    = TotalServGravados + TotalMercanciasGravadas
R-RES-02: TotalExento     = TotalServExentos + TotalMercanciasExentas
R-RES-03: TotalExonerado  = TotalServExonerado + TotalMercExonerada
R-RES-04: TotalNoSujeto   = TotalServNoSujeto + TotalMercNoSujeta
R-RES-05: TotalVenta      = TotalGravado + TotalExento + TotalExonerado + TotalNoSujeto
          (REP)            = Σ MontoTotalLinea
R-RES-06: TotalDescuentos = Σ MontoDescuento (todas las líneas)
R-RES-07: TotalVentaNeta  = TotalVenta − TotalDescuentos
R-RES-08: TotalImpuesto   = Σ ImpuestoNeto (todas las líneas donde ImpuestoNeto existe)
R-RES-09: TotalImpAsumEmisorFabrica = Σ ImpuestoAsumidoEmisorFabrica
R-RES-10: TotalComprobante = TotalVentaNeta + TotalImpuesto
          (con OtrosCargos) + TotalOtrosCargos − TotalIVADevuelto
          (REP)             = TotalVenta

TotalDesgloseImpuesto[codigo]:
  TotalMontoImpuesto = Σ ImpuestoNeto de líneas con ese código
                       (0 cuando esAsumidoPorEmisor = true)
```

### 4.3. Dependencias entre campos

```
LineCalculationResult[] (Fase 1)
  ├─ montoTotal, descuentos[], subTotal
  │    └─► TotalDescuentos, TotalVenta (REP), TotalVentaNeta
  ├─ impuestoNeto (por línea)
  │    └─► TotalImpuesto, TotalDesgloseImpuesto
  ├─ impuestoAsumidoEmisorFabrica (por línea)
  │    └─► TotalImpAsumEmisorFabrica
  └─ [clasificación servicio/mercancía + gravado/exento/exonerado/no sujeto]
       └─► TotalServGravados ... TotalMercNoSujeta
           └─► TotalGravado, TotalExento, TotalExonerado, TotalNoSujeto
               └─► TotalVenta (FE/FEE/FEC/TE/NC/ND)
                   └─► TotalVentaNeta
                       └─► TotalComprobante
```


## 5. Particularidades por tipo de comprobante

| Comprobante | Particularidades en ResumenFactura |
| :--- | :--- |
| **FE** | Todos los campos aplican. `TotalImpAsumEmisorFabrica` condicional. `TotalIVADevuelto` condicional (servicios de salud con tarjeta). |
| **FEE** | `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`, `TotalNoSujeto`, `TotalMercNoSujeta`, `TotalImpAsumEmisorFabrica`, `TotalIVADevuelto` son Condición 4. `ImpuestoNeto` es Condición 4 por línea → `TotalImpuesto` se calcula sumando `Monto` de cada impuesto directamente (no `ImpuestoNeto`). |
| **FEC** | `TotalImpAsumEmisorFabrica` e `TotalIVADevuelto` son Condición 4. |
| **TE** | Igual que FE en estructura. |
| **NC / ND** | Pueden tener valores negativos en los totales cuando ajustan comprobantes previos. El Anexo 1 no prohíbe explícitamente valores negativos en `ResumenFactura` para NC/ND. Requiere confirmación. |
| **REP** | `TotalVenta = Σ MontoTotalLinea`. `TotalComprobante = TotalVenta`. La mayoría de campos de categoría son Condición 4. Solo `TotalVenta`, `TotalVentaNeta`, `TotalDesgloseImpuesto`, `MedioPago` y `TotalComprobante` aplican. |

### 5.1. FEE — cálculo de `TotalImpuesto`

En `FEE`, `ImpuestoNeto` es Condición 4 por línea. La fórmula R-RES-08 (`Σ ImpuestoNeto`) no aplica directamente. El texto de la pág. 54 dice: *"la suma de todos los campos denominados 'Monto del impuesto' de las líneas que no poseen exoneración más todos los campos 'Impuesto Neto' de las líneas que si poseen exoneración"*. En FEE no hay exoneración (Condición 4), por lo que `TotalImpuesto` en FEE = `Σ Monto` de cada impuesto de cada línea. Esto es consistente con la naturaleza de FEE (exportación, IVA 0% o exento).

### 5.2. NC/ND — valores negativos

El Anexo 1 no define explícitamente si los totales de NC/ND pueden ser negativos. En la práctica, una NC que anula una FE tendría `MontoTotal` negativo en sus líneas. Este escenario requiere confirmación normativa antes de implementar. Clasificado como `PENDIENTE`.

---

## 6. Datos faltantes y decisiones pendientes

### 6.1. Clasificación servicio vs. mercancía (bloqueante)

**Problema:** Los campos `TotalServGravados`, `TotalMercanciasGravadas` y sus variantes requieren clasificar cada línea como servicio o mercancía. El Anexo 1 (págs. 50–52) define esta clasificación por el primer dígito del `CodigoCABYS`:

- Dígitos `5, 6, 7, 8, 9` → **servicio**
- Dígitos `0, 1, 2, 3, 4` → **mercancía**

**Estado actual:** `codigoCABYS` está en el contrato de entrada de Fase 1 como `FUNCTIONAL_DEPENDENCY_POTENTIAL` pero no es operando de ninguna fórmula activa. La Fase 1 no lo propaga al `LineCalculationResult`.

**Decisión requerida:** Para calcular los totales por categoría, la Fase 2 necesita el `codigoCABYS` de cada línea. Hay dos opciones:

| Opción | Descripción | Ventaja | Riesgo |
| :--- | :--- | :--- | :--- |
| A | Propagar `codigoCABYS` en `LineCalculationResult` | Fase 2 recibe todo lo necesario | Modifica el tipo de resultado de Fase 1 |
| B | Recibir `codigoCABYS` como dato adicional en la entrada de Fase 2 | No modifica Fase 1 | Requiere que el cliente envíe datos redundantes |

**Recomendación:** Opción A — propagar `codigoCABYS` en `LineCalculationResult`. Es el dato de origen de la clasificación y ya está en el contrato de entrada. La modificación es aditiva y no rompe compatibilidad.

**Autorización requerida** antes de implementar.

### 6.2. Clasificación gravado/exento/exonerado/no sujeto (bloqueante)

**Problema:** La clasificación de una línea como gravada, exenta, exonerada o no sujeta depende del `CodigoTarifaIVA` y de la presencia de exoneración:

| Clasificación | Condición |
| :--- | :--- |
| Gravada | Tiene IVA con tarifa > 0% y sin exoneración total |
| Exenta | `CodigoTarifaIVA = "10"` (tarifa exenta) |
| No sujeta | `CodigoTarifaIVA ∈ {"01", "11"}` (tarifa 0%) |
| Exonerada | Tiene IVA con tarifa > 0% y con exoneración parcial o total |

Esta clasificación puede derivarse de los datos ya presentes en `TaxResult` (`codigoTarifaIVA`, `montoExoneracion`). No requiere datos adicionales del cliente.

**Estado:** `VERIFICADA` — derivable de `LineCalculationResult` existente.

### 6.3. Fórmulas de `TotalServGravados` y `TotalMercanciasGravadas` con exoneración

El texto de la pág. 50 dice: *"En el caso que exista una exoneración este campo se obtiene de la multiplicación (1-porcentaje de exoneración) por el monto total de la venta de servicios. Porcentaje de exoneración: (Suma de los montos exonerados / Suma de los montos de impuesto)"*.

Esta fórmula implica una división (`Suma de montos exonerados / Suma de montos de impuesto`) que puede producir un cociente no exacto. El Anexo 1 no especifica la escala ni el redondeo de este cociente intermedio. Clasificado como `PENDIENTE` hasta confirmar la política de redondeo para este cálculo intermedio.

### 6.4. `TotalIVADevuelto` (fuera de alcance inicial)

Requiere `MedioPago` (tipo de pago: tarjeta) y CAByS de servicios de salud. Es un campo de Condición 2 (condicional) que aplica solo en escenarios específicos. Se propone excluirlo del alcance inicial de Fase 2 y tratarlo como un incremento posterior.

### 6.5. `TotalOtrosCargos` (fuera de alcance inicial)

`OtrosCargos` es un nodo a nivel de comprobante (no de línea) que el plan de implementación incluye en el Incremento 5D junto con `ResumenFactura`. Se propone implementarlo en el mismo incremento pero como una etapa separada del cálculo de totales de líneas.

### 6.6. NC/ND con valores negativos

Sin confirmación normativa explícita sobre el manejo de valores negativos en `ResumenFactura` para NC/ND. Clasificado como `PENDIENTE`.

### 6.7. `MedioPago` en REP

`MedioPago` es Condición 1 (Obligatorio) en REP. Es un campo administrativo (tipo de pago: efectivo, tarjeta, etc.) que no afecta el cálculo de `TotalComprobante` en REP (que es simplemente `TotalVenta`). Sin embargo, el Anexo 1 exige su presencia. Decisión: `MedioPago` es `XML_ONLY` para la calculadora — no es operando de ninguna fórmula. El servicio de emisión es responsable de incluirlo en el XML.

---

## 7. Diseño de contratos propuestos

### 7.1. Alternativas de integración con Fase 1

**Alternativa A — Recibir resultados ya calculados de Fase 1:**

```
DocumentSummaryService.calcularResumen({
  tipoDocumento: 'FE',
  lineas: LineCalculationResult[],   // resultados de Fase 1
  otrosCargos?: OtrosCargo[],        // opcional, Fase 2
})
```

Ventajas:
- No duplica la lógica de cálculo de líneas.
- El cliente puede calcular líneas y resumen en llamadas separadas.
- Permite validar los resultados de Fase 1 antes de agregar.

Riesgos:
- El cliente podría pasar resultados de Fase 1 calculados con un `tipoDocumento` diferente al del resumen.
- Requiere que `LineCalculationResult` sea serializable/deserializable si se usa en HTTP.

**Alternativa B — Recibir líneas sin calcular y procesarlas internamente:**

```
DocumentSummaryService.calcularComprobante({
  tipoDocumento: 'FE',
  lineas: LineDetailInput[],         // misma entrada que Fase 1
  otrosCargos?: OtrosCargo[],
})
```

Ventajas:
- Una sola llamada para todo el comprobante.
- Garantiza consistencia entre resultados de línea y totales.

Riesgos:
- Duplica la invocación del pipeline de Fase 1 internamente.
- El cliente no puede inspeccionar los resultados por línea sin una llamada adicional.

**Recomendación:** Alternativa A. La Fase 1 ya está implementada y probada. El servicio de Fase 2 recibe `LineCalculationResult[]` y los agrega. Esto respeta la separación de responsabilidades y evita duplicar el pipeline. La consistencia se garantiza validando que todos los resultados tengan el mismo `tipoDocumento`.

### 7.2. Contrato de entrada propuesto

```typescript
interface DocumentSummaryInput {
  readonly tipoDocumento: DocumentType;
  /** Resultados calculados por LineCalculationService (Fase 1). */
  readonly lineasCalculadas: readonly LineCalculationResult[];
  /**
   * CodigoCAByS por línea, indexado por numeroLinea.
   * Requerido para clasificar líneas como servicio o mercancía.
   * Pendiente de decisión sobre propagación en LineCalculationResult (§6.1).
   */
  readonly codigosCABYS?: ReadonlyMap<number, string>;
  /**
   * OtrosCargos del comprobante (Incremento 5D).
   * Condición 4 en REP.
   */
  readonly otrosCargos?: readonly OtrosCargo[];
}
```

### 7.3. Contrato de salida propuesto

```typescript
interface DocumentSummaryResult {
  readonly tipoDocumento: DocumentType;
  // Totales por categoría (undefined cuando Condición 4)
  readonly totalServGravados?: DecimalMoney;
  readonly totalServExentos?: DecimalMoney;
  readonly totalServExonerado?: DecimalMoney;
  readonly totalServNoSujeto?: DecimalMoney;
  readonly totalMercanciasGravadas?: DecimalMoney;
  readonly totalMercanciasExentas?: DecimalMoney;
  readonly totalMercExonerada?: DecimalMoney;
  readonly totalMercNoSujeta?: DecimalMoney;
  readonly totalGravado?: DecimalMoney;
  readonly totalExento?: DecimalMoney;
  readonly totalExonerado?: DecimalMoney;
  readonly totalNoSujeto?: DecimalMoney;
  // Totales obligatorios
  readonly totalVenta: DecimalMoney;
  readonly totalDescuentos?: DecimalMoney;  // Condición 4 en REP
  readonly totalVentaNeta: DecimalMoney;
  // Desglose de impuestos
  readonly totalDesgloseImpuesto: readonly ImpuestoDesglose[];
  readonly totalImpuesto?: DecimalMoney;    // Condición 4 en REP
  readonly totalImpAsumEmisorFabrica?: DecimalMoney;
  // Total final
  readonly totalComprobante: DecimalMoney;
  // Trazabilidad
  readonly reglasAplicadas: readonly string[];
}

interface ImpuestoDesglose {
  readonly codigo: TaxCode;
  readonly codigoTarifaIVA: IvaTariffCode | null;
  readonly totalMontoImpuesto: DecimalMoney;
}
```

---

## 8. Arquitectura propuesta

### 8.1. Ubicación en el proyecto

```
src/
├── domain/
│   └── pipeline/
│       ├── stages/                    # Etapas existentes (Fase 1)
│       └── document-summary/          # NUEVO — Fase 2
│           ├── document-summary.types.ts
│           ├── document-summary-calculator.ts   # Orquestador
│           └── stages/
│               ├── summary-stage1-categorias.ts  # TotalServ*, TotalMerc*
│               ├── summary-stage2-totales.ts     # TotalGravado..TotalVentaNeta
│               ├── summary-stage3-impuestos.ts   # TotalDesgloseImpuesto, TotalImpuesto
│               └── summary-stage4-comprobante.ts # TotalComprobante
└── application/
    └── services/
        └── document-summary.service.ts  # NUEVO — punto de entrada público
```

### 8.2. DAG del cálculo documental

```
Etapa 1 — Categorías
  Entrada: LineCalculationResult[], codigosCABYS
  Salida:  TotalServGravados, TotalServExentos, TotalServExonerado, TotalServNoSujeto
           TotalMercanciasGravadas, TotalMercanciasExentas, TotalMercExonerada, TotalMercNoSujeta

Etapa 2 — Totales de venta
  Entrada: resultados Etapa 1, descuentos de líneas
  Salida:  TotalGravado, TotalExento, TotalExonerado, TotalNoSujeto
           TotalVenta, TotalDescuentos, TotalVentaNeta

Etapa 3 — Impuestos
  Entrada: LineCalculationResult[] (impuestoNeto, impuestoAsumidoEmisorFabrica, impuestos[])
  Salida:  TotalDesgloseImpuesto[], TotalImpuesto, TotalImpAsumEmisorFabrica

Etapa 4 — Total del comprobante
  Entrada: TotalVentaNeta, TotalImpuesto, TotalOtrosCargos (opcional)
  Salida:  TotalComprobante
```

### 8.3. Guardia Normativa para Fase 2

La Guardia Normativa existente (`NormativeGuard`) opera sobre líneas individuales. Para Fase 2 se necesita una validación adicional a nivel de comprobante:

- Verificar que todos los `LineCalculationResult` tengan el mismo `tipoDocumento`.
- Verificar que no haya líneas con errores (resultado parcial).
- Bloquear escenarios `PENDIENTE` identificados en §6 (NC/ND negativos, fórmulas con división no definida).

### 8.4. Política de redondeo para totales

Los totales del `ResumenFactura` son sumas de campos ya redondeados a 5 decimales en Fase 1. La suma de valores con 5 decimales produce un resultado con exactamente 5 decimales (sin redondeo adicional necesario), siempre que se use `FiscalDecimal` para la acumulación.

**Regla:** Acumular con `FiscalDecimal` (40 dígitos) y materializar cada total con `ROUND_HALF_UP` a 5 decimales al cierre de cada etapa. Esto es consistente con `ROUNDING_CHECKPOINT_POLICIES` existente.

Nuevos checkpoints propuestos:

```typescript
'SUMMARY_STAGE1_TOTAL_CATEGORIA'   // TotalServGravados, TotalMerc*, etc.
'SUMMARY_STAGE2_TOTAL_VENTA'       // TotalGravado, TotalVenta, TotalVentaNeta
'SUMMARY_STAGE3_TOTAL_IMPUESTO'    // TotalMontoImpuesto, TotalImpuesto
'SUMMARY_STAGE4_TOTAL_COMPROBANTE' // TotalComprobante
```

---

## 9. Estrategia de precisión y redondeo

### 9.1. Suma de importes redondeados

Cada `LineCalculationResult` entrega campos ya redondeados a 5 decimales. La suma de `n` valores con 5 decimales exactos produce un resultado con exactamente 5 decimales, sin error de redondeo acumulado, siempre que se use aritmética decimal exacta.

**Política:** Usar `FiscalDecimal` para todas las acumulaciones. Materializar cada total con `RoundingPolicy.roundAtCheckpoint()` al cierre de cada etapa del DAG documental.

### 9.2. Fórmulas con división (TotalServExonerado, TotalMercExonerada)

La fórmula del Anexo 1 para campos exonerados incluye una división:

```
Porcentaje de exoneración = Σ MontoExonerado / Σ MontoImpuesto
TotalServExonerado = (1 - PorcentajeExoneración) × MontoTotalVentaServicios
```

Esta división puede producir un cociente no exacto. El Anexo 1 no especifica la escala del cociente intermedio. **Clasificado como `PENDIENTE`** hasta confirmar con Hacienda o mediante un comprobante real aceptado.

### 9.3. Prevención de diferencias entre total documental y suma de líneas

`TotalVentaNeta = TotalVenta − TotalDescuentos`. Si `TotalVenta` se calcula como suma de categorías y `TotalDescuentos` como suma de descuentos de líneas, la diferencia debe coincidir con `Σ SubTotal` de todas las líneas. Esta invariante debe verificarse en las pruebas.

---

## 10. Plan de pruebas

### 10.1. Casos con valores esperados independientes

**Caso 1 — FE, una línea, servicio gravado, sin descuento, sin exoneración**

```
Entrada:
  tipoDocumento: 'FE'
  línea 1: cantidad=1, precioUnitario=100000, IVA 01 tarifa 13%
  codigoCABYS: '9999999999999' (servicio, dígito inicial 9)

Esperado:
  TotalServGravados    = 100000.00000
  TotalMercanciasGravadas = 0 (ausente)
  TotalGravado         = 100000.00000
  TotalVenta           = 100000.00000
  TotalDescuentos      = ausente (0 descuentos)
  TotalVentaNeta       = 100000.00000
  TotalDesgloseImpuesto[01/08].TotalMontoImpuesto = 13000.00000
  TotalImpuesto        = 13000.00000
  TotalComprobante     = 113000.00000
```

**Caso 2 — FE, dos líneas, servicio + mercancía, con descuento**

```
Entrada:
  línea 1: servicio, precioUnitario=50000, descuento=5000, IVA 01 13%
  línea 2: mercancía, precioUnitario=80000, sin descuento, IVA 01 13%

Esperado:
  TotalServGravados       = 45000.00000  (50000 − 5000)
  TotalMercanciasGravadas = 80000.00000
  TotalGravado            = 125000.00000
  TotalVenta              = 125000.00000
  TotalDescuentos         = 5000.00000
  TotalVentaNeta          = 120000.00000
  TotalImpuesto           = 15600.00000  (45000×0.13 + 80000×0.13)
  TotalComprobante        = 135600.00000
```

**Caso 3 — FE, línea con exoneración**

```
Entrada:
  línea 1: servicio, precioUnitario=100000, IVA 01 13%, exoneración 5%

Esperado (Fase 1 ya calculó):
  ImpuestoNeto = 100000 × (13-5)/100 = 8000.00000

Esperado (Fase 2):
  TotalImpuesto    = 8000.00000
  TotalComprobante = 108000.00000
```

**Caso 4 — REP, una línea**

```
Entrada:
  tipoDocumento: 'REP'
  línea 1: montoTotal=56500 (monto a pagar SIN impuestos, pág. 35), IVA 01 13%

Fase 1 calcula:
  montoTotal  = 56500.00000  (recibido directamente, R-LIN-02)
  subTotal    = 56500.00000  (editable en REP, pág. 36; base para IVA)
  IVA monto   = 56500 × 0.13 = 7345.00000  (R-IVA-06: SubTotal × Tarifa)
  impuestoNeto = 7345.00000
  montoTotalLinea = 56500 + 7345 = 63845.00000  (SubTotal + ImpuestoNeto, pág. 47)

Fase 2 espera:
  TotalVenta       = 63845.00000  (= Σ MontoTotalLinea en REP, pág. 52–53)
  TotalVentaNeta   = 63845.00000  (REP: TotalVentaNeta = TotalVenta, sin descuentos)
  TotalDescuentos  = ausente (Condición 4 en REP)
  TotalImpuesto    = ausente (Condición 4 en REP)
  TotalComprobante = 63845.00000  (REP: TotalComprobante = TotalVenta, pág. 56)
```

> **Semántica de campos en REP (verificada en Anexo 1 v4.4):**
> - `montoTotal` de entrada (pág. 35): *"monto a pagar sobre el bien o servicio originalmente facturado **sin incluir impuestos**"*. Es la base de cálculo, no el total final.
> - `subTotal` (pág. 36): editable en REP, corresponde al monto del pago para calcular el IVA. En la práctica = `montoTotal` porque no hay descuentos en REP.
> - `montoTotalLinea` (pág. 47): `SubTotal + ImpuestoNeto` — incluye el IVA calculado.
> - `TotalVenta` en REP (pág. 52–53): Σ `MontoTotalLinea` — incluye IVA. Esto es correcto: el REP registra el pago total efectuado, incluyendo el IVA.
> - `TotalComprobante` en REP (pág. 56): = `TotalVenta`.

**Caso 5 — FEE, una línea, IVA 0%**

```
Entrada:
  tipoDocumento: 'FEE'
  línea 1: cantidad=1, precioUnitario=200000, IVA 01 codigoTarifaIVA=01 (0%)

Esperado:
  TotalServGravados    = 200000.00000 (o TotalMercanciasGravadas según CAByS)
  TotalGravado         = 200000.00000
  TotalVenta           = 200000.00000
  TotalVentaNeta       = 200000.00000
  TotalImpuesto        = 0.00000
  TotalComprobante     = 200000.00000
  TotalExonerado       = ausente (Condición 4 en FEE)
```

**Caso 6 — Redondeo acumulado (múltiples líneas con fracciones)**

```
Entrada: 3 líneas con precioUnitario=333.33333, IVA 01 13%
  Cada línea: montoTotal=333.33333, ImpuestoNeto=43.33333

Esperado:
  TotalVenta     = 999.99999
  TotalImpuesto  = 129.99999
  TotalComprobante = 1129.99998  (no 1130.00000 — suma exacta de líneas)
```

### 10.2. Casos adicionales requeridos

- Documento con impuestos múltiples por línea (08 + 01).
- Documento con impuestos asumidos por el emisor (regalía).
- Documento con impuestos específicos (código 03, 12).
- Documento sin impuestos (solo SubTotal).
- Documento con todas las líneas exentas.
- Entrada vacía (`lineasCalculadas: []`) → error estructurado.
- `tipoDocumento` inconsistente entre líneas → error.
- Regresión: los 483 tests de Fase 1 deben seguir pasando sin cambios.

---

## 11. Riesgos y bloqueos normativos

| Riesgo | Clasificación | Acción requerida |
| :--- | :--- | :--- |
| Clasificación servicio/mercancía requiere `codigoCABYS` no propagado en `LineCalculationResult` | Bloqueante | Decisión de arquitectura: propagar `codigoCABYS` en Fase 1 (§6.1) |
| Fórmula de `TotalServExonerado`/`TotalMercExonerada` con división de escala no definida | `PENDIENTE` | Confirmar con Hacienda o comprobante real |
| NC/ND con valores negativos en `ResumenFactura` | `PENDIENTE` | Confirmar con Hacienda |
| `TotalIVADevuelto` requiere `MedioPago` y CAByS de servicios de salud | Fuera de alcance inicial | Incremento posterior |
| `TotalOtrosCargos` requiere nodo `OtrosCargos` no implementado | Fuera de alcance inicial | Mismo incremento, etapa separada |
| `ivaCobradoFabrica='01'` bloqueado en Fase 1 | Heredado | No afecta Fase 2 directamente; `TotalImpAsumEmisorFabrica` será 0 para esos casos |
| AMB-FEE-08, AMB-REP-08, AMB-FEE-01 | Heredados | Los bloqueos de Fase 1 se propagan; Fase 2 no los habilita |

---

## 12. Propuesta de incrementos de implementación

### Incremento 5A — Totales documentales sin categorías (sin CAByS) ✅ Completado (corregido)

**Alcance implementado:**

- `TotalVenta` = Σ MontoTotal para FE/FEE/FEC/TE/NC/ND (INFERIDA aprobada; venta bruta antes de descuentos e impuestos). `TotalVenta` = Σ MontoTotalLinea para REP (excepción explícita del Anexo, pág. 52–53).
- `TotalDescuentos` = Σ MontoDescuento (Condición 4 en REP).
- `TotalVentaNeta` = Σ SubTotal (equivalente a TotalVenta − TotalDescuentos; calculado directamente para evitar redondeo intermedio).
- `TotalDesgloseImpuesto` agrupado por (Codigo, CodigoTarifaIVA).
- `TotalImpuesto` = Σ ImpuestoNeto (Condición 4 en REP).
- `TotalImpAsumEmisorFabrica` = Σ ImpuestoAsumidoEmisorFabrica (Condición 4 en FEE, FEC, REP).
- `TotalComprobante` = TotalVentaNeta + TotalImpuesto (REP: = TotalVenta).

**Corrección aplicada en esta revisión:** La implementación inicial usaba `TotalVenta = Σ MontoTotalLinea` para todos los tipos, lo que incluía impuestos en el total de venta (`MontoTotalLinea = SubTotal + ImpuestoNeto`). La fórmula correcta para FE/FEE/FEC/TE/NC/ND es `Σ MontoTotal` (venta bruta antes de descuentos e impuestos).

**Punto de entrada:** `DocumentSummaryService.calcularResumen(tipoDocumento, lineasCalculadas)`.

**Cobertura:** 67 pruebas (16 suites), 100% pass. 97.29% Stmts, 94.21% Branch, 100% Funcs, 98.22% Lines.

### Incremento 5B — Clasificación CAByS y totales por categoría ✅ Completado

**Alcance implementado:**

- Clasificación CAByS: primer dígito 5–9 → SERVICIO; 0–4 → MERCANCIA (VERIFICADA, págs. 50–52).
- Contrato `LineaConCABYS`: asociación explícita `{ numeroLinea, codigoCABYS }` (no arreglos paralelos).
- `TotalServGravados`, `TotalMercanciasGravadas`, `TotalServExentos`, `TotalMercanciasExentas`,
  `TotalServNoSujeto`, `TotalMercNoSujeta`, `TotalGravado`, `TotalExento`, `TotalNoSujeto`.
- Fórmula oficial `TotalVenta` (5B): `TotalGravado + TotalExento + TotalNoSujeto` (sin TotalExonerado hasta 5C).
- Validación Zod: formato CAByS, unicidad de `numeroLinea`, correspondencia completa entre líneas.
- `lineasConCABYS` es opcional: sin él, el comportamiento de 5A se preserva exactamente.

**Pospuestos (AMB-5C-01):** `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`.
Fórmula: `(1 - ΣMontoExonerado/ΣMontoImpuesto) × MontoTotalVenta`. Escala del cociente intermedio no definida.

**Punto de entrada:** `DocumentSummaryService.calcularResumen(tipoDocumento, lineasCalculadas, lineasConCABYS)`.

**Cobertura:** 88 pruebas nuevas (19 suites), 683 total (incluyendo auditoría de invariantes), 100% pass. 97.20% Stmts, 93.71% Branch, 100% Funcs, 98.34% Lines.

### Incremento 5C — Campos exonerados (requiere confirmación normativa)

**Alcance:**
- `TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`
- Fórmula con división de porcentaje de exoneración

**Ambigüedad registrada (AMB-5C-01):** La fórmula del Anexo 1 (págs. 50–52) es:
`(1 - ΣMontoExonerado/ΣMontoImpuesto) × MontoTotalVentaCategoria`.
Esta división puede producir un cociente no exacto. El Anexo 1 no especifica la escala ni el redondeo del cociente intermedio.

**Decisión previa requerida:** Confirmación de la escala y redondeo del cociente intermedio.

### Incremento 5D — OtrosCargos y TotalIVADevuelto

**Alcance:**
- `TotalOtrosCargos` = `Σ MontoCargo`
- `TotalIVADevuelto` (servicios de salud con tarjeta)
- Actualización de `TotalComprobante`

**Decisión previa requerida:** Diseño del nodo `OtrosCargos` y confirmación del alcance de `TotalIVADevuelto`.

---

## 13. Documentos consultados

| Documento | Propósito |
| :--- | :--- |
| `AGENTS.md` | Rol, principios y política normativa |
| `docs/plan-implementacion.md` | Alcance de los Incrementos 5A–5D |
| `docs/estado-proyecto.md` | Estado actual de Fase 1 |
| `docs/arquitectura/contrato-api.md` | Contrato de Fase 1 |
| `docs/normativa/matriz-reglas.md` | Reglas tributarias verificadas |
| `docs/normativa/matriz-campos.md` | Campos de LineaDetalle |
| `docs/normativa/matriz-comprobantes.md` | Condiciones por comprobante |
| `docs/normativa/ambiguedades.md` | Escenarios bloqueados |
| `src/domain/pipeline/line-calculation.types.ts` | Tipos de Fase 1 |
| `src/application/services/line-calculation.service.ts` | Servicio de Fase 1 |
| `src/domain/value-objects/rounding-policy.ts` | Política de redondeo |
| Anexo 1 v4.4, págs. 49–56 | ResumenFactura |
| Anexo 1 v4.4, págs. 37, 42, 46–47 | LineaDetalle (referencia cruzada) |

---

## 14. Decisiones que requieren autorización antes de implementar

1. **Confirmar política de redondeo del cociente intermedio** en fórmulas de `TotalServExonerado`/`TotalMercExonerada` (Incremento 5C — AMB-5C-01).
2. **Confirmar manejo de valores negativos** en `ResumenFactura` para NC/ND.
3. **Confirmar alcance de `TotalIVADevuelto`** — si aplica solo a servicios de salud con tarjeta o tiene otros escenarios.
4. **Confirmar si `MedioPago` es XML_ONLY** para la calculadora o si algún campo de `MedioPago` es operando de una fórmula de cálculo.
