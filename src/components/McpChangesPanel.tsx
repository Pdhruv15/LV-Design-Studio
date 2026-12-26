import { useEffect, useRef, useState } from 'react';
import type { Project } from '../types';
import type { LiveChangeAsk, LiveChangeResult } from '../model/liveLink';
import {
  applied, canUndoAll, canUndoLast, EMPTY_SESSION, gateOf, incomingProject, markAllUndone, markLastUndone, projectKey, refused,
  statusText, undoLastNote, type AiSession, type Gate, type LiveMode
} from '../model/liveChanges';

/** Changes from an AI program in the open project (MCP plan step 6; the rules are in src/model/liveChanges.ts). */

interface Pending {
  id: number;
  /** A change, or the AI program's own Undo last step. */
  ask: LiveChangeAsk | 'undo';
  gate: Gate;
  /** For a change that needs two presses: the second. */
  second: boolean;
  next?: Project;
  resolve: (r: LiveChangeResult) => void;
}

export interface LiveChangesInput {
  project: Project;
  /** Goes up whenever the project changes (src/model/liveLink.ts LiveState.rev). */
  rev: number;
  mode: LiveMode;
  setMode: (m: LiveMode) => void;
  /** One named step in the app's history. */
  apply: (next: Project, label: string) => void;
  undo: () => void;
  /** The name of the step Undo takes back. */
  undoLabel?: string;
  /** Saves a copy of the project (before Auto begins). */
  saveCopy: (p: Project) => Promise<void>;
  onStatus: (s: string) => void;
}

const SUMMARY_UNDO = 'Undo the AI program\'s last step';
const DECLINED = 'The engineer declined it in LV Design Studio: nothing changed.';
const KEPT = 'The engineer chose Keep it in LV Design Studio: nothing was deleted.';
const STALE = 'The project changed in LV Design Studio after it was read, so nothing was applied. Read it again (project "@open") and make the change again.';

/** The window's side of changes from an AI program: what the live link calls (change, undoLast, cancel) and what the panel
 * shows and presses. Reads the latest values through a ref, so the live link's handler never sees an old project. */
