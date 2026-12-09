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

### `AMB-SIN-IVA-01` — Clasificación Categórica de Líneas sin Impuesto IVA en 5B

- **Estado:** `PENDIENTE` — bloqueado para producción.
- **Incremento afectado:** 5B.

#### Descripción del vacío normativo

El Anexo 1 v4.4 págs. 50–52 define seis categorías de venta para el `ResumenFactura`:

| Campo | Condición de activación |
| :--- | :--- |
| `TotalServGravados` | Línea servicio con IVA > 0% sin exoneración |
| `TotalServExentos` | Línea servicio con `CodigoTarifaIVA = "10"` |
| `TotalServNoSujeto` | Línea servicio con `CodigoTarifaIVA ∈ {"01", "11"}` |
| `TotalMercanciasGravadas` | Línea mercancía con IVA > 0% sin exoneración |
| `TotalMercanciasExentas` | Línea mercancía con `CodigoTarifaIVA = "10"` |
| `TotalMercNoSujeta` | Línea mercancía con `CodigoTarifaIVA ∈ {"01", "11"}` |

Todas las categorías requieren la presencia de un impuesto IVA (`Codigo` Nota 8: `01`, `07` u `08`). El Anexo 1 no define ninguna categoría para líneas que solo tienen impuestos específicos (`03`, `05`, `06`, `12`) o que no tienen impuestos.

#### Impacto

En la modalidad 5B, `TotalVenta` se calcula como `TotalGravado + TotalExento + TotalNoSujeto` (fórmula oficial pág. 52–53). Si una línea es SIN_IVA, no acumula en ninguna categoría y queda excluida de `TotalVenta`, rompiendo la invariante `TotalVenta = Σ MontoTotal`.

#### Comportamiento del sistema

Cuando se provee `lineasConCABYS` y alguna línea no tiene impuesto IVA, `calcularTotalesCategorias` lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-SIN-IVA-01'`. La modalidad 5A (sin `lineasConCABYS`) permanece disponible y calcula `TotalVenta = Σ MontoTotal` correctamente incluso con líneas SIN_IVA.

#### Información normativa adicional requerida

Confirmación de Hacienda sobre cómo clasificar en el `ResumenFactura` una línea que solo tiene impuesto específico (p. ej. combustibles código `03`) sin IVA asociado.

---

### `AMB-MULTI-IVA-01` — Clasificación Categórica de Líneas con Múltiples Impuestos IVA en 5B

- **Estado:** `PENDIENTE` — bloqueado para producción (5B). Fase 1 no tiene restricción actualmente.
- **Incremento afectado:** 5B.

#### Descripción del vacío normativo

El Anexo 1 v4.4 págs. 50–52 clasifica cada línea en una única categoría según su tratamiento IVA. No define cómo clasificar una línea que tiene dos impuestos IVA distintos (p. ej. `Codigo = "01"` y `Codigo = "07"` en la misma línea).

#### Impacto

Con múltiples IVA por línea, la clasificación tributaria depende del orden del arreglo de impuestos en el resultado de Fase 1. Esto produce resultados no deterministas desde la perspectiva del contrato de 5B.

#### Comportamiento del sistema

Cuando se provee `lineasConCABYS` y alguna línea tiene más de un impuesto IVA, `calcularTotalesCategorias` lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-MULTI-IVA-01'`. La modalidad 5A permanece disponible.

#### Evidencia técnica registrada (DT-03)

La combinación `Codigo="07"` + `Codigo="01"` en la misma línea está verificada en Fase 1: el pipeline calcula ambos impuestos sobre la misma `BaseImponible` editable y las pruebas de `tests/unit/application/integracion-codigo07-fabrica.test.ts` (Suite 2) lo cubren. El bloqueo de 5B es correcto porque la clasificación con dos IVA es no determinista. Sin embargo, agregar una restricción en Fase 1 para «múltiples IVA» requiere una decisión previa: si `07`+`01` es una combinación normativamente válida, debe excluirse de esa restricción; si no lo es, debe incluirse. El Anexo 1 no la prohíbe explícitamente.

#### Información normativa adicional requerida

1. Confirmación de Hacienda sobre si una línea puede tener más de un impuesto IVA y, en ese caso, cómo determinar la categoría de venta en el `ResumenFactura`.
2. Decisión de negocio/arquitectura sobre si la combinación `07`+`01` es válida en Fase 1 antes de implementar cualquier restricción en `NormativeGuard`.

---
### `AMB-5C-01` — Fórmula de Categorías Exoneradas: Nivel de Agregación y Escala del Cociente Intermedio

- **Estado:** `PENDIENTE` — **PARCIALMENTE RESUELTA** (ver REQ-MS-7413 y bloqueos QA-5C-01/QA-5C-03).
- **Incremento afectado:** 5C.

#### Texto literal del Anexo 1 v4.4

