import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import { northArrowItems, roomTagItems, textUnits } from './cadAnnotate';
import { annoFindings, fixHeights, isoAtLeast, layoutScaleOf, paperScaleOf, northArrowsIn, printedMm, rescaleItems, rescaleTotal, type AnnoCtx } from './cadRescale';
import { keynoteItems } from './cadText';

const MPU = 0.001; // a drawing in millimetres
const h100 = 250; // 2.5 mm at 1:100 is 250 units
let n = 0;
const withIds = (xs: Omit<SketchItem, 'id'>[]): SketchItem[] => xs.map((x) => ({ ...x, id: `T${(n += 1)}` }));
const text = (id: string, s: string, h: number, at: [number, number] = [0, 0], layer = 'LV-ANNO'): SketchItem => ({ id, kind: 'text', layer, pts: [at], text: s, h, rot: 0 });
const look = { arrow: 'closed' as const, size: 250, off: 500, ext: 100, gap: 50 };
const plan = (): SketchItem[] => [
  { id: 'W1', kind: 'line', layer: 'A-WALL', pts: [[0, 0], [5000, 0]] },
  { id: 'D1', kind: 'point', layer: 'E-DEV', pts: [[100, 100]] },
  { id: 'H1', kind: 'pline', layer: 'LV-HATCH', pts: [[0, 0], [1000, 0], [1000, 1000]], closed: true, hatch: { pattern: 'ansi31', scale: 3, angle: 0 } },
  text('T1', 'Lobby', h100, [1000, 1000]),
  { id: 'M1', kind: 'mtext', layer: 'LV-ANNO', pts: [[0, 2000]], h: h100, w: 4000, note: [{ runs: [{ s: 'Note' }] }], just: 'TL' },
  { id: 'X1', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [3000, 0], [1500, 600]], h: h100, look },
  { id: 'L1', kind: 'mleader', layer: 'LV-ANNO', pts: [[2000, 2000], [1000, 1000]], h: h100, w: 3000, note: [{ runs: [{ s: 'See' }] }], ml: { style: 'S', arrow: 'closed', size: 250, land: 500, gap: 100 } },
  ...withIds(keynoteItems(1, [500, 500], 'Panel', h100, 'LV-ANNO', [])).map((x, i) => ({ ...x, id: `K${i}` })),
  { id: 'C1', kind: 'pline', layer: 'LV-ANNO', pts: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]], closed: true, cloud: 400 }
];

