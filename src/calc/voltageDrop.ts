import { cableView, dutyOf } from './circuitDuty';
import { cables, getCable, resolveCable } from './cableTable';
import { feederVoltageV } from './boardVoltage';
import { feederFamily } from './cableFamily';
import { rule } from '../database/catalog';
import { busductPerKm } from './busduct';
import { buswayTapOf } from './busway';
import { boardDemandKw, buswayVdPct, cableLengthM, designCurrentA, feederStartVdPct, incomerBasis, inlineTxDropPct, rOperatingOhmPerKm, runsOf, upstreamVoltageDropPct, validLoadKw, validPowerFactor, validVoltageV, type Status } from './electrical';
import { isScheduleCircuit, scheduleCircuits } from './loadSchedule';
import { boardsInSupplyOrder, loadTypeOf } from './summary';
import { isMotor, starterInfo, starterOf } from './motor';
import { LOAD_TYPES, type Board, type Feeder, type Project } from '../types';
import { fmtFixed } from '../util/format';

const SQRT3 = Math.sqrt(3);

/** One cable in the voltage drop calculation: from a panel to a panel
 * (MDB → SMDB → DB) or to equipment (motor, AHU, isolator…). */
export interface VdRow {
  feeder: Feeder;
  from: Board;
  /** Board fed by this cable, or undefined when it feeds equipment. */
  toBoard?: Board;
  /** Board id, or the equipment name. */
  toName: string;
  /** e.g. "SMDB", "DB", "Motor", "HVAC". */
  toType: string;
  /** Demand load carried by the cable (kW). A panel's load is the demand of
   * everything below it, including its DB load schedule circuits. */
  loadKw: number;
  /** Final circuits on the fed DB's load schedule (0 when not a DB). */
  scheduleCircuits: number;
  pf: number;
  ib: number;
  threePhase: boolean;
  /** Voltage drop per ampere per metre at the load's power factor. */
  mvPerAm: number;
  vdV: number;
  vdPct: number;
  /** Source to the From panel's busbar. */
  upstreamPct: number;
  totalPct: number;
  limitPct: number;
  status: Status;
  rOhmPerKm: number; // at the conductor temperature, one run
  xOhmPerKm: number;
  /** Final circuit on a DB's load schedule (the DB's worst one). */
  finalCircuit?: boolean;
  /** Incomers: what the drop is derived from — the governing phase's current and PF (signed sin φ), which can
   * differ from the phase that sets Ib (currentPhase). */
  vdBasis?: { currentPhase: 'R' | 'Y' | 'B'; phase: 'R' | 'Y' | 'B'; a: number; pf: number; sin: number; leading: boolean };
  /** Motors: total drop while starting (running drop × starting current multiple). */
  startPct?: number;
}

/** Drop allowed while a motor starts (source to motor terminals). */
export const motorStartVdLimit = () => rule('motorStartVdLimitPct');

/** Cables that belong in a voltage drop calculation: every load feeder except
 * the final circuits on a DB's load schedule (those end at the DB) and generation
 * circuits (PV, battery, wind — those are assessed for voltage rise, not drop). */
export const isVdCable = (f: Feeder) => !isScheduleCircuit(f) && !f.generation;

/** Every candidate cable, in supply order (MDB first, then each panel below
 * it), so the calculation reads top-down like the SLD. */
export function vdCandidates(project: Project): Feeder[] {
  return boardsInSupplyOrder(project).flatMap((b) => project.feeders.filter((f) => f.boardId === b.id && isVdCable(f)));
}

const typeLabel = (f: Feeder) => LOAD_TYPES.find((t) => t.value === loadTypeOf(f))?.label ?? 'Load';