| Campo | Pág. | Texto literal |
| :--- | :--- | :--- |
| `TotalServGravados` (con exoneración) | 50 | *«En el caso que exista una exoneración Este campo se obtiene de la multiplicación (1-porcentaje de exoneración) por el monto total de la venta de servicios. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)»* |
| `TotalServExonerado` | 51 | *«Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total del servicio. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)»* |
| `TotalMercanciasGravadas` (con exoneración) | 51 | *«En el caso que exista una exoneración este campo se obtiene de la multiplicación (1-porcentaje de exoneración) por el monto total de la venta de mercancías. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)»* |
| `TotalMercExonerada` | 52 | *«Se obtiene de la multiplicación del porcentaje de la exoneración por el monto total de la venta de mercancías. Porcentaje de exoneración: (Suma de los montos exonerados /Suma de los montos de impuesto)»* |
| Política de redondeo | 14 | *«se debe de utilizar el siguiente método de redondeo: Cuando el dígito es menor que 5 [...] el anterior no se modifica. Cuando el dígito es mayor o igual que 5 [...] el anterior se incrementa en una unidad.»* — aplica a campos del comprobante; no menciona valores intermedios de cálculo. |

#### Fórmula derivada del texto

```
pct_exo_svc  = Σ MontoExoneracion(líneas servicio) / Σ MontoImpuesto(líneas servicio)   [Interp. A]
             = Σ MontoExoneracion(todas las líneas) / Σ MontoImpuesto(todas las líneas)  [Interp. B]

TotalServExonerado  = pct_exo_svc × Σ MontoTotal(líneas servicio)
TotalServGravados   = (1 − pct_exo_svc) × Σ MontoTotal(líneas servicio)

pct_exo_mer  = Σ MontoExoneracion(líneas mercancía) / Σ MontoImpuesto(líneas mercancía)  [Interp. A]
             = Σ MontoExoneracion(todas las líneas) / Σ MontoImpuesto(todas las líneas)   [Interp. B]

TotalMercExonerada  = pct_exo_mer × Σ MontoTotal(líneas mercancía)
TotalMercGravadas   = (1 − pct_exo_mer) × Σ MontoTotal(líneas mercancía)
```

El multiplicando (`Σ MontoTotal de servicios` / `Σ MontoTotal de mercancías`) está explícitamente calificado por categoría en los cuatro campos. La ambigüedad recae únicamente en el sumando del cociente.

#### Ambigüedad 1 — Nivel de agregación del porcentaje

> **Análisis histórico (anterior a REQ-MS-7413, 7 dic 2026):** Las dos interpretaciones A y B se evaluaron antes de recibir la respuesta oficial. REQ-MS-7413 confirmó la Interpretación A (por categoría). El análisis numérico se conserva como evidencia del impacto de la ambigüedad.

El texto dice *«Suma de los montos exonerados / Suma de los montos de impuesto»* sin especificar si la suma incluye solo las líneas de la categoría o todas las líneas del comprobante.

**Evidencia semántica a favor de Interpretación A (por categoría):**

- El multiplicando de `TotalServExonerado` es *«monto total del servicio»* (calificado).
- El multiplicando de `TotalMercExonerada` es *«monto total de la venta de mercancías»* (calificado).
- Si el porcentaje fuera global, el multiplicando sería *«monto total de la venta»* sin calificador.
- La coherencia entre multiplicando calificado y sumando calificado apunta a Interpretación A.

**Limitación:** el texto del cociente no dice *«de la categoría»* explícitamente. La Interpretación A es una inferencia fuertemente respaldada por el contexto, no una certeza normativa.

**Condición necesaria y suficiente de equivalencia entre A y B:**

Sean `E_s = Σ MontoExonerado(servicios)`, `I_s = Σ MontoImpuesto(servicios)`, `E_m = Σ MontoExonerado(mercancías)`, `I_m = Σ MontoImpuesto(mercancías)`.

Las interpretaciones A y B producen el mismo resultado si y solo si:

```
E_s / I_s  =  E_m / I_m
```

Es decir, cuando los cocientes efectivos de exoneración son iguales en ambas categorías. En cualquier otro caso divergen.

**Casos equivalentes (A = B):**

| Caso | Condición | Razón algebraica |
| :--- | :--- | :--- |
| Solo una categoría en el documento | `I_m = 0` o `I_s = 0` | El cociente global colapsa al cociente de la única categoría |
| Exoneración total en ambas categorías | `E_s = I_s` y `E_m = I_m` | Ambos cocientes = 1 |
| Mismo cociente efectivo en ambas | `E_s/I_s = E_m/I_m` | Media ponderada igual a cada término |

**Casos divergentes (A ≠ B) — verificados numéricamente:**

| Caso | `TotalServExonerado` A | `TotalServExonerado` B | Diferencia |
| :--- | :--- | :--- | :--- |
| Solo servicios exonerados, mercancías con IVA sin exo (svc exo=5000/IVA=13000, mer IVA=13000) | 38461.53846 | 19230.76923 | −19230.76923 |
| Solo mercancías exoneradas, servicios con IVA sin exo | 0.00000 | 19230.76923 | +19230.76923 |
| Ambas categorías exoneradas, distinto cociente (svc 5000/13000, mer 10400/26000) | 38461.53846 | 39487.17949 | +1025.64103 |
| Servicio gravado sin exo dentro de categoría mixta | 38461.53846 | 54655.87045 | +16194.33199 |
| Exoneración total en servicios, parcial en mercancías | 100000.00000 | 69230.76923 | −30769.23077 |
| Distintas tarifas IVA (4% y 13%), distinto cociente efectivo | 50000.00000 | 41176.47059 | −8823.52941 |

