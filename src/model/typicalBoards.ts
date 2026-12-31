import type { Board, Feeder, Project } from '../types';
import { findFloor } from './levels';
import { isDbBoard } from './spareWays';
import type { DrawingSet, DrawingSheet } from './drawingSet';

/** Typical boards: one sheet that draws a sub-main board with what it feeds stands for every equal board that no sheet
 * draws as fully (the floor boards of a tower). Equal: the same ways, loads, breakers, cables and settings, down to the
 * final circuits. Names that only carry the level, the phase a single-phase way is on, the board above and the length of
 * the incoming cable may differ; the list on the sheet gives those (src/docs/typicalSheet.ts). */
export interface TypicalBoards {
  /** The board drawn, then every board it stands for, in project order. */
  ids: string[];
}

/** What is each board's or circuit's own. */
const OWN_BOARD = new Set<string>(['id', 'uid', 'level', 'upstreamId', 'planPoint', 'mountingHeightM', 'earthRiser', 'generated', 'typical', 'txRef'] satisfies (keyof Board)[]);
const OWN_FEEDER = new Set<string>(['id', 'uid', 'boardId', 'feedsBoardId', 'trayRoute', 'cadVerticalM', 'lengthToCheck', 'elvLoad', 'fromRoom'] satisfies (keyof Feeder)[]);
/** Also left out of the drawn board itself and of its incoming cable. */
const OWN_ROOT = new Set<string>(['name', 'location'] satisfies (keyof Board)[]);
const OWN_INCOMER = new Set<string>([...OWN_FEEDER, 'name', 'lengthM', 'way', 'remarks'] satisfies string[]);

interface Index { boards: readonly Board[]; byId: Map<string, Board>; ways: Map<string, Feeder[]>; incomer: Map<string, Feeder>; below: Map<string, Set<string>>; keys: Map<string, string> }
const indexes = new WeakMap<readonly Feeder[], Index>();

function indexOf(p: Project): Index {
  const had = indexes.get(p.feeders);
  if (had?.boards === p.boards) return had;
  const ways = new Map<string, Feeder[]>(), incomer = new Map<string, Feeder>();
  for (const f of p.feeders) {
    (ways.get(f.boardId) ?? ways.set(f.boardId, []).get(f.boardId)!).push(f);
    if (f.feedsBoardId) incomer.set(f.feedsBoardId, f);
  }
  const x: Index = { boards: p.boards, byId: new Map(p.boards.map((b) => [b.id, b])), ways, incomer, below: new Map(), keys: new Map() };
  indexes.set(p.feeders, x);
  return x;
}

/** A board and every board below it. */
function below(x: Index, id: string): Set<string> {
  const had = x.below.get(id);
  if (had) return had;
  const out = new Set([id]);
  for (const b of out) for (const f of x.ways.get(b) ?? []) if (f.feedsBoardId) out.add(f.feedsBoardId);
  x.below.set(id, out);
  return out;
}

