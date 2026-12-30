import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { MvSourceKind, Project } from '../types';
import { applyMvSourceEdits, buildMvSourceSheet } from '../docs/mvSourceSheet';
import { applyMvLoopEdits, buildMvLoopSheet } from '../docs/mvLoopSheet';
import { applyMvSectionEdits, buildMvSectionSheet } from '../docs/mvSectionSheet';
import { applyMvLinkEdits, buildMeshIntakeSheet, buildMvLinkSheet, INTAKE_CHECK, LINK_STATUS, meshUsed } from '../docs/mvMeshSheet';
import { mvMesh } from '../calc/mvMesh';
import { addMvLink, removeMvLink, setMvLinksParallel } from '../model/mvMesh';
import { addGridSource, addMvSource, nextGridId, removeGridSource } from '../model/hvSupply';
import { addMvLoop, removeMvLoop } from '../model/mvLoops';
import { withAlternates } from '../model/mvPrimary';
import { fmtFixed as fmt } from '../util/format';
import ClassicGrid, { type ClassicGridHandle } from './grid/ClassicGrid';
import MvFormHead from './MvFormHead';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';
import { useMvRibbon, type MvRibbonTools } from './mvRibbon';

const ADD_KINDS: { kind: MvSourceKind; label: string }[] = [{ kind: 'generator', label: 'Genset' }, { kind: 'pv', label: 'PV' }, { kind: 'battery', label: 'BESS' }, { kind: 'wind', label: 'Wind' }];

/** MV side → Grid & generators as two forms on the load schedule's grid: the MV sources (the grid supply, the generators on
 * the sync panel, renewables and storage) and the MV loops, then the totals line. Names, sets, ratings, fault levels, cable
 * and feed edit in the cells; the step-up transformer opens in the Edit generator window. */
