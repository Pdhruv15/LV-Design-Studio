import { describe, expect, it } from 'vitest';
import { C_MAX, standbyMaxZ } from './electrical';
import { faultPointResult } from './faultPoints';
import { autoCases, casesOf, faultByCase, projectForCase, runningSources } from './runningCases';
import type { Board, Feeder, Project } from '../types';

const feeder = (over: Partial<Feeder>): Feeder => ({ id: 'F', boardId: 'MDB', name: 'F', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50, ...over });
const toSub = feeder({ id: 'W1', feedsBoardId: 'SUB' });
const pump = feeder({ id: 'M1', name: 'Pump', loadType: 'motor', loadKw: 90, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 50, breakerRatingA: 200, breakerIcuKa: 36 });
const mdb = (over: Partial<Board> = {}): Board => ({ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5, ...over });
const project = (over: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', purpose: 'shortCircuit',
  gridSources: [{ id: 'G1', name: 'Ring', kv: 11, faultMva: 500 }],
  boards: [mdb({ standby: { kva: 500, parallel: true } }), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], feeders: [toSub, pump],
  faultPoints: [{ id: 'F1', boardId: 'MDB' }, { id: 'F2', boardId: 'SUB' }], ...over
});
const FP = { id: 'F1', boardId: 'MDB' };
const gridOnly = (): Project => project({ boards: [mdb(), { id: 'SUB', name: 'S', upstreamId: 'MDB' }], feeders: [toSub] });

describe('what can run', () => {
  it('lists the supply, the set and the motors', () => {
    expect(runningSources(project()).map((s) => s.key)).toEqual(['MDB:supply', 'MDB:gen', 'motors']);
    expect(runningSources(gridOnly()).map((s) => s.key)).toEqual(['MDB:supply']);
  });
});

describe('automatic cases', () => {
  it('two cases: all sources, and the weakest supply alone', () => {
    const [all, weakest, ...more] = autoCases(project());
    expect(more).toEqual([]);
    expect(all).toMatchObject({ name: 'All sources', sources: ['MDB:supply', 'MDB:gen', 'motors'] });
    expect(weakest).toMatchObject({ name: 'Weakest supply alone', sources: ['MDB:supply'] });
  });
  it('one case when there is only a grid', () => {
    expect(autoCases(gridOnly()).map((c) => c.name)).toEqual(['All sources']);
  });
  it('the weakest of two supplies is the smaller transformer', () => {
    const two = project({
      boards: [mdb(), { id: 'MDB2', name: 'M2', sourceKva: 400, sourceImpedancePct: 5 }],
      feeders: [feeder({ id: 'L2', boardId: 'MDB2' })], faultPoints: [FP, { id: 'F2', boardId: 'MDB2' }]
    });
    expect(autoCases(two)[1].sources).toEqual(['MDB2:supply']);
  });
  it('casesOf: the project own cases first', () => {
    expect(casesOf(project()).map((c) => c.id)).toEqual(['all', 'weakest']);
    const own = [{ id: 'x', name: 'Mine', sources: ['MDB:supply'] }];
    expect(casesOf(project({ runningCases: own }))).toBe(own);
  });
});

describe('a project as one case runs it', () => {
  it('the all case is the project as it is', () => {
    const p = project();
    const q = projectForCase(p, casesOf(p)[0]);
    expect(faultPointResult(q, FP).ikKa).toBeCloseTo(faultPointResult(p, FP).ikKa, 9);
    expect(faultPointResult(q, FP).ikMinKa).toBeCloseTo(faultPointResult(p, FP).ikMinKa!, 9);
  });
  it('the supply alone: no set in parallel, no motors, so a lower Ik″', () => {
    const p = project(), alone = casesOf(p)[1];
    const q = projectForCase(p, alone);
    expect(q.motorContribution).toBe(false);
    expect(q.boards[0].standby?.parallel).toBe(false);
    expect(faultPointResult(q, FP).ikKa).toBeLessThan(faultPointResult(p, FP).ikKa);
    // The minimum rule already leaves motors and the set out: the same Ik min.
    expect(faultPointResult(q, FP).ikMinKa).toBeCloseTo(faultPointResult(p, FP).ikMinKa!, 9);
  });
  it('a supply not ticked with its set ticked: the set alone feeds the board (island), by its own impedance', () => {
    const p = project(), q = projectForCase(p, { id: 'g', name: 'Generator only (island)', sources: ['MDB:gen'] });
    const z = standbyMaxZ(p.boards[0], 400)!;
    const ref = (C_MAX * 400) / Math.sqrt(3) / Math.hypot(z.r, z.x) / 1000;
    expect(faultPointResult(q, FP).ikKa).toBeCloseTo(ref, 6);
    expect(faultPointResult(q, FP).ikMinKa!).toBeLessThan(ref);
  });
  it('a supply not ticked and no set: the board is out and the mark has no result', () => {
    const q = projectForCase(project(), { id: 'n', name: 'None', sources: [] });
    expect(faultPointResult(q, FP).problem).toBeTruthy();
  });
});

describe('Ik″ max and Ik min over the cases', () => {
  it('max from all sources, min from the weakest supply alone', () => {
    const p = project(), base = faultPointResult(p, FP), alone = faultPointResult(projectForCase(p, casesOf(p)[1]), FP);
    const f = faultByCase(p).F1;
    expect(f.ikMaxKa).toBeCloseTo(base.ikKa, 9);
    expect(f.maxCase).toBe('All sources');
    expect(f.ikMaxKa).toBeGreaterThan(alone.ikKa);
    expect(f.ikMinKa).toBeCloseTo(base.ikMinKa!, 9);
    expect(f.minCase).toBe('Weakest supply alone');
  });
  it('a user case "Generator only (island)" gives the generator-only figures', () => {
    const p = project({ runningCases: [{ id: 'a', name: 'All sources', sources: ['MDB:supply', 'MDB:gen', 'motors'] }, { id: 'g', name: 'Generator only (island)', sources: ['MDB:gen'] }] });
    const island = faultPointResult(projectForCase(p, p.runningCases![1]), FP);
    const f = faultByCase(p).F1;
    expect(f.minCase).toBe('Generator only (island)');
    expect(f.ikMinKa).toBeCloseTo(island.ikMinKa!, 9);
    expect(f.maxCase).toBe('All sources');
    expect(f.ikMaxKa).toBeGreaterThan(island.ikKa);
  });
  it('a board out in one case keeps the figures of the cases where it runs', () => {
    const two = project({
      boards: [mdb(), { id: 'MDB2', name: 'M2', sourceKva: 400, sourceImpedancePct: 5 }],
      feeders: [feeder({ id: 'L2', boardId: 'MDB2' })], faultPoints: [FP]
    });
    const f = faultByCase(two).F1; // the weakest case (MDB2 alone) has no MDB
    expect(f.maxCase).toBe('All sources');
    expect(f.ikMaxKa).toBeCloseTo(faultPointResult(two, FP).ikKa, 9);
  });
});
