import { useMemo, useState } from 'react';
import type { Project } from '../types';
import type { TxSizeList } from '../calc/sizeLists';
import { txGenPlanOf, txGenSizeList } from '../calc/txGen';
import { applyTransformers, mainBoards, mainOf, moveUnder, newTxKva, planTransformers, txSizeOptions, txTag } from '../model/transformers';
import { toggleIn } from '../util/sets';
import { SupplyConceptTable } from './docs/SupplyConcept';
import MvTransformersView from './MvTransformersView';
import type { MvRibbonTools } from './mvRibbon';


/** MV side → Transformers: every transformer of the project on the load schedule's grid, adding transformers from the project's size list
 * (one MDB each), and which panels each one feeds. */

/** Short name of the project's size list for the Add transformers line. */
const TX_LIST_NAMES: Record<TxSizeList, string> = { dewa: 'DEWA', market: 'Market standard', catalogue: 'Catalogue' };
export default function TransformersTab({ project, onChange, onCreate, onStatus, onOpenSchedule, onShowOnSld, onSettings, onRibbon }: {
  /** Publishes the ribbon's row tools (MV side tab). */
  onRibbon?: (t: MvRibbonTools | undefined) => void;
  project: Project;
  onChange: (p: Project) => void;
  onCreate: (next: Project, message: string) => void;
  onStatus: (m: string) => void;
  onOpenSchedule?: (boardId: string) => void;
  onShowOnSld?: (boardId: string) => void;
  onSettings?: () => void;
}) {
  const [kvas, setKvas] = useState<number[]>(() => [newTxKva(project), newTxKva(project)]);
  const [ties, setTies] = useState(false);
  const [perRmu, setPerRmu] = useState<1 | 2>(1);
  const [sub, setSub] = useState('');
  const plan = useMemo(() => planTransformers(project, kvas.map((kva) => ({ kva })), ties, perRmu, sub), [project, kvas, ties, perRmu, sub]);
  const mains = mainBoards(project);
  // Panels fed straight from a main board: these are moved between transformers.
  const firstLevel = project.boards.filter((b) => b.upstreamId && mains.some((m) => m.id === b.upstreamId));
  const [moveSel, setMoveSel] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState('');

  const setCount = (n: number) => setKvas(Array.from({ length: Math.max(0, Math.min(15, n)) }, (_, i) => kvas[i] ?? kvas[kvas.length - 1] ?? newTxKva(project)));
  function create() {
    if (plan.problems.length) return;
    onCreate(applyTransformers(project, plan), `${plan.boards.length} transformer${plan.boards.length > 1 ? 's' : ''} with ${plan.boards.map((b) => b.id).join(', ')}${plan.ties.length ? ` and ${plan.ties.length} bus tie(s)` : ''}`);
  }
  function move() {
    if (!target || !moveSel.size) return;
    onChange(moveUnder(project, [...moveSel], target));
    onStatus(`${moveSel.size} panel(s) now on ${txTag(project, target) ?? target} (${target}) — incomer lengths marked to check`);
    setMoveSel(new Set());
  }

  return (
    <>
    <MvTransformersView project={project} onChange={onChange} onStatus={onStatus} onOpenSchedule={onOpenSchedule} onShowOnSld={onShowOnSld} onSettings={onSettings} onRibbon={onRibbon} />
    <SupplyConceptTable project={project} heading={<h3 className="section-title flush">Transformers: concept to design <span className="m">— the load assessment, the space plan and this network side by side</span></h3>} />
    <div className="pp-cols tx-cols">
      <section className="card">
        <h4>Add transformers</h4>
        <p className="m">{TX_LIST_NAMES[txGenSizeList(txGenPlanOf(project))]} sizes, 11 / 0.415 kV. Each transformer feeds its own MDB.</p>
        <div className="form-kv">
          <label>Transformers<input className="bi-num" style={{ width: 70 }} inputMode="numeric" value={kvas.length} onChange={(e) => setCount(Number(e.target.value) || 0)} /></label>
          {kvas.map((k, i) => (
            <label key={i}>{plan.boards[i]?.id ?? `TX ${i + 1}`}<select value={k} onChange={(e) => setKvas(kvas.map((x, j) => (j === i ? Number(e.target.value) : x)))}>{txSizeOptions(project, k).map((v) => <option key={v} value={v}>{v} kVA</option>)}</select></label>
          ))}
        </div>
        <label>Substation<input className="bi-text" style={{ width: 130 }} value={sub} placeholder="e.g. SS-01" onChange={(e) => setSub(e.target.value)} /></label>
        <label>RMU<select value={perRmu} onChange={(e) => setPerRmu(Number(e.target.value) as 1 | 2)}><option value={1}>One RMU per transformer</option><option value={2}>One RMU for two transformers</option></select></label>
        <p className="m">{[...new Set(plan.boards.map((b) => b.rmu))].join(', ')}</p>
        <label className="row"><input type="checkbox" checked={ties} onChange={(e) => setTies(e.target.checked)} /> Bus tie between pairs (normally open)</label>
        {plan.problems.map((p) => <p key={p} className="bad">{p}</p>)}
        <button className="chip primary" disabled={!!plan.problems.length} onClick={create}>Create {kvas.length} transformer{kvas.length === 1 ? '' : 's'} + MDB{kvas.length === 1 ? '' : 's'}</button>
      </section>

      <section className="card">
        <h4>Move panels to another transformer</h4>
        {!firstLevel.length ? <p className="m">No panels fed from a main board yet.</p> : <>
          <div className="pp-table tx-move">
            <table className="bi-table compact">
              <thead><tr><th></th><th>Panel</th><th>Now on</th></tr></thead>
              <tbody>{firstLevel.map((b) => {
                const m = mainOf(project, b.id)!;
                return (
                  <tr key={b.id} className={moveSel.has(b.id) ? 'on' : ''}>
                    <td><input type="checkbox" checked={moveSel.has(b.id)} onChange={() => setMoveSel((s) => toggleIn(s, b.id))} /></td>
                    <td>{b.id}</td><td>{txTag(project, m.id) ?? '—'} · {m.id}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          <div className="pp-bar">
            <label>Move to<select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">—</option>{mains.map((m) => <option key={m.id} value={m.id}>{txTag(project, m.id) ?? 'no TX'} · {m.id}</option>)}</select></label>
            <button className="chip" disabled={!target || !moveSel.size} onClick={move}>Move {moveSel.size || ''}</button>
          </div>
          <p className="m">Everything below a moved panel goes with it. Its incomer cable length is marked to check.</p>
        </>}
      </section>

    </div>
    </>
  );
}
