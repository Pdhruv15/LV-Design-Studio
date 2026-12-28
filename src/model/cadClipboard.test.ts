import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { clipPayload, clipText, lowerLeft, parseClip, pastedItems, withPasted } from './cadClipboard';
import { groupItems, groupsOf } from './cadGroups';
import { layerFileOf } from './cadLayerState';
import { layerStylesOf, withLayerStyle } from './cadLayerStyle';
import { addSketch, sketchOf } from './cadSketch';
import type { Project, SketchItem } from '../types';

const MM = 4, M = 6;
const p0: Project = { ...sampleProject, cadSketch: undefined, cadLayerStyle: undefined, cadLayerFile: undefined };
const line: Omit<SketchItem, 'id'> = { kind: 'line', layer: 'LV-SKETCH', pts: [[1000, 2000], [5000, 2000]] };
const circle: Omit<SketchItem, 'id'> = { kind: 'circle', layer: 'E-POWER', pts: [[3000, 3000]], r: 500, color: '1' };
const tray: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [2000, 0]], tray: { widthMm: 300, service: 'Power', route: 'TR1' } };
const text: Omit<SketchItem, 'id'> = { kind: 'text', layer: 'LV-ANNO', pts: [[1000, 1000]], text: 'DB-1', h: 250, rot: 0.5, just: 'MC', frame: 'box' };

/** A project with the objects drawn on GF.dwg, and E-POWER styled red, dashed, 0.35 mm. */
function drawn(items: Omit<SketchItem, 'id'>[]) {
  let p = withLayerStyle(p0, 'GF.dwg', 'E-POWER', { color: '1', lt: 'dashed', lw: 0.35 });
  for (const it of items) p = addSketch(p, 'GF.dwg', it).project;
  return { p, items: sketchOf(p, 'GF.dwg') };
}
const roundTrip = (text: string) => { const r = parseClip(text); if ('error' in r) throw new Error(r.error); return r.clip; };

