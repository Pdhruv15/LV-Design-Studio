import { describe, expect, it } from 'vitest';
import { durationH, escapeRoute, needsOpenArea, openArea, pointAt, project, signViewingM, TYPICAL_FITTING } from './emergencyLighting';
import { inside } from '../model/cadMeasure';

type Pt = [number, number];
const f = TYPICAL_FITTING; // 12 m on the route, 4 m to the end wall, 9 m / 3.5 m open area

describe('emergency lighting — escape routes (BS 5266-1 / EN 1838)', () => {
  it('projects a point onto a route and finds the point at a chainage', () => {
    const route: Pt[] = [[0, 0], [20, 0], [20, 15]];
    expect(project(route, [10, 1])).toEqual({ s: 10, at: [10, 0], off: 1 });
    expect(project(route, [21, 5]).s).toBeCloseTo(25, 6);
    expect(pointAt(route, 27)).toEqual([20, 7]);
  });

  it('a straight 30 m corridor: a fitting within 4 m of the far end and 2 m of the exit, the gap split to 12 m or less', () => {
    const r = escapeRoute([[0, 0], [30, 0]], f);
    expect(r.lengthM).toBe(30);
    expect(r.fittings.map((x) => [x.at[0], x.why])).toEqual([[4, 'end'], [16, 'spacing'], [28, 'end']]);
    expect(r.maxGapM).toBe(12);
    expect(r.signs).toEqual([{ at: [30, 0], kind: 'exit' }]);
    expect(r.warnings).toEqual([]);
  });

  it('an L-shaped route: a fitting and a direction sign at the corner', () => {
    const r = escapeRoute([[0, 0], [20, 0], [20, 15]], f);
    expect(r.fittings.map((x) => x.why)).toEqual(['end', 'spacing', 'direction', 'spacing', 'end']); // 13 m from the corner to the exit fitting
    expect(r.fittings[2].at).toEqual([20, 0]);
    expect(r.signs).toContainEqual({ at: [20, 0], kind: 'direction' });
    expect(r.maxGapM).toBeLessThanOrEqual(12);
  });

  it('a slight bend is not a change of direction', () => {
    const r = escapeRoute([[0, 0], [10, 0], [20, 1.5]], f); // about 8.5°
    expect(r.fittings.some((x) => x.why === 'direction')).toBe(false);
  });

  it('points of emphasis: within 2 m lit from the route, further away an own fitting; close ones share a fitting', () => {
    const r = escapeRoute([[0, 0], [30, 0]], f, [{ at: [10, 1], kind: 'call-point' }, { at: [20, 5], kind: 'fire-equipment' }, { at: [4.3, 0.5], kind: 'exit' }]);
    expect(r.fittings).toContainEqual({ at: [10, 0], why: 'emphasis', note: 'Fire alarm call point' });
    expect(r.fittings).toContainEqual({ at: [20, 5], why: 'emphasis', note: 'Fire-fighting equipment — 5.0 m from the route: own fitting' });
    expect(r.fittings.filter((x) => Math.abs(x.at[0] - 4) < 0.5 && x.at[1] === 0)).toHaveLength(1); // the end fitting serves the door at 4.3 m
    expect(r.warnings).toContain('1 point is more than 2 m from the route and gets its own fitting.');
  });

  it('the exit door is a point of emphasis: a fitting within 2 m of it, on short routes too', () => {
    for (const L of [1, 3, 5, 6, 7, 9, 40]) {
      const xs = escapeRoute([[0, 0], [L, 0]], f).fittings.map((x) => x.at[0]);
      expect(L - Math.max(...xs)).toBeLessThanOrEqual(2);
      expect(Math.min(...xs)).toBeLessThanOrEqual(4);
      expect(xs).toHaveLength(L <= 6 ? 1 : L === 40 ? 4 : 2);
    }
  });

  it('warns when a single fitting lights the route', () => {
    const warned = (L: number, e: Parameters<typeof escapeRoute>[2] = []) => escapeRoute([[0, 0], [L, 0]], f, e).warnings.some((w) => w.startsWith('Only one fitting lights this route'));
    expect(warned(6)).toBe(true);
    expect(warned(7)).toBe(false);
    expect(warned(5, [{ at: [2, 6], kind: 'first-aid' }])).toBe(true); // its own fitting, 6 m off, does not light the route
    expect(warned(6, [{ at: [1, 0], kind: 'call-point' }])).toBe(false); // a second fitting on the route
  });

  it('points close together: none is left more than 2 m from a fitting', () => {
    const points: Pt[] = Array.from({ length: 8 }, (_, i) => [12 + 0.4 * i, 0.5]);
    const r = escapeRoute([[0, 0], [40, 0]], f, points.map((at) => ({ at, kind: 'call-point' as const })));
    for (const q of points) expect(Math.min(...r.fittings.map((x) => Math.hypot(x.at[0] - q[0], x.at[1] - q[1])))).toBeLessThanOrEqual(2);
  });

  it('flags a route longer than the exit sign can be seen from', () => {
    expect(signViewingM(150)).toBe(30);
    expect(signViewingM(150, false)).toBe(15);
    const r = escapeRoute([[0, 0], [70, 0]], f, [], signViewingM(150));
    expect(r.warnings[0]).toMatch(/^A point on the route is 70\.0 m from the nearest exit sign, more than its 30 m viewing distance/);
  });

  it('rejects a route without length or a fitting without spacing', () => {
    expect(escapeRoute([[0, 0]], f).invalid).toMatch(/Draw the escape route/);
    expect(escapeRoute([[0, 0], [10, 0]], { ...f, routeSpacingM: 0 }).invalid).toMatch(/spacing table/);
  });
});

