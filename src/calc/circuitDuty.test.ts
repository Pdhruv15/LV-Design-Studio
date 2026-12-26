import { describe, expect, it } from 'vitest';
import type { Board, Feeder, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { cableView, fireView } from './circuitDuty';
import { boardDemandKw, designCurrentA } from './electrical';
import { boardPhaseKw } from './loadSchedule';
import { panelSummary } from './panelDemand';
import { boardTotals } from './summary';
import { boardDemandKva, sizeGenerator } from './sizing';
import { generatorScenario } from './scenario';
import { sizeGeneratorByBoards, sizeTransformers, txGenPlanOf } from './txGen';
import { withoutNetwork } from './network';
import { buildMdSheet } from '../docs/mdSheet';

const f = (id: string, boardId: string, loadKw: number, o: Partial<Feeder> = {}): Feeder =>
  ({ id, boardId, name: id, loadKw, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 25, cores: 4, breakerRatingA: 63, breakerIcuKa: 25, loadType: 'motor', ...o });
const b = (id: string, o: Partial<Board> = {}): Board => ({ id, name: id, ...o });
const project = (boards: Board[], feeders: Feeder[], o: Partial<Project> = {}): Project =>
  ({ ...sampleProject, boards, feeders, busRisers: undefined, ties: undefined, txGen: undefined, loadAssessment: undefined, building: undefined, info: undefined, pfc: undefined, pfcCalc: undefined, ...o });
const amps = (kw: number, p: Project) => (kw * 1000) / (Math.sqrt(3) * p.voltageV * 0.8);

const main = b('MB', { sourceKva: 500, sourceImpedancePct: 4 });
const pumps = [f('P1', 'PB', 15), f('P2', 'PB', 15), f('P3', 'PB', 15), f('P4', 'PB', 15, { standbyUnit: true })];
const pumpBoard = (o: Partial<Project> = {}) => project([main, b('PB', { upstreamId: 'MB' })], [f('F-PB', 'MB', 0, { feedsBoardId: 'PB' }), ...pumps], o);

describe('standby units', () => {
  it('a board with 3 duty and 1 standby pump has the same demand in its panel box as its feeder carries', () => {
    for (const p of [pumpBoard(), pumpBoard({ info: { mdDemandFactor: 1 } as Project['info'] })]) {
      const s = panelSummary(p, p.boards[1]);
      expect(s.tclKw).toBeCloseTo(60, 9);
      expect(s.mdlKw).toBeCloseTo(45, 9);
      expect(designCurrentA(p.feeders[0], p)).toBeCloseTo(amps(45, p), 6);
      expect(boardDemandKw(p, 'MB')).toBeCloseTo(45, 9);
      const r = boardPhaseKw(p, 'MB');
      expect(r.R + r.Y + r.B).toBeCloseTo(45, 9);
    }
  });
  it('its own cable carries its full load, whatever demand factor is typed', () => {
    const p = pumpBoard();
    expect(designCurrentA({ ...pumps[3], demandFactor: 0 }, p)).toBeCloseTo(amps(15, p), 6);
  });
  it('a standby unit alone on its board still sizes the feeder of that board, but is not demand', () => {
    const p = project([main, b('PA', { upstreamId: 'MB' }), b('PS', { upstreamId: 'MB' })],
      [f('F-A', 'MB', 0, { feedsBoardId: 'PA' }), f('F-S', 'MB', 0, { feedsBoardId: 'PS' }), f('A', 'PA', 30), f('S', 'PS', 30, { standbyUnit: true })]);
    expect(designCurrentA(p.feeders[1], p)).toBeCloseTo(amps(30, p), 6);
    expect(boardDemandKw(p, 'MB')).toBeCloseTo(30, 9);
  });
  it('the MD form lists it with no maximum demand, and the rows add up', () => {
    const sheet = buildMdSheet(pumpBoard(), 'PB');
    const tcl = sheet.keys.indexOf('tcl'), mdl = sheet.keys.indexOf('mdl'), rem = sheet.keys.indexOf('remarks');
    const rows = sheet.rows.map((r, i) => ({ r, d: sheet.data[i] })).filter((x) => x.r.type === 'feeder').map((x) => x.d);
    expect(rows.map((r) => Number(r[tcl]))).toEqual([15, 15, 15, 15]);
    expect(rows.map((r) => Number(r[mdl]))).toEqual([15, 15, 15, 0]);
    expect(rows[3][rem]).toBe('STANDBY UNIT');
    expect(Number(sheet.totals[tcl])).toBe(60);
    expect(Number(sheet.totals[mdl])).toBe(45);
  });
});

describe('loads that run only in a fire', () => {
  const boards = [main, b('FB', { upstreamId: 'MB' })];
  const feeders = [f('F-FB', 'MB', 0, { feedsBoardId: 'FB' }), f('N', 'MB', 300), f('N2', 'FB', 10), f('FP', 'FB', 90, { fireOnly: true, demandFactor: 0.1 })];
  const p = project(boards, feeders);

  it('are connected load, not normal demand', () => {
    expect(boardTotals(p, 'MB')).toMatchObject({ connectedKw: 400, demandKw: 310 });
    expect(panelSummary(p, p.boards[1]).mdlKw).toBeCloseTo(10, 9);
  });
  it('size their cable and every feeder above them in full, past a board diversity factor', () => {
    expect(designCurrentA(feeders[3], p)).toBeCloseTo(amps(90, p), 6);
    expect(designCurrentA(feeders[0], p)).toBeCloseTo(amps(100, p), 6);
    const q = project([main, b('FB', { upstreamId: 'MB', mdDemandFactor: 0.5 })], feeders, { panelDiversityInIb: true });
    expect(designCurrentA(feeders[0], q)).toBeCloseTo(amps(5 + 90, q), 6);
  });
  it('a board with only fire loads shows them as its own demand, not in the board above', () => {
    const q = project(boards, feeders.filter((x) => x.id !== 'N2'));
    expect(panelSummary(q, q.boards[1])).toMatchObject({ tclKw: 90, mdlKw: 90 });
    expect(panelSummary(q, q.boards[0]).mdlKw).toBeCloseTo(300, 9);
    expect(Number(buildMdSheet(q, 'FB').form.maxDemandKw)).toBeCloseTo(90, 9);
  });
  it('the transformer is sized on the normal demand and checked with the fire loads', () => {
    const row = sizeTransformers(p, { ...txGenPlanOf(p), includePfc: false })[0];
    expect(row.demandKw).toBeCloseTo(310, 9);
    expect(row.fire).toMatchObject({ fireKw: 90 });
    expect(row.fire!.kva).toBeCloseTo(500, 6);
    expect(row.fire!.ok).toBe(500 <= row.recommendedKva! * row.split + 1e-6);
    expect(sizeTransformers(pumpBoard())[0].fire).toBeUndefined();
  });
  it('count in full on the generator, a standby unit does not', () => {
    const g = project([main, b('FB', { upstreamId: 'MB', standby: { kva: 200 } as Board['standby'] })], [...feeders, f('SP', 'FB', 40, { standbyUnit: true })]);
    expect(sizeGenerator(g).demandKw).toBeCloseTo(100, 9);
    expect(sizeGeneratorByBoards(g).demandKw).toBeCloseTo(100, 9);
    expect(generatorScenario(g).generators[0].demandKva).toBeCloseTo(125, 6);
    // Not backed by a set: still an essential circuit.
    expect(sizeGenerator(p).essential.map((x) => x.id)).toEqual(['FP']);
  });
  it('gives the same figures without the network index', () => {
    const run = () => [designCurrentA(feeders[0], p), boardDemandKva(fireView(p), 'MB'), boardDemandKw(cableView(p), 'MB')];
    expect(withoutNetwork(run)).toEqual(run());
  });
});

it('a project with neither keeps its own object: nothing is worked out twice', () => {
  const p = project([main], [f('A', 'MB', 10)]);
  expect(cableView(p)).toBe(p);
  expect(fireView(p)).toBe(p);
});
