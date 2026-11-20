# Registro de Ambigüedades, Contradicciones Normativas y Escenarios Pendientes (`v4.4`)

Este documento registra todas las contradicciones internas del **Anexo 1 v4.4 del Ministerio de Hacienda (`22/04/2026`)**, las discrepancias frente a las referencias secundarias de OutSystems y los escenarios que carecen de especificación oficial completa.

## 1. Política Estricta de Gobernanza Normativa

Cada regla o decisión tributaria del proyecto se clasifica en uno de cuatro estados:

- **`VERIFICADA`**: Regla sustentada de forma explícita e inequívoca en el Anexo 1 v4.4 del Ministerio de Hacienda. **Habilitada para implementación en producción.**
- **`INFERIDA`**: Regla o transformación derivada del diseño del contrato interno de la API o de fuentes secundarias (Excel/reunión), no enunciada literalmente como fórmula en el Anexo 1 v4.4. **No puede tratarse como exigencia normativa oficial; requiere aprobación explícita de negocio/arquitectura.**
- **`CONFLICTIVA`**: Escenario donde existen disposiciones contradictorias dentro del mismo PDF oficial de Hacienda o entre la fórmula literal de un campo y su nota al pie. **Bloqueada para ejecución en producción (`422 NORMATIVE_RULE_PENDING_VALIDATION`) hasta resolución oficial.**
- **`PENDIENTE`**: Escenario donde el Anexo 1 v4.4 remite a leyes externas, catálogos no incluidos o carece de definición suficiente para programar una fórmula determinista. **Bloqueada para ejecución en producción (`422 NORMATIVE_RULE_PENDING_VALIDATION`) hasta contar con la fuente normativa complementaria.**

> **Regla de integridad innegociable:** Ninguna regla en estado `CONFLICTIVA` o `PENDIENTE` (ni una regla `INFERIDA` no aprobada) se implementará en producción como comportamiento tributario oficialmente confirmado.

---

## 2. Análisis Detallado de Ambigüedades y Contradicciones (`AMB-01` a `AMB-06`)

### `AMB-01` — Representación Matemática de `Proporcion` en Bebidas Alcohólicas (`Codigo = "04"`)
- **Estado:** `CONFLICTIVA` / `PENDIENTE` (Bloqueado para producción).
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 39, `> > > > CantidadUnidadMedida` (`Decimal 7,2`, Nota al pie 10):** *"Este campo corresponderá a lo siguiente según el tipo de impuesto: [...] códigos 04 y 05: Cantidad de mililitros del envase a vender."*
  - **Anexo 1, pág. 40, `> > > > Porcentaje` (`Decimal 4,2`, Nota al pie 11):** *"Debe de expresarse el porcentaje como número entero (Ejemplo: la tarifa del 13% se debe de reflejar como 13, la tarifa del 1% como 1, o bien la tarifa del 0.5% como 0.5)."* Nota al pie 11: *"porcentaje de alcohol por volumen de la bebida."*
  - **Anexo 1, pág. 40, `> > > > Proporcion` (`Decimal 10,5`, Nota al pie 12):**
    - Texto en tabla: *"Este campo se obtiene de multiplicar la 'Cantidad de la unidad de medida a utilizar' por el 'Porcentaje'"*.
    - Nota al pie 12: *"Este es un campo de cálculo, que en el tipo de impuesto código 04: Es la cantidad de mililitros de alcohol absoluto que se calcula multiplicando los campos del porcentaje de alcohol por volumen por la cantidad de mililitros por cada tipo de bebida."*
  - **Anexo 1, pág. 43, `> > > Monto` (`Decimal 18,5`):** *"Se obtiene de la multiplicación del campo 'Cantidad' por el campo 'Proporción' por 'Impuesto por Unidad'"*.
- **Análisis de la contradicción:**
  1. Si `CantidadUnidadMedida = 1000.00` ($\text{mL}$) y `Porcentaje = 40.00` ($40\%$ vol.), la multiplicación directa del texto de la tabla produce $1000 \times 40 = 40000.00000$ (y para un envase de $3000\text{ mL}$ al $40\%$ produciría $120000$, desbordando los 5 enteros permitidos por el tipo `Decimal(10,5)` cuyo máximo es `99999.99999`).
  2. En cambio, la definición de la Nota al pie 12 (*"cantidad de mililitros de alcohol absoluto"*, conforme a la Ley N.° 7972 donde la tarifa se fija por mililitro de alcohol absoluto) exige dividir el porcentaje entre $100$: $1000 \times (40 / 100) = 400.00000\text{ mL}$.
- **Información normativa adicional requerida:**
  - Verificar contra la regla de validación del Ministerio de Hacienda (ATV) o un comprobante XML real aceptado con `Codigo = "04"` en v4.4 si el validador oficial evalúa `Proporcion == CantidadUnidadMedida * (Porcentaje / 100)` o `CantidadUnidadMedida * Porcentaje`.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - No se asume ninguna de las dos fórmulas. Si se solicita cálculo para `codigo == "04"`, el servicio rechaza la solicitud con `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-01"`).

---

