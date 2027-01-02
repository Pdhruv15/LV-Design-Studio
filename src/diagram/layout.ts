import type { Board, Feeder, Project, SpareWay } from '../types';
import { isDbBoard, spareWaysOf } from '../model/spareWays';
import { isScheduleCircuit } from '../calc/loadSchedule';
import { isInterlocked } from '../model/changeover';
import { boxedBoardIds, onlyWayOf } from './panelBox';
import { elcbUnitOf } from './sldDevices';
import { changeoverHeight, hasInstruments } from '../model/incomerItems';
import { busbarReach, coGenReach, flagGenReach, LEAF_W, onlyWayLines, hasBusSpd, incomerReach, SPD_LABEL_END, spareReach, spdReach, textWidth, wayReach } from './panelLabels';
import { FLAG_LINE, feedFlag, flagReach, placeLines, wayPlace } from './feedFlag';
import { boardRowsOf, fedFromOf, type DrawnProject } from './separateBoards';
import { groupBoardWays, type RiserTapOffItem, type RiserWayGroup } from '../model/boardRiserWays';

/** Horizontal slot per load, vertical distance between board levels. */
export { LEAF_W };
export const LEVEL_H = 270;
export const ROOT_BUS_Y = 210;
const MARGIN_X = 36;
/** A load symbol's centre below its board's busbar (where an end board's panel box goes). */
export const BOX_DY = 94;
/** Extra height a panel takes under its busbar for each device row its ways need: an ELCB unit, a kWh meter (the standard style's text rows sit lower). */
export const ELCB_ROW = { dewa: 30, standard: 34 } as const;
/** Extra vertical room below a board's busbar when it feeds a busbar riser (feed + busway trunk + tap-off units). */
export const BUSWAY_EXTRA_Y = 120;
/** Vertical offset from a source board's busbar to the top of its busway trunk (before board.elcbRow). */
export const BUSWAY_OFFSET_Y = 112;
/** Vertical offset from the busway trunk top to the centre of a boxed panel hanging from a tap-off unit. */
export const BUSWAY_BOX_DY = 108;

/** Device rows a way needs between its breaker's text and its cable text: the ELCB unit (IEC symbols), then a kWh
 * meter. A meter on a sub-board's incomer is drawn lower, below the incomer's result labels, so it needs none. */
export function deviceRows(f: Feeder, iec: boolean | undefined, incomer: boolean): number {
  return (iec && elcbUnitOf(f) ? 1 : 0) + (f.kwhMeter && !incomer ? 1 : 0);
}

export interface BoardNode {
  board: Board;
  /** The DB's final (load schedule) circuits. The SLD stops at the DB: they
   * are summarised on the board, not drawn; the board view and load
   * schedule list them. */
  circuits: Feeder[];
  /** No outgoing feeders drawn: the SLD ends at this board (no busbar). */
  terminal: boolean;
  /** End board drawn as one panel box in a load's slot on its parent's level (depth stays its own); x / busY are the box centre. */
  boxed?: boolean;
  depth: number;
  x: number; // centre of the board box / incomer drop
  busY: number;
  /** Where the board box and everything above the incomer hang from: the busbar, or higher on a
   * mains / generator changeover, whose two incomers and their instruments fill the space between. */
  headY: number;
  /** Generator incomer of an interlocked changeover: where it drops into the busbar. */
  genX?: number;
  busX1: number;
  busX2: number;
  /** Height of the device rows under this board's busbar (an ELCB unit with IEC symbols, a kWh meter); what hangs below the breakers is that much lower. */
  elcbRow?: number;
  /** DEWA style: the panel frame's left and right edges, wide enough for every label of its ways and incomer. */
  frame?: { x1: number; x2: number };
}

export interface FeederNode {
  feeder: Feeder;
  x: number;
  busY: number; // bus of the board it's connected to
  childBoardId?: string; // set for incomers to a sub-board
  panelBoardId?: string; // feeds a sub-board drawn as one panel box, in a load's slot
  slot?: number; // width of its slot, when its label needs more than LEAF_W
}

/** One tap-off drop leaving a busway trunk toward a floor board. */
export interface RiserTapNode {
  feeder: Feeder;
  tapOff: RiserTapOffItem;
  x: number;
  childBoardId?: string;
  panelBoardId?: string;
}

/** One busbar riser represented as a single outgoing way on its source board:
 * one outgoing breaker on the busbar → horizontal busway trunk → tap-off units. */
