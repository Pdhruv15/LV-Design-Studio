import { describe, expect, it } from 'vitest';
import type { Feeder, GridSource, MvLoop, MvSource, MvSyncPanel, Project } from '../types';
import { mvBusCases, mvBusDemand, mvSwitchgearCases } from './mvChecks';
import { mergeSuggestion, suggestCubicles, syncPanel, syncPanelsOf, syncSets } from './mvSyncPanel';

function feeder(id: string, boardId: string, loadKw: number, powerFactor = 0.9): Feeder {
  return {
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
  };
}

/** 11 kV sample project matching the mockup's base figures:
 * - Grid: 11 kV, 13.1 kA fault level
 * - Gensets: 3 × 2,000 kVA (0.8 PF = 1,600 kW each), N+1, X″d 15 %, step-up 6,000 kVA 6 %
 * - Section A load (MDB-A on Loop A): 1,530 kW @ 0.9 PF = 1,700 kVA exactly
 * - Section B load (MDB-B on Loop B): 1,098 kW @ 0.9 PF = 1,220 kVA exactly
 * - Whole MV switchboard demand: 2,628 kW @ 0.9 PF = 2,920 kVA */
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

function makeProject(overrides: Partial<Project> = {}, gridPatch: Partial<GridSource> = {}): Project {
  const grid: GridSource = { id: 'GRID-1', name: 'MVS-1', kv: 11, faultKa: 13.1, ...gridPatch };
  const loops: MvLoop[] = [
    { id: 'LOOP-A', name: 'Loop A', feedKind: 'mv-switchboard', sourceId: grid.id, section: 'A' },
    { id: 'LOOP-B', name: 'Loop B', feedKind: 'mv-switchboard', sourceId: grid.id, section: 'B' }
  ];
  return {
    id: 'mv-sync-test',
    schemaVersion: 1,
    name: 'MV Sync Panel Test',
    voltageV: 415,
    frequencyHz: 50,
    ambientC: 40,
    vdLimitPct: 4,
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
    feeders: [
      feeder('F-A', 'MDB-A', 1530, 0.9),
      feeder('F-B', 'MDB-B', 1098, 0.9)
    ],
    mvSources: [DG3],
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...overrides
  };
}

