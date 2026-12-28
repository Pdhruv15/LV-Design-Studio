import type { MvLoop, MvLoopSection, Project, Rmu } from '../types';
import { gridImpedance } from '../calc/electrical';
import { loadCurrent, matchSections, mvRing, mvRingType, sectionEnds, type MvRingResult } from '../calc/mvRing';
import type { Status } from '../calc/electrical';
import { rmuRecord, rmuWays } from '../calc/hvSupply';
import { boardTotals } from '../calc/summary';
import { mvPlan, type RmuItem } from '../diagram/mvArrangement';
import { updateRmu } from './hvSupply';
import { cutOffText, networkTypeOf, radialOpening, type RouteItem } from './mvRadial';
import { alternateOf, feederSupply, usableAlternate } from '../calc/mvAlternate';
import { feederRoutes } from './mvPrimary';
import { txUnits } from './earthingPlan';
import { mainBoards } from './transformers';
import { substationRows } from './substations';

/** Management and engineering checks for named MV RMU loops / rings (e.g. Loop 1, Loop 2), each carrying a set
 * of substations and RMUs with its own normally open point and ring cable rating. */

const key = (s: string) => s.trim().toLowerCase();
const clean = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && !(typeof v === 'number' && Number.isNaN(v)))) as T;

/** Next free "LOOP-n" id. */
export function nextLoopId(project: Project): string {
  const used = new Set((project.mvLoops ?? []).map((l) => l.id));
  let n = 0;
  let id: string;
  do { id = `LOOP-${++n}`; } while (used.has(id));
  return id;
}

/** Add a named MV loop (e.g. Loop 1, Loop 2). */
export function addMvLoop(project: Project, patch: Partial<Omit<MvLoop, 'id'>> = {}): { project: Project; loop: MvLoop } {
  const id = nextLoopId(project);
  const loop: MvLoop = clean({ id, name: patch.name?.trim() || id, ...patch });
  return { project: { ...project, mvLoops: [...(project.mvLoops ?? []), loop] }, loop };
}

/** Update an MV loop; blank optional fields are dropped. */
export function updateMvLoop(project: Project, id: string, patch: Partial<MvLoop>): Project {
  return { ...project, mvLoops: (project.mvLoops ?? []).map((l) => (l.id === id ? clean({ ...l, ...patch, id }) : l)) };
}

/** Set the typed values of the section between two neighbouring points of a loop (a field given as undefined is
 * cleared). Sections whose ends are no longer neighbours are dropped with the edit; an edit that changes nothing gives
 * the same project back. */
export function updateMvSection(project: Project, loopId: string, from: string, to: string, patch: Partial<Omit<MvLoopSection, 'from' | 'to'>>): Project {
  const loop = (project.mvLoops ?? []).find((l) => l.id === loopId);
  const points = loopSummaries(project).find((s) => s.loopId === loopId)?.points;
  if (!loop || !points) return project;
  const ends = sectionEnds(points, mvRingType(loop.networkType));
  const at = ends.findIndex(([f, t]) => f === from && t === to);
  if (at < 0) return project;
  const found = matchSections(loop.sections ?? [], ends);
  const old = found[at];
  // Not `clean`: the supply's end is ''.
  const next = Object.fromEntries(Object.entries({ ...old, ...patch, from, to }).filter(([, v]) => v !== undefined && !Number.isNaN(v))) as unknown as MvLoopSection;
  const fields = (s: MvLoopSection | undefined) => JSON.stringify(Object.entries(s ?? {}).filter(([k]) => k !== 'from' && k !== 'to').sort());
  if (fields(old) === fields(next)) return project;
  const sections = ends.flatMap((_, i) => {
    const s = i === at ? next : found[i];
    return s && Object.keys(s).length > 2 ? [s] : [];
  });
  return updateMvLoop(project, loopId, { sections: sections.length ? sections : undefined });
}

/** Remove an MV loop and clear `loopId` on any RMUs assigned to it. An RMU with an alternate takes it as its normal
 * feeder; a removed alternate is cleared. */
