import { describe, expect, it } from 'vitest';
import { villaSample } from '../../data/villaSample';
import { planLevel } from './cadFileMenu';
import { samplePlansFor } from './cadState';

const files = (x: { file: string }[]) => x.map((y) => y.file);

describe('sample plans offered in Design CAD', () => {
  it('the sample project offers its own two plans, each shown on its own level', () => {
    const own = files(samplePlansFor(villaSample));
    expect(own).toEqual(['villa-ground-floor.dxf', 'villa-first-floor.dxf']);
    expect(own.map((f) => { const l = planLevel(villaSample, f); return [l.set, l.floor?.ref.level]; })).toEqual([[true, 'G'], [true, '1']]);
  });
  it('a project without them offers the test villa only', () => {
    expect(files(samplePlansFor({}))).toEqual(['sample-villa-gf.dxf', 'sample-villa-ff.dxf']);
    expect(files(samplePlansFor({ cadPlans: [{ building: 'B', level: 'G', file: 'A-101.dwg' }] }))).toEqual(['sample-villa-gf.dxf', 'sample-villa-ff.dxf']);
  });
  it('a sample plan already open stays in the list', () => {
    expect(files(samplePlansFor(villaSample, 'sample-villa-ff.dxf'))).toEqual(['sample-villa-ff.dxf', 'villa-ground-floor.dxf', 'villa-first-floor.dxf']);
  });
});
