import { describe, expect, it } from 'vitest';
import { OSNAP_BITS } from './cadDraft';
import { rectangle } from './cadSketch';
import { sketchSnapper, snapRank } from './cadSnap';
import type { CadBlockDef } from './cadBlocks';
import type { LayerStyle } from './cadLayerStyle';
import type { SketchItem } from '../types';

const B = OSNAP_BITS;
const ALL = Object.values(B).reduce((a, b) => a | b, 0);

const expectPt = (hit: { p: [number, number]; kind: number } | undefined, x: number, y: number, kind: number, digits = 5) => {
  expect(hit).toBeDefined();
  expect(hit!.kind).toBe(kind);
  expect(hit!.p[0]).toBeCloseTo(x, digits);
  expect(hit!.p[1]).toBeCloseTo(y, digits);
};

describe('snaps on drawn objects: quadrants and arc midpoints', () => {
  it('snaps to all four quadrants of a drawn circle and ignores zero-radius circles', () => {
    const circle: SketchItem = { id: 'C1', kind: 'circle', layer: 'L', pts: [[100, 50]], r: 20 };
    const zero: SketchItem = { id: 'C0', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 0 };
    const snap = sketchSnapper([circle, zero]);
    expectPt(snap(121, 50, 5, B.quadrant), 120, 50, B.quadrant);
    expectPt(snap(100, 71, 5, B.quadrant), 100, 70, B.quadrant);
    expectPt(snap(79, 50, 5, B.quadrant), 80, 50, B.quadrant);
    expectPt(snap(100, 29, 5, B.quadrant), 100, 30, B.quadrant);
    expect(snap(121, 50, 5, B.endpoint)).toBeUndefined(); // quadrant bit off
    expect(snap(0, 0, 5, B.quadrant)).toBeUndefined(); // zero radius has no quadrants
  });

  it('snaps to arc quadrants only when they lie on the arc sweep, including wrap-around and rotated arcs', () => {
    const q1: SketchItem = { id: 'A1', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI / 2 };
    const s1 = sketchSnapper([q1]);
    expectPt(s1(10.5, 0, 2, B.quadrant), 10, 0, B.quadrant);
    expectPt(s1(0, 10.5, 2, B.quadrant), 0, 10, B.quadrant);
    expect(s1(-10, 0, 2, B.quadrant)).toBeUndefined();
    expect(s1(0, -10, 2, B.quadrant)).toBeUndefined();

    // Arc entirely between 0 and π/2 has no quadrants at all.
    const inner: SketchItem = { id: 'A2', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0.3, a1: 1.2 };
    const s2 = sketchSnapper([inner]);
    for (const [qx, qy] of [[10, 0], [0, 10], [-10, 0], [0, -10]]) expect(s2(qx, qy, 2, B.quadrant)).toBeUndefined();

    // Arc crossing 0° (270° → 90° CCW): 270°, 0°, 90° are on sweep, 180° is not.
    const wrap: SketchItem = { id: 'A3', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: (3 * Math.PI) / 2, a1: Math.PI / 2 };
    const s3 = sketchSnapper([wrap]);
    expectPt(s3(10, 0.2, 2, B.quadrant), 10, 0, B.quadrant);
    expectPt(s3(0, 10, 2, B.quadrant), 0, 10, B.quadrant);
    expectPt(s3(0, -10, 2, B.quadrant), 0, -10, B.quadrant);
    expect(s3(-10, 0, 2, B.quadrant)).toBeUndefined();

    // Rotated angles past 2π (90° → 270°): 90°, 180°, 270° are on sweep, 0° is not.
    const rot: SketchItem = { id: 'A4', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 2.5 * Math.PI, a1: 3.5 * Math.PI };
    const s4 = sketchSnapper([rot]);
    expectPt(s4(-10, 0, 2, B.quadrant), -10, 0, B.quadrant);
    expect(s4(10, 0, 2, B.quadrant)).toBeUndefined();
  });

  it('snaps to the middle point of an arc as midpoint, including wrap-around and negative angles', () => {
    const q1: SketchItem = { id: 'A1', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI / 2 };
    const m = Math.SQRT1_2 * 10;
    expectPt(sketchSnapper([q1])(m + 0.3, m - 0.2, 2, B.midpoint), m, m, B.midpoint);

    const wrap: SketchItem = { id: 'A2', kind: 'arc', layer: 'L', pts: [[5, 5]], r: 10, a0: (3 * Math.PI) / 2, a1: Math.PI / 2 };
    expectPt(sketchSnapper([wrap])(15.5, 5, 2, B.midpoint), 15, 5, B.midpoint);
    expect(sketchSnapper([wrap])(-5, 5, 2, B.midpoint)).toBeUndefined(); // opposite side is NOT the midpoint

    const neg: SketchItem = { id: 'A3', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: -Math.PI / 4, a1: Math.PI / 4 };
    expectPt(sketchSnapper([neg])(10, 0.4, 2, B.midpoint), 10, 0, B.midpoint);
  });

  it('snaps to quadrants on polyline bulge arcs only along their sweep (both CCW and CW bulges)', () => {
    // Semicircle from (0, 0) to (4, 0) with bulge -1 (clockwise): arches UP through (2, 2), centre (2, 0), r = 2.
    const pl: SketchItem = { id: 'P1', kind: 'pline', layer: 'L', pts: [[0, 0], [4, 0]], bulges: [-1] };
    const snap = sketchSnapper([pl]);
    expectPt(snap(2, 2.2, 1, B.quadrant), 2, 2, B.quadrant);
    expect(snap(2, -2, 1, B.quadrant)).toBeUndefined();
  });
});