export function removeMvLoop(project: Project, id: string): Project {
  const mvLoops = (project.mvLoops ?? []).filter((l) => l.id !== id);
  const rmus = (project.rmus ?? []).map((r) => {
    if (r.loopId === id) {
      const next = mvLoops.find((l) => l.id === r.altLoopId);
      return clean({ ...r, loopId: next?.id, altLoopId: undefined, ...(next?.sourceId ? { sourceId: next.sourceId } : {}) });
    }
    return r.altLoopId === id ? clean({ ...r, altLoopId: undefined }) : r;
  });
  const { mvLoops: _l, rmus: _r, ...rest } = project;
  return {
    ...rest,
    ...(mvLoops.length ? { mvLoops } : {}),
    ...(rmus.length ? { rmus } : {})
  };
}

/** Assign (or unassign with undefined/'') an RMU to an MV loop. Also aligns `sourceId` when the loop names one.
 * Choosing the RMU's alternate feeder as the normal one swaps the two; an RMU on no loop keeps no alternate. */
export function assignRmuLoop(project: Project, rmuName: string, loopId: string | undefined): Project {
  const lid = loopId?.trim() || undefined;
  const loop = lid ? (project.mvLoops ?? []).find((l) => l.id === lid) : undefined;
  if (lid && !loop) return project;
  const rec = rmuRecord(project, rmuName.trim());
  const alt = !rec?.altLoopId ? {} : !lid ? { altLoopId: undefined } : lid === rec.altLoopId ? { altLoopId: rec.loopId } : {};
  return updateRmu(project, rmuName, { loopId: lid, ...alt, ...(loop?.sourceId ? { sourceId: loop.sourceId } : {}) });
}

/** Choose (or clear with undefined/'') an RMU's alternate feeder. Refused with no normal feeder, on an RMU with one
 * incoming way, or when it is the normal feeder itself. A stored N/O is dropped: the alternate's switch is the open one. */
export function setRmuAlternate(project: Project, rmuName: string, loopId: string | undefined): { project: Project; message?: string } {
  const name = rmuName.trim(), lid = loopId?.trim() || undefined;
  const rec = rmuRecord(project, name);
  if (!lid) return { project: rec?.altLoopId ? updateRmu(project, name, { altLoopId: undefined }) : project };
  const alt = (project.mvLoops ?? []).find((l) => l.id === lid);
  const normal = (project.mvLoops ?? []).find((l) => l.id === rec?.loopId);
  if (!alt || !rec) return { project, message: `${name}: put it on its normal feeder first` };
  if (rec.config && rmuWays(rec.config).ring < 2) return { project, message: `${name}: RT has one incoming way` };
  if (!normal) return { project, message: `${name}: put it on its normal feeder first` };
  if (normal.id === lid) return { project, message: `${name}: ${alt.name} is its normal feeder` };
  const next = updateRmu(project, name, { altLoopId: lid });
  return { project: usableAlternate(next, name) ? updateRmu(next, name, { normallyOpen: undefined }) : next };
}

/** Assign every RMU in a substation to an MV loop (e.g. put SS-1 and SS-2 on Loop 1, SS-3 and SS-4 on Loop 2). */
export function assignSubstationLoop(project: Project, substationName: string, loopId: string | undefined): Project {
  const target = key(substationName);
  const rmuSet = new Set<string>();
  for (const row of substationRows(project)) {
    if (key(row.name) === target) for (const m of row.rmus) rmuSet.add(m.name);
  }
  for (const b of mainBoards(project)) {
    if (b.substation && key(b.substation) === target && b.rmu?.trim()) rmuSet.add(b.rmu.trim());
  }
  for (const r of project.rmus ?? []) {
    if (r.substation && key(r.substation) === target) rmuSet.add(r.name);
  }
  let p = project;
  for (const name of rmuSet) p = assignRmuLoop(p, name, loopId);
  return p;
}

