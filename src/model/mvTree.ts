import type { Project } from '../types';
import { mvSourcesOf } from '../calc/mvSources';
import { substationGrid, substationStatus } from './substationGrid';
import { fmtFixed as fmt } from '../util/format';

/** The tree on the left of the MV side page: grid source → loop → substation (ring order) → RMU → transformer, with the
 * MV generators in a last group. Pure: the component only draws it and holds which nodes are open. */

export type MvNodeKind = 'grid' | 'loop' | 'noloop' | 'ss' | 'rmu' | 'tx' | 'gens' | 'gen';
export interface MvTreeNode {
  /** `grid:<id>`, `loop:<id>`, `loop:none`, `ss:<name>`, `rmu:<name>`, `tx:<boardId>`, `gens`, `gen:<id>`. */
  id: string;
  kind: MvNodeKind;
  label: string;
  detail?: string;
  status?: 'ok' | 'warn' | 'bad';
  /** Why the status is what it is, for the row's title. */
  statusText?: string;
  /** Substation this node is in (ss, rmu and tx nodes). */
  ss?: string;
  children: MvTreeNode[];
}

const key = (s: string) => s.trim().toLowerCase();

export function mvTree(project: Project): MvTreeNode[] {
  const data = substationGrid(project);
  const loops = project.mvLoops ?? [];
  const grids = project.gridSources ?? [];
  const sources: { id: string; label: string; detail?: string }[] = grids.length
    ? grids.map((g) => ({ id: g.id, label: g.name || g.id, detail: `${g.kv} kV` }))
    : [{ id: 'none', label: 'MV supply' }];
  const firstId = sources[0].id;
  const sourceOf = (sourceId?: string) => (sourceId && sources.some((s) => s.id === sourceId) ? sourceId : firstId);

  const ssNode = (s: (typeof data.substations)[number]): MvTreeNode => {
    const st = substationStatus(s, data.limitPct);
    const status = st.text === '✓' ? 'ok' : st.text === '—' || st.text === 'single unit' ? 'warn' : 'bad';
    const txNode = (t: { boardId: string; tag?: string; kva?: number }): MvTreeNode => ({
      id: `tx:${t.boardId}`, kind: 'tx', label: t.tag ?? t.boardId, detail: `${t.kva ? fmt(t.kva, 0) : '—'} kVA → ${t.boardId}`, ss: s.name, children: []
    });
    const children: MvTreeNode[] = [];
    for (const m of s.rmus) {
      if (m.name) children.push({ id: `rmu:${m.name}`, kind: 'rmu', label: m.name, detail: m.config, ss: s.name, children: m.txs.map(txNode) });
      else children.push(...m.txs.map(txNode));
    }
    const n = s.rmus.reduce((c, m) => c + m.txs.length, 0);
    return { id: `ss:${s.name}`, kind: 'ss', label: s.name, detail: n ? `${n} tx` : undefined, status, statusText: st.reason, ss: s.name, children };
  };

  const named = data.substations.filter((s) => s.named);
  const loopNodes = (sourceId: string): MvTreeNode[] => {
    const out: MvTreeNode[] = loops.filter((l) => sourceOf(l.sourceId) === sourceId).map((l) => ({
      id: `loop:${l.id}`, kind: 'loop', label: l.name, detail: l.networkType === 'radial' ? 'feeder' : 'ring', children: named.filter((s) => s.loopId === l.id).map(ssNode)
    }));
    if (sourceId === firstId) {
      const loose = named.filter((s) => !s.loopId || !loops.some((l) => l.id === s.loopId));
      if (loose.length) out.push({ id: 'loop:none', kind: 'noloop', label: 'No loop', children: loose.map(ssNode) });
    }
    return out;
  };

  const tree: MvTreeNode[] = sources.map((g) => ({ id: `grid:${g.id}`, kind: 'grid', label: g.label, detail: g.detail, children: loopNodes(g.id) }));
  const gens = mvSourcesOf(project);
  if (gens.length) {
    tree.push({
      id: 'gens', kind: 'gens', label: 'Generators', detail: String(gens.length),
      children: gens.map((g) => ({ id: `gen:${g.id}`, kind: 'gen', label: g.name, detail: `${fmt(g.kva, 0)} kVA × ${g.units ?? 1}${g.off ? ' · off' : ''}`, children: [] }))
    });
  }
  return tree;
}

/** The nodes in the order they are drawn, children only of the nodes `isOpen` says are open. */
export function visibleNodes(tree: MvTreeNode[], isOpen: (n: MvTreeNode) => boolean): MvTreeNode[] {
  const out: MvTreeNode[] = [];
  const walk = (n: MvTreeNode) => { out.push(n); if (n.children.length && isOpen(n)) n.children.forEach(walk); };
  tree.forEach(walk);
  return out;
}

/** The substation a substation, RMU or transformer node belongs to (the grid's focus); undefined for the other nodes. */
export function focusSubstation(tree: MvTreeNode[], id: string): string | undefined {
  let found: string | undefined;
  const walk = (n: MvTreeNode) => { if (n.id === id && n.ss) found = n.ss; n.children.forEach(walk); };
  tree.forEach(walk);
  return found;
}

/** The nodes that match the words (name, RMU, tag or board id), with the nodes above them. */
export function filterTree(tree: MvTreeNode[], q: string): MvTreeNode[] {
  const words = key(q).split(/\s+/).filter(Boolean);
  if (!words.length) return tree;
  const hit = (n: MvTreeNode) => { const t = key(`${n.label} ${n.detail ?? ''} ${n.id}`); return words.every((w) => t.includes(w)); };
  const walk = (n: MvTreeNode): MvTreeNode | undefined => {
    if (hit(n)) return n;
    const kids = n.children.map(walk).filter((x): x is MvTreeNode => !!x);
    return kids.length ? { ...n, children: kids } : undefined;
  };
  return tree.map(walk).filter((x): x is MvTreeNode => !!x);
}

/** The loop a substation is on (its id), undefined for "No loop". */
export function loopOfSubstation(tree: MvTreeNode[], name: string): string | undefined {
  let found: string | undefined;
  const walk = (n: MvTreeNode, loop?: string) => {
    const here = n.kind === 'loop' ? n.id.slice(5) : n.kind === 'noloop' ? undefined : loop;
    if (n.kind === 'ss' && key(n.label) === key(name)) found = here;
    n.children.forEach((c) => walk(c, here));
  };
  tree.forEach((n) => walk(n));
  return found;
}