describe('snaps on drawn objects: intersections', () => {
  it('finds intersections between lines, polylines, rectangles, circles, arcs, bulge arcs and construction lines', () => {
    const l1: SketchItem = { id: 'L1', kind: 'line', layer: 'L', pts: [[0, 0], [100, 100]] };
    const l2: SketchItem = { id: 'L2', kind: 'line', layer: 'L', pts: [[0, 100], [100, 0]] };
    const short: SketchItem = { id: 'L3', kind: 'line', layer: 'L', pts: [[200, 0], [200, 10]] }; // does not reach l1
    const snapLines = sketchSnapper([l1, l2, short]);
    expectPt(snapLines(51, 49, 5, B.intersection), 50, 50, B.intersection);
    expect(snapLines(200, 200, 5, B.intersection)).toBeUndefined(); // extensions do not intersect

    // Line × rectangle (closed polyline)
    const rect: SketchItem = { id: 'R1', kind: 'pline', layer: 'L', closed: true, pts: rectangle([0, 0], [100, 60]) };
    const cut: SketchItem = { id: 'L4', kind: 'line', layer: 'L', pts: [[-20, 30], [120, 30]] };
    const snapRect = sketchSnapper([rect, cut]);
    expectPt(snapRect(1, 31, 5, B.intersection), 0, 30, B.intersection);
    expectPt(snapRect(99, 29, 5, B.intersection), 100, 30, B.intersection);

    // Line × circle (secant and tangent)
    const circle: SketchItem = { id: 'C1', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 10 };
    const secant: SketchItem = { id: 'L5', kind: 'line', layer: 'L', pts: [[-20, 6], [20, 6]] };
    const tangent: SketchItem = { id: 'L6', kind: 'line', layer: 'L', pts: [[-20, -10], [20, -10]] };
    const snapLC = sketchSnapper([circle, secant, tangent]);
    expectPt(snapLC(8.2, 6.1, 2, B.intersection), 8, 6, B.intersection);
    expectPt(snapLC(-8.2, 6.1, 2, B.intersection), -8, 6, B.intersection);
    expectPt(snapLC(0.2, -9.8, 2, B.intersection), 0, -10, B.intersection);

    // Line × arc: only intersection on the arc's sweep
    const upperArc: SketchItem = { id: 'A1', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI };
    const vert: SketchItem = { id: 'L7', kind: 'line', layer: 'L', pts: [[6, -20], [6, 20]] };
    const snapLA = sketchSnapper([upperArc, vert]);
    expectPt(snapLA(6, 8.2, 2, B.intersection), 6, 8, B.intersection);
    expect(snapLA(6, -8, 2, B.intersection)).toBeUndefined(); // missing lower half of circle

    // Circle × circle and arc × arc
    const cA: SketchItem = { id: 'CA', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 10 };
    const cB: SketchItem = { id: 'CB', kind: 'circle', layer: 'L', pts: [[12, 0]], r: 10 };
    const snapCC = sketchSnapper([cA, cB]);
    expectPt(snapCC(6.2, 8.1, 2, B.intersection), 6, 8, B.intersection);
    expectPt(snapCC(6.2, -8.1, 2, B.intersection), 6, -8, B.intersection);

    const aA: SketchItem = { id: 'AA', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI };
    const aB: SketchItem = { id: 'AB', kind: 'arc', layer: 'L', pts: [[12, 0]], r: 10, a0: Math.PI / 2, a1: (3 * Math.PI) / 2 };
    const snapAA = sketchSnapper([aA, aB]);
    expectPt(snapAA(6.2, 8.1, 2, B.intersection), 6, 8, B.intersection);
    expect(snapAA(6, -8, 2, B.intersection)).toBeUndefined(); // outside aA's sweep

    // Polyline bulge arc × line and bulge arc × circle (exact curve, not chord)
    // Bulge -1 from (0,0) to (20,0): semicircle centre (10,0), r = 10 arching UP (y >= 0).
    const bulgePline: SketchItem = { id: 'BP', kind: 'pline', layer: 'L', pts: [[0, 0], [20, 0]], bulges: [-1] };
    const diag: SketchItem = { id: 'LD', kind: 'line', layer: 'L', pts: [[16, -20], [16, 20]] };
    const snapBulge = sketchSnapper([bulgePline, diag]);
    expectPt(snapBulge(16.1, 8.2, 2, B.intersection), 16, 8, B.intersection);
    expect(snapBulge(16, -8, 2, B.intersection)).toBeUndefined();

    // Closed 2-vertex bulged polyline (a full circle made of two semicircles) × line
    const twoArcClosed: SketchItem = { id: 'B2', kind: 'pline', layer: 'L', closed: true, pts: [[0, 0], [20, 0]], bulges: [1, 1] };
    const snapTwo = sketchSnapper([twoArcClosed, diag]);
    expectPt(snapTwo(16, 8.1, 2, B.intersection), 16, 8, B.intersection);
    expectPt(snapTwo(16, -8.1, 2, B.intersection), 16, -8, B.intersection);

    // Self-intersecting polyline
    const bow: SketchItem = { id: 'BOW', kind: 'pline', layer: 'L', pts: [[0, 0], [10, 10], [10, 0], [0, 10]] };
    expectPt(sketchSnapper([bow])(5.1, 4.9, 2, B.intersection), 5, 5, B.intersection);

    // Construction XLINE and RAY intersections (ray only forward of its base)
    const xline: SketchItem = { id: 'XL', kind: 'line', infinite: 'xline', layer: 'L', pts: [[0, 0], [1, 0]] };
    const ray: SketchItem = { id: 'RY', kind: 'line', infinite: 'ray', layer: 'L', pts: [[10, 10], [10, 20]] };
    const crossLine: SketchItem = { id: 'LC', kind: 'line', layer: 'L', pts: [[10, -5], [10, 25]] };
    const snapInf = sketchSnapper([xline, ray, crossLine]);
    expectPt(snapInf(10.1, 0.1, 2, B.intersection), 10, 0, B.intersection); // xline × crossLine
    expect(sketchSnapper([xline, ray])(10, 0, 2, B.intersection)).toBeUndefined(); // behind ray's base (10,10) pointing +y
  });
});

