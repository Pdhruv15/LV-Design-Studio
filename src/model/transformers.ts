import type { Board, BusTie, Project, Rmu } from '../types';
import { DEWA_TRANSFORMER_KVA, projectTxSizes, typicalImpedancePct } from '../calc/txGen';
import { STANDARD_BREAKER_A } from '../calc/sizing';
import { sequence } from './hierarchyBuilder';
import { boardAndDescendants } from './edit';
import { prefixOf } from './emergency';
import { supplyPoint } from '../diagram/supplyPoint';

/** Transformers of a project. One transformer feeds one main board (MDB):
 * the main board carries its rating (sourceKva). TX-1, TX-2 … are numbered
 * in the order of the main boards. */

export { DEWA_TRANSFORMER_KVA };

/** Main boards (no upstream), in project order. */
export const mainBoards = (project: Project) => project.boards.filter((b) => !b.upstreamId);

/** "TX-2" for a main board with a transformer, by its place among the main boards with one. */
export function txTag(project: Project, mainId: string): string | undefined {
  const withTx = mainBoards(project).filter((b) => b.sourceKva);
  const i = withTx.findIndex((b) => b.id === mainId);
  return i < 0 ? undefined : `TX-${i + 1}`;
}

/** A transformer's name on the SLD: the typed reference (txRef) when set, else its number ("TX-2"). */
export function txName(project: Project, mainId: string): string | undefined {
  const tag = txTag(project, mainId);
  return tag && (project.boards.find((b) => b.id === mainId)?.txRef?.trim() || tag);
}

/** Every main board's transformer number at once ("TX-2"), numbered as txTag does. */
export const txTags = (project: Project): Map<string, string> => new Map(mainBoards(project).filter((b) => b.sourceKva).map((b, i) => [b.id, `TX-${i + 1}`]));

/** The main board a panel is ultimately fed from. */
export function mainOf(project: Project, boardId: string): Board | undefined {
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const seen = new Set<string>();
  let b = byId.get(boardId);
  while (b?.upstreamId && !seen.has(b.id)) { seen.add(b.id); b = byId.get(b.upstreamId); }
  return b;
}

/** Supply path of a panel, source first: ["TX-2 (1500 kVA)", "MDB-02", "SMDB-L5", "DB-L5-02"]. */
export function supplyChain(project: Project, boardId: string): string[] {
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const path: string[] = [];
  const seen = new Set<string>();
  for (let b = byId.get(boardId); b && !seen.has(b.id); b = b.upstreamId ? byId.get(b.upstreamId) : undefined) { seen.add(b.id); path.unshift(b.id); }
  const main = byId.get(path[0]);
  const tag = main && txTag(project, main.id);
  const source = main?.sourceKva ? `${tag} (${main.sourceKva} kVA)` : (main && supplyPoint(project, main, false)?.title) || 'Supply not set';
  return [source, ...path];
}

/** Transformer and main board rating together: kVA, typical impedance, busbar up to the ACB. */
export function withTransformer(b: Board, kva: number | undefined, voltageV: number): Board {
  if (!kva) { const { sourceKva: _k, sourceImpedancePct: _z, ...rest } = b; return rest; }
  const flcA = (kva * 1000) / (Math.sqrt(3) * voltageV);
  const acbA = STANDARD_BREAKER_A.find((a) => a >= flcA) ?? STANDARD_BREAKER_A[STANDARD_BREAKER_A.length - 1];
  return { ...b, sourceKva: kva, sourceImpedancePct: typicalImpedancePct(kva), ratedCurrentA: Math.max(b.ratedCurrentA ?? 0, acbA) };
}

/** kVA choices for a transformer: the project's size list, with the rating it already has when that is not in the list. */
export const txSizeOptions = (project: Project, current?: number): number[] =>
  [...new Set([...projectTxSizes(project), ...(current ? [current] : [])])].sort((a, b) => a - b);
/** A new kVA for a transformer form: the impedance follows to the typical value for the new size, unless it was
 * typed (it differs from the typical value of the old size). */
export function txKvaPatch(t: { sourceKva?: number; sourceImpedancePct?: number }, kva: number | undefined): { sourceKva?: number; sourceImpedancePct?: number } {
  const z = t.sourceImpedancePct, typical = z === undefined || (t.sourceKva !== undefined && Math.abs(z - typicalImpedancePct(t.sourceKva)) < 1e-9);
  return { sourceKva: kva, sourceImpedancePct: kva && typical ? typicalImpedancePct(kva) : z };
}

/** The size a new transformer starts at: 1,500 kVA when the list has it, else the largest size of the list. */
export function newTxKva(project: Project): number {
  const sizes = projectTxSizes(project);
  return sizes.includes(1500) ? 1500 : sizes[sizes.length - 1];
}

export interface TxSpec { kva: number }
export interface TxPlan { boards: Board[]; rmus: Rmu[]; ties: BusTie[]; problems: string[] }

