import { boardVoltageV, breakerSideRatio, feederVoltageV } from './boardVoltage';
import { meshCutsAll, meshGridOf, meshGroupMinZ, meshIntakeOf } from './mvMeshLevels';
import { boardDiversity, boardOf, feedersOn, memoized, networkOf, withNetwork } from './network';
import { riserShare } from './riserShare';
import { recordedPQ } from '../model/existing';
import { ambientCorrectionFactor, cables, getCable, methodOf, resolveCable } from './cableTable';
import { busductPerKm, busductZ } from './busduct';
import { alphaOf, COPPER_ALPHA, feederFamily, isDefaultFamily, type CableFamily } from './cableFamily';
import { isMotor, runningKva, starterOf } from './motor';
import { motorTripCheck, type MotorTripCheck } from './motorTrip';
import { trayGrouping } from './cableTray';
import { cableView, dutyOf, fireLoad, normalKw } from './circuitDuty';
import { feederRatingBasis, type RatingBasis } from './installation';
import { SOURCE_KINDS, lvSupplied, supplyFaultKa, supplyIncomerFeeder, supplyXr, type Board, type Feeder, type GridSource, type MvSource, type Project } from '../types';
import { changeoverSources } from './mvAlternate';
import { mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourceIsMachine, mvSourcesOf, stepUpOf } from './mvSources';
import { boardPhasePQ, type PhasePQ } from './loadSchedule';
import { supplyPhaseOf } from './boardPhases';
import { tapBoostPct } from './transformerVoltage';
import { fmtFixed } from '../util/format';
import { checkLimits, type LimitCheck } from './authorityLimits';
import { buswayTapOf } from './busway';
import { K_THETA_MIN } from './scSketch';
import { txTag } from '../model/transformers';

const SQRT3 = Math.sqrt(3);

/** Transformer X/R ratio used when the board doesn't specify one. Typical
 * for 500–2000 kVA distribution transformers; it only affects how the
 * transformer's %Z is split between R and X, not its magnitude. */
export const DEFAULT_TRANSFORMER_XR = 5;
/** Generator subtransient reactance X″d (%), for fault levels on generator supply; typical for LV diesel sets. */
export const GENERATOR_XD_SUBTRANSIENT_PCT = 15;
/** X″d (%) of a board's standby set: the typed value, else the default 15 %. */
export const standbyXdPct = (b: Pick<Board, 'standby'>): number => (positiveNum(b.standby?.xdPct) ? b.standby!.xdPct! : GENERATOR_XD_SUBTRANSIENT_PCT);
/** X/R of a generator set's fault impedance when none is given. */
export const GENERATOR_XR = 10;
/** Fault current of an inverter source as a multiple of its rated current, when none is given (inverters limit it to about 1.1 to 1.5 × In). */
export const INVERTER_FAULT_MULTIPLE = 1.2;
/** Fault current multiple (× In) per MV inverter kind (IEC 60909-0 converter unit), used only for MvSource. */
export const MV_INVERTER_FAULT_MULTIPLE: Record<'pv' | 'wind' | 'battery', number> = { pv: 1.1, wind: 1.2, battery: 1.5 };

/** Complex impedance in ohms. Series impedances are added as R+jX phasors
 * (not as scalar magnitudes), which matters once cable R dominates. */
export interface Impedance {
  r: number;
  x: number;
}

export const addZ = (a: Impedance, b: Impedance): Impedance => ({ r: a.r + b.r, x: a.x + b.x });
export const zMagnitude = (z: Impedance): number => Math.hypot(z.r, z.x);

/** AC resistance at operating temperature, approximated with a flat 1.2x
 * factor over the 20°C IEC 60228 value to account for the rise to ~90°C
 * conductor temperature. Skin/proximity effect is ignored (negligible below
 * ~120 mm² and a reasonable simplification above it for this tool). */
export function rOperatingOhmPerKm(csaMm2: number, tempC?: number, family?: CableFamily): number {
  return getCable(csaMm2, family).rOhmPerKm20C * resistanceFactor(tempC, alphaOf(family));
}

/** R(θ) ÷ R(20 °C), for copper (α = 0.00393 /K) unless the conductor's α is given. No temperature set: the
 * flat 1.2 used everywhere so far (≈ 70 °C). */
export { COPPER_ALPHA };
export const resistanceFactor = (tempC?: number, alpha = COPPER_ALPHA) => (tempC === undefined ? 1.2 : 1 + alpha * (tempC - 20));

/** A cable length usable in a calculation (m): a negative, blank or infinite length is NaN (length required),
 * so every result that depends on it is NaN instead of a wrong figure. */
export const cableLengthM = (lengthM: number): number => (Number.isFinite(lengthM) && lengthM >= 0 ? lengthM : NaN);
/** The cable length is missing or invalid (negative, blank or infinite). */
export const lengthMissing = (f: Pick<Feeder, 'lengthM'>): boolean => Number.isNaN(cableLengthM(f.lengthM));
/** Finite negative load / demand factor / kvar counts as 0; non-finite stays NaN (bad input). */
export const validLoadKw = (kw: number): number => (Number.isFinite(kw) ? Math.max(0, kw) : NaN);
/** Power factor usable in a calculation: (0, 1], else NaN (bad input). */
export const validPowerFactor = (pf: number): number => (Number.isFinite(pf) && pf > 0 && pf <= 1 ? pf : NaN);
/** System / board voltage usable in a calculation (V): finite > 0, else NaN (bad input). */
export const validVoltageV = (v: number): number => (Number.isFinite(v) && v > 0 ? v : NaN);

/** Number of cable runs in parallel (at least 1). */
export const runsOf = (f: Pick<Feeder, 'parallel'>) => Math.max(1, Math.round(f.parallel ?? 1));

/** Cable as written on drawings and schedules, e.g. "2 × 4C × 240 mm²". */
export const cableSizeText = (f: Pick<Feeder, 'parallel' | 'cores' | 'cableCsaMm2'>) =>
  `${runsOf(f) > 1 ? `${runsOf(f)} × ` : ''}${f.cores}C × ${f.cableCsaMm2} mm²`;

/** What a voltage drop row runs through: the cable, a busduct, or an in-line transformer (plus its cable). */
export const conductorText = (
  f: Pick<Feeder, 'parallel' | 'cores' | 'cableCsaMm2' | 'busduct' | 'inlineTx'> & { lengthM?: number }
) => {
  if (f.busduct) return f.busduct.ratingA ? `Busduct ${f.busduct.ratingA} A` : 'Busduct';
  const cable = `${runsOf(f) > 1 ? `${runsOf(f)} × ` : ''}${f.cores}C × ${f.cableCsaMm2} mm²`;
  if (f.inlineTx) {
    const t = f.inlineTx;
    const tx = `Tx ${t.sourceKva} kVA${t.sourceImpedancePct ? `, ${t.sourceImpedancePct}% Z` : ''}`;
    return (f.lengthM ?? 0) > 0 ? `${tx} + ${cable}` : tx;
  }
  return cable;
};

/** Grouping factor for n multicore cables in parallel, touching, in one
 * layer on a tray (IEC 60364-5-52 Table B.52.17, method E). */
export const PARALLEL_GROUP_FACTOR = [1, 1, 0.88, 0.82, 0.77, 0.75, 0.73, 0.73, 0.72];
export const groupFactor = (runs: number) => PARALLEL_GROUP_FACTOR[Math.min(runs, PARALLEL_GROUP_FACTOR.length - 1)];

/** Total demand (kW) flowing through a board: the sum of its own end-load
 * feeders' demand, plus (recursively) the demand of every downstream board
 * fed through an incomer feeder on this board. Generation circuits (PV,
 * battery, wind) are not load and are left out, as in boardTotals, and so are standby
 * and fire-only units (circuitDuty). A board already on the path
 * (a supply loop, or a board feeding itself) is not counted again — the loop
 * is invalid data, reported by checkReferences ("is fed in a loop"). */
export function boardDemandKw(project: Project, boardId: string): number {
  return normalDemandKw(project, boardId) + (project.fireMode ? fireLoad(project, boardId).p : 0);
}
function normalDemandKw(project: Project, boardId: string, path = new Set<string>(), covered = false): number {
  if (path.has(boardId)) return 0;
  path.add(boardId);
  // A recorded maximum demand (existing installation) covers the existing load at and below its board.
  const board = boardOf(project, boardId);
  const rec = !covered && board ? recordedPQ(project, board) : undefined;
  const cov = covered || !!rec?.covers;
  const kw = feedersOn(project, boardId)
    .reduce((sum, f) => sum + (f.feedsBoardId ? normalDemandKw(project, f.feedsBoardId, path, cov) * riserShare(project, f) : (cov && f.existing) || f.generation ? 0 : normalKw(f)), rec?.p ?? 0);
  path.delete(boardId);
  return kw * boardDiversity(project, board);
}

/** Design current (A) for a feeder: balanced 3-phase for 3/4-core
 * circuits, phase-to-neutral for 2-core (single-phase) circuits. An incomer
 * feeder (feedsBoardId set) carries the downstream board's most loaded
 * phase: I = max(P_phase) ÷ (U0 · cos φ), which equals the balanced 3-phase
 * formula when the board's phases are balanced. A standby or fire-only unit is taken at
 * its full load, and an incomer with the fire-only loads below it running (cableView). */
export function designCurrentA(feeder: Feeder, project: Project): number {
  if (feeder.feedsBoardId) return incomerBasis(feeder, project).current.a;
  const v = validVoltageV(boardVoltageV(project, feeder.boardId)), u0 = v / SQRT3;
  // Capacitor bank: I = Q ÷ (√3 · U), from its kvar rating.
  if (feeder.kvar) return (validLoadKw(feeder.kvar) * 1000) / (SQRT3 * v);
  const demandKw = dutyOf(feeder) === 'always' ? validLoadKw(feeder.loadKw) * validLoadKw(feeder.demandFactor) : validLoadKw(feeder.loadKw);
  const pf = validPowerFactor(feeder.powerFactor);
  return feeder.cores >= 3
    ? (demandKw * 1000) / (SQRT3 * v * pf)
    : (demandKw * 1000) / (u0 * pf);
}

/** One phase's current and power factor (sin φ signed: negative when the phase is capacitive). */
export interface PhaseBasis { phase: 'R' | 'Y' | 'B'; a: number; pf: number; sin: number; p: number; q: number }

/** An incomer's electrical basis, from the downstream board's real and reactive power per phase
 * (ENG-005) — not from the incomer's stored PF. Current: the phase with the largest apparent
 * power, I = S_phase ÷ U0. Voltage drop: the phase with the largest first-order conductor drop
 * L × (R·P + X·Q) ÷ (U0 · runs), chosen on its own (it can differ from the current phase).
 * This is a phase-conductor approximation, not a neutral-displacement / unbalanced load flow. */
export function incomerBasis(feeder: Feeder, project: Project, csaMm2 = feeder.cableCsaMm2, runs = runsOf(feeder)): { phases: PhasePQ; current: PhaseBasis; vd: PhaseBasis & { pct: number }; totalP: number; totalQ: number } {
  const u0 = validVoltageV(feederVoltageV(project, feeder)) / SQRT3;
  const view = cableView(project);
  // A single-phase incomer carries everything below it on its one phase, whatever the circuits are labelled.
  const onOne = (pq: PhasePQ): PhasePQ => {
    if (feeder.cores !== 2) return pq;
    const none = { p: 0, q: 0 };
    return { R: none, Y: none, B: none, [supplyPhaseOf(project, feeder) ?? 'R']: { p: pq.R.p + pq.Y.p + pq.B.p, q: pq.R.q + pq.Y.q + pq.B.q } };
  };
  const phases = onOne(boardPhasePQ(view, feeder.feedsBoardId!));
  // The drop is worked at full load with generation off (PV at night, battery idle): a generation circuit is not a load, and its
  // export only lowers the drop. The current keeps generation counted, as cable sizing always has.
  const loads = onOne(boardPhasePQ(view, feeder.feedsBoardId!, new Set(), false, true));
  const basisOf = (pq: PhasePQ) => (ph: 'R' | 'Y' | 'B'): PhaseBasis => {
    const { p, q } = pq[ph];
    const s = Math.hypot(p, q);
    return { phase: ph, a: (s * 1000) / u0, pf: s > 0 ? p / s : 1, sin: s > 0 ? q / s : 0, p, q };
  };
  const all = (['R', 'Y', 'B'] as const).map(basisOf(phases));
  const current = all.reduce((m, x) => (x.a > m.a ? x : m), all[0]);
  const vdAll = (['R', 'Y', 'B'] as const).map(basisOf(loads));
  const vdCurrent = vdAll.reduce((m, x) => (x.a > m.a ? x : m), vdAll[0]);
  const family = feederFamily(project, feeder);
  const bd = busductPerKm(feeder, 'op'), runsU = bd ? 1 : runs; // a busduct has no parallel runs
  const r = bd?.r ?? rOperatingOhmPerKm(csaMm2, project.vdTempC, family), x = bd?.x ?? getCable(csaMm2, family).xOhmPerKm;
  const km = cableLengthM(feeder.lengthM) / 1000;
  let vd: PhaseBasis & { pct: number };
  if (feeder.cores >= 3) {
    // Each phase conductor: ΔV = L × (R·Ip + X·Iq) ÷ runs, against U0 (equals √3·I·Z ÷ U when balanced).
    const pct = (b: PhaseBasis) => (km * (r * (b.p * 1000) / u0 + x * (b.q * 1000) / u0) / runsU / u0) * 100;
    vd = vdAll.map((b) => ({ ...b, pct: pct(b) })).reduce((m, b) => (b.pct > m.pct ? b : m));
  } else {
    // Single-phase supply: the phase + neutral loop (2·I·Z) against U0, on the current phase.
    vd = { ...vdCurrent, pct: ((2 * vdCurrent.a * km * (r * vdCurrent.pf + x * vdCurrent.sin)) / runsU / u0) * 100 };
  }
  const totalP = all.reduce((a, b) => a + b.p, 0), totalQ = all.reduce((a, b) => a + b.q, 0);
  return { phases, current, vd, totalP, totalQ };
}

