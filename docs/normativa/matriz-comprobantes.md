# Matriz Normativa por Tipo de Comprobante Electrónico (`v4.4`)

Esta matriz establece las condiciones exactas de cada nodo y campo de `LineaDetalle` (y nodos relacionados) para los **siete tipos de comprobantes electrónicos** definidos por el Ministerio de Hacienda de Costa Rica en el **Anexo 1 v4.4 (págs. 16, 24, 26–49, 57–58 y Notas 2, 3, 5, 9, 10)**.

## 1. Catálogo de Comprobantes Soportados en el Contrato

| Código API (`tipoDocumento`) | Código Hacienda (Nota 3, pág. 66) | Nombre Oficial | XML Schema Raíz (Nota 2, pág. 65) | Propósito Tributario Principal |
|---|---|---|---|---|
| `FE` | `01` | Factura Electrónica | `FacturaElectronica` | Venta general de bienes o servicios con receptor identificado. |
| `ND` | `02` | Nota de Débito Electrónica | `NotaDebitoElectronica` | Ajuste que incrementa el monto o anula una `NC` previa (exige `InformacionReferencia`). |
| `NC` | `03` | Nota de Crédito Electrónica | `NotaCreditoElectronica` | Ajuste que disminuye el monto o anula un comprobante previo (exige `InformacionReferencia`). |
| `TE` | `04` | Tiquete Electrónico | `TiqueteElectronico` | Venta a consumidor final en punto de venta (receptor opcional). |
| `FEC` | `08` | Factura Electrónica de Compra | `FacturaElectronicaCompra` | Emitida por el comprador (receptor) al adquirir de no contribuyentes (`06`) o extranjeros no domiciliados (`05`) (exige `InformacionReferencia`). |
| `FEE` | `09` | Factura Electrónica de Exportación | `FacturaElectronicaExportacion` | Exportación de bienes o servicios fuera de Costa Rica. |
| `REP` | `10` | Recibo Electrónico de Pago | `ReciboElectronicoPago` | Registro de pago sobre facturas a crédito al Estado (`CondicionVenta="09"`) o crédito IVA hasta 90 días Art. 27 LIVA (`CondicionVenta="11"`) (exige `InformacionReferencia`). |

---

## 2. Leyenda Oficial de Condiciones y Regla de Serialización

- **`1` — Obligatorio:** El nodo debe existir siempre en el comprobante XML (cuando su nodo padre exista).
- **`2` — Condicional:** El nodo pasa a ser obligatorio únicamente cuando se cumple la condición normativa definida para él; si no aplica, la etiqueta XML no debe emitirse.
- **`3` — Opcional:** Puede incluirse a discreción del emisor.
- **`4` — Inexistente (Prohibido):** La etiqueta XML **no existe en el esquema de ese comprobante**. Su inclusión en la entrada provoca rechazo (`422 FIELD_FORBIDDEN_FOR_DOCUMENT_TYPE`) y en la respuesta JSON **la propiedad se omite por completo** (no se serializa como `null`, para evitar que un generador XML produzca etiquetas vacías o `xsi:nil`).

---

## 3. Matriz Completa Campo × Tipo de Comprobante (Págs. 24, 26–49 y 57–58)

