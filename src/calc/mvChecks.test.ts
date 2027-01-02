import { describe, expect, it } from 'vitest';
import type { Feeder, GridSource, MvSource, Project } from '../types';
import { mvBusCases, mvSourceChecks, mvSwitchgearCases, mvSwitchgearCheck, rmuBusFault, rmuChecks } from './mvChecks';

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

  it('grid off with gensets: island ok, N−1 ok (4,000 vs 3,250), reverse power warns curtailment, no share row', () => {
    const [res] = mvSourceChecks(makeProject([DG], { off: true }));
    expect(byLabel(res.checks, 'N−1 capacity')).toEqual({
      label: 'N−1 capacity',
      status: 'ok',
      text: 'Firm 4,000 kVA (largest set out) against 3,250 kVA demand'
    });
    expect(byLabel(res.checks, 'Generation share')).toBeUndefined();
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

  it('grid off with PV only (not grid-forming): island bad, N−1 omitted', () => {
    const [res] = mvSourceChecks(makeProject([PV], { off: true }));
    expect(byLabel(res.checks, 'N−1 capacity')).toBeUndefined();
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

  it('genset-only project omits generation share, battery hours, step-up and switchgear rows, and checks genset min load', () => {
    const [res] = mvSourceChecks(makeProject([DG]));
    const labels = res.checks.map((c) => c.label);
    expect(labels).toEqual(['N−1 capacity', 'Reverse power', 'Genset minimum load']);
    expect(byLabel(res.checks, 'Genset minimum load')).toEqual({
      label: 'Genset minimum load',
      status: 'ok',
      text: 'Gensets at 81.2 % load in an island (minimum 30 %)'
    });
  });

  it('fails the genset check when the island load is above the running sets', () => {
    const [res] = mvSourceChecks(makeProject([{ ...DG, kva: 1000 }]));
    expect(byLabel(res.checks, 'Genset minimum load')).toEqual({
      label: 'Genset minimum load',
      status: 'bad',
      text: 'Gensets at 162.5 % load in an island: overloaded, shed load or add sets'
    });
  });

  it('mixed project shows generation share, min load warn, step-up pass/fail and battery hours', () => {
    const pvStepOk: MvSource = { ...PV, stepUp: { kva: 5000, zPct: 6, lvKv: 0.69 } };
    const bessStepOver: MvSource = { ...BESS, kwh: 4000, stepUp: { kva: 1600, zPct: 6, lvKv: 0.4 } };
    const [res] = mvSourceChecks(makeProject([DG, pvStepOk, bessStepOver]));

    expect(byLabel(res.checks, 'Generation share')!.text).toContain('215.4 %');
    expect(byLabel(res.checks, 'Genset minimum load')).toEqual({
      label: 'Genset minimum load',
      status: 'warn',
      text: 'Gensets at 0.0 % load in an island (minimum 30 %): PV / wind / BESS must curtail'
    });
    expect(byLabel(res.checks, 'Step-up Solar PV')).toEqual({
      label: 'Step-up Solar PV',
      status: 'ok',
      text: '5,000 kVA on 5,000 kVA transformer (100.0 %)'
    });
    expect(byLabel(res.checks, 'Step-up BESS')).toEqual({
      label: 'Step-up BESS',
      status: 'bad',
      text: '2,000 kVA on 1,600 kVA transformer (125.0 %)'
    });
    expect(byLabel(res.checks, 'Battery hours BESS')).toEqual({
      label: 'Battery hours BESS',
      status: 'info',
      text: '2.0 h at full output (4,000 kWh ÷ 2,000 kW)'
    });
  });

  it('export limit checks export against agreed limit (ok when ≤ limit, bad when above)', () => {
    const pass = mvSourceChecks(makeProject([DG, PV, BESS], { exportLimitKva: 10000 }))[0];
    expect(byLabel(pass.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'ok',
      text: 'Export 9,750 kVA against 10,000 kVA limit'
    });

    const fail = mvSourceChecks(makeProject([DG, PV, BESS], { exportLimitKva: 5000 }))[0];
    expect(byLabel(fail.checks, 'Reverse power')).toEqual({
      label: 'Reverse power',
      status: 'bad',
      text: 'Export 9,750 kVA against 5,000 kVA limit'
    });
  });

  it('genset custom minLoadPct triggers warn when load drops below it', () => {
    const highMinDg: MvSource = { ...DG, minLoadPct: 90 };
    const [res] = mvSourceChecks(makeProject([highMinDg]));
    expect(byLabel(res.checks, 'Genset minimum load')).toEqual({
      label: 'Genset minimum load',
      status: 'warn',
      text: 'Gensets at 81.2 % load in an island (minimum 90 %)'
    });
  });

  it('mvBusCases returns normal, island and bus B cases without mutating input; mvSwitchgearCheck passes and fails', () => {
    const dgOnB: MvSource = { ...DG, section: 'B' };
    const proj = makeProject([BESS, dgOnB], { mvSwbKa: 10, mvSwbS: 1 });
    const grid = proj.gridSources![0];
    const cases = mvBusCases(proj, grid);
    // Input project must not be mutated
    expect(proj.gridSources![0].off).toBeUndefined();
    expect(proj.gridSources![0].couplerOpen).toBeUndefined();

    expect(cases.map((c) => c.bus)).toEqual(['A + B', 'A + B', 'B']);
    expect(cases[0].caseLabel).toContain('Normal');
    expect(cases[1].caseLabel).toContain('Island');
    expect(cases[2].caseLabel).toContain('Coupler open');
    expect(cases.every((c) => c.ikMaxKa > 0 && (c.peakKa ?? 0) > c.ikMaxKa)).toBe(true);

    // 10 kA rating fails against ~17 kA fault at 11 kV (250 MVA grid + DG + BESS)
    const swgFail = mvSwitchgearCheck(proj, grid)!;
    expect(swgFail.status).toBe('bad');
    expect(swgFail.ikOk).toBe(false);
    const [resFail] = mvSourceChecks(proj);
    expect(byLabel(resFail.checks, 'MV switchgear')!.status).toBe('bad');

    // 25 kA rating passes both Ik″ and default peak (62.5 kA)
    const projOk = makeProject([BESS, dgOnB], { mvSwbKa: 25, mvSwbS: 3 });
    const swgOk = mvSwitchgearCheck(projOk, projOk.gridSources![0])!;
    expect(swgOk.status).toBe('ok');
    expect(swgOk.durationS).toBe(3);
    expect(swgOk.ratedPeakKa).toBe(62.5);

    // Peak withstand fail even when Ik″ passes
    const projPeakFail = makeProject([BESS, dgOnB], { mvSwbKa: 25, mvSwbPeakKa: 20 });
    const swgPeakFail = mvSwitchgearCheck(projPeakFail, projPeakFail.gridSources![0])!;
    expect(swgPeakFail.ikOk).toBe(true);
    expect(swgPeakFail.peakOk).toBe(false);
    expect(swgPeakFail.status).toBe('bad');
  });

  it('checks the switchboard with the coupler closed while it is open', () => {
    const list: MvSource[] = [{ ...DG, id: 'GA', kva: 10000, section: 'A' }, { ...DG, id: 'GB', kva: 10000, section: 'B' }];
    const at = (couplerOpen: boolean, sources = list) => {
      const p = makeProject(sources, { faultMva: undefined, faultKa: 20, mvSwbKa: 35, couplerOpen });
      return { p, g: p.gridSources![0], swg: mvSwitchgearCheck(p, p.gridSources![0])! };
    };
    const open = at(true), closed = at(false);
    expect(Math.max(...mvBusCases(open.p, open.g).map((c) => c.ikMaxKa))).toBeLessThan(35); // as drawn it would pass
    expect(open.swg.worstIkKa).toBeCloseTo(closed.swg.worstIkKa, 9);
    expect(open.swg.worstPeakKa).toBeCloseTo(closed.swg.worstPeakKa!, 9);
    expect(open.swg.status).toBe('bad');
    expect(byLabel(mvSourceChecks(open.p)[0].checks, 'MV switchgear')!.status).toBe('bad');
    // The case that fails is in the list, so the report shows it.
    const bad = mvSwitchgearCases(open.p, open.g).filter((c) => open.swg.caseStatus(c) === 'bad');
    expect(bad.map((c) => [c.bus, c.caseLabel])).toEqual([['A + B', 'Coupler closed, grid on']]);
    // Nothing is added with the coupler closed, or with no source running on section B.
    expect(mvSwitchgearCases(closed.p, closed.g)).toEqual(mvBusCases(closed.p, closed.g));
    const offB = at(true, [list[0], { ...list[1], off: true }]);
    expect(mvSwitchgearCases(offB.p, offB.g)).toEqual(mvBusCases(offB.p, offB.g));
  });
});

describe('MV busbar before any transformer board is on it', () => {
  // 250 MVA at 11 kV = 13.12 kA; three 2,000 kVA sets of 15 % on the bus = 40 MVA = 2.10 kA, 2.31 kA with c = 1.1.
  const bare = (grid: Partial<GridSource> = {}) => makeProject([DG], { mvSwbKa: 10, mvSwbS: 1, ...grid }, { boards: [], feeders: [], rmus: [] });

  it('counts the grid with the generators, so an underrated switchboard fails', () => {
    const p = bare(), g = p.gridSources![0];
    const [normal, island] = mvBusCases(p, g);
    expect(normal.caseLabel).toBe('Normal (grid on)');
    expect(normal.ikMaxKa).toBeGreaterThan(15);
    expect(normal.ikMaxKa).toBeLessThan(15.5);
    expect(island.caseLabel).toBe('Island (grid off)');
    expect(island.ikMaxKa).toBeGreaterThan(2.1);
    expect(island.ikMaxKa).toBeLessThan(2.4);
    const swg = mvSwitchgearCheck(p, g)!;
    expect(swg.status).toBe('bad');
    expect(swg.worstIkKa).toBeCloseTo(normal.ikMaxKa, 9);
  });

  it('leaves out a grid that is off', () => {
    const p = bare({ off: true });
    const cases = mvBusCases(p, p.gridSources![0]);
    expect(cases.map((c) => c.caseLabel)).toEqual(['Island (grid off)']);
    expect(cases[0].ikMaxKa).toBeLessThan(2.4);
  });
});

describe('RMU short-time rating against every source on the MV side', () => {
  /** Four 2,500 kVA sets on an 11 kV bus with a 20 kA grid; the RMU rated `ikKa` for 1 s. */
  const GENS: MvSource = { id: 'DG-1', name: 'Gensets', kind: 'generator', kva: 2500, units: 4, xdPct: 15 };
  const site = (ikKa: number, mvSources: MvSource[], gridPatch: Partial<GridSource> = {}) => makeProject(mvSources, { faultMva: undefined, faultKa: 20, ...gridPatch }, {
    rmus: [{ name: 'RMU-1', config: 'RRTT', sourceId: 'GRID-1', ikKa, ikDurationS: 1 }]
  });
  const rating = (p: Project) => { const r = rmuChecks(p)[0]; return { ka: r.faultKa, ...byLabel(r.checks, 'Short-time rating')! }; };

  it('counts generators in parallel with the grid, as the MV switchgear check does', () => {
    const p = site(20, [GENS]), r = rating(p);
    expect(r.ka).toBeCloseTo(23.8, 1);
    expect(r.ka).toBeCloseTo(mvSwitchgearCheck({ ...p, gridSources: [{ ...p.gridSources![0], mvSwbKa: 20 }] }, { ...p.gridSources![0], mvSwbKa: 20 })!.worstIkKa, 9);
    expect(r.status).toBe('bad');
    expect(r.text).toBe('20 kA 1 s against 23.8 kA from 11 kV Grid and Gensets');
    expect(rating(site(25, [GENS])).status).toBe('ok');
  });

  it('adds inverter sources and names a longer list by its count', () => {
    const r = rating(site(25, [GENS, PV, BESS]));
    expect(r.ka).toBeGreaterThan(rating(site(25, [GENS])).ka!);
    expect(r.text).toContain('from 11 kV Grid and 3 more MV sources');
  });

  it('stays on the grid level with no MV source, or with the sources switched off', () => {
    for (const list of [[], [{ ...GENS, off: true }]]) {
      const r = rating(site(20, list));
      expect(r.ka).toBeCloseTo(20, 9);
      expect(r.status).toBe('ok');
      expect(r.text).toBe('20 kA 1 s against 20 kA from 11 kV Grid');
    }
  });

  it('never drops below the grid level while the grid is out in this running case', () => {
    expect(rating(site(20, [GENS], { off: true })).ka).toBeCloseTo(20, 9);
  });

  it('counts bus section B while the coupler is open, as with it closed', () => {
    const onB = { ...GENS, section: 'B' as const };
    const open = rating(site(20, [onB], { couplerOpen: true })), closed = rating(site(20, [onB]));
    expect(open.ka).toBeCloseTo(23.8, 1);
    expect(open.status).toBe('bad');
    expect(open).toEqual(closed);
    expect(rating(site(25, [onB], { couplerOpen: true })).status).toBe('ok');
    expect(rating(site(20, [{ ...onB, off: true }], { couplerOpen: true })).ka).toBeCloseTo(20, 9);
  });

  it('checks nothing while the grid level is not entered, and an island on its own sources', () => {
    const open = site(20, [GENS], { faultKa: undefined });
    expect(rmuBusFault(open, open.gridSources![0])).toBeUndefined();
    const island = site(20, [GENS], { faultKa: undefined, off: true });
    const f = rmuBusFault(island, island.gridSources![0])!;
    expect(f.from).toBe('Gensets');
    expect(f.ka).toBeCloseTo(3.8, 1);
  });
});