/** The voltage-drop evaluator for cable selection: an incomer's downstream P / Q basis, a non-default
 * cable family (e.g. aluminium, single-core, PVC) or a busduct; undefined for default copper non-incomer cables. */
export const vdEvaluator = (feeder: Feeder, project: Project): ((csaMm2: number, runs: number) => number) | undefined => {
  const family = feederFamily(project, feeder);
  if (!feeder.feedsBoardId && isDefaultFamily(family) && !feeder.busduct) return undefined;
  return (csa, runs) => (!feeder.busduct && !resolveCable(csa, family) ? NaN : feederVdPctAt(feeder, project, csa, runs));
};

/** Voltage drop (%) of a feeder at a given cable size and runs, on the same basis as voltageDropPct —
 * used for the actual cable and for every candidate size (Fix / Optimise, suggestions). */
export function feederVdPctAt(feeder: Feeder, project: Project, csaMm2: number, runs: number): number {
  if (feeder.feedsBoardId) return incomerBasis(feeder, project, csaMm2, runs).vd.pct;
  const bd = busductPerKm(feeder, 'op');
  return vdPctFor(designCurrentA(feeder, project), csaMm2, feeder.lengthM, feeder.cores, feeder.powerFactor, boardVoltageV(project, feeder.boardId), bd ? 1 : runs, project.vdTempC, feederFamily(project, feeder), bd);
}

/** Cable current rating after ambient temperature and grouping derating.
 * Grouping: the cable tray factor when the cable is on a tray route (its
 * parallel runs are counted among the cables there), otherwise the factor
 * for its own parallel runs. */
export function deratedAmpacityA(csaMm2: number, ambientC: number, runs = 1, trayFactor?: number): number {
  return getCable(csaMm2).ampacityA * ambientCorrectionFactor(ambientC) * runs * (trayFactor ?? groupFactor(runs));
}

/** A circuit's current rating for its installation method (IEC 60364-5-52), at its own or a candidate size and
 * number of runs: the method's tabulated rating × ambient / ground and grouping factors × runs. Iz is NaN when
 * there is no rating for the method (DATA REQUIRED). */
export function feederRating(project: Project, feeder: Feeder, csaMm2 = feeder.cableCsaMm2, runs = runsOf(feeder)): RatingBasis {
  if (feeder.busduct) return { method: methodOf(feeder), factors: [], runs: 1, iz: feeder.busduct.ratingA ?? NaN, ...(feeder.busduct.ratingA ? {} : { missing: 'no busduct rating' }) }; // the busduct's own rating, no cable derating
  return feederRatingBasis(project, feeder, csaMm2, runs, trayFactorOf(project, feeder)?.factor, groupFactor, feederFamily(project, feeder));
}

/** The Iz evaluator for cable selection: every candidate size and runs on the circuit's own installation method. */
export const izEvaluator = (feeder: Feeder, project: Project): ((csaMm2: number, runs: number) => number) => (csa, runs) => feederRating(project, feeder, csa, runs).iz;

/** Grouping factor of a feeder from the cable trays it runs on (the worst
 * route), if it is on any. */
export const trayFactorOf = (project: Project, feeder: Feeder) => trayGrouping(project).get(feeder.id);

/** Voltage drop as a percentage of nominal: 3-phase circuits use
 * √3·I·Z against the line-to-line voltage; single-phase circuits use the
 * phase + neutral loop (2·I·Z) against the phase-to-neutral voltage. */
function vdPctFor(ib: number, csaMm2: number, lengthM: number, cores: 2 | 3 | 4, cosPhi: number, voltageV: number, runs = 1, tempC?: number, family?: CableFamily, busduct?: { r: number; x: number }): number {
  const cur = Number.isFinite(ib) && ib >= 0 ? ib : NaN;
  const pf = validPowerFactor(cosPhi);
  const v = validVoltageV(voltageV);
  const rOhmPerKm = (busduct?.r ?? rOperatingOhmPerKm(csaMm2, tempC, family)) / runs;
  const xOhmPerKm = (busduct?.x ?? getCable(csaMm2, family).xOhmPerKm) / runs;
  const sinPhi = Math.sqrt(Math.max(0, 1 - pf * pf));
  const threePhase = cores >= 3;
  const multiplier = threePhase ? SQRT3 : 2;
  const baseV = threePhase ? v : v / SQRT3;
  const vdVolts = (multiplier * cur * cableLengthM(lengthM) * (rOhmPerKm * pf + xOhmPerKm * sinPhi)) / 1000;
  return (vdVolts / baseV) * 100;
}

/** Voltage drop in percent over this feeder's own cable run only. */
export function voltageDropPct(feeder: Feeder, project: Project): number {
  return feederVdPctAt(feeder, project, feeder.cableCsaMm2, runsOf(feeder));
}

function findIncomer(project: Project, board: Board): Feeder | undefined {
  const ix = networkOf(project);
  if (ix) return ix.incomerOf.get(board.id);
  return project.feeders.find((f) => f.boardId === board.upstreamId && f.feedsBoardId === board.id);
}

/** Voltage drop (%) from the source to a board's busbar: the sum of the
 * drops on every incomer feeder in the chain above it. Zero for the main
 * board. DEWA/IEC limits apply to the total source-to-load drop, so this
 * is added to each feeder's own drop before comparing with the limit. */
export function upstreamVoltageDropPct(project: Project, boardId: string, seen = new Set<string>()): number {
  const board = boardOf(project, boardId);
  if (!board || seen.has(boardId)) return 0;
  // A first board on an LV supply starts at the drop already used upstream plus its incoming cable.
  if (!board.upstreamId) return lvSupplied(board) ? memoized(project, `vdUp:${boardId}`, () => supplyVoltageDropPct(project, board)) : transformerTapDropPct(board);
  seen.add(boardId);
  return memoized(project, `vdUp:${boardId}`, () => upstreamVdOf(project, board, seen));
}

/** Start of the drop at a first board with a transformer: minus the secondary-voltage boost of its tap (a credit for a
 * minus tap, a debit for a plus tap). Zero without a tap, or without a transformer. */
const transformerTapDropPct = (board: Board): number => (board.sourceKva && board.sourceImpedancePct && tapBoostPct(board) ? -tapBoostPct(board) : 0);

/** The drop already used upstream of the supply point (%): the given value when it is a number above zero, else 0. */
export const supplyVdUsedPct = (board: Board): number => { const v = board.supply?.vdUsedPct; return v !== undefined && Number.isFinite(v) && v > 0 ? v : 0; };

/** Drop (%) at the busbar of an LV-supplied first board: the drop given from upstream (`supply.vdUsedPct`, at the
 * feeding board) plus the incoming cable's own drop, worked out as the drop of a sub-board's incomer. */
export function supplyVoltageDropPct(project: Project, board: Board): number {
  const cable = supplyIncomerFeeder(board);
  return supplyVdUsedPct(board) + (cable ? voltageDropPct(cable, project) : 0);
}

function upstreamVdOf(project: Project, board: Board, seen: Set<string>): number {
  const incomer = findIncomer(project, board);
  const own = incomer ? voltageDropPct(incomer, project) : 0;
  return own + upstreamVoltageDropPct(project, board.upstreamId!, seen) + buswayVdPct(project, board.id) + (incomer?.inlineTx ? inlineTxDropPct(project, incomer) : 0);
}

/** The busway's drop (%) from a board's supply board to its tap-off, when it is fed from a busbar riser; else 0. */
export const buswayVdPct = (project: Project, boardId: string): number => buswayTapOf(project, boardId)?.vdPct ?? 0;

/** The drop (%) at the start of a feeder's cable: at its board's busbar, plus the busway up to the tap-off for the
 * incoming feeder of a board on a busbar riser (the cable starts at the tap-off box). */
export const feederStartVdPct = (project: Project, f: Feeder): number =>
  upstreamVoltageDropPct(project, f.boardId) + (f.feedsBoardId ? buswayVdPct(project, f.feedsBoardId) : 0);

/** The phase impedance (maximum fault) at the start of a feeder's cable: its board's busbar, plus the busway up to the
 * tap-off for a board on a busbar riser. The tap-off MCCB is checked against the fault at its own tap-off. */
export const feederStartZ = (project: Project, f: Feeder): Impedance => {
  const z = impedanceToBoard(project, f.boardId), tap = f.feedsBoardId ? buswayTapOf(project, f.feedsBoardId) : undefined;
  return tap ? addZ(z, tap.zMax) : z;
};

/** An in-line transformer's own drop at the load below it (%): its regulation ε = (S ÷ Sn) · (uR cos φ + uX sin φ), uR and uX
 * from its Z % and X/R, S and cos φ from the downstream board's demand (0.85 when it has none), less the boost of its tap (as for
 * a main transformer). The drop upstream of it is counted to the primary side only; this restarts the drop at its secondary. */
export function inlineTxDropPct(project: Project, incomer: Feeder): number {
  const t = incomer.inlineTx;
  if (!t?.sourceKva || !t.sourceImpedancePct) return 0;
  const { totalP, totalQ } = incomerBasis(incomer, project), s = Math.hypot(totalP, totalQ);
  const cos = s > 0 ? totalP / s : 0.85, sin = s > 0 ? totalQ / s : Math.sqrt(1 - 0.85 * 0.85);
  const { uR, uX } = inlineTxUrUx(t);
  return (s / t.sourceKva) * (uR * cos + uX * sin) - tapBoostPct(t);
}

/** An in-line transformer's resistive and reactive impedance, % (uR, uX): from its Z % and X/R, or R from its load loss
 * (at 75 °C, the running temperature) and X from |Z| when the load loss is given. */
export function inlineTxUrUx(t: NonNullable<Feeder['inlineTx']>): { uR: number; uX: number } {
  const zPct = t.sourceImpedancePct ?? 0;
  if (t.sourcePkKw && t.sourceKva && zPct) {
    const z = transformerZ(t.sourceKva, zPct, 1000, t.sourceXr, t.sourcePkKw, 'min');
    return { uR: (z.r / Math.hypot(z.r, z.x)) * zPct, uX: (z.x / Math.hypot(z.r, z.x)) * zPct };
  }
  const uR = zPct / Math.sqrt(1 + (t.sourceXr ?? DEFAULT_TRANSFORMER_XR) ** 2);
  return { uR, uX: uR * (t.sourceXr ?? DEFAULT_TRANSFORMER_XR) };
}

/** Picks the smallest standard cable size whose derated ampacity covers both
 * the design current and the breaker rating (so the breaker protects the
 * cable), and whose voltage drop fits the budget left for this feeder.
 * Returns null if nothing in the table satisfies both. */
export function selectCable(
  ib: number,
  lengthM: number,
  systemVoltageV: number,
  cores: 2 | 3 | 4,
  cosPhi: number,
  ambientC: number,
  vdBudgetPct: number,
  breakerRatingA = 0,
  /** Conductor temperature for the voltage drop (the project's vdTempC); blank = R20 × 1.2. */
  tempC?: number,
  /** The feeder's own voltage-drop evaluator (an incomer's downstream P / Q basis). */
  vdAt?: (csaMm2: number, runs: number) => number,
  /** The feeder's own rating evaluator (its installation method); default: method E at ambientC. */
  izAt?: (csaMm2: number, runs: number) => number,
  /** Extra rule a size must also meet (an authority's cable / breaker limits). */
  allowAt?: (csaMm2: number, runs: number) => boolean
): number | null {
  return selectCableRuns(ib, lengthM, systemVoltageV, cores, cosPhi, ambientC, vdBudgetPct, breakerRatingA, 1, undefined, tempC, vdAt, izAt, allowAt)?.csaMm2 ?? null;
}

/** Like selectCable, but when no single cable fits, tries 2, 3… runs in
 * parallel (each run the same size), smallest size first for the fewest
 * runs. Sizes below 50 mm² are never paralleled. */
