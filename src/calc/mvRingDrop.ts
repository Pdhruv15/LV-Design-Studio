/** Voltage drop along an MV loop in normal running: ΔU = √3 · I · (R cos φ + X sin φ) · l, added from the supply to
 * each section's far end. An open ring is followed from both ends towards its open point. */
export interface DropSection { currentA?: number; lengthM?: number; rOhmPerKm?: number; xOhmPerKm?: number }

/** The cumulative drop (% of nominal) at the far end of each section; undefined from the first section with a figure
 * missing. `open`: the index of the open section of an open ring. */
export function ringDropPct(sections: readonly DropSection[], kv: number, pf: number, open?: number): (number | undefined)[] {
  const sin = Math.sqrt(Math.max(0, 1 - pf * pf));
  const out: (number | undefined)[] = sections.map(() => undefined);
  const walk = (indexes: number[]) => {
    let total = 0;
    for (const i of indexes) {
      const s = sections[i];
      if (s.currentA === undefined || s.lengthM === undefined || s.rOhmPerKm === undefined || s.xOhmPerKm === undefined || !(kv > 0)) return;
      total += (Math.sqrt(3) * s.currentA * (s.rOhmPerKm * pf + s.xOhmPerKm * sin) * s.lengthM) / 1000 / (kv * 10);
      out[i] = total;
    }
  };
  const all = sections.map((_, i) => i);
  if (open === undefined) walk(all);
  else {
    walk(all.slice(0, open));
    walk(all.slice(open + 1).reverse());
  }
  return out;
}
