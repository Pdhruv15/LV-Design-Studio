import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { newRiser } from './busbar';
import { buildBom } from './bom';
import { categoryOf } from '../model/boqMakes';
import type { Board, Feeder, Project } from '../types';

const fd = (id: string, boardId: string, o: Partial<Feeder> = {}): Feeder => ({
  id, boardId, name: id, loadKw: 10, demandFactor: 1, powerFactor: 0.9, lengthM: 20, cableCsaMm2: 25, cores: 4, breakerRatingA: 100, breakerIcuKa: 36, device: 'MCCB', ...o
});
const make = (boards: Board[], feeders: Feeder[], o: Partial<Project> = {}): Project => ({
  ...sampleProject, boards: [{ id: 'MDB', name: 'Main', kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 5, ratedCurrentA: 1600, instruments: false }, ...boards], feeders, busRisers: undefined, trays: undefined, building: undefined, earthingPlan: undefined, ...o
});
const sub = (id: string, o: Partial<Board> = {}): Board => ({ id, name: id, kind: 'DB', upstreamId: 'MDB', ...o });
const qty = (p: Project, start: string) => buildBom(p).filter((x) => x.key.startsWith(start)).reduce((s, x) => s + x.qty, 0);

describe('BOQ quantities agree with the diagram', () => {
  it('counts a riser’s floor breakers in the tap-off units only, and its feeding breaker once', () => {
    const boards = ['F1', 'F2', 'F3'].map((id) => sub(id)), feeders = boards.map((b) => fd(`INC-${b.id}`, 'MDB', { feedsBoardId: b.id, loadKw: 0 }));
    const loads = boards.map((b) => fd(`L-${b.id}`, b.id, { loadKw: 50, breakerRatingA: 80 }));
    const riser = { ...newRiser('R1', 'MDB'), floors: boards.map((b) => ({ id: b.id, name: b.id, boardId: b.id })) };
    const p = make(boards, [...feeders, ...loads], { busRisers: [riser] });
    expect(qty(p, 'mccb:100:')).toBe(0);
    expect(qty(p, 'busway-tap:')).toBe(3);
    const feeding = buildBom(p).filter((x) => x.where.includes('MDB') && /^(acb|mccb):/.test(x.key));
    expect(feeding.map((x) => x.qty)).toEqual([1]); // 150 kW: one breaker for the riser
    expect(qty({ ...p, busRisers: undefined }, 'mccb:100:')).toBe(3);
  });

  it('lists the incomer of every sub-board as the diagram draws it', () => {
    const p = make([sub('D1'), sub('S1', { kind: 'SMDB' }), sub('S2', { kind: 'SMDB', incomerDevice: 'NONE' }), sub('S3', { kind: 'SMDB', incomerDevice: 'MCCB' })],
      ['D1', 'S1', 'S2', 'S3'].map((b) => fd(`I-${b}`, 'MDB', { feedsBoardId: b })));
    expect(buildBom(p).filter((x) => x.key.startsWith('board-inc:')).map((x) => x.description).sort()).toEqual([
      'Board incomer 100 A TP+N, 36 kA, MCCB', 'Board incomer 100 A TP+N, non-automatic MCCB (no trip unit)', 'Board incomer 100 A TP+N, switch-disconnector (isolator)'
    ]);
    expect(categoryOf('board-inc:ISOL:100:TP+N')).toBe('isolator');
  });

  it('lists motor starters by type and size', () => {
    const p = make([], [fd('P1', 'MDB', { loadType: 'motor', loadKw: 15, starter: 'SD' }), fd('P2', 'MDB', { loadType: 'motor', loadKw: 15, starter: 'SD' }), fd('V1', 'MDB', { loadType: 'motor', loadKw: 30, starter: 'VFD' }),
      fd('N1', 'MDB', { loadType: 'motor', loadKw: 4, remarks: 'NO STARTER' }), fd('X', 'MDB')]);
    expect(buildBom(p).filter((x) => x.key.startsWith('starter:')).map((x) => [x.key, x.qty])).toEqual([['starter:SD:15', 2], ['starter:VFD:30', 1]]);
  });

  it('counts the chargers listed on an EV circuit, each at its own kW', () => {
    const p = make([], [fd('EV', 'MDB', { loadType: 'ev', loadKw: 74, loadItems: [{ name: 'Charger', pointType: 'spare1', quantity: 10, unitWatts: 7400 }] }), fd('EV2', 'MDB', { loadType: 'ev', loadKw: 22 })]);
    expect(buildBom(p).filter((x) => x.key.startsWith('ev-charger:')).map((x) => [x.key, x.qty]).sort()).toEqual([['ev-charger:22:3P', 1], ['ev-charger:7.4:3P', 10]]);
  });

  it('keeps single-phase and three-phase boards of the same rating apart', () => {
    const p = make([sub('A'), sub('B'), sub('C')], [fd('IA', 'MDB', { feedsBoardId: 'A', cores: 2 }), fd('IB', 'MDB', { feedsBoardId: 'B' }), fd('IC', 'MDB', { feedsBoardId: 'C' })]);
    const db = buildBom(p).filter((x) => x.key.startsWith('panel:DB'));
    expect(db.map((x) => x.qty).sort()).toEqual([1, 2]);
    expect(db.find((x) => x.qty === 1)!.description).toContain('single-phase');
  });

  it('does not bill the power factor relay beside a bank that has one', () => {
    const relay = { protection: { relays: [], apfc: true } };
    const cap = fd('PFC', 'MDB', { loadKw: 0, kvar: 100, capSteps: 4, cores: 3 });
    const p = make([], [cap]), withRelay = { ...p, boards: p.boards.map((b) => ({ ...b, ...relay })) };
    expect(qty(withRelay, 'pfr')).toBe(0);
    expect(qty({ ...withRelay, feeders: [{ ...cap, capSteps: undefined }] }, 'pfr')).toBe(1);
  });

  it('the earth conductor of a fire-rated cable is fire-rated', () => {
    const p = make([], [fd('FP', 'MDB', { cableType: 'FR BS 8491', loadType: 'fire-pump' }), fd('N', 'MDB', { cableType: 'XLPE/SWA/PVC' })]);
    const ecc = buildBom(p).filter((x) => x.key.startsWith('ecc'));
    expect(ecc.map((x) => x.key.split(':')[0]).sort()).toEqual(['ecc', 'ecc-fr']);
    expect(ecc.find((x) => x.key.startsWith('ecc-fr'))!.description).toMatch(/fire-rated/);
  });
});
