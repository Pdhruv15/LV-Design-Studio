import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import type { Board, Feeder, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { BUILT_IN_REFERENCES, applyReference } from '../model/designReference';
import { addScheduleSheets, renumber, sheetHash, setOf, type DrawingSet, type DrawingSheet } from '../model/drawingSet';
import { panelSummary } from '../calc/panelDemand';
import { buildMdSheet } from './mdSheet';
import { panelSchedule, panelScheduleBoards } from './panelSchedule';
import { schedulePages } from './scheduleSheet';
import { buildSheetDxfPages } from './sheetDxf';
import { tableHeadMm, TABLE_ROW_MM } from './sheetTable';
import { buildSldSheetHtml, type SheetInfo } from './sldSheet';

const feeder = (id: string, boardId: string, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 160, breakerIcuKa: 36, breakerType: 'MCCB', ...more
} as Feeder);

/** A made-up block: a main board with a transformer, a running and a standby pump, a riser to three equal floor boards,
 * a capacitor bank, a spare and a coupler; an emergency board on its own generator; a fire board. */
const FLOORS = ['F1', 'F2', 'F3'];
const block: Project = {
  ...sampleProject, name: 'Block', designReference: undefined, drawingSet: undefined, fireMode: undefined, info: undefined, busRisers: [
    { id: 'BR-A', name: 'Riser A', sourceBoardId: 'MB-1', material: 'cu', feedM: 10, demandFactor: 0.8, floors: FLOORS.map((f, i) => ({ id: f, name: f, boardId: `SB-${f}`, heightM: 4, loadKw: 0, order: i })) }
  ] as unknown as Project['busRisers'],
  ties: [{ id: 'BC-9', a: 'MB-1', b: 'MB-2', ratingA: 1000 }],
  boards: [
    { id: 'MB-1', name: 'Main board 1', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600, incomerDevice: 'ACB', incomerBreaker: { icuKa: 50 }, busbarIcwKa: 50, spd: 'T1+2',
      spareWays: [{ id: 's1', kind: 'spare', phase: 'RYB', ratingA: 100, icuKa: 36, device: 'MCCB' }] },
    { id: 'MB-2', name: 'Main board 2', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600, incomerDevice: 'ACB' },
    ...FLOORS.map((f) => ({ id: `SB-${f}`, name: `Floor ${f}`, kind: 'SMDB', upstreamId: 'MB-1', ratedCurrentA: 160 })),
    { id: 'EB', name: 'Emergency board', kind: 'EMDB', upstreamId: 'MB-1', ratedCurrentA: 160, standby: { kva: 100 } },
    { id: 'FB', name: 'Fire board', kind: 'EMDB', upstreamId: 'MB-1', ratedCurrentA: 160 },
    { id: 'DB-1', name: 'Final DB', kind: 'DB', upstreamId: 'SB-F1', ratedCurrentA: 63 }
  ] as Board[],
  feeders: [
    feeder('P-1', 'MB-1', { name: 'Pump 1', loadKw: 60 }),
    feeder('P-2', 'MB-1', { name: 'Pump 2', loadKw: 60, standbyUnit: true }),
    ...FLOORS.flatMap((f) => [feeder(`MB-SB-${f}`, 'MB-1', { feedsBoardId: `SB-${f}` }), feeder(`L-${f}`, `SB-${f}`, { name: 'Floor load', loadKw: 40, demandFactor: 0.5, kwhMeter: '3-PH' })]),
    feeder('MB-EB', 'MB-1', { feedsBoardId: 'EB' }), feeder('LIFT', 'EB', { name: 'Lift', loadKw: 20 }),
    feeder('MB-FB', 'MB-1', { feedsBoardId: 'FB' }), feeder('FP', 'FB', { name: 'Fire pump', loadKw: 45, fireOnly: true, loadType: 'fire-pump' }),
    feeder('CAP', 'MB-1', { name: 'Capacitor bank', kvar: 50, loadType: 'capacitor' }),
    feeder('SB-DB', 'SB-F1', { feedsBoardId: 'DB-1' })
  ]
};
const col = (id: string) => ['way', 'ref', 'load', 'type', 'A', 'poles', 'kA', 'cable', 'length', 'R', 'Y', 'B', 'tcl', 'md', 'amps', 'remarks'].indexOf(id);
const at = (boardId: string, p = block) => panelSchedule(p, boardId, 'E-SLD-001')!;
const row = (boardId: string, ref: string, p = block) => at(boardId, p).table.rows.find((r) => r[col('ref')] === ref)!;
const info = (boardId: string, p = block) => Object.fromEntries(at(boardId, p).table.info!.rows.flat().map((c) => [c.label, c.value]));
const item = (boardId: string, label: string) => at(boardId).under.rows.find((r) => r[1].startsWith(label))?.[2];

