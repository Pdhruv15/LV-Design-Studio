import { describe, expect, it } from 'vitest';
import { sampleProject } from '../../data/sampleProject';
import { placeItem, removeItem, LV_PALETTE, placedOn } from '../../model/cadDevices';
import { erasedOf, withErased } from '../../model/cadErased';
import { addSketch, removeSketch, sketchOf } from '../../model/cadSketch';
import { groupItems, groupsOf } from '../../model/cadGroups';
import type { Project, SketchItem } from '../../types';
import {
  arcSweepDeg,
  captureErased,
  createLastErasedStore,
  formatArcAngleMeasure,
  formatLinesAngleMeasure,
  formatRadiusMeasure,
  hasErasedItems,
  MEASUREGEOM_PROMPT,
  measureLinesAngle,
  measureRadius,
  OOPS_EMPTY,
  parseMeasureGeomOption,
  restoreErased,
  withoutErasedHandles
} from './cadMeasureOops';

const FILE = 'plan.dxf';
const baseProject: Project = {
  ...sampleProject,
  id: 'test-c6',
  building: { buildings: [{ id: 'B1', name: 'Block 1', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [] }
};

describe('MEASUREGEOM option parsing and maths', () => {
  it('uses the expected command prompt', () => {
    expect(MEASUREGEOM_PROMPT).toBe('MEASUREGEOM  [Distance/Radius/Angle/Area] <Distance>:');
  });

  it('parses Distance, Radius, Angle and Area options (case-insensitive, Enter defaults to Distance)', () => {
    expect(parseMeasureGeomOption('')).toBe('distance');
    expect(parseMeasureGeomOption('   ')).toBe('distance');
    expect(parseMeasureGeomOption('d')).toBe('distance');
    expect(parseMeasureGeomOption('D')).toBe('distance');
    expect(parseMeasureGeomOption('distance')).toBe('distance');
    expect(parseMeasureGeomOption('r')).toBe('radius');
    expect(parseMeasureGeomOption('RADIUS')).toBe('radius');
    expect(parseMeasureGeomOption('a')).toBe('angle');
    expect(parseMeasureGeomOption('Angle')).toBe('angle');
    expect(parseMeasureGeomOption('ar')).toBe('area');
    expect(parseMeasureGeomOption('AREA')).toBe('area');
    expect(parseMeasureGeomOption('x')).toBeUndefined();
    expect(parseMeasureGeomOption('volume')).toBeUndefined();
  });

  it('computes and formats radius and diameter in drawing units to 2 decimals', () => {
    expect(measureRadius(125.5)).toEqual({ radius: 125.5, diameter: 251 });
    expect(measureRadius(0)).toBeUndefined();
    expect(measureRadius(-10)).toBeUndefined();
    expect(measureRadius(Number.NaN)).toBeUndefined();
    expect(formatRadiusMeasure(125.5)).toBe('MEASUREGEOM  Radius = 125.50, Diameter = 251.00');
    expect(formatRadiusMeasure(1000 / 3)).toBe('MEASUREGEOM  Radius = 333.33, Diameter = 666.67');
  });

  it('computes arc sweep angle anticlockwise across quadrants and formats to 2 decimals', () => {
    expect(arcSweepDeg([0, 0], [100, 0], [0, 100])).toBeCloseTo(90, 6);
    expect(arcSweepDeg([0, 0], [100, 0], [-100, 0])).toBeCloseTo(180, 6);
    expect(arcSweepDeg([0, 0], [0, 100], [100, 0])).toBeCloseTo(270, 6);
    // Across the ±π branch cut (150° to 210°)
    const c: [number, number] = [10, 20];
    const p0: [number, number] = [c[0] + 100 * Math.cos((150 * Math.PI) / 180), c[1] + 100 * Math.sin((150 * Math.PI) / 180)];
    const p1: [number, number] = [c[0] + 100 * Math.cos((210 * Math.PI) / 180), c[1] + 100 * Math.sin((210 * Math.PI) / 180)];
    expect(arcSweepDeg(c, p0, p1)).toBeCloseTo(60, 6);
    expect(arcSweepDeg([0, 0], [0, 0], [10, 0])).toBeUndefined();
    expect(formatArcAngleMeasure(90)).toBe('MEASUREGEOM  Angle = 90.00°');
  });

  it('computes and formats the angle between two lines and handles parallel lines', () => {
    const right = measureLinesAngle([[0, 0], [100, 0]], [[50, 0], [50, 100]]);
    expect(right?.deg).toBeCloseTo(90, 6);
    expect(formatLinesAngleMeasure(right)).toBe('MEASUREGEOM  Angle = 90.00° (the other side 90.00°)');

    const acute = measureLinesAngle([[0, 0], [100, 0]], [[0, 0], [100, 100]]);
    expect(acute?.deg).toBeCloseTo(45, 6);
    expect(acute?.other).toBeCloseTo(135, 6);
    expect(formatLinesAngleMeasure(acute)).toBe('MEASUREGEOM  Angle = 45.00° (the other side 135.00°)');

    const parallel = measureLinesAngle([[0, 0], [100, 0]], [[0, 50], [100, 50]]);
    expect(parallel).toBeUndefined();
    expect(formatLinesAngleMeasure(parallel)).toBe('MEASUREGEOM  The lines are parallel.');
  });
});

describe('OOPS last-erased store and restoration', () => {
  it('keeps only the latest ERASE set, restores once, and clears itself', () => {
    expect(OOPS_EMPTY).toBe('OOPS  Nothing erased to bring back.');
    const store = createLastErasedStore();
    expect(store.take()).toBeNull();

    const s1: SketchItem = { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [100, 0]] };
    const s2: SketchItem = { id: 'S2', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 100], [100, 100]] };

    // Empty capture does not overwrite a held set
    store.record(captureErased(baseProject, { file: FILE, sketch: [s1] }));
    expect(hasErasedItems(store.peek()!)).toBe(true);
    store.record(captureErased(baseProject, { file: FILE }));
    expect(store.peek()!.sketch.map((x) => x.id)).toEqual(['S1']);

    // A second real erase replaces the first
    store.record(captureErased(baseProject, { file: FILE, sketch: [s2] }));
    const taken = store.take();
    expect(taken?.sketch.map((x) => x.id)).toEqual(['S2']);
    expect(store.take()).toBeNull();
  });

  it('restores erased drawn objects even after other objects were drawn and reused the id', () => {
    let p = addSketch(baseProject, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]] }).project;
    const added2 = addSketch(p, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 500], [1000, 500]] });
    p = added2.project;
    const erasedItem = sketchOf(p, FILE).find((x) => x.id === added2.id)!;
    const snap = captureErased(p, { file: FILE, sketch: [erasedItem] });

    // Erase S2, then draw a new line (which reuses id S2 via addSketch)
    p = removeSketch(p, FILE, erasedItem.id);
    p = addSketch(p, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[200, 200], [800, 200]] }).project;
    expect(sketchOf(p, FILE)).toHaveLength(2);

    const r = restoreErased(p, snap);
    expect(r.count).toBe(1);
    const items = sketchOf(r.project, FILE);
    expect(items).toHaveLength(3);
    // All ids unique, new line kept, erased line brought back
    expect(new Set(items.map((x) => x.id)).size).toBe(3);
    expect(items.some((x) => x.pts[0][1] === 200)).toBe(true);
    expect(items.some((x) => x.pts[0][1] === 500)).toBe(true);
  });

  it('restores only the architect drawing handles from the last ERASE', () => {
    let p = withErased(baseProject, FILE, ['A1']);
    const snap = captureErased(p, { file: FILE, dwHandles: ['b2', 'C3'] });
    p = withErased(p, FILE, ['b2', 'C3']);
    expect(erasedOf(p, FILE)).toEqual(['A1', 'B2', 'C3']);

    const r = restoreErased(p, snap);
    expect(r.count).toBe(2);
    expect(erasedOf(r.project, FILE)).toEqual(['A1']);

    const none = withoutErasedHandles(r.project, FILE, ['B2']);
    expect(none.restored).toBe(0);
  });

  it('restores erased LV points together with their circuit point count', () => {
    const ltg = LV_PALETTE.find((x) => x.id === 'ltg')!;
    const feederId = baseProject.feeders.find((f) => !f.feedsBoardId && !f.generation)!.id;
    const countOf = (p: Project) => p.feeders.find((f) => f.id === feederId)!.points?.ltg ?? 0;
    const beforeCount = countOf(baseProject);

    const placed = placeItem(baseProject, ltg, { building: 'B1', level: 'GF' }, 5, 5, { feederId }).project;
    expect(countOf(placed)).toBe(beforeCount + 1);
    const item = placedOn(placed, { building: 'B1', level: 'GF' })[0];
    const snap = captureErased(placed, { file: FILE, devices: [item] });

    const afterErase = removeItem(placed, item);
    expect(countOf(afterErase)).toBe(beforeCount);
    expect(afterErase.lvPoints ?? []).toHaveLength(0);

    const r = restoreErased(afterErase, snap);
    expect(r.count).toBe(1);
    expect(r.lvCount).toBe(1);
    expect(r.project.lvPoints ?? []).toHaveLength(1);
    expect(countOf(r.project)).toBe(beforeCount + 1);
  });

  it('restores group membership on OOPS for both partial and whole-group erases', () => {
    let p = addSketch(baseProject, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]] }).project;
    p = addSketch(p, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 500], [1000, 500]] }).project;
    p = addSketch(p, FILE, { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 1000], [1000, 1000]] }).project;
    p = groupItems(p, FILE, ['S1', 'S2', 'S3']).project;
    expect(groupsOf(p, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);

    // Partial erase of S3: S1 and S2 stay grouped, OOPS puts S3 back into *A1.
    const s3 = sketchOf(p, FILE).find((x) => x.id === 'S3')!;
    const snapPartial = captureErased(p, { file: FILE, sketch: [s3] });
    const afterPartial = removeSketch(p, FILE, 'S3');
    expect(groupsOf(afterPartial, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2'] }]);
    const restoredPartial = restoreErased(afterPartial, snapPartial);
    expect(restoredPartial.count).toBe(1);
    expect(groupsOf(restoredPartial.project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);

    // Whole-group erase: *A1 is removed, OOPS brings back all 3 items and recreates *A1.
    const all = sketchOf(p, FILE);
    const snapAll = captureErased(p, { file: FILE, sketch: all });
    const afterAll = all.reduce((q, it) => removeSketch(q, FILE, it.id), p);
    expect(groupsOf(afterAll, FILE)).toEqual([]);
    const restoredAll = restoreErased(afterAll, snapAll);
    expect(restoredAll.count).toBe(3);
    expect(groupsOf(restoredAll.project, FILE)).toEqual([{ name: '*A1', members: ['S1', 'S2', 'S3'] }]);
  });
});
