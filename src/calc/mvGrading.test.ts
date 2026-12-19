import { describe, expect, it } from 'vitest';
import { newProject, type Board, type MvRelay, type Project } from '../types';
import {
  formatFusePoints,
  fuseTimeS,
  lvBreakerTimeAtS,
  mvGradingChains,
  parseFusePoints,
  relayEarthTimeS,
  relayTimeS
} from './mvGrading';

function sampleGradingProject(patch: Partial<Project> = {}): Project {
  const base = newProject('MV Grading');
  return {
    ...base,
    voltageV: 415,
    gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250 }],
    rmus: [{
      name: 'RMU-1',
      config: 'RRT',
      sourceId: 'GRID-1',
      tOff: 'vcb',
      relay: { ctRatio: '100/5', curve: 'SI', pickupA: 70, tms: 0.2, highSetA: 1300, highSetDelayS: 0.05 }
    }],
    boards: [{
      id: 'MDB-1',
      name: 'MDB-1',
      kind: 'MDB',
      rmu: 'RMU-1',
      sourceKva: 1000,
      sourceImpedancePct: 5,
      vectorGroup: 'Dyn11',
      ratedCurrentA: 1600,
      incomerDevice: 'ACB',
      incomerBreaker: { icuKa: 50, isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' }
    }],
    feeders: [],
    ...patch
  };
}

describe('relayTimeS and relayEarthTimeS (IEC 60255-151)', () => {
  it('matches hand-worked SI values and returns undefined at or below pickup', () => {
    const r: MvRelay = { curve: 'SI', pickupA: 70, tms: 0.2 };
    expect(relayTimeS(r, 70)).toBeUndefined();
    expect(relayTimeS(r, 50)).toBeUndefined();
    expect(relayTimeS(r, 1015)!).toBeCloseTo(0.51, 2);
    expect(relayTimeS(r, 630)!).toBeCloseTo(0.62, 2);
  });

  it('computes VI, EI, LTI and DT curves', () => {
    expect(relayTimeS({ curve: 'VI', pickupA: 100, tms: 0.2 }, 1000)!).toBeCloseTo(0.3, 4);
    expect(relayTimeS({ curve: 'EI', pickupA: 100, tms: 0.2 }, 1000)!).toBeCloseTo(16 / 99, 4);
    expect(relayTimeS({ curve: 'LTI', pickupA: 100, tms: 0.2 }, 1000)!).toBeCloseTo(24 / 9, 4);
    expect(relayTimeS({ curve: 'DT', pickupA: 100, tms: 0.5 }, 100)).toBeUndefined();
    expect(relayTimeS({ curve: 'DT', pickupA: 100, tms: 0.5 }, 101)).toBe(0.5);
    expect(relayTimeS({ curve: 'DT', pickupA: 100, tms: 0.5 }, 2000)).toBe(0.5);
  });

  it('cuts to high-set delay at and above highSetA (default 0.05 s)', () => {
    const r: MvRelay = { curve: 'SI', pickupA: 70, tms: 0.2, highSetA: 1300, highSetDelayS: 0.05 };
    expect(relayTimeS(r, 1015)!).toBeCloseTo(0.51, 2);
    expect(relayTimeS(r, 1300)).toBe(0.05);
    expect(relayTimeS(r, 5000)).toBe(0.05);
    expect(relayTimeS({ curve: 'SI', pickupA: 70, tms: 0.2, highSetA: 1300 }, 1500)).toBe(0.05);
  });

  it('evaluates earth-fault curves with earthCurve fallback', () => {
    const r: MvRelay = { curve: 'SI', earthPickupA: 20, earthTms: 0.1 };
    expect(relayEarthTimeS(r, 20)).toBeUndefined();
    expect(relayEarthTimeS(r, 200)!).toBeCloseTo(0.1 * 0.14 / (Math.pow(10, 0.02) - 1), 4);
    expect(relayEarthTimeS({ earthCurve: 'DT', earthPickupA: 30, earthTms: 0.4 }, 300)).toBe(0.4);
  });
});

