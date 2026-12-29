import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';
import { evaluateFeeder } from './electrical';
import { faultPointResult } from './faultPoints';
import { scNeedsSolver } from './scFromSld';
import type { Board, Feeder, Project } from '../types';

describe('fault at the end of a cable behind an in-line transformer', () => {
  const inc = (over: Partial<Feeder> = {}): Feeder => ({
    id: 'W1', boardId: 'MDB', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 95, cores: 4,
    breakerRatingA: 160, breakerIcuKa: 50, inlineTx: { sourceKva: 100, sourceImpedancePct: 4 }, ...over
  });
  const project = (f: Feeder, sub: Partial<Board> = {}): Project => ({
    name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '',
    boards: [{ id: 'MDB', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }, { id: 'SUB', name: 'S', upstreamId: 'MDB', ...sub }], feeders: [f]
  });

  it('counts a transformer with the same voltage on both sides', () => {
    // 1000 kVA 5 %, X/R 5: R = 0.0015689, X = 0.0078446 Ω; 100 kVA 4 %: |Z| = 0.064 Ω, R = 0.0125514, X = 0.0627572 Ω
    // 95 mm², 20 m: R = 0.00386, X = 0.0015 Ω. Sum R = 0.0179803, X = 0.0721018 Ω → |Z| = 0.0743099 Ω
    // 1.05 × 230.94 / 0.0743099 = 3.2632 kA
    const f = inc(), p = project(f), r = evaluateFeeder(p, f);
    expect(r.endFaultKA).toBeCloseTo(3.2632, 3);
    expect(r.endFaultKA).toBeCloseTo(faultPointResult(p, { id: 'F1', boardId: 'SUB' }).ikKa, 9);
    expect(r.breakerRatio).toBeUndefined();
  });

  it('refers the current to the breaker side when the voltages differ, as before', () => {
    const f = inc(), p = project(f, { voltageV: 208 });
    expect(evaluateFeeder(p, f).endFaultKA).toBeCloseTo((faultPointResult(p, { id: 'F1', boardId: 'SUB' }).ikKa * 208) / 400, 9);
  });
});

describe('a busbar riser in a short circuit study read by the network solver', () => {
  const riser = addG10RiserMockup(sampleProject, 'MDB-1');
  const plain: Project = { ...riser.project, purpose: 'shortCircuit', motorContribution: false, feeders: riser.project.feeders.filter((f) => !f.generation) };
  // One board at another voltage elsewhere in the network sends the study to the solver.
  const solved: Project = { ...plain, boards: [...plain.boards, { id: 'AUX', name: 'Aux', upstreamId: 'MDB-1', voltageV: 230 }] };

  it('gives every panel the same fault as the board-by-board study, maximum and minimum', () => {
    expect([scNeedsSolver(plain), scNeedsSolver(solved)]).toEqual([false, true]);
    for (const id of riser.panelIds) {
      const at = { id: 'F1', boardId: id };
      const a = faultPointResult({ ...plain, faultPoints: [at] }, at), b = faultPointResult({ ...solved, faultPoints: [at] }, at);
      expect(b.ikKa, id).toBeCloseTo(a.ikKa, 6);
      expect(b.ikMinKa, id).toBeCloseTo(a.ikMinKa!, 6);
    }
  });

  it('starts a tap-off cable at its floor: a mark along it agrees too', () => {
    const top = riser.panelIds[riser.panelIds.length - 1], inc = plain.feeders.find((f) => f.feedsBoardId === top)!;
    for (const distanceM of [0, inc.lengthM / 2, inc.lengthM]) {
      const at = { id: 'F1', feederId: inc.id, distanceM };
      const a = faultPointResult({ ...plain, faultPoints: [at] }, at), b = faultPointResult({ ...solved, faultPoints: [at] }, at);
      expect(b.ikKa, `${distanceM} m`).toBeCloseTo(a.ikKa, 6);
      expect(b.ikMinKa, `${distanceM} m`).toBeCloseTo(a.ikMinKa!, 6);
    }
  });
});
