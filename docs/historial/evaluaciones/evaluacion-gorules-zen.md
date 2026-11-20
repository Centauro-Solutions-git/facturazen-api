# Evaluación Técnica — GoRules ZEN Engine

**Fecha:** 2026-11-19
**Versión evaluada:** `@gorules/zen-engine@2.1.11`
**Contexto:** Evaluación previa al Incremento 2 de `facturazen-api`
**Experimento ejecutable:** `experiments/gorules-zen/`

---

## 1. Estado del Paquete

| Atributo | Valor |
|---|---|
| Versión estable actual | `2.1.11` |
| Fecha de publicación | 2026-11-12 (hace ~1 semana al momento de evaluación) |
| Versión 2.0 (primera estable) | 2026-08-20 |
| Cadencia de releases | ~2 releases por semana en la serie 2.1.x |
| Licencia | MIT |
| Repositorio | `github.com/gorules/zen` |
| Motor interno | Rust (bindings NAPI-RS) |
| Mantenedores activos | 3 (stefan-gorules, ivanmiletic, gorules-bot) |
| Contribuciones externas | **No aceptadas** (política explícita en README) |
| Versiones en npm | 121 versiones publicadas |

### Compatibilidad de plataformas (binarios precompilados)

| Plataforma | Disponible |
|---|---|
| `linux-x64-gnu` | ✅ (verificado instalado) |
| `linux-arm64-gnu` | ✅ (en npm, no instalado en x64) |
| `linux-x64-musl` | ✅ (verificado instalado) |
| `linux-arm64-musl` | ✅ (en npm) |
| `darwin-x64` / `darwin-arm64` | ✅ |
| `win32-x64-msvc` | ✅ |
| `wasm32-wasip1` | ✅ |
| Node.js mínimo | `>= 14` |

**Relevancia para Lambda:** AWS Lambda soporta `linux-x64-gnu` (x86_64) y `linux-arm64-gnu` (ARM64/Graviton). Ambos binarios están disponibles. El binario es un addon nativo `.node` (ELF 64-bit shared object), lo que implica que debe incluirse en el paquete de despliegue y que **no es compatible con Lambda@Edge** (que prohíbe addons nativos).

---

## 2. Modelo JDM y Capacidades del Motor

### 2.1 Tipos de nodos disponibles

- **`inputNode` / `outputNode`:** Entrada y salida del grafo.
- **`decisionTableNode`:** Tabla de decisión con `hitPolicy` (`first`, `collect`, `any`).
- **Expresiones, funciones, switches, aserciones:** Disponibles en la API `Workspace` (modo Policy Document, v2.0+).

### 2.2 Lenguaje de expresiones ZEN

ZEN Expression Language es un subconjunto funcional con:
- Comparaciones: `> 5`, `"01"`, `in ["01", "03"]`
- Operadores lógicos: `and`, `or`, `not`
- Funciones de string, fecha, array
- **Sin soporte de BigDecimal:** toda aritmética usa `number` IEEE 754 internamente

### 2.3 Hit policies

- `first`: primera regla que coincide (orden importa — **demostrado en el experimento**)
- `collect`: todas las reglas que coinciden
- `any`: cualquier regla que coincide

### 2.4 Esquema JDM v2.x (diferencia crítica respecto a v1.x)

Las columnas de tabla de decisión requieren el campo `field` (no `name` ni `type`):

```json
{ "id": "col-doc", "field": "tipoDocumento", "name": "tipoDocumento" }
```

El experimento inicial falló con `missing field 'field'` hasta corregir el esquema. Esto evidencia que la documentación de migración entre versiones mayores es un riesgo operativo real.

---

## 3. Precisión Decimal — Resultados Reales del Experimento

### 3.1 Hallazgos críticos

```
IEEE 754 nativo:    0.1 + 0.2 = 0.30000000000000004
ZEN expression:     0.1 + 0.2 = 0.3   (tipo: number)
```

ZEN **corrige** el error clásico de `0.1 + 0.2` en IEEE 754. Sin embargo, esto no implica aritmética de precisión arbitraria:

```
Bebida sin alcohol (1000 / 35.50 * 21.50000):
  ZEN:        605.6338028169014   ← number IEEE 754
  IEEE 754:   605.6338028169014   ← idéntico
  decimal.js: 605.63380           ← redondeado ROUND_HALF_UP a 5 decimales
```

ZEN produce el mismo resultado que IEEE 754 en operaciones con divisiones no exactas. El motor aplica alguna corrección para casos simples (como `0.1 + 0.2`) pero **no implementa aritmética decimal de precisión arbitraria**.

### 3.2 Incompatibilidad con strings numéricos

```
"950000.00000" * 0.13  →  Error: Opcode Multiply: Unsupported type
```