describe('rescaleItems', () => {
  it('doubles what is drawn from 1:100 to 1:200 and leaves walls, devices and hatches', () => {
    const items = plan(), r = rescaleItems(items, 'all', 100, 200), by = (id: string) => r.items.find((x) => x.id === id)!;
    expect(r.items.map((x) => x.id)).toEqual(items.map((x) => x.id));
    expect(by('T1').h).toBe(500);
    expect(by('M1').h).toBe(500); expect(by('M1').w).toBe(8000);
    expect(by('X1').h).toBe(500); expect(by('X1').look).toMatchObject({ size: 500, off: 1000, ext: 200, gap: 100 });
    expect(by('L1').ml).toMatchObject({ size: 500, land: 1000, gap: 200 }); expect(by('L1').h).toBe(500); expect(by('L1').w).toBe(6000);
    expect(by('L1').pts).toEqual([[3000, 3000], [1000, 1000]]); // the landing moves out from the arrowhead
    expect(by('K0').h).toBe(500); expect(by('K0').pts[0]).toEqual([500, 500]); // the bubble about its centre
    expect(by('C1').cloud).toBe(800); expect(by('C1').pts).toEqual(items.find((x) => x.id === 'C1')!.pts);
    for (const id of ['W1', 'D1', 'H1']) expect(by(id)).toBe(items.find((x) => x.id === id));
    expect(r.counts).toEqual({ texts: 2, dimensions: 1, leaders: 1, tags: 0, keynotes: 1, clouds: 1, frames: 0 });
    expect(rescaleTotal(r.counts)).toBe(6);
    expect(r.left.northArrows).toBe(0);
  });
  it('halves them from 1:200 to 1:100', () => {
    const r = rescaleItems(plan(), 'all', 200, 100);
    expect(r.items.find((x) => x.id === 'T1')!.h).toBe(125);
    expect(r.items.find((x) => x.id === 'X1')!.look!.size).toBe(125);
    expect(r.items.find((x) => x.id === 'C1')!.cloud).toBe(200);
  });
  it('rescales only the selection', () => {
    const r = rescaleItems(plan(), ['T1', 'C1'], 100, 200);
    expect(r.items.find((x) => x.id === 'T1')!.h).toBe(500);
    expect(r.items.find((x) => x.id === 'M1')!.h).toBe(250);
    expect(r.counts).toMatchObject({ texts: 1, clouds: 1, dimensions: 0 });
  });
  it('keeps a text about its anchor and a framed or DTAG text where it is', () => {
    const tag: SketchItem = { ...text('G1', 'L1', 250, [50, 50]), just: 'ML', dtag: { key: 'lv:1', show: 'circuit' } };
    const framed: SketchItem = { ...text('F1', 'A', 250, [100, 100]), just: 'MC', frame: 'box' };
    const r = rescaleItems([tag, framed], 'all', 100, 200);
    expect(r.items[0]).toMatchObject({ h: 500, pts: [[50, 50]] });
    expect(r.items[1]).toMatchObject({ h: 500, pts: [[100, 100]] });
    expect(r.counts).toMatchObject({ tags: 1, frames: 1, texts: 0 });
  });
  it('scales a room tag about its centre as one tag, and says a north arrow is left', () => {
    const tag = withIds(roomTagItems('Lobby', 12.5, [4000, 3000], h100)), arrow = withIds(northArrowItems([8000, 8000], h100));
    const r = rescaleItems([...tag, ...arrow], 'all', 100, 200);
    expect(r.counts).toMatchObject({ tags: 1, texts: 0 });
    expect(r.left.northArrows).toBe(1);
    arrow.forEach((a, i) => expect(r.items[tag.length + i]).toBe(a));
    const [name, area] = r.items;
    expect(name.h).toBe(500); expect(area.h).toBe(400);
    expect((name.pts[0][1] - area.pts[0][1])).toBeCloseTo(1.5 * 500, 6); // still 1.5 heights apart
    expect(northArrowsIn([...tag, ...arrow]).size).toBe(1);
  });
  it('scales a keynote legend about its title', () => {
    const k = withIds(keynoteItems(1, [0, 0], 'Panel', h100, 'LV-ANNO', [], [1000, 5000]));
    const r = rescaleItems(k, 'all', 100, 200), title = r.items.find((x) => x.text === 'KEYNOTES')!;
    expect(title.pts[0]).toEqual([1000, 5000 - 250]);
    const line = r.items.find((x) => x.text === '1  Panel')!, was = k.find((x) => x.text === '1  Panel')!;
    expect(line.pts[0][1]).toBeCloseTo(title.pts[0][1] + 2 * (was.pts[0][1] - (5000 - 250)), 6);
  });
  it('does nothing for a factor that is not positive', () => {
    const r = rescaleItems(plan(), 'all', 100, 0);
    expect(rescaleTotal(r.counts)).toBe(0);
  });
});

describe('printedMm', () => {
  it('prints 2.5 mm text drawn for 1:100 at 1.25 mm on a 1:200 sheet', () => {
    expect(printedMm(h100, MPU, 100)).toBe(2.5);
    expect(printedMm(h100, MPU, 200)).toBe(1.25);
  });
  it('agrees with the Page setup warning (drawnTextMm: mm × drawn scale ÷ sheet scale) for the same case', () => {
    const drawn = { scale: 100, mm: 2.5 }, sheet = 200; // what drawnTextMm gives, and a 1:200 sheet
    const h = textUnits({ textMm: drawn.mm, scale: drawn.scale }, MPU);
    expect(+printedMm(h, MPU, sheet).toFixed(1)).toBe(+((drawn.mm * drawn.scale) / sheet).toFixed(1));
    expect(+printedMm(h, MPU, sheet).toFixed(1)).toBe(1.3);
  });
});

