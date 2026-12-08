import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { voltageDropFigures, worstFinalCircuits } from '../calc/voltageDrop';
import { newProject } from '../types';
import { applyStartLevel } from './startLevel';
import { buildQuickStudy } from './quickStudy';
import { LOAD_PRESETS, PALETTE, itemKey } from './sldEdit';
import { isShortCircuit, isStudyProject, isVoltageDrop, studyTabs, studyViewOk, turnIntoFull, vdStripItem, voltageDropDrawing, VD_TABS, VD_VIEWS } from './shortCircuitMode';

const p = sampleProject;

describe('voltageDropDrawing', () => {
  it('keeps boards, cables between boards, equipment and generation circuits, and only the worst final circuit of each board', () => {
    const d = voltageDropDrawing(p);
    const worst = worstFinalCircuits(p).map((r) => r.feeder.id);
    expect(worst.length).toBeGreaterThan(0);
    expect(d.feeders.filter(isScheduleCircuit).map((f) => f.id).sort()).toEqual(worst.sort());
    expect(d.feeders.filter((f) => !isScheduleCircuit(f)).map((f) => f.id)).toEqual(p.feeders.filter((f) => !isScheduleCircuit(f)).map((f) => f.id));
    expect(d.feeders.some((f) => f.id === 'DB-PV')).toBe(true);
    expect(d.boards.map((b) => b.id)).toEqual(p.boards.map((b) => b.id));
    expect(d.feeders.length).toBeLessThan(p.feeders.length);
  });

  it('changes nothing in the project, and accepts the figures already worked out', () => {
    const copy = structuredClone(p);
    const d = voltageDropDrawing(p);
    expect(p).toEqual(copy);
    expect(voltageDropDrawing(p, voltageDropFigures(p)).feeders.map((f) => f.id)).toEqual(d.feeders.map((f) => f.id));
    for (const f of d.feeders) expect(f).toBe(p.feeders.find((x) => x.id === f.id));
  });

  it('leaves out the spare and space ways of a board, as the short circuit tab does', () => {
    const spare = { ...p, boards: p.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, spareWays: [{ id: 'S1', kind: 'spare' as const, ratingA: 16, phase: 'R' as const }] } : b)) } as typeof p;
    const d = voltageDropDrawing(spare);
    expect(d.boards.every((b) => b.spareWays === undefined)).toBe(true);
    expect(spare.boards.find((b) => b.id === 'DB-GF1')!.spareWays).toHaveLength(1);
  });
});

describe('study projects', () => {
  it('purpose says which study; any purpose is a study project', () => {
    const vd = { ...newProject('x'), purpose: 'voltageDrop' as const };
    expect(isVoltageDrop(vd)).toBe(true);
    expect(isShortCircuit(vd)).toBe(false);
    expect(isStudyProject(vd)).toBe(true);
    expect(isStudyProject({ purpose: 'shortCircuit' })).toBe(true);
    expect(isStudyProject(newProject('x'))).toBe(false);
  });

  it('a voltage drop study shows the voltage drop page and the same three ribbon tabs', () => {
    expect(studyViewOk('voltageDrop', 'voltage-drop')).toBe(true);
    expect(studyViewOk('shortCircuit', 'voltage-drop')).toBe(false);
    for (const v of ['load-schedule', 'cad', 'boq', 'earthing'] as const) expect(studyViewOk('voltageDrop', v)).toBe(false);
    for (const v of VD_VIEWS) expect(studyViewOk('voltageDrop', v)).toBe(true);
    expect(studyTabs('voltageDrop')).toEqual(VD_TABS);
    expect(VD_TABS).toEqual(['home', 'sld', 'reports']);
  });

  it('the strip of a voltage drop study: transformer, boards, cable, load point, PV, battery', () => {
    const keys = PALETTE.flatMap((g) => g.entries).filter((e) => vdStripItem(e.item)).map((e) => itemKey(e.item));
    expect(keys.sort()).toEqual(['board:DB', 'board:MDB', 'board:SMDB', 'cable', 'load:battery', 'load:loadPoint', 'load:pv', 'transformer']);
  });

  it('the load point is an ordinary load circuit preset: 10 kW, pf 0.9', () => {
    expect(LOAD_PRESETS.find((l) => l.id === 'loadPoint')).toMatchObject({ label: 'Load point', name: 'Load point', loadType: 'general', loadKw: 10, powerFactor: 0.9 });
  });

  it('a voltage drop quick study opens as a study, and Turn into full project clears the purpose and keeps everything drawn', () => {
    const q = buildQuickStudy(newProject('x'), { study: 'voltageDrop', name: 'V', voltageV: 415, start: 'grid' });
    expect(q.purpose).toBe('voltageDrop');
    const full = turnIntoFull(q);
    expect('purpose' in full).toBe(false);
    expect(full.boards).toEqual(q.boards);
    expect(full.gridSources).toEqual(q.gridSources);
    expect(full.motorContribution).toBeUndefined();
    // A short circuit study still turns the same way.
    expect('purpose' in turnIntoFull(applyStartLevel(newProject('s'), { level: 'shortCircuit' }))).toBe(false);
  });
});
