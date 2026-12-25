import { describe, expect, it } from 'vitest';
import { newProject, type Feeder, type GridSource, type MvSource, type Project } from '../types';
import { primaryProject } from '../model/mvPrimary.fixture';
import { assignRmuLoop, loopSummaries, removeMvLoop, setLoopNormallyOpen, setRmuAlternate } from '../model/mvLoops';
import { rmuInitialDraft, saveRmu } from '../model/rmuEdit';
import { buildMvLoopSheet } from '../docs/mvLoopSheet';
import { buildMvRmuSheet } from '../docs/mvRmuSheet';
import { mvPlan } from '../diagram/mvArrangement';
import { faultWithUnits, impedanceToBoard, mainSourceImpedance, zMagnitude } from './electrical';
import { rmuBusFault, rmuChecks } from './mvChecks';
import { rmuRecord } from './hvSupply';
import { alternateOf, asNormallyFed, usableAlternate } from './mvAlternate';
import { faultPointResult } from './faultPoints';
import { minFaultAtBoardKa } from './minFault';
import { motorStartFigures } from './motorStarting';
import { puFaultAt } from './perUnit';
import { scArrangementNote, scBoardFault } from './scFromSld';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FaultPointsTable } from '../components/FaultPointsTable';

const rmu = (p: Project, name: string) => rmuRecord(p, name)!;
const checks = (p: Project, name: string) => rmuChecks(p).find((r) => r.rmu === name)!.checks;
const said = (p: Project, name: string) => checks(p, name).map((c) => `${c.status}: ${c.text}`);
const status = (p: Project, name: string) => {
  const s = buildMvRmuSheet(p);
  return s.data[s.rows.findIndex((r) => r.type === 'rmu' && r.rmu.name === name)][18];
};
/** Feeder B on a second, weaker or stronger, intake. */
function twoSupplies(patch: Partial<GridSource> = {}): Project {
  const p = primaryProject();
  p.gridSources = [p.gridSources![0], { id: 'G2', name: 'Intake 2', kv: 11, faultKa: 16, xr: 10, ...patch }];
  p.mvLoops![1].sourceId = 'G2';
  return p;
}
const loopPatch = (p: Project, id: string, patch: object): Project => ({ ...p, mvLoops: p.mvLoops!.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

describe('the alternate feeder, state by state', () => {
  it('says one feeder only for an RMU without one on a paired feeder', () => {
    expect(status(primaryProject(), 'RMU-05')).toBe('one feeder only');
    expect(status(primaryProject({ alternates: false }), 'RMU-05')).toBe('✓');
  });

  it('warns near the rating and names the case', () => {
    const p = loopPatch(primaryProject(), 'B', { sections: [{ from: '', to: 'RMU-04', lengthM: 1300, csaMm2: 150, metal: 'cu', ratedA: 300 }] });
    expect(loopSummaries(p)[1].checks).toContainEqual({ status: 'warn', code: 'section-load', text: 'section 1 near rating with Feeder A out' });
  });

  it('swaps when the alternate is chosen as the normal feeder', () => {
    const p = assignRmuLoop(primaryProject(), 'RMU-02', 'B');
    expect([rmu(p, 'RMU-02').loopId, rmu(p, 'RMU-02').altLoopId]).toEqual(['B', 'A']);
  });

  it('makes the alternate normal when the normal feeder is deleted, and clears a deleted alternate', () => {
    const p = removeMvLoop(primaryProject(), 'A');
    expect([rmu(p, 'RMU-02').loopId, rmu(p, 'RMU-02').altLoopId]).toEqual(['B', undefined]);
    expect([rmu(p, 'RMU-03').loopId, rmu(p, 'RMU-03').altLoopId]).toEqual(['B', undefined]);
  });

  it('ignores an alternate that is the same feeder', () => {
    const p = primaryProject();
    p.rmus![0].altLoopId = 'A';
    expect(said(p, 'RMU-01')).toContain('warn: alternate is the same feeder');
    expect(usableAlternate(p, 'RMU-01')).toBeUndefined();
  });

  it('keeps but does not count an alternate while either feeder is not radial', () => {
    const p = loopPatch(primaryProject(), 'B', { networkType: undefined });
    expect(said(p, 'RMU-01')).toContain('warn: Feeder B not radial: alternate not counted');
    expect(loopSummaries(p)[1].checks.map((c) => c.text)).toContain('Feeder B not radial: alternate not counted');
    expect(rmu(p, 'RMU-01').altLoopId).toBe('B');
  });

  it('does not count feeders at different kV or a supply that is off', () => {
    expect(said(twoSupplies({ kv: 6.6 }), 'RMU-01')).toContain('bad: feeders at different kV');
    const off = twoSupplies({ off: true });
    expect(said(off, 'RMU-01')).toContain('bad: alternate supply is off');
    expect(alternateOf(off, 'RMU-01')!.problem).toBe('supply-off');
  });

  it('warns of an alternate with no fault level', () => {
    expect(said(twoSupplies({ faultKa: undefined }), 'RMU-01')).toContain('warn: no fault level on the alternate');
  });

  it('checks the rating against the stronger supply', () => {
    expect(said(twoSupplies({ faultKa: 31.5 }), 'RMU-01').find((t) => t.includes('against'))).toMatch(/^bad: .*31\.5 kA from Intake 2$/);
    expect(said(twoSupplies(), 'RMU-01').find((t) => t.includes('against'))).toMatch(/^ok: .*20 kA from Primary substation$/);
  });

  it('clears the alternate when the RMU becomes RT', () => {
    const p = primaryProject();
    const r = saveRmu(p, 'RMU-02', { ...rmuInitialDraft(p, 'RMU-02'), config: 'RT' });
    expect(rmu(r.project, 'RMU-02').altLoopId).toBeUndefined();
  });

  it('keeps no normally open switch beside an alternate', () => {
    const p = primaryProject({ alternates: false });
    p.rmus![0].normallyOpen = 'R2';
    const set = setRmuAlternate(p, 'RMU-01', 'B').project;
    expect([rmu(set, 'RMU-01').altLoopId, rmu(set, 'RMU-01').normallyOpen]).toEqual(['B', undefined]);
    expect(setLoopNormallyOpen(set, 'A', 'RMU-01', 'R2')).toBe(set);
  });

  it('stops the feeder at an open switch, including for the RMUs that would change over to it', () => {
    const p = primaryProject({ reverse: false });
    p.rmus![4].config = 'RRT';
    p.rmus![4].normallyOpen = 'R1';
    const q = loopPatch(p, 'A', { reverse: true });
    expect(loopSummaries(q)[0].checks.find((c) => c.code === 'radial-cut')?.text).toContain('cuts');
  });

  it('reads an alternate as absent when the project is studied as normally fed', () => {
    const p = primaryProject();
    expect(asNormallyFed(p).rmus!.every((r) => !r.altLoopId)).toBe(true);
    const plain = primaryProject({ alternates: false });
    expect(asNormallyFed(plain)).toBe(plain);
  });
});

describe('LV faults with two supplies', () => {
  const z = (p: Project, i: number, mode: 'max' | 'min') => zMagnitude(mainSourceImpedance(p, p.boards[i], undefined, mode));
  const only = (p: Project, id: string): Project => ({ ...p, rmus: p.rmus!.map((r) => ({ ...r, loopId: id, altLoopId: undefined, sourceId: id === 'A' ? 'G1' : 'G2' })) });

  it('takes the maximum from the stronger supply and the minimum from the weaker, whichever is normal', () => {
    const p = twoSupplies();
    for (const i of [0, 2]) {
      expect(z(p, i, 'max')).toBe(z(only(p, 'A'), i, 'max'));
      expect(z(p, i, 'min')).toBe(z(only(p, 'B'), i, 'min'));
    }
  });

  it('is bit-identical with one supply', () => {
    for (const mode of ['max', 'min'] as const) {
      for (let i = 0; i < 5; i++) expect(z(primaryProject(), i, mode)).toBe(z(primaryProject({ alternates: false }), i, mode));
    }
  });
});

describe('RMUs on MV bus section B', () => {
  const grid = (couplerOpen: boolean): GridSource => ({ id: 'G1', name: 'Primary substation', kv: 11, faultKa: 20, xr: 10, couplerOpen });
  const gen: MvSource = { id: 'DG', name: 'Genset', kind: 'generator', kva: 4000, section: 'B', xdPct: 15 };

  const gridA: MvSource = { id: 'GA', name: 'Gen A', kind: 'generator', kva: 20000, section: 'A', xdPct: 15 };
  const at = (couplerOpen: boolean, mvSources: MvSource[]): Project => ({ ...primaryProject(), gridSources: [grid(couplerOpen)], mvSources });
  const level = (p: Project, section: 'A' | 'B' = 'A') => rmuBusFault(p, p.gridSources![0], section)!;

  it('with the coupler open takes the level with it closed: the grid and both sections, not only section B', () => {
    const open = at(true, [gridA, { ...gen, name: 'Gen B', kva: 5000 }]), closed = at(false, open.mvSources!);
    expect(level(closed).ka).toBeCloseTo(29.5, 1);
    expect(level(open, 'B')).toEqual(level(closed));
    expect(level(open).ka).toBeCloseTo(27.6, 1); // section A keeps the level with the coupler open
  });

  it('never drops below the grid level on section B', () => {
    const none: Project = at(true, []);
    expect(level(none, 'B')).toEqual({ ka: 20, from: 'Primary substation' });
    expect(level(at(true, [gen]), 'B').ka).toBeGreaterThanOrEqual(level(at(true, [gen])).ka);
  });
});

/** Two intakes, Feeder B on the second. */
const intakes = (a: Partial<GridSource>, b: Partial<GridSource>, mvSources?: MvSource[]): Project => {
  const p = twoSupplies(b);
  p.gridSources![0] = { ...p.gridSources![0], name: 'Intake 1', ...a };
  return { ...p, ...(mvSources ? { mvSources } : {}), boards: p.boards.map((x, i) => (i ? x : { ...x, sourceKva: 2000 })) };
};
const gens = (gridSourceId: string): MvSource => ({ id: 'GEN', name: 'Genset', kind: 'generator', kva: 20000, xdPct: 15, gridSourceId });

describe('one choice between the two supplies', () => {
  const solver = (p: Project) => scBoardFault(p, 'MDB-01')!.ikMaxKa!;
  const study = (p: Project) => puFaultAt(p, p.boards[0]).ikKa!;
  const at = (p: Project, point: object) => faultPointResult(p, { id: 'F1', ...point }).ikKa!;

  it('keeps the MV sources of the stronger supply on a changeover bus', () => {
    for (const [a, b] of [[5, 6], [20, 8]]) {
      const p = intakes({ faultKa: a }, { faultKa: b }, [gens('G1')]);
      expect(solver(p)).toBeCloseTo(study(p), 2);
      expect(solver(p)).toBeCloseTo(a === 5 ? 43.86 : 47.24, 1);
    }
  });

  it('picks on the whole MV network at the RMU and the transformer as at the board', () => {
    const p = intakes({ faultKa: 5 }, { faultKa: 6 }, [gens('G1')]);
    const rating = rmuChecks(p).find((r) => r.rmu === 'RMU-01')!.faultKa!;
    expect(rating).toBeCloseTo(12.63, 2);
    expect(at(p, { rmuName: 'RMU-01' })).toBeCloseTo(rating, 2);
    expect(at(p, { txBoardId: 'MDB-01' })).toBeCloseTo(rating, 2);
  });

  it('counts the generators of a supply that only an alternate feeder uses', () => {
    const p = intakes({ faultKa: 8 }, { faultKa: 20 }, [gens('G2')]);
    p.rmus = p.rmus!.map((r) => ({ ...r, loopId: 'A', altLoopId: r.config === 'RT' ? undefined : 'B' }));
    expect(said(p, 'RMU-01').find((t) => t.includes('against'))).toBe('bad: 25 kA 1 s against 27.6 kA from Intake 2 and Genset');
  });

  it('runs on the alternate with the normal supply off', () => {
    const p = intakes({ off: true }, { faultKa: 20 });
    expect(solver(p)).toBeCloseTo(study(p), 2);
    expect(solver(p)).toBeCloseTo(46.1, 1);
    expect(at(p, { rmuName: 'RMU-01' })).toBeCloseTo(20, 6);
    expect(at(p, { txBoardId: 'MDB-01' })).toBeCloseTo(20, 6);
  });

  it('gives the solver the weaker supply’s own minimum where no minimum is entered', () => {
    const p = intakes({ faultKa: 20 }, { faultKa: 8 });
    expect(scBoardFault(p, 'MDB-01')!.ikMinKa!).toBeCloseTo(minFaultAtBoardKa(p, 'MDB-01')!, 2);
    expect(minFaultAtBoardKa(p, 'MDB-01')).toBeCloseTo(36.87, 1);
  });

  it('starts a motor from the weaker supply', () => {
    const p = intakes({ faultKa: 20 }, { faultKa: 5 });
    p.boards = p.boards.map((b, i) => (i ? b : { ...b, sourceKva: 1000 }));
    p.feeders = [{ id: 'M-1', name: 'Pump', boardId: 'MDB-01', kind: 'motor', loadKw: 250, loadKva: 290, connectedKw: 250, powerFactor: 0.86, demandFactor: 1, cableCsaMm2: 240, lengthM: 40, breakerA: 630, phases: 3, starter: 'DOL' } as unknown as Feeder];
    const dip = (q: Project) => motorStartFigures(q).rows[0];
    const onB: Project = { ...p, rmus: p.rmus!.map((r) => ({ ...r, loopId: 'B', altLoopId: undefined, sourceId: 'G2' })) };
    expect(dip(p)).toEqual(dip(onB));
  });

  it('is never below the highest or above the lowest with more alike transformers than were tried one by one', () => {
    const at9 = (n: number, mode: 'max' | 'min') => {
      const p = intakes({ faultKa: 25 }, { faultKa: 8 });
      p.boards = Array.from({ length: n }, (_, i) => ({ ...p.boards[0], id: `M${i}`, name: `M${i}`, rmu: `R${i}`, sourceKva: 2000 }));
      p.rmus = p.boards.map((_, i) => ({ name: `R${i}`, config: 'RRT', loopId: 'A', altLoopId: 'B', ratedKv: 12, ikKa: 25 }));
      p.ties = p.boards.slice(1).map((b, i) => ({ id: `BC${i}`, a: `M${i}`, b: b.id, normallyOpen: false, closed: true, ratingA: 4000 }));
      return zMagnitude(mainSourceImpedance(p, p.boards[0], undefined, mode));
    };
    expect(at9(9, 'max')).toBeLessThanOrEqual(at9(8, 'max'));
    expect(at9(9, 'min')).toBeLessThanOrEqual(at9(8, 'min'));
  });

  it('keeps to the safe side with too many different transformers to try', () => {
    const n = 13; // 8,192 arrangements
    const p = intakes({ faultKa: 25 }, { faultKa: 8 });
    p.boards = Array.from({ length: n }, (_, i) => ({ ...p.boards[0], id: `M${i}`, name: `M${i}`, rmu: `R${i}`, sourceKva: 1000 + 50 * i }));
    p.rmus = p.boards.map((_, i) => ({ name: `R${i}`, config: 'RRT', loopId: 'A', altLoopId: 'B', ratedKv: 12, ikKa: 25 }));
    p.ties = p.boards.slice(1).map((b, i) => ({ id: `BC${i}`, a: `M${i}`, b: b.id, normallyOpen: false, closed: true, ratingA: 4000 }));
    const z = (q: Project, mode: 'max' | 'min') => zMagnitude(mainSourceImpedance(q, q.boards[0], undefined, mode));
    const max = z(p, 'max'), min = z(p, 'min');
    for (let mask = 0; mask < 2 ** n; mask += 127) {
      const q: Project = { ...p, rmus: p.rmus!.map((r, i) => ({ ...r, altLoopId: undefined, loopId: mask & (1 << i) ? 'B' : 'A', sourceId: mask & (1 << i) ? 'G2' : 'G1' })) };
      expect(max).toBeLessThanOrEqual(z(q, 'max') * 1.000001);
      expect(min).toBeGreaterThanOrEqual(z(q, 'min') * 0.999999);
    }
  });
});

/** Feeder A from G1 and Feeder B from G2; each main board: its transformer (kVA), its feeder and alternate. */
function pair(ka: [number, number], rows: [number, 'A' | 'B', ('A' | 'B')?][], opts: { mv?: MvSource[]; off?: boolean; coupled?: boolean } = {}): Project {
  return {
    ...newProject('PS'), voltageV: 400,
    gridSources: (['G1', 'G2'] as const).map((id, i) => ({ id, name: id, kv: 11, xr: 10, faultKa: ka[i], ...(opts.off && !i ? { off: true } : {}) })),
    mvSources: opts.mv ?? [],
    mvLoops: (['A', 'B'] as const).map((id, i) => ({ id, name: `Feeder ${id}`, networkType: 'radial' as const, sourceId: `G${i + 1}`, cable: '3C × 240 mm² Cu', ratedA: 200 })),
    boards: rows.map(([kva], i) => ({ id: `M${i}`, name: `M${i}`, kind: 'MDB' as const, rmu: `R${i}`, sourceKva: kva, sourceImpedancePct: 6 })),
    rmus: rows.map(([, loopId, altLoopId], i) => ({ name: `R${i}`, config: 'RRT', loopId, sourceId: loopId === 'A' ? 'G1' : 'G2', ratedKv: 12, ikKa: 20, ...(altLoopId ? { altLoopId } : {}) })),
    ties: opts.coupled ? rows.slice(1).map((_, i) => ({ id: `T${i}`, a: `M${i}`, b: `M${i + 1}`, ratingA: 1600, closed: true })) : []
  };
}
const unit = (kind: MvSource['kind'], kva: number, gridSourceId: string): MvSource => ({ id: 'S', name: 'S', kind, kva, gridSourceId, xdPct: 15 });
/** The fault at M0: the board's own figure and the solver's, maximum and minimum (kA). */
function atM0(p: Project) {
  const solver = scBoardFault(p, 'M0')!;
  return { board: faultWithUnits(p, 'M0', impedanceToBoard(p, 'M0')).ikKa, min: minFaultAtBoardKa(p, 'M0')!, solver: solver.ikMaxKa, solverMin: solver.ikMinKa };
}
const both = (p: Project, board: number, min: number) => {
  const r = atM0(p);
  expect(r.board).toBeCloseTo(board, 1);
  expect(r.solver).toBeCloseTo(board, 1);
  expect(r.min).toBeCloseTo(min, 1);
  expect(r.solverMin).toBeCloseTo(min, 1);
};
const rmuPoint = (p: Project) => faultPointResult(p, { id: 'x', rmuName: 'R0' }).ikKa;

describe('coupled transformers that change over', () => {
  it('takes one arrangement for the board and the solver, for the highest fault', () => {
    both(pair([8, 8], [[2000, 'A', 'B'], [2000, 'A', 'B']], { coupled: true }), 81.5, 61.8);
  });

  it('and for the lowest', () => {
    both(pair([8, 5], [[2000, 'A', 'B'], [2000, 'B']], { coupled: true }), 77.3, 51.7);
    both(pair([5, 20], [[2000, 'A', 'B'], [2000, 'A']], { coupled: true }), 82.6, 51.7);
  });

  it('agrees with the solver over random coupled groups', () => {
    let state = 7;
    const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
    for (let n = 0; n < 80; n++) {
      const rows = Array.from({ length: pick([2, 2, 3, 4]) }, (): [number, 'A' | 'B', ('A' | 'B')?] => {
        const own = pick(['A', 'B'] as const);
        return [pick([1000, 1600, 2000]), own, rnd() < 0.7 ? (own === 'A' ? 'B' : 'A') : undefined];
      });
      const mv = rnd() < 0.5 ? [unit(pick(['generator', 'pv', 'battery'] as const), pick([5000, 10000]), pick(['G1', 'G2']))] : [];
      const p = pair([pick([3, 8, 20]), pick([3, 8, 20])], rows, { coupled: true, mv });
      p.gridSources![0].xr = pick([3, 10, 20]);
      const r = atM0(p);
      expect(Math.abs(r.solver / r.board - 1), `max ${n}`).toBeLessThan(0.005);
      expect(Math.abs(r.solverMin / r.min - 1), `min ${n}`).toBeLessThan(0.005);
    }
  });
});

describe('too many arrangements to try them all', () => {
  const nine = (n: number) => {
    const p = pair([8, 8], Array.from({ length: n }, (_, i): [number, 'A', 'B'] => [500 + 150 * i, 'A', 'B']), { coupled: true });
    return { ...p, purpose: 'shortCircuit' as const, faultPoints: [{ id: 'F1', boardId: 'M0' }] };
  };
  const table = (p: Project) => renderToStaticMarkup(createElement(FaultPointsTable, { project: p, selectedId: null, onSelect: () => {} }));

  it('searches close to the true highest and lowest fault', () => {
    const p = nine(9);
    let max = 0, min = Infinity;
    for (let mask = 0; mask < 512; mask++) {
      const q: Project = { ...p, rmus: p.rmus!.map((r, i) => ({ ...r, altLoopId: undefined, loopId: mask & (1 << i) ? 'B' : 'A', sourceId: mask & (1 << i) ? 'G2' : 'G1' })) };
      max = Math.max(max, faultWithUnits(q, 'M0', impedanceToBoard(q, 'M0')).ikKa);
      min = Math.min(min, minFaultAtBoardKa(q, 'M0')!);
    }
    const solver = scBoardFault(p, 'M0')!;
    expect(solver.ikMaxKa / max).toBeGreaterThan(0.995);
    expect(solver.ikMaxKa / max).toBeLessThan(1.005);
    expect(solver.ikMinKa / min).toBeCloseTo(1, 2);
  });

  it('says so under the fault table where the solver gives the figures, and not otherwise', () => {
    const over = { ...nine(9), mvSources: [unit('pv', 1000, 'G1')] };
    expect(scArrangementNote(over)).toBe('Too many supply arrangements: maximum may be low');
    expect(table(over)).toContain('Too many supply arrangements: maximum may be low');
    expect(scArrangementNote({ ...nine(8), mvSources: over.mvSources })).toBeUndefined();
    expect(scArrangementNote(nine(9))).toBeUndefined(); // no solver: the boards take the bound, which is not low
  });
});

describe('a supply that is off but held by its own generators', () => {
  const island = (kva: number, altKa: number) => pair([20, altKa], [[2000, 'A', 'B'], [2500, 'A', 'B'], [2500, 'A']], { off: true, mv: [unit('generator', kva, 'G1')] });

  it('counts as live for the highest fault and the fault points', () => {
    const p = island(40000, 3);
    both(p, 44.9, 27.9);
    expect(rmuPoint(p)).toBeCloseTo(15.3, 1);
  });

  it('and for the lowest fault', () => {
    both(island(5000, 20), 46.1, 17.2);
  });

  it('loads both feeders, and says so', () => {
    const [a, b] = loopSummaries(island(5000, 20));
    expect(a.feederCurrentA).toBeCloseTo(367.4, 1);
    expect(b.feederCurrentA).toBeCloseTo(236.2, 1);
    expect(b.checks.map((c) => c.text)).toContain('R0, R1 counted on this feeder too: the normal supply is on generators');
    expect(a.checks.filter((c) => c.code === 'changed-over')).toEqual([]);
  });

  it('is usable as an alternate supply too', () => {
    const p = primaryProject();
    p.gridSources!.push({ id: 'G2', name: 'Intake 2', kv: 11, off: true });
    p.mvLoops![1].sourceId = 'G2';
    expect(alternateOf(p, 'RMU-01')!.problem).toBe('supply-off');
    p.mvSources = [unit('generator', 5000, 'G2')];
    expect(alternateOf(p, 'RMU-01')!.problem).toBeUndefined();
  });

  it('dips a motor on the weaker of the two', () => {
    const p = twoSupplies({ faultKa: 20 });
    p.gridSources![0].off = true;
    p.mvSources = [unit('generator', 3000, 'G1')];
    p.feeders = [{ id: 'F1', name: 'm', boardId: 'MDB-01', loadType: 'motor', loadKw: 160, powerFactor: 0.85, demandFactor: 1, cableCsaMm2: 240, cableRuns: 2, lengthM: 20, breakerA: 400, phases: 3, starter: 'DOL' } as unknown as Feeder];
    const [row] = motorStartFigures(p).rows;
    expect([row.busbarDipPct.toFixed(1), row.terminalDipPct.toFixed(1)]).toEqual(['10.8', '12.0']);
  });
});

describe('inverters in the choice between the supplies', () => {
  it.each<[string, MvSource['kind'], number, number]>([['PV', 'pv', 43.8, 8.6], ['battery', 'battery', 45.0, 8.8]])('takes the supply with the %s for the maximum', (_, kind, board, point) => {
    const p = pair([8, 8], [[2000, 'A', 'B']], { mv: [unit(kind, 10000, 'G2')] });
    both(p, board, 36.9);
    expect(rmuPoint(p)).toBeCloseTo(point, 1);
    expect(rmuChecks(p)[0].faultKa).toBeCloseTo(point, 1);
  });
});

describe('the status of an RMU that runs on its alternate', () => {
  const moved = () => {
    const p = primaryProject({ reverse: false });
    delete p.rmus![0].altLoopId;
    p.rmus![0].normallyOpen = 'R2';
    return p;
  };

  it('is said on that RMU, and its feeder names it', () => {
    const p = moved();
    expect(status(p, 'RMU-02')).toBe('on alternate all the time');
    expect(status(p, 'RMU-04')).toBe('✓');
    const sheet = buildMvLoopSheet(p);
    expect(sheet.data.find((r) => r[0] === 'Feeder B')).toContain('RMU-02 runs on Feeder B');
  });

  it('names two, then how many more', () => {
    const p = primaryProject();
    p.gridSources!.push({ id: 'G2', name: 'Intake 2', kv: 11, faultKa: 20 });
    p.mvLoops![1].sourceId = 'G2';
    p.gridSources![0].off = true;
    p.rmus![4].altLoopId = 'B';
    p.rmus![4].config = 'RRT';
    const sheet = buildMvLoopSheet(p);
    expect(sheet.data.find((r) => r[0] === 'Feeder A')!.join(' | ')).toContain('RMU-01, RMU-02 + 1 run on Feeder B');
  });
});

describe('the drawing', () => {
  it('draws paired feeders as one row in substation order, and nothing changes without an alternate', () => {
    expect(mvPlan(primaryProject()).groups).toEqual([[0, 1]]);
    expect(mvPlan(primaryProject()).order).toEqual(['MDB-01', 'MDB-02', 'MDB-03', 'MDB-04', 'MDB-05']);
    const plain = mvPlan(primaryProject({ alternates: false }));
    expect(plain.groups).toBeUndefined();
    expect(plain.order).toEqual(['MDB-01', 'MDB-02', 'MDB-05', 'MDB-03', 'MDB-04']);
  });
});
