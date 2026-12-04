import { useEffect, useRef, useState } from 'react';
import { Plus, SquareArrowDownLeft, SquareArrowOutUpRight, X } from 'lucide-react';
import { useOwnerWindow } from '../detached/ownerWindow';
import { leavesFrom, type ScreenPoint } from '../detached/tabDrag';
import { useTabDrag } from '../detached/useTabDrag';
import { planLevel } from './cadFileMenu';
import { isTbFile } from '../../model/titleBlockCad';
import { blockEditorOf } from '../../model/cadBlockEditor';
import type { CadState } from './cadState';
import type { CadView } from '../../engines/cad/cadEngine';
import type { Project } from '../../types';

/** The drawings open in Design CAD, a tab each with its level: a click shows it, × closes it, a right-click has the
 * other ways to close; + opens another. A tab dragged out of the window (or well below the row) moves to a window of its
 * own; in a drawing's own window it goes back when dropped on the main window's row. Nothing shows while no drawing is open (the page offers to open one). */
export default function CadTabs({ cad, project, busy, onOpen, onClose, onDetach, onDock, onMoveOut, onMoveBack }: {
  cad: CadState;
  project: Project;
  busy: boolean;
  onOpen: () => void;
  /** Closes these drawings, or all of them when none are named. */
  onClose: (views?: CadView[]) => void;
  /** In the main window: moves Design CAD to a window of its own. */
  onDetach?: () => void;
  /** In Design CAD's own window: puts it back in the main window. */
  onDock?: () => void;
  /** Tab menu or a drag out: moves this drawing to a window of its own (`at`: where the tab was dropped on the screen). */
  onMoveOut?: (v: CadView, at?: ScreenPoint) => void;
  /** In a drawing's own window, tab menu or a drag: moves this drawing back to the main window (`at`: where the tab was
   * dropped on the screen; the caller moves it only when that is over the main window's tab row). */
  onMoveBack?: (v: CadView, at?: ScreenPoint) => void;
}) {
  const ow = useOwnerWindow();
  const [menu, setMenu] = useState<{ view: CadView; x: number; y: number } | null>(null);
  // Esc shuts the menu and nothing else (the page takes Esc to cancel a command).
  useEffect(() => {
    if (!menu) return undefined;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } };
    ow.addEventListener('keydown', esc, true);
    return () => ow.removeEventListener('keydown', esc, true);
  }, [menu, ow]);
  const { drawings, view: shown } = cad;
  // The row scrolls when it is full: the tab showing stays in view.
  const row = useRef<HTMLDivElement>(null);
  const drag = useTabDrag<CadView>(ow, (v, at) => {
    if (onMoveOut && leavesFrom(ow, row.current, at)) onMoveOut(v, at);
    else if (onMoveBack) onMoveBack(v, at);
  });
  useEffect(() => { row.current?.querySelector('.cad-tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [shown]);
  if (!drawings.length && !onDock) return null;
  const closeFromMenu = (views?: CadView[]) => { setMenu(null); onClose(views); };
  return (
    <>
      <div ref={row} className="cad-tabs" role="tablist" aria-label="Open drawings">
        {drawings.map((v, i) => {
          const { floor, set } = planLevel(project, v.file), be = blockEditorOf(v.file);
          return (
            <div key={v.file} className={`cad-tab${v === shown ? ' on' : ''}`} onContextMenu={(e) => { e.preventDefault(); setMenu({ view: v, x: e.clientX, y: e.clientY }); }}>
              <button
                onPointerDown={onMoveOut || onMoveBack ? (e) => drag(e, v) : undefined}
                role="tab" aria-selected={v === shown} tabIndex={v === shown ? 0 : -1} className="cad-tab-name" title={`${v.path ?? v.file} — right-click for more`}
                // A mouse click leaves the keys to the drawing (Space pans); the keyboard stays on the tab.
                onClick={(e) => { cad.show(v); if (e.detail) e.currentTarget.blur(); }}
                onKeyDown={(e) => {
                  // Arrow keys move between tabs; Home / End to the first / last.
                  const k = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? drawings.length - 1 : null;
                  if (k === null) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const to = (k + drawings.length) % drawings.length;
                  cad.show(drawings[to]);
                  (e.currentTarget.closest('.cad-tabs')?.querySelectorAll('[role="tab"]')[to] as HTMLElement | undefined)?.focus();
                }}>
                <span className="m">{be ? 'Block editor' : isTbFile(v.file) ? 'Title block' : floor && set ? floor.name : 'Level?'} · </span>{be ? `${be.name} (in ${be.host})` : v.file}{cad.isDirty(v.file) && <span className="cad-tab-dirty" aria-label="changed since saved" title="Changed since saved">●</span>}
              </button>
              <button className="cad-tab-x" aria-label={`Close ${v.file}`} title="Close this drawing (CLOSE). What you drew stays in the project." onClick={() => onClose([v])}><X size={12} strokeWidth={2} /></button>
            </div>
          );
        })}
        <button className="cad-tab-add" aria-label="Open a drawing" title="Open a drawing (OPEN)" disabled={busy} onClick={(e) => { onOpen(); if (e.detail) e.currentTarget.blur(); }}><Plus size={16} strokeWidth={2} /></button>
        {onDetach && <button className="cad-tab-add dtw-out" aria-label="Move Design CAD to a new window" title="Move Design CAD to a new window" onClick={onDetach}><SquareArrowOutUpRight size={14} strokeWidth={1.8} aria-hidden /></button>}
        {onDock && <button className="dtw-dock" title="Put Design CAD back in the main window" onClick={onDock}><SquareArrowDownLeft size={14} strokeWidth={1.8} aria-hidden />Put back in main window</button>}
      </div>
      {menu && (
        <>
          <div className="st-cover" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div className="dw-menu st-ctx cad-tab-menu" role="menu" aria-label={`Close ${menu.view.file}`} style={{ left: Math.max(8, Math.min(menu.x, ow.innerWidth - 236)), top: menu.y }}>
            {(onMoveOut || onDetach) && <button role="menuitem" autoFocus className="dtw-item" onClick={() => { setMenu(null); if (onMoveOut) onMoveOut(menu.view); else onDetach?.(); }}><SquareArrowOutUpRight size={14} strokeWidth={1.8} aria-hidden />Move to new window</button>}
            {onMoveOut && onDetach && <button role="menuitem" className="dtw-item" onClick={() => { setMenu(null); onDetach(); }}><SquareArrowOutUpRight size={14} strokeWidth={1.8} aria-hidden />Move Design CAD to new window</button>}
            {onMoveBack && <button role="menuitem" autoFocus className="dtw-item" onClick={() => { setMenu(null); onMoveBack(menu.view); }}><SquareArrowDownLeft size={14} strokeWidth={1.8} aria-hidden />Move to main window</button>}
            {onDock && <button role="menuitem" autoFocus className="dtw-item" onClick={() => { setMenu(null); onDock(); }}><SquareArrowDownLeft size={14} strokeWidth={1.8} aria-hidden />Put back in main window</button>}
            {(onMoveOut || onMoveBack || onDetach || onDock) && <hr />}
            <button role="menuitem" autoFocus={!onMoveOut && !onMoveBack && !onDetach && !onDock} onClick={() => closeFromMenu([menu.view])}>Close</button>
            <button role="menuitem" disabled={drawings.length < 2} onClick={() => closeFromMenu(drawings.filter((v) => v !== menu.view))}>Close others</button>
            <button role="menuitem" onClick={() => closeFromMenu()}>Close all</button>
          </div>
        </>
      )}
    </>
  );
}
