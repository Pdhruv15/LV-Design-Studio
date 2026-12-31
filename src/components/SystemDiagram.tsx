import { normalKw, runningKw } from '../calc/circuitDuty';
import { generatorLink, linkGiven, transformerNote } from '../calc/sourceLinks';
import { Grid3x3, Grip, Maximize2, Minimize2, Scan, Square, X, ZoomIn, ZoomOut } from 'lucide-react';
import { withNetwork } from '../calc/network';
import { txName } from '../model/transformers';
import { switchgearTodos, type SwitchgearTodo } from '../model/turnIntoFull';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { STATUS_TEXT } from '../calc/statusText';
import { componentLabel } from '../model/components';
import type { BusTie, DrawingInfo, GridSource, Project } from '../types';
import { autoCableTypeOf, cableTypeOf, CABLE_TYPE_DEFS } from '../model/cableTypes';
import { cableRefOf } from '../model/cableRefs';
import { dbSpares, isDbBoard, spareBreaker } from '../model/spareWays';
import { besideScaleOf, FeederSwitchSym, LEGEND_ROW, LEGEND_SYM_X, LEGEND_TEXT_X, elcbUnitOf, legendEntries, legendWidth, LoadSym, starterSymbolOf, SwitchSym, switchKindOf } from '../diagram/IecSymbols';
import { legendLineY, legendPxFor, legendRows } from '../diagram/legendLayout';
import { BOARD_HALF_H, Sym, SYM_BOX, SYM_SCALE, SYMBOLS, SymStretch, type SymbolId } from '../diagram/symbolLibrary';
import { boardSymbolOf, onlyWayOf, panelSymbolOf } from '../diagram/panelBox';
import { izText, type FeederResult, type Status } from '../calc/electrical';
import { boardSummary, loadTypeOf } from '../calc/summary';
import { failReasons, patchStatus, quickFixes } from '../calc/quickFix';
import { boardLocation } from '../model/levels';
import { boardPhaseKw } from '../calc/loadSchedule';
import { BUSWAY_BOX_DY, DEWA_EXTRA_Y, ELCB_ROW, LEAF_W, nameBoxDx, NAME_BOX_MAX, NAME_BOX_MIN, layoutSystem, nameBoxRight } from '../diagram/layout';
import MvRing from '../diagram/MvRing';
import MvSwitchboard from '../diagram/MvSwitchboard';
import { PS_FOOT } from '../diagram/mvPrimaryGeom';
import { MESH_FOOT } from '../diagram/mvMeshGeom';
import { MV_DY, drawsRing, mvFeedGroups, mvFeedText, mvGeometry, mvLeads, mvPlan, mvSwitchboardDy, onMvSide, sourceLabels, txLabelReach, type MvGeom } from '../diagram/mvArrangement';
import { mvBusFaults, mvSwitchboardGeom, type MvSwitchboardGeom } from '../diagram/mvSwitchboardLayout';
import { partKey } from '../diagram/mvShow';
import { panelSummary } from '../docs/mdSheet';
import { cpcOf } from '../calc/cableTable';
import { worstOfFeeders } from '../diagram/annotations';
import type { Annotations, ResultLayers } from '../diagram/annotations';
import { addsWay, canDrop, canMove, type DropTarget, type MoveItem, type PaletteItem } from '../model/sldEdit';
import { cables } from '../calc/cableTable';
import { upsLoadingPct } from '../calc/sizing';
import { isMotor, starterInfo, starterOf } from '../calc/motor';
import { sldDevices } from '../diagram/sldDevices';
import { FLAG_BODY, FLAG_GAP, FLAG_LINE, FLAG_TIP, feedFlag, flagReach, placeLines, wayPlace, type FeedFlag } from '../diagram/feedFlag';
import { couplerLines, interlockOfTie, interlockText, tiePoles } from '../model/interlocks';
import { elsewhereOf, tiesToOf, type DrawnProject } from '../diagram/separateBoards';
import { drawnFor, groupEqualDbs } from '../diagram/dbGroups';
import { ATS_GEN_DX, ATS_GEN_GAP, breakerText, coGenReach, genTexts, cableLines, fireRatedWarning, icuText, incomerReach, incomerTexts, isolatorText, onlyWayLines, busbarLines, busbarReach, hasBusSpd, SPD_IN, SPD_LABEL_END, SPD_TEXT_DX, spdText, sparePoles, spareText, supplyReach, textWidth, aggregateLines, aggregateText, demandLines } from '../diagram/panelLabels';
import { earthPitsByDefault, supplyMode, supplyPoint } from '../diagram/supplyPoint';
import { drawnIncomers, hasInstruments, panelItems } from '../model/incomerItems';
import { cloudPath } from '../diagram/cloudPath';
import { SourceSym } from '../diagram/sourceSymbol';
import { cableSizeText, faultWithUnits, impedanceToBoard, runsOf, sourceAssumed, upstreamVoltageDropPct } from '../calc/electrical';
import type { VdFigures, VdRow } from '../calc/voltageDrop';
import type { MotorStartFigures, StartOn } from '../calc/motorStarting';
import { faultPointDistanceM, faultPointResults } from '../calc/faultPoints';
import { boardWorkingV } from '../calc/boardPhases';
import { boardVoltageV } from '../calc/scFromSld';
import { FaultMark } from '../diagram/FaultMark';
import { MOTOR_START_DIP_LIMIT_PCT, type GeneratorRun, type OutageScenario } from '../calc/scenario';
import { boardRatio, COLOR_BY, earthRatio, feederRatio, heatColor, supplyOf, supplyTint, SUPPLY_COLOR, SUPPLY_LEGEND, type ColorBy } from '../diagram/heatmap';
import { evaluateEarthingAll } from '../calc/earthing';
import { earthConductorOf, earthingLayout } from '../model/earthingPlan';
import { INCOMER_DEVICES, incomerDeviceOf, type Board, type Feeder, type StandbyTx } from '../types';
import { standbyAsBoard, withStandbyUnits } from '../model/standbyTx';
import { dropTargetAt, getArmedItem, getDragItem, setArmedItem, setDragItem, subscribeArmedItem } from '../diagram/dragItem';
import { recordedKva, recordedText } from '../model/existing';
import { fmtDate, fmtFixed, txt } from '../util/format';
import { ChangeoverIncomers } from '../diagram/ChangeoverSym';
import { atsLines, atsOf, changeoverBreakers, isInterlocked } from '../model/changeover';
import { isFitClick, KEY_STEP, PAN_STEP, useSpaceHeld, viewKey, wheelAction, ZoomChip } from './drawingView';
import { gridLabel, rmuLabel, rmuRatings, txRatio } from '../calc/hvSupply';
import CadMenu from './cad/CadMenu';
import { resizeObserverOf, useOwnerWindow } from './detached/ownerWindow';
import type { CtxItem } from './cad/cadContextMenu';
import { sldAction, type sldMenu, type SldTarget } from '../model/sldMenu';
import { renameProblems } from '../model/renamePanels';
import { connectBlocked } from '../model/growUp';
import { below, moveBlocked } from '../model/moveBoard';
import { branchItems, moveBlockedReason, selectAll, similarLoads, type PickItem } from '../model/sldMenuEdit';
import { mergePicks, pickInWindow, pickPoints, zoomBox, type Rect } from './sld/sldPick';

interface Tag {
  text: string;
  cls: string;
}

type GridStyle = 'lines' | 'dots' | 'off';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const worst = (statuses: (Status | undefined)[]): Status =>
  statuses.includes('bad') ? 'bad' : statuses.includes('warn') ? 'warn' : 'ok';

/** Items of an incomer named on its protection line, where no row of their own draws them (the interlocked incomers have rows). */
const incomerCodes = (b: Board): SymbolId[] => {
  const i = panelItems(b), row = isInterlocked(b);
  return [...(i.trips && !row ? ['trip-oc', 'trip-sc', 'trip-ef'] as const : []), ...(b.incomerShows?.meter ? ['kwh'] as const : []), ...(b.pmu && !row ? ['pmu'] as const : [])];
};
/** Incomer protection: the board's own, else the authority supply's CT and setting. */
export const protectionOf = (b: Board): Board['protection'] | undefined => {
  const i = panelItems(b);
  const p = { ctRatio: i.meter ? b.protection?.ctRatio ?? b.supply?.ctRatio : undefined, irSetting: b.protection?.irSetting ?? b.supply?.irSetting, relays: b.protection?.relays, apfc: b.protection?.apfc };
  return p.ctRatio || p.irSetting || p.relays?.length || p.apfc || incomerCodes(b).length ? p : undefined;
};

/** Earthing detail default on for main boards. */
export const hasEarthPits = (b: Board) => b.earthing?.show ?? earthPitsByDefault(b);
/** Legend entries for what the Short circuit tab does not draw: switching devices, protection, meters and instruments. */
const SC_TAB_UNDRAWN = new Set(['ats', 'cb', 'acb', 'nonauto', 'isol', 'rcbo', 'elcb', 'uvr', 'ct', 'relay', 'emi', 'trip', 'pmu', 'pfr', 'am', 'lamps', 'kwh', 'iso', 'spd']);
/** The project as the Short circuit tab draws it: no board shows its earth pits (the earthing data is kept). */
const withoutPits = (p: Project): Project => ({ ...p, boards: p.boards.map((b) => (hasEarthPits(b) ? { ...b, earthing: { ...b.earthing, show: false } } : b)) });
/** DEWA-style LV earth pits outside a framed main board: pit pitch, the nearest pit's offset
 * left of the frame, and the room left of that for the pit tags and notes. */
const PIT_PITCH = 56, PIT_NEAR = 34, PIT_TAG = 30;
/** A framed board's ammeter, voltmeter and lamps sit outside its frame when the room left of the incomer is short. */
const instrumentsOutside = (n: { board: Board; x: number; busX1: number; terminal: boolean }) =>
  hasInstruments(n.board) && !n.terminal && !isInterlocked(n.board) && n.x - 66 - n.busX1 < 50;
const INSTRUMENTS_OUT = 52;
/** LV earth pits of a main board: its own count, else the earthing plan's, else two. */
const lvPitCount = (b: Board, planned: Map<string, string[]>) => b.earthing?.pits ?? (planned.get(`lv:${b.id}`)?.length || 2);
const pitHeading = (pits: number) => `LV EARTH PITS (${pits} NO.)`;
/** The room the pits take left of the frame: their own, and never less than their heading's. */
const pitColumnLead = (pits: number, instOut: boolean) =>
  Math.ceil(Math.max(PIT_NEAR + (pits - 1) * PIT_PITCH + PIT_TAG + (instOut ? INSTRUMENTS_OUT : 0), textWidth(pitHeading(pits), 8, true) + 12));
/** A section of a joined panel: its MET stands this far in from the section's left end, over its nearest pit under the frame;
 * the notes end this far left of the last pit. */
