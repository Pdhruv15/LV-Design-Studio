import type { MvLoop, Project, Rmu } from '../types';
import type { Status } from '../calc/electrical';
import { rmuRecord, rmuWays } from '../calc/hvSupply';
import { boardTotals } from '../calc/summary';
import { mvPlan, type RmuItem } from '../diagram/mvArrangement';
import { updateRmu } from './hvSupply';
import { cutOffText, networkTypeOf, radialOpening } from './mvRadial';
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

/** Remove an MV loop and clear `loopId` on any RMUs assigned to it. */
export function removeMvLoop(project: Project, id: string): Project {
  const mvLoops = (project.mvLoops ?? []).filter((l) => l.id !== id);
  const rmus = (project.rmus ?? []).map((r) => (r.loopId === id ? clean({ ...r, loopId: undefined }) : r));
  const { mvLoops: _l, rmus: _r, ...rest } = project;
  return {
    ...rest,
    ...(mvLoops.length ? { mvLoops } : {}),
    ...(rmus.length ? { rmus } : {})
  };
}

/** Assign (or unassign with undefined/'') an RMU to an MV loop. Also aligns `sourceId` when the loop names one. */
export function assignRmuLoop(project: Project, rmuName: string, loopId: string | undefined): Project {
  const lid = loopId?.trim() || undefined;
  const loop = lid ? (project.mvLoops ?? []).find((l) => l.id === lid) : undefined;
  if (lid && !loop) return project;
  return updateRmu(project, rmuName, { loopId: lid, ...(loop?.sourceId ? { sourceId: loop.sourceId } : {}) });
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
  /** What the check is about, for the sheets' own short words. */
  code: 'no-source' | 'no-transformer' | 'no-nop' | 'many-nop' | 'nop' | 'closed-nop' | 'closed-note' | 'radial' | 'radial-cut' | 'feeder-load' | 'loop-load';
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
    const basisKva = demandKva > 0 ? demandKva : installedTxKva;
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
    const opening = type === 'radial' ? radialOpening(items, (unitsMemo ??= txUnits(project))) : undefined;
    const cutOff = opening && cutOffText(opening);
    let feederCurrentA: number | undefined;
    if (opening && rmus.length && kv > 0) {
      const live = legOf(items.slice(0, opening.fed));
      feederCurrentA = (demandKva > 0 ? live.demandKva : live.txKva) / (Math.sqrt(3) * kv);
    }

    const ratedA = loop?.ratedA;
    const currentA = type === 'radial' ? feederCurrentA : fullLoopCurrentA;
    const loadingPct = ratedA && ratedA > 0 && currentA !== undefined && (!type || rmus.length) ? (currentA / ratedA) * 100 : undefined;

    const checks: LoopCheck[] = [];
    // A radial feeder or closed ring with no RMUs on it has nothing to check.
    if (!type || rmus.length) {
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
      if (loadingPct !== undefined) {
        const status: Status = loadingPct > 100 ? 'bad' : loadingPct > 80 ? 'warn' : 'ok';
        const figures = `${currentA!.toFixed(1)} A (${loadingPct.toFixed(1)} % of ${ratedA} A)`;
        checks.push(type === 'radial'
          ? { status, code: 'feeder-load', text: `Feeder current ${figures}` }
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
      checks
    };
  };

  plan.rings.forEach((ring, i) => {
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
