import { X } from 'lucide-react';
import { Fragment, useState } from 'react';
import { NumCell, TextCell } from './BuildingCells';
import { saveUnitTypesToLibrary, UnitLibraryDialog } from './BuildingReuse';
import type { BuildingInfo, MeterType, ProjectBuilding, UnitType } from '../../types';
import { METER_TYPES } from '../../types';
import { roomTypesOf } from '../../calc/building';
import { txt } from '../../util/format';

/** Flat / tenant layouts: the rooms of each unit type, its meter and its load. */
export default function BuildingUnitsTab({ info, b, onInfo, onStatus }: { info: BuildingInfo; b: ProjectBuilding; onInfo: (i: BuildingInfo) => void; onStatus: (m: string) => void }) {
  const types = roomTypesOf(info);
  const [picking, setPicking] = useState(false);
  const units = info.unitTypes ?? [];
  const set = (next: UnitType[]) => onInfo({ ...info, unitTypes: next });
  const setU = (id: string, patch: Partial<UnitType>) => set(units.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  const setR = (u: UnitType, i: number, patch: Partial<UnitType['rooms'][number]>) => setU(u.id, { rooms: u.rooms.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const add = () => {
    let n = units.length + 1;
    while (units.some((u) => u.id === `U${n}`)) n++;
    const t = (id: string) => types.find((x) => x.id === id)?.id ?? types.find((x) => x.id === 'apartment')?.id ?? types[0]?.id ?? 'apartment';
    set([...units, { id: `U${n}`, name: n === 1 ? '2BR apartment' : `Unit type ${n}`, rooms: [
      { name: 'Living / dining', type: t('living'), areaM2: 35 }, { name: 'Bedroom 1', type: t('bedroom'), areaM2: 16 }, { name: 'Bedroom 2', type: t('bedroom'), areaM2: 14 },
      { name: 'Kitchen', type: t('kitchen'), areaM2: 10 }, { name: 'Bathroom 1', type: t('bathroom'), areaM2: 5 }, { name: 'Bathroom 2', type: t('bathroom'), areaM2: 4 }] }]);
  };
  const used = (id: string) => info.buildings.some((x) => x.levels.some((l) => l.units?.some((u) => u.unitTypeId === id)));
  const placed = (id: string) => b.levels.reduce((s, l) => s + (l.units ?? []).filter((u) => u.unitTypeId === id).reduce((a, u) => a + u.count, 0) * Math.max(1, l.count ?? 1), 0);
  return (
    <>
      <div className="lg-types">
        <span className="m">A layout is entered once and placed on levels (Building and levels, Flats / floor). Each flat gets its own DB and meter.</span>
        <span className="sp" />
        <button className="chip sm" title="Add layouts from your library (UnitTypes.xlsx in the database)" onClick={() => setPicking(true)}>From library…</button>
        <button className="chip sm" disabled={!units.length} title="Write these layouts to your library (UnitTypes.xlsx): same name updates, new ones are added" onClick={() => void saveUnitTypesToLibrary(units, onStatus)}>Save to library</button>
        <button className="chip sm" onClick={add}>+ Unit type</button>
      </div>
      <table className="lg-table lg-cells bi-cells">
        <thead><tr><th>Unit type</th><th>Meter</th><th>Room</th><th>Type</th><th>Area (m²)</th><th /><th>Area / flat (m²)</th><th>Connected / flat (kW)</th><th>Demand / flat (kW)</th><th>Flats in the building</th><th /></tr></thead>
        <tbody>
          {units.map((u) => {
            const span = u.rooms.length + 1;
            const sum = u.rooms.reduce((s, r) => { const t = types.find((x) => x.id === r.type), c = (r.areaM2 * (t?.wPerM2 ?? 0)) / 1000; return { a: s.a + r.areaM2, c: s.c + c, d: s.d + c * (t?.demandFactor ?? 1) }; }, { a: 0, c: 0, d: 0 });
            const lead = <>
              <td rowSpan={span} className="bi-tall"><TextCell label="Unit type name" value={u.name} bold onSet={(v) => setU(u.id, { name: v })} /></td>
              <td rowSpan={span} className="bi-tall">
                <select className="bi-sel" aria-label={`Meter of ${u.name}`} value={u.meter ?? ''} onChange={(e) => setU(u.id, { meter: (e.target.value || undefined) as MeterType | undefined })} title="kWh meter on the unit's incomer">
                  <option value="">By load</option>{METER_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </td>
            </>;
            const tail = <>
              <td rowSpan={span} className="lg-m">{txt.size(sum.a)}</td><td rowSpan={span} className="lg-m">{txt.power(sum.c)}</td><td rowSpan={span} className="lg-m">{txt.power(sum.d)}</td><td rowSpan={span} className="lg-m">{placed(u.id) || '—'}</td>
              <td rowSpan={span} className="bi-mid"><button className="icon-btn" disabled={used(u.id)} title={used(u.id) ? 'Placed on a level: remove it there first' : 'Remove'} aria-label={`Remove ${u.name}`} onClick={() => set(units.filter((x) => x.id !== u.id))}><X size={14} aria-hidden /></button></td>
            </>;
            return (
              <Fragment key={u.id}>
                {u.rooms.map((r, i) => (
                  <tr key={i}>
                    {i === 0 && lead}
                    <td><TextCell label={`Room of ${u.name}`} value={r.name} onSet={(v) => setR(u, i, { name: v })} /></td>
                    <td><select className="bi-sel" aria-label={`Type of ${r.name}, ${u.name}`} value={r.type} onChange={(e) => setR(u, i, { type: e.target.value })}>{types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}{!types.some((t) => t.id === r.type) && <option value={r.type}>{r.type} (unknown)</option>}</select></td>
                    <td><NumCell label={`Area of ${r.name}, ${u.name}`} value={r.areaM2} onSet={(v) => v && v > 0 && setR(u, i, { areaM2: v })} /></td>
                    <td><button className="icon-btn" title="Remove" aria-label={`Remove ${r.name} from ${u.name}`} onClick={() => setU(u.id, { rooms: u.rooms.filter((_, k) => k !== i) })}><X size={14} aria-hidden /></button></td>
                    {i === 0 && tail}
                  </tr>
                ))}
                <tr>{!u.rooms.length && lead}<td colSpan={4} className="l"><button className="linkish" onClick={() => setU(u.id, { rooms: [...u.rooms, { name: 'Room', type: u.rooms[0]?.type ?? types[0]?.id ?? 'apartment', areaM2: 12 }] })}>+ Room</button></td>{!u.rooms.length && tail}</tr>
              </Fragment>
            );
          })}
          {!units.length && <tr><td colSpan={11} className="m">No unit types yet, e.g. Studio, 1BR, 2BR, 3BR, shop.</td></tr>}
        </tbody>
      </table>
      {picking && <UnitLibraryDialog info={info} onClose={() => setPicking(false)} onAdd={(next, m) => { set(next); setPicking(false); onStatus(m); }} />}
    </>
  );
}
