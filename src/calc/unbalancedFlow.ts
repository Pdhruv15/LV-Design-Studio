import { runningKw } from './circuitDuty';
import { lvSupplied, supplyIncomerFeeder, type Board, type Feeder, type Project } from '../types';
import { boardDiversity, withNetwork } from './network';
import { riserShare } from './riserShare';
import { supplyPhaseOf } from './boardPhases';
import { boardVoltageV } from './boardVoltage';
import { tapBoostPct } from './transformerVoltage';
import { boardPhasePQ } from './loadSchedule';
import { boardsInSupplyOrder } from './summary';
import { getCable } from './cableTable';
import { feederFamily } from './cableFamily';
import { busductZ } from './busduct';
import { feederRating, lengthMissing, rOperatingOhmPerKm, runsOf, supplyVdUsedPct, transformerZ, validPowerFactor, validVoltageV, type Status } from './electrical';

/** Unbalanced (per-phase) load flow: a backward / forward sweep on the radial
 * network, phase by phase with the neutral conductor. Basis and limits:
 * - each board's demand per phase (boardPhasePQ: single-phase circuits on their
 *   phase, 3-phase loads spread evenly) taken at constant power at that
 *   board's own phase-to-neutral voltage; the feeders below it add the current they
 *   really take (losses and lower voltage included), times the board's diversity;
 *   generation circuits (PV, battery, wind) left out: full load, generation off,
 *   as the balanced voltage-drop study;
 * - source: the transformer (Dyn, Z0 ≈ Z1) as its own impedance in each phase,
 *   neutral earthed at the main board (TN-S), MV network infinite; or the LV supply
 *   at nominal voltage less the drop used upstream, through its incoming cable;
 * - each board at its own nominal voltage; an in-line transformer by its ratio, tap
 *   and impedance, Dyn unless the vector group is a star, secondary neutral earthed;
 * - each incomer: phase and neutral conductors with the cable's R at the
 *   voltage-drop temperature and X per km, neutral the same size as the phase,
 *   runs in parallel; mutual coupling between conductors neglected;
 * - voltage drop for the limit from the main busbar, as the balanced study:
 *   (|U main| − |U|) ÷ U0 per phase, the worst phase reported (LV supply: from the
 *   nominal voltage). A value with missing data is never 'ok';
 * - voltage unbalance = negative ÷ positive sequence of the line voltages;
 * - a board on a single-phase incomer has everything on that one phase; when the phase
 *   is not known, it is worked on each phase in turn and the worst is reported, and
 *   the boards above it see its load spread evenly;
 * - fundamental only: triplen harmonics add to the neutral and are not included. */

export const VOLTAGE_UNBALANCE_LIMIT_PCT = 2; // IEC 61000-2-2 compatibility level

type C = { re: number; im: number };
const c = (re: number, im = 0): C => ({ re, im });
const add = (a: C, b: C): C => c(a.re + b.re, a.im + b.im);
const sub = (a: C, b: C): C => c(a.re - b.re, a.im - b.im);
const mul = (a: C, b: C): C => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const div = (a: C, b: C): C => { const m = b.re * b.re + b.im * b.im; return c((a.re * b.re + a.im * b.im) / m, (a.im * b.re - a.re * b.im) / m); };
const conj = (a: C): C => c(a.re, -a.im);
const abs = (a: C) => Math.hypot(a.re, a.im);
const polar = (m: number, ang: number): C => c(m * Math.cos(ang), m * Math.sin(ang));

const PHASES = ['R', 'Y', 'B'] as const;
type Ph = (typeof PHASES)[number];
type Three = Record<Ph, C>;
const ANGLE: Record<Ph, number> = { R: 0, Y: (-2 * Math.PI) / 3, B: (2 * Math.PI) / 3 };
const A = polar(1, (2 * Math.PI) / 3); // the operator a = 1∠120°