/** The one phase a single-phase board is on, or undefined. */
function onePhase(x: Index, id: string): string | undefined {
  const b = x.byId.get(id), seen = new Set<string>();
  for (const f of x.ways.get(id) ?? []) if (f.feedsBoardId) { const q = onePhase(x, f.feedsBoardId); seen.add(q ?? 'RYB'); } else seen.add(f.phase ?? 'RYB');
  for (const w of b?.spareWays ?? []) if (w.kind === 'spare' && w.phase) seen.add(w.phase);
  const [only] = seen;
  return seen.size === 1 && only.length === 1 ? only : undefined;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Fingerprint of what a board draws and feeds; equal boards have equal ones. */
function boardKey(x: Index, rootId: string): string {
  const had = x.keys.get(rootId);
  if (had !== undefined) return had;
  // The parts of its reference that carry a number and a letter ("L01" of SB-L01, also as "L1") are the level, wherever a name repeats them.
  const marks = rootId.split(/[-_ /.]+/).filter((t) => /\d/.test(t) && (/[A-Za-z]/.test(t) || t.length > 1));
  const level = marks.length ? new RegExp(`(?<![A-Za-z0-9])(?:${[...new Set(marks.flatMap((t) => [t, t.replace(/([A-Za-z])0+(?=\d)/g, '$1')]))].map(escRe).join('|')})(?![A-Za-z0-9])`, 'g') : undefined;
  /** A value without the board's own references, and with its one phase as a mark. */
  const plain = (v: unknown, ownIds: string[], phase: string | undefined, skip?: ReadonlySet<string>): unknown => {
    if (typeof v === 'string') {
      let s = v;
      for (const id of ownIds) s = s.split(id).join('#');
      if (level) s = s.replace(level, '#');
      return phase ? s.replace(new RegExp(`(?<![A-Za-z0-9])${phase}(?=\\d*(?![A-Za-z0-9]))`, 'g'), '~') : s;
    }
    if (Array.isArray(v)) return v.map((e) => plain(e, ownIds, phase, NESTED));
    if (v && typeof v === 'object') return Object.entries(v).filter(([k, e]) => e !== undefined && !skip?.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, e]) => [k, plain(e, ownIds, phase, NESTED)]);
    return v;
  };
  const walk = (id: string, seen: Set<string>): unknown => {
    const b = x.byId.get(id);
    if (!b || seen.has(id)) return null;
    seen.add(id);
    const phase = id === rootId && !isDbBoard(b) ? undefined : onePhase(x, id), own = [id, rootId].sort((p, q) => q.length - p.length);
    return [plain(b, own, phase, id === rootId ? new Set([...OWN_BOARD, ...OWN_ROOT]) : OWN_BOARD), (x.ways.get(id) ?? []).map((f) => {
      const to = f.feedsBoardId;
      return [plain(f, to ? [to, ...own].sort((p, q) => q.length - p.length) : own, to ? onePhase(x, to) : phase, OWN_FEEDER), to ? walk(to, seen) : null];
    })];
  };
  // Single-phase ways may move on by a phase from board to board, but share the phases between them in the same way.
  const order: string[] = [];
  const turn = singlePhaseWays(x, rootId).map(({ phase }) => { if (!order.includes(phase)) order.push(phase); return order.indexOf(phase); });
  const incomer = x.incomer.get(rootId), root = x.byId.get(rootId);
  const key = JSON.stringify([walk(rootId, new Set()), turn, incomer ? plain(incomer, [rootId], root && isDbBoard(root) ? onePhase(x, rootId) : undefined, OWN_INCOMER) : null]);
  x.keys.set(rootId, key);
  return key;
}
const NESTED: ReadonlySet<string> = new Set(['id', 'uid']);

/** Its ways that lead to a single-phase board: the way's place (from 1) and the phase. */
function singlePhaseWays(x: Index, id: string): { way: number; phase: string }[] {
  return (x.ways.get(id) ?? []).flatMap((f, i) => { const phase = f.feedsBoardId ? onePhase(x, f.feedsBoardId) : undefined; return phase ? [{ way: i + 1, phase }] : []; });
}
export const phasesOfWays = (p: Project, id: string) => singlePhaseWays(indexOf(p), id);

/** The one board a sheet is about: a sub-main board, alone or with boards it feeds. */
function rootOn(x: Index, s: DrawingSheet): string | undefined {
  if (s.kind !== 'system' || s.view || !s.boards.length) return undefined;
  const on = new Set(s.boards.filter((id) => x.byId.has(id))), roots = [...on].filter((id) => !on.has(x.byId.get(id)!.upstreamId ?? ''));
  if (roots.length !== 1) return undefined;
  const b = x.byId.get(roots[0])!;
  return b.upstreamId && !isDbBoard(b) && x.ways.get(b.id)?.length ? b.id : undefined;
}

/** Boards that are never drawn as another's: joined by a coupler or feeding a busbar riser. */
const alone = (p: Project) => new Set([...(p.ties ?? []).flatMap((t) => [t.a, t.b]), ...(p.busRisers ?? []).flatMap((r) => (r.sourceBoardId ? [r.sourceBoardId] : []))]);

