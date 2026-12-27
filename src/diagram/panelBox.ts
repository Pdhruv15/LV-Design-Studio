import type { Board, Feeder, Project } from '../types';
import { roleOf } from '../model/emergency';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { isDbBoard, spareWaysOf } from '../model/spareWays';
import { isInterlocked } from '../model/changeover';
import type { DrawnProject } from './separateBoards';
import { sldDevices } from './sldDevices';
import type { SymbolId } from './symbolLibrary';
import { feedersOn } from '../calc/network';

const PANEL_SYM: Record<string, SymbolId> = {
  MDB: 'p-mdb', 'LV-MDB': 'p-mdb', 'LV-ACB': 'p-mdb', EMDB: 'p-emdb', 'LV-EMDB': 'p-emdb', SMDB: 'p-smdb', ESMDB: 'p-esmdb', DB: 'p-db', EDB: 'p-edb', MCC: 'p-mcc', EMCC: 'p-emcc'
};

const waysOf = (project: Project, b: Board) => feedersOn(project, b.id).filter((f) => !isScheduleCircuit(f));
const capacitorsOnly = (ways: Project['feeders']) => ways.length > 0 && ways.every((f) => !f.feedsBoardId && f.loadType === 'capacitor');

/** Panel symbol for a board drawn as one box: by its role, or APFC when every
 * way on it is a capacitor bank. Meter cabinets and UPS boards have none. */
export function panelSymbolOf(project: Project, b: Board): SymbolId | undefined {
  return capacitorsOnly(waysOf(project, b)) ? 'p-apfc' : PANEL_SYM[roleOf(project, b)];
}

/** The symbol of any board: its panel symbol, else by kind (fire pump, UPS, meter cabinet), else by its role. */
export function boardSymbolOf(project: Project, b: Board): SymbolId {
  const panel = panelSymbolOf(project, b);
  if (panel) return panel;
  const kind = b.kind ?? (b.upstreamId ? 'DB' : 'MDB');
  return kind === 'FP' ? 'p-fp' : kind === 'UPS' ? 'p-ups' : kind === 'MC' ? 'p-mc' : PANEL_SYM[kind] ?? 'p-db';
}

/** Boards at the end of the tree, drawn on the SLD as one panel box at the end
 * of their feeder: sub-boards with a panel symbol and no ways of their own on
 * the SLD (final circuits stay on the load schedule; an APFC panel's steps
 * are inside it). A panel feeding other ways keeps its busbar. */
export const boxedBoardIds = (project: Project) => {
  // A board behind a transformer in line (short circuit study) keeps its own busbar, with room on its cable for the transformer.
  const oneWay = new Set((project as DrawnProject).oneWayDbs);
  const behindTx = new Set(project.feeders.filter((f) => f.inlineTx && f.feedsBoardId).map((f) => f.feedsBoardId!));
  return new Set(project.boards.filter((b) => {
    if (!b.upstreamId || isInterlocked(b) || behindTx.has(b.id) || !panelSymbolOf(project, b)) return false;
    if (oneWay.has(b.id)) return true;
    const ways = waysOf(project, b);
    return (ways.length === 0 || capacitorsOnly(ways)) && (isDbBoard(b) || spareWaysOf(b).length === 0);
  }).map((b) => b.id));
};

/** The only outgoing way of a DB that a sheet draws as its symbol: a plain load, with nothing on the way or the board
 * that only the full panel shows (starter, meter, local isolator, surge device, changeover). */
export function onlyWayOf(project: Project, b: Board): Feeder | undefined {
  const sym = panelSymbolOf(project, b);
  if ((sym !== 'p-db' && sym !== 'p-edb') || b.standby || b.spd || b.protection || b.instruments || Object.values(b.incomerShows ?? {}).some((v) => v === true) || (!isDbBoard(b) && spareWaysOf(b).length)) return undefined;
  const [f, ...more] = waysOf(project, b);
  if (!f || more.length || f.feedsBoardId || f.generation || f.kwhMeter || f.localIsolator || f.loadType === 'capacitor') return undefined;
  const d = sldDevices(f);
  return d.starter || d.extras.length ? undefined : f;
}

/** Those DBs of a sheet's drawing, where the board that feeds them is drawn too. */
export const oneWayDbs = (project: Project): string[] => {
  const drawn = new Set(project.boards.map((b) => b.id)), fed = new Set(project.feeders.filter((f) => !f.inlineTx).map((f) => f.feedsBoardId));
  return project.boards.filter((b) => b.upstreamId && drawn.has(b.upstreamId) && fed.has(b.id) && onlyWayOf(project, b)).map((b) => b.id);
};

/** Boards left off the SLD: those drawn as one box and everything below them. */
export function hiddenBoardIds(project: Project): Set<string> {
  const out = boxedBoardIds(project);
  for (let grew = true; grew;) {
    grew = false;
    for (const b of project.boards) if (b.upstreamId && out.has(b.upstreamId) && !out.has(b.id)) { out.add(b.id); grew = true; }
  }
  return out;
}

/** Boards the SLD draws as a board symbol: boxed boards whose parent is drawn, and drawn boards with no ways,
 * no bus spares and no changeover (the layout's `terminal` boards). */
export function symbolBoardIds(project: Project): Set<string> {
  const boxed = boxedBoardIds(project), hidden = hiddenBoardIds(project);
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  return new Set(project.boards.filter((b) => {
    if (boxed.has(b.id)) return !!b.upstreamId && byId.has(b.upstreamId) && !hidden.has(b.upstreamId);
    return !hidden.has(b.id) && !isInterlocked(b) && waysOf(project, b).length === 0 && (isDbBoard(b) || spareWaysOf(b).length === 0);
  }).map((b) => b.id));
}