### `AMB-02` — Fórmula y Base del Impuesto Selectivo de Consumo (`Codigo = "02"`)
- **Estado:** `PENDIENTE` (en lo normativo) / `INFERIDA` únicamente de fuente secundaria (Excel OutSystems). Bloqueado para producción hasta confirmación.
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 37, `> > BaseImponible`:** Suma el impuesto selectivo de consumo (`02`) al `Subtotal` para conformar la base imponible del IVA.
  - **Anexo 1, pág. 38–39, `> > > Tarifa` (`Decimal 4,2`):** *"Para Cálculo del Impuesto Selectivo de Consumo código 02 de la nota 8, la tarifa será editable, según la normativa correspondiente. [...] Si se utiliza código de impuesto 02 o 99 debe de incluirse el porcentaje como un número entero."*
  - **Anexo 1, pág. 43, `> > > Monto` (`Decimal 18,5`):** *"Cálculo Impuesto Selectivo de Consumo: Se debe calcular conforme a la norma que regule este impuesto indicándose el monto correspondiente."*
- **Análisis del vacío normativo:**
  - A diferencia del Impuesto Específico al Cemento (`Codigo = "12"`, pág. 44), donde Hacienda sí define explícitamente la fórmula algebraica (`Tarifa * Subtotal`), para el código `"02"` Hacienda **no define en el Anexo 1 que la base sea `SubTotal`**, sino que remite a la norma legal que regula el tributo (Ley N.° 4961, Título II y sus reformas, donde la base imponible en ventas internas de fabricantes/importadores o valor aduanero puede tener reglas de determinación específicas).
  - La fórmula `SubTotal * (Tarifa / 100)` aparece únicamente en el Excel de OutSystems (`Sheet1.pdf`) y en las capturas previas de conversación con Gemini, que son fuentes secundarias sin autoridad normativa.
- **Información normativa adicional requerida:**
  - Confirmación contable/tributaria de Factura Zen sobre si en las operaciones soportadas con `Codigo = "02"` la base del Selectivo de Consumo es `SubTotal` (`SubTotal * Tarifa / 100`) o si el monto debe recibirse/calcularse sobre una base distinta conforme a la Ley N.° 4961.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - No se implementa `SubTotal * (Tarifa / 100)` como regla verificada. Toda línea con `codigo == "02"` retorna `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-02"`) hasta aprobación expresa.

---

### `AMB-03` — Vigencia y Aplicabilidad de Códigos IVA Transitorios en `NC`/`ND` y Distinción `Codigo` vs `CodigoTarifaIVA`
- **Estado:**
  - Distinción entre `Codigo` (`Nota 8`) y `CodigoTarifaIVA` (`Nota 8.1`): **`VERIFICADA`**.
  - Uso exclusivo de `CodigoTarifaIVA` `"05"` (Transitorio 0%) y `"06"` (Transitorio 4%) en `NC` y `ND`: **`VERIFICADA`**.
  - Prohibición de `CodigoTarifaIVA` `"05"`, `"06"` y `"07"` en `FE, FEE, FEC, TE, REP`: **`VERIFICADA`**.
  - Estado del código `CodigoTarifaIVA = "07"` (Tarifa transitoria 8%) en `NC` y `ND` bajo v4.4: **`CONFLICTIVA` / `PENDIENTE`**.
- **Referencias normativas exactas:**
  1. **Diferenciación de campos:**
     - `Impuesto > Codigo` (`String(2)`, **Nota 8**, págs. 37 y 71): Define el tipo de impuesto. Allí `"01"` es *Impuesto al Valor Agregado* y `"07"` es *IVA (cálculo especial)* (cuando se edita la `BaseImponible`, Nota 8 nota al pie 28).
     - `Impuesto > CodigoTarifaIVA` (`String(2)`, **Nota 8.1**, págs. 38 y 72): Define el código de la tarifa del IVA (obligatorio cuando `Impuesto > Codigo` es `"01"` o `"07"`).
  2. **Reglas de los códigos transitorios en `CodigoTarifaIVA` (Nota 8.1):**
     - **Anexo 1, pág. 3 (Vigencia v4.4):** *"Rige a partir del 01 de setiembre del 2025, a partir de dicha fecha se deroga la Versión 4.3, esta y versiones anteriores, únicamente se podrán utilizar para generar notas de crédito y débito que ajusten comprobantes emitidos durante su vigencia."*
     - **Bitácora 4.4.0, ítem 66 (pág. 6):** *"Se incluye para la nota 8.1 notas explicativas para el uso exclusivo del código 05 de 'Transitorio 0%' y del código 06 de 'Transitorio 4%' en notas de crédito y débito"*.
     - **Bitácora 4.4.0, ítem 67 (pág. 6):** *"Se modifica en la nota 8.1 el nombre del código 07 de 'Transitorio 8%' por tarifa transitoria 8%. (Código Inhabilitado)"*.
     - **Nota 8.1, pág. 72, notas al pie 30, 31 y 32:**
       - Nota 30: *"El código 05, Transitorio 0% se utilizará únicamente para efectos de las Notas de Crédito y Notas de Débito que lo requieran."*
       - Nota 31: *"El código 06, Transitorio 4% se utilizará únicamente para efectos de las Notas de Crédito y Notas de Débito que lo requieran."*
       - Nota 32: *"El código 07, Transitorio 8% se utilizará únicamente para efectos de las Notas de Crédito y Notas de Débito que lo requieran."*
