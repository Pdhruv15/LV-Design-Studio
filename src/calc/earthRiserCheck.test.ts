import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Board, Feeder, Project } from '../types';
import { earthRiserLayout, setRisers } from '../model/earthRiser';
import { newRiser, type BusRiser } from './busbar';
import { earthRiserChecks, kSeparateCpc, parseEarthCable, table542Mm2, withEarthCableSize } from './earthRiserCheck';

/** 3-level building (G, L1, L2): MDB-1 on G feeding SMDB-G (2×150 mm²), SMDB-L1 (70 mm²) and SMDB-L2 (95 mm²). */
function threeLevelProject(overrides?: {
  riserTape?: string;
  lvRoomCable?: string;
  l1Feeder?: Partial<Feeder>;
}): Project {
  const buildingId = 'BLD-1';
  const levels = [
    { id: 'G', name: 'Ground floor', kind: 'ground' as const, heightM: 4.5 },
    { id: 'T', name: 'Typical floors', kind: 'typical' as const, heightM: 3.6, count: 2 }
  ];
  const mdb: Board = {
    ...sampleProject.boards.find((b) => b.id === 'MDB-1')!,
    level: { building: buildingId, level: 'G' }
  };
  const boards: Board[] = [
    mdb,
    { id: 'SMDB-G', name: 'Ground SMDB', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 630, level: { building: buildingId, level: 'G' } },
    { id: 'SMDB-L1', name: 'Level 1 SMDB', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 250, level: { building: buildingId, level: 'T' } },
    { id: 'SMDB-L2', name: 'Level 2 SMDB', kind: 'SMDB', upstreamId: 'MDB-1', ratedCurrentA: 250, level: { building: buildingId, level: 'T', index: 1 } }
  ];
  const feeders: Feeder[] = [
    {
      id: 'F-SMDB-G', boardId: 'MDB-1', feedsBoardId: 'SMDB-G', name: 'To SMDB-G',
      loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 40, cableCsaMm2: 150, parallel: 2,
      cores: 4, breakerRatingA: 500, breakerIcuKa: 36, breakerType: 'MCCB'
    },
    {
      id: 'F-SMDB-L1', boardId: 'MDB-1', feedsBoardId: 'SMDB-L1', name: 'To SMDB-L1',
      loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 50, cableCsaMm2: 70,
      cores: 4, breakerRatingA: 160, breakerIcuKa: 36, breakerType: 'MCCB',
      ...overrides?.l1Feeder
    },
    {
      id: 'F-SMDB-L2', boardId: 'MDB-1', feedsBoardId: 'SMDB-L2', name: 'To SMDB-L2',
      loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM: 60, cableCsaMm2: 95,
      cores: 4, breakerRatingA: 200, breakerIcuKa: 36, breakerType: 'MCCB'
    }
  ];
  return {
    ...sampleProject,
    building: { buildings: [{ id: buildingId, name: 'Main Tower', levels }], rooms: [] },
    boards,
    feeders,
    earthingPlan: {
      ...(overrides?.riserTape !== undefined ? { riserTape: overrides.riserTape } : {}),
      ...(overrides?.lvRoomCable !== undefined ? { lvRoomCable: overrides.lvRoomCable } : {})
    }
  };
}