/** The sheets of a set that stand for more than the board they draw, by sheet id. */
export function typicalSheets(p: Project, set: DrawingSet): Map<string, TypicalBoards> {
  const out = new Map<string, TypicalBoards>(), x = indexOf(p);
  const own = new Map<string, string>(); // sheet → the board it is about
  for (const s of set.sheets) { const r = rootOn(x, s); if (r) own.set(s.id, r); }
  if (!own.size) return out;
  const roots = new Set(own.values()), taken = new Set<string>(), apart = alone(p);
  const drawnOn = set.sheets.filter((s) => s.kind === 'system').map((s) => ({ id: s.id, on: new Set(s.boards) }));
  const partOf = (id: string, on: Set<string>) => { let n = 0; for (const b of below(x, id)) if (on.has(b)) n++; return n; };
  for (const [sheetId, lead] of own) {
    if (taken.has(lead) || apart.has(lead)) continue;
    const kind = x.byId.get(lead)!.kind, ways = x.ways.get(lead)!.length, here = partOf(lead, drawnOn.find((d) => d.id === sheetId)!.on);
    const same = p.boards.filter((b) => b.id !== lead && b.upstreamId && b.kind === kind && !roots.has(b.id) && !taken.has(b.id) && !apart.has(b.id)
      && x.ways.get(b.id)?.length === ways && !drawnOn.some((d) => d.id !== sheetId && partOf(b.id, d.on) >= here) && boardKey(x, b.id) === boardKey(x, lead));
    if (!same.length) continue;
    const members = new Set([lead, ...same.map((b) => b.id)]);
    for (const id of members) taken.add(id);
    out.set(sheetId, { ids: [lead, ...p.boards.filter((b) => b.id !== lead && members.has(b.id)).map((b) => b.id)] });
  }
  return out;
}

/** The first of each kind of equal boards among `ids`, with the boards equal to it (itself first). */
export function equalBoards(p: Project, ids: readonly string[]): string[][] {
  const x = indexOf(p), apart = alone(p), groups = new Map<string, string[]>();
  for (const id of ids) { const k = apart.has(id) ? id : boardKey(x, id); (groups.get(k) ?? groups.set(k, []).get(k)!).push(id); }
  return [...groups.values()];
}

/** Every board that a typical sheet stands for without drawing it, with the boards below it, by the sheet it is on. */
export function boardsByTypical(p: Project, set: DrawingSet): Map<string, DrawingSheet> {
  const out = new Map<string, DrawingSheet>(), x = indexOf(p);
  for (const [id, t] of typicalSheets(p, set)) {
    const s = set.sheets.find((q) => q.id === id)!, full = s.boards.length > 1;
    for (const b of t.ids.slice(1)) for (const d of full ? below(x, b) : [b]) out.set(d, s);
  }
  return out;
}

/** References as runs: ["SB-01", "SB-04"], ["SB-06", "SB-09"]. In the order given. */
export function runsOfRefs(refs: readonly string[]): [string, string][] {
  const at = (s: string) => { const m = /^(.*?)(\d+)$/.exec(s); return m ? { pre: m[1], no: Number(m[2]) } : undefined; };
  const out: [string, string][] = [];
  for (const r of refs) {
    const last = out[out.length - 1], a = last && at(last[1]), b = at(r);
    if (a && b && a.pre === b.pre && b.no === a.no + 1) last[1] = r;
    else out.push([r, r]);
  }
  return out;
}

/** "L1–L4, L6–L9": the levels of these boards, or '' where one has no level. */
export function typicalLevels(project: Project, ids: readonly string[]): string {
  const tags = ids.map((id) => findFloor(project.building, project.boards.find((b) => b.id === id)?.level)?.tag);
  if (!tags.every(Boolean)) return '';
  return runsOfRefs([...new Set(tags as string[])]).map(([a, b]) => (a === b ? a : `${a}–${b}`)).join(', ');
}
