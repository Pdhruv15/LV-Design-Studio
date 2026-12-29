import { describe, expect, it } from 'vitest';
import { REFERENCE_CABLE_TABLE } from './cableTable';
import { earthLoopPath, evaluateEarthing } from './earthing';
import type { Board, BreakerType, Feeder, GridSource, Project } from '../types';

type Status = 'ok' | 'warn' | 'bad';

const CASES = 500;
const REL_TOL = 1e-9;
const SQRT3 = Math.sqrt(3);
const C_MIN = 0.95;
const K_CU_XLPE = 143;

const INCOMER_CSAS = REFERENCE_CABLE_TABLE.filter((c) => c.csaMm2 >= 16 && c.csaMm2 <= 300).map((c) => c.csaMm2);
const CIRCUIT_CSAS = REFERENCE_CABLE_TABLE.filter((c) => c.csaMm2 >= 1.5 && c.csaMm2 <= 240).map((c) => c.csaMm2);
const ALL_CSAS = REFERENCE_CABLE_TABLE.map((c) => c.csaMm2);
const BREAKER_RATINGS = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630] as const;
const BREAKER_TYPES: readonly BreakerType[] = ['B', 'C', 'D', 'MCCB'];
const BOARD_IDS = ['MDB', 'SMDB', 'DB'] as const;
const RCD_MAS = [30, 100, 300] as const;
const STATUS_RANK: Record<Status, number> = { bad: 0, warn: 1, ok: 2 };

type BoardId = (typeof BOARD_IDS)[number];
type PurposeInput = Feeder['circuitPurpose'];

interface Impedance {
  r: number;
  x: number;
}

interface GridInput {
  faultMva: number;
  xr: number;
  faultMvaMin?: number;
}

interface IncomerInput {
  lengthM: number;
  csaMm2: number;
  runs: number;
}

interface CircuitInput {
  boardId: BoardId;
  lengthM: number;
  csaMm2: number;
  runs: number;
  cores: 2 | 4;
  cpcMm2?: number;
  breakerRatingA: number;
  breakerType: BreakerType;
  breakerImMultiple?: number;
  rcdMa?: number;
  circuitPurpose?: PurposeInput;
  feedsBoardId?: string;
}

