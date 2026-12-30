import { X } from 'lucide-react';
import type { CheckLine, SheetCheck } from '../../docs/sheetCheck';
import { PANEL_CSS } from './panelCss';

/** The Check sheet panel of the Sheets page: the problems of the linked DB, each a step to its cell. */
const CSS = `
.shl-chk { padding: 8px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.shl-chk button { padding: 0; border: 0; background: transparent; color: var(--tx); font: inherit; font-weight: 600; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
`;
const PARTS: [CheckLine['part'], string][] = [['fail', 'Fails'], ['check', 'To check'], ['board', 'Board'], ['data', 'Data required']];

export default function CheckPanel({ check, waiting, onGo, onClose }: { check?: SheetCheck; waiting: number; onGo: (cell: string) => void; onClose: () => void }) {
  return (
    <aside className="shl" aria-label="Check sheet">
      <style>{PANEL_CSS + CSS}</style>
      <div className="shl-head"><h4>{check ? `Check sheet: ${check.boardId}` : 'Check sheet'}</h4><button type="button" className="shl-btn shl-x" aria-label="Close" onClick={onClose}><X size={16} aria-hidden /></button></div>
      {!check ? <p>Check sheet works on a sheet linked to a DB (Link columns). Panel schedules have no check here yet.</p> : <>
        <p className="shl-mut">Circuits: {[[check.fails, 'fail'], [check.checks, 'to check'], [check.data, 'need data'], [check.pass, 'pass']].filter(([n, t]) => n || t === 'pass').map(([n, t]) => `${n} ${t}`).join(', ')}.</p>
        {waiting > 0 && <p>{waiting} typed {waiting === 1 ? 'value is' : 'values are'} not applied and not checked here. See Review, Compare with project.</p>}
        {!check.lines.length && <p>No problems found.</p>}
        {PARTS.map(([part, name]) => { const lines = check.lines.filter((l) => l.part === part); return lines.length > 0 && (
          <section key={part} aria-label={name}>
            <h5>{name}</h5>
            {lines.map((l) => (
              <div key={l.title} className="shl-chk">
                {l.cell ? <button type="button" onClick={() => onGo(l.cell!)} title={`Go to ${l.cell}`}>{l.title}</button> : <b>{l.title}</b>}
                <div>{l.notes.join('; ')}</div>
              </div>
            ))}
          </section>
        ); })}
      </>}
    </aside>
  );
}
