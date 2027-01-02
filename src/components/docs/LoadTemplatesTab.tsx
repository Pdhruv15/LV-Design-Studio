import { useState } from 'react';
import { CheckedNum } from '../ui';
import { rowFigures, type LaGroup } from '../../calc/loadGroups';
import { addTemplate, findTemplates, isStartingGroup, LOAD_TEMPLATES, targetGroup, templateRows, templateTotals, type LoadTemplate, type TemplateTarget } from '../../calc/loadTemplates';

const f2 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The group a template goes to unless the user picks another: in place of the starting group, else the group of its own category, else a new group. */
const firstTarget = (groups: LaGroup[], t: LoadTemplate): TemplateTarget => {
  if (isStartingGroup(groups)) return { to: 'replace' };
  const same = groups.find((g) => g.kind === 'units' && g.from !== 'building' && g.name === t.category);
  return same ? { to: 'group', id: same.id } : { to: 'new' };
};

/** Add from template: pick a ready unit type, leave out what it does not need, and add it as an ordinary, fully editable group or unit type. */
export function LoadTemplatesTab({ groups, coincidence, onAdd }: { groups: LaGroup[]; coincidence: number; onAdd: (r: ReturnType<typeof addTemplate>) => void }) {
  const [text, setText] = useState('');
  const [id, setId] = useState(LOAD_TEMPLATES[0].id);
  const [skip, setSkip] = useState<string[]>([]);
  const [qty, setQty] = useState(1);
  const [picked, setPicked] = useState<TemplateTarget>();
  const found = findTemplates(text);
  const t = LOAD_TEMPLATES.find((x) => x.id === id)!;
  const target = picked ?? firstTarget(groups, t);
  const g = targetGroup(groups, t, target);
  const rows = templateRows(t);
  const used = rows.filter((r) => !skip.includes(r.id));
  const one = templateTotals(used, g);
  const pick = (x: LoadTemplate) => { setId(x.id); setSkip([]); };

  return (
    <div>
      <div className="bi-actions" style={{ marginTop: 0 }}>
        <input className="bi-text" style={{ width: 220 }} value={text} placeholder="Search: villa 3" aria-label="Search templates" onChange={(e) => setText(e.target.value)} />
        <span className="m">A basic starting setup: every value can be changed after it is added.</span>
      </div>
      {[...new Set(found.map((x) => x.category))].map((c) => (
        <div key={c} className="lg-types">
          <span className="m" style={{ width: 90 }}>{c}</span>
          {found.filter((x) => x.category === c).map((x) => <button key={x.id} className={`chip${x.id === t.id ? ' on' : ''}`} aria-pressed={x.id === t.id} onClick={() => pick(x)}>{x.label}</button>)}
        </div>
      ))}
      {found.length === 0 && <p className="m">No template with that name.</p>}
      <div className="bi-actions">
        <b>{t.category}, {t.label.toLowerCase()}</b>
        <span className="m">typical size {t.size[0]}–{t.size[1]} m²</span>
        <span className="sp" />
        <label className="m">Quantity <CheckedNum value={qty} shown={String(qty)} onSet={(v) => setQty(Math.max(1, Math.round(v)))} width={56} rule={{ min: 1 }} /></label>
        <label className="m">Add to <select className="bi-sel" aria-label="Add to" value={target.to === 'group' ? `g:${target.id}` : target.to}
          onChange={(e) => { const v = e.target.value; setPicked(v.startsWith('g:') ? { to: 'group', id: v.slice(2) } : { to: v as 'new' | 'replace' }); }}>
          {isStartingGroup(groups) && <option value="replace">Replace “{groups.find((x) => x.from !== 'building')!.name}”</option>}
          <option value="new">New group</option>
          {groups.filter((x) => x.kind === 'units' && x.from !== 'building').map((x) => <option key={x.id} value={`g:${x.id}`}>Unit type of “{x.name}”</option>)}
        </select></label>
        <button className="chip primary" disabled={used.length === 0} onClick={() => onAdd(addTemplate(groups, t, target, qty, skip))}>Add to assessment</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="lg-table">
          <thead><tr><th>Use</th><th>Description</th><th>Area m²</th><th>Load density W/m²</th><th>Total power kW</th><th>Power factor</th><th className="ctl">Demand factor</th><th>Demand kW</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const f = rowFigures(r, g), off = skip.includes(r.id);
              return (
                <tr key={r.id} style={off ? { opacity: 0.5 } : undefined}>
                  <td><input type="checkbox" checked={!off} aria-label={`Use ${r.label}`} onChange={() => setSkip(off ? skip.filter((x) => x !== r.id) : [...skip, r.id])} /></td>
                  <td className="l">{r.label}{r.remarks && <span className="m"> · {r.remarks}</span>}</td>
                  <td>{r.density !== undefined ? f2(r.area ?? 0) : ''}</td><td>{r.density !== undefined ? f2(r.density) : ''}</td>
                  <td>{f2(f.kw)}</td><td>{f2(f.pf)}</td><td>{f2(f.uf)}</td><td>{f2(f.demandKw)}</td>
                </tr>
              );
            })}
            <tr className="lg-gv"><td /><td className="l">One unit</td><td /><td /><td>{f2(one.connectedKw)}</td><td /><td /><td>{f2(one.demandKw)}</td></tr>
          </tbody>
        </table>
      </div>
      <p className="lg-hint">Demand kW includes the diversity factor of the group ({f2(g.df)}).{coincidence < 1 ? ` The diversity factor between groups on Summary (${f2(coincidence)}) reduces the project's maximum demand once more: set it to 1 for a single home.` : ''}</p>
    </div>
  );
}
