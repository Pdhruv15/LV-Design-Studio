import { useState } from 'react';
import { Modal } from '../ui';
import { essentialState, rowFigures, setEssentialAll, validPf, type LaGroup, type LaGroupKind, type LaGroupRow } from '../../calc/loadGroups';

const n3 = (v: number) => String(+v.toFixed(3));
const num = (v: string): number | null => { const t = v.trim().replace(',', '.'); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : null; };

function Tabs({ tabs, tab, onTab }: { tabs: string[]; tab: string; onTab: (t: string) => void }) {
  return (
    <div className="lg-tabs" role="tablist">
      {tabs.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`lg-tab${tab === t ? ' on' : ''}`} onClick={() => onTab(t)}>{t}</button>)}
    </div>
  );
}

/** A power / demand / diversity factor in a dialog: the group's value, or the item's own. */
function Factor({ label, own, value, onOwn, onValue, groupValue }: { label: string; own: boolean; value: string; onOwn: (b: boolean) => void; onValue: (v: string) => void; groupValue?: number }) {
  return (
    <div className="ce-fac">
      <label>{label}<input value={own || groupValue === undefined ? value : n3(groupValue)} disabled={groupValue !== undefined && !own} onChange={(e) => onValue(e.target.value)} inputMode="decimal" /></label>
      {groupValue !== undefined && <label className="ce-chk"><input type="checkbox" checked={own} onChange={(e) => { onOwn(e.target.checked); if (e.target.checked && !value) onValue(n3(groupValue)); }} />Own value (group: {n3(groupValue)})</label>}
    </div>
  );
}

