/** Normalises any rotation angle to [0, 360) rounded to 2 decimal places. */
export function normalizeDeg(deg: number | undefined): number {
  if (deg === undefined || !Number.isFinite(deg)) return 0;
  const r = Math.round((((deg % 360) + 360) % 360) * 100) / 100;
  return r >= 360 ? 0 : r;
}
