import { describe, expect, it } from 'vitest';
import type { Feeder, GridSource, MvSource, Project } from '../types';
import { mvSourceChecks } from './mvChecks';

function feeder(id: string, boardId: string, loadKw: number, powerFactor = 0.8, extra: Partial<Feeder> = {}): Feeder {
  return {
    id,
    boardId,
    name: id,
    loadKw,
    demandFactor: 1,
    powerFactor,
    lengthM: 25,
    cableCsaMm2: 240,
    cores: 4,
    breakerRatingA: 400,
    breakerIcuKa: 50,
    ...extra
  };
}

const DG: MvSource = { id: 'DG-1', name: 'Sync Panel', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 };
const PV: MvSource = { id: 'PV-1', name: 'Solar PV', kind: 'pv', kva: 5000 };
const BESS: MvSource = { id: 'BESS-1', name: 'BESS', kind: 'battery', kva: 2000 };

/** Hand-worked 11 kV project:
 * - MDB-1: 1,600 kW @ 0.8 PF = 2,000 kVA (plus a 200 kW LV generation feeder excluded from demand)
 * - MDB-2: 1,000 kW @ 0.8 PF = 1,250 kVA
 * - Total MV bus demand = 2,600 kW + j1,950 kvar = 3,250 kVA exactly.
 * - Default MV sources: gensets 3 × 2,000 kVA N+1 (firm 4,000), PV 5,000 kVA, BESS 2,000 kVA. */
function makeProject(mvSources: MvSource[] = [DG, PV, BESS], gridPatch: Partial<GridSource> = {}, extra: Partial<Project> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: '11 kV Grid', kv: 11, faultMva: 250, ...gridPatch };
  return {
    id: 'mv-checks-test',
    schemaVersion: 1,
    name: 'MV Checks Test',
    purpose: 'shortCircuit',
    voltageV: 400,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
    motorContribution: false,
    gridSources: [grid],
    rmus: [{ name: 'RMU-1', config: 'RRTT', sourceId: grid.id }],
    boards: [
      { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 2500, sourceImpedancePct: 6, sourcePrimaryKv: 11 },
      { id: 'MDB-2', name: 'MDB-2', kind: 'MDB', rmu: 'RMU-1', sourceKva: 2000, sourceImpedancePct: 6, sourcePrimaryKv: 11 }
    ],
    feeders: [
      feeder('F-1', 'MDB-1', 1600, 0.8),
      feeder('F-PV-LV', 'MDB-1', 200, 1, { generation: true }),
      feeder('F-2', 'MDB-2', 1000, 0.8)
    ],
    mvSources,
    updatedAt: '2026-12-17T00:00:00.000Z',
    ...extra
  };
}

const byLabel = (checks: { label: string; status: string; text: string }[], label: string) =>
  checks.find((c) => c.label === label);

