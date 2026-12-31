import { describe, expect, it } from 'vitest';
import type { Feeder, Phase, Project } from '../types';
import { designCurrentA, incomerBasis, rOperatingOhmPerKm, voltageDropPct } from './electrical';
import { boardPhaseKw, boardPhasePQ } from './loadSchedule';
import { connectedPhaseKw } from './panelDemand';
import { boardSummary } from './summary';
import { phaseBalance } from './phaseBalance';
import { phaseSeenFrom, supplyPhaseOf } from './boardPhases';
import { unbalancedFlow } from './unbalancedFlow';
import { feederPhaseKw } from '../model/phases';
import { getCable } from './cableTable';

/** Rules for a board on a single-phase (2-core) incomer: whatever its circuits are labelled, one phase conductor and
 * the neutral carry everything. The expected figures are worked out here by hand, from the loads alone. */

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const PH = ['R', 'Y', 'B'] as const;
type Ph = (typeof PH)[number];
const near = (a: number, b: number, what: string) => expect(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} is not ${b}`).toBe(true);

const load = (id: string, boardId: string, kw: number, pf: number, phase?: Phase, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: kw, demandFactor: 1, powerFactor: pf, lengthM: 15, cableCsaMm2: 4, cores: 2, breakerRatingA: 20, breakerIcuKa: 10, ...(phase ? { phase } : {}), ...more
});
const cable = (from: string, to: string, cores: 2 | 4, lengthM: number, csa: number, phase?: Phase): Feeder =>
  ({ ...load(`${from}-${to}`, from, 0, 0.9, phase), cores, lengthM, cableCsaMm2: csa, feedsBoardId: to, breakerRatingA: 100 });
/** MDB (transformer) → DB on a 2-core incomer, optionally → SUB on another 2-core cable. */
const net = (feeders: Feeder[], sub = false, voltageV = 400): Project => ({
  name: 'T', voltageV, frequencyHz: 50, ambientC: 30, vdLimitPct: 4, updatedAt: '',
  boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'DB', name: 'DB', upstreamId: 'MDB' }, ...(sub ? [{ id: 'SUB', name: 'SUB', upstreamId: 'DB' }] : [])],
  feeders
});

interface Case { p: Project; inc: Feeder; kw: number; kvar: number; mainKw: Record<Ph, number>; expected?: Ph }
/** Random network with the hand-worked totals. */
function draw(r: () => number): Case {
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const incPhase = pick([undefined, 'R', 'Y', 'B'] as const), sub = r() < 0.5;
  const inc = cable('MDB', 'DB', 2, 5 + r() * 60, pick([10, 16, 25, 35]), incPhase);
  const feeders = [inc], labels = new Set<Ph>();
  if (sub) {
    const phase = pick([undefined, 'R', 'Y', 'B'] as const);
    if (phase) labels.add(phase);
    feeders.push(cable('DB', 'SUB', 2, 5 + r() * 30, 10, phase));
  }
  let kw = 0, kvar = 0;
  const mode = pick(['none', 'one', 'mixed'] as const), same = pick(PH), n = 1 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const phase = mode === 'none' ? undefined : mode === 'one' ? same : pick([undefined, 'R', 'Y', 'B'] as const);
    const k = 0.2 + r() * 3, pf = 0.7 + r() * 0.3, df = 0.4 + r() * 0.6, fire = r() < 0.2;
    if (phase) labels.add(phase);
    feeders.push(load(`c${i}`, sub && r() < 0.5 ? 'SUB' : 'DB', k, pf, phase, { demandFactor: fire ? 1 : df, ...(fire ? { fireOnly: true } : {}) }));
    const d = fire ? 0 : k * df;
    kw += d; kvar += d * Math.tan(Math.acos(pf));
  }
  const mainKw = { R: 0, Y: 0, B: 0 };
  for (let i = 0; i < 3; i++) if (r() < 0.6) { const ph = pick(PH), k = r() * 5; mainKw[ph] += k; feeders.push(load(`m${i}`, 'MDB', k, 1, ph)); }
  return { p: net(feeders, sub, pick([380, 400, 415])), inc, kw, kvar, mainKw, expected: incPhase ?? (labels.size === 1 ? [...labels][0] : undefined) };
}
const forAll = (seed: number, check: (c: Case) => void) => { const r = rng(seed); for (let i = 0; i < 500; i++) check(draw(r)); };
/** The same project as it runs normally (its fire-only circuits taken out). */
const noFire = (p: Project): Project => ({ ...p, feeders: p.feeders.filter((f) => !f.fireOnly) });

describe('single-phase incomers', () => {
  it('1 current: the whole load over the phase voltage, whatever the circuit labels', () => forAll(1, ({ p, inc, kw, kvar }) => {
    near(designCurrentA(inc, noFire(p)), (Math.hypot(kw, kvar) * 1000) / (p.voltageV / Math.sqrt(3)), 'Ib');
  }));

  it('2 voltage drop: 2 × L × (R·P + X·Q) ÷ U0² on the whole load', () => forAll(2, ({ p, inc, kw, kvar }) => {
    const u0 = p.voltageV / Math.sqrt(3), q = noFire(p);
    const r = rOperatingOhmPerKm(inc.cableCsaMm2, p.vdTempC), x = getCable(inc.cableCsaMm2).xOhmPerKm;
    near(voltageDropPct(inc, q), (2 * (inc.lengthM / 1000) * (r * kw + x * kvar) * 1000 * 100) / (u0 * u0), 'Vd');
  }));

  it('3 the labels below change nothing on the incomer', () => forAll(3, ({ p, inc }) => {
    const bare: Project = { ...p, feeders: p.feeders.map((f) => (f.boardId === 'MDB' ? f : { ...f, phase: undefined })) };
    near(designCurrentA(inc, p), designCurrentA(inc, bare), 'Ib');
    near(voltageDropPct(inc, p), voltageDropPct(inc, bare), 'Vd');
  }));

  it('4 the board above: all of it on the one phase, or a third each when no phase is known', () => forAll(4, ({ p, inc, kw, kvar, mainKw, expected }) => {
    const q = noFire(p), fires = p.feeders.length !== q.feeders.length;
    if (!fires) expect(supplyPhaseOf(p, inc)).toBe(expected);
    const on = supplyPhaseOf(q, inc);
    const pq = boardPhasePQ(q, 'MDB'), k = boardPhaseKw(q, 'MDB'), tag = feederPhaseKw(q, inc), pb = phaseBalance(q, 'MDB');
    for (const ph of PH) {
      const share = on ? (ph === on ? 1 : 0) : 1 / 3;
      near(pq[ph].p, mainKw[ph] + kw * share, `P ${ph}`);
      near(pq[ph].q, kvar * share, `Q ${ph}`);
      near(k[ph], mainKw[ph] + kw * share, `kW ${ph}`);
      near(tag[ph], kw * share, `tag ${ph}`);
      near(pb.kw[ph], mainKw[ph] + kw * share, `balance ${ph}`);
    }
  }));

  it('5 fire-only loads are on the same phase, and the connected load too', () => forAll(5, ({ p, inc }) => {
    const on = supplyPhaseOf(p, inc), main = (ph: Ph) => p.feeders.filter((f) => f.boardId === 'MDB' && !f.feedsBoardId && f.phase === ph).reduce((s, f) => s + f.loadKw, 0);
    const below = p.feeders.filter((f) => f.boardId !== 'MDB'), all = below.reduce((s, f) => s + f.loadKw, 0);
    const run = below.reduce((s, f) => s + f.loadKw * f.demandFactor, 0);
    const c = connectedPhaseKw(p, 'MDB'), fire = boardPhasePQ({ ...p, fireMode: true }, 'MDB');
    for (const ph of PH) {
      const share = on ? (ph === on ? 1 : 0) : 1 / 3;
      near(c[ph], main(ph) + all * share, `connected ${ph}`);
      near(fire[ph].p, main(ph) + run * share, `fire ${ph}`);
    }
  }));

  it('6 the phase balance flow agrees with the study: neutral = phase current, and the drop on the one phase', () => forAll(6, ({ p, inc, kw, kvar }) => {
    const q = noFire(p);
    if (kw < 0.1) return;
    const flow = unbalancedFlow(q), db = flow.boards.find((b) => b.boardId === 'DB')!, mdb = flow.boards.find((b) => b.boardId === 'MDB')!;
    expect(flow.converged).toBe(true);
    const on = supplyPhaseOf(q, inc);
    if (on) expect(db.worstPhase).toBe(on);
    expect(db.unbalancePct).toBe(0);
    // Its power at its own voltage; with a sub-board there are also that cable's losses (under 6 %).
    const i = (Math.hypot(kw, kvar) * 1000) / db.voltageV[db.worstPhase];
    expect(db.neutralA).toBeGreaterThan(i * 0.999);
    expect(db.neutralA).toBeLessThan(i * (q.boards.length > 2 ? 1.06 : 1.001));
    // Drop along the cable, exact phasors against the first-order formula.
    const along = ((mdb.voltageV[db.worstPhase] - db.voltageV[db.worstPhase]) / (q.voltageV / Math.sqrt(3))) * 100, formula = voltageDropPct(inc, q);
    if (on || Math.max(...PH.map((ph) => mdb.voltageV[ph])) - Math.min(...PH.map((ph) => mdb.voltageV[ph])) < 0.01) {
      expect(along).toBeGreaterThan(formula * 0.97);
      expect(along).toBeLessThan(formula * 1.2 + 0.02);
    }
  }));

  it('7 a three-phase incomer keeps the circuit labels as they are', () => forAll(7, ({ p }) => {
    const q = noFire({ ...p, boards: p.boards.slice(0, 2), feeders: p.feeders.filter((f) => f.boardId !== 'SUB' && f.feedsBoardId !== 'SUB').map((f) => (f.feedsBoardId ? { ...f, cores: 4 } : f)) });
    const want = { R: 0, Y: 0, B: 0 };
    for (const f of q.feeders) if (!f.feedsBoardId) for (const ph of PH) want[ph] += f.loadKw * f.demandFactor * (f.phase ? (f.phase === ph ? 1 : 0) : 1 / 3);
    const got = boardPhaseKw(q, 'MDB'), inc = q.feeders.find((f) => f.feedsBoardId)!;
    for (const ph of PH) near(got[ph], want[ph], ph);
    for (const ph of PH) near(incomerBasis(inc, q).phases[ph].p, boardPhasePQ(q, 'DB')[ph].p, `incomer ${ph}`);
  }));

  it('8 the board shows the same current as its incomer, its loading on it, and a phase to neutral voltage', () => forAll(8, ({ p, inc, kw, kvar }) => {
    const q = noFire(p), board = { ...q.boards[1], ratedCurrentA: 63 }, u0 = q.voltageV / Math.sqrt(3);
    const s = boardSummary({ ...q, boards: q.boards.map((b) => (b.id === 'DB' ? board : b)) }, board), a = (Math.hypot(kw, kvar) * 1000) / u0;
    near(s.currentA, a, 'board current');
    near(s.currentA, designCurrentA(inc, q), 'incomer current');
    near(s.loadingPct!, (a / 63) * 100, 'loading');
    near(s.voltageV, (u0 * s.voltagePct) / 100, 'voltage');
    const main = boardSummary(q, q.boards[0]);
    near(main.currentA, (main.demandKva * 1000) / (Math.sqrt(3) * q.voltageV), 'main board current');
    near(main.voltageV, (q.voltageV * main.voltagePct) / 100, 'main board voltage');
  }));
});

describe('single-phase incomers, worked cases', () => {
  const p = (inc?: Phase, circuit?: Phase) => net([cable('MDB', 'DB', 2, 40, 16, inc), load('a', 'DB', 8, 0.9, circuit)]);

  it('8 kW at PF 0.9 with no phase set takes 38.5 A, not a third of it', () => {
    for (const q of [p(), p('R'), p('Y', 'B'), p(undefined, 'R')]) expect(designCurrentA(q.feeders[0], q)).toBeCloseTo(8000 / 0.9 / (400 / Math.sqrt(3)), 6);
  });

  it('asks for a phase only where it is not known', () => {
    expect(phaseBalance(p(), 'MDB').unassigned.map((f) => f.id)).toEqual(['a']);
    expect(phaseBalance(p('Y'), 'MDB').unassigned).toEqual([]);
    expect(phaseBalance(p('Y'), 'DB').neutralA).toBeCloseTo(38.49, 2);
  });

  it('a circuit is seen on the phase of the incomer above it, and on its own label at its own board', () => {
    const q = p('Y', 'B'), a = q.feeders[1];
    expect(phaseSeenFrom(q, 'MDB', a)).toBe('Y');
    expect(phaseSeenFrom(q, 'DB', a)).toBe('B');
  });

  it('a chain of boards takes its phase from the topmost single-phase cable; a 3-phase cable starts afresh', () => {
    const chain = (top: 2 | 4, mid: 2 | 4, topPhase?: Phase): Project => ({
      ...net([cable('MDB', 'DB', top, 20, 16, topPhase), cable('DB', 'SUB', mid, 20, 16), cable('SUB', 'LAST', 2, 20, 16, 'Y'), load('a', 'LAST', 3, 1), load('b', 'DB', 1, 1, 'R')], true),
      boards: [...net([], true).boards, { id: 'LAST', name: 'LAST', upstreamId: 'SUB' }]
    });
    const down = chain(2, 2, 'B');
    for (const f of down.feeders.slice(0, 3)) expect(supplyPhaseOf(down, f)).toBe('B');
    const fresh = chain(4, 2);
    expect(supplyPhaseOf(fresh, fresh.feeders[1])).toBe('Y'); // not the R of the circuit on the 3-phase board above
    const mixed = chain(2, 4, 'B');
    expect(phaseSeenFrom(mixed, 'MDB', mixed.feeders[3])).toBe('B');
    expect(phaseSeenFrom(mixed, 'DB', mixed.feeders[3])).toBe('Y');
  });

  /** MDB → DB on four cores → SUB on two. */
  const below = (phase: Phase | undefined, kw: number, ...more: Feeder[]) => net([cable('MDB', 'DB', 4, 40, 35), cable('DB', 'SUB', 2, 5, 16, phase), load('a', 'SUB', kw, 0.9), ...more], true);

  it('flow: with no phase known the board above sees a balanced load', () => {
    const top = unbalancedFlow(below(undefined, 8)).boards.find((b) => b.boardId === 'DB')!;
    const even = unbalancedFlow(net([cable('MDB', 'DB', 4, 40, 35), load('x', 'DB', 8, 0.9, 'RYB', { cores: 4 })])).boards.find((b) => b.boardId === 'DB')!;
    expect(top.neutralA).toBeLessThan(0.01);
    expect(top.vdPct.R).toBeCloseTo(even.vdPct.R, 1);
  });

  it('flow: with no phase known the cable losses are shared evenly on the board above', () => {
    const cab = cable('DB', 'SUB', 2, 100, 16), inc = cable('MDB', 'DB', 4, 40, 35);
    const q = net([inc, cab, load('a', 'SUB', 15, 1)], true), f = unbalancedFlow(q).boards;
    const i = f.find((b) => b.boardId === 'SUB')!.neutralA; // phase current = neutral current
    const lossKw = (2 * i * i * rOperatingOhmPerKm(16, q.vdTempC) * 0.1) / 1000;
    expect(lossKw).toBeGreaterThan(1);
    const even = unbalancedFlow(net([inc, load('x', 'DB', 15 + lossKw, 1, 'RYB', { cores: 4 })])).boards.find((b) => b.boardId === 'DB')!;
    expect(Math.abs(f.find((b) => b.boardId === 'DB')!.vdPct.R / even.vdPct.R - 1)).toBeLessThan(0.03);
  });

  it('flow: a single-phase board is judged on its own phase, however low the others are above it', () => {
    const sub = unbalancedFlow(below('R', 0.1, load('heavy', 'DB', 15, 1, 'Y'))).boards.find((b) => b.boardId === 'SUB')!;
    expect(sub.vdPct.Y).toBeGreaterThan(sub.vdPct.R + 0.5);
    expect(sub.worstPhase).toBe('R');
  });

  it('final circuits are worked on the incomer phase, and a loop of boards ends', () => {
    expect(unbalancedFlow(p('Y', 'B')).circuits.find((c) => c.feeder.id === 'a')!.phase).toBe('Y');
    const loop = net([cable('DB', 'SUB', 2, 10, 10), cable('SUB', 'DB', 2, 10, 10), load('a', 'DB', 1, 1)], true);
    loop.boards[1].upstreamId = 'SUB';
    expect(supplyPhaseOf(loop, loop.feeders[0])).toBeUndefined();
  });
});
