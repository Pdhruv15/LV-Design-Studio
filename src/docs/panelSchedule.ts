import type { Board, Feeder, Project } from '../types';
import { interlockOfTie, tiePoles } from '../model/interlocks';
import { DEFAULT_CABLE_TYPE, incomerDeviceOf } from '../types';
import { boardSupplyText } from '../calc/boardPhases';
import { boardVoltageV } from '../calc/boardVoltage';
import { dutyOf, fireLoad, normalKw } from '../calc/circuitDuty';
import { conductorText, designCurrentA, runsOf } from '../calc/electrical';
import { txRatio } from '../calc/hvSupply';
import { circuitRef, isScheduleCircuit } from '../calc/loadSchedule';
import { feedersOn, withNetwork } from '../calc/network';
import { connectedPhaseKw, feederConnected, panelSummary, runningPhaseKw, sum } from '../calc/panelDemand';
import { boardsInSupplyOrder, boardSummary } from '../calc/summary';
import { deviceKind, devicePoles } from '../diagram/deviceText';
import { incomerTexts, sparePoles } from '../diagram/panelLabels';
import { supplyPoint } from '../diagram/supplyPoint';
import { groupBoardWays } from '../model/boardRiserWays';
import { atsLines, atsOf, changeoverBreakers } from '../model/changeover';
import { feederBuild } from '../model/cableRefs';
import { cableTypeDef, cableTypeOf } from '../model/cableTypes';
import { recordedPQ } from '../model/existing';
import { boardLocation } from '../model/levels';
import { isDbBoard, spareWaysOf } from '../model/spareWays';
import { txTags } from '../model/transformers';
import type { ScheduleSheet } from './scheduleSheet';
import type { SheetTable, SheetTableInfoCell } from './sheetTable';

/** The load schedule of a main, sub-main, motor control or emergency board as a drawing sheet: how the board is fed,
 * every way with its breaker, cable, connected load and own maximum demand, then the board's demand from the sum of the
 * ways to the loading of its incomer and transformer. Every figure is the one the SLD and the calculations use. */

/** A board's schedule, always with its maximum demand under it. */
export type PanelSchedule = ScheduleSheet & { under: SheetTable };

const NONE = '—';
const kw = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amps = (v: number) => (Number.isFinite(v) && v > 0 ? v.toFixed(0) : NONE);
const pct = (v: number) => `${v.toFixed(0)} %`;
const METER = { '1-PH': 'kWh meter, 1-phase', '3-PH': 'kWh meter, 3-phase', CT: 'kWh meter, CT' };
const SPD = { T1: 'Type 1', T2: 'Type 2', 'T1+2': 'Type 1+2' };

/** Boards that get a schedule of their own: every board with ways that is not a final DB (its schedule is on its DB sheet). */
export const panelScheduleBoards = (project: Project): Board[] =>
  boardsInSupplyOrder(project).filter((b) => !isDbBoard(b) && feedersOn(project, b.id).length > 0);

/** The cable of a way: "2 × 4C 120 mm² + 2 × 1C 95 mm² ECC", its type when it is not the usual one, FR when fire-rated. */
function cableText(project: Project, f: Feeder): string {
  if (f.busduct || (f.inlineTx && f.lengthM === 0)) return conductorText(f);
  const b = feederBuild(project, f), type = cableTypeOf(project, f), n = runsOf(f) > 1 ? `${runsOf(f)} × ` : '';
  const other = type.fireRated ? ' FR' : type.code !== cableTypeDef(DEFAULT_CABLE_TYPE).code ? `, ${type.label.replace(/ \(.*\)$/, '')}` : '';
  return `${n}${f.cores}C ${f.cableCsaMm2} mm²${b.ecc ? ` + ${n}1C ${b.ecc} mm² ECC` : ''}${other}`;
}

const fedFrom = (project: Project, b: Board): string =>
  `${normalSupply(project, b)}${b.standby ? `; standby generator ${b.standby.kva} kVA` : ''}`;

