#!/usr/bin/env bash
# scripts/build-lambda.sh
# Construye el artefacto Lambda autónomo en dist/.
#
# Pasos:
#   1. Compila TypeScript (src/ → dist/) con tsconfig.build.json.
#   2. Copia package.json y package-lock.json a dist/.
#   3. Instala solo dependencias de producción dentro de dist/.
#   4. Verifica que los dos handlers y las dependencias críticas existen.
#
# CalculatorFunction usa este artefacto. SAM copia dist/ al directorio
# de la función durante sam build.
#
# Uso:
#   npm run build:lambda
#   bash scripts/build-lambda.sh
#
# Requisitos: Node.js ≥ 20, npm ≥ 10.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="${REPO_ROOT}/dist"

echo "[1/4] Compilando TypeScript..."
node "${REPO_ROOT}/node_modules/typescript/bin/tsc" --project "${REPO_ROOT}/tsconfig.build.json"

echo "[2/4] Copiando manifiestos npm a dist/..."
cp "${REPO_ROOT}/package.json" "${DIST}/package.json"
cp "${REPO_ROOT}/package-lock.json" "${DIST}/package-lock.json"

echo "[3/4] Instalando dependencias de producción en dist/..."
npm ci \
  --prefix "${DIST}" \
  --omit=dev \
  --ignore-scripts \
  --no-audit \
  --no-fund

echo "[4/4] Verificando artefacto..."

HANDLER="${DIST}/infrastructure/http/calculator.js"
if [ ! -f "${HANDLER}" ]; then
  echo "[ERROR] Handler no encontrado: ${HANDLER}"
  exit 1
fi

DECIMAL="${DIST}/node_modules/decimal.js/decimal.js"
if [ ! -f "${DECIMAL}" ]; then
  echo "[ERROR] decimal.js no encontrado en dist/node_modules/"
  exit 1
fi

ZOD="${DIST}/node_modules/zod/package.json"
if [ ! -f "${ZOD}" ]; then
  echo "[ERROR] zod no encontrado en dist/node_modules/"
  exit 1
fi

if grep -q "^\"use strict\"" "${HANDLER}"; then
  echo "[ERROR] ${HANDLER} usa CJS (\"use strict\"). Se esperaba ESM."
  exit 1
fi
if ! grep -q "^import " "${HANDLER}"; then
  echo "[ERROR] ${HANDLER} no contiene sentencias import ESM."
  exit 1
fi

echo "[OK] Artefacto Lambda listo en dist/"
echo "     Handler    : ${HANDLER}"
echo "     decimal.js : $(cat "${DIST}/node_modules/decimal.js/package.json" | python3 -c "import sys,json; print(json.load(sys.stdin)['version'])")"
echo "     zod        : $(cat "${DIST}/node_modules/zod/package.json" | python3 -c "import sys,json; print(json.load(sys.stdin)['version'])")"
