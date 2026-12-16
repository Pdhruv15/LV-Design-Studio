import { describe, expect, it } from 'vitest';
import { newProject, type Board, type Project } from '../types';
import { mvPlan } from '../diagram/mvArrangement';
import { checkReferences } from './integrity';
import { removeGridSource } from './hvSupply';
import { substationRows } from './substations';
import {
  addMvLoop,
  assignRmuLoop,
  assignSubstationLoop,
  loopSummaries,
  removeMvLoop,
  setLoopNormallyOpen,
  updateMvLoop
} from './mvLoops';

const tx = (id: string, kva: number, extra: Partial<Board> = {}): Board => ({
  id, name: id, kind: 'MDB', sourceKva: kva, sourceImpedancePct: 6, ...extra
});

function multiSubstationProject(): Project {
  return {
    ...newProject('Loops'),
    voltageV: 400,
    gridSources: [{ id: 'GRID-1', name: 'Utility 11 kV', kv: 11, faultMva: 500 }],
    mvSources: [
      { id: 'PV-1', name: 'Solar Plant', kind: 'pv', kva: 3000, stepUp: { kva: 3000, zPct: 6, lvKv: 0.4 } },
      { id: 'DG-1', name: 'Sync Gensets', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }
    ],
    boards: [
      tx('MDB-1', 1500, { rmu: 'RMU-1', substation: 'SS-1' }),
      tx('MDB-2', 1500, { rmu: 'RMU-2', substation: 'SS-2' }),
      tx('MDB-3', 1000, { rmu: 'RMU-3', substation: 'SS-3' }),
      tx('MDB-4', 1000, { rmu: 'RMU-4', substation: 'SS-4' })
    ],
    rmus: [
      { name: 'RMU-1', config: 'RRT', substation: 'SS-1' },
      { name: 'RMU-2', config: 'RRT', substation: 'SS-2' },
      { name: 'RMU-3', config: 'RRT', substation: 'SS-3' },
      { name: 'RMU-4', config: 'RRT', substation: 'SS-4' }
    ],
    feeders: []
  };
}

