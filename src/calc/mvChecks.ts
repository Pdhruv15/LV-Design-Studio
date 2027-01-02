import type { Board, GridSource, MvLoop, MvSource, Project } from '../types';
import { meshGap, meshGridOf, meshLevels } from './mvMeshLevels';
import { onMvSide } from '../diagram/mvArrangement';
import { gridFaultMva, peakFactor, type Status , type LevelSource } from './electrical';
import { gridFaultKa, rmuLoop, rmuRecord, rmuSource, rmuWays } from './hvSupply';
import { mvFirmKva, mvGenerationKva, mvIslandFormed, mvIslandHolders, mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourcesOf } from './mvSources';
import { supplyLost, alternateOf, feederGrid } from './mvAlternate';
import { scMvBusStudy } from './scFromSld';
import { boardTotals } from './summary';
import { fmtUpTo } from '../util/format';

/** MV bus generation checks: N−1 firm capacity, renewable/storage share, reverse power, islanding,
 * genset minimum load and overload, step-up loading, battery hours, and MV switchboard fault rating. */

export type MvCheckStatus = 'ok' | 'warn' | 'bad' | 'info';

export interface MvCheck {
  label: string;
  status: MvCheckStatus;
  text: string;
}

export interface MvGridChecks {
  gridId: string;
  gridName: string;
  demandKva: number;
  checks: MvCheck[];
}

export interface MvBusCase {
  bus: 'A + B' | 'A' | 'B';
  caseLabel: string;
  sourcesIn: string[];
  ikMaxKa: number;
  ikMinKa?: number;
  peakKa?: number;
}

export interface MvSwitchgearCheck {
  ratedKa: number;
  durationS: number;
  ratedPeakKa: number;
  worstIkKa: number;
  worstPeakKa?: number;
  ikOk: boolean;
  peakOk: boolean;
  status: 'ok' | 'bad';
  text: string;
  caseStatus: (c: MvBusCase) => 'ok' | 'bad';
}

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const nonNeg = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const finiteKa = (v: number | undefined): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e5 ? v : undefined;
const kvaText = (v: number): string => Math.round(v).toLocaleString('en-US');

/** The MV bus section a loop takes from: B only for a loop fed from the MV switchboard's section B. */
const loopSection = (loop?: MvLoop): 'A' | 'B' => (loop?.feedKind === 'mv-switchboard' && loop.section === 'B' ? 'B' : 'A');

/** Grid source id feeding a main board on the MV side (its RMU's / loop's source, else the project's first). */
function boardGridId(project: Project, board: Board): string | undefined {
  const rmu = board.rmu?.trim();
  return rmu ? rmuSource(project, rmu)?.id : project.gridSources?.[0]?.id;
}

/** Combined demand (kW, kvar, kVA) of the MV-side main boards fed from `gridId`, optionally limited to one MV bus section. */
export function mvBusDemand(project: Project, gridId: string, section?: 'A' | 'B'): { kw: number; kvar: number; kva: number } {
  let kw = 0;
  let kvar = 0;
  for (const b of project.boards) {
    if (!onMvSide(b) || boardGridId(project, b) !== gridId) continue;
    if (section !== undefined) {
      const rmu = b.rmu?.trim();
      if (loopSection(rmu ? rmuLoop(project, rmu) : undefined) !== section) continue;
    }
    const t = boardTotals(project, b.id);
    kw += t.demandKw;
    kvar += t.demandKvar;
  }
  return { kw, kvar, kva: Math.hypot(kw, kvar) };
}

/** Combined demand (kVA) of the MV-side main boards fed from `gridId`. */
const busDemandKva = (project: Project, gridId: string): number => mvBusDemand(project, gridId).kva;

/** Active MV sources connected to `grid`'s MV bus (section B excluded while the coupler is open). */
function activeBusSources(project: Project, grid: GridSource): MvSource[] {
  return mvSourcesOf(project).filter((s) =>
    !s.off && mvRatedKva(s) > 0 && mvSourceGridId(project, s) === grid.id && (!grid.couplerOpen || (s.section ?? 'A') === 'A')
  );
}

