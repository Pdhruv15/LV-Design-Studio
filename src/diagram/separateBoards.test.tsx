// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import SystemDiagram from '../components/SystemDiagram';
import { sampleProject } from '../data/sampleProject';
import { drawnArrangement, drawnProject, fromSheetLabels, issueSheets, layoutChanged, publishState, sheetChecks, sheetHash, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import type { Board, Feeder, Project } from '../types';
import { legendEntries } from './IecSymbols';
import { numberLines, placeLines } from './feedFlag';
import { DEWA_EXTRA_Y, layoutSystem } from './layout';
import { textWidth } from './panelLabels';
import { splitRows } from './separateBoards';

const noop = () => {};
const way = (id: string, boardId: string, x: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 5, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 16, cores: 4, breakerRatingA: 80, breakerIcuKa: 25, breakerType: 'MCCB', ...x
});
const ways = (boardId: string, n: number, x: Partial<Feeder> = {}) => Array.from({ length: n }, (_, i) => way(`${boardId}-${i + 1}`, boardId, x));
const sub = (id: string, x: Partial<Board> = {}): Board => ({ id, name: id, kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 100, ...x });
/** MDB-1 with `loads` ways of its own, then SMDB-A (n ways) and SMDB-B (n ways, metered); SMDB-X is on another sheet. */
const project = (loads: number, n: number, x: Partial<Board> = {}): Project => ({
  ...sampleProject, ties: [], busRisers: [], earthingPlan: {}, components: [],
  boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ratedCurrentA: 1600, spd: 'T1+2' }, sub('SMDB-A', x), sub('SMDB-B', x), sub('SMDB-X')],
  feeders: [...ways('MDB-1', loads), way('FA', 'MDB-1', { feedsBoardId: 'SMDB-A' }), way('FB', 'MDB-1', { feedsBoardId: 'SMDB-B' }), way('FX', 'MDB-1', { feedsBoardId: 'SMDB-X' }),
    ...ways('SMDB-A', n), ...ways('SMDB-B', n, { kwhMeter: '3-PH' }), ...ways('SMDB-X', 2)]
});
const sheet = (x: Partial<DrawingSheet> = {}): DrawingSheet => ({ id: 's', number: 'E-SLD-001', title: 'MDB-1', kind: 'system', boards: ['MDB-1', 'SMDB-A', 'SMDB-B'], size: 'auto', ...x });
const setWith = (s: DrawingSheet): DrawingSet => ({ prefix: 'E-SLD-', sheets: [s, { id: 'x', number: 'E-SLD-002', title: 'X', kind: 'system', boards: ['SMDB-X'], size: 'auto' }] });
const layoutOf = (d: Project, whole: Project) => layoutSystem(d, DEWA_EXTRA_Y, { frames: true, iec: true, whole });
const draw = (d: Project, whole: Project, fromSheet?: Record<string, string>) => {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(<SystemDiagram project={d} calcProject={whole} wholeProject={whole} results={[]} fromSheet={fromSheet} hideLegend selectedFeederId={null} selectedBoardId={null} onSelectFeeder={noop} onSelectBoard={noop} />);
  return host;
};
const texts = (el: Element) => [...el.querySelectorAll('text')].map((t) => t.textContent!.trim());