/** Set the single normally open point on a loop: clears any other N/O on the same loop and sets `way` on `rmuName`.
 * Pass `way = undefined` to clear the N/O on `rmuName`. Refuses single-ring-way (`RT`) RMUs. */
export function setLoopNormallyOpen(
  project: Project,
  loopId: string | undefined,
  rmuName: string,
  way: Rmu['normallyOpen']
): Project {
  const target = rmuName.trim();
  const cfg = rmuRecord(project, target)?.config;
  if (way && cfg && rmuWays(cfg).ring < 2) return project;
  if (way && usableAlternate(project, target)) return project; // set by the alternate feeder
  const lid = loopId?.trim() || undefined;
  let p = project;
  if (way) {
    for (const r of project.rmus ?? []) {
      if (r.name !== target && r.normallyOpen && (r.loopId || undefined) === lid) {
        p = updateRmu(p, r.name, { normallyOpen: undefined });
      }
    }
  }
  return updateRmu(p, target, { normallyOpen: way });
}

/** `note` is neutral: something to know, not a pass, warning or failure. */
export interface LoopCheck {
  status: Status | 'note';
  text: string;
  /** The changeover case the figure was taken from (a radial feeder RMUs can change over to). */
  when?: string;
  /** For RMUs running on their alternate ('changed-over') or counted on two feeders ('either-feeder'): which, and the
   * feeder they run on. */
  rmus?: string[];
  on?: string;
  /** What the check is about, for the sheets' own short words. */
  code: 'no-source' | 'no-transformer' | 'no-nop' | 'many-nop' | 'nop' | 'closed-nop' | 'closed-note' | 'radial' | 'radial-cut' | 'alternate' | 'changed-over' | 'either-feeder' | 'feeder-load' | 'loop-load' | 'section-load' | 'section-rating' | 'section-length';
}

export interface LoopSummary {
  /** Loop id when named (`MvLoop.id`), or undefined for an unnamed default ring. */
  loopId?: string;
  name: string;
  feedKind: NonNullable<MvLoop['feedKind']>;
  /** The loop's network type; absent = open ring. */
  networkType?: MvLoop['networkType'];
  /** Radial feeder with RMUs only: the current of the part still fed (all of it with no switch open). */
  feederCurrentA?: number;
  /** Radial feeder that RMUs can change over to: the current at its supply end in the worst case, and that case. */
  transferA?: number;
  transferCase?: string;
  /** Human-readable description of what feeds this loop (e.g. "GRID-1 (11 kV)", "Solar PV (5000 kVA)", "TX-1 (MDB-1)"). */
  feedLabel: string;
  sourceId?: string;
  mvSourceId?: string;
  txBoardId?: string;
  sourceKv: number;
  section?: 'A' | 'B';
  ratedA?: number;
  substations: string[];
  rmus: string[];
  transformers: string[];
  installedTxKva: number;
  demandKva: number;
  /** Open ring only. Normal-mode currents (A) on Leg 1 (left of N/O) and Leg 2 (right of N/O), when one N/O point is set. */
  leg1CurrentA?: number;
  leg2CurrentA?: number;
  /** Full-loop current (A) at MV if one leg feeds the entire loop (N−1 contingency). */
  fullLoopCurrentA: number;
  /** Loop loading (%) under N−1 full-loop feeding against `ratedA`, when `ratedA` is set. */
  loadingPct?: number;
  /** Normally open points set on this loop (`"RMU-2 (R2)"`). */
  normallyOpen: { rmu: string; way: 'R1' | 'R2' }[];
  checks: LoopCheck[];
  /** The loop's points in order: its RMUs, and `tx:<board id>` for a transformer with no RMU. */
  points: string[];
  /** The cable sections, for a named loop with something on it. */
  ring?: MvRingResult;
}

/** What a section's rating says, read the same way by the loop's status and the section's own: over or near it, or that
 * it has none while ratings are in use (the loop's RATED A, or anything typed on its sections). While something is missing
 * from the ring, a section with no cable is not called unrated where the loop's own rating still covers it: it says
 * "choose the cable size". */
