import { describe, expect, it } from 'vitest';
import { newProject } from '../types';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from './loadAssessment';
import { assessmentFeeders, createMdbFromAssessment, LA_MDB, loadTypeOfName, mdbStep } from './loadAssessmentMdb';
import { boardTotals } from './summary';
import { boardDemandKva, isEssential } from './sizing';
import { reconcileLumps } from './loadAssessmentLumps';
import { addServices } from './buildingDesign';

const lib = { types: [] };
const res = (patch: Partial<LoadAssessment> = {}): LoadAssessment => ({
  ...newAssessment(DEFAULT_TYPES[0], { gfaM2: 24000, floors: 20, parkingM2: 8000 }, lib),
  custom: [{ id: 'c1', label: 'Rooftop BMU', qty: 2, kw: 15, diversity: 0.5, onGenerator: true }],
  ...patch
});
const empty = () => ({ ...newProject('Test'), boards: [], feeders: [] });

describe('load assessment → MDB + feeders', () => {
  it('one feeder per category and custom load, connected kW and diversity as load and demand factor', () => {
    const a = res();
    const r = assess(a);
    const items = assessmentFeeders(a);
    // Split categories add up to the category's connected load, each at its diversity.
    for (const c of r.categories.filter((x) => x.key !== 'life')) {
      const key = c.key.startsWith('custom:') ? `c-${c.key.slice(7)}` : c.key;
      const mine = items.filter((x) => x.key === key || x.key === `${key}-e`);
      expect(mine.reduce((s, x) => s + x.kw, 0)).toBeCloseTo(c.connectedKw, 1);
      for (const x of mine) expect(x.demandFactor).toBe(c.diversity);
    }
    expect(items.find((x) => x.key === 'ltg')!.loadType).toBe('lighting');
    expect(items.find((x) => x.key === 'pwr')!.loadType).toBe('sockets');
    expect(items.find((x) => x.key === 'hvac')!.loadType).toBe('hvac');
    expect(items.find((x) => x.key === 'lift')!.loadType).toBe('motor');
    expect(items.find((x) => x.key === 'ev')!.loadType).toBe('ev');
    expect(items.find((x) => x.key === 'fire')!.loadType).toBe('fire-pump');
    // The custom load is one feeder: qty × kW.
    expect(items.find((x) => x.key === 'c-c1')).toMatchObject({ kw: 30, demandFactor: 0.5, essential: true });
  });

  it('generator-backed items are essential; partly backed categories are split', () => {
    const items = assessmentFeeders(res());
    expect(items.find((x) => x.key === 'ltg')!.essential).toBe(true); // lighting: fully on the generator
    expect(items.find((x) => x.key === 'lift')!.essential).toBe(true);
    expect(items.find((x) => x.key === 'ev')!.essential).toBeUndefined(); // not on the generator
    expect(items.find((x) => x.key === 'pwr')!.essential).toBeUndefined();
    expect(items.find((x) => x.key === 'pwr-e')!.essential).toBe(true); // 30 % of small power
    for (const k of ['fire', 'jockey', 'stair1', 'stair2']) expect(items.find((x) => x.key === k)).toMatchObject({ essential: true, demandFactor: 1 });
  });

  it('essential feeders give the assessment’s generator demand', () => {
    const a = res();
    const ess = assessmentFeeders(a).filter((x) => x.essential).reduce((s, x) => s + x.kw * x.demandFactor, 0);
    expect(ess).toBeCloseTo(assess(a).generatorKw, 0);
  });

  it('creates an MDB with the assessment’s transformer and sized feeders', () => {
    const a = res({ gfaM2: 6000, floors: 6, parkingM2: 2000 });
    expect(assess(a).tx!.duty).toBe(1);
    const r = createMdbFromAssessment(empty(), a);
    expect(r.created).toBe(true);
    expect(r.boardIds).toEqual(['MDB-01']);
    const mdb = r.project.boards.find((b) => b.id === 'MDB-01')!;
    expect(mdb).toMatchObject({ kind: 'MDB', generated: LA_MDB, sourceKva: assess(a).tx!.kva });
    const feeders = r.project.feeders.filter((f) => f.boardId === 'MDB-01');
    expect(feeders).toHaveLength(r.added);
    expect(feeders.every((f) => f.fromRoom?.startsWith('la:'))).toBe(true);
    expect(feeders.filter(isEssential).length).toBeGreaterThan(0);
    // Connected load on the board is the assessment's (fire & life safety counted at full load).
    expect(boardTotals(r.project, 'MDB-01').connectedKw).toBeCloseTo(assess(a).connectedKw, 0);
    // Sized: not left at the 32 A placeholder breaker.
    expect(feeders.find((f) => f.name === 'Lighting')!.breakerRatingA).toBeGreaterThan(32);
  });

  it('2 × 1,250 kVA: one MDB per duty transformer, demand balanced, each within the loading limit', () => {
    const a = res({ custom: [] }); // Residential tower placeholders, GFA 24,000 m², 20 floors, car park 8,000 m²
    const r0 = assess(a);
    expect(r0.tx).toMatchObject({ kva: 1250, duty: 2 });
    const r = createMdbFromAssessment(empty(), a);
    expect(r.boardIds).toEqual(['MDB-01', 'MDB-02']);
    expect(r.createdIds).toEqual(r.boardIds);
    for (const id of r.boardIds) {
      const b = r.project.boards.find((x) => x.id === id)!;
      expect(b).toMatchObject({ kind: 'MDB', sourceKva: 1250, generated: LA_MDB });
      expect(b.upstreamId).toBeUndefined();
      expect(b.rmu).toBeTruthy(); // as Transformers → Add makes them
      expect(boardDemandKva(r.project, id) / 1250 * 100).toBeLessThanOrEqual(a.supply.maxLoadingPct);
    }
    expect(r.loading.map((x) => x.boardId)).toEqual(r.boardIds);
    expect(Math.max(...r.loading.map((x) => x.pct))).toBeLessThanOrEqual(a.supply.maxLoadingPct);
    // Every assessment feeder once, over the two boards.
    expect(r.project.feeders).toHaveLength(assessmentFeeders(a).length);
    expect(r.added).toBe(assessmentFeeders(a).length);
    const boardOf = (key: string) => r.project.feeders.find((f) => f.fromRoom === `la:${key}`)!.boardId;
    // Normal and essential feeders of a category together; fire & life safety on one board.
    for (const k of ['pwr', 'hvac', 'pump', 'spec']) expect(boardOf(`${k}-e`)).toBe(boardOf(k));
    expect(new Set(['fire', 'jockey', 'stair1', 'stair2'].map(boardOf)).size).toBe(1);
    // Feeder ids carry their board.
    expect(r.project.feeders.every((f) => f.id.startsWith(`${f.boardId}-LA-`))).toBe(true);
    // Balanced: the two demands within the largest single group of each other.
    const kw = r.boardIds.map((id) => boardTotals(r.project, id).demandKw);
    expect(Math.abs(kw[0] - kw[1])).toBeLessThan(0.1 * (kw[0] + kw[1]));
  });

  it('re-running updates the MDBs it made: assessment feeders replaced, your own kept, no new boards', () => {
    const a = res({ custom: [] });
    const first = createMdbFromAssessment(empty(), a);
    const mine = { id: 'MDB-02-X', boardId: 'MDB-02', name: 'My feeder', loadKw: 10, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 6, cores: 4 as const, breakerRatingA: 32, breakerIcuKa: 25 };
    const other = { id: 'LV-9', name: 'Other main board', kind: 'MDB' as const, sourceKva: 1000 };
    const p1 = { ...first.project, boards: [...first.project.boards, other], feeders: [...first.project.feeders, mine] };
    const again = createMdbFromAssessment(p1, a);
    expect(again.created).toBe(false);
    expect(again.boardIds).toEqual(['MDB-01', 'MDB-02']);
    expect(again.replaced).toBe(first.added);
    expect(again.added).toBe(first.added);
    expect(again.project.boards).toHaveLength(3);
    expect(again.project.feeders).toHaveLength(first.added + 1);
    expect(again.project.feeders.some((f) => f.id === 'MDB-02-X')).toBe(true);
    // A smaller assessment needs one transformer: MDB-01 takes everything, MDB-02 keeps only your feeder.
    const small = createMdbFromAssessment(again.project, res({ custom: [], gfaM2: 6000, floors: 6, parkingM2: 2000 }));
    expect(small.boardIds).toEqual(['MDB-01']);
    expect(small.unused).toEqual(['MDB-02']);
    expect(small.project.feeders.filter((f) => f.boardId === 'MDB-02').map((f) => f.id)).toEqual(['MDB-02-X']);
    // And back to two: MDB-02 is reused, not a new MDB-03.
    const big = createMdbFromAssessment(small.project, a);
    expect(big.boardIds).toEqual(['MDB-01', 'MDB-02']);
    expect(big.created).toBe(false);
  });

  it('uses a chosen main board, replaces its earlier assessment feeders and keeps your own', () => {
    const p0 = { ...empty(), boards: [{ id: 'LV-1', name: 'LV board', kind: 'MDB' as const, sourceKva: 2000 }],
      feeders: [{ id: 'LV-1-X', boardId: 'LV-1', name: 'My feeder', loadKw: 10, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 6, cores: 4 as const, breakerRatingA: 32, breakerIcuKa: 25 }] };
    const first = createMdbFromAssessment(p0, res(), 'LV-1');
    expect(first.created).toBe(false);
    expect(first.project.boards).toHaveLength(1);
    expect(first.project.boards[0].sourceKva).toBe(2000);
    const again = createMdbFromAssessment(first.project, res({ custom: [] }), 'LV-1');
    expect(again.replaced).toBe(first.added);
    expect(again.added).toBe(first.added - 1);
    expect(again.project.feeders.some((f) => f.id === 'LV-1-X')).toBe(true);
    expect(again.project.feeders.filter((f) => f.boardId === 'LV-1')).toHaveLength(again.added + 1);
  });
});

