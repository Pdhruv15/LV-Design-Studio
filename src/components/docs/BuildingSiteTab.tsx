import { NumCell, TextCell } from './BuildingCells';
import { BuildingTypeSelect, quantityOf } from './BuildingLevelsTab';
import type { BuildingInfo, ProjectBuilding } from '../../types';
import { buildingCount, summarizeBuilding } from '../../calc/building';
import type { BuildingType } from '../../calc/buildingTypes';
import { txt } from '../../util/format';

/** The site: every building with its quantity, one building and all of them. */
export function siteTotals(info: BuildingInfo) {
  const rows = info.buildings.map((b) => { const s = summarizeBuilding(info, b), n = buildingCount(b); return { b, s, n, gfaM2: s.gfaM2 * n, roomsM2: s.roomsM2 * n, connectedKw: s.connectedKw * n, demandKw: s.demandKw * n }; });
  const sum = (of: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + of(r), 0);
  return { rows, buildings: sum((r) => r.n), gfaM2: sum((r) => r.gfaM2), roomsM2: sum((r) => r.roomsM2), connectedKw: sum((r) => r.connectedKw), demandKw: sum((r) => r.demandKw) };
}

/** Site: the first tab once the project has more than one building. */
export default function BuildingSiteTab({ site, types, onBuilding, onType, onNewType, onShow }: {
  site: ReturnType<typeof siteTotals>; types: BuildingType[]; onBuilding: (id: string, patch: Partial<ProjectBuilding>) => void;
  onType: (id: string, t: BuildingType) => void; onNewType: (id: string) => void; onShow: (id: string) => void;
}) {
  const area = (v: number) => (v ? txt.size(v) : '—'), kw = (v: number) => (v ? txt.power(v) : '—');
  return (
    <>
      <table className="lg-table lg-cells bi-cells">
        <thead>
          <tr><th rowSpan={2}>Building</th><th rowSpan={2}>Building type</th><th rowSpan={2} title="Identical buildings, entered once">Quantity</th><th colSpan={3}>One building</th><th colSpan={3}>All of them</th><th rowSpan={2} /></tr>
          <tr><th>GFA (m²)</th><th>Connected (kW)</th><th>Demand (kW)</th><th>GFA (m²)</th><th>Connected (kW)</th><th>Demand (kW)</th></tr>
        </thead>
        <tbody>
          {site.rows.map((r) => (
            <tr key={r.b.id}>
              <td><TextCell label={`Name of ${r.b.name}`} value={r.b.name} onSet={(v) => onBuilding(r.b.id, { name: v })} /></td>
              <td><BuildingTypeSelect b={r.b} types={types} label={`Building type of ${r.b.name}`} onType={(t) => onType(r.b.id, t)} onNewType={() => onNewType(r.b.id)} /></td>
              <td><NumCell label={`Quantity of ${r.b.name}`} value={r.n} onSet={(v) => onBuilding(r.b.id, { count: quantityOf(v) })} /></td>
              <td>{area(r.s.gfaM2)}</td><td>{kw(r.s.connectedKw)}</td><td>{kw(r.s.demandKw)}</td>
              <td>{area(r.gfaM2)}</td><td>{kw(r.connectedKw)}</td><td>{kw(r.demandKw)}</td>
              <td><button className="linkish" aria-label={`Open ${r.b.name}`} onClick={() => onShow(r.b.id)}>Open</button></td>
            </tr>
          ))}
          <tr className="bi-total"><td className="l">Site total</td><td /><td>{site.buildings}</td><td /><td /><td /><td>{area(site.gfaM2)}</td><td>{kw(site.connectedKw)}</td><td>{kw(site.demandKw)}</td><td /></tr>
        </tbody>
      </table>
      <p className="lg-hint">Diversity between buildings is applied in Load assessment, not here.</p>
    </>
  );
}
