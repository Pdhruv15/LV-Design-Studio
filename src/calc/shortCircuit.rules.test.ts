import { describe, expect, it } from 'vitest';
import { REFERENCE_CABLE_TABLE } from './cableTable';
import { faultPointResult } from './faultPoints';
import type { Board, Feeder, GridSource, Project } from '../types';

const CASES = 500;
const REL_TOL = 1e-9;
const BREAKER_ICUS = [6, 10, 16, 25, 36, 50, 65] as const;

interface Impedance {
  r: number;
  x: number;
}

interface GridInput {
  faultMva: number;
  xr: number;
  faultMvaMin?: number;
}

interface CableInput {
  lengthM: number;
  csaMm2: number;
  runs: number;
  breakerIcuKa: number;
}

interface NetworkInput {
  voltageV: number;
  sourceKva: number;
  sourceImpedancePct: number;
  sourceXr: number;
  grid?: GridInput;
  incomer1: CableInput;
  incomer2: CableInput;
  circuit: CableInput & { cores?: 2 | 4; boardId?: 'MDB' | 'DB'; loadType?: 'motor'; loadKw?: number; powerFactor?: number };
  secondDbCircuit?: CableInput;
  motorContribution?: boolean;
}

// Seeded PRNG (mulberry32) so every test run is deterministic.
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function randInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

function randCable(rng: () => number, maxLengthM: number): CableInput {
  return {
    lengthM: randRange(rng, 1, maxLengthM),
    csaMm2: pick(rng, REFERENCE_CABLE_TABLE).csaMm2,
    runs: randInt(rng, 1, 4),
    breakerIcuKa: pick(rng, BREAKER_ICUS)
  };
}

function randNetwork(rng: () => number, opts: { allowFaultMvaMin?: boolean } = {}): NetworkInput {
  const hasGrid = rng() < 0.5;
  let grid: GridInput | undefined;
  if (hasGrid) {
    const faultMva = randRange(rng, 100, 750);
    const xr = randRange(rng, 5, 15);
    const faultMvaMin = opts.allowFaultMvaMin && rng() < 0.5 ? faultMva * randRange(rng, 0.3, 1) : undefined;
    grid = { faultMva, xr, ...(faultMvaMin !== undefined ? { faultMvaMin } : {}) };
  }
  return {
    voltageV: randRange(rng, 380, 415),
    sourceKva: randRange(rng, 200, 2500),
    sourceImpedancePct: randRange(rng, 4, 8),
    sourceXr: randRange(rng, 2, 12),
    grid,
    incomer1: randCable(rng, 300),
    incomer2: randCable(rng, 300),
    circuit: randCable(rng, 200),
    motorContribution: false
  };
}

// Fresh project object per case/variation so per-project memoisation never leaks.
function buildProject(input: NetworkInput): Project {
  const gridSources: GridSource[] = input.grid
    ? [{
        id: 'G1',
        name: 'Grid',
        kv: 11,
        faultMva: input.grid.faultMva,
        xr: input.grid.xr,
        ...(input.grid.faultMvaMin !== undefined ? { faultMvaMin: input.grid.faultMvaMin } : {})
      }]
    : [];

  const boards: Board[] = [
    {
      id: 'MDB',
      name: 'MDB',
      sourceKva: input.sourceKva,
      sourceImpedancePct: input.sourceImpedancePct,
      sourceXr: input.sourceXr,
      ...(input.grid ? { gridSourceId: 'G1' } : {})
    },
    { id: 'SMDB', name: 'SMDB', upstreamId: 'MDB' },
    { id: 'DB', name: 'DB', upstreamId: 'SMDB' }
  ];

  const feeders: Feeder[] = [
    {
      id: 'INC1',
      boardId: 'MDB',
      name: 'MDB to SMDB',
      feedsBoardId: 'SMDB',
      loadKw: 0,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: input.incomer1.lengthM,
      cableCsaMm2: input.incomer1.csaMm2,
      cores: 4,
      parallel: input.incomer1.runs,
      breakerRatingA: 400,
      breakerIcuKa: input.incomer1.breakerIcuKa
    },
    {
      id: 'INC2',
      boardId: 'SMDB',
      name: 'SMDB to DB',
      feedsBoardId: 'DB',
      loadKw: 0,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: input.incomer2.lengthM,
      cableCsaMm2: input.incomer2.csaMm2,
      cores: 4,
      parallel: input.incomer2.runs,
      breakerRatingA: 250,
      breakerIcuKa: input.incomer2.breakerIcuKa
    },
    {
      id: 'C1',
      boardId: input.circuit.boardId ?? 'DB',
      name: 'Load 1',
      loadKw: input.circuit.loadKw ?? 10,
      demandFactor: 1,
      powerFactor: input.circuit.powerFactor ?? 0.9,
      ...(input.circuit.loadType ? { loadType: input.circuit.loadType } : {}),
      lengthM: input.circuit.lengthM,
      cableCsaMm2: input.circuit.csaMm2,
      cores: input.circuit.cores ?? 4,
      parallel: input.circuit.runs,
      breakerRatingA: 63,
      breakerIcuKa: input.circuit.breakerIcuKa
    }
  ];

  if (input.secondDbCircuit) {
    feeders.push({
      id: 'C2',
      boardId: 'DB',
      name: 'Load 2',
      loadKw: 10,
      demandFactor: 1,
      powerFactor: 0.9,
      lengthM: input.secondDbCircuit.lengthM,
      cableCsaMm2: input.secondDbCircuit.csaMm2,
      cores: 4,
      parallel: input.secondDbCircuit.runs,
      breakerRatingA: 63,
      breakerIcuKa: input.secondDbCircuit.breakerIcuKa
    });
  }

  return {
    name: 'RuleTest',
    voltageV: input.voltageV,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    motorContribution: input.motorContribution ?? false,
    gridSources,
    boards,
    feeders
  };
}

