# Estado del Proyecto — `facturazen-api`

- **Fase actual:** Fase 2 — en desarrollo
- **Último incremento completado:** QA-5C-03 (consistencia fiscal de ResumenFactura)
- **Siguiente incremento:** Incremento 5D/TotalIVADevuelto (bloqueado por AMB-5D-01)
- **Última actualización:** 2026-12-12

---

## Verificación normativa vigente

```
PDF verificado : ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
SHA-256        : 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
Fecha vigencia : Rige a partir del 01 de setiembre del 2025
Cambios vs anterior: ninguno (verificado en análisis de Incremento 5C)
```

---

## Secuencia de incrementos

| Incremento | Fase | Estado | Contenido |
| :--- | :--- | :--- | :--- |
| Incremento 1 | Fase 1 | ✅ Completado | Infraestructura TypeScript, aritmética decimal, catálogos v4.4, Guardia Normativa |
| Incremento 2 | Fase 1 | ✅ Completado | Pipeline base: MontoTotal, descuentos, SubTotal, IVA general (01), REP |
| Incremento 3.1 | Fase 1 | ✅ Completado | Impuestos específicos verificados (03, 05, 06, 12) |
| Incremento 3.2A | Fase 1 | ✅ Completado | IVA en FEE: tarifa 0% habilitada; tarifa positiva bloqueada (AMB-FEE-01) |
| Incremento 3.2B | Fase 1 | ✅ Completado | Exoneraciones verificadas (R-EXO-01) para IVA 01 estándar |
| Incremento 3.2C | Fase 1 | ✅ Completado | IVA de cálculo especial (código 07, R-IVA-07) |
| Incremento 3.2D | Fase 1 | ✅ Completado | IVA régimen de bienes usados (código 08, R-IVA-08) |
| Incremento 4 | Fase 1 | ✅ Completado | Adaptador HTTP (`POST /v1/calculos/documento`), `CalculatorFunction` AWS Lambda |
| Incremento 5A | Fase 2 | ✅ Completado | Totales documentales básicos: TotalVenta, TotalDescuentos, TotalVentaNeta, TotalDesgloseImpuesto, TotalImpuesto, TotalImpAsumEmisorFabrica, TotalComprobante |
| Incremento 5B | Fase 2 | ✅ Completado | Clasificación CAByS, totales por categoría, bloqueo AMB-5C-01 con exoneradas |
| Incremento 5C | Fase 2 | ✅ Completado (parcial) | Categorías exoneradas — bloqueo selectivo AMB-5C-01; subconjunto sin categoría mixta implementado; QA-5C-01 aplicado (denominador cero, IVA exonerado + específico) |
| Incremento 5D | Fase 2 | ✅ Completado (parcial) | OtrosCargos y TotalOtrosCargos — TotalIVADevuelto bloqueado (AMB-5D-01) |
| QA-API-01 | Fase 1+2 | ✅ Completado | Correcciones de integridad: FZ-AUD-01 (asociación exoneraciones), FZ-AUD-02 (Decimal 7,2), FZ-AUD-03 (codigo obligatorio) |
| QA-5C-01 | Fase 2 | ✅ Completado | Correcciones de revisión independiente: redondeo 5C documentado (QA-5C-01-A), denominador cero bloqueado (QA-5C-01-B), IVA exonerado + específico bloqueado (QA-5C-01-C), documentación actualizada (QA-5C-01-D) |
| QA-5C-02 | Fase 2 | ✅ Completado | Cierre de arquitectura 5C: redondeo acumulado dos categorías documentado (QA-5C-02-A), auditoría documental (QA-5C-02-B), contrato HTTP de errores normativos (QA-5C-02-C) |
| QA-5C-03 | Fase 2 | ✅ Completado | Consistencia fiscal de ResumenFactura: identificación de inconsistencia TotalVentaNeta en 5C, bloqueo preventivo R-5C-TVENTA-NETA-INCONSISTENTE, actualización de pruebas QA-5C-01-A y QA-5C-02-A |
| QA-API-01 cierre | Fase 1 | ✅ Completado | Bloqueo preventivo AMB-08: regalía/bonificación + IVACobradoFabrica='01' rechazado con `422 NORMATIVE_RULE_PENDING_VALIDATION` |
| QA-DEPLOY-03 | Infra | ✅ Completado | Suite 6 en lambda-function-url.test.ts: distinción envelope handler vs respuesta HTTP Function URL |
| QA-DEPLOY-04 | Infra | ✅ Completado | Correcciones IAM S3, extracción segura tar, comentario SHA-256, GitHub Artifact Attestations documentado |
| DT-04 | Infra | ✅ Completado | Migración a API Gateway HTTP API + `CalculatorFunction` (`facturazen-api-calculator-{env}`) |
| QA-APIGW-01 | Infra | ✅ Completado | Corrección de dos defectos críticos: (A) autenticación PROD real vía condición IsProd derivada de Environment; (B) rutas SAM sin /v1 (stage ya lo aporta), output ApiUrl corregido, smoke tests corregidos, 6 pruebas de regresión de rutas agregadas |
| QA-CLEAN-01 | Infra+Código | ✅ Completado | Auditoría integral: (A) eliminación de handlers HTTP legados (`lambda.handler.ts`), tipos sin consumidores, workflow temporal OIDC; (B) migración de tests a `calculator.test.ts`; (C) corrección `parseFloat` → regex en schema monetario; (D) eliminación `EnableIamAuth`, autenticación derivada de `Environment` vía `IsProd`/`IsDev`; (E) rutas nativas condicionales únicas (sin evento HttpApi SAM); (F) eliminación `test.mjs`; (G) 8 pruebas estructurales de seguridad agregadas |
| AUTH-MIG-02 | Migración | ✅ Completado | Validador MongoDB → Cognito: `validateUsers`, clasificación READY/INVALID_EMAIL/UNSUPPORTED_HASH/INCOMPLETE_RECORD/REQUIRES_REVIEW, detección de emails duplicados, dry-run |
| AUTH-MIG-03 | Migración | ✅ QA-E2E-01 aprobado | Flujo completo Plan → Aprobación → Exportación → Validación → Publicación atómica. `loadAndVerifyPlan`, `createApproval`, `loadAndVerifyApproval`, `verifyBatchExact`, `authorizeAndExport`, `exportCognitoCsv` (staging → rename), `validateCsv`. Exportación real habilitada en AUTH-MIG-04. Reconciliación Cognito no implementada (03-C pendiente). |
| AUTH-MIG-04 | Migración | ✅ Completado | CLI `--export` habilitado. `cognito-config.ts`: `parseCognitoConfig`, `verifyCognitoDevTarget`, `summarizeCognitoConfig`. `run-migration.ts`: flujo operativo completo con validación DEV, relectura MongoDB, cierre en `finally`. 46 suites / 1410 tests. `--reconcile` bloqueado (03-C pendiente). |

