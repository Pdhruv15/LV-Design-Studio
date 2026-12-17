import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { applyTransformer, defaultTxBoards, sizeGeneratorByBoards, sizeTransformers, TXGEN_DEFAULTS, typicalImpedancePct } from './txGen';
import { buildSection, scopeOf } from '../docs/studyReport';
import type { Project } from '../types';
import { newInlineTx } from './scFromSld';
import { addTransformerRow } from '../docs/txSummary';

const plan = TXGEN_DEFAULTS;
const twoMdbs: Project = {
  ...sampleProject,
  boards: [...sampleProject.boards, { id: 'MDB-2', name: 'Second MDB', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 4, ratedCurrentA: 800 }],
  feeders: [...sampleProject.feeders, { id: 'MDB-2-L1', boardId: 'MDB-2', name: 'Chiller', loadKw: 700, demandFactor: 1, powerFactor: 0.85, lengthM: 30, cableCsaMm2: 240, cores: 4, breakerRatingA: 1250, breakerIcuKa: 36, loadType: 'hvac' }]
};

describe('transformer per main board', () => {
  it('one row per MDB with size, current, breaker, fault level; only the ticked ones', () => {
    const rows = sizeTransformers(twoMdbs, plan);
    expect(rows.map((r) => r.board.id)).toEqual(['MDB-1', 'MDB-2']);
    const r1 = rows[0];
    expect(r1.recommendedKva).toBe(1000); // DEWA list
    expect(r1.checks!.acbA).toBe(1600);
    expect(r1.checks!.faultKa).toBeGreaterThan(20);
    expect(r1.breakdown.map((b) => b.id)).toContain('SMDB-GF');
    const r2 = rows[1];
    expect(r2.recommendedKva).toBe(1500);
    expect(r2.adequate).toBe(false); // 500 kVA installed
    expect(sizeTransformers(twoMdbs, { ...plan, txBoards: ['MDB-2'] }).map((r) => r.board.id)).toEqual(['MDB-2']);
    // IEC list gives the next IEC size instead.
    expect(sizeTransformers(twoMdbs, { ...plan, sizeList: 'iec' })[0].recommendedKva).toBe(800);
    expect([typicalImpedancePct(500), typicalImpedancePct(1000), typicalImpedancePct(1500)]).toEqual([4, 5, 6]);
    // Above 2,500 kVA the next band: 3,150 kVA is 7 %, not 6 %.
    expect([typicalImpedancePct(2500), typicalImpedancePct(3150), typicalImpedancePct(8000)]).toEqual([6, 7, 8]);
  });

  it('PF correction lowers the demand; too big for one transformer is split', () => {
    const withPfc = sizeTransformers(sampleProject, plan)[0];
    const without = sizeTransformers(sampleProject, { ...plan, includePfc: false })[0];
    expect(withPfc.pfcKvar).toBeGreaterThan(0);
    expect(withPfc.demandKva).toBeLessThan(without.demandKva);
    const huge: Project = { ...twoMdbs, feeders: twoMdbs.feeders.map((f) => (f.id === 'MDB-2-L1' ? { ...f, loadKw: 2500 } : f)) };
    const r = sizeTransformers(huge, plan).find((x) => x.board.id === 'MDB-2')!;
    expect(r.split).toBe(3);
    expect(r.recommendedKva).toBe(1500);
  });

  it('bus coupler outage: the other transformer carries both', () => {
    const tied: Project = { ...twoMdbs, ties: [{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 1600 }] };
    const r = sizeTransformers(tied, plan)[0];
    expect(r.outage!.with).toBe('MDB-2');
    expect(r.outage!.kva).toBeGreaterThan(r.demandKva);
    expect(r.outage!.ok).toBe(false); // 1000 kVA can't carry both
  });

  it('apply to SLD sets kVA, typical impedance and a busbar up to the ACB', () => {
    const r = sizeTransformers(twoMdbs, plan)[1];
    const b = applyTransformer(twoMdbs, r).boards.find((x) => x.id === 'MDB-2')!;
    expect([b.sourceKva, b.sourceImpedancePct, b.ratedCurrentA]).toEqual([1500, 6, 2500]);
  });

  it('counts switched APFC kvar rather than installed bank kvar', () => {
    const single = (loadKw: number): Project => ({
      ...sampleProject,
      voltageV: 400,
      studySettings: { ...sampleProject.studySettings, pfTarget: 0.95 },
      boards: [{ id: 'MDB-1', name: 'MDB-1', kind: 'MDB', sourceKva: 500, sourceImpedancePct: 4, ratedCurrentA: 800 }],
      feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 36 }],
      ties: undefined, pfc: undefined, busRisers: undefined
    });
    // 10 kW at PF 0.80 (7.50 kvar), 25 kvar step: planPfc installs 25 kvar but switches 0 (1 step would go leading).
    const small = sizeTransformers(single(10), { ...plan, includePfc: true })[0];
    expect(small.pfcKvar).toBe(0);
    expect(small.demandKvar).toBeCloseTo(7.5, 2);
    expect(small.demandKva).toBeCloseTo(12.5, 2);
    expect(small.pf).toBeCloseTo(0.8, 2);

    // 100 kW at PF 0.80 (75 kvar), need 42.13 kvar -> 50 kvar bank (2 x 25), both steps switch: Q = 25.00, PF = 0.97.
    const normal = sizeTransformers(single(100), { ...plan, includePfc: true })[0];
    expect(normal.pfcKvar).toBe(50);
    expect(normal.demandKvar).toBeCloseTo(25.0, 2);
    expect(normal.pf).toBeCloseTo(0.97, 2);
  });
});

