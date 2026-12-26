import type { Board, Feeder, Project, SwitchDevice } from '../types';
import { riserIncomerBreakerType, sizeRiser, type BusRiser, type RiserFloor, type RiserFloorResult, type RiserResult } from '../calc/busbar';
import { breakerTypeOf } from '../calc/earthing';
import { runsOf } from '../calc/electrical';
import { isScheduleCircuit, type PhaseKw } from '../calc/loadSchedule';
import { boardOf, feedersOn } from '../calc/network';
import { add, connectedPhaseKw, panelDf, panelSummary, runningPhaseKw, sum, ZERO } from '../calc/panelDemand';
import { STANDARD_ICU_KA } from '../calc/sizing';
import { downstreamSummary } from '../diagram/riserLayout';
import { findFloor } from './levels';

/** One floor tap-off grouped into a busbar riser outgoing way on its source board. */
export interface RiserTapOffItem {
  feeder: Feeder;
  board: Board;
  floor: RiserFloor;
  floorResult?: RiserFloorResult;
  /** Short floor tag (from Building information) or the riser floor name. */
  floorLabel: string;
  /** Board ID and downstream panel summary (reused from riserLayout.downstreamSummary). */
  boardSummaryLabel: string;
  /** Connected load per phase of this tap-off board (kW). */
  phases: PhaseKw;
  tclKw: number;
  /** Maximum demand on the source board's MD form (tclKw × source board DF). */
  mdlKw: number;
  /** Maximum demand on the tap-off board's own MD form. */
  boardMdlKw: number;
  /** Tap-off unit rating (A) from sizeRiser. */
  tapOffA?: number;
  /** Protective device on the tap-off feeder (ACB / MCCB / ISOL). */
  device: SwitchDevice;
  /** Breaker rating on the tap-off feeder (A). */
  breakerRatingA: number;
  /** Breaking capacity on the tap-off feeder (kA). */
  breakerIcuKa: number;
  /** Design current Ib (A) of this tap-off from sizeRiser. */
  currentA: number;
  /** Compact cable text, e.g. "4C 120 mm² · 8 m". */
  cableText: string;
}

/** One busbar riser represented as a single outgoing way on its source board. */
export interface RiserWayGroup {
  riser: BusRiser;
  result: RiserResult;
  /** Feeding breaker device on the source board (from riserIncomerBreakerType). */
  breakerDevice: 'ACB' | 'MCCB';
  /** Feeding breaker rating (A) from sizeRiser. */
  breakerRatingA?: number;
  /** Standard breaking capacity (kA) at the source board (or busway Icw fallback). */
  faultKa?: number;
  /** Selected busway rating (A) from sizeRiser. */
  buswayRatingA?: number;
  /** Busway short-time withstand (kA) from sizeRiser. */
  icwKa?: number;
  /** Conductor material label ("Cu" or "Al"). */
  materialLabel: 'Cu' | 'Al';
  /** Total busway length (m) from sizeRiser. */
  lengthM: number;
  /** Horizontal feed length from source board to riser foot (m). */
  feedM: number;
  /** Busway description for MD form / Excel / PDF, e.g. "1000 A TPN+E Cu BUSWAY". */
  buswayText: string;
  /** Short busway summary, e.g. "1000 A Cu busway · 52.9 m". */
  buswaySummary: string;
  /** Tap-offs on this source board belonging to this riser (in riser floor order). */
  tapOffs: RiserTapOffItem[];
  tapOffCount: number;
  /** Sum of connected phase kW across the grouped tap-offs (invariant with summing individual feeders). */
  phases: PhaseKw;
  /** Sum of connected load (kW) across the grouped tap-offs. */
  tclKw: number;
  /** Maximum demand on the source board's MD form (tclKw × source board DF). */
  mdlKw: number;
  /** Design current Ib (A) from sizeRiser. */
  designA: number;
  /** 1-based note number for PDF/Excel MD form ("Note 1:", "Note 2:", ...). */
  noteIndex: number;
  /** Footnote text for PDF/Excel MD form. */
  noteText: string;
}

export type BoardOutgoingEntry =
  | { kind: 'feeder'; feeder: Feeder; toBoard?: Board }
  | { kind: 'riser'; group: RiserWayGroup };

export interface BoardWaysGrouping {
  boardId: string;
  /** Ordered outgoing ways on the source board: non-riser feeders in original order,
   * each active busbar riser once at the position of its first grouped feeder. */
  ways: BoardOutgoingEntry[];
  /** Active busbar riser ways on this board (empty when none). */
  risers: RiserWayGroup[];
  /** Feeder IDs on this board that are grouped under a busbar riser way. */
  groupedFeederIds: Set<string>;
  /** Number of outgoing ways on the source board (excluding spare ways). */
  wayCount: number;
}

