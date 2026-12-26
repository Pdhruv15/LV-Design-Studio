import type { Project } from '../types';
import { feederGrid, supplyLost, usableAlternate, type Alternate } from '../calc/mvAlternate';
import { rmuWays } from '../calc/hvSupply';
import { ssRank, type MvPlan, type RingItem } from '../diagram/mvArrangement';
import { networkTypeOf, radialOpening, type RouteItem } from './mvRadial';

/** Primary selective: an RMU on a normal radial feeder that can be changed over to a second one (`Rmu.altLoopId`; which
 * ones count: calc/mvAlternate). This module has the RMUs each feeder's cable runs through, in order, and the edits' words. */

/** Each loop's points in the order its cable runs: its own RMUs and transformers, and on a radial feeder the RMUs that
 * can change over to it, all in substation order (read backwards when the feeder is `reverse`). A loop with neither is
 * the ring as `mvPlan` has it. */
export function feederRoutes(project: Project, plan: MvPlan): Map<string, RouteItem[]> {
  const own = new Map<string, RingItem[]>();
  for (const r of plan.rings) if (r.loop) own.set(r.loop.id, r.items);
  const second = new Map<string, Alternate>();
  const incoming = new Map<string, RouteItem[]>();
  for (const r of plan.rings) {
    for (const it of r.items) {
      if (it.kind !== 'rmu') continue;
      const a = usableAlternate(project, it.name);
      if (!a) continue;
      second.set(it.name, a);
      incoming.set(a.alt.id, [...(incoming.get(a.alt.id) ?? []), { ...it, from: a.normal.id }]);
    }
  }
  const rank = ssRank(project);
  const at = new Map(project.boards.map((b, i) => [b.id, i]));
  const place = (it: RingItem): [number, number] => {
    const board = it.kind === 'tap' ? it.boardId : it.tees.find((t) => !!t);
    return [it.substation === undefined ? Number.MAX_SAFE_INTEGER : rank(it.substation), (board !== undefined ? at.get(board) : undefined) ?? Number.MAX_SAFE_INTEGER];
  };
  const out = new Map<string, RouteItem[]>();
  for (const loop of project.mvLoops ?? []) {
    let items: RouteItem[] = (own.get(loop.id) ?? []).map((it) => (it.kind === 'rmu' && second.has(it.name) ? { ...it, second: true } : it));
    const alternates = incoming.get(loop.id);
    if (alternates) {
      items = [...items, ...alternates].sort((a, b) => { const [r, i] = place(a), [s, j] = place(b); return r - s || i - j; });
    }
    if (loop.reverse && networkTypeOf(loop) === 'radial') items = [...items].reverse();
    out.set(loop.id, items);
  }
  return runningOn(project, out, second);
}

/** Says on both routes of each RMU with an alternate whether that feeder reaches it, and whether it runs there now. */
function runningOn(project: Project, routes: Map<string, RouteItem[]>, second: Map<string, Alternate>): Map<string, RouteItem[]> {
  if (!second.size) return routes;
  const fed = new Map<string, Set<string>>();
  const reaches = (id: string, name: string) => {
    if (!fed.has(id)) {
      const items = routes.get(id) ?? [];
      fed.set(id, new Set(items.slice(0, radialOpening(items, new Map()).fed).flatMap((it) => (it.kind === 'rmu' ? [it.name] : []))));
    }
    return fed.get(id)!.has(name);
  };
  const state = new Map([...second].map(([name, a]) => {
    const reached = reaches(a.alt.id, name);
    const g = feederGrid(project, a.normal);
    const moved = reached && (!reaches(a.normal.id, name) || (!!g && supplyLost(project, g)));
    return [name, { second: reached, moved, either: reached && !moved && !!g?.off }] as const;
  }));
  return new Map([...routes].map(([id, items]) => [id, items.map((it) => {
    const s = it.kind === 'rmu' ? state.get(it.name) : undefined;
    if (!s) return it;
    const now = { ...(s.moved ? { moved: true } : {}), ...(s.either ? { either: true } : {}) };
    return { ...it, ...(it.from ? {} : { second: s.second }), ...now };
  })]));
}

/** What an edit did to the feeders of RMUs with an alternate, for the status line. */
export function alternateMessages(before: Project, after: Project): string[] {
  const name = (p: Project, id?: string) => p.mvLoops?.find((l) => l.id === id)?.name ?? before.mvLoops?.find((l) => l.id === id)?.name ?? id;
  return (before.rmus ?? []).flatMap((r) => {
    const now = after.rmus?.find((x) => x.name === r.name);
    if (!r.altLoopId || !now || (now.loopId === r.loopId && now.altLoopId === r.altLoopId)) return [];
    if (now.loopId === r.altLoopId && now.altLoopId === r.loopId) return [`${r.name}: ${name(after, now.loopId)} normal, ${name(after, now.altLoopId)} alternate`];
    if (now.altLoopId) return [];
    if (now.config && rmuWays(now.config).ring < 2) return [`${r.name}: RT has one incoming way, alternate cleared`];
    return now.loopId === r.altLoopId ? [`${r.name}: now on ${name(after, now.loopId)}, no alternate`] : [];
  });
}

/** A status line with what the edit did to any alternate feeder, after it. */
export const withAlternates = (before: Project, after: Project, message: string): string => {
  const said = alternateMessages(before, after);
  return said.length ? `${said.join(' · ')} · ${message}` : message;
};
