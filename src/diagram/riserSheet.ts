import { transformerNote } from '../calc/sourceLinks';
import type { Board, Project } from '../types';
import { transformerPrimaryKv } from '../calc/transformerVoltage';
import { boardVoltageV } from '../calc/boardVoltage';
import { panelSummary } from '../calc/panelDemand';
import { boardSummary } from '../calc/summary';
import { groupBoardWays, type RiserTapOffItem, type RiserWayGroup } from '../model/boardRiserWays';
import { atsLines, atsOf, breakerLines, changeoverBreakers, isInterlocked } from '../model/changeover';
import { incomerItems } from '../model/incomerItems';
import { boardLocation, findFloor, floorLabel, floorList } from '../model/levels';
import { txName } from '../model/transformers';
import { incomerDeviceOf } from '../types';
import { fmtFixed } from '../util/format';
import { feederSwitchOf } from './IecSymbols';
import { boardSymbolOf } from './panelBox';
import { breakerText, busbarLines, incomerTexts, genTexts, textWidth } from './panelLabels';
import { boardWays, cable, couplerWays, cableText, cut, esc, generatorAt, head, incomer, line, n, refMark, sheetMarks, sheetSvg, text, WAY_MIN, ATS_GEN_DX, ATS_SCALE, atsSides, type AnchorBox, type PanelSheetOpts } from './panelSheetParts';
import { sourceSymSvg } from './sourceSymbol';
import { splitRows } from './separateBoards';
import { supplyPoint } from './supplyPoint';
import { symStretch, symSvg, symTurned, SYM_SCALE } from './symbolLibrary';

/** The SLD sheet of a board that feeds busbar risers (printable SVG, black and white): the board at the foot, each riser
 * going up through the floors it serves, continued in the next column when the sheet's height is used, the columns joined
 * by a dashed link. Floors below the board are drawn under it, the riser running down beside the panel. Every device is a symbol of src/diagram/symbolLibrary.tsx, so a change there shows here. */

export interface RiserSheet { svg: string; w: number; h: number; columns: number; fits: boolean }

/** One storey of a riser column; without tap-offs it can stand for the run of floors the riser only passes. */
interface Row { name: string; level: string; taps: { t: RiserTapOffItem; no: number }[]; above?: { name: string; level: string }; below?: true }

const ROW = 48, ROW_MAX = 62; // height of one tap-off's storey
const COL_MIN = 540, GAP = 48; // a column and the room between two
const RX = 108; // riser line from its column's left end
const TOP = 48; // over the top slab: the link to the next column
const FOOT = 78, BUS = 70; // ground slab to the panel frame, frame to busbar
const GEN_DX = 192, IN_X = 192;
const PANEL_DX = RX + 14, FEED_DX = 60; // with floors below: the panel's frame past the trunking, and the breaker in it
const BELOW_GAP = 8, END_DROP = 28; // under the panel: to its floor slab, and past the lowest slab for the end cap
const SIDE_PANEL = 640, SIDE_GAP = 120, SIDE_PITCH = 110; // a further riser going down stands right of the frame: its breaker inside the frame

const elev = (m: number) => `${m < 0 ? '−' : '+'}${Math.abs(m).toFixed(2)} m`;

/** The storeys a riser goes through, bottom first: the floors below the panel's own down to the lowest tap-off (`below`,
 * the highest of them naming the panel's floor over it), then every floor above the panel up to the last tap-off. */
