import type { Project } from '../types';
import { rmuRecord, rmuWays } from '../calc/hvSupply';
import { substationSchedule, type SubstationScheduleRow, type SubstationScheduleTx } from '../calc/substationSchedule';
import { addTransformerOnRmu } from './mvGrow';
import { assignRmuLoop } from './mvLoops';
import type { DropResult } from './sldEdit';
import { addSubstation, renameSubstation, substationRows } from './substations';
import { nextRmus, rmuNames, setSubstation, setTransformer } from './transformers';
import { updateRmu } from './hvSupply';

/** The rows of MV side → Substations: one per transformer, grouped substation → RMU, and the edits that grid makes
 * beyond the single-cell ones (a transformer inserted below a row, a substation made from the blank row, empty
 * substations dropped when the page is left). */

const key = (s: string) => s.trim().toLowerCase();
const clean = (s?: string) => s?.trim() || undefined;
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export interface GridTx extends SubstationScheduleTx {
  /** T1, T2, T3 by order within its RMU. */
  way: string;
  /** The main board it feeds. */
  feeds: string;
}
export interface GridRmu {
  /** Undefined for the transformers of a substation that are on no RMU. */
  name?: string;
  config?: string;
  txs: GridTx[];
  /** Tee-offs of the configuration (undefined while none is entered). */
  tOffs?: number;
  /** Transformer units on it. */
  used: number;
}
export interface GridSubstation {
  name: string;
  /** False for the "No substation" group. */
  named: boolean;
  loopId?: string;
  loopName?: string;
  /** A normally open switch here cuts off RMUs of a radial feeder. */
  cutOff?: string;
  rmus: GridRmu[];
  total: SubstationScheduleRow;
  /** Grid rows this substation takes (every RMU takes at least one). */
  rowCount: number;
}
export interface SubstationGridData { substations: GridSubstation[]; limitPct: number; total: ReturnType<typeof substationSchedule>['total']; loops: number }

export function substationGrid(project: Project): SubstationGridData {
  const sched = substationSchedule(project);
  const rows = substationRows(project);
  const boards = new Map(project.boards.map((b) => [b.id, b]));
  const loops = project.mvLoops ?? [];
  const substations = sched.rows.map((total): GridSubstation => {
    const rec = total.named ? rows.find((r) => key(r.name) === key(total.name)) : undefined;
    const txs = total.transformers;
    const names = new Set<string>(rec?.rmus.map((m) => m.name));
    for (const t of txs) { const m = clean(boards.get(t.boardId)?.rmu); if (m) names.add(m); }
    const rmus: GridRmu[] = [...names].sort(byName).map((name) => {
      const config = clean(rmuRecord(project, name)?.config)?.toUpperCase();
      const mine = txs.filter((t) => clean(boards.get(t.boardId)?.rmu) === name);
      return {
        name, config, tOffs: config ? rmuWays(config).tOff : undefined, used: mine.reduce((n, t) => n + t.units, 0),
        txs: mine.map((t, i) => ({ ...t, way: `T${i + 1}`, feeds: boards.get(t.boardId)?.name || t.boardId }))
      };
    });
    const loose = txs.filter((t) => !clean(boards.get(t.boardId)?.rmu));
    if (loose.length) rmus.push({ txs: loose.map((t, i) => ({ ...t, way: `T${i + 1}`, feeds: boards.get(t.boardId)?.name || t.boardId })), used: loose.reduce((n, t) => n + t.units, 0) });
    const loopId = rmus.map((m) => (m.name ? clean(rmuRecord(project, m.name)?.loopId) : undefined)).find((x) => x);
    const cutOff = rec?.checks.find((c) => c.code === 'radial-cut')?.text;
    return {
      ...(cutOff ? { cutOff } : {}),
      name: total.name, named: total.named, loopId, loopName: loops.find((l) => l.id === loopId)?.name, rmus, total,
      rowCount: rmus.reduce((n, m) => n + Math.max(1, m.txs.length), 0) || 1
    };
  });
  return { substations, limitPct: sched.limitPct, total: sched.total, loops: loops.length };
}

/** "1000 × 2, 800": equal units grouped, largest group order kept as first seen. */
export function ratingText(txs: Pick<SubstationScheduleTx, 'kva' | 'units'>[]): string {
  const counts = new Map<number, number>();
  for (const t of txs) if (t.kva) counts.set(t.kva, (counts.get(t.kva) ?? 0) + t.units);
  return [...counts].map(([k, n]) => (n > 1 ? `${k} × ${n}` : `${k}`)).join(', ');
}

