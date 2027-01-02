import { describe, expect, it } from 'vitest';
import {
  BUSWAY_R_OPERATING_FACTOR,
  TAPOFF_A,
  TYPICAL_BUSBAR_DATA,
  busbarTypeFrom,
  riserVd,
  sizeRiser,
  type BusMaterial,
  type BusRiser,
  type BusbarData,
  type BusbarType,
  type RiserFloor
} from './busbar';
import { buswayTapOf } from './busway';
import { busductLoop, busductZ } from './busduct';
import { busbarIcwCheck } from './busbarIcw';
import { evaluateFeeder, evaluateProject } from './electrical';
import { STANDARD_BREAKER_A } from './sizing';
import { getCable } from './cableTable';
import { findFloor, floorList, type LevelRef } from '../model/levels';
import type { Board, BuildingInfo, BuildingLevel, Feeder, Project } from '../types';

const CASES = 500;
const MIN_CHECKED = 200;
const SQRT3 = Math.sqrt(3);
const REL_TOL = 1e-9;
const LIMIT_MARGIN = 1e-6;
const C_MAX = 1.05;
const K_THETA_MIN = 1.24;
const DEFAULT_TX_XR = 5;

const CSA_LIST = [4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300] as const;
const TAP_CSA_LIST = [16, 25, 35, 50, 70, 95, 120, 150, 185, 240] as const;
const EARTH_CSA_LIST = [25, 35, 50, 70, 95, 120, 150] as const;
const TX_KVAS = [315, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150] as const;
const DIVERSITY_RULES: (BusRiser['diversityRule'])[] = [undefined, 'forms', 'iec'];
const MATERIALS: BusMaterial[] = ['cu', 'al'];

// Seeded PRNG (mulberry32).
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randRange = (rng: () => number, min: number, max: number): number => min + rng() * (max - min);
const randInt = (rng: () => number, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));
const pick = <T,>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)];
const round2 = (n: number): number => Math.round(n * 100) / 100;

