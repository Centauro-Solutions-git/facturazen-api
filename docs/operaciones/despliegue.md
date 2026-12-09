# Despliegue — `facturazen-api` (DT-04)

## Estado

| Componente | Estado |
| :--- | :--- |
| `template.yaml` (SAM) | ✅ Definido |
| `samconfig.toml` | ✅ Definido |
| `Makefile` (SAM BuildMethod) | ✅ Definido |
| `scripts/build-lambda.sh` | ✅ Definido |
| `scripts/verify-lambda-artifact.sh` | ✅ Definido |
| Handler Lambda | ✅ Implementado (existente) |
| CI GitHub Actions (`ci.yml`) | ✅ Definido |
| Deploy DEV (`deploy-dev.yml`) | ✅ Definido |
| Deploy PROD (`deploy-prod.yml`) | ✅ Definido |
| Bootstrap IAM (`scripts/aws/infra/bootstrap-iam.yml`) | ✅ Definido |
| Stack DEV desplegada en AWS | ⏳ Pendiente de primer despliegue |
| Stack PROD desplegada en AWS | ⏳ Pendiente |
| Roles IAM creados en AWS | ⏳ Prerrequisito pendiente |
| Entornos GitHub configurados | ⏳ Prerrequisito pendiente |

---

## Arquitectura de empaquetado

El artefacto Lambda es autónomo: contiene el código compilado TypeScript y las
dependencias de producción (`decimal.js`, `zod`) dentro de `dist/node_modules/`.

```
dist/
├── infrastructure/http/lambda.handler.js   ← handler ESM
├── application/
├── domain/
├── node_modules/
│   ├── decimal.js/
│   └── zod/
├── package.json
└── package-lock.json
```

SAM CLI usa `BuildMethod: makefile`. El `Makefile` invoca `npm run build:lambda`
(que ejecuta `scripts/build-lambda.sh`) y copia el resultado a `$(ARTIFACTS_DIR)`.

### Alternativas evaluadas

| Opción | Descripción | Decisión |
| :--- | :--- | :--- |
| `npm ci --omit=dev` en `dist/` | Instala solo prod deps. Sin herramientas adicionales. | ✅ **Elegida** |
| esbuild bundle | Un archivo JS con todo incluido. Requiere esbuild como devDep. | Descartada: complejidad ESM innecesaria para 2 deps |
| SAM esbuild nativo | SAM gestiona esbuild. Requiere SAM CLI en build local. | Descartada: dependencia de SAM CLI para build local |

---

## Arquitectura de despliegue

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
  desempaquetar artefacto SAM del CI
  OIDC → facturazen-api-deploy-dev
  sam deploy --config-file samconfig.toml --template-file .aws-sam/build/template.yaml
  smoke test: lambda invoke + HTTPS SigV4
       │
       ▼
Lambda Function URL (AuthType: AWS_IAM)
  https://<id>.lambda-url.us-west-2.on.aws
```

### Rama predeterminada y workflow_run

La rama predeterminada de este repositorio es **`develop`**.

`workflow_run` evalúa los workflows desde la rama predeterminada del repositorio.
Esto significa:

- `deploy-dev.yml` (escucha `branches: [develop]`) se activa correctamente porque
  existe en `develop` (rama predeterminada).
- `deploy-prod.yml` (escucha `branches: [main]`) también se activa correctamente
  porque GitHub lo evalúa desde `develop` (rama predeterminada), no desde `main`.

Ambos workflows deben existir en la rama predeterminada (`develop`) para funcionar.

---

## Prerrequisitos en AWS

### 1. Verificar sub OIDC de GitHub (OBLIGATORIO antes del bootstrap)

Antes de desplegar `bootstrap-iam.yml`, verificar el formato real del `sub` OIDC
que GitHub emite para este repositorio.

Crear un workflow temporal en este repositorio (no en facturazen-web):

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
          # Solo imprimir el campo sub — no el token completo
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

Ejecutar manualmente desde `develop` (workflow_dispatch). Revisar el campo `sub`.
Eliminar el workflow temporal después de verificar.

**No imprimir el token JWT completo en logs.** No asumir roles de otros proyectos.

### 2. Verificar proveedor OIDC de GitHub

El proveedor OIDC ya fue creado por `facturazen-web`. Verificar que existe:

```bash
aws iam list-open-id-connect-providers \
  --profile centauro \
  --query "OpenIDConnectProviderList[?contains(Arn,'token.actions.githubusercontent.com')]"