/** Shallow copy of `project` with one grid source patched (never mutates the input project). */
function withGrid(project: Project, gridId: string, patch: Partial<GridSource>): Project {
  return {
    ...project,
    gridSources: (project.gridSources ?? []).map((g) => (g.id === gridId ? { ...g, ...patch } : g))
  };
}

/** Solve one MV bus id using the short-circuit sketch solver (same machinery as mvBusFaults). */
function solveMvBus(project: Project, grid: GridSource, busId: string, infinite: boolean): { ikMaxKa: number; ikMinKa?: number; peakKa?: number } | undefined {
  if (infinite) return undefined;
  const study = scMvBusStudy(project, grid); // the busbar as normally fed: no changeover
  const gridIncluded = busId.endsWith(':B') || !!grid.off || study.sketch.sources.some((s) => s.id === grid.id);
  if (!gridIncluded) return undefined;
  const bus = study.solution.buses.find((b) => b.id === busId);
  const ikMaxKa = finiteKa(bus?.ikMaxKa);
  if (ikMaxKa === undefined) return undefined;
  const ikMinKa = finiteKa(bus?.ikMinKa);
  let peakKa = finiteKa(bus?.ipKa);
  if (peakKa === undefined && bus && Number.isFinite(bus.rPu) && Number.isFinite(bus.xPu)) {
    peakKa = finiteKa(peakFactor(bus.rPu, bus.xPu) * Math.SQRT2 * ikMaxKa);
  }
  return {
    ikMaxKa,
    ...(ikMinKa !== undefined ? { ikMinKa } : {}),
    ...(peakKa !== undefined ? { peakKa } : {})
  };
}

/** MV switchboard fault cases for a grid source:
 * (a) as drawn, (b) island (grid off, only when an island forms), (c) coupler open bus B alone (only when section B has sources). */
export function mvBusCases(project: Project, grid: GridSource): MvBusCase[] {
  const gridSourcesAll = mvSourcesOf(project).filter((s) => mvSourceGridId(project, s) === grid.id);
  if (!gridSourcesAll.length) return [];
  const hasSecB = gridSourcesAll.some((s) => s.section === 'B');
  const busAName: 'A + B' | 'A' = hasSecB && !grid.couplerOpen ? 'A + B' : 'A';
  const cases: MvBusCase[] = [];

  // (a) As drawn (grid as entered)
  const gridInfinite = !grid.off && gridFaultMva(grid) === undefined;
  const asDrawn = solveMvBus(project, grid, `MV:${grid.id}`, gridInfinite);
  if (asDrawn) {
    const activeA = activeBusSources(project, grid).map((s) => s.name || s.id);
    const sourcesIn = grid.off ? activeA : [grid.name || grid.id, ...activeA];
    const caseLabel = grid.off
      ? (hasSecB && grid.couplerOpen ? 'Island (grid off), coupler open' : 'Island (grid off)')
      : (hasSecB && grid.couplerOpen ? 'Grid on, coupler open' : 'Normal (grid on)');
    cases.push({ bus: busAName, caseLabel, sourcesIn, ...asDrawn });
  }

  // (b) Island (grid off) — only when not already off and an island would form
  if (!grid.off) {
    const islandGrid: GridSource = { ...grid, off: true };
    const islandProj = withGrid(project, grid.id, { off: true });
    if (mvIslandFormed(islandProj, grid.id)) {
      const islandRes = solveMvBus(islandProj, islandGrid, `MV:${grid.id}`, false);
      if (islandRes) {
        const sourcesIn = activeBusSources(islandProj, islandGrid).map((s) => s.name || s.id);
        const caseLabel = hasSecB && grid.couplerOpen ? 'Island (grid off), coupler open' : 'Island (grid off)';
        cases.push({ bus: busAName, caseLabel, sourcesIn, ...islandRes });
      }
    }
  }

  // (c) Coupler open, bus B alone — only when any MV source of this grid is on section B
  if (hasSecB) {
    const openGrid: GridSource = { ...grid, couplerOpen: true };
    const openProj = withGrid(project, grid.id, { couplerOpen: true });
    const busBRes = solveMvBus(openProj, openGrid, `MV:${grid.id}:B`, false);
    if (busBRes) {
      const sourcesIn = gridSourcesAll
        .filter((s) => !s.off && mvRatedKva(s) > 0 && s.section === 'B')
        .map((s) => s.name || s.id);
      cases.push({ bus: 'B', caseLabel: 'Coupler open (bus B alone)', sourcesIn, ...busBRes });
    }
  }

  return cases;
}

