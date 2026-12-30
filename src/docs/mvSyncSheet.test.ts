import { describe, expect, it } from 'vitest';
import { newProject, type Feeder, type GridSource, type MvLoop, type MvSource, type MvSyncPanel, type Project } from '../types';
import { syncPanel, syncPanelsOf } from '../calc/mvSyncPanel';
import { cellName, STYLE } from './sheet';
import {
  applyMvSyncEdits,
  applySyncSettingsEdits,
  buildMvSyncSheet,
  buildSyncSectionSheet,
  buildSyncSettingsSheet,
  buildSyncSharingSheet
} from './mvSyncSheet';

const feeder = (id: string, boardId: string, loadKw: number, powerFactor = 0.9): Feeder => ({
  id,
  boardId,
  name: id,
  loadKw,
  demandFactor: 1,
  powerFactor,
  lengthM: 25,
  cableCsaMm2: 240,
  cores: 4,
  breakerRatingA: 400,
  breakerIcuKa: 50
});

const DG3: MvSource = {
  id: 'DG-1',
  name: 'Gensets',
  kind: 'generator',
  kva: 2000,
  units: 3,
  nPlusOne: true,
  xdPct: 15,
  stepUp: { kva: 6000, zPct: 6, lvKv: 0.415 }
};

/** 11 kV, 250 MVA grid, 3 × 2,000 kVA N+1 with step-up, two bus sections.
 * Section A load: 1,530 kW @ 0.9 PF = 1,700 kVA; Section B load: 1,098 kW @ 0.9 PF = 1,220 kVA. */
function makeProject(overrides: Partial<Project> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: 'MVS-1', kv: 11, faultMva: 250 };
  const loops: MvLoop[] = [
    { id: 'LOOP-A', name: 'Loop A', feedKind: 'mv-switchboard', sourceId: grid.id, section: 'A' },
    { id: 'LOOP-B', name: 'Loop B', feedKind: 'mv-switchboard', sourceId: grid.id, section: 'B' }
  ];
  return {
    ...newProject('MV Sync'),
    voltageV: 415,
    gridSources: [grid],
    mvLoops: loops,
    rmus: [
      { name: 'RMU-A', config: 'RRT', sourceId: grid.id, loopId: 'LOOP-A' },
      { name: 'RMU-B', config: 'RRT', sourceId: grid.id, loopId: 'LOOP-B' }
    ],
    boards: [
      { id: 'MDB-A', name: 'MDB-A', kind: 'MDB', rmu: 'RMU-A', sourceKva: 2500, sourceImpedancePct: 6, sourcePrimaryKv: 11 },
      { id: 'MDB-B', name: 'MDB-B', kind: 'MDB', rmu: 'RMU-B', sourceKva: 2000, sourceImpedancePct: 6, sourcePrimaryKv: 11 }
    ],
    feeders: [feeder('F-A', 'MDB-A', 1530, 0.9), feeder('F-B', 'MDB-B', 1098, 0.9)],
    mvSources: [DG3],
    ...overrides
  };
}

const PANEL_ID = 'SYNC:GRID-1';
const build = (p: Project, opts?: { section?: 'A' | 'B' }) => {
  const panel = syncPanelsOf(p)[0];
  const res = syncPanel(p, panel);
  return { panel, res, sheet: buildMvSyncSheet(p, res, opts) };
};
const edit = (p: Project, edits: { y: number; x: number; value: string }[], opts?: { section?: 'A' | 'B' }) => {
  const { panel, sheet } = build(p, opts);
  return applyMvSyncEdits(p, panel.id, sheet, edits);
};
const cubicle = (p: Project, id: string) => p.mvSyncPanels!.find((x) => x.id === PANEL_ID)!.cubicles!.find((c) => c.id === id)!;

