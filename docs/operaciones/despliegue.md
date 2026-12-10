# Despliegue — `facturazen-api`

## Estado actual

| Componente | Estado |
| :--- | :--- |
| `template.yaml` (SAM) | ✅ Definido |
| `samconfig.toml` | ✅ Definido |
| `Makefile` (SAM BuildMethod) | ✅ Definido |
| `src/infrastructure/http/calculator.ts` | ✅ Implementado |
| CI GitHub Actions (`ci.yml`) | ✅ Definido |
| Deploy DEV (`deploy-dev.yml`) | ✅ Definido |
| Deploy PROD (`deploy-prod.yml`) | ✅ Definido |
| Bootstrap IAM (`scripts/aws/infra/bootstrap-iam.yml`) | ✅ Definido |
| Stack DEV (`facturazen-api-dev`, us-west-2) | ✅ Desplegada |
| Stack PROD (`facturazen-api-prod`, us-east-1) | ⏳ Pendiente |

---

## Arquitectura

```
GitHub push a develop
       │
       ▼
Quality Gate (ci.yml)
  format · lint · typecheck · test · coverage
  build:lambda · verify:lambda · sam validate · sam build
  empaquetar artefacto en tar con SHA-256
       │
       │ workflow_run (solo si CI exitoso, push, repo oficial, rama develop)
       ▼
Deploy DEV (deploy-dev.yml)
  verificaciones de seguridad (evento, repo, rama, Quality Gate)
  verificar SHA no obsoleto vs HEAD actual de develop
  desempaquetar artefacto SAM
  OIDC → facturazen-api-deploy-dev
  sam deploy
  smoke test: POST /v1/calculos/documento
       │
       ▼
API Gateway HTTP API + CalculatorFunction
  https://<id>.execute-api.us-west-2.amazonaws.com/v1/
```

### Recursos AWS por ambiente

| Aspecto | DEV | PROD |
| :--- | :--- | :--- |
| Trigger | Push a `develop` (via `workflow_run`) | Push a `main` + aprobación manual |
| Región | `us-west-2` | `us-east-1` |
| Stack | `facturazen-api-dev` | `facturazen-api-prod` |
| Función Lambda | `facturazen-api-calculator-dev` | `facturazen-api-calculator-prod` |
| Rol IAM deploy | `facturazen-api-deploy-dev` | `facturazen-api-deploy-prod` |
| Rol IAM ejecución | `facturazen-api-lambda-calculator-dev` | `facturazen-api-lambda-calculator-prod` |
| Autenticación | `NONE` (público HTTPS) | `AWS_IAM` (SigV4 requerido) |
| Memoria | 256 MB | 512 MB |
| Timeout | 10 s | 15 s |
| Retención logs | 30 días | 90 días |

### Artefacto Lambda

El artefacto es autónomo: código TypeScript compilado + dependencias de producción en `dist/node_modules/`.

```
dist/
├── infrastructure/http/calculator.js   ← handler ESM (CalculatorFunction)
├── application/
├── domain/
├── node_modules/
│   ├── decimal.js/
│   └── zod/
├── package.json
└── package-lock.json
```

SAM usa `BuildMethod: makefile`. El `Makefile` compila TypeScript, instala dependencias de producción y copia el resultado a `$(ARTIFACTS_DIR)`.

### Nota sobre el handler

Lambda Node.js divide el string del handler en el **último punto** para separar módulo de función exportada. El handler `infrastructure/http/calculator.handler` resuelve correctamente a:

- Módulo: `infrastructure/http/calculator` → `calculator.js`
- Export: `handler`

Nombres de archivo con puntos intermedios (ej. `lambda.linea.handler`) causan `Runtime.ImportModuleError` porque Lambda toma todo antes del primer punto como ruta del módulo.

### Arquitectura de autenticación (QA-CLEAN-01)

SAM transform evalúa las propiedades de `Auth` del `HttpApi` **antes** que CloudFormation, por lo que no acepta `!If` en ninguna propiedad de `Auth`, ni en `ApiId` de eventos, ni `Condition` en eventos. Además, el evento `HttpApi` en `AWS::Serverless::Function` genera una ruta adicional sin `AuthorizationType` definido, lo que produce ambigüedad en PROD.

La solución implementada usa dos rutas nativas condicionales mutuamente excluyentes, derivadas exclusivamente del parámetro `Environment`:

| Condición | Valor | Recurso activo | `AuthorizationType` |
| :--- | :--- | :--- | :--- |
| `IsDev` | `Environment=dev` | `CalculatorRouteDev` + `CalculatorPermissionDev` | `NONE` |
| `IsProd` | `Environment=prod` | `CalculatorRouteProd` + `CalculatorPermissionProd` | `AWS_IAM` |

