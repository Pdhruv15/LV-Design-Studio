import type { Project } from '../types';
import { isMotor } from '../calc/motor';
import { feedsFault, motorsRun } from '../calc/electrical';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { worstFinalCircuits, type VdFigures } from '../calc/voltageDrop';
import type { MainView } from '../views';
import type { PaletteItem } from './sldEdit';
import { itemKey } from './sldEdit';

/** A short circuit study project: the SLD, its fault results and report only (see `project.purpose`). */
export const isShortCircuit = (p: Pick<Project, 'purpose'>): boolean => p.purpose === 'shortCircuit';
/** A voltage drop study project: the SLD with its Voltage drop tab, the drop table and report only. */
export const isVoltageDrop = (p: Pick<Project, 'purpose'>): boolean => p.purpose === 'voltageDrop';
/** A motor starting study project: the SLD with its Motor starting tab, the dip table and the study reports only. */
export const isMotorStarting = (p: Pick<Project, 'purpose'>): boolean => p.purpose === 'motorStarting';
/** Any quick study project (short circuit, voltage drop or motor starting): what a study hides (pages, tabs, fields, strip items) is hidden for all. */
export const isStudyProject = (p: Pick<Project, 'purpose'>): boolean => p.purpose !== undefined;

/** Pages a short circuit study can show: Project, SLD (with the MV supply page) and the study with its report.
 * Everything else is hidden, not deleted, until the project is turned into a full project. */
export const SC_VIEWS: MainView[] = ['projects', 'dashboard', 'help', 'parameters', 'titleblock', 'design', 'panels', 'study-reports', 'report'];
export const scViewOk = (v: MainView): boolean => SC_VIEWS.includes(v);
/** The page to show when a hidden one is asked for. */
/** Ribbon tabs a short circuit study shows: Project, SLD and Short circuit (the study and its report; the Documents tab, narrowed). */
export const SC_TABS = ['home', 'sld', 'reports'];
export const SC_FALLBACK_VIEW: MainView = 'design';
/** Pages a voltage drop study can show: those of a short circuit study and the voltage drop study page. */
export const VD_VIEWS: MainView[] = [...SC_VIEWS, 'voltage-drop'];
/** Ribbon tabs of a voltage drop study: the same three (the Documents tab, narrowed, is named Voltage drop). */
export const VD_TABS = SC_TABS;
/** The pages and ribbon tabs of a study project, by its purpose. */
export const studyViewOk = (purpose: Project['purpose'], v: MainView): boolean => (purpose === 'voltageDrop' ? VD_VIEWS : SC_VIEWS).includes(v);
export const studyTabs = (purpose: Project['purpose']): string[] => (purpose === 'voltageDrop' ? VD_TABS : SC_TABS);

/** Equipment strip items of a short circuit study: transformer, in-line transformer, generator, board, cable and motor (the
 * Source is placed by the start and the MV supply; the fault point has its own ribbon tool). */
const SC_STRIP_KEYS = ['transformer', 'inlineTx', 'generator', 'board:MDB', 'board:SMDB', 'cable', 'load:motor', 'load:pv', 'load:battery'];
export const scStripItem = (i: PaletteItem): boolean => SC_STRIP_KEYS.includes(itemKey(i));
/** Equipment strip items of a voltage drop study: transformer, boards, cable, load point, PV and battery. */
const VD_STRIP_KEYS = ['transformer', 'board:MDB', 'board:SMDB', 'board:DB', 'cable', 'load:loadPoint', 'load:pv', 'load:battery'];
export const vdStripItem = (i: PaletteItem): boolean => VD_STRIP_KEYS.includes(itemKey(i));
/** Equipment strip items of a motor starting study: transformer, generator, boards, cable, motor and Other load (the source is placed by the start). */
const MS_STRIP_KEYS = ['transformer', 'generator', 'board:MDB', 'board:SMDB', 'cable', 'load:motor', 'load:otherLoad'];
export const msStripItem = (i: PaletteItem): boolean => MS_STRIP_KEYS.includes(itemKey(i));
/** Strip items that belong to one study only and stay out of every other project's strip. */
export const STUDY_ONLY_ITEMS: Record<string, 'voltageDrop' | 'motorStarting'> = { 'load:loadPoint': 'voltageDrop', 'load:otherLoad': 'motorStarting' };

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

/** The project as the Voltage drop tab draws it: boards, sources, transformers, cables between boards, generation circuits and
 * equipment cables (load points), and of each board's final circuits only the worst one; no spare or space ways. Nothing is
 * changed in `p`. `fig` is the tab's figures when they are at hand (they hold the worst final circuits). */
export function voltageDropDrawing(p: Project, fig?: Pick<VdFigures, 'worst'>): Project {
  const worst = new Set((fig ? Object.values(fig.worst) : worstFinalCircuits(p)).map((r) => r.feeder.id));
  const feeders = p.feeders.filter((f) => !isScheduleCircuit(f) || f.generation || worst.has(f.id));
  const hasSpare = p.boards.some((b) => b.spareWays !== undefined);
  if (feeders.length === p.feeders.length && !hasSpare) return p;
  const boards = hasSpare ? p.boards.map((b) => { const { spareWays: _s, ...rest } = b; return b.spareWays === undefined ? b : rest; }) : p.boards;
  return { ...p, feeders, boards };
}

/** The project as the Motor starting tab draws it: boards, sources, transformers and generators, the cables between boards, the
 * motors with their cables, and the other load circuits (equipment cables and load points); no final circuits of a load schedule
 * but the motors, and no spare or space ways. Nothing is changed in `p`. */
export function motorStartingDrawing(p: Project): Project {
  const feeders = p.feeders.filter((f) => !!f.feedsBoardId || isMotor(f) || (!isScheduleCircuit(f) && !f.generation));
  const hasSpare = p.boards.some((b) => b.spareWays !== undefined);
  if (feeders.length === p.feeders.length && !hasSpare) return p;
  const boards = hasSpare ? p.boards.map((b) => { const { spareWays: _s, ...rest } = b; return b.spareWays === undefined ? b : rest; }) : p.boards;
  return { ...p, feeders, boards };
}
