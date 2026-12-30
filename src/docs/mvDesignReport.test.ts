import { describe, expect, it } from 'vitest';
import { mvSamples } from '../model/mvSamples';
import { newProject } from '../types';
import { mvDesignReportHtml } from './mvDesignReport';
import { reportData } from './mvReportData';
import { ringDropPct } from '../calc/mvRingDrop';

const TODAY = new Date('2026-12-29T12:00:00Z');

describe('ring voltage drop', () => {
  const s = { currentA: 100, lengthM: 1000, rOhmPerKm: 0.2, xOhmPerKm: 0.1 };

  it('adds each section from the supply', () => {
    // √3 × 100 A × (0.2 × 0.8 + 0.1 × 0.6) Ω = 38.11 V, 0.346 % of 11 kV.
    const [a, b] = ringDropPct([s, s], 11, 0.8);
    expect(a).toBeCloseTo(0.3464, 3);
    expect(b).toBeCloseTo(0.6928, 3);
  });

  it('follows an open ring from both ends', () => {
    const out = ringDropPct([s, { ...s, currentA: 0 }, s, s], 11, 0.8, 1);
    expect(out[1]).toBeUndefined();
    expect(out[0]).toBeCloseTo(out[3]!, 9);
    expect(out[2]).toBeCloseTo(2 * out[3]!, 9);
  });

  it('stops where a figure is missing', () => {
    expect(ringDropPct([s, { ...s, lengthM: undefined }, s], 11, 0.8).slice(1)).toEqual([undefined, undefined]);
  });
});

describe('MV design report', () => {
  it('reports every sample without blanks or broken figures', () => {
    for (const { project } of mvSamples()) {
      const html = mvDesignReportHtml(project, TODAY);
      expect(html).toContain('Design summary');
      expect(html).not.toMatch(/undefined|NaN|\[object|Infinity/);
    }
  });

  it('totals the open ring by loop', () => {
    const d = reportData(mvSamples()[1].project);
    expect(d.loops.length).toBeGreaterThan(1);
    expect(d.loops.reduce((a, l) => a + l.txs.length, 0) + d.offLoop.length).toBe(20);
    expect(d.loops.every((l) => l.maxDropPct! > 0 && l.maxDropPct! < 3)).toBe(true);
  });

  it('escapes typed text and copes with an empty project', () => {
    const html = mvDesignReportHtml({ ...newProject('<b>x</b>'), mvReport: { notes: '<script>' } }, TODAY);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;b&gt;x');
  });
});