describe('MV RMU loop management and source segregation', () => {
  it('splits substations into separate loops with different feed sources (utility vs solar PV)', () => {
    let p = multiSubstationProject();
    const l1 = addMvLoop(p, { name: 'Loop 1 — Utility', feedKind: 'mv-switchboard', sourceId: 'GRID-1', section: 'A', ratedA: 400 });
    p = l1.project;
    const l2 = addMvLoop(p, { name: 'Loop 2 — Solar PV', feedKind: 'mv-source', mvSourceId: 'PV-1', kv: 11, ratedA: 200 });
    p = l2.project;

    p = assignSubstationLoop(p, 'SS-1', l1.loop.id);
    p = assignSubstationLoop(p, 'SS-2', l1.loop.id);
    p = assignSubstationLoop(p, 'SS-3', l2.loop.id);
    p = assignSubstationLoop(p, 'SS-4', l2.loop.id);

    const plan = mvPlan(p);
    expect(plan.rings).toHaveLength(2);
    expect(plan.rings[0].loop?.id).toBe('LOOP-1');
    expect(plan.rings[1].loop?.id).toBe('LOOP-2');

    // Substations card inherits separate ring indices per loop
    const ss = substationRows(p);
    expect(ss.map((r) => [r.name, r.ring])).toEqual([['SS-1', 0], ['SS-2', 0], ['SS-3', 1], ['SS-4', 1]]);

    // Loop summaries show segregated sources, installed kVA and N-1 loading
    const sums = loopSummaries(p);
    expect(sums).toHaveLength(2);
    expect(sums[0]).toMatchObject({
      loopId: 'LOOP-1',
      feedKind: 'mv-switchboard',
      substations: ['SS-1', 'SS-2'],
      rmus: ['RMU-1', 'RMU-2'],
      installedTxKva: 3000
    });
    expect(sums[0].feedLabel).toContain('Utility 11 kV');
    expect(sums[0].feedLabel).toContain('Bus A');
    expect(sums[1]).toMatchObject({
      loopId: 'LOOP-2',
      feedKind: 'mv-source',
      mvSourceId: 'PV-1',
      substations: ['SS-3', 'SS-4'],
      rmus: ['RMU-3', 'RMU-4'],
      installedTxKva: 2000
    });
    expect(sums[1].feedLabel).toContain('Solar Plant');
    expect(sums[1].loadingPct).toBeCloseTo((2000 / (Math.sqrt(3) * 11) / 200) * 100, 1);
    expect(checkReferences(p)).toEqual([]);
  });

  it('enforces a single normally open point per loop without affecting other loops', () => {
    let p = multiSubstationProject();
    const l1 = addMvLoop(p, { name: 'Loop 1' });
    p = l1.project;
    const l2 = addMvLoop(p, { name: 'Loop 2', feedKind: 'mv-source', mvSourceId: 'DG-1' });
    p = l2.project;
    p = assignRmuLoop(p, 'RMU-1', l1.loop.id);
    p = assignRmuLoop(p, 'RMU-2', l1.loop.id);
    p = assignRmuLoop(p, 'RMU-3', l2.loop.id);
    p = assignRmuLoop(p, 'RMU-4', l2.loop.id);

    // Set N/O on Loop 1 RMU-1, then move it to RMU-2: RMU-1 clears automatically
    p = setLoopNormallyOpen(p, l1.loop.id, 'RMU-1', 'R2');
    p = setLoopNormallyOpen(p, l2.loop.id, 'RMU-3', 'R1');
    p = setLoopNormallyOpen(p, l1.loop.id, 'RMU-2', 'R2');

    const byName = new Map((p.rmus ?? []).map((r) => [r.name, r]));
    expect(byName.get('RMU-1')?.normallyOpen).toBeUndefined();
    expect(byName.get('RMU-2')?.normallyOpen).toBe('R2');
    expect(byName.get('RMU-3')?.normallyOpen).toBe('R1');

    const sums = loopSummaries(p);
    expect(sums[0].normallyOpen).toEqual([{ rmu: 'RMU-2', way: 'R2' }]);
    expect(sums[1].normallyOpen).toEqual([{ rmu: 'RMU-3', way: 'R1' }]);
  });

  it('supports transformer-fed loops, updates, clean removal, and integrity checks', () => {
    let p = multiSubstationProject();
    const l1 = addMvLoop(p, { name: 'Loop TX', feedKind: 'transformer', txBoardId: 'MDB-1', ratedA: 100 });
    p = l1.project;
    p = assignRmuLoop(p, 'RMU-3', l1.loop.id);
    p = updateMvLoop(p, l1.loop.id, { name: 'Loop TX Updated', cable: '3C×185 XLPE' });

    const sum = loopSummaries(p).find((x) => x.loopId === l1.loop.id)!;
    expect(sum.name).toBe('Loop TX Updated');
    expect(sum.feedKind).toBe('transformer');
    expect(sum.feedLabel).toContain('MDB-1');
    expect(checkReferences(p)).toEqual([]);

    // Removing a loop clears RMU.loopId cleanly
    const removed = removeMvLoop(p, l1.loop.id);
    expect(removed.mvLoops).toBeUndefined();
    expect(removed.rmus?.find((r) => r.name === 'RMU-3')?.loopId).toBeUndefined();
    expect(checkReferences(removed)).toEqual([]);

    // Removing a grid source clears loop.sourceId cleanly
    const withGridLoop = addMvLoop(multiSubstationProject(), { sourceId: 'GRID-1' }).project;
    const noGrid = removeGridSource(withGridLoop, 'GRID-1');
    expect(noGrid.mvLoops?.[0].sourceId).toBeUndefined();
    expect(checkReferences(noGrid)).toEqual([]);

    // Dangling loopId is caught by checkReferences
    const bad: Project = { ...p, rmus: [{ name: 'RMU-1', loopId: 'LOOP-99' }] };
    expect(checkReferences(bad).some((i) => i.ref === 'LOOP-99')).toBe(true);
  });

  it('splits open-loop normal-mode currents into Leg 1 and Leg 2 at the N/O switch and filters via mvShow', async () => {
    const { parsePart, partMains, showRows } = await import('../diagram/mvShow');
    const { sldMenu, SLD_MENU_ACTIONS } = await import('./sldMenu');
    const { rmuSource } = await import('../calc/hvSupply');

    let p = multiSubstationProject();
    p = { ...p, gridSources: [...p.gridSources!, { id: 'GRID-2', name: 'Utility 22 kV', kv: 22, faultMva: 750 }] };
    const l1 = addMvLoop(p, { name: 'Loop 1', sourceId: 'GRID-1', ratedA: 400 });
    p = l1.project;
    const l2 = addMvLoop(p, { name: 'Loop 2', sourceId: 'GRID-2', ratedA: 400 });
    p = l2.project;
    p = assignRmuLoop(p, 'RMU-1', l1.loop.id);
    p = assignRmuLoop(p, 'RMU-2', l1.loop.id);
    p = assignRmuLoop(p, 'RMU-3', l2.loop.id);
    p = assignRmuLoop(p, 'RMU-4', l2.loop.id);

    // Loop 1 has RMU-1 (1500 kVA) and RMU-2 (1500 kVA): N/O at RMU-1 R2 puts RMU-1 on Leg 1 and RMU-2 on Leg 2
    p = setLoopNormallyOpen(p, l1.loop.id, 'RMU-1', 'R2');
    // Loop 2 has RMU-3 (1000 kVA) and RMU-4 (1000 kVA): N/O at RMU-4 R1 puts RMU-3 on Leg 1 and RMU-4 on Leg 2
    p = setLoopNormallyOpen(p, l2.loop.id, 'RMU-4', 'R1');

    const sums = loopSummaries(p);
    const s1 = sums.find((x) => x.loopId === l1.loop.id)!;
    const s2 = sums.find((x) => x.loopId === l2.loop.id)!;
    expect(s1.leg1CurrentA).toBeCloseTo(1500 / (Math.sqrt(3) * 11), 2);
    expect(s1.leg2CurrentA).toBeCloseTo(1500 / (Math.sqrt(3) * 11), 2);
    expect(s2.leg1CurrentA).toBeCloseTo(1000 / (Math.sqrt(3) * 22), 2);
    expect(s2.leg2CurrentA).toBeCloseTo(1000 / (Math.sqrt(3) * 22), 2);

    // rmuSource follows loop's GridSource
    expect(rmuSource(p, 'RMU-3')?.id).toBe('GRID-2');

    // mvShow supports loop:<id> filtering
    const part = parsePart(`loop:${l2.loop.id}`)!;
    expect(part).toEqual({ kind: 'loop', id: l2.loop.id });
    expect(partMains(p, part)).toEqual(['MDB-3', 'MDB-4']);
    expect(showRows(p, { kind: 'all' }).some((r) => r.part === `loop:${l2.loop.id}`)).toBe(true);

    // sldMenu exposes Loop submenu on RMU when loops exist
    const { DEFAULT_LAYERS } = await import('../diagram/annotations');
    expect(SLD_MENU_ACTIONS).toContain('rmuloop');
    const menu = sldMenu({ project: p, calcProject: p, results: [], colorBy: 'none', layers: DEFAULT_LAYERS, supply: 'normal', hasGenerator: false, outages: [], grid: 'off', detail: 'auto', canUndo: false, canRedo: false }, { kind: 'rmu', name: 'RMU-1' })!;
    expect(menu.items.some((i) => i !== '-' && i.label === 'Loop')).toBe(true);
  });
});
