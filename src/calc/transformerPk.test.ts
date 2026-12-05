import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { earthLoopPath } from './earthing';
import { TX_R20_FACTOR, faultCurrentKA, impedanceToBoard, inlineTxImpedance, transformerImpedance, transformerZ } from './electrical';
import { minFaultAtBoardKa } from './minFault';
import { scElements } from './scSketch';
import type { ScSketch } from './scSketch';

const S = 1000, PCT = 6, U = 400, PK = 11; // 1000 kVA, 6 %, 400 V, Pk 11 kW
const z = (U * U * PCT / 100) / (S * 1000), r75 = (PK * 1000 * U * U) / (S * 1000) ** 2;

describe('transformerZ: the load loss Pk (IEC 60909-0 eq. 7)', () => {
  it('R75 = Pk·U²/S², X = √(Z² − R75²); R20 for the maximum case, R75 for the minimum', () => {
    const min = transformerZ(S, PCT, U, undefined, PK, 'min'), max = transformerZ(S, PCT, U, undefined, PK, 'max');
    expect(min.r).toBeCloseTo(r75, 12);
    expect(min.x).toBeCloseTo(Math.sqrt(z * z - r75 * r75), 12);
    expect(max.r).toBeCloseTo(r75 * (234.5 + 20) / (234.5 + 75), 12);
    expect(max.r / min.r).toBeCloseTo(TX_R20_FACTOR, 12);
    expect(max.x).toBe(min.x);
    expect(Math.round(min.r * 1e5) / 1e2).toBe(1.76); // mOhm
    expect(Math.round(max.r * 1e5) / 1e2).toBe(1.45);
  });
  it('without Pk it is the X/R split, the same in both cases', () => {
    for (const pk of [undefined, 0]) for (const mode of ['max', 'min'] as const) expect(transformerZ(S, PCT, U, 4, pk, mode)).toEqual(transformerImpedance(S, PCT, U, 4));
    expect(transformerZ(S, PCT, U, undefined, undefined, 'max')).toEqual(transformerImpedance(S, PCT, U));
  });
  it('a Pk that is not below |Z| falls back to the X/R', () => {
    const bad = 6 * 1000 * 1000 / 100 * 1.2 / 1000; // 72 kW: R75 above Z
    expect(transformerZ(S, PCT, U, 4, bad, 'max')).toEqual(transformerImpedance(S, PCT, U, 4));
    expect(transformerZ(S, PCT, U, 4, Number.NaN, 'min')).toEqual(transformerImpedance(S, PCT, U, 4));
  });
});

const withPk = (pk?: number): Project => ({
  ...sampleProject, faultPoints: undefined,
  boards: sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourceKva: 1000, sourceImpedancePct: 6, ...(pk ? { sourcePkKw: pk } : {}) } as Board : b))
});

describe('a main board with Pk', () => {
  const none = withPk(), pk = withPk(PK), v = pk.voltageV;
  it('the maximum fault uses R20 and the minimum fault and the earth loop use R75', () => {
    const zMax = impedanceToBoard(pk, 'MDB-1'), zMaxNone = impedanceToBoard(none, 'MDB-1');
    const t = transformerZ(1000, 6, v, undefined, PK, 'max');
    const grid = { r: zMaxNone.r - transformerImpedance(1000, 6, v).r, x: zMaxNone.x - transformerImpedance(1000, 6, v).x };
    expect(zMax.r).toBeCloseTo(grid.r + t.r, 12);
    expect(zMax.x).toBeCloseTo(grid.x + t.x, 12);
    const loopPk = earthLoopPath(pk, 'MDB-1').z, loopNone = earthLoopPath(none, 'MDB-1').z;
    const tMin = transformerZ(1000, 6, v, undefined, PK, 'min'), tNone = transformerImpedance(1000, 6, v);
    expect(loopPk.r - loopNone.r).toBeCloseTo(tMin.r - tNone.r, 12);
    expect(loopPk.x - loopNone.x).toBeCloseTo(tMin.x - tNone.x, 12);
    expect(minFaultAtBoardKa(pk, 'MDB-1')).not.toBe(minFaultAtBoardKa(none, 'MDB-1'));
    expect(faultCurrentKA(zMax, v)).not.toBe(faultCurrentKA(zMaxNone, v));
  });
  it('without Pk nothing changes (the field absent or zero)', () => {
    const zero = withPk(); zero.boards = zero.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourcePkKw: 0 } : b));
    expect(impedanceToBoard(zero, 'MDB-1')).toEqual(impedanceToBoard(none, 'MDB-1'));
    expect(earthLoopPath(zero, 'MDB-1').z).toEqual(earthLoopPath(none, 'MDB-1').z);
    expect(minFaultAtBoardKa(zero, 'MDB-1')).toBe(minFaultAtBoardKa(none, 'MDB-1'));
  });
});

