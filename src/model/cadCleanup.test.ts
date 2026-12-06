import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import { followLinks, jumpLine, joinTexts, overkill, swlinkItems, textNumbers, tsumLine } from './cadCleanup';
import { textWidth } from './cadText';

type Pt = [number, number];
const line = (id: string, a: Pt, b: Pt, extra: Partial<SketchItem> = {}): SketchItem => ({ id, kind: 'line', layer: 'LV-SKETCH', pts: [a, b], ...extra });
const text = (id: string, s: string, at: Pt, extra: Partial<SketchItem> = {}): SketchItem => ({ id, kind: 'text', layer: 'LV-ANNO', pts: [at], text: s, h: 250, ...extra });

describe('OVERKILL', () => {
  // The mockup: 11 walls, 9 of them drawn twice (some the other way round), 3 stubs lying partly on a wall.
  const walls = Array.from({ length: 11 }, (_, i) => line(`W${i}`, [0, i * 1000], [4000, i * 1000]));
  const doubles = walls.slice(0, 9).map((w, i) => line(`D${i}`, i % 2 ? w.pts[1] : [w.pts[0][0] + 0.2, w.pts[0][1]], i % 2 ? w.pts[0] : w.pts[1]));
  const stubs = [9, 10, 0].map((i, k) => line(`P${k}`, [3000, i * 1000], [4500, i * 1000]));
  const all = [...walls, ...doubles, ...stubs];
  it('removes 9 duplicates and cuts 3 overlaps back', () => {
    const r = overkill(all, 'all', 1);
    expect(r.removed).toBe(9);
    expect(r.cut).toBe(3);
    expect(r.items).toHaveLength(14);
    expect(r.items.find((x) => x.id === 'P0')!.pts).toEqual([[4000, 9000], [4500, 9000]]);
  });
  it('keeps the earlier of two equal lines', () => {
    const r = overkill([line('A', [0, 0], [10, 0]), line('B', [10, 0], [0, 0])], 'all', 1);
    expect(r.items.map((x) => x.id)).toEqual(['A']);
  });
  it('a short line wholly on a longer one goes and counts as an overlap', () => {
    const r = overkill([line('A', [0, 0], [100, 0]), line('B', [20, 0.5], [60, 0.5])], 'all', 1);
    expect(r.items.map((x) => x.id)).toEqual(['A']);
    expect([r.removed, r.cut]).toEqual([0, 1]);
  });
  it('a line lying on two longer ones is cut back to what neither covers', () => {
    const r = overkill([line('A', [-500, 0], [40, 0]), line('C', [60, 0], [600, 0]), line('B', [0, 0], [100, 0])], 'all', 1);
    expect(r.items.map((x) => x.id)).toEqual(['A', 'C', 'B']);
    expect(r.items[2].pts).toEqual([[40, 0], [60, 0]]);
    expect(r.cut).toBe(1);
  });
  it('tolerance decides what is on what', () => {
    const near = [line('A', [0, 0], [100, 0]), line('B', [0, 3], [100, 3])];
    expect(overkill(near, 'all', 1).items).toHaveLength(2);
    expect(overkill(near, 'all', 5).items).toHaveLength(1);
  });
  it('never touches trays, routes, texts, hatches, dimensions or construction lines, nor lines not picked', () => {
    const tray: SketchItem = { id: 'T', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [100, 0]], tray: { widthMm: 300 } };
    const route: SketchItem = { id: 'R', kind: 'pline', layer: 'E-CABLE', pts: [[0, 0], [100, 0]], cable: { feederId: 'F1' } };
    const xl = line('X', [0, 0], [100, 0], { infinite: 'xline' });
    const items = [tray, route, xl, text('t', 'x', [0, 0]), line('A', [0, 0], [100, 0]), line('B', [0, 0], [100, 0]), line('C', [0, 0], [100, 0])];
    const r = overkill(items, 'all', 1);
    expect(r.items.map((x) => x.id)).toEqual(['T', 'R', 'X', 't', 'A']);
    expect(overkill(items, ['A', 'B'], 1).items.map((x) => x.id)).toEqual(['T', 'R', 'X', 't', 'A', 'C']);
  });
  it('a polyline goes only when every segment is covered', () => {
    const pl = (id: string, pts: Pt[]): SketchItem => ({ id, kind: 'pline', layer: 'LV-SKETCH', pts });
    const base = [line('A', [0, 0], [100, 0]), line('B', [100, 0], [100, 100])];
    expect(overkill([...base, pl('P', [[0, 0], [100, 0], [100, 100]])], 'all', 1).items.map((x) => x.id)).toEqual(['A', 'B']);
    expect(overkill([...base, pl('P', [[0, 0], [100, 0], [200, 50]])], 'all', 1).items.map((x) => x.id)).toEqual(['A', 'B', 'P']);
    expect(overkill([...base, { ...pl('Q', [[0, 0], [100, 0]]), bulges: [0.5] }], 'all', 1).items.map((x) => x.id)).toEqual(['A', 'B', 'Q']);
  });
});

