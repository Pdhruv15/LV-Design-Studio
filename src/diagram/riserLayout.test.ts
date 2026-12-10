import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Board, BuildingInfo, Feeder, Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { sizeRiser } from '../calc/busbar';
import { buswayTapOf } from '../calc/busway';
import { upstreamVoltageDropPct } from '../calc/electrical';
import { addG10RiserMockup } from '../model/riserMockup';
import RiserDiagram from './RiserDiagram';
import { downstreamSummary, riserLayout, ROW_H, STACK_STEP, U, type RiserLayout } from './riserLayout';
import { addRiserSheet, renumber, sheetsByCount } from '../model/drawingSet';

const info: BuildingInfo = { rooms: [], buildings: [{ id: 'A', name: 'Tower A', levels: [
  { id: 'b1', name: 'B1', kind: 'basement', heightM: 4 }, { id: 'g', name: 'GF', kind: 'ground', heightM: 4 },
  { id: 't', name: 'Typical', kind: 'typical', heightM: 3.6, count: 5 }, { id: 'r', name: 'Roof', kind: 'roof', heightM: 3 }
] }] };
const at = (level: string, index?: number) => ({ building: 'A', level, ...(index ? { index } : {}) });
const base = sampleProject.feeders[0];
const fd = (id: string, from: string, to: string): Feeder => ({ ...base, id, boardId: from, feedsBoardId: to, name: to });
const boards: Board[] = [
  { id: 'MDB', name: 'MDB', kind: 'MDB', sourceKva: 1000, standby: { kva: 500 }, level: at('b1') },
  { id: 'SMDB-GF', name: 'GF', kind: 'SMDB', upstreamId: 'MDB', level: at('g') },
  ...[0, 1, 2, 3, 4].map((i) => ({ id: `DB-${i + 1}F`, name: `${i + 1}F`, kind: 'DB' as const, upstreamId: 'MDB', level: at('t', i) })),
  { id: 'SMDB-R', name: 'Roof', kind: 'SMDB', upstreamId: 'MDB', level: at('r') }
];
const project = {
  ...sampleProject, building: info, boards,
  feeders: [fd('F1', 'MDB', 'SMDB-GF'), fd('F2', 'MDB', 'SMDB-R'), ...[1, 2, 3, 4, 5].map((i) => fd(`T${i}`, 'MDB', `DB-${i}F`))],
  busRisers: [{ id: 'R1', name: 'Riser 1', sourceBoardId: 'MDB', material: 'cu', feedM: 10, floorHeightM: 3.6, offsetFloors: 1, elementM: 3, elbows: 2, floors: [1, 2, 3, 4, 5].map((i) => ({ id: `F${i}`, name: `${i}F`, boardId: `DB-${i}F` })) }]
} as unknown as Project;

