/** Chiller plant from the cooling load of the group sheets: tons of refrigeration, number of units and electrical kW. */

/** 1 ton of refrigeration = 3.517 kW of cooling. */
export const KW_PER_TR = 3.517;

export interface ChillerPlant { coolingKw: number; tr: number; duty: number; standby: number; unitTr: number; /** Electrical load of the duty units, kW. */ electricalKw: number; /** One unit, kW. */ unitKw: number }

/** The fewest units of the listed sizes that carry the cooling load (`minDuty` at least), the smallest size that does. The
 * electrical load is that of the duty units at full output; standby units are listed, never counted. */
export function sizeChillers(coolingKw: number, unitSizesTr: number[], kwPerTr: number, o: { minDuty?: number; standby?: number; maxUnits?: number } = {}): ChillerPlant | undefined {
  if (!(coolingKw > 0) || !(kwPerTr > 0)) return undefined;
  const tr = coolingKw / KW_PER_TR, sizes = unitSizesTr.filter((s) => s > 0).sort((a, b) => a - b);
  for (let duty = Math.max(1, o.minDuty ?? 1); duty <= (o.maxUnits ?? 12); duty++) {
    const unitTr = sizes.find((s) => s * duty >= tr - 1e-9);
    if (unitTr) return { coolingKw, tr, duty, standby: Math.max(0, o.standby ?? 0), unitTr, unitKw: unitTr * kwPerTr, electricalKw: unitTr * duty * kwPerTr };
  }
  return undefined;
}
