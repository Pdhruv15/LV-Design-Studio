import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import type { CadBlockDef } from './cadBlocks';
import type { PlacedItem } from './cadDevices';
import type { CadObject, CadText } from '../engines/cad/cadEngine';
import {
  devicesBySelection,
  drawingObjectsBySelection,
  lastPickableSketch,
  parseSelectionMode,
  pointInPolygon,
  prevSelectionTracker,
  resolvePreviousSelection,
  segCrossesFence,
  segCrossesOrInsidePolygon,
  segInsidePolygon,
  segsIntersect,
  selectionPreview,
  selectionPrompt,
  sketchBySelection,
  stepSelectionMode
} from './cadSelection';

const line = (id: string, a: [number, number], b: [number, number], extra: Partial<SketchItem> = {}): SketchItem => ({
  id, kind: 'line', layer: 'LV-SKETCH', pts: [a, b], ...extra
});

describe('cadSelection keyword parsing, prompts and previews', () => {
  it('parses F, WP, CP, P, L and their full words', () => {
    expect(parseSelectionMode('F')).toBe('fence');
    expect(parseSelectionMode('FENCE')).toBe('fence');
    expect(parseSelectionMode('WP')).toBe('wp');
    expect(parseSelectionMode('WPOLYGON')).toBe('wp');
    expect(parseSelectionMode('CP')).toBe('cp');
    expect(parseSelectionMode('CPOLYGON')).toBe('cp');
    expect(parseSelectionMode('P')).toBe('previous');
    expect(parseSelectionMode('PREVIOUS')).toBe('previous');
    expect(parseSelectionMode('L')).toBe('last');
    expect(parseSelectionMode('LAST')).toBe('last');
    expect(parseSelectionMode('W')).toBeNull();
    expect(parseSelectionMode('C')).toBeNull();
    expect(parseSelectionMode('ALL')).toBeNull();
  });

  it('builds rubber line for fence and rubber polygon for WP / CP', () => {
    expect(selectionPreview(null, [5, 5])).toEqual([]);
    expect(selectionPreview({ kind: 'fence', pts: [] }, [5, 5])).toEqual([]);
    expect(selectionPreview({ kind: 'fence', pts: [[0, 0]] }, [10, 0])).toEqual([
      { id: '_sel', layer: '', kind: 'line', pts: [[0, 0], [10, 0]] }
    ]);
    expect(selectionPreview({ kind: 'fence', pts: [[0, 0], [10, 0]] }, [10, 10])).toEqual([
      { id: '_sel', layer: '', kind: 'line', pts: [[0, 0], [10, 0], [10, 10]] }
    ]);
    expect(selectionPreview({ kind: 'wp', pts: [[0, 0]] }, [10, 0])).toEqual([
      { id: '_sel', layer: '', kind: 'pline', pts: [[0, 0], [10, 0]] }
    ]);
    expect(selectionPreview({ kind: 'wp', pts: [[0, 0], [10, 0]] }, [10, 10])).toEqual([
      { id: '_sel', layer: '', kind: 'pline', pts: [[0, 0], [10, 0], [10, 10]], closed: true }
    ]);
    expect(selectionPreview({ kind: 'cp', pts: [[0, 0], [10, 0], [10, 10]] }, null)).toEqual([
      { id: '_sel', layer: '', kind: 'pline', pts: [[0, 0], [10, 0], [10, 10]], closed: true }
    ]);
    expect(selectionPrompt({ kind: 'fence', pts: [] })).toContain('first fence point');
    expect(selectionPrompt({ kind: 'wp', pts: [[0, 0]] })).toContain('Enter to finish');
  });

  it('advances active selection mode via stepSelectionMode (points, undo, enter, too few)', () => {
    const start = { kind: 'fence' as const, pts: [] as [number, number][] };
    expect(stepSelectionMode(start, 'U', 'U', null)).toEqual({ kind: 'say', message: 'No point to undo.' });
    const s1 = stepSelectionMode(start, '10,20', '10,20', null);
    expect(s1.kind).toBe('update');
    if (s1.kind !== 'update') return;
    expect(s1.mode.pts).toEqual([[10, 20]]);
    expect(stepSelectionMode(s1.mode, '', '', null).kind).toBe('tooFew');
    const s2 = stepSelectionMode(s1.mode, '30,40', '30,40', null);
    expect(s2.kind).toBe('update');
    if (s2.kind !== 'update') return;
    expect(stepSelectionMode(s2.mode, '', '', null)).toEqual({ kind: 'finish', mode: s2.mode });
    const undone = stepSelectionMode(s2.mode, 'U', 'U', null);
    expect(undone.kind).toBe('update');
    if (undone.kind === 'update') expect(undone.mode.pts).toEqual([[10, 20]]);
  });
});