export function selectCableRuns(
  ib: number,
  lengthM: number,
  systemVoltageV: number,
  cores: 2 | 3 | 4,
  cosPhi: number,
  ambientC: number,
  vdBudgetPct: number,
  breakerRatingA = 0,
  maxRuns = 4,
  trayFactor?: number,
  /** Conductor temperature for the voltage drop (the project's vdTempC), as the displayed drop uses; blank = R20 × 1.2. */
  tempC?: number,
  /** The feeder's own voltage-drop evaluator (an incomer's downstream P / Q basis); default: Ib and cos φ at tempC. */
  vdAt?: (csaMm2: number, runs: number) => number,
  /** The feeder's own rating evaluator (its installation method); default: method E at ambientC. A size with no
   * rating (NaN) is never chosen. */
  izAt?: (csaMm2: number, runs: number) => number,
  /** Extra rule a size must also meet (an authority's cable / breaker limits, src/calc/authorityLimits.ts). */
  allowAt?: (csaMm2: number, runs: number) => boolean
): { csaMm2: number; runs: number } | null {
  // Bad input gives no size. cos φ and U only feed the default drop; an own evaluator (vdAt) brings its basis.
  if (!(Number.isFinite(ib) && ib >= 0)) return null;
  if (!vdAt && !(Number.isFinite(cosPhi) && cosPhi > 0 && cosPhi <= 1 && Number.isFinite(systemVoltageV) && systemVoltageV > 0)) return null;
  const requiredIz = Math.max(ib, breakerRatingA);
  for (let runs = 1; runs <= maxRuns; runs++) {
    for (const c of cables()) {
      if (runs > 1 && c.csaMm2 < 50) continue;
      const iz = izAt ? izAt(c.csaMm2, runs) : c.ampacityA * ambientCorrectionFactor(ambientC) * runs * (trayFactor ?? groupFactor(runs));
      if (!(iz >= requiredIz)) continue;
      if (allowAt && !allowAt(c.csaMm2, runs)) continue;
      if ((vdAt ? vdAt(c.csaMm2, runs) : vdPctFor(ib, c.csaMm2, lengthM, cores, cosPhi, systemVoltageV, runs, tempC)) <= vdBudgetPct) return { csaMm2: c.csaMm2, runs };
    }
  }
  return null;
}

/** Transformer source impedance referred to the LV side, split into R and X
 * using the given X/R ratio. |Z| = U² · uk% / S. */