export interface RiserWayNode {
  boardId: string;
  group: RiserWayGroup;
  x: number;
  busY: number;
  buswayY: number;
  buswayX1: number;
  buswayX2: number;
  taps: RiserTapNode[];
}

/** A spare breaker or a space on a panel's busbar (DB spares stay on the load schedule, like its circuits). */
export interface SpareNode {
  boardId: string;
  way: SpareWay;
  x: number;
  busY: number;
}

export interface SystemLayout {
  boards: BoardNode[];
  feeders: FeederNode[];
  risers: RiserWayNode[];
  spares: SpareNode[];
  roots: BoardNode[];
  utilityX: number;
  width: number;
  height: number;
  levelH: number; // vertical distance between board levels
  rootY: number; // busbar height of the main boards
}

/** Tree layout of the whole network: each load takes one LEAF_W slot, a
 * sub-board takes as many slots as it has loads (recursively, at least one),
 * and every board is centred over its own feeders. Final circuits of a DB
 * (lighting / power ways on its load schedule) are not drawn. Boards not reachable from a main
 * board are laid out as extra roots so nothing silently disappears. */
/** DEWA submission style: more room above each panel for its frame and summary box. */
export const DEWA_EXTRA_Y = 110;
/** Mains / generator changeover: height of its two incomers with instruments, and the slots
 * kept free beside its feeders (left for the mains instruments, right for the generator incomer). */
export const CHANGEOVER_H = 200; // with every row of items; less with the incomer details off (changeoverHeight)
const CHANGEOVER_LEFT = 1;
/** The generator incomer stands this far right of the mains incomer: room for the interlock between them. */
const CHANGEOVER_GAP = 190;
/** Half the busbar's reach past its outer ways, and the frame's margin past the busbar end. */
const BUS_HALF = LEAF_W * 0.38, FRAME_OUT = 7;
/** How far inside its slot a panel frame starts (≈ 9): neighbouring frames keep twice this between them. */
const FRAME_INSET = LEAF_W / 2 - BUS_HALF - FRAME_OUT;
/** A framed panel's name box: its narrowest, and its gap right of the incoming line on a panel with no room for it on the left. */
export const NAME_BOX_MIN = 96, NAME_BOX_MAX = 139, NAME_BOX_GAP = 10;
/** Width of a name box that stands right of the incoming line: at least its name. */
const nameBoxNeed = (b: Board) => Math.min(NAME_BOX_MAX, Math.max(NAME_BOX_MIN, textWidth(b.id, 11, true) + 14));
/** No room for the name box left of the incoming line (one outgoing way): it stands right of the line. A changeover has
 * two incomers and keeps it on the left. */
export const nameBoxRight = (n: { board: Board; x: number; busX1: number }) => !isInterlocked(n.board) && n.x - n.busX1 - 7 < NAME_BOX_MIN;
/** Where a name box right of the incoming line starts: past the changeover switch and generator of a board that has them. */
export const nameBoxDx = (project: Project, b: Board) => (b.standby && !isInterlocked(b) ? incomerReach(project, b) : 0) + NAME_BOX_GAP;
/** Extra height between two rows of separate boards: the feed flags of the lower row, and a clear band over them. */
const BOARD_ROW_GAP = 150;
/** Room between the end of a label and the frame line. */
const FRAME_PAD = 6;
/** Room between the end of a root's supply / earth labels and the next root's slot. */
const ROOT_LABEL_GAP = 12;

export interface LayoutOptions {
  /** DEWA style: a frame round each panel, as wide as its ways' and incomer's labels, and the room after it to match. */
  frames?: boolean;
  /** Cable reference numbers instead of the cable text (shorter labels). */
  cableRefs?: boolean;
  /** IEC symbols: earth leakage on a drawn way is drawn as an ELCB unit, in a row of its own under the breaker's text. */
  iec?: boolean;
  /** Extra room above the root bus only (levels keep their spacing), e.g. for the
   * standard-style LV earth-pit detail under a root's transformer. */
  rootExtraY?: number;
  /** Extra room left of a root board (by id), e.g. for the DEWA-style LV earth pits drawn
   * outside its panel frame. */
  rootLeadX?: Map<string, number>;
  /** How far right of a root board's incomer line (by id) its supply and earth-pit labels reach, so the next
   * root starts clear of them. A new panel with no ways has only one slot, narrower than those labels. */
  rootReachX?: Map<string, number>;
  /** DEWA style: how far left and right of its incomer line the frame of a board with no outgoing ways (not a main
   * board) reaches, by id. It is wider than the board's one slot, so the frames beside it on its level keep clear of it. */
  endFrameX?: Map<string, { left: number; right: number }>;
  /** Main boards (no upstream) left to right, by id; those not listed follow in project order. */
  rootOrder?: string[];
  /** The whole project when only part of it is drawn (a sheet, a part shown): busbar risers are sized from it. */
  whole?: Project;
}

