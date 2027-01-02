import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { couplerLines, incomerInterlock, interlockGroups, interlockOfTie, interlockText, mainIncomerPoles } from '../model/interlocks';
import { tieInterlockText, updateTie } from '../model/sldEdit';
import { buildBom } from './bom';
import { couplerPositions, positionLoading } from './couplerPositions';

/** Made up: main boards of the given ratings side by side, a coupler between each two, one load of `kw` at pf 0.8 on each. */
const row = (kvas: number[], kws: number[], icuKa = 50): Project => ({
  ...sampleProject, busRisers: [], gridSources: [], rmus: [], drawingSet: undefined, standbyTxs: undefined, building: undefined, motorContribution: false,
  boards: kvas.map((kva, i) => ({ id: `M${i + 1}`, name: `Main ${i + 1}`, kind: 'MDB', sourceKva: kva, sourceImpedancePct: 5, ratedCurrentA: 1600, incomerDevice: 'ACB' } as Board)),
  feeders: kws.map((kw, i) => ({ id: `F${i + 1}`, boardId: `M${i + 1}`, name: 'Load', loadKw: kw, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 800, breakerIcuKa: icuKa, breakerType: 'MCCB' } as Feeder)),
  ties: kvas.slice(1).map((_, i) => ({ id: `BC-${i + 1}`, a: `M${i + 1}`, b: `M${i + 2}`, ratingA: 1600 }))
});

describe('interlock of incomers and couplers', () => {
  it('two transformers and a coupler: 2 of 3 closed, unless closed or set to none', () => {
    const p = row([1000, 1000], [400, 400]);
    expect(interlockGroups(p)).toEqual([{ id: 'A', boards: ['M1', 'M2'], ties: ['BC-1'], closed: 2, of: 3 }]);
    expect(interlockText(interlockOfTie(p, 'BC-1')!)).toBe('INTERLOCK A: 2 OF 3 CLOSED');
    expect(incomerInterlock(p, 'M2')).toBe('INTERLOCK A');
    expect(interlockGroups(updateTie(p, 'BC-1', { closed: true }))).toEqual([]);
    expect(interlockGroups(updateTie(p, 'BC-1', { interlock: false }))).toEqual([]);
    expect(tieInterlockText(updateTie(p, 'BC-1', { interlock: false }), 'BC-1')).toBe('A: 2 of 3 closed, with the incomers');
  });

  it('three in a row are one group; pairs apart are A and B; a standby transformer adds its breakers', () => {
    expect(interlockGroups(row([500, 500, 500], [100, 100, 100]))).toMatchObject([{ closed: 3, of: 5 }]);
    const four = row([500, 500, 500, 500], [100, 100, 100, 100]);
    const pairs = { ...four, ties: [four.ties![0], four.ties![2]] };
    expect(interlockGroups(pairs).map((g) => [g.id, g.boards])).toEqual([['A', ['M1', 'M2']], ['B', ['M3', 'M4']]]);
    // A coupler given last joins the two groups into one, each board once.
    expect(interlockGroups({ ...four, ties: [four.ties![0], four.ties![2], four.ties![1]] })).toMatchObject([{ closed: 4, of: 7 }]);
    const spare = { ...row([500, 500], [100, 100]), standbyTxs: [{ id: 'TX-S', boards: ['M1', 'M2'], sourceKva: 500, ratingA: 800 }] };
    expect(interlockGroups(spare)).toMatchObject([{ closed: 2, of: 5 }]);
  });

  it('a coupler to a board without a transformer has none', () => {
    const p = row([1000, 1000], [400, 400]);
    expect(interlockGroups({ ...p, boards: p.boards.map((b) => (b.id === 'M2' ? { ...b, sourceKva: undefined } : b)) })).toEqual([]);
  });

  it('poles: 4 unless every coupler of the board is 3-pole, in the drawings and the BOQ alike', () => {
    const p = row([1000, 1000], [400, 400]), three = updateTie(p, 'BC-1', { poles: 3 });
    expect([mainIncomerPoles(p, 'M1'), mainIncomerPoles(three, 'M1')]).toEqual(['4P', 'TP']);
    const lines = (q: Project) => buildBom(q).map((l) => l.description).filter((d) => /^(Bus coupler|Incomer)/.test(d));
    expect(lines(p)).toEqual(expect.arrayContaining([expect.stringMatching(/^Incomer ACB 1600 A 4P/), expect.stringMatching(/^Bus coupler ACB 1600 A 4P, normally open, interlocked with the incomers/)]));
    expect(lines(three)).toEqual(expect.arrayContaining([expect.stringMatching(/^Incomer ACB 1600 A TP/), expect.stringMatching(/^Bus coupler ACB 1600 A TP/)]));
    expect(lines(updateTie(p, 'BC-1', { interlock: false })).join()).not.toContain('interlocked');
    expect(updateTie(three, 'BC-1', { poles: 4, interlock: true })).toEqual(p); // the usual values leave no trace
  });

  it('the mark for a board on another sheet', () => {
    const p = row([1000, 1000], [400, 400]);
    expect(couplerLines(p, p.ties![0], 'M2', 'E-004')).toEqual(['TO M2 THROUGH BC-1', '1600 A 4P, N/O', 'INTERLOCK A: 2 OF 3 CLOSED', 'SHEET E-004']);
    expect(couplerLines(updateTie(p, 'BC-1', { closed: true }), { ...p.ties![0], closed: true }, 'M2')).toEqual(['TO M2 THROUGH BC-1', '1600 A 4P, N/C']);
  });
});