ZEN **rechaza** la multiplicación de strings numéricos. Esto es incompatible con el contrato de `facturazen-api`, donde todos los importes monetarios se reciben y transmiten como strings decimales exactos para evitar pérdida de precisión en la frontera JSON.

### 3.3 Tipo de retorno

ZEN retorna `number` (IEEE 754) para todos los resultados numéricos. No existe un tipo `Decimal` ni `BigDecimal` en la API pública de ZEN.

### 3.4 Conclusión sobre precisión

**`decimal.js` es irreemplazable para los cálculos monetarios de `facturazen-api`.** ZEN no puede sustituirlo ni complementarlo en la capa de cálculo sin introducir errores de redondeo en operaciones con divisiones no exactas (impuestos específicos, factores de IVA, proporciones de bebidas).

---

## 4. Integración con decimal.js

La única integración posible es **híbrida y unidireccional**:

1. ZEN selecciona la regla (`reglaId`, `baseCalculo`, `bloqueado`, etc.) — devuelve strings y booleanos.
2. El pipeline TypeScript recibe el resultado de ZEN y ejecuta los cálculos con `decimal.js`.
3. ZEN **nunca** recibe ni devuelve importes monetarios como números.

Esta integración es técnicamente viable pero introduce una capa de traducción entre el resultado del motor de reglas y el pipeline de cálculo que actualmente no existe.

---

## 5. Representación de Reglas por tipoDocumento y Código de Impuesto

El experimento demostró que ZEN puede representar correctamente:

| Escenario | Resultado |
|---|---|
| IVA estándar FE (R-IVA-03) | ✅ correcto |
| Regalía código 01 (R-IVA-05, base=MONTO_TOTAL) | ✅ correcto |
| Bonificación código 03 (R-IVA-05) | ✅ correcto |
| IVA en REP (R-IVA-06, base=SUBTOTAL) | ✅ correcto (requiere orden específico de reglas) |
| BaseImponible inexistente REP/FEE (R-BAS-03) | ✅ correcto |
| AMB-01 bloqueado (código 04) | ✅ correcto |
| AMB-02 bloqueado (código 02) | ✅ correcto |
| AMB-06 bloqueado (descuento 02) | ✅ correcto |
| Cemento (R-IMP-12), Bienes usados (R-IVA-08) | ✅ correcto |

**Riesgo identificado:** `hitPolicy: "first"` requiere que las reglas más específicas precedan a las más generales. El caso REP+IVA falló en la primera versión del JDM por orden incorrecto. En una tabla con 14+ reglas y múltiples dimensiones, mantener el orden correcto es una fuente de errores silenciosos difícil de detectar sin pruebas exhaustivas.

---

## 6. Guardia Normativa en ZEN

La Guardia Normativa actual (`NormativeGuard`) es una función TypeScript pura que inspecciona el contexto de dominio y lanza `NormativePendingValidationError`. Trasladarla a ZEN implicaría:

- Representar los estados `CONFLICTIVA` / `PENDIENTE` como columnas de salida (demostrado: funciona).
- Pero la lógica de **lanzar el error estructurado** con `DomainViolationDetail[]` y referencias normativas exactas (`ambiguityId`, `pages`, `sectionOrNote`) no puede ejecutarse dentro de ZEN — requeriría un `customHandler` que llame de vuelta al código TypeScript.

Resultado: la Guardia Normativa no puede trasladarse a ZEN sin duplicar lógica. ZEN podría indicar `bloqueado: true`, pero el código TypeScript seguiría siendo responsable de construir y lanzar el error.

---

## 7. Trazabilidad y Versionado de Reglas

### Trazabilidad

ZEN ofrece trazas de evaluación (`trace: true` en `ZenEvaluateOptions`):

```json
{
  "trace": {
    "tax-rule-selector": {
      "id": "tax-rule-selector",
      "input": { "tipoDocumento": "FE", "codigoImpuesto": "01" },
      "output": { "reglaId": "R-IVA-03", ... }
    }
  }
}
```

Esto es útil para auditoría, pero la trazabilidad normativa actual de `facturazen-api` (referencias a páginas del PDF, `ambiguityId`, `estadoNormativo`) es más rica y está embebida en el código TypeScript tipado. ZEN no tiene un mecanismo nativo para adjuntar metadatos normativos a cada regla.

### Versionado

Los archivos JDM son JSON portables — pueden versionarse en Git. Sin embargo:
- No existe un mecanismo de migración automática entre versiones del esquema JDM (demostrado: v1.x → v2.x requirió cambio de `name` a `field`).
- El versionado de reglas activas en producción requiere infraestructura adicional (S3, base de datos) o el servicio cloud de GoRules (dependencia comercial).

---

