import { normalKw, runningKw } from '../calc/circuitDuty';
import type { Board, Feeder, Project } from '../types';
import { incomerDeviceOf, PANEL_SECTIONS } from '../types';
import type { FeederResult } from '../calc/electrical';
import { levelKaText, runsOf } from '../calc/electrical';
import { circuitRef } from '../calc/loadSchedule';
import { phaseBalance, PHASE_UNBALANCE_CHECK_PCT } from '../calc/phaseBalance';
import { boardRatedA, boardSummary } from '../calc/summary';
import { boardVoltageV } from '../calc/boardVoltage';
import { busbarIcwCheck } from '../calc/busbarIcw';
import { panelSummary } from '../docs/mdSheet';
import { boardLocation } from '../model/levels';
import { cableTypeOf } from '../model/cableTypes';
import { feederPhaseKw, phaseTag } from '../model/phases';
import { boardEarth, type BoardEarth } from '../model/boardEarth';
import { splitSld } from '../model/sldScope';
import { finalWayCount } from '../model/spareWays';
import { deviceKind, devicePoles } from './deviceText';
import { escapeHtmlAttr } from '../util/escape';
import { fmtFixed } from '../util/format';
import { boardSymbolOf } from './panelBox';
import { supplyPoint, type SupplyPoint } from './supplyPoint';
import { textWidth } from './panelLabels';
import { sourceSymSvg } from './sourceSymbol';
import { BOARD_HALF_H, symSvg, SYM_SCALE } from './symbolLibrary';

/** One board's single line diagram as a printable drawing (black on white,
 * SVG for the PDF sheet and the DXF): the supply and incomer, the busbar and
 * every outgoing circuit with its phase, then the panel summary (TCL, DF, MD,
 * fault level, R / Y / B loading, unbalance, earth) beside the circuit table
 * with each circuit's load on R, Y and B. Colour-free: status is written. */

const SP = 120, MARGIN = 50, BUS_Y = 150, BOX_Y = 270, BOX_H = 46, ROW = 18, SUM_Y = 24;
const PER_ROW = 12, ROW_SPAN = 230; // circuits per busbar row; height of one row
const SUM_W = 470, GAP = 40, SEC_W = 26, SEC_X = 64; // SEC_W: one panel section strip; SEC_X: past the last way's text
const COLS: [string, number, 'start' | 'end'][] = [
  ['REF', 64, 'start'], ['DESCRIPTION', 190, 'start'], ['BREAKER', 130, 'start'], ['CABLE', 150, 'start'], ['m', 40, 'end'],
  ['R kW', 58, 'end'], ['Y kW', 58, 'end'], ['B kW', 58, 'end'], ['Ib A', 52, 'end'], ['Vd %', 52, 'end'], ['STATUS', 70, 'start']
];
const TABLE_W = COLS.reduce((s, c) => s + c[1], 0);