describe('panel schedule', () => {
  it('is for every board with ways that is not a final DB', () => {
    expect(panelScheduleBoards(block).map((b) => b.id)).toEqual(['MB-1', 'SB-F1', 'SB-F2', 'SB-F3', 'EB', 'FB']);
    expect(panelSchedule(block, 'nothing')).toBeUndefined();
  });

  it('lists every way once, a busbar riser as one way at its own demand, and spares', () => {
    const t = at('MB-1').table;
    expect(t.rows.map((r) => r[col('ref')])).toEqual(['P-1', 'P-2', 'Riser A', 'EB', 'FB', 'CAP', '—']);
    expect(t.rows.map((r) => r[0])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
    const riser = row('MB-1', 'Riser A');
    expect(riser[col('load')]).toBe('SB-F1 to SB-F3, 3 tap-offs');
    expect(riser[col('tcl')]).toBe('120.00');
    expect(Number(riser[col('md')])).toBeLessThanOrEqual(60);
    expect(riser[col('cable')]).toContain('TPN+E copper busway');
    expect(t.rows[6].slice(2, 7)).toEqual(['Spare', 'MCCB', '100', 'TP', '36']);
    for (const r of [...t.rows, ...t.foot]) expect(r).toHaveLength(t.head.length);
    expect(t.widths).toHaveLength(t.head.length);
  });

  it('counts standby plant and fire-only loads as connected, not as demand, and gives a bank no load', () => {
    expect(row('MB-1', 'P-1')[col('md')]).toBe('60.00');
    expect(row('MB-1', 'P-2').slice(col('tcl'))).toEqual(['60.00', '—', '—', 'Standby']);
    expect(row('MB-1', 'FB').slice(col('tcl'))).toEqual(['45.00', '—', '—', 'Fire only']);
    expect(row('MB-1', 'CAP').slice(col('R'), col('amps'))).toEqual(['—', '—', '—', '—', '—']);
    expect(at('MB-1').notes.join(' ')).toMatch(/Standby plant is in the connected load.*Fire only/);
    // The fire board's own schedule gives its load in a fire, and so does the main board's when the SLD shows the fire case.
    expect(row('FB', 'FP')[col('md')]).toBe('45.00');
    expect(item('FB', 'Maximum demand of FB')).toBe('45.00 kW');
    expect(at('MB-1', { ...block, fireMode: true } as Project).table).toEqual(at('MB-1').table);
  });

  it('ends on the demand the SLD prints, from the sum of the ways to the transformer', () => {
    const s = panelSummary(block, block.boards[0]);
    expect(item('MB-1', 'Maximum demand of MB-1')).toBe(`${(s.aggregateKw ?? s.mdlKw).toFixed(2)} kW`);
    const { table, under } = at('MB-1');
    expect(table.rows.reduce((a, r) => a + (Number(r[col('md')]) || 0), 0)).toBeCloseTo(Number(table.foot[0][col('md')]), 1);
    expect(under.rows.map((r) => r[1]).filter((x) => /Before the|With the|current|incomer|transformer/.test(x))).toHaveLength(5);
    expect(item('MB-1', 'Loading of transformer TX-1, 1000 kVA')).toMatch(/^\d+ %$/);
    const kva = Number(item('MB-1', 'With the capacitor bank')!.split(' ')[0]);
    expect(kva).toBeLessThan(Number(item('MB-1', 'Before the capacitor bank')!.split(' ')[0]));
    expect(Number(item('MB-1', 'Load current')!.split(' ')[0])).toBeCloseTo((kva * 1000) / (Math.sqrt(3) * block.voltageV), -1);
  });

  it('shows a demand factor on the connected load where it is above the sum of the ways', () => {
    const typed = { ...block, panelDiversityInIb: undefined, boards: block.boards.map((b) => (b.id === 'SB-F1' ? { ...b, mdDemandFactor: 1 } : b)) } as Project;
    const u = panelSchedule(typed, 'SB-F1')!.under.rows;
    expect(u[0]).toEqual(['A', 'Connected load in normal operation', '40.00 kW']);
    expect(u[1][2]).toBe('1.00');
    expect(u[2][2]).toBe('40.00 kW');
  });

  it('names the supply, the incomer and the fire-rated cables', () => {
    expect(info('MB-1')).toMatchObject({ 'Fed from': 'TX-1, 1000 kVA, 11 / 0.415 kV', Incomer: '1600 A 4P ACB, 50 kA', 'Surge protection': 'Type 1+2' });
    expect(info('SB-F1')['Fed from']).toBe('MB-1, Riser A');
    expect(info('EB')).toMatchObject({ 'Fed from': 'MB-1; standby generator 100 kVA', Incomer: 'ATS 160 A 4P, AC-33B' });
    expect(info('EB')['Incoming cable']).toMatch(/ECC FR, 20 m$/);
    expect(row('EB', 'LIFT')[col('cable')]).toMatch(/^4C 70 mm² \+ 1C \d+ mm² ECC FR$/);
    expect(row('MB-1', 'P-1')[col('cable')]).not.toContain('FR');
    expect(at('MB-1').notes).toContainEqual(expect.stringMatching(/^Coupler BC-9 to MB-2, 1000 A 4P, is normally open\./));
    expect(at('MB-1').table.lines).toEqual(['Main board 1. Single line diagram: E-SLD-001.']);
    expect(JSON.stringify(at('MB-1'))).not.toMatch(/DEWA|authority/i);
  });
});

const infoFor = (boardId: string, schedule = at(boardId)): SheetInfo => ({ no: 'E-SCH-001', title: `Load schedule — ${boardId}`, count: 1, index: 1, kind: 'schedule', abbreviations: [], notesOff: true, schedule });

describe('panel schedule sheet', () => {
  it('prints two heading rows with the group headings over their columns', () => {
    const html = buildSldSheetHtml(block, '', 'A3', infoFor('MB-1'));
    expect(html).toContain('<th colspan="4">Breaker</th>');
    expect(html).toContain('<th colspan="3">Connected load, kW</th>');
    expect(html.match(/rowspan="2"/g)).toHaveLength(9);
    expect(html).toContain('<h5>BOARD MAXIMUM DEMAND</h5>');
    expect(html.indexOf('Main board 1.')).toBeLessThan(html.indexOf('Fed from'));
    expect(html).not.toContain('CONTINUATION');
    const grouped = { ...at('MB-1').table, head: ['One', 'Two words here'], widths: [1, 1], groups: [{ at: 1, span: 1, label: 'G' }] };
    expect(tableHeadMm(grouped, 2.5, 30)).toBeGreaterThan(2 * TABLE_ROW_MM);
  });

  it('goes on over more sheets when long, with the demand and notes whole on the last', () => {
    const long: Project = { ...block, feeders: [...block.feeders, ...Array.from({ length: 70 }, (_, i) => feeder(`X-${i}`, 'EB', { loadKw: 1 }))] };
    const s = panelSchedule(long, 'EB')!, pages = schedulePages(s, 2.5, 384, 210);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flatMap((p) => p.table?.rows ?? [])).toHaveLength(71);
    expect(pages.filter((p) => p.under)).toEqual([pages[pages.length - 1]]);
    // The notes on the left, the maximum demand on the right.
    expect(pages[pages.length - 1].under!.columns.map((c) => !!c.table)).toEqual([false, true]);
    expect(pages[0].table!.foot).toEqual([]);
    const html = buildSldSheetHtml(long, '', 'A3', infoFor('EB', s));
    expect(html).toContain('E-SCH-001 — CONTINUATION 1 OF');
    expect(html.match(/BOARD MAXIMUM DEMAND/g)).toHaveLength(1);
  });

  it('is the same schedule in the DXF, inside the frame', () => {
    const had = globalThis.DOMParser;
    globalThis.DOMParser = DOMParser as unknown as typeof globalThis.DOMParser;
    try {
      const pages = buildSheetDxfPages(block, '', 'A3', infoFor('MB-1'));
      expect(pages).toHaveLength(1);
      for (const s of ['LOAD SCHEDULE', 'Breaker', 'Riser A', 'TOTAL OF THE WAYS', 'BOARD MAXIMUM DEMAND', 'NOTES', '1600 A 4P ACB, 50 kA']) expect(pages[0].data).toContain(s);
    } finally { globalThis.DOMParser = had; }
  });
});