describe('snaps on drawn objects: perpendicular and nearest', () => {
  it('computes perpendicular from the last point on lines, rectangles, circles, arcs, bulges and rays', () => {
    const line: SketchItem = { id: 'L1', kind: 'line', layer: 'L', pts: [[0, 0], [100, 0]] };
    const snapL = sketchSnapper([line]);
    // No last point -> no perpendicular snap.
    expect(snapL(30, 1, 5, B.perpendicular)).toBeUndefined();
    expect(snapL(30, 1, 5, B.perpendicular, [NaN, NaN])).toBeUndefined();
    // Foot at (30, 0) within aperture from cursor (31, 2).
    expectPt(snapL(31, 2, 5, B.perpendicular, [30, 50]), 30, 0, B.perpendicular);
    // Foot at (30, 0) is too far from cursor (60, 1).
    expect(snapL(60, 1, 5, B.perpendicular, [30, 50])).toBeUndefined();
    // Foot outside the segment (at x = 120) does not snap.
    expect(snapL(100, 1, 5, B.perpendicular, [120, 50])).toBeUndefined();

    // Circle: both near and far perpendicular feet work.
    const circle: SketchItem = { id: 'C1', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 10 };
    const snapC = sketchSnapper([circle]);
    expectPt(snapC(10.5, 0.5, 2, B.perpendicular, [30, 0]), 10, 0, B.perpendicular);
    expectPt(snapC(-10.5, 0.5, 2, B.perpendicular, [30, 0]), -10, 0, B.perpendicular);

    // Arc: only perpendicular feet on the arc's sweep snap.
    const arc: SketchItem = { id: 'A1', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: -Math.PI / 2, a1: Math.PI / 2 };
    const snapA = sketchSnapper([arc]);
    expectPt(snapA(10.5, 0, 2, B.perpendicular, [30, 0]), 10, 0, B.perpendicular);
    expect(snapA(-10, 0, 2, B.perpendicular, [30, 0])).toBeUndefined(); // far foot at π is off sweep

    // Bulge arc perpendicular.
    const bulge: SketchItem = { id: 'P1', kind: 'pline', layer: 'L', pts: [[0, 0], [20, 0]], bulges: [-1] };
    expectPt(sketchSnapper([bulge])(10.2, 9.8, 2, B.perpendicular, [10, 30]), 10, 10, B.perpendicular);
  });

  it('finds nearest point on lines, rectangles, circles, arcs and bulge arcs within aperture', () => {
    const rect: SketchItem = { id: 'R1', kind: 'pline', layer: 'L', closed: true, pts: rectangle([0, 0], [100, 50]) };
    const snapR = sketchSnapper([rect]);
    expectPt(snapR(37, 3, 5, B.nearest), 37, 0, B.nearest);
    expect(snapR(37, 10, 5, B.nearest)).toBeUndefined();

    const circle: SketchItem = { id: 'C1', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 10 };
    expectPt(sketchSnapper([circle])(12, 0, 5, B.nearest), 10, 0, B.nearest);
    expectPt(sketchSnapper([circle])(6, 8, 5, B.nearest), 6, 8, B.nearest);

    // Arc nearest: on sweep vs clamped to endpoint when just past end.
    const arc: SketchItem = { id: 'A1', kind: 'arc', layer: 'L', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI / 2 };
    const snapA = sketchSnapper([arc]);
    expectPt(snapA(7, 7, 2, B.nearest), Math.SQRT1_2 * 10, Math.SQRT1_2 * 10, B.nearest);
    expectPt(snapA(10, -1, 2, B.nearest), 10, 0, B.nearest);
    expect(snapA(-10, 0, 2, B.nearest)).toBeUndefined();

    // Bulge arc nearest.
    const bulge: SketchItem = { id: 'P1', kind: 'pline', layer: 'L', pts: [[0, 0], [20, 0]], bulges: [-1] };
    expectPt(sketchSnapper([bulge])(16, 9, 3, B.nearest), 10 + 60 / Math.hypot(6, 9), 90 / Math.hypot(6, 9), B.nearest);
  });
});

