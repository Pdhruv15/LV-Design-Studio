import type { Board, Feeder, Project } from '../types';
import { interlockGroups } from '../model/interlocks';
import { incomerDeviceOf, settingsOf } from '../types';
import { txRatio } from '../calc/hvSupply';
import { dutyOf, fireLoad, normalKw } from '../calc/circuitDuty';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { feedersOn, withNetwork } from '../calc/network';
import { connectedPhaseKw, sum } from '../calc/panelDemand';
import { subtree } from '../calc/pfc';
import { transformerOutage } from '../calc/scenario';
import { boardsInSupplyOrder } from '../calc/summary';
import { sizeGeneratorByBoards } from '../calc/txGen';
import { groupBoardWays } from '../model/boardRiserWays';
import type { DrawingSet } from '../model/drawingSet';
import { genTag } from '../model/earthingPlan';
import { generatorBoards } from '../model/generatorSets';
import { boardLocation } from '../model/levels';
import { refRuns } from '../model/scheduleSet';
import { mainOf, txName } from '../model/transformers';
import { boardDemand } from './panelSchedule';
import type { ScheduleSheet } from './scheduleSheet';
import type { SheetTable } from './sheetTable';

/** The substation load schedule: every transformer with its main board, what it supplies, its maximum demand and loading
 * without and with the capacitor banks, and the totals; then each transformer out with the coupler or standby that takes
 * over, and the standby generator. The board figures are those of the main boards' own schedules. */

