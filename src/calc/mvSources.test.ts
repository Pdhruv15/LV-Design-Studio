import { describe, expect, it } from 'vitest';
import { parseProject } from '../headless/project';
import { checkReferences } from '../model/integrity';
import type { GridSource, MvSource, Project } from '../types';
import { C_MV, MV_INVERTER_FAULT_MULTIPLE } from './electrical';
import { mvFirmKva, mvGenerationKva, mvIslandFormed, mvRatedKva, mvSourcesOf, newStepUp, stepUpOf } from './mvSources';
import { scBoardFault, scNeedsSolver, scSketchOfProject, scStudyOf } from './scFromSld';

const SQRT3 = Math.sqrt(3);

function makeRingProject(overrides: Partial<Project> = {}, gridPatch: Partial<GridSource> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, ...gridPatch };
  return {
    id: 'mv-test',
    schemaVersion: 1,
    name: 'MV Sources Test',
    purpose: 'shortCircuit',
    voltageV: 400,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    motorContribution: false,
    gridSources: [grid],
    rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: grid.id }],
    boards: [
      { id: 'MDB-1', name: 'Main Distribution Board 1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 1000, sourceImpedancePct: 5, sourcePrimaryKv: 11 }
    ],
    feeders: [],
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides
  };
}

const mvBus = (p: Project, id = 'MV:GRID-1') => scStudyOf(p).solution.buses.find((b) => b.id === id);

