import { boardsOnGenerator, generatorBoards, generatorLead } from '../model/generatorSets';
import { genTag, txUnits, unitName } from '../model/earthingPlan';
import { mainBoards, txTag } from '../model/transformers';
import type { Board, Project, SourceConnection } from '../types';
import { TYPICAL_BUSBAR_DATA } from './busbar';
import { boardVoltageV } from './boardVoltage';
import { deratedAmpacityA, selectCableRuns } from './electrical';
import { breakerRatings, transformerBreakerA } from './sizing';

/** The link between a source and its main board: a generator's breaker and cable, a transformer's LV breaker and link.
 * Sized on the rated current of the source, not on the load: the source may be loaded up to its rating. */

export interface SourceLink {
  /** Rated current of the source at the board's voltage, A. */
  ratedA: number;
  /** Breaker at the source end: the next standard rating at or above the rated current. */
  breakerA?: number;
  /** 4-core cables in parallel that carry the breaker rating within the voltage drop. */
  cable?: { csaMm2: number; runs: number };
  /** Busbar trunking rating that carries the breaker rating (for a transformer, or a large set). */
  buswayA?: number;
}

/** Most parallel runs of a source's cable. */
const MAX_RUNS = 8;
type CableBasis = Pick<Project, 'ambientC' | 'vdTempC'>;

/** `kva` at `voltageV`; `lengthM` of the link; `vdPct` the voltage drop allowed on it (1 % unless given); `givenBreakerA`
 * the breaker it has, else the next standard rating. */
export function sizeSourceLink(project: CableBasis, kva: number, voltageV: number, lengthM: number, vdPct = 1, buswayRatings: number[] = [], givenBreakerA?: number): SourceLink | undefined {
  if (!(kva > 0) || !(voltageV > 0) || !(lengthM >= 0)) return undefined;
  const ratedA = (kva * 1000) / (Math.sqrt(3) * voltageV);
  const breakerA = givenBreakerA ?? breakerRatings().find((a) => a >= ratedA - 1e-6);
  const cable = breakerA ? selectCableRuns(ratedA, lengthM, voltageV, 4, 0.8, project.ambientC, vdPct, breakerA, MAX_RUNS, undefined, project.vdTempC) ?? undefined : undefined;
  const buswayA = breakerA ? [...buswayRatings].sort((a, b) => a - b).find((a) => a >= breakerA) : undefined;
  return { ratedA, ...(breakerA ? { breakerA } : {}), ...(cable ? { cable: { csaMm2: cable.csaMm2, runs: cable.runs } } : {}), ...(buswayA ? { buswayA } : {}) };
}

/** The smallest cable that fits for each number of runs in parallel, to choose from. */
export function sourceCableChoices(project: CableBasis, kva: number, voltageV: number, lengthM: number, breakerA: number, vdPct = 1): { csaMm2: number; runs: number }[] {
  const ratedA = (kva * 1000) / (Math.sqrt(3) * voltageV), out: { csaMm2: number; runs: number }[] = [];
  for (let n = 1; n <= MAX_RUNS && out.length < 4; n++) {
    const c = selectCableRuns(ratedA, lengthM, voltageV, 4, 0.8, project.ambientC, vdPct, breakerA, n, undefined, project.vdTempC, undefined, undefined, (_mm2, runs) => runs === n);
    if (c) out.push({ csaMm2: c.csaMm2, runs: c.runs });
  }
  return out;
}

/** Copper trunking ratings in the project's busbar data. */
export const linkBuswayRatings = (project: Pick<Project, 'busbarData'>): number[] => (project.busbarData ?? TYPICAL_BUSBAR_DATA).cu.map((t) => t.ratingA).sort((a, b) => a - b);

/** A source as an item of its own: its breaker, its connection and the boards it feeds. */
export interface SourceItem {
  kind: 'gen' | 'tx';
  tag: string;
  /** The board that has the source, and every board it feeds. */
  board: Board;
  feeds: string[];
  kva: number;
  /** Transformers of this rating on the board, each with its own connection. */
  units: number;
  voltageV: number;
  given: SourceConnection;
  type: NonNullable<SourceConnection['type']>;
  ratedA: number;
  /** The breaker used: typed, or the calculated one. */
  breakerA?: number;
  calculated: SourceLink;
  cable?: { csaMm2: number; runs: number };
  buswayA?: number;
  /** Why a typed value does not fit. */
  problems: string[];
}

const positive = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