describe('an in-line transformer with Pk', () => {
  const load: Feeder = { id: 'L-SUB', boardId: 'SUB', name: 'Load', loadKw: 200, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 36 };
  const make = (inlineTx: Feeder['inlineTx']): Project => ({
    ...sampleProject, faultPoints: undefined,
    boards: [...sampleProject.boards, { id: 'SUB', name: 'SUB', kind: 'SMDB', upstreamId: 'MDB-1', voltageV: 690 } as Board],
    feeders: [...sampleProject.feeders, { id: 'INC-SUB', boardId: 'MDB-1', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 50, cableCsaMm2: 95, cores: 4, breakerRatingA: 400, breakerIcuKa: 36, inlineTx }, load]
  });
  const tx = { sourceKva: 500, sourceImpedancePct: 6, vectorGroup: 'Dyn11', sourcePkKw: 5.5 };
  it('R20 in the maximum case, R75 in the minimum case, X/R when blank', () => {
    const p = make(tx), f = p.feeders.find((x) => x.id === 'INC-SUB');
    const max = inlineTxImpedance(p, f, 'SUB', 'max')!, min = inlineTxImpedance(p, f, 'SUB', 'min')!;
    expect(max.r / min.r).toBeCloseTo(TX_R20_FACTOR, 12);
    expect(max.x).toBe(min.x);
    expect(min.r).toBeCloseTo((5.5e3 * 690 ** 2) / 500e3 ** 2, 12);
    const blank = make({ ...tx, sourcePkKw: undefined }), fb = blank.feeders.find((x) => x.id === 'INC-SUB');
    expect(inlineTxImpedance(blank, fb, 'SUB', 'min')).toEqual(transformerImpedance(500, 6, 690));
    expect(impedanceToBoard(p, 'SUB').r).toBeCloseTo(impedanceToBoard(blank, 'SUB').r - transformerImpedance(500, 6, 690).r + max.r, 12);
    expect(earthLoopPath(p, 'SUB').z).not.toEqual(earthLoopPath(blank, 'SUB').z);
  });
});

describe('the sketch solver with pkKw', () => {
  const sk = (pkKw?: number): ScSketch => ({
    id: 'S', name: 'T', buses: [{ id: 'HV', name: 'HV' }, { id: 'LV', name: 'LV' }],
    sources: [{ id: 'G1', busId: 'HV', kv: 11, faultMva: 500 }],
    transformers: [{ id: 'T1', name: 'T1', fromBusId: 'HV', toBusId: 'LV', kva: 1000, primaryKv: 11, secondaryKv: 0.4, zPct: 6, ...(pkKw ? { pkKw } : {}) }],
    cables: [], generators: [], motors: [], faultPoints: []
  });
  const t = (s: ScSketch, mode: 'max' | 'min') => scElements(s, mode).elements.find((e) => e.id === 'T1')!;
  it('R20 in max, R75 in min, and the data text shows Pk in place of X/R', () => {
    const max = t(sk(11), 'max'), min = t(sk(11), 'min');
    expect(max.pu.r / min.pu.r).toBeCloseTo(TX_R20_FACTOR, 9);
    expect(max.data).toContain('Pk 11 kW');
    expect(max.data).not.toContain('X/R');
    expect(t(sk(), 'max').data).toContain('X/R');
    expect(t(sk(), 'max').pu).toEqual(t(sk(), 'min').pu);
  });
});
