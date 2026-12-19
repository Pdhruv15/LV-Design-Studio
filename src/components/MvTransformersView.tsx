import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Project } from '../types';
import { applyMvTransformerEdits, buildMvTransformerSheet } from '../docs/mvTransformerSheet';
import { insertTransformerBelow } from '../model/substationGrid';
import { applySizeNeeded, sameRatingInSubstation, sizeAllTransformers, type TxGridKind } from '../model/transformerGrid';
import { fmtFixed as fmt } from '../util/format';
import ClassicGrid, { type ClassicGridHandle } from './grid/ClassicGrid';
import MvFormHead from './MvFormHead';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { useMvDialogs } from './MvEditDialogs';
import { useMvRibbon, type MvRibbonTools } from './mvRibbon';

const KINDS: { kind?: TxGridKind; label: string }[] = [{ label: 'All' }, { kind: 'step-down', label: 'Step-down' }, { kind: 'step-up', label: 'Step-up' }, { kind: 'intake', label: 'Intake' }];

/** MV side → Transformers as a form on the load schedule's grid: project header, the grid (a section per kind: step-down
 * to the LV main boards, step-up of the generators and PV, intake; one row per transformer), then the totals line.
 * Rating, vector group, Z %, X/R and tap edit in the cells; the other parts open in the Edit windows. */
