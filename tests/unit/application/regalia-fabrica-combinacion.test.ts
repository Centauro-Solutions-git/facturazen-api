/**
 * Pruebas de caracterización — Combinación regalía + IVACobradoFabrica='01'
 *
 * Objetivo: reproducir y documentar el comportamiento actual del pipeline cuando
 * una línea presenta simultáneamente codigoDescuento='01'/'03' y ivaCobradoFabrica='01',
 * para determinar si existe un defecto de precedencia tributaria en stage6-exoneracion.ts.
 *
 * Problema bajo análisis:
 *   stage6-exoneracion.ts usa:
 *     const esRegalia = taxResult.esAsumidoPorEmisor && ivaCobradoFabrica !== '01';
 *   Cuando la causa real de esAsumidoPorEmisor=true es R-IVA-05 (regalía) pero
 *   ivaCobradoFabrica='01' también está presente, esRegalia resulta false.
 *   Esto podría permitir exoneración sobre un impuesto calculado por R-IVA-05,
 *   que es AMB-05 Escenario 4 — bloqueado normativamente.
 *
 * Fundamento normativo:
 *   - Anexo 1 v4.4, pág. 37: regalía/bonificación → base interna IVA = MontoTotal (Nota 20).
 *   - Anexo 1 v4.4, pág. 42: R-IVA-05 Monto = MontoTotal × (Tarifa/100).
 *   - Anexo 1 v4.4, pág. 46: ImpuestoAsumidoEmisorFabrica; MontoExoneracion.
 *   - Anexo 1 v4.4, pág. 82, Nota 21: IVACobradoFabrica='01'.
 *   - AMB-05 Escenario 4: exoneración sobre regalía/bonificación — CONFLICTIVA/PENDIENTE.
 *   - AMB-05 Escenario 2: exoneración sobre IVACobradoFabrica='01' — VERIFICADA.
 *
 * PDF verificado: ANEXOS_Y_ESTRUCTURAS_V4.4.pdf
 * SHA-256: 6e093226b29b38c5c8de825f70c1b1cb8ed81e2f4a6eb0b3ff52708fc1eb2769
 *
 * Todos los valores esperados se calculan independientemente del código bajo prueba.
 */
import { describe, expect, it } from 'vitest';
import { LineCalculationService } from '../../../src/application/services/line-calculation.service.js';
import { NormativePendingValidationError } from '../../../src/domain/errors/domain.error.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

const EXO_5PCT = {
  tipoDocumentoEX1: '04',
  numeroDocumento: 'AL-00123456-25',
  nombreInstitucion: '01',
  fechaEmisionEX: '2025-09-01T00:00:00-06:00',
  tarifaExonerada: '5.00',
};

// ── A. Regalía sin fábrica ni exoneración ────────────────────────────────────

describe('A. Regalía (codigoDescuento=01) sin ivaCobradoFabrica ni exoneración', () => {
  // MontoTotal = 1 × 1000 = 1000.00000
  // Descuento 01 = 1000.00000 → SubTotal = 0.00000
  // BaseImponible = SubTotal = 0.00000 (regalía al 100%)
  // Monto IVA = MontoTotal × 0.13 = 1000 × 0.13 = 130.00000  (R-IVA-05)
  // esAsumidoPorEmisor = true (R-IVA-05)
  // ImpAsumEmisorFabrica = 130.00000
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = SubTotal(0) + ImpuestoNeto(0) = 0.00000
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

  it('regla aplicada: R-IVA-05 (no R-IVA-03 ni R-ASU-01 de fábrica)', () => {
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-05');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-03');
  });

  it('BaseImponible = 0.00000 (SubTotal de regalía al 100%)', () => {
    expect(result[0]?.baseImponible?.toFixedString()).toBe('0.00000');
  });

  it('Monto IVA = 130.00000 (MontoTotal × 0.13, R-IVA-05)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
  });

  it('esAsumidoPorEmisor = true', () => {
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
  });

  it('MontoExoneracion = undefined (sin exoneración)', () => {
    expect(result[0]?.impuestos[0]?.montoExoneracion).toBeUndefined();
  });

  it('ImpAsumEmisorFabrica = 130.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 0.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('0.00000');
  });
});

// ── B. Fábrica 01 sin regalía ni exoneración ─────────────────────────────────

describe('B. ivaCobradoFabrica=01 sin regalía ni exoneración', () => {
  // MontoTotal = 1 × 1000 = 1000.00000
  // SubTotal = 1000.00000 (sin descuentos)
  // BaseImponible = 800.00000 (editable, R-BAS-02)
  // Monto IVA = 800 × 0.13 = 104.00000  (R-IVA-03)
  // esAsumidoPorEmisor = true (R-ASU-01)
  // ImpAsumEmisorFabrica = 104.00000
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = SubTotal(1000) + ImpuestoNeto(0) = 1000.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        baseImponibleEspecial: '800.00000',
        ivaCobradoFabrica: '01',
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });

  it('regla aplicada: R-IVA-03 y R-ASU-01', () => {
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-03');
    expect(result[0]?.reglasAplicadas).toContain('R-ASU-01');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-05');
  });

  it('BaseImponible = 800.00000 (editable)', () => {
    expect(result[0]?.baseImponible?.toFixedString()).toBe('800.00000');
  });

  it('Monto IVA = 104.00000 (800 × 0.13)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('104.00000');
  });

  it('esAsumidoPorEmisor = true', () => {
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
  });

  it('ImpAsumEmisorFabrica = 104.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('104.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 1000.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1000.00000');
  });
});

