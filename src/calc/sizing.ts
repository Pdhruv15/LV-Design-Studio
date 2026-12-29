import { GENERATOR_KVA } from './sizeLists';
import { boardVoltageV, breakerSideRatio } from './boardVoltage';
import { vdEvaluator, feederRating, izEvaluator, designCurrentA, trayFactorOf, evaluateFeeder, faultWithUnits, feederStartZ, runsOf, selectCableRuns, sourceAssumed, upstreamVoltageDropPct, voltageDropPct } from './electrical';
import { boardTotals, loadTypeOf } from './summary';
import { switchedKvar } from './capSwitching';
import { dutyOf, fireView, normalKw } from './circuitDuty';
import { breakerTypeOf, evaluateEarthing } from './earthing';
import { cables, cpcOf } from './cableTable';
import { isMotor, motorStartDipPct, runningKva, startingKva } from './motor';
import { generatorFor } from '../database/catalog';
import { settingsOf, type Board, type BreakerType, type Feeder, type Project } from '../types';
import { forgetNetworks } from './network';
import { combinationAllowed, isLimitRemark, limitsApply, minBreakerA, projectLimitsOf, sizedUpRemark, sizingLimitsOf } from './authorityLimits';

const SQRT3 = Math.sqrt(3);

export const STANDARD_BREAKER_A = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000];
/** A transformer's own main breakers: the standard ratings and the next frame above them. */
const TRANSFORMER_BREAKER_A = [...STANDARD_BREAKER_A, 5000];
/** Main breaker (and main busbar) of a transformer: the first rating that carries its full-load current; undefined when none does. */
export const transformerBreakerA = (kva: number, voltageV: number): number | undefined => {
  const flcA = (kva * 1000) / (SQRT3 * voltageV);
  return TRANSFORMER_BREAKER_A.find((a) => a >= flcA - 1e-9);
};
export const STANDARD_ICU_KA = [6, 10, 15, 25, 36, 50, 65, 70, 85, 100];

let breakerList = STANDARD_BREAKER_A;
let icuList = STANDARD_ICU_KA;

/** Breaker ratings the sizing may choose from (Breakers.xlsx, else standard). */
export const breakerRatings = () => breakerList;
/** Icu steps the sizing may choose from (Breakers.xlsx Icu column, else standard). */
export const icuSteps = () => icuList;

/** Sets the ratings / Icu steps from the database (null or empty = standard). */
export function setBreakerLists(ratings: number[] | null, icu: number[] | null): void {
  const clean = (l: number[] | null, fallback: number[]) => (l && l.length ? [...new Set(l)].sort((a, b) => a - b) : fallback);
  breakerList = clean(ratings, STANDARD_BREAKER_A);
  icuList = clean(icu, STANDARD_ICU_KA);
  forgetNetworks();
}
export const STANDARD_GENERATOR_KVA = [...GENERATOR_KVA];

export { settingsOf };
const nextStandard = (list: number[], v: number) => list.find((x) => x >= v - 1e-9);

// ------------------------------------------------------------------ generator

export const isEssential = (f: Feeder) => !f.feedsBoardId && !f.generation && (f.essential ?? (!!f.fireOnly || loadTypeOf(f) === 'fire-pump'));

/** Boards backed by a standby generator (through an ATS), and every board
 * below them. */
export function standbyBoards(project: Project): Set<string> {
  const out = new Set(project.boards.filter((b) => b.standby).map((b) => b.id));
  for (let added = true; added; ) {
    added = false;
    for (const b of project.boards) if (b.upstreamId && out.has(b.upstreamId) && !out.has(b.id)) { out.add(b.id); added = true; }
  }
  return out;
}

/** Loads the generator must carry: those marked essential (fire pumps by
 * default, and fire-only loads) and everything on a generator-backed board. */
export function essentialFeeders(project: Project): Feeder[] {
  const backed = standbyBoards(project);
  return project.feeders.filter((f) => !f.feedsBoardId && !f.generation && !f.kvar && (isEssential(f) || backed.has(f.boardId)));
}

export const STANDARD_UPS_KVA = [1, 2, 3, 6, 10, 15, 20, 30, 40, 60, 80, 100, 120, 160, 200, 250, 300, 400, 500, 600, 800];

/** Demand kVA of everything supplied through a board. */
export function boardDemandKva(project: Project, boardId: string): number {
  const t = boardTotals(project, boardId);
  return Math.hypot(t.demandKw, Math.max(0, t.demandKvar));
}

// ---- Generator selection: running kVA and running kW, both within the loading limit ----

