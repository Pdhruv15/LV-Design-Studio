import { isLaDb } from '../calc/laTags';
import { groupBoardWays } from '../model/boardRiserWays';
import type { Board, Feeder, Project } from '../types';
import { boxedBoardIds } from './panelBox';
import type { DrawnProject } from './separateBoards';

/** Equal DBs of one villa or flat type on one panel, drawn on the SLD as one symbol: "DB-A-01 to 10 (10 nos.)". Only the
 * drawing changes: every DB stays in the project, and all figures come from the whole project. */
export interface DbGroup {
  /** The panel and the unit type: what "Show each DB" remembers (`DrawingInfo.openDbs`). */
  key: string;
  /** Every DB of the group and its incomer, in the same order. */
  ids: string[];
  feeders: string[];
  /** The typical DB of the type, which may stand on another panel. */
  lead: string;
  label: string;
  name: string;
  /** Their incomer lengths, when they differ: "40–75". */
  lengths?: string;
}

export const dbGroupKey = (b: Board): string => `${b.upstreamId}|${b.generated}`;

/** What belongs to one DB's incomer alone; everything else must be equal for one symbol to speak for all. */
const OWN: ReadonlySet<string> = new Set(['id', 'name', 'feedsBoardId', 'lengthM', 'lengthToCheck', 'uid', 'trayRoute', 'cadVerticalM'] satisfies (keyof Feeder)[]);
const same = (f: Feeder) => JSON.stringify(Object.entries(f).filter(([k, v]) => v !== undefined && !OWN.has(k)).sort(([a], [b]) => (a < b ? -1 : 1)));

const REF = /^(.*?)(\d+)$/;
/** References in short, runs as "01 to 10": "DB-A-01, 03 to 10". */
export function shortRefs(ids: readonly string[]): string {
  const at = ids.map((id) => { const m = REF.exec(id); return { pre: m?.[1] ?? id, no: m?.[2] ?? '' }; })
    .sort((a, b) => (a.pre === b.pre ? Number(a.no) - Number(b.no) : a.pre < b.pre ? -1 : 1));
  const out: string[] = [];
  for (let i = 0; i < at.length;) {
    let j = i;
    while (at[j + 1] && at[i].no && at[j + 1].pre === at[i].pre && Number(at[j + 1].no) === Number(at[j].no) + 1) j++;
    if (j === i + 1) j = i; // two in a row read better apart: "01, 02"
    const first = i > 0 && at[i - 1].pre === at[i].pre ? at[i].no : at[i].pre + at[i].no;
    out.push(j > i ? `${first} to ${at[j].no}` : first);
    i = j + 1;
  }
  return out.length > 4 ? `${out.slice(0, 3).join(', ')} …` : out.join(', ');
}
/** Way numbers in short: "1, 3–10". */
const wayText = (ways: readonly number[]) => shortRefs(ways.map(String)).replace(/ to /g, '–');

/** The names without their number, when that leaves one name. */
const commonName = (names: string[]) => { const s = new Set(names.map((n) => n.replace(/\s*\d+$/, ''))); return s.size === 1 ? [...s][0] : `${names[0]} …`; };

/** `drawn` with equal linked DBs as one symbol each; itself when there is nothing to group. `failing` are the circuits
 * that fail a check: a DB with one is never drawn as one with DBs that pass. */
