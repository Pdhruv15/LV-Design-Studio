import { cableView } from './circuitDuty';
import type { Project } from '../types';
import { boardVoltageV } from './boardVoltage';
import { supplyPhaseOf } from './boardPhases';
import { boardPhasePQ, onIncomer, type PhasePQ } from './loadSchedule';
import { summarizeBuilding } from './building';
import { boardTotals } from './summary';
import { panelSummary } from './panelDemand';
import { faultWithUnits, impedanceToBoard, sourceAssumed, upstreamVoltageDropPct } from './electrical';
import { STANDARD_BREAKER_A } from './sizing';
import { fig } from '../util/format';
import { findFloor, floorList, levelKey } from '../model/levels';

/** Busbar trunking risers (busway) for high-rise buildings, instead of
 * cables: a riser from a main board up the building with a tap-off unit on
 * each floor. Sized from the tap-offs' demand on the most loaded phase, with
 * the diversity of IEC 61439-6, derated for ambient; voltage drop floor by floor with the
 * distributed load; short-circuit withstand against the fault at the source;
 * dimensions, weight, lengths and fittings for the BOQ.
 *
 * The data per rating are typical values for sandwich-type busway — replace
 * them with the manufacturer's (e.g. RR) catalogue in the data table. */

export type BusMaterial = 'cu' | 'al';

export interface BusbarType {
  ratingA: number;
  csaMm2: number; // conductor area per phase
  rMohmPerM: number; // phase resistance at 20 °C (the manufacturer's), mΩ/m
  xMohmPerM: number; // phase reactance, mΩ/m
  icwKa: number; // rated short-time withstand, 1 s
  widthMm: number;
  heightMm: number;
  kgPerM: number;
  /** Protective conductor (housing) resistance, mΩ/m, from the manufacturer; blank = the phase R (typical). */
  peMohmPerM?: number;
}

export type BusbarData = Record<BusMaterial, BusbarType[]>;

/** Typical sandwich busway, 3P + N (100 %) + PE housing, 40 °C reference. */
export const TYPICAL_BUSBAR_DATA: BusbarData = {
  cu: [
    { ratingA: 630, csaMm2: 420, rMohmPerM: 0.110, xMohmPerM: 0.030, icwKa: 36, widthMm: 135, heightMm: 90, kgPerM: 13 },
    { ratingA: 800, csaMm2: 530, rMohmPerM: 0.085, xMohmPerM: 0.026, icwKa: 50, widthMm: 135, heightMm: 105, kgPerM: 15 },
    { ratingA: 1000, csaMm2: 670, rMohmPerM: 0.065, xMohmPerM: 0.022, icwKa: 50, widthMm: 135, heightMm: 120, kgPerM: 18 },
    { ratingA: 1250, csaMm2: 830, rMohmPerM: 0.052, xMohmPerM: 0.019, icwKa: 65, widthMm: 135, heightMm: 135, kgPerM: 21 },
    { ratingA: 1600, csaMm2: 1070, rMohmPerM: 0.040, xMohmPerM: 0.016, icwKa: 80, widthMm: 135, heightMm: 165, kgPerM: 26 },
    { ratingA: 2000, csaMm2: 1330, rMohmPerM: 0.031, xMohmPerM: 0.013, icwKa: 80, widthMm: 135, heightMm: 200, kgPerM: 32 },
    { ratingA: 2500, csaMm2: 1670, rMohmPerM: 0.025, xMohmPerM: 0.011, icwKa: 100, widthMm: 135, heightMm: 245, kgPerM: 39 },
    { ratingA: 3200, csaMm2: 2130, rMohmPerM: 0.019, xMohmPerM: 0.008, icwKa: 100, widthMm: 135, heightMm: 330, kgPerM: 52 },
    { ratingA: 4000, csaMm2: 2670, rMohmPerM: 0.015, xMohmPerM: 0.007, icwKa: 120, widthMm: 135, heightMm: 400, kgPerM: 64 },
    { ratingA: 5000, csaMm2: 3330, rMohmPerM: 0.012, xMohmPerM: 0.006, icwKa: 120, widthMm: 135, heightMm: 490, kgPerM: 78 }
  ],
  al: [
    { ratingA: 630, csaMm2: 630, rMohmPerM: 0.135, xMohmPerM: 0.030, icwKa: 36, widthMm: 135, heightMm: 120, kgPerM: 9 },
    { ratingA: 800, csaMm2: 800, rMohmPerM: 0.105, xMohmPerM: 0.026, icwKa: 50, widthMm: 135, heightMm: 135, kgPerM: 11 },
    { ratingA: 1000, csaMm2: 1000, rMohmPerM: 0.085, xMohmPerM: 0.023, icwKa: 50, widthMm: 135, heightMm: 165, kgPerM: 13 },
    { ratingA: 1250, csaMm2: 1250, rMohmPerM: 0.068, xMohmPerM: 0.019, icwKa: 65, widthMm: 135, heightMm: 200, kgPerM: 16 },
    { ratingA: 1600, csaMm2: 1600, rMohmPerM: 0.052, xMohmPerM: 0.016, icwKa: 65, widthMm: 135, heightMm: 245, kgPerM: 20 },
    { ratingA: 2000, csaMm2: 2000, rMohmPerM: 0.042, xMohmPerM: 0.013, icwKa: 80, widthMm: 135, heightMm: 330, kgPerM: 26 },
    { ratingA: 2500, csaMm2: 2500, rMohmPerM: 0.034, xMohmPerM: 0.011, icwKa: 80, widthMm: 135, heightMm: 400, kgPerM: 32 },
    { ratingA: 3200, csaMm2: 3200, rMohmPerM: 0.026, xMohmPerM: 0.008, icwKa: 100, widthMm: 135, heightMm: 490, kgPerM: 40 },
    { ratingA: 4000, csaMm2: 4000, rMohmPerM: 0.021, xMohmPerM: 0.007, icwKa: 100, widthMm: 270, heightMm: 400, kgPerM: 52 }
  ]
};