export function riserRows(project: Project, board: Board, g: RiserWayGroup): Row[] {
  const taps = g.tapOffs.map((t, i) => ({ t, no: i + 1, floor: findFloor(project.building, t.board.level) }));
  const placed = taps.every((x) => x.floor) && new Set(taps.map((x) => x.floor!.buildingId)).size === 1;
  if (!placed) return taps.map(({ t, no }) => ({ name: t.floor.name || t.floorLabel, level: '', taps: [{ t, no }] }));
  const floors = floorList(project.building).filter((f) => f.buildingId === taps[0].floor!.buildingId);
  const found = findFloor(project.building, board.level), from = found && found.buildingId === floors[0].buildingId ? found : undefined;
  const orders = taps.map((x) => x.floor!.order), top = Math.max(...orders), low = Math.min(...orders);
  const down = !!from && low < from.order, own = !!from && orders.includes(from.order);
  const short = (f: (typeof floors)[number]) => (textWidth(f.name, 11, true) <= RX - 14 ? f.name : f.tag);
  const storeys = (first: number, last: number): Row[] => {
    const rows: Row[] = [];
    let passed: typeof floors = [];
    const flush = () => {
      if (passed.length) rows.push({ name: passed.length > 1 ? `${passed[0].tag}–${passed[passed.length - 1].tag}` : passed[0].name, level: elev(passed[0].elevationM), taps: [] });
      passed = [];
    };
    for (const f of floors) {
      if (f.order < first || f.order > last) continue;
      const here = taps.filter((x) => x.floor!.order === f.order);
      if (!here.length) { passed.push(f); continue; }
      flush();
      rows.push({ name: short(f), level: elev(f.elevationM), taps: here });
    }
    flush();
    return rows;
  };
  const under = down ? storeys(low, from!.order - 1).map((r): Row => ({ ...r, below: true })) : [];
  if (under.length) under[under.length - 1].above = own ? { name: '', level: '' } : { name: short(from!), level: elev(from!.elevationM) };
  const rows = storeys(down ? from!.order + (own ? 0 : 1) : Math.min(low, from ? from.order + 1 : Infinity), top);
  const next = floors.find((f) => f.order === top + 1);
  if (next && rows.length) rows[rows.length - 1].above = { name: short(next), level: elev(next.elevationM) };
  return [...under, ...rows];
}
/** The floor named under a cable-fed board. */
const floorNamed = (project: Project, to: Board) => { const f = findFloor(project.building, to.level); return f ? floorLabel(project.building, f) : ''; };
/** The boards a riser sheet's panel feeds by cable, each with the floor the sheet names (for the sheet's fingerprint). */
export const cableFedFloors = (project: Project, boardId: string): [string, string][] =>
  groupBoardWays(project, boardId).ways.flatMap((e) => (e.kind === 'feeder' && e.toBoard ? [[e.toBoard.id, floorNamed(project, e.toBoard)] as [string, string]] : []));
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

/** The tap-off unit on a riser at (x, y): the library's unit with the way's own device in it and its rating above. */
export const tapOffUnit = (x: number, y: number, ratingA: number | undefined, device: Parameters<typeof symSvg>[0] = 'cb') => {
  const s = 1.37, cx = x + 21 * s;
  return symSvg('tapoff', cx, y, s) + symTurned(device, cx, y, 90, SYM_SCALE.device, true) + (ratingA ? text(cx, y - 8.6, `${ratingA} A`, 8.5, true, 'middle') : '');
};
const TAP_W = 48;
/** Where an outgoing way's line stands in its room. */
const wayAt = (w: { w: number }) => 34 + (w.w - WAY_MIN) / 2;