/** The cases an MV switchboard's rating must cover: those as drawn (`mvBusCases`) and, while the coupler is open with a source
 * running on section B, the ones with it closed, when the grid and the sources of both sections are on one bus. */
export function mvSwitchgearCases(project: Project, grid: GridSource): MvBusCase[] {
  return [...sourceCases(project, grid), ...meshCases(project, grid)];
}

/** The level a mesh raises an intake's switchboard to, per bus section. */
function meshCases(project: Project, grid: GridSource): MvBusCase[] {
  const levels = meshLevels(project);
  if (!levels) return [];
  return (['A', 'B'] as const).flatMap((bus): MvBusCase[] => {
    const l = levels.at.get(`grid:${grid.id}:${bus}`);
    return l?.maxKa ? [{ bus, caseLabel: 'With the MV mesh', sourcesIn: [grid.name || grid.id], ikMaxKa: l.maxKa, ...(l.minKa ? { ikMinKa: l.minKa } : {}), ...(l.peakKa ? { peakKa: l.peakKa } : {}) }] : [];
  });
}

function sourceCases(project: Project, grid: GridSource): MvBusCase[] {
  const cases = mvBusCases(project, grid);
  if (!grid.couplerOpen || !mvSourcesOf(project).some((s) => !s.off && mvRatedKva(s) > 0 && s.section === 'B' && mvSourceGridId(project, s) === grid.id)) return cases;
  const closed = mvBusCases(withGrid(project, grid.id, { couplerOpen: false }), { ...grid, couplerOpen: false });
  return [...cases, ...closed.filter((c) => c.bus === 'A + B').map((c) => ({ ...c, caseLabel: `Coupler closed, ${c.caseLabel.startsWith('Island') ? 'island (grid off)' : 'grid on'}` }))];
}

/** Check MV switchboard short-time and peak withstand ratings against the worst case of `mvSwitchgearCases`.
 * Returns undefined when `grid.mvSwbKa` is not entered or no finite fault cases exist. */
export function mvSwitchgearCheck(project: Project, grid: GridSource): MvSwitchgearCheck | undefined {
  if (!pos(grid.mvSwbKa)) return undefined;
  const cases = mvSwitchgearCases(project, grid);
  if (!cases.length) return undefined;
  const ratedKa = grid.mvSwbKa;
  const durationS = pos(grid.mvSwbS) ? grid.mvSwbS : 1;
  const ratedPeakKa = pos(grid.mvSwbPeakKa) ? grid.mvSwbPeakKa : 2.5 * ratedKa;
  const worstIkKa = Math.max(...cases.map((c) => c.ikMaxKa));
  const peaks = cases.map((c) => c.peakKa).filter((v): v is number => v !== undefined && Number.isFinite(v));
  const worstPeakKa = peaks.length ? Math.max(...peaks) : undefined;
  const ikOk = worstIkKa <= ratedKa + 1e-9;
  const peakOk = worstPeakKa === undefined || worstPeakKa <= ratedPeakKa + 1e-9;
  const status: 'ok' | 'bad' = ikOk && peakOk ? 'ok' : 'bad';
  const text = worstPeakKa !== undefined
    ? `Worst Ik″ ${worstIkKa.toFixed(2)} kA (rating ${ratedKa} kA / ${durationS} s), peak ${worstPeakKa.toFixed(2)} kA (rating ${+ratedPeakKa.toFixed(1)} kA)`
    : `Worst Ik″ ${worstIkKa.toFixed(2)} kA against ${ratedKa} kA / ${durationS} s rating`;
  const caseStatus = (c: MvBusCase): 'ok' | 'bad' =>
    c.ikMaxKa <= ratedKa + 1e-9 && (c.peakKa === undefined || c.peakKa <= ratedPeakKa + 1e-9) ? 'ok' : 'bad';
  return { ratedKa, durationS, ratedPeakKa, worstIkKa, worstPeakKa, ikOk, peakOk, status, text, caseStatus };
}

