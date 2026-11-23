/**
 * Pruebas de integración — R-ASU-01: IVACobradoFabrica = '01'
 *
 * Verifica que cuando IVACobradoFabrica='01', el IVA calculado sobre BaseImponible
 * editable se traslada a ImpuestoAsumidoEmisorFabrica y no a ImpuestoNeto.
 *
 * Fundamento normativo:
 *   - Anexo 1 v4.4, pág. 37: BaseImponible editable cuando IVACobradoFabrica='01'.
 *   - Anexo 1 v4.4, pág. 46: ImpuestoAsumidoEmisorFabrica = Monto − MontoExoneracion.
 *   - Anexo 1 v4.4, pág. 82, Nota 21: código 01 = ventas con IVA cobrado en fábrica.
 *   - LINE_FIELD_CONDITION_MATRIX: ivaCobradoFabrica Condición 4 en FEC, FEE y REP.
 *   - LINE_FIELD_CONDITION_MATRIX: impuestoAsumidoEmisorFabrica Condición 1 en FE/TE,
 *     Condición 2 en NC/ND, Condición 4 en FEC/FEE/REP.
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 *
 * Todos los valores esperados se calculan independientemente del código bajo prueba.
 */
import { describe, expect, it } from 'vitest';
import { DocumentSummaryService } from '../../../src/application/services/document-summary.service.js';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { DomainError } from '../../../src/domain/errors/domain.error.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const EXO = {
  tipoDocumentoEX1: '04',
  numeroDocumento: 'AL-00123456-25',
  nombreInstitucion: '01',
  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
  tarifaExonerada: '5.00',
};

// ── 1. Cálculo correcto en FE ─────────────────────────────────────────────────

describe('1. FE con ivaCobradoFabrica="01": IVA va a ImpuestoAsumidoEmisorFabrica', () => {
  // MontoTotal = 1 × 100000 = 100000.00000
  // SubTotal   = 100000.00000 (sin descuentos)
  // BaseImponible = 80000.00000 (editable, R-BAS-02)
  // Monto IVA  = 80000 × 0.13 = 10400.00000  (R-IVA-03)
  // esAsumidoPorEmisor = true  (R-ASU-01)
  // ImpuestoAsumidoEmisorFabrica = 10400.00000
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = SubTotal(100000) + ImpuestoNeto(0) = 100000.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial: '80000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });

  it('BaseImponible = 80000.00000 (editable)', () => {
    expect(result[0]?.baseImponible?.toFixedString()).toBe('80000.00000');
  });

  it('Monto IVA = 10400.00000 (80000 × 0.13)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('10400.00000');
  });

  it('esAsumidoPorEmisor = true', () => {
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
  });

  it('ImpuestoAsumidoEmisorFabrica = 10400.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('10400.00000');
  });

  it('ImpuestoNeto = 0.00000 (IVA asumido no va a ImpuestoNeto)', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 100000.00000 (SubTotal + ImpuestoNeto = 100000 + 0)', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it('reglasAplicadas incluye R-IVA-03 y R-ASU-01', () => {
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-03');
    expect(result[0]?.reglasAplicadas).toContain('R-ASU-01');
  });
});

// ── 2. FE con exoneración ─────────────────────────────────────────────────────

describe('2. FE con ivaCobradoFabrica="01" y exoneración: ImpuestoAsumidoEmisorFabrica = Monto − MontoExoneracion', () => {
  // BaseImponible = 80000.00000 (editable)
  // Monto IVA  = 80000 × 0.13 = 10400.00000
  // MontoExoneracion = 80000 × 0.05 = 4000.00000  (R-EXO-01, AMB-05 Escenario 2 VERIFICADO)
  // ImpuestoAsumidoEmisorFabrica = 10400 − 4000 = 6400.00000  (pág. 46)
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = 100000 + 0 = 100000.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial: '80000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: EXO }],
      },
    ],
  });

  it('MontoExoneracion = 4000.00000 (80000 × 0.05)', () => {
    expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('4000.00000');
  });

  it('ImpuestoAsumidoEmisorFabrica = 6400.00000 (10400 − 4000)', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('6400.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 100000.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });
});

// ── 3. TE ─────────────────────────────────────────────────────────────────────

