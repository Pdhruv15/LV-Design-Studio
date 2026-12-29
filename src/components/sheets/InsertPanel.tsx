import { X } from 'lucide-react';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { APP_FUNCTIONS } from '../../calc/sheetFormula';
import { buildFormula, FUNCTION_INFO, usualOf, type FunctionGroup } from '../../calc/sheetFunctionInfo';
import { PANEL_CSS } from './panelCss';

/** The Insert function panel of the Sheets page: a function from the list, a box for each input, and the result before it goes in the cell. */
const CSS = `
.shl-fn { display: block; width: 100%; box-sizing: border-box; padding: 5px 6px; border: 0; border-top: 1px solid var(--line); background: transparent; color: var(--tx); font: inherit; text-align: left; cursor: pointer; }
.shl-fn span { display: block; color: var(--mut); }
.shl-in { display: grid; grid-template-columns: 128px 1fr 48px; align-items: center; gap: 6px; }
.shl-in > span:last-child { color: var(--mut); }
.shl-out { overflow-wrap: anywhere; }
`;
const GROUPS: [FunctionGroup, string][] = [['electrical', 'Electrical'], ['elv', 'ELV'], ['maths', 'Maths and logic']];
/** Puts a clicked cell in the box being filled; false when no function is open. */
export type PickCell = (cell: string, extend: boolean) => boolean;

export default function InsertPanel({ group, onGroup, cell, now, refusal, pick, resultOf, onInsert, onClose }: {
  /** Undefined shows every group. */
  group?: FunctionGroup; onGroup: (g?: FunctionGroup) => void;
  /** The cell the formula goes in, what it holds, and why it may not be typed in. */
  cell: string; now: string; refusal?: string;
  pick: MutableRefObject<PickCell | null>;
  resultOf: (formula: string) => string; onInsert: (formula: string) => void; onClose: () => void;
}) {
  const [fn, setFn] = useState<string | null>(null);
  const [typed, setTyped] = useState<string[]>([]);
  const at = useRef(0), from = useRef<{ box: number; cell: string } | null>(null), boxes = useRef<(HTMLInputElement | null)[]>([]);
  const info = fn ? FUNCTION_INFO[fn] : undefined;
  const open = (name: string | null) => { setFn(name); setTyped([]); at.current = 0; from.current = null; };
  useEffect(() => { if (fn) boxes.current[0]?.focus(); }, [fn]);
  const put = (i: number, text: string) => setTyped((t) => FUNCTION_INFO[fn!].inputs.map((_, k) => (k === i ? text : t[k] ?? '')));
  useEffect(() => {
    pick.current = info?.inputs.length ? (k, extend) => {
      const i = at.current, start = extend && from.current?.box === i ? from.current.cell : undefined;
      put(i, start && start !== k ? `${start}:${k}` : k);
      if (!start) from.current = { box: i, cell: k };
      boxes.current[i]?.focus();
      return true;
    } : null;
    return () => { pick.current = null; };
  });
  const built = fn ? buildFormula(fn, typed) : undefined, formula = built && 'formula' in built ? built.formula : undefined;
  const insert = () => { if (formula && !refusal) { onInsert(formula); open(null); } };

  return (
    <aside className="shl" aria-label="Insert function">
      <style>{PANEL_CSS + CSS}</style>
      <div className="shl-head"><h4>Insert function</h4><button type="button" className="shl-btn shl-x" aria-label="Close" onClick={onClose}><X size={16} aria-hidden /></button></div>
      {!fn || !info ? <>
        <select aria-label="Function group" value={group ?? ''} onChange={(e) => onGroup((e.target.value || undefined) as FunctionGroup | undefined)}>
          <option value="">All functions</option>
          {GROUPS.map(([g, label]) => <option key={g} value={g}>{label}</option>)}
        </select>
        {GROUPS.filter(([g]) => !group || g === group).map(([g, label]) => (
          <section key={g} aria-label={label}>
            <h5>{label}</h5>
            {Object.keys(FUNCTION_INFO).filter((f) => FUNCTION_INFO[f].group === g).sort().map((f) => <button key={f} type="button" className="shl-fn" onClick={() => open(f)}><b>{f}</b><span>{FUNCTION_INFO[f].gives}</span></button>)}
          </section>
        ))}
      </> : (
        <form onSubmit={(e) => { e.preventDefault(); insert(); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); open(null); } }}>
          <p><b>{fn}</b>: {info.gives}{info.unit && `, ${info.unit}`}</p>
          {info.inputs.length > 0 && <p className="shl-mut">Type a number or a cell name, or click a cell in the sheet. Shift and click makes a range.</p>}
          {info.inputs.map((input, i) => (
            <label key={input.name} className="shl-in">
              <span>{input.name}</span>
              <input ref={(el) => { boxes.current[i] = el; }} aria-label={input.name} value={typed[i] ?? ''} placeholder={input.optional ? usualOf(input, typed) ?? 'optional' : ''} spellCheck={false}
                onFocus={() => { at.current = i; }} onChange={(e) => put(i, e.target.value)} />
              <span>{input.unit}</span>
            </label>
          ))}
          <p className="shl-out">{formula ? <>Result: <b>{resultOf(formula)}{info.unit && ` ${info.unit}`}</b><br /><span className="shl-mut">{formula}</span></> : <span className="shl-mut">{built && 'problem' in built && built.problem}</span>}</p>
          <p>{refusal ?? `Goes in ${cell}${now ? `, in place of ${now}` : ''}.`}</p>
          {APP_FUNCTIONS.includes(fn) && <p className="shl-mut">Excel does not have this function: a saved .xlsx keeps its result.</p>}
          <div className="shl-row">
            <button type="submit" className="shl-btn shl-go" disabled={!formula || !!refusal}>Insert</button>
            <button type="button" className="shl-btn" onClick={() => open(null)}>Back to the list</button>
          </div>
        </form>
      )}
    </aside>
  );
}
