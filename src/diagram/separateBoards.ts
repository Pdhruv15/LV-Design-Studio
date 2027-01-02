import type { Feeder, Project } from '../types';
import { subtree } from '../calc/pfc';
import { boardTotals } from '../calc/summary';
import { borderOf } from '../model/titleBlock';
import { autoSize, furnitureOf, minMmPerPx, scaleOn, sheetReserveMm, type DrawingSet, type DrawingSheet, type SheetSize } from '../model/drawingSet';
import type { DbGroup } from './dbGroups';
import { DEWA_EXTRA_Y, layoutSystem, type SystemLayout } from './layout';
import { drawsRing, MV_DY, mvPlan, mvSwitchboardDy } from './mvArrangement';
import { boardSymbolOf, symbolBoardIds } from './panelBox';
import { groupBoardWays } from '../model/boardRiserWays';
import type { SymbolId } from './symbolLibrary';
import { standbyFor } from '../model/standbyTx';

/** An SLD sheet drawn as separate boards: the main board alone with its outgoing boards as symbols, and the boards it
 * feeds in rows below, each with its own feed reference, instead of one tree that grows wider with every board. */

/** The project as a sheet draws it. */
export interface DrawnProject extends Project {
  /** Ways to a board drawn elsewhere (another sheet, or below on this one), by feeder id: that board's symbol. */
  elsewhere?: Record<string, SymbolId>;
  /** Separate boards: the board ids of each row, top to bottom. */
  boardRows?: string[][];
  /** The sheet number of the board that feeds a board of this sheet, by the fed board's id (printed in its flag). */
  fedFrom?: Record<string, string>;
  /** Main boards on other sheets that a bus coupler joins to a board of this sheet: their sheet numbers (blank: on no sheet). */
  tiesTo?: Record<string, string>;
  /** DBs with one outgoing way drawn as their symbol, with that way written under it. */
  oneWayDbs?: string[];
  /** Equal DBs drawn as one symbol, by the board that stands for them, and the way numbers beside them by feeder (src/diagram/dbGroups.ts). */
  dbGroups?: Record<string, DbGroup>;
  wayNos?: Record<string, string>;
  /** The board whose busbar risers this sheet draws going up from it (src/diagram/riserSheet.ts). */
  riserUp?: string;
  /** The board this sheet draws alone with its busbar in rows, because one row is too wide for its paper (src/diagram/boardRowsSheet.ts). */
  busRows?: string;
  /** A legend sheet of a set where another sheet draws a busbar in rows. */
  rowsToo?: boolean;
  /** A legend sheet of a set where another sheet still draws the earth pits. */
  pitsToo?: boolean;
}
export const elsewhereOf = (p: Project) => (p as DrawnProject).elsewhere;
export const boardRowsOf = (p: Project) => (p as DrawnProject).boardRows;
export const tiesToOf = (p: Project) => (p as DrawnProject).tiesTo;
export const fedFromOf = (p: Project) => (p as DrawnProject).fedFrom;

/** A feeder to a board drawn elsewhere, as an outgoing way with the board's load: "To X — sheet N", "To X — see below". */
export function wayTo(p: Project, f: Feeder, place?: string): Feeder {
  const t = boardTotals(p, f.feedsBoardId!);
  const { feedsBoardId: _x, ...rest } = f;
  return { ...rest, name: `To ${f.feedsBoardId}${place ? ` — ${place}` : ''}`, loadType: 'general', loadKw: t.connectedKw, demandFactor: t.connectedKw > 0 ? t.demandKw / t.connectedKw : 1, powerFactor: t.demandKw ? t.demandKw / Math.max(t.demandKw, Math.hypot(t.demandKw, t.demandKvar)) : 0.9 };
}

/** The symbol of each board that a way of the sheet leads to without drawing it there. */
export function symbolsElsewhere(p: Project, drawing: Project): Record<string, SymbolId> {
  const feeds = new Map(p.feeders.map((f) => [f.id, f.feedsBoardId])), boards = new Map(p.boards.map((b) => [b.id, b]));
  return Object.fromEntries(drawing.feeders.flatMap((f) => {
    const b = f.feedsBoardId ? undefined : boards.get(feeds.get(f.id) ?? '');
    return b ? [[f.id, boardSymbolOf(p, b)]] : [];
  }));
}