function normalSupply(project: Project, b: Board): string {
  if (b.upstreamId) {
    const riser = (project.busRisers ?? []).find((r) => r.sourceBoardId === b.upstreamId && r.floors.some((f) => f.boardId === b.id));
    return riser ? `${b.upstreamId}, ${riser.name}` : b.upstreamId;
  }
  if (b.sourceKva) return `${txTags(project).get(b.id) ?? 'Transformer'}, ${b.sourceKva} kVA, ${txRatio(project, b)}`;
  return supplyPoint(project, b, false)?.title ?? NONE;
}

/** " Interlock A with the incomers: 2 of 3 closed." */
const lockNote = (p: Project, tieId: string): string => { const g = interlockOfTie(p, tieId); return g ? ` Interlock ${g.id} with the incomers: ${g.closed} of ${g.of} closed.` : ''; };

function incomerText(project: Project, b: Board, incomer: Feeder | undefined): string {
  const ats = b.standby ? atsOf(project, b) : undefined;
  if (ats) return atsLines(ats).join(', ');
  const mains = changeoverBreakers(project, b)?.mains;
  if (mains) return `${mains.ratingA ? `${mains.ratingA} A ` : ''}4P ${mains.device}${mains.icuKa ? `, ${mains.icuKa} kA` : ''}, interlocked with the generator's`;
  const t = incomerTexts(project, b), icu = incomer?.breakerIcuKa ?? b.incomerBreaker?.icuKa ?? b.supply?.faultKa;
  const breaks = incomerDeviceOf(b) !== 'ISOL' && incomerDeviceOf(b) !== 'MCCB-NA';
  if (t) return `${t.device}${breaks && icu ? `, ${icu} kA` : ''}`;
  const rating = b.supply?.ratingA ?? b.ratedCurrentA;
  return rating ? `${rating} A${b.supply?.device ? ` ${b.supply.device}` : ''}${b.supply?.device && icu ? `, ${icu} kA` : ''}` : NONE;
}

/** A typical sheet's schedule: the ways of each of its boards and the board's demand, narrow enough to stand under the drawing. */
export const eachBoardSchedule = (project: Project, boardId: string): SheetTable | undefined => {
  const s = panelSchedule(project, boardId);
  if (!s) return undefined;
  const { info: _i, linesFirst: _l, ...t } = s.table, last = t.head.length - 1;
  const meters = t.rows.every((r) => !r[last] || r[last].startsWith('kWh meter, ') && !r[last].includes(';')), some = t.rows.some((r) => r[last]);
  const value = (label: string) => s.under.rows.find((r) => r[1].startsWith(label));
  const [, by, md] = s.under.rows, blank = (row: string[]) => row.map((v, i) => (i === last ? '' : v));
  const total = Array<string>(t.head.length).fill('');
  total[0] = `MAXIMUM DEMAND OF EACH BOARD (${by[1].charAt(0).toLowerCase()}${by[1].slice(1)} ${by[2]})`;
  total[last - 2] = md[2].replace(/ kW$/, ''); total[last - 1] = (value('Load current')?.[2] ?? '').replace(/ A$/, '');
  return {
    ...t, title: 'LOAD SCHEDULE — EACH BOARD', lines: [],
    head: t.head.map((h, i) => (i === last && some && meters ? 'kWh meter' : h)),
    rows: t.rows.map((r) => r.map((v, i) => (i === last && meters ? v.replace('kWh meter, ', '') : v))),
    foot: [...t.foot.map(blank), total],
    left: some && meters ? [2, 7] : t.left,
    widths: [8, 20, 31, 13, 9, 12, 8, 46, 13, 13, 13, 13, 19, 18, 15, some && !meters ? 30 : 15]
  };
};

/** A board's own maximum demand and what it makes at the supply, without and with the capacitor banks: the figures of its
 * schedule (`p` in normal operation; a board whose loads run only in a fire is taken with them on). */
