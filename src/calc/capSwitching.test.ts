import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import type { Feeder, Project } from '../types';
import { switchedKvar, switchedOnBoard } from './capSwitching';
import { boardTotals } from './summary';
import { boardPhasePQ } from './loadSchedule';
import { incomerBasis } from './electrical';
import { capacitorFeeder } from './pfc';
import { calcPfc, PFC_CALC_DEFAULT } from './pfcCalc';

const load = (id: string, kw: number, pf: number, board = 'DB'): Feeder => ({ id, boardId: board, name: id, loadKw: kw, demandFactor: 1, powerFactor: pf, lengthM: 10, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 25 });
const cap = (id: string, kvar: number, capSteps?: number, board = 'DB'): Feeder => ({ ...load(id, 0, 1, board), kvar, loadType: 'capacitor', ...(capSteps ? { capSteps } : {}) });
const project = (feeders: Feeder[]): Project => ({
  ...sampleProject, voltageV: 400, studySettings: { ...sampleProject.studySettings, pfTarget: 0.95 },
  boards: [{ id: 'MDB', name: 'MDB', sourceKva: 1000 }, { id: 'DB', name: 'DB', upstreamId: 'MDB' }],
  feeders: [{ ...load('INC', 0, 1, 'MDB'), feedsBoardId: 'DB' }, ...feeders], ties: undefined, trays: undefined
} as Project);