/** Busway R at operating temperature ÷ R at 20 °C: the flat 1.2 the app takes for cables with no temperature set. Used for
 * the voltage drop and the earth fault loop; the maximum fault takes R20. */
export const BUSWAY_R_OPERATING_FACTOR = 1.2;

export const MATERIAL_LABEL: Record<BusMaterial, string> = { cu: 'Copper', al: 'Aluminium' };
export const TAPOFF_A = [32, 63, 100, 125, 160, 250, 315, 400, 630];

export interface RiserFloor {
  id: string;
  name: string; // e.g. "Level 5"
  /** Board on this floor (its demand is used), or a load entered here. */
  boardId?: string;
  kw?: number;
  pf?: number;
  /** Floors with the same load: the tap-off repeats (e.g. typical floors 3–20). */
  count?: number;
}

export interface BusRiser {
  id: string;
  name: string;
  sourceBoardId?: string; // where it starts (fault level and feeding breaker)
  material: BusMaterial;
  /** Horizontal run from the board to the riser foot (m). */
  feedM: number;
  floorHeightM: number;
  /** Floors below the first tap-off (e.g. basements the riser passes). */
  offsetFloors: number;
  /** Diversity typed by the user; wins over the rule when set. */
  diversity?: number;
  /** How the riser's own diversity is chosen when none is typed: 'forms' = 1.0 (each tap-off at its
   * maximum demand on its MD form), 'iec' = IEC 61439-6 by the number of tap-offs. Absent = 'forms'
   * when every floor is an existing board, else 'iec'. */
  diversityRule?: 'forms' | 'iec';
  ambientC?: number; // default: the project's
  /** Where the tap-off heights come from: 'levels' = each floor's own elevation in Building information (above or below the
   * source board's level), 'one' = floorHeightM and offsetFloors. Absent = 'levels' when every floor has a level, else 'one'. */
  floorHeights?: 'levels' | 'one';
  elementM: number; // standard straight length (m)
  elbows: number;
  /** True when the busway has no integral PE (its housing is not the protective conductor): its tap-off panels are then
   * earthed through the earth riser cable and count in its size (adiabatic only). Absent = integral PE. */
  noIntegralPe?: boolean;
  floors: RiserFloor[];
}

export const newRiser = (id: string, sourceBoardId?: string): BusRiser => ({
  id, name: `Busbar riser ${id}`, sourceBoardId, material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 1, elementM: 3, elbows: 2,
  floors: Array.from({ length: 6 }, (_, i) => ({ id: `F${i + 1}`, name: `Level ${i + 1}`, kw: 60, pf: 0.9 }))
});

/** Rated diversity factor for a number of circuits (IEC 61439-6 / 61439-1 Table 101). */
export const iecDiversity = (circuits: number) => (circuits <= 1 ? 1 : circuits <= 3 ? 0.9 : circuits <= 5 ? 0.8 : circuits <= 9 ? 0.7 : 0.6);

/** Ambient derating, 40 °C reference (typical busway: ≈ 1 % per °C above 40 °C). */
export const ambientFactor = (ambientC: number) => Math.min(1.1, Math.max(0.6, 1 - Math.max(-10, ambientC - 40) * 0.01));

const SQRT3 = Math.sqrt(3);
const PHASES = ['R', 'Y', 'B'] as const;
const evenly = (p: number, q: number): PhasePQ => ({ R: { p: p / 3, q: q / 3 }, Y: { p: p / 3, q: q / 3 }, B: { p: p / 3, q: q / 3 } });
/** Σ of the loads per phase, times k. */
const sumPhases = (xs: PhasePQ[], k: number): PhasePQ => {
  const at = (ph: 'R' | 'Y' | 'B') => ({ p: xs.reduce((a, x) => a + x[ph].p, 0) * k, q: xs.reduce((a, x) => a + x[ph].q, 0) * k });
  return { R: at('R'), Y: at('Y'), B: at('B') };
};
const nextStd = (list: number[], v: number) => list.find((x) => x >= v - 1e-9);

