# Makefile — SAM build para facturazen-api
#
# SAM CLI invoca el target `build-<LogicalId>` cuando BuildMethod: makefile.
# El artefacto final debe copiarse a $(ARTIFACTS_DIR).
#
# Referencia: https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/building-custom-runtimes.html

.PHONY: build-CalculatorFunction

build-CalculatorFunction:
	node node_modules/typescript/bin/tsc --project tsconfig.build.json
	cp package.json dist/package.json
	cp package-lock.json dist/package-lock.json
	npm ci --prefix dist --omit=dev --ignore-scripts --no-audit --no-fund
	cp -r dist/. $(ARTIFACTS_DIR)/
