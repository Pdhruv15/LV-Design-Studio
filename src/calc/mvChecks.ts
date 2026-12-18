import type { Board, GridSource, MvSource, Project } from '../types';
import { onMvSide } from '../diagram/mvArrangement';
import { gridFaultMva, peakFactor } from './electrical';
import { rmuSource } from './hvSupply';
import { mvFirmKva, mvGenerationKva, mvIslandFormed, mvIslandHolders, mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourcesOf } from './mvSources';
import { scStudyOf } from './scFromSld';
import { boardTotals } from './summary';

/** MV bus generation checks: N−1 firm capacity, renewable/storage share, reverse power, islanding,
 * genset minimum load, step-up loading, battery hours, and MV switchboard fault rating. */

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

/** Grid source id feeding a main board on the MV side (its RMU's / loop's source, else the project's first). */
function boardGridId(project: Project, board: Board): string | undefined {
  const rmu = board.rmu?.trim();
  return rmu ? rmuSource(project, rmu)?.id : project.gridSources?.[0]?.id;
}

/** Combined demand (kVA) of the MV-side main boards fed from `gridId`. */
function busDemandKva(project: Project, gridId: string): number {
  let kw = 0;
  let kvar = 0;
  for (const b of project.boards) {
    if (!onMvSide(b) || boardGridId(project, b) !== gridId) continue;
    const t = boardTotals(project, b.id);
    kw += t.demandKw;
    kvar += t.demandKvar;
  }
  return Math.hypot(kw, kvar);
}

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
  const study = scStudyOf(project);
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

/** Check MV switchboard short-time and peak withstand ratings against the worst bus fault case.
 * Returns undefined when `grid.mvSwbKa` is not entered or no finite fault cases exist. */
export function mvSwitchgearCheck(project: Project, grid: GridSource): MvSwitchgearCheck | undefined {
  if (!pos(grid.mvSwbKa)) return undefined;
  const cases = mvBusCases(project, grid);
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

/** MV generation checks, one entry per grid source that has MV sources assigned to it. */
export function mvSourceChecks(project: Project): MvGridChecks[] {
  const all = mvSourcesOf(project);
  if (!all.length) return [];
  const grids = (project.gridSources ?? []).filter((g) => all.some((s) => mvSourceGridId(project, s) === g.id));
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
        checks.push({
          label: 'Genset minimum load',
          status: low ? 'warn' : 'ok',
          text: low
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
