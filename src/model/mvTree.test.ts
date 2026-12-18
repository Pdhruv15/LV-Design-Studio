import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Project } from '../types';
import { filterTree, focusSubstation, loopOfSubstation, mvTree, visibleNodes, type MvTreeNode } from './mvTree';

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
/** Grid G-1 (11 kV) with Loop A (SS-1, SS-2) and Loop B (SS-3, empty of boards), SS-4 on no loop, a board on an RMU-less
 * substation, and a genset. */
const p: Project = {
  ...newProject('Tree'), voltageV: 400, feeders: [],
  gridSources: [{ id: 'G-1', name: 'Grid source', kv: 11, faultMva: 500 }],
  mvLoops: [{ id: 'LOOP-1', name: 'Loop A' }, { id: 'LOOP-2', name: 'Loop B' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3 }],
  boards: [
    tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }),
    tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2', sourceKva: 800 }), tx('MDB-4', { rmu: 'RMU-4', substation: 'SS-4' }), tx('MDB-5', { substation: 'SS-1' })
  ],
  rmus: [
    { name: 'RMU-1', config: 'RRTT', substation: 'SS-1', loopId: 'LOOP-1' }, { name: 'RMU-2', config: 'RRT', substation: 'SS-2', loopId: 'LOOP-1' },
    { name: 'RMU-3', config: 'RRT', substation: 'SS-3', loopId: 'LOOP-2' }, { name: 'RMU-4', config: 'RRT', substation: 'SS-4' }
  ]
};
const find = (nodes: MvTreeNode[], id: string): MvTreeNode | undefined => nodes.flatMap((n) => [n, ...(find(n.children, id) ? [find(n.children, id)!] : [])]).find((n) => n.id === id);
const ids = (nodes: MvTreeNode[]) => nodes.map((n) => n.id);

describe('mvTree', () => {
  const tree = mvTree(p);

  it('puts the grid source first, then its loops, a No loop group, and the generators last', () => {
    expect(ids(tree)).toEqual(['grid:G-1', 'gens']);
    expect(tree[0]).toMatchObject({ kind: 'grid', label: 'Grid source', detail: '11 kV' });
    expect(ids(tree[0].children)).toEqual(['loop:LOOP-1', 'loop:LOOP-2', 'loop:none']);
    expect(tree[0].children[0]).toMatchObject({ label: 'Loop A', kind: 'loop' });
    expect(tree[0].children[2]).toMatchObject({ label: 'No loop', kind: 'noloop' });
  });

  it('lists the substations of each loop in ring order with RMUs and transformers below', () => {
    const [a, b, none] = tree[0].children;
    expect(ids(a.children)).toEqual(['ss:SS-1', 'ss:SS-2']);
    expect(ids(b.children)).toEqual(['ss:SS-3']);
    expect(ids(none.children)).toEqual(['ss:SS-4']);
    const ss1 = find(tree, 'ss:SS-1')!;
    // the RMU first, then the board that has a transformer but no RMU sits directly under the substation
    expect(ids(ss1.children)).toEqual(['rmu:RMU-1', 'tx:MDB-5']);
    expect(find(tree, 'rmu:RMU-1')).toMatchObject({ label: 'RMU-1', detail: 'RRTT', ss: 'SS-1' });
    expect(ids(find(tree, 'rmu:RMU-1')!.children)).toEqual(['tx:MDB-1', 'tx:MDB-2']);
    expect(find(tree, 'tx:MDB-3')).toMatchObject({ detail: '800 kVA → MDB-3', ss: 'SS-2' });
    expect(find(tree, 'ss:SS-3')!.children.map((n) => n.id)).toEqual(['rmu:RMU-3']);
  });

  it('has a status on each substation and lists the generators', () => {
    expect(['ok', 'warn', 'bad']).toContain(find(tree, 'ss:SS-1')!.status);
    expect(find(tree, 'ss:SS-3')!.status).toBe('warn'); // no transformer: nothing to check yet
    expect(tree[1]).toMatchObject({ kind: 'gens', label: 'Generators' });
    expect(tree[1].children[0]).toMatchObject({ id: 'gen:MVS-1', label: 'Genset 1', detail: '2,000 kVA × 3' });
  });

  it('shows one MV supply node when there is no grid source, and no Generators group without sources', () => {
    const { gridSources: _g, mvSources: _m, ...rest } = p;
    const t = mvTree(rest as Project);
    expect(ids(t)).toEqual(['grid:none']);
    expect(t[0]).toMatchObject({ label: 'MV supply' });
    expect(ids(t[0].children)).toEqual(['loop:LOOP-1', 'loop:LOOP-2', 'loop:none']);
  });

  it('omits the No loop group when every substation is on a loop, and puts a loop on its own grid source', () => {
    const q: Project = {
      ...p, gridSources: [...p.gridSources!, { id: 'G-2', name: 'Second grid', kv: 11, faultMva: 400 }],
      mvLoops: [{ id: 'LOOP-1', name: 'Loop A' }, { id: 'LOOP-2', name: 'Loop B', sourceId: 'G-2' }],
      rmus: p.rmus!.map((r) => ({ ...r, loopId: r.loopId ?? 'LOOP-2' }))
    };
    const t = mvTree(q);
    expect(ids(t.filter((n) => n.kind === 'grid'))).toEqual(['grid:G-1', 'grid:G-2']);
    expect(ids(t[0].children)).toEqual(['loop:LOOP-1']);
    expect(ids(t[1].children)).toEqual(['loop:LOOP-2']);
    expect(ids(find(t, 'loop:LOOP-2')!.children).sort()).toEqual(['ss:SS-3', 'ss:SS-4']);
  });
});

describe('tree helpers', () => {
  const tree = mvTree(p);
  it('finds the substation and the loop of a node', () => {
    expect(focusSubstation(tree, 'tx:MDB-3')).toBe('SS-2');
    expect(focusSubstation(tree, 'rmu:RMU-4')).toBe('SS-4');
    expect(focusSubstation(tree, 'ss:SS-1')).toBe('SS-1');
    expect(focusSubstation(tree, 'gen:MVS-1')).toBeUndefined();
    expect(loopOfSubstation(tree, 'SS-2')).toBe('LOOP-1');
    expect(loopOfSubstation(tree, 'ss-3')).toBe('LOOP-2');
    expect(loopOfSubstation(tree, 'SS-4')).toBeUndefined();
  });
  it('filters by name, RMU, tag or board id and keeps the nodes above', () => {
    const f = filterTree(tree, 'mdb-3');
    expect(ids(visibleNodes(f, () => true))).toEqual(['grid:G-1', 'loop:LOOP-1', 'ss:SS-2', 'rmu:RMU-2', 'tx:MDB-3']);
    expect(ids(visibleNodes(filterTree(tree, 'rmu-4'), () => true))).toEqual(['grid:G-1', 'loop:none', 'ss:SS-4', 'rmu:RMU-4', 'tx:MDB-4']);
    expect(filterTree(tree, 'nothing here')).toEqual([]);
    expect(filterTree(tree, ' ')).toBe(tree);
  });
  it('lists only the children of open nodes', () => {
    expect(ids(visibleNodes(tree, (n) => n.kind !== 'ss'))).not.toContain('rmu:RMU-1');
    expect(ids(visibleNodes(tree, () => true))).toContain('tx:MDB-1');
  });
});