describe('capacitor banks on the SLD switch by steps (automatic) or stay on (fixed)', () => {
  it('switchedKvar: fewest steps to the target without leading, else the most non-leading', () => {
    expect(switchedKvar(100, 75, 100, 4, 0.95)).toBe(50); // 2 × 25 → Q 25, PF 0.970
    expect(switchedKvar(10, 7.5, 25, 1, 0.95)).toBe(0); // the only step would go leading
    expect(switchedKvar(10, 7.5, 10, 4, 1)).toBe(7.5); // 3 × 2.5 → Q 0
  });

  it('an automatic bank bigger than the load never makes the board leading', () => {
    const p = project([load('L', 10, 0.8), cap('C', 25, 1)]);
    const t = boardTotals(p, 'DB');
    expect(t.demandKvar).toBeCloseTo(7.5, 9); // step left off
    const b = incomerBasis(p.feeders[0], p);
    expect(b.totalQ).toBeCloseTo(7.5, 9); // the incomer (ENG-005) agrees
  });

  it('a 4-step 100 kvar bank on 100 kW + 75 kvar switches 50 kvar', () => {
    const p = project([load('L', 100, 0.8), cap('C', 100, 4)]);
    expect(boardTotals(p, 'DB').demandKvar).toBeCloseTo(25, 9);
  });

  it('a fixed capacitor (no steps) is always on at full kvar, and can make the board leading', () => {
    const p = project([load('L', 10, 0.8), cap('C', 25)]);
    expect(boardTotals(p, 'DB').demandKvar).toBeCloseTo(-17.5, 9);
  });

  it('fixed banks count first, then automatic banks switch on what is left', () => {
    const m = switchedOnBoard([cap('A', 50, 2), cap('F', 20)], 100, 75, 0.95);
    expect(m.get('F')).toBe(20); // fixed: full
    expect(m.get('A')).toBe(25); // 75 − 20 = 55 → one 25 kvar step gives 30 kvar, PF 0.958
  });

  it('banks from the PFC calculator and PFC study are automatic', () => {
    const r = calcPfc({ ...PFC_CALC_DEFAULT, mode: 'kw-pf', kw: 10, pf: 0.8, targetPf: 0.95, stepKvar: 25 });
    const f = capacitorFeeder(project([load('L', 10, 0.8)]), 'DB', 'DB-PFC1', 'Bank', r.bankKvar, r.steps);
    expect(f.capSteps).toBe(1);
    const p = project([load('L', 10, 0.8), f]);
    expect(boardTotals(p, 'DB').demandKvar).toBeCloseTo(7.5, 9); // same as the calculator: the step stays off
  });

  it('switchedKvar: P = 0 with zero and non-zero reactive load', () => {
    // Hand working: P = 0, Q = 0 -> 0 kvar; P = 0, Q = 40 with 25 kvar steps -> k = 1 leaves Q = 15 >= 0, k = 2 gives -10 (leading) -> 25.
    expect(switchedKvar(0, 0, 100, 4, 0.95)).toBe(0);
    expect(switchedKvar(0, 40, 100, 4, 0.95)).toBe(25);
  });

  it('switchedKvar: PF already at/above target, pf1 = 1, and leading Q < 0 switch 0 kvar', () => {
    // Hand working: P = 100, target 0.95 -> Q2t = 32.87 kvar; Q = 32.87 (PF 0.95), 20 (PF 0.98), 0 (PF 1.00), -20 (leading) all need 0.
    expect(switchedKvar(100, 32.8684, 100, 4, 0.95)).toBe(0);
    expect(switchedKvar(100, 20, 100, 4, 0.95)).toBe(0);
    expect(switchedKvar(100, 0, 100, 4, 0.95)).toBe(0);
    expect(switchedKvar(100, -20, 100, 4, 0.95)).toBe(0);
  });

  it('switchedKvar: target = 1 with non-dividing steps stops before going leading', () => {
    // Hand working: 100 kW @ 0.85 -> Q = 61.97 kvar, 75 kvar / 3 steps = 25 kvar/step.
    // k = 2 (50 kvar) -> Q = 11.97 >= 0; k = 3 (75 kvar) -> Q = -13.03 < 0 (leading) -> returns 50.
    expect(switchedKvar(100, 61.9744, 75, 3, 1.0)).toBe(50);
  });

  it('switchedKvar: very low PF (0.5 -> 0.95) switches 6 of 8 steps', () => {
    // Hand working: 100 kW @ 0.50 -> Q1 = 173.21, Q2t = 32.87, Qc = 140.34 (25 kvar steps).
    // k = 5 (125) -> Q = 48.21, PF = 0.90 < 0.95; k = 6 (150) -> Q = 23.21, PF = 0.97 >= 0.95 -> returns 150.
    expect(switchedKvar(100, 173.2051, 200, 8, 0.95)).toBe(150);
  });

  it('switchedKvar: steps not dividing bankKvar (100 / 3) and steps <= 0 clamped to 1', () => {
    // Hand working: 100 / 3 = 33.33 kvar/step on 100 kW + 75 kvar (Qc = 42.13) -> k = 1 gives Q = 41.67 (PF 0.92), k = 2 gives 66.67 (Q = 8.33, PF 1.00).
    // steps = 0: pins the existing guard (Math.max(1, Math.round(steps)) = 1 -> 1 x 50 = 50 kvar).
    expect(switchedKvar(100, 75, 100, 3, 0.95)).toBeCloseTo(66.67, 2);
    expect(switchedKvar(100, 75, 50, 0, 0.95)).toBe(50);
  });

  it('switchedOnBoard: multiple automatic banks switch sequentially', () => {
    // Hand working: P = 100, Q = 75, target 0.95 (Q2t = 32.87).
    // Bank A (25 kvar, 1 step) switches 25 -> rest = 50 (PF 0.89); Bank B (50 kvar, 5 x 10) needs 17.13 -> switches 20 (rest = 30, PF 0.96).
    const m = switchedOnBoard([cap('A', 25, 1), cap('B', 50, 5)], 100, 75, 0.95);
    expect(m.get('A')).toBe(25);
    expect(m.get('B')).toBe(20);
  });

  it('APFC switched kvar in multi-level MDB -> DB boardTotals (not full nameplate)', () => {
    // Hand working: DB 100 kW @ 0.80 (Q = 75) + 100/4 bank switches 50 -> DB net Q = 25.00.
    // MDB sees DB (100, 25) + own (100, 75) = (200, 100), Q2t = 65.74, Qc = 34.26 -> MDB 100/4 bank switches 50 -> net Q = 50.00 (not -50).
    const p = project([
      load('L-DB', 100, 0.8, 'DB'),
      cap('C-DB', 100, 4, 'DB'),
      load('L-MDB', 100, 0.8, 'MDB'),
      cap('C-MDB', 100, 4, 'MDB')
    ]);
    const db = boardTotals(p, 'DB');
    const mdb = boardTotals(p, 'MDB');
    expect(db.demandKw).toBeCloseTo(100.0, 2);
    expect(db.demandKvar).toBeCloseTo(25.0, 2);
    expect(mdb.demandKw).toBeCloseTo(200.0, 2);
    expect(mdb.demandKvar).toBeCloseTo(50.0, 2);
  });

  it('APFC switched kvar with 1-phase loads in boardTotals and boardPhasePQ', () => {
    // Hand working: 3 x 20 kW @ 0.80 (1-phase R/Y/B, cores: 2) = 60 kW, Q = 45.00 (15.00/phase), Q2t = 19.72, Qc = 25.28.
    // 3-phase 50 kvar / 5-step (10 kvar/step) APFC switches 30 kvar (-10/phase) -> total Q = 15.00, each phase P = 20.00, Q = 5.00.
    const p = project([
      { ...load('LR', 20, 0.8, 'DB'), cores: 2, phase: 'R' },
      { ...load('LY', 20, 0.8, 'DB'), cores: 2, phase: 'Y' },
      { ...load('LB', 20, 0.8, 'DB'), cores: 2, phase: 'B' },
      cap('C', 50, 5, 'DB')
    ]);
    const t = boardTotals(p, 'DB');
    expect(t.demandKw).toBeCloseTo(60.0, 2);
    expect(t.demandKvar).toBeCloseTo(15.0, 2);
    const ph = boardPhasePQ(p, 'DB');
    for (const k of ['R', 'Y', 'B'] as const) {
      expect(ph[k].p).toBeCloseTo(20.0, 2);
      expect(ph[k].q).toBeCloseTo(5.0, 2);
    }
  });

  it('fixed bank pushing board leading leaves subsequent automatic bank at 0 kvar', () => {
    // Hand working: 100 kW @ 0.80 (Q = 75) + fixed 100 kvar -> rest = -25.00 (leading); automatic 50/2 switches 0 -> net Q = -25.00.
    const p = project([load('L', 100, 0.8, 'DB'), cap('F', 100, undefined, 'DB'), cap('A', 50, 2, 'DB')]);
    const m = switchedOnBoard([cap('F', 100, undefined, 'DB'), cap('A', 50, 2, 'DB')], 100, 75, 0.95);
    expect(m.get('F')).toBe(100);
    expect(m.get('A')).toBe(0);
    expect(boardTotals(p, 'DB').demandKvar).toBeCloseTo(-25.0, 2);
  });

  it('switchedKvar: negative bankKvar counts as 0 kvar', () => {
    // Hand working: negative bankKvar (-100) counts as 0 -> step = 0 -> 0 kvar switched (never adds inductive kvar).
    expect(switchedKvar(100, 75, -100, 4, 0.95)).toBe(0);
    const m = switchedOnBoard([cap('F', -25), cap('A', -100, 4)], 100, 75, 0.95);
    expect(m.get('F')).toBe(0);
    expect(m.get('A')).toBe(0);
  });

  it('switchedKvar: NaN inputs fall back cleanly (bank/q -> 0, steps -> 1, targetPf -> 0.95)', () => {
    // Hand working: bank = NaN -> 0; q = NaN -> 0; steps = NaN -> 1 (100 > Q = 75 stays off -> 0; 50 <= 75 switches 50).
    // Rule: non-finite targetPf counts as 0.95 (supersedes old todo "expected 0"), so target = NaN equals target = 0.95 -> 2 x 25 = 50 kvar.
    expect(switchedKvar(100, 75, Number.NaN, 4, 0.95)).toBe(0);
    expect(switchedKvar(100, 75, 100, Number.NaN, 0.95)).toBe(0);
    expect(switchedKvar(100, 75, 50, Number.NaN, 0.95)).toBe(50);
    expect(switchedKvar(100, 75, 100, 4, Number.NaN)).toBe(50);
    expect(switchedKvar(100, Number.NaN, 100, 4, 0.95)).toBe(0);
  });

  it('switchedKvar: negative or NaN p switches 0 kvar', () => {
    // Hand working: negative or non-finite active power p returns 0 immediately (valid p = 0 keeps existing behavior).
    expect(switchedKvar(-100, 75, 100, 4, 0.95)).toBe(0);
    expect(switchedKvar(Number.NaN, 75, 100, 4, 0.95)).toBe(0);
  });
});
