import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { isMotor } from '../calc/motor';
import { motorStartFigures } from '../calc/motorStarting';
import { newProject } from '../types';
import { buildQuickStudy } from './quickStudy';
import { LOAD_PRESETS, PALETTE, itemKey } from './sldEdit';
import { isMotorStarting, isShortCircuit, isStudyProject, isVoltageDrop, motorStartingDrawing, msStripItem, STUDY_ONLY_ITEMS, studyTabs, studyViewOk, turnIntoFull, vdStripItem } from './shortCircuitMode';

const p = sampleProject;

describe('motorStartingDrawing', () => {
  it('keeps boards, the cables between boards, every motor and the equipment cables; the final circuits of a load schedule that are not motors go', () => {
    const d = motorStartingDrawing(p);
    const motors = p.feeders.filter(isMotor).map((f) => f.id);
    expect(motors).toEqual(expect.arrayContaining(['MCC-WP', 'MCC-FP', 'DB-GF1-R7']));
    for (const id of motors) expect(d.feeders.some((f) => f.id === id), id).toBe(true);
    expect(d.feeders.filter((f) => f.feedsBoardId).map((f) => f.id)).toEqual(p.feeders.filter((f) => f.feedsBoardId).map((f) => f.id));
    expect(d.feeders.filter((f) => isScheduleCircuit(f) && !isMotor(f))).toEqual([]);
    expect(d.feeders.some((f) => f.generation)).toBe(false);
    expect(d.boards.map((b) => b.id)).toEqual(p.boards.map((b) => b.id));
    expect(d.feeders.length).toBeLessThan(p.feeders.length);
  });

  it('changes nothing in the project and leaves out the spare ways, as the other study tabs do', () => {
    const copy = structuredClone(p);
    motorStartingDrawing(p);
    expect(p).toEqual(copy);
    const spare = { ...p, boards: p.boards.map((b) => (b.id === 'DB-GF1' ? { ...b, spareWays: [{ id: 'S1', kind: 'spare' as const, ratingA: 16, phase: 'R' as const }] } : b)) } as typeof p;
    expect(motorStartingDrawing(spare).boards.every((b) => b.spareWays === undefined)).toBe(true);
    expect(spare.boards.find((b) => b.id === 'DB-GF1')!.spareWays).toHaveLength(1);
  });

  it('the figures of the whole project read the motors the drawing keeps', () => {
    const fig = motorStartFigures(p);
    expect(new Set(fig.rows.map((r) => r.feeder.id))).toEqual(new Set(motorStartingDrawing(p).feeders.filter(isMotor).map((f) => f.id)));
  });
});

describe('motor starting study project', () => {
  it('purpose says which study; it is a study project and none of the others', () => {
    const ms = { ...newProject('x'), purpose: 'motorStarting' as const };
    expect(isMotorStarting(ms)).toBe(true);
    expect(isVoltageDrop(ms)).toBe(false);
    expect(isShortCircuit(ms)).toBe(false);
    expect(isStudyProject(ms)).toBe(true);
    expect(isMotorStarting(newProject('x'))).toBe(false);
  });

  it('shows the same pages and ribbon tabs as a short circuit study, and not the voltage drop page', () => {
    expect(studyViewOk('motorStarting', 'study-reports')).toBe(true);
    expect(studyViewOk('motorStarting', 'design')).toBe(true);
    expect(studyViewOk('motorStarting', 'voltage-drop')).toBe(false);
    for (const v of ['load-schedule', 'cad', 'boq', 'earthing'] as const) expect(studyViewOk('motorStarting', v)).toBe(false);
    expect(studyTabs('motorStarting')).toEqual(['home', 'sld', 'reports']);
  });

  it('the strip: transformer, generator, boards, cable, motor and Other load', () => {
    const keys = PALETTE.flatMap((g) => g.entries).filter((e) => msStripItem(e.item)).map((e) => itemKey(e.item));
    expect(keys.sort()).toEqual(['board:MDB', 'board:SMDB', 'cable', 'generator', 'load:motor', 'load:otherLoad', 'transformer']);
  });

  it('Other load is an ordinary load circuit preset and, like Load point, belongs to one study only', () => {
    expect(LOAD_PRESETS.find((l) => l.id === 'otherLoad')).toMatchObject({ label: 'Other load', name: 'Other load', loadType: 'general', powerFactor: 0.9, demandFactor: 1 });
    expect(STUDY_ONLY_ITEMS).toEqual({ 'load:loadPoint': 'voltageDrop', 'load:otherLoad': 'motorStarting' });
    const keys = (f: (i: Parameters<typeof msStripItem>[0]) => boolean) => PALETTE.flatMap((g) => g.entries).filter((e) => f(e.item)).map((e) => itemKey(e.item));
    expect(keys(vdStripItem)).not.toContain('load:otherLoad');
    expect(keys(msStripItem)).not.toContain('load:loadPoint');
  });

  it('a motor starting quick study opens as a study; Turn into full project clears the purpose and keeps everything drawn', () => {
    const q = buildQuickStudy(newProject('x'), { study: 'motorStarting', name: 'M', voltageV: 415, start: 'grid' });
    expect(q.purpose).toBe('motorStarting');
    const full = turnIntoFull(q);
    expect('purpose' in full).toBe(false);
    expect(full.boards).toEqual(q.boards);
    expect(full.gridSources).toEqual(q.gridSources);
    expect(full.motorContribution).toBeUndefined();
  });
});
