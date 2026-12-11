# AUTH-MIG-02 — Migrador MongoDB → Amazon Cognito

Herramienta de migración de usuarios de Factura Zen desde MongoDB hacia Amazon Cognito User Pool.

**Estado:** implementación completa. Listo para primera ejecución controlada en DEV.

**Esta herramienta no importa usuarios automáticamente.** El modo `dry-run` es el predeterminado y el único habilitado en esta fase.

---

## Resultado del primer dry-run DEV

Ejecutado contra MongoDB DEV (276 documentos reales). Sin datos sensibles.

| Categoría | Registros |
|---|---|
| Total | 276 |
| READY | 274 |
| REQUIRES_REVIEW | 1 |
| UNSUPPORTED_HASH | 1 |
| INVALID_EMAIL | 0 |
| INCOMPLETE_RECORD | 0 |
| Grupos email duplicado | 10 |
| Registros duplicados | 22 |

`READY` significa que el registro supera las validaciones técnicas. No implica autorización para importar sin revisión de identidad.

---

## Arquitectura

```
scripts/migration/cognito/
├── models.ts             — Tipos de datos (MongoUser, ValidatedUser, etc.)
├── utils.ts              — Funciones puras: username, validación, escape CSV, validateOutputPath
├── validate-users.ts     — Clasificación de registros MongoDB
├── export-cognito-csv.ts — Generación del CSV de importación Cognito
├── reconcile-users.ts    — Verificación post-importación
├── run-migration.ts      — CLI principal (--dry-run implementado)
└── discover-users.ts     — Lectura de estadísticas MongoDB (requiere confirmación interactiva)

tests/migration/
├── validate-users.test.ts
├── export-cognito-csv.test.ts
├── reconcile-users.test.ts
└── utils.test.ts
```

El migrador es completamente independiente del Tax Calculator (`CalculatorFunction`).
No modifica el dominio tributario ni el bundle Lambda.

---

## Modelo de identidad

| Campo | Valor |
|---|---|
| Clave estable | `users._id` (ObjectId MongoDB) |
| Username Cognito | `fz-<objectId hex en minúsculas>` |
| Ejemplo | `fz-507f1f77bcf86cd799439011` |

El username es determinista: el mismo ObjectId siempre produce el mismo username.
No se usa email, identificación personal ni número de contrato como identificador técnico.

---

## Variables de entorno

```bash
# Requeridas para run-migration y discover-users
MONGO_URI=mongodb+srv://<usuario>:<password>@<host>/<db>
MONGO_DB=<nombre-base-de-datos>
OUTPUT_DIR=/tmp/fz-migration   # opcional, predeterminado: /tmp/fz-migration

# Requeridas para reconcile (operaciones con Cognito) — fase futura
AWS_REGION=us-west-2
COGNITO_USER_POOL_ID=<user-pool-id>
```

Nunca hardcodear credenciales. Usar variables de entorno o AWS Secrets Manager.

**Credenciales MongoDB requeridas:** usuario dedicado con privilegio `read` exclusivamente sobre la base DEV. Sin permisos de escritura.

---

## Comandos disponibles

```bash
# Descubrir estadísticas de usuarios en MongoDB (requiere MONGO_URI, MONGO_DB)
# Solicita confirmación interactiva antes de conectar
npm run migration:discover

# Dry-run: valida usuarios y genera reporte, manifest y excepciones sin escribir CSV con hashes
# Requiere: MONGO_URI, MONGO_DB
# Opcional: OUTPUT_DIR (predeterminado: /tmp/fz-migration)
npm run migration:dry-run

# Exportar CSV de importación Cognito — BLOQUEADO en esta fase
npm run migration:export

# Reconciliar usuarios importados con Cognito — BLOQUEADO en esta fase
npm run migration:reconcile
```

`migration:export` y `migration:reconcile` están explícitamente bloqueados y terminan con error si se invocan.

---

## Archivos generados por dry-run

