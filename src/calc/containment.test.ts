import { describe, expect, it } from 'vitest';
import { calcContainment, CONTAINMENT_DEFAULT, containmentSvg, type ContainmentInput } from './containment';

const cables = [{ name: 'a', cores: 4, csaMm2: 0, qty: 3, odMm: 20 }];
const base = { ...CONTAINMENT_DEFAULT, cables, sparePct: 0 };

describe('custom containment', () => {
  it('tray width: touching = sum of diameters, spaced = with one diameter between', () => {
    expect(calcContainment({ ...base, layout: 'touching' }).widthMm).toBe(75); // 60 → 75
    expect(calcContainment({ ...base, layout: 'spaced' }).widthMm).toBe(100); // 100
  });
  it('trunking at 45 % space factor', () => {
    const r = calcContainment({ ...base, type: 'trunking', fillPct: 45 });
    expect(r.widthMm * r.heightMm).toBeGreaterThanOrEqual((3 * Math.PI * 100) / 0.45);
    expect(r.fillPct).toBeLessThanOrEqual(45);
  });
  it('conduit: 40 % for three cables, one size up when needed', () => {
    const r = calcContainment({ ...base, type: 'conduit', cables: [{ name: 'w', cores: 1, csaMm2: 0, qty: 3, odMm: 6 }] });
    expect(r.size).toContain('Ø 20 mm');
    expect(r.fillPct).toBeLessThanOrEqual(40);
  });
  it('buried: soil, temperature and grouping factors', () => {
    const t = calcContainment({ ...base, type: 'trench', soilResistivity: 2.5, groundTempC: 20, spacing: 'touching' });
    expect(t.soil!.resistivity).toBeCloseTo(1, 6);
    expect(t.soil!.temp).toBeCloseTo(1, 6);
    expect(t.soil!.group).toBe(0.65);
    const d = calcContainment({ ...base, type: 'ducts' });
    expect(d.runs).toBe(4); // 3 + 1 spare (25 % → at least one)
    expect(containmentSvg(d, { ...base, type: 'ducts' })).toContain('<svg');
  });
  it('looks up diameters from the cable data', () => {
    const r = calcContainment({ ...CONTAINMENT_DEFAULT });
    expect(r.lines.every((l) => l.od > 0)).toBe(true);
  });

  const one = (odMm: number, qty = 1) => ({ name: `C${odMm}`, cores: 4, csaMm2: 35, qty, odMm });
  const own: ContainmentInput = { ...CONTAINMENT_DEFAULT, sparePct: 0 };

  it('one diameter apart: the gap is the larger cable\'s diameter, as in the tray schedule', () => {
    const cables = [one(70), one(20, 3)];
    // 70 + 70 + 20 + 20 + 20 + 20 + 20 = 240 mm
    expect(calcContainment({ ...own, depthMm: 100, cables })).toMatchObject({ widthMm: 300, runs: 1, status: 'ok' });
    // + 75 mm each side = 390, to 50 mm
    expect(calcContainment({ ...own, type: 'trench', cables }).widthMm).toBe(400);
  });

  it('part of a cable counts as a cable', () => {
    expect(calcContainment({ ...own, cables: [{ ...one(20, 2.2), kgPerM: 1 }] })).toMatchObject({ count: 3, kgPerM: 3, sumOdMm: 60 });
  });

  it('conduit: three cables use the 40 % limit, not the 31 % of the first two', () => {
    expect(calcContainment({ ...own, type: 'conduit', cables: [one(22.94), one(9.9), one(6.53)] })).toMatchObject({ size: 'Ø 50 mm conduit', status: 'ok' });
  });

  it('a cable too big for the ducts is said', () => {
    const duct = (od: number) => calcContainment({ ...own, type: 'ducts', groundTempC: 20, soilResistivity: 1, cables: [one(od)] });
    expect(duct(133)).toMatchObject({ status: 'ok' });
    expect(duct(140).status).toBe('warn');
    expect(duct(140).notes[0]).toBe('The 140 mm cable needs a duct of at least 210 mm (1.5 × its diameter); the biggest here is Ø 200 mm');
    expect(duct(210).status).toBe('fail');
  });

  it('sizes outside the cable data: bigger is a warning, no such cable asks for the diameter', () => {
    const at = (cores: number, csaMm2: number) => calcContainment({ ...own, depthMm: 150, cables: [{ name: 'X', cores, csaMm2, qty: 1 }] });
    expect(at(4, 630)).toMatchObject({ status: 'warn', notes: [expect.stringContaining('bigger than any size'), expect.anything()] });
    expect(at(5, 16)).toMatchObject({ status: 'fail', noFit: 'Enter the outside diameter of X (5C × 16 mm²) — it is not in the cable data' });
  });

  it('values that can\'t be used are named, and only those the type uses', () => {
    const why = (patch: Partial<ContainmentInput>) => calcContainment({ ...own, cables: [one(20, 2)], ...patch }).noFit;
    expect(why({ depthMm: 0 })).toBe('Enter a side height above 0 mm');
    expect(why({ layout: 'fill', fillPct: -5 })).toBe('Enter a fill limit from 1 to 100 %');
    expect(why({ fillPct: -5 })).toBeUndefined();
    expect(why({ type: 'trunking', fillPct: -5 })).toBe('Enter a space factor from 1 to 100 %');
    expect(why({ type: 'conduit', conduitFillPct: 150 })).toContain('conduit fill limit');
    expect(why({ sparePct: -50 })).toBe('Enter a spare of 0 % or more');
    expect(why({ type: 'conduit', sparePct: -50 })).toBeUndefined();
    expect(why({ type: 'trench', burialDepthM: 0 })).toBe('Enter a burial depth above 0 m');
    expect(why({ type: 'ducts', soilResistivity: NaN })).toBe('Enter a soil thermal resistivity above 0 K·m/W');
    expect(why({ type: 'trench', groundTempC: NaN })).toBe('Enter the ground temperature');
    expect(why({ cables: [one(-5)] })).toContain('Enter the outside diameter');
    expect(why({ cables: [{ ...one(20), qty: NaN }] })).toContain('Enter the number of cables');
    expect(why({ maxWidthMm: 50, cables: [one(87)] })).toBe('The 87 mm cable is wider than the widest tray allowed (50 mm)');
    expect(why({ layout: 'fill', fillPct: 20, depthMm: 25, maxWidthMm: 300, cables: [one(83)] })).toBe('The 83 mm cable alone is over the 20 % fill limit of the widest tray allowed (300 mm) — use a deeper tray');
  });

  it('ground hotter or soil drier than the factors cover is a warning', () => {
    const at = (patch: Partial<ContainmentInput>) => calcContainment({ ...own, type: 'trench', groundTempC: 50, soilResistivity: 1, cables: [one(20)], ...patch });
    expect(at({}).status).toBe('ok');
    expect(at({ groundTempC: 95 })).toMatchObject({ status: 'warn', notes: [expect.stringContaining('above the 50 °C'), expect.anything()] });
    expect(at({ groundTempC: 20, soilResistivity: 4 })).toMatchObject({ status: 'warn', notes: [expect.stringContaining('above the 3 K·m/W'), expect.anything()] });
  });
});
