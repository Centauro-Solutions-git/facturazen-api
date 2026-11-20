# Estado del Proyecto — `facturazen-api`

- **Fase actual:** Fase 2 — en desarrollo
- **Último incremento completado:** Incremento 5B (Clasificación CAByS y Totales por Categoría) — con invariantes protegidas
- **Siguiente incremento:** Incremento 5C — bloqueado por AMB-5C-01 (dos ambigüedades materiales identificadas en análisis de 5C)
- **Última actualización:** 2026-11-22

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
| Incremento 4 | Fase 1 | ⏳ Pendiente | Endpoint HTTP (`POST /v1/calculos/lineas`), handler AWS Lambda |
| Incremento 5A | Fase 2 | ✅ Completado | Totales documentales básicos: TotalVenta, TotalDescuentos, TotalVentaNeta, TotalDesgloseImpuesto, TotalImpuesto, TotalImpAsumEmisorFabrica, TotalComprobante |
| Incremento 5B | Fase 2 | ✅ Completado | Clasificación CAByS, totales por categoría, bloqueo AMB-5C-01 con exoneradas |
| Incremento 5C | Fase 2 | 🔒 Bloqueado | Categorías exoneradas — requiere confirmación de fórmula (AMB-5C-01) |
| Incremento 5D | Fase 2 | 🔒 Bloqueado | OtrosCargos y TotalIVADevuelto — requiere diseño del nodo OtrosCargos |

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
- `TotalVenta` = TotalGravado + TotalExento + TotalNoSujeto (fórmula oficial 5B)
- Asociación por `numeroLinea` (no por posición de arreglo)
- **Cuando hay líneas exoneradas:** rechaza con `NormativePendingValidationError` (AMB-5C-01) — no devuelve `TotalVenta` incorrecto ni categorías parciales

---

## Capacidades pendientes

| Capacidad | Incremento | Bloqueo |
| :--- | :--- | :--- |
| Adaptador HTTP (`POST /v1/calculos/lineas`) | 4 | Sin bloqueo normativo — pendiente de implementación |
| Handler AWS Lambda | 4 | Sin bloqueo normativo — pendiente de implementación |
| Categorías exoneradas (`TotalServExonerado`, `TotalMercExonerada`, `TotalExonerado`) | 5C | AMB-5C-01: dos ambigüedades materiales — nivel de agregación del porcentaje y escala del cociente intermedio (ver `normativa/ambiguedades.md`) |
| `TotalOtrosCargos` | 5D | Requiere diseño del nodo `OtrosCargos` |
| `TotalIVADevuelto` | 5D | Requiere `MedioPago` y CAByS de servicios de salud |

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
| AMB-5C-01 | Categorías exoneradas con CAByS | Fórmula con división de escala no definida |
| R-ASU-01 | `ivaCobradoFabrica = "01"` | Propagación de `esAsumidoPorEmisor` no implementada |
| R-ESP-99 | Otros impuestos (código 99) | Sin fórmula normativa definida |

Ver detalles en [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).

---

## Calidad

Última ejecución verificada al cierre de la auditoría de invariantes del Incremento 5B:

| Métrica | Valor |
| :--- | :--- |
| Suites | 24 |
| Pruebas | 683 / 683 (100% pass) |
| Statements | 97.20% |
| Branches | 93.71% |
| Functions | 100% |
| Lines | 98.34% |

---

## Próximos pasos

1. **Incremento 5C** — Requiere resolución de AMB-5C-01. El spike de validación normativa confirmó dos ambigüedades materiales: (1) el nivel de agregación del porcentaje de exoneración — la evidencia semántica apunta a Interpretación A (por categoría) pero no es certeza normativa; la ambigüedad se activa en cualquier documento con líneas de IVA en ambas categorías con cocientes efectivos distintos, incluyendo el caso de una sola categoría exonerada; (2) la escala del cociente intermedio — "sin redondeo" es la opción técnicamente preferible pero requiere confirmación. No hay sandbox ni XML de prueba disponibles en el proyecto. Se requiere acceso al portal ATV o un comprobante real con líneas de servicio y mercancía donde al menos una categoría tenga exoneración y la otra tenga líneas con IVA. Ver detalles en [`docs/normativa/ambiguedades.md`](normativa/ambiguedades.md).
2. **Incremento 4** — Implementar el adaptador HTTP y el handler AWS Lambda para exponer `LineCalculationService` mediante `POST /v1/calculos/lineas`. Sin bloqueo normativo.

---

## Navegación

- [Plan de implementación](plan-implementacion.md)
- [Contrato de servicios](contratos/servicios-calculo.md)
- [Cálculo documental](arquitectura/calculo-documental.md)
- [Ambigüedades normativas](normativa/ambiguedades.md)
- [Historial Fase 1](historial/fase-1.md)
- [Historial Fase 2](historial/fase-2.md)
