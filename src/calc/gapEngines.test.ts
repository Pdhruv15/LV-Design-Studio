import { describe, expect, it } from 'vitest';
import { rodGroupResistance, rodResistance, rodsForTarget } from './earthElectrode';
import { sizeChillers } from './chillerPlant';
import { sizeSourceLink } from './sourceLinks';
import { deratedAmpacityA } from './electrical';

describe('earth electrode resistance', () => {
  it('works out one rod: 100 Ω·m, 3 m × 16 mm', () => {
    // 100 ÷ (2π × 3) × (ln(24 ÷ 0.016) − 1) = 5.305 × 6.313
    expect(rodResistance(100, 3, 16)).toBeCloseTo(33.5, 1);
    expect(rodResistance(0, 3, 16)).toBeNaN();
  });
  it('gives two rods more than half of one, nearing half as they stand apart', () => {
    const g = { soilOhmM: 100, rodLengthM: 3, rodDiameterMm: 16, rods: 2, spacingM: 6 };
    const r = rodResistance(100, 3, 16);
    // Two equal rods: (R + ρ ÷ (2πs)) ÷ 2
    expect(rodGroupResistance(g)).toBeCloseTo((r + 100 / (2 * Math.PI * 6)) / 2, 9);
    expect(rodGroupResistance({ ...g, spacingM: 6000 })).toBeCloseTo(r / 2, 2);
    expect(rodGroupResistance({ ...g, spacingM: 1 })).toBeNaN();
  });
  it('finds the rods needed for a target, or none', () => {
    const g = { soilOhmM: 20, rodLengthM: 3, rodDiameterMm: 16, spacingM: 6 };
    const n = rodsForTarget(g, 2)!;
    expect(rodGroupResistance({ ...g, rods: n })).toBeLessThanOrEqual(2);
    expect(rodGroupResistance({ ...g, rods: n - 1 })).toBeGreaterThan(2);
    expect(rodsForTarget({ ...g, soilOhmM: 1000 }, 1)).toBeUndefined();
  });
});

describe('source links', () => {
  it('sizes a 500 kVA generator link on its rated current', () => {
    const l = sizeSourceLink({ ambientC: 40, vdTempC: undefined }, 500, 400, 30)!;
    expect(l.ratedA).toBeCloseTo(721.7, 1);
    expect(l.breakerA).toBe(800);
    expect(deratedAmpacityA(l.cable!.csaMm2, 40, l.cable!.runs)).toBeGreaterThanOrEqual(800);
  });
  it('takes the busway that carries the breaker, and nothing for a source without kVA', () => {
    expect(sizeSourceLink({ ambientC: 40, vdTempC: undefined }, 1000, 400, 10, 1, [2000, 1250, 1600])!.buswayA).toBe(1600);
    expect(sizeSourceLink({ ambientC: 40, vdTempC: undefined }, 0, 400, 10)).toBeUndefined();
  });
});

describe('chiller plant', () => {
  it('chooses the fewest units, counts the duty units only', () => {
    const p = sizeChillers(1000, [100, 150, 200], 1.2, { minDuty: 2, standby: 1 })!;
    expect(p.tr).toBeCloseTo(284.3, 1);
    expect([p.duty, p.standby, p.unitTr]).toEqual([2, 1, 150]);
    expect(p.electricalKw).toBeCloseTo(360, 9);
    expect(sizeChillers(100000, [100], 1.2)).toBeUndefined();
  });
});