export interface RiserFloorResult {
  floor: RiserFloor;
  kw: number; // each
  kvar: number; // each, signed (negative = leading, from a board-linked floor)
  kva: number;
  currentA: number; // each tap-off, on its most loaded phase (all of it on one for a single-phase board)
  tapOffA?: number;
  /** The breaker in the tap-off unit (a board floor's incoming feeder); the unit is at least this. */
  mccbA?: number;
  heightM: number; // the tap-off's height above the riser foot; negative below it (the busway runs down to it)
  vdPct: number; // from the source board to this tap-off (riser only)
}

export interface RiserSection {
  label: string;
  kind: 'concentrated' | 'distributed';
  lengthM: number;
  p: number; // kW carried (after diversity)
  q: number; // kvar carried, signed
  currentA: number; // on its most loaded phase
  vdPct: number; // this section only: 100 × 1000 × L × (R·P + X·Q) ÷ U² when balanced, else its worst phase with 3 × that phase's P and Q
  floor?: string;
  /** The board tapped at the end of this section (a board-linked floor). */
  boardId?: string;
  /** On the run going down from the riser foot (floors below the source board); absent = the feed or the run going up. */
  down?: true;
}

export interface RiserResult {
  riser: BusRiser;
  tapOffs: number;
  connectedKw: number;
  diversity: number;
  diversityRule: 'typed' | 'forms' | 'iec';
  /** Every floor is an existing board (so its load is its MD-form maximum demand). */
  allBoards: boolean;
  demandKw: number;
  demandKva: number;
  pf: number;
  designA: number; // on the most loaded phase
  ambientC: number;
  derate: number;
  requiredA: number; // design ÷ derating
  type?: BusbarType; // selected
  /** The other material's size, for comparison. */
  alternative?: { material: BusMaterial; type?: BusbarType };
  currentDensity?: number; // A/mm² at the design current
  feederBreakerA?: number;
  faultKa?: number;
  icwOk?: boolean;
  /** The fault level rests on the placeholder source: icwOk is then left open ("not verified"). */
  icwAssumed?: true;
  floors: RiserFloorResult[];
  /** Where the tap-off heights came from (see BusRiser.floorHeights). */
  heightsFrom: 'levels' | 'one';
  /** The feed and each riser section with the (diversified) P and signed Q it carries and its own drop
   * (ENG-011) — one evaluator for the page, the floor rows, the VD study and the reports. */
  sections: RiserSection[];
  /** Drop at the last tap-off: the higher of the two ends when the busway runs both up and down. */
  vdTopPct: number;
  /** The floor of that last tap-off. */
  vdEndFloor?: string;
  lengthM: number; // feed + vertical (up and down)
  elements: number;
  weightKg?: number;
  notes: string[];
  /** Input is missing or not valid (named in the notes): nothing here is a pass. */
  invalid?: true;
}

const pfOf = (pf?: number) => Math.min(Math.max(pf ?? 0.9, 0.3), 1);

/** The riser's diversity and the rule it came from: typed, else the chosen rule, else 'forms' (1.0) when
 * every floor is a board and IEC 61439-6 by tap-offs otherwise. */
export function riserDiversityOf(project: Project, r: BusRiser, tapOffs: number): { value: number; rule: 'typed' | 'forms' | 'iec'; allBoards: boolean } {
  const allBoards = r.floors.length > 0 && r.floors.every((f) => !!f.boardId && project.boards.some((b) => b.id === f.boardId));
  if (r.diversity !== undefined) return { value: r.diversity, rule: 'typed', allBoards };
  const rule = r.diversityRule ?? (allBoards ? 'forms' : 'iec');
  return { value: rule === 'forms' ? 1 : iecDiversity(tapOffs), rule, allBoards };
}

/** The voltage of a riser, V: its source board's, else the project's. */
export const riserVoltageV = (project: Project, r: BusRiser): number => (r.sourceBoardId ? boardVoltageV(project, r.sourceBoardId) : project.voltageV);

/** Device of a busbar riser's feeding breaker: the feeding feeder's typed device (ACB or MCCB) when one exists, else 'ACB'
 * (as on the busbar riser form). The breaker type is the trip curve, not the device, so it is not used here. */
export function riserIncomerBreakerType(project: Project, r: BusRiser): 'ACB' | 'MCCB' {
  const f = r.sourceBoardId
    ? project.feeders.find((x) => x.boardId === r.sourceBoardId && (x.id === r.id || x.feedsBoardId === r.id) && (x.device === 'ACB' || x.device === 'MCCB'))
    : undefined;
  return f?.device === 'MCCB' ? 'MCCB' : 'ACB';
}

/** Whether the busway runs both up and down from its feed: it then takes a tee unit and an end cap at each end. */
export const runsBothWays = (s: Pick<RiserResult, 'sections'>): boolean =>
  s.sections.some((x) => x.down) && s.sections.slice(1).some((x) => !x.down);