// Independent short-circuit calculation using only R20 and X from REFERENCE_CABLE_TABLE.
const CABLE_BY_CSA = new Map(REFERENCE_CABLE_TABLE.map((c) => [c.csaMm2, c]));

function splitByXr(z: number, xr: number): Impedance {
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

function addZ(a: Impedance, b: Impedance): Impedance {
  return { r: a.r + b.r, x: a.x + b.x };
}

function txImpedance(input: NetworkInput): Impedance {
  const z = (input.voltageV * input.voltageV * (input.sourceImpedancePct / 100)) / (input.sourceKva * 1000);
  return splitByXr(z, input.sourceXr);
}

function gridMaxImpedance(input: NetworkInput): Impedance {
  if (!input.grid) return { r: 0, x: 0 };
  const z = (1.1 * input.voltageV * input.voltageV) / (input.grid.faultMva * 1e6);
  return splitByXr(z, input.grid.xr);
}

function gridMinImpedance(input: NetworkInput): Impedance {
  if (!input.grid) return { r: 0, x: 0 };
  if (input.grid.faultMvaMin !== undefined) {
    const z = (1.0 * input.voltageV * input.voltageV) / (input.grid.faultMvaMin * 1e6);
    return splitByXr(z, input.grid.xr);
  }
  return gridMaxImpedance(input);
}

function cableZ(cable: CableInput, rFactor = 1): Impedance {
  const spec = CABLE_BY_CSA.get(cable.csaMm2);
  if (!spec) throw new Error(`Unknown cable CSA: ${cable.csaMm2}`);
  const km = cable.lengthM / 1000;
  return {
    r: (spec.rOhmPerKm20C * rFactor * km) / cable.runs,
    x: (spec.xOhmPerKm * km) / cable.runs
  };
}

function faultKaFromZ(z: Impedance, voltageV: number, cFactor: number): number {
  return (cFactor * voltageV) / (Math.sqrt(3) * Math.hypot(z.r, z.x)) / 1000;
}

function indepPathZ(input: NetworkInput, mode: 'max' | 'min') {
  const rFactor = mode === 'min' ? 1.24 : 1;
  const mdb = addZ(txImpedance(input), mode === 'min' ? gridMinImpedance(input) : gridMaxImpedance(input));
  const smdb = addZ(mdb, cableZ(input.incomer1, rFactor));
  const db = addZ(smdb, cableZ(input.incomer2, rFactor));
  const c1 = addZ(db, cableZ(input.circuit, rFactor));
  return { mdb, smdb, db, c1 };
}

function fmtCase(caseNo: number, label: string, input: unknown): string {
  return `case #${caseNo} (${label}) inputs=${JSON.stringify(input)}`;
}

function expectRelEq(actual: number, expected: number, msg: string): void {
  const scale = Math.max(Math.abs(actual), Math.abs(expected), 1e-15);
  expect(
    Math.abs(actual - expected) <= REL_TOL * scale,
    `${msg}: actual=${actual}, expected=${expected}`
  ).toBe(true);
}

function expectNeverHigher(a: number, b: number, msg: string): void {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-15);
  expect(a <= b + REL_TOL * scale, `${msg}: expected ${a} <= ${b}`).toBe(true);
}

