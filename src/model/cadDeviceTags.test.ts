import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { LV_PALETTE, placedOn, placeItem, placeBoard, removeItem } from './cadDevices';
import { dtagLeader, dtagPlace, dtagState, dtagText, dtagUpdate, parseShow, unlinkIfEdited, updateLine } from './cadDeviceTags';
import { withText } from './cadSketch';
import { textWidth } from './cadText';
import type { Project, SketchItem } from '../types';

const villa: Project = {
  ...sampleProject, lvPoints: undefined, elvDevices: undefined, cadAccessories: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }] }], rooms: [{ id: 'R1', buildingId: 'V', levelId: 'GF', name: 'Majlis', type: 'living', areaM2: 36, outline: [[0, 6], [6, 6], [6, 12], [0, 12]] }] }
} as Project;
const level = { building: 'V', level: 'GF' };
const light = LV_PALETTE.find((x) => x.id === 'ltg')!;
const circuit = villa.feeders.find((f) => f.id === 'DB-GF1-Y1')!;
const withLight = (p: Project, x = 3, y = 9) => placeItem(p, light, level, x, y, { feederId: circuit.id }).project;
const base = withLight(villa);
const key = placedOn(base, level)[0].key;
const moveCircuit = (p: Project, way: number): Project => ({ ...p, feeders: p.feeders.map((f) => (f.id === circuit.id ? { ...f, way } : f)) });
const tag = (id: string, k: string, show: SketchItem['dtag'] extends infer D ? (D extends { show: infer S } ? S : never) : never, text: string): SketchItem => ({ id, kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text, h: 250, dtag: { key: k, show } });

describe('DTAG: what a tag reads', () => {
  it('a light shows its circuit, load, type, room and all of them', () => {
    expect(dtagText(base, level, key, 'circuit')).toBe('DB-GF1/Y1');
    expect(dtagText(base, level, key, 'load')).toMatch(/^Y1 · \d+\.\d kW$/);
    expect(dtagText(base, level, key, 'type')).toBe('Light');
    expect(dtagText(base, level, key, 'room')).toBe('Majlis');
    expect(dtagText(base, level, key, 'all')).toBe('DB-GF1/Y1 · Light · Majlis');
  });
  it('a point outside every room: room is a dash and All leaves it out', () => {
    const k = placedOn(withLight(villa, 30, 30), level)[0].key;
    expect(dtagText(withLight(villa, 30, 30), level, k, 'room')).toBe('—');
    expect(dtagText(withLight(villa, 30, 30), level, k, 'all')).toBe('DB-GF1/Y1 · Light');
  });
  it('a board shows its id and name, DB, its location and its connected load', () => {
    const p = placeBoard(villa, 'DB-GF1', level, 2, 8);
    const b = `board:DB-GF1`;
    expect(dtagText(p, level, b, 'circuit')).toBe(`DB-GF1 · ${villa.boards.find((x) => x.id === 'DB-GF1')!.name}`);
    expect(dtagText(p, level, b, 'all')).toBe(dtagText(p, level, b, 'circuit'));
    expect(dtagText(p, level, b, 'type')).toBe('DB');
    expect(dtagText(p, level, b, 'room')).toBe('Majlis');
    expect(dtagText(p, level, b, 'load')).toMatch(/^DB-GF1 · \d+\.\d kW$/);
  });
  it('an accessory shows type and room; circuit and load fall back to its type', () => {
    const p: Project = { ...base, cadAccessories: [{ id: 'A1', type: 'fcu', buildingId: 'V', levelId: 'GF', x: 3, y: 9 }] };
    const it = placedOn(p, level).find((d) => d.what === 'acc')!;
    expect(dtagText(p, level, it.key, 'room')).toBe('Majlis');
    expect(dtagText(p, level, it.key, 'type')).toBe(dtagText(p, level, it.key, 'circuit'));
    expect(dtagText(p, level, it.key, 'load')).toBe(dtagText(p, level, it.key, 'type'));
  });
  it('a device that is gone has no text', () => {
    expect(dtagText(removeItem(base, placedOn(base, level)[0]), level, key, 'circuit')).toBeUndefined();
  });
  it('reads the option typed', () => {
    expect([parseShow('c'), parseShow('Load'), parseShow('t'), parseShow('R'), parseShow('all'), parseShow('x'), parseShow('')]).toEqual(['circuit', 'load', 'type', 'room', 'all', undefined, undefined]);
  });
});

