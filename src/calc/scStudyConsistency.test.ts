import { describe, expect, it } from 'vitest';
import { faultBranches, impedanceToBoard, motorsRun } from './electrical';
import { faultPointResult, faultPointResults } from './faultPoints';
import { minFaultAtBoardKa } from './minFault';
import { scFaultPointResult } from './scFromSld';
import { turnIntoFull } from '../model/shortCircuitMode';
import type { Board, Feeder, Project } from '../types';

const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50, ...over });
const toSub = feeder({ id: 'W1', feedsBoardId: 'SUB' });
const pump = feeder({ id: 'M1', name: 'Pump', loadType: 'motor', loadKw: 90, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 50, breakerRatingA: 200, breakerIcuKa: 36 });
const mdb = (over: Partial<Board> = {}): Board => ({ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, ...over });
const project = (over: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
  gridSources: [{ id: 'G1', name: 'Ring', kv: 11, faultMva: 500 }],
  boards: [mdb(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], feeders: [toSub, pump],
  faultPoints: [{ id: 'F1', boardId: 'MDB' }], ...over
});
const withTx = (p: Project): Project => ({ ...p, feeders: p.feeders.map((f) => (f.id === 'W1' ? { ...f, inlineTx: { sourceKva: 250, sourceImpedancePct: 4 } } : f)), boards: p.boards.map((b) => (b.id === 'SUB' ? { ...b, voltageV: 400 } : b)) });
const FP = { id: 'F1', boardId: 'MDB' };

describe('motors count in a short circuit study', () => {
  it('motorsRun: the typed choice, else on in a short circuit study', () => {
    expect(motorsRun({ purpose: 'shortCircuit' })).toBe(true);
    expect(motorsRun({})).toBe(false);
    expect(motorsRun({ purpose: 'shortCircuit', motorContribution: false })).toBe(false);
    expect(motorsRun({ motorContribution: true })).toBe(true);
  });
  it('a running DOL motor raises Ik″ at its board; motorContribution false switches it off', () => {
    const sc = project({ purpose: 'shortCircuit' });
    const on = faultPointResult(sc, FP).ikKa, off = faultPointResult({ ...sc, motorContribution: false }, FP).ikKa;
    expect(on).toBeGreaterThan(off);
    expect(on - off).toBeLessThan(1);
    expect(faultPointResult(project(), FP).ikKa).toBeCloseTo(off, 9); // a full project without the choice: off, as before
  });
  it('the sketch solver counts the motor too, and turning into a full project keeps it', () => {
    const sc = withTx(project({ purpose: 'shortCircuit' }));
    expect(scFaultPointResult(sc, FP).ikKa).toBeGreaterThan(scFaultPointResult({ ...sc, motorContribution: false }, FP).ikKa);
    const full = turnIntoFull(project({ purpose: 'shortCircuit' }));
    expect(full.motorContribution).toBe(true);
    expect(faultPointResult(full, FP).ikKa).toBeCloseTo(faultPointResult(project({ purpose: 'shortCircuit' }), FP).ikKa, 9);
    expect(turnIntoFull(project({ purpose: 'shortCircuit', motorContribution: false })).motorContribution).toBe(false);
    expect(turnIntoFull(project()).motorContribution).toBeUndefined();
  });
});

describe('one Ik min rule on both paths', () => {
  const agree = (p: Project): void => {
    const sketch = scFaultPointResult(p, FP).ikMinKa!, board = minFaultAtBoardKa(p, 'MDB')!;
    expect(Math.abs(sketch / board - 1)).toBeLessThan(0.01);
  };
  it('a main board with a transformer, a set in parallel and a running motor', () => {
    const p = withTx(project({ purpose: 'shortCircuit', boards: [mdb({ standby: { kva: 500, parallel: true } }), { id: 'SUB', name: 'S', upstreamId: 'MDB' }] }));
    agree(p);
    // The set is off in the minimum case: the same Ik min as without it.
    expect(scFaultPointResult(p, FP).ikMinKa!).toBeCloseTo(scFaultPointResult(withTx(project({ purpose: 'shortCircuit' })), FP).ikMinKa!, 9);
  });
  it('an LV supply that is a generator, and a typed minimum level', () => {
    const gen = withTx(project({ purpose: 'shortCircuit', boards: [{ id: 'MDB', name: 'M', supply: { kind: 'generator', ratedKva: 500, sustainedMultiple: 3 } }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }] }));
    agree(gen);
    const typed = withTx(project({ purpose: 'shortCircuit', boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 25, faultKaMin: 12 } }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }] }));
    agree(typed);
    expect(scFaultPointResult(typed, FP).ikMinKa!).toBeCloseTo(12, 6);
  });
});