const JOINT_MET_IN = 18, JOINT_NOTE_GAP = 30;
/** The room those pits and their notes take left of the section's left end. */
const jointPitLead = (pits: number) => Math.ceil((pits - 1) * PIT_PITCH - JOINT_MET_IN + JOINT_NOTE_GAP + textWidth(pitHeading(pits), 8, true) + 8);
/** Earth pit IDs (E1, E2 …) of each earthing item key (lv:, txn:, txb: + board id) from the earthing plan. */
export function plannedEarthPits(project: Project): Map<string, string[]> {
  const m = new Map<string, string[]>();
  if (!project.boards.some(hasEarthPits)) return m;
  const L = earthingLayout(project);
  for (const pit of L.pits) { const k = pit.itemKey.replace(/#\d+$/, ''); (m.get(k) ?? m.set(k, []).get(k)!).push(pit.id); }
  // A transformer body without pits of its own shows the RMU body-earth pits it is connected to.
  for (const it of L.items) { const k = it.key.replace(/#\d+$/, ''); if (it.sharesPitsOf && !m.has(k) && m.has(it.sharesPitsOf)) m.set(k, m.get(it.sharesPitsOf)!); }
  return m;
}

/** The LV tab: the cables from a tag (its box `w` wide about `cx`) to its transformers, one each, as each has its own RMU
 * way. They leave the box evenly spaced; the outer ones turn off higher, so none crosses another. */
export function mvFeedLines(xs: number[], cx: number, w: number, bottom: number): string[] {
  const n = xs.length, step = Math.min(36, (w - 24) / Math.max(1, n - 1));
  const outs = xs.map((_, i) => cx + (i - (n - 1) / 2) * step);
  const rows = Math.ceil(n / 2), dy = Math.min(8, 18 / rows);
  return xs.map((x, i) => {
    // How far in from the outside on its own side: the first way going left turns highest, and so on rightwards.
    const left = x < outs[i], deep = left ? i : n - 1 - i;
    return Math.abs(x - outs[i]) < 0.5 ? `M${x} 50 V${bottom}` : `M${outs[i]} 50 V${68 + deep * dy} H${x} V${bottom}`;
  });
}
/** The LV tab: the main boards and their transformers stand this much lower when transformers share a tag, so its cables have room to turn. */
const FEED_DY = 24;
/** The width of the LV tab's "From …" tag. */
const mvTagWidth = (text: string) => textWidth(text, 11, true) + 16;

/** The SLD's layout. DEWA style: a framed main board's LV earth pits stand side by side outside
 * its frame, on the left, so the root takes that much room before it (earthLead, by board id;
 * more when its instruments sit outside the frame). Main boards stand by ring, substation and RMU
 * (mvPlan, from the whole project when only part of it is drawn); once RMUs or substations are
 * named, the ring arrangement (mvRing) is drawn above them: the transformers drop by MV_DY and the
 * main boards by that and the room for the substation frame's bottom line. */
export function sldLayout(project: Project, dewa: boolean, cableRefs = false, rootExtraY = 0, planned = plannedEarthPits(project), showPlace = false, whole: Project = project, withTieStubs = false, lvSide = false) {
  const extraY = dewa ? DEWA_EXTRA_Y : 0;
  // Standby transformers take a tee-off and a place on the MV side like the others.
  const onMv = withStandbyUnits(whole), drawnMv = withStandbyUnits(project);
  const plan = mvPlan(onMv);
  // Only a drawing that holds a board on the MV side draws the ring (not a meter cabinet's part or sheet on its own), or
  // every main board when RMUs feed nothing yet. The LV tab draws neither: a tag over each transformer names its feed.
  const ring = !lvSide && drawsRing(drawnMv, onMv);
  const swbDy = lvSide ? 0 : mvSwitchboardDy(drawnMv, onMv, plan, ring);
  if (ring) rootExtraY += MV_DY + swbDy + mvFrameRoom(project, dewa) + Math.max(plan.groups ? PS_FOOT : 0, plan.rings.some((r) => r.mesh) ? MESH_FOOT : 0);
  else if (swbDy) rootExtraY += swbDy;
  const rootOrder = plan.order;
  let base = layoutSystem(project, extraY, { frames: dewa, cableRefs, rootExtraY, iec: true, rootOrder, whole });
  const feedDy = lvSide && mvFeedGroups(whole, withStandbyRoots(base.roots, standbyPlaces(project, base.roots).map((p) => ({ ...p, x: p.left.x })))).some((g) => g.roots.length > 1) ? FEED_DY : 0;
  if (feedDy) {
    rootExtraY += feedDy;
    base = layoutSystem(project, extraY, { frames: dewa, cableRefs, rootExtraY, iec: true, rootOrder, whole });
  }
  // A DEWA main board with no outgoing panels has no frame head to hold its earth pits: it
  // draws the standard-style detail in its own band, so the root bus drops by that band.
  if (dewa && base.roots.some((r) => r.terminal && hasEarthPits(r.board) && lvPitCount(r.board, planned) > 0)) {
    rootExtraY += EARTH_BAND_Y;
    base = layoutSystem(project, extraY, { frames: dewa, cableRefs, rootExtraY, iec: true, rootOrder, whole });
  }
  // Main boards standing side by side with a bus coupler between them are one LV panel, in one frame: right board → left.
  const joined = new Map<string, string>();
  for (const t of dewa ? project.ties ?? [] : []) {
    const at = base.roots.findIndex((r) => r.board.id === t.a || r.board.id === t.b), l = base.roots[at], r = base.roots[at + 1];
    if (l && r && [t.a, t.b].includes(r.board.id) && l.board.id !== r.board.id && l.frame && r.frame && l.busY === r.busY) joined.set(r.board.id, l.board.id);
  }
  // A standby transformer stands in a section of its own, right of the first section it feeds; all are one panel.
  const places = standbyPlaces(project, base.roots);
  for (const p of dewa ? places : []) {
    for (let i = base.roots.indexOf(p.left) + 1; i < base.roots.length; i++) {
      const l = base.roots[i - 1], r = base.roots[i];
      if (!p.s.boards.includes(r.board.id) || !l.frame || !r.frame || l.busY !== r.busY) break;
      joined.set(r.board.id, l.board.id);
    }
  }
  const jointIds = new Set([...[...joined].flat(), ...places.filter((p) => dewa && !p.right && p.left.frame).map((p) => p.left.board.id)]);
  const earthLead = new Map<string, number>();
  if (dewa) {
    for (const r of base.roots) {
      const pits = r.frame && !r.terminal && hasEarthPits(r.board) && !isInterlocked(r.board) ? lvPitCount(r.board, planned) : 0;
      if (pits > 0) earthLead.set(r.board.id, jointIds.has(r.board.id) ? jointShift(r) + jointPitLead(pits) : pitColumnLead(pits, instrumentsOutside(r)));
    }
  }
  // The authority supply's lines reach right of a root's incomer line further than a new panel's
  // one slot: the next root starts clear of them, and clear of a board symbol's incomer label and
  // text beside it (a root with no outgoing ways). Unless framed, the LV earth-pit detail stands
  // left of the incomer line, wider than the board box: the root starts that much later.
  const rootReach = new Map<string, number>();
  const rootLead = new Map(earthLead);
  for (const r of base.roots) {
    const b = r.board;
    const reach = Math.max(supplyReach(whole, b, dewa), transformerNote(whole, b) && !b.existing ? txLabelReach(whole, b) + 8 : 0, r.terminal ? boardSymbolReach(whole, b) + (dewa ? BOARD_FRAME_PAD : 0) : 0);
    if (reach > 0) rootReach.set(b.id, reach);
    const pits = hasEarthPits(b) ? lvPitCount(b, planned) : 0;
    if (pits > 0 && !(dewa && !r.terminal)) rootLead.set(b.id, earthDetailWidth(whole, b, pits, planned.get(`lv:${b.id}`)) + EARTH_DETAIL_GAP - 62);
    if (lvSide && onMvSide(b)) {
      const half = mvTagWidth(mvFeedText(whole, b)) / 2;
      rootReach.set(b.id, Math.max(rootReach.get(b.id) ?? 0, half + 8));
      rootLead.set(b.id, Math.max(rootLead.get(b.id) ?? 0, half - 48));
    }
  }
  // DEWA: a board with no outgoing ways under another board has a frame from BOARD_FRAME_IN left of its incomer to past
  // the text beside its symbol, wider than its one slot, so the frames beside it on its level keep clear of it. That
  // text is as drawn without results (a calculation never moves the drawing); the Level and room line counts when shown.
  const endFrames = new Map<string, { left: number; right: number }>();
  for (const n of dewa ? base.boards : []) {
    if (!n.terminal || n.boxed || base.roots.includes(n)) continue;
    const b = n.board, loc = showPlace ? boardLocation(whole, b) : '';
    const tags = [...(b.kind === 'UPS' ? [upsTag(whole, b).text] : []), ...(n.circuits.length ? circuitLines(whole, b, n.circuits) : [])];
    endFrames.set(b.id, { left: BOARD_FRAME_IN, right: BOARD_FRAME_PAD + endBoardReach(whole, b, tags, loc ? trunc(loc, 30) : undefined) });
  }
  // A bus coupler between two main boards stands between their frames: the board on its right starts that much later.
  for (const t of project.ties ?? []) {
    const ends = base.roots.filter((r) => r.board.id === t.a || r.board.id === t.b).sort((a, b) => a.x - b.x);
    if (ends.length !== 2) continue;
    const id = ends[1].board.id, lead = rootLead.get(id) ?? 0;
    // In one panel the coupler has a section of its own between the two boards' sections, wide enough for its label.
    rootLead.set(id, joined.has(id) ? Math.max(lead, tieWidth(t) + jointShift(ends[1])) : lead + TIE_ROOM);
  }
  // A standby transformer's section: its breakers' label, and its transformer's text clear of the ones beside it.
  const standbyRoom = new Map<string, { left: number; right: number }>();
  for (const p of places) {
    const half = standbyHalf(p.s), sb = standbyAsBoard(p.s), next = base.roots[base.roots.indexOf(p.left) + 1];
    const tag = (b: Board) => (lvSide ? mvTagWidth(mvFeedText(onMv, b)) / 2 + 8 : 0);
    const text = (b: Board) => Math.max(b.sourceKva ? txLabelReach(onMv, b) : 0, tag(b)) + 8;
    const left = Math.max(half, p.left.x + text(p.left.board) + Math.max(24, tag(sb)) - standbyFrom(p.left, rootReach));
    const nextEdge = next ? (next.frame ? next.frame.x1 - jointShift(next) : next.busX1) : 0;
    const right = Math.max(half, next ? text(sb) + Math.max(hasEarthPits(next.board) ? 70 : 24, tag(next.board)) - (next.x - nextEdge) : text(sb));
    standbyRoom.set(p.s.id, { left, right });
    if (next) {
      const id = next.board.id, lead = rootLead.get(id) ?? 0, room = left + right + jointShift(next);
      rootLead.set(id, p.right && joined.has(id) ? Math.max(lead, room) : lead + room);
    }
  }
  // Show (a part of the network): a bus coupler to a main board not drawn is a stub beside the busbar, on the side
  // that board stands on in the whole network, with room for its label.
  const tieStubs = withTieStubs || tiesToOf(project) ? outsideTies(project, whole, plan.order, tiesToOf(project)) : [];
  for (const t of tieStubs) {
    const r = base.roots.find((x) => x.board.id === t.boardId)!, room = TIE_STUB + Math.max(...t.text.map((x) => textWidth(x, 10)));
    if (t.dir < 0) rootLead.set(t.boardId, (rootLead.get(t.boardId) ?? 0) + room);
    else rootReach.set(t.boardId, Math.max(rootReach.get(t.boardId) ?? 0, (r.frame?.x2 ?? r.busX2) - r.x + room));
  }
  const final = () => layoutSystem(project, extraY, { frames: dewa, cableRefs, rootExtraY, iec: true, rootLeadX: rootLead, rootReachX: rootReach, endFrameX: endFrames, rootOrder, whole });
  let layout = rootLead.size || rootReach.size || endFrames.size ? final() : base;
  /** The standby transformers as laid out: at a fixed distance right of the section before them. */
  const placed = (): StandbyPlace[] => standbyPlaces(project, layout.roots).map((p) => {
    const room = standbyRoom.get(p.s.id)!, x = standbyFrom(p.left, rootReach) + room.left;
    return { ...p, x, edge: x + standbyHalf(p.s), room: x + room.right };
  });
  let mvRing: MvGeom | undefined;
  let mvSwb: MvSwitchboardGeom | undefined;
  if (ring) {
    // The transformer's neutral and body earth labels stand under it: the frame goes below them.
    const opts = { earth: layout.roots.some((r) => !!r.board.sourceKva && !r.board.upstreamId && hasEarthPits(r.board) && lvPitCount(r.board, planned) > 0) };
    const lead = mvLeads(onMv, plan, withStandbyRoots(layout.roots, placed()).map((r) => ({ id: r.board.id, x: r.x })), opts);
    if (lead.size) {
      for (const [id, v] of lead) {
        const own = standbyRoom.get(id);
        if (!own) { rootLead.set(id, (rootLead.get(id) ?? 0) + v); continue; }
        // More room before a standby transformer moves it and the boards after it.
        own.left += v;
        const next = layout.roots[layout.roots.findIndex((r) => r.board.id === places.find((p) => p.s.id === id)!.left.board.id) + 1];
        if (next) rootLead.set(next.board.id, (rootLead.get(next.board.id) ?? 0) + v);
      }
      layout = final();
    }
    mvRing = mvGeometry(onMv, plan, new Map(withStandbyRoots(layout.roots, placed()).filter((r) => onMvSide(r.board)).map((r) => [r.board.id, r.x])), opts);
    layout = { ...layout, width: Math.max(layout.width, mvRing.right + 36) };
  } else if (swbDy) {
    const mvRoots = layout.roots.filter((r) => onMvSide(r.board) && !!r.board.sourceKva);
    const hvGrid = whole.gridSources?.[0];
    const anchorX = Math.max(44, (mvRoots[0]?.x ?? layout.utilityX) - 24);
    mvSwb = mvSwitchboardGeom(whole, hvGrid, anchorX, 50 + swbDy, sourceLabels(hvGrid), mvBusFaults(whole, hvGrid));
    if (mvSwb) layout = { ...layout, width: Math.max(layout.width, mvSwb.right + 36) };
  }
  for (const t of tieStubs.filter((x) => x.dir > 0)) {
    const r = layout.roots.find((x) => x.board.id === t.boardId);
    if (r) layout = { ...layout, width: Math.max(layout.width, (r.frame?.x2 ?? r.busX2) + TIE_STUB + Math.max(...t.text.map((x) => textWidth(x, 10))) + 12) };
  }
  const standbys = placed();
  if (standbys.length) layout = { ...layout, width: Math.max(layout.width, ...standbys.map((p) => p.room + 24)) };
  return { layout, earthLead, joined, mvRing, mvSwb, swbDy, feedDy, tieStubs, standbys };
}

type RootNode = ReturnType<typeof layoutSystem>['roots'][number];
/** Where a standby transformer stands: after the first section it feeds (`left`), before the next one when that is
 * beside it (`right`); `others` are the sections drawn apart from it, or on another sheet. */
interface StandbyAt { s: StandbyTx; left: RootNode; right?: RootNode; others: string[] }
/** With its place: its line's x, and the right-hand end of its section (`edge`) and of its texts (`room`). */
export interface StandbyPlace extends StandbyAt { x: number; edge: number; room: number }
function standbyPlaces(project: Project, roots: RootNode[]): StandbyAt[] {
  return (project.standbyTxs ?? []).flatMap((s) => {
    const at = roots.findIndex((r) => s.boards.includes(r.board.id));
    if (at < 0) return [];
    const left = roots[at], next = roots[at + 1], right = next && s.boards.includes(next.board.id) ? next : undefined;
    return [{ s, left, ...(right ? { right } : {}), others: s.boards.filter((b) => b !== left.board.id && b !== right?.board.id) }];
  });
}
/** Where a standby transformer's section starts: the frame of the section before it, else past that board's texts. */
const standbyFrom = (n: RootNode, reach: Map<string, number>) => n.frame?.x2 ?? Math.max(n.busX2, n.x + (reach.get(n.board.id) ?? 0));
/** The main boards left to right with the standby transformers between them, as the MV side takes them. */
function withStandbyRoots(roots: RootNode[], places: (StandbyAt & { x: number })[]): { board: Board; x: number }[] {
  return places.length ? roots.flatMap((r) => [r, ...places.filter((p) => p.left === r).map((p) => ({ board: standbyAsBoard(p.s), x: p.x }))]) : roots;
}
const standbyLabel = (s: StandbyTx) => `${s.id} · ${s.boards.length > 1 ? `${s.boards.length} × ` : ''}${s.ratingA} A`;
const STANDBY_STATE = 'N/O, interlocked';
/** Half a standby transformer's section: its label, or its load when it has taken over. */
const standbyHalf = (s: StandbyTx) => Math.ceil(Math.max(textWidth(standbyLabel(s), 12, true), textWidth(`CLOSED · ${s.ratingA} A (100%)`, 11, true), textWidth(STANDBY_STATE, 11), s.boards.length > 1 ? textWidth(`also to ${s.boards.slice(1).join(', ')}`, 10) : 0, 84) / 2 + 8);
/** Its breakers to the sections on both sides stand this far from its line. */
const STANDBY_ARM = 28;

/** A bus coupler from a drawn main board to one not drawn (Show): the drawn board, the side the other stands on in the
 * whole network (by the main boards' order), and the stub's label, "to MDB-1" and the other's transformer. */
export interface TieStub { tie: NonNullable<Project['ties']>[number]; boardId: string; dir: -1 | 1; text: string[] }
/** Busbar end to the coupler's far side, then the stub and the gap before its label. */
const TIE_STUB = 64;
/** Room added between two main boards for the bus coupler joining them, its symbol and label. */
const TIE_ROOM = 32;
const tieLabel = (t: BusTie) => `${t.id} · ${t.ratingA} A ${tiePoles(t)}`;
/** Under a normally open coupler: its interlock on two lines, so the coupler's section keeps to the width of its label. */
const tieLock = (whole: Project, t: BusTie) => interlockOfTie(whole, t.id) && interlockText(interlockOfTie(whole, t.id)!).split(/(?<=:) /);
/** Room for a coupler's texts inside a joined panel: its label, or its load when closed by an outage. */
const tieWidth = (t: BusTie) => Math.ceil(Math.max(textWidth('INTERLOCK A:', 10), textWidth(tieLabel(t), 12, true), textWidth(`CLOSED · ${t.ratingA} A (100%)`, 11, true)) + 16);
/** A joined panel's section takes in its board's instruments that stand left of the busbar. */
const jointShift = (n: Parameters<typeof instrumentsOutside>[0]) => (instrumentsOutside(n) ? INSTRUMENTS_OUT : 0);
export function outsideTies(project: Project, whole: Project, order: string[], sheetOf?: Record<string, string>): TieStub[] {
  const drawn = new Set(project.boards.filter((b) => !b.upstreamId).map((b) => b.id));
  const at = new Map(order.map((id, i) => [id, i]));
  const out: TieStub[] = [];
  for (const tie of whole.ties ?? []) {
    const [here, other] = drawn.has(tie.a) && !drawn.has(tie.b) ? [tie.a, tie.b] : drawn.has(tie.b) && !drawn.has(tie.a) ? [tie.b, tie.a] : [];
    if (!here || !other || !whole.boards.some((b) => b.id === other)) continue;
    const tag = txName(whole, other);
    out.push({ tie, boardId: here, dir: (at.get(other) ?? Infinity) < (at.get(here) ?? 0) ? -1 : 1, text: sheetOf ? couplerLines(whole, tie, other, sheetOf[other]) : [`${tie.id} to ${other}`, ...(tag ? [`(${tag})`] : [])] });
  }
  return out;
}

/** The part of the network drawn (Show), as the chip names it; see mvShow.ts. */
export interface ShownPart {
  key: string;
  name: string;
  detail?: string;
  counts: string;
  /** The MV overview: the MV side only, each main board drawn as its name. */
  overview?: boolean;
  /** The previous / next part of the same kind (◀ ▶), with its name for the tooltip. */
  prev?: { name: string; go: () => void };
  next?: { name: string; go: () => void };
  onShowAll: () => void;
}

/** Room between a transformer and its main board for the substation frame's bottom line: the DEWA style's frame
 * heads reach higher, and a framed changeover's LV earth pits stand above its frame. */
const mvFrameRoom = (project: Project, dewa: boolean) =>
  (dewa ? 56 : 40) + (dewa && project.boards.some((b) => !b.upstreamId && isInterlocked(b) && hasEarthPits(b)) ? 82 : 0);

/** A UPS board's tag: its rating and how loaded it is by its board's demand. */
const upsTag = (project: Project, b: Board) => {
  const pct = upsLoadingPct(project, b);
  return { text: `UPS ${b.upsKva ?? '—'} kVA${pct !== undefined ? ` · ${fmtFixed(pct, 0)}%` : ''}`, pct };
};
/** A board's final circuits as the SLD sums them up: how many (and its spares) with their demand, then the demand per phase. */
const circuitLines = (project: Project, b: Board, circuits: Feeder[]): [string, string] => {
  const kw = circuits.reduce((sum, f) => sum + normalKw(f), 0);
  const ph = boardPhaseKw({ ...project, feeders: circuits }, b.id);
  return [`${circuits.length} circuits${dbSpareText(b)} · ${fmtFixed(kw, 1)} kW`, `R ${fmtFixed(ph.R, 1)} · Y ${fmtFixed(ph.Y, 1)} · B ${fmtFixed(ph.B, 1)} kW`];
};
/** How far right of its incomer line the labels of a board with no outgoing ways reach: its incomer device, or the name,
 * tags and Level and room line beside its symbol. In DEWA style its frame runs BOARD_FRAME_PAD past them. */
const endBoardReach = (project: Project, b: Board, tags: string[], place?: string) => Math.max(incomerReach(project, b),
  BOARD_SYM / 2 + 8 + Math.max(textWidth(trunc(b.id, 14), 12, true), textWidth('NO OUTGOING WAYS', 10.5), ...(place ? [textWidth(place, 10.5)] : []), ...tags.map((t) => textWidth(t, 10.5, true))));

/** Gap between an unframed LV earth-pit detail and the incomer line on its right. */
const EARTH_DETAIL_GAP = 10;
/** The electrode note of an unframed LV earth-pit detail, on two lines so the detail stays narrow. */
const electrodeNote = (el: number) => [`MIN. ${el} m ELECTRODE WITH`, 'INSPECTION PIT AND COVER'];
/** An unframed detail's test link: this far left of the incomer line, clear of the voltage label. */
const EARTH_TL_IN = 50;
/** An unframed detail's last pit stands this far left of the incomer line: clear of the test link,
 * and outside the dashed frame of a DEWA board with no outgoing ways (which holds the MET). */
const EARTH_PITS_IN = 112;
/** An unframed detail's MET bar: from and to this far left of the incomer line. Short, under the conductor from its test
 * link, so it stands clear of the incomer and does not read as a busbar cut off at the breaker. */
const MET_FROM = 58, MET_TO = 30;
/** An unframed detail's dashed earth-pit location frame: this far either side of the outer pits,
 * clear of their earth symbols and spacing label, and left of the MET label. */
const PIT_ZONE_PAD = 11;
/** Width of an unframed LV earth-pit detail: its longest line, at least the board box's 124, and
 * room for its pits (24 apart) left of the test link. Narrow, so it stands by its own incomer
 * and not by the transformer on its left. */
const earthDetailWidth = (project: Project, b: Board, pits: number, lvIds?: string[]) => {
  const el = b.earthing?.electrodeM ?? project.earthingPlan?.electrodeM ?? 3;
  const ids = lvIds?.length === pits ? ` · ${lvIds.join(', ')}` : '';
  return Math.ceil(Math.max(124, textWidth(`LV EARTH PITS (${pits} NO.)${ids}`, 8, true), textWidth(`1C ${earthConductorOf(project, b)}mm² CU/PVC`, 7.5),
    ...electrodeNote(el).map((t) => textWidth(t, 7.5)), (pits - 1) * 24 + EARTH_PITS_IN + 4));
};
/** Lift of the root bus that gives an unframed main board's LV earth-pit detail its own band. */
const EARTH_BAND_Y = 140;
/** A framed panel's bottom line: this far under its busbar. */
const PANEL_FOOT = 47;
/** Top of a framed panel (DEWA style): the name box band above the incomer. */
const frameTopOf = (b: Board, busY: number, rows = 4) => busY - (protectionOf(b) ? 92 : 84) - 12 - 62 - Math.max(0, rows - 4) * 11;
/** Wraps text to lines of at most `max` characters at spaces; the last line is cut with "…". */
const wrapText = (text: string, max: number, lines: number): string[] => {
  const out: string[] = [];
  let rest = text.trim();
  while (rest && out.length < lines - 1 && rest.length > max) {
    const cut = rest.lastIndexOf(' ', max);
    if (cut <= 0) break;
    out.push(rest.slice(0, cut)); rest = rest.slice(cut + 1).trim();
  }
  if (rest) out.push(rest.length > max ? `${rest.slice(0, max - 1)}…` : rest);
  return out;
};
const m2s = (ids?: string[]) => (ids?.length ? ids.join(', ') : undefined);

/** A starter box's centre below its way's busbar: under the breaker (which ends at 34), so its link meets the cable
 * there, its top clear of the previous way's breaker text (baseline at 26) and its foot clear of the frame (at 47). */
export const STARTER_DY = 36.5;

/** Screen pixels per drawing unit at which the SLD's text shows at its drawn size (10–11 px). */
export const READABLE_PX_PER_UNIT = 1;

/**
 * Where the design canvas opens: the whole drawing when its text is readable fitted;
 * otherwise the full width if that is readable, else text at its drawn size,
 * from the top of the drawing and centred on the main board (`cx`).
 */
export function openingView(w: number, h: number, boxW: number, boxH: number, cx = w / 2): ViewBox {
  const full = { x: 0, y: 0, w, h };
  if (!(boxW > 0 && boxH > 0 && w > 0 && h > 0) || Math.min(boxW / w, boxH / h) >= READABLE_PX_PER_UNIT) return full;
  const s = Math.max(READABLE_PX_PER_UNIT, boxW / w);
  const vw = boxW / s, vh = boxH / s;
  return { x: Math.min(Math.max(cx - vw / 2, 0), Math.max(w - vw, 0)), y: 0, w: vw, h: vh };
}

/**
 * How the design canvas draws. On screen: what is in view, detail by zoom, and no symbol legend (the design canvas
 * is not published; the legend is on the drawing sheets). The Export dialog copies the live drawing, so while it is
 * open the canvas draws everything, as a drawing.
 */
export const canvasDrawing = (exporting: boolean) => ({ cull: !exporting, lod: !exporting, hideLegend: !exporting });

/** The smallest margin (drawing units) the drawing keeps around the view, so a label from just outside never leaves a gap. */
const VIEW_MARGIN = 400;
/** Drawn width for a view of this width: the view, half a view each side, and a margin. */
const drawnSpan = (w: number) => w * 1.5 + VIEW_MARGIN + Math.max(w * 0.5, VIEW_MARGIN);
/** How long after the last zoom or pan step the drawing lets go of what is far out of view. */
const SETTLE_MS = 250;

/** The zoom chip on its own: it follows every zoom step, which the drawing does not draw again for. */
function ViewZoomChip({ view, W, subscribe, onFit }: { view: RefObject<ViewBox>; W: number; subscribe: (changed: () => void) => () => void; onFit: () => void }) {
  const read = () => (W / view.current!.w) * 100;
  return <ZoomChip pct={useSyncExternalStore(subscribe, read, read)} onFit={onFit} />;
}

/** A DB's spares and spaces for its summary on the SLD, e.g. " + 2 spare, 1 space". */
const dbSpareText = (b: Board): string => {
  const ways = dbSpares(b);
  const sp = ways.filter((w) => w.kind === 'spare').length, gap = ways.length - sp;
  return ways.length ? ` + ${[sp ? `${sp} spare` : '', gap ? `${gap} space` : ''].filter(Boolean).join(', ')}` : '';
};
/** Letters of a way's name under its symbol: a long one is squeezed into the way's slot, a longer one is cut. */
const NAME_CHARS = 26;
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Nominal width of the board symbol a board with no outgoing ways is drawn as (it is 43.75 wide). */
const BOARD_SYM = 50 * SYM_SCALE.load;
/** DEWA style, its dashed panel frame: from this far left of the incomer line (room for the MET),
 * and this far past its text on the right and below. */
const BOARD_FRAME_IN = 86, BOARD_FRAME_PAD = 8;
/** How far right of its incomer line a board symbol's labels reach: the incomer device, or the
 * name and the tags beside the symbol (allowing for a three-figure phase-load line). */
const boardSymbolReach = (project: Project, b: Board) => Math.max(incomerReach(project, b),
  BOARD_SYM / 2 + 8 + Math.max(textWidth(trunc(b.id, 14), 12, true), textWidth('R 000.0 · Y 000.0 · B 000.0 kW', 10.5, true)));
/** Scale of a tap-off unit hanging from a level busbar trunking. */
const TAP_S = 1.2;
/** A board with no outgoing ways: the incomer ends on the board's symbol (its pattern tells the kind),
 * with the name and kind on its right. The symbol's body centre is 16 units under `top`, the incomer's end. */
function BoardSymbol({ project, board: b, x, top, status, sel, place, tint }: { project: Project; board: Board; x: number; top: number; /** None: no status dot. */ status?: string; sel: boolean; place?: string; tint?: string }) {
  const h = BOARD_SYM / 2;
  const kind = b.kind ?? (b.upstreamId ? 'DB' : 'MDB');
  const s = SYM_SCALE.load;
  return (
    <g className="board-sym">
      <line x1={x} y1={top} x2={x} y2={top + (16 - BOARD_HALF_H) * s} className={tint ? 'ln screen-c' : 'ln'} style={tint ? { stroke: tint } : undefined} />
      <Sym id={boardSymbolOf(project, b)} x={x} y={top + 16 * s} s={s} existing={!!b.existing} tint={tint} />
      {sel && <rect x={x - 25 * s} y={top + 3.5 * s} width={50 * s} height={25 * s} style={{ fill: 'none', stroke: 'var(--acc)', strokeWidth: 2 }} />}
      <text className="b lod-name" x={x + h + 8} y={top + 16}>{trunc(b.id, 14)}</text>
      {status && <circle className="status-dot" cx={x + h + 8 + textWidth(trunc(b.id, 14), 12, true) + 7} cy={top + 12} r="3" style={{ fill: `var(--${status})` }} />}
      <text className="m" x={x + h + 8} y={top + 30}>{`${kind}${b.existing ? ' · EXISTING' : ''}`}</text>
      {place && <text className="m" x={x + h + 8} y={top + 44}>{place}</text>}
    </g>
  );
}

/** Whole-network single line diagram: utility → transformer → main board →
 * sub-boards → loads. Wheel to zoom, drag to pan; click a board or a load to
 * select it, double-click to edit it. Optional result labels (current,
 * voltage, voltage drop, fault level, power factor, loading) are printed
 * next to each board and feeder. */
/** A device still to be chosen (a breaker or isolator left blank when a study was turned into a full project, or a suggested one not
 * accepted yet): a small "?" left of its symbol, which is always drawn. */
function TodoMark({ x, y, todo }: { x: number; y: number; todo: SwitchgearTodo }) {
  return (
    <g className="todo-device" data-todo-device={todo.part === 'incomer' ? `i:${todo.boardId}` : `o:${todo.feederId}`}>
      <title>{`${todo.item}: ${todo.needs}${todo.suggested ? ' (suggested, check)' : ''}`}</title>
      <rect x={x - 27} y={y} width="11" height="12" rx="2" className="ln" style={{ fill: 'none', stroke: 'var(--warn)', strokeWidth: 1 }} />
      <text x={x - 21.5} y={y + 9.5} textAnchor="middle" style={{ fontSize: 9, fontWeight: 700, fill: 'var(--warn)' }}>?</text>
    </g>
  );
}

export default function SystemDiagram({
  project: projectIn,
  calcProject,
  wholeProject,
  stale = false,
  results,
  selectedFeederId: feederPicked,
  selectedBoardId: boardPicked,
  onSelectFeeder,
  onSelectBoard,
  onSelectNone,
  tool = 'select',
  annotations,
  layers: layersIn,
  selectedFaultId,
  cableRefs: cableRefsProp,
  hideLegend = false,
  lod = false,
  outlines,
  clouds,
  anchors,
  onOutline,
  onMoveToSheet,
  focus: focusIn,
  onFixFeeder,
  arrows,
  fromSheet,
  drawnOn,
  cull = false,
  onEditFeeder,
  onEditBoard,
  onEditRmu,
  onOpenSchedule,
  onConvertSpare,
  onDropItem,
  onMoveItem,
  onPatchFeeder,
  colorBy = 'none',
  scenario,
  chain,
  fit,
  onEditTie,
  onEditStandby,
  resizable = false,
  fullScreen = false,
  onToggleFullScreen,
  onDrawing,
  menuFor,
  onMenu,
  onStatus,
  screenMarks = false,
  shown,
  lvSide = false,
  onOpenMv,
  onOpenLv,
  study,
  voltageDrop: vdView,
  motorStarting: msView,
  ghostIds
}: {
  project: Project;
  /** The project the results were calculated for (the last run). */
  calcProject?: Project;
  /** The whole project when `project` is part of it (a sheet, a study's scope): the 11 kV ring, the RMUs' other
   * tee-offs and the transformer numbers come from it. */
  wholeProject?: Project;
  /** The Short circuit tab: only what a fault study needs is drawn (no breakers, isolators, meters, ratings or instruments). */
  study?: 'shortCircuit' | 'voltageDrop' | 'motorStarting';
  /** The Voltage drop tab: the figures it draws (cable ΔU, ΔU at each busbar, the worst final circuit stubs) and which of its two layers are on. */
  voltageDrop?: { fig: VdFigures; du: boolean; worst: boolean };
  /** The Motor starting tab: the figures it draws (the dip at each busbar and at each motor's terminals when it starts), the source the motors start on and whether the dip layer is on. */
  motorStarting?: { fig: MotorStartFigures; on: StartOn; dip: boolean };
  /** Results out of date: labels, dots and colours are shown faded. */
  stale?: boolean;
  results: FeederResult[];
  selectedFeederId: string | null;
  selectedBoardId: string | null;
  onSelectFeeder: (id: string) => void;
  onSelectBoard: (id: string) => void;
  /** A plain click on the empty drawing: nothing is picked (the right-hand panel shows the equipment library). */
  onSelectNone?: () => void;
  /** 'pan': dragging and clicking never select anything. */
  tool?: 'select' | 'pan';
  annotations?: Annotations;
  layers?: ResultLayers;
  /** The fault mark picked in the fault table of a short circuit study (it gets the selection ring). */
  selectedFaultId?: string | null;
  /** Cable text as a reference number (legend: CABLE SCHEDULE) and the size only. */
  cableRefs?: boolean;
  /** Leave the symbol legend out (drawing sheets put it in their legend column). */
  hideLegend?: boolean;
  /** Level of detail by zoom (the interactive canvas only): zoomed out, only panel and load names, larger;
   * part-way, no cable, result or accessory text. Off for anything exported — exports copy the live styles. */
  lod?: boolean;
  /** Sheet outlines on the design canvas: which panels go on which sheet. */
  outlines?: { id: string; label: string; boards: string[]; color: string }[];
  /** Revision clouds around panels or circuits (drawing sheets). */
  clouds?: { boards: string[]; feeders?: string[]; rev: string }[];
  /** Invisible panel and circuit outlines (data-anchor) so drawing sheets can hit-test what a drag points at. */
  anchors?: boolean;
  onOutline?: (sheetId: string) => void;
  /** A panel dragged into another sheet's outline. */
  onMoveToSheet?: (boardId: string, sheetId: string) => void;
  /** Centre the view on this panel or circuit (n changes on every request). */
  focus?: { kind: 'board' | 'feeder'; id: string; n: number };
  /** Fit the whole drawing: each new number does it once (the SLD ribbon's Fit). */
  fit?: number;
  /** Apply a quick fix from a circuit's hover card. */
  onFixFeeder?: (id: string, patch: Partial<Feeder>, label: string) => void;
  /** Callouts with leader arrows (drawing sheets). */
  arrows?: { target: string; text: string; dir: 'ne' | 'nw' | 'se' | 'sw'; len?: number }[];
  /** Drawing sheets: the sheet number of the board feeding each panel drawn from another sheet. */
  fromSheet?: Record<string, string>;
  /** The MV overview sheet: the sheet each main board is drawn on, printed under its name. */
  drawnOn?: Record<string, string>;
  /** Draw only the boards and circuits in view (plus a margin) — for the interactive SLD on large
   * projects. Exports and sheets leave it off so everything is drawn. */
  cull?: boolean;
  onEditFeeder?: (id: string) => void;
  onEditBoard?: (id: string) => void;
  onEditRmu?: (name: string) => void;
  /** Opens a DB's load schedule (double-click on the DB's circuit summary). */
  onOpenSchedule?: (boardId: string) => void;
  /** Converts a panel's spare / space symbol to an active outgoing circuit. */
  onConvertSpare?: (boardId: string, wayId: string) => void;
  /** Drag and drop from the equipment library; the diagram only reports
   * where an item was dropped. */
  onDropItem?: (item: PaletteItem, target: DropTarget) => void;
  /** A load or board picked up on the diagram and dropped on a target. */
  onMoveItem?: (item: MoveItem, target: DropTarget) => void;
  /** Quick edit of a feeder's cable from its label. */
  onPatchFeeder?: (feederId: string, patch: Partial<Feeder>) => void;
  /** Colour cables and busbars by a result. */
  colorBy?: ColorBy;
  /** Generator mode: the network as it runs on the standby generators.
   * Everything else is drawn dimmed; results must be for this network. */
  scenario?: { project: Project; energized: Set<string>; generators: GeneratorRun[]; outage?: OutageScenario['outage'] };
  /** Click on a bus tie. */
  onEditTie?: (id: string) => void;
  /** Click on a standby transformer: change or remove it. */
  onEditStandby?: (id: string) => void;
  /** Breakers in the selected feeder's discrimination chain, by status. */
  chain?: Map<string, Status>;
  /** Drag handle at the bottom edge to change the height (remembered). */
  resizable?: boolean;
  fullScreen?: boolean;
  onToggleFullScreen?: () => void;
  /** Change the drawing settings (symbol style, legend): shows their buttons. */
  onDrawing?: (patch: Partial<DrawingInfo>) => void;
  /** The right-click menus (sldMenu.ts): what to show for a target, and a picked row. Without them, no menu. */
  menuFor?: (t: SldTarget, view: { grid: GridStyle; detail: 'auto' | 'all'; branch?: string }) => ReturnType<typeof sldMenu>;
  onMenu?: (t: SldTarget, action: string, value?: string) => void;
  /** The status line: the Move tool's hint and its cancel. */
  onStatus?: (text: string) => void;
  /** Marks shown on screen only (off while exporting): the "len?" mark on an incomer moved to another source (its cable
   * length is still to be checked) and the Show this branch only view. */
  screenMarks?: boolean;
  /** Show (SLD ribbon → View → Show): the part drawn, named on a chip at the drawing's top left. The page passes that
   * part as `project` and the whole project as `wholeProject`; a bus coupler to a main board not drawn becomes a stub. */
  shown?: ShownPart;
  /** The LV tab of a project with an MV side: no ring or MV switchboard; a tag over each transformer names what feeds it. */
  lvSide?: boolean;
  /** Click a feed tag: open the MV tab at what feeds this main board. */
  onOpenMv?: (boardId: string) => void;
  /** The MV tab: double-click a main board to open it on the LV tab. */
  onOpenLv?: (boardId: string) => void;
  /** Preview-only board and feeder ids (shown faded and non-interactive before creation). */
  ghostIds?: string[];
}) {
  // Without the incomer details that are switched off (drawing or board).
  const each = useMemo(() => drawnIncomers(projectIn), [projectIn]);
  // Equal DBs of one villa or flat type are one symbol; the study tabs keep every DB, as each has values of its own.
  const failing = results.filter((r) => r.status === 'bad').map((r) => r.feeder.id).join('\n');
  const project = useMemo(() => (study ? each : groupEqualDbs(each, wholeProject ?? each, () => new Set(failing.split('\n')))), [each, study, wholeProject, failing]);
  const dbGroups = (project as DrawnProject).dbGroups;
  /** The incomer or board drawn for one behind a group's symbol. */
  const shownFor = useMemo(() => drawnFor(project), [project]);
  const groupOf = (f: Feeder) => (f.feedsBoardId ? dbGroups?.[f.feedsBoardId] : undefined);
  const selectedFeederId = feederPicked && shownFor(feederPicked), selectedBoardId = boardPicked && shownFor(boardPicked);
  const focus = useMemo(() => focusIn && { ...focusIn, id: shownFor(focusIn.id) }, [focusIn, shownFor]);
  const ghostSet = useMemo(() => (ghostIds?.length ? new Set(ghostIds) : undefined), [ghostIds]);
  const ghostBoardCount = useMemo(
    () => (ghostSet ? project.boards.filter((b) => ghostSet.has(b.id)).length : 0),
    [ghostSet, project.boards],
  );
  // The Short circuit tab draws what a fault study needs: no currents, voltages, ΔV, PF or loading, whatever layers are on;
  // no earth pits, load demand (TCL, MD, kW of a load), location or sizing status dots. Nothing is taken out of the project.
  const scTab = study === 'shortCircuit';
  const layers = scTab && layersIn ? { ...layersIn, current: false, voltage: false, vd: false, pf: false, loading: false, location: false } : layersIn;
  /** The "len?" mark of an incomer moved to another source (screen only, the Panels tree's mark): one more row under
   * the way's result values, where it has room (after the cable text it ran into the next way). */
  const lenMark = (x: number, y: number, centred: boolean) => {
    const w = textWidth('len?', 10, true) + 6, x0 = centred ? x - w / 2 : x;
    return (
      <g className="len-check">
        <title>Moved to another source — check the incomer cable length</title>
        <rect x={x0} y={y - 10} width={w} height={13} rx="4" />
        <text x={x0 + 3} y={y}>len?</text>
      </g>
    );
  };
  const feederTags = (id: string): Tag[] => {
    // Earth fault loop colouring: Zs against its limit on every feeder.
    const f = dbGroups && project.feeders.find((x) => x.id === id), ids = (f && groupOf(f)?.feeders) || [id];
    const e = ids.map((x) => earthing?.get(x)).reduce((m, x) => (x && (!m || x.zsOhm / x.maxZsOhm > m.zsOhm / m.maxZsOhm) ? x : m), undefined);
    const earthTag: Tag[] = e && !scTab ? [{ text: `Zs ${fmtFixed(e.zsOhm, 2)} / ${fmtFixed(e.maxZsOhm, 2)} Ω`, cls: e.status }] : [];
    const a = annotations && worstOfFeeders(ids.map((x) => annotations.feeders[x]));
    if (!a || !layers) return earthTag;
    const t: (Tag | false)[] = [
      layers.current && a.currentA !== undefined && { text: `${fmtFixed(a.currentA, 0)} A`, cls: 'r-cur' },
      layers.vd && a.vdTotalPct !== undefined && { text: `ΔV ${fmtFixed(a.vdTotalPct, 2)}%`, cls: a.vdStatus ?? '' },
      layers.fault && a.faultKA !== undefined && { text: `Ik ${a.faultKA.toFixed(1)} kA`, cls: 'r-fault' },
      layers.fault && icuShort(id),
      layers.pf && a.pf !== undefined && { text: `PF ${a.pf.toFixed(2)}`, cls: 'r-pf' },
      layers.loading && a.loadingPct !== undefined && { text: `${fmtFixed(a.loadingPct, 0)}% of In`, cls: a.loadingStatus ?? '' }
    ];
    return [...t.filter((x): x is Tag => !!x), ...earthTag];
  };
  const sc = !!study; // the Short circuit and Voltage drop tabs: no switching devices or ratings
  const vd = study === 'voltageDrop'; // the Voltage drop tab: no fault marks either
  const ms = study === 'motorStarting'; // the Motor starting tab: nor does it draw fault marks
  const faultPoints = vd || ms ? undefined : project.faultPoints;
  // Voltage drop tab labels. The status of a total against the limit: over it fails, within 15 % of it is to check.
  const vdCls = (pct: number, limit: number) => (!Number.isFinite(pct) || pct > limit ? 'bad' : pct > limit * 0.85 ? 'warn' : 'ok');
  const vdRowOf = (id: string): VdRow | undefined => vdView?.fig.rows[id];
  /** Under a cable: the design current and the cable's own drop. */
  const vdOwn = (r: VdRow) => `Ib ${fmtFixed(r.ib, 0)} A · ${fmtFixed(r.vdPct, 2)} %`;
  /** At a busbar: the drop from the transformer's LV terminals, then the board's worst final circuit and its total against the limit. */
  const vdBoardLines = (boardId: string): Tag[] => {
    if (!vdView) return [];
    const fig = vdView.fig, w = fig.worst[boardId], total = fig.boardPct[boardId];
    return [
      ...(vdView.du && total !== undefined ? [{ text: `ΔU ${fmtFixed(total, 2)} %`, cls: vdCls(total, fig.limitPct) }] : []),
      ...(vdView.worst && w ? [
        { text: `${w.feeder.id} worst final · ${w.feeder.cableCsaMm2} mm² · ${w.feeder.lengthM} m · ${fmtFixed(w.ib, 0)} A · ${fmtFixed(w.vdPct, 2)} %`, cls: 'm' },
        ...(w.totalPct > w.limitPct ? [{ text: `Total ${fmtFixed(w.totalPct, 2)} % > ${+w.limitPct.toFixed(2)} % ✕`, cls: 'bad' }] : [{ text: `Total ${fmtFixed(w.totalPct, 2)} %`, cls: vdCls(w.totalPct, w.limitPct) }])
      ] : [])
    ];
  };
  // Motor starting tab labels: a dip against its limit is over it: fails, within 15 % of it: to check.
  const msCls = (pct: number, limit: number) => (pct > limit ? 'bad' : pct > limit * 0.85 ? 'warn' : 'ok');
  /** At a busbar: the largest dip while a motor starts (what the other loads on it see), and the limit. */
  const msBoardLines = (boardId: string): Tag[] => {
    const at = msView?.dip ? msView.fig.busbar[msView.on][boardId] : undefined;
    if (!msView || !at) return [];
    const limit = msView.fig.limits.busbarPct;
    return [{ text: `Dip ${fmtFixed(at.dipPct, 1)} % when ${at.motorId} starts`, cls: msCls(at.dipPct, limit) }, { text: `${at.dipPct > limit ? '>' : '≤'} ${+limit.toFixed(1)} % ${at.dipPct > limit ? '✕' : '✓'}`, cls: at.dipPct > limit ? 'bad' : 'm' }];
  };
  /** Under a motor: its start current and the dip at its terminals while it starts, against the limit. */
  const msMotorLines = (f: Feeder): Tag[] => {
    const row = msView?.fig.byFeeder[f.id]?.find((r) => r.on === msView.on);
    if (!msView || !row) return [];
    return [
      { text: `Ist ${fmtFixed(row.startA, 0)} A · ${+row.multiple.toFixed(2)} × Ir`, cls: 'm' },
      ...(msView.dip ? [{ text: `Dip ${fmtFixed(row.terminalDipPct, 1)} % ${row.terminalDipPct > row.terminalLimitPct ? '>' : '≤'} ${+row.terminalLimitPct.toFixed(1)} % ${row.terminalDipPct > row.terminalLimitPct ? '✕' : '✓'}`, cls: msCls(row.terminalDipPct, row.terminalLimitPct) }] : [])
    ];
  };
  // Devices still to be chosen after a study was turned into a full project: a dashed "?" in place of the symbol.
  const todoOf = useMemo(() => new Map<string, SwitchgearTodo>(sc ? [] : switchgearTodos(project).map((t) => [t.part === 'incomer' ? `i:${t.boardId}` : `o:${t.feederId}`, t])), [project, sc]);
  // Breaking capacity below the fault level at the board the breaker is on.
  const icuShort = (id: string): Tag | false => {
    const f = project.feeders.find((x) => x.id === id);
    const ik = f && annotations?.boards[f.boardId]?.faultKA;
    return !sc && !!f && ik !== undefined && f.breakerIcuKa > 0 && f.breakerIcuKa < ik && !sourceAssumed(whole, f.boardId) && { text: `✕ Icu ${f.breakerIcuKa} < Ik ${ik.toFixed(1)} kA`, cls: 'bad' };
  };
  const boardTags = (id: string): Tag[] => {
    const a = annotations?.boards[id];
    if (!a || !layers) return [];
    const t: (Tag | false)[] = [
      layers.voltage && a.voltageV !== undefined && { text: `${a.voltageV.toFixed(0)} V · ${a.voltagePct!.toFixed(1)}%`, cls: a.voltageStatus ?? '' },
      layers.fault && a.faultKA !== undefined && { text: `Ik″ ${a.faultKA.toFixed(1)} kA`, cls: 'r-fault' },
      layers.fault && a.ipKA !== undefined && { text: `ip ${a.ipKA.toFixed(1)} kA`, cls: 'r-fault' },
      layers.pf && a.pf !== undefined && { text: `PF ${a.pf.toFixed(2)}`, cls: 'r-pf' }
    ];
    return t.filter((x): x is Tag => !!x);
  };
  const edit = (fn?: (id: string) => void, id?: string) => () => {
    if (tool !== 'pan' && fn && id && !ghostSet?.has(id)) fn(id);
  };
  // Cable text as reference numbers: on the drawing sheets when chosen there, on screen with Always numbers.
  const cableRefs = cableRefsProp ?? project.drawing?.cableLabels === 'ref';
  // Standard style: room under a root's transformer for the LV earth-pit detail, which the
  // DEWA head (DEWA_EXTRA_Y and the frame) already has.
  // The Short circuit tab: the boards laid out and drawn as if they had no earth pits.
  const pitsProject = useMemo(() => (scTab ? withoutPits(project) : project), [project, scTab]);
  // Earth pit IDs (E1, E2 …) from the earthing plan, so the SLD and the earthing sheet agree.
  const whole = wholeProject ?? each;
  const earthPits = useMemo(() => plannedEarthPits(whole), [whole]);
  // A short circuit study prints each fault mark's Ik″ beside its flag, with the fault layer.
  const faultIk = useMemo(() => {
    if (vd || ms || (whole.purpose !== 'shortCircuit' && !sc) || !layers?.fault || !whole.faultPoints?.length) return undefined;
    return Object.fromEntries(faultPointResults(whole).filter((r) => !r.problem).map((r) => [r.point.id, r.ikKa]));
  }, [whole, sc, vd, ms, layers?.fault]);
  const stubTies = !!shown && !shown.overview;
  const { layout, earthLead, joined, mvRing, mvSwb, swbDy, feedDy, tieStubs, standbys } = useMemo(() => sldLayout(pitsProject, true, cableRefs, 0, earthPits, !!layers?.location, whole, stubTies, lvSide), [lvSide, pitsProject, cableRefs, earthPits, layers?.location, whole, stubTies]);
  const feedGroups = useMemo(() => (lvSide ? mvFeedGroups(whole, withStandbyRoots(layout.roots, standbys)) : []), [lvSide, whole, layout, standbys]);
  const sharedFeed = useMemo(() => new Set(feedGroups.filter((g) => g.roots.length > 1).flatMap((g) => g.roots.map((r) => r.board.id))), [feedGroups]);
  /** A bus coupler between two drawn main boards: the busbar ends it joins and its symbol's centre. */
  const tieAt = (t: NonNullable<Project['ties']>[number]) => {
    const a = layout.roots.find((r) => r.board.id === t.a);
    const b = layout.roots.find((r) => r.board.id === t.b);
    if (!a || !b) return undefined;
    const [left, right] = a.x < b.x ? [a, b] : [b, a];
    const x1 = left.busX2, x2 = right.busX1, inPanel = joined.get(right.board.id) === left.board.id;
    // In one panel: in the middle of its own section. Else clear of the right board's earth pits outside its frame (DEWA style).
    const mx = inPanel ? (left.frame!.x2 + right.frame!.x1 - jointShift(right)) / 2
      : (x1 + x2 - (earthLead.has(right.board.id) ? earthLead.get(right.board.id)! + 7 : 0)) / 2;
    return { left, y: left.busY, x1, x2, mx, inPanel };
  };
  // Where the label of a coupler on a board's right begins: the board's busbar rating ends before it. In one panel it stands under the busbar.
  const tieLabelX = new Map((project.ties ?? []).flatMap((t) => { const p = tieAt(t); return p && !p.inPanel ? [[p.left.board.id, p.mx - textWidth(tieLabel(t), 12, true) / 2] as const] : []; }));
  // The ring arrangement (and MV switchboard, when drawn) draws the transformers and every main board's supply rows this much lower.
  const mvDy = (mvRing ? MV_DY : 0) + swbDy + feedDy;
  // Without it, one 11 kV line over the main boards on the 11 kV side, the utility above their middle.
  const mvRoots = layout.roots.filter((r) => onMvSide(r.board));
  const mvRight = mvRoots.length ? Math.max(mvRoots[mvRoots.length - 1].x, ...standbys.map((p) => p.x)) : 0;
  const utilityX = mvRoots.length ? (mvRoots[0].x + mvRight) / 2 : layout.utilityX;
  const gridTitle = (g: GridSource) => `${g.name}${g.operator ? ` (${g.operator})` : ''}${g.primarySubstation ? `, from ${g.primarySubstation}` : ''}${g.feederRef ? ` feeder ${g.feederRef}` : ''}: ${gridLabel(g)}`;
  const rmuTitle = (name: string) => {
    const feeds = (mvRing?.rmus.find((g) => g.item.name === name)?.item.tees ?? []).filter((t): t is string => !!t);
    const ratings = rmuRatings(whole, name);
    return `${rmuLabel(whole, name)}: ring main unit feeding ${feeds.join(', ') || 'no transformer'}${ratings ? ` — ${ratings}` : ''}`;
  };
  const pitIds = (key: string) => m2s(earthPits.get(key));
  // A framed panel's name box: as wide as the room left of the incomer allows, or right of the incomer when
  // that is too narrow (never across it), with the location wrapped onto a second line when it doesn't fit.
  // A board that feeds no other board shows its name and Isc only (its location too with Level and room on) where the box
  // has to stand beside the incomer's text (one way): with room left of the line it shows everything too.
  /** An existing board's rows in the DEWA name box: the tag, its recorded demand, then how it was recorded. */
  const existingRows = (b: Board, max: number): string[] => {
    const kva = recordedKva(whole, b), e = b.existing!;
    const date = fmtDate(e.recordedOn);
    const how = [e.source, date].filter(Boolean).join(', ');
    // A date stays whole on its own line when the two don't fit on one.
    const howRows = !how ? [] : how.length <= max || !e.source || !date ? wrapText(how, max, 2) : [...wrapText(`${e.source},`, max, 1), date];
    return ['EXISTING', ...(kva !== undefined ? [`MD = ${fmtFixed(kva, 0)} kVA${e.marginPct ? ` (+${e.marginPct} %)` : ''}`] : []), ...howRows];
  };
  const ownBox = (b: Board, n: { board: Board; x: number; busX1: number; busX2: number; busY: number; frame?: { x2: number } }) => {
    const right = nameBoxRight(n), x = right ? n.x + nameBoxDx(whole, b) : n.busX1 - 2, ats = b.standby && !isInterlocked(b);
    const sm = panelSummary(whole, b);
    // Wider for the aggregate MD of a main panel, where there is room.
    const widest = sm.aggregateKw === undefined ? NAME_BOX_MAX : Math.max(NAME_BOX_MAX, textWidth(aggregateText(sm.aggregateKw), 11) + 13);
    const w = Math.max(NAME_BOX_MIN, Math.min(widest, right ? (n.frame?.x2 ?? n.busX2) - 6 - x : n.x - n.busX1 - (ats ? 18 : 7)));
    const end = right && !!b.upstreamId && !whole.boards.some((c) => c.upstreamId === b.id) && !whole.feeders.some((f) => f.boardId === b.id && f.feedsBoardId);
    const max = Math.floor((w - 12) / 5);
    const iscRaw = faultWithUnits(whole, b.id, impedanceToBoard(whole, b.id)).ikKa;
    const isc = Number.isFinite(iscRaw) ? iscRaw : undefined;
    const loc = wrapText(`LOC : ${boardLocation(whole, b) || '—'}`, right ? max - 3 : max, 2);
    const rows = [
      ...(scTab || end ? [] : [`TCL = ${fmtFixed(sm.tclKw, 2)} kW`, `MD = ${fmtFixed(sm.mdlKw, 2)} kW`, ...(sm.aggregateKw === undefined ? [] : aggregateLines(sm.aggregateKw, w - 12))]),
      ...(scTab || (end && !showPlace) ? [] : loc.map((t, i) => (i ? `      ${t}` : t))),
      ...(isc !== undefined ? [`Isc = ${isc.toFixed(1)} kA`] : []),
      // Existing board: its tag and recorded maximum demand.
      ...(b.existing ? existingRows(b, max) : [])
    ];
    return { x, w, rows, sm, top: frameTopOf(b, n.busY, rows.length) };
  };
  /** The voltage beside an incoming line, over the changeover switch where one stands on it. */
  const voltsAt = (r: { board: Board; x: number; headY: number }, dy: number) => ({ x: r.x - 8, y: r.headY - (r.board.standby && !isInterlocked(r.board) ? 110 : dy) });
  /** Top and foot (above its point) of the feed flag over a board fed from a board drawn elsewhere. */
  const flagBox = (r: (typeof layout.boards)[number], flag: FeedFlag) => {
    const h = FLAG_BODY + ((flag.way ? 1 : 0) + flag.sheet.length - 1) * FLAG_LINE;
    const top = r.depth === 0 ? 34 + mvDy : (r.terminal ? r.headY - 124 : nameBox(r.board, { ...r, busY: r.headY }).top) - 16 - FLAG_TIP - h;
    return { top, foot: top + h };
  };
  // The Level and room line under a board's name: its level and room (cut to fit), or on the screen "Not on a plan".
  const showPlace = !!layers?.location;
  const placeOf = (b: Board, max = 30): string | undefined => { const t = boardLocation(whole, b); return t ? trunc(t, max) : lod ? 'Not on a plan' : undefined; };
  // Panels on one level share the highest frame top, so their frames start on one line as they end on one.
  const boxes = useMemo(() => {
    const own = layout.boards.filter((n) => !n.terminal).map((n) => ({ level: n.busY, id: n.board.id, box: ownBox(n.board, { ...n, busY: n.headY }) }));
    const top = new Map<number, number>();
    for (const o of own) top.set(o.level, Math.min(top.get(o.level) ?? Infinity, o.box.top));
    return new Map(own.map((o) => [o.id, { ...o.box, top: top.get(o.level)! }]));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ownBox reads only these
  }, [layout, whole, showPlace, scTab]);
  const nameBox = (b: Board, n: Parameters<typeof ownBox>[1]) => boxes.get(b.id) ?? ownBox(b, n);
  // The panels made of main boards joined by bus couplers: their sections in order, and the frame round them.
  const joints = layout.roots.flatMap((first, at) => {
    const ns = [first];
    for (const r of layout.roots.slice(at + 1)) { if (joined.get(r.board.id) !== ns[ns.length - 1].board.id) break; ns.push(r); }
    // A standby transformer's section at the panel's right-hand end (with one section to feed, or the others not beside it).
    const last = ns[ns.length - 1], end = last.frame && standbys.find((p) => p.left === last && !p.right)?.edge;
    if ((ns.length < 2 && end === undefined) || joined.has(first.board.id)) return [];
    return [{ ns, end, x1: first.frame!.x1 - jointShift(first), top: Math.min(...ns.map((n) => nameBox(n.board, { ...n, busY: n.headY }).top)), foot: Math.max(...ns.map((n) => n.busY + PANEL_FOOT + (n.elcbRow ?? 0))) }];
  });
  /** By board id: its panel's frame, and the number of its first test link, counted through the panel. */
  const jointOf = new Map(joints.flatMap(({ ns, top, foot }) => {
    let tl = 1;
    return ns.map((n) => { const firstTl = tl; if (earthLead.has(n.board.id)) tl += lvPitCount(n.board, earthPits); return [n.board.id, { top, foot, firstTl }] as const; });
  }));
  // CAD label limits follow neighbouring drops on the same row. This is
  // export metadata only; it does not change the live or printed diagram.
  const cadSlots = useMemo(() => {
    const slots = new Map<string, number>();
    const rows = new Map<number, typeof layout.feeders>();
    for (const n of layout.feeders) (rows.get(n.busY) ?? rows.set(n.busY, []).get(n.busY)!).push(n);
    for (const row of rows.values()) {
      row.sort((a, b) => a.x - b.x);
      row.forEach((n, i) => slots.set(n.feeder.id, n.slot ?? (row[i + 1] ? row[i + 1].x - n.x : LEAF_W)));
    }
    return slots;
  }, [layout]);
  /** Where each board box hangs from (higher than its busbar on a mains / generator changeover). */
  const elcbRowOf = useMemo(() => new Map(layout.boards.map((n) => [n.board.id, n.elcbRow ?? 0])), [layout]);
  const headOf = useMemo(() => new Map(layout.boards.map((n) => [n.board.id, n.headY])), [layout]);
  /** Box around these panels: board box, summary box, busbar and outgoing ways. */
  const boardsBox = (ids: string[], pad: number) => {
    const ns = layout.boards.filter((n) => ids.includes(n.board.id));
    if (!ns.length) return null;
    const x1 = Math.min(...ns.map((n) => (n.terminal ? n.x - BOARD_FRAME_IN - 4 : n.busX1 - 12))) - pad;
    const x2 = Math.max(...ns.map((n) => (n.terminal ? n.x + 135 : Math.max(n.busX2 + 12, n.x + 135, n.genX !== undefined ? n.genX + coGenReach(whole, n.board) + 5 : -Infinity)))) + pad;
    const y1 = Math.min(...ns.map((n) => n.headY - 165)) - pad;
    const y2 = Math.max(...ns.map((n) => {
      const hasRiser = layout.risers.some((r) => r.boardId === n.board.id);
      return n.busY + (n.terminal ? 10 + (showPlace && placeOf(n.board) ? 13 : 0) : (hasRiser ? 52 : 120) + (n.elcbRow ?? 0));
    })) + pad;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  /** The sheet outline under a screen point (the smallest one), for dropping a panel on a sheet. */
  const outlineAt = (cx: number, cy: number): string | undefined => {
    const svg = svgRef.current, ctm = svg?.getScreenCTM();
    if (!svg || !ctm || !outlines?.length) return undefined;
    const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy;
    const p = pt.matrixTransform(ctm.inverse());
    const hits = outlines.map((o, i) => ({ o, r: boardsBox(o.boards, 8 + (i % 3) * 6) })).filter((h) => h.r && p.x >= h.r.x && p.x <= h.r.x + h.r.w && p.y >= h.r.y && p.y <= h.r.y + h.r.h);
    hits.sort((a, b) => a.r!.w * a.r!.h - b.r!.w * b.r!.h);
    return hits[0]?.o.id;
  };
  const [overOutline, setOverOutline] = useState<string | null>(null);
  // Way numbers along each busbar (DEWA style).
  const wayNos = (project as DrawnProject).wayNos;
  const wayNo = useMemo(() => {
    const m = new Map<string, number | string>(), c = new Map<string, number>();
    const items = [
      ...layout.feeders.map((n) => ({ boardId: n.feeder.boardId, key: n.feeder.id, x: n.x })),
      ...layout.risers.map((r) => ({ boardId: r.boardId, key: `riser:${r.group.riser.id}`, x: r.x }))
    ].sort((a, b) => a.x - b.x);
    for (const it of items) {
      const k = (c.get(it.boardId) ?? 0) + 1;
      c.set(it.boardId, k);
      m.set(it.key, wayNos?.[it.key] ?? k);
    }
    return m;
  }, [layout, wayNos]);
  const byFeeder = useMemo(() => new Map(results.map((r) => [r.feeder.id, r])), [results]);
  const feedersOn = useMemo(() => { const m = new Map<string, Feeder[]>(); for (const f of project.feeders) (m.get(f.boardId) ?? m.set(f.boardId, []).get(f.boardId)!).push(f); return m; }, [project.feeders]);
  // Board loading and voltage come from the network that is running: the
  // generator scenario in generator mode.
  const running = scenario?.project ?? calcProject ?? project;
  const hvGrid = project.gridSources?.[0]; // drawn as the one utility symbol
  // One network index for all the panel summaries (totals, fault level, voltage reuse the same walks).
  const summaries = useMemo(() => {
    const src = scenario?.project ?? calcProject ?? project;
    const srcById = new Map(src.boards.map((x) => [x.id, x]));
    return withNetwork(src, () => new Map(project.boards.map((b) => {
      const calc = srcById.get(b.id);
      return [b.id, calc ? boardSummary(src, calc) : withNetwork(project, () => boardSummary(project, b))];
    })));
  },
    [project, calcProject, scenario]
  );
  // Show this branch only (menu): what is not fed from that board is drawn as the generator scenario draws a board that lost supply.
  const [branchOf, setBranchOf] = useState<string | null>(null);
  const branchShown = screenMarks && branchOf && project.boards.some((b) => b.id === branchOf) ? branchOf : null;
  const inBranch = useMemo(() => (branchShown ? new Set([branchShown, ...below(project, branchShown)]) : null), [branchShown, project]);
  useEffect(() => { if (branchOf && !project.boards.some((b) => b.id === branchOf)) setBranchOf(null); }, [branchOf, project]);
  const off = (boardId: string) => (!!scenario && !scenario.energized.has(boardId)) || (!!inBranch && !inBranch.has(boardId));
  const earthing = useMemo(
    () => (colorBy === 'earth' ? new Map(evaluateEarthingAll(running).map((e) => [e.feeder.id, e])) : undefined),
    [colorBy, running]
  );
  const supply = useMemo(() => (colorBy === 'supply' ? supplyOf(project) : undefined), [colorBy, project]);
  const feederHeat = (id: string) => {
    const r = byFeeder.get(id);
    const e = earthing?.get(id);
    const ratio = colorBy === 'earth' ? (e ? earthRatio(e) : undefined) : r && colorBy !== 'none' ? feederRatio(r, colorBy, project.vdLimitPct) : undefined;
    return ratio === undefined ? undefined : heatColor(ratio);
  };
  const boardHeat = (id: string) => {
    const s = summaries.get(id);
    if (!s || colorBy === 'none' || off(id)) return undefined;
    const ratio = boardRatio(s, upstreamVoltageDropPct(running, id), colorBy, project.vdLimitPct);
    return ratio === undefined ? undefined : heatColor(ratio);
  };

  // The symbol legend sits to the right of the network, inside the drawing (so it exports).
  // A part (Show) lists the symbols it draws, as a sheet does.
  const legend = useMemo(() => (!hideLegend && (project.drawing?.legend ?? true) ? (scTab ? legendEntries(withoutPits(shown ? project : calcProject ?? project)).filter((e) => !SC_TAB_UNDRAWN.has(e.key)) : legendEntries(shown ? project : calcProject ?? project).filter((e) => !lvSide || e.key !== 'rmu')) : []), [hideLegend, project, calcProject, shown, scTab, lvSide]);
  const legendW = legendWidth(legend);
  const W = layout.width + (legend.length ? legendW + 30 : 0);
  // With the Level and room line drawn, the lowest DBs' tags sit one line further down.
  const H = Math.max(layout.height + (showPlace && project.boards.some((x) => placeOf(x)) ? 13 : 0), legend.length ? 80 + legend.length * LEGEND_ROW : 0);
  const full: ViewBox = { x: 0, y: 0, w: W, h: H };
  // The view is not state: a zoom or pan step (moveVb) moves the viewBox without drawing everything again.
  const view = useRef<ViewBox>(full);
  const vb = view.current;
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Visible span (drawing units) with a margin of half a screen each side, so panning shows no gaps.
  const viewX1 = vb.x - Math.max(vb.w * 0.5, VIEW_MARGIN), viewX2 = vb.x + vb.w * 1.5 + VIEW_MARGIN;
  // Hover card: a circuit's or panel's results, with quick fixes for a failing circuit.
  const [card, setCard] = useState<{ kind: 'board' | 'feeder'; id: string; x: number; y: number } | null>(null);
  const hideCard = useRef<ReturnType<typeof setTimeout>>();
  const showCard = (kind: 'board' | 'feeder', id: string) => (e: React.MouseEvent) => {
    if (pick.current || drag.current?.moved || ghostSet?.has(id)) return;
    clearTimeout(hideCard.current);
    const r = svgRef.current?.parentElement?.getBoundingClientRect();
    if (!r) return;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    setCard((c) => (c && c.id === id && c.kind === kind ? c : { kind, id, x, y }));
  };
  const leaveCard = () => { clearTimeout(hideCard.current); hideCard.current = setTimeout(() => setCard(null), 300); };
  // Grid (lines like CAD, dots, or none) and canvas height: this viewer's preferences.
  const [grid, setGrid] = useState<GridStyle>(() => {
    try { const g = localStorage.getItem('sld.grid'); return g === 'dots' || g === 'off' ? g : 'lines'; } catch { return 'lines'; }
  });
  const chooseGrid = (g: GridStyle) => {
    setGrid(g);
    try { localStorage.setItem('sld.grid', g); } catch { /* preference only */ }
  };
  const nextGrid = () => chooseGrid(grid === 'lines' ? 'dots' : grid === 'dots' ? 'off' : 'lines');
  const [height, setHeight] = useState<number | undefined>(() => {
    try { const h = Number(localStorage.getItem('sld.height')); return h >= 300 ? h : undefined; } catch { return undefined; }
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const ow = useOwnerWindow(); // the window this diagram is drawn in (it can be a window of its own)
  function startResize(e: React.PointerEvent) {
    e.preventDefault();
    const y0 = e.clientY;
    const h0 = rootRef.current?.getBoundingClientRect().height ?? 500;
    let h = h0;
    const move = (ev: PointerEvent) => { h = Math.max(300, Math.min(4000, h0 + ev.clientY - y0)); setHeight(h); };
    const up = () => {
      ow.removeEventListener('pointermove', move);
      ow.removeEventListener('pointerup', up);
      try { localStorage.setItem('sld.height', String(Math.round(h))); } catch { /* preference only */ }
    };
    ow.addEventListener('pointermove', move);
    ow.addEventListener('pointerup', up);
  }
  // Without a height of the user's own, the drawing takes the room left in the
  // scrolling page (after the toolbars above and the results tabs below), so a
  // collapsed ribbon or hidden banner gives it the space. Never below 240 px: a
  // taller floor made the page scroll on a short window, and the tabs and bar
  // above the drawing went under the ribbon.
  const [autoHeight, setAutoHeight] = useState<number | undefined>();
  useLayoutEffect(() => {
    const el = rootRef.current, page = el?.closest<HTMLElement>('.mid');
    if (!resizable || fullScreen || height || !el || !page) { setAutoHeight(undefined); return; }
    const fit = () => {
      // Heights of everything else on the page (not positions: the results
      // drawer is pushed to the bottom by an auto margin).
      const er = el.getBoundingClientRect();
      let other = 0;
      for (const c of Array.from(page.children)) {
        const r = c.getBoundingClientRect(), cs = ow.getComputedStyle(c);
        // An auto margin reads back as the gap it fills: count at most 16 px.
        const margins = (c.contains(el) ? 0 : Math.min(16, parseFloat(cs.marginTop) || 0)) + Math.min(16, parseFloat(cs.marginBottom) || 0);
        other += margins + (c.contains(el) ? r.height - er.height : r.height);
      }
      const h = Math.max(240, Math.floor(page.clientHeight - other - 12));
      setAutoHeight((o) => (o !== undefined && Math.abs(o - h) < 2 ? o : h));
    };
    fit();
    const ro = new (resizeObserverOf(ow))(fit);
    ro.observe(page);
    for (const c of Array.from(page.children)) if (!c.contains(el)) ro.observe(c);
    return () => ro.disconnect();
  }, [resizable, fullScreen, height, ow]);
  useEffect(() => {
    if (!fullScreen || !onToggleFullScreen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onToggleFullScreen(); };
    ow.addEventListener('keydown', esc);
    return () => ow.removeEventListener('keydown', esc);
  }, [fullScreen, onToggleFullScreen, ow]);
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !lod) return;
    const ro = new (resizeObserverOf(ow))(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [lod, ow]);
  // Screen pixels per drawing unit (the viewBox is fitted with "meet").
  const pxAt = (v: ViewBox) => (box.w && box.h ? Math.min(box.w / v.w, box.h / v.h) : 1);
  const pxPerUnit = pxAt(vb);
  // Text detail: 'all' (the default) shows every label at every zoom, 'auto' follows the zoom (remembered).
  const [detail, setDetail] = useState<'auto' | 'all'>(() => { try { return localStorage.getItem('lvds.sldDetail') === 'auto' ? 'auto' : 'all'; } catch { return 'all'; } });
  const toggleDetail = () => setDetail((d) => { const v = d === 'auto' ? 'all' : 'auto'; try { localStorage.setItem('lvds.sldDetail', v); } catch { /* ignore */ } return v; });
  const chooseDetail = (v: 'auto' | 'all') => { setDetail(v); try { localStorage.setItem('lvds.sldDetail', v); } catch { /* ignore */ } };
  const lodAt = (px: number) => (!lod || detail === 'all' ? '' : px < 0.55 ? ' lod-far' : px < 0.8 ? ' lod-mid' : '');
  const lodFont = (px: number) => `${Math.min(22, 10 / px).toFixed(1)}px`;
  const lodLevel = lodAt(pxPerUnit);
  // On screen, squeeze any label wider than its slot so it can't run over the neighbouring feeder.
  useLayoutEffect(() => {
    svgRef.current?.querySelectorAll<SVGTextElement>('text[data-dxf-max-width], text[data-fit-width]').forEach((t) => {
      t.removeAttribute('textLength');
      const max = Number(t.getAttribute('data-dxf-max-width') ?? t.getAttribute('data-fit-width'));
      const w = t.getComputedTextLength?.() ?? 0;
      if (max > 0 && w > max) { t.setAttribute('textLength', String(max)); t.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
    });
  });
  const drag = useRef<{ px: number; py: number; vb: ViewBox; moved: boolean } | null>(null);

  const gridRef = useRef<SVGRectElement>(null);
  const zoomChips = useRef(new Set<() => void>());
  const subscribeZoom = useCallback((changed: () => void) => { zoomChips.current.add(changed); return () => { zoomChips.current.delete(changed); }; }, []);
  /** Puts the view on the page. Every move comes through here, as a draw writes only what changed since the last draw. */
  const showView = useCallback((v: ViewBox) => {
    view.current = v;
    svgRef.current?.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    const g = gridRef.current;
    if (g) { g.setAttribute('x', String(v.x - v.w * 2)); g.setAttribute('y', String(v.y - v.h * 2)); g.setAttribute('width', String(v.w * 5)); g.setAttribute('height', String(v.h * 5)); }
    zoomChips.current.forEach((changed) => changed());
  }, []);
  // A one-off move (Fit, the opening view, a re-fit, centring on a panel): the drawing follows at once.
  const setVb = useCallback((next: ViewBox | ((v: ViewBox) => ViewBox)) => {
    const was = view.current, v = typeof next === 'function' ? next(was) : next;
    if (v.x === was.x && v.y === was.y && v.w === was.w && v.h === was.h) return;
    showView(v);
    redraw();
  }, [showView]);
  const settle = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(settle.current), []);
  // A draw starts from the view as it is now, so it has nothing left to let go of.
  useLayoutEffect(() => clearTimeout(settle.current));
  // One zoom or pan step. It compares the view with this draw, so every draw replaces it (the wheel listener outlives draws).
  const step = useRef<(v: ViewBox) => void>(() => {});
  step.current = (v) => {
    showView(v);
    clearTimeout(settle.current);
    const px = pxAt(v), level = lodAt(px);
    // Draw again only for what the view cannot show as it stands: parts not drawn yet, or another level of detail.
    if ((cull && (v.x - VIEW_MARGIN < viewX1 || v.x + v.w + VIEW_MARGIN > viewX2)) || level !== lodLevel || (level === ' lod-far' && lodFont(px) !== lodFont(pxPerUnit))) { redraw(); return; }
    // Zoomed in on a large drawing: let go of what is far out of view, once when zooming stops, if that halves it.
    const drawnWidth = Math.min(W, viewX2) - Math.max(0, viewX1);
    if (cull && drawnWidth > 2 * Math.min(W, drawnSpan(v.w))) settle.current = setTimeout(redraw, SETTLE_MS);
  };
  const moveVb = useCallback((next: ViewBox | ((v: ViewBox) => ViewBox)) => step.current(typeof next === 'function' ? next(view.current) : next), []);

  // Re-fit when the network's overall size changes (boards/feeders added) only
  // while the whole drawing is in view: an edit keeps the user's zoom and
  // position. Another project always opens fitted.
  const fitted = useRef({ w: W, h: H, project: project.id });
  useEffect(() => {
    const was = fitted.current;
    fitted.current = { w: W, h: H, project: project.id };
    // The design canvas opens readable (below); other diagrams open fitted.
    setVb((v) => ((!resizable && was.project !== project.id) || (v.x === 0 && v.y === 0 && v.w === was.w && v.h === was.h) ? { x: 0, y: 0, w: W, h: H } : v));
  }, [W, H, project.id, resizable, setVb]);
  // The view moved to centre on `focus`. A diagram opened by another tab takes a pick made just now, not an old one.
  const lastFocus = useRef<number | undefined>(focus && Date.now() - focus.n > 5000 ? focus.n : undefined);
  const centredOn = useCallback((v: ViewBox): ViewBox => {
    if (!focus) return v;
    const pt = (() => {
      // On the MV side: between the RMU (or the transformer's own way) and the transformer.
      const root = shown?.overview && focus.kind === 'board' ? layout.roots.find((r) => r.board.id === focus.id) : undefined;
      if (root) { const g = mvRing?.rmus.find((m) => m.txX.has(focus.id)); return { x: g ? (g.x1 + g.x2) / 2 : root.x, y: 160 + swbDy }; }
      return focus.kind === 'board'
        ? layout.boards.find((n) => n.board.id === focus.id) && (() => { const n = layout.boards.find((m) => m.board.id === focus.id)!; return { x: n.x, y: n.busY - 30 }; })()
        : layout.feeders.find((n) => n.feeder.id === focus.id)
          ? (() => { const n = layout.feeders.find((m) => m.feeder.id === focus.id)!; return { x: n.x, y: n.busY + 40 }; })()
          : (() => {
              for (const r of layout.risers) {
                const t = r.taps.find((m) => m.feeder.id === focus.id);
                if (t) return { x: t.x, y: r.buswayY + 34 };
              }
              return undefined;
            })();
    })();
    if (!pt) return v;
    const w = Math.min(v.w, 1400), h = (w / v.w) * v.h;
    return { x: pt.x - w / 2, y: pt.y - h / 2, w, h };
  }, [focus, layout, mvRing, swbDy, shown?.overview]);
  // The design canvas opens with readable text (at least 10 px), once per project, after its height has settled.
  const opened = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const el = svgRef.current;
    if (!resizable || opened.current === project.id || !el?.clientWidth || !el.clientHeight) return;
    if (!fullScreen && !height && autoHeight === undefined) return;
    opened.current = project.id;
    const open = openingView(W, H, el.clientWidth, el.clientHeight, layout.roots[0]?.x);
    setVb(focus && Date.now() - focus.n < 5000 ? centredOn(open) : open);
  }, [resizable, project.id, fullScreen, height, autoHeight, W, H, layout.roots, setVb, focus, centredOn]);

  // Show: a newly shown part is drawn fitted. This runs before the centring below, so a board picked outside the part
  // (which shows that board's part) is still centred on.
  const lastPart = useRef(shown?.key ?? 'all');
  useEffect(() => {
    const k = shown?.key ?? 'all';
    if (k === lastPart.current) return;
    lastPart.current = k;
    setVb({ x: 0, y: 0, w: W, h: H });
  }, [shown?.key, W, H, setVb]);

  // Centre on a panel or circuit picked in the results below the drawing.
  useEffect(() => {
    if (!focus || focus.n === lastFocus.current) return;
    lastFocus.current = focus.n;
    setVb(centredOn);
  }, [focus, centredOn, setVb]);
  const lastFit = useRef(fit);
  useEffect(() => {
    if (fit === lastFit.current) return;
    lastFit.current = fit;
    setVb({ x: 0, y: 0, w: W, h: H });
  }, [fit, W, H, setVb]);
  function zoom(factor: number, cx = view.current.x + view.current.w / 2, cy = view.current.y + view.current.h / 2) {
    moveVb((v) => {
      const w = Math.min(Math.max(v.w * factor, 200), layout.width * 3);
      const h = (w / v.w) * v.h;
      return { x: cx - ((cx - v.x) * w) / v.w, y: cy - ((cy - v.y) * h) / v.h, w, h };
    });
  }

  // Native (non-passive) wheel listener so the page doesn't scroll while zooming.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const w = wheelAction(e);
      moveVb((v) => {
        const scale = Math.max(v.w / r.width, v.h / r.height);
        if ('pan' in w) return { ...v, x: v.x + w.pan[0] * scale, y: v.y + w.pan[1] * scale };
        const cx = v.x + (e.clientX - r.left - (r.width - v.w / scale) / 2) * scale;
        const cy = v.y + (e.clientY - r.top - (r.height - v.h / scale) / 2) * scale;
        const nw = Math.min(Math.max(v.w / w.zoom, 200), layout.width * 3);
        const h = (nw / v.w) * v.h;
        return { x: cx - ((cx - v.x) * nw) / v.w, y: cy - ((cy - v.y) * h) / v.h, w: nw, h };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [layout.width, moveVb]);

  // Moving what's on the diagram: press on a load, board or incomer and drag
  // it to a busbar (reconnect) or onto another feeder (place before it).
  // Dragging the empty background still pans.
  const pick = useRef<{ item: MoveItem; label: string; px: number; py: number } | null>(null);
  const space = useSpaceHeld(ow); // Space + drag pans, even over a board
  const [moving, setMoving] = useState<{ label: string; x: number; y: number } | null>(null);
  // The Move tool (menu or M): pick the new place with a click; its label follows the pointer.
  const [moveTool, setMoveTool] = useState<{ item: MoveItem; label: string } | null>(null);
  const [moveAt, setMoveAt] = useState<{ x: number; y: number; why?: string } | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  // Several picked (Shift+click, or a Shift+drag window on the empty drawing): the drawing's own, beside the app's one selection.
  const [pickedRaw, setPicked] = useState<PickItem[]>([]);
  const picked = useMemo(() => pickedRaw.filter((x) => (x.kind === 'board' ? project.boards.some((b) => b.id === x.id) : project.feeders.some((f) => f.id === x.id && !f.feedsBoardId))), [pickedRaw, project]);
  const pickedBoards = useMemo(() => new Set(picked.filter((x) => x.kind === 'board').map((x) => x.id)), [picked]);
  const pickedLoads = useMemo(() => new Set(picked.filter((x) => x.kind === 'feeder').map((x) => x.id)), [picked]);
  /** The picks with every DB behind a group's symbol. */
  const pickedAll = useMemo(() => picked.flatMap((x): PickItem[] => (x.kind === 'board' ? (dbGroups?.[x.id]?.ids ?? [x.id]).map((id) => ({ kind: 'board', id })) : [x])), [picked, dbGroups]);
  const boxedBoards = useMemo(() => new Set(layout.boards.filter((n) => n.boxed).map((n) => n.board.id)), [layout]);
  const pickPts = useMemo(() => pickPoints(layout, elcbRowOf), [layout, elcbRowOf]);
  const [win, setWin] = useState<Rect | null>(null); // the window being drawn, in pixels inside the drawing
  const winStart = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const winDone = useRef(false); // the click after a window is not a click on the empty drawing
  const setPicks = (list: PickItem[]) => {
    setPicked(list);
    onStatus?.(list.length >= 2 ? `${list.length} picked: a right-click on any of them opens the menu for all of them. Esc clears.` : list.length === 1 ? '1 picked' : 'Nothing to pick');
  };
  /** Shift+click: add or take away one load or board. The first one also takes in what is selected now. */
  const togglePick = (item: PickItem) => {
    const was = picked.length ? picked : (() => { const t = selectedTarget(); return t && (t.kind === 'board' || t.kind === 'feeder') ? [t] : []; })();
    const has = was.some((x) => x.kind === item.kind && x.id === item.id);
    setPicks(has ? was.filter((x) => !(x.kind === item.kind && x.id === item.id)) : [...was, item]);
  };
  /** A click on a load or a board: Shift adds or takes it away from the picks; a plain click selects it and ends the picks. */
  const itemClick = (item: PickItem, select: () => void) => (e: React.MouseEvent) => {
    if (ghostSet?.has(item.id)) return;
    if (e.shiftKey && !moveTool && !armed && tool !== 'pan' && !drag.current?.moved) {
      e.stopPropagation(); // picking: not the plain click on the drawing that clears the picks
      togglePick(item);
      select();
      return;
    }
    click(select)();
  };
  /** The picked items fitted in the view, with a margin. */
  function zoomToPicked(items: PickItem[]) {
    const el = svgRef.current;
    const aspect = el?.clientWidth && el.clientHeight ? el.clientWidth / el.clientHeight : view.current.w / view.current.h;
    const v = zoomBox(pickPts, items, aspect);
    if (v) setVb(v);
  }
  /** Drawing units at a point of the screen. */
  const toDrawing = (clientX: number, clientY: number) => {
    const svg = svgRef.current, ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return undefined;
    const pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    return pt.matrixTransform(ctm.inverse());
  };
  const [cableEdit, setCableEdit] = useState<{ id: string; x: number; y: number; size: string; cores: string; length: string; runs: string; type: string } | null>(null);
  const editCable = (f: Feeder, x: number, y: number) => setCableEdit({ id: f.id, x, y, size: String(f.cableCsaMm2), cores: String(f.cores), length: String(f.lengthM), runs: String(runsOf(f)), type: f.cableType ?? '' });
  const lengthOk = (v: string) => /^\d*\.?\d+$/.test(v.trim().replace(',', '.')) && Number(v.trim().replace(',', '.')) > 0;
  const saveCable = () => {
    if (!cableEdit || !onPatchFeeder || !lengthOk(cableEdit.length)) return;
    // Only sizes from the cable table and 2/3/4 cores: anything else would break every calculation.
    if (!cables().some((c) => c.csaMm2 === Number(cableEdit.size)) || !['2', '3', '4'].includes(cableEdit.cores)) return;
    onPatchFeeder(cableEdit.id, { cableCsaMm2: Number(cableEdit.size), cores: Number(cableEdit.cores) as 2 | 3 | 4, lengthM: Number(cableEdit.length.trim().replace(',', '.')), parallel: Number(cableEdit.runs) > 1 ? Number(cableEdit.runs) : undefined, cableType: cableEdit.type || undefined });
    setCableEdit(null);
  };
  const startPick = (item: MoveItem, label: string) => (e: React.PointerEvent) => {
    if (!onMoveItem || moveTool || tool === 'pan' || e.button !== 0 || space.current || ghostSet?.has(item.id)) return;
    pick.current = { item, label, px: e.clientX, py: e.clientY };
  };
  function onPointerDown(e: React.PointerEvent) {
    if (e.button === 2) return; // a right-click opens the menu: no pan, no pick
    if (e.shiftKey && e.button === 0 && !moveTool && !armed && tool !== 'pan' && !space.current && onMenu && !(e.target as Element).closest('g.fd, g.bd, g.tx, g.tie')) {
      winStart.current = { x: e.clientX, y: e.clientY, moved: false }; // Shift+drag on the empty drawing draws a window, not a pan
      return;
    }
    drag.current = { px: e.clientX, py: e.clientY, vb: view.current, moved: false };
  }
  function onPointerMove(e: React.PointerEvent) {
    const pk = pick.current;
    const svg = svgRef.current;
    const ws = winStart.current;
    if (ws && svg) {
      if (!ws.moved && Math.hypot(e.clientX - ws.x, e.clientY - ws.y) < 4) return;
      if (!ws.moved) svg.setPointerCapture?.(e.pointerId);
      ws.moved = true;
      const r = svg.parentElement!.getBoundingClientRect();
      setWin({ x0: ws.x - r.left, y0: ws.y - r.top, x1: e.clientX - r.left, y1: e.clientY - r.top });
      return;
    }
    if (pk && svg) {
      if (!moving && Math.hypot(e.clientX - pk.px, e.clientY - pk.py) < 6) return;
      if (!moving) svg.setPointerCapture(e.pointerId);
      if (drag.current) drag.current.moved = true; // not a click
      const t = dropTargetAt(e.clientX, e.clientY, ow.document);
      const ok = t && canMove(project, pk.item, t.target) ? t.key : null;
      if (ok !== hover) setHover(ok);
      const ol = !ok && pk.item.kind === 'board' && onMoveToSheet ? outlineAt(e.clientX, e.clientY) ?? null : null;
      if (ol !== overOutline) setOverOutline(ol);
      const r = svg.parentElement!.getBoundingClientRect();
      setMoving({ label: pk.label, x: e.clientX - r.left, y: e.clientY - r.top });
      return;
    }
    if (moveTool && svg) {
      const t = dropTargetAt(e.clientX, e.clientY, ow.document);
      const ok = !!t && canMove(project, moveTool.item, t.target);
      const key = ok ? t!.key : null;
      if (key !== hover) setHover(key);
      const r = svg.parentElement!.getBoundingClientRect();
      setMoveAt({ x: e.clientX - r.left, y: e.clientY - r.top, why: t && !ok ? moveBlockedReason(project, moveTool.item, t.target) : undefined });
    }
    const d = drag.current;
    if (!d && moveTool) return;
    if (!d && armed && onDropItem) {
      armHover(armed, e.clientX, e.clientY);
      return;
    }
    const el = svgRef.current;
    if (!d || !el) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) el.setPointerCapture(e.pointerId);
    d.moved = true;
    const r = el.getBoundingClientRect();
    const scale = Math.max(d.vb.w / r.width, d.vb.h / r.height);
    moveVb({ ...d.vb, x: d.vb.x - dx * scale, y: d.vb.y - dy * scale });
  }
  function onPointerUp(e: React.PointerEvent) {
    const ws = winStart.current;
    if (ws) {
      winStart.current = null;
      setWin(null);
      if (ws.moved) {
        winDone.current = true;
        setTimeout(() => (winDone.current = false), 0);
        const a = toDrawing(ws.x, ws.y), b = toDrawing(e.clientX, e.clientY);
        if (a && b) {
          const got = pickInWindow(pickPts, { x0: a.x, y0: a.y, x1: b.x, y1: b.y });
          setPicks(e.shiftKey ? mergePicks(picked, got) : got);
        }
      }
      return;
    }
    const pk = pick.current;
    pick.current = null;
    if (pk && moving) {
      const t = dropTargetAt(e.clientX, e.clientY, ow.document);
      setMoving(null);
      setHover(null);
      if (t && canMove(project, pk.item, t.target)) onMoveItem?.(pk.item, t.target);
      else if (pk.item.kind === 'board' && onMoveToSheet) { const sh = outlineAt(e.clientX, e.clientY); if (sh) onMoveToSheet(pk.item.id, sh); }
      setOverOutline(null);
    }
    // Keep the flag until the click event has fired, so a drag isn't a click.
    setTimeout(() => (drag.current = null), 0);
  }
  // Drag and drop: a busbar, a feeder or the empty canvas highlights while
  // an item that can go there is dragged over it.
  const [hover, setHover] = useState<string | null>(null);
  // Where along a busbar a new way would go: between the two feeders nearest the pointer.
  const [insertAt, setInsertAt] = useState<{ boardId: string; x: number; before?: string } | null>(null);
  const busInsert = (boardId: string, clientX: number) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return undefined;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = 0;
    const x = pt.matrixTransform(ctm.inverse()).x;
    const onBus = layout.feeders.filter((n) => n.feeder.boardId === boardId).sort((a, b) => a.x - b.x);
    const next = onBus.find((n) => n.x > x);
    const prev = [...onBus].reverse().find((n) => n.x <= x);
    const gx = next && prev ? (next.x + prev.x) / 2 : next ? next.x - LEAF_W / 2 : prev ? prev.x + LEAF_W / 2 : x;
    return { boardId, x: gx, before: next?.feeder.id };
  };
  const dnd = (target: DropTarget, key: string) =>
    onDropItem && !((target.type === 'bus' && ghostSet?.has(target.boardId)) || (target.type === 'feeder' && ghostSet?.has(target.feederId)))
      ? {
          onDragOver: (e: React.DragEvent) => {
            const item = getDragItem();
            if (!item) return;
            e.stopPropagation(); // the nearest target decides; never fall through to the canvas
            if (!canDrop(project, item, target)) {
              if (hover) setHover(null);
              return;
            }
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (hover !== key) setHover(key);
            if (target.type === 'bus' && addsWay(item)) {
              const ins = busInsert(target.boardId, e.clientX);
              if (ins && (ins.boardId !== insertAt?.boardId || ins.before !== insertAt?.before)) setInsertAt(ins);
            } else if (insertAt) setInsertAt(null);
          },
          onDrop: (e: React.DragEvent) => {
            const item = getDragItem();
            if (!item) return;
            e.preventDefault();
            e.stopPropagation();
            setHover(null);
            setDragItem(null);
            const ins = target.type === 'bus' && addsWay(item) ? busInsert(target.boardId, e.clientX) : undefined;
            setInsertAt(null);
            onDropItem(item, ins?.before && target.type === 'bus' ? { ...target, before: ins.before } : target);
          }
        }
      : {};
  const dropCls = (key: string) => (hover === key ? ' drop-ok' : '');

  // Click to place: a palette item armed by a click goes where the drawing
  // is clicked next, with the same highlight and insert line as a drag.
  const armed = useSyncExternalStore(subscribeArmedItem, getArmedItem, getArmedItem);
  useEffect(() => subscribeArmedItem(() => { if (!getArmedItem()) { setHover(null); setInsertAt(null); } }), []);
  const armedAt = (item: PaletteItem, x: number, y: number) => {
    const t = dropTargetAt(x, y, ow.document) ?? { key: 'canvas', target: { type: 'canvas' } as DropTarget };
    if (!canDrop(project, item, t.target)) return null;
    const ins = t.target.type === 'bus' && addsWay(item) ? busInsert(t.target.boardId, x) : undefined;
    return { key: t.key, ins: ins ?? null, target: ins?.before && t.target.type === 'bus' ? { ...t.target, before: ins.before } : t.target };
  };
  function armHover(item: PaletteItem, x: number, y: number) {
    const a = armedAt(item, x, y);
    const key = a?.key ?? null;
    if (key !== hover) setHover(key);
    const ins = a?.ins ?? null;
    if (ins?.boardId !== insertAt?.boardId || ins?.before !== insertAt?.before) setInsertAt(ins);
  }
  function placeArmed(e: React.MouseEvent) {
    const item = getArmedItem();
    if (!item || !onDropItem || drag.current?.moved) return;
    e.stopPropagation(); // placing, not selecting what's under the pointer
    const a = armedAt(item, e.clientX, e.clientY);
    if (!a) return;
    setHover(null);
    setInsertAt(null);
    if (!e.shiftKey) setArmedItem(null); // shift-click places another
    onDropItem(item, a.target);
  }

  function endMove(cancelled = false) {
    setMoveTool(null);
    setMoveAt(null);
    setHover(null);
    if (cancelled) onStatus?.('Move cancelled');
  }
  /** Starts the Move tool on a board or a load (not a main board: it has no incomer). */
  function startMove(t: SldTarget | null | undefined) {
    if (!onMoveItem || !t || (t.kind !== 'board' && t.kind !== 'feeder')) return;
    const item: MoveItem = { kind: t.kind === 'board' ? 'board' : 'feeder', id: t.id };
    if (item.kind === 'board' && !project.boards.find((b) => b.id === item.id)?.upstreamId) { onStatus?.('A main board has no incomer to move'); return; }
    const f = item.kind === 'feeder' ? project.feeders.find((x) => x.id === item.id) : undefined;
    if (item.kind === 'feeder' && !f) return;
    setArmedItem(null);
    setCard(null);
    setMenu(null);
    setMoveList(null);
    setMoveTool({ item, label: item.kind === 'board' ? item.id : f!.name || item.id });
    onStatus?.(item.kind === 'board'
      ? `Click a busbar to supply ${item.id} from it, or a load to place it before that one. Esc or a right-click cancels.`
      : `Click a busbar to put ${item.id} on it, or a load to place it before that one. Esc or a right-click cancels.`);
    rootRef.current?.focus();
  }
  function clickMove(e: React.MouseEvent) {
    if (!moveTool || drag.current?.moved) return;
    e.stopPropagation(); // choosing a place, not selecting what is under the pointer
    const t = dropTargetAt(e.clientX, e.clientY, ow.document);
    if (!t || !canMove(project, moveTool.item, t.target)) return;
    const item = moveTool.item;
    endMove();
    onMoveItem?.(item, t.target);
  }
  // Supply from… / Move to board…: the Panels tree's list of boards, at the menu's point.
  const [moveList, setMoveList] = useState<{ item: MoveItem; several?: PickItem[]; connect?: true; x: number; y: number } | null>(null);
  const [moveQ, setMoveQ] = useState('');
  useEffect(() => {
    if (!moveList) return;
    const away = (e: Event) => { if (!(e.target as Element | null)?.closest?.('.tree-move')) setMoveList(null); };
    ow.addEventListener('pointerdown', away, true);
    return () => ow.removeEventListener('pointerdown', away, true);
  }, [moveList, ow]);

  // Right-click menus (sldMenu.ts): at the pointer, or by Shift+F10 at the selection. Esc, a click elsewhere, the wheel or
  // leaving the window closes it.
  const [menu, setMenu] = useState<{ t: SldTarget; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<{ from: string; to: string; x: number; y: number } | null>(null);
  const menuData = menu && menuFor ? menuFor(menu.t, { grid, detail, branch: branchOf && project.boards.some((b) => b.id === branchOf) ? branchOf : undefined }) : null;
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const away = (e: Event) => { if (!(e.target as Element | null)?.closest?.('.cad-menu')) close(); };
    ow.addEventListener('pointerdown', away, true);
    ow.addEventListener('wheel', away, { capture: true, passive: true });
    ow.addEventListener('blur', close);
    return () => { ow.removeEventListener('pointerdown', away, true); ow.removeEventListener('wheel', away, true); ow.removeEventListener('blur', close); };
  }, [menu, ow]);
  const openMenu = (at: SldTarget, clientX: number, clientY: number) => {
    const t = asGroup(at);
    const r = rootRef.current?.getBoundingClientRect();
    if (!r) return;
    setCard(null);
    setRenaming(null);
    setMenu({ t, x: clientX - r.left, y: clientY - r.top });
  };
  /** What a right-click landed on: a bus coupler, a transformer, a load (an incomer is its board), a board, or the empty drawing. */
  function onContextMenu(e: React.MouseEvent) {
    if (moveTool) { e.preventDefault(); endMove(true); return; }
    if (armed && onDropItem) { e.preventDefault(); setArmedItem(null); return; }
    if (!menuFor) return;
    e.preventDefault();
    const inl = (e.target as Element).closest('g.inltx')?.getAttribute('data-lv-id')?.split(':').slice(1).join(':');
    if (inl && project.feeders.some((x) => x.id === inl && x.inlineTx)) { openMenu({ kind: 'inlinetx', feederId: inl }, e.clientX, e.clientY); return; }
    const hit = (e.target as Element).closest('g.mvSwb-src, g.mvSwb, g.tie, g.tx, g.fd, g.bd, g.rmu, g.ss-frame');
    const id = hit?.getAttribute('data-lv-id')?.split(':').slice(1).join(':');
    if (hit && id && (hit.classList.contains('fd') || hit.classList.contains('bd'))) {
      // On one of two or more picked: the menu of all of them. On anything else the picks end.
      const f = hit.classList.contains('fd') ? project.feeders.find((x) => x.id === id) : undefined;
      const item: PickItem | undefined = hit.classList.contains('bd') ? { kind: 'board', id } : f ? (f.feedsBoardId ? { kind: 'board', id: f.feedsBoardId } : { kind: 'feeder', id }) : undefined;
      if (item && picked.length >= 2 && picked.some((x) => x.kind === item.kind && x.id === item.id)) { openMenu({ kind: 'several', items: pickedAll }, e.clientX, e.clientY); return; }
    }
    if (hit && picked.length) setPicked([]);
    let t: SldTarget = { kind: 'canvas' };
    if (hit?.classList.contains('mvSwb-src') && hit.getAttribute('data-mv-src')) t = { kind: 'mvsrc', id: hit.getAttribute('data-mv-src')! };
    else if (hit?.classList.contains('mvSwb')) t = { kind: 'mvswb', gridId: hit.getAttribute('data-grid') || project.gridSources?.[0]?.id || '' };
    else if (hit?.classList.contains('tie') && hit.getAttribute('data-tie')) t = { kind: 'tie', id: hit.getAttribute('data-tie')! };
    else if (hit?.classList.contains('rmu') && hit.getAttribute('data-rmu')) t = { kind: 'rmu', name: hit.getAttribute('data-rmu')! };
    else if (hit?.classList.contains('ss-frame') && hit.getAttribute('data-ss')) t = { kind: 'substation', name: hit.getAttribute('data-ss')! };
    else if (hit?.classList.contains('tx') && id) { t = { kind: 'supply', boardId: id }; onSelectBoard(id); }
    else if (hit?.classList.contains('fd') && id) {
      const f = project.feeders.find((x) => x.id === id);
      if (f?.feedsBoardId) { t = { kind: 'board', id: f.feedsBoardId }; onSelectBoard(f.feedsBoardId); } else if (f) { t = { kind: 'feeder', id }; onSelectFeeder(id); }
    } else if (hit?.classList.contains('bd') && id) { t = { kind: 'board', id }; onSelectBoard(id); }
    openMenu(t, e.clientX, e.clientY);
  }
  /** A board drawn for several equal DBs is that group. */
  function asGroup(t: SldTarget): SldTarget {
    const group = t.kind === 'board' ? dbGroups?.[t.id] : undefined;
    return group ? { kind: 'dbgroup', id: (t as { id: string }).id, group } : t;
  }
  /** Runs a menu row on the page. On a group, an edit is of the typical DB; what one DB alone can do waits until each is shown. */
  function runMenu(at: SldTarget, a: string, v?: string) {
    const t = asGroup(at);
    if (t.kind !== 'dbgroup') { onMenu?.(t, a, v); return; }
    if (a === 'edit' || a === 'schedule') onMenu?.({ kind: 'board', id: t.group.lead }, a, v);
    else if (a === 'zoom' || a === 'properties') onMenu?.({ kind: 'board', id: t.id }, a, v);
    else onStatus?.(`${t.group.label} are drawn as one: right-click, Show each DB first`);
  }
  /** What is selected, as a menu target (a board's incomer is the board). */
  function selectedTarget(): SldTarget | null {
    const f = selectedFeederId ? project.feeders.find((x) => x.id === selectedFeederId) : undefined;
    if (f) return f.feedsBoardId ? { kind: 'board', id: f.feedsBoardId } : { kind: 'feeder', id: f.id };
    return selectedBoardId ? { kind: 'board', id: selectedBoardId } : null;
  }
  /** Shift+F10 / the menu key: the menu of the selection, at its centre (else the drawing's). */
  function openMenuAtSelection() {
    const t = selectedTarget() ?? { kind: 'canvas' as const };
    const el = t.kind === 'board' ? svgRef.current?.querySelector(`g.bd[data-lv-id="board:${t.id}"]`) : t.kind === 'feeder' ? svgRef.current?.querySelector(`g.fd[data-lv-id="feeder:${t.id}"]`) : null;
    const b = (el ?? svgRef.current)?.getBoundingClientRect();
    if (b) openMenu(t, b.left + b.width / 2, b.top + b.height / 2);
  }
  /** A picked row: the drawing's own view actions here, everything else to the page. */
  function pickMenu(x: CtxItem) {
    const m = menu;
    if (!m) return;
    setMenu(null);
    const [a, v] = sldAction(x);
    if (a === 'fit') setVb(full);
    else if (a === 'grid' && (v === 'lines' || v === 'dots' || v === 'off')) chooseGrid(v);
    else if (a === 'text' && (v === 'auto' || v === 'all')) chooseDetail(v);
    else if (a === 'editcable' && m.t.kind === 'feeder') { const f = project.feeders.find((q) => q.id === (m.t as { id: string }).id); if (f) editCable(f, m.x, m.y); }
    else if (a === 'zoom' && m.t.kind === 'several') zoomToPicked(m.t.items);
    else if (a === 'deselect') setPicked([]);
    else if (a === 'similar' && m.t.kind === 'feeder') setPicks(v === 'failing' ? selectAll(project, results, 'failing') : similarLoads(project, m.t.id, v === 'all' ? 'all' : 'board'));
    else if (a === 'below' && m.t.kind === 'board') setPicks(branchItems(project, m.t.id));
    else if (a === 'branch' && m.t.kind === 'board') { setBranchOf(m.t.id); onStatus?.(`Showing ${m.t.id}'s branch only — Esc or Show everything ends it`); }
    else if (a === 'showall') setBranchOf(null);
    else if (a === 'select' && v) { const [what, kind] = v.split('|'); if (what === 'loads' || what === 'failing' || what === 'warn' || what === 'kind') setPicks(selectAll(project, results, what, kind)); }
    else if (a === 'moveto' && m.t.kind === 'several') { setMoveQ(''); setMoveList({ item: { kind: 'feeder', id: '' }, several: m.t.items, x: m.x, y: m.y }); }
    else if (a === 'connectto' && m.t.kind === 'board') { setMoveQ(''); setMoveList({ item: { kind: 'board', id: m.t.id }, connect: true, x: m.x, y: m.y }); }
    else if (a === 'move') startMove(m.t);
    else if ((a === 'supplyfrom' && m.t.kind === 'board') || (a === 'moveto' && m.t.kind === 'feeder')) { setMoveQ(''); setMoveList({ item: { kind: m.t.kind === 'board' ? 'board' : 'feeder', id: m.t.id }, x: m.x, y: m.y }); }
    else if (a === 'rename' && m.t.kind === 'board') setRenaming({ from: m.t.id, to: m.t.id, x: m.x, y: m.y });
    else if ((a === 'showdbs' || a === 'groupdbs') && v) { const open = (project.drawing?.openDbs ?? []).filter((k) => k !== v); onDrawing?.({ openDbs: a === 'showdbs' ? [...open, v] : open.length ? open : undefined }); }
    else runMenu(m.t, a, v);
  }
  const renameProblemsNow = renaming ? renameProblems(whole, [{ from: renaming.from, to: renaming.to.trim() }]) : [];
  const renameOk = !!renaming && renaming.to.trim() !== renaming.from && !renameProblemsNow.length;

  const click = (fn: () => void) => () => {
    if (!drag.current?.moved && tool !== 'pan') fn();
  };

  const main = layout.roots[0];

  return (
    <div
      ref={rootRef}
      data-doc-id="sld-canvas"
      className={`sysdiag ${tool === 'pan' ? 'pan' : ''}${armed && onDropItem ? ' armed' : ''}${dropCls('canvas')}${stale ? ' stale' : ''}${lodLevel}${shown ? ' shown' : ''}`}
      tabIndex={0}
      aria-label="Single line diagram. Plus and minus zoom, F or 0 fits, arrow keys pan, G changes the grid, Shift+F10 opens the menu."
      onKeyDown={(e) => {
        if (moveTool && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endMove(true); return; }
        if (e.key === 'Escape' && picked.length && !menu && !moveList && !(e.target as HTMLElement).closest('input,select,textarea')) { e.preventDefault(); e.stopPropagation(); setPicked([]); return; }
        if (e.key === 'Escape' && branchOf && !menu && !moveList && !(e.target as HTMLElement).closest('input,select,textarea')) { e.preventDefault(); e.stopPropagation(); setBranchOf(null); return; }
        if (menuFor && onMenu && !menu && picked.length >= 2 && !(e.target as HTMLElement).closest('input,select,textarea,button,[contenteditable="true"]')) {
          // Two or more picked: the keys act on all of them, and the app's single-item keys do not run.
          const several: SldTarget = { kind: 'several', items: pickedAll }, mod = e.ctrlKey || e.metaKey;
          if (!mod && !e.altKey && !e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); e.stopPropagation(); onMenu(several, 'delete'); return; }
          if (!mod && !e.altKey && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); zoomToPicked(picked); return; }
          if (mod && !e.altKey && !e.shiftKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); onMenu(several, 'duplicate'); return; }
          if (mod && !e.altKey && !e.shiftKey && (e.key === 'c' || e.key === 'C')) {
            e.preventDefault(); e.stopPropagation();
            if (picked.every((x) => x.kind === 'feeder')) onMenu(several, 'copy'); else onStatus?.('Boards are copied one at a time: pick the loads only, or select one board');
            return;
          }
        }
        if (menuFor && !menu && !(e.target as HTMLElement).closest('input,select,textarea,button,[contenteditable="true"]')) {
          const sel = selectedTarget();
          if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') { e.preventDefault(); openMenuAtSelection(); return; }
          if (sel && onMenu && !e.shiftKey) {
            if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); runMenu(sel, 'zoom'); return; }
            if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); runMenu(sel, 'order', e.key === 'ArrowLeft' ? 'left' : 'right'); return; }
            if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'd' || e.key === 'D')) { e.preventDefault(); runMenu(sel, 'duplicate'); return; }
            if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'm' || e.key === 'M')) { e.preventDefault(); if (asGroup(sel).kind === 'dbgroup') runMenu(sel, 'move'); else startMove(sel); return; }
          }
        }
        // Keyboard zoom and pan while the drawing (or a board or circuit on it) has focus; not in text boxes or buttons.
        if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input,select,textarea,button,[contenteditable="true"]')) return;
        const k = viewKey(e);
        if (!k) return;
        e.preventDefault();
        if (k === 'in') zoom(1 / KEY_STEP);
        else if (k === 'out') zoom(KEY_STEP);
        else if (k === 'fit') setVb(full);
        else if (k === 'grid') nextGrid();
        else moveVb((v) => ({ ...v, x: v.x + k.pan[0] * v.w * PAN_STEP, y: v.y + k.pan[1] * v.h * PAN_STEP }));
      }}
      style={{ ...(resizable && !fullScreen && (height ?? autoHeight) ? { height: height ?? autoHeight } : {}), ...(lodLevel === ' lod-far' ? { '--lod-fs': lodFont(pxPerUnit) } : {}) } as CSSProperties}
    >
      {shown && (
        <div className="sd-shown" role="group" aria-label={`Showing ${shown.name}`}>
          <span>Showing <b>{shown.name}</b>{shown.detail && <span className="m"> · {shown.detail}</span>}</span>
          <span>{shown.counts}</span>
          {(shown.prev || shown.next) && <>
            <button className="chip" disabled={!shown.prev} onClick={shown.prev?.go} aria-label="Previous" title={shown.prev ? `Show ${shown.prev.name}` : undefined}>◀</button>
            <button className="chip" disabled={!shown.next} onClick={shown.next?.go} aria-label="Next" title={shown.next ? `Show ${shown.next.name}` : undefined}>▶</button>
          </>}
          <button className="chip" onClick={shown.onShowAll} title="Draw the whole network">Show all</button>
        </div>
      )}
      {ghostBoardCount > 0 && (
        <div className="sld-ghost-label" role="status">
          Preview · {ghostBoardCount} {ghostBoardCount === 1 ? 'board' : 'boards'} · not created yet
        </div>
      )}
      <div className="sysdiag-tools" role="toolbar" aria-label="Diagram tools" data-doc-id="sld-display-tools">
        {(onDrawing || lod) && (
          <div className="sd-group" role="group" aria-label="Drawing">
            <span className="sd-cap">Drawing</span>
            {onDrawing && <button className={`chip${project.drawing?.cableLabels === 'ref' ? ' on' : ''}`} aria-pressed={project.drawing?.cableLabels === 'ref'} onClick={() => onDrawing({ cableLabels: project.drawing?.cableLabels === 'ref' ? undefined : 'ref' })} title="Cable text as reference numbers (CABLE SCHEDULE legend). Off: full description on screen; drawing sheets switch to numbers by themselves when crowded.">Cable no.</button>}
            {lod && <button className={`chip${detail === 'all' ? ' on' : ''}`} onClick={toggleDetail} aria-pressed={detail === 'all'}
              title={detail === 'auto' ? 'Text follows the zoom: names only when zoomed out, ratings and cables closer in. Click to always show all text.' : 'All text shown at every zoom. Click to let the text follow the zoom.'}>
              {detail === 'auto' ? 'Text: Auto' : 'Text: All'}
            </button>}
          </div>
        )}
        <div className="sd-group" role="group" aria-label="View">
          <span className="sd-cap">View</span>
          <button className="chip" onClick={nextGrid} title={`Grid: ${grid === 'lines' ? 'lines' : grid === 'dots' ? 'dots' : 'none'} — click for ${grid === 'lines' ? 'dots' : grid === 'dots' ? 'none' : 'lines'}`} aria-label={`Grid: ${grid}`}>
            {grid === 'lines' ? <Grid3x3 size={15} aria-hidden /> : grid === 'dots' ? <Grip size={15} aria-hidden /> : <Square size={15} aria-hidden />}
          </button>
          <button className="chip" onClick={() => zoom(1.25)} aria-label="Zoom out" title="Zoom out (−, or the mouse wheel)"><ZoomOut size={15} aria-hidden /></button>
          <button className="chip" onClick={() => zoom(1 / 1.25)} aria-label="Zoom in" title="Zoom in (+, or the mouse wheel)"><ZoomIn size={15} aria-hidden /></button>
          <button className="chip" onClick={() => setVb(full)} aria-label="Fit the drawing" title="Fit the whole drawing (F or 0, or double-click the wheel)"><Scan size={15} aria-hidden /></button>
          {onToggleFullScreen && <button className="chip" onClick={onToggleFullScreen} aria-label={fullScreen ? 'Exit full screen' : 'Full screen'} title={fullScreen ? 'Exit full screen (Esc)' : 'Full screen'}>{fullScreen ? <Minimize2 size={15} aria-hidden /> : <Maximize2 size={15} aria-hidden />}</button>}
        </div>
      </div>
      {lodLevel && (
        <div className="lod-hint" role="status">
          {lodLevel === ' lod-far' ? 'Zoomed out: names only' : 'Zoomed out: cables and results hidden'} — zoom in to see more, or
          <button className="linkish" onClick={toggleDetail}>show all text</button>
        </div>
      )}
      {resizable && !fullScreen && (
        <div className="sysdiag-resize" onPointerDown={startResize} onDoubleClick={() => { setHeight(undefined); try { localStorage.removeItem('sld.height'); } catch { /* ignore */ } }} title="Drag to make the drawing taller or shorter — double-click for the default height" />
      )}
      <svg
        ref={svgRef}
        data-w={W}
        data-h={H}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        role="img"
        aria-label={`Single line diagram of ${project.name}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={onContextMenu}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
        onAuxClick={(e) => { if (isFitClick(e)) setVb(full); }}
        onPointerLeave={(e) => { onPointerUp(e); if (armed) { setHover(null); setInsertAt(null); } if (moveTool) { setMoveAt(null); setHover(null); } }}
        onClickCapture={(e) => (moveTool ? clickMove(e) : placeArmed(e))}
        onClick={(e) => {
          if (e.shiftKey || winDone.current || drag.current?.moved) return;
          if (picked.length) setPicked([]);
          if (onSelectNone && !armed && !moveTool && tool !== 'pan' && !(e.target as Element).closest('g.fd, g.bd, g.tx, g.tie, g.spare-way, g.icon, g.sheet-outline, [data-lv-id]')) onSelectNone();
        }}
        {...dnd({ type: 'canvas' }, 'canvas')}
        onDragLeave={(e) => { if (!svgRef.current?.contains(e.relatedTarget as Node)) { setHover(null); setInsertAt(null); } }}
      >
        {/* Grid: in drawing units, so it pans and zooms with the drawing; not exported. */}
        {grid !== 'off' && (
          <g className="grid-bg" pointerEvents="none">
            <defs>
              <pattern id="sld-grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
                {grid === 'lines' ? <path d="M20 0H0V20" className="grid-minor" /> : <circle cx="0" cy="0" r="1.1" className="grid-dot" />}
              </pattern>
              <pattern id="sld-grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#sld-grid-minor)" />
                {grid === 'lines' && <path d="M100 0H0V100" className="grid-major" />}
              </pattern>
            </defs>
            <rect ref={gridRef} x={vb.x - vb.w * 2} y={vb.y - vb.h * 2} width={vb.w * 5} height={vb.h * 5} fill="url(#sld-grid-major)" />
          </g>
        )}

        {/* Utility and transformers: the ring arrangement once RMUs or substations are named, else one 11 kV
            line over the transformers (a main board on an authority LV supply has its own source). */}
        {main && mvRing && <MvRing geom={mvRing} faultPoints={faultPoints} faultIk={faultIk} selectedFault={selectedFaultId} rmuTitle={rmuTitle} sourceTitle={(g) => (g ? gridTitle(g) : undefined)}
          onEditRmu={onEditRmu ? (name) => edit(onEditRmu, name)() : undefined}
          onFrameOpen={shown?.overview && onMenu ? (name) => onMenu({ kind: 'substation', name }, 'part', partKey({ kind: 'substation', name })) : undefined} />}
        {main && !mvRing && mvSwb && mvRoots.some((r) => r.board.sourceKva) && (
          <g>
            <MvSwitchboard geom={mvSwb} sourceTitle={(g) => (g ? gridTitle(g) : undefined)} />
            {Math.max(mvSwb.ringFeedX, mvRight) - Math.min(mvSwb.ringFeedX, mvRoots[0].x) > 0.5 && (
              <line x1={Math.min(mvSwb.ringFeedX, mvRoots[0].x)} y1={50 + swbDy} x2={Math.max(mvSwb.ringFeedX, mvRight)} y2={50 + swbDy} className="ln mv" />
            )}
          </g>
        )}
        {main && !lvSide && !mvRing && !mvSwb && mvRoots.some((r) => r.board.sourceKva) && (
          <g>
            <circle cx={utilityX} cy="22" r="11" className="sym" />
            <path d={`M${utilityX - 5} 22 q2.5 -6 5 0 t5 0`} className="ln" />
            {hvGrid && <title>{gridTitle(hvGrid)}</title>}
            <text className="b" x={utilityX + 18} y="20">{hvGrid ? hvGrid.operator || hvGrid.name : 'MV source'}</text>
            <text className="m" x={utilityX + 18} y="34">{hvGrid ? gridLabel(hvGrid) : '11 kV'}</text>
            {mvRight > mvRoots[0].x && (
              <line x1={mvRoots[0].x} y1="50" x2={mvRight} y2="50" className="ln mv" />
            )}
            <line x1={utilityX} y1="33" x2={utilityX} y2="50" className="ln mv" />
          </g>
        )}

        {layout.roots.map((r) => r.board.upstreamId ? (() => {
          // Part of the network (a study report's scope): the board is fed
          // from a board that isn't drawn, or that is drawn apart from it (separate boards).
          const flag = feedFlag(calcProject ?? whole, r.board, sc, fromSheet?.[r.board.id]), sheet = fromSheet?.[r.board.id];
          const lines = [...(flag.way ? [`WAY ${flag.way}`] : []), ...flag.sheet];
          const { top, foot } = flagBox(r, flag);
          return (
            <g key={`from-${r.board.id}`} className="from-up">
              <title>{`${r.board.id} is fed from ${flag.board}${flag.way ? `, way ${flag.way}` : ''}${sheet ? `, sheet ${sheet}` : ''}`}</title>
              <path d={`M${r.x - flag.w / 2} ${top} H${r.x + flag.w / 2} V${foot} L${r.x} ${foot + FLAG_TIP} L${r.x - flag.w / 2} ${foot} Z`} className="sym" />
              <line x1={r.x} y1={foot + FLAG_TIP} x2={r.x} y2={r.headY - 58} className="ln" />
              <text className="b" x={r.x} y={top + 14} textAnchor="middle" style={{ fontSize: 12 }}>{flag.board}</text>
              {lines.map((t, i) => <text key={t} x={r.x} y={top + 14 + FLAG_LINE * (i + 1)} textAnchor="middle">{t}</text>)}
              {flag.beside.map((t, i) => <text key={i} className={i ? 'm' : 'b'} x={r.x + flag.w / 2 + FLAG_GAP} y={top + 14 + 14 * i}>{t}</text>)}
            </g>
          );
        })() : supplyMode(r.board) === 'unset' ? (() => {
          // No transformer, no supply, no RMU or substation: a dashed stub that says so.
          const sp = supplyPoint(whole, r.board, true)!;
          return (
            <g key={`sup-${r.board.id}`} className="tx" data-lv-id={`board:${r.board.id}`} onDoubleClick={edit(onEditBoard, r.board.id)}>
              <title>{sp.tooltip}</title>
              <line x1={r.x} y1={40 + mvDy} x2={r.x} y2={r.headY - 58} className="ln" strokeDasharray="5 3" />
              <path d={`M${r.x - 7} ${40 + mvDy} H${r.x + 7}`} className="ln" strokeDasharray="5 3" />
              <text className="b" x={r.x + 14} y={46 + mvDy}>{sp.title}</text>
              {sp.lines.map((t, i) => <text key={i} className="m" x={r.x + 14} y={60 + mvDy + 14 * i}>{t}</text>)}
              <text className="m" {...voltsAt(r, 72)} textAnchor="end">{boardVoltageV(whole, r.board.id)} V</text>
            </g>
          );
        })() : !r.board.sourceKva && r.board.supply ? (() => {
          const sp = supplyPoint(whole, r.board, true)!;
          if (sp.mode === 'board') return (
            // Fed from a board outside this project: a continuation marker, as for a board above that is not drawn.
            <g key={`sup-${r.board.id}`} className="tx from-up" data-lv-id={`board:${r.board.id}`} onDoubleClick={edit(onEditBoard, r.board.id)}>
              <title>{sp.tooltip}</title>
              <line x1={r.x} y1={14 + mvDy} x2={r.x} y2={r.headY - 58} className="ln" />
              <path d={`M${r.x - 7} ${60 + mvDy} L${r.x} ${72 + mvDy} L${r.x + 7} ${60 + mvDy}`} className="ln" />
              <text className="b" x={r.x + 14} y={20 + mvDy}>{sp.title}</text>
              {sp.lines.map((t, i) => <text key={i} className="m" x={r.x + 14} y={34 + mvDy + 14 * i}>{t}</text>)}
              <text className="m" {...voltsAt(r, 72)} textAnchor="end">{boardVoltageV(whole, r.board.id)} V</text>
            </g>
          );
          return (
            <g key={`sup-${r.board.id}`} className="tx" data-lv-id={`board:${r.board.id}`} onDoubleClick={edit(onEditBoard, r.board.id)}>
              <title>{sp.tooltip}</title>
              {/* Its own source, off the 11 kV side. */}
              <SourceSym kind={sp.kind} x={r.x} y={22 + mvDy} />
              <text className="b" x={r.x + 18} y={20 + mvDy}>{sp.title}</text>
              {sp.meter ? (
                <>
                  <rect x={r.x - 16} y={52 + mvDy} width={32} height={26} rx={3} className="sym" />
                  <text className="b" x={r.x} y={69 + mvDy} textAnchor="middle" style={{ fontSize: 10 }}>kWh</text>
                  {sp.lines.map((t, i) => <text key={i} className="m" x={r.x + 24} y={76 + mvDy + 14 * i}>{t}</text>)}
                  <line x1={r.x} y1={33 + mvDy} x2={r.x} y2={52 + mvDy} className="ln" />
                  <line x1={r.x} y1={78 + mvDy} x2={r.x} y2={r.headY - 58} className="ln" />
                </>
              ) : (
                <>
                  {sp.lines.map((t, i) => <text key={i} className="m" x={r.x + 18} y={34 + mvDy + 14 * i}>{t}</text>)}
                  <line x1={r.x} y1={33 + mvDy} x2={r.x} y2={r.headY - 58} className="ln" />
                </>
              )}
              <text className="m" {...voltsAt(r, 72)} textAnchor="end">{boardVoltageV(whole, r.board.id)} V</text>
            </g>
          );
        })() : (() => {
          // The connection to its board on a line of its own, the others one up: clear of the earths under the symbol.
          const txNote = r.board.existing || scenario?.outage ? undefined : transformerNote(whole, r.board), noteDy = mvDy - (txNote ? 13 : 0);
          return (
          <g key={`tx-${r.board.id}`} className={`tx${r.board.existing ? ' existing' : ''}`} data-lv-id={`board:${r.board.id}`} data-drop={mvRing ? `tx:${r.board.id}` : undefined} onDoubleClick={edit(onEditBoard, r.board.id)}>
            <title>Double-click to edit the transformer</title>
            {!mvRing && !sharedFeed.has(r.board.id) && <line x1={r.x} y1={50 + swbDy} x2={r.x} y2={78 + mvDy} className="ln mv" />}
            <Sym id="tx" x={r.x} y={102 + mvDy} s={SYM_SCALE.source} />
            <text className="b" x={r.x + 24} y={86 + noteDy}>{`${txName(whole, r.board.id) ?? 'Transformer'}${r.board.existing ? ' — EXISTING' : ''}`}</text>
            <text className="m" x={r.x + 24} y={100 + noteDy}>
              {r.board.sourceKva ? `${r.board.sourceKva} kVA · ${r.board.sourceImpedancePct ?? '—'}% Z` : 'no source data'}
            </text>
            {r.board.sourceKva && <text className="m" x={r.x + 24} y={113 + noteDy}>{`${r.board.vectorGroup ?? 'Dyn11'} · ${txRatio(whole, r.board)}`}</text>}
            {txNote && <text className="m" x={r.x + 24} y={113 + mvDy}>{txNote}</text>}
            {r.board.existing && recordedText(whole, r.board) && <text className="m" x={r.x + 24} y={127 + mvDy}>{recordedText(whole, r.board)}</text>}
            <line x1={r.x} y1={126 + mvDy} x2={r.x} y2={r.headY - 58} className="ln" />
            <text className="m" {...voltsAt(r, 96)} textAnchor="end">{boardVoltageV(whole, r.board.id)} V</text>
            {scenario?.outage?.failedId === r.board.id && (
              <g className="failed-tx">
                <line x1={r.x - 20} y1={78 + mvDy} x2={r.x + 20} y2={126 + mvDy} />
                <line x1={r.x + 20} y1={78 + mvDy} x2={r.x - 20} y2={126 + mvDy} />
                <text x={r.x + 24} y={114 + mvDy} className="res bad">FAILED</text>
              </g>
            )}
            {(() => {
              const t = scenario?.outage?.transformers.find((x) => x.boardId === r.board.id);
              if (!t) return null;
              return <text x={r.x + 24} y={114 + mvDy} className={`res ${t.loadingPct > 100 ? 'bad' : t.loadingPct > 80 ? 'warn' : 'ok'}`}>{fmtFixed(t.loadingPct, 0)}% loaded ({fmtFixed(t.demandKva, 0)} kVA)</text>;
            })()}
          </g>
          );
        })())}

        {/* The LV tab: a tag over each transformer names what feeds it; transformers on one RMU share the tag, each on its own cable from it. */}
        {feedGroups.map(({ text, roots }) => {
          const w = mvTagWidth(text), first = roots[0], x1 = first.x, x2 = roots[roots.length - 1].x;
          // An odd number: over the middle transformer, whose cable then drops straight down.
          const cx = roots.length % 2 ? roots[(roots.length - 1) / 2].x : (x1 + x2) / 2;
          const open = onOpenMv && screenMarks ? () => onOpenMv(standbys.find((p) => p.s.id === first.board.id)?.left.board.id ?? first.board.id) : undefined;
          return (
            <g key={`mv-from-${first.board.id}`} className="tx">
              {roots.length > 1 && mvFeedLines(roots.map((r) => r.x), cx, w, 78 + mvDy).map((d, i) => <path key={roots[i].board.id} d={d} className="ln mv mv-way" />)}
              <g className={`mv-from${open ? ' link' : ''}`} {...(open ? {
                role: 'button', tabIndex: 0, 'aria-label': `${text}: open on MV`,
                onClick: (e: ReactMouseEvent) => { e.stopPropagation(); open(); }, onDoubleClick: (e: ReactMouseEvent) => e.stopPropagation(),
                onKeyDown: (e: ReactKeyboardEvent) => { if (e.key === 'Enter') { e.stopPropagation(); open(); } }
              } : {})}>
                {open && <title>Click to open it on the MV tab</title>}
                <rect x={cx - w / 2} y={26} width={w} height={24} rx={3} className="sym" />
                <text className="b" x={cx} y={42} textAnchor="middle">{text}</text>
              </g>
            </g>
          );
        })}

        {/* Main earthing: the transformer's neutral and body earths (separate pits, never joined) and
            the linked LV earth pits wired through a test link to the main board's MET. IEC 60364-5-54 / BS 7430. */}
        {layout.roots.map((r) => {
          const b = r.board;
          if (!hasEarthPits(b)) return null;
          const tx = !!b.sourceKva && !b.upstreamId; // own transformer (an authority supply has none to draw)
          const mm = earthConductorOf(whole, b);
          // Pit count and electrode from the earthing plan unless this board sets its own.
          const lvIds = earthPits.get(`lv:${b.id}`);
          const pits = lvPitCount(b, earthPits);
          if (pits <= 0) return null;
          const el = b.earthing?.electrodeM ?? project.earthingPlan?.electrodeM ?? 3;
          const sp = b.earthing?.spacingM ?? 6;
          const ids = lvIds?.length === pits ? ` · ${lvIds.join(', ')}` : '';
          // Keep the LV earth detail above the panel header, clear of the instruments and
          // incomer annotations inside the panel. A framed DEWA panel keeps the original rows (the
          // frame head has the room). Unframed (standard style, or a DEWA main board with no
          // outgoing panels) the root bus drops (rootExtraY) and the detail takes its own band
          // between the transformer's earth labels (ending at y 150) and the incomer device, wholly
          // left of the incomer line (the layout leads the root by its width): notes under the
          // header, the test link at the right end, and the MET conductor dropping straight down
          // to a MET bar under the detail, left of the incomer column.
          const nb = nameBox(b, { ...r, busY: r.headY }), y1 = nb.top;
          const framed = !r.terminal;
          const oy = framed ? y1 - 82 : r.busY - 190;
          // More rows in the name box, with a protection unit at the incomer, lift the panel frame into the labels under the transformer's earths: they stand beside the symbols then.
          const earthText = (x: number, side: -1 | 1) => (framed && (jointOf.get(b.id)?.top ?? y1) < 149 + mvDy
            ? { x: x + side * 10, y: 136 + mvDy, textAnchor: side < 0 ? 'end' as const : 'start' as const }
            : { x, y: 146 + mvDy, textAnchor: 'middle' as const });
          const detailW = framed ? nb.w : earthDetailWidth(whole, b, pits, lvIds);
          const ox = framed ? r.busX1 - 2 : r.x - EARTH_DETAIL_GAP - detailW;
          // Unframed, the electrode note takes two lines: the link and pits sit one line lower.
          const pitTop = framed ? 22 : 50;
          const noteY = framed ? 65 : 18;
          const linkY = oy + (framed ? 16 : 45);
          const arrowY = oy + (framed ? 56 : 84);
          // Unframed, the test link stands left of the voltage label, and the last pit keeps clear of it.
          const testX = framed ? ox + detailW - 8 : r.x - EARTH_TL_IN;
          const pitPitch = pits > 1 ? Math.min(60, Math.max(24, (framed ? detailW - 28 : r.x - EARTH_PITS_IN - ox - 14) / (pits - 1))) : 0;
          const pitStart = pits > 1 ? ox + 14 : framed ? ox + Math.min(35, detailW / 2) : Math.min(ox + 35, r.x - EARTH_PITS_IN);
          const pitXs = Array.from({ length: pits }, (_, n) => pitStart + n * pitPitch);
          // MET: inside the main board frame, or (standard style and a DEWA main board with no
          // outgoing panels) under the detail, ending left of the incomer's result rows, and
          // dropped below the incomer's voltage label where it would run through it.
          const metX1 = framed ? r.busX1 - 7 + nb.w + 13 : r.x - MET_FROM;
          const metX2 = framed ? metX1 + 50 : r.x - MET_TO;
          const voltY = b.upstreamId ? undefined : r.headY - (supplyMode(b) === 'source' || supplyMode(b) === 'board' || supplyMode(b) === 'unset' ? 72 : 96); // as drawn at the root's head
          const metAt = oy + 90;
          const metY = framed ? y1 + 20 : voltY !== undefined && metAt > voltY - 13 && metAt < voltY + 5 ? voltY + 10 : metAt;
          const metMid = metX1 + 25;
          const gnd = (x: number, y: number) => (
            <>
              <line x1={x - 7} y1={y} x2={x + 7} y2={y} className="ln" />
              <line x1={x - 4.5} y1={y + 3} x2={x + 4.5} y2={y + 3} className="ln" />
              <line x1={x - 2} y1={y + 6} x2={x + 2} y2={y + 6} className="ln" />
            </>
          );
          const rod = (x: number, top = oy + pitTop) => (
            <g key={x} className="earth-electrode">
              <rect x={x - 7} y={top} width="14" height="10" className="sym" />
              <line x1={x} y1={top + 5} x2={x} y2={top + 24} className="ln" />
              {gnd(x, top + 24)}
            </g>
          );
          const nIds = pitIds(`txn:${b.id}`), bIds = pitIds(`txb:${b.id}`);
          // DEWA framed main board: a vertical MET inside the frame under the name box, and one
          // conductor per pit, evenly spaced along the MET, leaving the frame to its own test link
          // and turning down to its pit. The pits stand side by side outside the frame, on the left,
          // in the room the layout keeps there (earthLead), so the spacing reads horizontally.
          const column = earthLead.has(b.id), joint = jointOf.get(b.id);
          /** In a joined panel: the MET at its section's left end, under the busbar, and the pits under the frame, the nearest straight
           * below it and the others to its left, each on its own conductor and test link. The notes stand left of them. */
          const jointDetail = ({ foot, firstTl }: { foot: number; firstTl: number }) => {
            const at = r.frame!.x1 - jointShift(r) + JOINT_MET_IN, metY = foot - 20;
            const back = (i: number) => pits - 1 - i, step = Math.min(6, 11 / Math.max(1, pits - 1));
            const px = (i: number) => at - back(i) * PIT_PITCH;
            const tlY = foot + 8 + (pits - 1) * 4, top = tlY + 14, arrowY = top + 38;
            const right = px(0) - JOINT_NOTE_GAP, colW = textWidth(pitHeading(pits), 8, true) + 2, chars = Math.floor(colW / 4.3);
            const notes = [...wrapText(`1C ${mm}mm² CU/PVC EACH`, chars, 2), ...wrapText(`MIN. ${el} m ELECTRODE WITH INSPECTION PIT AND COVER`, chars, 3)];
            return (
              <>
                <text x={right} y={foot + 14} textAnchor="end" className="acc-t b" data-fit-width={colW} data-dxf-max-width={colW}>{pitHeading(pits)}</text>
                {notes.map((t, i) => <text key={i} x={right} y={foot + 25 + i * 9} textAnchor="end" className="acc-t" style={{ fontSize: 7.5 }} data-fit-width={colW} data-dxf-max-width={colW}>{t}</text>)}
                {pitXs.map((_, i) => {
                  const x = px(i), from = at - back(i) * step;
                  return (
                    <g key={`pit-${i}`}>
                      {/* The furthest turns highest, so none crosses another. */}
                      <path d={back(i) ? `M${from} ${metY} V${foot + 4 + i * 4} H${x} V${tlY}` : `M${x} ${metY} V${tlY}`} className="ln earth-to-met" />
                      <rect x={x - 5} y={tlY} width="10" height="8" className="sym test-link" />
                      <text x={x + 8} y={tlY + 7} className="acc-t test-link-label" style={{ fontSize: 6.5 }}>{`TL${firstTl + i}`}</text>
                      <line x1={x} y1={tlY + 8} x2={x} y2={top} className="ln earth-pit-link" />
                      {rod(x, top)}
                      {lvIds?.length === pits && <text x={x - 10} y={top + 8} textAnchor="end" className="acc-t" style={{ fontSize: 7 }}>{lvIds[i]}</text>}
                    </g>
                  );
                })}
                {pits > 1 && (
                  <>
                    <line x1={px(0)} y1={arrowY} x2={px(pits - 1)} y2={arrowY} className="ln" />
                    <path d={`M${px(0)} ${arrowY} l5 -2.5 v5 z M${px(pits - 1)} ${arrowY} l-5 -2.5 v5 z`} className="dot" />
                    <text x={(px(0) + px(1)) / 2} y={arrowY - 3} textAnchor="middle" className="acc-t" style={{ fontSize: 7 }}>{sp.toFixed(1)} m (MIN)</text>
                  </>
                )}
                <line x1={at - 13} y1={metY} x2={at + 13} y2={metY} className="ln met-bar" />
                <text x={at - 9} y={metY - 5} className="acc-t b">MET</text>
              </>
            );
          };
          const lvDetail = () => {
            const fx = r.frame!.x1;
            const metX = fx + 12, metTop = y1 + 27 + nb.rows.length * 11, metBot = r.busY - 55;
            const shift = jointShift(r);
            const px = (i: number) => fx - PIT_NEAR - shift - (pits - 1 - i) * PIT_PITCH;
            const ly = (i: number) => metTop + ((i + 1) * (metBot - metTop)) / (pits + 1);
            const top = r.busY - 46, arrowY = r.busY - 8;
            const colX = fx - earthLead.get(b.id)! + 6, colW = fx - 6 - colX;
            const chars = Math.floor(colW / 4.3);
            const notes = [...wrapText(`1C ${mm}mm² CU/PVC EACH`, chars, 2), ...wrapText(`MIN. ${el} m ELECTRODE WITH INSPECTION PIT AND COVER`, chars, 3)];
            return (
              <>
                <text x={colX} y={y1 + 8} className="acc-t b" data-fit-width={colW} data-dxf-max-width={colW}>{pitHeading(pits)}</text>
                {notes.map((t, i) => <text key={i} x={colX} y={y1 + 19 + i * 9} className="acc-t" style={{ fontSize: 7.5 }} data-fit-width={colW} data-dxf-max-width={colW}>{t}</text>)}
                {pitXs.map((_, i) => {
                  const x = px(i), y = ly(i), tl = x + 17;
                  return (
                    <g key={`pit-${i}`}>
                      <path d={`M${metX} ${y} H${tl + 5}`} className="ln earth-to-met" />
                      <rect x={tl - 5} y={y - 4} width="10" height="8" className="sym test-link" />
                      <text x={tl} y={y + 12} textAnchor="middle" className="acc-t test-link-label" style={{ fontSize: 6.5 }}>{`TL${i + 1}`}</text>
                      <path d={`M${tl - 5} ${y} H${x} V${top}`} className="ln earth-pit-link" />
                      {rod(x, top)}
                      {lvIds?.length === pits && <text x={x - 10} y={top + 8} textAnchor="end" className="acc-t" style={{ fontSize: 7 }}>{lvIds[i]}</text>}
                    </g>
                  );
                })}
                {pits > 1 && (
                  <>
                    <line x1={px(0)} y1={arrowY} x2={px(pits - 1)} y2={arrowY} className="ln" />
                    <path d={`M${px(0)} ${arrowY} l5 -2.5 v5 z M${px(pits - 1)} ${arrowY} l-5 -2.5 v5 z`} className="dot" />
                    <text x={(px(0) + px(1)) / 2} y={arrowY - 3} textAnchor="middle" className="acc-t" style={{ fontSize: 7 }}>{sp.toFixed(1)} m (MIN)</text>
                  </>
                )}
                <line x1={metX} y1={metTop} x2={metX} y2={metBot} className="ln met-bar" />
                <text x={metX + 4} y={metTop + 7} className="acc-t b">MET</text>
              </>
            );
          };
          return (
            <g key={`earth-${b.id}`} className="acc earth-pit" data-board-id={b.id}>
              <title>{`${b.id} main earthing: ${pits} earth pits${ids}, ${el} m electrodes, min. ${sp} m apart, 1C ${mm} mm² Cu/PVC from the MET ${column ? 'to each pit through its own test link' : 'through the test link to the linked pits'}${tx ? '; transformer neutral to its own pit; tank / body earth bar to the RMU earth bar (RMU body-earth pits); neutral and body not interconnected' : ''}`}</title>
              {tx && (
                <g className="tx-earth">
                  {/* Neutral (star point) to its own pit, on the left */}
                  <circle cx={r.x - 13.5} cy={112.5 + mvDy} r="1.8" className="dot" />
                  <path d={`M${r.x - 13.5} ${112.5 + mvDy} H${r.x - 36} V${130 + mvDy}`} className="ln" />
                  {gnd(r.x - 36, 130 + mvDy)}
                  <text {...earthText(r.x - 36, -1)} className="acc-t" data-print-halo style={{ fontSize: 7 }}>{`N EARTH${nIds ? ` · ${nIds}` : ''}`}</text>
                  {/* Tank / body earth (via the RMU earth bar to the RMU pits unless it has its own), on the right under the rating text */}
                  <rect x={r.x - 18} y={74 + mvDy} width="36" height="56" className="ln interlock" fill="none" />
                  <path d={`M${r.x + 18} ${120 + mvDy} H${r.x + 44} V${130 + mvDy}`} className="ln" />
                  {gnd(r.x + 44, 130 + mvDy)}
                  <text {...earthText(r.x + 44, 1)} className="acc-t" data-print-halo style={{ fontSize: 7 }}>{`BODY EARTH${bIds ? ` · ${bIds}` : ''}`}</text>
                </g>
              )}
              {column ? (joint ? jointDetail(joint) : lvDetail()) : (<>
              <text x={ox} y={oy + 8} className="acc-t b" data-fit-width={detailW} data-dxf-max-width={detailW}>{`LV EARTH PITS (${pits} NO.)${ids}`}</text>
              {/* Pits join at one test link. From the link to the MET there is one conductor and one 90° bend. */}
              {pitXs.map((x) => <line key={`pit-link-${x}`} x1={x} y1={oy + pitTop} x2={x} y2={linkY} className="ln" />)}
              {pitXs.length > 0 && <line x1={pitXs[0]} y1={linkY} x2={testX - 5} y2={linkY} className="ln earth-pit-link" />}
              <rect x={testX - 5} y={linkY - 4} width="10" height="8" className="sym test-link" />
              <text x={testX + (framed ? 9 : 4)} y={linkY + (framed ? 13 : 12)} className="acc-t test-link-label" style={{ fontSize: 7 }}>TL</text>
              <path d={framed ? `M${testX + 5} ${linkY} H${metMid} V${metY}` : `M${testX} ${linkY + 4} V${metY}`} className="ln earth-to-met" />
              {pitXs.map((x) => rod(x))}
              {pitXs.length > 1 && (
                <>
                  <line x1={pitXs[0]} y1={arrowY} x2={pitXs[pitXs.length - 1]} y2={arrowY} className="ln" />
                  <path d={`M${pitXs[0]} ${arrowY} l5 -2.5 v5 z M${pitXs[pitXs.length - 1]} ${arrowY} l-5 -2.5 v5 z`} className="dot" />
                  {/* Framed, the spacing reads above its line; unframed, below it, clear of the earth symbols (pits can stand 24 apart). */}
                  <text x={(pitXs[0] + pitXs[pitXs.length - 1]) / 2} y={framed ? arrowY - 2 : arrowY + 8} textAnchor="middle" className="acc-t" style={{ fontSize: 7 }}>{sp.toFixed(1)} m (MIN)</text>
                </>
              )}
              {/* Unframed, a dashed frame marks the earth pit location: the pits and their spacing, outside the board. */}
              {!framed && pitXs.length > 0 && (
                <rect x={pitXs[0] - PIT_ZONE_PAD} y={oy + pitTop - 3} width={pitXs[pitXs.length - 1] - pitXs[0] + 2 * PIT_ZONE_PAD}
                  height={(pitXs.length > 1 ? arrowY + 12 : oy + pitTop + 34) - (oy + pitTop - 3)} className="ln interlock earth-pit-zone" fill="none" />
              )}
              <text x={ox} y={oy + noteY} className="acc-t" style={{ fontSize: 7.5 }} data-fit-width={detailW} data-dxf-max-width={detailW}>1C {mm}mm² CU/PVC</text>
              {electrodeNote(el).map((t, i) => <text key={i} x={ox} y={oy + noteY + 9 * (i + 1)} className="acc-t" style={{ fontSize: 7.5 }} data-fit-width={detailW} data-dxf-max-width={detailW}>{t}</text>)}
              {/* Main earthing terminal in the main board */}
              <line x1={metX1} y1={metY} x2={metX2} y2={metY} className="ln met-bar" />
              {framed
                ? <text x={metX1 + 54} y={metY + 3} className="acc-t b">MET</text>
                : <text x={metX1 - 4} y={metY + 3} textAnchor="end" className="acc-t b">MET</text>}
              </>)}
            </g>
          );
        })}

        {/* Main boards joined by bus couplers: one panel, one frame round it, and a line on each side of every coupler's section. */}
        {joints.map(({ ns, end, x1, top, foot }) => (
          <g key={`joint-${ns[0].board.id}`} className="panel-joint" data-boards={ns.map((n) => n.board.id).join(' ')}>
            <rect x={x1} y={top} width={(end ?? ns[ns.length - 1].frame!.x2) - x1} height={foot - top} className="frame-ln" />
            {[...ns.slice(1).flatMap((n, i) => [ns[i].frame!.x2, n.frame!.x1 - jointShift(n)]), ...(end === undefined ? [] : [ns[ns.length - 1].frame!.x2])].map((x) => <line key={x} x1={x} y1={top} x2={x} y2={foot} className="frame-ln" />)}
          </g>
        ))}

        {/* Bus couplers between main boards: normally open (closed when a transformer is out) or normally closed (transformers in parallel) */}
        {(project.ties ?? []).map((t) => {
          const at = tieAt(t);
          if (!at) return null;
          const { y, x1, x2, mx } = at;
          const run = scenario?.outage?.tie?.id === t.id ? scenario.outage.tie : undefined;
          const shut = !!run || !!t.closed;
          return (
            <g key={t.id} className={`tie${run ? ' closed' : ''}`} data-tie={t.id} onClick={click(() => onEditTie?.(t.id))}>
              <title>{`${t.id}: bus coupler ${t.ratingA} A, ${run ? 'closed' : t.closed ? 'normally closed — transformers in parallel' : 'normally open'} — click to change or remove`}</title>
              <line x1={x1} y1={y} x2={mx - 9} y2={y} className="tie-ln" data-dxf-layer="BUSBAR" />
              <line x1={mx + 9} y1={y} x2={x2} y2={y} className="tie-ln" data-dxf-layer="BUSBAR" />
              <rect x={mx - 9} y={y - 9} width="18" height="18" rx="2" className="sym" />
              {shut ? <line x1={mx - 9} y1={y} x2={mx + 9} y2={y} className="ln" /> : <line x1={mx - 6} y1={y + 6} x2={mx + 6} y2={y - 6} className="ln" />}
              <text x={mx} y={y - 16} textAnchor="middle" className="b">{sc ? t.id : tieLabel(t)}</text>
              <text x={mx} y={y + (!sc && tieLock(whole, t) ? 21 : 24)} textAnchor="middle" className={run ? `res ${run.loadingPct > 100 ? 'bad' : run.loadingPct > 85 ? 'warn' : 'ok'}` : 'm'}>
                {run ? `CLOSED · ${fmtFixed(run.currentA, 0)} A (${fmtFixed(run.loadingPct, 0)}%)` : t.closed ? 'N/C' : 'N/O'}
              </text>
              {!sc && tieLock(whole, t)?.map((l, i) => <text key={l} x={mx} y={y + 31 + i * 10} textAnchor="middle" className="m tie-lock" style={{ fontSize: 10 }}>{l}</text>)}
            </g>
          );
        })}

        {/* Standby transformers: no board of their own, a normally open breaker to the busbar on each side, interlocked. */}
        {standbys.map(({ s, x, left, right, others }) => {
          const run = scenario?.outage?.standby?.id === s.id ? scenario.outage.standby : undefined, to = run ? scenario!.outage!.failedId : undefined;
          // The MV overview draws each main board as its name in a box: the breakers go to the boxes.
          const over = !!shown?.overview, y = over ? left.headY - 47 : left.busY, box = (n: RootNode) => Math.max(68, textWidth(n.board.id, 12, true) + 16) / 2;
          const arms = [{ n: left, at: right ? x - STANDBY_ARM : x, end: over ? left.x + box(left) : left.busX2 }, ...(right ? [{ n: right, at: x + STANDBY_ARM, end: over ? right.x - box(right) : right.busX1 }] : [])];
          const head = y - 50, cb = y - 27, on = (id: string) => to === id, dash = (live: boolean) => (live ? undefined : '5 3'), sb = standbyAsBoard(s), ty = 86 + mvDy;
          const state = run ? `CLOSED · ${fmtFixed(run.currentA, 0)} A (${fmtFixed((run.currentA / run.ratingA) * 100, 0)}%)` : STANDBY_STATE;
          return (
            <g key={s.id} className="tx tie standby-tx" data-standby={s.id} onClick={click(() => onEditStandby?.(s.id))}>
              <title>{`${s.id}: standby transformer ${s.sourceKva} kVA for ${s.boards.join(', ')}, ${run ? `feeding ${to}` : 'normally open, no load in normal running'} — click to change or remove`}</title>
              {!mvRing && !sharedFeed.has(s.id) && <line x1={x} y1={50 + swbDy} x2={x} y2={78 + mvDy} className="ln mv" />}
              <Sym id="tx" x={x} y={92 + mvDy} s={SYM_SCALE.load} />
              <text className="b" x={x + 24} y={ty}>{s.id}</text>
              <text className="m" x={x + 24} y={ty + 14}>{`${s.sourceKva} kVA · ${s.sourceImpedancePct ?? '—'}% Z`}</text>
              <text className="m" x={x + 24} y={ty + 27}>{`${s.vectorGroup ?? 'Dyn11'} · ${txRatio(whole, sb)}`}</text>
              <text className={run ? `res ${run.loadingPct > 100 ? 'bad' : run.loadingPct > 80 ? 'warn' : 'ok'}` : 'm'} x={x + 24} y={ty + 41}>{run ? `${fmtFixed(run.loadingPct, 0)}% loaded (${fmtFixed(run.demandKva, 0)} kVA)` : 'STANDBY'}</text>
              <line x1={x} y1={106 + mvDy} x2={x} y2={right ? head : cb - 9} className="ln" strokeDasharray={dash(!!run)} />
              {arms.map(({ n, at, end }) => {
                const live = on(n.board.id);
                return (
                  <g key={n.board.id} className={live ? 'tie closed' : undefined} data-standby-to={n.board.id}>
                    {right && <path d={`M${x} ${head} H${at} V${cb - 9}`} className="ln" strokeDasharray={dash(live)} />}
                    <rect x={at - 9} y={cb - 9} width="18" height="18" rx="2" className="sym" />
                    {live ? <line x1={at} y1={cb - 9} x2={at} y2={cb + 9} className="ln" /> : <line x1={at - 6} y1={cb + 6} x2={at + 6} y2={cb - 6} className="ln" />}
                    <path d={`M${at} ${cb + 9} V${y} H${end}`} className="tie-ln" fill="none" data-dxf-layer="BUSBAR" />
                  </g>
                );
              })}
              {right && <line x1={x - STANDBY_ARM + 9} y1={cb} x2={x + STANDBY_ARM - 9} y2={cb} className="ln" strokeDasharray="2 2" />}
              <text x={x} y={y + 18} textAnchor="middle" className="b">{sc ? s.id : standbyLabel(s)}</text>
              <text x={x} y={y + 31} textAnchor="middle" className={run ? `res ${run.currentA > run.ratingA ? 'bad' : 'ok'}` : 'm'}>{state}</text>
              {others.length > 0 && <text x={x} y={y + 42} textAnchor="middle" className="m" style={{ fontSize: 10 }}>{`also to ${others.join(', ')}`}</text>}
            </g>
          );
        })}

        {/* Show: a bus coupler to a main board not drawn, as a stub beside the busbar ("BC-1 to MDB-1 (TX-1)") */}
        {tieStubs.map((t) => {
          const r = layout.roots.find((x) => x.board.id === t.boardId);
          if (!r) return null;
          // From the busbar end; the coupler and label stand past the panel frame (DEWA style) and the LV earth pits
          // outside it, as a whole coupler's symbol does.
          const d = t.dir, y = r.busY, x0 = d < 0 ? r.busX1 : r.busX2;
          const edge = d < 0 ? (r.frame ? r.frame.x1 - (earthLead.has(r.board.id) ? earthLead.get(r.board.id)! + 7 : 0) : r.busX1) : (r.frame ? r.frame.x2 : r.busX2);
          const cx = edge + d * 21, end = edge + d * 52;
          const shut = !!t.tie.closed, other = t.tie.a === t.boardId ? t.tie.b : t.tie.a;
          return (
            <g key={`tie-stub-${t.tie.id}`} className="tie tie-stub" data-tie={t.tie.id} onClick={click(() => onEditTie?.(t.tie.id))}>
              <title>{`${t.tie.id}: bus coupler ${t.tie.ratingA} A to ${other}, ${shut ? 'normally closed' : 'normally open'} — ${other} is not drawn here`}</title>
              <line x1={x0} y1={y} x2={cx - d * 9} y2={y} className="tie-ln" data-dxf-layer="BUSBAR" />
              <rect x={cx - 9} y={y - 9} width="18" height="18" rx="2" className="sym" />
              {shut ? <line x1={cx - 9} y1={y} x2={cx + 9} y2={y} className="ln" /> : <line x1={cx - 6} y1={y + 6} x2={cx + 6} y2={y - 6} className="ln" />}
              <line x1={cx + d * 9} y1={y} x2={end} y2={y} className="tie-ln" data-dxf-layer="BUSBAR" />
              <circle cx={end + d * 2.2} cy={y} r="2.2" className="sym" />
              <text className="m" x={end + d * 8} y={y - 3} textAnchor={d < 0 ? 'end' : 'start'} style={{ fontSize: 10 }}>{t.text[0]}</text>
              {t.text.slice(1).map((l, i) => <text key={l} className="m" x={end + d * 8} y={y + 10 + i * 12} textAnchor={d < 0 ? 'end' : 'start'} style={{ fontSize: 10 }}>{l}</text>)}
            </g>
          );
        })}

        {/* Spares (breaker, nothing connected) and spaces (empty way) on a panel's busbar */}
        {layout.spares.map((n) => {
          if (sc) return null;
          if (cull && (n.x < viewX1 || n.x > viewX2)) return null;
          const w = n.way, y = n.busY;
          const poles = sparePoles(w);
          if (w.kind === 'space') return (
            <g key={`${n.boardId}:${w.id}`} className={`spare-way${off(n.boardId) ? ' off' : ''}`} role={onConvertSpare ? 'button' : undefined} tabIndex={onConvertSpare ? 0 : undefined}
              onClick={onConvertSpare ? click(() => onConvertSpare(n.boardId, w.id)) : undefined}
              onKeyDown={(e) => { if (onConvertSpare && e.key === 'Enter') { e.stopPropagation(); onConvertSpare(n.boardId, w.id); } }}>
              <title>{`${n.boardId}: space (empty way, no breaker) — click to convert it to a circuit, or manage it on the panel's schedule`}</title>
              <line x1={n.x} y1={y} x2={n.x} y2={y + 34} className="ln space-ln" />
              <text x={n.x + 10} y={y + 26} className="b">SPACE</text>
              <text x={n.x + 10} y={y + 39} className="acc-t">{poles} · no breaker</text>
            </g>
          );
          const board = project.boards.find((b) => b.id === n.boardId)!;
          const f = spareBreaker(board, w);
          return (
            <g key={`${n.boardId}:${w.id}`} className={`spare-way${off(n.boardId) ? ' off' : ''}`} role={onConvertSpare ? 'button' : undefined} tabIndex={onConvertSpare ? 0 : undefined}
              onClick={onConvertSpare ? click(() => onConvertSpare(n.boardId, w.id)) : undefined}
              onKeyDown={(e) => { if (onConvertSpare && e.key === 'Enter') { e.stopPropagation(); onConvertSpare(n.boardId, w.id); } }}>
              <title>{`${n.boardId}: spare ${w.ratingA} A ${poles} breaker (nothing connected) — click to convert it to a circuit, or manage it on the panel's schedule`}</title>
              <line x1={n.x} y1={y} x2={n.x} y2={y + 10} className="ln" />
              <SwitchSym x={n.x} y={y + 10} kind={switchKindOf(f)} s={SYM_SCALE.switch} />
              <line x1={n.x} y1={y + 34} x2={n.x} y2={y + 46} className="ln" />
              <text className="dev" x={n.x + 10} y={y + 28}>{spareText(w)}</text>
              <text x={n.x + 10} y={y + 42} className="b">SPARE</text>
            </g>
          );
        })}

        {/* Feeders: breaker, cable, then a load or a drop to a sub-board */}
        {layout.feeders.map((n) => {
          if (cull && (n.x < viewX1 || n.x > viewX2)) return null;
          const f = n.feeder;
          const supplyC = supply && SUPPLY_COLOR[supply.feeder(f)];
          const r = byFeeder.get(f.id);
          const grp = groupOf(f);
          const status = grp ? worst(grp.feeders.map((id) => byFeeder.get(id)?.status)) : r?.status ?? 'ok';
          const sel = f.id === selectedFeederId || (f.feedsBoardId ? pickedBoards.has(f.feedsBoardId) && (!!n.panelBoardId || boxedBoards.has(f.feedsBoardId)) : pickedLoads.has(f.id));
          const y = n.busY;
          // Below the breaker's text rows everything hangs lower on a board with an ELCB row (IEC symbols).
          const ex = elcbRowOf.get(f.boardId) ?? 0;
          const unit = elcbUnitOf(f);
          const endY = n.childBoardId ? (headOf.get(n.childBoardId) ?? y + layout.levelH) - 58 : y + 76 + ex;
          const tagY = 16; // the cable text takes two lines
          const cadSlot = cadSlots.get(f.id) ?? LEAF_W;
          const cadCableWidth = Math.max(1, cadSlot - (cableRefs ? 26 : 12) - 7);
          const cadDeviceWidth = Math.max(1, cadSlot - 26);
          const cable = cableLines(whole, f, cableRefs, grp?.lengths);
          const inlineTx = !!f.inlineTx && !!n.childBoardId; // short circuit study: a transformer on this incomer
          return (
            <g
              key={f.id}
              className={`fd ${sel ? 'sel' : ''}${dropCls(`fd:${f.id}`)}${off(f.boardId) ? ' off' : ''}${f.existing ? ' existing' : ''}${ghostSet?.has(f.id) ? ' sld-ghost' : ''}`}
              onMouseEnter={showCard('feeder', f.id)}
              onMouseLeave={leaveCard}
              {...dnd({ type: 'feeder', feederId: f.id }, `fd:${f.id}`)}
              data-drop={`fd:${f.id}`}
              data-lv-id={`feeder:${f.id}`}
              onPointerDown={grp ? undefined : startPick(n.childBoardId ? { kind: 'board', id: n.childBoardId } : { kind: 'feeder', id: f.id }, n.childBoardId ?? f.name ?? f.id)}
              onClick={itemClick(f.feedsBoardId ? { kind: 'board', id: f.feedsBoardId } : { kind: 'feeder', id: f.id }, () => onSelectFeeder(f.id))}
              onDoubleClick={edit(onEditFeeder, f.id)}
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' ? onSelectFeeder(f.id) : e.key === 'F2' && edit(onEditFeeder, f.id)())}
            >
              <title>{grp ? `${grp.ids.join(', ')}: equal DBs drawn as one — right-click for Show each DB` : `${f.id} — double-click to edit`}</title>
              {sc ? <line x1={n.x} y1={y} x2={n.x} y2={y + 34} className="ln" /> : <line x1={n.x} y1={y} x2={n.x} y2={y + 10} className="ln" />}
              {!sc && <FeederSwitchSym x={n.x} y={y + 10} f={f} s={SYM_SCALE.switch} />}
              {!sc && todoOf.get(`o:${f.id}`) && <TodoMark x={n.x} y={y + 18} todo={todoOf.get(`o:${f.id}`)!} />}
              {!sc && chain?.has(f.id) && (
                <rect x={n.x - 12} y={y + 6} width="24" height="32" rx="4" className={`disc-ring ${chain.get(f.id)}`}>
                  <title>{`Discrimination: ${chain.get(f.id) === 'ok' ? 'selective' : chain.get(f.id) === 'warn' ? 'partial' : 'not selective'}`}</title>
                </rect>
              )}
              {!sc && <text x={n.x + 10} y={y + 37} className="dev-k" data-dxf-max-width={cadDeviceWidth}>{icuText(f, true)}</text>}
              {!sc && <text x={n.x - 12} y={y + 12} textAnchor="end" className="acc-t way-no">{wayNo.get(f.id)}</text>}
              <line x1={n.x} y1={y + 34} x2={n.x} y2={inlineTx ? endY - 40 : endY} className={`ln ${status !== 'ok' ? status : ''}${cableTypeOf(whole, f).fireRated ? ' fr' : ''}${supplyC ? ' screen-c' : ''}`}
                style={supplyC ? { stroke: supplyC } : feederHeat(f.id) ? { stroke: feederHeat(f.id), strokeWidth: 3.5 } : undefined} />
              {inlineTx && f.inlineTx && (
                // A short circuit study's transformer in line: the library's transformer symbol on the cable, its data beside it.
                <g className="inltx" data-lv-id={`feeder:${f.id}`}>
                  <title>{`Transformer in line on ${f.id} — right-click to remove`}</title>
                  <Sym id="tx" x={n.x} y={endY - 26} s={SYM_SCALE.inlineTx} />
                  <line x1={n.x} y1={endY - 12} x2={n.x} y2={endY} className="ln" />
                  <text className="b" x={n.x + 24} y={endY - 30}>{`${f.inlineTx.sourceKva ?? '—'} kVA · ${f.inlineTx.sourceImpedancePct ?? '—'}% Z`}</text>
                  <text className="m" x={n.x + 24} y={endY - 17}>{`${f.inlineTx.vectorGroup ?? 'Dyn11'} · ${+(f.inlineTx.sourcePrimaryKv ?? boardVoltageV(whole, f.boardId) / 1000).toFixed(3)} / ${+(boardVoltageV(whole, f.feedsBoardId!) / 1000).toFixed(3)} kV`}</text>
                </g>
              )}
              {(faultPoints ?? []).filter((p) => p.feederId === f.id).map((p) => <FaultMark key={p.id} point={p} left ik={faultIk?.[p.id]} sel={selectedFaultId === p.id} x={n.x} y={y + 34 + (f.lengthM > 0 ? Math.min(1, Math.max(0, faultPointDistanceM(p, f) / f.lengthM)) : 1) * (endY - y - 34)} />)}
              {!sc && <text className="dev" x={n.x + 10} y={y + 26} data-dxf-max-width={cadDeviceWidth}>{`${grp ? `${grp.ids.length} × ` : ''}${breakerText(f, true)}`}</text>}
              <text
                className={`$"acc-t"${onPatchFeeder ? ' cable-lbl' : ''}`}
                style={{ fontSize: 9 }}
                x={n.x + 7}
                y={y + 60 + ex}
                data-dxf-max-width={cadCableWidth}
                data-dxf-dy={3}
                onPointerDown={(e) => onPatchFeeder && e.stopPropagation()}
                onClick={(e) => {
                  if (!onPatchFeeder || tool === 'pan') return;
                  e.stopPropagation();
                  const r = svgRef.current!.parentElement!.getBoundingClientRect();
                  editCable(f, e.clientX - r.left, e.clientY - r.top);
                }}
              >
                {onPatchFeeder && <title>Click to change the cable</title>}
                {vdView ? `${f.id} · ${cableSizeText(f)} · ${f.lengthM} m` : cable[0]}
                {fireRatedWarning(whole, f) && <tspan className="res warn"> ⚠ FR</tspan>}
              </text>
              {vdView?.du && vdRowOf(f.id) && (() => {
                // Design current and the cable's own drop: in the first row under the incomer's text, or in the load's slot below the cable text.
                const r = vdRowOf(f.id)!;
                return <text className={`res ${vdCls(r.totalPct, r.limitPct)}`} x={n.x + 7} y={n.childBoardId ? y + 72 + tagY + ex : y + 82 + ex} data-dxf-max-width={cadCableWidth}>{vdOwn(r)}</text>;
              })()}
              {cableRefs && (() => { const r = cableRefOf(whole, f); return (
                <g className="cable-ref"><title>{`Cable ${r.ref}: ${r.text}`}</title>
                  <circle cx={n.x - 13} cy={y + 66 + ex} r="7.5" className="cable-ref-c" />
                  <text x={n.x - 13} y={y + 69 + ex} textAnchor="middle" className="cable-ref-t">{r.ref}</text>
                  <text x={n.x + 7} y={y + 68 + ex} className="acc-t" style={{ fontSize: 8 }} data-dxf-max-width={cadCableWidth} data-dxf-dy={3}>{cable[1]}</text>
                </g>); })()}
              {!cableRefs && <text className="acc-t" style={{ fontSize: 9 }} x={n.x + 7} y={y + 70 + ex} data-dxf-max-width={cadCableWidth} data-dxf-dy={3}>{cable[1]}</text>}
              {/* Accessories on the feeder, top to bottom: earth leakage (its
                  rating goes with the breaker's), metering on the right above
                  the cable text, local isolator just above the load. */}
              {!sc && (() => {
                // Boxed devices on the feeder, to the left of the line (the cable text is on the right).
                const dev = sldDevices(f);
                // One compact column left of the line, top to bottom (cable-reference circles sit close in, so shift out).
                const shiftX = cableRefs ? 12 : 0;
                const box = (i: number, label: string, key: string) => {
                  const by = y + 21 + i * 12; // beside the breaker, clear of the panel frame's gland line
                  const w = label.length * 5.2 + 6;
                  const x1 = n.x - 8 - shiftX;
                  return (
                    <g className="acc" data-dxf-layer="DEVICE" key={key}>
                      <line x1={x1} y1={by + 5.5} x2={n.x} y2={by + 5.5} className="ln" />
                      <rect x={x1 - w} y={by} width={w} height="11" className="sym" />
                      <text x={x1 - w / 2} y={by + 8.5} textAnchor="middle" className="acc-t b" style={{ fontSize: 7.5 }}>{label}</text>
                    </g>
                  );
                };
                // IEC: an RCBO is drawn in the breaker slot, any other earth leakage as the ELCB unit under the
                // breaker's text, and the starter as its library symbol at the foot of the column.
                const starter = dev.starterType && !n.childBoardId ? dev.starterType : undefined;
                // IEC: library symbols at the foot of the column, 18 apart: the undervoltage relay, then the starter. A starter's
                // box hangs below the breaker, linked to the cable under it, clear of the breaker's blade.
                const foot: SymbolId[] = [...(dev.extras.includes('UVR') ? ['uvr' as const] : []), ...(starter ? [starterSymbolOf(starter)] : [])];
                const items: { key: string; label: string }[] = [];
                for (const e of dev.extras) if (e !== 'UVR') items.push({ key: e, label: e });
                const sy = y + 28.5 + items.length * 12;
                return (
                  <>
                    {items.map((it, i) => box(i, it.label, it.key))}
                    {foot.map((id, i) => {
                      const s = besideScaleOf(id, SYM_SCALE.device);
                      const fy = s === SYM_SCALE.device ? sy + i * 18 : Math.max(sy + i * 18, y + STARTER_DY);
                      return (
                        <g key={id} className="acc" data-dxf-layer="DEVICE">
                          <line x1={n.x - 8 - shiftX} y1={fy} x2={n.x} y2={fy} className="ln" />
                          <Sym id={id} x={n.x - 8 - shiftX - (SYM_BOX.w / 2) * s} y={fy} s={s} />
                        </g>
                      );
                    })}
                  </>
                );
              })()}
              {!sc && unit && (
                <g className="acc" data-dxf-layer="DEVICE">
                  <title>{`Earth leakage: ${unit.word}${unit.ma ? ` ${unit.ma} mA` : ''}, core-balance CT on the cable`}</title>
                  <Sym id="cbct" x={n.x} y={y + 62} s={SYM_SCALE.switch} />
                  <rect x={n.x + 10} y={y + 62 - 9} width="34" height="18" className="sym" />
                  <text x={n.x + 27} y={y + 62 + 3.6} textAnchor="middle" className="acc-t b" style={{ fontSize: 10.5 }}>{unit.word}</text>
                  {unit.ma ? <text x={n.x + 10} y={y + 62 - 12} className="acc-t" style={{ fontSize: 10 }}>{`${unit.ma}mA`}</text> : null}
                </g>
              )}
              {!sc && f.kwhMeter && (() => {
                // In its own row above the cable text, under an ELCB unit's row if the way has one (deviceRows);
                // sub-board incomers: below their result labels.
                const my = n.childBoardId ? y + 128 + tagY + ex : y + 62 + (unit ? ELCB_ROW.dewa : 0);
                return (
                <g className="acc">
                  <title>{f.kwhMeter === 'CT' ? 'CT-operated kWh meter' : `${f.kwhMeter} direct kWh meter`}</title>
                  {/* At the ELCB unit's scale, so the word fits its box. */}
                  {f.kwhMeter === 'CT' && <Sym id="ct" x={n.x} y={my} s={SYM_SCALE.switch} />}
                  <line x1={n.x + (f.kwhMeter === 'CT' ? 10.5 : 0)} y1={my} x2={n.x + 13} y2={my} className="ln" style={f.kwhMeter === 'CT' ? { strokeDasharray: '2 1.5' } : undefined} />
                  <Sym id="kwh" x={n.x + 23.5} y={my} s={SYM_SCALE.switch} />
                  {f.kwhMeter === 'CT' && <text x={n.x + 37} y={my + 3} className="acc-t">CT</text>}
                </g>
                );
              })()}
              {!sc && f.localIsolator && !n.childBoardId && (
                <g className="acc">
                  <title>Local isolator at the equipment</title>
                  <rect x={n.x - 4} y={y + 66 + ex} width="8" height="9" className="bg-fill" />
                  <circle cx={n.x} cy={y + 67 + ex} r="1.6" className="dot" />
                  <line x1={n.x} y1={y + 75 + ex} x2={n.x - 7} y2={y + 67 + ex} className="ln" />
                  <text x={n.x + 10} y={y + 79 + ex} className="acc-t" style={{ fontSize: 9 }} data-dxf-max-width={cadDeviceWidth}>{isolatorText(f)}</text>
                </g>
              )}
              {!n.childBoardId && (() => {
                // A sub-board drawn as one box: the panel symbol in the load's slot, with the board's name and demand.
                const panel = n.panelBoardId ? project.boards.find((b) => b.id === n.panelBoardId) : undefined;
                const sym = panel && panelSymbolOf(whole, panel);
                const panelPlace = showPlace && panel && !grp ? placeOf(panel, 26) : undefined;
                // TCL and MD on one line when it fits the slot, else one per line (a neighbouring end board's text must not run into it).
                const dem = panel && !scTab ? (() => { const p = panelSummary(whole, panel); return grp ? [`TCL ${fmtFixed(p.tclKw, 2)} kW each`, `MD ${fmtFixed(p.mdlKw, 2)} kW each`] : demandLines(fmtFixed(p.tclKw, 2), fmtFixed(p.mdlKw, 2), LEAF_W - 6); })() : undefined;
                // A way to a panel on another sheet: the panel, and the sheet's number on a line of its own under the load.
                const away = panel ? undefined : elsewhereOf(project)?.[f.id];
                const toSheet = panel ? undefined : wayPlace(f.name), placeAt = toSheet ? placeLines(toSheet.place) : [];
                // A DB drawn as its symbol on a sheet though it has a way: that way, under its demand.
                const only = panel && (project as DrawnProject).oneWayDbs?.includes(panel.id) ? onlyWayOf(project, panel) : undefined, onlyText = only ? onlyWayLines(whole, only) : [];
                // Named as the board itself, like a board drawn as one box: the feeding board is the one it stands on.
                const fedId = away && whole.feeders.find((w) => w.id === f.id)?.feedsBoardId, fed = fedId ? whole.boards.find((b) => b.id === fedId) : undefined;
                const demX = dem && dem.length > 1 ? 13 : placeAt.length * 13;
                const onlyY = y + 173 + demX + ex + (panelPlace ? 13 : 0), tagY0 = onlyY + 4 + onlyText.length * 13;
                // Fault points on the end board (F4A…) and on its final circuits (F5…), which are not drawn: marks beside the symbol, clear of the labels.
                const endMarks = panel ? (faultPoints ?? []).filter((p) => (!p.feederId && p.boardId === panel.id) || (p.feederId && project.feeders.find((c) => c.id === p.feederId)?.boardId === panel.id)) : [];
                return (
                <>
                  {panel && sym ? (
                    <>
                      <line x1={n.x} y1={y + 76 + ex} x2={n.x} y2={y + 94 - BOARD_HALF_H * SYM_SCALE.load + ex} className={supplyC ? 'ln screen-c' : 'ln'} style={supplyC ? { stroke: supplyC } : undefined} />
                      <g className="sched" onDoubleClick={(e) => { e.stopPropagation(); edit(onOpenSchedule, grp?.lead ?? panel.id)(); }}>
                        <title>{`${grp?.lead ?? panel.id}: its final circuits are on the load schedule — double-click to open it`}</title>
                        <Sym id={sym} x={n.x} y={y + 94 + ex} s={SYM_SCALE.load} existing={!!panel.existing} tint={supply && supplyTint(supply.board(panel))} />
                      </g>
                    </>
                  ) : (
                    <>
                      <line x1={n.x} y1={y + 76 + ex} x2={n.x} y2={y + 94 - (away ? BOARD_HALF_H : 14) * SYM_SCALE.load + ex} className="ln" />
                      {away ? <Sym id={away} x={n.x} y={y + 94 + ex} s={SYM_SCALE.load} /> : <LoadSym x={n.x} y={y + 94 + ex} type={loadTypeOf(f)} motor={isMotor(f)} fireFighting={loadTypeOf(f) === 'fire-pump'} />}
                    </>
                  )}
                  <text className="b lod-name" x={n.x} y={y + 132 + ex} textAnchor="middle" data-fit-width={cadSlot - 6}>{grp?.label ?? trunc(panel?.id ?? fed?.id ?? f.id, 16)}</text>
                  <text className="m" x={n.x} y={y + 146 + ex} textAnchor="middle" data-fit-width={cadSlot - 6}>{trunc(grp ? grp.name : panel ? panel.name : fed ? (fed.name === fed.id ? '' : fed.name) : toSheet ? toSheet.to : f.name, NAME_CHARS)}</text>
                  {placeAt.map((t, i) => <text key={i} className="m" x={n.x} y={y + 173 + ex + i * 13} textAnchor="middle" data-fit-width={cadSlot - 6}>{t}</text>)}
                  {onlyText.map((t, i) => <text key={i} className="m" x={n.x} y={onlyY + i * 13} textAnchor="middle" data-fit-width={cadSlot - 6}>{t}</text>)}
                  {(!scTab || (!panel && (isMotor(f) || f.generation))) && <text x={n.x} y={y + 160 + ex} textAnchor="middle" data-fit-width={cadSlot - 6}>
                    {panel ? dem![0] : f.componentId && project.components?.some((c) => c.id === f.componentId) ? trunc(componentLabel(whole, project.components!.find((c) => c.id === f.componentId)!, f), 30) : f.kvar ? `${f.capSteps && f.capSteps > 1 ? `${f.capSteps} × ${+(f.kvar / f.capSteps).toFixed(1)}` : f.kvar} kvar${f.detunedPct ? ` · ${f.detunedPct}% det.` : ''}` : `${!scTab && !f.generation ? `TCL : ${fmtFixed(f.loadKw, 2)}` : fmtFixed(scTab ? f.loadKw : runningKw(f), 0)} kW${f.generation ? ' gen' : ''}${isMotor(f) ? ` · ${starterInfo(starterOf(f)).short}` : ''}`}
                    {!layers?.current && !panel && !scTab && ` · ${r ? fmtFixed(r.ib, 0) : '–'} A`}
                  </text>}
                  {dem && dem.length > 1 && <text x={n.x} y={y + 173 + ex} textAnchor="middle" data-fit-width={cadSlot - 6}>{dem[1]}</text>}
                  {panelPlace && <text className="m" x={n.x} y={y + 173 + demX + ex} textAnchor="middle" data-fit-width={cadSlot - 6}>{panelPlace}</text>}
                  {feederTags(f.id).map((t, i) => (
                    <text key={t.text} x={n.x} y={tagY0 + i * 13} textAnchor="middle" className={`res ${t.cls}`}>{t.text}</text>
                  ))}
                  {!panel && vdView && f.generation && <text className="m" x={n.x} y={tagY0 + feederTags(f.id).length * 13} textAnchor="middle" data-fit-width={cadSlot - 6}>{f.genKind === 'wind' ? 'turbine' : 'inverter'} · rise case</text>}
                  {!panel && msMotorLines(f).map((t, i) => <text key={t.text} x={n.x} y={y + 177 + ex + (feederTags(f.id).length + i) * 13} textAnchor="middle" className={`res ${t.cls}`}>{t.text}</text>)}
                  {screenMarks && f.lengthToCheck && lenMark(n.x, tagY0 + feederTags(f.id).length * 13, true)}
                  {panel && msView && (() => {
                    // The board's dip while the largest motor on it starts.
                    const by = tagY0 + feederTags(f.id).length * 13;
                    return msBoardLines(panel.id).map((t, i) => <text key={t.text} x={n.x} y={by + i * 13} textAnchor="middle" className={`res ${t.cls}`}>{t.text}</text>);
                  })()}
                  {panel && vdView && (() => {
                    // The board's drop from the transformer, then its worst final circuit as a dashed stub with its total against the limit.
                    const by = tagY0 + feederTags(f.id).length * 13;
                    const lines = vdBoardLines(panel.id), du = vdView.du && lines.length > 0 ? 1 : 0;
                    return (
                      <g className="vd-board">
                        {lines.slice(0, du).map((t, i) => <text key={t.text} x={n.x} y={by + i * 13} textAnchor="middle" className={`res ${t.cls}`}>{t.text}</text>)}
                        {lines.length > du && <line x1={n.x} y1={by + du * 13 - 8} x2={n.x} y2={by + du * 13 + 4} className="ln" strokeDasharray="3 3" />}
                        {lines.slice(du).map((t, i) => <text key={t.text} x={n.x} y={by + (du + i) * 13 + 14} textAnchor="middle" className={`res ${t.cls}`} data-fit-width={cadSlot - 6}>{t.text}</text>)}
                      </g>
                    );
                  })()}
                  {endMarks.map((p, i) => <FaultMark key={p.id} point={p} ikBelow left={i % 2 === 1} ik={faultIk?.[p.id]} sel={selectedFaultId === p.id} x={n.x + (i % 2 ? -24 : 24)} y={y + 118 + ex - Math.floor(i / 2) * 22} />)}
                  {!scTab && <circle cx={n.x + (panel && sym ? 30 : 22)} cy={y + 78 + ex} r="4" className="status-dot" style={{ fill: `var(--${status})` }} />}
                </>
                );
              })()}
              {n.childBoardId &&
                feederTags(f.id).map((t, i) => (
                  <text key={t.text} x={n.x + 7} y={y + 72 + tagY + ex + (i + (vdView?.du && vdRowOf(f.id) ? 1 : 0)) * 13} className={`res ${t.cls}`}>{t.text}</text>
                ))}
              {n.childBoardId && screenMarks && f.lengthToCheck && lenMark(n.x + 7, y + 72 + tagY + ex + feederTags(f.id).length * 13, false)}
              {sel && <rect x={n.x - 60} y={y + 8} width="120" height={n.childBoardId ? 50 : 160 + ex} rx="8" className="sel-ring" />}
            </g>
          );
        })}

        {/* Busbar riser ways: one outgoing breaker on the source board → busway trunk → tap-off units → floor boards */}
        {layout.risers.map((rn) => {
          const g = rn.group;
          const y = rn.busY;
          const by = rn.buswayY;
          const ex = elcbRowOf.get(rn.boardId) ?? 0;
          const brkLabel = `${g.breakerRatingA !== undefined ? `${g.breakerRatingA} A ` : ''}TP ${g.breakerDevice}`;
          const titleLabel = `${g.riser.name} · ${g.buswayRatingA !== undefined ? `${g.buswayRatingA} A ` : ''}${g.materialLabel} Busway · ${g.lengthM.toFixed(1)} m`;
          const dataLabel = `${g.icwKa !== undefined ? `Icw ${g.icwKa} kA · ` : ''}MD ${g.result.demandKw.toFixed(1)} kW · Ib ${g.designA.toFixed(1)} A · ${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'}`;
          const tapCableKey = (f: Feeder) => `${runsOf(f)}|${f.cores}|${f.cableCsaMm2}|${cableTypeOf(whole, f).code}|${cpcOf(f)}|${f.lengthM}`;
          const tapY = by + 22;
          return (
            <g key={`riser:${g.riser.id}`} className={`riser-way${off(rn.boardId) ? ' off' : ''}`} data-riser-way={g.riser.id}>
              {/* One outgoing breaker on the source board's busbar */}
              <g data-riser-breaker={g.riser.id} data-lv-id={`riser:${g.riser.id}`} style={{ cursor: 'pointer' }} onClick={() => onSelectBoard(rn.boardId)}>
                <title>{`${g.riser.name}: ${brkLabel}${g.faultKa !== undefined ? ` · ${g.faultKa} kA` : ''}`}</title>
                {sc ? <line x1={rn.x} y1={y} x2={rn.x} y2={y + 34} className="ln" /> : <line x1={rn.x} y1={y} x2={rn.x} y2={y + 10} className="ln" />}
                {!sc && <SwitchSym x={rn.x} y={y + 10} kind={g.breakerDevice === 'ACB' ? 'acb' : 'breaker'} s={SYM_SCALE.switch} />}
                {!sc && <text x={rn.x - 12} y={y + 12} textAnchor="end" className="acc-t way-no">{wayNo.get(`riser:${g.riser.id}`)}</text>}
                {!sc && <text x={rn.x + 10} y={y + 26} className="dev">{brkLabel}</text>}
                {!sc && g.faultKa !== undefined && <text x={rn.x + 10} y={y + 37} className="dev-k">{g.faultKa} kA</text>}
                <line x1={rn.x} y1={y + 34} x2={rn.x} y2={by - 10} className="ln" />
                {g.feedM > 0 && <text x={rn.x + 8} y={y + 62 + ex} className="acc-t">{`Feed · ${g.feedM} m`}</text>}
              </g>

              {/* Busway trunk symbol */}
              <g className="riser-busway" data-riser-busway={g.riser.id} data-lv-id={`riser:${g.riser.id}`} style={{ cursor: 'pointer' }} onClick={() => onSelectBoard(rn.boardId)}>
                <title>{`${g.riser.name} — ${g.buswaySummary} (${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'})`}</title>
                {/* The library's trunking, flange and end cap, lying level. */}
                <Sym id="flange" x={rn.x} y={by - 5} s={0.8} />
                <SymStretch id="busduct" x={rn.buswayX1} y1={by + 5} y2={by + 5 + rn.buswayX2 - rn.buswayX1} level />
                <g transform={`rotate(90 ${rn.buswayX2} ${by + 5})`}><Sym id="endcap" x={rn.buswayX2} y={by + 5} /></g>
                <rect x={rn.buswayX1} y={by - 1} width={rn.buswayX2 - rn.buswayX1} height="12" className="bus-hit" />
                <text x={rn.x + 18} y={by - 21} textAnchor="start" className="dev" style={{ fill: 'var(--acc)' }}>{titleLabel}</text>
                <text x={rn.x + 18} y={by - 8} textAnchor="start" className="acc-t" data-busway-data={g.riser.id}>{dataLabel}</text>
              </g>

              {/* Tap-off units along the busway → floor boards */}
              {rn.taps.map((t, idx) => {
                if (cull && (t.x < viewX1 || t.x > viewX2)) return null;
                const f = t.feeder;
                const r = byFeeder.get(f.id);
                const status = r?.status ?? 'ok';
                const supplyC = supply && SUPPLY_COLOR[supply.feeder(f)];
                const sel = f.id === selectedFeederId || (f.feedsBoardId ? pickedBoards.has(f.feedsBoardId) && (!!t.panelBoardId || boxedBoards.has(f.feedsBoardId)) : pickedLoads.has(f.id));
                const endY = t.childBoardId ? (headOf.get(t.childBoardId) ?? y + layout.levelH) - 58 : by + BUSWAY_BOX_DY - BOARD_HALF_H * SYM_SCALE.load;
                const cable = cableLines(whole, f, cableRefs);
                const key = tapCableKey(f);
                const samePrev = idx > 0 && tapCableKey(rn.taps[idx - 1].feeder) === key;
                const sameNext = idx + 1 < rn.taps.length && tapCableKey(rn.taps[idx + 1].feeder) === key;
                const showCable = !samePrev;
                const showTyp = !samePrev && sameNext;
                const tapRating = t.tapOff.tapOffA ?? f.breakerRatingA;
                const panel = t.panelBoardId ? project.boards.find((b) => b.id === t.panelBoardId) : undefined;
                const sym = panel && boardSymbolOf(whole, panel);
                const dem = panel && !scTab ? (() => { const ps = panelSummary(whole, panel); return demandLines(fmtFixed(ps.tclKw, 2), fmtFixed(ps.mdlKw, 2), LEAF_W - 6); })() : undefined;
                const demX = dem && dem.length > 1 ? 13 : 0;
                return (
                  <g
                    key={f.id}
                    className={`fd ${sel ? 'sel' : ''}${dropCls(`fd:${f.id}`)}${off(f.boardId) ? ' off' : ''}${f.existing ? ' existing' : ''}${ghostSet?.has(f.id) ? ' sld-ghost' : ''}`}
                    data-tap-off={f.id}
                    data-lv-id={`feeder:${f.id}`}
                    onMouseEnter={showCard('feeder', f.id)}
                    onMouseLeave={leaveCard}
                    onPointerDown={startPick(t.childBoardId ? { kind: 'board', id: t.childBoardId } : { kind: 'feeder', id: f.id }, t.childBoardId ?? f.name ?? f.id)}
                    onClick={itemClick(f.feedsBoardId ? { kind: 'board', id: f.feedsBoardId } : { kind: 'feeder', id: f.id }, () => onSelectFeeder(f.id))}
                    onDoubleClick={edit(onEditFeeder, f.id)}
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' ? onSelectFeeder(f.id) : e.key === 'F2' && edit(onEditFeeder, f.id)())}
                  >
                    <title>{`${t.tapOff.floorLabel} tap-off (${tapRating} A) → ${t.tapOff.board.id} — double-click to edit`}</title>
                    {/* The library's tap-off unit turned to hang from the trunking, its breaker in it. */}
                    <g transform={`rotate(90 ${t.x} ${by + 5 + 21 * TAP_S})`}><Sym id="tapoff" x={t.x} y={by + 5 + 21 * TAP_S} s={TAP_S} flip /></g>
                    {sc ? <line x1={t.x} y1={tapY - 5} x2={t.x} y2={tapY + 20} className="ln" /> : <Sym id="cb" x={t.x} y={by + 5 + 21 * TAP_S} s={SYM_SCALE.device} />}
                    <text x={t.x + 10} y={tapY + 6} className="acc-t b">{trunc(t.tapOff.floorLabel, 7)}</text>
                    <text x={t.x + 10} y={tapY + 17} className="acc-t">{tapRating} A</text>
                    <line x1={t.x} y1={tapY + 24} x2={t.x} y2={endY} className={`ln ${status !== 'ok' ? status : ''}${cableTypeOf(whole, f).fireRated ? ' fr' : ''}${supplyC ? ' screen-c' : ''}`}
                      style={supplyC ? { stroke: supplyC } : feederHeat(f.id) ? { stroke: feederHeat(f.id), strokeWidth: 3.5 } : undefined} />
                    {showCable && (
                      <>
                        <text x={t.x + 7} y={tapY + 38} className="acc-t" style={{ fontSize: 9 }} data-tap-cable={f.id}>
                          {`${cable[0]}${cableRefs && showTyp ? ' · TYP.' : ''}`}
                        </text>
                        {!cableRefs && <text x={t.x + 7} y={tapY + 48} className="acc-t" style={{ fontSize: 9 }} data-tap-cable-sub={f.id}>{`${cable[1]}${showTyp ? ' · TYP.' : ''}`}</text>}
                      </>
                    )}
                    {t.childBoardId && feederTags(f.id).map((tg, i) => (
                      <text key={tg.text} x={t.x + 7} y={tapY + 60 + i * 13} className={`res ${tg.cls}`}>{tg.text}</text>
                    ))}
                    {panel && sym && (
                      <>
                        <g className="sched" onDoubleClick={(e) => { e.stopPropagation(); edit(isDbBoard(panel) ? onOpenSchedule : onEditBoard, panel.id)(); }}>
                          <title>{isDbBoard(panel) ? `${panel.id}: its final circuits are on the load schedule — double-click to open it` : `${panel.id} (${panel.name}) — double-click to edit`}</title>
                          <Sym id={sym} x={t.x} y={by + BUSWAY_BOX_DY} s={SYM_SCALE.load} existing={!!panel.existing} tint={supply && supplyTint(supply.board(panel))} />
                        </g>
                        <text className="b lod-name" x={t.x} y={by + BUSWAY_BOX_DY + 38} textAnchor="middle">{trunc(panel.id, 16)}</text>
                        <text className="m" x={t.x} y={by + BUSWAY_BOX_DY + 52} textAnchor="middle" data-fit-width={LEAF_W - 6}>{trunc(panel.name, NAME_CHARS)}</text>
                        {dem && <text x={t.x} y={by + BUSWAY_BOX_DY + 66} textAnchor="middle">{dem[0]}</text>}
                        {dem && dem.length > 1 && <text x={t.x} y={by + BUSWAY_BOX_DY + 79} textAnchor="middle">{dem[1]}</text>}
                        {feederTags(f.id).map((tg, i) => (
                          <text key={tg.text} x={t.x} y={by + BUSWAY_BOX_DY + 83 + demX + i * 13} textAnchor="middle" className={`res ${tg.cls}`}>{tg.text}</text>
                        ))}
                      </>
                    )}
                    {sel && <rect x={t.x - 28} y={tapY - 4} width="56" height="44" rx="6" className="sel-ring" />}
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Boards: box on the incoming line, then the busbar */}
        {layout.boards.map((real) => {
          if (real.boxed) return null; // drawn as a panel box on its feeder
          if (cull && (real.busX2 < viewX1 || real.busX1 > viewX2)) return null;
          // Everything above the incomer hangs from the head (the busbar, or higher on a mains /
          // generator changeover); the busbar, its label and what is on it stay on the real busbar.
          const n = real.headY === real.busY ? real : { ...real, busY: real.headY };
          const b = n.board;
          if (shown?.overview && !b.upstreamId) {
            const w = Math.max(68, textWidth(b.id, 12, true) + 16), top = real.headY - 58, sel = b.id === selectedBoardId;
            return (
              <g key={b.id} className={`bd mv-name${sel ? ' sel' : ''}`} data-lv-id={`board:${b.id}`} onClick={itemClick({ kind: 'board', id: b.id }, () => onSelectBoard(b.id))}
                onDoubleClick={edit(onOpenLv ?? onEditBoard, b.id)} tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' ? onSelectBoard(b.id) : e.key === 'F2' && edit(onEditBoard, b.id)())}>
                <title>{`${b.id} — ${onOpenLv ? 'double-click to open it on the LV tab' : 'Show its substation or transformer to draw what it feeds'}`}</title>
                <rect x={n.x - w / 2} y={top} width={w} height={22} rx="2" className="sym" />
                {sel && <rect x={n.x - w / 2 - 3} y={top - 3} width={w + 6} height={28} rx="3" style={{ fill: 'none', stroke: 'var(--acc)', strokeWidth: 2 }} />}
                <text className="b" x={n.x} y={top + 15} textAnchor="middle">{b.id}</text>
                {drawnOn?.[b.id] && <text className="m" x={n.x} y={top + 35} textAnchor="middle" data-sheet={drawnOn[b.id]}>sheet {drawnOn[b.id]}</text>}
              </g>
            );
          }
          const s = summaries.get(b.id)!;
          const status = worst([s.loadingStatus, ...(feedersOn.get(b.id) ?? []).map((f) => byFeeder.get(f.id)?.status)]);
          const sel = b.id === selectedBoardId || pickedBoards.has(b.id);
          const place = showPlace ? placeOf(b) : undefined;
          const [count, phases] = circuitLines(whole, b, n.circuits);
          const failing = n.circuits.filter((f) => byFeeder.get(f.id)?.status !== 'ok').length;
          const circuitTags: Tag[] = n.circuits.length
            ? [
                { text: count, cls: 'b' },
                { text: phases, cls: 'm' },
                ...(failing ? [{ text: `${failing} circuit${failing > 1 ? 's' : ''} to check`, cls: status }] : [])
              ]
            : [];
          return (
            <g
              key={b.id}
              className={`bd ${sel ? 'sel' : ''}${dropCls(`bus:${b.id}`)}${off(b.id) ? ' off' : ''}${b.existing ? ' existing' : ''}${ghostSet?.has(b.id) ? ' sld-ghost' : ''}`}
              onMouseEnter={showCard('board', b.id)}
              onMouseLeave={leaveCard}
              {...dnd({ type: 'bus', boardId: b.id }, `bus:${b.id}`)}
              data-drop={`bus:${b.id}`}
              data-lv-id={`board:${b.id}`}
              onPointerDown={startPick({ kind: 'board', id: b.id }, b.id)}
              onClick={itemClick({ kind: 'board', id: b.id }, () => onSelectBoard(b.id))}
              onDoubleClick={edit(onEditBoard, b.id)}
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' ? onSelectBoard(b.id) : e.key === 'F2' && edit(onEditBoard, b.id)())}
            >
              <title>{`${b.id} — double-click to edit`}</title>
              {!n.terminal && <line x1={n.busX1} y1={real.busY} x2={n.busX2} y2={real.busY} className={`bus ${sel ? 'sel' : ''}`}
                style={boardHeat(b.id) ? { stroke: boardHeat(b.id) } : undefined} />}
              {(faultPoints ?? []).filter((p) => !p.feederId && p.boardId === b.id).map((p, i) => <FaultMark key={p.id} point={p} ik={faultIk?.[p.id]} sel={selectedFaultId === p.id} x={n.busX1 + 14 + i * 80} y={real.busY} />)}
              {/* Wide invisible band along the busbar, so drops don't need pixel precision. */}
              {onDropItem && <line x1={n.busX1 - 20} y1={real.busY} x2={n.busX2 + 20} y2={real.busY} className="bus-hit" />}
              {!n.terminal && <line x1={n.x} y1={n.busY - 22} x2={n.x} y2={n.busY} className="ln" />}
              {b.standby && isInterlocked(b) && real.genX !== undefined && (() => {
                // Mains and generator incomers into the busbar, each with its own breaker and
                // instruments, electro-mechanically interlocked (DEWA submission drawings).
                const k = changeoverBreakers(whole, b)!;
                const g = scenario?.generators.find((x) => x.boardId === b.id);
                return (
                  <>
                    <ChangeoverIncomers x={n.x} genX={real.genX} headY={real.headY} busY={real.busY} kva={b.standby.kva} text={genTexts(whole, b)}
                      mains={k.mains} generator={k.generator} items={panelItems(b)} pmu={!!b.pmu} spd={b.spd} />
                    {g && (
                      <>
                        <circle cx={real.genX} cy={real.headY - 40} r={14 * SYM_SCALE.source + 2} className="gen-live" />
                        <text x={real.genX + 25} y={real.headY - 56 - 13 * (genTexts(whole, b).lines.length - 1)} className={`res ${g.loadingPct > 100 ? 'bad' : g.loadingPct > 80 ? 'warn' : 'ok'}`}>ON · {fmtFixed(g.loadingPct, 0)}% loaded</text>
                        {g.largestMotor && (
                          <text x={real.genX + 25} y={real.headY - 70 - 13 * (genTexts(whole, b).lines.length - 1)} className={`res ${g.largestMotor.dipPct > MOTOR_START_DIP_LIMIT_PCT ? 'bad' : 'ok'}`}>
                            {g.largestMotor.feeder.name || g.largestMotor.feeder.id} start: dip {fmtFixed(g.largestMotor.dipPct, 0)}%
                          </text>
                        )}
                      </>
                    )}
                  </>
                );
              })()}
              {b.standby && !isInterlocked(b) && (() => {
                // ATS on the incoming line, its rating and type beside it; the generator level with the feed flag of a
                // board fed from another sheet, else in the frame right of the line.
                const flagged = b.upstreamId && layout.roots.includes(n) ? feedFlag(calcProject ?? whole, b, sc, fromSheet?.[b.id]) : undefined;
                const box = flagged && flagBox(n, flagged), ay = n.busY - 88, ex = n.x + 18;
                const gx = n.x + (flagged ? flagReach(flagged) + ATS_GEN_GAP : ATS_GEN_DX), gy = box ? (box.top + box.foot + FLAG_TIP) / 2 : n.busY - 133;
                const ly = ay + (protectionOf(b) ? 1 : 7); // between the name box and the protection row
                const gr = 14 * SYM_SCALE.source, tx = gx + gr + 4;
                const g = scenario?.generators.find((x) => x.boardId === b.id);
                const cls = g ? (g.loadingPct > 100 ? 'bad' : g.loadingPct > 80 ? 'warn' : 'ok') : '';
                const m = g?.largestMotor;
                const ats = atsOf(whole, b)!, gt = genTexts(whole, b), more = 12 * (gt.lines.length - 1);
                return (
                  <g className="standby">
                    <title>{`${gt.shared ? `The generator at ${b.standby.sharedWith},` : 'Standby generator'} ${b.standby.kva} kVA through an ${atsLines(ats).join(', ')} — everything on ${b.id} is essential load`}</title>
                    {/* Changeover switch (library ats): the mains straight down the line, the generator to its right side.
                        The incoming line is masked over the mains contact. */}
                    <g className="acc"><rect x={n.x - 2} y={ay - 16} width="4" height="21" className="bg-fill" /></g>
                    <Sym id="ats" x={n.x} y={ay} />
                    <g className="acc">
                    <text x={n.x - 18} y={ly} textAnchor="end" className="acc-t">NORMAL</text>
                    <text x={n.x - 18} y={ly + 9} textAnchor="end" className="acc-t">SUPPLY</text>
                    <text x={ex + 5} y={ay - 30} className="acc-t">EMERGENCY</text>
                    <text x={ex + 5} y={ay - 21} className="acc-t">SUPPLY</text>
                    </g>
                    {atsLines(ats).map((t, i) => (
                      <text key={t} x={n.x + 35} y={ay - 4 + i * 11} className={i ? 'dev-k' : 'dev'}>{t}</text>
                    ))}
                    <path d={box ? `M${gx} ${gy + gr} V${n.busY - 133} H${ex} V${ay - 16}` : `M${gx - gr} ${gy} H${ex} V${ay - 16}`} className="ln" />
                    {/* The breaker at the generator, once its connection is given. */}
                    {!gt.shared && gt.lines.length > 1 && linkGiven(generatorLink(whole, b)) && (
                      <g className="acc" transform={`rotate(-90 ${n.x + 56} ${n.busY - 133})`}><rect x={n.x + 54} y={n.busY - 133 - 16 * SYM_SCALE.device} width="4" height={32 * SYM_SCALE.device} className="bg-fill" /><SwitchSym x={n.x + 56} y={n.busY - 133 - 16 * SYM_SCALE.device} kind="breaker" /></g>
                    )}
                    {/* Its generator, or an arrow in when the set is drawn at the board that has it. */}
                    {gt.shared ? <path d={box ? `M${gx} ${gy - gr} V${gy + gr} m-4 -8 l4 8 l4 -8` : `M${gx + gr} ${gy} H${gx - gr} m8 -4 l-8 4 l8 4`} className="ln" /> : <Sym id="gen" x={gx} y={gy} s={SYM_SCALE.source} />}
                    {(box || gt.shared) && <text x={tx} y={gy - 2} className="b">{gt.title}</text>}
                    {gt.lines.map((t, i) => <text key={t} x={tx} y={gy + (box || gt.shared ? 11 : 3) + 12 * i} className="m">{t}</text>)}
                    {g && (
                      <>
                        <circle cx={gx} cy={gy} r={gr + 2} className="gen-live" />
                        <text x={tx} y={gy - (box ? 16 : 10)} className={`res ${cls}`}>ON · {fmtFixed(g.loadingPct, 0)}% loaded</text>
                        {m && (
                          <text x={tx} y={gy + (box ? 25 : 16) + more} className={`res ${m.dipPct > MOTOR_START_DIP_LIMIT_PCT ? 'bad' : 'ok'}`}>
                            {m.feeder.name || m.feeder.id} start: dip {fmtFixed(m.dipPct, 0)}%
                          </text>
                        )}
                      </>
                    )}
                  </g>
                );
              })()}
              {(() => {
                // Incomer CT, long-time setting and protection relays.
                const p = protectionOf(b);
                if (!p) return null;
                const cy = n.busY - 66;
                const txt = [p.ctRatio && `CT ${p.ctRatio}`, p.irSetting && `Ir ${p.irSetting}×In`, ...(p.relays ?? [])].filter(Boolean).join(' · ');
                // The trip functions, meter and power meter stand on the CT's line as their symbols (the power meter last, on its own signal link); the settings follow as text.
                const codes = incomerCodes(b), signal = codes.includes('pmu') ? 9 : 0, endX = n.x - 14 - codes.length * 21 - signal;
                const cap = p.apfc ? layout.feeders.find((x) => x.feeder.boardId === b.id && loadTypeOf(x.feeder) === 'capacitor') : undefined;
                return (
                  <g className="acc">
                    <title>{`Incomer: ${[...codes.map((id) => SYMBOLS[id].label), txt].filter(Boolean).join(' · ')}${p.apfc ? ' · APFC relay CT' : ''}`}</title>
                    <circle cx={n.x} cy={cy} r="4.5" className="sym-ln" />
                    <line x1={n.x - 4.5} y1={cy} x2={n.x - 14} y2={cy} className="ln" style={{ strokeDasharray: '2 1.5' }} />
                    {codes.map((id, k) => (
                      <g key={id}>
                        {k > 0 && id !== 'pmu' && <line x1={n.x - 14 - k * 21} y1={cy} x2={n.x - 11.4 - k * 21} y2={cy} className="ln" />}
                        <Sym id={id} x={n.x - 23.4 - k * 21 - (id === 'pmu' ? signal : 0)} y={cy} s={SYM_SCALE.load} />
                      </g>
                    ))}
                    {txt && <text x={endX - 2} y={cy + 3} textAnchor="end" className="acc-t">{txt}</text>}
                    {cap && (
                      <>
                        <path d={`M${n.x + 4.5} ${cy} H${cap.x - 22} V${real.busY + 19.5}`} className="ln interlock" />
                        <Sym id="pfrelay" x={cap.x - 22} y={real.busY + 27.5} s={SYM_SCALE.device} />
                      </>
                    )}
                  </g>
                );
              })()}
              {b.kind === 'UPS' && (
                <g>
                  <title>{`UPS ${b.upsKva ?? '—'} kVA`}</title>
                  <rect x={n.x - 15} y={n.busY - 118} width="30" height="17" rx="2" className="sym" />
                  <text x={n.x} y={n.busY - 106} textAnchor="middle" className="b" style={{ fontSize: 9 }}>UPS</text>
                </g>
              )}
              {!n.terminal && (() => {
                // Panel frame: busbar, outgoing ways and incomer; cables cross it at a gland mark.
                // The panel's name box sits just inside the frame's top edge, clear of the incomer: name, TCL, MD, location and
                // the prospective fault level at the board (the breaker's own Icu is on the incomer line).
                const { x1, x2 } = real.frame!, y2 = real.busY + PANEL_FOOT + (real.elcbRow ?? 0);
                const nb = nameBox(b, n);
                const y1 = nb.top, joint = jointOf.get(b.id);
                const gland = (x: number, gy: number) => <path key={`${x}-${gy}`} d={`M${x - 5} ${gy - 4} q3 4 0 8 M${x + 5} ${gy - 4} q-3 4 0 8`} className="ln" />;
                const outs = [
                  ...layout.feeders.filter((f) => f.feeder.boardId === b.id).map((f) => f.x),
                  ...layout.risers.filter((r) => r.boardId === b.id).map((r) => r.x)
                ];
                const { sm, rows } = nb;
                return (
                  <g className="panel-frame">
                    <title>{`${b.id}: TCL ${fmtFixed(sm.tclKw, 2)} kW × DF ${sm.df.toFixed(2)} = MD ${fmtFixed(sm.mdlKw, 2)} kW${sm.aggregateKw === undefined ? '' : `, aggregate MD ${fmtFixed(sm.aggregateKw, 2)} kW`} · ${boardLocation(whole, b) || 'location not set'}`}</title>
                    {!joint && <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} className="frame-ln" />}
                    {gland(n.x, joint?.top ?? y1)}
                    <rect x={nb.x} y={y1 + 5} width={nb.w} height={18 + rows.length * 11} className="sum-box" style={sel ? { stroke: 'var(--acc)', strokeWidth: 2 } : undefined} />
                    <text x={nb.x + 6} y={y1 + 18} className="acc-t b lod-name">{trunc(b.id, Math.floor((nb.w - 12) / 5.5))}</text>
                    {rows.map((t, i) => <text key={i} x={nb.x + 6} y={y1 + 29 + i * 11} className="acc-t" data-dxf-max-width={nb.w - 12} xmlSpace="preserve">{t}</text>)}
                    {outs.map((ox) => gland(ox, joint?.foot ?? y2))}
                  </g>
                );
              })()}
              {!sc && !b.standby && todoOf.get(`i:${b.id}`) && <TodoMark x={n.x} y={n.busY - (protectionOf(b) ? 92 : 84)} todo={todoOf.get(`i:${b.id}`)!} />}
              {!sc && incomerDeviceOf(b) && !b.standby && (() => {
                const dev = incomerDeviceOf(b)!;
                // Incomer switching device on the line above the name box.
                const kind = dev === 'ISOL' ? 'isolator' : dev === 'ACB' ? 'acb' : dev === 'MCCB-NA' ? 'nonauto' : 'breaker';
                const sy = n.busY - (protectionOf(b) ? 92 : 84);
                return (
                  <g className="acc">
                    <title>{`Incomer: ${INCOMER_DEVICES.find((d) => d.value === dev)!.label}`}</title>
                    {/* Mask the line only over the symbol body (sy … sy + 16; IEC: sy - 8 … sy + 16), so the blade's pivot meets the line below. */}
                    <rect x={n.x - 2} y={sy - 8} width="4" height="24" className="bg-fill" />
                    <SwitchSym x={n.x} y={sy - 8} kind={kind} s={SYM_SCALE.switch} />
                    {/* Rating, poles and device, then the breaking capacity of one that trips: "500 A TP MCCB", "Icu 36 kA". */}
                    {(() => {
                      const t = incomerTexts(whole, b)!;
                      return (
                        <>
                          <text x={n.x + 10} y={sy + 9} className="dev">{t.device}</text>
                          {/* Red when the breaker can't break the board's prospective fault current. */}
                          {t.icu && <text x={n.x + 10} y={sy + 21} className="dev-k" style={t.low ? { fill: 'var(--bad)' } : undefined}>{t.icu}</text>}
                          {t.lock && <text x={n.x + 10} y={sy + 21} className="dev-k">{t.lock}</text>}
                        </>
                      );
                    })()}
                  </g>
                );
              })()}
              {/* Board box; a framed DEWA panel names itself in the frame header, so its incoming line runs straight on. */}
              {n.terminal ? <BoardSymbol project={project} board={b} x={n.x} top={n.busY - 58} status={scTab ? undefined : status} sel={sel} place={place} tint={supply && supplyTint(supply.board(b))} /> : <line x1={n.x} y1={n.busY - 58} x2={n.x} y2={n.busY - 22} className="ln" />}
              {/* Busbar description at its right-hand end, the same wording on every panel:
                  "630 A TPN+E Cu BUSBAR", wrapped onto two lines where it would reach the incoming line
                  (the layout runs the busbar far enough right for the two lines).
                  The way count and full description are in the tooltip (and the panel schedule). */}
              {!sc && !n.terminal && b.ratedCurrentA && (() => {
                const hasBoardRiser = layout.risers.some((r) => r.boardId === b.id);
                const ways = layout.feeders.filter((f) => f.feeder.boardId === b.id).length
                  + layout.risers.filter((r) => r.boardId === b.id).length
                  + layout.spares.filter((x) => x.boardId === b.id).length;
                const al = b.busbarMaterial === 'aluminium';
                const full = `${hasBoardRiser && ways === 1 ? '' : `${ways} WAY `}${b.ratedCurrentA} A TPN+E ${al ? 'ALUMINIUM' : 'COPPER'} BUSBAR`;
                const [head, tail] = busbarLines(b)!;
                // On a changeover both ends carry an incomer: the label goes under the busbar's left end,
                // where no outgoing way drops.
                const co = isInterlocked(b);
                // It ends before a surge device on the busbar's end, and before a bus coupler's label, clear of the incoming line.
                const busEnd = Math.min(n.busX2 - (hasBusSpd(b) ? SPD_LABEL_END : 0), Math.max(n.x + busbarReach(b), (tieLabelX.get(b.id) ?? Infinity) - 8));
                const oneLine = !co && (head.length + tail.length + 1) * 6.8 < busEnd - n.x - 10;
                const lx = co ? n.busX1 + 4 : busEnd, anchor = co ? 'start' : 'end';
                const [y1, y2] = co ? [real.busY + 16, real.busY + 28] : [real.busY - 17, real.busY - 5];
                // Separate <text> lines (not tspans), and the tooltip on the group, so the CAD export reads each line as is.
                return (
                  <g><title>{full}</title>
                    {oneLine ? <text x={lx} y={real.busY - 5} textAnchor={anchor} className="dev bus-t">{`${head} ${tail}`}</text> : (
                      <>
                        <text x={lx} y={y1} textAnchor={anchor} className="dev bus-t">{head}</text>
                        <text x={lx} y={y2} textAnchor={anchor} className="dev bus-t">{tail}</text>
                      </>
                    )}
                  </g>
                );
              })()}
              {!sc && hasInstruments(b) && !n.terminal && !isInterlocked(b) && (() => {
                // Ammeter and voltmeter with selector switches, R-Y-B lamps: inside the panel, left of the board box.
                const room = n.x - 66 - n.busX1;
                const x0 = room >= 50 ? n.busX1 + 2 : n.busX1 - 52;
                const y0 = n.busY - 52;
                const meter = (x: number, t: 'A' | 'V') => (
                  <g key={t}>
                    <Sym id={t === 'A' ? 'ammeter' : 'voltmeter'} x={x + 8} y={y0 + 7} s={SYM_SCALE.device} />
                    <rect x={x - 1} y={y0 + 16} width="18" height="10" className="sym" />
                    <text x={x + 8} y={y0 + 24} textAnchor="middle" className="acc-t" style={{ fontSize: 7 }}>S/S</text>
                  </g>
                );
                const i = panelItems(b);
                return (
                  <g className="acc instruments">
                    <title>{[(i.amps || i.volts) && `${[i.amps && 'Ammeter', i.volts && 'voltmeter'].filter(Boolean).join(' and ')} with selector switches`, i.lamps && 'R-Y-B indicating lamps'].filter(Boolean).join(', ')}</title>
                    {i.amps && meter(x0 + 2, 'A')}
                    {i.volts && meter(x0 + 24, 'V')}
                    {i.lamps && ['R', 'Y', 'B'].map((ph, i) => (
                      <g key={ph}>
                        {/* Library lamp: its lamp on the old spot, tapped off a short phase line on its left. */}
                        <Sym id="lamp" x={x0 - 3 + i * 15} y={y0 + 38} s={SYM_SCALE.device} />
                        <text x={x0 + 7 + i * 15} y={y0 + 33} textAnchor="middle" className="acc-t" style={{ fontSize: 7 }}>{ph}</text>
                      </g>
                    ))}
                  </g>
                );
              })()}
              {hasBusSpd(b) && (
                <g className="acc">
                  <title>{`Surge protection device, Type ${b.spd!.slice(1)}`}</title>
                  {(() => {
                    // On the busbar's right end, its text on the right, clear of the busbar's description on its left.
                    // On a board with no busbar, off the left side of its board symbol, its text under it.
                    const sx = n.terminal ? n.x - BOARD_SYM / 2 - 16 : n.busX2 - SPD_IN;
                    const sy = n.terminal ? n.busY - 30 : n.busY;
                    return (
                      <>
                        {n.terminal && <line x1={n.x - BOARD_SYM / 2} y1={sy} x2={sx} y2={sy} className="ln" />}
                        <line x1={sx} y1={sy} x2={sx} y2={sy - 8} className="ln" />
                        <Sym id="spd" x={sx} y={sy - 8 - 16 * SYM_SCALE.spd} s={SYM_SCALE.spd} flip />
                        {n.terminal ? <text x={n.x - BOARD_SYM / 2 - 4} y={sy + 14} textAnchor="end" className="acc-t b" style={{ fontSize: 10 }}>{spdText(b)}</text>
                          : <text x={sx + SPD_TEXT_DX} y={sy - 20} className="acc-t b" style={{ fontSize: 11 }}>{spdText(b)}</text>}
                      </>
                    );
                  })()}
                </g>
              )}
              {(() => {
              const tags: Tag[] = [
                ...(n.terminal ? [] : circuitTags),
                ...(b.kind === 'UPS' ? (() => {
                  const { text, pct } = upsTag(whole, b);
                  return [{ text, cls: pct === undefined ? 'm' : pct > 100 ? 'bad' : pct > 80 ? 'warn' : 'ok' }];
                })() : []),
                ...boardTags(b.id),
                ...vdBoardLines(b.id),
                ...msBoardLines(b.id),
                ...(s.loadingPct !== undefined && !scTab ? [{ text: `${fmtFixed(s.loadingPct, 0)}% loaded`, cls: layers?.loading ? s.loadingStatus ?? 'm' : 'm' }] : [])
              ];
              if (n.terminal) {
                // No busbar: the tags follow the name and kind beside the board symbol, then what the
                // board feeds (its final circuits on the load schedule), or that it feeds nothing yet.
                const tx = n.x + BOARD_SYM / 2 + 8, ty = (i: number) => n.busY - 14 + (place ? 13 : 0) + i * 13;
                // DEWA: a dashed panel frame as on the other panels, holding the incomer device (and on a
                // main board its voltage label and the MET), the symbol and its text; the incomer
                // crosses it at a gland mark.
                const rows = tags.length + Math.max(1, circuitTags.length);
                const isRoot = layout.roots.some((r) => r.board.id === b.id);
                const fy1 = n.busY - (b.standby ? 148 : isRoot ? 114 : incomerDeviceOf(b) ? (protectionOf(b) ? 92 : 84) + 10 : 70);
                const fy2 = ty(rows - 1) + 4 + BOARD_FRAME_PAD, fx1 = n.x - BOARD_FRAME_IN, fx2 = n.x + BOARD_FRAME_PAD + endBoardReach(whole, b, [...tags, ...circuitTags].map((t) => t.text), place);
                return (
                  <>
                    <g className="panel-frame board-frame">
                      <rect x={fx1} y={fy1} width={fx2 - fx1} height={fy2 - fy1} className="frame-ln" />
                      <path d={`M${n.x - 5} ${fy1 - 4} q3 4 0 8 M${n.x + 5} ${fy1 - 4} q-3 4 0 8`} className="ln" />
                    </g>
                    {tags.map((t, i) => <text key={t.text} x={tx} y={ty(i)} className={`res ${t.cls}`}>{t.text}</text>)}
                    {circuitTags.length > 0 ? (
                      <g className="sched" onDoubleClick={(e) => { e.stopPropagation(); edit(onOpenSchedule, b.id)(); }}>
                        <title>Final circuits are on the load schedule — double-click to open it</title>
                        {circuitTags.map((t, i) => <text key={t.text} x={tx} y={ty(tags.length + i)} className={`res ${t.cls}`}>{t.text}</text>)}
                      </g>
                    ) : <text x={tx} y={ty(tags.length)} className="res m no-ways">NO OUTGOING WAYS</text>}
                  </>
                );
              }
              return tags.map((t, i) => (
                // Under the incomer label (same left edge, one line gap), clear of the busbar label.
                <text key={t.text} x={n.x + 10} y={(incomerDeviceOf(b) && !b.standby ? n.busY - (protectionOf(b) ? 92 : 84) + 40 : n.busY - 47) + i * 13} className={`res ${t.cls}`}>{t.text}</text>
              ));
              })()}
            </g>
          );
        })}
        {legend.length > 0 && (
          <g className="legend" transform={`translate(${layout.width + 10} 30)`}>
            <rect x="0" y="0" width={legendW} height={46 + legend.length * LEGEND_ROW} rx="4" className="legend-box" />
            <text x="12" y="22" className="b">LEGEND</text>
            <line x1="0" y1="32" x2={legendW} y2="32" className="ln" />
            {legend.map((e, i) => (
              <g key={e.key}>
                {e.draw(LEGEND_SYM_X, 32 + 20 + i * LEGEND_ROW)}
                <text x={LEGEND_TEXT_X} y={32 + 24 + i * LEGEND_ROW} className="legend-t">{e.label}</text>
              </g>
            ))}
          </g>
        )}
        {(outlines ?? []).map((o, i) => {
          const r = boardsBox(o.boards, 8 + (i % 3) * 6);
          if (!r) return null;
          return (
            <g key={o.id} className={`sheet-outline${overOutline === o.id ? ' over' : ''}`} onClick={(e) => { if (!onOutline) return; e.stopPropagation(); onOutline(o.id); }}>
              <title>{`${o.label} — click to open the sheet`}</title>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} rx="10" style={{ stroke: o.color }} />
              <text x={r.x + 8} y={r.y + 16} style={{ fill: o.color }}>{o.label}</text>
            </g>
          );
        })}
        {anchors && (
          <g className="sheet-anchors" style={{ opacity: 0 }} pointerEvents="none">
            {layout.boards.map((n) => { const r = boardsBox([n.board.id], 0); return r && <rect key={n.board.id} data-anchor={n.board.id} x={r.x} y={r.y} width={r.w} height={r.h} />; })}
            {layout.feeders.map((n) => <rect key={n.feeder.id} data-anchor={`f:${n.feeder.id}`} x={n.x - 10} y={n.busY + 8} width={20} height={84} />)}
            {/* The way written under a DB drawn as its symbol. */}
            {layout.feeders.flatMap((n) => { const b = n.panelBoardId ? project.boards.find((x) => x.id === n.panelBoardId) : undefined, f = b && onlyWayOf(project, b); return f ? [<rect key={f.id} data-anchor={`f:${f.id}`} x={n.x - 50} y={n.busY + 160} width={100} height={60} />] : []; })}
            {layout.risers.flatMap((r) => r.taps.map((t) => <rect key={t.feeder.id} data-anchor={`f:${t.feeder.id}`} x={t.x - 10} y={r.buswayY + 22} width={20} height={84} />))}
          </g>
        )}
        {(clouds ?? []).map((c, i) => {
          // A circuit's cloud goes round its breaker and cable, as its callout anchor.
          const boxes = [
            boardsBox(c.boards.map(shownFor), 12),
            ...layout.feeders.filter((n) => c.feeders?.some((id) => shownFor(id) === n.feeder.id)).map((n) => ({ x: n.x - 22, y: n.busY - 4, w: 44, h: 108 })),
            ...layout.risers.flatMap((r) => r.taps.filter((t) => c.feeders?.includes(t.feeder.id)).map((t) => ({ x: t.x - 22, y: r.buswayY + 18, w: 44, h: 80 })))
          ].filter((b): b is NonNullable<typeof b> => !!b);
          if (!boxes.length) return null;
          const x1 = Math.min(...boxes.map((b) => b.x)), y1 = Math.min(...boxes.map((b) => b.y));
          const r = { x: x1, y: y1, w: Math.max(...boxes.map((b) => b.x + b.w)) - x1, h: Math.max(...boxes.map((b) => b.y + b.h)) - y1 };
          return (
            <g key={i} className="rev-cloud">
              <path d={cloudPath(r.x, r.y, r.w, r.h)} />
              <path d={`M${r.x + r.w - 6} ${r.y - 4} l12 -20 l12 20 z`} className="rev-tri" />
              <text x={r.x + r.w + 6} y={r.y - 9} textAnchor="middle" className="b">{c.rev}</text>
            </g>
          );
        })}
        {(arrows ?? []).map((a, i) => {
          let ax: number | undefined, ay: number | undefined;
          if (a.target.startsWith('f:')) {
            const tid = shownFor(a.target.slice(2));
            const fn = layout.feeders.find((n) => n.feeder.id === tid);
            if (fn) { ax = fn.x; ay = fn.busY + 46; }
            else {
              for (const r of layout.risers) {
                const t = r.taps.find((m) => m.feeder.id === tid);
                if (t) { ax = t.x; ay = r.buswayY + 34; break; }
              }
            }
          } else {
            const bn = layout.boards.find((n) => n.board.id === shownFor(a.target));
            const east = a.dir.endsWith('e');
            // A panel's box: its side. A framed board: its incoming line, or from the right its busbar, clear of the text beside the line.
            if (bn?.boxed) { ax = bn.x + (east ? 62 : -62); ay = bn.busY - 40; }
            else if (bn) { ax = east ? Math.min(bn.x + 62, bn.busX2) : bn.x; ay = east ? bn.busY - 3 : bn.busY - 40; }
          }
          if (ax === undefined || ay === undefined) return null;
          const L = a.len ?? 80;
          const tx = ax + (a.dir.endsWith('e') ? L : -L), ty = ay + (a.dir.startsWith('n') ? -L * 0.7 : L * 0.7);
          const ang = Math.atan2(ay - ty, ax - tx);
          const head = (d: number) => `${ax! - 9 * Math.cos(ang + d)},${ay! - 9 * Math.sin(ang + d)}`;
          const right = a.dir.endsWith('e');
          return (
            <g key={i} className="callout">
              <line x1={tx} y1={ty} x2={ax} y2={ay} className="ln" />
              <polygon points={`${ax},${ay} ${head(0.4)} ${head(-0.4)}`} className="callout-head" />
              <line x1={tx} y1={ty} x2={tx + (right ? 10 : -10)} y2={ty} className="ln" />
              <text x={tx + (right ? 14 : -14)} y={ty + 4} textAnchor={right ? 'start' : 'end'} className="b callout-t">{a.text}</text>
            </g>
          );
        })}
        {insertAt && hover === `bus:${insertAt.boardId}` && (() => {
          const n = layout.boards.find((b) => b.board.id === insertAt.boardId);
          if (!n) return null;
          return (
            <g className="insert-guide" pointerEvents="none">
              <line x1={insertAt.x} y1={n.busY - 16} x2={insertAt.x} y2={n.busY + 96} />
              <circle cx={insertAt.x} cy={n.busY} r="4.5" />
            </g>
          );
        })()}
      </svg>
      <ViewZoomChip view={view} W={W} subscribe={subscribeZoom} onFit={() => setVb(full)} />
      {colorBy !== 'none' && (
        // The Supply explanation is long: it wraps rather than widening the box over the drawing.
        <div className="heat-legend" style={colorBy === 'supply' ? { maxWidth: 360 } : undefined}>
          <b>{COLOR_BY.find((c) => c.value === colorBy)?.label}</b>
          {colorBy === 'supply' ? (
            <div className="heat-ticks">{SUPPLY_LEGEND.map((k) => (
              <span key={k.supply}><span style={{ display: 'inline-block', width: 16, height: 3, marginRight: 5, verticalAlign: 'middle', background: SUPPLY_COLOR[k.supply] }} />{k.label}</span>
            ))}</div>
          ) : (
            <>
              <div className="heat-bar" />
              <div className="heat-ticks"><span>0</span><span>50%</span><span>85%</span><span>≥100% of limit</span></div>
            </>
          )}
          <span className="m">{COLOR_BY.find((c) => c.value === colorBy)?.legend}</span>
        </div>
      )}
      {scenario?.outage && (
        <div className={`mode-banner${scenario.outage.tie || scenario.outage.standby ? '' : ' bad'}`}>
          {scenario.outage.standby
            ? `Transformer of ${scenario.outage.failedId} failed — ${scenario.outage.standby.id} feeds ${scenario.outage.failedId}`
            : scenario.outage.tie
            ? `Transformer of ${scenario.outage.failedId} failed — ${scenario.outage.tie.id} closed; ${scenario.outage.tie.fromId}'s transformer carries both`
            : `Transformer of ${scenario.outage.failedId} failed — no bus tie: ${scenario.outage.failedId} and everything below it is off`}
        </div>
      )}
      {scenario && !scenario.outage && (
        <div className="mode-banner">
          {scenario.generators.length
            ? `On generator: ${scenario.generators.map((g) => `${g.boardId} ${g.kva} kVA`).join(', ')} — mains lost, ATS changed over; dimmed boards are off`
            : 'No standby generator in this project — drop “Generator + ATS” on a board'}
        </div>
      )}
      {moving && <div className="move-ghost" style={{ left: moving.x + 14, top: moving.y + 10 }}>Move {moving.label}{hover ? '' : ' — drop on a busbar or feeder'}</div>}
      {win && (
        <>
          <div className="sd-window" style={{ left: Math.min(win.x0, win.x1), top: Math.min(win.y0, win.y1), width: Math.abs(win.x1 - win.x0), height: Math.abs(win.y1 - win.y0) }} />
          <div className="sd-window-tag" style={{ left: Math.max(win.x0, win.x1) + 12, top: Math.max(win.y0, win.y1) + 10 }}>Window</div>
        </>
      )}
      {moveTool && moveAt && (
        <>
          <div ref={ghostRef} className="move-ghost" style={{ left: moveAt.x + 14, top: moveAt.y + 10 }}>Move {moveTool.label}</div>
          {moveAt.why && <div className="move-why" style={{ left: moveAt.x + 14, top: moveAt.y + 10 + (ghostRef.current?.offsetHeight || 22) + 2 }}>{moveAt.why}</div>}
        </>
      )}
      {card && !moving && !moveTool && !cableEdit && !menu && (() => {
        const W = 270;
        const host = svgRef.current?.parentElement?.getBoundingClientRect();
        const left = Math.max(4, Math.min(card.x + 16, (host?.width ?? 800) - W - 4));
        const top = Math.max(4, Math.min(card.y + 14, (host?.height ?? 600) - 230));
        const keep = { onMouseEnter: () => clearTimeout(hideCard.current), onMouseLeave: leaveCard };
        if (card.kind === 'board') {
          const b = project.boards.find((x) => x.id === card.id);
          if (!b) return null;
          const sm = boardSummary(calcProject ?? project, b);
          const a = annotations?.boards[b.id];
          const vp = a?.voltagePct ?? sm.voltagePct;
          return (
            <div className="hover-card" style={{ left, top, width: W }} {...keep}>
              <div className="hc-head"><b>{b.id}</b> <span className="m">{b.kind ?? (b.upstreamId ? 'DB' : 'MDB')}{b.ratedCurrentA ? ` · ${b.ratedCurrentA} A` : ''}</span></div>
              <dl className="hc-kv">
                <dt>Voltage</dt><dd className={a?.voltageStatus ?? ''}>{txt.volts((boardWorkingV(whole, b.id) * vp) / 100)} V ({txt.pct(vp)} %)</dd>
                <dt>Fault level Ik″</dt><dd>{txt.fault(a?.faultKA ?? sm.faultKA)} kA</dd>
                <dt>Demand</dt><dd>{txt.power(sm.demandKw)} kW · {txt.current(sm.currentA)} A</dd>
                <dt>Loading</dt><dd className={sm.loadingStatus ?? ''}>{sm.loadingPct === undefined ? 'no rating' : `${txt.loading(sm.loadingPct)} %`}</dd>
                <dt>TCL × DF = MD</dt><dd>{(() => { const p = panelSummary(calcProject ?? project, b); return `${txt.power(p.tclKw)} × ${p.df.toFixed(2)} = ${txt.power(p.mdlKw)} kW`; })()}</dd>
              </dl>
            </div>
          );
        }
        const f = project.feeders.find((x) => x.id === card.id);
        const r = f && byFeeder.get(f.id);
        if (!f || !r) return null;
        const reasons = r.status === 'ok' ? [] : failReasons(calcProject ?? project, r);
        const fixes = onFixFeeder && r.status !== 'ok' ? quickFixes(calcProject ?? project, f) : [];
        return (
          <div className={`hover-card ${r.status}`} style={{ left, top, width: W }} {...keep}>
            <div className="hc-head"><b>{f.id}</b> <span className="m">{f.name}</span><span className={`hc-st ${r.status}`}>{STATUS_TEXT[r.status]}</span></div>
            <dl className="hc-kv">
              <dt>Cable</dt><dd>{runsOf(f) > 1 ? `${runsOf(f)}× ` : ''}{f.cores}C {f.cableCsaMm2} mm² · {f.lengthM} m</dd>
              <dt>Ib / In / Iz</dt><dd className={r.protectionStatus === 'bad' || r.ampacityStatus === 'bad' ? 'bad' : ''}>{txt.current(r.breakerIb ?? r.ib)} / {f.breakerRatingA} / {izText(r.ampacity)} A</dd>
              <dt>Voltage drop</dt><dd className={r.vdStatus}>{txt.pct(r.vdPct)} % cable · {txt.pct(r.vdTotalPct)} % total</dd>
              <dt>Fault / Icu</dt><dd className={r.icuStatus === 'ok' ? '' : r.icuStatus}>{txt.fault(r.breakerFaultKA)} kA / {f.breakerIcuKa} kA</dd>
            </dl>
            {reasons.length > 0 && <ul className="hc-why">{reasons.map((t) => <li key={t}>{t}</li>)}</ul>}
            {fixes.length > 0 && (
              <div className="hc-fix">
                <span className="m">Quick fix:</span>
                {fixes.map((x) => (
                  <button key={x.label} className={`chip ${patchStatus(x.after)}`} title={`After: Vd ${txt.pct(x.after.vdTotalPct)} %, Iz ${izText(x.after.ampacity)} A — ${patchStatus(x.after) === 'ok' ? 'passes' : 'still to check'}`}
                    onClick={() => { onFixFeeder!(f.id, x.patch, x.label); setCard(null); }}>{x.label}</button>
                ))}
              </div>
            )}
          </div>
        );
      })()}
      {menu && menuData && <CadMenu left={menu.x + 4} top={menu.y + 4} head={menuData.head} items={menuData.items} label={menuData.label} onPick={pickMenu} onClose={() => setMenu(null)} />}
      {moveList && (() => {
        const { item, several, connect } = moveList;
        const heading = connect ? `Connect ${item.id} to` : several ? `Move ${several.length} to` : item.kind === 'board' ? `Supply ${item.id} from` : `Move ${item.id} to`;
        const host = rootRef.current?.getBoundingClientRect();
        const left = Math.max(8, Math.min(moveList.x, (host?.width ?? 800) - 300 - 8));
        const top = Math.max(8, Math.min(moveList.y, (host?.height ?? 600) - 340));
        const own = item.kind === 'feeder' ? project.feeders.find((x) => x.id === item.id)?.boardId : undefined;
        const q = moveQ.trim().toLowerCase();
        const close = () => setMoveList(null);
        return (
          <div className="tree-move" role="dialog" aria-label={heading} style={{ left, top, right: 'auto', width: 300 }} onMouseDown={(e) => e.stopPropagation()}>
            <div className="tree-menu-h">{heading}… <span className="sp" /><button className="icon-btn" title="Close" aria-label="Close" onClick={close}><X size={14} aria-hidden /></button></div>
            <input autoFocus type="search" placeholder="Find a board…" value={moveQ} onChange={(e) => setMoveQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }} />
            <div className="tree-move-list">
              {(connect ? whole : project).boards.filter((t) => !(connect && t.id === item.id) && `${t.id} ${t.name}`.toLowerCase().includes(q)).map((t) => {
                const sub = several?.some((x) => x.kind === 'board' && (x.id === t.id || below(project, x.id).has(t.id)));
                const why = connect ? connectBlocked(whole, item.id, t.id) : several ? (sub ? `${t.id} is a picked board or below one` : undefined) : item.kind === 'board' ? moveBlocked(project, item.id, t.id) : t.id === own ? `${item.id} is already on ${t.id}` : undefined;
                const note = why ? (several ? 'picked branch' : item.kind === 'feeder' ? 'current board' : why.includes('already') ? 'current source' : why.includes('loop') || why === `${t.id} is fed from ${item.id}` ? 'below it' : '') : t.name !== t.id ? t.name : '';
                return <button key={t.id} disabled={!!why} title={why ?? (connect ? `Connect ${item.id} to ${t.id}` : several ? `Move ${several.length} to ${t.id}` : item.kind === 'board' ? `Supply ${item.id} from ${t.id}` : `Move ${item.id} to ${t.id}`)} onClick={() => { close(); if (connect) onMenu?.({ kind: 'board', id: item.id }, 'connectto', t.id); else if (several) onMenu?.({ kind: 'several', items: several }, 'moveto', t.id); else onMoveItem?.(item, { type: 'bus', boardId: t.id }); }}><b>{t.id}</b> <span className="m">{note}</span></button>;
              })}
            </div>
          </div>
        );
      })()}
      {renaming && (
        <form
          className="cable-edit"
          style={{ left: renaming.x, top: renaming.y + 8 }}
          onSubmit={(e) => { e.preventDefault(); if (renameOk) { onMenu?.({ kind: 'board', id: renaming.from }, 'rename', renaming.to.trim()); setRenaming(null); } }}
          onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
        >
          <b>Rename {renaming.from}</b>
          <label>New name
            <input autoFocus value={renaming.to} aria-invalid={renameProblemsNow.length > 0} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} onFocus={(e) => e.target.select()} />
          </label>
          {renameProblemsNow.map((m) => <div key={m} className="m">{m}</div>)}
          <div className="cable-edit-actions">
            <button type="button" className="chip" onClick={() => setRenaming(null)}>Cancel</button>
            <button type="submit" className="chip primary" disabled={!renameOk}>Apply</button>
          </div>
        </form>
      )}
      {cableEdit && (
        <form
          className="cable-edit"
          style={{ left: cableEdit.x, top: cableEdit.y + 8 }}
          onSubmit={(e) => { e.preventDefault(); saveCable(); }}
          onKeyDown={(e) => e.key === 'Escape' && setCableEdit(null)}
        >
          <b>{cableEdit.id} cable</b>
          <label>Size
            <select value={cableEdit.size} onChange={(e) => setCableEdit({ ...cableEdit, size: e.target.value })}>
              {cables().map((c) => <option key={c.csaMm2} value={c.csaMm2}>{c.csaMm2} mm²</option>)}
            </select>
          </label>
          <label>Runs in parallel
            <select value={cableEdit.runs} onChange={(e) => setCableEdit({ ...cableEdit, runs: e.target.value })}>
              {['1', '2', '3', '4', '5', '6'].map((c) => <option key={c} value={c}>{c === '1' ? 'single' : `${c} ×`}</option>)}
            </select>
          </label>
          <label>Cores
            <select value={cableEdit.cores} onChange={(e) => setCableEdit({ ...cableEdit, cores: e.target.value })}>
              {['2', '3', '4'].map((c) => <option key={c} value={c}>{c}C</option>)}
            </select>
          </label>
          <label>Type
            <select value={cableEdit.type} onChange={(e) => setCableEdit({ ...cableEdit, type: e.target.value })}>
              {(() => { const f = project.feeders.find((x) => x.id === cableEdit.id); return <option value="">Auto — {f ? autoCableTypeOf(project, f).label : ''}</option>; })()}
              {CABLE_TYPE_DEFS.filter((d) => d.value !== 'XLPE/SWA/PVC').map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
          <label>Length (m)
            <input autoFocus inputMode="decimal" value={cableEdit.length} aria-invalid={!lengthOk(cableEdit.length)}
              onChange={(e) => setCableEdit({ ...cableEdit, length: e.target.value })} onFocus={(e) => e.target.select()} />
          </label>
          <div className="cable-edit-actions">
            <button type="button" className="chip" onClick={() => setCableEdit(null)}>Cancel</button>
            <button type="submit" className="chip primary" disabled={!lengthOk(cableEdit.length)}>Apply</button>
          </div>
        </form>
      )}
    </div>
  );
}

/** The symbol legend on its own (the drawing sheets' legend column). widthMm: the column's inner width; the legend is
 * drawn for it (src/diagram/legendLayout.ts), so its labels print at 2.5 mm and wrap instead of shrinking. Without it,
 * as wide as its longest label. */
export function LegendSvg({ project, widthMm, textMm, cols = 1 }: { project: Project; widthMm?: number; textMm?: number; cols?: number }) {
  const legend = legendEntries(project);
  if (!legend.length) return null;
  const W = widthMm ? legendPxFor(widthMm, textMm) : legendWidth(legend);
  const { rows, h } = legendRows(legend, W, LEGEND_TEXT_X, widthMm ? cols : 1);
  return (
    <div className="sysdiag">
      <svg viewBox={`0 0 ${W} ${h}`} width={W} height={h} data-w={W} data-h={h}>
        <g className="legend">
          <rect x="0" y="0" width={W} height={h} rx="4" className="legend-box" />
          <text x="12" y="22" className="b">LEGEND</text>
          <line x1="0" y1="32" x2={W} y2="32" className="ln" />
          {rows.map(({ entry: e, lines, y, x }) => (
            <g key={e.key}>
              {e.draw(LEGEND_SYM_X + x, y)}
              {lines.map((l, j) => <text key={j} x={LEGEND_TEXT_X + x} y={legendLineY(y, lines.length, j)} className="legend-t">{l}</text>)}
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}