export function transformerImpedance(sourceKva: number, impedancePct: number, voltageV: number, xr = DEFAULT_TRANSFORMER_XR): Impedance {
  const z = (voltageV * voltageV * (impedancePct / 100)) / (sourceKva * 1000);
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

/** Copper temperature correction of a transformer's load-loss resistance: R20 = R75 × (234.5 + 20) ÷ (234.5 + 75). */
export const TX_R20_FACTOR = (234.5 + 20) / (234.5 + 75);

/** A real transformer's impedance at the voltage it is referred to. Without a load loss Pk (kW at 75 °C) it is
 * `transformerImpedance` (X/R split, the same in both cases). With Pk (IEC 60909-0 eq. 7): R75 = Pk·U²/Sr²,
 * X = √(Z² − R75²); the maximum fault case takes R at 20 °C, the minimum case and load flow R75. A Pk that is not
 * below |Z| is invalid and falls back to the X/R. */
export function transformerZ(sourceKva: number, impedancePct: number, voltageV: number, xr: number | undefined, pkKw: number | undefined, mode: 'max' | 'min'): Impedance {
  const byXr = transformerImpedance(sourceKva, impedancePct, voltageV, xr ?? DEFAULT_TRANSFORMER_XR);
  if (!(pkKw && pkKw > 0)) return byXr;
  const sVa = sourceKva * 1000;
  const z = (voltageV * voltageV * (impedancePct / 100)) / sVa;
  const r75 = (pkKw * 1000 * voltageV * voltageV) / (sVa * sVa);
  if (!(r75 < z)) return byXr;
  return { r: mode === 'max' ? r75 * TX_R20_FACTOR : r75, x: Math.sqrt(z * z - r75 * r75) };
}

/** Rated power factor of a generator set (cos φrG), for the IEC 60909-0 correction factor KG. */
export const GENERATOR_RATED_PF = 0.8;

/** IEC 60909-0 eq. 18: KG = c max ÷ (1 + x″d · sin φrG), with Un = UrG. c max is the voltage factor of the
 * network the set is on (C_MAX up to 1 kV, C_MV above). It multiplies R and X of the sub-transient impedance
 * in the maximum fault case only. */
export function generatorKg(xdPct: number, voltageV: number): number {
  const sinPhi = Math.sqrt(1 - GENERATOR_RATED_PF * GENERATOR_RATED_PF);
  return (voltageV > 1000 ? C_MV : C_MAX) / (1 + (xdPct / 100) * sinPhi);
}

/** Sub-transient impedance of a generator for the maximum fault current, KG applied. With the armature
 * resistance ra (%) typed, R = ra · Zb and X = x″d · Zb; otherwise |Z| = x″d · Zb split by the X/R. */
export function generatorMaxZ(kva: number, xdPct: number, voltageV: number, xr: number, raPct?: number): Impedance {
  const kg = generatorKg(xdPct, voltageV);
  if (raPct !== undefined && raPct > 0) {
    const zb = (voltageV * voltageV) / (kva * 1000);
    return { r: kg * (raPct / 100) * zb, x: kg * (xdPct / 100) * zb };
  }
  const z = transformerImpedance(kva, xdPct, voltageV, xr);
  return { r: kg * z.r, x: kg * z.x };
}

/** Impedance of a generator for the minimum fault current (no KG): reactance X = x′d · Zb, or Zb ÷ k for a
 * sustained multiple k. With ra (%) typed, R = ra · Zb; otherwise |Z| is split by the X/R. */
export function generatorMinZ(kva: number, voltageV: number, xr: number, xPct: number, raPct?: number, sustainedMultiple?: number): Impedance {
  const zb = (voltageV * voltageV) / (kva * 1000);
  const zAbs = sustainedMultiple ? zb / sustainedMultiple : zb * (xPct / 100);
  if (raPct !== undefined && raPct > 0) return { r: (raPct / 100) * zb, x: zAbs };
  const r = zAbs / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

/** The standby set's own sub-transient impedance for the maximum fault current (KG applied), or undefined without a set. */
export function standbyMaxZ(b: Pick<Board, 'standby'>, voltageV: number): Impedance | undefined {
  const sb = b.standby;
  if (!sb || !positiveNum(sb.kva)) return undefined;
  return generatorMaxZ(sb.kva, standbyXdPct(b), voltageV, GENERATOR_XR, positiveNum(sb.raPct) ? sb.raPct : undefined);
}

/** Source impedance of a supply with a stated fault level (an authority supply, or a neighbouring
 * building's main board): |Z| = c · U ÷ (√3 · Ik″), split with the default transformer X/R. */
export function supplyImpedance(faultKa: number, voltageV: number, xr = DEFAULT_TRANSFORMER_XR): Impedance {
  const z = (C_MAX * voltageV) / (SQRT3 * faultKa * 1000);
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

/** Voltage factor for the MV network feeder impedance, IEC 60909-0 Table 1 (MV, maximum currents). */
export const C_MV = 1.1;
/** Voltage factor for the MV network feeder impedance in the minimum case, IEC 60909-0 Table 1 (MV, c min). */
export const C_MV_MIN = 1.0;
/** X/R of an MV network feeder when the authority gives none (RQ = 0.1 XQ, IEC 60909-0 §6.2). */
export const DEFAULT_GRID_XR = 10;

/** X/R of an HV/MV or MV/MV intake transformer when none is entered: a typical value for large units (enter the maker's). */
export const DEFAULT_INTAKE_TX_XR = 20;

/** The intake transformer of a grid source, when its data is complete. */
export const intakeTxOf = (g: GridSource): GridSource['intakeTx'] => {
  const t = g.intakeTx;
  return t && positiveNum(t.kva) && positiveNum(t.zPct) && positiveNum(t.hvKv) ? t : undefined;
};

/** A grid source as seen at its MV bus. With an intake transformer, the declared fault level (at the transformer's
 * HV side, c · U² ÷ S″kQ) in series with the transformer (uk · U² ÷ SrT, parallel units sharing), turned back into
 * an equivalent S″kQ and X/R at the MV bus; no declared level = an infinite HV bus behind the transformer. The
 * correction factor KT is not applied, as for the other transformers. Without one: the source as entered. */
export function gridAtMvBus(g: GridSource): GridSource {
  const t = intakeTxOf(g);
  if (!t) return g;
  const up = (mva?: number, ka?: number) => (mva && mva > 0 ? mva : ka && ka > 0 ? SQRT3 * t.hvKv * ka : undefined);
  const sMax = up(g.faultMva, g.faultKa), sMin = up(g.faultMvaMin, g.faultKaMin);
  const xrQ = g.xr && g.xr > 0 ? g.xr : DEFAULT_GRID_XR, xrT = positiveNum(t.xr) ? t.xr : DEFAULT_INTAKE_TX_XR;
  const split = (z: number, xr: number) => { const r = z / Math.sqrt(1 + xr * xr); return { r, x: r * xr }; };
  const zt = split(t.zPct / 100 / ((t.kva / 1000) * (positiveNum(t.units) ? Math.round(t.units) : 1)), xrT); // per U², 1/MVA
  const series = (sq: number | undefined, c: number) => {
    const q = sq ? split(c / sq, xrQ) : { r: 0, x: 0 }, r = q.r + zt.r, x = q.x + zt.x;
    return { s: c / Math.hypot(r, x), xr: x / r };
  };
  const max = series(sMax, C_MV), min = sMin ? series(sMax ? Math.min(sMin, sMax) : sMin, C_MV_MIN) : undefined;
  const { intakeTx: _t, faultKa: _k, faultKaMin: _km, faultMvaMin: _m, ...rest } = g;
  return { ...rest, faultMva: max.s, ...(min ? { faultMvaMin: Math.min(min.s, max.s) } : {}), xr: max.xr };
}

/** X/R of a grid source at its MV bus: as entered (or through its intake transformer), else DEFAULT_GRID_XR. */
export const gridXr = (g: GridSource): number => { const e = gridAtMvBus(g); return e.xr && e.xr > 0 ? e.xr : DEFAULT_GRID_XR; };

/** Short-circuit power S″kQ (MVA) of a grid source at its MV bus: as stated, else √3 · U · Ik″ (through its
 * intake transformer when it has one). */
export function gridFaultMva(src: GridSource): number | undefined {
  const g = gridAtMvBus(src);
  if (g.faultMva && g.faultMva > 0) return g.faultMva;
  if (g.faultKa && g.faultKa > 0 && g.kv > 0) return SQRT3 * g.kv * g.faultKa;
  return undefined;
}

/** Minimum short-circuit power S″kQ min (MVA) of a grid source: as stated, else √3 · U · Ik″ min; never above the
 * maximum. Undefined when no minimum is given. */
export function gridFaultMvaMin(src: GridSource): number | undefined {
  const g = gridAtMvBus(src);
  const s = g.faultMvaMin && g.faultMvaMin > 0 ? g.faultMvaMin : g.faultKaMin && g.faultKaMin > 0 && g.kv > 0 ? SQRT3 * g.kv * g.faultKaMin : undefined;
  const max = gridFaultMva(g);
  return s !== undefined && max !== undefined ? Math.min(s, max) : s;
}

/** Grid source feeding a main board's transformer: the one its RMU names, else the project's first. */
export function gridSourceOf(project: Project, board: Board): GridSource | undefined {
  const onMesh = meshIntakeOf(project, board.rmu);
  if (onMesh) return onMesh;
  const list = project.gridSources ?? [];
  if (!list.length) return undefined;
  const name = board.rmu?.trim();
  const id = name ? project.rmus?.find((r) => r.name === name)?.sourceId : undefined;
  return (id && list.find((g) => g.id === id)) || list[0];
}

/** MV network impedance referred to the LV side, ZQt = cQ · U²LV ÷ S″kQ (IEC 60909-0 eq. 3 with
 * tr = UnQ ÷ ULV), split by the network X/R. Undefined without a fault level (infinite network). */
export function gridImpedance(g: GridSource | undefined, voltageV: number): Impedance | undefined {
  if ((g as LevelSource | undefined)?.dead) return OPEN_SUPPLY_Z;
  const s = g && gridFaultMva(g);
  return s ? gridZ(g, C_MV, s, voltageV) : undefined;
}

/** MV network impedance referred to the LV side for the minimum fault currents: c min (1.0) · U²LV ÷ S″kQ min, so the
 * minimum level is met exactly at the MV point. Without a minimum level: as gridImpedance (the maximum level). */
export function gridImpedanceMin(g: GridSource | undefined, voltageV: number): Impedance | undefined {
  const level = g as LevelSource | undefined;
  if (level?.dead || level?.noMin) return OPEN_SUPPLY_Z; // no supply, or no level to work a minimum on: never infinite
  const s = g && gridFaultMvaMin(g);
  return s ? gridZ(g, C_MV_MIN, s, voltageV, (g as LevelSource).xrMin) : gridImpedance(g, voltageV);
}

/** A supply that stands for the level at a point of the network (an RMU of the MV mesh): its minimum level may have an
 * X/R of its own. Never saved. */
export type LevelSource = GridSource & { xrMin?: number; /** No running supply. */ dead?: boolean; /** Why it has no highest or lowest level. */ noMax?: string; noMin?: string };

function gridZ(g: GridSource, c: number, mva: number, voltageV: number, xrOwn?: number): Impedance {
  const z = (c * voltageV * voltageV) / (mva * 1e6);
  const xr = xrOwn ?? gridXr(g);
  const r = z / Math.sqrt(1 + xr * xr);
  return { r, x: r * xr };
}

/** Active MV sources on a grid source's MV bus (section A, plus section B unless `couplerOpen`).
 * When the grid is off and no source on the bus can hold an island (generator, battery, or grid-forming PV/wind),
 * grid-following sources cannot run so none are active. */
export function mvBusSources(project: Pick<Project, 'mvSources' | 'gridSources'>, g: GridSource | undefined): MvSource[] {
  if (!g || !positiveNum(g.kv)) return [];
  const on = mvSourcesOf(project).filter((s) =>
    !s.off && mvRatedKva(s) > 0 && mvSourceGridId(project, s) === g.id && (!g.couplerOpen || (s.section ?? 'A') === 'A')
  );
  if (g.off && !on.some(mvSourceFormsIsland)) return [];
  return on;
}

/** Impedance of one rotating MV source (plus its step-up transformer when given), referred to `voltageV` (V),
 * mirroring the sketch solver (`scSketch.ts`): KG uses the source's own voltage level (MV or step-up LV). */
export function mvMachineImpedance(s: MvSource, gridKv: number, voltageV: number, mode: 'max' | 'min' = 'max'): Impedance {
  const kva = mvRatedKva(s);
  const step = stepUpOf(s);
  const vGen = (step ? step.lvKv : gridKv) * 1000;
  const xr = positiveNum(s.xr) ? s.xr : GENERATOR_XR;
  const ra = positiveNum(s.raPct) ? s.raPct : undefined;
  const zAtSrc = mode === 'min'
    ? generatorMinZ(kva, vGen, xr, positiveNum(s.xdTransientPct) ? s.xdTransientPct : GENERATOR_XD_TRANSIENT_DEFAULT_PCT, ra)
    : generatorMaxZ(kva, positiveNum(s.xdPct) ? s.xdPct : GENERATOR_XD_SUBTRANSIENT_PCT, vGen, xr, ra);
  const k = voltageV / vGen;
  const zGen = k === 1 ? zAtSrc : { r: zAtSrc.r * k * k, x: zAtSrc.x * k * k };
  return step ? addZ(zGen, transformerZ(step.kva, step.zPct, voltageV, positiveNum(step.xr) ? step.xr : undefined, undefined, mode)) : zGen;
}

/** MV network impedance on a grid source's MV bus (grid in parallel with rotating MV sources on section A, plus section B
 * unless `couplerOpen`), referred to `voltageV` (V). Undefined for an infinite grid (on, no fault level); OPEN_SUPPLY_Z when
 * the grid is off and no rotating MV source is on. Min case leaves machines off while the grid is on (as the solver's `minOff`). */
export function mvNetworkImpedance(project: Pick<Project, 'mvSources' | 'gridSources'>, g: GridSource | undefined, voltageV: number, mode: 'max' | 'min' = 'max'): Impedance | undefined {
  if (!g) return undefined;
  const gridOn = !g.off;
  const zq = gridOn ? (mode === 'min' ? gridImpedanceMin(g, voltageV) : gridImpedance(g, voltageV)) : undefined;
  if (gridOn && !zq) return undefined;
  const machines = mode === 'min' && gridOn ? [] : mvBusSources(project, g).filter(mvSourceIsMachine).map((s) => mvMachineImpedance(s, g.kv, voltageV, mode));
  if (!gridOn) return machines.length > 1 ? parallelZ(machines) : machines[0] ?? OPEN_SUPPLY_Z;
  return machines.length ? parallelZ([zq!, ...machines]) : zq;
}

/** Fault current multiple (× In) of an MV inverter source (IEC 60909-0 converter unit). */
export const mvInverterMultiple = (s: Pick<MvSource, 'kind' | 'faultMultiple'>): number =>
  positiveNum(s.faultMultiple) ? s.faultMultiple : (s.kind === 'pv' || s.kind === 'wind' || s.kind === 'battery' ? MV_INVERTER_FAULT_MULTIPLE[s.kind] : INVERTER_FAULT_MULTIPLE);

/** Fault current (kA) of one MV inverter source referred to `voltageV` (V): k · S ÷ (√3 · U). */
export const mvInverterKa = (s: Pick<MvSource, 'kind' | 'kva' | 'units' | 'faultMultiple'>, voltageV: number): number => {
  const kva = mvRatedKva(s);
  return kva > 0 && voltageV > 0 ? (mvInverterMultiple(s) * kva) / (SQRT3 * voltageV) : 0;
};

/** The inverters that feed a fault from a supply's MV bus: in the minimum case only while its grid is off (an island). */
const supplyInverters = (project: Pick<Project, 'mvSources' | 'gridSources'>, g: GridSource, mode: 'max' | 'min'): MvSource[] =>
  mode === 'min' && !g.off ? [] : mvBusSources(project, g).filter((s) => !mvSourceIsMachine(s));

/** Of a feeder's two supplies, the one giving the highest (`max`) or the lowest (`min`) fault current on the whole MV
 * network (grid and rotating MV sources, plus PV and battery inverters unless `inverters` is false, for what follows
 * the impedance only); the normal one when they are equal. Every place that chooses between the two uses this. */
export function pickSupply(project: Pick<Project, 'mvSources' | 'gridSources'>, both: { normal: GridSource; other: GridSource }, mode: 'max' | 'min', inverters = true): GridSource {
  const ka = (g: GridSource) => {
    const q = mvNetworkImpedance(project, g, 1000, mode);
    const own = q ? (mode === 'max' ? C_MV : C_MV_MIN) / (SQRT3 * zMagnitude(q)) : Infinity;
    return inverters ? supplyInverters(project, g, mode).reduce((sum, s) => sum + mvInverterKa(s, 1000), own) : own;
  };
  const a = ka(both.normal), b = ka(both.other);
  return (mode === 'max' ? b > a : b < a) ? both.other : both.normal;
}

/** The grid source a main board's transformer is worked from on its own: the normal one, or with a primary selective
 * changeover to another supply (calc/mvAlternate) the stronger (`max`) or the weaker (`min`). */
export function supplyFor(project: Project, board: Board, mode: 'max' | 'min'): GridSource | undefined {
  const mesh = meshGridOf(project, board.rmu);
  if (mesh) return mesh;
  const both = changeoverSources(project, board);
  return both ? pickSupply(project, both, mode) : gridSourceOf(project, board);
}

/** The impedance of transformers joined in parallel, each on the grid source `pick` gives it; those on one source share
 * its impedance. */
function joinedImpedance(project: Project, boards: Board[], v: number, mode: 'max' | 'min', pick: (b: Board) => GridSource | undefined, grid?: (g: GridSource | undefined, voltageV: number) => Impedance | undefined): Impedance {
  // Coupled transformers on several mesh RMUs share the mesh behind them: the lowest level is worked on them together.
  if (mode === 'min' && !grid) {
    const ordinary = boards.filter((b) => !(pick(b) as LevelSource | undefined)?.id.startsWith('mesh:'));
    const onMesh = boards.filter((b) => !ordinary.includes(b));
    // Only with an ordinary supply that runs: else the mesh transformers are what is left.
    if (ordinary.some((b) => mvNetworkImpedance(project, pick(b), v, mode) !== OPEN_SUPPLY_Z) && meshCutsAll(project, onMesh.map((b) => b.rmu!))) return joinedImpedance(project, ordinary, v, mode, pick);
    const mesh = boards.filter((b) => { const g = pick(b) as LevelSource | undefined; return g?.id.startsWith('mesh:') && !g.dead && !g.noMin; });
    if (new Set(mesh.map((b) => b.rmu!.trim())).size > 1) {
      const together = meshGroupMinZ(project, mesh.map((b) => ({ rmu: b.rmu, z: transformerZ(b.sourceKva!, b.sourceImpedancePct!, v, b.sourceXr, b.sourcePkKw, mode) })), v);
      const rest = boards.filter((b) => !mesh.includes(b));
      if (together) return rest.length ? parallelZ([together, joinedImpedance(project, rest, v, mode, pick)]) : together;
    }
  }
  const bySource = new Map<string, { zq?: Impedance; zt: Impedance[] }>();
  for (const b of boards) {
    const g = pick(b);
    const e = bySource.get(g?.id ?? '') ?? { zq: grid ? grid(g, v) : mvNetworkImpedance(project, g, v, mode), zt: [] };
    e.zt.push(transformerZ(b.sourceKva!, b.sourceImpedancePct!, v, b.sourceXr, b.sourcePkKw, mode));
    bySource.set(g?.id ?? '', e);
  }
  const branches = [...bySource.values()].map((e) => {
    const zt = e.zt.length > 1 ? parallelZ(e.zt) : e.zt[0];
    return e.zq ? addZ(e.zq, zt) : zt;
  });
  return branches.length > 1 ? parallelZ(branches) : branches[0];
}

/** The most changeover arrangements tried on one busbar. Identical transformers on the same two supplies are counted,
 * not named one by one, so the number is the product of (alike ones + 1): nine transformers of eight types pass it, as
 * do nine different ones. */
const MAX_ARRANGEMENTS = 256;

/** The coupled transformers that can change over to another supply, those that are alike (same two supplies, same data)
 * together: which of them moves makes no difference. */
function changeoverClasses(project: Project, boards: Board[]): { g: GridSource; ids: string[] }[] {
  const classes = new Map<string, { g: GridSource; ids: string[] }>();
  for (const b of boards) {
    const both = changeoverSources(project, b);
    if (!both || both.other.id === both.normal.id) continue;
    const k = JSON.stringify([both.normal.id, both.other.id, b.sourceKva, b.sourceImpedancePct, b.sourceXr, b.sourcePkKw]);
    const e = classes.get(k) ?? { g: both.other, ids: [] };
    e.ids.push(b.id);
    classes.set(k, e);
  }
  return [...classes.values()];
}

const arrangements = (classes: { ids: string[] }[]): number => classes.reduce((n, c) => n * (c.ids.length + 1), 1);

const normalSupply = (project: Project) => (b: Board) => meshGridOf(project, b.rmu) ?? changeoverSources(project, b)?.normal ?? gridSourceOf(project, b);

/** Each supply with the coupled transformers `pick` puts on it. */
function transformersBySupply(boards: Board[], v: number, mode: 'max' | 'min', pick: (b: Board) => GridSource | undefined): { g: GridSource; zt: Impedance[] }[] {
  const by = new Map<string, { g: GridSource; zt: Impedance[] }>();
  for (const b of boards) {
    const g = pick(b);
    if (!g) continue;
    const e = by.get(g.id) ?? { g, zt: [] };
    e.zt.push(transformerZ(b.sourceKva!, b.sourceImpedancePct!, v, b.sourceXr, b.sourcePkKw, mode));
    by.set(g.id, e);
  }
  return [...by.values()];
}

/** The inverters behind the coupled transformers, each with the share of its current that passes them: the MV network's
 * impedance against the whole of it through the transformers on that supply. */
function inverterFeeds(project: Project, supplies: { g: GridSource; zt: Impedance[] }[], v: number, mode: 'max' | 'min'): { s: MvSource; share: number }[] {
  return supplies.flatMap(({ g, zt: zts }) => {
    const invs = supplyInverters(project, g, mode);
    const zMv = invs.length ? mvNetworkImpedance(project, g, v, mode) : undefined;
    if (!zMv) return [];
    const zt = zts.length > 1 ? parallelZ(zts) : zts[0];
    const zSupply = zMagnitude(addZ(zMv, zt));
    const share = zSupply > 0 ? Math.min(1, zMagnitude(zMv) / zSupply) : 0;
    return share > 0 ? invs.map((s) => ({ s, share })) : [];
  });
}

/** The current (kA) an arrangement gives at the coupled busbar: the voltage sources' and the inverters'. */
function arrangementKa(project: Project, boards: Board[], v: number, mode: 'max' | 'min', pick: (b: Board) => GridSource | undefined, grid?: (g: GridSource | undefined, voltageV: number) => Impedance | undefined): number {
  const own = ((mode === 'max' ? C_MAX : C_MIN) * v) / (SQRT3 * zMagnitude(joinedImpedance(project, boards, v, mode, pick, grid))) / 1000;
  if (!project.mvSources?.length) return own;
  return inverterFeeds(project, transformersBySupply(boards, v, mode, pick), v, mode).reduce((sum, f) => sum + f.share * mvInverterKa(f.s, v), own);
}

/** Which grid source each of the coupled transformers is worked from. With no changeover to another supply it is the
 * normal one. Otherwise every running arrangement is tried: the highest fault (`max`) or the lowest (`min`) is kept. */
export function supplyArrangement(project: Project, boards: Board[], mode: 'max' | 'min', v: number, grid?: (g: GridSource | undefined, voltageV: number) => Impedance | undefined): (b: Board) => GridSource | undefined {
  const normal = normalSupply(project);
  const classes = changeoverClasses(project, boards);
  if (!classes.length) return normal;
  let best = normal, bestKa = arrangementKa(project, boards, v, mode, normal, grid);
  const tryMoved = (set: { g: GridSource; ids: string[] }[]) => {
    const moved = new Map(set.flatMap((c) => c.ids.map((id) => [id, c.g] as const)));
    const pick = (b: Board) => moved.get(b.id) ?? normal(b);
    const ka = arrangementKa(project, boards, v, mode, pick, grid);
    if (mode === 'max' ? ka > bestKa : ka < bestKa) { best = pick; bestKa = ka; }
  };
  const all = arrangements(classes);
  if (all > MAX_ARRANGEMENTS) {
    // Too many to try (`mainSourceImpedance` then takes a bound). For what follows the arrangement: all of each supply's
    // moved, and even splits (every other one, each half), then one transformer at a time from the best while it helps.
    const movable = classes.flatMap((c) => c.ids.map((id) => ({ g: c.g, id })));
    const size = (id: string) => boards.find((b) => b.id === id)!.sourceKva!;
    movable.sort((a, b) => size(b.id) - size(a.id));
    let chosen = new Set<string>();
    const tryIds = (ids: Set<string>): boolean => {
      const before = bestKa;
      tryMoved(movable.filter((m) => ids.has(m.id)).map((m) => ({ g: m.g, ids: [m.id] })));
      if (bestKa === before) return false;
      chosen = ids;
      return true;
    };
    const tryWhere = (keep: (m: (typeof movable)[number], i: number) => boolean) => tryIds(new Set(movable.filter(keep).map((m) => m.id)));
    for (const id of new Set(classes.map((c) => c.g.id))) tryWhere((m) => m.g.id === id);
    for (const half of [0, 1]) {
      tryWhere((_, i) => i % 2 === half);
      tryWhere((_, i) => (i < movable.length / 2) === !half);
    }
    for (let better = true; better; ) {
      better = false;
      for (const { id } of movable) {
        const next = new Set(chosen);
        if (!next.delete(id)) next.add(id);
        if (tryIds(next)) better = true;
      }
    }
    return best;
  }
  for (let i = 1; i < all; i++) {
    let rest = i;
    tryMoved(classes.map((c) => { const n = rest % (c.ids.length + 1); rest = Math.floor(rest / (c.ids.length + 1)); return { g: c.g, ids: c.ids.slice(0, n) }; }));
  }
  return best;
}

const overLimit = (project: Project, boards: Board[]): boolean => arrangements(changeoverClasses(project, boards)) > MAX_ARRANGEMENTS;

/** A busbar has more changeover arrangements than are tried: what follows the arrangement is then searched, not exact. */
export function supplyArrangementsCapped(project: Project): boolean {
  if (!project.rmus?.some((r) => r.altLoopId)) return false;
  return project.boards.some((b) => !b.upstreamId && b.sourceKva && b.sourceImpedancePct && overLimit(project, parallelGroup(project, b.id).length ? parallelGroup(project, b.id) : [b]));
}

/** Each supply with every transformer that can be on it. */
function supplyReach(project: Project, boards: Board[]): { g: GridSource | undefined; boards: Board[] }[] {
  const normal = normalSupply(project);
  const supplies = new Map<string, { g: GridSource | undefined; boards: Board[] }>();
  for (const b of boards) {
    const both = changeoverSources(project, b);
    for (const g of both ? [both.normal, both.other] : [normal(b)]) {
      const e = supplies.get(g?.id ?? '') ?? { g, boards: [] };
      if (!e.boards.includes(b)) e.boards.push(b);
      supplies.set(g?.id ?? '', e);
    }
  }
  return [...supplies.values()];
}

/** A bound on the source impedance where the arrangements are too many to try, on the safe side of every one of them.
 * Highest fault: each supply carries every transformer that can be on it. Lowest: all of them on the weakest supply. */
function boundImpedance(project: Project, boards: Board[], v: number, mode: 'max' | 'min', grid?: (g: GridSource | undefined, voltageV: number) => Impedance | undefined): Impedance {
  const supplies = supplyReach(project, boards);
  const branch = (g: GridSource | undefined, on: Board[]) => joinedImpedance(project, on, v, mode, () => g, grid);
  if (mode === 'min') return supplies.map((s) => branch(s.g, boards)).reduce((a, z) => (zMagnitude(z) > zMagnitude(a) ? z : a));
  const branches = supplies.map((s) => branch(s.g, s.boards));
  return branches.length > 1 ? parallelZ(branches) : branches[0];
}

/** Source impedance at a main board with a transformer: the transformers joined by closed couplers in
 * parallel, each in series with its MV network (grid + rotating MV sources); transformers on one source share its impedance. */
export function mainSourceImpedance(project: Project, board: Board, grid?: (g: GridSource | undefined, voltageV: number) => Impedance | undefined, mode: 'max' | 'min' = 'max'): Impedance {
  const group = parallelGroup(project, board.id), v = boardVoltageV(project, board.id);
  const boards = group.length ? group : [board];
  if (overLimit(project, boards)) return boundImpedance(project, boards, v, mode, grid);
  return joinedImpedance(project, boards, v, mode, supplyArrangement(project, boards, mode, v, grid), grid);
}

/** Cable phase impedance for the maximum short-circuit current: R at 20 °C
 * (IEC 60909-0 uses the conductor at 20 °C for maximum currents — a cold
 * cable gives the highest fault). Minimum faults (earthing) use the
 * operating temperature instead. */
export function cableImpedance(csaMm2: number, lengthM: number, runs = 1, family?: CableFamily): Impedance {
  const cable = getCable(csaMm2, family), km = cableLengthM(lengthM) / 1000;
  return {
    r: (cable.rOhmPerKm20C * km) / runs,
    x: (cable.xOhmPerKm * km) / runs
  };
}

/** Placeholder source impedance (Ω) used where a first board has no transformer data and no supply fault level. */
export const PLACEHOLDER_SOURCE_Z: Impedance = { r: 0, x: 0.01 };
/** The fault level (kA) of that placeholder source at the project voltage, as the SLD prints it ("assumed"). */
export const assumedSourceFaultKa = (project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board?: Board): number => faultCurrentKA(PLACEHOLDER_SOURCE_Z, board ? boardVoltageV(project, board.id) : project.voltageV);

/** An inverter (converter unit, IEC 60909-0:2016) as an impedance: a current source of k · I_rated, carried as the resistive
 * |Z| = c · U ÷ (√3 · k · I_rated) that gives exactly that current at its terminals (c: C_MAX, or C_MIN in the minimum case). */
export const inverterZ = (kva: number, voltageV: number, k: number, c = C_MAX): Impedance => ({ r: (c * voltageV) / (SQRT3 * k * ((kva * 1000) / (SQRT3 * voltageV))), x: 0 });

export type SourceBasis = 'given' | 'calculated' | 'assumed';
export interface SourceLevel { basis: SourceBasis; ka: number; z: Impedance; text?: string }
const n2 = (v: number): string => String(+v.toFixed(2));
const positiveNum = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
/** The fault level at the supply point of a first board without a transformer, and where it comes from.
 * given: the typed Ik″. calculated: from the typed rating of the source, by kind. assumed: the placeholder source.
 * - Machine (diesel generator, wind turbine as a generator): Ik″ = c · I_rated ÷ x″d, i.e. the impedance
 *   U² · x″d ÷ S as in the standby-generator scenario (default X″d 15 %, X/R 10).
 * - Inverter (solar PV, battery, wind turbine with a fault multiple): the fault current is k · I_rated (default
 *   k 1.2), with no voltage factor: an inverter limits its current, it is no voltage source behind an impedance.
 *   It is carried as the resistive impedance |Z| = c · U ÷ (√3 · k · I_rated) that gives exactly that current at
 *   the supply point; downstream of the incoming cable the model gives slightly less than k · I_rated, which is on
 *   the safe side for the disconnection checks and immaterial for breaking capacity.
 * Limits: one source per first board (no parallel sources); motor contribution is not applied. The minimum fault
 * current of a generator is not this level: see generatorMinSource. */
export function supplySourceLevel(project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board: Board): SourceLevel {
  const typed = supplyFaultKa(board);
  if (typed) return { basis: 'given', ka: typed, z: supplyImpedance(typed, boardVoltageV(project, board.id), supplyXr(board)) };
  const s = board.supply;
  if (lvSupplied(board) && s && s.fedBy !== 'board' && positiveNum(s.ratedKva)) { // a board outside the project is the source: its own rating is not read
    const kind = s.kind, v = boardVoltageV(project, board.id);
    const iRated = (s.ratedKva * 1000) / (SQRT3 * v);
    const kva = `${n2(s.ratedKva)} kVA`;
    const machine = kind === 'generator' || (kind === 'wind' && !positiveNum(s.faultMultiple));
    if (machine) {
      const xd = positiveNum(s.xdPct) ? s.xdPct : GENERATOR_XD_SUBTRANSIENT_PCT;
      const xr = supplyXr(board) ?? GENERATOR_XR;
      const ra = positiveNum(s.raPct) ? s.raPct : undefined;
      // KG is the IEC 60909-0 correction of a synchronous generator: a wind turbine on its X″d stays without it.
      const z = kind === 'generator' ? generatorMaxZ(s.ratedKva, xd, v, xr, ra) : generatorMinZ(s.ratedKva, v, xr, xd, ra);
      return { basis: 'calculated', ka: faultCurrentKA(z, v), z, text: `${kva} · X″d ${n2(xd)} %` };
    }
    if (kind === 'pv' || kind === 'battery' || kind === 'wind') {
      const k = positiveNum(s.faultMultiple) ? s.faultMultiple : INVERTER_FAULT_MULTIPLE;
      return { basis: 'calculated', ka: (k * iRated) / 1000, z: inverterZ(s.ratedKva, v, k), text: `${kva} · ${n2(k)} × rated` };
    }
  }
  return { basis: 'assumed', ka: assumedSourceFaultKa(project, board), z: PLACEHOLDER_SOURCE_Z };
}

/** Transient reactance X′d of a generator (%), for its minimum fault current; typical for LV diesel sets (the
 * value the motor-start dip uses, src/calc/motor.ts). */
export const GENERATOR_XD_TRANSIENT_DEFAULT_PCT = 25;

/** The source impedance for the minimum fault current of a generator source (a machine with a typed rating and
 * no typed fault level); undefined for every other source. The sub-transient current has decayed before a
 * protective device clears an earth fault, so the loop is taken on:
 * - the typed sustained fault current, k × rated (excitation support): a mostly reactive impedance at the
 *   source's X/R with |Z| = U ÷ (√3 · k · I_rated), which gives c × k × rated at the supply point for the
 *   voltage factor c of the study that asks; or
 * - the transient reactance X′d (typed, or 25 % assumed: `assumed`), with the source's X/R. */
export function generatorMinSource(project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board: Board): { z: Impedance; text: string; assumed: boolean } | undefined {
  const s = board.supply;
  if (supplyFaultKa(board) || !lvSupplied(board) || !s || s.fedBy === 'board' || !positiveNum(s.ratedKva)) return undefined;
  if (!(s.kind === 'generator' || (s.kind === 'wind' && !positiveNum(s.faultMultiple)))) return undefined;
  const v = boardVoltageV(project, board.id), xr = supplyXr(board) ?? GENERATOR_XR;
  const ra = positiveNum(s.raPct) ? s.raPct : undefined;
  if (positiveNum(s.sustainedMultiple)) {
    return { z: generatorMinZ(s.ratedKva, v, xr, 0, ra, s.sustainedMultiple), text: `sustained fault current ${n2(s.sustainedMultiple)} × rated`, assumed: false };
  }
  const typed = positiveNum(s.xdTransientPct);
  const xd = typed ? s.xdTransientPct! : GENERATOR_XD_TRANSIENT_DEFAULT_PCT;
  return { z: generatorMinZ(s.ratedKva, v, xr, xd, ra), text: `transient reactance X′d ${n2(xd)} %`, assumed: !typed };
}

/** The source impedance of a board's standby set running alone, for its minimum fault current: X′d (typed in
 * the standby fields, or 25 % assumed) with the generator X/R, as generatorMinSource takes the supply generator's.
 * Undefined for a board with no standby set. */
export function standbyMinSource(project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board: Board): { z: Impedance; text: string; assumed: boolean } | undefined {
  const sb = board.standby;
  if (!sb || !positiveNum(sb.kva)) return undefined;
  const typed = positiveNum(sb.xdTransientPct);
  const xd = typed ? sb.xdTransientPct! : GENERATOR_XD_TRANSIENT_DEFAULT_PCT;
  return { z: generatorMinZ(sb.kva, boardVoltageV(project, board.id), GENERATOR_XR, xd, positiveNum(sb.raPct) ? sb.raPct : undefined), text: `standby set ${n2(sb.kva)} kVA, transient reactance X′d ${n2(xd)} %`, assumed: !typed };
}

/** The level's number as printed: two decimals below 1 kA (an inverter source gives a small level), else one. */
export const levelKaText = (ka: number): string => (ka < 1 ? ka.toFixed(2) : ka.toFixed(1));

/** What a source kind reads: a machine takes a rating and X″d, an inverter a rating and a fault multiple. */
export const sourceKindTakes = (kind: string | undefined): { machine: boolean; inverter: boolean } => ({ machine: kind === 'generator' || kind === 'wind', inverter: kind === 'pv' || kind === 'battery' || kind === 'wind' });

/** True when the board's source level reads a typed rating (a kind that takes one, not fed from a board outside the project). */
export function takesSourceRating(board: Board): boolean {
  const t = sourceKindTakes(board.supply?.kind);
  return lvSupplied(board) && board.supply!.fedBy !== 'board' && (t.machine || t.inverter);
}

/** The hint tail for a source with no level: ", or the source rating" when its kind takes one, else nothing. */
export const sourceRatingHint = (board: Board): string => (takesSourceRating(board) ? ', or the source rating' : '');

/** A calculated source in a sentence for the documents: "solar PV 100 kVA, fault current 1.2 × rated, 0.17 kA calculated";
 * undefined when the level is typed or assumed (those keep their own wording). */
export function calculatedSourceText(project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board: Board): string | undefined {
  const level = supplySourceLevel(project, board);
  if (level.basis !== 'calculated' || !level.text) return undefined;
  const label = SOURCE_KINDS.find((k) => k.value === board.supply?.kind)?.label ?? 'source';
  const basis = level.text.replace(' · ', ', ').replace(/([\d.]+) × rated/, 'fault current $1 × rated');
  return `${label.charAt(0).toLowerCase()}${label.slice(1)} ${basis}, ${level.ka.toFixed(2)} kA calculated`;
}

/** A calculated supply fault level for a form cell and its remark ("2.4 (calc.)", "Ik″ 2.4 kA calculated: 250 kVA · X″d 15 %");
 * undefined when the level is typed or assumed (the form prints those as before). */
export function calculatedLevelCell(project: Pick<Project, 'voltageV'> & Partial<Pick<Project, 'boards'>>, board: Board): { cell: string; remark: string } | undefined {
  const level = supplySourceLevel(project, board);
  if (level.basis !== 'calculated') return undefined;
  const ka = levelKaText(level.ka);
  return { cell: `${ka} (calc.)`, remark: `Ik″ ${ka} kA calculated${level.text ? `: ${level.text}` : ''}` };
}

/** Impedance from the source (transformer) up to and including a board's
 * busbar, walking up the board hierarchy: main board -> transformer only;
 * any downstream board -> its parent's impedance plus its incomer cable. */
export function impedanceToBoard(project: Project, boardId: string, seen = new Set<string>()): Impedance {
  const board = boardOf(project, boardId);
  const fallback = PLACEHOLDER_SOURCE_Z;
  if (!board || seen.has(boardId)) return fallback;
  seen.add(boardId);
  return memoized(project, `zUp:${boardId}`, () => {
    const up = supplyPathZ(project, board, seen);
    // Sources at and below the board (a generator in parallel, running motors) feed a fault on its busbar too.
    const down = hasLocalSources(project) ? downSourcesZ(project, board, new Set()) : undefined;
    return down ? parallelZ([up, down]) : up;
  });
}

/** Locked-rotor current of a running motor as a multiple of its rated current, and its R/X, for its contribution
 * to a fault: the usual values for a group of LV motors with their cables. */
export const MOTOR_LOCKED_ROTOR_MULTIPLE = 5;
export const MOTOR_RX = 0.42;

/** Whether running motors add to the fault levels: the project's own choice, else on in a short circuit study and off otherwise. */
export const motorsRun = (p: Pick<Project, 'motorContribution' | 'purpose'>): boolean => p.motorContribution ?? p.purpose === 'shortCircuit';

/** Rating (kVA) of a generation circuit's inverter: typed, else the connected kW ÷ PF (the kW when the PF is blank). */
export const inverterKvaOf = (f: Feeder): number => (positiveNum(f.inverterKva) ? f.inverterKva : f.loadKw > 0 ? f.loadKw / (f.powerFactor > 0 ? f.powerFactor : 1) : 0);
/** What a generation circuit is: PV unless set to a battery or a wind turbine. */
export const genKindOf = (f: Feeder): 'pv' | 'battery' | 'wind' => f.genKind ?? 'pv';
/** Whether a circuit is an inverter or turbine that can feed a fault (a generation circuit with a rating). */
export const feedsFault = (f: Feeder): boolean => !!f.generation && inverterKvaOf(f) > 0;
/** Whether the generation circuits on a board count in this project (a running case can switch a board's off). */
export const invertersOn = (project: Pick<Project, 'invertersOff'>, boardId: string): boolean => !project.invertersOff?.includes(boardId);
/** The first board a board hangs from (itself when it has no board above). */
function rootBoardOf(project: Project, board: Board): Board {
  let b = board;
  for (const seen = new Set([b.id]); b.upstreamId; ) { const up = boardOf(project, b.upstreamId); if (!up || seen.has(up.id)) break; seen.add(up.id); b = up; }
  return b;
}
/** True when the board's network runs on its inverters alone: the supply of its first board is off in this running case. */
export const inIsland = (project: Project, board: Board): boolean => !!rootBoardOf(project, board).supplyOff;
/** Ik″ (kA) of a fault with impedance `z` on a board, with the converter units added (`inverterShares`): the voltage sources' `ikV`,
 * the units' `sumKa`, and their total `ikKa`. The peak is κ · √2 · ikV + √2 · sumKa. Nothing is added when no circuit feeds a fault. */
export function faultWithUnits(project: Project, boardId: string, z: Impedance, voltageV: number = boardVoltageV(project, boardId)): { ikKa: number; ikV: number; sumKa: number } {
  const ikV = faultCurrentKA(z, voltageV), board = boardOf(project, boardId);
  const sumKa = board ? inverterShares(project, board, z).reduce((s, x) => s + x.ka, 0) : 0;
  return { ikKa: ikV + sumKa, ikV, sumKa };
}

/** True when the board's network is an island fed by inverters only: its first board's supply is off and no wind turbine on X″d (a machine) runs in it. */
export function inverterOnlyIsland(project: Project, board: Board): boolean {
  if (!inIsland(project, board)) return false;
  const root = rootBoardOf(project, board).id;
  const inverters = project.feeders.filter((f) => feedsFault(f) && invertersOn(project, f.boardId) && rootBoardOf(project, boardOf(project, f.boardId) ?? board).id === root);
  return inverters.length > 0 && !inverters.some((f) => genKindOf(f) === 'wind' && positiveNum(f.xdPct));
}

/** What one generation circuit feeds into a fault: the current k · I_rated (kA) it would drive into a fault at its own terminals. A
 * full converter is a current source (IEC 60909-0:2016): it is added to the voltage-source fault current by superposition
 * (`inverterShares`), its cable does not reduce it. A wind turbine with X″d typed is a machine instead (its X″d, no KG, behind its
 * cable: `z`), a voltage source in parallel with the others. In an island a grid-forming battery gives its surge multiple. */
export interface InverterContribution { kind: 'pv' | 'battery' | 'wind'; kva: number; k: number; machine: boolean; ka: number; z: Impedance }
export function inverterContribution(project: Project, f: Feeder, island = false): InverterContribution | undefined {
  if (!feedsFault(f)) return undefined;
  const kind = genKindOf(f), kva = inverterKvaOf(f), v = boardVoltageV(project, f.boardId);
  const cable = busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f));
  if (kind === 'wind' && positiveNum(f.xdPct)) {
    const z = generatorMinZ(kva, v, GENERATOR_XR, f.xdPct), ka = faultCurrentKA(z, v);
    return { kind, kva, k: (ka * SQRT3 * v) / kva, machine: true, ka, z: addZ(z, cable) };
  }
  const k = island && kind === 'battery' && f.gridForming && positiveNum(f.surgeMultiple) ? f.surgeMultiple : positiveNum(f.faultMultiple) ? f.faultMultiple : INVERTER_FAULT_MULTIPLE;
  return { kind, kva, k, machine: false, ka: (k * kva) / (SQRT3 * v), z: cable };
}
const genLabel = (kind: 'pv' | 'battery' | 'wind', id: string): string => `${kind === 'pv' ? 'PV' : kind === 'battery' ? 'Battery' : 'Wind'} ${id}`;

/** A source of fault current on a board other than its supply: a standby set running in parallel with the supply,
 * a running motor (one row per motor, behind its own cable), or a wind turbine on its X″d (a machine, behind its cable).
 * `z` is its impedance up to the busbar. The converter units (PV, battery, wind with no X″d) are current sources: `inverterShares`. */
export interface LocalSource { kind: 'generator' | 'motor' | 'wind'; label: string; kva: number; z: Impedance; /** The circuit it is on (a motor or a wind turbine). */ feederId?: string; /** The machine alone, without its cable. */ own?: Impedance }
export function localSources(project: Project, board: Board): LocalSource[] {
  const v = boardVoltageV(project, board.id), out: LocalSource[] = [];
  const sb = board.standby;
  if (sb?.parallel && positiveNum(sb.kva)) {
    out.push({ kind: 'generator', label: `Generator at ${board.id}, in parallel`, kva: sb.kva, z: standbyMaxZ(board, v)! });
  }
  if (motorsRun(project)) {
    for (const f of feedersOn(project, board.id)) {
      // A drive feeds no fault current back; every other starter is bypassed or closed once the motor runs.
      if (!isMotor(f) || starterOf(f) === 'VFD' || !(f.loadKw > 0)) continue;
      const kva = runningKva(f);
      const zm = (v * v) / (MOTOR_LOCKED_ROTOR_MULTIPLE * kva * 1000), x = zm / Math.sqrt(1 + MOTOR_RX * MOTOR_RX), own = { r: x * MOTOR_RX, x };
      out.push({ kind: 'motor', label: `Motor ${f.id}`, kva, z: addZ(own, busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f))), feederId: f.id, own });
    }
  }
  if (invertersOn(project, board.id)) {
    for (const f of feedersOn(project, board.id)) {
      const c = windMachine(f) ? inverterContribution(project, f) : undefined;
      if (c) {
        const cable = busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f));
        out.push({ kind: 'wind', label: genLabel('wind', f.id), kva: c.kva, z: c.z, feederId: f.id, own: { r: c.z.r - cable.r, x: c.z.x - cable.x } });
      }
    }
  }
  return out;
}
const windMachine = (f: Feeder): boolean => feedsFault(f) && genKindOf(f) === 'wind' && positiveNum(f.xdPct);

