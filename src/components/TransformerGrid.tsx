import { useMemo, useState, type MouseEvent } from 'react';
import type { Project } from '../types';
import type { TxSizeList } from '../calc/sizeLists';
import { projectTxSizes, txGenPlanOf, txGenSizeList } from '../calc/txGen';
import { VECTOR_GROUPS } from '../calc/transformerVoltage';
import { txUnits } from '../model/earthingPlan';
import { FLAG_TEXT, editTxCell, sameRatingInSubstation, transformerGrid, applySizeNeeded, type TxGridField, type TxGridFlag, type TxGridRow } from '../model/transformerGrid';
import { insertTransformerBelow } from '../model/substationGrid';
import { rmuChoiceText, rmuChoices, substationNames, txRmu, txSubstation } from '../model/substations';
import { fmtFixed as fmt } from '../util/format';
import { Ed, type Opt } from './mvCells';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';

const kva = (v?: number) => (v === undefined ? '—' : fmt(v, 0));
const pctText = (v?: number) => (v === undefined ? '—' : `${fmt(v, 1)} %`);
const LIST_NAMES: Record<TxSizeList, string> = { dewa: 'DEWA', market: 'Market standard', catalogue: 'Catalogue' };
type Filter = 'all' | TxGridFlag;
const FILTERS: [Filter, string][] = [['all', 'All'], ['over', 'Over limit'], ['oversized', 'Oversized'], ['n1', 'N−1 over']];

/** MV side → Transformers: one table of every transformer (RMU transformers, generator and PV step-up transformers, grid
 * intake transformers) with its loading and the size needed. Rating, impedance, X/R, tap and vector group edit in place. */