- **Análisis de la contradicción sobre `CodigoTarifaIVA = "07"` en `NC`/`ND`:**
  - Mientras los códigos `"05"` y `"06"` están habilitados de manera consistente en la Bitácora (ítem 66) y en la Nota 8.1 (notas 30 y 31) para `NC` y `ND`, el código `"07"` de la Nota 8.1 figura simultáneamente como `(Código Inhabilitado)` en la Bitácora 4.4.0 (ítem 67, pág. 6) y como permitido para `NC` y `ND` en la nota al pie 32 de la Nota 8.1 (pág. 72).
- **Información normativa adicional requerida:**
  - Verificar en el archivo XSD oficial `notaCreditoElectronica.xsd` / `notaDebitoElectronica.xsd` v4.4 si el valor `"07"` sigue presente en la enumeración de `CodigoTarifaIVA` o si fue eliminado del esquema v4.4.
- **Comportamiento del sistema:**
  - En `FE, FEE, FEC, TE, REP`, los códigos `CodigoTarifaIVA` `"05"`, `"06"` y `"07"` se rechazan (`VERIFICADA`).
  - En `NC` y `ND`, los códigos `"05"` (`0%`) y `"06"` (`4%`) se aceptan (`VERIFICADA`), mientras que `"07"` (`8%`) queda marcado como `CONFLICTIVA` y bloqueado hasta verificar el XSD v4.4.

---

### `AMB-04` — Distinción entre `CondicionVenta` del `REP`, `CondicionVenta` de la Factura Original y Campos de Referencia
- **Estado:**
  - Códigos permitidos en el campo `CondicionVenta` propio del `REP` (`"09"` y `"11"`): **`VERIFICADA`**.
  - Códigos de `CondicionVenta` de la factura original (`"08"` y `"10"`): **`VERIFICADA`**.
  - Campos de `InformacionReferencia` en el `REP`: **`VERIFICADA`**.
  - Redacción cruzada en págs. 26 y 37 del Anexo 1: **`CONFLICTIVA` (aclarada normativamente con pág. 24 y Nota 5 pág. 70)**.
- **Referencias normativas exactas:**
  1. **Campo `CondicionVenta` propio del `REP` (Anexo 1, pág. 24 y Nota 5, pág. 70):**
     - Pág. 24 (`CondicionVenta`): *"Los códigos, 09 y 11, de la nota 5, sobre pagos de servicios prestado al Estado y Ventas a Crédito en IVA a 90 días, se utilizarán únicamente en Recibos Electrónicos de Pago. Estos serán los únicos códigos permitidos en dicho Comprobante Electrónico."*
     - Nota 5, pág. 70, Nota al pie 20 (`09` — *Pago de servicios prestado al Estado*): *"El código 09, Pago de servicios prestado al Estado se utilizará únicamente para efectos de los Recibos Electrónicos de Pago que cancelen una Factura Electrónica original con código 08."*
     - Nota 5, pág. 70, Nota al pie 22 (`11` — *Pago de venta a crédito en IVA hasta 90 días (Artículo 27, LIVA)*): *"El código 11, Pago de venta a crédito en IVA hasta 90 días (Artículo 27, LIVA) se utilizará únicamente para efectos del Recibo Electrónico que cancelen una Factura Electrónica original con código 10."*
  2. **Campo `CondicionVenta` de la Factura Electrónica (`FE`) original que dio origen al crédito (Nota 5, pág. 70):**
     - `"08"`: *Servicios prestados al Estado* (Nota al pie 19).
     - `"10"`: *Venta a crédito en IVA hasta 90 días (Artículo 27, LIVA)* (Nota al pie 21).
  3. **Campos de `InformacionReferencia` exigidos en un `REP` (Anexo 1, págs. 57–58 y Notas 9 y 10, págs. 73–74):**
     - `InformacionReferencia` tiene condición `1` (Obligatorio) en `REP`.
     - `TipoDocIR` (`1`, pág. 57): Solo admite códigos `01` (FE), `04` (TE), `07` (Procedimiento), `08` (Contingencia), `10` (Comprobante rechazado por MH) y `20` (REP) de la Nota 10.
     - `Numero` (`1`, pág. 58): Clave numérica de 50 dígitos del comprobante original.
     - `FechaEmisionIR` (`1`, pág. 58): Fecha de emisión del comprobante original.
     - `Codigo` (`2`, pág. 58 y Nota 9 pág. 73, Nota al pie 35): Código `"17"` (*Pago a comprobante electrónico*, de uso exclusivo del `REP`).
  4. **Contradicción de redacción en págs. 26 y 37:**
     - En la pág. 26 (`LineaDetalle`) y pág. 37 (`Impuesto`), el texto dice que en `REP` representa el pago y que `Impuesto` se vuelve obligatorio *"cuando la condición de la venta sea códigos '08' y '10' de la nota 5"*.
     - **Regla estricta resultante:** En el campo `condicionVenta` propio de un `REP` **solo son válidos `"09"` y `"11"`** (se rechaza `"08"`, `"10"` o cualquier otro código conforme a la regla taxativa de la pág. 24). La mención a `"08"` y `"10"` en las págs. 26 y 37 se refiere a la condición de venta de la factura original que el `REP` está cancelando.