/** The fault current the converter units add to a fault with impedance `zFault` (the voltage-source network's, at a board or on a
 * cable) on `board`, by superposition (IEC 60909-0:2016): each unit adds |Z_ij| ÷ |Z_ii| · k · I_rated, where Z_ij is the impedance of
 * the path the two share from the voltage sources (the network at the nearest board above both) and Z_ii the fault's own. At the unit's
 * own board, or upstream of it on its path, the factor is 1; downstream it is below 1. In an island fed by the units alone the
 * factor is 1. One entry per unit, kA. */
/** Fault current shares (kA) from MV inverter sources on the MV bus(es) feeding `board` through its main transformer(s),
 * referred to `board`'s voltage and weighted by the superposition transfer ratio |Z_transfer| ÷ |Z_ii| (matching `scSketch.ts`).
 * Max case: all active MV inverters. Min case: only when the grid source is off (as `minOn`). */
export function mvInverterShares(project: Project, board: Board, zFault: Impedance, mode: 'max' | 'min' = 'max'): { label: string; ka: number }[] {
  if (!project.mvSources?.length) return [];
  const root = rootBoardOf(project, board);
  if (root.supplyOff || !root.sourceKva || !root.sourceImpedancePct) return [];
  const group = parallelGroup(project, root.id);
  const vRoot = boardVoltageV(project, root.id), vBoard = boardVoltageV(project, board.id);
  const boards = group.length ? group : [root];
  // Too many arrangements to try: in the maximum each supply's inverters as with every transformer that can be on it
  // (with the whole share at the board), in the minimum none. Both are on the safe side.
  const bounded = overLimit(project, boards);
  if (bounded && mode === 'min') return [];
  const supplies = bounded
    ? supplyReach(project, boards).flatMap((s) => (s.g ? transformersBySupply(s.boards, vRoot, mode, () => s.g) : []))
    : transformersBySupply(boards, vRoot, mode, supplyArrangement(project, boards, mode, vRoot));
  const zi = zMagnitude(zFault);
  const zRootAtBoard = mode === 'min'
    ? referredZ(project, mainSourceImpedance(project, root, undefined, 'min'), root.id, board.id)
    : referredZ(project, impedanceToBoard(project, root.id), root.id, board.id);
  const rDown = !bounded && zi > 0 ? Math.min(1, zMagnitude(zRootAtBoard) / zi) : 1;
  const out: { label: string; ka: number }[] = [];
  for (const { s, share } of inverterFeeds(project, supplies, vRoot, mode)) {
    const ka = mvInverterKa(s, vBoard);
    if (ka > 0) out.push({ label: s.name || s.id, ka: share * rDown * ka });
  }
  return out;
}

