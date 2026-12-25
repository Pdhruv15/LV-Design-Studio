import { describe, expect, it } from 'vitest';
import type { MvLoopSection } from '../types';
import { gridImpedance, type Impedance } from './electrical';
import { loadCurrent, matchSections, mvCableData, mvCableOf, mvRing, parseLoopCable, sectionEnds, type MvRingInput } from './mvRing';

/** The figures of the approved mockup (docs/mockups/mv-closed-ring-mockup.html), worked out independently of this code. */
const CABLE = '3C × 240 mm² Cu XLPE 11 kV';
const load = (kva: number) => loadCurrent(kva * 0.9, kva * Math.sin(Math.acos(0.9)), 11);
const supply = { z: gridImpedance({ id: 'G', name: 'G', kv: 11, faultKa: 20, xr: 10 }, 11000)!, kv: 11 };
const points = (kva: number[], first = 1) => kva.map((k, i) => ({ name: `R${first + i}`, load: load(k) }));
const sec = (from: string, to: string, p: Partial<MvLoopSection> = {}): MvLoopSection => ({ from, to, ...p });

const CLOSED: MvRingInput = {
  type: 'closed', points: points([500, 1000, 630, 800, 1000, 630, 500, 990]), cable: CABLE, ratedA: 400, lengthM: 5000, supply,
  sections: [
    sec('', 'R1', { lengthM: 800 }), sec('R1', 'R2', { lengthM: 450 }), sec('R3', 'R4', { lengthM: 700, csaMm2: 150, metal: 'cu', ratedA: 300 }),
    sec('R4', 'R5', { lengthM: 350 }), sec('R6', 'R7', { lengthM: 600 }), sec('R7', 'R8', { lengthM: 500, csaMm2: 185, metal: 'cu', ratedA: 340 }), sec('R8', '', { lengthM: 750 })
  ]
};
const OPEN: MvRingInput = {
  type: 'open', points: points([1000, 630, 1000, 500], 11), cable: CABLE, ratedA: 400, lengthM: 2000, supply, openSection: 2,
  sections: [sec('', 'R11', { lengthM: 600 }), sec('R12', 'R13', { lengthM: 500, csaMm2: 150, metal: 'cu', ratedA: 300 }), sec('R14', '', { lengthM: 300 })]
};
const one = (v: (number | undefined)[]) => v.map((x) => x?.toFixed(1));

