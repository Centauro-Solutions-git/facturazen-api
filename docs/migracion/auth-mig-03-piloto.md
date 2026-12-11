# AUTH-MIG-03 — Piloto controlado MongoDB → Amazon Cognito DEV

**Estado:** AUTH-MIG-03-A implementado. 03-B (exportación) y 03-C (reconciliación con SDK) pendientes de autorización.

**Ambiente:** exclusivamente DEV. No ejecutar en PROD.

---

## Arquitectura

```
scripts/migration/cognito/
├── models.ts              — Tipos de datos (incluye PilotBatchEntry, PilotPlanResult)
├── utils.ts               — Funciones puras compartidas
├── mongo-client.ts        — Conexión MongoDB con TLS obligatorio
├── validate-users.ts      — Clasificación de registros (AUTH-MIG-02)
├── export-cognito-csv.ts  — Generación del CSV de importación (AUTH-MIG-02)
├── reconcile-users.ts     — Reconciliación post-importación (AUTH-MIG-02)
├── pilot-allowlist.ts     — Lectura y validación del archivo allowlist
├── pilot-plan.ts          — Lógica pura de planificación del lote
├── run-migration.ts       — CLI dry-run completo (AUTH-MIG-02)
└── run-pilot.ts           — CLI del piloto: --plan habilitado, --export y --reconcile bloqueados
```

El piloto reutiliza completamente la validación de AUTH-MIG-02. No duplica lógica de conexión, validación ni generación de usernames.

---

## Flujo completo

```
1. Preparar allowlist (archivo JSON privado, 0o600, fuera del repo)
2. npm run pilot:plan -- --allowlist /ruta/privada/allowlist.json
3. Revisar reporte de elegibilidad
4. [03-B] Obtener autorización explícita para el lote
5. [03-B] npm run pilot:export -- --allowlist /ruta/privada/allowlist.json
6. Importación manual en AWS Console (ver sección "Importación Cognito")
7. [03-C] npm run pilot:reconcile -- --allowlist /ruta/privada/allowlist.json
8. Revisar reporte de reconciliación
```

Los pasos 4–8 requieren autorización explícita y están bloqueados en código.

---

## Comandos disponibles

```bash
# Planificar un lote (habilitado)
npm run pilot:plan -- --allowlist /ruta/privada/allowlist.json

# Exportar CSV con hashes (BLOQUEADO — requiere cambio de código y autorización)
npm run pilot:export -- --allowlist /ruta/privada/allowlist.json

# Reconciliar post-importación (BLOQUEADO — requiere 03-C)
npm run pilot:reconcile -- --allowlist /ruta/privada/allowlist.json
```

Variables de entorno requeridas para `pilot:plan`:

```bash
MONGO_URI=mongodb://...?ssl=true   # TLS obligatorio
MONGO_DB=<nombre-base-de-datos>
OUTPUT_DIR=/tmp/fz-pilot           # opcional, predeterminado: /tmp/fz-pilot
```

---

## Preparación del lote

### Formato del archivo allowlist

```json
{
  "objectIds": [
    "507f1f77bcf86cd799439011",
    "507f1f77bcf86cd799439012"
  ]
}
```

### Requisitos del archivo

- Ubicación: fuera del repositorio (p. ej. `/tmp/fz-pilot/allowlist.json`)
- Permisos: exactamente `0o600` (`chmod 600 allowlist.json`)
- No es un enlace simbólico
- Máximo 5 ObjectIds por lote
- Sin duplicados
- Todos deben ser ObjectIds válidos (24 caracteres hexadecimales)

### Crear el archivo

```bash
# Crear directorio privado
mkdir -p /tmp/fz-pilot
chmod 700 /tmp/fz-pilot

# Crear allowlist con ObjectIds autorizados
cat > /tmp/fz-pilot/allowlist.json << 'EOF'
{
  "objectIds": [
    "<objectId-1>",
    "<objectId-2>"
  ]
}
EOF
chmod 600 /tmp/fz-pilot/allowlist.json
```

---

## Modo plan

El modo `plan` evalúa la elegibilidad técnica de cada usuario seleccionado:

| Elegibilidad | Descripción |
|---|---|
| `ELIGIBLE` | Supera todas las validaciones técnicas y no tiene conflictos de email. Requiere autorización operativa para exportar. |
| `INELIGIBLE` | No cumple las validaciones técnicas (no READY, hash incompatible, inactivo, etc.) |
| `DUPLICATE_EMAIL` | El email aparece en más de un registro de MongoDB. Bloqueado hasta resolver titularidad. |
| `NOT_FOUND` | El ObjectId no existe en MongoDB. |

