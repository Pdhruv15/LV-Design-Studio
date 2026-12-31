import type { Board, Feeder, Project } from '../types';
import { incomerPhaseKw, type PhaseKw } from './loadSchedule';
import { aggregateFactorOf, boardOf, feedersOn } from './network';
import { isLaDb, isLaPanel } from './laTags';
import { recordedPQ } from '../model/existing';
import { normalTotals } from './summary';
import { dutyOf, fireLoad } from './circuitDuty';

/** Connected load and maximum demand of a panel (TCL, DF, MD = TCL × DF) —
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
export const connectedPhaseKw = (project: Project, boardId: string): PhaseKw => phaseWalk(project, boardId, () => true, new Set(), false);

/** The connected load that runs in normal operation: without the standby and fire-only units. */
export const runningPhaseKw = (project: Project, boardId: string): PhaseKw => phaseWalk(project, boardId, (f) => dutyOf(f) === 'always', new Set(), false);

function phaseWalk(project: Project, boardId: string, keep: (f: Feeder) => boolean, seen: Set<string>, covered: boolean): PhaseKw {
  if (seen.has(boardId)) return ZERO;
  seen.add(boardId);
  const board = boardOf(project, boardId);
  const rec = !covered && board ? recordedPQ(project, board) : undefined;
  const cov = covered || !!rec?.covers;
  const recorded: PhaseKw = rec ? { R: rec.p / 3, Y: rec.p / 3, B: rec.p / 3 } : ZERO;
  return feedersOn(project, boardId)
    .filter((f) => !(cov && f.existing && !f.feedsBoardId) && keep(f))
    .reduce((acc, f) => add(acc, f.feedsBoardId ? incomerPhaseKw(project, f, phaseWalk(project, f.feedsBoardId, keep, seen, cov)) : feederConnected(f)), recorded);
}

/** The panel's own diversity factor: typed on the panel, else its own loads'
 * maximum demand ÷ connected load that runs (not the project's). When the boards'
 * factors count in the network (panelDiversityInIb), the overall factor of
 * everything at and below the panel, so the form gives the demand its
 * incomer, busbar riser and transformer are sized on. */
export function panelDf(project: Project, board: Board): number {
  const own = ownMdKw(project, board);
  if (own !== undefined) { const kw = sum(runningPhaseKw(project, board.id)); return kw > 0 ? Math.round((own / kw) * 1000) / 1000 : 1; }
  const runs = () => sum(runningPhaseKw(project, board.id));
  if (project.panelDiversityInIb) {
    const n = normalTotals(project, board.id), kw = runs();
    if (kw > 0) return Math.round((n.demandKw / aggregateFactorOf(board) / kw) * 1000) / 1000;
  }
  if (board.mdDemandFactor !== undefined) return board.mdDemandFactor;
  // The project's demand factor for the MD forms, as on the TCL summary and riser forms.
  if (project.info?.mdDemandFactor !== undefined) return project.info.mdDemandFactor;
  const t = normalTotals(project, board.id), kw = runs();
  return kw > 0 ? Math.round(Math.min(1, t.demandKw / aggregateFactorOf(board) / kw) * 100) / 100 : 1;
}

/** MD of a panel or a villa or flat DB made from the load assessment: the sum of its loads, each after its own demand factor, before the
 * diversity of the aggregate MD. Undefined for any other board, and where a DF is typed on the panel. */
export function ownMdKw(project: Project, board: Board): number | undefined {
  if (!(isLaPanel(board) || isLaDb(board)) || board.mdDemandFactor !== undefined) return undefined;
  return normalTotals(project, board.id).demandKw / aggregateFactorOf(board);
}

/** Panel summary for the SLD: TCL, DF and MD = TCL × DF, kW. Standby and fire-only units are in the TCL but not the MD;
 * the DF is then the overall MD ÷ TCL. A board with only fire-only loads gives them as its own MD, which its
 * feeder is sized for (the board above does not count it). `aggregateKw`: MD × diversity, on a main board made from
 * the load assessment only. */
export interface PanelSummary { tclKw: number; df: number; mdlKw: number; aggregateKw?: number }
export function panelSummary(project: Project, board: Board): PanelSummary {
  const tclKw = sum(connectedPhaseKw(project, board.id));
  const df = panelDf(project, board);
  const runKw = sum(runningPhaseKw(project, board.id));
  const mdKw = ownMdKw(project, board) ?? runKw * df, k = aggregateFactorOf(board);
  const onlyRuns = Math.abs(tclKw - runKw) < 1e-9, fire = !onlyRuns && (project.fireMode || runKw < 1e-9) ? fireLoad(project, board.id).p : 0;
  const mdlKw = mdKw + fire;
  return { tclKw, df: onlyRuns ? df : tclKw > 0 ? mdlKw / tclKw : 1, mdlKw, ...(k < 1 ? { aggregateKw: mdKw * k + fire } : {}) };
}
