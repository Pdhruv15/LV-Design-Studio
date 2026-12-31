import { describe, expect, it } from 'vitest';
import { DOMParser } from '@xmldom/xmldom';
import type { Board, Feeder, Phase, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { addMissingSchedules, autoSheets, drawable, isSubstationSheet, renumber, sheetChecks, sheetHash, type DrawingSet } from '../model/drawingSet';
import { missingSchedules, refRuns, sharedSchedules } from '../model/scheduleSet';
import { CATALOGUE } from '../components/docs/exportCatalogue';
import { boardDemand, panelSchedule } from './panelSchedule';
import { scheduleInfo, scheduleOfSheet } from './scheduleInfo';
import { schedulePages } from './scheduleSheet';
import { buildSheetDxfPages } from './sheetDxf';
import { buildSldSheetHtml, type SheetInfo } from './sldSheet';
import { substationSchedule } from './substationSchedule';

const way = (id: string, boardId: string, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 36, breakerType: 'MCCB', ...more
} as Feeder);
const main = (id: string, more: Partial<Board> = {}): Board => ({ id, name: `Main ${id}`, kind: 'MDB', sourceKva: 500, sourceImpedancePct: 4, ratedCurrentA: 800, incomerDevice: 'ACB', ...more } as Board);
const PH: Phase[] = ['R', 'Y', 'B'];

/** Made up: two 500 kVA transformers with a coupler, a chiller on each main board, an emergency board on a 100 kVA set,
 * and four equal single-phase DBs. */
const p: Project = {
  ...sampleProject, name: 'Two transformers', designReference: undefined, drawingSet: undefined, info: undefined, busRisers: [], drawing: undefined, building: undefined,
  ties: [{ id: 'BC-1', a: 'M1', b: 'M2', ratingA: 800 }],
  boards: [main('M1'), main('M2'), { id: 'EB', name: 'Emergency', kind: 'EMDB', upstreamId: 'M2', ratedCurrentA: 100, standby: { kva: 100 } } as Board,
    ...[1, 2, 3, 4].map((i) => ({ id: `DB-${i}`, name: `Shop ${i}`, kind: 'DB', upstreamId: 'M1', ratedCurrentA: 40 } as Board))],
  feeders: [
    way('Chiller A', 'M1', { loadKw: 160, loadType: 'hvac' }), way('Workshop', 'M1', { loadKw: 80 }), way('CAP', 'M1', { kvar: 100, loadType: 'capacitor' }),
    ...[1, 2, 3, 4].flatMap((i) => [way(`M1-DB-${i}`, 'M1', { feedsBoardId: `DB-${i}`, cores: 2, lengthM: 10 * i }), way(`DB-${i}-1`, `DB-${i}`, { name: 'Lighting', phase: PH[i % 3], way: 1, loadKw: 2, cores: 2, breakerType: 'C', breakerRatingA: 20 } as Partial<Feeder>)]),
    way('Chiller B', 'M2', { loadKw: 160, loadType: 'hvac' }), way('Pumps', 'M2', { loadKw: 40 }), way('M2-EB', 'M2', { feedsBoardId: 'EB' }), way('Lift', 'EB', { loadKw: 40 })
  ]
};
const edit = (f: (x: Project) => void): Project => { const c = structuredClone(p); f(c); return c; };
const num = (s: string) => Number(s.replace(/[,% ]/g, ''));