describe('MV sync panel main sheet', () => {
  it('lays out two bus sections, subtotals, bus section A–B, whole panel total and blank row', () => {
    const p = makeProject();
    const { sheet } = build(p);

    expect(sheet.cols).toHaveLength(18);
    expect(sheet.groups.map((g) => [g.title, g.colspan])).toEqual([
      ['PANEL', 3],
      ['CONNECTED TO', 4],
      ['CIRCUIT BREAKER', 2],
      ['INSTRUMENTS', 2],
      ['CABLE', 2],
      ['PROTECTION', 1],
      ['CONTROL', 2],
      ['', 2]
    ]);
    expect(sheet.form.title).toBe('SCHEDULE OF MV SYNCHRONISING PANEL');
    expect(sheet.rows.map((r) => (r.type === 'cubicle' ? r.row.no : r.type === 'label' ? `label:${r.section}` : r.type === 'subtotal' ? `sub:${r.section}` : r.type))).toEqual([
      'label:A', 'P1', 'P2', 'P3', 'P4', 'sub:A',
      'label:bus', 'P5', 'P6',
      'label:B', 'P7', 'P8', 'P9', 'P10', 'sub:B',
      'total', 'blank'
    ]);

    expect(sheet.data[0][0]).toBe('SECTION A — 630 A BUSBAR · G1, G2');
    expect(sheet.data[5][0]).toBe('SECTION A · 2 SETS');
    expect(sheet.data[5][4]).toBe('4,000');
    expect(sheet.data[5][5]).toBe('1,700');
    expect(sheet.data[6][0]).toBe('BUS SECTION A–B');
    expect(sheet.data[9][0]).toBe('SECTION B — 630 A BUSBAR · G3');
    expect(sheet.data[14][0]).toBe('SECTION B · 1 SET');
    expect(sheet.data[14][4]).toBe('2,000');
    expect(sheet.data[14][5]).toBe('1,220');
    expect(sheet.data[15][0]).toBe('WHOLE PANEL · 3 SETS · 4,000 kVA FIRM');
    expect(sheet.data[15].slice(4, 7)).toEqual(['6,000', '2,920', '153.3']);

    // Suggested ratings are styled muted; spare status is blank; generator status is tick.
    expect(sheet.styles[cellName(7, 1)]).toBe(STYLE.muted);
    expect(sheet.styles[cellName(8, 1)]).toBe(STYLE.muted);
    expect(sheet.styles[cellName(9, 1)]).toBe(STYLE.muted);
    expect(sheet.styles[cellName(11, 1)]).toBe(STYLE.muted);
    expect(sheet.data[1][16]).toBe('✓');
    expect(sheet.data[13][16]).toBe('');
  });

  it('supports one-section layout and section A / B filters', () => {
    const one: Project = makeProject({ mvSyncPanels: [{ id: PANEL_ID, name: 'MV-SYNC-1', gridSourceId: 'GRID-1', sections: 1 }] });
    const { sheet: s1 } = build(one);
    expect(s1.data[0][0]).toBe('BUSBAR — 630 A · G1, G2, G3');
    expect(s1.rows.map((r) => (r.type === 'cubicle' ? r.row.no : r.type))).toEqual([
      'label', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'total', 'blank'
    ]);

    const p = makeProject();
    const { sheet: secA } = build(p, { section: 'A' });
    expect(secA.rows.map((r) => (r.type === 'cubicle' ? r.row.no : r.type))).toEqual([
      'label', 'P1', 'P2', 'P3', 'P4', 'subtotal', 'blank'
    ]);
    expect(secA.data[0][0]).toBe('SECTION A — 630 A BUSBAR · G1, G2');
    expect(secA.lastSection).toBe('A');

    const { sheet: secB } = build(p, { section: 'B' });
    expect(secB.rows.map((r) => (r.type === 'cubicle' ? r.row.no : r.type))).toEqual([
      'label', 'P7', 'P8', 'P9', 'P10', 'subtotal', 'blank'
    ]);
    expect(secB.data[0][0]).toBe('SECTION B — 630 A BUSBAR · G3');
    expect(secB.lastSection).toBe('B');
  });

  it('enforces editability rules by cubicle type, including bus-section, bus-riser and choicesAt', () => {
    const p = makeProject();
    const { sheet } = build(p);

    // Labels, subtotals, total not editable.
    expect([0, 5, 6, 9, 14, 15].some((y) => sheet.editable(y, 1))).toBe(false);
    // Blank row edits only NAME (col 1).
    expect(sheet.editable(16, 1)).toBe(true);
    expect(sheet.editable(16, 2)).toBe(false);
    // Bus section (row 7): TYPE not editable; BREAKER/kA/CT/VT/RELAYS/SYNC/INTERLOCK/REMARKS editable; CABLE/LENGTH not.
    expect(sheet.editable(7, 2)).toBe(false);
    expect([1, 7, 8, 9, 10, 13, 14, 15, 17].every((x) => sheet.editable(7, x))).toBe(true);
    expect([3, 11, 12].some((x) => sheet.editable(7, x))).toBe(false);
    // Bus riser (row 8): only NAME (1) and REMARKS (17) editable.
    expect(sheet.editable(8, 1)).toBe(true);
    expect(sheet.editable(8, 17)).toBe(true);
    expect([2, 3, 7, 8, 9, 10, 11, 12, 13, 14, 15].some((x) => sheet.editable(8, x))).toBe(false);
    // Bus VT (row 3): no breaker, kA, CT, cable, length or sync check.
    expect([7, 8, 9, 11, 12, 14].some((x) => sheet.editable(3, x))).toBe(false);
    expect(sheet.editable(3, 10)).toBe(true);
    // choicesAt differs for generator (row 1) vs outgoing (row 4).
    expect(sheet.choicesAt?.(1, 3)).toEqual(['G1 (step-up)', 'G2 (step-up)', 'G3 (step-up)', '—']);
    expect(sheet.choicesAt?.(4, 3)).toEqual([
      'MV switchboard A',
      'MV switchboard B',
      'MV switchboard A + B',
      'Other load'
    ]);
  });

  it('writes the right field for every editable column and writes down a suggested panel on the first edit', () => {
    const p0 = makeProject();
    expect(p0.mvSyncPanels).toBeUndefined();

    // Multi-cell batch on a suggested panel: first edit writes down the panel, subsequent edits still match the same ids.
    const r1 = edit(p0, [
      { y: 1, x: 1, value: 'Gen 1 main' },
      { y: 1, x: 3, value: 'G2 (step-up)' },
      { y: 1, x: 7, value: '1,250' },
      { y: 1, x: 8, value: '31,5' },
      { y: 1, x: 9, value: '300/5' },
      { y: 1, x: 10, value: '—' },
      { y: 1, x: 11, value: '3C × 150 mm² Al' },
      { y: 1, x: 12, value: '42.5' },
      { y: 1, x: 13, value: '50/51, 51N' },
      { y: 1, x: 14, value: 'Manual, in step' },
      { y: 1, x: 15, value: 'Key interlock' },
      { y: 1, x: 17, value: 'Duty set' }
    ]);
    expect(r1.rejected).toEqual([]);
    expect(r1.project.mvSyncPanels).toHaveLength(1);
    expect(cubicle(r1.project, 'gen:DG-1#1')).toMatchObject({
      name: 'Gen 1 main',
      sourceId: 'DG-1',
      setNo: 2,
      breakerA: 1250,
      breakerKa: 31.5,
      ctPrimaryA: 300,
      ctSecondaryA: 5,
      vt: false,
      cableMm2: 150,
      cableMetal: 'al',
      lengthM: 42.5,
      relays: ['50/51', '51N'],
      syncCheck: 'manual',
      interlock: 'Key interlock',
      remarks: 'Duty set'
    });

    // Outgoing FROM / TO writes toSection, and SYNC CHECK "—" stores 'none'.
    const r2 = edit(r1.project, [
      { y: 4, x: 3, value: 'MV switchboard A + B' },
      { y: 4, x: 14, value: '—' }
    ]);
    expect(r2.rejected).toEqual([]);
    expect(cubicle(r2.project, 'out:A')).toMatchObject({ toSection: 'both', syncCheck: 'none' });
  });

  it('clearing returns to suggested values, except VT "—" stores false and SYNC CHECK "—" stores none', () => {
    const p1 = edit(makeProject(), [
      { y: 1, x: 7, value: '1250' },
      { y: 1, x: 8, value: '25' },
      { y: 1, x: 9, value: '300/5' },
      { y: 1, x: 10, value: '—' },
      { y: 1, x: 11, value: '3C × 240 mm² Cu' },
      { y: 1, x: 14, value: '—' }
    ]).project;
    expect(cubicle(p1, 'gen:DG-1#1')).toMatchObject({ breakerA: 1250, breakerKa: 25, ctPrimaryA: 300, ctSecondaryA: 5, vt: false, cableMm2: 240, syncCheck: 'none' });

    const r = edit(p1, [
      { y: 1, x: 7, value: '—' },
      { y: 1, x: 8, value: '' },
      { y: 1, x: 9, value: '—' },
      { y: 1, x: 10, value: '' },
      { y: 1, x: 11, value: '—' },
      { y: 1, x: 14, value: '' }
    ]);
    expect(r.rejected).toEqual([]);
    const c = cubicle(r.project, 'gen:DG-1#1');
    expect(c.breakerA).toBeUndefined();
    expect(c.breakerKa).toBeUndefined();
    expect(c.ctPrimaryA).toBeUndefined();
    expect(c.ctSecondaryA).toBeUndefined();
    expect(c.vt).toBeUndefined();
    expect(c.cableMm2).toBeUndefined();
    expect(c.cableMetal).toBeUndefined();
    expect(c.syncCheck).toBeUndefined();
  });

  it('refuses invalid numbers and values with messages naming the cell and value while still applying valid edits', () => {
    const r = edit(makeProject(), [
      { y: 1, x: 7, value: '0' },
      { y: 1, x: 8, value: '-20' },
      { y: 1, x: 9, value: '150/2' },
      { y: 1, x: 11, value: '3C × 999 mm² Cu' },
      { y: 1, x: 12, value: 'abc' },
      { y: 1, x: 17, value: 'Kept' }
    ]);
    expect(r.rejected).toHaveLength(5);
    expect(r.rejected[0]).toContain('P1 BREAKER A');
    expect(r.rejected[0]).toContain('0');
    expect(r.rejected[1]).toContain('P1 kA');
    expect(r.rejected[1]).toContain('-20');
    expect(r.rejected[2]).toContain('P1 CT RATIO');
    expect(r.rejected[2]).toContain('150/2');
    expect(r.rejected[3]).toContain('P1 CABLE');
    expect(r.rejected[4]).toContain('P1 LENGTH m');
    expect(r.rejected[4]).toContain('abc');
    // Valid edit in the same batch was still applied.
    expect(cubicle(r.project, 'gen:DG-1#1').remarks).toBe('Kept');
  });

  it('changing TYPE clears fields that no longer apply', () => {
    const p = makeProject();
    // Change generator P1 to Outgoing -> clears sourceId and setNo.
    const r1 = edit(p, [{ y: 1, x: 2, value: 'Outgoing' }]);
    expect(r1.rejected).toEqual([]);
    const c1 = cubicle(r1.project, 'gen:DG-1#1');
    expect(c1.type).toBe('outgoing');
    expect(c1.sourceId).toBeUndefined();
    expect(c1.setNo).toBeUndefined();

    // Change outgoing with Other load fields to Bus VT -> clears toSection, toName, toKva, toDemandKva, toPf.
    const withAux: Project = {
      ...r1.project,
      mvSyncPanels: r1.project.mvSyncPanels!.map((pan) => ({
        ...pan,
        cubicles: pan.cubicles!.map((c) => (c.id === 'out:A' ? { ...c, toName: 'TX-AUX', toKva: 100, toDemandKva: 80, toPf: 0.9 } : c))
      }))
    };
    const r2 = edit(withAux, [{ y: 4, x: 2, value: 'Bus VT' }]);
    expect(r2.rejected).toEqual([]);
    const c2 = cubicle(r2.project, 'out:A');
    expect(c2.type).toBe('bus-vt');
    expect(c2.toSection).toBeUndefined();
    expect(c2.toName).toBeUndefined();
    expect(c2.toKva).toBeUndefined();
    expect(c2.toDemandKva).toBeUndefined();
    expect(c2.toPf).toBeUndefined();
  });

  it('typing a name in the blank row adds a spare cubicle in the last shown section', () => {
    const p = makeProject();
    const r = edit(p, [{ y: 16, x: 1, value: 'Future feeder' }]);
    expect(r.rejected).toEqual([]);
    const list = r.project.mvSyncPanels![0].cubicles!;
    const added = list[list.length - 1];
    expect(added).toMatchObject({ type: 'spare', section: 'B', name: 'Future feeder' });

    // Filtered to section A adds in section A.
    const rA = edit(p, [{ y: 6, x: 1, value: 'Spare A' }], { section: 'A' });
    const addedA = rA.project.mvSyncPanels![0].cubicles!.find((c) => c.name === 'Spare A')!;
    expect(addedA).toMatchObject({ type: 'spare', section: 'A' });
  });
});