export function inverterShares(project: Project, board: Board, zFault: Impedance): { label: string; ka: number }[] {
  const out: { label: string; ka: number }[] = [];
  const units = memoized(project, 'unitFeeders', () => project.feeders.filter(feedsFault)); // one scan per project, not per board
  if (!units.length) return mvInverterShares(project, board, zFault);
  const chain = (b: Board): string[] => { const ids = [b.id]; for (let x = b; x.upstreamId && !ids.includes(x.upstreamId); ) { const up = boardOf(project, x.upstreamId); if (!up) break; ids.push(up.id); x = up; } return ids; };
  const mine = chain(board), zi = Math.hypot(zFault.r, zFault.x);
  for (const f of units) {
    if (windMachine(f) || !invertersOn(project, f.boardId)) continue;
    const jb = boardOf(project, f.boardId);
    if (!jb) continue;
    const c = inverterContribution(project, f, inIsland(project, jb));
    if (!c) continue;
    const common = chain(jb).find((id) => mine.includes(id));
    let factor = 0;
    if (common) { const zc = impedanceToBoard(project, common); factor = zi > 0 ? Math.min(1, Math.hypot(zc.r, zc.x) / zi) : 1; }
    else if (parallelGroup(project, board.id).some((g) => g.id === rootBoardOf(project, jb).id)) factor = 1; // joined by a closed coupler: the unit feeds the same busbar
    if (factor > 0) out.push({ label: genLabel(c.kind, f.id), ka: factor * c.ka });
  }
  if (project.mvSources?.length) out.push(...mvInverterShares(project, board, zFault));
  return out;
}