describe('mvSourceChecks', () => {
  it('returns empty array when no MV sources exist', () => {
    expect(mvSourceChecks(makeProject([]))).toEqual([]);
  });

  it('grid on, all on: N−1 ok (6,000 vs 3,250), generation share 215.4 %, reverse power warn (9,750 kVA export)', () => {
    const [res] = mvSourceChecks(makeProject());
    expect(res.gridId).toBe('GRID-1');
    expect(res.gridName).toBe('11 kV Grid');
    expect(res.demandKva).toBeCloseTo(3250, 6);

    const n1 = byLabel(res.checks, 'N−1 capacity')!;
    expect(n1.status).toBe('ok');
    expect(n1.text).toBe('Firm 6,000 kVA (largest set out) against 3,250 kVA demand');

    const share = byLabel(res.checks, 'Generation share')!;
    expect(share.status).toBe('info');
    expect(share.text).toContain('7,000 kVA');
    expect(share.text).toContain('215.4 %');

    const rev = byLabel(res.checks, 'Reverse power')!;
    expect(rev.status).toBe('warn');
    expect(rev.text).toBe('Generation exceeds demand by 9,750 kVA: export to the grid; check the export limit');

    expect(byLabel(res.checks, 'Island')).toBeUndefined();
  });

  it('grid on with generation below demand: N−1 bad and reverse power ok', () => {
    const [res] = mvSourceChecks(makeProject([BESS]));
    expect(byLabel(res.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'bad',
      text: 'Firm 2,000 kVA against 3,250 kVA demand'
    });
    expect(byLabel(res.checks, 'Generation share')!.text).toContain('61.5 %');
    expect(byLabel(res.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'ok',
      text: 'No reverse power at the demand'
    });
  });

  it('grid off with gensets: island ok, N−1 ok (4,000 vs 3,250), reverse power warns curtailment', () => {
    const [res] = mvSourceChecks(makeProject([DG], { off: true }));
    expect(byLabel(res.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'ok',
      text: 'Firm 4,000 kVA (largest set out) against 3,250 kVA demand'
    });
    expect(byLabel(res.checks, 'Generation share')!.text).toContain('0.0 %');
    expect(byLabel(res.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'warn',
      text: 'Island generation exceeds demand by 2,750 kVA: sources must curtail'
    });
    expect(byLabel(res.checks, 'Island')).toEqual({
      label: 'Island',
      status: 'ok',
      text: 'Island held by Sync Panel'
    });
  });

  it('grid off with PV only (not grid-forming): island bad, N−1 info', () => {
    const [res] = mvSourceChecks(makeProject([PV], { off: true }));
    expect(byLabel(res.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'info',
      text: 'No island capacity: the grid supplies all demand'
    });
    expect(byLabel(res.checks, 'Generation share')!.text).toContain('153.8 %');
    expect(byLabel(res.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'ok',
      text: 'No reverse power at the demand'
    });
    expect(byLabel(res.checks, 'Island')).toEqual({
      label: 'Island',
      status: 'bad',
      text: 'Island not formed: no genset, battery or grid-forming PV/wind in service'
    });
  });

  it('section B source with coupler open is excluded from firm capacity', () => {
    const dgOnB: MvSource = { ...DG, section: 'B' };
    const open = mvSourceChecks(makeProject([dgOnB, BESS], { couplerOpen: true }))[0];
    expect(byLabel(open.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'bad',
      text: 'Firm 2,000 kVA against 3,250 kVA demand'
    });
    expect(byLabel(open.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'ok',
      text: 'No reverse power at the demand'
    });

    const closed = mvSourceChecks(makeProject([dgOnB, BESS], { couplerOpen: false }))[0];
    expect(byLabel(closed.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'ok',
      text: 'Firm 6,000 kVA (largest set out) against 3,250 kVA demand'
    });
  });

  it('scopes entries and board demand to each grid source with MV sources and ignores LV-supplied boards', () => {
    const g1: GridSource = { id: 'GRID-1', name: 'Grid A', kv: 11, faultMva: 250 };
    const g2: GridSource = { id: 'GRID-2', name: 'Grid B', kv: 11, faultMva: 250 };
    const p = makeProject([DG], {}, {
      gridSources: [g1, g2],
      rmus: [
        { name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1' },
        { name: 'RMU-2', config: 'RRT', sourceId: 'GRID-2' }
      ],
      boards: [
        { id: 'MDB-1', name: 'MDB-1', kind: 'MDB', rmu: 'RMU-1', sourceKva: 2500, sourceImpedancePct: 6 },
        { id: 'MDB-2', name: 'MDB-2', kind: 'MDB', rmu: 'RMU-2', sourceKva: 2000, sourceImpedancePct: 6 },
        { id: 'LV-1', name: 'LV-1', kind: 'MDB', supply: { kind: 'utility', ratingA: 400 } }
      ],
      feeders: [
        feeder('F-1', 'MDB-1', 1600, 0.8),
        feeder('F-2', 'MDB-2', 1000, 0.8),
        feeder('F-3', 'LV-1', 400, 0.8)
      ]
    });
    const list = mvSourceChecks(p);
    expect(list).toHaveLength(1);
    expect(list[0].gridId).toBe('GRID-1');
    expect(list[0].demandKva).toBeCloseTo(2000, 6);
  });
});
