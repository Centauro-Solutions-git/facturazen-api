# FACTURA ZEN 3.0 — Documento rector para iniciar la arquitectura del servicio de cálculo tributario

**Versión del documento:** 1.0  
**Fecha de preparación:** 19 de noviembre de 2026  
**Estado:** Requisitos de inicio y decisiones de equipo; las reglas fiscales están sujetas a la verificación normativa indicada en este documento.  
**Objetivo:** proporcionar a Gemini un contexto autosuficiente para la auditoría normativa y la propuesta de arquitectura, **antes de generar código**.

## 1. Mandato

Diseñar un servicio independiente, robusto, determinista, mantenible, auditable y ampliamente testeable de cálculo tributario para **Factura Zen 3.0**, sustituyendo la lógica actual de OutSystems. La primera fase debe resolver los cálculos de las **líneas de detalle**, incluidos los montos intermedios que condicionan los impuestos. La segunda fase podrá consolidar los **totales/resumen del comprobante** una vez validada la primera.

La exactitud tributaria tiene prioridad sobre la velocidad de implementación. Un resultado aparentemente válido pero no sustentado puede ocasionar rechazos o errores de facturación.

**Principio irrevocable:** la documentación oficial vigente del Ministerio de Hacienda de Costa Rica tiene la última palabra sobre requisitos tributarios, cálculos, validaciones, condiciones, excepciones y representación XML. El Excel y las conversaciones con el desarrollador de OutSystems son insumos funcionales fundamentales, **no sustitutos normativos**.

## 2. Fuentes y jerarquía de autoridad

### 2.1. Fuente normativa principal — obligatoria

**Anexos y Estructuras para la Emisión de Comprobantes Electrónicos, versión 4.4:**  
https://www.hacienda.go.cr/docs/ANEXOS_Y_ESTRUCTURAS_V4.4.pdf

Al preparar este documento, la URL oficial servía un PDF de **99 páginas**, cuya página 3 mostraba una **bitácora de ajustes al 22/04/2026**. Esto es una constatación puntual; Gemini **deberá volver a consultarla**, registrar fecha/hora de consulta, versión, bitácora y hash SHA-256 si puede descargar el archivo. No asuma que una URL invariable implica contenido invariable.

Secciones prioritarias para análisis: **detalle de mercancías y servicios (págs. 26–49)**; reglas generales de decimales y redondeo (pág. 14); condiciones por comprobante en las tablas; notas aplicables a impuestos, tarifas, descuentos, exoneraciones e impuestos específicos; y esquemas XSD oficiales vigentes. Consultar el documento completo cuando una condición dependa de notas o encabezados ajenos a esas páginas.

Las reglas derivadas de notas, leyes o catálogos externos deberán señalar su **fuente oficial específica** y vigencia. No se debe consultar Hacienda en cada request ni promover automáticamente a producción una versión recién detectada: los cambios se revisan, prueban, versionan y despliegan con aprobación.

### 2.2. Análisis funcional del sistema existente — obligatorio

1. `CALCULAR LÍNEA DETALLE FACTURACIÓN ELECTRÓNICA - Sheet1.pdf` — Excel exportado a PDF y preparado por el responsable de OutSystems.
2. `Convesacion con Gemini sobree calculo de impuestos - parte 1.png` a `parte 5.png` — explicación generada previamente con Gemini, que debe auditarse contra Hacienda.
3. `Induccion _ Calculadora de impuestos - 2026_11_18 14_31 CST - Notas de Gemini.pdf` — resumen y transcripción de la reunión con el desarrollador de OutSystems; distinguir acuerdos, opiniones, conocimiento del sistema actual, dudas y posibles errores de transcripción.
4. `Análisis de Eficiencia y Uso de Tokens en Migración V2.pdf` — directrices internas para gestionar el contexto y consumo de tokens; no es una fuente tributaria.

**Prelación:** (1) Hacienda, XSD y normativa oficial aplicable; (2) decisiones explícitas del equipo sobre nuestra propia API y alcance, siempre subordinadas a Hacienda; (3) Excel de OutSystems; (4) transcripción, capturas y explicaciones anteriores. Si hay discrepancia, documentarla y aplicar la normativa cuando sea clara. Si no puede resolverse con fuentes oficiales, marcarla como **PENDIENTE DE VALIDACIÓN**, sin inventar cálculos.

## 3. Decisiones funcionales y técnicas ya aprobadas

