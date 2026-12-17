import type { Board, GridSource, MvSource, Project } from '../types';
import { onMvSide } from '../diagram/mvArrangement';
import { rmuSource } from './hvSupply';
import { mvFirmKva, mvGenerationKva, mvIslandFormed, mvIslandHolders, mvRatedKva, mvSourceFormsIsland, mvSourceGridId, mvSourcesOf } from './mvSources';
import { boardTotals } from './summary';

/** MV bus generation checks: N−1 firm capacity, renewable/storage share, reverse power and islanding. */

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
    const checks: MvCheck[] = [];

    // 1. N−1 capacity: generators with largest set out (nPlusOne sources already exclude one set in mvFirmKva)
    //    plus batteries and grid-forming PV/wind in service on the bus.
    if (!islandCapable.length) {
      checks.push({
        label: 'N−1 capacity',
        status: 'info',
        text: 'No island capacity: the grid supplies all demand'
      });
    } else {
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

    // 2. Generation share: PV + wind + battery kVA in service on the bus against demand.
    const renewableKva = onBus
      .filter((s) => s.kind === 'pv' || s.kind === 'wind' || s.kind === 'battery')
      .reduce((sum, s) => sum + mvRatedKva(s), 0);
    checks.push({
      label: 'Generation share',
      status: 'info',
      text: demandKva > 0
        ? `${kvaText(renewableKva)} kVA PV / wind / BESS (${((renewableKva / demandKva) * 100).toFixed(1)} % of ${kvaText(demandKva)} kVA demand)`
        : `${kvaText(renewableKva)} kVA PV / wind / BESS (no demand entered)`
    });

    // 3. Reverse power: total active MV generation on the bus against demand.
    const totalGenKva = mvGenerationKva({ ...project, mvSources: onBus }, g.id);
    const islandFormed = mvIslandFormed(project, g.id);
    if (!g.off && totalGenKva > demandKva + 1e-9) {
      checks.push({
        label: 'Reverse power',
        status: 'warn',
        text: `Generation exceeds demand by ${kvaText(totalGenKva - demandKva)} kVA: export to the grid; check the export limit`
      });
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

    // 4. Island: reported whenever the grid source is off.
    if (g.off) {
      const holders = mvIslandHolders(project, g.id);
      checks.push(islandFormed
        ? { label: 'Island', status: 'ok', text: `Island held by ${holders.map((s) => s.name || s.id).join(', ')}` }
        : { label: 'Island', status: 'bad', text: 'Island not formed: no genset, battery or grid-forming PV/wind in service' }
      );
    }

    return { gridId: g.id, gridName: g.name, demandKva, checks };
  });
}