const NONE = '—';
const n0 = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : NONE);
const pct = (v: number) => (Number.isFinite(v) ? `${v.toFixed(0)} %` : NONE);
const list = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}` : v[0] ?? '');
/** The one value they all have, or undefined. */
const common = (v: string[]) => (new Set(v).size === 1 ? v[0] : undefined);

/** Main boards with a transformer of their own, in supply order. */
export const transformerMains = (p: Project): Board[] => boardsInSupplyOrder(p).filter((b) => !b.upstreamId && b.sourceKva);

/** What a main board supplies, in the order of its ways. */
function supplies(p: Project, id: string): string {
  const out: string[] = [], boards: string[] = [];
  const flush = () => { if (boards.length) out.push(refRuns(boards)); boards.length = 0; };
  for (const w of groupBoardWays(p, id).ways) {
    if (w.kind !== 'feeder') { flush(); out.push(`${w.group.riser.name} (${refRuns(w.group.tapOffs.map((t) => t.board.id))})`); continue; }
    const f = w.feeder;
    if (w.toBoard) { boards.push(w.toBoard.id); continue; }
    if (f.kvar || f.generation) continue;
    flush();
    const name = f.name || f.id;
    out.push(dutyOf(f) === 'standby' && !/standby/i.test(name) ? `${name} (standby)` : name);
  }
  flush();
  const finals = feedersOn(p, id).filter(isScheduleCircuit).length;
  if (finals) out.push(`${finals} final circuit${finals === 1 ? '' : 's'}`);
  return out.join('; ') || NONE;
}

/** The schedule, or undefined for a project without a transformer. `set`: for the numbers of the main boards' schedules. */
export const substationSchedule = (project: Project, set?: DrawingSet): ScheduleSheet | undefined => {
  const p = project.fireMode ? { ...project, fireMode: undefined } : project;
  return transformerMains(p).length ? withNetwork(p, () => build(p, set)) : undefined;
};

function build(p: Project, set?: DrawingSet): ScheduleSheet {
  const mains = transformerMains(p), tag = (id: string) => txName(p, id) ?? id;
  const ties = (p.ties ?? []).filter((t) => mains.some((b) => b.id === t.a) && mains.some((b) => b.id === t.b)), closed = ties.filter((t) => t.closed);
  const rowsOf = mains.map((b) => {
    const d = boardDemand(p, b), below = subtree(p, b.id);
    return { b, ...d, tcl: sum(connectedPhaseKw(p, b.id)), bankKvar: p.feeders.reduce((a, f) => a + (f.kvar && !f.feedsBoardId && below.has(f.boardId) ? f.kvar : 0), 0) };
  });
  type Row = (typeof rowsOf)[number];
  const banks = rowsOf.some((r) => r.banked || r.bankKvar > 0);
  const type = (b: Board) => `${txRatio(p, b)}, ${b.vectorGroup ?? 'Dyn11'}${b.sourceImpedancePct ? `, ${b.sourceImpedancePct} % impedance` : ''}`;
  const sameType = common(mains.map(type)), place = common(mains.map((b) => boardLocation(p, b)));
  const pf = (kw: number, kva: number) => (kva > 0 ? (kw / kva).toFixed(2) : NONE);
  const load = (kw: number, kva: number, size: number) => [pf(kw, kva), n0(kva), pct((kva / size) * 100)];
  const total = (rows: Row[], label: string, at: number) => {
    const add = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
    const tcl = add((r) => r.tcl), md = add((r) => r.md), size = add((r) => r.b.sourceKva!);
    const cells = ['', '', '', n0(tcl), tcl > 0 ? (md / tcl).toFixed(2) : NONE, n0(md), ...(banks ? [...load(md, Math.hypot(md, add((r) => r.kvar0)), size), n0(add((r) => r.bankKvar))] : []), ...load(md, Math.hypot(md, add((r) => r.kvar)), size), '', '', ''];
    cells[at] = label;
    return cells;
  };
  const line = (r: Row): string[] => [
    `${tag(r.b.id)}, ${r.b.sourceKva} kVA${sameType ? '' : `, ${type(r.b)}`}`, r.b.id, supplies(p, r.b.id), n0(r.tcl), r.tcl > 0 ? (r.md / r.tcl).toFixed(2) : NONE, n0(r.md),
    ...(banks ? [...load(r.md, r.kva0, r.b.sourceKva!), r.bankKvar ? n0(r.bankKvar) : NONE] : []), ...load(r.md, r.kva, r.b.sourceKva!),
    n0(r.currentA), r.b.ratedCurrentA ? `${r.b.ratedCurrentA} ${incomerDeviceOf(r.b) ?? ''}`.trim() : NONE, Number.isFinite(r.sm.faultKA) ? r.sm.faultKA.toFixed(1) : NONE
  ];
  // Several substations: their boards together, each with its subtotal.
  const names = [...new Set(mains.map((b) => b.substation?.trim() ?? ''))], rows: string[][] = [], boldRows: number[] = [];
  for (const name of names) {
    const own = rowsOf.filter((r) => (r.b.substation?.trim() ?? '') === name);
    rows.push(...own.map(line));
    if (names.length > 1 && name) boldRows.push(rows.push(total(own, `Subtotal, ${name}`, 2)) - 1);
  }
  const size = mains.reduce((a, b) => a + b.sourceKva!, 0);
  const table: SheetTable = {
    title: `SUBSTATION LOAD SCHEDULE — NORMAL SUPPLY${ties.length && !closed.length ? ', COUPLERS OPEN' : ''}`,
    lines: [[sameType ? `Transformer${mains.length > 1 ? 's' : ''} ${sameType}.` : '', place && place !== NONE ? `Location: ${place}.` : ''].filter(Boolean).join(' ')].filter(Boolean),
    linesFirst: true,
    head: ['Transformer', 'Main board', 'Supplies', 'Connected load kW', 'Demand factor', 'Maximum demand kW', ...(banks ? ['PF', 'kVA', 'Loading', 'Capacitor bank kvar'] : []), 'PF', 'kVA', 'Loading', 'Load current A', 'Incomer A', 'Fault current kA'],
    ...(banks ? { groups: [{ at: 6, span: 3, label: 'Before capacitor bank' }, { at: 10, span: 3, label: 'With capacitor bank' }] } : {}),
    rows, ...(boldRows.length ? { boldRows } : {}),
    foot: [total(rowsOf, `TOTAL — ${mains.length} transformer${mains.length > 1 ? 's' : ''}, ${size} kVA`, 0)],
    footSpan: 3,
    widths: [24, 22, 88, 22, 18, 22, ...(banks ? [13, 15, 17, 21] : []), 13, 15, 17, 19, 23, 19],
    left: [2], wrap: true
  };
  const notes = [
    ...(mains.length > 1 ? ['The totals add the main boards without diversity between them.'] : []),
    ...(p.feeders.some((f) => !f.feedsBoardId && !f.generation && !f.kvar && dutyOf(f) === 'standby') ? ['Standby plant is in the connected load and not in the maximum demand.'] : []),
    ...(closed.length ? [`${closed.length > 1 ? 'Couplers' : 'Coupler'} ${list(closed.map((t) => t.id))} ${closed.length > 1 ? 'are' : 'is'} normally closed: the transformers run in parallel. The table gives each main board's own load against its own transformer.`] : [])
  ];
  const out = outages(p, mains, tag, notes), gen = generator(p, notes);
  const others = p.boards.filter((b) => !b.upstreamId && !b.sourceKva).map((b) => b.id);
  if (others.length) notes.push(`${list(others)} ${others.length > 1 ? 'have' : 'has'} no transformer in this project and ${others.length > 1 ? 'are' : 'is'} not in the table.`);
  const nos = mains.map((b) => set?.sheets.find((s) => s.kind === 'schedule' && !s.view && s.boards[0] === b.id)?.number).filter((n): n is string => !!n);
  if (nos.length) notes.push(`Schedules of the main boards: ${refRuns(nos)}.`);
  return { table, ...(out ? { under: out } : {}), ...(gen ? { beside: gen } : {}), notes };
}