`CalculatorFunction` no tiene evento `HttpApi` — la integración se gestiona mediante `CalculatorIntegration` (`AWS::ApiGatewayV2::Integration`) referenciado por ambas rutas. Los permisos `lambda:InvokeFunction` se crean explícitamente porque SAM no los genera automáticamente sin evento.

---

## Prerrequisitos (primera vez)

### 1. Verificar sub OIDC de GitHub

Antes de desplegar `bootstrap-iam.yml`, verificar el formato exacto del `sub` OIDC que GitHub emite para este repositorio. Crear un workflow temporal:

```yaml
# .github/workflows/debug-oidc-sub.yml  (eliminar después de verificar)
name: Debug OIDC sub
on:
  workflow_dispatch:
jobs:
  debug:
    runs-on: ubuntu-latest
    permissions:
      id-token: write
      contents: read
    steps:
      - name: Obtener sub del token OIDC
        run: |
          TOKEN=$(curl -sSf \
            -H "Authorization: bearer ${ACTIONS_ID_TOKEN_REQUEST_TOKEN}" \
            "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=sts.amazonaws.com" \
            | python3 -c "import sys,json; print(json.load(sys.stdin)['value'])")
          echo "${TOKEN}" | cut -d. -f2 | \
            python3 -c "
          import sys, json, base64
          p = sys.stdin.read().strip()
          p += '=' * (4 - len(p) % 4)
          payload = json.loads(base64.b64decode(p))
          print('sub:', payload.get('sub'))
          print('aud:', payload.get('aud'))
          "
```

Ejecutar manualmente desde `develop`. Eliminar el workflow después. No imprimir el token JWT completo.

### 2. Verificar proveedor OIDC de GitHub en AWS

```bash
aws iam list-open-id-connect-providers \
  --profile centauro \
  --query "OpenIDConnectProviderList[?contains(Arn,'token.actions.githubusercontent.com')]"
```

Si no existe:

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 \
  --profile centauro
```

### 3. Crear roles IAM de despliegue (bootstrap)

```bash
aws cloudformation deploy \
  --template-file scripts/aws/infra/bootstrap-iam.yml \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --capabilities CAPABILITY_NAMED_IAM \
  --profile centauro

# Obtener ARNs
aws cloudformation describe-stacks \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --query "Stacks[0].Outputs" \
  --profile centauro
```

Outputs:
- `DeployRoleDevArn` → secret `AWS_DEPLOY_ROLE_ARN` en el environment `dev` de GitHub
- `DeployRoleProdArn` → secret `AWS_DEPLOY_ROLE_ARN` en el environment `prod` de GitHub

### 4. Configurar entornos en GitHub

**Environment `dev`:**
1. Settings → Environments → New environment → `dev`
2. Sin revisores requeridos (despliegue automático)
3. Secret: `AWS_DEPLOY_ROLE_ARN` = ARN de `facturazen-api-deploy-dev`

**Environment `prod`:**
1. Settings → Environments → New environment → `prod`
2. Revisores requeridos (aprobación manual)
3. Restringir a rama `main`
4. Secret: `AWS_DEPLOY_ROLE_ARN` = ARN de `facturazen-api-deploy-prod`

### Nota sobre workflow_run y rama predeterminada

La rama predeterminada de este repositorio es **`develop`**. `workflow_run` evalúa los workflows desde la rama predeterminada, por lo que `deploy-dev.yml` y `deploy-prod.yml` deben existir en `develop` para activarse — incluso `deploy-prod.yml` que escucha `branches: [main]`.

---

## Comandos locales

```bash
# Validar template SAM
sam validate --lint

# Compilar TypeScript + instalar dependencias de producción en dist/
npm run build:lambda

# Verificar que el handler carga correctamente de forma aislada
npm run verify:lambda

# SAM build (genera .aws-sam/build/)
sam build --config-env dev

# Despliegue DEV local (requiere perfil "centauro")
npm run build:lambda
sam build --config-env dev
AWS_PROFILE=centauro sam deploy --config-env dev

# Consultar outputs de la stack DEV
aws cloudformation describe-stacks \
  --stack-name facturazen-api-dev \
  --region us-west-2 \
  --query "Stacks[0].Outputs" \
  --profile centauro

# Ver logs en tiempo real
aws logs tail /aws/lambda/facturazen-api-calculator-dev \
  --follow \
  --region us-west-2 \
  --profile centauro
```

## Invocar el endpoint DEV

```bash
curl -X POST https://37u3pgyqfe.execute-api.us-west-2.amazonaws.com/v1/calculos/documento \
  -H 'Content-Type: application/json' \
  -d '{
    "tipoDocumento": "FE",
    "lineas": [{
      "numeroLinea": 1,
      "cantidad": "1",
      "precioUnitario": "1000",
      "impuestos": [{ "codigo": "01", "codigoTarifaIVA": "08", "tarifa": "13.00" }]
    }]
  }'
