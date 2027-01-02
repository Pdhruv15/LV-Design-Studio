import type { Project } from '../../types';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ask, askText } from '../ConfirmDialog';
import { CheckedNum } from '../ui';
import { LoadTransformersTab } from './LoadTransformersTab';
import { LoadSubstationsTab } from './LoadSubstationsTab';
import { LoadPanelsTab } from './LoadPanelsTab';
import { LoadTemplatesTab } from './LoadTemplatesTab';
import { diversityTwice, diversityUse, factorText, keepBothDiversities, projectDiversityOnly, sheetDiversityOnly, type DiversityChoice } from '../../calc/laDiversity';
import { siteSummary } from '../../calc/laSiteSummary';
import type { LaResult, LoadAssessment } from '../../calc/loadAssessment';
import {
  demandKey, essentialState, FLAT_DEMAND, flatDemandOf, groupIssues, groupLetter, groupTotals, groupUnits, hiddenOverrides, LA_COLUMNS, newGroup, newRow, newType, resetOverrides, rowFigures, setEssentialAll, setFlatDemand,
  typeTotals, type LaColumnKey, type LaGroup, type LaGroupKind, type LaGroupRow, type LaUnitType
} from '../../calc/loadGroups';

const f2 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

function Num({ value, onSet, width = 58, min, max, minExclusive, title }: { value: number; onSet: (v: number) => void; width?: number; min?: number; max?: number; minExclusive?: boolean; title?: string }) {
  return <CheckedNum value={value} shown={String(+value.toFixed(3))} onSet={onSet} width={width} title={title} rule={{ min, max, minExclusive }} />;
}
function Text({ value, onSet, width = 170, label }: { value: string; onSet: (v: string) => void; width?: number | string; label?: string }) {
  return <input className="bi-text" style={{ width }} defaultValue={value} key={value} aria-label={label}
    onBlur={(e) => e.target.value !== value && onSet(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}
/** A remarks box that wraps and grows with what is typed, so a long remark stays readable in a narrow column. */
function Remarks({ value, onSet }: { value: string; onSet: (v: string) => void }) {
  return <textarea className="bi-text" rows={1} defaultValue={value} key={value} aria-label="Remarks"
    onBlur={(e) => e.target.value !== value && onSet(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
function Tri({ state, onClick, label }: { state: 'all' | 'none' | 'mixed'; onClick: () => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'mixed'; }, [state]);
  return <input ref={ref} type="checkbox" checked={state === 'all'} onChange={onClick} aria-label={label} />;
}

/** Diversity on the load sheets and again between the groups: the maximum demand of each way out, for the engineer to choose. */
function DiversityWarning({ a, onChange }: { a: LoadAssessment; onChange: (a: LoadAssessment) => void }) {
  const x = diversityTwice(a);
  if (!x) return null;
  const names = x.groups.map((g) => `${g.ref} · ${g.name}`).join(', '), one = x.groups.length === 1;
  const all = x.groups.flatMap((g) => g.factors).sort((p, q) => p - q);
  const keep = async () => {
    const why = await askText('Keep both diversity factors', { label: 'Reason, printed in the concept design report', required: true, initial: x.kept ?? a.diversityKept?.reason ?? '', confirmLabel: 'Keep both' });
    if (why) onChange(keepBothDiversities(a, why));
  };
  if (x.kept) return <p className="lg-hint">Diversity {x.both.sheets} on {names} and {f2(x.project)} between groups, both kept: {x.kept}. <button className="linkish" onClick={() => { const { diversityKept: _k, ...rest } = a; onChange(rest); }}>Choose again</button></p>;
  const line = (label: React.ReactNode, c: DiversityChoice, action: React.ReactNode) => {
    const more = Math.round(c.mdKva) - Math.round(x.both.mdKva);
    return <tr><td className="l">{label}</td><td>{c.sheets}</td><td>{c.project}</td><td><b>{f0(c.mdKva)}</b></td><td>{more ? `+ ${f0(more)}` : '–'}</td><td>{action}</td></tr>;
  };
  return (
    <div className="la-flag warn" role="alert" style={{ margin: '0 0 12px' }}>
      <p style={{ margin: '0 0 8px' }}><b>Diversity is used twice.</b> {names} {one ? 'has' : 'have'} {x.both.sheets} in the load sheet{one ? '' : 's'} and the project has {f2(x.project)} again, so {one ? 'this load is' : 'these loads are'} reduced to <b>{factorText(all.map((v) => v * x.project))}</b>.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="lg-table" style={{ color: 'var(--tx)' }}>
          <thead><tr><th style={{ textAlign: 'left' }}>Choose one</th><th>Load sheet{one ? '' : 's'} {x.groups.map((g) => g.ref).join(', ')}</th><th>Project</th><th>Maximum demand (kVA)</th><th>Compared with now</th><th aria-label="Choice" /></tr></thead>
          <tbody>
            {line('Now: both factors', x.both, <button className="chip" onClick={() => void keep()}>Keep both…</button>)}
            {line('Project factor only (recommended)', x.projectOnly, <button className="chip primary" aria-label="Use the project factor only" onClick={() => onChange(projectDiversityOnly(a))}>Use this</button>)}
            {line('Load sheet factor only', x.sheetsOnly, <button className="chip" aria-label="Use the load sheet factor only" onClick={() => onChange(sheetDiversityOnly(a))}>Use this</button>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The demand factor of the whole assessment: each item's individual factor, or one factor for all. */
function DemandSwitch({ groups, onChange }: { groups: LaGroup[]; onChange: (groups: LaGroup[]) => void }) {
  const flat = flatDemandOf(groups);
  return (
    <div className="bi-actions" style={{ marginTop: 0 }}>
      <span className="m">Demand factor, whole assessment</span>
      <div className="seg">
        <button className={flat === undefined ? 'on' : ''} aria-pressed={flat === undefined} onClick={() => flat !== undefined && onChange(setFlatDemand(groups, undefined))}>Individual</button>
        <button className={flat !== undefined ? 'on' : ''} aria-pressed={flat !== undefined} onClick={() => flat === undefined && onChange(setFlatDemand(groups, FLAT_DEMAND))}>{flat ?? FLAT_DEMAND} for all</button>
      </div>
      {flat !== undefined && <span className="m">You can still type another factor on any item. Individual brings the earlier factors back.</span>}
    </div>
  );
}

/** Load assessment on group sheets: a Summary tab and one tab per group (villas, back of house, flats, common
 * services …). The group's power factor, demand factor and diversity factor are the defaults of its items; an
 * item that types its own is an override (right-click it to go back to the group's). Step 1 of the supply
 * chain: it only calculates the load — substations, transformers and panels come later. */
export function LoadGroupsSheet({ a, r, onChange, onExportGroup, onOpenRooms, onAddPanels, project }: { a: LoadAssessment; r: LaResult; onChange: (a: LoadAssessment) => void; onExportGroup?: (g: LaGroup, letter: string) => void; onOpenRooms?: () => void; onAddPanels?: () => void; project?: Project }) {
  const groups = a.groups ?? [];
  const hide = a.groupHide ?? [];
  const [tab, setTab] = useState<string>('summary');
  const [typeSel, setTypeSel] = useState<Record<string, string>>({});
  const gi = groups.findIndex((g) => g.id === tab);
  const g = gi >= 0 ? groups[gi] : undefined;
  const setGroups = (next: LaGroup[]) => onChange({ ...a, groups: next });
  const upd = (id: string, fn: (g: LaGroup) => LaGroup) => setGroups(groups.map((x) => (x.id === id ? fn(x) : x)));
  const vis = (k: LaColumnKey) => !hide.includes(k);
  const toggle = (k: LaColumnKey) => onChange({ ...a, groupHide: hide.includes(k) ? hide.filter((x) => x !== k) : [...hide, k] });

  const addGroup = (kind: LaGroupKind) => { const n = newGroup(groups, kind); setGroups([...groups, n]); setTab(n.id); };
  const removeGroup = async (x: LaGroup) => {
    if (groups.length <= 1) return;
    if (!(await ask(`Remove the group “${x.name}” and its items?`))) return;
    setGroups(groups.filter((y) => y.id !== x.id)); setTab('summary');
  };
  const copyGroup = (x: LaGroup) => {
    const n = newGroup(groups, x.kind);
    setGroups([...groups, { ...x, id: n.id, name: `${x.name} copy`, types: x.types.map((t) => newType(x, t.label, t)).map((t, i) => ({ ...t, qty: x.types[i].qty })) }]); setTab(n.id);
  };

  const tabs = (
    <div className="lg-tabs" role="tablist">
      <button className={`lg-tab${tab === 'summary' ? ' on' : ''}`} role="tab" aria-selected={tab === 'summary'} onClick={() => setTab('summary')}>Summary</button>
      {groups.map((x, i) => <button key={x.id} className={`lg-tab${tab === x.id ? ' on' : ''}`} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}>{groupLetter(i)} · {x.name}</button>)}
      <button className={`lg-tab${tab === 'transformers' ? ' on' : ''}`} role="tab" aria-selected={tab === 'transformers'} onClick={() => setTab('transformers')}>Transformers</button>
      <button className={`lg-tab${tab === 'substations' ? ' on' : ''}`} role="tab" aria-selected={tab === 'substations'} onClick={() => setTab('substations')}>Substations</button>
      <button className={`lg-tab${tab === 'panels' ? ' on' : ''}`} role="tab" aria-selected={tab === 'panels'} onClick={() => setTab('panels')}>LV panels</button>
      <button className="lg-tab add" onClick={() => addGroup('units')} title="A class of similar units: villas, flats, back of house">+ Add group</button>
      <button className="lg-tab add" onClick={() => addGroup('services')} title="Plant that does not repeat: fire pumps, chillers, lifts">+ Add services group</button>
      <button className={`lg-tab add${tab === 'templates' ? ' on' : ''}`} onClick={() => setTab('templates')} title="A ready villa or apartment to start from">+ Add from template</button>
    </div>
  );

  if (tab === 'transformers') return <div>{tabs}<LoadTransformersTab a={{ ...a, groups }} r={r} onChange={onChange} /></div>;
  if (tab === 'substations') return <div>{tabs}<LoadSubstationsTab a={{ ...a, groups }} r={r} onChange={onChange} /></div>;
  if (tab === 'panels') return <div>{tabs}<LoadPanelsTab a={{ ...a, groups }} r={r} onChange={onChange} onAddPanels={onAddPanels} project={project} /></div>;
  const demand = <DemandSwitch groups={groups} onChange={setGroups} />;
  if (tab === 'templates') return <div>{tabs}{demand}<LoadTemplatesTab groups={groups} coincidence={a.supply.coincidence || 1} onAdd={(x) => { setGroups(x.groups); setTypeSel({ ...typeSel, [x.groupId]: x.typeId }); setTab(x.groupId); }} /></div>;
  if (!g) return <div>{tabs}{demand}<DiversityWarning a={{ ...a, groups }} onChange={onChange} /><SummaryTab a={a} r={r} groups={groups} onOpen={setTab} onChange={onChange} /></div>;

  const letter = groupLetter(gi);
  const type = g.types.find((t) => t.id === typeSel[g.id]) ?? g.types[0];
  const locked = g.from === 'building'; // the Equipment group: names, quantities, kW and demand factors belong to the Rooms tab
  const setType = (fn: (t: LaUnitType) => LaUnitType) => upd(g.id, (x) => ({ ...x, types: x.types.map((t) => (t.id === type.id ? fn(t) : t)) }));
  const setRow = (rid: string, p: Partial<LaGroupRow>) => setType((t) => ({ ...t, rows: t.rows.map((x) => (x.id === rid ? { ...x, ...p } : x)) }));
  const clear = (rid: string, k: 'pf' | 'uf' | 'flatUf' | 'df' | 'density') => setType((t) => ({ ...t, rows: t.rows.map((x) => { if (x.id !== rid) return x; const { [k]: _gone, ...rest } = x; return rest; }) }));
  const tt = typeTotals(type, g), gt = groupTotals(g);
  const hiddenN = hiddenOverrides(g, hide);
  const issues = groupIssues([g]);
  const use = diversityUse(a), twice = use && use.kept === undefined ? use.groups.find((x) => x.id === g.id)?.factors : undefined;
  const ess = essentialState(g);
  const typeList = g.types.length > 1 ? ` (${g.types.map((t) => `${f0(t.qty)} × ${t.label}`).join(', ')})` : '';

  return (
    <div>
      {tabs}
      {demand}
      <div className="bi-actions" style={{ marginTop: 0 }}>
        <span className="m">Columns</span>
        {LA_COLUMNS.map((c) => <button key={c.key} className={`chip${vis(c.key) ? ' on' : ''}`} aria-pressed={vis(c.key)} onClick={() => toggle(c.key)}>{c.label}</button>)}
      </div>
      <div className="bi-actions">
        {locked ? <>
          <span className="chip-lite">From Building: Rooms tab</span>
          {onOpenRooms && <button className="linkish" onClick={onOpenRooms}>Open Rooms</button>}
        </> : <>
          <label className="m">Group name <Text value={g.name} onSet={(v) => upd(g.id, (x) => ({ ...x, name: v.trim() || x.name }))} width={150} label="Group name" /></label>
          <select className="bi-sel" value={g.kind} aria-label="Group type" onChange={(e) => upd(g.id, (x) => ({ ...x, kind: e.target.value as LaGroupKind }))}>
            <option value="units">Units (rows describe one unit, × quantity)</option><option value="services">Services (plant, quantity 1)</option>
          </select>
        </>}
        <span className="sp" />
        {!locked && <>
          <button className="chip" onClick={() => setType((t) => ({ ...t, rows: [...t.rows, newRow()] }))}>Add item</button>
          <button className="chip" title="Take every item's own power factor, demand factor and diversity factor off, so they follow the group's" onClick={() => upd(g.id, resetOverrides)}>Reset overrides</button>
          <button className="chip" onClick={() => copyGroup(g)}>Copy group</button>
        </>}
        {onExportGroup && <button className="chip" onClick={() => onExportGroup(g, letter)}>Export Excel</button>}
        <button className="chip bad-btn" disabled={groups.length <= 1} onClick={() => void removeGroup(g)}>Remove group</button>
      </div>
      {!locked && <div className="bi-grid" style={{ marginBottom: 10 }}>
        <label>Building<Text value={g.ref?.building ?? ''} onSet={(v) => upd(g.id, (x) => ({ ...x, ref: { ...x.ref, building: v || undefined } }))} width={150} label="Building" /></label>
        <label>Plots / levels<Text value={g.ref?.levels ?? ''} onSet={(v) => upd(g.id, (x) => ({ ...x, ref: { ...x.ref, levels: v || undefined } }))} width={150} label="Plots or levels" /></label>
        <label>Drawing reference<Text value={g.ref?.drawing ?? ''} onSet={(v) => upd(g.id, (x) => ({ ...x, ref: { ...x.ref, drawing: v || undefined } }))} width={150} label="Drawing reference" /></label>
      </div>}
      {g.kind === 'units' && (
        <div className="lg-types">
          <span className="m">Unit types</span>
          {g.types.map((t) => <button key={t.id} className={`chip${t.id === type.id ? ' on' : ''}`} aria-pressed={t.id === type.id} onClick={() => setTypeSel({ ...typeSel, [g.id]: t.id })}>{t.label} × {f0(t.qty)}</button>)}
          {!locked && <>
            <button className="chip" onClick={() => { const n = newType(g, undefined, type); upd(g.id, (x) => ({ ...x, types: [...x.types, n] })); setTypeSel({ ...typeSel, [g.id]: n.id }); }} title="A new type that starts as a copy of this one">+ Add type</button>
            <span className="sp" />
            <label className="m">Type name <Text value={type.label} onSet={(v) => setType((t) => ({ ...t, label: v.trim() || t.label }))} width={110} label="Type name" /></label>
            <label className="m">Quantity <Num value={type.qty} onSet={(v) => setType((t) => ({ ...t, qty: Math.max(0, Math.round(v)) }))} width={56} min={0} /></label>
            <button className="chip bad-btn" disabled={g.types.length <= 1} onClick={() => { upd(g.id, (x) => ({ ...x, types: x.types.filter((t) => t.id !== type.id) })); setTypeSel({ ...typeSel, [g.id]: g.types.find((t) => t.id !== type.id)!.id }); }}>Remove type</button>
          </>}
        </div>
      )}
      {twice && <div className="la-flag warn" style={{ margin: '0 0 8px' }}>Diversity {factorText(twice)} here and {f2(a.supply.coincidence)} between groups: used twice. <button className="linkish" onClick={() => setTab('summary')}>Choose on Summary</button></div>}
      {issues.length > 0 && <div className="warn" role="alert">{issues.map((x) => x.text).join('; ')}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table className="lg-table lg-cells lg-items">
          <thead><tr>
            <th>Item</th><th style={{ minWidth: 150 }}>Description</th>
            {vis('area') && <><th>Area m²</th><th>Load density</th><th style={{ minWidth: 80 }}>Unit</th></>}
            <th>Total power kW</th>
            {vis('pf') && <th className="ctl">Power factor</th>}
            {vis('kva') && <th>Total power kVA</th>}
            {vis('uf') && <th className="ctl">Demand factor</th>}
            <th>Demanded kVA</th>
            {vis('df') && <th className="ctl">Diversity factor</th>}
            <th>Diversified kVA</th><th>Total diversified kVA</th>
            {vis('ess') && <><th className="ctl">Essential load (% on generator)</th><th>Essential kVA</th></>}
            {vis('rem') && <th style={{ minWidth: 100 }}>Remarks</th>}
            <th aria-label="Remove" />
          </tr></thead>
          <tbody>
            <tr className="lg-gv">
              <td>{letter}</td>
              <td className="l">{g.name.toUpperCase()} — group values{hiddenN > 0 && <span className="warn"> · {hiddenN} override{hiddenN === 1 ? '' : 's'} hidden</span>}</td>
              {vis('area') && <td colSpan={3} className="l m">{locked ? '' : 'density per item'}</td>}
              <td />
              {vis('pf') && <td><Num value={g.pf} onSet={(v) => upd(g.id, (x) => ({ ...x, pf: v }))} min={0} max={1} minExclusive title="Power factor of the items that do not set their own" /></td>}
              {vis('kva') && <td />}
              {vis('uf') && <td>{locked && g.flatUf === undefined ? <span className="m" title="Each room has its own, set on the Rooms tab">per room</span> : g.flatUf !== undefined ? <span title="Set for the whole assessment by the switch above">{g.flatUf}</span> : <Num value={g.uf} onSet={(v) => upd(g.id, (x) => ({ ...x, uf: v }))} min={0} max={1} title="Demand factor of the items that do not set their own" />}</td>}
              <td />
              {vis('df') && <td><Num value={g.df} onSet={(v) => upd(g.id, (x) => ({ ...x, df: v }))} min={0} max={1} title="Diversity factor of the items that do not set their own" /></td>}
              <td /><td />
              {vis('ess') && <><td><Tri state={ess} label="Mark every item essential" onClick={() => upd(g.id, (x) => setEssentialAll(x, ess === 'all' ? 0 : 100))} /> {ess === 'mixed' ? 'mixed' : ''}</td><td /></>}
              {vis('rem') && <td />}
              <td />
            </tr>
            {type.rows.map((row, ri) => {
              const f = rowFigures(row, g);
              const byDensity = row.density !== undefined;
              const cell = (k: 'pf' | 'uf' | 'flatUf' | 'df', min: number, max: number, exclusive = false) => (
                <td className={row[k] !== undefined ? 'ovr' : 'inh'} title={row[k] !== undefined ? "Your own value — right-click to go back to the group's" : "The group's value — type to override"}
                  onContextMenu={(e) => { if (row[k] !== undefined) { e.preventDefault(); clear(row.id, k); } }}>
                  <Num value={f[k === 'flatUf' ? 'uf' : k]} onSet={(v) => setRow(row.id, { [k]: v })} min={min} max={max} minExclusive={exclusive} />
                </td>
              );
              return (
                <tr key={row.id}>
                  <td>{letter}.{ri + 1}</td>
                  <td className="l">{locked ? row.label : <Text value={row.label} onSet={(v) => setRow(row.id, { label: v })} width={220} label="Description" />}</td>
                  {vis('area') && <>
                    <td>{byDensity ? <Num value={row.area ?? 0} onSet={(v) => setRow(row.id, { area: v })} min={0} width={64} /> : ''}</td>
                    <td>{byDensity ? <Num value={row.density ?? 0} onSet={(v) => setRow(row.id, { density: v })} min={0} width={56} /> : ''}</td>
                    <td>{locked ? 'kW' : <select className="bi-sel" value={byDensity ? 'wm2' : 'kw'} aria-label="Unit"
                      onChange={(e) => e.target.value === 'wm2' ? setRow(row.id, { area: row.area ?? 0, density: row.density ?? 0 }) : setType((t) => ({ ...t, rows: t.rows.map((x) => { if (x.id !== row.id) return x; const { area: _a, density: _d, ...rest } = x; return { ...rest, kw: +f.kw.toFixed(3) }; }) }))}>
                      <option value="wm2">W/m²</option><option value="kw">kW</option></select>}</td>
                  </>}
                  <td className={byDensity || locked ? 'c' : ''} title={locked ? 'Changed on the Rooms tab' : undefined}>{byDensity || locked ? f2(f.kw) : <Num value={row.kw ?? 0} onSet={(v) => setRow(row.id, { kw: v })} min={0} width={64} />}</td>
                  {vis('pf') && cell('pf', 0, 1, true)}
                  {vis('kva') && <td className="c">{f2(f.kva)}</td>}
                  {vis('uf') && (locked ? <td className="c" title={g.flatUf !== undefined ? 'Set for the whole assessment by the switch above' : 'Changed on the Rooms tab'}>{f2(f.uf)}</td> : cell(demandKey(row, g), 0, 1))}
                  <td className="c">{f2(f.demandKva)}</td>
                  {vis('df') && cell('df', 0, 1)}
                  <td className="c">{f2(f.diversifiedKva)}</td>
                  {ri === 0 && <td className="lg-m" rowSpan={type.rows.length}>{f2(tt.diversifiedKva)}</td>}
                  {vis('ess') && <>
                    <td className={row.essentialPct ? 'ovr' : 'inh'}>
                      <div className="lg-ess"><input type="checkbox" checked={!!row.essentialPct} aria-label={`${row.label} essential`} onChange={(e) => setRow(row.id, { essentialPct: e.target.checked ? 100 : undefined })} />
                      {row.essentialPct ? <> <Num value={row.essentialPct} onSet={(v) => setRow(row.id, { essentialPct: v > 0 ? v : undefined })} min={0} max={100} width={44} /> %</> : ' —'}</div>
                    </td>
                    <td className="c">{row.essentialPct ? f2(f.essentialKva) : ''}</td>
                  </>}
                  {vis('rem') && <td className="l"><Text value={row.remarks ?? ''} onSet={(v) => setRow(row.id, { remarks: v || undefined })} width={120} label="Remarks" /></td>}
                  <td>{!locked && <button className="icon-btn" title="Remove item" aria-label={`Remove ${row.label}`} onClick={() => setType((t) => ({ ...t, rows: t.rows.filter((x) => x.id !== row.id) }))}><X size={14} aria-hidden /></button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <table className="lg-res"><thead><tr><th>Sub total and group total</th><th>Value</th><th>Unit</th></tr></thead><tbody>
        <tr className="hi"><td><b>Sub total — {letter} · one {g.kind === 'units' ? type.label : g.name}</b></td><td className="v">{f2(tt.diversifiedKva)}</td><td className="u">kVA</td></tr>
        <tr><td>Same, in kW (each item at its own power factor)</td><td className="v">{f2(tt.demandKw)}</td><td className="u">kW</td></tr>
        {vis('ess') && <tr><td>Essential load on the standby generator</td><td className="v">{f2(tt.essentialKva)}</td><td className="u">kVA</td></tr>}
        {vis('ess') && <tr><td>Essential load, in kW</td><td className="v">{f2(tt.essentialKw)}</td><td className="u">kW</td></tr>}
        {g.kind === 'units' && (groupUnits(g) !== type.qty || type.qty !== 1) && <>
          <tr className="hi"><td><b>Group total — {letter} · {f0(groupUnits(g))} unit{groupUnits(g) === 1 ? '' : 's'}{typeList}</b></td><td className="v">{f2(gt.diversifiedKva)}</td><td className="u">kVA</td></tr>
          <tr><td>Same, in kW</td><td className="v">{f2(gt.demandKw)}</td><td className="u">kW</td></tr>
          {vis('ess') && <tr><td>Essential load of the group</td><td className="v">{f2(gt.essentialKva)}</td><td className="u">kVA</td></tr>}
          {vis('ess') && <tr><td>Essential load of the group, in kW</td><td className="v">{f2(gt.essentialKw)}</td><td className="u">kW</td></tr>}
        </>}
      </tbody></table>
      {locked && <p className="lg-hint">The items, their kW and demand factors come from the Rooms tab and are changed there. The power factor, diversity factor, essential load and remarks are yours: an update from Building keeps them.</p>}
      <p className="lg-hint">Group values (amber-topped row) are the defaults of every item. An item that types its own power factor, demand factor or diversity factor keeps it (bold, amber edge); right-click it to go back to the group's. A hidden column still applies its values.</p>
    </div>
  );
}

function SummaryTab({ a, r, groups, onOpen, onChange }: { a: LoadAssessment; r: LaResult; groups: LaGroup[]; onOpen: (id: string) => void; onChange: (a: LoadAssessment) => void }) {
  const x = siteSummary({ ...a, groups }, r);
  const setSupply = (patch: Partial<LoadAssessment['supply']>) => onChange({ ...a, supply: { ...a.supply, ...patch } });
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const row = (label: string, value: React.ReactNode, unit: string, hi = false) => (
    <tr className={hi ? 'hi' : undefined}><td>{label}</td><td className="v">{value}</td><td className="u">{unit}</td></tr>
  );
  return (
    <div>
      <div>
        <table className="lg-table lg-sum lg-cells">
          <colgroup>{[4.5, 13.5, 5.5, 8.5, 8, 8, 8, 8, 6.5, 6.5, 6.5, 6, 10.5].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
          <thead><tr><th>Group</th><th>Description</th><th>Qty</th><th>Per unit connected kW</th><th>Per unit diversified kVA</th><th>Total connected kW</th><th>Total diversified kVA</th><th>Total diversified kW</th><th>Essential %</th><th>Essential kVA</th><th>Essential kW</th><th>Share of MD</th><th>Remarks</th></tr></thead>
          <tbody>
            {x.lines.map((l) => (
              <tr key={l.groupId}>
                <td>{l.ref}</td>
                <td className="l"><button className="linkish" onClick={() => onOpen(l.groupId)}>{l.name}</button></td>
                <td className="c">{f0(l.quantity)}</td><td className="c">{f2(l.perUnitKw)}</td><td className="c">{f2(l.perUnitKva)}</td>
                <td className="c">{f0(l.kw)}</td><td className="c">{f0(l.diversifiedKva)}</td><td className="c">{f0(l.demandKw)}</td>
                <td className="c">{pct(l.essentialPct)}</td><td className="c">{f0(l.essentialKva)}</td><td className="c">{f0(l.essentialKw)}</td><td className="c">{pct(l.share)}</td>
                <td className="l"><Remarks value={l.remarks} onSet={(v) => onChange({ ...a, groups: groups.map((y) => (y.id === l.groupId ? { ...y, remarks: v || undefined } : y)) })} /></td>
              </tr>
            ))}
            <tr className="lg-gv"><td colSpan={5} className="l">Sum of groups</td>
              <td>{f0(x.total.kw)}</td><td>{f0(x.total.diversifiedKva)}</td><td>{f0(x.total.demandKw)}</td>
              <td>{pct(x.total.essentialPct)}</td><td>{f0(x.total.essentialKva)}</td><td>{f0(x.total.essentialKw)}</td><td>{pct(x.total.share)}</td><td /></tr>
          </tbody>
        </table>
      </div>
      <table className="lg-res lg-cells">
        <thead><tr><th>Project maximum demand</th><th>Value</th><th>Unit</th></tr></thead>
        <tbody>
          {row('Sum of groups, diversified', f0(x.total.diversifiedKva), 'kVA')}
          {row('Diversity factor (between groups)', <Num value={x.coincidence} min={0} max={1} minExclusive onSet={(v) => setSupply({ coincidence: v })} title="Between 0 and 1" />, '')}
          {row('Spare / future growth', <Num value={x.sparePct} min={0} onSet={(v) => setSupply({ sparePct: v })} />, '%')}
          {row('Spare load', f0(x.spareKva), 'kVA')}
          {row('Spare load', f0(x.spareKw), 'kW')}
          {row('Maximum demand (sum × diversity × (1 + spare))', f0(x.mdKva), 'kVA', true)}
          {row('Maximum demand (each item at its own power factor)', f0(x.mdKw), 'kW')}
          {row('Overall power factor', f2(x.pf), '')}
          {row(`Rated current at ${f0(x.voltage)} V, three-phase`, f0(x.currentA), 'A')}
          {row('Essential load, all groups', f0(x.essentialKva), 'kVA', true)}
          {row('Essential load, all groups', f0(x.essentialKw), 'kW')}
          {row(`Standby generator required (essential load × margin ${f2(x.genMargin)}, in kVA and kW; without spare and diversity between groups)`, f0(x.generatorKva), 'kVA')}
        </tbody>
      </table>
      <p className="lg-hint">Typed here: diversity factor between groups, spare % and Remarks. Qty is read from the unit types on the group tab. Per-unit figures of a group with several unit types are averages.</p>
    </div>
  );
}