// ── C. Regalía + fábrica 01 sin exoneración ──────────────────────────────────

describe('C. Regalía (codigoDescuento=01) + ivaCobradoFabrica=01 sin exoneración', () => {
  // Escenario combinado: codigoDescuento='01' al 100% + ivaCobradoFabrica='01'
  //
  // En stage4-iva.ts, la rama esRegalia se evalúa ANTES que ivaCobradoFabrica='01'.
  // Por tanto: R-IVA-05 se ejecuta → Monto = MontoTotal × 0.13 = 130.00000
  // esAsumidoPorEmisor = true (causa: R-IVA-05, no R-ASU-01)
  //
  // MontoTotal = 1000.00000; Descuento 01 = 1000.00000; SubTotal = 0.00000
  // BaseImponible: ivaCobradoFabrica='01' exige baseImponibleEspecial → debe proveerse
  // Monto IVA = MontoTotal × 0.13 = 130.00000 (R-IVA-05 toma precedencia)
  // ImpAsumEmisorFabrica = 130.00000
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = 0.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        baseImponibleEspecial: '800.00000',
        ivaCobradoFabrica: '01',
        descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });

  it('regla aplicada: R-IVA-05 (regalía toma precedencia sobre R-ASU-01)', () => {
    // stage4-iva.ts evalúa esRegalia ANTES que ivaCobradoFabrica='01'
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-05');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-03');
  });

  it('Monto IVA = 130.00000 (MontoTotal × 0.13, base interna de regalía)', () => {
    // R-IVA-05: base interna = MontoTotal = 1000; Monto = 1000 × 0.13 = 130
    // NO usa BaseImponible editable (800) porque R-IVA-05 toma precedencia
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('130.00000');
  });

  it('esAsumidoPorEmisor = true (por R-IVA-05)', () => {
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
  });

  it('ImpAsumEmisorFabrica = 130.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('130.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 0.00000 (SubTotal=0 + ImpuestoNeto=0)', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('0.00000');
  });
});

// ── D. Regalía + fábrica 01 CON exoneración — defecto de precedencia ─────────

describe('D. Regalía + ivaCobradoFabrica=01 con exoneración — DEFECTO DE PRECEDENCIA', () => {
  // Este es el escenario que expone el defecto en stage6-exoneracion.ts.
  //
  // NormativeGuard bloquea exoneración cuando hay descuento de regalía ('01'/'03')
  // (AMB-05 Escenario 4). Por tanto, este escenario DEBE ser rechazado antes de
  // llegar al pipeline.
  //
  // Sin embargo, si NormativeGuard no detecta la combinación regalía+fábrica+exoneración
  // como un caso especial, y el pipeline llega a stage6, la guarda:
  //   const esRegalia = taxResult.esAsumidoPorEmisor && ivaCobradoFabrica !== '01'
  // resulta false (porque ivaCobradoFabrica='01'), permitiendo la exoneración
  // sobre un impuesto calculado por R-IVA-05 — lo cual es incorrecto.
  //
  // Comportamiento esperado: rechazo con NormativePendingValidationError (AMB-05).
  // NormativeGuard detecta hasRoyaltyOrBonusDiscount=true + exoneracion → viola AMB-05.

  it('es rechazado por NormativeGuard (AMB-05 Escenario 4: regalía con exoneración)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            baseImponibleEspecial: '800.00000',
            ivaCobradoFabrica: '01',
            descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: EXO_5PCT },
            ],
          },
        ],
      }),
    ).toThrow(NormativePendingValidationError);
  });

  it('el error contiene ambiguityId AMB-05', () => {
    try {
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '1000.00000',
            baseImponibleEspecial: '800.00000',
            ivaCobradoFabrica: '01',
            descuentos: [{ montoDescuento: '1000.00000', codigoDescuento: '01' }],
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: EXO_5PCT },
            ],
          },
        ],
      });
      expect.fail('Debería haber lanzado NormativePendingValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(NormativePendingValidationError);
      const detalles = (err as NormativePendingValidationError).detalles;
      const hasAmb05 = detalles.some((v) => v.referenciaNormativa.ambiguityId === 'AMB-05');
      expect(hasAmb05).toBe(true);
    }
  });
});

// ── E. Fábrica 01 con exoneración, sin regalía ───────────────────────────────

