import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { buildBom } from './bom';
import { BUSWAY_R_OPERATING_FACTOR, riserVd, runsBothWays, sizeRiser, type BusRiser } from './busbar';
import { buswayTapOf } from './busway';
import { upstreamVoltageDropPct } from './electrical';
import { vdCases } from './voltageRise';

/** An MDB on the ground floor with boards of 30 kW on three basements (4 m each), the ground floor (5 m) and the floors above
 * (3.6 m), the named ones on one busbar riser: feed 10 m. */
const LEVEL: Record<string, { level: string; index?: number }> = { B3: { level: 'b3' }, B2: { level: 'b2' }, B1: { level: 'b1' }, G: { level: 'g' }, L1: { level: 't' }, L2: { level: 't', index: 1 } };
const project = (floors: string[], riser: Partial<BusRiser> = {}, more: Feeder[] = []): Project => {
  const base = sampleProject.feeders[0];
  return {
    ...sampleProject, vdTempC: undefined,
    boards: [{ id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1500, sourceImpedancePct: 6, level: { building: 'A', level: 'g' } } as Board,
      ...floors.map((n) => ({ id: `DB-${n}`, name: n, kind: 'SMDB', upstreamId: 'MDB', level: { building: 'A', ...LEVEL[n] } }) as Board)],
    feeders: [...floors.flatMap((n): Feeder[] => [
      { ...base, id: `T-${n}`, boardId: 'MDB', feedsBoardId: `DB-${n}`, name: n, loadKw: 0, breakerRatingA: 100, parallel: 1, cores: 4, cableCsaMm2: 35, lengthM: 5 },
      { ...base, id: `X-${n}`, boardId: `DB-${n}`, feedsBoardId: undefined, name: 'Load', loadKw: 30 }
    ]), ...more],
    building: { rooms: [], buildings: [{ id: 'A', name: 'A', levels: [
      ...['b3', 'b2', 'b1'].map((id) => ({ id, name: id, kind: 'basement', heightM: 4 })), { id: 'g', name: 'GF', kind: 'ground', heightM: 5 }, { id: 't', name: 'Typical', kind: 'typical', heightM: 3.6, count: 2 }
    ] }] },
    busRisers: [{ id: 'R1', name: 'R1', sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 0, elementM: 3, elbows: 0, floors: floors.map((n) => ({ id: n, name: n, boardId: `DB-${n}` })), ...riser }]
  } as unknown as Project;
};
const size = (p: Project) => sizeRiser(p, p.busRisers![0]);
/** Hand sum of one run: 100 × 1000 × L × (R·P + X·Q) ÷ U². */
const drop = (p: Project, m: number, taps: number) => {
  const s = size(p), f = s.floors[0], t = s.type!;
  return (100 * m * taps * (t.rMohmPerM * BUSWAY_R_OPERATING_FACTOR * f.kw + t.xMohmPerM * f.kvar) * s.diversity) / (p.voltageV * p.voltageV);
};

