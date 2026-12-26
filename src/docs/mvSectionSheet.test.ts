import { describe, expect, it } from 'vitest';
import { newProject, type Board, type MvLoop, type Project, type Rmu } from '../types';
import { loopSummaries, removeMvLoop, updateMvLoop, updateMvSection } from '../model/mvLoops';
import { removeRmu } from '../model/mvGrow';
import { renamePanels } from '../model/renamePanels';
import { renameRmu } from '../model/rmuEdit';
import { applyMvLoopEdits, buildMvLoopSheet } from './mvLoopSheet';
import { buildMvRmuSheet } from './mvRmuSheet';
import { applyMvSectionEdits, buildMvSectionSheet } from './mvSectionSheet';

/** Three RMUs of one transformer each on one loop: 1000, 630 and 500 kVA of transformers, no load entered. */
const KVA = [1000, 630, 500];
const boards: Board[] = KVA.map((kva, i) => ({ id: `MDB-${i + 1}`, name: `MDB-${i + 1}`, kind: 'MDB', sourceKva: kva, sourceImpedancePct: 6, rmu: `RMU-${i + 1}` }));
const rmus: Rmu[] = KVA.map((_, i) => ({ name: `RMU-${i + 1}`, config: 'RRT', loopId: 'LOOP-1', ikKa: 25 }));
const loop: MvLoop = { id: 'LOOP-1', name: 'Ring A', networkType: 'closed-ring', cable: '3C × 240 mm² Cu XLPE 11 kV', ratedA: 400, lengthM: 2000 };
const base: Project = { ...newProject('S'), voltageV: 400, gridSources: [{ id: 'G1', name: 'Primary substation', kv: 11, faultKa: 20, xr: 10 }], boards, rmus, mvLoops: [loop] };

const withLoop = (p: Project, patch: Partial<MvLoop>): Project => updateMvLoop(p, 'LOOP-1', patch);
const sheet = (p: Project) => buildMvSectionSheet(p, 'LOOP-1')!;
const col = (p: Project, x: number) => sheet(p).data.map((r) => r[x]);
const edit = (p: Project, y: number, x: number, value: string) => applyMvSectionEdits(p, sheet(p), [{ y, x, value }]);
const set = (p: Project, y: number, x: number, value: string) => edit(p, y, x, value).project;
const loopRow = (p: Project) => { const s = buildMvLoopSheet(p); return { legs: s.data[0][12], status: s.data[0][15], severity: s.rows[0].type === 'loop' ? s.rows[0].loop.severity : '' }; };
const atRmu = (p: Project) => { const s = buildMvRmuSheet(p); return s.data.filter((_, y) => s.rows[y].type === 'rmu').map((r) => r[16]); };
const stored = (p: Project) => p.mvLoops![0].sections;
const [LENGTH, CABLE, RATED, R, X, CURRENT, WORST, PCT, STATUS] = [2, 3, 4, 5, 6, 7, 8, 9, 10];