export function groupEqualDbs<T extends Project>(drawn: T, whole: Project, failing: () => ReadonlySet<string>): T | (T & DrawnProject) {
  if ((drawn as DrawnProject).dbGroups) return drawn;
  const open = new Set(whole.drawing?.openDbs);
  const typical = drawn.boards.filter((b) => b.typical && isLaDb(b) && b.upstreamId && !open.has(dbGroupKey(b)));
  if (typical.length < 2) return drawn;
  const boxed = boxedBoardIds(drawn), incomers = new Map<string, Feeder[]>();
  for (const f of drawn.feeders) if (f.feedsBoardId) (incomers.get(f.feedsBoardId) ?? incomers.set(f.feedsBoardId, []).get(f.feedsBoardId)!).push(f);
  // A DB tapped off a busbar riser stands at its floor, and one with a fault point carries the mark.
  const alone = new Set((whole.faultPoints ?? []).flatMap((p) => [p.boardId, whole.feeders.find((f) => f.id === p.feederId)?.boardId, whole.feeders.find((f) => f.id === p.feederId)?.feedsBoardId]));
  for (const id of new Set((drawn.busRisers ?? []).map((r) => r.sourceBoardId))) if (id) for (const g of groupBoardWays(drawn, id).risers) for (const t of g.tapOffs) alone.add(t.board.id);

  const failed = failing(), bad = new Set(whole.feeders.filter((f) => failed.has(f.id)).flatMap((f) => [f.feedsBoardId ?? f.boardId]));
  const sets = new Map<string, { b: Board; f: Feeder }[]>();
  for (const b of typical) {
    const [f, ...more] = incomers.get(b.id) ?? [];
    if (!f || more.length || f.boardId !== b.upstreamId || !boxed.has(b.id) || alone.has(b.id)) continue;
    const k = [dbGroupKey(b), b.kind, JSON.stringify(b.existing ?? null), bad.has(b.id), same(f)].join('\n');
    (sets.get(k) ?? sets.set(k, []).get(k)!).push({ b, f });
  }
  const dbGroups: Record<string, DbGroup> = {}, gone = new Set<string>(), repOf = new Map<string, string>();
  for (const members of sets.values()) {
    if (members.length < 2) continue;
    const rep = members.find((m) => m.b.typical === 'lead') ?? members[0], ids = members.map((m) => m.b.id);
    const m = members.map((x) => x.f.lengthM), lo = Math.min(...m), hi = Math.max(...m);
    dbGroups[rep.b.id] = {
      key: dbGroupKey(rep.b), ids, feeders: members.map((x) => x.f.id),
      lead: whole.boards.find((b) => b.typical === 'lead' && b.generated === rep.b.generated)?.id ?? rep.b.id,
      label: `${shortRefs(ids)} (${ids.length} nos.)`, name: commonName(members.map((x) => x.b.name)),
      ...(lo < hi ? { lengths: `${lo}–${hi}` } : {})
    };
    for (const x of members) { repOf.set(x.f.id, rep.f.id); if (x !== rep) gone.add(x.b.id); }
  }
  if (!gone.size) return drawn;

  // The way numbers of the whole panel, so the ways beside a group keep theirs.
  const wayNos: Record<string, string> = {};
  const risers = new Set((drawn.busRisers ?? []).map((r) => r.sourceBoardId));
  for (const id of new Set(Object.keys(dbGroups).map((x) => drawn.boards.find((b) => b.id === x)!.upstreamId!))) {
    if (risers.has(id)) continue;
    const at = new Map<string, number[]>();
    drawn.feeders.filter((f) => f.boardId === id).forEach((f, i) => { const r = repOf.get(f.id) ?? f.id; at.set(r, [...(at.get(r) ?? []), i + 1]); });
    for (const [f, ways] of at) wayNos[f] = wayText(ways);
  }
  return {
    ...drawn, dbGroups, wayNos,
    boards: drawn.boards.filter((b) => !gone.has(b.id)),
    feeders: drawn.feeders.filter((f) => !gone.has(f.boardId) && !(f.feedsBoardId && gone.has(f.feedsBoardId)))
  };
}

/** Every circuit a drawing stands for, those of the DBs behind a group's symbol included. */
export const drawnFeederIds = (p: Project): Set<string> => new Set([...p.feeders.map((f) => f.id), ...Object.values((p as DrawnProject).dbGroups ?? {}).flatMap((g) => g.feeders)]);
/** The board or incomer drawn for one behind a group's symbol. */
export function drawnFor(p: Project): (id: string) => string {
  const m = new Map<string, string>();
  for (const [rep, g] of Object.entries((p as DrawnProject).dbGroups ?? {})) {
    const at = g.ids.indexOf(rep);
    g.ids.forEach((id) => m.set(id, rep));
    g.feeders.forEach((id) => m.set(id, g.feeders[at]));
  }
  return (id) => m.get(id) ?? id;
}
