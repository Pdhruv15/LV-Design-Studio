import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { newSheet, type Sheet } from '../model/sheets';
import { addPanel } from '../model/addPanel';
import { addCircuit, updateCircuit } from '../model/schedule';
import type { Feeder, Project } from '../types';
import { loadScheduleRows } from './loadScheduleDoc';
import { isProblem } from './scheduleCheck';
import { checkSheet, nextLine, nextProblemSheet, type CheckLine } from './sheetCheck';
import { fillLinked } from './sheetLink';

const sheetOn = (p: Project, boardId: string, id = boardId): Sheet => fillLinked(p, { ...newSheet(), id, name: id, link: { category: 'db', boardId, firstRow: 6, cells: { B2: { field: 'imbalance' } }, rows: [], columns: { A: 'row.ref', B: 'row.room', C: 'row.mcb', D: 'row.wire', F: 'row.length', G: 'row.watts' } } });
const change = (p: Project, id: string, patch: Partial<Feeder>): Project => ({ ...p, feeders: p.feeders.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
const run = (p: Project) => checkSheet(p, sheetOn(p, 'DB-GF1'))!;
const R1 = 'DB-GF1-R1';

describe('checkSheet', () => {
  it('counts every circuit once and agrees with the Load schedule rows', () => {
    const p = change(sampleProject, R1, { lengthM: 200 }), c = run(p), { rows } = loadScheduleRows(p, 'DB-GF1');
    expect(c.fails + c.checks + c.data + c.pass).toBe(rows.length);
    expect(c.fails + c.checks).toBe(rows.filter(isProblem).length);
  });

  it('a voltage drop above the limit fails and points at the length when no drop column is linked', () => {
    const l = run(change(sampleProject, R1, { lengthM: 200 })).lines.find((x) => x.part === 'fail')!;
    expect(l.cell).toBe('F6');
    expect(l.title).toMatch(/^Row 6 · R1 · /);
    expect(l.notes.join()).toMatch(/^Voltage drop [\d.]+ % \(limit 4 %\)/);
  });

  it('no length, or none usable, is data required and not a failed voltage drop', () => {
    const p0 = run(sampleProject);
    for (const lengthM of [0, NaN]) {
      const c = run(change(sampleProject, R1, { lengthM }));
      expect(c.lines.filter((x) => x.title.includes('· R1 ·'))).toMatchObject([{ part: 'data', cell: 'F6', notes: ['No length'] }]);
      expect(c.fails).toBe(p0.fails);
      expect(c.data).toBe(p0.data + 1);
    }
  });

  it('a circuit with no load is data required', () => {
    const c = run(change(sampleProject, R1, { points: {}, loadItems: [] }));
    expect(c.lines.find((x) => x.part === 'data')).toMatchObject({ cell: 'G6', notes: ['No load'] });
  });

  it('phase imbalance is the Load schedule figure, shown above 20 %', () => {
    const p = updateCircuit(sampleProject, R1, { points: {}, loadItems: [{ name: 'Heater', pointType: 'spare1', quantity: 1, unitWatts: 9000 }] });
    const { imbalance } = loadScheduleRows(p, 'DB-GF1');
    expect(imbalance).toBeGreaterThan(20);
    expect(run(p).lines.find((x) => x.part === 'board')).toMatchObject({ title: `Phase imbalance ${imbalance.toFixed(0)} %`, cell: 'B2' });
  });

  it('has nothing to say for a sheet that is not linked to a DB', () => {
    expect(checkSheet(sampleProject, newSheet())).toBeUndefined();
    const s = sheetOn(sampleProject, 'DB-GF1');
    expect(checkSheet(sampleProject, { ...s, link: { ...s.link!, category: 'md' } })).toBeUndefined();
    expect(checkSheet(sampleProject, { ...s, link: { ...s.link!, boardId: 'gone' } })).toBeUndefined();
  });
});

it('nextLine steps through the lines with a cell and starts again', () => {
  const l = (cell?: string): CheckLine => ({ part: 'fail', title: cell ?? '-', notes: [], ...(cell && { cell }) });
  const lines = [l('F6'), l(), l('C9')];
  expect(['A1', 'F6', 'C9'].map((k) => nextLine(lines, k)!.cell)).toEqual(['F6', 'C9', 'F6']);
  expect(nextLine([l()], 'A1')).toBeUndefined();
});

it('nextProblemSheet passes a board without a problem, and never gives its own', () => {
  const up = sampleProject.boards.find((b) => b.id === 'DB-GF1')!.upstreamId!, [empty, other] = ['DB-T1', 'DB-T2'];
  const two = addPanel(addPanel(sampleProject, empty, 'DB', up), other, 'DB', up);
  const made = addCircuit(two, other), p = change(updateCircuit(made.project, made.id, { loadItems: [{ name: 'Pump', pointType: 'spare1', quantity: 1, unitWatts: 2000 }] }), made.id, { lengthM: 5000 });
  const sheets = ['DB-GF1', empty, other].map((id) => sheetOn(p, id));
  expect(nextProblemSheet(p, sheets, sheets[0])?.id).toBe(other);
  expect(nextProblemSheet(p, sheets, sheets[2])).toBeUndefined();
});