function itemOf(project: Project, kind: 'gen' | 'tx', board: Board, tag: string, feeds: string[], units: number): SourceItem | undefined {
  const kva = kind === 'gen' ? board.standby!.kva : board.sourceKva!, given = (kind === 'gen' ? board.standby!.link : board.sourceLink) ?? {};
  const voltageV = boardVoltageV(project, board.id), type = given.type ?? (kind === 'gen' ? 'fire-cable' : 'busway');
  // A transformer's breaker is the incomer of its main board; two on one board share its rating, so each takes its own.
  const own = kind === 'gen' ? given.breakerA : (units === 1 ? board.supply?.ratingA ?? board.ratedCurrentA : undefined) ?? transformerBreakerA(kva, voltageV);
  const lengthM = positive(given.lengthM) ? given.lengthM : 0;
  const calculated = sizeSourceLink(project, kva, voltageV, lengthM, 1, linkBuswayRatings(project), positive(own) ? own : undefined);
  if (!calculated) return undefined;
  const { ratedA, breakerA } = calculated, problems: string[] = [];
  const cable = type === 'busway' ? undefined : given.cable ?? calculated.cable, buswayA = type === 'busway' ? given.buswayA ?? calculated.buswayA : undefined;
  if (breakerA && breakerA < ratedA - 1e-6) problems.push(`The ${breakerA} A breaker is below the rated current of the ${kind === 'gen' ? 'generator' : 'transformer'}, ${ratedA.toFixed(0)} A`);
  if (breakerA && given.cable && cable) {
    const iz = deratedAmpacityA(cable.csaMm2, project.ambientC, cable.runs);
    const fits = sourceCableChoices(project, kva, voltageV, lengthM, breakerA).some((c) => c.runs === cable.runs && c.csaMm2 <= cable.csaMm2);
    if (iz < breakerA) problems.push(`The cable carries ${iz.toFixed(0)} A, below its ${breakerA} A breaker`);
    else if (!fits) problems.push('The voltage drop on the cable is above 1 %');
  }
  if (breakerA && given.buswayA && type === 'busway' && given.buswayA < breakerA) problems.push(`The ${given.buswayA} A trunking is below its ${breakerA} A breaker`);
  if (type !== 'busway' && !cable) problems.push('No cable in the cable data fits: use busbar trunking');
  if (type === 'busway' && !buswayA) problems.push('No trunking in the busbar data carries the breaker');
  return { kind, tag, board, feeds, kva, units, voltageV, given, type, ratedA, ...(breakerA ? { breakerA } : {}), calculated, ...(cable ? { cable } : {}), ...(buswayA ? { buswayA } : {}), problems };
}

/** The connection of the transformer on a main board. */
export function transformerLink(project: Project, b: Board): SourceItem | undefined {
  return b.sourceKva && !b.upstreamId ? itemOf(project, 'tx', b, txTag(project, b.id) ?? b.id, [b.id], b.sourceLink ? txUnits(project).get(b.id) ?? 1 : 1) : undefined;
}
/** The connection of the generator feeding a board (its own or a shared one). */
export function generatorLink(project: Project, b: Board): SourceItem | undefined {
  if (!b.standby) return undefined;
  const lead = generatorLead(project, b);
  return itemOf(project, 'gen', lead, genTag(generatorBoards(project).indexOf(lead)), boardsOnGenerator(project, lead).map((x) => x.id), 1);
}

/** Every generator and transformer with its connection, generators first. */
export function sourceItems(project: Project): SourceItem[] {
  const units = txUnits(project);
  return [
    ...generatorBoards(project).flatMap((b) => generatorLink(project, b) ?? []),
    ...mainBoards(project).filter((b) => b.sourceKva).flatMap((b) => itemOf(project, 'tx', b, unitName(txTag(project, b.id) ?? b.id, 1, 1), [b.id], units.get(b.id) ?? 1) ?? [])
  ];
}

/** A connection is drawn and measured once its length is given. */
export const linkGiven = (s: SourceItem | undefined): s is SourceItem => !!s && positive(s.given.lengthM);
/** "2 × 4C 185 mm² FR" or "BUSBAR TRUNKING 2500 A". */
export function linkText(s: Pick<SourceItem, 'type' | 'cable' | 'buswayA'>): string {
  if (s.type === 'busway') return s.buswayA ? `BUSBAR TRUNKING ${s.buswayA} A` : 'BUSBAR TRUNKING';
  return s.cable ? `${s.cable.runs > 1 ? `${s.cable.runs} × ` : ''}4C ${s.cable.csaMm2} mm²${s.type === 'fire-cable' ? ' FR' : ''}` : 'CABLE';
}
const deviceOf = (a: number) => (a >= 630 ? 'ACB' : 'MCCB');
/** The breaker of a generator, "630 A 4P ACB". */
export const linkBreakerText = (s: Pick<SourceItem, 'breakerA'>): string => (s.breakerA ? `${s.breakerA} A 4P ${deviceOf(s.breakerA)}` : '');

/** What the drawings write under a generator's rating: its breaker, its cable with the length, and its other boards. */
export function generatorNotes(project: Project, b: Board): string[] {
  const s = b.standby?.link || project.boards.some((x) => x.standby?.sharedWith) ? generatorLink(project, b) : undefined;
  if (!s) return [];
  const others = s.feeds.filter((id) => id !== s.board.id);
  return [...(linkGiven(s) ? [linkBreakerText(s), `${linkText(s)} · ${s.given.lengthM} m`] : []), ...(others.length ? [`also to ${others.join(', ')}`] : [])].filter(Boolean);
}
/** The connection of a transformer as the drawings write it, "BUSBAR TRUNKING 2500 A · 9 m"; blank until its length is given. */
export function transformerNote(project: Project, b: Board): string | undefined {
  const s = positive(b.sourceLink?.lengthM) ? transformerLink(project, b) : undefined;
  return s ? `${s.units > 1 ? `${s.units} × ` : ''}${linkText(s)} · ${s.given.lengthM} m` : undefined;
}
