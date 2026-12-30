import { X } from 'lucide-react';
import { NumCell, TextCell } from './BuildingCells';
import type { BuildingInfo, BuildingRoom, Project, ProjectBuilding } from '../../types';
import { nextRoomId, roomLoad, roomTypesOf } from '../../calc/building';
import { usualRoomTypes, type BuildingType } from '../../calc/buildingTypes';
import { txt } from '../../util/format';

/** Every room of the building, roof first, or those of one level. `equipment` adds the equipment kW and its demand factor. */
export default function BuildingRoomsTab({ project, info, b, own, level, equipment, onLevel, onInfo, onPaste }: {
  project: Project; info: BuildingInfo; b: ProjectBuilding; own: BuildingType[]; level: string; equipment: boolean; onLevel: (id: string) => void; onInfo: (i: BuildingInfo) => void; onPaste: () => void;
}) {
  const types = roomTypesOf(info);
  const setRoom = (id: string, patch: Partial<BuildingRoom>) => onInfo({ ...info, rooms: info.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const levels = [...b.levels].reverse();
  const at = new Map(levels.map((l, i) => [l.id, i]));
  const all = info.rooms.filter((r) => r.buildingId === b.id);
  const rooms = all.filter((r) => !level || r.levelId === level).sort((x, y) => (at.get(x.levelId) ?? 99) - (at.get(y.levelId) ?? 99));
  const loads = rooms.map((r) => roomLoad(info, r));
  const total = loads.reduce((s, x) => ({ n: s.n + x.total, a: s.a + x.areaM2, e: s.e + x.equipmentKw, c: s.c + x.connectedKw, d: s.d + x.demandKw }), { n: 0, a: 0, e: 0, c: 0, d: 0 });
  const addRoom = () => {
    const levelId = level || b.levels.find((l) => l.kind === 'typical')?.id || b.levels[0]?.id;
    if (!levelId) return;
    onInfo({ ...info, rooms: [...info.rooms, { id: nextRoomId(info.rooms), buildingId: b.id, levelId, name: 'Room', type: (usualRoomTypes(b, levelId, types, own)?.types ?? types)[0]?.id ?? 'office', areaM2: 50 }] });
  };
  return (
    <>
      <div className="lg-types">
        <button className="chip sm" aria-pressed={!level} onClick={() => onLevel('')}>All levels ({all.length})</button>
        {levels.map((l) => <button key={l.id} className="chip sm" aria-pressed={level === l.id} onClick={() => onLevel(level === l.id ? '' : l.id)}>{l.name} ({all.filter((r) => r.levelId === l.id).length})</button>)}
        <span className="sp" />
        <button className="chip sm" onClick={onPaste} title="Paste the architect's area schedule from Excel">Paste from Excel</button>
        <button className="chip sm" onClick={addRoom} disabled={!b.levels.length} title={b.levels.length ? undefined : 'Add a level first'}>+ Room</button>
      </div>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Level</th><th>Room</th><th>Type</th><th>Area (m²)</th><th>Same rooms</th><th>Rooms in total</th><th>Total area (m²)</th><th>W/m²</th>{equipment && <><th title="Connected kW of machines, chargers and similar, on top of area × W/m². For each of the same rooms.">Equipment (kW)</th><th title="0 to 1. Blank is 1: all of it runs at the same time.">Equipment demand factor</th></>}<th>Connected (kW)</th><th>Demand (kW)</th><th>Served by</th><th /></tr></thead>
        <tbody>
          {rooms.map((r, i) => {
            const x = loads[i], usual = usualRoomTypes(b, r.levelId, types, own);
            const list = (of: typeof types) => of.map((t) => <option key={t.id} value={t.id}>{t.label}</option>);
            return (
              <tr key={r.id}>
                <td>
                  <select className="bi-sel" aria-label={`Level of ${r.name}`} value={r.levelId} onChange={(e) => setRoom(r.id, { levelId: e.target.value })}>
                    {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </td>
                <td><TextCell label="Room name" value={r.name} onSet={(v) => setRoom(r.id, { name: v })} /></td>
                <td>
                  <select className="bi-sel" aria-label={`Type of ${r.name}`} value={r.type} onChange={(e) => setRoom(r.id, { type: e.target.value })}>
                    {usual ? <><optgroup label={`Usual for ${usual.label}`}>{list(usual.types)}</optgroup><optgroup label="Other room types">{list(types.filter((t) => !usual.types.includes(t)))}</optgroup></> : list(types)}
                    {!types.some((t) => t.id === r.type) && <option value={r.type}>{r.type} (unknown)</option>}
                  </select>
                </td>
                <td><NumCell label={`Area of ${r.name}`} value={r.areaM2} onSet={(v) => v && v > 0 && setRoom(r.id, { areaM2: v })} /></td>
                <td><NumCell label={`Same rooms as ${r.name}`} value={r.count ?? 1} onSet={(v) => setRoom(r.id, { count: v && v > 1 ? Math.round(v) : undefined })} /></td>
                <td>{x.total}</td>
                <td>{txt.size(x.areaM2)}</td>
                <td className={x.type?.wPerM2 ? 'm' : 'warn'}>{x.type?.wPerM2 || 'not set'}</td>
                {equipment && <>
                  <td><NumCell label={`Equipment (kW) of ${r.name}`} value={r.equipmentKw} onSet={(v) => setRoom(r.id, v ? { equipmentKw: v } : { equipmentKw: undefined, equipmentDemand: undefined })} /></td>
                  <td>{r.equipmentKw ? <NumCell label={`Equipment demand factor of ${r.name}`} value={r.equipmentDemand} placeholder="1" onSet={(v) => (v === undefined || v <= 1) && setRoom(r.id, { equipmentDemand: v })} /> : null}</td>
                </>}
                <td>{txt.power(x.connectedKw)}</td>
                <td>{txt.power(x.demandKw)}</td>
                <td>
                  <select className="bi-sel" aria-label={`DB serving ${r.name}`} value={r.boardId ?? ''} onChange={(e) => setRoom(r.id, { boardId: e.target.value || undefined })}>
                    <option value="">not set</option>
                    {project.boards.map((pb) => <option key={pb.id} value={pb.id}>{pb.id}</option>)}
                  </select>
                </td>
                <td><button className="icon-btn" title="Remove" aria-label={`Remove ${r.name}`} onClick={() => onInfo({ ...info, rooms: info.rooms.filter((y) => y.id !== r.id) })}><X size={14} aria-hidden /></button></td>
              </tr>
            );
          })}
          {!rooms.length && <tr><td colSpan={equipment ? 14 : 12} className="m">No rooms{level ? ' on this level' : ''} yet. Add them, or paste the area schedule from Excel.</td></tr>}
          {rooms.length > 0 && <tr className="bi-total"><td className="l">Total</td><td /><td /><td /><td /><td>{total.n}</td><td>{txt.size(total.a)}</td><td />{equipment && <><td>{txt.power(total.e)}</td><td /></>}<td>{txt.power(total.c)}</td><td>{txt.power(total.d)}</td><td /><td /></tr>}
        </tbody>
      </table>
      <p className="lg-hint">Rooms inside flats are on the Flats tab.</p>
    </>
  );
}