export default function MvTransformersView({ project, onChange, onStatus, onOpenSchedule, onShowOnSld, onSettings, onRibbon }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  /** Publishes the ribbon's row tools (MV side tab). */
  onRibbon?: (t: MvRibbonTools | undefined) => void;
  onOpenSchedule?: (boardId: string) => void; onShowOnSld?: (boardId: string) => void;
  onSettings?: () => void;
}) {
  const [kind, setKind] = useState<TxGridKind>();
  const [active, setActive] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const grid = useRef<ClassicGridHandle | null>(null);
  const sheet = useMemo(() => buildMvTransformerSheet(project, { kind }), [project, kind]);
  const foot = sheet.foot;

  const rowAt = (y: number | null) => (y === null ? undefined : sheet.rows[y]);
  const run = (out: { project: Project; message: string; problem?: string }) => {
    if (out.project !== project) onChange(out.project);
    onStatus(out.problem ?? out.message);
  };
  const downId = (y: number | null) => { const r = rowAt(y); return r?.type === 'tx' && r.row.kind === 'step-down' ? r.row.id : undefined; };

  function sizeAll() { run(sizeAllTransformers(project)); }
  function sameRating(y: number | null = active) {
    const id = downId(y);
    if (!id) { onStatus('Select a step-down transformer first'); return; }
    run(sameRatingInSubstation(project, id));
  }
  function insert(y: number | null = active) {
    const id = downId(y);
    if (!id) { onStatus('Select a step-down transformer first'); return; }
    run(insertTransformerBelow(project, id));
  }
  async function pasteClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!grid.current?.cmds.paste(text)) onStatus('Paste: click a cell on the grid first');
    } catch { onStatus('Paste: press Ctrl/⌘ V on the grid'); }
  }

  /** Double-click: the window of the cell's own part of the row (transformer, substation, RMU or generator). */
  function open(y: number, x: number): boolean {
    const r = rowAt(y);
    if (r?.type !== 'tx') return false;
    const t = r.row;
    if (t.kind === 'step-up') { dialogs.open({ kind: 'generator', id: t.id }); return true; }
    if (t.kind !== 'step-down') return false;
    if (x === 1) { if (!t.substation) return false; dialogs.open({ kind: 'substation', name: t.substation }); return true; }
    if (x === 2) { if (!t.rmu) return false; dialogs.open({ kind: 'rmu', name: t.rmu }); return true; }
    dialogs.open({ kind: 'transformer', id: t.id });
    return true;
  }
  /** Right-click on a cell: the row is selected and its menu opens where the pointer is. */
  function rowMenu(e: MouseEvent<HTMLElement>) {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    const r = at ? rowAt(at[0]) : undefined;
    if (!at || r?.type !== 'tx') return;
    e.preventDefault();
    grid.current?.cmds.select({ y: at[0], x: at[1] });
    const t = r.row;
    const edit: MvMenuItem[] = [
      { label: 'Copy', shortcut: '⌘C', onClick: () => { if (!grid.current?.cmds.copy()) onStatus('Copy: select cells first'); } },
      { label: 'Paste', shortcut: '⌘V', onClick: () => void pasteClipboard() },
      { label: 'Fill down', shortcut: '⌘D', onClick: () => grid.current?.cmds.fillDown() }
    ];
    let items: MvMenuItem[];
    if (t.kind === 'step-down') {
      const need = t.recommendedKva && t.split === 1 && t.recommendedKva !== t.kva ? t.recommendedKva : undefined;
      items = [
        { label: 'Edit transformer…', onClick: () => dialogs.open({ kind: 'transformer', id: t.id }) },
        { label: 'Edit substation…', disabled: !t.substation, onClick: () => t.substation && dialogs.open({ kind: 'substation', name: t.substation }) },
        { label: 'Edit RMU…', disabled: !t.rmu, onClick: () => t.rmu && dialogs.open({ kind: 'rmu', name: t.rmu }) },
        'separator',
        { label: 'Insert transformer below', shortcut: '⌘↵', onClick: () => insert(at[0]) },
        { label: 'Same rating in substation', onClick: () => sameRating(at[0]) },
        { label: `Use size needed (${need ?? t.recommendedKva ?? '—'} kVA)`, disabled: !need, onClick: () => run(applySizeNeeded(project, t.id)) },
        'separator',
        ...edit,
        'separator',
        ...(onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(t.id) }] : []),
        ...(onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(t.id) }] : []),
        ...(onOpenSchedule || onShowOnSld ? ['separator' as const] : []),
        { label: 'Remove transformer…', danger: true, onClick: () => dialogs.open({ kind: 'remove-tx', id: t.id }) }
      ];
    } else if (t.kind === 'step-up') {
      items = [{ label: 'Edit generator…', onClick: () => dialogs.open({ kind: 'generator', id: t.id }) }, 'separator', ...edit];
    } else items = edit;
    setMenu({ x: e.clientX, y: e.clientY, title: `${t.tag} · ${t.id}`, items });
  }
  // Captured before the grid's own Enter (which moves down a row).
  function rowKey(e: KeyboardEvent<HTMLElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && (e.target as HTMLElement).closest('[data-cell]')) { e.preventDefault(); e.stopPropagation(); insert(); }
  }

  // The ribbon's row tools act on the active row.
  const ar = rowAt(active);
  const act = ar?.type === 'tx' ? ar.row : undefined;
  useMvRibbon(onRibbon, {
    row: act ? `${act.tag} · ${act.id}` : undefined,
    editBlock: act && act.kind === 'intake' ? 'Edit this row in its cells' : undefined,
    rowBlock: act && act.kind !== 'step-down' ? 'Only a step-down transformer is removed here' : undefined,
    add: { label: 'Add transformer', title: 'Insert a transformer below the selected step-down transformer, in its substation (Ctrl+Enter)' }
  }, {
    onAdd: () => insert(),
    onFillDown: () => grid.current?.cmds.fillDown(),
    onEditRow: () => {
      if (act?.kind === 'step-up') dialogs.open({ kind: 'generator', id: act.id });
      else if (act?.kind === 'step-down') dialogs.open({ kind: 'transformer', id: act.id });
    },
    onDeleteRow: () => { if (act?.kind === 'step-down') dialogs.open({ kind: 'remove-tx', id: act.id }); },
    onCopy: () => { if (!grid.current?.cmds.copy()) onStatus('Copy: select cells first'); },
    onPaste: () => void pasteClipboard()
  });

  const renderCell = (y: number, x: number, value: string) => {
    const r = sheet.rows[y];
    if (r?.type !== 'tx' || value === '') return undefined;
    const t = r.row;
    if (x === 16) {
      const cls = value === '✓' ? 'ok' : t.flags.includes('over') || t.flags.includes('n1') ? 'bad' : t.flags.includes('oversized') ? 'warn' : undefined;
      return cls ? <span className={cls}>{value}</span> : undefined;
    }
    if (x === 15 && sheet.assumedFault.has(y)) return <span title="Placeholder: this transformer has no Z %, so the fault level rests on the assumed supply. Enter its Z % for the real figure.">{value}</span>;
    if (x === 13 && t.loadingPct !== undefined && t.loadingPct > foot.limitPct) return <span className="bad">{value}</span>;
    if (x === 14 && t.recommendedKva && t.kva && t.recommendedKva * t.split > t.kva) return <span className="warn">{value}</span>;
    return undefined;
  };
  const rowAction = (y: number) => {
    const r = sheet.rows[y];
    if (r?.type !== 'tx' || r.row.kind !== 'step-down') return null;
    const { id, tag } = r.row;
    return (
      <button className="icon-btn" aria-label={`Remove transformer ${tag}`} title={`Remove transformer ${tag}…`} onClick={() => dialogs.open({ kind: 'remove-tx', id })}>
        <Trash2 size={14} />
      </button>
    );
  };

  return (
    <div className="md-form" onContextMenu={rowMenu} onKeyDownCapture={rowKey}>
      <MvFormHead project={project} form={sheet.form} />
      <div className="ls-actions">
        <span className="seg">
          {KINDS.map((k) => <button key={k.label} className={kind === k.kind ? 'on' : ''} onClick={() => setKind(k.kind)}>{k.label}</button>)}
        </span>
        <button className="chip" onClick={sizeAll} title="Set every transformer that has a single size needed to it">Size all transformers</button>
        <button className="chip" onClick={() => sameRating()} title="Give every transformer in the selected one's substation its rating">Same rating in substation</button>
        <button className="chip" onClick={() => insert()} title="Ctrl+Enter on a selected row"><Plus size={14} /> Transformer</button>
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
          const r = applyMvTransformerEdits(project, sheet, edits);
          if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
          return { changed: r.project !== project, rejected: r.rejected };
        }}
      />
      <div className="md-foot">
        <div className="md-demand">
          <span>STEP-DOWN: <b>{foot.stepDown.n} units · {fmt(foot.stepDown.kva, 0)} kVA</b></span>
          {foot.stepUp.n > 0 && <span>STEP-UP: <b>{foot.stepUp.n} · {fmt(foot.stepUp.kva, 0)} kVA</b></span>}
        </div>
        <div className="md-demand">
          <span className="m">Size needed = demand × growth ÷ loading limit ({foot.limitPct} %), next size on the project's list</span>
          {onSettings && <button className="chip" onClick={onSettings}>Edit form details…</button>}
        </div>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </div>
  );
}
