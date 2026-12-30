import { describe, expect, it } from 'vitest';
import {
  newProject,
  settingsOf,
  type Board,
  type GridSource,
  type MvRelay,
  type Project,
  type RelayCurve,
  type Rmu,
  type StudySettings
} from '../types';
import {
  formatFusePoints,
  fuseTimeS,
  lvBreakerTimeAtS,
  mvGradingChains,
  parseFusePoints,
  relayEarthTimeS,
  relayTimeS,
  type GradingBoardFaults,
  type MvGradingChain
} from './mvGrading';
import { applyMvProposals, suggestMvSettings, type MvProposal } from './mvGradingSuggest';
import { mvGradingChart } from './mvGradingChart';

const SQRT3 = Math.sqrt(3);
const REL_TOL = 1e-9;
const BOUNDARY_TOL = 1e-6;
const CASES = 500;
const MIN_COMPARED = 200;

const BASE_PROJECT = newProject('MV Grading Rules');

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

const randRange = (r: Rng, lo: number, hi: number): number => lo + r() * (hi - lo);
const randInt = (r: Rng, lo: number, hi: number): number => Math.floor(randRange(r, lo, hi + 1));
const pick = <T>(r: Rng, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
const chance = (r: Rng, p: number): boolean => r() < p;

function shuffle<T>(r: Rng, xs: readonly T[]): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const isPos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNeg = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function relClose(actual: number, expected: number, tol = REL_TOL): boolean {
  if (actual === expected) return true;
  if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
  const scale = Math.max(Math.abs(actual), Math.abs(expected), 1e-12);
  return Math.abs(actual - expected) <= tol * scale;
}

function nearBoundary(value: number, limit: number): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(limit)) return false;
  const scale = Math.max(Math.abs(limit), 1e-12);
  return Math.abs(value - limit) <= BOUNDARY_TOL * scale;
}

function nearRelayThresholds(r: MvRelay | undefined, currentA: number): boolean {
  if (!r) return false;
  if (isPos(r.pickupA) && nearBoundary(currentA, r.pickupA)) return true;
  if (isPos(r.highSetA) && nearBoundary(currentA, r.highSetA)) return true;
  return false;
}

function nearEarthThresholds(r: MvRelay | undefined, currentA: number): boolean {
  if (!r) return false;
  return isPos(r.earthPickupA) && nearBoundary(currentA, r.earthPickupA);
}

// ---- Independent reference equations -----------------------------------------------------------------------

const INDEP_CURVES: Record<Exclude<RelayCurve, 'DT'>, { k: number; a: number }> = {
  SI: { k: 0.14, a: 0.02 },
  VI: { k: 13.5, a: 1 },
  EI: { k: 80, a: 2 },
  LTI: { k: 120, a: 1 }
};

function indepIdmtS(
  curve: RelayCurve | undefined,
  pickupA: number | undefined,
  tms: number | undefined,
  currentA: number
): number | undefined {
  if (!isPos(pickupA) || !isPos(currentA) || currentA <= pickupA) return undefined;
  const c: RelayCurve = curve ?? 'SI';
  if (c === 'DT') return isNonNeg(tms) ? tms : undefined;
  if (!isPos(tms)) return undefined;
  const { k, a } = INDEP_CURVES[c];
  const denom = Math.pow(currentA / pickupA, a) - 1;
  return denom > 0 ? (tms * k) / denom : undefined;
}

function indepRelayTimeS(r: MvRelay, currentA: number): number | undefined {
  if (!isPos(currentA)) return undefined;
  let t = indepIdmtS(r.curve, r.pickupA, r.tms, currentA);
  if (isPos(r.highSetA) && currentA >= r.highSetA) {
    const delay = isNonNeg(r.highSetDelayS) ? r.highSetDelayS : 0.05;
    t = t === undefined ? delay : Math.min(t, delay);
  }
  return t;
}

function indepRelayEarthTimeS(r: MvRelay, currentA: number): number | undefined {
  return indepIdmtS(r.earthCurve ?? r.curve, r.earthPickupA, r.earthTms, currentA);
}

function indepCleanFusePoints(points?: { a: number; s: number }[]): { a: number; s: number }[] {
  if (!points?.length) return [];
  const sorted = points.filter((p) => isPos(p.a) && isPos(p.s)).sort((x, y) => x.a - y.a);
  const out: { a: number; s: number }[] = [];
  for (const p of sorted) {
    if (!out.length || p.a > out[out.length - 1].a) out.push(p);
  }
  return out;
}

function indepFuseTimeS(fuseA: number, currentA: number, points?: { a: number; s: number }[]): number {
  if (!isPos(currentA)) return Infinity;
  const pts = indepCleanFusePoints(points);
  if (pts.length >= 2) {
    let i = 0;
    if (currentA >= pts[pts.length - 1].a) {
      i = pts.length - 2;
    } else if (currentA > pts[0].a) {
      while (i < pts.length - 2 && currentA > pts[i + 1].a) i++;
    }
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const frac = (Math.log(currentA) - Math.log(p0.a)) / (Math.log(p1.a) - Math.log(p0.a));
    const t = Math.exp(Math.log(p0.s) + frac * (Math.log(p1.s) - Math.log(p0.s)));
    return Math.max(0.01, t);
  }
  if (!isPos(fuseA)) return Infinity;
  const m = currentA / fuseA;
  if (m < 2) return Infinity;
  return Math.max(0.01, 10 * Math.pow(2.5 / m, 4));
}

function indepLvBreakerTimeAtS(board: Board, lvCurrentA: number): number | undefined {
  const inc = board.incomerBreaker;
  const rating = board.ratedCurrentA ?? (!board.upstreamId ? board.supply?.ratingA : undefined);
  if (!inc || !isPos(rating) || !isPos(lvCurrentA)) return undefined;
  const ir = rating * (isPos(board.protection?.irSetting) ? board.protection!.irSetting! : 1);
  if (typeof inc.iiMultiple === 'number' && isPos(inc.iiMultiple) && lvCurrentA >= inc.iiMultiple * ir) {
    return 0.02;
  }
  if (isPos(inc.isdMultiple) && lvCurrentA >= inc.isdMultiple * ir) {
    return isNonNeg(inc.tsdS) ? inc.tsdS : 0.1;
  }
  return undefined;
}

function indepFlcMvA(kva: number, mvKv: number): number {
  return kva / (SQRT3 * mvKv);
}

function indepLvToMvKa(lvKa: number, lvKv: number, mvKv: number): number {
  return lvKa * (lvKv / mvKv);
}

function indepGridFaultKa(g: GridSource | undefined): number | undefined {
  if (!g || !isPos(g.kv)) return undefined;
  if (isPos(g.faultMva)) return g.faultMva / (SQRT3 * g.kv);
  if (isPos(g.faultKa)) return g.faultKa;
  return undefined;
}

function indepHasPhaseRelay(r: MvRelay | undefined): r is MvRelay {
  if (!r) return false;
  const hasIdmt = isPos(r.pickupA) && ((r.curve === 'DT' && isNonNeg(r.tms)) || isPos(r.tms));
  return hasIdmt || isPos(r.highSetA);
}

function indepHasEarthTimed(r: MvRelay | undefined): r is MvRelay {
  if (!r || !isPos(r.earthPickupA)) return false;
  const c = r.earthCurve ?? r.curve ?? 'SI';
  return c === 'DT' ? isNonNeg(r.earthTms) : isPos(r.earthTms);
}

function indepTeeKind(rmu: Rmu): 'relay' | 'fuse' | undefined {
  if (rmu.tOff === 'vcb' && indepHasPhaseRelay(rmu.relay)) return 'relay';
  if (rmu.tOff === 'fuse' && (isPos(rmu.fuseA) || indepCleanFusePoints(rmu.fusePoints).length >= 2)) return 'fuse';
  return undefined;
}

function indepTeeTimeS(rmu: Rmu, currentA: number): number {
  const kind = indepTeeKind(rmu);
  if (kind === 'relay') return indepRelayTimeS(rmu.relay!, currentA) ?? Infinity;
  if (kind === 'fuse') return indepFuseTimeS(rmu.fuseA ?? 0, currentA, rmu.fusePoints);
  return Infinity;
}