export function sectionRating(ring: MvRingResult, i: number, loop: MvLoop): 'over' | 'near' | 'missing' | undefined {
  const s = ring.sections[i];
  if (s.pct !== undefined && s.pct > 80) return s.pct > 100 ? 'over' : 'near';
  const inUse = !!(loop.ratedA || loop.sections?.length);
  return inUse && !s.ratedA && (!ring.problem || s.cable || !loop.ratedA) ? 'missing' : undefined;
}

/** The loop's lines on its sections' ratings: the worst one over 80 % of its rating, and the first with none, so an
 * unchecked cable never looks fine; else that they are all within theirs. */
function sectionLoadChecks(ring: MvRingResult, loop: MvLoop): LoopCheck[] {
  const out: LoopCheck[] = [];
  const said = ring.sections.map((_, i) => sectionRating(ring, i, loop));
  let worst: number | undefined;
  ring.sections.forEach((s, i) => { if ((said[i] === 'over' || said[i] === 'near') && (worst === undefined || s.pct! > ring.sections[worst].pct!)) worst = i; });
  const when = worst === undefined ? undefined : ring.sections[worst].worstCase;
  if (worst !== undefined) out.push({ status: said[worst] === 'over' ? 'bad' : 'warn', code: 'section-load', text: `section ${worst + 1} ${said[worst]} rating${when ? ` with ${when}` : ''}` });
  const unrated = said.indexOf('missing');
  if (unrated >= 0) out.push({ status: 'warn', code: 'section-rating', text: `section ${unrated + 1} rating missing` });
  if (!out.length && ring.sections.every((s) => s.pct !== undefined)) out.push({ status: 'ok', code: 'section-load', text: 'Sections within rating' });
  return out;
}

/** Summarise every MV loop (named loops first, plus any unnamed rings in use) with substations, RMUs,
 * transformer capacity, demand, N−1 ring loading and normally-open point checks. */
