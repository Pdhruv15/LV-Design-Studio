import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { diversityWarning } from '../engines/opendss/exportDss';
import type { Board, Feeder, Project } from '../types';
import { sizeRiser, type BusRiser } from './busbar';
import { boardDemandKw, designCurrentA } from './electrical';
import { boardPhaseKw, boardPhasePQ } from './loadSchedule';
import { withoutNetwork } from './network';
import { connectedPhaseKw, panelSummary, sum } from './panelDemand';
import { planPfc } from './pfc';
import { runCalculations, staleStudies } from './runs';
import { boardTotals } from './summary';
import { sizeTransformers } from './txGen';
import { unbalancedFlow } from './unbalancedFlow';

const way = (id: string, boardId: string, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.8, lengthM: 20, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 36, breakerType: 'MCCB', ...more
} as Feeder);
const FLOORS = [1, 2, 3, 4];
/** TX (1,000 kVA) → MDB → MP: four floor boards of 40 kW on a busbar riser with 0.75 between them, and a 50 kW load of MP's own. */
const project = (riser: Partial<BusRiser> = {}, more: Partial<Project> = {}, feeders: Feeder[] = []): Project => ({
  ...sampleProject, designReference: undefined, info: undefined, drawingSet: undefined, ties: [], building: undefined, pfc: undefined,
  boards: [{ id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'MP', name: 'Panel', kind: 'MDB', upstreamId: 'MDB' },
    ...FLOORS.map((n) => ({ id: `F${n}`, name: `Floor ${n}`, kind: 'SMDB', upstreamId: 'MP' }))] as Board[],
  feeders: [way('IN', 'MDB', { feedsBoardId: 'MP' }), way('OWN', 'MP', { loadKw: 50 }),
    ...FLOORS.flatMap((n) => [way(`T${n}`, 'MP', { feedsBoardId: `F${n}` }), way(`L${n}`, `F${n}`, { loadKw: 40 })]), ...feeders],
  busRisers: [{ id: 'R1', name: 'Riser', sourceBoardId: 'MP', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 0, elementM: 3, elbows: 0, diversity: 0.75,
    floors: FLOORS.map((n) => ({ id: `${n}`, name: `L${n}`, boardId: `F${n}` })), ...riser }],
  ...more
} as Project);
const kw = (p: Project, id: string) => [boardTotals(p, id).demandKw, boardDemandKw(p, id), sum(boardPhaseKw(p, id)), (['R', 'Y', 'B'] as const).reduce((a, x) => a + boardPhasePQ(p, id)[x].p, 0)];
const all = (p: Project, id: string, want: number) => { for (const v of kw(p, id)) expect(v).toBeCloseTo(want, 6); };
const on = { diversityInSource: true };