describe('annoFindings and fixHeights', () => {
  const at200 = (_it: SketchItem) => ({ scale: 200, where: 'layout A3 GF, 1:200' });
  const ctx = (extra: Partial<AnnoCtx> = {}): AnnoCtx => ({ metresPerUnit: MPU, scaleOf: at200, ...extra });
  it('lists small, ISO, mixed, overlap and override in that order, numbered', () => {
    const items: SketchItem[] = [
      text('A', 'DB-GF1/L3', 250, [0, 0], 'E-TXT'), // 1.25 mm: small
      text('B', 'Big', 700, [100000, 0], 'E-TXT'), // 3.5 mm: ISO
      text('C', 'Odd', 600, [200000, 0], 'E-TXT'), // 3 mm: not ISO
      text('P', 'One', 500, [300000, 0], 'E-OVR'), text('Q', 'Two', 500, [300200, 100], 'E-OVR'), // 2.5 mm, overlapping
      { id: 'X', kind: 'dim', layer: 'LV-ANNO', pts: [[0, 0], [3000, 0], [1500, 600]], h: 500, look, text: '12.5' }
    ];
    const f = annoFindings(items, ctx(), 1.8);
    expect(f.map((x) => [x.n, x.kind, x.id])).toEqual([[1, 'small', 'A'], [2, 'iso', 'C'], [3, 'mixed', 'A'], [4, 'overlap', 'P'], [5, 'override', 'X']]);
    expect(f[0].text).toBe('"DB-GF1/L3" prints 1.25 mm (layout A3 GF, 1:200)');
    expect(f[1].text).toBe('"Odd" prints 3 mm, not an ISO height (layout A3 GF, 1:200)');
    expect(f[2].text).toBe('Layer E-TXT has 3 text heights: 1.25, 3, 3.5 mm');
    expect(f[2].ids).toEqual(['A', 'B', 'C']);
    expect(f[3].text).toBe('"One" overlaps "Two"');
    expect(f[4].text).toBe('Dimension text typed over: "12.5" (measures "3.00")');
  });
  it('finds a text over a device symbol, and nothing when all is well', () => {
    const t = text('A', 'DB', 500, [0, 0], 'E-TXT');
    expect(annoFindings([t], ctx({ devices: [{ at: [100, 100], r: 300 }] }), 1.8).map((x) => x.text)).toEqual(['"DB" overlaps a device symbol']);
    expect(annoFindings([t], ctx({ devices: [{ at: [5000, 5000], r: 300 }] }), 1.8)).toEqual([]);
  });
  it('skips texts in no viewport for size and mixed checks', () => {
    const f = annoFindings([text('A', 'x', 100)], ctx({ scaleOf: () => undefined }), 1.8);
    expect(f).toEqual([]);
  });
  it('raises the small texts to the smallest ISO height at their print scale', () => {
    const items = [text('A', 'a', 250), text('B', 'b', 250, [9000, 0]), text('C', 'c', 500, [18000, 0])];
    const f = annoFindings(items, ctx(), 1.8), r = fixHeights(items, f, ctx(), 1.8);
    expect(f.filter((x) => x.kind === 'small').map((x) => x.id)).toEqual(['A', 'B']);
    expect(r.fixed).toBe(2);
    expect(r.items.map((x) => x.h)).toEqual([360, 360, 500]); // 1.8 mm at 1:200 is 360 units
    expect(annoFindings(r.items, ctx(), 1.8).filter((x) => x.kind === 'small')).toEqual([]);
    const r25 = fixHeights(items, annoFindings(items, ctx(), 2.5), ctx(), 2.5);
    expect(r25.items.map((x) => x.h)).toEqual([500, 500, 500]);
    expect(isoAtLeast(2)).toBe(2.5);
  });
});

describe('where things print', () => {
  const layout = { name: 'A3 GF', paper: [420, 297] as [number, number], viewports: [
    { x: 10, y: 10, w: 200, h: 100, cx: 0, cy: 0, vh: 20000 }, // 1:200 (mm units: 20000 units over 100 mm)
    { x: 220, y: 10, w: 100, h: 100, cx: 100000, cy: 0, vh: 10000 } // 1:100
  ] };
  it('maps an item to the viewport that shows it and reads its scale', () => {
    const of = layoutScaleOf([layout], 1);
    expect(of(text('A', 'x', 250, [1000, 1000]))).toEqual({ scale: 200, where: 'layout A3 GF, 1:200' });
    expect(of(text('B', 'x', 250, [100000, 0]))).toEqual({ scale: 100, where: 'layout A3 GF, 1:100' });
    expect(of(text('C', 'x', 250, [500000, 0]))).toBeUndefined();
    expect(of({ id: 'D', kind: 'dim', layer: 'L', pts: [[0, 0], [2000, 0], [1000, 500]], h: 250 })?.scale).toBe(200);
    expect(paperScaleOf('A1', 100)(text('A', 'x', 250))).toEqual({ scale: 100, where: 'paper A1, 1:100' });
  });
  it('checks a layout by its own viewport scale', () => {
    const f = annoFindings([text('A', 'in 1:200', 250, [1000, 1000]), text('B', 'in 1:100', 250, [100000, 0])], { metresPerUnit: 0.001, scaleOf: layoutScaleOf([layout], 1) }, 1.8);
    expect(f.map((x) => x.text)).toEqual(['"in 1:200" prints 1.25 mm (layout A3 GF, 1:200)', 'Layer LV-ANNO has 2 text heights: 1.25, 2.5 mm']);
  });
});
