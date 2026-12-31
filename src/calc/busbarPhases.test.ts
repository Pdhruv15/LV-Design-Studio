import { describe, expect, it } from 'vitest';
import type { Board, Feeder, Phase, Project } from '../types';
import { busbarTypeFrom, riserVd, sizeRiser, TYPICAL_BUSBAR_DATA, type BusRiser, type RiserFloor } from './busbar';
import { buildDashboard } from './dashboard';
import { evaluateProject, voltageDropPct } from './electrical';

/** Busbar risers: loads per phase, missing data, and floors that are not a load of their own. */

const feeder = (id: string, boardId: string, more: Partial<Feeder>): Feeder => ({
  id, boardId, name: id, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 5, cableCsaMm2: 25, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, ...more
});
interface Tap { kw: number; cores?: 2 | 4; phase?: Phase; circuit?: Partial<Feeder>; mccbA?: number }
/** A riser from M with one board per tap (D0, D1 …). */
function net(taps: Tap[], more: Partial<BusRiser> = {}, project: Partial<Project> = {}): Project {
  const boards: Board[] = [{ id: 'M', name: 'M', sourceKva: 1000, sourceImpedancePct: 5 }, ...taps.map((_, i) => ({ id: `D${i}`, name: `D${i}`, upstreamId: 'M' }))];
  const feeders = taps.flatMap((t, i) => [
    feeder(`I${i}`, 'M', { feedsBoardId: `D${i}`, cores: t.cores ?? 4, breakerRatingA: t.mccbA ?? 63, ...(t.phase ? { phase: t.phase } : {}) }),
    feeder(`C${i}`, `D${i}`, { loadKw: t.kw, cores: t.cores ?? 4, ...(t.phase ? { phase: t.phase } : {}), ...t.circuit })
  ]);
  const floors: RiserFloor[] = taps.map((_, i) => ({ id: `F${i}`, name: `L${i}`, boardId: `D${i}` }));
  const riser: BusRiser = { id: 'BR', name: 'BR', sourceBoardId: 'M', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 1, elementM: 3, elbows: 2, floors, ...more };
  return { name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders, busRisers: [riser], ...project };
}
const size = (p: Project) => sizeRiser(p, p.busRisers![0]);
const vd = (p: Project) => riserVd(p, p.busRisers![0]);
const U0 = 400 / Math.sqrt(3), amps = (kw: number, pf = 0.9) => (kw * 1000) / pf / U0;
const typed = (kws: number[], more: Partial<BusRiser> = {}) => net([], { floors: kws.map((kw, i) => ({ id: `F${i}`, name: `L${i}`, kw, pf: 0.9 })), diversity: 1, ...more });