describe('busbar riser to floors below its source board', () => {
  it('runs down to the basements: the nearest floor first, at its real depth', () => {
    const p = project(['B3', 'B2', 'B1']), s = size(p);
    expect(s.heightsFrom).toBe('levels');
    expect(s.floors.map((f) => f.heightM)).toEqual([-12, -8, -4]);
    expect(s.sections.map((x) => [x.floor, x.lengthM])).toEqual([[undefined, 10], ['B1', 4], ['B2', 4], ['B3', 4]]);
    expect(s.sections[1].currentA / s.sections[3].currentA).toBeCloseTo(3, 9); // the section to B1 carries all three
    expect(s.floors[2].vdPct).toBeCloseTo(drop(p, 14, 3), 9);
    expect(s.floors[0].vdPct).toBeCloseTo(drop(p, 14, 3) + drop(p, 4, 2) + drop(p, 4, 1), 9);
    expect(s.vdTopPct).toBeCloseTo(s.floors[0].vdPct, 12);
    expect(s.lengthM).toBeCloseTo(10 + 12 + 1, 9);
    expect(s.notes.some((n) => n.includes('runs down from MDB') && n.endsWith('at B3'))).toBe(true);
  });

  it('gives each basement board its own busway length, impedance and drop', () => {
    const p = project(['B3', 'B2', 'B1']), at = (n: string) => buswayTapOf(p, `DB-${n}`)!;
    expect(['B1', 'B2', 'B3'].map((n) => at(n).lengthM)).toEqual([14, 18, 22]);
    expect(at('B3').zMax.r).toBeGreaterThan(at('B1').zMax.r);
    expect(at('B3').loop.r).toBeGreaterThan(at('B1').loop.r);
    expect(upstreamVoltageDropPct(p, 'DB-B3')).toBeGreaterThan(upstreamVoltageDropPct(p, 'DB-B1'));
  });

  it('splits at the riser foot when it feeds floors above and below', () => {
    const p = project(['B2', 'B1', 'G', 'L1', 'L2']), s = size(p), by = (n: string) => s.floors.find((f) => f.floor.id === n)!;
    expect(s.floors.map((f) => f.heightM)).toEqual([-8, -4, 0, 5, 8.6].map((x) => expect.closeTo(x, 9)));
    expect(s.sections.map((x) => [x.floor, !!x.down])).toEqual([[undefined, false], ['G', false], ['L1', false], ['L2', false], ['B1', true], ['B2', true]]);
    // The feed carries all five; each run only its own floors.
    expect(by('B2').vdPct).toBeCloseTo(drop(p, 10, 5) + drop(p, 4, 2) + drop(p, 4, 1), 9);
    expect(by('L2').vdPct).toBeCloseTo(drop(p, 10, 5) + drop(p, 5, 2) + drop(p, 3.6, 1), 9);
    expect(s.vdTopPct).toBeCloseTo(Math.max(by('B2').vdPct, by('L2').vdPct), 12);
    expect(s.lengthM).toBeCloseTo(10 + 8.6 + 1 + 8 + 1, 9);
    const v = riserVd(p, p.busRisers![0]);
    expect(v.exactTopPct).toBeCloseTo(v.upstreamPct + s.vdTopPct, 12);
    expect(v.segments.find((x) => x.floor === 'B2')!.cumPct).toBeCloseTo(v.upstreamPct + by('B2').vdPct, 12);
    expect(v.concentratedM + v.distributedM).toBeCloseTo(10 + 8.6, 9); // the run with the higher drop
    expect(buildBom(p).find((i) => i.key.startsWith('busway-end'))!.qty).toBe(2);
  });

  it('adds one tee unit only when the busway runs both ways', () => {
    const tee = (floors: string[]) => buildBom(project(floors)).filter((i) => i.key.startsWith('busway-tee'));
    expect(tee(['B1', 'L1']).map((i) => [i.key, i.unit, i.qty])).toEqual([[`busway-tee:cu:${size(project(['B1', 'L1'])).type!.ratingA}`, 'no', 1]]);
    expect(tee(['B1', 'L1'])[0].description).toMatch(/^Busbar trunking .+ Cu, tee unit$/);
    expect(tee(['B2', 'B1'])).toEqual([]);
    expect(tee(['L1', 'L2'])).toEqual([]);
    expect([['B1', 'L1'], ['B2', 'B1'], ['L1', 'L2']].map((x) => runsBothWays(size(project(x))))).toEqual([true, false, false]);
    expect(size(project(['B2', 'B1'])).vdEndFloor).toBe('B2');
  });

  it('takes a tap-off at the source board\'s own level as the start of the run down when nothing is above', () => {
    const s = size(project(['B1', 'G']));
    expect(s.sections.map((x) => x.floor)).toEqual([undefined, 'G', 'B1']);
    expect(s.lengthM).toBeCloseTo(10 + 4 + 1, 9);
  });

  it('says so when one height for all is used although a floor is below the source board', () => {
    const says = (p: Project) => size(p).notes.some((n) => n.startsWith('A floor is below MDB'));
    expect(says(project(['B1', 'L1'], { floorHeights: 'one' }))).toBe(true);
    expect(says(project(['G', 'L1'], { floorHeights: 'one' }))).toBe(false);
    const p = project(['B1', 'L1']);
    expect(says({ ...p, boards: p.boards.map((b) => (b.id === 'DB-L1' ? { ...b, level: undefined } : b)) })).toBe(true);
  });

  it('voltage rise: generation on a basement does not flow in the run going up', () => {
    const pv = { ...sampleProject.feeders[0], id: 'PV', boardId: 'DB-B1', feedsBoardId: undefined, name: 'PV', loadKw: 50, powerFactor: 1, generation: true, loadType: 'pv' } as Feeder;
    const p = { ...project(['B1', 'L1'], {}, [pv]), vdRiseLightLoadPct: 0 }, t = size(p).type!;
    const bus = (m: number) => (100 * m * t.rMohmPerM * BUSWAY_R_OPERATING_FACTOR * 50) / (p.voltageV * p.voltageV);
    const rise = vdCases(p)!.rise.boardPct;
    expect(rise['DB-L1']).toBeCloseTo(bus(10), 6);
    expect(rise['DB-B1']).toBeGreaterThan(bus(14));
  });
});
