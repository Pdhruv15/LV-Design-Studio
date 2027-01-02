import type { Floor } from './levels';

/** Boards that only some of the typical floors have (a corridor board on every third floor): the floors stay one
 * typical group and these boards are listed under it with their levels. Used by the DB riser (src/model/dbRiser.ts) and
 * the earthing drawings (src/model/earthRiser.ts). */

/** A board as its floor shows it: `key` is equal for boards drawn the same way, `names` its reference with xx for the level. */
export interface FloorItem { id: string; key: string; names: string[] }
/** `ids`: the boards of a floor that are not on floor `like`, which has the rest of them and no others. */
export interface FloorExtra { like: number; ids: string[] }

/** Letter and number of a numbered level: L03 → L, 3; undefined for GF, RF and the like. */
export const levelNo = (f: Floor) => { const m = /^([A-Z])0*(\d+)$/.exec(f.tag); return m ? { letter: m[1], n: m[2] } : undefined; };
/** A name with one number that is the level's written as xx: SMDB-L03 → SMDB-Lxx, DB-3-3 → DB-xx-3 or DB-3-xx. The level's own tag first. */
export function levelNames(name: string, f: Floor): string[] {
  const no = levelNo(f);
  if (!no) return [];
  const out: string[] = [];
  for (const re of [new RegExp(`(?<=${no.letter})0*${no.n}(?!\\d)`, 'g'), new RegExp(`(?<!\\d)0*${no.n}(?!\\d)`, 'g')])
    for (const m of name.matchAll(re)) out.push(`${name.slice(0, m.index)}xx${name.slice(m.index + m[0].length)}`);
  return out;
}

/** For each floor, the boards it has over a more common floor of the list; undefined where there are none. A floor that
 * differs in any other way (a larger board, one missing), or has more boards of its own than common ones, is left alone. */
export function floorExtras(floors: readonly FloorItem[][]): (FloorExtra | undefined)[] {
  const tally = (items: readonly FloorItem[]) => { const m = new Map<string, number>(); for (const x of items) m.set(x.key, (m.get(x.key) ?? 0) + 1); return m; };
  const sets = new Map<string, { like: number; floors: number; size: number; n: Map<string, number> }>();
  const sigs = floors.map((items, i) => {
    const sig = items.map((x) => x.key).sort().join('\n'), had = sets.get(sig);
    if (had) had.floors++; else sets.set(sig, { like: i, floors: 1, size: items.length, n: tally(items) });
    return sig;
  });
  return floors.map((items, i) => {
    const own = sets.get(sigs[i])!;
    let to: typeof own | undefined;
    for (const c of sets.values()) {
      if (!c.size || c.size >= own.size || own.size > 2 * c.size || c.floors <= own.floors || [...c.n].some(([k, n]) => (own.n.get(k) ?? 0) < n)) continue;
      if (!to || c.floors > to.floors || (c.floors === to.floors && c.size > to.size)) to = c;
    }
    if (!to) return undefined;
    const ids: string[] = [], usual = new Set(floors[to.like].flatMap((x) => x.names));
    for (const [k, n] of own.n) {
      const over = n - (to.n.get(k) ?? 0);
      if (!over) continue;
      // Of boards drawn the same way, the ones whose reference the common floor does not have.
      const list = items.filter((x) => x.key === k), known = (x: FloorItem) => x.names.some((t) => usual.has(t));
      ids.push(...[...list.filter((x) => !known(x)), ...list.filter(known).reverse()].slice(0, over).map((x) => x.id));
    }
    return { like: to.like, ids };
  });
}
