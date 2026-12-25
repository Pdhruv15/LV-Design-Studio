import { describe, expect, it } from 'vitest';
import type { Feeder, Project } from '../types';
import { evaluateFeeder } from './electrical';
import { failReasons, quickFixes } from './quickFix';
import { runCalculations, staleStudies } from './runs';
import { circuitRow } from '../model/projectQueries';

// 7.5 kW, 400 V, pf 0.80: 7500 / (√3 · 400 · 0.80) = 13.5 A running; direct on line × 6 = 81 A.
const motor = (over: Partial<Feeder> = {}): Feeder => ({
  id: 'P1', name: 'Pump', boardId: 'MDB', loadType: 'motor', loadKw: 7.5, demandFactor: 1, powerFactor: 0.8, lengthM: 10,
  cableCsaMm2: 6, cores: 4, breakerRatingA: 16, breakerType: 'C', breakerIcuKa: 50, ...over
});
const project = (f: Feeder): Project => ({
  id: 'p', name: 'p', voltageV: 400, frequencyHz: 50, ambientC: 30, vdLimitPct: 4,
  boards: [{ id: 'MDB', name: 'Main', sourceKva: 500, sourceImpedancePct: 4 }], feeders: [f], updatedAt: '2026-01-01T00:00:00.000Z'
});
const run = (over: Partial<Feeder> = {}) => { const f = motor(over); return evaluateFeeder(project(f), f); };

describe('motor starting current against the breaker magnetic trip', () => {
  it('flags a 16 A type C breaker (holds below 5 × 16 = 80 A) and says why', () => {
    const r = run(), p = project(r.feeder);
    expect(r.motorTrip!.startA).toBeCloseTo(81.2, 1);
    expect(r.motorTrip!.noTripA).toBe(80);
    expect(r.status).toBe('warn');
    expect(failReasons(p, r)).toEqual(['Breaker can trip while the motor starts: start 81 A, breaker sure to hold only below 80 A']);
    expect(circuitRow(r).issues).toEqual(failReasons(p, r));
    expect(quickFixes(p, r.feeder)[0].patch.breakerRatingA).toBe(20);
  });
  it('passes 20 A type C, 16 A type D and a drive', () => {
    for (const over of [{ breakerRatingA: 20 }, { breakerType: 'D' }, { starter: 'VFD' }] as Partial<Feeder>[]) {
      expect(run(over).motorTrip!.status).toBe('ok');
      expect(run(over).status).toBe('ok');
    }
  });
  it('an adjustable breaker: the setting typed (else 10 × In) less 20 %', () => {
    expect(run({ breakerType: 'MCCB' }).motorTrip).toMatchObject({ noTripA: 128, status: 'ok' });
    expect(run({ breakerType: 'MCCB', breakerImMultiple: 6 }).motorTrip).toMatchObject({ status: 'warn' }); // 0.8 × 6 × 16 = 76.8 A
  });
  it('uses the start multiple typed on the motor, the full load whatever its demand factor, and one phase for a 2-core circuit', () => {
    expect(run({ startMultiple: 4 }).motorTrip!.status).toBe('ok');
    expect(run({ demandFactor: 0.5 }).motorTrip!.startA).toBeCloseTo(81.2, 1);
    expect(run({ cores: 2, loadKw: 1.5 }).motorTrip!.startA).toBeCloseTo((6 * 1500) / (400 / Math.sqrt(3) * 0.8), 6);
  });
  it('leaves other circuits alone', () => {
    expect(run({ loadType: 'lighting' }).motorTrip).toBeUndefined();
  });
  it('a change of starter makes the cable and breaker checks out of date', () => {
    const p = project(motor()), r = runCalculations(p);
    expect(staleStudies(r, { ...p, feeders: [{ ...p.feeders[0], starter: 'VFD' }] })).toContain('checks');
  });
});
