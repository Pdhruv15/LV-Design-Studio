import { describe, expect, it } from 'vitest';
import { emptyTrayPlan } from '../calc/cableTray';
import type { Project, SketchItem, TrayRoute } from '../types';
import { checkLvContainment, CONTAINMENT_CHECK_LIMITS } from './cadContainmentCheck';

const cable = { demandFactor: 1, powerFactor: 0.9, cableCsaMm2: 240, cores: 4 as const, breakerRatingA: 400, breakerIcuKa: 36, loadKw: 200, lengthM: 40 };
const route: TrayRoute = { id: 'r-a', name: 'A', cables: [] };
const tray = (id: string, widthMm: number, routeName = 'A'): SketchItem => ({
  id, kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [10, 0]], tray: { widthMm, service: 'Power', route: routeName }
});
const project = (patch: Partial<Project> = {}): Project => ({
  name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, updatedAt: '', boards: [],
  feeders: [{ ...cable, id: 'F1', boardId: 'MDB', name: 'SMDB', trayRoute: 'A' }],
  trays: { ...emptyTrayPlan(), routes: [route] },
  ...patch
});

describe('LV containment segment check', () => {
  it('checks each drawn segment at its installed width and recommends a standard size', () => {
    const deep = project({ trays: { ...emptyTrayPlan(), routes: [{ ...route, depthMm: 75 }] } });
    const result = checkLvContainment(deep, [tray('small', 100), tray('large', 600)]);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]).toMatchObject({ name: 'S1', routeName: 'A', status: 'overloaded', cableCount: 1 });
    expect(result.segments[0].recommendedWidthMm).toBeGreaterThan(100);
    expect(result.segments[1].status).toBe('within-limit');
    expect(result.checkedRoutes).toBe(1); // the shared route is sized once
  });

  it('notes about the schedule\'s own tray do not send a good drawn tray to review; a cable above the side does', () => {
    const cables = [{ id: 'm', cores: 4, csaMm2: 35, qty: 6, odMm: 41 }];
    const tiered = { ...emptyTrayPlan(), settings: { ...emptyTrayPlan().settings, maxWidthMm: 100 }, routes: [{ ...route, cables }] };
    const at = (patch: Partial<Project>) => checkLvContainment(project({ feeders: [], ...patch }), [tray('t', 600)]).segments[0];
    expect(at({ trays: tiered })).toMatchObject({ status: 'within-limit', notes: [] });
    const wide = { ...tiered, settings: { ...tiered.settings, maxWidthMm: 50 }, routes: [{ ...route, depthMm: 100, cables: [{ ...cables[0], qty: 1, odMm: 87 }] }] };
    expect(at({ trays: wide })).toMatchObject({ status: 'within-limit', notes: [] });
    expect(at({ trays: { ...tiered, routes: [{ ...route, depthMm: 25, cables: [{ ...cables[0], qty: 1 }] }] } })).toMatchObject({ status: 'review', notes: ['Largest cable (41 mm) is taller than the 25 mm side — use a deeper tray'] });
  });

  it('a cable wider than the drawn tray overloads it, and the recommended size holds whole cables', () => {
    const settings = { ...emptyTrayPlan().settings!, sparePct: 0 };
    const seg = (r: Partial<TrayRoute>, s: Partial<typeof settings>, w: number) =>
      checkLvContainment(project({ feeders: [], trays: { ...emptyTrayPlan(), settings: { ...settings, ...s }, routes: [{ ...route, ...r }] } }), [tray('t', w)]).segments[0];
    const c = { id: 'm', cores: 4, csaMm2: 35, qty: 1, odMm: 60 };
    // By area 47 mm is enough at 40 % of 150 mm, but the cable is 60 mm.
    expect(seg({ method: 'fill', depthMm: 150, cables: [c] }, {}, 50)).toMatchObject({ status: 'overloaded', recommendedWidthMm: 75 });
    // 3 × 60 mm touching: 180 mm is 2 × 100 mm by width, but each 100 mm tier takes one cable.
    expect(seg({ depthMm: 150, spacing: 'touching', cables: [{ ...c, qty: 3 }] }, { maxWidthMm: 100 }, 200)).toMatchObject({ status: 'within-limit', recommendedWidthMm: 75, recommendedTiers: 3 });
  });

  it('reports missing assignments and missing schedule routes without sizing them', () => {
    const result = checkLvContainment(project(), [tray('none', 300, ''), tray('gone', 300, 'REMOVED')]);
    expect(result.segments.map((segment) => segment.status)).toEqual(['unassigned', 'unassigned']);
    expect(result.checkedRoutes).toBe(0);
  });

  it('does not offer an unsafe width while a route has an unsized cable', () => {
    const p = project({ trays: { ...emptyTrayPlan(), routes: [{ ...route, cables: [{ id: 'm', cores: 4, csaMm2: 0, qty: 1 }] }] } });
    const segment = checkLvContainment(p, [tray('t', 300)]).segments[0];
    expect(segment.status).toBe('review');
    expect(segment.notes).toContain('1 cable without a size');
    expect(segment.recommendedWidthMm).toBeUndefined();
  });

  it('caps the visible segments and cable instances before the sizing engine expands them', () => {
    const manyTrays = Array.from({ length: CONTAINMENT_CHECK_LIMITS.segments + 5 }, (_, i) => tray(`t${i}`, 300));
    const first = checkLvContainment(project(), manyTrays);
    expect(first.segments).toHaveLength(CONTAINMENT_CHECK_LIMITS.segments);
    expect(first.truncated).toBe(true);

    const qty = CONTAINMENT_CHECK_LIMITS.cableInstancesPerRoute + 1;
    const limited = checkLvContainment(project({ trays: { ...emptyTrayPlan(), routes: [{ ...route, cables: [{ id: 'm', cores: 4, csaMm2: 35, qty }] }] } }), [tray('t', 300)]);
    expect(limited.segments[0]).toMatchObject({ status: 'limited' });
  });
});
