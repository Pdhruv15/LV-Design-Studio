import { X, ChevronDown } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import { useEffect, useMemo, useState } from 'react';
import { IssueDialog } from './IssueDialog';
import type { Project, ProjectInfo, ProjectParams } from '../../types';
import type { CalcRun } from '../../calc/runs';
import { LAYER_LABELS, SHEET_LAYERS } from '../../diagram/annotations';
import { boardsInSupplyOrder } from '../../calc/summary';
import {
  addEarthingSheet, addMissingSchedules, isSubstationSheet, addEarthRiserSheet, addRiserSheet, autoSheets, drawable, isMvView, PAPERS, filterSheets, sheetHash, drawnArrangement, issueSheets, moveSheet, nextRev, renumber, replacedSldSheets, replaceSldSheets, setOf, SHEET_STATUSES, sheetNumber, sheetRev, sheetsByCount, statusColor,
  type DrawingIssue, type DrawingSet, type DrawingSheet, type SheetFilter, type SheetSize, type SheetSort
} from '../../model/drawingSet';
import { currentRevision } from '../../model/revisions';
import { sheetItems } from '../../model/sheetChanges';
import { loadTemplateLibrary, STANDARD_BLOCK, TEMPLATE_KINDS } from '../../model/titleBlock';
/** Excel export loads ExcelJS only when used (this view is part of the SLD workspace, loaded at start). */
const excel = async () => ({ ...(await import('../../docs/formWorkbook')), ...(await import('../../docs/registerWorkbook')) });
import { safeFileName, saveBinary, savePdf } from '../../util/files';
import { registerHtml } from '../../docs/drawingRegister';
import { buildTransmittalHtml } from '../../docs/submissionReport';
import { submissionForIssue } from '../../model/submissions';
import { issueValues } from '../../model/outputRoles';
import { PLAN_LABEL } from '../../docs/planLayout';
import { exportDrawingSet, exportEverythingZip, exportSheetsDxf, registerRows, sheetHtml, SheetPreview } from './sheetRender';
import SheetGrid from './SheetGrid';
import { FurnitureFields } from './FurnitureFields';
import { Page, Modal } from '../ui';
import type { MainView } from '../../views';
import { fmtDate } from '../../util/format';
import { mvRingOn } from '../../diagram/mvArrangement';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
type Col = 'status' | 'rev' | 'date' | 'drawnBy' | 'checkedBy' | 'approvedBy' | 'scale';
export type DrawingsTab = 'sheets' | 'layout' | 'titleblock' | 'issues';
const TABS: [DrawingsTab, string][] = [['sheets', 'Sheets'], ['layout', 'SLD layout'], ['titleblock', 'Title block & numbering'], ['issues', 'Issues & transmittals']];


/** The earthing schematic goes with the SLDs (once per set). */
const withEarthing = (st: DrawingSet, project: Project): DrawingSet => (st.sheets.some((x) => x.kind === 'earthing') ? st : addEarthingSheet(st, project).set);
/** Reports → Drawings: the SLD sheets in one place. Sheets (the list, with
 * filters, bulk changes, thumbnails and a side panel per sheet), Layout (how
 * sheets are made and what they show), Title block & numbering, and Issues
 * (revisions and transmittals). Export is the same on every tab. */