function shuffle<T>(rng: () => number, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function isClose(actual: number, expected: number, relTol = REL_TOL, absTol = 1e-12): boolean {
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  return Math.abs(actual - expected) <= Math.max(absTol, relTol * Math.max(Math.abs(actual), Math.abs(expected)));
}

function assertClose(actual: number, expected: number, label: string, relTol = REL_TOL, absTol = 1e-12): void {
  if (!isClose(actual, expected, relTol, absTol)) {
    expect.fail(`${label}: expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`);
  }
}

// Independent formulas (never calling the calculation under test).
const clampPf = (pf?: number): number => Math.min(Math.max(pf ?? 0.9, 0.3), 1);
const indepAmbientFactor = (c: number): number => Math.min(1.1, Math.max(0.6, 1 - Math.max(-10, c - 40) * 0.01));
const indepIecDiv = (n: number): number => (n <= 1 ? 1 : n <= 3 ? 0.9 : n <= 5 ? 0.8 : n <= 9 ? 0.7 : 0.6);
const nextStd = (list: readonly number[], v: number): number | undefined => list.find((x) => x >= v - 1e-9);

interface Z { r: number; x: number }
const addZ = (a: Z, b: Z): Z => ({ r: a.r + b.r, x: a.x + b.x });

function indepTxZ(kva: number, zPct: number, u: number, xr = DEFAULT_TX_XR): Z {
  const z = (u * u * (zPct / 100)) / (kva * 1000);
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

function indepCableZMax(csa: number, lengthM: number, runs = 1): Z {
  const c = getCable(csa);
  const km = lengthM / 1000;
  return { r: (c.rOhmPerKm20C * km) / runs, x: (c.xOhmPerKm * km) / runs };
}

function indepCableROpPerKm(csa: number): number {
  return getCable(csa).rOhmPerKm20C * 1.2;
}

function indepFaultKa(z: Z, u: number): number {
  return (C_MAX * u) / (SQRT3 * Math.hypot(z.r, z.x)) / 1000;
}

function indepCircuitVdPct(kw: number, df: number, pf: number, csa: number, lengthM: number, runs: number, u: number): number {
  const ib = (kw * df * 1000) / (SQRT3 * u * pf);
  const sin = Math.sqrt(Math.max(0, 1 - pf * pf));
  const r = indepCableROpPerKm(csa) / runs;
  const x = getCable(csa).xOhmPerKm / runs;
  return ((SQRT3 * ib * (lengthM / 1000) * (r * pf + x * sin)) / u) * 100;
}

function indepIncomerVdPct(pKw: number, qKvar: number, csa: number, lengthM: number, runs: number, u: number): number {
  const u0 = u / SQRT3;
  const r = indepCableROpPerKm(csa);
  const x = getCable(csa).xOhmPerKm;
  const km = lengthM / 1000;
  const pPh = pKw / 3;
  const qPh = qKvar / 3;
  return ((km * ((r * pPh * 1000) / u0 + (x * qPh * 1000) / u0)) / runs / u0) * 100;
}

// Hand-computed board demand from its 3-phase circuits and optional capacitor.
function indepBoardPQ(board: Board, circuits: Feeder[]): { kw: number; kvar: number; demandKw: number; demandKvar: number } {
  let tcl = 0;
  let sumP = 0;
  let sumQ = 0;
  for (const c of circuits) {
    if (c.loadType === 'capacitor') {
      sumQ -= (c.kvar ?? 0) * c.demandFactor;
      continue;
    }
    tcl += c.loadKw;
    const p = c.loadKw * c.demandFactor;
    const pf = clampPf(c.powerFactor);
    sumP += p;
    sumQ += p * Math.tan(Math.acos(pf));
  }
  const df = board.mdDemandFactor !== undefined
    ? board.mdDemandFactor
    : (tcl > 0 ? Math.round(Math.min(1, sumP / tcl) * 100) / 100 : 1);
  const kw = tcl * df;
  const kvar = sumP > 1e-9 ? kw * (sumQ / sumP) : kw * Math.tan(Math.acos(0.9));
  return { kw, kvar, demandKw: sumP, demandKvar: sumQ };
}

interface FloorSpec {
  floor: RiserFloor;
  count: number;
  kw: number;
  kvar: number;
  mccbA?: number;
  board?: Board;
  incomer?: Feeder;
  circuits: Feeder[];
}

interface RiserCase {
  project: Project;
  riser: BusRiser;
  sourceBoard: Board;
  floorSpecs: FloorSpec[];
  uRiser: number;
  direction: 'up' | 'down' | 'both' | 'one';
  heights: number[]; // per expanded tap-off in original floor order
  ctx: string;
}

interface GenOpts {
  forceMode?: 'typed' | 'boards' | 'mixed';
  forceDirection?: 'up' | 'down' | 'both' | 'one';
  allowCount?: boolean;
  allowCapacitor?: boolean;
  allowMdDf?: boolean;
  maxFloors?: number;
  minFloors?: number;
  kwRange?: [number, number];
  placeholderSource?: boolean;
  busbarData?: BusbarData;
  diversity?: number | 'none' | 'random';
  diversityRule?: BusRiser['diversityRule'] | 'none' | 'random';
  noIntegralPe?: boolean | 'random';
  elementMRange?: [number, number];
  vdLimitPct?: number;
  upstreamDrop?: boolean;
}

function makeBuilding(rng: () => number, belowCount: number, aboveCount: number): { building: BuildingInfo; refs: LevelRef[]; sourceIdx: number } {
  const levels: BuildingLevel[] = [];
  for (let i = belowCount; i >= 1; i--) {
    levels.push({ id: `B${i}`, name: `B${i}`, kind: 'basement', heightM: round2(randRange(rng, 2.8, 4.5)) });
  }
  levels.push({ id: 'GF', name: 'GF', kind: 'ground', heightM: round2(randRange(rng, 3.5, 5.0)) });
  for (let i = 1; i <= aboveCount; i++) {
    levels.push({ id: `L${i}`, name: `L${i}`, kind: 'other', heightM: round2(randRange(rng, 2.8, 5.0)) });
  }
  const building: BuildingInfo = { buildings: [{ id: 'BLD', name: 'Tower', levels }], rooms: [] };
  const refs = floorList(building).map((f) => f.ref);
  return { building, refs, sourceIdx: belowCount };
}

function buildRiserCase(rng: () => number, caseNum: number, opts: GenOpts = {}): RiserCase {
  const minFloors = opts.minFloors ?? 1;
  const maxFloors = opts.maxFloors ?? 12;
  const nFloors = randInt(rng, minFloors, maxFloors);
  const mode = opts.forceMode ?? pick(rng, ['typed', 'boards', 'mixed'] as const);
  const direction = opts.forceDirection ?? pick(rng, ['one', 'up', 'down', 'both'] as const);
  const allowCount = opts.allowCount ?? (direction === 'one');
  const allowCapacitor = opts.allowCapacitor ?? true;
  const allowMdDf = opts.allowMdDf ?? true;
  const [kwMin, kwMax] = opts.kwRange ?? [0, 150];

  const voltageV = round2(randRange(rng, 380, 415));
  const ownV = rng() < 0.35 ? round2(randRange(rng, 380, 415)) : undefined;
  const uRiser = ownV ?? voltageV;
  const ambientC = round2(randRange(rng, 25, 60));
  const material = pick(rng, MATERIALS);
  const feedM = round2(randRange(rng, 0, 60));
  const floorHeightM = round2(randRange(rng, 2.8, 5));
  const offsetFloors = randInt(rng, 0, 4);
  const [elMin, elMax] = opts.elementMRange ?? [1, 5];
  const elementM = round2(randRange(rng, elMin, elMax));

  const diversity = opts.diversity === 'none'
    ? undefined
    : opts.diversity === 'random' || opts.diversity === undefined
      ? (rng() < 0.4 ? round2(randRange(rng, 0.3, 1)) : undefined)
      : opts.diversity;
  const diversityRule = opts.diversityRule === 'none'
    ? undefined
    : opts.diversityRule === 'random' || opts.diversityRule === undefined
      ? pick(rng, DIVERSITY_RULES)
      : opts.diversityRule;
  const noIntegralPe = opts.noIntegralPe === 'random' || opts.noIntegralPe === undefined
    ? (rng() < 0.3 ? true : undefined)
    : (opts.noIntegralPe || undefined);

  let building: BuildingInfo | undefined;
  let sourceLevel: LevelRef | undefined;
  let floorLevelRefs: LevelRef[] = [];

  if (direction !== 'one') {
    const belowNeed = direction === 'down' || direction === 'both' ? nFloors + 2 : 1;
    const aboveNeed = direction === 'up' || direction === 'both' ? nFloors + 2 : 1;
    const b = makeBuilding(rng, belowNeed, aboveNeed);
    building = b.building;
    sourceLevel = b.refs[b.sourceIdx];
    const belowPool = b.refs.slice(0, b.sourceIdx);
    const abovePool = b.refs.slice(b.sourceIdx + 1);
    if (direction === 'up') {
      floorLevelRefs = shuffle(rng, abovePool).slice(0, nFloors);
    } else if (direction === 'down') {
      floorLevelRefs = shuffle(rng, belowPool).slice(0, nFloors);
    } else {
      const nDown = nFloors === 1 ? 1 : randInt(rng, 1, nFloors - 1);
      const nUp = nFloors - nDown;
      const chosenDown = shuffle(rng, belowPool).slice(0, nDown);
      const chosenUp = shuffle(rng, abovePool).slice(0, nUp);
      floorLevelRefs = shuffle(rng, [...chosenDown, ...chosenUp]);
    }
  }

  const boards: Board[] = [];
  const feeders: Feeder[] = [];

  const placeholder = opts.placeholderSource ?? false;
  const txKva = pick(rng, TX_KVAS);
  const txZ = round2(randRange(rng, 4, 8));
  const txXr = round2(randRange(rng, 3, 10));

  let sourceBoard: Board;
  if (opts.upstreamDrop) {
    const mdb: Board = {
      id: 'MDB', name: 'MDB',
      ...(placeholder ? {} : { sourceKva: txKva, sourceImpedancePct: txZ, sourceXr: txXr }),
      ...(ownV !== undefined ? { voltageV: ownV } : {})
    };
    sourceBoard = {
      id: 'SB', name: 'SB', upstreamId: 'MDB',
      ...(sourceLevel ? { level: sourceLevel } : {})
    };
    boards.push(mdb, sourceBoard);
    feeders.push({
      id: 'F_SB', boardId: 'MDB', name: 'To SB', feedsBoardId: 'SB',
      loadKw: 0, demandFactor: 1, powerFactor: 0.9,
      lengthM: round2(randRange(rng, 5, 40)), cableCsaMm2: pick(rng, [120, 150, 185, 240, 300]),
      parallel: randInt(rng, 1, 3), cores: 4, breakerRatingA: 1600, breakerIcuKa: 65
    });
  } else {
    sourceBoard = {
      id: 'MDB', name: 'MDB',
      ...(placeholder ? {} : { sourceKva: txKva, sourceImpedancePct: txZ, sourceXr: txXr }),
      ...(ownV !== undefined ? { voltageV: ownV } : {}),
      ...(sourceLevel ? { level: sourceLevel } : {})
    };
    boards.push(sourceBoard);
  }

  const floorSpecs: FloorSpec[] = [];
  const riserFloors: RiserFloor[] = [];
  let capUsed = false;

  for (let i = 0; i < nFloors; i++) {
    const isBoard = mode === 'boards' ? true : mode === 'typed' ? false : rng() < 0.5;
    const count = allowCount && !isBoard && rng() < 0.35 ? randInt(rng, 1, 6) : 1;
    const ref = floorLevelRefs[i];

    if (isBoard) {
      const dbId = `DB-${i + 1}`;
      const mdDf = allowMdDf && rng() < 0.3 ? round2(randRange(rng, 0.5, 1)) : undefined;
      const db: Board = {
        id: dbId, name: dbId, upstreamId: sourceBoard.id,
        ...(mdDf !== undefined ? { mdDemandFactor: mdDf } : {}),
        ...(ref ? { level: ref } : {})
      };
      boards.push(db);

      const nCirc = randInt(rng, 1, 3);
      const circuits: Feeder[] = [];
      for (let c = 0; c < nCirc; c++) {
        const kw = round2(randRange(rng, Math.max(1, kwMin), Math.max(5, kwMax / nCirc)));
        const df = round2(randRange(rng, 0.2, 1));
        const pf = round2(randRange(rng, 0.65, 1));
        const circ: Feeder = {
          id: `C-${i + 1}-${c + 1}`, boardId: dbId, name: `Load ${i + 1}.${c + 1}`,
          loadKw: kw, demandFactor: df, powerFactor: pf,
          lengthM: round2(randRange(rng, 5, 35)), cableCsaMm2: pick(rng, CSA_LIST),
          cores: 4, breakerRatingA: 100, breakerIcuKa: 25
        };
        circuits.push(circ);
        feeders.push(circ);
      }

      if (allowCapacitor && !capUsed && rng() < 0.25) {
        capUsed = true;
        const cap: Feeder = {
          id: `CAP-${i + 1}`, boardId: dbId, name: `Cap ${i + 1}`,
          loadType: 'capacitor', loadKw: 0, kvar: round2(randRange(rng, 5, 30)),
          demandFactor: 1, powerFactor: 1, lengthM: 5, cableCsaMm2: 16,
          cores: 3, breakerRatingA: 63, breakerIcuKa: 25
        };
        circuits.push(cap);
        feeders.push(cap);
      }

      const pq = indepBoardPQ(db, circuits);
      const estA = (Math.hypot(pq.kw, pq.kvar) * 1000) / (SQRT3 * uRiser);
      const mccbA = nextStd(STANDARD_BREAKER_A, Math.max(32, estA)) ?? 630;
      const incomer: Feeder = {
        id: `INC-${i + 1}`, boardId: sourceBoard.id, name: `To ${dbId}`, feedsBoardId: dbId,
        loadKw: 0, demandFactor: 1, powerFactor: 0.9,
        lengthM: round2(randRange(rng, 2, 15)), cableCsaMm2: pick(rng, TAP_CSA_LIST),
        cores: 4, breakerRatingA: mccbA, breakerIcuKa: 50
      };
      feeders.push(incomer);

      const floor: RiserFloor = { id: `F${i + 1}`, name: `Floor ${i + 1}`, boardId: dbId };
      riserFloors.push(floor);
      floorSpecs.push({ floor, count: 1, kw: pq.kw, kvar: pq.kvar, mccbA, board: db, incomer, circuits });
    } else {
      const kw = round2(randRange(rng, kwMin, kwMax));
      const pf = rng() < 0.2 ? undefined : round2(randRange(rng, 0.5, 1));
      const pfEff = clampPf(pf);
      const kvar = kw * Math.tan(Math.acos(pfEff));
      const floor: RiserFloor = {
        id: ref ? ref.level : `F${i + 1}`,
        name: ref ? ref.level : `Floor ${i + 1}`,
        kw,
        ...(pf !== undefined ? { pf } : {}),
        ...(count > 1 ? { count } : {})
      };
      riserFloors.push(floor);
      floorSpecs.push({ floor, count, kw, kvar, circuits: [] });
    }
  }

  const riser: BusRiser = {
    id: 'R1', name: 'Riser 1', sourceBoardId: sourceBoard.id, material,
    feedM, floorHeightM, offsetFloors, elementM, elbows: 2,
    ...(diversity !== undefined ? { diversity } : {}),
    ...(diversityRule !== undefined ? { diversityRule } : {}),
    ambientC,
    ...(noIntegralPe ? { noIntegralPe: true } : {}),
    ...(direction === 'one' ? { floorHeights: 'one' as const } : {}),
    floors: riserFloors
  };

  const earthCsa = pick(rng, EARTH_CSA_LIST);
  const project: Project = {
    name: `Case ${caseNum}`, voltageV, frequencyHz: 50, ambientC: 40,
    vdLimitPct: opts.vdLimitPct ?? round2(randRange(rng, 2, 6)),
    updatedAt: '',
    boards, feeders,
    busRisers: [riser],
    ...(opts.busbarData ? { busbarData: opts.busbarData } : {}),
    ...(building ? { building } : {}),
    ...(noIntegralPe ? { earthingPlan: { riserTape: `1C ${earthCsa} mm² G/Y` } } : {})
  };

  // Compute expected heights per expanded tap-off in original floor order.
  const heights: number[] = [];
  if (direction === 'one') {
    let lvl = offsetFloors;
    for (const s of floorSpecs) {
      for (let k = 0; k < s.count; k++) heights.push(lvl++ * floorHeightM);
    }
  } else {
    const baseElev = findFloor(building, sourceLevel)?.elevationM ?? 0;
    for (let i = 0; i < floorSpecs.length; i++) {
      const e = findFloor(building, floorLevelRefs[i])!.elevationM;
      heights.push(e - baseElev);
    }
  }

  const ctx = `case=${caseNum} mode=${mode} dir=${direction} floors=${nFloors} mat=${material} U=${uRiser} amb=${ambientC} feedM=${feedM} div=${diversity ?? diversityRule ?? 'auto'}`;
  return { project, riser, sourceBoard, floorSpecs, uRiser, direction, heights, ctx };
}

// Compute expected diversity from inputs alone.
function indepRiserDiv(rc: RiserCase): { value: number; rule: 'typed' | 'forms' | 'iec' } {
  const tapOffs = rc.floorSpecs.reduce((s, f) => s + f.count, 0);
  const allBoards = rc.floorSpecs.length > 0 && rc.floorSpecs.every((f) => !!f.board);
  if (rc.riser.diversity !== undefined) return { value: rc.riser.diversity, rule: 'typed' };
  const rule = rc.riser.diversityRule ?? (allBoards ? 'forms' : 'iec');
  return { value: rule === 'forms' ? 1 : indepIecDiv(tapOffs), rule };
}

// Compute expected busbar type (smallest rating carrying nextStd(inA) after ambient derating).
function indepPickType(data: BusbarData, material: BusMaterial, designA: number, ambientC: number): { inA: number; derate: number; requiredA: number; type?: BusbarType } {
  const inA = nextStd(STANDARD_BREAKER_A, designA) ?? designA;
  const derate = indepAmbientFactor(ambientC);
  const requiredA = inA / derate;
  const sorted = [...data[material]].sort((a, b) => a.ratingA - b.ratingA);
  const type = sorted.find((t) => t.ratingA >= requiredA - 1e-9);
  return { inA, derate, requiredA, type };
}

interface TapItem {
  specIdx: number;
  kw: number;
  kvar: number;
  h: number;
  down: boolean;
}

// Split expanded tap-offs into up and down runs, nearest to farthest.
function indepRuns(rc: RiserCase): { up: TapItem[]; down: TapItem[] } {
  const expanded: Omit<TapItem, 'down'>[] = [];
  let hi = 0;
  for (let i = 0; i < rc.floorSpecs.length; i++) {
    const s = rc.floorSpecs[i];
    for (let k = 0; k < s.count; k++) {
      expanded.push({ specIdx: i, kw: s.kw, kvar: s.kvar, h: rc.heights[hi++] });
    }
  }
  if (rc.direction !== 'one') expanded.sort((a, b) => a.h - b.h);
  const footIsUp = expanded.some((l) => l.h > 1e-9) || !expanded.some((l) => l.h < -1e-9);
  const isDown = (h: number) => h < -1e-9 || (!footIsUp && h <= 1e-9);
  const up = expanded.filter((l) => !isDown(l.h)).map((l) => ({ ...l, down: false }));
  const down = expanded.filter((l) => isDown(l.h)).reverse().map((l) => ({ ...l, down: true }));
  return { up, down };
}

// Hand-computed riser section drops and per-floor drops.
function indepRiserDrops(rc: RiserCase, type: BusbarType, div: number): {
  feedVd: number;
  upSecVd: number[];
  downSecVd: number[];
  floorVd: number[];
  topVd: number;
} {
  const { up, down } = indepRuns(rc);
  const all = [...up, ...down];
  const r = (type.rMohmPerM * BUSWAY_R_OPERATING_FACTOR) / 1000;
  const x = type.xMohmPerM / 1000;
  const u2 = rc.uRiser * rc.uRiser;
  const secVd = (L: number, items: TapItem[]) => {
    const p = items.reduce((a, y) => a + y.kw, 0) * div;
    const q = items.reduce((a, y) => a + y.kvar, 0) * div;
    return (100 * 1000 * L * (r * p + x * q)) / u2;
  };

  const feedVd = secVd(rc.riser.feedM, all);
  const upSecVd: number[] = [];
  const downSecVd: number[] = [];
  const tapVd = new Map<TapItem, number>();

  let cum = feedVd;
  let prevH = 0;
  for (let i = 0; i < up.length; i++) {
    const d = secVd(Math.abs(up[i].h - prevH), up.slice(i));
    upSecVd.push(d);
    cum += d;
    tapVd.set(up[i], cum);
    prevH = up[i].h;
  }

  cum = feedVd;
  prevH = 0;
  for (let i = 0; i < down.length; i++) {
    const d = secVd(Math.abs(down[i].h - prevH), down.slice(i));
    downSecVd.push(d);
    cum += d;
    tapVd.set(down[i], cum);
    prevH = down[i].h;
  }

  const floorVd = rc.floorSpecs.map((_, idx) => {
    let best: TapItem | undefined;
    for (const t of all) {
      if (t.specIdx === idx && (!best || Math.abs(t.h) >= Math.abs(best.h))) best = t;
    }
    return best ? tapVd.get(best)! : 0;
  });

  const endVds: number[] = [];
  if (up.length) endVds.push(tapVd.get(up[up.length - 1])!);
  if (down.length) endVds.push(tapVd.get(down[down.length - 1])!);
  const topVd = endVds.length ? Math.max(...endVds) : 0;

  return { feedVd, upSecVd, downSecVd, floorVd, topVd };
}

describe('busbar riser sizing rules (sizeRiser)', () => {
  it('Rule 1: demand P, Q, S and design current match hand calculation', () => {
    const rng = makeRng(101);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const rc = buildRiserCase(rng, i);
      const res = sizeRiser(rc.project, rc.riser);
      const { value: div } = indepRiserDiv(rc);
      const P = rc.floorSpecs.reduce((s, f) => s + f.kw * f.count, 0);
      const Q = rc.floorSpecs.reduce((s, f) => s + f.kvar * f.count, 0);
      const Sconn = Math.hypot(P, Q);
      const demandKw = P * div;
      const demandKva = Sconn * div;
      const designA = (demandKva * 1000) / (SQRT3 * rc.uRiser);
      const pf = Sconn > 0 ? P / Sconn : 1;

      assertClose(res.connectedKw, P, `${rc.ctx} connectedKw`);
      assertClose(res.demandKw, demandKw, `${rc.ctx} demandKw`);
      assertClose(res.demandKva, demandKva, `${rc.ctx} demandKva`);
      assertClose(res.designA, designA, `${rc.ctx} designA`);
      assertClose(res.pf, pf, `${rc.ctx} pf`);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 2: rating picks smallest derated busway for next standard breaker in any table order', () => {
    const rng = makeRng(202);
    let checked = 0;
    let overMaxChecked = 0;
    for (let i = 0; i < CASES; i++) {
      const overMax = i % 10 === 0;
      const shuffledData: BusbarData = i % 2 === 0
        ? { cu: shuffle(rng, TYPICAL_BUSBAR_DATA.cu), al: shuffle(rng, TYPICAL_BUSBAR_DATA.al) }
        : TYPICAL_BUSBAR_DATA;
      const rc = buildRiserCase(rng, i, {
        busbarData: shuffledData,
        ...(overMax ? { forceMode: 'typed', minFloors: 10, maxFloors: 12, kwRange: [400, 600], diversity: 1 } : {})
      });
      const res = sizeRiser(rc.project, rc.riser, shuffledData);
      const { value: div } = indepRiserDiv(rc);
      const P = rc.floorSpecs.reduce((s, f) => s + f.kw * f.count, 0);
      const Q = rc.floorSpecs.reduce((s, f) => s + f.kvar * f.count, 0);
      const designA = (Math.hypot(P, Q) * div * 1000) / (SQRT3 * rc.uRiser);
      const exp = indepPickType(shuffledData, rc.riser.material, designA, rc.riser.ambientC ?? rc.project.ambientC);

      expect(res.feederBreakerA, `${rc.ctx} breaker >= designA`).toBeGreaterThanOrEqual(designA - 1e-9);
      assertClose(res.feederBreakerA!, exp.inA, `${rc.ctx} feederBreakerA`);

      if (exp.type) {
        expect(res.type, `${rc.ctx} expected busway ${exp.type.ratingA}A`).toBeDefined();
        expect(res.type!.ratingA, `${rc.ctx} order=${shuffledData[rc.riser.material].map((x) => x.ratingA).join(',')}`).toBe(exp.type.ratingA);
        expect(res.type!.ratingA * exp.derate, `${rc.ctx} derated >= inA`).toBeGreaterThanOrEqual(exp.inA - 1e-9);
        expect(res.type!.ratingA * exp.derate, `${rc.ctx} derated >= designA`).toBeGreaterThanOrEqual(designA - 1e-9);
      } else {
        expect(res.type, `${rc.ctx} expected undefined type`).toBeUndefined();
        expect(res.notes.some((n) => /largest|above|split|two risers/i.test(n)), `${rc.ctx} missing oversize note`).toBe(true);
        overMaxChecked++;
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(overMaxChecked).toBeGreaterThan(10);
  });

  it('Rule 3: monotonicity in load, ambient, diversity and voltage', () => {
    const rng = makeRng(303);
    let checked = 0;
    const ratingOrInf = (t?: BusbarType) => t?.ratingA ?? Infinity;
    for (let i = 0; i < CASES; i++) {
      const base = buildRiserCase(rng, i, { forceMode: 'typed', diversity: round2(randRange(rng, 0.3, 0.85)) });
      const rBase = sizeRiser(base.project, base.riser);
      const baseA = ratingOrInf(rBase.type);

      // More load.
      const extraKw = round2(randRange(rng, 5, 100));
      const loadFloors = base.riser.floors.map((f, idx) => (idx === 0 ? { ...f, kw: (f.kw ?? 0) + extraKw } : { ...f }));
      const loadRiser: BusRiser = { ...base.riser, floors: loadFloors };
      const loadProj: Project = { ...base.project, busRisers: [loadRiser] };
      const rLoad = sizeRiser(loadProj, loadRiser);
      expect(ratingOrInf(rLoad.type), `${base.ctx} more load (+${extraKw} kW)`).toBeGreaterThanOrEqual(baseA);

      // Higher ambient.
      const amb2 = Math.min(60, (base.riser.ambientC ?? base.project.ambientC) + randRange(rng, 1, 15));
      const ambRiser: BusRiser = { ...base.riser, ambientC: amb2 };
      const ambProj: Project = { ...base.project, busRisers: [ambRiser] };
      const rAmb = sizeRiser(ambProj, ambRiser);
      expect(ratingOrInf(rAmb.type), `${base.ctx} higher ambient (${amb2}C)`).toBeGreaterThanOrEqual(baseA);

      // Higher diversity.
      const div2 = Math.min(1, base.riser.diversity! + randRange(rng, 0.05, 0.15));
      const divRiser: BusRiser = { ...base.riser, diversity: div2 };
      const divProj: Project = { ...base.project, busRisers: [divRiser] };
      const rDiv = sizeRiser(divProj, divRiser);
      expect(ratingOrInf(rDiv.type), `${base.ctx} higher diversity (${div2})`).toBeGreaterThanOrEqual(baseA);

      // Higher voltage.
      const vDelta = randRange(rng, 5, 35);
      const vBoards = base.project.boards.map((b) =>
        b.id === base.sourceBoard.id && b.voltageV !== undefined ? { ...b, voltageV: b.voltageV + vDelta } : { ...b }
      );
      const vProj: Project = { ...base.project, voltageV: base.project.voltageV + vDelta, boards: vBoards, busRisers: [{ ...base.riser }] };
      const rVolt = sizeRiser(vProj, vProj.busRisers![0]);
      expect(ratingOrInf(rVolt.type), `${base.ctx} higher voltage (+${round2(vDelta)}V)`).toBeLessThanOrEqual(baseA);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 4: diversity typed wins, forms=1, automatic rule non-increasing and 1 for single tap-off', () => {
    const rng = makeRng(404);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      // Typed wins.
      const typedVal = round2(randRange(rng, 0.3, 1));
      const rcTyped = buildRiserCase(rng, i, { diversity: typedVal });
      const resTyped = sizeRiser(rcTyped.project, rcTyped.riser);
      assertClose(resTyped.diversity, typedVal, `${rcTyped.ctx} typed diversity`);
      expect(resTyped.diversityRule, `${rcTyped.ctx} typed rule`).toBe('typed');

      // 'forms' = 1.
      const rcForms = buildRiserCase(rng, i, { diversity: 'none', diversityRule: 'forms' });
      const resForms = sizeRiser(rcForms.project, rcForms.riser);
      assertClose(resForms.diversity, 1, `${rcForms.ctx} forms diversity`);
      expect(resForms.diversityRule, `${rcForms.ctx} forms rule`).toBe('forms');

      // Single tap-off with automatic 'iec' rule = 1.
      const rcOne = buildRiserCase(rng, i, { forceMode: 'typed', forceDirection: 'one', minFloors: 1, maxFloors: 1, allowCount: false, diversity: 'none', diversityRule: 'iec' });
      const resOne = sizeRiser(rcOne.project, rcOne.riser);
      assertClose(resOne.diversity, 1, `${rcOne.ctx} single tap-off diversity`);

      // Adding tap-offs never increases automatic diversity.
      const rcAuto = buildRiserCase(rng, i, { forceMode: 'typed', forceDirection: 'one', diversity: 'none', diversityRule: 'iec' });
      const resAuto1 = sizeRiser(rcAuto.project, rcAuto.riser);
      const extraCount = randInt(rng, 1, 4);
      const extraFloors: RiserFloor[] = Array.from({ length: extraCount }, (_, k) => ({
        id: `FX${k + 1}`, name: `Extra ${k + 1}`, kw: round2(randRange(rng, 10, 80)), pf: 0.9
      }));
      const riserMore: BusRiser = { ...rcAuto.riser, floors: [...rcAuto.riser.floors, ...extraFloors] };
      const projMore: Project = { ...rcAuto.project, busRisers: [riserMore] };
      const resAuto2 = sizeRiser(projMore, riserMore);
      expect(resAuto2.diversity, `${rcAuto.ctx} added ${extraCount} tap-offs`).toBeLessThanOrEqual(resAuto1.diversity + 1e-12);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 5: tap-off units carry floor current at 85% loading, >= feeding breaker, independent of diversity', () => {
    const rng = makeRng(505);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const div1 = round2(randRange(rng, 0.3, 0.7));
      const div2 = round2(randRange(rng, 0.75, 1));
      const rc = buildRiserCase(rng, i, { diversity: div1 });
      const res1 = sizeRiser(rc.project, rc.riser);

      const riser2: BusRiser = { ...rc.riser, diversity: div2 };
      const proj2: Project = { ...rc.project, busRisers: [riser2] };
      const res2 = sizeRiser(proj2, riser2);

      for (let f = 0; f < rc.floorSpecs.length; f++) {
        const spec = rc.floorSpecs[f];
        const fr1 = res1.floors[f];
        const fr2 = res2.floors[f];
        const expA = (Math.hypot(spec.kw, spec.kvar) * 1000) / (SQRT3 * rc.uRiser);
        const need = Math.max(expA / 0.85, spec.mccbA ?? 0);
        const expTap = nextStd(TAPOFF_A, need);

        assertClose(fr1.currentA, expA, `${rc.ctx} floor=${f} currentA`);
        assertClose(fr2.currentA, fr1.currentA, `${rc.ctx} floor=${f} diversity invariance`);
        expect(fr1.tapOffA, `${rc.ctx} floor=${f} tapOffA`).toBe(expTap);
        expect(fr2.tapOffA, `${rc.ctx} floor=${f} tapOffA diversity invariance`).toBe(fr1.tapOffA);
        if (fr1.tapOffA !== undefined) {
          expect(fr1.tapOffA * 0.85, `${rc.ctx} floor=${f} 85% loading`).toBeGreaterThanOrEqual(expA - 1e-9);
          if (spec.mccbA !== undefined) {
            expect(fr1.tapOffA, `${rc.ctx} floor=${f} >= mccbA`).toBeGreaterThanOrEqual(spec.mccbA);
          }
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 6: single-phase (cores: 2) board tap-off carries whole load on one phase I = S / (U / sqrt3)', () => {
    const rng = makeRng(606);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const voltageV = round2(randRange(rng, 380, 415));
      const kw = round2(randRange(rng, 3, 25));
      const df = round2(randRange(rng, 0.4, 1));
      const pf = round2(randRange(rng, 0.7, 1));
      const phase = pick(rng, ['R', 'Y', 'B'] as const);
      const mdb: Board = { id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 };
      const db1: Board = { id: 'DB-1P', name: 'DB-1P', upstreamId: 'MDB' };
      const circ: Feeder = {
        id: 'C1', boardId: 'DB-1P', name: '1P Load', loadKw: kw, demandFactor: df, powerFactor: pf,
        lengthM: 12, cableCsaMm2: 10, cores: 2, phase, breakerRatingA: 63, breakerIcuKa: 10
      };
      const pq = indepBoardPQ(db1, [circ]);
      const sKva = Math.hypot(pq.kw, pq.kvar);
      const expI1ph = (sKva * 1000) / (voltageV / SQRT3);
      const mccbA = nextStd(STANDARD_BREAKER_A, Math.max(16, expI1ph)) ?? 100;
      const incomer: Feeder = {
        id: 'INC-1P', boardId: 'MDB', name: 'To DB-1P', feedsBoardId: 'DB-1P',
        loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 6, cableCsaMm2: 25,
        cores: 2, phase, breakerRatingA: mccbA, breakerIcuKa: 25
      };
      const riser: BusRiser = {
        id: 'R1', name: 'Riser', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
        feedM: 10, floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2,
        floors: [
          { id: 'F1', name: 'L1', boardId: 'DB-1P' },
          { id: 'F2', name: 'L2', kw: 40, pf: 0.9 }
        ]
      };
      const project: Project = {
        name: `1P-${i}`, voltageV, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
        boards: [mdb, db1], feeders: [incomer, circ], busRisers: [riser]
      };
      const res = sizeRiser(project, riser);
      const fr = res.floors[0];
      assertClose(fr.currentA, expI1ph, `case=${i} U=${voltageV} kw=${kw} df=${df} pf=${pf} 1-phase tap-off currentA`);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 7: Icw check against transformer source fault by hand, and open for placeholder source', () => {
    const rng = makeRng(707);
    let checked = 0;
    let passCount = 0;
    let failCount = 0;
    let assumedCount = 0;

    for (let i = 0; i < CASES; i++) {
      const isPlaceholder = i % 4 === 0;
      const rc = buildRiserCase(rng, i, {
        placeholderSource: isPlaceholder,
        forceMode: 'typed',
        minFloors: 2,
        maxFloors: 6,
        kwRange: [20, 80]
      });
      // For some transformer cases, use a large transformer and low Z% so Ik exceeds smaller busway Icw.
      if (!isPlaceholder && i % 4 === 1) {
        rc.sourceBoard.sourceKva = pick(rng, [2000, 2500, 3150]);
        rc.sourceBoard.sourceImpedancePct = round2(randRange(rng, 4, 5));
      }
      const res = sizeRiser(rc.project, rc.riser);
      if (!res.type) continue;

      if (isPlaceholder) {
        expect(res.icwOk, `${rc.ctx} placeholder icwOk`).toBeUndefined();
        expect(res.icwAssumed, `${rc.ctx} placeholder icwAssumed`).toBe(true);
        assumedCount++;
        checked++;
      } else {
        const zTx = indepTxZ(rc.sourceBoard.sourceKva!, rc.sourceBoard.sourceImpedancePct!, rc.uRiser, rc.sourceBoard.sourceXr);
        const expIk = indepFaultKa(zTx, rc.uRiser);
        assertClose(res.faultKa!, expIk, `${rc.ctx} faultKa`);
        expect(res.icwAssumed, `${rc.ctx} real source icwAssumed`).toBeUndefined();
        if (Math.abs(res.type.icwKa - expIk) > LIMIT_MARGIN) {
          const wantOk = res.type.icwKa >= expIk;
          expect(res.icwOk, `${rc.ctx} icwKa=${res.type.icwKa} ik=${expIk}`).toBe(wantOk);
          if (wantOk) passCount++;
          else failCount++;
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(passCount).toBeGreaterThan(20);
    expect(failCount).toBeGreaterThan(10);
    expect(assumedCount).toBeGreaterThan(50);
  });

  it('Rule 8: length, element count and weight', () => {
    const rng = makeRng(808);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const rc = buildRiserCase(rng, i, { elementMRange: [0.5, 6] });
      const res = sizeRiser(rc.project, rc.riser);
      const { up, down } = indepRuns(rc);
      const upLen = up.length ? Math.abs(up[up.length - 1].h) + 1 : 0;
      const downLen = down.length ? Math.abs(down[down.length - 1].h) + 1 : 0;
      const expLen = rc.riser.feedM + upLen + downLen;

      assertClose(res.lengthM, expLen, `${rc.ctx} lengthM`);
      expect(res.elements * rc.riser.elementM, `${rc.ctx} elements*elM >= lengthM`).toBeGreaterThanOrEqual(expLen - 1e-9);
      expect((res.elements - 1) * rc.riser.elementM, `${rc.ctx} < 1 element spare`).toBeLessThan(expLen + 1e-9);
      if (res.type) {
        assertClose(res.weightKg!, expLen * res.type.kgPerM, `${rc.ctx} weightKg`);
      } else {
        expect(res.weightKg, `${rc.ctx} weightKg undefined without type`).toBeUndefined();
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

describe('busbar voltage drop rules', () => {
  it('Rule 9: sections P, Q, drop, cumulative tap-off drops, feed current and outward current monotonicity', () => {
    const rng = makeRng(909);
    let checked = 0;
    let upCount = 0;
    let downCount = 0;
    let bothCount = 0;

    for (let i = 0; i < CASES; i++) {
      const dir = pick(rng, ['up', 'down', 'both', 'one'] as const);
      const rc = buildRiserCase(rng, i, { forceDirection: dir, allowCapacitor: false, kwRange: [5, 100] });
      const res = sizeRiser(rc.project, rc.riser);
      if (!res.type) continue;

      const { value: div } = indepRiserDiv(rc);
      const { up, down } = indepRuns(rc);
      const drops = indepRiserDrops(rc, res.type, div);

      // Feed section current = design current.
      assertClose(res.sections[0].currentA, res.designA, `${rc.ctx} feed currentA`);
      assertClose(res.sections[0].vdPct, drops.feedVd, `${rc.ctx} feed vdPct`);

      // Check every section's P, Q, vdPct and non-increasing current outwards on each run.
      const upSecs = res.sections.slice(1).filter((s) => !s.down);
      const downSecs = res.sections.slice(1).filter((s) => s.down);
      expect(upSecs.length, `${rc.ctx} up section count`).toBe(up.length);
      expect(downSecs.length, `${rc.ctx} down section count`).toBe(down.length);

      const checkRun = (secs: typeof upSecs, items: TapItem[], expVds: number[], tag: string) => {
        let prevA = res.sections[0].currentA;
        for (let k = 0; k < secs.length; k++) {
          const rest = items.slice(k);
          const expP = rest.reduce((a, y) => a + y.kw, 0) * div;
          const expQ = rest.reduce((a, y) => a + y.kvar, 0) * div;
          assertClose(secs[k].p, expP, `${rc.ctx} ${tag}[${k}] P`);
          assertClose(secs[k].q, expQ, `${rc.ctx} ${tag}[${k}] Q`);
          assertClose(secs[k].vdPct, expVds[k], `${rc.ctx} ${tag}[${k}] vdPct`);
          expect(secs[k].currentA, `${rc.ctx} ${tag}[${k}] currentA <= prev`).toBeLessThanOrEqual(prevA + 1e-9);
          prevA = secs[k].currentA;
        }
      };
      checkRun(upSecs, up, drops.upSecVd, 'up');
      checkRun(downSecs, down, drops.downSecVd, 'down');

      for (let f = 0; f < res.floors.length; f++) {
        assertClose(res.floors[f].vdPct, drops.floorVd[f], `${rc.ctx} floor[${f}] vdPct`);
      }
      assertClose(res.vdTopPct, drops.topVd, `${rc.ctx} vdTopPct`);

      if (dir === 'up') upCount++;
      if (dir === 'down') downCount++;
      if (dir === 'both') bothCount++;
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(upCount).toBeGreaterThan(50);
    expect(downCount).toBeGreaterThan(50);
    expect(bothCount).toBeGreaterThan(50);
  });

  it('Rule 10: Kirchhoff P and Q balance at the riser foot and every tap-off', () => {
    const rng = makeRng(1010);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const rc = buildRiserCase(rng, i);
      const res = sizeRiser(rc.project, rc.riser);
      const { value: div } = indepRiserDiv(rc);
      const { up, down } = indepRuns(rc);

      const feed = res.sections[0];
      const upSecs = res.sections.slice(1).filter((s) => !s.down);
      const downSecs = res.sections.slice(1).filter((s) => s.down);

      // Riser foot split into up and down runs.
      const footOutP = (upSecs[0]?.p ?? 0) + (downSecs[0]?.p ?? 0);
      const footOutQ = (upSecs[0]?.q ?? 0) + (downSecs[0]?.q ?? 0);
      assertClose(feed.p, footOutP, `${rc.ctx} foot P`);
      assertClose(feed.q, footOutQ, `${rc.ctx} foot Q`);

      const checkKcl = (secs: typeof upSecs, items: TapItem[], tag: string) => {
        for (let k = 0; k < secs.length; k++) {
          const pOut = k + 1 < secs.length ? secs[k + 1].p : 0;
          const qOut = k + 1 < secs.length ? secs[k + 1].q : 0;
          assertClose(secs[k].p, pOut + items[k].kw * div, `${rc.ctx} ${tag}[${k}] KCL P`);
          assertClose(secs[k].q, qOut + items[k].kvar * div, `${rc.ctx} ${tag}[${k}] KCL Q`);
        }
      };
      checkKcl(upSecs, up, 'up');
      checkKcl(downSecs, down, 'down');
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 11: floor listing order (levels mode) and splitting repeated floors change nothing except names', () => {
    const rng = makeRng(1111);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      // Part A: shuffling floors with heights from levels.
      const dir = pick(rng, ['up', 'down', 'both'] as const);
      const rc = buildRiserCase(rng, i, { forceDirection: dir, minFloors: 2, maxFloors: 10, allowCount: false });
      const res1 = sizeRiser(rc.project, rc.riser);
      const shufRiser: BusRiser = { ...rc.riser, floors: shuffle(rng, rc.riser.floors) };
      const shufProj: Project = { ...rc.project, busRisers: [shufRiser] };
      const res2 = sizeRiser(shufProj, shufRiser);

      assertClose(res2.demandKw, res1.demandKw, `${rc.ctx} shuffle demandKw`);
      assertClose(res2.demandKva, res1.demandKva, `${rc.ctx} shuffle demandKva`);
      assertClose(res2.designA, res1.designA, `${rc.ctx} shuffle designA`);
      assertClose(res2.vdTopPct, res1.vdTopPct, `${rc.ctx} shuffle vdTopPct`);
      assertClose(res2.lengthM, res1.lengthM, `${rc.ctx} shuffle lengthM`);
      expect(res2.type?.ratingA, `${rc.ctx} shuffle type`).toBe(res1.type?.ratingA);

      for (const f1 of res1.floors) {
        const f2 = res2.floors.find((x) => x.floor.id === f1.floor.id)!;
        expect(f2, `${rc.ctx} missing floor ${f1.floor.id}`).toBeDefined();
        assertClose(f2.kw, f1.kw, `${rc.ctx} ${f1.floor.id} kw`);
        assertClose(f2.kvar, f1.kvar, `${rc.ctx} ${f1.floor.id} kvar`);
        assertClose(f2.currentA, f1.currentA, `${rc.ctx} ${f1.floor.id} currentA`);
        assertClose(f2.heightM, f1.heightM, `${rc.ctx} ${f1.floor.id} heightM`);
        assertClose(f2.vdPct, f1.vdPct, `${rc.ctx} ${f1.floor.id} vdPct`);
        expect(f2.tapOffA, `${rc.ctx} ${f1.floor.id} tapOffA`).toBe(f1.tapOffA);
      }

      // Part B: splitting repeated floors into single floors.
      const rcRep = buildRiserCase(rng, i, { forceMode: 'typed', forceDirection: 'one', minFloors: 1, maxFloors: 6, allowCount: true });
      // Ensure at least one floor has count >= 2.
      const repFloors = rcRep.riser.floors.map((f, idx) => (idx === 0 ? { ...f, count: Math.max(2, f.count ?? 2) } : f));
      const riserRep: BusRiser = { ...rcRep.riser, floors: repFloors };
      const projRep: Project = { ...rcRep.project, busRisers: [riserRep] };
      const resRep = sizeRiser(projRep, riserRep);

      const splitFloors: RiserFloor[] = [];
      for (const f of repFloors) {
        const cnt = Math.max(1, Math.round(f.count ?? 1));
        for (let k = 0; k < cnt; k++) {
          splitFloors.push({ id: `${f.id}_s${k}`, name: `${f.name} s${k}`, kw: f.kw, pf: f.pf });
        }
      }
      const riserSplit: BusRiser = { ...riserRep, floors: splitFloors };
      const projSplit: Project = { ...rcRep.project, busRisers: [riserSplit] };
      const resSplit = sizeRiser(projSplit, riserSplit);

      expect(resSplit.tapOffs, `${rcRep.ctx} split tapOffs`).toBe(resRep.tapOffs);
      assertClose(resSplit.demandKw, resRep.demandKw, `${rcRep.ctx} split demandKw`);
      assertClose(resSplit.demandKva, resRep.demandKva, `${rcRep.ctx} split demandKva`);
      assertClose(resSplit.designA, resRep.designA, `${rcRep.ctx} split designA`);
      assertClose(resSplit.vdTopPct, resRep.vdTopPct, `${rcRep.ctx} split vdTopPct`);
      assertClose(resSplit.lengthM, resRep.lengthM, `${rcRep.ctx} split lengthM`);
      expect(resSplit.elements, `${rcRep.ctx} split elements`).toBe(resRep.elements);
      expect(resSplit.sections.length, `${rcRep.ctx} split sections.length`).toBe(resRep.sections.length);
      for (let s = 0; s < resRep.sections.length; s++) {
        assertClose(resSplit.sections[s].lengthM, resRep.sections[s].lengthM, `${rcRep.ctx} sec[${s}] lengthM`);
        assertClose(resSplit.sections[s].p, resRep.sections[s].p, `${rcRep.ctx} sec[${s}] p`);
        assertClose(resSplit.sections[s].q, resRep.sections[s].q, `${rcRep.ctx} sec[${s}] q`);
        assertClose(resSplit.sections[s].vdPct, resRep.sections[s].vdPct, `${rcRep.ctx} sec[${s}] vdPct`);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 12: riserVd exact drop, segment sum, and uniform quick check for equal loads at equal spacing', () => {
    // Derivation for n equal lagging loads (same kW, same PF) at equal spacing h on a single run:
    // Feed Lf carries I; first vertical section h0 = offsetFloors * h carries I;
    // the remaining (n - 1) sections of length h carry I*(n-1)/n, I*(n-2)/n, ..., I*1/n.
    // Sum of distributed current-lengths = I * h * sum_{k=1}^{n-1} (k / n) = I * h * (n - 1) / 2 = I * Ld / 2,
    // where Ld = (n - 1) * h is the distance from first to last tap-off.
    // Hence exactTopPct - uniformTopPct = 0 identically for equal loads at equal spacing on one run.
    const rng = makeRng(1212);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      // Part A: general riser with upstream drop.
      const rc = buildRiserCase(rng, i, { upstreamDrop: i % 2 === 0, kwRange: [10, 80] });
      const s = sizeRiser(rc.project, rc.riser);
      const vd = riserVd(rc.project, rc.riser);
      if (s.type) {
        assertClose(vd.exactTopPct, vd.upstreamPct + s.vdTopPct, `${rc.ctx} exactTopPct`);
        assertClose(vd.segments[0].cumPct, vd.upstreamPct + vd.segments[0].vdPct, `${rc.ctx} seg[0] cumPct`);
        let upCum = vd.segments[0].cumPct;
        let downCum = vd.segments[0].cumPct;
        for (let k = 1; k < vd.segments.length; k++) {
          const isDown = !!s.sections[k].down;
          if (isDown) {
            downCum += vd.segments[k].vdPct;
            assertClose(vd.segments[k].cumPct, downCum, `${rc.ctx} down seg[${k}] cumPct`);
          } else {
            upCum += vd.segments[k].vdPct;
            assertClose(vd.segments[k].cumPct, upCum, `${rc.ctx} up seg[${k}] cumPct`);
          }
        }
        const maxEnd = Math.max(
          s.sections.slice(1).some((x) => !x.down) ? upCum : -Infinity,
          s.sections.slice(1).some((x) => x.down) ? downCum : -Infinity
        );
        if (Number.isFinite(maxEnd)) assertClose(vd.exactTopPct, maxEnd, `${rc.ctx} maxEnd == exactTopPct`);
      }

      // Part B: equal loads at equal spacing -> exactTopPct === uniformTopPct (difference = 0).
      const n = randInt(rng, 1, 12);
      const kw = round2(randRange(rng, 10, 80));
      const pf = round2(randRange(rng, 0.6, 1));
      const u = round2(randRange(rng, 380, 415));
      const eqRiser: BusRiser = {
        id: 'REQ', name: 'Equal', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
        feedM: round2(randRange(rng, 0, 50)), floorHeightM: round2(randRange(rng, 2.8, 5)),
        offsetFloors: randInt(rng, 0, 4), elementM: 3, elbows: 2, floorHeights: 'one',
        floors: Array.from({ length: n }, (_, k) => ({ id: `F${k + 1}`, name: `L${k + 1}`, kw, pf }))
      };
      const eqProj: Project = {
        name: `EQ-${i}`, voltageV: u, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
        boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1600, sourceImpedancePct: 6 }],
        feeders: [], busRisers: [eqRiser]
      };
      const eqVd = riserVd(eqProj, eqRiser);
      if (!eqVd.noType) {
        assertClose(eqVd.exactTopPct, eqVd.uniformTopPct, `case=${i} equal n=${n} kw=${kw} pf=${pf} exact==uniform`);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 13: riserVd status thresholds (ok / warn > 85% / bad > limit / bad without type)', () => {
    const rng = makeRng(1313);
    let checked = 0;
    let okCount = 0;
    let warnCount = 0;
    let badCount = 0;
    let noTypeCount = 0;

    for (let i = 0; i < CASES; i++) {
      const noType = i % 10 === 0;
      const limit = round2(randRange(rng, 0.5, 4));
      const rc = buildRiserCase(rng, i, {
        vdLimitPct: limit,
        ...(noType ? { forceMode: 'typed', minFloors: 10, maxFloors: 12, kwRange: [400, 600], diversity: 1 } : {})
      });
      const s = sizeRiser(rc.project, rc.riser);
      const vd = riserVd(rc.project, rc.riser);

      if (!s.type) {
        expect(vd.status, `${rc.ctx} noType status`).toBe('bad');
        expect(vd.noType, `${rc.ctx} noType flag`).toBe(true);
        noTypeCount++;
        checked++;
        continue;
      }

      const d = vd.exactTopPct;
      if (Math.abs(d - limit) <= LIMIT_MARGIN || Math.abs(d - limit * 0.85) <= LIMIT_MARGIN) continue;
      const want = d > limit ? 'bad' : d > limit * 0.85 ? 'warn' : 'ok';
      expect(vd.status, `${rc.ctx} d=${d} limit=${limit}`).toBe(want);
      if (want === 'ok') okCount++;
      else if (want === 'warn') warnCount++;
      else badCount++;
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(okCount).toBeGreaterThan(20);
    expect(badCount).toBeGreaterThan(10);
    expect(noTypeCount).toBeGreaterThan(10);
    expect(warnCount).toBeGreaterThan(0);
  });
});

describe('board fed from tap-off, buswayTapOf and studies', () => {
  it('Rule 14: buswayTapOf length, zMax, zMin and loop (integral PE and noIntegralPe)', () => {
    const rng = makeRng(1414);
    let checked = 0;
    let sepPeCount = 0;
    let typedPeCount = 0;

    for (let i = 0; i < CASES; i++) {
      const useTypedPe = i % 3 === 0;
      const customData: BusbarData | undefined = useTypedPe
        ? {
            cu: TYPICAL_BUSBAR_DATA.cu.map((t) => ({ ...t, peMohmPerM: round2(t.rMohmPerM * randRange(rng, 0.5, 1.8)) })),
            al: TYPICAL_BUSBAR_DATA.al.map((t) => ({ ...t, peMohmPerM: round2(t.rMohmPerM * randRange(rng, 0.5, 1.8)) }))
          }
        : undefined;
      const noIntPe = i % 2 === 0;
      const rc = buildRiserCase(rng, i, {
        forceMode: 'boards',
        minFloors: 1,
        maxFloors: 8,
        kwRange: [10, 80],
        noIntegralPe: noIntPe,
        busbarData: customData
      });
      const s = sizeRiser(rc.project, rc.riser, customData);
      if (!s.type) continue;

      const tape = rc.project.earthingPlan?.riserTape ?? '';
      const m = tape.match(/(\d+(?:\.\d+)?)\s*mm/i);
      const earthMm2 = m ? Number(m[1]) : 95;

      for (let f = 0; f < rc.floorSpecs.length; f++) {
        const boardId = rc.floorSpecs[f].board!.id;
        const tap = buswayTapOf(rc.project, boardId);
        expect(tap, `${rc.ctx} board=${boardId} tap`).toBeDefined();
        const expLen = rc.riser.feedM + Math.abs(rc.heights[f]);
        const km = expLen / 1000;
        const expZMaxR = s.type.rMohmPerM * km;
        const expZMaxX = s.type.xMohmPerM * km;
        const expZMinR = expZMaxR * K_THETA_MIN;
        const peMohm = s.type.peMohmPerM && s.type.peMohmPerM > 0 ? s.type.peMohmPerM : s.type.rMohmPerM;
        const expLoopR = noIntPe
          ? expZMaxR * BUSWAY_R_OPERATING_FACTOR + indepCableROpPerKm(earthMm2) * km
          : (s.type.rMohmPerM + peMohm) * km * BUSWAY_R_OPERATING_FACTOR;

        assertClose(tap!.lengthM, expLen, `${rc.ctx} ${boardId} lengthM`);
        assertClose(tap!.zMax.r, expZMaxR, `${rc.ctx} ${boardId} zMax.r`);
        assertClose(tap!.zMax.x, expZMaxX, `${rc.ctx} ${boardId} zMax.x`);
        assertClose(tap!.zMin.r, expZMinR, `${rc.ctx} ${boardId} zMin.r`);
        assertClose(tap!.zMin.x, expZMaxX, `${rc.ctx} ${boardId} zMin.x`);
        assertClose(tap!.loop.r, expLoopR, `${rc.ctx} ${boardId} loop.r`);
        assertClose(tap!.loop.x, expZMaxX, `${rc.ctx} ${boardId} loop.x`);
      }
      if (noIntPe) sepPeCount++;
      if (useTypedPe && !noIntPe) typedPeCount++;
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(sepPeCount).toBeGreaterThan(100);
    expect(typedPeCount).toBeGreaterThan(50);
  });

  it('Rule 15: evaluateProject voltage drop = source + riser + tap-off cable + circuit, each counted once', () => {
    const rng = makeRng(1515);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const hasUp = i % 2 === 0;
      const rc = buildRiserCase(rng, i, {
        forceMode: 'boards',
        upstreamDrop: hasUp,
        allowCapacitor: false,
        allowMdDf: false,
        minFloors: 1,
        maxFloors: 6,
        kwRange: [10, 70]
      });
      const s = sizeRiser(rc.project, rc.riser);
      if (!s.type) continue;

      const { value: div } = indepRiserDiv(rc);
      const drops = indepRiserDrops(rc, s.type, div);

      // Compute drop at source board by hand (0 if MDB, else MDB->SB cable carrying all downstream circuits).
      let vdSource = 0;
      if (hasUp) {
        const sbInc = rc.project.feeders.find((f) => f.id === 'F_SB')!;
        const totP = rc.floorSpecs.reduce((a, f) => a + f.circuits.reduce((b, c) => b + c.loadKw * c.demandFactor, 0), 0);
        const totQ = rc.floorSpecs.reduce((a, f) => a + f.circuits.reduce((b, c) => b + c.loadKw * c.demandFactor * Math.tan(Math.acos(c.powerFactor)), 0), 0);
        vdSource = indepIncomerVdPct(totP, totQ, sbInc.cableCsaMm2, sbInc.lengthM, sbInc.parallel ?? 1, rc.uRiser);
      }

      const results = evaluateProject(rc.project);
      const byId = new Map(results.map((r) => [r.feeder.id, r]));

      for (let f = 0; f < rc.floorSpecs.length; f++) {
        const spec = rc.floorSpecs[f];
        const inc = spec.incomer!;
        const dbP = spec.circuits.reduce((a, c) => a + c.loadKw * c.demandFactor, 0);
        const dbQ = spec.circuits.reduce((a, c) => a + c.loadKw * c.demandFactor * Math.tan(Math.acos(c.powerFactor)), 0);
        const vdTapCable = indepIncomerVdPct(dbP, dbQ, inc.cableCsaMm2, inc.lengthM, inc.parallel ?? 1, rc.uRiser);
        const vdRiser = drops.floorVd[f];

        const rInc = byId.get(inc.id)!;
        assertClose(rInc.vdUpstreamPct, vdSource + vdRiser, `${rc.ctx} ${inc.id} vdUpstreamPct`);
        assertClose(rInc.vdPct, vdTapCable, `${rc.ctx} ${inc.id} vdPct`);
        assertClose(rInc.vdTotalPct, vdSource + vdRiser + vdTapCable, `${rc.ctx} ${inc.id} vdTotalPct`);

        for (const circ of spec.circuits) {
          const vdCirc = indepCircuitVdPct(circ.loadKw, circ.demandFactor, circ.powerFactor, circ.cableCsaMm2, circ.lengthM, circ.parallel ?? 1, rc.uRiser);
          const rCirc = byId.get(circ.id)!;
          assertClose(rCirc.vdUpstreamPct, vdSource + vdRiser + vdTapCable, `${rc.ctx} ${circ.id} vdUpstreamPct`);
          assertClose(rCirc.vdPct, vdCirc, `${rc.ctx} ${circ.id} vdPct`);
          assertClose(rCirc.vdTotalPct, vdSource + vdRiser + vdTapCable + vdCirc, `${rc.ctx} ${circ.id} vdTotalPct`);
        }
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 16: fault level at tap-off board = c*U / (sqrt3 * |Z_src + Z_bus + Z_tap|), longer feed never raises it', () => {
    const rng = makeRng(1616);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const rc = buildRiserCase(rng, i, {
        forceMode: 'boards',
        upstreamDrop: false,
        placeholderSource: false,
        minFloors: 1,
        maxFloors: 6,
        kwRange: [10, 70]
      });
      const s = sizeRiser(rc.project, rc.riser);
      if (!s.type) continue;

      const zSrc = indepTxZ(rc.sourceBoard.sourceKva!, rc.sourceBoard.sourceImpedancePct!, rc.uRiser, rc.sourceBoard.sourceXr);
      const results = evaluateProject(rc.project);
      const byId = new Map(results.map((r) => [r.feeder.id, r]));

      // Longer feed variation.
      const extraFeed = round2(randRange(rng, 2, 40));
      const longRiser: BusRiser = { ...rc.riser, feedM: rc.riser.feedM + extraFeed };
      const longProj: Project = { ...rc.project, busRisers: [longRiser] };
      const longById = new Map(evaluateProject(longProj).map((r) => [r.feeder.id, r]));

      for (let f = 0; f < rc.floorSpecs.length; f++) {
        const spec = rc.floorSpecs[f];
        const lenBus = rc.riser.feedM + Math.abs(rc.heights[f]);
        const zBus: Z = { r: (s.type.rMohmPerM * lenBus) / 1000, x: (s.type.xMohmPerM * lenBus) / 1000 };
        const inc = spec.incomer!;
        const zTap = indepCableZMax(inc.cableCsaMm2, inc.lengthM, inc.parallel ?? 1);

        const expAtTapOff = indepFaultKa(addZ(zSrc, zBus), rc.uRiser);
        const expAtBoard = indepFaultKa(addZ(addZ(zSrc, zBus), zTap), rc.uRiser);

        const rInc = byId.get(inc.id)!;
        assertClose(rInc.breakerFaultKA, expAtTapOff, `${rc.ctx} ${inc.id} tap-off breakerFaultKA`);

        const firstCirc = spec.circuits[0];
        const rCirc = byId.get(firstCirc.id)!;
        assertClose(rCirc.breakerFaultKA, expAtBoard, `${rc.ctx} ${spec.board!.id} board faultKA`);

        const rCircLong = longById.get(firstCirc.id)!;
        expect(rCircLong.breakerFaultKA, `${rc.ctx} ${spec.board!.id} longer feed (+${extraFeed}m)`).toBeLessThanOrEqual(rCirc.breakerFaultKA + 1e-12);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 17: moving a board to a higher floor never lowers its drop and never raises its fault level', () => {
    const rng = makeRng(1717);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const nFloors = randInt(rng, 2, 7);
      const b = makeBuilding(rng, 1, nFloors + 4);
      const sourceLevel = b.refs[b.sourceIdx];
      const abovePool = b.refs.slice(b.sourceIdx + 1);
      // Place boards on indices 0..nFloors-1, leaving higher levels free above the top board.
      const boardRefs = abovePool.slice(0, nFloors);
      const targetIdx = randInt(rng, 0, nFloors - 1);
      const higherRef = abovePool[nFloors + randInt(rng, 0, 3)];

      const voltageV = round2(randRange(rng, 380, 415));
      const mdb: Board = {
        id: 'MDB', name: 'MDB', sourceKva: pick(rng, TX_KVAS), sourceImpedancePct: round2(randRange(rng, 4, 7)),
        level: sourceLevel
      };
      const baseBoards: Board[] = [mdb];
      const feeders: Feeder[] = [];
      const riserFloors: RiserFloor[] = [];

      for (let k = 0; k < nFloors; k++) {
        const dbId = `DB-${k + 1}`;
        baseBoards.push({ id: dbId, name: dbId, upstreamId: 'MDB', level: boardRefs[k] });
        const kw = round2(randRange(rng, 10, 60));
        const pf = round2(randRange(rng, 0.7, 1));
        feeders.push({
          id: `INC-${k + 1}`, boardId: 'MDB', name: `To ${dbId}`, feedsBoardId: dbId,
          loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: round2(randRange(rng, 3, 12)),
          cableCsaMm2: pick(rng, TAP_CSA_LIST), cores: 4, breakerRatingA: 160, breakerIcuKa: 50
        });
        feeders.push({
          id: `C-${k + 1}`, boardId: dbId, name: `L${k + 1}`, loadKw: kw, demandFactor: round2(randRange(rng, 0.4, 1)),
          powerFactor: pf, lengthM: round2(randRange(rng, 5, 25)), cableCsaMm2: pick(rng, CSA_LIST),
          cores: 4, breakerRatingA: 100, breakerIcuKa: 25
        });
        riserFloors.push({ id: `F${k + 1}`, name: `Floor ${k + 1}`, boardId: dbId });
      }

      const riser: BusRiser = {
        id: 'R1', name: 'R1', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
        feedM: round2(randRange(rng, 5, 30)), floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2,
        floors: riserFloors
      };

      const projBefore: Project = {
        name: `MoveBefore-${i}`, voltageV, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
        building: b.building, boards: baseBoards, feeders, busRisers: [riser]
      };
      if (!sizeRiser(projBefore, riser).type) continue;

      const movedId = `DB-${targetIdx + 1}`;
      const movedBoards = baseBoards.map((bd) => (bd.id === movedId ? { ...bd, level: higherRef } : { ...bd }));
      const projAfter: Project = {
        ...projBefore, name: `MoveAfter-${i}`, boards: movedBoards, busRisers: [{ ...riser }]
      };

      const beforeRes = evaluateProject(projBefore).find((r) => r.feeder.id === `C-${targetIdx + 1}`)!;
      const afterRes = evaluateProject(projAfter).find((r) => r.feeder.id === `C-${targetIdx + 1}`)!;
      const ctx = `case=${i} moved=${movedId} from=${boardRefs[targetIdx].level} to=${higherRef.level}`;

      expect(afterRes.vdTotalPct, `${ctx} vdTotalPct must not drop`).toBeGreaterThanOrEqual(beforeRes.vdTotalPct - 1e-12);
      expect(afterRes.breakerFaultKA, `${ctx} faultKA must not rise`).toBeLessThanOrEqual(beforeRes.breakerFaultKA + 1e-12);
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

describe('busduct as a feeder conductor', () => {
  it('Rule 18: busductZ and busductLoop scaling with length and invariance to parallel runs', () => {
    const rng = makeRng(1818);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const rMohmPerM = round2(randRange(rng, 0.005, 0.5));
      const xMohmPerM = round2(randRange(rng, 0.005, 0.25));
      const peMohmPerM = rng() < 0.5 ? round2(randRange(rng, 0.005, 0.5)) : undefined;
      const ratingA = pick(rng, [400, 630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000]);
      const lengthM = round2(randRange(rng, 1, 200));
      const parallel = randInt(rng, 1, 5);
      const km = lengthM / 1000;
      const ctx = `case=${i} r=${rMohmPerM} x=${xMohmPerM} pe=${peMohmPerM} L=${lengthM} par=${parallel}`;

      const f: Feeder = {
        id: 'F1', boardId: 'MDB', name: 'Busduct', loadKw: 100, demandFactor: 1, powerFactor: 0.9,
        lengthM, cableCsaMm2: 240, parallel, cores: 4, breakerRatingA: 400, breakerIcuKa: 50,
        busduct: { rMohmPerM, xMohmPerM, ...(peMohmPerM !== undefined ? { peMohmPerM } : {}), ratingA }
      };

      const zMax = busductZ(f, 'max')!;
      const zMin = busductZ(f, 'min')!;
      const zOp = busductZ(f, 'op')!;
      const loop = busductLoop(f)!;

      assertClose(zMax.r, rMohmPerM * km, `${ctx} zMax.r`);
      assertClose(zMax.x, xMohmPerM * km, `${ctx} zMax.x`);
      assertClose(zMin.r, rMohmPerM * 1.24 * km, `${ctx} zMin.r`);
      assertClose(zMin.x, xMohmPerM * km, `${ctx} zMin.x`);
      assertClose(zOp.r, rMohmPerM * 1.2 * km, `${ctx} zOp.r`);
      assertClose(zOp.x, xMohmPerM * km, `${ctx} zOp.x`);
      assertClose(loop.r, (rMohmPerM + (peMohmPerM ?? rMohmPerM)) * 1.2 * km, `${ctx} loop.r`);
      assertClose(loop.x, xMohmPerM * km, `${ctx} loop.x`);

      // Twice the length = twice the impedance.
      const f2: Feeder = { ...f, lengthM: lengthM * 2 };
      assertClose(busductZ(f2, 'max')!.r, zMax.r * 2, `${ctx} 2L zMax.r`);
      assertClose(busductZ(f2, 'max')!.x, zMax.x * 2, `${ctx} 2L zMax.x`);
      assertClose(busductZ(f2, 'min')!.r, zMin.r * 2, `${ctx} 2L zMin.r`);
      assertClose(busductZ(f2, 'op')!.r, zOp.r * 2, `${ctx} 2L zOp.r`);
      assertClose(busductLoop(f2)!.r, loop.r * 2, `${ctx} 2L loop.r`);

      // Parallel runs do not change it.
      const fPar: Feeder = { ...f, parallel: parallel + 2 };
      assertClose(busductZ(fPar, 'max')!.r, zMax.r, `${ctx} par zMax.r`);
      assertClose(busductZ(fPar, 'min')!.r, zMin.r, `${ctx} par zMin.r`);
      assertClose(busductZ(fPar, 'op')!.r, zOp.r, `${ctx} par zOp.r`);
      assertClose(busductLoop(fPar)!.r, loop.r, `${ctx} par loop.r`);

      // Cable feeder returns undefined.
      const cable: Feeder = { ...f, busduct: undefined };
      expect(busductZ(cable, 'max'), `${ctx} cable zMax`).toBeUndefined();
      expect(busductLoop(cable), `${ctx} cable loop`).toBeUndefined();
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 19: circuit on a busduct drop formula and rating check', () => {
    const rng = makeRng(1919);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const u = round2(randRange(rng, 380, 415));
      const kw = round2(randRange(rng, 20, 600));
      const df = round2(randRange(rng, 0.3, 1));
      const pf = round2(randRange(rng, 0.5, 1));
      const lengthM = round2(randRange(rng, 2, 150));
      const rMohmPerM = round2(randRange(rng, 0.01, 0.25));
      const xMohmPerM = round2(randRange(rng, 0.01, 0.15));
      const ratingA = pick(rng, [250, 400, 630, 800, 1000, 1250, 1600]);
      const ambientC = round2(randRange(rng, 25, 60));
      const parallel = randInt(rng, 1, 4);

      const ib = (kw * df * 1000) / (SQRT3 * u * pf);
      const sin = Math.sqrt(Math.max(0, 1 - pf * pf));
      const expVdPct = ((SQRT3 * ib * (lengthM / 1000) * (1.2 * rMohmPerM * pf + xMohmPerM * sin)) / u) * 100;
      const breakerA = pick(rng, [250, 400, 630, 800, 1000, 1250]);

      const feeder: Feeder = {
        id: 'BD1', boardId: 'MDB', name: 'Busduct Load', loadKw: kw, demandFactor: df, powerFactor: pf,
        lengthM, cableCsaMm2: 16, parallel, cores: pick(rng, [3, 4] as const),
        breakerRatingA: breakerA, breakerIcuKa: 65,
        busduct: { rMohmPerM, xMohmPerM, ratingA }
      };
      const project: Project = {
        name: `BD-${i}`, voltageV: u, frequencyHz: 50, ambientC, vdLimitPct: 4, updatedAt: '',
        boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1600, sourceImpedancePct: 6 }],
        feeders: [feeder]
      };
      const res = evaluateFeeder(project, feeder);
      const ctx = `case=${i} U=${u} kw=${kw} df=${df} pf=${pf} L=${lengthM} r=${rMohmPerM} x=${xMohmPerM} ratingA=${ratingA}`;

      assertClose(res.ib, ib, `${ctx} ib`);
      assertClose(res.vdPct, expVdPct, `${ctx} vdPct`);
      expect(res.ampacity, `${ctx} ampacity === ratingA`).toBe(ratingA);
      if (Math.abs(ratingA - ib) > LIMIT_MARGIN) {
        expect(res.ampacityStatus, `${ctx} ampacityStatus`).toBe(ratingA >= ib ? 'ok' : 'bad');
      }
      if (Math.abs(breakerA - ib) > LIMIT_MARGIN && Math.abs(ratingA - breakerA) > LIMIT_MARGIN) {
        expect(res.protectionStatus, `${ctx} protectionStatus`).toBe(ib <= breakerA && breakerA <= ratingA ? 'ok' : 'bad');
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});

describe('board busbar withstand, data parsing and bad inputs', () => {
  it('Rule 20: busbarIcwCheck matches fault level, absent without Icw, assumed with placeholder source', () => {
    const rng = makeRng(2020);
    let checked = 0;
    let noneCount = 0;
    let assumedCount = 0;
    let okCount = 0;
    let failCount = 0;

    for (let i = 0; i < CASES; i++) {
      const u = round2(randRange(rng, 380, 415));
      const mode = i % 4; // 0: no icw, 1: assumed source, 2-3: transformer source
      const kva = pick(rng, TX_KVAS);
      const zPct = round2(randRange(rng, 4, 8));
      const xr = round2(randRange(rng, 3, 10));
      const icwKa = mode === 0 ? (i % 8 === 0 ? 0 : undefined) : round2(randRange(rng, 10, 80));

      const board: Board = {
        id: 'MDB', name: 'MDB',
        ...(mode === 1 ? {} : { sourceKva: kva, sourceImpedancePct: zPct, sourceXr: xr }),
        ...(icwKa !== undefined ? { busbarIcwKa: icwKa } : {})
      };
      const project: Project = {
        name: `ICW-${i}`, voltageV: u, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
        boards: [board], feeders: []
      };
      const chk = busbarIcwCheck(project, board);
      const ctx = `case=${i} mode=${mode} U=${u} icw=${icwKa}`;

      if (mode === 0) {
        expect(chk, `${ctx} expected undefined`).toBeUndefined();
        noneCount++;
        checked++;
      } else if (mode === 1) {
        expect(chk, `${ctx} expected check`).toBeDefined();
        expect(chk!.assumed, `${ctx} expected assumed=true`).toBe(true);
        assumedCount++;
        checked++;
      } else {
        const expIk = indepFaultKa(indepTxZ(kva, zPct, u, xr), u);
        expect(chk, `${ctx} expected check`).toBeDefined();
        assertClose(chk!.faultKa, expIk, `${ctx} faultKa`);
        expect(chk!.assumed, `${ctx} expected assumed=undefined`).toBeUndefined();
        if (Math.abs(icwKa! - expIk) > LIMIT_MARGIN) {
          const want = icwKa! >= expIk;
          expect(chk!.ok, `${ctx} icw=${icwKa} ik=${expIk}`).toBe(want);
          if (want) okCount++;
          else failCount++;
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
    expect(noneCount).toBeGreaterThan(50);
    expect(assumedCount).toBeGreaterThan(50);
    expect(okCount).toBeGreaterThan(30);
    expect(failCount).toBeGreaterThan(30);
  });

  it('Rule 21: busbarTypeFrom round trip and rejection of zero, negative or missing required fields', () => {
    const rng = makeRng(2121);
    let checked = 0;
    for (let i = 0; i < CASES; i++) {
      const ratingA = pick(rng, [630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000]);
      const csaMm2 = randInt(rng, 200, 3500);
      const rMohmPerM = round2(randRange(rng, 0.01, 0.2));
      const xMohmPerM = round2(randRange(rng, 0.005, 0.08));
      const icwKa = randInt(rng, 25, 120);
      const widthMm = randInt(rng, 100, 300);
      const heightMm = randInt(rng, 80, 500);
      const kgPerM = round2(randRange(rng, 8, 90));
      const ctx = `case=${i} rating=${ratingA} csa=${csaMm2} r=${rMohmPerM}`;

      // Round trip with varied formatting: numbers, numeric text, thousands separators, units and spaces.
      const fmtInt = (n: number, unit: string) => {
        const mode = randInt(rng, 0, 4);
        const withSep = n >= 1000 ? `${Math.floor(n / 1000)},${String(n % 1000).padStart(3, '0')}` : String(n);
        if (mode === 0) return n;
        if (mode === 1) return String(n);
        if (mode === 2) return withSep;
        if (mode === 3) return `  ${withSep} ${unit}  `;
        return `${n}${unit}`;
      };
      const fmtDec = (n: number, unit: string) => {
        const mode = randInt(rng, 0, 2);
        if (mode === 0) return n;
        if (mode === 1) return ` ${n} `;
        return `${n} ${unit}`;
      };

      const row = [
        fmtInt(ratingA, 'A'),
        fmtInt(csaMm2, 'mm'),
        fmtDec(rMohmPerM, 'mΩ/m'),
        fmtDec(xMohmPerM, 'mΩ/m'),
        fmtInt(icwKa, 'kA'),
        fmtInt(widthMm, 'mm'),
        fmtInt(heightMm, 'mm'),
        fmtDec(kgPerM, 'kg/m')
      ];
      const parsed = busbarTypeFrom(row);
      expect(parsed, `${ctx} row=${JSON.stringify(row)}`).not.toBeNull();
      assertClose(parsed!.ratingA, ratingA, `${ctx} ratingA`);
      assertClose(parsed!.csaMm2, csaMm2, `${ctx} csaMm2`);
      assertClose(parsed!.rMohmPerM, rMohmPerM, `${ctx} rMohmPerM`);
      assertClose(parsed!.xMohmPerM, xMohmPerM, `${ctx} xMohmPerM`);
      assertClose(parsed!.icwKa, icwKa, `${ctx} icwKa`);
      assertClose(parsed!.widthMm, widthMm, `${ctx} widthMm`);
      assertClose(parsed!.heightMm, heightMm, `${ctx} heightMm`);
      assertClose(parsed!.kgPerM, kgPerM, `${ctx} kgPerM`);

      // Zero, negative or missing rating, area or resistance must give null.
      const badCol = i % 3;
      const badKind = Math.floor(i / 3) % 4; // 0: zero, 1: negative number, 2: negative string, 3: missing/empty
      const badVal: string | number = badKind === 0 ? 0 : badKind === 1 ? -Math.abs(badCol === 2 ? rMohmPerM : ratingA) : badKind === 2 ? `-${badCol === 2 ? rMohmPerM : ratingA}` : '';
      const badRow: (string | number)[] = [ratingA, csaMm2, rMohmPerM, xMohmPerM, icwKa, widthMm, heightMm, kgPerM];
      badRow[badCol] = badVal;
      const badParsed = busbarTypeFrom(badRow);
      expect(badParsed, `${ctx} badRow=${JSON.stringify(badRow)} must be null`).toBeNull();
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 22: bad inputs (NaN, zero, negative) never throw or give ok/icwOk with NaN, NaN busway, or unnoted non-finite elements', () => {
    const rng = makeRng(2222);
    let checked = 0;
    const fields = ['kw', 'feedM', 'floorHeightM', 'voltageV', 'diversity', 'ambientC', 'elementM', 'count'] as const;
    const badValues = [NaN, 0, -10] as const;

    for (let i = 0; i < CASES; i++) {
      const field = fields[i % fields.length];
      const bad = badValues[Math.floor(i / fields.length) % badValues.length];
      const rc = buildRiserCase(rng, i, { forceMode: 'typed', forceDirection: 'one', minFloors: 2, maxFloors: 5, kwRange: [20, 60] });

      let voltageV = rc.project.voltageV;
      const riser: BusRiser = { ...rc.riser, floors: rc.riser.floors.map((f) => ({ ...f })) };
      if (field === 'kw') riser.floors[0].kw = bad;
      else if (field === 'feedM') riser.feedM = bad;
      else if (field === 'floorHeightM') riser.floorHeightM = bad;
      else if (field === 'voltageV') voltageV = bad;
      else if (field === 'diversity') riser.diversity = bad;
      else if (field === 'ambientC') riser.ambientC = bad;
      else if (field === 'elementM') riser.elementM = bad;
      else if (field === 'count') riser.floors[0].count = bad;

      const boards = rc.project.boards.map((b) => (b.id === rc.sourceBoard.id ? { ...b, voltageV: undefined } : { ...b }));
      const proj: Project = { ...rc.project, voltageV, boards, busRisers: [riser] };
      const ctx = `case=${i} field=${field} val=${String(bad)}`;

      let res: ReturnType<typeof sizeRiser>;
      let vd: ReturnType<typeof riserVd>;
      try {
        res = sizeRiser(proj, riser);
        vd = riserVd(proj, riser);
      } catch (err) {
        expect.fail(`${ctx} threw: ${String(err)}`);
      }

      const figures = [res!.demandKw, res!.demandKva, res!.designA, res!.vdTopPct, res!.lengthM, res!.elements, vd!.exactTopPct, vd!.uniformTopPct];
      const hasNaN = figures.some((x) => Number.isNaN(x));
      if (hasNaN) {
        expect(vd!.status, `${ctx} status must not be ok when a figure is NaN`).not.toBe('ok');
        expect(res!.icwOk, `${ctx} icwOk must not be true when a figure is NaN`).not.toBe(true);
      }
      if (Number.isNaN(res!.designA)) {
        expect(res!.type, `${ctx} must not pick busway for NaN current`).toBeUndefined();
      }
      if (!Number.isFinite(res!.elements)) {
        expect(
          res!.notes.some((n) => /element|length|invalid|missing|nan/i.test(n)),
          `${ctx} non-finite elements=${res!.elements} without note`
        ).toBe(true);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });

  it('Rule 23: empty floors, deleted board, or duplicate board on two floors', () => {
    const rng = makeRng(2323);
    let checked = 0;

    for (let i = 0; i < CASES; i++) {
      const kind = i % 3; // 0: no floors, 1: deleted board, 2: same board on two floors
      const u = round2(randRange(rng, 380, 415));
      const mdb: Board = { id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 };

      if (kind === 0) {
        const riser: BusRiser = {
          id: 'R0', name: 'Empty', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
          feedM: round2(randRange(rng, 5, 30)), floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2,
          floors: []
        };
        const proj: Project = {
          name: `Empty-${i}`, voltageV: u, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
          boards: [mdb], feeders: [], busRisers: [riser]
        };
        const res = sizeRiser(proj, riser);
        const vd = riserVd(proj, riser);
        expect(res.tapOffs, `case=${i} empty tapOffs`).toBe(0);
        expect(res.connectedKw, `case=${i} empty connectedKw`).toBe(0);
        expect(res.demandKw, `case=${i} empty demandKw`).toBe(0);
        expect(Number.isFinite(vd.exactTopPct), `case=${i} empty exactTopPct finite`).toBe(true);
        checked++;
      } else if (kind === 1) {
        const missingId = `DB-DEL-${i}`;
        const riser: BusRiser = {
          id: 'RDEL', name: 'Deleted board', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
          feedM: 10, floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2,
          floors: [
            { id: 'F1', name: 'L1', boardId: missingId },
            { id: 'F2', name: 'L2', kw: round2(randRange(rng, 20, 80)), pf: 0.9 }
          ]
        };
        const proj: Project = {
          name: `Del-${i}`, voltageV: u, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
          boards: [mdb], feeders: [], busRisers: [riser]
        };
        const res = sizeRiser(proj, riser);
        riserVd(proj, riser);
        expect(
          res.notes.some((n) => n.includes(missingId) || /missing|deleted|removed|not found/i.test(n)),
          `case=${i} deleted board ${missingId} disappeared without a note (notes=${JSON.stringify(res.notes)})`
        ).toBe(true);
        checked++;
      } else {
        const db: Board = { id: 'DB-DUP', name: 'DB-DUP', upstreamId: 'MDB' };
        const kw = round2(randRange(rng, 20, 80));
        const df = round2(randRange(rng, 0.5, 1));
        const circ: Feeder = {
          id: 'C1', boardId: 'DB-DUP', name: 'Load', loadKw: kw, demandFactor: df, powerFactor: 0.9,
          lengthM: 15, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 25
        };
        const inc: Feeder = {
          id: 'INC1', boardId: 'MDB', name: 'To DB-DUP', feedsBoardId: 'DB-DUP',
          loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 8, cableCsaMm2: 50,
          cores: 4, breakerRatingA: 125, breakerIcuKa: 50
        };
        const pq = indepBoardPQ(db, [circ]);
        const riser: BusRiser = {
          id: 'RDUP', name: 'Dup board', sourceBoardId: 'MDB', material: pick(rng, MATERIALS),
          feedM: 10, floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2,
          floors: [
            { id: 'F1', name: 'L1', boardId: 'DB-DUP' },
            { id: 'F2', name: 'L2', boardId: 'DB-DUP' }
          ]
        };
        const proj: Project = {
          name: `Dup-${i}`, voltageV: u, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
          boards: [mdb, db], feeders: [inc, circ], busRisers: [riser]
        };
        const res = sizeRiser(proj, riser);
        riserVd(proj, riser);
        expect(
          res.connectedKw,
          `case=${i} DB-DUP (mdlKw=${pq.kw}) counted twice: connectedKw=${res.connectedKw}`
        ).toBeLessThanOrEqual(pq.kw + 1e-9);
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(MIN_CHECKED);
  });
});