describe('earthRiserCheck helpers', () => {
  it('computes IEC 60364-5-54 Annex A k for separate copper CPC to 1 dp', () => {
    expect(kSeparateCpc('pvc', 95, 30)).toBeCloseTo(142.9, 1);
    expect(kSeparateCpc('pvc', 95, 45)).toBeCloseTo(132.7, 1);
    expect(kSeparateCpc('thermoset', 95, 45)).toBeCloseTo(167.6, 1);
    expect(kSeparateCpc('pvc', 400, 30)).toBeCloseTo(133.3, 1);
  });

  it('parses cable size and insulation from typed cable text', () => {
    expect(parseEarthCable('1C 95 mm² G/Y PVC earth cable')).toEqual({ mm2: 95, insulation: 'pvc' });
    expect(parseEarthCable('1C 150mm2 XLPE')).toEqual({ mm2: 150, insulation: 'thermoset' });
    expect(parseEarthCable('1C 70 mm² LSZH G/Y')).toEqual({ mm2: 70, insulation: 'pvc' });
    expect(parseEarthCable('1C 70 mm² XLPE/LSZH')).toEqual({ mm2: 70, insulation: 'thermoset' });
    expect(parseEarthCable('earth cable')).toEqual({ mm2: undefined, insulation: 'pvc' });
  });

  it('replaces or prefixes cable size in earth cable text', () => {
    expect(withEarthCableSize('1C 95 mm² G/Y PVC earth cable', 120)).toBe('1C 120 mm² G/Y PVC earth cable');
    expect(withEarthCableSize('1C 150mm2 XLPE', 95)).toBe('1C 95 mm2 XLPE');
    expect(withEarthCableSize('G/Y PVC earth cable', 50)).toBe('1C 50 mm² G/Y PVC earth cable');
  });

  it('computes Table 54.2 CPC area including parallel incomers above 600 mm²', () => {
    expect(table542Mm2(10)).toBe(10);
    expect(table542Mm2(25)).toBe(16);
    expect(table542Mm2(95)).toBe(50);
    expect(table542Mm2(240)).toBe(120);
    expect(table542Mm2(600)).toBe(300);
    expect(table542Mm2(720)).toBe(400);
    expect(table542Mm2(1200)).toBe(630);
  });
});

