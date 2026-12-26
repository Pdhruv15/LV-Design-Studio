import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { DEFAULT_RISER_TAPE, earthRiserLayout, earthRiserQuantities, floorGroups, formatPanelConductors, newRiserId, nextRiserName, riserPages, riserRows, risersOf, setRisers } from './earthRiser';
import { addG10RiserMockup } from './riserMockup';
import { earthFloorDrawing, earthRiserDrawing, earthSheetRefs } from '../diagram/earthRiserDrawing';
import { earthingDrawing, pitTags } from '../diagram/earthingDrawing';
import { addEarthRiserSheet, drawable, earthSheetFor, earthSheetGaps, renumber, setOf, sheetChecks, sheetType } from './drawingSet';
import { cpcOf } from '../calc/cableTable';

/** G+3 tower (or taller): one SMDB per floor fed from MDB-1 of the sample project. */
const FLOORS = 4;
function tower(FLOORS = 4) {
  const buildingId = 'BLD-T';
  const panelIds: string[] = [];
  const boards: Board[] = [], feeders: Feeder[] = [];
  for (let floor = 0; floor < FLOORS; floor++) {
    const id = `SMDB-${floor}`;
    panelIds.push(id);
    boards.push({ id, name: `Floor ${floor} SMDB`, kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 250,
      level: { building: buildingId, level: floor === 0 ? 'G' : 'T', ...(floor > 1 ? { index: floor - 1 } : {}) } });
    feeders.push({ id: `F-${id}`, boardId: 'MDB-1', feedsBoardId: id, name: `To ${id}`, loadKw: 0, demandFactor: 1, powerFactor: 0.9,
      lengthM: 8, cableCsaMm2: floor === 0 ? 120 : 70, cores: 4, breakerRatingA: 160, breakerIcuKa: 36, breakerType: 'MCCB' });
  }
  const project: Project = {
    ...sampleProject,
    building: { buildings: [{ id: buildingId, name: 'Tower', levels: [
      { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
      { id: 'T', name: 'Typical floors', kind: 'typical', heightM: 3.6, count: FLOORS - 1 }
    ] }], rooms: [] },
    boards: [...sampleProject.boards, ...boards],
    feeders: [...sampleProject.feeders, ...feeders]
  };
  return { project, buildingId, panelIds };
}

describe('earthing riser', () => {
  it('gives every floor a floor earth bar and earths each SMDB to it with its incoming CPC', () => {
    const r = tower();
    const L = earthRiserLayout(r.project, r.buildingId);
    expect(L.empty).toBe(false);
    expect(L.tape).toBe(DEFAULT_RISER_TAPE);
    expect(L.floors).toHaveLength(FLOORS);
    expect(L.floors.map((f) => f.feb)).toEqual(['EB-EL-A-GF', 'EB-EL-A-L01', 'EB-EL-A-L02', 'EB-EL-A-L03']);
    const all = L.floors.flatMap((f) => f.boards);
    expect(all.map((b) => b.board.id).sort()).toEqual([...r.panelIds].sort());
    for (const b of all) {
      expect(b.toBoard).toBeUndefined();
      expect(b.cpcMm2).toBe(cpcOf(b.feeder!));
    }
    expect(L.mains.map((m) => m.board.id)).toEqual(['MDB-1']);
    expect(L.mains[0].pits.length).toBeGreaterThan(0);
    expect(L.lvFloor).toBe(L.floors[0].floor.key); // main board without a level: the lowest floor
  });

  it('draws the riser as the reference: bars with test links, cable bar to bar, LV room cable, no panels', () => {
    const r = tower();
    const { svg, pages } = earthRiserDrawing(r.project, r.buildingId, { mono: true });
    expect(pages).toBe(1);
    for (const tag of ['EB-EL-A-GF', 'EB-EL-A-L03', 'GROUND FLOOR', 'LEVEL-03', 'CONNECTED TO LV ROOM', '1C 150 MM² G/Y PVC', '1C 95 MM² G/Y PVC']) expect(svg).toContain(tag);
    expect((svg.match(/>TL</g) ?? []).length).toBe(2 * FLOORS + 2); // two per bar, and the legend's bar
    // The sheet's column can take the legend and notes: the schedule stays, the drawing is narrower on the right.
    const inColumn = earthRiserDrawing(r.project, r.buildingId, { mono: true, furniture: 'column' });
    expect(inColumn.svg).not.toContain('>LEGEND<');
    expect(inColumn.svg).not.toContain('>NOTES<');
    expect(inColumn.svg).toContain('FLOOR EARTH BAR SCHEDULE');
    expect(inColumn.legendItems!.map((e) => e.label)[2]).toBe('Cable terminal on the bar');
    // The column's symbols are drawn about x = 30 and end before the text at 64.
    const [bar, cable] = inColumn.legendItems!.map((e) => e.draw(30, 0) as string);
    const at = [...bar.matchAll(/translate\((-?[\d.]+)/g)].map((m) => +m[1]), w = +/<rect x="-?[\d.]+" y="0" width="([\d.]+)"/.exec(bar)![1], k = +/scale\(([\d.]+)\)/.exec(bar)![1];
    expect(at[0] + at[1] - (w / 2) * k).toBeGreaterThan(0);
    expect(at[0] + at[1] + (w / 2) * k).toBeLessThan(60);
    const [, x1, x2] = /M([\d.]+) 0 H([\d.]+)/.exec(cable)!.map(Number);
    expect([x1 - 30, x2 - 30]).toEqual([3, 57]);
    expect(inColumn.notes![0]).toMatch(/^A FLOOR EARTH BAR WITH TWO TEST LINKS/);
    expect(inColumn.h).toBeLessThanOrEqual(earthRiserDrawing(r.project, r.buildingId, { mono: true }).h);
    const floor = earthFloorDrawing(r.project, r.buildingId, { mono: true, furniture: 'column' });
    expect(floor.svg).not.toContain('>NOTES<');
    expect(floor.svg).toContain('PANEL EARTHING SCHEDULE');
    expect(floor.notes![0]).toMatch(/^EACH SMDB \/ DB EARTH BAR/);
    expect(svg).not.toContain('SMDB-1<'); // panels are on the floor earthing sheets
    expect(svg).not.toMatch(/#1a7f37|#5b6b82|#c0392b/i); // printed sheet is black and white
  });

  it('prints the LV earth pit tags of the earthing schematic', () => {
    const r = tower();
    const L = earthRiserLayout(r.project, r.buildingId);
    const tags = pitTags(r.project);
    const riser = earthRiserDrawing(r.project, r.buildingId).svg, schematic = earthingDrawing(r.project).svg;
    for (const id of L.mains[0].pits) {
      const tag = tags.get(id)!;
      expect(tag).toMatch(/^EP-MDB-1/);
      expect(schematic).toContain(`>${tag}<`);
      expect(riser).toContain(tag);
    }
  });

  it('splits a 100-floor riser over sheets of 20 levels with match lines', () => {
    const r = tower(101); // G + 100
    const L = earthRiserLayout(r.project, r.buildingId);
    const pages = riserPages(L);
    expect(pages.map((p) => p.length)).toEqual([20, 20, 20, 20, 20, 1]);
    expect(pages.flat().map((x) => x.floors[0].feb)).toEqual(L.floors.map((f) => f.feb)); // every level, once, in order
    const first = earthRiserDrawing(r.project, r.buildingId, {}, 0).svg, mid = earthRiserDrawing(r.project, r.buildingId, {}, 2).svg, top = earthRiserDrawing(r.project, r.buildingId, {}, 5).svg;
    expect(first).toContain('CONTINUED ON SHEET 2 OF 6');
    expect(first).not.toContain('CONTINUED FROM');
    expect(first).toContain('CONNECTED TO LV ROOM');
    expect(mid).toContain('CONTINUED FROM SHEET 2 OF 6');
    expect(mid).toContain('CONTINUED ON SHEET 4 OF 6');
    expect(mid).not.toContain('CONNECTED TO LV ROOM');
    expect(top).toContain('EB-EL-A-L100');
    expect(top).not.toContain('CONTINUED ON');
  });

  it('groups typical floors on one sheet when chosen', () => {
    const r = tower(101);
    const p: Project = { ...r.project, earthingPlan: { riserStyle: 'typical', riserName: 'EL-B', riserTape: '1C 120 mm² G/Y PVC earth cable' } };
    const L = earthRiserLayout(p, r.buildingId);
    expect(riserPages(L)).toHaveLength(1);
    const rows = riserRows(L);
    expect(rows.map((x) => [x.label, x.floors.length])).toEqual([['GROUND FLOOR', 1], ['LEVEL-01', 1], ['TYPICAL LEVEL-02 TO LEVEL-99', 98], ['LEVEL-100', 1]]);
    expect(rows[2].bar).toBe('EB-EL-B-L02 TO L99');
    const svg = earthRiserDrawing(p, r.buildingId).svg;
    expect(svg).toContain('TYPICAL LEVEL-02 TO LEVEL-99');
    expect(svg).toContain('98 LEVELS');
    expect(svg).toContain('1C 120 MM² G/Y PVC');
    // Floor earthing: one sheet for the ground floor, one for the typical levels.
    expect(floorGroups(L).map((g) => g.floors.length)).toEqual([1, 100]);
  });

  it('draws the floor earthing sheet: each panel to the floor earth bar, a same-floor DB to its parent', () => {
    const r = tower();
    const smdb = r.project.boards.find((b) => b.id === r.panelIds[3])!;
    const p: Project = {
      ...r.project,
      boards: [...r.project.boards, { id: 'DB-L03-A', name: 'Flat DB', kind: 'DB', upstreamId: smdb.id, level: smdb.level }],
      feeders: [...r.project.feeders, { id: 'F-DB-L03-A', boardId: smdb.id, feedsBoardId: 'DB-L03-A', name: 'To DB-L03-A', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 10, cores: 4, breakerRatingA: 63, breakerIcuKa: 10 }]
    };
    const L = earthRiserLayout(p, r.buildingId);
    const groups = floorGroups(L);
    expect(groups).toHaveLength(FLOORS);
    const k = groups.findIndex((g) => g.floors[0].boards.some((b) => b.board.id === 'DB-L03-A'));
    expect(groups[k].floors[0].boards.map((b) => b.board.id)).toEqual([smdb.id, 'DB-L03-A']);
    expect(groups[k].floors[0].boards[1]).toMatchObject({ toBoard: smdb.id, cpcMm2: 10 });
    const { svg } = earthFloorDrawing(p, r.buildingId, { mono: true }, k);
    expect(svg).toContain('EB-EL-A-L03');
    expect(svg).toContain('1C 10 mm² G/Y');
    expect(svg).toContain(`${smdb.id} earth bar`);
    expect(svg).not.toMatch(/#1a7f37|#5b6b82|#c0392b/i);
  });

  it('lists a sub-board without a level instead of drawing it', () => {
    const r = tower();
    const p: Project = { ...r.project, boards: [...r.project.boards, { id: 'DB-X', name: 'No level', kind: 'DB', upstreamId: r.panelIds[0] }] };
    expect(earthRiserLayout(p, r.buildingId).notOnLevel).toEqual(['DB-X']);
    expect(earthRiserDrawing(p, r.buildingId).svg).toContain('NOT SHOWN — NO LEVEL IN THIS BUILDING: DB-X');
  });

  it('finds or adds the sheet the earthing screen shows, for Design CAD → Sheets', () => {
    const r = tower(41); // 3 riser sheets
    const set = setOf(r.project);
    const second = earthSheetFor(set, r.project, 'earthRiser', r.buildingId, 1);
    expect(second.set.sheets.filter((x) => x.kind === 'earthRiser')).toHaveLength(3); // the whole riser, the first time
    expect(second.set.sheets.find((x) => x.id === second.id)).toMatchObject({ kind: 'earthRiser', part: 1, buildingId: r.buildingId });
    expect(earthSheetFor(second.set, r.project, 'earthRiser', r.buildingId, 1)).toEqual({ set: second.set, id: second.id }); // there: unchanged
    const e = earthSheetFor(set, r.project, 'earthing');
    expect(e.set.sheets.filter((x) => x.kind === 'earthing')).toHaveLength(1);
    expect(earthSheetFor(e.set, r.project, 'earthing').id).toBe(e.id);
    expect(earthSheetFor(set, r.project, 'earthFloor')).toEqual({ set }); // no building chosen
  });

  it('adds every riser sheet and floor sheet, numbered with the earthing sheets, and flags a riser that outgrew its sheets', () => {
    const r = tower(41); // G + 40: 3 riser sheets
    const set = renumber({ ...setOf(r.project), earthPrefix: 'E-ERT-' });
    const a = addEarthRiserSheet(set, r.project, r.buildingId);
    const riser = a.set.sheets.filter((x) => x.kind === 'earthRiser');
    expect(riser.map((x) => x.part)).toEqual([0, 1, 2]);
    expect(riser[0].id).toBe(a.id);
    expect(riser[2].title).toBe('Earthing riser diagram — Tower (3 of 3)');
    for (const s of riser) { expect(s.number.startsWith('E-ERT-')).toBe(true); expect(drawable(s)).toBe(true); expect(sheetType(s)).toBe('earthing'); }
    expect(addEarthRiserSheet(a.set, r.project, r.buildingId).set.sheets).toHaveLength(a.set.sheets.length); // nothing missing
    const f = addEarthRiserSheet(a.set, r.project, r.buildingId, 'earthFloor');
    expect(f.set.sheets.filter((x) => x.kind === 'earthFloor')).toHaveLength(41);
    expect(earthSheetGaps(r.project, f.set)).toEqual([]);
    // Match lines and floor sheet references use the set's numbers.
    const refs = earthSheetRefs(r.project, f.set, r.buildingId);
    expect(earthRiserDrawing(r.project, r.buildingId, refs, 0).svg).toContain(`CONTINUED ON ${riser[1].number}`);
    // Ten more floors: the riser needs a fourth sheet.
    const taller = tower(61);
    expect(earthSheetGaps(taller.project, f.set)).toContainEqual({ buildingId: r.buildingId, kind: 'earthRiser', need: 4, have: 3 });
    expect(sheetChecks(taller.project, f.set).some((c) => c.text.includes('earthing riser diagram now needs 4 sheet(s)'))).toBe(true);
    expect(addEarthRiserSheet(f.set, taller.project, r.buildingId).set.sheets.filter((x) => x.kind === 'earthRiser').map((x) => x.part)).toEqual([0, 1, 2, 3]);
  });

  describe('several risers', () => {
    /** G+10: EL-A on every level, EL-B from the ground floor to L03. */
    function twoRisers() {
      const r = tower(11);
      const floors = earthRiserLayout(r.project, r.buildingId).floors;
      const p = setRisers(r.project, r.buildingId, [
        { id: 'er-1', buildingId: r.buildingId, name: 'EL-A' },
        { id: 'er-2', buildingId: r.buildingId, name: 'EL-B', to: floors[3].floor.key }
      ]);
      return { ...r, p, floors };
    }

    it('gives each riser bars only on the levels it serves, and a panel the bar of its riser', () => {
      const { p, buildingId, panelIds } = twoRisers();
      const q: Project = { ...p, boards: p.boards.map((b) => (b.id === panelIds[2] ? { ...b, earthRiser: 'er-2' } : b.id === panelIds[8] ? { ...b, earthRiser: 'er-2' } : b)) };
      const L = earthRiserLayout(q, buildingId);
      expect(L.risers.map((x) => [x.name, x.lo, x.hi])).toEqual([['EL-A', 0, 10], ['EL-B', 0, 3]]);
      expect(L.floors[2].febs.map((x) => x.tag)).toEqual(['EB-EL-A-L02', 'EB-EL-B-L02']);
      expect(L.floors[5].febs.map((x) => x.tag)).toEqual(['EB-EL-A-L05']);
      expect(L.floors[2].boards[0].riser).toBe('er-2');
      expect(L.floors[1].boards[0].riser).toBe('er-1'); // default: first riser on its level
      // EL-B does not reach L08: earthed to EL-A, and noted.
      expect(L.floors[8].boards[0].riser).toBe('er-1');
      expect(L.wrongRiser).toEqual([panelIds[8]]);
      const svg = earthRiserDrawing(q, buildingId, { mono: true }).svg;
      expect(svg).toContain('ELECTRICAL RISER EL-B');
      expect(svg).toContain('EB-EL-B-L03');
      expect(svg).not.toContain('EB-EL-B-L04');
      expect(svg).toContain('(TO EACH RISER)');
      expect(svg).toContain('EVERY LEVEL EACH RISER SERVES: EL-A GF TO L10, EL-B GF');
      expect(svg).toContain('CHOSEN RISER DOES NOT SERVE THEIR LEVEL');
      // Floor sheet of L02: both bars, the SMDB on EL-B's.
      const g = floorGroups(L).findIndex((x) => x.floors[0].floor.key === L.floors[2].floor.key);
      const floor = earthFloorDrawing(q, buildingId, {}, g).svg;
      expect(floor).toContain('TO RISER EL-A');
      expect(floor).toContain('TO RISER EL-B');
      expect(floor).toContain('EB-EL-B-L02</text>');
    });

    it('lands the LV room cable on each riser, a riser above the LV room on its lowest level', () => {
      const { p, buildingId, floors } = twoRisers();
      const q = setRisers(p, buildingId, [...risersOf(p, buildingId), { id: 'er-3', buildingId, name: 'EL-C', from: floors[6].floor.key }]);
      const L = earthRiserLayout(q, buildingId);
      expect(L.risers.map((x) => x.lvFloor)).toEqual([floors[0].floor.key, floors[0].floor.key, floors[6].floor.key]);
      // Typical grouping never swallows the floor a riser starts on.
      const rows = riserRows({ ...L, style: 'typical' });
      expect(rows.some((r) => r.floors.length === 1 && r.floors[0].floor.key === floors[6].floor.key)).toBe(true);
    });

    it('a removed riser returns its panels to the default', () => {
      const { p, buildingId, panelIds } = twoRisers();
      const q: Project = { ...p, boards: p.boards.map((b) => (b.id === panelIds[1] ? { ...b, earthRiser: 'er-2' } : b)) };
      const back = setRisers(q, buildingId, risersOf(q, buildingId).filter((x) => x.id !== 'er-2'));
      expect(back.boards.find((b) => b.id === panelIds[1])!.earthRiser).toBeUndefined();
      expect(risersOf(setRisers(q, buildingId, []), buildingId)).toEqual([{ id: '', buildingId, name: 'EL-A' }]);
      expect(newRiserId(q)).toBe('er-3');
      expect(nextRiserName(['EL-A', 'EL-B'])).toBe('EL-C');
    });
  });

  describe('earth riser sheet schedule, vertical length and quantities (C3, C4)', () => {
    it('computes G+10 quantities: 11 bars, 36.9 m vertical, 42.4 m cable at 0.5 m and 45.7 m at 0.8 m', () => {
      const m = addG10RiserMockup(sampleProject, 'MDB-1');
      const L = earthRiserLayout(m.project, m.buildingId);
      const q = earthRiserQuantities(m.project, L);
      expect(q).toEqual({
        bars: 11,
        riserBars: 11,
        verticalM: 36.9,
        allowanceM: 0.5,
        riserCableM: 42.4,
        lvRoomRuns: 1,
        panelConductors: [{ mm2: 70, count: 1 }, { mm2: 35, count: 10 }]
      });
      const q08 = earthRiserQuantities({ ...m.project, earthRiserAllowanceM: 0.8 }, L);
      expect(q08.allowanceM).toBe(0.8);
      expect(q08.riserCableM).toBe(45.7);
    });

    it('prints Panel conductors column and 36.9 m vertical length in notes on the G+10 earth riser sheet', () => {
      const m = addG10RiserMockup(sampleProject, 'MDB-1');
      const drawn = earthRiserDrawing(m.project, m.buildingId, { mono: true });
      expect(drawn.svg).toContain('>Panel conductors<');
      expect(drawn.svg).toContain('>1 × 70 mm²<');
      expect(drawn.svg).toContain('>1 × 35 mm²<');
      const plainSvg = drawn.svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      expect(plainSvg).toContain('VERTICAL LENGTH FROM LEVEL HEIGHTS: 36.9 m.');
      expect(drawn.svg).not.toMatch(/#1a7f37|#5b6b82|#c0392b/i);
      const col = earthRiserDrawing(m.project, m.buildingId, { mono: true, furniture: 'column' });
      expect(col.notes!.some((n) => n.includes('VERTICAL LENGTH FROM LEVEL HEIGHTS: 36.9 m.'))).toBe(true);
    });

    it('groups multiple panel conductors landing on the same floor bar (descending by size) and ignores same-floor child panels', () => {
      const m = addG10RiserMockup(sampleProject, 'MDB-1');
      const gfBoard = m.project.boards.find((b) => b.id === m.panelIds[0])!;
      const p: Project = {
        ...m.project,
        boards: [
          ...m.project.boards,
          { id: 'SMDB-G-2', name: 'GF SMDB 2', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 250, level: gfBoard.level },
          { id: 'SMDB-G-3', name: 'GF SMDB 3', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 250, level: gfBoard.level },
          { id: 'DB-G-CHILD', name: 'GF Child DB', kind: 'DB', upstreamId: gfBoard.id, ratedCurrentA: 63, level: gfBoard.level }
        ],
        feeders: [
          ...m.project.feeders,
          { id: 'F-G2', boardId: 'MDB-1', feedsBoardId: 'SMDB-G-2', name: 'To SMDB-G-2', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 8, cableCsaMm2: 70, cores: 4, breakerRatingA: 100, breakerIcuKa: 36, breakerType: 'MCCB' },
          { id: 'F-G3', boardId: 'MDB-1', feedsBoardId: 'SMDB-G-3', name: 'To SMDB-G-3', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 8, cableCsaMm2: 70, cores: 4, breakerRatingA: 100, breakerIcuKa: 36, breakerType: 'MCCB' },
          { id: 'F-GCHILD', boardId: gfBoard.id, feedsBoardId: 'DB-G-CHILD', name: 'To DB-G-CHILD', loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 10, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 10, breakerType: 'C' }
        ]
      };
      const L = earthRiserLayout(p, m.buildingId);
      const gfLanding = L.floors[0].boards.filter((b) => !b.toBoard);
      expect(formatPanelConductors(gfLanding)).toBe('1 × 70 mm², 2 × 35 mm²');
      const svg = earthRiserDrawing(p, m.buildingId, { mono: true }).svg;
      expect(svg).toContain('>1 × 70 mm², 2 × 35 mm²<');
    });

    it('prints per-riser and total vertical length when a building has multiple risers', () => {
      const m = addG10RiserMockup(sampleProject, 'MDB-1');
      const floors = earthRiserLayout(m.project, m.buildingId).floors;
      const p = setRisers(m.project, m.buildingId, [
        { id: 'er-1', buildingId: m.buildingId, name: 'EL-A' },
        { id: 'er-2', buildingId: m.buildingId, name: 'EL-B', to: floors[3].floor.key }
      ]);
      const col = earthRiserDrawing(p, m.buildingId, { mono: true, furniture: 'column' });
      expect(col.notes!.some((n) => n.includes('EL-A 36.9 m, EL-B 11.7 m (TOTAL 48.6 m)'))).toBe(true);
    });
  });
});

it('prints the legend of the earthing riser in black, in the sheet column too', () => {
  const { project, buildingId } = tower();
  const col = earthRiserDrawing(project, buildingId, { mono: true, furniture: 'column' });
  expect(col.legendItems!.length).toBeGreaterThan(0);
  expect(col.legendItems!.map((i) => i.draw(0, 0)).join('')).not.toMatch(/#1a7f37/i);
  expect(col.svg).not.toMatch(/#1a7f37/i);
});

describe('fire-rated feeders on the floor earthing sheet', () => {
  const sheet = (cableType?: string) => {
    const r = tower(1);
    const extra = { ...r.project.boards.find((b) => b.id === 'SMDB-0')!, id: 'SMDB-F', name: 'Fire SMDB' };
    const to = r.project.feeders.find((f) => f.feedsBoardId === 'SMDB-0')!;
    const p: Project = { ...r.project, boards: [...r.project.boards, extra], feeders: [...r.project.feeders, { ...to, id: 'F-SMDB-F', feedsBoardId: 'SMDB-F', cableType }] };
    return { svg: earthFloorDrawing(p, r.buildingId, { mono: true }).svg, cpc: cpcOf(to) };
  };
  it('marks FR on the fire-rated feeder and its earth conductor only', () => {
    const { svg, cpc } = sheet('FR BS 8491');
    expect(svg.match(/>4C 120 mm² FR · 8 m</g)).toHaveLength(1);
    expect(svg.match(/>4C 120 mm² · 8 m</g)).toHaveLength(1);
    expect(svg.match(new RegExp(`>1C ${cpc} mm² Cu G/Y FR<`, 'g'))).toHaveLength(1);
    expect(svg.match(new RegExp(`>1C ${cpc} mm² Cu G/Y<`, 'g'))).toHaveLength(1);
    expect(svg.match(new RegExp(`>1C ${cpc} mm² G/Y FR<`, 'g'))).toHaveLength(1); // on the drawing
    expect(svg).toContain('4. FR = FIRE-RATED FEEDER');
  });
  it('is unchanged without a fire-rated feeder', () => expect(sheet().svg).not.toMatch(/\bFR\b/));
});

describe('floor earthing sheet of equal floors', () => {
  /** G + 8 with a plant floor at L4: L1–L3 and L5–L8 are the same, one SMDB and `flats` DBs each. */
  function plantBetween(flats = 6, name = (l: number, k: number) => `DB-L0${l}-${k}`) {
    const r = tower(9);
    const lv = (i: number) => r.project.boards.find((b) => b.id === `SMDB-${i}`)!.level;
    const boards: Board[] = [], feeders: Feeder[] = [];
    const base = r.project.feeders.find((f) => f.feedsBoardId === 'SMDB-1')!;
    for (let l = 1; l <= 8; l++) for (let k = 1; k <= (l === 4 ? 1 : flats); k++) {
      const id = name(l, k);
      boards.push({ id, name: id, kind: 'DB', upstreamId: `SMDB-${l}`, level: lv(l) });
      feeders.push({ ...base, id: `F-${id}`, boardId: `SMDB-${l}`, feedsBoardId: id, name: id, cableCsaMm2: k === 1 ? 10 : 16 });
    }
    const p: Project = { ...r.project, earthingPlan: { riserStyle: 'typical' }, boards: [...r.project.boards, ...boards], feeders: [...r.project.feeders, ...feeders] };
    return { ...r, p };
  }
  const cells = (svg: string) => svg.slice(svg.indexOf('PANEL EARTHING SCHEDULE')).match(/<text[^>]*>[^<]*/g)!.map((t) => t.replace(/<text[^>]*>/, ''));

  it('takes them together although another floor lies between, with one table', () => {
    const { p, buildingId } = plantBetween();
    const g = floorGroups(earthRiserLayout(p, buildingId));
    expect(g.map((x) => [x.label, x.floors.length])).toEqual([['GROUND FLOOR', 1], ['TYPICAL LEVEL-01 TO LEVEL-03, LEVEL-05 TO LEVEL-08', 7], ['LEVEL-04', 1]]);
    const t = cells(earthFloorDrawing(p, buildingId, { mono: true }, 1).svg);
    expect(t.slice(0, 16)).toEqual([
      'Floors', 'Board', 'Earth conductor', 'Connected to',
      'L1–L3, L5–L8 (7 floors)', 'SMDB-xx', '1C 35 mm²', 'Floor earth bar EB-EL-A-Lxx',
      '', 'DB-Lxx-1', '1C 10 mm²', 'SMDB-xx earth bar',
      '', 'DB-Lxx-2 to DB-Lxx-6', '1C 16 mm² each', 'SMDB-xx earth bar'
    ]);
    expect(t).toHaveLength(16);
  });

  it('keeps floors apart when a feeder differs in its runs or fire rating', () => {
    const { p, buildingId } = plantBetween();
    const change = (c: Partial<Feeder>) => floorGroups(earthRiserLayout({ ...p, feeders: p.feeders.map((f) => (f.feedsBoardId === 'SMDB-6' ? { ...f, ...c } : f)) }, buildingId)).map((x) => x.floors.map((f) => f.floor.tag).join());
    const apart = ['G', 'L01,L02,L03,L05,L07,L08', 'L04', 'L06'];
    expect(change({ parallel: 2 })).toEqual(apart);
    expect(change({ cableType: 'FR BS 6387 CWZ' })).toEqual(apart);
  });

  it('lists every level when the names do not follow the level number', () => {
    const { p, buildingId } = plantBetween(2, (l, k) => `FLAT-${'ABCDEFGH'[l - 1]}${k}`);
    const L = earthRiserLayout(p, buildingId), g = floorGroups(L);
    expect(g.map((x) => x.floors.length)).toEqual([1, 3, 1, 4]); // not joined over L04
    const svg = earthFloorDrawing(p, buildingId, { mono: true }, 1).svg;
    for (const id of ['FLAT-A1', 'FLAT-B2', 'FLAT-C2']) expect(svg).toContain(id);
    expect(svg).not.toContain('xx = LEVEL');
  });

  it.each([1, 2, 6, 12])('draws the conductors of %i panels from one bar without a crossing', (n) => {
    const { p, buildingId } = plantBetween(n);
    const { svg } = earthFloorDrawing(p, buildingId, { mono: true }, 1);
    const lines = [...svg.matchAll(/ d="M([\d.]+) ([\d.]+) V([\d.]+) H([\d.]+) V([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
    expect(lines).toHaveLength(n + 1);
    let crossings = 0;
    for (const [x1, a1, y1, x2, b1] of lines) for (const [u1, , v, u2] of lines) {
      if (v === y1 && u1 === x1) continue;
      for (const [x, y0, y] of [[x1, a1, y1], [x2, b1, y1]]) if (x >= Math.min(u1, u2) && x <= Math.max(u1, u2) && v >= Math.min(y0, y) && v <= Math.max(y0, y)) crossings++;
    }
    expect(crossings).toBe(0);
  });
});
