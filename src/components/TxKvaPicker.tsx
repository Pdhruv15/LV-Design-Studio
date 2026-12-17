import { useState } from 'react';

/** Transformer kVA picker shared by the transformer forms: a dropdown of the project's size list with "Other…"
 * for a typed rating. */
export default function TxKvaPicker({ value, sizes, onChange, label = 'Transformer kVA' }: { value?: number; sizes: number[]; onChange: (kva: number | undefined) => void; label?: string }) {
  const [typed, setTyped] = useState(false);
  if (typed) {
    return (
      <span className="row">
        <input type="number" step={50} min="0" aria-label={label} value={value ?? ''} autoFocus onChange={(e) => onChange(e.target.value === '' ? undefined : +e.target.value)} />
        <button type="button" className="chip" onClick={() => setTyped(false)} title="Pick from the size list">List</button>
      </span>
    );
  }
  return (
    <select aria-label={label} value={value ?? ''} onChange={(e) => (e.target.value === 'other' ? setTyped(true) : onChange(e.target.value === '' ? undefined : +e.target.value))}>
      <option value="">—</option>
      {sizes.map((k) => <option key={k} value={k}>{k.toLocaleString('en-US')}</option>)}
      <option value="other">Other…</option>
    </select>
  );
}
