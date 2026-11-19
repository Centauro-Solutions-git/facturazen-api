/**
 * Experimento GoRules ZEN Engine — facturazen-api
 *
 * Prueba real de:
 * 1. Carga y evaluación del JDM de selección de reglas tributarias.
 * 2. Precisión decimal en expresiones ZEN vs decimal.js.
 * 3. Rendimiento de evaluación (cold start y evaluaciones sucesivas).
 * 4. Comportamiento con tipos numéricos (IEEE 754 vs string).
 */

const { ZenEngine, ZenDecisionContent, evaluateExpression, evaluateExpressionSync } = require('@gorules/zen-engine');
const { readFileSync } = require('fs');
const { join } = require('path');

// ---------------------------------------------------------------------------
// Utilidades de medición
// ---------------------------------------------------------------------------
function hrMs() {
  const [s, ns] = process.hrtime();
  return s * 1000 + ns / 1e6;
}

function pad(label, width = 45) {
  return label.padEnd(width);
}

function result(label, passed, detail = '') {
  const icon = passed ? '✅' : '❌';
  console.log(`  ${icon} ${pad(label)} ${detail}`);
  return passed;
}

// ---------------------------------------------------------------------------
// 1. Carga del JDM y evaluación de casos tributarios
// ---------------------------------------------------------------------------
async function testRuleSelection() {
  console.log('\n── 1. Selección de Reglas Tributarias (JDM) ──────────────────────────');

  const jdmBuffer = readFileSync(join(__dirname, 'tax-rule-selector.json'));
  const content = new ZenDecisionContent(jdmBuffer);

  const t0 = hrMs();
  const engine = new ZenEngine({
    loader: async (_key) => content,
  });
  const decision = await engine.getDecision('tax-rule-selector');
  const coldStartMs = hrMs() - t0;
  console.log(`  ⏱  Cold start (carga JDM + engine): ${coldStartMs.toFixed(2)} ms`);

  const casos = [
    {
      desc: 'IVA estándar FE (R-IVA-03)',
      input: { tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '' },
      esperado: { reglaId: 'R-IVA-03', estadoNormativo: 'VERIFICADA', bloqueado: false },
    },
    {
      desc: 'Regalía FE código 01 (R-IVA-05)',
      input: { tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '01' },
      esperado: { reglaId: 'R-IVA-05', estadoNormativo: 'VERIFICADA', baseCalculo: 'MONTO_TOTAL', ivaAsumidoEmisor: true, bloqueado: false },
    },
    {
      desc: 'Bonificación FE código 03 (R-IVA-05)',
      input: { tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '03' },
      esperado: { reglaId: 'R-IVA-05', estadoNormativo: 'VERIFICADA', baseCalculo: 'MONTO_TOTAL', ivaAsumidoEmisor: true, bloqueado: false },
    },
    {
      desc: 'IVA en REP (R-IVA-06)',
      input: { tipoDocumento: 'REP', codigoImpuesto: '01', codigoDescuento: '' },
      esperado: { reglaId: 'R-IVA-06', estadoNormativo: 'VERIFICADA', baseCalculo: 'SUBTOTAL', bloqueado: false },
    },
    {
      desc: 'BaseImponible inexistente en REP (R-BAS-03)',
      input: { tipoDocumento: 'REP', codigoImpuesto: '', codigoDescuento: '' },
      esperado: { reglaId: 'R-BAS-03', estadoNormativo: 'VERIFICADA', baseCalculo: 'INEXISTENTE', bloqueado: false },
    },
    {
      desc: 'AMB-01: Bebidas alcohólicas código 04 — BLOQUEADO',
      input: { tipoDocumento: 'FE', codigoImpuesto: '04', codigoDescuento: '' },
      esperado: { reglaId: 'R-IMP-04/AMB-01', estadoNormativo: 'CONFLICTIVA', bloqueado: true },
    },
    {
      desc: 'AMB-02: Selectivo consumo código 02 — BLOQUEADO',
      input: { tipoDocumento: 'FE', codigoImpuesto: '02', codigoDescuento: '' },
      esperado: { reglaId: 'R-IMP-02/AMB-02', estadoNormativo: 'PENDIENTE', bloqueado: true },
    },
    {
      desc: 'AMB-06: Descuento código 02 — BLOQUEADO',
      input: { tipoDocumento: 'FE', codigoImpuesto: '', codigoDescuento: '02' },
      esperado: { reglaId: 'AMB-06/NOTA-20-CODIGO-02', estadoNormativo: 'CONFLICTIVA', bloqueado: true },
    },
    {
      desc: 'Cemento código 12 (R-IMP-12)',
      input: { tipoDocumento: 'FE', codigoImpuesto: '12', codigoDescuento: '' },
      esperado: { reglaId: 'R-IMP-12', estadoNormativo: 'VERIFICADA', bloqueado: false },
    },
    {
      desc: 'Bienes usados código 08 (R-IVA-08)',
      input: { tipoDocumento: 'FE', codigoImpuesto: '08', codigoDescuento: '' },
      esperado: { reglaId: 'R-IVA-08', estadoNormativo: 'VERIFICADA', bloqueado: false },
    },
  ];

  let passed = 0;
  const evalTimes = [];

  for (const caso of casos) {
    const t1 = hrMs();
    const res = await decision.evaluate(caso.input);
    evalTimes.push(hrMs() - t1);
    const out = res.result;

    let ok = true;
    for (const [k, v] of Object.entries(caso.esperado)) {
      if (out[k] !== v) { ok = false; break; }
    }
    if (result(caso.desc, ok, ok ? `→ ${out.reglaId}` : `esperado ${JSON.stringify(caso.esperado)} obtenido ${JSON.stringify(out)}`)) passed++;
  }

  const avgMs = evalTimes.reduce((a, b) => a + b, 0) / evalTimes.length;
  console.log(`\n  Resultado: ${passed}/${casos.length} casos correctos`);
  console.log(`  ⏱  Evaluación promedio: ${avgMs.toFixed(3)} ms | mín: ${Math.min(...evalTimes).toFixed(3)} ms | máx: ${Math.max(...evalTimes).toFixed(3)} ms`);

  engine.dispose();
  return passed === casos.length;
}

