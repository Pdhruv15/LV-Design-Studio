import { useMemo } from 'react';
import type { Project } from '../types';
import { ATS_S, GEN_S, riserLayout, truncateScheduleText, TX_S, U, type RiserLayout, type RiserScheduleRow } from './riserLayout';
import { PANEL_SYMBOL_IDS, Sym, SYM_SCALE, SYMBOLS } from './symbolLibrary';
import { legendLineY, legendPxFor, legendRows } from './legendLayout';
import { fmtFixed } from '../util/format';

const SCHEDULE_HEADERS = ['FLOOR', 'BOARD', 'TCL kW', 'DF', 'MD kW', 'TAP-OFF A', 'MCCB A', 'Isc kA', 'Vd %'] as const;

const scheduleCells = (r: RiserScheduleRow): string[] => [
  r.floor,
  truncateScheduleText(r.board, 48),
  fmtFixed(r.tclKw, 1),
  fmtFixed(r.df, 2),
  fmtFixed(r.mdKw, 1),
  fmtFixed(r.tapOffA, 0),
  fmtFixed(r.mccbA, 0),
  fmtFixed(r.iscKa, 2),
  fmtFixed(r.vdPct, 2)
];

/** The riser diagrams' symbols, from the symbol library; the trunking and tap-off are drawn from the unit U. */
export const RiserSym = {
  tx: (x: number, y: number, level = false) => (
    <g transform={level ? `rotate(90 ${x} ${y})` : undefined}><Sym id="tx" x={x} y={y} s={TX_S} /></g>
  ),
  gen: (x: number, y: number) => (
    <Sym id="gen" x={x} y={y} s={GEN_S} />
  ),
  /** The load side at the top, the mains straight below it and the generator beside the mains; `level`: load on the right, mains on the left, generator from below. */
  ats: (x: number, y: number, level = false) => (
    <g transform={level ? `rotate(90 ${x} ${y})` : undefined}><Sym id="ats" x={x} y={y} s={ATS_S} flip /></g>
  ),
  tap: (x: number, y: number) => <rect x={x - 0.3 * U} y={y - 0.3 * U} width={0.6 * U} height={0.6 * U} className="sym" />,
  bus: (x: number, y1: number, y2: number) => (
    <g className="riser-bus"><line x1={x - 0.18 * U} y1={y1} x2={x - 0.18 * U} y2={y2} /><line x1={x + 0.18 * U} y1={y1} x2={x + 0.18 * U} y2={y2} /></g>
  )
};

export const RISER_LEGEND: { key: string; label: string; draw: (x: number, y: number) => JSX.Element }[] = [
  { key: 'tx', label: 'Transformer', draw: (x, y) => <Sym id="tx" x={x} y={y} s={SYM_SCALE.legend} /> },
  { key: 'gen', label: 'Standby generator', draw: (x, y) => <Sym id="gen" x={x} y={y} s={SYM_SCALE.legend} /> },
  { key: 'ats', label: 'Changeover (ATS)', draw: (x, y) => RiserSym.ats(x - 4, y) },
  ...PANEL_SYMBOL_IDS.map((id) => ({ key: id, label: SYMBOLS[id].label, draw: (x: number, y: number) => <Sym id={id} x={x} y={y} s={SYM_SCALE.legend} /> })),
  { key: 'bus', label: 'Busbar trunking riser', draw: (x, y) => <g className="riser-bus"><line x1={x - 0.7 * U} y1={y - 0.18 * U} x2={x + 0.7 * U} y2={y - 0.18 * U} /><line x1={x - 0.7 * U} y1={y + 0.18 * U} x2={x + 0.7 * U} y2={y + 0.18 * U} /></g> },
  { key: 'tap', label: 'Tap-off unit', draw: (x, y) => RiserSym.tap(x, y) },
  { key: 'cable', label: 'Cable', draw: (x, y) => <line x1={x - 0.7 * U} y1={y} x2={x + 0.7 * U} y2={y} className="ln" /> },
  { key: 'fr', label: 'Fire-rated cable', draw: (x, y) => <line x1={x - 0.7 * U} y1={y} x2={x + 0.7 * U} y2={y} className="ln fr" /> },
  { key: 'standby', label: 'Standby supply', draw: (x, y) => <line x1={x - 0.7 * U} y1={y} x2={x + 0.7 * U} y2={y} className="ln riser-standby" /> }
];