describe('E. ivaCobradoFabrica=01 con exoneración, sin regalía (AMB-05 Escenario 2)', () => {
  // MontoTotal = 1000.00000; SubTotal = 1000.00000
  // BaseImponible = 800.00000 (editable)
  // Monto IVA = 800 × 0.13 = 104.00000  (R-IVA-03)
  // MontoExoneracion = 800 × 0.05 = 40.00000  (R-EXO-01, AMB-05 Escenario 2 VERIFICADO)
  // esAsumidoPorEmisor = true (R-ASU-01)
  // ImpAsumEmisorFabrica = Monto − MontoExoneracion = 104 − 40 = 64.00000
  // ImpuestoNeto = 0.00000
  // MontoTotalLinea = 1000.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '1000.00000',
        baseImponibleEspecial: '800.00000',
        ivaCobradoFabrica: '01',
        impuestos: [
          { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: EXO_5PCT },
        ],
      },
    ],
  });

  it('regla aplicada: R-IVA-03, R-EXO-01, R-ASU-01', () => {
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-03');
    expect(result[0]?.reglasAplicadas).toContain('R-EXO-01');
    expect(result[0]?.reglasAplicadas).toContain('R-ASU-01');
  });

  it('Monto IVA = 104.00000 (800 × 0.13)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('104.00000');
  });

  it('MontoExoneracion = 40.00000 (800 × 0.05)', () => {
    expect(result[0]?.impuestos[0]?.montoExoneracion?.toFixedString()).toBe('40.00000');
  });

  it('ImpAsumEmisorFabrica = 64.00000 (104 − 40)', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('64.00000');
  });

  it('ImpuestoNeto = 0.00000', () => {
    expect(result[0]?.impuestoNeto?.toFixedString()).toBe('0.00000');
  });

  it('MontoTotalLinea = 1000.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('1000.00000');
  });
});

// ── F. Bonificación código 03 + fábrica 01 sin exoneración ───────────────────

describe('F. Bonificación (codigoDescuento=03) + ivaCobradoFabrica=01 sin exoneración', () => {
  // Mismo análisis que caso C pero con código 03 (bonificación).
  // esRegalia en stage4 = true (codigosDescuento[0]==='03') → R-IVA-05 toma precedencia.
  // MontoTotal = 2000.00000; Descuento 03 = 2000.00000; SubTotal = 0.00000
  // Monto IVA = MontoTotal × 0.13 = 260.00000 (R-IVA-05)
  // ImpAsumEmisorFabrica = 260.00000
  // MontoTotalLinea = 0.00000
  const result = LineCalculationService.calcularLineas({
    tipoDocumento: 'FE',
    lineas: [
      {
        numeroLinea: 1,
        cantidad: '1.000',
        precioUnitario: '2000.00000',
        baseImponibleEspecial: '1500.00000',
        ivaCobradoFabrica: '01',
        descuentos: [{ montoDescuento: '2000.00000', codigoDescuento: '03' }],
        impuestos: [{ codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00' }],
      },
    ],
  });

  it('regla aplicada: R-IVA-05 (bonificación toma precedencia sobre R-ASU-01)', () => {
    expect(result[0]?.reglasAplicadas).toContain('R-IVA-05');
    expect(result[0]?.reglasAplicadas).not.toContain('R-IVA-03');
  });

  it('Monto IVA = 260.00000 (MontoTotal × 0.13, R-IVA-05)', () => {
    expect(result[0]?.impuestos[0]?.monto.toFixedString()).toBe('260.00000');
  });

  it('esAsumidoPorEmisor = true', () => {
    expect(result[0]?.impuestos[0]?.esAsumidoPorEmisor).toBe(true);
  });

  it('ImpAsumEmisorFabrica = 260.00000', () => {
    expect(result[0]?.impuestoAsumidoEmisorFabrica?.toFixedString()).toBe('260.00000');
  });

  it('MontoTotalLinea = 0.00000', () => {
    expect(result[0]?.montoTotalLinea.toFixedString()).toBe('0.00000');
  });
});

// ── F2. Bonificación código 03 + fábrica 01 CON exoneración ──────────────────

describe('F2. Bonificación (codigoDescuento=03) + ivaCobradoFabrica=01 con exoneración — rechazado', () => {
  it('es rechazado por NormativeGuard (AMB-05 Escenario 4)', () => {
    expect(() =>
      LineCalculationService.calcularLineas({
        tipoDocumento: 'FE',
        lineas: [
          {
            numeroLinea: 1,
            cantidad: '1.000',
            precioUnitario: '2000.00000',
            baseImponibleEspecial: '1500.00000',
            ivaCobradoFabrica: '01',
            descuentos: [{ montoDescuento: '2000.00000', codigoDescuento: '03' }],
            impuestos: [
              { codigo: '01', codigoTarifaIVA: '08', tarifa: '13.00', exoneracion: EXO_5PCT },
            ],
          },
        ],
      }),
    ).toThrow(NormativePendingValidationError);
  });
});
