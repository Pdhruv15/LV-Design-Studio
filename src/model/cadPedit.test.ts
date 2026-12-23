import { describe, expect, it } from 'vitest';
import type { SketchItem } from '../types';
import {
  decurvePolyline,
  deletePolylineVertex,
  fitPolyline,
  insertPolylineVertex,
  joinPolylines,
  lengthenItem,
  lengthenLength,
  nearEndOf,
  reverseItem,
  setClosed,
  setPolylineWidth,
  toPolyline
} from './cadPedit';

const line = (id: string, a: [number, number], b: [number, number]): SketchItem => ({ id, kind: 'line', layer: 'LV-SKETCH', pts: [a, b] });
const pline = (id: string, pts: [number, number][], more: Partial<SketchItem> = {}): SketchItem => ({ id, kind: 'pline', layer: 'LV-SKETCH', pts, ...more });

describe('cadPedit (PEDIT, LENGTHEN, REVERSE)', () => {
  it('converts a line or arc to a polyline with exact arc bulge', () => {
    const l = line('S1', [0, 0], [10, 0]);
    const p1 = toPolyline(l)!;
    expect(p1.kind).toBe('pline');
    expect(p1.pts).toEqual([[0, 0], [10, 0]]);

    const arc: SketchItem = { id: 'S2', kind: 'arc', layer: 'LV-SKETCH', pts: [[0, 0]], r: 5, a0: 0, a1: Math.PI };
    const p2 = toPolyline(arc)!;
    expect(p2.kind).toBe('pline');
    expect(p2.pts[0][0]).toBeCloseTo(5);
    expect(p2.pts[1][0]).toBeCloseTo(-5);
    expect(p2.bulges?.[0]).toBeCloseTo(1); // tan(pi/4) = 1 for semicircle
  });

  it('reverses open and closed polylines while preserving tray metadata and negating bulges', () => {
    const tray = pline('T1', [[0, 0], [5, 0], [5, 4]], { layer: 'E-TRAY', tray: { widthMm: 300, service: 'Power' }, bulges: [0.5, 0, 0] });
    const rev = reverseItem(tray)!;
    expect(rev.pts).toEqual([[5, 4], [5, 0], [0, 0]]);
    expect(rev.tray).toEqual({ widthMm: 300, service: 'Power' });
    expect(rev.bulges).toEqual([0, -0.5, 0]);
  });

  it('opens/closes, fits/decurves, sets width, and edits vertices', () => {
    const p = pline('P1', [[0, 0], [4, 0], [4, 4]]);
    expect(setClosed(p, true).closed).toBe(true);
    expect(setClosed(setClosed(p, true), false).closed).toBeUndefined();

    const fitted = fitPolyline(p);
    expect(fitted.bulges?.some((b) => Math.abs(b) > 0)).toBe(true);
    expect(decurvePolyline(fitted).bulges).toBeUndefined();

    expect(setPolylineWidth(p, 0.35).lw).toBe(0.35);
    expect(setPolylineWidth(setPolylineWidth(p, 0.35), 0).lw).toBeUndefined();

    const ins = insertPolylineVertex(p, 0, [2, 0]);
    expect(ins.pts).toHaveLength(4);
    expect(deletePolylineVertex(ins, 1)?.pts).toHaveLength(3);
  });

  it('joins end-to-end lines and polylines within fuzz distance and closes loops', () => {
    const a = line('S1', [0, 0], [5, 0]);
    const b = line('S2', [5, 0], [5, 4]);
    const c = line('S3', [0, 0], [5, 4]); // reversed direction, closes loop!
    const res = joinPolylines(a, [b, c], 1e-3);
    expect(res.joinedIds.sort()).toEqual(['S2', 'S3']);
    expect(res.item.closed).toBe(true);
    expect(res.item.pts).toHaveLength(3);
  });

  it('lengthens lines, open polylines (with cable metadata) and arcs by delta, percent and total', () => {
    const l = line('L1', [0, 0], [10, 0]);
    expect(nearEndOf(l, [9, 0])).toBe('end');
    expect(nearEndOf(l, [1, 0])).toBe('start');

    const lDelta = lengthenItem(l, 'end', 'delta', 5)!;
    expect(lengthenLength(lDelta)).toBeCloseTo(15);
    expect(lDelta.pts[1]).toEqual([15, 0]);

    const lPct = lengthenItem(l, 'start', 'percent', 150)!;
    expect(lengthenLength(lPct)).toBeCloseTo(15);
    expect(lPct.pts[0]).toEqual([-5, 0]);

    const route = pline('C1', [[0, 0], [6, 0], [6, 4]], { layer: 'E-CABLE', cable: { feederId: 'F1' } });
    const rTot = lengthenItem(route, 'end', 'total', 12)!;
    expect(lengthenLength(rTot)).toBeCloseTo(12);
    expect(rTot.cable).toEqual({ feederId: 'F1' });
    expect(rTot.pts[2]).toEqual([6, 6]);

    const arc: SketchItem = { id: 'A1', kind: 'arc', layer: 'LV-SKETCH', pts: [[0, 0]], r: 10, a0: 0, a1: Math.PI / 2 };
    const aLen = lengthenItem(arc, 'end', 'delta', 5)!;
    expect(lengthenLength(aLen)!).toBeCloseTo(Math.PI * 5 + 5, 4);
  });
});
