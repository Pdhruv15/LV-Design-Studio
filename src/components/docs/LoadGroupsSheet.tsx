import { useState } from 'react';
import { X } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import ClassicGrid from '../grid/ClassicGrid';
import { cellName, STYLE, type SheetEdit, type SheetModel } from '../../docs/sheet';
import type { LaResult, LoadAssessment } from '../../calc/loadAssessment';
import {
  groupIssues, groupLetter, groupTotals, groupUnits, hiddenOverrides, LA_COLUMNS, newGroup, newRow, newType, resetOverrides,
  summarize, typeTotals, type LaColumnKey, type LaGroup, type LaGroupKind, type LaUnitType
} from '../../calc/loadGroups';
import { applyItemEdits, gridKeys, itemModel } from './loadGroupsGrid';
import { GroupDialog, ItemDialog } from './LoadGroupsDialogs';

const f2 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** Load assessment on group sheets: a Summary tab and one tab per group (villas, back of house, flats, common
 * services …). The group's power factor, demand factor and diversity factor are the defaults of its items; an
 * item that types its own is an override (right-click it to go back to the group's). Step 1 of the supply
 * chain: it only calculates the load — substations, transformers and panels come later. */
export function LoadGroupsSheet({ a, r, onChange, onStatus = () => {} }: { a: LoadAssessment; r: LaResult; onChange: (a: LoadAssessment) => void; onStatus?: (m: string) => void }) {
  const groups = a.groups ?? [];
  const hide = a.groupHide ?? [];
  const [tab, setTab] = useState<string>('summary');
  const [typeSel, setTypeSel] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<{ k: 'item'; rid: string } | { k: 'group'; start: string } | null>(null);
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
      <button className="lg-tab add" onClick={() => addGroup('units')} title="A class of similar units: villas, flats, back of house">+ Add group</button>
      <button className="lg-tab add" onClick={() => addGroup('services')} title="Plant that does not repeat: fire pumps, chillers, lifts">+ Add services group</button>
    </div>
  );

  if (!g) return <div>{tabs}<SummaryTab a={a} r={r} groups={groups} onOpen={setTab} onChange={onChange} onStatus={onStatus} /></div>;

  const letter = groupLetter(gi);
  const type = g.types.find((t) => t.id === typeSel[g.id]) ?? g.types[0];
  const setType = (fn: (t: LaUnitType) => LaUnitType) => upd(g.id, (x) => ({ ...x, types: x.types.map((t) => (t.id === type.id ? fn(t) : t)) }));
  const tt = typeTotals(type, g), gt = groupTotals(g);
  const hiddenN = hiddenOverrides(g, hide);
  const issues = groupIssues([g]);
  const keys = gridKeys(hide);
  const model = itemModel(g, type, letter, keys);
  const onEdits = (edits: SheetEdit[]) => {
    const res = applyItemEdits(g, type.id, keys, edits);
    if (JSON.stringify(res.group) !== JSON.stringify(g)) upd(g.id, () => res.group);
    return { changed: res.group !== g, rejected: res.rejected };
  };
  const cellClass = (y: number, x: number) => {
    const k = keys[x];
    if (y === 0) return k === 'pf' || k === 'uf' || k === 'df' || k === 'ess' ? 'gvv' : undefined;
    const row = type.rows[y - 1];
    if (!row) return undefined;
    if (k === 'pf' || k === 'uf' || k === 'df') return row[k] !== undefined ? 'ovr' : 'inh';
    if (k === 'ess') return row.essentialPct ? 'ovr' : 'inh';
    return undefined;
  };
  const openCell = (y: number, x: number) => {
    if (y === 0) { setDialog({ k: 'group', start: ['pf', 'uf', 'df', 'ess'].includes(keys[x]) ? 'Factors' : 'Group' }); return true; }
    const row = type.rows[y - 1];
    if (!row) return false;
    setDialog({ k: 'item', rid: row.id });
    return true;
  };
  const dRow = dialog?.k === 'item' ? type.rows.find((x) => x.id === dialog.rid) : undefined;

  return (
    <div>
      {tabs}
      <div className="bi-actions" style={{ marginTop: 0 }}>
        <span className="m">Columns</span>
        {LA_COLUMNS.map((c) => <button key={c.key} className={`chip${vis(c.key) ? ' on' : ''}`} aria-pressed={vis(c.key)} onClick={() => toggle(c.key)}>{c.label}</button>)}
        {hiddenN > 0 && <span className="warn"> {hiddenN} override{hiddenN === 1 ? '' : 's'} in hidden columns still apply</span>}
      </div>
      <div className="lg-bar">
        <span className="m">{g.ref?.building || g.ref?.levels || g.ref?.drawing ? [g.ref?.building, g.ref?.levels, g.ref?.drawing].filter(Boolean).join(' · ') : 'No building reference yet'}</span>
        <span className="sp" />
        <button className="chip" onClick={() => setType((t) => ({ ...t, rows: [...t.rows, newRow()] }))}>Add item</button>
        <button className="chip" title="Take every item's own power factor, demand factor and diversity factor off, so they follow the group's" onClick={() => upd(g.id, resetOverrides)}>Reset overrides</button>
        <button className="chip" title="Name, kind, building reference, factors and unit types of this group" onClick={() => setDialog({ k: 'group', start: 'Group' })}>Group settings…</button>
        <button className="chip" onClick={() => copyGroup(g)}>Copy group</button>
        <button className="chip bad-btn" disabled={groups.length <= 1} onClick={() => void removeGroup(g)}>Remove group</button>
      </div>
      {g.kind === 'units' && (
        <div className="lg-types">
          <span className="m">Unit types</span>
          {g.types.map((t) => <button key={t.id} className={`chip${t.id === type.id ? ' on' : ''}`} aria-pressed={t.id === type.id} onClick={() => setTypeSel({ ...typeSel, [g.id]: t.id })} onDoubleClick={() => setDialog({ k: 'group', start: 'Unit types' })} title="Double-click to rename or change the quantity">{t.label} × {f0(t.qty)}</button>)}
          <button className="chip" onClick={() => { const n = newType(g, undefined, type); upd(g.id, (x) => ({ ...x, types: [...x.types, n] })); setTypeSel({ ...typeSel, [g.id]: n.id }); }} title="A new type that starts as a copy of this one">+ Add type</button>
        </div>
      )}
      {issues.length > 0 && <div className="warn" role="alert">{issues.map((x) => x.text).join('; ')}</div>}
      <ClassicGrid className="lg-grid" model={model} onEdits={onEdits} onStatus={onStatus} cellClass={cellClass} onCellOpen={openCell}
        rowAction={(y) => y > 0 && type.rows[y - 1] ? <button className="icon-btn" title="Remove item" aria-label={`Remove ${type.rows[y - 1].label}`} onClick={() => setType((t) => ({ ...t, rows: t.rows.filter((_, i) => i !== y - 1) }))}><X size={14} aria-hidden /></button> : null} />
      <table className="lg-res"><tbody>
        <tr className="hi"><td><b>Sub total — {letter} · one {g.kind === 'units' ? type.label : g.name}</b></td><td className="v">{f2(tt.diversifiedKva)}</td><td className="u">kVA</td></tr>
        <tr><td>Same, in kW (each item at its own power factor)</td><td className="v">{f2(tt.demandKw)}</td><td className="u">kW</td></tr>
        {vis('ess') && <tr><td>Essential load on the standby generator</td><td className="v">{f2(tt.essentialKva)}</td><td className="u">kVA</td></tr>}
        {g.kind === 'units' && (groupUnits(g) !== type.qty || type.qty !== 1) && <>
          <tr className="hi"><td><b>Group total — {letter} · {f0(groupUnits(g))} unit{groupUnits(g) === 1 ? '' : 's'}</b></td><td className="v">{f2(gt.diversifiedKva)}</td><td className="u">kVA</td></tr>
          {vis('ess') && <tr><td>Essential load of the group</td><td className="v">{f2(gt.essentialKva)}</td><td className="u">kVA</td></tr>}
        </>}
      </tbody></table>
      <p className="lg-hint">Click a cell and type, pick from the drop-downs, or double-click a row for its edit window. Amber cells hold the group’s values, the defaults of every item; a bold cell with an amber edge is an item’s own value — clear the cell to go back to the group’s. A hidden column still applies its values.</p>
      {dialog?.k === 'group' && <GroupDialog g={g} start={dialog.start} onClose={() => setDialog(null)} onSave={(n) => { upd(g.id, () => n); setDialog(null); }} />}
      {dialog?.k === 'item' && dRow && <ItemDialog g={g} row={dRow} onClose={() => setDialog(null)}
        onSave={(n) => { setType((t) => ({ ...t, rows: t.rows.map((x) => (x.id === n.id ? n : x)) })); setDialog(null); }}
        onRemove={() => { setType((t) => ({ ...t, rows: t.rows.filter((x) => x.id !== dRow.id) })); setDialog(null); }} />}
    </div>
  );
}

