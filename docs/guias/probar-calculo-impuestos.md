# Cómo probar el cálculo de impuestos

## Requisitos

```bash
npm run build
```

## Script base

Crea un archivo `.mjs` temporal (no incluir en el repositorio):

```js
import { handler } from './dist/infrastructure/http/calculator.js';

async function invocar(body) {
  const result = await handler({
    routeKey: 'POST /v1/calculos/documento',
    rawPath: '/v1/calculos/documento',
    requestContext: {
      requestId: 'local-001',
      http: { method: 'POST', path: '/v1/calculos/documento' },
    },
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    isBase64Encoded: false,
  });
  return JSON.parse(result.body);
}
```

Prerequisito: `npm run build:lambda`. Ejecutar con:

```bash
node <archivo>.mjs
```

---

## Casos

### IVA 13% — código `01`, tarifa `08`

```js
const r = invocar({
  tipoDocumento: 'FE',
  lineas: [{
    numeroLinea: 1,
    cantidad: '1',
    precioUnitario: '10000',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
  }],
});

console.log(r.lineas[0].impuestos[0].monto); // "1300.00000"
console.log(r.lineas[0].montoTotalLinea);    // "11300.00000"
```

### IVA 4% reducido — código `01`, tarifa `04`

```js
const r = invocar({
  tipoDocumento: 'FE',
  lineas: [{
    numeroLinea: 1,
    cantidad: '1',
    precioUnitario: '10000',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
  }],
});

console.log(r.lineas[0].impuestos[0].monto); // "400.00000"
console.log(r.lineas[0].montoTotalLinea);    // "10400.00000"
```

### Exento — código `01`, tarifa `10`

```js
const r = invocar({
  tipoDocumento: 'FE',
  lineas: [{
    numeroLinea: 1,
    cantidad: '1',
    precioUnitario: '10000',
    impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
  }],
});

console.log(r.lineas[0].impuestos[0].monto); // "0.00000"
console.log(r.lineas[0].montoTotalLinea);    // "10000.00000"
```

### IVA bienes usados — código `08`, con `factorCalculoIVA`

No usa `codigoTarifaIVA` ni `tarifa`.

```js
const r = invocar({
  tipoDocumento: 'FE',
  lineas: [{
    numeroLinea: 1,
    cantidad: '1',
    precioUnitario: '10000',
    impuestos: [{ codigo: '08', factorCalculoIVA: '0.1300' }],
  }],
});

console.log(r.lineas[0].impuestos[0].monto); // "1300.00000"
```

### Código sin fórmula → error

```js
const r = invocar({
  tipoDocumento: 'FE',
  lineas: [{
    numeroLinea: 1,
    cantidad: '1',
    precioUnitario: '10000',
    impuestos: [{ codigo: '99', tarifa: '13.00' }],
  }],
});

console.log(r.error);  // "UNPROCESSABLE_REQUEST"
console.log(r.codigo); // "NORMATIVE_RULE_PENDING_VALIDATION"
```

---

## Qué observar en la respuesta

```json
{
  "numeroLinea": 1,
  "montoTotal": "10000.00000",
  "subTotal": "10000.00000",
  "baseImponible": "10000.00000",
  "impuestos": [{
    "codigo": "01",
    "codigoTarifaIVA": "08",
    "monto": "1300.00000",
    "esAsumidoPorEmisor": false
  }],
  "impuestoNeto": "1300.00000",
  "montoTotalLinea": "11300.00000"
}
```

| Campo | Descripción |
|---|---|
| `monto` | Impuesto calculado |
| `impuestoNeto` | Impuesto después de exoneraciones |
| `baseImponible` | Base sobre la que se calculó el IVA |
| `montoTotalLinea` | Precio final con impuesto incluido |
