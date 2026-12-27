import type { Board, Feeder, Project } from '../types';
import { transformerPrimaryKv } from '../calc/transformerVoltage';
import { boardVoltageV } from '../calc/boardVoltage';
import { cpcOf } from '../calc/cableTable';
import { cableTypeOf, labelCode } from '../model/cableTypes';
import { runsOf } from '../calc/electrical';
import { isMotor } from '../calc/motor';
import { feedersOn } from '../calc/network';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { panelSummary } from '../calc/panelDemand';
import { boardSummary, loadTypeOf } from '../calc/summary';
import { groupBoardWays, type RiserTapOffItem, type RiserWayGroup } from '../model/boardRiserWays';
import { cableRefOf } from '../model/cableRefs';
import { atsLines, atsOf, breakerLines, changeoverBreakers, isInterlocked } from '../model/changeover';
import { incomerItems, type IncomerItems } from '../model/incomerItems';
import { boardLocation, findFloor, floorList } from '../model/levels';
import { spareWaysOf } from '../model/spareWays';
import { txName } from '../model/transformers';
import { incomerDeviceOf } from '../types';
import { fmtFixed } from '../util/format';
import { cloudPath } from './cloudPath';
import { elcbUnitOf, feederSwitchOf, loadSymbolOf, starterSymbolOf, besideScaleOf } from './IecSymbols';
import { boardSymbolOf } from './panelBox';
import { breakerText, busbarLines, demandLines, fireRatedWarning, icuText, incomerTexts, sparePoles, spareText, textWidth } from './panelLabels';
import { sldDevices } from './sldDevices';
import { sourceSymSvg } from './sourceSymbol';
import { splitRows } from './separateBoards';
import { supplyPoint } from './supplyPoint';
import { symStretch, symSvg, symTurned, SYM_SCALE } from './symbolLibrary';

/** The SLD sheet of a board that feeds busbar risers (printable SVG, black and white): the board at the foot, each riser
 * going up through the floors it serves, continued in the next column when the sheet's height is used, the columns joined
 * by a dashed link. Every device is a symbol of src/diagram/symbolLibrary.tsx, so a change there shows here. */