export function sizeRiser(project: Project, r: BusRiser, data: BusbarData = project.busbarData ?? TYPICAL_BUSBAR_DATA): RiserResult {
  const running = cableView(project); // the busway carries the fire-only loads too
  const ambientC = r.ambientC ?? project.ambientC;
  // Each floor's load: the board's maximum demand on its MD form (TCL × DF), or the kW entered.
  const demandNotes: string[] = [];
  const seen = new Set<string>(), noPhase: string[] = [];
  const floors = r.floors.map((f) => {
    const count = Math.max(1, Math.round(f.count ?? 1));
    let kw = f.kw ?? 0, kvar = kw * Math.tan(Math.acos(pfOf(f.pf)));
    let phases: PhasePQ | undefined, single = false, counts = true;
    if (f.boardId && !project.boards.some((b) => b.id === f.boardId)) {
      demandNotes.push(`${f.name}: board ${f.boardId} is not in this project — ${kw ? `the ${fig.power(kw)} kW entered is used` : 'no load is counted'}`);
      counts = kw !== 0;
    } else if (f.boardId && seen.has(f.boardId)) {
      demandNotes.push(`${f.name}: ${f.boardId} is already on another floor — its load is counted once`);
      kw = 0; kvar = 0; counts = false;
    } else if (f.boardId) {
      seen.add(f.boardId);
      const board = project.boards.find((b) => b.id === f.boardId)!;
      const t = boardTotals(running, f.boardId);
      kw = panelSummary(running, board).mdlKw;
      // the board's own demand power factor, signed: a leading board keeps its negative kvar
      kvar = t.demandKw > 1e-9 ? kw * (t.demandKvar / t.demandKw) : kw * Math.tan(Math.acos(0.9));
      // A D.F on the MD form below what the circuits draw would size the busway short: say so.
      if (t.demandKw > kw * 1.02 + 0.1) demandNotes.push(`${board.id}: its circuits' demand ${fig.power(t.demandKw)} kW is above its MD-form maximum demand ${fig.power(kw)} kW — check the D.F on its MD form`);
      // Its phases in the shares of its circuits; a single-phase cable from the tap-off puts all of it on one.
      const pq = boardPhasePQ(running, f.boardId), k = t.demandKw > 1e-9 ? kw / t.demandKw : 0;
      const incomer = project.feeders.find((x) => x.feedsBoardId === f.boardId && x.boardId === board.upstreamId);
      if (k) phases = sumPhases([incomer ? onIncomer(project, incomer, pq) : pq], k);
      single = incomer?.cores === 2;
      if (single && kw && !supplyPhaseOf(project, incomer!)) noPhase.push(board.id);
    }
    return { f, count, kw, kvar, phases: phases ?? evenly(kw, kvar), single, counts };
  });
  if (noPhase.length) demandNotes.push(`${noPhase.join(', ')}: single-phase with no phase set — taken as spread evenly over the three phases; set the phases to size the busway on its most loaded one`);
  const tapOffs = floors.reduce((s, x) => s + x.count, 0);
  const loaded = floors.reduce((s, x) => s + (x.counts ? x.count : 0), 0);
  const { value: typedDiversity, rule: diversityRule, allBoards } = riserDiversityOf(project, r, loaded);
  const P = floors.reduce((s, x) => s + x.kw * x.count, 0);
  const Q = floors.reduce((s, x) => s + x.kvar * x.count, 0);
  // Input that can't be calculated with: nothing is then shown as fine.
  const heightOff = (r.floorHeights === 'one' || !levelHeights(project, r)) && !(r.floorHeightM >= 0 && r.offsetFloors >= 0);
  const invalid: string[] = [];
  const need = (ok: boolean, what: string) => { if (!ok) invalid.push(what); return ok; };
  const feedM = need(r.feedM >= 0 && Number.isFinite(r.feedM), 'feed length') ? r.feedM : NaN;
  const floorHeightM = need(!heightOff, 'floor height or floors before the first tap-off') ? r.floorHeightM : NaN;
  const diversity = need(typedDiversity > 0 && Number.isFinite(typedDiversity), 'diversity') ? typedDiversity : NaN;
  const loadsOk = need(r.floors.every((f) => !(f.kw !== undefined && !f.boardId && !(f.kw >= 0)) && !(f.count !== undefined && !Number.isFinite(f.count)) && !(f.pf !== undefined && Number.isNaN(f.pf))), "a floor's load, power factor or number");
  need(Number.isFinite(ambientC), 'ambient temperature');
  const elementM = need(r.elementM > 0 && Number.isFinite(r.elementM), 'straight length') ? r.elementM : NaN;
  const connectedKva = loadsOk ? Math.hypot(P, Q) : NaN;
  const pf = connectedKva > 0 ? P / connectedKva : 1;
  const demandKw = P * diversity;
  const demandKva = connectedKva * diversity;
  const volts = riserVoltageV(project, r);
  const vRiser = need(volts > 0 && Number.isFinite(volts), 'voltage') ? volts : NaN;
  /** Current of the most loaded phase. */
  const phaseA = (x: PhasePQ) => Math.max(...PHASES.map((ph) => (Math.hypot(x[ph].p, x[ph].q) * 1000) / (vRiser / SQRT3)));
  const total = sumPhases(floors.flatMap((x) => Array<PhasePQ>(x.count || 0).fill(x.phases)), diversity);
  const designA = loadsOk ? phaseA(total) : NaN;
  const derate = ambientFactor(ambientC);
  // Ib ≤ In ≤ busway rating × derating (IEC 60364-4-43): size for the feeding breaker.
  const inA = nextStd(STANDARD_BREAKER_A, designA) ?? designA;
  const requiredA = inA / derate;
  const pick = (m: BusMaterial) => data[m].reduce<BusbarType | undefined>((best, t) => (t.ratingA >= requiredA - 1e-9 && !(best && best.ratingA <= t.ratingA) ? t : best), undefined); // the smallest, in any order
  const type = pick(r.material);
  const other: BusMaterial = r.material === 'cu' ? 'al' : 'cu';
  const faultKa = r.sourceBoardId && project.boards.some((b) => b.id === r.sourceBoardId)
    ? faultWithUnits(project, r.sourceBoardId, impedanceToBoard(project, r.sourceBoardId), vRiser).ikKa
    : undefined;
  const fault = faultKa !== undefined && Number.isFinite(faultKa) ? faultKa : undefined;
  const icwAssumed = fault !== undefined && !!type && sourceAssumed(project, r.sourceBoardId!);

  // Voltage drop, section by section (balanced, first order): each section carries the diversified
  // P and signed Q of the tap-offs beyond it — summed before the apparent power, so floors with
  // different PFs are combined correctly. ΔV% = 100 × 1000 × L × (R·P + X·Q) ÷ U² (R, X in Ω/m).
  const R = type ? (type.rMohmPerM * BUSWAY_R_OPERATING_FACTOR) / 1000 : 0, X = type ? type.xMohmPerM / 1000 : 0;
  // Unbalanced: the phase with the largest drop, as for a cable to a board (each phase against U0; the neutral is not included).
  const drop = (m: number, x: PhasePQ) => Math.max(...PHASES.map((ph) => (300 * 1000 * m * (R * x[ph].p + X * x[ph].q)) / (vRiser * vRiser)));
  let levels: { x: typeof floors[number]; level: number; name: string; h: number }[] = [];
  let level = r.offsetFloors;
  for (const x of floors) for (let k = 0; k < x.count; k++) levels.push({ x, level, name: x.count > 1 ? `${x.f.name} (${k + 1})` : x.f.name, h: level++ * floorHeightM });
  // Each floor's own height from Building information (A3); one height for all when chosen or when a floor has no level.
  const fromLevels = r.floorHeights === 'one' ? undefined : levelHeights(project, r);
  if (fromLevels) levels = levels.map((l, i) => ({ ...l, h: fromLevels[i] })).sort((a, b) => a.h - b.h);
  // Two runs from the riser foot, each outwards, nearest first: up, and down to the floors below it. A tap-off at the foot
  // itself is on the run going up, or on the one going down when nothing is above.
  const footIsUp = levels.some((l) => l.h > 1e-9) || !levels.some((l) => l.h < -1e-9);
  const isDown = (l: { h: number }) => l.h < -1e-9 || (!footIsUp && l.h <= 1e-9);
  const runs = [levels.filter((l) => !isDown(l)), levels.filter(isDown).reverse()];
  levels = runs.flat();
  const heightsFrom: 'levels' | 'one' = fromLevels ? 'levels' : 'one';
  const sections: RiserSection[] = [];
  const section = (label: string, kind: RiserSection['kind'], lengthM: number, carried: typeof levels, end?: typeof levels[number]) => {
    const pp = carried.reduce((a, y) => a + y.x.kw, 0) * diversity;
    const qq = carried.reduce((a, y) => a + y.x.kvar, 0) * diversity;
    const carriedPq = sumPhases(carried.map((y) => y.x.phases), diversity);
    sections.push({ label, kind, lengthM, p: pp, q: qq, currentA: phaseA(carriedPq), vdPct: drop(lengthM, carriedPq), floor: end?.name, ...(end?.x.f.boardId ? { boardId: end.x.f.boardId } : {}), ...(end && isDown(end) ? { down: true as const } : {}) });
  };
  section(`Feed: ${r.sourceBoardId ?? 'board'} → riser foot`, 'concentrated', feedM, levels);
  for (const run of runs) {
    let prevH = 0, prevName = 'riser foot';
    run.forEach((l, i) => {
      section(`${prevName} → ${l.name}`, i === 0 ? 'concentrated' : 'distributed', Math.abs(l.h - prevH), run.slice(i), l);
      prevH = l.h; prevName = l.name;
    });
  }
  const vdAt = sectionEndPct(sections).slice(1); // at each tap-off (riser only: feed + vertical)
  const tapOffNotes: string[] = [];
  const floorResults: RiserFloorResult[] = floors.map((x) => {
    let lastIdx = -1; // the farthest of a repeated floor
    levels.forEach((l, i) => { if (l.x === x && (lastIdx < 0 || Math.abs(l.h) >= Math.abs(levels[lastIdx].h))) lastIdx = i; });
    const kva = Math.hypot(x.kw, x.kvar);
    const a = x.single ? (kva * 1000) / (vRiser / SQRT3) : phaseA(x.phases);
    // The tap-off unit carries the breaker in it: never smaller than that MCCB.
    const mccbA = x.f.boardId ? project.feeders.find((fd) => fd.feedsBoardId === x.f.boardId)?.breakerRatingA : undefined;
    const tapOffA = nextStd(TAPOFF_A, Math.max(a / 0.85, mccbA ?? 0));
    if (tapOffA === undefined && Number.isFinite(a)) {
      tapOffNotes.push(`${x.f.name}: no tap-off unit in the list carries ${mccbA !== undefined && mccbA >= a / 0.85 ? mccbA : Math.round(a)} A (largest ${TAPOFF_A[TAPOFF_A.length - 1]} A) — feed it by cable or split it`);
    }
    return {
      floor: x.f, kw: x.kw, kvar: x.kvar, kva, currentA: a, tapOffA, mccbA,
      heightM: levels[lastIdx]?.h ?? 0, vdPct: vdAt[lastIdx] ?? 0
    };
  });
  const vertical = runs.reduce((m, run) => m + (run.length ? Math.abs(run[run.length - 1].h) + 1 : 0), 0); // + 1 m past the last tap-off of each run
  const ends = runs.flatMap((run, i) => (run.length ? [{ name: run[run.length - 1].name, vdPct: vdAt[i === 0 ? run.length - 1 : levels.length - 1] }] : []));
  const farthest = ends.reduce<typeof ends[number] | undefined>((w, e) => (!w || e.vdPct > w.vdPct ? e : w), undefined);
  const lengthM = feedM + vertical;
  const notes: string[] = [];
  if (invalid.length) notes.push(`Not calculated: ${invalid.join(', ')} missing or not valid`);
  else if (!type) notes.push(`Above the largest ${MATERIAL_LABEL[r.material].toLowerCase()} rating in the data — two risers, or split the floors`);
  const balancedA = (demandKva * 1000) / (SQRT3 * vRiser);
  if (designA > balancedA * 1.02 + 0.1) notes.push(`Sized on the most loaded phase: ${fig.current(designA)} A (${fig.current(balancedA)} A if the phases were balanced)`);
  if (icwAssumed) notes.push(`Icw ${type!.icwKa} kA not verified: source fault level assumed at ${r.sourceBoardId}`);
  else if (fault !== undefined && type && type.icwKa < fault) notes.push(`Fault at ${r.sourceBoardId} is ${fig.fault(fault)} kA — above the busway's Icw ${type.icwKa} kA; take the next rating or a current-limiting breaker`);
  if (r.floorHeights === 'levels' && !fromLevels) notes.push('Floor heights: a floor has no level in Building information, so one height for all is used');
  if (runs[1].length) notes.push(`The busway runs ${runs[0].length ? 'both up and down' : 'down'} from ${r.sourceBoardId ?? 'the riser foot'}: the voltage drop shown for the riser is at ${farthest!.name}`);
  else if (!fromLevels && tapHeights(project, r).some((hs) => hs?.some((h) => h < -1e-9))) notes.push(`A floor is below ${r.sourceBoardId ?? 'the riser foot'}, but one height for all takes every floor as above it: use the heights from the levels, or the lengths and voltage drop are wrong`);
  notes.push(...demandNotes, ...tapOffNotes);
  if (diversityRule === 'typed') notes.push(`Diversity ${typedDiversity} (typed)${project.panelDiversityInIb && allBoards ? " on top of the boards' own calculated demand" : ''}`);
  else if (diversityRule === 'forms') notes.push('Diversity 1.0: each tap-off at its maximum demand on its MD form (TCL × DF)');
  else if (allBoards) notes.push(`Riser diversity ${diversity} (IEC 61439, ${loaded} tap-offs) on top of the boards' maximum demand on their MD forms`);
  else notes.push(`Diversity ${diversity} for ${loaded} tap-offs (IEC 61439-6)`);
  if (derate < 1) notes.push(`Ambient ${ambientC} °C: rating × ${derate.toFixed(2)}`);
  return {
    riser: r, tapOffs, connectedKw: P, diversity, diversityRule, allBoards, demandKw, demandKva, pf, designA, ambientC, derate, requiredA,
    type, alternative: { material: other, type: pick(other) },
    currentDensity: type ? designA / type.csaMm2 : undefined,
    feederBreakerA: inA,
    faultKa: fault, icwOk: fault !== undefined && type && !icwAssumed && !invalid.length ? type.icwKa >= fault : undefined, ...(icwAssumed && { icwAssumed: true as const }),
    floors: floorResults, heightsFrom, sections, vdTopPct: farthest?.vdPct ?? 0, vdEndFloor: farthest?.name,
    ...(invalid.length && { invalid: true as const }),
    lengthM, elements: Math.ceil(lengthM / Math.max(0.5, elementM)), weightKg: type ? type.kgPerM * lengthM : undefined,
    notes
  };
}