/** New transformers, each with its own MDB; optional normally-open bus ties between pairs (TX-1/TX-2, TX-3/TX-4 …). */
/** RMU names in use (from the transformers), in order. */
export const rmuNames = (project: Project) => [...new Set(mainBoards(project).map((b) => b.rmu?.trim()).filter((x): x is string => !!x))];
/** Next free "RMU-n" names (also clear of the RMU records that feed no transformer yet). */
export function nextRmus(project: Project, count: number): string[] {
  const used = new Set([...rmuNames(project), ...(project.rmus ?? []).map((r) => r.name)]);
  let n = Math.max(0, ...[...used].map((x) => Number(/^RMU-(\d+)$/.exec(x)?.[1] ?? 0)));
  return Array.from({ length: count }, () => { let id; do { id = `RMU-${++n}`; } while (used.has(id)); used.add(id); return id; });
}
/** Set the substation a transformer is in; blank clears it. */
export const setSubstation = (project: Project, mainId: string, name: string): Project =>
  ({ ...project, boards: project.boards.map((b) => { if (b.id !== mainId) return b; const { substation: _s, ...rest } = b; return name.trim() ? { ...rest, substation: name.trim() } : rest; }) });
/** Set the RMU feeding a transformer (main board); blank clears it. */
export const setRmu = (project: Project, mainId: string, rmu: string | undefined): Project =>
  ({ ...project, boards: project.boards.map((b) => { if (b.id !== mainId) return b; const { rmu: _r, ...rest } = b; return rmu ? { ...rest, rmu } : rest; }) });

export function planTransformers(project: Project, specs: TxSpec[], ties: boolean, perRmu: 1 | 2 = 1, substation?: string): TxPlan {
  const problems: string[] = [];
  if (!specs.length) problems.push('Enter at least one transformer');
  if (specs.length > 15) problems.push('15 transformers at most');
  const M = prefixOf(project, 'MDB');
  const seq = sequence({ ...project, boards: project.boards }, M, specs.length);
  const rmuIds = nextRmus(project, Math.ceil(specs.length / perRmu));
  const ss = substation?.trim() || undefined;
  const boards = specs.map((s, i) => withTransformer({ id: `${M}-${seq(i + 1)}`, name: `${M}-${seq(i + 1)}`, kind: 'MDB', rmu: rmuIds[Math.floor(i / perRmu)], ...(ss ? { substation: ss } : {}) }, s.kva, project.voltageV));
  const rmus: Rmu[] = rmuIds.map((name, ri) => {
    const count = Math.min(perRmu, specs.length - ri * perRmu);
    return { name, config: count >= 2 ? 'RRTT' : 'RRT', ...(ss ? { substation: ss } : {}) };
  });
  const taken = new Set(project.boards.map((b) => b.id));
  const clash = boards.filter((b) => taken.has(b.id));
  if (clash.length) problems.push(`Already in the project: ${clash.map((b) => b.id).join(', ')}`);
  const tieList: BusTie[] = [];
  if (ties) for (let i = 0; i + 1 < boards.length; i += 2) {
    const a = boards[i], b = boards[i + 1];
    tieList.push({ id: `BC-${a.id}-${b.id}`, a: a.id, b: b.id, ratingA: Math.min(a.ratedCurrentA ?? 0, b.ratedCurrentA ?? 0) });
  }
  return { boards, rmus, ties: tieList, problems };
}

export function applyTransformers(project: Project, plan: TxPlan): Project {
  if (plan.problems.length) throw new Error(plan.problems[0]);
  const existing = project.rmus ?? [];
  const added = plan.rmus.filter((r) => !existing.some((e) => e.name === r.name));
  const rmus = added.length ? [...existing, ...added].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) : existing;
  return {
    ...project,
    boards: [...project.boards, ...plan.boards],
    ...(rmus.length ? { rmus } : {}),
    ...(plan.ties.length ? { ties: [...(project.ties ?? []), ...plan.ties] } : {})
  };
}

/** Set (or clear) the transformer of a main board. */
export const setTransformer = (project: Project, mainId: string, kva: number | undefined): Project =>
  ({ ...project, boards: project.boards.map((b) => (b.id === mainId ? withTransformer(b, kva, project.voltageV) : b)) });

/** Move panels (with everything below them) to another board; their incomers go with them, lengths to check. */
export function moveUnder(project: Project, ids: string[], parentId: string): Project {
  const move = new Set(ids.filter((id) => id !== parentId && !boardAndDescendants(project, id).has(parentId)));
  if (!move.size) return project;
  return {
    ...project,
    boards: project.boards.map((b) => (move.has(b.id) ? { ...b, upstreamId: parentId } : b)),
    feeders: project.feeders.map((f) => (f.feedsBoardId && move.has(f.feedsBoardId) ? { ...f, boardId: parentId, lengthToCheck: true } : f))
  };
}
