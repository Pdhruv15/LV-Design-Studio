import type { Feeder, Project } from '../types';
import type { BusRiser } from './busbar';
import { perProject } from './network';

/** Rated diversity factor for a number of circuits (IEC 61439-6 / 61439-1 Table 101). */
export const iecDiversity = (circuits: number) => (circuits <= 1 ? 1 : circuits <= 3 ? 0.9 : circuits <= 5 ? 0.8 : circuits <= 9 ? 0.7 : 0.6);

/** The riser's diversity and the rule it came from: typed, else the chosen rule, else 'forms' (1.0) when
 * every floor is a board and IEC 61439-6 by tap-offs otherwise. */
export function riserDiversityOf(project: Project, r: BusRiser, tapOffs: number): { value: number; rule: 'typed' | 'forms' | 'iec'; allBoards: boolean } {
  const allBoards = r.floors.length > 0 && r.floors.every((f) => !!f.boardId && project.boards.some((b) => b.id === f.boardId));
  if (r.diversity !== undefined) return { value: r.diversity, rule: 'typed', allBoards };
  const rule = r.diversityRule ?? (allBoards ? 'forms' : 'iec');
  return { value: rule === 'forms' ? 1 : iecDiversity(tapOffs), rule, allBoards };
}

/** Tap-offs of a riser that carry a load of their own, for its diversity: a repeated floor counts as often as it repeats; a board
 * already on another floor, and a floor whose board is not in the project (with no kW typed), do not count. */
export function loadedTapOffsOf(project: Project, r: BusRiser): number {
  const seen = new Set<string>();
  return r.floors.reduce((n, f) => {
    if (f.boardId) {
      if (!project.boards.some((b) => b.id === f.boardId)) { if (!f.kw) return n; } else if (seen.has(f.boardId)) return n;
      seen.add(f.boardId);
    }
    return n + Math.max(1, Math.round(f.count ?? 1));
  }, 0);
}

/** Part of a feeder's demand that the board it starts from counts: the diversity between the floors of its busbar riser,
 * where the riser is ticked to count at its source board (`diversityInSource`); 1 for every other feeder. The tap-off,
 * its cable and the floor's own board keep the full demand. Fire-only loads are added in full, as for boardDiversity. */
export function riserShare(project: Project, f: Pick<Feeder, 'boardId' | 'feedsBoardId'>): number {
  if (!f.feedsBoardId || !project.busRisers?.some((r) => r.diversityInSource)) return 1;
  return perProject(project, 'riserShares', () => {
    const out = new Map<string, number>();
    for (const r of project.busRisers!) {
      const n = loadedTapOffsOf(project, r); // not a number (a floor's count is not valid): no diversity
      const k = r.diversityInSource && r.sourceBoardId && Number.isFinite(n) ? riserDiversityOf(project, r, n).value : 1;
      if (Number.isFinite(k) && k > 0 && k < 1) for (const x of r.floors) if (x.boardId && !out.has(`${r.sourceBoardId}>${x.boardId}`)) out.set(`${r.sourceBoardId}>${x.boardId}`, k);
    }
    return out;
  }).get(`${f.boardId}>${f.feedsBoardId}`) ?? 1;
}
