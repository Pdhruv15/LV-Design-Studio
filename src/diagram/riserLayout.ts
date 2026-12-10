import type { Board, Project } from '../types';
import { boardsInSupplyOrder, boardSummary } from '../calc/summary';
import { floorList, type Floor } from '../model/levels';
import { cableTypeOf } from '../model/cableTypes';
import { addZ, faultWithUnits, feederStartZ, impedanceToBoard, runsOf, upstreamVoltageDropPct } from '../calc/electrical';
import { buswayZMax } from '../calc/busway';
import { feedersOn } from '../calc/network';
import { panelSummary } from '../calc/panelDemand';
import { boardSymbolOf } from './panelBox';
import type { SymbolId } from './symbolLibrary';
import { riserIncomerBreakerType, riserVoltageV, sizeRiser, type BusRiser, type RiserFloorResult, type RiserResult } from '../calc/busbar';
import { fmtFixed } from '../util/format';

/** Riser diagram of one building: its levels bottom to top, each panel on
 * its level, how it's fed — busbar trunking (tap-off per floor) or cable —
 * and the sources (transformer, standby generator with changeover).
 * Every symbol is drawn from one unit U, so they all scale together. */

export const U = 20; // symbol unit (px): DB 1.6U × 0.9U, transformer circles r 0.5U, generator r 0.6U, tap-off 0.6U
export const ROW_H = 3.4 * U; // one level
const COL_W = 7.5 * U; // one column (symbol + its text)
const LEFT = 4.2 * U; // level names
const TOP = 1.5 * U;
const TOP_WITH_BUS = 3.5 * U; // extra clearance above top level for busbar riser load boxes
const SCHED_X = 0.3 * U;
const SCHED_ROW_H = 1.1 * U;
const SCHED_COL_W = [5.5, 16.0, 3.8, 2.6, 3.8, 4.6, 3.8, 3.6, 3.3].map((w) => w * U);

export interface RiserRow { label: string; sub: string; y: number; floors: Floor[] }
/** panel: the board's symbol. */
export interface RiserNode { board: Board; x: number; y: number; title: string; sub: string; sub2?: string; count?: number; panel: SymbolId }
export interface RiserBus { id: string; label: string; x: number; y1: number; y2: number; taps: number[] }
export interface RiserLink { points: [number, number][]; label: string; standby?: boolean; fireRated?: boolean; labelAt: [number, number]; vertical: boolean }
export interface RiserSource { kind: 'tx' | 'gen'; x: number; y: number; title: string; sub: string }
export interface RiserScheduleRow {
  floor: string;
  board: string;
  tclKw?: number;
  df?: number;
  mdKw?: number;
  tapOffA?: number;
  mccbA?: number;
  iscKa?: number;
  vdPct?: number;
}
export interface RiserLoadBoxGeom { x: number; y: number; w: number; h: number; lineH: number }
export interface RiserSchedule {
  riserId: string;
  title: string;
  loadBox: string[];
  loadBoxGeom: RiserLoadBoxGeom;
  rows: RiserScheduleRow[];
  notes: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  headerY: number;
  rowH: number;
  notesY: number;
  colX: number[];
  colW: number[];
}
export interface RiserLayout {
  width: number; height: number; rows: RiserRow[]; nodes: RiserNode[]; buses: RiserBus[]; links: RiserLink[]; sources: RiserSource[];
  ats: { x: number; y: number }[]; schedules: RiserSchedule[]; used: Set<string>; notOnLevel: string[]; empty: boolean
}

export function truncateScheduleText(text: string, maxChars = 48): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

/** Floors of the building as rows (top row first). Tall buildings: a
 * typical group with no different panels on it is one row ("L01–L14 ×14"). */
function rowsOf(project: Project, buildingId: string, boards: Board[], topMargin: number): { rows: RiserRow[]; rowOfFloor: Map<string, number> } {
  const floors = floorList(project.building).filter((f) => f.buildingId === buildingId);
  const groups: Floor[][] = [];
  for (const f of floors) {
    const last = groups[groups.length - 1];
    const sameGroup = last && last[0].ref.level === f.ref.level && floors.length > 14;
    if (sameGroup) last.push(f); else groups.push([f]);
  }
  const rows: RiserRow[] = [];
  const rowOfFloor = new Map<string, number>();
  const n = groups.length;
  groups.forEach((g, i) => {
    const y = topMargin + (n - 1 - i) * ROW_H + ROW_H / 2;
    const e = g[0].elevationM;
    const label = g.length > 1 ? `${g[0].tag}–${g[g.length - 1].tag}` : g[0].name.includes('(') ? g[0].tag : g[0].name;
    rows.push({ label, sub: g.length > 1 ? `typical ×${g.length}` : `${e >= 0 ? (e === 0 ? '±' : '+') : '−'}${Math.abs(e).toFixed(2)}`, y, floors: g });
    for (const f of g) rowOfFloor.set(f.key, rows.length - 1);
  });
  void boards;
  return { rows, rowOfFloor };
}

