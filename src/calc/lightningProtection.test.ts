import { describe, expect, it } from 'vitest';
import { eseRadiusM, lightningBoqLines, lightningProtection, lpsLayout, type LpsInputs } from './lightningProtection';

// A 40 × 25 m flat roof, 18 m high. The class values are the engineer's own entries, as in a project.
const base: LpsInputs = {
  lengthM: 40, widthM: 25, heightM: 18, method: 'mesh', lpsClass: 'II', riskRef: 'RA-01',
  meshM: 10, sphereRadiusM: 30, downSpacingM: 10, rodHeightM: 3, angleDeg: 45,
  eseMastM: 5, eseDeltaTUs: 60, eseDownPerTerminal: 2, earthPitPerDown: true
};
const method = (i: LpsInputs, id: LpsInputs['method']) => lightningProtection(i).methods.find((m) => m.method === id)!;

describe('lightning protection — concept (IEC 62305-3 methods; NFC 17-102 for ESE)', () => {
  it('building figures: perimeter, roof area and the centre-to-corner distance', () => {
    const r = lightningProtection(base);
    expect([r.perimeterM, r.roofAreaM2, r.halfDiagonalM]).toEqual([130, 1000, 23.58]);
  });

  it('mesh: runs inside the roof edge so that no mesh is larger than the size entered', () => {
    const m = method(base, 'mesh');
    // 40 m in four 10 m bays → 3 runs of 25 m; 25 m in three bays → 2 runs of 40 m; plus the 130 m edge.
    expect(m).toMatchObject({ status: 'ok', meshRuns: 5, roofConductorM: 285, terminals: 0 });
  });

  it('mesh: a roof that is a whole number of meshes gets no extra run', () => {
    expect(method({ ...base, lengthM: 30, widthM: 20 }, 'mesh')).toMatchObject({ meshRuns: 3, roofConductorM: 100 + 2 * 20 + 1 * 30 });
  });

  it('protection angle: radius h · tan α, one rod at the centre of each bay it covers', () => {
    const m = method(base, 'angle');
    expect(m.radiusM).toBe(3);
    // Fewest bays with a diagonal of 6 m or less: 10 along 40 m by 6 across 25 m.
    expect(m.terminals).toBe(60);
    expect(m.gridM).toEqual([4, 4.17]);
    // The 130 m roof edge, 6 runs of 40 m and 10 runs of 25 m.
    expect(m.roofConductorM).toBe(130 + 240 + 250);
    expect(m.working).toContain('Roof conductor: roof edge 130 m + 6 runs of 40 m + 10 runs of 25 m');
    expect(lightningBoqLines({ ...base, method: 'angle' }).find((l) => l.key === 'lps:roof')?.qty).toBe(620);
  });

  it('rods by angle and ESE: the fewest equal bays whose corners are within the radius', () => {
    // Rp 31.95 m on 150 × 60 m: bays of 50 × 30 m have a 29.15 m half diagonal, so 3 × 2, not 4 × 2 near-squares.
    const hall = { ...base, lengthM: 150, widthM: 60, heightM: 15, method: 'ese' as const, eseMastM: 3, sphereRadiusM: 28, eseDeltaTUs: 30 };
    expect(method(hall, 'ese')).toMatchObject({ terminals: 6, gridM: [50, 30] });
    expect(lightningProtection(hall).downConductors).toBe(12);
    expect(method({ ...base, lengthM: 30, widthM: 18, angleDeg: 62 }, 'angle')).toMatchObject({ terminals: 10, gridM: [6, 9], roofConductorM: 246 });
    // One central rod: the corner is 5.1 m away, the radius 5.2 m.
    expect(method({ ...base, lengthM: 10, widthM: 2, angleDeg: 60 }, 'angle')).toMatchObject({ terminals: 1, gridM: [10, 2] });
    for (let n = 0; n < 400; n++) {
      const lengthM = 5 + ((n * 37) % 146), widthM = 3 + ((n * 23) % 78), rodHeightM = 1 + ((n * 7) % 50) / 10, radius = rodHeightM * Math.tan(Math.PI / 4);
      const m = method({ ...base, lengthM, widthM, rodHeightM, angleDeg: 45 }, 'angle');
      expect(Math.hypot(lengthM / m.bays![0], widthM / m.bays![1]) / 2).toBeLessThanOrEqual(radius + 1e-6);
      let least = Infinity;
      for (let x = 1; x <= 250; x++) for (let y = 1; x * y < least && y <= 150; y++) if (Math.hypot(lengthM / x, widthM / y) / 2 <= radius * (1 + 1e-9)) least = x * y;
      expect(m.terminals).toBe(least);
    }
  });

  it('a building taller than the rolling sphere radius gives a side strike warning', () => {
    const side = (l: Partial<LpsInputs>) => lightningProtection({ ...base, ...l }).checks.filter((c) => /strike its sides/.test(c.text)).map((c) => c.status);
    expect(side({ heightM: 75 })).toEqual(['warn']);
    expect(side({ heightM: 75, method: 'ese' })).toEqual(['warn']);
    expect([side({ heightM: 30 }), side({ heightM: 75, sphereRadiusM: undefined }), side({ heightM: 75, meshM: undefined })]).toEqual([[], [], []]);
  });

  it('rolling sphere: the sphere resting on four rod tips must stay off the roof', () => {
    const m = method(base, 'sphere');
    // 2·√(2 × 30 × 3 − 3²) = 26.15 m diagonal → 18.49 m squares → 4 × 3 rods.
    expect(m.terminals).toBe(12);
    expect(m.gridM).toEqual([13.33, 12.5]);
    expect(m.radiusM).toBe(13.08);
    const [gx, gy] = m.gridM!;
    const sag = 30 - Math.sqrt(30 * 30 - (Math.hypot(gx, gy) / 2) ** 2);
    expect(sag).toBeLessThan(3);
  });

  it('rolling sphere: a rod as tall as the sphere radius is refused', () => {
    expect(method({ ...base, rodHeightM: 30 }, 'sphere').status).toBe('data');
  });

  it('ESE: protection radius, in proportion to the height below 5 m, not applicable below 2 m', () => {
    expect(eseRadiusM(5, 30, 60)).toBeCloseTo(Math.sqrt(7475), 10); // 300 − 25 + 60 × 120
    expect(eseRadiusM(4, 30, 60)).toBeCloseTo((4 * Math.sqrt(7475)) / 5, 10);
    expect(eseRadiusM(1.9, 30, 60)).toBeNaN();
  });

  it('ESE: one terminal when its radius reaches the far corner, flagged as not an IEC method', () => {
    const m = method(base, 'ese');
    expect(m).toMatchObject({ status: 'warn', terminals: 1, radiusM: 86.46 });
    expect(m.note).toMatch(/not an IEC 62305 method/);
  });

  it('ESE: a small radius needs several terminals', () => {
    const m = method({ ...base, lengthM: 200, widthM: 150, eseDeltaTUs: 10, sphereRadiusM: 20 }, 'ese');
    // Rp = √(200 − 25 + 10 × 50) = 25.98 m → 33.33 × 37.5 m bays, 25.09 m to a corner → 6 × 4.
    expect(m.radiusM).toBe(25.98);
    expect(m.terminals).toBe(24);
  });

  it('down conductors: one at each corner, each side divided by the spacing entered', () => {
    const r = lightningProtection(base);
    expect(r).toMatchObject({ downConductors: 14, downSpacingM: 10, downConductorM: 252, earthPits: 14, testJoints: 14, ringConductorM: 130 });
    expect(lightningProtection({ ...base, lengthM: 3, widthM: 2 })).toMatchObject({ downConductors: 4, downSpacingM: 3 });
    expect(lightningProtection({ ...base, earthPitPerDown: false }).earthPits).toBe(0);
  });

  it('down conductors for ESE come from the number entered for each terminal', () => {
    expect(lightningProtection({ ...base, method: 'ese' }).downConductors).toBe(2);
    const r = lightningProtection({ ...base, method: 'ese', eseDownPerTerminal: undefined });
    expect(r.downConductors).toBe(0);
    expect(r.checks.some((c) => c.status === 'bad' && /DATA REQUIRED/.test(c.text))).toBe(true);
  });

  it('ESE: a single down conductor for the whole building gives a warning, two do not', () => {
    const one = lightningProtection({ ...base, method: 'ese', eseDownPerTerminal: 1 });
    expect(one.downConductors).toBe(1);
    expect(one.downSpacingM).toBeUndefined();
    expect(one.checks.filter((c) => /Only one down conductor/.test(c.text)).map((c) => c.status)).toEqual(['warn']);
    expect(lightningProtection({ ...base, method: 'ese' }).checks.some((c) => /Only one down conductor/.test(c.text))).toBe(false);
  });

  it('ESE: roof conductor from each mast to its down conductors, parallel to the roof edges', () => {
    const roof = (l: Partial<LpsInputs>) => method({ ...base, ...l }, 'ese').roofConductorM;
    // One mast at the centre, 20 + 12.5 m from any corner.
    expect([1, 2, 4].map((n) => roof({ eseDownPerTerminal: n }))).toEqual([32.5, 65, 130]);
    // Six: the corners and the middle of each 40 m side, 12.5 m from the mast.
    expect(roof({ eseDownPerTerminal: 6 })).toBe(130 + 2 * 12.5);
    // Rp 25.98 m on 60 × 30 m: masts at (15, 15) and (45, 15), each to its own two corners.
    const two = { lengthM: 60, widthM: 30, eseDeltaTUs: 10, sphereRadiusM: 20 };
    expect(method({ ...base, ...two }, 'ese').terminals).toBe(2);
    expect(roof(two)).toBe(4 * 30);
    // Nine masts on 96 × 96 m with one each: the shortest total, checked outside the app.
    const nine = { ...two, lengthM: 96, widthM: 96, eseDownPerTerminal: 1 };
    expect(method({ ...base, ...nine }, 'ese').terminals).toBe(9);
    expect(roof(nine)).toBe(272);
    expect(roof({ eseDownPerTerminal: undefined })).toBe(0);
    expect(method(base, 'ese').working).toContain('Roof conductor 65 m: from the foot of each mast to its 2 down conductors');
  });

  it('down conductors stand at every corner and never further apart than the spacing entered', () => {
    for (const [lengthM, widthM, downSpacingM] of [[40, 25, 10], [60, 40, 15], [20, 15, 20], [100, 7, 12], [33, 33, 10]]) {
      const i = { ...base, lengthM, widthM, downSpacingM }, r = lightningProtection(i), { downs } = lpsLayout(i, r);
      expect(downs.length).toBe(r.downConductors);
      for (const c of [[0, 0], [lengthM, 0], [lengthM, widthM], [0, widthM]]) expect(downs).toContainEqual(c);
      const gaps = downs.map(([x, y], k) => { const [a, b] = downs[(k + 1) % downs.length]; return Math.abs(a - x) + Math.abs(b - y); });
      expect(Math.max(...gaps)).toBeLessThanOrEqual(downSpacingM + 0.01);
      expect(Math.max(...gaps)).toBeCloseTo(r.downSpacingM!, 1);
    }
    const e = (n: number) => { const i = { ...base, method: 'ese' as const, eseDownPerTerminal: n }; return lpsLayout(i, lightningProtection(i)).downs; };
    expect(e(2)).toEqual([[0, 0], [40, 25]]);
    expect(e(4)).toEqual([[0, 0], [40, 0], [40, 25], [0, 25]]);
    expect(e(5)).toEqual([[0, 0], [20, 0], [40, 0], [40, 25], [0, 25]]);
  });

  it('nothing is assumed: a missing value gives DATA REQUIRED for the method that needs it only', () => {
    const r = lightningProtection({ lengthM: 40, widthM: 25, heightM: 18, method: 'mesh' });
    expect(r.methods.map((m) => m.status)).toEqual(['data', 'data', 'data', 'data']);
    expect(r.selected.missing).toEqual(['mesh size']);
    expect(r.downConductors).toBe(0);
    expect(r.checks.filter((c) => c.status === 'bad').length).toBe(2); // class, air termination
    const partial = lightningProtection({ ...base, sphereRadiusM: undefined });
    expect(partial.methods.map((m) => m.status)).toEqual(['ok', 'ok', 'data', 'data']);
  });

  it('checks: class and risk assessment reference', () => {
    expect(lightningProtection(base).checks.every((c) => c.status === 'ok')).toBe(true);
    expect(lightningProtection({ ...base, riskRef: ' ' }).checks.find((c) => /risk assessment/.test(c.text))?.status).toBe('warn');
  });

  it('a building with no size is invalid', () => {
    expect(lightningProtection({ ...base, widthM: 0 }).invalid).toBeDefined();
    expect(lightningProtection({ ...base, heightM: NaN }).invalid).toBeDefined();
  });

  it('roof plan layout: mesh lines, rods and down conductors', () => {
    const m = lpsLayout(base, lightningProtection(base));
    expect([m.meshX, m.meshY, m.terminals]).toEqual([[10, 20, 30], [8.33, 16.67], []]);
    expect(m.downs.length).toBe(14);
    expect(m.downs.slice(0, 6)).toEqual([[0, 0], [10, 0], [20, 0], [30, 0], [40, 0], [40, 8.33]]);
    expect(m.downs[13]).toEqual([0, 8.33]);
    const s = lpsLayout(base, lightningProtection({ ...base, method: 'sphere' }));
    expect(s.terminals.length).toBe(12);
    expect(s.terminals[0]).toEqual([0, 0]);
    expect(lpsLayout(base, lightningProtection({ ...base, method: 'ese' })).terminals).toEqual([[20, 12.5]]);
    expect(lpsLayout(base, lightningProtection({ ...base, method: 'angle' })).terminals.length).toBe(60);
    expect(lpsLayout(base, lightningProtection({ ...base, meshM: undefined }))).toMatchObject({ meshX: [], terminals: [], downs: [] });
  });

  it('BOQ lines: the chosen method only, nothing with a zero quantity, nothing while data is missing', () => {
    const mesh = lightningBoqLines(base);
    expect(mesh.map((l) => [l.key, l.qty, l.unit])).toEqual([['lps:roof', 285, 'm'], ['lps:down', 252, 'm'], ['lps:joint', 14, 'no'], ['lps:pit', 14, 'no'], ['lps:ring', 130, 'm']]);
    const ese = lightningBoqLines({ ...base, method: 'ese', earthPitPerDown: false });
    expect(ese.map((l) => [l.key, l.qty])).toEqual([['lps:roof', 65], ['lps:ese:5:60', 1], ['lps:down', 36], ['lps:joint', 2], ['lps:ring', 130]]);
    expect(ese[1].description).toBe('Lightning protection — ESE air terminal, ΔT 60 µs, on a 5 m mast');
    expect(lightningBoqLines({ ...base, method: 'sphere' }).find((l) => l.key === 'lps:rod:3')?.qty).toBe(12);
    expect(lightningBoqLines({ ...base, meshM: undefined })).toEqual([]);
    expect(lightningBoqLines({ ...base, lengthM: 0 })).toEqual([]);
  });
});
