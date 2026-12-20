import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { boardDemandKw, conductorText, evaluateFeeder, inlineTxDropPct, upstreamVoltageDropPct } from './electrical';
import { islandSample } from '../model/islandSample';
import { addVdCable, boardVdPanel, editVdCable, groupByPanel, motorStartVdLimit, suggestCable, suggestCableSizes, vdCandidates, vdFormula, vdPath, vdRow, vdRows, voltageDropFigures, worstFinalCircuits } from './voltageDrop';
import type { Board, Feeder, Project } from '../types';

describe('voltage drop calculation', () => {
  it('leaves out final circuits on DB load schedules', () => {
    const ids = vdCandidates(sampleProject).map((f) => f.id);
    expect(ids).toContain('INC-DBGF1');
    expect(ids).toContain('MCC-WP');
    expect(ids.some((id) => id.startsWith('DB-GF1-'))).toBe(false);
  });

  it('lists cables in supply order, MDB first', () => {
    const froms = vdCandidates(sampleProject).map((f) => f.boardId);
    expect(froms[0]).toBe('MDB-1');
    expect(froms.indexOf('DB-GF1')).toBe(-1);
    expect(froms.lastIndexOf('MDB-1')).toBeLessThan(froms.indexOf('SMDB-GF'));
  });

  it('matches the feeder check on every cable', () => {
    for (const f of vdCandidates(sampleProject)) {
      const r = vdRow(sampleProject, f);
      const e = evaluateFeeder(sampleProject, f);
      expect(r.vdPct).toBeCloseTo(e.vdPct, 9);
      expect(r.totalPct).toBeCloseTo(e.vdTotalPct, 9);
      expect(r.status).toBe(e.vdStatus);
    }
  });

  it('Vd (V) = mV/A/m × Ib × L, and Vd % is against the line voltage for 3-phase', () => {
    const r = vdRow(sampleProject, sampleProject.feeders.find((f) => f.id === 'MCC-WP')!);
    expect(r.vdV).toBeCloseTo((r.mvPerAm * r.ib * 20) / 1000, 9);
    expect(r.vdPct).toBeCloseTo((r.vdV / 415) * 100, 9);
    expect(r.toName).toBe('Water pump');
    expect(r.toType).toBe('Motor (DOL)');
  });

  it("takes a DB incomer's load from the DB's load schedule", () => {
    const r = vdRow(sampleProject, sampleProject.feeders.find((f) => f.id === 'INC-DBGF1')!);
    expect(r.from.id).toBe('SMDB-GF');
    expect(r.toName).toBe('DB-GF1');
    expect(r.toType).toBe('DB');
    expect(r.scheduleCircuits).toBe(21);
    expect(r.loadKw).toBeCloseTo(boardDemandKw(sampleProject, 'DB-GF1'), 9);
    // Adding load on the schedule raises the incomer's voltage drop.
    const heavier = {
      ...sampleProject,
      feeders: sampleProject.feeders.map((f) => (f.id === 'DB-GF1-R3' ? { ...f, loadKw: 12 } : f))
    };
    expect(vdRow(heavier, heavier.feeders.find((f) => f.id === 'INC-DBGF1')!).vdPct).toBeGreaterThan(r.vdPct);
  });

  it('calculates only the selected cables, grouped by panel', () => {
    const rows = vdRows(sampleProject, ['MCC-FP', 'INC-GF', 'DB-GF1-R1', 'GONE']);
    expect(rows.map((r) => r.feeder.id)).toEqual(['INC-GF', 'MCC-FP']);
    expect(groupByPanel(rows).map((g) => g.board.id)).toEqual(['MDB-1', 'MCC-1']);
  });

  it('writes table edits back to the project', () => {
    const p = editVdCable(sampleProject, 'MCC-WP', { lengthM: 55, cableCsaMm2: 70, name: 'Booster pump', remarks: 'Via isolator' });
    const f = p.feeders.find((x) => x.id === 'MCC-WP')!;
    expect([f.lengthM, f.cableCsaMm2, f.name, f.remarks]).toEqual([55, 70, 'Booster pump', 'Via isolator']);
    expect(editVdCable(p, 'MCC-WP', { remarks: '' }).feeders.find((x) => x.id === 'MCC-WP')!.remarks).toBeUndefined();
  });

  it("never overwrites a panel feeder's load (it comes from the panel)", () => {
    const p = editVdCable(sampleProject, 'INC-GF', { loadKw: 999, lengthM: 40 });
    const f = p.feeders.find((x) => x.id === 'INC-GF')!;
    expect(f.loadKw).toBe(0);
    expect(f.lengthM).toBe(40);
  });

  it('adds an equipment cable with a unique id', () => {
    const a = addVdCable(sampleProject, 'MCC-1');
    const b = addVdCable(a.project, 'MCC-1');
    expect([a.id, b.id]).toEqual(['MCC-1-EQ1', 'MCC-1-EQ2']);
    expect(vdCandidates(b.project).map((f) => f.id)).toContain('MCC-1-EQ2');
  });
});