/** The supply of a first board that is not running (an island): an open circuit, so only the sources on the boards feed the fault. */
export const OPEN_SUPPLY_Z: Impedance = { r: 1e9, x: 0 };
/** Whether any board has such a source (none: the fault levels are the supply path alone, as before). */
const hasLocalSources = (project: Project): boolean =>
  memoized(project, 'localSources', () => project.boards.some((b) => b.standby?.parallel && positiveNum(b.standby.kva)) || (motorsRun(project) && project.feeders.some((f) => isMotor(f) && starterOf(f) !== 'VFD')) || project.feeders.some((f) => windMachine(f) && invertersOn(project, f.boardId)));

/** The supply path alone to a board's busbar (no source at or below the board itself). */
const supplyPathZ = (project: Project, board: Board, seen: Set<string>): Impedance => memoized(project, `zSupply:${board.id}`, () => impedanceToBoardOf(project, board, seen));

/** An impedance seen from the busbar of board `to`, given at the busbar of board `from`: scaled by the square of the voltage ratio
 * (an ideal transformer between them). Unchanged when both boards are at one voltage, which is every project without board voltages. */
export const referredZ = (project: Pick<Project, 'voltageV' | 'boards'>, z: Impedance, from: string, to: string): Impedance => {
  const k = boardVoltageV(project, to) / boardVoltageV(project, from);
  return k === 1 ? z : { r: z.r * k * k, x: z.x * k * k };
};

/** A circuit's own cable or busduct, without any busway above its tap-off. */
const ownCable = (project: Project, f: Feeder): Impedance => busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f));

const boardCable = (project: Project, f: Feeder): Impedance => {
  const c = ownCable(project, f), tap = f.feedsBoardId ? buswayTapOf(project, f.feedsBoardId) : undefined;
  return tap ? addZ(c, tap.zMax) : c; // a board on a busbar riser: the busway up to its tap-off too
};

/** The neutral return of a line-to-neutral fault, from a board's busbar back to the star point that feeds it (ohms at the board's
 * voltage): the neutral of every incomer above the board, with any busway up to its tap-off, and of a first board's incoming cable.
 * It ends at an in-line transformer, whose secondary has its own star point. The project holds no neutral size, so the neutral is
 * taken as the phase conductor; a reduced neutral gives a lower fault still. `min`: conductors at 80 °C (R20 × 1.24). */
export function upstreamNeutralZ(project: Project, boardId: string, mode: 'max' | 'min'): Impedance {
  return memoized(project, `zNeutral:${mode}:${boardId}`, () => {
    const hot = mode === 'min' ? K_THETA_MIN : 1, seen = new Set<string>();
    let z: Impedance = { r: 0, x: 0 };
    for (let b = boardOf(project, boardId); b && !seen.has(b.id); b = b.upstreamId ? boardOf(project, b.upstreamId) : undefined) {
      seen.add(b.id);
      const f = b.upstreamId ? findIncomer(project, b) : supplyIncomerFeeder(b);
      if (!f) break;
      const c = busductZ(f, mode), tap = b.upstreamId ? buswayTapOf(project, b.id) : undefined;
      const cable = c ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), b.upstreamId ? feederFamily(project, f) : undefined);
      z = addZ(z, c ? cable : { r: cable.r * hot, x: cable.x });
      if (tap) z = addZ(z, mode === 'min' ? tap.zMin : tap.zMax);
      if (f.inlineTx) break;
    }
    return z;
  });
}

/** The neutral return above a circuit's own cable for a fault on it: nothing for a three-phase circuit, or behind the circuit's own
 * in-line transformer (its secondary star point is the return). A circuit from a busbar riser: the busway up to its tap-off too. */
export const circuitNeutralZ = (project: Project, f: Feeder, mode: 'max' | 'min'): Impedance => {
  if (f.cores >= 3 || f.inlineTx) return { r: 0, x: 0 };
  const z = upstreamNeutralZ(project, f.boardId, mode), tap = f.feedsBoardId ? buswayTapOf(project, f.feedsBoardId) : undefined;
  return tap ? addZ(z, mode === 'min' ? tap.zMin : tap.zMax) : z;
};

/** The in-line transformer on a feeder between two boards (kVA and Z % typed), as an impedance at the secondary voltage (the fed
 * board's), the same default X/R as a main transformer. Undefined for a feeder without one. */
export function inlineTxImpedance(project: Pick<Project, 'voltageV' | 'boards'>, feeder: Feeder | undefined, boardId: string, mode: 'max' | 'min' = 'max'): Impedance | undefined {
  const t = feeder?.inlineTx;
  return t?.sourceKva && t.sourceImpedancePct ? transformerZ(t.sourceKva, t.sourceImpedancePct, boardVoltageV(project, boardId), t.sourceXr, t.sourcePkKw, mode) : undefined;
}

/** The impedance `d` at a board below a feeder, seen from the board above: the cable (and the in-line transformer when there is one,
 * both on the secondary side) in series with `d`, all referred by the square of the voltage ratio. */
const viaFeeder = (project: Project, f: Feeder, child: Board, d: Impedance): Impedance =>
  f.inlineTx
    ? referredZ(project, addZ(d, addZ(boardCable(project, f), inlineTxImpedance(project, f, child.id) ?? { r: 0, x: 0 })), child.id, f.boardId)
    : addZ(boardCable(project, f), referredZ(project, d, child.id, f.boardId));

/** The sources at a board and on every board below it, as one impedance seen from its busbar: its own sources in
 * parallel with each sub-board's (behind that board's incoming cable). Undefined when there are none. */
function downSourcesZ(project: Project, board: Board, seen: Set<string>): Impedance | undefined {
  if (seen.has(board.id)) return undefined;
  seen.add(board.id);
  return memoized(project, `zDown:${board.id}`, () => {
    const branches = localSources(project, board).map((s) => s.z);
    for (const f of feedersOn(project, board.id)) {
      const child = f.feedsBoardId ? boardOf(project, f.feedsBoardId) : undefined;
      const d = child && child.upstreamId === board.id ? downSourcesZ(project, child, seen) : undefined;
      if (d) branches.push(viaFeeder(project, f, child!, d));
    }
    return branches.length ? parallelZ(branches) : undefined;
  });
}

/** A fault on the cable of circuit `f` splits the network there. `near`: the board the circuit leaves, without what lies beyond the
 * circuit (the supply, the board's other sources and its other sub-boards). `far`: what lies beyond it, at the far end of the cable
 * (the sources at and below the board it feeds, behind any busway tap-off, or the motor or wind machine on the circuit itself).
 * `far` is undefined when nothing beyond the circuit feeds a fault; `near` is then the board's own `impedanceToBoard`. */
export function cableFaultSides(project: Project, f: Feeder): { near: Impedance; far?: Impedance; farBranches?: FaultBranch[] } {
  const board = boardOf(project, f.boardId);
  if (!board) return { near: PLACEHOLDER_SOURCE_Z };
  const whole = { near: impedanceToBoard(project, board.id) };
  if (!hasLocalSources(project) || f.inlineTx) return whole;
  const locals = localSources(project, board);
  const child = f.feedsBoardId ? boardOf(project, f.feedsBoardId) : undefined;
  const below = child && child.upstreamId === board.id ? downSourcesZ(project, child, new Set([board.id])) : undefined;
  const tap = child ? buswayTapOf(project, child.id) : undefined;
  const farBranches: FaultBranch[] = locals.filter((s) => s.feederId === f.id && s.own).map((s) => ({ label: s.label, kind: s.kind === 'motor' ? 'motors' : 'generator', z: s.own! }));
  if (below) { const d = referredZ(project, below, child!.id, board.id); farBranches.push({ label: `from ${child!.id}`, kind: 'below', z: tap ? addZ(tap.zMax, d) : d }); }
  if (!farBranches.length) return whole;
  const far = farBranches.map((b) => b.z);
  const near: Impedance[] = [supplyPathZ(project, board, new Set([board.id])), ...locals.filter((s) => s.feederId !== f.id).map((s) => s.z)];
  for (const g of feedersOn(project, board.id)) {
    if (g.id === f.id) continue;
    const c = g.feedsBoardId ? boardOf(project, g.feedsBoardId) : undefined;
    const d = c && c.upstreamId === board.id ? downSourcesZ(project, c, new Set([board.id])) : undefined;
    if (d) near.push(viaFeeder(project, g, c!, d));
  }
  return { near: parallelZ(near), far: parallelZ(far), farBranches };
}

/** One of the parallel branches that meet at a board's busbar in a fault: the supply path, a generator in parallel, the running
 * motors (all as one), or the sources below the board through their cable. Their parallel combination is `impedanceToBoard`. */
export interface FaultBranch { label: string; kind: 'supply' | 'generator' | 'motors' | 'below'; z: Impedance }

/** The branches that feed a fault on a board's busbar, mirroring `impedanceToBoard` / `downSourcesZ` (so their parallel is exactly it).
 * With `except`, a circuit with a fault on its cable: what feeds in beyond that circuit is left out (the near side of `cableFaultSides`). */
export function faultBranches(project: Project, boardId: string, except?: string): FaultBranch[] {
  const board = boardOf(project, boardId);
  if (!board) return [];
  const incomer = board.upstreamId ? findIncomer(project, board) : undefined;
  const supplyZ = supplyPathZ(project, board, new Set([boardId]));
  const out: FaultBranch[] = [{ label: board.upstreamId ? `through ${incomer?.id ?? board.upstreamId}` : txTag(project, board.id) ?? 'Source', kind: 'supply', z: supplyZ }];
  if (board.supplyOff || supplyZ.r >= OPEN_SUPPLY_Z.r / 2) out.pop(); // an island: no supply branch
  if (!hasLocalSources(project)) return out;
  const locals = localSources(project, board).filter((s) => !except || s.feederId !== except), motors = locals.filter((s) => s.kind === 'motor');
  for (const g of locals) if (g.kind === 'generator') out.push({ label: 'Generator', kind: 'generator', z: g.z });
  for (const g of locals) if (g.kind === 'wind') out.push({ label: g.label, kind: 'generator', z: g.z });
  if (motors.length) out.push({ label: 'motors', kind: 'motors', z: motors.length > 1 ? parallelZ(motors.map((s) => s.z)) : motors[0].z });
  const seen = new Set([board.id]);
  for (const f of feedersOn(project, board.id)) {
    if (f.id === except) continue;
    const child = f.feedsBoardId ? boardOf(project, f.feedsBoardId) : undefined;
    const d = child && child.upstreamId === board.id ? downSourcesZ(project, child, seen) : undefined;
    if (d) out.push({ label: `from ${child!.id}`, kind: 'below', z: viaFeeder(project, f, child!, d) });
  }
  return out;
}

/** True when the fault level at a board rests on the placeholder source: the first board at the top of its supply
 * chain has neither transformer data nor a supply fault level (or the chain is broken). Its fault-level checks
 * are then not verified. */
export function sourceAssumed(project: Project, boardId: string): boolean {
  return memoized(project, `srcAssumed:${boardId}`, () => {
    const seen = new Set<string>();
    for (let b = boardOf(project, boardId); b && !seen.has(b.id); b = b.upstreamId ? boardOf(project, b.upstreamId) : undefined) {
      seen.add(b.id);
      if (!b.upstreamId) return !(b.sourceKva && b.sourceImpedancePct) && supplySourceLevel(project, b).basis === 'assumed';
    }
    return true;
  });
}

/** Main boards joined to this one by closed bus couplers (transformers in
 * parallel), this one first. Only main boards with transformer data take part;
 * a board without closed ties is alone. */