describe('cadSelection geometry primitives', () => {
  it('detects proper, endpoint-touching, collinear overlapping and disjoint segments', () => {
    expect(segsIntersect([0, 0], [10, 10], [0, 10], [10, 0])).toBe(true);
    expect(segsIntersect([0, 0], [10, 0], [10, 0], [10, 10])).toBe(true);
    expect(segsIntersect([0, 0], [10, 0], [5, 0], [15, 0])).toBe(true);
    expect(segsIntersect([0, 0], [4, 0], [5, 0], [10, 0])).toBe(false);
    expect(segsIntersect([0, 0], [10, 0], [0, 1], [10, 1])).toBe(false);
  });

  it('handles concave U-shaped polygons accurately for pointInPolygon and segInsidePolygon', () => {
    // U-shape: outer 0..10 x 0..10 with top notch 3..7 x 4..10 cut out.
    const uPoly: [number, number][] = [
      [0, 0], [10, 0], [10, 10], [7, 10], [7, 4], [3, 4], [3, 10], [0, 10]
    ];
    expect(pointInPolygon([1, 8], uPoly)).toBe(true);
    expect(pointInPolygon([5, 8], uPoly)).toBe(false);
    expect(pointInPolygon([5, 2], uPoly)).toBe(true);
    expect(pointInPolygon([3, 4], uPoly)).toBe(true);

    // Segment bridging across the empty notch has both endpoints inside, yet is NOT wholly inside!
    expect(segInsidePolygon([1, 8], [9, 8], uPoly)).toBe(false);
    // Segment along the bottom bar IS wholly inside.
    expect(segInsidePolygon([1, 2], [9, 2], uPoly)).toBe(true);
    // Segment bridging across the notch DOES cross/enter the polygon.
    expect(segCrossesOrInsidePolygon([1, 8], [9, 8], uPoly)).toBe(true);
    // Segment strictly inside the empty notch does NOT intersect the U-shape.
    expect(segCrossesOrInsidePolygon([4, 6], [6, 8], uPoly)).toBe(false);
    // Fence crossing two arms of the U-shape.
    expect(segCrossesFence([1, 8], [9, 8], [[5, 0], [5, 5]])).toBe(false);
    expect(segCrossesFence([1, 8], [9, 8], [[5, 5], [5, 10]])).toBe(true);
  });
});

