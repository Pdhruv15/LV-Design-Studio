import { useMemo } from 'react';
import { faultPointResults, type FaultPointResult } from '../calc/faultPoints';
import { txt } from '../util/format';
import type { Project } from '../types';

const pu3 = (v: number): string => (Number.isFinite(v) ? v.toFixed(3) : '—');

/** The cells of one fault point row, as text: the figures of the short circuit study's "Fault points" table
 * (src/docs/studyReport.ts), read live from the drawing. A mark with no result has the reason instead of figures. */
export function faultRowCells(r: FaultPointResult): string[] {
  const place = `${r.point.name ? `${r.point.name}: ` : ''}${r.place}`;
  if (r.problem) return [r.point.id, place, `No result: ${r.problem}`];
  return [r.point.id, place, String(+r.kv.toFixed(3)), txt.fault(r.ikKa), r.ikMinKa !== undefined ? txt.fault(r.ikMinKa) : '—', txt.fault(r.ipKa), Number.isFinite(r.xr) ? r.xr.toFixed(1) : '—', pu3(r.pu.z), r.earthKa !== undefined ? txt.fault(r.earthKa) : '—', r.fedBy?.length ? r.fedBy.map((b) => `${b.label} ${b.ka.toFixed(1)}`).join(' · ') : '—'];
}

const HEADERS = ['Point', 'Place', 'kV', 'Ik″ 3-phase (kA)', 'Ik min (kA)', 'ip (kA)', 'X/R', 'Z (p.u.)', 'Line-earth, minimum (kA)', 'Fed by'];
const NUM = [2, 3, 4, 5, 6, 7, 8];

/** Fault table of a short circuit study project, under the SLD: one row per fault mark; a click on a row selects the
 * mark on the drawing. No Run button: it is computed from the drawing, as the labels are. */
export function FaultPointsTable({ project, selectedId, onSelect }: { project: Project; selectedId: string | null; onSelect: (id: string) => void }) {
  const rows = useMemo(() => faultPointResults(project), [project]);
  return (
    <div className="tw">
      <table>
        <thead>
          <tr>{HEADERS.map((h, i) => <th key={h} className={NUM.includes(i) ? 'num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={HEADERS.length} className="m">No fault points yet: use the Fault point tool on the SLD tab.</td></tr>}
          {rows.map((r) => {
            const c = faultRowCells(r);
            return (
              <tr key={r.point.id} className={selectedId === r.point.id ? 'sel' : ''} onClick={() => onSelect(r.point.id)}>
                <td>{c[0]}</td>
                <td>{c[1]}</td>
                {r.problem ? <td className="st warn" colSpan={HEADERS.length - 2}>{c[2]}</td> : c.slice(2).map((v, i) => <td key={i} className={NUM.includes(i + 2) ? 'num' : undefined}>{v}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