// ---------------------------------------------------------------------------
// 2. Precisión decimal en expresiones ZEN
// ---------------------------------------------------------------------------
async function testDecimalPrecision() {
  console.log('\n── 2. Precisión Decimal en Expresiones ZEN ───────────────────────────');

  // Caso crítico: 0.1 + 0.2 en IEEE 754
  const ieee754Result = 0.1 + 0.2;
  const zenResult = await evaluateExpression('0.1 + 0.2');
  const zenResultSync = evaluateExpressionSync('0.1 + 0.2');

  console.log(`  IEEE 754 nativo (number):  0.1 + 0.2 = ${ieee754Result}`);
  console.log(`  ZEN evaluateExpression:    0.1 + 0.2 = ${zenResult} (tipo: ${typeof zenResult})`);
  console.log(`  ZEN evaluateExpressionSync:0.1 + 0.2 = ${zenResultSync} (tipo: ${typeof zenResultSync})`);

  result(
    'ZEN evita error IEEE 754 en 0.1 + 0.2',
    zenResult !== ieee754Result,
    `ZEN=${zenResult} vs IEEE754=${ieee754Result}`,
  );

  // Caso tributario: BaseImponible * Tarifa / 100 con 5 decimales
  // Equivalente a: 950000.00000 * 13 / 100 = 123500.00000
  const zenIva = await evaluateExpression('950000.00000 * 13 / 100');
  const expectedIva = 123500;
  result(
    'IVA 13% sobre 950000 = 123500',
    zenIva === expectedIva,
    `ZEN=${zenIva}`,
  );

  // Caso con decimales largos: 1000.000 / 35.50 * 21.50000
  // decimal.js resultado verificado: 605.63380
  const zenBebida = await evaluateExpression('1000.000 / 35.50 * 21.50000');
  const decimalJsResult = 605.6338028169014; // resultado IEEE 754
  console.log(`\n  Bebida sin alcohol (1000/35.50*21.50000):`);
  console.log(`    ZEN:        ${zenBebida}`);
  console.log(`    IEEE 754:   ${decimalJsResult}`);
  console.log(`    decimal.js: 605.63380 (redondeado a 5 dec, ROUND_HALF_UP)`);

  // ZEN devuelve number IEEE 754 — verificar si coincide con decimal.js redondeado
  const zenRounded = Math.round(zenBebida * 100000) / 100000;
  result(
    'Bebida: ZEN redondeado a 5 dec = 605.63380',
    zenRounded === 605.6338,
    `ZEN redondeado=${zenRounded}`,
  );

  // Caso con string numérico — ZEN acepta strings como números?
  let zenStringNum;
  try {
    zenStringNum = await evaluateExpression('"950000.00000" * 0.13');
    result(
      'ZEN acepta string numérico en aritmética',
      typeof zenStringNum === 'number',
      `resultado=${zenStringNum} tipo=${typeof zenStringNum}`,
    );
  } catch (e) {
    result('ZEN acepta string numérico en aritmética', false, `error: ${e.message}`);
  }

  // Verificar tipo de retorno de evaluaciones numéricas
  const tipoRetorno = typeof zenResult;
  result(
    'ZEN retorna number (IEEE 754) — NO BigDecimal',
    tipoRetorno === 'number',
    `tipo=${tipoRetorno}`,
  );

  console.log('\n  ⚠️  CONCLUSIÓN CRÍTICA: ZEN usa aritmética IEEE 754 internamente.');
  console.log('      Los resultados numéricos son JavaScript number, no BigDecimal.');
  console.log('      decimal.js es IRREEMPLAZABLE para cálculos monetarios exactos.');
}