describe('sketchBySelection (F, WP, CP)', () => {
  const items: SketchItem[] = [
    line('L_IN', [2, 2], [8, 2]),
    line('L_CROSS', [5, 5], [15, 5]),
    line('L_OUT', [20, 0], [20, 10]),
    { id: 'C_IN', kind: 'circle', layer: 'LV-SKETCH', pts: [[5, 7]], r: 1.5 },
    { id: 'C_BIG', kind: 'circle', layer: 'LV-SKETCH', pts: [[5, 5]], r: 20 },
    { id: 'P_IN', kind: 'point', layer: 'LV-SKETCH', pts: [[3, 3]] },
    { id: 'T_IN', kind: 'text', layer: 'LV-ANNO', pts: [[1, 1]], text: 'AB', h: 1 },
    { id: 'T_CROSS', kind: 'text', layer: 'LV-ANNO', pts: [[9, 1]], text: 'WIDE TEXT', h: 1 },
    line('XLINE', [5, -100], [5, 100], { infinite: 'xline' })
  ];
  const square: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];

  it('Fence (F) selects only objects crossed by the open fence polyline', () => {
    // Vertical fence at x = 6 from y = 0 to y = 9: crosses L_IN (y=2), L_CROSS (y=5), C_IN (circle at (5,7) r=1.5),
    // does NOT cross C_BIG (fence is strictly inside C_BIG), L_OUT, P_IN, XLINE (x=5).
    const hit = sketchBySelection(items, [[6, 0], [6, 9]], 'fence').map((x) => x.id);
    expect(hit).toEqual(['L_IN', 'L_CROSS', 'C_IN']);

    // Multi-segment fence also crosses L_OUT and XLINE.
    const hit2 = sketchBySelection(items, [[4, 2], [6, 2], [22, 2]], 'fence').map((x) => x.id);
    expect(hit2).toContain('L_IN');
    expect(hit2).toContain('L_OUT');
    expect(hit2).toContain('XLINE');

    // Too few points returns empty.
    expect(sketchBySelection(items, [[0, 0]], 'fence')).toEqual([]);
  });

  it('Window Polygon (WP) selects only objects wholly inside the polygon', () => {
    const hit = sketchBySelection(items, square, 'wp').map((x) => x.id);
    expect(hit).toEqual(['L_IN', 'C_IN', 'P_IN', 'T_IN']);
    // Infinite xline, partially crossing line/text, and enclosing big circle are excluded.
    expect(hit).not.toContain('L_CROSS');
    expect(hit).not.toContain('T_CROSS');
    expect(hit).not.toContain('C_BIG');
    expect(hit).not.toContain('XLINE');
    // Too few points returns empty.
    expect(sketchBySelection(items, [[0, 0], [10, 0]], 'wp')).toEqual([]);
  });

  it('Crossing Polygon (CP) selects objects inside or crossing the polygon', () => {
    const hit = sketchBySelection(items, square, 'cp').map((x) => x.id);
    expect(hit).toEqual(['L_IN', 'L_CROSS', 'C_IN', 'C_BIG', 'P_IN', 'T_IN', 'T_CROSS', 'XLINE']);
    expect(hit).not.toContain('L_OUT');
  });

  it('Crossing Polygon inside a large empty rectangle does not select its outer wireframe', () => {
    const room: SketchItem = { id: 'ROOM', kind: 'pline', layer: 'LV-SKETCH', pts: [[0, 0], [100, 0], [100, 100], [0, 100]], closed: true };
    const tiny: [number, number][] = [[40, 40], [60, 40], [60, 60], [40, 60]];
    expect(sketchBySelection([room], tiny, 'cp')).toEqual([]);
  });

  it('handles block inserts via expanded geometry', () => {
    const defs: CadBlockDef[] = [{
      name: 'SYM',
      items: [line('b1', [0, 0], [4, 0]), line('b2', [4, 0], [4, 4])]
    }];
    const ins: SketchItem = { id: 'I1', kind: 'insert', layer: 'LV-SKETCH', pts: [[2, 2]], block: 'SYM' };
    expect(sketchBySelection([ins], [[0, 0], [10, 0], [10, 10], [0, 10]], 'wp', defs).map((x) => x.id)).toEqual(['I1']);
    expect(sketchBySelection([ins], [[0, 0], [5, 0], [5, 10], [0, 10]], 'wp', defs)).toEqual([]);
    expect(sketchBySelection([ins], [[0, 0], [5, 0], [5, 10], [0, 10]], 'cp', defs).map((x) => x.id)).toEqual(['I1']);
    expect(sketchBySelection([ins], [[3, 0], [3, 10]], 'fence', defs).map((x) => x.id)).toEqual(['I1']);
  });
});