describe('closed ring', () => {
  const r = mvRing(CLOSED);
  it('splits the load by impedance: ends 155.6 and 161.9 A, the flows meeting at the fifth RMU', () => {
    expect(r.problem).toBeUndefined();
    expect(r.shareM).toBe(425);
    expect(one(r.sections.map((s) => s.currentA))).toEqual(['155.6', '129.4', '76.9', '43.8', '1.9', '50.6', '83.7', '109.9', '161.9']);
  });
  it('gives the worst current with any one other section out, and % of each rating', () => {
    expect(one(r.sections.map((s) => s.worstA))).toEqual(['317.5', '291.3', '238.8', '205.7', '163.8', '206.3', '239.3', '265.6', '317.5']);
    expect(one(r.sections.map((s) => s.pct))).toEqual(['79.4', '72.8', '59.7', '68.6', '40.9', '51.6', '59.8', '78.1', '79.4']);
  });
  it('gives the fault level at each RMU through both ways in parallel', () => {
    expect(one(r.faultKa)).toEqual(['16.8', '15.8', '15.1', '14.6', '14.6', '14.9', '15.7', '17.0']);
  });
  it('balances: the two ends add to the load, each point takes its own, and the voltage round the ring is nothing', () => {
    // Signed currents rebuilt from the loads and the split: the ends' sum is the whole load.
    const total = CLOSED.points.reduce((a, p) => ({ r: a.r + p.load.r, x: a.x + p.load.x }), { r: 0, x: 0 });
    let kv: Impedance = { r: 0, x: 0 }, through: Impedance = { r: 0, x: 0 };
    const z = r.sections.map((s) => ({ r: (s.rOhmPerKm! * (1 + 0.00393 * 70) * s.lengthM!) / 1000, x: (s.xOhmPerKm! * s.lengthM!) / 1000 }));
    const zTot = z.reduce((a, b) => ({ r: a.r + b.r, x: a.x + b.x }));
    // First current = sum(load × impedance beyond it) / total impedance.
    let num: Impedance = { r: 0, x: 0 };
    CLOSED.points.forEach((p, k) => { const b = z.slice(k + 1).reduce((a, q) => ({ r: a.r + q.r, x: a.x + q.x }), { r: 0, x: 0 }); num = { r: num.r + p.load.r * b.r - p.load.x * b.x, x: num.x + p.load.r * b.x + p.load.x * b.r }; });
    const m = zTot.r ** 2 + zTot.x ** 2, first = { r: (num.r * zTot.r + num.x * zTot.x) / m, x: (num.x * zTot.r - num.r * zTot.x) / m };
    r.sections.forEach((s, j) => {
      const i = { r: first.r - through.r, x: first.x - through.x };
      expect(Math.hypot(i.r, i.x)).toBeCloseTo(s.currentA!, 9);
      kv = { r: kv.r + i.r * z[j].r - i.x * z[j].x, x: kv.x + i.r * z[j].x + i.x * z[j].r };
      if (j < CLOSED.points.length) through = { r: through.r + CLOSED.points[j].load.r, x: through.x + CLOSED.points[j].load.x };
    });
    expect(Math.hypot(kv.r, kv.x)).toBeLessThan(1e-9);
    expect(Math.hypot(through.r - total.r, through.x - total.x)).toBeLessThan(1e-9);
  });
  it('section 8 as 120 mm² at 270 A: 98.4 %', () => {
    const near = mvRing({ ...CLOSED, sections: CLOSED.sections!.map((s) => (s.from === 'R7' ? { ...s, csaMm2: 120, ratedA: 270 } : s)) });
    expect(near.sections[7].pct?.toFixed(1)).toBe('98.4');
    expect([near.sections[0].currentA!.toFixed(1), near.sections[8].currentA!.toFixed(1)]).toEqual(['160.0', '157.6']);
  });
  it('one RMU: two sections, each with its own length, both ways in parallel', () => {
    const x = mvRing({ type: 'closed', points: points([1000]), cable: CABLE, ratedA: 400, lengthM: 1000, supply, sections: [sec('', 'R1', { lengthM: 250 })] });
    expect(x.sections.map((s) => s.lengthM)).toEqual([250, 750]);
    expect(x.sections[0].currentA! / x.sections[1].currentA!).toBeCloseTo(3, 9);
    expect(x.sections.map((s) => s.worstA!.toFixed(1))).toEqual(['52.5', '52.5']);
    expect(x.faultKa[0]!).toBeLessThan(20);
  });
  it('a section of no length is a solid joint', () => {
    const x = mvRing({ type: 'closed', points: points([500, 500]), cable: CABLE, ratedA: 400, lengthM: 1000, supply, sections: [sec('', 'R1', { lengthM: 0 })] });
    expect(x.problem).toBeUndefined();
    expect(x.faultKa[0]!.toFixed(6)).toBe('20.000000');
    expect(x.sections.every((s) => Number.isFinite(s.currentA!))).toBe(true);
  });
});