---

### `AMB-05` — Cálculo y Base de `MontoExoneracion` según el Tipo de Impuesto y Escenario
- **Referencias normativas exactas:**
  - **Control Histórico de Cambios (Modificada al 21/05/2020, pág. 10, ítem 2):** *"Se modifica la fórmula de cálculo del campo denominado 'Monto de Impuesto exonerado' a partir del 01 de julio del 2020. La misma se modifica de la siguiente manera se obtiene de la multiplicación del campo 'porcentaje de la exoneración' por el campo 'Subtotal'."*
  - **Bitácora 4.4.0, ítem 92 (pág. 7):** *"Se ajusta en la descripción del campo 'Monto del Impuesto Exonerado' el cálculo al establecido en la bitácora del 21 de mayo del 2020."*
  - **Anexo 1, pág. 46, `> > > > MontoExoneracion` (`Decimal 18,5`):** *"Dicho monto se obtiene de la multiplicación del campo 'Tarifa exonerada' por el campo 'Subtotal' o base imponible en caso de contar con esta. De aplicarse una exoneración a un surtido que posea distintas tarifas, este campo será editable, no obstante, el mismo no podrá ser superior al campo 'monto del impuesto'."*
  - **Anexo 1, pág. 46, `> > ImpuestoAsumidoEmisorFabrica`:** *"en caso de aplicarse una exoneración se calculará como la resta entre el Monto del Impuesto menos el Monto Exonerado."*
- **Desglose por escenario y clasificación estricta:**
  1. **Escenario 1 — IVA General (`Codigo = "01"`, sin descuentos `"01"`/`"03"` de regalía/bonificación):**
     - **Estado:** **`VERIFICADA`**.
     - **Fundamento:** En `FE, FEC, TE, NC, ND`, la línea gravada cuenta siempre con `BaseImponible` (`Condición 1`, pág. 37). Cuando no hay impuestos específicos (`02, 04, 05, 12`), `BaseImponible == SubTotal`. Cuando sí hay impuestos específicos (`02, 04, 05, 12`), la línea cuenta con `BaseImponible` distinta de `SubTotal`, cumpliendo literalmente *"por el campo 'Subtotal' o base imponible en caso de contar con esta"*:
       $$\text{MontoExoneracion} = \text{round}_5\left(\text{BaseImponible} \times \frac{\text{TarifaExonerada}}{100}\right), \quad \text{con } \text{MontoExoneracion} \le \text{Monto}$$
  2. **Escenario 2 — IVA Cálculo Especial (`Codigo = "07"`) o IVA con `IVACobradoFabrica = "01"`:**
     - **Estado:** **`VERIFICADA`**.
     - **Fundamento:** En ambos casos el comprobante cuenta obligatoriamente con el campo `BaseImponible` editado (`> 0`, pág. 37 y 42), por lo que aplica directamente `BaseImponible * (TarifaExonerada / 100)` conforme al texto literal de la pág. 46.
  3. **Escenario 3 — IVA Régimen de Bienes Usados (`Codigo = "08"`):**
     - **Estado:** **`PENDIENTE`**.
     - **Fundamento:** En el código `"08"`, el impuesto no se calcula con `Tarifa`, sino multiplicando `SubTotal * FactorCalculoIVA` (`Decimal 5,4`, págs. 39 y 42). El Anexo 1 no especifica cómo expresar `TarifaExonerada` (`Decimal 4,2`) ni cómo calcular `MontoExoneracion` cuando el régimen utiliza un factor decimal en lugar de una tarifa porcentual.
  4. **Escenario 4 — Línea con Descuento de Regalía (`CodigoDescuento = "01"`) o Bonificación (`CodigoDescuento = "03"`) y Exoneración simultánea:**
     - **Estado:** **`CONFLICTIVA` / `PENDIENTE`**.
     - **Fundamento:** Para regalías (`01`) y bonificaciones (`03`), Hacienda ordena calcular el `Monto` del IVA (`01`) sobre `MontoTotal * (Tarifa / 100)` (págs. 37 y 42). Sin embargo, en `MontoExoneracion` (pág. 46) Hacienda indica multiplicar `TarifaExonerada` únicamente por `Subtotal` o `BaseImponible` (nunca menciona `MontoTotal`). En una regalía o bonificación al 100%, `SubTotal = 0` y `BaseImponible = 0` (si no hay impuestos específicos), por lo que multiplicar por `SubTotal` o `BaseImponible` daría `0`, entrando en tensión con la regla de `ImpuestoAsumidoEmisorFabrica` (pág. 46) que prevé restar `MontoExoneracion` del `Monto` del impuesto asumido. No se puede asumir `MontoTotal` como base de exoneración sin confirmación oficial.
  5. **Escenario 5 — Exoneración aplicada a Impuestos Específicos (`02, 03, 04, 05, 06, 12`):**
     - **Estado:** **`CONFLICTIVA` / `PENDIENTE`**.
     - **Fundamento:**
       - Los impuestos `03, 04, 05, 06` no se calculan por porcentaje tarifario ni sobre `SubTotal`/`BaseImponible`, sino por unidades físicas (`ImpuestoUnidad`), por lo que la fórmula `TarifaExonerada * (Subtotal o BaseImponible)` de la pág. 46 es incompatible con su naturaleza no tarifaria.
       - Los impuestos `02` (Selectivo de Consumo) y `12` (Cemento) forman parte de `BaseImponible` (`BaseImponible = SubTotal + 02 + 04 + 05 + 12`, pág. 37). Si una línea cuenta con `BaseImponible` (porque tiene IVA además de `02` o `12`) y se exonera el impuesto `02` o `12`, la frase *"Subtotal o base imponible en caso de contar con esta"* (pág. 46) es ambigua: usar `BaseImponible` calcularía la exoneración del cemento/selectivo sobre una base que ya incluye el propio cemento/selectivo; usar `SubTotal` requiere confirmar que para `02`/`12` siempre se usa `SubTotal` aunque la línea cuente con `BaseImponible`.