describe('busbar riser: loads per phase', () => {
  const nine = (ph: (i: number) => Phase | undefined) => net(Array.from({ length: 9 }, (_, i) => ({ kw: 10, cores: 2, phase: ph(i) })));

  it('is sized on its most loaded phase', () => {
    const one = size(nine(() => 'R')), spread = size(nine((i) => (['R', 'Y', 'B'] as const)[i % 3]));
    expect(one.designA).toBeCloseTo(amps(90), 6); // 433 A
    expect(one.feederBreakerA).toBeGreaterThanOrEqual(one.designA);
    expect(one.type!.ratingA).toBeGreaterThanOrEqual(one.feederBreakerA!);
    expect(one.notes.join()).toContain('most loaded phase');
    expect(spread.designA).toBeCloseTo(amps(30), 6); // balanced: 144 A, as before
    expect(spread.notes.join()).not.toContain('most loaded phase');
    expect(one.demandKva).toBeCloseTo(spread.demandKva, 9);
    expect(one.currentDensity).toBeCloseTo(one.designA / one.type!.csaMm2, 9);
  });

  it('takes the shares of the circuits of a three-phase board', () => {
    const p = net([{ kw: 20, circuit: { cores: 2, phase: 'Y' } }, { kw: 30 }]);
    expect(size(p).designA).toBeCloseTo(amps(30), 6); // 20 on Y + 10 of the balanced 30
    expect(size(p).floors[0].currentA).toBeCloseTo(amps(20), 6);
    expect(size(p).floors[1].currentA).toBeCloseTo(amps(10), 6);
  });

  it('the drop of each section is that of its worst phase, as for a cable to a board', () => {
    const p = nine(() => 'R'), s = size(p), t = s.type!;
    const r = (t.rMohmPerM * 1.2) / 1000, x = t.xMohmPerM / 1000, q = 90 * Math.tan(Math.acos(0.9));
    expect(s.sections[0].currentA).toBeCloseTo(s.designA, 9);
    expect(s.sections[0].vdPct).toBeCloseTo((100 * 1000 * 10 * (r * 90 + x * q)) / (U0 * U0), 9);
    expect(vd(p).exactTopPct).toBeCloseTo(s.vdTopPct, 9);
  });

  it('a single-phase board with no phase: its tap-off takes all of it on one, the riser spreads it and says so', () => {
    const s = size(nine(() => undefined));
    expect(s.floors[0].currentA).toBeCloseTo(amps(10), 6); // 48 A
    expect(s.designA).toBeCloseTo(amps(30), 6);
    expect(s.notes.join()).toContain('no phase set');
    expect(size(nine(() => 'R')).notes.join()).not.toContain('no phase set');
  });

  it('the incomer decides the phase of a single-phase board, not the labels of its circuits', () => {
    const p = net([{ kw: 10, cores: 2, phase: 'R', circuit: { phase: 'Y' } }, { kw: 10, cores: 2, phase: 'Y' }]);
    expect(size(p).designA).toBeCloseTo(amps(10), 6); // one each on R and Y
  });

  it('counts a standby unit with no duty unit beside it, as the cables do', () => {
    expect(size(net([{ kw: 30 }, { kw: 30, circuit: { standbyUnit: true } }])).designA).toBeCloseTo(amps(20), 6);
  });

  it('counts fire-only loads, keeps a leading board leading, and never takes a unit below its breaker', () => {
    expect(size(net([{ kw: 30 }, { kw: 30, circuit: { fireOnly: true } }])).designA).toBeCloseTo(amps(20), 6);
    const lead = net([{ kw: 60 }], {}, {});
    lead.feeders.push(feeder('CAP', 'D0', { kvar: 60, cores: 4 }));
    const s = size(lead), t = s.type!, q = 60 * Math.tan(Math.acos(0.9)) - 60;
    expect(s.sections[0].q).toBeCloseTo(q, 6);
    expect(s.sections[0].vdPct).toBeCloseTo((100 * 1000 * 10 * ((t.rMohmPerM * 1.2 * 60 + t.xMohmPerM * q) / 1000)) / 160000, 9);
    expect(size(net([{ kw: 5, mccbA: 250 }])).floors[0].tapOffA).toBe(250);
  });
});