export interface UnbalancedBoard {
  boardId: string;
  /** Phase-to-neutral voltage at the busbar (V), transformer drop included. */
  voltageV: Record<Ph, number>;
  /** Drop from the main busbar per phase (%), negative where the neutral shift raises a phase. */
  vdPct: Record<Ph, number>;
  worstPhase: Ph;
  /** Current in the incomer's (or transformer's) neutral, A. */
  neutralA: number;
  /** Neutral-to-earth voltage at the busbar, V. */
  neutralShiftV: number;
  unbalancePct: number;
  /** Incomer neutral above the cable's rating (neutral the size of the phase). */
  neutralIz?: number;
  status: Status;
}

export interface UnbalancedCircuit {
  feeder: Feeder;
  phase: Ph | 'RYB';
  /** Lowest phase-to-neutral voltage at the far end, V. */
  endV: number;
  /** Worst-phase drop from the main busbar to the far end (%). */
  vdPct: number;
  status: Status;
}

export interface UnbalancedFlow {
  boards: UnbalancedBoard[];
  circuits: UnbalancedCircuit[];
  iterations: number;
  converged: boolean;
  /** Boards with no source data or incomer: not in the flow. */
  notEnergised: string[];
}

const cableZ = (project: Project, f: Feeder): C => {
  if (lengthMissing(f)) return c(NaN, NaN); // no length: no voltage, rather than a wrong one
  const bz = busductZ(f, 'op');
  if (bz) return c(bz.r, bz.x);
  return c((rOperatingOhmPerKm(f.cableCsaMm2, project.vdTempC, feederFamily(project, f)) * f.lengthM) / 1000 / runsOf(f), (getCable(f.cableCsaMm2, feederFamily(project, f)).xOhmPerKm * f.lengthM) / 1000 / runsOf(f));
};

/** A drop that could not be worked out (missing data) is never a pass. */
const vdStatus = (pct: number, limit: number): Status => (!(pct <= limit + 1e-9) ? 'bad' : pct > limit * 0.85 ? 'warn' : 'ok');

const positive = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0;
/** The load of a circuit can be used: a load of 0 or more, and a power factor above 0 and up to 1 when it has one. */
const loadGiven = (f: Feeder): boolean => { const kw = runningKw(f); return kw === 0 || (Number.isFinite(kw) && kw > 0 && Number.isFinite(validPowerFactor(f.powerFactor))); };

/** An in-line transformer as the flow sees it: voltage ratio (secondary ÷ primary, tap included), impedance on the
 * secondary side, and whether the primary is a delta (Dyn, unless the vector group says star). */
interface InlineTx { k: number; z: C; delta: boolean }
function inlineTxOf(project: Project, f: Feeder): InlineTx | undefined {
  const t = f.inlineTx;
  if (!t || !f.feedsBoardId) return undefined;
  const us = boardVoltageV(project, f.feedsBoardId), k = (us / boardVoltageV(project, f.boardId)) * (1 + tapBoostPct(t) / 100);
  const given = positive(t.sourceKva) && positive(t.sourceImpedancePct);
  const z = given ? transformerZ(t.sourceKva!, t.sourceImpedancePct!, us, t.sourceXr, t.sourcePkKw, 'min') : { r: 0, x: 0 };
  return { k, z: c(z.r, z.x), delta: !/^y/i.test(t.vectorGroup ?? '') };
}
const scale = (a: C, k: number): C => c(a.re * k, a.im * k);
const each = (f: (ph: Ph) => C): Three => ({ R: f('R'), Y: f('Y'), B: f('B') });
const NEXT: Record<Ph, Ph> = { R: 'Y', Y: 'B', B: 'R' }, PREV: Record<Ph, Ph> = { R: 'B', Y: 'R', B: 'Y' };
/** No-load secondary phase voltages for the primary potentials `up` and the primary neutral `n`. */
const toSecondary = (t: InlineTx, up: Three, n: Three): Three => each((ph) => (t.delta ? scale(sub(up[ph], up[NEXT[ph]]), t.k / Math.sqrt(3)) : scale(sub(up[ph], n[ph]), t.k)));
/** Primary line currents for the secondary currents (the same power on both sides). */
const toPrimary = (t: InlineTx, i: Three): Three => each((ph) => (t.delta ? scale(sub(i[ph], i[PREV[ph]]), t.k / Math.sqrt(3)) : scale(i[ph], t.k)));

