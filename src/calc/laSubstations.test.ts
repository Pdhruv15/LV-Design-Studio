import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, withRedundancy, withSsStage, type LaSsStage, type LoadAssessment } from './loadAssessment';
import { sharesOf, spreadUnits, ssStage, ssStageTsv } from './laSubstations';
import { laTxText, loadAssessmentBasis } from '../docs/designBasis';
import type { LaGroup } from './loadGroups';

const row = (id: string, kw: number, essentialPct = 0) => ({ id, label: id, kw, essentialPct });
const groups: LaGroup[] = [
  { id: 'v', name: 'Villas', kind: 'units', pf: 1, uf: 1, df: 1, types: [{ id: 't', label: 't', qty: 10, rows: [row('villa', 300)] }] },
  { id: 'p', name: 'Plant', kind: 'services', pf: 1, uf: 1, df: 1, types: [{ id: 's', label: 's', qty: 1, rows: [row('chiller', 1500), row('pump', 500, 100)] }] }
];
/** 5,000 kVA diversified; 4 duty units of 1,600 kVA at 80 % unless told otherwise. */
const site = (ss?: LaSsStage, duty = 4, supply: Partial<LoadAssessment['supply']> = {}): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return { ...a, groups, supply: { ...a.supply, coincidence: 1, sparePct: 0, maxLoadingPct: 80, maxTxKva: 2000, voltage: 400, sizeList: 'market', txSizes: undefined, redundancy: 'N', ...supply }, txStage: { duty }, ssStage: ss };
};
const run = (a: LoadAssessment) => ssStage(a, assess(a));

describe('ssStage options', () => {
  it('spreads the duty units, larger rooms first', () => {
    expect(spreadUnits(4, 1)).toEqual([4]);
    expect(spreadUnits(5, 2)).toEqual([3, 2]);
    expect(spreadUnits(5, 3)).toEqual([2, 2, 1]);
  });
  it('checks the room and the board rating, and suggests the fewest rooms that pass', () => {
    const x = run(site());
    expect(x.tx).toEqual({ duty: 4, kva: 1600, picked: true });
    expect(x.options).toHaveLength(4);
    expect(x.options[0]).toMatchObject({ units: [5], result: 'both' });
    const unit = (1600 * 1000) / (Math.sqrt(3) * 400) / 1000 / 0.06;
    expect(x.options[1].faultKa / unit).toBeCloseTo(2, 1);
    expect(x.options[1]).toMatchObject({ duty: [2, 2], units: [3, 3], standby: 2, totalUnits: 6, installedKva: 9600 });
    const first = x.options.find((o) => o.roomOk && o.faultOk)!;
    expect(first.result).toBe('suggested');
    expect(x.active).toBe(first.count);
  });
  it('follows the standby policy; one for the site stands in the smallest room', () => {
    expect(run(site({ standby: 'site' }, 5, { maxTxKva: 1500 })).options[1]).toMatchObject({ duty: [3, 2], units: [3, 3], standby: 1 });
    expect(run(site({ standby: 'site' })).options[1]).toMatchObject({ units: [2, 3], biggestRoom: 3 });
    expect(run(site({ standby: 'none' })).options[1]).toMatchObject({ units: [2, 2], standby: 0 });
  });
  it('gives no split when nothing passes and nothing is chosen, and drops a choice above the duty units', () => {
    const none = run(site({ boardKa: 1 }));
    expect(none.suggested).toBeUndefined();
    expect(none.rooms).toEqual([]);
    expect(run(site({ boardKa: 1, count: 2 })).rooms).toHaveLength(2);
    expect(run(site({ count: 6 })).chosen).toBeUndefined();
  });
  it('an empty load gives no options and no NaN', () => {
    expect(run({ ...site(), groups: [{ ...groups[0], types: [] }] })).toMatchObject({ options: [], rooms: [], lines: [] });
  });
});