describe('MV sources: model, helpers and short circuit', () => {
  it('1. no mvSources: sketch and results are identical with or without empty mvSources', () => {
    const base = makeRingProject();
    const withEmpty = makeRingProject({ mvSources: [] });
    expect(scNeedsSolver(base)).toBe(false);
    expect(scNeedsSolver(withEmpty)).toBe(false);
    expect(scSketchOfProject(withEmpty)).toEqual(scSketchOfProject(base));
    expect(scStudyOf(withEmpty).solution.buses).toEqual(scStudyOf(base).solution.buses);
  });

  it('2. grid 11 kV 250 MVA + 3 x 2000 kVA MV gensets (X"d 15 %, direct at MV)', () => {
    const base = makeRingProject();
    const dg: MvSource = { id: 'DG-1', name: 'Sync Panel', kind: 'generator', kva: 2000, units: 3, xdPct: 15 };
    const withDg = makeRingProject({ mvSources: [dg] });
    expect(scNeedsSolver(withDg)).toBe(true);

    const mvBase = mvBus(base)!;
    const mvWith = mvBus(withDg)!;
    // Hand calculation (11 kV, C_MV = 1.1):
    // Grid alone: Ik_grid = 250 / (sqrt(3) * 11) = 13.12 kA
    // Gensets (3 x 2 MVA = 6 MVA, X"d = 15 %): Sgen = 3 * 2 / 0.15 = 40 MVA
    // Ik_gen = c * Sgen / (sqrt(3) * U) = 1.1 * 40 / (sqrt(3) * 11) = 2.31 kA
    // (With IEC 60909-0 KG = 1.1 / (1 + 0.15 * 0.6) = 1.0092, Ik_gen = 2.29 kA; within 1 % of 2.31 kA.)
    const ikGridHand = 250 / (SQRT3 * 11);
    const sGen = (3 * 2) / 0.15;
    const ikGenHand = (C_MV * sGen) / (SQRT3 * 11);
    const delta = mvWith.ikMaxKa - mvBase.ikMaxKa;

    expect(mvBase.ikMaxKa).toBeCloseTo(ikGridHand, 2);
    expect(mvWith.ikMaxKa).toBeGreaterThan(mvBase.ikMaxKa);
    expect(Math.abs(delta / ikGenHand - 1)).toBeLessThan(0.02);
    expect(scBoardFault(withDg, 'MDB-1')!.ikMaxKa).toBeGreaterThan(scBoardFault(base, 'MDB-1')!.ikMaxKa);
  });

  it('3. same with grid off: MV bus Ik" equals gensets alone and island helper is true', () => {
    const dg: MvSource = { id: 'DG-1', name: 'Sync Panel', kind: 'generator', kva: 2000, units: 3, xdPct: 15 };
    const island = makeRingProject({ mvSources: [dg] }, { off: true });
    expect(mvIslandFormed(island, 'GRID-1')).toBe(true);
    expect(scNeedsSolver(island)).toBe(true);

    // Hand calculation: Sgen = 3 * 2 / 0.15 = 40 MVA, Ik = c * S / (sqrt(3) * U) = 1.1 * 40 / (sqrt(3) * 11) = 2.31 kA
    const ikGenHand = (C_MV * ((3 * 2) / 0.15)) / (SQRT3 * 11);
    const mv = mvBus(island)!;
    expect(mv).toBeDefined();
    expect(Math.abs(mv.ikMaxKa / ikGenHand - 1)).toBeLessThan(0.02);
    expect(mv.ikMinKa).toBeGreaterThan(0);
    expect(scStudyOf(island).solution.warnings).toEqual([]);
  });

  it('3b. grid off with no MV sources: warns instead of crashing or returning NaN', () => {
    const dead = makeRingProject({}, { off: true });
    expect(mvIslandFormed(dead, 'GRID-1')).toBe(false);
    const study = scStudyOf(dead);
    expect(study.solution.buses).toEqual([]);
    expect(study.solution.warnings.length).toBeGreaterThan(0);
  });

  it('4. PV 5000 kVA via step-up 5000 kVA 6 % at 0.4 kV contributes ~1.1 x In at MV; battery uses 1.5', () => {
    const base = makeRingProject();
    const pv: MvSource = { id: 'PV-1', name: 'Solar PV', kind: 'pv', kva: 5000, stepUp: { kva: 5000, zPct: 6, lvKv: 0.4 } };
    const bess: MvSource = { id: 'BESS-1', name: 'Battery', kind: 'battery', kva: 5000, stepUp: { kva: 5000, zPct: 6, lvKv: 0.4 } };
    const withPv = makeRingProject({ mvSources: [pv] });
    const withBess = makeRingProject({ mvSources: [bess] });

    const iRatedMvKa = 5000 / (SQRT3 * 11 * 1000); // 0.2624 kA at 11 kV
    const pvHand = MV_INVERTER_FAULT_MULTIPLE.pv * iRatedMvKa; // 1.1 * 0.2624 = 0.2887 kA
    const bessHand = MV_INVERTER_FAULT_MULTIPLE.battery * iRatedMvKa; // 1.5 * 0.2624 = 0.3936 kA

    const baseIk = mvBus(base)!.ikMaxKa;
    const pvDelta = mvBus(withPv)!.ikMaxKa - baseIk;
    const bessDelta = mvBus(withBess)!.ikMaxKa - baseIk;

    expect(Math.abs(pvDelta / pvHand - 1)).toBeLessThan(0.05);
    expect(Math.abs(bessDelta / bessHand - 1)).toBeLessThan(0.05);
    expect(scStudyOf(withPv).solution.warnings).toEqual([]);
    expect(scStudyOf(withBess).solution.warnings).toEqual([]);
  });

  it('5. coupler open with a source on section B: section A bus Ik" equals grid alone', () => {
    const base = makeRingProject();
    const dgB: MvSource = { id: 'DG-B', name: 'Gen B', kind: 'generator', section: 'B', kva: 2000, units: 2, xdPct: 15 };
    const split = makeRingProject({ mvSources: [dgB] }, { couplerOpen: true });

    expect(mvBus(split, 'MV:GRID-1')!.ikMaxKa).toBeCloseTo(mvBus(base, 'MV:GRID-1')!.ikMaxKa, 6);
    expect(mvBus(split, 'MV:GRID-1:B')!.ikMaxKa).toBeGreaterThan(0);
    expect(scStudyOf(split).solution.warnings).toEqual([]);
  });

  it('6. mvFirmKva with units 3, nPlusOne -> 2 * kva; mvGenerationKva sums only sources not off', () => {
    const dg: MvSource = { id: 'DG-1', name: 'DG', kind: 'generator', kva: 2000, units: 3, nPlusOne: true };
    const pv: MvSource = { id: 'PV-1', name: 'PV', kind: 'pv', kva: 1500 };
    const offSrc: MvSource = { id: 'BESS-1', name: 'BESS', kind: 'battery', kva: 1000, off: true };
    const p = makeRingProject({ mvSources: [dg, pv, offSrc] });

    expect(mvSourcesOf(p)).toHaveLength(3);
    expect(mvRatedKva(dg)).toBe(6000);
    expect(mvFirmKva(dg)).toBe(4000);
    expect(mvFirmKva(pv)).toBe(1500);
    expect(mvGenerationKva(p)).toBe(7500);
    expect(mvGenerationKva(p, 'GRID-1')).toBe(7500);
    expect(mvGenerationKva(p, 'GRID-2')).toBe(0);
  });

  it('7. headless parse / save round trip keeps mvSources, and integrity checks dangling gridSourceId', () => {
    const src: MvSource = { id: 'DG-1', name: 'Sync Panel', kind: 'generator', gridSourceId: 'GRID-1', section: 'A', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 };
    const p = makeRingProject({ mvSources: [src] });
    const parsed = parseProject(JSON.stringify(p), 'mv-test.lvds');
    expect(parsed.mvSources).toEqual([src]);
    expect(checkReferences(parsed)).toEqual([]);

    const dangling = makeRingProject({ mvSources: [{ ...src, gridSourceId: 'MISSING' }] });
    expect(checkReferences(dangling).some((i) => i.ref === 'MISSING')).toBe(true);
  });

  it('8. gridForming: PV/wind alone off-grid does not form an island; with gridForming it holds the island and gives a fault level', () => {
    const pvFollow: MvSource = { id: 'PV-1', name: 'Solar PV', kind: 'pv', kva: 5000, stepUp: { kva: 5000, zPct: 6, lvKv: 0.4 } };
    const pvForm: MvSource = { ...pvFollow, gridForming: true };
    const windFollow: MvSource = { id: 'W-1', name: 'Wind', kind: 'wind', kva: 2000, faultMultiple: 1.2 };
    const windForm: MvSource = { ...windFollow, gridForming: true };

    const pvOffFollow = makeRingProject({ mvSources: [pvFollow] }, { off: true });
    const pvOffForm = makeRingProject({ mvSources: [pvForm] }, { off: true });
    const windOffFollow = makeRingProject({ mvSources: [windFollow] }, { off: true });
    const windOffForm = makeRingProject({ mvSources: [windForm] }, { off: true });

    expect(mvIslandFormed(pvOffFollow, 'GRID-1')).toBe(false);
    expect(mvIslandFormed(pvOffForm, 'GRID-1')).toBe(true);
    expect(mvIslandFormed(windOffFollow, 'GRID-1')).toBe(false);
    expect(mvIslandFormed(windOffForm, 'GRID-1')).toBe(true);

    // Unticked PV off-grid: island not formed (no fault level, warns like dead bus).
    const studyFollow = scStudyOf(pvOffFollow);
    expect(studyFollow.solution.buses).toEqual([]);
    expect(studyFollow.solution.warnings.length).toBeGreaterThan(0);

    // Grid-forming PV off-grid: forms the island and gives k * In at MV and referred at MDB-1.
    const iRatedMvKa = 5000 / (SQRT3 * 11 * 1000);
    const pvHand = MV_INVERTER_FAULT_MULTIPLE.pv * iRatedMvKa;
    const mvForm = mvBus(pvOffForm)!;
    expect(mvForm).toBeDefined();
    expect(mvForm.ikMaxKa).toBeCloseTo(pvHand, 4);
    expect(mvForm.ikMinKa).toBeCloseTo(pvHand, 4);
    expect(scBoardFault(pvOffForm, 'MDB-1')!.ikMaxKa).toBeGreaterThan(0);
    expect(scStudyOf(pvOffForm).solution.warnings).toEqual([]);

    // Unticked PV with grid on or following a genset produces unchanged results.
    const onGridUnticked = makeRingProject({ mvSources: [pvFollow] });
    const onGridForming = makeRingProject({ mvSources: [pvForm] });
    expect(mvBus(onGridUnticked)!.ikMaxKa).toBeCloseTo(mvBus(onGridForming)!.ikMaxKa, 9);
  });
});

