import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { startSamples } from '../model/startSamples';
import type { Board, Feeder, Project } from '../types';
import { breakerSideRatio } from './boardVoltage';
import { evaluateFeeder, faultCurrentKA, faultWithUnits, impedanceToBoard } from './electrical';
import { failReasons } from './quickFix';
import { recommend } from './sizing';

const r2 = (n: number) => Math.round(n * 100) / 100;

// The breaker of a feeder with an in-line transformer sits on board A (primary, Vp); the cable runs at the secondary Vs.
// Breaker Ib = cable Ib × Vs / Vp; In is compared with the cable's Iz referred to the secondary: In × Vp / Vs.
const make = (secV: number, kva: number, loadKw: number, cable: number, inA: number): Project => ({
  ...sampleProject,
  faultPoints: undefined,
  boards: [...sampleProject.boards, { id: 'SUB', name: 'SUB', kind: 'SMDB', upstreamId: 'MDB-1', voltageV: secV } as Board],
  feeders: [...sampleProject.feeders,
    { id: 'INC-SUB', boardId: 'MDB-1', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 50, cableCsaMm2: cable, cores: 4, breakerRatingA: inA, breakerIcuKa: 36, inlineTx: { sourceKva: kva, sourceImpedancePct: 6, vectorGroup: 'Dyn11' } } as Feeder,
    { id: 'L-SUB', boardId: 'SUB', name: 'Load', loadKw, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 36 } as Feeder]
});
const inc = (p: Project) => p.feeders.find((f) => f.id === 'INC-SUB')!;
const withIn = (p: Project, inA: number): Project => ({ ...p, feeders: p.feeders.map((f) => (f.id === 'INC-SUB' ? { ...f, breakerRatingA: inA } : f)) });

describe('breaker before a step-up in-line transformer (415 / 690 V, hand-checked)', () => {
  // 200 kW at PF 0.85 below, 690 V: cable Ib = 200000 ÷ (√3 × 690 × 0.85) = 196.88 A.
  // The breaker is on the 415 V board: Ib = 196.88 × 690 ÷ 415 = 327.34 A. In 250 A fails In ≥ Ib; 400 A passes.
  // Referred to the cable: 400 × 415 ÷ 690 = 240.58 A, to be at or under the cable's Iz.
  const p = make(690, 500, 200, 95, 400);
  it('ratio and breaker Ib', () => {
    expect(r2(breakerSideRatio(p, inc(p)))).toBe(1.66);
    const r = evaluateFeeder(p, inc(p));
    expect(r2(r.ib)).toBe(196.88);
    expect(r2(r.breakerIb!)).toBe(327.34);
    expect(r2(r.loadingPct)).toBe(81.84); // 327.34 ÷ 400
  });
  it('250 A fails, 400 A passes the Ib and overload checks', () => {
    const small = evaluateFeeder(withIn(p, 250), inc(withIn(p, 250)));
    expect(small.protectionStatus).toBe('bad');
    expect(failReasons(p, small).join(' ')).toContain('Breaker too small: Ib 327.3 A > In 250 A');
    const ok = evaluateFeeder(p, inc(p));
    expect(ok.protectionStatus).toBe('ok');
    expect(r2(400 * 415 / 690)).toBe(240.58);
    expect(400 / ok.breakerRatio!).toBeLessThanOrEqual(ok.ampacity);
  });
  it('a cable too small for the referred In is not protected', () => {
    const r = evaluateFeeder(withIn(p, 630), inc(withIn(p, 630))); // 630 × 415 ÷ 690 = 378.91 A against a 95 mm² cable
    expect(r2(630 * 415 / 690)).toBe(378.91);
    expect(r.ampacity).toBeLessThan(378.91);
    expect(r.protectionStatus).toBe('bad');
  });
  it('the fault at the cable end is the secondary fault × Vs / Vp; Icu is checked against the fault at board A', () => {
    const r = evaluateFeeder(p, inc(p));
    const sec = faultWithUnits(p, 'SUB', impedanceToBoard(p, 'SUB'), 690).ikKa; // SUB's own fault level, the PV's share included
    expect(r.endFaultKA).toBeCloseTo((sec * 690) / 415, 9);
    expect(r.breakerFaultKA).toBeCloseTo(faultWithUnits(p, 'MDB-1', impedanceToBoard(p, 'MDB-1'), 415).ikKa, 9); // the demonstration project's PV circuit adds 0.08 kA: 29.22 → 29.30
    expect(r.breakerFaultKA - faultCurrentKA(impedanceToBoard(p, 'MDB-1'), 415)).toBeCloseTo(0.083, 3);
  });
  it('sizing picks the breaker from the breaker-side current', () => {
    const rec = recommend(p, inc(p), 'optimise');
    expect(rec.breakerRatingA).toBeGreaterThanOrEqual(327.34 / 0.85);
  });
});

describe('breaker before a step-down in-line transformer (415 / 208 V)', () => {
  // 50 kW at PF 0.85, 208 V: cable Ib = 50000 ÷ (√3 × 208 × 0.85) = 163.28 A; breaker Ib = 163.28 × 208 ÷ 415 = 81.84 A.
  const p = make(208, 100, 50, 95, 100);
  it('the breaker carries less than the cable', () => {
    const r = evaluateFeeder(p, inc(p));
    expect(r2(r.ib)).toBe(163.28);
    expect(r2(r.breakerRatio!)).toBe(0.5);
    expect(r2(r.breakerIb!)).toBe(81.84);
    expect(r.protectionStatus).toBe('ok'); // 100 A ≥ 81.84 A, and 100 × 415 ÷ 208 = 199.52 A within Iz
    expect(evaluateFeeder(withIn(p, 80), inc(withIn(p, 80))).protectionStatus).toBe('bad');
  });
});

describe('a feeder without an in-line transformer', () => {
  it('has ratio 1, and breaker Ib equal to Ib, in the demonstration project and every start sample', () => {
    for (const q of [sampleProject, ...startSamples().map((s) => s.project)]) {
      for (const f of q.feeders) {
        expect(breakerSideRatio(q, f)).toBe(1);
        const r = evaluateFeeder(q, f);
        expect(r.breakerIb).toBeUndefined(); // the result has no extra keys without an in-line transformer
        expect(r.breakerRatio).toBeUndefined();
        expect(r.protectionStatus).toBe(r.ib <= f.breakerRatingA && f.breakerRatingA <= r.ampacity ? 'ok' : 'bad');
        expect(r.loadingPct).toBe((r.ib / f.breakerRatingA) * 100);
      }
    }
  });
});