describe('Design CAD clipboard', () => {
  it('takes the lower-left of the objects as the base point, circles by their radius', () => {
    expect(lowerLeft([line, circle])).toEqual([1000, 2000]);
    expect(lowerLeft([circle])).toEqual([2500, 2500]);
    expect(lowerLeft([])).toEqual([0, 0]);
  });

  it('reads back exactly what was copied, without IDs, with the layer styles used', () => {
    const { p, items } = drawn([line, circle, tray, text]);
    const c = roundTrip(clipText(clipPayload(p, 'GF.dwg', items, [1000, 2000], MM)));
    expect(c.items).toEqual([line, circle, tray, text]);
    expect(c.base).toEqual([1000, 2000]);
    expect(c.units).toBe(MM);
    expect(c.layers).toEqual({ 'E-POWER': { color: '1', lt: 'dashed', lw: 0.35 } });
  });

  it('keeps a device tag\'s link through copy and paste, and refuses a damaged one', () => {
    const tagged = { ...text, dtag: { key: 'lv:P1', show: 'load' as const } };
    const { p, items } = drawn([tagged]);
    const good = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    expect(roundTrip(clipText(good)).items[0].dtag).toEqual({ key: 'lv:P1', show: 'load' });
    expect('error' in parseClip(JSON.stringify({ ...good, items: [{ ...tagged, dtag: { key: 'lv:P1', show: 'nope' } }] }))).toBe(true);
  });

  it('keeps a reversed revision cloud\'s direction through copy and paste', () => {
    const cloud: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-ANNO', pts: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]], closed: true, cloud: 250, cloudRev: true };
    const { p, items } = drawn([cloud]);
    const good = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    expect(roundTrip(clipText(good)).items[0]).toEqual(cloud);
    expect('error' in parseClip(JSON.stringify({ ...good, items: [{ ...cloud, cloudRev: 'yes' }] }))).toBe(true);
  });

  it('keeps a switch control line\'s link through copy and paste, and refuses a damaged one', () => {
    const link = { id: 'L1', kind: 'pline' as const, layer: 'LV-ANNO', pts: [[0, 0], [1000, 0]] as [number, number][], lt: 'dashed' as const, swlink: { sw: 'acc:A1', lights: ['lv:P1', 'lv:P2'] } };
    const { p, items } = drawn([link]);
    const good = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    expect(roundTrip(clipText(good)).items[0].swlink).toEqual({ sw: 'acc:A1', lights: ['lv:P1', 'lv:P2'] });
    expect('error' in parseClip(JSON.stringify({ ...good, items: [{ ...link, swlink: { sw: '', lights: [] } }] }))).toBe(true);
    expect('error' in parseClip(JSON.stringify({ ...good, items: [{ ...link, swlink: { sw: 'acc:A1', lights: [5] } }] }))).toBe(true);
  });

  it('pastes with the base point at the point clicked', () => {
    const { p, items } = drawn([line]);
    const c = clipPayload(p, 'GF.dwg', items, [1000, 2000], MM);
    expect(pastedItems(c, 'GF.dwg', MM, [0, 0]).items[0].pts).toEqual([[0, 0], [4000, 0]]);
    expect(pastedItems(c, 'GF.dwg', MM, 'orig').items[0].pts).toEqual(line.pts);
  });

  it('converts millimetres to metres and back: lengths, radii and text heights', () => {
    const { p, items } = drawn([line, circle, text]);
    const c = clipPayload(p, 'GF.dwg', items, [1000, 2000], MM);
    const inM = pastedItems(c, 'L1.dwg', M, [10, 20]).items;
    expect(inM[0].pts[0]).toEqual([10, 20]);
    expect(inM[0].pts[1][0]).toBeCloseTo(14, 9);
    expect(inM[1].r).toBeCloseTo(0.5, 9);
    expect(inM[2].h).toBeCloseTo(0.25, 9);
    expect(inM[2].rot).toBe(0.5);
    // Same coordinates in metres: 1000 mm is 1 m from the origin.
    expect(pastedItems(c, 'L1.dwg', M, 'orig').items[0].pts[0]).toEqual([1, 2]);
    const back = clipPayload(p, 'L1.dwg', inM.map((x, i) => ({ ...x, id: `S${i + 1}` })), [10, 20], M);
    expect(pastedItems(back, 'GF.dwg', MM, [1000, 2000]).items[0].pts[1][0]).toBeCloseTo(5000, 6);
  });

  it('keeps tray and cable data only in the drawing they came from', () => {
    const { p, items } = drawn([tray, { kind: 'pline', layer: 'E-CABLE', pts: [[0, 0], [1, 1]], cable: { feederId: 'F1' } }]);
    const c = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    const here = pastedItems(c, 'gf.DWG', MM, [100, 0]);
    expect(here.plain).toBe(0);
    expect(here.items[0].tray?.route).toBe('TR1');
    const there = pastedItems(c, 'L1.dwg', MM, [100, 0]);
    expect(there.plain).toBe(2);
    expect(there.items.every((x) => !x.tray && !x.cable)).toBe(true);
    expect(there.items[0].kind).toBe('pline');
  });

  it('gives new IDs that are unique in the project, in one change', () => {
    const { p, items } = drawn([line, circle]);
    const c = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    const once = withPasted(p, 'GF.dwg', c, pastedItems(c, 'GF.dwg', MM, [10, 10]).items).project;
    const twice = withPasted(once, 'L1.dwg', c, pastedItems(c, 'L1.dwg', MM, [10, 10]).items).project;
    const ids = (twice.cadSketch ?? []).flatMap((s) => s.items.map((x) => x.id));
    expect(ids).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(sketchOf(twice, 'L1.dwg').map((x) => x.id)).toEqual(['S5', 'S6']);
  });

  it('adds a layer the drawing lacks, with the style it had; a layer it has keeps its own', () => {
    const { p, items } = drawn([line, circle]);
    const c = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    const r = withPasted(p, 'L1.dwg', c, pastedItems(c, 'L1.dwg', MM, [0, 0]).items);
    expect(r.layersAdded).toEqual(['E-POWER']);
    expect(layerFileOf(r.project, 'L1.dwg').layers).toEqual(['E-POWER']);
    expect(layerStylesOf(r.project, 'L1.dwg')['E-POWER']).toEqual({ color: '1', lt: 'dashed', lw: 0.35 });
    const own = withLayerStyle(p, 'L1.dwg', 'e-power', { color: '5' });
    const r2 = withPasted(own, 'L1.dwg', c, pastedItems(c, 'L1.dwg', MM, [0, 0]).items);
    expect(r2.layersAdded).toEqual([]);
    expect(layerStylesOf(r2.project, 'L1.dwg')).toEqual({ 'e-power': { color: '5' } });
  });

  it('refuses what is not a payload, an unknown kind, a newer version and bad fields', () => {
    const { p, items } = drawn([line]);
    const good = clipPayload(p, 'GF.dwg', items, [0, 0], MM);
    const bad = (x: unknown) => 'error' in parseClip(JSON.stringify(x));
    expect('error' in parseClip('hello')).toBe(true);
    expect(bad({ app: 'other', v: 1 })).toBe(true);
    expect(bad({ ...good, v: 2 })).toBe(true);
    expect(bad({ ...good, units: 99 })).toBe(true);
    expect(bad({ ...good, items: [] })).toBe(true);
    expect(bad({ ...good, items: [{ ...line, kind: 'solid3d' }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...line, pts: [[0, 0], [1, 'x']] }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...line, pts: [[0, 0]] }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...circle, r: -1 }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...text, just: 'XX' }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...line, lt: 'zigzag' }] })).toBe(true);
    expect(bad({ ...good, items: [{ ...line, layer: '' }] })).toBe(true);
    expect(bad({ ...good, layers: { 'E-POWER': { lw: 'thick' } } })).toBe(true);
    expect(bad({ ...good, items: [{ kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [1, 0], [0, 1]], look: { arrow: 'rocket', size: 1, off: 0, ext: 0 } }] })).toBe(true);
    expect(parseClip(JSON.stringify({ ...good, v: 2 }))).toEqual({ error: 'The objects were copied by a newer version of the app.' });
  });

  it('drops fields the app does not know', () => {
    const { p, items } = drawn([line]);
    const c = roundTrip(JSON.stringify({ ...clipPayload(p, 'GF.dwg', items, [0, 0], MM), extra: 1, items: [{ ...line, onclick: 'x' }] }));
    expect(c.items[0]).toEqual(line);
    expect('extra' in c).toBe(false);
  });

  it('keeps a dimension style look and a hatch', () => {
    const dim: Omit<SketchItem, 'id'> = { kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [1000, 0], [500, 300]], dir: 0, look: { arrow: 'tick', size: 100, off: 50, ext: 75, decimals: 0, textPos: 'above' } };
    const hatch: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-HATCH', pts: [[0, 0], [10, 0], [10, 10]], closed: true, hatch: { pattern: 'ansi31', scale: 3, angle: 0 } };
    const { p, items } = drawn([dim, hatch]);
    expect(roundTrip(clipText(clipPayload(p, 'GF.dwg', items, [0, 0], MM))).items).toEqual([dim, hatch]);
  });
});