/** Drop from the source board to the end of each section, % (riser only). The run going down starts again from the feed. */
export function sectionEndPct(sections: Pick<RiserSection, 'vdPct' | 'down'>[]): number[] {
  const feed = sections[0]?.vdPct ?? 0;
  let up = feed, down = feed;
  return sections.map((x, i) => (i === 0 ? feed : x.down ? (down += x.vdPct) : (up += x.vdPct)));
}

/** Each tap-off's height above the riser foot from Building information (negative below it): its level's elevation less the
 * source board's (0 when the source has no level), one entry per tap-off in the floors' order (repeated floors expanded). A
 * board floor takes its board's level; a typed floor whose id is a level (Take floors from <building>) takes that level's
 * floors. Undefined when a floor has no level: the riser then takes one height for all. */
export function levelHeights(project: Project, r: BusRiser): number[] | undefined {
  const all = tapHeights(project, r);
  return all.length && all.every((h) => h) ? (all as number[][]).flat() : undefined;
}

/** Floors the riser is fixed at: every level it passes between its foot and its last tap-off, with or without a tap-off (the
 * foot's own level only when it has one). With one height for all: the tap-offs and the floors before the first one. */
export function riserFixingLevels(project: Project, r: BusRiser): number {
  const hs = r.floorHeights === 'one' ? undefined : levelHeights(project, r);
  if (!hs) return r.floors.reduce((n, f) => n + Math.max(1, Math.round(f.count ?? 1)), 0) + r.offsetFloors;
  const info = project.building!, all = floorList(info);
  const levelOf = (id?: string) => { const b = id ? project.boards.find((x) => x.id === id) : undefined; return b?.level; };
  const base = findFloor(info, levelOf(r.sourceBoardId))?.elevationM ?? 0;
  const served = new Set(r.floors.map((f) => levelOf(f.boardId)?.building ?? all.find((x) => x.ref.level === f.id)?.buildingId));
  const cm = (h: number) => Math.round(h * 100);
  const lo = Math.min(0, ...hs.map(cm)), hi = Math.max(0, ...hs.map(cm));
  const between = all.filter((x) => served.has(x.buildingId)).map((x) => cm(x.elevationM - base)).filter((h) => h >= lo && h <= hi && h !== 0);
  return new Set([...between, ...hs.map(cm)]).size;
}

