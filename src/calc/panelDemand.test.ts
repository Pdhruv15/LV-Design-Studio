import { describe, expect, it } from 'vitest';
import type { Feeder, Project } from '../types';
import { boardSummary } from './summary';
import { connectedPhaseKw, panelSummary, sum } from './panelDemand';

const feeder = (id: string, boardId: string, patch: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 95, cores: 4, breakerRatingA: 250, breakerIcuKa: 50, ...patch
});

const base = (patch: Partial<Project>): Project => ({
  name: 'Panel demand', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', boards: [], feeders: [], ...patch
});

describe('panel TCL and MDL agree with the board demand', () => {
  it('counts a recorded maximum demand on a board with no outgoing ways', () => {
    const p = base({ boards: [{ id: 'MDB-1', name: 'MDB', ratedCurrentA: 1600, existing: { recordedKva: 640 / 0.9, powerFactor: 0.9 } }] });
    const b = p.boards[0];
    const ps = panelSummary(p, b);
    expect(boardSummary(p, b).demandKw).toBeCloseTo(640, 2);
    expect(ps.tclKw).toBeCloseTo(640, 2);
    expect(ps.df).toBe(1);
    expect(ps.mdlKw).toBeCloseTo(640, 2);
  });

  it('balances the recorded load over the three phases', () => {
    const p = base({ boards: [{ id: 'MDB-1', name: 'MDB', existing: { recordedKva: 300, powerFactor: 1 } }] });
    const ph = connectedPhaseKw(p, 'MDB-1');
    expect(ph.R).toBeCloseTo(100, 6);
    expect(ph.Y).toBeCloseTo(100, 6);
    expect(ph.B).toBeCloseTo(100, 6);
  });

  it('adds new load on top of the reading without counting the existing circuits below it again', () => {
    const p = base({
      boards: [
        { id: 'MDB-1', name: 'MDB', existing: { recordedKva: 600, powerFactor: 0.9 } },
        { id: 'SMDB-OLD', name: 'Old', upstreamId: 'MDB-1', existing: { recordedKva: 200 } },
        { id: 'SMDB-NEW', name: 'New', upstreamId: 'MDB-1' }
      ],
      feeders: [
        feeder('OLD-DIRECT', 'MDB-1', { loadKw: 80, existing: true }),
        feeder('INC-OLD', 'MDB-1', { feedsBoardId: 'SMDB-OLD', existing: true }),
        feeder('OLD-LOAD', 'SMDB-OLD', { loadKw: 150, existing: true }),
        feeder('INC-NEW', 'MDB-1', { feedsBoardId: 'SMDB-NEW' }),
        feeder('NEW-LOAD', 'SMDB-NEW', { loadKw: 162 })
      ]
    });
    const mdb = p.boards[0];
    expect(sum(connectedPhaseKw(p, 'MDB-1'))).toBeCloseTo(0.9 * 600 + 162, 3);
    expect(boardSummary(p, mdb).connectedKw).toBeCloseTo(sum(connectedPhaseKw(p, 'MDB-1')), 3);
    // The old sub-board on its own still shows its reading.
    expect(sum(connectedPhaseKw(p, 'SMDB-OLD'))).toBeCloseTo(0.9 * 200, 3);
  });

  it('is unchanged for boards without a recorded demand', () => {
    const p = base({
      boards: [{ id: 'MDB-1', name: 'MDB' }],
      feeders: [feeder('A', 'MDB-1', { loadKw: 100, demandFactor: 0.8 }), feeder('B', 'MDB-1', { loadKw: 30, cores: 2, phase: 'R' })]
    });
    const ph = connectedPhaseKw(p, 'MDB-1');
    expect(ph.R).toBeCloseTo(100 / 3 + 30, 6);
    expect(sum(ph)).toBeCloseTo(130, 6);
  });
});
