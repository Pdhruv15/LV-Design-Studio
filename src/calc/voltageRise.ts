import { getCable } from './cableTable';
import { feederVoltageV, boardVoltageV } from './boardVoltage';
import { feederFamily } from './cableFamily';
import { busductPerKm } from './busduct';
import { BUSWAY_R_OPERATING_FACTOR, riserVoltageV, sizeRiser, type BusRiser } from './busbar';
import { buswayTapOf } from './busway';
import { cableLengthM, inlineTxUrUx, rOperatingOhmPerKm, runsOf, upstreamVoltageDropPct } from './electrical';
import { subtree } from './pfc';
import { boardsInSupplyOrder } from './summary';
import { worstFinalCircuits } from './voltageDrop';
import { lvSupplied, supplyIncomerFeeder, type Feeder, type Project } from '../types';

const SQRT3 = Math.sqrt(3);

/** Light load of the rise case, % of full load, when the project does not set one. */
export const DEFAULT_RISE_LIGHT_LOAD_PCT = 10;

/** The light load of the rise case, % of full load: the project's own (0 = no load), else 10. */
export const riseLightLoadPct = (p: Pick<Project, 'vdRiseLightLoadPct'>): number => {
  const v = p.vdRiseLightLoadPct;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, 100) : DEFAULT_RISE_LIGHT_LOAD_PCT;
};

/** The first board that has no board above it and carries a rise limit (a free figure on its Source); else the first such board. */
export function riseLimitBoardId(p: Project): string | undefined {
  const firsts = boardsInSupplyOrder(p).filter((b) => !b.upstreamId);
  return (firsts.find((b) => riseLimitOf(b.riseLimitPct) !== undefined) ?? firsts[0])?.id;
}
const riseLimitOf = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);

/** The rise limit (%) typed on the Source, or undefined when none is set (no default, no authority named). */
export const riseLimitPct = (p: Project): number | undefined => riseLimitOf(p.boards.find((b) => b.id === riseLimitBoardId(p))?.riseLimitPct);

/** One case. Every figure is signed the way the table prints it: a rise is positive, a drop negative (% of the nominal voltage,
 * from the transformer's LV terminals). */
export interface VdCase {
  /** Load as % of full (demand factors). */
  loadPct: number;
  /** Signed figure at each board's busbar, by board id. */
  boardPct: Record<string, number>;
  /** The most extreme figure of the case (the largest rise, or the largest drop) and where it is: a board, or a circuit. */
  worstPct: number;
  worstAt: string;
}

export interface VdCases {
  /** The board whose figures the table shows in its own column: the one with the largest rise. */
  boardId: string;
  drop: VdCase;
  rise: VdCase;
  /** Signed rise at each generation circuit's terminals, by circuit id. */
  terminalPct: Record<string, number>;
  /** The drop limit (the project's limit, %). */
  dropLimitPct: number;
  dropOk: boolean;
  /** The rise limit from the Source; undefined = not set. */
  riseLimitPct?: number;
  /** Worst rise within the limit; undefined when no limit is set. */
  riseOk?: boolean;
  /** Ids of the generation circuits (PV, battery, wind). */
  generation: string[];
}

/** The project with every generation circuit off and the other circuits at `k` of their load. */
const withLoad = (p: Project, k: number): Project => ({ ...p, feeders: p.feeders.filter((f) => !f.generation).map((f) => (k === 1 ? f : { ...f, loadKw: f.loadKw * k })) });

/** Real and reactive power a generation circuit exports at full output: its connected kW, at its power factor (reactive power exported
 * too, the case that raises the voltage most). */
function exportOf(f: Feeder): { p: number; q: number } {
  const p = f.loadKw > 0 ? f.loadKw : 0;
  const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
  return { p, q: p * Math.tan(Math.acos(pf)) };
}

/** The drop (%) one cable gives for a flow of p kW and q kvar: (R·P + X·Q) ÷ U² per run, the R and X of `vdRow`.
 * 3-phase: against the line voltage; single-phase: phase and neutral (2 ×) against the phase voltage. NaN for a cable with no length. */
