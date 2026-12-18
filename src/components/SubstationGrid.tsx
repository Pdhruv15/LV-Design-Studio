import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import type { Project } from '../types';
import { rmuWays } from '../calc/hvSupply';
import { addTransformerOnRmu } from '../model/mvGrow';
import { assignSubstationLoop } from '../model/mvLoops';
import { renameRmu } from '../model/rmuEdit';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { useMvDialogs } from './MvEditDialogs';
import { createSubstation, insertTransformerBelow, pruneEmptySubstations, ratingText, statusOf, substationGrid, type GridRmu, type GridSubstation, type GridTx } from '../model/substationGrid';
import { renameSubstation, rmuConfig } from '../model/substations';
import { setTransformer, txSizeOptions } from '../model/transformers';
import { fmtFixed as fmt } from '../util/format';

const kva = (v?: number) => (v === undefined ? '—' : fmt(v, 0));
const pctText = (v?: number) => (v === undefined ? '—' : `${fmt(v, 1)} %`);
const CONFIGS = ['RRT', 'RRTT', 'RRTTT'];

interface Opt { value: string; label: string; disabled?: boolean }

/** A cell (or a part of one) that reads as plain text and edits in place: a character, Enter or F2 starts (double-click too, unless `dbl` opens a window)
 * it; Enter or Tab commits (Tab goes on to the next editable cell), Esc cancels. A list shows only while editing. */