describe('the sections grid', () => {
  it('lists the sections round the ring, everything untyped muted', () => {
    const s = sheet(base);
    expect(s.title).toBe('RING SECTIONS — Ring A (closed ring) · needs ring breakers and protection');
    expect(col(base, 1)).toEqual(['Primary substation (11 kV) – RMU-1', 'RMU-1 – RMU-2', 'RMU-2 – RMU-3', 'RMU-3 – Primary substation (11 kV)']);
    expect(col(base, LENGTH)).toEqual(['500', '500', '500', '500']);
    expect(s.data[0].slice(CABLE, CURRENT)).toEqual(['240 mm² Cu', '400', '0.0754', '0.087']);
    expect(col(base, STATUS)).toEqual(['✓', '✓', '✓', '✓']);
    expect(s.styles.C1).toContain('#9aa6b8');
    expect(s.cols[CABLE].source!.slice(0, 2)).toEqual(['240 mm² Cu (loop cable)', '95 mm² Cu']);
    expect(s.cols[CABLE].source).toHaveLength(13);
    expect(s.totals!.slice(0, 4)).toEqual(['TOTAL · 4 sections', '', '2,000', "0 m typed + 4 blank × 500 m = 2,000 m, against the loop's LENGTH m 2,000"]);
    expect(loopRow(base)).toMatchObject({ status: 'needs ring breakers and protection', severity: 'note' });
    expect(loopRow(base).legs).toMatch(/^\d+\.\d \/ \d+\.\d$/);
    expect(atRmu(base).every((v) => Number(v) > 10 && Number(v) < 20)).toBe(true);
    // Showing it writes nothing.
    expect(stored(base)).toBeUndefined();
  });

  it('keeps what is typed, and gives the default back for a blank', () => {
    let p = set(base, 0, LENGTH, '800 m');
    expect(stored(p)).toEqual([{ from: '', to: 'RMU-1', lengthM: 800 }]);
    expect(col(p, LENGTH)).toEqual(['800', '400', '400', '400']);
    p = set(p, 0, LENGTH, '');
    expect(stored(p)).toBeUndefined();
    expect(p.mvLoops![0]).toEqual(loop);
  });

  it('takes a paste of several cells as one change', () => {
    const r = applyMvSectionEdits(base, sheet(base), [
      { y: 1, x: LENGTH, value: '1,200' }, { y: 1, x: CABLE, value: '150 mm² Al' }, { y: 1, x: RATED, value: '240' }, { y: 1, x: R, value: '0.21' }, { y: 1, x: X, value: '0,1' }
    ]);
    expect(r.rejected).toEqual([]);
    expect(stored(r.project)).toEqual([{ from: 'RMU-1', to: 'RMU-2', lengthM: 1200, csaMm2: 150, metal: 'al', ratedA: 240, rOhmPerKm: 0.21, xOhmPerKm: 0.1 }]);
  });

  it('reads a decimal comma in R and X', () => {
    expect(stored(set(set(base, 0, R, '0,125'), 0, X, '0,087 Ω/km'))![0]).toMatchObject({ rOhmPerKm: 0.125, xOhmPerKm: 0.087 });
  });

  it('makes no change, and no undo step, for the value already there or a blank over a default', () => {
    for (const [x, v] of [[LENGTH, ''], [CABLE, '240 mm² Cu (loop cable)'], [CABLE, '—'], [RATED, ''], [R, '']] as const) expect(edit(base, 0, x, v).project).toBe(base);
    const p = set(base, 0, RATED, '300');
    expect(edit(p, 0, RATED, '300').project).toBe(p);
    expect(updateMvSection(p, 'LOOP-1', '', 'RMU-1', { ratedA: 300 })).toBe(p);
    expect(updateMvSection(p, 'LOOP-1', 'RMU-9', 'RMU-1', { ratedA: 300 })).toBe(p);
    // A default may be typed, to hold it.
    expect(stored(set(base, 0, LENGTH, '500'))).toEqual([{ from: '', to: 'RMU-1', lengthM: 500 }]);
  });

  it('refuses what cannot be', () => {
    for (const [x, v, why] of [[LENGTH, '-1', '0 or more'], [LENGTH, 'ten', '0 or more'], [RATED, '0', 'more than 0'], [R, '-0.1', 'more than 0'], [X, 'x', 'more than 0'], [CABLE, '630 mm² Cu', 'Cu or Al']] as const) {
      const r = edit(base, 0, x, v);
      expect(r.project).toBe(base);
      expect(r.rejected[0]).toContain(why);
    }
    expect(stored(set(base, 0, LENGTH, '0'))![0].lengthM).toBe(0);
  });

  it('clears typed R and X when another cable is chosen', () => {
    let p = set(set(base, 0, R, '0.2'), 0, X, '0.1');
    p = set(p, 0, CABLE, '185 mm² Cu');
    expect(stored(p)).toEqual([{ from: '', to: 'RMU-1', csaMm2: 185, metal: 'cu' }]);
    p = set(set(p, 0, R, '0.2'), 0, CABLE, '240 mm² Cu (loop cable)');
    expect(stored(p)).toBeUndefined();
  });

  it('has nothing for a loop with nothing on it, or no loop', () => {
    expect(buildMvSectionSheet({ ...base, rmus: [], boards: [] }, 'LOOP-1')).toBeUndefined();
    expect(buildMvSectionSheet(base, undefined)).toBeUndefined();
  });
});

