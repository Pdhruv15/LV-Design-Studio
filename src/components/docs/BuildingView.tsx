import { useEffect, useMemo, useRef, useState } from 'react';
import { ask } from '../ConfirmDialog';
import MenuButton from '../MenuButton';
import type { BuildingInfo, BuildingLevel, Project, ProjectBuilding } from '../../types';
import { buildingCount, buildingInfoOf, dbChecks, roomsFromTable, roomTypesOf, summarizeBuilding, surplusDbs } from '../../calc/building';
import { buildingTypesOf, newBuildingOfType, ownBuildingTypes, partShown, withRoomTypesFor, type BuildingType } from '../../calc/buildingTypes';
import { roomDensities } from '../../calc/buildingDesign';
import { catalog } from '../../database/catalog';
import { Page, Modal } from '../ui';
import { buildingSummaryHtml, buildingSummaryWorkbook } from '../../docs/buildingSummary';
import { workbookBytes } from '../../docs/formWorkbook';
import { safeFileName, saveBinary, savePdf } from '../../util/files';
import { GenerateDialog, LevelUnitsDialog, ServicesDialog } from './BuildingDesignPanels';
import { ReuseDialog, SavePresetDialog } from './BuildingReuse';
import BuildingChecksTab, { unsetTypes } from './BuildingChecksTab';
import BuildingLevelsTab from './BuildingLevelsTab';
import BuildingRoomsTab from './BuildingRoomsTab';
import BuildingRoomTypesTab from './BuildingRoomTypesTab';
import BuildingSiteTab, { siteTotals } from './BuildingSiteTab';
import BuildingTypeDialog from './BuildingTypeDialog';
import BuildingUnitsTab from './BuildingUnitsTab';
import { txt } from '../../util/format';

type Tab = 'site' | 'levels' | 'rooms' | 'units' | 'types' | 'checks';

/** Architectural information: buildings, levels (typical floors), rooms and
 * room types — entered once, used by space planning, the busbar riser, the
 * DEWA forms and the check of each DB against the rooms it serves. The type of
 * a building sets its starting levels and which tabs it needs. */