describe('Design CAD clipboard: hatches', () => {
  const hatch: Omit<SketchItem, 'id'> = { kind: 'pline', layer: 'LV-HATCH', closed: true, pts: [[0, 0], [4000, 0], [4000, 4000], [0, 4000]], hatch: { pattern: 'ansi31', scale: 3, angle: 0, origin: [100, 200] },
    holes: [[[1000, 1000], [2000, 1000], [2000, 2000]]], assoc: ['S1', 'S2'] };
  it('keeps the islands and the pattern\'s origin; a pasted hatch is not tied to the objects of the copied one', () => {
    const { p, items } = drawn([hatch]);
    const clip = roundTrip(clipText(clipPayload(p, 'GF.dwg', items, [0, 0], MM)));
    const [back] = pastedItems(clip, 'GF.dwg', MM, 'orig').items;
    expect(back.holes).toEqual(hatch.holes);
    expect(back.hatch!.origin).toEqual([100, 200]);
    expect(back.assoc).toBeUndefined();
  });
  it('refuses islands or an origin that are not points', () => {
    const { p, items } = drawn([hatch]);
    const text = clipText(clipPayload(p, 'GF.dwg', items, [0, 0], MM));
    const bad = (f: (o: { items: Record<string, unknown>[] }) => void) => { const o = JSON.parse(text); f(o); return parseClip(JSON.stringify(o)); };
    expect(bad((o) => { o.items[0].holes = [[['x', 1], [2, 2], [3, 3]]]; })).toHaveProperty('error');
    expect(bad((o) => { o.items[0].holes = [[[1, 1]]]; })).toHaveProperty('error');
    expect(bad((o) => { (o.items[0].hatch as Record<string, unknown>).origin = 'here'; })).toHaveProperty('error');
  });
});