describe('MV sync panel small grids and settings edits', () => {
  it('builds read-only Load sharing and Bus sections sheets, omitting Bus sections on one section', () => {
    const p = makeProject();
    const res = syncPanel(p, syncPanelsOf(p)[0]);
    const sharing = buildSyncSharingSheet(res);
    expect(sharing.cols.map((c) => c.title)).toEqual([
      'SETS RUNNING', 'CAPACITY kVA', 'CAPACITY kW', 'LOAD kVA', 'LOAD kW', 'LOADING', 'CHECK'
    ]);
    expect(sharing.data).toHaveLength(3);
    expect(sharing.data[0].slice(0, 6)).toEqual(['1', '2,000', '1,600', '2,920', '2,628', '164.3 %']);
    expect(sharing.data[1][5]).toBe('82.1 %');
    expect(sharing.editable(0, 0)).toBe(false);

    const sections = buildSyncSectionSheet(res)!;
    expect(sections.cols.map((c) => c.title)).toEqual([
      'RUNNING', 'SETS', 'CAPACITY kW', 'LOAD kW', 'LOADING', 'ONE SET OUT', 'FAULT FROM THE SETS kA', 'CHECK'
    ]);
    expect(sections.data.map((r) => r[0])).toEqual([
      'Closed: A + B together',
      'Open: section A alone',
      'Open: section B alone'
    ]);
    expect(sections.editable(0, 0)).toBe(false);

    const oneRes = syncPanel(p, { id: PANEL_ID, name: 'MV-SYNC-1', gridSourceId: 'GRID-1', sections: 1 } as MvSyncPanel);
    expect(buildSyncSectionSheet(oneRes)).toBeUndefined();
  });

  it('builds and edits the Settings grid, validating start order and numbers', () => {
    const p0 = makeProject();
    const panel = syncPanelsOf(p0)[0];
    const sheet0 = buildSyncSettingsSheet(syncPanel(p0, panel));
    expect(sheet0.data).toEqual([
      ['Start the next set above', '90 % for 10 s'],
      ['Stop a set when the rest stay below', '75 %'],
      ['Fault clearing time', '0.5 s'],
      ['Sharing', 'Equal % of kW and kvar'],
      ['Start order', 'G1, G2, G3'],
      ['Neutral earthing', '—'],
      ['Sync window', 'Voltage 5 %, frequency 0.1 Hz, angle 10°']
    ]);
    expect(sheet0.styles[cellName(1, 0)]).toBe(STYLE.muted);

    const r = applySyncSettingsEdits(p0, panel.id, sheet0, [
      { y: 0, x: 1, value: '85 % for 15 s' },
      { y: 1, x: 1, value: '70 %' },
      { y: 2, x: 1, value: '0,4 s' },
      { y: 3, x: 1, value: 'Base load + swing' },
      { y: 4, x: 1, value: 'G3, G1, G2' },
      { y: 5, x: 1, value: 'Resistor 300 A 10 s' },
      { y: 6, x: 1, value: 'Voltage 3 %, frequency 0.1 Hz, angle 5°' }
    ]);
    expect(r.rejected).toEqual([]);
    expect(r.project.mvSyncPanels![0]).toMatchObject({
      startNextPct: 85,
      startNextS: 15,
      stopSetPct: 70,
      clearingS: 0.4,
      sharing: 'Base load + swing',
      startOrder: ['DG-1#3', 'DG-1#1', 'DG-1#2'],
      neutralEarthing: 'Resistor 300 A 10 s',
      syncWindow: 'Voltage 3 %, frequency 0.1 Hz, angle 5°'
    });

    // Reject unknown and repeated set labels, zero clearing time, negative threshold; valid edit still applies.
    const sheet1 = buildSyncSettingsSheet(syncPanel(r.project, r.project.mvSyncPanels![0]));
    const bad = applySyncSettingsEdits(r.project, panel.id, sheet1, [
      { y: 0, x: 1, value: '-5 % for 10 s' },
      { y: 2, x: 1, value: '0 s' },
      { y: 4, x: 1, value: 'G1, G9' },
      { y: 4, x: 1, value: 'G1, G1' },
      { y: 5, x: 1, value: '' }
    ]);
    expect(bad.rejected).toHaveLength(4);
    expect(bad.project.mvSyncPanels![0].neutralEarthing).toBeUndefined();
  });
});