describe('separate boards on an SLD sheet', () => {
  it('chooses them when the joined diagram is too wide, and leaves a small one joined', () => {
    const small = project(1, 1), wide = project(6, 7);
    expect(drawnArrangement(small, setWith(sheet()), sheet())).toBe('joined');
    expect(drawnArrangement(wide, setWith(sheet()), sheet())).toBe('separate');
    expect(drawnArrangement(wide, setWith(sheet()), sheet({ arrangement: 'joined' }))).toBe('joined');
    expect(drawnArrangement(small, setWith(sheet()), sheet({ arrangement: 'separate' }))).toBe('separate');
  });

  it('draws the main board above the boards it feeds, each row centred, narrower than the joined tree', () => {
    const p = project(6, 7), set = setWith(sheet());
    const l = layoutOf(drawnProject(p, set, sheet()), p), joined = layoutOf(drawnProject(p, set, sheet({ arrangement: 'joined' })), p);
    const at = (id: string) => l.boards.find((b) => b.board.id === id)!;
    expect(at('SMDB-A').busY).toBeGreaterThan(at('MDB-1').busY + 300);
    expect(at('SMDB-B').busY).toBeGreaterThan(at('MDB-1').busY + 300);
    expect(l.width).toBeLessThan(joined.width);
    expect(l.feeders.some((f) => f.childBoardId)).toBe(false); // no line from the main board to them
    expect(l.boards.filter((b) => !b.boxed).map((b) => b.board.id).sort()).toEqual(['MDB-1', 'SMDB-A', 'SMDB-B']);
    for (const b of l.boards) if (b.frame) { expect(b.frame.x1).toBeGreaterThan(0); expect(b.frame.x2).toBeLessThan(l.width); }
    const main = at('MDB-1').frame!;
    expect(Math.abs((main.x1 + main.x2) / 2 - l.width / 2)).toBeLessThan(30);
  });

  it('shows each outgoing board as its symbol with where it is, and lists the symbol in the legend', () => {
    const p = project(6, 7, { name: 'Common areas' }), set = setWith(sheet()), d = drawnProject(p, set, sheet());
    expect(d.elsewhere).toEqual({ FA: 'p-smdb', FB: 'p-smdb', FX: 'p-smdb' });
    const host = draw(d, p);
    expect(texts(host.querySelector('[data-lv-id="feeder:FA"]')!)).toEqual(expect.arrayContaining(['SMDB-A', 'Common areas', 'see below']));
    expect(texts(host.querySelector('[data-lv-id="feeder:FX"]')!)).toEqual(expect.arrayContaining(['SMDB-X', 'sheet E-SLD-002']));
    expect(host.querySelector('[data-lv-id="feeder:FX"]')!.textContent).not.toMatch(/^L$/);
    const legend = legendEntries({ ...d, feeders: d.feeders.filter((f) => f.boardId === 'MDB-1' && f.id.startsWith('F')) }).map((e) => e.key);
    expect(legend).toContain('p-smdb');
    expect(legend).not.toContain('eq-l');
  });

  it('lists the boards tapped off a busbar riser in the legend', () => {
    const p = project(1, 2);
    const q: Project = { ...p, busRisers: [{ id: 'BR-1', name: 'BR-1', material: 'cu', ambientC: 40, sourceBoardId: 'MDB-1', feedM: 10, floors: [{ name: 'L1', heightM: 3, boardId: 'SMDB-A' }] } as unknown as NonNullable<Project['busRisers']>[number]] };
    expect(legendEntries(p).map((e) => e.key)).not.toContain('p-smdb');
    expect(legendEntries(q).map((e) => e.key)).toContain('p-smdb');
  });

  it('flags the feeding board, its way and sheet, with the circuit and cable beside it', () => {
    const p = project(6, 7), set = setWith(sheet()), d = drawnProject(p, set, sheet());
    const flags = [...draw(d, p).querySelectorAll('.from-up')];
    expect(flags).toHaveLength(2);
    expect(texts(flags[0])).toEqual(['MDB-1', 'WAY 7', 'FA · 80 A MCCB', '4C 16 mm² + 1C 16 mm² ECC · 30 m']);
    const other = set.sheets[1];
    expect(texts(draw(drawnProject(p, set, other), p, fromSheetLabels(p, set, other)).querySelector('.from-up')!).slice(0, 3)).toEqual(['MDB-1', 'WAY 9', 'E-SLD-001']);
  });

  it('leaves out a circuit name made of the two boards, on the way and at the flag', () => {
    const p = project(6, 7), named = (id: string) => (id === 'FA' ? 'MDB-1-SMDB-A' : id);
    const q: Project = { ...p, feeders: p.feeders.map((f) => ({ ...f, id: named(f.id) })) }, d = drawnProject(q, setWith(sheet()), sheet()), host = draw(d, q);
    expect(texts(host.querySelector('[data-lv-id="feeder:MDB-1-SMDB-A"]')!)).toContain('SMDB-A');
    expect(texts(host.querySelector('.from-up')!)).toEqual(['MDB-1', 'WAY 7', '80 A MCCB', '4C 16 mm² + 1C 16 mm² ECC · 30 m']);
    expect(texts(host).filter((t) => t.includes('MDB-1-SMDB-A'))).toEqual([]);
  });

  it('breaks a long sheet number after a hyphen, in full, and leaves a short one alone', () => {
    expect(numberLines('E-SLD-003', 116)).toEqual(['E-SLD-003']);
    const long = 'J2145-ABCDE-T1-B01-ZZ-DR-E-SLD-0003-P01', lines = numberLines(long, 116);
    expect(lines.join('')).toBe(long);
    expect(lines).toHaveLength(3);
    for (const l of lines) expect(textWidth(l, 11)).toBeLessThanOrEqual(116);
    expect(placeLines('sheet E-SLD-003')).toEqual(['sheet E-SLD-003']);
    expect(placeLines(`sheet ${long}`)[0]).toBe('sheet');
  });

  it('keeps a long sheet number inside the flag, with room for it above and below', () => {
    const p = project(6, 7), long = 'J2145-ABC-00-ZZ-DR-E-SLD-001', main = sheet({ number: long }), set = setWith(main), other = { ...set.sheets[1], number: 'J2145-ABC-00-ZZ-DR-E-SLD-002' };
    set.sheets[1] = other;
    const flag = draw(drawnProject(p, set, other), p, fromSheetLabels(p, set, other)).querySelector('.from-up')!;
    const xs = [...flag.querySelector('path')!.getAttribute('d')!.matchAll(/[MH](-?[\d.]+)/g)].map((m) => Number(m[1])), w = Math.max(...xs) - Math.min(...xs);
    expect(texts(flag).slice(2, 4).join('')).toBe(long);
    for (const t of texts(flag).slice(0, 4)) expect(textWidth(t, 11)).toBeLessThan(w);
    const d = drawnProject(p, set, main), way = texts(draw(d, p).querySelector('[data-lv-id="feeder:FX"]')!);
    expect(way.slice(way.indexOf('sheet') + 1, way.indexOf('sheet') + 3).join('')).toBe(other.number);
    const short = setWith(sheet());
    expect(layoutOf(d, p).height).toBeGreaterThan(layoutOf(drawnProject(p, short, sheet()), p).height);
  });

  describe('a DB with one way', () => {
    const one = (x: Partial<Board> = {}, f: Partial<Feeder> = {}): Project => {
      const p = project(1, 1);
      return { ...p, boards: [p.boards[0], sub('SMDB-A', { name: 'Floor boards' }), sub('DB-1', { kind: 'EDB', upstreamId: 'SMDB-A', ...x }), sub('DB-2', { kind: 'DB', upstreamId: 'SMDB-A' })],
        feeders: [way('FA', 'MDB-1', { feedsBoardId: 'SMDB-A' }), way('F1', 'SMDB-A', { feedsBoardId: 'DB-1' }), way('F2', 'SMDB-A', { feedsBoardId: 'DB-2' }), way('L1', 'DB-1', { name: 'Corridor lighting', loadType: 'lighting', ...f }), ...ways('DB-2', 2)] };
    };
    const s = sheet({ boards: ['MDB-1', 'SMDB-A', 'DB-1', 'DB-2'] });

    it('is its symbol on a sheet, with the way under it, and in the legend', () => {
      const p = one(), d = drawnProject(p, setWith(s), s), host = draw(d, p);
      expect(d.oneWayDbs).toEqual(['DB-1']);
      expect(texts(host.querySelector('[data-lv-id="feeder:F1"]')!)).toEqual(expect.arrayContaining(['DB-1', '1 way: Corridor lighting', '80A TPN MCCB · 25 kA', '4C 16mm² * · 30m']));
      expect(host.querySelector('[data-lv-id="feeder:L1"]')).toBeNull();
      expect(host.querySelector('[data-lv-id="board:DB-2"] .panel-frame')).not.toBeNull();
      expect(legendEntries(d).map((e) => e.key)).toContain('p-edb');
    });

    it('is drawn in full on the System diagram page, alone on its sheet, and where only the panel shows its equipment', () => {
      const p = one();
      expect(draw(p, p).querySelector('[data-lv-id="feeder:L1"]')).not.toBeNull();
      const alone = sheet({ boards: ['DB-1'] });
      expect(drawnProject(p, setWith(alone), alone).oneWayDbs).toEqual([]);
      for (const q of [one({ spd: 'T2' }), one({}, { kwhMeter: '3-PH' }), one({}, { localIsolator: true }), one({}, { loadType: 'motor', starter: 'DOL' })]) expect(drawnProject(q, setWith(s), s).oneWayDbs).toEqual([]);
    });

    it('is a symbol on a sheet issued before too, which then asks for a new revision', () => {
      const p = one(), old = { ...s, issuedHash: 'abc' };
      expect(drawnProject(p, setWith(old), old)).toEqual(drawnProject(p, setWith(s), s));
      expect(layoutChanged(p, setWith(old), old)).toBe(true);
      const issue = (x: DrawingSheet) => issueSheets(setWith(x), ['s'], { date: '2026-12-26', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, () => 'h').set.sheets[0];
      expect(drawnProject(p, setWith(issue(s)), issue(s)).oneWayDbs).toEqual(['DB-1']);
      expect(issue(old).issuedOneWay).toBe(true);
      expect(layoutChanged(p, setWith(issue(old)), issue(old))).toBe(false);
    });
  });

  it('draws a sheet issued before in the new layout, and keeps the one it was issued with after', () => {
    const p = project(6, 7);
    expect(drawnArrangement(p, setWith(sheet()), sheet({ issuedHash: 'abc' }))).toBe('separate');
    expect(drawnArrangement(p, setWith(sheet()), sheet({ issuedHash: 'abc', issuedArrangement: 'joined' }))).toBe('separate');
    expect(drawnArrangement(p, setWith(sheet()), sheet({ issuedHash: 'abc', arrangement: 'joined' }))).toBe('joined');
    const { set } = issueSheets(setWith(sheet()), ['s'], { date: '2026-12-26', purpose: 'FOR APPROVAL', description: '', bump: true }, undefined, undefined, undefined, (s) => drawnArrangement(p, setWith(s), s));
    expect(set.sheets[0].issuedArrangement).toBe('separate');
    expect(drawnArrangement(p, set, set.sheets[0])).toBe('separate');
  });

  it('says which issued sheets take the new layout, until they are issued again', () => {
    const p = project(6, 7), o = { date: '2026-12-28', purpose: 'FOR APPROVAL', description: '', bump: true };
    const issue = (set: DrawingSet) => issueSheets(set, ['s'], o, undefined, (s) => sheetHash(p, set, s), undefined, (s) => drawnArrangement(p, set, s)).set;
    const about = (q: Project, set: DrawingSet) => sheetChecks(q, set).filter((c) => c.sheetId === 's' && /Rev/.test(c.text)).map((c) => c.text);
    const before = (over: Partial<DrawingSheet> = {}) => setWith({ ...issue(setWith(sheet())).sheets[0], issuedArrangement: undefined, issuedOneWay: undefined, issuedRiserUp: undefined, issuedBusRows: undefined, ...over });
    const old = before();
    expect(about(p, old)).toEqual([expect.stringMatching(/new layout, not as it was issued \(Rev A\) — issue a new revision/)]);
    expect(publishState(p, old, old.sheets[0])).toMatchObject({ changed: true, label: 'Rev B…', title: expect.stringMatching(/new layout/) });
    expect(about(p, before({ markups: [{ id: 'm', kind: 'text', x: 10, y: 10, text: 'NOTE' }] }))[0]).toContain('check that its markups are still in place');
    const now = issue(old);
    expect(now.sheets[0].rev).toBe('B');
    expect(about(p, now)).toEqual([]);
    expect(publishState(p, now, now.sheets[0]).changed).toBe(false);
    // A sheet the new layouts leave alone is not flagged.
    expect(layoutChanged(p, setWith(sheet()), before({ arrangement: 'joined' }).sheets[0])).toBe(!!drawnProject(p, setWith(sheet()), sheet({ arrangement: 'joined' })).oneWayDbs?.length);
  });

  it('changes a sheet\'s fingerprint only when the layout is set by hand', () => {
    const p = project(6, 7), set = setWith(sheet());
    expect(sheetHash(p, set, sheet({ issuedArrangement: 'joined' }))).toBe(sheetHash(p, set, sheet()));
    expect(sheetHash(p, set, sheet({ arrangement: 'joined' }))).not.toBe(sheetHash(p, set, sheet()));
  });

  it('puts a board below the one that feeds it, not beside it', () => {
    const p = project(0, 7);
    const q: Project = { ...p, boards: [...p.boards, sub('SMDB-C', { upstreamId: 'SMDB-A' })], feeders: [...p.feeders, way('FC', 'SMDB-A', { feedsBoardId: 'SMDB-C' }), ...ways('SMDB-C', 7)] };
    const s = sheet({ boards: ['SMDB-A', 'SMDB-C'], arrangement: 'separate' });
    expect(drawnProject(q, setWith(s), s).boardRows).toEqual([['SMDB-A'], ['SMDB-C']]);
  });

  it('splits a row where the longest part is shortest', () => {
    expect(splitRows([5, 5, 5, 5], 2)).toEqual([[0, 1], [2, 3]]);
    expect(splitRows([9, 2, 2, 2], 2)).toEqual([[0], [1, 2, 3]]);
    expect(splitRows([3, 4], 1)).toEqual([[0, 1]]);
  });
});

describe('panel frames in one row', () => {
  it('take the deepest frame and highest top, with their loads on one line', () => {
    const p = project(1, 2), d = drawnProject(p, setWith(sheet()), sheet({ arrangement: 'joined' }));
    const l = layoutOf(d, p), rows = ['SMDB-A', 'SMDB-B'].map((id) => l.boards.find((b) => b.board.id === id)!.elcbRow);
    expect(rows).toEqual([30, 30]); // B has kWh meters, A none
    const host = draw(d, p), frame = (id: string) => host.querySelector(`g.bd[data-lv-id="board:${id}"] .panel-frame rect.frame-ln`)!;
    for (const a of ['y', 'height']) expect(frame('SMDB-A').getAttribute(a)).toBe(frame('SMDB-B').getAttribute(a));
  });
});

describe('surge device on the busbar', () => {
  /** Boxes of a board's texts near its busbar and of the surge device: [x1, y1, x2, y2]. */
  const boxes = (host: HTMLElement, id: string) => {
    const g = host.querySelector(`g.bd[data-lv-id="board:${id}"]`)!;
    const txt = [...g.querySelectorAll('text')].filter((t) => !t.closest('.panel-frame')).map((t) => {
      const x = Number(t.getAttribute('x')), y = Number(t.getAttribute('y')), w = textWidth(t.textContent!, 11, true);
      return { s: t.textContent!, box: t.getAttribute('text-anchor') === 'end' ? [x - w, y - 8, x, y] : [x, y - 8, x + w, y] };
    });
    const spd = [...g.querySelectorAll('g')].find((x) => x.querySelector(':scope > title')?.textContent?.startsWith('Surge'));
    const r = spd?.querySelector('rect');
    const n = (a: string) => Number(r!.getAttribute(a));
    return { txt, spd: r ? [n('x') - 2, n('y') - 14, n('x') + n('width') + 2, n('y') + n('height')] : undefined, h: r ? n('height') : 0, frame: g.querySelector('rect.frame-ln')! };
  };
  const hit = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

  for (const n of [1, 2, 3, 9]) for (const amp of [80, 1600]) for (const spd of ['T2', 'T1+2'] as const) {
    it(`clears every text with ${n} way${n > 1 ? 's' : ''}, ${amp} A, ${spd}`, () => {
      const p = project(1, n, { spd, ratedCurrentA: amp, incomerDevice: 'MCCB' }), host = draw(drawnProject(p, setWith(sheet()), sheet()), p);
      const b = boxes(host, 'SMDB-A');
      expect(b.h).toBe(32); // twice its old size
      expect(b.txt.filter((t) => hit(t.box, b.spd!)).map((t) => t.s)).toEqual([]);
      const own = b.txt.find((t) => t.s === `SPD ${spd}`)!, rating = b.txt.filter((t) => /TPN\+E|BUSBAR/.test(t.s));
      expect(rating.length).toBeGreaterThan(0);
      for (const t of rating) expect(b.spd![0] - t.box[2]).toBeGreaterThanOrEqual(10);
      expect(b.txt.filter((t) => t !== own && hit(t.box, own.box)).map((t) => t.s)).toEqual([]);
      expect(own.box[2]).toBeLessThan(Number(b.frame.getAttribute('x')) + Number(b.frame.getAttribute('width')));
    });
  }

  it('leaves the busbar as it was without one', () => {
    const p = project(1, 1), l = layoutOf(p, p), a = l.boards.find((b) => b.board.id === 'SMDB-A')!;
    const q = project(1, 1, { spd: 'T2' }), b = layoutOf(q, q).boards.find((x) => x.board.id === 'SMDB-A')!;
    expect(b.busX2 - b.x).toBeGreaterThan(a.busX2 - a.x);
    expect(boxes(draw(p, p), 'SMDB-A').spd).toBeUndefined();
  });
});