export default function TransformerGrid({ project, onChange, onStatus, onOpenSchedule, onShowOnSld }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  onOpenSchedule?: (boardId: string) => void; onShowOnSld?: (boardId: string) => void;
}) {
  const data = useMemo(() => transformerGrid(project), [project]);
  const sizes = useMemo(() => projectTxSizes(project), [project]);
  const units = useMemo(() => txUnits(project), [project]);
  const [sel, setSel] = useState<string>();
  const [filter, setFilter] = useState<Filter>('all');
  const [ss, setSs] = useState('');
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const apply = (r: { project: Project; message: string; problem?: string }) => {
    if (r.problem) { onStatus(r.problem); return; }
    if (r.project !== project) onChange(r.project);
    if (r.message) onStatus(r.message);
  };
  const selected = data.rows.find((r) => r.key === sel);
  const shown = data.rows.filter((r) => (filter === 'all' || r.flags.includes(filter)) && (!ss || r.substation === ss));
  const t = data.totals;

  function menuItems(r: TxGridRow): MvMenuItem[] | undefined {
    if (r.kind === 'step-up') return mvSourceMenu(project, r.id, onChange, onStatus, dialogs.open);
    if (r.kind !== 'step-down') return undefined;
    const insert = () => { const x = insertTransformerBelow(project, r.id); if (x.project !== project) onChange(x.project); onStatus(x.message); };
    return [
      { label: 'Edit transformer…', onClick: () => dialogs.open({ kind: 'transformer', id: r.id }) },
      { label: 'Insert transformer below', onClick: insert },
      { label: 'Use size needed', disabled: !r.recommendedKva || r.split > 1, onClick: () => apply(applySizeNeeded(project, r.id)) },
      { label: `Same rating for all in ${r.substation ?? 'substation'}`, disabled: !r.substation || !r.kva, onClick: () => apply(sameRatingInSubstation(project, r.id)) },
      ...(onOpenSchedule || onShowOnSld ? ['separator' as const] : []),
      ...(onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(r.id) }] : []),
      ...(onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(r.id) }] : []),
      'separator',
      { label: 'Remove transformer…', danger: true, disabled: !r.kva, onClick: () => dialogs.open({ kind: 'remove-tx', id: r.id }) }
    ];
  }
  function rowMenu(e: MouseEvent<HTMLElement>, r: TxGridRow) {
    const items = menuItems(r);
    if (!items) return;
    e.preventDefault();
    setSel(r.key);
    setMenu({ x: e.clientX, y: e.clientY, title: `${r.tag} · ${r.id}`, items });
  }
  function rowOpen(e: MouseEvent<HTMLElement>, r: TxGridRow) {
    if (e.target instanceof HTMLInputElement) return;
    if (r.kind === 'step-down') dialogs.open({ kind: 'transformer', id: r.id });
    else if (r.kind === 'step-up') dialogs.open({ kind: 'generator', id: r.id });
  }

  const num = (r: TxGridRow, field: TxGridField, value: number | undefined, grey: boolean, label: string, options?: Opt[]) => (
    <Ed label={`${label}, ${r.tag}`} dbl="tx" kind="number" className={`r${grey ? ' m' : ''}`} value={value === undefined || grey ? '' : String(value)} display={value === undefined ? '—' : field === 'kva' ? fmt(value, 0) : String(+value.toFixed(2))}
      options={options} onCommit={(v) => apply(editTxCell(project, r, field, v))} />
  );
  function rowCells(r: TxGridRow) {
    const step = r.kind === 'step-down';
    const sizeOpts: Opt[] = sizes.map((k) => ({ value: String(k), label: `${fmt(k, 0)}${k === r.kva ? ' · now' : ''}${k === r.recommendedKva && r.split === 1 ? ' · needed' : ''}` }));
    const vectors = [...new Set([r.vector, ...VECTOR_GROUPS])].map((v) => ({ value: v, label: v }));
    const subOpts: Opt[] = [{ value: '', label: '—' }, ...substationNames(project).map((n) => ({ value: n, label: n }))];
    const rmuOpts: Opt[] = step ? [{ value: '', label: '—' }, ...rmuChoices(project, r.id, units).map((c) => ({ value: c.name, label: rmuChoiceText(c), disabled: c.full && !c.grow && !c.current })), { value: '+', label: 'New RMU (starts as RRT)' }] : [];
    const bad = r.flags.includes('over');
    return <>
      <td><b>{r.tag}</b></td>
      {step
        ? <Ed label={`Substation, ${r.tag}`} dbl="tx" kind="list" options={subOpts} value={r.substation ?? ''} display={r.substation ?? <span className="m">—</span>}
            onCommit={(v) => apply(txSubstation(project, r.id, v))} />
        : <td><span className="m">—</span></td>}
      {step
        ? <Ed label={`RMU, ${r.tag}`} dbl="tx" kind="list" options={rmuOpts} value={r.rmu ?? ''} display={r.where}
            onCommit={(v) => apply(txRmu(project, r.id, v))} />
        : <td>{r.where}</td>}
      <td>{r.feeds}</td>
      {num(r, 'kva', r.kva, false, 'Rating kVA', r.kind === 'step-down' ? sizeOpts : undefined)}
      <td className="r">{r.units}</td>
      <td>{r.ratio}</td>
      <td>{r.direction}</td>
      {step
        ? <Ed label={`Vector group, ${r.tag}`} dbl="tx" kind="list" options={vectors} value={r.vector} className={r.vectorDefault ? 'm' : undefined} display={r.vector}
            onCommit={(v) => apply(editTxCell(project, r, 'vector', v))} />
        : <td className={r.vectorDefault ? 'm' : undefined}>{r.vector}</td>}
      {num(r, 'zPct', r.zPct, r.zDefault, 'Impedance %')}
      {num(r, 'xr', r.xr, r.xrDefault, 'X/R')}
      {step ? num(r, 'tapPct', r.tapPct, false, 'Tap %') : <td className="r m">—</td>}
      <td className="r">{kva(r.demandKva)}</td>
      <td className={`r ${r.loadingPct === undefined ? 'm' : bad ? 'bad' : ''}`}>{pctText(r.loadingPct)}</td>
      <td className="r">{r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : ''}${fmt(r.recommendedKva, 0)}` : '—'}</td>
      <td className={r.flags.length ? 'bad' : 'ok'}>{r.flags.length ? r.flags.map((f) => FLAG_TEXT[f]).join(' · ') : '✓'}</td>
    </>;
  }

  const warned = t.flagged.over + t.flagged.oversized + t.flagged.n1;
  return (
    <section className="card mv-grid-card">
      <h4>Transformers</h4>
      <div className="mv-toolbar" role="toolbar" aria-label="Transformer tools">
        <button type="button" className="chip" disabled={selected?.kind !== 'step-down'} onClick={() => selected && apply(applySizeNeeded(project, selected.id))}>Use size needed (selected)</button>
        <button type="button" className="chip" disabled={selected?.kind !== 'step-down'} onClick={() => selected && apply(sameRatingInSubstation(project, selected.id))}>Same rating for substation</button>
        <span className="m">Show:</span>
        {FILTERS.map(([id, label]) => <button key={id} type="button" className="chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
        <Ed as="span" label="Substation filter" kind="list" options={[{ value: '', label: 'All substations' }, ...substationNames(project).map((n) => ({ value: n, label: n }))]} value={ss}
          display={<span className="chip">Substation: {ss || 'All'}</span>} onCommit={setSs} />
      </div>
      <p className="m">Sizes: {LIST_NAMES[txGenSizeList(txGenPlanOf(project))]} (Project settings) · loading limit {data.limitPct} %</p>
      {!data.rows.length && <p className="m">No transformers yet.</p>}
      <div className="pp-table">
        <table className="bi-table compact mv-grid" aria-label="Transformers">
          <thead>
            <tr className="mv-groups"><th rowSpan={2}>Tag</th><th colSpan={3}>Where</th><th colSpan={8}>Rating and build</th><th colSpan={4}>Loading</th></tr>
            <tr>
              <th>Substation</th><th>RMU · way</th><th>Feeds</th>
              <th>kVA</th><th>Units</th><th>Ratio kV</th><th>Direction</th><th>Vector</th><th>Z %</th><th>X/R</th><th>Tap %</th>
              <th>Demand kVA</th><th>Loading</th><th>Size needed</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.key} tabIndex={-1} className={sel === r.key ? 'on' : undefined} aria-selected={sel === r.key}
                onClick={() => setSel(r.key)} onFocus={() => setSel(r.key)} onContextMenu={(e) => rowMenu(e, r)} onDoubleClick={(e) => rowOpen(e, r)}>
                {rowCells(r)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={4}>Total · {t.counts['step-down']} RMU{t.counts['step-up'] ? ` · ${t.counts['step-up']} step-up` : ''}{t.counts.intake ? ` · ${t.counts.intake} intake` : ''}</th>
              <th className="r" title="Installed kVA">{kva(t.installedKva || undefined)}</th><th colSpan={7} />
              <th className="r">{kva(t.demandKva || undefined)}</th><th className="r">{pctText(t.loadingPct)}</th><th />
              <th>{warned ? [t.flagged.over && `${t.flagged.over} over limit`, t.flagged.oversized && `${t.flagged.oversized} oversized`, t.flagged.n1 && `${t.flagged.n1} N−1 over`].filter(Boolean).join(' · ') : '✓'}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </section>
  );
}