export function layoutSystem(project: Project, extraY = 0, opts: LayoutOptions = {}): SystemLayout {
  const rootY = ROOT_BUS_Y + extraY + (opts.rootExtraY ?? 0);
  const levelH = LEVEL_H + extraY;
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  // Feeders of each board, split once (the layout asks for them many times).
  const sched = new Map<string, Feeder[]>(), kids = new Map<string, Feeder[]>();
  for (const f of project.feeders) { const m = isScheduleCircuit(f) ? sched : kids; (m.get(f.boardId) ?? m.set(f.boardId, []).get(f.boardId)!).push(f); }
  const scheduled = (boardId: string) => sched.get(boardId) ?? [];
  const children = (boardId: string) => kids.get(boardId) ?? [];
  const subBoard = (f: Feeder) => (f.feedsBoardId ? byId.get(f.feedsBoardId) : undefined);
  // End boards drawn as one box take a load's slot on their parent's level.
  const boxed = boxedBoardIds(project);
  const busSpares = (boardId: string) => { const b = byId.get(boardId); return b && !isDbBoard(b) ? spareWaysOf(b) : []; };

  // Ammeter / voltmeter and lamps sit inside the panel left of its incomer: a panel with a single way
  // has no room there, so it keeps a slot free on its left (as a changeover does for its mains instruments).
  const instrumentSlot = (b: Board) => hasInstruments(b) && !isInterlocked(b) && children(b.id).length + busSpares(b.id).length === 1;

  // A riser drawn with some of its floors keeps the rating, breaker and load of the whole riser.
  const whole = opts.whole ?? project;
  const wholeRiser = (g: RiserWayGroup): RiserWayGroup => {
    const all = groupBoardWays(whole, g.riser.sourceBoardId!).risers.find((x) => x.riser.id === g.riser.id);
    if (!all) return g;
    const drawn = new Set(g.tapOffs.map((t) => t.feeder.id));
    return { ...all, tapOffs: all.tapOffs.filter((t) => drawn.has(t.feeder.id)) };
  };
  const riserGroupings = new Map<string, ReturnType<typeof groupBoardWays>>();
  for (const r of project.busRisers ?? []) {
    if (r.sourceBoardId && !riserGroupings.has(r.sourceBoardId)) {
      const g = groupBoardWays(project, r.sourceBoardId);
      if (whole !== project) for (const w of g.ways) if (w.kind === 'riser') w.group = wholeRiser(w.group);
      if (g.risers.length > 0) riserGroupings.set(r.sourceBoardId, g);
    }
  }
  const byUpstream = new Map<string, Board[]>();
  for (const b of project.boards) {
    if (b.upstreamId) (byUpstream.get(b.upstreamId) ?? byUpstream.set(b.upstreamId, []).get(b.upstreamId)!).push(b);
  }

  const unitsCache = new Map<string, number>();
  const units = (boardId: string, path: Set<string>): number => {
    if (unitsCache.has(boardId)) return unitsCache.get(boardId)!;
    if (path.has(boardId)) return 1; // cycle guard
    path.add(boardId);
    const rg = riserGroupings.get(boardId);
    const n = rg
      ? rg.ways.reduce((sum, w) => {
          if (w.kind === 'riser') return sum + Math.max(1, w.group.tapOffs.length);
          const child = subBoard(w.feeder);
          return sum + (child && !boxed.has(child.id) ? units(child.id, path) : 1);
        }, busSpares(boardId).length)
      : children(boardId).reduce((sum, f) => {
          const child = subBoard(f);
          return sum + (child && !boxed.has(child.id) ? units(child.id, path) : 1);
        }, busSpares(boardId).length);
    path.delete(boardId);
    const b = byId.get(boardId);
    const leftSlot = rg
      ? !!b && !isInterlocked(b) && rg.ways.length + busSpares(boardId).length === 1
      : !!b && instrumentSlot(b);
    const u = Math.max(1, n) + (b && isInterlocked(b) ? CHANGEOVER_LEFT : 0) + (leftSlot ? 1 : 0);
    unitsCache.set(boardId, u);
    return u;
  };

  const boards: BoardNode[] = [];
  const feeders: FeederNode[] = [];
  const risers: RiserWayNode[] = [];
  const spares: SpareNode[] = [];
  const placed = new Set<string>();
  const skipSubtree = (boardId: string) => {
    if (placed.has(boardId)) return;
    placed.add(boardId);
    for (const f of children(boardId)) if (f.feedsBoardId) skipSubtree(f.feedsBoardId);
    for (const b of byUpstream.get(boardId) ?? []) skipSubtree(b.id);
  };
  // DEWA: where the last panel frame on each level (by depth) ends.
  const frameEnd: number[] = [];

  const riserWayReach = (g: RiserWayGroup) => Math.max(
    10 + textWidth(`${g.breakerRatingA ? `${g.breakerRatingA} A ` : ''}TP ${g.breakerDevice}`, 11, true),
    g.faultKa !== undefined ? 10 + textWidth(`${g.faultKa} kA`, 10) : 0,
    10 + textWidth(`Feed · ${g.feedM} m`, 9)
  );

  /** Places a board and everything below it from `left`; returns the board and where the next one may start. */
  const place = (board: Board, left: number, depth: number): { node: BoardNode; right: number } => {
    placed.add(board.id);
    // A frame keeps the usual gap (2 × FRAME_INSET) after the last frame on its level. An end board's frame is wider than
    // its slot on both sides, so where it would close that gap, the board on its right (or the end board) moves right.
    const end = opts.frames ? opts.endFrameX?.get(board.id) : undefined;
    if (opts.frames) left = Math.max(left, (frameEnd[depth] ?? -Infinity) + FRAME_INSET + (end ? FRAME_INSET + end.left - LEAF_W / 2 : 0));
    const busY = rootY + depth * levelH;
    const co = isInterlocked(board), inst = instrumentSlot(board);
    const grouping = riserGroupings.get(board.id);
    const hasRiser = !!grouping;
    const riserSlot = hasRiser && !co && grouping.ways.length + busSpares(board.id).length === 1;
    const directChildren = hasRiser
      ? grouping.ways.filter((w): w is { kind: 'feeder'; feeder: Feeder; toBoard?: Board } => w.kind === 'feeder').map((w) => w.feeder)
      : children(board.id);
    // A way to a sub-board drawn below is that board's incomer (see the loop below).
    const rows = Math.max(0, ...directChildren.map((f) => { const child = subBoard(f); return deviceRows(f, opts.iec, !!child && !boxed.has(child.id) && !placed.has(child.id)); }));
    const row = rows * (opts.frames ? ELCB_ROW.dewa : ELCB_ROW.standard);
    let cursor = left + (co ? CHANGEOVER_LEFT * LEAF_W : 0) + (inst || riserSlot ? LEAF_W : 0);
    const xs: number[] = [];
    // Right-hand end of the labels on this panel's ways (DEWA frames only).
    let reach = -Infinity;
    const placeFeederWay = (f: Feeder) => {
      const child = subBoard(f);
      if (child && boxed.has(child.id) && !placed.has(child.id)) {
        placed.add(child.id);
        // One symbol for several equal DBs: its label ("DB-A-01 to 10 (10 nos.)") may need a wider slot.
        const g = (project as DrawnProject).dbGroups?.[child.id];
        const slot = g ? Math.max(LEAF_W, Math.ceil(textWidth(g.label, 12, true)) + 8) : LEAF_W;
        const x = cursor + slot / 2;
        feeders.push({ feeder: f, x, busY, panelBoardId: child.id, ...(slot > LEAF_W ? { slot } : {}) });
        boards.push({ board: child, circuits: scheduled(child.id), terminal: true, boxed: true, depth: depth + 1, x, busY: busY + BOX_DY + row, headY: busY + BOX_DY + row, busX1: x, busX2: x });
        xs.push(x);
        if (opts.frames) reach = Math.max(reach, x + wayReach(whole, f, true, opts.cableRefs, opts.iec) + (g ? textWidth(`${g.ids.length} × `, 11, true) : 0));
        cursor += slot;
      } else if (child && !placed.has(child.id)) {
        const w = units(child.id, new Set());
        const { node, right } = place(child, cursor, depth + 1);
        feeders.push({ feeder: f, x: node.x, busY, childBoardId: child.id });
        xs.push(node.x);
        if (opts.frames) reach = Math.max(reach, node.x + wayReach(whole, f, false, opts.cableRefs, opts.iec));
        // A sub-board whose frame needed more room than its slots takes it.
        cursor = Math.max(cursor + w * LEAF_W, right);
      } else {
        const x = cursor + LEAF_W / 2;
        feeders.push({ feeder: f, x, busY });
        xs.push(x);
        if (opts.frames) reach = Math.max(reach, x + wayReach(whole, f, true, opts.cableRefs, opts.iec));
        cursor += LEAF_W;
      }
    };
    if (!grouping || !hasRiser) {
      for (const f of children(board.id)) placeFeederWay(f);
    } else {
      for (const entry of grouping.ways) {
        if (entry.kind === 'feeder') {
          placeFeederWay(entry.feeder);
          continue;
        }
        const g = entry.group;
        const tapNodes: RiserTapNode[] = [];
        const tapXs: number[] = [];
        const buswayY = busY + BUSWAY_OFFSET_Y + row;
        for (const tapOff of g.tapOffs) {
          const f = tapOff.feeder;
          const child = subBoard(f);
          const tx = cursor + LEAF_W / 2;
          if (child && !placed.has(child.id)) {
            // Floor boards on a busbar riser render as boxed panel symbols; downstream DBs stay on each SMDB's own drawing.
            skipSubtree(child.id);
            tapNodes.push({ feeder: f, tapOff, x: tx, panelBoardId: child.id });
            boards.push({ board: child, circuits: scheduled(child.id), terminal: true, boxed: true, depth: depth + 1, x: tx, busY: buswayY + BUSWAY_BOX_DY, headY: buswayY + BUSWAY_BOX_DY, busX1: tx, busX2: tx });
          } else {
            tapNodes.push({ feeder: f, tapOff, x: tx });
          }
          tapXs.push(tx);
          cursor += LEAF_W;
        }
        // Feeding breaker drops onto the busway at its left end (foot, lowest floor = first tap-off).
        const rx = tapXs.length ? tapXs[0] : cursor + LEAF_W / 2;
        const buswayX1 = Math.min(rx, ...tapXs) - 24;
        const buswayX2 = Math.max(rx, ...tapXs) + 24;
        risers.push({ boardId: board.id, group: g, x: rx, busY, buswayY, buswayX1, buswayX2, taps: tapNodes });
        xs.push(rx);
        if (opts.frames) reach = Math.max(reach, rx + riserWayReach(g));
      }
    }
    for (const w of busSpares(board.id)) {
      const x = cursor + LEAF_W / 2;
      spares.push({ boardId: board.id, way: w, x, busY });
      xs.push(x);
      if (opts.frames) reach = Math.max(reach, x + spareReach(w));
      cursor += LEAF_W;
    }
    const x = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : cursor + LEAF_W / 2;
    const half = BUS_HALF;
    // The generator incomer stands beside the mains incomer, its instruments on its right.
    const genX = co ? x + CHANGEOVER_GAP : undefined;
    const node: BoardNode = {
      board,
      circuits: scheduled(board.id),
      terminal: xs.length === 0 && !co,
      depth,
      x,
      busY,
      headY: busY,
      elcbRow: row || undefined,
      genX,
      // A changeover's busbar runs under its mains instruments too, as on DEWA drawings.
      busX1: co || inst || riserSlot ? left + 12 : Math.min(x - half, xs.length ? Math.min(...xs) - half : x - half),
      // Long enough on the right for the busbar description, so it never reaches back over the incoming line.
      busX2: Math.max(x + half, xs.length ? Math.max(...xs) + half : x + half, genX !== undefined ? genX + 14 : -Infinity, co || !xs.length ? -Infinity : x + (hasBusSpd(board) ? Math.max(busbarReach(board), incomerReach(whole, board)) + SPD_LABEL_END : busbarReach(board)))
    };
    boards.push(node);
    // Its slots (more when a sub-board below took more), and with a frame, room for the frame before the next panel.
    let right = Math.max(left + units(board.id, new Set()) * LEAF_W, cursor, genX !== undefined ? genX + coGenReach(opts.whole ?? project, board) : -Infinity, node.busX2 + LEAF_W / 2 - half);
    if (opts.frames && !node.terminal) {
      const x2 = Math.max(node.busX2 + FRAME_OUT, hasBusSpd(board) ? node.busX2 + spdReach(board) + FRAME_PAD : -Infinity, genX !== undefined ? genX + coGenReach(opts.whole ?? project, board) : -Infinity, reach + FRAME_PAD, x + incomerReach(whole, board) + FRAME_PAD, nameBoxRight(node) ? x + nameBoxDx(whole, board) + nameBoxNeed(board) + FRAME_PAD : -Infinity);
      node.frame = { x1: node.busX1 - FRAME_OUT, x2 };
      // The busbar runs the panel's full width, as far from the frame on the right as on the left; a surge device on its
      // end keeps room for its text.
      node.busX2 = Math.max(node.busX2, x2 - (hasBusSpd(board) ? spdReach(board) + FRAME_PAD : FRAME_OUT));
      right = Math.max(right, x2 + FRAME_INSET);
      frameEnd[depth] = x2;
    } else if (end) frameEnd[depth] = x + end.right;
    return { node, right };
  };

  const roots: BoardNode[] = [];
  let left = MARGIN_X;
  const mains = project.boards.filter((b) => !b.upstreamId);
  const rank = new Map(opts.rootOrder?.map((id, i) => [id, i]));
  if (rank.size) mains.sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size));
  /** Places a root and returns where the next one may start: past its slots, its supply labels and its feed flag. */
  const placeRoot = (b: Board, from: number, depth: number): number => {
    const flag = b.upstreamId ? feedFlag(whole, b, false, fedFromOf(project)?.[b.id]) : undefined;
    const { node, right } = place(b, from + (opts.rootLeadX?.get(b.id) ?? 0), depth);
    roots.push(node);
    const reach = Math.max(opts.rootReachX?.get(b.id) ?? -Infinity, flag ? flagReach(flag) + (b.standby && !isInterlocked(b) ? flagGenReach(opts.whole ?? project, b) : 0) : -Infinity);
    return reach === -Infinity ? right : Math.max(right, node.x + reach + ROOT_LABEL_GAP);
  };
  // Separate boards: each row of boards on a level of its own, centred under one another.
  const boardRows = boardRowsOf(project);
  if (boardRows) {
    const all = [boards, feeders, spares, risers];
    const ends = boardRows.map((ids, d) => {
      const from = all.map((a) => a.length);
      let x = MARGIN_X;
      for (const id of ids) { const b = byId.get(id); if (b && !placed.has(id)) x = placeRoot(b, x, d); }
      return { x, from, to: all.map((a) => a.length) };
    });
    left = Math.max(left, ...ends.map((e) => e.x));
    for (const e of ends) {
      const dx = (left - e.x) / 2;
      const [bs, fs, ss, rs] = [boards, feeders, spares, risers].map((a, i) => a.slice(e.from[i], e.to[i])) as [BoardNode[], FeederNode[], SpareNode[], RiserWayNode[]];
      for (const n of bs) {
        n.x += dx; n.busX1 += dx; n.busX2 += dx;
        if (n.genX !== undefined) n.genX += dx;
        if (n.frame) n.frame = { x1: n.frame.x1 + dx, x2: n.frame.x2 + dx };
      }
      for (const n of [...fs, ...ss]) n.x += dx;
      for (const r of rs) { r.x += dx; r.buswayX1 += dx; r.buswayX2 += dx; for (const t of r.taps) t.x += dx; }
    }
  }
  const rootBoards = [...mains, ...project.boards.filter((b) => b.upstreamId && !byId.has(b.upstreamId))];
  for (const b of rootBoards) {
    if (placed.has(b.id)) continue;
    left = placeRoot(b, left, 0);
  }
  // Anything still unplaced (e.g. a board whose incomer feeder is missing).
  for (const b of project.boards) {
    if (placed.has(b.id)) continue;
    left = placeRoot(b, left, 0);
  }

  const maxDepth = boards.reduce((m, b) => (b.boxed ? m : Math.max(m, b.depth)), 0);
  const level = (b: BoardNode) => (b.boxed ? b.depth - 1 : b.depth);
  // A level with a changeover board is taller by its changeoverHeight; the levels below move down with it. A level with
  // device rows (ELCB unit, kWh meter) or a busbar riser moves only the levels below it.
  const depthOf = new Map(boards.map((b) => [b.board.id, b.depth]));
  const shift: number[] = [];
  const rowAt = (d: number) => boards.reduce((m, b) => (!b.boxed && b.depth === d ? Math.max(m, b.elcbRow ?? 0) : m), 0)
    + (risers.some((r) => depthOf.get(r.boardId) === d) ? BUSWAY_EXTRA_Y : 0);
  // Framed panels on one level take the deepest device row, so their frames end, and their loads stand, on one line.
  if (opts.frames) {
    const deepest: number[] = [];
    for (const b of boards) if (!b.boxed && !b.terminal) deepest[b.depth] = Math.max(deepest[b.depth] ?? 0, b.elcbRow ?? 0);
    const lower = new Map<string, number>();
    for (const b of boards) if (!b.boxed && !b.terminal && deepest[b.depth] > (b.elcbRow ?? 0)) { lower.set(b.board.id, deepest[b.depth] - (b.elcbRow ?? 0)); b.elcbRow = deepest[b.depth]; }
    const boxOf = new Map(boards.filter((b) => b.boxed).map((b) => [b.board.id, b]));
    const drop = (id: string | undefined, dy: number) => { const n = id ? boxOf.get(id) : undefined; if (n) { n.busY += dy; n.headY += dy; } };
    for (const f of feeders) drop(f.panelBoardId, lower.get(f.feeder.boardId) ?? 0);
    for (const r of risers) { const dy = lower.get(r.boardId) ?? 0; r.buswayY += dy; for (const t of r.taps) drop(t.panelBoardId, dy); }
  }
  // Text under the loads of a level past the usual lines: a long sheet number, the way of a DB drawn as its symbol.
  const textBelow = (d: number) => FLAG_LINE * feeders.reduce((m, n) => {
    if ((depthOf.get(n.feeder.boardId) ?? 0) !== d) return m;
    const only = n.panelBoardId && kids.has(n.panelBoardId) ? onlyWayOf(project, byId.get(n.panelBoardId)!) : undefined, place = only ? undefined : wayPlace(n.feeder.name);
    return Math.max(m, only ? onlyWayLines(whole, only).length : place ? placeLines(place.place).length - 1 : 0);
  }, 0);
  /** The feed flags of a row of separate boards with a sheet number on more than one line. */
  const flagLines = (d: number) => FLAG_LINE * Math.max(0, ...(boardRows?.[d] ?? []).map((id) => (fedFromOf(project)?.[id] ? feedFlag(whole, byId.get(id)!, false, fedFromOf(project)![id]).sheet.length : 0)));
  let rows = 0;
  for (let d = 0, sum = 0; d <= maxDepth; d++) {
    // A row of separate boards starts below the result tags of the row above, with room for its own feed flags.
    if (boardRows && d > 0) sum += BOARD_ROW_GAP + textBelow(d - 1) + flagLines(d);
    sum += Math.max(0, ...boards.map((b) => (b.depth === d && isInterlocked(b.board) ? changeoverHeight(b.board) : 0)));
    shift[d] = sum + rows;
    rows += rowAt(d);
  }
  if (shift.some((v) => v)) {
    for (const b of boards) {
      b.busY += shift[level(b)];
      b.headY = b.busY - (!b.boxed && isInterlocked(b.board) ? changeoverHeight(b.board) : 0);
    }
    for (const f of feeders) f.busY += shift[depthOf.get(f.feeder.boardId) ?? 0];
    for (const r of risers) {
      const s = shift[depthOf.get(r.boardId) ?? 0];
      r.busY += s;
      r.buswayY += s;
    }
    for (const w of spares) w.busY += shift[depthOf.get(w.boardId) ?? 0];
  }
  const utilityX = roots.length ? (roots[0].x + roots[roots.length - 1].x) / 2 : MARGIN_X + LEAF_W / 2;
  return {
    boards,
    feeders,
    risers,
    spares,
    roots,
    utilityX,
    width: Math.max(left + MARGIN_X, ...risers.map((r) => Math.max(r.buswayX2, r.x + 320) + MARGIN_X), 480),
    height: rootY + maxDepth * levelH + (shift[maxDepth] ?? 0) + rowAt(maxDepth) + textBelow(maxDepth) + 250, // room for load labels and result tags
    levelH,
    rootY
  };
}
