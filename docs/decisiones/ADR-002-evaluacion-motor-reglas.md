# ADR-002 — Evaluación y Decisión sobre Motor de Reglas de Negocio

**Estado:** Aceptado
**Fecha:** 2026-11-19
**Autores:** Equipo facturazen-api
**Relacionado con:** ADR-001 (Arquitectura General), [`docs/historial/evaluaciones/evaluacion-gorules-zen.md`](../historial/evaluaciones/evaluacion-gorules-zen.md)

---

## Contexto

`facturazen-api` implementa un motor de cálculo tributario determinista para comprobantes electrónicos de Costa Rica. El Incremento 1 estableció una arquitectura basada en:

- Catálogos normativos tipados (TypeScript estricto)
- Guardia Normativa (`NormativeGuard`) como función pura
- Value Objects decimales con `decimal.js` (40 dígitos de precisión, `ROUND_HALF_UP`)
- Validador de condiciones por `tipoDocumento`

Antes del Incremento 2 (pipeline de cálculo), se evaluó si GoRules ZEN Engine (`@gorules/zen-engine`) podría aportar ventajas para la gestión de reglas de negocio, ya sea para selección de reglas, ejecución de cálculos, o ambas.

La evaluación se realizó mediante un experimento ejecutable en `experiments/gorules-zen/` con resultados reales medidos, no estimaciones.

---

## Alternativas Evaluadas

### Alternativa A — Mantener Strategy + DAG tipado (arquitectura actual)

Las reglas tributarias se expresan como funciones TypeScript puras, catálogos tipados y una Guardia Normativa. El pipeline de cálculo del Incremento 2 seguirá el mismo patrón: funciones puras por etapa, verificadas con Vitest.

### Alternativa B — Incorporar ZEN exclusivamente para selección de reglas

ZEN seleccionaría la regla aplicable (`reglaId`, `baseCalculo`, `bloqueado`) dado un contexto de línea. El pipeline TypeScript ejecutaría los cálculos con `decimal.js`. ZEN no tocaría importes monetarios.

### Alternativa C — Incorporar ZEN para selección y ejecución de cálculos

ZEN ejecutaría tanto la selección de reglas como las fórmulas de cálculo (IVA, descuentos, etc.). Solo viable si ZEN demuestra precisión financiera equivalente a `decimal.js`.

---

## Resultados del Experimento (datos reales)

### Selección de reglas

El JDM implementado en `experiments/gorules-zen/tax-rule-selector.json` evaluó 10 casos tributarios reales:

```
✅ IVA estándar FE (R-IVA-03)
✅ Regalía código 01 (R-IVA-05, base=MONTO_TOTAL)
✅ Bonificación código 03 (R-IVA-05, base=MONTO_TOTAL)
✅ IVA en REP (R-IVA-06, base=SUBTOTAL)
✅ BaseImponible inexistente REP/FEE (R-BAS-03)
✅ AMB-01 bloqueado (código 04, CONFLICTIVA)
✅ AMB-02 bloqueado (código 02, PENDIENTE)
✅ AMB-06 bloqueado (descuento 02, CONFLICTIVA)
✅ Cemento (R-IMP-12)
✅ Bienes usados (R-IVA-08)
Resultado: 10/10 correctos
```

Cold start: **0.11 – 0.79 ms**. Evaluación warm promedio: **0.049 – 0.052 ms**.

### Precisión decimal — hallazgos críticos

```
IEEE 754:   0.1 + 0.2 = 0.30000000000000004
ZEN:        0.1 + 0.2 = 0.3                    ← corrección parcial
ZEN:        1000/35.50*21.50000 = 605.6338028169014  ← idéntico a IEEE 754
decimal.js: 1000/35.50*21.50000 = 605.63380    ← ROUND_HALF_UP a 5 dec
```

ZEN aplica correcciones para casos simples pero **no implementa aritmética decimal de precisión arbitraria**. En operaciones con divisiones no exactas (impuestos específicos, factores de IVA), ZEN produce el mismo resultado que IEEE 754 nativo.

```
"950000.00000" * 0.13  →  Error: Opcode Multiply: Unsupported type
```

ZEN **rechaza** strings numéricos en aritmética. El contrato de `facturazen-api` transmite todos los importes como strings decimales exactos.

### Rendimiento comparativo

| Métrica | ZEN warm | TypeScript lookup |
|---|---|---|
| 1000 evaluaciones | ~50 ms | ~0.02 ms |
| Ratio | — | ~3,000–5,500x más rápido |

El overhead de ZEN es aceptable en términos absolutos (~0.05 ms/eval), pero innecesario dado que el equivalente TypeScript es un lookup en un objeto tipado.

---

## Decisión

**Se adopta la Alternativa A: mantener Strategy + DAG tipado.**

Se rechaza la Alternativa B y se descarta la Alternativa C.

---

## Justificación

### Por qué se rechaza la Alternativa C

La Alternativa C queda descartada por incompatibilidad técnica demostrada:

1. ZEN retorna `number` (IEEE 754) para todos los resultados numéricos. No existe un tipo `Decimal` ni `BigDecimal` en su API pública.
2. ZEN rechaza strings numéricos en aritmética, incompatible con el contrato de la API.
3. Los cálculos de impuestos específicos (bebidas, cemento, combustibles) requieren divisiones con precisión de 40 dígitos significativos. ZEN no puede garantizarlo.

### Por qué se rechaza la Alternativa B

