// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { cablesAtGap, countCol, countTotal, dbRiserLayout, dbRiserOffered, dbRiserSummary, dbRiserTitles, flagLetter, refLines, rowsTotal } from './dbRiser';
import { dbRiserDrawing, dbRiserSheetNos } from '../diagram/dbRiserDrawing';
import { addBoardSheets, addDbRiserSheets, addEarthRiserSheet, autoSize, drawable, renumber, setOf, sheetChecks, toggleRiserBreak, type DrawingSet } from './drawingSet';
import { addG10RiserMockup } from './riserMockup';
import { faultWithUnits, impedanceToBoard, upstreamVoltageDropPct } from '../calc/electrical';
import { SHEET_MM } from '../docs/sldSheet';
import { buildSheetDxfPages } from '../docs/sheetDxf';
import { clearOfFlags, dbRiserLegend } from '../diagram/dbRiserDrawing';
import { dxfOf, prepareSheets, sheetHtml } from '../components/docs/sheetRender';

const B = 'T';
const lv = (level: string, index = 0) => ({ building: B, level, ...(index ? { index } : {}) });
const feeder = (from: string, to: string, a = 160): Feeder => ({ id: `F-${to}`, boardId: from, feedsBoardId: to, name: `To ${to}`, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 30, cableCsaMm2: 95, cores: 4, breakerRatingA: a, breakerIcuKa: 36, breakerType: 'MCCB' });

