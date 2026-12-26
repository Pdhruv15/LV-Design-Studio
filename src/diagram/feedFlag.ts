import type { Board, Project } from '../types';
import { groupBoardWays } from '../model/boardRiserWays';
import { cableTypeOf } from '../model/cableTypes';
import { cpcOf } from '../calc/cableTable';
import { runsOf } from '../calc/electrical';
import { deviceKind } from './deviceText';
import { textWidth } from './panelLabels';

/** The reference over a board fed from a board drawn elsewhere (another sheet, or above it with separate boards): a
 * flag pointing down its incoming line with the feeding board and the way, and beside it the circuit and its cable. */
export interface FeedFlag { board: string; way?: number; w: number; beside: string[] }

/** Flag height without a sheet number, a line's pitch, and the point below it. */
export const FLAG_LINE = 13, FLAG_BODY = 32, FLAG_TIP = 10, FLAG_GAP = 10;
const FLAG_MIN_W = 84;

/** The number the way of a feeder prints on its board's busbar (a busbar riser is one way). */
export function wayNumber(project: Project, boardId: string, feederId: string): number | undefined {
  const i = groupBoardWays(project, boardId).ways.findIndex((w) => (w.kind === 'feeder' ? w.feeder.id === feederId : w.group.tapOffs.some((t) => t.feeder.id === feederId)));
  return i < 0 ? undefined : i + 1;
}

export function feedFlag(whole: Project, b: Board, noDevices = false): FeedFlag {
  const board = b.upstreamId ?? '';
  const inc = whole.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === board);
  const w = Math.max(FLAG_MIN_W, textWidth(board, 12, true) + 16);
  if (!inc) return { board, w, beside: [] };
  const n = runsOf(inc), runs = n > 1 ? `${n}×` : '', t = cableTypeOf(whole, inc);
  // A circuit named after its two boards ("MDB-1-SMDB-2") says nothing the flag and the board's own name don't.
  const own = inc.id.includes(b.id) ? '' : inc.id;
  const device = noDevices ? '' : `${inc.breakerRatingA} A ${inc.device === 'ISOL' ? 'ISOLATOR' : deviceKind(inc)}`;
  return {
    board, w, way: wayNumber(whole, board, inc.id),
    beside: [
      [own, device].filter(Boolean).join(' · '),
      `${runs}${inc.cores}C ${inc.cableCsaMm2} mm²${t.armoured ? ` + ${runs}1C ${cpcOf(inc)} mm² ECC` : ''}${t.fireRated ? ` (${t.code})` : ''} · ${inc.lengthM} m`
    ]
  };
}

/** How far right of the incoming line the flag and its text reach. */
export const flagReach = (f: FeedFlag): number => f.w / 2 + (f.beside.length ? FLAG_GAP + Math.max(textWidth(f.beside[0], 11, true), textWidth(f.beside[1] ?? '', 11)) : 0);
