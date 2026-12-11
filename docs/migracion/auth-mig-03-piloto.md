# AUTH-MIG-03 — Piloto de exportación MongoDB → Amazon Cognito DEV

**Estado:** QA-E2E-01 aprobado. Exportación real habilitada en AUTH-MIG-04 (03-B completado). Reconciliación Cognito no implementada (03-C pendiente).

**Ambiente:** exclusivamente DEV. No ejecutar en PROD.

**Rama:** `feature/auth-mig-03-cognito-pilot` → integrado en `feature/auth-mig-04-cognito-dev-execution`

---

## Arquitectura definitiva del migrador

```
scripts/migration/cognito/
├── models.ts               — Tipos de datos: MongoUser, ValidatedUser, ApprovalFile,
│                             ApprovedPlanFile, FullPlanEntry, ExportManifest,
│                             MigrationManifestEntry, MigrationReport
├── utils.ts                — Funciones puras: buildCognitoUsername, isValidObjectId,
│                             isValidEmail, normalizeEmail, analyzeBcryptHash,
│                             escapeCsvValue, findDuplicateEmails, validateOutputPath,
│                             CSV_HEADER
├── mongo-client.ts         — Conexión MongoDB con TLS obligatorio; evaluateTls,
│                             createMongoClient, sanitizeMongoError
├── validate-users.ts       — Clasificación de registros MongoDB (AUTH-MIG-02):
│                             validateUsers → ValidationSummary
├── migration-plan.ts       — Plan completo sin allowlist: buildFullPlan,
│                             computePlanDigest, verifyPlanConsistency
├── export-authorization.ts — Controles de autorización: loadAndVerifyPlan,
│                             createApproval, loadAndVerifyApproval,
│                             verifyBatchExact, authorizeAndExport
├── export-cognito-csv.ts   — Generación del CSV de importación Cognito:
│                             exportCognitoCsv (staging → rename atómico)
├── csv-validator.ts        — Verificación independiente del CSV generado:
│                             validateCsv (RFC 4180, hash byte a byte)
├── reconcile-users.ts      — Reconciliación post-importación (03-C, no habilitada)
├── run-migration.ts        — CLI: --plan habilitado; --export y --reconcile bloqueados
└── discover-users.ts       — Diagnóstico directo de MongoDB (estadísticas)
```

El migrador es completamente independiente del Tax Calculator (`CalculatorFunction`). No modifica el dominio tributario ni el bundle Lambda.

---

## Flujo Plan → Aprobación → Exportación → Validación → Publicación

### Visión general

```
MongoDB (solo lectura)
    │
    ▼
validateUsers()          ← AUTH-MIG-02: clasifica READY / INVALID_EMAIL /
    │                       UNSUPPORTED_HASH / INCOMPLETE_RECORD / REQUIRES_REVIEW
    ▼
buildFullPlan()          ← clasifica ELIGIBLE / INELIGIBLE / DUPLICATE_EMAIL
    │                       genera planId (UUID) y planDigest (SHA-256 determinista)
    ▼
[archivo plan.json]      ← 0o600, fuera del repositorio
    │
    ▼
createApproval()         ← operador declara qué mongoIds aprueba exportar
    │                       vincula aprobación al planDigest
    ▼
[archivo approval.json]  ← 0o600, fuera del repositorio
    │
    ▼
authorizeAndExport()     ← coordinadora única; ejecuta en secuencia:
    │   Paso 1: loadAndVerifyPlan   — digest interno + consistencia MongoDB
    │   Paso 2: loadAndVerifyApproval — planDigest coincide
    │   Paso 3: verifyBatchExact   — lote ⊆ ELIGIBLE, sin duplicados
    │   Paso 4: exportCognitoCsv   — staging → artefactos → rename atómico
    │
    ▼
[batchDir publicado]     ← batch-<timestamp>-<uuid>/, 0o700
    ├── cognito-import.csv        ← 0o600, hashes bcrypt
    ├── export-manifest.json      ← 0o600, SHA-256 del CSV, planDigest, mongoIds
    ├── migration-manifest.json   ← 0o600, un registro por usuario
    ├── migration-report.json     ← 0o600, contadores agregados
    └── migration-exceptions.json ← 0o600, registros no exportados con razones
```

### Detalle de cada paso