/** levelHeights floor by floor: undefined for a floor with no level. */
function tapHeights(project: Project, r: BusRiser): (number[] | undefined)[] {
  const info = project.building;
  if (!info) return [];
  const source = r.sourceBoardId ? project.boards.find((b) => b.id === r.sourceBoardId) : undefined;
  const base = findFloor(info, source?.level)?.elevationM ?? 0;
  const all = floorList(info);
  return r.floors.map((f) => {
    const count = Math.max(1, Math.round(f.count ?? 1));
    const board = f.boardId ? project.boards.find((b) => b.id === f.boardId) : undefined;
    let elev: number[];
    if (board) {
      const at = board.level ? levelKey(board.level) : undefined, i = all.findIndex((x) => x.key === at);
      if (i < 0) return undefined;
      elev = all.slice(i, i + count).filter((x) => x.buildingId === all[i].buildingId).map((x) => x.elevationM);
    } else {
      elev = all.filter((x) => x.ref.level === f.id).slice(0, count).map((x) => x.elevationM);
    }
    if (elev.length < count) return undefined;
    return elev.map((e) => e - base);
  });
}

/** The number a cell starts with: 1000, "1,000 A", "670 mm2", "0,085"; NaN when it starts with none. */
function numberIn(v: string | number): number {
  if (typeof v === 'number') return v;
  const m = v.replace(/\s+/g, '').match(/^([-−]?)(\d[\d,]*(?:\.\d+)?|\.\d+)(?![\d.])/);
  if (!m) return NaN;
  const grouped = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(m[2]);
  return (m[1] ? -1 : 1) * Number(grouped ? m[2].replace(/,/g, '') : m[2].replace(',', '.'));
}

