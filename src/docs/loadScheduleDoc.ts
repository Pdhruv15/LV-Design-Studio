import { evaluateFeeder, type Status } from '../calc/electrical';
import { boardVoltageV } from '../calc/boardVoltage';
import { boardLocation } from '../model/levels';
import { breakerTypeOf, cpcOf } from '../calc/earthing';
import { boardPhaseKw, circuitCategory, circuitRef, circuitWatts, elcbGroups, type ElcbGroup, hasNoRcd, imbalancePct, loadItemsText, minWireMm2, pointColumns, rcbosOf, type Rcbo, scheduleCircuits, wattUnitText } from '../calc/loadSchedule';
import { incomerDeviceOf, type Board, type Feeder, type Project, type SpareWay } from '../types';
import { dbSpares, spareLabel, spareRef } from '../model/spareWays';
import { polesOf } from '../calc/bom';
import { cableTypeOf } from '../model/cableTypes';
import { cableBuildText, feederBuild } from '../model/cableRefs';
import { withNetwork } from '../calc/network';
import { boardSupplyText, isSinglePhaseBoard, nominalU0 } from '../calc/boardPhases';
import { fmtFixed } from '../util/format';
import type { SheetTable, SheetTableMerge } from './sheetTable';

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Rows of the DEWA-style load distribution schedule for one DB, shared by
 * the PDF and the CSV export. */
/** The board's incomer device as named on the SLD: its own setting (default isolator for a DB, non-automatic MCCB above),
 * else the supplying feeder's breaker when the drawing hides the incomer. */
export function incomerDeviceText(board: Board, incomer: Feeder | undefined): string {
  const dev = incomerDeviceOf(board);
  if (dev === 'MCCB-NA') return 'MCCB (NA)';
  if (dev === 'ISOL') return 'ISOLATOR';
  return dev ?? (incomer ? breakerTypeOf(incomer) : '');
}

/** The incomer as printed: rating from the supplying feeder, device as on the SLD, poles from the feeder (SP+N for a 2-core supply, TP+N for 4-core). */
export function incomerLabel(board: Board, incomer: Feeder | undefined): string {
  if (!incomer) return board.ratedCurrentA ? `${board.ratedCurrentA} A ${incomerDeviceText(board, undefined)}`.trim() : '';
  return `${incomer.breakerRatingA} A ${incomerDeviceText(board, incomer)} ${polesOf(incomer)}`;
}

/** The incomer label of a board, found from the project (feeder from its upstream board, if any). */
export const boardIncomerLabel = (project: Project, board: Board): string =>
  incomerLabel(board, project.feeders.find((f) => f.feedsBoardId === board.id && f.boardId === board.upstreamId));

/** The incoming cable build, fire-rated note and length (without the "CABLE SIZE:" prefix). */
function incomerCableValue(project: Project, incomer: Feeder | undefined): string {
  if (!incomer) return '—';
  const fr = cableTypeOf(project, incomer).fireRated ? ' (fire rated)' : '';
  return `${cableBuildText(feederBuild(project, incomer))}${fr}, ${incomer.lengthM} m`;
}

/** The incoming cable as on the cable schedule: parallel runs, construction (fire-rated / LSZH) and ECC. */
export function incomerCableText(project: Project, incomer: Feeder | undefined): string {
  return `CABLE SIZE: ${incomerCableValue(project, incomer)}`;
}

const PH = { R: 0, Y: 1, B: 2, RYB: 0 } as const;

/** One row of the DB schedule in way order: a circuit, or a spare / space. */
export type ScheduleEntry<R> =
  | { type: 'circuit'; row: R; way: number; ph: number; sl: number; group?: ElcbGroup; rcbo?: Rcbo; none?: string }
  | { type: 'spare'; spare: SpareWay; way: number; ph: number; sl: number; group?: ElcbGroup; rcbo?: undefined; none?: undefined };

