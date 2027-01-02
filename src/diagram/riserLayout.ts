import { txName } from '../model/transformers';
import { sharedGeneratorOf } from '../model/generatorSets';
import type { Board, Feeder, Project } from '../types';
import { boardsInSupplyOrder, boardSummary } from '../calc/summary';
import { floorList, type Floor } from '../model/levels';
import { typicalLevels } from '../model/typicalBoards';
import { cableTypeOf } from '../model/cableTypes';
import { addZ, faultWithUnits, feederStartZ, impedanceToBoard, runsOf, upstreamVoltageDropPct } from '../calc/electrical';
import { buswayZMax } from '../calc/busway';
import { panelSummary } from '../calc/panelDemand';
import { boardSymbolOf } from './panelBox';
import { BOARD_HALF_H, SYM_SCALE, type SymbolId } from './symbolLibrary';
import { riserIncomerBreakerType, riserVoltageV, sizeRiser, type BusRiser, type RiserFloorResult, type RiserResult } from '../calc/busbar';
import { fmtFixed } from '../util/format';

/** Riser diagram of one building: its levels bottom to top, each panel on
 * its level, how it's fed — busbar trunking (tap-off per floor) or cable —
 * and the sources (transformer, standby generator with changeover).
 * Every symbol is drawn from one unit U, so they all scale together. */

export const U = 20; // symbol unit (px): DB 1.6U × 0.9U, tap-off 0.6U
/** Half the height of a board symbol on the riser views, where a cable from above or below ends. */
export const PANEL_HALF_H = BOARD_HALF_H * SYM_SCALE.legend;
/** Library symbols of the sources: their scales, and how far each reaches along its line. */
export const TX_S = 1.1, GEN_S = 0.86, ATS_S = 0.6;
export const TX_REACH = 16 * TX_S, GEN_REACH = 14 * GEN_S, ATS_REACH = 16 * ATS_S;
/** The generator's side of the changeover, off its line. */
export const ATS_GEN = 18 * ATS_S;
export const ROW_H = 3.4 * U; // one level
export const STACK_STEP = 2.2 * U; // vertical pitch between stacked panels on one floor (D3)
const COL_W = 7.5 * U; // one column (symbol + its text)
const LEFT = 4.2 * U; // level names
const TOP = 1.5 * U;
const TOP_WITH_BUS = 3.5 * U; // extra clearance above top level for busbar riser load boxes
const SCHED_X = 0.3 * U;
const SCHED_ROW_H = 1.1 * U;
const SCHED_COL_W = [5.5, 16.0, 3.8, 2.6, 3.8, 4.6, 3.8, 3.6, 3.3].map((w) => w * U);

export interface RiserRow { label: string; sub: string; y: number; height: number; floors: Floor[] }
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

/** Floors of the building as rows (bottom row first; y positions are filled once row heights are known). Tall buildings: a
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
    rows.push({ label, sub: g.length > 1 ? `typical ×${g.length}` : `${e >= 0 ? (e === 0 ? '±' : '+') : '−'}${Math.abs(e).toFixed(2)}`, y, height: ROW_H, floors: g });
    for (const f of g) rowOfFloor.set(f.key, rows.length - 1);
  });
  void boards;
  return { rows, rowOfFloor };
}

const fmtA = (b: Board) => (b.ratedCurrentA ? `${b.ratedCurrentA} A` : '');

/** Names the panels behind a board (e.g. a busbar tap-off's SMDB) in the same words on the riser schedule and the
 * Busbar riser page: "BLD-G10-SMDB-L05 + 5 panels (DB ×3, MCC, UPS)", or just the board id when none sit below it. */
