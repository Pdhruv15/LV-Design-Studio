import { describe, expect, it } from 'vitest';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { txStage, txStageTsv } from './laTransformers';
import type { LaGroup } from './loadGroups';

const grp = (kw: number): LaGroup => ({ id: 'g', name: 'Load', kind: 'units', pf: 1, uf: 1, df: 1, types: [{ id: 't', label: 't', qty: 1, rows: [{ id: 'r', label: 'r', kw }] }] });
const site = (kw: number, patch: Partial<LoadAssessment['supply']> = {}, stage?: LoadAssessment['txStage']): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return { ...a, groups: [grp(kw)], supply: { ...a.supply, coincidence: 1, sparePct: 0, maxLoadingPct: 80, maxTxKva: 2000, voltage: 400, sizeList: 'market', txSizes: undefined, ...patch }, txStage: stage };
};
const run = (a: LoadAssessment) => txStage(a, assess(a));

describe('txStage', () => {
  it('each option takes the smallest listed size that carries the demand at the maximum loading', () => {
    const x = run(site(3000));
    expect(x.mdKva).toBeCloseTo(3000, 6);
    expect(x.options).toHaveLength(6);
    expect(x.options[0].neededKva).toBeCloseTo(3750, 6);
    expect(x.options[0].sizeKva).toBeUndefined(); // 3,750 kVA is above the whole list
    expect(x.options[0].result).toBe('no-size');
    expect(x.options[1]).toMatchObject({ duty: 2, sizeKva: 2000, installedKva: 4000 });
    expect(x.options[1].capacityKva).toBeCloseTo(3200, 6);
    expect(x.options[1].loading).toBeCloseTo(0.75, 6);
    expect(x.options[1].loadingOneOut).toBeCloseTo(1.5, 6);
    expect(x.options[0].loadingOneOut).toBeUndefined();
  });
  it('rated current, impedance and fault level follow the size and the voltage', () => {
    const o = run(site(3000)).options[3];
    expect(o.ratedA).toBeCloseTo(((o.sizeKva as number) * 1000) / (Math.sqrt(3) * 400), 6);
    expect(o.faultKa).toBeCloseTo((o.ratedA as number) / ((o.zPct as number) / 100) / 1000, 6);
  });
  it('the suggested row is the first that fits within the maximum size, as assess() sizes it', () => {
    const a = site(2400), r = assess(a), x = txStage(a, r);
    expect(x.suggested).toBe(r.tx?.duty);
    expect(x.options[(x.suggested as number) - 1].sizeKva).toBe(r.tx?.kva);
    expect(x.options[(x.suggested as number) - 1].result).toBe('suggested');
    expect(x.options[0]).toMatchObject({ sizeKva: 3150, result: 'above-max' });
  });
  it('a size above the maximum is marked, and no size on the list is marked', () => {
    const none = run(site(60000, { maxTxKva: 3150 }));
    expect(none.options[0].result).toBe('no-size');
    expect(none.suggested).toBeUndefined();
  });
  it('the Use choice is kept only while it is an option with a size', () => {
    expect(run(site(3000, {}, { duty: 4 })).chosen).toBe(4);
    expect(run(site(2400, {}, { duty: 1 })).chosen).toBe(1);
    expect(run(site(60000, {}, { duty: 1 })).chosen).toBeUndefined();
    expect(run(site(3000)).chosen).toBeUndefined();
  });
  it('an empty load gives no sizes and no NaN', () => {
    const x = run(site(0));
    expect(x.options.every((o) => o.sizeKva === undefined)).toBe(true);
    expect(x.suggested).toBeUndefined();
  });
  it('the Excel text has a header and one line per option', () => {
    const t = txStageTsv(run(site(3000, {}, { duty: 2 }))).split('\n');
    expect(t).toHaveLength(7);
    expect(t[0].split('\t')[1]).toBe('Duty units');
    expect(t[2].split('\t')[12]).toBe('Use');
    expect(t[1].split('\t')[11]).toBe('No size on the list');
  });
});
