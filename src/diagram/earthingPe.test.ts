import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { cpcOf } from '../calc/cableTable';
import { peForSize, peText, starPointPe } from '../calc/protectiveConductor';
import { earthingLayout, patchEarthing, withEarthPitIds } from '../model/earthingPlan';
import { earthRiserLayout } from '../model/earthRiser';
import { applyTransformers, planTransformers } from '../model/transformers';
import type { Project } from '../types';
import { earthingDrawing } from './earthingDrawing';

/** The sample with SMDB-GF as an emergency main board on a 500 kVA standby set. */
const withEmergency: Project = { ...sampleProject, boards: sampleProject.boards.map((b) => (b.id === 'SMDB-GF' ? { ...b, kind: 'EMDB', standby: { kva: 500 } } : b)) };
const drawn = (p: Project) => earthingDrawing(withEarthPitIds(p)).svg;
const pes = (svg: string) => [...svg.matchAll(/data-pe="([^"]+)"/g)].map((m) => m[1]);
const mdb = sampleProject.boards.find((b) => b.id === 'MDB-1')!;

describe('star point protective conductor: size', () => {
  it('is sized for the source fault current for 1 s, never below the earth lead', () => {
    const pe = starPointPe(sampleProject, mdb, 'tx')!;
    // By hand, infinite MV source: I = 1.05 × S ÷ (√3 × U × uk).
    const ka = (1.05 * mdb.sourceKva!) / (Math.sqrt(3) * sampleProject.voltageV * (mdb.sourceImpedancePct! / 100));
    expect(pe.faultKa).toBeCloseTo(ka, 1);
    expect(pe.requiredMm2).toBeCloseTo((ka * 1000) / 143, 0);
    expect(pe.mm2 * pe.runs).toBeGreaterThanOrEqual(pe.requiredMm2);
    const gen = withEmergency.boards.find((b) => b.id === 'SMDB-GF')!;
    expect(starPointPe(withEmergency, gen, 'gen', 70)!.mm2).toBeGreaterThanOrEqual(70);
    expect(starPointPe(sampleProject, { ...mdb, sourceKva: undefined }, 'tx')).toBeUndefined();
  });
  it('goes in parallel above 300 mm²', () => {
    expect(peForSize(300)).toEqual({ mm2: 300, runs: 1 });
    expect(peForSize(301)).toEqual({ mm2: 185, runs: 2 });
    expect(peText(peForSize(301))).toBe('2 × 1C 185 mm²');
  });
  it('a typed size is used, and reported when it is too small', () => {
    const p = patchEarthing(sampleProject, (x) => ({ ...x, txPeMm2: 70 }));
    expect(starPointPe(p, mdb, 'tx')).toMatchObject({ mm2: 70, runs: 1, typed: true });
    expect(earthingLayout(p).checks.some((c) => c.level === 'bad' && c.text.startsWith('Protective conductor to MET-MDB-1: 70 mm² entered'))).toBe(true);
    expect(earthingLayout(sampleProject).checks.some((c) => c.text.startsWith('Protective conductor'))).toBe(false);
    expect(drawn(p)).toContain('SIZE AS SHOWN');
  });
});

describe('earthing schematic: protective conductors', () => {
  it('draws one from the transformer star point to the MET, with its own size', () => {
    const svg = drawn(sampleProject);
    expect(pes(svg)).toEqual(['MDB-1']);
    expect(svg).toContain(`PE ${peText(starPointPe(sampleProject, mdb, 'tx', 70)!)}</text>`);
    expect(svg).toContain('CARRIES THE EARTH FAULT CURRENT');
  });
  it('gives an emergency main board its own MET, fed from the main board and the generator star point', () => {
    const svg = drawn(withEmergency);
    expect(svg).toContain('>MET-SMDB-GF</text>');
    expect(pes(svg).sort()).toEqual(['MDB-1', 'SMDB-GF', 'SMDB-GF']);
    const f = sampleProject.feeders.find((x) => x.feedsBoardId === 'SMDB-GF')!;
    expect(svg).toContain(`1C ${cpcOf(f)} mm²</text>`);
    expect(svg).not.toContain('>from SMDB-GF</text>'); // drawn, so no longer only named
    expect(svg).not.toContain('NO PIT');
    expect(svg).not.toMatch(/NaN|undefined/);
    // No pit, item or price is added by it.
    expect(earthingLayout(withEmergency).items.some((i) => i.key.startsWith('met:'))).toBe(false);
  });
  it('each of two transformers on a board has its own', () => {
    expect(pes(drawn({ ...sampleProject, txGen: { ...sampleProject.txGen, n1: ['MDB-1'] } }))).toEqual(['MDB-1', 'MDB-1']);
  });
  it('names both ends when the board is on another row, and the sheet when it is on another sheet', () => {
    const p = withEarthPitIds(applyTransformers(sampleProject, planTransformers(sampleProject, Array.from({ length: 5 }, () => ({ kva: 1500 })), false, 2)));
    const svg = drawn(p);
    expect(svg).toContain(' to MET-MDB-02');
    expect(svg).toContain('>PE from TX-2</text>');
    const sheet = { part: 0, capacity: { w: 2000, h: 1100 }, nos: ['E-01', 'E-02', 'E-03', 'E-04', 'E-05', 'E-06'] };
    const first = earthingDrawing(p, undefined, true, { mono: true, sheet });
    expect(first.parts).toBeGreaterThan(1);
    const all = Array.from({ length: first.parts }, (_, part) => earthingDrawing(p, undefined, true, { mono: true, sheet: { ...sheet, part } }).svg).join('');
    expect(all).toMatch(/ to MET-MDB-0\d \(E-0\d\)/);
    for (const bad of ['\u0001', '\u0002', 'NaN', 'undefined']) expect(all).not.toContain(bad);
  });
  it('the earth riser uses the same name', () => {
    const b = sampleProject.building?.buildings?.[0];
    if (b) for (const m of earthRiserLayout(sampleProject, b.id).mains) expect(m.meb).toBe(`MET-${m.board.id}`);
  });
});
