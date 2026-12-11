import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, GridSource, MvSource, Project } from '../types';
import { evaluateProject, faultWithUnits, gridImpedance, impedanceToBoard, mainSourceImpedance } from './electrical';
import { faultPointResult } from './faultPoints';
import { minFaultAtBoardKa } from './minFault';
import { puElements, puFaultAt } from './perUnit';
import { scBoardFault, scNeedsSolver, scStudyOf } from './scFromSld';

const f1: Feeder = {
  id: 'F1', boardId: 'MDB-1', name: 'Load 1', loadKw: 50, demandFactor: 1, powerFactor: 0.9,
  lengthM: 20, cableCsaMm2: 35, cores: 4, breakerRatingA: 100, breakerIcuKa: 50
};

/** Full project mirroring the PR 964 example (11 kV 250 MVA X/R 10 grid, 1000 kVA 6 % transformer to MDB-1). */
function makeFullProject(overrides: Partial<Project> = {}, gridPatch: Partial<GridSource> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, xr: 10, ...gridPatch };
  return {
    id: 'mv-full-test',
    schemaVersion: 1,
    name: 'MV Sources Full Test',
    voltageV: 400,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    motorContribution: false,
    gridSources: [grid],
    rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: grid.id }],
    boards: [
      { id: 'MDB-1', name: 'Main Distribution Board 1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 1000, sourceImpedancePct: 6, sourcePrimaryKv: 11 }
    ],
    feeders: [f1],
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides
  };
}

const asShortCircuit = (p: Project): Project => ({ ...p, purpose: 'shortCircuit' });
const mdbIkFull = (p: Project): number => evaluateProject(p)[0].breakerFaultKA;
const dg3: MvSource = { id: 'DG-1', name: 'Sync Panel', kind: 'generator', kva: 2000, units: 3, xdPct: 15 };
const pv5: MvSource = { id: 'PV-1', name: 'Solar PV', kind: 'pv', kva: 5000, stepUp: { kva: 5000, zPct: 6, lvKv: 0.4 } };

