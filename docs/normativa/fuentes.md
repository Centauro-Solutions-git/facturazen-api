# Registro y Verificación de Fuentes Normativas y Funcionales

## 1. Fuente Normativa Principal (Autoridad Máxima)

| Atributo | Valor Verificado |
|---|---|
| **Documento** | *Anexos y Estructuras para la Emisión de Comprobantes Electrónicos — Versión 4.4* |
| **Organismo Emisor** | Ministerio de Hacienda de Costa Rica — Dirección General de Tributación (DGT) |
| **URL Oficial** | https://www.hacienda.go.cr/docs/ANEXOS_Y_ESTRUCTURAS_V4.4.pdf |
| **Estado de Acceso** | Accesible (`HTTP 200 OK`) |
| **Fecha y Hora de Consulta** | `2026-11-19T09:43:29-06:00` (`Thu, 19 Nov 2026 15:43:29 GMT`) — verificado nuevamente en auditoría integral pre-integración Incremento 3.2 |
| **Tamaño del Archivo** | `1,243,035 bytes` (99 páginas) |
| **Hash SHA-256** | `6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769` |
| **Encabezado `Last-Modified`** | `Wed, 13 May 2026 15:26:07 GMT` |
| **Encabezado `ETag`** | `"0x8DEB103F45ACD8B"` |
| **Fecha de Portada** | Noviembre 2024 (pág. 1) |
| **Entrada en Vigencia v4.4** | `01/09/2025` para Anexo 1 (pág. 3); deroga versión 4.3 salvo para NC/ND que ajusten comprobantes emitidos durante su vigencia |
| **Última Bitácora Registrada** | **Bitácora de Ajustes al `22/04/2026`** (pág. 3) + **Bitácora 4.4.0** (145 puntos, págs. 4–9) |

### 1.1. Secciones Normativas Auditadas para Fase 1

1. **Control Histórico de Cambios y Bitácoras (págs. 3–13):**
   - Bitácora al `22/04/2026` (pág. 3): aclaración de identificaciones alfanuméricas, teléfono especial, IVA devuelto y nuevos códigos en Notas 9 y 10.
   - Bitácora 4.4.0 (págs. 4–9): ítems 37 al 104 sobre `DetalleServicio`, `LineaDetalle`, `DetalleSurtido`, `Descuento` (Nota 20), `IVACobradoFabrica` (Nota 21), `BaseImponible`, `Impuesto` (Notas 8 y 8.1), `DatosImpuestoEspecifico`, `Exoneracion` (Notas 10.1 y 23), `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto`, `MontoTotalLinea` y `OtrosCargos` (Nota 16).
   - Histórico v4.3 / v4.2 / v4.1 (págs. 10–12): cambio de cálculo de `MontoExoneracion` del `21/05/2020` (pág. 10) e inclusión del código de condición `4 = Inexistente` (pág. 11).
