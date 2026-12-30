import { type Board, type MvRelay, type Project } from '../types';
import { fuseTimeS, gradingSettings, lvBreakerTimeAtS, relayTimeS, type MvGradingChain } from './mvGrading';

/** One curve on the grading chart: current (A, referred to the MV voltage) against operating time (s). */
export interface GradingCurve {
  label: string;
  /** SVG stroke-dasharray ('' = solid); line styles in place of colours. */
  dash: string;
  width: number;
  points: { a: number; s: number }[];
}

export interface GradingMarker {
  label: string;
  a: number;
  s: number;
  shape: 'circle' | 'square';
}

export interface GradingFaultLine {
  label: string;
  a: number;
}

export interface GradingChart {
  title: string;
  mvKv: number;
  curves: GradingCurve[];
  markers: GradingMarker[];
  faults: GradingFaultLine[];
}

const T_MIN = 0.01;
const T_MAX = 1000;
const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const fmtA = (v: number): string => Math.round(v).toLocaleString('en-US');
const kvText = (kv: number): string => `${+kv.toFixed(3)} kV`;

function hasPhaseRelay(r: MvRelay | undefined): r is MvRelay {
  return !!r && (pos(r.pickupA) || pos(r.highSetA));
}

/** Log-spaced currents from `from` to `to`, plus the given break points (pick-ups, high-sets) and just above them. */
function currents(from: number, to: number, breaks: number[] = []): number[] {
  const n = 90;
  const out: number[] = [];
  const l0 = Math.log10(from), l1 = Math.log10(to);
  for (let i = 0; i <= n; i++) out.push(10 ** (l0 + ((l1 - l0) * i) / n));
  for (const b of breaks) if (b > from && b < to) out.push(b * 0.9999, b * 1.0001);
  return out.sort((x, y) => x - y);
}

/** Points of a time function over currents; times above the chart are cut, no-trip points dropped. */
function trace(f: (a: number) => number | undefined, as: number[]): { a: number; s: number }[] {
  const pts: { a: number; s: number }[] = [];
  for (const a of as) {
    const t = f(a);
    if (t === undefined || !Number.isFinite(t) || t > T_MAX) continue;
    pts.push({ a, s: Math.max(t, T_MIN) });
  }
  return pts;
}

/** The LV main breaker's short-time and instantaneous releases, referred to MV (long-time release not drawn: no setting held). */
function lvBreakerCurve(board: Board, ratio: number, toA: number): { a: number; s: number }[] {
  const inc = board.incomerBreaker;
  const rating = board.ratedCurrentA ?? (!board.upstreamId ? board.supply?.ratingA : undefined);
  if (!inc || !pos(rating) || !pos(inc.isdMultiple)) return [];
  const ir = rating * (pos(board.protection?.irSetting) ? board.protection!.irSetting! : 1);
  const isdMv = inc.isdMultiple * ir * ratio;
  if (isdMv >= toA) return [];
  const iiMv = typeof inc.iiMultiple === 'number' && pos(inc.iiMultiple) ? inc.iiMultiple * ir * ratio : undefined;
  const tsd = lvBreakerTimeAtS(board, isdMv / ratio) ?? 0.1;
  const pts = [{ a: isdMv, s: T_MAX }, { a: isdMv, s: tsd }];
  if (iiMv !== undefined && iiMv > isdMv && iiMv < toA) pts.push({ a: iiMv, s: tsd }, { a: iiMv, s: 0.02 }, { a: toA, s: 0.02 });
  else pts.push({ a: toA, s: tsd });
  return pts;
}

