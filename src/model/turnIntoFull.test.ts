import { describe, expect, it } from 'vitest';
import { scReferenceSample } from './scReferenceSample';
import { removeInlineTx } from '../calc/scFromSld';
import { applyTurnIntoFull, faultDutyRows, fittingBreaker, icmOfIcu, suggestBreakers, switchgearTodos, turnIntoFullPreview } from './turnIntoFull';
import { isShortCircuit } from './shortCircuitMode';
import { icuSteps } from '../calc/sizing';
import type { Project } from '../types';

// The reference drawing: Source 500 MVA, RMU-1, TX-1 1000 kVA 5 %, GEN-1 800 kVA in parallel, MDB-1 -> SMDB-1 -> MCC-1 / DB-IT.
// `two` has no in-line transformer (one voltage level), so the board-by-board study gives each branch of the busbar.
const two = (): Project => removeInlineTx(removeInlineTx(scReferenceSample(), 'INC-MCC-1'), 'INC-DB-IT');
const rowOf = (rows: ReturnType<typeof faultDutyRows>, item: string) => rows.find((r) => r.item === item)!;

describe('turnIntoFullPreview', () => {
  it('says what stays, which tabs come back and counts the to-dos', () => {
    const p = two(), v = turnIntoFullPreview(p);
    expect(v.kept.join(' | ')).toContain('MDB-1, SMDB-1, MCC-1, DB-IT and their voltages');
    expect(v.kept.join(' | ')).toContain('INC-SMDB-1, INC-MCC-1, INC-DB-IT: type, size, length, runs');
    expect(v.kept.join(' | ')).toContain('F1–F4 and the fault report');
    expect(v.comesBack.tabs).toEqual(['Load schedule', 'Design CAD', 'Sheets', 'Specification', 'Stages', 'Documents', 'BOM / Cost', 'Standards']);
    expect(v.todo).toEqual({ outgoing: 3, incomers: 4, busbars: 4, boardsWithoutLoads: 4 });
  });

  it('does not count what is already entered', () => {
    const p = two();
    const done: Project = {
      ...p,
      feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, breakerIcmKa: 90 } : f)),
      boards: p.boards.map((b) => (b.id === 'MDB-1' ? { ...b, incomerBreaker: { icuKa: 50, icmKa: 105 }, busbarIcwKa: 50 } : b.id === 'SMDB-1' ? { ...b, incomerBreaker: { icwKa: 25 } } : b))
    };
    expect(turnIntoFullPreview(done).todo).toMatchObject({ outgoing: 2, incomers: 2, busbars: 3 });
  });
});

describe('faultDutyRows', () => {
  it('lists each incomer and each board-feeding cable in drawing order', () => {
    expect(faultDutyRows(two()).map((r) => r.item)).toEqual(['MDB-1 incomer', 'INC-SMDB-1 outgoing', 'SMDB-1 incomer', 'INC-MCC-1 outgoing', 'MCC-1 incomer', 'INC-DB-IT outgoing', 'DB-IT incomer']);
  });

  it('an isolator has no Icu: it is checked on Icm and Icw at its own board', () => {
    const rows = faultDutyRows(two()), iso = rowOf(rows, 'SMDB-1 incomer');
    expect(iso.kind).toBe('Isolator');
    expect(iso.icuKa).toBeUndefined();
    expect(iso.icmKa!).toBeGreaterThan(iso.icwKa!);
    // the cable breaker on the same busbar sees the same fault as a breaker: Icu = Ik″, Icm = ip
    const out = rowOf(rows, 'INC-MCC-1 outgoing');
    expect(out.icuKa).toBeCloseTo(iso.icwKa!, 6);
    expect(out.icmKa).toBeCloseTo(iso.icmKa!, 6);
  });

  it('an outgoing breaker meets the fault of the busbar it leaves', () => {
    const rows = faultDutyRows(two());
    expect(rowOf(rows, 'INC-SMDB-1 outgoing').icuKa!).toBeGreaterThan(rowOf(rows, 'SMDB-1 incomer').icwKa!);
  });

  it('D4: a first-board incomer with a generator in parallel carries less than the busbar total', () => {
    const rows = faultDutyRows(two()), inc = rowOf(rows, 'MDB-1 incomer');
    expect(inc.kind).toBe('ACB');
    expect(inc.busbarTotalKa!).toBeGreaterThan(inc.icuKa!);
    expect(inc.icmKa!).toBeLessThan(rowOf(rows, 'INC-SMDB-1 outgoing').icmKa!);
    // the outgoing cable breaker on the busbar still meets the whole busbar fault
    expect(rowOf(rows, 'INC-SMDB-1 outgoing').icuKa).toBeCloseTo(inc.busbarTotalKa!, 6);
  });

  it('without other sources the incomer carries the busbar total', () => {
    const p = two(), alone: Project = { ...p, boards: p.boards.map((b) => { const { standby: _s, ...rest } = b; return rest; }) };
    const inc = rowOf(faultDutyRows(alone), 'MDB-1 incomer');
    expect(inc.busbarTotalKa).toBeUndefined();
    expect(inc.icuKa!).toBeGreaterThan(0);
  });

  it('reads a drawing with an in-line transformer from the sketch solver', () => {
    const rows = faultDutyRows(scReferenceSample());
    expect(rowOf(rows, 'MCC-1 incomer').icwKa!).toBeLessThan(rowOf(rows, 'SMDB-1 incomer').icwKa!);
  });
});

