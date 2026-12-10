#!/usr/bin/env bash
# scripts/verify-lambda-artifact.sh
# Prueba de carga aislada del artefacto Lambda.
#
# Copia dist/ a un directorio temporal sin acceso al node_modules del
# repositorio y ejecuta una invocación real del handler.
# Falla si falta alguna dependencia o si el handler no carga correctamente.
#
# Invocación de verificación:
#   CalculatorFunction: POST /v1/calculos/documento con FE, 1 unidad a 1000, IVA 13%
#   Resultado esperado: totalVenta=1000.00000, totalImpuesto=130.00000, totalComprobante=1130.00000
#
# Uso:
#   npm run verify:lambda
#   bash scripts/verify-lambda-artifact.sh
#
# Prerrequisito: npm run build:lambda debe haberse ejecutado antes.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="${REPO_ROOT}/dist"
ISOLATED_DIR="$(mktemp -d)"

cleanup() {
  rm -rf "${ISOLATED_DIR}"
}
trap cleanup EXIT

echo "[1/3] Copiando artefacto a directorio aislado: ${ISOLATED_DIR}"
cp -r "${DIST}/." "${ISOLATED_DIR}/"

if [ -L "${ISOLATED_DIR}/node_modules" ]; then
  echo "[ERROR] node_modules es un symlink al repositorio — no es aislado"
  exit 1
fi

echo "[2/3] Verificando CalculatorFunction (POST /v1/calculos/documento)..."

RESULT=$(node --input-type=module <<EOF
import { handler } from '${ISOLATED_DIR}/infrastructure/http/calculator.js';

const event = {
  routeKey: 'POST /v1/calculos/documento',
  rawPath: '/v1/calculos/documento',
  requestContext: {
    requestId: 'verify-test',
    http: { method: 'POST', path: '/v1/calculos/documento' }
  },
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    tipoDocumento: 'FE',
    lineas: [{
      numeroLinea: 1,
      cantidad: '1',
      precioUnitario: '1000',
      impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }]
    }]
  }),
  isBase64Encoded: false
};

const response = await handler(event);

if (response.statusCode !== 200) {
  console.error('[ERROR] statusCode esperado 200, obtenido:', response.statusCode);
  console.error('Body:', response.body);
  process.exit(1);
}

const body = JSON.parse(response.body);
const resumen = body.resumen;

if (resumen.totalVenta !== '1000.00000') {
  console.error('[ERROR] totalVenta esperado 1000.00000, obtenido:', resumen.totalVenta);
  process.exit(1);
}
if (resumen.totalImpuesto !== '130.00000') {
  console.error('[ERROR] totalImpuesto esperado 130.00000, obtenido:', resumen.totalImpuesto);
  process.exit(1);
}
if (resumen.totalComprobante !== '1130.00000') {
  console.error('[ERROR] totalComprobante esperado 1130.00000, obtenido:', resumen.totalComprobante);
  process.exit(1);
}

console.log(JSON.stringify({ statusCode: response.statusCode, totalVenta: resumen.totalVenta, totalComprobante: resumen.totalComprobante }));
EOF
)

echo "[3/3] Resumen..."
echo "[OK] CalculatorFunction — carga aislada exitosa: ${RESULT}"
