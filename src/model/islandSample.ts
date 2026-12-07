import type { Board, Feeder, Project } from '../types';
import { newProject } from '../types';
import { nextFreeSlot } from '../calc/loadSchedule';
import { familyRatingA } from '../calc/cableFamily';
import { REFERENCE_CABLE_TABLE, type CableSpec } from '../calc/cableTable';
import { SAMPLE_DATE } from './startSamples';

/** The island LV network (diesel generation) sample, docs/samples/island-lv-network: an LV network under an 11 / 0.4 kV
 * transformer with the data of a hand calculation (sample_project.json), entered in the app's own model. The chain above T1
 * is entered as boards: generator set G1 on board GEN, busduct W0, step-up transformer TU1, the 11 kV bus HV11, cable C1 and
 * T1 (in-line transformer feeders). Scenario A: one generator set; B: a second set G2 in parallel on GEN-2, reached from the
 * 11 kV bus through TU2 and its busduct. Written by islandSample.test.ts (WRITE_ISLAND_SAMPLE=1). */

export type IslandScenario = 'A' | 'B';

export const ISLAND_NOTE = 'Anonymised demonstration data. Equipment, lengths and loads are illustrative. Revision S01, 400 V, 50 Hz, TN-S. '
  + 'The chain G1 > W0 busduct > TU1 step-up > 11 kV bus > C1 > T1 is entered as boards and feeders; the breakers of W0, TU1, C1 and T1 are illustrative and not in the hand calculation.';

const LVB = 'LVB-01';
const board = (id: string, kind: Board['kind'], upstreamId: string | undefined, location: string, more: Partial<Board> = {}): Board =>
  ({ id, name: id, kind, ...(upstreamId ? { upstreamId } : {}), location, ...more });

/** An incomer: the cable and the breaker (Q) that feed a board from the board above (clearing time 0.01 s, the hand calculation's). */
const incomer = (id: string, q: string, from: string, to: string, csa: number, lengthM: number, inA: number, icuKa: number, icmKa: number, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId: from, name: `${id} to ${to} (${q})`, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM, cableCsaMm2: csa, cores: 4,
  breakerRatingA: inA, breakerIcuKa: icuKa, breakerIcmKa: icmKa, breakerType: 'MCCB', breakerImMultiple: 10, breakerClearingS: 0.01, feedsBoardId: to, ...more
});

/** A chain feeder of the generator and transformer path above LVB-01 (no load; the breaker data are illustrative). */
const chain = (id: string, name: string, from: string, to: string, lengthM: number, inA: number, icuKa: number, more: Partial<Feeder> = {}): Feeder => ({
  id, boardId: from, name, loadKw: 0, demandFactor: 1, powerFactor: 0.9, lengthM, cableCsaMm2: 240, cores: 4, breakerRatingA: inA, breakerIcuKa: icuKa, feedsBoardId: to, ...more
});
const BUSDUCT = { rMohmPerM: 0.008, xMohmPerM: 0.011, ratingA: 5000 };

