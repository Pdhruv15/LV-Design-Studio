/** Jumpers: where two drawn lines cross without being joined, one hops over the other with a small arc. The rule is
 * fixed: the horizontal line hops and the other stays straight. No arc where lines join, meet at a corner or run along
 * each other; crossings closer than a diameter share one longer hop. */

export type Point = readonly [x: number, y: number];

export const JUMPER_R = 5;

const EPS = 1e-6;

/** Where the segment `a`–`b` crosses the horizontal segment at `y` between `x1` and `x2`, strictly inside both. */
function crossing(a: Point, b: Point, y: number, x1: number, x2: number): number | undefined {
  if (Math.abs(a[1] - b[1]) < EPS) return undefined; // parallel
  const t = (y - a[1]) / (b[1] - a[1]);
  if (t <= EPS || t >= 1 - EPS) return undefined; // the other line ends here: a join or a corner
  const x = a[0] + t * (b[0] - a[0]);
  return x > x1 + EPS && x < x2 - EPS ? x : undefined; // at this line's end: a join or a corner
}

const n = (v: number) => String(Math.round(v * 100) / 100);

/** The SVG path of each line (a polyline of points), with the jumpers it takes over the others and itself. `joins` are
 * points where lines that cross are connected (a junction dot). Lines keep their order, so each keeps its own style. */
export function jumperPaths(lines: readonly (readonly Point[])[], joins: readonly Point[] = [], r = JUMPER_R): string[] {
  const segments: [Point, Point][] = lines.flatMap((l) => l.slice(1).map((p, i): [Point, Point] => [l[i], p]));
  return lines.map((line) => {
    if (!line.length) return '';
    let d = `M${n(line[0][0])} ${n(line[0][1])}`;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i];
      if (Math.abs(ay - by) < EPS && Math.abs(ax - bx) > EPS) {
        const x1 = Math.min(ax, bx), x2 = Math.max(ax, bx), dir = bx > ax ? 1 : -1;
        const at = segments.flatMap(([a, b]) => {
          const x = crossing(a, b, ay, x1, x2);
          return x === undefined || joins.some(([jx, jy]) => Math.abs(jx - x) < EPS && Math.abs(jy - ay) < EPS) ? [] : [x];
        }).sort((p, q) => (p - q) * dir);
        // Crossings closer than a diameter merge into one hop, from the first to the last of them.
        const hops: [number, number][] = [];
        for (const x of at) {
          const last = hops[hops.length - 1];
          if (last && Math.abs(x - last[1]) < 2 * r + EPS) last[1] = x; else hops.push([x, x]);
        }
        const sweep = dir > 0 ? 1 : 0; // over the top either way
        for (const [first, last] of hops) {
          d += ` L${n(first - dir * r)} ${n(ay)} A${n(r)} ${n(r)} 0 0 ${sweep} ${n(first)} ${n(ay - r)}`;
          if (Math.abs(last - first) > EPS) d += ` L${n(last)} ${n(ay - r)}`;
          d += ` A${n(r)} ${n(r)} 0 0 ${sweep} ${n(last + dir * r)} ${n(ay)}`;
        }
      }
      d += ` L${n(bx)} ${n(by)}`;
    }
    return d;
  });
}