describe('fuseTimeS and fuse point parsing', () => {
  it('uses generic MV fuse approximation with no trip below 2 × In and 0.01 s floor', () => {
    expect(fuseTimeS(100, 199)).toBe(Infinity);
    expect(fuseTimeS(100, 250)).toBeCloseTo(10, 4);
    expect(fuseTimeS(100, 790.57)).toBeCloseTo(0.1, 2);
    expect(fuseTimeS(100, 1500)).toBe(0.01);
  });

  it('interpolates log-log and extrapolates along end segments when ≥ 2 typed points are given', () => {
    const pts = parseFusePoints('200 : 10, 500 : 0.1')!;
    expect(pts).toEqual([{ a: 200, s: 10 }, { a: 500, s: 0.1 }]);
    expect(formatFusePoints(pts)).toBe('200 : 10, 500 : 0.1');
    // Geometric midpoint √(200 × 500) ≈ 316.23 A → √(10 × 0.1) = 1.0 s
    expect(fuseTimeS(100, Math.sqrt(200 * 500), pts)).toBeCloseTo(1.0, 3);
    expect(fuseTimeS(100, 200, pts)).toBeCloseTo(10, 4);
    expect(fuseTimeS(100, 500, pts)).toBeCloseTo(0.1, 4);
    // Extrapolation below first point and above last point (clamped ≥ 0.01 s)
    expect(fuseTimeS(100, 150, pts)).toBeGreaterThan(10);
    expect(fuseTimeS(100, 1000, pts)).toBe(0.01);
  });
});

describe('lvBreakerTimeAtS', () => {
  const board: Board = {
    id: 'MDB-1',
    name: 'MDB-1',
    ratedCurrentA: 1600,
    protection: { irSetting: 0.9 },
    incomerBreaker: { isdMultiple: 6, tsdS: 0.1, iiMultiple: 12 }
  };

  it('returns 0.02 s in instantaneous, tsdS in short-time, and undefined in long-time region', () => {
    const ir = 1600 * 0.9; // 1440 A
    expect(lvBreakerTimeAtS(board, 5 * ir)).toBeUndefined();
    expect(lvBreakerTimeAtS(board, 6 * ir)).toBe(0.1);
    expect(lvBreakerTimeAtS(board, 12 * ir)).toBe(0.02);
    // With iiMultiple 'off', high currents stay in short-time region
    const noIi: Board = { ...board, incomerBreaker: { isdMultiple: 6, tsdS: 0.1, iiMultiple: 'off' } };
    expect(lvBreakerTimeAtS(noIi, 25000)).toBe(0.1);
  });
});