```

Si no existe, crearlo:

```bash
aws iam create-open-id-connect-provider \
  --url https://token.actions.githubusercontent.com \
  --client-id-list sts.amazonaws.com \
  --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 \
  --profile centauro
```

### 3. Crear roles IAM de despliegue

Desplegar el template `scripts/aws/infra/bootstrap-iam.yml` **una sola vez**:

```bash
# Verificar sub OIDC primero (paso 1)
# Luego desplegar en us-west-2 (los roles son globales IAM, la región es solo para el stack)
aws cloudformation deploy \
  --template-file scripts/aws/infra/bootstrap-iam.yml \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --capabilities CAPABILITY_NAMED_IAM \
  --profile centauro

# Obtener ARNs de los roles creados
aws cloudformation describe-stacks \
  --stack-name facturazen-api-iam-bootstrap \
  --region us-west-2 \
  --query "Stacks[0].Outputs" \
  --profile centauro
```

Los outputs son:
- `DeployRoleDevArn` → usar como `AWS_DEPLOY_ROLE_ARN` en el environment `dev` de GitHub
- `DeployRoleProdArn` → usar como `AWS_DEPLOY_ROLE_ARN` en el environment `prod` de GitHub

---

## Prerrequisitos en GitHub

### Rama predeterminada

`workflow_run` solo activa workflows que existen en la **rama predeterminada** del
repositorio. Verificar que `main` (o la rama predeterminada configurada) contiene
`deploy-dev.yml` y `deploy-prod.yml`.

Si la rama predeterminada es `develop`, los workflows de deploy deben existir allí.

### Entorno `dev`

1. Settings → Environments → New environment → `dev`
2. No requiere revisores (despliegue automático al merge en `develop`)
3. Agregar secret: `AWS_DEPLOY_ROLE_ARN` = ARN del rol `facturazen-api-deploy-dev`

### Entorno `prod`

1. Settings → Environments → New environment → `prod`
2. Agregar revisores requeridos (aprobación manual antes de desplegar)
3. Restringir a rama `main`
4. Agregar secret: `AWS_DEPLOY_ROLE_ARN` = ARN del rol `facturazen-api-deploy-prod`

### Reglas de protección de ramas (recomendadas)

Configurar en Settings → Branches:

- `develop`: requerir PR, requerir Quality Gate exitoso antes de merge
- `main`: requerir PR desde `develop`, requerir Quality Gate exitoso, requerir aprobación

---

## Instalación de AWS SAM CLI

```bash
# macOS
brew install aws-sam-cli

# Linux
pip install aws-sam-cli

# Verificar
sam --version
```

---

## Comandos locales

### Validar template

```bash
sam validate --lint
```

### Build Lambda (TypeScript + dependencias de producción)

```bash
npm run build:lambda
```

### Verificar artefacto Lambda de forma aislada

```bash
npm run verify:lambda
```

### SAM build (para despliegue)

```bash
npm run build:lambda   # Prepara dist/ con dependencias
sam build --config-env dev
```

### Despliegue DEV local (requiere perfil "centauro")

```bash
npm run build:lambda
sam build --config-env dev
AWS_PROFILE=centauro sam deploy --config-env dev
```

### Consultar outputs de la stack DEV

```bash
aws cloudformation describe-stacks \
  --stack-name facturazen-api-dev \
  --region us-west-2 \
  --query "Stacks[0].Outputs" \
  --profile centauro
