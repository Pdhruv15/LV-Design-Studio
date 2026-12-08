import type { Project } from '../types';
import { isMotor } from '../calc/motor';
import { feedsFault, motorsRun } from '../calc/electrical';
import type { MainView } from '../views';
import type { PaletteItem } from './sldEdit';
import { itemKey } from './sldEdit';

/** A short circuit study project: the SLD, its fault results and report only (see `project.purpose`). */
export const isShortCircuit = (p: Pick<Project, 'purpose'>): boolean => p.purpose === 'shortCircuit';

/** Pages a short circuit study can show: Project, SLD (with the MV supply page) and the study with its report.
 * Everything else is hidden, not deleted, until the project is turned into a full project. */
export const SC_VIEWS: MainView[] = ['projects', 'dashboard', 'help', 'parameters', 'titleblock', 'design', 'panels', 'study-reports', 'report'];
export const scViewOk = (v: MainView): boolean => SC_VIEWS.includes(v);
/** The page to show when a hidden one is asked for. */
/** Ribbon tabs a short circuit study shows: Project, SLD and Short circuit (the study and its report; the Documents tab, narrowed). */
export const SC_TABS = ['home', 'sld', 'reports'];
export const SC_FALLBACK_VIEW: MainView = 'design';

/** Equipment strip items of a short circuit study: transformer, in-line transformer, generator, board, cable and motor (the
 * Source is placed by the start and the MV supply; the fault point has its own ribbon tool). */
const SC_STRIP_KEYS = ['transformer', 'inlineTx', 'generator', 'board:MDB', 'board:SMDB', 'cable', 'load:motor', 'load:pv', 'load:battery'];
export const scStripItem = (i: PaletteItem): boolean => SC_STRIP_KEYS.includes(itemKey(i));

/** Distinct LV voltage levels of the drawing, V: the project voltage and any board's own voltage (set by an in-line transformer). */
export function voltageLevelsV(p: Project): number[] {
  const own = p.boards.map((b) => b.voltageV).filter((v): v is number => typeof v === 'number' && v > 0);
  return [...new Set([p.voltageV, ...own])];
}
/** Turn into a full project is always allowed: the full studies read each board's voltage and an in-line transformer's impedance
 * (step 7). The note stays for a caller that wants to say why the button was off. */
export const canTurnIntoFull = (_p: Project): boolean => true;
export const SEVERAL_VOLTAGES_NOTE = 'This drawing has more than one voltage level. It can turn into a full project once a voltage per board is supported in every study.';

/** The same project with the purpose cleared: everything drawn stays, the hidden parts come back (the motors keep counting when they did). */
export function turnIntoFull(p: Project): Project {
  const { purpose: _purpose, ...rest } = p;
  return p.motorContribution === undefined && motorsRun(p) ? { ...rest, motorContribution: true } : rest;
}

/** The project as the Short circuit tab draws it: boards, sources and cables between boards, running motors (when motor
 * contribution is on), PV / battery / wind circuits (they feed a fault) and circuits that carry a fault mark; no spare or space ways. Nothing is changed in `p`. */
export function shortCircuitDrawing(p: Project): Project {
  const marked = new Set((p.faultPoints ?? []).map((x) => x.feederId));
  const feeders = p.feeders.filter((f) => !!f.feedsBoardId || marked.has(f.id) || (motorsRun(p) && isMotor(f)) || feedsFault(f));
  const hasSpare = p.boards.some((b) => b.spareWays !== undefined);
  if (feeders.length === p.feeders.length && !hasSpare) return p;
  const boards = hasSpare ? p.boards.map((b) => { const { spareWays: _s, ...rest } = b; return b.spareWays === undefined ? b : rest; }) : p.boards;
  return { ...p, feeders, boards };
}