describe('mvGradingChains', () => {
  it('passes G1, G2, G3 and G5 for the 1000 kVA 11/0.415 kV VCB relay + LV ACB chain', () => {
    const p = sampleGradingProject();
    const chains = mvGradingChains(p);
    expect(chains).toHaveLength(1);
    const ch = chains[0];
    expect(ch.tx.kva).toBe(1000);
    expect(ch.tx.mvKv).toBe(11);
    expect(ch.tx.lvKv).toBeCloseTo(0.415, 4);
    expect(ch.tx.flcMvA).toBeCloseTo(52.49, 2);
    expect(ch.faults.lvMaxKaAtMv!).toBeGreaterThan(0.95);
    expect(ch.faults.lvMaxKaAtMv!).toBeLessThan(1.15);

    const g1 = ch.checks.find((c) => c.label.startsWith('G1'))!;
    const g2 = ch.checks.find((c) => c.label.startsWith('G2'))!;
    const g3 = ch.checks.find((c) => c.label.startsWith('G3'))!;
    const g5 = ch.checks.find((c) => c.label.startsWith('G5'))!;
    expect(g1.status).toBe('ok');
    expect(g1.text).toBe('630 A (12 × FLC): 0.62 s (> 0.1 s)');
    expect([g1.device, g1.at, g1.value, g1.limit]).toEqual(['RMU-1 tee-off relay', '630 A (12 × FLC)', '0.62 s', '> 0.1 s']);
    expect(g3.device).toBe('RMU-1 tee-off relay / MDB-1 main breaker');
    expect(g3.limit).toBe('≥ 0.4 s');
    expect(g5.at).toBe('I> 70 A');
    expect(g5.value).toMatch(/^1\.33 × FLC · min fault \d+(\.\d+)? × I>$/);
    expect(g2.status).toBe('ok');
    expect(g3.status).toBe('ok');
    expect(g5.status).toBe('ok');
  });

  it('flags G4 bad with network operator note when upstream relay is too close', () => {
    const p = sampleGradingProject({
      gridSources: [{
        id: 'GRID-1',
        name: 'GRID-1',
        kv: 11,
        faultMva: 250,
        upstreamRelay: { curve: 'SI', pickupA: 400, tms: 0.1 }
      }]
    });
    const ch = mvGradingChains(p)[0];
    const g4 = ch.checks.find((c) => c.label.startsWith('G4'))!;
    expect(g4.status).toBe('bad');
    expect(g4.text).toContain('— ask the network operator');
    expect(g4.device).toBe('GRID-1 upstream / RMU-1 tee-off relay');
    expect(g4.limit).toBe('≥ 0.3 s');
    expect(g4.at).toMatch(/ kA$/);
  });

  it('checks G4 and G5 with MV incomer relay against sum of FLCs on that grid', () => {
    const base = sampleGradingProject();
    const p: Project = {
      ...base,
      gridSources: [{
        ...base.gridSources![0],
        incomerRelay: { ctRatio: '400/5', curve: 'SI', pickupA: 200, tms: 0.25 },
        upstreamRelay: { curve: 'SI', pickupA: 400, tms: 0.6 }
      }],
      boards: [
        base.boards[0],
        { ...base.boards[0], id: 'MDB-2', name: 'MDB-2' }
      ]
    };
    const ch = mvGradingChains(p)[0];
    const g4Inc = ch.checks.find((c) => c.label === 'G4 Grading (incomer / tee-off)')!;
    const g4Up = ch.checks.find((c) => c.label === 'G4 Grading (upstream / incomer)')!;
    const g5Inc = ch.checks.find((c) => c.label === 'G5 Pick-up (incomer)')!;
    expect(g4Inc.status).toBe('ok');
    expect(g4Up.status).toBe('ok');
    expect(g5Inc.status).toBe('ok');
  });

  it('shows G6 and no G5 for a fuse tee-off chain', () => {
    const p = sampleGradingProject({
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 100 }]
    });
    const ch = mvGradingChains(p)[0];
    const g6 = ch.checks.find((c) => c.label.startsWith('G6'))!;
    expect(g6.status).toBe('ok');
    expect(ch.checks.some((c) => c.label.startsWith('G5'))).toBe(false);

    // Oversized fuse warns on G6
    const big = sampleGradingProject({
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 200 }]
    });
    expect(mvGradingChains(big)[0].checks.find((c) => c.label.startsWith('G6'))!.status).toBe('warn');
  });

  it('checks G7 earth fault pick-up and earth grading when earthFaultA and earthPickupA exist', () => {
    const p = sampleGradingProject({
      gridSources: [{
        id: 'GRID-1',
        name: 'GRID-1',
        kv: 11,
        faultMva: 250,
        earthFaultA: 300,
        mvNeutral: 'resistance',
        upstreamRelay: { curve: 'SI', earthPickupA: 60, earthTms: 0.3 }
      }],
      rmus: [{
        name: 'RMU-1',
        config: 'RRT',
        sourceId: 'GRID-1',
        tOff: 'vcb',
        relay: { curve: 'SI', pickupA: 70, tms: 0.2, earthPickupA: 30, earthTms: 0.1 }
      }]
    });
    const ch = mvGradingChains(p)[0];
    const g7Pickup = ch.checks.find((c) => c.label.includes('G7 Earth fault pick-up (tee-off)'))!;
    const g7Grade = ch.checks.find((c) => c.label === 'G7 Earth grading (upstream / tee-off)')!;
    expect(g7Pickup.status).toBe('ok');
    expect(g7Pickup.text).toContain('Dyn: LV earth faults not seen on MV');
    expect(g7Grade.status).toBe('ok');
  });

  it('returns no checks for a chain without any protection data', () => {
    const p = sampleGradingProject({
      rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1' }]
    });
    const chains = mvGradingChains(p);
    expect(chains).toHaveLength(1);
    expect(chains[0].checks).toEqual([]);
  });
});