2. **Especificaciones Técnicas Generales (págs. 14–17):**
   - Regla de formato decimal y método de redondeo a 5 decimales según el sexto decimal (`< 5` trunca; `>= 5` incrementa el quinto decimal en una unidad, pág. 14).
   - Tipos de datos (`ComplexType`, `String`, `Integer`, `Decimal`, `DateTime`, `PositiveInteger`, pág. 15).
   - Leyenda de condiciones de campos (`1 = Obligatorio`, `2 = Condicional`, `3 = Opcional`, `4 = Inexistente`, pág. 16).
   - Identificadores de los 7 tipos de comprobante (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`, pág. 16).
   - Niveles de validación (Nivel 1 estructura, Nivel 2 formato, Nivel 3 base de datos Hacienda) y Validaciones Generales (págs. 17).
3. **Datos del Encabezado vinculados a reglas de línea (págs. 18–25):**
   - `CondicionVenta` (pág. 24) y sus restricciones para `FE` (código `12`) y `REP` (códigos `09` y `11`).
4. **Detalle de la Mercancía o Servicio Prestado (págs. 26–49):**
   - Especificación íntegra de `DetalleServicio`, `LineaDetalle`, `DetalleSurtido`, `Descuento`, `SubTotal`, `IVACobradoFabrica`, `BaseImponible`, `Impuesto`, `DatosImpuestoEspecifico`, `Exoneracion`, `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto`, `MontoTotalLinea` y `OtrosCargos`.
5. **Resumen del Comprobante e Información de Referencia (págs. 50–58):**
   - Reglas de `CodigoTipoMoneda`, `TotalDesgloseImpuesto`, `TotalImpuesto`, `TotalImpAsumEmisorFabrica` y efectos de `InformacionReferencia` sobre `NC`, `ND` y `REP`.
6. **Notas sobre el Anexo 1 (págs. 65–83):**
   - **Nota 2 (pág. 65):** Etiquetas y rutas de XML Schema por tipo de comprobante.
   - **Nota 3 (págs. 65–68):** Códigos de tipo de comprobante (`01` FE, `02` ND, `03` NC, `04` TE, `08` FEC, `09` FEE, `10` REP).
   - **Nota 5 (pág. 70):** Condiciones de la venta (`01` a `15` y `99`).
   - **Nota 8 (pág. 71):** Códigos del Impuesto (`01` a `08`, `12` y `99`).
   - **Nota 8.1 (pág. 72):** Tarifas y códigos del IVA (`01` a `11`).
   - **Nota 9 (pág. 73):** Códigos de referencia (`01` a `17` y `99`, incluyendo notas financieras `09`, `10`, `12` y pago `17`).
   - **Nota 10 (pág. 74):** Tipo de documento de referencia (`01` a `20` y `99`).
   - **Nota 10.1 (pág. 75):** Tipo de documento de autorización o exoneración (`01` a `11` y `99`).
   - **Nota 12 (pág. 76):** Tipo de código de producto/servicio (`01` a `04` y `99`).
   - **Nota 13 y 13.1 (pág. 76):** Moneda (`Codigodemoneda_V4.4`).
   - **Nota 15 (págs. 77–80):** Unidades de medida.
   - **Nota 16 (pág. 80):** Tipo de documento de Otros Cargos (`01` a `10` y `99`).
   - **Nota 17 (pág. 80):** Catálogo de bienes y servicios (`CAByS`).
   - **Nota 19 (pág. 81):** Forma farmacéutica.
   - **Nota 20 (pág. 81):** Tipos de descuento (`01` a `09` y `99`).
   - **Nota 21 (pág. 82):** Condición del IVA cobrado a nivel de fábrica (`01` y `02`).
   - **Nota 22 (pág. 82):** Tipo de transacción (`01` a `13`).
   - **Nota 23 (pág. 83):** Nombre de institución o dependencia que emitió la exoneración (`01` a `12` y `99`).

---

## 2. Estado de Acceso a Esquemas XSD y Catálogos Externos

| Recurso | URL / Referencia en Anexo v4.4 | Estado Verificado (`2026-11-19`) | Impacto y Mitigación |
|---|---|---|---|
| **Esquemas XSD v4.4 (Nota 2, pág. 65)** | `https://cdn.comprobanteselectronicos.go.cr/xml-schemas/v4.4/*` | **Bloqueado (`HTTP 403 Forbidden` desde CloudFront/Cloudflare)** | No es posible descargar directamente los `.xsd` desde esa URL pública sin cabeceras/acceso autorizado o copia local. Las reglas de estructura, tipos, escalas y cardinalidades se extraen del Anexo 1 v4.4; se recomienda incorporar los archivos `.xsd` oficiales al repositorio (`schemas/v4.4/`) cuando el equipo los descargue del portal ATV/Hacienda para pruebas contractuales XML. |
| **Catálogo CAByS (Nota 17, pág. 80)** | Publicado por el Banco Central de Costa Rica (BCCR) / Hacienda; copia de desarrollo (~20,500 registros mencionada en reunión) | **Referencia externa** (sin archivo local en `docs/referencias/`) | El núcleo de cálculo recibirá la tarifa explícita o consultará un puerto desacoplado (`CabysRepositoryPort`) alimentado por un snapshot versionado local/base de datos. |
| **Documentos auxiliares de notas** | `Codigodemoneda_V4.4` (Nota 13.1), `Codificacionubicacion_V4.4` (Nota 14), `Código de forma Farmacéutica` (Nota 19) | **Referencias nominales en el PDF** | No afectan la aritmética de Fase 1 (`LineaDetalle`); moneda usa ISO 4217 (`CRC` por defecto). |

---

## 3. Fuentes Funcionales y de Contexto Interno (`docs/referencias/`)

Las siguientes fuentes fueron inspeccionadas íntegramente y se subordinan a la autoridad normativa del Ministerio de Hacienda:

1. **`docs/referencias/FZ30_DOCUMENTO_BASE_ARQUITECTURA_CALCULADORA_TRIBUTARIA.md`**
   - **Rol:** Documento rector de mandato técnico, alcance de fases, decisiones aprobadas por el equipo y restricciones de diseño.
   - **Nivel de prelación:** 2 (Decisiones de contrato interno y arquitectura, siempre subordinadas a Hacienda en lo fiscal).
2. **`docs/referencias/hacienda/fuente-oficial.md`**
   - **Rol:** Directriz de autoridad normativa y protocolo de verificación del enlace oficial.
3. **`docs/referencias/outsystems/CALCULAR LÍNEA DETALLE FACTURACIÓN ELECTRÓNICA - Sheet1.pdf`**
   - **Rol:** Exportación de hoja de cálculo preparada por el encargado de OutSystems con clasificación visual de campos:
     - **Verde:** Entrada requerida en el request hacia el API (`Cantidad`, `PrecioUnitario`, `Tarifa (Impuesto)`, `TarifaExonerada` cuando hay exoneración).
     - **Naranja:** Entrada opcional/condicional en el request (`CAByS`, `MontoDescuento`, `MontoCargo`).
     - **Rojo:** Campos calculados por el servicio (`MontoTotal`, `SubTotal`, `BaseImponible`, `Monto (Impuesto)`, `Monto Exoneracion`, `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto`, `MontoTotalLinea`).
   - **Limitaciones detectadas:** Resume el flujo principal pero omite condiciones por tipo de comprobante, no separa `Codigo` de impuesto, `CodigoTarifaIVA` y `Tarifa`, y no lista los subcampos de entrada de `DatosImpuestoEspecifico` ni `FactorCalculoIVA`.
4. **`docs/referencias/outsystems/Induccion _ Calculadora de impuestos - 2026_11_18 14_31 CST - Notas de Gemini.pdf`**
   - **Rol:** Resumen ejecutivo (págs. 1–5) y transcripción completa (págs. 6–35) de la sesión de inducción técnica entre Eduardo Trejos Navarro y Ricardo Alvarado Carvajal (`18/11/2026`).
   - **Limitaciones detectadas:** El encargado de OutSystems advirtió explícitamente que no domina los escenarios de impuestos específicos ni `ImpuestoAsumidoEmisorFabrica` (`00:23:45`–`00:26:01`) y que en OutSystems el código de descuento se maneja como un único campo en lugar del arreglo de hasta 5 elementos (`00:10:40`, `00:35:39`). Asimismo, sugirió ignorar el tipo de documento en la calculadora (`00:45:08`), sugerencia que fue **descartada** por decisión arquitectónica en favor de exigir `tipoDocumento` como parámetro obligatorio.
5. **`docs/referencias/outsystems/Convesacion con Gemini sobree calculo de impuestos - parte 1.png` a `parte 5.png`**
   - **Rol:** Capturas de una consulta previa a un Gem personalizado sobre los cálculos de `LineaDetalle` en v4.4.
   - **Limitaciones detectadas:** Contiene recortes visuales en el borde derecho de tres fórmulas (`BaseImponible` en `parte 2.png`, `MontoExoneracion` en `parte 4.png` e `ImpuestoNeto` en `parte 5.png`) y no constituye fuente normativa primaria.
6. **`docs/referencias/Análisis de Eficiencia y Uso de Tokens en Migración V2.pdf`**
   - **Rol:** Guía operativa interna para preservar la eficiencia de caché de contexto y evitar lecturas redundantes.

---

## 4. Orden de Prelación Aplicado en esta Auditoría

1. **Nivel 1 (Normativo):** *Anexos y Estructuras v4.4* del Ministerio de Hacienda (págs. 1–99 y Notas 1–23).
2. **Nivel 2 (Decisiones de Equipo / Contrato API):** Directrices aprobadas en `FZ30_DOCUMENTO_BASE_ARQUITECTURA_CALCULADORA_TRIBUTARIA.md`.
3. **Nivel 3 (Referencia Funcional):** Tabla coloreada del Excel de OutSystems (`Sheet1.pdf`).
4. **Nivel 4 (Contexto Oral / Secundario):** Transcripción de reunión de inducción y capturas previas de conversación con Gemini.
