import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import type { LiveStatus } from '../model/liveLink';

export interface McpSwitch {
  /** The live link's switch (Preferences → Appearance & saving keeps the same one). */
  on: boolean;
  onToggle: () => void;
}

const COPIES = [
  { write: false, label: 'Copy: read only', note: 'looks and checks, changes nothing' },
  { write: true, label: 'Copy: read and change', note: 'may change saved projects, after a preview' }
];

/** In the top bar, and on Design CAD's status bar after Drafting settings: MCP turns the live link on and off (an AI program may read the project open here), and the
 * copy button copies what the engineer's own AI program needs to start this app's MCP server. Desktop app only. */
export default function McpControl({ on, onToggle, onSay, place }: McpSwitch & { onSay: (line: string) => void; place: 'top' | 'status' }) {
  const top = place === 'top', btn = top ? 'chip' : 'cad-tg';
  const bridge = typeof window !== 'undefined' ? window.lvds?.liveLink : undefined;
  const [live, setLive] = useState<LiveStatus | undefined>();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null), copyBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!bridge) return;
    bridge.status().then(setLive, () => { /* older build */ });
    return bridge.onStatus(setLive);
  }, [bridge]);
  // A press anywhere else, or Esc, closes the list (the document it is in: Design CAD may have a window of its own).
  useEffect(() => {
    const doc = copyBtn.current?.ownerDocument;
    if (!open || !doc) return;
    const down = (e: Event) => { const t = e.target as Node; if (!menu.current?.contains(t) && !copyBtn.current?.contains(t)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); } };
    doc.addEventListener('mousedown', down, true);
    doc.addEventListener('keydown', key, true);
    return () => { doc.removeEventListener('mousedown', down, true); doc.removeEventListener('keydown', key, true); };
  }, [open]);

  const active = !!bridge && on, clients = active ? live?.clients ?? 0 : 0;
  const title = !bridge ? 'MCP connections: desktop app only'
    : !active ? 'MCP connections are off: an AI program cannot reach the project open here (one already set up can still work on saved files). Click to turn on'
      : `MCP connections are on: ${clients ? `${clients} AI program${clients > 1 ? 's' : ''} connected` : 'no AI program connected'}. A connected AI program can read the open project, run the calculations and open a view. Click to turn off`;
  const copy = async (write: boolean) => {
    setOpen(false);
    try {
      await bridge!.copyConfig!(write);
      onSay(`MCP  Connection details copied (${write ? 'read and change saved projects' : 'read only'}). Paste them into the MCP settings of your AI program, then restart it.${on ? '' : ' MCP is off: turn it on to let the program read the project open here.'}`);
    } catch (e) {
      // Electron puts "Error invoking remote method '…': Error: " before the reason.
      onSay(`MCP  Not copied: ${(e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')}`);
    }
  };
  // The press leaves the focus where it was (Design CAD's command input).
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  return (
    <span className={top ? 'menu-btn' : 'cad-tgg'} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: top ? 'var(--space-1)' : undefined }}>
      <button type="button" className={`${btn}${active ? ' on' : ''}`} aria-pressed={active} disabled={!bridge} title={title} onMouseDown={keep} onClick={onToggle}>MCP{clients ? ` ${clients}` : ''}</button>
      <button ref={copyBtn} type="button" className={top ? 'chip' : 'cad-tg cad-tgi'} aria-label="Copy MCP connection details" aria-haspopup="menu" aria-expanded={open} disabled={!bridge?.copyConfig}
        title="Copy MCP connection details, to paste into the MCP settings of your AI program" onMouseDown={keep} onClick={() => setOpen((o) => !o)}><Copy size={top ? 14 : 16} strokeWidth={1.7} aria-hidden="true" /></button>
      {open && (
        <div ref={menu} className={top ? 'menu-pop right' : 'cad-ac'} role="menu" aria-label="MCP connection details" style={top ? undefined : { left: 0, whiteSpace: 'nowrap' }}>
          {COPIES.map((c) => <button key={c.label} type="button" role="menuitem" onMouseDown={keep} onClick={() => void copy(c.write)}><span>{c.label}</span>{top && <br />}<small className="m">{c.note}</small></button>)}
        </div>
      )}
    </span>
  );
}