type ElcbCellOf = { group?: ElcbGroup; rcbo?: Rcbo; none?: string };
const ownCell = (e: ElcbCellOf) => !!e.rcbo || !!e.none;

/** The ELCB column of a schedule, one item per row: for the first row of a cell its span with the ELCB group, RCBO or No
 * RCD reason it shows, null for the rows under it. A cell runs over consecutive rows of one group; an RCBO or No RCD
 * circuit is a one-row cell of its own (it splits a group around it); any other row is a one-row blank cell. */
export function elcbColumn(entries: ElcbCellOf[]): ({ span: number } & ElcbCellOf | null)[] {
  const out: ({ span: number } & ElcbCellOf | null)[] = [];
  let head = -1;
  entries.forEach((e, i) => {
    if (e.group && !ownCell(e) && head >= 0 && entries[head].group === e.group && !ownCell(entries[head])) {
      out.push(null);
      out[head]!.span++;
      return;
    }
    head = i;
    out.push({ span: 1, group: ownCell(e) ? undefined : e.group, rcbo: e.rcbo, none: e.rcbo ? undefined : e.none });
  });
  return out;
}

/** The ELCB column text of a row: "ELCB-2 40 A 30 mA 4P", "RCBO-1 20 A 30 mA 2P", "RCD-1 20 A 30 mA 2P add-on",
 * "No RCD (fire alarm panel)", or blank. */
export const elcbText = (e: ElcbCellOf): string =>
  e.rcbo ? `${e.rcbo.name} ${e.rcbo.label}` : e.none ? `No RCD (${e.none})` : e.group ? `ELCB-${e.group.index} ${e.group.label}` : '';

/** Remarks as printed: the user's remarks, then the mixed load items (e.g. "6×L1 10 W + 4×L2 20 W"). */
export const remarksText = (f: Feeder) => [f.remarks, loadItemsText(f)].filter(Boolean).join('; ');

export function loadScheduleRows(project: Project, boardId: string) {
  return withNetwork(project, () => loadScheduleRowsOf(project, boardId));
}

function loadScheduleRowsOf(project: Project, boardId: string) {
  const board = project.boards.find((b) => b.id === boardId)!;
  const circuits = scheduleCircuits(project, boardId);
  const incomer = project.feeders.find((f) => f.feedsBoardId === boardId && f.boardId === board.upstreamId);
  const groups = elcbGroups(project, board);
  const groupOf = new Map(groups.flatMap((g) => g.circuits.map((c) => [c.id, g] as const)));
  const rcboOf = new Map(rcbosOf(project, board).map((r) => [r.circuit.id, r] as const));
  const rows = circuits.map((f, i) => {
    const w = circuitWatts(f, board) || 0; // an unknown point type counts as 0, never NaN
    const ph = { R: '', Y: '', B: '' } as Record<'R' | 'Y' | 'B', string | number>;
    if (f.phase === 'RYB') (['R', 'Y', 'B'] as const).forEach((p) => (ph[p] = Math.round(w / 3)));
    else if (f.phase) ph[f.phase] = Math.round(w);
    const calc = evaluateFeeder(project, f).status;
    const minWire = minWireMm2(project, f);
    // A hand-set wire below the type's minimum is flagged for checking.
    const belowMin = f.cableCsaMm2 < minWire;
    const status: Status = calc === 'bad' ? 'bad' : belowMin ? 'warn' : calc;
    return { f, sl: i + 1, ref: circuitRef(f)!, watts: w, ph, group: groupOf.get(f.id), rcbo: rcboOf.get(f.id), none: hasNoRcd(f) ? f.noRcd : undefined, category: circuitCategory(f), minWire, belowMin, status };
  });
  // Spares and spaces in their slots between the circuits; Sl. No. runs over both.
  const entries: ScheduleEntry<(typeof rows)[number]>[] = [
    ...rows.map((r) => ({ type: 'circuit' as const, row: r, way: r.f.way!, ph: PH[r.f.phase!], sl: 0, group: r.group, rcbo: r.rcbo, none: r.none })),
    ...dbSpares(board).map((sp) => ({ type: 'spare' as const, spare: sp, way: sp.way!, ph: PH[sp.phase], sl: 0, group: groups.find((g) => g.ways.includes(sp.way!)) }))
  ].sort((a, b) => a.way - b.way || a.ph - b.ph);
  entries.forEach((e, i) => {
    e.sl = i + 1;
    if (e.type === 'circuit') e.row.sl = i + 1;
  });
  // Connected: the watts printed on the rows. Demand: after demand factors, with every outgoing way (sub-boards and equipment not on this schedule too).
  const connectedW = { R: 0, Y: 0, B: 0 };
  for (const r of rows) for (const ph of ['R', 'Y', 'B'] as const) connectedW[ph] += Number(r.ph[ph]) || 0;
  const scheduled = new Set(circuits.map((f) => f.id));
  const others = project.feeders.filter((f) => f.boardId === boardId && !scheduled.has(f.id));
  const phaseW = boardPhaseKw(project, boardId);
  const singlePhase = isSinglePhaseBoard(project, boardId); // nothing to balance
  return { board, incomer, groups, rows, entries, phaseW, connectedW, others, singlePhase, imbalance: singlePhase ? 0 : imbalancePct(phaseW) };
}