export function vdRow(project: Project, f: Feeder): VdRow {
  const from = project.boards.find((b) => b.id === f.boardId) ?? { id: f.boardId, name: f.boardId };
  const toBoard = f.feedsBoardId ? project.boards.find((b) => b.id === f.feedsBoardId) : undefined;
  const ib = designCurrentA(f, project);
  // Incomers: P and Q of everything downstream (not the stored PF). The current and the drop can be
  // governed by different phases; the drop is derived from its own phase's current and PF.
  const inc = f.feedsBoardId ? incomerBasis(f, project) : undefined;
  const pf = inc ? inc.current.pf : validPowerFactor(f.powerFactor);
  const vdA = inc ? inc.vd.a : ib;
  const vdPf = inc ? inc.vd.pf : pf;
  const sin = inc ? inc.vd.sin : Math.sqrt(Math.max(0, 1 - pf * pf));
  const threePhase = f.cores >= 3;
  // Ω/km equals mV per A per m; 3-phase: √3·Z against the line voltage,
  // single-phase: phase + neutral (2·Z) against the phase voltage.
  const family = feederFamily(project, f);
  const bd = busductPerKm(f, 'op'); // a busduct: its own R and X, no parallel runs
  const rOhmPerKm = bd?.r ?? rOperatingOhmPerKm(f.cableCsaMm2, project.vdTempC, family);
  const xOhmPerKm = bd?.x ?? getCable(f.cableCsaMm2, family).xOhmPerKm;
  const z = (rOhmPerKm * vdPf + xOhmPerKm * sin) / (bd ? 1 : runsOf(f));
  const mvPerAm = (threePhase ? SQRT3 : 2) * z;
  const boardV = validVoltageV(feederVoltageV(project, f));
  const baseV = threePhase ? boardV : boardV / SQRT3;
  const cableVdV = (mvPerAm * vdA * cableLengthM(f.lengthM)) / 1000;
  const txPct = f.inlineTx ? inlineTxDropPct(project, f) : 0;
  const vdPct = (cableVdV / baseV) * 100 + txPct;
  const vdV = cableVdV + (txPct / 100) * baseV;
  const upstreamPct = feederStartVdPct(project, f); // a riser tap-off board's incomer starts at its tap-off
  const totalPct = upstreamPct + vdPct;
  const limitPct = project.vdLimitPct;
  const startPct = isMotor(f) ? upstreamPct + vdPct * starterInfo(starterOf(f)).multiple : undefined;
  return {
    feeder: f,
    from,
    toBoard,
    toName: toBoard ? toBoard.id : f.name || f.id,
    toType: toBoard ? toBoard.kind ?? 'DB' : isMotor(f) ? `${typeLabel(f)} (${starterInfo(starterOf(f)).short})` : typeLabel(f),
    loadKw: f.feedsBoardId ? boardDemandKw(cableView(project), f.feedsBoardId) : dutyOf(f) === 'always' ? validLoadKw(f.loadKw) * validLoadKw(f.demandFactor) : validLoadKw(f.loadKw),
    scheduleCircuits: f.feedsBoardId ? scheduleCircuits(project, f.feedsBoardId).length : 0,
    pf,
    ib,
    vdBasis: inc ? { currentPhase: inc.current.phase, phase: inc.vd.phase, a: vdA, pf: vdPf, sin, leading: sin < -1e-9 } : undefined,
    threePhase,
    mvPerAm,
    vdV,
    vdPct,
    upstreamPct,
    totalPct,
    limitPct,
    // A motor whose drop while starting exceeds its limit fails, even when the running drop is fine.
    status: !Number.isFinite(totalPct) || totalPct > limitPct || (startPct !== undefined && startPct > motorStartVdLimit()) ? 'bad' : totalPct > limitPct * 0.85 ? 'warn' : 'ok',
    rOhmPerKm,
    xOhmPerKm,
    finalCircuit: isScheduleCircuit(f) || undefined,
    startPct
  };
}

/** The supply path to a cable: every incomer from the main board down,
 * then the cable itself — for the voltage drop profile. */
export function vdPath(project: Project, f: Feeder): VdRow[] {
  const chain: Feeder[] = [f];
  let b = project.boards.find((x) => x.id === f.boardId);
  const seen = new Set<string>();
  while (b?.upstreamId && !seen.has(b.id)) {
    seen.add(b.id);
    const inc = project.feeders.find((x) => x.boardId === b!.upstreamId && x.feedsBoardId === b!.id);
    if (!inc) break;
    chain.unshift(inc);
    b = project.boards.find((x) => x.id === b!.upstreamId);
  }
  return chain.map((x) => vdRow(project, x));
}