describe('busbar riser: missing data and floors', () => {
  const cases: [string, Partial<BusRiser>][] = [
    ['feed length', { feedM: NaN }], ['feed length', { feedM: -5 }], ['floor height', { floorHeightM: NaN }], ['floor height', { floorHeightM: -1 }], ['floor height', { offsetFloors: NaN }],
    ['diversity', { diversity: 0 }], ['diversity', { diversity: -1 }], ['diversity', { diversity: NaN }], ['ambient', { ambientC: NaN }], ['straight length', { elementM: NaN }], ['straight length', { elementM: 0 }],
    ['load', { floors: [{ id: 'F', name: 'L', kw: -5 }] }], ['load', { floors: [{ id: 'F', name: 'L', kw: 5, pf: NaN }] }], ['load', { floors: [{ id: 'F', name: 'L', kw: 5, count: NaN }] }]
  ];
  for (const [what, more] of cases) it(`never a pass, and says why: ${what} ${JSON.stringify(more, (_, v) => (Number.isNaN(v) ? 'NaN' : v))}`, () => {
    const p = typed([60, 60], more), s = size(p);
    expect(vd(p).status).toBe('bad');
    expect(s.icwOk).not.toBe(true);
    expect(s.notes[0]).toContain(`Not calculated: `);
    expect(s.notes[0]).toContain(what);
    expect(s.notes.join()).not.toContain('Above the largest');
  });
  it('a missing voltage too; good input has no such note', () => {
    const p = { ...typed([60]), voltageV: 0 };
    expect(vd(p).status).toBe('bad');
    expect(size(p).notes[0]).toContain('voltage');
    expect(size(typed([60])).invalid).toBeUndefined();
    expect(vd(typed([60])).status).toBe('ok');
    expect(size(typed([60], { feedM: 0, offsetFloors: 0 })).invalid).toBeUndefined();
  });
  it('is in the To do list as data to complete', () => {
    const todo = (p: Project) => buildDashboard(p).todo.filter((t) => t.text.startsWith('BR:'));
    expect(todo(typed([60], { feedM: NaN }))).toEqual([expect.objectContaining({ status: 'bad', text: 'BR: data missing or not valid' })]);
    expect(todo(typed([60])).some((t) => t.text.includes('not valid'))).toBe(false);
  });
  it('the board on such a riser is not shown as fine', () => {
    const p = net([{ kw: 10 }], { feedM: NaN });
    const r = evaluateProject(p).find((x) => x.feeder.id === 'C0')!;
    expect(r.vdStatus).not.toBe('ok');
  });

  it('a board on two floors counts once, at the first, with a note', () => {
    const p = net([{ kw: 50 }], { floors: [{ id: 'A', name: 'L1', boardId: 'D0' }, { id: 'B', name: 'L2', boardId: 'D0', kw: 7 }], diversityRule: 'iec' }); // 7 kW: typed before the board was picked
    const s = size(p);
    expect(s.connectedKw).toBeCloseTo(50, 9);
    expect(s.diversity).toBe(1); // one load, not two
    expect(s.floors.map((f) => f.kw)).toEqual([50, 0]);
    expect(s.notes.join()).toContain('L2: D0 is already on another floor');
    expect(size(net([{ kw: 50 }], { floors: [{ id: 'A', name: 'L1', boardId: 'D0', count: 3 }] })).connectedKw).toBeCloseTo(150, 9); // typical floors still repeat
  });
  it('heights are measured from the source board, wherever it stands', () => {
    const p = net([{ kw: 10 }]), at = (level: string) => ({ building: 'B', level });
    p.building = { buildings: [{ id: 'B', name: 'B', levels: ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id, heightM: 4, kind: 'other' as const, count: 1 })) }], rooms: [] } as unknown as Project['building'];
    const heightOf = (from: string, to: string) => size({ ...p, boards: [{ ...p.boards[0], level: at(from) }, { ...p.boards[1], level: at(to) }] });
    expect(heightOf('B', 'D').heightsFrom).toBe('levels');
    expect(Math.abs(heightOf('B', 'D').floors[0].heightM)).toBeCloseTo(8, 9);
    expect(heightOf('D', 'B').floors[0].heightM).toBeCloseTo(-heightOf('B', 'D').floors[0].heightM, 9);
  });
  it('a board that is not in the project is named, and lowers no diversity', () => {
    const s = size(typed([], { diversity: undefined, floors: [{ id: 'A', name: 'L1', boardId: 'GONE' }, { id: 'B', name: 'L2', kw: 60 }] }));
    expect(s.notes.join()).toContain('L1: board GONE is not in this project — no load is counted');
    expect(s.diversity).toBe(1);
  });
});

describe('busway data and busducts', () => {
  it('takes the smallest rating whatever the order, and reads units and separators', () => {
    const cu = [...TYPICAL_BUSBAR_DATA.cu].reverse();
    expect(size({ ...typed([60]), busbarData: { ...TYPICAL_BUSBAR_DATA, cu } }).type!.ratingA).toBe(630);
    expect(busbarTypeFrom(['1,000 A', '670 mm2', '0,065', '0.022', '50 kA', 135, 120, 18])).toMatchObject({ ratingA: 1000, csaMm2: 670, rMohmPerM: 0.065, icwKa: 50 });
    expect(busbarTypeFrom(['-800', '530', '0.085'])).toBeNull();
    expect(busbarTypeFrom(['800', '530', '0.085', '-0.02'])).toBeNull();
    expect(busbarTypeFrom(['1.2.3', 530, 0.085])).toBeNull();
  });
  it('a busduct to a board has no parallel runs', () => {
    const p = net([{ kw: 40 }], {}, { busRisers: [] });
    const inc = { ...p.feeders[0], busduct: { rMohmPerM: 0.1, xMohmPerM: 0.03 }, lengthM: 50 };
    expect(voltageDropPct({ ...inc, parallel: 3 }, p)).toBeCloseTo(voltageDropPct(inc, p), 12);
  });
});
