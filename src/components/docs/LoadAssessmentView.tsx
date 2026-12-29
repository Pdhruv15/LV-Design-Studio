import { X } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import { useMemo, useState } from 'react';
import type { Project } from '../../types';
import { CheckedNum, Page, type NumRule } from '../ui';
import {
  againstStandard, applyStandard, assess, laSizeList, buildingFigures, clgInBasis, COOL_SYSTEMS, DEFAULT_SPACES, DHW_SYSTEMS, isCooled, LA_LOCATIONS, laStandards, laTypes, loadLaLibrary, LOCAL_STANDARD, newAssessment, withGroups, PLACEHOLDER_STANDARD, resetToStandard, rowArea, rowPct,
  saveLaLibrary, setAcBasis, setAreaMode, standardOf, standardsToSheet, typeFromAssessment, withStandardRows, type CategoryKey, type LaBuildingType, type LaCustomLoad, type LaFactors, type LaLibrary, type LaRow,
  type LaLocation, type LaServices, type LaSupply, type LoadAssessment, withRedundancy
} from '../../calc/loadAssessment';
import { catalog } from '../../database/catalog';
import { laLink } from '../../calc/loadAssessmentLink';
import { createMdbFromAssessment, LA_LV, LA_MDB, mdbStep } from '../../calc/loadAssessmentMdb';
import { createLaBoards, laBoardsStep } from '../../model/laBoards';
import type { LaGroup } from '../../calc/loadGroups';
import { workbookBytes } from '../../docs/formWorkbook';
import { loadGroupWorkbook } from '../../docs/loadGroupWorkbook';
import { safeFileName, saveBinary } from '../../util/files';
import { txSizeChoices, type TxSizeList } from '../../calc/sizeLists';
import { txt } from '../../util/format';
import { LinkStrip } from './LoadAssessmentLink';
import { ConceptToDesignTable } from './ConceptToDesign';
import { LoadGroupsSheet } from './LoadGroupsSheet';