- **Runtime y lenguaje:** Node.js compatible con AWS Lambda y **TypeScript en modo estricto**. No proponer Go como implementación base: el equipo no tiene experiencia en Go.
- **Despliegue previsto:** AWS Lambda, consumida mediante AWS API Gateway. Mantener el dominio matemático desacoplado del handler y del proveedor cloud.
- **Campo de entrada obligatorio, sin excepción contractual:** `tipoDocumento` con exactamente uno de los valores `FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`. El campo pertenece al **contrato de nuestra API** y se utiliza para seleccionar y validar las reglas aplicables; no afirmar que Hacienda exige literalmente ese campo en nuestra API interna.
- **Soporte multidocumento:** diseñar una matriz de reglas/campos/errores por los siete tipos y no tratar REP como una FE convencional. No declarar un tipo como soportado íntegramente hasta probarlo.
- **Ámbito de la primera entrega:** cálculo de línea(s) de detalle con descuentos, subtotal, base imponible, impuestos por código, exoneraciones, impuestos asumidos o cobrados a nivel de fábrica, impuesto neto y total de línea, según corresponda.
- **Ámbito de la segunda fase:** resumen y totales del comprobante; lógica cambiaria completa. Mantener puntos de extensión, no desarrollar prematuramente.
- **Postergados inicialmente:** surtidos/combos y otros cargos. Sin embargo, sus restricciones deben constar en el diseño y las solicitudes que requieran el cálculo aún no soportado deben fallar **explícitamente**; no descartar los datos ni generar montos engañosos.
- **Moneda:** las notas de la reunión proponen CRC como valor por defecto; cálculo de línea agnóstico a conversión. Validar que esta decisión de contrato sea adecuada; no convertir monedas en el núcleo de la fase 1.
- **CAByS:** si existe una tarifa explícita válida, el negocio propone darle prioridad; si falta y se recibe CAByS, **podrá** consultarse una fuente versionada para obtener una tarifa de referencia y comprobar su aplicabilidad. No inferir automáticamente una obligación fiscal del catálogo ni sobrescribir silenciosamente la tarifa del cliente. Si no puede determinarse una tarifa exigida, fallar de forma trazable.
- **Motor de reglas:** NOOLS es una idea inicial, **no un requisito**. Preferir una solución mantenible basada en lógica tipada, estrategias/funciones puras y tablas de decisión solo si su análisis del dominio lo justifica. No usar un motor externo sin un ADR con evaluación de compatibilidad, mantenimiento y determinismo.
- **Decimales:** jamás usar `number` con punto flotante binario para representar o calcular dinero. Seleccionar y demostrar una biblioteca decimal (por ejemplo `decimal.js`) conforme a los límites, escalas y redondeos **de cada campo** en la norma. Serializar los importes como cadenas en JSON.
- **Idioma:** documentación, explicaciones y comentarios en español latinoamericano profesional; preservar denominaciones/códigos tributarios y nombres oficiales para asegurar trazabilidad.

## 4. Contrato de entrada: requisitos que no se pueden omitir

### 4.1. Cabecera de la solicitud

Obligatorio: `tipoDocumento` (`FE | FEE | FEC | TE | NC | ND | REP`). Debe validarse **antes** de calcular. También deben proporcionarse las líneas/datos necesarios para la operación solicitada, sujetos a las reglas por documento. `moneda` será configurable, con CRC como propuesta inicial. Identificadores de correlación y versión de reglas son recomendaciones de arquitectura, no exigencias tributarias confirmadas.

El servicio debe poder recalcular a partir de los datos vigentes cuando el frontend modifica una entrada. Evaluar si resulta mejor exponer cálculo por línea, cálculo por lote o ambos; **no convertir el máximo del XML (hasta 1.000 líneas según la reunión y el anexo) automáticamente en una promesa de rendimiento o payload sin benchmarking**.

### 4.2. Clasificación **visual** del Excel de OutSystems

**Verde: requeridos según el Excel.** `Cantidad`, `PrecioUnitario`, `Tarifa (Impuesto)`, `TarifaExonerada` (esta última solo si existe exoneración). La obligatoriedad fiscal real y excepciones dependen del tipo de documento, código y contexto; no hacerlas globales por el color.

**Naranja: opcionales/condicionales según el Excel.** `CAByS`, `MontoDescuento`, `MontoCargo`. Atención: **`MontoDescuento` figura en naranja**, no en rojo. Si el frontend envía un monto de descuento, validarlo y utilizarlo según Hacienda. Si se diseña un modo de descuento por porcentaje, justificarlo como transformación propia del API y definir cómo se deriva y redondea el importe.

