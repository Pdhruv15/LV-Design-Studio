import { describe, expect, it } from 'vitest';
import { syncPanel, syncPanelsOf } from '../calc/mvSyncPanel';
import { patchCubicle, patchSyncPanel, addCubicle } from '../model/mvSyncEdit';
import { newProject, type MvSource, type Project } from '../types';
import { SYNC_FRAME, syncPanelGeom } from './syncPanelLayout';

const DG: MvSource = { id: 'DG-1', name: 'Gensets', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15, stepUp: { kva: 6000, zPct: 6, lvKv: 0.415 } };
const project = (over: Partial<MvSource> = {}): Project => ({
  ...newProject('Sync line'),
  gridSources: [{ id: 'GRID-1', name: 'MVS-1', kv: 11, faultMva: 250 }],
  mvSources: [{ ...DG, ...over }]
});
const geom = (p: Project) => syncPanelGeom(p, syncPanel(p, syncPanelsOf(p)[0]));
const col = (g: ReturnType<typeof geom>, id: string) => g.columns.find((c) => c.row.cubicle.id === id)!;
const edit = (p: Project, id: string, patch: Parameters<typeof patchCubicle>[3]) => patchCubicle(p, syncPanelsOf(p)[0].id, id, patch);

/** No two columns of one side, nor a column and the coupler, share the same width of drawing. */
const expectClear = (g: ReturnType<typeof geom>) => {
  for (const up of [true, false]) {
    const cs = g.columns.filter((c) => c.up === up).sort((a, b) => a.x - b.x);
    cs.forEach((c, i) => { if (i) expect(c.x - c.left).toBeGreaterThan(cs[i - 1].x + cs[i - 1].right); });
  }
  for (const c of g.columns) {
    const bus = g.buses.find((b) => c.x > b.x1 && c.x < b.x2)!;
    expect(c.x - c.left).toBeGreaterThan(bus.x1);
    expect(c.x + c.right).toBeLessThan(bus.x2);
  }
  expect(g.width).toBeGreaterThan(g.buses[g.buses.length - 1].x2);
};

describe('MV sync panel single line', () => {
  it('stands the suggested panel on two sections with the bus section between them', () => {
    const g = geom(project());
    expect(g.title).toBe('MV-SYNC-1 · 11 kV');
    expect(g.buses.map((b) => b.section)).toEqual(['A', 'B']);
    expect(g.columns).toHaveLength(8);
    expect(g.coupler!.breaker!.position).toBe('Normally closed');
    expect(g.coupler!.x1).toBe(g.buses[0].x2);
    expect(g.coupler!.x2).toBe(g.buses[1].x1);
    const { breaker, riser, x1, x2 } = g.coupler!;
    expect(breaker!.x - breaker!.half - SYNC_FRAME).toBeGreaterThan(x1);
    expect(riser!.x - riser!.half - SYNC_FRAME).toBeGreaterThan(breaker!.x + breaker!.half + SYNC_FRAME);
    expect(riser!.x + riser!.half + SYNC_FRAME).toBeLessThan(x2);
    expectClear(g);
  });

  it('draws 0.415 kV sets through a step-up, and 11 kV sets without one', () => {
    const lv = col(geom(project()), 'gen:DG-1#3');
    expect(lv.gen).toEqual({ label: 'G3 · Standby set', rating: '2,000 kVA · 0.415 kV', ratio: '0.415 / 11 kV', off: false });
    expect(lv.meter).toBe('105.0 A · CT 150/1');
    const mv = col(geom(project({ stepUp: undefined })), 'gen:DG-1#1');
    expect(mv.gen).toEqual({ label: 'G1', rating: '2,000 kVA · 11 kV', ratio: undefined, off: false });
  });

  it('marks sets out of service and incomers without a set', () => {
    expect(col(geom(project({ off: true })), 'gen:DG-1#1').gen).toMatchObject({ label: 'G1 · Out of service', off: true });
    expect(col(geom(edit(project(), 'gen:DG-1#1', { sourceId: undefined, setNo: undefined })), 'gen:DG-1#1').gen).toBeUndefined();
  });

  it('shows cable length, interlock and a transformer load', () => {
    const p = edit(edit(project(), 'out:A', { interlock: 'With MVS-1 incomer A', cableMm2: 240, lengthM: 60 }), 'out:B', {
      toSection: undefined, toName: 'TX-AUX', toKva: 100, toDemandKva: 80
    });
    const g = geom(p);
    expect(col(g, 'out:A').cable).toBe('3C × 240 mm² Cu · 60 m');
    expect(col(g, 'out:A').interlock!.text).toBe('MVS-1 incomer A');
    expect(col(g, 'out:A').to!.text).toMatch(/^MV switchboard A/);
    expect(col(g, 'out:B').to).toEqual({ transformer: true, text: 'TX-AUX · 100 kVA', sub: 'Demand 80 kVA' });
    expectClear(g);
  });

  it('follows the bus section settings', () => {
    const p = project(), id = syncPanelsOf(p)[0].id;
    expect(geom(patchSyncPanel(p, id, { busSectionOpen: true })).coupler!.breaker!.position).toBe('Normally open');
    const one = geom(patchSyncPanel(p, id, { sections: 1 }));
    expect(one.coupler).toBeUndefined();
    expect(one.buses).toHaveLength(1);
    expect(one.buses[0].label).toContain('BUSBAR');
    expectClear(one);
  });

  it('keeps long names, many sets and an all-spare section apart', () => {
    let p = project({ units: 8 });
    const id = syncPanelsOf(p)[0].id;
    p = edit(p, 'gen:DG-1#2', { name: 'Generator 2 in the north yard container' });
    for (let i = 0; i < 4; i++) p = addCubicle(p, id, i % 2 ? 'outgoing' : 'spare', 'B');
    const g = geom(p);
    expectClear(g);
    for (const d of g.columns.filter((c) => !c.up)) {
      expect(g.columns.every((u) => !u.up || Math.abs(u.x - d.x) >= 24)).toBe(true);
    }
  });
});