describe('mdbStep', () => {
  it('is undefined before any assessment feeders were made', () => {
    expect(mdbStep(empty(), res())).toBeUndefined();
  });

  it('is in step right after the MDBs were made and the demand figures agree', () => {
    const made = createMdbFromAssessment(empty(), res());
    const s = mdbStep(made.project, res())!;
    expect(s.boards).toEqual(made.boardIds);
    expect(s.inStep).toBe(true);
    expect(Math.abs(s.feedersDemandKw - s.assessmentDemandKw)).toBeLessThan(0.5);
  });

  it('is out of step after the assessment changed', () => {
    const made = createMdbFromAssessment(empty(), res());
    expect(mdbStep(made.project, res({ gfaM2: 30000 }))!.inStep).toBe(false);
  });

  it('is out of step when a lump feeder was edited by hand', () => {
    const made = createMdbFromAssessment(empty(), res());
    const feeders = made.project.feeders.map((f, i) => (i === 0 ? { ...f, loadKw: f.loadKw + 5 } : f));
    expect(mdbStep({ ...made.project, feeders }, res())!.inStep).toBe(false);
  });

  it('leaves out what is already designed: no la:lift beside service lifts, and stays in step', () => {
    const made = createMdbFromAssessment(empty(), res());
    const id = made.boardIds[0];
    const withLifts = addServices({ ...made.project, feeders: made.project.feeders.filter((f) => f.fromRoom !== 'la:lift' && f.fromRoom !== 'la:lift-e') }, id, [{ id: 'lift', label: 'Lift', kw: 500, qty: 1, loadType: 'motor' }]).project;
    // A project that already holds the service feeders: a new run does not add the lift lump again.
    const again = createMdbFromAssessment(withLifts, res());
    expect(again.project.feeders.some((f) => f.fromRoom?.startsWith('la:lift'))).toBe(false);
    expect(again.designedKw).toBeGreaterThan(0);
    expect(createMdbFromAssessment(empty(), res()).designedKw).toBe(0);
    const rec = reconcileLumps(again.project, res());
    expect(mdbStep(rec.project, res())!.inStep).toBe(true);
  });

  it('designing a service puts the feeders out of step until the lumps are reduced', () => {
    const a = res();
    const made = createMdbFromAssessment(newProject('Test'), a);
    const board = made.boardIds[0];
    const withLift = addServices(made.project, board, [{ id: 'lift', label: 'Lift', kw: 22, qty: 2, loadType: 'motor' }]).project;
    const s = mdbStep(withLift, a)!;
    expect(s.inStep).toBe(false);
    // Two 22 kW lifts are now designed: the feeders should add up to that much less, at the lifts' diversity.
    expect(s.assessmentDemandKw - s.expectedDemandKw).toBeCloseTo(44 * a.diversity.lift, 1);
    expect(s.feedersDemandKw).toBeCloseTo(s.assessmentDemandKw, 0);
    const after = mdbStep(reconcileLumps(withLift, a).project, a)!;
    expect(after.inStep).toBe(true);
    expect(after.feedersDemandKw).toBeCloseTo(after.expectedDemandKw, 0);
  });
});