**Rojo: cálculos/resultados marcados por el Excel.** `MontoTotal`, `SubTotal`, `BaseImponible`, `Monto (Impuesto)`, `MontoExoneracion`, `ImpuestoAsumidoEmisorFabrica`, `ImpuestoNeto`, `MontoTotalLinea` y los datos intermedios correspondientes. Retornar los resultados aplicables; no fabricar campos prohibidos o inexistentes para un documento.

**Excepciones:** ciertos campos normalmente calculados pueden ser editables o recibirse bajo condiciones reguladas (por ejemplo, algunos escenarios REP y BaseImponible). La matriz normativa debe identificarlo campo por campo.

**Campos adicionales:** el Excel es un resumen, no contiene todos los datos necesarios para códigos especiales. Gemini debe extraer del anexo los códigos, subnodos, unidades, factores, porcentajes, fechas/identificadores de exoneración y demás parámetros **condicionalmente necesarios**. Diferenciar `codigoImpuesto`, `codigoTarifaIVA` y `tarifa`; conservar ceros a la izquierda usando cadenas.

## 5. Comprobantes y condiciones normativas

| Código contractual | Descripción |
|---|---|
| FE | Factura Electrónica |
| FEE | Factura Electrónica de Exportación |
| FEC | Factura Electrónica de Compra |
| TE | Tiquete Electrónico |
| NC | Nota de Crédito |
| ND | Nota de Débito |
| REP | Recibo Electrónico de Pago |

Construir una **matriz por campo × tipo de comprobante**, interpretando **correctamente la leyenda de condiciones del anexo** y sus notas. No asumir que todos admiten descuentos, precio unitario, exoneraciones, base imponible editable o estructuras equivalentes. REP contiene reglas y cardinalidades especiales. Considerar, sin implementarlas precipitadamente, notas de crédito/débito contra documentos emitidos bajo versiones previas.

## 6. Grafo de cálculo y escenarios que deben auditarse

Este orden es **orientativo y debe contrastarse contra el anexo para cada escenario**:

1. Cantidad, precio y datos de impuestos/descuentos: validar entrada y tipo de documento.
2. `MontoTotal`: en general cantidad × precio unitario; revisar excepción REP y surtidos.
3. `MontoDescuento` / descuentos acumulados: hasta cinco nodos, códigos especiales, base remanente; no asumir fórmula porcentual universal.
4. `SubTotal`: considerar descuentos y excepciones REP/surtidos.
5. Impuestos específicos que alimentan `BaseImponible`: verificar los códigos 02, 04, 05 y 12 y su calculabilidad por unidades/tarifas.
6. `BaseImponible`: validar fórmulas y casos en que puede editarse.
7. IVA general o especial y demás `Monto` por impuesto; controlar correctamente códigos 01, 07, 08 y regímenes especiales.
8. `MontoExoneracion`: aplicar la base, tarifa, límites y autorización que determine Hacienda.
9. `ImpuestoAsumidoEmisorFabrica`: casos de regalías, bonificaciones, IVA a nivel de fábrica e impuestos específicos.
10. `ImpuestoNeto`: **atención a precedencia y exclusiones entre exoneración y montos asumidos; no restar dos veces**.
11. `MontoTotalLinea`: calcular bajo la fórmula y excepciones vigentes.

Escenarios mínimos a rastrear: IVA general, tarifas reducidas/exentas, regalías y bonificaciones, descuentos encadenados, múltiples impuestos por línea, impuestos específicos (combustibles, bebidas, jabones, tabaco, cemento), IVA cálculo especial, bienes usados, IVA cobrado en fábrica, exoneraciones parciales y totales, REP y NC/ND.

**Advertencias de fuentes:** el encargado de OutSystems expresó incertidumbre en la reunión sobre algunos impuestos especiales y `ImpuestoAsumidoEmisorFabrica`. El resumen/Excel simplifica escenarios. Por ello, **no transformar fórmulas ilustrativas ni explicaciones orales en reglas definitivas** sin verificar todas las condiciones oficiales. La descripción oficial del campo `ImpuestoNeto` distingue descontar exoneración **o** impuestos asumidos cuando corresponda: exige análisis por escenario, no una resta genérica de todos los conceptos.

## 7. Precisión, validación y errores