describe('priority, aperture, bits and layer visibility', () => {
  it('follows the opened drawing snap priority (endpoint/intersection > perp/centre > midpoint/quadrant > nearest)', () => {
    expect(snapRank(B.endpoint, 10)).toBe(0);
    expect(snapRank(B.intersection, 10)).toBe(0);
    expect(snapRank(B.perpendicular, 10)).toBeLessThan(snapRank(B.midpoint, 10));
    expect(snapRank(B.midpoint, 10)).toBe(snapRank(B.quadrant, 10));
    expect(snapRank(B.quadrant, 10)).toBeLessThan(snapRank(B.nearest, 10));

    // Endpoint beats nearest even when nearest is closer to cursor.
    const line: SketchItem = { id: 'L1', kind: 'line', layer: 'L', pts: [[0, 0], [100, 0]] };
    const snapL = sketchSnapper([line]);
    expectPt(snapL(1, 0.1, 10, B.endpoint | B.nearest), 0, 0, B.endpoint);
    // Midpoint beats nearest even when nearest is closer to cursor.
    expectPt(snapL(51, 0.1, 10, B.midpoint | B.nearest), 50, 0, B.midpoint);
    // Perpendicular beats midpoint and nearest when at the same point.
    expectPt(snapL(50.5, 0.1, 10, B.midpoint | B.perpendicular | B.nearest, [50, 40]), 50, 0, B.perpendicular);

    // Intersection beats nearest even when nearest is right under the cursor.
    const a: SketchItem = { id: 'A', kind: 'line', layer: 'L', pts: [[0, 0], [100, 100]] };
    const b: SketchItem = { id: 'B', kind: 'line', layer: 'L', pts: [[0, 100], [100, 0]] };
    expectPt(sketchSnapper([a, b])(51, 51, 10, B.intersection | B.nearest), 50, 50, B.intersection);

    // At a shared rectangle corner: endpoint wins with both enabled; intersection wins when only intersection is enabled.
    const rect: SketchItem = { id: 'R', kind: 'pline', layer: 'L', closed: true, pts: rectangle([0, 0], [100, 50]) };
    const snapR = sketchSnapper([rect]);
    expectPt(snapR(0.5, 0.5, 5, B.endpoint | B.intersection), 0, 0, B.endpoint);
    expectPt(snapR(0.5, 0.5, 5, B.intersection), 0, 0, B.intersection);
  });

  it('respects aperture and osnap bits', () => {
    const circle: SketchItem = { id: 'C', kind: 'circle', layer: 'L', pts: [[0, 0]], r: 10 };
    const snap = sketchSnapper([circle]);
    expect(snap(14.9, 0, 5, B.quadrant)?.kind).toBe(B.quadrant);
    expect(snap(15.1, 0, 5, B.quadrant)).toBeUndefined();
    expect(snap(10, 0, 5, 0)).toBeUndefined();
    expect(snap(10, 0, 5, B.center)).toBeUndefined(); // cursor is at quadrant, not centre
  });

  it('skips objects on hidden or frozen layers (case-insensitive) including inside block inserts, but snaps to locked layers', () => {
    const items: SketchItem[] = [
      { id: 'H1', kind: 'line', layer: 'HIDDEN-L', pts: [[0, 0], [100, 0]] },
      { id: 'H2', kind: 'line', layer: 'HIDDEN-L', pts: [[50, -50], [50, 50]] },
      { id: 'F1', kind: 'circle', layer: 'Frozen-L', pts: [[200, 0]], r: 20 },
      { id: 'K1', kind: 'line', layer: 'LOCKED-L', pts: [[400, 0], [500, 0]] }
    ];
    const styles: Record<string, LayerStyle> = {
      'hidden-l': { hidden: true },
      'FROZEN-L': { freeze: true },
      'LOCKED-L': { lock: true }
    };
    const snap = sketchSnapper(items, [], styles);
    expect(snap(0, 0, 10, ALL, [0, 20])).toBeUndefined();
    expect(snap(50, 0, 10, ALL, [50, 20])).toBeUndefined(); // no intersection, midpoint, perp, nearest on hidden layer
    expect(snap(220, 0, 10, ALL, [250, 0])).toBeUndefined(); // no quadrant, perp, nearest on frozen layer
    expectPt(snap(450, 1, 10, B.midpoint), 450, 0, B.midpoint); // locked layer still snaps

    // Block insert: visible child snaps (including quadrants/nearest); child on frozen layer does not; hidden insert skipped wholly.
    const defs: CadBlockDef[] = [{
      name: 'B1',
      items: [
        { id: 'c1', kind: 'circle', layer: '0', pts: [[0, 0]], r: 10 },
        { id: 'c2', kind: 'line', layer: 'Frozen-L', pts: [[0, 0], [30, 0]] }
      ]
    }];
    const insVisible: SketchItem = { id: 'I1', kind: 'insert', layer: 'VISIBLE', block: 'B1', pts: [[0, 0]] };
    const insFrozen: SketchItem = { id: 'I2', kind: 'insert', layer: 'Frozen-L', block: 'B1', pts: [[100, 0]] };
    const snapBlk = sketchSnapper([insVisible, insFrozen], defs, styles);
    expectPt(snapBlk(10, 0, 2, B.quadrant), 10, 0, B.quadrant); // child on layer "0" inherits VISIBLE
    expect(snapBlk(25, 0, 2, B.nearest)).toBeUndefined(); // child on Frozen-L skipped
    expect(snapBlk(100, 0, 5, ALL)).toBeUndefined(); // insert on Frozen-L skipped
    expect(snapBlk(110, 0, 5, ALL)).toBeUndefined();
  });
});

