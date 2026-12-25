import type { Board, Feeder, Project } from '../types';
import type { PhaseKw } from './loadSchedule';
import { boardOf, feedersOn } from './network';
import { recordedPQ } from '../model/existing';
import { boardTotals } from './summary';

/** Connected load and maximum demand of a panel (TCL, DF, MDL = TCL × DF) —
 * the figures on its MD form, shared by the form, the SLD and the busbar riser. */

export const ZERO: PhaseKw = { R: 0, Y: 0, B: 0 };
export const add = (a: PhaseKw, b: PhaseKw): PhaseKw => ({ R: a.R + b.R, Y: a.Y + b.Y, B: a.B + b.B });
export const sum = (p: PhaseKw) => p.R + p.Y + p.B;

/** Connected (installed) load of one feeder per phase, kW: nameplate load
 * with no demand factor; single-phase circuits on their own phase. */
export function feederConnected(f: Feeder): PhaseKw {
  if (f.generation) return ZERO; // generation is not connected load
  if (f.cores === 2 && f.phase && f.phase !== 'RYB') return { ...ZERO, [f.phase]: f.loadKw };
  return { R: f.loadKw / 3, Y: f.loadKw / 3, B: f.loadKw / 3 };
}

/** Connected load per phase of everything fed from a board, kW. A recorded
 * existing maximum demand counts as connected load, balanced over the phases,
 * as in boardTotals; when it covers the existing load, the existing circuits
 * drawn at and below it are not counted again. `covered`: a recorded maximum
 * demand above this board already includes its existing load. */
export function connectedPhaseKw(project: Project, boardId: string, seen = new Set<string>(), covered = false): PhaseKw {
  if (seen.has(boardId)) return ZERO;
  seen.add(boardId);
  const board = boardOf(project, boardId);
  const rec = !covered && board ? recordedPQ(project, board) : undefined;
  const cov = covered || !!rec?.covers;
  const recorded: PhaseKw = rec ? { R: rec.p / 3, Y: rec.p / 3, B: rec.p / 3 } : ZERO;
  return feedersOn(project, boardId)
    .filter((f) => !(cov && f.existing && !f.feedsBoardId))
    .reduce((acc, f) => add(acc, f.feedsBoardId ? connectedPhaseKw(project, f.feedsBoardId, seen, cov) : feederConnected(f)), recorded);
}

/** The panel's own diversity factor: typed on the panel, else its own loads'
 * maximum demand ÷ connected load (not the project's). When the boards'
 * factors count in the network (panelDiversityInIb), the overall factor of
 * everything at and below the panel, so the form gives the demand its
 * incomer, busbar riser and transformer are sized on. */
export function panelDf(project: Project, board: Board): number {
  if (project.panelDiversityInIb) {
    const n = boardTotals(project, board.id);
    if (n.connectedKw > 0) return Math.round((n.demandKw / n.connectedKw) * 1000) / 1000;
  }
  if (board.mdDemandFactor !== undefined) return board.mdDemandFactor;
  // The project's demand factor for the MD forms, as on the TCL summary and riser forms.
  if (project.info?.mdDemandFactor !== undefined) return project.info.mdDemandFactor;
  const t = boardTotals(project, board.id);
  return t.connectedKw > 0 ? Math.round(Math.min(1, t.demandKw / t.connectedKw) * 100) / 100 : 1;
}

/** Panel summary for the SLD: TCL, DF and MDL = TCL × DF, kW. */
export function panelSummary(project: Project, board: Board): { tclKw: number; df: number; mdlKw: number } {
  const tclKw = sum(connectedPhaseKw(project, board.id));
  const df = panelDf(project, board);
  return { tclKw, df, mdlKw: tclKw * df };
}