describe('the states', () => {
  it('near and over rating: on the section and the loop', () => {
    const near = set(set(base, 1, CABLE, '95 mm² Cu'), 1, RATED, '70');
    expect(col(near, STATUS)[1]).toBe('near rating');
    expect(loopRow(near)).toMatchObject({ status: 'section 2 near rating', severity: 'warn' });
    const over = set(near, 1, RATED, '50');
    expect(col(over, STATUS)[1]).toBe('over rating');
    expect(loopRow(over)).toMatchObject({ status: 'section 2 over rating', severity: 'bad' });
    // The RING A column keeps the loop's own RATED A.
    expect(buildMvRmuSheet(over).data[1][17]).toMatch(/\/ 400$/);
  });

  it('another cable and no rating: amber on the section and the loop, no %', () => {
    const p = set(base, 2, CABLE, '150 mm² Cu');
    expect([col(p, RATED)[2], col(p, PCT)[2], col(p, STATUS)[2]]).toEqual(['', '—', 'rating missing']);
    expect(col(p, CURRENT)[2]).not.toBe('—');
    expect(sheet(p).rows[2].severity).toBe('warn');
    expect(loopRow(p)).toMatchObject({ status: 'section 3 rating missing', severity: 'warn' });
  });

  it('a loop with no RATED A and nothing typed keeps its status', () => {
    const p = withLoop(base, { ratedA: undefined });
    expect(col(p, STATUS)[0]).toBe('rating missing');
    expect(loopRow(p).status).toBe('needs ring breakers and protection');
    expect(loopRow(set(p, 0, LENGTH, '500')).status).toBe('section 1 rating missing');
  });

  it('a loop cable that is not clear: choose the size, nothing calculated', () => {
    const p = withLoop(base, { cable: '2 × 3C × 240' });
    expect(col(p, STATUS)).toEqual(Array(4).fill('choose the cable size'));
    expect(col(p, CURRENT)).toEqual(Array(4).fill('—'));
    expect(sheet(p).cols[CABLE].source![0]).toBe('');
    expect(loopRow(p).legs).toBe('not calculated');
    expect(atRmu(p)).toEqual(['—', '—', '—']);
  });

  it('no lengths: the sections say so, the loop keeps the protection note', () => {
    const p = withLoop(base, { lengthM: undefined });
    expect(col(p, STATUS)).toEqual(Array(4).fill('ring lengths missing'));
    expect(loopRow(p)).toEqual({ legs: 'not calculated', status: 'needs ring breakers and protection', severity: 'note' });
    expect(atRmu(p)).toEqual(['—', '—', '—']);
  });

  it('nothing left for the blank sections is an error', () => {
    const p = set(base, 0, LENGTH, '2000');
    expect(col(p, STATUS)[1]).toBe('no length left for blank sections');
    expect(loopRow(p)).toMatchObject({ legs: 'not calculated', status: 'no length left for blank sections', severity: 'bad' });
    expect(sheet(p).totals![3]).toBe('2,000 m typed + 3 blank, loop LENGTH m 2,000');
  });

  it('all typed and not LENGTH m: the sections win, with a warning', () => {
    let p = base;
    for (let y = 0; y < 4; y++) p = set(p, y, LENGTH, '550');
    expect(sheet(p).totals!.slice(2, 4)).toEqual(['2,200', '2,200 m typed, loop LENGTH m 2,000']);
    expect(loopRow(p)).toMatchObject({ status: 'sections differ from LENGTH m', severity: 'warn' });
    expect(loopRow(p).legs).not.toBe('not calculated');
  });

  it('a normally open point left on a closed ring: no currents or fault levels', () => {
    const p = { ...base, rmus: rmus.map((r) => (r.name === 'RMU-2' ? { ...r, normallyOpen: 'R2' as const } : r)) };
    expect(loopRow(p)).toMatchObject({ legs: 'not calculated', status: 'N/O set on closed ring' });
    expect(col(p, CURRENT)).toEqual(Array(4).fill('—'));
    expect(atRmu(p)).toEqual(['—', '—', '—']);
  });

  it('a transformer with no RMU is a point on the ring, by its tag, and its load is counted', () => {
    const extra: Board = { id: 'MDB-9', name: 'MDB-9', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, substation: 'SS-1' };
    const p: Project = { ...base, boards: [...boards.map((b, i) => (i ? b : { ...b, substation: 'SS-1' })), extra] };
    expect(col(p, 1)).toContain('RMU-1 – TX-4');
    const y = sheet(p).rows.findIndex((r) => r.to === 'tx:MDB-9');
    const typedIn = set(p, y, LENGTH, '100');
    expect(stored(typedIn)).toEqual([{ from: 'RMU-1', to: 'tx:MDB-9', lengthM: 100 }]);
    expect(stored(renamePanels(typedIn, [{ from: 'MDB-9', to: 'MDB-20' }]))![0].to).toBe('tx:MDB-20');
    expect(atRmu(p)).toHaveLength(3);
  });

  it('loops not fed from the grid have no kA AT RMU', () => {
    const p = withLoop(base, { feedKind: 'transformer', txBoardId: 'MDB-1' });
    expect(atRmu(p)).toEqual(['—', '—', '—']);
    expect(col(p, CURRENT)).not.toContain('—');
    expect(atRmu(withLoop(base, { feedKind: 'mv-switchboard' }))).not.toContain('—');
  });

  it('open ring and radial: kA AT RMU, and their own columns', () => {
    const open: Project = { ...withLoop(base, { networkType: undefined }), rmus: rmus.map((r) => (r.name === 'RMU-2' ? { ...r, normallyOpen: 'R2' as const } : r)) };
    expect(sheet(open).title).toBe('RING SECTIONS — Ring A (open ring)');
    expect(col(open, STATUS)).toEqual(['✓', '✓', 'N/O', '✓']);
    expect(col(open, CURRENT)[2]).toBe('0.0');
    expect(atRmu(open)).not.toContain('—');
    const radial = withLoop(base, { networkType: 'radial' });
    expect(sheet(radial).title).toBe('FEEDER SECTIONS — Ring A (radial)');
    expect(sheet(radial).groups[0].title).toBe('FEEDER');
    expect(col(radial, WORST)).toEqual(Array(3).fill('no back-feed'));
    expect(atRmu(radial)).not.toContain('—');
  });
});