function expectNeverLower(a: number, b: number, msg: string): void {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-15);
  expect(a >= b - REL_TOL * scale, `${msg}: expected ${a} >= ${b}`).toBe(true);
}

describe('short circuit calculation rules', () => {
  it('matches an independent maximum fault calculation at all busbars and the far end of a 4-core circuit', () => {
    const rng = makeRng(1001);
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng);
      const project = buildProject(input);
      const z = indepPathZ(input, 'max');
      const checks = [
        { label: 'MDB', point: { id: 'F1', boardId: 'MDB' }, z: z.mdb },
        { label: 'SMDB', point: { id: 'F1', boardId: 'SMDB' }, z: z.smdb },
        { label: 'DB', point: { id: 'F1', boardId: 'DB' }, z: z.db },
        { label: 'C1 far end', point: { id: 'F1', feederId: 'C1' }, z: z.c1 }
      ];
      for (const c of checks) {
        const res = faultPointResult(project, c.point);
        const msg = fmtCase(i, c.label, input);
        expect(res.problem, msg).toBeUndefined();
        expectRelEq(res.ikKa, faultKaFromZ(c.z, input.voltageV, 1.05), msg);
      }
    }
  });

  it('matches an independent minimum fault calculation at all busbars and the far end of a 4-core circuit', () => {
    const rng = makeRng(2002);
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng, { allowFaultMvaMin: true });
      const project = buildProject(input);
      const z = indepPathZ(input, 'min');
      const checks = [
        { label: 'MDB', point: { id: 'F1', boardId: 'MDB' }, z: z.mdb },
        { label: 'SMDB', point: { id: 'F1', boardId: 'SMDB' }, z: z.smdb },
        { label: 'DB', point: { id: 'F1', boardId: 'DB' }, z: z.db },
        { label: 'C1 far end', point: { id: 'F1', feederId: 'C1' }, z: z.c1 }
      ];
      for (const c of checks) {
        const res = faultPointResult(project, c.point);
        const msg = fmtCase(i, c.label, input);
        expect(res.problem, msg).toBeUndefined();
        expect(res.ikMinKa, msg).toBeDefined();
        expectRelEq(res.ikMinKa!, faultKaFromZ(c.z, input.voltageV, 0.95), msg);
      }
    }
  });

  it('matches an independent peak fault calculation at all busbars and the far end of a 4-core circuit', () => {
    const rng = makeRng(3003);
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng);
      const project = buildProject(input);
      const z = indepPathZ(input, 'max');
      const checks = [
        { label: 'MDB', point: { id: 'F1', boardId: 'MDB' }, z: z.mdb },
        { label: 'SMDB', point: { id: 'F1', boardId: 'SMDB' }, z: z.smdb },
        { label: 'DB', point: { id: 'F1', boardId: 'DB' }, z: z.db },
        { label: 'C1 far end', point: { id: 'F1', feederId: 'C1' }, z: z.c1 }
      ];
      for (const c of checks) {
        const res = faultPointResult(project, c.point);
        const msg = fmtCase(i, c.label, input);
        expect(res.problem, msg).toBeUndefined();
        const kappa = 1.02 + 0.98 * Math.exp((-3 * c.z.r) / c.z.x);
        expectRelEq(res.ipKa, kappa * Math.SQRT2 * res.ikKa, msg);
      }
    }
  });

  it('matches an independent calculation for a 2-core circuit directly on the MDB', () => {
    const rng = makeRng(4004);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowFaultMvaMin: true });
      const input: NetworkInput = {
        ...base,
        circuit: { ...base.circuit, cores: 2, boardId: 'MDB' }
      };
      const project = buildProject(input);
      const res = faultPointResult(project, { id: 'F1', feederId: 'C1' });
      const msg = fmtCase(i, '2-core MDB circuit', input);
      expect(res.problem, msg).toBeUndefined();
      expect(res.ikMinKa, msg).toBeDefined();

      const zSourceMax = addZ(txImpedance(input), gridMaxImpedance(input));
      const zCableMax = cableZ(input.circuit, 1);
      const zMax = { r: zSourceMax.r + 2 * zCableMax.r, x: zSourceMax.x + 2 * zCableMax.x };
      expectRelEq(res.ikKa, faultKaFromZ(zMax, input.voltageV, 1.05), `${msg} [max]`);

      const zSourceMin = addZ(txImpedance(input), gridMinImpedance(input));
      const zCableMin = cableZ(input.circuit, 1.24);
      const zMin = { r: zSourceMin.r + 2 * zCableMin.r, x: zSourceMin.x + 2 * zCableMin.x };
      expectRelEq(res.ikMinKa!, faultKaFromZ(zMin, input.voltageV, 0.95), `${msg} [min]`);
    }
  });

  it('counts the neutral of every incomer above a 2-core circuit on the DB', () => {
    const rng = makeRng(4104);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowFaultMvaMin: true });
      const input: NetworkInput = { ...base, circuit: { ...base.circuit, cores: 2 } };
      const res = faultPointResult(buildProject(input), { id: 'F1', feederId: 'C1' });
      const msg = fmtCase(i, '2-core DB circuit', input);
      expect(res.problem, msg).toBeUndefined();
      for (const mode of ['max', 'min'] as const) {
        // Phase and neutral: every cable twice, the transformer and the grid once.
        const z = indepPathZ(input, mode);
        const loop = { r: 2 * z.c1.r - z.mdb.r, x: 2 * z.c1.x - z.mdb.x };
        const actual = mode === 'max' ? res.ikKa : res.ikMinKa!;
        expectRelEq(actual, faultKaFromZ(loop, input.voltageV, mode === 'max' ? 1.05 : 0.95), `${msg} [${mode}]`);
      }
    }
  });

  it('never increases fault current moving away from the source and matches DB busbar at distance 0', () => {
    const rng = makeRng(5005);
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng, { allowFaultMvaMin: true });
      const project = buildProject(input);
      const len = input.circuit.lengthM;
      const mdb = faultPointResult(project, { id: 'F1', boardId: 'MDB' });
      const smdb = faultPointResult(project, { id: 'F1', boardId: 'SMDB' });
      const db = faultPointResult(project, { id: 'F1', boardId: 'DB' });
      const d0 = faultPointResult(project, { id: 'F1', feederId: 'C1', distanceM: 0 });
      const d25 = faultPointResult(project, { id: 'F1', feederId: 'C1', distanceM: len * 0.25 });
      const d50 = faultPointResult(project, { id: 'F1', feederId: 'C1', distanceM: len * 0.5 });
      const d75 = faultPointResult(project, { id: 'F1', feederId: 'C1', distanceM: len * 0.75 });
      const d100 = faultPointResult(project, { id: 'F1', feederId: 'C1' });

      const seq = [mdb, smdb, db, d25, d50, d75, d100];
      const msg = fmtCase(i, 'monotonicity along path', input);
      for (const r of [...seq, d0]) {
        expect(r.problem, msg).toBeUndefined();
        expect(r.ikMinKa, msg).toBeDefined();
      }
      expectRelEq(d0.ikKa, db.ikKa, `${msg} [d0 ikKa]`);
      expectRelEq(d0.ikMinKa!, db.ikMinKa!, `${msg} [d0 ikMinKa]`);
      for (let k = 0; k < seq.length - 1; k++) {
        expectNeverLower(seq[k].ikKa, seq[k + 1].ikKa, `${msg} [ikKa step ${k}]`);
        expectNeverLower(seq[k].ikMinKa!, seq[k + 1].ikMinKa!, `${msg} [ikMinKa step ${k}]`);
      }
    }
  });

  it('monotonically responds to incomer length, cable size and number of runs at the DB', () => {
    const rng = makeRng(6006);
    const pairCount = REFERENCE_CABLE_TABLE.length - 1;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowFaultMvaMin: true });
      const varyFirst = rng() < 0.5;
      const key = varyFirst ? 'incomer1' : 'incomer2';
      const orig = base[key];

      // Longer incomer never raises DB fault.
      const lenA = randRange(rng, 1, 290);
      const lenB = randRange(rng, lenA + 1, 300);
      const shortRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, lengthM: lenA } }), { id: 'F1', boardId: 'DB' });
      const longRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, lengthM: lenB } }), { id: 'F1', boardId: 'DB' });
      const lenMsg = fmtCase(i, `${key} length ${lenA} -> ${lenB}`, base);
      expect(shortRes.problem, lenMsg).toBeUndefined();
      expect(longRes.problem, lenMsg).toBeUndefined();
      expectNeverHigher(longRes.ikKa, shortRes.ikKa, `${lenMsg} [ikKa]`);
      expectNeverHigher(longRes.ikMinKa!, shortRes.ikMinKa!, `${lenMsg} [ikMinKa]`);

      // Larger incomer size (every neighbouring pair in the table) never lowers DB fault.
      const pairIdx = (i - 1) % pairCount;
      const smallCsa = REFERENCE_CABLE_TABLE[pairIdx].csaMm2;
      const largeCsa = REFERENCE_CABLE_TABLE[pairIdx + 1].csaMm2;
      const smallRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, csaMm2: smallCsa } }), { id: 'F1', boardId: 'DB' });
      const largeRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, csaMm2: largeCsa } }), { id: 'F1', boardId: 'DB' });
      const csaMsg = fmtCase(i, `${key} size ${smallCsa} -> ${largeCsa}`, base);
      expect(smallRes.problem, csaMsg).toBeUndefined();
      expect(largeRes.problem, csaMsg).toBeUndefined();
      expectNeverLower(largeRes.ikKa, smallRes.ikKa, `${csaMsg} [ikKa]`);
      expectNeverLower(largeRes.ikMinKa!, smallRes.ikMinKa!, `${csaMsg} [ikMinKa]`);

      // One more run never lowers DB fault.
      const runs = randInt(rng, 1, 3);
      const fewerRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, runs } }), { id: 'F1', boardId: 'DB' });
      const moreRes = faultPointResult(buildProject({ ...base, [key]: { ...orig, runs: runs + 1 } }), { id: 'F1', boardId: 'DB' });
      const runsMsg = fmtCase(i, `${key} runs ${runs} -> ${runs + 1}`, base);
      expect(fewerRes.problem, runsMsg).toBeUndefined();
      expect(moreRes.problem, runsMsg).toBeUndefined();
      expectNeverLower(moreRes.ikKa, fewerRes.ikKa, `${runsMsg} [ikKa]`);
      expectNeverLower(moreRes.ikMinKa!, fewerRes.ikMinKa!, `${runsMsg} [ikMinKa]`);
    }
  });

  it('monotonically responds to transformer rating and impedance percentage at every busbar', () => {
    const rng = makeRng(7007);
    const busbars = ['MDB', 'SMDB', 'DB'] as const;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);

      const kvaA = randRange(rng, 200, 2400);
      const kvaB = randRange(rng, kvaA + 1, 2500);
      const pSmallTx = buildProject({ ...base, sourceKva: kvaA });
      const pLargeTx = buildProject({ ...base, sourceKva: kvaB });

      const ukA = randRange(rng, 4, 7.8);
      const ukB = randRange(rng, ukA + 0.05, 8);
      const pLowUk = buildProject({ ...base, sourceImpedancePct: ukA });
      const pHighUk = buildProject({ ...base, sourceImpedancePct: ukB });

      for (const boardId of busbars) {
        const pt = { id: 'F1', boardId };
        const rSmall = faultPointResult(pSmallTx, pt);
        const rLarge = faultPointResult(pLargeTx, pt);
        const kvaMsg = fmtCase(i, `${boardId} kVA ${kvaA} -> ${kvaB}`, base);
        expect(rSmall.problem, kvaMsg).toBeUndefined();
        expect(rLarge.problem, kvaMsg).toBeUndefined();
        expectNeverLower(rLarge.ikKa, rSmall.ikKa, kvaMsg);

        const rLowUk = faultPointResult(pLowUk, pt);
        const rHighUk = faultPointResult(pHighUk, pt);
        const ukMsg = fmtCase(i, `${boardId} uk% ${ukA} -> ${ukB}`, base);
        expect(rLowUk.problem, ukMsg).toBeUndefined();
        expect(rHighUk.problem, ukMsg).toBeUndefined();
        expectNeverHigher(rHighUk.ikKa, rLowUk.ikKa, ukMsg);
      }
    }
  });

  it('monotonically responds to grid fault level, infinite grid and minimum grid fault level', () => {
    const rng = makeRng(8008);
    const busbars = ['MDB', 'SMDB', 'DB'] as const;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);
      const xr = randRange(rng, 5, 15);
      const mvaA = randRange(rng, 100, 700);
      const mvaB = randRange(rng, mvaA + 1, 750);
      const minA = mvaB * randRange(rng, 0.3, 0.9);
      const minB = randRange(rng, minA + 0.5, mvaB);

      const pLowGrid = buildProject({ ...base, grid: { faultMva: mvaA, xr } });
      const pHighGrid = buildProject({ ...base, grid: { faultMva: mvaB, xr } });
      const pNoGrid = buildProject({ ...base, grid: undefined });
      const pLowMin = buildProject({ ...base, grid: { faultMva: mvaB, xr, faultMvaMin: minA } });
      const pHighMin = buildProject({ ...base, grid: { faultMva: mvaB, xr, faultMvaMin: minB } });

      for (const boardId of busbars) {
        const pt = { id: 'F1', boardId };
        const rLow = faultPointResult(pLowGrid, pt);
        const rHigh = faultPointResult(pHighGrid, pt);
        const rNone = faultPointResult(pNoGrid, pt);
        const rLowMin = faultPointResult(pLowMin, pt);
        const rHighMin = faultPointResult(pHighMin, pt);
        const msg = fmtCase(i, `${boardId} grid`, { ...base, xr, mvaA, mvaB, minA, minB });

        for (const r of [rLow, rHigh, rNone, rLowMin, rHighMin]) {
          expect(r.problem, msg).toBeUndefined();
          expect(r.ikMinKa, msg).toBeDefined();
        }
        expectNeverLower(rHigh.ikKa, rLow.ikKa, `${msg} [higher faultMva]`);
        expectNeverLower(rNone.ikKa, rHigh.ikKa, `${msg} [no grid >= grid]`);
        expectNeverHigher(rLowMin.ikMinKa!, rHighMin.ikMinKa!, `${msg} [lower faultMvaMin]`);
        expectRelEq(rLowMin.ikKa, rHighMin.ikKa, `${msg} [faultMvaMin leaves ikKa unchanged]`);
        expectRelEq(rLowMin.ikKa, rHigh.ikKa, `${msg} [faultMvaMin leaves ikKa equal to no-min]`);
      }
    }
  });

  it('keeps minimum fault below maximum fault, peak fault within kappa bounds, and all values finite and positive', () => {
    const rng = makeRng(9009);
    const minPeakRatio = 1.02 * Math.SQRT2;
    const maxPeakRatio = 2 * Math.SQRT2;
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng, { allowFaultMvaMin: true });
      const project = buildProject(input);
      const points = [
        { label: 'MDB', point: { id: 'F1', boardId: 'MDB' } },
        { label: 'SMDB', point: { id: 'F1', boardId: 'SMDB' } },
        { label: 'DB', point: { id: 'F1', boardId: 'DB' } },
        { label: 'C1 far end', point: { id: 'F1', feederId: 'C1' } }
      ];
      for (const p of points) {
        const res = faultPointResult(project, p.point);
        const msg = fmtCase(i, p.label, input);
        expect(res.problem, msg).toBeUndefined();
        expect(Number.isFinite(res.ikKa) && res.ikKa > 0, `${msg} [ikKa=${res.ikKa}]`).toBe(true);
        expect(res.ikMinKa !== undefined && Number.isFinite(res.ikMinKa) && res.ikMinKa > 0, `${msg} [ikMinKa=${res.ikMinKa}]`).toBe(true);
        expect(Number.isFinite(res.ipKa) && res.ipKa > 0, `${msg} [ipKa=${res.ipKa}]`).toBe(true);
        expect(res.ikMinKa! < res.ikKa, `${msg} [ikMinKa=${res.ikMinKa} < ikKa=${res.ikKa}]`).toBe(true);
        expectNeverLower(res.ipKa, minPeakRatio * res.ikKa, `${msg} [ipKa lower bound]`);
        expectNeverHigher(res.ipKa, maxPeakRatio * res.ikKa, `${msg} [ipKa upper bound]`);
      }
    }
  });

  it('increases maximum fault at all busbars when motor contribution is enabled without changing minimum fault', () => {
    const rng = makeRng(10010);
    const busbars = ['MDB', 'SMDB', 'DB'] as const;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowFaultMvaMin: true });
      const motorKw = randRange(rng, 5, 200);
      const withMotorCircuit: NetworkInput = {
        ...base,
        circuit: { ...base.circuit, loadType: 'motor', loadKw: motorKw, powerFactor: 0.85, cores: 4 }
      };
      const pOff = buildProject({ ...withMotorCircuit, motorContribution: false });
      const pOn = buildProject({ ...withMotorCircuit, motorContribution: true });

      for (const boardId of busbars) {
        const pt = { id: 'F1', boardId };
        const rOff = faultPointResult(pOff, pt);
        const rOn = faultPointResult(pOn, pt);
        const msg = fmtCase(i, `${boardId} motor ${motorKw} kW`, withMotorCircuit);
        expect(rOff.problem, msg).toBeUndefined();
        expect(rOn.problem, msg).toBeUndefined();
        expect(rOn.ikKa, msg).toBeGreaterThan(rOff.ikKa);
        expect(rOff.ikMinKa, msg).toBeDefined();
        expect(rOn.ikMinKa, msg).toBeDefined();
        expectRelEq(rOn.ikMinKa!, rOff.ikMinKa!, `${msg} [ikMinKa unchanged]`);
      }
    }
  });

  it('judges circuit breaking capacity against the DB busbar fault and takes the lowest breaker rating on a busbar', () => {
    const rng = makeRng(11011);
    const largeCables = REFERENCE_CABLE_TABLE.filter((c) => c.csaMm2 >= 70);
    const finalCables = REFERENCE_CABLE_TABLE.filter((c) => c.csaMm2 <= 35);
    let adequateFarNotBusbar = 0;
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);
      const incomer1: CableInput = {
        lengthM: randRange(rng, 5, 50),
        csaMm2: pick(rng, largeCables).csaMm2,
        runs: randInt(rng, 1, 4),
        breakerIcuKa: pick(rng, BREAKER_ICUS)
      };
      const incomer2: CableInput = {
        lengthM: randRange(rng, 5, 50),
        csaMm2: pick(rng, largeCables).csaMm2,
        runs: randInt(rng, 1, 4),
        breakerIcuKa: pick(rng, BREAKER_ICUS)
      };
      const circuit: CableInput = {
        lengthM: randRange(rng, 10, 200),
        csaMm2: pick(rng, finalCables).csaMm2,
        runs: randInt(rng, 1, 2),
        breakerIcuKa: pick(rng, BREAKER_ICUS)
      };
      const secondDbCircuit: CableInput = {
        lengthM: randRange(rng, 10, 200),
        csaMm2: pick(rng, finalCables).csaMm2,
        runs: randInt(rng, 1, 2),
        breakerIcuKa: pick(rng, BREAKER_ICUS)
      };
      const input: NetworkInput = { ...base, incomer1, incomer2, circuit, secondDbCircuit };
      const project = buildProject(input);

      const dbRes = faultPointResult(project, { id: 'F1', boardId: 'DB' });
      const farRes = faultPointResult(project, { id: 'F1', feederId: 'C1' });
      const msg = fmtCase(i, 'breaking capacity', input);
      expect(dbRes.problem, msg).toBeUndefined();
      expect(farRes.problem, msg).toBeUndefined();

      const c1Icu = input.circuit.breakerIcuKa;
      const c2Icu = secondDbCircuit.breakerIcuKa;
      expect(farRes.icuKa, `${msg} [C1 icuKa]`).toBe(c1Icu);
      expect(farRes.icuOk, `${msg} [C1 icuOk vs DB busbar]`).toBe(c1Icu >= dbRes.ikKa - 1e-6);

      const expectedBusIcu = Math.min(c1Icu, c2Icu);
      expect(dbRes.icuKa, `${msg} [DB icuKa]`).toBe(expectedBusIcu);
      expect(dbRes.icuOk, `${msg} [DB icuOk]`).toBe(expectedBusIcu >= dbRes.ikKa - 1e-6);

      if (c1Icu >= farRes.ikKa && c1Icu < dbRes.ikKa - 1e-6) {
        adequateFarNotBusbar++;
        expect(farRes.icuOk, `${msg} [adequate far-end only must fail icuOk]`).toBe(false);
      }
    }
    expect(adequateFarNotBusbar, `only ${adequateFarNotBusbar} cases had breaker adequate for far end but not DB busbar`).toBeGreaterThanOrEqual(20);
  });
});