/** The board a system sheet draws with its busbar risers going up from it: the one board the sheet is about, when every
 * other board on it is drawn as a symbol there (nothing under it) or in full on another sheet. */
export function riserBoardOf(p: Project, set: DrawingSet, s: DrawingSheet, joined: Project): string | undefined {
  if (!p.busRisers?.length || joined.feeders.some((f) => f.inlineTx)) return undefined;
  const sources = new Set(p.busRisers.map((r) => r.sourceBoardId)), symbols = symbolBoardIds(p);
  const elsewhere = new Set(set.sheets.filter((x) => x.kind === 'system' && x.id !== s.id).flatMap((x) => x.boards));
  const risers = joined.boards.filter((b) => sources.has(b.id) && groupBoardWays(p, b.id).risers.length);
  const [main] = risers;
  if (risers.length !== 1) return undefined;
  // Boards tapped off a riser are drawn as their symbol on every SLD, and nothing under them.
  const below = new Set(groupBoardWays(p, main.id).risers.flatMap((g) => g.tapOffs.flatMap((t) => [...subtree(p, t.board.id)])));
  return joined.boards.every((b) => b === main || below.has(b.id) || (b.upstreamId === main.id && (symbols.has(b.id) || elsewhere.has(b.id)))) ? main.id : undefined;
}

/** The board a system sheet draws with its busbar in rows joined by a dashed link: the one board it draws in full, without
 * busbar risers, when all its ways on one busbar do not fit the sheet's paper (A3 on Auto). Boards with an MV ring or
 * switchboard over them, a bus coupler or a standby transformer, keep the one busbar those are drawn on. */
export function busRowsBoardOf(p: Project, set: DrawingSet, s: DrawingSheet, joined: DrawnProject): string | undefined {
  if (s.arrangement === 'joined' || joined.feeders.some((f) => f.inlineTx) || p.busRisers?.some((r) => joined.boards.some((b) => b.id === r.sourceBoardId))) return undefined;
  const symbols = symbolBoardIds(joined), full = joined.boards.filter((b) => !symbols.has(b.id));
  const [b] = full;
  if (full.length !== 1 || joined.boards.some((x) => x !== b && x.upstreamId !== b.id) || p.ties?.some((t) => t.a === b.id || t.b === b.id) || standbyFor(p, b.id)) return undefined;
  const plan = mvPlan(p), ring = drawsRing(joined, p);
  if (!b.upstreamId && (ring || mvSwitchboardDy(joined, p, plan, ring) > 0)) return undefined;
  const one = layoutSystem(joined, DEWA_EXTRA_Y, { frames: true, cableRefs: (s.cableLabels ?? p.drawing?.cableLabels) !== 'full', iec: true, whole: p });
  const size = s.size === 'auto' ? 'A3' : s.size;
  return scaleOn(size, one.width, one.height, sheetReserveMm(set, s), 0, (x) => borderOf(p, x)?.border.area) < minMmPerPx(furnitureOf(set, s)) ? b.id : undefined;
}

/** The text is comfortable at this scale (the cable text stays on the drawing): a joined SLD this large is left alone. */
const COMFORTABLE = 0.25;
/** Separate boards must print this much larger on the same paper to be worth it. */
const CLEARLY_LARGER = 1.15;
const PAPER_RANK: Record<SheetSize, number> = { A4: 0, 'A3 portrait': 1, A3: 1, A2: 2, A1: 3 };

/** Splits boards, in order, into `n` rows whose longest is as short as it can be. */
export function splitRows(widths: number[], n: number): number[][] {
  const fill = (max: number) => {
    const rows: number[][] = [[]];
    let w = 0;
    widths.forEach((x, i) => { if (w > 0 && w + x > max) { rows.push([]); w = 0; } rows[rows.length - 1].push(i); w += x; });
    return rows;
  };
  const sums = widths.flatMap((_, i) => { let s = 0; return widths.slice(i).map((x) => (s += x)); }).sort((a, b) => a - b);
  return fill(sums.find((s) => s >= Math.max(...widths) && fill(s).length <= n) ?? Infinity);
}