/** Double-click on an item: its fields in tabs (Item · Factors · Essential & remarks). Saves together. */
export function ItemDialog({ g, row, onSave, onRemove, onClose }: { g: LaGroup; row: LaGroupRow; onSave: (r: LaGroupRow) => void; onRemove: () => void; onClose: () => void }) {
  const f = rowFigures(row, g);
  const [tab, setTab] = useState('Item');
  const [d, setD] = useState({
    label: row.label, unit: row.density !== undefined ? 'wm2' : 'kw', area: n3(row.area ?? 0), density: n3(row.density ?? 0), kw: n3(row.density !== undefined ? f.kw : row.kw ?? 0),
    ownPf: row.pf !== undefined, pf: n3(f.pf), ownUf: row.uf !== undefined, uf: n3(f.uf), ownDf: row.df !== undefined, df: n3(f.df),
    ess: !!row.essentialPct, essPct: n3(row.essentialPct ?? 100), remarks: row.remarks ?? ''
  });
  const [err, setErr] = useState('');
  const set = (p: Partial<typeof d>) => setD({ ...d, ...p });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const out: LaGroupRow = { id: row.id, label: d.label.trim() || row.label };
    const chk = (v: string, what: string, ok: (n: number) => boolean): number | null => { const n = num(v); if (n === null || !ok(n)) { setErr(what); return null; } return n; };
    if (d.unit === 'wm2') {
      const a = chk(d.area, 'Area must be 0 or more', (n) => n >= 0), de = chk(d.density, 'Load density must be 0 or more', (n) => n >= 0);
      if (a === null || de === null) return;
      out.area = a; out.density = de;
    } else { const k = chk(d.kw, 'kW must be 0 or more', (n) => n >= 0); if (k === null) return; out.kw = k; }
    if (d.ownPf) { const n = chk(d.pf, 'Power factor must be above 0 and at most 1', (v) => validPf(v) === v); if (n === null) return; out.pf = n; }
    if (d.ownUf) { const n = chk(d.uf, 'Demand factor must be 0 to 1', (v) => v >= 0 && v <= 1); if (n === null) return; out.uf = n; }
    if (d.ownDf) { const n = chk(d.df, 'Diversity factor must be 0 to 1', (v) => v >= 0 && v <= 1); if (n === null) return; out.df = n; }
    if (d.ess) { const n = chk(d.essPct, 'Essential share must be above 0 and at most 100 %', (v) => v > 0 && v <= 100); if (n === null) return; out.essentialPct = n; }
    if (d.remarks.trim()) out.remarks = d.remarks.trim();
    onSave(out);
  };
  return (
    <Modal onClose={onClose} onSubmit={submit} className="modal row-edit" label={`Edit item ${row.label}`}>
      <h3>Edit item: {row.label}</h3>
      <Tabs tabs={['Item', 'Factors', 'Essential & remarks']} tab={tab} onTab={setTab} />
      <div className="ce-grid" hidden={tab !== 'Item'}>
        <label className="ce-wide">Description<input value={d.label} onChange={(e) => set({ label: e.target.value })} autoFocus /></label>
        <label>Basis<select value={d.unit} onChange={(e) => set({ unit: e.target.value })}><option value="wm2">Area × load density (W/m²)</option><option value="kw">Typed kW</option></select></label>
        {d.unit === 'wm2' ? <>
          <label>Area m²<input value={d.area} onChange={(e) => set({ area: e.target.value })} inputMode="decimal" /></label>
          <label>Load density W/m²<input value={d.density} onChange={(e) => set({ density: e.target.value })} inputMode="decimal" /></label>
          <label className="ce-ro">Total power kW<output>{n3(f.kw)}</output></label>
        </> : <label>Total power kW<input value={d.kw} onChange={(e) => set({ kw: e.target.value })} inputMode="decimal" /></label>}
      </div>
      <div className="ce-grid" hidden={tab !== 'Factors'}>
        <Factor label="Power factor" own={d.ownPf} value={d.pf} onOwn={(b) => set({ ownPf: b })} onValue={(v) => set({ pf: v })} groupValue={g.pf} />
        <Factor label="Demand factor" own={d.ownUf} value={d.uf} onOwn={(b) => set({ ownUf: b })} onValue={(v) => set({ uf: v })} groupValue={g.uf} />
        <Factor label="Diversity factor" own={d.ownDf} value={d.df} onOwn={(b) => set({ ownDf: b })} onValue={(v) => set({ df: v })} groupValue={g.df} />
        <p className="m ce-wide">Leave “Own value” off and the item follows the group’s value; tick it to keep a value of its own.</p>
      </div>
      <div className="ce-grid" hidden={tab !== 'Essential & remarks'}>
        <label className="ce-chk"><input type="checkbox" checked={d.ess} onChange={(e) => set({ ess: e.target.checked })} />Essential load (on the standby generator)</label>
        <label>Share on the generator %<input value={d.essPct} disabled={!d.ess} onChange={(e) => set({ essPct: e.target.value })} inputMode="decimal" /></label>
        <label className="ce-wide">Remarks<input value={d.remarks} onChange={(e) => set({ remarks: e.target.value })} /></label>
      </div>
      {err && <p className="warn" role="alert">{err}</p>}
      <div className="modal-actions">
        <button type="button" className="chip bad-btn" onClick={onRemove}>Remove item</button>
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save changes</button>
      </div>
    </Modal>
  );
}