| Etiqueta XML Hacienda | Pág. | `FE` | `FEE` | `FEC` | `TE` | `NC` | `ND` | `REP` | Reglas y Restricciones Específicas por Comprobante |
|---|---|---|---|---|---|---|---|---|---|
| **`CondicionVenta`** *(Encabezado)* | 24 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Nota 5 (pág. 70).<br>• En **`FE`**: único comprobante que admite el código `"12"` (*Venta de Mercancía No Nacionalizada*). También admite `"08"` (*Servicios prestados al Estado*) y `"10"` (*Venta a crédito en IVA hasta 90 días*).<br>• En **`FEC`**: único comprobante que admite el código `"13"` (*Venta Bienes Usados No Contribuyente*, nota 24 pág. 70).<br>• En **`REP`**: **únicamente se permiten los códigos `"09"` y `"11"`** (pág. 24). Cualquier otro código (incluidos `"08"` y `"10"`, que pertenecen a la factura original) se rechaza. |
| **`DetalleServicio`** | 26 | `2` | `1` | `1` | `2` | `2` | `2` | `1` | **Excepción de comprobante sin líneas de detalle:** En `FE, TE, NC, ND` tiene condición `2` porque no es obligatorio usar `DetalleServicio` **únicamente** cuando se utiliza el nodo `OtrosCargos` con los códigos `"04"` (*Cobro de un tercero*), `"08"` (*Depósitos de Garantía*), `"09"` (*Multas o Penalizaciones*) o `"10"` (*Intereses Moratorios*) de la Nota 16 y no se cuenta con una línea de servicio o producto (págs. 26 y 47). En `FEE, FEC, REP` es siempre `1`. |
| `> LineaDetalle {1,1000}` | 26 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | De 1 a 1000 líneas cuando `DetalleServicio` está presente. |
| `> > NumeroLinea` | 26 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Entero positivo `1..1000`. |
| `> > PartidaArancelaria` | 26 | `4` | `2` | `4` | `4` | `2` | `2` | `4` | Obligatorio (`12` dígitos) en `FEE` y `NC/ND` que modifiquen una `FEE` cuando el primer dígito de `CodigoCABYS` sea `0, 1, 2, 3, 4` (bienes). **Prohibido (`4`) en `FE, FEC, TE, REP`**. |
| `> > CodigoCABYS` | 26 | `1` | `1` | `1` | `1` | `2` | `2` | `4` | Obligatorio (`1`) en `FE, FEE, FEC, TE`. En `NC, ND` es `2` (no obligatorio si el documento de referencia fue emitido antes del `01/12/2020` o si es NC/ND financiera códigos `"09"` o `"10"` de Nota 9). **Prohibido (`4`) en `REP`**. |
| `> > CodigoComercial {0,5}` | 27 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Obligatorio si se usa CAByS de surtidos (`Tipo="03"` SKU/GTIN). **Prohibido (`4`) en `REP`**. |
| `> > > Tipo` | 27 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | Nota 12. Prohibido en `REP`. |
| `> > > Codigo` | 27 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | `String(20)`. Prohibido en `REP`. |
| `> > Cantidad` | 27 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | `Decimal(16,3) > 0`. Obligatorio en todos **excepto `REP`, donde es `4` (Inexistente)**. |
| `> > UnidadMedida` | 27 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | Nota 15. Obligatorio en todos **excepto `REP` (`4`)**. |
| `> > TipoTransaccion` | 28 | `2` | `2` | `2` | `4` | `2` | `2` | `4` | Nota 22 (`01..13`). **Prohibido (`4`) en `TE` y `REP`**. |
| `> > UnidadMedidaComercial` | 28 | `3` | `3` | `3` | `3` | `3` | `3` | `4` | Opcional (`3`), salvo en **`REP` (`4`)**. |
| `> > Detalle` | 28 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | `String(3..200)`. En `REP` detalla el pago al comprobante original, indicando al menos el número de cuota. |
| `> > NumeroVINoSerie {1,1000}` | 28 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Obligatorio si CAByS corresponde a medio de transporte. Prohibido en `REP`. |
| `> > RegistroMedicamento` | 28 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Obligatorio si CAByS corresponde a medicamento. Prohibido en `REP`. |
| `> > FormaFarmaceutica` | 29 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Nota 19. Obligatorio si CAByS corresponde a medicamento. Prohibido en `REP`. |
| `> > DetalleSurtido` | 29 | `2` | `2` | `4` | `2` | `2` | `2` | `4` | **Prohibido (`4`) en `FEC` y `REP`**. (Excluido en Fase 1). |
| `> > PrecioUnitario` | 35 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | `Decimal(18,5) > 0`. Obligatorio en todos **excepto `REP`, donde es `4` (Inexistente)**. |
| `> > MontoTotal` | 35 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Obligatorio en los 7 comprobantes. En `FE..ND` $= \text{Cantidad} \times \text{PrecioUnitario}$. En `REP` es el monto a pagar sobre el bien/servicio sin incluir impuestos. |
| `> > Descuento {0,5}` | 35 | `3` | `3` | `3` | `3` | `2` | `2` | `4` | Opcional en `FE, FEE, FEC, TE`. Condicional en `NC, ND` (no se requiere cuando en `InformacionReferencia` tienen código `"09"` o `"10"` de Nota 9 "Financieras"). **Prohibido (`4`) en `REP`**. |
| `> > > MontoDescuento` | 35 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | Obligatorio dentro de cada `Descuento`. Prohibido en `REP`. |
| `> > > CodigoDescuento` | 36 | `1` | `1` | `1` | `1` | `1` | `1` | `4` | Nota 20. Obligatorio dentro de cada `Descuento`. Prohibido en `REP`. |
| `> > > CodigoDescuentoOTRO` | 36 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Obligatorio si `CodigoDescuento == "99"`. Prohibido en `REP`. |
| `> > > NaturalezaDescuento` | 36 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Obligatorio si `CodigoDescuento == "99"`. Prohibido en `REP`. |
| `> > SubTotal` | 36 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Obligatorio en los 7 comprobantes. En `FE..ND` $= \text{MontoTotal} - \sum \text{MontoDescuento}$. En `REP` es editable (monto del pago a registrar para el cálculo del IVA respectivo). |
| `> > IVACobradoFabrica` | 36 | `2` | `4` | `4` | `2` | `2` | `2` | `4` | Nota 21 (`"01"` o `"02"`). Permitido solo en `FE, TE, NC, ND`. **Prohibido (`4`) en `FEE, FEC, REP`**. |
| `> > BaseImponible` | 37 | `1` | `4` | `1` | `1` | `1` | `1` | `4` | Obligatorio cuando hay impuesto en `FE, FEC, TE, NC, ND`. **Prohibido (`4`) en `FEE` y `REP`**. |
| `> > Impuesto {1,1000}` | 37 | `1` | `1` | `1` | `1` | `1` | `1` | `2` | Obligatorio (`1`) en `FE, FEE, FEC, TE, NC, ND`. Condicional (`2`) en `REP`. |
| `> > > Codigo` | 37 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Nota 8 (`01..08`, `12`, `99`). Obligatorio dentro de `Impuesto`. |
| `> > > CodigoImpuestoOTRO` | 38 | `2` | `2` | `2` | `2` | `2` | `2` | `2` | Obligatorio si `Codigo == "99"`. |
| `> > > CodigoTarifaIVA` | 38 | `2` | `2` | `2` | `2` | `2` | `2` | `2` | Nota 8.1 (`01..11`). Obligatorio si `Impuesto > Codigo` es `"01"` o `"07"`.<br>• Códigos `"05"` y `"06"` son de uso exclusivo en `NC` y `ND` (`VERIFICADA`).<br>• Código `"07"` está prohibido en `FE, FEE, FEC, TE, REP` y es `CONFLICTIVA` en `NC/ND` (`AMB-03`). |
| `> > > Tarifa` | 38 | `2` | `2` | `2` | `2` | `2` | `2` | `2` | `Decimal(4,2)`. Obligatorio cuando el código de impuesto es tarifario (`01, 02, 07, 12, 99`). |
| `> > > FactorCalculoIVA` | 39 | `2` | `2` | `2` | `2` | `2` | `2` | `2` | `Decimal(5,4)`. Obligatorio si `Codigo == "08"` (Bienes Usados). |
| `> > > DatosImpuestoEspecifico` | 39 | `2` | `4` | `4` | `2` | `2` | `2` | `4` | Obligatorio para códigos `03, 04, 05, 06` en `FE, TE, NC, ND`. **Prohibido (`4`) en `FEE, FEC, REP`**. |
| `> > > > CantidadUnidadMedida` | 39 | `1` | `4` | `4` | `1` | `1` | `1` | `4` | Obligatorio para códigos `03, 04, 05, 06`. Prohibido en `FEE, FEC, REP`. |
| `> > > > Porcentaje` | 40 | `2` | `4` | `4` | `2` | `2` | `2` | `4` | Obligatorio para código `04`. Prohibido en `FEE, FEC, REP`. |
| `> > > > Proporcion` | 40 | `2` | `4` | `4` | `2` | `2` | `2` | `4` | Calculado para código `04`. Prohibido en `FEE, FEC, REP`. |
| `> > > > VolumenUnidadConsumo` | 41 | `2` | `4` | `4` | `2` | `2` | `2` | `4` | Obligatorio para código `05`. Prohibido en `FEE, FEC, REP`. |
| `> > > > ImpuestoUnidad` | 41 | `1` | `4` | `4` | `1` | `1` | `1` | `4` | Obligatorio para códigos `03, 04, 05, 06`. Prohibido en `FEE, FEC, REP`. |
| `> > > Monto` | 42 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Obligatorio dentro de cada nodo `Impuesto`. |
| `> > > MontoExportacion` | 44 | `4` | `2` | `4` | `4` | `2` | `2` | `4` | Solo permitido en `FEE` y `NC/ND` asociadas. **Prohibido (`4`) en `FE, FEC, TE, REP`**. |
| `> > > Exoneracion` | 44 | `2` | `4` | `2` | `2` | `2` | `2` | `4` | Condicional en `FE, FEC, TE, NC, ND`. **Prohibido (`4`) en `FEE` y `REP`**. |
| `> > > > TarifaExonerada` | 45 | `1` | `4` | `1` | `1` | `1` | `1` | `4` | Obligatorio dentro de `Exoneracion`. Prohibido en `FEE` y `REP`. |
| `> > > > MontoExoneracion` | 46 | `1` | `4` | `1` | `1` | `1` | `1` | `4` | Obligatorio dentro de `Exoneracion`. Prohibido en `FEE` y `REP`. |
| `> > ImpuestoAsumidoEmisorFabrica` | 46 | `1` | `4` | `4` | `1` | `2` | `2` | `4` | **Obligatorio (`1`) en `FE` y `TE`** (se emite `"0.00000"` si no aplica). **Condicional (`2`) en `NC` y `ND`** (solo se emite cuando es `> 0` o aplica al ajuste). **Prohibido (`4`) en `FEE, FEC, REP`**. |
| `> > ImpuestoNeto` | 47 | `1` | `4` | `1` | `1` | `1` | `1` | `1` | Obligatorio (`1`) en `FE, FEC, TE, NC, ND, REP`. **Prohibido (`4`) en `FEE`**. |
| `> > MontoTotalLinea` | 47 | `1` | `1` | `1` | `1` | `1` | `1` | `1` | Obligatorio (`1`) en los 7 comprobantes. |
| **`OtrosCargos {0,15}`** | 47 | `2` | `2` | `2` | `2` | `2` | `2` | `4` | Nodo a nivel de comprobante. **Prohibido (`4`) en `REP`**. |
| **`InformacionReferencia {0,10}`** | 57 | `2` | `3` | `1` | `3` | `1` | `1` | `1` | Obligatorio (`1`) en `FEC, NC, ND, REP`; condicional (`2`) en `FE` (cuando `TipoDocumentoEX == "11"`); opcional (`3`) en `FEE, TE`. |

