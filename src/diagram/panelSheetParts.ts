import type { Board, Feeder, Project } from '../types';
import { couplerLines } from '../model/interlocks';
import { cpcOf } from '../calc/cableTable';
import { runsOf } from '../calc/electrical';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { isMotor } from '../calc/motor';
import { feedersOn } from '../calc/network';
import { panelSummary } from '../calc/panelDemand';
import { loadTypeOf } from '../calc/summary';
import type { groupBoardWays } from '../model/boardRiserWays';
import { cableRefOf } from '../model/cableRefs';
import { cableTypeOf, labelCode } from '../model/cableTypes';
import type { IncomerItems } from '../model/incomerItems';
import { spareWaysOf } from '../model/spareWays';
import { fmtFixed } from '../util/format';
import { cloudPath } from './cloudPath';
import { besideScaleOf, elcbUnitOf, feederSwitchOf, loadSymbolOf, starterSymbolOf } from './IecSymbols';
import { boardSymbolOf } from './panelBox';
import { breakerText, demandLines, fireRatedWarning, icuText, sparePoles, spareText, textWidth } from './panelLabels';
import { sldDevices } from './sldDevices';
import { BOARD_HALF_H, symSvg, symTurned, SYM_SCALE } from './symbolLibrary';

/** What the SLD sheets drawn as one panel share: the riser sheet (riserSheet.ts) and the panel in rows (boardRowsSheet.ts). */

type BoardWays = ReturnType<typeof groupBoardWays>;

export interface PanelSheetOpts {
  /** Drawing area of the paper in drawing units: the width is filled, the height kept to as far as the panel allows. */
  width: number;
  height: number;
  cableRefs?: boolean;
  /** Sheet number of the board that feeds this one. */
  fedFrom?: string;
  /** Sheet numbers of the main boards joined to this one by a bus coupler. */
  tiesTo?: Record<string, string>;
  /** Extra values printed after a board's or load's figures (the sheet's own choice of values). */
  valuesOf?: (f: Feeder) => string[];
  clouds?: { boards: string[]; feeders?: string[]; rev: string }[];
  arrows?: { target: string; text: string; dir: 'ne' | 'nw' | 'se' | 'sw'; len?: number }[];
}

export const WAY_MIN = 112;
export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const n = (v: number) => +v.toFixed(2);
type Anchor = 'start' | 'middle' | 'end';
export const text = (x: number, y: number, s: string, size = 9, bold = false, a: Anchor = 'start') =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${size}"${bold ? ' font-weight="bold"' : ''}${a === 'start' ? '' : ` text-anchor="${a}"`}>${esc(s)}</text>`;
/** `cls` picks the CAD layer: a conductor (`ln`), the busbar (`bus`) or, blank, the rest. */
export const line = (x1: number, y1: number, x2: number, y2: number, w = 1.2, dash = '', cls = 'ln') =>
  `<line${cls && ` class="${cls}"`} x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#000" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
/** Takes the lines already in `out` out of a box, for a symbol that stands on them: nothing white to cover them, so a CAD
 * file has no wire through the symbol either. */
export const clear = (out: string[], x: number, y: number, w: number, h: number) => {
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i].match(/^(<line[^>]*?) x1="([-\d.]+)" y1="([-\d.]+)" x2="([-\d.]+)" y2="([-\d.]+)"([^>]*\/>)$/);
    if (!m) continue;
    const [x1, y1, x2, y2] = m.slice(2, 6).map(Number), across = y1 === y2;
    if (across ? y1 <= y || y1 >= y + h : x1 !== x2 || x1 <= x || x1 >= x + w) continue;
    const [a, b, lo, hi] = across ? [Math.min(x1, x2), Math.max(x1, x2), x, x + w] : [Math.min(y1, y2), Math.max(y1, y2), y, y + h];
    if (hi <= a || lo >= b) continue;
    const part = (from: number, to: number) => `${m[1]} ${across ? `x1="${n(from)}" y1="${y1}" x2="${n(to)}" y2="${y1}"` : `x1="${x1}" y1="${n(from)}" x2="${x1}" y2="${n(to)}"`}${m[6]}`;
    out.splice(i, 1, ...(lo > a ? [part(a, lo)] : []), ...(hi < b ? [part(hi, b)] : []));
  }
};
export const head = (x: number, y: number, d: 'l' | 'r' | 'u' | 'd') => {
  const [a, b, c, e] = { l: [10, -3.6, 10, 3.6], r: [-10, -3.6, -10, 3.6], u: [-3.6, 10, 3.6, 10], d: [-3.6, -10, 3.6, -10] }[d];
  return `<path d="M${n(x)} ${n(y)}L${n(x + a)} ${n(y + b)}L${n(x + c)} ${n(y + e)}Z" fill="#000"/>`;
};
export const cut = (s: string, w: number, size: number, bold = false) => {
  if (textWidth(s, size, bold) <= w) return s;
  let t = s;
  while (t.length > 1 && textWidth(`${t}…`, size, bold) > w) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
};

/** The sheet's drawing on its white ground. */
export const sheetSvg = (W: number, H: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-w="${W}" data-h="${H}" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#000"><rect width="${W}" height="${H}" fill="#fff" style="stroke:none"/>${body}</svg>`;