describe('earthRiserChecks', () => {
  it('checks riser cable against upper floors only and LV room cable against all floors', () => {
    const p = threeLevelProject();
    const layout = earthRiserLayout(p, 'BLD-1');
    const checks = earthRiserChecks(p, layout);
    const riser = checks.find((c) => c.conductor === 'riser')!;
    const lvRoom = checks.find((c) => c.conductor === 'lvRoom')!;

    expect(riser.status).toBe('ok');
    expect(riser.governing).toBe('SMDB-L2');
    expect(riser.basis).toBe('table');
    expect(riser.requiredMm2).toBe(50);
    expect(riser.fittedMm2).toBe(95);
    expect(riser.k).toBeCloseTo(132.7, 1);
    expect(riser.message).toContain('Riser cable EL-A: 95 mm² ≥ 50 mm² needed (SMDB-L2, table, k 132.7)');

    expect(lvRoom.status).toBe('ok');
    expect(lvRoom.governing).toBe('SMDB-G');
    expect(lvRoom.basis).toBe('table');
    expect(lvRoom.requiredMm2).toBe(150);
    expect(lvRoom.fittedMm2).toBe(150);
  });

  it('flags an undersized riser cable with bad status and suggested standard size', () => {
    const p = threeLevelProject({ riserTape: '1C 16 mm² G/Y PVC earth cable' });
    const checks = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1'));
    const riser = checks.find((c) => c.conductor === 'riser')!;

    expect(riser.status).toBe('bad');
    expect(riser.fittedMm2).toBe(16);
    expect(riser.requiredMm2).toBe(50);
    expect(riser.suggestMm2).toBe(50);
    expect(riser.message).toContain('16 mm² < 50 mm² needed');
    expect(riser.message).toContain('— use 50 mm²');
  });

  it('switches to adiabatic basis when fault energy exceeds Table 54.2', () => {
    // Short high-fault feeder with slow clearing time (0.5 s) so adiabatic > Table 54.2 (50 mm² for SMDB-L2).
    const p = threeLevelProject({
      l1Feeder: { lengthM: 2, cableCsaMm2: 35, breakerRatingA: 160, breakerClearingS: 0.5 }
    });
    const checks = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1'));
    const riser = checks.find((c) => c.conductor === 'riser')!;

    expect(riser.governing).toBe('SMDB-L1');
    expect(riser.basis).toBe('adiabatic');
    expect(riser.requiredMm2).toBeGreaterThan(50);
    expect(riser.message).toContain('(SMDB-L1, adiabatic, k 132.7)');
  });

  it('warns on unreadable cable text and returns layout warnings as conductor layout', () => {
    const base = threeLevelProject({ riserTape: 'G/Y PVC earth cable' });
    const p: Project = {
      ...base,
      boards: [...base.boards, { id: 'DB-X', name: 'No level', kind: 'DB', upstreamId: 'SMDB-G' }]
    };
    const checks = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1'));
    const riser = checks.find((c) => c.conductor === 'riser')!;
    const layoutWarn = checks.find((c) => c.conductor === 'layout')!;

    expect(riser.status).toBe('warn');
    expect(riser.fittedMm2).toBeUndefined();
    expect(layoutWarn.status).toBe('warn');
    expect(layoutWarn.message).toContain('DB-X');
  });

  it('evaluates each riser lane using only boards earthed to that riser', () => {
    const base = threeLevelProject({ riserTape: '1C 35 mm² G/Y PVC earth cable' });
    const withTwo = setRisers(base, 'BLD-1', [
      { id: 'er-1', buildingId: 'BLD-1', name: 'EL-A' },
      { id: 'er-2', buildingId: 'BLD-1', name: 'EL-B' }
    ]);
    const p: Project = {
      ...withTwo,
      boards: withTwo.boards.map((b) => (b.id === 'SMDB-L2' ? { ...b, earthRiser: 'er-2' } : b))
    };
    const checks = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1'));
    const riserA = checks.find((c) => c.riserId === 'er-1' && c.conductor === 'riser')!;
    const riserB = checks.find((c) => c.riserId === 'er-2' && c.conductor === 'riser')!;

    expect(riserA.governing).toBe('SMDB-L1');
    expect(riserA.requiredMm2).toBe(35);
    expect(riserA.status).toBe('ok');

    expect(riserB.governing).toBe('SMDB-L2');
    expect(riserB.requiredMm2).toBe(50);
    expect(riserB.status).toBe('bad');
  });

  it('gives no riser cable row when every panel is on the LV room floor', () => {
    const p0 = threeLevelProject();
    const p = { ...p0, boards: p0.boards.map((b) => (b.id === 'SMDB-L1' || b.id === 'SMDB-L2' ? { ...b, level: { ...b.level!, level: 'G', index: undefined } } : b)) };
    const checks = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1'));
    expect(checks.some((c) => c.conductor === 'riser')).toBe(false);
    expect(checks.find((c) => c.conductor === 'lvRoom')?.status).toBe('ok');
  });

  it('skips conductor checks when a building has no placed panels', () => {
    const p: Project = {
      ...sampleProject,
      building: { buildings: [{ id: 'EMPTY', name: 'Empty', levels: [{ id: 'G', name: 'G', kind: 'ground', heightM: 4 }] }], rooms: [] }
    };
    expect(earthRiserChecks(p, earthRiserLayout(p, 'EMPTY'))).toEqual([]);
  });

  describe('panels on a busbar riser tap-off', () => {
    const onBusway = (boardIds: string[], extra?: Partial<BusRiser>): Project => {
      const p = threeLevelProject();
      const riser: BusRiser = {
        ...newRiser('B1', 'MDB-1'),
        floors: boardIds.map((id, i) => ({ id: `F${i + 1}`, name: id, kw: 60, pf: 0.9, boardId: id })),
        ...extra
      };
      return { ...p, busRisers: [riser] };
    };

    it('leaves out a panel whose busway has an integral PE', () => {
      const p = onBusway(['SMDB-L2']);
      const riser = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1')).find((c) => c.conductor === 'riser')!;
      expect(riser.status).toBe('ok');
      expect(riser.governing).toBe('SMDB-L1');
      expect(riser.requiredMm2).toBe(35);
      expect(riser.buswayPanels).toBe(1);
      expect(riser.message).toContain('1 on a busway with an integral PE left out');
    });

    it('is ok without a size when every panel is on a busway with an integral PE', () => {
      const p = onBusway(['SMDB-L1', 'SMDB-L2']);
      const riser = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1')).find((c) => c.conductor === 'riser')!;
      expect(riser.status).toBe('ok');
      expect(riser.requiredMm2).toBe(0);
      expect(riser.buswayPanels).toBe(2);
      expect(riser.message).toContain('every panel is on a busway with an integral PE');
    });

    it('sizes panels on a busway with no integral PE by the adiabatic only', () => {
      const p = onBusway(['SMDB-L1', 'SMDB-L2'], { noIntegralPe: true });
      const riser = earthRiserChecks(p, earthRiserLayout(p, 'BLD-1')).find((c) => c.conductor === 'riser')!;
      expect(riser.buswayPanels).toBeUndefined();
      expect(riser.basis).toBe('adiabatic');
      expect(riser.requiredMm2).toBeGreaterThan(0);
      expect(riser.requiredMm2).toBeLessThan(50); // below Table 54.2 on the 95 mm² tap-off cable
    });
  });
});
