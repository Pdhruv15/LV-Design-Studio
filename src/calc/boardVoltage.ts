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

/** Distinct positive board voltages in the project (descending, V), falling back to `[project.voltageV]`. */
export function systemVoltagesV(project: { voltageV: number; boards?: Board[] }): number[] {
  const vs = new Set<number>();
  if (positive(project.voltageV)) vs.add(project.voltageV);
  for (const b of project.boards ?? []) {
    const v = boardVoltageV(project, b.id);
    if (positive(v)) vs.add(v);
  }
  return [...vs].sort((a, b) => b - a);
}

/** Single voltage as "400 V", multi-voltage networks as "11 kV / 400 V". */
export function systemVoltageText(project: { voltageV: number; boards?: Board[] }): string {
  const vs = systemVoltagesV(project);
  if (vs.length <= 1) return `${vs[0] ?? project.voltageV} V`;
  return vs.map((v) => (v >= 1000 ? `${+(v / 1000).toFixed(3)} kV` : `${v} V`)).join(' / ');
}
