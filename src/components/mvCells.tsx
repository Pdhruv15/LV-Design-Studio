import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface Opt { value: string; label: string; disabled?: boolean }

/** A cell (or a part of one) that reads as plain text and edits in place: a character, Enter or F2 starts (double-click too, unless `dbl` opens a window)
 * it; Enter or Tab commits (Tab goes on to the next editable cell), Esc cancels. A list shows only while editing. */
export function Ed({ as: Tag = 'td', display, value, kind, options, label, onCommit, className, rowSpan, blank, dbl }: {
  as?: 'td' | 'span'; display: ReactNode; value: string; kind: 'text' | 'number' | 'list'; options?: Opt[]; label: string;
  onCommit: (v: string) => void; className?: string; rowSpan?: number; blank?: boolean;
  /** A double-click opens the row's edit window (the row handler reads this) instead of editing in place. */
  dbl?: 'sub' | 'rmu' | 'tx';
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [active, setActive] = useState(-1);
  const el = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = useRef(false);
  const caretEnd = useRef(false);

  useEffect(() => {
    if (!editing) return;
    const i = input.current;
    if (!i) return;
    i.focus();
    if (caretEnd.current) i.setSelectionRange(i.value.length, i.value.length); else i.select();
  }, [editing]);

  function start(first?: string) {
    open.current = true;
    caretEnd.current = first !== undefined;
    setDraft(first !== undefined && kind !== 'list' ? first : value);
    setActive(kind === 'list' ? Math.max(0, options?.findIndex((o) => o.value === value) ?? 0) : -1);
    setEditing(true);
  }
  function finish(v: string | undefined, move?: 1 | -1) {
    if (!open.current) return;
    open.current = false;
    setEditing(false);
    if (v !== undefined && v !== value) onCommit(v);
    const table = el.current?.closest('table');
    if (move && table) {
      const all = [...table.querySelectorAll<HTMLElement>('[data-editable]')];
      const next = all[all.indexOf(el.current!) + move];
      if (next) { next.focus(); return; }
    }
    el.current?.focus();
  }
  const chosen = (): string | undefined => {
    if (kind === 'list') { const o = options?.[active]; return o && !o.disabled ? o.value : undefined; }
    if (kind === 'number' && active >= 0 && options?.[active] && !options[active].disabled) return options[active].value;
    return draft;
  };
  function inputKey(e: KeyboardEvent<HTMLInputElement>) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(chosen()); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(undefined); }
    else if (e.key === 'Tab') { e.preventDefault(); finish(chosen(), e.shiftKey ? -1 : 1); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options?.length) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      let i = active;
      for (let n = 0; n < options.length; n++) { i = (i + step + options.length) % options.length; if (!options[i].disabled) break; }
      setActive(i);
    }
  }
  function cellKey(e: KeyboardEvent<HTMLElement>) {
    if (editing || e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); start(); }
    else if (e.key.length === 1) { e.preventDefault(); start(e.key); }
  }
  return (
    <Tag
      ref={el as never} rowSpan={Tag === 'td' ? rowSpan : undefined} className={`mv-ed${editing ? ' editing' : ''}${className ? ` ${className}` : ''}`}
      tabIndex={0} data-editable="" data-blank={blank ? '' : undefined} data-dbl={dbl} aria-label={label}
      onKeyDown={cellKey} onDoubleClick={() => { if (!editing && !dbl) start(); }}
    >
      {editing ? (
        <>
          <input ref={input} className="mv-ed-in" aria-label={label} value={kind === 'list' ? (options?.[active]?.label ?? value) : draft} readOnly={kind === 'list'}
            inputMode={kind === 'number' ? 'decimal' : undefined} onChange={(e) => { setDraft(e.target.value); setActive(-1); }} onKeyDown={inputKey} onBlur={() => finish(chosen())} />
          {options && (
            <ul className="mv-pop" role="listbox" aria-label={label}>
              {options.map((o, i) => (
                <li key={o.value} role="option" aria-selected={i === active} aria-disabled={o.disabled || undefined} className={`${i === active ? 'on' : ''}${o.disabled ? ' off' : ''}`}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => { if (!o.disabled) finish(o.value); }}>{o.label}</li>
              ))}
            </ul>
          )}
        </>
      ) : display}
    </Tag>
  );
}