describe('3. TE con ivaCobradoFabrica="01": ImpuestoAsumidoEmisorFabrica Condición 1', () => {
  // MontoTotal = 1 × 60000 = 60000.00000
  // BaseImponible = 50000.00000 (editable)
  // Monto IVA  = 50000 × 0.04 = 2000.00000
  // ImpuestoAsumidoEmisorFabrica = 2000.00000 (Condición 1 en TE)
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = 60000.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'TE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '60000.00000',
        baseImponibleEspecial: '50000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '04', tarifa: '4.00' }],
      },
    ],
  });

  it('Monto IVA = 2000.00000 (50000 × 0.04)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('2000.00000');
  });

  it('ImpuestoAsumidoEmisorFabrica = 2000.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('2000.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 60000.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('60000.00000');
  });
});

// ── 4. NC — Condición 2 activada ─────────────────────────────────────────────

describe('4. NC con ivaCobradoFabrica="01": ImpuestoAsumidoEmisorFabrica Condición 2 activada', () => {
  // MontoTotal = 1 × 50000 = 50000.00000
  // BaseImponible = 40000.00000 (editable)
  // Monto IVA  = 40000 × 0.13 = 5200.00000
  // ImpuestoAsumidoEmisorFabrica = 5200.00000 (Condición 2 activada porque hay asumidos)
  // ImpuestoNeto = 0.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'NC',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '50000.00000',
        baseImponibleEspecial: '40000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });

  it('ImpuestoAsumidoEmisorFabrica = 5200.00000 (Condición 2 activada)', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('5200.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });
});

// ── 5. FEC — Condición 4: rechazado antes de llegar al pipeline ───────────────

describe('5. FEC con ivaCobradoFabrica="01": rechazado por Condición 4', () => {
  it('lanza DomainError (FIELD_NOT_ALLOWED_FOR_DOCUMENT_TYPE) porque ivaCobradoFabrica es Condición 4 en FEC', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FEC',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '100000.00000',
            baseImponibleEspecial: '80000.00000',
            ivaCobradoFabrica: '01',
            impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
          },
        ],
      }),
    ).toThrow(DomainError);
  });
});

// ── 6. Fase 2 — modalidad 5A ──────────────────────────────────────────────────

