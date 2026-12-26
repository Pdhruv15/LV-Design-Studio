import type { Board, Project } from '../types';
import { groupBoardWays } from '../model/boardRiserWays';
import { cableTypeOf } from '../model/cableTypes';
import { cpcOf } from '../calc/cableTable';
import { runsOf } from '../calc/electrical';
import { deviceKind } from './deviceText';
import { LEAF_W, textWidth } from './panelLabels';

/** The reference over a board fed from a board drawn elsewhere (another sheet, or above it with separate boards): a
 * flag pointing down its incoming line with the feeding board and the way, and beside it the circuit and its cable. */
export interface FeedFlag { board: string; way?: number; w: number; sheet: string[]; beside: string[] }

/** Flag height without a sheet number, a line's pitch, and the point below it. */
export const FLAG_LINE = 13, FLAG_BODY = 32, FLAG_TIP = 10, FLAG_GAP = 10;
const FLAG_MIN_W = 84;
/** Widest line of a sheet number in the flag (about 17 characters) and under a load. */
const FLAG_TEXT_W = 116, LOAD_TEXT_W = LEAF_W - 6;

/** A sheet number on as many lines as it needs, broken after a hyphen, slash, dot, underscore or space. */
export function numberLines(no: string, maxW: number): string[] {
  const out: string[] = [];
  for (const part of no.match(/[^-/._ ]*[-/._ ]+|[^-/._ ]+$/g) ?? []) {
    const last = out[out.length - 1];
    if (last !== undefined && textWidth(last + part, 11) <= maxW) out[out.length - 1] = last + part;
    else out.push(part);
  }
  return out.map((l) => l.trim());
}

/** Where a way leads ("sheet E-SLD-004", "see below"), as printed under it: a long sheet number starts on its own line. */
export const placeLines = (place: string): string[] =>
  textWidth(place, 11) <= LOAD_TEXT_W || !place.startsWith('sheet ') ? [place] : ['sheet', ...numberLines(place.slice(6), LOAD_TEXT_W)];

/** "To X — sheet N" or "To X — see below", as a way to a board drawn elsewhere is named. */
export const wayPlace = (name: string): { to: string; place: string } | undefined => {
  const m = /^(To .+) — (sheet .+|see below)$/.exec(name);
  return m ? { to: m[1], place: m[2] } : undefined;
};

/** The number the way of a feeder prints on its board's busbar (a busbar riser is one way). */
export function wayNumber(project: Project, boardId: string, feederId: string): number | undefined {
  const i = groupBoardWays(project, boardId).ways.findIndex((w) => (w.kind === 'feeder' ? w.feeder.id === feederId : w.group.tapOffs.some((t) => t.feeder.id === feederId)));
  return i < 0 ? undefined : i + 1;
}

export function feedFlag(whole: Project, b: Board, noDevices = false, sheetNo?: string): FeedFlag {
  const board = b.upstreamId ?? '';
  const inc = whole.feeders.find((f) => f.feedsBoardId === b.id && f.boardId === board);
  const sheet = sheetNo ? numberLines(sheetNo, FLAG_TEXT_W) : [];
  const w = Math.max(FLAG_MIN_W, textWidth(board, 12, true) + 16, ...sheet.map((l) => textWidth(l, 11) + 16));
  if (!inc) return { board, w, sheet, beside: [] };
  const n = runsOf(inc), runs = n > 1 ? `${n}×` : '', t = cableTypeOf(whole, inc);
  // A circuit named after its two boards ("MDB-1-SMDB-2") says nothing the flag and the board's own name don't.
  const own = inc.id.includes(b.id) ? '' : inc.id;
  const device = noDevices ? '' : `${inc.breakerRatingA} A ${inc.device === 'ISOL' ? 'ISOLATOR' : deviceKind(inc)}`;
  return {
    board, w, sheet, way: wayNumber(whole, board, inc.id),
    beside: [
      [own, device].filter(Boolean).join(' · '),
      `${runs}${inc.cores}C ${inc.cableCsaMm2} mm²${t.armoured ? ` + ${runs}1C ${cpcOf(inc)} mm² ECC` : ''}${t.fireRated ? ` (${t.code})` : ''} · ${inc.lengthM} m`
    ]
  };
}

/** How far right of the incoming line the flag and its text reach. */
export const flagReach = (f: FeedFlag): number => f.w / 2 + (f.beside.length ? FLAG_GAP + Math.max(textWidth(f.beside[0], 11, true), textWidth(f.beside[1] ?? '', 11)) : 0);
