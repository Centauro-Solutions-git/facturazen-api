# Makefile — SAM build para facturazen-api
#
# SAM CLI invoca el target `build-<LogicalId>` cuando BuildMethod: makefile.
# El artefacto final debe copiarse a $(ARTIFACTS_DIR).
#
# Ambas Lambdas comparten el mismo código fuente compilado (dist/).
# SAM invoca cada target de forma independiente con su propio ARTIFACTS_DIR.
#
# Referencia: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/building-custom-runtimes.html

.PHONY: build-CalculadoraLineaFunction build-CalculadoraDocumentalFunction

# ── Lambda de cálculo por línea ───────────────────────────────────────────────
build-CalculadoraLineaFunction:
	# 1. Compilar TypeScript → dist/
	node node_modules/typescript/bin/tsc --project tsconfig.build.json
	# 2. Instalar dependencias de producción en dist/
	cp package.json dist/package.json
	cp package-lock.json dist/package-lock.json
	npm ci --prefix dist --omit=dev --ignore-scripts --no-audit --no-fund
	# 3. Copiar artefacto completo al directorio que SAM espera
	cp -r dist/. $(ARTIFACTS_DIR)/

# ── Lambda de cálculo documental ──────────────────────────────────────────────
# Mismo proceso de build: ambas Lambdas comparten el código fuente.
# SAM copia el artefacto a directorios separados para cada función.
build-CalculadoraDocumentalFunction:
	# 1. Compilar TypeScript → dist/ (idempotente si ya fue compilado)
	node node_modules/typescript/bin/tsc --project tsconfig.build.json
	# 2. Instalar dependencias de producción en dist/
	cp package.json dist/package.json
	cp package-lock.json dist/package-lock.json
	npm ci --prefix dist --omit=dev --ignore-scripts --no-audit --no-fund
	# 3. Copiar artefacto completo al directorio que SAM espera
	cp -r dist/. $(ARTIFACTS_DIR)/