**Conclusión crítica:** la ambigüedad se activa en cualquier documento que tenga líneas con IVA en ambas categorías (servicios y mercancías) con cocientes efectivos distintos. Esto incluye el caso de una sola categoría exonerada cuando la otra categoría tiene líneas con IVA. La afirmación anterior de que «una sola categoría exonerada no presenta ambigüedad» era incorrecta.

> Nota de nomenclatura: en el ejemplo histórico, `montoExo=10400` corresponde a `TarifaExonerada=5.2` (no a 8 puntos de tarifa). 10400 = 26000 × 0.4, es decir, 40% del IVA exonerado. Los valores numéricos eran correctos; solo la etiqueta era imprecisa.

#### Ambigüedad 2 — Escala del cociente intermedio

> **Análisis histórico (anterior a REQ-MS-7413):** La escala del cociente no estaba definida. REQ-MS-7413 confirmó que el redondeo del cociente es política interna. Decisión arquitectónica aprobada: precisión completa (FiscalDecimal 40 dígitos), redondeo ROUND_HALF_UP solo al resultado monetario final.

El cociente `Σ MontoExonerado / Σ MontoImpuesto` es un valor intermedio de cálculo, no un campo del comprobante. La pág. 14 define la política de redondeo para campos numéricos del XML; no menciona valores intermedios. El Anexo 1 no especifica escala para este cociente.

**Ejemplo verificado** (cociente 5000/13000, montoTotal=100000):

| Opción | Cociente | `TotalServExonerado` | Diferencia vs. sin redondeo |
| :--- | :--- | :--- | :--- |
| Sin redondeo (precisión completa) | 0.38461538461… | **38461.53846** | 0.00000 |
| Redondeado a 5 decimales | 0.38462 | 38462.00000 | +0.46154 |
| Redondeado a 4 decimales | 0.3846 | 38460.00000 | −1.53846 |
| Redondeado a 2 decimales | 0.38 | 38000.00000 | −461.53846 |

La opción más conservadora es no redondear el cociente intermedio y aplicar `ROUND_HALF_UP` a 5 decimales únicamente al resultado final (`TotalServExonerado`, `TotalMercExonerada`). Esto minimiza el error acumulado y es coherente con la práctica estándar de aritmética decimal de precisión.

#### Invariante algebraica

La identidad `pct × base + (1 − pct) × base = base` es una identidad algebraica exacta, válida antes de la materialización de los campos monetarios. Cuando `TotalServExonerado` y `TotalServGravados` (o sus equivalentes para mercancías) se redondean independientemente a cinco decimales, sus valores materializados pueden diferir de la base original en exactamente `0.00001`. Esto no implica que Hacienda autorice expresamente esas diferencias; es una consecuencia del redondeo independiente de cada campo del comprobante (pág. 14 del Anexo 1).

La implementación actual bloquea preventivamente los resultados que violan la identidad normativa `TotalVentaNeta = TotalVenta − TotalDescuentos` mediante `R-5C-TVENTA-NETA-INCONSISTENTE`. Los casos donde el redondeo independiente produce `TotalVenta > Σ MontoTotal` son rechazados con `NormativePendingValidationError` (`ambiguityId: 'AMB-5C-01'`). La modalidad 5A no se ve afectada.

#### Denominador cero

**Nota histórica (anterior a QA-5C-01-B):** Se afirmaba que este caso era imposible en datos válidos de Fase 1 porque R-EXO-01 requiere `MontoExoneracion ≤ Monto` y `Monto > 0`. Sin embargo, QA-5C-01-B demostró que el redondeo de Fase 1 puede producir `MontoIVA = 0.00000` cuando `MontoTotal` es muy pequeño (umbral: `MontoTotal < 0.00004` con IVA 13%), aunque `MontoExoneracion` también sea `0.00000`. En ese caso el denominador del cociente es cero y la división es indefinida.

**Comportamiento actual (post QA-5C-01-B):** Cuando el denominador es cero para alguna categoría, `calcularTotalesCategorias` lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'` y regla `R-5C-DENOMINADOR-CERO-SVC` o `R-5C-DENOMINADOR-CERO-MER`. La modalidad 5A no se ve afectada.

#### Evaluación de las ambigüedades (histórico, anterior a REQ-MS-7413)

| Ambigüedad | Impacto máximo verificado | ¿Resoluble por inferencia? |
| :--- | :--- | :--- |
| 1 — Nivel de agregación | Hasta −30769 (exo total en una categoría, parcial en otra) | No — inferencia fuerte pero no certeza normativa |
| 2 — Escala del cociente | 0.46 (r5) a 461 (r2) | Parcialmente — «sin redondeo» es la opción más conservadora y técnicamente justificable |