export function unbalancedFlow(project: Project, maxIterations = 50): UnbalancedFlow {
  return withNetwork(project, () => flow(project, maxIterations));
}

function flow(project: Project, maxIterations: number): UnbalancedFlow {
  const order = boardsInSupplyOrder(project);
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const u0Of = new Map(order.map((b) => [b.id, validVoltageV(boardVoltageV(project, b.id)) / Math.sqrt(3)]));
  const nominal = (u: number): Three => each((ph) => polar(u, ANGLE[ph]));
  const incomer = new Map<string, Feeder>();
  for (const f of project.feeders) if (f.feedsBoardId && byId.get(f.feedsBoardId)?.upstreamId === f.boardId && !incomer.has(f.feedsBoardId)) incomer.set(f.feedsBoardId, f);

  // Demand per phase (VA) of everything on and below each board.
  const noData = new Set(project.feeders.filter((f) => !f.feedsBoardId && !f.kvar && !f.generation && !loadGiven(f)).map((f) => f.boardId));
  const demand = new Map<string, Three>();
  for (const b of order) { const pq = boardPhasePQ(project, b.id, new Set(), false, true); demand.set(b.id, each((ph) => (noData.has(b.id) ? c(NaN, NaN) : c(pq[ph].p * 1000, pq[ph].q * 1000)))); }

  // Which boards the flow reaches, each with its root (main board): on its transformer, or on an LV supply.
  const root = new Map<string, Board>();
  const children = new Map<string, Board[]>();
  for (const b of order) {
    if (!b.upstreamId) { if ((positive(b.sourceKva) && positive(b.sourceImpedancePct)) || lvSupplied(b)) root.set(b.id, b); continue; }
    const r = root.get(b.upstreamId);
    if (r && incomer.has(b.id)) { root.set(b.id, r); children.set(b.upstreamId, [...(children.get(b.upstreamId) ?? []), b]); }
  }
  const live = order.filter((b) => root.has(b.id));

  // Boards on a single-phase supply, with their phase, or 'any' when it is not known: then R / Y / B are three separate cases.
  const single = new Map<string, Ph | 'any'>();
  for (const b of live) {
    const f = b.upstreamId ? incomer.get(b.id)! : undefined, above = f && !f.inlineTx ? single.get(b.upstreamId!) : undefined;
    const on = above ?? (f?.cores === 2 ? supplyPhaseOf(project, f) ?? 'any' : undefined);
    if (!on) continue;
    single.set(b.id, on);
    const d = demand.get(b.id)!, all = add(add(d.R, d.Y), d.B);
    demand.set(b.id, each((ph) => (on === 'any' || on === ph ? all : c(0))));
  }
  /** Its share on the phases of the board above. */
  const fromAbove = (b: Board, x: Three): Three => (single.get(b.id) === 'any' && single.get(b.upstreamId!) !== 'any' ? each((ph) => scale(x[ph], 1 / 3)) : x);

  // Each board's path from the point above it: source voltage (first boards), impedance, in-line transformer.
  const zOf = new Map<string, C>(), e0 = new Map<string, Three>(), tx = new Map<string, InlineTx>();
  for (const b of live) {
    const u0 = u0Of.get(b.id)!;
    if (b.upstreamId) {
      const f = incomer.get(b.id)!, t = inlineTxOf(project, f);
      zOf.set(b.id, cableZ(project, f));
      if (t) tx.set(b.id, t);
    } else if (lvSupplied(b)) {
      const f = supplyIncomerFeeder(b);
      if (f) incomer.set(b.id, f);
      zOf.set(b.id, f ? cableZ(project, f) : c(0));
      e0.set(b.id, nominal(u0 * (1 - supplyVdUsedPct(b) / 100)));
    } else {
      const zt = transformerZ(b.sourceKva!, b.sourceImpedancePct!, boardVoltageV(project, b.id), b.sourceXr, b.sourcePkKw, 'min');
      zOf.set(b.id, c(zt.r, zt.x));
      e0.set(b.id, nominal(u0));
    }
  }

  const ep = new Map<string, Three>(); // phase potentials to earth
  const en = new Map<string, Three>(); // neutral potential to earth (the same for the three phases, but for a board 'on any phase')
  const v = new Map<string, Three>(); // phase-to-neutral
  const cur = new Map<string, Three>(); // incomer (or transformer) phase currents
  for (const b of live) v.set(b.id, nominal(u0Of.get(b.id)!));
  const upward = [...live].reverse();

  let iterations = 0;
  const settled = new Map<string, boolean>(); // per first board: one overloaded supply does not spoil the others
  const done = () => live.every((b) => settled.get(root.get(b.id)!.id));
  while (iterations < maxIterations && !(iterations && done())) {
    iterations++;
    // Upward: the current of each board is that of its own loads plus the currents its outgoing feeders really take.
    for (const b of upward) {
      const s = demand.get(b.id)!, vb = v.get(b.id)!, factor = boardDiversity(project, b);
      const extra: Three = each(() => c(0));
      for (const ch of children.get(b.id) ?? []) {
        const t = tx.get(ch.id), own = fromAbove(ch, cur.get(ch.id)!), i = t ? toPrimary(t, own) : own, sc = fromAbove(ch, demand.get(ch.id)!), share = riserShare(project, incomer.get(ch.id)!);
        // Losses and the lower voltage below. A board below with no result (no cable length) counts at its demand.
        const more = each((ph) => sub(mul(vb[ph], conj(i[ph])), sc[ph]));
        if (PHASES.every((ph) => Number.isFinite(more[ph].re) && Number.isFinite(more[ph].im))) for (const ph of PHASES) extra[ph] = add(extra[ph], scale(more[ph], factor * share));
      }
      cur.set(b.id, each((ph) => conj(div(add(s[ph], extra[ph]), vb[ph]))));
    }
    const change = new Map<string, number>();
    for (const b of live) {
      const i = cur.get(b.id)!, vb = v.get(b.id)!, z = zOf.get(b.id)!, t = tx.get(b.id), r = root.get(b.id)!.id;
      const neutral = single.get(b.id) === 'any' ? each((ph) => mul(z, i[ph])) : each(() => mul(z, add(add(i.R, i.Y), i.B))); // neutral return current raises the star point
      let p: Three, n: Three;
      if (!b.upstreamId) {
        const e = e0.get(b.id)!;
        p = each((ph) => sub(e[ph], mul(z, i[ph])));
        n = lvSupplied(b) ? neutral : each(() => c(0));
      } else if (t) {
        // Behind an in-line transformer the star point is earthed again, so the neutral starts from zero.
        const e = toSecondary(t, ep.get(b.upstreamId)!, en.get(b.upstreamId)!), zt = add(z, t.z);
        p = each((ph) => sub(e[ph], mul(zt, i[ph])));
        n = neutral;
      } else {
        const up = ep.get(b.upstreamId)!;
        p = each((ph) => sub(up[ph], mul(z, i[ph])));
        const un = en.get(b.upstreamId)!;
        n = each((ph) => add(un[ph], neutral[ph]));
      }
      const next: Three = each((ph) => sub(p[ph], n[ph]));
      // A board with missing data has no voltage: it does not count as "not settled".
      const d = Math.max(...PHASES.map((ph) => abs(sub(next[ph], vb[ph])))) / u0Of.get(b.id)!;
      if (Number.isFinite(d)) change.set(r, Math.max(change.get(r) ?? 0, d));
      ep.set(b.id, p); en.set(b.id, n); v.set(b.id, next);
    }
    for (const b of live) if (!b.upstreamId) settled.set(b.id, change.has(b.id) && change.get(b.id)! < 1e-7);
  }
  const converged = done();
  /** Voltage the drop is measured from, per unit: the main busbar behind a transformer, the nominal voltage on an LV
   * supply (so the drop used upstream and the incoming cable count), as the balanced study. */
  const refPu = (boardId: string, ph: Ph): number => { const r = root.get(boardId)!; return lvSupplied(r) ? 1 : abs(v.get(r.id)![ph]) / u0Of.get(r.id)!; };
  const ok = (boardId: string) => !!settled.get(root.get(boardId)!.id);

  const limit = project.vdLimitPct;
  const boards = live.map((b): UnbalancedBoard => {
    const vb = v.get(b.id)!, i = cur.get(b.id)!, p = ep.get(b.id)!, u0 = u0Of.get(b.id)!;
    const voltageV = { R: abs(vb.R), Y: abs(vb.Y), B: abs(vb.B) };
    const vdPct = { R: 0, Y: 0, B: 0 };
    for (const ph of PHASES) vdPct[ph] = (refPu(b.id, ph) - voltageV[ph] / u0) * 100;
    const one = single.get(b.id);
    const worstPhase = one && one !== 'any' ? one : PHASES.reduce((w, ph) => (vdPct[ph] > vdPct[w] ? ph : w), 'R' as Ph);
    const neutralA = one === 'any' ? abs(i[worstPhase]) : abs(add(add(i.R, i.Y), i.B));
    // Sequence components of the phase potentials (the zero sequence drops out of the line voltages).
    const a2 = mul(A, A);
    const v1 = abs(add(add(p.R, mul(A, p.Y)), mul(a2, p.B)));
    const v2 = abs(add(add(p.R, mul(a2, p.Y)), mul(A, p.B)));
    const unbalancePct = v1 === 0 || one ? 0 : (v2 / v1) * 100;
    const inc = incomer.get(b.id);
    const iz = inc ? feederRating(project, inc).iz : undefined;
    const neutralIz = iz !== undefined && Number.isFinite(iz) && neutralA > iz + 1e-9 ? iz : undefined;
    const statuses: Status[] = [ok(b.id) ? vdStatus(vdPct[worstPhase], limit) : 'bad', unbalancePct > VOLTAGE_UNBALANCE_LIMIT_PCT + 1e-9 ? 'warn' : 'ok', neutralIz !== undefined ? 'bad' : 'ok'];
    return {
      boardId: b.id, voltageV, vdPct, worstPhase, neutralA, neutralShiftV: abs(en.get(b.id)![worstPhase]), unbalancePct, neutralIz,
      status: statuses.includes('bad') ? 'bad' : statuses.includes('warn') ? 'warn' : 'ok'
    };
  });

  const circuits: UnbalancedCircuit[] = [];
  for (const f of project.feeders) {
    if (f.feedsBoardId || f.kvar || f.generation || !root.has(f.boardId)) continue;
    const vb = v.get(f.boardId)!, u0 = u0Of.get(f.boardId)!;
    const drop = (e: { ph: Ph; u: number }) => (refPu(f.boardId, e.ph) - e.u / u0) * 100;
    const z = cableZ(project, f);
    const kw = loadGiven(f) ? runningKw(f) : NaN;
    const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
    const s = kw === 0 ? c(0) : c(kw * 1000, kw * 1000 * Math.tan(Math.acos(pf)));
    const ends: { ph: Ph; u: number }[] = [];
    let phase: Ph | 'RYB' = 'RYB';
    if (f.cores === 2) {
      // Phase + neutral loop. No phase set: taken on the lowest phase (the worst case).
      const board = single.get(f.boardId), own = board ?? (f.phase && f.phase !== 'RYB' ? f.phase : 'any');
      const on: readonly Ph[] = own === 'any' ? PHASES : [own];
      if (on.length === 1) phase = on[0];
      for (const ph of on) { const i = conj(div(s, vb[ph])); ends.push({ ph, u: abs(sub(vb[ph], mul(c(2 * z.re, 2 * z.im), i))) }); }
    } else {
      const third = c(s.re / 3, s.im / 3);
      for (const ph of PHASES) { const i = conj(div(third, vb[ph])); ends.push({ ph, u: abs(sub(vb[ph], mul(z, i))) }); }
    }
    const vdPct = Math.max(...ends.map(drop));
    circuits.push({ feeder: f, phase, endV: Math.min(...ends.map((e) => e.u)), vdPct, status: ok(f.boardId) ? vdStatus(vdPct, limit) : 'bad' });
  }

  return { boards, circuits, iterations, converged, notEnergised: order.filter((b) => !root.has(b.id)).map((b) => b.id) };
}
