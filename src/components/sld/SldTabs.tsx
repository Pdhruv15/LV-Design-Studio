import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SquareArrowDownLeft, SquareArrowOutUpRight } from 'lucide-react';
import { useOwnerWindow } from '../detached/ownerWindow';
import { leavesFrom, type ScreenPoint } from '../detached/tabDrag';
import { useTabDrag } from '../detached/useTabDrag';

/** `system` is the LV tab (the only system diagram of a project with no MV side), `mv` the MV side, `network` both. */
export type SldMode = 'system' | 'mv' | 'network' | 'board' | 'earthing' | 'riser' | 'shortCircuit' | 'voltageDrop' | 'motorStarting';

/** The name of an SLD tab (the window title and the notice use it). */
export const SLD_TAB_LABEL: Record<SldMode, string> = { system: 'LV', mv: 'MV', network: 'Entire network', board: 'Board', earthing: 'Earthing', riser: 'Riser', shortCircuit: 'Short circuit', voltageDrop: 'Voltage drop', motorStarting: 'Motor starting' };

const TIPS = (mod: string): Record<SldMode, string> => ({
  system: `LV system diagram: the transformers and every board (${mod}1)`,
  mv: `MV system diagram: sources, ring, substations, RMUs and transformers, each main board as its name (${mod}9)`,
  network: 'The MV side and every board on one diagram',
  board: `The selected board's own diagram (${mod}2)`,
  earthing: `Earth pits: earthing schematic, pit tests and checks (${mod}3)`,
  riser: `Riser diagram of a building: each board on its level (${mod}4)`,
  shortCircuit: `Fault levels on cables and busbars, no switchgear (${mod}6)`,
  voltageDrop: `Voltage drop on each cable and at each busbar, no switchgear (${mod}7)`,
  motorStarting: `Voltage dip at each busbar and at each motor while it starts, no switchgear (${mod}8)`
});

/** The row of SLD tabs (LV, MV and, with an MV side, Entire network; then Board, Earthing, Riser, Short circuit, Voltage drop, Motor starting). One tab can run in a window of its own: the main window
 * shows a small mark after it and offers Move to new window on its right-click menu and at the end of the row; that
 * window (`inWindow`) shows the one tab and Put back in main window. A tab dragged out of the window (or well below the
 * row) moves to a window of its own; in that window it goes back when dropped on the main window's row (`onDragBack`).
 * `children` sit between the tabs and the button. */
export default function SldTabs({ mode, onMode, boardId, mod, out, onDetach, onDock, onDragBack, inWindow, hasMv, children }: {
  mode: SldMode;
  onMode: (m: SldMode) => void;
  boardId: string;
  mod: string;
  /** The tab that is in a window of its own. */
  out: SldMode | null;
  /** Moves the tab to a window of its own (`at`: where it was dropped on the screen, when dragged). */
  onDetach: (m: SldMode, at?: ScreenPoint) => void;
  onDock: () => void;
  /** In the tab's own window: the tab was dragged and dropped at this screen point (the caller puts it back over the main row). */
  onDragBack?: (at: ScreenPoint) => void;
  /** Drawn in the tab's own window: only `mode` shows. */
  inWindow?: boolean;
  /** The project has an MV side: the Entire network tab shows. */
  hasMv?: boolean;
  children?: ReactNode;
}) {
  const ow = useOwnerWindow();
  const [menu, setMenu] = useState<{ mode: SldMode; x: number; y: number } | null>(null);
  // Esc shuts the menu and nothing else.
  useEffect(() => {
    if (!menu) return undefined;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } };
    ow.addEventListener('keydown', esc, true);
    return () => ow.removeEventListener('keydown', esc, true);
  }, [menu, ow]);
  const root = useRef<HTMLDivElement>(null);
  const drag = useTabDrag<SldMode>(ow, (m, at) => {
    if (inWindow) onDragBack?.(at);
    else if (leavesFrom(ow, root.current, at)) onDetach(m, at);
  });
  const tips = TIPS(mod);
  const label = (m: SldMode) => (m === 'board' && !inWindow ? `Board: ${boardId}` : SLD_TAB_LABEL[m]);
  const groups: [string, SldMode[]][] = inWindow ? [['Diagram', [mode]]] : [
    ['System diagram', ['system', 'mv', ...(hasMv ? ['network' as const] : [])]],
    ['Diagram', ['board', 'earthing', 'riser', 'shortCircuit', 'voltageDrop', 'motorStarting']]
  ];
  // The tab asked about: a tab that is out is put back, another moves out (one at a time).
  const outHere = menu ? out === menu.mode : false;
  const busy = !!out && !inWindow && !outHere;
  return (
    <div ref={root} className="sld-tabs" data-doc-id="sld-view-tabs">
      {groups.map(([name, modes]) => <div key={name} className="seg" role="tablist" aria-label={name}>
        {modes.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => onMode(m)} title={tips[m]} onPointerDown={(e) => drag(e, m)}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ mode: m, x: e.clientX, y: e.clientY }); }}>
            {label(m)}{!inWindow && out === m && <SquareArrowOutUpRight size={12} strokeWidth={1.8} aria-label="Open in its own window" style={{ marginLeft: 4, verticalAlign: '-1px' }} />}
          </button>
        ))}
      </div>)}
      {children}
      {inWindow
        ? <button className="dtw-dock" title="Put back in the main window" onClick={onDock}><SquareArrowDownLeft size={14} strokeWidth={1.8} aria-hidden />Put back in main window</button>
        : <button className="icon-btn" aria-label={`Move ${SLD_TAB_LABEL[mode]} to a new window`} title={out === mode ? `${SLD_TAB_LABEL[mode]} is in its own window` : `Move ${SLD_TAB_LABEL[mode]} to a new window`} disabled={!!out} onClick={() => onDetach(mode)}><SquareArrowOutUpRight size={14} strokeWidth={1.8} aria-hidden /></button>}
      {menu && (
        <>
          <div className="st-cover" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div className="dw-menu st-ctx cad-tab-menu" role="menu" aria-label={SLD_TAB_LABEL[menu.mode]} style={{ left: Math.max(8, Math.min(menu.x, ow.innerWidth - 236)), top: menu.y }}>
            {inWindow || outHere
              ? <button role="menuitem" autoFocus className="dtw-item" onClick={() => { setMenu(null); onDock(); }}><SquareArrowDownLeft size={14} strokeWidth={1.8} aria-hidden />Put back in main window</button>
              : <button role="menuitem" autoFocus className="dtw-item" disabled={busy} title={busy ? 'Put the tab in the other window back first' : undefined} onClick={() => { setMenu(null); onDetach(menu.mode); }}><SquareArrowOutUpRight size={14} strokeWidth={1.8} aria-hidden />Move to new window</button>}
          </div>
        </>
      )}
    </div>
  );
}
