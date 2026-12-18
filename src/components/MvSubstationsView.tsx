import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Project } from '../types';
import { applyMvSubstationEdits, buildMvSubstationSheet } from '../docs/mvSubstationSheet';
import { addMvLoop } from '../model/mvLoops';
import { addRmu, addTransformerOnRmu } from '../model/mvGrow';
import { insertTransformerBelow, pruneEmptySubstations, statusOf } from '../model/substationGrid';
import { revisionStamp } from '../model/revisions';
import { fmtFixed as fmt } from '../util/format';
import ClassicGrid, { type ClassicGridHandle } from './grid/ClassicGrid';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { useMvDialogs } from './MvEditDialogs';

const key = (s: string) => s.trim().toLowerCase();

/** MV side → Substations as a form on the load schedule's grid: project header, the grid (a section per loop, one row per
 * transformer under merged substation and RMU cells), then the totals line. Names, ring order, RMU name and
 * configuration and the kVA edit in the cells; the other parts open in the Edit windows. */
export default function MvSubstationsView({ project, onChange, onStatus, onOpenSchedule, onShowOnSld, focus, focusKey, onShowAll, loop, onSettings }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  onOpenSchedule?: (boardId: string) => void; onShowOnSld?: (boardId: string) => void;
  /** The substation the left tree picked: its first cell is focused and scrolled to; "Show all" clears it. */
  focus?: string; focusKey?: number; onShowAll?: () => void;
  /** Only this loop's section ('' = the substations on no loop). */
  loop?: string;
  onSettings?: () => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const grid = useRef<ClassicGridHandle | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const sheet = useMemo(() => buildMvSubstationSheet(project, { loop, collapsed }), [project, loop, collapsed]);
  const f = sheet.form;
  const foot = sheet.foot;
  const blank = (v: string) => v || <span className="md-blank" title="Set in Project settings">—</span>;

  const latest = useRef({ project, onChange });
  latest.current = { project, onChange };
  // Substations with nothing in them are dropped when this tab or the page is left (one undo step).
  useEffect(() => () => {
    const { project: p, onChange: change } = latest.current;
    const pruned = pruneEmptySubstations(p);
    if (pruned !== p) change(pruned);
  }, []);
  // The tree's pick: the substation's first cell takes focus.
  useEffect(() => {
    if (!focus) return;
    const y = sheet.rows.findIndex((r) => r.type === 'tx' && r.sub.named && key(r.sub.name) === key(focus));
    const el = y >= 0 ? host.current?.querySelector<HTMLElement>(`[data-cell="${y}:0"]`) : null;
    if (!el) return;
    el.focus();
    el.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, focusKey]);

  const rowAt = (y: number | null) => (y === null ? undefined : sheet.rows[y]);
  const apply = (p: Project, message: string) => { onChange(p); onStatus(message); };

  function insert(y: number | null = active) {
    const r = rowAt(y);
    if (r?.type !== 'tx' || (!r.tx && !r.rmu.name)) { onStatus('Select a transformer row first'); return; }
    const out = r.tx ? insertTransformerBelow(project, r.tx.boardId) : addTransformerOnRmu(project, r.rmu.name!);
    if (out.project !== project) onChange(out.project);
    onStatus(out.message);
  }
  function addRmuHere() {
    const r = rowAt(active);
    if (r?.type !== 'tx' || !r.sub.named) { onStatus('Select a substation row first'); return; }
    const out = addRmu(project, r.sub.name);
    if (out.project !== project) onChange(out.project);
    onStatus(out.message);
  }
  function addLoop() {
    const r = addMvLoop(project);
    apply(r.project, `${r.loop.name} added (undo with ⌘Z)`);
  }
  function addSubstationRow() {
    const y = sheet.rows.findIndex((r) => r.type === 'blank');
    if (y >= 0) host.current?.querySelector<HTMLElement>(`[data-cell="${y}:0"]`)?.focus();
  }
  async function pasteClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!grid.current?.cmds.paste(text)) onStatus('Paste: click a cell on the grid first');
    } catch { onStatus('Paste: press Ctrl/⌘ V on the grid'); }
  }

  /** Double-click: the window of the cell's own part of the row (substation, RMU or transformer). */
  function open(y: number, x: number): boolean {
    const r = rowAt(y);
    if (r?.type !== 'tx') return false;
    if (x === 0) { if (!r.sub.named) return false; dialogs.open({ kind: 'substation', name: r.sub.name }); return true; }
    if (x === 2 || x === 3) { if (!r.rmu.name) return false; dialogs.open({ kind: 'rmu', name: r.rmu.name }); return true; }
    if (!r.tx || x === 1) return false;
    dialogs.open({ kind: 'transformer', id: r.tx.boardId });
    return true;
  }
  /** Right-click on a cell: the row is selected and its menu opens where the pointer is. */
  function rowMenu(e: MouseEvent<HTMLElement>) {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    const r = at ? rowAt(at[0]) : undefined;
    if (!at || r?.type !== 'tx') return;
    e.preventDefault();
    grid.current?.cmds.select({ y: at[0], x: at[1] });
    const { sub, rmu, tx } = r;
    const id = tx?.boardId;
    const canInsert = !!id || !!rmu.name;
    const items: MvMenuItem[] = [
      { label: 'Edit substation…', disabled: !sub.named, onClick: () => dialogs.open({ kind: 'substation', name: sub.name }) },
      { label: 'Edit transformer…', disabled: !id, onClick: () => id && dialogs.open({ kind: 'transformer', id }) },
      { label: 'Edit RMU…', disabled: !rmu.name, onClick: () => rmu.name && dialogs.open({ kind: 'rmu', name: rmu.name }) },
      'separator',
      { label: 'Insert transformer below', shortcut: '⌘↵', disabled: !canInsert, onClick: () => insert(at[0]) },
      { label: 'Duplicate transformer', disabled: !id, onClick: () => insert(at[0]) },
      'separator',
      { label: 'Copy', shortcut: '⌘C', onClick: () => { if (!grid.current?.cmds.copy()) onStatus('Copy: select cells first'); } },
      { label: 'Paste', shortcut: '⌘V', onClick: () => void pasteClipboard() },
      { label: 'Fill down', shortcut: '⌘D', onClick: () => grid.current?.cmds.fillDown() },
      ...(id && (onOpenSchedule || onShowOnSld) ? ['separator' as const] : []),
      ...(id && onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(id) }] : []),
      ...(id && onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(id) }] : []),
      'separator',
      { label: 'Remove transformer…', danger: true, disabled: !id, onClick: () => id && dialogs.open({ kind: 'remove-tx', id }) }
    ];
    setMenu({ x: e.clientX, y: e.clientY, title: tx ? `${tx.tag ?? tx.boardId} · ${tx.boardId}` : rmu.name ?? sub.name, items });
  }
  // Captured before the grid's own Enter (which moves down a row).
  function rowKey(e: KeyboardEvent<HTMLElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && (e.target as HTMLElement).closest('[data-cell]')) { e.preventDefault(); e.stopPropagation(); insert(); }
  }

  const renderCell = (y: number, x: number, value: string) => {
    const r = sheet.rows[y];
    if (r?.type !== 'tx' || value === '') return undefined;
    const t = r.sub.total;
    if (x === 17) {
      const st = statusOf(t, foot.limitPct);
      const cls = st.text === '✓' ? 'ok' : st.text === '—' || st.text === 'single unit' ? 'warn' : 'bad';
      return <span className={cls} title={st.reason}>{value}</span>;
    }
    const pct = x === 10 ? (r.tx ? r.tx.loadingPct : t.loadingPct) : x === 14 ? t.loadingPct : undefined;
    if (pct !== undefined && pct > foot.limitPct) return <span className="bad">{value}</span>;
    if (x === 15 && t.n1LoadingPct !== undefined && t.n1LoadingPct > 100) return <span className="warn">{value}</span>;
    return undefined;
  };
  const rowAction = (y: number) => {
    const r = sheet.rows[y];
    if (r?.type !== 'tx' || !r.tx) return null;
    const id = r.tx.boardId;
    return (
      <button className="icon-btn" aria-label={`Remove transformer ${r.tx.tag ?? id}`} title={`Remove transformer ${r.tx.tag ?? id}…`} onClick={() => dialogs.open({ kind: 'remove-tx', id })}>
        <Trash2 size={14} />
      </button>
    );
  };

  return (
    <div className="md-form" ref={host} onContextMenu={rowMenu} onKeyDownCapture={rowKey}>
      <div className="md-head">
        <div><span>PROJECT:</span> <b>{f.project}</b></div>
        <div className="md-title">{f.title}</div>
        <div><span>AREA:</span> {blank(f.area)} <span className="md-rev">{revisionStamp(project)}</span></div>
        <div><span>PLANNED COMPLETION DATE:</span> {blank(f.completion)}</div>
        <div><span>OWNER:</span> {blank(f.owner)}</div>
        <div><span>PLOT NO:</span> {blank(f.plotNo)}</div>
        <div><b>{f.supplyLine}</b></div>
        <div><span>CONSULTANT:</span> {blank(f.consultant)}</div>
        <div><span>LOCATION:</span> {blank(f.location)}</div>
      </div>
      <div className="ls-actions">
        <button className="chip" onClick={addSubstationRow} title="Type the new substation's name in the blank row at the end of the grid"><Plus size={14} /> Add substation</button>
        <span className="seg">
          <button onClick={() => insert()} title="Ctrl+Enter on a selected row"><Plus size={14} /> Transformer</button>
          <button onClick={addRmuHere}><Plus size={14} /> RMU</button>
          <button onClick={addLoop}><Plus size={14} /> Loop</button>
        </span>
        <label className="m"><input type="checkbox" checked={collapsed} onChange={(e) => setCollapsed(e.target.checked)} /> Collapse to substations</label>
        {focus && onShowAll && <button type="button" className="chip" title={`${focus} is picked in the tree`} onClick={onShowAll}>Show all</button>}
      </div>
      <ClassicGrid
        model={sheet}
        handle={grid}
        rowAction={rowAction}
        renderCell={renderCell}
        onCellOpen={open}
        onActive={(y) => setActive((q) => (q === y ? q : y))}
        onStatus={onStatus}
        onEdits={(edits) => {
          const r = applyMvSubstationEdits(project, sheet, edits);
          if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
          return { changed: r.project !== project, rejected: r.rejected };
        }}
      />
      <div className="md-foot">
        <div className="md-demand">
          <span>INSTALLED: <b>{fmt(foot.installedKva, 0)} kVA</b></span>
          <span>MAX. DEMAND: <b>{fmt(foot.demandKva, 0)} kVA</b></span>
          <span>LOADING: <b>{foot.loadingPct === undefined ? '—' : `${fmt(foot.loadingPct, 1)} %`}</b> (limit {foot.limitPct}%)</span>
          <span>MV CURRENT: <b>{foot.mvCurrentA === undefined ? '—' : `${fmt(foot.mvCurrentA, 1)} A`}</b></span>
          {foot.standby && <span>STANDBY: <b>{foot.standby}</b></span>}
        </div>
        <div className="md-demand">
          <span className="m">N−1 = largest unit out · up to 3 transformers per RMU (RRTTT) · a 4th starts a second RMU in the same substation</span>
          {onSettings && <button className="chip" onClick={onSettings}>Edit form details…</button>}
        </div>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </div>
  );
}