function indepPickupStepA(ctRatio: string | undefined): number {
  const m = ctRatio?.match(/^\s*([0-9.]+)\s*\//);
  const v = m ? Number(m[1]) : NaN;
  return isPos(v) ? Math.round(v * 0.05 * 100) / 100 : 5;
}

// ---- Random generators -------------------------------------------------------------------------------------

const CURVES: readonly (RelayCurve | undefined)[] = ['SI', 'VI', 'EI', 'LTI', 'DT', undefined];
const CT_RATIOS = ['100/5', '150/5', '200/5', '300/5', '400/5', '600/5', '800/5', '1000/5', '1200/1'];
const MV_KVS = [11, 22, 33] as const;
const KVAS = [315, 500, 630, 800, 1000, 1250, 1600, 2000, 2500] as const;

function randomFusePoints(r: Rng, count = randInt(r, 2, 5)): { a: number; s: number }[] {
  const pts: { a: number; s: number }[] = [];
  let a = randRange(r, 30, 150);
  let s = randRange(r, 5, 80);
  for (let i = 0; i < count; i++) {
    pts.push({ a: Math.round(a * 10) / 10, s: Math.round(s * 1000) / 1000 });
    a *= randRange(r, 1.35, 2.4);
    s *= randRange(r, 0.05, 0.45);
  }
  return pts;
}

interface RelayGenOpts {
  allowHighSet?: boolean;
  allowMissingField?: boolean;
  forceEarth?: boolean;
  pickupRange?: [number, number];
  tmsRange?: [number, number];
  earthPickupRange?: [number, number];
}

function randomRelay(r: Rng, opts: RelayGenOpts = {}): MvRelay {
  const {
    allowHighSet = true,
    allowMissingField = true,
    forceEarth = false,
    pickupRange = [20, 600],
    tmsRange = [0.05, 1.2],
    earthPickupRange = [10, 400]
  } = opts;
  const curve = pick(r, CURVES);
  const relay: MvRelay = {};
  if (curve !== undefined) relay.curve = curve;
  if (chance(r, 0.5)) relay.ctRatio = pick(r, CT_RATIOS);

  const pickupA = Math.round(randRange(r, pickupRange[0], pickupRange[1]) * 10) / 10;
  const tms = Math.round(randRange(r, tmsRange[0], tmsRange[1]) * 1000) / 1000;
  relay.pickupA = pickupA;
  relay.tms = tms;

  if (allowHighSet && chance(r, 0.35)) {
    relay.highSetA = Math.round(pickupA * randRange(r, 3, 25));
    if (chance(r, 0.7)) relay.highSetDelayS = Math.round(randRange(r, 0.02, 0.3) * 100) / 100;
  }

  if (forceEarth || chance(r, 0.55)) {
    relay.earthPickupA = Math.round(randRange(r, earthPickupRange[0], earthPickupRange[1]) * 10) / 10;
    relay.earthTms = Math.round(randRange(r, 0.05, 1.0) * 1000) / 1000;
    if (chance(r, 0.5)) {
      const ec = pick(r, CURVES);
      if (ec !== undefined) relay.earthCurve = ec;
    }
  }

  if (allowMissingField && chance(r, 0.12)) {
    const omit = pick(r, ['pickupA', 'tms', 'earthPickupA', 'earthTms'] as const);
    delete relay[omit];
  }

  return relay;
}

function randomStudySettings(r: Rng): Required<Pick<StudySettings, 'gradingMarginRelayS' | 'gradingMarginFuseS' | 'inrushMultiple' | 'inrushTimeS'>> {
  return {
    gradingMarginRelayS: Math.round(randRange(r, 0.2, 0.5) * 100) / 100,
    gradingMarginFuseS: Math.round(randRange(r, 0.2, 0.5) * 100) / 100,
    inrushMultiple: Math.round(randRange(r, 8, 14) * 10) / 10,
    inrushTimeS: Math.round(randRange(r, 0.05, 0.2) * 100) / 100
  };
}

interface NetworkGenOpts {
  gridCount?: number;
  rmuCount?: number;
  boardCount?: number;
  forceVcb?: boolean;
  forceFuse?: boolean;
  forceEarthFault?: boolean;
  forceIncomer?: boolean;
  forceUpstream?: boolean;
  allowHighSet?: boolean;
  allowMissingField?: boolean;
  forceSharedRmu?: boolean;
  passResults?: boolean;
}

interface GeneratedNetwork {
  project: Project;
  results?: Record<string, GradingBoardFaults>;
}

function randomNetwork(r: Rng, opts: NetworkGenOpts = {}): GeneratedNetwork {
  const nGrids = opts.gridCount ?? randInt(r, 1, 2);
  const nRmus = opts.rmuCount ?? randInt(r, 1, 3);
  const minBoards = opts.forceSharedRmu ? Math.max(2, nRmus) : 1;
  const nBoards = opts.boardCount ?? randInt(r, Math.min(minBoards, 4), 4);
  const voltageV = Math.round(randRange(r, 380, 415));

  const gridSources: GridSource[] = [];
  for (let i = 0; i < nGrids; i++) {
    const kv = pick(r, MV_KVS);
    const g: GridSource = {
      id: `GRID-${i + 1}`,
      name: `GRID-${i + 1}`,
      kv
    };
    if (chance(r, 0.7)) {
      g.faultMva = Math.round(randRange(r, 100, 1000));
    } else {
      const mva = randRange(r, 100, 1000);
      g.faultKa = Math.round((mva / (SQRT3 * kv)) * 100) / 100;
    }
    if (opts.forceEarthFault || chance(r, 0.6)) {
      g.earthFaultA = Math.round(randRange(r, 100, 1500));
    }
    if (opts.forceIncomer || chance(r, 0.65)) {
      g.incomerRelay = randomRelay(r, {
        allowHighSet: opts.allowHighSet,
        allowMissingField: opts.allowMissingField,
        forceEarth: opts.forceEarthFault && chance(r, 0.8),
        pickupRange: [40, 600],
        tmsRange: [0.1, 1.0],
        earthPickupRange: [15, 500]
      });
    }
    if (opts.forceUpstream || chance(r, 0.6)) {
      g.upstreamRelay = randomRelay(r, {
        allowHighSet: opts.allowHighSet,
        allowMissingField: opts.allowMissingField,
        forceEarth: opts.forceEarthFault && chance(r, 0.8),
        pickupRange: [80, 900],
        tmsRange: [0.2, 1.2],
        earthPickupRange: [20, 500]
      });
    }
    gridSources.push(g);
  }

  const rmus: Rmu[] = [];
  for (let i = 0; i < nRmus; i++) {
    const sourceId = gridSources[i % nGrids].id;
    const isFuse = opts.forceFuse ? true : opts.forceVcb ? false : chance(r, 0.35);
    const rmu: Rmu = {
      name: `RMU-${i + 1}`,
      config: 'RRT',
      sourceId,
      tOff: isFuse ? 'fuse' : 'vcb'
    };
    if (isFuse) {
      rmu.fuseA = Math.round(randRange(r, 16, 300));
      if (chance(r, 0.35)) rmu.fusePoints = randomFusePoints(r);
    } else {
      rmu.relay = randomRelay(r, {
        allowHighSet: opts.allowHighSet,
        allowMissingField: opts.allowMissingField,
        forceEarth: opts.forceEarthFault && chance(r, 0.85),
        pickupRange: [15, 250],
        tmsRange: [0.05, 0.8],
        earthPickupRange: [10, 400]
      });
    }
    rmus.push(rmu);
  }

  const boards: Board[] = [];
  for (let i = 0; i < nBoards; i++) {
    let rmuName: string;
    if (opts.forceSharedRmu && i < 2) {
      rmuName = rmus[0].name;
    } else {
      rmuName = rmus[i % nRmus].name;
    }
    const sourceKva = pick(r, KVAS);
    const ratedCurrentA = Math.round(randRange(r, 400, 4000));
    const isdMultiple = Math.round(randRange(r, 2, 10) * 10) / 10;
    const tsdS = Math.round(randRange(r, 0.05, 0.4) * 100) / 100;
    const iiMultiple: number | 'off' = chance(r, 0.5) ? Math.round(randRange(r, 6, 18) * 10) / 10 : 'off';
    const board: Board = {
      id: `MDB-${i + 1}`,
      name: `MDB-${i + 1}`,
      kind: 'MDB',
      rmu: rmuName,
      sourceKva,
      sourceImpedancePct: Math.round(randRange(r, 4, 7) * 10) / 10,
      vectorGroup: chance(r, 0.8) ? 'Dyn11' : 'Yyn0',
      ratedCurrentA,
      incomerDevice: 'ACB',
      incomerBreaker: { icuKa: 65, isdMultiple, tsdS, iiMultiple }
    };
    if (chance(r, 0.5)) {
      board.protection = { irSetting: Math.round(randRange(r, 0.4, 1.0) * 100) / 100 };
    }
    boards.push(board);
  }

  const project: Project = {
    ...BASE_PROJECT,
    voltageV,
    studySettings: randomStudySettings(r),
    gridSources,
    rmus,
    boards,
    feeders: []
  };

  let results: Record<string, GradingBoardFaults> | undefined;
  const shouldPass = opts.passResults ?? chance(r, 0.85);
  if (shouldPass) {
    results = {};
    for (const b of boards) {
      const ikMaxKa = Math.round(randRange(r, 10, 60) * 100) / 100;
      const ikMinKa = Math.round(ikMaxKa * randRange(r, 0.3, 0.9) * 100) / 100;
      results[b.id] = { ikMaxKa, ikMinKa };
    }
  }

  return { project, results };
}

function cloneProject(p: Project): Project {
  return structuredClone(p);
}

function collectAllSuggestions(project: Project): {
  chains: MvGradingChain[];
  proposals: MvProposal[];
  unmet: string[];
} {
  const chains = mvGradingChains(project);
  const proposals: MvProposal[] = [];
  const seenKey = new Set<string>();
  const unmetSet = new Set<string>();
  for (const ch of chains) {
    const s = suggestMvSettings(project, ch);
    for (const pr of s.proposals) {
      const key = ('rmu' in pr.target ? `rmu:${pr.target.rmu}` : `grid:${pr.target.gridId}`) + `:${pr.field}`;
      if (!seenKey.has(key)) {
        seenKey.add(key);
        proposals.push(pr);
      }
    }
    for (const u of s.unmet) unmetSet.add(u);
  }
  return { chains, proposals, unmet: [...unmetSet] };
}

/** Whether a line names the check by its code, such as (G4) or (G2, G4); the G5 minimum-fault line has none. */
function checkMatchesUnmet(label: string, unmetLines: string[]): boolean {
  const code = label.slice(0, 2);
  return unmetLines.some((u) => new RegExp(`\\([^)]*\\b${code}\\b[^)]*\\)`).test(u) || (code === 'G5' && u.includes('minimum fault')));
}

// ============================================================================================================
// Devices (Rules 1–4)
// ============================================================================================================

describe('MV grading rules: devices', () => {
  it('relayTimeS and relayEarthTimeS match the independent curve and return undefined at or below pick-up', () => {
    const r = rng(101);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const relay = randomRelay(r, { allowHighSet: true, allowMissingField: true, forceEarth: true });
      const ctx = () => `case ${i}: ${JSON.stringify({ relay })}`;

      // At and below phase pick-up (without an active high-set at that current)
      if (isPos(relay.pickupA)) {
        for (const mult of [0.5, 1.0]) {
          const cur = relay.pickupA * mult;
          if (!(isPos(relay.highSetA) && cur >= relay.highSetA)) {
            expect(relayTimeS(relay, cur), `${ctx()} current=${cur}`).toBeUndefined();
          }
        }
      }
      // At and below earth pick-up
      if (isPos(relay.earthPickupA)) {
        for (const mult of [0.5, 1.0]) {
          const cur = relay.earthPickupA * mult;
          expect(relayEarthTimeS(relay, cur), `${ctx()} earthCurrent=${cur}`).toBeUndefined();
        }
      }

      // Random operating current for phase
      const curPhase = randRange(r, 10, 10000);
      if (!nearRelayThresholds(relay, curPhase)) {
        const actual = relayTimeS(relay, curPhase);
        const expected = indepRelayTimeS(relay, curPhase);
        if (expected === undefined) {
          expect(actual, `${ctx()} curPhase=${curPhase}`).toBeUndefined();
        } else {
          expect(actual, `${ctx()} curPhase=${curPhase}`).toBeDefined();
          expect(relClose(actual!, expected), `${ctx()} curPhase=${curPhase} actual=${actual} expected=${expected}`).toBe(true);
        }
        compared++;
      }

      // Random operating current for earth
      const curEarth = randRange(r, 5, 5000);
      if (!nearEarthThresholds(relay, curEarth)) {
        const actual = relayEarthTimeS(relay, curEarth);
        const expected = indepRelayEarthTimeS(relay, curEarth);
        if (expected === undefined) {
          expect(actual, `${ctx()} curEarth=${curEarth}`).toBeUndefined();
        } else {
          expect(actual, `${ctx()} curEarth=${curEarth}`).toBeDefined();
          expect(relClose(actual!, expected), `${ctx()} curEarth=${curEarth} actual=${actual} expected=${expected}`).toBe(true);
        }
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('relay time never rises when current rises, never falls when TMS rises, and never falls when pick-up rises', () => {
    const r = rng(102);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const relay = randomRelay(r, { allowHighSet: true, allowMissingField: false, forceEarth: true });
      const pickup = relay.pickupA!;
      const tms = relay.tms!;

      // Current rises: t(I2) <= t(I1)
      const i1 = pickup * randRange(r, 1.05, 10);
      const i2 = i1 * randRange(r, 1.05, 5);
      const tI1 = relayTimeS(relay, i1) ?? Infinity;
      const tI2 = relayTimeS(relay, i2) ?? Infinity;
      expect(
        tI2 <= tI1 * (1 + REL_TOL),
        `case ${i}: current rise relay=${JSON.stringify(relay)} i1=${i1} t1=${tI1} i2=${i2} t2=${tI2}`
      ).toBe(true);

      // TMS rises: t(tms2) >= t(tms1)
      const tms2 = tms * randRange(r, 1.05, 3);
      const tT1 = relayTimeS(relay, i1) ?? Infinity;
      const tT2 = relayTimeS({ ...relay, tms: tms2 }, i1) ?? Infinity;
      expect(
        tT2 >= tT1 * (1 - REL_TOL),
        `case ${i}: tms rise relay=${JSON.stringify(relay)} tms2=${tms2} i=${i1} t1=${tT1} t2=${tT2}`
      ).toBe(true);

      // Pick-up rises: t(pickup2) >= t(pickup1)
      const pickup2 = pickup * randRange(r, 1.05, 3);
      const tP1 = relayTimeS(relay, i2) ?? Infinity;
      const tP2 = relayTimeS({ ...relay, pickupA: pickup2 }, i2) ?? Infinity;
      expect(
        tP2 >= tP1 * (1 - REL_TOL),
        `case ${i}: pickup rise relay=${JSON.stringify(relay)} pickup2=${pickup2} i=${i2} t1=${tP1} t2=${tP2}`
      ).toBe(true);

      // Same direction checks for earth fault relay
      const ep = relay.earthPickupA!;
      const etms = relay.earthTms!;
      const ie1 = ep * randRange(r, 1.05, 10);
      const ie2 = ie1 * randRange(r, 1.05, 5);
      const te1 = relayEarthTimeS(relay, ie1) ?? Infinity;
      const te2 = relayEarthTimeS(relay, ie2) ?? Infinity;
      expect(te2 <= te1 * (1 + REL_TOL), `case ${i}: earth current rise`).toBe(true);
      const teT2 = relayEarthTimeS({ ...relay, earthTms: etms * 1.5 }, ie1) ?? Infinity;
      expect(teT2 >= te1 * (1 - REL_TOL), `case ${i}: earth tms rise`).toBe(true);
      const teP2 = relayEarthTimeS({ ...relay, earthPickupA: ep * 1.5 }, ie2) ?? Infinity;
      expect(teP2 >= te2 * (1 - REL_TOL), `case ${i}: earth pickup rise`).toBe(true);

      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('fuseTimeS is monotone for decreasing typed points, hits each point with 0.01 s floor, ignores point order, and round-trips text format', () => {
    const r = rng(103);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const fuseA = Math.round(randRange(r, 16, 250));
      const pts = randomFusePoints(r, randInt(r, 2, 5));
      // Include a sub-0.01 s point (still strictly decreasing) in some cases to test the 0.01 s floor
      if (chance(r, 0.4)) {
        const last = pts[pts.length - 1];
        const hi = Math.min(0.009, last.s * 0.5);
        const subS = Math.round(randRange(r, hi * 0.1, hi) * 100000) / 100000;
        if (subS > 0 && subS < last.s) {
          pts.push({ a: Math.round(last.a * 2 * 10) / 10, s: subS });
        }
      }

      // Passes through each typed point with 0.01 s floor
      for (const p of pts) {
        const t = fuseTimeS(fuseA, p.a, pts);
        const expected = Math.max(0.01, p.s);
        expect(
          relClose(t, expected),
          `case ${i}: point ${JSON.stringify(p)} pts=${JSON.stringify(pts)} got=${t} expected=${expected}`
        ).toBe(true);
      }

      // Never rises with current
      const i1 = randRange(r, pts[0].a * 0.5, pts[pts.length - 1].a * 1.5);
      const i2 = i1 * randRange(r, 1.05, 3);
      const t1 = fuseTimeS(fuseA, i1, pts);
      const t2 = fuseTimeS(fuseA, i2, pts);
      expect(
        t2 <= t1 * (1 + REL_TOL),
        `case ${i}: monotonicity i1=${i1} t1=${t1} i2=${i2} t2=${t2} pts=${JSON.stringify(pts)}`
      ).toBe(true);

      // Order of points does not matter
      const shuffled = shuffle(r, pts);
      const tOrig = fuseTimeS(fuseA, i1, pts);
      const tShuf = fuseTimeS(fuseA, i1, shuffled);
      expect(
        relClose(tShuf, tOrig),
        `case ${i}: order independence i=${i1} orig=${tOrig} shuf=${tShuf}`
      ).toBe(true);

      // Round-trip format and parse
      const parsed = parseFusePoints(formatFusePoints(pts));
      expect(parsed, `case ${i}: round-trip pts=${JSON.stringify(pts)}`).toBeDefined();
      expect(parsed!.length, `case ${i}: round-trip length`).toBe(pts.length);
      for (let k = 0; k < pts.length; k++) {
        expect(relClose(parsed![k].a, pts[k].a), `case ${i}: round-trip a[${k}]`).toBe(true);
        expect(relClose(parsed![k].s, pts[k].s), `case ${i}: round-trip s[${k}]`).toBe(true);
      }

      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('lvBreakerTimeAtS matches independent instantaneous, short-time and long-time regions with irSetting', () => {
    const r = rng(104);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const rating = Math.round(randRange(r, 400, 4000));
      const irSetting = chance(r, 0.7) ? Math.round(randRange(r, 0.4, 1.0) * 100) / 100 : undefined;
      const isdMultiple = Math.round(randRange(r, 2, 10) * 10) / 10;
      const tsdS = chance(r, 0.85) ? Math.round(randRange(r, 0.05, 0.4) * 100) / 100 : undefined;
      const iiMultiple: number | 'off' | undefined = chance(r, 0.55)
        ? Math.round(randRange(r, 4, 18) * 10) / 10
        : chance(r, 0.5)
          ? 'off'
          : undefined;
      const board: Board = {
        id: 'MDB-1',
        name: 'MDB-1',
        ratedCurrentA: rating,
        protection: irSetting !== undefined ? { irSetting } : undefined,
        incomerBreaker: { isdMultiple, tsdS, iiMultiple }
      };
      const ir = rating * (irSetting ?? 1);
      // Sample across long-time, short-time and instantaneous regions
      const mult = randRange(r, 0.5, 22);
      const currentA = ir * mult;

      if (nearBoundary(currentA, isdMultiple * ir)) continue;
      if (typeof iiMultiple === 'number' && nearBoundary(currentA, iiMultiple * ir)) continue;

      const actual = lvBreakerTimeAtS(board, currentA);
      const expected = indepLvBreakerTimeAtS(board, currentA);
      if (expected === undefined) {
        expect(actual, `case ${i}: board=${JSON.stringify(board)} currentA=${currentA}`).toBeUndefined();
      } else {
        expect(actual, `case ${i}: board=${JSON.stringify(board)} currentA=${currentA}`).toBeDefined();
        expect(
          relClose(actual!, expected),
          `case ${i}: board=${JSON.stringify(board)} currentA=${currentA} actual=${actual} expected=${expected}`
        ).toBe(true);
      }
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });
});

// ============================================================================================================
// Grading checks (Rules 5–13)
// ============================================================================================================

describe('MV grading rules: checks', () => {
  it('G1 passes exactly when the tee-off time at inrush is above the inrush time (no trip passes)', () => {
    const r = rng(201);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      const settings = settingsOf(project);
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const kind = indepTeeKind(ch.rmu);
        const g1 = ch.checks.find((c) => c.label.startsWith('G1'));
        if (!kind) {
          expect(g1, `case ${i}: expected no G1 for ${ch.board.id}`).toBeUndefined();
          continue;
        }
        const mvKv = ch.grid?.kv ?? 11;
        const flc = indepFlcMvA(ch.board.sourceKva!, mvKv);
        const iInrush = settings.inrushMultiple * flc;
        if (kind === 'relay' && nearRelayThresholds(ch.rmu.relay, iInrush)) continue;
        if (kind === 'fuse' && !ch.rmu.fusePoints?.length && isPos(ch.rmu.fuseA) && nearBoundary(iInrush, 2 * ch.rmu.fuseA)) continue;

        const tTee = indepTeeTimeS(ch.rmu, iInrush);
        if (Number.isFinite(tTee) && nearBoundary(tTee, settings.inrushTimeS)) continue;

        const expectedOk = !Number.isFinite(tTee) || tTee > settings.inrushTimeS;
        expect(g1, `case ${i}: missing G1 for ${ch.board.id}`).toBeDefined();
        expect(
          g1!.status,
          `case ${i}: G1 board=${ch.board.id} iInrush=${iInrush} tTee=${tTee} inrushTimeS=${settings.inrushTimeS}`
        ).toBe(expectedOk ? 'ok' : 'bad');
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G2 passes exactly when the tee-off clears the LV through-fault in at most 2 s', () => {
    const r = rng(202);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      const lvKv = project.voltageV / 1000;
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const kind = indepTeeKind(ch.rmu);
        const g2 = ch.checks.find((c) => c.label.startsWith('G2'));
        if (!kind) {
          expect(g2, `case ${i}: expected no G2 for ${ch.board.id}`).toBeUndefined();
          continue;
        }
        const mvKv = ch.grid?.kv ?? 11;
        const lvMaxKa = results![ch.board.id].ikMaxKa!;
        const iFault = indepLvToMvKa(lvMaxKa, lvKv, mvKv) * 1000;
        if (kind === 'relay' && nearRelayThresholds(ch.rmu.relay, iFault)) continue;
        if (kind === 'fuse' && !ch.rmu.fusePoints?.length && isPos(ch.rmu.fuseA) && nearBoundary(iFault, 2 * ch.rmu.fuseA)) continue;

        const tTee = indepTeeTimeS(ch.rmu, iFault);
        if (Number.isFinite(tTee) && nearBoundary(tTee, 2)) continue;

        const expectedOk = Number.isFinite(tTee) && tTee <= 2;
        expect(g2, `case ${i}: missing G2 for ${ch.board.id}`).toBeDefined();
        expect(
          g2!.status,
          `case ${i}: G2 board=${ch.board.id} iFault=${iFault} tTee=${tTee}`
        ).toBe(expectedOk ? 'ok' : 'bad');
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G3 passes when tee-off time less LV breaker time meets the fuse margin or MV does not trip, and is omitted when breaker time is unknown', () => {
    const r = rng(203);
    let compared = 0;
    let omittedCount = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      // Make some boards fall in the long-time region so omitted G3 is exercised
      if (chance(r, 0.25)) {
        const b = project.boards[0];
        results![b.id].ikMaxKa = 1.5;
      }
      const settings = settingsOf(project);
      const lvKv = project.voltageV / 1000;
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const kind = indepTeeKind(ch.rmu);
        const g3 = ch.checks.find((c) => c.label.startsWith('G3'));
        if (!kind) {
          expect(g3, `case ${i}: expected no G3 without tee device`).toBeUndefined();
          continue;
        }
        const lvMaxKa = results![ch.board.id].ikMaxKa!;
        const lvA = lvMaxKa * 1000;
        const inc = ch.board.incomerBreaker;
        const rating = ch.board.ratedCurrentA ?? 0;
        const ir = rating * (isPos(ch.board.protection?.irSetting) ? ch.board.protection!.irSetting! : 1);
        if (inc && isPos(inc.isdMultiple) && nearBoundary(lvA, inc.isdMultiple * ir)) continue;
        if (inc && typeof inc.iiMultiple === 'number' && isPos(inc.iiMultiple) && nearBoundary(lvA, inc.iiMultiple * ir)) continue;

        const tLv = indepLvBreakerTimeAtS(ch.board, lvA);
        if (tLv === undefined) {
          expect(g3, `case ${i}: G3 should be omitted when breaker time is unknown board=${ch.board.id} lvA=${lvA}`).toBeUndefined();
          omittedCount++;
          compared++;
          continue;
        }

        const mvKv = ch.grid?.kv ?? 11;
        const iMv = indepLvToMvKa(lvMaxKa, lvKv, mvKv) * 1000;
        if (kind === 'relay' && nearRelayThresholds(ch.rmu.relay, iMv)) continue;
        if (kind === 'fuse' && !ch.rmu.fusePoints?.length && isPos(ch.rmu.fuseA) && nearBoundary(iMv, 2 * ch.rmu.fuseA)) continue;

        const tMv = indepTeeTimeS(ch.rmu, iMv);
        const margin = settings.gradingMarginFuseS;
        if (Number.isFinite(tMv) && nearBoundary(tMv - tLv, margin)) continue;

        const expectedOk = !Number.isFinite(tMv) || tMv - tLv >= margin;
        expect(g3, `case ${i}: missing G3 for ${ch.board.id}`).toBeDefined();
        expect(
          g3!.status,
          `case ${i}: G3 board=${ch.board.id} tMv=${tMv} tLv=${tLv} margin=${margin}`
        ).toBe(expectedOk ? 'ok' : 'bad');
        compared++;
      }
    }
    expect(omittedCount).toBeGreaterThan(20);
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G4 grades incomer over tee-off and upstream over incomer (or tee-off) at MV bus fault with the right margin and fails on no-trip', () => {
    const r = rng(204);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      const settings = settingsOf(project);
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const mvBusKa = indepGridFaultKa(ch.grid);
        if (mvBusKa === undefined) continue;
        const iMv = mvBusKa * 1000;
        const teeKind = indepTeeKind(ch.rmu);
        const incRelay = ch.grid?.incomerRelay;
        const upRelay = ch.grid?.upstreamRelay;
        const hasInc = indepHasPhaseRelay(incRelay);
        const hasUp = indepHasPhaseRelay(upRelay);

        if (nearRelayThresholds(incRelay, iMv) || nearRelayThresholds(upRelay, iMv)) continue;
        if (teeKind === 'relay' && nearRelayThresholds(ch.rmu.relay, iMv)) continue;
        if (teeKind === 'fuse' && !ch.rmu.fusePoints?.length && isPos(ch.rmu.fuseA) && nearBoundary(iMv, 2 * ch.rmu.fuseA)) continue;

        // Incomer over tee-off
        if (hasInc && teeKind) {
          const margin = teeKind === 'fuse' ? settings.gradingMarginFuseS : settings.gradingMarginRelayS;
          const tInc = indepRelayTimeS(incRelay!, iMv);
          const tTee = indepTeeTimeS(ch.rmu, iMv);
          const bothFinite = tInc !== undefined && Number.isFinite(tInc) && Number.isFinite(tTee);
          if (!bothFinite || !nearBoundary(tInc! - tTee, margin)) {
            const expectedOk = bothFinite && tInc! - tTee >= margin;
            const check = ch.checks.find((c) => c.label === 'G4 Grading (incomer / tee-off)');
            expect(
              check,
              `case ${i}: missing G4 incomer/tee-off board=${ch.board.id} inc=${JSON.stringify(incRelay)} rmu=${JSON.stringify(ch.rmu)}`
            ).toBeDefined();
            expect(
              check!.status,
              `case ${i}: G4 inc/tee board=${ch.board.id} iMv=${iMv} tInc=${tInc} tTee=${tTee} margin=${margin}`
            ).toBe(expectedOk ? 'ok' : 'bad');
            // The text names the device that does not trip: the incomer first, else the tee-off.
            if (!bothFinite) {
              expect(check!.text, `case ${i}: G4 inc/tee tInc=${tInc} tTee=${tTee}`).toContain(tInc === undefined ? 'Incomer no trip' : 'tee-off no trip');
            }
            compared++;
          }
        }

        // Upstream over incomer (or over tee-off when no incomer relay)
        if (hasUp && (hasInc || teeKind)) {
          const useInc = hasInc;
          const margin = !useInc && teeKind === 'fuse' ? settings.gradingMarginFuseS : settings.gradingMarginRelayS;
          const tUp = indepRelayTimeS(upRelay!, iMv);
          const tDown = useInc ? indepRelayTimeS(incRelay!, iMv) : indepTeeTimeS(ch.rmu, iMv);
          const bothFinite = tUp !== undefined && Number.isFinite(tUp) && tDown !== undefined && Number.isFinite(tDown);
          if (!bothFinite || !nearBoundary(tUp! - tDown!, margin)) {
            const expectedOk = bothFinite && tUp! - tDown! >= margin;
            const expectedLabel = useInc ? 'G4 Grading (upstream / incomer)' : 'G4 Grading (upstream / tee-off)';
            const check = ch.checks.find((c) => c.label === expectedLabel);
            expect(
              check,
              `case ${i}: missing ${expectedLabel} board=${ch.board.id} inc=${JSON.stringify(incRelay)} up=${JSON.stringify(upRelay)}`
            ).toBeDefined();
            expect(
              check!.status,
              `case ${i}: ${expectedLabel} board=${ch.board.id} iMv=${iMv} tUp=${tUp} tDown=${tDown} margin=${margin}`
            ).toBe(expectedOk ? 'ok' : 'bad');
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G5 requires pick-up >= 1.2 x FLC (sum per grid for incomer) and minimum fault >= 1.5 x pick-up when known', () => {
    const r = rng(205);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { gridCount: chance(r, 0.7) ? 2 : 1, passResults: true });
      const lvKv = project.voltageV / 1000;
      const chains = mvGradingChains(project, results);

      // Independent per-grid FLC sum
      const gridFlc = new Map<string, number>();
      for (const b of project.boards) {
        const rmu = project.rmus?.find((x) => x.name === b.rmu);
        const grid = project.gridSources?.find((g) => g.id === rmu?.sourceId) ?? project.gridSources?.[0];
        if (!grid || !isPos(b.sourceKva)) continue;
        gridFlc.set(grid.id, (gridFlc.get(grid.id) ?? 0) + indepFlcMvA(b.sourceKva, grid.kv));
      }

      for (const ch of chains) {
        const mvKv = ch.grid?.kv ?? 11;
        const flc = indepFlcMvA(ch.board.sourceKva!, mvKv);
        const minFaultA = indepLvToMvKa(results![ch.board.id].ikMinKa!, lvKv, mvKv) * 1000;

        // Tee-off G5
        if (ch.rmu.tOff === 'vcb' && isPos(ch.rmu.relay?.pickupA)) {
          const pu = ch.rmu.relay!.pickupA!;
          if (!nearBoundary(pu, 1.2 * flc) && !nearBoundary(minFaultA, 1.5 * pu)) {
            const expectedOk = pu >= 1.2 * flc && minFaultA >= 1.5 * pu;
            const g5Tee = ch.checks.find((c) => c.label === 'G5 Pick-up (tee-off)' || c.label === 'G5 Pick-up');
            expect(g5Tee, `case ${i}: missing tee G5 board=${ch.board.id}`).toBeDefined();
            expect(
              g5Tee!.status,
              `case ${i}: G5 tee board=${ch.board.id} pu=${pu} flc=${flc} minFaultA=${minFaultA}`
            ).toBe(expectedOk ? 'ok' : 'bad');
            compared++;
          }
        }

        // Incomer G5
        if (ch.grid && isPos(ch.grid.incomerRelay?.pickupA)) {
          const pu = ch.grid.incomerRelay!.pickupA!;
          const sumFlc = gridFlc.get(ch.grid.id)!;
          if (!nearBoundary(pu, 1.2 * sumFlc) && !nearBoundary(minFaultA, 1.5 * pu)) {
            const expectedOk = pu >= 1.2 * sumFlc && minFaultA >= 1.5 * pu;
            const g5Inc = ch.checks.find((c) => c.label === 'G5 Pick-up (incomer)');
            expect(g5Inc, `case ${i}: missing incomer G5 board=${ch.board.id}`).toBeDefined();
            expect(
              g5Inc!.status,
              `case ${i}: G5 inc board=${ch.board.id} grid=${ch.grid.id} pu=${pu} sumFlc=${sumFlc} minFaultA=${minFaultA}`
            ).toBe(expectedOk ? 'ok' : 'bad');
            compared++;
          }
        }
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G6 passes when fuse rating is between 1.5 and 2.5 x FLC and warns otherwise', () => {
    const r = rng(206);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { forceFuse: true, passResults: true });
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        if (!isPos(ch.rmu.fuseA)) continue;
        const mvKv = ch.grid?.kv ?? 11;
        const flc = indepFlcMvA(ch.board.sourceKva!, mvKv);
        const lo = 1.5 * flc;
        const hi = 2.5 * flc;
        if (nearBoundary(ch.rmu.fuseA, lo) || nearBoundary(ch.rmu.fuseA, hi)) continue;

        const expectedStatus = ch.rmu.fuseA >= lo && ch.rmu.fuseA <= hi ? 'ok' : 'warn';
        const g6 = ch.checks.find((c) => c.label.startsWith('G6'));
        expect(g6, `case ${i}: missing G6 board=${ch.board.id}`).toBeDefined();
        expect(
          g6!.status,
          `case ${i}: G6 board=${ch.board.id} fuseA=${ch.rmu.fuseA} flc=${flc}`
        ).toBe(expectedStatus);
        compared++;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('G7 checks earth pick-up <= 30 % of earth fault current for each relay and earth grading margins between relays', () => {
    const r = rng(207);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { forceVcb: true, forceEarthFault: true, passResults: true });
      const settings = settingsOf(project);
      const margin = settings.gradingMarginRelayS;
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const efA = ch.grid?.earthFaultA;
        if (!isPos(efA)) continue;
        const maxPu = 0.3 * efA;
        const tee = ch.rmu.tOff === 'vcb' && isPos(ch.rmu.relay?.earthPickupA) ? ch.rmu.relay : undefined;
        const inc = isPos(ch.grid?.incomerRelay?.earthPickupA) ? ch.grid!.incomerRelay : undefined;
        const up = isPos(ch.grid?.upstreamRelay?.earthPickupA) ? ch.grid!.upstreamRelay : undefined;

        if (tee && !nearBoundary(tee.earthPickupA!, maxPu)) {
          const ck = ch.checks.find((c) => c.label === 'G7 Earth fault pick-up (tee-off)' || c.label === 'G7 Earth fault pick-up');
          expect(ck, `case ${i}: missing G7 tee pickup`).toBeDefined();
          expect(ck!.status, `case ${i}: G7 tee pickup ep=${tee.earthPickupA} efA=${efA}`).toBe(tee.earthPickupA! <= maxPu ? 'ok' : 'bad');
          compared++;
        }
        if (inc && !nearBoundary(inc.earthPickupA!, maxPu)) {
          const ck = ch.checks.find((c) => c.label === 'G7 Earth fault pick-up (incomer)');
          expect(ck, `case ${i}: missing G7 inc pickup`).toBeDefined();
          expect(ck!.status, `case ${i}: G7 inc pickup ep=${inc.earthPickupA} efA=${efA}`).toBe(inc.earthPickupA! <= maxPu ? 'ok' : 'bad');
          compared++;
        }
        if (up && !nearBoundary(up.earthPickupA!, maxPu)) {
          const ck = ch.checks.find((c) => c.label === 'G7 Earth fault pick-up (upstream)');
          expect(ck, `case ${i}: missing G7 up pickup`).toBeDefined();
          expect(ck!.status, `case ${i}: G7 up pickup ep=${up.earthPickupA} efA=${efA}`).toBe(up.earthPickupA! <= maxPu ? 'ok' : 'bad');
          compared++;
        }

        const teeTimed = indepHasEarthTimed(tee);
        const incTimed = indepHasEarthTimed(inc);
        const upTimed = indepHasEarthTimed(up);

        if (incTimed && teeTimed && !nearEarthThresholds(inc, efA) && !nearEarthThresholds(tee, efA)) {
          const tInc = indepRelayEarthTimeS(inc!, efA);
          const tTee = indepRelayEarthTimeS(tee!, efA);
          const both = tInc !== undefined && tTee !== undefined;
          if (!both || !nearBoundary(tInc! - tTee!, margin)) {
            const ck = ch.checks.find((c) => c.label === 'G7 Earth grading (incomer / tee-off)');
            expect(ck, `case ${i}: missing G7 inc/tee grading`).toBeDefined();
            expect(ck!.status, `case ${i}: G7 inc/tee tInc=${tInc} tTee=${tTee} margin=${margin}`).toBe(
              both && tInc! - tTee! >= margin ? 'ok' : 'bad'
            );
            compared++;
          }
        }
        if (upTimed && (incTimed || teeTimed)) {
          const down = incTimed ? inc! : tee!;
          if (!nearEarthThresholds(up, efA) && !nearEarthThresholds(down, efA)) {
            const tUp = indepRelayEarthTimeS(up!, efA);
            const tDown = indepRelayEarthTimeS(down, efA);
            const both = tUp !== undefined && tDown !== undefined;
            if (!both || !nearBoundary(tUp! - tDown!, margin)) {
              const label = incTimed ? 'G7 Earth grading (upstream / incomer)' : 'G7 Earth grading (upstream / tee-off)';
              const ck = ch.checks.find((c) => c.label === label);
              expect(ck, `case ${i}: missing ${label}`).toBeDefined();
              expect(ck!.status, `case ${i}: ${label} tUp=${tUp} tDown=${tDown} margin=${margin}`).toBe(
                both && tUp! - tDown! >= margin ? 'ok' : 'bad'
              );
              compared++;
            }
          }
        }
      }
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('a shared RMU uses each board own FLC and fault level, and grading passes never depend on board, RMU or grid order', () => {
    const r = rng(208);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, {
        gridCount: randInt(r, 1, 2),
        rmuCount: randInt(r, 1, 3),
        boardCount: randInt(r, 2, 4),
        forceVcb: true,
        forceSharedRmu: true,
        allowMissingField: false,
        passResults: true
      });
      // Give the first two boards (on RMU-1) distinct kVA and fault levels
      project.boards[0].sourceKva = pick(r, [315, 500, 630]);
      project.boards[1].sourceKva = pick(r, [1250, 1600, 2000, 2500]);
      results![project.boards[0].id] = { ikMaxKa: randRange(r, 10, 25), ikMinKa: randRange(r, 4, 9) };
      results![project.boards[1].id] = { ikMaxKa: randRange(r, 35, 60), ikMinKa: randRange(r, 15, 30) };

      const chains = mvGradingChains(project, results);
      const settings = settingsOf(project);
      const lvKv = project.voltageV / 1000;

      // Verify both boards on RMU-1 use their own FLC and fault level
      const c0 = chains.find((c) => c.board.id === project.boards[0].id)!;
      const c1 = chains.find((c) => c.board.id === project.boards[1].id)!;
      for (const ch of [c0, c1]) {
        const mvKv = ch.grid!.kv;
        const flc = indepFlcMvA(ch.board.sourceKva!, mvKv);
        const lvMaxAtMv = indepLvToMvKa(results![ch.board.id].ikMaxKa!, lvKv, mvKv);
        expect(relClose(ch.tx.flcMvA, flc), `case ${i}: FLC mismatch for ${ch.board.id}`).toBe(true);
        expect(relClose(ch.faults.lvMaxKaAtMv!, lvMaxAtMv), `case ${i}: fault mismatch for ${ch.board.id}`).toBe(true);

        const iInrush = settings.inrushMultiple * flc;
        const tInrush = indepTeeTimeS(ch.rmu, iInrush);
        if (!nearRelayThresholds(ch.rmu.relay, iInrush) && (!Number.isFinite(tInrush) || !nearBoundary(tInrush, settings.inrushTimeS))) {
          const g1 = ch.checks.find((c) => c.label.startsWith('G1'))!;
          expect(g1.status, `case ${i}: shared RMU G1 ${ch.board.id}`).toBe(
            !Number.isFinite(tInrush) || tInrush > settings.inrushTimeS ? 'ok' : 'bad'
          );
        }
      }

      // Shuffled order of boards, RMUs and grid sources must give identical check statuses
      const shuffled: Project = {
        ...cloneProject(project),
        boards: shuffle(r, cloneProject(project).boards),
        rmus: shuffle(r, cloneProject(project).rmus ?? []),
        gridSources: shuffle(r, cloneProject(project).gridSources ?? [])
      };
      const shufChains = mvGradingChains(shuffled, results);
      expect(shufChains.length, `case ${i}: chain count after shuffle`).toBe(chains.length);
      for (const ch of chains) {
        const other = shufChains.find((x) => x.board.id === ch.board.id);
        expect(other, `case ${i}: missing board ${ch.board.id} after shuffle`).toBeDefined();
        const mapA = new Map(ch.checks.map((k) => [k.label, k.status]));
        const mapB = new Map(other!.checks.map((k) => [k.label, k.status]));
        expect(mapB, `case ${i}: status map changed after shuffle for ${ch.board.id}`).toEqual(mapA);
      }
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('larger margins never turn failed G3/G4/G7 grading into a pass, and larger incomer TMS never turns passed incomer/tee-off grading into a fail', () => {
    const r = rng(209);
    let marginCompared = 0;
    let tmsCompared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, {
        forceIncomer: true,
        allowHighSet: false,
        allowMissingField: false,
        passResults: true
      });
      const baseChains = mvGradingChains(project, results);

      // Variation 1: larger margins
      const biggerMarginProj = cloneProject(project);
      const baseSettings = settingsOf(project);
      biggerMarginProj.studySettings = {
        ...baseSettings,
        gradingMarginRelayS: baseSettings.gradingMarginRelayS + randRange(r, 0.05, 0.3),
        gradingMarginFuseS: baseSettings.gradingMarginFuseS + randRange(r, 0.05, 0.3)
      };
      const marginChains = mvGradingChains(biggerMarginProj, results);

      for (const ch of baseChains) {
        const ch2 = marginChains.find((x) => x.board.id === ch.board.id)!;
        for (const ck of ch.checks) {
          const isGrading = ck.label.startsWith('G3') || ck.label.startsWith('G4') || ck.label.startsWith('G7 Earth grading');
          if (!isGrading || ck.status !== 'bad') continue;
          const ck2 = ch2.checks.find((x) => x.label === ck.label)!;
          expect(
            ck2.status,
            `case ${i}: larger margin turned ${ck.label} from bad to ${ck2.status} on ${ch.board.id}`
          ).toBe('bad');
          marginCompared++;
        }
      }

      // Variation 2: larger incomer TMS (no high-set on incomer or tee-off)
      const biggerTmsProj = cloneProject(project);
      const factor = randRange(r, 1.15, 2.0);
      for (const g of biggerTmsProj.gridSources ?? []) {
        if (g.incomerRelay && isPos(g.incomerRelay.tms)) {
          g.incomerRelay.tms = g.incomerRelay.tms * factor;
        }
      }
      const tmsChains = mvGradingChains(biggerTmsProj, results);

      for (const ch of baseChains) {
        const g4Base = ch.checks.find((x) => x.label === 'G4 Grading (incomer / tee-off)');
        if (!g4Base || g4Base.status !== 'ok') continue;
        const ch2 = tmsChains.find((x) => x.board.id === ch.board.id)!;
        const g4After = ch2.checks.find((x) => x.label === 'G4 Grading (incomer / tee-off)')!;
        expect(
          g4After.status,
          `case ${i}: larger incomer TMS turned G4 inc/tee from ok to ${g4After.status} on ${ch.board.id}`
        ).toBe('ok');
        tmsCompared++;
      }
    }
    expect(marginCompared).toBeGreaterThanOrEqual(MIN_COMPARED);
    expect(tmsCompared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });
});

// ============================================================================================================
// Suggested settings (Rules 14–20)
// ============================================================================================================

describe('MV grading rules: suggested settings', () => {
  it('after applying the proposals of every chain, each check still failed is explained in the unmet lines of its own chain', () => {
    const r = rng(301);
    let compared = 0;
    let failed = 0;
    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, { passResults: false });
      const { proposals } = collectAllSuggestions(project);
      const after = applyMvProposals(project, proposals);
      const afterChains = mvGradingChains(after);

      // Each chain's own dialog must explain each of its failed checks: those lines, not another chain's.
      const before = mvGradingChains(project);
      for (const ch of afterChains) {
        const lines = suggestMvSettings(project, before.find((c) => c.board.id === ch.board.id)!).unmet;
        for (const k of ch.checks) {
          if (k.status !== 'bad' || !/^G[123457]\b/.test(k.label)) continue;
          const ctx = `case ${i}: ${ch.board.id} ${k.label}: ${k.text} not explained in ${JSON.stringify(lines)}`;
          expect(checkMatchesUnmet(k.label, lines), ctx).toBe(true);
          // The operator's relay is named whenever a check of it fails.
          if (k.label.includes('upstream')) expect(lines.some((u) => /upstream|operator/i.test(u)), ctx).toBe(true);
          failed++;
        }
      }
      compared++;
    }
    expect(failed).toBeGreaterThanOrEqual(MIN_COMPARED);
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('suggesting again after applying proposals produces no further proposals', () => {
    const r = rng(302);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, { passResults: false });
      const { proposals } = collectAllSuggestions(project);
      const after = applyMvProposals(project, proposals);
      const second = collectAllSuggestions(after);
      expect(
        second.proposals,
        `case ${i}: second pass still proposed ${JSON.stringify(second.proposals)}`
      ).toEqual([]);
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('when settings already pass every check, suggestMvSettings returns no proposals', () => {
    const r = rng(303);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      // Build a random project directly with independently chosen passing settings
      const kv = pick(r, MV_KVS);
      const voltageV = Math.round(randRange(r, 380, 415));
      const kva = pick(r, [500, 630, 800, 1000, 1250, 1600]);
      const flc = indepFlcMvA(kva, kv);
      const settings = randomStudySettings(r);
      const efA = chance(r, 0.5) ? Math.round(randRange(r, 300, 1200)) : undefined;

      // Pick DT relays so we can independently guarantee all checks pass with wide margin
      const teePickup = Math.ceil(flc * randRange(r, 1.3, 1.6));
      const teeTms = Math.round((Math.max(settings.inrushTimeS + 0.15, 0.15 + settings.gradingMarginFuseS + 0.1)) * 100) / 100;
      const incPickup = Math.ceil(flc * randRange(r, 1.3, 1.8));
      const incTms = Math.round((teeTms + settings.gradingMarginRelayS + 0.15) * 100) / 100;
      const upPickup = Math.ceil(incPickup * 1.2);
      const upTms = Math.round((incTms + settings.gradingMarginRelayS + 0.15) * 100) / 100;

      const project: Project = {
        ...BASE_PROJECT,
        voltageV,
        studySettings: settings,
        gridSources: [{
          id: 'GRID-1',
          name: 'GRID-1',
          kv,
          faultMva: Math.round(randRange(r, 250, 800)),
          earthFaultA: efA,
          incomerRelay: chance(r, 0.7) ? {
            curve: 'DT',
            pickupA: incPickup,
            tms: incTms,
            ...(efA ? { earthCurve: 'DT', earthPickupA: Math.floor(efA * 0.2), earthTms: Math.round((0.15 + settings.gradingMarginRelayS + 0.1) * 100) / 100 } : {})
          } : undefined,
          upstreamRelay: chance(r, 0.7) ? {
            curve: 'DT',
            pickupA: upPickup,
            tms: upTms,
            ...(efA ? { earthCurve: 'DT', earthPickupA: Math.floor(efA * 0.25), earthTms: Math.round((0.15 + 2 * settings.gradingMarginRelayS + 0.2) * 100) / 100 } : {})
          } : undefined
        }],
        rmus: [{
          name: 'RMU-1',
          config: 'RRT',
          sourceId: 'GRID-1',
          tOff: 'vcb',
          relay: {
            curve: 'DT',
            pickupA: teePickup,
            tms: teeTms,
            ...(efA ? { earthCurve: 'DT', earthPickupA: Math.floor(efA * 0.15), earthTms: 0.15 } : {})
          }
        }],
        boards: [{
          id: 'MDB-1',
          name: 'MDB-1',
          kind: 'MDB',
          rmu: 'RMU-1',
          sourceKva: kva,
          sourceImpedancePct: Math.round(randRange(r, 4, 6) * 10) / 10,
          vectorGroup: 'Dyn11',
          ratedCurrentA: Math.round((kva * 1000) / (SQRT3 * voltageV) * 1.1),
          incomerDevice: 'ACB',
          incomerBreaker: { icuKa: 65, isdMultiple: 4, tsdS: 0.1, iiMultiple: 'off' }
        }],
        feeders: []
      };

      const chains = mvGradingChains(project);
      const allPass = chains.length > 0 && chains.every((c) => c.checks.length > 0 && c.checks.every((k) => k.status === 'ok'));
      if (!allPass) continue;

      for (const ch of chains) {
        const s = suggestMvSettings(project, ch);
        expect(s.proposals, `case ${i}: passing chain got proposals ${JSON.stringify(s.proposals)}`).toEqual([]);
      }
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('proposals never modify fuses, upstream relays, curve types, highSetA, highSetDelayS or ctRatio, and applyMvProposals changes only listed fields', () => {
    const r = rng(304);
    let compared = 0;
    const allowedFields = new Set(['pickupA', 'tms', 'earthPickupA', 'earthTms']);

    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, { passResults: false });
      const snap = cloneProject(project);
      const { proposals } = collectAllSuggestions(project);
      const after = applyMvProposals(project, proposals);

      for (const pr of proposals) {
        expect(allowedFields.has(pr.field), `case ${i}: disallowed field ${pr.field}`).toBe(true);
        const target = pr.target;
        if ('rmu' in target) {
          const rmuName = target.rmu;
          const rmu = snap.rmus?.find((x) => x.name === rmuName);
          expect(rmu?.tOff, `case ${i}: proposal targeted fuse RMU ${rmuName}`).not.toBe('fuse');
        }
      }

      // Fuse RMUs and upstream relays are untouched
      for (const rmu of snap.rmus ?? []) {
        const afterRmu = after.rmus?.find((x) => x.name === rmu.name);
        if (rmu.tOff === 'fuse') {
          expect(afterRmu, `case ${i}: fuse RMU ${rmu.name} changed`).toEqual(rmu);
        } else if (rmu.relay) {
          expect(afterRmu?.relay?.curve, `case ${i}: tee curve changed`).toBe(rmu.relay.curve);
          expect(afterRmu?.relay?.earthCurve, `case ${i}: tee earthCurve changed`).toBe(rmu.relay.earthCurve);
          expect(afterRmu?.relay?.highSetA, `case ${i}: tee highSetA changed`).toBe(rmu.relay.highSetA);
          expect(afterRmu?.relay?.highSetDelayS, `case ${i}: tee highSetDelayS changed`).toBe(rmu.relay.highSetDelayS);
          expect(afterRmu?.relay?.ctRatio, `case ${i}: tee ctRatio changed`).toBe(rmu.relay.ctRatio);
        }
      }
      for (const g of snap.gridSources ?? []) {
        const afterG = after.gridSources?.find((x) => x.id === g.id);
        expect(afterG?.upstreamRelay, `case ${i}: upstreamRelay changed on ${g.id}`).toEqual(g.upstreamRelay);
        if (g.incomerRelay) {
          expect(afterG?.incomerRelay?.curve, `case ${i}: inc curve changed`).toBe(g.incomerRelay.curve);
          expect(afterG?.incomerRelay?.earthCurve, `case ${i}: inc earthCurve changed`).toBe(g.incomerRelay.earthCurve);
          expect(afterG?.incomerRelay?.highSetA, `case ${i}: inc highSetA changed`).toBe(g.incomerRelay.highSetA);
          expect(afterG?.incomerRelay?.highSetDelayS, `case ${i}: inc highSetDelayS changed`).toBe(g.incomerRelay.highSetDelayS);
          expect(afterG?.incomerRelay?.ctRatio, `case ${i}: inc ctRatio changed`).toBe(g.incomerRelay.ctRatio);
        }
      }

      // Build expected project by applying only the listed (target, field) -> to onto snap
      const expected = cloneProject(snap);
      for (const pr of proposals) {
        const target = pr.target;
        if ('rmu' in target) {
          const rmuName = target.rmu;
          const rmu = expected.rmus?.find((x) => x.name === rmuName);
          if (rmu) {
            rmu.relay = Object.fromEntries(
              Object.entries({ ...rmu.relay, [pr.field]: pr.to }).filter(([, v]) => v !== undefined)
            ) as MvRelay;
          }
        } else {
          const gid = target.gridId;
          const g = expected.gridSources?.find((x) => x.id === gid);
          if (g) {
            g.incomerRelay = Object.fromEntries(
              Object.entries({ ...g.incomerRelay, [pr.field]: pr.to }).filter(([, v]) => v !== undefined)
            ) as MvRelay;
          }
        }
      }
      expect(after, `case ${i}: applyMvProposals modified unexpected fields`).toEqual(expected);
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('completeness: when any brute-force TMS step passes tee-off or incomer grading (1 grid, 1 VCB RMU, 1 board, no high-set), the applied suggestion passes too', () => {
    const r = rng(305);
    const idmtSteps = [0.025, ...Array.from({ length: 118 }, (_, idx) => (idx + 3) / 100)];
    const dtSteps = Array.from({ length: 200 }, (_, idx) => (idx + 1) / 100);
    let teeCompared = 0;
    let incCompared = 0;

    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, {
        gridCount: 1,
        rmuCount: 1,
        boardCount: 1,
        forceVcb: true,
        allowHighSet: false,
        allowMissingField: false,
        passResults: false
      });
      const chain = mvGradingChains(project)[0];
      const settings = settingsOf(project);
      const s = suggestMvSettings(project, chain);
      const after = applyMvProposals(project, s.proposals);
      const afterChain = mvGradingChains(after)[0];

      const grid = after.gridSources![0];
      const rmu = after.rmus![0];
      const teeRelay = rmu.relay!;
      const incRelay = grid.incomerRelay;
      const upRelay = grid.upstreamRelay;
      const flc = chain.tx.flcMvA;
      const lvMaxAtMv = chain.faults.lvMaxKaAtMv;
      const mvBusKa = chain.faults.mvBusMaxKa;
      const lvMaxKa = lvMaxAtMv !== undefined ? lvMaxAtMv * (chain.tx.mvKv / chain.tx.lvKv) : undefined;
      const tLv = lvMaxKa !== undefined ? indepLvBreakerTimeAtS(chain.board, lvMaxKa * 1000) : undefined;

      // Tee-off brute-force search with the kept/proposed pickupA
      if (isPos(teeRelay.pickupA)) {
        const steps = teeRelay.curve === 'DT' ? dtSteps : idmtSteps;
        const hasInc = !!incRelay;
        const hasStep = steps.some((tms) => {
          const cand: MvRelay = { ...teeRelay, tms };
          const tInrush = indepRelayTimeS(cand, settings.inrushMultiple * flc);
          if (tInrush !== undefined && !(tInrush > settings.inrushTimeS * (1 + BOUNDARY_TOL))) return false;
          if (lvMaxAtMv !== undefined) {
            const tFault = indepRelayTimeS(cand, lvMaxAtMv * 1000);
            if (tFault === undefined || !(tFault <= 2 * (1 - BOUNDARY_TOL))) return false;
            if (tLv !== undefined && !(tFault - tLv >= settings.gradingMarginFuseS * (1 + BOUNDARY_TOL))) return false;
          }
          if (!hasInc && upRelay && mvBusKa !== undefined) {
            const tUp = indepRelayTimeS(upRelay, mvBusKa * 1000);
            const tTee = indepRelayTimeS(cand, mvBusKa * 1000);
            if (tUp === undefined || tTee === undefined) return false;
            if (!(tUp - tTee >= settings.gradingMarginRelayS * (1 + BOUNDARY_TOL))) return false;
          }
          return true;
        });

        if (hasStep) {
          const g1 = afterChain.checks.find((c) => c.label.startsWith('G1'));
          const g2 = afterChain.checks.find((c) => c.label.startsWith('G2'));
          const g3 = afterChain.checks.find((c) => c.label.startsWith('G3'));
          const g4UpTee = afterChain.checks.find((c) => c.label === 'G4 Grading (upstream / tee-off)');
          expect(g1?.status, `case ${i}: tee completeness G1`).toBe('ok');
          if (g2) expect(g2.status, `case ${i}: tee completeness G2`).toBe('ok');
          if (g3) expect(g3.status, `case ${i}: tee completeness G3`).toBe('ok');
          if (g4UpTee) expect(g4UpTee.status, `case ${i}: tee completeness G4 up/tee`).toBe('ok');
          teeCompared++;
        }
      }

      // Incomer brute-force search over the applied tee-off relay
      if (incRelay && isPos(incRelay.pickupA) && mvBusKa !== undefined) {
        const iMv = mvBusKa * 1000;
        const tTee = indepRelayTimeS(teeRelay, iMv);
        if (tTee !== undefined) {
          const steps = incRelay.curve === 'DT' ? dtSteps : idmtSteps;
          const hasStep = steps.some((tms) => {
            const cand: MvRelay = { ...incRelay, tms };
            const tInc = indepRelayTimeS(cand, iMv);
            if (tInc === undefined) return false;
            if (!(tInc - tTee >= settings.gradingMarginRelayS * (1 + BOUNDARY_TOL))) return false;
            if (upRelay) {
              const tUp = indepRelayTimeS(upRelay, iMv);
              if (tUp === undefined || !(tUp - tInc >= settings.gradingMarginRelayS * (1 + BOUNDARY_TOL))) return false;
            }
            return true;
          });

          if (hasStep) {
            const g4IncTee = afterChain.checks.find((c) => c.label === 'G4 Grading (incomer / tee-off)');
            const g4UpInc = afterChain.checks.find((c) => c.label === 'G4 Grading (upstream / incomer)');
            expect(g4IncTee?.status, `case ${i}: incomer completeness G4 inc/tee`).toBe('ok');
            if (g4UpInc) expect(g4UpInc.status, `case ${i}: incomer completeness G4 up/inc`).toBe('ok');
            incCompared++;
          }
        }
      }
    }
    expect(teeCompared).toBeGreaterThanOrEqual(MIN_COMPARED);
    expect(incCompared).toBeGreaterThanOrEqual(100);
  });

  it('completeness, earth fault: when any time step grades the incomer above every tee-off of its grid, the applied suggestion does too', () => {
    const r = rng(308);
    const idmtSteps = [0.025, ...Array.from({ length: 118 }, (_, idx) => (idx + 3) / 100)];
    const dtSteps = Array.from({ length: 200 }, (_, idx) => (idx + 1) / 100);
    let compared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, {
        gridCount: 1, rmuCount: 3, boardCount: 3, forceVcb: true, forceIncomer: true, forceEarthFault: true, allowMissingField: false, passResults: false
      });
      const after = applyMvProposals(project, collectAllSuggestions(project).proposals);
      const grid = after.gridSources![0];
      const inc = grid.incomerRelay!;
      const margin = settingsOf(project).gradingMarginRelayS;
      const tees = after.rmus!.map((x) => indepRelayEarthTimeS(x.relay!, grid.earthFaultA!));
      if (!isPos(inc.earthPickupA) || tees.some((t) => t === undefined)) continue;
      const slowest = Math.max(...tees.map((t) => t!));
      const steps = (inc.earthCurve ?? inc.curve) === 'DT' ? dtSteps : idmtSteps;
      const possible = steps.some((earthTms) => {
        const t = indepRelayEarthTimeS({ ...inc, earthTms }, grid.earthFaultA!);
        return t !== undefined && t - slowest >= margin * (1 + BOUNDARY_TOL);
      });
      if (!possible) continue;
      for (const ch of mvGradingChains(after)) {
        const check = ch.checks.find((c) => c.label === 'G7 Earth grading (incomer / tee-off)');
        expect(check?.status, `case ${i}: ${ch.board.id} ${check?.text} inc=${JSON.stringify(inc)}`).toBe('ok');
      }
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('proposed pick-ups are >= 1.2 x FLC on the CT/5 A step with the step below too low, and earth pick-ups are <= 30 % of earth fault current', () => {
    const r = rng(306);
    let phaseCompared = 0;
    let earthCompared = 0;
    for (let i = 0; i < CASES; i++) {
      const { project } = randomNetwork(r, { forceVcb: true, forceEarthFault: true, passResults: false });
      // Force low phase pickups and high earth pickups so proposals are generated
      for (const rmu of project.rmus ?? []) {
        if (rmu.relay) {
          rmu.relay.pickupA = randRange(r, 1, 10);
          rmu.relay.earthPickupA = randRange(r, 600, 2000);
        }
      }
      for (const g of project.gridSources ?? []) {
        if (g.incomerRelay) {
          g.incomerRelay.pickupA = randRange(r, 1, 10);
          g.incomerRelay.earthPickupA = randRange(r, 600, 2000);
        }
      }

      const { chains, proposals } = collectAllSuggestions(project);

      for (const pr of proposals) {
        if (pr.field === 'pickupA') {
          let ctRatio: string | undefined;
          let flc: number;
          if ('rmu' in pr.target) {
            const rmuName = pr.target.rmu;
            ctRatio = project.rmus?.find((x) => x.name === rmuName)?.relay?.ctRatio;
            flc = Math.max(...chains.filter((c) => c.rmu.name === rmuName).map((c) => c.tx.flcMvA));
          } else {
            const gid = pr.target.gridId;
            ctRatio = project.gridSources?.find((x) => x.id === gid)?.incomerRelay?.ctRatio;
            flc = chains.filter((c) => c.grid?.id === gid).reduce((sum, c) => sum + c.tx.flcMvA, 0);
          }
          const step = indepPickupStepA(ctRatio);
          const minPu = 1.2 * flc;
          const nearestMultiple = Math.round(minPu / step) * step;
          if (nearBoundary(minPu, nearestMultiple)) continue;

          expect(pr.to, `case ${i}: pickup ${pr.to} < 1.2*FLC (${minPu})`).toBeGreaterThanOrEqual(minPu - REL_TOL);
          const ratio = pr.to / step;
          expect(
            Math.abs(ratio - Math.round(ratio)),
            `case ${i}: pickup ${pr.to} not on step ${step} (ctRatio=${ctRatio})`
          ).toBeLessThan(1e-6);
          expect(
            pr.to - step,
            `case ${i}: step below (${pr.to - step}) would still meet 1.2*FLC (${minPu})`
          ).toBeLessThan(minPu + REL_TOL);
          phaseCompared++;
        } else if (pr.field === 'earthPickupA') {
          const target = pr.target;
          const gid = 'rmu' in target
            ? project.rmus?.find((x) => x.name === target.rmu)?.sourceId
            : target.gridId;
          const efA = project.gridSources?.find((x) => x.id === gid)?.earthFaultA ?? project.gridSources?.[0]?.earthFaultA;
          if (!isPos(efA)) continue;
          expect(pr.to, `case ${i}: earthPickupA ${pr.to} <= 0`).toBeGreaterThan(0);
          expect(pr.to, `case ${i}: earthPickupA ${pr.to} > 30% of ${efA}`).toBeLessThanOrEqual(0.3 * efA + REL_TOL);
          earthCompared++;
        }
      }
    }
    expect(phaseCompared).toBeGreaterThanOrEqual(MIN_COMPARED);
    expect(earthCompared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });

  it('bad inputs (NaN, zero, negative, missing) never throw, never pass with NaN/infinite pick-up, and never propose invalid values', () => {
    const r = rng(307);
    const badVals = [NaN, 0, -1, -100, Infinity, -Infinity, undefined] as const;
    const maybeBad = (good: number | undefined): number | undefined => (chance(r, 0.35) ? pick(r, badVals) : good);
    let compared = 0;

    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      const badProj = cloneProject(project);
      badProj.studySettings = {
        gradingMarginRelayS: maybeBad(badProj.studySettings?.gradingMarginRelayS),
        gradingMarginFuseS: maybeBad(badProj.studySettings?.gradingMarginFuseS),
        inrushMultiple: maybeBad(badProj.studySettings?.inrushMultiple),
        inrushTimeS: maybeBad(badProj.studySettings?.inrushTimeS)
      };
      for (const g of badProj.gridSources ?? []) {
        g.kv = maybeBad(g.kv) as number;
        g.faultMva = maybeBad(g.faultMva);
        g.faultKa = maybeBad(g.faultKa);
        g.earthFaultA = maybeBad(g.earthFaultA);
        for (const rel of [g.incomerRelay, g.upstreamRelay]) {
          if (!rel) continue;
          rel.pickupA = maybeBad(rel.pickupA);
          rel.tms = maybeBad(rel.tms);
          rel.highSetA = maybeBad(rel.highSetA);
          rel.highSetDelayS = maybeBad(rel.highSetDelayS);
          rel.earthPickupA = maybeBad(rel.earthPickupA);
          rel.earthTms = maybeBad(rel.earthTms);
        }
      }
      for (const rmu of badProj.rmus ?? []) {
        rmu.fuseA = maybeBad(rmu.fuseA);
        if (rmu.fusePoints) {
          rmu.fusePoints = rmu.fusePoints.map((pt) => ({ a: maybeBad(pt.a) as number, s: maybeBad(pt.s) as number }));
        }
        if (rmu.relay) {
          rmu.relay.pickupA = maybeBad(rmu.relay.pickupA);
          rmu.relay.tms = maybeBad(rmu.relay.tms);
          rmu.relay.highSetA = maybeBad(rmu.relay.highSetA);
          rmu.relay.highSetDelayS = maybeBad(rmu.relay.highSetDelayS);
          rmu.relay.earthPickupA = maybeBad(rmu.relay.earthPickupA);
          rmu.relay.earthTms = maybeBad(rmu.relay.earthTms);
        }
      }
      for (const b of badProj.boards) {
        b.sourceKva = maybeBad(b.sourceKva);
        b.sourceImpedancePct = maybeBad(b.sourceImpedancePct);
        b.ratedCurrentA = maybeBad(b.ratedCurrentA);
        if (b.incomerBreaker) {
          b.incomerBreaker.isdMultiple = maybeBad(b.incomerBreaker.isdMultiple);
          b.incomerBreaker.tsdS = maybeBad(b.incomerBreaker.tsdS);
        }
      }
      const badResults: Record<string, GradingBoardFaults> = {};
      for (const [bid, f] of Object.entries(results!)) {
        badResults[bid] = { ikMaxKa: maybeBad(f.ikMaxKa), ikMinKa: maybeBad(f.ikMinKa) };
      }

      // Direct device helpers never throw
      const badCur = pick(r, badVals) as number;
      if (badProj.rmus?.[0]?.relay) {
        expect(() => relayTimeS(badProj.rmus![0].relay!, badCur)).not.toThrow();
        expect(() => relayEarthTimeS(badProj.rmus![0].relay!, badCur)).not.toThrow();
      }
      expect(() => fuseTimeS(badProj.rmus?.[0]?.fuseA as number, badCur, badProj.rmus?.[0]?.fusePoints)).not.toThrow();
      expect(() => lvBreakerTimeAtS(badProj.boards[0], badCur)).not.toThrow();

      // Chains, suggestions, apply and chart never throw
      let chainsA: MvGradingChain[] = [];
      let chainsB: MvGradingChain[] = [];
      expect(() => { chainsA = mvGradingChains(badProj, badResults); }, `case ${i}: mvGradingChains(badResults) threw`).not.toThrow();
      expect(() => { chainsB = mvGradingChains(badProj); }, `case ${i}: mvGradingChains() threw`).not.toThrow();

      for (const ch of [...chainsA, ...chainsB]) {
        for (const ck of ch.checks) {
          if (ck.status === 'ok') {
            expect(ck.at, `case ${i}: ok check has NaN/Infinity in at: ${JSON.stringify(ck)}`).not.toMatch(/NaN|Infinity/);
            expect(ck.value, `case ${i}: ok check has NaN/Infinity in value: ${JSON.stringify(ck)}`).not.toMatch(/NaN|Infinity/);
          }
        }
      }

      for (const ch of chainsB) {
        let s: ReturnType<typeof suggestMvSettings> = { proposals: [], unmet: [] };
        expect(() => { s = suggestMvSettings(badProj, ch); }, `case ${i}: suggestMvSettings threw`).not.toThrow();
        for (const pr of s.proposals) {
          expect(
            typeof pr.to === 'number' && Number.isFinite(pr.to) && pr.to > 0,
            `case ${i}: invalid proposal value ${JSON.stringify(pr)}`
          ).toBe(true);
        }
        expect(() => applyMvProposals(badProj, s.proposals), `case ${i}: applyMvProposals threw studySettings=${JSON.stringify(badProj.studySettings)}`).not.toThrow();
        expect(() => mvGradingChart(badProj, ch), `case ${i}: mvGradingChart threw studySettings=${JSON.stringify(badProj.studySettings)} tx=${JSON.stringify(ch.tx)}`).not.toThrow();
      }
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });
});

// ============================================================================================================
// Chart (Rule 21)
// ============================================================================================================

describe('MV grading rules: chart', () => {
  it('each relay or fuse curve point lies on the device time (0.01 s floor) and markers/fault lines match independent currents', () => {
    const r = rng(401);
    let compared = 0;
    let points = 0;
    for (let i = 0; i < CASES; i++) {
      const { project, results } = randomNetwork(r, { passResults: true });
      const settings = settingsOf(project);
      const lvKv = project.voltageV / 1000;
      const chains = mvGradingChains(project, results);

      for (const ch of chains) {
        const chart = mvGradingChart(project, ch);
        const mvKv = ch.grid?.kv ?? 11;
        const flc = indepFlcMvA(ch.board.sourceKva!, mvKv);
        const lvMaxAtMv = indepLvToMvKa(results![ch.board.id].ikMaxKa!, lvKv, mvKv);
        const mvBusKa = indepGridFaultKa(ch.grid);

        for (const curve of chart.curves) {
          let evalTime: ((a: number) => number | undefined) | undefined;
          let nearSkip: ((a: number) => boolean) | undefined;

          if (curve.label === `${ch.rmu.name} tee-off relay` && ch.rmu.relay) {
            evalTime = (a) => indepRelayTimeS(ch.rmu.relay!, a);
            nearSkip = (a) => nearRelayThresholds(ch.rmu.relay, a);
          } else if (curve.label.startsWith(`${ch.rmu.name} tee-off fuse`)) {
            evalTime = (a) => indepFuseTimeS(ch.rmu.fuseA ?? 0, a, ch.rmu.fusePoints);
            nearSkip = (a) => !ch.rmu.fusePoints?.length && isPos(ch.rmu.fuseA) && nearBoundary(a, 2 * ch.rmu.fuseA);
          } else if (curve.label === 'MV incomer relay' && ch.grid?.incomerRelay) {
            evalTime = (a) => indepRelayTimeS(ch.grid!.incomerRelay!, a);
            nearSkip = (a) => nearRelayThresholds(ch.grid!.incomerRelay, a);
          } else if (ch.grid && curve.label.startsWith(`${ch.grid.name} upstream relay`) && ch.grid.upstreamRelay) {
            evalTime = (a) => indepRelayTimeS(ch.grid!.upstreamRelay!, a);
            nearSkip = (a) => nearRelayThresholds(ch.grid!.upstreamRelay, a);
          }

          if (!evalTime) continue;
          for (const pt of curve.points) {
            if (nearSkip?.(pt.a)) continue;
            const raw = evalTime(pt.a);
            const expected = Math.max(0.01, raw ?? NaN);
            // Asserted only on a mismatch: there are too many points for an assertion each.
            if (!relClose(pt.s, expected)) {
              expect(pt.s, `case ${i}: chart point on ${curve.label} a=${pt.a} device time=${raw}`).toBe(expected);
            }
            points++;
          }
        }

        // Markers: inrush (circle) and withstand (square)
        const inrushMarker = chart.markers.find((m) => m.shape === 'circle');
        expect(inrushMarker, `case ${i}: missing inrush marker`).toBeDefined();
        expect(relClose(inrushMarker!.a, settings.inrushMultiple * flc), `case ${i}: inrush marker current`).toBe(true);
        expect(relClose(inrushMarker!.s, settings.inrushTimeS), `case ${i}: inrush marker time`).toBe(true);

        const withstandMarker = chart.markers.find((m) => m.shape === 'square');
        expect(withstandMarker, `case ${i}: missing withstand marker`).toBeDefined();
        expect(relClose(withstandMarker!.a, lvMaxAtMv * 1000), `case ${i}: withstand marker current`).toBe(true);
        expect(relClose(withstandMarker!.s, 2), `case ${i}: withstand marker time`).toBe(true);

        // Fault lines: LV busbar and MV bus
        const lvLine = chart.faults.find((f) => f.label.startsWith('LV busbar fault'));
        expect(lvLine, `case ${i}: missing LV fault line`).toBeDefined();
        expect(relClose(lvLine!.a, lvMaxAtMv * 1000), `case ${i}: LV fault line current`).toBe(true);

        if (mvBusKa !== undefined) {
          const mvLine = chart.faults.find((f) => f.label.startsWith('MV bus fault'));
          expect(mvLine, `case ${i}: missing MV fault line`).toBeDefined();
          expect(relClose(mvLine!.a, mvBusKa * 1000), `case ${i}: MV fault line current`).toBe(true);
        }

        compared++;
      }
    }
    expect(points).toBeGreaterThan(10000);
    expect(compared).toBeGreaterThanOrEqual(MIN_COMPARED);
  });
});
