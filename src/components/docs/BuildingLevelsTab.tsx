import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import MenuButton from '../MenuButton';
import { NumCell, TextCell } from './BuildingCells';
import type { BuildingInfo, BuildingLevel, BuildingPart, LevelKind, Project, ProjectBuilding } from '../../types';
import { buildingCount, buildingUses, LEVEL_KINDS, type BuildingSummary, type BuildingUse, type LevelInfo } from '../../calc/building';
import { applyRiserLengths } from '../../calc/buildingDesign';
import { levelTakesUnits, levelTypesShown, partHasData, partShown, type BuildingType } from '../../calc/buildingTypes';
import { txt } from '../../util/format';

const f0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const f1 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const NEW_TYPE = '+new';
/** A typed quantity: whole, 1 to 999; 1 is not kept. */
export const quantityOf = (v?: number) => { const n = Math.min(999, Math.round(v ?? 1)); return n > 1 ? n : undefined; };

/** The parts of the page a building may do without. */
const PARTS: { part: BuildingPart; label: string; why: string }[] = [
  { part: 'units', label: 'Flats', why: 'Flats or tenants are placed on the levels: take them off first' },
  { part: 'riser', label: 'Riser', why: 'The riser has values: clear them first' },
  { part: 'equipment', label: 'Equipment', why: 'Rooms have equipment (kW): clear it on the Rooms tab first' }
];