> **Nota:** Este análisis fue elaborado antes de recibir la respuesta de Hacienda. REQ-MS-7413 (7 dic 2026) resolvió la Ambigüedad 1 (separación por categoría confirmada) y la Ambigüedad 2 (decisión interna: precisión completa). La sub-ambigüedad del denominador (solo exoneradas vs. todas las líneas con IVA de la categoría) permanece pendiente. Ver sección «Respuesta oficial REQ-MS-7413».

#### Información normativa adicional requerida (histórico, anterior a REQ-MS-7413)

Antes de recibir la respuesta oficial, se requería **una** de las siguientes:

1. Confirmación de Hacienda sobre si el porcentaje de exoneración se calcula por categoría o globalmente. → **Resuelta por REQ-MS-7413: por categoría.**
2. Un comprobante XML real aceptado por Hacienda con líneas de servicio **y** mercancía, donde al menos una categoría tenga exoneración y la otra tenga líneas con IVA. → **No fue necesario; REQ-MS-7413 confirmó la separación por categoría.**
3. Confirmación de la escala del cociente intermedio. → **Resuelta como decisión interna: precisión completa (FiscalDecimal 40 dígitos).**

Pendiente actual: confirmación de si el denominador incluye solo las líneas exoneradas de la categoría o todas las líneas con IVA de la categoría (sub-ambigüedad no cubierta por REQ-MS-7413).

#### Respuesta oficial REQ-MS-7413 — 7 de diciembre de 2026

**Expediente:** REQ-MS-7413, nivel 2 Comprobantes Electrónicos, Factura TI — Ministerio de Hacienda.
**Consulta enviada:** 19 de noviembre de 2026. **Respuesta recibida:** 7 de diciembre de 2026.
**SHA-256 del PDF:** `6fae31bce3e82f17d9d9875f3a3115abb576d2c05d5b3430ca8fa21e812ae611`

**Pregunta 1 — Nivel de agregación:** Hacienda: *«se especifican los campos para totalizar por separado, las operaciones de servicios y las mercancías [...] en el campo `TotalServExonerado` se aplicará la fórmula definida en este campo, a partir de los datos de las líneas con esas características.»*

**Pregunta 2 — Precisión del cociente:** Hacienda: *«el redondeo a menos decimales correspondería a una política interna de cada negocio.»*

**Conclusiones respaldadas:** separación por categoría CONFIRMADA; cociente sin escala normativa obligatoria — decisión interna: precisión completa (FiscalDecimal 40 dígitos), redondeo ROUND_HALF_UP solo al resultado monetario final.

**Sub-ambigüedad pendiente:** REQ-MS-7413 no especificó si el denominador incluye solo las líneas exoneradas de la categoría o todas las líneas con IVA de la categoría. El ejemplo planteado tenía una sola línea de servicio exonerada, por lo que ambas interpretaciones producen el mismo resultado en ese ejemplo.

#### Implementación parcial 5C-I1 (completada)

Subconjunto habilitado (bloqueo selectivo en `categoriaEsAmbigua()`):
- Categoría con **solo líneas exoneradas** (sin gravadas sin exoneración en la misma categoría): **IMPLEMENTADO**.
- Categoría con líneas exoneradas **y** gravadas sin exoneración: **BLOQUEADO** (denominador ambiguo).

Decisiones arquitectónicas internas aprobadas: (1) cociente agregado `pct = Σ MontoExo / Σ MontoIVA`; (2) solo IVA en el cociente (específicos excluidos por R-EXO-02); (3) redondeo independiente de cada campo (fórmulas literales del Anexo); (4) base = `Σ MontoTotal` (no `SubTotal`).

#### Correcciones QA-5C-01 (completadas)

Bloqueos adicionales implementados tras revisión independiente:

- **QA-5C-01-A — Redondeo con `MontoTotal` de 5 decimales y `pct = 0.5`**: escenario alcanzable (`PrecioUnitario = 100000.00001`). `TotalServExonerado + TotalServGravados` puede diferir de `MontoTotal` en exactamente `0.00001` por redondeo independiente (Alternativa A del Anexo). No es un defecto. `TotalVenta` en modalidad 5C refleja la suma de los campos redondeados. Reportado como asunto pendiente de Arquitectura. Prueba de regresión agregada.

- **QA-5C-01-B — Denominador cero**: cuando `MontoTotal` es tan pequeño que `MontoIVA` se redondea a `0.00000` en Fase 1 (umbral: `MontoTotal < 0.00004` con IVA 13%), el cociente es indefinido. Bloqueo implementado con `NormativePendingValidationError` (`R-5C-DENOMINADOR-CERO-SVC` / `R-5C-DENOMINADOR-CERO-MER`). Una venta positiva no puede desaparecer silenciosamente del resumen documental. Modalidad 5A no afectada.

