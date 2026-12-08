import { describe, expect, it } from 'vitest';
import { cableImpedance, faultCurrentKA, generatorMinZ, impedanceToBoard, inverterContribution, localSources } from './electrical';
import { faultPointResult } from './faultPoints';
import { minFaultAtBoardKa } from './minFault';
import { autoCases, faultByCase, projectForCase, runningSources } from './runningCases';
import { scFaultPointResult } from './scFromSld';
import { boardSummary } from './summary';
import { puFaultAt, ohmFaultKa } from './perUnit';
import { evaluateFeeder } from './electrical';
import { buildAnnotations } from '../diagram/annotations';
import type { Board, Feeder, Project } from '../types';

// A 400 V board on a 1000 kVA, 5 % transformer with a 100 kVA PV inverter (k 1.2) on a 30 m, 70 mm² circuit.
// Hand figures: Ir = 100 000 ÷ (√3 · 400) = 144.3 A, k · Ir = 173.2 A = 0.17 kA.
const V = 400;
const IR_A = 100000 / (Math.sqrt(3) * V);
const pv = (over: Partial<Feeder> = {}): Feeder => ({ id: 'PV1', boardId: 'MDB', name: 'PV', loadType: 'pv', generation: true, loadKw: 100, demandFactor: 1, powerFactor: 1, lengthM: 30, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const load = (): Feeder => ({ id: 'L1', boardId: 'MDB', name: 'Load', loadKw: 50, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 36 });
const board = (over: Partial<Board> = {}): Board => ({ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, ...over });
const project = (feeders: Feeder[], over: Partial<Project> = {}): Project =>
  ({ name: 'T', voltageV: V, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', purpose: 'shortCircuit', boards: [board()], feeders, faultPoints: [{ id: 'F1', boardId: 'MDB' }], ...over });
const FP = { id: 'F1', boardId: 'MDB' };
const only = (p: Project, keys: string[]): Project => projectForCase(p, { id: 'c', name: 'c', sources: keys });

describe('the contribution of one inverter circuit', () => {
  it('is k · I_rated: 144.3 A × 1.2 = 0.17 kA', () => {
    const c = inverterContribution(project([pv()]), pv())!;
    expect(c).toMatchObject({ kind: 'pv', kva: 100, k: 1.2, machine: false });
    expect(c.ka).toBeCloseTo((1.2 * IR_A) / 1000, 6);
    expect(c.ka).toBeCloseTo(0.17, 2);
  });
  it('takes the rating from the kW and PF when none is typed, and the typed kVA and k when they are', () => {
    expect(inverterContribution(project([]), pv({ loadKw: 90, powerFactor: 0.9 }))!.kva).toBe(100);
    const c = inverterContribution(project([]), pv({ inverterKva: 200, faultMultiple: 1.5 }))!;
    expect([c.kva, c.k]).toEqual([200, 1.5]);
  });
  it('is nothing for a circuit that is not generation, or has no rating', () => {
    expect(inverterContribution(project([]), pv({ generation: undefined }))).toBeUndefined();
    expect(inverterContribution(project([]), pv({ loadKw: 0 }))).toBeUndefined();
  });
  it('a battery in an island that forms the grid gives its surge multiple: 2 × I_rated', () => {
    const f = pv({ genKind: 'battery', gridForming: true, surgeMultiple: 2, surgeS: 3 });
    expect(inverterContribution(project([]), f, false)!.k).toBe(1.2);
    const c = inverterContribution(project([]), f, true)!;
    expect(c.k).toBe(2);
    expect(c.ka).toBeCloseTo((2 * IR_A) / 1000, 6);
    expect(inverterContribution(project([]), { ...f, gridForming: false }, true)!.k).toBe(1.2); // not grid-forming: no surge
  });
  it('a wind turbine with X″d typed is a machine on that X″d, behind its cable', () => {
    const f = pv({ genKind: 'wind', xdPct: 20 }), p = project([f]);
    const c = inverterContribution(p, f)!;
    const zm = generatorMinZ(100, V, 10, 20), cab = cableImpedance(70, 30, 1);
    expect(c.machine).toBe(true);
    expect(c.z.r).toBeCloseTo(zm.r + cab.r, 9);
    expect(c.z.x).toBeCloseTo(zm.x + cab.x, 9);
    expect(c.ka).toBeCloseTo(faultCurrentKA(zm, V), 9);
    expect(inverterContribution(p, pv({ genKind: 'wind' }))!.machine).toBe(false); // blank X″d: a full converter, a current source
  });
});

describe('Ik″ max: converter units are current sources added by superposition', () => {
  const p = project([pv(), load()]), without = project([load()]);
  const K = (1.2 * IR_A) / 1000; // 0.17 kA
  const at = (q: Project, boardId = 'MDB') => faultPointResult(q, { id: 'F1', boardId });
  it('at its own board the full 0.17 kA is added (within 0.005 kA), and the voltage-source figures are untouched', () => {
    const a = at(p), b = at(without);
    expect(a.ikKa - b.ikKa).toBeCloseTo(K, 2);
    expect(Math.abs(a.ikKa - b.ikKa - K)).toBeLessThan(0.005);
    expect(a.pu).toEqual(b.pu);
    expect(a.kappa).toBe(b.kappa);
    expect(a.xr).toBe(b.xr);
    expect(a.ikMinKa).toBe(b.ikMinKa);
    expect(faultCurrentKA(impedanceToBoard(p, 'MDB'), V)).toBe(faultCurrentKA(impedanceToBoard(without, 'MDB'), V));
  });
  it('ip adds √2 × the current, with no peak factor on it', () => {
    const a = at(p), b = at(without);
    expect(a.ipKa - b.ipKa).toBeCloseTo(Math.SQRT2 * K, 2);
  });
  it('with the inverters off every figure is exactly as without them', () => {
    const off = { ...p, invertersOff: ['MDB'] };
    expect(at(off)).toEqual({ ...at(without), fedBy: at(without).fedBy });
  });
  // MDB feeds SUB over a 40 m cable; SUB feeds nothing else.
  const two = (feeders: Feeder[]): Project => project(feeders, { boards: [board(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }] });
  const toSub: Feeder = { id: 'W1', boardId: 'MDB', name: 'W1', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 40, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36 };
  it('downstream of the inverter board it adds less, never subtracts', () => {
    const a = at(two([pv(), toSub]), 'SUB'), b = at(two([toSub]), 'SUB');
    const rise = a.ikKa - b.ikKa;
    expect(rise).toBeGreaterThan(0);
    expect(rise).toBeLessThan(K);
    // the factor is |Z at MDB| ÷ |Z at SUB|
    const zm = impedanceToBoard(two([toSub]), 'MDB'), zs = impedanceToBoard(two([toSub]), 'SUB');
    expect(rise).toBeCloseTo(K * Math.hypot(zm.r, zm.x) / Math.hypot(zs.r, zs.x), 3);
  });
  it('upstream of an inverter on a sub-board it adds the full current', () => {
    const subPv = pv({ boardId: 'SUB' });
    const a = at(two([subPv, toSub]), 'MDB'), b = at(two([toSub]), 'MDB');
    expect(a.ikKa - b.ikKa).toBeCloseTo(K, 2);
    expect(at(two([subPv, toSub]), 'SUB').ikKa - at(two([toSub]), 'SUB').ikKa).toBeCloseTo(K, 2); // and at its own board
  });
  it('on a point of a circuit it adds with the factor of that point', () => {
    const f = (q: Project) => faultPointResult(q, { id: 'F1', feederId: 'L1' });
    const rise = f(p).ikKa - f(without).ikKa;
    expect(rise).toBeGreaterThan(0);
    expect(rise).toBeLessThan(K);
  });
  it('Fed by lists each inverter with its share, and the entries sum to Ik″ within 0.02 kA', () => {
    for (const [q, id] of [[p, 'MDB'], [two([pv(), toSub]), 'SUB'], [two([pv({ boardId: 'SUB' }), toSub]), 'MDB']] as const) {
      const r = at(q, id);
      expect(r.fedBy!.some((b) => b.label === 'PV PV1')).toBe(true);
      expect(Math.abs(r.fedBy!.reduce((s, b) => s + b.ka, 0) - r.ikKa)).toBeLessThan(0.02);
    }
    expect(at(p).fedBy!.find((b) => b.label === 'PV PV1')!.ka).toBeCloseTo(K, 2);
    expect(at(p).inverterOnly).toBeUndefined();
  });
  it('the circuit is not a voltage source: localSources has none for it, a wind turbine on X″d does', () => {
    expect(localSources(p, p.boards[0])).toEqual([]);
    expect(localSources(project([pv({ genKind: 'wind', xdPct: 20 })]), board()).map((s) => [s.kind, s.label])).toEqual([['wind', 'Wind PV1']]);
  });
  it('counts in a project that is not a short circuit study too', () => {
    const full = { ...p, purpose: undefined };
    expect(at(full).ikKa).toBeCloseTo(at(p).ikKa, 9);
    expect(at(full).ikKa).toBeGreaterThan(at(without).ikKa);
  });
  it('a wind turbine on X″d is a machine: a voltage source in parallel, with its KG-free X″d', () => {
    const w = project([pv({ genKind: 'wind', xdPct: 20 })]);
    expect(at(w).ikKa).toBeGreaterThan(at(without).ikKa);
    expect(at(w).fedBy!.some((b) => b.label === 'Wind PV1')).toBe(true);
  });
});

describe('Ik min', () => {
  it('is unchanged while the grid runs: inverters are off', () => {
    const p = project([pv(), load()]), without = project([load()]);
    expect(minFaultAtBoardKa(p, 'MDB')).toBeCloseTo(minFaultAtBoardKa(without, 'MDB')!, 9);
    expect(faultPointResult(p, FP).ikMinKa).toBeCloseTo(faultPointResult(without, FP).ikMinKa!, 9);
  });
});

describe('an island fed by inverters alone', () => {
  const p = project([pv(), load()]);
  const island = only(p, ['MDB:inv']);
  it('is a first board with its supply off, and the result says so', () => {
    expect(island.boards[0].supplyOff).toBe(true);
    expect(faultPointResult(island, FP).inverterOnly).toBe(true);
    expect(faultPointResult(p, FP).inverterOnly).toBeUndefined();
  });
  it('gives about 1.2 × I_rated (0.17 kA) for Ik″ and for Ik min, with no supply branch', () => {
    const r = faultPointResult(island, FP);
    expect(r.ikKa).toBeCloseTo((1.2 * IR_A) / 1000, 2);
    expect(r.ikKa).toBeLessThanOrEqual((1.2 * IR_A) / 1000 * 1.001);
    expect(r.ikMinKa).toBeCloseTo((1.2 * IR_A) / 1000, 2);
    expect(r.fedBy!.map((b) => b.label)).toEqual(['PV PV1']);
  });
  it('a grid-forming battery gives its surge: 2 × I_rated', () => {
    const q = only(project([pv({ genKind: 'battery', gridForming: true, surgeMultiple: 2, surgeS: 3 })]), ['MDB:inv']);
    expect(faultPointResult(q, FP).ikKa).toBeCloseTo((2 * IR_A) / 1000, 2);
    const plain = only(project([pv({ genKind: 'battery' })]), ['MDB:inv']);
    expect(faultPointResult(plain, FP).ikKa).toBeCloseTo((1.2 * IR_A) / 1000, 2);
  });
  it('a wind turbine on X″d is a machine: not an inverter-only island', () => {
    const q = only(project([pv({ genKind: 'wind', xdPct: 20 })]), ['MDB:inv']);
    expect(faultPointResult(q, FP).inverterOnly).toBeUndefined();
    expect(faultPointResult(q, FP).ikKa).toBeGreaterThan(0.2);
  });
  it('the fault table figures of the point carry the island case', () => {
    const own = project([pv(), load()], { runningCases: [{ id: 'a', name: 'All', sources: ['MDB:supply', 'MDB:inv'] }, { id: 'i', name: 'Island', sources: ['MDB:inv'] }] });
    const fig = faultByCase(own).F1;
    expect(fig.inverterOnlyCase).toBe('Island');
    expect(fig.maxCase).toBe('All');
    expect(fig.minCase).toBe('Island');
    expect(fig.ikMinKa).toBeCloseTo((1.2 * IR_A) / 1000, 2);
  });
  it('a case with neither a supply nor inverters ticked leaves the board off, as before', () => {
    expect(only(p, []).boards).toEqual([]);
  });
  it('a bus coupler to another transformer keeps the grid feeding: no island', () => {
    const two = project([pv(), load()], { boards: [board(), { id: 'MDB2', name: 'M2', sourceKva: 1000, sourceImpedancePct: 5 }], ties: [{ id: 'T1', a: 'MDB', b: 'MDB2', ratingA: 1600 }] });
    expect(only(two, ['MDB:inv', 'MDB2:supply']).boards.find((b) => b.id === 'MDB')?.supplyOff).toBeUndefined();
  });
});

describe('running cases', () => {
  const p = project([pv(), load()]);
  it('lists a key for each board with generation circuits; all sources ticks it, the weakest supply alone leaves it off', () => {
    expect(runningSources(p).map((s) => s.key)).toEqual(['MDB:supply', 'MDB:inv']);
    expect(runningSources(p)[1].label).toBe('PV / battery on MDB');
    const [all, weakest] = autoCases(project([pv(), load()], { boards: [board(), { id: 'MDB2', name: 'M2', sourceKva: 400, sourceImpedancePct: 5 }] }));
    expect(all.sources).toContain('MDB:inv');
    expect(weakest.sources).toEqual(['MDB2:supply']);
  });
  it('a case without the key drops the inverters (a copy: the project is not changed)', () => {
    const q = only(p, ['MDB:supply']);
    expect(q.invertersOff).toEqual(['MDB']);
    expect(p.invertersOff).toBeUndefined();
    expect(faultPointResult(q, FP).ikKa).toBeCloseTo(faultPointResult(project([load()]), FP).ikKa, 9);
    expect(faultPointResult(q, FP).fedBy!.map((b) => b.label)).not.toContain('PV PV1');
    expect(faultPointResult(only(p, ['MDB:supply', 'MDB:inv']), FP).ikKa).toBeGreaterThan(faultPointResult(q, FP).ikKa);
  });
  it('a board with no generation circuits has no key', () => {
    expect(runningSources(project([load()])).map((s) => s.key)).toEqual(['MDB:supply']);
  });
});

describe('the sketch solver agrees with the board-by-board study on one voltage', () => {
  const sub: Feeder = { id: 'W1', boardId: 'MDB', name: 'W1', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 40, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36 };
  const two = (feeders: Feeder[]): Project => project(feeders, { boards: [board(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }] });
  it('Ik″ max and ip at the inverter board, below it and above it, within 0.02 kA', () => {
    for (const [q, id] of [[project([pv(), load()]), 'MDB'], [two([pv(), sub, load()]), 'SUB'], [two([pv({ boardId: 'SUB' }), sub, load()]), 'MDB'], [two([pv({ boardId: 'SUB' }), sub, load()]), 'SUB']] as const) {
      const pt = { id: 'F1', boardId: id }, w = { ...q, faultPoints: [pt] };
      const a = scFaultPointResult(w, pt), b = faultPointResult(w, pt);
      expect(Math.abs(a.ikKa - b.ikKa)).toBeLessThan(0.02);
      expect(Math.abs(a.ipKa - b.ipKa)).toBeLessThan(0.03);
    }
  });
  it('adds the full current at its own board and less below it, never subtracting', () => {
    const own = scFaultPointResult(project([pv(), load()]), FP).ikKa - scFaultPointResult(project([load()]), FP).ikKa;
    expect(own).toBeCloseTo((1.2 * IR_A) / 1000, 2);
    const pt = { id: 'F1', boardId: 'SUB' };
    const at = (q: Project) => scFaultPointResult({ ...q, faultPoints: [pt] }, pt).ikKa;
    const below = at(two([pv(), sub])) - at(two([sub]));
    expect(below).toBeGreaterThan(0);
    expect(below).toBeLessThan(own);
  });
  it('Ik min is unchanged by the inverter while the grid runs; the island gives k · I_rated and says inverter-only', () => {
    const p = project([pv(), load()]), without = project([load()]);
    expect(scFaultPointResult(p, FP).ikMinKa).toBeCloseTo(scFaultPointResult(without, FP).ikMinKa!, 9);
    const q = only(p, ['MDB:inv']), r = scFaultPointResult(q, FP);
    expect(r.inverterOnly).toBe(true);
    expect(Math.abs(r.ikKa - faultPointResult(q, FP).ikKa)).toBeLessThan(0.005);
    expect(r.ikMinKa).toBeCloseTo((1.2 * IR_A) / 1000, 2);
  });
  it('a fault point on the inverter circuit cable is read too', () => {
    const p = project([pv(), load()], { faultPoints: [{ id: 'F2', feederId: 'PV1' }] });
    expect(scFaultPointResult(p, { id: 'F2', feederId: 'PV1' }).ikKa).toBeGreaterThan(scFaultPointResult(project([load()], { faultPoints: [{ id: 'F2', feederId: 'L1' }] }), { id: 'F2', feederId: 'L1' }).ikKa * 0.9);
  });
});

describe('every board fault figure agrees with the fault point', () => {
  const p = project([pv(), load()]);
  const fp = faultPointResult(p, FP), b = p.boards[0];
  it('the board summary, the SLD label, the per-unit busbar figure and the ohm figure equal fault point F1 (no motors here)', () => {
    expect(boardSummary(p, b).faultKA).toBeCloseTo(fp.ikKa, 9);
    expect(puFaultAt(p, b).ikKa).toBeCloseTo(fp.ikKa, 9);
    expect(puFaultAt(p, b).ipKa).toBeCloseTo(fp.ipKa, 9);
    expect(ohmFaultKa(p, b)).toBeCloseTo(fp.ikKa, 9);
    expect(buildAnnotations(p, []).boards.MDB.faultKA).toBeCloseTo(fp.ikKa, 9);
    expect(buildAnnotations({ ...p, purpose: 'shortCircuit' }, []).boards.MDB.ipKA).toBeCloseTo(fp.ipKa, 9);
  });
  it('the Icu check of a circuit on the board sees the same fault', () => {
    expect(evaluateFeeder(p, load()).breakerFaultKA).toBeCloseTo(fp.ikKa, 9);
  });
  it('with the converters off, or in a project with no generation circuit, every figure is as it was', () => {
    const none = project([load()]), off = { ...p, invertersOff: ['MDB'] };
    const old = faultCurrentKA(impedanceToBoard(none, 'MDB'), V);
    for (const q of [none, off]) {
      expect(boardSummary(q, q.boards[0]).faultKA).toBeCloseTo(old, 9);
      expect(puFaultAt(q, q.boards[0]).ikKa).toBeCloseTo(old, 9);
      expect(ohmFaultKa(q, q.boards[0])).toBeCloseTo(old, 9);
      expect(evaluateFeeder(q, load()).breakerFaultKA).toBeCloseTo(old, 9);
    }
    expect(boardSummary(p, b).faultKA - old).toBeCloseTo((1.2 * IR_A) / 1000, 2);
  });
});