interface NetworkInput {
  voltageV: number;
  sourceKva?: number;
  sourceImpedancePct?: number;
  grid?: GridInput;
  incomer1?: IncomerInput;
  incomer2: IncomerInput;
  circuit: CircuitInput;
  sensitivityMargin?: number;
  strictFinalDisconnection?: boolean;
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

function randIncomer(rng: () => number): IncomerInput {
  return {
    lengthM: randRange(rng, 5, 80),
    csaMm2: pick(rng, INCOMER_CSAS),
    runs: randInt(rng, 1, 3)
  };
}

function randCircuit(rng: () => number, opts: { allowRcd?: boolean; allowPurpose?: boolean } = {}): CircuitInput {
  const csaMm2 = pick(rng, CIRCUIT_CSAS);
  const runs = csaMm2 >= 50 ? randInt(rng, 1, 3) : 1;
  const breakerType = pick(rng, BREAKER_TYPES);
  const breakerImMultiple = breakerType === 'MCCB' && rng() < 0.5 ? randRange(rng, 5, 12) : undefined;
  const cpcMm2 = rng() < 1 / 3 ? pick(rng, ALL_CSAS) : undefined;
  const rcdMa = opts.allowRcd && rng() < 0.25 ? pick(rng, RCD_MAS) : undefined;
  const purposeRoll = opts.allowPurpose ? rng() : 0;
  const circuitPurpose: PurposeInput = !opts.allowPurpose
    ? undefined
    : purposeRoll < 0.35
      ? 'fixed'
      : purposeRoll < 0.7
        ? 'sockets'
        : undefined;

  return {
    boardId: pick(rng, BOARD_IDS),
    lengthM: randRange(rng, 1, 250),
    csaMm2,
    runs,
    cores: rng() < 0.5 ? 2 : 4,
    ...(cpcMm2 !== undefined ? { cpcMm2 } : {}),
    breakerRatingA: pick(rng, BREAKER_RATINGS),
    breakerType,
    ...(breakerImMultiple !== undefined ? { breakerImMultiple } : {}),
    ...(rcdMa !== undefined ? { rcdMa } : {}),
    ...(circuitPurpose !== undefined ? { circuitPurpose } : {})
  };
}

function randSensitivityMargin(rng: () => number): number | undefined {
  const r = rng();
  if (r < 1 / 3) return undefined;
  if (r < 2 / 3) return randRange(rng, 0.2, 1.0);
  return randRange(rng, 1.05, 2.0);
}

function randNetwork(rng: () => number, opts: { allowRcd?: boolean; allowPurpose?: boolean; allowMargin?: boolean } = {}): NetworkInput {
  const hasGrid = rng() < 0.5;
  let grid: GridInput | undefined;
  if (hasGrid) {
    const faultMva = randRange(rng, 100, 750);
    const xr = randRange(rng, 5, 15);
    const faultMvaMin = rng() < 0.5 ? faultMva * randRange(rng, 0.3, 1) : undefined;
    grid = { faultMva, xr, ...(faultMvaMin !== undefined ? { faultMvaMin } : {}) };
  }
  const sensitivityMargin = opts.allowMargin ? randSensitivityMargin(rng) : undefined;
  return {
    voltageV: randRange(rng, 380, 415),
    sourceKva: randRange(rng, 500, 2500),
    sourceImpedancePct: randRange(rng, 4, 7),
    grid,
    incomer1: randIncomer(rng),
    incomer2: randIncomer(rng),
    circuit: randCircuit(rng, { allowRcd: opts.allowRcd, allowPurpose: opts.allowPurpose }),
    ...(sensitivityMargin !== undefined ? { sensitivityMargin } : {})
  };
}

// Fresh project object per case/variation so per-project caches never leak.
function buildProject(input: NetworkInput): { project: Project; circuit: Feeder } {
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
      ...(input.sourceKva !== undefined ? { sourceKva: input.sourceKva } : {}),
      ...(input.sourceImpedancePct !== undefined ? { sourceImpedancePct: input.sourceImpedancePct } : {}),
      ...(input.grid ? { gridSourceId: 'G1' } : {})
    },
    { id: 'SMDB', name: 'SMDB', upstreamId: 'MDB' },
    { id: 'DB', name: 'DB', upstreamId: 'SMDB' }
  ];

  if (input.circuit.feedsBoardId) {
    boards.push({ id: input.circuit.feedsBoardId, name: input.circuit.feedsBoardId, upstreamId: input.circuit.boardId });
  }

  const feeders: Feeder[] = [];
  if (input.incomer1) {
    feeders.push({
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
      breakerIcuKa: 36
    });
  }
  feeders.push({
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
    breakerIcuKa: 36
  });

  const circuit: Feeder = {
    id: 'C1',
    boardId: input.circuit.boardId,
    name: 'Circuit 1',
    ...(input.circuit.feedsBoardId ? { feedsBoardId: input.circuit.feedsBoardId } : {}),
    loadKw: 10,
    demandFactor: 1,
    powerFactor: 0.9,
    lengthM: input.circuit.lengthM,
    cableCsaMm2: input.circuit.csaMm2,
    cores: input.circuit.cores,
    parallel: input.circuit.runs,
    ...(input.circuit.cpcMm2 !== undefined ? { cpcMm2: input.circuit.cpcMm2 } : {}),
    breakerRatingA: input.circuit.breakerRatingA,
    breakerType: input.circuit.breakerType,
    ...(input.circuit.breakerImMultiple !== undefined ? { breakerImMultiple: input.circuit.breakerImMultiple } : {}),
    breakerIcuKa: 36,
    ...(input.circuit.rcdMa !== undefined ? { rcdMa: input.circuit.rcdMa } : {}),
    ...(input.circuit.circuitPurpose !== undefined ? { circuitPurpose: input.circuit.circuitPurpose } : {})
  };
  feeders.push(circuit);

  const project: Project = {
    name: 'EarthingRuleTest',
    voltageV: input.voltageV,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    updatedAt: '',
    ...(input.sensitivityMargin !== undefined ? { sensitivityMargin: input.sensitivityMargin } : {}),
    ...(input.strictFinalDisconnection !== undefined ? { strictFinalDisconnection: input.strictFinalDisconnection } : {}),
    gridSources,
    boards,
    feeders
  };
  return { project, circuit };
}