- **QA-5C-01-C — IVA exonerado + impuesto específico**: una línea con IVA exonerado (código 01 o 07) e impuesto específico (códigos 03, 05, 06, 12) en la misma línea pasa todos los bloqueos de Fase 1 y 5B, pero en 5C el cociente usa `MontoExo` calculado sobre `BaseImponible` (que puede incluir el específico cuando `addsToIvaBaseImponible=true`) mientras que la base de distribución es `MontoTotal` (que no lo incluye). Esta combinación no fue cubierta por REQ-MS-7413. Bloqueo focalizado en 5C (`R-5C-IVA-EXO-ESPECIFICO`). Fase 1 y modalidad 5A no afectadas.

#### Correcciones QA-5C-03 (completadas)

Bloqueo adicional implementado tras identificación de inconsistencia fiscal:

- **QA-5C-03 — Inconsistencia TotalVentaNeta** (`R-5C-TVENTA-NETA-INCONSISTENTE`): cuando el redondeo independiente de los campos de categorías exoneradas produce `TotalVenta > Σ MontoTotal`, la identidad normativa `TotalVentaNeta = TotalVenta − TotalDescuentos` (Anexo 1 v4.4, pág. 53) no se satisface. Evidencia normativa: *«Se obtiene de la resta de los campos 'total venta' menos 'total descuento'.»* (pág. 53). Detección exacta con Decimal (sin tolerancias): si `TotalVenta − TotalDescuentos ≠ Σ SubTotal`, se lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'`. Modalidad 5A no afectada. Alternativa B (calcular `TotalVentaNeta = TotalVenta − TotalDescuentos`) fue evaluada y descartada porque traslada la discrepancia a `TotalComprobante`, que dejaría de coincidir con `Σ MontoTotalLinea` (el monto real a cobrar al cliente).

#### Comportamiento del sistema

Cuando se provee `lineasConCABYS` y se activa cualquiera de las siguientes condiciones, `calcularTotalesCategorias` o `calcularResumenDocumental` lanza `NormativePendingValidationError` con `ambiguityId: 'AMB-5C-01'`:
1. Una categoría tiene simultáneamente líneas exoneradas y líneas gravadas sin exoneración (bloqueo selectivo original).
2. El denominador del cociente es cero para alguna categoría (QA-5C-01-B).
3. Una línea tiene IVA exonerado e impuesto específico en la misma línea (QA-5C-01-C).
4. El redondeo independiente de categorías exoneradas produce `TotalVenta − TotalDescuentos ≠ Σ SubTotal` (QA-5C-03).

Cuando la categoría tiene solo líneas exoneradas (sin gravadas sin exoneración, sin denominador cero, sin específico, sin inconsistencia de TotalVentaNeta), el cálculo procede correctamente. La modalidad 5A (sin `lineasConCABYS`) permanece disponible y calcula `TotalVenta = Σ MontoTotal` correctamente incluso con líneas exoneradas.

---

#### Resumen de trazabilidad AMB-5C-01

| Aspecto | Fuente | Estado |
| :--- | :--- | :--- |
| Nivel de agregación del cociente (por categoría vs. global) | REQ-MS-7413, Pregunta 1 | **CONFIRMADO** — por categoría |
| Escala del cociente intermedio | REQ-MS-7413, Pregunta 2 | **DECISIÓN INTERNA** — precisión completa, sin redondeo intermedio |
| Sub-ambigüedad: denominador incluye solo exoneradas o todas las líneas con IVA | REQ-MS-7413 (no cubierto) | **PENDIENTE** — el ejemplo de REQ-MS-7413 tenía una sola línea exonerada |
| Denominador cero (MontoIVA=0 tras redondeo Fase 1) | QA-5C-01-B | **BLOQUEADO** — R-5C-DENOMINADOR-CERO-SVC/MER |
| IVA exonerado + impuesto específico en misma línea | QA-5C-01-C | **BLOQUEADO** — R-5C-IVA-EXO-ESPECIFICO |
| Inconsistencia TotalVentaNeta = TotalVenta − TotalDescuentos | QA-5C-03 | **BLOQUEADO** — R-5C-TVENTA-NETA-INCONSISTENTE |
| Categoría mixta (exoneradas + gravadas sin exo) | 5C-I1 | **BLOQUEADO** — R-5C-DENOMINADOR-AMBIGUO |
| Categoría con solo líneas exoneradas (sin mezcla, sin bloqueos activos) | 5C-I1 | **IMPLEMENTADO** |

> **Nota de integridad:** Los bloqueos QA-5C-01-B, QA-5C-01-C y QA-5C-03 son decisiones preventivas de Arquitectura. No implican que Hacienda prohíba esos escenarios; implican que el sistema no puede producir un  normativamente consistente en esos casos con la información disponible.

---

### `AMB-IVA-FAB-01` — `IVACobradoFabrica = "01"`: Propagación de `esAsumidoPorEmisor` en el Pipeline

- **Estado:** `VERIFICADA` — implementado en DT-03B. Bloqueo eliminado de `NormativeGuard`.
- **Incremento afectado:** Fase 1.

#### Descripción del bloqueo

Cuando `IVACobradoFabrica = "01"`, el Anexo 1 v4.4 pág. 46 establece que el IVA calculado debe trasladarse a `ImpuestoAsumidoEmisorFabrica` y no a `ImpuestoNeto`. El pipeline calcula correctamente el `Monto` sobre `BaseImponible` editable (R-BAS-02 + R-IVA-03), pero `stage4-iva.ts` no recibe `ivaCobradoFabrica` y por tanto no puede marcar `esAsumidoPorEmisor = true` en el `TaxResult`.

