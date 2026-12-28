// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { drawingWithDevices, dxfToDwg, INK, openDrawing, readRefGeometry, SNAP, type CadView } from './cadEngine';
import { placeRefExtras, type CadRef } from '../../model/cadRefs';
import { buildSheetDxfPages } from '../../docs/sheetDxf';
import { symSvg } from '../../diagram/symbolLibrary';
import { sampleProject } from '../../data/sampleProject';
import { dimOf, shapesOut, pointStyleOut, blockDefsOut } from '../../model/cadSketch';
import type { CadBlockDef } from '../../model/cadBlocks';
import type { SketchItem } from '../../types';

const root = path.resolve(__dirname, '../../..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root, rel)));
let gf: CadView;

beforeAll(async () => {
  // The desktop app hands the engine over; the same bytes the web version fetches.
  (window as { lvds?: unknown }).lvds = { cadFile: { engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm') } };
  gf = await openDrawing('sample-villa-gf.dxf', bytes('electron/samples/sample-villa-gf.dxf'));
});

describe('CAD engine (Rust, WebAssembly)', () => {
  it('opens a DXF with its layers, colours and full extents', () => {
    expect(gf.info.format).toBe('DXF');
    expect(gf.info.units).toBe(4);
    const wall = gf.info.layers.find((l) => l.name === 'A-WALL')!;
    expect(wall.rgb).toBe(0x808080); // colour 8
    expect(gf.info.layers.find((l) => l.name === 'A-ROOM-NAME')!.rgb).toBe(INK); // colour 7
    expect(gf.info.extents.map(Math.round)).toEqual([-100, -1800, 16100, 12100]);
    expect(gf.segs.length).toBe(gf.info.segments * 4);
  });

  it('draws blocks as drawn: lights, sockets and boards expanded, attributes as texts', () => {
    const light = gf.info.layers.findIndex((l) => l.name === 'E-LIGHT');
    expect(gf.segLayers.filter((l) => l === light).length).toBeGreaterThan(1000);
    expect(gf.info.texts.some((t) => t.s === 'SMDB-GF')).toBe(true);
    expect(gf.info.texts.some((t) => t.s === 'MAJLIS' && t.h === 300)).toBe(true);
  });

  it('snaps to endpoints, midpoints, centres and intersections, on shown layers only', async () => {
    const on = new Uint8Array(gf.info.layers.length).fill(1);
    expect(Array.from(await gf.snap(110, 90, 50, SNAP.endpoint, on))).toEqual([100, 100, SNAP.endpoint]);
    // The inside face of the front wall runs 0–6200 mm (the entrance is at 6200): its midpoint is at 3100.
    expect(Array.from(await gf.snap(3120, 120, 60, SNAP.midpoint, on))).toEqual([3100, 100, SNAP.midpoint]);
    // The first living room light (a block) has its circle's centre at 6687.5, 7375.
    expect(Array.from(await gf.snap(6700, 7390, 100, SNAP.center, on))).toEqual([6687.5, 7375, SNAP.center]);
    const x = await gf.snap(5000 - 50, 4450, 30, SNAP.intersection, on);
    expect(x[2]).toBe(SNAP.intersection);
    const off = on.slice();
    off[gf.info.layers.findIndex((l) => l.name === 'A-WALL')] = 0;
    expect(Array.from(await gf.snap(-10, -90, 50, SNAP.endpoint, on))).toEqual([0, -100, SNAP.endpoint]);
    expect(Array.from(await gf.snap(-10, -90, 50, SNAP.endpoint, off))).toEqual([]); // the outside face of the wall: only on A-WALL
  });

  it('snaps to the nearest point on a line, and the perpendicular from the last point picked', async () => {
    const on = new Uint8Array(gf.info.layers.length).fill(1);
    // The inside face of the front wall (y = 100, x 0–6200).
    expect(Array.from(await gf.snap(2400, 130, 60, SNAP.nearest, on))).toEqual([2400, 100, SNAP.nearest]);
    expect(Array.from(await gf.snap(2450, 130, 60, SNAP.perpendicular, on, [2400, 2000]))).toEqual([2400, 100, SNAP.perpendicular]);
    expect(Array.from(await gf.snap(2450, 130, 60, SNAP.perpendicular, on))).toEqual([]); // no last point
  });

  it('picks the objects in a window or a crossing, and those like one picked', async () => {
    const on = new Uint8Array(gf.info.layers.length).fill(1);
    // The front wall's inside face (y = 100, x 0–6200): a window round it holds it whole; a crossing over its middle also.
    const win = await gf.pickWindow([-50, 50], [6250, 150], false, on);
    const cross = await gf.pickWindow([2000, 50], [3000, 150], true, on);
    expect(win.truncated).toBe(false);
    expect(win.objects.length).toBeGreaterThan(0);
    expect(win.objects.every((o) => o.seg_end > o.seg_start || o.text)).toBe(true);
    expect(cross.objects.length).toBeGreaterThan(0);
    expect((await gf.pickWindow([2000, 50], [3000, 150], false, on)).objects.length).toBeLessThan(cross.objects.length);
    const wide = await gf.pickWindow([-100, -1800], [16100, 12100], true, on);
    expect(wide.objects.length).toBeGreaterThan(cross.objects.length);
    expect((await gf.pickWindow([6250, 150], [-50, 50], false, on)).objects.map((o) => o.id)).toEqual(win.objects.map((o) => o.id)); // corners reversed
    expect((await gf.pickWindow([90000, 90000], [90100, 90100], true, on)).objects).toEqual([]);
    const off = on.slice();
    off.fill(0);
    expect((await gf.pickWindow([-100, -1800], [16100, 12100], true, off)).objects).toEqual([]);
    // Like the first block picked: the same block name on its layer, none for another name.
    const blk = wide.objects.find((o) => o.kind === 'Block' && o.block)!;
    const like = await gf.pickLike('Block', blk.layer, blk.block!, on);
    expect(like.objects.map((o) => o.id)).toContain(blk.id);
    expect(like.objects.every((o) => o.kind === 'Block' && o.block === blk.block && o.layer === blk.layer)).toBe(true);
    expect((await gf.pickLike('Block', blk.layer, 'NO-SUCH-BLOCK', on)).objects).toEqual([]);
    expect((await gf.pickLike('Block', blk.layer, blk.block!, off)).objects).toEqual([]);
  });

  it('opens a DWG and refuses a broken file with a clear message', async () => {
    const dwg = await openDrawing('plan.dwg', bytes('tests/fixtures/cad/plan-2018.dwg'));
    expect(dwg.info.format).toBe('DWG');
    expect(dwg.info.segments).toBeGreaterThan(100);
    await expect(openDrawing('x.dwg', new TextEncoder().encode('AC1032 broken'))).rejects.toThrow(/could not be read/);
    await expect(openDrawing('x.txt', new Uint8Array([1]))).rejects.toThrow(/not a DWG or DXF/);
    // A drawing template is a DWG by another name: taken only where templates are asked for.
    await expect(openDrawing('office.dwt', bytes('tests/fixtures/cad/plan-2018.dwg'))).rejects.toThrow(/not a DWG or DXF/);
    const dwt = await openDrawing('office.dwt', bytes('tests/fixtures/cad/plan-2018.dwg'), undefined, true);
    expect([dwt.file, dwt.info.format]).toEqual(['office.dwt', 'DWG']);
    dwt.close();
    await expect(openDrawing('x.txt', new Uint8Array([1]), undefined, true)).rejects.toThrow(/not a DWG, DXF or DWT/);
  });

  it('lists the blocks inserted with their attributes, for Loads from CAD', () => {
    const blocks = gf.blocks();
    expect(blocks.filter((b) => b.block === 'L1' && b.attributes.CCT === 'DB-GF1/R1')).toHaveLength(8);
    expect(blocks.find((b) => b.block === 'DB-PANEL' && b.attributes.TAG === 'DB-GF1')).toMatchObject({ layer: 'E-BOARD' });
  });

  it('reads linetypes (with LTSCALE) and hatches: solid ones filled, pattern ones with their lines', async () => {
    const d = await openDrawing('linetypes-hatches.dxf', bytes('tests/fixtures/cad/linetypes-hatches.dxf'));
    expect(d.info.linetypes).toEqual([[], [20, -10]]);
    expect([...d.segLinetypes.slice(0, 2)]).toEqual([1, 0]); // the dashed line, then the plain one
    expect(d.segLinetypes.length).toBe(d.segLayers.length);
    expect(d.info.fills.map((f) => [f.solid, f.loops.length, f.lines.length])).toEqual([[true, 1, 0], [false, 1, 1]]);
    expect(d.info.fills[1].lines[0].angle).toBeCloseTo(Math.PI / 4);
    expect(gf.info.fills).toEqual([]); // the sample villa has none
  });

  it('reads back the dashed linetypes of a sheet DXF', async () => {
    const svg = '<svg viewBox="0 0 400 160"><line class="ln" stroke-dasharray="5 4" x1="10" y1="20" x2="300" y2="20"/></svg>';
    const page = buildSheetDxfPages(sampleProject, svg, 'A3', { no: 'E-SLD-01', title: 'SLD', index: 1, count: 1 })[0];
    const d = await openDrawing('sheet.dxf', new TextEncoder().encode(page.data));
    expect(d.info.linetypes.some((l) => l[0] > 0 && l[1] < 0)).toBe(true);
    expect(d.segLinetypes.some((v) => v > 0)).toBe(true);
  });

  it('reads the symbol blocks of a sheet DXF as the same drawing as the loose symbols', async () => {
    const draw = (inner: string) => buildSheetDxfPages(sampleProject, `<svg viewBox="0 0 400 160">${inner}</svg>`, 'A3', { no: 'E-SLD-01', title: 'SLD', index: 1, count: 1 })[0].data;
    const sym = symSvg('cb', 100, 60, 1) + symSvg('rcd', 200, 60, 1, true);
    const blocks = await openDrawing('blocks.dxf', new TextEncoder().encode(draw(sym)));
    const loose = await openDrawing('loose.dxf', new TextEncoder().encode(draw(sym.replace(/ data-sym(?:-[a-z]+)?="[^"]*"/g, ''))));
    expect(blocks.info.extents.map(Math.round)).toEqual(loose.info.extents.map(Math.round));
    expect(blocks.info.layers.some((l) => l.name === 'E-SYMBOL')).toBe(true);
  });

  it('keeps a reference\'s texts and fills, and Bind saves them into a copy of the plan as texts and hatches', async () => {
    const g = await readRefGeometry('linetypes-hatches.dxf', bytes('tests/fixtures/cad/linetypes-hatches.dxf'));
    expect(g.fills!.map((f) => [f.solid, f.loops[0].length, f.lines.length])).toEqual([[true, 4, 0], [false, 4, 1]]);
    expect(g.fills![1].loops[0]).toEqual([[20, 20], [30, 20], [30, 30], [20, 30]]);
    const ref: CadRef = { name: 'STR', file: 'linetypes-hatches.dxf', type: 'overlay', at: [1000, 0], scale: 1, rot: 0, fade: 50, print: true };
    const { fills } = placeRefExtras(g, ref);
    const shapes = [...fills.map((f) => ({ layer: 'STR$0$0', kind: 'hatch', pts: [], loops: f.loops, solid: f.solid, lines: f.lines })), { layer: 'STR$0$0', kind: 'text', pts: [[1000, 0]], text: 'GRID A', h: 2.5, rot: 0 }];
    const saved = await openDrawing('saved.dxf', await drawingWithDevices(gf, [], shapes));
    expect(saved.info.fills.map((f) => f.solid)).toEqual([true, false]);
    expect(saved.info.fills[1].lines[0].angle).toBeCloseTo(Math.PI / 4);
    expect(saved.info.texts.some((t) => t.s === 'GRID A')).toBe(true);
    saved.close();
  });

  it('saves justified texts with their alignment, and reads them back anchored on their baseline', async () => {
    const shapes = [
      { layer: 'LV-ANNO', kind: 'text', pts: [[1000, 500]], text: 'JUST-MC', h: 250, rot: 0, just: 'MC' },
      { layer: 'LV-ANNO', kind: 'text', pts: [[3000, 500]], text: 'JUST-TR', h: 250, rot: Math.PI / 2, just: 'TR' },
      { layer: 'LV-ANNO', kind: 'text', pts: [[5000, 500]], text: 'JUST-L', h: 250, rot: 0 }
    ];
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`just.${as}`, await drawingWithDevices(gf, [], shapes, as));
      // Middle centre: read centred, half a height below the anchor.
      const mc = saved.info.texts.find((t) => t.s === 'JUST-MC')!;
      expect([mc.align, mc.x, mc.y, mc.h], as).toEqual([1, 1000, 375, 250]);
      // Top right, up the page: the baseline is a height to the right of the anchor.
      const tr = saved.info.texts.find((t) => t.s === 'JUST-TR')!;
      expect(tr.align, as).toBe(2); expect(tr.x, as).toBeCloseTo(3250, 6); expect(tr.y, as).toBeCloseTo(500, 6); expect(tr.rot, as).toBeCloseTo(Math.PI / 2, 6);
      const l = saved.info.texts.find((t) => t.s === 'JUST-L')!;
      expect([l.align, l.x, l.y], as).toEqual([0, 5000, 500]);
      saved.close();
    }
  });

  it('reads text fitted between two points at the first point, along the line and as wide as the distance', async () => {
    const text = (s: string, extra: string) => `0\nTEXT\n8\n0\n10\n100\n20\n200\n30\n0\n40\n20\n1\n${s}\n${extra}`;
    const dxf = `0\nSECTION\n2\nENTITIES\n${text('FIT', '72\n5\n11\n130\n21\n240\n31\n0\n73\n0\n')}${text('MID', '72\n1\n11\n300\n21\n400\n31\n0\n73\n0\n')}${text('LEFT', '')}0\nENDSEC\n0\nEOF\n`;
    const v = await openDrawing('fit.dxf', new TextEncoder().encode(dxf));
    const get = (s: string) => v.info.texts.find((t) => t.s === s)!;
    const f = get('FIT');
    expect([f.x, f.y, f.h, f.align]).toEqual([100, 200, 20, 0]);
    expect(f.w).toBeCloseTo(50, 6); expect(f.rot).toBeCloseTo(Math.atan2(40, 30), 6);
    expect([get('MID').x, get('MID').y, get('MID').align, get('MID').w]).toEqual([300, 400, 1, 0]);
    expect([get('LEFT').x, get('LEFT').y, get('LEFT').align, get('LEFT').w]).toEqual([100, 200, 0, 0]);
    v.close();
  });

  it('saves a note as one MTEXT with its box, attachment and codes, read back as a text per line', async () => {
    const items: SketchItem[] = [{ id: 'n', kind: 'mtext', layer: 'LV-ANNO', pts: [[1000, 3000]], h: 250, w: 3000, note: [{ runs: [{ s: 'GENERAL ', b: true }, { s: 'NOTES' }] }, { runs: [{ s: 'Second line', u: true }] }] }];
    const shapes = shapesOut(items, 0.001);
    expect(shapes).toEqual([{ layer: 'LV-ANNO', kind: 'mtext', pts: [[1000, 3000]], text: '{\\fArial|b1|i0;GENERAL }NOTES\\P\\LSecond line\\l', h: 250, rot: undefined, just: 'TL', w: 3000, lsp: 1, id: items[0].id }]);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`note.${as}`, await drawingWithDevices(gf, [], shapes, as));
      // The reader lists an MTEXT line by line under its top left corner, the codes gone.
      const lines = saved.info.texts.filter((t) => t.s === 'GENERAL NOTES' || t.s === 'Second line');
      expect(lines.map((t) => [t.s, t.h, t.x]), as).toEqual([['GENERAL NOTES', 250, 1000], ['Second line', 250, 1000]]);
      expect(lines[0].y, as).toBeCloseTo(2750, 6);
      expect(lines[1].y, as).toBeCloseTo(3000 - 2.66 * 250, 6); // the reader spaces an MTEXT's lines 1.66 heights apart
      saved.close();
    }
  });

  it('saves the drawing\'s own blocks as BLOCK records and INSERT entities, read back as one block showing its objects', async () => {
    const def: CadBlockDef = { name: 'DB-A', units: 4, description: 'Board symbol', items: [{ id: 'r', kind: 'line', layer: '0', pts: [[0, 0], [400, 0]] }, { id: 't', kind: 'text', layer: 'LV-ANNO', pts: [[50, 100]], text: 'DB', h: 100 }] };
    const ins: SketchItem = { id: 'b', kind: 'insert', layer: 'E-POWER', pts: [[3000, 3000]], block: 'DB-A', sc: 2 };
    const shapes = [...shapesOut([ins], 0.001), ...blockDefsOut([def], 0.001)];
    expect(shapes[0]).toEqual({ layer: 'E-POWER', kind: 'insert', pts: [[3000, 3000]], name: 'DB-A', sc: 2, rot: 0, atts: [], id: ins.id });
    expect(shapes[1]).toMatchObject({ kind: 'blockdef', name: 'DB-A', units: 4, text: 'Board symbol' });
    expect(shapes[1].items!.map((x) => x.kind)).toEqual(['line', 'text']);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`blocks.${as}`, await drawingWithDevices(gf, [], shapes, as));
      expect(saved.blocks().filter((b) => b.block === 'DB-A').map((b) => b.layer), as).toEqual(['E-POWER']);
      const t = saved.info.texts.find((x) => x.s === 'DB')!;
      expect([t.x, t.y, t.h], as).toEqual([3100, 3200, 200]);
      saved.close();
    }
  });

  it('saves a block\'s attribute definitions and an insert\'s values as ATTDEF and ATTRIB entities, read back on the insert', async () => {
    const def: CadBlockDef = { name: 'LT', units: 4, items: [{ id: 'c', kind: 'circle', layer: '0', pts: [[0, 0]], r: 100 }, { id: 'a', kind: 'attdef', layer: '0', pts: [[150, 0]], tag: 'CIRCUIT', prompt: 'Circuit', text: 'L1', h: 50 }, { id: 'w', kind: 'attdef', layer: '0', pts: [[150, -80]], tag: 'WATTS', text: '36', h: 40, att: { invisible: true } }] };
    const ins: SketchItem = { id: 'b', kind: 'insert', layer: 'E-LIGHTING', pts: [[5000, 3000]], block: 'LT', attrs: { CIRCUIT: 'DB1/L3' } };
    const shapes = [...shapesOut([ins], 0.001, [def]), ...blockDefsOut([def], 0.001)];
    expect(shapes[0].atts!.map((a) => [a.tag, a.text, a.pts[0], a.flags!.invisible])).toEqual([['CIRCUIT', 'DB1/L3', [5150, 3000], false], ['WATTS', '36', [5150, 2920], true]]);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`atts.${as}`, await drawingWithDevices(gf, [], shapes, as));
      expect(saved.blocks().find((b) => b.block === 'LT')?.attributes, as).toEqual({ CIRCUIT: 'DB1/L3', WATTS: '36' });
      saved.close();
    }
  });

  it('saves a drawn line\'s own colour, linetype and lineweight, read back as the piece it explodes into', async () => {
    const { drawnFromPieces } = await import('../../model/cadTakeOver');
    const { explodeObjects } = await import('./cadEngine');
    const shapes = shapesOut([{ id: 'r', kind: 'line', layer: 'LV-SKETCH', pts: [[90000, 90000], [91000, 90000]], color: '#ff0000', lt: 'dashed', lw: 0.35 }, { id: 'p', kind: 'line', layer: 'LV-SKETCH', pts: [[90000, 90500], [91000, 90500]] }], 0.001);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`style.${as}`, await drawingWithDevices(gf, [], shapes, as));
      const on = new Uint8Array(saved.info.layers.length).fill(1);
      const { objects } = await saved.pickWindow([89990, 89990], [91010, 90510], false, on);
      expect(objects.length, as).toBe(2);
      const { pieces } = await explodeObjects(saved, objects.map((o) => o.handle));
      const [red, plain] = objects.map((o) => drawnFromPieces(pieces[o.handle] ?? [])[0]).sort((a, b) => a.pts[0][1] - b.pts[0][1]);
      expect(red, as).toMatchObject({ color: '#ff0000', lt: 'dashed', ltName: 'DASHED', lw: 0.35 });
      expect(plain.color, as).toBeUndefined(); expect(plain.lt, as).toBeUndefined(); expect(plain.lw, as).toBeUndefined();
      saved.close();
    }
  });

  it('saves a loaded .lin linetype (name and pattern) to DXF and DWG and reads it back when opened with the loaded linetype', async () => {
    const { drawnFromPieces } = await import('../../model/cadTakeOver');
    const { explodeObjects } = await import('./cadEngine');
    const loaded = [{ name: 'MY_CUSTOM_LT', pattern: [10, -4, 0, -4] }];
    const item: SketchItem = { id: 'cl', kind: 'line', layer: 'LV-SKETCH', pts: [[90000, 91000], [95000, 91000]], lt: 'MY_CUSTOM_LT' };
    const shapes = shapesOut([item], 0.001, [], 1, loaded);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`custom-lt.${as}`, await drawingWithDevices(gf, [], shapes, as));
      expect(saved.info.linetypes, as).toContainEqual([1000, -400, 0, -400]);
      const on = new Uint8Array(saved.info.layers.length).fill(1);
      const { objects } = await saved.pickWindow([89990, 90990], [95010, 91010], false, on);
      expect(objects.length, as).toBe(1);
      const { pieces } = await explodeObjects(saved, [objects[0].handle]);
      const [back] = drawnFromPieces(pieces[objects[0].handle] ?? [], { linetypes: loaded });
      expect(back, as).toMatchObject({ lt: 'MY_CUSTOM_LT', ltName: 'MY_CUSTOM_LT' });
      saved.close();
    }
  });

  it('scales drawn linetypes once in saved DXF and DWG without rescaling the opened drawing\'s own linetypes', async () => {
    const item: SketchItem = { id: 'd1', kind: 'line', layer: 'LV-SKETCH', pts: [[90000, 90000], [95000, 90000]], lt: 'dashed' };
    for (const as of ['dxf', 'dwg'] as const) {
      const s1 = await openDrawing(`lt1.${as}`, await drawingWithDevices(gf, [], shapesOut([item], 0.001, [], 1), as));
      const s2 = await openDrawing(`lt2.${as}`, await drawingWithDevices(gf, [], shapesOut([item], 0.001, [], 2), as));
      expect(s1.info.linetypes, as).toContainEqual([600, -300]);
      expect(s2.info.linetypes, as).toContainEqual([1200, -600]);
      expect(s2.info.linetypes, as).not.toContainEqual([2400, -1200]); // never applied twice
      s1.close(); s2.close();
    }
    // Opened drawing with its own DASHED ([10, -5] at $LTSCALE = 2 -> [20, -10]) is never rescaled when saving a drawn object.
    const host = await openDrawing('linetypes-hatches.dxf', bytes('tests/fixtures/cad/linetypes-hatches.dxf'));
    const hiddenItem: SketchItem = { id: 'h1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 200], [1000, 200]], lt: 'hidden' };
    const saved = await openDrawing('host-lt.dxf', await drawingWithDevices(host, [], shapesOut([hiddenItem], 0.001, [], 2), 'dxf'));
    expect(saved.info.linetypes).toContainEqual([20, -10]); // opened drawing's own dashed line untouched
    saved.close(); host.close();
  });

  it('saves drawn points as POINT entities, found by the Node snap, with the point style in the header', async () => {
    const shapes = [...shapesOut([{ id: 'p', kind: 'point', layer: 'LV-SKETCH', pts: [[2500, 2500]] }], 0.001), pointStyleOut({ mode: 34, size: 5, relative: true })];
    expect(shapes).toEqual([{ layer: 'LV-SKETCH', kind: 'point', pts: [[2500, 2500]], id: 'p' }, { layer: '', kind: 'pointstyle', pts: [], mode: 34, r: -5 }]);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`points.${as}`, await drawingWithDevices(gf, [], shapes, as));
      // A point has no line to pick, but the Node snap finds it.
      const on = new Uint8Array(saved.info.layers.length).fill(1);
      const s = await saved.snap(2501, 2499, 5, SNAP.node, on);
      expect([s[0], s[1], s[2]], as).toEqual([2500, 2500, SNAP.node]);
      saved.close();
    }
    const dxf = new TextDecoder().decode(await drawingWithDevices(gf, [], shapes, 'dxf'));
    expect(dxf.slice(dxf.indexOf('$PDMODE'), dxf.indexOf('$PDMODE') + 40)).toMatch(/34/);
    expect(dxf.slice(dxf.indexOf('$PDSIZE'), dxf.indexOf('$PDSIZE') + 40)).toMatch(/-5/);
  });

  it('saves radius and angular dimensions as DIMENSION entities with their lines, arc and text, in DXF and DWG', async () => {
    const look = { arrow: 'closed' as const, size: 90, off: 20, ext: 50, unit: 'm' as const, decimals: 2 };
    const items: SketchItem[] = [
      { id: 'r', kind: 'dim', dimKind: 'radius', layer: 'LV-ANNO', pts: [[1000, 1000], [1500, 1000], [1200, 1000]], h: 90, look },
      { id: 'a', kind: 'dim', dimKind: 'angular', layer: 'LV-ANNO', pts: [[3000, 3000], [4000, 3000], [3000, 4000], [3300, 3300]], h: 90, look }
    ];
    const shapes = shapesOut(items, 0.001);
    expect(shapes.map((x) => [x.kind, x.dim?.form])).toEqual([['dim', 'radius'], ['dim', 'angular']]);
    const blockItems = shapes.flatMap((x) => x.items ?? []);
    expect(blockItems.filter((x) => x.kind === 'arc').length).toBe(1);
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`dims.${as}`, await drawingWithDevices(gf, [], shapes, as));
      expect(saved.info.texts.map((t) => t.s), as).toEqual(expect.arrayContaining(['R0.50', '90.00°']));
      // Every line and the arc (stepped into segments) are read back on the annotation layer.
      const anno = saved.info.layers.findIndex((l) => l.name === 'LV-ANNO');
      let n = 0;
      for (let i = 0; i < saved.segLayers.length; i += 1) if (saved.segLayers[i] === anno) n += 1;
      expect(n, as).toBeGreaterThanOrEqual(blockItems.filter((x) => x.kind === 'line').length + 8);
      saved.close();
    }
  });

  it('saves a dimension\'s text centred on the middle of its baseline, read back centred where the app draws it, in DXF and DWG', async () => {
    const look = { arrow: 'closed' as const, size: 90, off: 20, ext: 50, unit: 'mm' as const, decimals: 0 };
    const items: SketchItem[] = [
      { id: 'up', kind: 'dim', layer: 'LV-DIMTEXT', pts: [[0, 0], [0, 3000], [-600, 1500]], h: 100, look: { ...look, textPos: 'above' }, dir: Math.PI / 2 },
      { id: 'radius', kind: 'dim', dimKind: 'radius', layer: 'LV-DIMTEXT', pts: [[1000, 1000], [1500, 1000], [1200, 1300]], h: 90, look },
      { id: 'angular', kind: 'dim', dimKind: 'angular', layer: 'LV-DIMTEXT', pts: [[3000, 3000], [4000, 3000], [3000, 4000], [3300, 3300]], h: 90, look }
    ];
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`dimtext.${as}`, await drawingWithDevices(gf, [], shapesOut(items, 0.001), as));
      const layer = saved.info.layers.findIndex((l) => l.name === 'LV-DIMTEXT');
      for (const it of items) {
        const d = dimOf(it, 0.001), t = saved.info.texts.find((x) => x.layer === layer && x.s === d.label);
        expect(t, `${as} ${it.id}`).toBeTruthy();
        expect(t!.align, `${as} ${it.id}`).toBe(1);
        expect(t!.x, `${as} ${it.id}`).toBeCloseTo(d.text[0], 6); expect(t!.y, `${as} ${it.id}`).toBeCloseTo(d.text[1], 6);
        expect(t!.rot, `${as} ${it.id}`).toBeCloseTo(d.angle, 6);
      }
      saved.close();
    }
  });

  it('saves a hatch with its pattern name, an island as a second loop and its link to the polyline it follows, in DXF and DWG, and reads it back', async () => {
    const sq = (id: string, a: number, b: number): SketchItem => ({ id, kind: 'pline', layer: 'LV-SKETCH', closed: true, pts: [[a, a], [b, a], [b, b], [a, b]] });
    const items: SketchItem[] = [
      // The hatch comes first in the list: the polylines it follows are written first all the same.
      { ...sq('H', 1000, 9000), layer: 'LV-HATCH', hatch: { pattern: 'brick', scale: 3, angle: 15, origin: [10, 20] }, holes: [sq('x', 3000, 4000).pts], assoc: ['P', 'Q'] },
      sq('P', 1000, 9000), sq('Q', 3000, 4000)
    ];
    const shapes = shapesOut(items, 0.001);
    expect(shapes[0]).toMatchObject({ kind: 'hatch', name: 'BRICK', srcs: ['P', 'Q'], id: 'H' });
    for (const as of ['dxf', 'dwg'] as const) {
      const saved = await openDrawing(`hatch.${as}`, await drawingWithDevices(gf, [], shapes, as));
      const fill = saved.info.fills!.find((f) => !f.solid && f.loops.length === 2);
      expect(fill, as).toBeTruthy();
      expect(fill!.lines.length, as).toBeGreaterThan(0);
      saved.close();
    }
  });

  it('saves an SLD sheet as DWG with the same layers, texts and extents as its DXF', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><line x1="40" y1="60" x2="700" y2="60" stroke="#000000"/>'
      + '<rect x="100" y="120" width="80" height="40" fill="none" stroke="#000000"/><text x="110" y="200" font-size="12">MDB-01</text></svg>';
    const [page] = buildSheetDxfPages(sampleProject, svg, 'A3');
    const asDxf = await openDrawing('SLD.dxf', new TextEncoder().encode(page.data));
    const dwg = await dxfToDwg(page.data);
    expect(new TextDecoder().decode(dwg.slice(0, 6))).toBe('AC1032'); // the 2018 format
    const asDwg = await openDrawing('SLD.dwg', dwg);
    expect(asDwg.info.format).toBe('DWG');
    expect(asDwg.info.layers.map((l) => l.name)).toEqual(expect.arrayContaining(['E-FRAME', 'E-TITLE']));
    expect(asDwg.info.texts.map((t) => t.s)).toEqual(expect.arrayContaining(['MDB-01']));
    expect(asDwg.info.texts.length).toBe(asDxf.info.texts.length);
    expect(asDwg.info.extents.map(Math.round)).toEqual(asDxf.info.extents.map(Math.round));
  });
});