export function loopSummaries(project: Project): LoopSummary[] {
  const plan = mvPlan(project);
  const byId = new Map(project.boards.map((b) => [b.id, b]));
  const sources = project.gridSources ?? [];
  const defaultKv = sources[0]?.kv && sources[0].kv > 0 ? sources[0].kv : 11;
  const seenLoops = new Set<string>();
  // Only radial feeders need the transformer units, and they are not free to work out.
  let unitsMemo: Map<string, number> | undefined;
  const out: LoopSummary[] = [];
  const routes = feederRoutes(project, plan);
  const loopById = new Map((project.mvLoops ?? []).map((l) => [l.id, l]));
  // RMUs whose alternate cannot count because one of its feeders is not radial: said on both loops.
  const notRadial = (project.rmus ?? []).flatMap((r) => { const a = alternateOf(project, r.name); return a?.notRadial ? [a] : []; });

  const describeFeed = (loop: MvLoop | undefined, sourceId: string | undefined, kv: number): { feedKind: NonNullable<MvLoop['feedKind']>; feedLabel: string } => {
    const kind: NonNullable<MvLoop['feedKind']> = loop?.feedKind
      ?? (loop?.mvSourceId ? 'mv-source' : loop?.txBoardId ? 'transformer' : 'grid');
    if (kind === 'mv-source') {
      const src = (project.mvSources ?? []).find((s) => s.id === loop?.mvSourceId);
      const label = src ? `${src.name} (${src.kind}, ${src.kva * (src.units ?? 1)} kVA)` : 'MV source not set';
      return { feedKind: kind, feedLabel: label };
    }
    if (kind === 'transformer') {
      const b = loop?.txBoardId ? byId.get(loop.txBoardId) : undefined;
      const label = b ? `${b.id}${b.sourceKva ? ` (${b.sourceKva} kVA TX)` : ''}` : 'Transformer not set';
      return { feedKind: kind, feedLabel: label };
    }
    const g = (sourceId && sources.find((x) => x.id === sourceId)) || sources[0];
    const base = g ? `${g.name} (${kv} kV)` : `Utility (${kv} kV)`;
    return { feedKind: kind, feedLabel: kind === 'mv-switchboard' ? `${base} · Bus ${loop?.section ?? 'A'}` : base };
  };

  const build = (
    loop: MvLoop | undefined,
    sourceId: string | undefined,
    sourceKv: number,
    items: (RmuItem | { kind: 'tap'; boardId: string; substation?: string })[],
    fallbackName: string
  ): LoopSummary => {
    // A radial feeder runs through the RMUs that can change over to it too, in the order its cable is laid.
    const radial = networkTypeOf(loop) === 'radial';
    const route: RouteItem[] = (radial && loop ? routes.get(loop.id) : undefined) ?? items;
    items = route.filter((it) => !it.from);
    const alternates = route.filter((it) => !!it.from);
    const kv = loop?.kv && loop.kv > 0 ? loop.kv : sourceKv;
    const { feedKind, feedLabel } = describeFeed(loop, sourceId, kv);
    const substations: string[] = [];
    const seenSs = new Set<string>();
    const rmus: string[] = [];
    const transformers: string[] = [];
    const normallyOpen: { rmu: string; way: 'R1' | 'R2' }[] = [];
    for (const it of items) {
      if (it.substation && !seenSs.has(key(it.substation))) {
        seenSs.add(key(it.substation));
        substations.push(it.substation);
      }
      if (it.kind === 'tap') {
        transformers.push(it.boardId);
      } else {
        rmus.push(it.name);
        if (it.normallyOpen) normallyOpen.push({ rmu: it.name, way: it.normallyOpen });
        for (const t of it.tees) if (t) transformers.push(t);
      }
    }
    let installedTxKva = 0;
    let demandKw = 0;
    let demandKvar = 0;
    for (const id of transformers) {
      const b = byId.get(id);
      if (b?.sourceKva) installedTxKva += b.sourceKva;
      const tot = boardTotals(project, id);
      demandKw += tot.demandKw;
      demandKvar += tot.demandKvar;
    }
    const demandKva = Math.hypot(demandKw, demandKvar);
    // A feeder that shares RMUs with another (an alternate into it or out of it) counts each transformer the same way on
    // both: its board's demand, else its rating. So an RMU loads either feeder alike, and an alternate never lowers one.
    const shared = alternates.length > 0 || route.some((it) => it.second !== undefined);
    const byDemand = demandKva > 0;
    const loadOf = (it: RouteItem) => {
      const ids = it.kind === 'tap' ? [it.boardId] : it.tees.filter((t): t is string => !!t);
      let kw = 0, kvar = 0;
      for (const id of ids) {
        const tot = shared || byDemand ? boardTotals(project, id) : undefined;
        if (tot && (!shared || Math.hypot(tot.demandKw, tot.demandKvar) > 0)) { kw += tot.demandKw; kvar += tot.demandKvar; }
        else kw += byId.get(id)?.sourceKva ?? 0;
      }
      return { kw, kvar };
    };
    const kvaOf = (slice: RouteItem[]) => {
      const all = slice.map(loadOf);
      return Math.hypot(all.reduce((a, x) => a + x.kw, 0), all.reduce((a, x) => a + x.kvar, 0));
    };
    // What the feeder supplies now: its own, and those running on it as their alternate.
    const carried = (it: RouteItem) => !!it.either || !!it.from === !!it.moved;
    const basisKva = shared ? kvaOf(route.filter(carried)) : byDemand ? demandKva : installedTxKva;
    const fullLoopCurrentA = kv > 0 ? basisKva / (Math.sqrt(3) * kv) : 0;

    const type = networkTypeOf(loop);
    const legOf = (slice: typeof items) => {
      let txKva = 0, pKw = 0, qKvar = 0;
      for (const it of slice) {
        const ids = it.kind === 'tap' ? [it.boardId] : it.tees.filter((t): t is string => !!t);
        for (const id of ids) {
          const b = byId.get(id);
          if (b?.sourceKva) txKva += b.sourceKva;
          const tot = boardTotals(project, id);
          pKw += tot.demandKw;
          qKvar += tot.demandKvar;
        }
      }
      return { txKva, demandKva: Math.hypot(pKw, qKvar) };
    };

    // Normal-mode open-loop split: when exactly one N/O switch is set, split the ring into Leg 1 (before N/O)
    // and Leg 2 (after N/O) to report each leg's current alongside the N−1 full-loop current.
    let leg1CurrentA: number | undefined;
    let leg2CurrentA: number | undefined;
    if (!type && normallyOpen.length === 1 && kv > 0) {
      const nop = normallyOpen[0];
      const splitIdx = items.findIndex((it) => it.kind === 'rmu' && it.name === nop.rmu);
      if (splitIdx >= 0) {
        // R1 open: this RMU sits on Leg 2; R2 open: this RMU sits on Leg 1.
        const cut = nop.way === 'R1' ? splitIdx : splitIdx + 1;
        const legKva = (slice: typeof items) => {
          const leg = legOf(slice);
          return leg.demandKva > 0 ? leg.demandKva : leg.txKva;
        };
        leg1CurrentA = legKva(items.slice(0, cut)) / (Math.sqrt(3) * kv);
        leg2CurrentA = legKva(items.slice(cut)) / (Math.sqrt(3) * kv);
      }
    }

    // A radial feeder carries what is still fed, on the same basis (demand, else transformer kVA) as the whole of it.
    const opening = type === 'radial' ? radialOpening(route, (unitsMemo ??= txUnits(project))) : undefined;
    const cutOff = opening && cutOffText(opening);
    let feederCurrentA: number | undefined;
    if (opening && route.some((it) => it.kind === 'rmu') && kv > 0) {
      feederCurrentA = kvaOf(route.slice(0, opening.fed).filter(carried)) / (Math.sqrt(3) * kv);
    }
    const inUse = !type || rmus.length > 0 || alternates.length > 0;

    // The cable sections: what is typed between neighbouring points, the rest from the loop's cable and length.
    const points = route.map((it) => (it.kind === 'tap' ? `tx:${it.boardId}` : it.name));
    const loadAt = (it: RouteItem) => { const { kw, kvar } = loadOf(it); return loadCurrent(kw, kvar, kv); };
    // Changeover cases: any one other feeder out, and any one other supply out (all its feeders at once).
    const cases: { name: string; loads: ReturnType<typeof loadAt>[] }[] = [];
    if (loop && alternates.length) {
      const nil = { r: 0, x: 0 };
      const when = (name: string, moves: (from: MvLoop) => boolean) => cases.push({ name, loads: route.map((it) => (carried(it) || (it.from && moves(loopById.get(it.from)!)) ? loadAt(it) : nil)) });
      const others = [...new Set(alternates.map((it) => it.from!))].map((id) => loopById.get(id)!);
      for (const g of others) when(`${g.name} out`, (from) => from.id === g.id);
      const mine = feederSupply(project, loop).key;
      const supplies = new Map(others.map((g) => { const s = feederSupply(project, g); return [s.key, s.name]; }));
      for (const [k, name] of supplies) if (k !== mine) when(`${name} out`, (from) => feederSupply(project, from).key === k);
    }

    let ring: MvRingResult | undefined;
    if (loop && route.length && kv > 0) {
      const grid = feedKind === 'grid' || feedKind === 'mv-switchboard' ? (sourceId && sources.find((g) => g.id === sourceId)) || sources[0] : undefined;
      const z = grid && !grid.off && grid.kv > 0 ? gridImpedance(grid, grid.kv * 1000) : undefined;
      const openCut = !type && normallyOpen.length === 1 ? items.findIndex((it) => it.kind === 'rmu' && it.name === normallyOpen[0].rmu) + (normallyOpen[0].way === 'R1' ? 0 : 1) : undefined;
      ring = mvRing({
        type: mvRingType(type),
        points: route.map((it, i) => ({ name: points[i], load: carried(it) ? loadAt(it) : { r: 0, x: 0 } })),
        ...(cases.length ? { cases } : {}),
        sections: loop.sections, cable: loop.cable, ratedA: loop.ratedA, lengthM: loop.lengthM,
        openSection: openCut,
        ...(opening ? { fed: opening.fed } : {}),
        closedNop: type === 'closed-ring' && normallyOpen.length > 0,
        ...(z && grid ? { supply: { z, kv: grid.kv } } : {})
      });
    }

    const transferA = cases.length ? ring?.sections[0]?.worstA : undefined;
    const transferCase = cases.length ? ring?.sections[0]?.worstCase : undefined;
    const ratedA = loop?.ratedA;
    const currentA = type === 'radial' ? transferA ?? feederCurrentA : fullLoopCurrentA;
    const loadingPct = ratedA && ratedA > 0 && currentA !== undefined && inUse ? (currentA / ratedA) * 100 : undefined;

    const checks: LoopCheck[] = [];
    const uncounted = loop && notRadial.find((a) => a.normal.id === loop.id || a.alt.id === loop.id);
    if (uncounted) checks.push({ status: 'warn', code: 'alternate', text: `${uncounted.notRadial!.name} not radial: alternate not counted` });
    // RMUs running on their alternate all the time: said on the feeder that carries them and on the one that does not.
    const movedIn = alternates.flatMap((it) => (it.moved && it.kind === 'rmu' ? [it.name] : []));
    if (movedIn.length) checks.push({ status: 'warn', code: 'changed-over', rmus: movedIn, on: loop!.name, text: `${movedIn.join(', ')} on the alternate all the time: in this feeder's normal load` });
    const onBoth = alternates.flatMap((it) => (it.either && it.kind === 'rmu' ? [it.name] : []));
    if (onBoth.length) checks.push({ status: 'warn', code: 'either-feeder', rmus: onBoth, on: loop!.name, text: `${onBoth.join(', ')} counted on this feeder too: the normal supply is on generators` });
    const movedOut = new Map<string, string[]>(); // by the feeder they run on
    for (const it of route) {
      if (it.from || !it.moved || it.kind !== 'rmu') continue;
      const on = loopById.get(alternateOf(project, it.name)!.alt.id)!.name;
      movedOut.set(on, [...(movedOut.get(on) ?? []), it.name]);
    }
    for (const [on, names] of movedOut) checks.push({ status: 'warn', code: 'changed-over', rmus: names, on, text: `${names.join(', ')} ${names.length > 1 ? 'run' : 'runs'} on ${on}, not on this feeder` });
    // A radial feeder or closed ring with no RMUs on it has nothing to check.
    if (inUse) {
      if (feedKind === 'mv-source' && !loop?.mvSourceId) {
        checks.push({ status: 'warn', code: 'no-source', text: 'Select an MV source for this loop' });
      } else if (feedKind === 'transformer' && !loop?.txBoardId) {
        checks.push({ status: 'warn', code: 'no-transformer', text: 'Select a transformer board for this loop' });
      }
      if (type === 'radial') {
        checks.push(cutOff
          ? { status: 'bad', code: 'radial-cut', text: cutOff }
          : { status: 'ok', code: 'radial', text: 'Radial feeder: no back-feed' });
      } else if (normallyOpen.length > 1) {
        checks.push({ status: 'bad', code: 'many-nop', text: `${normallyOpen.length} normally open points on this loop (should be ${type ? 0 : 1})` });
      } else if (type === 'closed-ring') {
        if (normallyOpen.length) checks.push({ status: 'warn', code: 'closed-nop', text: 'Normally open point set on a closed ring' });
      } else if (normallyOpen.length === 1) {
        checks.push({ status: 'ok', code: 'nop', text: `N/O at ${normallyOpen[0].rmu} (${normallyOpen[0].way})` });
      } else if (rmus.length >= 2) {
        checks.push({ status: 'warn', code: 'no-nop', text: 'No normally open point set on this loop' });
      }
      // The sections' own ratings take the place of the loop's overload check only when every one of them was compared,
      // so a section with no rating is still covered and the two cannot disagree.
      if (ring && loop) checks.push(...sectionLoadChecks(ring, loop));
      if (ring?.problem === 'no-length') checks.push({ status: 'bad', code: 'section-length', text: 'no length left for blank sections' });
      else if (ring?.differs) checks.push({ status: 'warn', code: 'section-length', text: 'sections differ from LENGTH m' });
      // The loop's RATED A then covers what was not compared: the most those sections carry. With nothing stored on the
      // sections, or a current that is not known, the loop's full current as ever.
      const left = ring?.sections.filter((x) => x.pct === undefined);
      if (loadingPct !== undefined && left?.length !== 0) {
        const basis = left?.map((x) => (type === 'radial' ? x.worstA ?? x.currentA : x.worstA));
        const amps = loop?.sections?.length && basis?.every((v) => v !== undefined) ? Math.max(...basis as number[]) : currentA!;
        const pct = (amps / ratedA!) * 100;
        const status: Status = pct > 100 ? 'bad' : pct > 80 ? 'warn' : 'ok';
        const figures = `${amps.toFixed(1)} A (${pct.toFixed(1)} % of ${ratedA} A)`;
        checks.push(type === 'radial'
          ? { status, code: 'feeder-load', text: `Feeder current${transferCase ? ` with ${transferCase}` : ''} ${figures}`, ...(transferCase ? { when: transferCase } : {}) }
          : { status, code: 'loop-load', text: `N−1 loop current ${figures}` });
      }
      if (type === 'closed-ring') checks.push({ status: 'note', code: 'closed-note', text: 'needs ring breakers and protection' });
    }
    return {
      loopId: loop?.id,
      name: loop?.name || fallbackName,
      feedKind,
      feedLabel,
      sourceId,
      mvSourceId: loop?.mvSourceId,
      txBoardId: loop?.txBoardId,
      sourceKv: kv,
      section: loop?.section,
      ...(type ? { networkType: type } : {}),
      ...(feederCurrentA !== undefined ? { feederCurrentA } : {}),
      ...(transferA !== undefined ? { transferA } : {}),
      ...(transferCase ? { transferCase } : {}),
      ratedA,
      substations,
      rmus,
      transformers,
      installedTxKva,
      demandKva,
      ...(leg1CurrentA !== undefined ? { leg1CurrentA, leg2CurrentA } : {}),
      fullLoopCurrentA,
      loadingPct,
      normallyOpen,
      checks,
      points,
      ...(ring ? { ring } : {})
    };
  };

  plan.rings.forEach((ring, i) => {
    // The MV mesh is not a ring: its figures are the mesh's own (calc/mvMesh).
    if (ring.mesh) return;
    if (ring.loop) seenLoops.add(ring.loop.id);
    const kv = ring.source?.kv && ring.source.kv > 0 ? ring.source.kv : defaultKv;
    const fallback = ring.source ? `${ring.source.name} ring` : `Ring ${i + 1}`;
    out.push(build(ring.loop, ring.source?.id ?? ring.loop?.sourceId, kv, ring.items, fallback));
  });

  // Include named loops that have no RMUs assigned yet so the engineer can manage empty loops.
  for (const loop of project.mvLoops ?? []) {
    if (seenLoops.has(loop.id)) continue;
    const src = (loop.sourceId && sources.find((g) => g.id === loop.sourceId)) || sources[0];
    const kv = src?.kv && src.kv > 0 ? src.kv : defaultKv;
    out.push(build(loop, src?.id ?? loop.sourceId, kv, [], loop.name));
  }

  return out;
}
