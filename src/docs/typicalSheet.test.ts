import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import type { Board, Feeder, Phase, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { autoSheets, drawnProject, renumber, sheetChecks, sheetHash, sheetRefs, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { boardsByTypical, equalBoards, runsOfRefs, typicalSheets } from '../model/typicalBoards';
import { buildSheetDxfPages } from './sheetDxf';
import { buildSldSheetHtml, type SheetInfo } from './sldSheet';
import { typicalPages } from './typicalLayout';
import { typicalSheet } from './typicalSheet';

const feeder = (id: string, boardId: string, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 25, breakerType: 'MCCB', ...more
} as Feeder);
const PH: Phase[] = ['R', 'Y', 'B'];

/** A made-up block: `n` floor boards on one main board, floor 3 left out, each with two single-phase flats that move on
 * by a phase from floor to floor and a pump on the board itself. */
function block(n = 5): Project {
  const floors = Array.from({ length: n }, (_, i) => i + 1).filter((i) => i !== 3);
  return {
    ...sampleProject, name: 'Block', designReference: undefined, drawingSet: undefined, info: undefined, busRisers: [], ties: [], drawing: undefined,
    building: { buildings: [{ id: 'A', name: 'Block A', levels: Array.from({ length: n }, (_, i) => ({ id: `L${i + 1}`, name: `L${i + 1}`, kind: 'other', heightM: 3 })) }], rooms: [] } as unknown as Project['building'],
    boards: [
      { id: 'MB', name: 'Main board', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600 },
      ...floors.flatMap((i) => [
        { id: `SB-L0${i}`, name: `Floor L0${i} board`, kind: 'SMDB', upstreamId: 'MB', ratedCurrentA: 100, level: { building: 'A', level: `L${i}` } },
        ...[1, 2].map((k) => ({ id: `DB-L0${i}-${k}`, name: `Flat ${k}, 1-ph ${PH[(i + k) % 3]}`, kind: 'DB', upstreamId: `SB-L0${i}`, ratedCurrentA: 40, level: { building: 'A', level: `L${i}` } }))
      ])
    ] as Board[],
    feeders: floors.flatMap((i) => [
      feeder(`MB-${i}`, 'MB', { feedsBoardId: `SB-L0${i}`, lengthM: 10 + 5 * i }),
      ...[1, 2].flatMap((k) => { const phase = PH[(i + k) % 3], db = `DB-L0${i}-${k}`; return [
        feeder(`SB-L0${i}-${k}`, `SB-L0${i}`, { name: `Flat ${k} on L${i}`, feedsBoardId: db, cores: 2, kwhMeter: '1-PH' }), feeder(`${db}-${phase}1`, db, { name: 'Lighting', phase, way: 1, loadKw: 4 * k, cores: 2, breakerType: 'C', breakerRatingA: 20 })]; }),
      feeder(`P-${i}`, `SB-L0${i}`, { name: 'Pump', loadKw: 3 })
    ])
  };
}
const FULL = (i: number) => [`SB-L0${i}`, `DB-L0${i}-1`, `DB-L0${i}-2`];
const sheet = (id: string, boards: string[]): DrawingSheet => ({ id, number: '', title: id, kind: 'system', boards, size: 'auto' });
const setWith = (...sheets: DrawingSheet[]): DrawingSet => renumber({ prefix: 'E-SLD-', sheets });
const p = block(), set = setWith(sheet('main', ['MB']), sheet('floor', FULL(1)));
const edit = (f: (x: Project) => void): Project => { const c = structuredClone(p); f(c); return c; };
const idsOn = (q: Project, s = set) => typicalSheets(q, s).get('floor')?.ids;

describe('typical boards', () => {
  it('are the boards with the same ways, loads and cables, whatever phase the flats are on', () => {
    expect(idsOn(p)).toEqual(['SB-L01', 'SB-L02', 'SB-L04', 'SB-L05']);
    expect(typicalSheets(p, set).has('main')).toBe(false);
  });

  it('leave out a board that differs in a load, a breaker, a cable, a final circuit or a name', () => {
    const others = ['SB-L01', 'SB-L04', 'SB-L05'], way = (q: Project, id: string) => q.feeders.find((f) => f.id === id)!;
    for (const change of [
      (q: Project) => { way(q, 'P-2').loadKw = 4; }, (q: Project) => { way(q, 'SB-L02-1').breakerRatingA = 63; }, (q: Project) => { way(q, 'SB-L02-2').cableCsaMm2 = 50; },
      (q: Project) => { way(q, 'P-2').name = 'Fan'; }, (q: Project) => { way(q, 'MB-2').cableCsaMm2 = 50; }, (q: Project) => { q.feeders.find((f) => f.boardId === 'DB-L02-1')!.breakerRatingA = 16; },
      (q: Project) => { q.boards.find((b) => b.id === 'SB-L02')!.spd = 'T2'; }, (q: Project) => { q.feeders = q.feeders.filter((f) => f.id !== 'P-2'); }
    ]) expect(idsOn(edit(change))).toEqual(others);
    // Both flats on one phase is another load on the board, not the next phase.
    expect(idsOn(edit((q) => { for (const f of q.feeders) if (f.boardId.startsWith('DB-L02')) f.phase = 'R'; for (const b of q.boards) if (b.id.startsWith('DB-L02')) b.name = b.name.replace(/.$/, 'R'); }))).toEqual(others);
  });

  it('leave out a board with a sheet of its own or a coupler', () => {
    expect(idsOn(p, setWith(...set.sheets, sheet('own', FULL(4))))).toEqual(['SB-L01', 'SB-L02', 'SB-L05']);
    expect(idsOn(p, setWith(...set.sheets, sheet('rest', [...FULL(4), ...FULL(5)])))).toEqual(['SB-L01', 'SB-L02']);
    // A sheet that shows the floor boards without their DBs does not draw them as fully.
    expect(idsOn(p, setWith(sheet('main', ['MB', 'SB-L01', 'SB-L02', 'SB-L04', 'SB-L05']), sheet('floor', FULL(1))))).toHaveLength(4);
    expect(idsOn(edit((q) => { q.ties = [{ id: 'BC', a: 'SB-L04', b: 'SB-L05', ratingA: 100 }]; }))).toEqual(['SB-L01', 'SB-L02']);
  });

  it('are on the typical sheet for the references and the checks', () => {
    expect(boardsByTypical(p, set).get('DB-L05-2')?.id).toBe('floor');
    expect(sheetRefs(p, set, set.sheets[0]).outgoing.map((r) => r.sheet?.number)).toEqual(Array(4).fill('E-SLD-002'));
    expect(sheetChecks(p, set).filter((c) => /on no sheet/.test(c.text))).toEqual([]);
    const other = edit((q) => { q.feeders.find((f) => f.id === 'P-2')!.loadKw = 9; });
    expect(sheetChecks(other, set).map((c) => c.text)).toContain('SB-L02 is on no sheet');
  });

  it('share one sheet when the SLD is split per sub-main', () => {
    const s = autoSheets(p, 'perSmdb').sheets.filter((x) => x.kind === 'system');
    expect(s.map((x) => x.title)).toEqual(['SLD — main boards and sub-mains', 'SLD — typical board SB-L01 (4 boards)']);
    expect(typicalSheets(p, renumber({ prefix: '', sheets: s })).get(s[1].id)?.ids).toHaveLength(4);
    const other = edit((q) => { q.feeders.find((f) => f.id === 'P-4')!.loadKw = 9; });
    expect(autoSheets(other, 'perSmdb').sheets.map((x) => x.title)).toContain('SLD — SB-L04');
    expect(equalBoards(other, ['SB-L01', 'SB-L02', 'SB-L04'])).toEqual([['SB-L01', 'SB-L02'], ['SB-L04']]);
  });

  it('change the sheet when one of them changes, and leave other sheets as they were', () => {
    const longer = edit((q) => { q.feeders.find((f) => f.id === 'MB-5')!.lengthM = 80; });
    expect(sheetHash(longer, set, set.sheets[1])).not.toBe(sheetHash(p, set, set.sheets[1]));
    expect(drawnProject(p, set, set.sheets[1]).boards[0]).toMatchObject({ id: 'SB-L01', location: 'M1–M2, M4–M5 (typical)' });
    expect(runsOfRefs(['A-9', 'A-10', 'A-12', 'B'])).toEqual([['A-9', 'A-10'], ['A-12', 'A-12'], ['B', 'B']]);
  });
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 500" width="1000" height="500"><text x="10" y="20" font-size="9">DRAWN</text></svg>';
const infoFor = (q = p): SheetInfo => { const typical = typicalSheet(q, set, set.sheets[1])!; return { no: 'E-SLD-002', title: 'Typical floor', count: 2, index: 2, kind: 'system', abbreviations: [], notes: typical.notes, typical }; };

describe('typical board sheet', () => {
  const t = typicalSheet(p, set, set.sheets[1])!;
  it('lists every board with what differs, and names the floor without one', () => {
    expect(t.heading).toBe('TYPICAL BOARD — SB-L01 TO SB-L02 AND SB-L04 TO SB-L05 (4 BOARDS)');
    expect(t.list.head).toEqual(['Board', 'Level', 'Ways 1, 2 on phase', 'Incoming cable m', 'Fault current kA', 'Voltage drop']);
    expect(t.list.rows.map((r) => r.slice(0, 4))).toEqual([['SB-L01', 'M1', 'B, R', '15'], ['SB-L02', 'M2', 'R, Y', '20'], ['SB-L04', 'M4', 'B, R', '30'], ['SB-L05', 'M5', 'R, Y', '35']]);
    const kA = t.list.rows.map((r) => Number(r[4]));
    expect([...kA].sort((a, b) => b - a)).toEqual(kA);
    expect(t.notes).toEqual(['No board of this type on M3.', 'Fault current and voltage drop in the list are at the board.', 'Board and circuit names change with the board: DB-L01-1 is DB-L02-1 on SB-L02.']);
  });

  it("gives each board's schedule with its demand in the last row", () => {
    expect(t.table.title).toBe('LOAD SCHEDULE — EACH BOARD');
    expect(t.table.head[15]).toBe('kWh meter');
    expect(t.table.rows.map((r) => [r[1], r[12], r[15]])).toEqual([['DB-L01-1', '4.00', '1-phase'], ['DB-L01-2', '8.00', '1-phase'], ['P-1', '3.00', '']]);
    expect(t.table.foot[1][0]).toMatch(/^MAXIMUM DEMAND OF EACH BOARD \((diversity|demand)/);
    expect(Number(t.table.foot[1][13])).toBeGreaterThan(0);
    for (const r of [...t.table.rows, ...t.table.foot]) expect(r).toHaveLength(t.table.head.length);
    expect(typicalSheet(p, set, set.sheets[0])).toBeUndefined();
  });

  it('prints on one page, the same in the PDF and the DXF', () => {
    const html = buildSldSheetHtml(p, SVG, 'A3', infoFor());
    for (const s of ['TYPICAL BOARD — SB-L01', 'BOARDS ON THIS SHEET', 'LOAD SCHEDULE — EACH BOARD', 'DRAWN', '1. No board of this type on M3.']) expect(html).toContain(s);
    expect(html).not.toContain('CONTINUATION');
    expect(html.match(/No board of this type/g)).toHaveLength(1);
    const had = globalThis.DOMParser;
    globalThis.DOMParser = DOMParser as unknown as typeof globalThis.DOMParser;
    try {
      const pages = buildSheetDxfPages(p, SVG, 'A3', infoFor());
      expect(pages).toHaveLength(1);
      for (const s of ['TYPICAL BOARD', 'BOARDS ON THIS SHEET', 'EACH BOARD', 'DRAWN', 'SB-L05', 'No board of this type on M3.']) expect(pages[0].data).toContain(s);
    } finally { globalThis.DOMParser = had; }
  });

  it('goes on over more sheets with a long list, every board once and nothing lost', () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`SB-${i}`, ...t.list.rows[0].slice(1)]), long = { ...t, list: { ...t.list, rows } };
    const g = typicalPages(long, { w: 1000, h: 500 }, ['A note.'], 60, 2.5, 384, 210);
    const lists = [...g.right, ...g.rest].flatMap((b) => ('table' in b && b.table.title.startsWith('BOARDS') ? b.table.rows : []));
    expect(lists.map((r) => r[0])).toEqual(rows.map((r) => r[0]));
    expect(g.rest.flatMap((b) => ('columns' in b ? b.columns.flat() : [])).map((b) => ('notes' in b ? 'notes' : 'legend' in b ? 'legend' : 'table'))).toEqual(['notes', 'legend']);
    expect(g.headH + g.drawH + 2 + g.table!.h).toBeLessThanOrEqual(210);
    const html = buildSldSheetHtml(p, SVG, 'A3', { ...infoFor(), typical: long });
    expect(html).toContain('E-SLD-002 — CONTINUATION 1 OF');
    expect(html).toContain('.typ:not(.cont-body)');
  });
});