describe('performance on large drawings', () => {
  it('indexes and queries thousands of drawn objects quickly, including long spanning lines and far outliers', () => {
    const items: SketchItem[] = [];
    // 100 × 50 grid of small crosses (5 000 lines) + 500 circles + 1 spanning diagonal + 1 far outlier.
    for (let gx = 0; gx < 50; gx += 1) {
      for (let gy = 0; gy < 50; gy += 1) {
        const x = gx * 100, y = gy * 100;
        items.push(
          { id: `H${gx}_${gy}`, kind: 'line', layer: 'L', pts: [[x, y + 10], [x + 20, y + 10]] },
          { id: `V${gx}_${gy}`, kind: 'line', layer: 'L', pts: [[x + 10, y], [x + 10, y + 20]] }
        );
      }
    }
    for (let i = 0; i < 500; i += 1) {
      items.push({ id: `C${i}`, kind: 'circle', layer: 'L', pts: [[i * 10, 5200]], r: 4 });
    }
    // Very long line spanning the whole drawing (overflow bucket > 64 cells) + stray far outlier.
    items.push(
      { id: 'SPAN', kind: 'line', layer: 'L', pts: [[0, 2500], [5000, 2500]] },
      { id: 'FAR', kind: 'line', layer: 'L', pts: [[1e7, 1e7], [1e7 + 10, 1e7]] }
    );

    const t0 = performance.now();
    const snap = sketchSnapper(items);
    for (let i = 0; i < 200; i += 1) {
      const gx = i % 50, gy = Math.floor(i / 50);
      const hit = snap(gx * 100 + 10.2, gy * 100 + 10.1, 2, ALL, [gx * 100, gy * 100]);
      expect(hit?.kind).toBe(B.intersection);
    }
    const elapsedMs = performance.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);

    // Long spanning line in overflow bucket still snaps (nearest, perpendicular, intersection).
    expectPt(snap(2535, 2500.5, 2, B.nearest), 2535, 2500, B.nearest);
    expectPt(snap(2535, 2500.5, 2, B.perpendicular, [2535, 2600]), 2535, 2500, B.perpendicular);
    expectPt(snap(2510.2, 2500.2, 2, B.intersection), 2510, 2500, B.intersection);
  });
});