describe('suggestBreakers', () => {
  it('picks the smallest database entry that meets Icu and Icm and marks it suggested', () => {
    expect(icmOfIcu(10)).toBeCloseTo(17, 6);
    expect(fittingBreaker(21.9, 38.8)).toEqual({ icuKa: 25, icmKa: 52.5 });
    // 36 kA fits the Icu but the peak is higher than the 36 kA step makes: the next step is taken
    expect(fittingBreaker(30, 80)).toEqual({ icuKa: 50, icmKa: 105 });
    expect(fittingBreaker(500, 1000)).toBeUndefined();
    const p = two(), rows = faultDutyRows(p), next = suggestBreakers(p, rows);
    const f = next.feeders.find((x) => x.id === 'INC-SMDB-1')!, duty = rowOf(rows, 'INC-SMDB-1 outgoing');
    expect(f.breakerSuggested).toBe(true);
    expect(icuSteps()).toContain(f.breakerIcuKa);
    expect(f.breakerIcuKa).toBeGreaterThanOrEqual(duty.icuKa!);
    expect(f.breakerIcmKa!).toBeGreaterThanOrEqual(duty.icmKa!);
    expect(f.breakerRatingA).toBe(p.feeders.find((x) => x.id === 'INC-SMDB-1')!.breakerRatingA); // ratings in A stay as they were
    const b = next.boards.find((x) => x.id === 'MDB-1')!;
    expect(b.incomerBreaker).toMatchObject({ suggested: true });
    expect(b.incomerBreaker!.icuKa!).toBeGreaterThanOrEqual(rowOf(rows, 'MDB-1 incomer').icuKa!);
    expect(next.boards.find((x) => x.id === 'SMDB-1')!.incomerBreaker).toBeUndefined(); // an isolator gets no Icu
  });

  it('keeps what is typed', () => {
    const p = two();
    const typed: Project = {
      ...p,
      feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, breakerIcuKa: 10, breakerIcmKa: 17 } : f)),
      boards: p.boards.map((b) => (b.id === 'MDB-1' ? { ...b, incomerBreaker: { icuKa: 12 } } : b))
    };
    const next = suggestBreakers(typed);
    expect(next.feeders.find((f) => f.id === 'INC-SMDB-1')).toMatchObject({ breakerIcuKa: 10, breakerIcmKa: 17 });
    expect(next.feeders.find((f) => f.id === 'INC-SMDB-1')!.breakerSuggested).toBeUndefined();
    expect(next.boards.find((b) => b.id === 'MDB-1')!.incomerBreaker).toEqual({ icuKa: 12 });
  });
});

describe('applyTurnIntoFull', () => {
  it('clears the purpose; the suggestion only when asked', () => {
    const p = two();
    const plain = applyTurnIntoFull(p, false), withSug = applyTurnIntoFull(p, true);
    expect(isShortCircuit(plain)).toBe(false);
    expect(plain.feeders.map(({ breakerToChoose: _t, ...f }) => f)).toEqual(p.feeders);
    expect(isShortCircuit(withSug)).toBe(false);
    expect(withSug.feeders.some((f) => f.breakerSuggested)).toBe(true);
  });
});

describe('switchgearTodos', () => {
  const full = () => applyTurnIntoFull(two(), false);

  it('a study project has none; a full project lists every blank device with its duty', () => {
    expect(switchgearTodos(two())).toEqual([]);
    const t = switchgearTodos(full());
    expect(t.map((x) => x.item)).toEqual(['MDB-1 incomer', 'INC-SMDB-1 outgoing', 'SMDB-1 incomer', 'INC-MCC-1 outgoing', 'MCC-1 incomer', 'INC-DB-IT outgoing', 'DB-IT incomer']);
    const out = t.find((x) => x.item === 'INC-SMDB-1 outgoing')!;
    expect(out).toMatchObject({ part: 'outgoing', boardId: 'MDB-1', feederId: 'INC-SMDB-1', suggested: false });
    expect(out.needs).toMatch(/^MCCB · Icu ≥ \d+\.\d kA · Icm ≥ \d+\.\d kA$/);
    expect(t.find((x) => x.item === 'SMDB-1 incomer')!.needs).toMatch(/^Isolator · Icw ≥ \d+\.\d kA · Icm ≥ \d+\.\d kA$/);
  });

  it('a full project without fault marks has none', () => {
    expect(switchgearTodos({ ...full(), faultPoints: [] })).toEqual([]);
  });

  it('a device with its rating typed is not listed', () => {
    const p = full();
    const done: Project = { ...p, feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, breakerIcmKa: 90 } : f)) };
    expect(switchgearTodos(done).map((x) => x.item)).not.toContain('INC-SMDB-1 outgoing');
    expect(switchgearTodos(done)).toHaveLength(6);
  });

  it('typing the rating or the Icu is choosing the breaker: no Icm needed', () => {
    const p = full();
    for (const patch of [{ breakerRatingA: 63.5 }, { breakerIcuKa: 26.5 }]) {
      const done: Project = { ...p, feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, ...patch } : f)) };
      expect(switchgearTodos(done).map((x) => x.item)).not.toContain('INC-SMDB-1 outgoing');
    }
  });

  it('an ordinary design with fault marks is not asked for an Icm', () => {
    const { purpose: _p, ...plain } = two();
    expect(plain.faultPoints?.length).toBeGreaterThan(0);
    expect(switchgearTodos(plain)).toEqual([]);
  });

  it('a suggested breaker stays listed, marked suggested, until it is accepted', () => {
    const p = applyTurnIntoFull(two(), true);
    const t = switchgearTodos(p);
    expect(t.find((x) => x.item === 'INC-SMDB-1 outgoing')).toMatchObject({ suggested: true });
    const accepted: Project = { ...p, feeders: p.feeders.map((f) => (f.id === 'INC-SMDB-1' ? { ...f, breakerSuggested: undefined } : f)) };
    expect(switchgearTodos(accepted).map((x) => x.item)).not.toContain('INC-SMDB-1 outgoing');
  });
});
