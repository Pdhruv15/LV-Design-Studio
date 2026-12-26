import type { GotoView } from '../assistant/terms';
import type { CalcRun } from '../calc/runs';
import type { Project } from '../types';

/** Live link (MCP plan steps 5 and 6): what the app's window answers when `lvds mcp` asks about the open project
 * (electron/liveLink.cjs passes the request on). Reading changes nothing. A change (`change`, `undo`) is handed to the
 * window's own steps (src/model/liveChanges.ts), which apply it after the engineer's press, or at once in Auto. The
 * answers carry no project name or file name; `lvds mcp` hides the names in them as it does for files
 * (src/headless/privacy.ts). */

export interface LiveStatus { on: boolean; clients: number }
export interface LiveRequest { id: number; method: string; params: Record<string, unknown> }
export interface LiveAnswer { id: number; ok: boolean; result?: unknown; error?: string }

/** Where go_to can open: the Assistant's views (src/assistant/terms.ts). */
export const LIVE_VIEWS: readonly GotoView[] = ['schedule', 'sld', 'cad', 'boq', 'documents', 'settings'];

/** What the window knows, read when a request comes in. */
export interface LiveState {
  project: Project;
  /** Changes not saved to the file yet. */
  unsaved: boolean;
  /** Studies whose results are older than the last change (labels as the app shows them). */
  outOfDate: string[];
  /** The open file's name (desktop), so `lvds mcp` can hide it; undefined for a project not saved yet. */
  file?: string;
  /** Goes up whenever the project changes: a change made on an older copy is refused (src/model/liveChanges.ts). */
  rev: number;
  /** Changes from an AI program: off, or on with how this project takes them (Preferences, and the panel's mode). */
  changes: 'off' | 'ask' | 'auto';
}

/** The window's own steps, done as the Assistant does them (src/App.tsx). */
export interface LiveActions {
  /** Runs the calculations (Run, F5) and returns the new run. */
  calculate: () => CalcRun;
  /** Opens a view, a board or a circuit. */
  goTo: (go: { view?: GotoView; panel?: string; circuit?: string }) => void;
  /** The project as saved to a file, without the drawn work (src/model/projectStore.ts projectSnapshot). */
  snapshot: (p: Project) => Promise<unknown>;
  /** A change from the AI program: applied after the engineer's press, or at once in Auto; resolves with what happened. */
  change: (c: LiveChangeAsk, id: number) => Promise<LiveChangeResult>;
  /** Undoes the AI program's last step, as the panel's Undo last step does. */
  undoLast: (id: number) => Promise<LiveChangeResult>;
}

/** A change as `lvds mcp` sends it (src/headless/editTools.ts edit). */
export interface LiveChangeAsk {
  tool: string;
  kind: 'create' | 'change' | 'delete';
  summary: string;
  warnings: string[];
  /** Values the app's own calculation set (sizes): listed as marked for the engineer's check. */
  check: boolean;
  /** The rev the change was made on. */
  base: number;
  /** The whole project after the change, drawn work included. */
  project: unknown;
  client?: string;
}
export interface LiveChangeResult { applied: boolean; note: string }

const text = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

export const CHANGES_OFF = 'Changes from an AI program are off in LV Design Studio. The engineer can turn them on in Profile & preferences → Appearance & saving ("Let it change the open project"); until then it reads only.';

const KINDS = ['create', 'change', 'delete'] as const;
/** A change request, checked: what the window shows comes from here. */
export function changeAsk(params: Record<string, unknown>): LiveChangeAsk {
  const kind = KINDS.find((k) => k === params.kind);
  const tool = text(params.tool, 40), summary = text(params.summary, 600);
  if (!kind || !tool || !summary || typeof params.base !== 'number' || !params.project || typeof params.project !== 'object') throw new Error('The change could not be read.');
  const warnings = Array.isArray(params.warnings) ? params.warnings.map((w) => text(w, 300)).filter((w): w is string => !!w).slice(0, 10) : [];
  return { tool, kind, summary, warnings, check: params.check === true, base: params.base, project: params.project, ...(text(params.client, 80) ? { client: text(params.client, 80) } : {}) };
}

/** A board by its id, as the tools name panels; case does not matter. */
export function findPanel(p: Project, ref: string) {
  const lower = ref.toLowerCase();
  return p.boards.find((b) => b.id === ref) ?? p.boards.find((b) => b.id.toLowerCase() === lower);
}

/** The answer to one request. Throws a short message the AI program reads. */
export async function liveAnswer(method: string, params: Record<string, unknown>, state: LiveState, act: LiveActions, id = 0): Promise<unknown> {
  const p = state.project;
  switch (method) {
    case 'status':
      return {
        open: true,
        changes: state.changes,
        unsaved: state.unsaved,
        savedToFile: !!state.file,
        resultsOutOfDate: state.outOfDate,
        panels: p.boards.length,
        circuits: p.feeders.length
      };
    case 'project':
      // full: the project as it is in the app, drawn work included, for a change to be made on (step 6).
      if (params.full === true && state.changes === 'off') throw new Error(CHANGES_OFF);
      return { project: params.full === true ? p : await act.snapshot(p), rev: state.rev, ...(state.file ? { file: state.file } : {}) };
    case 'change': {
      if (state.changes === 'off') throw new Error(CHANGES_OFF);
      return act.change(changeAsk(params), id);
    }
    case 'undo':
      if (state.changes === 'off') throw new Error(CHANGES_OFF);
      return act.undoLast(id);
    case 'calculate': {
      const run = act.calculate();
      return {
        feeders: run.results.length,
        failing: run.results.filter((x) => x.status === 'bad').length,
        toCheck: run.results.filter((x) => x.status === 'warn').length,
        ms: Math.max(1, Math.round(run.ms))
      };
    }
    case 'goto': {
      const view = text(params.view, 20) as GotoView | undefined;
      if (view && !LIVE_VIEWS.includes(view)) throw new Error(`Unknown view "${view}". Views: ${LIVE_VIEWS.join(', ')}.`);
      const panelRef = text(params.panel), circuitRef = text(params.circuit);
      if (!view && !panelRef && !circuitRef) throw new Error('Give a view, a panel or a circuit.');
      const board = panelRef ? findPanel(p, panelRef) : undefined;
      if (panelRef && !board) throw new Error(`No panel "${panelRef}" in the open project.`);
      const feeder = circuitRef ? p.feeders.find((f) => f.id === circuitRef && (!board || f.boardId === board.id)) : undefined;
      if (circuitRef && !feeder) throw new Error(`No circuit "${circuitRef}"${board ? ` on ${board.id}` : ''} in the open project.`);
      const go: { view?: GotoView; panel?: string; circuit?: string } = { ...(view ? { view } : {}), ...(feeder ? { panel: feeder.boardId, circuit: feeder.id } : board ? { panel: board.id } : {}) };
      act.goTo(go);
      return { opened: [view, go.panel, go.circuit].filter(Boolean).join(' / ') };
    }
    default:
      throw new Error(`Unknown request "${method}".`);
  }
}