describe('voltage drop page additions', async () => {
  const { sampleProject: p } = await import('../data/sampleProject');
  const { vdPath, suggestCable, worstFinalCircuits, vdFormula, vdRow } = await import('./voltageDrop');
  const { riserVd, newRiser } = await import('./busbar');
  const { resistanceFactor } = await import('./electrical');
  it('conductor temperature changes the resistance', () => {
    const f = p.feeders.find((x) => x.feedsBoardId)!;
    const r70 = vdRow({ ...p, vdTempC: 70 }, f), r90 = vdRow({ ...p, vdTempC: 90 }, f);
    expect(r90.vdPct).toBeGreaterThan(r70.vdPct);
    expect(resistanceFactor(90)).toBeCloseTo(1.2751, 3);
    expect(resistanceFactor()).toBe(1.2);
  });
  it('follows the supply path from the main board', () => {
    const deep = p.feeders.find((f) => f.boardId === 'SMDB-GF' && !f.phase)!;
    const path = vdPath(p, deep);
    expect(path[0].from.id).toBe('MDB-1');
    expect(path[path.length - 1].feeder.id).toBe(deep.id);
    expect(path[path.length - 1].totalPct).toBeCloseTo(path.reduce((a, r) => a + r.vdPct, 0), 6);
  });
  it('suggests a bigger cable that passes', () => {
    const f = { ...p.feeders.find((x) => !x.feedsBoardId && !x.phase)!, lengthM: 900 };
    const s = suggestCable({ ...p, feeders: p.feeders.map((x) => (x.id === f.id ? f : x)) }, f);
    if (s) { expect(s.csaMm2).toBeGreaterThan(f.cableCsaMm2); expect(s.totalPct).toBeLessThanOrEqual(p.vdLimitPct); }
  });
  it('finds each DB’s worst final circuit and writes the formula', () => {
    const w = worstFinalCircuits(p);
    expect(w.length).toBeGreaterThan(0);
    expect(w[0].finalCircuit).toBe(true);
    expect(vdFormula(p, w[0])).toContain('ΔV =');
  });
  it('splits a riser into concentrated and distributed lengths', () => {
    const r = { ...newRiser('R1', 'MDB-1'), feedM: 10, offsetFloors: 1, floorHeightM: 3.6 };
    const v = riserVd(p, r);
    expect(v.concentratedM).toBeCloseTo(10 + 3.6, 6);
    expect(v.distributedM).toBeCloseTo(5 * 3.6, 6);
    expect(v.segments[0].kind).toBe('concentrated');
    expect(v.segments[v.segments.length - 1].currentA).toBeLessThan(v.segments[0].currentA);
    // Uniform-load quick check is close to (and not below) the exact result for equal floors.
    expect(v.uniformTopPct).toBeGreaterThanOrEqual(v.exactTopPct - 1e-9);
  });
});

describe('voltage drop study with values given from upstream', () => {
  it('a circuit on a first board on an LV supply starts at the drop used upstream plus the incoming cable', () => {
    const f = { id: 'F', boardId: 'MDB', name: 'F', loadKw: 24, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 10, cores: 4 as const, breakerRatingA: 40, breakerIcuKa: 36 };
    const base = { name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', feeders: [f] };
    const p = { ...base, boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 12, vdUsedPct: 1.6, incomer: { cableCsaMm2: 16, lengthM: 25 } } }] };
    // The same figures as the checks table: 1.6 % used + 0.495 % in the 16 mm², 25 m cable (Ib 37.1 A, PF 0.9) = 2.095 %; the circuit's own 0.624 %.
    const r = vdRow(p, f);
    expect(r.upstreamPct).toBeCloseTo(2.095, 3);
    expect(r.vdPct).toBeCloseTo(0.624, 3);
    expect(r.totalPct).toBeCloseTo(2.719, 3);
    expect(vdRow({ ...base, boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 12 } }] }, f).upstreamPct).toBe(0);
  });
});

