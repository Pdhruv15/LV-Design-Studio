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
  /** Primary selective RMUs beyond it that could no longer change over to this feeder. */
  alternates?: string[];
}

/** An item of a feeder's route: `from` = it is here as an alternate (its normal feeder's id); `second` = it has another
 * feeder that reaches it, so losing this one does not leave it without supply; `moved` = its normal feeder does not
 * supply it (an open switch before it, or the supply off), so it runs on the alternate all the time. `either` = its normal supply
 * is off but held by its own generators: it may run on either feeder, so both carry it. */
export type RouteItem = RingItem & { from?: string; second?: boolean; moved?: boolean; either?: boolean };

/** `units` is `txUnits`: a board not in it is one transformer. */
export function radialOpening(items: RouteItem[], units: Map<string, number>): RadialOpening {
  const i = items.findIndex((it) => it.kind === 'rmu' && !!it.normallyOpen);
  const it = items[i];
  if (!it || it.kind !== 'rmu') return { fed: items.length, cut: 0, tx: 0 };
  const fed = it.normallyOpen === 'R1' ? i : i + 1;
  const beyond = items.slice(fed);
  const off = beyond.filter((x) => !x.from && !x.second);
  const alternates = beyond.flatMap((x) => (x.from && x.kind === 'rmu' ? [x.name] : []));
  const boards = off.flatMap((x) => (x.kind === 'tap' ? [x.boardId] : x.tees.filter((t): t is string => !!t)));
  return { fed, cut: off.filter((x) => x.kind === 'rmu').length, tx: boards.reduce((n, id) => n + (units.get(id) ?? 1), 0), at: it.name, ...(alternates.length ? { alternates } : {}) };
}

/** The error's words: the RMUs cut off, else the transformers; undefined when nothing loses supply. */
export function cutOffText({ cut, tx, alternates }: RadialOpening): string | undefined {
  const lost = cut ? `${cut} RMU${cut === 1 ? '' : 's'}` : tx ? `${tx} transformer${tx === 1 ? '' : 's'}` : undefined;
  const alt = alternates?.length ? `the alternate of ${alternates.join(', ')}` : undefined;
  if (lost) return `N/O cuts off ${lost}${alt ? ` and ${alt}` : ''}`;
  return alt ? `N/O cuts ${alt}` : undefined;
}
