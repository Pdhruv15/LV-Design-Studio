import { useEffect, useRef } from 'react';
import { useMenuPos } from './PanelTree';

export type MvMenuItem =
  | { label: string; shortcut?: string; disabled?: boolean; danger?: boolean; title?: string; onClick: () => void }
  | 'separator';

/** The right-click menu of the MV side tables: the Load schedule tree's menu look (`.tree-menu`), opened where the
 * pointer is. Esc or a click elsewhere closes it; the arrow keys move between items and Enter chooses. */
export default function MvMenu({ x, y, title, items, onClose }: { x: number; y: number; title: string; items: MvMenuItem[]; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const pos = useMenuPos(box, { x, y });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = box.current;
    el?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
    const down = (e: MouseEvent) => { if (!el?.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const all = [...(el?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
      if (!all.length) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = e.key === 'ArrowDown' ? (at + 1) % all.length : (at - 1 + all.length) % all.length;
      all[next].focus();
    };
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, []);
  return (
    <div ref={box} className="tree-menu" role="menu" aria-label={title} style={{ left: pos.left, top: pos.top }} onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <div className="tree-menu-h">{title}</div>
      {items.map((it, i) => it === 'separator'
        ? <hr key={`s${i}`} />
        : <button key={it.label} type="button" role="menuitem" disabled={it.disabled} title={it.title} className={it.danger ? 'bad' : undefined}
            onClick={() => { close.current(); it.onClick(); }}>
            {it.label}{it.shortcut && <span className="m"> {it.shortcut}</span>}
          </button>)}
    </div>
  );
}