El reporte incluye:
- `batchId`: identificador único de la ejecución (UUID v4)
- `planDigest`: SHA-256 del contenido no-sensible del plan (reproducible para verificación)
- `cognitoCollisionCheck: NOT_EXECUTED` — la verificación contra Cognito se implementará en 03-C

**`ELIGIBLE` significa elegibilidad técnica, no autorización comercial o de seguridad.**

---

## Exportación protegida (03-B — pendiente)

El modo `--export` está bloqueado directamente en código. Para habilitarlo se requiere:

1. Completar las pruebas sintéticas de importación.
2. Obtener autorización explícita del equipo para el lote específico.
3. Modificar el código para desbloquear el modo (requiere PR revisado).

El CSV generado:
- Contiene hashes bcrypt — material altamente sensible
- Se genera con permisos `0o600` en directorio `0o700`
- Se crea con flag exclusivo (`wx`) — no sobrescribe archivos existentes
- Nunca se genera dentro del repositorio
- Debe eliminarse inmediatamente después de la importación

---

## Importación Cognito (manual)

**No ejecutar desde código ni desde CI.**

Pasos para importación manual en AWS Console:

1. Acceder a Amazon Cognito → User Pools → `facturazen-users-dev` (us-west-2)
2. Pestaña "Users" → "Import users"
3. Seleccionar algoritmo: **BCRYPT**
4. Seleccionar rol IAM: usar el rol de importación existente de DEV
5. Cargar el CSV generado por `pilot:export`
6. Iniciar el Import Job manualmente
7. Monitorear el estado hasta completar
8. Verificar cantidades: importados vs. fallidos

**No asumir que un trabajo completado significa que todos los usuarios se importaron correctamente.**
Revisar el log de errores del Import Job antes de proceder a la reconciliación.

---

## Reconciliación (03-C — pendiente)

La reconciliación verificará para cada usuario importado:

- Que el username `fz-<objectId>` exista en Cognito
- Que el `sub` asignado por Cognito sea recuperable
- Que el estado de la cuenta sea el esperado
- Que no existan conflictos de identidad

La reconciliación es idempotente: ejecutarla dos veces produce el mismo resultado.

El registro de reconciliación se protege como información sensible (`0o600`).

---

## Identidad y JWT (futuro)

El username determinista `fz-<objectId>` permite recuperar el ObjectId de MongoDB desde un token Cognito validado criptográficamente. Esta integración **no está implementada** y requiere:

1. Validación criptográfica del JWT (verificación de firma con JWKS del User Pool)
2. Extracción del claim `cognito:username` del token validado
3. Parseo del ObjectId desde el username (`fz-<hex>` → `<hex>`)
4. Decisión sobre si usar `sub` o `username` como identificador estable

No usar claims de tokens sin validación criptográfica previa.

---

## Seguridad

- MongoDB: credenciales read-only, TLS obligatorio, sin modificaciones
- Cognito: DEV exclusivamente, sin operaciones de escritura automáticas
- Archivos: `0o600` para archivos sensibles, `0o700` para directorios
- Creación exclusiva: flag `wx` — no sobrescribe archivos existentes
- Protección contra symlinks en rutas de entrada y salida
- Errores sanitizados: sin URIs, credenciales ni hashes en logs
- No imprimir ObjectIds reales en logs generales
- No generar CSV sensible durante CI

---

## Restricciones operativas

- Máximo 5 usuarios por lote piloto
- No exportar automáticamente los 274 usuarios READY
- No fusionar usuarios con emails duplicados
- No fusionar por identificación personal o comercial
- No crear DynamoDB ni infraestructura adicional
- No modificar PROD
- No hacer merge automático sin revisión

---

## Pendientes para 03-B y 03-C

**03-B (exportación):**
- Desbloquear modo `--export` tras autorización explícita
- Validar que el lote aprobado coincide con el `batchId` del plan
- Generar CSV exclusivamente para ObjectIds ELIGIBLE del lote autorizado
- Documentar procedimiento de eliminación segura del CSV

**03-C (reconciliación con SDK):**
- Integrar `@aws-sdk/client-cognito-identity-provider` (ya autorizado)
- Implementar adaptador real de Cognito para `reconcile-users.ts`
- Verificar región y User Pool antes de cualquier consulta
- Validar preflight de permisos IAM
- Generar registro de reconciliación por lote
- Documentar investigación sobre claims JWT y estabilidad del `sub`
