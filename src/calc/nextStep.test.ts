import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { newProject, type Project } from '../types';
import { buildDashboard, type TodoItem } from './dashboard';
import { isUnstarted, nextStep } from './nextStep';
import { stageChecklist, type StageCard } from './projectReadiness';
import { runCalculations } from './runs';

const run = runCalculations(sampleProject);
const card = (over: Partial<StageCard> = {}): StageCard => ({ stage: 'detailed', label: 'Detailed design', does: 'Every circuit', state: 'current', checks: [], ...over });
const at = (current: 'concept' | 'detailed' | 'ifc'): Project => ({ ...sampleProject, stage: { current } });
const bad: TodoItem = { status: 'bad', text: '2 circuits fail', go: { view: 'selection' } };
const warn: TodoItem = { status: 'warn', text: '1 breaker pair is not selective', go: { view: 'coordination' } };

describe('the next step at the top of the Overview', () => {
  it('a new project starts with the building', () => {
    const p = newProject('A'), d = buildDashboard(p);
    expect(isUnstarted(p)).toBe(true);
    expect(nextStep(p, stageChecklist(p, d), d.todo)).toMatchObject({ button: 'Open Building', act: { kind: 'open', go: { view: 'building' } } });
  });

  it('runs the studies first when they are missing or out of date', () => {
    expect(nextStep(at('detailed'), [card()], [bad])).toMatchObject({ act: { kind: 'run' }, why: 'The studies have not been run yet.' });
    expect(nextStep(at('detailed'), [card()], [bad], run, ['vd', 'checks'])?.why).toBe('2 studies are out of date since the last change. After that: 1 to fix.');
    expect(nextStep(at('detailed'), [card()], [], run, ['vd'])?.why).toBe('1 study is out of date since the last change.');
  });

  it('then what fails, then the stage checklist, then what to check, then the issue', () => {
    const open = card({ checks: [{ label: 'Drawing set', done: false, go: 'drawings' }] });
    expect(nextStep(at('detailed'), [open], [warn, bad], run)).toMatchObject({ title: 'Fix 1 problem', why: bad.text, button: 'Open Breaker & cable selection', act: { kind: 'open', go: bad.go } });
    expect(nextStep(at('detailed'), [open], [warn], run)).toMatchObject({ title: 'Next for Detailed design: Drawing set', button: 'Open Drawings', act: { kind: 'open', go: { view: 'drawings' } } });
    expect(nextStep(at('detailed'), [card()], [warn], run)).toMatchObject({ title: 'Check 1 item', act: { kind: 'open', go: warn.go } });
    expect(nextStep(at('detailed'), [card()], [], run)).toMatchObject({ title: 'Issue detailed design', act: { kind: 'issue' } });
  });

  it('the checks that issuing the IFC meets do not stand in its way, and nothing is left after it', () => {
    const p = at('ifc');
    const ifc = card({ stage: 'ifc', label: 'IFC', checks: [{ label: 'IFC issued', done: false, go: 'revisions' }, { label: 'No change since IFC', done: false, go: 'modifications' }] });
    expect(nextStep(p, [ifc], [], run)).toMatchObject({ title: 'Issue IFC', act: { kind: 'issue' } });
    expect(nextStep(p, [{ ...ifc, state: 'done' }], [], run)).toBeUndefined();
  });

  it('a study project is only sent to pages it shows', () => {
    const blank: Project = { ...newProject('S'), purpose: 'shortCircuit' };
    expect(nextStep(blank, [], [])?.act).toEqual({ kind: 'open', go: { view: 'design' } });
    const study: Project = { ...at('concept'), purpose: 'voltageDrop' };
    expect(nextStep(study, [card({ checks: [{ label: 'Load assessment', done: false, go: 'load-assessment' }] })], [], run)?.act).toEqual({ kind: 'open', go: { view: 'study-reports' } });
  });
});