- **Comportamiento del sistema:**
  - Solo los **Escenarios 1 y 2 (`VERIFICADA`)** se habilitan para cálculo de exoneración en producción.
  - Si una solicitud incluye `exoneracion` en los **Escenarios 3, 4 o 5**, el servicio rechaza la operación con `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-05"`).

---

### `AMB-06` — Descuento `"02"` (Regalía o Bonificación con IVA Cobrado al Cliente) y Combinación de Descuentos Mixtos en una Misma Línea
- **Estado:** `PENDIENTE`.
- **Referencias normativas exactas:**
  - **Nota 20, pág. 81:** Define tres códigos relacionados con regalías/bonificaciones:
    - `"01"`: *Descuento por Regalía*.
    - `"02"`: *Descuento por Regalía o Bonificación. IVA Cobrado al Cliente*.
    - `"03"`: *Descuento por Bonificación*.
  - **Anexo 1, págs. 37, 42 y 46:** Menciona explícitamente los códigos `"01"` y `"03"` para: (a) calcular el IVA (`01`) sobre `MontoTotal * Tarifa`, y (b) sumar el impuesto a `ImpuestoAsumidoEmisorFabrica`. No menciona el código `"02"` en las páginas 37, 42 ni 46, ni detalla cómo calcular el IVA si en una misma línea se combinan un descuento comercial (`07`) parcial y una bonificación (`03`) parcial.
- **Información normativa adicional requerida:**
  - Confirmar si en el código `"02"` de la Nota 20 el IVA se calcula también sobre `MontoTotal` (pero sin sumarse a `ImpuestoAsumidoEmisorFabrica` para que se sume a `ImpuestoNeto` y se cobre al cliente), y si los códigos `"01"`, `"02"` y `"03"` exigen ser descuento único del 100% de la línea o pueden coexistir con otros descuentos en el arreglo `{0,5}`.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - Los códigos `"01"` y `"03"` se soportan como descuento único de la línea (`VERIFICADA`). Si se envía `codigoDescuento == "02"` o se mezclan códigos `"01"`/`"03"` con otros descuentos en la misma línea, se retorna `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-06"`).

---

### `AMB-FEE-01` — Base de Cálculo del IVA en Factura Electrónica de Exportación (`FEE`) con Tarifa Positiva
- **Estado:** `INFERIDA` (bloqueada para producción).
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 37, `> > BaseImponible`:** Condición `4` (Inexistente) en `FEE`. El campo no existe en el XML del comprobante.
  - **Anexo 1, pág. 42, `> > > Monto` (`Decimal 18,5`):** *"Cálculo del IVA: Se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Base Imponible'."* Condición `1` (Obligatorio) en `FEE`.
  - **Anexo 1, pág. 42, excepción explícita para REP:** *"En el Recibo Electrónico de Pago, se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Subtotal'."*
  - **Anexo 1, pág. 47, `> > ImpuestoNeto`:** Condición `4` (Inexistente) en `FEE`.
  - **Anexo 1, pág. 47, `> > MontoTotalLinea`:** *"Es la sumatoria de los campos 'Subtotal' e 'Impuesto Neto'."* Condición `1` en `FEE`.
- **Análisis del vacío normativo:**
  - La fórmula general del IVA (pág. 42) usa `BaseImponible` como base. En `FEE`, `BaseImponible` es Condición 4 (no existe). La pág. 42 establece una excepción explícita únicamente para `REP` (`Monto = Tarifa × SubTotal`). No existe ninguna excepción explícita para `FEE`.
  - La analogía con `REP` (usar `SubTotal` como base en `FEE`) es una inferencia lógica pero no está respaldada por texto normativo directo. Clasificarla como `VERIFICADA` implicaría afirmar que el Anexo 1 v4.4 establece explícitamente esa fórmula, lo cual no es cierto.
  - Adicionalmente, `ImpuestoNeto` es Condición 4 en `FEE` y `MontoTotalLinea = SubTotal + ImpuestoNeto`. El `Monto` del IVA calculado en `FEE` no fluye a `ImpuestoNeto` ni a `MontoTotalLinea`. Esto es consistente con la naturaleza de las exportaciones (exentas de IVA en destino), pero el Anexo 1 no explica explícitamente cómo se calcula el `Monto` cuando la tarifa es positiva.
