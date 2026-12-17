import { describe, expect, it } from 'vitest';
import { newProject, type Board, type GridSource, type Project } from '../types';
import { gridAtMvBus, gridFaultMva, gridFaultMvaMin, gridImpedance, gridXr, intakeTxOf } from './electrical';
import { gridFaultKa, mvNetworkText } from './hvSupply';
import { INTAKE_TX_KVA, minImpedancePct } from './sizeLists';
import { newIntakeTx } from '../model/hvSupply';

const grid = (extra: Partial<GridSource> = {}): GridSource => ({ id: 'GRID-1', name: 'Grid', kv: 11, ...extra });
const tx40: GridSource['intakeTx'] = { role: 'hv-mv', hvKv: 132, kva: 40000, zPct: 10 };

describe('HV/MV and MV/MV intake transformers', () => {
  it('ignores an incomplete intake transformer', () => {
    expect(intakeTxOf(grid({ intakeTx: { ...tx40!, zPct: 0 } }))).toBeUndefined();
    const g = grid({ faultMva: 500, intakeTx: { ...tx40!, kva: 0 } });
    expect(gridAtMvBus(g)).toBe(g);
    expect(gridFaultMva(g)).toBe(500);
  });

  it('adds the transformer to the declared HV fault level', () => {
    // 10,000 MVA at 132 kV (X/R 10) behind 40 MVA, uk 10 % (X/R 20): about 421 MVA, 22 kA at 11 kV
    const g = grid({ faultMva: 10000, intakeTx: tx40 });
    expect(gridFaultMva(g)).toBeCloseTo(421.5, 0);
    expect(gridFaultKa(g)).toBeCloseTo(22.1, 1);
    expect(gridXr(g)).toBeGreaterThan(10);
    expect(gridXr(g)).toBeLessThan(20);
  });

  it('takes a fault level entered in kA at the HV voltage', () => {
    const kA = 10000 / (Math.sqrt(3) * 132);
    expect(gridFaultMva(grid({ faultKa: kA, intakeTx: tx40 }))).toBeCloseTo(gridFaultMva(grid({ faultMva: 10000, intakeTx: tx40 }))!, 6);
  });

  it('treats no declared level as an infinite HV bus behind the transformer', () => {
    expect(gridFaultMva(grid({ intakeTx: tx40 }))).toBeCloseTo(1.1 / (0.1 / 40), 6);
    expect(gridImpedance(grid({ intakeTx: tx40 }), 400)).toBeDefined();
  });

  it('shares the impedance between parallel units', () => {
    const one = gridFaultMva(grid({ intakeTx: tx40 }))!, two = gridFaultMva(grid({ intakeTx: { ...tx40!, units: 2 } }))!;
    expect(two).toBeCloseTo(2 * one, 6);
  });

  it('carries the minimum level through the transformer with c min', () => {
    const g = grid({ faultMva: 10000, faultMvaMin: 5000, intakeTx: tx40 });
    const min = gridFaultMvaMin(g)!;
    expect(min).toBeLessThan(gridFaultMva(g)!);
    expect(min).toBeGreaterThan(300);
    expect(gridFaultMvaMin(grid({ faultMva: 10000, intakeTx: tx40 }))).toBeUndefined();
  });

  it('names the transformer in the report line', () => {
    const p: Project = { ...newProject('T'), gridSources: [grid({ faultMva: 10000, intakeTx: { role: 'mv-mv', hvKv: 33, kva: 10000, zPct: 8, units: 2 } })] };
    expect(mvNetworkText(p)).toContain('fed from 33 kV through 2 × 10 MVA, uk 8 %');
  });

  it('impedance bands continue above 6,300 kVA', () => {
    expect([10000, 25000, 31500, 40000, 50000, 63000, 80000].map(minImpedancePct)).toEqual([8, 8, 10, 10, 11, 11, 12.5]);
  });

  it('sizes a new intake transformer from the transformers it feeds', () => {
    const tx = (id: string, kva: number): Board => ({ id, name: id, kind: 'MDB', sourceKva: kva, sourceImpedancePct: 6 });
    const p: Project = { ...newProject('T'), gridSources: [grid()], boards: [tx('MDB-1', 2500), tx('MDB-2', 2500), tx('MDB-3', 2000)], feeders: [] };
    expect(newIntakeTx(p, 'GRID-1')).toEqual({ role: 'hv-mv', hvKv: 132, kva: 8000, zPct: 8 });
    expect(newIntakeTx(p, 'GRID-1', 'mv-mv').hvKv).toBe(33);
    expect(newIntakeTx({ ...p, boards: [] }, 'GRID-1').kva).toBe(INTAKE_TX_KVA[0]);
  });
});
