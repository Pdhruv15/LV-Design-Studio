import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { txSchedule } from '../docs/mvSchedules';
import type { Board, Feeder, Project } from '../types';
import { equipmentFields } from './specEquipment';
import { specFields } from './specDoc';
import { linkSuggestions } from './specLink';

const base: Project = { name: 'P', voltageV: 415, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, boards: [], feeders: [], updatedAt: '2026-12-25' };
const mdb = (id: string, more: Partial<Board> = {}): Board => ({ id, name: id, kind: 'LV-MDB', ...more });
const feeder = (id: string, more: Partial<Feeder> = {}): Feeder => ({ id, boardId: 'MDB-1', name: id, loadKw: 10, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 36, ...more });
const values = (p: Partial<Project>) => new Map(equipmentFields({ ...base, ...p }).map((f) => [f.key, f.value]));
const pick = (p: Partial<Project>, ...keys: string[]) => { const v = values(p); return keys.map((k) => v.get(k)); };

describe('specification fields on the equipment', () => {
  it('an empty project has its own settings and no equipment value', () => {
    const set = equipmentFields(base).filter((f) => f.value !== undefined).map((f) => [f.key, f.value]);
    expect(set).toEqual([['project.ambient', '40 °C'], ['project.vdLimit', '4 %']]);
  });

  it('project information, buried cable data and the standards entered', () => {
    expect(pick({ info: { projectNo: 'P-10', plotNo: ' ', area: 'Marina', builtUpAreaM2: 12500, plannedCompletion: 'Q4 2027' }, groundTempC: 30, standards: ['Standard A', ' ', 'Standard B'] },
      'project.number', 'project.plot', 'project.area', 'project.builtUp', 'project.completion', 'project.ground', 'project.soil', 'project.standards'))
      .toEqual(['P-10', undefined, 'Marina', '12,500 m²', 'Q4 2027', '30 °C', undefined, 'Standard A, Standard B']);
  });

  it('transformers: counted by rating, largest first, with the vector group the schedule prints', () => {
    const p = { boards: [mdb('MDB-1', { sourceKva: 1000, sourceImpedancePct: 5 }), mdb('MDB-2', { sourceKva: 1500, sourceImpedancePct: 6 }), mdb('MDB-3', { sourceKva: 1500, sourceImpedancePct: 6 })] };
    expect(pick(p, 'tx.count', 'tx.ratings', 'tx.total', 'tx.ratio', 'tx.impedance', 'tx.vector', 'mv.voltage')).toEqual(['3', '2 × 1,500 kVA, 1 × 1,000 kVA', '4,000 kVA', '11 / 0.415 kV', '5 %, 6 %', 'Dyn11', '11 kV']);
    const row = txSchedule({ ...base, ...p })!.rows[0];
    expect([row[3], row[4]]).toEqual(pick(p, 'tx.vector', 'tx.ratio'));
    expect(pick({ boards: [mdb('MDB-1', { sourceKva: 1000 })] }, 'tx.count', 'tx.ratings')).toEqual(['1', '1,000 kVA']);
  });

  it('one item without the value leaves the field without one, never a list that looks complete', () => {
    expect(pick({ boards: [mdb('MDB-1', { sourceKva: 1000, sourceImpedancePct: 5 }), mdb('MDB-2', { sourceKva: 1000 })] }, 'tx.ratings', 'tx.impedance')).toEqual(['2 × 1,000 kVA', undefined]);
  });

  it('a transformer in line on a feeder is counted too', () => {
    const p = { boards: [mdb('MDB-1', { sourceKva: 1000 }), mdb('MDB-2', { upstreamId: 'MDB-1', voltageV: 400 })], feeders: [feeder('F1', { feedsBoardId: 'MDB-2', inlineTx: { sourceKva: 250, sourcePrimaryKv: 0.415 } })] };
    expect(pick(p, 'tx.count', 'tx.ratings', 'tx.ratio')).toEqual(['2', '1 × 1,000 kVA, 1 × 250 kVA', '11 / 0.415 kV, 0.415 / 0.400 kV']);
  });

  it('MV source and RMU', () => {
    const p = {
      boards: [mdb('MDB-1', { sourceKva: 1000, rmu: 'RMU-1' })], gridSources: [{ id: 'G1', name: 'Grid', kv: 22, faultKa: 25, mvSwbKa: 25, mvSwbS: 3, mvNeutral: 'resistance' as const }],
      rmus: [{ name: 'RMU-1', config: 'RRT', ratedKv: 24, ratedA: 630, ikKa: 21, ikDurationS: 3 as const, tOff: 'vcb' as const }]
    };
    expect(pick(p, 'mv.voltage', 'mv.fault', 'mv.withstand', 'mv.neutral')).toEqual(['22 kV', '25 kA', '25 kA for 3 s', 'earthed through a resistance']);
    expect(pick(p, 'rmu.count', 'rmu.type', 'rmu.rating', 'rmu.withstand', 'rmu.teeOff')).toEqual(['1', 'RRT', '24 kV 630 A', '21 kA for 3 s', 'circuit breaker with relay']);
  });

  it('standby, supply and MV generators are kept apart; an ATS reads as it is drawn', () => {
    const p = {
      boards: [mdb('MDB-1', { supply: { kind: 'generator', ratedKva: 800 } }), mdb('EMDB', { kind: 'EMDB', upstreamId: 'MDB-1', ratedCurrentA: 400, standby: { kva: 250 } })],
      mvSources: [{ id: 'M1', name: 'Sets', kind: 'generator' as const, kva: 2000, units: 3 }, { id: 'M2', name: 'PV', kind: 'pv' as const, kva: 500 }]
    };
    expect(pick(p, 'gen.count', 'gen.ratings', 'gen.supply', 'gen.mv')).toEqual(['1', '250 kVA', '800 kVA', '3 × 2,000 kVA']);
    expect(pick(p, 'gen.changeover', 'gen.ats', 'gen.transition', 'gen.category')).toEqual(['automatic transfer switch (ATS)', '400 A', 'open transition', 'AC-33B']);
    const locked = { boards: [mdb('MDB-1', { ratedCurrentA: 800, standby: { kva: 500, changeover: 'ACB' as const } })] };
    expect(pick(locked, 'gen.changeover', 'gen.ats', 'gen.transition', 'main.incomer')).toEqual(['interlocked mains and generator breakers', undefined, undefined, 'ACB']);
  });

  it('main switchboard: device, breaking capacity, surge protection, CT and couplers', () => {
    const main = mdb('MDB-1', { incomerDevice: 'ACB', incomerBreaker: { icuKa: 65 }, spd: 'T1+2', protection: { ctRatio: '1600/5A' } });
    expect(pick({ boards: [main, mdb('MDB-2')], ties: [{ id: 'T1', a: 'MDB-1', b: 'MDB-2', ratingA: 1600 }] }, 'main.incomer', 'main.icu', 'main.spd', 'main.ct', 'main.couplers')).toEqual(['ACB', '65 kA', 'Type 1+2', '1600/5A', '1,600 A']);
    expect(pick({ boards: [mdb('MDB-1', { supply: { device: 'MCCB' } })] }, 'main.incomer')).toEqual(['MCCB']);
  });

  it('a UPS board with a rating is one UPS, also when a sized system stands on it', () => {
    const system = { id: 'U1', name: 'UPS', boardId: 'UPS-1', loads: [], growthPct: 0, maxLoadingPct: 80, outputPf: 1, inverterEff: 0.95, autonomyMin: 10, chem: 'vrla', dcVoltage: 384, blockV: 12, ageing: 1.25, tempFactor: 1, designMargin: 1.1 } as unknown as NonNullable<Project['upsSystems']>[number];
    const boards = [mdb('MDB-1'), mdb('UPS-1', { kind: 'UPS', upstreamId: 'MDB-1', upsKva: 60 })];
    expect(pick({ boards }, 'ups.count', 'ups.ratings')).toEqual(['1', '60 kVA']);
    expect(pick({ boards, upsSystems: [system] }, 'ups.count', 'ups.ratings')).toEqual(['1', '60 kVA']);
  });

  it('capacitor banks, cable types, trays and earthing', () => {
    const p = {
      boards: [mdb('MDB-1', { sourceKva: 1000 })],
      feeders: [feeder('C1', { loadType: 'capacitor', kvar: 300, capSteps: 6, detunedPct: 7 }), feeder('C2', { loadType: 'capacitor', kvar: 100, capSteps: 6, detunedPct: 7 }), feeder('FP', { loadType: 'fire-pump' })],
      earthingPlan: { txPeMm2: 240 }
    };
    expect(pick(p, 'pfc.total', 'pfc.steps', 'pfc.detuning')).toEqual(['400 kvar', '6 steps', '7 %']);
    expect(pick(p, 'cable.types')).toEqual(['Cu/XLPE/SWA/PVC, fire-rated BS 8491']);
    expect(pick(p, 'earthing.electrode', 'earthing.txPe', 'earthing.genPe', 'earthing.riser')).toEqual(['3 m', '1C 240 mm²', undefined, '1C 95 mm² G/Y PVC earth cable']);
    expect(pick({ ...p, earthingPlan: undefined }, 'earthing.electrode', 'earthing.txPe', 'earthing.riser')).toEqual([undefined, undefined, undefined]);
    const settings = { trayType: 'Cable ladder', sparePct: 25 } as NonNullable<Project['trays']>['settings'];
    expect(pick({ trays: { routes: [], settings } }, 'tray.type', 'tray.spare', 'tray.support')).toEqual(['Cable ladder', '25 %', '1.5 m']);
  });

  it('the keys of before stay as they were, and none is used twice', () => {
    const keys = specFields(sampleProject).map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ['main.rated', 'main.transformer', 'boards.count', 'earthing.system', 'earthing.conductor', 'lightning.class']) expect(keys).toContain(k);
  });

  it('a percentage, length or time typed in a clause is not offered as a project value', () => {
    const p: Project = { ...base, boards: [mdb('MDB-1', { sourceKva: 1000 })], earthingPlan: {} };
    const doc = { title: 'T', sections: [{ id: 'S1', title: 'S', included: true, clauses: [{ id: 'C1', kind: 'clause' as const, text: 'Retain 4 % and keep 3 m clear; vector group Dyn11.' }] }] };
    expect(linkSuggestions(doc, specFields(p, doc)).map((x) => x.key)).toEqual(['tx.vector']);
  });
});
