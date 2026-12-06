import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';
import { BUSWAY_R_OPERATING_FACTOR, sizeRiser } from './busbar';
import { BUSWAY_R_DATA_TO_20C, buswayPeMohmPerM, buswayTapOf } from './busway';
import { evaluateFeeder, faultCurrentKA, impedanceToBoard, upstreamVoltageDropPct } from './electrical';
import { minFaultAtBoardKa } from './minFault';
import { earthLoopPath } from './earthing';
import { K_THETA_MIN } from './scSketch';
import type { Project } from '../types';

const g10 = () => addG10RiserMockup(sampleProject, 'MDB-1');
const ka = (p: Project, id: string) => faultCurrentKA(impedanceToBoard(p, id), p.voltageV);
/** The same project with its busbar riser removed: each tap-off board on its own cable from the source board. */
const noRiser = (p: Project): Project => ({ ...p, busRisers: [] });

describe('busway tap-off segment (riser proposal A1)', () => {
  it('takes the busway R and X per metre over the feed and the height to the tap-off', () => {
    const r = g10(), p = r.project, riser = p.busRisers!.find((x) => x.id === r.riserId)!;
    const s = sizeRiser(p, riser), top = r.panelIds[r.panelIds.length - 1];
    const tap = buswayTapOf(p, top)!;
    const fr = s.floors.find((x) => x.floor.boardId === top)!;
    expect(tap.type).toBe(s.type);
    expect(tap.lengthM).toBeCloseTo(riser.feedM + fr.heightM, 9);
    expect(tap.vdPct).toBeCloseTo(fr.vdPct, 9);
    const km = tap.lengthM / 1000;
    expect(tap.zMax.r).toBeCloseTo((s.type!.rMohmPerM * km) / BUSWAY_R_DATA_TO_20C, 12);
    expect(tap.zMax.x).toBeCloseTo(s.type!.xMohmPerM * km, 12);
    expect(tap.zMin.r).toBeCloseTo(tap.zMax.r * K_THETA_MIN, 12);
    expect(tap.loop.r).toBeCloseTo((s.type!.rMohmPerM + buswayPeMohmPerM(s.type!)) * km * BUSWAY_R_OPERATING_FACTOR, 12);
  });

  it('takes the typed PE resistance, else the phase R', () => {
    const t = { ratingA: 1000, csaMm2: 670, rMohmPerM: 0.065, xMohmPerM: 0.022, icwKa: 50, widthMm: 135, heightMm: 120, kgPerM: 18 };
    expect(buswayPeMohmPerM(t)).toBe(0.065);
    expect(buswayPeMohmPerM({ ...t, peMohmPerM: 0.04 })).toBe(0.04);
  });

  it('is absent for boards not on a riser, and once the riser is removed', () => {
    const r = g10();
    expect(buswayTapOf(r.project, 'MDB-1')).toBeUndefined();
    expect(buswayTapOf(noRiser(r.project), r.panelIds[0])).toBeUndefined();
  });

  it('adds the busway in series before the board cable for VD, fault, minimum fault and earth loop', () => {
    const r = g10(), p = r.project, q = noRiser(p);
    for (const id of r.panelIds) {
      const tap = buswayTapOf(p, id)!;
      expect(upstreamVoltageDropPct(p, id)).toBeCloseTo(upstreamVoltageDropPct(q, id) + tap.vdPct, 9);
      const z = impedanceToBoard(p, id), z0 = impedanceToBoard(q, id);
      expect(z.r).toBeCloseTo(z0.r + tap.zMax.r, 12);
      expect(z.x).toBeCloseTo(z0.x + tap.zMax.x, 12);
      expect(minFaultAtBoardKa(p, id)!).toBeLessThan(minFaultAtBoardKa(q, id)!);
      expect(earthLoopPath(p, id).z.r).toBeCloseTo(earthLoopPath(q, id).z.r + tap.loop.r, 12);
      // The tap-off MCCB is checked against the fault at its own tap-off; its cable starts at the tap-off's drop.
      const inc = p.feeders.find((f) => f.feedsBoardId === id)!;
      const e = evaluateFeeder(p, inc);
      expect(e.vdUpstreamPct).toBeCloseTo(upstreamVoltageDropPct(p, 'MDB-1') + tap.vdPct, 9);
      expect(e.breakerFaultKA).toBeLessThan(evaluateFeeder(q, inc).breakerFaultKA);
    }
  });

  it('G+10 regression: the figures move toward the proposal (L10 0.07 % → 0.93 %, 25.52 → 20.11 kA)', () => {
    const r = g10(), p = r.project, q = noRiser(p);
    const [gf, , , , , l05, , , , , l10] = r.panelIds;
    const vd = (x: Project, id: string) => Math.round(upstreamVoltageDropPct(x, id) * 100) / 100;
    const k = (x: Project, id: string) => Math.round(ka(x, id) * 100) / 100;
    expect([vd(q, gf), vd(q, l05), vd(q, l10)]).toEqual([0.06, 0.07, 0.07]);
    expect([k(q, gf), k(q, l05), k(q, l10)]).toEqual([26.48, 25.52, 25.52]);
    expect([vd(p, gf), vd(p, l05), vd(p, l10)]).toEqual([0.45, 0.81, 0.93]);
    expect([k(p, gf), k(p, l05), k(p, l10)]).toEqual([24.79, 21.81, 20.11]);
    expect([gf, l05, l10].map((i) => Math.round(earthLoopPath(p, i).z.r * 1e5) / 100)).toEqual([8.07, 14.58, 17.39]); // R of Zs, mΩ
    expect([gf, l05, l10].map((i) => Math.round(minFaultAtBoardKa(p, i)! * 100) / 100)).toEqual([21.97, 18.79, 17.09]);
  });
});