/** Smallest cable size (same runs) that brings the total drop (and motor starting
 * drop, if applicable) within limits, never smaller than now; undefined when none does. */
export function suggestCable(project: Project, f: Feeder): { csaMm2: number; totalPct: number } | undefined {
  const family = feederFamily(project, f), startLimit = motorStartVdLimit();
  for (const c of cables()) {
    if (c.csaMm2 <= f.cableCsaMm2) continue;
    if (!f.busduct && !resolveCable(c.csaMm2, family)) continue;
    const r = vdRow(project, { ...f, cableCsaMm2: c.csaMm2 });
    if (r.totalPct <= r.limitPct && (r.startPct === undefined || r.startPct <= startLimit)) return { csaMm2: c.csaMm2, totalPct: r.totalPct };
  }
  return undefined;
}

/** What the Voltage drop tab of the SLD draws and lists, worked out from the whole project (the drawing leaves most final
 * circuits out, so the figures cannot be read from the drawn part). Nothing new is calculated here: every figure is `vdRow`
 * or `upstreamVoltageDropPct`. */
export interface VdFigures {
  limitPct: number;
  /** Every cable that is not a final circuit of a load schedule (board-to-board, equipment, load points), by circuit id. Generation circuits carry no drop. */
  rows: Record<string, VdRow>;
  /** Drop from the transformer's LV terminals to each board's busbar, %. */
  boardPct: Record<string, number>;
  /** Each board's worst final circuit, by board id. */
  worst: Record<string, VdRow>;
}

export function voltageDropFigures(project: Project): VdFigures {
  const rows: Record<string, VdRow> = {};
  for (const f of vdCandidates(project)) if (!f.generation) rows[f.id] = vdRow(project, f);
  const worst: Record<string, VdRow> = {};
  for (const r of worstFinalCircuits(project)) worst[r.feeder.boardId] = r;
  const boardPct = Object.fromEntries(project.boards.map((b) => [b.id, upstreamVoltageDropPct(project, b.id)]));
  return { limitPct: project.vdLimitPct, rows, boardPct, worst };
}

/** The table under the SLD: every cable of the tab, the worst path (highest total) first. */
export const vdTableRows = (fig: VdFigures): VdRow[] =>
  [...Object.values(fig.rows), ...Object.values(fig.worst)].sort((a, b) => (Number.isFinite(b.totalPct) ? b.totalPct : Infinity) - (Number.isFinite(a.totalPct) ? a.totalPct : Infinity));

/** The small panel of a selected board: the path from the transformer with each cable's own drop, the total at the busbar,
 * its worst final circuit and the room left for final circuits under the one limit. */
export interface BoardVdPanel { board: Board; path: VdRow[]; atBusbarPct: number; worst?: VdRow; roomLeftPct: number; limitPct: number }
export function boardVdPanel(project: Project, fig: VdFigures, boardId: string): BoardVdPanel | undefined {
  const board = project.boards.find((b) => b.id === boardId);
  if (!board) return undefined;
  const inc = project.feeders.find((f) => f.feedsBoardId === boardId);
  const atBusbarPct = fig.boardPct[boardId] ?? upstreamVoltageDropPct(project, boardId);
  return { board, path: inc ? vdPath(project, inc) : [], atBusbarPct, worst: fig.worst[boardId], roomLeftPct: fig.limitPct - atBusbarPct, limitPct: fig.limitPct };
}

export interface CableSuggestion { id: string; fromMm2: number; toMm2: number; totalPct: number }
export interface CableSuggestions {
  project: Project;
  /** Sizes set, upstream first. */
  changed: CableSuggestion[];
  /** Over the limit with a size set by hand (`manualSize`): left as typed. */
  typed: string[];
  /** Over the limit and no size up to the largest in the table meets it. */
  none: string[];
}

/** Suggest cable sizes: every cable of the tab over the limit gets the smallest size that meets it (`suggestCable`), upstream
 * first so a bigger incomer counts for the cables below it, and is marked `cableSuggested` until the size is accepted by
 * editing it. A size set by hand is never overwritten. */
