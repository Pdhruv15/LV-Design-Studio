import { useMemo, useState, type MouseEvent } from 'react';
import type { Project } from '../types';
import { settingsOf } from '../types';
import type { TxSizeList } from '../calc/sizeLists';
import { sizeTransformers, txGenPlanOf, txGenSizeList } from '../calc/txGen';
import { applyTransformers, mainBoards, mainOf, moveUnder, newTxKva, planTransformers, setTransformer, txSizeOptions, txTag } from '../model/transformers';
import { toggleIn } from '../util/sets';
import { txUnits } from '../model/earthingPlan';
import { fmtFixed as fmt, txt } from '../util/format';
import { SupplyConceptTable } from './docs/SupplyConcept';
import { rmuChoices, rmuChoiceText, txRmu, txSubstation } from '../model/substations';
import { insertTransformerBelow } from '../model/substationGrid';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { useMvDialogs } from './MvEditDialogs';


/** MV side → Transformers: transformers from the project's size list (one MDB each) as cards with their loading and size, adding them, and
 * which panels each one feeds. */

/** Short name of the project's size list for the Add transformers line. */
const TX_LIST_NAMES: Record<TxSizeList, string> = { dewa: 'DEWA', market: 'Market standard', catalogue: 'Catalogue' };
export default function TransformersTab({ project, onChange, onCreate, onStatus, onOpenSchedule, onShowOnSld }: {
  project: Project;
  onChange: (p: Project) => void;
  onCreate: (next: Project, message: string) => void;
  onStatus: (m: string) => void;
  onOpenSchedule?: (boardId: string) => void;
  onShowOnSld?: (boardId: string) => void;
}) {
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const [kvas, setKvas] = useState<number[]>(() => [newTxKva(project), newTxKva(project)]);
  const [ties, setTies] = useState(false);
  const [perRmu, setPerRmu] = useState<1 | 2>(1);
  const [sub, setSub] = useState('');
  const plan = useMemo(() => planTransformers(project, kvas.map((kva) => ({ kva })), ties, perRmu, sub), [project, kvas, ties, perRmu, sub]);
  const mains = mainBoards(project);
  // An RMU feeds as many transformers as its configuration has tee-offs, 2 when none is entered (a board with N+1
  // counts its units); a full RRT or RRTT unit is offered as RRTT or RRTTT, and a new RMU starts as RRT.
  const units = useMemo(() => txUnits(project), [project]);
  function putOnRmu(mainId: string, value: string) {
    const r = txRmu(project, mainId, value);
    if (r.project !== project) onChange(r.project);
    if (r.message) onStatus(r.message);
  }
  function putInSubstation(mainId: string, value: string) {
    const r = txSubstation(project, mainId, value);
    if (r.project !== project) onChange(r.project);
    if (r.message) onStatus(r.message);
  }
  const rows = useMemo(() => { try { return sizeTransformers(project, { txBoards: [], sizeList: 'dewa', n1: [], includePfc: true, emergencyLoadingPct: 100, genBoards: {} }); } catch { return []; } }, [project]);
  const limit = settingsOf(project).transformerMaxLoadingPct;
  // Panels fed straight from a main board: these are moved between transformers.
  const firstLevel = project.boards.filter((b) => b.upstreamId && mains.some((m) => m.id === b.upstreamId));
  const [moveSel, setMoveSel] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState('');

  function cardMenu(e: MouseEvent<HTMLElement>, id: string, tag: string) {
    e.preventDefault();
    const insert = () => { const r = insertTransformerBelow(project, id); if (r.project !== project) onChange(r.project); onStatus(r.message); };
    setMenu({ x: e.clientX, y: e.clientY, title: `${tag} · ${id}`, items: [
      { label: 'Edit transformer…', onClick: () => dialogs.open({ kind: 'transformer', id }) },
      { label: 'Insert transformer below', onClick: insert },
      ...(onOpenSchedule || onShowOnSld ? ['separator' as const] : []),
      ...(onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(id) }] : []),
      ...(onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(id) }] : []),
      'separator',
      { label: 'Remove transformer…', danger: true, disabled: !project.boards.find((b) => b.id === id)?.sourceKva, onClick: () => dialogs.open({ kind: 'remove-tx', id }) }
    ] });
  }
  /** Double-click on the card itself (not on its boxes and buttons) opens the edit window. */
  const cardOpen = (e: MouseEvent<HTMLElement>, id: string) => { if (!(e.target as HTMLElement).closest('select,input,button,label')) dialogs.open({ kind: 'transformer', id }); };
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

      <section className="card mv-tx-section">
        <h4>Transformers</h4>
        {!mains.length && <p className="m">No main boards yet.</p>}
        <div className="mv-tx-cards">{mains.map((m) => {
          const r = rows.find((x) => x.board.id === m.id);
          const pct = r?.loadingPct;
          const feeds = project.boards.filter((b) => b.upstreamId === m.id).length;
          const tag = txTag(project, m.id);
          const need = r?.recommendedKva && r.split === 1 && r.recommendedKva !== m.sourceKva ? r.recommendedKva : undefined;
          return (
            <article key={m.id} className="mv-tx-card" aria-label={`${tag ?? 'No transformer'} · ${m.id}`} onContextMenu={(e) => cardMenu(e, m.id, tag ?? 'No transformer')} onDoubleClick={(e) => cardOpen(e, m.id)}>
              <header><b>{tag ?? <span className="warn">No transformer</span>}</b> <span className="m">· {m.id}</span></header>
              <div className="form-kv">
                <label>kVA<select aria-label={`${m.id} kVA`} value={m.sourceKva ?? ''} onChange={(e) => onChange(setTransformer(project, m.id, e.target.value ? Number(e.target.value) : undefined))}><option value="">—</option>{txSizeOptions(project, m.sourceKva).map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
                <label>Substation<input className="bi-text" style={{ width: 90 }} aria-label={`${m.id} substation`} defaultValue={m.substation ?? ''} key={`${m.id}-${m.substation ?? ''}`} placeholder="—" onBlur={(e) => e.target.value.trim() !== (m.substation ?? '') && putInSubstation(m.id, e.target.value)} /></label>
                <label>RMU<select aria-label={`${m.id} RMU`} value={m.rmu?.trim() ?? ''} onChange={(e) => putOnRmu(m.id, e.target.value)}><option value="">—</option>{rmuChoices(project, m.id, units).map((c) => <option key={c.name} value={c.name} disabled={c.full && !c.grow && !c.current}>{rmuChoiceText(c)}</option>)}<option value="+">New RMU (starts as RRT)</option></select></label>
              </div>
              <dl className="mv-tx-stats">
                <dt>Demand</dt><dd>{txt.power(r?.demandKva)}</dd>
                <dt>Loading</dt><dd className={pct === undefined ? 'm' : pct > limit ? 'bad' : 'ok'}>{pct === undefined ? '—' : `${fmt(pct, 1)} %`}</dd>
                <dt>Size needed</dt><dd>{r?.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : ''}${r.recommendedKva} kVA` : '—'}</dd>
                <dt>Feeds</dt><dd>{feeds} panel{feeds === 1 ? '' : 's'}</dd>
              </dl>
              {need && <button className="chip" onClick={() => onChange(setTransformer(project, m.id, need))} title={`Set ${m.id}'s transformer to ${need} kVA`}>Use {need} kVA</button>}
            </article>
          );
        })}</div>
        <p className="m">Loading limit {limit} % (Project settings). Size needed includes future growth and that limit.</p>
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
    {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
    {dialogs.node}
    </>
  );
}