export default function DrawingsView({ project, run, initialTab = 'sheets', scope: workspace = 'plans', onChange, onStatus, onOpen }: {
  project: Project; run?: CalcRun; initialTab?: DrawingsTab;
  /** 'schematic' (SLD tab) shows and exports the non-plan sheets only; 'plans' (Design CAD) the plan sheets only. */
  scope?: 'schematic' | 'plans'; onChange: (p: Project) => void; onStatus: (m: string) => void; onOpen: (v: MainView) => void;
}) {
  const set = setOf(project);
  const d = project.drawing ?? {};
  const info = project.info ?? {};
  const pp = project.params ?? {};
  const rev = currentRevision(project);
  const company = d.company ?? info.consultant ?? '';
  const [tab, setTab] = useState<DrawingsTab>(workspace !== 'schematic' && initialTab === 'layout' ? 'sheets' : initialTab);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<{ no: string; html: string; size: SheetSize; fits?: boolean } | null>(null);
  const [mode, setMode] = useState<'table' | 'grid'>(() => { try { return localStorage.getItem('lvds.drMode') === 'grid' ? 'grid' : 'table'; } catch { return 'table'; } });
  const [filter, setFilter] = useState<SheetFilter>({});
  const [sort, setSort] = useState<SheetSort>({ key: 'order' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ key: Col; value: string }>({ key: 'status', value: '' });
  const [issuing, setIssuing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [dbSheets, setDbSheets] = useState(false);
  const [perSheet, setPerSheet] = useState(10);
  const boards = boardsInSupplyOrder(project);
  const dbs = boards.filter((b) => (b.kind ?? (b.upstreamId ? 'DB' : 'MDB')) === 'DB');

  const save = (next: DrawingSet) => onChange({ ...project, drawingSet: next });
  const setSheet = (id: string, patch: Partial<DrawingSheet>) => save({ ...set, sheets: set.sheets.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const setInfo = (k: keyof ProjectInfo, v: string) => onChange({ ...project, info: { ...info, [k]: v || undefined } });
  const setParam = (k: keyof ProjectParams, v: string) => onChange({ ...project, params: { ...pp, [k]: v || undefined } });
  const setPerson = (k: 'drawnBy' | 'checkedBy' | 'approvedBy', v: string) => onChange({ ...project, drawing: { ...d, [k]: v || undefined }, params: { ...pp, [k]: undefined } });
  const setNumbering = (patch: Partial<DrawingSet>) => save(renumber({ ...set, ...patch }, !(patch.manualNumbers ?? set.manualNumbers)));

  const schematic = workspace === 'schematic';
  // The sheets of this workspace; numbers stay those of the whole set.
  const inScope = (s: DrawingSheet) => (schematic ? s.kind !== 'plan' : s.kind === 'plan');
  const scoped = useMemo(() => set.sheets.filter(inScope), [set, schematic]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopedSet = useMemo(() => ({ ...set, sheets: scoped }), [set, scoped]);
  const visible = useMemo(() => filterSheets(set, filter, sort, rev?.id).filter(inScope), [set, filter, sort, rev?.id, schematic]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every sheet of the earthing schematic in the set (it can continue over several).
  const earthingComplete = useMemo(() => set.sheets.some((x) => x.kind === 'earthing') && addEarthingSheet(set, project).set.sheets.length === set.sheets.length, [set, project]);
  const filtered = !!(filter.q || filter.status || filter.rev || filter.type);
  const revs = [...new Set(scoped.map((s) => sheetRev(s, rev?.id)).filter(Boolean))].sort();
  const statuses = [...new Set([...SHEET_STATUSES, ...scoped.map((s) => s.status || set.status || '').filter(Boolean)])];
  const chosen = scoped.filter((s) => selected.has(s.id));
  // What Set / Next revision / Issue act on: the ticked sheets, or every sheet shown.
  const [scope, setScope] = useState<'selected' | 'shown'>('shown');
  const anyChosen = chosen.length > 0;
  useEffect(() => { setScope(anyChosen ? 'selected' : 'shown'); }, [anyChosen]);
  const targets = scope === 'selected' && chosen.length ? chosen : visible;
  const toggle = (id: string) => setSelected((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allOn = visible.length > 0 && visible.every((s) => selected.has(s.id));
  const setModeKeep = (m: 'table' | 'grid') => { setMode(m); try { localStorage.setItem('lvds.drMode', m); } catch { /* ignore */ } };
  const sortBy = (key: SheetSort['key']) => setSort((x) => (x.key === key ? (x.desc ? { key: 'order' } : { key, desc: true }) : { key }));
  const arrow = (key: SheetSort['key']) => (sort.key === key ? (sort.desc ? ' ▾' : ' ▴') : '');
  const canMove = !filtered && sort.key === 'order';

  const setOn = (k: Col, v: string) => {
    const ids = new Set(targets.map((s) => s.id));
    save({ ...set, sheets: set.sheets.map((s) => (ids.has(s.id) ? { ...s, [k]: v || undefined } : s)) });
    onStatus(`Set on ${ids.size} sheet${ids.size === 1 ? '' : 's'}`);
  };
  const bumpRev = () => {
    const ids = new Set(targets.map((s) => s.id));
    save({ ...set, sheets: set.sheets.map((s) => (ids.has(s.id) ? { ...s, rev: nextRev(sheetRev(s, rev?.id)) } : s)) });
    onStatus(`Next revision on ${ids.size} sheet(s) — use Issue to record it with a date and transmittal`);
  };
  const replaceSet = async (next: DrawingSet) => {
    const k = replacedSldSheets(set, next).length;
    if (k && !(await ask(`Replace the ${k} SLD sheet(s) with a new automatic set? Their status, revisions and issues are dropped; plan, riser and earthing sheets are kept.`))) return;
    save(addMissingSchedules(project, replaceSldSheets(set, next)).set);
    setTab('sheets');
  };
  const add = (kind: DrawingSheet['kind'], boardId?: string) => {
    const id = `sh-${Date.now().toString(36)}`;
    save(renumber({ ...set, sheets: [...set.sheets, { id, number: '', title: kind === 'board' ? `${boardId} — circuit diagram` : `SLD — sheet ${set.sheets.length + 1}`, kind, boards: boardId ? [boardId] : [], size: 'auto' }] }));
    if (kind === 'system') setEditing(id);
  };
  const remove = (id: string) => { save(renumber({ ...set, sheets: set.sheets.filter((x) => x.id !== id) })); setEditing(null); };

  const txt = (value: string | undefined, onSet: (v: string) => void, placeholder = '', w?: number) => (
    <input className="bi-text" style={w ? { width: w } : undefined} defaultValue={value ?? ''} key={value ?? ''} placeholder={placeholder} onBlur={(e) => e.target.value !== (value ?? '') && onSet(e.target.value.trim())} />
  );

  async function run1(key: string, f: () => Promise<void>) { setBusy(key); setExportOpen(false); try { await f(); } finally { setBusy(''); } }
  const exportSet = (each: boolean, only?: string[]) => run1('set', () => exportDrawingSet(project, set, run, each, onStatus, only ?? scoped.map((s) => s.id), true));
  const exportRegisterPdf = () => run1('reg', async () => { const m = await savePdf(`${safeFileName(project.name)} - drawing register.pdf`, registerHtml(project, registerRows(scopedSet, [], rev?.id, project), rev?.id ?? '—', rev?.date ?? new Date().toISOString().slice(0, 10), set.issues, company), { pageSize: 'A4', cssPages: true, selfNumbered: true }, { output: 'drawingRegister', project }); if (m) onStatus(m); });
  const exportRegisterXlsx = () => run1('reg', async () => { const m = await saveBinary(`${safeFileName(project.name)} - drawing register.xlsx`, await excel().then((x) => x.workbookBytes(x.buildRegisterWorkbook(project, scopedSet))), 'Excel', 'xlsx', XLSX, { output: 'drawingRegister', project }); if (m) onStatus(m); });
  async function transmittalPdf(x: DrawingIssue) { const m = await savePdf(`${safeFileName(`${project.name} - transmittal ${x.id}`)}.pdf`, buildTransmittalHtml(project, submissionForIssue(project, x)), { pageSize: 'A4', cssPages: true, selfNumbered: true }, { output: 'transmittal', project, values: { TrNo: x.id, Seq: x.id } }); if (m) onStatus(m); }
  async function transmittalExcel(x: DrawingIssue) { const m = await saveBinary(`${safeFileName(`${project.name} - transmittal ${x.id}`)}.xlsx`, await excel().then((e) => e.workbookBytes(e.buildTransmittalWorkbook(project, x))), 'Excel', 'xlsx', XLSX, { output: 'transmittal', project, values: { TrNo: x.id, Seq: x.id } }); if (m) onStatus(m); }
  async function preview1(s: DrawingSheet) {
    setBusy(s.id);
    try { const r = await sheetHtml(project, set, s, run); if (r) setPreview({ no: s.number, html: r.html, size: r.size, fits: r.fits }); } finally { setBusy(''); }
  }

  // Sheet creation choices with what each would make (worked out, not created).
  const creation = useMemo(() => {
    if (set.sheets.length) return [];
    const withDb = (x: DrawingSet) => (dbSheets ? autoSheets(project, 'perMdb', true, set.prefix).sheets.filter((s) => s.kind === 'board') : []).reduce((acc, s) => ({ ...acc, sheets: [...acc.sheets, s] }), x);
    const full = (x: DrawingSet) => addMissingSchedules(project, x).set;
    return [
      { key: 'split', title: 'Split by panels', about: 'Fills each sheet with up to the number of panels below, in supply order, keeping a branch together where it fits. Best for authority submissions.', set: full(withEarthing(renumber(withDb(sheetsByCount(project, perSheet, set.prefix))), project)) },
      { key: 'mdb', title: 'One sheet per MDB', about: 'Each main board with everything it feeds; an overview sheet when there are several MDBs.', set: full(autoSheets(project, 'perMdb', dbSheets, set.prefix)) },
      { key: 'smdb', title: 'Overview + one per SMDB', about: 'An overview of the main boards and sub-mains, then a sheet per SMDB / MCC with its DBs.', set: full(autoSheets(project, 'perSmdb', dbSheets, set.prefix)) },
      ...(mvRingOn(project) ? [{ key: 'ss', title: 'One sheet per substation', about: 'An MV overview (ring, substations, RMUs, transformers, with their schedules), then each substation with its main boards and everything they feed. A bus coupler between two main boards stays on their sheet.', set: full(autoSheets(project, 'perSubstation', dbSheets, set.prefix)) }] : [])
    ];
  }, [set.sheets.length, project, perSheet, dbSheets, set.prefix]);

  const editSheet = set.sheets.find((s) => s.id === editing);
  const none = schematic ? !set.sheets.length : !scoped.length;

  return (
    <Page
      title={schematic ? 'Drawings — SLD sheets' : 'Drawings — plan sheets'}
      intro={schematic ? 'Create, organize, revise and export your SLD drawing set.' : 'Create, organize, revise and export the plan sheets: lighting, power, ELV and containment layouts.'}
      actions={
        <div className="dw-export">
          {none && <span className="m dw-hint">{schematic ? 'Create sheets to enable export' : 'Add plan sheets to enable export'}</span>}
          <button className="chip primary" disabled={!!busy || none} onClick={() => exportSet(false)}>{busy === 'set' ? 'Building…' : 'Export set (one PDF)'}</button>
          <button className="chip" disabled={none} onClick={() => setExportOpen(!exportOpen)} aria-expanded={exportOpen}>More exports <ChevronDown size={14} aria-hidden /></button>
          {exportOpen && (
            <div className="dw-menu" onMouseLeave={() => setExportOpen(false)}>
              <button onClick={() => exportSet(true)}>PDF per sheet</button>
              <button onClick={() => run1('set', () => exportSheetsDxf(project, set, run, onStatus, chosen.length ? chosen.map((s) => s.id) : scoped.map((s) => s.id)))}>DXF per sheet{chosen.length ? ` (${chosen.length} selected)` : ' (ZIP)'}</button>
              <button onClick={() => run1('set', () => exportEverythingZip(project, scopedSet, run, onStatus))}>Everything as ZIP (PDF + DXF + register)</button>
              <button onClick={exportRegisterXlsx}>Drawing register (Excel)</button>
              <button onClick={exportRegisterPdf}>Drawing register (PDF)</button>
              {chosen.length > 0 && <button onClick={() => exportSet(false, chosen.map((s) => s.id))}>Selected sheets only ({chosen.length})</button>}
            </div>
          )}
        </div>
      }
    >
      <div className="tabs feeder-tabs dw-tabs" role="tablist">
        {TABS.filter(([k]) => schematic || k !== 'layout').map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {label}
            {k === 'sheets' && <span className="m"> ({scoped.length})</span>}
            {k === 'issues' && (set.issues ?? []).length > 0 && <span className="m"> ({set.issues!.length})</span>}
          </button>
        ))}
      </div>

      {tab === 'sheets' && (<>
        {none && !schematic ? (
          <section className="card dw-empty">
            <h3>No plan sheets yet</h3>
            <p className="m">Use + New sheet → Plans in the sheet list to add the lighting, power, ELV or containment layouts.</p>
          </section>
        ) : none ? (
          <section className="card dw-empty">
            <h3>Create your drawing sheets</h3>
            <p className="m">Choose how to split the SLD into sheets — you can rename, reorder, add or remove sheets afterwards.</p>
            <div className="dw-options">
              {creation.map((o) => (
                <div key={o.key} className="dw-option">
                  <b>{o.title}</b>
                  <p className="m">{o.about}</p>
                  {o.key === 'split' && (
                    <label className="row">Panels per sheet <input className="bi-text" style={{ width: 52 }} type="number" min={1} max={60} value={perSheet} onChange={(e) => setPerSheet(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} /></label>
                  )}
                  <div className="dw-preview"><b>Creates {o.set.sheets.length} sheet{o.set.sheets.length === 1 ? '' : 's'}</b>{o.set.sheets.length > 0 && <span className="m"> · {o.set.sheets.slice(0, 3).map((x) => x.title.replace(/^SLD — /, '')).join(' · ')}{o.set.sheets.length > 3 ? ' …' : ''}</span>}</div>
                  <button className="chip primary" disabled={!o.set.sheets.length} onClick={() => replaceSet(o.set)}>Create sheets</button>
                </div>
              ))}
            </div>
            <label className="row"><input type="checkbox" checked={dbSheets} onChange={(e) => setDbSheets(e.target.checked)} /> Also add a circuit diagram sheet for every DB{dbs.length ? ` (+${dbs.length})` : ''}</label>
          </section>
        ) : (<>
          <div className="dr-tools">
            <div className="seg" role="tablist">
              <button role="tab" aria-selected={mode === 'table'} className={mode === 'table' ? 'on' : ''} onClick={() => setModeKeep('table')}>Table</button>
              <button role="tab" aria-selected={mode === 'grid'} className={mode === 'grid' ? 'on' : ''} onClick={() => setModeKeep('grid')}>Thumbnails</button>
            </div>
            <input className="bi-text dr-search" type="search" placeholder="Search number, title, panel…" value={filter.q ?? ''} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
            <select className="chip" value={filter.status ?? ''} onChange={(e) => setFilter({ ...filter, status: e.target.value || undefined })}><option value="">All statuses</option>{statuses.map((x) => <option key={x}>{x}</option>)}</select>
            <select className="chip" value={filter.rev ?? ''} onChange={(e) => setFilter({ ...filter, rev: e.target.value || undefined })}><option value="">All revisions</option>{revs.map((x) => <option key={x} value={x}>Rev {x}</option>)}</select>
            <select className="chip" value={filter.type ?? ''} onChange={(e) => setFilter({ ...filter, type: (e.target.value || undefined) as SheetFilter['type'] })}><option value="">All sheet types</option>{schematic ? <><option value="sld">SLD sheets</option><option value="db">DB circuit diagrams</option><option value="riser">Riser diagrams</option><option value="earthing">Earthing schematic</option></> : <option value="plan">Plan layouts</option>}</select>
            {(filtered || sort.key !== 'order') && <button className="linkish" onClick={() => { setFilter({}); setSort({ key: 'order' }); }}>Clear filters</button>}
            <span className="sp" />
            <span className="m">{visible.length} of {scoped.length} sheets</span>
          </div>

          <div className={`dr-bulk${chosen.length ? ' on' : ''}`}>
            <span className="m">Apply to</span>
            <div className="seg" role="radiogroup" aria-label="Apply to">
              <button role="radio" aria-checked={scope === 'selected' && chosen.length > 0} className={scope === 'selected' && chosen.length ? 'on' : ''} disabled={!chosen.length} onClick={() => setScope('selected')} title={chosen.length ? '' : 'Tick sheets in the list first'}>Selected ({chosen.length})</button>
              <button role="radio" aria-checked={!(scope === 'selected' && chosen.length)} className={!(scope === 'selected' && chosen.length) ? 'on' : ''} onClick={() => setScope('shown')}>All shown ({visible.length})</button>
            </div>
            <select className="chip" value={bulk.key} onChange={(e) => setBulk({ key: e.target.value as Col, value: '' })}>
              <option value="status">Status</option><option value="rev">Revision</option><option value="date">Date</option><option value="drawnBy">Drawn by</option><option value="checkedBy">Checked by</option><option value="approvedBy">Approved by</option><option value="scale">Scale</option>
            </select>
            {bulk.key === 'status'
              ? <select className="chip" value={bulk.value} onChange={(e) => setBulk({ ...bulk, value: e.target.value })}><option value="">(default)</option>{SHEET_STATUSES.map((x) => <option key={x}>{x}</option>)}</select>
              : <input className="bi-text" style={{ width: 130 }} type={bulk.key === 'date' ? 'date' : 'text'} placeholder="blank = default" value={bulk.value} onChange={(e) => setBulk({ ...bulk, value: e.target.value })} />}
            <button className="chip" onClick={() => setOn(bulk.key, bulk.value.trim())}>Set</button>
            <button className="chip" onClick={bumpRev} title="A→B, 0→1, P1→P2">Next revision</button>
            <button className="chip primary" onClick={() => setIssuing(true)}>Issue…</button>
            {chosen.length > 0 && <button className="linkish" onClick={() => setSelected(new Set())}>Clear selection</button>}
          </div>

          {mode === 'grid' ? (
            <SheetGrid project={project} set={set} sheets={visible} run={run} selected={selected} canDrag={canMove}
              onToggle={toggle} onMove={(a, b) => save(moveSheet(set, a, b))} onPreview={(s, t) => setPreview({ no: s.number, html: t.html, size: t.size })} onEdit={(s) => setEditing(s.id)} />
          ) : (
            <div className="tw">
              <table className="ds-table dr-table dw-table">
                <thead>
                  <tr>
                    <th><input type="checkbox" title="Select all shown" checked={allOn} onChange={() => setSelected(allOn ? new Set([...selected].filter((id) => !visible.some((s) => s.id === id))) : new Set([...selected, ...visible.map((s) => s.id)]))} /></th>
                    <th />
                    <th className="sortable" onClick={() => sortBy('number')}>No.{arrow('number')}</th>
                    <th className="sortable" onClick={() => sortBy('title')}>Title / panels{arrow('title')}</th>
                    <th>Size</th>
                    <th className="sortable" onClick={() => sortBy('status')}>Status{arrow('status')}</th>
                    <th className="sortable" onClick={() => sortBy('rev')}>Rev{arrow('rev')}</th>
                    <th className="sortable" onClick={() => sortBy('date')}>Date{arrow('date')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((s) => {
                    const i = set.sheets.indexOf(s);
                    const st = s.status || set.status || '';
                    const hist = s.history ?? [];
                    return (
                      <tr key={s.id} className={`${selected.has(s.id) ? 'dr-sel' : ''}${editing === s.id ? ' dw-editing' : ''}`}>
                        <td><input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} /></td>
                        <td className="bi-move">
                          <button className="icon-btn" disabled={!canMove || i === 0} onClick={() => save(moveSheet(set, i, i - 1))}>▲</button>
                          <button className="icon-btn" disabled={!canMove || i === set.sheets.length - 1} onClick={() => save(moveSheet(set, i, i + 1))}>▼</button>
                        </td>
                        <td><b>{s.number}</b></td>
                        <td>
                          {txt(s.title, (v) => v && setSheet(s.id, { title: v }), '', 260)}
                          <div className="m dr-panels">{s.kind === 'legend' ? 'Legend, abbreviations and notes of the set' : isSubstationSheet(s) ? 'Transformers and main boards of the project' : s.kind === 'schedule' ? `${s.boards[0]} load schedule` : s.kind === 'earthing' ? 'Earthing schematic (from Design → Earth pits)' : s.kind === 'plan' ? `${PLAN_LABEL[s.plan ?? 'lighting']} — ${project.building?.buildings.find((b) => b.id === s.buildingId)?.name ?? '?'} (from Design CAD)` : s.kind === 'riser' ? `${s.riserStyle === 'byLevel' ? 'DB riser by level' : s.riserStyle ? 'Riser schematic' : 'Riser diagram'} — ${project.building?.buildings.find((b) => b.id === s.buildingId)?.name ?? '?'}` : s.kind === 'earthRiser' || s.kind === 'earthFloor' ? `${s.kind === 'earthRiser' ? 'Earthing riser' : 'Floor earthing'} — ${project.building?.buildings.find((b) => b.id === s.buildingId)?.name ?? '?'}${s.part ? ` · part ${s.part + 1}` : ''}` : s.kind === 'board' ? `${s.boards[0]} circuit diagram` : isMvView(s) ? 'MV overview: the ring, substations, RMUs and transformers, with their schedules' : s.boards.length ? s.boards.join(', ') : <span className="warn">no panels — Edit to tick them</span>}</div>
                        </td>
                        <td><select className="bi-sel" value={s.size} onChange={(e) => setSheet(s.id, { size: e.target.value as DrawingSheet['size'] })}><option value="auto">Auto</option>{PAPERS.map((z) => <option key={z.size} value={z.size}>{z.label}</option>)}</select></td>
                        <td><span className="dr-dot" style={{ background: statusColor(st) }} />{st || <span className="m">—</span>}</td>
                        <td title={hist.length ? hist.map((h) => `Rev ${h.rev} · ${fmtDate(h.date)} · ${h.description}`).join('\n') : 'Not issued yet'}><b>{sheetRev(s, rev?.id) || '—'}</b>{hist.length > 0 && <span className="m dr-hist"> · {hist.length} issue{hist.length > 1 ? 's' : ''}</span>}</td>
                        <td>{fmtDate(s.date || hist[hist.length - 1]?.date) || <span className="m">{rev?.date ? fmtDate(rev.date) : '—'}</span>}</td>
                        <td className="acts">
                          <button className="chip" onClick={() => setEditing(s.id)}>Edit</button>
                          <button className="chip" disabled={!drawable(s) || !!busy} onClick={() => preview1(s)}>{busy === s.id ? '…' : 'Preview'}</button>
                        </td>
                      </tr>
                    );
                  })}
                  {!visible.length && <tr><td colSpan={9} className="m">No sheets match the filters.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </>)}
        <div className="ds-tools" style={{ marginTop: 8 }}>
          {schematic && (<>
          <button className="chip" onClick={() => add('system')}>Add blank sheet</button>
          <select className="chip" value="" onChange={(e) => e.target.value && add('board', e.target.value)}>
            <option value="">Add DB circuit diagram…</option>
            {dbs.map((b) => <option key={b.id} value={b.id}>{b.id} — {b.name}</option>)}
          </select>
          {(project.building?.buildings ?? []).length > 0 && (
            <select className="chip" value="" onChange={(e) => { const [style, id] = e.target.value.split(':'); const b = project.building!.buildings.find((x) => x.id === id); if (b) save(addRiserSheet(set, b.id, b.name, style === 'f' ? 'feeders' : undefined).set); }}>
              <option value="">Add riser diagram…</option>
              <optgroup label="Busbar trunking / cable chain">{project.building!.buildings.map((b) => <option key={b.id} value={`b:${b.id}`}>{b.name}</option>)}</optgroup>
              <optgroup label="Individual feeders (riser schematic)">{project.building!.buildings.map((b) => <option key={`f${b.id}`} value={`f:${b.id}`}>{b.name}</option>)}</optgroup>
            </select>
          )}
          {(project.building?.buildings ?? []).length > 0 && (
            <select className="chip" value="" title="Floor earth bar on every level and the earth cable bar to bar up the riser; every sheet of it (missing ones are added)" onChange={(e) => { const b = project.building!.buildings.find((x) => x.id === e.target.value); if (b) save(addEarthRiserSheet(set, project, b.id).set); }}>
              <option value="">Add earthing riser diagram…</option>
              {project.building!.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          {(project.building?.buildings ?? []).length > 0 && (
            <select className="chip" value="" title="One sheet per floor (or typical floor group): each SMDB / DB earth bar to the floor earth bar with its CPC size" onChange={(e) => { const b = project.building!.buildings.find((x) => x.id === e.target.value); if (b) save(addEarthRiserSheet(set, project, b.id, 'earthFloor').set); }}>
              <option value="">Add floor earthing sheets…</option>
              {project.building!.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          )}
          <button className="chip" disabled={earthingComplete} title="The earthing schematic from Design → Earth pits" onClick={() => save(addEarthingSheet(set, project).set)}>Add earthing schematic</button>
          </>)}
          {!none && <span className="m">Tick sheets to work on just those — the bar above shows what Set, Next revision and Issue will change.</span>}
        </div>
      </>)}

      {tab === 'layout' && (<>
        <section className="card">
          <h4>Make the sheets automatically</h4>
          <div className="ds-tools">
            <button className="chip" onClick={() => replaceSet(withEarthing(sheetsByCount(project, perSheet, set.prefix), project))}>Split by panels</button>
            <label className="row">max <input className="bi-text" style={{ width: 44 }} inputMode="numeric" value={perSheet} onChange={(e) => setPerSheet(Math.max(1, Number(e.target.value) || 1))} /> panels per sheet</label>
            <span className="sp" style={{ flex: 'none', width: 12 }} />
            <button className="chip" onClick={() => replaceSet(autoSheets(project, 'perMdb', dbSheets, set.prefix))}>One sheet per MDB</button>
            <button className="chip" onClick={() => replaceSet(autoSheets(project, 'perSmdb', dbSheets, set.prefix))}>Overview + one per SMDB</button>
            <button className="chip" disabled={!mvRingOn(project)} title={mvRingOn(project) ? 'An MV overview (ring, substations, RMUs, transformers, with their schedules), then each substation with everything its main boards feed' : 'Name the substations or RMUs of the main boards first (Panels → Transformers)'} onClick={() => replaceSet(autoSheets(project, 'perSubstation', dbSheets, set.prefix))}>One sheet per substation</button>
            <label className="row"><input type="checkbox" checked={dbSheets} onChange={(e) => setDbSheets(e.target.checked)} /> Also a circuit diagram for every DB</label>
          </div>
          <p className="m">The size of each sheet is chosen from what's drawn (the smallest of A4 → A1 that stays readable). DBs show as a box with their circuit count and kW. Feeders to a panel on another sheet end in “to X — sheet N”.</p>
        </section>
        <section className="card">
          <h4>Drawing style</h4>
          <div className="ds-tools">
            <label className="row" title="Cable text on the drawing sheets. Reference numbers keep a large SLD readable: each cable shows its size and a number; the CABLE SCHEDULE on every sheet gives the full description.">Cable text
              <select className="chip" value={d.cableLabels ?? 'auto'} onChange={(e) => onChange({ ...project, drawing: { ...d, cableLabels: e.target.value === 'auto' ? undefined : e.target.value as 'ref' | 'full' } })}>
                <option value="auto">Auto — reference numbers when the sheet is crowded</option>
                <option value="ref">Always reference numbers + cable schedule</option>
                <option value="full">Always full cable description</option>
              </select>
            </label>
            <label className="row"><input type="checkbox" checked={d.abbreviations !== false} onChange={(e) => onChange({ ...project, drawing: { ...d, abbreviations: e.target.checked ? undefined : false } })} /> Abbreviations table</label>
            <label className="row"><input type="checkbox" checked={d.incomerDetails !== false} onChange={(e) => onChange({ ...project, drawing: { ...d, incomerDetails: e.target.checked ? undefined : false } })} /> Incomer details on the main panels</label>
            <label className="row"><input type="checkbox" checked={!!set.register} onChange={(e) => save({ ...set, register: e.target.checked })} /> Drawing register as the first page of the set</label>
          </div>
        </section>
        <section className="card">
          <h4>Values printed on the sheets</h4>
          <div className="ds-tools">
            {LAYER_LABELS.map(([k, label]) => {
              const tags = set.tags ?? SHEET_LAYERS;
              return <label key={k} className="row"><input type="checkbox" checked={!!tags[k]} onChange={(e) => save({ ...set, tags: { ...tags, [k]: e.target.checked } })} /> {label}</label>;
            })}
          </div>
          <p className="m">Failures print in red (e.g. breaker Icu below the fault level).</p>
        </section>
      </>)}

      {tab === 'titleblock' && (
        <div className="dr-top">
          <section className="card">
            <h4>Title block — same on every sheet</h4>
            <div className="form-kv">
              <label>Company / consultant{txt(d.company, (v) => onChange({ ...project, drawing: { ...d, company: v || undefined } }), info.consultant)}</label>
              <label>Project{txt(project.name, (v) => v && onChange({ ...project, name: v }))}</label>
              <label>Owner / client{txt(info.owner, (v) => setInfo('owner', v))}</label>
              <label>Consultant{txt(info.consultant, (v) => setInfo('consultant', v))}</label>
              <label>Contractor{txt(info.contractor, (v) => setInfo('contractor', v))}</label>
              <label>Plot no.{txt(info.plotNo, (v) => setInfo('plotNo', v))}</label>
              <label>Area / location{txt(info.area, (v) => setInfo('area', v))}</label>
              <label>Discipline{txt(pp.discipline, (v) => setParam('discipline', v), 'ELECTRICAL')}</label>
              <label>Designed by{txt(pp.designedBy, (v) => setParam('designedBy', v))}</label>
              <label>Drawn by{txt(pp.drawnBy ?? d.drawnBy, (v) => setPerson('drawnBy', v))}</label>
              <label>Checked by{txt(pp.checkedBy ?? d.checkedBy, (v) => setPerson('checkedBy', v))}</label>
              <label>Approved by{txt(pp.approvedBy ?? d.approvedBy, (v) => setPerson('approvedBy', v))}</label>
              <label>Submission date{txt(pp.submissionDate, (v) => setParam('submissionDate', v), 'e.g. 15 Oct 2026')}</label>
              <label>Authority ref.{txt(pp.authorityRef, (v) => setParam('authorityRef', v), 'Authority / municipality reference')}</label>
            </div>
            <div className="dr-line">
              <span>Project revision: <b>{rev ? `${rev.id} — ${fmtDate(rev.date)}` : 'not issued'}</b> <button className="linkish" onClick={() => onOpen('revisions')}>Revisions…</button></span>
              <label className="row">Title block
                <select className="chip" value={d.titleTemplateId ?? ''} onChange={(e) => onChange({ ...project, drawing: { ...d, titleTemplateId: e.target.value || undefined } })}>
                  <option value="">Standard</option>
                  {[...(project.titleTemplates ?? []), ...loadTemplateLibrary().filter((t) => !(project.titleTemplates ?? []).some((x) => x.id === t.id))].map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <button className="linkish" onClick={() => onOpen('titleblock')}>Design…</button>
              </label>
            </div>
            <div className="dr-line">
              {TEMPLATE_KINDS.map(([kind, label]) => (
                <label key={kind} className="row">{label}
                  <select className="chip" value={d.titleTemplateByKind?.[kind] ?? ''} onChange={(e) => { const by = { ...(d.titleTemplateByKind ?? {}) }; if (e.target.value) by[kind] = e.target.value; else delete by[kind]; onChange({ ...project, drawing: { ...d, titleTemplateByKind: Object.keys(by).length ? by : undefined } }); }}>
                    <option value="">Same</option>
                    <option value={STANDARD_BLOCK}>Standard</option>
                    {[...(project.titleTemplates ?? []), ...loadTemplateLibrary().filter((t) => !(project.titleTemplates ?? []).some((x) => x.id === t.id))].map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </section>
          <section className="card">
            <h4>Numbering</h4>
            <div className="form-kv">
              <label>Prefix{txt(set.prefix, (v) => setNumbering({ prefix: v || 'E-SLD-' }), 'E-SLD-')}</label>
              <label>First number<input className="bi-text" inputMode="numeric" defaultValue={set.start ?? 1} key={`s${set.start}`} onBlur={(e) => { const n = Math.max(0, Math.round(Number(e.target.value))); if (Number.isFinite(n) && n !== (set.start ?? 1)) setNumbering({ start: n }); }} /></label>
              <label>Digits<select value={set.digits ?? 3} onChange={(e) => setNumbering({ digits: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} ({'0'.repeat(n - 1)}1)</option>)}</select></label>
              <label>Suffix{txt(set.suffix, (v) => setNumbering({ suffix: v || undefined }), 'e.g. -EL')}</label>
              <label>Riser prefix{txt(set.riserPrefix, (v) => setNumbering({ riserPrefix: v || undefined }), 'E-RSR-')}</label>
              <label>Earthing prefix{txt(set.earthPrefix, (v) => setNumbering({ earthPrefix: v || undefined }), 'E-ERT-')}</label>
              <label title="Load schedule sheets of the main, sub-main and emergency boards">Load schedule prefix{txt(set.schedulePrefix, (v) => setNumbering({ schedulePrefix: v || undefined }), 'E-SCH-')}</label>
              <label title="Board sheets: Design ▸ SLD ▸ Board ▸ Export sheets, one per board">Board sheet prefix{txt(set.dbPrefix, (v) => setNumbering({ dbPrefix: v || undefined }), 'E-DB-')}</label>
            </div>
            <p className="m">Example: <b>{sheetNumber(set, 0)}</b>, {sheetNumber(set, 1)} …</p>
            <label className="row"><input type="checkbox" checked={!!set.manualNumbers} onChange={(e) => save({ ...set, manualNumbers: e.target.checked || undefined })} /> Type numbers by hand (keep them when sheets move)</label>
            <div className="dr-line">
              <button className="chip" onClick={() => { save(renumber(set, true)); onStatus('Sheets renumbered in order'); }} disabled={none}>Renumber all in order</button>
              <label className="row">Default status
                <select className="chip" value={set.status ?? ''} onChange={(e) => save({ ...set, status: e.target.value || undefined })}>
                  <option value="">—</option>{SHEET_STATUSES.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
            </div>
            <p className="m">In a custom title block use {'{SheetNo}'}, {'{SheetTitle}'}, {'{SheetIndex}'} of {'{SheetCount}'}, {'{Status}'}, {'{Rev}'}, {'{RevDate}'}, {'{DrawnBy}'}, {'{CheckedBy}'}, {'{ApprovedBy}'}, {'{Scale}'}.</p>
          </section>
          <section className="card">
            <h4>Sheet furniture — every sheet of the set</h4>
            <div className="form-kv">
              <FurnitureFields value={set.furniture ?? {}} onChange={(f) => save({ ...set, furniture: Object.keys(f).length ? f : undefined })} />
            </div>
            <p className="m">What prints around the drawing: zone references in the margin, centring marks, the legend column's text height, where the notes go, and the smallest text a drawing may print at before its sheet counts as crowded. Left as they are, the sheets print as before. A sheet can choose otherwise in its own settings.</p>
          </section>
        </div>
      )}

      {tab === 'issues' && (<>
        <div className="ds-tools">
          <button className="chip primary" disabled={none} onClick={() => setIssuing(true)}>Issue {chosen.length ? `${chosen.length} selected sheet(s)` : 'all sheets'}…</button>
          <span className="m">Pick sheets in the Sheets tab to issue only those. Issuing moves each sheet to its next revision, records it in the sheet's revision table and makes a transmittal.</span>
        </div>
        <section className="card dr-issues">
          <h4>Transmittals</h4>
          {(set.issues ?? []).length === 0 ? <p className="m">Nothing issued yet.</p> : (
            <table className="ds-table">
              <thead><tr><th>Issue</th><th>Date</th><th>Purpose</th><th>Description</th><th>To</th><th>Sheets</th><th /></tr></thead>
              <tbody>
                {[...(set.issues ?? [])].reverse().map((x) => (
                  <tr key={x.id}>
                    <td><b>{x.id}</b></td><td>{fmtDate(x.date)}</td><td><span className="dr-dot" style={{ background: statusColor(x.purpose) }} />{x.purpose}</td><td>{x.description}</td><td>{x.to}</td>
                    <td title={x.sheets.map((s) => `${s.number} Rev ${s.rev}`).join('\n')}>{x.sheets.length}</td>
                    <td className="acts"><button className="chip" onClick={() => transmittalPdf(x)}>Transmittal PDF</button><button className="chip" onClick={() => transmittalExcel(x)}>Excel</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section className="card dr-issues">
          <h4>Revision history by sheet</h4>
          <table className="ds-table">
            <thead><tr><th>Drawing no.</th><th>Title</th><th>Revisions</th></tr></thead>
            <tbody>
              {scoped.map((s) => (
                <tr key={s.id}><td><b>{s.number}</b></td><td>{s.title}</td>
                  <td>{(s.history ?? []).length ? s.history!.map((h) => <div key={`${h.rev}${h.date}`}><b>{h.rev}</b> · {fmtDate(h.date)} · {h.description}{h.issueId ? <span className="m"> ({h.issueId})</span> : null}</div>) : <span className="m">not issued</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </>)}

      {editSheet && (
        <SheetPanel key={editSheet.id} sheet={editSheet} set={set} project={project} boards={boards} rev={rev}
          onPatch={(patch) => setSheet(editSheet.id, patch)} onClose={() => setEditing(null)} onRemove={() => remove(editSheet.id)} onPreview={() => preview1(editSheet)} busy={busy === editSheet.id} />
      )}

      {issuing && <IssueDialog sheets={targets} projectRev={rev?.id} onClose={() => setIssuing(false)} onIssue={async (o, pdf) => {
        const r = issueSheets(set, targets.map((s) => s.id), o, rev?.id, (s) => sheetHash(project, set, s), (s) => sheetItems(project, set, s), (s) => drawnArrangement(project, set, s), project.drawing?.incomerDetails === false);
        save(r.set);
        setIssuing(false);
        setSelected(new Set());
        onStatus(`Issued ${r.issue.id}: ${r.issue.sheets.length} sheet(s) — ${o.purpose}`);
        if (pdf) {
          await transmittalPdf(r.issue);
          await run1('set', () => exportDrawingSet({ ...project, drawingSet: r.set }, r.set, run, false, onStatus, r.issue.sheets.map((s) => s.id), true, issueValues(project, r.issue.sheets)));
        }
      }} />}

      {preview && (
        <Modal onClose={() => setPreview(null)} className="modal ds-preview">
          <h3>{preview.no} — {preview.size}{preview.fits === false && <span className="warn"> · crowded even on A1: split this sheet</span>}</h3>
          <SheetPreview html={preview.html} size={preview.size} />
          <div className="modal-actions"><span className="sp" /><button className="chip" onClick={() => setPreview(null)}>Close</button></div>
        </Modal>
      )}
    </Page>
  );
}

/** Side panel: everything about one sheet — panels on it, size, title
 * block values and its revision history. */
function SheetPanel({ sheet: s, set, project, boards, rev, onPatch, onClose, onRemove, onPreview, busy }: {
  sheet: DrawingSheet; set: DrawingSet; project: Project; boards: ReturnType<typeof boardsInSupplyOrder>; rev?: { id: string; date: string };
  onPatch: (p: Partial<DrawingSheet>) => void; onClose: () => void; onRemove: () => void; onPreview: () => void; busy: boolean;
}) {
  const d = project.drawing ?? {};
  const pp = project.params ?? {};
  const field = (label: string, k: keyof DrawingSheet, placeholder = '', list?: string) => (
    <label>{label}
      <input className="bi-text" list={list} defaultValue={String(s[k] ?? '')} key={`${k}${String(s[k] ?? '')}`} placeholder={placeholder}
        onBlur={(e) => e.target.value.trim() !== String(s[k] ?? '') && onPatch({ [k]: e.target.value.trim() || undefined } as Partial<DrawingSheet>)} />
    </label>
  );
  const depth = (id: string) => { let n = 0, x = project.boards.find((b) => b.id === id); while (x?.upstreamId && n < 20) { n++; x = project.boards.find((b) => b.id === x!.upstreamId); } return n; };
  return (
    <div className="dw-panel-backdrop" onClick={onClose}>
      <aside className="dw-panel" onClick={(e) => e.stopPropagation()} aria-label={`Sheet ${s.number}`}>
        <div className="dw-panel-head">
          <span className="dr-dot" style={{ background: statusColor(s.status || set.status) }} />
          <h3>{s.number}</h3>
          <span className="sp" />
          <button className="icon-btn" title="Close" onClick={onClose} aria-label="Close"><X size={14} aria-hidden /></button>
        </div>
        <div className="dw-panel-body">
          <div className="form-kv">
            {set.manualNumbers && field('Drawing no.', 'number')}
            <label>Title<input className="bi-text" defaultValue={s.title} key={`t${s.title}`} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.title && onPatch({ title: e.target.value.trim() })} /></label>
            <label>Size<select value={s.size} onChange={(e) => onPatch({ size: e.target.value as DrawingSheet['size'] })}><option value="auto">Auto (A3, larger only if needed)</option>{PAPERS.map((z) => <option key={z.size} value={z.size}>{z.label}</option>)}</select></label>
            {field('Status', 'status', set.status ?? '—', 'dw-status')}
            {field('Revision', 'rev', sheetRev(s, rev?.id) || '—')}
            {field('Date', 'date', rev?.date ?? '')}
            {field('Drawn by', 'drawnBy', pp.drawnBy ?? d.drawnBy ?? '')}
            {field('Checked by', 'checkedBy', pp.checkedBy ?? d.checkedBy ?? '')}
            {field('Approved by', 'approvedBy', pp.approvedBy ?? d.approvedBy ?? '')}
            {field('Scale', 'scale', 'NTS')}
            {field('Remarks (register only)', 'remarks')}
          </div>
          <datalist id="dw-status">{SHEET_STATUSES.map((x) => <option key={x} value={x} />)}</datalist>
          <p className="m">Blank fields use the project's value (shown in grey).</p>

          <h4>Panels on this sheet</h4>
          {s.kind === 'board' ? <p>{s.boards[0]} <span className="m">— circuit diagram of this DB{s.schedule ? ' with its load schedule' : ''}</span></p> : isSubstationSheet(s) ? <p className="m">Every transformer and main board of the project</p> : s.kind === 'schedule' ? <p>{s.boards[0]} <span className="m">— load schedule of this panel</span></p> : s.kind === 'legend' ? <p className="m">The set's legend, abbreviations and notes</p> : isMvView(s) ? <p className="m">The MV overview holds no panels: it draws the ring, substations, RMUs and transformers, each main board as its name with the sheet it is drawn on, and the RMU and transformer schedules under them.</p> : (<>
            <p className="m">Panels not ticked are drawn on their own sheet; feeders to them end in “to … — sheet N”.</p>
            <div className="ds-pick">
              {boards.map((b) => {
                const on = s.boards.includes(b.id);
                const other = !on && set.sheets.find((x) => x.id !== s.id && x.kind === 'system' && x.boards.includes(b.id));
                return (
                  <label key={b.id} className="row" style={{ paddingLeft: depth(b.id) * 14 }}>
                    <input type="checkbox" checked={on} onChange={() => onPatch({ boards: on ? s.boards.filter((y) => y !== b.id) : boards.filter((y) => y.id === b.id || s.boards.includes(y.id)).map((y) => y.id) })} />
                    {b.id} <span className="m">{b.kind}{other ? ` · on ${other.number}` : ''}</span>
                  </label>
                );
              })}
            </div>
          </>)}

          <h4>Revision history</h4>
          {(s.history ?? []).length ? (
            <table className="ds-table"><thead><tr><th>Rev</th><th>Date</th><th>Description</th></tr></thead>
              <tbody>{[...s.history!].reverse().map((h) => <tr key={`${h.rev}${h.date}`}><td><b>{h.rev}</b></td><td>{fmtDate(h.date)}</td><td>{h.description}{h.issueId ? <span className="m"> ({h.issueId})</span> : null}</td></tr>)}</tbody>
            </table>
          ) : <p className="m">Not issued yet — the title block shows the project's revisions.</p>}
        </div>
        <div className="dw-panel-foot">
          <button className="chip danger" onClick={async () => (await ask(`Remove ${s.number}?`)) && onRemove()}>Remove sheet</button>
          <span className="sp" />
          <button className="chip" disabled={!drawable(s) || busy} onClick={onPreview}>{busy ? '…' : 'Preview'}</button>
          <button className="chip primary" onClick={onClose}>Done</button>
        </div>
      </aside>
    </div>
  );
}

/** Issue the chosen sheets: date, purpose (becomes their status), what
 * changed, to whom; optionally move each to its next revision. */
