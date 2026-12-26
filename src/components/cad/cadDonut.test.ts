import { describe, expect, it } from 'vitest';
import {
  DONUT_CENTRE_PROMPT,
  DONUT_DEFAULT_INSIDE,
  DONUT_HOLE_SIDES,
  donutDefaultOutside,
  donutInsidePrompt,
  donutItem,
  donutOutsidePrompt,
  nextOutsideDefault,
  parseDonutDiameter
} from './cadDonut';
import { shapesOut } from '../../model/cadSketch';
import { clipPayload, parseClip } from '../../model/cadClipboard';
import { sampleProject } from '../../data/sampleProject';
import type { Project, SketchItem } from '../../types';

describe('cadDonut helpers', () => {
  it('converts the 200 mm default outside diameter to drawing units', () => {
    expect(DONUT_DEFAULT_INSIDE).toBe(0);
    expect(donutDefaultOutside(0.001)).toBe(200);
    expect(donutDefaultOutside(1)).toBe(0.2);
    expect(donutDefaultOutside(0.01)).toBe(20);
  });

  it('formats inside, outside and centre prompts and adjusts outside default when inside grows', () => {
    expect(donutInsidePrompt(0)).toBe('DONUT  Specify inside diameter of donut <0>:');
    expect(donutOutsidePrompt(200)).toBe('DONUT  Specify outside diameter of donut <200>:');
    expect(DONUT_CENTRE_PROMPT).toBe('DONUT  Specify centre of donut:');
    expect(nextOutsideDefault(200, 50, 0.001)).toBe(200);
    expect(nextOutsideDefault(200, 200, 0.001)).toBe(400);
    expect(nextOutsideDefault(100, 250, 0.001)).toBe(450);
  });

  it('validates inside and outside diameters', () => {
    expect(parseDonutDiameter('0', 'inside')).toEqual({ ok: true, value: 0 });
    expect(parseDonutDiameter('12.5', 'inside')).toEqual({ ok: true, value: 12.5 });
    expect(parseDonutDiameter('-5', 'inside').ok).toBe(false);
    expect(parseDonutDiameter('abc', 'inside').ok).toBe(false);

    expect(parseDonutDiameter('200', 'outside', 0)).toEqual({ ok: true, value: 200 });
    expect(parseDonutDiameter('0', 'outside', 0).ok).toBe(false);
    expect(parseDonutDiameter('50', 'outside', 50).ok).toBe(false);
    expect(parseDonutDiameter('40', 'outside', 50).ok).toBe(false);
  });

  it('builds a single opaque solid-hatch circle item (solid dot or ring) and exports to DXF hatch', () => {
    const dot = donutItem([100, 200], 0, 200, 'E-EARTH', { color: 'idx:1', lw: 0.35 });
    expect(dot).toMatchObject({
      kind: 'circle',
      layer: 'E-EARTH',
      pts: [[100, 200]],
      r: 100,
      hatch: { pattern: 'solid', scale: 3, angle: 0, opaque: true },
      color: 'idx:1',
      lw: 0.35
    });
    expect(dot.holes).toBeUndefined();

    const ring = donutItem([500, 600], 80, 200, 'LV-SKETCH', { color: '#ff0000' });
    expect(ring.r).toBe(100);
    expect(ring.holes).toHaveLength(1);
    expect(ring.holes![0]).toHaveLength(DONUT_HOLE_SIDES);
    for (const [x, y] of ring.holes![0]) {
      expect(Math.hypot(x - 500, y - 600)).toBeCloseTo(40, 6);
    }

    const out = shapesOut([{ id: 'S1', ...ring } as SketchItem], 0.001);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'hatch', solid: true, layer: 'LV-SKETCH', color: '#ff0000' });
    expect(out[0].loops).toHaveLength(2);
    expect(out[0].loops![0]).toHaveLength(128);
    expect(out[0].loops![1]).toHaveLength(DONUT_HOLE_SIDES);

    // Survives clipboard round-trip with opaque flag and hole intact.
    const raw = JSON.stringify(clipPayload(sampleProject as Project, 'gf.dxf', [{ id: 'S1', ...ring } as SketchItem], [0, 0], 4));
    const parsed = parseClip(raw);
    expect('clip' in parsed).toBe(true);
    if ('clip' in parsed) {
      expect(parsed.clip.items[0].hatch?.opaque).toBe(true);
      expect(parsed.clip.items[0].holes?.[0]).toHaveLength(DONUT_HOLE_SIDES);
    }
  });
});
