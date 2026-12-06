import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Project, SketchItem } from '../types';
import { layerFileOf, withNewLayer, type LayerGroup, type LayerRef } from './cadLayerState';
import { angleBetween, copiesToLayer, idMaker, mergeLayers, mergeRefusal, objectsOn, toLayer, walkOrder, walkStep } from './cadLayerTools';
import { sketchOf, withSketchItems } from './cadSketch';

const line = (id: string, layer: string, extra: Partial<SketchItem> = {}): SketchItem => ({ id, kind: 'line', layer, pts: [[0, 0], [1, 0]], ...extra });
const items: SketchItem[] = [
  line('S1', 'E-TEMP'), line('S2', 'E-TEMP'), line('S3', 'LV-SKETCH'),
  { id: 'S4', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [5, 0]], tray: { widthMm: 300 } },
  { id: 'S5', kind: 'pline', layer: 'E-CABLE', pts: [[0, 0], [5, 0]], cable: { feederId: 'F1' } },
  line('S6', 'E-LIGHT', { hatch: undefined, assoc: ['S1'], dtag: { key: 'lv:1', show: 'circuit' } })
];
const file = 'plan.dxf';
const base = withNewLayer(withNewLayer(withSketchItems({ ...sampleProject } as Project, file, items), file, 'E-TEMP'), file, 'E-LIGHT');
const groups: Record<string, LayerGroup> = { 'E-TEMP': 'drawn', 'E-LIGHT': 'drawn', 'LV-SKETCH': 'drawn', 'E-TRAY': 'drawn', 'E-CABLE': 'drawn', 'LV-ANNO': 'drawn', WALLS: 'arch', XREF: 'ref' };
const groupOf = (n: string) => Object.entries(groups).find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1];

describe('LAYCUR', () => {
  it('moves the picked objects and leaves trays and routes', () => {
    const r = toLayer(items, ['S1', 'S2', 'S3', 'S4', 'S5'], 'E-LIGHT');
    expect(r.moved).toBe(3);
    expect(r.kept).toBe(2);
    expect(r.items.filter((x) => x.layer === 'E-LIGHT').map((x) => x.id)).toEqual(['S1', 'S2', 'S3', 'S6']);
    expect(r.items.find((x) => x.id === 'S4')!.layer).toBe('E-TRAY');
    expect(r.items.find((x) => x.id === 'S5')!.layer).toBe('E-CABLE');
  });
  it('counts objects already on the layer apart and leaves the rest alone', () => {
    const r = toLayer(items, ['S6'], 'E-LIGHT');
    expect(r).toMatchObject({ moved: 0, already: 1, kept: 0 });
    expect(r.items.find((x) => x.id === 'S3')).toBe(items[2]);
  });
});

describe('COPYTOLAYER', () => {
  it('copies get new ids and the layer, the originals stay, trays and routes are left', () => {
    let n = 100;
    const r = copiesToLayer(items, ['S1', 'S3', 'S4', 'S5'], 'E-POWER', () => `S${n++}`);
    expect(r.added.map((x) => [x.id, x.layer])).toEqual([['S100', 'E-POWER'], ['S101', 'E-POWER']]);
    expect(r.kept).toBe(2);
    expect(r.added[0].pts).toEqual(items[0].pts);
  });
  it('a copy is independent: the hatch link and the device tag link are not copied', () => {
    const r = copiesToLayer(items, ['S6'], 'E-POWER', () => 'S200');
    expect(r.added[0].assoc).toBeUndefined();
    expect(r.added[0].dtag).toBeUndefined();
  });
});

describe('new ids', () => {
  it('number on from the highest S id of every drawing', () => {
    const p = { ...base, cadSketch: [...base.cadSketch!, { file: 'other.dxf', items: [line('S40', 'A')] }] } as Project;
    const next = idMaker(p);
    expect([next(), next()]).toEqual(['S41', 'S42']);
  });
});