```

---

## Invocar el endpoint

La Lambda Function URL usa `AuthType: AWS_IAM`. Las solicitudes deben firmarse con AWS Signature Version 4.

### Opción A — Invocación directa Lambda (sin HTTP, para diagnóstico)

```bash
aws lambda invoke \
  --function-name facturazen-api-dev \
  --region us-west-2 \
  --payload '{"routeKey":"GET /health","rawPath":"/health","requestContext":{"requestId":"local","http":{"method":"GET","path":"/health"}}}' \
  --cli-binary-format raw-in-base64-out \
  --profile centauro \
  response.json && cat response.json
```

### Opción B — awscurl (HTTP firmado con SigV4)

```bash
pip install awscurl
awscurl \
  --service lambda \
  --region us-west-2 \
  --profile centauro \
  -X GET \
  https://<id>.lambda-url.us-west-2.on.aws/health
```

### Opción C — Desde código (SDK AWS v3)

Los consumidores deben usar `@aws-sdk/signature-v4` para firmar las solicitudes HTTP. Ver documentación de AWS SDK v3.

---

## Visualizar logs

```bash
aws logs tail /aws/lambda/facturazen-api-dev \
  --follow \
  --region us-west-2 \
  --profile centauro
```

---

## Rollback

El método más seguro es hacer `git revert` del commit problemático en `develop` y dejar que el workflow `deploy-dev.yml` se ejecute automáticamente tras el Quality Gate.

Para rollback manual inmediato:

```bash
git checkout <sha-anterior>
npm run build:lambda
sam build --config-env dev
AWS_PROFILE=centauro sam deploy --config-env dev
```

---

## Gestión DEV y PROD

| Aspecto | DEV | PROD |
| :--- | :--- | :--- |
| Trigger | Push a `develop` (via `workflow_run`) | Push a `main` + aprobación manual |
| Región | `us-west-2` | `us-east-1` |
| Stack | `facturazen-api-dev` | `facturazen-api-prod` |
| Función | `facturazen-api-dev` | `facturazen-api-prod` |
| Rol IAM deploy | `facturazen-api-deploy-dev` | `facturazen-api-deploy-prod` |
| Rol IAM ejecución | `facturazen-api-lambda-dev` | `facturazen-api-lambda-prod` |
| Memoria | 256 MB | 512 MB |
| Timeout | 10 s | 15 s |
| Retención logs | 30 días | 90 días |

---

## Seguridad del endpoint

`AuthType: AWS_IAM` — solo identidades AWS con permiso `lambda:InvokeFunctionUrl` pueden invocar el endpoint. No es accesible públicamente desde un navegador sin configuración adicional.

Para habilitar acceso desde aplicaciones web o móviles sin firma AWS, se requiere una decisión explícita de arquitectura (fuera del alcance de DT-04).

---

## Seguridad del pipeline CI/CD

Los workflows `deploy-dev.yml` y `deploy-prod.yml` verifican antes de obtener credenciales AWS:

1. Evento de origen `push` (no `pull_request` ni `workflow_dispatch` externo)
2. Repositorio de origen coincide con el repositorio oficial (bloquea forks)
3. Rama exacta autorizada (`develop` para DEV, `main` para PROD)
4. Quality Gate concluido con `success`
5. SHA del workflow_run coincide con el HEAD actual de la rama (bloquea despliegues obsoletos)
6. Integridad del artefacto (handler, dependencias, template.yaml)

Los valores no confiables (`head_branch`, `head_repository.full_name`, `conclusion`) se pasan
como variables de entorno, no interpolados directamente en scripts shell.

### Protección contra despliegues obsoletos

`cancel-in-progress: false` encola despliegues pero no garantiza orden cronológico
si dos runs se solapan. La verificación de SHA resuelve esto: si el SHA del
workflow_run no coincide con el HEAD actual de la rama, el despliegue se omite
con un mensaje auditable. El run del commit más reciente desplegará correctamente.