# Esperado: HTTP 200, resumen.totalComprobante = "1130.00000"
```

---

## Rollback

El método preferido es `git revert` en `develop` y dejar que el pipeline CI/CD despliegue automáticamente.

Para rollback manual inmediato:

```bash
git checkout <sha-anterior>
npm run build:lambda
sam build --config-env dev
AWS_PROFILE=centauro sam deploy --config-env dev
```

---

## Troubleshooting

Problemas encontrados durante el proceso de despliegue inicial (DT-04), documentados para referencia futura.

---

### `Runtime.ImportModuleError: Cannot find module 'X'`

**Síntoma:** La Lambda arranca y falla inmediatamente con este error en CloudWatch.

**Causa:** El string del `Handler` en `template.yaml` tiene puntos en el nombre del archivo. Lambda Node.js divide en el **primer** punto para separar la ruta del módulo del nombre del export. Por ejemplo, `infrastructure/http/lambda.linea.handler` resuelve a módulo `infrastructure/http/lambda` (no existe) en lugar de `infrastructure/http/lambda.linea`.

**Solución:** Los archivos handler no deben tener puntos en el nombre. Usar nombres simples como `calculator.ts` con handler `infrastructure/http/calculator.handler`.

---

### `SAM transform rechaza !If en propiedades de Auth`

**Síntoma:** `sam validate` o `sam deploy` falla con error de transform al intentar usar `!If` en `Auth`, `ApiId` de eventos, o `Condition` en eventos de una `AWS::Serverless::HttpApi`.

**Causa:** SAM transform evalúa las propiedades de `Auth` antes que CloudFormation resuelva las condiciones. No es un bug — es una limitación de diseño del transform.

**Solución:** Usar un único `HttpApi` sin `Auth` y sin eventos `HttpApi` en `CalculatorFunction`. Implementar la autenticación mediante rutas nativas condicionales: `CalculatorRouteDev` (`Condition: IsDev`, `AuthorizationType: NONE`) y `CalculatorRouteProd` (`Condition: IsProd`, `AuthorizationType: AWS_IAM`). CloudFormation resuelve condiciones en recursos nativos. Ver sección "Arquitectura de autenticación" más arriba.

---

### `AccessLogSettings.Format` rechazado por API Gateway

**Síntoma:** El deploy falla con error de validación en `AccessLogSettings.Format`.

**Causa:** El formato multilínea YAML (`>-`) introduce espacios o saltos de línea en el string, que API Gateway rechaza. El formato debe ser JSON en una sola línea.

**Solución:** Escribir el formato como string en una sola línea en el YAML:

```yaml
Format: '{"requestId":"$context.requestId","status":"$context.status"}'
```

---

### Stack en estado `ROLLBACK_COMPLETE`

**Síntoma:** `sam deploy` falla con `Stack is in ROLLBACK_COMPLETE state and can not be updated`.

**Causa:** Un deploy anterior falló y CloudFormation dejó la stack en estado `ROLLBACK_COMPLETE`. Este estado no permite updates — solo eliminación.

**Solución:** Eliminar la stack manualmente antes de volver a desplegar:

```bash
aws cloudformation delete-stack \
  --stack-name facturazen-api-dev \
  --region us-west-2 \
  --profile centauro

# Esperar a que se elimine completamente
aws cloudformation wait stack-delete-complete \
  --stack-name facturazen-api-dev \
  --region us-west-2 \
  --profile centauro
```

---

### Permisos IAM faltantes en el rol de despliegue

**Síntoma:** El deploy falla con `AccessDenied` en algún paso de CloudFormation.

**Causa:** El rol de despliegue (`facturazen-api-deploy-dev`) no tiene el permiso requerido para la operación que CloudFormation intenta ejecutar.

**Solución:** Agregar el permiso faltante en `scripts/aws/infra/bootstrap-iam.yml` y re-ejecutar el bootstrap:

```bash
aws cloudformation deploy \
  --template-file scripts/aws/infra/bootstrap-iam.yml \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --capabilities CAPABILITY_NAMED_IAM \
  --profile centauro