const fmtA = (b: Board) => (b.ratedCurrentA ? `${b.ratedCurrentA} A` : '');

/** Count all boards downstream of `boardId` at any depth, grouped by kind in order of first appearance. */
export function downstreamSummary(project: Project, boardId: string): string {
  const seen = new Set<string>([boardId]);
  const queue = [boardId];
  const counts = new Map<string, number>();
  let total = 0;
  while (queue.length) {
    const cur = queue.shift()!;
    const children: Board[] = [];
    for (const b of project.boards) if (b.upstreamId === cur && !seen.has(b.id)) children.push(b);
    for (const f of feedersOn(project, cur)) {
      if (f.feedsBoardId && !seen.has(f.feedsBoardId)) {
        const b = project.boards.find((x) => x.id === f.feedsBoardId);
        if (b && !children.includes(b)) children.push(b);
      }
    }
    for (const child of children) {
      seen.add(child.id);
      total++;
      const k = child.kind ?? 'DB';
      counts.set(k, (counts.get(k) ?? 0) + 1);
      queue.push(child.id);
    }
  }
  if (!total) return '';
  const parts = [...counts.entries()].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  return ` + ${total} ${total === 1 ? 'panel' : 'panels'} (${parts.join(', ')})`;
}

/** True riser TCL (matching riserForm.ts buildRiserForm): sum of board TCLs (typed floors use their kW), times count. */
function riserTclKw(project: Project, res: RiserResult): number {
  let total = 0;
  for (const fl of res.floors) {
    const count = Math.max(1, Math.round(fl.floor.count ?? 1));
    const b = fl.floor.boardId ? project.boards.find((x) => x.id === fl.floor.boardId) : undefined;
    total += (b ? panelSummary(project, b).tclKw : fl.kw) * count;
  }
  return total;
}

function buildLoadBox(project: Project, r: BusRiser, res: RiserResult | undefined): string[] {
  if (!res) return [];
  const tcl = riserTclKw(project, res);
  const df = tcl > 0 ? res.demandKw / tcl : undefined;
  const line1 = [
    Number.isFinite(tcl) ? `TCL ${fmtFixed(tcl, 1)} kW` : undefined,
    df !== undefined && Number.isFinite(df) ? `DF ${fmtFixed(df, 2)}` : undefined,
    Number.isFinite(res.demandKw) ? `MD ${fmtFixed(res.demandKw, 1)} kW` : undefined,
    Number.isFinite(res.designA) ? `Ib ${fmtFixed(res.designA, 1)} A` : undefined
  ].filter(Boolean).join(' · ');
  const brkType = riserIncomerBreakerType(project, r);
  const line2 = [
    res.feederBreakerA !== undefined ? `${res.feederBreakerA} A ${brkType}` : undefined,
    res.type ? `busway ${res.type.ratingA} A ${r.material === 'cu' ? 'Cu' : 'Al'}` : undefined
  ].filter(Boolean).join(' — ');
  const line3 = (res.diversityRule === 'iec' || res.diversityRule === 'typed') && res.diversity < 1 - 1e-9
    ? `Riser diversity ${fmtFixed(res.diversity, 2)} → MD ${fmtFixed(res.demandKw, 1)} kW`
    : undefined;
  return [line1, line2, line3].filter((s): s is string => !!s);
}

function tapOffFaultKa(project: Project, r: BusRiser, res: RiserResult | undefined, fr: RiserFloorResult): number | undefined {
  if (!res?.type || !r.sourceBoardId || !project.boards.some((b) => b.id === r.sourceBoardId)) return undefined;
  const inc = fr.floor.boardId
    ? project.feeders.find((f) => f.boardId === r.sourceBoardId && f.feedsBoardId === fr.floor.boardId)
    : undefined;
  const zTap = inc
    ? feederStartZ(project, inc)
    : addZ(impedanceToBoard(project, r.sourceBoardId), buswayZMax(res.type, r.feedM + fr.heightM));
  const ka = faultWithUnits(project, r.sourceBoardId, zTap, riserVoltageV(project, r)).ikKa;
  return Number.isFinite(ka) ? ka : undefined;
}