#### Paso 1 — loadAndVerifyPlan

Carga el plan desde disco y verifica integridad en dos sub-pasos:

- **Paso A (integridad interna):** recalcula `computePlanDigest(entries)` y lo compara con el `planDigest` declarado en el archivo. Detecta modificaciones del archivo del plan.
- **Paso B (consistencia MongoDB):** llama `verifyPlanConsistency(currentValidated, planDigest)`, que reconstruye el plan desde los usuarios actuales de MongoDB y compara el digest. Detecta cambios en MongoDB entre planificación y exportación (email modificado, usuario inactivado, hash cambiado con distinto costo, usuario eliminado).

#### Paso 2 — loadAndVerifyApproval

Carga el archivo de aprobación y verifica:
- `planDigest` coincide con el del plan verificado en el Paso 1.
- `approvedMongoIds` es un array no vacío de strings.
- `approvedBy` y `approvedAt` son strings no vacíos.

`approvedBy` es una declaración de responsabilidad del operador, no una credencial autenticada. No reemplaza los controles de acceso al sistema de archivos (`0o600`).

#### Paso 3 — verifyBatchExact

Verifica que el subconjunto aprobado sea válido:
- Cada `mongoId` aprobado existe en el plan.
- Cada `mongoId` aprobado tiene `eligibility = ELIGIBLE`.
- Ningún `mongoId` aprobado tiene `eligibility = DUPLICATE_EMAIL`.
- Los `cognitoUsername` son únicos dentro del lote aprobado.
- Permite subconjuntos explícitos del total de ELIGIBLE (no requiere aprobar todos).

#### Paso 4 — exportCognitoCsv (staging → publicación atómica)

1. Crea directorio de staging privado: `.staging-<uuid>/` (`0o700`), exclusivo por ejecución.
2. Genera todos los artefactos dentro del staging: reporte, manifest, excepciones, CSV.
3. Ejecuta `validateCsv(stagingCsv, exportableUsers)` — verificación independiente del CSV.
4. Verifica SHA-256 releyendo el archivo desde disco.
5. Escribe `export-manifest.json` con `csvSha256`, `planDigest`, `planId` y `approvedMongoIds`.
6. Publica con un único `rename(stagingDir, batchDir)` — atómico en POSIX.
7. Ante cualquier fallo: elimina el staging dir; los lotes ya publicados no se tocan.

---

## Controles de integridad

### planDigest

SHA-256 determinista calculado sobre `mongoId`, `cognitoUsername`, `normalizedEmail`, `eligibility` y `bcryptCost` de cada entrada, ordenadas por `mongoId`. Excluye `planId`, `generatedAt` y `passwordHash`.

**Limitación conocida:** `planDigest` incluye `bcryptCost` pero no el valor del hash. No detecta una modificación de contraseña que conserve el mismo costo bcrypt. La verificación byte a byte del hash se realiza en `validateCsv()`.

### validateCsv

Verificación independiente del CSV generado, sin depender del estado interno del exportador:
- Cabecera exacta de 22 columnas en el orden oficial del User Pool DEV.
- Una fila por usuario autorizado, sin filas vacías internas.
- `username` en el conjunto autorizado, sin duplicados.
- `email` coincide exactamente con el registrado en MongoDB.
- `email_verified = FALSE`, `cognito:mfa_enabled = FALSE`.
- `password_hash` con formato `$2a$` y preservación byte a byte del hash original.
- Parser RFC 4180: rechaza comillas sin cerrar y comillas mal posicionadas.

### SHA-256 del CSV

Calculado con `createHash('sha256')` sobre el contenido UTF-8 del archivo. Almacenado en `export-manifest.json` (`0o600`). Verificado internamente antes de publicar (relectura desde disco vs. resultado de `validateCsv`).

### Publicación atómica

Un único `rename(stagingDir, batchDir)` mueve el directorio completo. En sistemas POSIX, `rename` es atómico: el lote aparece completo o no aparece. Nunca existe un `batchDir` parcialmente poblado. Dos procesos concurrentes obtienen `runId` UUID distintos y publican en `batchDir` distintos sin colisión.

### Permisos