export function useLiveChanges(input: LiveChangesInput) {
  const o = useRef(input);
  o.current = input;
  const [session, setSession] = useState<AiSession>(EMPTY_SESSION);
  const sess = useRef(session);
  sess.current = session;
  const [pending, setPending] = useState<Pending[]>([]);
  const queue = useRef(pending);
  queue.current = pending;
  const update = (s: AiSession) => { sess.current = s; setSession(s); };
  const setQueue = (q: Pending[]) => { queue.current = q; setPending(q); };

  // Another project opened: this one's steps and questions end there.
  const key = projectKey(input.project);
  useEffect(() => {
    for (const p of queue.current) p.resolve({ applied: false, note: 'Another project was opened in LV Design Studio: nothing changed.' });
    queue.current = [];
    setPending([]);
    sess.current = EMPTY_SESSION;
    setSession(EMPTY_SESSION);
  }, [key]);

  const applyNow = (summary: string, check: boolean, next: Project) => {
    const r = applied(sess.current, summary, check, o.current.project);
    update(r.session);
    o.current.apply(next, r.label);
    return r.label;
  };
  const undoNow = (): LiveChangeResult => {
    const note = undoLastNote(sess.current, o.current.undoLabel);
    if (note) return { applied: false, note };
    o.current.undo();
    update(markLastUndone(sess.current));
    return { applied: true, note: 'The last AI step was undone in LV Design Studio.' };
  };

  const change = async (ask: LiveChangeAsk, id: number): Promise<LiveChangeResult> => {
    if (ask.base !== o.current.rev) return { applied: false, note: STALE };
    const next = incomingProject(ask.project);
    const gate = gateOf(o.current.mode, ask.kind);
    if (gate === 'apply') {
      applyNow(ask.summary, ask.check, next);
      o.current.onStatus(`AI program: ${ask.summary}`);
      return { applied: true, note: 'Applied in LV Design Studio in Auto, as one step the engineer can undo.' };
    }
    return new Promise<LiveChangeResult>((resolve) => setQueue([...queue.current, { id, ask, gate, second: false, next, resolve }]));
  };

  const undoLast = async (id: number): Promise<LiveChangeResult> => {
    if (!canUndoLast(sess.current, o.current.undoLabel)) return { applied: false, note: undoLastNote(sess.current, o.current.undoLabel) };
    if (gateOf(o.current.mode, 'undo') === 'apply') return undoNow();
    return new Promise<LiveChangeResult>((resolve) => setQueue([...queue.current, { id, ask: 'undo', gate: 'one', second: false, resolve }]));
  };

  /** The AI program stopped waiting: its card is taken down. */
  const cancel = (id: number) => {
    const p = queue.current.find((x) => x.id === id);
    if (!p) return;
    setQueue(queue.current.filter((x) => x !== p));
    p.resolve({ applied: false, note: 'Withdrawn: the AI program stopped waiting.' });
  };

  /** The engineer's press on the card at the front. yes: Create / Apply / Rename / Delete; no: Decline / Keep it. */
  const answer = (yes: boolean) => {
    const p = queue.current[0];
    if (!p) return;
    if (yes && p.gate === 'two' && !p.second) { setQueue([{ ...p, second: true }, ...queue.current.slice(1)]); return; }
    setQueue(queue.current.slice(1));
    if (p.ask === 'undo') { p.resolve(yes ? undoNow() : { applied: false, note: DECLINED }); return; }
    const a = p.ask;
    if (!yes) {
      update(refused(sess.current, a.summary, p.gate === 'delete' ? 'kept' : 'declined'));
      p.resolve({ applied: false, note: p.gate === 'delete' ? KEPT : DECLINED });
      return;
    }
    // The engineer may have changed the project while the card was up: the change was made on the older copy.
    if (a.base !== o.current.rev) { p.resolve({ applied: false, note: STALE }); return; }
    applyNow(a.summary, a.check, p.next!);
    p.resolve({ applied: true, note: 'Applied in LV Design Studio after the engineer\'s press, as one step they can undo.' });
  };

  const undoLastPress = () => { const r = undoNow(); o.current.onStatus(r.applied ? 'Undid the AI program\'s last step' : r.note); };
  const undoAllPress = () => {
    const s = sess.current;
    if (!canUndoAll(s)) return;
    o.current.apply(s.before!, 'AI: undo all');
    update(markAllUndone(s));
    o.current.onStatus('Undid every AI step: the project is as it was before them');
  };
  /** Auto first saves a copy of the project; Undo all then goes back to the project as it was here. */
  const chooseMode = async (m: LiveMode) => {
    if (m === o.current.mode) return;
    if (m === 'auto') {
      try { await o.current.saveCopy(o.current.project); } catch (e) {
        o.current.onStatus(`Auto not started: the copy could not be saved (${e instanceof Error ? e.message : String(e)})`);
        return;
      }
      update({ steps: [], before: o.current.project });
    }
    o.current.setMode(m);
  };

  return {
    act: { change, undoLast, cancel },
    panel: { session, pending: pending[0], waiting: pending.length, answer, undoLastPress, undoAllPress, chooseMode,
      canUndoLast: canUndoLast(session, input.undoLabel), undoLastTitle: undoLastNote(session, input.undoLabel), canUndoAll: canUndoAll(session) }
  };
}

type PanelProps = ReturnType<typeof useLiveChanges>['panel'] & { mode: LiveMode };