/** Escaped for text and quoted attributes (project data is untrusted). */
const esc = escapeHtmlAttr;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const ln = (x1: number, y1: number, x2: number, y2: number, w = 1.2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#000" stroke-width="${w}"/>`;
const tx = (x: number, y: number, s: string, o: { anchor?: 'start' | 'middle' | 'end'; bold?: boolean; size?: number } = {}) =>
  `<text x="${x}" y="${y}" fill="#000" font-family="Arial, Helvetica, sans-serif" font-size="${o.size ?? 11}"${o.bold ? ' font-weight="bold"' : ''}${o.anchor && o.anchor !== 'start' ? ` text-anchor="${o.anchor}"` : ''}>${esc(s)}</text>`;
/** The bold row of a first board's supply on the sheet: the fixed words in capitals, the typed name as typed. */
export function sheetSupplyTitle(sp: SupplyPoint): string {
  if (sp.mode === 'unset') return 'SUPPLY NOT SET';
  if (sp.mode === 'board') return `FROM ${sp.name ?? 'A BOARD NOT NAMED'}`;
  if (!sp.name) return 'SOURCE';
  return sp.kind === 'utility' ? `${sp.name} SUPPLY` : sp.name;
}
/** The SUPPLY row of the summary for a first board without a transformer. */
function supplyRow(sp: SupplyPoint, board: Board): string {
  const ref = board.supply?.ref?.trim();
  const tail = ref ? `, ${ref}` : '';
  if (sp.mode === 'unset') return 'Not set';
  return sp.mode === 'board' ? `${sp.title} (not in this project)${tail}` : `${sp.title}${tail}`;
}
const kw = (v: number) => (v > 0.005 ? fmtFixed(v, 2) : '—');

/** IEC 60617 switching device on a vertical line from (x, y) to (x, y + 16), as on the SLD canvas. */
function switchSym(x: number, y: number, kind: 'breaker' | 'acb' | 'isolator' | 'nonauto'): string {
  let s = ln(x, y, x, y + 3);
  if (kind === 'isolator') s += ln(x - 4, y + 3, x + 4, y + 3);
  if (kind === 'nonauto') s += ln(x - 4, y - 2, x + 4, y - 2);
  if (kind !== 'isolator') s += `<path d="M${x - 3} ${y} l6 6 M${x + 3} ${y} l-6 6" stroke="#000" stroke-width="1.2" fill="none"/>`;
  s += ln(x, y + 16, x - 7, y + 5);
  if (kind === 'acb') s += `<path d="M${x - 4} ${y - 5} l4 -3 l4 3 M${x - 4} ${y + 20} l4 3 l4 -3" stroke="#000" stroke-width="1.2" fill="none"/>`;
  return s;
}
const kindOf = (f: Feeder) => (f.device === 'ISOL' ? 'isolator' : f.device === 'ACB' || deviceKind(f) === 'ACB' ? 'acb' : 'breaker');
const deviceText = (f: Feeder) => `${f.breakerRatingA} A ${devicePoles(f)} ${deviceKind(f)}`;
const cableText = (project: Project, f: Feeder) => `${runsOf(f) > 1 ? `${runsOf(f)}×` : ''}${f.cores}C×${f.cableCsaMm2} mm² CU/${cableTypeOf(project, f).code}`;
/** The earth path, split over two summary lines when long, and the incomer CPC's I²t check. */
function earthRows(e: BoardEarth): [string, string][] {
  const [path, sheet] = e.text.split(' · sheet ');
  const lines: [string, string][] = path.length > 52 && path.includes(' → ')
    ? [['EARTH', path.slice(0, path.indexOf(' → '))], ['', `→ ${path.slice(path.indexOf(' → ') + 3)}`]]
    : [['EARTH', path]];
  if (sheet) lines.push(['', `Earthing schematic: sheet ${sheet}`]);
  if (e.conductor) lines.push(['EARTH CONDUCTOR', e.conductor.text]);
  return lines;
}
const statusText = (r?: FeederResult) => (!r ? '' : r.status === 'bad' ? 'FAIL' : r.status === 'warn' ? 'CHECK' : 'OK');

export interface BoardSheetOptions {
  /** Drawing number of the sheet showing the board above, for the "FROM" note. */
  fromSheet?: string;
}

export function boardSheetSvg(project: Project, board: Board, results: FeederResult[], opts: BoardSheetOptions = {}): { svg: string; w: number; h: number } {
  const byId = new Map(results.map((r) => [r.feeder.id, r]));
  const feeders = project.feeders.filter((f) => f.boardId === board.id);
  // The drawing stops at final circuits: feeders to boards and major equipment are drawn, the lighting
  // and power circuits are one box referring to the schedule; the circuit table still lists every way.
  const { drawn, final } = splitSld(feeders, (f) => f);
  const n = drawn.length + (final.length ? 1 : 0);
  // A long busbar wraps onto further rows (at most PER_ROW circuits each, rows evened out), so a
  // DB with many ways still prints readably on A3; the rows are joined by a dashed continuation.
  const rowsN = Math.max(1, Math.ceil(n / PER_ROW)), perRow = Math.max(3, Math.ceil(n / rowsN));
  const diagramW = perRow * SP + 2 * MARGIN;
  const cx = MARGIN + (perRow * SP) / 2;
  const rowOf = (i: number) => Math.floor(i / perRow);
  const xs = Array.from({ length: n }, (_, i) => MARGIN + SP / 2 + (i % perRow) * SP);
  const dy = (i: number) => rowOf(i) * ROW_SPAN;
  const out: string[] = [];

  // Supply and incomer.
  const s = boardSummary(project, board);
  const icw = busbarIcwCheck(project, board);
  const riser = board.upstreamId ? project.busRisers?.find((r) => r.floors.some((f) => f.boardId === board.id)) : undefined;
  const sections = PANEL_SECTIONS.filter((x) => board.sections?.includes(x.value));
  const incomer = s.incomer;
  const dev = incomerDeviceOf(board);
  const sp = supplyPoint(project, board, false);
  let supplyRight = 0; // where the supply rows end, so the summary table starts beyond them
  if (sp) {
    // No transformer: the source's symbol, a continuation marker or a dashed stub, and the supply's lines beside it.
    if (sp.mode === 'source') out.push(sourceSymSvg(sp.kind, cx, 30), ln(cx, 41, cx, 90));
    else if (sp.mode === 'board') out.push(ln(cx, 0, cx, 90), `<path d="M${cx - 7} 20 L${cx} 32 L${cx + 7} 20" stroke="#000" stroke-width="1.2" fill="none"/>`);
    else out.push(`<line x1="${cx}" y1="0" x2="${cx}" y2="90" stroke="#000" stroke-width="1.2" stroke-dasharray="5 3"/>`);
    // The title and every line but the reference (the SUPPLY row below carries it). Up to 6 rows: the pitch tightens to
    // 13 for the sixth, so the last baseline (79) stays 12 or more above the INCOMER label's (108).
    const rows = [sheetSupplyTitle(sp), ...(sp.refLine ? sp.lines.slice(0, -1) : sp.lines)], rx = sp.mode === 'board' ? cx + 14 : cx + 20;
    const pitch = rows.length > 5 ? 13 : 15;
    rows.forEach((t, i) => out.push(tx(rx, 14 + i * pitch, t, { bold: !i })));
    supplyRight = rx + Math.max(...rows.map((t, i) => textWidth(t, 11, !i)));
  } else if (!board.upstreamId) {
    out.push(ln(cx, 0, cx, 18), `<circle cx="${cx}" cy="30" r="12" fill="none" stroke="#000" stroke-width="1.2"/><circle cx="${cx}" cy="44" r="12" fill="none" stroke="#000" stroke-width="1.2"/>`);
    out.push(tx(cx + 22, 30, `TRANSFORMER ${board.sourceKva ?? '—'} kVA`, { bold: true }), tx(cx + 22, 44, `11/${(boardVoltageV(project, board.id) / 1000).toFixed(3)} kV · Z ${board.sourceImpedancePct ?? '—'} %`));
    out.push(ln(cx, 56, cx, 90));
  } else {
    // The board above as its symbol (the line alone when it is not in the project).
    const up = project.boards.find((b) => b.id === board.upstreamId);
    out.push(up ? `${symSvg(boardSymbolOf(project, up), cx, 14, SYM_SCALE.legend, false, !!up.existing)}${ln(cx, 14 + BOARD_HALF_H * SYM_SCALE.legend, cx, 90)}` : ln(cx, 0, cx, 90));
    // A board on a busway riser is named by its tap-off, the riser's source board below it.
    const sheetNote = opts.fromSheet ? ` (SHEET ${opts.fromSheet})` : '';
    const lines = riser
      ? [`FROM ${riser.name} (TAP-OFF)`, `BUSWAY RISER FROM ${board.upstreamId}${sheetNote}`]
      : [`FROM ${board.upstreamId}${sheetNote}`];
    if (incomer) lines.push(`${cableText(project, incomer)} · ${incomer.lengthM} m`, `${deviceText(incomer)} at ${board.upstreamId}`);
    lines.forEach((t, i) => out.push(tx(cx + (up ? 20 : 14), 14 + i * 15, t, { bold: !i })));
  }
  if (dev) {
    out.push(switchSym(cx, 96, dev === 'ISOL' ? 'isolator' : dev === 'ACB' ? 'acb' : dev === 'MCCB-NA' ? 'nonauto' : 'breaker'));
    out.push(tx(cx + 14, 108, `INCOMER ${board.ratedCurrentA ? `${board.ratedCurrentA} A ` : ''}${dev === 'MCCB-NA' ? 'MCCB (NA)' : dev}`));
    out.push(ln(cx, 112, cx, BUS_Y));
  } else out.push(ln(cx, 90, cx, BUS_Y));

  // Busbar (one line per row; later rows continue from the first).
  const x1 = MARGIN + 10, x2 = diagramW - MARGIN - 10;
  for (let r = 0; r < rowsN; r++) {
    const y = BUS_Y + r * ROW_SPAN;
    const last = Math.min(n, (r + 1) * perRow) - 1;
    out.push(`<line data-dxf-layer="BUSBAR" x1="${x1}" y1="${y}" x2="${r ? Math.max(xs[last] + 50, x1 + 120) : x2}" y2="${y}" stroke="#000" stroke-width="4"/>`);
    if (r) {
      out.push(`<path d="M${x1} ${y - ROW_SPAN} H${x1 - 20} V${y} H${x1}" stroke="#000" stroke-width="1.5" stroke-dasharray="6 4" fill="none"/>`);
      out.push(tx(x1, y - 8, `${board.id} BUSBAR (CONTINUED)`, { size: 10 }));
    }
  }
  // One line when it clears the incomer line; else stacked upwards (busbar, then system, then Icw) as needed.
  const mat = board.busbarMaterial === 'aluminium' ? 'AL' : 'CU', icwText = icw ? `Icw ${fmtFixed(icw.icwKa, Number.isInteger(icw.icwKa) ? 0 : 1)} kA / 1 s` : '';
  const oneLine = `${board.id} · ${board.ratedCurrentA ? `${board.ratedCurrentA} A, ` : ''}3φ 4W, ${project.frequencyHz} Hz ${mat} BUSBAR${icw ? ` · ${icwText}` : ''}`;
  const fits = (t: string) => x1 + t.length * 11 * 0.62 < cx - 8;
  const label: string[] = [];
  if (fits(oneLine)) label.push(oneLine);
  else for (const part of [`${board.id} · ${board.ratedCurrentA ? `${board.ratedCurrentA} A ` : ''}${mat} BUSBAR`, `3φ 4W, ${project.frequencyHz} Hz`, ...(icw ? [icwText] : [])]) {
    const joined = label.length ? `${label[label.length - 1]} · ${part}` : '';
    if (label.length && fits(joined)) label[label.length - 1] = joined; else label.push(part);
  }
  label.forEach((t, i) => out.push(tx(x1, BUS_Y - 8 - (label.length - 1 - i) * 14, t, { bold: true })));
  out.push(tx(x2, BUS_Y - 8, `Isc ${levelKaText(s.faultKA)} kA${icw ? (icw.assumed ? ' vs Icw — not verified' : icw.ok ? ' ≤ Icw' : ' > Icw — CHECK') : ''}`, { anchor: 'end' }));

  // Panel sections (fire alarm interface, control, BMS…) as labelled strips at the busbar's end.
  const secX0 = Math.max((n ? xs[Math.min(n, perRow) - 1] + SP / 2 : x2) + SEC_X, x2 + 14); // past the busbar and the last way's text
  const secTop = BUS_Y - 28, secBottom = BOX_Y + (rowsN - 1) * ROW_SPAN + BOX_H + 24;
  sections.forEach((x, k) => {
    const left = secX0 + k * SEC_W, mid = left + SEC_W / 2 + 3.5, midY = (secTop + secBottom) / 2;
    out.push(`<rect x="${left}" y="${secTop}" width="${SEC_W}" height="${secBottom - secTop}" fill="none" stroke="#000" stroke-width="1"/>`);
    out.push(`<text x="${mid}" y="${midY}" transform="rotate(-90 ${mid} ${midY})" fill="#000" font-family="Arial, Helvetica, sans-serif" font-size="10" text-anchor="middle">${esc(x.label.toUpperCase())}</text>`);
  });

  // Outgoing circuits.
  drawn.forEach((f, i) => {
    const x = xs[i], o = dy(i);
    const BUS_Y_ = BUS_Y + o, BOX_Y_ = BOX_Y + o;
    out.push(ln(x, BUS_Y_, x, 176 + o), switchSym(x, 176 + o, kindOf(f)), ln(x, 192 + o, x, BOX_Y_));
    out.push(tx(x + 8, 188 + o, deviceText(f), { size: 10 }));
    out.push(tx(x + 8, 201 + o, `${f.breakerIcuKa ? `${f.breakerIcuKa} kA` : ''}${f.rcdMa ? ` · ${f.rcdMa} mA RCD` : ''}`, { size: 10 }));
    // Cable on two short lines, so it stays within its own column.
    out.push(tx(x + 8, 222 + o, `${runsOf(f) > 1 ? `${runsOf(f)}×` : ''}${f.cores}C×${f.cableCsaMm2} mm²`, { size: 10 }), tx(x + 8, 235 + o, cut(`CU/${cableTypeOf(project, f).code} · ${f.lengthM} m`, 18), { size: 10 }));
    out.push(`<rect x="${x - SP / 2 + 8}" y="${BOX_Y_}" width="${SP - 16}" height="${BOX_H}" fill="none" stroke="#000" stroke-width="1"/>`);
    out.push(tx(x, BOX_Y_ + 16, circuitRef(f) ?? f.id, { anchor: 'middle', bold: true, size: 10.5 }));
    out.push(tx(x, BOX_Y_ + 30, cut(f.room || f.name || '—', 17), { anchor: 'middle', size: 10 }));
    out.push(tx(x, BOX_Y_ + 42, f.feedsBoardId ? `→ ${f.feedsBoardId}` : `${fmtFixed(runningKw(f), 2)} kW`, { anchor: 'middle', size: 10 }));
    const tag = phaseTag(f);
    out.push(tx(x, BOX_Y_ + BOX_H + 16, tag === 'RYB' ? 'RYB' : tag ? `PH ${tag}` : 'PH —', { anchor: 'middle', bold: true, size: 10.5 }));
  });
  if (final.length) {
    const i = n - 1, x = xs[i], o = dy(i), left = x - SP / 2 + 8;
    const kwSum = final.reduce((t, f) => t + normalKw(f), 0);
    out.push(`<line x1="${x}" y1="${BUS_Y + o}" x2="${x}" y2="${BOX_Y + o}" stroke="#000" stroke-width="1.2" stroke-dasharray="6 4"/>`);
    out.push(tx(x + 8, 188 + o, `${finalWayCount(board, final.length)} WAYS`, { size: 10 }));
    out.push(`<rect x="${left}" y="${BOX_Y + o}" width="${SP - 16}" height="${BOX_H + 18}" fill="none" stroke="#000" stroke-width="1" stroke-dasharray="6 4"/>`);
    out.push(tx(x, BOX_Y + o + 14, 'FINAL CIRCUITS', { anchor: 'middle', bold: true, size: 10.5 }));
    out.push(tx(x, BOX_Y + o + 27, `${final.length} nos · ${fmtFixed(kwSum, 2)} kW`, { anchor: 'middle', size: 10 }));
    out.push(tx(x, BOX_Y + o + 40, 'REFER DB LOAD', { anchor: 'middle', size: 10 }));
    out.push(tx(x, BOX_Y + o + 53, 'SCHEDULE', { anchor: 'middle', size: 10 }));
  }

  // Panel summary.
  const ps = panelSummary(project, board);
  const pb = phaseBalance(project, board.id);
  const three = (r: Record<'R' | 'Y' | 'B', number>, d: number) => `${fmtFixed(r.R, d)} / ${fmtFixed(r.Y, d)} / ${fmtFixed(r.B, d)}`;
  const over = pb.unbalancePct > PHASE_UNBALANCE_CHECK_PCT + 1e-9;
  const rows: [string, string][] = [
    ['BOARD', cut(`${board.id}${board.name && board.name !== board.id ? ` — ${board.name}` : ''}`, 40)],
    ['LOCATION', cut(boardLocation(project, board) || '—', 40)],
    ['SUPPLY', riser ? `Tap-off from ${riser.name} (${board.upstreamId})${opts.fromSheet ? `, sheet ${opts.fromSheet}` : ''}` : board.upstreamId ? `From ${board.upstreamId}${opts.fromSheet ? `, sheet ${opts.fromSheet}` : ''}` : sp ? supplyRow(sp, board) : `Transformer ${board.sourceKva ?? '—'} kVA`],
    ['TCL / DF / MD', `${fmtFixed(ps.tclKw, 2)} kW / ${ps.df.toFixed(2)} / ${fmtFixed(ps.mdlKw, 2)} kW`],
    ...(ps.aggregateKw === undefined ? [] : [['AGGREGATE MD', `${fmtFixed(ps.aggregateKw, 2)} kW`] as [string, string]]),
    ['DEMAND CURRENT', `${fmtFixed(s.currentA, 1)} A${boardRatedA(board) ? ` of ${boardRatedA(board)} A (${fmtFixed(s.loadingPct ?? 0, 0)} %)` : ''}`],
    ['FAULT LEVEL', `${s.faultKA.toFixed(1)} kA`],
    ...(icw ? [['BUSBAR Icw', `${fmtFixed(icw.icwKa, Number.isInteger(icw.icwKa) ? 0 : 1)} kA / 1 s — ${icw.assumed ? 'not verified: assumed source' : icw.ok ? 'OK' : 'CHECK (below the fault level)'}`] as [string, string]] : []),
    ...(sections.length ? [['SECTIONS', sections.map((x) => x.label).join(', ')] as [string, string]] : []),
    ['R / Y / B LOAD', `${three(pb.kw, 2)} kW`],
    ['R / Y / B CURRENT', `${three(pb.currentA, 1)} A`],
    ['NEUTRAL CURRENT', `${fmtFixed(pb.neutralA, 1)} A`],
    ['CURRENT UNBALANCE', pb.singlePhase ? 'Not applicable (single-phase board)' : `${pb.unbalancePct.toFixed(1)} % (check ≤ ${PHASE_UNBALANCE_CHECK_PCT} %)${over ? ' — CHECK' : ''}`],
    ...(pb.unassigned.length ? [['NO PHASE SET', `${pb.unassigned.length} single-phase circuit${pb.unassigned.length === 1 ? '' : 's'}`] as [string, string]] : []),
    ...earthRows(boardEarth(project, board))
  ];
  const sx = Math.max(diagramW - MARGIN, supplyRight, sections.length ? secX0 + sections.length * SEC_W : 0) + GAP; // beside the diagram and its sections
  out.push(tx(sx, SUM_Y - 8, 'PANEL SUMMARY', { bold: true, size: 12 }));
  out.push(`<rect x="${sx}" y="${SUM_Y}" width="${SUM_W}" height="${rows.length * ROW}" fill="none" stroke="#000" stroke-width="1"/>`);
  rows.forEach(([k, v], i) => {
    const y = SUM_Y + i * ROW;
    if (i) out.push(ln(sx, y, sx + SUM_W, y, 0.5));
    out.push(tx(sx + 6, y + 13, k, { size: 10, bold: true }), tx(sx + 150, y + 13, cut(v, 52), { size: 10 }));
  });
  out.push(ln(sx + 144, SUM_Y, sx + 144, SUM_Y + rows.length * ROW, 0.5));

  // Circuit table.
  const tx0 = MARGIN; // full width under the diagram
  const TABLE_Y = Math.max(BOX_Y + (rowsN - 1) * ROW_SPAN + BOX_H + 40, SUM_Y + rows.length * ROW) + 36;
  const lines = feeders.length + 2;
  out.push(tx(tx0, TABLE_Y - 8, 'CIRCUITS', { bold: true, size: 12 }));
  out.push(`<rect x="${tx0}" y="${TABLE_Y}" width="${TABLE_W}" height="${lines * ROW}" fill="none" stroke="#000" stroke-width="1"/>`);
  const cell = (row: number, values: string[], bold = false) => {
    let x = tx0;
    COLS.forEach(([, w, a], k) => {
      out.push(tx(a === 'end' ? x + w - 5 : x + 5, TABLE_Y + row * ROW + 13, values[k] ?? '', { anchor: a, size: 10, bold }));
      x += w;
    });
    if (row) out.push(ln(tx0, TABLE_Y + row * ROW, tx0 + TABLE_W, TABLE_Y + row * ROW, row === 1 || row === lines - 1 ? 1 : 0.5));
  };
  cell(0, COLS.map((c) => c[0]), true);
  const tot = { R: 0, Y: 0, B: 0 };
  feeders.forEach((f, i) => {
    const r = byId.get(f.id);
    const k = feederPhaseKw(project, f);
    tot.R += k.R; tot.Y += k.Y; tot.B += k.B;
    cell(i + 1, [circuitRef(f) ?? f.id, cut(f.feedsBoardId ? `${f.room || f.name || ''} → ${f.feedsBoardId}`.trim() : f.room || f.name || '—', 30), deviceText(f), cut(cableText(project, f), 25), String(f.lengthM),
      kw(k.R), kw(k.Y), kw(k.B), r ? fmtFixed((r.breakerIb ?? r.ib), 1) : '', r ? fmtFixed(r.vdTotalPct, 2) : '', statusText(r)]);
  });
  cell(lines - 1, ['', 'TOTAL', '', '', '', kw(tot.R), kw(tot.Y), kw(tot.B), '', '', ''], true);
  let cx0 = tx0;
  for (const [, w] of COLS.slice(0, -1)) { cx0 += w; out.push(ln(cx0, TABLE_Y, cx0, TABLE_Y + lines * ROW, 0.5)); }

  const W = Math.max(sx + SUM_W + MARGIN, 2 * MARGIN + TABLE_W);
  const H = TABLE_Y + lines * ROW + 20;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" data-w="${W}" data-h="${H}">${out.join('')}</svg>`, w: W, h: H };
}