function buildScheduleRows(project: Project, r: BusRiser, res: RiserResult | undefined): { rows: RiserScheduleRow[]; notes: string[] } {
  const rows: RiserScheduleRow[] = [];
  const notes: string[] = [];
  if (res) {
    const ordered = res.floors
      .map((fr, idx) => ({ fr, idx }))
      .sort((a, b) => (b.fr.heightM - a.fr.heightM) || (b.idx - a.idx))
      .map((x) => x.fr);
    for (const fr of ordered) {
      const b = fr.floor.boardId ? project.boards.find((x) => x.id === fr.floor.boardId) : undefined;
      const iscKa = tapOffFaultKa(project, r, res, fr);
      if (b) {
        const ps = panelSummary(project, b);
        const vd = upstreamVoltageDropPct(project, b.id);
        rows.push({
          floor: fr.floor.name,
          board: `${b.id}${downstreamSummary(project, b.id)}`,
          tclKw: ps.tclKw,
          df: ps.df,
          mdKw: ps.mdlKw,
          tapOffA: fr.tapOffA,
          mccbA: fr.mccbA,
          iscKa,
          vdPct: Number.isFinite(vd) ? vd : undefined
        });
      } else {
        rows.push({
          floor: fr.floor.name,
          board: '—',
          mdKw: fr.kw,
          tapOffA: fr.tapOffA,
          iscKa
        });
        notes.push(`TAP-OFF ${fr.floor.name} HAS A LOAD BUT NO BOARD.`);
      }
    }
  } else {
    for (const fl of [...r.floors].reverse()) {
      const b = fl.boardId ? project.boards.find((x) => x.id === fl.boardId) : undefined;
      if (b) {
        const ps = panelSummary(project, b);
        const vd = upstreamVoltageDropPct(project, b.id);
        rows.push({ floor: fl.name, board: `${b.id}${downstreamSummary(project, b.id)}`, tclKw: ps.tclKw, df: ps.df, mdKw: ps.mdlKw, vdPct: Number.isFinite(vd) ? vd : undefined });
      } else {
        rows.push({ floor: fl.name, board: '—', mdKw: fl.kw });
        notes.push(`TAP-OFF ${fl.name} HAS A LOAD BUT NO BOARD.`);
      }
    }
  }
  return { rows, notes };
}