/** Each transformer out, with what takes its load over. */
function outages(p: Project, mains: Board[], tag: (id: string) => string, notes: string[]): SheetTable | undefined {
  const helped = mains.filter((b) => (p.ties ?? []).some((t) => (t.a === b.id || t.b === b.id) && mains.some((o) => o.id !== b.id && (o.id === t.a || o.id === t.b))) || p.standbyTxs?.some((s) => s.boards.includes(b.id)));
  if (!helped.length) return undefined;
  // HVAC ways of the main boards themselves: the load that can be switched off at the main boards first.
  const ids = new Set(mains.map((b) => b.id)), cooling = p.feeders.filter((f) => ids.has(f.boardId) && f.loadType === 'hvac' && !f.feedsBoardId && !f.generation && normalKw(f) > 0);
  const offIds = new Set(cooling.map((f) => f.id)), off = { ...p, feeders: p.feeders.filter((f: Feeder) => !offIds.has(f.id)) };
  const run = (q: Project, id: string) => {
    const { tie, standby, transformers } = transformerOutage(q, id).outage;
    if (standby) return { by: `${standby.id}, ${standby.kva} kVA standby`, with: NONE, kva: standby.demandKva, pct: standby.loadingPct };
    const t = tie && transformers.find((x) => x.boardId === tie.fromId);
    return tie && t ? { by: `${tag(tie.fromId)}: ${tie.fromId} and ${id}`, with: `${tie.id}, ${tie.ratingA} A`, kva: t.demandKva, pct: t.loadingPct } : undefined;
  };
  const cases = mains.map((b) => ({ b, all: run(p, b.id), less: cooling.length ? run(off, b.id) : undefined }));
  const over = cases.filter((c) => c.all && c.all.pct > 100 + 1e-6), shed = over.length > 0 && cooling.length > 0;
  const what = cooling.every((f) => /chiller/i.test(f.name || f.id)) ? 'Chillers' : 'HVAC loads';
  const still = over.filter((c) => !c.less || c.less.pct > 100 + 1e-6);
  if (cases.some((c) => c.all && c.all.with !== NONE) && !(p.ties ?? []).some((t) => t.closed || t.interlock === false)) {
    const locks = interlockGroups(p);
    notes.push(`A coupler closes only with one of its two incomers open${locks.length ? ` (${locks.map((g) => `interlock ${g.id}: ${g.closed} of ${g.of} closed`).join('; ')})` : ''}.`);
  }
  if (shed && still.length < over.length) notes.push(`With a transformer out and all loads on, the one that carries both boards is over its rating. The ${what === 'Chillers' ? 'chillers' : `HVAC loads of the main boards (${cooling.map((f) => f.id).join(', ')})`} must be off before the changeover.`);
  if (still.length) notes.push(`With ${list(still.map((c) => tag(c.b.id)))} out, the load is over the rating of the transformer in service${shed ? ` even with the ${what === 'Chillers' ? 'chillers' : 'HVAC loads'} off` : ''}: other loads must be switched off first.`);
  return {
    title: 'ONE TRANSFORMER OUT', lines: [],
    head: ['Transformer out', 'Coupler closed', 'Carried by', 'kVA', 'Loading', ...(shed ? ['kVA', 'Loading'] : [])],
    ...(shed ? { groups: [{ at: 3, span: 2, label: 'All loads on' }, { at: 5, span: 2, label: `${what} off` }] } : {}),
    rows: cases.map(({ b, all, less }) => [tag(b.id), all?.with ?? NONE, all?.by ?? `None: ${b.id} is without supply`, all ? n0(all.kva) : NONE, all ? pct(all.pct) : NONE, ...(shed ? [less ? n0(less.kva) : NONE, less ? pct(less.pct) : NONE] : [])]),
    foot: [], widths: [32, 30, 56, 16, 18, ...(shed ? [16, 18] : [])], left: [], wrap: true
  };
}