describe('open ring and radial feeder', () => {
  it('open ring: from each end to the N/O, one path to each RMU', () => {
    const r = mvRing(OPEN);
    expect(one(r.sections.map((s) => s.currentA))).toEqual(['85.6', '33.1', '0.0', '52.5', '78.7']);
    expect(one(r.sections.map((s) => s.worstA))).toEqual(['164.3', '111.8', '85.6', '138.0', '164.3']);
    expect(one(r.faultKa)).toEqual(['17.1', '15.9', '17.1', '18.5']);
  });
  it('open ring with no single N/O: no normal current or fault level, the worst case still', () => {
    const r = mvRing({ ...OPEN, openSection: undefined });
    expect(r.sections.every((s) => s.currentA === undefined && s.worstA! > 0 && s.pct! > 0)).toBe(true);
    expect(r.faultKa.every((v) => v === undefined)).toBe(true);
  });
  it('radial: no return section, current falling along the feeder, no worst case, % on the current', () => {
    const r = mvRing({ type: 'radial', points: points([1000, 630]), cable: CABLE, ratedA: 400, lengthM: 800, supply });
    expect(r.sections.map((s) => [s.from, s.to, s.lengthM])).toEqual([['', 'R1', 400], ['R1', 'R2', 400]]);
    expect(one(r.sections.map((s) => s.currentA))).toEqual(['85.6', '33.1']);
    expect(r.sections.every((s) => s.worstA === undefined)).toBe(true);
    expect(r.sections[0].pct!.toFixed(1)).toBe('21.4');
    expect(r.faultKa[1]!).toBeLessThan(r.faultKa[0]!);
  });
  it('radial cut by an N/O: nothing beyond it', () => {
    const r = mvRing({ type: 'radial', points: points([1000, 630]), cable: CABLE, ratedA: 400, lengthM: 800, supply, fed: 1 });
    expect(r.sections[1].currentA).toBe(0);
    expect(r.faultKa[1]).toBeUndefined();
  });
});

describe('what is missing', () => {
  const base: MvRingInput = { type: 'closed', points: points([500, 500]), cable: CABLE, ratedA: 400, lengthM: 900, supply };
  it('no lengths, and nothing left for the blank sections', () => {
    expect(mvRing({ ...base, lengthM: undefined }).problem).toBe('lengths');
    expect(mvRing({ ...base, sections: [sec('', 'R1', { lengthM: 900 })] }).problem).toBe('no-length');
  });
  it('every section typed: they win over the loop\'s length, and a difference is told', () => {
    const all = [sec('', 'R1', { lengthM: 400 }), sec('R1', 'R2', { lengthM: 400 }), sec('R2', '', { lengthM: 400 })];
    const r = mvRing({ ...base, sections: all });
    expect([r.problem, r.totalM, r.differs]).toEqual([undefined, 1200, true]);
    expect(mvRing({ ...base, lengthM: 1200, sections: all }).differs).toBe(false);
    expect(mvRing({ ...base, lengthM: undefined, sections: all }).problem).toBeUndefined();
  });
  it('a loop cable that is not clear: nothing is calculated until each section has one', () => {
    expect(mvRing({ ...base, cable: '3C × 240 mm² XLPE' }).problem).toBe('cable');
    const chosen = mvRing({ ...base, cable: undefined, sections: sectionEnds(['R1', 'R2'], 'closed').map(([f, t]) => sec(f, t, { csaMm2: 240, metal: 'al' })) });
    expect(chosen.problem).toBeUndefined();
    expect(chosen.sections.every((s) => s.ratedA === undefined && s.pct === undefined && s.worstA! > 0)).toBe(true);
  });
  it('a blank rating takes the loop\'s only with the loop\'s cable', () => {
    const r = mvRing({ ...base, sections: [sec('', 'R1', { csaMm2: 185, metal: 'cu' }), sec('R1', 'R2', { csaMm2: 240, metal: 'cu' }), sec('R2', '', { csaMm2: 240, metal: 'al' })] });
    expect(r.sections.map((s) => s.ratedA)).toEqual([undefined, 400, undefined]);
  });
  it('a normally open point on a closed ring: no currents', () => {
    const r = mvRing({ ...base, closedNop: true });
    expect([r.problem, r.sections[0].currentA, r.faultKa[0]]).toEqual(['closed-nop', undefined, undefined]);
  });
  it('typed R and X take the place of the size\'s', () => {
    const r = mvRing({ ...base, sections: [sec('', 'R1', { rOhmPerKm: 0.2, xOhmPerKm: 0.11 })] });
    expect([r.sections[0].rOhmPerKm, r.sections[0].xOhmPerKm, r.sections[1].rOhmPerKm]).toEqual([0.2, 0.11, 0.0754]);
  });
});