> La numeración de incrementos es histórica y no se renumera. El salto de 3.2D a 4 refleja el cierre de Fase 1 antes del adaptador HTTP. El salto de 4 a 5A refleja el cambio de fase funcional.

---

## Capacidades implementadas

### Fase 1 — Cálculo por línea

Punto de entrada: `LineCalculationService.calcularLineas({ tipoDocumento, lineas })`

**Comprobantes soportados:** FE, FEE, FEC, TE, NC, ND, REP

**Cálculos por línea:**

- `MontoTotal = Cantidad × PrecioUnitario` (R-LIN-01); en REP: recibido directamente (R-LIN-02)
- Descuentos en cascada hasta 5 descuentos (R-DES-01/02); regalías y bonificaciones (R-IVA-05)
- `SubTotal = MontoTotal − Σ Descuentos` (R-LIN-03)
- Impuestos específicos: combustibles (03), bebidas sin alcohol y jabones (05), tabaco (06), cemento (12)
- `BaseImponible = SubTotal + Σ(específicos que integran)` (R-BAS-01/02); Condición 4 en FEE y REP
- IVA general (01): `BaseImponible × (Tarifa / 100)` (R-IVA-03)
- IVA cálculo especial (07): `BaseImponibleEspecial × (Tarifa / 100)` (R-IVA-07)
- IVA bienes usados (08): `SubTotal × FactorCalculoIVA` (R-IVA-08)
- Exoneraciones (R-EXO-01): `MontoExoneracion = BaseImponible × (TarifaExonerada / 100)`
- `ImpuestoNeto`, `ImpuestoAsumidoEmisorFabrica`, `MontoTotalLinea`