/** The boards on the standby generator and its loading. */
function generator(p: Project, notes: string[]): SheetTable | undefined {
  const sets = generatorBoards(p);
  if (!sets.length) return undefined;
  const g = sizeGeneratorByBoards(p), on = g.picks.filter((x) => !x.within && x.pct > 0), limit = settingsOf(p).generatorMaxLoadingPct;
  const name = sets.length === 1 ? genTag(0) : `${genTag(0)} to ${genTag(sets.length - 1)}`, kva = g.installedKva ?? 0;
  const tcl = (id: string) => sum(connectedPhaseKw(p, id));
  const rows = on.map((x) => [x.board.id, `${x.board.name || NONE}${x.pct !== 100 ? ` (${x.pct} %)` : ''}`, n0(tcl(x.board.id)), n0(x.kw), n0(Math.hypot(x.kw, x.kvar))]);
  const more = g.circuits.reduce((a, f) => a + f.loadKw, 0), restKw = g.demandKw - on.reduce((a, x) => a + x.kw, 0), restKvar = g.demandKvar - on.reduce((a, x) => a + x.kvar, 0);
  if (g.circuits.length) rows.push([NONE, `Essential circuits of other boards: ${g.circuits.map((f) => f.id).join(', ')}`, n0(more), n0(restKw), n0(Math.hypot(restKw, restKvar))]);
  const mains = new Map<string, string[]>();
  for (const x of on) { const m = mainOf(p, x.board.id); if (m && m.id !== x.board.id) (mains.get(m.id) ?? mains.set(m.id, []).get(m.id)!).push(x.board.id); }
  for (const [m, ids] of mains) notes.push(`${list(ids)} ${ids.length > 1 ? 'are' : 'is'} supplied from ${m} in normal operation, and ${ids.length > 1 ? 'their' : 'its'} normal demand is in the figures of ${m}.`);
  if (on.some((x) => fireLoad(p, x.board.id).p > 0)) notes.push('The generator demand includes the loads that run only in a fire. They are not in the normal maximum demand of the transformers.');
  return {
    title: `STANDBY GENERATOR${sets.length > 1 ? 'S' : ''} ${name}`, lines: [], head: ['Board', 'Description', 'Connected load kW', 'Maximum demand kW', 'kVA'], rows,
    foot: [[`TOTAL ON ${name}`, '', n0(on.reduce((a, x) => a + tcl(x.board.id), 0) + more), n0(g.demandKw), n0(g.demandKva)], [`LOADING OF ${name}, ${kva} kVA (LIMIT ${limit} %)`, '', '', '', pct((g.demandKva / kva) * 100)]],
    footSpan: 2, widths: [22, 60, 24, 24, 18], left: [1], wrap: true
  };
}
