#!/usr/bin/env bash
# scripts/verify-lambda-artifact.sh
# Prueba de carga aislada de ambos artefactos Lambda.
#
# Copia dist/ a un directorio temporal sin acceso al node_modules del
# repositorio y ejecuta invocaciones reales de cada handler.
# Falla si falta alguna dependencia o si algún handler no carga correctamente.
#
# Invocaciones de verificación:
#   - CalculadoraLineaFunction: POST /v1/calculos/lineas con FE, 1 unidad a 1000, IVA 13%
#     Resultado esperado: montoTotal=1000.00000, monto IVA=130.00000, montoTotalLinea=1130.00000
#   - CalculadoraDocumentalFunction: POST /v1/calculos/documento con FE, 1 unidad a 1000, IVA 13%
#     Resultado esperado: totalVenta=1000.00000, totalImpuesto=130.00000, totalComprobante=1130.00000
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

echo "[1/5] Copiando artefacto a directorio aislado: ${ISOLATED_DIR}"
cp -r "${DIST}/." "${ISOLATED_DIR}/"

if [ -L "${ISOLATED_DIR}/node_modules" ]; then
  echo "[ERROR] node_modules es un symlink al repositorio — no es aislado"
  exit 1
fi

# ── Verificación del handler de cálculo por línea ────────────────────────────

echo "[2/5] Verificando CalculadoraLineaFunction (POST /v1/calculos/lineas)..."

RESULT_LINEA=$(node --input-type=module <<EOF
import { handler } from '${ISOLATED_DIR}/infrastructure/http/lambda.linea.js';

const event = {
  routeKey: 'POST /v1/calculos/lineas',
  rawPath: '/v1/calculos/lineas',
  requestContext: {
    requestId: 'verify-linea-test',
    http: { method: 'POST', path: '/v1/calculos/lineas' }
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

const response = handler(event);

if (response.statusCode !== 200) {
  console.error('[ERROR] CalculadoraLineaFunction statusCode esperado 200, obtenido:', response.statusCode);
  console.error('Body:', response.body);
  process.exit(1);
}

const body = JSON.parse(response.body);
const linea = body.lineas[0];

if (linea.montoTotal !== '1000.00000') {
  console.error('[ERROR] montoTotal esperado 1000.00000, obtenido:', linea.montoTotal);
  process.exit(1);
}
if (linea.impuestos[0].monto !== '130.00000') {
  console.error('[ERROR] monto IVA esperado 130.00000, obtenido:', linea.impuestos[0].monto);
  process.exit(1);
}
if (linea.montoTotalLinea !== '1130.00000') {
  console.error('[ERROR] montoTotalLinea esperado 1130.00000, obtenido:', linea.montoTotalLinea);
  process.exit(1);
}

console.log(JSON.stringify({ statusCode: response.statusCode, montoTotal: linea.montoTotal, montoTotalLinea: linea.montoTotalLinea }));
EOF
)

echo "     Respuesta línea: ${RESULT_LINEA}"

# ── Verificación del handler de cálculo documental ───────────────────────────

echo "[3/5] Verificando CalculadoraDocumentalFunction (POST /v1/calculos/documento)..."

RESULT_DOCUMENTAL=$(node --input-type=module <<EOF
import { handler } from '${ISOLATED_DIR}/infrastructure/http/lambda.documental.js';

const event = {
  routeKey: 'POST /v1/calculos/documento',
  rawPath: '/v1/calculos/documento',
  requestContext: {
    requestId: 'verify-documental-test',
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

const response = handler(event);

if (response.statusCode !== 200) {
  console.error('[ERROR] CalculadoraDocumentalFunction statusCode esperado 200, obtenido:', response.statusCode);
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

echo "     Respuesta documental: ${RESULT_DOCUMENTAL}"

# ── Verificación de aislamiento ───────────────────────────────────────────────

echo "[4/5] Verificando aislamiento (sin acceso a node_modules del repositorio)..."

STATUS_LINEA=$(echo "${RESULT_LINEA}" | python3 -c "import sys,json; print(json.load(sys.stdin)['statusCode'])")
STATUS_DOCUMENTAL=$(echo "${RESULT_DOCUMENTAL}" | python3 -c "import sys,json; print(json.load(sys.stdin)['statusCode'])")

if [ "${STATUS_LINEA}" != "200" ]; then
  echo "[ERROR] CalculadoraLineaFunction falló con statusCode ${STATUS_LINEA}"
  exit 1
fi

if [ "${STATUS_DOCUMENTAL}" != "200" ]; then
  echo "[ERROR] CalculadoraDocumentalFunction falló con statusCode ${STATUS_DOCUMENTAL}"
  exit 1
fi

echo "[5/5] Resumen de verificación..."
echo "[OK] CalculadoraLineaFunction    — carga aislada exitosa (statusCode=200)"
echo "[OK] CalculadoraDocumentalFunction — carga aislada exitosa (statusCode=200)"
echo "[OK] Ambos handlers ejecutables sin node_modules del repositorio"