/** The DB's load schedule as a table for its board sheet (src/docs/sheetTable.ts): the same rows as the schedule
 * document, flat (the incomer and watt per unit above the table, the ELCB group in a column, totals at the foot). */
export function scheduleTable(project: Project, boardId: string): SheetTable {
  const { board, incomer, entries, phaseW, connectedW, others, singlePhase, imbalance } = loadScheduleRows(project, boardId);
  const columns = pointColumns(project, board);
  const w = (v: string | number) => (typeof v === 'number' ? fmtFixed(v, 0) : v);
  const kw = (v: number) => fmtFixed(v * 1000, 0);
  const cells = elcbColumn(entries);
  const elcb = (e: (typeof entries)[number], i: number) => (cells[i] ? elcbText(cells[i]!) : '');
  const merges: SheetTableMerge[] = [];
  cells.forEach((c, i) => { if (c && c.span > 1) merges.push({ row: i, col: 2, rowSpan: c.span }); });
  const rows = entries.map((e, i) => (e.type === 'spare'
    ? [String(e.sl), spareRef(e.spare), elcb(e, i), e.spare.kind === 'spare' ? String(e.spare.ratingA) : '', '', '', spareLabel(e.spare), ...columns.map(() => ''), '', '', '', e.spare.remarks ?? '']
    : [String(e.sl), e.row.ref, elcb(e, i), String(e.row.f.breakerRatingA), String(e.row.f.cableCsaMm2), String(cpcOf(e.row.f)), e.row.f.room ?? e.row.f.name ?? '', ...columns.map((t) => String(e.row.f.points?.[t.value] || '')), w(e.row.ph.R), w(e.row.ph.Y), w(e.row.ph.B), `${remarksText(e.row.f)}${e.row.status !== 'ok' ? ` (${e.row.status === 'bad' ? 'fails check' : 'check'})` : ''}`]));
  const blank = (n: number) => Array<string>(n).fill('');
  const footSpan = 7 + columns.length;
  const foot = [
    ['TOTAL CONNECTED LOAD (W)', ...blank(footSpan - 1), fmtFixed(connectedW.R, 0), fmtFixed(connectedW.Y, 0), fmtFixed(connectedW.B, 0), `Total ${fmtFixed(connectedW.R + connectedW.Y + connectedW.B, 0)} W`],
    [`MAXIMUM DEMAND (W)${others.length ? `, incl. ${others.length} other way(s)` : ''}${singlePhase ? '' : ` — phase imbalance ${imbalance.toFixed(0)} %`}`, ...blank(footSpan - 1), kw(phaseW.R), kw(phaseW.Y), kw(phaseW.B), `Total ${kw(phaseW.R + phaseW.Y + phaseW.B)} W`]
  ];
  return {
    title: `LOAD DISTRIBUTION SCHEDULE — ${board.id} (${boardSupplyText(project, board.id)})`,
    lines: [],
    info: {
      widths: [9, 17, 9, 18, 9, 38],
      rows: [
        [
          { label: 'DB No.', value: board.id, bold: true },
          { label: 'Description', value: board.name || '—' },
          { label: 'Location', value: boardLocation(project, board) || '—' }
        ],
        [
          { label: 'Fed from', value: board.upstreamId ?? '—' },
          { label: 'Incomer', value: incomerLabel(board, incomer) || '—' },
          { label: 'Incomer cable', value: incomerCableValue(project, incomer) }
        ]
      ]
    },
    head: ['Sl.', 'Cct', 'ELCB', 'MCB A', 'Wire mm²', 'ECC mm²', 'Room / area', ...columns.map((t) => t.label), 'R (W)', 'Y (W)', 'B (W)', 'Remarks'],
    ...(columns.length ? {
      subhead: { label: 'WATT / UNIT', labelSpan: 7, cells: [...columns.map((t) => wattUnitText(project, board, t.value)), '', '', '', ''] },
      verticalHead: columns.map((_, i) => 7 + i)
    } : {}),
    rows, foot, footSpan,
    widths: [3, 4, 10, 4, 5, 5, 16, ...columns.map(() => 4.5), 5, 5, 5, 10],
    left: [6, 7 + columns.length + 3],
    ...(merges.length ? { merges } : {}),
    wrap: true
  };
}