describe('step-up transformers', () => {
  it('count only when kVA, impedance and LV kV are all given', () => {
    expect(stepUpOf({ stepUp: { kva: 2500, zPct: 6, lvKv: 0.415 } })).toEqual({ kva: 2500, zPct: 6, lvKv: 0.415 });
    expect(stepUpOf({ stepUp: { kva: 2500, zPct: 0, lvKv: 0.415 } })).toBeUndefined();
    expect(stepUpOf({ stepUp: { kva: 2500, zPct: 6, lvKv: Number.NaN } })).toBeUndefined();
    expect(stepUpOf({})).toBeUndefined();
  });
  it('a new one is sized from the source rating: the next standard size, its typical impedance, the project voltage', () => {
    expect(newStepUp({ kva: 2000 }, 415)).toEqual({ kva: 2000, zPct: 6, lvKv: 0.415 });
    expect(newStepUp({ kva: 1250, units: 2 }, 400)).toEqual({ kva: 2500, zPct: 6, lvKv: 0.4 }); // 2 × 1250 kVA sets
    expect(newStepUp({ kva: 2800 }, 415)).toEqual({ kva: 3150, zPct: 7, lvKv: 0.415 });
    expect(newStepUp({ kva: 5000 }, 690)).toEqual({ kva: 5000, zPct: 7, lvKv: 0.69 }); // above the list: the rating itself
  });
});