describe('TSUM', () => {
  const texts = [text('1', '1.2 kW', [0, 0]), text('2', '800 W', [0, 0]), text('3', '2 kW', [0, 0]), text('4', '450 W', [0, 0]), text('5', 'Lobby', [0, 0])];
  it('adds W and kW as kW and names the text with no number', () => {
    const { parts, skipped } = textNumbers(texts);
    expect(skipped).toEqual(['Lobby']);
    expect(tsumLine(parts, skipped)).toEqual(['TSUM  5 texts, 4 with a number: 1.2 kW + 800 W + 2 kW + 450 W = 4.45 kW', 'TSUM  No number in: Lobby']);
  });
  it('W only stays in W; 1000 W or more shows as kW', () => {
    expect(tsumLine(textNumbers([text('a', '300 W', [0, 0]), text('b', '450w', [0, 0])]).parts, [])[0]).toBe('TSUM  2 texts, 2 with a number: 300 W + 450 W = 750 W');
    expect(tsumLine(textNumbers([text('a', '600 W', [0, 0]), text('b', '900 W', [0, 0])]).parts, [])[0]).toContain('= 1.5 kW');
  });
  it('metres, plain numbers and a comma decimal are summed apart', () => {
    const { parts } = textNumbers([text('a', 'Run 2,5 m', [0, 0]), text('b', '3 m', [0, 0]), text('c', 'x 4', [0, 0])]);
    expect(parts.map((p) => [p.value, p.unit])).toEqual([[2.5, 'm'], [3, 'm'], [4, '']]);
    expect(tsumLine(parts, [])[0]).toBe('TSUM  3 texts, 3 with a number: 2.5 m + 3 m = 5.5 m; 4 = 4');
  });
});

describe('TXT2MTXT', () => {
  it('joins top to bottom at the top text, as wide as the widest', () => {
    const r = joinTexts([text('b', 'Second', [100, 500]), text('a', 'First line', [100, 900], { layer: 'LV-NOTES' }), text('c', 'Third', [100, 100])])!;
    expect(r.kind).toBe('mtext');
    expect(r.note!.map((p) => p.runs.map((x) => x.s).join(''))).toEqual(['First line', 'Second', 'Third']);
    expect(r.layer).toBe('LV-NOTES');
    expect(r.h).toBe(250);
    expect(r.w).toBeCloseTo(textWidth('First line', 250), 9);
    expect(r.pts[0]).toEqual([100, 1150]);
  });
  it('ties go left to right; texts at different angles are refused', () => {
    expect(joinTexts([text('b', 'B', [200, 0]), text('a', 'A', [0, 0])])!.note!.map((p) => p.runs[0].s)).toEqual(['A', 'B']);
    expect(joinTexts([text('a', 'A', [0, 0]), text('b', 'B', [0, 100], { rot: Math.PI / 4 })])).toBeUndefined();
  });
});