describe('LAYMRG', () => {
  const file0 = layerFileOf(base, file);
  it('refuses the architect\'s layers, a reference\'s, the app\'s own layers, the current layer and the same layer', () => {
    expect(mergeRefusal(file0, 'WALLS', 'E-LIGHT', groupOf)).toBe('The architect\'s layers cannot be merged.');
    expect(mergeRefusal(file0, 'E-TEMP', 'WALLS', groupOf)).toBe('The architect\'s layers cannot be merged.');
    expect(mergeRefusal(file0, 'XREF', 'E-LIGHT', groupOf)).toBe('A reference\'s layers cannot be merged.');
    for (const l of ['E-TRAY', 'E-CABLE', 'LV-ANNO']) expect(mergeRefusal(file0, l, 'E-LIGHT', groupOf)).toBe(`${l} is one of the app's own layers.`);
    expect(mergeRefusal({ ...file0, current: 'E-TEMP' }, 'E-TEMP', 'E-LIGHT', groupOf)).toBe('E-TEMP is the current layer; set another one current first.');
    expect(mergeRefusal(file0, 'E-TEMP', 'E-temp', groupOf)).toBe('Pick two different layers.');
    expect(mergeRefusal(file0, 'E-NONE', 'E-LIGHT', groupOf)).toBe('No layer E-NONE.');
    expect(mergeRefusal(file0, 'E-TEMP', 'E-NONE', groupOf)).toBe('No layer E-NONE.');
  });
  it('allows a drawn layer that is not current', () => expect(mergeRefusal(file0, 'E-TEMP', 'E-LIGHT', groupOf)).toBeUndefined());
  it('moves every object and removes the layer', () => {
    expect(objectsOn(sketchOf(base, file), 'E-TEMP')).toBe(2);
    const r = mergeLayers(base, file, 'E-TEMP', 'E-LIGHT');
    expect(r.count).toBe(2);
    expect(sketchOf(r.project, file).filter((x) => x.layer === 'E-LIGHT').map((x) => x.id)).toEqual(['S1', 'S2', 'S6']);
    expect(layerFileOf(r.project, file).layers).toEqual(['E-LIGHT']);
    expect(layerFileOf(base, file).layers).toContain('E-TEMP');
  });
});

describe('LAYWALK', () => {
  const rows: LayerRef[] = [{ name: 'WALLS', group: 'arch' }, { name: 'LV-SKETCH', group: 'drawn' }, { name: 'XREF|A', group: 'ref' }, { name: 'E-LIGHT', group: 'drawn' }, { name: 'walls', group: 'drawn' }];
  it('lists the drawn layers, then the architect\'s, a name once, without references', () => expect(walkOrder(rows)).toEqual(['LV-SKETCH', 'E-LIGHT', 'walls']));
  it('steps forwards and back and wraps', () => {
    const o = ['A', 'B', 'C'];
    expect(walkStep(o, 0, 1)).toBe(1);
    expect(walkStep(o, 2, 1)).toBe(0);
    expect(walkStep(o, 0, -1)).toBe(2);
    expect(walkStep([], 0, 1)).toBe(0);
  });
});

describe('ANGLE', () => {
  it('gives the angle and the other side', () => {
    const r = angleBetween([0, 0], [10, 0], [0, 0], [10 * Math.cos((35 * Math.PI) / 180), 10 * Math.sin((35 * Math.PI) / 180)])!;
    expect(r.deg).toBeCloseTo(35, 6);
    expect(r.other).toBeCloseTo(145, 6);
  });
  it('perpendicular lines are 90 and 90', () => {
    const r = angleBetween([0, 0], [4, 0], [2, -3], [2, 3])!;
    expect([r.deg, r.other]).toEqual([90, 90]);
  });
  it('parallel lines (either way round) and lines with no length have no angle', () => {
    expect(angleBetween([0, 0], [4, 0], [0, 1], [8, 1])).toBeUndefined();
    expect(angleBetween([0, 0], [4, 0], [8, 1], [0, 1])).toBeUndefined();
    expect(angleBetween([0, 0], [0, 0], [0, 1], [8, 1])).toBeUndefined();
  });
  it('does not depend on which end is first', () => {
    const a = angleBetween([0, 0], [10, 0], [3, 0], [8, 5])!, b = angleBetween([10, 0], [0, 0], [8, 5], [3, 0])!, c = angleBetween([0, 0], [10, 0], [8, 5], [3, 0])!;
    expect(a.deg).toBeCloseTo(45, 6);
    expect(b.deg).toBeCloseTo(a.deg, 9);
    expect(c.deg).toBeCloseTo(a.deg, 9);
  });
});