export function riserLayout(project: Project, buildingId: string): RiserLayout {
  const order = boardsInSupplyOrder(project);
  const inBuilding = new Set(order.filter((b) => b.level?.building === buildingId).map((b) => b.id));
  // Their supplies too (an MDB in the basement without a level is drawn on the lowest level).
  for (const id of [...inBuilding]) {
    let x = project.boards.find((b) => b.id === id);
    while (x?.upstreamId) { inBuilding.add(x.upstreamId); x = project.boards.find((b) => b.id === x!.upstreamId); }
  }
  const boards = order.filter((b) => inBuilding.has(b.id));
  // Busbar risers: which boards hang on which riser (checked before rows so only busbar buildings widen the top margin).
  const risers = project.busRisers ?? [];
  const onBus = new Map<string, string>(); // board → riser id
  for (const r of risers) for (const f of r.floors) if (f.boardId && inBuilding.has(f.boardId)) onBus.set(f.boardId, r.id);
  const hasBusRiser = risers.some((r) => !!r.sourceBoardId && inBuilding.has(r.sourceBoardId) && boards.some((c) => c.upstreamId === r.sourceBoardId && onBus.get(c.id) === r.id));
  const topMargin = hasBusRiser ? TOP_WITH_BUS : TOP;

  const { rows, rowOfFloor } = rowsOf(project, buildingId, boards, topMargin);
  const used = new Set<string>();
  const empty = !rows.length || !boards.length;
  if (empty) return { width: 600, height: 200, rows, nodes: [], buses: [], links: [], sources: [], ats: [], schedules: [], used, notOnLevel: [], empty };
  const notOnLevel = boards.filter((b) => b.level?.building !== buildingId).map((b) => b.id);
  const rowIdx = (b: Board) => {
    const key = b.level && b.level.building === buildingId ? `${b.level.building}/${b.level.level}/${b.level.index ?? 0}` : undefined;
    return key !== undefined && rowOfFloor.has(key) ? rowOfFloor.get(key)! : 0;
  };
  const yOf = (b: Board) => rows[rowIdx(b)].y;

  const nodes: RiserNode[] = [], buses: RiserBus[] = [], links: RiserLink[] = [], sources: RiserSource[] = [], ats: { x: number; y: number }[] = [];
  const pendingSchedules: { riser: BusRiser; res: RiserResult | undefined; bus: RiserBus }[] = [];
  let cursor = LEFT + 4.4 * U; // room for the transformer / generator left of the first main board
  // Typical groups: boards on a collapsed row with the same parent are drawn once, "×n".
  const placed = new Set<string>();

  const place = (b: Board, x: number) => {
    const sm = boardSummary(project, b);
    const row = rows[rowIdx(b)];
    const twins = row.floors.length > 1 ? boards.filter((o) => o.id !== b.id && o.upstreamId === b.upstreamId && rowIdx(o) === rowIdx(b) && !placed.has(o.id)) : [];
    twins.forEach((t) => placed.add(t.id));
    placed.add(b.id);
    const node: RiserNode = { board: b, x, y: yOf(b), title: twins.length ? `${b.id} …` : b.id, sub: [fmtA(b), sm.demandKw ? `${fmtFixed(sm.demandKw, 0)} kW` : ''].filter(Boolean).join(' · '), count: twins.length ? twins.length + 1 : undefined, panel: boardSymbolOf(project, b) };
    nodes.push(node);
    used.add(node.panel);
    return node;
  };

  const feederTo = (child: Board) => project.feeders.find((f) => f.feedsBoardId === child.id);
  const cableText = (child: Board) => {
    const f = feederTo(child);
    return f ? `${runsOf(f) > 1 ? `${runsOf(f)}× ` : ''}${f.cores}C ${f.cableCsaMm2} mm² · ${f.lengthM} m` : '';
  };

  const walk = (parent: RiserNode) => {
    const kids = boards.filter((c) => c.upstreamId === parent.board.id && !placed.has(c.id));
    // Busbar risers from this board.
    const byRiser = new Map<string, Board[]>();
    for (const c of kids) { const r = onBus.get(c.id); if (r && risers.find((x) => x.id === r)?.sourceBoardId === parent.board.id) byRiser.set(r, [...(byRiser.get(r) ?? []), c]); }
    for (const [rid, list] of byRiser) {
      const r = risers.find((x) => x.id === rid)!;
      const bx = cursor;
      cursor += COL_W;
      const res = (() => { try { return sizeRiser(project, r); } catch { return undefined; } })();
      const childNodes = list.map((c) => place(c, bx + 1.8 * U));
      const ys = [...childNodes.map((n) => n.y), parent.y];
      const bus: RiserBus = { id: rid, label: `${r.name}${res?.type ? ` · ${res.type.ratingA} A ${r.material === 'cu' ? 'Cu' : 'Al'}` : ''}`, x: bx, y1: Math.max(...ys), y2: Math.min(...childNodes.map((n) => n.y)), taps: childNodes.map((n) => n.y) };
      buses.push(bus);
      pendingSchedules.push({ riser: r, res, bus });
      links.push({ points: [[parent.x + 0.8 * U, parent.y], [bx, parent.y]], label: '', labelAt: [0, 0], vertical: false });
      used.add('bus'); used.add('tap');
      for (const n of childNodes) walk(n);
    }
    // Cables.
    for (const c of kids.filter((k) => !placed.has(k.id))) {
      const sameRow = rowIdx(c) === rowIdx(parent.board);
      const x = sameRow ? cursor + 0.8 * U : cursor + 0.8 * U;
      cursor += COL_W;
      const n = place(c, x);
      const f = feederTo(c);
      const fr = !!(f && cableTypeOf(project, f).fireRated);
      used.add(fr ? 'fr' : 'cable');
      const pts: [number, number][] = sameRow
        ? [[parent.x + 0.8 * U, parent.y], [n.x - 0.8 * U, n.y]]
        : [[parent.x + 0.8 * U, parent.y], [n.x, parent.y], [n.x, n.y + (n.y < parent.y ? 0.45 * U : -0.45 * U)]];
      const midY = (parent.y + n.y) / 2;
      links.push({ points: pts, label: cableText(c), fireRated: fr, labelAt: sameRow ? [(parent.x + n.x) / 2, parent.y - 0.4 * U] : [n.x - 0.35 * U, midY], vertical: !sameRow });
      walk(n);
    }
  };

  for (const root of boards.filter((b) => !b.upstreamId || !inBuilding.has(b.upstreamId))) {
    const x = cursor;
    cursor += COL_W;
    const n = place(root, x);
    const ps = panelSummary(project, root);
    if (ps.tclKw > 0) {
      const extra = `TCL ${fmtFixed(ps.tclKw, 1)} kW · DF ${fmtFixed(ps.df, 2)} · MDL ${fmtFixed(ps.mdlKw, 1)} kW`;
      const joined = n.sub ? `${n.sub} · ${extra}` : extra;
      if (joined.length <= 24) n.sub = joined;
      else n.sub2 = extra;
    }
    if (root.sourceKva) {
      sources.push({ kind: 'tx', x: x - 3.4 * U, y: n.y, title: `TX-${root.id}`, sub: `${root.sourceKva} kVA` });
      links.push({ points: [[x - 2.9 * U, n.y], [x - 0.8 * U, n.y]], label: '', labelAt: [0, 0], vertical: false });
      used.add('tx');
    }
    if (root.standby) {
      const gx = x - 1.5 * U, gy = n.y + 1.6 * U;
      sources.push({ kind: 'gen', x: gx, y: gy, title: 'GEN', sub: root.standby.kva ? `${root.standby.kva} kVA` : '' });
      ats.push({ x: x - 1.5 * U, y: n.y });
      links.push({ points: [[gx, gy - 0.6 * U], [gx, n.y + 0.25 * U]], label: '', labelAt: [0, 0], vertical: false, standby: true });
      used.add('gen'); used.add('ats'); used.add('standby');
    }
    walk(n);
  }

  const colW = [...SCHED_COL_W];
  const colX: number[] = [];
  let cx = SCHED_X;
  for (const w of colW) { colX.push(cx); cx += w; }
  const tableW = cx - SCHED_X;

  const diagramBottom = Math.max(
    topMargin + rows.length * ROW_H,
    ...nodes.map((n) => n.y + (n.sub2 ? 1.5 : 1.0) * U),
    ...buses.map((b) => b.y1 + 0.4 * U),
    ...sources.map((s) => s.y + (s.kind === 'gen' ? 2.0 : 1.3) * U)
  );
  const schedules: RiserSchedule[] = [];
  let schedY = diagramBottom + 1.5 * U;
  for (const { riser: r, res, bus } of pendingSchedules) {
    const loadBox = buildLoadBox(project, r, res);
    const lineH = 0.75 * U;
    const boxH = loadBox.length ? loadBox.length * lineH + 0.65 * U : 0;
    const maxChars = loadBox.reduce((m, s) => Math.max(m, s.length), 0);
    const boxW = loadBox.length ? Math.max(12 * U, maxChars * 0.34 * U + 0.8 * U) : 0;
    const loadBoxGeom: RiserLoadBoxGeom = { x: bus.x, y: bus.y2 - 0.9 * U - boxH, w: boxW, h: boxH, lineH };
    const { rows: sRows, notes } = buildScheduleRows(project, r, res);
    if (notOnLevel.length) notes.push(`PANELS WITH NO LEVEL: ${notOnLevel.join(', ')}`);
    const headerY = schedY + 1.1 * U;
    const tableBottom = headerY + (1 + sRows.length) * SCHED_ROW_H;
    const notesY = tableBottom + 0.9 * U;
    const height = (tableBottom - schedY) + (notes.length ? 0.5 * U + notes.length * 0.75 * U : 0);
    schedules.push({
      riserId: r.id,
      title: `TAP-OFF SCHEDULE — ${r.name}`,
      loadBox,
      loadBoxGeom,
      rows: sRows,
      notes,
      x: SCHED_X,
      y: schedY,
      width: tableW,
      height,
      headerY,
      rowH: SCHED_ROW_H,
      notesY,
      colX: [...colX],
      colW: [...colW]
    });
    schedY += height + 1.5 * U;
  }

  const width = Math.max(
    cursor + U,
    ...schedules.map((s) => Math.max(s.x + s.width + U, s.loadBoxGeom.w ? s.loadBoxGeom.x + s.loadBoxGeom.w + U : 0))
  );
  const height = schedules.length
    ? schedules[schedules.length - 1].y + schedules[schedules.length - 1].height + U
    : TOP * 2 + rows.length * ROW_H;

  return { width, height, rows, nodes, buses, links, sources, ats, schedules, used, notOnLevel, empty };
}
