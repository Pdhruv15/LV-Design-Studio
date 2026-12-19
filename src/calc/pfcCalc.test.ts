import { describe, expect, it } from 'vitest';
import { calcPfc, loadOf, operatingState, PFC_CALC_DEFAULT, powerTriangleSvg, phasorSvg, stepsSvg } from './pfcCalc';

const base = { ...PFC_CALC_DEFAULT, mode: 'kw-pf' as const, kw: 400, pf: 0.8, targetPf: 0.95, stepKvar: 25, voltageV: 400 };

describe('standalone power factor correction', () => {
  it('textbook case: 400 kW at 0.80 to 0.95', () => {
    const r = calcPfc(base);
    expect(r.q1).toBeCloseTo(300, 6);
    expect(r.requiredKvar).toBeCloseTo(168.53, 1);
    expect(r.bankKvar).toBe(175);
    expect(r.steps).toBe(7);
    expect(r.pf2).toBeCloseTo(400 / Math.hypot(400, 125), 6);
    expect(r.i1).toBeCloseTo(500000 / (Math.sqrt(3) * 400), 3);
    expect(r.releasedKva).toBeCloseTo(500 - Math.hypot(400, 125), 6);
    expect(r.stepTable.length).toBe(8);
    expect(r.stepTable[r.stepTable.length - 1].pf).toBeGreaterThanOrEqual(0.95);
    expect(r.warnings.join(' ')).toContain('below the authority');
    expect(r.warnings.join(' ')).not.toContain('Rules.xlsx');
  });
  it('reads P and Q from kVA, V-I, a bill or a load list', () => {
    expect(loadOf({ ...base, mode: 'kva-pf', kva: 500 }).p).toBeCloseTo(400, 6);
    expect(loadOf({ ...base, mode: 'vi-pf', currentA: 721.7 }).p).toBeCloseTo(400, 0);
    const bill = loadOf({ ...base, mode: 'bill', kwh: 288000, kvarh: 216000, hours: 720 });
    expect(bill.p).toBeCloseTo(400, 6);
    expect(bill.q).toBeCloseTo(300, 6);
    expect(loadOf({ ...base, mode: 'loads', loads: [{ name: 'a', kw: 100, pf: 0.8, qty: 4 }] }).q).toBeCloseTo(300, 6);
  });
  it('detuning from harmonics, and already-good PF needs nothing', () => {
    expect(calcPfc({ ...base, harmonics: 'none' }).detunedPct).toBe(0);
    expect(calcPfc({ ...base, harmonics: 'some' }).detunedPct).toBe(7);
    expect(calcPfc({ ...base, thdIPct: 50 }).detunedPct).toBe(14);
    const ok = calcPfc({ ...base, pf: 0.97 });
    expect(ok.bankKvar).toBe(0);
    expect(ok.warnings.join(' ')).toContain('already');
  });
  it('draws the diagrams', () => {
    const r = calcPfc(base);
    expect(powerTriangleSvg(r)).toContain('Qc = 175 kvar');
    expect(phasorSvg(r, 400)).toContain('I1');
    expect(stepsSvg(r)).toContain('target 0.95');
  });
});

