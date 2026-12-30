import { describe, expect, it } from 'vitest';
import { getCable } from './cableTable';
import { MOTOR_START_DIP_LIMIT_PCT } from './motor';
import { DEFAULT_START_PF, firstPassingStarter, motorStartFigures, MOTOR_START_BUSBAR_LIMIT_PCT, ratedCurrentA, startLimits, startMultipleOf, startPfOf, suggestStarters } from './motorStarting';
import type { Board, Feeder, GridSource, Project } from '../types';
import { mvSamples } from '../model/mvSamples';

// A hand calculation, written without the app's impedance helpers: complex numbers, the transformer from |Z| = U² uk / S with
// X/R 5, the cable from the table's own R20 and X, the motor from U / (√3 Ist) at the start power factor.
type C = { r: number; x: number };
const add = (a: C, b: C): C => ({ r: a.r + b.r, x: a.x + b.x });
const abs = (a: C) => Math.hypot(a.r, a.x);
const U = 415;
const SQRT3 = Math.sqrt(3);
const cable = (csa: number, m: number): C => ({ r: (getCable(csa).rOhmPerKm20C * m) / 1000, x: (getCable(csa).xOhmPerKm * m) / 1000 });
const motor = (kw: number, pf: number, mult: number, startPf = 0.3): { ist: number; z: C } => {
  const ist = (mult * kw * 1000) / (SQRT3 * U * pf);
  const z = U / (SQRT3 * ist);
  return { ist, z: { r: z * startPf, x: z * Math.sqrt(1 - startPf * startPf) } };
};
const txZ = (kva: number, ukPct: number): C => { const z = (U * U * ukPct) / 100 / (kva * 1000); const r = z / Math.sqrt(26); return { r, x: 5 * r }; };
const genZ = (kva: number, xdPct: number): C => { const z = (U * U * xdPct) / 100 / (kva * 1000); const r = z / Math.sqrt(101); return { r, x: 10 * r }; };
const dips = (zs: C, zc: C, zm: C) => { const t = abs(add(add(zs, zc), zm)); return { busbar: (1 - abs(add(zc, zm)) / t) * 100, terminal: (1 - abs(zm) / t) * 100 }; };

const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const pump = (over: Partial<Feeder> = {}): Feeder => feeder({ id: 'P-1', name: 'Pump', loadType: 'motor', loadKw: 75, powerFactor: 0.8, lengthM: 10, ...over });
const mdb = (over: Partial<Board> = {}): Board => ({ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 6, ...over });
const project = (over: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: U, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', purpose: 'motorStarting',
  boards: [mdb()], feeders: [pump()], ...over
});
const withGen = (kva = 500, xd?: number) => project({ boards: [mdb({ standby: { kva, parallel: false, ...(xd ? { xdTransientPct: xd } : {}) } })] });