describe('group sheets → MDB + feeders', () => {
  const site = (duty?: number): LoadAssessment => {
    const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
    return {
      ...a, supply: { ...a.supply, coincidence: 1, sparePct: 0, maxLoadingPct: 80, maxTxKva: 2000 }, ...(duty ? { txStage: { duty } } : {}),
      groups: [
        { id: 'g1', name: 'Shops', kind: 'units', pf: 0.9, uf: 0.8, df: 1, types: [{ id: 't', label: 'Shop', qty: 10, rows: [{ id: 'a', label: 'Lighting', kw: 40 }, { id: 'b', label: 'HVAC', kw: 80 }] }] },
        { id: 'g2', name: 'Life safety', kind: 'services', pf: 0.85, uf: 1, df: 0, types: [{ id: 'f', label: 'Plant', qty: 1, rows: [{ id: 'c', label: 'Fire pump', kw: 90, essentialPct: 100 }, { id: 'd', label: 'Stair pressurisation fan', kw: 15, essentialPct: 100 }] }] }
      ]
    };
  };

  it('a unit type is one feeder with all its units, not one per load inside it', () => {
    const items = assessmentFeeders(site());
    // 10 shops × (40 + 80) kW at demand factor 0.8.
    expect(items.filter((x) => x.label.startsWith('Shops'))).toEqual([{ key: 'c-g1-t', label: 'Shops: Shop', kw: 1200, demandFactor: 0.8, loadType: 'general', powerFactor: 0.9 }]);
    const made = createMdbFromAssessment(empty(), site()).project.feeders;
    expect(made.map((f) => f.id)).toEqual(['MDB-01-F1', 'MDB-01-F2', 'MDB-01-F3']);
  });

  it('fire and life safety load (diversity 0) gets essential feeders at full demand and its own load type', () => {
    const items = assessmentFeeders(site());
    expect(items.find((x) => x.label.endsWith('Fire pump'))).toMatchObject({ kw: 90, demandFactor: 1, essential: true, loadType: 'fire-pump' });
    expect(items.find((x) => x.label.endsWith('fan'))).toMatchObject({ kw: 15, demandFactor: 1, essential: true, loadType: 'motor' });
    const ess = items.filter((x) => x.essential).reduce((s, x) => s + x.kw * x.demandFactor, 0);
    expect(ess).toBeCloseTo(assess(site()).generatorKw, 1);
  });

  it('those feeders are sized for their load and stay out of the normal demand', () => {
    const made = createMdbFromAssessment(empty(), site());
    const pump = made.project.feeders.find((f) => f.name.endsWith('Fire pump'))!;
    expect(pump.breakerRatingA).toBeGreaterThan(90000 / (Math.sqrt(3) * 400 * 0.85));
    const s = mdbStep(made.project, site())!;
    expect(s.inStep).toBe(true);
    expect(s.feedersDemandKw).toBeCloseTo(s.assessmentDemandKw, 0);
  });

  it('the option picked in the Use column decides the transformers and the MDBs', () => {
    expect(assess(site()).tx).toMatchObject({ duty: 1 });
    expect(assess(site(3)).tx!.duty).toBe(3);
    expect(createMdbFromAssessment(empty(), site(3)).boardIds).toHaveLength(3);
    const n1 = site(3); n1.supply = { ...n1.supply, redundancy: 'N+1' };
    expect(assess(n1).tx).toMatchObject({ duty: 3, count: 4 });
  });

  it('a pick that no longer has a size on the list falls back to the rule', () => {
    const a = site(1); a.groups![0].types[0].qty = 60;
    expect(assess(a).tx!.duty).toBeGreaterThan(1);
  });

  it('load types come from the name', () => {
    expect(['Services: Fire pump room lighting', 'Fire pumps: Duty + standby', 'Jockey pump', 'Passenger lifts', 'Rooftop BMU', 'EV chargers', 'Garage ventilation'].map(loadTypeOfName))
      .toEqual(['lighting', 'fire-pump', 'motor', 'motor', 'general', 'ev', 'hvac']);
  });
});
