import { useEffect, useRef, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** The Excel-style ribbon a page carries under the main tab row (Specification; Sheets has the same look): tabs,
 * groups with a caption, large tools, small labelled tools in two rows, and icon-only tools. Spacing as the
 * approved mockup, tightened so it fits: up to three rows of small tools, 10 px each side of a group divider. It stays
 * at the top while the page scrolls, and groups wrap to a second line instead of scrolling sideways. Styles are scoped by the `prb-` prefix
 * and use the theme's colour variables. */

export const LATER = 'Comes in a later stage';
export const RIBBON_CSS = `
.prb { border-bottom: 1px solid var(--line); background: var(--panel); overflow: hidden; position: sticky; top: 0; z-index: 15; flex: none; }
@media (max-height: 600px) { .prb { position: static; } }
.prb-tabs { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid var(--line); padding: 0 12px; }
.prb-tablist { display: flex; flex-wrap: wrap; gap: 4px; }
.prb-tab { height: 30px; padding: 0 14px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--mut); font: inherit; cursor: pointer; }
.prb-tab[aria-selected="true"] { color: var(--tx); font-weight: 600; border-bottom-color: var(--acc); }
.prb-tab:disabled { opacity: 0.5; cursor: default; }
.prb-aside { flex: 1 1 0; min-width: 0; display: flex; align-items: center; justify-content: flex-end; }
.prb-body { display: flex; flex-wrap: wrap; row-gap: 4px; padding: 4px 0; }
.prb-group { display: flex; flex-direction: column; justify-content: space-between; gap: 2px; padding: 0 10px; border-right: 1px solid var(--line); flex: none; }
.prb-group:last-child { border-right: 0; }
.prb-tools { display: flex; gap: 4px; align-items: center; min-height: 68px; }
.prb-name { font-size: 10.5px; color: var(--mut); text-align: center; }
.prb-big { box-sizing: border-box; width: 72px; height: 68px; padding: 2px 4px; border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--tx); font: inherit; font-size: 11.5px; line-height: 1.25; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; cursor: pointer; }
.prb-col { display: grid; grid-template-rows: repeat(3, 22px); grid-auto-flow: column; gap: 1px; }
.prb-sm { box-sizing: border-box; height: 22px; padding: 0 8px; border-radius: 6px; border: 1px solid transparent; background: transparent; color: var(--tx); font: inherit; font-size: 12px; white-space: nowrap; display: flex; align-items: center; gap: 6px; text-align: left; cursor: pointer; }
.prb-icons { display: grid; grid-template-columns: repeat(3, 32px); gap: 4px; }
.prb-ic { box-sizing: border-box; width: 32px; height: 32px; padding: 0; border-radius: 6px; border: 1px solid var(--line); background: var(--p2); color: var(--tx); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.prb-big:hover:not(:disabled), .prb-sm:hover:not(:disabled), .prb-ic:hover:not(:disabled) { background: var(--p2); border-color: var(--line-strong); }
.prb-ic[aria-pressed="true"], .prb-sm[aria-pressed="true"] { outline: 1px solid var(--acc); }
.prb-big:disabled, .prb-sm:disabled, .prb-ic:disabled { opacity: 0.45; cursor: default; }
.prb-big svg, .prb-sm svg, .prb-ic svg { color: var(--acc); flex: none; }
.prb-big svg { width: 22px; height: 22px; }
.prb-sm svg { width: 15px; height: 15px; }
`;

/** The ribbon: its tabs (a tab with no content yet is shown greyed) and the tools of the one that is open. */
export function PageRibbon<T extends string>({ label, tabs, tab, onTab, aside, children }: { label: string; tabs: { id: T | null; name: string }[]; tab: T; onTab: (t: T) => void; aside?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // The page below needs the ribbon's height, which changes when its groups wrap, to keep its own parts clear of it.
  useEffect(() => {
    const el = ref.current;
    const page = el?.parentElement;
    if (!el || !page || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => page.style.setProperty('--prb-h', `${el.offsetHeight}px`));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="prb" ref={ref}>
      <div className="prb-tabs">
        <div className="prb-tablist" role="tablist" aria-label={label}>
        {tabs.map((t) => (t.id === null
          ? <button key={t.name} type="button" role="tab" className="prb-tab" aria-selected={false} disabled title={LATER}>{t.name}</button>
          : <button key={t.name} type="button" role="tab" className="prb-tab" aria-selected={tab === t.id} onClick={() => onTab(t.id!)}>{t.name}</button>))}
        </div>
        {aside && <div className="prb-aside">{aside}</div>}
      </div>
      <div className="prb-body">{children}</div>
    </div>
  );
}
export function Group({ name, children }: { name: string; children: ReactNode }) {
  return <div className="prb-group" role="group" aria-label={name}><div className="prb-tools">{children}</div><span className="prb-name">{name}</span></div>;
}
export const Rows = ({ children }: { children: ReactNode }) => <div className="prb-col">{children}</div>;
export const Icons = ({ children }: { children: ReactNode }) => <div className="prb-icons">{children}</div>;
export function Big({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick?: () => void; disabled?: boolean }) {
  return <button type="button" className="prb-big" onClick={onClick} disabled={disabled || !onClick} title={onClick ? label : LATER}><Icon size={26} aria-hidden /><span>{label}</span></button>;
}
export function Small({ icon: Icon, label, onClick, disabled, pressed }: { icon: LucideIcon; label: string; onClick?: () => void; disabled?: boolean; pressed?: boolean }) {
  return <button type="button" className="prb-sm" onClick={onClick} disabled={disabled || !onClick} aria-pressed={pressed} title={onClick ? label : LATER}><Icon size={18} aria-hidden /><span>{label}</span></button>;
}
export function IconTool({ icon: Icon, label, onClick, disabled, pressed }: { icon: LucideIcon; label: string; onClick?: () => void; disabled?: boolean; pressed?: boolean }) {
  return <button type="button" className="prb-ic" onClick={onClick} disabled={disabled || !onClick} aria-label={label} aria-pressed={pressed} title={onClick ? label : `${label} — ${LATER.toLowerCase()}`}><Icon size={18} aria-hidden /></button>;
}
