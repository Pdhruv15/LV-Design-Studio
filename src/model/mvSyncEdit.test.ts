import { describe, expect, it } from 'vitest';
import type { GridSource, MvSource, Project } from '../types';
import { syncPanelsOf } from '../calc/mvSyncPanel';
import { PROJECT_CLASS } from './changeClass';
import { checkReferences } from './integrity';
import {
  addCubicle,
  duplicateCubicle,
  moveCubicle,
  moveToSection,
  patchCubicle,
  patchSyncPanel,
  removeCubicle,
  suggestPanels,
  writeDown
} from './mvSyncEdit';

const DG3: MvSource = { id: 'DG-1', name: 'Gensets', kind: 'generator', kva: 2000, units: 3, nPlusOne: true };

function makeProject(overrides: Partial<Project> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: 'MVS-1', kv: 11, faultKa: 13.1 };
  return {
    id: 'mv-sync-edit-test',
    schemaVersion: 1,
    name: 'MV Sync Edit Test',
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    gridSources: [grid],
    mvSources: [DG3],
    boards: [],
    feeders: [],
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...overrides
  };
}

const PANEL_ID = 'SYNC:GRID-1';

describe('mvSyncEdit', () => {
  it('writeDown materialises an unstored panel with its suggested cubicles and ignores unknown ids', () => {
    const p = makeProject();
    expect(p.mvSyncPanels).toBeUndefined();
    expect(writeDown(p, 'UNKNOWN')).toBe(p);

    const p2 = writeDown(p, PANEL_ID);
    expect(p2).not.toBe(p);
    expect(p.mvSyncPanels).toBeUndefined(); // input never mutated
    expect(p2.mvSyncPanels).toHaveLength(1);
    expect(p2.mvSyncPanels![0].id).toBe(PANEL_ID);
    expect(p2.mvSyncPanels![0].cubicles).toHaveLength(10); // 2 gen A, vt A, out A, sec, riser, 1 gen B, vt B, out B, spare B
    expect(checkReferences(p2)).toEqual([]);
  });

  it('patchSyncPanel stores the panel, keeps its cubicles suggested, and deletes keys patched to undefined', () => {
    const p = makeProject();
    expect(patchSyncPanel(p, 'NO-SUCH', { busbarA: 1250 })).toBe(p);

    const p1 = patchSyncPanel(p, PANEL_ID, { busbarA: 1250, withstandKa: 25, busSectionOpen: true });
    expect(p1.mvSyncPanels![0].cubicles).toBeUndefined(); // still the live suggestion
    expect(p1.mvSyncPanels![0].busbarA).toBe(1250);
    expect(p1.mvSyncPanels![0].withstandKa).toBe(25);
    expect(p1.mvSyncPanels![0].busSectionOpen).toBe(true);

    const p2 = patchSyncPanel(p1, PANEL_ID, { busbarA: undefined, busSectionOpen: undefined });
    expect('busbarA' in p2.mvSyncPanels![0]).toBe(false);
    expect('busSectionOpen' in p2.mvSyncPanels![0]).toBe(false);
    expect(p2.mvSyncPanels![0].withstandKa).toBe(25);
  });

  it('changing the number of sections of a written-down panel moves the cubicles, and back', () => {
    const p = patchCubicle(makeProject(), PANEL_ID, 'gen:DG-1#3', { remarks: 'Standby set' });
    const one = patchSyncPanel(p, PANEL_ID, { sections: 1 }).mvSyncPanels![0].cubicles!;
    expect(one).toHaveLength(8); // 10 less the bus section and riser
    expect(one.every((c) => c.section === 'A')).toBe(true);
    expect(one.find((c) => c.id === 'gen:DG-1#3')!.remarks).toBe('Standby set');
    const two = patchSyncPanel(patchSyncPanel(p, PANEL_ID, { sections: 1 }), PANEL_ID, { sections: 2 }).mvSyncPanels![0].cubicles!;
    expect(two.filter((c) => c.type === 'bus-section' || c.type === 'bus-riser')).toHaveLength(2);
    expect(two.some((c) => c.type === 'bus-vt' && c.section === 'B')).toBe(true);
  });

  it('patchCubicle edits one cubicle, deletes keys patched to undefined, and ignores unknown ids', () => {
    const p = makeProject();
    expect(patchCubicle(p, PANEL_ID, 'NO-CUBICLE', { breakerA: 1250 })).toBe(p);
    expect(patchCubicle(p, 'NO-PANEL', 'gen:DG-1#1', { breakerA: 1250 })).toBe(p);

    const p1 = patchCubicle(p, PANEL_ID, 'gen:DG-1#1', { breakerA: 1250, lengthM: 40 });
    const g1 = p1.mvSyncPanels![0].cubicles!.find((c) => c.id === 'gen:DG-1#1')!;
    expect(g1.breakerA).toBe(1250);
    expect(g1.lengthM).toBe(40);

    const p2 = patchCubicle(p1, PANEL_ID, 'gen:DG-1#1', { breakerA: undefined });
    const g1After = p2.mvSyncPanels![0].cubicles!.find((c) => c.id === 'gen:DG-1#1')!;
    expect('breakerA' in g1After).toBe(false);
    expect(g1After.lengthM).toBe(40);
  });

  it('addCubicle inserts into the chosen section or right after afterId, and ignores unknown ids', () => {
    const p = makeProject();
    expect(addCubicle(p, 'NO-PANEL', 'spare', 'A')).toBe(p);
    expect(addCubicle(p, PANEL_ID, 'spare', 'A', 'NO-AFTER')).toBe(p);

    const p1 = addCubicle(p, PANEL_ID, 'outgoing', 'B', 'out:B');
    const c1 = p1.mvSyncPanels![0].cubicles!;
    const outBIdx = c1.findIndex((c) => c.id === 'out:B');
    expect(c1[outBIdx + 1].type).toBe('outgoing');
    expect(c1[outBIdx + 1].section).toBe('B');

    const p2 = addCubicle(p1, PANEL_ID, 'spare', 'A');
    const c2 = p2.mvSyncPanels![0].cubicles!;
    const secIdx = c2.findIndex((c) => c.type === 'bus-section');
    // Added to section A before the bus-section boundary.
    expect(c2[secIdx - 1].type).toBe('spare');
    expect(c2[secIdx - 1].section).toBe('A');
  });

  it('duplicateCubicle strips sourceId/setNo on generators and blocks bus-section and bus-riser', () => {
    const p = makeProject();
    expect(duplicateCubicle(p, PANEL_ID, 'section')).toBe(p);
    expect(duplicateCubicle(p, PANEL_ID, 'riser')).toBe(p);
    expect(duplicateCubicle(p, PANEL_ID, 'NO-ID')).toBe(p);

    const pGen = duplicateCubicle(p, PANEL_ID, 'gen:DG-1#1');
    const cubicles = pGen.mvSyncPanels![0].cubicles!;
    expect(cubicles).toHaveLength(11);
    const copy = cubicles[1];
    expect(copy.type).toBe('generator');
    expect(copy.section).toBe('A');
    expect(copy.sourceId).toBeUndefined();
    expect(copy.setNo).toBeUndefined();
    expect(cubicles[0].sourceId).toBe('DG-1'); // original untouched

    const pOut = duplicateCubicle(p, PANEL_ID, 'out:A');
    const outCubs = pOut.mvSyncPanels![0].cubicles!;
    const outIdx = outCubs.findIndex((c) => c.id === 'out:A');
    expect(outCubs[outIdx + 1].type).toBe('outgoing');
    expect(outCubs[outIdx + 1].toSection).toBe('A');
  });

  it('removeCubicle removes one cubicle and ignores unknown ids', () => {
    const p = makeProject();
    expect(removeCubicle(p, PANEL_ID, 'NO-ID')).toBe(p);

    const p1 = removeCubicle(p, PANEL_ID, 'spare:B');
    expect(p1.mvSyncPanels![0].cubicles!.some((c) => c.id === 'spare:B')).toBe(false);
    expect(p1.mvSyncPanels![0].cubicles).toHaveLength(9);
  });

  it('moveCubicle stays within its section and does not cross bus-section or bus-riser', () => {
    const p = makeProject();
    expect(moveCubicle(p, PANEL_ID, 'NO-ID', 'left')).toBe(p);
    expect(moveCubicle(p, PANEL_ID, 'gen:DG-1#1', 'left')).toBe(p); // already leftmost in A
    expect(moveCubicle(p, PANEL_ID, 'out:A', 'right')).toBe(p);     // rightmost before bus-section
    expect(moveCubicle(p, PANEL_ID, 'gen:DG-1#3', 'left')).toBe(p); // leftmost after bus-riser
    expect(moveCubicle(p, PANEL_ID, 'section', 'left')).toBe(p);
    expect(moveCubicle(p, PANEL_ID, 'riser', 'right')).toBe(p);

    const p1 = moveCubicle(p, PANEL_ID, 'gen:DG-1#1', 'right');
    const ids = p1.mvSyncPanels![0].cubicles!.map((c) => c.id);
    expect(ids.slice(0, 2)).toEqual(['gen:DG-1#2', 'gen:DG-1#1']);

    const p2 = moveCubicle(p1, PANEL_ID, 'gen:DG-1#1', 'left');
    expect(p2.mvSyncPanels![0].cubicles!.map((c) => c.id).slice(0, 2)).toEqual(['gen:DG-1#1', 'gen:DG-1#2']);
  });

  it('moveToSection moves cubicles between A and B and blocks bus-section and bus-riser', () => {
    const p = makeProject();
    expect(moveToSection(p, PANEL_ID, 'section', 'B')).toBe(p);
    expect(moveToSection(p, PANEL_ID, 'riser', 'A')).toBe(p);
    expect(moveToSection(p, PANEL_ID, 'gen:DG-1#1', 'A')).toBe(p); // already in A
    expect(moveToSection(p, PANEL_ID, 'NO-ID', 'B')).toBe(p);

    const p1 = moveToSection(p, PANEL_ID, 'gen:DG-1#2', 'B');
    const cubicles = p1.mvSyncPanels![0].cubicles!;
    const moved = cubicles.find((c) => c.id === 'gen:DG-1#2')!;
    expect(moved.section).toBe('B');
    // Moved generator sits after bus-riser in section B.
    expect(cubicles.indexOf(moved)).toBeGreaterThan(cubicles.findIndex((c) => c.type === 'bus-riser'));
  });

  it('suggestPanels merges new generator sets into an already written-down panel without removing edits', () => {
    const p1 = patchCubicle(makeProject(), PANEL_ID, 'gen:DG-1#1', { breakerA: 1250 });
    // Now add a 4th set to DG-1 in Grid & generators.
    const p2: Project = { ...p1, mvSources: [{ ...DG3, units: 4 }] };
    expect(suggestPanels(p2, 'NO-PANEL')).toBe(p2);

    const p3 = suggestPanels(p2, PANEL_ID);
    const cubicles = p3.mvSyncPanels![0].cubicles!;
    expect(cubicles.find((c) => c.id === 'gen:DG-1#1')?.breakerA).toBe(1250);
    const g4 = cubicles.find((c) => c.sourceId === 'DG-1' && c.setNo === 4)!;
    expect(g4).toBeDefined();
    expect(g4.section).toBe('B'); // section B had 1 set vs A's 2
    expect(syncPanelsOf(p3)).toHaveLength(1);
  });

  it('registers mvSyncPanels in changeClass and integrity checks', () => {
    expect(PROJECT_CLASS.mvSyncPanels).toBe('engineering');
    const bad = makeProject({
      mvSyncPanels: [{
        id: 'P1',
        name: 'MV-SYNC-1',
        gridSourceId: 'MISSING-GRID',
        cubicles: [{ id: 'g1', type: 'generator', section: 'A', sourceId: 'MISSING-SRC', setNo: 1 }]
      }]
    });
    const issues = checkReferences(bad);
    expect(issues.some((i) => i.ref === 'MISSING-GRID')).toBe(true);
    expect(issues.some((i) => i.ref === 'MISSING-SRC')).toBe(true);
  });
});