describe('RMUs and loops renamed, removed and moved', () => {
  const typed = set(set(base, 1, LENGTH, '300'), 2, LENGTH, '700');
  const rename = (p: Project, a: string, b: string) => renameRmu(p, a, b).project;

  it('a renamed RMU keeps its sections', () => {
    const p = rename(typed, 'RMU-2', 'RMU-B');
    expect(stored(p)!.map((s) => [s.from, s.to])).toEqual([['RMU-1', 'RMU-B'], ['RMU-B', 'RMU-3']]);
    expect(col(p, LENGTH)).toEqual(['500', '300', '700', '500']);
  });

  it('a removed RMU leaves its pairs unused until the next section edit drops them', () => {
    const spare: Project = { ...typed, boards: boards.filter((b) => b.rmu !== 'RMU-2') };
    const p = removeRmu(spare, 'RMU-2').project;
    expect(stored(p)).toHaveLength(2);
    expect(col(p, LENGTH)).toEqual(['666.7', '666.7', '666.7']);
    expect(stored(set(p, 0, LENGTH, '100'))).toEqual([{ from: '', to: 'RMU-1', lengthM: 100 }]);
  });

  it('a pair met the other way round keeps its cable', () => {
    const p: Project = { ...base, mvLoops: [{ ...loop, sections: [{ from: 'RMU-2', to: 'RMU-1', lengthM: 250 }] }] };
    expect(col(p, LENGTH)[1]).toBe('250');
    expect(stored(set(p, 1, RATED, '300'))).toEqual([{ from: 'RMU-1', to: 'RMU-2', lengthM: 250, ratedA: 300 }]);
  });

  it('a removed loop takes its sections with it', () => {
    expect(removeMvLoop(typed, 'LOOP-1').mvLoops).toBeUndefined();
  });

  it('points come in ring order', () => {
    expect(loopSummaries(base)[0].points).toEqual(['RMU-1', 'RMU-2', 'RMU-3']);
  });
});

