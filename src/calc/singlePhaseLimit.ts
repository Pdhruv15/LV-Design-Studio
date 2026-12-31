import type { Board, Project } from '../types';
import { isSinglePhaseBoard } from './boardPhases';
import { designCurrentA } from './electrical';
import { fig } from '../util/format';

/** Largest current (A) of a board on a single-phase supply before the app suggests three phases: a common practice figure,
 * not a rule of a standard. Each supply authority sets its own, so the project can change it. */
export const DEFAULT_SINGLE_PHASE_LIMIT_A = 40;

/** The project's limit (A): the typed positive value, else 40 A. */
export const singlePhaseLimitA = (project: Pick<Project, 'singlePhaseLimitA'>): number => {
  const v = project.singlePhaseLimitA;
  return v !== undefined && Number.isFinite(v) && v > 0 ? v : DEFAULT_SINGLE_PHASE_LIMIT_A;
};

/** The warning for a board whose single-phase supply carries more than the limit, or undefined. A warning only: it changes no result. */
export function singlePhaseWarning(project: Project, board: Board): string | undefined {
  if (!board.upstreamId || !isSinglePhaseBoard(project, board.id)) return undefined;
  const cable = project.feeders.find((f) => f.feedsBoardId === board.id && f.boardId === board.upstreamId)!;
  const a = designCurrentA(cable, project), limit = singlePhaseLimitA(project);
  return a > limit + 1e-9 ? `${fig.current(a)} A on a single-phase supply, above ${limit} A — consider three-phase` : undefined;
}
