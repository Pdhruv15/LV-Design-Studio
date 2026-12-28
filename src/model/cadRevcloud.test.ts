import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import { areaOf } from './cadMeasure';
import {
  canConvertToCloud,
  cloudOutlineFromObject,
  cloudSourceLabel,
  convertObjectToCloud,
  parseReverseChoice,
  REVCLOUD_PROMPT,
  REVCLOUD_REVERSE_PROMPT,
  reverseCloud
} from './cadRevcloud';
import { arcMid, cloudLobes, dist, rectangle, segmentsOf, shapesOut } from './cadSketch';
import { promptOptions } from '../components/cad/cadPrompt';

describe('REVCLOUD model helpers (Object conversion and reverse direction)', () => {
  it('exposes Arc, Polygonal and Object in the prompt, and Yes/No for reverse direction', () => {
    expect(promptOptions(REVCLOUD_PROMPT).map((o) => o.key)).toEqual(['A', 'P', 'O']);
    expect(promptOptions(REVCLOUD_REVERSE_PROMPT).map((o) => o.key)).toEqual(['Y', 'N']);
    expect(parseReverseChoice('Y')).toBe('yes');
    expect(parseReverseChoice('YES')).toBe('yes');
    expect(parseReverseChoice('N')).toBe('no');
    expect(parseReverseChoice('NO')).toBe('no');
    expect(parseReverseChoice('')).toBe('no');
    expect(parseReverseChoice('MAYBE')).toBeNull();
  });

  it('toggles cloudRev on a revision cloud and leaves non-clouds alone', () => {
    const cloud: SketchItem = { id: 'S1', kind: 'pline', layer: 'LV-ANNO', pts: rectangle([0, 0], [1000, 500]), closed: true, cloud: 200 };
    const rev = reverseCloud(cloud);
    expect(rev.cloudRev).toBe(true);
    const back = reverseCloud(rev);
    expect(back.cloudRev).toBeUndefined();
    const line: SketchItem = { id: 'S2', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]] };
    expect(reverseCloud(line)).toBe(line);
  });

  it('converts a drawn rectangle preserving id, layer and visual overrides, and supports inward arcs', () => {
    const rect: SketchItem = {
      id: 'S10', kind: 'pline', layer: 'E-POWER', closed: true,
      pts: rectangle([0, 0], [3000, 2000]), color: 'idx:1', lt: 'dashed', lw: 0.35
    };
    expect(canConvertToCloud(rect)).toBe(true);
    expect(cloudSourceLabel(rect)).toBe('rectangle');
    const res = convertObjectToCloud(rect, 500);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.item).toEqual({
      id: 'S10', kind: 'pline', layer: 'E-POWER', closed: true,
      pts: [[0, 0], [3000, 0], [3000, 2000], [0, 2000]], cloud: 500,
      color: 'idx:1', lt: 'dashed', lw: 0.35
    });
    // Outward cloud drops below y = 0; reversed cloud stays inside [0, 3000] x [0, 2000].
    expect(Math.min(...segmentsOf(res.item).flat().map((p) => p[1]))).toBeLessThan(-50);
    const inward = reverseCloud(res.item);
    const ys = segmentsOf(inward).flat().map((p) => p[1]);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(2000 + 1e-6);
    expect(shapesOut([inward], 0.001)[0].bulges?.every((b) => b === -0.5)).toBe(true);
  });

  it('converts a closed polyline (stripping duplicate closing vertices and sampling bulged arcs)', () => {
    const poly: SketchItem = {
      id: 'S11', kind: 'pline', layer: 'LV-SKETCH', closed: true,
      pts: [[0, 0], [2000, 0], [1000, 1500], [0, 0]]
    };
    expect(cloudSourceLabel(poly)).toBe('polyline');
    const res = convertObjectToCloud(poly, 500);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.item.pts).toEqual([[0, 0], [2000, 0], [1000, 1500]]);

    // A 2-vertex closed polyline made of two semicircular arcs (bulge = 1) becomes a multi-point cloud without bulges.
    const pill: SketchItem = {
      id: 'S12', kind: 'pline', layer: 'LV-SKETCH', closed: true,
      pts: [[0, 0], [2000, 0]], bulges: [1, 1]
    };
    expect(canConvertToCloud(pill)).toBe(true);
    const pRes = convertObjectToCloud(pill, 500);
    expect(pRes.ok).toBe(true);
    if (!pRes.ok) return;
    expect(pRes.item.bulges).toBeUndefined();
    expect(pRes.item.pts.length).toBeGreaterThanOrEqual(10);
    expect(areaOf(pRes.item.pts).area).toBeGreaterThan(2_500_000);
  });

  it('converts a drawn circle to evenly spaced cloud lobes and strips r', () => {
    const circle: SketchItem = { id: 'S20', kind: 'circle', layer: 'LV-SKETCH', pts: [[5000, 4000]], r: 1000 };
    expect(canConvertToCloud(circle)).toBe(true);
    expect(cloudSourceLabel(circle)).toBe('circle');
    const res = convertObjectToCloud(circle, 500);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.item.kind).toBe('pline');
    expect(res.item.closed).toBe(true);
    expect(res.item.cloud).toBe(500);
    expect(res.item.r).toBeUndefined();
    // Circumference 2*pi*1000 ≈ 6283 -> ~13 lobes at arc 500.
    const lobes = cloudLobes(res.item);
    expect(lobes.pts.length).toBe(13);
    expect(lobes.bulge).toBe(0.5);
    const midOut = arcMid(lobes.pts[0], lobes.pts[1], lobes.bulge);
    expect(dist(midOut, [5000, 4000])).toBeGreaterThan(1000);

    const revLobes = cloudLobes(reverseCloud(res.item));
    expect(revLobes.bulge).toBe(-0.5);
    const midIn = arcMid(revLobes.pts[0], revLobes.pts[1], revLobes.bulge);
    expect(dist(midIn, [5000, 4000])).toBeLessThan(1000);
  });

  it('converts a drawn ellipse with uniform arc spacing and strips ax and ratio', () => {
    const ell: SketchItem = { id: 'S30', kind: 'ellipse', layer: 'LV-SKETCH', pts: [[0, 0]], ax: [2000, 0], ratio: 0.5 };
    expect(canConvertToCloud(ell)).toBe(true);
    expect(cloudSourceLabel(ell)).toBe('ellipse');
    const res = convertObjectToCloud(ell, 500);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.item.kind).toBe('pline');
    expect(res.item.closed).toBe(true);
    expect(res.item.cloud).toBe(500);
    expect(res.item.ax).toBeUndefined();
    expect(res.item.ratio).toBeUndefined();
    // Perimeter of a=2000, b=1000 ellipse ≈ 9688 -> ~19 lobes, chords all ~500.
    const pts = res.item.pts;
    expect(pts.length).toBeGreaterThanOrEqual(18);
    expect(pts.length).toBeLessThanOrEqual(21);
    const chords = pts.map((p, i) => dist(p, pts[(i + 1) % pts.length]));
    expect(Math.max(...chords) / Math.min(...chords)).toBeLessThan(1.1);
    // Outward arc midpoints lie outside x^2/a^2 + y^2/b^2 = 1; inward lie inside.
    const out = cloudLobes(res.item);
    const [ox, oy] = arcMid(out.pts[0], out.pts[1], out.bulge);
    expect((ox / 2000) ** 2 + (oy / 1000) ** 2).toBeGreaterThan(1);
    const inn = cloudLobes(reverseCloud(res.item));
    const [ix, iy] = arcMid(inn.pts[0], inn.pts[1], inn.bulge);
    expect((ix / 2000) ** 2 + (iy / 1000) ** 2).toBeLessThan(1);
  });

  it('rejects open polylines, lines, arcs, texts, hatches, masks, trays, cables, existing clouds and zero-area outlines', () => {
    const open: SketchItem = { id: '1', kind: 'pline', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0], [1000, 1000]] };
    const line: SketchItem = { id: '2', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0]] };
    const arc: SketchItem = { id: '3', kind: 'arc', layer: 'LV-SKETCH', pts: [[0, 0]], r: 500, a0: 0, a1: 1 };
    const txt: SketchItem = { id: '4', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'A', h: 250 };
    const hatch: SketchItem = { id: '5', kind: 'pline', layer: 'LV-HATCH', closed: true, pts: rectangle([0, 0], [1000, 1000]), hatch: { pattern: 'solid', scale: 1, angle: 0 } };
    const mask: SketchItem = { id: '6', kind: 'pline', layer: 'LV-ANNO', closed: true, pts: rectangle([0, 0], [1000, 1000]), mask: true };
    const tray: SketchItem = { id: '7', kind: 'pline', layer: 'E-TRAY', closed: true, pts: rectangle([0, 0], [1000, 1000]), tray: { widthMm: 300 } };
    const cable: SketchItem = { id: '8', kind: 'pline', layer: 'E-CABLE', closed: true, pts: rectangle([0, 0], [1000, 1000]), cable: { feederId: 'F1' } };
    const existing: SketchItem = { id: '9', kind: 'pline', layer: 'LV-ANNO', closed: true, pts: rectangle([0, 0], [1000, 1000]), cloud: 500 };
    const flat: SketchItem = { id: '10', kind: 'pline', layer: 'LV-SKETCH', closed: true, pts: [[0, 0], [1000, 0], [2000, 0]] };

    for (const it of [open, line, arc, txt, hatch, mask, tray, cable]) {
      expect(canConvertToCloud(it)).toBe(false);
      expect(convertObjectToCloud(it, 500).ok).toBe(false);
    }
    const exRes = convertObjectToCloud(existing, 500);
    expect(exRes.ok).toBe(false);
    if (!exRes.ok) expect(exRes.reason).toContain('already a revision cloud');

    expect(cloudOutlineFromObject(flat, 500)).toBeUndefined();
    const flatRes = convertObjectToCloud(flat, 500);
    expect(flatRes.ok).toBe(false);
    if (!flatRes.ok) expect(flatRes.reason).toContain('no area');
  });
});
