# AUTH-MIG-04 — Habilitación operativa MongoDB → Cognito DEV

**Estado:** Completado. CLI `--export` habilitado. Quality gate verde (46 suites / 1410 tests).

**Ambiente:** exclusivamente DEV. No ejecutar en PROD.

**Rama:** `feature/auth-mig-04-cognito-dev-execution`

---

## Qué implementa este incremento

AUTH-MIG-04 habilita el CLI operativo `npm run migration:export` conectando el flujo
`authorizeAndExport()` (implementado y verificado en AUTH-MIG-03) con un punto de entrada
CLI seguro que valida el ambiente DEV antes de ejecutar.

### Archivos nuevos o modificados

| Archivo | Cambio |
|---|---|
| `scripts/migration/cognito/cognito-config.ts` | Nuevo — validación de configuración Cognito DEV |
| `scripts/migration/cognito/run-migration.ts` | Modificado — desbloquea `--export` |
| `tests/migration/cognito-config.test.ts` | Nuevo — 17 pruebas unitarias |
| `tests/migration/e2e-export-cli.test.ts` | Nuevo — 20 pruebas E2E del CLI |

---

## Flujo operativo completo

### 1. Generar el plan

```bash
MONGO_URI="mongodb+srv://<user>:<pass>@<host>/<db>?retryWrites=true" \
MONGO_DB="<nombre-db>" \
OUTPUT_DIR="/tmp/fz-migration" \
npm run migration:plan
```

Produce: `/tmp/fz-migration/migration-plan-<timestamp>.json` (0o600)

El plan incluye `planDigest`, `planId`, elegibilidad de cada usuario y estadísticas.
No contiene hashes de contraseñas.

### 2. Revisar el plan y seleccionar el lote

Abrir el archivo del plan y seleccionar hasta 5 `mongoId` con `eligibility: "ELIGIBLE"`.
No seleccionar usuarios con `eligibility: "DUPLICATE_EMAIL"` ni `"INELIGIBLE"`.

### 3. Crear el archivo de aprobación

```typescript
import { createApproval } from './scripts/migration/cognito/export-authorization.js';

const result = createApproval(
  '/tmp/fz-migration/approval.json',   // fuera del repositorio
  '<planDigest del plan>',
  new Set(['<mongoId1>', '<mongoId2>']),
  '<nombre-operador>',
);
```

O manualmente crear `/tmp/fz-migration/approval.json` con estructura:

```json
{
  "planDigest": "<planDigest exacto del plan>",
  "approvedMongoIds": ["<mongoId1>", "<mongoId2>"],
  "approvedBy": "<nombre-operador>",
  "approvedAt": "<ISO 8601>"
}
```

Permisos: `chmod 600 /tmp/fz-migration/approval.json`

### 4. Ejecutar la exportación autorizada

```bash
MONGO_URI="mongodb+srv://<user>:<pass>@<host>/<db>?retryWrites=true" \
MONGO_DB="<nombre-db>" \
OUTPUT_DIR="/tmp/fz-migration" \
PLAN_PATH="/tmp/fz-migration/migration-plan-<timestamp>.json" \
APPROVAL_PATH="/tmp/fz-migration/approval.json" \
COGNITO_USER_POOL_ID="us-west-2_pIZfZtFpx" \
COGNITO_REGION="us-west-2" \
npm run migration:export
```

El CLI ejecuta en secuencia:
1. Verifica `COGNITO_REGION=us-west-2` y formato del User Pool ID.
2. Verifica `PLAN_PATH` y `APPROVAL_PATH` configurados.
3. Conecta a MongoDB (solo lectura, TLS obligatorio).
4. Relee y revalida todos los usuarios actuales.
5. Llama `authorizeAndExport()` que ejecuta los 4 pasos de verificación.
6. Cierra la conexión MongoDB en `finally`.
7. Registra resultado sin hashes, emails ni contenido CSV.

### 5. Validar resultados

El CLI imprime:
```
[OK] Exportación completada:
  Lote             : batch-<timestamp>-<uuid>
  Usuarios aprobados: <N>
  Exportados       : <N>
  Omitidos         : <M>
  Integridad CSV   : SHA-256 verificado
  Artefactos en    : /tmp/fz-migration/batch-<timestamp>-<uuid>
```

Verificar manualmente:
```bash
ls -la /tmp/fz-migration/batch-*/
# Todos los archivos deben tener permisos 600
# El directorio debe tener permisos 700
```

Artefactos generados:
- `cognito-import.csv` — CSV listo para importación manual (contiene hashes)
- `export-manifest.json` — SHA-256 del CSV, planDigest, mongoIds aprobados
- `migration-manifest.json` — un registro por usuario (sin hashes)
- `migration-report.json` — contadores agregados (sin hashes)
- `migration-exceptions.json` — usuarios no exportados con razones

### 6. Preparar la importación manual en Cognito DEV

La importación en Cognito DEV es un paso **manual y separado**:

