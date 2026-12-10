# AUTH-MIG-02 — Migrador MongoDB → Amazon Cognito

Herramienta de migración de usuarios de Factura Zen desde MongoDB hacia Amazon Cognito User Pool.

**Estado:** implementación inicial completada. Pendiente de ejecución controlada en DEV.

**Esta herramienta no importa usuarios automáticamente.** El modo `dry-run` es el predeterminado.

---

## Arquitectura

```
scripts/migration/cognito/
├── models.ts            — Tipos de datos (MongoUser, ValidatedUser, etc.)
├── utils.ts             — Funciones puras: username, validación, escape CSV
├── validate-users.ts    — Clasificación de registros MongoDB
├── export-cognito-csv.ts — Generación del CSV de importación Cognito
├── reconcile-users.ts   — Verificación post-importación
└── discover-users.ts    — Lectura de estadísticas MongoDB (requiere mongodb)

tests/migration/
├── validate-users.test.ts
├── export-cognito-csv.test.ts
└── reconcile-users.test.ts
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
# Requeridas para discover-users y operaciones con MongoDB
MONGO_URI=mongodb+srv://<usuario>:<password>@<host>/<db>?tls=true
MONGO_DB=<nombre-base-de-datos>

# Requeridas para reconcile (operaciones con Cognito)
AWS_REGION=us-west-2
COGNITO_USER_POOL_ID=<user-pool-id>
```

Nunca hardcodear credenciales. Usar variables de entorno o AWS Secrets Manager.

---

## Comandos disponibles

```bash
# Descubrir estadísticas de usuarios en MongoDB (requiere MONGO_URI, MONGO_DB)
npm run migration:discover

# Dry-run: valida y genera reporte/manifest sin escribir CSV con hashes
npm run migration:dry-run

# Exportar CSV de importación Cognito (requiere autorización explícita)
npm run migration:export

# Reconciliar usuarios importados con Cognito
npm run migration:reconcile
```

> `migration:dry-run` y `migration:export` requieren implementar `run-migration.ts`
> con los parámetros `--dry-run`, `--export` y `--reconcile` en la siguiente fase.

---

## Seguridad

- MongoDB: solo lectura. TLS habilitado en la URI de conexión.
- CSV de importación: permisos `0o600`, generado **fuera del repositorio**.
- Hashes bcrypt: nunca se registran en logs ni en reportes.
- Dry-run predeterminado: no escribe archivos con credenciales.
- Ruta de salida validada: lanza si apunta dentro del repositorio.
- Sin conectividad real a MongoDB ni AWS en pruebas CI.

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
| `REQUIRES_REVIEW` | Campo `status` ausente u otras condiciones que requieren revisión manual |

Los registros con email duplicado se detectan en la fase de exportación y se excluyen del CSV.

---

## Contexto DEV confirmado (PoC)

- User Pool: `facturazen-users-dev` (us-west-2)
- Importación bcrypt costo 10 y 12: exitosa
- Autenticaciones sin restablecimiento: exitosas
- Dos cuentas con el mismo email: importación y autenticación exitosas

---

## Próximos pasos

1. Implementar `run-migration.ts` con CLI completa (`--dry-run`, `--export`, `--reconcile`).
2. Instalar `mongodb` como devDependency para habilitar `migration:discover`.
3. Ejecutar `migration:dry-run` contra MongoDB DEV y revisar el reporte.
4. Revisar manualmente los grupos de email duplicado (10 grupos, 22 registros).
5. Investigar el registro con hash de 121 caracteres.
6. Ejecutar `migration:export` con autorización explícita del equipo.
7. Importar CSV en Cognito DEV y ejecutar `migration:reconcile`.

**No ejecutar en PROD hasta completar la validación en DEV.**