/** Highest fault level (kA) the RMUs on a grid source must withstand, and what feeds it: the grid source alone, or the worst
 * running case of its MV busbar (`mvBusCases`) with the generators, PV, wind and batteries on it. A case with no MV source
 * running is the grid alone. Undefined while the grid is on with no fault level entered.
 *
 * With the coupler open, the RMUs of either section take the higher of the level with the coupler closed (the grid and the
 * sources of both sections, which they see once it is closed) and that of their own section (`section`) as drawn. */
export function rmuBusFault(project: Project, grid: GridSource, section: 'A' | 'B' = 'A'): { ka: number; from: string } | undefined {
  if (grid.couplerOpen) {
    const closed = { ...grid, couplerOpen: false };
    let worst = rmuBusFault(withGrid(project, grid.id, { couplerOpen: false }), closed);
    if (!worst && !grid.off) return undefined;
    if (section === 'A' && !activeBusSources(project, grid).length) return worst;
    for (const c of mvBusCases(project, grid)) {
      if ((c.bus === 'B') !== (section === 'B') || (worst && c.ikMaxKa <= worst.ka + 1e-9)) continue;
      worst = { ka: c.ikMaxKa, from: busFrom(c.sourcesIn, section === 'B' ? `${grid.name} bus B` : grid.name) };
    }
    return worst;
  }
  const gridKa = gridFaultKa(grid);
  if (gridKa === undefined && !grid.off) return undefined;
  let worst = gridKa === undefined ? undefined : { ka: gridKa, from: grid.name };
  if (!activeBusSources(project, grid).length) return worst;
  for (const c of mvBusCases(project, grid)) {
    if (c.bus === 'B' || (worst && c.ikMaxKa <= worst.ka + 1e-9)) continue;
    worst = { ka: c.ikMaxKa, from: busFrom(c.sourcesIn, grid.name) };
  }
  return worst;
}

const busFrom = ([first, ...rest]: string[], none: string) => (!rest.length ? first ?? none : rest.length === 1 ? `${first} and ${rest[0]}` : `${first} and ${rest.length} more MV sources`);

/** What the RMUs tab says of an alternate that is not counted, or counted with no fault level. */
function alternateChecks(project: Project, name: string): RmuCheck[] {
  const one = (status: Status, text: string): RmuCheck[] => [{ label: 'Alternate feeder', status, text }];
  const a = alternateOf(project, name);
  if (!a) {
    const rec = rmuRecord(project, name);
    if (!rec?.altLoopId) return [];
    return one('warn', project.mvLoops?.some((l) => l.id === rec.loopId) ? 'alternate feeder not in the project: not counted' : 'no normal feeder: alternate not counted');
  }
  switch (a.problem) {
    case 'same': return one('warn', 'alternate is the same feeder');
    case 'rt': return one('bad', 'RT has one incoming way');
    case 'not-radial': return one('warn', `${a.notRadial!.name} not radial: alternate not counted`);
    case 'kv': return one('bad', 'feeders at different kV');
    case 'supply-off': return one('bad', 'alternate supply is off');
  }
  const g = feederGrid(project, a.alt);
  return g && !g.off && !gridFaultMva(g) ? one('warn', 'no fault level on the alternate') : [];
}

