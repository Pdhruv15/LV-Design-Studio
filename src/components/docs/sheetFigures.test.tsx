// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderSheet } from './sheetRender';
import { boardSummary } from '../../calc/summary';
import { earthingLayout } from '../../model/earthingPlan';
import { sizeRiser } from '../../calc/busbar';
import type { DrawingSet, DrawingSheet } from '../../model/drawingSet';
import type { Board, Feeder, Project } from '../../types';

/** A sheet draws part of the network, but its figures are those of the whole project (made-up tower of six floors). */
const fd = (id: string, boardId: string, p: Partial<Feeder> = {}) => ({
  id, boardId, name: id, loadKw: 60, demandFactor: 1, powerFactor: 0.9, lengthM: 40, cableCsaMm2: 70, cores: 4, breakerRatingA: 160, breakerIcuKa: 36, ...p
}) as Feeder;
const FLOORS = [1, 2, 3, 4, 5, 6];
const boards: Board[] = [
  { id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5 },
  { id: 'SH', name: 'Shops', kind: 'SMDB', upstreamId: 'MDB' },
  ...FLOORS.map((n) => ({ id: `SM-${n}`, name: `Floor ${n}`, kind: 'SMDB', upstreamId: 'MDB' }) as Board)
];
const feeders = [
  fd('F-SH', 'MDB', { feedsBoardId: 'SH', loadKw: 0 }), fd('SH-1', 'SH'),
  ...FLOORS.flatMap((n) => [fd(`F-${n}`, 'MDB', { feedsBoardId: `SM-${n}`, loadKw: 0 }), fd(`SM-${n}-1`, `SM-${n}`)])
];
const project = {
  id: 'p', name: 'T', voltageV: 400, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', boards, feeders,
  busRisers: [{ id: 'BR1', name: 'Riser 1', sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 4, offsetFloors: 1, elementM: 3, elbows: 2, floors: FLOORS.map((n) => ({ id: `L${n}`, name: `L${n}`, boardId: `SM-${n}` })) }]
} as unknown as Project;
const sheet = (id: string, ids: string[]): DrawingSheet => ({ id, number: id, title: id, kind: 'system', boards: ids, size: 'A3' });
const set: DrawingSet = { prefix: 'S-', sheets: [sheet('S-1', ['MDB', 'SM-1']), sheet('S-2', ['SH'])] };
const texts = async (i: number, p = project) => {
  const host = document.createElement('div');
  host.innerHTML = (await renderSheet(p, set, set.sheets[i]))!.svg;
  return [...host.querySelectorAll('text')].map((t) => t.textContent ?? '');
};

describe('figures on a sheet that draws part of the network', () => {
  it('prints the fault level of the whole network on a board fed from another sheet', async () => {
    const isc = boardSummary(project, boards[1]).faultKA;
    expect(await texts(1)).toContain(`Isc = ${isc.toFixed(1)} kA`);
  });

  it('keeps the rating, breaker and load of the whole riser when only one floor is on the sheet', async () => {
    const all = sizeRiser(project, project.busRisers![0]);
    const t = await texts(0);
    expect(t).toContain(`${all.feederBreakerA} A TP ACB`);
    expect(t.some((x) => x.startsWith(`${all.type!.ratingA} A TPN+E Cu BUSWAY`))).toBe(true);
    expect(t.some((x) => x.includes(`Ib ${all.designA.toFixed(0)} A`) && x.endsWith('6 tap-offs'))).toBe(true);
  });

  it('prints the riser\'s demand after its own diversity, as its current', async () => {
    const r = { ...project.busRisers![0], diversity: 0.5 };
    const t = await texts(0, { ...project, busRisers: [r] });
    const z = sizeRiser(project, r);
    expect(t.some((x) => x.includes(`MDL ${z.demandKw.toFixed(2)} kW · Ib ${z.designA.toFixed(0)} A`))).toBe(true);
  });

  it('gives a main board the same earth pits on its own sheet as in the whole project', async () => {
    const two = { ...project, busRisers: [], boards: [{ ...boards[0], id: 'MDB-0' }, ...boards] } as Project;
    const own = earthingLayout(two), pit = own.pits.find((p) => p.itemKey === 'lv:MDB')!.id;
    expect(await texts(0, two)).toContain(pit);
  });
});