- Extraer **por campo** formato, rango, escala, cardinalidad, valor cero/positivo y obligación condicional del documento oficial, en vez de suponer que todos son `Decimal 18,5`.
- Validar con pruebas de frontera la regla de redondeo, especialmente el punto exacto donde debe aplicarse (operaciones intermedias vs resultados finales) y su conformidad con los XSD y Hacienda.
- Ser determinista: mismas entradas, misma versión de reglas y mismos catálogos deben producir iguales salidas.
- Los escenarios no soportados y los datos insuficientes deben devolver errores estructurados; nunca totales parciales presentados como fiscalmente válidos.
- Evaluar si conviene un `modo=PREVIEW` explícitamente no emitible para el frontend y un `modo=STRICT` para validación final. **Es una propuesta a decidir**, no un requisito normativo existente.
- Diseñar contratos con errores de campo, código estable, regla aplicada, explicación y versionado de catálogo/reglas.

## 8. Arquitectura solicitada a Gemini

La **arquitectura debe surgir de la matriz normativa**, no al revés. Producir al menos:

1. **Mapa de capacidades y límites** de fase 1 y fase 2.
2. **Diagrama de contexto y componentes**: API Gateway → Lambda (adaptador) → aplicación/orquestación → dominio de reglas → cálculo decimal; proveedores externos desacoplados.
3. **Modelo de dominio** y value objects de códigos, tarifas, cantidades y montos.
4. **Mecanismo de selección de reglas** por tipoDocumento, impuesto, descuento, condición, vigencia y otras variables normativas (con prioridad y resolución de conflictos explícitas).
5. **Grafo de dependencias** / orden de cálculo, incluyendo casos especiales y detección de dependencias circulares.
6. **Contrato OpenAPI 3.1 preliminar** con campos estrictamente requeridos, condicionales, errores y respuesta desglosada; ejemplos marcados como ilustrativos hasta validación.
7. **Matriz de mapeo JSON ↔ XML** oficial, campos calculados y restricciones por documento.
8. **Persistencia/catálogo CAByS**: fuente, versión, fechas de vigencia, política de actualización, cache y fallback; no hacer una llamada remota por impuesto.
9. **Trazabilidad normativa**: `ruleId`, fuente oficial, ubicación exacta, versión, vigencia, entradas, cálculo, pruebas y salida.
10. **Arquitectura de calidad y seguridad**: TypeScript strict, ESLint/Prettier, validación runtime, excepciones, logging seguro, AWS Lambda Powertools si se justifica, IAM mínimo, CI/CD, control de dependencias, despliegue reversible.
11. **Plan de pruebas**: unitarias, propiedades e invariantes, regresiones contra OutSystems como referencia imperfecta, casos oficiales, contratos XSD, benchmarks en Lambda y pruebas de concurrencia.
12. **ADRs** para decisiones con trade-offs: Node.js + TypeScript ya aprobado; biblioteca decimal; motor de reglas interno/externo; opciones de interfaz; versión de normas; almacenamiento CAByS.

Proponer módulos y estructura de carpetas solo después de justificar responsabilidades, dependencias y casos reales. Evitar clases gigantes, condicionales monolíticos y estado mutable compartido entre invocaciones Lambda.

## 9. Resultado esperado de la etapa inicial: no generar código todavía

Gemini debe entregar, **en orden**:

1. **Registro de fuentes verificadas**, fecha, versión, acceso al PDF y XSD, cambios y limitaciones.
2. **Inventario de requisitos** con fuente (normativo, Excel, reunión o decisión interna).
3. **Matriz de campos e inputs/outputs** por los siete documentos; coloreado original del Excel en una columna y obligatoriedad normativa real en otra.
4. **Catálogo de reglas** con IDs, condiciones, fórmulas, dependencia, escala/redondeo, evidencia y estado (`VERIFICADA`, `INFERIDA`, `CONFLICTIVA`, `PENDIENTE`).
5. **Mapa de cálculos y escenarios** identificando dependencias, casos especiales y riesgos.
6. **Brechas y contradicciones** con resolución basada en Hacienda cuando sea clara.
7. **Arquitectura propuesta para Node.js/TypeScript**, diagramas, contratos y ADRs preliminares, distinguiendo decisiones aprobadas de propuestas.
8. **Plan incremental y criterios de aceptación** para iniciar implementación: núcleo decimal → flujo principal → impuestos especiales → Lambda/integraciones → certificación funcional.
9. **Lista priorizada de asuntos que requieren aclaración**, sin detenerse por cuestiones que pueda resolver directamente con la normativa.

**Prohibiciones de la etapa:** no generar un repositorio completo, no afirmar que los cálculos están certificados, no inventar disposiciones, no prometer cobertura total de impuestos sin pruebas ni copiar sin validar las respuestas anteriores de Gemini.

