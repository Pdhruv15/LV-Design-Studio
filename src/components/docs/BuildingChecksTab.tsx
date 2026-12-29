import { useMemo, useState } from 'react';
import type { BuildingInfo, Project, ProjectBuilding } from '../../types';
import { buildingCount, roomTypesOf, surplusDbs, type DbCheck } from '../../calc/building';
import { floorLoads, unitLoads, type RoomDensity } from '../../calc/buildingDesign';
import { AssessmentLine } from './LoadAssessmentLink';
import { ConceptToDesignTable } from './ConceptToDesign';
import { txt } from '../../util/format';

const f0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const f1 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** Names of the room types the project uses that have no W/m² or demand factor yet, or are not on its list: their rooms count as no load. */
export function unsetTypes(info: BuildingInfo): string[] {
  const types = roomTypesOf(info);
  const used = new Set([...info.rooms.map((r) => r.type), ...(info.unitTypes ?? []).flatMap((u) => u.rooms.map((r) => r.type))]);
  return [...used].flatMap((id) => { const t = types.find((x) => x.id === id); return !t ? [`${id} (not on the list)`] : !t.wPerM2 || !t.demandFactor ? [t.label] : []; });
}

/** Connected (and demand) load of each floor, W/m² of its gross area when it is entered. */
function FloorChart({ project, b }: { project: Project; b: ProjectBuilding }) {
  const data = useMemo(() => floorLoads(project, b.id), [project, b.id]).filter((f) => f.connectedKw > 0);
  if (!data.length) return <p className="m">No designed load on this building's floors yet. Generate the DBs, or choose the DB serving each room.</p>;
  const density = data.some((f) => f.grossM2 > 0);
  const of = (f: (typeof data)[number], kw: number) => (density ? (f.grossM2 ? (kw * 1000) / f.grossM2 : 0) : kw);
  const top = Math.max(1, ...data.map((f) => of(f, f.connectedKw)));
  return (
    <>
      <div className="bi-chart" role="img" aria-label="Load per floor">
        {[...data].reverse().map((f) => (
          <div key={f.floor.tag} className="bi-bar-row" title={`${f.floor.name}: ${txt.power(f.connectedKw)} kW connected, ${txt.power(f.demandKw)} kW demand${f.grossM2 ? `, ${f1((f.connectedKw * 1000) / f.grossM2)} W/m²` : ''}`}>
            <span className="bi-bar-lbl">{f.floor.tag}</span>
            <span className="bi-bar-track"><span className="bi-bar-fill" style={{ width: `${Math.max(1, (of(f, f.connectedKw) / top) * 100)}%` }} /><span className="bi-bar-dem" style={{ width: `${(of(f, f.demandKw) / top) * 100}%` }} /></span>
            <span className="bi-bar-val">{density ? `${f1(of(f, f.connectedKw))} W/m²` : `${txt.power(f.connectedKw)} kW`}</span>
          </div>
        ))}
      </div>
      <p className="lg-hint">{density ? 'Connected W/m² of each floor’s gross area; the solid part is demand.' : 'Connected kW per floor; enter the gross area per floor for W/m².'}</p>
    </>
  );
}