describe('generator from boards', () => {
  it('whole boards or a share of one; fire pumps added; boards below a picked one not counted twice', () => {
    const base = sizeGeneratorByBoards(sampleProject, plan);
    expect(base.picks).toEqual([]);
    expect(base.circuits.map((f) => f.loadType)).toContain('fire-pump');
    const withMcc = sizeGeneratorByBoards(sampleProject, { ...plan, genBoards: { 'MCC-1': 100 } });
    expect(withMcc.demandKw).toBeGreaterThan(base.demandKw);
    const half = sizeGeneratorByBoards(sampleProject, { ...plan, genBoards: { 'SMDB-GF': 50 } });
    const full = sizeGeneratorByBoards(sampleProject, { ...plan, genBoards: { 'SMDB-GF': 100 } });
    expect(half.picks[0].kw).toBeCloseTo(full.picks[0].kw / 2);
    const nested = sizeGeneratorByBoards(sampleProject, { ...plan, genBoards: { 'SMDB-GF': 100, 'DB-GF1': 100 } });
    expect(nested.picks.find((x) => x.board.id === 'DB-GF1')!.within).toBe('SMDB-GF');
    expect(nested.demandKw).toBeCloseTo(full.demandKw);
    // EMDBs count without ticking.
    const emdb: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'SMDB-FF' ? { ...b, kind: 'EMDB' as const } : b)) };
    expect(sizeGeneratorByBoards(emdb, plan).picks.find((x) => x.board.id === 'SMDB-FF')!.auto).toBe('emdb');
  });

  it('the largest motor start can set the size; a soft starter would allow a smaller set', () => {
    const g = sizeGeneratorByBoards(sampleProject, plan);
    expect(g.motor).toBeDefined();
    expect(g.recommendedKva!).toBeGreaterThanOrEqual(g.startDesignKva);
    expect(g.motor!.dipPct!).toBeLessThanOrEqual(15);
    expect(g.softStartKva!).toBeLessThan(g.recommendedKva!);
    expect(g.atsA!).toBeGreaterThanOrEqual(g.flcA!);
  });

  it('sizing sheet for the chosen boards', () => {
    const p: Project = { ...twoMdbs, txGen: { genBoards: { 'MCC-1': 100 } } };
    const s = buildSection('sizing', { project: p, results: [], earthing: [], selectivity: [] }, scopeOf(p, { boards: ['MDB-2'], downstream: true }));
    expect(s.tables[0].rows.map((r) => r[0])).toEqual(['MDB-2']);
    expect(s.tables.some((t) => t.title?.startsWith('Standby generator'))).toBe(true);
    expect(s.statuses).toContain('bad');
  });
});