function cablePct(project: Project, cable: Feeder, p: number, q: number): number {
  const bd = busductPerKm(cable, 'op');
  const family = feederFamily(project, cable);
  const r = bd?.r ?? rOperatingOhmPerKm(cable.cableCsaMm2, project.vdTempC, family);
  const x = bd?.x ?? getCable(cable.cableCsaMm2, family).xOhmPerKm;
  const km = (bd ? cable.lengthM : cableLengthM(cable.lengthM)) / 1000;
  const u = cable.boardId ? feederVoltageV(project, cable) : boardVoltageV(project, cable.feedsBoardId ?? '');
  const ohmW = ((r * p + x * q) * 1000 * km) / (bd ? 1 : runsOf(cable));
  return cable.cores >= 3 ? (100 * ohmW) / (u * u) : (100 * 2 * ohmW) / ((u / SQRT3) ** 2);
}

/** The cable that feeds a board: the incomer from the board above, or the supply incomer of an LV-supplied first board. */
const feedCable = (p: Project, boardId: string): Feeder | undefined => {
  const b = p.boards.find((x) => x.id === boardId);
  if (!b) return undefined;
  if (b.upstreamId) return p.feeders.find((f) => f.boardId === b.upstreamId && f.feedsBoardId === b.id);
  return lvSupplied(b) ? supplyIncomerFeeder(b) : undefined;
};

const finite = (v: number) => Number.isFinite(v);

type Flow = { p: number; q: number };

/** The drop (%) the export takes off a busbar riser from its source board up to a board's tap-off: section by section,
 * (R·P + X·Q) ÷ U² as the riser's own drop, each section carrying the export of every board tapped at or beyond it on its run, up or down (no
 * diversity: generation at full output). 0 when the riser has no busway type or the board is not on it. */
function riserExportPct(project: Project, riser: BusRiser, boardId: string, exportBelow: (id: string) => Flow): number {
  const s = sizeRiser(project, riser);
  if (!s.type) return 0;
  const secs = s.sections;
  const last = new Map<string, number>(); // a board's tap-off: its last section
  secs.forEach((x, i) => { if (i > 0 && x.boardId) last.set(x.boardId, i); });
  const top = last.get(boardId);
  if (top === undefined) return 0;
  const at = secs.map((x, i): Flow => (x.boardId && last.get(x.boardId) === i ? exportBelow(x.boardId) : { p: 0, q: 0 }));
  const r = (s.type.rMohmPerM * BUSWAY_R_OPERATING_FACTOR) / 1000, xx = s.type.xMohmPerM / 1000, u = riserVoltageV(project, riser);
  let pct = 0;
  for (let i = 0; i <= top; i++) {
    if (i > 0 && secs[i].down !== secs[top].down) continue; // the other run is not on this board's path
    let p = 0, q = 0;
    for (let k = Math.max(i, 1); k < secs.length; k++) if (i === 0 || secs[k].down === secs[i].down) { p += at[k].p; q += at[k].q; } // the feed carries every tap-off
    pct += (100 * 1000 * secs[i].lengthM * (r * p + xx * q)) / (u * u);
  }
  return pct;
}

/** The drop (%) the export takes off an in-line transformer's regulation: (P·uR + Q·uX) ÷ Sn. */
function inlineTxExportPct(cable: Feeder, flow: Flow): number {
  const t = cable.inlineTx;
  if (!t?.sourceKva || !t.sourceImpedancePct) return 0;
  const { uR, uX } = inlineTxUrUx(t);
  return (flow.p * uR + flow.q * uX) / t.sourceKva;
}

/** The two cases of the Voltage drop tab when a PV, battery or wind circuit is drawn; undefined when none is.
 *
 * Drop: full load (demand factors), every generation circuit off: the figures of the voltage drop calculation, signed negative.
 * Rise: light load (`vdRiseLightLoadPct`, 10 % by default), every generation circuit at its full output. The signed drop to each
 * busbar is the drop of the light load (the same calculation) less, for each cable on the way, (R·P + X·Q) ÷ U² of what the
 * generation below it exports; the rise is its negative. A generation circuit's own cable counts too: its terminals are the
 * worst point of that circuit. A busbar riser on the path (from its source board to the tap-off, each section carrying the
 * export of every board tapped at or above it) and an in-line transformer ((P·uR + Q·uX) ÷ Sn) are corrected the same way. */
