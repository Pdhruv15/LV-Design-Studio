import { useMemo } from 'react';
import type { Project } from '../../types';
import { couplerPositions, positionLoading } from '../../calc/couplerPositions';
import { txt } from '../../util/format';

/** Main boards joined by bus couplers: loading, coupler current and fault level in each position the interlock allows. */
export function CouplerPositionsTable({ project }: { project: Project }) {
  const groups = useMemo(() => couplerPositions(project), [project]);
  if (!groups.length) return null;
  return (
    <section className="card txg-card">
      <div className="txg-head"><h4>Incomers and couplers: allowed positions</h4></div>
      {groups.map((g) => (
        <div key={g.boards.join()}>
          <p><b>{g.boards.join(', ')}</b> · {g.interlock ? `Interlock ${g.interlock.id}: ${g.interlock.closed} of ${g.interlock.of} closed` : 'No interlock'}</p>
          <table className="txg-table">
            <thead><tr><th>Position</th><th>Transformer loading</th><th>Coupler</th><th>Highest fault level</th><th>Result</th></tr></thead>
            <tbody>
              {g.positions.map((x) => (
                <tr key={x.text}>
                  <td>{x.text}</td>
                  <td>{x.sources.map((s) => <div key={s.tag}>{x === g.worstLoading && s.loadingPct === positionLoading(x) ? <b>{s.tag}: {txt.loading(s.loadingPct)} %</b> : `${s.tag}: ${txt.loading(s.loadingPct)} %`} ({txt.power(s.demandKva)} of {s.kva} kVA)</div>)}</td>
                  <td>{x.coupler ? `${x.coupler.id}: ${x.coupler.currentA === undefined ? '—' : `${txt.current(x.coupler.currentA)} A`} of ${x.coupler.ratingA} A` : 'Open'}</td>
                  <td>{!Number.isFinite(x.faultKa) ? '—' : x === g.worstFault ? <b>{x.faultKa.toFixed(1)} kA at {x.faultBoard}</b> : `${x.faultKa.toFixed(1)} kA at ${x.faultBoard}`}</td>
                  <td className={x.status}>{x.problems.length ? x.problems.map((p) => <div key={p}>{p}</div>) : 'OK'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <p className="m">The highest loading and the highest fault level, in bold, govern. One transformer out at a time. Click a coupler on the single line diagram to change its poles, rating or interlock.</p>
    </section>
  );
}