describe('company title block as a block with attributes (round trip through the engine)', () => {
  const drawn = {
    id: 'tb-d', name: 'ACME block', kind: 'drawn' as const, cols: [], rows: [], cells: [], size: { w: 180, h: 44 },
    shapes: [{ kind: 'line' as const, x1: 0, y1: 0, x2: 180, y2: 0 }, { kind: 'line' as const, x1: 0, y1: 44, x2: 180, y2: 44 }, { kind: 'circle' as const, cx: 10, cy: 10, r: 4 }],
    texts: [{ id: 't1', x: 5, y: 40, h: 2.5, text: 'ACME CONSULTANTS' }, { id: 't2', x: 100, y: 40, h: 3.5, text: '{SheetNo}', tag: 'DWG_NO', orig: 'E-000' }, { id: 't3', x: 150, y: 20, h: 2.5, text: '{Rev}' }]
  };
  it('the DXF the app writes opens with the block, its attributes read, and converts to DWG; exploding the insert gives the block back as a template', async () => {
    const { drawnTitleBlockDxf } = await import('../../docs/titleBlockDxf');
    const { toDxf } = await import('../../docs/dxf');
    const { drawnFromPieces } = await import('../../model/titleBlockImport');
    const { explodeObjects } = await import('./cadEngine');
    const items = drawnTitleBlockDxf(drawn, sampleProject, { x: 230, y: 10, w: 180, h: 44 }, { SheetNo: 'E-SLD-001', Rev: 'B' }).items;
    const dxf = toDxf([{ type: 'polyline', layer: 'E-FRAME', closed: true, points: [[0, 0], [420, 0], [420, 297], [0, 297]] }, ...items], { 'E-FRAME': 7, 'E-TITLE': 7 });
    for (const [name, data] of [['sheet.dxf', new TextEncoder().encode(dxf)], ['sheet.dwg', await dxfToDwg(dxf)]] as const) {
      const v = await openDrawing(name, data);
      const ins = v.blocks().find((b) => b.block === 'TB_ACME_BLOCK');
      expect(ins, name).toBeDefined();
      expect(ins!.attributes, name).toMatchObject({ DWG_NO: 'E-SLD-001', REV: 'B' });
      expect(v.info.texts.some((t) => t.s === 'ACME CONSULTANTS'), name).toBe(true);
      // Importing it again: the insert's pieces make a drawn template of the block's size, its attributes fields.
      const { pieces } = await explodeObjects(v, [ins!.handle]);
      const back = drawnFromPieces(pieces[ins!.handle] ?? Object.values(pieces).flat(), v.info.units, 'back');
      expect(back.size!.w, name).toBeCloseTo(180, 0);
      expect(back.texts!.find((t) => t.tag === 'DWG_NO'), name).toMatchObject({ text: '{SheetNo}', orig: 'E-SLD-001' });
      v.close();
    }
  });
});