/** The type of a building, with + New type… */
export function BuildingTypeSelect({ b, types, label, onType, onNewType }: { b: ProjectBuilding; types: BuildingType[]; label: string; onType: (t: BuildingType) => void; onNewType: () => void }) {
  return (
    <select className="bi-sel" aria-label={label} value={b.typeId ?? ''} onChange={(e) => { if (e.target.value === NEW_TYPE) onNewType(); else { const t = types.find((x) => x.id === e.target.value); if (t) onType(t); } }}>
      {!types.some((t) => t.id === b.typeId) && <option value={b.typeId ?? ''}>{b.use || 'Choose the type'}</option>}
      {types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      <option value={NEW_TYPE}>+ New type…</option>
    </select>
  );
}

/** The type of one level: the building's, or its own in a mixed-use building. */
function LevelTypeSelect({ l, types, onType, onNewType }: { l: BuildingLevel; types: BuildingType[]; onType: (t?: BuildingType) => void; onNewType: () => void }) {
  return (
    <select className="bi-sel" style={{ minWidth: 140 }} aria-label={`Type of ${l.name}`} value={l.typeId ?? ''} onChange={(e) => { if (e.target.value === NEW_TYPE) onNewType(); else onType(types.find((x) => x.id === e.target.value)); }}>
      <option value="">Same as building</option>
      {l.typeId && !types.some((t) => t.id === l.typeId) && <option value={l.typeId}>{l.use || l.typeId}</option>}
      {types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
      <option value={NEW_TYPE}>+ New type…</option>
    </select>
  );
}

/** One level of the building section, drawn in its own table row so it lines up with the figures. */
function SectionCell({ li, widest, ground }: { li: LevelInfo; widest: number; ground: boolean }) {
  const roof = li.level.kind === 'roof', below = li.level.kind === 'basement';
  const lines = Math.min(li.count, 12);
  const h = Math.max(34, Math.min(66, lines * 13)), W = 120;
  const share = li.level.grossM2 && widest ? Math.max(0.3, Math.sqrt(li.level.grossM2 / widest)) : roof ? 0.35 : 0.8;
  const w = share * 96, x = (W - w) / 2;
  return (
    <td className="bi-section" style={{ height: h }}>
      <svg width={W} height="100%" viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" aria-hidden>
        {below && <rect x={0} y={0} width={W} height={h} className="bi-soil" />}
        <rect x={x} y={roof ? h * 0.3 : 0} width={w} height={roof ? h * 0.7 : h} className="bi-floor" />
        {Array.from({ length: lines - 1 }, (_, i) => <path key={i} d={`M${x} ${(h * (i + 1)) / lines}h${w}`} className="bi-slab" />)}
        {ground && <path d={`M0 ${h - 1}H${W}`} className="bi-ground" />}
      </svg>
    </td>
  );
}

function UseFigures({ u }: { u: Pick<BuildingUse, 'floors' | 'grossM2' | 'roomsM2' | 'connectedKw' | 'demandKw'> }) {
  return <><td>{u.floors}</td><td>{u.grossM2 ? txt.size(u.grossM2) : '—'}</td><td>{u.roomsM2 ? txt.size(u.roomsM2) : '—'}</td><td>{u.connectedKw ? txt.power(u.connectedKw) : '—'}</td><td>{u.demandKw ? txt.power(u.demandKw) : '—'}</td><td>{u.grossM2 && u.demandKw ? txt.fixed((u.demandKw * 1000) / u.grossM2, 1) : '—'}</td></>;
}

/** Building and levels: the building's details, its riser, and its levels with the roof at the top. */
export default function BuildingLevelsTab({ project, info, b, sum, types, own, onChange, onInfo, onBuilding, onType, onLevelType, onNewType, onUnits, onRooms, onStatus }: {
  project: Project; info: BuildingInfo; b: ProjectBuilding; sum: BuildingSummary; types: BuildingType[]; own: BuildingType[];
  onChange: (p: Project) => void; onInfo: (i: BuildingInfo) => void; onBuilding: (patch: Partial<ProjectBuilding>) => void;
  onType: (t: BuildingType) => void; onLevelType: (levelId: string, t?: BuildingType) => void; onNewType: (levelId?: string) => void; onUnits: (levelId: string) => void; onRooms: (levelId: string) => void; onStatus: (m: string) => void;
}) {
  const setLevel = (id: string, patch: Partial<BuildingLevel>) => onBuilding({ levels: b.levels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const setRiser = (patch: NonNullable<ProjectBuilding['riser']>) => onBuilding({ riser: { ...b.riser, ...patch } });
  const riser = partShown(b, 'riser', own), units = partShown(b, 'units', own);
  const typed = levelTypesShown(b), held = b.levels.some((l) => l.typeId);
  const uses = typed ? buildingUses(info, b, sum) : [];

  const addLevel = (kind: LevelKind) => {
    let n = b.levels.length + 1;
    while (b.levels.some((l) => l.id === `${b.id}-L${n}`)) n++;
    const l: BuildingLevel = { id: `${b.id}-L${n}`, name: kind === 'basement' ? `B${b.levels.filter((x) => x.kind === 'basement').length + 1}` : kind === 'typical' ? 'Typical floors' : LEVEL_KINDS.find((k) => k.value === kind)!.label, kind, heightM: kind === 'basement' ? 3.5 : 3.6, count: kind === 'typical' ? 10 : undefined };
    // Basements go at the bottom, the roof at the top, others below the roof.
    const levels = kind === 'basement' ? [l, ...b.levels] : kind === 'roof' ? [...b.levels, l] : (() => { const i = b.levels.findIndex((x) => x.kind === 'roof'); return i < 0 ? [...b.levels, l] : [...b.levels.slice(0, i), l, ...b.levels.slice(i)]; })();
    onBuilding({ levels });
  };
  /** Up is towards the roof: the levels are kept bottom to top. */
  const moveLevel = (id: string, d: -1 | 1) => {
    const i = b.levels.findIndex((l) => l.id === id), j = i + d;
    if (j < 0 || j >= b.levels.length) return;
    const levels = [...b.levels];
    [levels[i], levels[j]] = [levels[j], levels[i]];
    onBuilding({ levels });
  };
  const roomsOn = (id: string) => info.rooms.filter((r) => r.levelId === id).length;
  const removeLevel = async (l: BuildingLevel) => {
    const n = roomsOn(l.id);
    if (n && !(await ask(`Remove ${l.name} and its ${n} rooms?`))) return;
    onInfo({ ...info, buildings: info.buildings.map((x) => (x.id === b.id ? { ...x, levels: x.levels.filter((y) => y.id !== l.id) } : x)), rooms: info.rooms.filter((r) => r.levelId !== l.id) });
  };

  const shown = [...sum.levels].reverse();
  const widest = Math.max(0, ...shown.map((x) => x.level.grossM2 ?? 0));
  const lowestAbove = [...shown].reverse().find((x) => x.level.kind !== 'basement')?.level.id;
  const flatsPlaced = b.levels.reduce((s, l) => s + (l.units ?? []).reduce((a, u) => a + u.count, 0) * Math.max(1, l.count ?? 1), 0);

  return (
    <>
      <h4 className="bi-h">Building</h4>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Name</th><th>Building type</th><th title="Identical buildings, entered once">Quantity</th><th>Plot area (m²)</th><th>GFA (m²)</th><th>Built-up area (m²)</th>
          {riser && <><th title="The board the building's DBs and services are fed from">Riser fed from</th><th title="Cable route at the source: board to the riser (m)">Board to riser (m)</th><th title="On each floor: riser to the DB (m)">Riser to DB (m)</th><th title="Incomer length = board to riser + floor level + riser to DB, for the generated DBs">Incomer lengths</th></>}
          <th title="Turn on the parts this building needs">Parts shown</th></tr></thead>
        <tbody><tr>
          <td><TextCell label="Building name" value={b.name} onSet={(v) => onBuilding({ name: v })} /></td>
          <td>
            <BuildingTypeSelect b={b} types={types} label="Building type" onType={onType} onNewType={() => onNewType()} />
          </td>
          <td><NumCell label="Quantity" value={buildingCount(b)} onSet={(v) => onBuilding({ count: quantityOf(v) })} /></td>
          <td><NumCell label="Plot area (m²)" value={b.plotAreaM2} onSet={(v) => onBuilding({ plotAreaM2: v })} /></td>
          <td><NumCell label="GFA (m²)" value={b.gfaM2} onSet={(v) => onBuilding({ gfaM2: v })} placeholder={sum.gfaFromLevels ? `${f0(sum.gfaFromLevels)} from levels` : ''} /></td>
          <td><NumCell label="Built-up area (m²)" value={b.buaM2} onSet={(v) => onBuilding({ buaM2: v })} placeholder="same as GFA" /></td>
          {riser && <>
            <td>
              <select className="bi-sel" aria-label="Riser fed from" value={b.riser?.fromBoardId ?? ''} onChange={(e) => setRiser({ fromBoardId: e.target.value || undefined })}>
                <option value="">not set</option>{project.boards.filter((x) => (x.kind ?? (x.upstreamId ? 'DB' : 'MDB')) !== 'DB').map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
              </select>
            </td>
            <td><NumCell label="Board to riser (m)" value={b.riser?.horizontalM} onSet={(v) => setRiser({ horizontalM: v })} placeholder="15" /></td>
            <td><NumCell label="Riser to DB (m)" value={b.riser?.perDbM} onSet={(v) => setRiser({ perDbM: v })} placeholder="10" /></td>
            <td><button className="linkish" onClick={() => { const r = applyRiserLengths(project, b.id); onChange(r.project); onStatus(r.changed ? `${r.changed} incomer lengths updated from the riser — Run (F5)` : 'Incomer lengths already match the riser'); }}>Apply riser lengths</button></td>
          </>}
          <td><div className="bi-parts">{PARTS.map(({ part, label, why }) => {
            const on = partShown(b, part, own, info.rooms), held = partHasData(b, part, info.rooms);
            return <button key={part} className="chip sm" aria-pressed={on} disabled={held} title={held ? why : on ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} onClick={() => onBuilding({ parts: { ...b.parts, [part]: !on } })}>{label}</button>;
          })}
            <button className="chip sm" aria-pressed={typed} disabled={held} title={held ? 'Levels have a type of their own: set them to Same as building first' : typed ? 'Hide the type of each level' : 'Mixed use: give a level a type of its own'} onClick={() => onBuilding({ levelTypes: typed ? undefined : true })}>Type per level</button>
          </div></td>
        </tr></tbody>
      </table>

      <h4 className="bi-h">Levels <span className="m">roof at the top, as on a section</span><span className="sp" />
        <MenuButton label="+ Level" align="right">{(close) => LEVEL_KINDS.map((k) => <button key={k.value} onClick={() => { close(); addLevel(k.value); }}>{k.label}</button>)}</MenuButton>
      </h4>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Section</th><th>Level</th><th>Kind</th>{typed && <th title="The use of this level in a mixed-use building">Type</th>}<th>Floors</th><th>Floor height (m)</th><th>Gross area / floor (m²)</th><th>Level (m)</th><th>Rooms</th>{units && <th>Flats / floor</th>}<th>{units ? 'Rooms and flats (m²)' : 'Rooms area (m²)'}</th><th>Demand / floor (kW)</th><th>Demand (kW)</th><th>Order</th><th /></tr></thead>
        <tbody>
          {shown.map((li) => {
            const l = li.level, i = b.levels.findIndex((x) => x.id === l.id);
            return (
              <tr key={l.id}>
                <SectionCell li={li} widest={widest} ground={l.id === lowestAbove} />
                <td><TextCell label="Level name" value={l.name} onSet={(v) => setLevel(l.id, { name: v })} /></td>
                <td>
                  <select className="bi-sel" aria-label={`Kind of ${l.name}`} value={l.kind} onChange={(e) => setLevel(l.id, { kind: e.target.value as LevelKind })}>
                    {LEVEL_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                  </select>
                </td>
                {typed && <td><LevelTypeSelect l={l} types={types} onType={(t) => onLevelType(l.id, t)} onNewType={() => onNewType(l.id)} /></td>}
                <td><NumCell label={`Floors of ${l.name}`} value={l.count ?? 1} onSet={(v) => setLevel(l.id, { count: v && v > 1 ? Math.round(v) : undefined })} /></td>
                <td><NumCell label={`Floor height of ${l.name}`} value={l.heightM} onSet={(v) => v && v > 0 && setLevel(l.id, { heightM: v })} /></td>
                <td className="bi-gross"><NumCell label={`Gross area per floor of ${l.name}`} value={l.grossM2} onSet={(v) => setLevel(l.id, { grossM2: v })} /></td>
                <td>{li.elevationM > 0 ? '+' : ''}{f1(li.elevationM)}{li.count > 1 ? ` to ${li.elevationM + l.heightM * (li.count - 1) > 0 ? '+' : ''}${f1(li.elevationM + l.heightM * (li.count - 1))}` : ''}</td>
                <td><button className="linkish" title="Open the rooms of this level" onClick={() => onRooms(l.id)}>{roomsOn(l.id)}</button></td>
                {units && <td className="bi-wrap">{levelTakesUnits(b, l, own) && <button className="linkish" onClick={() => onUnits(l.id)} title="Flats / tenants on each of these floors">{l.units?.length ? l.units.map((u) => `${u.count} × ${info.unitTypes?.find((t) => t.id === u.unitTypeId)?.name ?? '?'}`).join(', ') : '+ flats'}</button>}</td>}
                <td>{li.roomsM2 ? txt.size(li.roomsM2) : '—'}</td>
                <td>{li.demandKw ? txt.power(li.perFloorDemandKw) : '—'}</td>
                <td>{li.demandKw ? txt.power(li.demandKw) : '—'}</td>
                <td><button className="icon-btn bi-go" disabled={i === b.levels.length - 1} onClick={() => moveLevel(l.id, 1)} title="Up" aria-label={`Move ${l.name} up`}><ChevronUp size={14} aria-hidden /></button><button className="icon-btn bi-go" disabled={i === 0} onClick={() => moveLevel(l.id, -1)} title="Down" aria-label={`Move ${l.name} down`}><ChevronDown size={14} aria-hidden /></button></td>
                <td><button className="icon-btn" title="Remove the level and its rooms" aria-label={`Remove ${l.name} and its rooms`} onClick={() => void removeLevel(l)}><X size={14} aria-hidden /></button></td>
              </tr>
            );
          })}
          {!shown.length && <tr><td colSpan={13 + (units ? 1 : 0) + (typed ? 1 : 0)} className="m">No levels yet. Add them with + Level.</td></tr>}
          {shown.length > 0 && <tr className="bi-total">
            <td /><td className="l">Total</td><td />{typed && <td />}<td>{sum.floors}</td><td>{txt.fixed(sum.heightM, 1)} above ground</td><td>{sum.gfaFromLevels ? txt.size(sum.gfaFromLevels) : '—'}</td><td />
            <td>{info.rooms.filter((r) => r.buildingId === b.id).length}</td>{units && <td>{flatsPlaced ? `${flatsPlaced} flats` : '—'}</td>}<td>{sum.roomsM2 ? txt.size(sum.roomsM2) : '—'}</td><td /><td>{sum.demandKw ? txt.power(sum.demandKw) : '—'}</td><td /><td />
          </tr>}
        </tbody>
      </table>
      <p className="lg-hint">The number under Rooms opens the Rooms tab on that level.</p>
      {uses.length > 1 && <>
        <h4 className="bi-h">Uses <span className="m">worked out from the levels; nothing to type</span></h4>
        <table className="lg-table lg-cells bi-cells">
          <thead><tr><th>Type</th><th>Levels</th><th>Floors</th><th>Gross area (m²)</th><th>Rooms and flats (m²)</th><th>Connected (kW)</th><th>Demand (kW)</th><th>Demand W/m² of gross area</th></tr></thead>
          <tbody>
            {uses.map((u) => <tr key={u.typeId ?? ''}><td className="l"><b>{u.label || 'Building type not set'}</b></td><td className="l">{u.where}</td><UseFigures u={u} /></tr>)}
            <tr className="bi-total"><td className="l">Total</td><td /><UseFigures u={{ floors: sum.floors, grossM2: sum.gfaFromLevels, roomsM2: sum.roomsM2, connectedKw: sum.connectedKw, demandKw: sum.demandKw }} /></tr>
          </tbody>
        </table>
      </>}
    </>
  );
}