```

Permisos que requieren `resource: "*"` (no aceptan ARN específico):
- `logs:DescribeLogGroups` — API Gateway lo invoca internamente al configurar `AccessLogSettings`
- `logs:CreateLogDelivery` y relacionados (`GetLogDelivery`, `UpdateLogDelivery`, `DeleteLogDelivery`, `ListLogDeliveries`, `PutResourcePolicy`, `DescribeResourcePolicies`)

---

### `logs:DescribeLogGroups` con ARN específico falla

**Síntoma:** El deploy falla con `AccessDenied` en `logs:DescribeLogGroups` aunque el permiso esté definido con el ARN del log group.

**Causa:** API Gateway invoca `logs:DescribeLogGroups` internamente al configurar `AccessLogSettings`, y lo hace con un scope más amplio que el ARN específico del log group.

**Solución:** Definir el permiso con `Resource: "*"` en el bootstrap IAM.

---

### CloudWatch Logs role de cuenta ya existe

**Síntoma:** El deploy falla con error al intentar crear el rol de CloudWatch Logs para API Gateway, indicando que ya existe uno.

**Causa:** API Gateway requiere un único rol de cuenta para escribir logs en CloudWatch. Si ya existe (creado por otro stack), no se puede crear otro.

**Solución:** No crear el rol en `template.yaml`. El rol existente en la cuenta (`arn:aws:iam::191127002560:role/ftp-marketing-stack-ApiCloudWatchLogsRole-18I59TB8S1B7K`) ya está configurado y API Gateway lo usa automáticamente.

---

### Bootstrap IAM falla con `ResourceExistenceCheck` — roles ya existen

**Síntoma:** `aws cloudformation deploy` falla con `Validation failed with 2 error(s). The following validation(s) failed: [AWS::EarlyValidation::ResourceExistenceCheck]`.

**Causa:** Los roles `facturazen-api-deploy-dev` y `facturazen-api-deploy-prod` existen en IAM pero no están gestionados por el stack de CloudFormation (fueron creados manualmente o por un stack anterior eliminado).

**Solución:** Eliminar los roles manualmente y re-ejecutar el deploy:

```bash
# Eliminar políticas inline primero
aws iam delete-role-policy --role-name facturazen-api-deploy-dev --policy-name facturazen-api-deploy-dev-sam --profile centauro
aws iam delete-role-policy --role-name facturazen-api-deploy-prod --policy-name facturazen-api-deploy-prod-sam --profile centauro

# Eliminar roles
aws iam delete-role --role-name facturazen-api-deploy-dev --profile centauro
aws iam delete-role --role-name facturazen-api-deploy-prod --profile centauro

# Esperar que el stack en REVIEW_IN_PROGRESS se elimine (si aplica)
aws cloudformation wait stack-delete-complete \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --profile centauro

# Re-ejecutar bootstrap
aws cloudformation deploy \
  --template-file scripts/aws/infra/bootstrap-iam.yml \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --capabilities CAPABILITY_NAMED_IAM \
  --profile centauro
```

**Nota:** `bootstrap-iam.yml` tiene `DeletionPolicy: Retain` en ambos roles para permitir operaciones de import futuras si fuera necesario.

---

### Lambda retorna `null` con HTTP 200 (handler ESM síncrono)

**Síntoma:** El endpoint responde HTTP 200 pero el body es `null`. Los logs de CloudWatch no muestran ningún error.

**Causa:** Lambda Node.js con módulos ESM requiere que el handler sea `async`. Un handler síncrono en ESM retorna el valor directamente pero Lambda lo interpreta como `null` en lugar de la respuesta.

**Solución:** Declarar el handler como `async`:

```typescript
// eslint-disable-next-line @typescript-eslint/require-await
export async function handler(event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> {
```

El comentario ESLint es necesario porque la regla `@typescript-eslint/require-await` rechaza funciones `async` sin `await`.

---

### ESLint falla con errores de parsing en `.aws-sam/build/`

**Síntoma:** `npm run lint` falla con errores `Parsing error: ... was not found by the project service` para archivos en `.aws-sam/build/`.

**Causa:** `.aws-sam/` no estaba en la lista de `ignores` de `eslint.config.mjs`.

**Solución:** Agregar `.aws-sam/**` a los ignores en `eslint.config.mjs`:

```js
ignores: ['dist/**', 'node_modules/**', 'coverage/**', '.aws-sam/**', ...]
```

---

### Smoke test falla con HTTP 500 tras deploy exitoso

**Síntoma:** La infraestructura se despliega sin errores pero el smoke test retorna `{"message":"Internal Server Error"}`.

**Diagnóstico:** Ver logs de CloudWatch inmediatamente después del fallo:

```bash
aws logs tail /aws/lambda/facturazen-api-calculator-dev \
  --region us-west-2 \
  --since 10m \
  --format short \
  --profile centauro
```

**Causas comunes:**
- `Runtime.ImportModuleError` → ver sección de handler más arriba
- Error de importación de módulo interno → verificar que `npm run build:lambda` completó sin errores y que `dist/` contiene todos los archivos esperados
- Variable de entorno faltante → verificar `Environment.Variables` en `template.yaml`
