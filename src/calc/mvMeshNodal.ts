/** The nodal solver of the MV mesh, for its load flow and its fault levels: a complex admittance matrix turned into the
 * impedance matrix once, so that every node's Thevenin impedance and every load-flow step come from the same inverse. */

export type Z = { r: number; x: number };

/** A square complex matrix, row by row. */
export interface Matrix { n: number; re: Float64Array; im: Float64Array }

export const matrix = (n: number): Matrix => ({ n, re: new Float64Array(n * n), im: new Float64Array(n * n) });

/** Add the admittance 1 / z between nodes `a` and `b`, or from `a` to earth when there is no `b`. */
export function addBranch(m: Matrix, z: Z, a: number, b?: number): void {
  const d = z.r * z.r + z.x * z.x, re = z.r / d, im = -z.x / d;
  const at = (i: number, j: number, s: number) => { m.re[i * m.n + j] += s * re; m.im[i * m.n + j] += s * im; };
  at(a, a, 1);
  if (b === undefined) return;
  at(b, b, 1); at(a, b, -1); at(b, a, -1);
}

/** The inverse (Gauss-Jordan, partial pivoting), or undefined for a singular matrix. */
export function invert(m: Matrix): Matrix | undefined {
  const n = m.n, ar = m.re.slice(), ai = m.im.slice(), out = matrix(n), br = out.re, bi = out.im;
  for (let i = 0; i < n; i++) br[i * n + i] = 1;
  for (let col = 0; col < n; col++) {
    let p = col, best = 0;
    for (let i = col; i < n; i++) { const h = Math.abs(ar[i * n + col]) + Math.abs(ai[i * n + col]); if (h > best) { best = h; p = i; } }
    if (!(best > 1e-12) || !Number.isFinite(best)) return undefined;
    if (p !== col) for (const M of [ar, ai, br, bi]) for (let j = 0; j < n; j++) { const t = M[col * n + j]; M[col * n + j] = M[p * n + j]; M[p * n + j] = t; }
    const pr = ar[col * n + col], pi = ai[col * n + col], d = pr * pr + pi * pi, ir = pr / d, ii = -pi / d;
    for (let j = 0; j < n; j++) {
      const k = col * n + j;
      let r = ar[k], s = ai[k]; ar[k] = r * ir - s * ii; ai[k] = r * ii + s * ir;
      r = br[k]; s = bi[k]; br[k] = r * ir - s * ii; bi[k] = r * ii + s * ir;
    }
    for (let i = 0; i < n; i++) {
      if (i === col) continue;
      const fr = ar[i * n + col], fi = ai[i * n + col];
      if (fr === 0 && fi === 0) continue;
      for (let j = 0; j < n; j++) {
        const k = i * n + j, c = col * n + j;
        ar[k] -= fr * ar[c] - fi * ai[c]; ai[k] -= fr * ai[c] + fi * ar[c];
        br[k] -= fr * br[c] - fi * bi[c]; bi[k] -= fr * bi[c] + fi * br[c];
      }
    }
  }
  return out;
}