- **Casos no afectados por esta ambigüedad:**
  - `CodigoTarifaIVA = "10"` (Tarifa Exenta): `Monto = 0` por `R-IVA-04` — **`VERIFICADA`** (pág. 42 lo establece explícitamente).
  - `CodigoTarifaIVA ∈ {"01", "11"}` (tarifa `0.00`): `Monto = 0` — **`VERIFICADA`** (el resultado es matemáticamente trivial e independiente de la base: `0 × cualquier_base = 0`).
- **Información normativa adicional requerida:**
  - Confirmar con el Ministerio de Hacienda o mediante un comprobante `FEE` real aceptado con `Codigo = "01"` y tarifa positiva si la base de cálculo es `SubTotal`, `MontoTotal`, u otro valor.
  - Verificar si el XSD oficial v4.4 para `facturaElectronicaExportacion.xsd` incluye algún comentario o restricción sobre el campo `Monto` del impuesto en `FEE`.
- **Comportamiento del sistema mientras esté `INFERIDA`:**
  - `CodigoTarifaIVA` con tarifa positiva en `FEE` retorna `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-FEE-01"`).
  - `CodigoTarifaIVA = "10"` (Exenta) y `CodigoTarifaIVA ∈ {"01", "11"}` (tarifa 0%) continúan funcionando normalmente.

---

### `AMB-FEE-08` — Cálculo de IVA Régimen de Bienes Usados (`Codigo = "08"`) en Factura Electrónica de Exportación (`FEE`)
- **Estado:** `PENDIENTE` (bloqueado de forma conservadora).
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 39, `> > > FactorCalculoIVA` (`Decimal 5,4`):** Condición **2** (Condicional) en `FEE`. El campo existe en el esquema del comprobante `FEE`.
  - **Anexo 1, pág. 42, `> > > Monto` (`Decimal 18,5`):** Condición **1** (Obligatorio) en `FEE`. La fórmula general es `Monto = factor × SubTotal` para código 08.
  - **Anexo 1, pág. 46, `> > ImpuestoAsumidoEmisorFabrica`:** Condición **4** (Inexistente) en `FEE`.
  - **Anexo 1, pág. 47, `> > ImpuestoNeto`:** Condición **4** (Inexistente) en `FEE`.
  - **Anexo 1, pág. 47, `> > MontoTotalLinea`:** Condición **1** (Obligatorio) en `FEE`. Fórmula: `SubTotal + ImpuestoNeto`.
- **Análisis del vacío normativo:**
  - `FactorCalculoIVA` es Condición 2 en `FEE` (no Condición 4), por lo que el campo puede estar presente en el comprobante.
  - `Monto` del impuesto es Condición 1 en `FEE` (el campo existe en el nodo `Impuesto`).
  - Sin embargo, `ImpuestoNeto` es Condición 4 en `FEE` y `MontoTotalLinea = SubTotal + ImpuestoNeto`. El `Monto` calculado del código 08 en `FEE` no fluiría a `ImpuestoNeto` ni a `MontoTotalLinea`.
  - Esta situación es idéntica a `AMB-FEE-01`: el campo `Monto` existe en el XML del nodo `Impuesto` de `FEE`, pero el Anexo 1 no explica explícitamente cómo se utiliza ese monto cuando `ImpuestoNeto` es Condición 4.
  - La analogía con otros comprobantes (donde `Monto` fluye a `ImpuestoNeto`) no puede aplicarse sin confirmación oficial, ya que `FEE` tiene un tratamiento especial de exportación.
- **Diferencia con `AMB-FEE-01`:**
  - `AMB-FEE-01` bloquea el cálculo de IVA código 01 con tarifa positiva en `FEE` porque la base de cálculo (`BaseImponible`) es Condición 4 en `FEE` y no hay excepción explícita.
  - `AMB-FEE-08` bloquea el cálculo de IVA código 08 en `FEE` porque el destino del monto calculado (`ImpuestoNeto`) es Condición 4 en `FEE` y el Anexo 1 no define cómo se utiliza el `Monto` del código 08 en ese contexto.
- **Información normativa adicional requerida:**
  - Confirmar con el Ministerio de Hacienda o mediante un comprobante `FEE` real aceptado con `Codigo = "08"` si el `Monto` calculado se incluye en el XML del nodo `Impuesto` sin fluir a `ImpuestoNeto`, o si el código 08 está implícitamente prohibido en `FEE`.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - `Codigo = "08"` en `FEE` retorna `422 TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT` mediante `forbiddenDocumentTypes` en el catálogo de códigos de impuesto.

---

