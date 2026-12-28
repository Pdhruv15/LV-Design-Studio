import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Project } from '../types';
import { applyMvRmuEdits, buildMvRmuSheet, RMU_STATUS } from '../docs/mvRmuSheet';
import { buildMeshRmuSheet, MESH_RMU_STATUS } from '../docs/mvMeshSheet';
import { addRmuNamed, addTransformerOnRmu } from '../model/mvGrow';
import { sameRatingsForAllRmus } from '../model/rmuEdit';
import { substationNames } from '../model/substations';
import ClassicGrid, { type ClassicGridHandle } from './grid/ClassicGrid';
import MvFormHead from './MvFormHead';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { useMvDialogs } from './MvEditDialogs';
import { useMvRibbon, type MvRibbonTools } from './mvRibbon';

/** MV side → RMUs as a form on the load schedule's grid: project header, the grid (a section per loop with its RMUs in
 * ring order, a blank row that adds an RMU), then the totals line. Ratings, configuration, N/O and the tee-off device
 * edit in the cells; the rest opens in the Edit RMU window. */
export default function MvRmusView({ project, onChange, onStatus, onShowOnSld, loop, rmu, onRmu, onSettings, onRibbon }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  /** Publishes the ribbon's row tools (MV side tab). */
  onRibbon?: (t: MvRibbonTools | undefined) => void;
  onShowOnSld?: (boardId: string) => void;
  /** Only this loop's section ('' = the RMUs on no loop). */
  loop?: string;
  /** The RMU the SLD opened here: its row is selected and its Edit RMU window opens; closing it clears it. */
  rmu?: string; onRmu?: (name: string | undefined) => void;
  onSettings?: () => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus, onRmuRenamed: onRmu, onClose: () => { if (rmu) onRmu?.(undefined); } });
  const grid = useRef<ClassicGridHandle | null>(null);
  const sheet = useMemo(() => buildMvRmuSheet(project, { loop }), [project, loop]);
  const foot = sheet.foot;
  // The mesh RMUs are on no loop: listed with the whole list, apart from the loops' sections.
  const meshSheet = useMemo(() => (loop ? undefined : buildMeshRmuSheet(project)), [project, loop]);

  const rowAt = (y: number | null) => (y === null ? undefined : sheet.rows[y]);
  const rmuAt = (y: number | null) => { const r = rowAt(y); return r?.type === 'rmu' ? r.rmu : undefined; };
  const run = (out: { project: Project; message: string; problem?: string }) => {
    if (out.project !== project) onChange(out.project);
    onStatus(out.problem ?? out.message);
  };

  // The SLD opened an RMU here: select its row and open its window.
  useEffect(() => {
    if (!rmu) return;
    const y = sheet.rows.findIndex((r) => r.type === 'rmu' && r.rmu.name === rmu);
    if (y < 0 && !meshSheet?.rows.some((r) => r.name === rmu)) return;
    if (y >= 0) grid.current?.cmds.select({ y, x: 0 });
    dialogs.open({ kind: 'rmu', name: rmu });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rmu]);

  function addRmuRow() {
    run(addRmuNamed(project, { substation: substationNames(project)[0], loopId: loop || undefined }));
  }
  function sameRatings(y: number | null = active) {
    const m = rmuAt(y);
    if (!m) { onStatus('Select an RMU row first'); return; }
    run(sameRatingsForAllRmus(project, m.name));
  }
  async function pasteClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (!grid.current?.cmds.paste(text)) onStatus('Paste: click a cell on the grid first');
    } catch { onStatus('Paste: press Ctrl/⌘ V on the grid'); }
  }

  /** Double-click: the Edit RMU window of the row. */
  function open(y: number): boolean {
    const m = rmuAt(y);
    if (!m) return false;
    dialogs.open({ kind: 'rmu', name: m.name });
    return true;
  }
  /** Right-click on a cell: the row is selected and its menu opens where the pointer is. */
  function rowMenu(e: MouseEvent<HTMLElement>) {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    const m = at ? rmuAt(at[0]) : undefined;
    if (!at || !m) return;
    e.preventDefault();
    grid.current?.cmds.select({ y: at[0], x: at[1] });
    const { name, fedBy } = m;
    setMenu({ x: e.clientX, y: e.clientY, title: name, items: [
      { label: 'Edit RMU…', onClick: () => dialogs.open({ kind: 'rmu', name }) },
      { label: 'Add transformer', onClick: () => run(addTransformerOnRmu(project, name)) },
      ...(fedBy && onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(fedBy) }] : []),
      'separator',
      { label: 'Copy', shortcut: '⌘C', onClick: () => { if (!grid.current?.cmds.copy()) onStatus('Copy: select cells first'); } },
      { label: 'Paste', shortcut: '⌘V', onClick: () => void pasteClipboard() },
      { label: 'Fill down', shortcut: '⌘D', onClick: () => grid.current?.cmds.fillDown() },
      'separator',
      { label: 'Delete RMU…', danger: true, disabled: !!fedBy, title: fedBy ? `${name} feeds ${fedBy}: it cannot be deleted` : undefined, onClick: () => dialogs.open({ kind: 'delete-rmu', name }) }
    ] });
  }

  const meshCell = (y: number, x: number, value: string) => {
    const s = x === MESH_RMU_STATUS && value !== '—' ? meshSheet?.rows[y]?.severity : undefined;
    return !s || s === 'none' ? undefined : <span className={s === 'note' ? 'm' : s}>{value}</span>;
  };
  const openMesh = (y: number) => {
    const name = meshSheet?.rows[y]?.name;
    if (name) dialogs.open({ kind: 'rmu', name });
    return !!name;
  };

  // The ribbon's row tools act on the active row.
  const act = rmuAt(active);
  useMvRibbon(onRibbon, {
    row: act?.name,
    rowBlock: act?.fedBy ? `${act.name} feeds ${act.fedBy}: it cannot be deleted` : undefined,
    add: { label: 'Add RMU', title: "Add an RMU — or type its name in the blank row at the end of the grid" }
  }, {
    onAdd: () => addRmuRow(),
    onFillDown: () => grid.current?.cmds.fillDown(),
    onEditRow: () => { if (act) dialogs.open({ kind: 'rmu', name: act.name }); },
    onDeleteRow: () => { if (act && !act.fedBy) dialogs.open({ kind: 'delete-rmu', name: act.name }); },
    onCopy: () => { if (!grid.current?.cmds.copy()) onStatus('Copy: select cells first'); },
    onPaste: () => void pasteClipboard()
  });

  const renderCell = (y: number, x: number, value: string) => {
    const m = rmuAt(y);
    if (!m || x !== RMU_STATUS || value === '') return undefined;
    const cls = m.severity === 'ok' ? 'ok' : m.severity === 'none' ? undefined : m.severity;
    return cls ? <span className={cls}>{value}</span> : undefined;
  };
  const rowAction = (y: number) => {
    const m = rmuAt(y);
    if (!m) return null;
    return (
      <button className="icon-btn" aria-label={`Delete RMU ${m.name}`} title={m.fedBy ? `${m.name} feeds ${m.fedBy}: it cannot be deleted` : `Delete RMU ${m.name}…`} disabled={!!m.fedBy} onClick={() => dialogs.open({ kind: 'delete-rmu', name: m.name })}>
        <Trash2 size={14} />
      </button>
    );
  };

  return (
    <div className="md-form" onContextMenu={rowMenu}>
      <MvFormHead project={project} form={sheet.form} />
      <div className="ls-actions">
        <button className="chip" onClick={addRmuRow} title="Or type the new RMU's name in the blank row at the end of the grid"><Plus size={14} /> Add RMU</button>
        <button className="chip" onClick={() => sameRatings()} disabled={!rmuAt(active)} title={rmuAt(active) ? `Give every RMU the ratings of ${rmuAt(active)!.name}: kV, busbar A, kA · s, insulation, tee-off device and fuse` : 'Select an RMU row first'}>Same ratings for all RMUs</button>
      </div>
      {foot.rmus === 0 && <p className="m">No RMUs yet. Type a name in the blank row, or choose Add RMU.</p>}
      <ClassicGrid
        model={sheet}
        handle={grid}
        rowAction={rowAction}
        renderCell={renderCell}
        onCellOpen={open}
        onActive={(y) => setActive((q) => (q === y ? q : y))}
        onStatus={onStatus}
        onEdits={(edits) => {
          const r = applyMvRmuEdits(project, sheet, edits, { loop });
          if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
          return { changed: r.project !== project, rejected: r.rejected };
        }}
      />
      {meshSheet && (
        <div style={{ marginTop: 10 }} onContextMenu={(e) => e.preventDefault()}>
          <p style={{ margin: '0 0 6px', fontWeight: 700 }}>MESH RMUs</p>
          <ClassicGrid model={meshSheet} renderCell={meshCell} onCellOpen={openMesh} onStatus={onStatus} onEdits={() => ({ changed: false, rejected: [] })} />
        </div>
      )}
      <div className="md-foot">
        <div className="md-demand">
          <span className="m">FAULT kA = the highest fault level of the MV supply, with the generators and other sources on the MV side, used for the rating check · kA AT RMU = maximum, normal running, grid supply only; MV sources, generators and motors not included · ring current with one leg out = the whole loop's MV current on one cable · with an alternate feeder: kA AT RMU = normal / alternate feeder · ONE LEG OUT = the current on the alternate feeder in the worst of: one other feeder out, or one other supply out (a bus section is a supply while the coupler is open)</span>
          {onSettings && <button className="chip" onClick={onSettings}>Edit form details…</button>}
        </div>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </div>
  );
}