export function parallelGroup(project: Project, boardId: string): Board[] {
  const fed = (id: string) => project.boards.find((b) => b.id === id && !b.upstreamId && b.sourceKva && b.sourceImpedancePct);
  const first = fed(boardId);
  if (!first) return [];
  const group = [first];
  for (let i = 0; i < group.length; i++) {
    for (const t of project.ties ?? []) {
      if (!t.closed || (t.a !== group[i].id && t.b !== group[i].id)) continue;
      const other = fed(t.a === group[i].id ? t.b : t.a);
      if (other && !group.includes(other)) group.push(other);
    }
  }
  return group;
}

/** Source impedance of transformers in parallel: 1 / Σ (1 / Zi), as phasors. */
export function parallelZ(zs: Impedance[]): Impedance {
  let g = 0, b = 0;
  for (const z of zs) { const m = z.r * z.r + z.x * z.x; g += z.r / m; b -= z.x / m; }
  const m = g * g + b * b;
  return { r: g / m, x: -b / m };
}

function impedanceToBoardOf(project: Project, board: Board, seen: Set<string>): Impedance {
  if (!board.upstreamId) {
    if (board.supplyOff) return OPEN_SUPPLY_Z;
    // No transformer: a supply with a stated fault level (authority, or a neighbouring building's main board).
    if (!board.sourceKva || !board.sourceImpedancePct) {
      // An assumed level is the placeholder source at the supply point: the typed incoming cable still counts.
      const zs = supplySourceLevel(project, board).z;
      const cable = supplyIncomerFeeder(board); // the incoming cable from the supply point to this board
      return cable ? addZ(zs, cableImpedance(cable.cableCsaMm2, cable.lengthM, runsOf(cable))) : zs;
    }
    // A closed coupler joins the busbars: every transformer on them feeds a fault (couplers taken as 0 Ω),
    // each behind its MV network impedance when the grid fault level is given.
    return mainSourceImpedance(project, board);
  }

  const incomer = findIncomer(project, board);
  const tap = buswayTapOf(project, board.id); // a board on a busbar riser: the busway up to its tap-off, then its cable
  const cableZ0 = incomer ? busductZ(incomer, 'max') ?? cableImpedance(incomer.cableCsaMm2, incomer.lengthM, runsOf(incomer), feederFamily(project, incomer)) : { r: 0, x: 0 };
  const cableZ = tap ? addZ(cableZ0, tap.zMax) : cableZ0;
  const incomerZ = incomer?.inlineTx ? addZ(cableZ, inlineTxImpedance(project, incomer, board.id) ?? { r: 0, x: 0 }) : cableZ; // the in-line transformer, then the cable, at this board's voltage
  if (!hasLocalSources(project)) return addZ(referredZ(project, impedanceToBoard(project, board.upstreamId!, seen), board.upstreamId!, board.id), incomerZ);
  // With sources on the boards: what feeds this board from above is the parent's own supply path in parallel
  // with the parent's sources and its other sub-boards' — not this board's own branch, which is added once, below.
  const parent = boardOf(project, board.upstreamId!);
  if (!parent || seen.has(parent.id)) return addZ(referredZ(project, PLACEHOLDER_SOURCE_Z, parent?.id ?? board.upstreamId!, board.id), incomerZ);
  seen.add(parent.id);
  const above = memoized(project, `zAbove:${board.id}`, () => {
    const branches = [supplyPathZ(project, parent, seen), ...localSources(project, parent).map((s) => s.z)];
    for (const f of feedersOn(project, parent.id)) {
      const sib = f.feedsBoardId && f.feedsBoardId !== board.id ? boardOf(project, f.feedsBoardId) : undefined;
      const d = sib && sib.upstreamId === parent.id ? downSourcesZ(project, sib, new Set([board.id])) : undefined;
      if (d) branches.push(viaFeeder(project, f, sib!, d));
    }
    return branches.length > 1 ? parallelZ(branches) : branches[0];
  });
  return addZ(referredZ(project, above, parent.id, board.id), incomerZ);
}

/** Maximum voltage factor for LV short-circuit currents, IEC 60909-0
 * Table 1: 1.05 for LV systems with a +6 % voltage tolerance (1.10 applies
 * to systems with +10 %). */
export const C_MAX = 1.05;

/** Minimum voltage factor for LV fault calculations (IEC 60909): the
 * lowest fault current is what decides whether the breaker trips in time. */
export const C_MIN = 0.95;

/** Prospective symmetrical initial short-circuit current Ik″ (kA rms) for a
 * given source-to-fault impedance: c · U ÷ (√3 · |Z|), with c = C_MAX. The
 * upstream (MV) network is infinite unless a grid source gives its fault level
 * (then its impedance is part of Z, see gridImpedance) and the transformer correction
 * factor KT is not applied — a simplified method based on IEC 60909-0, not a
 * full study. For a line-to-neutral fault pass the loop impedance (the result
 * is then c · U0 ÷ |Z|). */
export function faultCurrentKA(z: Impedance, systemVoltageV: number, c = C_MAX): number {
  const zm = zMagnitude(z);
  if (zm <= 0) return Infinity;
  return (c * systemVoltageV) / (SQRT3 * zm) / 1000;
}

export type Status = 'ok' | 'warn' | 'bad';

/** Peak factor κ of IEC 60909-0 eq. (55): 1.02 + 0.98 · e^(−3R/X); a purely resistive path gives 1.02. */
export const peakFactor = (r: number, x: number): number => 1.02 + 0.98 * (x > 0 ? Math.exp((-3 * r) / x) : 0);

/** Iz for display: whole amps, or '—' when there is no rating for the installation method. */
export const izText = (iz: number) => fmtFixed(iz, 1);

export interface FeederResult {
  feeder: Feeder;
  ib: number; // design current (the cable's)
  /** Behind an in-line transformer only (absent otherwise, where the breaker carries Ib): the breaker is on the primary side,
   * so its load current is Ib × Vs / Vp, with Vs / Vp as `breakerRatio`. */
  breakerIb?: number;
  breakerRatio?: number;
  ampacity: number; // Iz, derated cable rating
  /** Grouping factor from the cable tray the cable runs on (worst route). */
  tray?: { factor: number; route: string };
  /** How Iz was found: installation method, tabulated rating, factors; `missing` when there is no rating. */
  rating: RatingBasis;
  loadingPct: number; // Ib as % of breaker In
  vdPct: number; // this feeder's own cable run
  vdUpstreamPct: number; // source to this feeder's supply board
  vdTotalPct: number; // source to end of this feeder — compared with the limit
  vdStatus: Status;
  ampacityStatus: 'ok' | 'bad'; // Iz ≥ Ib
  /** Overload protection per IEC 60364-4-43: Ib ≤ In ≤ Iz. */
  protectionStatus: 'ok' | 'bad';
  /** Prospective fault at the breaker's own terminals (the supply board's
   * busbar) — the fault the breaker must be able to interrupt. */
  breakerFaultKA: number;
  /** Prospective fault at the far end of the cable (lower value; relevant
   * for minimum-fault / disconnection-time checks). 3-phase fault for
   * 3/4-core circuits, line-to-neutral for 2-core circuits. */
  endFaultKA: number;
  /** Breaker breaking capacity Icu ≥ fault at its terminals; 'warn' (not verified) when the fault level is assumed. */
  icuStatus: Status;
  /** Peak current ip = κ · √2 · Ik″ at the breaker's terminals and the making capacity check Icm ≥ ip (IEC 60947-2),
   * only when Icm is typed. */
  making?: { ipKa: number; status: Status };
  /** Motor circuits: the starting current against the breaker's magnetic trip. */
  motorTrip?: MotorTripCheck;
  /** The source behind this board has no transformer data or supply fault level: the fault levels are placeholders. */
  faultAssumed?: true;
  /** The authority's cable / breaker limits (DEWA Table 3, DB feeder minimum); absent when none apply. */
  limits?: LimitCheck;
  /** The cable length is negative or blank: the drop and end fault are not calculated and the circuit fails. */
  lengthMissing?: true;
  status: Status;
}

export function evaluateFeeder(project: Project, feeder: Feeder): FeederResult {
  // Within a run, each feeder is evaluated once (discrimination reuses it); only for this exact feeder object.
  const ix = networkOf(project);
  if (!ix) return evaluateFeederOf(project, feeder);
  const hit = ix.memo.get(`feeder:${feeder.id}`) as { feeder: Feeder; r: FeederResult } | undefined;
  if (hit?.feeder === feeder) return hit.r;
  const r = evaluateFeederOf(project, feeder);
  ix.memo.set(`feeder:${feeder.id}`, { feeder, r });
  return r;
}

function evaluateFeederOf(project: Project, feeder: Feeder): FeederResult {
  const ib = designCurrentA(feeder, project);
  const tray = trayFactorOf(project, feeder);
  const rating = feederRating(project, feeder);
  const ampacity = rating.iz;
  const breakerRatio = breakerSideRatio(project, feeder);
  const breakerIb = ib * breakerRatio; // the breaker sits on the primary side of an in-line transformer
  const loadingPct = (breakerIb / feeder.breakerRatingA) * 100;

  const vdPct = voltageDropPct(feeder, project) + (feeder.inlineTx ? inlineTxDropPct(project, feeder) : 0);
  const vdUpstreamPct = feederStartVdPct(project, feeder);
  const vdTotalPct = vdUpstreamPct + vdPct;

  const zBoard = feederStartZ(project, feeder);
  const vBoard = boardVoltageV(project, feeder.boardId);
  const breakerUnits = faultWithUnits(project, feeder.boardId, zBoard, vBoard), breakerFaultKA = breakerUnits.ikKa;
  // Single-phase circuits: the fault at the far end is line-to-neutral, so it flows through the phase and
  // neutral conductors of this cable (2 × cable Z) and of every incomer above it (upstreamNeutralZ).
  const zCable = ownCable(project, feeder); // zBoard already has the busway up to the tap-off
  const loop = feeder.cores >= 3 ? 1 : 2;
  const zNeutral = circuitNeutralZ(project, feeder, 'max');
  // Behind an in-line transformer the cable end is on the secondary side: that fault, referred to the breaker's side (× Vs / Vp).
  const endFaultKA = feeder.inlineTx && feeder.feedsBoardId
    ? faultWithUnits(project, feeder.feedsBoardId, addZ(impedanceToBoard(project, feeder.feedsBoardId), { r: zCable.r * (loop - 1), x: zCable.x * (loop - 1) }), boardVoltageV(project, feeder.feedsBoardId)).ikKa * breakerRatio
    : faultWithUnits(project, feeder.boardId, addZ(addZ(zBoard, zNeutral), { r: zCable.r * loop, x: zCable.x * loop }), vBoard).ikKa;

  // No drop (this cable's or an incomer's length is missing): it cannot be shown to meet the limit.
  const vdStatus: Status = !Number.isFinite(vdTotalPct) || vdTotalPct > project.vdLimitPct ? 'bad' : vdTotalPct > project.vdLimitPct * 0.85 ? 'warn' : 'ok';
  const ampacityStatus = ampacity >= ib ? 'ok' : 'bad';
  const protectionStatus = breakerIb <= feeder.breakerRatingA && feeder.breakerRatingA / breakerRatio <= ampacity ? 'ok' : 'bad'; // In referred to the cable's side
  const faultAssumed = sourceAssumed(project, feeder.boardId);
  const icuStatus: Status = faultAssumed ? 'warn' : feeder.breakerIcuKa >= breakerFaultKA ? 'ok' : 'bad';
  const icm = feeder.breakerIcmKa !== undefined && feeder.breakerIcmKa > 0 ? feeder.breakerIcmKa : undefined;
  const making = icm !== undefined ? ((ipKa: number) => ({ ipKa, status: (faultAssumed ? 'warn' : icm >= ipKa ? 'ok' : 'bad') as Status }))(peakFactor(zBoard.r, zBoard.x) * Math.SQRT2 * breakerUnits.ikV + Math.SQRT2 * breakerUnits.sumKa) : undefined;
  const loadingStatus: Status = loadingPct > 100 ? 'bad' : loadingPct > 85 ? 'warn' : 'ok';

  const limits = checkLimits(project, feeder, ib, runsOf(feeder));
  const motorTrip = motorTripCheck(project, feeder);
  const statuses: Status[] = [vdStatus, ampacityStatus, protectionStatus, icuStatus, making?.status ?? 'ok', loadingStatus, limits?.status ?? 'ok', motorTrip?.status ?? 'ok'];
  const status: Status = statuses.includes('bad') ? 'bad' : statuses.includes('warn') ? 'warn' : 'ok';

  return {
    feeder, ib, ...(breakerRatio !== 1 && { breakerIb, breakerRatio }), ampacity, tray, rating, loadingPct, vdPct, vdUpstreamPct, vdTotalPct, vdStatus,
    ampacityStatus, protectionStatus, breakerFaultKA, endFaultKA, icuStatus, ...(making && { making }), ...(faultAssumed && { faultAssumed }), ...(limits && { limits }), ...(motorTrip && { motorTrip }), ...(lengthMissing(feeder) && { lengthMissing: true as const }), status
  };
}

export function evaluateProject(project: Project): FeederResult[] {
  return withNetwork(project, () => project.feeders.map((f) => evaluateFeeder(project, f)));
}