describe('ENG-004: a proposed split never counts as installed transformers', () => {
  const fixture = (sourceKva?: number, loadKw = 2500): Project => ({
    ...sampleProject,
    voltageV: 400,
    studySettings: { ...sampleProject.studySettings, futureGrowthPct: 0, transformerMaxLoadingPct: 100 },
    txGen: { sizeList: 'dewa', includePfc: false },
    boards: [{ id: 'MDB', name: 'MDB', sourceKva, ratedCurrentA: 6300 }],
    feeders: [{ id: 'L1', boardId: 'MDB', name: 'Load', loadKw, demandFactor: 1, powerFactor: 1, lengthM: 10, cableCsaMm2: 300, parallel: 8, cores: 4, breakerRatingA: 4000, breakerIcuKa: 100 }],
    ties: undefined, pfc: undefined, busRisers: undefined
  } as Project);

  it('one installed 1500 kVA for a 2500 kVA design: the 2 × 1500 kVA proposal stays, installed is not adequate', () => {
    const r = sizeTransformers(fixture(1500))[0];
    expect(r.demandKva).toBeCloseTo(2500, 6);
    expect(r.designKva).toBeCloseTo(2500, 6);
    expect(r.split).toBe(2);
    expect(r.recommendedKva).toBe(1500);
    expect(r.installedKva).toBe(1500);
    expect(r.loadingPct).toBeCloseTo(166.67, 1);
    expect(r.adequate).toBe(false);
  });

  it('the Study Report shows the proposal and fails the installed transformer', () => {
    const p = fixture(1500);
    const s = buildSection('sizing', { project: p, results: [], earthing: [], selectivity: [] }, scopeOf(p, { boards: [], downstream: true }));
    const row = s.tables.find((t) => t.title === 'Transformers')!.rows[0];
    expect(row[4]).toBe('2 × 1500 kVA');
    expect(String(row[5])).toMatch(/^1500 kVA · 166\.7 %$/);
    expect(row[row.length - 1]).toMatchObject({ s: 'bad' });
    expect(s.statuses.filter((x) => x === 'bad').length).toBe(1);
    expect(s.summary.find((x) => x.label === 'MDB transformer')!.status).toBe('bad');
  });

  it('equal capacity is adequate; no source rating leaves adequacy undefined', () => {
    const eq = sizeTransformers(fixture(1500, 1500))[0];
    expect(eq.designKva).toBeCloseTo(1500, 6);
    expect(eq.adequate).toBe(true);
    expect(sizeTransformers(fixture(undefined))[0].adequate).toBeUndefined();
  });

  it('a larger split proposal never multiplies installed capacity', () => {
    for (const kw of [2500, 3500, 4400]) {
      const r = sizeTransformers(fixture(1500, kw))[0];
      expect(r.split).toBeGreaterThan(1);
      expect(r.adequate).toBe(false);
    }
  });
});

describe('transformer sizing list and first boards on an LV supply', () => {
  const lvBoard = { id: 'MDB-LV', name: 'LV supplied', kind: 'MDB' as const, supply: { faultKa: 25, ratingA: 400 } };
  const lvProject: Project = { ...twoMdbs, boards: [...twoMdbs.boards, lvBoard], feeders: [...twoMdbs.feeders, { id: 'LV-L1', boardId: 'MDB-LV', name: 'Load', loadKw: 50, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 125, breakerIcuKa: 36 }] };
  it('the default list leaves out a first board that has a supply and no transformer', () => {
    expect(sizeTransformers(lvProject, plan).map((r) => r.board.id)).toEqual(['MDB-1', 'MDB-2']);
    expect(sizeTransformers(twoMdbs, plan).map((r) => r.board.id)).toEqual(['MDB-1', 'MDB-2']);
  });
  it('defaultTxBoards is the list the sizing uses when the plan names none', () => {
    expect(defaultTxBoards(lvProject).map((b) => b.id)).toEqual(['MDB-1', 'MDB-2']);
    expect(defaultTxBoards(twoMdbs).map((b) => b.id)).toEqual(['MDB-1', 'MDB-2']);
  });
  it('a board the plan names stays, and a first board with neither stays in the default list', () => {
    expect(sizeTransformers(lvProject, { ...plan, txBoards: ['MDB-LV'] }).map((r) => r.board.id)).toEqual(['MDB-LV']);
    const bare: Project = { ...lvProject, boards: lvProject.boards.map((b) => (b.id === 'MDB-LV' ? { ...b, supply: undefined } : b)) };
    expect(sizeTransformers(bare, plan).map((r) => r.board.id)).toContain('MDB-LV');
  });
  it('a project with only LV-supplied first boards gives an empty list, and the report sections cope', () => {
    const only: Project = { ...lvProject, boards: [lvBoard], feeders: lvProject.feeders.filter((f) => f.boardId === 'MDB-LV') };
    expect(sizeTransformers(only, plan)).toEqual([]);
    const text = JSON.stringify(buildSection('sizing', { project: only, results: [], earthing: [], selectivity: [] }, scopeOf(only, { boards: [], downstream: true })));
    expect(text).not.toContain('undefined');
  });
});

describe('one typical impedance for every new transformer', () => {
  it('the in-line transformer and the summary-form row take it from typicalImpedancePct', () => {
    expect(newInlineTx().sourceImpedancePct).toBe(typicalImpedancePct(250));
    const { project, id } = addTransformerRow(sampleProject, 'SS-1');
    expect(project.boards.find((b) => b.id === id)!.sourceImpedancePct).toBe(typicalImpedancePct(1500));
  });
});