export interface RmuCheck { label: string; status: Status; text: string }
export interface RmuChecks { rmu: string; source?: GridSource; transformers: string[]; faultKa?: number; checks: RmuCheck[] }

/** Each RMU in use (or recorded): its tee-off ways against the transformers it feeds, its rated voltage
 * against the grid voltage, and its short-time rating against the highest fault level at its MV busbar
 * (`rmuBusFault`; I²t equal when the durations differ). Only the values entered are checked. */
export function rmuChecks(project: Project): RmuChecks[] {
  const mains = project.boards.filter((b) => !b.upstreamId);
  const names = [...new Set([...mains.map((b) => b.rmu?.trim()).filter((x): x is string => !!x), ...(project.rmus ?? []).map((r) => r.name)])];
  const faults = new Map<string, ReturnType<typeof rmuBusFault>>();
  const faultOf = (g: GridSource, section: 'A' | 'B') => {
    const k = `${g.id}:${section}`;
    if (!faults.has(k)) faults.set(k, rmuBusFault(project, g, section));
    return faults.get(k);
  };
  return names.map((name) => {
    const r = rmuRecord(project, name);
    const source = rmuSource(project, name);
    // On a mesh the level at this RMU is the mesh's own, not the supply busbar's.
    const mesh = meshGridOf(project, name);
    const transformers = mains.filter((b) => b.sourceKva && b.rmu?.trim() === name).map((b) => b.id);
    const checks: RmuCheck[] = [];
    if (r?.config) {
      const { tOff } = rmuWays(r.config);
      checks.push({ label: 'Tee-off ways', status: transformers.length <= tOff ? 'ok' : 'bad', text: `${transformers.length} transformer${transformers.length === 1 ? '' : 's'} on ${tOff} T-off way${tOff === 1 ? '' : 's'} (${r.config})` });
    }
    // What can feed this RMU: its normal supply, and with an alternate feeder that one too (whether or not it counts).
    const a = alternateOf(project, name);
    const other = a && a.problem !== 'same' && a.problem !== 'rt' ? feederGrid(project, a.alt) : undefined;
    const supplies = [
      ...(source ? [{ g: mesh ? { ...source, kv: mesh.kv } : source, section: loopSection(rmuLoop(project, name)) }] : []),
      ...(other && !supplyLost(project, other) ? [{ g: other, section: loopSection(a!.alt) }] : [])
    ];
    const kv = Math.max(0, ...supplies.map((x) => x.g.kv || 0));
    if (r?.ratedKv && kv) {
      checks.push({ label: 'Rated voltage', status: r.ratedKv >= kv ? 'ok' : 'bad', text: `${fmtUpTo(r.ratedKv, 1)} kV for a ${fmtUpTo(kv, 1)} kV supply` });
    }
    // The supply that asks the most of the rating (I²t over its own fault duration) is the one said.
    let ik: number | undefined;
    let rating: { margin: number; check: RmuCheck } | undefined;
    for (const x of supplies) {
      const fault = mesh ? (mesh.faultKa ? { ka: mesh.faultKa, from: 'the MV mesh' } : undefined) : faultOf(x.g, x.section);
      if (!fault?.ka) continue;
      ik = Math.max(ik ?? 0, fault.ka);
      if (!r?.ikKa) continue;
      const tr = r.ikDurationS ?? 1;
      const tf = x.g.faultDurationS ?? tr;
      const eq = r.ikKa * Math.sqrt(tr / tf); // same I²t over the supply's fault duration
      const dur = tf === tr ? `${tr} s` : `${tr} s (${fmtUpTo(eq, 1)} kA for ${tf} s)`;
      const margin = eq - fault.ka;
      if (!rating || margin < rating.margin) rating = { margin, check: { label: 'Short-time rating', status: eq >= fault.ka - 1e-9 ? 'ok' : 'bad', text: `${fmtUpTo(r.ikKa, 1)} kA ${dur} against ${fmtUpTo(fault.ka, 1)} kA from ${fault.from}` } };
    }
    if (rating) checks.push(rating.check);
    else if (mesh && !mesh.faultKa && !(mesh as LevelSource).dead && r?.ikKa) {
      checks.push({ label: 'Short-time rating not checked', status: 'warn', text: `${name}: rating not checked: ${meshGap(mesh, 'max')}` });
    }
    checks.push(...alternateChecks(project, name));
    return { rmu: name, source, transformers, ...(ik ? { faultKa: ik } : {}), checks };
  });
}