export const cableText = (project: Project, f: Feeder, refs: boolean): string => {
  const runs = runsOf(f) > 1 ? `${runsOf(f)}×` : '', code = labelCode(project, f), warn = fireRatedWarning(project, f) ? ' ⚠ FR' : '';
  const size = `${runs}${f.cores}C ${f.cableCsaMm2}mm²`;
  return refs ? `${size}${cableTypeOf(project, f).fireRated ? '*' : ''} · ${f.lengthM} m${warn}` : `${size} + ${runs}1C ${cpcOf(f)}mm²${code ? ` ${code}` : ''} · ${f.lengthM} m${warn}`;
};
export const refMark = (project: Project, f: Feeder, x: number, y: number) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="7" fill="#fff" stroke="#000" stroke-width="1"/>${text(x, y + 3, String(cableRefOf(project, f).ref), 8, false, 'middle')}`;
/** Fire-rated cables are drawn as on every SLD: a heavier dashed line. */
export const cable = (project: Project, f: Feeder, x1: number, y1: number, x2: number, y2: number) =>
  cableTypeOf(project, f).fireRated ? line(x1, y1, x2, y2, 2.6, '7 3') : line(x1, y1, x2, y2);

export const STEP = 18;
/** One incomer below the busbar, from its breaker down: `side` −1 has its instruments to the left. Returns where it ends. */
export function incomer(out: string[], x: number, B: number, side: 1 | -1, device: { withdrawable: boolean; lines: string[] } | undefined, items: IncomerItems): number {
  const a: Anchor = side < 0 ? 'end' : 'start';
  if (device) {
    out.push(line(x, B, x, B + 10), symSvg(device.withdrawable ? 'acb' : 'cb', x, B + 22, SYM_SCALE.switch));
    device.lines.forEach((t, i) => out.push(text(x + side * 14, B + 17 + i * 12, t, i ? 9 : 10, !i, a)));
  } else out.push(line(x, B, x, B + 34));
  let y = B + 54;
  const tap = (kind: 'ct' | 'v', to: number) => {
    if (kind === 'ct') out.push(side < 0 ? symTurned('ct', x, y, 180, 0.42) : symSvg('ct', x, y, 0.42), line(x + side * 2.5, y, to, y, 0.9));
    else out.push(`<circle cx="${n(x)}" cy="${n(y)}" r="2.2" fill="#000"/>`, line(x, y, to, y, 0.9), symTurned('fuse', x + side * 16, y, 90, 0.3));
  };
  const at = (i: number) => x + side * (34 + 24 * i);
  /** Boxes stand on their row's line, so the line is taken out behind them. */
  const boxes = (ids: Parameters<typeof symSvg>[0][], kind: 'ct' | 'v') => {
    tap(kind, at(ids.length - 1));
    ids.forEach((id, i) => { clear(out, at(i) - 8, y - 6, 16, 12); out.push(symSvg(id, at(i), y, id === 'ammeter' || id === 'voltmeter' ? SYM_SCALE.device : 0.571)); });
  };
  if (items.volts || items.spd) {
    if (items.volts) boxes(['selector', 'voltmeter'], 'v');
    if (items.spd) {
      const sx = at(items.volts ? 2.2 : 1);
      if (!items.volts) tap('v', sx); else out.push(line(at(1) + side * 7, y, sx, y, 0.9));
      out.push(line(sx, y, sx, y + 4, 0.9), symSvg('spd', sx, y + 14, 0.625), text(sx + side * 10, y + 15, `SPD ${items.spd}`, 9, false, a));
      y += 22;
    }
    y += STEP;
  }
  const box = (id: 'pmu' | 'kwh', note: string, arrow: boolean) => {
    tap('ct', at(0));
    clear(out, at(0) - 9, y - 9, 18, 18);
    out.push(symSvg(id, at(0), y, 0.65));
    const from = at(0) + side * 9.1, to = from + side * 30;
    if (arrow) out.push(line(from, y, to, y, 0.9), head(to, y, side < 0 ? 'l' : 'r'));
    out.push(text(arrow ? to + side * 5 : from + side * 6, y + 3, note, 9, false, a));
    y += 24;
  };
  if (items.pmu) { y += 3; box('pmu', 'TO BMS', true); y -= 3; }
  if (items.meter) { y += 3; box('kwh', items.meter, false); y -= 3; }
  if (items.trips.length) { boxes(items.trips.map((t) => `trip-${t}` as const), 'ct'); y += STEP; }
  if (items.relays.length) { tap('ct', at(0) - side * 6); out.push(text(at(0) - side * 2, y + 3, items.relays.join(' · '), 9, false, a)); y += STEP; }
  if (items.lamps) {
    if (!items.trips.length && !items.relays.length && (items.pmu || items.meter)) y += 5; // the phase letters clear the box above
    tap('v', at(2) + side * 4);
    (['R', 'Y', 'B'] as const).forEach((p, i) => { clear(out, at(i) - 4.8, y - 4, 9.6, 8); out.push(symSvg('phaselamp', at(i), y, 0.8), text(at(i) + 6, y - 4, p, 7.5, true)); });
    y += STEP;
  }
  if (items.amps) { boxes(['ammeter', 'ammeter', 'ammeter'], 'ct'); y += STEP; }
  const end = y > B + 54 ? y - 8 : B + 46;
  out.push(line(x, B + 34, x, end));
  return end;
}

/** A board's generator at (x, y) with its texts, its line leaving down or up; an arrow in when the set is drawn at the
 * board that has it (genTexts). */
export function generatorAt(x: number, y: number, t: { title: string; lines: string[]; shared: boolean }, side: 'd' | 'u'): string[] {
  const r = 14 * SYM_SCALE.source;
  // Under the frame the texts run down from the symbol; over it they end level with it.
  const y0 = side === 'u' ? y - 2 : y - 2 - 11 * (t.lines.length - 1);
  return [
    t.shared ? line(x, y - r, x, y + r) + head(x, side === 'd' ? y + r : y - r, side) : symSvg('gen', x, y, SYM_SCALE.source),
    text(x + 28, y0, t.title, 10, true), ...t.lines.map((s, i) => text(x + 28, y0 + 12 + 11 * i, s, 9))
  ];
}

/** The changeover switch as the sheets draw it, and its generator terminal from the mains line. */
export const ATS_SCALE = 1.6, ATS_GEN_DX = 18 * ATS_SCALE;
/** The names of the two supplies on their lines, over (or under) a changeover switch at x. */
export const atsSides = (x: number, y: number): string[] => [text(x - 7, y, 'NORMAL SUPPLY', 8, true, 'end'), text(x + ATS_GEN_DX + 7, y, 'EMERGENCY SUPPLY', 8, true)];

/** An outgoing way (or a spare) under the busbar at `B`, its load below the frame's lower edge `foot`. */
export interface Way { no?: string; /** How far its text runs right of its line. */ right?: number; w: number; draw: (x: number, foot: number, B: number) => void; reach: number }
/** `twoLine`: the cable's size and length on lines of their own, for ways standing closer; `sheetOf`: the sheet each board is drawn on;
 * `floorOf`: the floor named under a board's id. */
export interface WayOpts { refs: boolean; gap: number; valuesOf?: (f: Feeder) => string[]; twoLine?: boolean; sheetOf?: Record<string, string>; floorOf?: (to: Board) => string }
/** The ways of a board in busbar order, then its spares and any circuits listed on the load schedule. */
export function boardWays(project: Project, b: Board, ways: BoardWays, low: string[], anchors: Map<string, AnchorBox>, o: WayOpts): Way[] {
  const { refs, gap } = o;
  const list: Way[] = [];
  ways.ways.forEach((e, i) => {
    if (e.kind === 'riser') return;
    const f = e.feeder, to = e.toBoard, dev = sldDevices(f), unit = elcbUnitOf(f), starter = !to && dev.starterType ? starterSymbolOf(dev.starterType) : undefined;
    const labels = [breakerText(f, true), icuText(f, true), ...(o.twoLine ? cableText(project, f, refs).split(refs ? ' · ' : / · | (?=\+ )/) : [cableText(project, f, refs)])];
    const sm = to ? panelSummary(project, to) : undefined, pfr = !!b.protection?.apfc && loadTypeOf(f) === 'capacitor';
    const w = Math.max(o.twoLine ? 98 : WAY_MIN, 14 + Math.max(...labels.map((t, j) => textWidth(t, 9, !j) + (refs && j > 1 ? 11 : 0))) + (o.twoLine ? 13 : refs ? 3 : 0));
    const rowsH = 40 + (unit ? 22 : 0) + (f.kwhMeter ? 22 : 0) + (pfr ? 22 : 0) + (dev.extras.length ? 12 : 0) + 18 + 11 * (labels.length - 3) + (starter ? 24 : 0);
    list.push({
      no: String(i + 1), w, reach: rowsH,
      right: Math.max(...labels.map((t, j) => (j < 2 ? 9 : refs ? 20 : 9) + textWidth(t, 9, !j))),
      draw: (x, foot, B0) => {
        low.push(line(x, B0, x, B0 + 10), `<g data-lv-id="feeder:${esc(f.id)}">${symSvg(feederSwitchOf(f), x, B0 + 22, SYM_SCALE.switch)}</g>`, text(x - 11, B0 + 15, String(i + 1), 9, true, 'end'));
        low.push(text(x + 9, B0 + 18, labels[0], 9, true), text(x + 9, B0 + 29, labels[1], 9));
        low.push(cable(project, f, x, B0 + 34, x, foot + gap + (to ? 24 - BOARD_HALF_H * 0.65 : 12)));
        let y = B0 + 48;
        if (unit) { low.push(symSvg('cbct', x, y, SYM_SCALE.switch), `<rect x="${n(x + 10)}" y="${n(y - 7)}" width="30" height="14" fill="#fff" stroke="#000" stroke-width="1"/>`, text(x + 25, y + 3, unit.word, 9, true, 'middle'), unit.ma ? text(x + 44, y + 3, `${unit.ma} mA`, 9) : ''); y += 22; }
        if (f.kwhMeter) {
          if (f.kwhMeter === 'CT') low.push(symSvg('ct', x, y, 0.42));
          low.push(line(x + (f.kwhMeter === 'CT' ? 2.5 : 0), y, x + 14, y, 0.9), symSvg('kwh', x + 25, y, 0.75), text(x + 39, y + 3, f.kwhMeter === 'CT' ? 'CT' : f.kwhMeter, 9)); y += 22;
        }
        if (pfr) { low.push(line(x, y, x + 14, y, 0.9, '2 1.5'), symSvg('pfrelay', x + 23, y, 0.65), text(x + 37, y + 3, 'CT ON INCOMER', 9)); y += 22; }
        if (dev.extras.length) { low.push(text(x + 9, y, dev.extras.join(' · '), 9)); y += 12; }
        low.push(...labels.slice(2).map((t, j) => text(x + (refs ? 20 : 9), y + 2 + j * 11, t, 9)), refs ? refMark(project, f, x + 10, y - 1) : '');
        const fy = foot - 12, load = foot + gap;
        if (f.localIsolator && !to) { clear(low, x - 3, foot + 7, 6, 16); low.push(symSvg('isolator', x, foot + 15, SYM_SCALE.device), text(x + 9, foot + 18, 'LOCAL ISOLATOR', 8)); }
        if (starter) { const s = besideScaleOf(starter, SYM_SCALE.device); clear(low, x - 11, fy - 8, 22, 16); low.push(symSvg(starter, x, fy, s)); }
        const id = to ? boardSymbolOf(project, to) : loadSymbolOf(loadTypeOf(f), isMotor(f), loadTypeOf(f) === 'fire-pump');
        low.push(`<g data-lv-id="${to ? `board:${esc(to.id)}` : `feeder:${esc(f.id)}`}">${symSvg(id, x, load + 24, to ? 0.65 : 0.7, false, !!(to ?? f).existing)}</g>`);
        const nameW = w - (o.twoLine ? 2 : 8), name = to || !f.name || f.name === f.id ? [] : [cut(f.name, nameW, 9)];
        low.push(text(x, load + 48, cut(to?.id ?? f.id, nameW, 10, true), 10, true, 'middle'));
        const floor = to ? o.floorOf?.(to) : '';
        const loads = sm ? demandLines(fmtFixed(sm.tclKw, 2), fmtFixed(sm.mdlKw, 2), nameW, 9)
          : f.kvar ? [`${f.kvar} kvar${f.detunedPct ? ` · ${f.detunedPct}% det.` : ''}`] : [`${f.generation ? '' : 'TCL '}${fmtFixed(f.loadKw, 2)} kW`];
        [...(floor ? [cut(floor, nameW, 9)] : []), ...name, ...loads, ...(o.valuesOf?.(f) ?? []), ...(to && o.sheetOf?.[to.id] ? [cut(`SHEET ${o.sheetOf[to.id]}`, nameW, 9)] : [])].forEach((t, j) => low.push(text(x, load + 60 + j * 11, t, 9, false, 'middle')));
        const box = { x: x - w / 2 + 2, y: load + 8, w: w - 4, h: floor ? 77 : 66 };
        if (to) anchors.set(to.id, box);
        anchors.set(`f:${f.id}`, { x: x - 10, y: B0 + 6, w: 20, h: 60 });
      }
    });
  });
  for (const s of spareWaysOf(b)) list.push({
    w: WAY_MIN, reach: 40,
    draw: (x, _foot, B0) => {
      if (s.kind === 'space') { low.push(line(x, B0, x, B0 + 14, 1.2, '3 2'), text(x + 9, B0 + 18, 'SPACE', 9, true), text(x + 9, B0 + 29, `${sparePoles(s)} · no breaker`, 9)); return; }
      low.push(line(x, B0, x, B0 + 10), symSvg('cb', x, B0 + 22, SYM_SCALE.switch), text(x + 9, B0 + 18, spareText(s), 9), text(x + 9, B0 + 29, 'SPARE', 9, true));
    }
  });
  const finals = feedersOn(project, b.id).filter(isScheduleCircuit).length;
  if (finals) list.push({ w: WAY_MIN + 30, reach: 40, draw: (x, _foot, B0) => { low.push(line(x, B0, x, B0 + 14), head(x, B0 + 24, 'd'), text(x + 9, B0 + 18, `${finals} FINAL CIRCUITS`, 9, true), text(x + 9, B0 + 29, 'SEE LOAD SCHEDULE', 9)); } });
  return list;
}

/** The bus couplers from a board to main boards on other sheets, each as a way at the busbar's end: the coupler, then where it goes. */
export function couplerWays(project: Project, b: Board, low: string[], tiesTo: Record<string, string> = {}): Way[] {
  return (project.ties ?? []).filter((t) => t.a === b.id || t.b === b.id).map((t): Way => {
    const other = t.a === b.id ? t.b : t.a, lines = couplerLines(project, t, other, tiesTo[other]);
    const w = Math.max(...lines.map((s, i) => textWidth(s, 9, !i)));
    return {
      w: Math.max(WAY_MIN, 34 + w), right: 15 + w, reach: 64,
      draw: (x, _foot, B0) => {
        low.push(line(x, B0, x, B0 + 14, 3), `<rect data-tie="${esc(t.id)}" x="${n(x - 9)}" y="${n(B0 + 14)}" width="18" height="18" fill="#fff" stroke="#000" stroke-width="1.2"/>`,
          t.closed ? line(x, B0 + 14, x, B0 + 32) : line(x - 6, B0 + 29, x + 6, B0 + 17), line(x, B0 + 32, x, B0 + 50, 3), `<circle cx="${n(x)}" cy="${n(B0 + 52)}" r="2.2" fill="#fff" stroke="#000" stroke-width="1"/>`);
        lines.forEach((s, i) => low.push(text(x + 15, B0 + 20 + i * 12, s, 9, !i)));
      }
    };
  });
}

export interface AnchorBox { x: number; y: number; w: number; h: number }
/** The places clouds and callouts attach to (hidden), and the sheet's own clouds and callouts. */
export function sheetMarks(anchors: Map<string, AnchorBox>, W: number, o: Pick<PanelSheetOpts, 'clouds' | 'arrows'>): string {
  const marks: string[] = [];
  marks.push(`<g class="sheet-anchors" style="opacity:0">${[...anchors].map(([k2, r]) => `<rect data-anchor="${esc(k2)}" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}"/>`).join('')}</g>`);
  for (const cl of o.clouds ?? []) {
    const rs = [...cl.boards, ...(cl.feeders ?? []).map((f) => `f:${f}`)].flatMap((id) => anchors.get(id) ?? []);
    if (!rs.length) continue;
    const x1 = Math.max(4, Math.min(...rs.map((r) => r.x)) - 6), y1 = Math.min(...rs.map((r) => r.y)) - 4, x2 = Math.min(W - 4, Math.max(...rs.map((r) => r.x + r.w)) + 6), y2 = Math.max(...rs.map((r) => r.y + r.h)) + 4;
    marks.push(`<path d="${cloudPath(x1, y1, x2 - x1, y2 - y1)}" fill="none" stroke="#000" stroke-width="1.4"/><path d="M${n(x2 - 18)} ${n(y1 - 4)}l12 -20l12 20z" fill="#fff" stroke="#000" stroke-width="1.2"/>`, text(x2 - 6, y1 - 8, cl.rev, 10, true, 'middle'));
  }
  for (const a of o.arrows ?? []) {
    const r = anchors.get(a.target);
    if (!r) continue;
    const east = a.dir.endsWith('e'), L = a.len ?? 80, ax = east ? r.x + r.w : r.x, ay = r.y + r.h / 2, ex = ax + (east ? L : -L), ey = ay + (a.dir.startsWith('n') ? -L : L) * 0.7, ang = Math.atan2(ay - ey, ax - ex);
    const p = (d: number) => `${n(ax - 9 * Math.cos(ang + d))} ${n(ay - 9 * Math.sin(ang + d))}`;
    marks.push(line(ex, ey, ax, ay), `<path d="M${n(ax)} ${n(ay)}L${p(0.4)}L${p(-0.4)}Z" fill="#000"/>`, line(ex, ey, ex + (east ? 10 : -10), ey), text(ex + (east ? 14 : -14), ey + 4, a.text, 10, true, east ? 'start' : 'end'));
  }
  return marks.join('');
}
