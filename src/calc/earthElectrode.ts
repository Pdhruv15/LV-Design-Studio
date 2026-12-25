/** Earth electrode resistance worked out from the soil, for comparing with the target resistance of an earth pit group.
 *
 * One vertical rod in uniform soil: R = ρ ÷ (2πL) × (ln(8L ÷ d) − 1), the standard expression for a driven rod
 * (IEC 60364-5-54 and BS 7430 name the method). Several rods share the soil around them: the current of each rod raises the
 * potential of the others by ρ ÷ (2πs) per ampere at the distance s. All rods are bonded, so they have one potential;
 * the currents follow from that, and the group resistance is the potential ÷ the total current.
 *
 * An estimate for the design: real soil is layered and changes with the season, so the measured value decides. */

export interface RodGroup {
  soilOhmM: number; // soil resistivity ρ, Ω·m
  rodLengthM: number;
  rodDiameterMm: number;
  rods: number;
  /** Distance between neighbours in a straight row, m. */
  spacingM: number;
}

const positive = (v: number) => Number.isFinite(v) && v > 0;

/** Resistance of one rod, Ω; NaN when a value is missing. */
export function rodResistance(soilOhmM: number, rodLengthM: number, rodDiameterMm: number): number {
  if (!positive(soilOhmM) || !positive(rodLengthM) || !positive(rodDiameterMm)) return NaN;
  return (soilOhmM / (2 * Math.PI * rodLengthM)) * (Math.log((8 * rodLengthM) / (rodDiameterMm / 1000)) - 1);
}

/** Solves A·x = 1 by elimination (A is small, symmetric and has its largest values on the diagonal). */
function solveOnes(a: number[][]): number[] {
  const n = a.length, m = a.map((row) => [...row, 1]);
  for (let i = 0; i < n; i++) for (let r = i + 1; r < n; r++) {
    const k = m[r][i] / m[i][i];
    for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c];
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (m[i][n] - m[i].slice(i + 1, n).reduce((s, v, j) => s + v * x[i + 1 + j], 0)) / m[i][i];
  return x;
}

/** Resistance of a row of bonded rods, Ω; NaN when a value is missing or the rods stand closer than their length
 * (they then act nearly as one rod, which this method does not describe). */
export function rodGroupResistance(g: RodGroup): number {
  const one = rodResistance(g.soilOhmM, g.rodLengthM, g.rodDiameterMm), n = Math.round(g.rods);
  if (!Number.isFinite(one) || !(n >= 1)) return NaN;
  if (n === 1) return one;
  if (!positive(g.spacingM) || g.spacingM < g.rodLengthM) return NaN;
  const mutual = (i: number, j: number) => g.soilOhmM / (2 * Math.PI * g.spacingM * Math.abs(i - j));
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? one : mutual(i, j))));
  return 1 / solveOnes(a).reduce((s, v) => s + v, 0);
}

/** The fewest rods in the row that reach the target, up to `max`; undefined when none do. */
export function rodsForTarget(g: Omit<RodGroup, 'rods'>, targetOhm: number, max = 20): number | undefined {
  if (!positive(targetOhm)) return undefined;
  for (let rods = 1; rods <= max; rods++) if (rodGroupResistance({ ...g, rods }) <= targetOhm) return rods;
  return undefined;
}