/** The busway's three lines as an elbowed run: through `pts`, the outer lines 4.4 to each side as on the library's trunking. */
function elbow(a: [number, number][], b: [number, number][], c: [number, number][]) {
  const d = (pts: [number, number][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');
  return `<g data-lib="busduct"><path d="${d(a)}${d(c)}" fill="none" stroke="#000" stroke-width="1.2"/><path d="${d(b)}" fill="none" stroke="#000" stroke-width="3"/></g>`;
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
    out.push(symSvg('tx', x, y + 16 * SYM_SCALE.source, SYM_SCALE.source), line(x, y + 32 * SYM_SCALE.source, x, y + 60));
    const kv = transformerPrimaryKv(project, b);
    lines([`${txName(project, b.id) ?? 'TRANSFORMER'} · ${b.sourceKva} kVA`, `${+kv.toFixed(2)} / ${+(boardVoltageV(project, b.id) / 1000).toFixed(3)} kV · ${b.vectorGroup ?? 'Dyn11'} · ${b.sourceImpedancePct ?? '—'}% Z`, b.rmu?.trim() ? `from ${b.rmu.trim()}` : `from ${+kv.toFixed(2)} kV supply`, ...[transformerNote(project, b) ?? []].flat()]);
    return;
  }
  const sp = supplyPoint(project, b, true);
  if (sp?.mode === 'source') out.push(sourceSymSvg(sp.kind, x, y + 21, 21));
  else out.push(line(x, y, x, y + 10), head(x, y, 'u'));
  if (sp) lines([sp.title, ...sp.lines.slice(0, 3)]);
}

/** The sheet of `boardId`, laid out for the paper's drawing area. */
export function riserSheetDrawing(project: Project, boardId: string, o: PanelSheetOpts): RiserSheet | undefined {
  const b = project.boards.find((x) => x.id === boardId);
  const ways = b ? groupBoardWays(project, boardId) : undefined;
  if (!b || !ways?.risers.length) return undefined;
  const refs = !!o.cableRefs, out: string[] = [], over: string[] = [];
  const anchors = new Map<string, AnchorBox>();

  // The panel's part first: its height decides the room left for the floors.
  const low: string[] = [], B0 = BUS;
  const items = incomerItems(project, b), gen = b.standby, locked = isInterlocked(b), k = locked ? changeoverBreakers(project, b) : undefined;
  const inc = incomerTexts(project, b), ir = b.protection?.irSetting ?? b.supply?.irSetting;
  const set = (v?: number) => (v ? ` · SET ${v.toFixed(2)}` : '');
  const icu = inc?.icu ?? (inc && b.incomerBreaker?.icuKa ? `${b.incomerBreaker.icuKa} kA` : '');
  const mains = k ? { withdrawable: k.mains.drawOut, lines: [`${k.mains.ratingA ?? '—'} A 4P ${k.mains.device}`, `${k.mains.icuKa ? `${k.mains.icuKa} kA` : ''}${set(k.mains.irSetting)}`.replace(/^ · /, '')] }
    : inc ? { withdrawable: incomerDeviceOf(b) === 'ACB', lines: [inc.device, `${icu}${set(ir)}`.replace(/^ · /, ''), inc.lock ?? ''].filter((t, i) => !i || t) } : undefined;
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
    // The changeover switch under the incomer, upside down: the mains straight up to it, the generator to its other side.
    const y = endIn + 32;
    low.push(symSvg('ats', IN_X, y, ATS_SCALE, true), ...atsSides(IN_X, y + 39));
    atsLines(ats).forEach((t, i) => low.push(text(IN_X + ATS_GEN_DX + 26, y - 4 + i * 11, t, 9, !i)));
    low.push(line(IN_X, y + 26, IN_X, y + 50), `<path class="ln" d="M${IN_X + ATS_GEN_DX} ${y + 26}V${y + 42}H${genX}V${y + 50}" fill="none" stroke="#000" stroke-width="1.2"/>`);
    endIn = y + 50;
  }

  // Outgoing ways: the feeders of the board, then its spares and any circuits listed on the load schedule.
  const waysAt = (gen ? genX + 178 : IN_X + 118);
  const gap = ways.ways.some((e) => e.kind === 'feeder' && !e.toBoard && e.feeder.localIsolator) ? 20 : 0; // local isolators, outside the panel
  const floorOf = (to: Board) => floorNamed(project, to);
  const list = boardWays(project, b, ways, low, anchors, { refs, gap, valuesOf: o.valuesOf, floorOf });
  list.push(...couplerWays(project, b, low, o.tiesTo));

  const frameH = Math.max(endIn + 6, B0 + Math.max(0, ...list.map((w) => w.reach)) + 6);
  const more = o.valuesOf ? Math.max(0, ...ways.ways.map((e) => (e.kind === 'feeder' ? o.valuesOf!(e.feeder).length : 0))) : 0;
  const floorLine = ways.ways.some((e) => e.kind === 'feeder' && e.toBoard && floorOf(e.toBoard)) ? 11 : 0;
  const under = 74 + gap + (more + 1) * 11 + floorLine, block = FOOT + frameH + under;

  // The columns. Floors below the panel stay in their riser's first column, under the panel.
  const found = ways.risers.map((g) => ({ g, rows: riserRows(project, b, g) }));
  const height = (rows: Row[]) => rows.reduce((a2, r) => a2 + units(r), 0);
  const belowU = Math.max(0, ...found.map((p) => height(p.rows.filter((r) => r.below))));
  const tail = belowU ? BELOW_GAP + END_DROP : 0; // the ground slab under the panel and the riser's lower end
  const upRoom = o.height - TOP - block - belowU * ROW - tail;
  // The first riser going down takes the first column (beside the panel), any other going down the last ones.
  const downs = found.filter((p) => p.rows.some((r) => r.below));
  const order = [...downs.slice(0, 1), ...found.filter((p) => !downs.includes(p)), ...downs.slice(1)];
  const plans = order.map(({ g, rows }) => {
    const up = rows.filter((r) => !r.below), cols = up.length ? columnsOf(up, upRoom >= ROW ? upRoom : o.height - TOP - block) : [[]];
    return { g, cols, below: rows.filter((r) => r.below) };
  });
  const count = plans.reduce((a, p) => a + p.cols.length, 0);
  const tapText = (t: RiserTapOffItem) => {
    const f = t.feeder, same = !t.tapOffA || t.tapOffA === f.breakerRatingA, full = breakerText(f, true);
    return `${same ? full.replace(/^\S+\s/, '') : full} · ${f.breakerIcuKa} kA`;
  };
  const noW = 34, all = plans.flatMap((p) => p.g.tapOffs);
  const symX = RX + TAP_W + 8 + Math.max(noW + Math.max(...all.map((t) => textWidth(tapText(t), 9))), (refs ? 16 : 0) + Math.max(...all.map((t) => textWidth(cableText(project, t.feeder, refs), 9)))) + 12;
  const loadsOf = (t: RiserTapOffItem) => { const s = panelSummary(project, t.board); return [`TCL ${fmtFixed(s.tclKw, 2)} · MD ${fmtFixed(s.mdlKw, 2)} kW`, ...(o.valuesOf?.(t.feeder) ?? [])].join(' · '); };
  const nameX = symX + 42, colNeed = Math.max(COL_MIN, nameX + Math.max(...all.map((t) => Math.max(textWidth(t.board.id, 11, true), textWidth(loadsOf(t), 9)))) + 6);
  // The room the ways need: their widths, and what the text of any of them runs past them.
  let span = 0, right = 0;
  for (const w of list) { right = Math.max(right, span + wayAt(w) + (w.right ?? 0) + 6); span += w.w; }
  const past = Math.max(0, right - span);
  // Risers going down: the panel stands right of the first one's trunking, and ends short of the next one's.
  const dx = downs.length ? PANEL_DX : 0, side = downs.length > 1 ? plans.slice(-(downs.length - 1)) : [];
  const sideAt = count - side.reduce((a, p) => a + p.cols.length, 0);
  const inner = Math.max(waysAt + span + past, side.length ? SIDE_PANEL + (side.length - 1) * SIDE_PITCH : 0);
  const sideNeed = side.length ? Math.ceil((dx + inner + 16 - RX) / sideAt - GAP) : 0;
  const need = Math.max(count * Math.max(colNeed, sideNeed) + (count - 1) * GAP, dx + inner);
  const W = Math.max(o.width, Math.ceil(need)), cw = (W - (count - 1) * GAP) / count;
  const PR = side.length ? sideAt * (cw + GAP) + RX - 16 : W; // the panel's right edge
  const tallest = Math.max(0, ...plans.flatMap((p) => p.cols.map(height))) + belowU;
  const room = o.height - TOP - block - tail, row = Math.min(ROW_MAX, Math.max(ROW, Math.floor(room / tallest)));
  const Y0 = TOP + (tallest - belowU) * row, F0 = Y0 + FOOT, B = F0 + B0, G = Y0 + block + BELOW_GAP;
  const H = Math.ceil(belowU ? G + belowU * row + END_DROP : Y0 + block);

  let c = 0;
  const foots: number[] = [];
  const crossings: number[] = []; // the trunkings that pass the ground slab
  for (const plan of plans) {
    const { g, cols, below } = plan, name = g.riser.name, first = c, both = cols[0].length > 0, sideNo = side.indexOf(plan);
    cols.forEach((rows, ci) => {
      const x0 = c * (cw + GAP), x1 = x0 + cw, rx = x0 + RX, last = ci === cols.length - 1, down = !ci && below.length > 0;
      const slab = (y: number, nm: string, lvl: string) => {
        for (const [a, z] of [[x0, rx - 6.4], [rx + 6.4, x1]]) out.push(line(a, y, z, y, 0.6, '', ''), line(a, y + 5.6, z, y + 5.6, 0.6, '', ''));
        over.push(symSvg('firebarrier', rx, y + 2.8, 1));
        if (nm) out.push(text(x0 + 3, y - 18, nm, 11, true));
        if (lvl) out.push(text(x0 + 3, y - 6, lvl, 9));
      };
      /** A storey whose floor slab is at `y`; returns its height. */
      const storey = (r: Row, y: number) => {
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
        return h;
      };
      let y = Y0;
      for (const r of rows) {
        slab(y, r.name, r.level);
        y -= storey(r, y);
      }
      let bottom = G;
      if (down) {
        for (const r of [...below].reverse()) {
          bottom += units(r) * row;
          slab(bottom, r.name, r.level);
          storey(r, bottom);
        }
        crossings.push(rx);
      }
      const end = bottom + END_DROP - 8;
      // The trunking, from the panel (or the link, or the lower end) to the end cap (or the next link). A riser only going
      // down has no run above: it starts at the elbow of its feed.
      const top = last ? y + 14 : y + 2, bot = down ? end : ci ? Y0 + 24 : F0 - 24;
      if (rows.length) out.push(symStretch('busduct', rx, top, bot));
      if (down) {
        over.push(symSvg('endcap', rx, end, 1));
        out.push(text(rx - 12, end + 3, 'END CAP', 8, true, 'end'));
      }
      if (rows.length && last) {
        const roof = rows[rows.length - 1].above;
        for (const d of [0, 5.6]) out.push(line(x0, y + d, x1, y + d, 0.6, '', ''));
        if (roof) out.push(text(x0 + 3, y - 18, roof.name, 11, true), text(x0 + 3, y - 6, roof.level, 9));
        over.push(symSvg('endcap', rx, top, 1));
        out.push(text(rx - 12, top + 3, 'END CAP', 8, true, 'end'));
      } else if (rows.length) {
        const lx = x1 + GAP / 2, nx = (c + 1) * (cw + GAP) + RX, ly = top - 26, by = Y0 + 50, D = '8 5';
        out.push(line(rx, top, rx, ly, 1.2, D), line(rx, ly, lx, ly, 1.2, D), line(lx, ly, lx, by, 1.2, D), line(lx, by, nx, by, 1.2, D), line(nx, by, nx, Y0 + 24, 1.2, D));
        out.push(head((rx + lx) / 2, ly, 'r'), head(lx, (ly + by) / 2, 'd'), head(nx, Y0 + 24, 'u'));
        out.push(text(rx + 16, ly - 7, `${name} CONTINUES TO ${cols[ci + 1][0].name}`.toUpperCase(), 10, true), text(nx + 16, by + 3, `${name} FROM ${rows[rows.length - 1].name}`.toUpperCase(), 10, true));
      }
      c++;
    });
    // The riser's foot in the panel: under the trunking, or (floors below) beside it, the feed going across to it.
    const rx = first * (cw + GAP) + RX, no = ways.ways.findIndex((e) => e.kind === 'riser' && e.group === g) + 1;
    const fx = !below.length ? rx : sideNo < 0 ? rx + FEED_DX : PR - SIDE_GAP - (side.length - 1 - sideNo) * SIDE_PITCH;
    // The title is beside the breaker; a riser right of the frame has it beside its trunking, under the feed.
    const titleX = sideNo < 0 ? fx + 16 : rx + 16, titleY = Y0 + (sideNo < 0 ? 24 : 46);
    const maxW = !below.length || sideNo >= 0 ? cw - RX - 20 : (cols.length > 1 ? cw : plans.length > 1 ? cw + GAP + RX : W) - fx - 26;
    foots.push(fx);
    out.push(text(titleX, titleY, `BUSBAR RISER ${name}`.toUpperCase().replace('BUSBAR RISER BUSBAR RISER', 'BUSBAR RISER'), 11, true));
    out.push(text(titleX, titleY + 13, cut(`${g.buswayText}${g.icwKa !== undefined ? ` · Icw ${g.icwKa} kA` : ''} · ${g.lengthM.toFixed(1)} m`, maxW, 9), 9));
    out.push(text(titleX, titleY + 25, cut(`TCL ${fmtFixed(g.tclKw, 2)} kW · MD ${fmtFixed(g.result.demandKw, 2)} kW · Ib ${g.designA.toFixed(0)} A · diversity ${g.result.diversity.toFixed(2)} · ${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'}`, maxW, 9), 9));
    if (below.length) {
      // The feed: up from the flange and across to the trunking, teeing into it or turning down with it.
      const to = sideNo < 0 ? 1 : -1, ey = Y0 + 30 - (sideNo < 0 ? 0 : sideNo * 14), fy = F0 - 24, w = 4.4;
      const low = G + height(below) * row + END_DROP - 8, at = rx + to * w;
      out.push(both
        ? elbow([[at, ey - w], [fx + to * w, ey - w], [fx + to * w, fy]], [[rx, ey], [fx, ey], [fx, fy]], [[at, ey + w], [fx - to * w, ey + w], [fx - to * w, fy]])
        : elbow([[fx + to * w, fy], [fx + to * w, ey - w], [rx - to * w, ey - w], [rx - to * w, low]], [[fx, fy], [fx, ey], [rx, ey], [rx, low]], [[fx - to * w, fy], [fx - to * w, ey + w], [at, ey + w], [at, low]]));
      if (both) out.push(text(rx - to * 12, ey + 3, 'TEE', 8, true, to > 0 ? 'end' : 'start'));
    }
    over.push(symSvg('flange', fx, F0 - 17.6, 1), text(fx + 16, F0 - 14, 'FLANGED END', 8.5));
    out.push(line(fx, F0 - 11.2, fx, B - 38), symSvg(g.breakerDevice === 'ACB' ? 'acb' : 'cb', fx, B - 26, SYM_SCALE.switch, true), line(fx, B - 14, fx, B));
    out.push(text(fx + 12, B - 30, `${g.breakerRatingA !== undefined ? `${g.breakerRatingA} A ` : ''}TP ${g.breakerDevice}`, 10, true), text(fx + 12, B - 18, `${g.faultKa !== undefined ? `${g.faultKa} kA · ` : ''}WAY ${no}`, 9));
    anchors.set(`riser:${g.riser.id}`, { x: fx - 10, y: B - 50, w: 20, h: 50 });
  }

  // The floor of the panel, between it and the floors under it.
  if (belowU) {
    const at = [...crossings].sort((a, z) => a - z), slabs = plans.flatMap((p) => p.below.slice(-1)).map((r) => r.above!);
    const named = slabs.every((a) => a.name) ? slabs[0] : undefined;
    [0, ...at.map((x) => x + 6.4)].forEach((a, i) => { const z = i < at.length ? at[i] - 6.4 : W; out.push(line(a, G, z, G, 0.6, '', ''), line(a, G + 5.6, z, G + 5.6, 0.6, '', '')); });
    for (const x of at) over.push(symSvg('firebarrier', x, G + 2.8, 1));
    if (named) out.push(text(3, G - 18, named.name, 11, true), text(3, G - 6, named.level, 9));
  }

  // The panel: one plain dotted rectangle, its name between the risers' feet.
  const sm = panelSummary(project, b), bus = busbarLines(b), isc = boardSummary(project, b).faultKA, atX = [...foots].sort((a, z) => a - z), tx = atX[0] + 140, tw = Math.min(atX[1] ?? PR, PR) - tx - 20;
  out.push(`<rect class="frame-ln" x="${n(dx + 0.6)}" y="${n(F0)}" width="${n(PR - dx - 1.2)}" height="${n(frameH)}" fill="none" stroke="#000" stroke-width="1.2" stroke-dasharray="2 4.4" data-frame="${esc(b.id)}"/>`);
  const idW = textWidth(b.id, 14, true) + 10;
  out.push(text(tx, F0 + 20, b.id, 14, true), text(tx + idW, F0 + 20, cut([bus && `${bus[0]} ${bus[1].replace('BUSBAR', 'busbar')}`, Number.isFinite(isc) && `Isc ${isc.toFixed(1)} kA`].filter(Boolean).join(' · '), tw - idW, 9), 9));
  out.push(text(tx, F0 + 33, cut([`TCL ${fmtFixed(sm.tclKw, 2)} kW`, `MD ${fmtFixed(sm.mdlKw, 2)} kW`, ...(sm.aggregateKw === undefined ? [] : [`Aggregate MD ${fmtFixed(sm.aggregateKw, 2)} kW`]), boardLocation(project, b)].filter(Boolean).join(' · '), tw, 9), 9));
  out.push(line(dx + 24, B, PR - 24, B, 3.6, '', 'bus'));
  anchors.set(b.id, { x: dx, y: F0, w: PR - dx, h: frameH });

  const foot = frameH, spread = (PR - dx - Math.max(24, past) - waysAt - span) / Math.max(1, list.length);
  let at = waysAt;
  for (const w of list) { const pitch = w.w + Math.min(40, Math.max(0, spread)); w.draw(at + wayAt(w), foot, B0); at += pitch; }
  // The sources stand clear of the frame.
  const src = foot + 8;
  low.push(line(IN_X, endIn, IN_X, src));
  supply(low, project, b, IN_X, src, o.fedFrom);
  if (gen) low.push(line(genX, endIn, genX, src), ...generatorAt(genX, src + 21, genTexts(project, b), 'u'));

  // Low parts are drawn from the frame's top.
  for (const [key, r] of anchors) if (ways.ways.some((e) => e.kind === 'feeder' && (key === `f:${e.feeder.id}` || key === e.toBoard?.id))) anchors.set(key, { ...r, x: r.x + dx, y: r.y + F0 });
  const marks = sheetMarks(anchors, W, o);

  const svg = sheetSvg(W, H, `${out.join('')}${over.join('')}<g transform="translate(${n(dx)} ${n(F0)})">${low.join('')}</g>${marks}`);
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
    riserRows(project, b, g).map((r) => [r.name, r.level, r.above, ...(r.below ? ['below'] : []), r.taps.map(({ t }) => { const s = panelSummary(project, t.board); return [t.board.id, t.tapOffA, +s.tclKw.toFixed(2), +s.mdlKw.toFixed(2)]; })])
  ]);
}