// Independent earthing calculations using only R20 and X from REFERENCE_CABLE_TABLE.
const CABLE_BY_CSA = new Map(REFERENCE_CABLE_TABLE.map((c) => [c.csaMm2, c]));

function indepDefaultCpc(phaseMm2: number): number {
  if (phaseMm2 <= 16) return phaseMm2;
  if (phaseMm2 <= 35) return 16;
  const found = REFERENCE_CABLE_TABLE.find((c) => c.csaMm2 >= phaseMm2 / 2);
  if (!found) throw new Error(`No CPC table size for phase ${phaseMm2}`);
  return found.csaMm2;
}

function splitByXr(z: number, xr: number): Impedance {
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

function addZ(a: Impedance, b: Impedance): Impedance {
  return { r: a.r + b.r, x: a.x + b.x };
}

function indepCableLoop(csaMm2: number, cpcMm2: number | undefined, lengthM: number, runs: number): Impedance {
  const phase = CABLE_BY_CSA.get(csaMm2);
  const cpcSize = cpcMm2 ?? indepDefaultCpc(csaMm2);
  const cpc = CABLE_BY_CSA.get(cpcSize);
  if (!phase || !cpc) throw new Error(`Unknown cable CSA: phase=${csaMm2}, cpc=${cpcSize}`);
  const km = lengthM / 1000;
  return {
    r: (1.2 * (phase.rOhmPerKm20C + cpc.rOhmPerKm20C) * km) / runs,
    x: (phase.xOhmPerKm * km) / runs
  };
}

function indepGridMinZ(input: NetworkInput): Impedance {
  if (!input.grid) return { r: 0, x: 0 };
  const cFactor = input.grid.faultMvaMin !== undefined ? 1.0 : 1.1;
  const mva = input.grid.faultMvaMin ?? input.grid.faultMva;
  const z = (cFactor * input.voltageV * input.voltageV) / (mva * 1e6);
  return splitByXr(z, input.grid.xr);
}

function indepSourceZ(input: NetworkInput): Impedance {
  if (input.sourceKva === undefined || input.sourceImpedancePct === undefined) {
    throw new Error('Source data required for independent loop calculation');
  }
  const zTxMag = (input.voltageV * input.voltageV * (input.sourceImpedancePct / 100)) / (input.sourceKva * 1000);
  const zTx = splitByXr(zTxMag, 5);
  const zGrid = indepGridMinZ(input);
  return {
    r: zTx.r + (2 / 3) * zGrid.r,
    x: zTx.x + (2 / 3) * zGrid.x
  };
}

function indepZeZ(input: NetworkInput, boardId: BoardId): Impedance {
  let z = indepSourceZ(input);
  if (boardId === 'MDB') return z;
  if (!input.incomer1) throw new Error('Incomer 1 required');
  z = addZ(z, indepCableLoop(input.incomer1.csaMm2, undefined, input.incomer1.lengthM, input.incomer1.runs));
  if (boardId === 'SMDB') return z;
  return addZ(z, indepCableLoop(input.incomer2.csaMm2, undefined, input.incomer2.lengthM, input.incomer2.runs));
}

function indepMargin(input: NetworkInput): number {
  return input.sensitivityMargin !== undefined && input.sensitivityMargin > 1 ? input.sensitivityMargin : 1;
}

function indepTripA(c: CircuitInput): number {
  let breakerIa: number;
  if (c.breakerType === 'B') breakerIa = 5 * c.breakerRatingA;
  else if (c.breakerType === 'C') breakerIa = 10 * c.breakerRatingA;
  else if (c.breakerType === 'D') breakerIa = 20 * c.breakerRatingA;
  else breakerIa = (c.breakerImMultiple ?? 10) * c.breakerRatingA;
  return c.rcdMa !== undefined ? Math.min(breakerIa, (5 * c.rcdMa) / 1000) : breakerIa;
}

function indepRequiredS(input: NetworkInput): number {
  const c = input.circuit;
  if (c.feedsBoardId) return 5;
  if (input.strictFinalDisconnection && c.breakerRatingA <= 63) return 0.4;
  const limit = c.circuitPurpose === 'fixed' ? 32 : 63;
  return c.breakerRatingA <= limit ? 0.4 : 5;
}

function indepEarthing(input: NetworkInput) {
  const u0 = input.voltageV / SQRT3;
  const ze = indepZeZ(input, input.circuit.boardId);
  const cable = indepCableLoop(input.circuit.csaMm2, input.circuit.cpcMm2, input.circuit.lengthM, input.circuit.runs);
  const zs = addZ(ze, cable);
  const zeOhm = Math.hypot(ze.r, ze.x);
  const zsOhm = Math.hypot(zs.r, zs.x);
  const faultA = (C_MIN * u0) / zsOhm;
  const tripA = indepTripA(input.circuit);
  const margin = indepMargin(input);
  const maxZsOhm = (C_MIN * u0) / (margin * tripA);
  const requiredS = indepRequiredS(input);
  const cpcMm2 = input.circuit.cpcMm2 ?? indepDefaultCpc(input.circuit.csaMm2);
  return { u0, zeOhm, zsOhm, faultA, tripA, margin, maxZsOhm, requiredS, cpcMm2 };
}

function fmtCase(caseNo: number, label: string, input: unknown): string {
  return `case #${caseNo} (${label}) inputs=${JSON.stringify(input)}`;
}

function nearRel(a: number, b: number): boolean {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-15);
  return Math.abs(a - b) <= REL_TOL * scale;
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

describe('earthing calculation rules', () => {
  it('matches independent loop impedances and earth fault current at all three board levels', () => {
    const rng = makeRng(101);
    const seenBoards = new Set<BoardId>();
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng);
      const { project, circuit } = buildProject(input);
      const indep = indepEarthing(input);
      const path = earthLoopPath(project, circuit.boardId);
      const res = evaluateEarthing(project, circuit);
      const msg = fmtCase(i, `board=${circuit.boardId}`, input);

      seenBoards.add(input.circuit.boardId);
      expect(path.missing, msg).toBeUndefined();
      expect(res.sourceMissing, msg).toBeUndefined();
      expect(res.lengthMissing, msg).toBeUndefined();
      expectRelEq(Math.hypot(path.z.r, path.z.x), indep.zeOhm, `${msg} [earthLoopPath]`);
      expectRelEq(res.zeOhm, indep.zeOhm, `${msg} [zeOhm]`);
      expectRelEq(res.zsOhm, indep.zsOhm, `${msg} [zsOhm]`);
      expectRelEq(res.faultA, indep.faultA, `${msg} [faultA]`);
    }
    expect(seenBoards.size).toBe(3);
  });

  it('matches independent trip current and maximum Zs across sensitivity margins', () => {
    const rng = makeRng(202);
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng, { allowRcd: true, allowMargin: true });
      const { project, circuit } = buildProject(input);
      const indep = indepEarthing(input);
      const res = evaluateEarthing(project, circuit);
      const msg = fmtCase(i, `margin=${input.sensitivityMargin}`, input);

      expectRelEq(res.tripA, indep.tripA, `${msg} [tripA]`);
      expectRelEq(res.maxZsOhm, indep.maxZsOhm, `${msg} [maxZsOhm]`);

      if (nearRel(res.faultA, indep.margin * res.tripA) || nearRel(res.zsOhm, res.maxZsOhm)) continue;
      expect(res.faultA >= indep.margin * res.tripA, `${msg} [faultA vs maxZsOhm equivalence]`).toBe(
        res.zsOhm <= res.maxZsOhm
      );
    }
  });

  it('sets the required disconnection time from circuit type, rating, purpose and strict project rule', () => {
    const rng = makeRng(303);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowPurpose: true });
      const isDistribution = rng() < 0.25;
      const strictRoll = rng();
      const strictFinalDisconnection = strictRoll < 1 / 3 ? undefined : strictRoll < 2 / 3 ? false : true;
      const input: NetworkInput = {
        ...base,
        ...(strictFinalDisconnection !== undefined ? { strictFinalDisconnection } : {}),
        circuit: {
          ...base.circuit,
          ...(isDistribution ? { feedsBoardId: 'SUB' } : {})
        }
      };
      const { project, circuit } = buildProject(input);
      const res = evaluateEarthing(project, circuit);
      const expected = indepRequiredS(input);
      const msg = fmtCase(i, 'required disconnection time', input);

      expect(res.requiredS, msg).toBe(expected);
    }
  });

  it('classifies disconnection status from fault current, margin, rating and required time', () => {
    const rng = makeRng(404);
    const counts: Record<Status, number> = { ok: 0, warn: 0, bad: 0 };
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowRcd: true, allowPurpose: true, allowMargin: true });
      const strictFinalDisconnection = rng() < 0.25 ? true : undefined;
      const input: NetworkInput = {
        ...base,
        ...(strictFinalDisconnection !== undefined ? { strictFinalDisconnection } : {})
      };
      const { project, circuit } = buildProject(input);
      const indep = indepEarthing(input);
      const res = evaluateEarthing(project, circuit);
      const msg = fmtCase(i, 'disconnection status', input);

      if (nearRel(indep.faultA, indep.margin * indep.tripA) || nearRel(indep.faultA, input.circuit.breakerRatingA)) {
        continue;
      }

      const trips = indep.faultA >= indep.margin * indep.tripA;
      const aboveRating = indep.faultA > input.circuit.breakerRatingA;
      let expected: Status;
      if (!aboveRating) expected = 'bad';
      else if (trips) expected = 'ok';
      else expected = indep.requiredS === 0.4 ? 'bad' : 'warn';

      expect(res.disconnection, msg).toBe(expected);
      counts[res.disconnection]++;
    }
    expect(counts.ok, `disconnection ok count=${counts.ok}`).toBeGreaterThanOrEqual(30);
    expect(counts.warn, `disconnection warn count=${counts.warn}`).toBeGreaterThanOrEqual(30);
    expect(counts.bad, `disconnection bad count=${counts.bad}`).toBeGreaterThanOrEqual(30);
  });

  it('never reports overall ok status unless independent fault trips at the margin and one CPC meets adiabatic size', () => {
    const rng = makeRng(505);
    let checked = 0;
    for (let i = 1; i <= CASES; i++) {
      const input = randNetwork(rng, { allowRcd: true, allowPurpose: true, allowMargin: true });
      const { project, circuit } = buildProject(input);
      const indep = indepEarthing(input);
      const res = evaluateEarthing(project, circuit);
      if (res.status !== 'ok') continue;

      const trips = indep.faultA >= indep.margin * indep.tripA;
      const t = trips ? 0.1 : indep.requiredS;
      const minOneCpcMm2 = (indep.faultA * Math.sqrt(t)) / K_CU_XLPE;

      if (nearRel(indep.faultA, indep.margin * indep.tripA) || nearRel(indep.cpcMm2, minOneCpcMm2)) continue;

      checked++;
      const msg = fmtCase(i, 'overall ok invariant', input);
      expect(indep.faultA >= indep.margin * indep.tripA, `${msg} [If=${indep.faultA} < margin*Ia=${indep.margin * indep.tripA}]`).toBe(true);
      expect(indep.cpcMm2 >= minOneCpcMm2, `${msg} [cpc=${indep.cpcMm2} < min=${minOneCpcMm2}]`).toBe(true);
    }
    expect(checked, `overall ok checked count=${checked}`).toBeGreaterThanOrEqual(50);
  });

  it('computes protective conductor adiabatic sizes and classifies single-run and shared-run thermal status', () => {
    const rng = makeRng(606);
    const counts: Record<Status, number> = { ok: 0, warn: 0, bad: 0 };
    for (let i = 1; i <= CASES * 2; i++) {
      const input = randNetwork(rng, { allowPurpose: true, allowMargin: true });
      const { project, circuit } = buildProject(input);
      const indep = indepEarthing(input);
      const res = evaluateEarthing(project, circuit);
      const msg = fmtCase(i, `runs=${input.circuit.runs}`, input);

      if (nearRel(indep.faultA, indep.margin * indep.tripA)) continue;

      const t = indep.faultA >= indep.margin * indep.tripA ? 0.1 : indep.requiredS;
      const expectedWhole = (indep.faultA * Math.sqrt(t)) / K_CU_XLPE;
      const expectedMin = ((indep.faultA / input.circuit.runs) * Math.sqrt(t)) / K_CU_XLPE;

      expectRelEq(res.adiabaticWholeMm2, expectedWhole, `${msg} [adiabaticWholeMm2]`);
      expectRelEq(res.adiabaticMinMm2, expectedMin, `${msg} [adiabaticMinMm2]`);

      if (nearRel(indep.cpcMm2, expectedWhole) || nearRel(indep.cpcMm2, expectedMin)) continue;

      const expectedStatus: Status =
        indep.cpcMm2 >= expectedWhole ? 'ok' : indep.cpcMm2 >= expectedMin ? 'warn' : 'bad';
      expect(res.adiabatic, msg).toBe(expectedStatus);
      if (res.adiabatic === 'warn') {
        expect(input.circuit.runs, `${msg} [warn only with 2 or 3 runs]`).toBeGreaterThanOrEqual(2);
      }
      counts[res.adiabatic]++;
    }
    expect(counts.ok, `adiabatic ok count=${counts.ok}`).toBeGreaterThanOrEqual(20);
    expect(counts.warn, `adiabatic warn count=${counts.warn}`).toBeGreaterThanOrEqual(20);
    expect(counts.bad, `adiabatic bad count=${counts.bad}`).toBeGreaterThanOrEqual(20);
  });

  it('keeps loop impedance and fault current unchanged and never worsens trip current or disconnection with a circuit RCD', () => {
    const rng = makeRng(707);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowPurpose: true, allowMargin: true });
      const baseInput: NetworkInput = {
        ...base,
        circuit: { ...base.circuit, rcdMa: undefined }
      };
      const baseBuilt = buildProject(baseInput);
      const baseRes = evaluateEarthing(baseBuilt.project, baseBuilt.circuit);

      for (const rcdMa of RCD_MAS) {
        const rcdInput: NetworkInput = {
          ...baseInput,
          circuit: { ...baseInput.circuit, rcdMa }
        };
        const rcdBuilt = buildProject(rcdInput);
        const rcdRes = evaluateEarthing(rcdBuilt.project, rcdBuilt.circuit);
        const msg = fmtCase(i, `rcdMa=${rcdMa}`, rcdInput);

        expectRelEq(rcdRes.zsOhm, baseRes.zsOhm, `${msg} [zsOhm]`);
        expectRelEq(rcdRes.faultA, baseRes.faultA, `${msg} [faultA]`);
        expectNeverHigher(rcdRes.tripA, baseRes.tripA, `${msg} [tripA]`);
        expect(STATUS_RANK[rcdRes.disconnection], `${msg} [disconnection ${baseRes.disconnection} -> ${rcdRes.disconnection}]`)
          .toBeGreaterThanOrEqual(STATUS_RANK[baseRes.disconnection]);
      }
    }
  });

  it('responds monotonically to cable length, phase size, protective conductor size, parallel runs and board level', () => {
    const rng = makeRng(808);
    const largePhaseSizes = CIRCUIT_CSAS.filter((s) => s >= 50);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);

      // Longer cable never lowers zsOhm or raises faultA.
      const lenA = randRange(rng, 1, 240);
      const lenB = randRange(rng, lenA + 1, 250);
      const shortBuilt = buildProject({ ...base, circuit: { ...base.circuit, lengthM: lenA } });
      const longBuilt = buildProject({ ...base, circuit: { ...base.circuit, lengthM: lenB } });
      const shortRes = evaluateEarthing(shortBuilt.project, shortBuilt.circuit);
      const longRes = evaluateEarthing(longBuilt.project, longBuilt.circuit);
      const lenMsg = fmtCase(i, `length ${lenA} -> ${lenB}`, base);
      expectNeverLower(longRes.zsOhm, shortRes.zsOhm, `${lenMsg} [zsOhm]`);
      expectNeverHigher(longRes.faultA, shortRes.faultA, `${lenMsg} [faultA]`);

      // Smaller phase size (with typed equal CPC) never lowers zsOhm or raises faultA.
      const phaseIdx = randInt(rng, 0, CIRCUIT_CSAS.length - 2);
      const smallPhase = CIRCUIT_CSAS[phaseIdx];
      const largePhase = CIRCUIT_CSAS[phaseIdx + 1];
      const fixedCpc = pick(rng, ALL_CSAS);
      const smallPhaseBuilt = buildProject({ ...base, circuit: { ...base.circuit, csaMm2: smallPhase, cpcMm2: fixedCpc, runs: 1 } });
      const largePhaseBuilt = buildProject({ ...base, circuit: { ...base.circuit, csaMm2: largePhase, cpcMm2: fixedCpc, runs: 1 } });
      const smallPhaseRes = evaluateEarthing(smallPhaseBuilt.project, smallPhaseBuilt.circuit);
      const largePhaseRes = evaluateEarthing(largePhaseBuilt.project, largePhaseBuilt.circuit);
      const phaseMsg = fmtCase(i, `phase ${largePhase} -> ${smallPhase}, cpc=${fixedCpc}`, base);
      expectNeverLower(smallPhaseRes.zsOhm, largePhaseRes.zsOhm, `${phaseMsg} [zsOhm]`);
      expectNeverHigher(smallPhaseRes.faultA, largePhaseRes.faultA, `${phaseMsg} [faultA]`);

      // Larger protective conductor never raises zsOhm.
      const cpcIdx = randInt(rng, 0, ALL_CSAS.length - 2);
      const smallCpc = ALL_CSAS[cpcIdx];
      const largeCpc = ALL_CSAS[cpcIdx + 1];
      const smallCpcBuilt = buildProject({ ...base, circuit: { ...base.circuit, cpcMm2: smallCpc } });
      const largeCpcBuilt = buildProject({ ...base, circuit: { ...base.circuit, cpcMm2: largeCpc } });
      const smallCpcRes = evaluateEarthing(smallCpcBuilt.project, smallCpcBuilt.circuit);
      const largeCpcRes = evaluateEarthing(largeCpcBuilt.project, largeCpcBuilt.circuit);
      const cpcMsg = fmtCase(i, `cpc ${smallCpc} -> ${largeCpc}`, base);
      expectNeverHigher(largeCpcRes.zsOhm, smallCpcRes.zsOhm, `${cpcMsg} [zsOhm]`);

      // One more parallel run never raises zsOhm.
      const parallelCsa = pick(rng, largePhaseSizes);
      const runs = randInt(rng, 1, 2);
      const fewerBuilt = buildProject({ ...base, circuit: { ...base.circuit, csaMm2: parallelCsa, runs } });
      const moreBuilt = buildProject({ ...base, circuit: { ...base.circuit, csaMm2: parallelCsa, runs: runs + 1 } });
      const fewerRes = evaluateEarthing(fewerBuilt.project, fewerBuilt.circuit);
      const moreRes = evaluateEarthing(moreBuilt.project, moreBuilt.circuit);
      const runsMsg = fmtCase(i, `runs ${runs} -> ${runs + 1}`, base);
      expectNeverHigher(moreRes.zsOhm, fewerRes.zsOhm, `${runsMsg} [zsOhm]`);

      // Moving the circuit from MDB to SMDB to DB never lowers zsOhm.
      const mdbBuilt = buildProject({ ...base, circuit: { ...base.circuit, boardId: 'MDB' } });
      const smdbBuilt = buildProject({ ...base, circuit: { ...base.circuit, boardId: 'SMDB' } });
      const dbBuilt = buildProject({ ...base, circuit: { ...base.circuit, boardId: 'DB' } });
      const mdbRes = evaluateEarthing(mdbBuilt.project, mdbBuilt.circuit);
      const smdbRes = evaluateEarthing(smdbBuilt.project, smdbBuilt.circuit);
      const dbRes = evaluateEarthing(dbBuilt.project, dbBuilt.circuit);
      const levelMsg = fmtCase(i, 'MDB -> SMDB -> DB', base);
      expectNeverLower(smdbRes.zsOhm, mdbRes.zsOhm, `${levelMsg} [SMDB >= MDB]`);
      expectNeverLower(dbRes.zsOhm, smdbRes.zsOhm, `${levelMsg} [DB >= SMDB]`);
    }
  });

  it('never lowers Ze when a grid fault level is given or lowered', () => {
    const rng = makeRng(909);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng);
      const xr = randRange(rng, 5, 15);
      const mvaHigh = randRange(rng, 150, 750);
      const mvaLow = randRange(rng, 50, mvaHigh - 1);
      const minHigh = mvaHigh * randRange(rng, 0.5, 1.0);
      const minLow = randRange(rng, mvaHigh * 0.2, minHigh - 0.5);

      const noneBuilt = buildProject({ ...base, grid: undefined });
      const highBuilt = buildProject({ ...base, grid: { faultMva: mvaHigh, xr } });
      const lowBuilt = buildProject({ ...base, grid: { faultMva: mvaLow, xr } });
      const minHighBuilt = buildProject({ ...base, grid: { faultMva: mvaHigh, xr, faultMvaMin: minHigh } });
      const minLowBuilt = buildProject({ ...base, grid: { faultMva: mvaHigh, xr, faultMvaMin: minLow } });

      const noneRes = evaluateEarthing(noneBuilt.project, noneBuilt.circuit);
      const highRes = evaluateEarthing(highBuilt.project, highBuilt.circuit);
      const lowRes = evaluateEarthing(lowBuilt.project, lowBuilt.circuit);
      const minHighRes = evaluateEarthing(minHighBuilt.project, minHighBuilt.circuit);
      const minLowRes = evaluateEarthing(minLowBuilt.project, minLowBuilt.circuit);
      const msg = fmtCase(i, `grid mva=${mvaHigh}->${mvaLow}, min=${minHigh}->${minLow}`, base);

      expectNeverLower(highRes.zeOhm, noneRes.zeOhm, `${msg} [grid >= none]`);
      expectNeverLower(lowRes.zeOhm, highRes.zeOhm, `${msg} [lower faultMva >= higher]`);
      expectNeverLower(minLowRes.zeOhm, minHighRes.zeOhm, `${msg} [lower faultMvaMin >= higher]`);
    }
  });

  it('flags missing source data and never passes when MDB transformer kVA or SMDB incomer is absent', () => {
    const rng = makeRng(1010);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowRcd: true, allowPurpose: true });

      // MDB transformer kVA removed (nothing else given).
      const noTxInput: NetworkInput = {
        ...base,
        sourceKva: undefined,
        grid: undefined
      };
      const noTxBuilt = buildProject(noTxInput);
      const noTxPath = earthLoopPath(noTxBuilt.project, noTxBuilt.circuit.boardId);
      const noTxRes = evaluateEarthing(noTxBuilt.project, noTxBuilt.circuit);
      const noTxMsg = fmtCase(i, 'no MDB sourceKva', noTxInput);

      expect(noTxPath.missing, noTxMsg).toBeTruthy();
      expect(noTxRes.sourceMissing, noTxMsg).toBeTruthy();
      expect(noTxRes.disconnection, `${noTxMsg} [disconnection]`).not.toBe('ok');
      expect(noTxRes.adiabatic, `${noTxMsg} [adiabatic]`).not.toBe('ok');
      expect(noTxRes.status, `${noTxMsg} [status]`).not.toBe('ok');

      // SMDB incomer feeder removed, circuit on SMDB or DB.
      const boardId: BoardId = rng() < 0.5 ? 'SMDB' : 'DB';
      const noIncInput: NetworkInput = {
        ...base,
        incomer1: undefined,
        circuit: { ...base.circuit, boardId }
      };
      const noIncBuilt = buildProject(noIncInput);
      const noIncPath = earthLoopPath(noIncBuilt.project, boardId);
      const noIncRes = evaluateEarthing(noIncBuilt.project, noIncBuilt.circuit);
      const noIncMsg = fmtCase(i, `no SMDB incomer, board=${boardId}`, noIncInput);

      expect(noIncPath.missing, noIncMsg).toBeTruthy();
      expect(noIncRes.sourceMissing, noIncMsg).toBeTruthy();
      expect(noIncRes.disconnection, `${noIncMsg} [disconnection]`).not.toBe('ok');
      expect(noIncRes.adiabatic, `${noIncMsg} [adiabatic]`).not.toBe('ok');
      expect(noIncRes.status, `${noIncMsg} [status]`).not.toBe('ok');
    }
  });

  it('flags lengthMissing and bad status for negative or NaN circuit lengths', () => {
    const rng = makeRng(1111);
    for (let i = 1; i <= CASES; i++) {
      const base = randNetwork(rng, { allowRcd: true, allowPurpose: true });
      const badLength = rng() < 0.5 ? -randRange(rng, 0.001, 250) : NaN;
      const input: NetworkInput = {
        ...base,
        circuit: { ...base.circuit, lengthM: badLength }
      };
      const { project, circuit } = buildProject(input);
      const res = evaluateEarthing(project, circuit);
      const msg = fmtCase(i, `lengthM=${badLength}`, input);

      expect(res.lengthMissing, `${msg} [lengthMissing]`).toBe(true);
      expect(res.disconnection, `${msg} [disconnection]`).toBe('bad');
      expect(res.adiabatic, `${msg} [adiabatic]`).toBe('bad');
      expect(res.status, `${msg} [status]`).toBe('bad');
    }
  });
});