/** Rated PF of a standard generator set (typical 3-phase rating): rated kW = 0.8 × rated kVA,
 * unless the Generators catalogue gives the set's own kW. */
export const GENERATOR_RATED_PF = 0.8;
export const generatorRatedKw = (kva: number): number => generatorFor(kva)?.kw ?? kva * GENERATOR_RATED_PF;

export interface GeneratorChoice {
  /** The standard set chosen, or undefined when none fits (no-fit). */
  kva?: number;
  kw?: number;
  /** Rating the running load needs: max(kVA ÷ L, kW ÷ (0.8 × L)). */
  runningKva: number;
  /** Rating the largest motor start needs (already a full rating — not divided by L again). */
  startKva: number;
  /** The rating that sets the size, and which constraint gives it. */
  requiredKva: number;
  governing: 'kVA' | 'kW' | 'motor start';
  noFit: boolean;
}

/** The smallest standard set with ratedKva × L ≥ demand kVA, ratedKw × L ≥ demand kW and ratedKva ≥ the
 * motor-start rating. Load PF (in demandKw / demandKva), the set's rated PF and the loading fraction L stay distinct. */
export function chooseGenerator(demandKw: number, demandKva: number, loadingFrac: number, startKva = 0): GeneratorChoice {
  const L = loadingFrac > 0 ? loadingFrac : 1;
  const byKva = demandKva / L, byKw = demandKw / (GENERATOR_RATED_PF * L);
  const runningKva = Math.max(byKva, byKw);
  const requiredKva = Math.max(runningKva, startKva);
  const governing: GeneratorChoice['governing'] = startKva > runningKva ? 'motor start' : byKw > byKva + 1e-9 ? 'kW' : 'kVA';
  const eps = 1e-9;
  const kva = STANDARD_GENERATOR_KVA.find((k) => k * L >= demandKva - eps && generatorRatedKw(k) * L >= demandKw - eps && k >= startKva - eps);
  return { kva, kw: kva !== undefined ? generatorRatedKw(kva) : undefined, runningKva, startKva, requiredKva, governing, noFit: kva === undefined && requiredKva > 0 };
}

/** Standard generator for a board's load at the design loading limit (kVA and kW). Undefined when the
 * board has load but no standard set fits; an empty board gets the smallest set. */
export function generatorChoiceForBoard(project: Project, boardId: string): GeneratorChoice {
  const p = fireView(project), t = boardTotals(p, boardId);
  return chooseGenerator(Math.max(0, t.demandKw), boardDemandKva(p, boardId), settingsOf(project).generatorMaxLoadingPct / 100);
}
export function generatorForBoard(project: Project, boardId: string): number | undefined {
  const c = generatorChoiceForBoard(project, boardId);
  return c.requiredKva > 0 ? c.kva : STANDARD_GENERATOR_KVA[0];
}

/** UPS loading, % of its kVA. */
export function upsLoadingPct(project: Project, board: Board): number | undefined {
  return board.upsKva ? (boardDemandKva(fireView(project), board.id) / board.upsKva) * 100 : undefined;
}

export interface GeneratorSizing {
  essential: Feeder[];
  demandKw: number;
  demandKva: number;
  /** Running rating needed: max(kVA ÷ L, kW ÷ (0.8 × L)). */
  designKva: number;
  recommendedKva?: number;
  recommendedKw?: number;
  /** kW or kVA sets the size; no standard set fits. */
  governing: GeneratorChoice['governing'];
  noFit: boolean;
  /** The motor with the largest starting kVA (with its starter). */
  largestMotor?: { feeder: Feeder; runningKva: number; startingKva: number; dipPct?: number };
}

/** Standby generator sized on the running demand of the essential loads.
 * The largest motor's direct-on-line starting kVA (≈ 6 × running) is shown
 * so it can be checked against the generator's transient dip data — that
 * check needs the manufacturer's curves and is not automated. */
export function sizeGenerator(project: Project): GeneratorSizing {
  const s = settingsOf(project);
  const essential = essentialFeeders(project);
  let p = 0;
  let q = 0;
  for (const f of essential) {
    const kw = dutyOf(f) === 'fire' ? f.loadKw : normalKw(f);
    p += kw;
    q += kw * Math.tan(Math.acos(Math.min(Math.max(f.powerFactor, 0.01), 1)));
  }
  const demandKva = Math.hypot(p, q);
  const choice = chooseGenerator(p, demandKva, s.generatorMaxLoadingPct / 100);
  const designKva = choice.runningKva;
  const recommendedKva = essential.length ? choice.kva : undefined;
  const motors = essential
    .filter(isMotor)
    .map((f) => ({ feeder: f, runningKva: runningKva(f), startingKva: startingKva(f), dipPct: recommendedKva ? motorStartDipPct(startingKva(f), recommendedKva) : undefined }))
    .sort((a, b) => b.startingKva - a.startingKva);
  return {
    essential,
    demandKw: p,
    demandKva,
    designKva,
    recommendedKva,
    recommendedKw: recommendedKva !== undefined ? choice.kw : undefined,
    governing: choice.governing,
    noFit: essential.length > 0 && choice.noFit,
    largestMotor: motors[0]
  };
}

