import { faultWithUnits, impedanceToBoard, sourceAssumed, supplySourceLevel, upstreamVoltageDropPct, type Status } from './electrical';
import { boardCurrentA, boardWorkingV } from './boardPhases';
import { boardVoltageV } from './boardVoltage';
import { lvSupplied, settingsOf, type Board, type Feeder, type LoadType, type Project } from '../types';
import { switchedOnBoard } from './capSwitching';
import { boardDiversity, boardOf, feedersOn, memoized, perProject } from './network';
import { recordedPQ } from '../model/existing';
import { fireLoad, normalKw } from './circuitDuty';
import { riserShare } from './riserShare';

const SQRT3 = Math.sqrt(3);

export function loadTypeOf(f: Feeder): LoadType {
  return f.loadType ?? (f.generation ? 'pv' : 'general');
}

export interface PowerTotals {
  connectedKw: number; // sum of nameplate loads
  demandKw: number; // after demand factors
  demandKvar: number;
  generationKw: number; // PV / generator feeders, reported separately
}

const ZERO: PowerTotals = { connectedKw: 0, demandKw: 0, demandKvar: 0, generationKw: 0 };

function add(a: PowerTotals, b: PowerTotals): PowerTotals {
  return {
    connectedKw: a.connectedKw + b.connectedKw,
    demandKw: a.demandKw + b.demandKw,
    demandKvar: a.demandKvar + b.demandKvar,
    generationKw: a.generationKw + b.generationKw
  };
}

/** The demand after a diversity factor; the connected load stays. */
const after = (t: PowerTotals, k: number): PowerTotals => (k === 1 ? t : { ...t, demandKw: t.demandKw * k, demandKvar: t.demandKvar * k });

/** Everything supplied through a board, including all downstream boards.
 * Real and reactive power are summed separately, so the combined kVA and
 * power factor are correct for loads with different power factors. */
export function boardTotals(project: Project, boardId: string, seen = new Set<string>(), covered = false): PowerTotals {
  const t = normalTotals(project, boardId, seen, covered);
  if (!project.fireMode) return t;
  const fire = fireLoad(project, boardId); // in full, after every board's diversity
  return fire.p ? { ...t, demandKw: t.demandKw + fire.p, demandKvar: t.demandKvar + fire.q } : t;
}

/** boardTotals without the fire-only loads, whatever the view. Standby and fire-only units are connected load, not demand. */
export function normalTotals(project: Project, boardId: string, seen = new Set<string>(), covered = false): PowerTotals {
  if (seen.has(boardId)) return ZERO;
  seen.add(boardId);
  return memoized(project, `totals:${boardId}${covered ? ':covered' : ''}`, () => boardTotalsOf(project, boardId, seen, covered));
}

/** `covered`: a recorded maximum demand above (or on) this board already includes its existing load. */
function boardTotalsOf(project: Project, boardId: string, seen: Set<string>, covered: boolean): PowerTotals {
  const own = feedersOn(project, boardId);
  const board = boardOf(project, boardId);
  const rec = !covered && board ? recordedPQ(project, board) : undefined;
  const cov = covered || !!rec?.covers;
  const recorded: PowerTotals = rec ? { connectedKw: rec.p, demandKw: rec.p, demandKvar: rec.q, generationKw: 0 } : ZERO;
  const caps = own.filter((f) => f.kvar && !f.feedsBoardId && !(cov && f.existing));
  const base = own.filter((f) => !caps.includes(f) && !(cov && f.existing && !f.feedsBoardId)).reduce((acc, f) => {
    if (f.feedsBoardId) return add(acc, after(normalTotals(project, f.feedsBoardId, seen, cov), riserShare(project, f)));
    const kw = normalKw(f);
    if (f.generation) return add(acc, { ...ZERO, generationKw: kw });
    const pf = Math.min(Math.max(f.powerFactor, 0.01), 1);
    return add(acc, {
      connectedKw: f.loadKw,
      demandKw: kw,
      demandKvar: kw * Math.tan(Math.acos(pf)),
      generationKw: 0
    });
  }, recorded);
  const div = boardDiversity(project, board);
  const load = after(base, div);
  if (!caps.length) return load;
  // Capacitor banks: the steps the relay switches in at this load (no leading), not the full rating.
  // The board's factor is on its loads only: the bank gives its whole output whatever the diversity.
  const sw = switchedOnBoard(caps, load.demandKw, load.demandKvar, settingsOf(project).pfTarget);
  return { ...load, demandKvar: load.demandKvar - caps.reduce((a, c) => a + (sw.get(c.id) ?? 0), 0) };
}

export interface BoardSummary extends PowerTotals {
  board: Board;
  depth: number; // 0 for a main board
  demandKva: number;
  powerFactor: number;
  currentA: number; // balanced 3-phase demand current
  loadingPct?: number; // demand current vs board rating, when the rating is known
  loadingStatus?: Status;
  /** Busbar voltage as % of nominal, from the built-in engine's voltage-drop
   * figures: 100 % at the main board (transformer regulation not included)
   * minus the drops on the incomer cables above this board. */
  voltagePct: number;
  voltageV: number; // line voltage, or phase to neutral on a single-phase supply
  faultKA: number; // 3-phase prospective fault at the busbar
  faultAssumed?: boolean; // the source has no data: faultKA rests on the placeholder
  /** Load the supply can give (A) and the demand current as % of it: only on a first board on an LV supply that is given one. */
  allowedA?: number;
  allowedLoadingPct?: number;
  outgoing: number; // feeders on this board (including incomers to sub-boards)
  incomer?: Feeder; // the feeder supplying this board (sub-boards only)
}