describe('ssStage split', () => {
  it('shares by duty units until a share is typed, and the substations add up to the site', () => {
    const x = run(site({ count: 3 }, 4, { coincidence: 0.9, sparePct: 10 }));
    expect(x.lines[0].pct).toEqual([50, 25, 25]);
    expect(x.rooms.reduce((s, r) => s + r.mdKva, 0)).toBeCloseTo(x.mdKva, 6);
    expect(x.mdKva).toBeCloseTo(5000 * 0.9 * 1.1, 6);
  });
  it('puts a group in one substation and works out load, essential load and loading', () => {
    const x = run(site({ count: 2, split: { v: [100, 0], p: [0, 100] } }));
    expect(x.lines.map((l) => l.basis)).toEqual(['all:0', 'all:1']);
    expect(x.rooms.map((r) => r.mdKva)).toEqual([3000, 2000]);
    expect(x.rooms.map((r) => r.essentialKva)).toEqual([0, 500]);
    expect(x.rooms[0].capacityKva).toBeCloseTo(2560, 6);
    expect(x.rooms[0].loading).toBeCloseTo(3000 / 2560, 6);
  });
  it('flags a row that is not 100 %', () => {
    const x = run(site({ count: 2, split: { v: [60, 30] } }));
    expect(x.lines[0]).toMatchObject({ ok: false, sumPct: 90, basis: 'typed' });
    expect(x.allOk).toBe(false);
    expect(sharesOf([33.33, 33.33, 33.34], [1, 1, 1]).pct).toHaveLength(3);
    expect(sharesOf([50, 50], [1, 1, 1]).pct).toEqual([50, 50, 0]); // a third substation was added since
  });
  it('splits a services group by item without counting it twice', () => {
    const x = run(site({ count: 2, byItem: ['p', 'v'], split: { v: [100, 0], 'p:chiller': [0, 100], 'p:pump': [100, 0] } }));
    expect(x.lines.map((l) => l.ref)).toEqual(['A', 'B', 'B.1', 'B.2']); // a units group is never split by item
    expect(x.lines[1].kva).toEqual([500, 1500]);
    expect(x.rooms.map((r) => r.diversifiedKva)).toEqual([3500, 1500]);
    expect(x.diversifiedKva).toBe(5000);
  });
  it('copies both tables with every row as wide as its header', () => {
    const t = ssStageTsv(run(site({ count: 2, names: ['North', 'South'] }))).split('\n').map((l) => l.split('\t'));
    expect(t[2][10]).toBe('Use');
    const head = t.find((l) => l[0] === 'Ref')!;
    expect(head).toContain('SS-1 North %');
    expect(t.find((l) => l[0] === 'A')).toHaveLength(head.length);
    const md = t.find((l) => l[1]?.startsWith('Maximum demand'))!;
    expect(md[head.indexOf('SS-2 kVA')]).toBe('2500');
  });
});

describe('transformer count and redundancy', () => {
  it('counts the standby units by the policy once a number of substations is chosen', () => {
    expect(assess(site()).tx).toMatchObject({ duty: 4, count: 4 });
    expect(assess(site({ standby: 'substation' })).tx?.count).toBe(4); // not chosen yet
    expect(assess(site({ count: 2 })).tx).toMatchObject({ duty: 4, count: 6 });
    expect(assess(site({ count: 2, standby: 'site' })).tx?.count).toBe(5);
    expect(assess(site({ count: 2, standby: 'none' }, 4, { redundancy: 'N+1' })).tx?.count).toBe(4);
  });
  it('keeps the redundancy setting and the standby policy in step', () => {
    const chosen = withSsStage(site(), { count: 2 });
    expect(chosen.supply.redundancy).toBe('N+1');
    expect(withSsStage(chosen, { standby: 'none' }).supply.redundancy).toBe('N');
    const n = withRedundancy(chosen, 'N');
    expect(n.ssStage?.standby).toBe('none');
    expect(assess(n).tx?.count).toBe(4);
    expect(assess(withRedundancy(n, 'N+1')).tx?.count).toBe(6);
    expect(withRedundancy(site(), 'N+1').ssStage).toBeUndefined();
  });
  it('the Design Basis text names every standby unit', () => {
    const b = loadAssessmentBasis({ ...withSsStage(site(), { count: 2 }), inReport: true })!;
    expect(laTxText(b.tx!)).toContain('4 duty + 2 standby');
  });
});