describe('motor starting: the dip from impedances', () => {
  it('75 kW DOL on a 1000 kVA 6 % transformer, 10 m of 70 mm²: busbar dip a few %, terminal dip higher; matches the hand calculation', () => {
    const fig = motorStartFigures(project());
    expect(fig.hasGenerator).toBe(false);
    expect(fig.rows).toHaveLength(1);
    const r = fig.rows[0];
    const m = motor(75, 0.8, 6);
    expect(r.startA).toBeCloseTo(m.ist, 6);
    expect(r.startA).toBeGreaterThan(750);
    expect(r.startA).toBeLessThan(820);
    const h = dips(txZ(1000, 6), cable(70, 10), m.z);
    expect(r.busbarDipPct).toBeCloseTo(h.busbar, 6);
    expect(r.terminalDipPct).toBeCloseTo(h.terminal, 6);
    expect(r.busbarDipPct).toBeGreaterThan(2);
    expect(r.busbarDipPct).toBeLessThan(6);
    expect(r.terminalDipPct).toBeGreaterThan(r.busbarDipPct);
    expect(r.on).toBe('grid');
    expect(r.source).toBe('Grid');
  });

  it('the busbar of the board above sees a smaller dip than the board the motor is on', () => {
    const p = project({ boards: [mdb(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], feeders: [feeder({ id: 'W1', feedsBoardId: 'SUB', lengthM: 50, cableCsaMm2: 240 }), pump({ boardId: 'SUB' })] });
    const fig = motorStartFigures(p);
    const m = motor(75, 0.8, 6);
    const zSub = add(txZ(1000, 6), cable(240, 50));
    const h = dips(zSub, cable(70, 10), m.z);
    expect(fig.rows[0].busbarDipPct).toBeCloseTo(h.busbar, 6);
    expect(fig.rows[0].terminalDipPct).toBeCloseTo(h.terminal, 6);
    // The dip at MDB: the part of the path below it is the 50 m cable, the motor cable and the motor.
    const t = abs(add(add(zSub, cable(70, 10)), m.z));
    const atMdb = (1 - abs(add(add(cable(240, 50), cable(70, 10)), m.z)) / t) * 100;
    expect(fig.busbar.grid.MDB.dipPct).toBeCloseTo(atMdb, 6);
    expect(fig.busbar.grid.MDB.dipPct).toBeLessThan(fig.busbar.grid.SUB.dipPct);
    expect(fig.busbar.grid.SUB.motorId).toBe('P-1');
  });

  it('on a 500 kVA generator alone the dips are much larger (X′d 25 %, no KG), and the generator case appears only with a generator', () => {
    expect(motorStartFigures(project()).rows.map((r) => r.on)).toEqual(['grid']);
    const fig = motorStartFigures(withGen(500));
    expect(fig.hasGenerator).toBe(true);
    const gen = fig.rows.find((r) => r.on === 'generator')!, grid = fig.rows.find((r) => r.on === 'grid')!;
    expect(gen.source).toBe('Generator at MDB');
    const h = dips(genZ(500, 25), cable(70, 10), motor(75, 0.8, 6).z);
    expect(gen.busbarDipPct).toBeCloseTo(h.busbar, 6);
    expect(gen.terminalDipPct).toBeCloseTo(h.terminal, 6);
    expect(gen.terminalDipPct).toBeGreaterThan(2 * grid.terminalDipPct);
    expect(gen.terminalDipPct).toBeGreaterThan(MOTOR_START_DIP_LIMIT_PCT);
    expect(gen.ok).toBe(false);
    expect(grid.ok).toBe(true);
    // The generator's own X′d is read when typed.
    const typed = motorStartFigures(withGen(500, 18)).rows.find((r) => r.on === 'generator')!;
    expect(typed.terminalDipPct).toBeLessThan(gen.terminalDipPct);
  });

  it('a generator on a downstream board backs up that board only; a motor elsewhere has the grid row alone', () => {
    const p = project({
      boards: [mdb(), { id: 'EMDB', name: 'E', upstreamId: 'MDB', standby: { kva: 500, parallel: false } }, { id: 'SUB', name: 'S', upstreamId: 'MDB' }],
      feeders: [feeder({ id: 'W1', feedsBoardId: 'EMDB' }), feeder({ id: 'W2', feedsBoardId: 'SUB' }), pump({ id: 'P-E', boardId: 'EMDB' }), pump({ id: 'P-S', boardId: 'SUB' })]
    });
    const fig = motorStartFigures(p);
    expect(fig.byFeeder['P-E'].map((r) => r.on)).toEqual(['grid', 'generator']);
    expect(fig.byFeeder['P-S'].map((r) => r.on)).toEqual(['grid']);
    // The generator is the source at EMDB: no other board is on its busbar list.
    expect(Object.keys(fig.busbar.generator)).toEqual(['EMDB']);
  });

  it('the start current follows the starter, a typed multiple and a typed start pf', () => {
    expect(startMultipleOf({ starter: 'DOL' })).toBe(6);
    expect(startMultipleOf({ starter: 'SD' })).toBe(2);
    expect(startMultipleOf({ starter: 'SS' })).toBe(3);
    expect(startMultipleOf({ starter: 'VFD' })).toBe(1.2);
    expect(startMultipleOf({})).toBe(6);
    expect(startMultipleOf({ starter: 'SS', startMultiple: 4.5 })).toBe(4.5);
    expect(startPfOf({})).toBe(DEFAULT_START_PF);
    expect(startPfOf({ startPf: 0.2 })).toBe(0.2);
    const base = motorStartFigures(project()).rows[0];
    const typed = motorStartFigures(project({ feeders: [pump({ startMultiple: 4, startPf: 0.25 })] })).rows[0];
    expect(typed.startA).toBeCloseTo((4 / 6) * base.startA, 6);
    const h = dips(txZ(1000, 6), cable(70, 10), motor(75, 0.8, 4, 0.25).z);
    expect(typed.terminalDipPct).toBeCloseTo(h.terminal, 6);
    const p = project();
    expect(ratedCurrentA(p, pump())).toBeCloseTo((75000) / (SQRT3 * U * 0.8), 6);
  });

  it('the limits are 15 % at the terminals and 10 % at the busbar, and Project settings change them', () => {
    expect(startLimits({})).toEqual({ terminalPct: MOTOR_START_DIP_LIMIT_PCT, busbarPct: MOTOR_START_BUSBAR_LIMIT_PCT });
    expect(startLimits({ motorStartTerminalLimitPct: 12, motorStartBusbarLimitPct: 5 })).toEqual({ terminalPct: 12, busbarPct: 5 });
    expect(MOTOR_START_DIP_LIMIT_PCT).toBe(15);
    expect(MOTOR_START_BUSBAR_LIMIT_PCT).toBe(10);
    const r = motorStartFigures(project({ motorStartBusbarLimitPct: 1 })).rows[0];
    expect(r.busbarLimitPct).toBe(1);
    expect(r.ok).toBe(false);
  });

  it('the table is worst first, each motor alone', () => {
    const p = project({ feeders: [pump({ id: 'P-1', loadKw: 11 }), pump({ id: 'P-2', loadKw: 90 }), pump({ id: 'P-3', loadKw: 37 })] });
    expect(motorStartFigures(p).rows.map((r) => r.feeder.id)).toEqual(['P-2', 'P-3', 'P-1']);
    // Only motors with a rating, and never a cable to another board.
    const q = project({ feeders: [pump({ loadKw: 0 }), feeder({ id: 'L', loadKw: 20 }), feeder({ id: 'W', feedsBoardId: 'X' })] });
    expect(motorStartFigures(q).rows).toEqual([]);
  });
});

describe('Suggest starters', () => {
  // A 75 kW motor on a 200 kVA transformer: direct on line dips the busbar over 10 %, star-delta does not.
  const weak = (feeders: Feeder[]) => project({ boards: [mdb({ sourceKva: 200 })], feeders });

  it('marks the first starter that passes on every source and leaves the rest alone', () => {
    const p = weak([pump(), pump({ id: 'P-2', loadKw: 5 })]);
    const first = motorStartFigures(p).byFeeder['P-1'][0];
    expect(first.ok).toBe(false);
    const r = suggestStarters(p);
    expect(r.changed).toHaveLength(1);
    const to = r.changed[0].to;
    expect(r.changed[0]).toMatchObject({ id: 'P-1', from: 'DOL' });
    expect(to).toBe('SD');
    const after = r.project.feeders.find((f) => f.id === 'P-1')!;
    expect(after).toMatchObject({ starter: to, starterSuggested: true });
    expect(r.project.feeders.find((f) => f.id === 'P-2')).toEqual(p.feeders[1]);
    // It passes, and no gentler starter before it does.
    expect(motorStartFigures(r.project).byFeeder['P-1'].every((x) => x.ok)).toBe(true);
    const order = ['DOL', 'SD', 'SS', 'VFD'];
    for (const s of order.slice(0, order.indexOf(to))) expect(motorStartFigures({ ...p, feeders: [pump({ starter: s as Feeder['starter'] })] }).byFeeder['P-1'].every((x) => x.ok)).toBe(false);
    expect(firstPassingStarter(p, p.feeders[0])!.starter).toBe(to);
    expect(r.changed[0].terminalDipPct).toBeLessThanOrEqual(MOTOR_START_DIP_LIMIT_PCT);
  });

  it('never changes a typed starter or a typed start current; a starter that was only suggested is worked again', () => {
    const typedStarter = weak([pump({ starter: 'DOL' })]);
    expect(suggestStarters(typedStarter)).toMatchObject({ changed: [], typed: ['P-1'] });
    expect(suggestStarters(typedStarter).project).toBe(typedStarter);
    expect(suggestStarters(weak([pump({ startMultiple: 6 })]))).toMatchObject({ changed: [], typed: ['P-1'] });
    const suggested = weak([pump({ starter: 'DOL', starterSuggested: true })]);
    const r = suggestStarters(suggested);
    expect(r.typed).toEqual([]);
    expect(r.changed).toMatchObject([{ id: 'P-1', to: 'SD' }]);
  });

  it('a motor that passes is left alone, and one that no starter fixes is listed', () => {
    const fine = project();
    expect(suggestStarters(fine)).toMatchObject({ changed: [], typed: [], none: [] });
    expect(suggestStarters(fine).project).toBe(fine);
    const hopeless = project({ boards: [mdb({ sourceKva: 100 })], feeders: [pump({ loadKw: 250, powerFactor: 0.9 })], motorStartTerminalLimitPct: 1 });
    expect(suggestStarters(hopeless)).toMatchObject({ changed: [], none: ['P-1'] });
  });
});

describe('motor starting changes no other figure', () => {
  it('the start fields and the two limits are read by this study only: load flow, fault levels and voltage drop are as before', async () => {
    const { sampleProject } = await import('../data/sampleProject');
    const { evaluateProject, impedanceToBoard } = await import('./electrical');
    const { voltageDropFigures } = await import('./voltageDrop');
    const typed: Project = {
      ...sampleProject, motorStartTerminalLimitPct: 5, motorStartBusbarLimitPct: 2,
      feeders: sampleProject.feeders.map((f) => (f.id === 'MCC-WP' ? { ...f, startMultiple: 3, startPf: 0.2, starterSuggested: true } : f))
    };
    expect(evaluateProject(typed).map((r) => [r.feeder.id, r.status, r.ib, r.vdPct, r.vdTotalPct])).toEqual(evaluateProject(sampleProject).map((r) => [r.feeder.id, r.status, r.ib, r.vdPct, r.vdTotalPct]));
    for (const b of sampleProject.boards) expect(impedanceToBoard(typed, b.id)).toEqual(impedanceToBoard(sampleProject, b.id));
    expect(voltageDropFigures(typed).boardPct).toEqual(voltageDropFigures(sampleProject).boardPct);
    // The 15 % rule of the generator sizing is still the constant.
    expect(MOTOR_START_DIP_LIMIT_PCT).toBe(15);
  });
});

describe('motor starting: the supply at its weakest', () => {
  const grid = (over: Partial<GridSource> = {}): GridSource => ({ id: 'G', name: 'Grid', kv: 11, faultKa: 20, xr: 10, ...over });
  // The MV network at the board: c U² / S″k at X/R 10; c is 1.1 at the maximum level and 1.0 at the minimum.
  const mvZ = (ka: number, c: number): C => { const z = (c * U * U) / (SQRT3 * 11000 * ka * 1000), r = z / Math.sqrt(101); return { r, x: 10 * r }; };
  const first = (p: Project) => motorStartFigures(p).rows.find((r) => r.on === 'grid')!;
  const hand = (zq: C) => dips(add(zq, txZ(1000, 6)), cable(70, 10), motor(75, 0.8, 6).z);

  it('uses the minimum fault level of the grid, in kA or MVA', () => {
    for (const g of [grid({ faultKaMin: 5 }), grid({ faultMvaMin: SQRT3 * 11 * 5 })]) {
      const r = first(project({ gridSources: [g] })), h = hand(mvZ(5, 1));
      expect(r.busbarDipPct).toBeCloseTo(h.busbar, 6);
      expect(r.terminalDipPct).toBeCloseTo(h.terminal, 6);
    }
  });
  it('with no minimum, or one that is not weaker, the level stays the maximum', () => {
    const h = hand(mvZ(20, 1.1));
    for (const g of [grid(), grid({ faultKaMin: 20 })]) expect(first(project({ gridSources: [g] })).busbarDipPct).toBeCloseTo(h.busbar, 6);
    // Load losses give the transformer a hot resistance in the minimum case: not a weaker supply.
    const pk = (over: Partial<GridSource>) => first(project({ boards: [mdb({ sourcePkKw: 10 })], gridSources: [grid(over)] })).busbarDipPct;
    expect(pk({ faultKaMin: 5 })).toBeGreaterThan(pk({}));
  });
  it('a board below the main board sees the same weaker supply', () => {
    const below = (g: GridSource) => project({
      boards: [mdb(), { id: 'DB', name: 'D', upstreamId: 'MDB' }], gridSources: [g],
      feeders: [feeder({ id: 'I', feedsBoardId: 'DB', lengthM: 30, cableCsaMm2: 120 }), pump({ boardId: 'DB' })]
    });
    const r = first(below(grid({ faultKaMin: 5 }))), h = dips(add(add(mvZ(5, 1), txZ(1000, 6)), cable(120, 30)), cable(70, 10), motor(75, 0.8, 6).z);
    expect(r.busbarDipPct).toBeCloseTo(h.busbar, 6);
  });
  it('a typed minimum of an LV supply', () => {
    const lv = (faultKaMin?: number) => first(project({ boards: [{ id: 'MDB', name: 'M', supply: { faultKa: 30, ...(faultKaMin ? { faultKaMin } : {}) } } as Board] })).busbarDipPct;
    expect(lv(10)).toBeGreaterThan(lv());
    expect(lv(30)).toBeCloseTo(lv(), 9);
  });
  it('behind a mesh RMU the lowest level of one outage: 6.87 %, where all links in give 6.51 %', () => {
    const mesh = mvSamples().find((s) => s.file === '06-mesh.lvds')!.project;
    const p: Project = { ...mesh, feeders: [...mesh.feeders, pump({ boardId: 'MDB-01', loadKw: 160, powerFactor: 0.85, cableCsaMm2: 240 })] };
    const dip = first(p).busbarDipPct;
    expect(dip).toBeCloseTo(6.87, 2);
    const minimumBlank = { ...p, mvLinks: undefined, gridSources: p.gridSources!.map((g) => ({ ...g, faultKaMin: undefined })) };
    expect(dip).toBeGreaterThan(first(minimumBlank).busbarDipPct);
  });
});