| Artefacto | Permisos |
|---|---|
| `batchDir/` | `0o700` |
| `cognito-import.csv` | `0o600` |
| `export-manifest.json` | `0o600` |
| `migration-manifest.json` | `0o600` |
| `migration-report.json` | `0o600` |
| `migration-exceptions.json` | `0o600` |
| `plan.json` | `0o600` |
| `approval.json` | `0o600` |

Todos los archivos se crean con flag `wx` (exclusivo): falla si el archivo ya existe o si la ruta es un enlace simbólico.

---

## Resultados de QA-E2E-01

### Alcance

Prueba de integración automatizada en `tests/migration/e2e-export.test.ts` que ejecuta el flujo completo con dos usuarios sintéticos (bcrypt costo 10 y costo 12) sin conexión real a MongoDB ni a AWS.

**Commit:** `1bb3bac` (flujo inicial) → `718c1ac` (corrección de casos negativos)

### Caso positivo — flujo completo

Ejecuta los 5 pasos reales sin mocks internos:

```
validateUsers → buildFullPlan → createApproval → authorizeAndExport → validateCsv
```

Verificaciones demostradas:
- Exactamente 2 filas de datos en el CSV.
- Cabecera oficial Cognito de 22 columnas en el orden exacto del User Pool DEV.
- Usernames deterministas `fz-<objectId>` correctos.
- Email de `Bob@Example.com` normalizado a `bob@example.com` en el CSV.
- Hashes bcrypt conservados byte a byte (costo 10 y costo 12).
- Sin usuarios adicionales ni duplicados (`usernameMatches.length === 2`).
- SHA-256 recomputado desde el contenido del CSV coincide con `result.csvSha256` y con `export-manifest.csvSha256`.
- `validateCsv` independiente: `ok=true`, 0 errores, 2 filas, 2 usernames únicos.
- `batchDir` con nombre `batch-<timestamp>-<uuid>` y permisos `0o700`.
- Todos los artefactos bajo el mismo `batchDir`.
- Sin staging dirs residuales.
- Sin hashes en reporte, manifest de migración ni export-manifest.
- Permisos `0o600` en CSV y export-manifest.

### Casos negativos — 9 escenarios

Todos abortan sin producir lote final:

| Escenario | Punto de fallo | Evidencia |
|---|---|---|
| Plan alterado (digest manipulado) | `loadAndVerifyPlan` Paso A | `reason` contiene `"no coincide"` |
| Aprobación con planDigest incorrecto | `loadAndVerifyApproval` | `reason` contiene `"planDigest"` |
| Usuario inexistente en el plan | `verifyBatchExact` | `reason` contiene el mongoId ausente |
| Usuario cambia de elegibilidad (READY → REQUIRES_REVIEW) | `loadAndVerifyPlan` Paso B | `reason` contiene `"difiere del plan aprobado"` |
| Email cambia entre plan y exportación | `loadAndVerifyPlan` Paso B | `reason` contiene `"difiere del plan aprobado"` |
| Usuario aprobado con email duplicado | `verifyBatchExact` | `reason` contiene `"duplicado"` |
| Lote > 5 usuarios | guard piloto en `exportCognitoCsv` | `reason` contiene `"límite de 5"` |
| `validateCsv` retorna `ok=false` | `exportCognitoCsv` (staging) | `validateCsvInvoked=true`; `reason` contiene `"validación independiente"` |
| `rename()` falla con ENOENT | `exportCognitoCsv` (publicación) | `renameInvoked=true`; staging eliminado; lote previo intacto |

Los dos últimos casos usan inyección de dependencia mínima (`_validateCsvFn` y `_renameFn` en `ExportOptions`) para demostrar que el flujo alcanza efectivamente esas etapas antes de abortar. En producción ambos campos son `undefined` y se usan las implementaciones reales.

### Verificación adicional

- `bcryptCost` detectado correctamente: costo 10 para `MONGO_USER_1`, costo 12 para `MONGO_USER_2`.

### Métricas de calidad al cierre de QA-E2E-01

| Métrica | Valor |
|---|---|
| Suites | 44 |
| Tests | 1371 / 1371 (100% pass) |
| format:check | ✅ |
| lint | ✅ |
| typecheck | ✅ |
| build:lambda | ✅ |
| verify:lambda | ✅ |
| sam validate --lint | ✅ |

---

## Restricciones pendientes