export function islandSample(scenario: IslandScenario): Project {
  const base = newProject('x');
  const { pointTemplate: _t, ...rest } = base;
  let p: Project = {
    ...rest, id: 'sample-island-lv', createdAt: SAMPLE_DATE, updatedAt: SAMPLE_DATE,
    name: `Sample Project – Island LV Network (Diesel Generation)${scenario === 'B' ? ' – scenario B' : ''}`,
    voltageV: 400, frequencyHz: 50, cableDataByType: true, sensitivityMargin: 1.2, // the hand calculation's 1.2 × pickup
    panelDiversityInIb: true, // the hand calculation sizes C3 on MP-01's total × 0.9 diversity
    notes: ISLAND_NOTE,
    info: { mdDemandFactor: 1 }, // the sample has no diversity except MP-01 (0.9, on the board)
    boards: [
      board('GEN', 'MDB', undefined, 'Generator set G1 terminals', {
        voltageV: 400, supply: { fedFrom: 'Generator set G1', kind: 'generator', ratedKva: 3000, xdPct: 15, raPct: 1, xdTransientPct: 25, sustainedMultiple: 3 }
      }),
      board('TU1-LV', 'SMDB', 'GEN', 'TU1 LV terminals'),
      board('HV11', 'SMDB', 'TU1-LV', '11 kV bus (TU1 HV terminals)', { voltageV: 11000 }),
      board('T1-HV', 'SMDB', 'HV11', 'T1 HV terminals'),
      ...(scenario === 'B' ? [
        board('TU2-LV', 'SMDB', 'HV11', 'TU2 LV terminals', { voltageV: 400 }),
        board('GEN-2', 'SMDB', 'TU2-LV', 'Generator set G2 terminals', { standby: { kva: 3000, parallel: true, xdPct: 15, raPct: 1, xdTransientPct: 25 } })
      ] : []),
      board(LVB, 'MDB', 'T1-HV', 'Substation LV board (T1 LV terminals)', {
        voltageV: 400, ratedCurrentA: 1600,
        incomerDevice: 'ACB', incomerBreaker: { icuKa: 50, icmKa: 105, isdMultiple: 3, tsdS: 0.3, iiMultiple: 'off' } // Q1: electronic LSI
      }),
      board('DB-01', 'DB', LVB, 'LV distribution board / feeder pillar, 4-pole busbar'),
      board('MP-01', 'SMDB', 'DB-01', 'Main LV panel', { mdDemandFactor: 0.9 }),
      board('SDB-A', 'DB', 'MP-01', 'Sub-distribution board – Building A'),
      board('SDB-B', 'DB', 'MP-01', 'Sub-distribution board – outdoor HVAC unit'),
      board('SDB-C', 'DB', 'MP-01', 'Sub-distribution board – pump station'),
      board('SDB-D', 'DB', 'MP-01', 'Sub-distribution board – remote building (worst case)')
    ],
    feeders: [
      chain('W0', 'W0 busduct to TU1-LV', 'GEN', 'TU1-LV', 6, 5000, 65, { cores: 4, breakerType: 'ACB', busduct: BUSDUCT }),
      chain('TU1', 'TU1 step-up 0.4/11 kV to HV11', 'TU1-LV', 'HV11', 0, 5000, 65, {
        cores: 3, cableType: 'XLPE 1C FLAT', breakerType: 'ACB', inlineTx: { sourceKva: 3150, sourceImpedancePct: 6, sourcePkKw: 28, vectorGroup: 'Dyn11', sourcePrimaryKv: 0.4 }
      }),
      chain('C1', 'C1 11 kV cable to T1-HV', 'HV11', 'T1-HV', 6, 630, 25, { cores: 3, cableType: 'XLPE 1C FLAT' }),
      chain('T1', 'T1 transformer 11/0.4 kV to LVB-01', 'T1-HV', LVB, 0, 630, 25, {
        cores: 4, inlineTx: { sourceKva: 1000, sourceImpedancePct: 6, sourcePkKw: 11, vectorGroup: 'Dyn11', sourcePrimaryKv: 11 }
      }),
      ...(scenario === 'B' ? [
        chain('TU2', 'TU2 step-up 0.4/11 kV to HV11', 'HV11', 'TU2-LV', 0, 630, 25, {
          cores: 4, inlineTx: { sourceKva: 3150, sourceImpedancePct: 6, sourcePkKw: 28, vectorGroup: 'Dyn11', sourcePrimaryKv: 11 }
        }),
        chain('W0B', 'W0B busduct to GEN-2', 'TU2-LV', 'GEN-2', 6, 5000, 65, { cores: 4, breakerType: 'ACB', busduct: BUSDUCT })
      ] : []),
      incomer('C2', 'Q2', LVB, 'DB-01', 240, 37, 250, 36, 75.6, { cableType: 'XLPE 1C' }),
      incomer('C3', 'Q3', 'DB-01', 'MP-01', 150, 16, 200, 25, 52.5),
      incomer('C4A', 'Q4A', 'MP-01', 'SDB-A', 10, 17, 50, 20, 40),
      incomer('C4B', 'Q4B', 'MP-01', 'SDB-B', 10, 9.5, 32, 20, 40),
      incomer('C4C', 'Q4C', 'MP-01', 'SDB-C', 10, 5.5, 40, 20, 40),
      incomer('C4D', 'Q4D', 'MP-01', 'SDB-D', 10, 26, 50, 20, 40)
    ]
  };
  // Loads: one balanced 3-phase circuit per SDB (short cable: the load circuits take no part in the fault results), and the final circuit OUT-A1.
  const circuit = (boardId: string, id: string, name: string, kw: number, pf: number, breakerA: number, more: Partial<Feeder> = {}): void => {
    const three = !more.phase;
    const slot = nextFreeSlot(p, boardId, three ? 'RYB' : more.phase);
    const f: Feeder = {
      id, boardId, name, loadKw: kw, demandFactor: 1, powerFactor: pf, lengthM: 10, cableCsaMm2: 16, cores: 4, breakerRatingA: breakerA, breakerIcuKa: 10,
      loadType: 'general', phase: slot.phase, way: slot.way, ...more
    };
    p = { ...p, feeders: [...p.feeders, f] };
  };
  circuit('SDB-A', 'SDB-A-RYB1', 'SDB-A other circuits', 25.3, 0.9, 63);
  circuit('SDB-A', 'C5', 'OUT-A1 (C5, Q5)', 3.2, 0.95, 20, {
    phase: 'R', cores: 2, cableCsaMm2: 2.5, lengthM: 26, breakerType: 'B', breakerClearingS: 0.01, breakerI2tA2s: 25000, rcdMa: 30, circuitPurpose: 'sockets', loadType: 'sockets'
  });
  circuit('SDB-B', 'SDB-B-RYB1', 'SDB-B load', 17.5, 0.85, 32);
  circuit('SDB-C', 'SDB-C-RYB1', 'SDB-C load', 21, 0.85, 40);
  circuit('SDB-D', 'SDB-D-RYB1', 'SDB-D load', 27.5, 0.9, 50);

  p = {
    ...p,
    faultPoints: [
      { id: 'F0', boardId: 'GEN' }, { id: 'F0A', boardId: 'HV11' }, { id: 'F1', boardId: LVB }, { id: 'F2', boardId: 'DB-01' }, { id: 'F3', boardId: 'MP-01' },
      { id: 'F4A', boardId: 'SDB-A' }, { id: 'F4B', boardId: 'SDB-B' }, { id: 'F4C', boardId: 'SDB-C' }, { id: 'F4D', boardId: 'SDB-D' },
      { id: 'F5', feederId: 'C5' }
    ]
  };
  const tag = `sample-island-${scenario.toLowerCase()}`;
  const uid = new Map<string, string>();
  const stable = (old: string, kind: string): string => { const k = `${kind}:${old}`; if (!uid.has(k)) uid.set(k, `${tag}-${kind}-${uid.size + 1}`); return uid.get(k)!; };
  return {
    ...p, id: tag,
    boards: p.boards.map((b) => ({ ...b, uid: stable(b.id, 'board') })),
    feeders: p.feeders.map((f) => ({ ...f, uid: stable(f.id, 'circuit') }))
  };
}

