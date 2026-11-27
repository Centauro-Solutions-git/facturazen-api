import { handler } from './dist/infrastructure/http/lambda.handler.js';

function invocar(path, body) {
    const result = handler({
        routeKey: `POST ${path}`,
        rawPath: path,
        requestContext: {
            requestId: 'local-001',
            http: { method: 'POST', path },
        },
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        isBase64Encoded: false,
    });
    return JSON.parse(result.body);
}

const payload = {
    tipoDocumento: 'FE',
    lineas: [
        {
            numeroLinea: 1,
            cantidad: '2',
            precioUnitario: '10000',
            detalle: 'Consulta médica',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
            numeroLinea: 2,
            cantidad: '1',
            precioUnitario: '50000',
            detalle: 'Laptop',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
        {
            numeroLinea: 3,
            cantidad: '5',
            precioUnitario: '3000',
            detalle: 'Cuadernos',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
        },
    ],
};

console.log('=== /v1/calculos/lineas ===');
console.log(JSON.stringify(invocar('/v1/calculos/lineas', payload), null, 2));

console.log('\n=== /v1/calculos/documento ===');
console.log(JSON.stringify(invocar('/v1/calculos/documento', payload), null, 2));