/** Parses the busbar data table pasted or typed on the page (one row per rating). */
export function busbarTypeFrom(row: (string | number)[]): BusbarType | null {
  const n = row.map(numberIn);
  const [ratingA, csaMm2, rMohmPerM, xMohmPerM, icwKa, widthMm, heightMm, kgPerM] = n;
  if (!(ratingA > 0) || !(csaMm2 > 0) || !(rMohmPerM > 0) || n.some((v) => v < 0)) return null;
  return { ratingA, csaMm2, rMohmPerM, xMohmPerM: xMohmPerM || 0, icwKa: icwKa || 0, widthMm: widthMm || 0, heightMm: heightMm || 0, kgPerM: kgPerM || 0 };
}

/** A riser's floors from a building's levels: each level with rooms is a
 * tap-off (its demand per floor, typical floors repeated), the typical
 * floor height, and the levels below the first one skipped. */
export function riserFromBuilding(project: Project, buildingId: string): Pick<BusRiser, 'floors' | 'floorHeightM' | 'offsetFloors'> | null {
  const info = project.building;
  const b = info?.buildings.find((x) => x.id === buildingId);
  if (!info || !b) return null;
  const s = summarizeBuilding(info, b);
  const byHeight = [...s.levels].sort((x, y) => x.elevationM - y.elevationM);
  const served = byHeight.filter((l) => l.demandKw > 0);
  if (!served.length) return null;
  const typical = s.levels.find((l) => l.level.kind === 'typical') ?? served[0];
  const firstIdx = byHeight.indexOf(served[0]);
  return {
    floors: served.map((l) => ({ id: l.level.id, name: l.level.name, kw: Math.round(l.perFloorDemandKw * 10) / 10, pf: 0.9, count: l.count > 1 ? l.count : undefined })),
    floorHeightM: typical.level.heightM,
    offsetFloors: byHeight.slice(0, firstIdx).reduce((n, l) => n + l.count, 0)
  };
}

