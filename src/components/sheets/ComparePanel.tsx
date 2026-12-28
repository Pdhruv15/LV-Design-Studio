import { X } from 'lucide-react';
import type { CompareLine } from '../../docs/sheetCompare';
import { PANEL_CSS } from './panelCss';

/** The Compare with project panel of the Sheets page: each typed value beside the project's, ticked to apply or to discard. */
const CSS = `
.shl-cmp { display: grid; grid-template-columns: 20px 1fr; gap: 8px; padding: 8px 0; border-top: 1px solid var(--line); }
.shl-cmp input { width: 16px; height: 16px; margin: 2px 0 0; padding: 0; }
.shl-cmp button { padding: 0; border: 0; background: transparent; color: var(--tx); font: inherit; font-weight: 600; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.shl-cmp div > div { overflow-wrap: anywhere; }
`;
const HEAD = { ok: '', check: 'Check: ', refused: 'Refused: ' };

export default function ComparePanel({ linked, lines, ticked, going, chosen, onTick, onGo, onApply, onDiscard, onClose }: {
  linked: boolean; lines: CompareLine[]; ticked: (l: CompareLine) => boolean;
  /** Ticked lines Apply takes, and all ticked lines. */
  going: number; chosen: number;
  onTick: (id: string, on: boolean) => void; onGo: (cell: string) => void; onApply: () => void; onDiscard: () => void; onClose: () => void;
}) {
  return (
    <aside className="shl" aria-label="Compare with project">
      <style>{PANEL_CSS + CSS}</style>
      <div className="shl-head"><h4>Compare with project</h4><button type="button" className="shl-btn shl-x" aria-label="Close" onClick={onClose}><X size={16} aria-hidden /></button></div>
      {!linked ? <p>Link this sheet to a board with Template use set to Linked editing (Electrical, Link columns) to compare it.</p>
        : !lines.length ? <p>Nothing typed is waiting: the sheet agrees with the project.</p>
        : <>
          <p className="shl-mut">{lines.length} typed {lines.length === 1 ? 'value differs' : 'values differ'} from the project.</p>
          {lines.map((l) => (
            <div key={l.id} className="shl-cmp">
              <input type="checkbox" aria-label={`Take ${l.title}`} checked={ticked(l)} onChange={(e) => onTick(l.id, e.currentTarget.checked)} />
              <div>
                <button type="button" onClick={() => onGo(l.cell)} title={`Go to ${l.cell}`}>{l.title}</button>
                <div>Project: {l.before}. Typed: {l.typed}</div>
                {l.notes.length > 0 && <div><b>{HEAD[l.kind]}</b>{l.notes.join('; ')}</div>}
                {!l.notes.length && <div className="shl-mut">{ticked(l) ? 'Will be applied' : 'Stays in the sheet'}</div>}
              </div>
            </div>
          ))}
          <div className="shl-row">
            <button type="button" className="shl-btn shl-go" disabled={!going} onClick={onApply}>Apply ticked ({going})</button>
            <button type="button" className="shl-btn" disabled={!chosen} onClick={onDiscard}>Discard ticked ({chosen})</button>
          </div>
        </>}
    </aside>
  );
}