---

## 4. Detalle Normativo del Recibo Electrónico de Pago (`REP`)

Para evitar cualquier ambigüedad funcional o estructural, el tratamiento del `REP` cumple estrictamente tres niveles normativos:

1. **Condición de venta propia del `REP` vs Factura Original (Anexo 1, pág. 24 y Nota 5, pág. 70):**
   - **En la Factura Electrónica (`FE`) original a crédito:** Se emitió con `CondicionVenta = "08"` (*Servicios prestados al Estado*, Nota 5 nota 19) o `CondicionVenta = "10"` (*Venta a crédito en IVA hasta 90 días, Artículo 27 LIVA*, Nota 5 nota 21).
   - **En el `REP` que registra el pago:** El campo `CondicionVenta` del `REP` **solo admite `"09"`** (*Pago de servicios prestado al Estado*, que cancela una `FE` original con `"08"`, Nota 5 nota 20) **o `"11"`** (*Pago de venta a crédito en IVA hasta 90 días*, que cancela una `FE` original con `"10"`, Nota 5 nota 22). La calculadora rechaza cualquier `REP` que envíe `condicionVenta` distinto de `"09"` o `"11"`.
2. **Campos de `InformacionReferencia` requeridos en el `REP` (Anexo 1, págs. 57–58, Nota 9 pág. 73 y Nota 10 pág. 74):**
   - `TipoDocIR`: Solo admite `"01"`, `"04"`, `"07"`, `"08"`, `"10"` o `"20"` de la Nota 10.
   - `Numero`: Clave numérica de 50 dígitos del comprobante que se paga.
   - `FechaEmisionIR`: Fecha de emisión del comprobante referenciado.
   - `Codigo`: Código `"17"` de la Nota 9 (*Pago a comprobante electrónico*, de uso exclusivo del `REP`, nota al pie 35 pág. 73).
