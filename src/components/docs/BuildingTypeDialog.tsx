import { X } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../ui';
import { NumCell, TextCell } from './BuildingCells';
import type { BuildingPart, LevelKind, ProjectBuilding, RoomType } from '../../types';
import { DEFAULT_ROOM_TYPES, LEVEL_KINDS } from '../../calc/building';
import { buildingTypesToRows, EXTRA_ROOM_TYPES, partShown, saveLocalBuildingTypes, slugFromLabel, uniqueId, validateBuildingType, type BuildingType } from '../../calc/buildingTypes';
import { laTypes } from '../../calc/loadAssessment';

type Level = BuildingType['levels'][number];
interface Draft { from: string; parts: BuildingPart[]; levels: Level[]; rooms: (RoomType & { own?: boolean })[]; laTypeId?: string }
const THIS = '+this';
const PARTS: { part: BuildingPart; label: string }[] = [{ part: 'units', label: 'Flats or tenants' }, { part: 'riser', label: 'Riser' }, { part: 'equipment', label: 'Equipment (kW)' }];

/** Save your own building types: BuildingTypes.xlsx, or this computer in the browser. */
export async function saveBuildingTypes(types: BuildingType[]): Promise<string> {
  if (window.lvds?.database.write) { await window.lvds.database.write('buildingTypes', buildingTypesToRows(types)); return 'BuildingTypes.xlsx (database)'; }
  if (!saveLocalBuildingTypes(types)) throw new Error('this computer did not store it');
  return 'your library on this computer';
}

