// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { drawnProject, issueSheets, sheetHash, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { SYMBOLS, type SymPrim } from '../diagram/symbolLibrary';
import { legendEntries } from '../diagram/IecSymbols';
import { svgToDxf } from '../diagram/exportSvg';
import type { Board, Feeder, Project } from '../types';
import { boardRowsOn } from './boardRowsFit';

/** A made-up emergency board of `n` ways fed from a main board, behind an ATS and generator. */
const fd = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 12, demandFactor: 0.8, powerFactor: 0.8, lengthM: 40, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, breakerType: 'MCCB', ...x
});
const project = (n: number, x: Partial<Board> = {}): Project => ({
  id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 5, updatedAt: '',
  boards: [
    { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, ratedCurrentA: 2500 },
    { id: 'EMDB', name: 'Emergency', kind: 'EMDB', upstreamId: 'MDB', ratedCurrentA: 250, spd: 'T2', standby: { kva: 500, changeover: 'ATS' }, ...x },
    { id: 'EDB', name: 'Small', kind: 'EMDB', upstreamId: 'EMDB' }
  ],
  feeders: [
    fd('M-1', 'MDB', { feedsBoardId: 'EMDB', breakerRatingA: 250 }), fd('D-1', 'EDB'), fd('E-S', 'EMDB', { feedsBoardId: 'EDB' }),
    ...Array.from({ length: n - 1 }, (_, i) => fd(`E-${i + 1}`, 'EMDB', i % 3 ? {} : { loadType: 'motor', starter: 'DOL' }))
  ]
}) as unknown as Project;
const sheet = (x: Partial<DrawingSheet> = {}): DrawingSheet => ({ id: 's', number: 'E-SLD-004', title: 'EMDB', kind: 'system', boards: ['EMDB'], size: 'auto', ...x });
const setOf = (s: DrawingSheet): DrawingSet => ({ prefix: 'E-SLD-', sheets: [{ id: 'm', number: 'E-SLD-001', title: 'MDB', kind: 'system', boards: ['MDB'], size: 'auto' }, s, { id: 'd', number: 'E-SLD-008', title: 'EDB', kind: 'system', boards: ['EDB'], size: 'auto' }] });
const on = (p: Project, s = sheet(), refs = true) => boardRowsOn(p, setOf(s), s, refs);
const draw = (p: Project, s = sheet(), refs = true) => on(p, s, refs)!.drawing;
const at = (svg: string, sym: string) => { const m = svg.match(new RegExp(`data-sym="${sym}" data-sym-x="([-\\d.]+)" data-sym-y="([-\\d.]+)"`))!; return { x: Number(m[1]), y: Number(m[2]) }; };