describe('6. Fase 2 (5A) con ivaCobradoFabrica="01": TotalImpuesto=0, TotalImpAsumEmisorFabrica=10400', () => {
  // TotalVenta = Σ MontoTotal = 100000.00000
  // TotalVentaNeta = Σ SubTotal = 100000.00000
  // TotalImpuesto = Σ ImpuestoNeto = 0.00000 (IVA asumido no va a ImpuestoNeto)
  // TotalImpAsumEmisorFabrica = Σ ImpuestoAsumidoEmisorFabrica = 10400.00000
  // TotalComprobante = TotalVentaNeta + TotalImpuesto = 100000 + 0 = 100000.00000
  const lineas = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial: '80000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });
  const resumen = DocumentSummaryService.calcularResumen('FE', lineas);

  it('TotalVenta = 100000.00000', () => {
    expect(resumen.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalVentaNeta = 100000.00000', () => {
    expect(resumen.totalVentaNeta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 0.00000 (ImpuestoNeto = 0 porque IVA es asumido)', () => {
    expect(resumen.totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalImpAsumEmisorFabrica = 10400.00000', () => {
    expect(resumen.totalImpAsumEmisorFabrica?.toFixedString()).toBe('10400.00000');
  });

  it('TotalComprobante = 100000.00000 (TotalVentaNeta + TotalImpuesto = 100000 + 0)', () => {
    expect(resumen.totalComprobante.toFixedString()).toBe('100000.00000');
  });

  it('TotalDesgloseImpuesto tiene una entrada con totalMontoImpuesto = 0.00000 (asumido)', () => {
    // pág. 54: «en los casos en que el impuesto sea asumido por el emisor o cobrado a nivel
    // de fábrica, se indicará la tarifa y el monto igual a 0»
    expect(resumen.totalDesgloseImpuesto).toHaveLength(1);
    expect(resumen.totalDesgloseImpuesto[0]?.totalMontoImpuesto.toFixedString()).toBe('0.00000');
  });
});

// ── 7. Fase 2 — modalidad 5B ──────────────────────────────────────────────────

describe('7. Fase 2 (5B) con ivaCobradoFabrica="01": línea gravada clasificada correctamente', () => {
  // La línea tiene IVA con tarifa 13% (CodigoTarifaIVA='08') → clasificación GRAVADA.
  // IVACobradoFabrica='01' no cambia la clasificación tributaria de la línea en 5B;
  // solo afecta el destino del monto (ImpuestoAsumidoEmisorFabrica vs ImpuestoNeto).
  // TotalServGravados = MontoTotal = 100000.00000 (CAByS servicio, dígito 9)
  // TotalVenta = TotalGravado = 100000.00000
  const lineas = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '100000.00000',
        baseImponibleEspecial: '80000.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });
  const resumen = DocumentSummaryService.calcularResumen('FE', lineas, [
    { numeroLinea: 1, codigoCABYS: '9000000000000' },
  ]);

  it('categorias.totalServGravados = 100000.00000', () => {
    expect(resumen.categorias?.totalServGravados?.toFixedString()).toBe('100000.00000');
  });

  it('TotalVenta = 100000.00000 (fórmula 5B: TotalGravado)', () => {
    expect(resumen.totalVenta.toFixedString()).toBe('100000.00000');
  });

  it('TotalImpuesto = 0.00000 (ImpuestoNeto = 0)', () => {
    expect(resumen.totalImpuesto?.toFixedString()).toBe('0.00000');
  });

  it('TotalComprobante = 100000.00000', () => {
    expect(resumen.totalComprobante.toFixedString()).toBe('100000.00000');
  });
});

// ── 8. Regresiones ────────────────────────────────────────────────────────────

describe('8. Regresiones: ivaCobradoFabrica="02" y línea sin ivaCobradoFabrica sin cambio', () => {
  it('ivaCobradoFabrica="02": Monto=0, esAsumidoPorEmisor=false, ImpuestoNeto=0 (R-IVA-04)', () => {
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          ivaCobradoFabrica: '02',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '10', tarifa: '0.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('0.00000');
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(false);
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('100000.00000');
  });

  it('sin ivaCobradoFabrica, IVA 13%: esAsumidoPorEmisor=false, ImpuestoNeto=13000 (sin cambio)', () => {
    // MontoTotal = 100000; BaseImponible = 100000; Monto = 13000; ImpuestoNeto = 13000
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '100000.00000',
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(false);
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('13000.00000');
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('0.00000');
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('113000.00000');
  });

  it('regalía (codigoDescuento="01"): esAsumidoPorEmisor=true por R-IVA-05, no por ivaCobradoFabrica', () => {
    // MontoTotal = 1000; descuento 01 = 1000; SubTotal = 0
    // Monto IVA = 1000 × 0.13 = 130 (base interna = MontoTotal, R-IVA-05)
    // esAsumidoPorEmisor = true (por regalía, no por ivaCobradoFabrica)
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '1.000',
          precioUnitario: '1000.00000',
          descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
          impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
        },
      ],
    });
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('ivaCobradoFabrica="01" no afecta impuestos específicos (código 03)', () => {
    // Línea con código 03 + código 01 + ivaCobradoFabrica='01'
    // El código 03 no es IVA → esAsumidoPorEmisor no aplica a específicos
    // MontoTotal = 10 × 100 = 1000; SubTotal = 1000
    // Monto03 = 10 × 2 = 20 (CantidadUnidadMedida × ImpuestoUnidad)
    // BaseImponible = 80000 (editable)
    // Monto01 = 80000 × 0.13 = 10400; esAsumidoPorEmisor = true
    const result = LineCalculationService.calcularLineas({
      tipoDocumento: 'FE',
      lineas: [
        {
          numeroLinea: 1,
          cantidad: '10.000',
          precioUnitario: '100.00000',
          baseImponibleEspecial: '80000.00000',
          ivaCobradoFabrica: '01',
          impuestos: [
            {
              codigo: '03',
              datosImpuestoEspecifico: {
                cantidadUnidadMedida: '10.000',
                impuestoUnidad: '2.00000',
              },
            },
            { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' },
          ],
        },
      ],
    });
    const imp03 = result[0]?.impuestos.find((t) => t.codigo === '03');
    const imp01 = result[0]?.impuestos.find((t) => t.codigo === '01');
    expect(imp03?.esAsumidoPorEmisor).toBe(false);
    expect(imp01?.esAsumidoPorEmisor).toBe(true);
    expect(imp01?.monto.toFixedString()).toBe('10400.00000');
  });
});
