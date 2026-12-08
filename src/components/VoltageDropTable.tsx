import { useMemo } from 'react';
import { boardVdPanel, vdTableRows, type VdFigures, type VdRow } from '../calc/voltageDrop';
import { txt } from '../util/format';
import type { Project } from '../types';

/** The columns of the table under the SLD's Voltage drop tab, as text for one cable (also what the tests read). */
export function vdRowCells(r: VdRow): string[] {
  return [r.feeder.id, `${r.from.id} → ${r.toName}`, txt.current(r.ib), `${r.feeder.cableCsaMm2} mm²`, String(r.feeder.lengthM), txt.pct(r.vdPct), txt.pct(r.totalPct), r.status === 'bad' ? '✕' : '✓'];
}

const HEADERS = ['Cable', 'From → to', 'Ib (A)', 'Size', 'Length (m)', 'Own (%)', 'Total (%)', 'Limit'];
const NUM = [2, 4, 5, 6];

/** Voltage drop of the cables of the Voltage drop tab, source to load, the worst path first; a click on a row selects the
 * cable on the drawing. With a board selected, a small panel above the table: the path from the transformer, the drop at its
 * busbar, its worst final circuit and the room left for final circuits under the one limit. Everything is read from the
 * drawing's figures (calc/voltageDrop.ts); no Run button. */
export function VoltageDropTable({ project, figures, selectedFeederId, selectedBoardId, onSelectFeeder }: {
  project: Project;
  figures: VdFigures;
  selectedFeederId: string | null;
  selectedBoardId: string | null;
  onSelectFeeder: (id: string) => void;
}) {
  const rows = useMemo(() => vdTableRows(figures), [figures]);
  const panel = useMemo(() => (selectedBoardId ? boardVdPanel(project, figures, selectedBoardId) : undefined), [project, figures, selectedBoardId]);
  const limit = figures.limitPct;
  return (
    <div className="tw">
      {panel && (
        <div className="pn" aria-label={`Voltage drop at ${panel.board.id}`}>
          <h3>{panel.board.id}: voltage drop from the transformer</h3>
          <dl className="kv">
            {panel.path.map((r) => <div key={r.feeder.id} style={{ display: 'contents' }}><dt>{r.feeder.id} {r.from.id} → {r.toName}</dt><dd className={r.status}>{txt.pct(r.vdPct)} %</dd></div>)}
            <dt>At {panel.board.id} busbar</dt><dd className={panel.atBusbarPct > limit ? 'bad' : ''}>{txt.pct(panel.atBusbarPct)} %</dd>
            {panel.worst && <><dt>Worst final circuit</dt><dd className={panel.worst.status}>{panel.worst.feeder.id}: {txt.pct(panel.worst.vdPct)} % → total {txt.pct(panel.worst.totalPct)} %</dd></>}
            <dt>Room left at {panel.board.id}</dt><dd className={panel.roomLeftPct < 0 ? 'bad' : ''}>{txt.pct(panel.roomLeftPct)} % for final circuits (limit {limit} %)</dd>
          </dl>
        </div>
      )}
      <table>
        <thead>
          <tr>{HEADERS.map((h, i) => <th key={h} className={NUM.includes(i) ? 'num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={HEADERS.length} className="m">No cables yet: draw a board and a cable to it on the SLD.</td></tr>}
          {rows.map((r) => {
            const c = vdRowCells(r);
            return (
              <tr key={r.feeder.id} className={selectedFeederId === r.feeder.id ? 'sel' : ''} onClick={() => onSelectFeeder(r.feeder.id)}>
                {c.slice(0, 7).map((v, i) => <td key={i} className={NUM.includes(i) ? 'num' : undefined}>{v}</td>)}
                <td className={`st ${r.status}`}>{c[7]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