const feederDevice = (f: Feeder): SwitchDevice => f.device ?? (breakerTypeOf(f) === 'ACB' ? 'ACB' : 'MCCB');

function formatTapOffList(tapOffs: RiserTapOffItem[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < tapOffs.length) {
    const t = tapOffs[i];
    const rating = t.tapOffA ?? t.breakerRatingA;
    const md = t.mdlKw.toFixed(2);
    let j = i + 1;
    while (j < tapOffs.length) {
      const next = tapOffs[j];
      const nextRating = next.tapOffA ?? next.breakerRatingA;
      if (nextRating === rating && next.mdlKw.toFixed(2) === md) j++;
      else break;
    }
    const run = j - i;
    if (run >= 3) {
      const last = tapOffs[j - 1];
      parts.push(`${t.board.id} to ${last.board.id} (${run} × ${rating} A, ${md} kW MD each)`);
    } else {
      for (let k = i; k < j; k++) {
        const cur = tapOffs[k];
        parts.push(`${cur.board.id} (${cur.tapOffA ?? cur.breakerRatingA} A, ${cur.mdlKw.toFixed(2)} kW MD)`);
      }
    }
    i = j;
  }
  return parts.join(', ');
}

function formatRiserNote(g: Omit<RiserWayGroup, 'noteText'>): string {
  const specs = [
    g.breakerRatingA !== undefined ? `${g.breakerRatingA} A TP ${g.breakerDevice}` : `TP ${g.breakerDevice}`,
    g.buswayRatingA !== undefined ? `${g.buswayRatingA} A ${g.materialLabel} busway, ${g.lengthM.toFixed(1)} m` : `${g.materialLabel} busway, ${g.lengthM.toFixed(1)} m`,
    g.icwKa !== undefined ? `Icw ${g.icwKa} kA` : undefined
  ].filter(Boolean).join(', ');
  const tapList = formatTapOffList(g.tapOffs);
  const divNote = g.result.diversity < 1 - 1e-9
    ? ` Riser diversity ${g.result.diversity.toFixed(2)} (${g.result.demandKw.toFixed(1)} kW on Busbar Riser MD form).`
    : '';
  return `Note ${g.noteIndex}: ${g.riser.name} (${specs}) supplies ${g.tapOffCount} tap-off${g.tapOffCount === 1 ? '' : 's'}: ${tapList}.${divNote} Refer to the Busbar Riser MD form for the per-floor schedule.`;
}

/** Groups a board's outgoing feeders by busbar riser so the screen MD form,
 * Excel/PDF MD form, and system SLD all share one presentation model.
 * Boards with no busbar riser return every outgoing feeder unchanged. */