#### Evidencia normativa (DT-03)

| Campo | Pág. | Texto relevante | Certeza |
| :--- | :--- | :--- | :--- |
| `IVACobradoFabrica` | 37 | Campo editable de `BaseImponible` cuando código `01` o `Codigo = "07"` | A |
| `ImpuestoAsumidoEmisorFabrica` | 46 | «en caso de aplicarse una exoneración se calculará como la resta entre el Monto del Impuesto menos el Monto Exonerado» | A |
| Nota 21 | 82 | Código `01` = ventas con IVA cobrado en fábrica | A |

Todas las fórmulas necesarias están definidas en el Anexo 1 v4.4 y ya están implementadas en el pipeline para otros escenarios (`esAsumidoPorEmisor = true` en regalías, `ImpuestoAsumidoEmisorFabrica` en `stage5-totales.ts`). El único cambio pendiente es propagar `ivaCobradoFabrica` como parámetro a `stage4-iva.ts`.

#### Cambio mínimo necesario

1. `src/domain/pipeline/stages/stage4-iva.ts` — agregar parámetro `ivaCobradoFabrica` y emitir `esAsumidoPorEmisor: true` cuando `ivaCobradoFabrica === '01'` y `codigo === '01'`.
2. `src/domain/pipeline/line-calculator.ts` — pasar `input.ivaCobradoFabrica` a `calcularIVA`.
3. `src/domain/rules/normative-guard.ts` — eliminar el bloqueo `R-ASU-01 / IVA-FABRICA-01-PENDIENTE`.

Sin cambio en fórmulas aritméticas, contratos públicos ni esquemas Zod.

#### Condición de implementación

Aprobación explícita de negocio/arquitectura. No implementar sin revisión independiente.

---

### `AMB-5D-01` — `TotalIVADevuelto`: Elegibilidad CAByS Médica y Base del Cálculo

- **Estado:** `PENDIENTE` — bloqueado para producción.
- **Incremento afectado:** 5D.
- **Naturaleza:** Dependencia de catálogo externo (elegibilidad CAByS) más ambigüedad normativa menor (IVA bruto vs. neto con exoneración).

#### Texto literal del Anexo 1 v4.4

| Campo | Pág. | Texto literal |
| :--- | :--- | :--- |
| `TotalIVADevuelto` (caso simple) | 54–55 | *«Este campo será de condición obligatoria cuando se facturen servicios de salud y cuyo método de pago sea “Tarjeta”. Se obtiene de la sumatoria del Monto de los Impuestos pagado por los servicios de salud en tarjetas, según lo que establezca la norma, cuando se venda únicamente el servicio salud.»* |
| `TotalIVADevuelto` (caso mixto) | 55 | *«Cuando se genere una venta de un servicio de salud con más de un medio de pago y/o se incluyan otros productos o servicios, además de los servicios de salud se debe aplicar la siguiente fórmula: Monto IVA Devuelto = (monto pagado tarjeta / venta neta) * Monto del impuesto»* |
| Nota al pie 16 | 55 | *«El monto del impuesto: Corresponde a la suma de IVA calculado en las líneas de detalle correspondientes a la venta de servicios de salud con tarifa al 4%. En ningún escenario el IVA Devuelto puede ser mayor al IVA calculado en las líneas de detalle correspondientes a la venta de servicios de salud con tarifa al 4%»* |
| Validación | 55 | *«Se verificará que el monto indicado corresponda a líneas de detalle con códigos CAByS de servicios médicos y el medio de pago sea tarjeta.»* |
| Condición | 54 | FE=2, FEE=2, FEC=2, TE=2, NC=2, ND=2, REP=4 |

#### Fórmula verificada

```
# Caso simple: solo servicios de salud, pago único con tarjeta
TotalIVADevuelto = Σ IVA(líneas elegibles)

# Caso mixto: múltiples medios de pago o productos adicionales
TotalIVADevuelto = (montoPagadoTarjeta / TotalVentaNeta) × Σ IVA(líneas elegibles)

# Límite: TotalIVADevuelto ≤ Σ IVA(líneas elegibles)
```

La distinción entre caso simple y mixto es explícita en el texto: el caso simple aplica cuando se vende únicamente el servicio de salud con un único medio de pago tarjeta.

#### Condiciones de elegibilidad de una línea (dos condiciones acumulativas)

El Anexo 1 v4.4 establece **dos condiciones independientes y acumulativas** para que una línea sea elegible:

| Condición | Fuente | Texto literal |
| :--- | :--- | :--- |
| **A — CAByS de servicio médico** | Pág. 55, validación | *«Se verificará que el monto indicado corresponda a líneas de detalle con códigos CAByS de servicios médicos»* |
| **B — Tarifa IVA al 4%** | Pág. 55, Nota 16 | *«IVA calculado en las líneas de detalle correspondientes a la venta de servicios de salud con tarifa al 4%»* |