export default function MvGridView({ project, onChange, onStatus, onSettings, onRibbon }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void;
  /** Publishes the ribbon's row tools (MV side tab). */
  onRibbon?: (t: MvRibbonTools | undefined) => void;
  onSettings?: () => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  // The grid the ribbon's row tools act on: the one whose row was active last.
  const [act, setAct] = useState<{ which: 'src' | 'loop' | 'sec' | 'link'; y: number }>();
  const onActive = (which: 'src' | 'loop' | 'sec' | 'link') => (y: number | null) => setAct((q) => (y === null ? (q?.which === which ? undefined : q) : q?.which === which && q.y === y ? q : { which, y }));
  const srcGrid = useRef<ClassicGridHandle | null>(null);
  const loopGrid = useRef<ClassicGridHandle | null>(null);
  const src = useMemo(() => buildMvSourceSheet(project), [project]);
  const loops = useMemo(() => buildMvLoopSheet(project), [project]);
  const foot = src.foot;
  // The loop whose sections are shown: the last one picked in the loop grid, else the first.
  const [picked, setPicked] = useState<string>();
  const loopRows = loops.rows.flatMap((r, y) => (r.type === 'loop' ? [{ id: r.loop.loopId, y }] : []));
  const shownLoop = loopRows.find((r) => r.id === picked) ?? loopRows[0];
  const sections = useMemo(() => buildMvSectionSheet(project, shownLoop?.id), [project, shownLoop?.id]);
  const secGrid = useRef<ClassicGridHandle | null>(null);
  const linkGrid = useRef<ClassicGridHandle | null>(null);
  const mesh = useMemo(() => mvMesh(project), [project]);
  const links = useMemo(() => (meshUsed(project) ? buildMvLinkSheet(project, mesh) : undefined), [project, mesh]);
  const intakes = useMemo(() => buildMeshIntakeSheet(project, mesh), [project, mesh]);
  const gridOf = (which: 'src' | 'loop' | 'sec' | 'link') => (which === 'src' ? srcGrid : which === 'loop' ? loopGrid : which === 'link' ? linkGrid : secGrid).current;

  const nameOf = (id: string) => (project.mvSources ?? []).find((s) => s.id === id)?.name ?? id;
  const gridName = (id: string) => (project.gridSources ?? []).find((s) => s.id === id)?.name ?? id;
  const loopName = (id: string) => (project.mvLoops ?? []).find((s) => s.id === id)?.name ?? id;

  function addSource(kind: MvSourceKind) {
    const next = addMvSource(project, kind);
    onChange(next);
    onStatus(`Added ${next.mvSources![next.mvSources!.length - 1].name} (undo with ⌘Z)`);
  }
  function addGrid() {
    const id = nextGridId(project);
    onChange(addGridSource(project));
    onStatus(`Added ${id}: enter its fault level (undo with ⌘Z)`);
  }
  function addLoop() {
    const r = addMvLoop(project);
    onChange(r.project);
    onStatus(`Added ${r.loop.name} (undo with ⌘Z)`);
  }
  function addLink() {
    const r = addMvLink(project);
    onChange(r.project);
    onStatus(`Added ${r.link.name} (undo with ⌘Z)`);
  }
  function removeLink(y: number) {
    const name = links?.rows[y]?.name ?? 'link';
    onChange(removeMvLink(project, y));
    onStatus(`Removed ${name} (undo with ⌘Z)`);
  }
  async function pasteClipboard(g: ClassicGridHandle | null) {
    try {
      const text = await navigator.clipboard.readText();
      if (!g?.cmds.paste(text)) onStatus('Paste: click a cell on the grid first');
    } catch { onStatus('Paste: press Ctrl/⌘ V on the grid'); }
  }
  const editItems = (g: ClassicGridHandle | null): MvMenuItem[] => [
    { label: 'Copy', shortcut: '⌘C', onClick: () => { if (!g?.cmds.copy()) onStatus('Copy: select cells first'); } },
    { label: 'Paste', shortcut: '⌘V', onClick: () => void pasteClipboard(g) },
    { label: 'Fill down', shortcut: '⌘D', onClick: () => g?.cmds.fillDown() }
  ];

  /** Right-click on a cell: the row is selected and its menu opens where the pointer is. */
  function rowMenu(e: MouseEvent<HTMLElement>, which: 'src' | 'loop' | 'sec' | 'link') {
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]')?.dataset.cell?.split(':').map(Number);
    if (!at) return;
    const g = gridOf(which);
    let title: string | undefined;
    let items: MvMenuItem[] = [];
    if (which === 'src') {
      const r = src.rows[at[0]];
      if (r?.type === 'src') {
        title = nameOf(r.line.id);
        items = [...mvSourceMenu(project, r.line.id, onChange, onStatus, dialogs.open), 'separator', ...editItems(g)];
      } else if (r?.type === 'grid') {
        const id = r.line.id;
        title = gridName(id);
        items = [...editItems(g), 'separator', { label: 'Remove grid source', danger: true, onClick: () => removeGrid(id) }];
      }
    } else if (which === 'link') {
      const y = at[0];
      title = links?.rows[y]?.name;
      items = [...editItems(g), 'separator', { label: 'Remove link', danger: true, onClick: () => removeLink(y) }];
    } else if (which === 'sec') {
      title = `Section ${at[0] + 1}`;
      items = editItems(g);
    } else {
      const r = loops.rows[at[0]];
      if (r?.type === 'loop') {
        const id = r.loop.loopId;
        title = loopName(id);
        items = [...editItems(g), 'separator', { label: 'Remove loop', danger: true, onClick: () => removeLoop(id) }];
      }
    }
    if (title === undefined) return;
    e.preventDefault();
    g?.cmds.select({ y: at[0], x: at[1] });
    setMenu({ x: e.clientX, y: e.clientY, title, items });
  }
  function removeGrid(id: string) {
    const name = gridName(id);
    onChange(removeGridSource(project, id));
    onStatus(`Removed ${name} (undo with ⌘Z)`);
  }
  function removeLoop(id: string) {
    const name = loopName(id);
    const next = removeMvLoop(project, id);
    onChange(next);
    // RMUs with an alternate change over to it instead of losing their loop.
    const moved = (project.rmus ?? []).some((r) => r.loopId === id && r.altLoopId);
    onStatus(withAlternates(project, next, `Removed ${name}; ${moved ? 'its other RMUs' : 'its RMUs'} are on no loop (undo with ⌘Z)`));
  }

  const srcCell = (y: number, x: number, value: string) => {
    const r = src.rows[y];
    if (x !== 12 || value === '' || (r?.type !== 'src' && r?.type !== 'grid')) return undefined;
    const s = r.line.severity;
    return s === 'none' ? undefined : <span className={s}>{value}</span>;
  };
  const loopCell = (y: number, x: number, value: string) => {
    const r = loops.rows[y];
    if (x !== 15 || value === '' || r?.type !== 'loop') return undefined;
    const s = r.loop.severity;
    return s === 'none' ? undefined : <span className={s === 'note' ? 'm' : s}>{value}</span>;
  };
  const srcAction = (y: number) => {
    const r = src.rows[y];
    if (r?.type === 'src') {
      const id = r.line.id;
      return <button className="icon-btn" aria-label={`Delete ${nameOf(id)}`} title={`Delete ${nameOf(id)}…`} onClick={() => dialogs.open({ kind: 'delete-gen', id })}><Trash2 size={14} /></button>;
    }
    if (r?.type === 'grid') {
      const id = r.line.id;
      return <button className="icon-btn" aria-label={`Remove grid source ${gridName(id)}`} title={`Remove ${gridName(id)}`} onClick={() => removeGrid(id)}><Trash2 size={14} /></button>;
    }
    return null;
  };
  const sectionCell = (y: number, x: number, value: string) => {
    const s = x === 10 && value !== '' ? sections?.rows[y]?.severity : undefined;
    return !s || s === 'none' ? undefined : <span className={s === 'note' ? 'm' : s}>{value}</span>;
  };
  const loopAction = (y: number) => {
    const r = loops.rows[y];
    if (r?.type !== 'loop') return null;
    const id = r.loop.loopId;
    return <button className="icon-btn" aria-label={`Remove loop ${loopName(id)}`} title={`Remove ${loopName(id)}`} onClick={() => removeLoop(id)}><Trash2 size={14} /></button>;
  };
  /** Double-click on a source row: the Edit generator window (it holds the step-up transformer). */
  function open(y: number): boolean {
    const r = src.rows[y];
    if (r?.type !== 'src') return false;
    dialogs.open({ kind: 'generator', id: r.line.id });
    return true;
  }

  const linkCell = (y: number, x: number, value: string) => {
    const s = x === LINK_STATUS && value !== '—' ? links?.rows[y]?.severity : undefined;
    return !s || s === 'none' ? undefined : <span className={s === 'note' ? 'm' : s}>{value}</span>;
  };
  const intakeCell = (y: number, x: number, value: string) => {
    const s = x === INTAKE_CHECK && value !== '—' ? intakes?.rows[y]?.severity : undefined;
    return !s || s === 'none' ? undefined : <span className={s}>{s === 'ok' ? `✓ ${value}` : value}</span>;
  };
  const linkAction = (y: number) => (links?.rows[y]
    ? <button className="icon-btn" aria-label={`Remove link ${links.rows[y].name}`} title={`Remove ${links.rows[y].name}`} onClick={() => removeLink(y)}><Trash2 size={14} /></button>
    : null);

  // The ribbon's row tools act on the active row of that grid.
  const aSrc = act?.which === 'src' ? src.rows[act.y] : undefined;
  const aLoop = act?.which === 'loop' ? loops.rows[act.y] : undefined;
  const aGrid = aSrc?.type === 'grid' ? aSrc : undefined, aGen = aSrc?.type === 'src' ? aSrc : undefined, aLp = aLoop?.type === 'loop' ? aLoop : undefined;
  const activeGrid = () => gridOf(act?.which ?? 'src');
  const aLink = act?.which === 'link' && links?.rows[act.y] ? act.y : undefined;
  useMvRibbon(onRibbon, {
    row: aGen ? nameOf(aGen.line.id) : aGrid ? gridName(aGrid.line.id) : aLp ? loopName(aLp.loop.loopId) : act?.which === 'sec' ? `Section ${act.y + 1}` : aLink !== undefined ? links!.rows[aLink].name : undefined,
    editBlock: aGrid || aLp || act?.which === 'sec' || aLink !== undefined ? 'Edit this row in its cells' : undefined,
    add: { label: 'Add source', title: 'Add a grid source — the arrow beside it for a genset, PV, BESS, wind, a loop or an MV link',
      menu: [
        { label: 'Grid source', title: 'Add a grid supply: enter its fault level', kind: 'grid' },
        { label: 'Genset', title: 'Add a generator on the sync panel', kind: 'generator' },
        { label: 'PV', title: 'Add a PV plant', kind: 'pv' },
        { label: 'BESS', title: 'Add a battery storage', kind: 'battery' },
        { label: 'Wind', title: 'Add a wind plant', kind: 'wind' },
        { label: 'Loop', title: 'Add an MV ring loop', kind: 'loop' },
        { label: 'MV link', title: 'Add a cable link of a mesh, between two RMUs or an RMU and an intake', kind: 'link' }
      ] }
  }, {
    onAdd: (k) => { if (k === 'loop') addLoop(); else if (k === 'link') addLink(); else if (k === 'generator' || k === 'pv' || k === 'battery' || k === 'wind') addSource(k); else addGrid(); },
    onFillDown: () => activeGrid()?.cmds.fillDown(),
    onEditRow: () => { if (aGen) dialogs.open({ kind: 'generator', id: aGen.line.id }); },
    onDeleteRow: () => { if (aGen) dialogs.open({ kind: 'delete-gen', id: aGen.line.id }); else if (aGrid) removeGrid(aGrid.line.id); else if (aLp) removeLoop(aLp.loop.loopId); else if (aLink !== undefined) removeLink(aLink); },
    onCopy: () => { if (!activeGrid()?.cmds.copy()) onStatus('Copy: select cells first'); },
    onPaste: () => void pasteClipboard(activeGrid())
  });

  return (
    <div className="md-form">
      <MvFormHead project={project} form={src.form} />
      <div className="ls-actions">
        <button className="chip" onClick={addGrid}><Plus size={14} /> Add source</button>
        <span className="seg">
          {ADD_KINDS.map((k) => <button key={k.kind} onClick={() => addSource(k.kind)}><Plus size={14} /> {k.label}</button>)}
        </span>
        <span className="ls-sep" />
        <button className="chip" onClick={addLoop}><Plus size={14} /> Add loop</button>
      </div>
      <div onContextMenu={(e) => rowMenu(e, 'src')}>
        <ClassicGrid
          model={src}
          handle={srcGrid}
          onActive={onActive('src')}
          rowAction={srcAction}
          renderCell={srcCell}
          onCellOpen={open}
          onStatus={onStatus}
          onEdits={(edits) => {
            const r = applyMvSourceEdits(project, src, edits);
            if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
            return { changed: r.project !== project, rejected: r.rejected };
          }}
        />
      </div>
      <div style={{ marginTop: 10 }} onContextMenu={(e) => rowMenu(e, 'loop')}>
        <ClassicGrid
          model={loops}
          handle={loopGrid}
          onActive={(y) => {
            onActive('loop')(y);
            const r = y === null ? undefined : loops.rows[y];
            if (r?.type === 'loop') setPicked(r.loop.loopId);
          }}
          marked={sections && shownLoop ? { y: shownLoop.y, x: 0 } : undefined}
          rowAction={loopAction}
          renderCell={loopCell}
          onStatus={onStatus}
          onEdits={(edits) => {
            const r = applyMvLoopEdits(project, loops, edits);
            if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
            return { changed: r.project !== project, rejected: r.rejected };
          }}
        />
      </div>
      {sections && (
        <div style={{ marginTop: 10 }} onContextMenu={(e) => rowMenu(e, 'sec')}>
          <p style={{ margin: '0 0 6px', fontWeight: 700 }}>{sections.title}</p>
          <ClassicGrid
            key={sections.loopId}
            model={sections}
            handle={secGrid}
            onActive={onActive('sec')}
            renderCell={sectionCell}
            onStatus={onStatus}
            onEdits={(edits) => {
              const r = applyMvSectionEdits(project, sections, edits);
              if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
              return { changed: r.project !== project, rejected: r.rejected };
            }}
          />
        </div>
      )}
      {links && (
        <div style={{ marginTop: 10 }} onContextMenu={(e) => rowMenu(e, 'link')}>
          <div className="ls-actions">
            <b>MV LINKS</b>
            <button className="chip" onClick={addLink}><Plus size={14} /> Add link</button>
            <label className="m"><input type="checkbox" checked={!!project.mvLinksParallel} onChange={(e) => onChange(setMvLinksParallel(project, e.target.checked))} /> Intakes may run in parallel (confirmed by the network operator)</label>
          </div>
          {mesh?.messages.filter((m) => m.level !== 'note').map((m) => <p key={m.text} className={m.level === 'error' ? 'bad' : 'warn'} style={{ margin: '0 0 6px' }}>{m.text}</p>)}
          <ClassicGrid
            model={links}
            handle={linkGrid}
            onActive={onActive('link')}
            rowAction={linkAction}
            renderCell={linkCell}
            onStatus={onStatus}
            onEdits={(edits) => {
              const r = applyMvLinkEdits(project, links, edits);
              if (r.project !== project) { onChange(r.project); if (r.messages.length) onStatus(r.messages[r.messages.length - 1]); }
              return { changed: r.project !== project, rejected: r.rejected };
            }}
          />
          {mesh?.messages.filter((m) => m.level === 'note').map((m) => <p key={m.text} className="m" style={{ margin: '6px 0 0' }}>{m.text}</p>)}
          {intakes && (
            <div style={{ marginTop: 10 }}>
              <ClassicGrid model={intakes} renderCell={intakeCell} onStatus={onStatus} onEdits={() => ({ changed: false, rejected: [] })} />
            </div>
          )}
          {mesh && <p className="m" style={{ margin: '6px 0 0' }}>Line differential protection covers the cable only. A fault on an RMU busbar needs busbar protection or a directional back-up. Neither is checked by the app.</p>}
        </div>
      )}
      <div className="md-foot">
        <div className="md-demand">
          <span>MV SUPPLY: <b>{foot.supply}</b></span>
          <span>STANDBY: <b>{foot.sets ? `${fmt(foot.ratedKva, 0)} kVA rated, ${fmt(foot.firmKva, 0)} kVA firm` : '—'}</b></span>
          <span>LOOPS: <b>{foot.loops}</b></span>
          {foot.island && <span className="m">{foot.island}</span>}
          {onSettings && <button className="chip" onClick={onSettings}>Edit form details…</button>}
        </div>
      </div>
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </div>
  );
}