export function downstreamSummary(project: Project, boardId: string): string {
  const order = boardsInSupplyOrder(project);
  const seen = new Set<string>([boardId]);
  const below: Board[] = [];
  const collect = (parentId: string) => {
    for (const b of order) {
      if (b.upstreamId !== parentId || seen.has(b.id)) continue;
      seen.add(b.id);
      below.push(b);
      collect(b.id);
    }
  };
  collect(boardId);
  if (!below.length) return boardId;
  const counts = new Map<string, number>();
  for (const b of below) {
    const kind = (b.kind ?? 'DB').replace(/^LV-/, '');
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const parts = [...counts.entries()].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k));
  return `${boardId} + ${below.length} panel${below.length === 1 ? '' : 's'} (${parts.join(', ')})`;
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
    : addZ(impedanceToBoard(project, r.sourceBoardId), buswayZMax(res.type, r.feedM + Math.abs(fr.heightM)));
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
          board: downstreamSummary(project, b.id),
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
        rows.push({ floor: fl.name, board: downstreamSummary(project, b.id), tclKw: ps.tclKw, df: ps.df, mdKw: ps.mdlKw, vdPct: Number.isFinite(vd) ? vd : undefined });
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

  // D3: rows that hold a vertical stack of same-floor panels grow to fit the stack; all other rows stay ROW_H.
  const isBusChild = (parentId: string, childId: string) => {
    const rid = onBus.get(childId);
    return !!(rid && risers.find((x) => x.id === rid)?.sourceBoardId === parentId);
  };
  const localKidsOf = (b: Board): Board[] => {
    const r = rowIdx(b);
    if (rows[r].floors.length > 1) return [];
    return boards.filter((c) => c.upstreamId === b.id && rowIdx(c) === r && !isBusChild(b.id, c.id));
  };
  const feederTo = (child: Board) => project.feeders.find((f) => f.feedsBoardId === child.id);
  /** The riser a board is tapped off, when that riser starts at its supply. */
  const riserOf = (b: Board) => (b.upstreamId && isBusChild(b.upstreamId, b.id) ? onBus.get(b.id)! : '');
  const cableSize = (f: Feeder) => `${runsOf(f) > 1 ? `${runsOf(f)}× ` : ''}${f.cores}C ${f.cableCsaMm2} mm²`;
  // Boards of a collapsed row share one symbol only when they are fed the same way (the same riser, or the same cable) and are
  // alike down to the boards below them.
  const below = (b: Board, seen: Set<string>): string => boards.filter((c) => c.upstreamId === b.id && !seen.has(c.id))
    .map((c) => { seen.add(c.id); return `${c.kind ?? ''}:${c.ratedCurrentA ?? ''}@${rowIdx(c)}(${below(c, seen)})`; }).sort().join();
  const groupKey = (b: Board) => {
    const riser = riserOf(b), f = riser ? undefined : feederTo(b);
    return [b.upstreamId, riser, f && `${cableSize(f)}${cableTypeOf(project, f).fireRated ? ' FR' : ''}`, b.kind, b.ratedCurrentA, below(b, new Set([b.id]))].join('|');
  };
  /** The boards of a list drawn with a symbol of their own: every one, or the first of each group on a collapsed row. */
  const drawnOf = (list: Board[]) => {
    const seen = new Set<string>();
    return list.filter((b) => {
      if (rows[rowIdx(b)].floors.length === 1) return true;
      const k = `${rowIdx(b)}|${groupKey(b)}`;
      return !seen.has(k) && !!seen.add(k);
    });
  };
  const stackSlots = (b: Board, seen = new Set<string>()): number => {
    if (seen.has(b.id)) return 1;
    seen.add(b.id);
    const lk = localKidsOf(b);
    if (lk.length <= 1) return 1;
    return lk.reduce((s, c) => s + stackSlots(c, seen), 0);
  };
  for (let i = 0; i < rows.length; i++) {
    let maxSlots = 1;
    for (const b of boards) if (rowIdx(b) === i) maxSlots = Math.max(maxSlots, stackSlots(b));
    // Tap-offs of one riser on the same row stand one above the other.
    for (const r of risers) maxSlots = Math.max(maxSlots, drawnOf(boards.filter((b) => rowIdx(b) === i && riserOf(b) === r.id)).reduce((s, b) => s + stackSlots(b), 0));
    rows[i].height = maxSlots > 1 ? Math.max(ROW_H, maxSlots * STACK_STEP + 1.2 * U) : ROW_H;
  }
  let curY = topMargin;
  for (let i = rows.length - 1; i >= 0; i--) {
    rows[i].y = curY + rows[i].height / 2;
    curY += rows[i].height;
  }
  const totalHeight = curY + TOP;

  const nodes: RiserNode[] = [], buses: RiserBus[] = [], links: RiserLink[] = [], sources: RiserSource[] = [], ats: { x: number; y: number }[] = [];
  const pendingSchedules: { riser: BusRiser; res: RiserResult | undefined; bus: RiserBus; down: boolean }[] = [];
  let cursor = LEFT + 4.4 * U; // room for the transformer / generator left of the first main board
  // Typical groups: boards on a collapsed row with the same parent are drawn once, "×n".
  const placed = new Set<string>();
  const twinsOf = new Map<string, Board[]>();

  const place = (b: Board, x: number, y = yOf(b)) => {
    const sm = boardSummary(project, b);
    const row = rows[rowIdx(b)];
    const twins = row.floors.length > 1 ? boards.filter((o) => o.id !== b.id && rowIdx(o) === rowIdx(b) && !placed.has(o.id) && groupKey(o) === groupKey(b)) : [];
    twinsOf.set(b.id, twins);
    twins.forEach((t) => placed.add(t.id));
    placed.add(b.id);
    // Boards on some floors of the row only: the floors, under the board. Not those below a board of the same row, which are drawn for its first floor.
    const up = boards.find((o) => o.id === b.upstreamId), on = row.floors.length > 1 && !(up && rowIdx(up) === rowIdx(b)) ? [b, ...twins] : [], levels = new Set(on.map((o) => o.level?.index)).size < row.floors.length ? typicalLevels(project, on.map((o) => o.id)).replace(/([A-Z])0+(?=\d)/g, '$1') : '';
    const node: RiserNode = { board: b, x, y, ...(levels ? { sub2: `On ${levels} only` } : {}), title: twins.length ? `${b.id} …` : b.id, sub: [fmtA(b), sm.demandKw ? `${fmtFixed(sm.demandKw, 0)} kW` : ''].filter(Boolean).join(' · '), count: twins.length ? twins.length + 1 : undefined, panel: boardSymbolOf(project, b) };
    nodes.push(node);
    used.add(node.panel);
    return node;
  };

  const cableText = (child: Board) => {
    const f = feederTo(child);
    if (!f) return '';
    const m = [f, ...(twinsOf.get(child.id) ?? []).map(feederTo)].flatMap((x) => (x ? [x.lengthM] : [])), lo = Math.min(...m), hi = Math.max(...m);
    return `${cableSize(f)} · ${lo === hi ? lo : `${lo}–${hi}`} m`;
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
      const childNodes: RiserNode[] = [];
      const drawn = drawnOf(list);
      for (const row of new Set(drawn.map(rowIdx))) {
        const here = drawn.filter((c) => rowIdx(c) === row), slots = here.map((c) => stackSlots(c));
        let at = -(slots.reduce((a, s) => a + s, 0) - 1) / 2;
        here.forEach((c, i) => { childNodes.push(place(c, bx + 1.8 * U, rows[row].y + (at + (slots[i] - 1) / 2) * STACK_STEP)); at += slots[i]; });
      }
      const ys = [...childNodes.map((n) => n.y), parent.y];
      const bus: RiserBus = { id: rid, label: `${r.name}${res?.type ? ` · ${res.type.ratingA} A ${r.material === 'cu' ? 'Cu' : 'Al'}` : ''}`, x: bx, y1: Math.max(...ys), y2: Math.min(...ys), taps: childNodes.map((n) => n.y) };
      buses.push(bus);
      pendingSchedules.push({ riser: r, res, bus, down: childNodes.every((n) => n.y > parent.y) });
      links.push({ points: [[parent.x + 0.8 * U, parent.y], [bx, parent.y]], label: '', labelAt: [0, 0], vertical: false });
      used.add('bus'); used.add('tap');
      for (const n of childNodes) walk(n);
    }
    // Cables.
    const cableKids = kids.filter((k) => !placed.has(k.id));
    const pRow = rowIdx(parent.board);
    const localKids = rows[pRow].floors.length > 1 ? [] : cableKids.filter((c) => rowIdx(c) === pRow);
    const hasStack = localKids.length >= 2;
    const otherKids = hasStack ? cableKids.filter((c) => rowIdx(c) !== pRow) : cableKids;
    for (const c of otherKids) {
      if (placed.has(c.id)) continue;
      const sameRow = rowIdx(c) === pRow;
      // On the parent's own row the cable's text stands between the parent's text and this board.
      const textEnd = parent.x + U + Math.max(`${parent.title}${parent.count ? ` ×${parent.count}` : ''}`.length * 7.2, parent.sub.length * 6, (parent.sub2 ?? '').length * 6);
      const room = (s: string) => s.length * 6 + 0.8 * U;
      const x = Math.max(cursor, sameRow && cableText(c) ? textEnd + room(cableText(c)) + 3 * U : 0) + 0.8 * U;
      cursor = x - 0.8 * U + COL_W;
      const n = place(c, x);
      const f = feederTo(c);
      const fr = !!(f && cableTypeOf(project, f).fireRated);
      used.add(fr ? 'fr' : 'cable');
      const pts: [number, number][] = sameRow
        ? [[parent.x + 0.8 * U, parent.y], [n.x - 0.8 * U, n.y]]
        : [[parent.x + 0.8 * U, parent.y], [n.x, parent.y], [n.x, n.y + (n.y < parent.y ? PANEL_HALF_H : -PANEL_HALF_H)]];
      const midY = (parent.y + n.y) / 2;
      // Upright text longer than its line stands clear of the board's symbol.
      const long = !sameRow && cableText(c).length * 6 > Math.abs(parent.y - n.y) - 2 * PANEL_HALF_H;
      links.push({ points: pts, label: cableText(c), fireRated: fr, labelAt: sameRow ? [(textEnd + n.x - 0.8 * U) / 2, parent.y - 0.4 * U] : [n.x - (long ? 0.95 : 0.35) * U, midY], vertical: !sameRow });
      walk(n);
    }
    if (hasStack) {
      // D3: panels on the parent's own floor drawn as a short vertical stack on one branch, each with its cable text.
      const stackList = localKids.filter((c) => !placed.has(c.id));
      if (stackList.length) {
        const labels = stackList.map((c) => cableText(c));
        const maxLabelW = Math.max(0, ...labels.map((s) => s.length * 6.0));
        const parentTitle = `${parent.title}${parent.count ? ` ×${parent.count}` : ''}`;
        const parentTextRight = parent.x + 1.0 * U + Math.max(parentTitle.length * 7.2, parent.sub.length * 6.0);
        const branchX = Math.max(cursor, parentTextRight + 0.6 * U);
        const spurW = Math.max(2.6 * U, maxLabelW + 1.0 * U);
        const stackX = branchX + spurW + 0.8 * U;
        const slots = stackList.map((c) => stackSlots(c));
        const totalSlots = slots.reduce((a, b) => a + b, 0);
        let offset = -((totalSlots - 1) / 2) * STACK_STEP;
        const ys: number[] = [];
        const stackNodes: RiserNode[] = [];
        stackList.forEach((c, idx) => {
          const span = slots[idx];
          const ny = parent.y + offset + ((span - 1) / 2) * STACK_STEP;
          offset += span * STACK_STEP;
          ys.push(ny);
          stackNodes.push(place(c, stackX, ny));
        });
        const topY = Math.min(...ys, parent.y), botY = Math.max(...ys, parent.y);
        links.push({ points: [[parent.x + 0.8 * U, parent.y], [branchX, parent.y]], label: '', labelAt: [0, 0], vertical: false });
        links.push({ points: [[branchX, topY], [branchX, botY]], label: '', labelAt: [0, 0], vertical: false });
        stackNodes.forEach((n, idx) => {
          const c = stackList[idx];
          const f = feederTo(c);
          const fr = !!(f && cableTypeOf(project, f).fireRated);
          used.add(fr ? 'fr' : 'cable');
          links.push({
            points: [[branchX, n.y], [stackX - 0.8 * U, n.y]],
            label: labels[idx],
            fireRated: fr,
            labelAt: [(branchX + stackX - 0.8 * U) / 2, n.y - 0.35 * U],
            vertical: false
          });
        });
        const maxNodeRight = Math.max(...stackNodes.map((n) => n.x + 1.0 * U + Math.max(`${n.title}${n.count ? ` ×${n.count}` : ''}`.length * 7.2, n.sub.length * 6.0)));
        cursor = Math.max(stackX + COL_W - 0.8 * U, maxNodeRight + 1.0 * U);
        for (const n of stackNodes) walk(n);
      }
    }
  };

  for (const root of boards.filter((b) => !b.upstreamId || !inBuilding.has(b.upstreamId))) {
    const x = cursor;
    cursor += COL_W;
    const n = place(root, x);
    const ps = panelSummary(project, root);
    if (ps.tclKw > 0) {
      const extra = `TCL ${fmtFixed(ps.tclKw, 1)} kW · DF ${fmtFixed(ps.df, 2)} · MD ${fmtFixed(ps.mdlKw, 1)} kW${ps.aggregateKw === undefined ? '' : ` · Aggregate MD ${fmtFixed(ps.aggregateKw, 1)} kW`}`;
      const joined = n.sub ? `${n.sub} · ${extra}` : extra;
      if (joined.length <= 24) n.sub = joined;
      else n.sub2 = extra;
    }
    const atsX = x - 1.6 * U, txX = x - (root.standby ? 3.9 : 3.4) * U;
    if (root.sourceKva) {
      sources.push({ kind: 'tx', x: txX, y: n.y, title: txName(project, root.id) ?? `TX-${root.id}`, sub: `${root.sourceKva} kVA` });
      links.push({ points: [[txX + TX_REACH, n.y], [root.standby ? atsX - ATS_REACH : x - 0.75 * U, n.y]], label: '', labelAt: [0, 0], vertical: false });
      used.add('tx');
    }
    if (root.standby) {
      // The generator stands straight under its side of the changeover.
      const gx = atsX - ATS_REACH, gy = n.y + 1.6 * U;
      sources.push({ kind: 'gen', x: gx, y: gy, title: 'GEN', sub: sharedGeneratorOf(project, root) ? `at ${sharedGeneratorOf(project, root)}` : root.standby.kva ? `${root.standby.kva} kVA` : '' });
      ats.push({ x: atsX, y: n.y });
      links.push({ points: [[atsX + ATS_REACH, n.y], [x - 0.75 * U, n.y]], label: '', labelAt: [0, 0], vertical: false });
      links.push({ points: [[gx, gy - GEN_REACH], [gx, n.y + ATS_GEN]], label: '', labelAt: [0, 0], vertical: false, standby: true });
      used.add('gen'); used.add('ats'); used.add('standby');
    }
    walk(n);
  }

  const colW = [...SCHED_COL_W];
  const colX: number[] = [];
  let cx = SCHED_X;
  for (const w of colW) { colX.push(cx); cx += w; }
  const tableW = cx - SCHED_X;

  // A riser's load box stands over its top end. Where that would cover a panel, a cable or another box it moves over the top
  // level, and the box of a riser that only goes down stands under the lowest level; both then start with the riser's name.
  interface Rect { x1: number; y1: number; x2: number; y2: number }
  const meets = (a: Rect, b: Rect) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
  const drawn: Rect[] = [
    ...nodes.map((n) => ({ x1: n.x - 0.8 * U, y1: n.y - 0.8 * U, y2: n.y + (n.sub2 ? 1.4 : 0.8) * U,
      x2: n.x + U + Math.max(`${n.title}${n.count ? ` ×${n.count}` : ''}`.length * 7.2, n.sub.length * 6, (n.sub2 ?? '').length * 6) })),
    ...links.flatMap((l) => l.points.slice(1).map(([x, y], i) => ({ x1: Math.min(x, l.points[i][0]) - (l.vertical ? 0.7 * U : 0), y1: Math.min(y, l.points[i][1]) - 1, x2: Math.max(x, l.points[i][0]) + 1, y2: Math.max(y, l.points[i][1]) + 1 })))
  ];
  const boxRects: Rect[] = [];
  let downY = curY + 0.5 * U;
  const boxes = pendingSchedules.map(({ riser: r, res, bus, down }) => {
    let loadBox = buildLoadBox(project, r, res);
    const lineH = 0.75 * U;
    const h = loadBox.length ? loadBox.length * lineH + 0.65 * U : 0;
    const widthOf = () => (loadBox.length ? Math.max(12 * U, Math.max(...loadBox.map((s) => s.length)) * 0.34 * U + 0.8 * U) : 0);
    const loadBoxGeom: RiserLoadBoxGeom = { x: bus.x, y: down ? downY : bus.y2 - 0.9 * U - h, w: widthOf(), h, lineH };
    const g = loadBoxGeom, rect = (): Rect => ({ x1: g.x, y1: g.y, x2: g.x + g.w, y2: g.y + g.h });
    if (!h) return { loadBox, loadBoxGeom };
    const others = buses.filter((b) => b !== bus).map((b) => ({ x1: b.x - 0.8 * U, y1: b.y2, x2: b.x + 0.3 * U, y2: b.y1 }));
    const moved = !down && [...drawn, ...others, ...boxRects].some((d) => meets(rect(), d));
    if (down || moved) { loadBox = [`${r.name}: ${loadBox[0]}`, ...loadBox.slice(1)]; g.w = widthOf(); }
    if (down) downY += h + 0.5 * U;
    if (moved) {
      g.y = topMargin - 0.5 * U - h;
      for (let hit = boxRects.find((d) => meets(rect(), d)); hit; hit = boxRects.find((d) => meets(rect(), d))) g.x = hit.x2 + 0.5 * U;
    }
    boxRects.push(rect());
    return { loadBox, loadBoxGeom };
  });

  const diagramBottom = Math.max(
    ...boxes.map(({ loadBoxGeom: g }) => g.y + g.h),
    curY,
    ...nodes.map((n) => n.y + (n.sub2 ? 1.5 : 1.0) * U),
    ...buses.map((b) => b.y1 + 0.4 * U),
    ...sources.map((s) => s.y + (s.kind === 'gen' ? 2.0 : 1.3) * U)
  );
  const schedules: RiserSchedule[] = [];
  let schedY = diagramBottom + 1.5 * U;
  for (const [i, { riser: r, res }] of pendingSchedules.entries()) {
    const { loadBox, loadBoxGeom } = boxes[i];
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
    : totalHeight;

  return { width, height, rows, nodes, buses, links, sources, ats, schedules, used, notOnLevel, empty };
}