/** The Cables.xlsx of the sample: the reference table with the rows of 150, 10 and 2.5 mm² changed to the R20 and X of the hand
 * calculation (reference ratings kept), plus the single-core 240 mm² rows of C2 (trefoil) and C1 (flat, the 11 kV link).
 * Current ratings of the family rows are the app's built-in values. */
export function islandCableRows(): CableSpec[] {
  const given: Record<number, { r: number; x: number }> = { 150: { r: 0.124, x: 0.08 }, 10: { r: 1.83, x: 0.09 }, 2.5: { r: 7.41, x: 0.1 } };
  const own = REFERENCE_CABLE_TABLE.map((c) => (given[c.csaMm2] ? { ...c, rOhmPerKm20C: given[c.csaMm2].r, xOhmPerKm: given[c.csaMm2].x } : { ...c }));
  const trefoil = { conductor: 'cu', insulation: 'xlpe', form: 'trefoil' } as const;
  const flat = { conductor: 'cu', insulation: 'xlpe', form: 'flat' } as const;
  const ref240 = REFERENCE_CABLE_TABLE.find((c) => c.csaMm2 === 240)!.ampacityA;
  return [
    ...own,
    { csaMm2: 240, rOhmPerKm20C: 0.0754, xOhmPerKm: 0.08, ampacityA: familyRatingA(trefoil, 240) ?? ref240, family: trefoil },
    { csaMm2: 240, rOhmPerKm20C: 0.0754, xOhmPerKm: 0.1, ampacityA: familyRatingA(flat, 240) ?? ref240, family: flat }
  ];
}