describe('what feeds each fault', () => {
  const busy = project({ motorContribution: true, boards: [mdb({ standby: { kva: 800, parallel: true } }), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], faultPoints: [{ id: 'F1', boardId: 'MDB' }, { id: 'F2', boardId: 'SUB' }] });
  it('a main board: the transformer, the set and the motors, adding up to Ik″', () => {
    const r = faultPointResult(busy, FP);
    expect(r.fedBy!.map((b) => b.label)).toEqual(['TX-1', 'Generator', 'motors']);
    expect(r.fedBy!.every((b) => b.ka > 0)).toBe(true);
    const br = faultBranches(busy, 'MDB'), zp = impedanceToBoard(busy, 'MDB');
    // Phasors: each branch current is I × Zpar / Zi, at the angle −arg Zi; their sum is Ik″ at the angle −arg Zpar.
    let re = 0, im = 0;
    br.forEach((b, i) => { const a = -Math.atan2(b.z.x, b.z.r); re += r.fedBy![i].ka * Math.cos(a); im += r.fedBy![i].ka * Math.sin(a); });
    expect(Math.hypot(re, im)).toBeCloseTo(r.ikKa, 6);
    expect(Math.atan2(im, re)).toBeCloseTo(-Math.atan2(zp.x, zp.r), 6);
  });
  it('the branches in parallel are exactly the impedance to the board', () => {
    for (const id of ['MDB', 'SUB']) {
      const br = faultBranches(busy, id);
      let g = 0, b = 0;
      for (const x of br) { const m = x.z.r * x.z.r + x.z.x * x.z.x; g += x.z.r / m; b -= x.z.x / m; }
      const m = g * g + b * b, z = impedanceToBoard(busy, id);
      expect(g / m).toBeCloseTo(z.r, 9);
      expect(-b / m).toBeCloseTo(z.x, 9);
    }
  });
  it('a sub-board: one entry through its feeder; sources below a board are one branch from it', () => {
    expect(faultPointResult(busy, { id: 'F2', boardId: 'SUB' }).fedBy!.map((b) => b.label)).toEqual(['through W1']);
    const below = project({ motorContribution: true, feeders: [toSub, { ...pump, boardId: 'SUB' }] });
    expect(faultBranches(below, 'MDB').map((b) => [b.kind, b.label])).toEqual([['supply', 'TX-1'], ['below', 'from SUB']]);
    expect(faultResults(below)[0].fedBy!.length).toBe(2);
  });
});
const faultResults = (p: Project) => faultPointResults(p);

describe('LV generators and motors feed an MV fault through the transformer', () => {
  const mv = (over: Partial<Project> = {}): Project => project({ boards: [mdb(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], faultPoints: [{ id: 'F1', txBoardId: 'MDB' }], ...over });
  it('without a set or motors the MV point is the network alone', () => {
    const r = faultPointResult(mv(), { id: 'F1', txBoardId: 'MDB' });
    expect(r.ikKa).toBeCloseTo(500 / (Math.sqrt(3) * 11), 6);
    expect(r.fedBy).toBeUndefined();
  });
  it('an 800 kVA set in parallel adds its share through the 1000 kVA, 5 % transformer', () => {
    const base = faultPointResult(mv(), { id: 'F1', txBoardId: 'MDB' });
    const p = mv({ boards: [mdb({ standby: { kva: 800, parallel: true } }), { id: 'SUB', name: 'S', upstreamId: 'MDB' }] });
    const r = faultPointResult(p, { id: 'F1', txBoardId: 'MDB' });
    expect(r.ikKa).toBeGreaterThan(base.ikKa);
    expect(r.fedBy!.map((b) => b.label)).toEqual(['Ring', 'through TX-1']);
    const share = r.fedBy![1].ka;
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(1);
    expect(r.ikKa - base.ikKa).toBeGreaterThan(0);
    expect(r.ikKa - base.ikKa).toBeLessThan(share + 1e-9);
    // The same through an RMU mark.
    const rmu = mv({ boards: [mdb({ rmu: 'RMU-1', standby: { kva: 800, parallel: true } }), { id: 'SUB', name: 'S', upstreamId: 'MDB' }] });
    expect(faultPointResult(rmu, { id: 'F2', rmuName: 'RMU-1' }).ikKa).toBeCloseTo(r.ikKa, 9);
  });
});
