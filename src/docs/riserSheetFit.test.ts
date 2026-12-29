// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { drawnProject, issueSheets, sheetHash, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { SYMBOLS, type SymPrim } from '../diagram/symbolLibrary';
import { legendEntries } from '../diagram/IecSymbols';
import { svgToDxf } from '../diagram/exportSvg';
import { riserSheetSummary } from '../diagram/riserSheet';
import type { Board, Feeder, Project } from '../types';
import { riserSheetOn } from './riserSheetFit';

/** A made-up building: basement, ground, `n` typical floors with one board each on a riser, roof. */
const fd = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 60, demandFactor: 0.8, powerFactor: 0.8, lengthM: 8, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 36, breakerType: 'MCCB', ...x
});
const id = (i: number) => `SMDB-${i}`;
const project = (n: number, x: Partial<Board> = {}): Project => {
  const floors = Array.from({ length: n }, (_, i) => i + 1);
  return {
    id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 5, updatedAt: '',
    building: { rooms: [], loadTypes: [], buildings: [{ id: 'T', name: 'T', levels: [
      { id: 'b', name: 'Basement', kind: 'basement', heightM: 3.5 }, { id: 'g', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
      { id: 't', name: 'Typical floors', kind: 'typical', heightM: 3.5, count: n }, { id: 'r', name: 'Roof', kind: 'roof', heightM: 3 }] }] },
    boards: [
      { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1250, sourceImpedancePct: 6, ratedCurrentA: 2000, incomerDevice: 'ACB', spd: 'T1+2', pmu: true, level: { building: 'T', level: 'b' }, standby: { kva: 1100, changeover: 'ACB' }, ...x },
      { id: 'SMDB-SH', name: 'Shops', kind: 'SMDB', upstreamId: 'MDB' },
      ...floors.map((i) => ({ id: id(i), name: `Floor ${i}`, kind: 'SMDB', upstreamId: 'MDB', level: { building: 'T', level: 't', ...(i > 1 ? { index: i - 1 } : {}) } }) as Board)
    ],
    feeders: [
      fd('F-SH', 'MDB', { feedsBoardId: 'SMDB-SH', breakerRatingA: 250 }), fd('SH-1', 'SMDB-SH'), fd('CAP-1', 'MDB', { loadType: 'capacitor', kvar: 350 }),
      ...floors.flatMap((i) => [fd(`T-${i}`, 'MDB', { feedsBoardId: id(i), loadKw: 0 }), fd(`X-${i}`, id(i))])
    ],
    busRisers: [{ id: 'BR', name: 'BR-1', sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 3.5, offsetFloors: 1, elementM: 3, elbows: 2, diversity: 0.4, floors: floors.map((i) => ({ id: `L${i}`, name: `Level ${i}`, boardId: id(i) })) }]
  } as unknown as Project;
};
const sheet = (x: Partial<DrawingSheet> = {}): DrawingSheet => ({ id: 's', number: 'E-SLD-001', title: 'MDB', kind: 'system', boards: ['MDB'], size: 'auto', ...x });
const setOf = (s: DrawingSheet, ...more: DrawingSheet[]): DrawingSet => ({ prefix: 'E-SLD-', sheets: [s, ...more] });
const draw = (p: Project, s = sheet(), refs = false) => riserSheetOn(p, setOf(s), s, refs)!;
const count = (svg: string, part: string) => svg.split(part).length - 1;

describe('busbar riser sheet', () => {
  it('goes up from the panel, every floor once, on A3 up to 20 floors and A2 at 30', () => {
    const p20 = draw(project(20)), p30 = draw(project(30));
    expect([p20.size, p20.drawing.columns, p20.drawing.fits]).toEqual(['A3', 2, true]);
    expect([p30.size, p30.drawing.columns, p30.drawing.fits]).toEqual(['A2', 2, true]);
    for (const [r, n] of [[p20, 20], [p30, 30]] as const) {
      expect(count(r.drawing.svg, 'data-sym="tapoff"')).toBe(n);
      for (let i = 1; i <= n; i++) expect(count(r.drawing.svg, `>SMDB-${i}</text>`)).toBe(1);
      expect(r.drawing.svg).not.toMatch(/NaN|undefined/);
    }
    const y = (s: string) => Number(p20.drawing.svg.match(new RegExp(`y="([\\d.]+)"[^>]*>${s}</text>`))![1]);
    expect(y('SMDB-2')).toBeLessThan(y('SMDB-1'));
    expect(y('SMDB-1')).toBeLessThan(y('MDB'));
  });

  it('joins the columns by a named link, and keeps a short riser in one column', () => {
    const svg = draw(project(20)).drawing.svg;
    expect(svg).toContain('BR-1 CONTINUES TO L11');
    expect(svg).toContain('BR-1 FROM L10');
    const short = draw(project(5)).drawing;
    expect(short.columns).toBe(1);
    expect(short.svg).not.toContain('CONTINUES');
  });

  it('names the floors it passes without a tap-off, and the floor over its end', () => {
    const p = project(6), high = { ...p, feeders: p.feeders.filter((f) => !['T-1', 'T-2', 'T-3'].includes(f.id)), boards: p.boards.filter((b) => !['SMDB-1', 'SMDB-2', 'SMDB-3'].includes(b.id)), busRisers: p.busRisers!.map((r) => ({ ...r, floors: r.floors.slice(3) })) };
    const svg = draw(high).drawing.svg;
    expect(svg).toContain('>G–L03</text>');
    expect(count(svg, 'NO TAP-OFF')).toBe(1);
    expect(svg).toContain('>Roof</text>');
  });

  it('draws its devices from the symbol library: a changed symbol changes the sheet', () => {
    const before = draw(project(5)).drawing.svg;
    for (const s of ['tapoff', 'cb', 'acb', 'firebarrier', 'endcap', 'flange', 'interlock', 'p-smdb', 'tx', 'gen', 'spd', 'pmu', 'ammeter', 'voltmeter', 'selector', 'phaselamp', 'trip-oc', 'capacitor']) expect(before, s).toContain(`data-sym="${s}"`);
    for (const s of ['tapoff', 'cb', 'busduct'] as const) {
      const prims = SYMBOLS[s].prims as SymPrim[];
      prims.push({ k: 'p', d: 'M21 31H39' });
      try { expect(draw(project(5)).drawing.svg, s).not.toBe(before); } finally { prims.pop(); }
    }
    expect(draw(project(5)).drawing.svg).toBe(before);
  });

  it('shows on the incomer only what the panel has', () => {
    const svg = draw(project(5, { instruments: false, pmu: false, spd: undefined, standby: undefined })).drawing.svg;
    for (const s of ['ammeter', 'voltmeter', 'phaselamp', 'pmu', 'spd', 'gen', 'interlock']) expect(svg, s).not.toContain(`data-sym="${s}"`);
  });

  it('prints cable numbers when the sheet asks for them, and the chosen values after the loads', () => {
    expect(draw(project(5)).drawing.svg).toContain('4C 35mm² + 1C 16mm²');
    expect(draw(project(5), sheet(), true).drawing.svg).not.toContain('4C 35mm² + 1C');
    expect(draw(project(5)).drawing.svg).not.toContain('ΔV');
    expect(draw(project(5), sheet({ tags: { current: false, voltage: false, vd: true, fault: false, pf: false, loading: false } })).drawing.svg).toContain('ΔV');
  });

  it('keeps the paper the user chose', () => {
    expect(draw(project(30), sheet({ size: 'A3' })).size).toBe('A3');
    expect(draw(project(5), sheet({ size: 'A1' })).size).toBe('A1');
  });

  it('leaves a sheet that draws another board in full as it was, unless that board has its own sheet', () => {
    const s = sheet({ boards: ['MDB', 'SMDB-SH', 'SMDB-1'] }), p = project(5);
    expect(drawnProject(p, setOf(s), s).riserUp).toBeUndefined();
    expect(drawnProject(p, setOf(s, sheet({ id: 'x', boards: ['SMDB-SH'] })), s).riserUp).toBe('MDB');
  });

  it('draws the riser going up on sheets issued before too, and marks the ones issued now', () => {
    const p = project(5), old = sheet({ issuedHash: 'abc' });
    expect(riserSheetOn(p, setOf(old), old)).toEqual(riserSheetOn(p, setOf(sheet()), sheet()));
    const hash = (s: DrawingSheet) => sheetHash(p, setOf(s), s);
    const { set } = issueSheets(setOf(sheet()), ['s'], { date: '2026-12-27', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, hash);
    const now = set.sheets[0];
    expect(now.issuedRiserUp).toBe(true);
    expect(drawnProject(p, set, now).riserUp).toBe('MDB');
    expect(sheetHash(p, set, { ...now, title: 'MDB' })).toBe(now.issuedHash);
    const moved = { ...p, feeders: p.feeders.map((f) => (f.id === 'X-3' ? { ...f, loadKw: 90 } : f)) };
    expect(sheetHash(moved, set, now)).not.toBe(now.issuedHash);
  });

  it('sums the riser for the side column', () => {
    const rows = new Map(riserSheetSummary(project(5), 'MDB')!.rows);
    expect(rows.get('Busway')).toMatch(/^\d+ A, \d+% loaded$/);
    expect(rows.get('Connected load')).toBe('300.00 kW');
    expect(rows.get('Riser diversity')).toBe('0.40');
  });

  it('lists in its legend what it draws, not the devices of the boards shown as symbols', () => {
    const s = sheet({ boards: ['MDB', 'SMDB-1'] }), p = project(5);
    const other = { ...p, feeders: p.feeders.map((f) => (f.id === 'X-1' ? { ...f, starter: 'VFD' as const, loadType: 'motor' as const } : f)) };
    const labels = legendEntries(drawnProject(other, setOf(s), s)).map((e) => e.key);
    expect(labels).toContain('trip');
    for (const k of ['busduct', 'tapoff', 'firebarrier', 'riserlink', 'p-smdb', 'tx', 'gen']) expect(labels, k).toContain(k);
    expect(labels.some((k) => /pit|motor|vfd|nonauto/i.test(k))).toBe(false);
  });

  it('goes to CAD with its layers and equipment tags, no hidden boxes, and no wire through an instrument', () => {
    const { svg, h } = draw(project(5)).drawing, items = svgToDxf(svg, h);
    expect(items.filter((i) => i.layer === 'BUSBAR')).toHaveLength(1);
    expect(items.some((i) => i.layer === 'PANEL')).toBe(true);
    expect(items.some((i) => i.tag === 'feeder:T-3') && items.some((i) => i.tag === 'board:SMDB-3')).toBe(true);
    const boxes = items.filter((i) => i.type === 'polyline' && i.closed && i.points.length === 4);
    expect(boxes.map((i) => i.layer)).toEqual(['PANEL']);
    const meters = items.flatMap((i) => (i.type === 'insert' && /ammeter|voltmeter|pmu/i.test(i.name) ? [i] : []));
    expect(meters.length).toBeGreaterThan(3);
    const wires = items.flatMap((i) => (i.type === 'line' ? [i] : []));
    for (const m of meters) expect(wires.some((l) => Math.min(l.x1, l.x2) < m.x && Math.max(l.x1, l.x2) > m.x && Math.abs(l.y1 - m.y) < 0.5 && l.y1 === l.y2)).toBe(false);
  });

  it('clouds a floor board and points a callout at it', () => {
    const svg = draw(project(5), sheet({ clouds: [{ boards: ['SMDB-3'], rev: 'B' }], arrows: [{ target: 'SMDB-2', text: 'NEW BOARD', dir: 'ne' }] })).drawing.svg;
    expect(svg).toContain('>B</text>');
    expect(svg).toContain('NEW BOARD');
    expect(svg).toContain('data-anchor="f:T-3"');
  });
});