/** One section of a riser in the voltage drop breakdown. */
export interface RiserVdSegment {
  label: string; // "Feed (board → riser foot)", "Riser foot → L1", "L1 → L2"…
  kind: 'concentrated' | 'distributed';
  lengthM: number;
  currentA: number; // current in this section
  vdPct: number;
  cumPct: number; // source to the end of this section (incl. upstream)
  floor?: string; // tap-off at the end of the section
  p?: number; // kW and signed kvar carried (diversified)
  q?: number;
}
export interface RiserVd {
  riser: BusRiser;
  upstreamPct: number; // source to the feeding board
  designA: number;
  zOhmPerM: number;
  concentratedM: number; // full current: feed + riser up to the first tap-off
  distributedM: number; // first to last tap-off
  segments: RiserVdSegment[];
  exactTopPct: number; // floor by floor, source to the last tap-off (the higher of the two ends when it runs both ways)
  vdEndFloor?: string; // the floor of that tap-off
  uniformTopPct: number; // uniformly distributed load: full current over L/2
  limitPct: number;
  status: 'ok' | 'warn' | 'bad';
  /** No busbar size carries the load: the drop can't be calculated (shown as failing, never 0 %). */
  noType?: boolean;
}

/** Riser voltage drop split into its concentrated length (the feed and the
 * riser up to the first tap-off carry the full current) and distributed
 * length (the current falls at each tap-off). Exact: section by section;
 * quick check: ΔV = √3 · I · z · (Lc + Ld/2) for a uniformly distributed load. */
export function riserVd(project: Project, r: BusRiser): RiserVd {
  const s = sizeRiser(project, r);
  const upstreamPct = r.sourceBoardId ? upstreamVoltageDropPct(project, r.sourceBoardId) : 0;
  const sinφ = Math.sin(Math.acos(s.pf));
  const z = s.type ? (s.type.rMohmPerM * BUSWAY_R_OPERATING_FACTOR * s.pf + s.type.xMohmPerM * sinφ) / 1000 : 0;
  const vd = (a: number, m: number) => (SQRT3 * a * z * m / riserVoltageV(project, r)) * 100;
  // The sections and their drops come from sizeRiser (each section's own P and Q); here they are
  // added to the drop upstream of the feeding board.
  const ends = sectionEndPct(s.sections);
  const segments = s.sections.map((x, i): RiserVdSegment => ({
    label: x.label, kind: x.kind, lengthM: x.lengthM, currentA: x.currentA, vdPct: x.vdPct, cumPct: upstreamPct + ends[i], floor: x.floor, p: x.p, q: x.q
  }));
  // The lengths and the quick check are those of the run with the higher drop; its own current flows past the feed.
  const cum = upstreamPct + s.vdTopPct;
  const up = s.sections.slice(1).filter((x) => !x.down), down = s.sections.slice(1).filter((x) => x.down);
  const endOf = (run: RiserSection[]) => (run.length ? ends[s.sections.indexOf(run[run.length - 1])] : -Infinity);
  const run = endOf(down) > endOf(up) ? down : up;
  const concentratedM = r.feedM + (run[0]?.lengthM ?? 0), distributedM = run.slice(1).reduce((a, x) => a + x.lengthM, 0);
  const runA = run[0]?.currentA ?? 0;
  const uniformTopPct = upstreamPct + vd(s.designA, r.feedM) + vd(runA, (run[0]?.lengthM ?? 0) + distributedM / 2);
  const limitPct = project.vdLimitPct;
  return {
    riser: r, upstreamPct, designA: s.designA, zOhmPerM: z, concentratedM, distributedM, segments,
    exactTopPct: cum, vdEndFloor: s.vdEndFloor, uniformTopPct, limitPct,
    status: !s.type || s.invalid || !(cum <= limitPct) ? 'bad' : cum > limitPct * 0.85 ? 'warn' : 'ok',
    noType: !s.type || undefined
  };
}
