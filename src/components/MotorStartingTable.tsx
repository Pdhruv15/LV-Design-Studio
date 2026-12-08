import { useMemo } from 'react';
import type { MotorStartFigures, MotorStartRow } from '../calc/motorStarting';
import { starterInfo } from '../calc/motor';
import { fmtFixed } from '../util/format';

/** The columns of the table under the SLD's Motor starting tab, as text for one start (also what the tests read). */
export function msRowCells(r: MotorStartRow): string[] {
  return [
    r.feeder.id, r.boardId, fmtFixed(r.feeder.loadKw, 0), `${starterInfo(r.starter).short}${r.feeder.starterSuggested ? ' (suggested)' : ''}`, fmtFixed(r.startA, 0), r.source,
    fmtFixed(r.busbarDipPct, 1), fmtFixed(r.terminalDipPct, 1), `${+r.busbarLimitPct.toFixed(1)} / ${+r.terminalLimitPct.toFixed(1)}`, r.ok ? '✓' : '✕'
  ];
}

const HEADERS = ['Motor', 'Board', 'kW', 'Starter', 'Ist (A)', 'Start on', 'Busbar dip (%)', 'Terminals dip (%)', 'Limit busbar / terminals (%)', 'Result'];
const NUM = [2, 4, 6, 7];

/** Each motor on each source it can start on, alone with the others running, the worst terminal dip first; a click on a row selects
 * the motor on the drawing. Everything is read from the figures (calc/motorStarting.ts); there is no Run button. */
export function MotorStartingTable({ figures, selectedFeederId, onSelectFeeder }: {
  figures: MotorStartFigures;
  selectedFeederId: string | null;
  onSelectFeeder: (id: string) => void;
}) {
  const rows = useMemo(() => figures.rows, [figures]);
  return (
    <div className="tw">
      <table>
        <thead>
          <tr>{HEADERS.map((h, i) => <th key={h} className={NUM.includes(i) ? 'num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={HEADERS.length} className="m">No motors yet: drop a motor on a busbar on the SLD.</td></tr>}
          {rows.map((r) => {
            const c = msRowCells(r);
            return (
              <tr key={`${r.feeder.id}:${r.on}`} className={selectedFeederId === r.feeder.id ? 'sel' : ''} onClick={() => onSelectFeeder(r.feeder.id)}>
                {c.slice(0, 9).map((v, i) => <td key={i} className={NUM.includes(i) ? 'num' : undefined}>{v}</td>)}
                <td className={`st ${r.ok ? 'ok' : 'bad'}`}>{c[9]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
