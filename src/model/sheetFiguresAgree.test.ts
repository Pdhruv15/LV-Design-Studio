import { describe, expect, it } from 'vitest';
import { boardPhaseKw } from '../calc/loadSchedule';
import { boardTotals } from '../calc/summary';
import { phaseBalance } from '../calc/phaseBalance';
import { buildBom } from '../calc/bom';
import { buildLoadScheduleHtml, scheduleTable } from '../docs/loadScheduleDoc';
import { cableLines } from '../diagram/panelLabels';
import { cableBuildText, feederBuild } from './cableRefs';
import { earthConductorOf } from './earthingPlan';
import { groupPanelConductors } from './earthRiser';
import { phaseTag } from './phases';
import type { Board, Feeder, Project } from '../types';

/** Made-up network: a main board, a sub-main and a single-phase flat board with a typed diversity. */
const fd = (id: string, boardId: string, p: Partial<Feeder> = {}) => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 25, ...p
}) as Feeder;
const boards: Board[] = [
  { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 500 },
  { id: 'SM', name: 'Floor', kind: 'SMDB', upstreamId: 'MDB' },
  { id: 'DB-A', name: 'Flat', kind: 'DB', upstreamId: 'SM', mdDemandFactor: 0.5 }
];
const feeders = [
  fd('F1', 'MDB', { feedsBoardId: 'SM', cableCsaMm2: 120, parallel: 2 }),
  fd('F2', 'SM', { feedsBoardId: 'DB-A', cores: 2, phase: 'R' }),
  ...[1, 2].map((n) => fd(`DB-A-R${n}`, 'DB-A', { cores: 2, phase: 'R', way: n, loadKw: 4, cableCsaMm2: 4, breakerRatingA: 32 }))
];
const project = { id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', panelDiversityInIb: true, boards, feeders } as unknown as Project;
const sum = (k: Record<'R' | 'Y' | 'B', number>) => k.R + k.Y + k.B;

describe('a flat board on a single-phase supply', () => {
  it('applies the board\'s own diversity to its demand per phase, as the network does', () => {
    expect(sum(boardPhaseKw(project, 'DB-A'))).toBeCloseTo(4, 6);
    for (const b of ['DB-A', 'SM', 'MDB']) expect(sum(boardPhaseKw(project, b))).toBeCloseTo(boardTotals(project, b).demandKw, 6);
  });

  it('prints its supply as 1-phase 230 V, its own demand and no phase imbalance', () => {
    const t = scheduleTable(project, 'DB-A');
    expect(t.title).toContain('(1-phase, 230 V)');
    expect(t.foot![1].slice(-1)[0]).toBe('Total 4,000 W');
    expect(t.foot![1][0]).not.toContain('imbalance');
    const html = buildLoadScheduleHtml(project, 'DB-A');
    expect(html).toContain('( 1 - Phase, 230 V )');
    expect(html).not.toContain('imbalance');
    expect(scheduleTable(project, 'SM').title).toContain('(3-phase, 400 V)');
  });

  it('is left out of the phase balance check, and its feeder shows its phase', () => {
    expect(phaseBalance(project, 'DB-A')).toMatchObject({ unbalancePct: 0, singlePhase: true, status: 'ok' });
    expect(phaseBalance(project, 'SM').unbalancePct).toBeGreaterThan(100);
    expect(phaseTag(feeders[1])).toBe('R');
    expect(phaseTag(feeders[0])).toBe('RYB');
  });
});

describe('cables and earth conductors', () => {
  it('gives each parallel run its own protective conductor', () => {
    expect(cableLines(project, feeders[0]).join(' ')).toMatch(/^2×4C 120mm².*\+2×1C \d+mm² ECC/);
    expect(cableBuildText(feederBuild(project, feeders[0]))).toMatch(/^2x4C 120mm².* \+ 2x1C \d+mm²/);
    expect(groupPanelConductors([{ board: boards[1], feeder: feeders[0], cpcMm2: 70 }])).toEqual([{ mm2: 70, count: 2 }]);
  });

  it('takes the main board\'s earth conductor from the earthing schematic unless one is typed', () => {
    expect(earthConductorOf(project, boards[0])).toBe(70);
    const plan = { ...project, earthingPlan: { conductorMm2: 95 } } as Project;
    expect(earthConductorOf(plan, boards[0])).toBe(95);
    expect(earthConductorOf(plan, { ...boards[0], earthing: { conductorMm2: 120 } })).toBe(120);
    expect(buildBom(plan).some((l) => /earth conductor 1C × 95 mm²/.test(l.description))).toBe(true);
  });
});