describe('emergency lighting — open areas, signs and duration', () => {
  it('open area lighting for rooms over 60 m², or on an escape route', () => {
    expect(needsOpenArea(60)).toBe(false);
    expect(needsOpenArea(61)).toBe(true);
    expect(needsOpenArea(20, true)).toBe(true);
  });

  it('a 12 × 10 m room: cells no larger than 7 m (twice the 3.5 m wall distance), walls within 3.5 m', () => {
    const r = openArea([[0, 0], [12, 0], [12, 10], [0, 10]], f);
    expect(r.areaM2).toBe(120);
    expect(r.fittings.map((x) => x.at)).toEqual([[3, 2.5], [9, 2.5], [3, 7.5], [9, 7.5]]);
    expect(Math.max(r.spacingXM, r.spacingYM) / 2).toBeLessThanOrEqual(3.5);
  });

  it('an L-shaped area keeps every fitting inside its outline', () => {
    const l: Pt[] = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
    const r = openArea(l, f);
    expect(r.fittings.length).toBeGreaterThan(0);
    expect(r.fittings.every((x) => inside(x.at, l))).toBe(true);
    expect(openArea([], f).invalid).toMatch(/no outline/);
  });

  it('a T-shaped area: the side arms and the stem are all lit, with the grid alone they were not', () => {
    const t: Pt[] = [[0, 0], [21, 0], [21, 3], [12, 3], [12, 14], [9, 14], [9, 3], [0, 3]];
    const at = openArea(t, f).fittings.map((x) => x.at);
    expect(at).toHaveLength(5);
    expect(at.every((q) => inside(q, t))).toBe(true);
    // Every half metre of each arm is within 3.5 m, both ways, of a fitting in the same arm.
    const lit = (x: number, y: number, arm: Pt[]) => arm.some((q) => Math.abs(q[0] - x) <= 3.52 && Math.abs(q[1] - y) <= 3.52);
    for (let x = 0.25; x < 21; x += 0.5) expect(lit(x, 1.5, at.filter((q) => q[1] <= 3))).toBe(true);
    for (let y = 0.25; y < 14; y += 0.5) expect(lit(10.5, y, at.filter((q) => q[0] > 9 && q[0] < 12))).toBe(true);
  });

  it('a wall between a fitting and the floor beyond it: both legs of a narrow U get their own', () => {
    const u: Pt[] = [[0, 0], [7, 0], [7, 7], [4, 7], [4, 1], [3, 1], [3, 7], [0, 7]];
    const at = openArea(u, f).fittings.map((x) => x.at);
    expect(at.some((q) => q[0] < 3)).toBe(true);
    expect(at.some((q) => q[0] > 4)).toBe(true);
  });

  it('a spacing far too small for the room is refused, not laid out', () => {
    expect(openArea([[0, 0], [100, 0], [100, 50], [0, 50]], { ...f, openSpacingM: 0.5 }).invalid).toMatch(/too small for a room of 5000 m²/);
  });

  it('3 h duration unless evacuation is immediate and no one sleeps there', () => {
    expect(durationH(true)).toBe(3);
    expect(durationH(false)).toBe(3);
    expect(durationH(false, true)).toBe(1);
    expect(durationH(true, true)).toBe(3);
  });
});
