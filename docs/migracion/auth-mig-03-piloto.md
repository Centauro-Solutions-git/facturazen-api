# AUTH-MIG-03 — Migrador MongoDB → Amazon Cognito DEV

**Estado:** Plan automático implementado (03-A). Exportación (03-B) y reconciliación con SDK (03-C) pendientes de autorización.

**Ambiente:** exclusivamente DEV. No ejecutar en PROD.

---

## Arquitectura

```
scripts/migration/cognito/
├── models.ts              — Tipos de datos del migrador
├── utils.ts               — Funciones puras compartidas
├── mongo-client.ts        — Conexión MongoDB con TLS obligatorio
├── validate-users.ts      — Clasificación de registros (AUTH-MIG-02)
├── migration-plan.ts      — Plan completo sin allowlist; verificación de consistencia
├── export-cognito-csv.ts  — Generación del CSV de importación
├── csv-validator.ts       — Verificación independiente del CSV generado
├── reconcile-users.ts     — Reconciliación post-importación
├── run-migration.ts       — CLI principal: --plan habilitado, --export y --reconcile bloqueados
└── discover-users.ts      — Diagnóstico directo de MongoDB (estadísticas sin validación completa)
```

El migrador reutiliza completamente la validación de AUTH-MIG-02. No duplica lógica de conexión, validación ni generación de usernames.

---

## Flujo completo

```
1. npm run migration:plan          ← lee MongoDB, valida, clasifica, genera plan
2. Revisar reporte de elegibilidad
3. [03-B] Obtener autorización explícita para exportar
4. [03-B] npm run migration:export ← BLOQUEADO en código
5. Importación manual en AWS Console
6. [03-C] npm run migration:reconcile ← BLOQUEADO en código
7. Revisar reporte de reconciliación
```

Los pasos 3–7 requieren autorización explícita y están bloqueados en código.

---

## Comandos disponibles

```bash
# Plan completo — habilitado
npm run migration:plan

# Exportar CSV con hashes — BLOQUEADO
npm run migration:export

# Reconciliar post-importación — BLOQUEADO
npm run migration:reconcile
```

Variables de entorno requeridas para `migration:plan`:

```bash
MONGO_URI=mongodb://...?ssl=true   # TLS obligatorio
MONGO_DB=<nombre-base-de-datos>
OUTPUT_DIR=/tmp/fz-migration       # opcional, predeterminado: /tmp/fz-migration
```

---

## Modo plan

Lee todos los usuarios de MongoDB automáticamente. No requiere archivo allowlist ni selección manual de ObjectIds.

Clasifica cada usuario:

| Elegibilidad | Descripción |
|---|---|
| `ELIGIBLE` | Supera todas las validaciones técnicas y no tiene conflictos de email. Requiere autorización operativa para exportar. |
| `INELIGIBLE` | No cumple las validaciones técnicas (no READY, hash incompatible, inactivo, etc.) |
| `DUPLICATE_EMAIL` | El email aparece en más de un registro de MongoDB. Bloqueado hasta resolver titularidad. |

El reporte incluye:
- `planId`: identificador único de la ejecución (UUID v4)
- `planDigest`: SHA-256 determinista del contenido del plan (mongoIds, emails, elegibilidad, bcryptCost — ordenados por mongoId)
- Estadísticas de validación y elegibilidad

**`ELIGIBLE` significa elegibilidad técnica, no autorización comercial o de seguridad.**

### Limitación conocida de planDigest

`planDigest` incluye `bcryptCost` pero no el valor del hash. No detecta una modificación de contraseña que conserve el mismo costo bcrypt. La verificación de integridad byte a byte del hash se realiza en `validateCsv()` al momento de exportar, comparando el CSV contra los usuarios autorizados en MongoDB.

---

## Integridad de la exportación (03-B)

Antes de habilitar `--export`, el flujo deberá:

1. Re-leer MongoDB (no confiar en el plan anterior).
2. Llamar `verifyPlanConsistency(currentValidated, approvedPlanDigest)` — falla si algún registro cambió.
3. Generar el CSV con `exportCognitoCsv(..., { dryRun: false })`.
4. Llamar `validateCsv(csvPath, authorizedUsers)` — verifica cabecera, filas, usernames, hashes byte a byte.
5. Almacenar `csvSha256` en manifest privado (`0o600`). No imprimirlo en logs.
6. Si cualquier paso falla, no entregar el CSV como válido.

El CSV contiene hashes bcrypt — material altamente sensible. Debe eliminarse inmediatamente después de la importación.

---

## Importación Cognito (manual, 03-B)

**No ejecutar desde código ni desde CI.**

1. Acceder a Amazon Cognito → User Pools → `facturazen-users-dev` (us-west-2)
2. Pestaña "Users" → "Import users"
3. Seleccionar algoritmo: **BCRYPT**
4. Seleccionar rol IAM de importación DEV
5. Cargar el CSV generado por `migration:export`
6. Iniciar el Import Job manualmente
7. Revisar el log de errores antes de proceder a la reconciliación

---

## Reconciliación (03-C)

La reconciliación verificará para cada usuario importado:

- Que el username `fz-<objectId>` exista en Cognito
- Que el `sub` asignado sea recuperable
- Que el estado de la cuenta sea el esperado
- Que no existan conflictos de identidad

Requiere integrar `@aws-sdk/client-cognito-identity-provider` (ya autorizado).

---

## Seguridad

- MongoDB: credenciales read-only, TLS obligatorio, sin modificaciones
- Cognito: DEV exclusivamente, sin operaciones de escritura automáticas
- Archivos: `0o600` para archivos sensibles, `0o700` para directorios
- Creación exclusiva: flag `wx` — no sobrescribe archivos existentes
- Protección contra symlinks en rutas de entrada y salida
- Errores sanitizados: sin URIs, credenciales ni hashes en logs
- No generar CSV sensible durante CI

---

## Restricciones operativas

- No exportar automáticamente todos los usuarios READY
- No fusionar usuarios con emails duplicados
- No crear DynamoDB ni infraestructura adicional
- No modificar PROD
- No hacer merge automático sin revisión