describe('standalone PFC edge cases and regression', () => {
  it('P = 0 across kw-pf, bill, and loads modes needs no bank', () => {
    // Hand working: P = 0 -> Q1 = 0 * tan(acos(0.8)) = 0, S1 = 0, PF1 = 1, Qc = 0, bank = 0, I = 0.
    for (const r of [
      calcPfc({ ...base, mode: 'kw-pf', kw: 0, pf: 0.8 }),
      calcPfc({ ...base, mode: 'bill', kwh: 0, kvarh: 0, hours: 720 }),
      calcPfc({ ...base, mode: 'loads', loads: [] })
    ]) {
      expect(r.p).toBeCloseTo(0, 2);
      expect(r.q1).toBeCloseTo(0, 2);
      expect(r.s1).toBeCloseTo(0, 2);
      expect(r.pf1).toBeCloseTo(1, 2);
      expect(r.requiredKvar).toBeCloseTo(0, 2);
      expect(r.bankKvar).toBe(0);
      expect(r.steps).toBe(0);
      expect(r.activeSteps).toBe(0);
      expect(r.activeKvar).toBe(0);
      expect(r.i1).toBeCloseTo(0, 2);
      expect(r.i2).toBeCloseTo(0, 2);
      expect(r.bankCurrentA).toBeCloseTo(0, 2);
      expect(r.breakerA).toBeUndefined();
      expect(r.releasedKva).toBeCloseTo(0, 2);
      expect(r.lossReductionPct).toBeCloseTo(0, 2);
    }
  });

  it('PF already equal to target (0.95 -> 0.95) needs 0 kvar', () => {
    // Hand working: Q1 = 200 * tan(acos(0.95)) = 65.74 kvar; Q2t = 65.74 kvar.
    // Qc = max(0, 65.74 - 65.74) = 0 -> bank = 0, active = 0, targetReached = true.
    const r = calcPfc({ ...base, kw: 200, pf: 0.95, targetPf: 0.95 });
    expect(r.q1).toBeCloseTo(65.74, 2);
    expect(r.q2Target).toBeCloseTo(65.74, 2);
    expect(r.requiredKvar).toBeCloseTo(0, 2);
    expect(r.bankKvar).toBe(0);
    expect(r.steps).toBe(0);
    expect(r.activeKvar).toBe(0);
    expect(r.targetReached).toBe(true);
    expect(r.pf2).toBeCloseTo(0.95, 2);
    expect(r.releasedKva).toBeCloseTo(0, 2);
    expect(r.breakerA).toBeUndefined();
  });

  it('PF already above target (0.98 -> 0.95) needs 0 kvar', () => {
    // Hand working: Q1 = 200 * tan(acos(0.98)) = 40.61 kvar < Q2t = 65.74 kvar.
    // Qc = max(0, 40.61 - 65.74) = 0 -> bank = 0, pf2 = 0.98, released = 0.
    const r = calcPfc({ ...base, kw: 200, pf: 0.98, targetPf: 0.95 });
    expect(r.q1).toBeCloseTo(40.61, 2);
    expect(r.requiredKvar).toBeCloseTo(0, 2);
    expect(r.bankKvar).toBe(0);
    expect(r.activeKvar).toBe(0);
    expect(r.pf2).toBeCloseTo(0.98, 2);
    expect(r.releasedKva).toBeCloseTo(0, 2);
    expect(r.breakerA).toBeUndefined();
  });

  it('pf1 = 1 (unity power factor) needs no correction', () => {
    // Hand working: Q1 = 200 * tan(0) = 0, S1 = 200.00 kVA, I1 = 200000 / (sqrt(3) * 400) = 288.68 A.
    // Qc = 0, bank = 0, pf1 = pf2 = 1.00, neither leading.
    const r = calcPfc({ ...base, kw: 200, pf: 1, targetPf: 0.95, voltageV: 400 });
    expect(r.q1).toBeCloseTo(0, 2);
    expect(r.s1).toBeCloseTo(200.0, 2);
    expect(r.phi1Deg).toBeCloseTo(0, 2);
    expect(r.i1).toBeCloseTo(288.68, 2);
    expect(r.requiredKvar).toBeCloseTo(0, 2);
    expect(r.bankKvar).toBe(0);
    expect(r.pf1).toBeCloseTo(1.0, 2);
    expect(r.pf2).toBeCloseTo(1.0, 2);
    expect(r.leading1).toBe(false);
    expect(r.leading2).toBe(false);
  });

  it('target = 1 when step divides Q1 reaches unity with IEC 60831 breaker', () => {
    // Hand working: Q1 = 100 * tan(acos(0.8)) = 75.00, Q2t = 0 -> Qc = 75.00, bank = 75 (3 x 25), active = 75.
    // Q2 = 0, S2 = 100.00, PF2 = 1.00, I2 = 144.34 A; Ib = 75000 / (sqrt(3) * 400) = 108.25 A, 1.43 * Ib = 154.80 A -> 160 A.
    const r = calcPfc({ ...base, kw: 100, pf: 0.8, targetPf: 1, stepKvar: 25, voltageV: 400 });
    expect(r.q1).toBeCloseTo(75.0, 2);
    expect(r.q2Target).toBeCloseTo(0, 2);
    expect(r.requiredKvar).toBeCloseTo(75.0, 2);
    expect(r.bankKvar).toBe(75);
    expect(r.steps).toBe(3);
    expect(r.activeSteps).toBe(3);
    expect(r.activeKvar).toBe(75);
    expect(r.targetReached).toBe(true);
    expect(r.q2).toBeCloseTo(0, 2);
    expect(r.s2).toBeCloseTo(100.0, 2);
    expect(r.pf2).toBeCloseTo(1.0, 2);
    expect(r.i2).toBeCloseTo(144.34, 2);
    expect(r.bankCurrentA).toBeCloseTo(108.25, 2);
    expect(r.breakerA).toBe(160);
  });

  it('target = 1 when steps do not divide Q1 stops before leading', () => {
    // Hand working: Q1 = 100 * tan(acos(0.85)) = 61.97, Qc = 61.97, bank = 75 (3 x 25).
    // 3rd step gives Q = -13.03 < 0 (leading) -> active = 2 steps (50 kvar), Q2 = 11.97, S2 = 100.71, PF2 = 0.99.
    const r = calcPfc({ ...base, kw: 100, pf: 0.85, targetPf: 1, stepKvar: 25, voltageV: 400 });
    expect(r.q1).toBeCloseTo(61.97, 2);
    expect(r.requiredKvar).toBeCloseTo(61.97, 2);
    expect(r.bankKvar).toBe(75);
    expect(r.steps).toBe(3);
    expect(r.activeSteps).toBe(2);
    expect(r.activeKvar).toBe(50);
    expect(r.targetReached).toBe(false);
    expect(r.q2).toBeCloseTo(11.97, 2);
    expect(r.s2).toBeCloseTo(100.71, 2);
    expect(r.pf2).toBeCloseTo(0.99, 2);
    expect(r.leading2).toBe(false);
    expect(operatingState(100, 61.9744, 3, 25, 1)).toEqual({ k: 2, reached: false });
  });

  it('very low PF (0.5 -> 0.95) sizes bank, current, released kVA, and 1.43x breaker', () => {
    // Hand working: Q1 = 100 * sqrt(3) = 173.21, S1 = 200.00, I1 = 288.68 A; Q2t = 32.87 -> Qc = 140.34, bank = 150 (6 x 25).
    // Q2 = 23.21, S2 = 102.66, PF2 = 0.97, I2 = 148.17 A, released = 97.34 kVA; Ib = 216.51 A, 1.43 * Ib = 309.60 A -> 315 A.
    const r = calcPfc({ ...base, kw: 100, pf: 0.5, targetPf: 0.95, stepKvar: 25, voltageV: 400 });
    expect(r.q1).toBeCloseTo(173.21, 2);
    expect(r.s1).toBeCloseTo(200.0, 2);
    expect(r.i1).toBeCloseTo(288.68, 2);
    expect(r.q2Target).toBeCloseTo(32.87, 2);
    expect(r.requiredKvar).toBeCloseTo(140.34, 2);
    expect(r.bankKvar).toBe(150);
    expect(r.steps).toBe(6);
    expect(r.activeSteps).toBe(6);
    expect(r.activeKvar).toBe(150);
    expect(r.targetReached).toBe(true);
    expect(r.q2).toBeCloseTo(23.21, 2);
    expect(r.s2).toBeCloseTo(102.66, 2);
    expect(r.pf2).toBeCloseTo(0.97, 2);
    expect(r.i2).toBeCloseTo(148.17, 2);
    expect(r.releasedKva).toBeCloseTo(97.34, 2);
    expect(r.bankCurrentA).toBeCloseTo(216.51, 2);
    expect(r.breakerA).toBe(315);
  });

  it('steps that do not divide required kvar: spare steps (step 15) and non-standard fallback (step 17)', () => {
    // Hand working: 100 kW @ 0.8 -> 0.95 gives Qc = 75.00 - 32.87 = 42.13 kvar.
    // Step 15: next std bank div by 15 is 75 (5 x 15), switches 3 x 15 = 45 (Q2 = 30.00, PF2 = 0.96), Ib = 108.25 A -> 160 A.
    // Step 17: no std bank div by 17 -> ceil(42.13 / 17) * 17 = 51 (3 x 17), Q2 = 24.00, PF2 = 0.97, Ib = 73.61 A, 1.43 * Ib = 105.27 -> 125 A.
    const r15 = calcPfc({ ...base, kw: 100, pf: 0.8, targetPf: 0.95, stepKvar: 15, voltageV: 400 });
    expect(r15.requiredKvar).toBeCloseTo(42.13, 2);
    expect(r15.bankKvar).toBe(75);
    expect(r15.steps).toBe(5);
    expect(r15.activeSteps).toBe(3);
    expect(r15.activeKvar).toBe(45);
    expect(r15.targetReached).toBe(true);
    expect(r15.q2).toBeCloseTo(30.0, 2);
    expect(r15.pf2).toBeCloseTo(0.96, 2);
    expect(r15.bankCurrentA).toBeCloseTo(108.25, 2);
    expect(r15.breakerA).toBe(160);

    const r17 = calcPfc({ ...base, kw: 100, pf: 0.8, targetPf: 0.95, stepKvar: 17, voltageV: 400 });
    expect(r17.bankKvar).toBe(51);
    expect(r17.steps).toBe(3);
    expect(r17.activeSteps).toBe(3);
    expect(r17.activeKvar).toBe(51);
    expect(r17.targetReached).toBe(true);
    expect(r17.q2).toBeCloseTo(24.0, 2);
    expect(r17.pf2).toBeCloseTo(0.97, 2);
    expect(r17.bankCurrentA).toBeCloseTo(73.61, 2);
    expect(r17.breakerA).toBe(125);
  });

  it('step larger than Q1 stays off to avoid leading and suggests a smaller step', () => {
    // Hand working: 50 kW @ 0.90 -> Q1 = 24.22, Q2t = 16.43, Qc = 7.78, bank = 25 (1 x 25).
    // 1 step gives Q = 24.22 - 25 = -0.78 < 0 (leading) -> active = 0, suggestedStep = 20 (ceil(7.78 / 20) * 20 = 20 <= 24.22).
    const r = calcPfc({ ...base, kw: 50, pf: 0.9, targetPf: 0.95, stepKvar: 25, voltageV: 400 });
    expect(r.q1).toBeCloseTo(24.22, 2);
    expect(r.q2Target).toBeCloseTo(16.43, 2);
    expect(r.requiredKvar).toBeCloseTo(7.78, 2);
    expect(r.bankKvar).toBe(25);
    expect(r.steps).toBe(1);
    expect(r.activeSteps).toBe(0);
    expect(r.activeKvar).toBe(0);
    expect(r.targetReached).toBe(false);
    expect(r.suggestedStepKvar).toBe(20);
    expect(r.pf2).toBeCloseTo(0.9, 2);
    expect(r.leading2).toBe(false);
  });

  it('detuning 7% and 14%: harmonics, THD boundaries, and 1/(1-p) capacitor voltage rise', () => {
    // Hand working (U_cap >= 1.05 * U / (1 - p), next standard rating):
    // 400 V: 0% -> 420.00 -> 440 V; 7% -> 420/0.93 = 451.61 -> 460 V; 14% -> 420/0.86 = 488.37 -> 525 V.
    // 415 V: 0% -> 435.75 -> 440 V; 7% -> 468.55 -> 480 V; 14% -> 506.69 -> 525 V.
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'none' })).toMatchObject({ detunedPct: 0, capVoltageV: 440 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'some' })).toMatchObject({ detunedPct: 7, capVoltageV: 460 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'high' })).toMatchObject({ detunedPct: 14, capVoltageV: 525 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'high', thdIPct: 10 })).toMatchObject({ detunedPct: 0, capVoltageV: 440 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'none', thdIPct: 10.1 })).toMatchObject({ detunedPct: 7, capVoltageV: 460 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'none', thdIPct: 40 })).toMatchObject({ detunedPct: 7, capVoltageV: 460 });
    expect(calcPfc({ ...base, voltageV: 400, harmonics: 'none', thdIPct: 40.1 })).toMatchObject({ detunedPct: 14, capVoltageV: 525 });
    expect(calcPfc({ ...base, voltageV: 415, harmonics: 'none' }).capVoltageV).toBe(440);
    expect(calcPfc({ ...base, voltageV: 415, harmonics: 'some' }).capVoltageV).toBe(480);
    expect(calcPfc({ ...base, voltageV: 415, harmonics: 'high' }).capVoltageV).toBe(525);
  });

  it('leading utility bill (negative kvarh) and clamped negative qty / stepKvar', () => {
    // Hand working: bill 72000 kWh, -54000 kvarh / 720 h -> P = 100.00 kW, Q1 = -75.00 kvar (0.80 leading) -> bank = 0.
    // Negative qty in loads and negative stepKvar: pins the existing guard (qty clamped to 0; stepKvar clamped to 1).
    const bill = calcPfc({ ...base, mode: 'bill', kwh: 72000, kvarh: -54000, hours: 720 });
    expect(bill.p).toBeCloseTo(100.0, 2);
    expect(bill.q1).toBeCloseTo(-75.0, 2);
    expect(bill.pf1).toBeCloseTo(0.8, 2);
    expect(bill.leading1).toBe(true);
    expect(bill.leading2).toBe(true);
    expect(bill.requiredKvar).toBeCloseTo(0, 2);
    expect(bill.bankKvar).toBe(0);
    expect(bill.warnings.join(' ')).toMatch(/leading/);

    const loads = loadOf({ ...base, mode: 'loads', loads: [{ name: 'A', kw: 100, pf: 0.8, qty: 1 }, { name: 'B', kw: 50, pf: 0.7, qty: -2 }] });
    expect(loads.p).toBeCloseTo(100.0, 2);
    expect(loads.q).toBeCloseTo(75.0, 2);

    const negStep = calcPfc({ ...base, kw: 100, pf: 0.8, targetPf: 0.95, stepKvar: -25 });
    expect(negStep.stepKvar).toBe(1);
    expect(negStep.bankKvar).toBe(50);
    expect(negStep.steps).toBe(50);
    expect(negStep.activeSteps).toBe(43);
    expect(negStep.q2).toBeCloseTo(32.0, 2);
    expect(negStep.pf2).toBeCloseTo(0.95, 2);
  });

  it('3-phase vi-pf input and capacitor current I = Q / (sqrt(3) * U)', () => {
    // Hand working (standalone calc is 3-phase only): S1 = sqrt(3) * 400 * 144.3376 / 1000 = 100.00 kVA, P = 80.00, Q1 = 60.00.
    // Qc = 60.00 - 80 * tan(acos(0.95)) = 33.71 -> bank = 50, Ib = 50000 / (sqrt(3) * 400) = 72.17 A, 1.43 * Ib = 103.20 A -> 125 A.
    const r = calcPfc({ ...base, mode: 'vi-pf', currentA: 144.3376, pf: 0.8, voltageV: 400, stepKvar: 25 });
    expect(r.s1).toBeCloseTo(100.0, 2);
    expect(r.p).toBeCloseTo(80.0, 2);
    expect(r.q1).toBeCloseTo(60.0, 2);
    expect(r.requiredKvar).toBeCloseTo(33.71, 2);
    expect(r.bankKvar).toBe(50);
    expect(r.bankCurrentA).toBeCloseTo(72.17, 2);
    expect(r.breakerA).toBe(125);
  });

  it('calcPfc: negative kw (-100 kW @ 0.80) counts as 0 demand', () => {
    // Hand working: negative kw -> p = 0, q1 = 0, s1 = 0, pf1 = 1.00, Qc = 0, bank = 0, pf2 = 1.00.
    const r = calcPfc({ ...base, kw: -100, pf: 0.8 });
    expect(r.p).toBeCloseTo(0, 2);
    expect(r.q1).toBeCloseTo(0, 2);
    expect(r.pf1).toBeCloseTo(1, 2);
    expect(r.requiredKvar).toBeCloseTo(0, 2);
    expect(r.bankKvar).toBe(0);
    expect(r.pf2).toBeCloseTo(1, 2);
    expect(r.leading1).toBe(false);
  });

  it('calcPfc: bill with negative kwh (-72000 kWh, 54000 kvarh, 720 h) needs no bank', () => {
    // Hand working: kwh <= 0 counts as no demand (p = 0, q1 = 0, pf1 = 1.00) -> requiredKvar = 0, bankKvar = 0.
    const r = calcPfc({ ...base, mode: 'bill', kwh: -72000, kvarh: 54000, hours: 720 });
    expect(r.p).toBeCloseTo(0, 2);
    expect(r.q1).toBeCloseTo(0, 2);
    expect(r.pf1).toBeCloseTo(1, 2);
    expect(r.requiredKvar).toBeCloseTo(0, 2);
    expect(r.bankKvar).toBe(0);
  });

  it('calcPfc: negative or zero pf falls back to default 0.80', () => {
    // Hand working: pf <= 0 counts as not given -> default 0.80 on 100 kW -> Q1 = 75.00, Q2t = 32.87, Qc = 42.13 -> bank = 50 (2 x 25), Q2 = 25.00, PF2 = 0.97.
    for (const pf of [-0.8, 0]) {
      const r = calcPfc({ ...base, kw: 100, pf, targetPf: 0.95, stepKvar: 25, voltageV: 400 });
      expect(r.q1).toBeCloseTo(75.0, 2);
      expect(r.pf1).toBeCloseTo(0.8, 2);
      expect(r.requiredKvar).toBeCloseTo(42.13, 2);
      expect(r.bankKvar).toBe(50);
      expect(r.pf2).toBeCloseTo(0.97, 2);
    }
  });

  it('calcPfc/operatingState: NaN inputs use finite 0 / default fallbacks', () => {
    // Hand working: kw = NaN -> p = 0, bank = 0.
    // 100 kW with pf/targetPf/stepKvar/voltageV = NaN -> defaults 0.80 / 0.95 / 25 / 400 V:
    // Q1 = 75.00, Qc = 42.13 -> bank = 50 (2 x 25), PF2 = 0.97, capV = 460 (7% detuning), Ib = 72.17 A -> 125 A.
    // operatingState(100, 75, 4, 25, NaN): target = 0.95 -> k = 2 (Q = 25, PF = 0.97 >= 0.95); q1 = NaN -> 0 -> k = 0.
    const z = calcPfc({ ...base, kw: Number.NaN });
    expect(z.p).toBeCloseTo(0, 2);
    expect(z.q1).toBeCloseTo(0, 2);
    expect(z.pf1).toBeCloseTo(1, 2);
    expect(z.bankKvar).toBe(0);

    const r = calcPfc({ ...base, kw: 100, pf: Number.NaN, targetPf: Number.NaN, stepKvar: Number.NaN, voltageV: Number.NaN });
    expect(r.q1).toBeCloseTo(75.0, 2);
    expect(r.targetPf).toBeCloseTo(0.95, 2);
    expect(r.stepKvar).toBe(25);
    expect(r.requiredKvar).toBeCloseTo(42.13, 2);
    expect(r.bankKvar).toBe(50);
    expect(r.steps).toBe(2);
    expect(r.activeKvar).toBe(50);
    expect(r.pf2).toBeCloseTo(0.97, 2);
    expect(r.capVoltageV).toBe(460);
    expect(r.bankCurrentA).toBeCloseTo(72.17, 2);
    expect(r.breakerA).toBe(125);

    expect(operatingState(100, 75, 4, 25, Number.NaN)).toEqual({ k: 2, reached: true });
    expect(operatingState(100, Number.NaN, 4, 25, 0.95)).toEqual({ k: 0, reached: true });
  });
});

describe('power factor report', async () => {
  const { pfcReportHtml } = await import('../docs/pfcReport');
  const { sampleProject } = await import('../data/sampleProject');
  it('has the triangle, the bank and the before / after', () => {
    const html = pfcReportHtml(sampleProject, { ...base, title: 'MDB-1' });
    for (const t of ['Power triangle', '175 kvar', 'Before and after', 'Other targets', '<svg']) expect(html).toContain(t);
  });
});
