import { X } from 'lucide-react';
import { NumCell, TextCell } from './BuildingCells';
import type { BuildingInfo, Project, RoomRules, RoomType } from '../../types';
import { CAR_PARK_SPACE, loadRoomTypeLibrary, roomTypesOf, saveRoomTypeLibrary } from '../../calc/building';
import { benchOf, lpdOf, rulesOf } from '../../calc/buildingDesign';
import { laStandards, spaceOfRoomType, standardOf } from '../../calc/loadAssessment';
import { catalog } from '../../database/catalog';

const RULE_COLS: { key: keyof RoomRules; label: string; title?: string }[] = [
  { key: 'ltgM2PerPoint', label: 'Lighting m²/point', title: 'One lighting point per … m²' },
  { key: 's13M2PerPoint', label: '13 A socket m²/point', title: 'One 13 A socket per … m²' },
  { key: 'acM2PerUnit', label: 'A/C m²/unit', title: 'One split A/C per … m² (blank = none)' },
  { key: 'acKwPerUnit', label: 'A/C kW' },
  { key: 'wh', label: 'Water heater' },
  { key: 'cooker', label: 'Cooker' },
  { key: 'exfan', label: 'Exhaust fan' }
];

/** Room types in one grid: their load, the rules Generate DBs uses, the limits of the checks and the assessment space. */
export default function BuildingRoomTypesTab({ project, info, onInfo, onStatus }: { project: Project; info: BuildingInfo; onInfo: (i: BuildingInfo) => void; onStatus: (m: string) => void }) {
  const types = roomTypesOf(info);
  // The spaces of the density standard the load assessment reads (not memoised: the catalogue changes outside React state).
  const stdSpaces = standardOf(project.loadAssessment?.standard, laStandards()).spaces;
  const laSpaceIds = stdSpaces.filter((s, i) => stdSpaces.findIndex((x) => x.id === s.id) === i);
  const setTypes = (next: RoomType[]) => onInfo({ ...info, roomTypes: next });
  const setT = (id: string, patch: Partial<RoomType>) => setTypes(types.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const inFlats = (id: string) => (info.unitTypes ?? []).some((u) => u.rooms.some((r) => r.type === id));
  const addType = () => {
    let i = types.length + 1;
    while (types.some((t) => t.id === `type${i}`)) i++;
    setTypes([...types, { id: `type${i}`, label: `Type ${i}`, wPerM2: 20, demandFactor: 0.8 }]);
  };
  const saveLibrary = async () => {
    if (window.lvds?.database.write) {
      await window.lvds.database.write('roomTypes', types.map((t) => { const r = rulesOf(t); return { id: t.id, label: t.label, wPerM2: t.wPerM2, demandFactor: t.demandFactor, lux: t.lux ?? '', ltgM2PerPoint: r.ltgM2PerPoint ?? '', s13M2PerPoint: r.s13M2PerPoint ?? '', acM2PerUnit: r.acM2PerUnit ?? '', acKwPerUnit: r.acKwPerUnit ?? '', wh: r.wh ?? '', cooker: r.cooker ?? '', exfan: r.exfan ?? '', lpdMax: lpdOf(t) ?? '', benchWPerM2: benchOf(t) ?? '', laSpace: t.laSpace ?? '' }; }));
      onStatus('Saved to RoomTypes.xlsx (database) — backup in Backups/');
    } else onStatus(saveRoomTypeLibrary(types) ? 'Saved as your room type library on this computer' : 'Could not store the library');
  };
  const useLibrary = () => {
    const lib = catalog().roomTypes.length ? catalog().roomTypes : loadRoomTypeLibrary();
    if (!lib?.length) onStatus('No room type library yet — Save as my library, or fill RoomTypes.xlsx');
    else { setTypes(lib); onStatus(`Loaded ${lib.length} room types from your library`); }
  };
  return (
    <>
      <div className="lg-types">
        <span className="m">{info.roomTypes ? 'This project’s room types.' : 'Placeholder values, not authority figures: replace them with your own.'}</span>
        <span className="sp" />
        {info.roomTypes && <button className="chip sm" title="Go back to the starting room types" onClick={() => onInfo({ ...info, roomTypes: undefined })}>Placeholders</button>}
        <button className="chip sm" title="Load the room types from RoomTypes.xlsx (database)" onClick={useLibrary}>Use my library</button>
        <button className="chip sm" title="Write these room types to RoomTypes.xlsx (database): new projects start with them" onClick={() => void saveLibrary()}>Save as my library</button>
        <button className="chip sm" onClick={addType}>+ Type</button>
      </div>
      <table className="lg-table lg-cells bi-cells bi-types-grid">
        <thead>
          <tr><th rowSpan={2}>Type</th><th rowSpan={2}>Rooms</th><th colSpan={3}>Load</th><th colSpan={RULE_COLS.length}>Generate DBs</th><th colSpan={2}>Limits for the checks</th><th colSpan={2}>Load assessment</th><th rowSpan={2} /></tr>
          <tr><th>W/m²</th><th>Demand factor</th><th>Lux</th>{RULE_COLS.map((c) => <th key={c.key} title={c.title}>{c.label}</th>)}
            <th title="Lighting power density limit, W/m² (e.g. ASHRAE 90.1)">Lighting max W/m²</th><th title="Typical total W/m²: rooms far from it are flagged">Typical total W/m²</th>
            <th title="Which space of the load assessment the rooms of this type count as">Assessment space</th><th title="Of that space, in the density standard">Lighting / power / cooling W/m²</th></tr>
        </thead>
        <tbody>
          {types.map((t) => {
            const r = rulesOf(t), n = info.rooms.filter((x) => x.type === t.id).length, flats = inFlats(t.id);
            return (
              <tr key={t.id}>
                <td><TextCell label="Room type name" value={t.label} onSet={(v) => setT(t.id, { label: v })} /></td>
                <td>{n || (flats ? <span className="m">in flats</span> : 0)}</td>
                <td><NumCell unset label={`W/m² of ${t.label}`} value={t.wPerM2} onSet={(v) => v !== undefined && v >= 0 && setT(t.id, { wPerM2: v })} /></td>
                <td><NumCell unset label={`Demand factor of ${t.label}`} value={t.demandFactor} onSet={(v) => v !== undefined && v >= 0 && setT(t.id, { demandFactor: v })} /></td>
                <td><NumCell label={`Lux of ${t.label}`} value={t.lux} onSet={(v) => setT(t.id, { lux: v })} /></td>
                {RULE_COLS.map((c) => <td key={c.key}><NumCell label={`${c.label}, ${t.label}`} value={r[c.key]} onSet={(v) => setT(t.id, { rules: { ...r, [c.key]: v } })} /></td>)}
                <td><NumCell label={`Lighting max W/m² of ${t.label}`} value={lpdOf(t)} onSet={(v) => setT(t.id, { lpdMax: v })} /></td>
                <td><NumCell label={`Typical total W/m² of ${t.label}`} value={benchOf(t)} onSet={(v) => setT(t.id, { benchWPerM2: v })} /></td>
                <td>
                  <select className="bi-sel" value={t.laSpace ?? ''} onChange={(e) => setT(t.id, { laSpace: e.target.value || undefined })} aria-label={`Assessment space of ${t.label}`}>
                    <option value="">By name</option>
                    {laSpaceIds.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    <option value={CAR_PARK_SPACE}>Basement car park</option>
                    {t.laSpace && t.laSpace !== CAR_PARK_SPACE && !laSpaceIds.some((s) => s.id === t.laSpace) && <option value={t.laSpace}>{t.laSpace} (not in the standard)</option>}
                  </select>
                </td>
                <td className="m l bi-wrap">{(() => {
                  if (t.laSpace === CAR_PARK_SPACE || (!t.laSpace && t.id === 'parking')) return 'car park: lighting and fans';
                  const s = spaceOfRoomType(t, t.id, stdSpaces);
                  return s ? `${s.label}: ${s.ltg} / ${s.pwr} / ${s.clg}${s.dwelling ? ' · dwelling' : ''}` : 'no space: a row of its own';
                })()}</td>
                <td>{!n && !flats && <button className="icon-btn" title="Remove" onClick={() => setTypes(types.filter((x) => x.id !== t.id))} aria-label={`Remove ${t.label}`}><X size={14} aria-hidden /></button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