export interface RiserSheetOpts {
  /** Drawing area of the paper in drawing units: the width is filled, the height kept to as far as the floors allow. */
  width: number;
  height: number;
  cableRefs?: boolean;
  /** Sheet number of the board that feeds this one. */
  fedFrom?: string;
  /** Extra values printed after a floor board's loads (the sheet's own choice of values). */
  valuesOf?: (f: Feeder) => string[];
  clouds?: { boards: string[]; feeders?: string[]; rev: string }[];
  arrows?: { target: string; text: string; dir: 'ne' | 'nw' | 'se' | 'sw'; len?: number }[];
}
export interface RiserSheet { svg: string; w: number; h: number; columns: number; fits: boolean }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n = (v: number) => +v.toFixed(2);
type Anchor = 'start' | 'middle' | 'end';
const text = (x: number, y: number, s: string, size = 9, bold = false, a: Anchor = 'start') =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${size}"${bold ? ' font-weight="bold"' : ''}${a === 'start' ? '' : ` text-anchor="${a}"`}>${esc(s)}</text>`;
/** `cls` picks the CAD layer: a conductor (`ln`), the busbar (`bus`) or, blank, the rest. */
const line = (x1: number, y1: number, x2: number, y2: number, w = 1.2, dash = '', cls = 'ln') =>
  `<line${cls && ` class="${cls}"`} x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="#000" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
/** Takes the lines already in `out` out of a box, for a symbol that stands on them: nothing white to cover them, so a CAD
 * file has no wire through the symbol either. */
const clear = (out: string[], x: number, y: number, w: number, h: number) => {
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
const head = (x: number, y: number, d: 'l' | 'r' | 'u' | 'd') => {
  const [a, b, c, e] = { l: [10, -3.6, 10, 3.6], r: [-10, -3.6, -10, 3.6], u: [-3.6, 10, 3.6, 10], d: [-3.6, -10, 3.6, -10] }[d];
  return `<path d="M${n(x)} ${n(y)}L${n(x + a)} ${n(y + b)}L${n(x + c)} ${n(y + e)}Z" fill="#000"/>`;
};
const cut = (s: string, w: number, size: number, bold = false) => {
  if (textWidth(s, size, bold) <= w) return s;
  let t = s;
  while (t.length > 1 && textWidth(`${t}…`, size, bold) > w) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
};

/** One storey of a riser column; without tap-offs it can stand for the run of floors the riser only passes. */
interface Row { name: string; level: string; taps: { t: RiserTapOffItem; no: number }[]; above?: { name: string; level: string } }

const ROW = 48, ROW_MAX = 62; // height of one tap-off's storey
const COL_MIN = 540, GAP = 48; // a column and the room between two
const RX = 108; // riser line from its column's left end
const TOP = 48; // over the top slab: the link to the next column
const FOOT = 78, BUS = 70; // ground slab to the panel frame, frame to busbar
const WAY_MIN = 112, GEN_DX = 192, IN_X = 192;

const elev = (m: number) => `${m < 0 ? '−' : '+'}${Math.abs(m).toFixed(2)} m`;

/** The storeys a riser goes through, bottom first: every floor above the panel up to the last tap-off. */
export function riserRows(project: Project, board: Board, g: RiserWayGroup): Row[] {
  const taps = g.tapOffs.map((t, i) => ({ t, no: i + 1, floor: findFloor(project.building, t.board.level) }));
  const placed = taps.every((x) => x.floor) && new Set(taps.map((x) => x.floor!.buildingId)).size === 1;
  if (!placed) return taps.map(({ t, no }) => ({ name: t.floor.name || t.floorLabel, level: '', taps: [{ t, no }] }));
  const floors = floorList(project.building).filter((f) => f.buildingId === taps[0].floor!.buildingId);
  const from = findFloor(project.building, board.level);
  const orders = taps.map((x) => x.floor!.order), top = Math.max(...orders);
  const first = Math.min(...orders, from && from.buildingId === floors[0].buildingId ? from.order + 1 : Infinity);
  const rows: Row[] = [];
  let passed: typeof floors = [];
  const flush = () => {
    if (passed.length) rows.push({ name: passed.length > 1 ? `${passed[0].tag}–${passed[passed.length - 1].tag}` : passed[0].name, level: elev(passed[0].elevationM), taps: [] });
    passed = [];
  };
  for (const f of floors) {
    if (f.order < first || f.order > top) continue;
    const here = taps.filter((x) => x.floor!.order === f.order);
    if (!here.length) { passed.push(f); continue; }
    flush();
    rows.push({ name: textWidth(f.name, 11, true) <= RX - 14 ? f.name : f.tag, level: elev(f.elevationM), taps: here });
  }
  const next = floors.find((f) => f.order === top + 1);
  if (next && rows.length) rows[rows.length - 1].above = { name: textWidth(next.name, 11, true) <= RX - 14 ? next.name : next.tag, level: elev(next.elevationM) };
  return rows;
}
const units = (r: Row) => Math.max(1, r.taps.length);

/** Columns of each riser: the fewest whose storeys keep their least height, each about as tall. */
function columnsOf(rows: Row[], room: number): Row[][] {
  const u = rows.map(units), max = Math.max(1, Math.floor(room / ROW));
  for (let k = 1; k < rows.length; k++) {
    const split = splitRows(u, k);
    if (split.length <= k && split.every((c) => c.reduce((a, i) => a + u[i], 0) <= max)) return split.map((c) => c.map((i) => rows[i]));
  }
  return rows.map((r) => [r]);
}

const cableText = (project: Project, f: Feeder, refs: boolean): string => {
  const runs = runsOf(f) > 1 ? `${runsOf(f)}×` : '', code = labelCode(project, f), warn = fireRatedWarning(project, f) ? ' ⚠ FR' : '';
  const size = `${runs}${f.cores}C ${f.cableCsaMm2}mm²`;
  return refs ? `${size} · ${f.lengthM} m${warn}` : `${size} + ${runs}1C ${cpcOf(f)}mm²${code ? ` ${code}` : ''} · ${f.lengthM} m${warn}`;
};
const refMark = (project: Project, f: Feeder, x: number, y: number) =>
  `<circle cx="${n(x)}" cy="${n(y)}" r="7" fill="#fff" stroke="#000" stroke-width="1"/>${text(x, y + 3, String(cableRefOf(project, f).ref), 8, false, 'middle')}`;
/** Fire-rated cables are drawn as on every SLD: a heavier dashed line. */
const cable = (project: Project, f: Feeder, x1: number, y1: number, x2: number, y2: number) =>
  cableTypeOf(project, f).fireRated ? line(x1, y1, x2, y2, 2.6, '7 3') : line(x1, y1, x2, y2);

/** The tap-off unit on a riser at (x, y): the library's unit with the way's own device in it and its rating above. */
export const tapOffUnit = (x: number, y: number, ratingA: number | undefined, device: Parameters<typeof symSvg>[0] = 'cb') => {
  const s = 1.37, cx = x + 21 * s;
  return symSvg('tapoff', cx, y, s) + symTurned(device, cx, y, 90, SYM_SCALE.device, true) + (ratingA ? text(cx, y - 8.6, `${ratingA} A`, 8.5, true, 'middle') : '');
};
const TAP_W = 48;

const STEP = 18;
/** One incomer below the busbar, from its breaker down: `side` −1 has its instruments to the left. Returns where it ends. */
function incomer(out: string[], x: number, B: number, side: 1 | -1, device: { withdrawable: boolean; lines: string[] } | undefined, items: IncomerItems): number {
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
    tap('v', at(2) + side * 4);
    (['R', 'Y', 'B'] as const).forEach((p, i) => { clear(out, at(i) - 4.8, y - 4, 9.6, 8); out.push(symSvg('phaselamp', at(i), y, 0.8), text(at(i) + 6, y - 4, p, 7.5, true)); });
    y += STEP;
  }
  if (items.amps) { boxes(['ammeter', 'ammeter', 'ammeter'], 'ct'); y += STEP; }
  const end = y > B + 54 ? y - 8 : B + 46;
  out.push(line(x, B + 34, x, end));
  return end;
}

/** The board's supply under its frame. */
function supply(out: string[], project: Project, b: Board, x: number, y: number, fedFrom?: string) {
  const lines = (ls: string[]) => ls.forEach((t, i) => out.push(text(x - 15, y + 16 + i * 12, t, i ? 9 : 10, !i, 'end')));
  if (b.upstreamId) {
    const up = project.boards.find((u) => u.id === b.upstreamId);
    out.push(line(x, y, x, y + 10), head(x, y, 'u'));
    lines([`FROM ${b.upstreamId}`, ...(up && up.name !== up.id ? [cut(up.name, 150, 9)] : []), ...(fedFrom ? [`SHEET ${fedFrom}`] : [])]);
    return;
  }
  if (b.sourceKva) {
    out.push(symSvg('tx', x, y + 14, 0.8), line(x, y + 26.8, x, y + 36));
    const kv = transformerPrimaryKv(project, b);
    lines([`${txName(project, b.id) ?? 'TRANSFORMER'} · ${b.sourceKva} kVA`, `${+kv.toFixed(2)} / ${+(boardVoltageV(project, b.id) / 1000).toFixed(3)} kV · ${b.vectorGroup ?? 'Dyn11'} · ${b.sourceImpedancePct ?? '—'}% Z`, b.rmu?.trim() ? `from ${b.rmu.trim()}` : `from ${+kv.toFixed(2)} kV supply`]);
    return;
  }
  const sp = supplyPoint(project, b, true);
  if (sp?.mode === 'source') out.push(line(x, y, x, y + 3), sourceSymSvg(sp.kind, x, y + 14));
  else out.push(line(x, y, x, y + 10), head(x, y, 'u'));
  if (sp) lines([sp.title, ...sp.lines.slice(0, 3)]);
}

/** The sheet of `boardId`, laid out for the paper's drawing area. */
export function riserSheetDrawing(project: Project, boardId: string, o: RiserSheetOpts): RiserSheet | undefined {
  const b = project.boards.find((x) => x.id === boardId);
  const ways = b ? groupBoardWays(project, boardId) : undefined;
  if (!b || !ways?.risers.length) return undefined;
  const refs = !!o.cableRefs, out: string[] = [], over: string[] = [];
  const anchors = new Map<string, { x: number; y: number; w: number; h: number }>();

  // The panel's part first: its height decides the room left for the floors.
  const low: string[] = [], B0 = BUS;
  const items = incomerItems(project, b), gen = b.standby, locked = isInterlocked(b), k = locked ? changeoverBreakers(project, b) : undefined;
  const inc = incomerTexts(project, b), ir = b.protection?.irSetting ?? b.supply?.irSetting;
  const set = (v?: number) => (v ? ` · SET ${v.toFixed(2)}` : '');
  const icu = inc?.icu ?? (inc && b.incomerBreaker?.icuKa ? `${b.incomerBreaker.icuKa} kA` : '');
  const mains = k ? { withdrawable: k.mains.drawOut, lines: [`${k.mains.ratingA ?? '—'} A 4P ${k.mains.device}`, `${k.mains.icuKa ? `${k.mains.icuKa} kA` : ''}${set(k.mains.irSetting)}`.replace(/^ · /, '')] }
    : inc ? { withdrawable: incomerDeviceOf(b) === 'ACB', lines: [inc.device, `${icu}${set(ir)}`.replace(/^ · /, '')] } : undefined;
  let endIn = incomer(low, IN_X, B0, -1, mains, items);
  const genX = IN_X + GEN_DX;
  if (k) {
    endIn = Math.max(endIn, incomer(low, genX, B0, 1, { withdrawable: k.generator.drawOut, lines: [breakerLines(k.generator)[0].replace('A', ' A 4P ') + k.generator.device, `${k.generator.icuKa ? `${k.generator.icuKa} kA` : ''}${set(k.generator.irSetting)}`.replace(/^ · /, '')] }, items));
    const mid = (IN_X + genX) / 2, ly = B0 + 42;
    low.push(`<path d="M${IN_X + 5} ${B0 + 24}L${IN_X + 36} ${ly}H${mid - 6}M${mid + 6} ${ly}H${genX - 36}L${genX - 5} ${B0 + 24}" fill="none" stroke="#000" stroke-width="0.9"/>`,
      symSvg('interlock', mid, ly, 1), text(mid, ly + 24, 'ELECTRO-MECHANICAL', 9, true, 'middle'), text(mid, ly + 36, 'INTERLOCK', 9, true, 'middle'));
  }
  const ats = gen && !locked ? atsOf(project, b) : undefined;
  if (ats) {
    // The changeover switch under the incomer: mains to its left contact, the generator to its right one.
    const y = endIn + 14, g = 0.75;
    low.push(symSvg('ats', IN_X, y, g, true), text(IN_X - 14, y + 14, 'N', 9, true, 'end'), text(IN_X + 14, y + 10, 'E', 9, true));
    atsLines(ats).forEach((t, i) => low.push(text(IN_X + 24, y - 14 + i * 11, t, 9, !i)));
    low.push(`<path d="M${IN_X - 12 * g} ${y + 12}V${y + 18}H${IN_X}V${y + 34}M${IN_X + 12 * g} ${y + 12}V${y + 26}H${genX}V${y + 34}" fill="none" stroke="#000" stroke-width="1.2"/>`);
    endIn = y + 34;
  }

  // Outgoing ways: the feeders of the board, then its spares and any circuits listed on the load schedule.
  const waysAt = (gen ? genX + 178 : IN_X + 118);
  const gap = ways.ways.some((e) => e.kind === 'feeder' && !e.toBoard && e.feeder.localIsolator) ? 20 : 0; // local isolators, outside the panel
  interface Way { no?: string; w: number; draw: (x: number, foot: number) => void; reach: number }
  const list: Way[] = [];
  ways.ways.forEach((e, i) => {
    if (e.kind === 'riser') return;
    const f = e.feeder, to = e.toBoard, dev = sldDevices(f), unit = elcbUnitOf(f), starter = !to && dev.starterType ? starterSymbolOf(dev.starterType) : undefined;
    const labels = [breakerText(f, true), icuText(f, true), cableText(project, f, refs)];
    const sm = to ? panelSummary(project, to) : undefined, pfr = !!b.protection?.apfc && loadTypeOf(f) === 'capacitor';
    const w = Math.max(WAY_MIN, 14 + Math.max(...labels.map((t, j) => textWidth(t, 9, !j))) + (refs ? 14 : 0));
    const rowsH = 40 + (unit ? 22 : 0) + (f.kwhMeter ? 22 : 0) + (pfr ? 22 : 0) + (dev.extras.length ? 12 : 0) + 18 + (starter ? 24 : 0);
    list.push({
      no: String(i + 1), w, reach: rowsH,
      draw: (x, foot) => {
        low.push(line(x, B0, x, B0 + 10), `<g data-lv-id="feeder:${esc(f.id)}">${symSvg(feederSwitchOf(f), x, B0 + 22, SYM_SCALE.switch)}</g>`, text(x - 11, B0 + 15, String(i + 1), 9, true, 'end'));
        low.push(text(x + 9, B0 + 18, labels[0], 9, true), text(x + 9, B0 + 29, labels[1], 9));
        low.push(cable(project, f, x, B0 + 34, x, foot + gap + 12));
        let y = B0 + 48;
        if (unit) { low.push(symSvg('cbct', x, y, SYM_SCALE.switch), `<rect x="${n(x + 10)}" y="${n(y - 7)}" width="30" height="14" fill="#fff" stroke="#000" stroke-width="1"/>`, text(x + 25, y + 3, unit.word, 9, true, 'middle'), unit.ma ? text(x + 44, y + 3, `${unit.ma} mA`, 9) : ''); y += 22; }
        if (f.kwhMeter) {
          if (f.kwhMeter === 'CT') low.push(symSvg('ct', x, y, 0.42));
          low.push(line(x + (f.kwhMeter === 'CT' ? 2.5 : 0), y, x + 14, y, 0.9), symSvg('kwh', x + 25, y, 0.75), text(x + 39, y + 3, f.kwhMeter === 'CT' ? 'CT' : f.kwhMeter, 9)); y += 22;
        }
        if (pfr) { low.push(line(x, y, x + 14, y, 0.9, '2 1.5'), symSvg('pfrelay', x + 23, y, 0.65), text(x + 37, y + 3, 'CT ON INCOMER', 9)); y += 22; }
        if (dev.extras.length) { low.push(text(x + 9, y, dev.extras.join(' · '), 9)); y += 12; }
        low.push(text(x + (refs ? 20 : 9), y + 2, labels[2], 9), refs ? refMark(project, f, x + 10, y - 1) : '');
        const fy = foot - 12, load = foot + gap;
        if (f.localIsolator && !to) { clear(low, x - 3, foot + 7, 6, 16); low.push(symSvg('isolator', x, foot + 15, SYM_SCALE.device), text(x + 9, foot + 18, 'LOCAL ISOLATOR', 8)); }
        if (starter) { const s = besideScaleOf(starter, SYM_SCALE.device); clear(low, x - 11, fy - 8, 22, 16); low.push(symSvg(starter, x, fy, s)); }
        const id = to ? boardSymbolOf(project, to) : loadSymbolOf(loadTypeOf(f), isMotor(f), loadTypeOf(f) === 'fire-pump');
        low.push(`<g data-lv-id="${to ? `board:${esc(to.id)}` : `feeder:${esc(f.id)}`}">${symSvg(id, x, load + 24, to ? 0.65 : 0.7, false, !!(to ?? f).existing)}</g>`);
        const nameW = w - 8, name = to || !f.name || f.name === f.id ? [] : [cut(f.name, nameW, 9)];
        low.push(text(x, load + 48, cut(to?.id ?? f.id, nameW, 10, true), 10, true, 'middle'));
        const loads = sm ? demandLines(fmtFixed(sm.tclKw, 2), fmtFixed(sm.mdlKw, 2), nameW, 9)
          : f.kvar ? [`${f.kvar} kvar${f.detunedPct ? ` · ${f.detunedPct}% det.` : ''}`] : [`${f.generation ? '' : 'TCL '}${fmtFixed(f.loadKw, 2)} kW`];
        [...name, ...loads, ...(o.valuesOf?.(f) ?? [])].forEach((t, j) => low.push(text(x, load + 60 + j * 11, t, 9, false, 'middle')));
        const box = { x: x - w / 2 + 2, y: load + 8, w: w - 4, h: 66 };
        if (to) anchors.set(to.id, box);
        anchors.set(`f:${f.id}`, { x: x - 10, y: B0 + 6, w: 20, h: 60 });
      }
    });
  });
  for (const s of spareWaysOf(b)) list.push({
    w: WAY_MIN, reach: 40,
    draw: (x) => {
      if (s.kind === 'space') { low.push(line(x, B0, x, B0 + 14, 1.2, '3 2'), text(x + 9, B0 + 18, 'SPACE', 9, true), text(x + 9, B0 + 29, `${sparePoles(s)} · no breaker`, 9)); return; }
      low.push(line(x, B0, x, B0 + 10), symSvg('cb', x, B0 + 22, SYM_SCALE.switch), text(x + 9, B0 + 18, spareText(s), 9), text(x + 9, B0 + 29, 'SPARE', 9, true));
    }
  });
  const finals = feedersOn(project, b.id).filter(isScheduleCircuit).length;
  if (finals) list.push({ w: WAY_MIN + 30, reach: 40, draw: (x) => { low.push(line(x, B0, x, B0 + 14), head(x, B0 + 24, 'd'), text(x + 9, B0 + 18, `${finals} FINAL CIRCUITS`, 9, true), text(x + 9, B0 + 29, 'SEE LOAD SCHEDULE', 9)); } });

  const frameH = Math.max(endIn + 6, B0 + Math.max(0, ...list.map((w) => w.reach)) + 6);
  const more = o.valuesOf ? Math.max(0, ...ways.ways.map((e) => (e.kind === 'feeder' ? o.valuesOf!(e.feeder).length : 0))) : 0;
  const under = 74 + gap + (more + 1) * 11, block = FOOT + frameH + under;

  // The columns.
  const plans = ways.risers.map((g) => { const rows = riserRows(project, b, g); return { g, cols: columnsOf(rows, o.height - TOP - block) }; });
  const count = plans.reduce((a, p) => a + p.cols.length, 0);
  const tapText = (t: RiserTapOffItem) => {
    const f = t.feeder, same = !t.tapOffA || t.tapOffA === f.breakerRatingA, full = breakerText(f, true);
    return `${same ? full.replace(/^\S+\s/, '') : full} · ${f.breakerIcuKa} kA`;
  };
  const noW = 34, all = plans.flatMap((p) => p.g.tapOffs);
  const symX = RX + TAP_W + 8 + Math.max(noW + Math.max(...all.map((t) => textWidth(tapText(t), 9))), (refs ? 16 : 0) + Math.max(...all.map((t) => textWidth(cableText(project, t.feeder, refs), 9)))) + 12;
  const loadsOf = (t: RiserTapOffItem) => { const s = panelSummary(project, t.board); return [`TCL ${fmtFixed(s.tclKw, 2)} · MDL ${fmtFixed(s.mdlKw, 2)} kW`, ...(o.valuesOf?.(t.feeder) ?? [])].join(' · '); };
  const nameX = symX + 42, colNeed = Math.max(COL_MIN, nameX + Math.max(...all.map((t) => Math.max(textWidth(t.board.id, 11, true), textWidth(loadsOf(t), 9)))) + 6);
  const need = Math.max(count * colNeed + (count - 1) * GAP, waysAt + list.reduce((a, w) => a + w.w, 0));
  const W = Math.max(o.width, Math.ceil(need)), cw = (W - (count - 1) * GAP) / count;
  const tallest = Math.max(...plans.flatMap((p) => p.cols.map((c) => c.reduce((a, r) => a + units(r), 0))));
  const room = o.height - TOP - block, row = Math.min(ROW_MAX, Math.max(ROW, Math.floor(room / tallest)));
  const Y0 = TOP + tallest * row, F0 = Y0 + FOOT, B = F0 + B0, H = Math.ceil(Y0 + block);

  let c = 0;
  const foots: number[] = [];
  for (const { g, cols } of plans) {
    const name = g.riser.name, first = c;
    cols.forEach((rows, ci) => {
      const x0 = c * (cw + GAP), x1 = x0 + cw, rx = x0 + RX, last = ci === cols.length - 1;
      const slab = (y: number, nm: string, lvl: string) => {
        for (const [a, z] of [[x0, rx - 6.4], [rx + 6.4, x1]]) out.push(line(a, y, z, y, 0.6, '', ''), line(a, y + 5.6, z, y + 5.6, 0.6, '', ''));
        over.push(symSvg('firebarrier', rx, y + 2.8, 1));
        if (nm) out.push(text(x0 + 3, y - 18, nm, 11, true));
        if (lvl) out.push(text(x0 + 3, y - 6, lvl, 9));
      };
      let y = Y0;
      for (const r of rows) {
        slab(y, r.name, r.level);
        const h = units(r) * row;
        if (!r.taps.length) out.push(text(rx + 16, y - h / 2 + 5, 'NO TAP-OFF', 9));
        r.taps.forEach(({ t, no }, i) => {
          const m = y - i * row - row / 2 + 5, f = t.feeder, sx = x0 + symX;
          over.push(`<g data-lv-id="feeder:${esc(f.id)}">${tapOffUnit(rx, m, t.tapOffA ?? f.breakerRatingA, feederSwitchOf(f))}</g>`);
          out.push(`<g data-lv-id="feeder:${esc(f.id)}">${cable(project, f, rx + TAP_W, m, sx, m)}</g>`);
          out.push(text(rx + TAP_W + 8, m - 5, `TO-${String(no).padStart(2, '0')}`, 9, true), text(rx + TAP_W + 8 + noW, m - 5, tapText(t), 9));
          out.push(text(rx + TAP_W + 8 + (refs ? 16 : 0), m + 12, cableText(project, f, refs), 9), refs ? refMark(project, f, rx + TAP_W + 15, m + 10) : '');
          const s = 0.65;
          out.push(`<g data-panel="${esc(t.board.id)}" data-lv-id="board:${esc(t.board.id)}">${symSvg(boardSymbolOf(project, t.board), sx + 25 * s, m, s, false, !!t.board.existing)}</g>`);
          out.push(text(x0 + nameX, m - 2, t.board.id, 11, true), text(x0 + nameX, m + 10, loadsOf(t), 9));
          anchors.set(t.board.id, { x: sx - 2, y: m - 14, w: Math.min(cw - symX, nameX - symX + textWidth(loadsOf(t), 9) + 6), h: 30 });
          anchors.set(`f:${f.id}`, { x: rx - 2, y: m - 20, w: TAP_W + 4, h: 30 });
        });
        y -= h;
      }
      // The trunking, from the panel (or the link) to the end cap (or the next link).
      const top = last ? y + 14 : y + 2, bot = ci ? Y0 + 24 : F0 - 24;
      out.push(symStretch('busduct', rx, top, bot));
      if (last) {
        const roof = rows[rows.length - 1].above;
        for (const d of [0, 5.6]) out.push(line(x0, y + d, x1, y + d, 0.6, '', ''));
        if (roof) out.push(text(x0 + 3, y - 18, roof.name, 11, true), text(x0 + 3, y - 6, roof.level, 9));
        over.push(symSvg('endcap', rx, top, 1));
        out.push(text(rx - 12, top + 3, 'END CAP', 8, true, 'end'));
      } else {
        const lx = x1 + GAP / 2, nx = (c + 1) * (cw + GAP) + RX, ly = top - 26, by = Y0 + 50, D = '8 5';
        out.push(line(rx, top, rx, ly, 1.2, D), line(rx, ly, lx, ly, 1.2, D), line(lx, ly, lx, by, 1.2, D), line(lx, by, nx, by, 1.2, D), line(nx, by, nx, Y0 + 24, 1.2, D));
        out.push(head((rx + lx) / 2, ly, 'r'), head(lx, (ly + by) / 2, 'd'), head(nx, Y0 + 24, 'u'));
        out.push(text(rx + 16, ly - 7, `${name} CONTINUES TO ${cols[ci + 1][0].name}`.toUpperCase(), 10, true), text(nx + 16, by + 3, `${name} FROM ${rows[rows.length - 1].name}`.toUpperCase(), 10, true));
      }
      c++;
    });
    // The riser's foot in the panel.
    const rx = first * (cw + GAP) + RX, no = ways.ways.findIndex((e) => e.kind === 'riser' && e.group === g) + 1, maxW = cw - RX - 20;
    foots.push(rx);
    out.push(text(rx + 16, Y0 + 24, `BUSBAR RISER ${name}`.toUpperCase().replace('BUSBAR RISER BUSBAR RISER', 'BUSBAR RISER'), 11, true));
    out.push(text(rx + 16, Y0 + 37, cut(`${g.buswayText}${g.icwKa !== undefined ? ` · Icw ${g.icwKa} kA` : ''} · ${g.lengthM.toFixed(1)} m`, maxW, 9), 9));
    out.push(text(rx + 16, Y0 + 49, cut(`TCL ${fmtFixed(g.tclKw, 2)} kW · MDL ${fmtFixed(g.result.demandKw, 2)} kW · Ib ${g.designA.toFixed(0)} A · diversity ${g.result.diversity.toFixed(2)} · ${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'}`, maxW, 9), 9));
    over.push(symSvg('flange', rx, F0 - 17.6, 1), text(rx + 16, F0 - 14, 'FLANGED END', 8.5));
    out.push(line(rx, F0 - 11.2, rx, B - 38), symSvg(g.breakerDevice === 'ACB' ? 'acb' : 'cb', rx, B - 26, SYM_SCALE.switch, true), line(rx, B - 14, rx, B));
    out.push(text(rx + 12, B - 30, `${g.breakerRatingA !== undefined ? `${g.breakerRatingA} A ` : ''}TP ${g.breakerDevice}`, 10, true), text(rx + 12, B - 18, `${g.faultKa !== undefined ? `${g.faultKa} kA · ` : ''}WAY ${no}`, 9));
    anchors.set(`riser:${g.riser.id}`, { x: rx - 10, y: B - 50, w: 20, h: 50 });
  }

  // The panel: one plain dotted rectangle, its name between the risers' feet.
  const sm = panelSummary(project, b), bus = busbarLines(b), isc = boardSummary(project, b).faultKA, tx = foots[0] + 140, tw = (foots[1] ?? W) - tx - 20;
  out.push(`<rect class="frame-ln" x="0.6" y="${n(F0)}" width="${n(W - 1.2)}" height="${n(frameH)}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="2 4.4" data-frame="${esc(b.id)}"/>`);
  const idW = textWidth(b.id, 14, true) + 10;
  out.push(text(tx, F0 + 20, b.id, 14, true), text(tx + idW, F0 + 20, cut([bus && `${bus[0]} ${bus[1].replace('BUSBAR', 'busbar')}`, Number.isFinite(isc) && `Isc ${isc.toFixed(1)} kA`].filter(Boolean).join(' · '), tw - idW, 9), 9));
  out.push(text(tx, F0 + 33, cut([`TCL ${fmtFixed(sm.tclKw, 2)} kW`, `MDL ${fmtFixed(sm.mdlKw, 2)} kW`, boardLocation(project, b)].filter(Boolean).join(' · '), tw, 9), 9));
  out.push(line(24, B, W - 24, B, 3.6, '', 'bus'));
  anchors.set(b.id, { x: 0, y: F0, w: W, h: frameH });

  const foot = frameH, spread = (W - 24 - waysAt - list.reduce((a, w) => a + w.w, 0)) / Math.max(1, list.length);
  let at = waysAt;
  for (const w of list) { const pitch = w.w + Math.min(40, Math.max(0, spread)); w.draw(at + 14 + (w.w - WAY_MIN) / 2 + 20, foot); at += pitch; }
  low.push(line(IN_X, endIn, IN_X, foot));
  supply(low, project, b, IN_X, foot, o.fedFrom);
  if (gen) low.push(line(genX, endIn, genX, foot), symSvg('gen', genX, foot + 14, 0.8), text(genX + 16, foot + 12, 'STANDBY GENERATOR', 10, true), text(genX + 16, foot + 24, `${gen.kva} kVA`, 9));

  // Low parts are drawn from the frame's top.
  for (const [key, r] of anchors) if (ways.ways.some((e) => e.kind === 'feeder' && (key === `f:${e.feeder.id}` || key === e.toBoard?.id))) anchors.set(key, { ...r, y: r.y + F0 });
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

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-w="${W}" data-h="${H}" font-family="Arial, Helvetica, sans-serif" font-size="9" fill="#000"><rect width="${W}" height="${H}" fill="#fff" style="stroke:none"/>${out.join('')}${over.join('')}<g transform="translate(0 ${n(F0)})">${low.join('')}</g>${marks.join('')}</svg>`;
  return { svg, w: W, h: H, columns: count, fits: W <= o.width && H <= o.height };
}

/** RISER LOAD of the sheet's side column: the riser's own title carries these figures, so it never adds a page. */
export function riserSheetSummary(project: Project, boardId: string): { title: string; rows: [string, string][]; ifRoom: true } | undefined {
  const { risers } = groupBoardWays(project, boardId);
  if (!risers.length) return undefined;
  const rows = risers.flatMap((g): [string, string][] => [
    ...(risers.length > 1 ? [[g.riser.name, ''] as [string, string]] : []),
    ['Connected load', `${fmtFixed(g.tclKw, 2)} kW`], ['Riser diversity', g.result.diversity.toFixed(2)],
    ['Maximum demand', `${fmtFixed(g.result.demandKw, 2)} kW`], [`Current at pf ${g.result.pf.toFixed(2)}`, `${g.designA.toFixed(0)} A`],
    ...(g.buswayRatingA ? [['Busway', `${g.buswayRatingA} A, ${((g.designA / g.buswayRatingA) * 100).toFixed(0)}% loaded`]] as [string, string][] : [])
  ]);
  return { title: 'RISER LOAD', rows, ifRoom: true };
}

/** What the riser sheet prints beyond the board and its feeders, for the sheet's fingerprint. */
export function riserSheetKey(project: Project, boardId: string): unknown {
  const b = project.boards.find((x) => x.id === boardId)!;
  return groupBoardWays(project, boardId).risers.map((g) => [
    g.riser.name, g.materialLabel, g.icwKa, +g.lengthM.toFixed(1), +g.result.diversity.toFixed(2), g.breakerDevice, g.breakerRatingA,
    riserRows(project, b, g).map((r) => [r.name, r.level, r.above, r.taps.map(({ t }) => { const s = panelSummary(project, t.board); return [t.board.id, t.tapOffA, +s.tclKw.toFixed(2), +s.mdlKw.toFixed(2)]; })])
  ]);
}