// --------------------------------------------------- power factor correction

export interface PfcSizing {
  boardId: string;
  demandKw: number;
  demandKvar: number;
  pfBefore: number;
  pfTarget: number;
  requiredKvar: number; // exact
  bankKvar: number; // rounded up to 25 kvar steps
  pfAfter: number;
  kvaBefore: number;
  kvaAfter: number;
  currentBeforeA: number;
  currentAfterA: number;
}

/** Capacitor bank at a board: Qc = P (tan φ1 − tan φ2), in 25 kvar steps. */
export function sizePfc(project: Project, boardId: string): PfcSizing {
  const target = settingsOf(project).pfTarget;
  const t = boardTotals(project, boardId);
  const p = t.demandKw;
  const q = t.demandKvar;
  const kvaBefore = Math.hypot(p, q);
  const pfBefore = kvaBefore > 0 ? p / kvaBefore : 1;
  const requiredKvar = pfBefore >= target ? 0 : Math.max(0, q - p * Math.tan(Math.acos(target)));
  const bankKvar = Math.max(0, Math.ceil(requiredKvar / 25 - 1e-9)) * 25;
  const qAfter = q - switchedKvar(p, q, bankKvar, bankKvar / 25, target); // the steps an automatic bank switches in
  const kvaAfter = Math.hypot(p, qAfter);
  const i = (kva: number) => (kva * 1000) / (SQRT3 * boardVoltageV(project, boardId));
  return {
    boardId,
    demandKw: p,
    demandKvar: q,
    pfBefore,
    pfTarget: target,
    requiredKvar,
    bankKvar,
    pfAfter: kvaAfter > 0 ? p / kvaAfter : 1,
    kvaBefore,
    kvaAfter,
    currentBeforeA: i(kvaBefore),
    currentAfterA: i(kvaAfter)
  };
}

// --------------------------------------------------- breaker & cable selection

/** Voltage-drop budget used when recommending cables: incomers get a fixed
 * share; final circuits get what is left of 85 % of the limit (the point
 * where the checks start warning). */
const INCOMER_VD_BUDGET_PCT = 1;

export interface Recommendation {
  feeder: Feeder;
  ib: number;
  breakerRatingA?: number;
  breakerType: BreakerType;
  breakerIcuKa?: number;
  cableCsaMm2?: number;
  /** Cable runs in parallel for cableCsaMm2. */
  parallel?: number;
  /** Earth conductor for the earth fault, when the size that follows from the cable is too small. */
  cpcMm2?: number;
  /** The feeder's remarks after sizing: a limit remark ("DEWA Table 3: …") is added, replaced or cleared; the user's own are kept. */
  remarks?: string;
  changed: boolean;
  note?: string;
}

/** 'fix' only upsizes what fails a criterion and keeps anything already
 * adequate; 'optimise' also downsizes oversized breakers, Icu and cables. */
export type SelectionMode = 'fix' | 'optimise';

/** The sized circuit's cable and earth conductor made large enough for an earth fault at its far end (IEC 60364-4-41 411.4
 * and 60364-5-54 543.1.2): first the cable goes up, same runs, until the device disconnects in time (a larger cable has a
 * lower loop impedance); then the earth conductor until it carries the fault. Undefined when nothing has to change or the
 * loop is not known. `unmet`: no size disconnects in time, so the circuit needs earth leakage protection. */