describe('devicesBySelection and drawingObjectsBySelection', () => {
  it('filters placed devices (metres) against F, WP, CP (drawing units)', () => {
    const dev = (key: string, x: number, y: number): PlacedItem => ({
      key, what: 'lv', id: key, x, y, label: key, detail: '', symbol: { shape: 'circle', text: '' }
    });
    const devs = [dev('D1', 5, 5), dev('D2', 9.9, 5), dev('D3', 20, 5)];
    const poly: [number, number][] = [[0, 0], [10000, 0], [10000, 10000], [0, 10000]];
    // metresPerUnit = 0.001 (mm), rUnits = 200 mm -> D2 at 9900 mm is only 100 mm from edge x=10000, so not wholly inside WP!
    expect(devicesBySelection(devs, poly, 'wp', 0.001, 200).map((d) => d.key)).toEqual(['D1']);
    expect(devicesBySelection(devs, poly, 'cp', 0.001, 200).map((d) => d.key)).toEqual(['D1', 'D2']);
    expect(devicesBySelection(devs, [[5100, 0], [5100, 10000]], 'fence', 0.001, 200).map((d) => d.key)).toEqual(['D1']);
  });

  it('filters opened drawing CadObjects with origin offset and texts', () => {
    const segs = new Float32Array([
      // obj 0: line (102, 102) -> (108, 102) with origin (100, 100)
      2, 2, 8, 2,
      // obj 1: line (105, 105) -> (115, 105)
      5, 5, 15, 5
    ]);
    const objs: CadObject[] = [
      { id: 0, kind: 'Line', layer: 0, handle: 'A1', closed: false, seg_start: 0, seg_end: 1 },
      { id: 1, kind: 'Line', layer: 0, handle: 'A2', closed: false, seg_start: 1, seg_end: 2 },
      { id: 2, kind: 'Text', layer: 0, handle: 'A3', closed: false, seg_start: 0, seg_end: 0 }
    ];
    const texts: CadText[] = [{ x: 102, y: 106, h: 1, rot: 0, s: 'HI', layer: 0, rgb: 0, align: 0, o: 2 }];
    const poly: [number, number][] = [[100, 100], [110, 100], [110, 110], [100, 110]];
    expect(drawingObjectsBySelection(objs, segs, [100, 100], texts, poly, 'wp').map((o) => o.handle)).toEqual(['A1', 'A3']);
    expect(drawingObjectsBySelection(objs, segs, [100, 100], texts, poly, 'cp').map((o) => o.handle)).toEqual(['A1', 'A2', 'A3']);
    expect(drawingObjectsBySelection(objs, segs, [100, 100], texts, [[106, 100], [106, 109]], 'fence').map((o) => o.handle)).toEqual(['A1', 'A2']);
  });
});

describe('Last (L) and Previous (P) selection helpers', () => {
  it('lastPickableSketch returns the last visible pickable drawn object', () => {
    expect(lastPickableSketch([])).toBeNull();
    const a = line('S1', [0, 0], [1, 0]), b = line('S2', [0, 1], [1, 1]);
    expect(lastPickableSketch([a, b])?.id).toBe('S2');
  });

  it('prevSelectionTracker keeps previous selection across prompts and per file, and filters unpickable items', () => {
    const tr = prevSelectionTracker();
    const empty = { deviceKeys: [], sketchIds: [], dwHandles: [] };
    // Idle selection {S1, S2}
    tr.sync('a.dxf', false, { deviceKeys: [], sketchIds: ['S1', 'S2'], dwHandles: ['H1'] });
    // Cleared at idle (Esc)
    tr.sync('a.dxf', false, empty);
    expect(tr.get('a.dxf')?.sketchIds).toEqual(['S1', 'S2']);
    // Enter a Select objects prompt and pick S3: previous stays {S1, S2} while inside the prompt!
    tr.sync('a.dxf', true, empty);
    tr.sync('a.dxf', true, { deviceKeys: [], sketchIds: ['S3'], dwHandles: [] });
    expect(tr.get('a.dxf')?.sketchIds).toEqual(['S1', 'S2']);
    // Leave prompt (even if selection cleared on commit): S3 becomes the new previous!
    tr.sync('a.dxf', false, empty);
    expect(tr.get('a.dxf')?.sketchIds).toEqual(['S3']);
    // Separate per drawing file
    expect(tr.get('b.dxf')).toBeUndefined();

    // Resolve filters out erased, locked/off drawing layers, and unpickable sketch items.
    const s1 = line('S1', [0, 0], [1, 0]);
    const o1: CadObject = { id: 0, kind: 'Line', layer: 0, handle: 'H1', closed: false, seg_start: 0, seg_end: 1 };
    const o2: CadObject = { id: 1, kind: 'Line', layer: 1, handle: 'H2', closed: false, seg_start: 1, seg_end: 2 };
    const dwMap = new Map([['dw:H1', { file: 'a.dxf', o: o1 }], ['dw:H2', { file: 'a.dxf', o: o2 }]]);
    const res = resolvePreviousSelection(
      { deviceKeys: ['D1'], sketchIds: ['S1', 'S_LOCKED'], dwHandles: ['H1', 'H2'] },
      [],
      [s1],
      dwMap,
      'a.dxf',
      new Set(['H1']), // H1 erased
      new Uint8Array([1, 0]) // layer 1 locked/off
    );
    expect(res.sketch.map((x) => x.id)).toEqual(['S1']);
    expect(res.dw).toEqual([]);
    expect(res.devices).toEqual([]);
  });
});