export function suggestCableSizes(project: Project): CableSuggestions {
  let cur = project;
  const out: CableSuggestions = { project, changed: [], typed: [], none: [] };
  const startLimit = motorStartVdLimit();
  const first = (list: string[], id: string) => { if (!list.includes(id)) list.push(id); };
  // A bigger final circuit can make another one the worst of its board, so the worst ones are looked at again until none changes.
  for (let pass = 0; pass < 20; pass++) {
    const order = [...vdCandidates(cur).filter((f) => !f.generation).map((f) => f.id), ...worstFinalCircuits(cur).map((r) => r.feeder.id)];
    let moved = false;
    for (const id of new Set(order)) {
      const f = cur.feeders.find((x) => x.id === id);
      if (!f) continue;
      const r = vdRow(cur, f);
      if (!(r.totalPct > r.limitPct || (r.startPct !== undefined && r.startPct > startLimit))) continue;
      if (f.manualSize) { first(out.typed, id); continue; }
      const s = suggestCable(cur, f);
      if (!s) { first(out.none, id); continue; }
      cur = { ...cur, feeders: cur.feeders.map((x) => { if (x.id !== id) return x; const { cpcMm2: _cpc, ...rest } = x; return { ...rest, cableCsaMm2: s.csaMm2, cableSuggested: true }; }) }; // the protective conductor follows the new size
      const was = out.changed.find((c) => c.id === id);
      if (was) { was.toMm2 = s.csaMm2; was.totalPct = s.totalPct; } else out.changed.push({ id, fromMm2: f.cableCsaMm2, toMm2: s.csaMm2, totalPct: s.totalPct });
      moved = true;
    }
    if (!moved) break;
  }
  out.project = out.changed.length ? cur : project;
  return out;
}

/** Each DB's worst final circuit (highest source-to-end drop). */
export function worstFinalCircuits(project: Project): VdRow[] {
  return boardsInSupplyOrder(project).flatMap((b) => {
    const rows = scheduleCircuits(project, b.id).filter((f) => f.lengthM > 0 && f.loadKw > 0).map((f) => vdRow(project, f));
    const w = rows.reduce<VdRow | undefined>((m, r) => (!m || r.totalPct > m.totalPct ? r : m), undefined);
    return w ? [w] : [];
  });
}

/** Tooltip splitting a board row's voltage drop into upstream, busway (when fed from a tap-off) and own cable. */
export function vdDropTooltip(project: Project, r: VdRow): string | undefined {
  if (!r.toBoard) return undefined;
  const tap = buswayTapOf(project, r.toBoard.id);
  const bw = buswayVdPct(project, r.toBoard.id);
  if (tap) {
    const up = r.upstreamPct - bw;
    return `${r.from.id} (upstream) ${fmtFixed(up, 2)} % + busway (${tap.riser.name}, ${tap.floor}) ${fmtFixed(bw, 2)} % + own cable ${fmtFixed(r.vdPct, 2)} % = ${fmtFixed(r.totalPct, 2)} %`;
  }
  return `${r.from.id} (upstream) ${fmtFixed(r.upstreamPct, 2)} % + own cable ${fmtFixed(r.vdPct, 2)} % = ${fmtFixed(r.totalPct, 2)} %`;
}