function depthOf(project: Project, board: Board): number {
  let depth = 0;
  let current: Board | undefined = board;
  const seen = new Set<string>();
  while (current?.upstreamId && !seen.has(current.id)) {
    seen.add(current.id);
    depth++;
    current = boardOf(project, current.upstreamId);
  }
  return depth;
}

export function loadingStatus(pct: number): Status {
  return pct > 100 ? 'bad' : pct > 80 ? 'warn' : 'ok';
}

/** Rating the board's loading is compared with: its busbar rating, else (first board) its supply's rating. */
export function boardRatedA(board: Board): number | undefined {
  return board.ratedCurrentA ?? (!board.upstreamId ? board.supply?.ratingA : undefined);
}

/** Load (A) the supply of a first board can give: the typed allowed load, else the rated current of a source whose
 * fault level is calculated from its rating (I = S ÷ (√3 · U)); undefined when neither is given. */
export function supplyAllowedA(project: Project, board: Board): number | undefined {
  if (!lvSupplied(board)) return undefined;
  if (board.supply!.allowedA! > 0) return board.supply!.allowedA;
  return supplySourceLevel(project, board).basis === 'calculated' ? (board.supply!.ratedKva! * 1000) / (SQRT3 * boardVoltageV(project, board.id)) : undefined;
}

export function boardSummary(project: Project, board: Board): BoardSummary {
  const totals = boardTotals(project, board.id);
  const demandKva = Math.hypot(totals.demandKw, totals.demandKvar);
  const boardV = boardVoltageV(project, board.id);
  const currentA = boardCurrentA(project, board.id, demandKva);
  const ratedA = boardRatedA(board);
  const loadingPct = ratedA ? (currentA / ratedA) * 100 : undefined;
  const voltagePct = 100 - upstreamVoltageDropPct(project, board.id);
  const allowedA = supplyAllowedA(project, board);
  return {
    ...totals,
    board,
    depth: depthOf(project, board),
    demandKva,
    powerFactor: demandKva > 0 ? totals.demandKw / demandKva : 1,
    currentA,
    loadingPct,
    loadingStatus: loadingPct === undefined ? undefined : loadingStatus(loadingPct),
    voltagePct,
    voltageV: (boardWorkingV(project, board.id) * voltagePct) / 100,
    faultKA: faultWithUnits(project, board.id, impedanceToBoard(project, board.id), boardV).ikKa,
    ...(sourceAssumed(project, board.id) && { faultAssumed: true }),
    ...(allowedA !== undefined && { allowedA, allowedLoadingPct: (currentA / allowedA) * 100 }),
    outgoing: feedersOn(project, board.id).length,
    incomer: board.upstreamId ? feedersOn(project, board.upstreamId).find((f) => f.feedsBoardId === board.id) : undefined
  };
}

/** Boards in supply order (each main board followed by its sub-boards,
 * depth-first), so tables read top-down like the diagram. */
export function boardsInSupplyOrder(project: Project): Board[] {
  return [...perProject(project, 'supplyOrder', () => supplyOrder(project))];
}

function supplyOrder(project: Project): Board[] {
  const out: Board[] = [];
  const seen = new Set<string>();
  const visit = (b: Board) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    out.push(b);
    for (const f of feedersOn(project, b.id)) {
      const child = f.feedsBoardId ? boardOf(project, f.feedsBoardId) : undefined;
      if (child) visit(child);
    }
  };
  project.boards.filter((b) => !b.upstreamId).forEach(visit);
  project.boards.forEach(visit); // any board not reachable from a main board
  return out;
}

export interface SystemSummary extends PowerTotals {
  demandKva: number;
  powerFactor: number;
  currentA: number;
  transformerKva: number; // sum over main boards
  transformerLoadingPct?: number;
  transformerLoadingStatus?: Status;
}

export function systemSummary(project: Project): SystemSummary {
  const mains = project.boards.filter((b) => !b.upstreamId);
  const totals = mains.reduce((acc, b) => add(acc, boardTotals(project, b.id)), ZERO);
  const demandKva = Math.hypot(totals.demandKw, totals.demandKvar);
  const transformerKva = mains.reduce((s, b) => s + (b.sourceKva ?? 0), 0);
  const transformerLoadingPct = transformerKva > 0 ? (demandKva / transformerKva) * 100 : undefined;
  return {
    ...totals,
    demandKva,
    powerFactor: demandKva > 0 ? totals.demandKw / demandKva : 1,
    currentA: (demandKva * 1000) / (SQRT3 * project.voltageV),
    transformerKva,
    transformerLoadingPct,
    transformerLoadingStatus: transformerLoadingPct === undefined ? undefined : loadingStatus(transformerLoadingPct)
  };
}