3. **Estructura y cálculo de `LineaDetalle` en el `REP`:**
   - **Campos prohibidos (`4`, omitidos en JSON y XML):** `CodigoCABYS`, `CodigoComercial`, `Cantidad`, `UnidadMedida`, `TipoTransaccion`, `UnidadMedidaComercial`, `NumeroVINoSerie`, `RegistroMedicamento`, `FormaFarmaceutica`, `DetalleSurtido`, `PrecioUnitario`, `Descuento`, `IVACobradoFabrica`, `BaseImponible`, `DatosImpuestoEspecifico`, `MontoExportacion`, `Exoneracion`, `ImpuestoAsumidoEmisorFabrica`.
   - **Campos activos y fórmulas:**
     - `MontoTotal` (`1`) y `SubTotal` (`1`): Reciben el monto del abono sin impuestos (`> 0`, `MontoTotal = SubTotal`).
     - `Impuesto > Monto` (`1` dentro de `Impuesto`): $\text{round}_5(\text{SubTotal} \times (\text{Tarifa} / 100))$ (pág. 42).
     - `ImpuestoNeto` (`1`): $\sum \text{Monto}$ (pág. 47).
     - `MontoTotalLinea` (`1`): $\text{SubTotal} + \text{ImpuestoNeto}$ (pág. 47).