const f0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** A number cell that saves when you leave it (so typing isn't interrupted); text that
 * isn't a valid number gets a message under the cell and is not saved. */
function Num({ value, onSet, width = 70, step, title, rule }: { value?: number; onSet: (v: number) => void; width?: number; step?: number; title?: string; rule?: NumRule }) {
  const shown = value === undefined ? '' : step && step < 1 ? String(+value.toFixed(3)) : String(+value.toFixed(2));
  return <CheckedNum value={value} shown={shown} onSet={onSet} width={width} title={title} rule={rule} />;
}
function Text({ value, onSet, width = 170 }: { value: string; onSet: (v: string) => void; width?: number }) {
  return <input className="bi-text" style={{ width }} defaultValue={value} key={value}
    onBlur={(e) => e.target.value !== value && onSet(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

/** The building types as one list: the starting types, then your own, each with its typical VA/m². */
function TypeList({ types, value, label, onPick, onSaveNew }: { types: LaBuildingType[]; value: string; label?: string; onPick: (t: LaBuildingType) => void; onSaveNew?: () => void }) {
  const option = (t: LaBuildingType) => <option key={t.id} value={t.id}>{t.label} · {t.vaBand[0]}–{t.vaBand[1]} VA/m²</option>;
  const mine = types.filter((t) => t.mine);
  return (
    <label>Building type
      <select className="bi-sel" value={value} onChange={(e) => { const t = types.find((x) => x.id === e.target.value); if (t) onPick(t); else if (e.target.value === '+') onSaveNew?.(); }}>
        {!value && <option value="">Pick a building type…</option>}
        {value && !types.some((t) => t.id === value) && <option value={value}>{label ?? value}</option>}
        <optgroup label="Starting types (placeholders)">{types.filter((t) => !t.mine).map(option)}</optgroup>
        {mine.length > 0 && <optgroup label="My types">{mine.map(option)}</optgroup>}
        {onSaveNew && <option value="+">+ Save the current set-up as a new type…</option>}
      </select>
    </label>
  );
}

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

/** Load assessment: building type → area schedule → services → maximum
 * demand and supply. Every value is editable; your own figures are kept as a
 * library on this computer and replace the placeholders. */
export default function LoadAssessmentView({ project, onChange, onStatus, onOpen }: { project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; onOpen?: (view: 'building' | 'database') => void }) {
  const [lib, setLibState] = useState<LaLibrary>(() => loadLaLibrary());
  const [editFactors, setEditFactors] = useState(false);
  const [tab, setTab] = useState<'type' | 'groups' | 'supply'>('type');
  const [target, setTarget] = useState('');
  const types = useMemo(() => laTypes(lib), [lib]);
  const standards = laStandards(lib); // not memoised: the catalogue changes outside React state
  const a = project.loadAssessment;
  const std = standardOf(a?.standard, standards);
  const spaces = std.spaces;
  const r = useMemo(() => (a ? assess(a) : undefined), [a]);
  const link = useMemo(() => (a ? laLink(project, a, spaces) : undefined), [project, a, spaces]);
  const step = useMemo(() => (a ? mdbStep(project, a) : undefined), [project, a]);
  const lvBoards = project.boards.some((b) => b.generated?.startsWith(LA_LV));
  const lvStep = useMemo(() => (a && lvBoards ? laBoardsStep(project, a) : undefined), [project, a, lvBoards]);

  const setLib = (next: LaLibrary, msg: string) => { setLibState(next); onStatus(saveLaLibrary(next) ? msg : 'Could not store your library on this computer'); };
  const set = (next: LoadAssessment) => onChange({ ...project, loadAssessment: next });
  const patch = (p: Partial<LoadAssessment>) => a && set({ ...a, ...p });
  const setSvc = (p: Partial<LaServices>) => a && set({ ...a, services: { ...a.services, ...p } });
  const setFac = (p: Partial<LaFactors>) => a && set({ ...a, factors: { ...a.factors, ...p } });
  const setSup = (p: Partial<LaSupply>) => a && set({ ...a, supply: { ...a.supply, ...p } });
  const setRow = (i: number, p: Partial<LaRow>) => a && set({ ...a, rows: a.rows.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const setCust = (i: number, p: Partial<LaCustomLoad>) => a && set({ ...a, custom: a.custom.map((x, j) => (j === i ? { ...x, ...p } : x)) });

  const pickType = async (t: LaBuildingType) => {
    // On group sheets the load is the user's own: only the type's name and its typical VA/m² change.
    if (a?.groups?.length) {
      set({ ...a, typeId: t.id, typeLabel: t.label, vaBand: [...t.vaBand] });
      onStatus(`Building type is now “${t.label}”: the group sheets are unchanged`);
      return;
    }
    if (a && a.typeId !== t.id && !(await ask(`Start again from “${t.label}”? The area schedule, services and diversities are replaced (GFA, custom loads and supply settings are kept).`))) return;
    const fig = buildingFigures(project);
    const next = newAssessment(t, a ? { gfaM2: a.gfaM2, floors: a.floors, parkingM2: a.parkingM2, custom: a.custom, supply: a.supply, inReport: a.inReport } : { ...(fig.gfaM2 ? { gfaM2: fig.gfaM2 } : {}), ...(fig.floors ? { floors: fig.floors } : {}), parkingM2: fig.parkingM2 ?? (fig.gfaM2 ? 0 : 8000) }, lib);
    // A starting type takes the standard's figures; a type of your own keeps the figures it was saved with.
    set(withGroups(std.name === PLACEHOLDER_STANDARD ? next : t.mine ? { ...next, standard: std.name } : applyStandard(next, std)));
  };
  const saveType = (asNew: boolean) => {
    if (!a) return;
    const id = asNew ? uid('my') : a.typeId;
    const label = asNew ? `My ${a.typeLabel.replace(/^My /, '').toLowerCase()}` : a.typeLabel;
    const t = typeFromAssessment(a, id, label);
    setLib({ ...lib, types: [...lib.types.filter((x) => x.id !== id), t] }, asNew ? `Saved “${label}” as your building type` : `Saved “${label}” — your figures now replace the placeholders for this type`);
    if (asNew) set({ ...a, typeId: id, typeLabel: label });
  };
  const deleteType = async () => {
    if (!a || !(await ask(`Remove “${a.typeLabel}” from your library? This project keeps its assessment.`))) return;
    setLib({ ...lib, types: lib.types.filter((x) => x.id !== a.typeId) }, `Removed “${a.typeLabel}” from your library`);
  };
  const mineType = a ? lib.types.find((t) => t.id === a.typeId) : undefined;
  const mains = project.boards.filter((b) => !b.upstreamId);
  const laMdbs = mains.filter((b) => b.generated === LA_MDB).map((b) => b.id);
  const picked = mains.some((b) => b.id === target && !laMdbs.includes(b.id)) ? target : '';
  /** The LV panels tab on the SLD: substations, main boards, panels, their loads and the standby transformers. */
  const createBoards = async () => {
    if (!a) return;
    const res = createLaBoards(project, a);
    if (!res) { onStatus('Nothing to make yet: enter the load, then pick the transformers and the number of substations'); return; }
    const old = project.feeders.filter((f) => f.fromRoom?.startsWith('la:') && !f.fromRoom.startsWith('la:p:')).length;
    if (lvBoards ? !(await ask('Bring the boards made from the LV panels up to date? Only those boards, their incomers and their load feeders change; your own boards and feeders are kept. You can undo.'))
      : old > 0 && !(await ask(`Make the boards of the LV panels? The ${old} feeders made earlier with “Create MDB + feeders” are replaced, and their main boards are used for the first sections. Your own feeders are kept. You can undo.`))) return;
    onChange(res.project);
    const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
    onStatus([
      [res.created.length ? `Created ${n(res.created.length, 'board')}` : '', res.updated.length ? `updated ${n(res.updated.length, 'board')}` : ''].filter(Boolean).join(', ') + ` with ${n(res.loads, 'load feeder')} on the SLD — check the cable lengths`,
      res.standbys.length ? `Standby ${res.standbys.join(', ')}` : '',
      res.removed.length ? `Removed ${res.removed.join(', ')}` : '',
      res.left.length ? `${res.left.join(', ')} no longer in the panels but still ${res.left.length === 1 ? 'feeds' : 'feed'} something of yours: move it, then delete the board` : '',
      res.openKva >= 0.05 ? `${res.openKva.toLocaleString('en-US', { maximumFractionDigits: 1 })} kVA is not on a panel yet and was left out` : '',
      res.spacePlan === 'filled' ? 'The space plan has the same transformers and panels' : 'The space plan has your own work and was left as it is'
    ].filter(Boolean).join('. '));
  };

  const createMdb = async () => {
    if (!a) return;
    if ((lvBoards || a.groups?.length) && !picked) { await createBoards(); return; }
    const to = picked || undefined;
    const on = to ? [to] : laMdbs;
    const earlier = project.feeders.filter((f) => on.includes(f.boardId) && f.fromRoom?.startsWith('la:')).length;
    if (earlier && !(await ask(`Replace the ${earlier} feeders made earlier from the load assessment on ${on.join(', ')}? Your own feeders on ${on.length > 1 ? 'them' : 'it'} are kept.`))) return;
    const res = createMdbFromAssessment(project, a, to);
    onChange(res.project);
    const made = res.createdIds.length ? `Created ${res.createdIds.join(', ')}` : '';
    const updated = res.boardIds.filter((id) => !res.createdIds.includes(id));
    const over = res.loading.filter((x) => x.pct > a.supply.maxLoadingPct);
    onStatus(`${[made, updated.length ? `Updated ${updated.join(', ')}` : ''].filter(Boolean).join('; ')}: ${res.added} feeders from the load assessment${res.designedKw > 0 ? `, ${Math.round(res.designedKw).toLocaleString('en-US')} kW already designed left out` : ''}${res.boardIds.length > 1 ? `, demand balanced over ${res.boardIds.length} transformers` : ''}${res.replaced ? ` (replaced ${res.replaced})` : ''} — check the cable lengths`
      + (res.loading.length ? `. Transformer loading ${res.loading.map((x) => `${x.boardId} ${txt.loading(x.pct)} %`).join(', ')}` : '')
      + (over.length ? ` — over the ${a.supply.maxLoadingPct} % limit: the boards add the feeders' demand without the assessment's coincidence factor` : '')
      + (res.unused.length ? `. ${res.unused.join(', ')} no longer needed by the assessment: its assessment feeders were removed — delete it if it is empty` : '')
      + (to && r?.tx && r.tx.duty > 1 ? `. The assessment needs ${r.tx.duty} duty transformers: pick “New MDBs” to spread the feeders over them` : ''));
  };

  const exportGroup = async (g: LaGroup, letter: string) => {
    try {
      const m = await saveBinary(`${safeFileName(project.name)} - load group ${letter} ${safeFileName(g.name)}.xlsx`, await workbookBytes(loadGroupWorkbook(g, letter, project.name)), 'Excel', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'sheetsWorkbook', project });
      if (m) onStatus(m);
    } catch (e) {
      onStatus(`Could not save the load group: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  if (!a || !r) {
    return (
      <Page title="Load assessment" intro="Maximum demand, transformers and generator from the building type, its area schedule and the services it needs — before any load schedule exists. Pick a building type to start; everything can be edited.">
        <section className="card">
          <h4>Building type</h4>
          <div className="bi-grid" style={{ marginBottom: 10 }}><TypeList types={types} value="" onPick={pickType} /></div>
          <p className="m">{buildingFigures(project).gfaM2 ? 'GFA, floors and car park are taken from Building information.' : 'No building information yet — enter the GFA and floors after picking a type.'} The starting figures are placeholders until you save your own.</p>
        </section>
      </Page>
    );
  }

  const g = a.gfaM2;
  const mdbLabel = picked ? `Add feeders to ${picked}` : lvBoards ? 'Update boards on the SLD' : a.groups?.length ? 'Create boards on the SLD' : laMdbs.length ? 'Update MDB feeders' : r.tx && r.tx.duty > 1 ? `Create ${r.tx.duty} MDBs + feeders` : 'Create MDB + feeders';
  const showB = !!link && link.buildingRows.length > 0;
  const electrical = a.acBasis === 'electrical';
  const coolFactor = a.factors.cool[a.services.cool] ?? 0;
  const canWrite = !!window.lvds?.database?.write;
  const addToStandard = async () => {
    const fromBook = std.name !== LOCAL_STANDARD && std.name !== PLACEHOLDER_STANDARD;
    if (!canWrite) {
      const base = lib.spaces?.length ? lib.spaces : DEFAULT_SPACES;
      // Library entries kept in the other A/C basis move to this assessment's, so one library has one basis.
      const merged = base.map((x) => ({ ...x, clg: clgInBasis(x.clg, lib.spaces?.length ? lib.spacesAcBasis : undefined, a.acBasis, coolFactor) }));
      for (const row of a.rows) {
        const s = { id: row.id, label: row.label, ltg: row.ltg, pwr: row.pwr, clg: row.clg, dwelling: row.dwelling, location: row.location };
        // The same space at another location (indoor and outdoor seating) is a library entry of its own.
        const i = merged.findIndex((x) => (x.id === row.id && (x.location ?? 'in') === (row.location ?? 'in')) || x.label === row.label);
        if (i >= 0) merged[i] = s; else merged.push(s);
      }
      setLib({ ...lib, spaces: merged, spacesAcBasis: a.acBasis }, `Saved ${a.rows.length} space densities to your library`);
      patch({ standard: LOCAL_STANDARD });
      return;
    }
    const book = catalog().spaceStandards;
    if (fromBook) {
      if (!(await ask(`Write the ${a.rows.length} spaces of this assessment to “${std.name}” in SpaceDensities.xlsx? Spaces with the same name and location are replaced; the previous file is kept in Backups/.`))) return;
      await window.lvds.database.write('spaceDensities', standardsToSheet(withStandardRows(book, std.name, a)));
      patch({ standard: std.name });
      onStatus(`Saved ${a.rows.length} spaces to “${std.name}” in SpaceDensities.xlsx — backup in Backups/`);
      return;
    }
    let name = 'My standard';
    for (let n = 2; book.some((x) => x.name === name); n++) name = `My standard ${n}`;
    await window.lvds.database.write('spaceDensities', standardsToSheet(withStandardRows(book, name, a)));
    patch({ standard: name });
    onStatus(`Saved ${a.rows.length} spaces as “${name}” in SpaceDensities.xlsx — rename it on the Database page`);
  };
  const grouped = !!a.groups?.length;
  const pctBad = !grouped && Math.abs(r.pctTotal - 100) > 0.5;
  const maxDemand = Math.max(1, ...r.categories.map((c) => c.demandKw));
  const svcKw = (k: string) => (r.services[k] ? <em>{txt.power(r.services[k])} kW</em> : null);
  const fac = (label: string, value: number, onSet: (v: number) => void, step = 0.1) => editFactors && <span className="la-fac">{label}<Num value={value} onSet={onSet} step={step} width={64} /></span>;
  const check = (k: keyof LaServices, label: string, hint: string, kwKey: string, factors: JSX.Element | false) => (
    <div className="la-card">
      <div className="la-card-t"><label><input type="checkbox" checked={!!a.services[k]} onChange={(e) => setSvc({ [k]: e.target.checked } as Partial<LaServices>)} /> {label}</label>{a.services[k] ? svcKw(kwKey) : null}</div>
      <div className="m">{hint}</div>{factors}
    </div>
  );
  const kpis = (
    <div className="la-kpis strip">
      <div><b>{txt.power(r.connectedKw)}</b><span>Connected kW</span></div>
      <div><b>{txt.power(r.mdKva)}</b><span>Maximum demand kVA</span></div>
      <div><b>{f0(r.vaPerM2)}</b><span>VA/m² of GFA</span></div>
      <div><b>{r.tx ? `${r.tx.count} × ${txt.plain(r.tx.kva)}` : '—'}</b><span>Transformers kVA (≤ {f0(a.supply.maxLoadingPct)} %, {a.supply.redundancy})</span></div>
      <div><b>{r.generatorKva ? `${r.generatorCount > 1 ? `${r.generatorCount} × ` : ''}${txt.plain(r.generatorKva)}` : '—'}</b><span>Standby generator kVA</span></div>
      <div><b>{r.incomerA ? txt.current(r.incomerA) : '—'}</b><span>LV incomer A / transformer</span></div>
    </div>
  );
  return (
    <Page
      title="Load assessment"
      intro="Area × W/m² per space gives lighting, small power and cooling; the cooling system turns cooling into electrical kW; services and your custom loads add their own. Each category has its own diversity. Fire and life-safety loads are on the generator only. Built-in figures are placeholders — save your own as your library."
      actions={<>
        <button className="chip bad-btn" onClick={async () => (await ask('Clear this project’s load assessment?')) && onChange({ ...project, loadAssessment: undefined })}>Clear</button>
      </>}
    >
      {(!grouped || link?.equipment) && <LinkStrip project={project} a={a} spaces={spaces} onChange={set} onStatus={onStatus} onOpenBuilding={onOpen && (() => onOpen('building'))} />}
      {!grouped && (
        <section className="card la-sec">
          <h4>Group sheets <span className="m">villas, back of house, flats, common services — each with its own power factor, demand factor and diversity</span></h4>
          <div className="bi-actions" style={{ marginBottom: 0 }}>
            <button className="chip primary" onClick={() => { set(withGroups(a)); onStatus('The assessment is now on group sheets: the same maximum demand, one group “Project loads”'); }}>Switch to group sheets</button>
            <span className="m">Your figures carry over unchanged; the area schedule, services and custom loads below become the starting group.</span>
          </div>
        </section>
      )}
      <div className="lg-tabs la-tabs" role="tablist">
        {([['type', 'Building type'], ['groups', 'Load groups'], ['supply', 'Maximum demand & supply']] as const).map(([k, l], i) => (
          <button key={k} className={`lg-tab${tab === k ? ' on' : ''}`} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}><span className="la-n">{i + 1}</span>{l}</button>
        ))}
      </div>
      {tab === 'type' && (
          <section className="card la-sec">
            <h4><span className="la-n">1</span>Building type <span className="m">sets the space mix, services and diversities</span></h4>
            <div className="bi-grid" style={{ marginBottom: 10 }}>
              <TypeList types={types} value={a.typeId} label={a.typeLabel} onPick={pickType} onSaveNew={() => saveType(true)} />
              <label>Density standard
                <select className="bi-sel" value={std.name} onChange={async (e) => { const picked = standards.find((x) => x.name === e.target.value); if (picked && picked !== std && (await ask(`Use the densities of “${picked.name}” for the spaces it has? Spaces it does not have keep their figures.`))) set(applyStandard(a, picked)); }}>
                  {standards.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
                </select>
              </label>
              <button className="chip" style={{ alignSelf: 'end' }} disabled={!canWrite} title={canWrite ? undefined : 'Needs the desktop app: the standards are kept in the LV Database folder'} onClick={() => onOpen?.('database')}>Edit standards…</button>
            </div>
            <div className="la-box">
              <div className="bi-grid">
                <label>Type name<Text value={a.typeLabel} onSet={(v) => patch({ typeLabel: v })} width={190} /></label>
                <label title="Typical maximum demand per m² of GFA for this type">Typical VA/m² — low<Num value={a.vaBand[0]} onSet={(v) => patch({ vaBand: [v, a.vaBand[1]] })} rule={{ min: 0, unit: 'VA/m²' }} /></label>
                <label>Typical VA/m² — high<Num value={a.vaBand[1]} onSet={(v) => patch({ vaBand: [a.vaBand[0], v] })} rule={{ min: 0, unit: 'VA/m²' }} /></label>
                <label title="Share of the HVAC and special services kept on the standby generator">On generator (% of HVAC &amp; special)<Num value={a.essentialPct} onSet={(v) => patch({ essentialPct: v })} rule={{ min: 0, max: 100, unit: '%' }} /></label>
              </div>
              <div className="bi-actions" style={{ marginBottom: 0 }}>
                <button className="chip" onClick={() => saveType(false)} title="Keep this type's space mix, densities, services, diversities and VA/m² band in your library">Save as my type</button>
                {mineType && <button className="chip" onClick={deleteType}>Remove from my library</button>}
                <span className="m">{mineType ? 'Your figures' : 'Placeholder figures — save yours to replace them'}</span>
              </div>
            </div>
            <div className="bi-grid">
              <label>GFA above ground (m²)<Num value={a.gfaM2} onSet={(v) => patch({ gfaM2: v })} width={110} rule={{ min: 0, unit: 'm²' }} />{link?.figures[0].differs && <span className="la-under warn">Building: {f0(link.figures[0].building ?? 0)}</span>}</label>
              <label>Floors above ground<Num value={a.floors} onSet={(v) => patch({ floors: Math.max(1, Math.round(v)) })} width={80} />{link?.figures[1].differs && <span className="la-under warn">Building: {link.figures[1].building}</span>}</label>
              <label>Basement car park (m²)<Num value={a.parkingM2} onSet={(v) => patch({ parkingM2: v })} width={110} />{link?.figures[2].differs && <span className="la-under warn">Building: {f0(link.figures[2].building ?? 0)}</span>}</label>
            </div>
            {grouped && <p className="lg-hint">The load comes from the group sheets on tab 2. The density standard, On generator %, floors and car park do not change it.</p>}
          </section>
      )}

      {tab === 'groups' && (grouped ? (
            <section className="card la-sec">
              <h4><span className="la-n">2</span>Load groups <span className="m">step 1 — the load; supply comes later</span></h4>
              <LoadGroupsSheet a={a} r={r} onChange={set} onOpenRooms={onOpen && (() => onOpen('building'))} onExportGroup={(g, letter) => void exportGroup(g, letter)} onCreateBoards={() => void createBoards()} />
            </section>
          ) : (<>
          <section className="card la-sec">
            <h4><span className="la-n">2</span>Area schedule <span className="m">every cell editable</span></h4>
            <div className="bi-actions" style={{ marginTop: 0 }}>
              <div className="seg">
                <button className={a.areaMode === 'pct' ? 'on' : ''} onClick={() => set(setAreaMode(a, 'pct'))}>% of GFA</button>
                <button className={a.areaMode === 'm2' ? 'on' : ''} onClick={() => set(setAreaMode(a, 'm2'))}>m²</button>
              </div>
              <span className="m">A/C figures</span>
              <div className="seg" title="Cooling load: thermal W/m², turned into electrical kW by the cooling system's factor. Electrical load: the A/C's electrical W/m², used as typed. Switching converts the figures, so the load stays the same">
                <button className={electrical ? '' : 'on'} onClick={() => set(setAcBasis(a, 'thermal'))}>Cooling load</button>
                <button className={electrical ? 'on' : ''} onClick={() => set(setAcBasis(a, 'electrical'))}>Electrical load</button>
              </div>
            </div>
            <table className="bi-table la-table la-area">
              <thead><tr><th>Space</th><th title="Only an indoor, cooled space carries a cooling load; an outdoor space is outside the GFA">Location</th><th>{a.areaMode === 'pct' ? '% GFA' : 'Area m²'}</th><th>Area m²</th>{showB && <th title="Area of this space in Building information: rooms and flats above ground">Building m²</th>}<th>Lighting W/m²</th><th>Power W/m²</th><th title={electrical ? 'Electrical load of the air conditioning, used as typed' : 'Thermal'}>{electrical ? 'A/C W/m²' : 'Cooling W/m²'}</th><th title="Counts for water heating and cooking">Dwelling</th><th /></tr></thead>
              <tbody>
                {a.rows.map((row, i) => (
                  <tr key={`${row.id}-${i}`}>
                    <td><Text value={row.label} onSet={(v) => setRow(i, { label: v })} width={130} />
                      {(() => { const st = againstStandard(row, std, a); return st.state === 'edited' && st.space ? <div className="la-under"><span className="warn">edited</span> <button className="linkish" style={{ marginLeft: 4 }} title={`Back to the figures of “${std.name}”`} onClick={() => setRow(i, resetToStandard(row, st.space!, std, a))}>Reset</button></div> : null; })()}</td>
                    <td><select className="bi-sel" style={{ width: 120 }} value={row.location ?? 'in'} onChange={(e) => setRow(i, { location: e.target.value === 'in' ? undefined : (e.target.value as LaLocation) })} aria-label="Location">{LA_LOCATIONS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></td>
                    <td>{a.areaMode === 'pct' ? <Num value={row.pct ?? 0} onSet={(v) => setRow(i, { pct: v })} width={56} /> : <Num value={row.areaM2 ?? 0} onSet={(v) => setRow(i, { areaM2: v })} width={80} />}</td>
                    <td className="m">{txt.size(rowArea(a, row))}{a.areaMode === 'm2' && g ? ` · ${txt.loading(rowPct(a, row))} %` : ''}</td>
                    {showB && <td className={link.spaces[i]?.differs ? 'warn' : ''}>{link.spaces[i]?.buildingM2 === undefined ? '—' : txt.size(link.spaces[i].buildingM2)}</td>}
                    <td><Num value={row.ltg} onSet={(v) => setRow(i, { ltg: v })} width={52} /></td>
                    <td><Num value={row.pwr} onSet={(v) => setRow(i, { pwr: v })} width={52} /></td>
                    <td>{isCooled(row) ? <Num value={row.clg} onSet={(v) => setRow(i, { clg: v })} width={52} /> : <span className="m" title="No cooling load: the space is not cooled or is outdoors">none</span>}</td>
                    <td style={{ textAlign: 'center' }}><input type="checkbox" checked={!!row.dwelling} onChange={(e) => setRow(i, { dwelling: e.target.checked || undefined })} /></td>
                    <td><button className="icon-btn" title="Remove" onClick={() => patch({ rows: a.rows.filter((_, j) => j !== i) })} aria-label="Remove"><X size={14} aria-hidden /></button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr>
                <td><b>Total</b></td>
                <td />
                <td className={pctBad ? 'warn' : ''}><b>{a.areaMode === 'pct' ? `${txt.loading(r.pctTotal)} %` : txt.size(r.areaM2)}</b></td>
                <td className={pctBad ? 'warn' : ''}><b>{txt.size(r.areaM2)}</b>{pctBad ? ` — GFA is ${txt.size(g)}` : ''}{r.outdoorM2 > 0 ? <span className="m"> + {txt.size(r.outdoorM2)} outdoor</span> : null}</td>
                {showB && <td><b>{txt.size(link.buildingAreaM2)}</b></td>}
                <td colSpan={5} />
              </tr></tfoot>
            </table>
            {showB && link.spaces.length > a.rows.length && <div className="m">In Building only: {link.spaces.slice(a.rows.length).map((x) => `${x.label} ${txt.size(x.buildingM2)} m²`).join(', ')}</div>}
            <div className="m">Power is sockets and small power. A space that is not cooled or is outdoors carries no cooling load. An outdoor space is outside the GFA, so it is not in the total. The same space can be listed twice with two locations.</div>
            <div className="bi-actions">
              <select className="bi-sel" value="" onChange={(e) => { const s = std.spaces[Number(e.target.value)]; if (s) patch({ rows: [...a.rows, { ...s, clg: clgInBasis(s.clg, std.acBasis, a.acBasis, coolFactor), ...(a.areaMode === 'pct' ? { pct: 0 } : { areaM2: 0 }) }] }); }}>
                <option value="">+ Space from my standard…</option>
                {std.spaces.map((s, k) => <option key={`${s.id}-${s.location ?? 'in'}`} value={k}>{s.label}{s.location ? ` (${LA_LOCATIONS.find((l) => l.value === s.location)?.label.toLowerCase()})` : ''}</option>)}
              </select>
              <button className="chip" onClick={() => patch({ rows: [...a.rows, { id: uid('sp'), label: 'Custom space', ltg: 8, pwr: 20, clg: 100, ...(a.areaMode === 'pct' ? { pct: 0 } : { areaM2: 0 }) }] })}>+ Custom space</button>
              <span className="sp" />
              <button className="chip" title="Keep these spaces' densities in your standard (added to or replacing the same names)" onClick={() => void addToStandard()}>Add these values to my standard…</button>
              {lib.spaces?.length ? <button className="chip" onClick={() => setLib({ ...lib, spaces: undefined, spacesAcBasis: undefined }, `Space library back to the ${DEFAULT_SPACES.length} placeholders`)}>Placeholder spaces</button> : null}
            </div>
          </section>

          <section className="card la-sec">
            <h4><span className="la-n">3</span>Service requirements
              <label className="la-tog"><input type="checkbox" checked={editFactors} onChange={(e) => setEditFactors(e.target.checked)} /> Edit factors</label>
              <span className="m">each choice changes the load</span></h4>
            <div className="la-svc">
              <div className="la-card">
                <div className="la-card-t">Cooling system{svcKw('cool')}</div>
                <select className="bi-sel" value={a.services.cool} onChange={(e) => setSvc({ cool: e.target.value as LaServices['cool'] })}>{COOL_SYSTEMS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                <div className="m">{electrical ? 'A/C W/m² are the electrical load: the system factor is not applied' : 'Cooling W/m² × kW electrical per kW thermal'}</div>
                {!electrical && fac('kW-e / kW-th', a.factors.cool[a.services.cool], (v) => setFac({ cool: { ...a.factors.cool, [a.services.cool]: v } }), 0.01)}
              </div>
              <div className="la-card">
                <div className="la-card-t">Domestic hot water{svcKw('dhw')}</div>
                <select className="bi-sel" value={a.services.dhw} onChange={(e) => setSvc({ dhw: e.target.value as LaServices['dhw'] })}>{DHW_SYSTEMS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
                <div className="m">W/m² of dwelling areas (point heaters: whole GFA)</div>
                {fac('W/m²', a.factors.dhw[a.services.dhw], (v) => setFac({ dhw: { ...a.factors.dhw, [a.services.dhw]: v } }))}
              </div>
              <div className="la-card">
                <div className="la-card-t">Cooking{svcKw('cook')}</div>
                <select className="bi-sel" value={a.services.cook} onChange={(e) => setSvc({ cook: e.target.value as LaServices['cook'] })}><option value="none">None / gas</option><option value="elec">Electric cooking</option></select>
                <div className="m">W/m² of dwelling areas</div>
                {fac('W/m²', a.factors.cook, (v) => setFac({ cook: v }))}
              </div>
              <div className="la-card">
                <div className="la-card-t">Lifts ({r.liftCount}){svcKw('lifts')}</div>
                <div className="la-inline">
                  <select className="bi-sel" value={a.services.lifts} onChange={(e) => setSvc({ lifts: e.target.value as LaServices['lifts'], liftCount: a.services.liftCount ?? r.liftCount })}><option value="none">None</option><option value="auto">Auto from floors</option><option value="custom">Set count</option></select>
                  {a.services.lifts === 'custom' && <Num value={a.services.liftCount ?? r.liftCount} onSet={(v) => setSvc({ liftCount: Math.max(0, Math.round(v)) })} width={60} title="Number of lifts" />}
                </div>
                <div className="m">Auto: 1 per {a.factors.floorsPerLift} floors per 6 000 m² floor plate</div>
                {fac('kW each ≤ 12 floors', a.factors.liftKw, (v) => setFac({ liftKw: v }))}{fac('kW each > 12 floors', a.factors.liftKwHigh, (v) => setFac({ liftKwHigh: v }))}{fac('floors / lift', a.factors.floorsPerLift, (v) => setFac({ floorsPerLift: v }), 1)}
              </div>
              <div className="la-card">
                <div className="la-card-t">EV charging{svcKw('ev')}</div>
                <div className="la-inline"><Num value={a.services.evPct} onSet={(v) => setSvc({ evPct: v })} width={60} /><span className="m">% of parking bays</span></div>
                {fac('kW / charger', a.factors.evKw, (v) => setFac({ evKw: v }))}{fac('m² / bay', a.factors.m2PerBay, (v) => setFac({ m2PerBay: v }), 1)}
              </div>
              <div className="la-card">
                <div className="la-card-t">IT / server room{svcKw('it')}</div>
                <div className="la-inline"><Num value={a.services.itKw} onSet={(v) => setSvc({ itKw: v })} width={60} /><span className="m">kW (UPS-backed)</span></div>
              </div>
              {check('fire', 'Fire & life-safety pumps / fans', 'Generator only — not in the normal MD', 'fire', editFactors && <>{fac('fire pump kW', a.factors.firePumpKw, (v) => setFac({ firePumpKw: v }))}{fac('jockey kW', a.factors.jockeyKw, (v) => setFac({ jockeyKw: v }))}{fac('stair fan kW (×2)', a.factors.stairFanKw, (v) => setFac({ stairFanKw: v }))}</>)}
              {check('pool', 'Swimming pool plant', 'Filtration, heating, lighting', 'pool', fac('kW', a.factors.poolKw, (v) => setFac({ poolKw: v })))}
              {check('kitchen', 'Commercial kitchen', 'Exhaust, cold rooms, dishwash', 'kitchen', fac('W/m² GFA', a.factors.kitchen, (v) => setFac({ kitchen: v })))}
              {check('laundry', 'Laundry', 'Washers, dryers, ironers', 'laundry', fac('W/m² GFA', a.factors.laundry, (v) => setFac({ laundry: v })))}
              {check('medical', 'Medical equipment', 'Imaging, sterilisation', 'medical', fac('W/m² GFA', a.factors.medical, (v) => setFac({ medical: v })))}
              {check('facade', 'Façade / feature lighting', 'Scales with height', 'facade', fac('kW / floor', a.factors.facadeKwPerFloor, (v) => setFac({ facadeKwPerFloor: v })))}
            </div>
            {editFactors && (
              <div className="la-box" style={{ marginTop: 8 }}>
                <div className="m" style={{ marginBottom: 6 }}>Plant always included</div>
                <div className="la-svc-f">
                  {fac('Booster pump kW (×2)', a.factors.boosterKw, (v) => setFac({ boosterKw: v }))}
                  {fac('Transfer pump kW (×2)', a.factors.transferKw, (v) => setFac({ transferKw: v }))}
                  {fac('Car park lighting W/m²', a.factors.carParkLtg, (v) => setFac({ carParkLtg: v }))}
                  {fac('Car park fans kW/m²', a.factors.carParkFanKwPerM2, (v) => setFac({ carParkFanKwPerM2: v }), 0.001)}
                </div>
                <div className="bi-actions" style={{ marginBottom: 0 }}>
                  <button className="chip" onClick={() => setLib({ ...lib, factors: a.factors }, 'Saved the service factors as your library — new assessments start with them')}>Save factors as my library</button>
                  {lib.factors && <button className="chip" onClick={() => setLib({ ...lib, factors: undefined }, 'Service factors back to the placeholders for new assessments')}>Placeholder factors</button>}
                </div>
              </div>
            )}
          </section>

          <section className="card la-sec">
            <h4><span className="la-n">+</span>Custom loads <span className="m">anything not covered above</span></h4>
            <table className="bi-table la-table">
              <thead><tr><th>Description</th><th>Qty</th><th>kW each</th><th>Diversity</th><th>On generator</th><th>Connected</th><th /></tr></thead>
              <tbody>
                {a.custom.map((c, i) => (
                  <tr key={c.id}>
                    <td><Text value={c.label} onSet={(v) => setCust(i, { label: v })} width={200} /></td>
                    <td><Num value={c.qty} onSet={(v) => setCust(i, { qty: v })} width={54} /></td>
                    <td><Num value={c.kw} onSet={(v) => setCust(i, { kw: v })} /></td>
                    <td><Num value={c.diversity} onSet={(v) => setCust(i, { diversity: v })} step={0.05} width={60} /></td>
                    <td style={{ textAlign: 'center' }}><input type="checkbox" checked={c.onGenerator} onChange={(e) => setCust(i, { onGenerator: e.target.checked })} /></td>
                    <td>{txt.power(c.qty * c.kw)} kW</td>
                    <td><button className="icon-btn" title="Remove" onClick={() => patch({ custom: a.custom.filter((_, j) => j !== i) })} aria-label="Remove"><X size={14} aria-hidden /></button></td>
                  </tr>
                ))}
                {!a.custom.length && <tr><td colSpan={7} className="m">No custom loads.</td></tr>}
              </tbody>
            </table>
            <div className="bi-actions"><button className="chip" onClick={() => patch({ custom: [...a.custom, { id: uid('c'), label: 'New load', qty: 1, kw: 1, diversity: 1, onGenerator: false }] })}>+ Load</button></div>
          </section>
          </>))}

      {tab === 'supply' && (<>
          {kpis}
          <section className="card la-sec">
            <div className="la-two"><div>
            <table className="bi-table la-table">
              <thead><tr><th>Category</th><th>Connected kW</th><th title="Edit to change">Diversity ✎</th><th>Demand kW</th><th style={{ width: '26%' }} /></tr></thead>
              <tbody>
                {r.categories.map((c) => (
                  <tr key={c.key}>
                    <td>{c.key.startsWith('custom:') && !grouped ? `+ ${c.label}` : c.label}</td>
                    <td>{txt.power(c.connectedKw)}</td>
                    <td>{c.editable ? <Num value={c.diversity} step={0.05} width={60} onSet={(v) => patch({ diversity: { ...a.diversity, [c.key as CategoryKey]: v } })} /> : c.diversity ? c.diversity.toFixed(2) : '—'}</td>
                    <td>{c.diversity ? txt.power(c.demandKw) : '—'}</td>
                    <td><div className="la-bar"><i style={{ width: `${(c.demandKw / maxDemand) * 100}%` }} /></div></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td><b>Sum of demands</b></td><td><b>{txt.power(r.connectedKw)}</b></td><td /><td><b>{txt.power(r.sumDemandKw)}</b></td><td /></tr>
                <tr><td colSpan={3}>× coincidence {a.supply.coincidence}{a.supply.sparePct ? ` × spare ${1 + a.supply.sparePct / 100}` : ''} → MD</td><td><b>{txt.power(r.mdKw)} kW</b></td><td /></tr>
              </tfoot>
            </table>
            <div className={`la-flag ${r.inBand ? 'ok' : 'warn'}`}>
              {f0(r.vaPerM2)} VA/m² is {r.inBand ? 'inside' : 'outside'} the typical {f0(a.vaBand[0])}–{f0(a.vaBand[1])} VA/m² for “{a.typeLabel}”{r.inBand ? '.' : ' — check the area mix and services.'}
            </div>
            </div><div>
            <ConceptToDesignTable project={project} here heading={<div className="m" style={{ margin: '10px 0 4px' }}><b>Concept to design</b></div>} />

            {project.boards.some((b) => b.generated?.startsWith('sp:')) && <div className="la-flag">The supply is planned in Space plan ({project.boards.filter((b) => b.generated?.startsWith('sp:tx:')).map((b) => b.id).join(', ')}). Creating MDBs here would add a second supply beside it: use Space plan → Create / Update supply.</div>}
            {lvStep && !lvStep.inStep && <div className="la-flag warn">The boards made from the LV panels ({lvStep.boards.join(', ')}) are out of step with the assessment: they carry {f0(lvStep.boardsKw)} kW demand and should now carry {f0(lvStep.assessmentKw)} kW, or a panel has changed. Press <b>Update boards on the SLD</b>.</div>}
            {step && !lvStep && !step.inStep && <div className="la-flag warn">The feeders made from this assessment on {step.boards.join(' and ')} are out of step: they add up to {f0(step.feedersDemandKw)} kW demand and should now add up to {f0(step.expectedDemandKw)} kW{step.assessmentDemandKw - step.expectedDemandKw > 0.5 ? ` (the assessment's ${f0(step.assessmentDemandKw)} kW less what is already designed)` : ''}. {step.boards.every((b) => laMdbs.includes(b)) ? <>Press <b>Update MDB feeders</b></> : <>Pick the board below and press <b>Add feeders</b></>} to bring them in step.</div>}
            <div className="bi-actions">
              <select className="bi-sel" value={picked} onChange={(e) => setTarget(e.target.value)} title="Board the feeders go on">
                <option value="">{laMdbs.length ? `Assessment MDBs (${laMdbs.join(', ')})` : r.tx && r.tx.duty > 1 ? `New MDBs (${r.tx.duty} × ${txt.plain(r.tx.kva)} kVA transformers)` : `New MDB${r.tx ? ` (${txt.plain(r.tx.kva)} kVA transformer)` : ''}`}</option>
                {mains.filter((b) => !laMdbs.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.id} — {b.name}</option>)}
              </select>
              <button className="chip primary" onClick={createMdb} title="One feeder per load category and custom load: connected kW and diversity as load and demand factor; generator-backed loads marked essential. One MDB per duty transformer, demand balanced over them">
                {mdbLabel}
              </button>
              <span className="sp" />
              {a.inReport
                ? <><span className="m">In the Design Basis report ✓</span><button className="chip" onClick={() => patch({ inReport: undefined })}>Remove</button></>
                : <button className="chip" onClick={() => { patch({ inReport: true }); onStatus('The load assessment is now a section of the Design Basis report (Reports → Study reports)'); }}>Add to Design Basis report</button>}
            </div>

            <h4 style={{ marginTop: 14 }}>Supply settings</h4>
            <div className="la-box">
              <div className="bi-grid">
                <label title="Not every category peaks at the same time">Coincidence<Num value={a.supply.coincidence} onSet={(v) => setSup({ coincidence: v })} step={0.05} /></label>
                {!grouped && <label>Power factor<Num value={a.supply.pf} onSet={(v) => setSup({ pf: v })} step={0.01} /></label>}
                <label>LV voltage (V)<Num value={a.supply.voltage} onSet={(v) => setSup({ voltage: v })} /></label>
                <label>Future spare %<Num value={a.supply.sparePct} onSet={(v) => setSup({ sparePct: v })} /></label>
              </div>
              <div className="bi-grid" style={{ marginTop: 8 }}>
                <label>Max transformer loading %<Num value={a.supply.maxLoadingPct} onSet={(v) => setSup({ maxLoadingPct: v })} /></label>
                <label>Largest transformer kVA
                  <select className="bi-sel" value={a.supply.maxTxKva} onChange={(e) => setSup({ maxTxKva: +e.target.value })}>
                    {[...new Set([...r.txSizes, a.supply.maxTxKva])].sort((x, y) => x - y).map((z) => <option key={z} value={z}>{z}</option>)}
                  </select>
                </label>
                <label>Redundancy
                  <select className="bi-sel" value={a.supply.redundancy} onChange={(e) => set(withRedundancy(a, e.target.value as LaSupply['redundancy']))}><option value="N">N</option><option value="N+1">N+1</option></select>
                </label>
                <label title="Generator kVA = essential demand × margin, large enough in kVA and in kW (rated kW = 0.8 × kVA)">Generator margin<Num value={a.supply.genMargin} onSet={(v) => setSup({ genMargin: v })} step={0.05} /></label>
              </div>
              <div className="bi-grid" style={{ marginTop: 8 }}>
                <label title="Where the transformer sizes come from: the DEWA sizes, the market standard sizes, your Transformers catalogue, or a list you type. The same lists as on Space plan and Tx &amp; Gen sizing">Transformer sizes
                  <select className="bi-sel" value={a.supply.txSizes?.length ? 'typed' : laSizeList(a.supply)} onChange={(e) => setSup(e.target.value === 'typed' ? { txSizes: [...r.txSizes] } : { txSizes: undefined, sizeList: e.target.value as TxSizeList })}>
                    {txSizeChoices(laSizeList(a.supply)).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                    <option value="typed">A list I type</option>
                  </select>
                </label>
                {a.supply.txSizes?.length ? (
                  <label style={{ flex: 1 }}>Sizes kVA
                    <input className="bi-text" defaultValue={a.supply.txSizes.join(', ')} key={a.supply.txSizes.join(',')}
                      onBlur={(e) => { const x = e.target.value.split(/[\s,;]+/).map(Number).filter((v) => v > 0); setSup({ txSizes: x.length ? x : undefined }); }} />
                  </label>
                ) : <span className="m" style={{ alignSelf: 'end' }}>{r.txSizes.join(', ')} kVA</span>}
              </div>
              <div className="bi-actions" style={{ marginBottom: 0 }}>
                <button className="chip" onClick={() => setLib({ ...lib, supply: a.supply, diversity: a.diversity }, 'Saved the supply settings and diversities as your library — new assessments start with them')}>Save supply &amp; diversity as my library</button>
              </div>
            </div>
            </div></div>
          </section>
      </>)}
    </Page>
  );
}