### `AMB-REP-08` — Cálculo de IVA Régimen de Bienes Usados (`Codigo = "08"`) en Recibo Electrónico de Pago (`REP`)
- **Estado:** `PENDIENTE` (bloqueado de forma conservadora).
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 37, `> > Impuesto {1,1000}`:** Condición **2** (Condicional) en `REP`. El nodo `Impuesto` es condicional: *"En el Recibo Electrónico de Pago se volverá obligatorio, cuando la condición de la venta sea códigos '08' y '10' de la nota '5'."*
  - **Anexo 1, pág. 37, `> > > Codigo`:** Condición **1** (Obligatorio) en `REP` cuando el nodo `Impuesto` está presente. No es Condición 4.
  - **Anexo 1, pág. 39, `> > > FactorCalculoIVA` (`Decimal 5,4`):** Condición **2** (Condicional) en `REP`. El campo puede estar presente.
  - **Anexo 1, pág. 42, `> > > Monto` (`Decimal 18,5`):** *"En el Recibo Electrónico de Pago, se obtiene de la multiplicación del campo 'tarifa del impuesto' por 'Subtotal'."* Esta es la única excepción explícita para REP. No hay excepción para el factor de bienes usados.
- **Análisis del vacío normativo:**
  - `Codigo` es Condición 1 en REP (no Condición 4). No existe prohibición explícita de código 08 en REP por condición de campo.
  - La fórmula de IVA en REP (pág. 42) está definida exclusivamente como `SubTotal × Tarifa`. El código 08 usa `FactorCalculoIVA` en lugar de `Tarifa`. El Anexo 1 no define cómo calcular el `Monto` del código 08 en REP.
  - Usar código 08 en REP requiere una fórmula no definida para ese contexto: no se puede aplicar `SubTotal × Tarifa` (código 08 no tiene `Tarifa`) ni `SubTotal × FactorCalculoIVA` (no hay excepción explícita para REP en la pág. 42).
- **Diferencia con `AMB-FEE-08`:**
  - `AMB-FEE-08` bloquea código 08 en `FEE` porque `ImpuestoNeto` es Condición 4 en `FEE` y el monto calculado no fluiría a ningún campo de totales.
  - `AMB-REP-08` bloquea código 08 en `REP` porque la fórmula de IVA en REP (pág. 42) solo define `SubTotal × Tarifa` y no hay excepción explícita para el factor de bienes usados. `ImpuestoNeto` sí existe en REP (Condición 1, pág. 47), pero la fórmula de cálculo no está definida.
- **Información normativa adicional requerida:**
  - Confirmar con el Ministerio de Hacienda o mediante un comprobante `REP` real aceptado con `Codigo = "08"` si la fórmula aplicable es `SubTotal × FactorCalculoIVA` (analogía con otros comprobantes) o si el código 08 está implícitamente excluido del `REP`.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - `Codigo = "08"` en `REP` retorna `422 TAX_CODE_NOT_ALLOWED_FOR_DOCUMENT` mediante `forbiddenDocumentTypes` en el catálogo de códigos de impuesto.

---

### `AMB-07` — Alcance de `R-IVA-05`: ¿El descuento `"01"`/`"03"` debe cubrir el 100% de `MontoTotal`?
- **Estado:** `PENDIENTE`.
- **Referencias normativas exactas:**
  - **Anexo 1, pág. 37, `> > BaseImponible`:** *"En el caso de que se aplique una regalía o bonificación, la base imponible será el monto total de la línea."* (texto que motiva la regla `R-IVA-05`).
  - **Anexo 1, pág. 42, `> > > Monto` (código `01`):** Establece que cuando el descuento es `"01"` o `"03"`, `Monto_01 = MontoTotal × (Tarifa / 100)`.
  - **Nota 20, pág. 81:** Define `"01"` y `"03"` sin especificar que el descuento deba ser igual a `MontoTotal`.
- **Análisis del vacío normativo:**
  - El Anexo 1 no establece explícitamente que el descuento `"01"` o `"03"` deba representar el 100% de `MontoTotal` para activar la fórmula `Monto_01 = MontoTotal × (Tarifa / 100)`. En la práctica comercial, una regalía parcial (p. ej. 50% de descuento) es posible, pero en ese caso `SubTotal > 0` y la fórmula de la pág. 42 produciría un IVA mayor que el que correspondería a `SubTotal`, lo cual es consistente con la intención de gravar el valor original del bien.
  - Sin embargo, la interacción con `ImpuestoAsumidoEmisorFabrica` (pág. 46) y con `MontoTotalLinea = SubTotal + ImpuestoNeto` (pág. 47) en el caso de regalía parcial no está documentada: si `SubTotal > 0` y el IVA se calcula sobre `MontoTotal`, ¿se suma el IVA completo a `ImpuestoAsumidoEmisorFabrica` o solo la parte proporcional al descuento?
  - Esta ambigüedad está parcialmente cubierta por `AMB-06` (que bloquea la mezcla de descuentos), pero no cubre el caso de un único descuento `"01"`/`"03"` que no sea al 100%.
- **Comportamiento del sistema mientras esté `PENDIENTE`:**
  - En el Incremento 2, `R-IVA-05` se implementa únicamente para el caso en que el descuento `"01"`/`"03"` es el único descuento de la línea. Si `MontoDescuento < MontoTotal` (regalía o bonificación parcial con descuento único), se retorna `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguedadId: "AMB-07"`) hasta confirmar el tratamiento de `ImpuestoAsumidoEmisorFabrica` en ese escenario.