/** The sheet's boards separated, in the rows that print largest; undefined when there is nothing to separate. */
function separated(p: Project, joined: Project, measure: (d: Project) => { layout: SystemLayout; rank: number; scale: number }): { drawing: DrawnProject; rank: number; scale: number } | undefined {
  // A transformer in line on a feeder (short circuit study) is drawn on the cable between the two boards.
  if (joined.feeders.some((f) => f.inlineTx && f.feedsBoardId)) return undefined;
  const tree = measure(joined).layout;
  const drawn = tree.boards.filter((n) => !n.boxed);
  const roots = new Set(tree.roots.map((r) => r.board.id));
  const mains = tree.roots.filter((r) => !r.board.upstreamId).map((r) => r.board.id);
  const subs = drawn.filter((n) => n.board.upstreamId).sort((a, b) => a.depth - b.depth || a.x - b.x).map((n) => n.board.id);
  const apart = new Set(subs.filter((id) => !roots.has(id)));
  if (!subs.length || drawn.length < 2) return undefined;
  const feeders = joined.feeders.map((f) => (f.feedsBoardId && apart.has(f.feedsBoardId) ? wayTo(p, f, 'see below') : f));
  const base: DrawnProject = { ...joined, feeders };
  const withRows = (rows: string[][]): DrawnProject => ({ ...base, boardRows: [...(mains.length ? [mains] : []), ...rows] });
  // Level by level of the joined tree, so a board always stands above the boards it feeds ("see below").
  const depthOf = new Map(drawn.map((n) => [n.board.id, n.depth]));
  const levels = [...new Set(subs.map((id) => depthOf.get(id)!))].map((d) => subs.filter((id) => depthOf.get(id) === d));
  const one = measure(withRows(levels)).layout;
  const width = new Map(one.boards.filter((n) => !n.boxed).map((n) => [n.board.id, (n.frame ? n.frame.x2 - n.frame.x1 : 240) + 18]));
  let best: { drawing: DrawnProject; rank: number; scale: number } | undefined;
  for (let k = 1; k <= Math.min(Math.max(...levels.map((l) => l.length)), 5); k++) {
    const drawing = withRows(levels.flatMap((l) => splitRows(l.map((id) => width.get(id) ?? 240), k).map((r) => r.map((i) => l[i]))));
    const m = measure(drawing);
    if (!best || m.rank < best.rank || (m.rank === best.rank && m.scale > best.scale * 1.02)) best = { drawing, rank: m.rank, scale: m.scale };
  }
  return best;
}

/** How a system sheet's boards are drawn: as it is set; on Automatic, separate boards when it was issued so, or when the
 * joined SLD would need larger paper, or print clearly smaller, than the same boards drawn apart. */
export function arrangeSheet(p: Project, set: DrawingSet, s: DrawingSheet, joined: DrawnProject): DrawnProject {
  const choice = s.arrangement ?? (s.issuedArrangement === 'separate' ? 'separate' : undefined);
  if (choice === 'joined') return joined;
  const min = minMmPerPx(furnitureOf(set, s)), reserve = sheetReserveMm(set, s);
  const area = (size: SheetSize) => borderOf(p, size)?.border.area;
  const plan = mvPlan(p), ring = drawsRing(joined, p), swbDy = mvSwitchboardDy(joined, p, plan, ring);
  const o = { frames: true, cableRefs: (s.cableLabels ?? p.drawing?.cableLabels) === 'ref', rootExtraY: ring ? MV_DY + swbDy + 32 : swbDy, iec: true, rootOrder: plan.order, whole: p };
  const measure = (d: Project) => {
    const layout = layoutSystem(d, DEWA_EXTRA_Y, o);
    const a = autoSize(layout.width, layout.height, reserve, min, 0, area);
    return s.size === 'auto' ? { layout, rank: PAPER_RANK[a.size], scale: a.scale } : { layout, rank: 0, scale: scaleOn(s.size, layout.width, layout.height, reserve, 0, area) };
  };
  if (choice === 'separate') return separated(p, joined, measure)?.drawing ?? joined;
  const tree = measure(joined);
  if (tree.scale >= COMFORTABLE && tree.rank <= PAPER_RANK.A3) return joined;
  const apart = separated(p, joined, measure);
  return apart && (apart.rank < tree.rank || (apart.rank === tree.rank && apart.scale >= tree.scale * CLEARLY_LARGER)) ? apart.drawing : joined;
}