export function vdCases(project: Project): VdCases | undefined {
  const gens = project.feeders.filter((f) => f.generation);
  if (!gens.length) return undefined;
  const boards = boardsInSupplyOrder(project);

  const fullLoad = withLoad(project, 1);
  const dropPct = Object.fromEntries(boards.map((b) => [b.id, -upstreamVoltageDropPct(fullLoad, b.id)]));
  let dropWorst = { pct: 0, at: boards[0]?.id ?? '' };
  const consider = (w: { pct: number; at: string }, pct: number, at: string, lowest: boolean) => (finite(pct) && (lowest ? pct < w.pct : pct > w.pct) ? { pct, at } : w);
  for (const b of boards) dropWorst = consider(dropWorst, dropPct[b.id], b.id, true);
  for (const r of worstFinalCircuits(fullLoad)) dropWorst = consider(dropWorst, -r.totalPct, r.feeder.id, true);

  const k = riseLightLoadPct(project) / 100;
  const light = withLoad(project, k);
  const exp = new Map<string, { p: number; q: number }>();
  for (const b of boards) {
    const own = gens.filter((f) => f.boardId === b.id).map(exportOf);
    exp.set(b.id, { p: own.reduce((s, e) => s + e.p, 0), q: own.reduce((s, e) => s + e.q, 0) });
  }
  const belowOf = (boardId: string) => {
    let p = 0, q = 0;
    for (const id of subtree(project, boardId)) { const e = exp.get(id); if (e) { p += e.p; q += e.q; } }
    return { p, q };
  };
  const risePct: Record<string, number> = {};
  for (const b of boards) {
    let pct = -upstreamVoltageDropPct(light, b.id);
    const seen = new Set<string>();
    for (let a: string | undefined = b.id; a && !seen.has(a); a = project.boards.find((x) => x.id === a)?.upstreamId) {
      seen.add(a);
      const cable = feedCable(project, a);
      const flow = belowOf(a);
      if (cable && (flow.p || flow.q)) {
        const c = cablePct(project, cable, flow.p, flow.q); if (finite(c)) pct += c;
        pct += inlineTxExportPct(cable, flow);
      }
      const tap = buswayTapOf(project, a);
      if (tap) { const c = riserExportPct(project, tap.riser, a, belowOf); if (finite(c)) pct += c; }
    }
    risePct[b.id] = pct;
  }
  const terminalPct: Record<string, number> = {};
  let riseWorst = { pct: -Infinity, at: boards[0]?.id ?? '' };
  for (const b of boards) riseWorst = consider(riseWorst, risePct[b.id], b.id, false);
  for (const f of gens) {
    const e = exportOf(f), c = cablePct(project, f, e.p, e.q);
    const pct = (risePct[f.boardId] ?? 0) + (finite(c) ? c : 0);
    terminalPct[f.id] = pct;
    riseWorst = consider(riseWorst, pct, f.id, false);
  }
  if (!finite(riseWorst.pct)) riseWorst = { pct: 0, at: riseWorst.at };

  const column = boards.reduce((m, b) => (finite(risePct[b.id]) && risePct[b.id] > risePct[m.id] ? b : m), boards[0]);
  const limit = riseLimitPct(project);
  return {
    boardId: column?.id ?? '',
    drop: { loadPct: 100, boardPct: dropPct, worstPct: dropWorst.pct, worstAt: dropWorst.at },
    rise: { loadPct: riseLightLoadPct(project), boardPct: risePct, worstPct: riseWorst.pct, worstAt: riseWorst.at },
    terminalPct,
    dropLimitPct: project.vdLimitPct,
    dropOk: -dropWorst.pct <= project.vdLimitPct,
    riseLimitPct: limit,
    riseOk: limit === undefined ? undefined : riseWorst.pct <= limit,
    generation: gens.map((f) => f.id)
  };
}

/** A figure the way the table prints it: "+0.31" for a rise, "−0.64" for a drop (a real minus sign), two decimals. */
export const signedPct = (v: number): string => (!Number.isFinite(v) ? '—' : v < 0 ? `−${(-v).toFixed(2)}` : `+${v.toFixed(2)}`);
