import { describe, expect, it } from 'vitest';
import { newProject, type Project } from '../types';
import { mvGradingChains, relayTimeS } from './mvGrading';
import { gradingChartSvg, mvGradingChart } from './mvGradingChart';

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


describe('mvGradingChart', () => {
  it('draws the tee-off relay and LV breaker referred to MV, with inrush, withstand and fault lines', () => {
    const p = sampleGradingProject({
      gridSources: [{ id: 'GRID-1', name: 'GRID-1', kv: 11, faultMva: 250, upstreamRelay: { curve: 'SI', pickupA: 400, tms: 0.1 } }]
    });
    const chain = mvGradingChains(p)[0];
    const chart = mvGradingChart(p, chain);
    expect(chart.title).toBe('RMU-1 → 1,000 kVA Dyn11 → MDB-1');
    expect(chart.curves.map((c) => c.label)).toEqual([
      'MDB-1 main breaker (referred to 11 kV)',
      'RMU-1 tee-off relay',
      "GRID-1 upstream relay (operator's setting)"
    ]);
    // Every relay point lies on the IEC curve.
    const tee = chart.curves[1];
    for (const pt of tee.points) expect(pt.s).toBeCloseTo(Math.max(relayTimeS(p.rmus![0].relay!, pt.a)!, 0.01), 6);
    // LV breaker: Isd 6 × 1600 A = 9.6 kA at LV = 362 A at 11 kV, short-time 0.1 s.
    const lv = chart.curves[0].points;
    expect(lv[0].a).toBeCloseTo(9600 * 0.415 / 11, 1);
    expect(lv[1].s).toBe(0.1);
    expect(chart.markers.map((m) => m.label)).toEqual(['Inrush 12 × FLC, 0.1 s', 'Transformer withstand 2 s']);
    expect(chart.markers[0].a).toBeCloseTo(630, 0);
    expect(chart.faults).toHaveLength(2);
  });

  it('draws a fuse tee-off and leaves out devices that are not entered', () => {
    const p = sampleGradingProject({ rmus: [{ name: 'RMU-1', config: 'RRT', sourceId: 'GRID-1', tOff: 'fuse', fuseA: 100 }] });
    const chart = mvGradingChart(p, mvGradingChains(p)[0]);
    expect(chart.curves.map((c) => c.label)).toEqual(['MDB-1 main breaker (referred to 11 kV)', 'RMU-1 tee-off fuse 100 A']);
    expect(chart.curves[1].points[0].a).toBeGreaterThan(200);
  });

  it('prints black and white SVG in currentColor with a legend entry per curve', () => {
    const p = sampleGradingProject();
    const svg = gradingChartSvg(mvGradingChart(p, mvGradingChains(p)[0]));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('Current (A) at 11 kV');
    expect(svg).toContain('RMU-1 tee-off relay');
    expect(svg).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect((svg.match(/<polyline/g) ?? []).length).toBe(2);
  });
});
