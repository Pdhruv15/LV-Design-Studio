import type { Board, Project, StandbyTx } from '../types';
import { STANDARD_BREAKER_A } from '../calc/sizing';
import { rmuTeeOffs } from '../calc/hvSupply';
import { txName } from './transformers';

/** A standby transformer on the main LV panel it backs up. It has no board of its own: a normally open incomer to each
 * busbar section it can feed, interlocked with the sections' own incomers, so it carries nothing in normal running and
 * never runs in parallel or on two sections. When a transformer is out, that section's incomer opens and the standby's
 * breaker to it closes. */

const SQRT3 = Math.sqrt(3);
const clean = (s?: string) => s?.trim() || undefined;

/** Ratings offered for a standby transformer, kVA. */
const STANDBY_KVA = [315, 400, 500, 630, 800, 1000, 1250, 1500, 1600, 2000, 2500];

/** The standby transformer that can feed this main board. */
export const standbyFor = (project: Project, boardId: string): StandbyTx | undefined => project.standbyTxs?.find((s) => s.boards.includes(boardId));

/** The standby transformers with a section among `ids` (a part or sheet of the project). */
export const standbysOn = (project: Project, ids: Set<string>): StandbyTx[] | undefined => project.standbyTxs?.filter((s) => s.boards.some((b) => ids.has(b)));

/** Its breakers' rating for a transformer of `kva`: the next standard size above its rated current. */
export function standbyBreakerA(kva: number, voltageV: number): number {
  const flc = (kva * 1000) / (SQRT3 * voltageV);
  return STANDARD_BREAKER_A.find((a) => a >= flc - 1e-6) ?? STANDARD_BREAKER_A[STANDARD_BREAKER_A.length - 1];
}
export const standbyRatings = (kva: number): string[] => [...new Set([...STANDBY_KVA, kva])].sort((a, b) => a - b).map((x) => `${x} kVA`);

const fed = (b: Board) => !b.upstreamId && !!b.sourceKva;

/** The sections a standby transformer added at `boardId` would feed: every main board with a transformer in its
 * substation; with none named, the board and the one coupled to it (else the next main board with a transformer). */
export function standbySections(project: Project, boardId: string): Board[] {
  const here = project.boards.find((b) => b.id === boardId);
  if (!here || !fed(here) || standbyFor(project, boardId)) return [];
  const free = project.boards.filter((b) => fed(b) && !standbyFor(project, b.id));
  const ss = clean(here.substation);
  if (ss) return free.filter((b) => clean(b.substation) === ss);
  const tie = (project.ties ?? []).find((t) => t.a === boardId || t.b === boardId);
  const mate = free.find((b) => tie && b.id === (tie.a === boardId ? tie.b : tie.a)) ?? free.find((b) => b.id !== boardId && !clean(b.substation));
  return free.filter((b) => b === here || b === mate);
}

/** Adds a standby transformer for these main boards: as large as the largest it backs up, on an RMU of theirs with a
 * free tee-off. A bus coupler between them goes, as the standby takes its place (`removed`). */
export function addStandby(project: Project, boardIds: string[]): { project: Project; standby?: StandbyTx; removed: string[] } {
  const boards = project.boards.filter((b) => boardIds.includes(b.id) && fed(b));
  if (!boards.length) return { project, removed: [] };
  const big = boards.reduce((m, b) => (b.sourceKva! > m.sourceKva! ? b : m));
  const used = new Set([...project.boards.map((b) => b.id), ...(project.standbyTxs ?? []).map((s) => s.id)]);
  const base = `${txName(project, boards[0].id) ?? 'TX'}S`;
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}${n}`;
  const rmus = [...new Set(boards.map((b) => clean(b.rmu)).filter((r): r is string => !!r))];
  const tees = (r: string) => project.boards.filter((b) => !b.upstreamId && clean(b.rmu) === r).length + standbyTees(project, r);
  const rmu = rmus.find((r) => tees(r) < rmuTeeOffs(project, r)) ?? rmus[0];
  const standby: StandbyTx = {
    id, boards: boards.map((b) => b.id), sourceKva: big.sourceKva!, ratingA: standbyBreakerA(big.sourceKva!, project.voltageV),
    ...(big.sourceImpedancePct ? { sourceImpedancePct: big.sourceImpedancePct } : {}), ...(big.vectorGroup ? { vectorGroup: big.vectorGroup } : {}),
    ...(big.sourcePrimaryKv ? { sourcePrimaryKv: big.sourcePrimaryKv } : {}), ...(rmu ? { rmu } : {}),
    ...(clean(boards[0].substation) ? { substation: clean(boards[0].substation) } : {})
  };
  const on = new Set(standby.boards);
  const gone = (project.ties ?? []).filter((t) => on.has(t.a) && on.has(t.b));
  return {
    project: { ...project, standbyTxs: [...(project.standbyTxs ?? []), standby], ...(gone.length ? { ties: project.ties!.filter((t) => !gone.includes(t)) } : {}) },
    standby, removed: gone.map((t) => t.id)
  };
}

export const updateStandby = (project: Project, id: string, patch: Partial<Omit<StandbyTx, 'id'>>): Project => ({
  ...project, standbyTxs: (project.standbyTxs ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s))
});
export function removeStandby(project: Project, id: string): Project {
  const { standbyTxs, ...rest } = project;
  const left = (standbyTxs ?? []).filter((s) => s.id !== id);
  return left.length ? { ...rest, standbyTxs: left } : rest;
}

/** Standby transformers without the main boards that are gone; one with none left goes too. */
export const keepStandbys = (list: StandbyTx[], has: (boardId: string) => boolean): StandbyTx[] =>
  list.map((s) => (s.boards.every(has) ? s : { ...s, boards: s.boards.filter(has) })).filter((s) => s.boards.length > 0);

/** Tee-offs of an RMU taken by standby transformers. */
export const standbyTees = (project: Project, rmu: string): number => (project.standbyTxs ?? []).filter((s) => clean(s.rmu) === rmu.trim()).length;

/** A standby transformer as the main board it would be, for what places or describes a transformer from its board. */
export const standbyAsBoard = (s: StandbyTx): Board => ({
  id: s.id, name: s.id, txRef: s.id, sourceKva: s.sourceKva, sourceImpedancePct: s.sourceImpedancePct, vectorGroup: s.vectorGroup,
  sourcePrimaryKv: s.sourcePrimaryKv, rmu: s.rmu, substation: s.substation
});

/** The project with each standby transformer as a main board after the first section it feeds, so the MV side gives it
 * a tee-off and room of its own. The other transformers keep their names. Only for drawing and listing the MV side:
 * nothing is calculated from it. The project itself when it has none. */
export function withStandbyUnits(project: Project): Project {
  const list = project.standbyTxs;
  if (!list?.length) return project;
  const boards = project.boards.flatMap((b) => {
    const own = fed(b) ? { ...b, txRef: txName(project, b.id) } : b;
    return [own, ...list.filter((s) => project.boards.find((x) => s.boards.includes(x.id)) === b).map(standbyAsBoard)];
  });
  return { ...project, boards };
}