export function boardDemand(p: Project, board: Board) {
  const onlyFire = sum(runningPhaseKw(p, board.id)) < 1e-9 && fireLoad(p, board.id).p > 0;
  const at = (q: Project) => boardSummary(onlyFire ? { ...q, fireMode: true } : q, q.boards.find((b) => b.id === board.id)!);
  const s = panelSummary(p, board), md = s.aggregateKw ?? s.mdlKw, sm = at(p);
  const isBank = (f: Feeder) => !!f.kvar && !f.feedsBoardId;
  const bareSm = p.feeders.some(isBank) ? at({ ...p, feeders: p.feeders.filter((f) => !isBank(f)) }) : sm;
  const bankKvar = bareSm.demandKvar - sm.demandKvar, banked = Math.abs(bankKvar) > 1e-6;
  const pf0 = bareSm.powerFactor || 1, kva0 = md / pf0, kvar0 = kva0 * Math.sqrt(Math.max(0, 1 - pf0 * pf0));
  // The bank gives the same kvar at the printed demand.
  const kvar = banked ? kvar0 - bankKvar : kvar0, kva = banked ? Math.hypot(md, kvar) : kva0;
  return { md, sm, onlyFire, banked, pf0, kva0, kvar0, kvar, kva, currentA: (kva * 1000) / (Math.sqrt(3) * boardVoltageV(p, board.id)) };
}

interface Way { cells: string[]; mdKw: number }

/** The schedule of a board, or undefined for a board that is not there. `sldNo`: the sheet its diagram is on. */
export const panelSchedule = (project: Project, boardId: string, sldNo?: string): PanelSchedule | undefined => {
  // The normal supply, whatever the SLD is showing: the fire-only loads are named, not added.
  const p = project.fireMode ? { ...project, fireMode: undefined } : project;
  return withNetwork(p, () => scheduleOf(p, boardId, sldNo));
};