La Alternativa B es técnicamente viable (el experimento lo demostró), pero no aporta ventajas netas frente al costo que introduce:

**Costos de la Alternativa B:**

1. **Dependencia de binario nativo Rust.** El paquete instala un addon `.node` compilado. Cualquier actualización de Node.js, cambio de plataforma o nueva versión de Lambda runtime puede requerir recompilación o actualización del paquete. La política de no aceptar contribuciones externas agrava este riesgo.

2. **Riesgo de cambios de esquema JDM.** La migración v1.x → v2.x cambió el campo `name`/`type` por `field` en las columnas de tabla, rompiendo todos los JDMs existentes sin migración automática. Un sistema tributario crítico no puede asumir ese riesgo en cada versión mayor.

3. **Lógica duplicada en la Guardia Normativa.** ZEN puede indicar `bloqueado: true`, pero el código TypeScript sigue siendo responsable de construir y lanzar `NormativePendingValidationError` con `DomainViolationDetail[]`, referencias normativas y `ambiguityId`. La guardia no puede trasladarse completamente a ZEN.

4. **Pérdida de verificación en tiempo de compilación.** Las reglas en JDM son JSON sin tipos. Los errores de lógica (orden de reglas incorrecto, campo faltante) solo se detectan en runtime. La arquitectura actual detecta la mayoría de errores en `tsc --noEmit`.

5. **Curva de aprendizaje adicional.** El equipo domina TypeScript estricto. Introducir ZEN Expression Language y el esquema JDM agrega una segunda superficie de conocimiento sin beneficio proporcional.

6. **Overhead de rendimiento innecesario.** El lookup de reglas en TypeScript es ~3,000–5,500x más rápido que ZEN. Para el volumen de `facturazen-api` (máx. 1000 líneas/comprobante), la diferencia absoluta es despreciable, pero el overhead de ZEN tampoco aporta nada.

**Lo que la Alternativa B sí aportaría (y por qué no es suficiente):**

- Un editor visual JDM para usuarios de negocio. Sin embargo, `facturazen-api` es un servicio interno cuyas reglas son definidas por normativa oficial de Hacienda, no por usuarios de negocio. El editor visual no tiene aplicación práctica en este contexto.
- Trazas de evaluación estructuradas. La arquitectura actual ya provee trazabilidad normativa más rica (referencias a páginas del PDF, `ambiguityId`, `estadoNormativo`) directamente en los tipos TypeScript.

### Por qué se confirma la Alternativa A

La arquitectura actual cumple todos los requisitos sin dependencias adicionales:

- **Precisión:** `decimal.js` con 40 dígitos significativos y `ROUND_HALF_UP` verificado.
- **Trazabilidad normativa:** Referencias exactas al Anexo 1 v4.4 embebidas en tipos TypeScript.
- **Guardia Normativa:** Función pura, 100% de cobertura, sin lógica duplicada.
- **Verificación estática:** `tsc --noEmit` + ESLint `strictTypeChecked` detectan errores antes del runtime.
- **Pruebas:** 56 pruebas, 98.45% de cobertura de sentencias.
- **Rendimiento:** Sin overhead de motor externo.
- **Mantenimiento:** Un solo lenguaje (TypeScript), un solo paradigma, sin dependencias de binarios nativos.

---

## Consecuencias

### Positivas

- El Incremento 2 puede iniciarse sin cambios de arquitectura ni nuevas dependencias.
- La Guardia Normativa permanece como función pura TypeScript, sin lógica duplicada.
- El contrato de strings decimales exactos se mantiene sin adaptadores.
- El equipo no necesita aprender ZEN Expression Language ni el esquema JDM.

### Negativas / Riesgos aceptados

- No se dispone de un editor visual de reglas para usuarios de negocio. Aceptado: las reglas son normativas, no configurables por usuarios.
- Si en el futuro se requiere un editor visual de reglas (p. ej. para configurar exoneraciones o tarifas especiales), esta decisión deberá revisarse. El criterio de revisión es: **solo si ZEN demuestra soporte nativo de BigDecimal o si se implementa una capa de adaptación decimal verificada**.

---

## Criterios para Revisión Futura

Esta decisión debe revisarse si se cumple **alguna** de las siguientes condiciones:

1. GoRules ZEN Engine implementa soporte nativo de aritmética decimal de precisión arbitraria (BigDecimal) en su API pública, demostrado con pruebas equivalentes a las de `decimal-and-rounding.test.ts`.
2. GoRules ZEN Engine acepta strings numéricos en expresiones aritméticas sin conversión implícita a IEEE 754.
3. El equipo requiere un editor visual de reglas para usuarios de negocio con acceso a las reglas tributarias (escenario no previsto en la Fase 1).
4. La complejidad del DAG de cálculo supera las 50 reglas activas y el mantenimiento en TypeScript se vuelve significativamente más costoso que en JDM.

---

## Artefactos del Experimento

| Archivo | Descripción |
|---|---|
| `experiments/gorules-zen/package.json` | Dependencias del experimento aislado |
| `experiments/gorules-zen/tax-rule-selector.json` | JDM con 14 reglas tributarias reales |
| `experiments/gorules-zen/experiment.js` | Script de prueba con 5 secciones de evaluación |
| [`docs/historial/evaluaciones/evaluacion-gorules-zen.md`](../historial/evaluaciones/evaluacion-gorules-zen.md) | Análisis técnico detallado con resultados |

El experimento es reproducible: `cd experiments/gorules-zen && npm install && node experiment.js`.