function forEarthFault(project: Project, sized: Feeder, allow?: (csa: number, runs: number) => boolean): { csaMm2?: number; cpcMm2?: number; unmet?: boolean } | undefined {
  if (sized.busduct || sized.kvar || sized.generation) return undefined;
  const first = evaluateEarthing(project, sized);
  if (first.sourceMissing || first.lengthMissing) return undefined;
  let f = sized, r = first;
  if (r.disconnection === 'bad') {
    const larger = cables().filter((c) => c.csaMm2 > sized.cableCsaMm2 && (!allow || allow(c.csaMm2, runsOf(sized))));
    for (const c of larger) {
      const x = { ...sized, cableCsaMm2: c.csaMm2, cpcMm2: undefined }, rx = evaluateEarthing(project, x);
      if (rx.disconnection !== 'bad') { f = x; r = rx; break; }
    }
    if (r.disconnection === 'bad') return { unmet: true };
  }
  if (r.adiabatic === 'bad') {
    const cpc = cables().find((c) => c.csaMm2 > cpcOf(f) && evaluateEarthing(project, { ...f, cpcMm2: c.csaMm2 }).adiabatic !== 'bad');
    if (cpc) f = { ...f, cpcMm2: cpc.csaMm2 };
  }
  return f === sized ? undefined : { ...(f.cableCsaMm2 !== sized.cableCsaMm2 ? { csaMm2: f.cableCsaMm2 } : {}), ...(f.cpcMm2 !== sized.cpcMm2 && f.cpcMm2 ? { cpcMm2: f.cpcMm2 } : {}) };
}

export function recommend(project: Project, f: Feeder, mode: SelectionMode = 'fix'): Recommendation {
  const ib = designCurrentA(f, project);
  const ratio = breakerSideRatio(project, f), ibBreaker = ib * ratio; // behind an in-line transformer the breaker carries Ib × Vs / Vp
  // In ≥ Ib / 0.85 keeps breaker loading below the 85 % warning threshold.
  // Capacitor banks: In ≥ 1.43 × rated current (IEC 60831 — 1.3 for
  // harmonics × 1.1 capacitance tolerance); otherwise keep loading < 85 %.
  const limits = limitsApply(f) ? sizingLimitsOf(project) : undefined;
  const minIn = nextStandard(breakerRatings(), Math.max(f.kvar ? ib * 1.43 : ibBreaker / 0.85, minBreakerA(limits, f)));
  const breakerRatingA = mode === 'fix' && minIn !== undefined && f.breakerRatingA >= minIn ? f.breakerRatingA : minIn;
  const faultKA = faultWithUnits(project, f.boardId, feederStartZ(project, f)).ikKa; // a tap-off MCCB: the fault at its tap-off
  const minIcu = nextStandard(icuSteps(), faultKA);
  // A placeholder fault level (no source data) is no ground for a new Icu: the feeder's own stays.
  const faultAssumed = sourceAssumed(project, f.boardId);
  const breakerIcuKa = faultAssumed || (mode === 'fix' && f.breakerIcuKa >= faultKA) ? f.breakerIcuKa : minIcu;
  const current = breakerTypeOf(f);
  const isMcb = current === 'B' || current === 'C' || current === 'D';
  const breakerType: BreakerType =
    breakerRatingA && breakerRatingA > 1600
      ? 'ACB'
      : breakerRatingA && breakerRatingA > 63
        ? mode === 'fix' && current === 'ACB' ? 'ACB' : 'MCCB'
        : mode === 'fix' || isMcb ? current : 'C'; // ≤ 63 A: keep the device type; optimise swaps an MCCB for an MCB

  const budget = f.feedsBoardId
    ? INCOMER_VD_BUDGET_PCT
    : project.vdLimitPct * 0.85 - upstreamVoltageDropPct(project, f.boardId);
  // One run up to 300 mm², then 2–4 runs in parallel (up to 8 for the
  // big feeders above 1000 A, e.g. a transformer's main LV feeders).
  // The authority's limits (DEWA Table 3, DB feeder minimum) can only make the cable larger.
  const select = (allow?: (csa: number, runs: number) => boolean) => breakerRatingA
    ? selectCableRuns(ib, f.lengthM, boardVoltageV(project, f.boardId), f.cores, f.powerFactor, project.ambientC, budget, breakerRatingA / ratio, ib > 1000 ? 8 : 4, trayFactorOf(project, f)?.factor, project.vdTempC, vdEvaluator(f, project), izEvaluator(f, project), allow) ?? undefined
    : undefined;
  const allow = limits && breakerRatingA ? (csa: number, runs: number) => combinationAllowed(limits, f, csa, runs, breakerRatingA, ib) : undefined;
  const minCable = f.busduct ? undefined : select(allow); // a busduct is never resized as a cable
  // 'fix' keeps the cable the feeder has when it already meets both the
  // breaker (Iz ≥ In), the voltage drop budget and the authority's limits.
  const keep = !!f.busduct || mode === 'fix' && !!breakerRatingA &&
    feederRating(project, f).iz >= Math.max(ib, breakerRatingA / ratio) &&
    voltageDropPct(f, project) <= budget + 1e-9 &&
    (!allow || allow(f.cableCsaMm2, runsOf(f)));
  let cableCsaMm2 = keep ? f.cableCsaMm2 : minCable?.csaMm2;
  const parallel = keep ? runsOf(f) : minCable?.runs;
  // Remark when the limits, not the calculation, set the size; cleared when they no longer do.
  const byCalc = allow && !keep && minCable ? select() : undefined;
  const limitRemark = limits && breakerRatingA && minCable && byCalc && (byCalc.csaMm2 !== minCable.csaMm2 || byCalc.runs !== minCable.runs)
    ? sizedUpRemark(limits, f, byCalc, minCable, breakerRatingA)
    : undefined;
  const remarks = keep ? f.remarks : isLimitRemark(f.remarks, projectLimitsOf(project)) ? limitRemark : !f.remarks?.trim() ? limitRemark ?? f.remarks : f.remarks;

  const byFault = breakerRatingA && cableCsaMm2
    ? forEarthFault(project, applyRecommendation(f, { feeder: f, ib, breakerRatingA, breakerType, breakerIcuKa, cableCsaMm2, parallel, remarks, changed: false }), allow)
    : undefined;
  if (byFault?.csaMm2) cableCsaMm2 = byFault.csaMm2;
  const cpcMm2 = byFault?.cpcMm2;
  const faultNote = byFault?.unmet ? 'Earth fault: no cable size disconnects in time — add earth leakage protection'
    : byFault?.csaMm2 ? `Cable raised to ${byFault.csaMm2} mm² for the earth fault${cpcMm2 ? `, earth conductor ${cpcMm2} mm²` : ''}`
      : cpcMm2 ? `Earth conductor ${cpcMm2} mm² for the earth fault` : undefined;

  const note = !breakerRatingA
    ? 'Current above the largest standard breaker'
    : !cableCsaMm2
      ? `No cable fits, even ${ib > 1000 ? 8 : 4} runs of 300 mm² — shorten the run, split the load or use busbar trunking`
      : limitRemark
        ? limitRemark
        : faultNote ? faultNote
        : parallel && parallel > 1 && parallel !== runsOf(f)
          ? `${parallel} cables in parallel`
          : undefined;
  const changed =
    (breakerRatingA !== undefined && breakerRatingA !== f.breakerRatingA) ||
    (breakerIcuKa !== undefined && breakerIcuKa !== f.breakerIcuKa) ||
    (cableCsaMm2 !== undefined && cableCsaMm2 !== f.cableCsaMm2) ||
    (parallel !== undefined && parallel !== runsOf(f)) ||
    breakerType !== current ||
    (cpcMm2 !== undefined && cpcMm2 !== cpcOf(f)) ||
    (remarks ?? '') !== (f.remarks ?? '');
  return { feeder: f, ib, breakerRatingA, breakerType, breakerIcuKa, cableCsaMm2, parallel, ...(cpcMm2 !== undefined ? { cpcMm2 } : {}), remarks, changed, note };
}