function scheduleOf(p: Project, boardId: string, sldNo?: string): PanelSchedule | undefined {
  const board = p.boards.find((b) => b.id === boardId);
  if (!board) return undefined;
  const runs = sum(runningPhaseKw(p, boardId)), onlyFire = runs < 1e-9 && fireLoad(p, boardId).p > 0;
  const grouped = groupBoardWays(p, boardId);
  const incomer = p.feeders.find((f) => f.feedsBoardId === boardId && f.boardId === board.upstreamId);
  const ways: Way[] = [];
  let standby = false, fireOnly = false, fr = !!incomer && !!cableTypeOf(p, incomer).fireRated;
  const push = (cells: string[], mdKw = 0) => ways.push({ cells: [String(ways.length + 1), ...cells], mdKw });

  const feederWay = (f: Feeder, to?: Board) => {
    const bank = !!f.kvar && !to, duty = to ? 'always' : dutyOf(f);
    const fire = to ? sum(runningPhaseKw(p, to.id)) < 1e-9 && fireLoad(p, to.id).p > 0 : duty === 'fire';
    const own = to ? panelSummary(p, to) : undefined;
    const counted = !f.generation && !bank && duty !== 'standby' && (!fire || onlyFire);
    const md = !counted ? 0 : own ? own.aggregateKw ?? own.mdlKw : fire ? f.loadKw : normalKw(f);
    const con = to ? connectedPhaseKw(p, to.id) : feederConnected(f), loads = !bank && !f.generation;
    if (duty === 'standby') standby = true;
    if (fire && !onlyFire) fireOnly = true;
    if (cableTypeOf(p, f).fireRated && !f.busduct) fr = true;
    const phase = (v: number) => (loads && v > 0 ? kw(v) : NONE);
    const remarks = [f.remarks, f.generation ? `Generation, ${f.loadKw} kW` : '', duty === 'standby' ? 'Standby' : '', fire && !onlyFire ? 'Fire only' : '', f.existing ? 'Existing' : '', f.kwhMeter ? METER[f.kwhMeter] : '']
      .filter(Boolean).join('; ');
    push([to?.id ?? circuitRef(f) ?? f.id, to ? to.name || NONE : f.name || f.id, f.device === 'ISOL' ? 'ISOL' : deviceKind(f), String(f.breakerRatingA), devicePoles(f), f.device === 'ISOL' ? NONE : String(f.breakerIcuKa),
      cableText(p, f), String(f.lengthM), phase(con.R), phase(con.Y), phase(con.B), loads ? kw(sum(con)) : NONE, counted ? kw(md) : NONE, counted || bank || f.generation ? amps(designCurrentA(f, p)) : NONE, remarks], md);
  };

  for (const w of grouped.ways) {
    if (w.kind === 'feeder') { feederWay(w.feeder, w.toBoard); continue; }
    const g = w.group, ids = g.tapOffs.map((t) => t.board.id);
    push([g.riser.name, `${ids.length > 1 ? `${ids[0]} to ${ids[ids.length - 1]}` : ids[0] ?? ''}, ${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'}`, g.breakerDevice, g.breakerRatingA ? String(g.breakerRatingA) : NONE, 'TP', g.faultKa ? String(g.faultKa) : NONE,
      `${g.buswayRatingA ? `${g.buswayRatingA} A ` : ''}TPN+E ${g.materialLabel === 'Cu' ? 'copper' : 'aluminium'} busway`, g.lengthM.toFixed(1), kw(g.phases.R), kw(g.phases.Y), kw(g.phases.B), kw(g.tclKw), kw(g.result.demandKw), amps(g.designA), ''], g.result.demandKw);
  }
  // The final circuits of a board that also feeds loads directly, after its feeders.
  for (const f of feedersOn(p, boardId)) if (isScheduleCircuit(f)) feederWay(f, f.feedsBoardId ? p.boards.find((b) => b.id === f.feedsBoardId) : undefined);
  for (const w of spareWaysOf(board)) {
    const spare = w.kind === 'spare';
    push([NONE, spare ? 'Spare' : 'Space', spare ? w.device ?? (w.ratingA > 1600 ? 'ACB' : 'MCCB') : NONE, spare ? String(w.ratingA) : NONE, sparePoles(w), spare && w.icuKa ? String(w.icuKa) : NONE, ...Array<string>(8).fill(NONE), w.remarks ?? '']);
  }

  const con = connectedPhaseKw(p, boardId), rec = recordedPQ(p, board);
  const sumMd = ways.reduce((a, w) => a + w.mdKw, 0);
  const table: SheetTable = {
    title: `LOAD SCHEDULE — ${board.id}`,
    lines: [[board.name, sldNo ? `Single line diagram: ${sldNo}` : ''].filter(Boolean).map((s) => `${s}.`).join(' ')],
    linesFirst: true,
    info: infoOf(p, board, incomer),
    head: ['Way', 'Reference', 'Load served', 'Type', 'A', 'Poles', 'kA', 'Cable or busway', 'Length m', 'R', 'Y', 'B', 'Total connected kW', 'Maximum demand kW', 'Current A', 'Remarks'],
    groups: [{ at: 3, span: 4, label: 'Breaker' }, { at: 9, span: 3, label: 'Connected load, kW' }],
    rows: ways.map((w) => w.cells),
    foot: [['TOTAL OF THE WAYS', ...Array<string>(8).fill(''), kw(con.R), kw(con.Y), kw(con.B), kw(sum(con)), kw(sumMd), '', '']],
    footSpan: 9,
    widths: [10, 29, 52, 13, 12, 13, 10, 70, 14, 17, 17, 17, 21, 21, 16, 52],
    left: [2, 7, 15],
    wrap: true
  };

  // The board's own maximum demand, the figure the SLD prints. The ways' demands bring it down by the diversity between
  // them; where the board has a demand factor of its own instead, it is that factor on the connected load.
  const { md, banked, pf0, kva0, kva, currentA } = boardDemand(p, board);
  const byWays = sumMd > 0 && md <= sumMd * 1.005 && !rec;
  const running = sum(runningPhaseKw(p, boardId));
  const rating = incomer?.breakerRatingA ?? board.supply?.ratingA ?? board.ratedCurrentA;
  const items: [string, string][] = [
    ...(byWays ? [['Maximum demand, sum of the ways', `${kw(sumMd)} kW`], ['Diversity between the ways', (md / sumMd).toFixed(2)]]
      : [['Connected load in normal operation', `${kw(onlyFire ? sum(con) : running)} kW`], ['Demand factor of the board', (md / ((onlyFire ? sum(con) : running) || 1)).toFixed(2)]]) as [string, string][],
    [`Maximum demand of ${board.id} (A × B)`, `${kw(md)} kW`],
    [banked ? `Before the capacitor bank, power factor ${pf0.toFixed(2)}` : `Apparent power, power factor ${pf0.toFixed(2)}`, `${kva0.toFixed(0)} kVA`],
    ...(banked ? [[`With the capacitor bank, power factor ${(md / (kva || 1)).toFixed(2)}`, `${kva.toFixed(0)} kVA`] as [string, string]] : []),
    [banked ? 'Load current with the capacitor bank' : 'Load current', `${currentA.toFixed(0)} A`],
    ...(rating ? [[`Loading of the ${rating} A incomer`, pct((currentA / rating) * 100)] as [string, string]] : []),
    ...(board.sourceKva ? [[`Loading of transformer ${txTags(p).get(board.id) ?? ''}, ${board.sourceKva} kVA`, pct((kva / board.sourceKva) * 100)] as [string, string]] : [])
  ];
  const under: SheetTable = {
    title: 'BOARD MAXIMUM DEMAND', lines: [], head: ['', 'Item', 'Value'],
    rows: items.map(([a, v], i) => [String.fromCharCode(65 + i), a, v]), boldRows: [2], foot: [], widths: [10, 104, 36], left: [1], wrap: true
  };

  const usual = cableTypeDef(DEFAULT_CABLE_TYPE).label.replace(/ \(.*\)$/, '');
  const notes = [
    `Cables are ${usual} with a Cu/PVC earth conductor (ECC) unless noted.${fr ? ' Fire-rated cables are marked FR.' : ''}`,
    ...grouped.risers.map((g) => {
      const each = [...new Set(g.tapOffs.map((t) => kw(panelSummary(p, t.board).aggregateKw ?? panelSummary(p, t.board).mdlKw)))];
      return `Maximum demand of ${g.riser.name}: ${g.tapOffCount} board${g.tapOffCount === 1 ? '' : 's'}${each.length === 1 ? ` of ${each[0]} kW each` : ''}${g.result.diversity < 1 - 1e-9 ? `, with a riser diversity of ${g.result.diversity.toFixed(2)}` : ''}.`;
    }),
    ...(p.ties ?? []).filter((t) => t.a === boardId || t.b === boardId).map((t) => `Coupler ${t.id} to ${t.a === boardId ? t.b : t.a}, ${t.ratingA} A ${tiePoles(t)}, is normally ${t.closed ? 'closed' : 'open'}.${lockNote(p, t.id)}`),
    ...(standby ? ['Standby plant is in the connected load and not in the maximum demand.'] : []),
    ...(fireOnly ? ['Loads marked "Fire only" are in the connected load and not in the normal maximum demand.'] : []),
    ...(onlyFire ? ['The loads of this board run only in a fire. Its maximum demand is their full load.'] : []),
    ...(rec ? [`The totals include ${kw(rec.p)} kW recorded maximum demand of the existing installation.`] : [])
  ];
  return { table, under, notes };
}