describe('substation load schedule', () => {
  const s = substationSchedule(p)!;
  it('gives each transformer the figures of its main board, and their totals', () => {
    expect(s.table.title).toBe('SUBSTATION LOAD SCHEDULE — NORMAL SUPPLY, COUPLERS OPEN');
    expect(s.table.rows.map((r) => r.slice(0, 3))).toEqual([['TX-1, 500 kVA', 'M1', 'Chiller A; Workshop; DB-1 to DB-4'], ['TX-2, 500 kVA', 'M2', 'Chiller B; Pumps; EB']]);
    s.table.rows.forEach((r, i) => {
      const d = boardDemand(p, p.boards[i]);
      expect([num(r[5]), num(r[7]), num(r[11]), num(r[13])]).toEqual([d.md, d.kva0, d.kva, d.currentA].map(Math.round));
      const own = panelSchedule(p, r[1])!.under.rows.find((x) => x[1].startsWith('Maximum demand of'))!;
      expect(Math.round(num(own[2].replace(' kW', '')))).toBe(num(r[5]));
    });
    expect(s.table.rows.map((r) => r[9])).toEqual(['100', '—']);
    const foot = s.table.foot[0];
    expect(foot[0]).toBe('TOTAL — 2 transformers, 1000 kVA');
    expect(num(foot[3])).toBe(488); // 160 + 80 + 4 × 2, and 160 + 40 + 40
    expect(num(foot[7])).toBe(num(s.table.rows[0][7]) + num(s.table.rows[1][7]));
    for (const r of [...s.table.rows, ...s.table.foot]) expect(r).toHaveLength(s.table.head.length);
    expect(s.table.widths).toHaveLength(s.table.head.length);
  });

  it('gives the load with a transformer out, and with the chillers off where it is too much', () => {
    expect(s.under!.groups?.map((g) => g.label)).toEqual(['All loads on', 'Chillers off']);
    const [a, b] = s.under!.rows;
    expect(a.slice(0, 3)).toEqual(['TX-1', 'BC-1, 800 A', 'TX-2: M2 and M1']);
    expect(num(a[4])).toBeGreaterThan(100);
    expect(num(a[6])).toBeLessThan(100);
    expect(b[2]).toBe('TX-1: M1 and M2');
    expect(s.notes.join(' ')).toContain('The chillers must be off before the changeover.');
    const small = substationSchedule(edit((q) => { for (const f of q.feeders) f.loadKw /= 4; }))!;
    expect(small.under!.head).toHaveLength(5);
    expect(small.notes.join(' ')).not.toContain('chillers');
    const large = substationSchedule(edit((q) => { q.feeders.find((f) => f.id === 'Workshop')!.loadKw = 390; }))!;
    expect(large.notes.join(' ')).toContain('other loads must be switched off first');
  });

  it('gives the boards on the generator and its loading', () => {
    expect(s.beside!.rows).toEqual([['EB', 'Emergency', '40', '40', '50']]);
    expect(s.beside!.foot.map((r) => [r[0], r[4]])).toEqual([['TOTAL ON GEN-1', '50'], ['LOADING OF GEN-1, 100 kVA (LIMIT 80 %)', '50 %']].map((r) => [r[0].replace('80', String(num(s.beside!.foot[1][0].match(/LIMIT (\d+)/)![1]))), r[1]]));
  });

  it('leaves out what the project does not have', () => {
    const one = substationSchedule(edit((q) => { q.ties = []; q.boards = q.boards.filter((b) => b.id !== 'M2' && b.id !== 'EB'); q.feeders = q.feeders.filter((f) => !['M2', 'EB'].includes(f.boardId) && f.id !== 'CAP'); }))!;
    expect([one.under, one.beside]).toEqual([undefined, undefined]);
    expect(one.table.head).not.toContain('Capacitor bank kvar');
    expect(one.table.title).not.toContain('COUPLERS');
    for (const r of [...one.table.rows, ...one.table.foot]) expect(r).toHaveLength(one.table.head.length);
    expect(substationSchedule(edit((q) => { for (const b of q.boards) delete b.sourceKva; }))).toBeUndefined();
    const two = substationSchedule(edit((q) => { q.boards[0].substation = 'SS-1'; q.boards[1].substation = 'SS-2'; }))!;
    expect(two.table.boldRows).toEqual([1, 3]);
    expect(two.table.rows[1][2]).toBe('Subtotal, SS-1');
  });

  it('prints on one page, the same in the PDF and the DXF', () => {
    const info: SheetInfo = scheduleInfo({ no: 'E-SCH-001', title: 'Substation load schedule', count: 1, index: 1, kind: 'schedule' }, s);
    const html = buildSldSheetHtml(p, '', 'A3', info), had = globalThis.DOMParser;
    const texts = ['ONE TRANSFORMER OUT', 'STANDBY GENERATOR GEN-1', 'NOTES', 'Chillers off'];
    for (const t of texts) expect(html).toContain(t);
    expect(html).not.toContain('CONTINUATION');
    globalThis.DOMParser = DOMParser as unknown as typeof globalThis.DOMParser;
    try {
      const pages = buildSheetDxfPages(p, '', 'A3', info);
      expect(pages).toHaveLength(1);
      for (const t of texts) expect(pages[0].data).toContain(t);
    } finally { globalThis.DOMParser = had; }
    const short = schedulePages(s, 2.5, 384, 40);
    expect(short.flatMap((x) => x.table?.rows ?? [])).toHaveLength(2);
    expect(short.filter((x) => x.under)).toHaveLength(1);
  });
});

