import type { Board, Feeder } from '../types';

// The voltage of a board. Types only, so the calculations in electrical.ts can read it without an import cycle.

const positive = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** Per board list (boards are replaced, not edited in place): null when no board has its own voltage, else the boards by id.
 * A project without board voltages, which is every existing one, then answers at once, with no search. */
const lookups = new WeakMap<Board[], Map<string, Board> | null>();
function lookupOf(boards: Board[]): Map<string, Board> | null {
  let m = lookups.get(boards);
  if (m === undefined) {
    m = boards.some((b) => positive(b.voltageV)) ? new Map(boards.map((b) => [b.id, b])) : null;
    lookups.set(boards, m);
  }
  return m;
}

/** The voltage of a board, V: its own, else the board above's, else the project's. */
export function boardVoltageV(project: { voltageV: number; boards?: Board[] }, boardId: string): number {
  const byId = project.boards ? lookupOf(project.boards) : null;
  if (!byId) return project.voltageV;
  const seen = new Set<string>();
  for (let b = byId.get(boardId); b && !seen.has(b.id); b = b.upstreamId ? byId.get(b.upstreamId) : undefined) {
    seen.add(b.id);
    if (positive(b.voltageV)) return b.voltageV;
  }
  return project.voltageV;
}

/** The voltage a feeder's cable runs at, V: the board it leaves, or, behind an in-line transformer, the board it feeds. */
export const feederVoltageV = (project: { voltageV: number; boards?: Board[] }, f: Pick<Feeder, 'boardId' | 'feedsBoardId' | 'inlineTx'>): number =>
  boardVoltageV(project, f.inlineTx && f.feedsBoardId ? f.feedsBoardId : f.boardId);

/** The factor from the cable's side to the breaker's side of a feeder, Vs / Vp: 1 unless the feeder has an in-line transformer. The cable
 * runs at the secondary voltage Vs; the breaker sits on the board above, at Vp, so its current is the cable's current × Vs / Vp. */
export const breakerSideRatio = (project: { voltageV: number; boards?: Board[] }, f: Pick<Feeder, 'boardId' | 'feedsBoardId' | 'inlineTx'>): number =>
  f.inlineTx && f.feedsBoardId ? boardVoltageV(project, f.feedsBoardId) / boardVoltageV(project, f.boardId) : 1;
