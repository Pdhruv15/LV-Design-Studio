import { useMemo } from 'react';
import { riseLightLoadPct, signedPct, vdCases } from '../calc/voltageRise';
import type { Project } from '../types';

/** The two cases under the Voltage drop tab's table, shown only when a PV, battery or wind circuit is drawn: the drop with full load
 * and the generation off, and the rise with light load and every generation circuit at its full output. The light load and the rise
 * limit (a free figure on the Source) are typed here and saved through the callbacks (blank = back to the default / no limit). */
export function PvRiseCases({ project, onLightLoad, onRiseLimit }: {
  project: Project;
  onLightLoad: (pct: number | undefined) => void;
  onRiseLimit: (pct: number | undefined) => void;
}) {
  const cases = useMemo(() => vdCases(project), [project]);
  if (!cases) return null;
  const { drop, rise } = cases;
  const num = (v: string) => (v.trim() === '' || Number.isNaN(+v) || +v < 0 ? undefined : +v);
  const at = (id: string) => (id === cases.boardId ? '' : ` (${id})`);
  return (
    <div className="tw" aria-label="PV rise cases">
      <table>
        <thead>
          <tr>
            <th>Case</th><th>Loads</th><th>PV / battery</th>
            <th className="num">{cases.boardId} (%)</th><th className="num">Worst (%)</th><th>Limit</th><th>Result</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><b>Drop</b></td><td>Full (demand factors)</td><td>Off</td>
            <td className="num">{signedPct(drop.boardPct[cases.boardId] ?? 0)}</td>
            <td className="num">{signedPct(drop.worstPct)}{at(drop.worstAt)}</td>
            <td>{cases.dropLimitPct} % drop</td>
            <td className={`st ${cases.dropOk ? 'ok' : 'bad'}`}>{cases.dropOk ? '✓' : '✕'}</td>
          </tr>
          <tr>
            <td><b>Rise</b></td>
            <td>Light, <input type="number" aria-label="Light load (% of full)" step="5" min="0" max="100" style={{ width: 64 }} value={project.vdRiseLightLoadPct ?? ''} placeholder={String(riseLightLoadPct({}))}
              onChange={(e) => onLightLoad(num(e.target.value))} /> % of full</td>
            <td>Full export</td>
            <td className="num">{signedPct(rise.boardPct[cases.boardId] ?? 0)}</td>
            <td className="num">{signedPct(rise.worstPct)}{at(rise.worstAt)}</td>
            <td>Rise limit on the Source, <input type="number" aria-label="Rise limit (%)" step="0.5" min="0" style={{ width: 64 }} value={cases.riseLimitPct ?? ''} placeholder="—"
              onChange={(e) => onRiseLimit(num(e.target.value))} /> %</td>
            <td className={`st ${cases.riseOk === undefined ? 'm' : cases.riseOk ? 'ok' : 'bad'}`}>{cases.riseOk === undefined ? 'no limit set' : cases.riseOk ? '✓' : '✕'}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