describe('DTAG: placing', () => {
  const dev = placedOn(base, level)[0];
  it('beside: right of the symbol and clear of it, on LV-ANNO, middle left', () => {
    const t = dtagPlace(dev, 'DB-GF1/Y1', 'beside', 0.25, 1, 0.2, 'circuit');
    expect(t).toMatchObject({ kind: 'text', layer: 'LV-ANNO', just: 'ML', text: 'DB-GF1/Y1', dtag: { key, show: 'circuit' } });
    expect(t.frame).toBeUndefined();
    expect(t.pts[0][0]).toBeGreaterThan(3 + 0.2);
    expect(t.pts[0][1]).toBe(9);
  });
  it('frame: the same in a box', () => {
    const t = dtagPlace(dev, 'x', 'frame', 0.25, 1, 0.2, 'all');
    expect(t).toMatchObject({ frame: 'box', just: 'ML', dtag: { key, show: 'all' } });
  });
  it('in drawing units the place follows the factor', () => {
    expect(dtagPlace(dev, 'x', 'beside', 250, 0.001, 200).pts[0]).toEqual([3000 + 200 + 125, 9000]);
  });
  it('leader: a line from the symbol edge to the point, the text carries the link and the line does not', () => {
    const items = dtagLeader(dev, [5, 11], 'DB-GF1/Y1', 0.25, 1, 0.2, 'type');
    const line = items.find((x) => x.kind === 'line')!, text = items.find((x) => x.kind === 'text')!;
    expect(line.dtag).toBeUndefined();
    expect(text.dtag).toEqual({ key, show: 'type' });
    expect(Math.hypot(line.pts[0][0] - 3, line.pts[0][1] - 9)).toBeCloseTo(0.2, 6);
    expect(line.pts[1]).toEqual([5, 11]);
    expect(textWidth('x', 1)).toBeGreaterThan(0);
  });
});

describe('DTAG: state and update', () => {
  it('a tag that still matches is current; a moved circuit makes it stale; an erased device makes it gone', () => {
    const items = [tag('a', key, 'circuit', 'DB-GF1/Y1'), tag('b', 'lv:NOPE', 'circuit', 'DB-GF1/Y9')];
    expect(dtagState(base, level, items)).toEqual({ stale: [], gone: ['b'] });
    expect(dtagState(moveCircuit(base, 4), level, items)).toEqual({ stale: ['a'], gone: ['b'] });
  });
  it('update rewrites only stale tags and keeps those whose device is gone', () => {
    const items = [tag('a', key, 'circuit', 'DB-GF1/Y1'), tag('b', 'lv:NOPE', 'circuit', 'old'), { id: 'p', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'plain' } as SketchItem];
    const r = dtagUpdate(moveCircuit(base, 4), level, items);
    expect(r).toMatchObject({ updated: 1, gone: 1 });
    expect(r.items.map((x) => x.text)).toEqual(['DB-GF1/Y4', 'old', 'plain']);
    expect(updateLine(r.updated, r.gone)).toBe("1 tag updated · 1 tag's device was removed (kept, marked)");
    expect(dtagUpdate(base, level, items).updated).toBe(0);
  });
  it('the mockup: 4 lights moved to another way and one socket erased is 4 stale and 1 gone; update gives 4 and 1', () => {
    let p = villa;
    for (const x of [1, 2, 3, 4]) p = withLight(p, x, 9);
    const sock = LV_PALETTE.find((s) => s.id === 's13')!;
    p = placeItem(p, sock, level, 5, 9, { feederId: circuit.id }).project;
    const placed = placedOn(p, level);
    const items = placed.map((d, i) => tag(`t${i}`, d.key, 'circuit', dtagText(p, level, d.key, 'circuit')!));
    const erased = removeItem(moveCircuit(p, 4), placed[4]);
    const st = dtagState(erased, level, items);
    expect(st.stale).toHaveLength(4);
    expect(st.gone).toHaveLength(1);
    const r = dtagUpdate(erased, level, items);
    expect([r.updated, r.gone]).toEqual([4, 1]);
    expect(updateLine(4, 1)).toBe("4 tags updated · 1 tag's device was removed (kept, marked)");
    expect(updateLine(0, 2)).toBe("2 tags' devices were removed (kept, marked)");
    expect(dtagState(erased, level, r.items)).toEqual({ stale: [], gone: [r.items[4].id] });
  });
  it('update of the picked tags only', () => {
    const items = [tag('a', key, 'circuit', 'old'), tag('b', key, 'circuit', 'old')];
    const r = dtagUpdate(base, level, items, undefined, new Set(['b']));
    expect(r.items.map((x) => x.text)).toEqual(['old', 'DB-GF1/Y1']);
  });
});

describe('DTAG: the link on the text', () => {
  it('survives a copy and a save/load round trip', () => {
    const t = tag('a', key, 'load', 'Y1 · 1.0 kW');
    const { id: _i, ...copy } = t;
    expect(copy.dtag).toEqual(t.dtag);
    const proj: Project = { ...base, cadSketch: [{ file: 'x.dxf', items: [t] }] };
    expect(JSON.parse(JSON.stringify(proj)).cadSketch[0].items[0].dtag).toEqual({ key, show: 'load' });
  });
  it('editing the words by hand drops the link; the same words keep it', () => {
    const t = tag('a', key, 'circuit', 'DB-GF1/Y1');
    expect(withText(t, 'My words').dtag).toBeUndefined();
    expect(withText(t, 'My words').text).toBe('My words');
    expect(unlinkIfEdited(t, { ...t, text: 'other' }).dtag).toBeUndefined();
    expect(unlinkIfEdited(t, { ...t, h: 300 }).dtag).toEqual(t.dtag);
  });
});