describe('riser diagram', () => {
  const L = riserLayout(project, 'A');
  it('draws a UPS board and a meter cabinet as their own symbols, every board with one', () => {
    const more = { ...project, boards: [...boards, { id: 'UPS-1', name: 'UPS', kind: 'UPS', upstreamId: 'MDB', level: at('g') }, { id: 'MC-1', name: 'Meters', kind: 'MC', upstreamId: 'MDB', level: at('g') }],
      feeders: [...project.feeders, fd('F7', 'MDB', 'UPS-1'), fd('F8', 'MDB', 'MC-1')] } as unknown as Project;
    const R = riserLayout(more, 'A');
    const sym = (id: string) => R.nodes.find((n) => n.board.id === id)!.panel;
    expect(sym('UPS-1')).toBe('p-ups');
    expect(sym('MC-1')).toBe('p-mc');
    expect(R.nodes.every((n) => !!n.panel)).toBe(true);
    expect(R.used.has('p-ups') && R.used.has('p-mc')).toBe(true);
  });
  it('one row per level, bottom to top', () => {
    expect(L.rows.map((r) => r.label)).toEqual(['B1', 'GF', 'L01', 'L02', 'L03', 'L04', 'L05', 'Roof']);
    expect(L.rows[0].y).toBeGreaterThan(L.rows[7].y);
    expect(L.rows[0].y - L.rows[1].y).toBeCloseTo(ROW_H);
  });
  it('each panel on its level; busbar taps; cables; sources', () => {
    const node = (id: string) => L.nodes.find((n) => n.board.id === id)!;
    expect(node('MDB').y).toBe(L.rows[0].y);
    expect(node('DB-3F').y).toBe(L.rows[4].y);
    expect(node('SMDB-R').y).toBe(L.rows[7].y);
    expect(L.buses).toHaveLength(1);
    expect(L.buses[0].taps).toHaveLength(5);
    expect(L.sources.map((s) => s.kind).sort()).toEqual(['gen', 'tx']);
    expect([...L.used].sort()).toEqual(['ats', 'bus', 'cable', 'gen', 'p-db', 'p-mdb', 'p-smdb', 'standby', 'tap', 'tx']);
    // Each panel as its IEC panel symbol, by role.
    expect(node('MDB').panel).toBe('p-mdb');
    expect(node('SMDB-R').panel).toBe('p-smdb');
    expect(node('DB-3F').panel).toBe('p-db');
    expect(U).toBe(20);
  });
  it('riser sheets number in their own sequence', () => {
    const set = addRiserSheet(sheetsByCount(project, 10), 'A', 'Tower A').set;
    const r = renumber(set, true);
    expect(r.sheets.map((s) => s.number)).toEqual(['E-SLD-001', 'E-RSR-001']);
  });

  it('keeps identical coordinates for a building with no same-floor stack', () => {
    const n = L.rows.length;
    expect(L.rows.every((r) => r.height === ROW_H)).toBe(true);
    // This building has a busbar riser, so the top margin is 3.5 U for the load box (PR 960).
    L.rows.forEach((r, i) => expect(r.y).toBe(3.5 * U + (n - 1 - i) * ROW_H + ROW_H / 2));
    const node = (id: string) => L.nodes.find((x) => x.board.id === id)!;
    // Exact original x positions: MDB at LEFT + 4.4U, bus at +7.5U, bus children at bx + 1.8U, SMDB-GF/R after bus.
    expect(node('MDB').x).toBe(4.2 * U + 4.4 * U);
    expect(L.buses[0].x).toBe(4.2 * U + 4.4 * U + 7.5 * U);
    expect(node('DB-1F').x).toBe(L.buses[0].x + 1.8 * U);
    expect(node('SMDB-GF').x).toBe(L.buses[0].x + 7.5 * U + 0.8 * U);
    expect(node('SMDB-R').x).toBe(L.buses[0].x + 2 * 7.5 * U + 0.8 * U);
  });

  // Geometric helper: checks whether an axis-aligned segment passes strictly inside any node's box (50×25 at scale 0.6 → ±0.75U × ±0.375U).
  const segmentHitsBox = (L2: RiserLayout) => {
    const hits: string[] = [];
    for (const l of L2.links) {
      for (let i = 0; i < l.points.length - 1; i++) {
        const [x1, y1] = l.points[i], [x2, y2] = l.points[i + 1];
        const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
        for (const n of L2.nodes) {
          const bx1 = n.x - 0.75 * U, bx2 = n.x + 0.75 * U;
          const by1 = n.y - 0.375 * U, by2 = n.y + 0.375 * U;
          // Horizontal segment through box interior
          if (Math.abs(y1 - y2) < 1e-6 && y1 > by1 && y1 < by2 && maxX > bx1 && minX < bx2) hits.push(`H(${x1}..${x2}, ${y1}) hits ${n.board.id}`);
          // Vertical segment through box interior
          if (Math.abs(x1 - x2) < 1e-6 && x1 > bx1 && x1 < bx2 && maxY > by1 && minY < by2) hits.push(`V(${x1}, ${y1}..${y2}) hits ${n.board.id}`);
        }
      }
    }
    return hits;
  };

  it('D3 sample 1: stacks an SMDB’s same-floor panels vertically with non-overlapping cable texts and no lines through boxes', () => {
    const smdb: Board = { id: 'SMDB-3F', name: '3F SMDB', kind: 'SMDB', upstreamId: 'MDB', level: at('t', 2) };
    const kids: Board[] = [
      { id: 'DB-3F-1', name: 'DB 1', kind: 'DB', upstreamId: 'SMDB-3F', level: at('t', 2) },
      { id: 'DB-3F-2', name: 'DB 2', kind: 'DB', upstreamId: 'SMDB-3F', level: at('t', 2) },
      { id: 'DB-3F-3', name: 'DB 3', kind: 'DB', upstreamId: 'SMDB-3F', level: at('t', 2) },
      { id: 'MCC-3F', name: 'MCC', kind: 'MCC', upstreamId: 'SMDB-3F', level: at('t', 2) },
      { id: 'UPS-3F', name: 'UPS', kind: 'UPS', upstreamId: 'SMDB-3F', level: at('t', 2) }
    ];
    const p1 = {
      ...project,
      boards: [...boards.filter((b) => b.id !== 'DB-3F'), smdb, ...kids],
      feeders: [
        ...project.feeders.filter((f) => f.feedsBoardId !== 'DB-3F'),
        fd('T3', 'MDB', 'SMDB-3F'),
        ...kids.map((k, i) => ({ ...fd(`K${i}`, 'SMDB-3F', k.id), cableCsaMm2: 16, lengthM: 10 + i * 2 }))
      ],
      busRisers: [{ ...project.busRisers![0], floors: project.busRisers![0].floors.map((fl) => (fl.boardId === 'DB-3F' ? { ...fl, boardId: 'SMDB-3F' } : fl)) }]
    } as unknown as Project;
    const R = riserLayout(p1, 'A');
    const kidNodes = kids.map((k) => R.nodes.find((n) => n.board.id === k.id)!);
    // All 5 share one x column (vertical stack, not a row).
    expect(new Set(kidNodes.map((n) => n.x)).size).toBe(1);
    // Vertical pitch equals STACK_STEP.
    for (let i = 1; i < kidNodes.length; i++) expect(kidNodes[i].y - kidNodes[i - 1].y).toBeCloseTo(STACK_STEP);
    // Only L03 row (index 4) grows; all others keep ROW_H.
    expect(R.rows[4].height).toBeGreaterThan(ROW_H);
    R.rows.forEach((r, i) => { if (i !== 4) expect(r.height).toBe(ROW_H); });
    // Each panel has its own cable label and no two cable labels overlap vertically.
    const stackLinks = R.links.filter((l) => l.label && kidNodes.some((n) => Math.abs(l.points[l.points.length - 1][1] - n.y) < 1e-6));
    expect(stackLinks).toHaveLength(5);
    const labelYs = stackLinks.map((l) => l.labelAt[1]).sort((a, b) => a - b);
    for (let i = 1; i < labelYs.length; i++) expect(labelYs[i] - labelYs[i - 1]).toBeGreaterThanOrEqual(STACK_STEP - 1e-6);
    // No line passes through any box.
    expect(segmentHitsBox(R)).toEqual([]);
    // downstreamSummary matches D4 format.
    expect(downstreamSummary(p1, 'SMDB-3F')).toBe('SMDB-3F + 5 panels (DB ×3, MCC, UPS)');
    expect(downstreamSummary(p1, 'DB-3F-1')).toBe('DB-3F-1');
  });

  it('D3 sample 2: handles mixed same-floor stack and upper-floor cables with no line through any box', () => {
    const smdb: Board = { id: 'SMDB-2F', name: '2F SMDB', kind: 'SMDB', upstreamId: 'MDB', level: at('t', 1) };
    const sameKids: Board[] = [
      { id: 'DB-2F-1', name: 'DB 2F', kind: 'DB', upstreamId: 'SMDB-2F', level: at('t', 1) },
      { id: 'MCC-2F', name: 'MCC 2F', kind: 'MCC', upstreamId: 'SMDB-2F', level: at('t', 1) }
    ];
    const upKids: Board[] = [
      { id: 'DB-3F-S', name: 'DB 3F', kind: 'DB', upstreamId: 'SMDB-2F', level: at('t', 2) },
      { id: 'DB-4F-S', name: 'DB 4F', kind: 'DB', upstreamId: 'SMDB-2F', level: at('t', 3) },
      { id: 'DB-5F-S', name: 'DB 5F', kind: 'DB', upstreamId: 'SMDB-2F', level: at('t', 4) }
    ];
    const allKids = [...sameKids, ...upKids];
    const p2 = {
      ...project,
      boards: [...boards.filter((b) => b.id !== 'DB-2F'), smdb, ...allKids],
      feeders: [
        ...project.feeders.filter((f) => f.feedsBoardId !== 'DB-2F'),
        fd('T2', 'MDB', 'SMDB-2F'),
        ...allKids.map((k, i) => ({ ...fd(`M${i}`, 'SMDB-2F', k.id), cableCsaMm2: 16, lengthM: 12 + i * 3 }))
      ],
      busRisers: [{ ...project.busRisers![0], floors: project.busRisers![0].floors.map((fl) => (fl.boardId === 'DB-2F' ? { ...fl, boardId: 'SMDB-2F' } : fl)) }]
    } as unknown as Project;
    const R = riserLayout(p2, 'A');
    const sNodes = sameKids.map((k) => R.nodes.find((n) => n.board.id === k.id)!);
    expect(sNodes[0].x).toBe(sNodes[1].x);
    expect(sNodes[1].y - sNodes[0].y).toBeCloseTo(STACK_STEP);
    // Only L02 (index 3) grows; L03..L05 stay ROW_H.
    expect(R.rows[3].height).toBeGreaterThan(ROW_H);
    R.rows.forEach((r, i) => { if (i !== 3) expect(r.height).toBe(ROW_H); });
    expect(segmentHitsBox(R)).toEqual([]);
    expect(downstreamSummary(p2, 'SMDB-2F')).toBe('SMDB-2F + 5 panels (DB ×4, MCC)');
  });

  it('keeps identical coordinates and height for a building with no busbar riser', () => {
    const cableOnly: Project = { ...project, busRisers: [] };
    const C = riserLayout(cableOnly, 'A');
    expect(C.schedules).toEqual([]);
    expect(C.buses).toEqual([]);
    expect(C.height).toBe(1.5 * U * 2 + C.rows.length * ROW_H);
    expect(C.rows[C.rows.length - 1].y).toBe(1.5 * U + ROW_H / 2);
  });
});