/** Recursively verifies no numeric field anywhere in `value` is NaN or infinite. */
function assertAllFinite(value: unknown, path = 'root'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} must be finite (got ${value})`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertAllFinite(v, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === 'object' && !(value instanceof Set)) {
    for (const [k, v] of Object.entries(value)) assertAllFinite(v, `${path}.${k}`);
  }
}

describe('mvBusDemand', () => {
  it('splits demand by RMU loop section and A + B equals the whole (including mixed power factors)', () => {
    const p = makeProject();
    const whole = mvBusDemand(p, 'GRID-1');
    const secA = mvBusDemand(p, 'GRID-1', 'A');
    const secB = mvBusDemand(p, 'GRID-1', 'B');

    // Hand-worked: 1,530 kW / 0.9 = 1,700 kVA; 1,098 kW / 0.9 = 1,220 kVA; total = 2,628 kW / 2,920 kVA.
    expect(secA.kw).toBeCloseTo(1530, 6);
    expect(secA.kva).toBeCloseTo(1700, 6);
    expect(secB.kw).toBeCloseTo(1098, 6);
    expect(secB.kva).toBeCloseTo(1220, 6);
    expect(whole.kw).toBeCloseTo(secA.kw + secB.kw, 6);
    expect(whole.kvar).toBeCloseTo(secA.kvar + secB.kvar, 6);
    expect(whole.kva).toBeCloseTo(2920, 6);

    // Mixed PFs (0.8 on A, 0.95 on B) plus a board with no loop (defaults to section A).
    const mixed = makeProject({
      boards: [
        { id: 'MDB-A', name: 'MDB-A', kind: 'MDB', rmu: 'RMU-A', sourceKva: 2500, sourceImpedancePct: 6 },
        { id: 'MDB-B', name: 'MDB-B', kind: 'MDB', rmu: 'RMU-B', sourceKva: 2000, sourceImpedancePct: 6 },
        { id: 'MDB-C', name: 'MDB-C', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6 }
      ],
      feeders: [
        feeder('F-A', 'MDB-A', 800, 0.8),  // 800 kW, 600 kvar
        feeder('F-B', 'MDB-B', 950, 0.95), // 950 kW, 312.25 kvar
        feeder('F-C', 'MDB-C', 400, 0.8)   // no loop -> section A: 400 kW, 300 kvar
      ]
    });
    const mAll = mvBusDemand(mixed, 'GRID-1');
    const mA = mvBusDemand(mixed, 'GRID-1', 'A');
    const mB = mvBusDemand(mixed, 'GRID-1', 'B');
    expect(mA.kw).toBeCloseTo(1200, 6);
    expect(mA.kvar).toBeCloseTo(900, 6);
    expect(mA.kva).toBeCloseTo(1500, 6); // 3-4-5 triangle: hypot(1200, 900) = 1500
    expect(mB.kw).toBeCloseTo(950, 6);
    expect(mAll.kw).toBeCloseTo(mA.kw + mB.kw, 6);
    expect(mAll.kvar).toBeCloseTo(mA.kvar + mB.kvar, 6);
    expect(mAll.kva).toBeCloseTo(Math.hypot(mA.kw + mB.kw, mA.kvar + mB.kvar), 6);
  });
});

describe('syncSets and syncPanelsOf', () => {
  it('expands generator sources into 1-based sets, handles fractional/missing units, ignores non-generators', () => {
    const p = makeProject({
      mvSources: [
        { id: 'DG-1', name: 'Main', kind: 'generator', kva: 2000, units: 2.9, nPlusOne: true, minLoadPct: 35, ratedPf: 0.85 },
        { id: 'PV-1', name: 'Solar', kind: 'pv', kva: 3000, units: 2 },
        { id: 'DG-2', name: 'Aux', kind: 'generator', kva: 1000, units: 0, off: true }
      ]
    });
    const sets = syncSets(p, 'GRID-1');
    expect(sets).toHaveLength(3); // floor(2.9)=2 + max(1, floor(0))=1
    expect(sets.map((s) => [s.key, s.label, s.setNo, s.standby, s.off])).toEqual([
      ['DG-1#1', 'G1', 1, false, false],
      ['DG-1#2', 'G2', 2, true, false],
      ['DG-2#1', 'G3', 1, false, true]
    ]);
    // 2,000 × 0.85 = 1,700 kW; 1,000 × 0.8 (default PF) = 800 kW.
    expect(sets[0].kw).toBeCloseTo(1700, 6);
    expect(sets[0].minLoadPct).toBe(35);
    expect(sets[2].kw).toBeCloseTo(800, 6);
    expect(sets[2].minLoadPct).toBe(30);
  });

  it('auto-suggests unstored panels only for grids with 2+ sets and avoids clashing with stored names', () => {
    const g1: GridSource = { id: 'G1', name: 'Grid 1', kv: 11 };
    const g2: GridSource = { id: 'G2', name: 'Grid 2', kv: 11 };
    const g3: GridSource = { id: 'G3', name: 'Grid 3', kv: 11 };
    const stored: MvSyncPanel = { id: 'P-STORED', name: 'MV-SYNC-1', gridSourceId: 'G1' };
    const p = makeProject({
      gridSources: [g1, g2, g3],
      mvSources: [
        { id: 'S1', name: 'S1', kind: 'generator', gridSourceId: 'G1', kva: 1000, units: 2 },
        { id: 'S2', name: 'S2', kind: 'generator', gridSourceId: 'G2', kva: 1000, units: 1 }, // only 1 set -> no auto panel
        { id: 'S3', name: 'S3', kind: 'generator', gridSourceId: 'G3', kva: 1000, units: 2 }
      ],
      mvSyncPanels: [stored]
    });
    const panels = syncPanelsOf(p);
    expect(panels).toHaveLength(2);
    expect(panels[0]).toBe(stored);
    expect(panels[1]).toEqual({ id: 'SYNC:G3', name: 'MV-SYNC-2', gridSourceId: 'G3' });
  });
});

describe('suggestCubicles and mergeSuggestion', () => {
  it('splits 3 sets as 2 + 1 across two sections with deterministic ids and physical order', () => {
    const p = makeProject();
    const panel = syncPanelsOf(p)[0];
    const cubicles = suggestCubicles(p, panel);
    expect(cubicles.map((c) => [c.id, c.type, c.section])).toEqual([
      ['gen:DG-1#1', 'generator', 'A'],
      ['gen:DG-1#2', 'generator', 'A'],
      ['vt:A', 'bus-vt', 'A'],
      ['out:A', 'outgoing', 'A'],
      ['section', 'bus-section', 'A'],
      ['gen:DG-1#3', 'generator', 'B'],
      ['vt:B', 'bus-vt', 'B'],
      ['out:B', 'outgoing', 'B'],
      ['spare:B', 'spare', 'B']
    ]);
  });

  it('builds a single-section layout with outgoing to both sections', () => {
    const p = makeProject();
    const cubicles = suggestCubicles(p, { gridSourceId: 'GRID-1', sections: 1 });
    expect(cubicles.map((c) => [c.id, c.type, c.section, c.toSection])).toEqual([
      ['gen:DG-1#1', 'generator', 'A', undefined],
      ['gen:DG-1#2', 'generator', 'A', undefined],
      ['gen:DG-1#3', 'generator', 'A', undefined],
      ['vt:A', 'bus-vt', 'A', undefined],
      ['out:A', 'outgoing', 'A', 'both'],
      ['spare:A', 'spare', 'A', undefined]
    ]);
  });

  it('mergeSuggestion keeps stored cubicles/order and adds only missing sets, bus VTs and the bus section', () => {
    const p = makeProject({ mvSources: [{ ...DG3, units: 4 }] });
    // Stored panel has only G1, G2 on A, a custom outgoing on B, and is missing G3, G4, VTs and the bus section.
    const stored: MvSyncPanel = {
      id: 'SYNC:GRID-1',
      name: 'MV-SYNC-1',
      gridSourceId: 'GRID-1',
      sections: 2,
      cubicles: [
        { id: 'custom-g1', type: 'generator', section: 'A', sourceId: 'DG-1', setNo: 1, breakerA: 1250 },
        { id: 'custom-g2', type: 'generator', section: 'A', sourceId: 'DG-1', setNo: 2 },
        { id: 'custom-out', type: 'outgoing', section: 'B', toName: 'Auxiliaries', toKva: 100 }
      ]
    };
    const merged = mergeSuggestion(p, stored);
    // Stored cubicles kept untouched with their original relative order and custom ratings.
    expect(merged.find((c) => c.id === 'custom-g1')?.breakerA).toBe(1250);
    expect(merged.some((c) => c.id === 'custom-out')).toBe(true);
    // G3 and G4 go to section B (fewer sets: 0 < 2, then 1 < 2).
    const g3 = merged.find((c) => c.sourceId === 'DG-1' && c.setNo === 3)!;
    const g4 = merged.find((c) => c.sourceId === 'DG-1' && c.setNo === 4)!;
    expect(g3.section).toBe('B');
    expect(g4.section).toBe('B');
    // Missing VTs and bus section added, the section between A and B.
    expect(merged.some((c) => c.type === 'bus-vt' && c.section === 'A')).toBe(true);
    expect(merged.some((c) => c.type === 'bus-vt' && c.section === 'B')).toBe(true);
    expect(merged.some((c) => c.type === 'bus-section')).toBe(true);
    expect(merged.map((c) => c.type === 'bus-section' ? '|' : c.section).join('')).toMatch(/^A+\|B+$/);
  });

  it('leaves the bus riser row out of a panel written down with one', () => {
    const p = makeProject();
    const cubicles = suggestCubicles(p, { gridSourceId: 'GRID-1', sections: 2 });
    const old = [...cubicles.slice(0, 5), { id: 'riser', type: 'bus-riser', section: 'B' } as unknown as (typeof cubicles)[number], ...cubicles.slice(5)];
    const panel = syncPanelsOf({ ...p, mvSyncPanels: [{ id: 'SYNC:GRID-1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', cubicles: old }] })[0];
    expect(panel.cubicles).toEqual(cubicles);
    expect(syncPanel(p, panel).rows.map((r) => r.no)).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']);
  });
});

describe('syncPanel core electrical calculations', () => {
  it('computes hand-worked ratings, totals, sharing and bus section cases for 3 × 2,000 kVA N+1 at 11 kV', () => {
    const p = makeProject();
    // Add the 100 kVA / 80 kVA auxiliaries feeder on section B to match the 3,000 kVA / 2,700 kW mockup totals.
    const baseCubicles = suggestCubicles(p, { gridSourceId: 'GRID-1', sections: 2 });
    const auxIdx = baseCubicles.findIndex((c) => c.id === 'spare:B');
    baseCubicles.splice(auxIdx, 0, {
      id: 'out:aux',
      type: 'outgoing',
      section: 'B',
      name: 'Generator auxiliaries',
      toName: 'TX-AUX',
      toKva: 100,
      toDemandKva: 80,
      toPf: 0.9
    });
    const panel: MvSyncPanel = { id: 'SYNC:GRID-1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', withstandKa: 20, cubicles: baseCubicles };
    const res = syncPanel(p, panel);
    assertAllFinite(res);

    // 2,000 kVA at 11 kV: I = 2000 / (sqrt(3) × 11) = 104.9728 A -> 105.0 A; 1.25 × 104.97 = 131.2 A -> 150/1 CT, 630 A breaker.
    const g1 = res.rows[0];
    expect(g1.no).toBe('P1');
    expect(g1.name).toBe('Generator 1');
    expect(g1.ratedKva).toBe(2000);
    expect(g1.currentA).toBeCloseTo(104.97, 1); // 105.0 A
    expect(g1.breakerA).toBe(630);
    expect(g1.breakerKa).toBe(20); // respects panel withstandKa 20 kA
    expect(g1.ctPrimaryA).toBe(150);
    expect(g1.ctSecondaryA).toBe(1);
    expect(g1.cableMm2).toBe(95);
    expect(g1.cableMetal).toBe('cu');
    expect(g1.suggested.has('breakerA')).toBe(true);
    expect(g1.suggested.has('ctPrimaryA')).toBe(true);
    expect(g1.relays).toEqual(['25', '27/59', '81', '32R', '40', '46', '50/51', '51N']);
    expect(g1.syncCheck).toBe('auto-dead-or-step');
    expect(g1.status).toBe('ok'); // info (missing cableRatedA) never worsens status

    // Outgoing to MVS-1 section A: 1,700 kVA -> 89.2 A displayed, sized on whole switchboard 2,920 kVA (153.3 A -> 200/1 CT).
    const outA = res.rows.find((r) => r.cubicle.id === 'out:A')!;
    expect(outA.name).toBe('Feeder 1 to MV switchboard');
    expect(outA.demandKva).toBeCloseTo(1700, 4);
    expect(outA.currentA).toBeCloseTo(89.23, 1);
    expect(outA.ctPrimaryA).toBe(200);
    expect(outA.relays).toEqual(['25', '50/51', '50N/51N']);
    expect(outA.syncCheck).toBe('auto-in-step');

    // Bus section breaker: no current shown, sized on all 3 sets = 6,000 kVA = 314.9 A -> 400/1 CT, 630 A breaker, no cable.
    const busSec = res.rows.find((r) => r.cubicle.id === 'section')!;
    expect(busSec.name).toBe('Bus section breaker');
    expect(busSec.currentA).toBeUndefined();
    expect(busSec.breakerA).toBe(630);
    expect(busSec.ctPrimaryA).toBe(400);
    expect(busSec.cableMm2).toBeUndefined();
    expect(busSec.relays).toEqual(['25', '50/51', '50N/51N']);

    // Bus VT, spare: no breaker/CT/cable except spare's breaker.
    const vtA = res.rows.find((r) => r.cubicle.id === 'vt:A')!;
    expect(vtA.name).toBe('Bus VT A');
    expect(vtA.breakerA).toBeUndefined();
    expect(vtA.ctPrimaryA).toBeUndefined();
    expect(vtA.cableMm2).toBeUndefined();
    expect(vtA.relays).toEqual(['27/59', '81']);

    const spare = res.rows.find((r) => r.cubicle.id === 'spare:B')!;
    expect(spare.breakerA).toBe(630);
    expect(spare.breakerKa).toBe(20);
    expect(spare.ctPrimaryA).toBeUndefined();
    expect(spare.cableMm2).toBeUndefined();
    expect(spare.relays).toEqual([]);

    // Other outgoing (TX-AUX 100 kVA, demand 80 kVA): 4.2 A displayed, CT 50/1, no sync check ('50/51', '50N/51N').
    const aux = res.rows.find((r) => r.cubicle.id === 'out:aux')!;
    expect(aux.ratedKva).toBe(100);
    expect(aux.demandKva).toBe(80);
    expect(aux.currentA).toBeCloseTo(4.2, 1);
    expect(aux.ctPrimaryA).toBe(50);
    expect(aux.relays).toEqual(['50/51', '50N/51N']);
    expect(aux.syncCheck).toBe('none');

    // Totals: 6,000 kVA / 4,800 kW installed; 4,000 kVA / 3,200 kW firm; 3,000 kVA / 2,700 kW demand; 157.5 A.
    expect(res.totals.installedKva).toBe(6000);
    expect(res.totals.installedKw).toBe(4800);
    expect(res.totals.firmKva).toBe(4000);
    expect(res.totals.firmKw).toBe(3200);
    expect(res.totals.demandKva).toBeCloseTo(3000, 4);
    expect(res.totals.demandKw).toBeCloseTo(2700, 4);
    expect(res.totals.demandA).toBeCloseTo(157.46, 1);

    // Sections split 2 + 1: A = 4,000 kVA / 1,700 demand; B = 2,000 kVA / 1,300 demand.
    expect(res.sections[0].sets.map((s) => s.label)).toEqual(['G1', 'G2']);
    expect(res.sections[0].ratedKva).toBe(4000);
    expect(res.sections[0].demandKva).toBeCloseTo(1700, 4);
    expect(res.sections[1].sets.map((s) => s.label)).toEqual(['G3']);
    expect(res.sections[1].ratedKva).toBe(2000);
    expect(res.sections[1].demandKva).toBeCloseTo(1300, 4);

    // Load sharing: 1 set 168.75% bad; 2 sets 84.375% ok; 3 sets 56.25% ok.
    expect(res.sharing).toHaveLength(3);
    expect(res.sharing[0].loadingPct).toBeCloseTo(168.75, 2);
    expect(res.sharing[0].status).toBe('bad');
    expect(res.sharing[0].text).toBe('overloaded: shed load until another set is in');
    expect(res.sharing[1].loadingPct).toBeCloseTo(84.375, 2);
    expect(res.sharing[1].status).toBe('ok');
    expect(res.sharing[1].text).toBe('within limits');
    expect(res.sharing[2].loadingPct).toBeCloseTo(56.25, 2);
    expect(res.sharing[2].status).toBe('ok');

    // Bus section cases: closed 56.25% / 84.375% ok; A 47.81% / 95.63% ok; B 73.13% / undefined warn.
    expect(res.sectionCases.map((c) => c.bus)).toEqual(['A + B', 'A', 'B']);
    expect(res.sectionCases[0].loadingPct).toBeCloseTo(56.25, 2);
    expect(res.sectionCases[0].oneOutPct).toBeCloseTo(84.375, 2);
    expect(res.sectionCases[0].status).toBe('ok');
    expect(res.sectionCases[1].loadingPct).toBeCloseTo(47.8125, 2);
    expect(res.sectionCases[1].oneOutPct).toBeCloseTo(95.625, 2);
    expect(res.sectionCases[1].status).toBe('ok');
    expect(res.sectionCases[2].loadingPct).toBeCloseTo(73.125, 2);
    expect(res.sectionCases[2].oneOutPct).toBeUndefined();
    expect(res.sectionCases[2].status).toBe('warn');
    expect(res.sectionCases[2].text).toBe('no spare set: close the bus section if G3 stops');
    expect(res.normal).toBe('closed');
    expect(res.notes).toEqual([]);

    // Normally open bus section flags a warning note when section B is not ok alone.
    const openRes = syncPanel(p, { ...panel, busSectionOpen: true });
    expect(openRes.normal).toBe('open');
    expect(openRes.notes.length).toBe(1);
    expect(openRes.notes[0]).toContain('section B');
  });

  it('cable withstand: 95 mm² Cu holds 14.8 kA for 0.5 s (19.2 kA) and 70 mm² Cu (14.2 kA) does not', () => {
    const p = makeProject();
    const base = suggestCubicles(p, { gridSourceId: 'GRID-1', sections: 2 });
    // G1 has 95 mm² Cu; G2 has 70 mm² Cu.
    const cubicles = base.map((c) =>
      c.id === 'gen:DG-1#1' ? { ...c, cableMm2: 95, cableMetal: 'cu' as const }
        : c.id === 'gen:DG-1#2' ? { ...c, cableMm2: 70, cableMetal: 'cu' as const }
          : c
    );
    const res = syncPanel(p, { id: 'SYNC:GRID-1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', clearingS: 0.5, cubicles });

    // Bus fault = grid 13.1 kA + 3 sets through step-up (~1.7 kA) ≈ 14.8 kA, matching mvSwitchgearCases.
    const solverMax = Math.max(...mvSwitchgearCases(p, p.gridSources![0]).map((c) => c.ikMaxKa));
    expect(res.busFaultKa).toBeCloseTo(solverMax, 6);
    expect(res.busFaultKa!).toBeGreaterThan(14.5);
    expect(res.busFaultKa!).toBeLessThan(15.2);

    // 95 mm² Cu: 143 × 95 / (1000 × √0.5) = 19.212 kA -> 19.2 kA -> ok.
    const c95 = res.rows[0].checks.find((c) => c.label === 'Cable fault withstand')!;
    expect(c95.status).toBe('ok');
    expect(c95.text).toContain('19.2 kA');

    // 70 mm² Cu: 143 × 70 / (1000 × √0.5) = 14.156 kA -> 14.2 kA < 14.8 kA -> bad with both kA figures.
    const c70 = res.rows[1].checks.find((c) => c.label === 'Cable fault withstand')!;
    expect(c70.status).toBe('bad');
    expect(c70.text).toContain('14.2 kA');
    expect(c70.text).toContain(`${res.busFaultKa!.toFixed(1)} kA`);
    expect(res.rows[1].status).toBe('bad');
  });

  it('fault of two sets lies above one set and equals the mvBusCases solver; island operation ignores the grid', () => {
    const p = makeProject();
    const res = syncPanel(p, syncPanelsOf(p)[0]);
    const [caseAB, caseA, caseB] = res.sectionCases;

    expect(caseA.setsFaultKa).toBeDefined();
    expect(caseB.setsFaultKa).toBeDefined();
    expect(caseAB.setsFaultKa).toBeDefined();
    expect(caseA.setsFaultKa!).toBeGreaterThan(caseB.setsFaultKa!);
    expect(caseAB.setsFaultKa!).toBeGreaterThan(caseA.setsFaultKa!);

    // Compare 2-set case directly against mvBusCases with grid off and units = 2.
    const gridOff: GridSource = { ...p.gridSources![0], off: true, couplerOpen: false };
    const twoSetProj: Project = { ...p, gridSources: [gridOff], mvSources: [{ ...DG3, units: 2, stepUp: { ...DG3.stepUp!, kva: 4000 }, section: 'A' }] };
    const solverTwo = Math.max(...mvBusCases(twoSetProj, gridOff).map((c) => c.ikMaxKa));
    expect(caseA.setsFaultKa!).toBeCloseTo(solverTwo, 9);

    // Island operation uses the grid-off solver, well below the grid-parallel bus fault (~14.8 kA).
    const islandRes = syncPanel(p, { id: 'SYNC:GRID-1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', operation: 'island' });
    expect(islandRes.busFaultKa!).toBeCloseTo(caseAB.setsFaultKa!, 9);
    expect(islandRes.busFaultKa!).toBeLessThan(res.busFaultKa! - 10);
  });

  it('handles different-size sets, custom startOrder, minLoadPct and startNextPct thresholds', () => {
    // 2 × 2,000 kVA (0.8 PF = 1,600 kW, N+1) + 1 × 1,000 kVA (0.9 PF = 900 kW, minLoad 40 %).
    // Installed = 5,000 kVA / 4,100 kW; firm (largest set out) = 3,000 kVA / 2,500 kW.
    const p = makeProject({
      mvSources: [
        { id: 'DG-BIG', name: 'Big', kind: 'generator', kva: 2000, units: 2, nPlusOne: true, ratedPf: 0.8 },
        { id: 'DG-SM', name: 'Small', kind: 'generator', kva: 1000, units: 1, ratedPf: 0.9, minLoadPct: 40 }
      ],
      // Demand: MDB-A = 1,000 kW @ 1.0 PF (1,000 kVA), MDB-B = 1,350 kW @ 1.0 PF (1,350 kVA) -> total 2,350 kW / kVA.
      feeders: [
        feeder('F-A', 'MDB-A', 1000, 1),
        feeder('F-B', 'MDB-B', 1350, 1)
      ]
    });
    const panel: MvSyncPanel = {
      id: 'SYNC:GRID-1',
      name: 'MV-SYNC-1',
      gridSourceId: 'GRID-1',
      startNextPct: 90,
      startOrder: ['DG-SM#1', 'MISSING#9', 'DG-BIG#2'] // G3, then G2, then G1 follows; unknown key ignored
    };
    const res = syncPanel(p, panel);
    expect(res.totals.installedKva).toBe(5000);
    expect(res.totals.installedKw).toBe(4100);
    expect(res.totals.firmKva).toBe(3000);
    expect(res.totals.firmKw).toBe(2500);

    // 1 running [G3]: 2,350 / 900 = 261.1 % -> bad
    expect(res.sharing[0].sets.map((s) => s.label)).toEqual(['G3']);
    expect(res.sharing[0].status).toBe('bad');
    // 2 running [G3, G2]: cap 2,500 kW -> 2,350 / 2,500 = 94.0 % (> 90 % startNextPct) -> warn
    expect(res.sharing[1].sets.map((s) => s.label)).toEqual(['G3', 'G2']);
    expect(res.sharing[1].loadingPct).toBeCloseTo(94.0, 2);
    expect(res.sharing[1].status).toBe('warn');
    expect(res.sharing[1].text).toBe('above the start level: the next set starts');
    // 3 running [G3, G2, G1]: cap 4,100 kW -> 2,350 / 4,100 = 57.32 % -> ok
    expect(res.sharing[2].sets.map((s) => s.label)).toEqual(['G3', 'G2', 'G1']);
    expect(res.sharing[2].status).toBe('ok');

    // Light load (1,200 kW): 3 running -> 1,200 / 4,100 = 29.27 % < 40 % (highest minLoadPct) -> warn.
    const light = makeProject({
      mvSources: p.mvSources,
      feeders: [feeder('F-A', 'MDB-A', 600, 1), feeder('F-B', 'MDB-B', 600, 1)]
    });
    const lightRes = syncPanel(light, panel);
    expect(lightRes.sharing[2].status).toBe('warn');
    expect(lightRes.sharing[2].text).toBe('under the minimum load of 40 %');
  });

  it('checks breaker A, breaker kA, CT ratio, cableRatedA, missing fault level, duplicate set and removed source', () => {
    const p = makeProject();
    const cubicles = [
      // Breaker A too small (100 < 105 A), breaker kA too small (12 < 14.8 kA), CT < designA (100 < 105), cableRatedA < designA (80 < 105).
      { id: 'g1', type: 'generator' as const, section: 'A' as const, sourceId: 'DG-1', setNo: 1, breakerA: 100, breakerKa: 12, ctPrimaryA: 100, cableRatedA: 80 },
      // CT between designA (105) and 1.25×designA (131.2) -> warn (120 A); cableRatedA ok (200 A).
      { id: 'g2', type: 'generator' as const, section: 'A' as const, sourceId: 'DG-1', setNo: 2, ctPrimaryA: 120, cableRatedA: 200 },
      // Duplicate of set 2 -> bad on both g2 and g2dup.
      { id: 'g2dup', type: 'generator' as const, section: 'B' as const, sourceId: 'DG-1', setNo: 2 },
      // Source removed after writing down -> bad "set is not in Grid & generators".
      { id: 'gone', type: 'generator' as const, section: 'B' as const, sourceId: 'OLD-DG', setNo: 1 },
      // Outgoing with syncCheck 'none' drops relay '25'.
      { id: 'outA', type: 'outgoing' as const, section: 'A' as const, toSection: 'A' as const, syncCheck: 'none' as const }
    ];
    const res = syncPanel(p, { id: 'P1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', cubicles });

    const r1 = res.rows[0];
    expect(r1.checks.find((c) => c.label === 'Breaker rating')?.status).toBe('bad');
    expect(r1.checks.find((c) => c.label === 'Fault rating')?.status).toBe('bad');
    expect(r1.checks.find((c) => c.label === 'CT ratio')?.status).toBe('bad');
    expect(r1.checks.find((c) => c.label === 'Cable current rating')?.status).toBe('bad');
    expect(r1.status).toBe('bad');

    const r2 = res.rows[1];
    expect(r2.checks.find((c) => c.label === 'CT ratio')?.status).toBe('warn');
    expect(r2.checks.find((c) => c.label === 'Cable current rating')?.status).toBe('ok');
    expect(r2.checks.find((c) => c.label === 'Duplicate set')?.status).toBe('bad');
    expect(res.rows[2].checks.find((c) => c.label === 'Duplicate set')?.status).toBe('bad');

    const rGone = res.rows[3];
    expect(rGone.checks.find((c) => c.label === 'Generator set')).toEqual({
      label: 'Generator set',
      status: 'bad',
      text: 'set is not in Grid & generators'
    });
    expect(rGone.status).toBe('bad');

    expect(res.rows[4].relays).toEqual(['50/51', '50N/51N']);

    // No grid fault level -> info message, row status stays ok on a healthy cubicle.
    const noFault = makeProject({}, { faultKa: undefined, faultMva: undefined });
    const nfRes = syncPanel(noFault, syncPanelsOf(noFault)[0]);
    expect(nfRes.busFaultKa).toBeUndefined();
    expect(nfRes.withstandCheck).toEqual({
      label: 'Withstand',
      status: 'info',
      text: 'bus fault not known: enter the grid fault level'
    });
    expect(nfRes.rows[0].checks.find((c) => c.label === 'Fault rating')).toEqual({
      label: 'Fault rating',
      status: 'info',
      text: 'bus fault not known: enter the grid fault level'
    });
    expect(nfRes.rows[0].status).toBe('ok');
  });

  it('splits demand across two outgoing cubicles feeding the same switchboard section and counts it once in totals', () => {
    const p = makeProject();
    const cubicles = [
      { id: 'gen:DG-1#1', type: 'generator' as const, section: 'A' as const, sourceId: 'DG-1', setNo: 1 },
      { id: 'out:A1', type: 'outgoing' as const, section: 'A' as const, toSection: 'A' as const },
      { id: 'out:A2', type: 'outgoing' as const, section: 'A' as const, toSection: 'A' as const }
    ];
    const res = syncPanel(p, { id: 'P1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1', sections: 1, cubicles });
    // Section A demand is 1,700 kVA / 1,530 kW -> each cubicle shows 850 kVA; totals count 1,700 kVA once.
    expect(res.rows[1].demandKva).toBeCloseTo(850, 4);
    expect(res.rows[2].demandKva).toBeCloseTo(850, 4);
    expect(res.totals.demandKva).toBeCloseTo(1700, 4);
    expect(res.totals.demandKw).toBeCloseTo(1530, 4);
  });

  it('guards against all sets off, kv 0, no sets and no demand without NaN or Infinity', () => {
    // All sets off
    const allOff = makeProject({ mvSources: [{ ...DG3, off: true }] });
    const offRes = syncPanel(allOff, syncPanelsOf(allOff)[0]);
    assertAllFinite(offRes);
    expect(offRes.totals.installedKva).toBe(0);
    expect(offRes.totals.firmKva).toBe(0);
    expect(offRes.sharing).toEqual([]);
    expect(offRes.rows[0].checks.find((c) => c.label === 'Generator set')).toEqual({
      label: 'Generator set',
      status: 'info',
      text: 'out of service'
    });
    expect(offRes.sectionCases[1].status).toBe('bad');
    expect(offRes.sectionCases[1].text).toBe('no set on this section');

    // Grid kv = 0
    const kv0 = makeProject({}, { kv: 0 });
    const kv0Res = syncPanel(kv0, syncPanelsOf(kv0)[0]);
    assertAllFinite(kv0Res);
    expect(kv0Res.kv).toBeUndefined();
    expect(kv0Res.rows[0].currentA).toBeUndefined();
    expect(kv0Res.totals.demandA).toBeUndefined();

    // No demand
    const noLoad = makeProject({ feeders: [] });
    const noLoadRes = syncPanel(noLoad, syncPanelsOf(noLoad)[0]);
    assertAllFinite(noLoadRes);
    expect(noLoadRes.totals.demandKva).toBe(0);
    expect(noLoadRes.sharing[0].loadingPct).toBeUndefined();
    expect(noLoadRes.sharing[0].status).toBe('info');

    // No sets and missing grid
    const empty = makeProject({ mvSources: [], gridSources: [] });
    const emptyRes = syncPanel(empty, { id: 'X', name: 'Empty', gridSourceId: 'NO-GRID' });
    assertAllFinite(emptyRes);
    expect(emptyRes.totals.installedKva).toBe(0);
    expect(emptyRes.sharing).toEqual([]);
  });
});

describe('syncPanel, sections and running sets', () => {
  const panel: MvSyncPanel = { id: 'SYNC:GRID-1', name: 'MV-SYNC-1', gridSourceId: 'GRID-1' };

  it('a set brings its own step-up: two sets give twice the fault of one', () => {
    const res = syncPanel(makeProject(), panel);
    const [all, a, b] = res.sectionCases.map((c) => c.setsFaultKa!);
    expect(a / b).toBeCloseTo(2, 6);
    expect(all / b).toBeCloseTo(3, 6);
  });

  it('counts the grid in the bus fault before any board is on it', () => {
    // 250 MVA at 11 kV = 13.12 kA; three 2,000 kVA sets of 15 % through 2,000 kVA of 6 % each add about 1.7 kA.
    const p = makeProject({ boards: [], feeders: [], rmus: [], mvLoops: [] }, { faultKa: undefined, faultMva: 250 });
    const res = syncPanel(p, panel);
    expect(res.busFaultKa!).toBeGreaterThan(14.5);
    expect(res.busFaultKa!).toBeLessThan(15);
    expect(res.withstandKa).toBe(16);
    expect(syncPanel(p, { ...panel, operation: 'island' }).busFaultKa!).toBeLessThan(2);
  });

  it('counts every cubicle on section A when the panel has one section', () => {
    const p = makeProject();
    const res = syncPanel(p, { ...panel, sections: 1, cubicles: suggestCubicles(p, panel) });
    expect(res.sections).toHaveLength(1);
    expect(res.sections[0].ratedKva).toBe(6000);
    expect(res.sections[0].demandKva).toBeCloseTo(2920, 4);
  });

  it('loads a section by kVA when that is the higher', () => {
    // 1,000 kW at 0.5 pf = 2,000 kVA on G3's 1,600 kW / 2,000 kVA: 62.5 % of kW, 100 % of kVA.
    const p = makeProject();
    p.feeders = [feeder('F-B', 'MDB-B', 1000, 0.5)];
    expect(syncPanel(p, panel).sectionCases[2].loadingPct).toBeCloseTo(100, 4);
  });

  it('a lone set has no spare, with no word of a bus section, and unfed demand is noted', () => {
    const p = makeProject({ mvSources: [{ ...DG3, units: 1, nPlusOne: false }] });
    p.feeders = [feeder('F-A', 'MDB-A', 900)];
    const cubicles = suggestCubicles(p, panel).filter((c) => c.id !== 'out:B');
    expect(syncPanel(p, { ...panel, cubicles }).sectionCases[0].text).toBe('no spare set');
    const unfed = syncPanel(makeProject(), { ...panel, cubicles });
    expect(unfed.notes).toEqual(['No feeder to MV switchboard section B: its 1,220 kVA is not counted']);
  });
});
