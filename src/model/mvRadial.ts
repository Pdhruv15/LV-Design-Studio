import type { RingItem } from '../diagram/mvArrangement';
import type { MvLoop } from '../types';

/** A loop's network type; absent, or a value this version does not know, is an open ring. */
export const networkTypeOf = (loop?: MvLoop): MvLoop['networkType'] =>
  (loop?.networkType === 'radial' || loop?.networkType === 'closed-ring' ? loop.networkType : undefined);

/** A radial feeder has one supply: a normally open switch on it cuts off everything after it. Shared by the loop checks
 * (mvLoops) and the substation checks (substations). */
export interface RadialOpening {
  /** How many of the ring's items, from the supply end, are still fed. */
  fed: number;
  /** RMUs cut off: with R1 open the unit itself and all after it, with R2 open those after it. */
  cut: number;
  /** Transformer units cut off, on those RMUs or with no RMU. */
  tx: number;
  /** The RMU whose switch opens the feeder (the first in feeder order). */
  at?: string;
}

/** `units` is `txUnits`: a board not in it is one transformer. */
export function radialOpening(items: RingItem[], units: Map<string, number>): RadialOpening {
  const i = items.findIndex((it) => it.kind === 'rmu' && !!it.normallyOpen);
  const it = items[i];
  if (!it || it.kind !== 'rmu') return { fed: items.length, cut: 0, tx: 0 };
  const fed = it.normallyOpen === 'R1' ? i : i + 1;
  const off = items.slice(fed);
  const boards = off.flatMap((x) => (x.kind === 'tap' ? [x.boardId] : x.tees.filter((t): t is string => !!t)));
  return { fed, cut: off.filter((x) => x.kind === 'rmu').length, tx: boards.reduce((n, id) => n + (units.get(id) ?? 1), 0), at: it.name };
}

/** The error's words: the RMUs cut off, else the transformers; undefined when nothing loses supply. */
export function cutOffText({ cut, tx }: RadialOpening): string | undefined {
  if (cut) return `N/O cuts off ${cut} RMU${cut === 1 ? '' : 's'}`;
  return tx ? `N/O cuts off ${tx} transformer${tx === 1 ? '' : 's'}` : undefined;
}
