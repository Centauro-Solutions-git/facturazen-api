# `facturazen-api` — Motor Tributario y Monetario (Factura Zen 3.0)

Servicio determinista de cálculo tributario y monetario para comprobantes electrónicos de Costa Rica (`FE`, `FEE`, `FEC`, `TE`, `NC`, `ND` y `REP`), construido en **Node.js + TypeScript estricto** conforme a la especificación oficial del Ministerio de Hacienda de Costa Rica:

- **Fuente de verdad normativa:** `ANEXOS_Y_ESTRUCTURAS_V4.4.pdf` (*Anexos y Estructuras v4.4*).

---

## Estado Actual de Implementación

- **Fase 0:** Auditoría normativa v4.4, matrices de reglas/campos/comprobantes, contrato HTTP y ADR-001 completados.
- **Incremento 1 (Completado):**
  - Infraestructura TypeScript estricta (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`), ESLint (`strictTypeChecked`), Prettier y Vitest.
  - Política centralizada de redondeo (`RoundingPolicy` y `ROUNDING_CHECKPOINT_POLICIES`) con `ROUND_HALF_UP` y precisión intermedia extendida (`40` dígitos significativos en `FiscalDecimal`).
  - Value Objects decimales (`DecimalMoney`, `DecimalQuantity`, `DecimalRate`, `DecimalFactorIVA`) con prohibición de aritmética binaria IEEE 754.
  - Catálogos oficiales verificados (Notas 1, 5, 8, 8.1, 9, 10, 20 y 21) con referencias normativas explícitas.
  - Validador de condiciones por tipo de comprobante (`validateDocumentConditions`), incluyendo matriz de `Condición 4 (Inexistente)` y reglas de `REP` (`CondicionVenta` `09`/`11` e `InformacionReferencia` código `17`).
  - Guardia Normativa independiente (`NormativeGuard`) que bloquea cualquier escenario clasificado como `CONFLICTIVA` o `PENDIENTE` (`AMB-01`, `AMB-02`, `AMB-03` en tarifa `07`, `AMB-05`, `AMB-06` y código `99`).

---

## Comandos del Proyecto

```bash
npm run build          # Compila TypeScript en ./dist
npm run typecheck      # Verifica tipos sin emitir archivos
npm run lint           # Ejecuta ESLint con análisis de tipos estricto
npm run format         # Formatea el código con Prettier
npm run format:check   # Verifica el formato con Prettier
npm test               # Ejecuta las pruebas unitarias con Vitest
npm run test:coverage  # Ejecuta pruebas unitarias con reporte de cobertura v8
```
