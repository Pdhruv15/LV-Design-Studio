import type { Board, Feeder, Project } from '../types';

/** Typical DBs: the DBs of one villa or flat type share the circuits and settings of the first one. A change of the
 * typical DB goes to all of them; a linked DB that is changed itself stands on its own from then on, so nothing typed
 * is ever overwritten. Cable lengths, the board above and the name are each DB's own. */

/** Board.generated of a DB made for a unit type: this, the load group and the unit type. */
export const LA_DB = 'la:db:';
export const typicalKey = (b: Board): string | undefined => (b.generated?.startsWith(LA_DB) ? b.generated : undefined);

/** Settings that go with the circuits. */
const SETTINGS = ['pointWatts', 'pointItems', 'spareNames', 'spareWays', 'elcbGroupSize', 'elcbRatingA', 'elcbSensitivityMa', 'rcdType', 'elcbs', 'elcbKeepApart', 'rcboEveryCircuit', 'incomerDevice', 'spd'] as const satisfies readonly (keyof Board)[];
/** The size of the incomer, not its length or its route. */
const INCOMER = ['breakerRatingA', 'breakerIcuKa', 'breakerType', 'device', 'cableCsaMm2', 'parallel', 'cores', 'cableType', 'cpcMm2', 'manualSize'] as const satisfies readonly (keyof Feeder)[];
/** What belongs to one circuit on one board. */
const OWN = ['uid', 'trayRoute', 'cadVerticalM', 'lengthToCheck', 'elvLoad'] as const satisfies readonly (keyof Feeder)[];

const pick = <T extends object, K extends keyof T>(o: T, keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
/** Without the keys left out or undefined, in one order, so that two copies compare equal. */
const plain = (o: object, skip: readonly string[]) => JSON.stringify(Object.entries(o).filter(([k, v]) => v !== undefined && !skip.includes(k)).sort(([p], [q]) => (p < q ? -1 : 1)));

const circuitsOf = (p: Project, id: string) => p.feeders.filter((f) => f.boardId === id && !f.feedsBoardId);
const circuitId = (f: Feeder, from: string, to: string) => (f.id.startsWith(`${from}-`) ? `${to}${f.id.slice(from.length)}` : `${to}-${f.id}`);
const content = (b: Board, fs: Feeder[]) => plain(pick(b, SETTINGS), []) + fs.map((f) => circuitId(f, b.id, '') + plain(f, ['id', 'boardId', ...OWN])).sort().join('\n');

/** `ids` with the circuits and settings of the board `lead`. */
export function copyTypical(p: Project, lead: string, ids: readonly string[]): Project {
  const from = p.boards.find((b) => b.id === lead), to = new Set(ids);
  if (!from || !to.size) return p;
  const source = circuitsOf(p, lead), old = new Map(p.feeders.filter((f) => to.has(f.boardId)).map((f) => [f.id, f]));
  const copies = ids.flatMap((id) => source.map((f): Feeder => {
    const fid = circuitId(f, lead, id), was = old.get(fid);
    return { ...structuredClone(f), id: fid, boardId: id, ...pick(was ?? ({} as Feeder), OWN) };
  }));
  return {
    ...p,
    boards: p.boards.map((b) => (to.has(b.id) ? { ...b, ...structuredClone(pick(from, SETTINGS)) } : b)),
    feeders: [...p.feeders.filter((f) => !(to.has(f.boardId) && !f.feedsBoardId)), ...copies]
  };
}

/** Follows a change of the project: see above. `prev` is the project before it. */
export function syncTypical(next: Project, prev: Project): Project {
  if ((next.boards === prev.boards && next.feeders === prev.feeders) || !next.boards.some((b) => b.typical)) return next;
  let p = next;
  const set = (id: string, typical: Board['typical']) => { p = { ...p, boards: p.boards.map((b) => { if (b.id !== id) return b; const { typical: _t, ...rest } = b; return typical ? { ...rest, typical } : rest; }) }; };
  for (const b of next.boards) if (b.typical && !typicalKey(b)) set(b.id, undefined);

  const before = new Map(prev.boards.map((b) => [b.id, b]));
  const byBoard = (x: Project) => { const m = new Map<string, Feeder[]>(); for (const f of x.feeders) if (!f.feedsBoardId) { const l = m.get(f.boardId); if (l) l.push(f); else m.set(f.boardId, [f]); } return m; };
  const was = byBoard(prev), now = byBoard(next);
  const changed = (b: Board) => {
    const old = before.get(b.id), fs = now.get(b.id) ?? [], olds = was.get(b.id) ?? [];
    if (!old || (old === b && fs.length === olds.length && fs.every((f, i) => f === olds[i]))) return false;
    return content(b, fs) !== content(old, olds);
  };
  const groups = new Map<string, Board[]>();
  for (const b of p.boards) { const k = b.typical && typicalKey(b); if (k) groups.set(k, [...(groups.get(k) ?? []), b]); }
  for (const bs of groups.values()) {
    // One typical DB: the one that was there before a copy was made, or the next one when it was deleted.
    const leads = bs.filter((b) => b.typical === 'lead'), lead = leads.find((b) => before.has(b.id)) ?? leads[0] ?? bs[0];
    if (lead.typical !== 'lead') set(lead.id, 'lead');
    for (const b of leads) if (b !== lead) set(b.id, 'linked');
    const others = bs.filter((b) => b !== lead);
    if (changed(lead)) p = copyTypical(p, lead.id, others.map((b) => b.id));
    else {
      const own = others.filter(changed);
      if (own.length) { const want = content(lead, now.get(lead.id) ?? []); for (const b of own) if (content(b, now.get(b.id) ?? []) !== want) set(b.id, undefined); }
    }
    // A new size of its incomer goes with it; a longer cable of one DB can still be sized by itself.
    const inc = (x: Project, id: string) => x.feeders.find((f) => f.feedsBoardId === id), a = inc(next, lead.id), o = inc(prev, lead.id);
    if (a && o && a !== o && plain(pick(a, INCOMER), []) !== plain(pick(o, INCOMER), [])) {
      const ids = new Set(others.map((b) => b.id));
      p = { ...p, feeders: p.feeders.map((f) => (f.feedsBoardId && ids.has(f.feedsBoardId) ? { ...f, ...pick(a, INCOMER) } : f)) };
    }
  }
  return p;
}