function infoOf(p: Project, b: Board, incomer: Feeder | undefined): NonNullable<SheetTable['info']> {
  const sm = boardSummary(p, b), c = (label: string, value: string): SheetTableInfoCell => ({ label, value: value || NONE });
  return {
    widths: [24, 104, 24, 104, 26, 102],
    rows: [
      [c('Fed from', fedFrom(p, b)), c('Incomer', incomerText(p, b, incomer)), c('Location', boardLocation(p, b))],
      [c('Busbar', b.ratedCurrentA ? `${b.ratedCurrentA} A TPN+E ${b.busbarMaterial === 'aluminium' ? 'aluminium' : 'copper'}${b.busbarIcwKa ? `, ${b.busbarIcwKa} kA` : ''}` : ''), c('Fault current', Number.isFinite(sm.faultKA) ? `${sm.faultKA.toFixed(1)} kA${sm.faultAssumed ? ' (assumed source)' : ''}` : ''), c('Surge protection', b.spd ? SPD[b.spd] : 'Not fitted')],
      ...(incomer ? [[c('Incoming cable', `${cableText(p, incomer)}, ${incomer.lengthM} m`), c('Voltage drop', `${(100 - sm.voltagePct).toFixed(2)} % from the source`), c('Supply', boardSupplyText(p, b.id))]] : [])
    ]
  };
}