/** MV generation checks, one entry per grid source that has MV sources assigned to it. */
export function mvSourceChecks(project: Project): MvGridChecks[] {
  const all = mvSourcesOf(project);
  // The switchboard of an intake on the mesh is checked too, with MV sources or without.
  const onMesh = (g: GridSource) => meshCases(project, g).length > 0 && pos(g.mvSwbKa);
  const grids = (project.gridSources ?? []).filter((g) => all.some((s) => mvSourceGridId(project, s) === g.id) || onMesh(g));
  return grids.map((g) => {
    const demandKva = busDemandKva(project, g.id);
    const onBus = activeBusSources(project, g);
    const islandCapable = onBus.filter(mvSourceFormsIsland);
    const gens = islandCapable.filter((s) => s.kind === 'generator');
    const renewables = onBus.filter((s) => s.kind === 'pv' || s.kind === 'wind' || s.kind === 'battery');
    const checks: MvCheck[] = [];

    // 1. N−1 capacity: only when a genset, battery or grid-forming PV/wind is on the bus.
    if (islandCapable.length > 0) {
      const genFirmSum = gens.reduce((sum, s) => sum + mvFirmKva(s), 0);
      const genRatedSum = gens.reduce((sum, s) => sum + mvRatedKva(s), 0);
      const largestGenSet = gens.length ? Math.max(...gens.map((s) => s.kva)) : 0;
      const genFirm = gens.length ? Math.max(0, Math.min(genFirmSum, genRatedSum - largestGenSet)) : 0;
      const otherFirm = islandCapable.filter((s) => s.kind !== 'generator').reduce((sum, s) => sum + mvFirmKva(s), 0);
      const firmKva = genFirm + otherFirm;
      const setNote = gens.length ? ' (largest set out)' : '';
      checks.push({
        label: 'N−1 capacity',
        status: firmKva >= demandKva - 1e-9 ? 'ok' : 'bad',
        text: `Firm ${kvaText(firmKva)} kVA${setNote} against ${kvaText(demandKva)} kVA demand`
      });
    }

    // 2. Generation share: only when PV, wind or battery is on the bus.
    if (renewables.length > 0) {
      const renewableKva = renewables.reduce((sum, s) => sum + mvRatedKva(s), 0);
      checks.push({
        label: 'Generation share',
        status: 'info',
        text: demandKva > 0
          ? `${kvaText(renewableKva)} kVA PV / wind / BESS (${((renewableKva / demandKva) * 100).toFixed(1)} % of ${kvaText(demandKva)} kVA demand)`
          : `${kvaText(renewableKva)} kVA PV / wind / BESS (no demand entered)`
      });
    }

    // 3. Reverse power: only when MV sources are on the bus.
    const islandFormed = mvIslandFormed(project, g.id);
    if (onBus.length > 0) {
      const totalGenKva = mvGenerationKva({ ...project, mvSources: onBus }, g.id);
      if (!g.off && totalGenKva > demandKva + 1e-9) {
        const exp = totalGenKva - demandKva;
        if (nonNeg(g.exportLimitKva)) {
          checks.push({
            label: 'Reverse power',
            status: exp <= g.exportLimitKva + 1e-9 ? 'ok' : 'bad',
            text: `Export ${kvaText(exp)} kVA against ${kvaText(g.exportLimitKva)} kVA limit`
          });
        } else {
          checks.push({
            label: 'Reverse power',
            status: 'warn',
            text: `Generation exceeds demand by ${kvaText(exp)} kVA: export to the grid; check the export limit`
          });
        }
      } else if (g.off && islandFormed && totalGenKva > demandKva + 1e-9) {
        checks.push({
          label: 'Reverse power',
          status: 'warn',
          text: `Island generation exceeds demand by ${kvaText(totalGenKva - demandKva)} kVA: sources must curtail`
        });
      } else {
        checks.push({
          label: 'Reverse power',
          status: 'ok',
          text: 'No reverse power at the demand'
        });
      }
    }

    // 4. Island: reported whenever the grid source is off.
    if (g.off) {
      const holders = mvIslandHolders(project, g.id);
      checks.push(islandFormed
        ? { label: 'Island', status: 'ok', text: `Island held by ${holders.map((s) => s.name || s.id).join(', ')}` }
        : { label: 'Island', status: 'bad', text: 'Island not formed: no genset, battery or grid-forming PV/wind in service' }
      );
    }

    // 5. Genset minimum load (island design check): shown whenever gensets are on the bus.
    if (gens.length > 0) {
      const runningGenKva = gens.reduce((sum, s) => sum + mvFirmKva(s), 0);
      if (runningGenKva > 0) {
        const otherKva = onBus.filter((s) => s.kind !== 'generator').reduce((sum, s) => sum + mvRatedKva(s), 0);
        const islandLoad = Math.max(0, demandKva - otherKva);
        const loadPct = (islandLoad / runningGenKva) * 100;
        const minLoadPct = Math.max(...gens.map((s) => (pos(s.minLoadPct) ? s.minLoadPct : 30)));
        const minY = Number.isInteger(minLoadPct) ? String(minLoadPct) : String(+minLoadPct.toFixed(1));
        const low = loadPct < minLoadPct - 1e-9;
        const over = loadPct > 100 + 1e-9;
        checks.push({
          label: 'Genset minimum load',
          status: over ? 'bad' : low ? 'warn' : 'ok',
          text: over
            ? `Gensets at ${loadPct.toFixed(1)} % load in an island: overloaded, shed load or add sets`
            : low
            ? `Gensets at ${loadPct.toFixed(1)} % load in an island (minimum ${minY} %)${otherKva > 0 ? ': PV / wind / BESS must curtail' : ''}`
            : `Gensets at ${loadPct.toFixed(1)} % load in an island (minimum ${minY} %)`
        });
      }
    }

    // 6. Step-up loading: one row per active source with stepUp.
    for (const s of onBus) {
      if (!s.stepUp || !pos(s.stepUp.kva)) continue;
      const rated = mvRatedKva(s);
      const loadPct = (rated / s.stepUp.kva) * 100;
      checks.push({
        label: `Step-up ${s.name || s.id}`,
        status: loadPct <= 100 + 1e-9 ? 'ok' : 'bad',
        text: `${kvaText(rated)} kVA on ${kvaText(s.stepUp.kva)} kVA transformer (${loadPct.toFixed(1)} %)`
      });
    }

    // 7. Battery hours: one row per active battery with kwh > 0.
    for (const s of onBus) {
      if (s.kind !== 'battery' || !pos(s.kwh)) continue;
      const rated = mvRatedKva(s);
      const hours = s.kwh / rated;
      checks.push({
        label: `Battery hours ${s.name || s.id}`,
        status: 'info',
        text: `${hours.toFixed(1)} h at full output (${kvaText(s.kwh)} kWh ÷ ${kvaText(rated)} kW)`
      });
    }

    // 8. MV switchgear rating: only when mvSwbKa is entered.
    const swg = mvSwitchgearCheck(project, g);
    if (swg) {
      checks.push({
        label: 'MV switchgear',
        status: swg.status,
        text: swg.text
      });
    }

    return { gridId: g.id, gridName: g.name, demandKva, checks };
  });
}