### 03-B — Exportación real (bloqueada en código)

`--export` en `run-migration.ts` llama `process.exit(1)` con mensaje explícito. Para habilitar la exportación real se requiere:

1. Desbloquear `--export` en `run-migration.ts` (cambio de código explícito).
2. Invocar `authorizeAndExport(planPath, approvalPath, validatedUsers, exportOptions)` con `planPath` y `approvalPath` leídos desde variables de entorno o argumentos CLI.
3. Autorización operativa explícita del equipo.
4. Revisión manual del plan antes de crear el archivo de aprobación.

El flujo de autorización (`loadAndVerifyPlan` → `createApproval` → `authorizeAndExport`) está completamente implementado y verificado. Solo falta el punto de entrada CLI.

### 03-C — Reconciliación Cognito (no implementada)

`--reconcile` en `run-migration.ts` llama `process.exit(1)` con mensaje explícito. La reconciliación requiere:

1. Integrar `@aws-sdk/client-cognito-identity-provider` (ya autorizado).
2. Implementar el adaptador real Cognito en `reconcile-users.ts`.
3. Verificar para cada usuario importado: username existe, `sub` recuperable, estado de cuenta esperado, sin conflictos de identidad.

`reconcile-users.ts` existe con la interfaz definida pero sin implementación del SDK.

---

## Riesgos conocidos y decisiones de diseño

### Riesgos

| Riesgo | Mitigación |
|---|---|
| Modificación de contraseña con mismo costo bcrypt no detectada por `planDigest` | `validateCsv` verifica el hash byte a byte al momento de exportar |
| Colisión de UUID en `batchDir` (probabilidad ~0) | `rename` falla si el destino existe; staging se limpia en el catch |
| Archivo de aprobación creado con `approvedBy` incorrecto | `approvedBy` es declarativo; el control real es el acceso al sistema de archivos (`0o600`) |
| Staging dir residual si el proceso es interrumpido con SIGKILL | El staging tiene prefijo `.staging-` y puede identificarse y eliminarse manualmente |
| CSV con hashes no eliminado después de la importación | Responsabilidad operativa; documentado en restricciones de seguridad |

### Decisiones de diseño

| Decisión | Justificación |
|---|---|
| `authorizeAndExport` como única función coordinadora | Evita que el llamador pueda saltarse pasos de verificación pasando `approvedPlan` o `approvedMongoIds` arbitrarios |
| `planDigest` excluye `passwordHash` | Los hashes nunca deben aparecer en archivos de plan ni en logs; la integridad del hash se verifica en `validateCsv` |
| Publicación por `rename` del directorio completo | Garantía POSIX de atomicidad; elimina la posibilidad de lotes parcialmente publicados |
| `_validateCsvFn` y `_renameFn` en `ExportOptions` | Inyección mínima para tests de integración; sin impacto en producción (ambos `undefined` por defecto) |
| Límite de 5 usuarios en el piloto | Guard explícito en `exportCognitoCsv`; rechaza lotes mayores con error descriptivo |
| `approvedBy` declarativo (no autenticado) | La autenticación real es el acceso al sistema de archivos; `approvedBy` es trazabilidad operativa |
| Staging dir con UUID | Dos procesos concurrentes no pueden colisionar; el UUID hace la colisión prácticamente imposible |

---

## Seguridad

- MongoDB: credenciales read-only, TLS obligatorio, sin modificaciones.
- Cognito: DEV exclusivamente, sin operaciones de escritura automáticas.
- Archivos sensibles: `0o600` desde la creación, flag `wx` (exclusivo), protección contra symlinks.
- Directorios: `0o700`.
- Errores sanitizados: sin URIs, credenciales ni hashes en logs.
- `validateOutputPath`: rechaza rutas dentro del repositorio y rutas con symlinks en componentes intermedios.
- CSV con hashes: generado fuera del repositorio; debe eliminarse inmediatamente después de la importación.
- No generar CSV sensible durante CI.

---

## Restricciones operativas

- No exportar automáticamente todos los usuarios READY.
- No fusionar usuarios con emails duplicados.
- No crear DynamoDB ni infraestructura adicional.
- No modificar PROD.
- No hacer merge automático sin revisión.
- No ejecutar `migration:export` ni `migration:reconcile` sin autorización explícita.
