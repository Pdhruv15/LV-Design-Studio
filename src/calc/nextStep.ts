import { STAGE_INFO, nextStage, stageOf } from '../model/designStage';
import { viewInScope } from '../model/brief';
import type { Project } from '../types';
import { viewName, type MainView } from '../views';
import type { TodoItem } from './dashboard';
import type { StageCard } from './projectReadiness';
import type { CalcRun, StudyKey } from './runs';

/** The one thing to do next, for the top of the Overview: worked out from the stage checklist and the to-do list,
 * never stored. `run` and `issue` are done from the page itself; the others open a page. */
export interface NextStep {
  title: string;
  why: string;
  button: string;
  act: { kind: 'run' } | { kind: 'issue' } | { kind: 'open'; go: NonNullable<TodoItem['go']> };
}

/** Nothing entered yet: no building, no load assessment, no load or cable. The board a new project starts with does not count. */
export const isUnstarted = (p: Project): boolean => !p.feeders.length && !p.loadAssessment && !p.building?.buildings.length;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** `todo`: the findings that count now (in scope, this stage). Undefined when nothing is left to do. */
export function nextStep(p: Project, cards: StageCard[], todo: TodoItem[], run?: CalcRun, stale: StudyKey[] = []): NextStep | undefined {
  const open = (view: MainView, title: string, why: string, button: string): NextStep => ({ title, why, button, act: { kind: 'open', go: { view } } });
  if (!p.feeders.length && p.purpose) return open('design', 'Draw the network on the SLD', 'The study needs the supply, the boards and the cables between them.', 'Open SLD');
  if (isUnstarted(p) && viewInScope(p, 'building')) return open('building', 'Enter the building: levels and area', 'The load assessment uses these to estimate the maximum demand.', 'Open Building');

  const bad = todo.filter((t) => t.status === 'bad');
  if (p.feeders.length && (!run || stale.length)) {
    const after = run && bad.length ? ` After that: ${bad.length} to fix.` : '';
    return { title: 'Run the calculations', why: `${!run ? 'The studies have not been run yet.' : `${stale.length} ${stale.length === 1 ? 'study is' : 'studies are'} out of date since the last change.`}${after}`, button: 'Run calculations', act: { kind: 'run' } };
  }
  const finding = (t: TodoItem | undefined, title: string, left: number): NextStep | undefined =>
    t?.go && { title, why: `${t.text}${left > 1 ? ` · ${left - 1} more in the list below` : ''}`, button: `Open ${viewName(t.go.view)}`, act: { kind: 'open', go: t.go } };
  const fix = finding(bad.find((t) => t.go), `Fix ${plural(bad.length, 'problem')}`, bad.length);
  if (fix) return fix;

  // A quick study has no design stages to work through: its result is the report.
  if (p.purpose) return open('study-reports', 'Make the study report', 'The calculations are current and nothing is left to fix.', 'Open Study reports');
  const card = cards.find((c) => c.state === 'current');
  // The IFC stage's last two checks are met by issuing it, so they never stand in the way of that step.
  const byIssuing = (go: MainView | 'settings') => card?.stage === 'ifc' && (go === 'revisions' || go === 'modifications');
  const missing = card?.checks.find((c) => !c.done && c.go !== 'dashboard' && c.go !== 'settings' && viewInScope(p, c.go) && !byIssuing(c.go));
  if (card && missing) return open(missing.go as MainView, `Next for ${card.label}: ${missing.label}`, card.does, `Open ${viewName(missing.go as MainView)}`);
  const warn = todo.filter((t) => t.status === 'warn');
  const check = finding(warn.find((t) => t.go), `Check ${plural(warn.length, 'item')}`, warn.length);
  if (check) return check;
  if (!card) return undefined;
  const to = nextStage(p), name = STAGE_INFO[stageOf(p)].label;
  return { title: `Issue ${name === 'IFC' ? 'IFC' : name.toLowerCase()}`, why: `Nothing is left to do at this stage. Issuing records a revision${to ? ` and moves to ${STAGE_INFO[to].label}` : ''}.`, button: 'Issue', act: { kind: 'issue' } };
}