### Fase 2 — Cálculo documental

Punto de entrada: `DocumentSummaryService.calcularResumen(tipoDocumento, lineasCalculadas, lineasConCABYS?)`

**Sin `lineasConCABYS` (Incremento 5A):**

- `TotalVenta` = Σ MontoTotal para FE/FEE/FEC/TE/NC/ND; Σ MontoTotalLinea para REP
- `TotalDescuentos`, `TotalVentaNeta`, `TotalDesgloseImpuesto`, `TotalImpuesto`, `TotalImpAsumEmisorFabrica`, `TotalComprobante`
- Compatible con líneas exoneradas

**Con `lineasConCABYS` (Incremento 5B):**

- Clasificación CAByS: primer dígito 5–9 → SERVICIO; 0–4 → MERCANCIA
- `TotalServGravados`, `TotalMercanciasGravadas`, `TotalServExentos`, `TotalMercanciasExentas`, `TotalServNoSujeto`, `TotalMercNoSujeta`
- `TotalGravado`, `TotalExento`, `TotalNoSujeto`
- Asociación por `numeroLinea` (no por posición de arreglo)
- **Cuando hay líneas exoneradas (5C):** calcula `TotalServExonerado`/`TotalMercExonerada` cuando la categoría tiene solo líneas exoneradas (sin mezcla, sin denominador cero, sin específico, sin inconsistencia de TotalVentaNeta); rechaza con `NormativePendingValidationError` (AMB-5C-01) en los demás casos

**Con `otrosCargos` (Incremento 5D):**

- `TotalOtrosCargos` = Σ MontoCargo; Condición 4 en REP
- `TotalComprobante` = TotalVentaNeta + TotalImpuesto + TotalOtrosCargos
- `TotalIVADevuelto`: bloqueado (AMB-5D-01)

---

## Capacidades pendientes

| Capacidad | Incremento | Bloqueo |
| :--- | :--- | :--- |
| Categorías exoneradas (`TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`) | 5C | AMB-5C-01 (parcial): implementado para categorías sin mezcla exoneradas+gravadas; bloqueado cuando una categoría tiene ambas; bloqueado cuando denominador=0 (QA-5C-01-B); bloqueado cuando IVA exonerado + específico (QA-5C-01-C); bloqueado cuando redondeo produce inconsistencia TotalVentaNeta (QA-5C-03) |
| `TotalIVADevuelto` | 5D | AMB-5D-01: requiere catálogo de CAByS de servicios médicos (no listado en el Anexo 1) y `montoPagadoTarjeta` como entrada |

---

## Restricciones normativas vigentes

Escenarios rechazados por la Guardia Normativa con `422 NORMATIVE_RULE_PENDING_VALIDATION`:

| Identificador | Escenario | Razón |
| :--- | :--- | :--- |
| AMB-01 | Bebidas alcohólicas (código 04) | Contradicción dimensional en `Proporcion` |
| AMB-02 | Selectivo de consumo (código 02) | Fórmula no definida en el Anexo 1 |
| AMB-03 | `CodigoTarifaIVA = "07"` en NC/ND | Contradicción entre Bitácora ítem 67 y Nota 8.1 |
| AMB-05 | Exoneración en bienes usados, regalías o específicos | Sin respaldo oficial para esos escenarios |
| AMB-06 | Descuento `"02"` o mezcla `"01"`/`"03"` con otros | Falta regla de precedencia en `BaseImponible` |
| AMB-07 | Regalía/bonificación parcial | Tratamiento de `ImpuestoAsumidoEmisorFabrica` no definido |
| AMB-FEE-01 | IVA tarifa positiva en FEE | Base de cálculo no definida explícitamente para FEE |
| AMB-FEE-08 | Código 08 en FEE | `ImpuestoNeto` es Condición 4 en FEE; cálculo incompleto |
| AMB-REP-08 | Código 08 en REP | Fórmula de IVA en REP definida como `SubTotal × Tarifa`; sin excepción para factor |
| AMB-5C-01 | Categorías exoneradas con CAByS | Fórmula con división de escala no definida; bloqueo selectivo: activo cuando categoría mixta (exoneradas + gravadas sin exo), denominador cero, IVA exonerado + específico, o inconsistencia TotalVentaNeta (QA-5C-03) |
| AMB-SIN-IVA-01 | `lineasConCABYS` con líneas sin IVA | Sin categoría normativa para líneas con solo impuestos específicos o sin impuestos |
| AMB-MULTI-IVA-01 | `lineasConCABYS` con línea con más de un IVA | Clasificación tributaria no determinista en 5B |
| AMB-5D-01 | `TotalIVADevuelto` | Dos condiciones acumulativas: CAByS de servicio médico (condición A) y `CodigoTarifaIVA="04"` (condición B). Pendiente: confirmación del criterio oficial de elegibilidad CAByS y tratamiento IVA bruto/neto con exoneración |
| R-ESP-99 | Otros impuestos (código 99) | Sin fórmula normativa definida |
| AMB-08 | Regalía/bonificación + IVACobradoFabrica='01' simultáneos | **BLOQUEADA PREVENTIVAMENTE** — pendiente de criterio normativo (Nota 20 pág. 81 y Nota 21 pág. 82 no definen precedencia) |

Ver detalles en [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).

---

## Calidad

Última ejecución verificada al cierre de QA-CLEAN-01:

| Métrica | Valor |
| :--- | :--- |
| Suites | 46 |
| Pruebas | 1410 / 1410 (100% pass) |
| Statements | ~97% |
| Branches | ~93% |
| Functions | ~99% |
| Lines | ~98% |

---

## Próximos pasos

1. **Incremento 5D/TotalIVADevuelto** — Requiere resolución de AMB-5D-01 (catálogo de CAByS de servicios médicos y `montoPagadoTarjeta`).

2. **GitHub Artifact Attestations (DT-04)** — Mejora de seguridad pendiente para el pipeline CI/CD. Implementar `actions/attest-build-provenance@v1` en ci.yml para firmar el artefacto SAM con prueba de procedencia verificable via `gh attestation verify`. Requiere permiso `attestations: write` en ci.yml y `attestations: read` en deploy-dev.yml / deploy-prod.yml. Compatible con el repositorio (organización Centauro-Solutions-git, todos los planes desde mayo 2024). Diferido por estar fuera del alcance de DT-04.

---

## Validaciones comparativas

| Ronda | Fecha | Participantes | Resultado | Informe |
| :--- | :--- | :--- | :--- | :--- |
| Ronda 1 | 2026-11-27 | Eduardo Trejos, Ricardo Alvarado | 14/16 casos coincidentes; caso 10 bloqueado (AMB-03); caso 14 no evaluado | [`evidencias/2026-11-27-calculadora-vs-outsystems-ronda-1.md`](evidencias/2026-11-27-calculadora-vs-outsystems-ronda-1.md) |

---

## Navegación

- [Plan de implementación](plan-implementacion.md)
- [Contrato de servicios](contratos/servicios-calculo.md)
- [Cálculo documental](arquitectura/calculo-documental.md)
- [Ambigüedades normativas](normativa/ambiguedades.md)
- [Historial Fase 1](historial/fase-1.md)
- [Historial Fase 2](historial/fase-2.md)