1. Acceder a la consola AWS → Cognito → User Pool `facturazen-users-dev` (`us-west-2_pIZfZtFpx`).
2. Crear un Import Job con el archivo `cognito-import.csv`.
3. Ejecutar el Import Job.
4. Verificar el resultado en la consola.
5. **Eliminar el CSV inmediatamente** después de confirmar la importación.

No existe automatización de este paso en AUTH-MIG-04. La reconciliación posterior
requiere AUTH-MIG-04 03-C (pendiente).

### 7. Qué hacer ante errores

| Error | Causa probable | Acción |
|---|---|---|
| `COGNITO_REGION` no es `us-west-2` | Variable mal configurada | Corregir la variable |
| `PLAN_PATH` no configurado | Variable faltante | Configurar la ruta al plan |
| `No se pudo leer el archivo del plan` | Ruta incorrecta o permisos | Verificar ruta y `chmod 600` |
| `planDigest no coincide` | Plan modificado o aprobación incorrecta | Regenerar plan y aprobación |
| `difiere del plan aprobado` | MongoDB cambió entre plan y exportación | Regenerar plan |
| `lote supera el límite de 5` | Más de 5 mongoIds en la aprobación | Reducir el lote |
| `email duplicado` | Usuario aprobado con email compartido | Resolver titularidad primero |
| Staging dir residual (`.staging-*`) | Proceso interrumpido con SIGKILL | Eliminar manualmente |

### 8. Identificar y eliminar artefactos sensibles

```bash
# Listar artefactos sensibles
find /tmp/fz-migration -name "*.csv" -o -name "approval.json"

# Eliminar CSV después de importar
shred -u /tmp/fz-migration/batch-*/cognito-import.csv

# Eliminar aprobación después de usar
shred -u /tmp/fz-migration/approval.json
```

---

## Controles de seguridad implementados

| Control | Implementación |
|---|---|
| Región DEV obligatoria | `parseCognitoConfig` rechaza cualquier región distinta a `us-west-2` |
| User Pool ID verificado | `verifyCognitoDevTarget` verifica prefijo de región y formato |
| Bloqueo PROD estructural | Lista de sufijos PROD en `verifyCognitoDevTarget` (extensible) |
| Plan y aprobación requeridos | CLI falla con `process.exit(1)` si faltan `PLAN_PATH` o `APPROVAL_PATH` |
| Relectura MongoDB en cada ejecución | `readMongoUsers` se llama en cada `--export` |
| Cierre MongoDB en `finally` | Garantizado incluso ante excepciones |
| Sin hooks de prueba en CLI | El CLI no importa ni construye `_validateCsvFn` ni `_renameFn` |
| Sin hashes en logs | El CLI no imprime contenido del CSV ni hashes |
| Sin emails en logs | El CLI no imprime emails individuales |
| Archivos sensibles fuera del repo | `validateOutputPath` rechaza rutas dentro del repositorio |

---

## Limitaciones conocidas y controles pendientes para PROD

| Limitación | Estado |
|---|---|
| `planDigest` no detecta cambio de hash con mismo costo bcrypt | Conocida y documentada; `validateCsv` verifica byte a byte |
| Verificación AWS real del User Pool ID (DescribeUserPool) | No implementada — requiere SDK Cognito (03-C) |
| Lista de User Pools PROD en `verifyCognitoDevTarget` | Vacía — completar cuando se conozcan los IDs de PROD |
| Reconciliación post-importación | No implementada (03-C pendiente) |
| Límite de 5 usuarios | Guard de piloto — aumentar con autorización explícita |
| `approvedBy` declarativo (no autenticado) | Documentado; el control real es el acceso al sistema de archivos |

---

## Métricas de calidad al cierre de AUTH-MIG-04

| Métrica | Valor |
|---|---|
| Suites | 46 |
| Tests | 1410 / 1410 (100% pass) |
| format:check | ✅ |
| lint | ✅ |
| typecheck | ✅ |
| build:lambda | ✅ |
| verify:lambda | ✅ |
| sam validate --lint | ✅ |

Pruebas nuevas: 17 (cognito-config.test.ts) + 20 (e2e-export-cli.test.ts) = 37 pruebas nuevas.
Pruebas anteriores de QA-E2E-01: 11 pruebas conservadas sin modificación.

---

## Restricción pendiente — 03-C Reconciliación Cognito

`--reconcile` permanece bloqueado en `run-migration.ts` con `process.exit(1)`.

Para habilitar la reconciliación se requiere:
1. Integrar `@aws-sdk/client-cognito-identity-provider`.
2. Implementar el adaptador real en `reconcile-users.ts` (interfaz ya definida).
3. Verificar para cada usuario importado: username existe, `sub` recuperable,
   estado de cuenta esperado, sin conflictos de identidad.
4. Autorización operativa explícita del equipo.

**Los usuarios no deben declararse migrados hasta completar la reconciliación.**