describe('JUMP', () => {
  const wire = line('W', [0, 0], [1000, 0]);
  const cross = (x: number) => line(`C${x}`, [x, -200], [x, 200]);
  it('draws a half-circle at each crossing, on the left of travel', () => {
    const r = jumpLine(wire, [cross(300), cross(500), cross(800)], 50, 'arc')!;
    expect(r.jumps).toBe(3);
    const arcs = r.items.filter((x) => x.kind === 'arc');
    expect(arcs).toHaveLength(3);
    expect(arcs[0]).toMatchObject({ pts: [[300, 0]], r: 50, a0: 0, a1: Math.PI });
    expect(r.items.filter((x) => x.kind === 'line')).toHaveLength(4);
    expect(r.items[0].pts).toEqual([[0, 0], [250, 0]]);
  });
  it('a gap of 2r in gap mode, with no arc', () => {
    const r = jumpLine(wire, [cross(500)], 50, 'gap')!;
    expect(r.items.map((x) => x.pts)).toEqual([[[0, 0], [450, 0]], [[550, 0], [1000, 0]]]);
  });
  it('skips crossings near an end or too close to the one before, and says how many', () => {
    const r = jumpLine(wire, [cross(60), cross(500), cross(540), cross(950)], 50, 'arc')!;
    expect([r.jumps, r.skipped]).toEqual([1, 3]);
  });
  it('refuses trays, routes, closed and arc polylines', () => {
    expect(jumpLine({ ...wire, tray: { widthMm: 300 } }, [], 50, 'arc')).toBeUndefined();
    expect(jumpLine({ ...wire, kind: 'pline', closed: true }, [], 50, 'arc')).toBeUndefined();
    expect(jumpLine({ ...wire, kind: 'pline', bulges: [1] }, [], 50, 'arc')).toBeUndefined();
  });
  it('follows a polyline round a bend and keeps its layer', () => {
    const pl: SketchItem = { id: 'P', kind: 'pline', layer: 'E-LIGHT', pts: [[0, 0], [1000, 0], [1000, 1000]] };
    const r = jumpLine(pl, [line('V', [500, -100], [500, 100]), line('H', [900, 500], [1100, 500])], 50, 'arc')!;
    expect(r.jumps).toBe(2);
    expect(r.items.every((x) => x.layer === 'E-LIGHT')).toBe(true);
  });
});

describe('SWLINK', () => {
  const sw = { key: 'acc:1', at: [0, 0] as Pt }, lights = [{ key: 'lv:far', at: [10000, 0] as Pt }, { key: 'lv:near', at: [1000, 0] as Pt }, { key: 'lv:mid', at: [1000, 3000] as Pt }];
  it('visits the nearest light first, then the nearest not yet visited', () => {
    const r = swlinkItems(sw, lights, 250);
    expect(r.order.map((l) => l.key)).toEqual(['lv:near', 'lv:mid', 'lv:far']);
    expect(r.item).toMatchObject({ kind: 'pline', layer: 'LV-ANNO', lt: 'dashed', swlink: { sw: 'acc:1', lights: ['lv:near', 'lv:mid', 'lv:far'] } });
    expect(r.item.pts[0]).toEqual([0, 0]);
    expect(r.item.pts[r.item.pts.length - 1]).toEqual([10000, 0]);
    expect(r.item.pts.length).toBe(31);
  });
  it('follows devices that moved and marks a link whose device is gone', () => {
    const link = { id: 'L', ...swlinkItems(sw, lights, 250).item } as SketchItem;
    const same = followLinks([link], (k) => ({ 'acc:1': sw.at, 'lv:far': lights[0].at, 'lv:near': lights[1].at, 'lv:mid': lights[2].at } as Record<string, Pt>)[k], 250);
    expect([same.moved, same.gone.size, same.items[0]]).toEqual([0, 0, link]);
    const moved = followLinks([link], (k) => (k === 'acc:1' ? [0, 500] : ({ 'lv:far': lights[0].at, 'lv:near': lights[1].at, 'lv:mid': lights[2].at } as Record<string, Pt>)[k]), 250);
    expect(moved.moved).toBe(1);
    expect(moved.items[0].pts[0]).toEqual([0, 500]);
    const gone = followLinks([link], (k) => (k === 'lv:mid' ? undefined : [0, 0]), 250);
    expect([...gone.gone]).toEqual(['L']);
    expect(gone.items[0]).toBe(link);
  });
});