// Hand-calculated regression & edge-case tests for src/calc/voltageDrop.ts.
// Cable data cited from source:
// - Copper multicore XLPE/SWA: REFERENCE_CABLE_TABLE in src/calc/cableTable.ts:62-79
// - Aluminium multicore XLPE: AL_R20_OHM_PER_KM in src/calc/cableFamily.ts:50-52 (X from REFERENCE_CABLE_TABLE)
// - Temperature coefficients: COPPER_ALPHA = 0.00393 /K, ALUMINIUM_ALPHA = 0.00403 /K (src/calc/cableFamily.ts:55-56); unset vdTempC = 1.2
// - Base voltage used by vdRow: 3-phase (cores >= 3) uses k = sqrt(3) against line-to-line U;
//   1-phase (cores === 2) uses k = 2 against line-to-neutral U0 = U / sqrt(3).
describe('voltage drop edge cases and hand-calculated regression', () => {
  const SQRT3 = Math.sqrt(3);
  const U = 400; // U0 = 400 / sqrt(3) = 230.9401 V
  const kw3 = (amps: number, pf: number, v = U) => (SQRT3 * v * amps * pf) / 1000;
  const kw1 = (amps: number, pf: number, v = U) => ((v / SQRT3) * amps * pf) / 1000;

  const mkFeeder = (over: Partial<Feeder> = {}): Feeder => ({
    id: 'F1', boardId: 'MDB', name: 'Load', loadKw: 10, demandFactor: 1, powerFactor: 0.85,
    lengthM: 20, cableCsaMm2: 10, cores: 4, breakerRatingA: 63, breakerIcuKa: 25, ...over
  });

  const mkProject = (feeders: Feeder[], boards: Board[] = [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }], over: Partial<Project> = {}): Project => ({
    name: 'VD Edge', voltageV: U, frequencyHz: 50, ambientC: 30, vdLimitPct: 4, updatedAt: '',
    boards, feeders, ...over
  });

  it('length 0 and current 0 (loadKw 0 or demandFactor 0) give zero voltage drop', () => {
    // 10 mm² Cu (R20 = 1.83, X = 0.09, cableTable.ts:67), vdTempC = 20 -> R = 1.83, U = 400 V, PF = 0.85.
    // (a) 20 kW, L = 0 m -> Ib = 20000 / (sqrt(3) * 400 * 0.85) = 33.96 A, VD = 0 V, 0 %.
    // (b) 0 kW, L = 50 m -> Ib = 0 A, VD = 0 V, 0 %.
    // (c) 20 kW, demandFactor = 0, L = 50 m -> Ib = 0 A, VD = 0 V, 0 %.
    const fLen0 = mkFeeder({ id: 'L0', loadKw: 20, lengthM: 0 });
    const fKw0 = mkFeeder({ id: 'K0', loadKw: 0, lengthM: 50 });
    const fDf0 = mkFeeder({ id: 'D0', loadKw: 20, demandFactor: 0, lengthM: 50 });
    const p = mkProject([fLen0, fKw0, fDf0], undefined, { vdTempC: 20 });

    const rLen0 = vdRow(p, fLen0);
    expect(rLen0.ib).toBeCloseTo(33.96, 2);
    expect(rLen0.vdV).toBeCloseTo(0, 2);
    expect(rLen0.vdPct).toBeCloseTo(0, 2);
    expect(rLen0.totalPct).toBeCloseTo(0, 2);
    expect(rLen0.status).toBe('ok');

    for (const f of [fKw0, fDf0]) {
      const r = vdRow(p, f);
      expect(r.ib).toBeCloseTo(0, 2);
      expect(r.vdV).toBeCloseTo(0, 2);
      expect(r.vdPct).toBeCloseTo(0, 2);
      expect(r.totalPct).toBeCloseTo(0, 2);
      expect(r.status).toBe('ok');
    }
  });

  it('1-phase (2-core, U0, k = 2) vs 3-phase (4-core, U, k = sqrt(3)) on small 1.5 and 2.5 mm² conductors', () => {
    // 1.5 mm² Cu (R20 = 12.1, X = 0.1, cableTable.ts:63), 20 °C, PF = 1.0, I = 10 A, L = 20 m, U = 400 V (U0 = 230.94 V):
    //   1-phase: mV/A/m = 2 * 12.1 = 24.20; VD = 24.20 * 10 * 0.02 = 4.84 V; VD % = 4.84 / 230.94 * 100 = 2.10 %.
    //   3-phase: mV/A/m = sqrt(3) * 12.1 = 20.96; VD = 20.96 * 10 * 0.02 = 4.19 V; VD % = 4.19 / 400 * 100 = 1.05 %.
    const f1p = mkFeeder({ id: 'P1', cores: 2, cableCsaMm2: 1.5, loadKw: kw1(10, 1), powerFactor: 1, lengthM: 20 });
    const f3p = mkFeeder({ id: 'P3', cores: 4, cableCsaMm2: 1.5, loadKw: kw3(10, 1), powerFactor: 1, lengthM: 20 });
    const p20 = mkProject([f1p, f3p], undefined, { vdTempC: 20 });

    const r1 = vdRow(p20, f1p);
    expect(r1.threePhase).toBe(false);
    expect(r1.mvPerAm).toBeCloseTo(24.2, 2);
    expect(r1.vdV).toBeCloseTo(4.84, 2);
    expect(r1.vdPct).toBeCloseTo(2.1, 2);

    const r3 = vdRow(p20, f3p);
    expect(r3.threePhase).toBe(true);
    expect(r3.mvPerAm).toBeCloseTo(20.96, 2);
    expect(r3.vdV).toBeCloseTo(4.19, 2);
    expect(r3.vdPct).toBeCloseTo(1.05, 2);
    expect(r1.vdPct / r3.vdPct).toBeCloseTo(2.0, 2);

    // 2.5 mm² Cu (R20 = 7.41, X = 0.1, cableTable.ts:64), 70 °C -> R70 = 7.41 * (1 + 0.00393 * 50) = 8.866 Ω/km:
    //   1-phase, 3 kW, PF = 0.85 (sin = 0.5268), L = 30 m: I = 3000 / (230.94 * 0.85) = 15.28 A;
    //   z = 8.866 * 0.85 + 0.1 * 0.5268 = 7.589 Ω/km; mV/A/m = 2 * 7.589 = 15.18;
    //   VD = 15.18 * 15.28 * 0.03 = 6.96 V; VD % = 6.96 / 230.94 * 100 = 3.01 %.
    const f25 = mkFeeder({ id: 'C25', cores: 2, cableCsaMm2: 2.5, loadKw: 3, powerFactor: 0.85, lengthM: 30 });
    const r25 = vdRow(mkProject([f25], undefined, { vdTempC: 70 }), f25);
    expect(r25.ib).toBeCloseTo(15.28, 2);
    expect(r25.mvPerAm).toBeCloseTo(15.18, 2);
    expect(r25.vdV).toBeCloseTo(6.96, 2);
    expect(r25.vdPct).toBeCloseTo(3.01, 2);
  });

  it('PF = 1 (pure R) vs low PF = 0.5 where X dominates on large 240 and 300 mm² conductors', () => {
    // 240 mm² Cu (R20 = 0.0754, X = 0.07, cableTable.ts:77), 20 °C, 300 A, L = 100 m, U = 400 V:
    //   PF 1.0 (sin = 0): z = 0.0754 -> VD = sqrt(3) * 300 * 0.1 * 0.0754 = 3.92 V -> 0.98 %.
    //   PF 0.5 (sin = 0.8660): z = 0.0754*0.5 + 0.07*0.8660 = 0.0377 + 0.0606 = 0.0983 -> VD = 5.11 V -> 1.28 %.
    // 300 mm² Cu (R20 = 0.0601, X = 0.07, cableTable.ts:78), 20 °C, 400 A, L = 100 m, U = 400 V:
    //   PF 1.0: z = 0.0601 -> VD = sqrt(3) * 400 * 0.1 * 0.0601 = 4.16 V -> 1.04 %.
    //   PF 0.5: z = 0.0601*0.5 + 0.07*0.8660 = 0.0301 + 0.0606 = 0.0907 -> VD = 6.28 V -> 1.57 % (X > 2*R term).
    const f240_1 = mkFeeder({ id: 'A', cableCsaMm2: 240, loadKw: kw3(300, 1), powerFactor: 1, lengthM: 100 });
    const f240_05 = mkFeeder({ id: 'B', cableCsaMm2: 240, loadKw: kw3(300, 0.5), powerFactor: 0.5, lengthM: 100 });
    const f300_1 = mkFeeder({ id: 'C', cableCsaMm2: 300, loadKw: kw3(400, 1), powerFactor: 1, lengthM: 100 });
    const f300_05 = mkFeeder({ id: 'D', cableCsaMm2: 300, loadKw: kw3(400, 0.5), powerFactor: 0.5, lengthM: 100 });
    const p = mkProject([f240_1, f240_05, f300_1, f300_05], undefined, { vdTempC: 20 });

    expect(vdRow(p, f240_1).vdPct).toBeCloseTo(0.98, 2);
    expect(vdRow(p, f240_05).vdPct).toBeCloseTo(1.28, 2);
    expect(vdRow(p, f240_05).vdPct).toBeGreaterThan(vdRow(p, f240_1).vdPct);
    expect(vdRow(p, f300_1).vdPct).toBeCloseTo(1.04, 2);
    expect(vdRow(p, f300_05).vdPct).toBeCloseTo(1.57, 2);
    expect(vdRow(p, f300_05).vdPct).toBeGreaterThan(vdRow(p, f300_1).vdPct);
  });

  it('parallel runs (2 and 3 runs) divide mV/A/m, vdV and vdPct by runs', () => {
    // 240 mm² Cu (R20 = 0.0754, X = 0.07), 70 °C -> R70 = 0.0754 * 1.1965 = 0.09022 Ω/km;
    // 600 A, PF = 0.85 (sin = 0.5268), L = 80 m, U = 400 V:
    //   z1 = 0.09022 * 0.85 + 0.07 * 0.5268 = 0.11356 Ω/km; mV/A/m(1) = sqrt(3) * 0.11356 = 0.1967;
    //   VD %(1 run) = 0.1967 * 600 * 0.08 / 400 * 100 = 2.36 %; 2 runs = 1.18 %; 3 runs = 0.79 %.
    const mk = (id: string, parallel: number) => mkFeeder({ id, cableCsaMm2: 240, loadKw: kw3(600, 0.85), powerFactor: 0.85, lengthM: 80, parallel });
    const [f1, f2, f3] = [mk('R1', 1), mk('R2', 2), mk('R3', 3)];
    const p = mkProject([f1, f2, f3], undefined, { vdTempC: 70 });

    const [r1, r2, r3] = [vdRow(p, f1), vdRow(p, f2), vdRow(p, f3)];
    expect(r1.mvPerAm).toBeCloseTo(0.2, 2);
    expect(r1.vdPct).toBeCloseTo(2.36, 2);
    expect(r2.vdPct).toBeCloseTo(1.18, 2);
    expect(r3.vdPct).toBeCloseTo(0.79, 2);
    expect(r2.mvPerAm).toBeCloseTo(r1.mvPerAm / 2, 2);
    expect(r3.mvPerAm).toBeCloseTo(r1.mvPerAm / 3, 2);
  });

  it('temperature 20 °C vs 70 °C vs 90 °C vs unset (1.2) for copper and aluminium', () => {
    // 50 mm², 100 A, PF = 1.0, L = 100 m, U = 400 V:
    // Copper (R20 = 0.387, cableTable.ts:71, alpha = 0.00393):
    //   20 °C (1.0000): R = 0.387 -> VD = 1.68 %; 70 °C (1.1965): R = 0.463 -> 2.01 %;
    //   unset (1.2000): R = 0.464 -> 2.01 %; 90 °C (1.2751): R = 0.493 -> 2.14 %.
    // Aluminium (AL_R20 = 0.641, cableFamily.ts:51, alpha = 0.00403, cableDataByType: true):
    //   20 °C (1.0000): R = 0.641 -> VD = 2.78 %; 70 °C (1.2015): R = 0.770 -> 3.33 %;
    //   unset (1.2000): R = 0.769 -> 3.33 %; 90 °C (1.2821): R = 0.822 -> 3.56 %.
    const cu = mkFeeder({ id: 'CU', cableCsaMm2: 50, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100 });
    const al = mkFeeder({ id: 'AL', cableCsaMm2: 50, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100, cableType: 'AL/XLPE/SWA/PVC' });

    for (const [tempC, cuExp, alExp] of [[20, 1.68, 2.78], [70, 2.01, 3.33], [undefined, 2.01, 3.33], [90, 2.14, 3.56]] as const) {
      const pCu = mkProject([cu], undefined, { vdTempC: tempC });
      const pAl = mkProject([al], undefined, { vdTempC: tempC, cableDataByType: true });
      expect(vdRow(pCu, cu).vdPct).toBeCloseTo(cuExp, 2);
      expect(vdRow(pAl, al).vdPct).toBeCloseTo(alExp, 2);
    }
    // With cableDataByType off, an AL cableType falls back to copper reference data.
    expect(vdRow(mkProject([al], undefined, { vdTempC: 20, cableDataByType: false }), al).vdPct).toBeCloseTo(1.68, 2);
  });

  it('3-level path MDB -> SMDB -> DB -> final: vdRow, vdPath, voltageDropFigures, boardVdPanel, worstFinalCircuits', () => {
    // U = 400 V (U0 = 230.94 V), vdTempC = 20, vdLimitPct = 4 %.
    // Balanced 20 A per phase on DB at PF = 1.0 (kw1(20, 1) = 4.6188 kW each, 3 circuits = 13.856 kW total):
    //   INC-SMDB (35 mm², R20 = 0.524, L = 80 m): sqrt(3) * 20 * 0.08 * 0.524 / 400 * 100 = 0.36 % (total 0.36 %).
    //   INC-DB   (16 mm², R20 = 1.15,  L = 50 m): sqrt(3) * 20 * 0.05 * 1.15  / 400 * 100 = 0.50 % (up 0.36 %, total 0.86 %).
    //   DB-R1    (4 mm²,  R20 = 4.61,  L = 30 m, 1-ph): 2 * 20 * 0.03  * 4.61 / 230.94 * 100 = 2.40 % (total 3.26 %, ok).
    //   DB-Y1    (4 mm²,  R20 = 4.61,  L = 15 m, 1-ph): 1.20 % (total 2.06 %, ok).
    //   DB-B1    (2.5 mm², R20 = 7.41, L = 25 m, 1-ph): 2 * 20 * 0.025 * 7.41 / 230.94 * 100 = 3.21 % (up 0.86 %, total 4.07 %, bad).
    //   DB-R2    (L = 0, 0 kW): skipped by worstFinalCircuits.
    const boards: Board[] = [
      { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 },
      { id: 'SMDB', name: 'Sub', kind: 'SMDB', upstreamId: 'MDB' },
      { id: 'DB', name: 'Final DB', kind: 'DB', upstreamId: 'SMDB' }
    ];
    const incSmdb = mkFeeder({ id: 'INC-SMDB', boardId: 'MDB', feedsBoardId: 'SMDB', loadKw: 0, cableCsaMm2: 35, lengthM: 80, powerFactor: 1 });
    const incDb = mkFeeder({ id: 'INC-DB', boardId: 'SMDB', feedsBoardId: 'DB', loadKw: 0, cableCsaMm2: 16, lengthM: 50, powerFactor: 1 });
    const dbR1 = mkFeeder({ id: 'DB-R1', boardId: 'DB', phase: 'R', way: 1, cores: 2, cableCsaMm2: 4, lengthM: 30, loadKw: kw1(20, 1), powerFactor: 1 });
    const dbY1 = mkFeeder({ id: 'DB-Y1', boardId: 'DB', phase: 'Y', way: 1, cores: 2, cableCsaMm2: 4, lengthM: 15, loadKw: kw1(20, 1), powerFactor: 1 });
    const dbB1 = mkFeeder({ id: 'DB-B1', boardId: 'DB', phase: 'B', way: 1, cores: 2, cableCsaMm2: 2.5, lengthM: 25, loadKw: kw1(20, 1), powerFactor: 1 });
    const dbZero = mkFeeder({ id: 'DB-R2', boardId: 'DB', phase: 'R', way: 2, cores: 2, cableCsaMm2: 2.5, lengthM: 0, loadKw: 0, powerFactor: 1 });
    const p = mkProject([incSmdb, incDb, dbR1, dbY1, dbB1, dbZero], boards, { vdTempC: 20 });

    const path = vdPath(p, dbB1);
    expect(path.map((r) => r.feeder.id)).toEqual(['INC-SMDB', 'INC-DB', 'DB-B1']);
    expect(path[0].vdPct).toBeCloseTo(0.36, 2);
    expect(path[0].upstreamPct).toBeCloseTo(0, 2);
    expect(path[1].vdPct).toBeCloseTo(0.5, 2);
    expect(path[1].upstreamPct).toBeCloseTo(0.36, 2);
    expect(path[1].totalPct).toBeCloseTo(0.86, 2);
    expect(path[2].vdPct).toBeCloseTo(3.21, 2);
    expect(path[2].upstreamPct).toBeCloseTo(0.86, 2);
    expect(path[2].totalPct).toBeCloseTo(4.07, 2);
    expect(path[2].status).toBe('bad');

    const worst = worstFinalCircuits(p);
    expect(worst.map((r) => r.feeder.id)).toEqual(['DB-B1']);
    expect(worst[0].totalPct).toBeCloseTo(4.07, 2);

    const fig = voltageDropFigures(p);
    expect(Object.keys(fig.rows).sort()).toEqual(['INC-DB', 'INC-SMDB']);
    expect(fig.boardPct['MDB']).toBeCloseTo(0, 2);
    expect(fig.boardPct['SMDB']).toBeCloseTo(0.36, 2);
    expect(fig.boardPct['DB']).toBeCloseTo(0.86, 2);
    expect(fig.worst['DB'].feeder.id).toBe('DB-B1');

    const panel = boardVdPanel(p, fig, 'DB')!;
    expect(panel.path.map((r) => r.feeder.id)).toEqual(['INC-SMDB', 'INC-DB']);
    expect(panel.atBusbarPct).toBeCloseTo(0.86, 2);
    expect(panel.roomLeftPct).toBeCloseTo(3.14, 2); // 4.00 - 0.861
    expect(panel.worst?.feeder.id).toBe('DB-B1');
    expect(boardVdPanel(p, fig, 'NOPE')).toBeUndefined();
  });

  it('status boundaries clearly on each side of the 85 % warn line and 100 % limit', () => {
    // 10 mm² Cu (R20 = 1.83), 20 °C, 50 A, PF = 1.0, U = 400 V, vdLimitPct = 4 % (warn > 3.40 %, bad > 4.00 %):
    //   L = 85 m  -> sqrt(3) * 50 * 0.085 * 1.83 / 400 * 100 = 3.37 % -> ok
    //   L = 86 m  -> 3.41 % -> warn
    //   L = 100 m -> 3.96 % -> warn
    //   L = 102 m -> 4.04 % -> bad
    const check = (lengthM: number) => {
      const f = mkFeeder({ cableCsaMm2: 10, loadKw: kw3(50, 1), powerFactor: 1, lengthM });
      return vdRow(mkProject([f], undefined, { vdTempC: 20, vdLimitPct: 4 }), f);
    };
    const rOk = check(85);
    expect(rOk.totalPct).toBeCloseTo(3.37, 2);
    expect(rOk.status).toBe('ok');

    const rWarnLow = check(86);
    expect(rWarnLow.totalPct).toBeCloseTo(3.41, 2);
    expect(rWarnLow.status).toBe('warn');

    const rWarnHigh = check(100);
    expect(rWarnHigh.totalPct).toBeCloseTo(3.96, 2);
    expect(rWarnHigh.status).toBe('warn');

    const rBad = check(102);
    expect(rBad.totalPct).toBeCloseTo(4.04, 2);
    expect(rBad.status).toBe('bad');
  });

  it('motor starting drop vs 10 % limit across DOL (6x), SD (2x), SS (3x), VFD (1.2x) and sub-board upstream', () => {
    // 16 mm² Cu (R20 = 1.15, X = 0.085, cableTable.ts:68), 20 °C, 50 A, PF = 0.85 (sin = 0.5268), U = 400 V:
    //   z = 1.15 * 0.85 + 0.085 * 0.5268 = 1.0223 Ω/km; motorStartVdLimit() = 10 %.
    //   L = 74 m -> vdPct = 1.64 %, DOL startPct = 6 * 1.6378 = 9.83 % <= 10 % -> ok.
    //   L = 76 m -> vdPct = 1.68 % (<= 4 % running), DOL startPct = 6 * 1.6821 = 10.09 % > 10 % -> bad.
    //   L = 76 m -> SD (2x) = 3.36 %, SS (3x) = 5.05 %, VFD (1.2x) = 2.02 % -> all ok.
    expect(motorStartVdLimit()).toBe(10);
    const runMotor = (lengthM: number, starter: Feeder['starter'] = 'DOL') => {
      const f = mkFeeder({ cableCsaMm2: 16, loadKw: kw3(50, 0.85), powerFactor: 0.85, lengthM, loadType: 'motor', starter });
      return vdRow(mkProject([f], undefined, { vdTempC: 20 }), f);
    };

    const rUnder = runMotor(74, 'DOL');
    expect(rUnder.vdPct).toBeCloseTo(1.64, 2);
    expect(rUnder.startPct).toBeCloseTo(9.83, 2);
    expect(rUnder.status).toBe('ok');

    const rOver = runMotor(76, 'DOL');
    expect(rOver.vdPct).toBeCloseTo(1.68, 2);
    expect(rOver.startPct).toBeCloseTo(10.09, 2);
    expect(rOver.status).toBe('bad');

    for (const [starter, exp] of [['SD', 3.36], ['SS', 5.05], ['VFD', 2.02]] as const) {
      const r = runMotor(76, starter);
      expect(r.startPct).toBeCloseTo(exp, 2);
      expect(r.status).toBe('ok');
    }

    // Sub-board motor: startPct = upstreamPct + vdPct * multiple (upstream not multiplied).
    // INC (35 mm², 40 m, 50 A, PF 0.85, 20 °C): z = 0.524*0.85 + 0.08*0.5268 = 0.4875 -> 0.42 %.
    // Motor cable (16 mm², 60 m): 1.33 %; DOL startPct = 0.4222 + 6 * 1.3280 = 8.39 %.
    const boards: Board[] = [
      { id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 },
      { id: 'MCC', name: 'MCC', kind: 'MCC', upstreamId: 'MDB' }
    ];
    const inc = mkFeeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'MCC', loadKw: 0, cableCsaMm2: 35, lengthM: 40 });
    const mot = mkFeeder({ id: 'M1', boardId: 'MCC', cableCsaMm2: 16, loadKw: kw3(50, 0.85), powerFactor: 0.85, lengthM: 60, loadType: 'motor', starter: 'DOL' });
    const rSub = vdRow(mkProject([inc, mot], boards, { vdTempC: 20 }), mot);
    expect(rSub.upstreamPct).toBeCloseTo(0.42, 2);
    expect(rSub.vdPct).toBeCloseTo(1.33, 2);
    expect(rSub.startPct).toBeCloseTo(8.39, 2);
    expect(rSub.status).toBe('ok');
  });

  it('busduct segment uses own R x 1.2 and X, ignoring vdTempC and parallel runs', () => {
    // busduct.ts:11-18: R_op = 0.05 * 1.2 = 0.060 Ω/km, X = 0.030 Ω/km, runs = 1 (parallel: 2 ignored).
    // 500 A, PF = 0.85 (sin = 0.5268), L = 60 m, U = 400 V, vdTempC = 90 (ignored):
    //   z = 0.060 * 0.85 + 0.030 * 0.5268 = 0.06680 Ω/km; mV/A/m = sqrt(3) * 0.06680 = 0.1157;
    //   VD = 0.1157 * 500 * 0.06 = 3.47 V; VD % = 3.47 / 400 * 100 = 0.87 %.
    const f = mkFeeder({
      id: 'BD1', loadKw: kw3(500, 0.85), powerFactor: 0.85, lengthM: 60, parallel: 2,
      busduct: { rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800 }
    });
    const r = vdRow(mkProject([f], undefined, { vdTempC: 90 }), f);
    expect(r.rOhmPerKm).toBeCloseTo(0.06, 2);
    expect(r.xOhmPerKm).toBeCloseTo(0.03, 2);
    expect(r.mvPerAm).toBeCloseTo(0.12, 2);
    expect(r.vdV).toBeCloseTo(3.47, 2);
    expect(r.vdPct).toBeCloseTo(0.87, 2);
  });

  it('suggestCable picks smallest larger size for copper, parallel runs, aluminium, and returns undefined when none fits', () => {
    // (a) Copper (unset temp -> 1.2), 100 A, 100 m, 400 V, PF = 1.0, limit = 2.5 %:
    //   25 mm² = 3.78 %, 35 mm² = 2.72 % (> 2.5 %), 50 mm² = 2.01 % (<= 2.5 %) -> 50 mm².
    const fCu = mkFeeder({ cableCsaMm2: 25, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100 });
    const sCu = suggestCable(mkProject([fCu], undefined, { vdLimitPct: 2.5 }), fCu)!;
    expect(sCu.csaMm2).toBe(50);
    expect(sCu.totalPct).toBeCloseTo(2.01, 2);

    // (b) Parallel runs preserved (parallel: 2): 100 A, 300 m, 400 V, PF = 1.0, limit = 4 %:
    //   2x35 mm² = 4.08 % (> 4 %), 2x50 mm² = 3.02 % (<= 4 %) -> 50 mm².
    const fPar = mkFeeder({ cableCsaMm2: 35, parallel: 2, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 300 });
    const sPar = suggestCable(mkProject([fPar], undefined, { vdLimitPct: 4 }), fPar)!;
    expect(sPar.csaMm2).toBe(50);
    expect(sPar.totalPct).toBeCloseTo(3.02, 2);

    // (c) Aluminium (cableDataByType: true, AL_R20 35 -> 0.868, 50 -> 0.641, alpha = 0.00403, 70 °C -> factor 1.2015):
    //   60 A, 70 m, 400 V, PF = 1.0, limit = 1.5 %: 35 mm² = 1.90 %, 50 mm² = 1.40 % -> 50 mm².
    const fAl = mkFeeder({ cableCsaMm2: 35, cableType: 'AL/XLPE/SWA/PVC', loadKw: kw3(60, 1), powerFactor: 1, lengthM: 70 });
    const sAl = suggestCable(mkProject([fAl], undefined, { vdTempC: 70, vdLimitPct: 1.5, cableDataByType: true }), fAl)!;
    expect(sAl.csaMm2).toBe(50);
    expect(sAl.totalPct).toBeCloseTo(1.4, 2);

    // (d) Nothing fits: 300 mm² at 100 A, 900 m gives 2.81 % > 2.0 % limit -> undefined.
    const fMax = mkFeeder({ cableCsaMm2: 300, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 900 });
    expect(suggestCable(mkProject([fMax], undefined, { vdLimitPct: 2 }), fMax)).toBeUndefined();
  });

  it('vdFormula prints k, base voltage, parallel runs and incomer phase basis', () => {
    // 3-phase parallel 2x50 mm² Cu (20 °C, R = 0.387), 100 A, 100 m, 400 V, PF = 1: VD = 3.35 V = 0.84 % of 400 V.
    const f3 = mkFeeder({ cableCsaMm2: 50, parallel: 2, loadKw: kw3(100, 1), powerFactor: 1, lengthM: 100 });
    const p3 = mkProject([f3], undefined, { vdTempC: 20 });
    const txt3 = vdFormula(p3, vdRow(p3, f3));
    expect(txt3).toContain('√3 × I × L × (R cosφ + X sinφ) ÷ 2 runs');
    expect(txt3).toContain('3.35 V');
    expect(txt3).toContain('0.84 % of 400 V');

    // 1-phase 2.5 mm² Cu (20 °C, R = 7.41), 10 A, 20 m, 400 V (U0 = 231 V), PF = 1: VD = 2.96 V = 1.28 % of 231 V.
    const f1 = mkFeeder({ cores: 2, cableCsaMm2: 2.5, loadKw: kw1(10, 1), powerFactor: 1, lengthM: 20 });
    const p1 = mkProject([f1], undefined, { vdTempC: 20 });
    const txt1 = vdFormula(p1, vdRow(p1, f1));
    expect(txt1).toContain('ΔV = 2 × I × L');
    expect(txt1).toContain('2.96 V');
    expect(txt1).toContain('1.28 % of 231 V');

    // Incomer prints downstream P/Q phase basis.
    const boards: Board[] = [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'SUB', name: 'SUB', upstreamId: 'MDB' }];
    const inc = mkFeeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'SUB', loadKw: 0, cableCsaMm2: 35, lengthM: 40 });
    const load = mkFeeder({ id: 'L', boardId: 'SUB', loadKw: 30, powerFactor: 0.85, cableCsaMm2: 16, lengthM: 20 });
    const pInc = mkProject([inc, load], boards, { vdTempC: 20 });
    expect(vdFormula(pInc, vdRow(pInc, inc))).toContain('Incomer, from the downstream P and Q: drop on phase');
  });

  it('handles missing boards, circular boards, missing cable sizes, and guarded negative/NaN inputs', () => {
    // Missing source board falls back to { id, name } and project voltage with upstreamPct = 0.
    const fGhost = mkFeeder({ boardId: 'GHOST', cableCsaMm2: 10, loadKw: kw3(50, 1), powerFactor: 1, lengthM: 50 });
    const pGhost = mkProject([fGhost], undefined, { vdTempC: 20 });
    const rGhost = vdRow(pGhost, fGhost);
    expect(rGhost.from).toEqual({ id: 'GHOST', name: 'GHOST' });
    expect(rGhost.upstreamPct).toBeCloseTo(0, 2);
    expect(vdPath(pGhost, fGhost)).toHaveLength(1);

    // Missing target board on incomer gives zero downstream demand.
    const fNoTarget = mkFeeder({ feedsBoardId: 'MISSING', loadKw: 0 });
    const rNoTarget = vdRow(mkProject([fNoTarget]), fNoTarget);
    expect(rNoTarget.toBoard).toBeUndefined();
    expect(rNoTarget.ib).toBeCloseTo(0, 2);
    expect(rNoTarget.vdPct).toBeCloseTo(0, 2);

    // Circular board chain terminates cleanly without infinite recursion.
    const loopBoards: Board[] = [{ id: 'A', name: 'A', upstreamId: 'B' }, { id: 'B', name: 'B', upstreamId: 'A' }];
    const incAB = mkFeeder({ id: 'AB', boardId: 'A', feedsBoardId: 'B', loadKw: 0 });
    const incBA = mkFeeder({ id: 'BA', boardId: 'B', feedsBoardId: 'A', loadKw: 0 });
    expect(vdPath(mkProject([incAB, incBA], loopBoards), incAB).length).toBeLessThanOrEqual(3);

    // Missing cable size throws (standard behaviour from getCable in cableTable.ts:272).
    const fMissing = mkFeeder({ cableCsaMm2: 999 });
    expect(() => vdRow(mkProject([fMissing]), fMissing)).toThrow('No cable data for 999 mm²');
    const fAlSmall = mkFeeder({ cableCsaMm2: 10, cableType: 'AL/XLPE/SWA/PVC' });
    expect(() => vdRow(mkProject([fAlSmall], undefined, { cableDataByType: true }), fAlSmall)).toThrow('No cable data for 10 mm²');

    // Negative or NaN cable length, NaN load/PF/voltage, and zero PF/voltage give non-finite drop and status = 'bad'.
    for (const [fOver, pOver] of [
      [{ lengthM: -10 }, {}],
      [{ lengthM: NaN }, {}],
      [{ loadKw: NaN }, {}],
      [{ powerFactor: NaN }, {}],
      [{ powerFactor: 0 }, {}],
      [{}, { voltageV: 0 }],
      [{}, { voltageV: NaN }]
    ] as [Partial<Feeder>, Partial<Project>][]) {
      const f = mkFeeder(fOver);
      const p = mkProject([f], undefined, pOver);
      const r = vdRow(p, f);
      expect(Number.isFinite(r.vdPct)).toBe(false);
      expect(r.status).toBe('bad');
      expect(suggestCable(p, f)).toBeUndefined();
    }
  });

  // Fixed regressions from docs/notes/Future development/VD suspected bugs - 2026-12-10.md
  it('suggestCable and suggestCableSizes require motor starting drop <= 10 %', () => {
    // 30 kW DOL motor (6x), 415 V 3-ph, PF 0.85, 70 m, 10 mm² Cu, default 1.2x, limit 4 %:
    //   Ib = 49.10 A; 16 mm² -> run 1.75 %, start 10.48 % (> 10 %, still bad);
    //   25 mm² -> run 1.13 %, start 6.77 % (<= 10 %, ok).
    const m10 = mkFeeder({ id: 'M1', loadKw: 30, powerFactor: 0.85, lengthM: 70, cableCsaMm2: 10, loadType: 'motor', starter: 'DOL' });
    const p10 = mkProject([m10], undefined, { voltageV: 415, vdLimitPct: 4 });
    const r16 = vdRow(p10, { ...m10, cableCsaMm2: 16 });
    expect(r16.totalPct).toBeCloseTo(1.75, 2);
    expect(r16.startPct).toBeCloseTo(10.48, 2);
    expect(r16.status).toBe('bad');

    const s = suggestCable(p10, m10)!;
    expect(s.csaMm2).toBe(25);
    expect(s.totalPct).toBeCloseTo(1.13, 2);
    const r25 = vdRow(p10, { ...m10, cableCsaMm2: 25 });
    expect(r25.startPct).toBeCloseTo(6.77, 2);
    expect(r25.status).toBe('ok');

    // suggestCableSizes upsizes a 16 mm² motor that passes running drop (1.75 %) but fails starting drop (10.48 %).
    const m16 = { ...m10, cableCsaMm2: 16 };
    const res = suggestCableSizes(mkProject([m16], undefined, { voltageV: 415, vdLimitPct: 4 }));
    expect(res.changed).toHaveLength(1);
    expect(res.changed[0].toMm2).toBe(25);
    expect(res.changed[0].totalPct).toBeCloseTo(1.13, 2);
  });

  it('vdRow rejects negative or non-finite lengthM on busduct with NaN and status bad', () => {
    for (const badLen of [-20, NaN, Infinity]) {
      const f = mkFeeder({
        id: 'BD', loadKw: kw3(500, 0.85), powerFactor: 0.85, lengthM: badLen,
        busduct: { rMohmPerM: 0.05, xMohmPerM: 0.03, ratingA: 800 }
      });
      const r = vdRow(mkProject([f]), f);
      expect(Number.isNaN(r.vdV)).toBe(true);
      expect(Number.isNaN(r.vdPct)).toBe(true);
      expect(Number.isNaN(r.totalPct)).toBe(true);
      expect(r.status).toBe('bad');
    }
  });

  it('vdRow treats finite negative loadKw as 0 (no current, +0 % drop, status ok)', () => {
    const f = mkFeeder({ loadKw: -50, cableCsaMm2: 50, lengthM: 50, powerFactor: 0.85 });
    const r = vdRow(mkProject([f]), f);
    expect(Object.is(r.loadKw, 0)).toBe(true);
    expect(Object.is(r.ib, 0)).toBe(true);
    expect(Object.is(r.vdV, 0)).toBe(true);
    expect(Object.is(r.vdPct, 0)).toBe(true);
    expect(Object.is(r.totalPct, 0)).toBe(true);
    expect(r.status).toBe('ok');
  });

  it('vdRow rejects invalid powerFactor (-0.8, 1.5, Infinity) with NaN and status bad', () => {
    for (const pf of [-0.8, 1.5, Infinity]) {
      const f = mkFeeder({ loadKw: 50, cableCsaMm2: 240, lengthM: 100, powerFactor: pf });
      const p = mkProject([f]);
      const r = vdRow(p, f);
      expect(Number.isNaN(r.ib)).toBe(true);
      expect(Number.isNaN(r.vdPct)).toBe(true);
      expect(Number.isNaN(r.totalPct)).toBe(true);
      expect(r.status).toBe('bad');
      expect(suggestCable(p, f)).toBeUndefined();
    }
  });

  it('vdRow rejects negative or non-finite project.voltageV (-400, -Infinity, Infinity) with NaN and status bad', () => {
    const boards: Board[] = [{ id: 'MDB', name: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'SUB', name: 'SUB', upstreamId: 'MDB' }];
    for (const v of [-400, -Infinity, Infinity]) {
      const f = mkFeeder({ loadKw: 50, cableCsaMm2: 50, lengthM: 50 });
      const p = mkProject([f], undefined, { voltageV: v });
      const r = vdRow(p, f);
      expect(Number.isNaN(r.ib)).toBe(true);
      expect(Number.isNaN(r.vdPct)).toBe(true);
      expect(Number.isNaN(r.totalPct)).toBe(true);
      expect(r.status).toBe('bad');
      expect(suggestCable(p, f)).toBeUndefined();

      const inc = mkFeeder({ id: 'INC', boardId: 'MDB', feedsBoardId: 'SUB', loadKw: 0, cableCsaMm2: 50, lengthM: 50 });
      const sub = mkFeeder({ id: 'L', boardId: 'SUB', loadKw: 50, cableCsaMm2: 50, lengthM: 20 });
      const rInc = vdRow(mkProject([inc, sub], boards, { voltageV: v }), inc);
      expect(Number.isNaN(rInc.ib)).toBe(true);
      expect(Number.isNaN(rInc.vdPct)).toBe(true);
      expect(rInc.status).toBe('bad');
    }
  });

  it('vdCandidates excludes generation circuits (PV / battery / wind)', () => {
    const ids = vdCandidates(sampleProject).map((f) => f.id);
    expect(ids).not.toContain('DB-PV');
  });

  it('conductorText describes busducts and in-line transformers rather than dummy cable CSA', () => {
    const p = islandSample('A');
    const w0 = p.feeders.find((f) => f.id === 'W0')!;
    const tu1 = p.feeders.find((f) => f.id === 'TU1')!;
    const t1 = p.feeders.find((f) => f.id === 'T1')!;
    expect(conductorText(w0)).toBe('Busduct 5000 A');
    expect(conductorText(tu1)).toBe('Tx 3150 kVA, 6% Z');
    expect(conductorText(t1)).toBe('Tx 1000 kVA, 6% Z');
    expect(conductorText({ ...t1, lengthM: 50, cableCsaMm2: 95, cores: 4 })).toBe('Tx 1000 kVA, 6% Z + 4C × 95 mm²');
  });

  it('vdRow and evaluateFeeder include inlineTxDropPct on in-line transformer rows so downstream upstreamPct matches', () => {
    const p = islandSample('A');
    for (const id of ['TU1', 'T1']) {
      const f = p.feeders.find((x) => x.id === id)!;
      const r = vdRow(p, f);
      const e = evaluateFeeder(p, f);
      const txPct = inlineTxDropPct(p, f);
      expect(txPct).toBeGreaterThan(0);
      expect(r.vdPct).toBeCloseTo(txPct, 9);
      expect(e.vdPct).toBeCloseTo(txPct, 9);
      expect(r.totalPct).toBeCloseTo(upstreamVoltageDropPct(p, f.feedsBoardId!), 9);
      expect(e.vdTotalPct).toBeCloseTo(upstreamVoltageDropPct(p, f.feedsBoardId!), 9);
      expect(r.vdV).toBeGreaterThan(0);
    }
  });
});