describe('schedule sheets in the drawing set', () => {
  const sheet = (id: string, kind: DrawingSheet['kind'], boards: string[] = []): DrawingSheet => ({ id, number: '', title: id, kind, boards, size: 'auto' });
  const set: DrawingSet = renumber({ prefix: 'E-SLD-', sheets: [sheet('a', 'system', ['MB-1']), sheet('r', 'riser'), sheet('e', 'earthing')] });

  it('stand after the SLD sheets with numbers of their own, one per panel', () => {
    const r = addScheduleSheets(set, ['MB-1', 'EB']);
    expect(r.added).toBe(2);
    expect(r.set.sheets.map((s) => s.number)).toEqual(['E-SLD-001', 'E-SCH-001', 'E-SCH-002', 'E-RSR-001', 'E-ERT-001']);
    const again = addScheduleSheets(r.set, ['EB', 'FB']);
    expect(again.added).toBe(1);
    expect(again.ids[0]).toBe(r.ids[1]);
    expect(again.set.sheets.map((s) => s.number)).toEqual(['E-SLD-001', 'E-SCH-001', 'E-SCH-002', 'E-SCH-003', 'E-RSR-001', 'E-ERT-001']);
    expect(addScheduleSheets(again.set, ['MB-1']).set).toBe(again.set);
  });

  it('read as changed when a load below the panel changes, not when another panel does', () => {
    const r = addScheduleSheets(set, ['MB-1', 'EB']), [mb, eb] = r.ids.map((id) => r.set.sheets.find((s) => s.id === id)!);
    const changed = { ...block, feeders: block.feeders.map((f) => (f.id === 'L-F2' ? { ...f, loadKw: 55 } : f)) };
    expect(sheetHash(changed, r.set, mb)).not.toBe(sheetHash(block, r.set, mb));
    const other = { ...block, boards: block.boards.map((b) => (b.id === 'SB-F1' ? { ...b, spd: 'T2' as const } : b)) };
    expect(sheetHash(other, r.set, eb)).toBe(sheetHash(block, r.set, eb));
    expect(setOf(block).sheets).toEqual([]);
  });
});

describe('panel form', () => {
  const cell = (s: ReturnType<typeof buildMdSheet>, y: number, k: (typeof s.keys)[number]) => s.data[y][s.keys.indexOf(k)];
  it('prints the fire-rated type of an emergency circuit without one of its own', () => {
    const s = buildMdSheet(block, 'EB'), y = s.rows.findIndex((r) => r.type === 'feeder' && r.feeder.id === 'LIFT');
    expect(cell(s, y, 'type')).toBe('FR BS 8491');
  });
  it("prints the main board's own incomer, and its transformer where the project has no authority", () => {
    const iec = applyReference(block, BUILT_IN_REFERENCES.find((r) => r.id === 'builtin-iec')!), s = buildMdSheet(iec, 'MB-1');
    expect([cell(s, 0, 'ACB'), cell(s, 0, 'MCCB'), cell(s, 0, 'fault'), cell(s, 0, 'cores')]).toEqual([1600, '', 50, 'BY TX-1']);
    expect(s.form.boardLine).toBe('MB-1 (FED FROM TX-1)');
    expect(s.form.connectedTo[0]).toBe('MDB CONNECTED TO: TX-1');
  });
});
