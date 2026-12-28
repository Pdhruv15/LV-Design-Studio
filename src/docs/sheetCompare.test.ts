import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { newSheet, type Sheet } from '../model/sheets';
import type { Project } from '../types';
import { newRowId, typedId } from './sheetApply';
import { applyLines, compareLines, discardLines } from './sheetCompare';
import { addCircuitRow, fillLinked, typeLinked } from './sheetLink';
import { scheduleRowKeys } from './scheduleFields';

const linked = (): Sheet => ({ ...newSheet(), link: { category: 'db', boardId: 'DB-GF1', firstRow: 6, cells: {}, rows: [], columns: { A: 'row.ref', B: 'row.room', C: 'row.mcb', D: 'row.wire', E: 'row.ecc', F: 'row.length', G: 'row.watts', H: 'row.remarks', I: 'own' } } });
const shown = (p: Project, s: Sheet = linked()) => fillLinked(p, s);
const typed = (s: Sheet, edits: Record<string, string>, p: Project = sampleProject) => typeLinked(p, s, edits).sheet;
const feeder = (p: Project, id: string) => p.feeders.find((f) => f.id === id)!;
const R1 = 'DB-GF1-R1', N = scheduleRowKeys(sampleProject, 'DB-GF1').length;
const byCell = (s: Sheet, on?: Parameters<typeof compareLines>[2]) => Object.fromEntries(compareLines(sampleProject, s, on).map((l) => [l.cell, l]));

describe('compareLines', () => {
  it('nothing typed, no lines; a typed text has the project value beside it', () => {
    expect(compareLines(sampleProject, shown(sampleProject))).toEqual([]);
    const l = byCell(typed(shown(sampleProject), { B6: 'Hall', H6: 'dimmable' }));
    expect(l.B6).toMatchObject({ id: typedId(R1, 'B'), title: 'B6 · R1 · Room / area', typed: 'Hall', kind: 'ok', notes: [] });
    expect(l.B6.before).toBe(shown(sampleProject).cells.B6);
    expect(l.H6.kind).toBe('ok');
  });

  it('a value the table refuses gives its reason', () => {
    expect(byCell(typed(shown(sampleProject), { D6: '3' })).D6).toMatchObject({ kind: 'refused', before: '2.5', notes: ['"3" is not a valid cable size'] });
  });

  it('a longer cable: the app sizes the wire again and the line says so; with a typed wire the voltage drop fails', () => {
    const l = byCell(typed(shown(sampleProject), { F6: '200' })).F6;
    expect(l).toMatchObject({ before: '20', typed: '200', kind: 'ok' });
    expect(l.notes).toHaveLength(1);
    expect(l.notes[0]).toContain('The app also changes Wire, mm²: 2.5 to 10');
    const both = byCell(typed(shown(sampleProject), { D6: '4', F6: '200' }));
    expect(both.F6.kind).toBe('check');
    expect(both.F6.notes.join()).toContain('Voltage drop 5.54 % (limit 4 %)');
  });

  it('the result is that of the ticked lines only', () => {
    const s = typed(shown(sampleProject), { D6: '4', F6: '200' });
    const l = byCell(s, (id) => id === typedId(R1, 'D'));
    expect(l.D6).toMatchObject({ kind: 'ok', notes: ['The app also changes Earth, mm²: 2.5 to 4'] });
    expect(l.F6).toMatchObject({ kind: 'ok', notes: [] });
  });

  it('a breaker rating outside the list is accepted with a note, one in the list has none', () => {
    const l = byCell(typed(shown(sampleProject), { C6: '18', C7: '16' }));
    expect(l.C6).toMatchObject({ kind: 'check', notes: ['18 A is not in the breaker list'] });
    expect(l.C7).toMatchObject({ kind: 'ok', notes: [] });
  });

  it('a new row is one line; one with nothing useful is refused', () => {
    const s0 = shown(sampleProject, addCircuitRow(addCircuitRow(shown(sampleProject))));
    const lines = compareLines(sampleProject, typed(s0, { [`B${6 + N}`]: 'New store', [`G${6 + N}`]: '1500', [`H${7 + N}`]: 'remark only' }));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ id: newRowId(0), title: `Row ${6 + N} · New circuit`, before: 'not there', kind: 'ok' });
    expect(lines[0].typed).toContain('New store');
    expect(lines[1]).toMatchObject({ id: newRowId(1), kind: 'refused', notes: [`Row ${7 + N}: give a description or a load`] });
  });
});

describe('applyLines and discardLines', () => {
  it('applies only the lines named; the others stay typed', () => {
    const s = typed(shown(sampleProject), { B6: 'Hall', C7: '16' });
    const r = applyLines(sampleProject, s, new Set([typedId(R1, 'B')]));
    expect(r).toMatchObject({ changed: 1, added: 0, rejected: [] });
    expect(feeder(r.project, R1).room).toBe('Hall');
    expect(feeder(r.project, 'DB-GF1-Y1').breakerRatingA).toBe(feeder(sampleProject, 'DB-GF1-Y1').breakerRatingA);
    expect(r.sheet.link!.pending).toEqual({ 'DB-GF1-Y1': { C: '16' } });
  });

  it('applies the second of two new rows; the first stays as the only one', () => {
    const s0 = shown(sampleProject, addCircuitRow(addCircuitRow(shown(sampleProject))));
    const s = typed(s0, { [`B${6 + N}`]: 'Store A', [`B${7 + N}`]: 'Store B' });
    const r = applyLines(sampleProject, s, new Set([newRowId(1)]));
    expect(r.added).toBe(1);
    expect(r.project.feeders.some((f) => f.room === 'Store B')).toBe(true);
    expect(r.project.feeders.some((f) => f.room === 'Store A')).toBe(false);
    expect(r.sheet.link!.added).toEqual([{ B: 'Store A' }]);
  });

  it('discarding puts the project value back and leaves the rest, own texts and the cells below included', () => {
    const s0 = shown(sampleProject, addCircuitRow(addCircuitRow(shown(sampleProject))));
    const s = typed(s0, { B6: 'Hall', C7: '16', [`B${6 + N}`]: 'Store A', [`I${6 + N}`]: 'own A', [`B${7 + N}`]: 'Store B', [`I${7 + N}`]: 'own B', [`A${8 + N}`]: 'TOTAL' });
    const next = shown(sampleProject, discardLines(s, new Set([typedId(R1, 'B'), newRowId(0)])));
    expect(next.cells.B6).toBe(shown(sampleProject).cells.B6);
    expect(next.link!.pending).toEqual({ 'DB-GF1-Y1': { C: '16' } });
    expect(next.link!.added).toEqual([{ B: 'Store B' }]);
    expect([next.cells[`B${6 + N}`], next.cells[`I${6 + N}`], next.cells[`A${7 + N}`]]).toEqual(['Store B', 'own B', 'TOTAL']);
    expect(Object.values(next.cells)).not.toContain('own A');
  });
});