/** 2B-free tower: Ground, podium, N typical floors (SMDB + 2 DBs + EDB each), roof. */
function tower(n = 4, extra?: (boards: Board[], feeders: Feeder[]) => void): Project {
  const boards: Board[] = [{ id: 'MDB-1', name: 'Main', kind: 'MDB', ratedCurrentA: 2500, sourceKva: 1500, level: lv('G') }, { id: 'EMDB-1', name: 'Emergency', kind: 'EMDB', ratedCurrentA: 1000, upstreamId: 'MDB-1', standby: { kva: 800 } as Board['standby'], level: lv('G') }];
  const feeders: Feeder[] = [feeder('MDB-1', 'EMDB-1', 800)];
  const add = (id: string, kind: Board['kind'], up: string, level: Board['level'], a = 63) => { boards.push({ id, name: id, kind, upstreamId: up, ratedCurrentA: a, level }); feeders.push(feeder(up, id, a)); };
  add('SMDB-P', 'SMDB', 'MDB-1', lv('P'), 125);
  add('DB-P', 'DB', 'SMDB-P', lv('P'));
  for (let i = 0; i < n; i++) {
    add(`SMDB-${i}`, 'SMDB', 'MDB-1', lv('Y', i), 250);
    add(`DB-${i}a`, 'DB', `SMDB-${i}`, lv('Y', i));
    add(`DB-${i}b`, 'DB', `SMDB-${i}`, lv('Y', i));
    add(`EDB-${i}`, 'EDB', 'EMDB-1', lv('Y', i), 40);
  }
  add('SMDB-R', 'SMDB', 'MDB-1', lv('R'), 160);
  add('MCC-R', 'MCC', 'SMDB-R', lv('R'), 100);
  extra?.(boards, feeders);
  return {
    ...sampleProject, boards, feeders, busRisers: [],
    building: { rooms: [], buildings: [{ id: B, name: 'Tower', levels: [
      { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
      { id: 'P', name: 'Podium', kind: 'podium', heightM: 6 },
      { id: 'Y', name: 'Typical', kind: 'typical', heightM: 3.5, count: n },
      { id: 'R', name: 'Roof', kind: 'roof', heightM: 3 }
    ] }] }
  };
}

describe('DB riser by level', () => {
  it('counts an ESMDB in the SMDB column', () => expect(countCol('ESMDB')).toBe('smdb'));

  it('marks fire-rated cables FR in the riser table, as the feeder schedule does', () => {
    const p = tower();
    const q = { ...p, feeders: p.feeders.map((f) => (f.feedsBoardId?.startsWith('EDB') ? { ...f, cableType: 'FR BS 8491' } : f)) };
    const L = dbRiserLayout(q, B), typeOf = (main: string) => L.runs.filter((r) => r.mainId === main).map((r) => r.type);
    expect(typeOf('EMDB-1')).toEqual(['4C 95 mm² FR']);
    expect(new Set(typeOf('MDB-1'))).toEqual(new Set(['4C 95 mm²']));
    expect(L.feederSchedules.find((s) => s.mainId === 'EMDB-1')!.rows[0].cable).toBe('4C 95 mm² FR');
    expect(dbRiserDrawing(q, B).svg).toContain('4C 95 mm² FR');
  });

  it('collapses identical floors and counts boards by kind', () => {
    const L = dbRiserLayout(tower(), B);
    expect(L.rows).toHaveLength(4);
    const typ = L.rows.find((r) => r.floors.length === 4)!;
    expect(typ.sub).toBe('typical ×4');
    expect(typ.counts).toMatchObject({ smdb: 1, db: 2, edb: 1, mcc: 0, mdb: 0 });
    const t = rowsTotal(L.rows);
    expect(t).toMatchObject({ mdb: 2, smdb: 6, db: 9, edb: 4, mcc: 1 });
    expect(countTotal(t)).toBe(tower().boards.length);
  });

  it('gives a typical floor with a different board its own row, so ×n stays true', () => {
    const p = tower(5, (boards, feeders) => { boards.push({ id: 'DB-X', name: 'X', kind: 'DB', upstreamId: 'SMDB-2', level: lv('Y', 2) }); feeders.push(feeder('SMDB-2', 'DB-X')); });
    const L = dbRiserLayout(p, B);
    expect(L.rows.filter((r) => r.counts.db === 3).map((r) => r.floors.length)).toEqual([1]);
    expect(L.rows.filter((r) => r.counts.smdb === 1 && r.counts.db === 2).map((r) => r.floors.length)).toEqual([2, 2]);
    expect(countTotal(rowsTotal(L.rows))).toBe(p.boards.length);
  });

  it('is offered from G+2 up: basements and the roof do not count', () => {
    const p = tower(1);
    expect(dbRiserOffered(p, B)).toBe(true); // G, P, one typical
    const low: Project = { ...p, building: { rooms: [], buildings: [{ id: B, name: 'Villa', levels: [{ id: 'b', name: 'B', kind: 'basement', heightM: 3 }, { id: 'G', name: 'G', kind: 'ground', heightM: 3 }, { id: 'P', name: 'F', kind: 'other', heightM: 3 }, { id: 'R', name: 'R', kind: 'roof', heightM: 3 }] }] } };
    expect(dbRiserOffered(low, B)).toBe(false);
  });

  it('draws cables to one row on one line with the floor count, with lengths', () => {
    const L = dbRiserLayout(tower(), B);
    const run = L.runs.find((r) => r.fed.get(L.rows.findIndex((x) => x.floors.length === 4)) === 4 && r.mainId === 'MDB-1')!;
    expect(run.kind).toBe('cable');
    expect(run.breaker).toBe('4× 250 A');
    expect(run.verticalM).toBeCloseTo(4.5 + 6 + 3 * 3.5, 5);
    expect(cablesAtGap(run, 0, 0)).toBe(4);
  });

  it('continues risers over sheets at a chosen break, with one flag per riser', () => {
    let p = tower();
    const L0 = dbRiserLayout(p, B);
    expect(L0.pages).toHaveLength(1);
    const typ = L0.rows.find((r) => r.floors.length === 4)!;
    let set: DrawingSet = toggleRiserBreak(setOf(p), B, typ.floors.map((f) => f.key));
    p = { ...p, drawingSet: set };
    const L = dbRiserLayout(p, B);
    expect(L.pages).toHaveLength(2);
    expect(L.runs.filter((r) => r.letter).map((r) => r.letter)).toEqual(['A', 'B']) // the normal cables and the EDB cables;
    // Cables that leave the sheet of their panel share a line, down to the floors they feed.
    const far = L.runs.find((r) => r.id.startsWith('far:MDB-1'))!;
    expect([...far.fed.values()].reduce((a, b) => a + b)).toBe(5);

    set = addDbRiserSheets(set, p, B).set;
    expect(set.sheets.map((s) => s.part)).toEqual([0, 1]);
    expect(set.sheets[1].title).toBe('DB riser diagram — Tower (2 of 2)');
    expect(set.sheets.every(drawable)).toBe(true);
    p = { ...p, drawingSet: set };
    const nos = dbRiserSheetNos(set, B)!;
    const a = dbRiserDrawing(p, B, { sheetNos: nos }, 0), b = dbRiserDrawing(p, B, { sheetNos: nos }, 1);
    expect(a.pages).toBe(2);
    expect(a.svg).toContain(`CONTINUES ON ${nos[1]}`);
    expect(b.svg).toContain(`CONTINUED FROM ${nos[0]}`);
    expect(a.svg).toContain(`A → ${nos[1]}`);
    expect(b.svg).toContain(`A ← ${nos[0]}`);
    // Taking the break out leaves one sheet needed: the extra one is reported.
    const back = toggleRiserBreak(set, B, typ.floors.map((f) => f.key));
    expect(dbRiserTitles({ ...p, drawingSet: back }, B)).toEqual(['DB riser diagram — Tower']);
    expect(sheetChecks({ ...p, drawingSet: back }, back).some((c) => c.text.includes('DB riser now needs 1 sheet(s), the set has 2'))).toBe(true);
  });

  it('shares one cable line when a panel feeds many rows', () => {
    const p = tower(2, (boards, feeders) => {
      for (const i of [0, 1, 2]) { boards.push({ id: `EDB-F${i}`, name: 'E', kind: 'EDB', upstreamId: 'EMDB-1', level: lv(`F${i}`) }); feeders.push(feeder('EMDB-1', `EDB-F${i}`, 40)); }
    });
    p.building!.buildings[0].levels.splice(2, 0, ...[0, 1, 2].map((i) => ({ id: `F${i}`, name: `F${i}`, kind: 'other' as const, heightM: 3 })));
    const L = dbRiserLayout(p, B);
    const own = L.runs.filter((r) => r.mainId === 'EMDB-1');
    expect(own).toHaveLength(1);
    expect(own[0].fed.size).toBe(4);
    expect(cablesAtGap(own[0], 0, 0)).toBe(5);
  });

  it('splits by height without a chosen break, and never inside a row', () => {
    const p = tower(3, (boards, feeders) => {
      boards.forEach((b) => { if (b.level?.level === 'Y') b.level = lv('Y', b.level.index ?? 0); });
      for (let i = 0; i < 3; i++) for (const k of ['MCC', 'UPS', 'FP'] as const) { boards.push({ id: `${k}-${i}`, name: k, kind: k, upstreamId: `SMDB-${i}`, level: lv('Y', i) }); feeders.push(feeder(`SMDB-${i}`, `${k}-${i}`)); }
    });
    p.building!.buildings[0].levels = [...p.building!.buildings[0].levels.filter((l) => l.kind !== 'roof'), ...Array.from({ length: 12 }, (_, i) => ({ id: `F${i}`, name: `Floor ${i}`, kind: 'other' as const, heightM: 3 })), { id: 'R', name: 'Roof', kind: 'roof', heightM: 3 }];
    const L = dbRiserLayout(p, B);
    expect(L.pages.length).toBeGreaterThan(1);
    expect(L.pages.flat()).toEqual(L.rows.map((r) => r.index));
    expect(dbRiserDrawing(p, B, {}, 99).pages).toBe(L.pages.length);
    // The sheet's column can take the notes: the riser table stays in the drawing.
    const inColumn = dbRiserDrawing(p, B, { furniture: 'column' }, 0);
    expect(inColumn.svg).not.toContain('>NOTES<');
    expect(inColumn.svg).toContain('>Riser<');
    expect(inColumn.notes!.length).toBeGreaterThanOrEqual(2);
    expect(inColumn.notes![0]).toMatch(/^Boxes give the board references/);
    expect(dbRiserDrawing(p, B, {}, 0).notes).toBeUndefined();
  });

  it('draws a busbar riser with tap-offs, passing floors with no dot, ended by a T-bar', () => {
    const base = tower();
    const p: Project = { ...base, busRisers: [{ id: 'BR1', name: 'BR-1', sourceBoardId: 'MDB-1', material: 'cu', feedM: 5, floorHeightM: 3.5, offsetFloors: 0, elementM: 3, elbows: 0, floors: [0, 1, 2, 3].map((i) => ({ id: `f${i}`, name: `L${i}`, boardId: `SMDB-${i}` })) }] };
    const L = dbRiserLayout(p, B);
    const bus = L.runs.find((r) => r.id === 'BR1')!;
    expect(bus.kind).toBe('bus');
    expect(bus.heavy).toBe(true);
    expect(bus.name).toBe('BR-1');
    expect(bus.type).toMatch(/^Busbar/);
    expect(L.runs.some((r) => r.kind === 'cable' && [...r.fed.keys()].includes(L.rows.findIndex((x) => x.floors.length === 4)) && r.mainId === 'MDB-1')).toBe(false);
    expect(dbRiserDrawing(p, B).svg).toContain('BR-1');
  });

  it('the busway\'s breaker label is the feeding breaker, its type the busway rating', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const bus = dbRiserLayout(m.project, m.buildingId).runs.find((r) => r.kind === 'bus')!;
    expect(bus.breaker).toBe('800 A');
    expect(bus.type).toBe('Busbar 1000 A Cu');
  });

  it('shows board references, with the first and last floor on a typical row', () => {
    const L = dbRiserLayout(tower(), B);
    const typ = L.rows.find((r) => r.floors.length === 4)!;
    const smdb = typ.entries.find((e) => e.kind === 'SMDB')!;
    expect(smdb.kids[0].ids).toEqual(['DB-0a', 'DB-0b']);
    expect(refLines(smdb.kids[0])).toEqual(['DB-0a … DB-0b', 'to DB-3a … DB-3b']);
    expect(refLines(typ.entries.find((e) => e.kind === 'EDB')!)).toEqual(['EDB-0 … 3']);
    expect(refLines({ ids: ['DB-L01-A1', 'DB-L01-A2', 'DB-L01-A3'] })).toEqual(['DB-L01-A1, A2', 'DB-L01-A3']);
    expect(refLines({ ids: ['D1', 'D2', 'D3', 'D4', 'D5'] })).toEqual(['D1 … D5']);
    const svg = dbRiserDrawing(tower(), B).svg;
    expect(svg).toContain('DB-0a … DB-0b');
    expect(svg).toContain('SMDB-0 … 3'); // the board heading its own panels names its last floor too
    expect(svg).not.toContain('×2<');
  });

  it('draws a tap-off box for each tap-off, two on a floor with two', () => {
    const p = tower(2, (boards, feeders) => { boards.push({ id: 'SMDB-0B', name: 'B', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 100, level: lv('Y', 0) }); feeders.push(feeder('MDB-1', 'SMDB-0B', 100)); });
    p.busRisers = [{ id: 'BR1', name: 'BR-1', sourceBoardId: 'MDB-1', material: 'cu', feedM: 5, floorHeightM: 3.5, offsetFloors: 0, elementM: 3, elbows: 0, floors: [{ id: 'a', name: 'L0', boardId: 'SMDB-0' }, { id: 'b', name: 'L0', boardId: 'SMDB-0B' }, { id: 'c', name: 'L1', boardId: 'SMDB-1' }, { id: 'd', name: 'Spare', kw: 20, count: 2 }] }];
    const L = dbRiserLayout(p, B);
    const twoTaps = L.rows.find((r) => r.tapOffs === 2)!, one = L.rows.find((r) => r.tapOffs === 1)!;
    expect(twoTaps.floors).toHaveLength(1);
    expect(twoTaps.entries.filter((e) => e.tapOff).map((e) => e.board.id)).toEqual(['SMDB-0', 'SMDB-0B']);
    expect(one.entries.filter((e) => e.tapOff)).toHaveLength(1);
    expect(L.looseTapOffs).toEqual(['BR-1 (2)']);
    const svg = dbRiserDrawing(p, B).svg;
    expect(svg.match(/>TOB</g)).toHaveLength(3);
    expect(svg).toContain('Tap-offs with a load and no board, not drawn: BR-1 (2).');
  });

  it('draws an EMDB with mains and generator through its changeover', () => {
    const ats = dbRiserDrawing(tower(), B).svg;
    expect(ats).toContain('ATS 1000 A 4P');
    expect(ats).toContain('Mains from MDB-1');
    expect(ats).toContain('800 kVA');
    expect(ats).toContain('stroke-dasharray="5 3"');
    const acb = tower(2, (boards) => { boards.find((b) => b.id === 'EMDB-1')!.standby = { kva: 800, changeover: 'ACB' }; });
    const s = dbRiserDrawing(acb, B).svg;
    expect(s).toContain('interlock');
    expect(s).toMatch(/ACB \d+ A</);
    expect(s).not.toContain('ATS 1000');
    // Its own transformer instead of a feed from a panel.
    const own = tower(2, (boards) => { const e = boards.find((b) => b.id === 'EMDB-1')!; e.upstreamId = undefined; e.sourceKva = 1000; });
    own.feeders = own.feeders.filter((f) => f.feedsBoardId !== 'EMDB-1');
    const o = dbRiserDrawing(own, B).svg;
    expect(o).toContain('TX-1'); // as on the single line diagram
    expect(o).not.toContain('Mains from');
  });

  it('draws a bus coupler between panels side by side, and names it otherwise', () => {
    const extra = (boards: Board[]) => { boards.push({ id: 'MDB-2', name: 'M2', kind: 'MDB', sourceKva: 1500, level: lv('G') }); };
    const p = tower(2, extra);
    p.ties = [{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 1600 }];
    const L = dbRiserLayout(p, B);
    expect(L.mains.map((m) => m.board.id).slice(0, 2)).toEqual(['MDB-1', 'MDB-2']);
    const svg = dbRiserDrawing(p, B).svg;
    expect(svg).toContain('>BC-1<');
    expect(svg).toContain('1600 A · N.O.');
    const far = tower(2, (boards) => { extra(boards); boards.find((b) => b.id === 'MDB-2')!.level = lv('P'); });
    far.ties = [{ id: 'BC-1', a: 'MDB-1', b: 'MDB-2', ratingA: 1600, closed: true }];
    const s = dbRiserDrawing(far, B).svg;
    expect(s).toContain('Coupler BC-1 to MDB-2 · 1600 A · N.C.');
    expect(s).toContain('Coupler BC-1 to MDB-1 · 1600 A · N.C.');
  });

  it('sums up the building for the sheet, with tap-off boxes apart from the boards', () => {
    const p = tower();
    expect(dbRiserSummary(dbRiserLayout(p, B))).toEqual({ title: 'BOARD SUMMARY — TOWER', rows: [['MDB / EMDB', '2'], ['SMDB', '6'], ['DB', '9'], ['EDB', '4'], ['MCC', '1'], ['Total boards', '22']] });
    p.busRisers = [{ id: 'BR1', name: 'BR-1', sourceBoardId: 'MDB-1', material: 'cu', feedM: 5, floorHeightM: 3.5, offsetFloors: 0, elementM: 3, elbows: 0, floors: [0, 1, 2, 3].map((i) => ({ id: `f${i}`, name: `L${i}`, boardId: `SMDB-${i}` })) }];
    expect(dbRiserSummary(dbRiserLayout(p, B)).rows.slice(-1)[0]).toEqual(['Tap-off boxes (TOB)', '4']);
    expect(dbRiserDrawing(p, B).svg).not.toContain('BOARD SUMMARY');
  });

  it('has a legend of what is on the sheet only', () => {
    const p = tower();
    p.ties = [];
    const legend = dbRiserLegend(dbRiserLayout(p, B));
    expect(legend).toContain('LEGEND');
    expect(legend).toContain('viewBox="0 0 243.6 '); // drawn for the 62 mm column's 58 mm: its 10.5 px labels print at 2.5 mm
    expect(legend).toContain('Main panel with busbar');
    expect(legend).toContain('Automatic transfer switch (ATS)');
    expect(legend).toContain('Standby generator');
    expect(legend).not.toContain('Tap-off box');
    expect(legend).not.toContain('Bus coupler');
    expect(legend).not.toContain('Match line');
    const colours = new Set([...legend.matchAll(/#[0-9a-f]{3,6}/gi)].map((m) => m[0].toLowerCase()));
    for (const c of colours) expect(['#000', '#111', '#fff']).toContain(c); // the library's symbols are plain black
  });

  it('prints on the submission sheet with its title block, drawing number and legend (PDF and DXF)', async () => {
    let p = tower();
    const set0 = toggleRiserBreak(setOf(p), B, dbRiserLayout(p, B).rows.find((r) => r.floors.length === 4)!.floors.map((f) => f.key));
    p = { ...p, drawingSet: set0 };
    const set = addDbRiserSheets(set0, p, B).set;
    p = { ...p, drawingSet: set };
    const s = set.sheets[1];
    const sheet = (await sheetHtml(p, set, s))!;
    expect(s.number).not.toBe('');
    expect(sheet.html).toContain(s.number);
    expect(sheet.html).toContain('DB riser diagram — Tower (2 of 2)');
    expect(sheet.html).toContain('LEGEND');
    expect(sheet.html).toContain('Match line between sheets');
    expect(sheet.html).toContain('BOARD SUMMARY — TOWER');
    expect(sheet.html).toMatch(/\.side \{[^}]*width: 62mm/);
    expect(sheet.html).toContain('Total boards');
    expect(sheet.legendSvg).toContain('Match line between sheets');
    const noLegend = (await sheetHtml({ ...p, drawing: { ...p.drawing, legend: false } }, set, s))!;
    expect(noLegend.legendSvg).toBe('');
    const dxf = dxfOf(p, set, await prepareSheets(p, set, undefined, [s.id]));
    const all = dxf.map((f) => f.data).join('');
    expect(all).toContain(s.number);
    expect(all).toContain('LEGEND');
    expect(all).toContain('Total boards');
  });

  it('stays on standard A3 paper, portrait for a tall drawing, and goes larger only when unreadable', () => {
    expect(autoSize(1200, 700, 80).size).toBe('A3');
    expect(autoSize(300, 200, 80).size).toBe('A3'); // never A4 for a small drawing
    expect(autoSize(800, 1400, 80).size).toBe('A3 portrait');
    expect(autoSize(2000, 900, 80).size).toBe('A2');
    expect(autoSize(3000, 1400, 80).size).toBe('A1');
    expect(autoSize(9000, 1400, 80).fits).toBe(false);
    expect(SHEET_MM['A3 portrait']).toEqual({ w: 297, h: 420 });
  });

  it('reports boards with no level instead of counting short', () => {
    const p = tower(2, (boards) => {
      boards.find((b) => b.id === 'MDB-1')!.level = undefined;
      boards.push({ id: 'DB-LOST', name: 'Lost', kind: 'DB' });
    });
    const L = dbRiserLayout(p, B);
    expect(L.notOnLevel).toEqual(['MDB-1']);
    expect(L.unplaced).toEqual(['DB-LOST']);
    const svg = dbRiserDrawing(p, B).svg;
    expect(svg).toContain('drawn on the lowest level: MDB-1');
    expect(svg).toContain('not counted or drawn: DB-LOST');
  });

  it('is black and white, and exports to DXF', () => {
    const p = tower();
    const { svg } = dbRiserDrawing(p, B);
    const colours = new Set([...svg.matchAll(/#[0-9a-f]{3,6}/gi)].map((m) => m[0].toLowerCase()));
    for (const c of colours) expect(['#000', '#111', '#fff']).toContain(c); // the library's symbols are plain black
    expect(svg).not.toContain('NaN');
    const pages = buildSheetDxfPages(p, svg, 'A3', { no: 'E-RSR-001', title: 'DB riser', count: 1, index: 1 });
    expect(pages[0].data).toContain('SMDB-P');
  });

  it('is empty without panels on levels, and names flags past Z', () => {
    const p: Project = { ...tower(), boards: [], feeders: [] };
    expect(dbRiserLayout(p, B).empty).toBe(true);
    expect(dbRiserDrawing(p, B).svg).toContain('No panels');
    expect(flagLetter(0)).toBe('A');
    expect(flagLetter(26)).toBe('AA');
  });

  it('puts the match-line text clear of the continuation flags (D2)', () => {
    expect(clearOfFlags([], 200, 1000)).toBe(24); // no flags: at the left as before
    expect(clearOfFlags([400], 200, 1000)).toBe(24); // fits before the first flag
    const x = clearOfFlags([139], 200, 1000); // flag A at the first column
    expect(x).toBeGreaterThanOrEqual(139 + 9);
    const y = clearOfFlags([139, 197, 600], 200, 1000); // the gap between 197 and 600 takes it
    expect(y).toBeGreaterThanOrEqual(197 + 9);
    expect(y + 200).toBeLessThanOrEqual(600 - 9);
  });

  it('C2: notes reference the panel schedule sheets and earth riser sheet (actual numbers when in set)', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    // Without board/earth riser sheets in the set: generic cross-reference note is present.
    const generic = dbRiserDrawing(m.project, m.buildingId);
    expect(generic.svg).toContain('Panel schedules: see panel schedule sheets; earthing: see earth riser sheet.');
    // With board sheets and earth riser sheet added and numbered: note prints their sheet numbers.
    let set = setOf(m.project);
    set = addBoardSheets(set, m.panelIds.slice(0, 4)).set;
    set = addEarthRiserSheet(set, m.project, m.buildingId).set;
    set = addDbRiserSheets(set, m.project, m.buildingId).set;
    set = renumber(set, true);
    const p = { ...m.project, drawingSet: set };
    const boardNos = set.sheets.filter((x) => x.kind === 'board').map((x) => x.number);
    const earthNos = set.sheets.filter((x) => x.kind === 'earthRiser' && x.buildingId === m.buildingId).map((x) => x.number);
    const drawn = dbRiserDrawing(p, m.buildingId, { sheetNos: dbRiserSheetNos(set, m.buildingId), drawingSet: set });
    expect(drawn.svg).toContain(`Panel schedule sheets: ${boardNos[0]}–${boardNos[boardNos.length - 1]}`);
    expect(drawn.svg).toContain(`earth riser sheet`);
    expect(drawn.svg).toContain(earthNos[0]);
    const col = dbRiserDrawing(p, m.buildingId, { drawingSet: set, furniture: 'column' });
    expect(col.notes!.some((n) => n.includes(boardNos[0]) && n.includes(earthNos[0]))).toBe(true);
    // Feeding breaker (not busway rating) is printed even under IEC diversity.
    const iec: Project = { ...p, busRisers: p.busRisers!.map((r) => ({ ...r, diversityRule: 'iec' as const })) };
    const bus = dbRiserLayout(iec, m.buildingId).runs.find((r) => r.kind === 'bus')!;
    expect(bus.breaker).toBe('500 A');
    expect(bus.type).toBe('Busbar 630 A Cu');
    expect(dbRiserDrawing(iec, m.buildingId).svg).toContain('>500 A<');
  });

  it('D1: SMDB outgoings show breaker + cable and rating; group only when kind + breaker + cable match', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const smdbL05 = m.panelIds[5]; // Level 5 SMDB
    const l05 = m.project.boards.find((b) => b.id === smdbL05)!.level;
    const mk = (id: string, kind: Board['kind'], a: number, csa: number): { b: Board; f: Feeder } => ({
      b: { id, name: id, kind, upstreamId: smdbL05, ratedCurrentA: a, level: l05 },
      f: { id: `F-${id}`, boardId: smdbL05, feedsBoardId: id, name: `To ${id}`, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 12, cableCsaMm2: csa, cores: 4, breakerRatingA: a, breakerIcuKa: 25, breakerType: 'MCCB' }
    });
    const items = [
      mk('DB-L05-1', 'DB', 63, 16),
      mk('DB-L05-2', 'DB', 63, 16), // matches DB-L05-1 (kind + breaker + cable) -> grouped
      mk('DB-L05-3', 'DB', 40, 10), // different breaker & cable -> separate box
      mk('DB-L05-4', 'DB', 63, 25), // same kind & breaker, different cable -> separate box
      mk('MCC-L05', 'MCC', 63, 16),
      mk('UPS-L05', 'UPS', 40, 10)
    ];
    const p: Project = {
      ...m.project,
      boards: [...m.project.boards, ...items.map((x) => x.b)],
      feeders: [...m.project.feeders, ...items.map((x) => x.f)]
    };
    const L = dbRiserLayout(p, m.buildingId);
    const l05Row = L.rows.find((r) => r.floors.length === 1 && r.entries.some((e) => e.board.id === smdbL05))!;
    const entry = l05Row.entries.find((e) => e.board.id === smdbL05)!;
    // Tap-off board carries its feeder from the tap-off MCCB.
    expect(entry.tapOff).toBe(true);
    expect(entry.branchLabel).toBe('100 A · 4C 70 mm²');
    // 5 distinct branches: DB ×2 (63A/16mm²), DB (40A/10mm²), DB (63A/25mm²), MCC (63A/16mm²), UPS (40A/10mm²).
    expect(entry.kids).toHaveLength(5);
    expect(entry.kids[0]).toMatchObject({ kind: 'DB', ids: ['DB-L05-1', 'DB-L05-2'], ratings: [63], branchLabel: '63 A · 4C 16 mm²' });
    expect(entry.kids[1]).toMatchObject({ kind: 'DB', ids: ['DB-L05-3'], ratings: [40], branchLabel: '40 A · 4C 10 mm²' });
    expect(entry.kids[2]).toMatchObject({ kind: 'DB', ids: ['DB-L05-4'], ratings: [63], branchLabel: '63 A · 4C 25 mm²' });
    expect(entry.kids[3]).toMatchObject({ kind: 'MCC', ids: ['MCC-L05'], ratings: [63], branchLabel: '63 A · 4C 16 mm²' });
    expect(entry.kids[4]).toMatchObject({ kind: 'UPS', ids: ['UPS-L05'], ratings: [40], branchLabel: '40 A · 4C 10 mm²' });

    const { svg } = dbRiserDrawing(p, m.buildingId);
    expect(svg).toContain('63 A · 4C 16 mm²');
    expect(svg).toContain('40 A · 4C 10 mm²');
    expect(svg).toContain('63 A · 4C 25 mm²');
    expect(svg).toContain('100 A · 4C 70 mm²');
    expect(svg).toContain('DB ×2 · 63 A');
    expect(svg).toContain('>40 A<');
    const colours = new Set([...svg.matchAll(/#[0-9a-f]{3,6}/gi)].map((x) => x[0].toLowerCase()));
    for (const c of colours) expect(['#000', '#111', '#fff']).toContain(c); // the library's symbols are plain black
    expect(svg).not.toContain('NaN');
  });

  it('E2: typical floors group only when kind + breaker + cable match; upsized floor gets its own row', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    // Remove busbar so MDB-1 feeds each floor SMDB by cable.
    const cableBase: Project = { ...m.project, busRisers: [] };
    // All 10 typical floors match (100 A, 4C 70 mm²) -> one typical row L01–L10 ×10.
    const L0 = dbRiserLayout(cableBase, m.buildingId);
    const typ0 = L0.rows.find((r) => r.floors.length === 10)!;
    expect(typ0.label).toBe('L01–L10');
    expect(typ0.sub).toBe('typical ×10');
    expect(L0.runs[0].serves).toBe('L01–L10 ×10');

    // Upsize L01 & L02 cables to 95 mm² and L10 breaker to 160 A -> L03–L09 groups as ×7, L10 gets its own row.
    const upsized: Project = {
      ...cableBase,
      feeders: cableBase.feeders.map((f) => {
        if (f.feedsBoardId === m.panelIds[1] || f.feedsBoardId === m.panelIds[2]) return { ...f, cableCsaMm2: 95 };
        if (f.feedsBoardId === m.panelIds[10]) return { ...f, breakerRatingA: 160 };
        return f;
      })
    };
    const L1 = dbRiserLayout(upsized, m.buildingId);
    expect(L1.rows.map((r) => [r.label, r.sub])).toEqual([
      ['Ground floor', '±0.00'],
      ['L01–L02', 'typical ×2'],
      ['L03–L09', 'typical ×7'],
      ['L10', '+36.90']
    ]);
    expect(L1.runs.some((r) => r.serves.includes('L03–L09 ×7'))).toBe(true);

    // Upsize a single middle floor (L05 cable to 95 mm²) -> splits into L01–L04 ×4, L05, L06–L10 ×5.
    const midUpsized: Project = {
      ...cableBase,
      feeders: cableBase.feeders.map((f) => (f.feedsBoardId === m.panelIds[5] ? { ...f, cableCsaMm2: 95 } : f))
    };
    const L2 = dbRiserLayout(midUpsized, m.buildingId);
    expect(L2.rows.map((r) => `${r.label}:${r.floors.length}`)).toEqual(['Ground floor:1', 'L01–L04:4', 'L05:1', 'L06–L10:5']);
  });

  it('E1: cable risers render a feeder schedule under the drawing (Floor, Board, Breaker, Cable, Length, Vd, Isc)', () => {
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    // With busbar only: no cable feeder schedule.
    expect(dbRiserLayout(m.project, m.buildingId).feederSchedules).toEqual([]);
    expect(dbRiserDrawing(m.project, m.buildingId).svg).not.toContain('FEEDER SCHEDULE');

    // Remove busbar and assign realistic rising cable lengths (15 m + elevation + 3 m), plus a downstream DB on L05.
    const l05Board = m.project.boards.find((b) => b.id === m.panelIds[5])!;
    const cableOnly: Project = {
      ...m.project,
      busRisers: [],
      boards: [...m.project.boards, { id: 'DB-L05-A', name: 'DB L05 A', kind: 'DB', upstreamId: l05Board.id, ratedCurrentA: 63, level: l05Board.level }],
      feeders: [
        ...m.project.feeders.map((f) => {
          const idx = m.panelIds.indexOf(f.feedsBoardId ?? '');
          if (idx < 0) return f;
          const elev = idx === 0 ? 0 : 4.5 + (idx - 1) * 3.6;
          return { ...f, lengthM: 15 + elev + 3, breakerRatingA: 160, cableCsaMm2: idx === 0 ? 120 : 70 };
        }),
        feeder(l05Board.id, 'DB-L05-A', 63)
      ]
    };
    const L = dbRiserLayout(cableOnly, m.buildingId);
    expect(L.feederSchedules).toHaveLength(1);
    const sched = L.feederSchedules[0];
    expect(sched.title).toBe('FEEDER SCHEDULE — FROM MDB-1');
    expect(sched.rows).toHaveLength(11);
    expect(sched.rows[0].floor).toBe('L10');
    expect(sched.rows[10].floor).toBe('Ground floor');

    // Downstream summary is included in Board column.
    const l05Row = sched.rows.find((r) => r.boardId === l05Board.id)!;
    expect(l05Row.board).toBe(`${l05Board.id} + 1 panel (DB)`);

    // Vd increases with floor height and matches upstreamVoltageDropPct; Isc decreases and matches faultWithUnits(impedanceToBoard).
    const top = sched.rows[0], l01 = sched.rows[9];
    expect(top.vdPct).toBeCloseTo(upstreamVoltageDropPct(cableOnly, top.boardId), 9);
    expect(top.iscKa).toBeCloseTo(faultWithUnits(cableOnly, top.boardId, impedanceToBoard(cableOnly, top.boardId)).ikKa, 9);
    expect(top.vdPct!).toBeGreaterThan(l01.vdPct!);
    expect(top.iscKa!).toBeLessThan(l01.iscKa!);
    expect(top.lengthM).toBeCloseTo(54.9, 5);
    expect(l01.lengthM).toBeCloseTo(22.5, 5);

    const { svg } = dbRiserDrawing(cableOnly, m.buildingId);
    expect(svg).toContain('FEEDER SCHEDULE — FROM MDB-1');
    for (const hdr of ['Floor', 'Board', 'Breaker', 'Cable', 'Length', 'Vd at board', 'Isc at board']) expect(svg).toContain(`>${hdr}<`);
    // D1 also applies to the Ground floor SMDB local branch from MDB-1.
    expect(svg).toContain('160 A · 4C 120 mm²');
    expect(svg).toContain('54.9 m');
    expect(svg).not.toContain('NaN');
    const colours = new Set([...svg.matchAll(/#[0-9a-f]{3,6}/gi)].map((x) => x[0].toLowerCase()));
    for (const c of colours) expect(['#000', '#111', '#fff']).toContain(c); // the library's symbols are plain black
  });

  it('sheets with nothing to group keep identical drawing coordinates', () => {
    const p: Project = {
      ...sampleProject,
      boards: [
        { id: 'MDB-1', name: 'Main', kind: 'MDB', ratedCurrentA: 1600, sourceKva: 1000, level: lv('G') },
        { id: 'SMDB-P', name: 'Podium', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 125, level: lv('P') },
        { id: 'SMDB-R', name: 'Roof', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 160, level: lv('R') }
      ],
      feeders: [feeder('MDB-1', 'SMDB-P', 125), feeder('MDB-1', 'SMDB-R', 160)],
      busRisers: [],
      ties: [],
      building: {
        rooms: [],
        buildings: [{
          id: B, name: 'Tower', levels: [
            { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
            { id: 'P', name: 'Podium', kind: 'podium', heightM: 6 },
            { id: 'R', name: 'Roof', kind: 'roof', heightM: 3 }
          ]
        }]
      }
    };
    const L = dbRiserLayout(p, B);
    expect(L.rows.every((r) => r.floors.length === 1)).toBe(true);
    expect(L.rows.every((r) => r.entries.every((e) => e.ids.length === 1 && !e.kids.length))).toBe(true);
    const { svg, w } = dbRiserDrawing(p, B);
    expect(w).toBe(920);
    // Exact band separators (TOP=92, ROW_MIN_H=84, Ground h=182 -> 442).
    expect(svg).toContain('<line x1="20" y1="92" x2="900" y2="92"');
    expect(svg).toContain('<line x1="20" y1="176" x2="900" y2="176"');
    expect(svg).toContain('<line x1="20" y1="260" x2="900" y2="260"');
    expect(svg).toContain('<line x1="20" y1="442" x2="900" y2="442"');
    // Exact main enclosure and entry box coordinates (x1=110, runX=134/192, areaX=250, headW=76, x2=334).
    // Highest-floor riser (Roof, y=134) is leftmost at x=134; Podium (y=218) is rightmost at x=192 so branches do not cross.
    expect(svg).toContain('<rect x="110" y="278" width="224" height="84"');
    expect(svg).toContain('<rect x="250" y="118" width="76" height="32"');
    expect(svg).toContain('<rect x="250" y="202" width="76" height="32"');
    expect(svg).toContain('<line x1="134" y1="278" x2="134" y2="134"');
    expect(svg).toContain('<line x1="192" y1="278" x2="192" y2="218"');
    expect(svg).toContain('<text x="140" y="299" font-size="7">160 A</text>');
    expect(svg).toContain('<text x="198" y="299" font-size="7">125 A</text>');
  });

  it('orders risers highest-floor leftmost so no horizontal branch crosses another riser (G+10 cable + busbar/cable mix + basements)', () => {
    const branchRiserCrossings = (svg: string) => {
      const dots = new Set<string>();
      const riserXs = new Set<number>();
      for (const m of svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="3" fill="#111"\/>/g)) {
        const cx = Number(m[1]), cy = Number(m[2]);
        dots.add(`${cx},${cy}`);
        riserXs.add(cx);
      }
      const lines = [...svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)].map((m) => ({
        x1: Number(m[1]), y1: Number(m[2]), x2: Number(m[3]), y2: Number(m[4])
      }));
      const verts = lines.filter((l) => l.x1 === l.x2 && l.y1 !== l.y2 && riserXs.has(l.x1))
        .map((l) => ({ x: l.x1, yMin: Math.min(l.y1, l.y2), yMax: Math.max(l.y1, l.y2) }));
      const branches = lines.filter((l) => l.y1 === l.y2 && l.x2 > l.x1 && dots.has(`${l.x1},${l.y1}`));
      expect(branches.length).toBeGreaterThan(0);
      const hits: string[] = [];
      for (const b of branches) {
        for (const v of verts) {
          if (b.x1 < v.x && v.x < b.x2 && v.yMin <= b.y1 && b.y1 <= v.yMax) {
            hits.push(`branch (${b.x1},${b.y1})->(${b.x2},${b.y1}) crosses riser x=${v.x} [${v.yMin},${v.yMax}]`);
          }
        }
      }
      return hits;
    };

    // G+10 cable sample with L07 upsized -> runs L08–L10 ×3 (left), L07 (middle), L01–L06 ×6 (right).
    const m = addG10RiserMockup(sampleProject, 'MDB-1');
    const cableL07: Project = {
      ...m.project,
      busRisers: [],
      feeders: m.project.feeders.map((f) => (f.feedsBoardId === m.panelIds[7] ? { ...f, cableCsaMm2: 95 } : f))
    };
    const L = dbRiserLayout(cableL07, m.buildingId);
    expect(L.runs.map((r) => r.serves)).toEqual(['L08–L10 ×3', 'L07', 'L01–L06 ×6']);
    const svg = dbRiserDrawing(cableL07, m.buildingId).svg;
    expect(branchRiserCrossings(svg)).toEqual([]);
    // Outgoing breakers stay under their own risers (x=134 -> 3× 100 A, x=192 -> 100 A, x=250 -> 6× 100 A).
    expect(svg).toContain('<rect x="130" y="');
    expect(svg).toContain('<text x="140" y="');
    expect(svg).toMatch(/<text x="140" y="\d+" font-size="7">3× 100 A<\/text>/);
    expect(svg).toMatch(/<text x="198" y="\d+" font-size="7">100 A<\/text>/);
    expect(svg).toMatch(/<text x="256" y="\d+" font-size="7">6× 100 A<\/text>/);

    // Busbar + cable mix from one main panel: Roof cable leftmost, busbar middle, Podium cable rightmost.
    const mix: Project = {
      ...tower(),
      busRisers: [{ id: 'BR1', name: 'BR-1', sourceBoardId: 'MDB-1', material: 'cu', feedM: 5, floorHeightM: 3.5, offsetFloors: 0, elementM: 3, elbows: 0, floors: [0, 1, 2, 3].map((i) => ({ id: `f${i}`, name: `L${i}`, boardId: `SMDB-${i}` })) }]
    };
    const LM = dbRiserLayout(mix, B);
    const mdbRuns = LM.mains.find((x) => x.board.id === 'MDB-1')!.runs;
    expect(mdbRuns.map((r) => [r.kind, r.serves])).toEqual([['cable', 'Roof'], ['bus', 'L01–L04 ×4'], ['cable', 'Podium']]);
    expect(branchRiserCrossings(dbRiserDrawing(mix, B).svg)).toEqual([]);

    // Basements below main panel (3 runs <= MAX_CABLE_LINES): upward L1, deeper B2 leftmost of downward, shallower B1 rightmost.
    const bsmt: Project = {
      ...sampleProject,
      boards: [
        { id: 'MDB-1', name: 'Main', kind: 'MDB', ratedCurrentA: 1600, sourceKva: 1000, level: lv('G') },
        { id: 'SMDB-B2', name: 'B2', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 100, level: lv('B2') },
        { id: 'SMDB-B1', name: 'B1', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 125, level: lv('B1') },
        { id: 'SMDB-L1', name: 'L1', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 160, level: lv('L1') }
      ],
      feeders: [
        feeder('MDB-1', 'SMDB-B2', 100),
        feeder('MDB-1', 'SMDB-B1', 125),
        feeder('MDB-1', 'SMDB-L1', 160)
      ],
      busRisers: [],
      ties: [],
      building: {
        rooms: [],
        buildings: [{
          id: B, name: 'Tower', levels: [
            { id: 'B2', name: 'Basement 2', kind: 'basement', heightM: 3.5 },
            { id: 'B1', name: 'Basement 1', kind: 'basement', heightM: 3.5 },
            { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
            { id: 'L1', name: 'Level 1', kind: 'other', heightM: 3.5 }
          ]
        }]
      }
    };
    expect(dbRiserLayout(bsmt, B).runs.map((r) => r.serves)).toEqual(['Level 1', 'Basement 2', 'Basement 1']);
    expect(branchRiserCrossings(dbRiserDrawing(bsmt, B).svg)).toEqual([]);
  });

  it('a single-run sheet keeps identical drawing coordinates', () => {
    const p: Project = {
      ...sampleProject,
      boards: [
        { id: 'MDB-1', name: 'Main', kind: 'MDB', ratedCurrentA: 1600, sourceKva: 1000, level: lv('G') },
        { id: 'SMDB-P', name: 'Podium', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 125, level: lv('P') }
      ],
      feeders: [feeder('MDB-1', 'SMDB-P', 125)],
      busRisers: [],
      ties: [],
      building: {
        rooms: [],
        buildings: [{
          id: B, name: 'Tower', levels: [
            { id: 'G', name: 'Ground floor', kind: 'ground', heightM: 4.5 },
            { id: 'P', name: 'Podium', kind: 'podium', heightM: 6 },
            { id: 'R', name: 'Roof', kind: 'roof', heightM: 3 }
          ]
        }]
      }
    };
    const L = dbRiserLayout(p, B);
    expect(L.runs).toHaveLength(1);
    const { svg, w } = dbRiserDrawing(p, B);
    expect(w).toBe(920);
    // Exact band separators, enclosure, riser, branch, breaker and board box coordinates (x1=110, runX=134, areaX=192, headW=76, x2=276).
    expect(svg).toContain('<line x1="20" y1="92" x2="900" y2="92"');
    expect(svg).toContain('<line x1="20" y1="176" x2="900" y2="176"');
    expect(svg).toContain('<line x1="20" y1="260" x2="900" y2="260"');
    expect(svg).toContain('<line x1="20" y1="442" x2="900" y2="442"');
    expect(svg).toContain('<rect x="110" y="278" width="166" height="84"');
    expect(svg).toContain('<line x1="134" y1="278" x2="134" y2="218"');
    expect(svg).toContain('<line x1="134" y1="218" x2="192" y2="218"');
    expect(svg).toContain('<rect x="130" y="290" width="8" height="10"');
    expect(svg).toContain('<text x="140" y="299" font-size="7">125 A</text>');
    expect(svg).toContain('<rect x="192" y="202" width="76" height="32"');
  });
});