---

### `AMB-5C-01` — Fórmula de Categorías Exoneradas: Nivel de Agregación y Escala del Cociente Intermedio

- **Estado:** `PENDIENTE` — bloqueado para producción.
- **Incremento afectado:** 5C.
- **Referencias normativas exactas:**
  - **Anexo 1 v4.4, pág. 50, `TotalServGravados` (con exoneración):** *"En el caso que exista una exoneración Este campo se obtiene de la multiplicación (1-porcentaje de exoneración) por el monto total de la venta de servicios. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)"*
  - **Anexo 1 v4.4, pág. 51, `TotalServExonerado`:** *"Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total del servicio. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)"*
  - **Anexo 1 v4.4, pág. 52, `TotalMercExonerada`:** *"Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total de la venta de mercancías. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)"*
  - **Anexo 1 v4.4, pág. 14:** Establece `ROUND_HALF_UP` a 5 decimales para campos monetarios. No menciona el cociente intermedio de porcentaje de exoneración.

- **Análisis de las ambigüedades identificadas:**

  **Ambigüedad 1 — Nivel de agregación del porcentaje de exoneración:**

  El texto dice *"Suma de los montos exonerados / Suma de los montos de impuesto"* sin especificar si la suma incluye solo las líneas de la categoría (servicios o mercancías) o todas las líneas del comprobante.

  | Interpretación | Descripción | Resultado (ejemplo: 1 servicio exo 5%, 1 mercancía exo 8%) |
  | :--- | :--- | :--- |
  | A — Por categoría | Σ solo líneas de servicio para TotalServExonerado; Σ solo líneas de mercancía para TotalMercExonerada | TotalServExonerado = 38461.53846; TotalMercExonerada = 80000.00000 |
  | B — Global | Σ todas las líneas del comprobante para ambos campos | TotalServExonerado = 39487.17949; TotalMercExonerada = 78974.35897 |

  Diferencia entre interpretaciones: hasta ±1025 en el ejemplo analizado. La interpretación A es más coherente con el contexto (el campo describe servicios, la suma debería ser de servicios), pero el texto no lo establece explícitamente.

  **Ambigüedad 2 — Escala del cociente intermedio:**

  El cociente `Σ MontoExonerado / Σ MontoImpuesto` no es un campo monetario ni una tarifa. El Anexo 1 no especifica su escala ni política de redondeo.

  | Opción | Cociente (5000/13000) | TotalServExonerado (× 100000) |
  | :--- | :--- | :--- |
  | Sin redondeo (precisión completa) | 0.38461538461... | 38461.53846 |
  | Redondeado a 5 decimales | 0.38462 | 38462.00000 |
  | Redondeado a 4 decimales | 0.3846 | 38460.00000 |
  | Redondeado a 2 decimales | 0.38 | 38000.00000 |

  Diferencia entre opciones: de 0.46 (5 dec) a 461.54 (2 dec) respecto al cociente exacto.

- **Invariante algebraica verificada:**

  Independientemente de la interpretación del nivel de agregación, se cumple:
  ```
  TotalServGravados + TotalServExonerado = MontoTotalVentaServicios
  TotalMercGravadas + TotalMercExonerada = MontoTotalVentaMercancías
  ```
  Esta invariante se cumple con cualquier escala del cociente, siempre que se use el mismo cociente para calcular ambos campos de la misma categoría.

- **Denominador cero:**

  Si `Σ MontoImpuesto = 0` para una categoría, la división es indefinida. Sin embargo, este caso es imposible en la práctica: si hay exoneración, hay impuesto (R-EXO-01 requiere `MontoExoneracion ≤ Monto` y `Monto > 0`). El denominador cero solo ocurriría si se proveen líneas exoneradas sin impuesto, lo cual es inválido por Fase 1.

- **Decisión de implementación:**

  AMB-5C-01 permanece bloqueado. Las dos ambigüedades son materiales:
  1. El nivel de agregación produce diferencias de hasta ±1025 en documentos mixtos.
  2. La escala del cociente produce diferencias de hasta 461 en casos con cocientes no exactos.

  Ninguna de las dos puede resolverse por inferencia sin riesgo de producir resultados incorrectos que Hacienda rechace.

- **Información normativa adicional requerida:**

  Para desbloquear AMB-5C-01 se requiere **una** de las siguientes:
  1. Confirmación de Hacienda sobre si el porcentaje de exoneración se calcula por categoría (solo servicios para TotalServExonerado) o globalmente (todos los impuestos del comprobante).
  2. Un comprobante XML real aceptado por Hacienda con líneas de servicio y mercancía ambas exoneradas, que permita verificar los valores de TotalServExonerado y TotalMercExonerada.
  3. Confirmación de la escala del cociente intermedio (sin redondeo, 5 decimales, u otra).

- **Comportamiento del sistema:**

  Cuando se provee `lineasConCABYS` y hay líneas con exoneración, `calcularTotalesCategorias` lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'`. La modalidad 5A (sin `lineasConCABYS`) permanece disponible y calcula `TotalVenta = Σ MontoTotal` correctamente incluso con líneas exoneradas.