describe('MV sources in full projects (board-by-board)', () => {
  it('1. oracle: 11 kV 250 MVA grid + 3 x 2000 kVA MV gensets matches sketch solver within 1 %', () => {
    const base = makeFullProject();
    const full = makeFullProject({ mvSources: [dg3] });
    const sc = asShortCircuit(full);
    expect(scNeedsSolver(full)).toBe(false);
    expect(scNeedsSolver(sc)).toBe(true);

    const ikFull = mdbIkFull(full);
    const ikPu = puFaultAt(full, full.boards[0]).ikKa;
    const ikUnits = faultWithUnits(full, 'MDB-1', impedanceToBoard(full, 'MDB-1')).ikKa;
    const ikSolver = scBoardFault(sc, 'MDB-1')!.ikMaxKa;

    expect(ikFull).toBeGreaterThan(mdbIkFull(base));
    expect(ikPu).toBeCloseTo(ikFull, 9);
    expect(ikUnits).toBeCloseTo(ikFull, 9);
    expect(Math.abs(ikFull / ikSolver - 1)).toBeLessThan(0.01);
  });

  it('2. oracle: grid off (island on gensets) and PV 5000 kVA via step-up match solver within 2 %', () => {
    // 2a. Grid off: island on 3 x 2000 kVA gensets
    const island = makeFullProject({ mvSources: [dg3] }, { off: true });
    const islandSc = asShortCircuit(island);
    const ikIslandFull = mdbIkFull(island);
    const ikIslandSolver = scBoardFault(islandSc, 'MDB-1')!.ikMaxKa;
    expect(Math.abs(ikIslandFull / ikIslandSolver - 1)).toBeLessThan(0.02);

    // 2b. Grid on + PV 5000 kVA via step-up 5000 kVA 6 % 0.4 kV (inverter)
    const withPv = makeFullProject({ mvSources: [pv5] });
    const withPvSc = asShortCircuit(withPv);
    const ikPvFull = mdbIkFull(withPv);
    const ikPvSolver = scBoardFault(withPvSc, 'MDB-1')!.ikMaxKa;
    expect(ikPvFull).toBeGreaterThan(mdbIkFull(makeFullProject()));
    expect(Math.abs(ikPvFull / ikPvSolver - 1)).toBeLessThan(0.02);

    // 2c. Grid off + gensets + PV (combined island)
    const both = makeFullProject({ mvSources: [dg3, pv5] }, { off: true });
    const bothSc = asShortCircuit(both);
    expect(Math.abs(mdbIkFull(both) / scBoardFault(bothSc, 'MDB-1')!.ikMaxKa - 1)).toBeLessThan(0.02);
    expect(Math.abs(minFaultAtBoardKa(both, 'MDB-1')! / scBoardFault(bothSc, 'MDB-1')!.ikMinKa - 1)).toBeLessThan(0.02);

    // 2d. Genset via step-up transformer
    const dgStep: MvSource = { id: 'DG-S', name: 'LV Sync', kind: 'generator', kva: 1000, units: 2, xdPct: 15, stepUp: { kva: 2500, zPct: 6, lvKv: 0.4 } };
    const stepFull = makeFullProject({ mvSources: [dgStep] });
    expect(Math.abs(mdbIkFull(stepFull) / scBoardFault(asShortCircuit(stepFull), 'MDB-1')!.ikMaxKa - 1)).toBeLessThan(0.01);
  });

  it('3. min case: grid on leaves gensets out; grid off includes gensets', () => {
    const base = makeFullProject();
    const withDg = makeFullProject({ mvSources: [dg3] });
    const island = makeFullProject({ mvSources: [dg3] }, { off: true });

    expect(minFaultAtBoardKa(withDg, 'MDB-1')).toBeCloseTo(minFaultAtBoardKa(base, 'MDB-1')!, 9);

    const minIsland = minFaultAtBoardKa(island, 'MDB-1')!;
    const solverMin = scBoardFault(asShortCircuit(island), 'MDB-1')!.ikMinKa;
    expect(minIsland).toBeGreaterThan(0);
    expect(Math.abs(minIsland / solverMin - 1)).toBeLessThan(0.01);
    expect(faultPointResult(island, { id: 'F1', boardId: 'MDB-1' }).ikMinKa).toBeCloseTo(minIsland, 9);
  });

  it('4. infinite grid (no fault level): MDB results unchanged by adding gensets or PV', () => {
    const base = makeFullProject({}, { faultMva: undefined });
    const withDg = makeFullProject({ mvSources: [dg3] }, { faultMva: undefined });
    const withPv = makeFullProject({ mvSources: [pv5] }, { faultMva: undefined });

    expect(evaluateProject(withDg)).toEqual(evaluateProject(base));
    expect(evaluateProject(withPv)).toEqual(evaluateProject(base));
    expect(minFaultAtBoardKa(withDg, 'MDB-1')).toBe(minFaultAtBoardKa(base, 'MDB-1'));
  });

  it('5. no mvSources: evaluateProject results identical (deep equal) for sampleProject', () => {
    const base = evaluateProject(sampleProject);
    const withEmpty = evaluateProject({ ...sampleProject, mvSources: [] });
    expect(withEmpty).toEqual(base);

    const mdb = sampleProject.boards.find((b) => !b.upstreamId && b.sourceKva && b.sourceImpedancePct)!;
    expect(mainSourceImpedance(sampleProject, mdb)).toEqual(mainSourceImpedance(sampleProject, mdb, gridImpedance));
  });

  it('6. MV fault point on an RMU rises with gensets and matches the solver MV bus', () => {
    const base = makeFullProject();
    const withDg = makeFullProject({ mvSources: [dg3] });
    const withPv = makeFullProject({ mvSources: [pv5] });
    const island = makeFullProject({ mvSources: [dg3] }, { off: true });

    const rmuBase = faultPointResult(base, { id: 'F1', rmuName: 'RMU-1' });
    const rmuDg = faultPointResult(withDg, { id: 'F1', rmuName: 'RMU-1' });
    const rmuPv = faultPointResult(withPv, { id: 'F1', rmuName: 'RMU-1' });
    const rmuIsland = faultPointResult(island, { id: 'F1', rmuName: 'RMU-1' });

    const solverMv = (p: Project) => scStudyOf(asShortCircuit(p)).solution.buses.find((b) => b.id === 'MV:GRID-1')!;
    expect(rmuDg.ikKa).toBeGreaterThan(rmuBase.ikKa);
    expect(rmuDg.ikKa).toBeCloseTo(solverMv(withDg).ikMaxKa, 6);
    expect(rmuPv.ikKa).toBeGreaterThan(rmuBase.ikKa);
    expect(rmuPv.ikKa).toBeCloseTo(solverMv(withPv).ikMaxKa, 6);
    expect(rmuIsland.ikKa).toBeCloseTo(solverMv(island).ikMaxKa, 6);
  });

  it('7. grid off with no MV sources never returns NaN; couplerOpen isolates section B; puElements lists MV sources', () => {
    const dead = makeFullProject({}, { off: true });
    const deadRes = evaluateProject(dead)[0];
    expect(Number.isFinite(deadRes.breakerFaultKA)).toBe(true);
    expect(deadRes.breakerFaultKA).toBeLessThan(1e-6);
    expect(minFaultAtBoardKa(dead, 'MDB-1')).toBeUndefined();
    expect(faultPointResult(dead, { id: 'F1', rmuName: 'RMU-1' }).problem).toBeTruthy();

    const dgB: MvSource = { ...dg3, section: 'B' };
    const split = makeFullProject({ mvSources: [dgB] }, { couplerOpen: true });
    expect(evaluateProject(split)).toEqual(evaluateProject(makeFullProject()));

    const els = puElements(makeFullProject({ mvSources: [dg3, pv5] }));
    expect(els.map((e) => e.element)).toContain('Sync Panel');
    expect(els.map((e) => e.element)).toContain('Solar PV');
    const islandEls = puElements(makeFullProject({ mvSources: [dg3] }, { off: true }));
    expect(islandEls.some((e) => e.element.startsWith('Source '))).toBe(false);
    expect(islandEls.map((e) => e.element)).toContain('Sync Panel');
  });

  it('8. grid-forming PV island gives a fault level matching the solver; unticked PV off-grid does not form an island', () => {
    const pvForm: MvSource = { ...pv5, gridForming: true };
    const offForm = makeFullProject({ mvSources: [pvForm] }, { off: true });
    const offFollow = makeFullProject({ mvSources: [pv5] }, { off: true });
    const dead = makeFullProject({}, { off: true });

    // Grid-forming PV holds the island: full study, min fault, RMU fault point and solver all agree.
    const ikFull = mdbIkFull(offForm);
    const ikSolver = scBoardFault(asShortCircuit(offForm), 'MDB-1')!.ikMaxKa;
    expect(ikFull).toBeGreaterThan(1);
    expect(Math.abs(ikFull / ikSolver - 1)).toBeLessThan(0.01);
    expect(minFaultAtBoardKa(offForm, 'MDB-1')!).toBeCloseTo(scBoardFault(asShortCircuit(offForm), 'MDB-1')!.ikMinKa, 4);
    const rmuForm = faultPointResult(offForm, { id: 'F1', rmuName: 'RMU-1' });
    expect(rmuForm.problem).toBeUndefined();
    expect(rmuForm.ikKa).toBeGreaterThan(0);

    // Unticked PV off-grid: same as dead bus (no fault level, RMU reports no supply running).
    expect(evaluateProject(offFollow)).toEqual(evaluateProject(dead));
    expect(minFaultAtBoardKa(offFollow, 'MDB-1')).toBeUndefined();
    expect(faultPointResult(offFollow, { id: 'F1', rmuName: 'RMU-1' }).problem).toBeTruthy();

    // Grid on: unticked PV result is unchanged.
    expect(evaluateProject(makeFullProject({ mvSources: [pv5] }))).toEqual(evaluateProject(makeFullProject({ mvSources: [pvForm] })));
  });
});
