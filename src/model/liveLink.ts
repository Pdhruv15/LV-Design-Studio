import type { GotoView } from '../assistant/terms';
import type { CalcRun } from '../calc/runs';
import type { Project } from '../types';

/** Live link (MCP plan step 5, read side): what the app's window answers when `lvds mcp` asks about the open project
 * (electron/liveLink.cjs passes the request on). Read only: nothing here changes the project. The answers carry no
 * project name or file name; `lvds mcp` hides the names in them as it does for files (src/headless/privacy.ts). */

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
}

/** The window's own steps, done as the Assistant does them (src/App.tsx). */
export interface LiveActions {
  /** Runs the calculations (Run, F5) and returns the new run. */
  calculate: () => CalcRun;
  /** Opens a view, a board or a circuit. */
  goTo: (go: { view?: GotoView; panel?: string; circuit?: string }) => void;
  /** The project as saved to a file, without the drawn work (src/model/projectStore.ts projectSnapshot). */
  snapshot: (p: Project) => Promise<unknown>;
}

const text = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);

/** A board by its id, as the tools name panels; case does not matter. */
export function findPanel(p: Project, ref: string) {
  const lower = ref.toLowerCase();
  return p.boards.find((b) => b.id === ref) ?? p.boards.find((b) => b.id.toLowerCase() === lower);
}

/** The answer to one request. Throws a short message the AI program reads. */
export async function liveAnswer(method: string, params: Record<string, unknown>, state: LiveState, act: LiveActions): Promise<unknown> {
  const p = state.project;
  switch (method) {
    case 'status':
      return {
        open: true,
        unsaved: state.unsaved,
        savedToFile: !!state.file,
        resultsOutOfDate: state.outOfDate,
        panels: p.boards.length,
        circuits: p.feeders.length
      };
    case 'project':
      return { project: await act.snapshot(p), ...(state.file ? { file: state.file } : {}) };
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