export function groupBoardWays(project: Project, boardId: string): BoardWaysGrouping {
  const board = boardOf(project, boardId);
  if (!board) return { boardId, ways: [], risers: [], groupedFeederIds: new Set(), wayCount: 0 };

  const outgoing = feedersOn(project, boardId).filter((f) => !isScheduleCircuit(f));
  const boardRisers = (project.busRisers ?? []).filter((r) => r.sourceBoardId === boardId);

  if (!boardRisers.length) {
    const ways: BoardOutgoingEntry[] = outgoing.map((f) => ({
      kind: 'feeder',
      feeder: f,
      toBoard: f.feedsBoardId ? boardOf(project, f.feedsBoardId) : undefined
    }));
    return { boardId, ways, risers: [], groupedFeederIds: new Set(), wayCount: ways.length };
  }

  const boardById = new Map(project.boards.map((b) => [b.id, b]));

  // Assign each outgoing feeder on this board to at most one riser whose floors list its target board.
  const claimed = new Map<string, BusRiser>();
  const feedersByRiser = new Map<string, Feeder[]>();
  for (const r of boardRisers) {
    const floorBoardIds = new Set(r.floors.map((fl) => fl.boardId).filter((id): id is string => !!id));
    if (!floorBoardIds.size) continue;
    const matched: Feeder[] = [];
    for (const f of outgoing) {
      if (f.feedsBoardId && floorBoardIds.has(f.feedsBoardId) && !claimed.has(f.id)) {
        claimed.set(f.id, r);
        matched.push(f);
      }
    }
    if (matched.length) {
      feedersByRiser.set(r.id, matched);
      for (const f of outgoing) {
        if (!claimed.has(f.id) && (f.id === r.id || f.feedsBoardId === r.id) && !boardById.has(f.feedsBoardId ?? '')) {
          claimed.set(f.id, r);
        }
      }
    }
  }

  if (!feedersByRiser.size) {
    const ways: BoardOutgoingEntry[] = outgoing.map((f) => ({
      kind: 'feeder',
      feeder: f,
      toBoard: f.feedsBoardId ? boardById.get(f.feedsBoardId) : undefined
    }));
    return { boardId, ways, risers: [], groupedFeederIds: new Set(), wayCount: ways.length };
  }

  const df = panelDf(project, board);
  const groupByRiserId = new Map<string, RiserWayGroup>();
  const ways: BoardOutgoingEntry[] = [];
  const risers: RiserWayGroup[] = [];

  const buildGroup = (r: BusRiser, matched: Feeder[], noteIndex: number): RiserWayGroup => {
    const result = sizeRiser(project, r);
    const matchedByBoard = new Map<string, Feeder[]>();
    for (const f of matched) {
      if (!f.feedsBoardId) continue;
      const list = matchedByBoard.get(f.feedsBoardId) ?? [];
      list.push(f);
      matchedByBoard.set(f.feedsBoardId, list);
    }

    const tapOffs: RiserTapOffItem[] = [];
    const usedFeeders = new Set<string>();
    result.floors.forEach((fr) => {
      const bid = fr.floor.boardId;
      if (!bid) return;
      const toBoard = boardById.get(bid);
      const list = matchedByBoard.get(bid);
      if (!toBoard || !list) return;
      for (const f of list) {
        if (usedFeeders.has(f.id)) continue;
        usedFeeders.add(f.id);
        const phases = connectedPhaseKw(project, toBoard.id);
        const tclKw = sum(phases);
        const mdlKw = sum(runningPhaseKw(project, toBoard.id)) * df;
        const boardMdlKw = panelSummary(project, toBoard).mdlKw;
        const lvl = findFloor(project.building, toBoard.level);
        const floorLabel = lvl?.tag ?? fr.floor.name;
        const runs = runsOf(f);
        const cableText = `${runs > 1 ? `${runs}×` : ''}${f.cores}C ${f.cableCsaMm2} mm² · ${f.lengthM} m`;
        tapOffs.push({
          feeder: f,
          board: toBoard,
          floor: fr.floor,
          floorResult: fr,
          floorLabel,
          boardSummaryLabel: downstreamSummary(project, toBoard.id),
          phases,
          tclKw,
          mdlKw,
          boardMdlKw,
          tapOffA: fr.tapOffA,
          device: feederDevice(f),
          breakerRatingA: f.breakerRatingA,
          breakerIcuKa: f.breakerIcuKa,
          currentA: fr.currentA,
          cableText
        });
      }
    });

    const phases = tapOffs.reduce((acc, t) => add(acc, t.phases), ZERO);
    const tclKw = sum(phases);
    const mdlKw = tapOffs.reduce((a, t) => a + t.mdlKw, 0);
    const breakerDevice = riserIncomerBreakerType(project, r);
    const breakerRatingA = result.feederBreakerA;
    const faultKa = result.faultKa !== undefined
      ? STANDARD_ICU_KA.find((k) => k >= result.faultKa! - 1e-6)
      : result.type?.icwKa;
    const buswayRatingA = result.type?.ratingA;
    const icwKa = result.type?.icwKa;
    const materialLabel: 'Cu' | 'Al' = r.material === 'cu' ? 'Cu' : 'Al';
    const lengthM = result.lengthM;
    const buswayText = buswayRatingA !== undefined
      ? `${buswayRatingA} A TPN+E ${materialLabel} BUSWAY`
      : `TPN+E ${materialLabel} BUSWAY`;
    const buswaySummary = buswayRatingA !== undefined
      ? `${buswayRatingA} A ${materialLabel} busway · ${lengthM.toFixed(1)} m`
      : `${materialLabel} busway · ${lengthM.toFixed(1)} m`;

    const base: Omit<RiserWayGroup, 'noteText'> = {
      riser: r,
      result,
      breakerDevice,
      breakerRatingA,
      faultKa,
      buswayRatingA,
      icwKa,
      materialLabel,
      lengthM,
      feedM: r.feedM,
      buswayText,
      buswaySummary,
      tapOffs,
      tapOffCount: tapOffs.length,
      phases,
      tclKw,
      mdlKw,
      designA: result.designA,
      noteIndex
    };
    return { ...base, noteText: formatRiserNote(base) };
  };

  for (const f of outgoing) {
    const r = claimed.get(f.id);
    if (!r) {
      ways.push({
        kind: 'feeder',
        feeder: f,
        toBoard: f.feedsBoardId ? boardById.get(f.feedsBoardId) : undefined
      });
      continue;
    }
    if (!groupByRiserId.has(r.id)) {
      const group = buildGroup(r, feedersByRiser.get(r.id)!, risers.length + 1);
      groupByRiserId.set(r.id, group);
      risers.push(group);
      ways.push({ kind: 'riser', group });
    }
  }

  return {
    boardId,
    ways,
    risers,
    groupedFeederIds: new Set(claimed.keys()),
    wayCount: ways.length
  };
}
