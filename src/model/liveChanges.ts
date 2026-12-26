import { migrateProject } from './projectMigrate';
import { checkProjectShape } from './projectValidate';
import type { LiveChangeAsk } from './liveLink';
import type { Project } from '../types';

/** Changes from an AI program in the open project (MCP plan step 6, approved 2026-12-26). The engineer chooses, for each
 * project on this computer, how they are taken:
 *
 * - Ask each time (the default): each change is a card in the app. Creating takes one press; changing what is there
 *   (move, rename, an Assistant change) takes two, as in the Project Assistant (src/assistant/policy.ts).
 * - Auto: creating and changing are applied at once, and listed. Switching to Auto first saves a copy of the project.
 *
 * In both, a delete asks Delete or Keep it, and no rating, cable size or breaker comes from the AI program: sizes come from
 * the app's own calculation as proposals in Reports → Changes, marked for the engineer's check (src/headless/editTools.ts).
 * Every applied step is one named step in the app's history. Undo last step takes back the latest one (press again for the
 * one before); Undo all puts back the project as it was before the first step (or before Auto began). */

export type LiveMode = 'ask' | 'auto';
/** What a change needs before it is applied: nothing, one press, two presses, or Delete / Keep it. */
export type Gate = 'apply' | 'one' | 'two' | 'delete';

export function gateOf(mode: LiveMode, kind: LiveChangeAsk['kind'] | 'undo'): Gate {
  if (kind === 'delete') return 'delete';
  if (mode === 'auto') return 'apply';
  return kind === 'change' ? 'two' : 'one';
}

/** The project a change sends, checked as the app checks a file it opens (in memory only). */
export function incomingProject(raw: unknown): Project {
  const p = checkProjectShape(raw, 'The changed project');
  return migrateProject(p, 'The changed project');
}

export type StepStatus = 'done' | 'undone' | 'declined' | 'kept';
export interface AiStep {
  n: number;
  summary: string;
  /** Sizes set by the app's own calculation: shown as marked for the engineer's check. */
  check: boolean;
  status: StepStatus;
  /** The name of its step in the app's history (Undo last step undoes it only while it is the latest step there). */
  label: string;
}

/** The AI program's steps on the open project this session, and the project before the first one (Undo all). */
export interface AiSession { steps: AiStep[]; before?: Project }
export const EMPTY_SESSION: AiSession = { steps: [] };

const LABEL_MAX = 28;
export const stepLabelOf = (n: number, summary: string) => {
  const t = `AI ${n}: ${summary}`;
  return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1).trimEnd()}…` : t;
};

/** A step applied: listed, and the project before it kept for Undo all when it is the first. */
export function applied(s: AiSession, summary: string, check: boolean, before: Project): { session: AiSession; label: string } {
  const n = s.steps.length + 1, label = stepLabelOf(n, summary);
  return { session: { before: s.before ?? before, steps: [...s.steps, { n, summary, check, status: 'done', label }] }, label };
}
/** A change the engineer said no to (Decline, Keep it): listed, nothing applied. */
export const refused = (s: AiSession, summary: string, status: 'declined' | 'kept'): AiSession =>
  ({ ...s, steps: [...s.steps, { n: s.steps.length + 1, summary, check: false, status, label: '' }] });

/** The latest step still applied. */
export const lastDone = (s: AiSession): AiStep | undefined => [...s.steps].reverse().find((x) => x.status === 'done');

/** Undo last step is possible while that step is the latest one in the app's history (nothing of the engineer's after it). */
export function canUndoLast(s: AiSession, undoLabel: string | undefined): boolean {
  const last = lastDone(s);
  return !!last && last.label === undoLabel;
}
export const markLastUndone = (s: AiSession): AiSession => {
  const last = lastDone(s);
  return last ? { ...s, steps: s.steps.map((x) => (x === last ? { ...x, status: 'undone' } : x)) } : s;
};
export const canUndoAll = (s: AiSession): boolean => !!s.before && !!lastDone(s);
export const markAllUndone = (s: AiSession): AiSession => ({ ...s, steps: s.steps.map((x) => (x.status === 'done' ? { ...x, status: 'undone' } : x)) });

/** Why Undo last step cannot be pressed, for its tooltip and for the AI program. */
export function undoLastNote(s: AiSession, undoLabel: string | undefined): string {
  if (!lastDone(s)) return 'There is no AI step to undo.';
  return canUndoLast(s, undoLabel) ? '' : 'You changed the project after the AI program\'s last step: use Undo (Ctrl+Z) for your own change first.';
}

/** The projects in Auto on this computer, by project id (Preferences, liveLinkAuto). */
export const projectKey = (p: Project): string => p.id ?? p.name;
export const modeOf = (auto: readonly string[] | undefined, p: Project): LiveMode => (auto?.includes(projectKey(p)) ? 'auto' : 'ask');
export function withMode(auto: readonly string[] | undefined, p: Project, mode: LiveMode): string[] | undefined {
  const k = projectKey(p), rest = (auto ?? []).filter((x) => x !== k);
  const next = mode === 'auto' ? [...rest, k] : rest;
  return next.length ? next : undefined;
}

/** The name of the copy saved before Auto begins. */
export function beforeAutoName(p: Project, now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${p.name} (before AI Auto ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())})`;
}

export const statusText = (x: AiStep): string =>
  x.status === 'done' ? (x.check ? 'Done, marked for your check' : 'Done') : x.status === 'undone' ? 'Undone' : x.status === 'kept' ? 'Kept' : 'Declined';
