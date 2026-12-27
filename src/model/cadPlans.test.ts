import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { levelOfPlan, plansOf, replacePlan, withLevelPlan, withoutLevelPlan } from './cadPlans';

const project = (): Project => ({
  name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', boards: [], feeders: [],
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground', kind: 'ground', heightM: 4 }, { id: 'FF', name: 'First', kind: 'typical', heightM: 4 }] }], rooms: [] }
});
const GF = { building: 'V', level: 'GF' }, FF = { building: 'V', level: 'FF' };

describe('plans of each level', () => {
  it('lists every level, with its plan once one is set', () => {
    expect(plansOf(project()).map((x) => [x.label, x.file])).toEqual([['Ground', undefined], ['First', undefined]]);
    const p = withLevelPlan(project(), 'A-101.dwg', GF);
    expect(plansOf(p).map((x) => x.file)).toEqual(['A-101.dwg', undefined]);
    expect(levelOfPlan(p, 'a-101.DWG')?.ref).toEqual(GF);
    expect(levelOfPlan(p, 'A-102.dwg')).toBeUndefined();
  });

  it('keeps one plan per level and one level per plan', () => {
    let p = withLevelPlan(project(), 'A-101.dwg', GF);
    p = withLevelPlan(p, 'A-101 rev B.dwg', GF); // a revised plan replaces the level's plan
    expect(p.cadPlans).toEqual([{ ...GF, file: 'A-101 rev B.dwg' }]);
    p = withLevelPlan(p, 'A-101 rev B.dwg', FF); // the file moved to another level
    expect(p.cadPlans).toEqual([{ ...FF, file: 'A-101 rev B.dwg' }]);
    expect(withoutLevelPlan(p, FF).cadPlans).toBeUndefined();
  });

  it('moves what was drawn to the revised plan when a level\'s plan is replaced', () => {
    const items = [{ id: 'S1', kind: 'line' as const, layer: 'LV-SKETCH', pts: [[0, 0], [1, 1]] as [number, number][] }];
    const p = { ...withLevelPlan(project(), 'A-101.dwg', GF), cadSketch: [{ file: 'A-101.dwg', items }] };
    const r = replacePlan(p, 'A-101 rev B.dwg', GF);
    expect(r.replaced).toBe('A-101.dwg');
    expect(r.project.cadPlans).toEqual([{ ...GF, file: 'A-101 rev B.dwg' }]);
    expect(r.project.cadSketch).toEqual([{ file: 'A-101 rev B.dwg', items }]);
    expect(replacePlan(p, 'A-101.dwg', GF).replaced).toBeUndefined(); // the same file: nothing replaced
    expect(replacePlan(project(), 'A-102.dwg', FF)).toEqual({ project: withLevelPlan(project(), 'A-102.dwg', FF) });
  });

  it('moves the layer settings of the earlier plan to the revised one', () => {
    const p = { ...withLevelPlan(project(), 'A-101.dwg', GF), cadLayerStyle: { 'a-101.dwg': { 'E-LIGHT': { freeze: true } } }, cadLayerFile: { 'a-101.dwg': { current: 'E-LIGHT', states: [] } } };
    const r = replacePlan(p, 'A-101 rev B.dwg', GF).project;
    expect(r.cadLayerStyle).toEqual({ 'a-101 rev b.dwg': { 'E-LIGHT': { freeze: true } } });
    expect(r.cadLayerFile).toEqual({ 'a-101 rev b.dwg': { current: 'E-LIGHT', states: [] } });
    // The revised plan already has its own: kept as it is.
    const own = { ...p, cadLayerStyle: { ...p.cadLayerStyle, 'a-101 rev b.dwg': { 'A-WALL': { lock: true } } } };
    expect(replacePlan(own, 'A-101 rev B.dwg', GF).project.cadLayerStyle).toEqual(own.cadLayerStyle);
  });

  it('moves block definitions, layouts, external references, groups and plan units without overwriting existing ones or moving erased handles', () => {
    const defs = [{ name: 'LAMP', items: [{ id: 'b1', kind: 'circle' as const, layer: '0', pts: [[0, 0]] as [number, number][], r: 100 }] }];
    const groups = [{ name: '*A1', members: ['S1', 'S2'] }];
    const layouts = [{ name: 'Layout1', paper: [420, 297] as [number, number], viewports: [{ x: 10, y: 10, w: 400, h: 277, cx: 0, cy: 0, vh: 27700 }] }];
    const refs = [{ name: 'STR-GF', file: 'STR-GF.dwg', type: 'overlay' as const, at: [0, 0] as [number, number], scale: 1, rot: 0, fade: 50, print: true }];
    const otherDefs = [{ name: 'OTHER', items: [] }];
    const p: Project = {
      ...withLevelPlan(project(), 'A-101.dwg', GF),
      cadBlockDefs: [{ file: 'A-101.dwg', defs }, { file: 'A-102.dwg', defs: otherDefs }],
      cadGroups: [{ file: 'A-101.dwg', groups }],
      cadLayouts: { 'a-101.dwg': layouts },
      cadRefs: { 'a-101.dwg': refs },
      cadPlanUnits: { 'a-101.dwg': 'm', 'a-102.dwg': 'mm' },
      cadErased: { 'a-101.dwg': ['1F3', '2A0'] }
    };

    // Caller gave no units: all per-file work moves (except cadErased), other files stay untouched.
    const r = replacePlan(p, 'A-101 rev B.dwg', GF).project;
    expect(r.cadBlockDefs).toEqual([{ file: 'A-101 rev B.dwg', defs }, { file: 'A-102.dwg', defs: otherDefs }]);
    expect(r.cadGroups).toEqual([{ file: 'A-101 rev B.dwg', groups }]);
    expect(r.cadLayouts).toEqual({ 'a-101 rev b.dwg': layouts });
    expect(r.cadRefs).toEqual({ 'a-101 rev b.dwg': refs });
    expect(r.cadPlanUnits).toEqual({ 'a-101 rev b.dwg': 'm', 'a-102.dwg': 'mm' });
    expect(r.cadErased).toEqual({ 'a-101.dwg': ['1F3', '2A0'] });

    // INSUNITS 0 (unitless) also counts as no units.
    expect(replacePlan(p, 'A-101 rev B.dwg', GF, 0).project.cadPlanUnits).toEqual({ 'a-101 rev b.dwg': 'm', 'a-102.dwg': 'mm' });

    // Caller gave units: cadPlanUnits is not moved, while the other per-file records still move.
    const withUnits = replacePlan(p, 'A-101 rev B.dwg', GF, 4).project;
    expect(withUnits.cadPlanUnits).toEqual({ 'a-101.dwg': 'm', 'a-102.dwg': 'mm' });
    expect(withUnits.cadBlockDefs).toEqual([{ file: 'A-101 rev B.dwg', defs }, { file: 'A-102.dwg', defs: otherDefs }]);
    expect(withUnits.cadLayouts).toEqual({ 'a-101 rev b.dwg': layouts });
    expect(withUnits.cadRefs).toEqual({ 'a-101 rev b.dwg': refs });
    expect(withUnits.cadErased).toEqual({ 'a-101.dwg': ['1F3', '2A0'] });

    // Existing entries on the new file are never overwritten.
    const own: Project = {
      ...p,
      cadBlockDefs: [...p.cadBlockDefs!, { file: 'a-101 rev b.dwg', defs: [{ name: 'KEEP', items: [] }] }],
      cadGroups: [...p.cadGroups!, { file: 'a-101 rev b.dwg', groups: [{ name: '*A9', members: ['S9', 'S10'] }] }],
      cadLayouts: { ...p.cadLayouts, 'a-101 rev b.dwg': [{ name: 'KeepLayout', paper: [297, 210], viewports: [] }] },
      cadRefs: { ...p.cadRefs, 'a-101 rev b.dwg': [{ ...refs[0], name: 'KEEP-REF' }] },
      cadPlanUnits: { ...p.cadPlanUnits, 'a-101 rev b.dwg': 'cm' }
    };
    const kept = replacePlan(own, 'A-101 rev B.dwg', GF).project;
    expect(kept.cadBlockDefs).toEqual(own.cadBlockDefs);
    expect(kept.cadGroups).toEqual(own.cadGroups);
    expect(kept.cadLayouts).toEqual(own.cadLayouts);
    expect(kept.cadRefs).toEqual(own.cadRefs);
    expect(kept.cadPlanUnits).toEqual(own.cadPlanUnits);
  });
});