**La condición B (`CodigoTarifaIVA = "04"`) no es suficiente por sí sola.** Un emisor podría declarar tarifa 4% en un código CAByS que no sea servicio médico. Hacienda valida explícitamente que el código CAByS corresponda a servicios médicos. Ambas condiciones son necesarias.

#### Dependencia bloqueante: catálogo de CAByS médicos

El Anexo 1 v4.4 no lista los códigos CAByS que califican como “servicios médicos”. Remite a *«según lo que establezca la norma»* (referencia a normativa externa).

**Investigación del catálogo CAByS (2026-11-20):**

La API pública `api.hacienda.go.cr/fe/cabys` expone el campo `impuesto` (tarifa IVA en entero) por código. La tarifa **no es uniforme por familia CAByS**: dentro de la familia 93 (servicios de salud), coexisten códigos con `impuesto = 4` y códigos con `impuesto = 13`. No existe regla de prefijo.

Ejemplos verificados:

| Código CAByS | Descripción | `impuesto` |
| :--- | :--- | :--- |
| `9310100000100` | Consulta de médico general | 4 |
| `9310206050807` | Oclusión quirúrgica de la aorta | 4 |
| `9319999000000` | Servicios de salud humana, n.c.p. | 4 |
| `9321000000000` | Servicios de atención de enfermería | 4 |
| `9310300009900` | Servicios adicionales relacionados con intervenciones, n.c.p. | **13** |
| `9112200000000` | Administración pública relacionada con la salud | **13** |
| `7132200000000` | Servicios de seguros de salud | **2** |

El campo `impuesto = 4` en la API es evidencia de que el código tiene tarifa reducida 4%, lo que es consistente con la condición B. Sin embargo, la API no está mencionada explícitamente en el Anexo 1 como fuente de elegibilidad para `TotalIVADevuelto`. La condición A (“servicios médicos”) requiere confirmación de que el criterio oficial es `impuesto = 4` en la API, o si existe una lista explícita de códigos en normativa externa.

#### Ambigüedad normativa menor: IVA bruto vs. neto con exoneración

La Nota 16 dice *«IVA calculado»*, que corresponde al campo `Monto` (IVA bruto, pág. 42). El campo `ImpuestoNeto` (pág. 47) es `Monto − MontoExoneración`. Cuando una línea elegible tiene exoneración, el Anexo 1 no especifica si `Σ IVA(líneas elegibles)` usa `Monto` o `ImpuestoNeto`.

Esta ambigüedad solo se activa cuando una línea de servicio médico tiene exoneración. Para líneas sin exoneración, `Monto = ImpuestoNeto` y no hay diferencia.

**Interacción con AMB-5C-01:** Si se provee `lineasConCABYS` y alguna línea tiene exoneración, AMB-5C-01 ya bloquea el cálculo de categorías. El cálculo de `TotalIVADevuelto` con líneas médicas exoneradas debe bloquearse independientemente por esta ambigüedad.

#### Reutilización de `lineasConCABYS`

El mecanismo `lineasConCABYS` (Incremento 5B) ya provee la asociación `numeroLinea → codigoCABYS` necesaria para verificar la condición A. No se requiere propagar `codigoCABYS` a `LineCalculationResult` ni crear un nuevo campo de entrada para los CAByS.

**Contrato mínimo propuesto** (sin modificar contratos existentes):

```typescript
// Nuevo campo en DocumentSummaryInput
montoPagadoTarjeta?: string | undefined
// Decimal(18,5), > 0.
// Requerido cuando el comprobante tiene líneas elegibles y TipoMedioPago="02".
// Condición 4 en REP (TotalIVADevuelto es Condición 4 en REP).
```

`lineasConCABYS` ya existe y se reutiliza. `montoPagadoTarjeta` es el único campo nuevo necesario.

**Condiciones de activación del cálculo:**
1. `lineasConCABYS` provisto (necesario para verificar condición A).
2. Al menos una línea con `CodigoTarifaIVA = "04"` cuyo CAByS sea servicio médico (condiciones A y B).
3. `montoPagadoTarjeta` provisto (necesario para el caso mixto; en el caso simple puede omitirse si se verifica que es el único medio de pago).
4. Ninguna línea elegible tiene exoneración (mientras la ambigüedad bruto/neto esté sin resolver).

#### Estrategia de catálogo sin llamadas en tiempo de cálculo

El dominio debe permanecer independiente de servicios externos (ADR-001, Decisión 3). La estrategia propuesta:

1. **Catálogo local versionado**: un archivo TypeScript inmutable en `src/domain/catalogs/` con el conjunto de códigos CAByS elegibles, derivado de la API de Hacienda en el momento de construcción del catálogo.
2. **Versión explícita**: el catálogo incluye la fecha de consulta y la versión del Anexo 1 vigente en ese momento.
3. **Actualización controlada**: cuando Hacienda actualice el catálogo CAByS, se regenera el archivo local y se versiona en el repositorio. No hay llamadas HTTP en tiempo de cálculo.
4. **Riesgo de desactualización**: si Hacienda agrega nuevos códigos médicos al catálogo, la calculadora los rechazará hasta que se actualice el catálogo local. Este riesgo es aceptable para un motor de cálculo determinista.