describe('Design CAD clipboard: loaded .lin linetypes across projects', () => {
  const customA = { name: 'FENCE_A', description: 'Long gap', pattern: [10, -4, 0, -4] };
  const customB = { name: 'LAYER_LT', pattern: [8, -2] };

  it('carries loaded linetypes used by copied objects and layers into another project without overwriting existing ones', () => {
    let src: Project = { ...p0, cadLinetypes: [customA, customB] };
    src = withLayerStyle(src, 'GF.dwg', 'E-SPEC', { lt: 'LAYER_LT' });
    const l1: Omit<SketchItem, 'id'> = { kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]], lt: 'FENCE_A' };
    const l2: Omit<SketchItem, 'id'> = { kind: 'line', layer: 'E-SPEC', pts: [[0, 500], [1000, 500]] };
    src = addSketch(src, 'GF.dwg', l1).project;
    src = addSketch(src, 'GF.dwg', l2).project;

    const payload = clipPayload(src, 'GF.dwg', sketchOf(src, 'GF.dwg'), [0, 0], MM);
    expect(payload.linetypes).toEqual([customA, customB]);
    const back = roundTrip(clipText(payload));
    expect(back.linetypes).toEqual([customA, customB]);

    // Pasting into a different project without those linetypes adds both definitions.
    const dst: Project = { ...sampleProject, id: 'p2', cadSketch: undefined, cadLayerStyle: undefined, cadLayerFile: undefined, cadLinetypes: undefined };
    const res = withPasted(dst, 'L1.dwg', back, pastedItems(back, 'L1.dwg', MM, [0, 0]).items);
    expect(res.project.cadLinetypes).toEqual([customA, customB]);
    expect(layerStylesOf(res.project, 'L1.dwg')['E-SPEC']?.lt).toBe('LAYER_LT');

    // Pasting into a project that already defines FENCE_A keeps the target project's definition.
    const ownDef = { name: 'FENCE_A', pattern: [2, -1] };
    const dstExisting: Project = { ...dst, cadLinetypes: [ownDef] };
    const res2 = withPasted(dstExisting, 'L1.dwg', back, pastedItems(back, 'L1.dwg', MM, [0, 0]).items);
    expect(res2.project.cadLinetypes).toEqual([ownDef, customB]);
  });

  it('rejects damaged custom linetypes or unreferenced unknown linetypes in clipboard JSON', () => {
    const base = clipPayload({ ...p0, cadLinetypes: [customA] }, 'GF.dwg', [{ id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [10, 0]], lt: 'FENCE_A' }], [0, 0], MM);
    expect('error' in parseClip(JSON.stringify({ ...base, linetypes: [{ name: 'BAD:NAME', pattern: [6, -3] }] }))).toBe(true);
    expect('error' in parseClip(JSON.stringify({ ...base, linetypes: undefined }))).toBe(true);
  });
});

describe('Design CAD clipboard: object groups', () => {
  it('preserves whole groups as fresh groups on paste and omits partial groups', () => {
    const { p: base, items } = drawn([line, circle, text]);
    const grouped = groupItems(base, 'GF.dwg', [items[0].id, items[1].id]).project;

    // Whole group copied -> pasted copy gets its own new group (*A2 in same file, *A1 in another file).
    const fullClip = roundTrip(clipText(clipPayload(grouped, 'GF.dwg', sketchOf(grouped, 'GF.dwg'), [0, 0], MM)));
    expect(fullClip.groups).toEqual([[0, 1]]);
    const sameFile = withPasted(grouped, 'GF.dwg', fullClip, pastedItems(fullClip, 'GF.dwg', MM, [100, 0]).items).project;
    expect(groupsOf(sameFile, 'GF.dwg')).toEqual([
      { name: '*A1', members: ['S1', 'S2'] },
      { name: '*A2', members: ['S4', 'S5'] }
    ]);

    // Partial group copied -> no group entry in clipboard.
    const partial = clipPayload(grouped, 'GF.dwg', [items[0], items[2]], [0, 0], MM);
    expect(partial.groups).toBeUndefined();

    // Rejects damaged group indices.
    expect('error' in parseClip(JSON.stringify({ ...fullClip, groups: [[0]] }))).toBe(true);
    expect('error' in parseClip(JSON.stringify({ ...fullClip, groups: [[0, 99]] }))).toBe(true);
    expect('error' in parseClip(JSON.stringify({ ...fullClip, groups: [[0, 1], [1, 2]] }))).toBe(true);
  });
});