/** The row's calculation written out, for the page and the report. */
export function vdFormula(project: Project, r: VdRow): string {
  const runs = runsOf(r.feeder);
  const b = r.vdBasis;
  const a = b ? b.a : r.ib, pf = b ? b.pf : r.pf, sin = b ? b.sin : Math.sqrt(Math.max(0, 1 - r.pf * r.pf));
  const k = r.threePhase ? '√3' : '2';
  const boardV = feederVoltageV(project, r.feeder);
  const base = r.threePhase ? boardV : boardV / SQRT3;
  const basis = b
    ? `Incomer, from the downstream P and Q: drop on phase ${b.phase} (${fmtFixed(a, 1)} A, PF ${pf.toFixed(3)}${b.leading ? ' leading' : ''})${b.phase !== b.currentPhase ? `; the current ${fmtFixed(r.ib, 1)} A is on phase ${b.currentPhase}` : ''}. `
    : '';
  const tap = r.toBoard ? buswayTapOf(project, r.toBoard.id) : undefined;
  const bw = tap ? buswayVdPct(project, r.toBoard!.id) : 0;
  const upText = tap
    ? `+ ${fmtFixed(r.upstreamPct - bw, 2)} % upstream + ${fmtFixed(bw, 2)} % busway`
    : `+ ${fmtFixed(r.upstreamPct, 2)} % upstream`;
  const txPct = r.feeder.inlineTx ? inlineTxDropPct(project, r.feeder) : 0;
  if (r.feeder.inlineTx && r.feeder.lengthM === 0) {
    return `${basis}Transformer regulation = ${fmtFixed(txPct, 2)} % (${fmtFixed(r.vdV, 2)} V of ${fmtFixed(base, 0)} V); ${upText} = ${fmtFixed(r.totalPct, 2)} %`;
  }
  const txNote = txPct ? ` + ${fmtFixed(txPct, 2)} % tx regulation` : '';
  return `${basis}ΔV = ${k} × I × L × (R cosφ + X sinφ)${runs > 1 ? ` ÷ ${runs} runs` : ''} = ${k} × ${fmtFixed(a, 1)} A × ${fmtFixed(cableLengthM(r.feeder.lengthM) / 1000, 3)} km × (${fmtFixed(r.rOhmPerKm, 3)} × ${fmtFixed(pf, 3)} + ${fmtFixed(r.xOhmPerKm, 3)} × ${fmtFixed(sin, 3)}) Ω/km${txNote} = ${fmtFixed(r.vdV, 2)} V = ${fmtFixed(r.vdPct, 2)} % of ${fmtFixed(base, 0)} V; ${upText} = ${fmtFixed(r.totalPct, 2)} %`;
}

/** Rows for the selected cables, in supply order. Ids that no longer exist
 * (or are now final circuits) are skipped. */
export function vdRows(project: Project, selected: Iterable<string>): VdRow[] {
  const ids = new Set(selected);
  return vdCandidates(project).filter((f) => ids.has(f.id)).map((f) => vdRow(project, f));
}

/** Rows grouped by the panel they're fed from, in supply order. */
export function groupByPanel(rows: VdRow[]): { board: Board; rows: VdRow[] }[] {
  const out: { board: Board; rows: VdRow[] }[] = [];
  for (const r of rows) {
    const g = out.find((x) => x.board.id === r.from.id);
    if (g) g.rows.push(r);
    else out.push({ board: r.from, rows: [r] });
  }
  return out;
}

export type VdEdit = Partial<Pick<Feeder, 'name' | 'loadKw' | 'powerFactor' | 'lengthM' | 'cableCsaMm2' | 'cores' | 'remarks'>>;

/** Applies an edit from the voltage drop table to the project, so the SLD,
 * schedules and every other study see the same values. A panel's load comes
 * from what's below it, so loadKw is ignored for panel feeders. */
export function editVdCable(project: Project, feederId: string, edit: VdEdit): Project {
  return {
    ...project,
    feeders: project.feeders.map((f) => {
      if (f.id !== feederId) return f;
      const e = f.feedsBoardId ? { ...edit, loadKw: undefined } : edit;
      const next = { ...f };
      for (const [k, v] of Object.entries(e)) if (v !== undefined) (next as Record<string, unknown>)[k] = v;
      if ('remarks' in edit && !edit.remarks) delete next.remarks;
      if (e.cableCsaMm2 !== undefined && e.cableCsaMm2 !== f.cableCsaMm2) delete next.cableSuggested; // a typed size accepts the suggestion
      return next;
    })
  };
}

/** Adds an equipment cable (e.g. to an AHU or isolator) on a panel. */
export function addVdCable(project: Project, boardId: string): { project: Project; id: string } {
  let n = 1;
  while (project.feeders.some((f) => f.id === `${boardId}-EQ${n}`)) n++;
  const id = `${boardId}-EQ${n}`;
  const f: Feeder = {
    id, boardId, name: `Equipment ${n}`, loadKw: 10, demandFactor: 1, powerFactor: 0.85, lengthM: 20,
    cableCsaMm2: 6, cores: 4, breakerRatingA: 32, breakerIcuKa: 25, breakerType: 'C', loadType: 'general'
  };
  return { project: { ...project, feeders: [...project.feeders, f] }, id };
}