describe('busbar riser schedule, load box and F3 header', () => {
  const g10 = addG10RiserMockup(sampleProject, 'MDB-1');
  const riser = g10.project.busRisers!.find((r) => r.id === g10.riserId)!;
  const res = sizeRiser(g10.project, riser);
  const L = riserLayout(g10.project, g10.buildingId);

  it('builds G+10 tap-off schedule top floor first with Isc, Vd, load box and bounds', () => {
    expect(L.schedules).toHaveLength(1);
    const s = L.schedules[0];
    expect(s.title).toBe(`TAP-OFF SCHEDULE — ${riser.name}`);
    expect(s.rows).toHaveLength(11);
    expect(s.rows[0].floor).toBe('Level 10');
    expect(s.rows[10].floor).toBe('Ground floor');

    for (const fr of res.floors) {
      const row = s.rows.find((r) => r.floor === fr.floor.name)!;
      expect(row.tapOffA).toBe(fr.tapOffA);
      expect(row.mccbA).toBe(fr.mccbA);
      const tap = buswayTapOf(g10.project, fr.floor.boardId!)!;
      expect(row.vdPct).toBeCloseTo(upstreamVoltageDropPct(g10.project, fr.floor.boardId!), 9);
      expect(row.vdPct!).toBeGreaterThanOrEqual(tap.vdPct);
    }

    // Isc at the top tap-off is strictly lower than at the lowest tap-off
    expect(s.rows[0].iscKa!).toBeLessThan(s.rows[10].iscKa!);

    // Load box uses true riser TCL (625 kW) and effective DF (0.80), not res.connectedKw (500 kW)
    expect(s.loadBox[0]).toContain('TCL 625.0 kW');
    expect(s.loadBox[0]).toContain('DF 0.80');
    expect(s.loadBox[0]).toContain('MD 500.0 kW');
    expect(s.loadBox[1]).toContain(`${res.feederBreakerA} A ACB`);
    expect(s.loadBox[1]).toContain(`busway ${res.type!.ratingA} A Cu`);
    expect(s.loadBoxGeom.y).toBeGreaterThanOrEqual(0);
    expect(s.loadBoxGeom.y + s.loadBoxGeom.h).toBeLessThan(L.buses[0].y2);

    // Geometry: schedule below every node, bus and source; L.height covers the last row and notes
    for (const n of L.nodes) expect(s.y).toBeGreaterThan(n.y);
    for (const b of L.buses) expect(s.y).toBeGreaterThan(b.y1);
    for (const src of L.sources) expect(s.y).toBeGreaterThan(src.y);
    expect(L.height).toBeGreaterThanOrEqual(s.y + s.height);

    // Root panel (MDB-1) F3 header has TCL / DF / MDL
    const root = L.nodes.find((n) => n.board.id === 'MDB-1')!;
    const rootText = `${root.sub} ${root.sub2 ?? ''}`;
    expect(rootText).toContain('TCL');
    expect(rootText).toContain('DF');
    expect(rootText).toContain('MDL');
    expect(s.notes).toContain('PANELS WITH NO LEVEL: MDB-1');
  });

  it('D4: counts all downstream panels grouped by kind in order of first appearance', () => {
    const smdbId = g10.panelIds[2]; // L02 SMDB
    const extraBoards: Board[] = [
      { id: 'DB-L02-1', name: 'DB 1', kind: 'DB', upstreamId: smdbId },
      { id: 'DB-L02-2', name: 'DB 2', kind: 'DB', upstreamId: smdbId },
      { id: 'DB-L02-3', name: 'DB 3', kind: 'DB', upstreamId: 'DB-L02-2' }, // nested depth
      { id: 'MCC-L02', name: 'MCC', kind: 'MCC', upstreamId: smdbId },
      { id: 'UPS-L02', name: 'UPS', kind: 'UPS', upstreamId: smdbId }
    ];
    const p: Project = { ...g10.project, boards: [...g10.project.boards, ...extraBoards] };
    const R = riserLayout(p, g10.buildingId);
    const row = R.schedules[0].rows.find((r) => r.board.startsWith(smdbId))!;
    expect(row.board).toBe(`${smdbId} + 5 panels (DB ×3, MCC, UPS)`);
  });

  it('typed-load floor without a board shows —, MD, blank Vd and note', () => {
    const p: Project = {
      ...g10.project,
      busRisers: g10.project.busRisers!.map((r) =>
        r.id === g10.riserId ? { ...r, floors: [...r.floors, { id: 'F-TYPED', name: 'Level 11', kw: 40, pf: 0.9 }] } : r
      )
    };
    const R = riserLayout(p, g10.buildingId);
    const s = R.schedules[0];
    const row = s.rows.find((r) => r.floor === 'Level 11')!;
    expect(row.board).toBe('—');
    expect(row.mdKw).toBe(40);
    expect(row.tclKw).toBeUndefined();
    expect(row.df).toBeUndefined();
    expect(row.vdPct).toBeUndefined();
    expect(row.iscKa).toBeGreaterThan(0);
    expect(s.notes).toContain('TAP-OFF Level 11 HAS A LOAD BUT NO BOARD.');
  });

  it('shows riser diversity line for IEC rule and honours the typed device of the feeding feeder', () => {
    const feedingFeeder: Feeder = {
      ...base, id: g10.riserId, boardId: 'MDB-1', name: 'Riser feeder',
      breakerRatingA: 1000, device: 'MCCB'
    };
    const p: Project = {
      ...g10.project,
      feeders: [...g10.project.feeders, feedingFeeder],
      busRisers: g10.project.busRisers!.map((r) => (r.id === g10.riserId ? { ...r, diversityRule: 'iec' as const } : r))
    };
    const R = riserLayout(p, g10.buildingId);
    const lb = R.schedules[0].loadBox;
    expect(lb).toHaveLength(3);
    expect(lb[1]).toContain('A MCCB');
    expect(lb[2]).toMatch(/^Riser diversity 0\.60 → MD /);
  });

  it('renders load box, schedule headers and sheet sizing attributes in SVG', () => {
    const html = renderToStaticMarkup(createElement(RiserDiagram, { project: g10.project, buildingId: g10.buildingId, layout: L }));
    expect(html).toContain(`data-w="${L.width}"`);
    expect(html).toContain(`data-h="${L.height}"`);
    expect(html).toContain('TAP-OFF SCHEDULE — G+10 Main Busbar Riser');
    expect(html).toContain('TAP-OFF A');
    expect(html).toContain('TCL 625.0 kW');
  });
});