/** Everything that compares figures: DBs against rooms, concept to design, load per floor, rooms against their limits, flats and meters. */
export default function BuildingChecksTab({ project, info, b, checks, rooms, laTypeId, onChange, onStatus, onOpen }: {
  project: Project; info: BuildingInfo; b: ProjectBuilding; checks: DbCheck[]; rooms: RoomDensity[]; laTypeId?: string;
  onChange: (p: Project) => void; onStatus: (m: string) => void; onOpen?: () => void;
}) {
  const units = useMemo(() => unitLoads(project, b.id), [project, b.id]);
  const [allRooms, setAllRooms] = useState(false);
  const [allUnits, setAllUnits] = useState(false);
  const flagged = rooms.filter((r) => r.status === 'warn');
  const shownRooms = allRooms ? rooms : flagged;
  const unset = unsetTypes(info), surplus = surplusDbs(project, b);
  const meters = Object.entries(units.reduce<Record<string, number>>((a, u) => { if (u.meter) a[u.meter] = (a[u.meter] ?? 0) + 1; return a; }, {})).map(([m, n]) => `${n} × ${m}`).join(', ');
  return (
    <div className="bi-two">
      <div>
        {unset.length > 0 && <p className="la-flag warn">No W/m² or demand factor yet for {unset.join(', ')}: their rooms count as no load. Set them on the Room types tab.</p>}
        {surplus.length > 0 && <p className="la-flag warn">{surplus.length} DBs of buildings no longer counted are still in the project and its loads ({surplus.slice(0, 3).join(', ')}{surplus.length > 3 ? '…' : ''}): delete them on the System diagram if you do not need them.</p>}
        {buildingCount(b) > 1 && <p className="m">{buildingCount(b)} identical buildings: these checks are for the first one.</p>}
        <h4 className="bi-h">DBs against the rooms they serve <span className="m">within ± 30 % is fine</span></h4>
        {checks.length ? (
          <table className="lg-table bi-ck">
            <thead><tr><th>DB</th><th>Rooms</th><th>Area (m²)</th><th>Expected (kW)</th><th>Designed (kW)</th><th>Designed W/m²</th><th>Designed / expected</th><th>Result</th></tr></thead>
            <tbody>
              {checks.map((c) => (
                <tr key={c.boardId}>
                  <td className="l"><b>{c.boardId}</b></td>
                  <td className="l bi-wrap">{c.rooms.map((x) => x.room.name).slice(0, 4).join(', ')}{c.rooms.length > 4 ? ` +${c.rooms.length - 4}` : ''}</td>
                  <td>{txt.size(c.areaM2)}</td><td>{txt.power(c.expectedKw)}</td><td>{txt.power(c.scheduledKw)}</td><td>{txt.fixed(c.wPerM2, 1)}</td>
                  <td>{c.ratio === undefined ? '—' : `${txt.loading(c.ratio * 100)} %`}</td>
                  <td className={`st ${c.ratio === undefined ? '' : c.status}`}>{c.ratio === undefined ? '—' : c.status === 'ok' ? 'OK' : 'Check'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="m">Choose the DB serving each room on the Rooms tab to compare them.</p>}
        <ConceptToDesignTable project={project} grid heading={<h4 className="bi-h">Concept to design <span className="m">whole project: the assessment, the rooms and the load schedules</span></h4>} />
        <AssessmentLine project={project} use={b.use} laTypeId={laTypeId} onChange={onChange} onStatus={onStatus} onOpen={onOpen} />
      </div>
      <div>
        <h4 className="bi-h">Connected load per floor</h4>
        <FloorChart project={project} b={b} />
        {rooms.length > 0 && <>
          <h4 className="bi-h">Rooms outside their limits <span className="m">{flagged.length} of {rooms.length} rooms checked</span><span className="sp" /><button className="chip sm" aria-pressed={allRooms} onClick={() => setAllRooms(!allRooms)}>Show all</button></h4>
          {shownRooms.length > 0 ? (
            <table className="lg-table bi-ck">
              <thead><tr><th>Room</th><th>Floor</th><th>DB</th><th>Area (m²)</th><th>Lighting W/m²</th><th>Max</th><th>Power (W)</th><th>A/C (W)</th><th>Total W/m²</th><th>Typical</th><th>Result</th></tr></thead>
              <tbody>
                {shownRooms.slice(0, 80).map((r) => (
                  <tr key={`${r.db}-${r.key}`}>
                    <td className="l">{r.name}</td><td>{r.floor}</td><td>{r.db}</td><td>{txt.size(r.areaM2)}</td>
                    <td className={r.lpdMax && r.lpd > r.lpdMax ? 'warn' : ''}>{f1(r.lpd)}</td><td className="m">{r.lpdMax ?? '—'}</td>
                    <td>{f0(r.powerW)}</td><td>{f0(r.acW)}</td><td>{f1(r.wPerM2)}</td><td className="m">{r.expectedWPerM2 ?? '—'}</td>
                    <td className={`bi-wrap ${r.status}`}>{r.note ?? 'OK'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="ok">All rooms are within their limits.</p>}
          {shownRooms.length > 80 && <p className="lg-hint">The first 80 of {shownRooms.length} rooms.</p>}
          <p className="lg-hint">Lighting against the room type's limit (e.g. ASHRAE 90.1); total against its typical W/m² (½ to 1½ times). The limits are placeholders: set yours on Room types.</p>
        </>}
        {units.length > 0 && <>
          <h4 className="bi-h">Flats and meters <span className="m">{units.length} flats{meters ? ` · ${meters}` : ''}</span><span className="sp" />{units.length > 12 && <button className="chip sm" aria-pressed={allUnits} onClick={() => setAllUnits(!allUnits)}>Show all</button>}</h4>
          <table className="lg-table bi-ck">
            <thead><tr><th>Flat</th><th>Unit type</th><th>DB</th><th>Meter</th><th>Connected (kW)</th></tr></thead>
            <tbody>{(allUnits ? units : units.slice(0, 12)).map((u) => <tr key={u.db}><td>{u.unit}</td><td className="l">{u.type}</td><td>{u.db}</td><td>{u.meter ?? '—'}</td><td>{txt.power(u.connectedKw)}</td></tr>)}</tbody>
          </table>
        </>}
      </div>
    </div>
  );
}