/** The reason in words for a substation's status cell. */
export function statusOf(r: SubstationScheduleRow, limitPct: number): { text: string; reason: string } {
  if (r.loadingPct !== undefined && r.loadingPct > limitPct) return { text: 'over limit', reason: `Loading ${r.loadingPct.toFixed(1)} % is over the ${limitPct} % limit` };
  if (r.n1LoadingPct !== undefined && r.n1LoadingPct > 100) return { text: 'N−1 over', reason: `With the largest unit out the demand is ${r.n1LoadingPct.toFixed(1)} % of what is left` };
  if (r.firmKva === undefined && r.installedKva > 0) return { text: 'single unit', reason: 'One unit: no N−1 cover' };
  if (r.loadingPct === undefined) return { text: '—', reason: 'No transformer rating or demand yet' };
  return { text: '✓', reason: 'Within the loading limit and N−1' };
}

/** A substation's status cell: the radial feeder error, else what its loading says. */
export function substationStatus(s: GridSubstation, limitPct: number): { text: string; reason: string } {
  return s.cutOff ? { text: s.cutOff, reason: 'A normally open switch on a radial feeder leaves the RMUs after it without supply' } : statusOf(s.total, limitPct);
}

/** A new transformer below this one: on the same RMU, which grows RRT → RRTT → RRTTT; when that RMU is full (RRTTT,
 * three transformers) a second RMU in the same substation and loop ("RMU-1B") takes it. It starts at the rating of the
 * row above. */
export function insertTransformerBelow(project: Project, boardId: string): DropResult {
  const b = project.boards.find((x) => x.id === boardId);
  const rmu = clean(b?.rmu);
  if (!b || !rmu) return { project, message: 'Put this transformer on an RMU first' };
  let p = project;
  let on = rmu;
  let r = addTransformerOnRmu(p, on);
  let extra = '';
  if (r.project === p) {
    const taken = new Set([...rmuNames(project), ...(project.rmus ?? []).map((m) => m.name)]);
    on = taken.has(`${rmu}B`) ? nextRmus(project, 1)[0] : `${rmu}B`;
    const ss = clean(b.substation) ?? clean(rmuRecord(project, rmu)?.substation);
    p = updateRmu(p, on, { config: 'RRT', ...(ss ? { substation: ss } : {}) });
    const loop = clean(rmuRecord(project, rmu)?.loopId);
    if (loop) p = assignRmuLoop(p, on, loop);
    r = addTransformerOnRmu(p, on);
    if (r.project === p) return { project, message: r.message };
    extra = ` · ${rmu} is full, so on a new RMU ${on}`;
  }
  const id = r.select?.id;
  let next = r.project;
  if (id) {
    if (clean(b.substation)) next = setSubstation(next, id, b.substation!);
    if (b.sourceKva) next = setTransformer(next, id, b.sourceKva);
  }
  return { project: next, ...(r.select ? { select: r.select } : {}), message: `${r.message}${extra}` };
}

/** A substation made from the grid's blank row; a name another substation has is refused. */
export function createSubstation(project: Project, name: string): { project: Project; name?: string; problem?: string } {
  const t = name.trim();
  if (!t) return { project };
  if (substationRows(project).some((r) => key(r.name) === key(t))) return { project, problem: `${t} is already a substation` };
  const a = addSubstation(project);
  const r = renameSubstation(a.project, a.name, t);
  return r.problem ? { project, problem: r.problem } : { project: r.project, name: t };
}

/** Drops the substation records nothing uses: no RMU, no main board and no location set. The same project when none. */
export function pruneEmptySubstations(project: Project): Project {
  const recs = project.substations;
  if (!recs?.length) return project;
  const used = new Set([...(project.rmus ?? []).map((r) => key(r.substation ?? '')), ...project.boards.map((b) => key(b.substation ?? ''))]);
  const keep = recs.filter((s) => used.has(key(s.name)) || !!s.building?.trim() || !key(s.name));
  if (keep.length === recs.length) return project;
  const { substations: _s, ...rest } = project;
  return keep.length ? { ...rest, substations: keep } : rest;
}