describe('diversity between the floors of a busbar riser in its source board', () => {
  it('is left out unless ticked', () => {
    all(project(), 'MP', 210); // 50 + 4 × 40
    all(project(), 'MDB', 210);
  });

  it('lowers the source board and every board above it, the same in each demand figure', () => {
    const p = project(on);
    all(p, 'MP', 170); // 50 + 0.75 × 160
    all(p, 'MDB', 170);
    withoutNetwork(() => { all(p, 'MP', 170); all(p, 'MDB', 170); });
    expect(boardTotals(p, 'MP').demandKvar).toBeCloseTo(170 * 0.75, 6); // PF 0.80
    expect(sum(connectedPhaseKw(p, 'MP'))).toBeCloseTo(210, 6);
    expect(panelSummary(p, p.boards[1]).mdlKw).toBeCloseTo(170, -0.5);
    const tx = sizeTransformers(p).find((r) => r.board.id === 'MDB')!;
    expect(tx.demandKw).toBeCloseTo(170, 6);
    expect(tx.breakdown.reduce((t, x) => t + x.kva, 0)).toBeCloseTo(212.5, 6);
    const inc = (x: Project) => designCurrentA(x.feeders.find((f) => f.id === 'IN')!, x);
    expect(inc(p) / inc(project())).toBeCloseTo(170 / 210, 6);
  });

  it('keeps the floors, their tap-offs and the busbar riser as they were', () => {
    const a = project(), b = project(on);
    for (const n of FLOORS) all(b, `F${n}`, 40);
    const [ra, rb] = [a, b].map((p) => sizeRiser(p, p.busRisers![0]));
    expect(rb.demandKw).toBeCloseTo(120, 6);
    expect({ ...rb, riser: 0, notes: 0 }).toEqual({ ...ra, riser: 0, notes: 0 });
    expect(rb.notes.filter((n) => !ra.notes.includes(n))).toEqual(['This diversity also counts in the maximum demand of MP']);
    const t = (p: Project) => designCurrentA(p.feeders.find((f) => f.id === 'T1')!, p);
    expect(t(b)).toBeCloseTo(t(a), 9);
  });

  it('takes the diversity the riser is sized with, and none above 1', () => {
    all(project({ ...on, diversity: undefined, diversityRule: 'iec' }), 'MP', 50 + 0.8 * 160); // 4 tap-offs
    all(project({ ...on, diversity: undefined }), 'MP', 210); // as the MD forms: 1.0
    all(project({ ...on, diversity: 1.2 }), 'MP', 210);
    all(project({ ...on, diversity: 0 }), 'MP', 210);
    all(project({ ...on, sourceBoardId: 'MDB' }), 'MP', 210); // the boards are not fed from there
  });

  it('is the diversity and the phases of the riser itself, whatever its floors are', () => {
    const PH = ['R', 'Y', 'B'] as const, floor = (id: string, boardId?: string, more = {}) => ({ id, name: id, boardId, ...more });
    const own = FLOORS.map((n) => floor(`${n}`, `F${n}`));
    const cases: [string, BusRiser['floors'], number][] = [
      ['four boards', own, 0.8],
      ['a board again on another floor', [...own, floor('5', 'F1'), floor('6', 'F2')], 0.8], // not 0.7 for six
      ['a floor whose board is gone', [...own, floor('5', 'GONE'), floor('6', 'GONE')], 0.8],
      ['a board gone, with kW typed', [...own, floor('5', 'GONE', { kw: 10 }), floor('6', 'GONE', { kw: 10 })], 0.7],
      ['floors with typed loads', [...own, floor('5', undefined, { kw: 10 }), floor('6', undefined, { kw: 10 })], 0.7],
      ['a repeated floor', [...own.slice(1), floor('1', 'F1', { count: 3 })], 0.7]
    ];
    for (const phases of [[], ['R', 'R', 'R', 'R'], ['R', 'Y', 'B', 'R']] as const) for (const [name, floors, want] of cases) {
      const p = project({ ...on, diversity: undefined, diversityRule: 'iec', floors });
      if (phases.length) p.feeders = p.feeders.map((f) => (/^[TL]\d$/.test(f.id) ? { ...f, cores: 2, phase: phases[+f.id[1] - 1] } : f));
      const s = sizeRiser(p, p.busRisers![0]);
      expect(s.diversity, name).toBe(want);
      all(p, 'MP', 50 + want * 160);
      // The most loaded phase of the source board, less its own balanced load, is that of the riser (same loads on both).
      if (floors.every((f) => f.boardId && !('kw' in f) && !('count' in f))) {
        const pq = boardPhasePQ(p, 'MP');
        const worst = Math.max(...PH.map((ph) => Math.hypot(pq[ph].p - 50 / 3, pq[ph].q - (50 * 0.75) / 3)));
        expect((worst * 1000) / (p.voltageV / Math.sqrt(3)), `${name} ${phases.join()}`).toBeCloseTo(s.designA, 6);
      }
    }
  });

  it('is left out where the riser cannot be calculated for its diversity', () => {
    const floors = FLOORS.map((n) => ({ id: `${n}`, name: `L${n}`, boardId: `F${n}`, ...(n === 1 ? { count: NaN } : {}) }));
    const p = project({ ...on, diversity: undefined, diversityRule: 'iec', floors });
    expect(sizeRiser(p, p.busRisers![0]).invalid).toBe(true);
    all(p, 'MP', 210);
    all(project({ ...on, diversity: NaN }), 'MP', 210);
  });

  it('counts with the factor typed on the board where that is in use, each once', () => {
    const p = project(on, { panelDiversityInIb: true });
    p.boards[1].mdDemandFactor = 0.9;
    all(p, 'MP', 153); // 0.9 × 170
    all(p, 'MDB', 153);
  });

  it('leaves fire-only loads in full', () => {
    const p = project(on, { fireMode: true }, [way('Smoke', 'F1', { loadKw: 20, fireOnly: true })]);
    all(p, 'MP', 190);
  });

  it('counts in the load flow and the power factor correction', () => {
    const source = (p: Project) => { const f = unbalancedFlow(p); expect(f.converged).toBe(true); return f; };
    const a = JSON.stringify(source(project())), b = JSON.stringify(source(project(on)));
    expect(b).not.toBe(a);
    const main = (p: Project) => planPfc(p, { strategy: 'central', boards: [], remainder: true, stepKvar: 5, detuning: 'auto', minKw: 11, lightLoadPct: 30 }).totalKvar;
    expect(main(project(on))).toBeLessThan(main(project()));
  });

  it('asks for a new run of the circuit checks when ticked, not for older results', () => {
    const p = project(), run = runCalculations(p);
    expect(staleStudies(run, { ...p, busRisers: p.busRisers!.map((r) => ({ ...r, name: 'Riser A' })) })).not.toContain('checks');
    expect(staleStudies(run, project(on))).toContain('checks');
  });

  it('is named in the OpenDSS export, which takes the loads in full', () => {
    expect(diversityWarning(project())).toBeUndefined();
    expect(diversityWarning(project(on))).toContain('MP');
  });
});