describe('cables', () => {
  it('reads one size and metal from the loop\'s text', () => {
    expect(parseLoopCable(CABLE)).toEqual({ csaMm2: 240, metal: 'cu' });
    expect(parseLoopCable('3 × 1C × 185 mm² Al XLPE')).toEqual({ csaMm2: 185, metal: 'al' });
    expect(parseLoopCable('1C x 300sqmm Copper')).toEqual({ csaMm2: 300, metal: 'cu' });
  });
  it('never guesses', () => {
    for (const t of [undefined, '', '240 mm²', '3C × 240 Cu', '2 × 3C × 240 mm² Cu', '3 × 3C × 240 mm² Cu', '2 runs 240 mm² Cu', '3C × 630 mm² Cu', '3C × 240 mm² Cu + 35 mm² Cu', '3C × 240 mm² Cu/Al']) {
      expect(parseLoopCable(t), String(t)).toBeUndefined();
    }
  });
  it('takes only plain forms as one cable per phase', () => {
    for (const t of ['3C×240 mm² Cu × 2', '2(3C × 240 mm² Cu)', '2-3C×240 mm² Cu', 'two 3C × 240 mm² Cu', 'double 3C 240mm2 Cu', '3C 240 mm² Cu, 2 per phase', '3C 240 mm² XLPE Cu screen']) {
      expect(parseLoopCable(t), t).toBeUndefined();
    }
    for (const t of ['3C × 240 mm² Cu XLPE/SWA/PVC', '3C × 240 mm² Cu XLPE 11 kV', '240 sq mm copper', '3 core 240mm2 Cu, 6.35/11 kV XLPE', '3 x 240 mm² (Cu) cable', 'Cu XLPE 3C x 240 mm²']) {
      expect(parseLoopCable(t), t).toEqual({ csaMm2: 240, metal: 'cu' });
    }
  });
  it('takes the cores either side of the size, and a voltage with its highest value', () => {
    for (const t of ['3-core 240 mm² Cu', '240 mm² Cu 3C', '240 mm² 3C Cu XLPE', '1 × 3C × 240 mm² Cu', '3C × 240 mm² Cu XLPE 6.35/11(12) kV', '240 mm² Cu 3-core 11 kV']) {
      expect(parseLoopCable(t), t).toEqual({ csaMm2: 240, metal: 'cu' });
    }
    for (const t of ['2 × 3C × 240 mm² Cu', '3C × 240 mm² Cu × 2', '11 × 3C × 240 mm² Cu', '240 mm² Cu 2 × 3C', '3C × 240 mm² Cu 3C', '2-3-core 240 mm² Cu', '4C 240 mm² Cu', '240 mm² Cu 4C', '240 mm² Cu (2)', '3C × 240 mm² Cu 2 kV/2']) {
      expect(parseLoopCable(t), t).toBeUndefined();
    }
  });
  it('list choices and their data', () => {
    expect(mvCableOf('240 mm² Al')).toEqual({ csaMm2: 240, metal: 'al' });
    expect(mvCableOf('50 mm² Cu')).toBeUndefined();
    expect(mvCableData({ csaMm2: 240, metal: 'cu' })).toEqual({ r: 0.0754, x: 0.087 });
    expect(mvCableData({ csaMm2: 240, metal: 'al' })).toEqual({ r: 0.125, x: 0.087 });
  });
  it('matches a section by its ends, either way round, except where both ways are sections', () => {
    const stored = [sec('R2', 'R1', { lengthM: 5 })];
    expect(matchSections(stored, sectionEnds(['R1', 'R2'], 'open'))[1]).toBe(stored[0]);
    const one = [sec('', 'R1', { lengthM: 5 })];
    expect(matchSections(one, sectionEnds(['R1'], 'closed'))).toEqual([one[0], undefined]);
  });
});