function Ed({ as: Tag = 'td', display, value, kind, options, label, onCommit, className, rowSpan, blank, dbl }: {
  as?: 'td' | 'span'; display: ReactNode; value: string; kind: 'text' | 'number' | 'list'; options?: Opt[]; label: string;
  onCommit: (v: string) => void; className?: string; rowSpan?: number; blank?: boolean;
  /** A double-click opens the row's edit window (the row handler reads this) instead of editing in place. */
  dbl?: 'sub' | 'rmu' | 'tx';
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [active, setActive] = useState(-1);
  const el = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = useRef(false);
  const caretEnd = useRef(false);

  useEffect(() => {
    if (!editing) return;
    const i = input.current;
    if (!i) return;
    i.focus();
    if (caretEnd.current) i.setSelectionRange(i.value.length, i.value.length); else i.select();
  }, [editing]);

  function start(first?: string) {
    open.current = true;
    caretEnd.current = first !== undefined;
    setDraft(first !== undefined && kind !== 'list' ? first : value);
    setActive(kind === 'list' ? Math.max(0, options?.findIndex((o) => o.value === value) ?? 0) : -1);
    setEditing(true);
  }
  function finish(v: string | undefined, move?: 1 | -1) {
    if (!open.current) return;
    open.current = false;
    setEditing(false);
    if (v !== undefined && v !== value) onCommit(v);
    const table = el.current?.closest('table');
    if (move && table) {
      const all = [...table.querySelectorAll<HTMLElement>('[data-editable]')];
      const next = all[all.indexOf(el.current!) + move];
      if (next) { next.focus(); return; }
    }
    el.current?.focus();
  }
  const chosen = (): string | undefined => {
    if (kind === 'list') { const o = options?.[active]; return o && !o.disabled ? o.value : undefined; }
    if (kind === 'number' && active >= 0 && options?.[active] && !options[active].disabled) return options[active].value;
    return draft;
  };
  function inputKey(e: KeyboardEvent<HTMLInputElement>) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(chosen()); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(undefined); }
    else if (e.key === 'Tab') { e.preventDefault(); finish(chosen(), e.shiftKey ? -1 : 1); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options?.length) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      let i = active;
      for (let n = 0; n < options.length; n++) { i = (i + step + options.length) % options.length; if (!options[i].disabled) break; }
      setActive(i);
    }
  }
  function cellKey(e: KeyboardEvent<HTMLElement>) {
    if (editing || e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); start(); }
    else if (e.key.length === 1) { e.preventDefault(); start(e.key); }
  }
  return (
    <Tag
      ref={el as never} rowSpan={Tag === 'td' ? rowSpan : undefined} className={`mv-ed${editing ? ' editing' : ''}${className ? ` ${className}` : ''}`}
      tabIndex={0} data-editable="" data-blank={blank ? '' : undefined} data-dbl={dbl} aria-label={label}
      onKeyDown={cellKey} onDoubleClick={() => { if (!editing && !dbl) start(); }}
    >
      {editing ? (
        <>
          <input ref={input} className="mv-ed-in" aria-label={label} value={kind === 'list' ? (options?.[active]?.label ?? value) : draft} readOnly={kind === 'list'}
            inputMode={kind === 'number' ? 'decimal' : undefined} onChange={(e) => { setDraft(e.target.value); setActive(-1); }} onKeyDown={inputKey} onBlur={() => finish(chosen())} />
          {options && (
            <ul className="mv-pop" role="listbox" aria-label={label}>
              {options.map((o, i) => (
                <li key={o.value} role="option" aria-selected={i === active} aria-disabled={o.disabled || undefined} className={`${i === active ? 'on' : ''}${o.disabled ? ' off' : ''}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => { if (!o.disabled) finish(o.value); }}>{o.label}</li>
              ))}
            </ul>
          )}
        </>
      ) : display}
    </Tag>
  );
}

type Sel = { board?: string; rmu?: string } | undefined;

/** MV side → Substations: one row per transformer under merged substation, loop and RMU cells, with the substation's
 * totals; names, loop, RMU configuration and kVA edit in place. */
export default function SubstationGrid({ project, onChange, onStatus, onOpenSchedule, onShowOnSld, focus, focusKey, onShowAll }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  onOpenSchedule?: (boardId: string) => void; onShowOnSld?: (boardId: string) => void;
  /** The substation the left tree picked: its rows are marked and scrolled to; "Show all" clears it. */
  focus?: string; focusKey?: number; onShowAll?: () => void;
}) {
  const data = useMemo(() => substationGrid(project), [project]);
  const [sel, setSel] = useState<Sel>();
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus) host.current?.querySelector('tr.focus')?.scrollIntoView?.({ block: 'nearest' }); }, [focus, focusKey]);
  const latest = useRef({ project, onChange });
  latest.current = { project, onChange };
  // Substations with nothing in them are dropped when this tab or the page is left (one undo step).
  useEffect(() => () => {
    const { project: p, onChange: change } = latest.current;
    const pruned = pruneEmptySubstations(p);
    if (pruned !== p) change(pruned);
  }, []);

  const loopOptions: Opt[] = [{ value: '', label: 'None' }, ...(project.mvLoops ?? []).map((l) => ({ value: l.id, label: l.name }))];
  const apply = (p: Project, message?: string) => { if (p !== project) { onChange(p); if (message) onStatus(message); } };

  function insert(target: Sel = sel) {
    if (target?.board) {
      const r = insertTransformerBelow(project, target.board);
      if (r.project === project) { onStatus(r.message); return; }
      onChange(r.project); onStatus(r.message);
      setSel(r.select ? { board: r.select.id } : target);
    } else if (target?.rmu) {
      const r = addTransformerOnRmu(project, target.rmu);
      if (r.project === project) { onStatus(r.message); return; }
      onChange(r.project); onStatus(r.message);
      setSel(r.select ? { board: r.select.id } : target);
    } else onStatus('Select a transformer row first');
  }
  /** Right-click on a row: the row is selected and its menu opens where the pointer is. */
  function rowMenu(e: MouseEvent<HTMLElement>, s: GridSubstation, m: GridRmu, t?: GridTx) {
    e.preventDefault();
    const target: Sel = t ? { board: t.boardId } : m.name ? { rmu: m.name } : undefined;
    setSel(target);
    const id = t?.boardId;
    const items: MvMenuItem[] = [
      { label: 'Edit substation…', disabled: !s.named, onClick: () => dialogs.open({ kind: 'substation', name: s.name }) },
      { label: 'Edit transformer…', disabled: !id, onClick: () => id && dialogs.open({ kind: 'transformer', id }) },
      { label: 'Edit RMU…', disabled: !m.name, onClick: () => m.name && dialogs.open({ kind: 'rmu', name: m.name }) },
      'separator',
      { label: 'Insert transformer below', shortcut: '⌘↵', disabled: !target, onClick: () => insert(target) },
      { label: 'Duplicate transformer', disabled: !id, onClick: () => insert(target) },
      ...(id && (onOpenSchedule || onShowOnSld) ? ['separator' as const] : []),
      ...(id && onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(id) }] : []),
      ...(id && onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(id) }] : []),
      'separator',
      { label: 'Remove transformer…', danger: true, disabled: !id, onClick: () => id && dialogs.open({ kind: 'remove-tx', id }) }
    ];
    setMenu({ x: e.clientX, y: e.clientY, title: t ? `${t.tag ?? t.boardId} · ${t.boardId}` : m.name ?? s.name, items });
  }
  /** Double-click: the window of the cell's own part of the row (substation, RMU or transformer). */
  function rowOpen(e: MouseEvent<HTMLElement>, s: GridSubstation, m: GridRmu, t?: GridTx) {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement) return;
    const part = el.closest('td')?.dataset.dbl;
    if (part === 'sub' && s.named) dialogs.open({ kind: 'substation', name: s.name });
    else if (part === 'rmu' && m.name) dialogs.open({ kind: 'rmu', name: m.name });
    else if (part === 'tx' && t) dialogs.open({ kind: 'transformer', id: t.boardId });
  }
  function rowKey(e: KeyboardEvent<HTMLElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); insert(); }
  }

  function substationCells(s: GridSubstation, rows: number) {
    const named = s.named;
    return [
      <td key="ss" rowSpan={rows} className="mv-merge" data-dbl="sub">
        {named ? <Ed as="span" label={`Substation, ${s.name}`} dbl="sub" kind="text" value={s.name} display={<b>{s.name}</b>}
          onCommit={(v) => { const r = renameSubstation(project, s.name, v); if (r.problem) onStatus(r.problem); else apply(r.project, `Renamed ${s.name} to ${v.trim()} (undo with ⌘Z)`); }} /> : <span className="m">{s.name}</span>}
      </td>,
      <td key="loop" rowSpan={rows} className="mv-merge" data-dbl="sub">
        {named && (project.mvLoops ?? []).length ? <Ed as="span" label={`Loop, ${s.name}`} dbl="sub" kind="list" options={loopOptions} value={s.loopId ?? ''} display={s.loopName ?? <span className="m">None</span>}
          onCommit={(v) => apply(assignSubstationLoop(project, s.name, v || undefined), `${s.name} is on ${v ? loopOptions.find((o) => o.value === v)?.label : 'no loop'} (undo with ⌘Z)`)} /> : <span className="m">—</span>}
      </td>
    ];
  }
  function rmuCell(m: GridRmu, rows: number) {
    if (!m.name) return <td rowSpan={rows} className="mv-merge" data-dbl="rmu" />;
    const name = m.name;
    const configOptions: Opt[] = CONFIGS.map((c) => ({ value: c, label: c, disabled: rmuWays(c).tOff < m.used }));
    return (
      <td rowSpan={rows} className="mv-merge" data-dbl="rmu">
        <Ed as="span" label={`RMU, ${name}`} dbl="rmu" kind="text" value={name} display={<b>{name}</b>}
          onCommit={(v) => { const r = renameRmu(project, name, v); if (r.problem) onStatus(r.problem); else apply(r.project, `Renamed ${name} to ${v.trim()} (undo with ⌘Z)`); }} />
        {' · '}
        <Ed as="span" label={`RMU configuration, ${name}`} dbl="rmu" kind="list" options={configOptions} value={m.config ?? ''} display={m.config ?? <span className="m">—</span>}
          onCommit={(v) => apply(rmuConfig(project, name, v).project, `${name} is now ${v} (undo with ⌘Z)`)} />
        {m.tOffs !== undefined && <div className="m mv-sub">{m.used} of {m.tOffs} ways{m.used >= m.tOffs ? ' · full' : ''}</div>}
      </td>
    );
  }
  function totalCells(s: GridSubstation, rows: number) {
    const t = s.total;
    const st = statusOf(t, data.limitPct);
    const cls = st.text === '✓' ? 'ok' : st.text === '—' || st.text === 'single unit' ? 'warn' : 'bad';
    const units = t.transformers.reduce((n, x) => n + x.units, 0);
    return [
      <td key="n" rowSpan={rows} className="mv-merge r">{units || '—'}</td>,
      <td key="i" rowSpan={rows} className="mv-merge r">{kva(t.installedKva || undefined)}</td>,
      <td key="f" rowSpan={rows} className="mv-merge r">{kva(t.firmKva)}</td>,
      <td key="d" rowSpan={rows} className="mv-merge r">{t.transformers.length ? kva(t.demandKva) : '—'}</td>,
      <td key="l" rowSpan={rows} className={`mv-merge r ${t.loadingPct === undefined ? 'm' : t.loadingPct > data.limitPct ? 'bad' : 'ok'}`}>{pctText(t.loadingPct)}</td>,
      <td key="n1" rowSpan={rows} className={`mv-merge r ${t.n1LoadingPct === undefined ? 'm' : t.n1LoadingPct > 100 ? 'warn' : 'ok'}`}>{pctText(t.n1LoadingPct)}</td>,
      <td key="a" rowSpan={rows} className="mv-merge r">{t.mvCurrentA === undefined ? '—' : fmt(t.mvCurrentA, 1)}</td>,
      <td key="s" rowSpan={rows} className={`mv-merge ${cls}`} title={st.reason}>{st.text}</td>
    ];
  }

  const body: ReactNode[] = [];
  data.substations.forEach((s, si) => {
    const isFocus = !!focus && s.named && s.name.trim().toLowerCase() === focus.trim().toLowerCase();
    if (collapsed) {
      const t = s.total;
      const st = statusOf(t, data.limitPct);
      const txs = s.rmus.flatMap((m) => m.txs);
      body.push(
        <tr key={`c${si}`} className={isFocus ? 'focus' : undefined}>
          <td><b>{s.name}</b></td><td>{s.loopName ?? '—'}</td><td>{s.rmus.filter((m) => m.name).map((m) => [m.name, m.config].filter(Boolean).join(' · ')).join(', ') || '—'}</td>
          <td />
          <td>{txs.map((x) => x.tag ?? '—').join(', ') || '—'}</td>
          <td className="r">{ratingText(txs) || '—'}</td>
          <td className="r">{txs.reduce((n, x) => n + x.units, 0) || '—'}</td>
          <td>{txs.map((x) => x.feeds).join(', ') || '—'}</td>
          <td className="r">{txs.length ? kva(t.demandKva) : '—'}</td>
          <td className="r">{pctText(t.loadingPct)}</td>
          <td className="r">{txs.reduce((n, x) => n + x.units, 0) || '—'}</td>
          <td className="r">{kva(t.installedKva || undefined)}</td><td className="r">{kva(t.firmKva)}</td><td className="r">{txs.length ? kva(t.demandKva) : '—'}</td>
          <td className="r">{pctText(t.loadingPct)}</td><td className="r">{pctText(t.n1LoadingPct)}</td><td className="r">{t.mvCurrentA === undefined ? '—' : fmt(t.mvCurrentA, 1)}</td>
          <td title={st.reason}>{st.text}</td>
        </tr>
      );
      return;
    }
    let first = true;
    const emptyRmus = s.rmus.length ? s.rmus : [{ txs: [], used: 0 } as GridRmu];
    emptyRmus.forEach((m, mi) => {
      const rows = Math.max(1, m.txs.length);
      for (let ti = 0; ti < rows; ti++) {
        const t = m.txs[ti];
        const selected = t ? sel?.board === t.boardId : !!m.name && sel?.rmu === m.name && !sel?.board;
        body.push(
          <tr key={`s${si}-${mi}-${ti}`} tabIndex={-1} className={[selected ? 'on' : '', isFocus ? 'focus' : ''].filter(Boolean).join(' ') || undefined} aria-selected={selected}
            onClick={() => setSel(t ? { board: t.boardId } : m.name ? { rmu: m.name } : undefined)} onFocus={() => setSel(t ? { board: t.boardId } : m.name ? { rmu: m.name } : undefined)} onKeyDown={rowKey} onContextMenu={(e) => rowMenu(e, s, m, t)} onDoubleClick={(e) => rowOpen(e, s, m, t)}>
            {first && substationCells(s, s.rowCount)}
            {ti === 0 && rmuCell(m, rows)}
            {t ? <>
              <td data-dbl="tx">{t.way}</td>
              <td data-dbl="tx">{t.tag ?? '—'}</td>
              <Ed label={`Rating kVA, ${t.tag ?? t.boardId}`} dbl="tx" kind="number" className="r" value={t.kva ? String(t.kva) : ''} display={kva(t.kva)}
                options={txSizeOptions(project, t.kva).map((k) => ({ value: String(k), label: fmt(k, 0) }))}
                onCommit={(v) => {
                  const n = Number(v.replace(/,/g, ''));
                  if (!Number.isFinite(n) || n <= 0) { onStatus('Enter a rating in kVA'); return; }
                  apply(setTransformer(project, t.boardId, n), `${t.tag ?? t.boardId} is now ${fmt(n, 0)} kVA (undo with ⌘Z)`);
                }} />
              <td className="r" data-dbl="tx">{t.units}</td>
              <td data-dbl="tx">{t.feeds}</td>
              <td className="r" data-dbl="tx">{kva(t.demandKva)}</td>
              <td data-dbl="tx" className={`r ${t.loadingPct === undefined ? 'm' : t.loadingPct > data.limitPct ? 'bad' : ''}`}>{pctText(t.loadingPct)}</td>
            </> : <><td /><td /><td /><td /><td /><td /><td /></>}
            {first && totalCells(s, s.rowCount)}
          </tr>
        );
        first = false;
      }
    });
  });

  const tot = data.total;
  const warnings = data.substations.filter((s) => statusOf(s.total, data.limitPct).text !== '✓').length;
  return (
    <section className="card mv-grid-card">
      <h4>Substations</h4>
      <div className="mv-toolbar" role="toolbar" aria-label="Substation tools">
        <span className="m">Add:</span>
        <button type="button" className="chip" onClick={() => host.current?.querySelector<HTMLElement>('[data-blank]')?.focus()}>Substation</button>
        <button type="button" className="chip" onClick={() => insert()} title="Ctrl+Enter on a selected row">Transformer to selected</button>
        <span className="m">Tools:</span>
        <button type="button" className="chip" aria-pressed={collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? 'Expand' : 'Collapse to substations'}</button>
        {focus && onShowAll && <button type="button" className="chip" title={`${focus} is marked in the grid`} onClick={onShowAll}>Show all</button>}
      </div>
      <p className="m">Loading limit {data.limitPct} % · N−1 = largest unit out · up to 3 transformers per RMU (RRTTT)</p>
      <div className="pp-table" ref={host}>
        <table className="bi-table compact mv-grid" aria-label="Substations">
          <thead>
            <tr className="mv-groups"><th colSpan={3}>Substation</th><th colSpan={7}>Transformers (one row each)</th><th colSpan={8}>Substation total</th></tr>
            <tr>
              <th>Substation</th><th>Loop</th><th>RMU · config</th>
              <th>Way</th><th>Tag</th><th>Rating kVA</th><th>Qty</th><th>Feeds</th><th>Demand kVA</th><th>Loading</th>
              <th>No.</th><th>Installed kVA</th><th title="With the largest unit out">Firm N−1 kVA</th><th>Demand kVA</th><th>Loading</th><th>N−1 loading</th><th>MV A</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {body}
            {!collapsed && (
              <tr className="mv-blank">
                <td><Ed as="span" blank label="New substation" kind="text" value="" display={<span className="m">Add substation…</span>}
                  onCommit={(v) => { const r = createSubstation(project, v); if (r.problem) onStatus(r.problem); else apply(r.project, `${r.name} added (undo with ⌘Z)`); }} /></td>
                {Array.from({ length: 17 }, (_, i) => <td key={i} />)}
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <th>Total · {data.substations.filter((s) => s.named).length} substations</th><th className="r">{data.loops || '—'}</th><th className="r">{tot.rmus}</th>
              <th colSpan={7} />
              <th className="r">{tot.transformers}</th><th className="r">{kva(tot.installedKva || undefined)}</th><th /><th className="r">{kva(tot.demandKva)}</th>
              <th className="r">{pctText(tot.loadingPct)}</th><th /><th className="r">{tot.mvCurrentA === undefined ? '—' : fmt(tot.mvCurrentA, 1)}</th>
              <th>{warnings ? `${warnings} to check` : '✓'}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </section>
  );
}