export default function BuildingView({ project, onChange, onStatus, onOpen }: { project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; onOpen?: (view: 'load-assessment') => void }) {
  const info = buildingInfoOf(project);
  const set = (next: BuildingInfo) => onChange({ ...project, building: next });
  const [sel, setSel] = useState(info.buildings[0]?.id ?? '');
  const b = info.buildings.find((x) => x.id === sel) ?? info.buildings[0];
  const [tab, setTab] = useState<Tab>(() => (siteTotals(info).buildings > 1 ? 'site' : 'levels'));
  const [levelFilter, setLevelFilter] = useState('');
  const [paste, setPaste] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'generate' | 'services' | 'reuse' | 'save-preset' | 'new-type' | null>(null);
  const [unitsFor, setUnitsFor] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ types: BuildingType[]; over: BuildingType[] }>(); // your own types after one was added here, until the database is read again
  const own = saved && saved.over === catalog().buildingTypes ? saved.types : ownBuildingTypes();
  const types = buildingTypesOf(own);
  const [newTypeFor, setNewTypeFor] = useState<string>(); // the level a new type is made for; none: the building
  const page = useRef<HTMLDivElement>(null);
  const [toGross, setToGross] = useState(0);
  useEffect(() => { if (toGross) page.current?.querySelector<HTMLInputElement>('.bi-gross input')?.focus(); }, [toGross]);
  const exportSummary = async (kind: 'pdf' | 'xlsx') => {
    const ids = info.buildings.map((x) => x.id);
    const m = kind === 'pdf'
      ? await savePdf(`${safeFileName(project.name)} - building summary.pdf`, buildingSummaryHtml(project, ids), { pageSize: 'A4', cssPages: true }, { output: 'buildingSummary', project })
      : await saveBinary(`${safeFileName(project.name)} - building summary.xlsx`, await workbookBytes(buildingSummaryWorkbook(project, ids)), 'Excel', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'buildingSummary', project });
    if (m) onStatus(m);
  };
  const sum = useMemo(() => (b ? summarizeBuilding(info, b) : undefined), [info, b]);
  const checks = useMemo(() => (b ? dbChecks(project).filter((c) => c.rooms.some((x) => x.room.buildingId === b.id)) : []), [project, b]);
  const densities = useMemo(() => (b ? roomDensities(project, b.id) : []), [project, b]);
  const toCheck = checks.filter((c) => c.status !== 'ok').length + densities.filter((r) => r.status === 'warn').length + unsetTypes(info).length + (b && surplusDbs(project, b).length ? 1 : 0);
  const site = useMemo(() => siteTotals(info), [info]);
  const many = site.buildings > 1;

  const setBuilding = (id: string, patch: Partial<ProjectBuilding>) => set({ ...info, buildings: info.buildings.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const setB = (patch: Partial<ProjectBuilding>) => { if (b) setBuilding(b.id, patch); };
  const setLevel = (id: string, patch: Partial<BuildingLevel>) => b && setB({ levels: b.levels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const show = (id: string) => { setSel(id); setLevelFilter(''); setTab((t) => (t === 'site' ? 'levels' : t)); };

  const addBuilding = (t: BuildingType) => {
    let n = info.buildings.length + 1;
    while (info.buildings.some((x) => x.id === `BLD${n}`)) n++;
    const nb = newBuildingOfType(`BLD${n}`, info.buildings.length ? `Building ${n}` : project.name, t);
    set(withRoomTypesFor({ ...info, buildings: [...info.buildings, nb] }, t));
    show(nb.id);
    setTab('levels');
  };
  /** The type of a building (the one on screen, or a row of the Site tab). Its data stays; an empty building may take the levels of the type. */
  const chooseType = async (t: BuildingType, id = sel) => {
    const b = info.buildings.find((x) => x.id === id) ?? info.buildings[0];
    if (!b) return;
    const empty = !info.rooms.some((r) => r.buildingId === b.id) && !b.levels.some((l) => l.units?.length || l.grossM2 || l.typeId);
    const fresh = newBuildingOfType(b.id, b.name, t);
    const levels = empty && (!b.levels.length || await ask(`Start with the levels of ${t.label}?\n\n${fresh.levels.map((l) => `${l.name}${l.count ? ` × ${l.count}` : ''}`).join(', ')}`)) ? fresh.levels : b.levels;
    set(withRoomTypesFor({ ...info, buildings: info.buildings.map((x) => (x.id === b.id ? { ...x, typeId: t.id, use: t.label, levels } : x)) }, t));
  };
  /** The type of one level in a mixed-use building; none: the building's. */
  const setLevelType = (levelId: string, t?: BuildingType) => {
    if (!b) return;
    const levels = b.levels.map((l) => { if (l.id !== levelId) return l; const { typeId: _t, use: _u, ...rest } = l; return t ? { ...rest, typeId: t.id, use: t.label } : rest; });
    const next = { ...info, buildings: info.buildings.map((x) => (x.id === b.id ? { ...x, levels, levelTypes: true } : x)) };
    set(t ? withRoomTypesFor(next, t) : next);
  };
  const closeNewType = () => { setDialog(null); setNewTypeFor(undefined); };
  const deleteBuilding = async () => {
    if (!b || !(await ask(`Delete ${b.name} and its ${info.rooms.filter((r) => r.buildingId === b.id).length} rooms?`))) return;
    set({ ...info, buildings: info.buildings.filter((x) => x.id !== b.id), rooms: info.rooms.filter((r) => r.buildingId !== b.id) });
    show('');
  };
  function importRooms() {
    if (!b || !paste) return;
    const r = roomsFromTable(info, b.id, paste);
    if (!r.added) { onStatus('No rooms found — columns: Level, Room, Type, Area (m²), Count, DB'); return; }
    set(r.info);
    setPaste(null);
    onStatus(`Added ${r.added} rooms${r.newLevels.length ? `, new levels: ${r.newLevels.join(', ')}` : ''}${r.newTypes.length ? ` — new room types (set their W/m²): ${r.newTypes.join(', ')}` : ''}`);
    setTab(r.newTypes.length ? 'types' : 'rooms');
  }

  const typeItems = (close: () => void) => <>
    <div className="mp-h">Building type</div>
    {types.map((t) => <button key={t.id} onClick={() => { close(); addBuilding(t); }}>{t.label}</button>)}
    <hr /><button onClick={() => { close(); setDialog('new-type'); }}>+ New type…</button>
  </>;
  const units = !!b && partShown(b, 'units', own);
  const type = types.find((t) => t.id === b?.typeId);
  /** The type that gives the flats tab its name: a level's, when the building's own has no flats. */
  const unitsType = type?.parts.includes('units') ? type : types.find((t) => t.parts.includes('units') && b?.levels.some((l) => l.typeId === t.id)) ?? type;
  const rooms = info.rooms.filter((r) => r.buildingId === b?.id).length;
  const tabs: { key: Tab; label: string; note?: string }[] = [
    ...(many ? [{ key: 'site' as const, label: 'Site', note: String(site.buildings) }] : []),
    { key: 'levels', label: 'Building and levels' },
    { key: 'rooms', label: 'Rooms', note: rooms ? String(rooms) : undefined },
    ...(units ? [{ key: 'units' as const, label: unitsType?.unitsLabel ?? 'Flats', note: info.unitTypes?.length ? `${info.unitTypes.length} type${info.unitTypes.length > 1 ? 's' : ''}` : undefined }] : []),
    { key: 'types', label: 'Room types' },
    { key: 'checks', label: 'Checks' }
  ];
  const at = tabs.some((t) => t.key === tab) ? tab : 'levels';
  const onSite = at === 'site';
  /** An action on one building: from the Site tab it asks which. */
  const forBuilding = (label: string, title: string, what: 'services' | 'generate', primary?: boolean) => (onSite && info.buildings.length > 1
    ? <MenuButton label={label} title={title} align="right">{(close) => info.buildings.map((x) => <button key={x.id} onClick={() => { close(); setSel(x.id); setLevelFilter(''); setDialog(what); }}>{x.name}</button>)}</MenuButton>
    : <button className={primary ? 'chip primary' : 'chip'} onClick={() => setDialog(what)} title={title}>{label}</button>);

  return (
    <Page
      title="Building information"
      info="The architectural data, entered once: buildings, levels (typical floors counted as many times as they repeat), rooms with their type and area, and the DB serving them. Used by Space planning, the busbar riser, the authority forms (built-up area) and the check of each DB against its rooms."
      head={b && <>
        <MenuButton label={<b>{onSite ? 'All buildings' : b.name}</b>} title="Choose, keep or delete a building">{(close) => <>
          {many && <button aria-current={onSite || undefined} onClick={() => { close(); setTab('site'); }}>{onSite ? <b>All buildings</b> : 'All buildings'}</button>}
          {info.buildings.map((x) => { const on = !onSite && x.id === b.id, name = `${x.name}${buildingCount(x) > 1 ? ` × ${buildingCount(x)}` : ''}`; return <button key={x.id} aria-current={on || undefined} onClick={() => { close(); show(x.id); }}>{on ? <b>{name}</b> : name}</button>; })}
          {!onSite && <><hr />
          <button title="Keep this building's levels, flats, rooms and room types for the next project" onClick={() => { close(); setDialog('save-preset'); }}>Save as preset…</button>
          <button className="bad" onClick={() => { close(); void deleteBuilding(); }}>Delete this building…</button></>}
        </>}</MenuButton>
        <MenuButton label="+ Building">{typeItems}</MenuButton>
      </>}
      actions={b && <>
        <MenuButton label="Import" align="right">{(close) => <>
          <button title="Paste the architect's area schedule from Excel" onClick={() => { close(); setPaste(''); }}>Paste rooms from Excel…</button>
          <button title="Start from one of your building presets, or copy buildings from a past project" onClick={() => { close(); setDialog('reuse'); }}>From preset / past project…</button>
        </>}</MenuButton>
        <MenuButton label="Export" align="right">{(close) => <>
          <button onClick={() => { close(); void exportSummary('pdf'); }}>Summary PDF</button>
          <button onClick={() => { close(); void exportSummary('xlsx'); }}>Summary Excel</button>
        </>}</MenuButton>
        {forBuilding('Common services…', 'Lifts, pumps, fans, façade lighting, EV chargers…', 'services')}
        {forBuilding('Generate DBs…', 'DBs and load schedules from the rooms and flats', 'generate', true)}
      </>}
    >
      {!b || !sum ? (
        <div className="card"><p>No building yet. Choose the type of building to start with its usual levels, or start from a preset or a past project.</p><div className="bi-actions" style={{ marginTop: 0 }}>{types.map((t) => <button key={t.id} className="chip" onClick={() => addBuilding(t)}>{t.label}</button>)}<button className="chip" onClick={() => setDialog('new-type')}>+ New type…</button><button className="chip" onClick={() => setDialog('reuse')}>From preset / past project…</button></div></div>
      ) : (
        <div ref={page} className="bi-page">
          {onSite ? <div className="la-kpis strip">
            <div><span>Buildings</span><b>{site.buildings}</b></div>
            <div><span>Entered</span><b>{info.buildings.length}</b></div>
            <div><span>GFA</span><b>{site.gfaM2 ? `${txt.size(site.gfaM2)} m²` : '—'}</b></div>
            <div><span>Rooms and flats</span><b>{txt.size(site.roomsM2)} m²</b></div>
            <div><span>Connected load</span><b>{txt.power(site.connectedKw)} kW</b></div>
            <div><span>Demand, no diversity</span><b>{txt.power(site.demandKw)} kW</b></div>
          </div> : <div className="la-kpis strip">
            <div><span>Floors</span><b>{sum.description || '—'}{buildingCount(b) > 1 && <span className="bi-qty"> one of {buildingCount(b)}</span>}</b></div>
            {sum.gfaM2 ? <div><span>GFA</span><b>{txt.size(sum.gfaM2)} m²</b></div>
              : <button className="bi-miss" onClick={() => { setTab('levels'); setToGross((n) => n + 1); }}><span>GFA</span><b>Enter area per floor</b></button>}
            <div><span>Height</span><b>{txt.fixed(sum.heightM, 1)} m</b></div>
            <div><span>{units ? 'Rooms and flats' : 'Rooms'}</span><b>{txt.size(sum.roomsM2)} m²</b></div>
            <div><span>Connected load</span><b>{txt.power(sum.connectedKw)} kW</b></div>
            <div title={sum.gfaM2 ? `${txt.fixed((sum.demandKw * 1000) / sum.gfaM2, 1)} W/m² of GFA` : undefined}><span>Demand</span><b>{txt.power(sum.demandKw)} kW</b></div>
          </div>}
          <div className="lg-tabs la-tabs" role="tablist">
            {tabs.map((t, i) => <button key={t.key} className={`lg-tab${at === t.key ? ' on' : ''}`} role="tab" aria-selected={at === t.key} onClick={() => setTab(t.key)}><span className="la-n">{i + 1}</span>{t.label}{t.note && <span className="m">{t.note}</span>}{t.key === 'checks' && toCheck > 0 && <span className="chip-lite warn">{toCheck} to check</span>}</button>)}
          </div>
          {onSite && <BuildingSiteTab site={site} types={types} onBuilding={setBuilding} onType={(id, t) => void chooseType(t, id)} onNewType={(id) => { setSel(id); setDialog('new-type'); }} onShow={show} />}
          {at === 'levels' && <BuildingLevelsTab project={project} info={info} b={b} sum={sum} types={types} own={own} onChange={onChange} onInfo={set} onBuilding={setB} onType={(t) => void chooseType(t)} onLevelType={setLevelType} onNewType={(levelId) => { setNewTypeFor(levelId); setDialog('new-type'); }} onUnits={setUnitsFor} onRooms={(id) => { setLevelFilter(id); setTab('rooms'); }} onStatus={onStatus} />}
          {at === 'rooms' && <BuildingRoomsTab project={project} info={info} b={b} own={own} level={b.levels.some((l) => l.id === levelFilter) ? levelFilter : ''} equipment={partShown(b, 'equipment', own, info.rooms)} onLevel={setLevelFilter} onInfo={set} onPaste={() => setPaste('')} />}
          {at === 'units' && <BuildingUnitsTab info={info} b={b} onInfo={set} onStatus={onStatus} />}
          {at === 'types' && <BuildingRoomTypesTab project={project} info={info} onInfo={set} onStatus={onStatus} />}
          {at === 'checks' && <BuildingChecksTab project={project} info={info} b={b} checks={checks} rooms={densities} laTypeId={type?.laTypeId} onChange={onChange} onStatus={onStatus} onOpen={onOpen && (() => onOpen('load-assessment'))} />}
        </div>
      )}

      {dialog === 'new-type' && <BuildingTypeDialog types={types} own={own} roomTypes={roomTypesOf(info)} building={b} usedRoomTypes={[...new Set(info.rooms.filter((r) => r.buildingId === b?.id).map((r) => r.type))]} onClose={closeNewType} onSaved={(t, next, m) => { setSaved({ types: next, over: catalog().buildingTypes }); closeNewType(); onStatus(m); if (b && newTypeFor) setLevelType(newTypeFor, t); else if (b) void chooseType(t); else addBuilding(t); }} />}
      {dialog === 'generate' && b && <GenerateDialog project={project} b={b} onClose={() => setDialog(null)} onDone={(p, m) => { onChange(p); onStatus(m); setDialog(null); }} />}
      {dialog === 'services' && b && <ServicesDialog project={project} b={b} onClose={() => setDialog(null)} onDone={(p, m) => { onChange(p); onStatus(m); setDialog(null); }} />}
      {dialog === 'save-preset' && b && <SavePresetDialog info={info} b={b} onClose={() => setDialog(null)} onStatus={onStatus} />}
      {dialog === 'reuse' && <ReuseDialog project={project} onClose={() => setDialog(null)} onStatus={onStatus} onAdd={(next, ids, m) => { set(next); show(ids[0] ?? sel); setDialog(null); onStatus(m); }} />}
      {unitsFor && b && <LevelUnitsDialog info={info} b={b} levelId={unitsFor} onClose={() => setUnitsFor(null)} onSave={(u) => { setLevel(unitsFor, { units: u.length ? u : undefined }); setUnitsFor(null); }} />}
      {paste !== null && (
        <Modal onClose={() => setPaste(null)} className="modal" style={{ maxWidth: 680 }}>
          <h3>Paste rooms into {b?.name}</h3>
          <p className="m">Copy the area schedule from Excel with these columns, in this order: <b>Level · Room · Type · Area (m²) · Count · DB · Equipment (kW) · Equipment demand factor</b> (the last four are optional). A header row is skipped. New levels and room types are added.</p>
          <textarea className="bi-paste" autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Typical floors\t2BR apartment\tApartment\t120\t6\tDB-TYP\nGround\tLobby\tLobby / corridor\t350\t\tSMDB-GF'} />
          <div className="modal-actions">
            <span className="sp" />
            <button className="chip" onClick={() => setPaste(null)}>Cancel</button>
            <button className="chip primary" disabled={!paste.trim()} onClick={importRooms}>Add rooms</button>
          </div>
        </Modal>
      )}
    </Page>
  );
}