describe('load schedules of a drawing set', () => {
  const set = autoSheets(p, 'perMdb');
  const full = addMissingSchedules(p, set);
  it('are all added at once, equal boards on one sheet', () => {
    expect(missingSchedules(p, set)).toEqual({ substation: true, panels: ['M1', 'M2', 'EB'], dbs: ['DB-1'], boards: ['M1', 'M2', 'EB', 'DB-1', 'DB-2', 'DB-3', 'DB-4'] });
    expect(full.added).toBe(5);
    expect(full.set.sheets.filter((s) => s.kind === 'schedule').map((s) => `${s.number} ${s.title}`)).toEqual(['E-SCH-001 Substation load schedule', 'E-SCH-002 Load schedule — M1', 'E-SCH-003 Load schedule — M2', 'E-SCH-004 Load schedule — EB']);
    expect(full.set.sheets[full.set.sheets.length - 1].kind).toBe('earthing');
    expect(full.set.sheets.every(drawable)).toBe(true);
    expect(addMissingSchedules(p, full.set)).toMatchObject({ added: 0 });
    const db = full.set.sheets.find((s) => s.kind === 'board')!;
    expect(sharedSchedules(p, full.set).get(db.id)).toEqual(['DB-1', 'DB-2', 'DB-3', 'DB-4']);
    const sub = scheduleOfSheet(p, full.set, full.set.sheets.find(isSubstationSheet)!)!;
    expect(sub.notes[sub.notes.length - 1]).toBe('Schedules of the main boards: E-SCH-002, E-SCH-003.');
  });

  it('give a DB without numbered final circuits the form of the panels', () => {
    const q = edit((x) => { for (const f of x.feeders) if (f.boardId.startsWith('DB-')) { delete f.way; delete f.phase; } });
    expect(missingSchedules(q, set)).toMatchObject({ panels: ['M1', 'DB-1', 'M2', 'EB'], dbs: [] });
    const at = addMissingSchedules(q, set).set, s = at.sheets.find((x) => x.boards[0] === 'DB-1')!;
    expect(s.kind).toBe('schedule');
    const t = scheduleOfSheet(q, at, s)!;
    expect(t.table.rows).toHaveLength(1);
    expect(t.notes[0]).toMatch(/^This schedule is for 4 equal boards: DB-1 to DB-4\./);
  });

  it('leave the sheets of the set as they are, and an issued number where it is', () => {
    const had: DrawingSet = renumber({ ...set, sheets: [...set.sheets, { id: 'own', number: '', title: 'Load schedule — M2', kind: 'schedule', boards: ['M2'], size: 'A2', rev: 'B' }] });
    const next = addMissingSchedules(p, had).set;
    expect(next.sheets.find((s) => s.id === 'own')).toMatchObject({ number: 'E-SCH-001', size: 'A2', rev: 'B' });
    expect(next.sheets.filter((s) => s.kind === 'schedule' && s.boards[0] === 'M2')).toHaveLength(1);
    expect(next.sheets.find(isSubstationSheet)?.number).toBe('E-SCH-004');
  });

  it('are asked for by the check before issue, and a board that differs needs its own', () => {
    const text = (q: Project, s: DrawingSet) => sheetChecks(q, s).map((c) => c.text).filter((t) => t.startsWith('No load schedule'));
    expect(text(p, set)).toEqual(['No load schedule in the set for the substation, M1, M2, EB, DB-1, DB-2 and 2 more — add with + New sheet → Missing load schedules']);
    expect(text(p, full.set)).toEqual([]);
    const other = edit((q) => { q.feeders.find((f) => f.id === 'DB-3-1')!.loadKw = 3; });
    expect(text(other, full.set)).toEqual(['No load schedule in the set for DB-3 — add with + New sheet → Missing load schedules']);
    // The sheets that print it are marked as changed.
    for (const s of full.set.sheets.filter((x) => isSubstationSheet(x) || x.kind === 'board')) expect(sheetHash(other, full.set, s)).not.toBe(sheetHash(p, full.set, s));
  });

  it('come first in the Load schedules report, each file once', () => {
    const parts = CATALOGUE.find((e) => e.key === 'load-schedules')!.build({ project: p, stale: [] });
    expect(parts.map((x) => x.title)).toEqual(['Substation load schedule', ...['M1', 'M2', 'EB', 'DB-1', 'DB-2', 'DB-3', 'DB-4'].map((id) => `Load schedule — ${id}`)]);
    expect(new Set(parts.map((x) => x.file)).size).toBe(parts.length);
    expect(parts[0].page).toMatchObject({ pageSize: 'A3', landscape: true });
  });

  it('name references in runs, whichever number counts up', () => {
    expect(refRuns(['F1-2', 'F2-2', 'F3-2', 'F5-2'])).toBe('F1-2 to F3-2, F5-2');
    expect(refRuns(['A', 'B-1', 'B-2'])).toBe('A, B-1, B-2');
    expect(refRuns([])).toBe('');
  });
});