describe('a busbar too wide for its sheet', () => {
  it('is drawn in two rows on A3, every way once, joined by a named link', () => {
    const r = on(project(18))!;
    expect([r.size, r.drawing.rows, r.drawing.fits]).toEqual(['A3', 2, true]);
    for (let i = 1; i <= 17; i++) expect(r.drawing.svg.split(`>E-${i}</text>`).length - 1, `E-${i}`).toBe(1);
    expect(r.drawing.svg).toMatch(/EMDB BUSBAR CONTINUES TO WAY \d+/);
    expect(r.drawing.svg).toMatch(/EMDB BUSBAR FROM WAY \d+/);
    expect(r.drawing.svg).toContain('SHEET E-SLD-008');
    expect(r.drawing.svg).not.toMatch(/NaN|undefined/);
  });

  it('stays one busbar while one row fits, on larger paper, or when the user joins the boards', () => {
    expect(on(project(5))).toBeUndefined();
    expect(on(project(18), sheet({ size: 'A1' }))).toBeUndefined();
    expect(on(project(18), sheet({ arrangement: 'joined' }))).toBeUndefined();
    expect(on(project(18), sheet({ boards: ['MDB', 'EMDB'] }))).toBeUndefined();
  });

  it('keeps the busbar clear of the interlock text with the incomer details off', () => {
    const p = { ...project(18, { standby: { kva: 500, changeover: 'ACB' } }), drawing: { incomerDetails: false } }, { svg, h } = draw(p);
    const busY = svgToDxf(svg, h).flatMap((i) => (i.type === 'line' && i.layer === 'BUSBAR' ? [h - i.y1, i.y1] : []));
    const y = Number(svg.match(/y="([\d.]+)"[^>]*>INTERLOCK</)![1]);
    expect(svg).not.toContain('data-sym="ammeter"');
    expect(Math.min(...busY.map((v) => (v > y ? v - y : Infinity)))).toBeGreaterThan(8);
    expect(busY.some((v) => Math.abs(v - y) < 8)).toBe(false);
    // Each incomer line goes on without a gap from its breaker to the busbar.
    const lines = svgToDxf(svg, h).flatMap((i) => (i.type === 'line' && i.layer !== 'BUSBAR' && Math.abs(i.x1 - i.x2) < 0.01 ? [i] : []));
    for (const x of new Set([...svg.matchAll(/data-sym="acb" data-sym-x="([-\d.]+)"/g)].map((m) => Number(m[1])))) {
      const own = lines.filter((i) => Math.abs(i.x1 - x) < 0.01).map((i) => [Math.max(i.y1, i.y2), Math.min(i.y1, i.y2)]).sort((a, b) => b[0] - a[0]);
      const long = own.filter(([a, b]) => a - b > 5);
      expect(long.length).toBeGreaterThan(1);
      const last = long.find(([, b]) => svgToDxf(svg, h).some((i) => i.type === 'line' && i.layer === 'BUSBAR' && Math.abs(i.y1 - b) < 0.5));
      expect(last && last[0] - last[1], `incomer at ${x}`).toBeGreaterThan(45);
    }
  });

  it('has the changeover on the centre of the busbar and the generator level with the flag', () => {
    const { svg } = draw(project(18)), items = svgToDxf(svg, draw(project(18)).h);
    const bus = items.flatMap((i) => (i.type === 'line' && i.layer === 'BUSBAR' ? [i] : []));
    expect(bus).toHaveLength(2);
    expect(at(svg, 'ats').x).toBeCloseTo((bus[0].x1 + bus[0].x2) / 2, 0);
    const [, top, foot] = svg.match(/d="M[\d.]+ ([\d.]+)H[\d.]+V[\d.]+L[\d.]+ ([\d.]+)L[^"]*Z"/)!.map(Number); // the flag's outline
    const gen = at(svg, 'gen');
    expect(gen.x).toBeGreaterThan(at(svg, 'ats').x);
    expect(gen.y).toBeCloseTo((top + foot) / 2, 1);
    for (const t of ['NORMAL SUPPLY', 'EMERGENCY SUPPLY', 'ATS 250 A 4P', 'STANDBY GENERATOR', '500 kVA']) expect(svg, t).toContain(t);
  });

  it('draws two interlocked breakers in place of the changeover switch', () => {
    const { svg } = draw(project(18, { standby: { kva: 500, changeover: 'ACB' } }));
    expect(svg).not.toContain('data-sym="ats"');
    expect(svg).toContain('INTERLOCK');
  });

  it('takes its devices from the symbol library: a changed symbol changes the sheet', () => {
    const before = draw(project(18)).svg;
    for (const s of ['ats', 'gen', 'cb', 'spd'] as const) {
      const prims = SYMBOLS[s].prims as SymPrim[];
      expect(before, s).toContain(`data-sym="${s}"`);
      prims.push({ k: 'p', d: 'M21 31H39' });
      try { expect(draw(project(18)).svg, s).not.toBe(before); } finally { prims.pop(); }
    }
  });

  it('marks fire-rated ways in the cable text and the legend, also to a board on another sheet', () => {
    expect(draw(project(18)).svg).toContain('mm²*');
    const s = sheet(), keys = legendEntries(drawnProject(project(18), setOf(s), s)).map((e) => e.key);
    for (const k of ['ats', 'gen', 'fr', 'buslink']) expect(keys, k).toContain(k);
    const m = sheet({ id: 'm', number: 'E-SLD-001', boards: ['MDB'] }), base = project(3);
    const wide = { ...base, feeders: [...base.feeders, ...Array.from({ length: 24 }, (_, i) => fd(`L-${i}`, 'MDB'))] };
    const set: DrawingSet = { prefix: 'E-SLD-', sheets: [m, sheet({ id: 'e' })] }, d = drawnProject(wide, set, m);
    expect(d.busRows).toBe('MDB');
    expect(legendEntries(d).map((e) => e.key)).toContain('fr');
  });

  it('writes the full cable text when asked', () => {
    expect(draw(project(18), sheet({ cableLabels: 'full' }), false).svg).toContain('+ 1C 16mm²');
  });

  it('draws sheets issued before in rows too, and marks the ones issued now', () => {
    const p = project(18), old = sheet({ issuedHash: 'abc' });
    expect(on(p, old)).toEqual(on(p, sheet()));
    const { set } = issueSheets(setOf(sheet()), ['s'], { date: '2026-12-27', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, (s) => sheetHash(p, setOf(s), s));
    const now = set.sheets.find((s) => s.id === 's')!;
    expect(now.issuedBusRows).toBe(true);
    expect(drawnProject(p, set, now).busRows).toBe('EMDB');
    expect(sheetHash(p, set, now)).toBe(now.issuedHash);
  });
});
