import type { SketchItem } from '../types';

/** Design CAD → Annotate → Centre lines (v2.402): Centre mark (CENTERMARK) and Centre line (CENTERLINE). Both draw
 * ordinary lines in the Center linetype, so they print and save to DXF / DWG as any line; they do not follow the
 * circle or lines they were drawn from. `ext` is how far they run past the circle or the lines (drawing units). */

type Pt = [number, number];
type Drawn = Omit<SketchItem, 'id'>;

/** A circle's or arc's centre mark: a horizontal and a vertical line through its centre, `ext` past it each side. */
export function centreMark(c: Pt, r: number, ext: number, layer: string): Drawn[] {
  const d = r + ext;
  return [
    { kind: 'line', layer, lt: 'center', pts: [[c[0] - d, c[1]], [c[0] + d, c[1]]] },
    { kind: 'line', layer, lt: 'center', pts: [[c[0], c[1] - d], [c[0], c[1] + d]] }
  ];
}

/** The centre line between two lines: from the middle of their starts to the middle of their ends (the second turned
 * to run the same way as the first), `ext` past each end. Undefined when it would have no length. */
export function centreLine(a: [Pt, Pt], b: [Pt, Pt], ext: number, layer: string): Drawn | undefined {
  const da: Pt = [a[1][0] - a[0][0], a[1][1] - a[0][1]], db: Pt = [b[1][0] - b[0][0], b[1][1] - b[0][1]];
  const [b0, b1] = da[0] * db[0] + da[1] * db[1] < 0 ? [b[1], b[0]] : [b[0], b[1]];
  const p: Pt = [(a[0][0] + b0[0]) / 2, (a[0][1] + b0[1]) / 2], q: Pt = [(a[1][0] + b1[0]) / 2, (a[1][1] + b1[1]) / 2];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (!(len > 1e-9)) return undefined;
  const u: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  return { kind: 'line', layer, lt: 'center', pts: [[p[0] - u[0] * ext, p[1] - u[1] * ext], [q[0] + u[0] * ext, q[1] + u[1] * ext]] };
}