export function applyRecommendation(f: Feeder, r: Recommendation): Feeder {
  return {
    ...f,
    breakerRatingA: r.breakerRatingA ?? f.breakerRatingA,
    breakerIcuKa: r.breakerIcuKa ?? f.breakerIcuKa,
    cableCsaMm2: r.cableCsaMm2 ?? f.cableCsaMm2,
    parallel: r.parallel !== undefined ? (r.parallel > 1 ? r.parallel : undefined) : f.parallel,
    breakerType: r.breakerType,
    remarks: r.remarks,
    cpcMm2: r.cpcMm2 ?? (r.cableCsaMm2 && r.cableCsaMm2 !== f.cableCsaMm2 ? undefined : f.cpcMm2) // re-derive CPC for a new cable size
  };
}

/** Applies every recommendation, incomers first (top of the tree down), so
 * each circuit is sized against the upstream voltage drop and fault level
 * that result from the circuits above it. */
export function applyAllRecommendations(project: Project, mode: SelectionMode = 'fix'): Project {
  const depth = (boardId: string): number => {
    const b = project.boards.find((x) => x.id === boardId);
    return b?.upstreamId ? 1 + depth(b.upstreamId) : 0;
  };
  const order = [...project.feeders].sort((a, b) => depth(a.boardId) - depth(b.boardId) || Number(!!b.feedsBoardId) - Number(!!a.feedsBoardId));
  let p = project;
  for (const f of order) {
    const current = p.feeders.find((x) => x.id === f.id)!;
    const next = applyRecommendation(current, recommend(p, current, mode));
    p = { ...p, feeders: p.feeders.map((x) => (x.id === f.id ? next : x)) };
  }
  return p;
}

/** Whether a feeder already passes every check (used to label rows). */
export const passes = (project: Project, f: Feeder) => evaluateFeeder(project, f).status === 'ok';
