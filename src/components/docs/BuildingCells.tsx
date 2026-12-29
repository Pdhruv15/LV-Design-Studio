const num = (v: string) => (v.trim() === '' || Number.isNaN(+v.replace(/,/g, '')) ? undefined : +v.replace(/,/g, ''));

/** Cells of the Building information grids. They save when you leave them (so typing isn't
 * interrupted) and go back to the kept value when what was typed is refused (not a number, or below 0). */
export function NumCell({ value, onSet, label, placeholder, unset }: { value?: number; onSet: (v: number | undefined) => void; label: string; placeholder?: string; /** 0 means "not set yet". */ unset?: boolean }) {
  const shown = unset && !value ? '' : value ?? '';
  return <input className={`bi-num${unset && !value ? ' bi-unset' : ''}`} inputMode="decimal" aria-label={label} defaultValue={shown} key={shown} placeholder={unset ? 'not set' : placeholder}
    onBlur={(e) => { const t = e.target.value; e.target.value = String(shown); if (t === String(shown) || (t.trim() && !((num(t) ?? -1) >= 0))) return; const v = num(t); if (v !== value) onSet(v); }}
    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

export function TextCell({ value, onSet, label, bold }: { value: string; onSet: (v: string) => void; label: string; bold?: boolean }) {
  return <input className="bi-text" style={bold ? { fontWeight: 700 } : undefined} aria-label={label} defaultValue={value} key={value}
    onBlur={(e) => { const t = e.target.value.trim(); e.target.value = value; if (t && t !== value) onSet(t); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}