/** + New type: a building that is not on the list, kept for every project. */
export default function BuildingTypeDialog({ types, own, roomTypes, building, usedRoomTypes, onClose, onSaved }: {
  types: BuildingType[]; own: BuildingType[]; roomTypes: RoomType[]; building?: ProjectBuilding; /** Room types of the building on screen. */ usedRoomTypes: string[];
  onClose: () => void; onSaved: (t: BuildingType, own: BuildingType[], message: string) => void;
}) {
  const known = [...roomTypes, ...EXTRA_ROOM_TYPES.filter((x) => !roomTypes.some((t) => t.id === x.id))];
  const start = (from: string): Draft => {
    if (from === THIS && building) return { from, parts: PARTS.map((p) => p.part).filter((p) => partShown(building, p, own)), levels: building.levels.map((l) => ({ name: l.name, kind: l.kind, heightM: l.heightM, ...(l.count ? { count: l.count } : {}) })), rooms: known.filter((t) => usedRoomTypes.includes(t.id)), laTypeId: types.find((t) => t.id === building.typeId)?.laTypeId };
    const t = types.find((x) => x.id === from)!;
    return { from, parts: [...t.parts], levels: t.levels.map((l) => ({ ...l })), rooms: t.roomTypes.flatMap((id) => t.ownRooms?.find((r) => r.id === id) ?? known.find((r) => r.id === id) ?? []), laTypeId: t.laTypeId };
  };
  const [name, setName] = useState('');
  const [d, setD] = useState<Draft>(() => start('other'));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const setLevel = (i: number, patch: Partial<Level>) => setD({ ...d, levels: d.levels.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
  const setRoom = (i: number, patch: Partial<RoomType>) => setD({ ...d, rooms: d.rooms.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
  const shown = d.levels.map((l, i) => ({ l, i })).reverse(); // kept bottom to top, shown roof first
  const free = known.filter((t) => !d.rooms.some((r) => r.id === t.id));

  const save = async () => {
    const same = types.find((t) => t.label.trim().toLowerCase() === name.trim().toLowerCase());
    // New room types take their id from the name given to them here.
    const ids = new Set(known.map((t) => t.id));
    const rooms = d.rooms.map((r) => { if (!r.own) return r; const id = uniqueId(slugFromLabel(r.label), ids); ids.add(id); return { ...r, id }; });
    const r = validateBuildingType({ label: name, parts: d.parts, levels: d.levels, roomTypes: rooms.map((x) => x.id), laTypeId: d.laTypeId }, types.map((t) => t.id));
    const problems = [...r.errors, ...(same ? [`There is already a type named ${same.label}.`] : [])];
    if (problems.length || !r.type) { setErrors(problems); return; }
    // Room types the app does not know on its own travel with the type, so other projects get them too.
    const builtIn = new Set([...DEFAULT_ROOM_TYPES, ...EXTRA_ROOM_TYPES].map((t) => t.id));
    const carried = rooms.filter((x) => !builtIn.has(x.id)).map(({ own: _own, ...x }) => x);
    const type: BuildingType = { ...r.type, ...(carried.length ? { ownRooms: carried } : {}) };
    const next = [...own, type];
    setBusy(true);
    try { onSaved(type, next, `Building type “${type.label}” saved to ${await saveBuildingTypes(next)}`); }
    catch (e) { setErrors([`Could not save the type: ${(e as Error).message}`]); setBusy(false); }
  };

  return (
    <Modal onClose={onClose} closeOnBackdrop={false} label="New building type" style={{ maxWidth: 860 }}>
      <h3>New building type</h3>
      <div className="bi-grid" style={{ marginBottom: 12 }}>
        <label>Name<input className="bi-text" autoFocus style={{ width: 220 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mosque" /></label>
        <label>Start from<select className="bi-sel" style={{ width: 220 }} value={d.from} onChange={(e) => setD(start(e.target.value))}>{building && <option value={THIS}>This building ({building.name})</option>}{types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
        <label>Load assessment type<select className="bi-sel" style={{ width: 220 }} value={d.laTypeId ?? ''} onChange={(e) => setD({ ...d, laTypeId: e.target.value || undefined })}><option value="">None yet</option>{laTypes().map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
      </div>
      <div className="lg-types"><span className="m">Parts shown</span>{PARTS.map(({ part, label }) => { const on = d.parts.includes(part); return <button key={part} className="chip sm" aria-pressed={on} onClick={() => setD({ ...d, parts: on ? d.parts.filter((p) => p !== part) : [...d.parts, part] })}>{label}</button>; })}</div>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Starting level</th><th>Kind</th><th>Floors</th><th>Floor height (m)</th><th /></tr></thead>
        <tbody>
          {shown.map(({ l, i }) => (
            <tr key={i}>
              <td><TextCell label="Starting level" value={l.name} onSet={(v) => setLevel(i, { name: v })} /></td>
              <td><select className="bi-sel" aria-label={`Kind of ${l.name}`} value={l.kind} onChange={(e) => setLevel(i, { kind: e.target.value as LevelKind, ...(e.target.value === 'typical' ? {} : { count: undefined }) })}>{LEVEL_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></td>
              <td>{l.kind === 'typical' ? <NumCell label={`Floors of ${l.name}`} value={l.count ?? 1} onSet={(v) => setLevel(i, { count: v && v > 1 ? Math.round(v) : undefined })} /> : 1}</td>
              <td><NumCell label={`Floor height of ${l.name}`} value={l.heightM} onSet={(v) => v && v > 0 && setLevel(i, { heightM: v })} /></td>
              <td><button className="icon-btn" title="Remove" aria-label={`Remove ${l.name}`} onClick={() => setD({ ...d, levels: d.levels.filter((_, k) => k !== i) })}><X size={14} aria-hidden /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bi-actions"><button className="chip sm" onClick={() => { const roof = d.levels.findIndex((l) => l.kind === 'roof'), at = roof < 0 ? d.levels.length : roof; setD({ ...d, levels: [...d.levels.slice(0, at), { name: `Level ${d.levels.length + 1}`, kind: 'other', heightM: 3.6 }, ...d.levels.slice(at)] }); }}>+ Level</button></div>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Room type</th><th>W/m²</th><th>Demand factor</th><th>Lux</th><th /></tr></thead>
        <tbody>
          {d.rooms.map((r, i) => (
            <tr key={r.id}>
              {r.own ? <>
                <td><TextCell label="Room type" value={r.label} onSet={(v) => setRoom(i, { label: v })} /></td>
                <td><NumCell unset label={`W/m² of ${r.label}`} value={r.wPerM2} onSet={(v) => setRoom(i, { wPerM2: Math.max(0, v ?? 0) })} /></td>
                <td><NumCell unset label={`Demand factor of ${r.label}`} value={r.demandFactor} onSet={(v) => setRoom(i, { demandFactor: Math.max(0, v ?? 0) })} /></td>
                <td><NumCell label={`Lux of ${r.label}`} value={r.lux} onSet={(v) => setRoom(i, { lux: v })} /></td>
              </> : <><td className="l">{r.label}</td><td>{r.wPerM2 || 'not set'}</td><td>{r.demandFactor || 'not set'}</td><td>{r.lux ?? ''}</td></>}
              <td><button className="icon-btn" title="Remove" aria-label={`Remove ${r.label}`} onClick={() => setD({ ...d, rooms: d.rooms.filter((_, k) => k !== i) })}><X size={14} aria-hidden /></button></td>
            </tr>
          ))}
          {!d.rooms.length && <tr><td colSpan={5} className="m">No room types yet.</td></tr>}
        </tbody>
      </table>
      <div className="bi-actions">
        <button className="chip sm" onClick={() => { let n = 1; while (d.rooms.some((r) => r.id === `+room${n}`)) n++; setD({ ...d, rooms: [...d.rooms, { id: `+room${n}`, label: `New room type ${n}`, wPerM2: 0, demandFactor: 0, own: true }] }); }}>+ New room type</button>
        {free.length > 0 && <select className="chip sm" aria-label="Add a room type from the list" value="" onChange={(e) => { const t = known.find((x) => x.id === e.target.value); if (t) setD({ ...d, rooms: [...d.rooms, t] }); }}><option value="">+ From the list…</option>{free.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>}
        <span className="m">A value you leave blank reads “not set”.</span>
      </div>
      {errors.map((e) => <p key={e} className="bad" role="alert">{e}</p>)}
      <div className="modal-actions"><span className="sp" /><button className="chip" onClick={onClose}>Cancel</button><button className="chip primary" disabled={busy} onClick={() => void save()}>Save type</button></div>
    </Modal>
  );
}