## 8. Rendimiento y Cold Start en Lambda

### Resultados reales del experimento

| Métrica | Valor |
|---|---|
| Cold start (engine + JDM load) | **0.11 – 0.79 ms** |
| Evaluación warm (promedio) | **0.049 – 0.052 ms** |
| Evaluación warm (mínimo) | **0.059 – 0.070 ms** |
| Throughput estimado | **~19,000 – 20,500 eval/s** |
| TypeScript lookup directo (1000 iter) | **0.01 – 0.02 ms total** |
| Ratio ZEN / TypeScript lookup | **~3,000 – 5,500x más lento** |

### Análisis para Lambda

- El cold start de ZEN (~0.1 ms) es despreciable frente al cold start de Lambda (~100–500 ms).
- El overhead por evaluación (~0.05 ms) es aceptable para el volumen esperado (máx. 1000 líneas por comprobante).
- El binario nativo `.node` aumenta el tamaño del paquete de despliegue en ~2–5 MB por plataforma.
- En Lambda ARM64 (Graviton), el binario `linux-arm64-gnu` está disponible pero **no fue verificado en este entorno x64**.

---

## 9. Riesgos de Dependencia Tecnológica

| Riesgo | Severidad | Evidencia |
|---|---|---|
| Contribuciones externas no aceptadas | Alta | README explícito: "we can't accept code contributions" |
| Cambios de esquema JDM entre versiones mayores | Alta | v1.x → v2.x: `name`/`type` → `field` (rompe JDMs existentes) |
| Cadencia de releases muy alta (2/semana) | Media | 121 versiones en ~1 año; riesgo de regresiones |
| Dependencia de binario nativo Rust | Media | Requiere recompilación para nuevas plataformas; no compatible con Lambda@Edge |
| Servicio cloud GoRules como dependencia implícita | Baja-Media | El motor es open-source MIT, pero el editor visual y el versionado avanzado son SaaS |
| Aritmética IEEE 754 en expresiones numéricas | **Crítica** | Demostrado: ZEN retorna `number`, no BigDecimal |
| Sin soporte de strings numéricos en aritmética | **Crítica** | Demostrado: error en `"950000.00000" * 0.13` |

---

## 10. Comparación de Complejidad de Mantenimiento

| Dimensión | Strategy + DAG tipado (actual) | ZEN Engine (hipotético) |
|---|---|---|
| Lenguaje de reglas | TypeScript tipado estricto | JSON (JDM) + ZEN Expression Language |
| Verificación en tiempo de compilación | ✅ TypeScript strict + ESLint | ❌ Solo en runtime o con `Workspace` API |
| Trazabilidad normativa (páginas PDF, AMB-xx) | ✅ Embebida en tipos y catálogos | ❌ Requiere metadatos externos |
| Guardia Normativa | ✅ Función pura TypeScript | ⚠️ Parcial: ZEN indica `bloqueado`, TS lanza el error |
| Precisión decimal | ✅ decimal.js (40 dígitos) | ❌ IEEE 754 — incompatible con requisitos |
| Pruebas unitarias | ✅ Vitest, 56 pruebas, 98.45% cobertura | ⚠️ Requiere framework de pruebas separado para JDMs |
| Depuración | ✅ Stack traces TypeScript | ⚠️ Trazas ZEN (útiles pero menos detalladas) |
| Onboarding del equipo | ✅ TypeScript conocido | ❌ Curva de aprendizaje JDM + ZEN Expression Language |
| Dependencia externa crítica | `decimal.js` (estable, ampliamente usado) | `@gorules/zen-engine` (binario nativo, contribuciones cerradas) |
| Tamaño del paquete Lambda | Sin overhead adicional | +2–5 MB por binario nativo |

---

## Resumen Ejecutivo

GoRules ZEN Engine es una biblioteca técnicamente sólida para selección de reglas de negocio. El experimento demostró que puede representar correctamente los 14 escenarios tributarios del catálogo, incluyendo bloqueos normativos (`AMB-01`, `AMB-02`, `AMB-06`), con cold start de ~0.1 ms y throughput de ~20,000 eval/s.

Sin embargo, presenta **dos incompatibilidades críticas** con los requisitos de `facturazen-api`:

1. **Aritmética IEEE 754:** ZEN retorna `number`, no BigDecimal. No puede reemplazar ni complementar `decimal.js` en la capa de cálculo.
2. **Rechazo de strings numéricos:** ZEN no puede operar con los importes monetarios del contrato de la API (que son strings decimales exactos).

Adicionalmente, el riesgo de cambios de esquema JDM entre versiones mayores (demostrado en la migración v1→v2) y la política de no aceptar contribuciones externas representan riesgos de mantenimiento a largo plazo para un sistema tributario crítico.