/** Four transformers of 1000 kVA on an open ring, normally open in the middle: 210 A on an end section with the other out. */
const four: Project = {
  ...base,
  boards: [1, 2, 3, 4].map((i): Board => ({ id: `MDB-${i}`, name: `MDB-${i}`, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, rmu: `RMU-${i}` })),
  rmus: [1, 2, 3, 4].map((i): Rmu => ({ name: `RMU-${i}`, config: 'RRT', loopId: 'LOOP-1', ...(i === 3 ? { normallyOpen: 'R1' as const } : {}) })),
  mvLoops: [{ ...loop, networkType: undefined }]
};

describe('a missing rating does not hide the loop\'s own check', () => {
  it('keeps the one leg out error while any section has no rating, the worst status on the loop', () => {
    let p = withLoop(four, { ratedA: 150, cable: '3C × 240 mm² Cu' });
    for (let y = 0; y < 5; y++) p = set(p, y, CABLE, '300 mm² Cu');
    expect(col(p, STATUS)).toContain('rating missing');
    expect(loopRow(p)).toMatchObject({ status: 'one leg out over cable', severity: 'bad' });
    // One section rated and the others not: still the loop's own check.
    expect(loopRow(set(p, 0, RATED, '400'))).toMatchObject({ status: 'one leg out over cable', severity: 'bad' });
    for (let y = 0; y < 5; y++) p = set(p, y, RATED, '400');
    expect(loopRow(p)).toMatchObject({ status: '✓', severity: 'ok' });
  });
});

describe('a typed rating is checked even when the ring cannot be worked out', () => {
  const cases: [string, Partial<MvLoop>][] = [['an unclear loop cable', { cable: 'XLPE' }], ['no LENGTH m', { lengthM: undefined }]];
  for (const [what, patch] of cases) {
    for (const networkType of [undefined, 'radial', 'closed-ring'] as const) {
      it(`${networkType ?? 'open ring'}, ${what}`, () => {
        const start = withLoop(networkType === 'closed-ring' ? { ...four, rmus: four.rmus!.map(({ normallyOpen: _n, ...r }) => r) } : { ...four, rmus: networkType ? four.rmus!.map(({ normallyOpen: _n, ...r }) => r) : four.rmus }, { networkType, ...patch });
        const p = set(start, 0, RATED, '150');
        expect([col(p, STATUS)[0], col(p, PCT)[0] === '—']).toEqual(['over rating', false]);
        expect(col(p, networkType === 'radial' ? CURRENT : WORST)[0]).not.toBe('—');
        if (networkType !== 'closed-ring') expect(col(p, CURRENT)[0]).not.toBe('—');
        expect(loopRow(p)).toMatchObject({ status: 'section 1 over rating', severity: 'bad' });
      });
    }
  }
});

