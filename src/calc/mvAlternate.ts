import type { Board, GridSource, MvLoop, Project } from '../types';
import { mvIslandFormed } from './mvSources';
import { importedSupply } from './importedSupply';

/** Primary selective: which alternate feeders count, and the supplies a feeder or a main board can be fed from. Kept apart
 * from the calculation modules that use it (of theirs it takes only the island test). */

/** One incoming (ring) way, as `rmuWays` counts them. */
const oneWay = (config?: string) => !!config && [...config.toUpperCase()].filter((x) => x === 'R' || x === 'V').length < 2;

export type AlternateProblem = 'same' | 'rt' | 'not-radial' | 'kv' | 'supply-off';
export interface Alternate {
  rmu: string;
  normal: MvLoop;
  alt: MvLoop;
  /** Why the alternate is not counted; absent = it is. */
  problem?: AlternateProblem;
  /** The feeder that is not radial, for 'not-radial'. */
  notRadial?: MvLoop;
}

/** The grid source a loop is fed from; undefined for a loop fed by an MV source or a transformer. */
export function feederGrid(project: Project, loop: MvLoop): GridSource | undefined {
  const kind = loop.feedKind ?? (loop.mvSourceId ? 'mv-source' : loop.txBoardId ? 'transformer' : 'grid');
  if (kind !== 'grid' && kind !== 'mv-switchboard') return undefined;
  const list = project.gridSources ?? [];
  return list.find((g) => g.id === loop.sourceId) ?? list[0];
}

export function feederKv(project: Project, loop: MvLoop): number {
  if (loop.kv && loop.kv > 0) return loop.kv;
  const list = project.gridSources ?? [];
  const kv = (list.find((g) => g.id === loop.sourceId) ?? list[0])?.kv;
  return kv && kv > 0 ? kv : 11;
}

/** A supply that is off with nothing on its MV bus to hold an island. Off but held by its own generators, it is live. */
export const supplyLost = (project: Project, g: GridSource): boolean => !!g.off && !mvIslandFormed(project, g.id);

/** What supplies a feeder, for the "one supply out" case: the grid source, or its bus section while the coupler is open. */
export function feederSupply(project: Project, loop: MvLoop): { key: string; name: string } {
  const g = feederGrid(project, loop);
  if (!g) {
    const key = loop.mvSourceId ? `mv:${loop.mvSourceId}` : `tx:${loop.txBoardId ?? loop.id}`;
    return { key, name: (project.mvSources ?? []).find((s) => s.id === loop.mvSourceId)?.name ?? loop.txBoardId ?? loop.name };
  }
  const section = loop.section ?? 'A';
  return g.couplerOpen ? { key: `${g.id}:${section}`, name: `${g.name || g.id} bus ${section}` } : { key: g.id, name: g.name || g.id };
}

/** The alternate entered on an RMU that is on a loop, with why it is not counted. Undefined with none entered. */
export function alternateOf(project: Project, name: string): Alternate | undefined {
  const rec = project.rmus?.find((r) => r.name === name.trim());
  if (!rec?.altLoopId) return undefined;
  const loop = (id?: string) => project.mvLoops?.find((l) => l.id === id);
  const normal = loop(rec.loopId), alt = loop(rec.altLoopId);
  if (!normal || !alt) return undefined;
  const notRadial = [normal, alt].find((l) => l.networkType !== 'radial');
  const altGrid = feederGrid(project, alt);
  const problem: AlternateProblem | undefined = normal.id === alt.id ? 'same'
    : oneWay(rec.config) ? 'rt'
      : notRadial ? 'not-radial'
        : Math.abs(feederKv(project, normal) - feederKv(project, alt)) > 1e-9 ? 'kv'
          : altGrid && supplyLost(project, altGrid) ? 'supply-off' : undefined;
  return { rmu: rec.name, normal, alt, ...(problem ? { problem } : {}), ...(problem === 'not-radial' ? { notRadial } : {}) };
}

/** The alternate that counts. */
export function usableAlternate(project: Project, name: string): Alternate | undefined {
  const a = alternateOf(project, name);
  return a && !a.problem ? a : undefined;
}

/** Has a fault level entered (any of the maximum fields). */
const hasLevel = (g: GridSource) => !!((g.faultMva && g.faultMva > 0) || (g.faultKa && g.faultKa > 0));

/** The two supplies of an RMU that can change over to a feeder from another one: its normal feeder's (a changeover is
 * worked from the feeders, not the RMU's recorded source) and the alternate's. A supply that is off but held by its own
 * generators counts as live. With the normal supply lost the RMU runs on the alternate, so both are that one. Undefined
 * with no such changeover, with the alternate's supply lost, or when the alternate's has no fault level while the normal
 * one has. */
export function changeoverOfRmu(project: Project, name: string): { normal: GridSource; other: GridSource } | undefined {
  const a = usableAlternate(project, name);
  if (!a) return undefined;
  const normal = feederGrid(project, a.normal), other = feederGrid(project, a.alt);
  if (!normal || !other || other.id === normal.id) return undefined; // a lost alternate is not usable
  if (supplyLost(project, normal)) return { normal: other, other };
  const levelled = (g: GridSource) => !!g.off || hasLevel(g); // an island's level is its generators'
  return levelled(other) || !levelled(normal) ? { normal, other } : undefined;
}

/** `changeoverOfRmu` for a main board's RMU. */
export function changeoverSources(project: Project, board: Board): { normal: GridSource; other: GridSource } | undefined {
  const imported = importedSupply(project, board.id);
  if (imported) return imported.other ? { normal: imported.normal, other: imported.other } : undefined;
  const name = board.rmu?.trim();
  return name ? changeoverOfRmu(project, name) : undefined;
}

/** The project as normally fed (no changeover): what the MV bus studies and motor starting work from. */
export function asNormallyFed(project: Project): Project {
  const pkg = project.mvSupply;
  const own = project.rmus?.some((r) => r.altLoopId), imported = pkg?.transformers.some((t) => t.alternateSupplyId);
  if (!own && !imported) return project;
  return {
    ...project,
    ...(own ? { rmus: project.rmus!.map(({ altLoopId: _a, ...r }) => r) } : {}),
    ...(imported ? { mvSupply: { ...pkg!, transformers: pkg!.transformers.map(({ alternateSupplyId: _s, ...t }) => t) } } : {})
  };
}