El dry-run genera tres archivos en `OUTPUT_DIR`, todos con permisos `0o600`:

| Archivo | Contenido | Sensible |
|---|---|---|
| `migration-report-<timestamp>.json` | Contadores agregados por categoría | Bajo |
| `migration-manifest-<timestamp>.json` | Un registro por usuario: ObjectId, username, email normalizado, estado | Medio |
| `migration-exceptions-<timestamp>.json` | Registros no READY con razones de exclusión | Medio |

El directorio de salida se crea con permisos `0o700`. No se genera CSV con hashes en dry-run.

---

## Seguridad

- **MongoDB:** solo lectura. TLS requerido — la URI debe usar `mongodb+srv://`, `tls=true` o `ssl=true`. Rechazadas: `tls=false`, `ssl=false`, `tlsInsecure=true`, `tlsAllowInvalidCertificates=true`, `tlsAllowInvalidHostnames=true`. Conexiones sin cifrado o con verificación deshabilitada son rechazadas.
- **Credenciales:** usuario MongoDB dedicado con privilegio `read` exclusivamente en la base DEV.
- **Errores sanitizados:** los mensajes de error del driver MongoDB se sanitizan antes de imprimirse. No se registran URIs, credenciales, hashes ni emails en logs de diagnóstico.
- **Archivos de salida:** creación exclusiva (flag `wx`) — se rechaza si el archivo ya existe o si la ruta es un enlace simbólico. Permisos `0o600` desde la creación.
- **Hashes bcrypt:** nunca se registran en logs ni en reportes. Solo aparecen en el CSV de importación (dryRun=false).
- **Directorio de salida:** permisos `0o700`. Se rechaza si apunta dentro del repositorio o si es un enlace simbólico.
- **Dry-run predeterminado:** no escribe archivos con credenciales.

### Archivos sensibles

El CSV de importación contiene hashes bcrypt y debe tratarse como material altamente sensible:

- Generarlo en un directorio fuera del repositorio (p. ej. `/tmp/fz-migration/`).
- Eliminarlo inmediatamente después de la importación en Cognito.
- No compartirlo por canales no cifrados.
- No incluirlo en artefactos CI/CD.

---

## Clasificación de registros

| Estado | Descripción |
|---|---|
| `READY` | Registro válido, listo para exportar |
| `INVALID_EMAIL` | Email ausente o con formato inválido |
| `UNSUPPORTED_HASH` | Hash no compatible con Cognito (incluye el registro de 121 chars) |
| `INCOMPLETE_RECORD` | ObjectId, email o hash ausente |
| `REQUIRES_REVIEW` | `active=false` (inactivo) o campo `active` ausente |

Los registros con email duplicado se detectan en la fase de exportación y se excluyen del CSV.

---

## Módulo compartido de conexión

`mongo-client.ts` centraliza la lógica de conexión usada por `run-migration.ts` y `discover-users.ts`:

- `evaluateTls(uri)` — valida TLS y rechaza opciones inseguras
- `createMongoClient(uri)` — valida TLS y crea el cliente
- `sanitizeMongoError(msg)` — elimina URIs y credenciales de mensajes de error

---

## Contexto DEV confirmado (PoC)

- User Pool: `facturazen-users-dev` (us-west-2)
- Importación bcrypt costo 10 y 12: exitosa
- Autenticaciones sin restablecimiento: exitosas
- Dos cuentas con el mismo email: importación y autenticación exitosas

---

## Próximos pasos

1. Ejecutar `migration:dry-run` contra MongoDB DEV y revisar el reporte.
2. Revisar manualmente los grupos de email duplicado (10 grupos, 22 registros).
3. Investigar el registro con hash de 121 caracteres.
4. Obtener autorización explícita del equipo para ejecutar `migration:export`.
5. Importar CSV en Cognito DEV y ejecutar `migration:reconcile` (pendiente de habilitar).

**No ejecutar en PROD hasta completar la validación en DEV.**