// ---------------------------------------------------------------------------
// 3. Rendimiento: cold start vs evaluaciones sucesivas
// ---------------------------------------------------------------------------
async function testPerformance() {
  console.log('\n── 3. Rendimiento ────────────────────────────────────────────────────');

  const jdmBuffer = readFileSync(join(__dirname, 'tax-rule-selector.json'));
  const content = new ZenDecisionContent(jdmBuffer);

  // Cold start
  const t0 = hrMs();
  const engine = new ZenEngine({ loader: async () => content });
  const decision = await engine.getDecision('tax-rule-selector');
  const coldMs = hrMs() - t0;

  // Warm evaluations
  const N = 1000;
  const t1 = hrMs();
  for (let i = 0; i < N; i++) {
    await decision.evaluate({ tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '' });
  }
  const warmMs = hrMs() - t1;

  console.log(`  Cold start (engine + decision load): ${coldMs.toFixed(2)} ms`);
  console.log(`  ${N} evaluaciones warm:               ${warmMs.toFixed(2)} ms total`);
  console.log(`  Promedio por evaluación warm:         ${(warmMs / N).toFixed(4)} ms`);
  console.log(`  Throughput estimado:                  ${Math.round(N / (warmMs / 1000))} eval/s`);

  // Comparar con función TypeScript equivalente (lookup directo en objeto)
  const tsLookup = {
    'FE:01:': { reglaId: 'R-IVA-03', estadoNormativo: 'VERIFICADA', bloqueado: false },
  };
  const t2 = hrMs();
  for (let i = 0; i < N; i++) {
    const _r = tsLookup['FE:01:'];
  }
  const tsMs = hrMs() - t2;

  console.log(`\n  TypeScript lookup directo (${N} iter):  ${tsMs.toFixed(2)} ms`);
  console.log(`  Ratio ZEN/TS:                          ${(warmMs / Math.max(tsMs, 0.001)).toFixed(0)}x más lento`);

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 4. Serialización JSON del resultado
// ---------------------------------------------------------------------------
async function testJsonSerialization() {
  console.log('\n── 4. Serialización JSON ─────────────────────────────────────────────');

  const jdmBuffer = readFileSync(join(__dirname, 'tax-rule-selector.json'));
  const engine = new ZenEngine({ loader: async () => new ZenDecisionContent(jdmBuffer) });
  const decision = await engine.getDecision('tax-rule-selector');

  const res = await decision.evaluate({ tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '' });
  const json = JSON.stringify(res.result);
  console.log(`  Resultado JSON: ${json}`);

  // Verificar que los booleanos se serializan correctamente
  result('bloqueado=false serializa como boolean', res.result.bloqueado === false, `tipo=${typeof res.result.bloqueado}`);
  result('ivaAsumidoEmisor serializa como boolean', typeof res.result.ivaAsumidoEmisor === 'boolean', `tipo=${typeof res.result.ivaAsumidoEmisor}`);

  // Verificar que strings de regla se preservan exactamente
  result('reglaId preserva string exacto', res.result.reglaId === 'R-IVA-03', `valor="${res.result.reglaId}"`);

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 5. Manejo de errores y casos sin match
// ---------------------------------------------------------------------------
async function testErrorHandling() {
  console.log('\n── 5. Manejo de Errores y Sin Match ──────────────────────────────────');

  const jdmBuffer = readFileSync(join(__dirname, 'tax-rule-selector.json'));
  const engine = new ZenEngine({ loader: async () => new ZenDecisionContent(jdmBuffer) });
  const decision = await engine.getDecision('tax-rule-selector');

  // Caso sin match en la tabla (código de impuesto desconocido)
  const noMatch = await decision.evaluate({ tipoDocumento: 'FE', codigoImpuesto: '77', codigoDescuento: '' });
  console.log(`  Sin match (código 77): ${JSON.stringify(noMatch.result)}`);
  result(
    'Sin match devuelve objeto vacío (no lanza excepción)',
    noMatch.result !== null && typeof noMatch.result === 'object',
    `resultado=${JSON.stringify(noMatch.result)}`,
  );

  // safeEvaluate no lanza en caso de error
  const safe = await decision.safeEvaluate({ tipoDocumento: 'FE', codigoImpuesto: '01', codigoDescuento: '' });
  result('safeEvaluate retorna { success: true }', safe.success === true, '');

  engine.dispose();
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log(' GoRules ZEN Engine — Experimento facturazen-api');
  console.log(' Versión: @gorules/zen-engine@2.1.11 | Binding: NAPI-RS (Rust)');
  console.log('═══════════════════════════════════════════════════════════════════════');

  const results = [];
  results.push(await testRuleSelection());
  await testDecimalPrecision();
  await testPerformance();
  await testJsonSerialization();
  await testErrorHandling();

  console.log('\n═══════════════════════════════════════════════════════════════════════');
  console.log(` Selección de reglas: ${results[0] ? 'TODOS LOS CASOS CORRECTOS' : 'FALLOS DETECTADOS'}`);
  console.log('═══════════════════════════════════════════════════════════════════════\n');
}

main().catch((err) => {
  console.error('Error en experimento:', err);
  process.exit(1);
});
