import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { copyOfBoard, surplusDbs } from '../calc/building';
import { generateBuildingDbs } from '../calc/buildingDesign';
import { planElvPlacement } from '../calc/elvPlacement';
import { buildingSheet, buildingSummaryHtml } from '../docs/buildingSummary';
import { dbRiserLayout } from '../model/dbRiser';
import type { Project } from '../types';
import { estimateElv } from './estimate';
import { elvBoq, elvTables } from './outputs';
import { elvLoadsPackage } from './package';

/** Offices on the ground and two typical floors, as one building or several identical ones. */
const block = (count?: number): Project => ({
  ...sampleProject, exchange: undefined,
  building: {
    buildings: [{ id: 'V', name: 'Block', count, levels: [
      { id: 'V-G', name: 'Ground', kind: 'ground', heightM: 4, grossM2: 400 },
      { id: 'V-T', name: 'Typical', kind: 'typical', heightM: 4, grossM2: 400, count: 2 }
    ] }],
    rooms: [
      { id: 'a', buildingId: 'V', levelId: 'V-G', name: 'Office', type: 'office', areaM2: 300 },
      { id: 'b', buildingId: 'V', levelId: 'V-T', name: 'Office', type: 'office', areaM2: 150, count: 2 }
    ]
  }
});
const sha = (t: string) => t.length.toString(16).padStart(64, '0');

describe('identical buildings', () => {
  it('gives every building its own ELV equipment and three times the kW', () => {
    const one = estimateElv(block()), three = estimateElv(block(3));
    expect(three.supplies.length).toBe(one.supplies.length * 3);
    expect(new Set(three.supplies.map((s) => s.id)).size).toBe(three.supplies.length);
    expect(three.supplies.slice(0, one.supplies.length)).toEqual(one.supplies); // the first keeps its IDs
    for (const s of one.systems) expect(three.totals[s]!.kW).toBeCloseTo(one.totals[s]!.kW * 3, 1);
  });

  it('multiplies the ELV BOQ line by line', () => {
    const one = elvBoq(block()), three = elvBoq(block(3));
    expect(three.map((l) => l.key)).toEqual(one.map((l) => l.key));
    // Isolators are worked out from the total number of loop devices, so they are rounded once.
    for (const [i, l] of three.entries()) if (l.key !== 'isolator') expect([l.key, l.qty]).toEqual([l.key, one[i].qty * 3]);
  });

  it('keeps the device schedule per floor and multiplies its total', () => {
    const table = (p: Project) => elvTables(p).find((t) => t.id === 'devices')!.rows;
    const one = table(block()), three = table(block(3));
    expect(three.slice(0, -1).filter((r) => r.kind !== 'group')).toEqual(one.slice(0, -1).filter((r) => r.kind !== 'group'));
    expect(three[three.length - 1].cells[0]).toBe('Total, all buildings');
    expect(three[three.length - 1].cells[2]).toBe(Number(one[one.length - 1].cells[2]) * 3);
  });

  it('places each building\'s ELV loads on its own DBs, and says so when it has none', () => {
    const p = generateBuildingDbs(block(3), 'V', sampleProject.boards[0].id).project;
    const place = (x: Project) => {
      const pkg = elvLoadsPackage(x, estimateElv(x), '2026-12-28T00:00:00.000Z', sha);
      return planElvPlacement({ ...x, exchange: { packages: [{ kind: 'loads', source: pkg.source, hash: 'x', at: '', by: '', loads: pkg.items }] } } as unknown as Project);
    };
    const plan = place(p);
    expect(plan.unplaced).toEqual([]);
    for (const c of plan.add) expect(copyOfBoard(p.boards.find((b) => b.id === c.boardId)!)).toBe(Number(/-C(\d+)$/.exec(c.load.id)?.[1] ?? 1));
    const without = place({ ...p, boards: p.boards.filter((b) => copyOfBoard(b) !== 2) });
    expect(without.unplaced.length).toBeGreaterThan(0);
    expect(without.unplaced.every((c) => c.load.id.endsWith('-C02') && c.why.includes('Block 02'))).toBe(true);
  });

  it('draws one building on the DB riser and lists the DBs left over when the quantity is lowered', () => {
    const p = generateBuildingDbs(block(3), 'V', sampleProject.boards[0].id).project;
    const drawn = dbRiserLayout(p, 'V');
    expect(drawn.empty).toBe(false);
    expect(drawn.unplaced).toEqual(dbRiserLayout(generateBuildingDbs(block(), 'V', sampleProject.boards[0].id).project, 'V').unplaced);
    expect(JSON.stringify(drawn.rows)).not.toContain('DB-V-02-');
    const b = p.building!.buildings[0];
    expect(surplusDbs(p, b)).toEqual([]);
    expect(surplusDbs(p, { ...b, count: 2 })).toEqual(['DB-V-03-G', 'DB-V-03-L01', 'DB-V-03-L02']);
  });

  it('says on the building summary that the figures are for one of the buildings', () => {
    expect(buildingSheet(block(3), 'V')!.count).toBe(3);
    expect(buildingSummaryHtml(block(3), ['V'])).toContain('3 identical buildings: the figures are for one');
    expect(buildingSummaryHtml(block(), ['V'])).not.toContain('identical');
  });
});
