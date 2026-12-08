import { useMemo, useState } from 'react';
import { Modal } from './ui';
import type { Project } from '../types';
import { applyTurnIntoFull, faultDutyRows, turnIntoFullPreview } from '../model/turnIntoFull';

const kA = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : v.toFixed(1));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Turn into full project: what stays, what comes back and what is left to do, with the fault duty each breaker, isolator and busbar must meet. */
export default function TurnIntoFullDialog({ project, onConfirm, onStay, onKeepCopy }: {
  project: Project;
  /** The project as it becomes (one change, so one undo). */
  onConfirm: (next: Project) => void;
  onStay: () => void;
  /** Saves the project, as it is now, as its own short circuit study file; without it the choice is not offered. */
  onKeepCopy?: (study: Project) => Promise<void>;
}) {
  const preview = useMemo(() => turnIntoFullPreview(project), [project]);
  const rows = useMemo(() => faultDutyRows(project), [project]);
  // The fault duty table is for a study with fault points: a voltage drop or motor starting study has none unless some were marked.
  const showDuty = project.purpose === 'shortCircuit' || !!project.faultPoints?.length;
  const [suggest, setSuggest] = useState(false);
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { todo } = preview;
  const todos = [
    todo.outgoing || todo.incomers ? `${plural(todo.outgoing, 'outgoing breaker')} · ${plural(todo.incomers, 'board incomer')}` : '',
    todo.busbars || todo.boardsWithoutLoads ? `${plural(todo.busbars, 'busbar rating')} · loads of ${plural(todo.boardsWithoutLoads, 'board')}` : '',
    'Each with the fault duty it must meet (below)'
  ].filter(Boolean);

  async function go() {
    setBusy(true); setError('');
    try {
      if (keep && onKeepCopy) await onKeepCopy(project);
      onConfirm(applyTurnIntoFull(project, suggest));
    } catch (e) {
      setError(`The copy was not saved, so the project stays a short circuit study: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  }

  return (
    <Modal onClose={onStay} style={{ maxWidth: 760 }} onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <h3>Turn into full project — {project.name}</h3>
      <table className="bi-table compact">
        <thead><tr><th style={{ width: '34%' }}>Kept as drawn</th><th style={{ width: '33%' }}>Comes back</th><th>Left as to-do (not invented)</th></tr></thead>
        <tbody><tr>
          <td>{preview.kept.map((k) => <div key={k}>{k}</div>)}</td>
          <td><div>Tabs: {preview.comesBack.tabs.join(' · ')}</div><div>Fields: {preview.comesBack.fields.join(', ')}</div></td>
          <td>{todos.map((t) => <div key={t}>{t}</div>)}</td>
        </tr></tbody>
      </table>
      <label className="row" style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
        <input type="checkbox" checked={suggest} onChange={(e) => setSuggest(e.target.checked)} />
        <span><b>Suggest breakers from the fault level</b><br /><span className="m">Off by default. When ticked, each blank breaker gets the smallest Icu ≥ Ik″ and Icm ≥ ip from the database, marked suggested until you accept it. Ratings in A still need the loads.</span></span>
      </label>
      {onKeepCopy && (
        <label className="row" style={{ flexDirection: 'row', gap: 6 }}>
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span><b>Keep a copy as the short circuit study</b><br /><span className="m">Saves <i>{project.name} (study)</i> before the change.</span></span>
        </label>
      )}
      {showDuty && (
        <>
        <h4 style={{ margin: '12px 0 4px' }}>Fault duty the switchgear must meet</h4>
        <table className="bi-table compact">
          <thead><tr><th>Item</th><th>Where</th><th>Kind</th><th>Must break<br />Icu ≥ (kA)</th><th>Must make<br />Icm ≥ (kA)</th><th>Must withstand<br />Icw 1 s ≥ (kA)</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item}>
                <td><b>{r.item}</b></td>
                <td>{r.where}{r.busbarTotalKa !== undefined && ` (busbar ${kA(r.busbarTotalKa)} kA)`}</td>
                <td>{r.kind}</td><td>{kA(r.icuKa)}</td><td>{kA(r.icmKa)}</td><td>{kA(r.icwKa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="m">An isolator does not break a fault: it is checked on Icw (or the conditional rating with its upstream breaker), not Icu. Busbars are checked on Icw against the Ik″ of their own fault point.</p>
        </>
      )}
      {error && <p className="m" role="alert">{error}</p>}
      <div className="modal-actions"><span className="m">Undo (Ctrl+Z) turns it back while the project is open.</span><span className="sp" />
        <button type="button" className="chip" disabled={busy} onClick={onStay}>Stay a short circuit study</button>
        <button type="submit" className="chip primary" disabled={busy}>Turn into full project</button></div>
    </Modal>
  );
}