/** Group settings in tabs: Group (name, kind, reference) · Factors · Unit types. */
export function GroupDialog({ g, start = 'Group', onSave, onClose }: { g: LaGroup; start?: string; onSave: (g: LaGroup) => void; onClose: () => void }) {
  const [tab, setTab] = useState(start);
  const [d, setD] = useState({
    name: g.name, kind: g.kind as LaGroupKind, building: g.ref?.building ?? '', levels: g.ref?.levels ?? '', drawing: g.ref?.drawing ?? '', remarks: g.remarks ?? '',
    pf: n3(g.pf), uf: n3(g.uf), df: n3(g.df), ess: essentialState(g) === 'all' ? 'all' : essentialState(g) === 'none' ? 'none' : 'keep',
    types: g.types.map((t) => ({ id: t.id, label: t.label, qty: String(t.qty) }))
  });
  const [err, setErr] = useState('');
  const set = (p: Partial<typeof d>) => setD({ ...d, ...p });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const pf = num(d.pf), uf = num(d.uf), df = num(d.df);
    if (pf === null || validPf(pf) !== pf) return setErr('Power factor must be above 0 and at most 1');
    if (uf === null || uf < 0 || uf > 1) return setErr('Demand factor must be 0 to 1');
    if (df === null || df < 0 || df > 1) return setErr('Diversity factor must be 0 to 1');
    const types = g.types.map((t) => { const x = d.types.find((y) => y.id === t.id); return x ? { ...t, label: x.label.trim() || t.label, qty: Math.max(0, Math.round(num(x.qty) ?? t.qty)) } : null; }).filter((t): t is NonNullable<typeof t> => !!t);
    let out: LaGroup = {
      ...g, name: d.name.trim() || g.name, kind: d.kind, pf, uf, df, types: types.length ? types : g.types,
      ref: d.building || d.levels || d.drawing ? { building: d.building || undefined, levels: d.levels || undefined, drawing: d.drawing || undefined } : undefined,
      remarks: d.remarks.trim() || undefined
    };
    if (d.ess === 'all') out = setEssentialAll(out, 100); else if (d.ess === 'none') out = setEssentialAll(out, 0);
    onSave(out);
  };
  return (
    <Modal onClose={onClose} onSubmit={submit} className="modal row-edit" label={`Group settings ${g.name}`}>
      <h3>Group: {g.name}</h3>
      <Tabs tabs={['Group', 'Factors', 'Unit types']} tab={tab} onTab={setTab} />
      <div className="ce-grid" hidden={tab !== 'Group'}>
        <label className="ce-wide">Group name<input value={d.name} onChange={(e) => set({ name: e.target.value })} autoFocus /></label>
        <label>Kind<select value={d.kind} onChange={(e) => set({ kind: e.target.value as LaGroupKind })}><option value="units">Units (rows describe one unit × quantity)</option><option value="services">Services (plant that does not repeat)</option></select></label>
        <label>Building<input value={d.building} onChange={(e) => set({ building: e.target.value })} /></label>
        <label>Plots / levels<input value={d.levels} onChange={(e) => set({ levels: e.target.value })} /></label>
        <label>Drawing reference<input value={d.drawing} onChange={(e) => set({ drawing: e.target.value })} /></label>
        <label className="ce-wide">Remarks (Summary)<input value={d.remarks} onChange={(e) => set({ remarks: e.target.value })} /></label>
      </div>
      <div className="ce-grid" hidden={tab !== 'Factors'}>
        <label>Power factor<input value={d.pf} onChange={(e) => set({ pf: e.target.value })} inputMode="decimal" /></label>
        <label>Demand factor<input value={d.uf} onChange={(e) => set({ uf: e.target.value })} inputMode="decimal" /></label>
        <label>Diversity factor<input value={d.df} onChange={(e) => set({ df: e.target.value })} inputMode="decimal" /></label>
        <label>Essential load<select value={d.ess} onChange={(e) => set({ ess: e.target.value })}><option value="keep">Keep each item’s own</option><option value="all">Mark every item essential (100 %)</option><option value="none">No item essential</option></select></label>
        <p className="m ce-wide">These are the defaults of every item that does not have its own value.</p>
      </div>
      <div className="ce-grid" hidden={tab !== 'Unit types'}>
        {d.types.map((t, i) => (
          <div key={t.id} className="ce-wide ce-type">
            <label>Type name<input value={t.label} onChange={(e) => set({ types: d.types.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} /></label>
            <label>Quantity<input value={t.qty} onChange={(e) => set({ types: d.types.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)) })} inputMode="numeric" /></label>
            <button type="button" className="chip bad-btn" disabled={d.types.length <= 1} onClick={() => set({ types: d.types.filter((_, j) => j !== i) })}>Remove type</button>
          </div>
        ))}
        <p className="m ce-wide">Add a type with + Add type on the sheet; it starts as a copy of the type you are looking at.</p>
      </div>
      {err && <p className="warn" role="alert">{err}</p>}
      <div className="modal-actions">
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save changes</button>
      </div>
    </Modal>
  );
}