#### Comportamiento del sistema

`TotalIVADevuelto` siempre es `undefined` en la implementación actual. `TotalComprobante` no resta ningún valor por este campo hasta que se implemente.

#### Información requerida para desbloqueo

1. **Confirmación de elegibilidad CAByS**: ¿El criterio oficial para identificar “códigos CAByS de servicios médicos” es `impuesto = 4` en la API `api.hacienda.go.cr/fe/cabys`? ¿O existe una lista explícita en normativa externa (LIVA, RLIVA u otra)?
2. **IVA bruto vs. neto**: cuando una línea elegible tiene exoneración, ¿se usa `Monto` (IVA calculado bruto) o `ImpuestoNeto` (IVA efectivamente cobrado) en `Σ IVA(líneas elegibles)`?

---

### `AMB-08` — Combinación simultánea de Regalía/Bonificación (`CodigoDescuento = "01"/"03"`) e `IVACobradoFabrica = "01"`

- **Estado:** `PENDIENTE` — **BLOQUEADA PREVENTIVAMENTE — pendiente de criterio normativo**.
- **Incremento afectado:** Fase 1.
- **Registrado en:** QA-API-01 (verificación de precedencia DT-03B). Bloqueo implementado en QA-API-01 cierre.

#### Descripción del escenario

Una línea presenta simultáneamente:
- `CodigoDescuento = "01"` (Regalía) o `"03"` (Bonificación) al 100% de `MontoTotal`.
- `IVACobradoFabrica = "01"`.

Ambos mecanismos producen `esAsumidoPorEmisor = true` en `TaxResult`, pero por causas y fórmulas distintas:

| Causa | Regla | Base interna del IVA | Fundamento |
|:---|:---|:---|:---|
| Regalía/Bonificación | R-IVA-05 | `MontoTotal` | Nota 20, pág. 81 |
| IVA cobrado en fábrica | R-ASU-01 | `BaseImponible` editable | Nota 21, pág. 82 |

#### Comportamiento actual del pipeline

En `stage4-iva.ts`, la rama `if (esRegalia)` se evalúa **antes** que `ivaCobradoFabrica === '01'`. Cuando ambas condiciones están presentes, R-IVA-05 toma precedencia y el IVA se calcula sobre `MontoTotal`. El `TaxResult` resultante es indistinguible del producido por R-ASU-01 (ambos tienen `esAsumidoPorEmisor: true`), pero la base de cálculo es `MontoTotal` (no `BaseImponible` editable).

**Este comportamiento ya no es alcanzable en producción.** `NormativeGuard.inspectLine` bloquea la combinación antes de que el pipeline se ejecute.

#### Defecto latente en stage6-exoneracion.ts — CONTENIDO

La guarda:
```typescript
const esRegalia = taxResult.esAsumidoPorEmisor && ivaCobradoFabrica !== '01';
```
Ya no representa un riesgo activo. Con el bloqueo AMB-08 en `NormativeGuard`, la combinación regalía+fábrica nunca llega a `stage6`. El defecto latente queda contenido por dos capas independientes:
1. `NormativeGuard` bloquea la combinación regalía+fábrica (AMB-08) antes del pipeline.
2. `NormativeGuard` bloquea regalía+exoneración (AMB-05 Escenario 4) independientemente.

#### Tensión con la política de AGENTS.md — RESUELTA

AGENTS.md §6 establece: «no ejecutes escenarios CONFLICTIVOS o PENDIENTES como si estuvieran verificados». Con el bloqueo preventivo implementado, la combinación regalía+fábrica es rechazada con `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguityId: 'AMB-08'`). La tensión queda resuelta.

#### Opciones de decisión

| Opción | Descripción | Impacto |
|:---|:---|:---|
| **A — Bloqueo preventivo** | Agregar verificación en `NormativeGuard` para rechazar la combinación | ✅ **Implementado en QA-API-01 cierre.** |
| **B — Excepción temporal documentada** | Mantener el comportamiento anterior (R-IVA-05 toma precedencia) | Descartado. Violaba AGENTS.md §6. |
| **C — Corrección estructural** | Agregar campo `causa` a `TaxResult` para que stage6 distinga correctamente | Pendiente. Requiere incremento dedicado si se desbloquea AMB-08. |

**Decisión actual:** Opción A (bloqueo preventivo). La combinación es rechazada con `422 NORMATIVE_RULE_PENDING_VALIDATION` (`ambiguityId: 'AMB-08'`).

#### Pruebas de caracterización

Ver `tests/unit/application/regalia-fabrica-combinacion.test.ts` (35 pruebas, 7 suites A–F2).

#### Información normativa adicional requerida

Confirmación de Hacienda sobre si una línea puede tener simultáneamente un descuento de regalía/bonificación (`"01"`/`"03"`) e `IVACobradoFabrica = "01"`, y en ese caso cuál mecanismo tiene precedencia para determinar la base interna del IVA.
