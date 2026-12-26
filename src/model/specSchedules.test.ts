import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { cableSchedule } from '../docs/schedules';
import type { Project } from '../types';
import { renamePanels } from './renamePanels';
import { specView, type SpecDoc, type SpecSchedule } from './specDoc';
import { scheduleRows, typedTable, withoutProjectIds } from './specSchedules';

const mv = JSON.parse(readFileSync('docs/samples/mv-networks/03-secondary-selective.lvds', 'utf8')) as Project;
const sheet = (id: string, name: string, cells: Record<string, string>, rows = 40) => ({ id, name, cells, styles: {}, widths: {}, rows, cols: 12 });
const withSheets = (...sheets: ReturnType<typeof sheet>[]) => ({ ...sampleProject, sheets: { sheets } }) as unknown as Project;
const rowsOf = (p: Project, s: SpecSchedule) => { const r = scheduleRows(p, s); if (r.missing !== undefined) throw new Error(r.missing); return r.rows; };
const doc = (schedule: SpecSchedule): SpecDoc => ({ title: 'Spec', sections: [{ id: 'S1', title: 'Boards', included: true, clauses: [{ id: 'C1', kind: 'table', text: 'Schedule', schedule }] }] });

describe('live schedules of the specification', () => {
  it('boards: one row a board in supply order, without the transformers, the make or the model', () => {
    const p = { ...sampleProject, boards: sampleProject.boards.map((b) => ({ ...b, manufacturer: 'Maker', model: 'M1' })) };
    const rows = rowsOf(p, { kind: 'boards' });
    expect(rows[0].slice(0, 4)).toEqual(['Board', 'Description', 'Rating', 'Fault level (kA)']);
    expect(rows.slice(1).map((r) => r[0])).toEqual(['MDB-1', 'SMDB-GF', 'DB-GF1', 'SMDB-FF', 'MCC-1']);
    expect(rows[1][2]).toBe('1,600 A'); // as the specification's own fields print it
    expect(JSON.stringify(rows)).not.toMatch(/Maker|M1"/);
  });

  it('cables: every cable of the app’s schedule, without the check result; a fire-rated one says so', () => {
    const own = cableSchedule(sampleProject), rows = rowsOf(sampleProject, { kind: 'cables' });
    expect(rows.length - 1).toBe(own.rows.length);
    expect(rows[0]).not.toContain('Status');
    const ref = rows[0].indexOf('Ref');
    expect(rows.some((r) => r[ref].endsWith(' (fire rated)'))).toBe(true);
    expect(rows.some((r) => r[ref].includes('*'))).toBe(false);
  });

  it('transformers: by tag, with substation and RMU on an MV network; those in line on a feeder too', () => {
    const rows = rowsOf(mv, { kind: 'transformers' });
    expect(rows.slice(1, 4).map((r) => r[0])).toEqual(['TX-1', 'TX-2', 'TX-3']);
    expect(rows[0]).toContain('RMU / way');
    const plain = rowsOf(sampleProject, { kind: 'transformers' });
    expect(plain).toEqual([['Transformer', 'Rating (kVA)', 'Impedance (%)', 'Vector group', 'Ratio', 'Board supplied'], ['TX-1', '1,000', '5', 'Dyn11', '11 / 0.415 kV', 'MDB-1']]);
    const at = sampleProject.feeders.findIndex((f) => f.feedsBoardId);
    const p = { ...sampleProject, feeders: sampleProject.feeders.map((f, i) => (i === at ? { ...f, inlineTx: { sourceKva: 250, sourceImpedancePct: 4, sourcePrimaryKv: 0.415 } } : f)) } as Project;
    const line = rowsOf(p, { kind: 'transformers' });
    expect(line).toHaveLength(3);
    expect(line[2]).toEqual(expect.arrayContaining(['250', '4', 'in line', sampleProject.feeders[at].feedsBoardId]));
  });

  it('loads: a row a board; the total is of the main boards, only when there are several', () => {
    expect(rowsOf(sampleProject, { kind: 'loads' }).map((r) => r[0])).not.toContain('Total');
    const rows = rowsOf(mv, { kind: 'loads' }), sum = rows.slice(1, -1).reduce((n, r) => n + Number(r[2].replace(/,/g, '')), 0);
    expect(rows[rows.length - 1][0]).toBe('Total');
    expect(Number(rows[rows.length - 1][2].replace(/,/g, ''))).toBeCloseTo(sum, 1); // main boards only in this project
    expect(rowsOf(mv, { kind: 'loads', boardIds: ['MDB-01A', 'MDB-01B'] })).toHaveLength(3);
  });

  it('shows the chosen boards only, and follows a board to its new name', () => {
    const p = { ...sampleProject, spec: doc({ kind: 'boards', boardIds: ['MCC-1', 'DB-GF1'] }) };
    expect(rowsOf(p, p.spec.sections[0].clauses[0].schedule!).slice(1).map((r) => r[0])).toEqual(['DB-GF1', 'MCC-1']);
    const renamed = renamePanels(p, [{ from: 'MCC-1', to: 'MCC-B1' }]);
    expect(rowsOf(renamed, renamed.spec!.sections[0].clauses[0].schedule!).slice(1).map((r) => r[0])).toEqual(['DB-GF1', 'MCC-B1']);
  });

  it('a sheet: follows its cells and its name, by id first, then by name; never cut', () => {
    const p = withSheets(sheet('SH1', 'Finishes', { A1: 'Panel', B1: 'Finish', A2: 'MDB', B2: 'RAL 7035' }));
    const s: SpecSchedule = { kind: 'sheet', sheetId: 'SH1', sheetName: 'Finishes' };
    expect(rowsOf(p, s)).toEqual([['Panel', 'Finish'], ['MDB', 'RAL 7035']]);
    expect(rowsOf(withSheets(sheet('SH1', 'Paint', { A1: 'New' })), s)).toEqual([['New']]);
    expect(rowsOf(withSheets(sheet('SH9', 'finishes', { A1: 'Here' })), { kind: 'sheet', sheetName: 'Finishes' })).toEqual([['Here']]);
    const long = withSheets(sheet('SH1', 'Finishes', Object.fromEntries(Array.from({ length: 260 }, (_, i) => [`A${i + 1}`, `r${i + 1}`])), 300));
    expect(rowsOf(long, s)).toHaveLength(260);
    expect(typedTable(long, s)).toEqual({ error: expect.stringContaining('260 rows') });
  });

  it('says what is missing, on the page and in the list of missing data', () => {
    const gone: SpecSchedule = { kind: 'sheet', sheetId: 'SH1', sheetName: 'Finishes' };
    expect(scheduleRows(sampleProject, gone).missing).toBe('the sheet “Finishes” is no longer in the project');
    expect(scheduleRows(withSheets(sheet('SH1', 'Finishes', {})), gone).missing).toBe('the sheet “Finishes” is empty');
    expect(scheduleRows(sampleProject, { kind: 'boards', boardIds: ['X'] }).missing).toContain('none of the chosen boards');
    const none = { ...sampleProject, boards: [], feeders: [] } as Project;
    for (const kind of ['boards', 'cables', 'transformers', 'loads'] as const) expect(scheduleRows(none, { kind }).missing).toBe('the project has no boards');
    const v = specView(doc(gone), sampleProject);
    expect(v.missing).toEqual([{ sectionNo: '1', clauseNo: 'Table 1', key: 'schedule.sheet', label: 'Sheet Finishes' }]);
    expect(v.blocks[0].lines[0]).toMatchObject({ label: 'Table 1', live: { kind: 'sheet', missing: true }, table: { header: false, rows: [['DATA REQUIRED: the sheet “Finishes” is no longer in the project']] } });
  });

  it('follows the design; typing in the specification alone does not work the rows out again', () => {
    const s: SpecSchedule = { kind: 'boards' }, first = scheduleRows(sampleProject, s);
    expect(scheduleRows({ ...sampleProject, spec: doc(s) }, s)).toBe(first);
    const p = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'MCC-1' ? { ...b, ratedCurrentA: 630 } : b)) };
    expect(rowsOf(p, s).find((r) => r[0] === 'MCC-1')![2]).toBe('630 A');
  });

  it('becomes a typed table of the same rows, and loses its project ids for a template', () => {
    const r = typedTable(sampleProject, { kind: 'boards' });
    expect(r).toEqual({ table: { header: true, rows: rowsOf(sampleProject, { kind: 'boards' }) } });
    expect(typedTable({ ...sampleProject, boards: [] }, { kind: 'boards' })).toHaveProperty('error');
    expect(withoutProjectIds({ id: 'C', kind: 'table', text: '', schedule: { kind: 'sheet', sheetId: 'SH1', sheetName: 'F', boardIds: ['A'] } }).schedule).toEqual({ kind: 'sheet', sheetName: 'F' });
  });
});
