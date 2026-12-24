import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Project } from '../types';
import { addTransformerOnRmu } from '../model/mvGrow';
import { assignSubstationLoop, updateMvLoop } from '../model/mvLoops';
import { createSubstation, insertTransformerBelow } from '../model/substationGrid';
import { addRmuTo, canMoveSubstation, moveSubstation, moveSubstationTo, newSubstationName, substationIsEmpty, substationRows } from '../model/substations';
import { filterTree, loopOfSubstation, mvTree, visibleNodes, type MvTreeNode } from '../model/mvTree';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';
import { Modal } from './ui';

/** The MV side page's one left tree (proposal 2026-12-17, step 2): grid source → loop → substation → RMU → transformer,
 * and the generators. Click finds it in the page, double-click opens its edit window, right-click its menu, and a
 * substation dragged onto a loop (or onto another substation) changes its loop or its place in the ring. */

function useStored<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; }
  });
  return [v, (next: T) => { setV(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* preference only */ } }];
}

/** Grid, loops and generators start open (so the substations show); substations and RMUs start closed. */
const OPEN_BY_DEFAULT = new Set(['grid', 'loop', 'noloop', 'gens']);

type Drop = { project?: Project; message?: string; why?: string };

export default function MvTree({ project, onChange, onStatus, onPick, onOpenSchedule, onShowOnSld }: {
  project: Project;
  onChange: (p: Project) => void;
  onStatus: (m: string) => void;
  /** A node was clicked (or chosen with Enter): the page shows it. */
  onPick: (nodeId: string) => void;
  onOpenSchedule?: (boardId: string) => void;
  onShowOnSld?: (boardId: string) => void;
}) {
  const [openSet, setOpenSet] = useStored<Record<string, boolean>>('mvTreeOpen', {});
  const [width, setWidth] = useStored('mvTree.width', 230);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string>();
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const [drag, setDrag] = useState<{ name: string; over?: string; why?: string } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string }>();
  const dialogs = useMvDialogs({ project, onChange, onStatus });
  const ref = useRef<HTMLElement>(null);

  const tree = useMemo(() => mvTree(project), [project]);
  const searching = !!q.trim();
  const shown = useMemo(() => filterTree(tree, q), [tree, q]);
  const isOpen = (n: MvTreeNode) => searching || (openSet[n.id] ?? OPEN_BY_DEFAULT.has(n.kind));
  const flat = useMemo(() => visibleNodes(shown, isOpen), [shown, openSet, searching]); // eslint-disable-line react-hooks/exhaustive-deps
  const ssCount = useMemo(() => flat.filter((n) => n.kind === 'ss').length, [flat]);
  const toggle = (n: MvTreeNode) => setOpenSet({ ...openSet, [n.id]: !isOpen(n) });
  const all = (open: boolean) => {
    const next: Record<string, boolean> = {};
    const walk = (n: MvTreeNode) => { if (n.children.length) next[n.id] = open; n.children.forEach(walk); };
    tree.forEach(walk);
    setOpenSet(next);
  };

  const loopName = (id?: string) => (id ? (project.mvLoops ?? []).find((l) => l.id === id)?.name ?? id : 'no loop');
  /** A radial loop is a feeder, not a ring. */
  const ringWord = (id?: string) => ((project.mvLoops ?? []).find((l) => l.id === id)?.networkType === 'radial' ? 'feeder' : 'ring');
  const apply = (r: { project: Project; message?: string }) => { if (r.project !== project) onChange(r.project); if (r.message) onStatus(r.message); };
  const firstBoard = (name: string) => substationRows(project).find((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase())?.transformers[0];

  // ---- What a drop does ---------------------------------------------------------------------------------------------
  function dropOn(name: string, target: MvTreeNode): Drop {
    const cur = loopOfSubstation(tree, name);
    if (target.kind === 'loop' || target.kind === 'noloop') {
      const to = target.kind === 'loop' ? target.id.slice(5) : undefined;
      if (to === cur) return { why: `${name} is on ${loopName(to)} already` };
      return { project: assignSubstationLoop(project, name, to), message: `${name} is on ${loopName(to)} (undo with ⌘Z)` };
    }
    if (target.kind !== 'ss') return { why: 'Drop on a loop or a substation' };
    if (target.label.trim().toLowerCase() === name.trim().toLowerCase()) return { why: 'Drop on another substation' };
    const to = loopOfSubstation(tree, target.label);
    if (to !== cur) return { project: assignSubstationLoop(project, name, to), message: `${name} is on ${loopName(to)} (undo with ⌘Z)` };
    const p = moveSubstationTo(project, name, target.label);
    if (p === project) return { why: `It is there already, or not on the same ${ringWord(to)}` };
    return { project: p, message: `${name} is now before ${target.label} (undo with ⌘Z)` };
  }

  // ---- Menus --------------------------------------------------------------------------------------------------------
  function addTransformer(name: string) {
    const row = substationRows(project).find((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase());
    const empty = row?.rmus.find((m) => !m.feeds.length);
    if (empty) { apply(addTransformerOnRmu(project, empty.name)); return; }
    const last = [...(row?.rmus ?? [])].reverse().find((m) => m.feeds.length)?.feeds.slice(-1)[0];
    if (last) apply(insertTransformerBelow(project, last));
  }
  function addSubstationTo(loopId?: string) {
    const made = createSubstation(project, newSubstationName(project));
    if (made.problem || !made.name) { onStatus(made.problem ?? 'Could not add a substation'); return; }
    // A substation holds a loop through its RMUs: the first one is added with it.
    const withRmu = addRmuTo(made.project, made.name).project;
    apply({ project: loopId ? assignSubstationLoop(withRmu, made.name, loopId) : withRmu, message: `${made.name} added to ${loopName(loopId)} (undo with ⌘Z)` });
  }
  function itemsFor(n: MvTreeNode): MvMenuItem[] {
    if (n.kind === 'ss') {
      const rows = substationRows(project);
      const i = rows.findIndex((r) => r.name.trim().toLowerCase() === n.label.trim().toLowerCase());
      const row = rows[i];
      const cur = loopOfSubstation(tree, n.label);
      const board = firstBoard(n.label);
      const empty = substationIsEmpty(project, n.label);
      return [
        { label: 'Edit substation…', shortcut: 'F2', onClick: () => dialogs.open({ kind: 'substation', name: n.label }) },
        { label: 'Add transformer', disabled: !row?.rmus.length, title: row?.rmus.length ? undefined : 'Add an RMU first', onClick: () => addTransformer(n.label) },
        { label: 'Add RMU', onClick: () => { const r = addRmuTo(project, n.label); apply({ project: r.project, message: `Added ${r.name} (RRT) to ${n.label} (undo with ⌘Z)` }); } },
        ...(cur ? [{ label: 'Move to no loop', onClick: () => apply({ project: assignSubstationLoop(project, n.label, undefined), message: `${n.label} is on no loop (undo with ⌘Z)` }) }] : []),
        ...(project.mvLoops ?? []).filter((l) => l.id !== cur).map((l): MvMenuItem => ({ label: `Move to ${l.name}`, onClick: () => apply({ project: assignSubstationLoop(project, n.label, l.id), message: `${n.label} is on ${l.name} (undo with ⌘Z)` }) })),
        'separator',
        { label: `Move up in ${ringWord(cur)}`, shortcut: '⌥↑', disabled: !canMoveSubstation(rows, i, -1), onClick: () => apply({ project: moveSubstation(project, n.label, -1) }) },
        { label: `Move down in ${ringWord(cur)}`, shortcut: '⌥↓', disabled: !canMoveSubstation(rows, i, 1), onClick: () => apply({ project: moveSubstation(project, n.label, 1) }) },
        ...(onShowOnSld && board ? ['separator' as const, { label: 'Show on SLD', onClick: () => onShowOnSld(board) }] : []),
        'separator',
        { label: 'Delete substation…', danger: true, disabled: !empty, title: empty ? undefined : `${n.label} holds an RMU or a transformer: it cannot be deleted`, onClick: () => dialogs.open({ kind: 'delete-ss', name: n.label }) }
      ];
    }
    if (n.kind === 'loop') {
      const id = n.id.slice(5);
      return [
        { label: 'Add substation', onClick: () => addSubstationTo(id) },
        { label: 'Rename loop…', onClick: () => setRenaming({ id, name: n.label }) }
      ];
    }
    if (n.kind === 'rmu') {
      const feeds = project.boards.find((b) => b.rmu?.trim() === n.label);
      return [
        { label: 'Edit RMU…', onClick: () => dialogs.open({ kind: 'rmu', name: n.label }) },
        { label: 'Add transformer', onClick: () => apply(addTransformerOnRmu(project, n.label)) },
        ...(feeds && onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(feeds.id) }] : []),
        'separator',
        { label: 'Delete RMU…', danger: true, disabled: !!feeds, title: feeds ? `${n.label} feeds ${feeds.id}: it cannot be deleted` : undefined, onClick: () => dialogs.open({ kind: 'delete-rmu', name: n.label }) }
      ];
    }
    if (n.kind === 'tx') {
      const id = n.id.slice(3);
      return [
        { label: 'Edit transformer…', onClick: () => dialogs.open({ kind: 'transformer', id }) },
        { label: 'Insert transformer below', onClick: () => apply(insertTransformerBelow(project, id)) },
        ...(onOpenSchedule || onShowOnSld ? ['separator' as const] : []),
        ...(onOpenSchedule ? [{ label: 'Open load schedule', onClick: () => onOpenSchedule(id) }] : []),
        ...(onShowOnSld ? [{ label: 'Show on SLD', onClick: () => onShowOnSld(id) }] : []),
        'separator',
        { label: 'Remove transformer…', danger: true, onClick: () => dialogs.open({ kind: 'remove-tx', id }) }
      ];
    }
    if (n.kind === 'gen') return mvSourceMenu(project, n.id.slice(4), onChange, onStatus, dialogs.open);
    return [];
  }

  // ---- Header buttons: act on the selected substation, like the panel tree's ----
  const selNode = flat.find((n) => n.id === sel);
  const selSs = selNode?.kind === 'ss' ? selNode : undefined;
  const ssRows = substationRows(project);
  const ssAt = selSs ? ssRows.findIndex((r) => r.name.trim().toLowerCase() === selSs.label.trim().toLowerCase()) : -1;
  const ssEmpty = selSs ? substationIsEmpty(project, selSs.label) : false;
  const selWord = ringWord(selSs ? loopOfSubstation(tree, selSs.label) : undefined);
  /** A new substation goes on the selected one's loop, or the selected loop, else the first loop (none if there is no loop). */
  const addLoopId = selSs ? loopOfSubstation(tree, selSs.label)
    : selNode?.kind === 'loop' ? selNode.id.slice(5)
    : selNode?.kind === 'noloop' ? undefined
    : (project.mvLoops ?? [])[0]?.id;

  // ---- Events -------------------------------------------------------------------------------------------------------
  const pick = (n: MvTreeNode) => { setSel(n.id); onPick(n.id); };
  function edit(n: MvTreeNode) {
    if (n.kind === 'ss') dialogs.open({ kind: 'substation', name: n.label });
    else if (n.kind === 'rmu') dialogs.open({ kind: 'rmu', name: n.label });
    else if (n.kind === 'tx') dialogs.open({ kind: 'transformer', id: n.id.slice(3) });
    else if (n.kind === 'gen') dialogs.open({ kind: 'generator', id: n.id.slice(4) });
  }
  function onKey(e: ReactKeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    const i = flat.findIndex((n) => n.id === sel);
    const n = flat[i];
    const go = (j: number) => { const t = flat[Math.max(0, Math.min(flat.length - 1, j))]; if (t) setSel(t.id); };
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      if (n?.kind === 'ss') apply({ project: moveSubstation(project, n.label, e.key === 'ArrowUp' ? -1 : 1) });
    } else if (e.key === 'ArrowDown') { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); go(i < 0 ? 0 : i - 1); }
    else if (e.key === 'ArrowRight' && n) {
      e.preventDefault();
      if (n.children.length && !isOpen(n)) toggle(n); else if (n.children.length) go(i + 1);
    } else if (e.key === 'ArrowLeft' && n) {
      e.preventDefault();
      if (n.children.length && isOpen(n)) toggle(n);
      else { const up = flat.slice(0, i).reverse().find((x) => x.children.some((c) => c.id === n.id)); if (up) setSel(up.id); }
    } else if (e.key === 'Enter' && n) { e.preventDefault(); pick(n); }
    else if (e.key === 'F2' && n) { e.preventDefault(); edit(n); }
  }
  const startResize = (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = width;
    const move = (ev: PointerEvent) => setWidth(Math.max(170, Math.min(460, w0 + ev.clientX - x0)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const row = (n: MvTreeNode, depth: number): JSX.Element => {
    const open = isOpen(n);
    const grp = n.kind === 'grid' || n.kind === 'loop' || n.kind === 'noloop' || n.kind === 'gens';
    const over = drag?.over === n.id;
    const cls = ['tree-row', grp ? 'tree-grp' : '', grp && depth === 0 ? 'tree-grp0' : '', n.id === sel ? 'on' : '', drag?.name === n.label && n.kind === 'ss' ? 'dragging' : '', over ? (drag?.why ? 'drop-no' : 'drop-ok') : ''].filter(Boolean).join(' ');
    return (
      <div key={n.id} role="treeitem" aria-expanded={n.children.length ? open : undefined} aria-selected={n.id === sel}>
        <div
          className={cls}
          data-node={n.id}
          style={{ paddingLeft: 4 + depth * 14 }}
          draggable={n.kind === 'ss'}
          title={over && drag?.why ? drag.why : n.kind === 'ss' ? `${n.label}\nDrag onto a loop to move it, onto a substation to place it before that one` : undefined}
          onDragStart={(e) => { const dt = (e as { dataTransfer?: DataTransfer }).dataTransfer; if (dt) { dt.effectAllowed = 'move'; dt.setData('text/plain', n.label); } setSel(n.id); setDrag({ name: n.label }); }}
          onDragOver={(e) => {
            if (!drag) return;
            const why = drag.over === n.id ? drag.why : dropOn(drag.name, n).why;
            if (!why) e.preventDefault();
            if (drag.over !== n.id) setDrag({ ...drag, over: n.id, why });
          }}
          onDragLeave={() => { if (drag?.over === n.id) setDrag({ ...drag, over: undefined, why: undefined }); }}
          onDrop={(e) => { e.preventDefault(); const d = drag; setDrag(null); if (!d) return; const r = dropOn(d.name, n); if (r.project) apply({ project: r.project, message: r.message }); }}
          onDragEnd={() => setDrag(null)}
          onClick={() => pick(n)}
          onDoubleClick={() => { if (n.children.length && grp) toggle(n); else edit(n); }}
          onContextMenu={(e) => { const items = itemsFor(n); if (!items.length) return; e.preventDefault(); setSel(n.id); setMenu({ x: e.clientX, y: e.clientY, title: n.label, items }); }}
        >
          <button className="tree-tw" onClick={(e) => { e.stopPropagation(); if (n.children.length) toggle(n); }} tabIndex={-1} aria-hidden>
            {n.children.length ? (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : null}
          </button>
          {n.status && <span className={`tree-dot ${n.status}`} />}
          <span className="tree-id">{n.label}</span>
          {n.detail && <span className={n.kind === 'tx' ? 'tree-tx' : 'm'}>{n.detail}</span>}
        </div>
        {open && n.children.length > 0 && <div role="group">{n.children.map((c) => row(c, depth + 1))}</div>}
      </div>
    );
  };

  return (
    <aside className="tree" ref={ref} style={{ width }} aria-label="MV tree" data-doc-id="mv-tree">
      <div className="tree-head">
        <b>MV</b><span className="m">{ssCount}</span>
        <span className="sp" />
        <button className="icon-btn" title={`Add a substation on ${loopName(addLoopId)}`} onClick={() => addSubstationTo(addLoopId)}><Plus size={14} /></button>
        <button className="icon-btn" disabled={!selSs} title={selSs ? `Edit ${selSs.label} (F2)` : 'Edit substation (select one)'} onClick={() => selSs && dialogs.open({ kind: 'substation', name: selSs.label })}><Pencil size={14} /></button>
        <button className="icon-btn" disabled={!selSs || !canMoveSubstation(ssRows, ssAt, -1)} title={`Move up in ${selWord} (Alt+↑)`} onClick={() => selSs && apply({ project: moveSubstation(project, selSs.label, -1) })}><ArrowUp size={14} /></button>
        <button className="icon-btn" disabled={!selSs || !canMoveSubstation(ssRows, ssAt, 1)} title={`Move down in ${selWord} (Alt+↓)`} onClick={() => selSs && apply({ project: moveSubstation(project, selSs.label, 1) })}><ArrowDown size={14} /></button>
        <button className="icon-btn" aria-label="Delete substation" disabled={!selSs || !ssEmpty} title={!selSs ? 'Delete substation (select one)' : ssEmpty ? `Delete ${selSs.label}` : `${selSs.label} holds an RMU or a transformer: it cannot be deleted`} onClick={() => selSs && dialogs.open({ kind: 'delete-ss', name: selSs.label })}><Trash2 size={14} /></button>
        <button className="icon-btn" title="Collapse all" onClick={() => all(false)}><ChevronsDownUp size={14} /></button>
        <button className="icon-btn" title="Expand all" onClick={() => all(true)}><ChevronsUpDown size={14} /></button>
      </div>
      <input className="tree-search" type="search" placeholder="Find a substation, RMU or transformer…" aria-label="Find in the MV tree" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tree-body" role="tree" tabIndex={0} onKeyDown={onKey} aria-label={`MV side — arrows to move, Enter to find it, F2 to edit, Alt+↑↓ to move a substation in the ${selWord}`}>
        {shown.map((n) => row(n, 0))}
        {searching && !shown.length && <p className="m tree-tip">Nothing matches.</p>}
      </div>
      <div className="tree-foot"><p className="m tree-tip">Click to find it, double-click to edit, right-click for its menu</p></div>
      <div className="tree-resize" onPointerDown={startResize} onDoubleClick={() => setWidth(230)} title="Drag to resize" />
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {renaming && (
        <Modal onClose={() => setRenaming(undefined)} label={`Rename ${renaming.name}`} onSubmit={(e) => {
          e.preventDefault();
          const name = renaming.name.trim();
          if (name) apply({ project: updateMvLoop(project, renaming.id, { name }), message: `Loop renamed to ${name} (undo with ⌘Z)` });
          setRenaming(undefined);
        }}>
          <h3>Rename loop</h3>
          <div className="form-kv"><label>Name<input autoFocus value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} /></label></div>
          <div className="modal-actions">
            <span className="sp" />
            <button type="button" className="chip" onClick={() => setRenaming(undefined)}>Cancel</button>
            <button type="submit" className="chip primary">Save</button>
          </div>
        </Modal>
      )}
      {dialogs.node}
    </aside>
  );
}