/** Print-ready HTML reproducing the DEWA "Load Distribution Schedule"
 * form for a 3-phase DB with R/Y/B circuit references. */
export function buildLoadScheduleHtml(project: Project, boardId: string): string {
  const { board, incomer, groups, entries: rows, phaseW, connectedW, others, singlePhase, imbalance } = loadScheduleRows(project, boardId);
  const columns = pointColumns(project, board);
  const pointCols = columns.map((t) => t.value);
  const incomerText = esc(incomerLabel(board, incomer));
  const kw = (v: number) => fmtFixed(v * 1000, 0);
  const watts = (v: string | number) => (typeof v === 'number' ? fmtFixed(v, 0) : v);

  // ELCB cells span their group's rows.
  const cells = elcbColumn(rows);
  const noElcb = !groups.length && !rows.some((r) => r.rcbo || r.none);
  const elcbCell = (i: number) => {
    if (noElcb) return i === 0 ? `<td rowspan="${rows.length}"></td>` : '';
    const c = cells[i];
    if (!c) return '';
    if (c.rcbo) return `<td class="v" rowspan="${c.span}">${c.rcbo.name}<br>${esc(c.rcbo.label)}</td>`;
    if (c.none) return `<td class="v" rowspan="${c.span}">No RCD<br>${esc(c.none)}</td>`;
    if (c.group) return `<td class="v" rowspan="${c.span}">ELCB-${c.group.index}<br>${esc(c.group.label)}</td>`; // a spare in a section with no circuits has no cell text
    return '<td></td>';
  };

  const body = rows
    .map((e, i) => e.type === 'spare' ? `<tr>
      ${i === 0 ? `<td class="v" rowspan="${rows.length}">${incomerText}</td>` : ''}
      ${elcbCell(i)}
      <td>${e.sl}</td><td><b>${spareRef(e.spare)}</b></td><td>${e.spare.kind === 'spare' ? e.spare.ratingA : ''}</td><td></td><td></td>
      <td class="l"><b>${spareLabel(e.spare)}</b></td>
      ${pointCols.map(() => '<td></td>').join('')}
      <td></td><td></td><td></td>
      <td class="l">${esc(e.spare.remarks ?? '')}</td>
    </tr>` : ((r) => `<tr>
      ${i === 0 ? `<td class="v" rowspan="${rows.length}">${incomerText}</td>` : ''}
      ${elcbCell(i)}
      <td>${r.sl}</td><td><b>${r.ref}</b></td><td>${r.f.breakerRatingA}</td><td>${r.f.cableCsaMm2}</td><td>${cpcOf(r.f)}</td>
      <td class="l">${esc(r.f.room ?? r.f.name)}</td>
      ${pointCols.map((t) => `<td>${r.f.points?.[t] || ''}</td>`).join('')}
      <td>${watts(r.ph.R)}</td><td>${watts(r.ph.Y)}</td><td>${watts(r.ph.B)}</td>
      <td class="l">${esc(remarksText(r.f))}${r.status !== 'ok' ? ` <span class="${r.status}">(${r.status === 'bad' ? 'fails check' : 'check'})</span>` : ''}</td>
    </tr>`)(e.row))
    .join('');

  const cable = esc(incomerCableText(project, incomer));

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(board.id)} load schedule</title><style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font: 9px/1.3 Arial, "Segoe UI", sans-serif; color: #111; margin: 0; }
    .hdr { display: grid; grid-template-columns: 1fr auto 1fr; align-items: end; gap: 8px; margin-bottom: 6px; }
    .hdr p { margin: 2px 0; font-size: 10px; } .hdr h1 { margin: 0; font-size: 14px; text-align: center; text-decoration: underline; }
    .hdr .c { text-align: center; } .hdr .r { text-align: right; }
    table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #333; padding: 2px 3px; text-align: center; }
    thead { display: table-header-group; } tr { break-inside: avoid; }
    th { font-weight: 600; font-size: 8px; } th.rot { writing-mode: vertical-rl; transform: rotate(180deg); white-space: nowrap; height: 58px; }
    td.l { text-align: left; } td.v { font-size: 8px; } .shade { background: #e4e4e4; }
    tr.total td { font-weight: 700; } .foot { margin-top: 6px; font-size: 9px; } .bad, .warn { color: #000; font-weight: 700; }
  </style></head><body>
  <div class="hdr">
    <div><p>PROJECT: VILLA / BUILDING: <b>${esc(project.name)}</b></p><p>DB No.: <b>${esc(board.id)}</b> — ${esc(board.name)}</p>
      <p>FED FROM: MDB / SMDB: <b>${esc(board.upstreamId ?? '—')}</b> / METER ENCLOSURE</p></div>
    <div class="c"><h1>LOAD DISTRIBUTION SCHEDULE</h1><p>( ${singlePhase ? `1 - Phase, ${nominalU0(boardVoltageV(project, board.id))} V` : `3 - Phase, ${boardVoltageV(project, board.id)} V`} )</p></div>
    <div class="r"><p>LOCATION OF DB: <b>${esc(boardLocation(project, board))}</b></p></div>
  </div>
  <table>
    <thead>
      <tr>
        <th rowspan="2">RATING OF INCOMER</th><th rowspan="2">RATG. OF ELCB</th><th rowspan="2">SL. No.</th><th rowspan="2">CIR No.</th>
        <th rowspan="2">MCB RTG. IN AMPS</th><th rowspan="2">CCT WIRE SIZE mm²</th><th rowspan="2">ECC WIRE SIZE mm²</th><th rowspan="2">ROOM / AREA</th>
        <th colspan="${pointCols.length}">CONNECTED LOADS / POINTS</th>
        <th colspan="3" class="shade">LOAD PER CIRCUIT - WATT</th><th rowspan="2">REMARKS</th>
      </tr>
      <tr>
        ${columns.map((t) => `<th class="rot">${esc(t.label)}</th>`).join('')}
        <th class="shade">R</th><th class="shade">Y</th><th class="shade">B</th>
      </tr>
      <tr><td colspan="8" class="l"><b>WATT / UNIT</b></td>${pointCols.map((t) => `<td>${esc(wattUnitText(project, board, t))}</td>`).join('')}<td class="shade" colspan="3"></td><td></td></tr>
    </thead>
    <tbody>${body}
      <tr class="total"><td colspan="${8 + pointCols.length}" style="text-align:right">TOTAL CONNECTED LOAD (W) — the circuits above</td>
        <td class="shade">${fmtFixed(connectedW.R, 0)}</td><td class="shade">${fmtFixed(connectedW.Y, 0)}</td><td class="shade">${fmtFixed(connectedW.B, 0)}</td>
        <td class="l">${fmtFixed(connectedW.R + connectedW.Y + connectedW.B, 0)} W</td></tr>
      <tr class="total"><td colspan="${8 + pointCols.length}" style="text-align:right">MAXIMUM DEMAND (W) — after demand factors${others.length ? `, incl. ${others.length} other way(s) not listed: ${esc(others.map((f) => f.feedsBoardId ?? f.id).join(', '))}` : ''}</td>
        <td class="shade">${kw(phaseW.R)}</td><td class="shade">${kw(phaseW.Y)}</td><td class="shade">${kw(phaseW.B)}</td>
        <td class="l">${kw(phaseW.R + phaseW.Y + phaseW.B)} W${singlePhase ? '' : ` · imbalance ${imbalance.toFixed(0)} %`}</td></tr>
    </tbody>
  </table>
  <div class="foot">
    <p>${cable}</p>
    <p>C.FAN = Ceiling Fan, EX.FAN = Exhaust Fan, SH. S/O = Shaver Socket-outlet, W/H = Water Heater, H/D = Hand Dryer, 'W' = Window type &amp; 'S' = Split type.
      Circuit references: R/Y/B = phase, number = way; RYB = 3-phase circuit.</p>
  </div>
  </body></html>`;
}

/** Same schedule as CSV (Excel). */
export function loadScheduleCsv(project: Project, boardId: string): { headers: string[]; rows: (string | number)[][] } {
  const { board, entries, phaseW, connectedW, others } = loadScheduleRows(project, boardId);
  const columns = pointColumns(project, board);
  const pointCols = columns.map((t) => t.value);
  const headers = ['ELCB', 'Sl. No.', 'Cir No.', 'MCB (A)', 'CCT wire (mm²)', 'ECC wire (mm²)', 'Room / area', ...columns.map((t) => t.label), 'R (W)', 'Y (W)', 'B (W)', 'Remarks'];
  const out: (string | number)[][] = [['', '', '', '', '', '', 'WATT / UNIT', ...pointCols.map((t) => wattUnitText(project, board, t)), '', '', '', '']];
  for (const e of entries) {
    if (e.type === 'spare') {
      const sp = e.spare;
      out.push([elcbText(e), e.sl, spareRef(sp), sp.kind === 'spare' ? sp.ratingA : '', '', '', spareLabel(sp), ...pointCols.map(() => ''), '', '', '', sp.remarks ?? '']);
      continue;
    }
    const r = e.row;
    out.push([
      elcbText(r), r.sl, r.ref, r.f.breakerRatingA, r.f.cableCsaMm2, cpcOf(r.f), r.f.room ?? '',
      ...pointCols.map((t) => r.f.points?.[t] ?? ''), r.ph.R, r.ph.Y, r.ph.B, remarksText(r.f)
    ]);
  }
  out.push(['', '', '', '', '', '', 'TOTAL CONNECTED', ...pointCols.map(() => ''), Math.round(connectedW.R), Math.round(connectedW.Y), Math.round(connectedW.B), 'circuits above']);
  out.push(['', '', '', '', '', '', 'MAXIMUM DEMAND', ...pointCols.map(() => ''), Math.round(phaseW.R * 1000), Math.round(phaseW.Y * 1000), Math.round(phaseW.B * 1000),
    `after demand factors${others.length ? `; incl. ${others.length} other way(s) not listed` : ''}`]);
  return { headers, rows: out };
}