## 10. Estrategia eficiente de tokens (documento interno V2)

- Mantener contexto separado del frontend y de otros repositorios ajenos a esta calculadora.
- Leer la normativa y los adjuntos en la auditoría inicial, pero **persistir los hallazgos en archivos del proyecto** para no repetir lecturas extensas en cada sesión.
- Crear como mínimo: `docs/normativa/fuentes.md`, `docs/normativa/matriz-campos.md`, `docs/normativa/reglas.md`, `docs/normativa/contradicciones.md`, `docs/arquitectura/decisiones.md`, `docs/estado.md`.
- Utilizar entregas acotadas por fases, indicar archivos que cambiaron y estado de pruebas, sin repetir los documentos completos.
- No convertir proyecciones de consumo y porcentajes históricos del documento de tokens en garantías para este proyecto.

## 11. Criterios de aceptación del entregable arquitectónico

La propuesta no estará lista para aprobación si falta cualquiera de los siguientes puntos:

- `tipoDocumento` **obligatorio** con FE, FEE, FEC, TE, NC, ND y REP.
- Matriz de requisitos por los siete tipos y sus excepciones normativas.
- Distinción real entre entrada verde, entrada naranja y resultados rojos del Excel; en particular `MontoDescuento` naranja.
- Reconocimiento de los datos condicionales omitidos en el Excel resumido.
- Jerarquía de fuentes con Hacienda como autoridad final.
- Aritmética decimal exacta y política de redondeo por campo.
- Tratamiento explícito de IVA, impuestos específicos, exoneraciones, impuestos asumidos y REP.
- Trazabilidad regla → Hacienda → pruebas.
- Arquitectura desacoplada de Lambda y sin dependencia preaprobada de Nools.
- Exclusión controlada de surtidos, otros cargos y resumen completo para el MVP.
- Plan de validación y versionado de actualizaciones oficiales.

---

## 12. PROMPT DE INICIO PARA GEMINI (copiar y ejecutar con los adjuntos)

> Actúa como arquitecto principal de software y experto en ingeniería de sistemas tributarios. Vas a diseñar la arquitectura del nuevo servicio de cálculo de impuestos de **Factura Zen 3.0**, que reemplazará una solución de OutSystems. Lee **completamente este documento rector** y los adjuntos enumerados en él.
>
> La fuente de verdad final es **https://www.hacienda.go.cr/docs/ANEXOS_Y_ESTRUCTURAS_V4.4.pdf**, que debes **volver a consultar directamente** junto con las fuentes XSD oficiales pertinentes. El Excel de OutSystems y las conversaciones/transcripción contienen el contexto funcional necesario, pero jamás prevalecen ante Hacienda. Registra contradicciones y justifica cómo se resuelven.
>
> **Decisiones aprobadas:** Node.js + TypeScript strict, despliegue AWS Lambda tras API Gateway, cálculo exacto con decimales, tipo de comprobante `tipoDocumento` obligatorio (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND`, `REP`), resultados de líneas de detalle derivados de la clasificación del Excel, segunda fase para el resumen/totales y postergación inicial de surtidos y otros cargos. **Nools no es obligatorio**. Toda documentación y comentarios estarán en español latinoamericano.
>
> **Tu tarea de ahora NO es programar.** Realiza auditoría de reglas y requisitos, prepara la matriz campo × documento × condición × origen × fórmula × pruebas, identifica casos especiales y contradicciones, y a partir de ella presenta **una propuesta arquitectónica concreta**: módulos, modelo de dominio, grafo de cálculos, validaciones, selección de reglas, precisión decimal, APIs, versionado, pruebas y AWS. Indica claramente qué está confirmado por Hacienda y qué es una recomendación técnica. No inventes reglas, no uses resultados previos de Gemini como evidencia normativa y no ocultes vacíos.
>
> **Entregables de esta iteración:** 1) fuentes y vigencia verificadas; 2) matriz de requisitos y campos para los siete comprobantes; 3) matriz de reglas y dependencias; 4) contradicciones y riesgos; 5) arquitectura y ADRs preliminares; 6) alcance del primer MVP y plan incremental. Si tienes acceso a archivos del proyecto, persiste estos artefactos como documentos Markdown concisos.
>
> Detente al concluir esta entrega y espera una revisión de arquitectura antes de generar código de producción. Prioriza trazabilidad, exactitud y eficiencia de tokens por encima del volumen de salida.