const card = (p: Pending): { step?: string; title: string; note?: string; yes: string; no: string } => {
  if (p.ask === 'undo') return { title: SUMMARY_UNDO, yes: 'Undo', no: 'Decline' };
  const a = p.ask, note = [a.warnings.join(' '), a.check ? 'Sizes come from the app\'s own calculation, marked for your check.' : ''].filter(Boolean).join(' ');
  if (p.gate === 'delete') return { title: a.summary, note: note || 'This deletes from the project. You can undo it.', yes: 'Delete', no: 'Keep it' };
  if (p.gate === 'two') return p.second
    ? { step: 'Step 2 of 2', title: `${a.summary}?`, note: 'This changes what is already in the project. It can be undone.', yes: 'Apply', no: 'Cancel' }
    : { step: 'Step 1 of 2', title: a.summary, note, yes: 'Continue', no: 'Decline' };
  return { title: a.summary, note, yes: a.kind === 'create' ? 'Create' : 'Apply', no: 'Decline' };
};

/** The panel at the bottom right while the AI program may change the open project: how this project takes changes, the
 * card waiting for a press, every step, and the two undo buttons. */
export default function McpChangesPanel(props: PanelProps) {
  const { mode, session, pending, waiting } = props;
  const [open, setOpen] = useState(false);
  useEffect(() => { if (pending) setOpen(true); }, [pending]);
  const c = pending ? card(pending) : undefined;
  const done = session.steps.filter((x) => x.status === 'done').length;
  const box = { position: 'fixed' as const, right: 16, bottom: 44, zIndex: 40, width: open ? 340 : undefined, maxHeight: '70vh', overflowY: 'auto' as const,
    background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, padding: open ? 12 : 4, boxShadow: 'var(--shadow-modal)', display: 'flex', flexDirection: 'column' as const, gap: 8 };
  if (!open) {
    return (
      <div style={box}>
        <button type="button" className="chip" onClick={() => setOpen(true)} title="Changes from your AI program in this project">
          AI changes: {mode === 'auto' ? 'Auto' : 'Ask each time'}{done ? ` · ${done} step${done > 1 ? 's' : ''}` : ''}{waiting ? ' · waiting for you' : ''}
        </button>
      </div>
    );
  }
  return (
    <section style={box} aria-label="Changes from your AI program">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ marginRight: 'auto' }}>AI program changes, this project only</b>
        <button type="button" className="chip sm" onClick={() => setOpen(false)} aria-label="Hide">Hide</button>
      </div>
      <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="How changes are taken">
        <button type="button" className={`chip${mode === 'ask' ? ' on' : ''}`} aria-pressed={mode === 'ask'} onClick={() => void props.chooseMode('ask')}>Ask each time</button>
        <button type="button" className={`chip${mode === 'auto' ? ' on' : ''}`} aria-pressed={mode === 'auto'} onClick={() => void props.chooseMode('auto')}>Auto</button>
      </div>
      <p className="m" style={{ margin: 0 }}>{mode === 'auto'
        ? 'The AI program works without asking. It still asks before it deletes anything. A copy of the project was saved when Auto began.'
        : 'The AI program stops for your press on every change.'}</p>
      {c && (
        <div style={{ border: '1px solid var(--acc)', borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }} aria-live="polite">
          <span className="m">Asked by your AI program{c.step ? ` · ${c.step}` : ''}{waiting > 1 ? ` · ${waiting - 1} more waiting` : ''}</span>
          <b>{c.title}</b>
          {c.note && <span className="m">{c.note}</span>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className={`chip ${pending?.gate === 'delete' ? 'bad-btn' : 'primary'}`} onClick={() => props.answer(true)}>{c.yes}</button>
            <button type="button" className="chip" onClick={() => props.answer(false)}>{c.no}</button>
          </div>
        </div>
      )}
      {session.steps.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {session.steps.map((x) => <li key={x.n}><span>{x.summary}</span> <span className="m">· {statusText(x)}</span></li>)}
        </ol>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className="chip" disabled={!props.canUndoLast} title={props.undoLastTitle || 'Takes back only the latest AI step; press again for the one before'} onClick={props.undoLastPress}>Undo last step</button>
        <button type="button" className="chip" disabled={!props.canUndoAll} title="Takes back every AI step, back to the project before them" onClick={props.undoAllPress}>Undo all</button>
      </div>
    </section>
  );
}
