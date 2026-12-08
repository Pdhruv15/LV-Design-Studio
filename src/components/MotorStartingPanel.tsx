import { STARTERS, starterInfo, starterOf } from '../calc/motor';
import { DEFAULT_START_PF, firstPassingStarter, startMultipleOf, startPfOf, type MotorStartFigures } from '../calc/motorStarting';
import { fmtFixed } from '../util/format';
import type { Feeder, Project } from '../types';

/** The inspector of a motor on the Motor starting tab: its starter, the start current (× Ir) and the start power factor, both
 * as typed or as the defaults, the dips on each source it can start on, and the starter that would pass. */
export default function MotorStartingPanel({ project, feeder, figures, onChange }: {
  project: Project;
  feeder: Feeder;
  figures: MotorStartFigures;
  onChange: (patch: Partial<Feeder>) => void;
}) {
  const rows = figures.byFeeder[feeder.id] ?? [];
  const failing = rows.some((r) => !r.ok);
  const suggested = failing ? firstPassingStarter(project, feeder) : undefined;
  const dipCell = (r: (typeof rows)[number]) => `busbar ${fmtFixed(r.busbarDipPct, 1)} % · terminals ${fmtFixed(r.terminalDipPct, 1)} % ${r.ok ? '✓' : '✕'}`;
  return (
    <div className="pn" aria-label={`Motor starting: ${feeder.id}`}>
      <h3>{feeder.id}: motor starting <span className="m">{feeder.loadKw} kW on {feeder.boardId}</span></h3>
      <div className="form-kv">
        <label>Starter
          <select value={starterOf(feeder)} onChange={(e) => onChange({ starter: e.target.value as Feeder['starter'], starterSuggested: undefined })}>
            {STARTERS.map((s) => <option key={s.value} value={s.value} title={s.title}>{s.label}</option>)}
          </select>
        </label>
        <label>Start current (× Ir)<input type="number" step="0.1" min="0.5" max="12" placeholder={String(starterInfo(starterOf(feeder)).multiple)} value={feeder.startMultiple ?? ''}
          onChange={(e) => onChange({ startMultiple: e.target.value === '' ? undefined : +e.target.value })} /></label>
        <label>Start power factor<input type="number" step="0.05" min="0.1" max="1" placeholder={String(DEFAULT_START_PF)} value={feeder.startPf ?? ''}
          onChange={(e) => onChange({ startPf: e.target.value === '' ? undefined : +e.target.value })} /></label>
      </div>
      <dl className="kv">
        <dt>Start current</dt>
        <dd>{rows[0] ? `${fmtFixed(rows[0].startA, 0)} A (${+startMultipleOf(feeder).toFixed(2)} × ${fmtFixed(rows[0].ratedA, 0)} A), power factor ${startPfOf(feeder)}` : '—'}</dd>
        {rows.map((r) => <div key={r.on} style={{ display: 'contents' }}><dt>On {r.source}</dt><dd className={r.ok ? 'ok' : 'bad'}>{dipCell(r)}</dd></div>)}
        {failing && <><dt>Suggested</dt><dd>{suggested ? `${starterInfo(suggested.starter).label} → ${fmtFixed(suggested.terminalDipPct, 1)} % at the terminals ✓${feeder.starterSuggested ? ' (suggested)' : ''}` : 'no starter brings the dips within the limits'}</dd></>}
      </dl>
    </div>
  );
}