describe('a ring with one RMU', () => {
  const one: Project = { ...base, boards: [boards[0]], rmus: [rmus[0]] };
  it('takes an edit of its second section', () => {
    let p = set(one, 0, LENGTH, '100');
    p = set(p, 1, LENGTH, '900');
    expect(stored(p)).toEqual([{ from: '', to: 'RMU-1', lengthM: 100 }, { from: 'RMU-1', to: '', lengthM: 900 }]);
    p = set(one, 0, CABLE, '150 mm² Cu');
    // The same cable as section 1, and back to the loop's cable: neither is read off section 1.
    p = set(p, 1, CABLE, '150 mm² Cu');
    expect(stored(p)![1]).toEqual({ from: 'RMU-1', to: '', csaMm2: 150, metal: 'cu' });
    expect(stored(set(p, 1, CABLE, '240 mm² Cu (loop cable)'))).toEqual([{ from: '', to: 'RMU-1', csaMm2: 150, metal: 'cu' }]);
  });
});

describe('a new cable clears what was typed for the old one', () => {
  const typed = set(set(set(base, 0, RATED, '300'), 0, R, '0.2'), 0, X, '0.1');
  it('clears RATED A, R and X, and says so', () => {
    const r = edit(typed, 0, CABLE, '185 mm² Cu');
    expect(stored(r.project)).toEqual([{ from: '', to: 'RMU-1', csaMm2: 185, metal: 'cu' }]);
    expect(r.messages[r.messages.length - 1]).toBe('section 1: RATED A, R, X cleared for the new cable (undo with ⌘Z)');
    const back = edit(set(r.project, 0, RATED, '340'), 0, CABLE, '240 mm² Cu (loop cable)');
    expect(stored(back.project)).toBeUndefined();
    expect(back.messages[back.messages.length - 1]).toContain('RATED A cleared');
  });
  it('keeps the cells pasted after CABLE, even when equal to the old value', () => {
    const r = applyMvSectionEdits(typed, sheet(typed), [{ y: 0, x: CABLE, value: '120 mm² Cu' }, { y: 0, x: RATED, value: '300' }, { y: 0, x: R, value: '0.2' }]);
    expect(stored(r.project)).toEqual([{ from: '', to: 'RMU-1', csaMm2: 120, metal: 'cu', ratedA: 300, rOhmPerKm: 0.2 }]);
    expect(r.messages[r.messages.length - 1]).toBe('section 1: X cleared for the new cable (undo with ⌘Z)');
  });
  it('the loop\'s CABLE, for the sections that use it', () => {
    const p = set(set(set(typed, 1, CABLE, '150 mm² Cu'), 1, RATED, '280'), 2, LENGTH, '300');
    const loops = buildMvLoopSheet(p);
    const r = applyMvLoopEdits(p, loops, [{ y: 0, x: 5, value: '3C × 185 mm² Cu' }]);
    expect(stored(r.project)).toEqual([{ from: 'RMU-1', to: 'RMU-2', csaMm2: 150, metal: 'cu', ratedA: 280 }, { from: 'RMU-2', to: 'RMU-3', lengthM: 300 }]);
    expect(r.project.mvLoops![0].ratedA).toBe(400);
    expect(r.messages[r.messages.length - 1]).toContain('RATED A, R and X typed on sections with the loop cable cleared');
    // The same cable written another way keeps them.
    expect(stored(applyMvLoopEdits(p, loops, [{ y: 0, x: 5, value: '240 mm² Cu' }]).project)![0].ratedA).toBe(300);
  });
});

describe('numbers', () => {
  it('are digits only', () => {
    for (const x of [LENGTH, RATED, R]) for (const v of ['0x10', '1e3', 'Infinity']) expect(edit(base, 0, x, v).rejected, v).toHaveLength(1);
    const loops = buildMvLoopSheet(base);
    for (const x of [4, 6, 7]) expect(applyMvLoopEdits(base, loops, [{ y: 0, x, value: '0x10' }]).rejected).toHaveLength(1);
  });
});