/** The riser legend on its own (the sheet's legend column). */
export function RiserLegendSvg({ used, widthMm, textMm, cols = 1 }: { used: Set<string>; widthMm?: number; textMm?: number; cols?: number }) {
  const items = RISER_LEGEND.filter((e) => used.has(e.key));
  // For a sheet's legend column (widthMm) the labels print at 2.5 mm and wrap (src/diagram/legendLayout.ts).
  const W = widthMm ? legendPxFor(widthMm, textMm) : 300;
  const { rows, h } = legendRows(items, W, 64, widthMm ? cols : 1);
  return (
    <div className="sysdiag riser">
      <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h} data-w={W} data-h={h}>
        <g className="legend">
          <rect x="0" y="0" width={W} height={h} rx="4" className="legend-box" />
          <text x="12" y="22" className="b">LEGEND</text>
          <line x1="0" y1="32" x2={W} y2="32" className="ln" />
          {rows.map(({ entry: e, lines, y, x }) => (
            <g key={e.key}>{e.draw(34 + x, y)}{lines.map((l, j) => <text key={j} x={64 + x} y={legendLineY(y, lines.length, j)} className="legend-t">{l}</text>)}</g>
          ))}
        </g>
      </svg>
    </div>
  );
}

/** One building's riser diagram (SVG). */
export default function RiserDiagram({ project, buildingId, layout: given }: { project: Project; buildingId: string; layout?: RiserLayout }) {
  const L = useMemo(() => given ?? riserLayout(project, buildingId), [given, project, buildingId]);
  if (L.empty) return <p className="m">No panels on this building's levels yet — set each panel's Level (panel properties → Level).</p>;
  return (
    <div className="sysdiag riser">
      <svg viewBox={`0 0 ${L.width} ${L.height}`} width={L.width} height={L.height} data-w={L.width} data-h={L.height}>
        {L.rows.map((r, i) => (
          <g key={i}>
            <line x1={0} y1={r.y + r.height / 2} x2={L.width} y2={r.y + r.height / 2} className="riser-floor" />
            <text x={0.3 * U} y={r.y - 2} className="b">{r.label}</text>
            <text x={0.3 * U} y={r.y + 0.65 * U} className="m">{r.sub}</text>
          </g>
        ))}
        {L.buses.map((b) => (
          <g key={b.id}>
            {RiserSym.bus(b.x, b.y1, b.y2)}
            {b.taps.map((y, i) => <g key={i}><line x1={b.x + 0.3 * U} y1={y} x2={b.x + 1.0 * U} y2={y} className="ln" />{RiserSym.tap(b.x, y)}</g>)}
            <text x={b.x - 0.45 * U} y={(b.y1 + b.y2) / 2} textAnchor="middle" transform={`rotate(-90 ${b.x - 0.45 * U} ${(b.y1 + b.y2) / 2})`} className="m">{b.label}</text>
          </g>
        ))}
        {L.links.map((l, i) => (
          <g key={i}>
            <polyline points={l.points.map((p) => p.join(',')).join(' ')} className={`ln${l.fireRated ? ' fr' : ''}${l.standby ? ' riser-standby' : ''}`} fill="none" />
            {l.label && (l.vertical
              ? <text x={l.labelAt[0]} y={l.labelAt[1]} textAnchor="middle" transform={`rotate(-90 ${l.labelAt[0]} ${l.labelAt[1]})`} className="m">{l.label}</text>
              : <text x={l.labelAt[0]} y={l.labelAt[1]} textAnchor="middle" className="m">{l.label}</text>)}
          </g>
        ))}
        {L.sources.map((s, i) => (
          <g key={i}>
            {s.kind === 'tx' ? RiserSym.tx(s.x, s.y, true) : RiserSym.gen(s.x, s.y)}
            <text x={s.x} y={s.y + (s.kind === 'tx' ? -0.75 : 1.25) * U} textAnchor="middle" className="b">{s.title}</text>
            <text x={s.x} y={s.y + (s.kind === 'tx' ? 1.05 : 1.8) * U} textAnchor="middle" className="m">{s.sub}</text>
          </g>
        ))}
        {L.ats.map((a, i) => <g key={i}>{RiserSym.ats(a.x, a.y, true)}<text x={a.x} y={a.y - 0.6 * U} textAnchor="middle" className="m">ATS</text></g>)}
        {L.nodes.map((n) => (
          <g key={n.board.id}>
            <title>{`${n.board.id} — ${n.board.name}`}</title>
            <Sym id={n.panel} x={n.x} y={n.y} s={SYM_SCALE.legend} existing={!!n.board.existing} />
            <text x={n.x + 1.0 * U} y={n.y - 2} className="b">{n.title}{n.count ? ` ×${n.count}` : ''}</text>
            <text x={n.x + 1.0 * U} y={n.y + 0.6 * U} className="m">{n.sub}</text>
            {n.sub2 && <text x={n.x + 1.0 * U} y={n.y + 1.2 * U} className="m">{n.sub2}</text>}
          </g>
        ))}
        {L.schedules.map((s) => s.loadBox.length > 0 && (
          <g key={`lb-${s.riserId}`}>
            <rect x={s.loadBoxGeom.x} y={s.loadBoxGeom.y} width={s.loadBoxGeom.w} height={s.loadBoxGeom.h} className="sym" />
            {s.loadBox.map((line, j) => (
              <text key={j} x={s.loadBoxGeom.x + 0.4 * U} y={s.loadBoxGeom.y + 0.85 * U + j * s.loadBoxGeom.lineH} className="m">{line}</text>
            ))}
          </g>
        ))}
        {L.schedules.map((s) => {
          const tableH = (1 + s.rows.length) * s.rowH;
          const tableBottom = s.headerY + tableH;
          return (
            <g key={`sch-${s.riserId}`}>
              <text x={s.x} y={s.y + 0.7 * U} className="b">{s.title}</text>
              <rect x={s.x} y={s.headerY} width={s.width} height={tableH} className="ln" />
              <line x1={s.x} y1={s.headerY + s.rowH} x2={s.x + s.width} y2={s.headerY + s.rowH} className="ln" />
              {s.colX.slice(1).map((cx, c) => (
                <line key={c} x1={cx} y1={s.headerY} x2={cx} y2={tableBottom} className="ln" />
              ))}
              {SCHEDULE_HEADERS.map((h, c) => (
                <text key={h} x={c >= 2 ? s.colX[c] + s.colW[c] - 0.3 * U : s.colX[c] + 0.3 * U} y={s.headerY + 0.75 * U} textAnchor={c >= 2 ? 'end' : undefined} className="b">{h}</text>
              ))}
              {s.rows.map((r, i) => {
                const ry = s.headerY + (i + 1) * s.rowH;
                const cells = scheduleCells(r);
                return (
                  <g key={i}>
                    {i < s.rows.length - 1 && <line x1={s.x} y1={ry + s.rowH} x2={s.x + s.width} y2={ry + s.rowH} className="ln" />}
                    {cells.map((txt, c) => (
                      <text key={c} x={c >= 2 ? s.colX[c] + s.colW[c] - 0.3 * U : s.colX[c] + 0.3 * U} y={ry + 0.75 * U} textAnchor={c >= 2 ? 'end' : undefined} className="m">{txt}</text>
                    ))}
                  </g>
                );
              })}
              {s.notes.map((note, j) => (
                <text key={j} x={s.x} y={s.notesY + j * 0.75 * U} className="m">{note}</text>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