describe('positions the interlock allows', () => {
  const kva = (kw: number) => kw / 0.8;
  it('normal and each transformer out: loading, coupler current, worst position', () => {
    const [g] = couplerPositions(row([1000, 1000], [400, 300]));
    expect(g.positions.map((x) => [x.kind, x.text.replace(/\S+ out/, 'out')])).toEqual([['normal', 'Normal'], ['outage', 'out, BC-1 closed'], ['outage', 'out, BC-1 closed']]);
    const [normal, m1Out, m2Out] = g.positions;
    expect(normal.sources.map((s) => +s.demandKva.toFixed(1))).toEqual([kva(400), kva(300)]);
    expect(normal.coupler).toBeUndefined();
    // M1 out: M2 carries both, and the coupler M1's own load; the other way round, M2's.
    expect(m1Out.sources).toHaveLength(1);
    expect(m1Out.sources[0].boards).toEqual(['M2', 'M1']);
    expect(m1Out.sources[0].loadingPct).toBeCloseTo(87.5, 1);
    const volts = row([1], [1]).voltageV, amps = (kw: number) => (kva(kw) * 1000) / (Math.sqrt(3) * volts);
    expect(m1Out.coupler!.currentA!).toBeCloseTo(amps(400), 0);
    expect(m2Out.coupler!.currentA!).toBeCloseTo(amps(300), 0);
    expect(positionLoading(g.worstLoading)).toBeCloseTo(87.5, 1);
  });

  it('unequal transformers: the small one\'s board sees the large one\'s fault level when it is out', () => {
    const [g] = couplerPositions(row([500, 1500], [100, 200], 25));
    const [normal, smallOut] = g.positions;
    // 1500 kVA at 5 %: about 1500 / (√3 × 0.4 × 0.05) = 43 kA at c = 1; the small one a third of it.
    expect(normal.faultBoard).toBe('M2');
    expect(normal.short?.boardId).toBe('M2');
    expect(smallOut.faultKa).toBeGreaterThan(35);
    expect(smallOut.status).toBe('bad');
    // With breakers that suit each board in normal running, only the outage finds the one that does not.
    const p = row([500, 1500], [100, 200], 25), own = { ...p, feeders: p.feeders.map((f) => (f.id === 'F2' ? { ...f, breakerIcuKa: 65 } : f)) };
    const [x] = couplerPositions(own);
    expect(x.positions[0].short).toBeUndefined();
    expect(x.positions[1].short).toMatchObject({ boardId: 'M1', icuKa: 25 });
  });

  it('without an interlock, closed with both transformers in is checked too, and governs the fault level', () => {
    const p = row([1000, 1000], [400, 300]), [free] = couplerPositions(updateTie(p, 'BC-1', { interlock: false })), [locked] = couplerPositions(p);
    expect(locked.positions.some((x) => x.kind === 'parallel')).toBe(false);
    expect(free.interlock).toBeUndefined();
    expect(free.worstFault.kind).toBe('parallel');
    expect(free.worstFault.faultKa).toBeGreaterThan(1.8 * locked.worstFault.faultKa);
  });

  it('the middle one of three is taken over from either side; other couplers stay open', () => {
    const [g] = couplerPositions(row([1000, 1000, 1000], [400, 300, 200]));
    expect(g.positions.filter((x) => x.kind === 'outage').map((x) => [x.coupler!.id, x.sources.find((s) => s.boards.length === 2)!.boards])).toEqual([
      ['BC-1', ['M2', 'M1']], ['BC-1', ['M1', 'M2']], ['BC-2', ['M3', 'M2']], ['BC-2', ['M2', 'M3']]
    ]);
    for (const x of g.positions) expect(x.sources.reduce((a, s) => a + s.demandKva, 0)).toBeCloseTo(kva(900), 0);
  });

  it('normally closed: the shared load and the joined fault level in normal running', () => {
    const [g] = couplerPositions(updateTie(row([1000, 1000], [600, 200]), 'BC-1', { closed: true }));
    expect(g.positions[0].sources.map((s) => Math.round(s.demandKva))).toEqual([500, 500]);
    expect(g.positions[0].coupler!.currentA).toBeGreaterThan(0);
    expect(g.worstFault.text).toBe('Normal');
  });

  it('a standby transformer takes the board over at its own rating', () => {
    const [g] = couplerPositions({ ...row([1000, 1000], [400, 300]), standbyTxs: [{ id: 'TX-S', boards: ['M1'], sourceKva: 500, sourceImpedancePct: 4, ratingA: 800 }] });
    const s = g.positions.find((x) => x.text.endsWith('TX-S closed'))!;
    expect(s.sources[0]).toMatchObject({ tag: 'TX-S', kva: 500, boards: ['M1'] });
    expect(s.sources[0].loadingPct).toBeCloseTo(100, 0);
  });

  it('no couplers: nothing', () => expect(couplerPositions({ ...row([1000, 1000], [1, 1]), ties: [] })).toEqual([]));
});