function SummaryTab({ a, r, groups, onOpen, onChange, onStatus }: { a: LoadAssessment; r: LaResult; groups: LaGroup[]; onOpen: (id: string) => void; onChange: (a: LoadAssessment) => void; onStatus: (m: string) => void }) {
  const s = summarize(groups);
  const coincidence = a.supply.coincidence || 1;
  const pf = r.mdKva > 0 ? r.mdKw / r.mdKva : 0;
  const styles: Record<string, string> = {};
  s.rows.forEach((_, y) => { for (const x of [0, 2, 3, 4, 5, 6, 7, 8]) styles[cellName(x, y)] = STYLE.calc; });
  const model: SheetModel = {
    cols: [['Group', 50], ['Description', 190], ['Units', 60], ['Per unit connected kW', 100], ['Per unit diversified kVA', 100], ['Total connected kW', 100], ['Total diversified kVA', 100], ['Essential kVA (generator)', 100], ['Share of MD', 80], ['Remarks', 200]]
      .map(([title, width], i) => ({ title: title as string, width: width as number, input: i === 9, align: i === 1 || i === 9 ? 'left' as const : 'center' as const })),
    data: s.rows.map((x) => [x.letter, x.group.name, f0(x.units), f2(x.perUnitKw), f2(x.perUnitKva), f0(x.totals.connectedKw), f0(x.totals.diversifiedKva), f0(x.totals.essentialKva), `${Math.round(x.share * 100)} %`, x.group.remarks ?? '']),
    merges: {}, groups: [{ title: '', colspan: 10 }], styles, shape: `summary:${s.rows.length}`,
    totals: ['', 'Sum of groups', '', '', '', f0(s.totals.connectedKw), f0(s.totals.diversifiedKva), f0(s.totals.essentialKva), '100 %', ''],
    editable: (_y, x) => x === 9
  };
  const onEdits = (edits: SheetEdit[]) => {
    const next = groups.map((g, i) => { const e = edits.find((z) => z.y === i && z.x === 9); return e ? { ...g, remarks: String(e.value).trim() || undefined } : g; });
    onChange({ ...a, groups: next });
    return { changed: true, rejected: [] as string[] };
  };
  return (
    <div>
      <ClassicGrid className="lg-grid" model={model} onEdits={onEdits} onStatus={onStatus} onCellOpen={(y) => { if (!s.rows[y]) return false; onOpen(s.rows[y].group.id); return true; }}
        renderCell={(y, x, v) => (x === 1 && s.rows[y] ? <button className="linkish" onClick={() => onOpen(s.rows[y].group.id)}>{v}</button> : undefined)} />
      <table className="lg-res"><tbody>
        <tr><td>Sum of groups, diversified</td><td className="v">{f0(s.totals.diversifiedKva)}</td><td className="u">kVA</td></tr>
        <tr><td>Project coincidence factor (supply settings)</td><td className="v">{f2(coincidence)}</td><td className="u" /></tr>
        <tr className="hi"><td><b>Maximum demand</b></td><td className="v">{f0(r.mdKva)}</td><td className="u">kVA</td></tr>
        <tr><td>Maximum demand (each item at its own power factor)</td><td className="v">{f0(r.mdKw)}</td><td className="u">kW</td></tr>
        <tr><td>Overall power factor</td><td className="v">{f2(pf)}</td><td className="u" /></tr>
        <tr><td>Standby generator required (essential kVA × margin)</td><td className="v">{f0(r.generatorKvaRequired)}</td><td className="u">kVA</td></tr>
      </tbody></table>
      <p className="lg-hint">Step 1 only calculates the load. Splitting it between substations and transformers, and assigning it to MDBs and LV panels, are the next steps.</p>
    </div>
  );
}