describe('a new name does not bring back a removed RMU\'s cable', () => {
  const typed = set(set(base, 1, LENGTH, '300'), 3, LENGTH, '700');
  const gone = removeRmu({ ...typed, boards: boards.filter((b) => b.rmu !== 'RMU-2') }, 'RMU-2').project;
  it('RMU renamed to the removed name', () => {
    const p = renameRmu(gone, 'RMU-1', 'RMU-2').project;
    expect(stored(p)!.map((s) => [s.from, s.to])).toEqual([['RMU-3', '']]);
  });
  it('board renamed to a removed board\'s tag, and a swap', () => {
    const tx: Project = { ...base, mvLoops: [{ ...loop, sections: [{ from: 'tx:MDB-9', to: 'tx:MDB-1', lengthM: 1 }, { from: 'RMU-1', to: 'tx:MDB-9', lengthM: 2 }] }] };
    expect(stored(renamePanels(tx, [{ from: 'MDB-1', to: 'MDB-9' }]))).toEqual([]);
    const swap = stored(renamePanels(tx, [{ from: 'MDB-1', to: 'MDB-2' }, { from: 'MDB-2', to: 'MDB-1' }]))!;
    expect(swap[0]).toMatchObject({ from: 'tx:MDB-9', to: 'tx:MDB-2' });
  });
});

describe('the loop and the section it names say the same', () => {
  const unclear = { cable: 'XLPE', lengthM: undefined };
  it('rating missing shows on the section ahead of what else is missing', () => {
    let p = withLoop(base, { ...unclear, ratedA: 600 });
    p = set(set(p, 0, RATED, '450'), 1, CABLE, '185 mm² Cu');
    expect(loopRow(p).status).toBe('section 2 rating missing');
    expect(col(p, STATUS)[1]).toBe('rating missing');
    expect(sheet(p).rows[1].severity).toBe('warn');
  });
  for (const networkType of ['closed-ring', 'radial', undefined] as const) {
    it(`${networkType ?? 'open ring'}: a chosen cable, no rating anywhere and an unclear loop cable`, () => {
      const start = networkType ? base : { ...base, rmus: rmus.map((r) => (r.name === 'RMU-2' ? { ...r, normallyOpen: 'R2' as const } : r)) };
      const p = set(withLoop(start, { networkType, cable: 'XLPE', ratedA: undefined }), 0, CABLE, '185 mm² Cu');
      expect(loopRow(p)).toMatchObject({ status: 'section 1 rating missing', severity: 'warn' });
      expect(col(p, STATUS)[0]).toBe('rating missing');
    });
  }
});

describe('the loop\'s own check covers only the sections not compared', () => {
  const feeder = withLoop(four, { networkType: 'radial', ratedA: 400, cable: 'XLPE' });
  const open4: Project = { ...feeder, rmus: four.rmus!.map(({ normallyOpen: _n, ...r }) => r) };
  it('a radial whose heavy section has its own rating: no error from the loop rating', () => {
    const tight = withLoop(open4, { ratedA: 200 });
    expect(loopRow(tight)).toMatchObject({ status: 'feeder over cable', severity: 'bad' });
    // Section 1 carries 210 A and has its own rating; the others carry 157 A at most.
    const p = set(tight, 0, RATED, '700');
    expect(Number(col(p, CURRENT)[0])).toBeGreaterThan(200);
    expect(loopRow(p)).toMatchObject({ status: '✓', severity: 'ok' });
    // The unrated sections over the loop's rating still fail.
    expect(loopRow(set(withLoop(open4, { ratedA: 100 }), 0, RATED, '700'))).toMatchObject({ status: 'feeder over cable', severity: 'bad' });
  });
  it('with nothing stored, the full current as before', () => {
    expect(loopSummaries(withLoop(open4, { ratedA: 180 }))[0].checks.find((c) => c.code === 'feeder-load')!.text).toBe('Feeder current 209.9 A (116.6 % of 180 A)');
  });
});