/** Curves, markers and fault lines of one grading chain, all currents referred to the chain's MV voltage. */
export function mvGradingChart(project: Project, chain: MvGradingChain): GradingChart {
  const settings = gradingSettings(project);
  const { board, rmu, grid, tx, faults } = chain;
  const ratio = tx.lvKv / tx.mvKv;
  const topA = Math.max(faults.mvBusMaxKa ?? 0, faults.lvMaxKaAtMv ?? 0, 1) * 1000 * 1.5;
  const curves: GradingCurve[] = [];

  const lv = lvBreakerCurve(board, ratio, topA);
  if (lv.length) curves.push({ label: `${board.id} main breaker (referred to ${kvText(tx.mvKv)})`, dash: '6 3', width: 1, points: lv });

  const relayCurve = (r: MvRelay) => {
    const from = pos(r.pickupA) ? r.pickupA * 1.02 : r.highSetA!;
    return trace((a) => relayTimeS(r, a), currents(from, topA, pos(r.highSetA) ? [r.highSetA] : []));
  };
  if (rmu.tOff === 'vcb' && hasPhaseRelay(rmu.relay)) {
    curves.push({ label: `${rmu.name} tee-off relay`, dash: '', width: 1.8, points: relayCurve(rmu.relay) });
  } else if (rmu.tOff === 'fuse' && (pos(rmu.fuseA) || (rmu.fusePoints?.length ?? 0) >= 2)) {
    const pts = rmu.fusePoints ?? [];
    const from = pts.length >= 2 ? Math.min(...pts.map((p) => p.a)) : 2.001 * (rmu.fuseA ?? 0);
    curves.push({ label: `${rmu.name} tee-off fuse${pos(rmu.fuseA) ? ` ${fmtA(rmu.fuseA)} A` : ''}`, dash: '', width: 1.8, points: trace((a) => fuseTimeS(rmu.fuseA ?? 0, a, rmu.fusePoints), currents(from, topA)) });
  }
  if (grid && hasPhaseRelay(grid.incomerRelay)) curves.push({ label: 'MV incomer relay', dash: '8 3 2 3', width: 1, points: relayCurve(grid.incomerRelay) });
  if (grid && hasPhaseRelay(grid.upstreamRelay)) curves.push({ label: `${grid.name} upstream relay (operator's setting)`, dash: '2 2', width: 1, points: relayCurve(grid.upstreamRelay) });

  const markers: GradingMarker[] = [];
  if (pos(tx.flcMvA)) {
    markers.push({ label: `Inrush ${+settings.inrushMultiple.toFixed(1)} × FLC, ${+settings.inrushTimeS.toFixed(2)} s`, a: settings.inrushMultiple * tx.flcMvA, s: settings.inrushTimeS, shape: 'circle' });
  }
  if (pos(faults.lvMaxKaAtMv)) markers.push({ label: 'Transformer withstand 2 s', a: faults.lvMaxKaAtMv * 1000, s: 2, shape: 'square' });

  const faultLines: GradingFaultLine[] = [];
  if (pos(faults.lvMaxKaAtMv)) faultLines.push({ label: `LV busbar fault ${faults.lvMaxKaAtMv.toFixed(2)} kA (at ${kvText(tx.mvKv)})`, a: faults.lvMaxKaAtMv * 1000 });
  if (pos(faults.mvBusMaxKa)) faultLines.push({ label: `MV bus fault ${faults.mvBusMaxKa.toFixed(2)} kA`, a: faults.mvBusMaxKa * 1000 });

  return {
    title: `${rmu.name} → ${fmtA(tx.kva)} kVA ${tx.vector} → ${board.id}`,
    mvKv: tx.mvKv,
    curves: curves.filter((c) => c.points.length >= 2),
    markers,
    faults: faultLines
  };
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Black-and-white log-log time-current chart (SVG markup). Strokes and text use currentColor, so it follows the page:
 * black on paper, the theme's text colour on screen. */
export function gradingChartSvg(chart: GradingChart): string {
  const W = 960, H = 520, L = 70, R = 640, T = 20, B = 470;
  const all = [...chart.curves.flatMap((c) => c.points.map((p) => p.a)), ...chart.markers.map((m) => m.a), ...chart.faults.map((f) => f.a)].filter(pos);
  const d0 = all.length ? Math.floor(Math.log10(Math.min(...all))) : 1;
  const d1 = Math.max(all.length ? Math.ceil(Math.log10(Math.max(...all))) : 5, d0 + 2);
  const x = (a: number) => L + ((Math.log10(a) - d0) / (d1 - d0)) * (R - L);
  const y = (s: number) => B - ((Math.log10(Math.min(Math.max(s, T_MIN), T_MAX)) + 2) / 5) * (B - T);
  const f1 = (v: number) => v.toFixed(1);
  const parts: string[] = [];
  parts.push(`<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Arial, Helvetica, sans-serif" font-size="10" fill="currentColor" stroke="none" role="img" aria-label="${esc(`Grading curves ${chart.title}`)}">`);
  for (let d = d0; d <= d1; d++) {
    parts.push(`<line x1="${f1(x(10 ** d))}" y1="${T}" x2="${f1(x(10 ** d))}" y2="${B}" stroke="currentColor" stroke-opacity=".45" stroke-width=".6"/>`);
    parts.push(`<text x="${f1(x(10 ** d))}" y="${B + 16}" text-anchor="middle">${(10 ** d).toLocaleString('en-US', { maximumFractionDigits: 2 })}</text>`);
    if (d < d1) for (let k = 2; k <= 9; k++) parts.push(`<line x1="${f1(x(k * 10 ** d))}" y1="${T}" x2="${f1(x(k * 10 ** d))}" y2="${B}" stroke="currentColor" stroke-opacity=".15" stroke-width=".4"/>`);
  }
  for (let e = -2; e <= 3; e++) {
    parts.push(`<line x1="${L}" y1="${f1(y(10 ** e))}" x2="${R}" y2="${f1(y(10 ** e))}" stroke="currentColor" stroke-opacity=".45" stroke-width=".6"/>`);
    parts.push(`<text x="${L - 6}" y="${f1(y(10 ** e) + 4)}" text-anchor="end">${10 ** e}</text>`);
    if (e < 3) for (let k = 2; k <= 9; k++) parts.push(`<line x1="${L}" y1="${f1(y(k * 10 ** e))}" x2="${R}" y2="${f1(y(k * 10 ** e))}" stroke="currentColor" stroke-opacity=".15" stroke-width=".4"/>`);
  }
  parts.push(`<text x="${(L + R) / 2}" y="${H - 14}" text-anchor="middle">Current (A) at ${esc(kvText(chart.mvKv))}</text>`);
  parts.push(`<text transform="translate(18 ${(T + B) / 2}) rotate(-90)" text-anchor="middle">Time (s)</text>`);
  parts.push(`<rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" fill="none" stroke="currentColor" stroke-width=".8"/>`);
  for (const f of chart.faults) {
    const fx = x(f.a);
    parts.push(`<line x1="${f1(fx)}" y1="${T}" x2="${f1(fx)}" y2="${B}" stroke="currentColor" stroke-width=".6" stroke-dasharray="1 3"/>`);
    // Label up along the line, just left of it, from the top of the chart.
    parts.push(`<text transform="translate(${f1(fx - 4)} ${T + 6}) rotate(-90)" text-anchor="end">${esc(f.label)}</text>`);
  }
  for (const c of chart.curves) {
    const dpts = c.points.map((p) => `${f1(x(p.a))},${f1(y(p.s))}`).join(' ');
    parts.push(`<polyline points="${dpts}" fill="none" stroke="currentColor" stroke-width="${c.width}"${c.dash ? ` stroke-dasharray="${c.dash}"` : ''}/>`);
  }
  for (const m of chart.markers) {
    const mx = x(m.a), my = y(m.s);
    parts.push(m.shape === 'circle'
      ? `<circle cx="${f1(mx)}" cy="${f1(my)}" r="4" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="${f1(mx - 8)}" y="${f1(my + 16)}" text-anchor="end">${esc(m.label)}</text>`
      : `<rect x="${f1(mx - 4)}" y="${f1(my - 4)}" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.2"/><text x="${f1(mx + 8)}" y="${f1(my - 6)}">${esc(m.label)}</text>`);
  }
  if (chart.curves.length) {
    const lh = 16, lw = W - R - 22, lx = R + 16, ly = T;
    parts.push(`<g transform="translate(${lx} ${ly})"><rect width="${lw}" height="${chart.curves.length * lh + 6}" fill="none" stroke="currentColor" stroke-width=".6"/>`);
    chart.curves.forEach((c, i) => {
      const yy = 11 + i * lh;
      parts.push(`<line x1="8" y1="${yy}" x2="40" y2="${yy}" stroke="currentColor" stroke-width="${c.width}"${c.dash ? ` stroke-dasharray="${c.dash}"` : ''}/><text x="46" y="${yy + 3}">${esc(c.label)}</text>`);
    });
    parts.push('</g>');
  }
  parts.push('</svg>');
  return parts.join('');
}
