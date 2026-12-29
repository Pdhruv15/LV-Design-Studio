import { describe, expect, it } from 'vitest';
import { phaseNeutralFault } from './phaseNeutral';
import { sampleProject } from '../data/sampleProject';
import { addG10RiserMockup } from '../model/riserMockup';
import { BUSWAY_R_OPERATING_FACTOR, sizeRiser } from './busbar';
import { BUSWAY_R_DATA_TO_20C, boardTapOffInfo, earthRiserCableMm2, buswayPeMohmPerM, buswayTapOf, DEFAULT_TAP_OFF_CABLE_WARN_M, tapOffCableWarnM } from './busway';
import { evaluateFeeder, evaluateProject, rOperatingOhmPerKm, faultCurrentKA, impedanceToBoard, levelKaText, upstreamVoltageDropPct, upstreamNeutralZ } from './electrical';
import { boardSummary } from './summary';
import { vdDropTooltip, vdFormula, vdRow } from './voltageDrop';
import { buildAnnotations } from '../diagram/annotations';
import { boardSheetSvg } from '../diagram/boardSheet';
import { faultPointResult } from './faultPoints';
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

  it('takes the earth riser cable as the PE loop when the busway has no integral PE', () => {
    const r = g10(), top = r.panelIds[r.panelIds.length - 1];
    const sep = (tape?: string): Project => ({
      ...r.project,
      earthingPlan: { ...r.project.earthingPlan, ...(tape ? { riserTape: tape } : {}) },
      busRisers: r.project.busRisers!.map((x) => (x.id === r.riserId ? { ...x, noIntegralPe: true } : x))
    });
    const integral = buswayTapOf(r.project, top)!, p = sep('1C 50 mm² G/Y PVC'), tap = buswayTapOf(p, top)!;
    const km = tap.lengthM / 1000;
    expect(earthRiserCableMm2(p)).toBe(50);
    expect(earthRiserCableMm2({ earthingPlan: { riserTape: 'G/Y tape' } })).toBe(95);
    expect(tap.loop.r).toBeCloseTo(tap.zMax.r * BUSWAY_R_OPERATING_FACTOR + rOperatingOhmPerKm(50) * km, 12);
    expect(tap.loop.r).toBeGreaterThan(integral.loop.r); // a 50 mm² cable is far higher than the housing
    expect(tap.zMax).toEqual(integral.zMax); // phase faults unchanged
    expect(earthLoopPath(p, top).z.r).toBeGreaterThan(earthLoopPath(r.project, top).z.r);
    expect(buswayTapOf(sep(), top)!.loop.r).toBeCloseTo(tap.zMax.r * BUSWAY_R_OPERATING_FACTOR + rOperatingOhmPerKm(95) * km, 12);
  });

  it('counts the busway as the neutral return of a 2-core circuit on a tap-off board', () => {
    const r = g10(), top = r.panelIds[r.panelIds.length - 1], tap = buswayTapOf(r.project, top)!, bare = noRiser(r.project);
    for (const mode of ['max', 'min'] as const) {
      const z = upstreamNeutralZ(r.project, top, mode), cables = upstreamNeutralZ(bare, top, mode), t = mode === 'max' ? tap.zMax : tap.zMin;
      expect(z.r).toBeCloseTo(cables.r + t.r, 12);
      expect(z.x).toBeCloseTo(cables.x + t.x, 12);
    }
  });

  it('counts the busway once in the fault at the end of a tap-off cable', () => {
    const r = g10();
    for (const id of r.panelIds) {
      const inc = r.project.feeders.find((f) => f.feedsBoardId === id)!;
      // The board's own fault level, the PV on the sample included.
      expect(evaluateFeeder(r.project, inc).endFaultKA, id).toBeCloseTo(faultPointResult(r.project, { id: 'P', boardId: id }).ikKa, 6);
    }
  });

  it('a 2-core tap-off cable: one figure from the cable end, the fault mark and the phase-neutral table', () => {
    const r = g10(), top = r.panelIds[r.panelIds.length - 1];
    const p: Project = { ...r.project, feeders: r.project.feeders.map((f) => (f.feedsBoardId === top ? { ...f, cores: 2 as const } : f)).filter((f) => !f.generation) }; // no PV: the table leaves it out
    const inc = p.feeders.find((f) => f.feedsBoardId === top)!, ln = phaseNeutralFault(p, top)!;
    expect(evaluateFeeder(p, inc).endFaultKA).toBeCloseTo(ln.maxKa, 6);
    expect(faultPointResult(p, { id: 'P', feederId: inc.id }).ikKa).toBeCloseTo(ln.maxKa, 6);
  });

  it('checks a tap-off breaker at its own floor, not against the main board busbar', () => {
    const r = g10(), top = r.panelIds[r.panelIds.length - 1];
    const inc = r.project.feeders.find((f) => f.feedsBoardId === top)!;
    const atFloor = evaluateFeeder(r.project, inc).breakerFaultKA, atMain = ka(r.project, 'MDB-1');
    expect(atFloor).toBeLessThan(atMain);
    // The tap-off breakers just carry the fault at their floor; every other breaker carries the main board's.
    const p: Project = { ...r.project, feeders: r.project.feeders.map((f) => (f.feedsBoardId === top ? { ...f, breakerIcuKa: Math.ceil(atFloor * 10) / 10 } : { ...f, breakerIcuKa: 100 })) };
    expect(faultPointResult(p, { id: 'P1', boardId: 'MDB-1' })).toMatchObject({ icuKa: 100, icuOk: true });
    const onCable = faultPointResult(p, { id: 'P2', feederId: inc.id, distanceM: 0 });
    expect(onCable.icuOk).toBe(true);
    expect(onCable.ikKa).toBeCloseTo(atFloor, 3);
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

  it('B2: tap-off info, warning length, VD tooltip split, and SLD / board-sheet fault levels', () => {
    const r = g10(), p = r.project, q = noRiser(p);
    const l10Id = r.panelIds[r.panelIds.length - 1];
    const l10Board = p.boards.find((b) => b.id === l10Id)!;
    const inc = p.feeders.find((f) => f.feedsBoardId === l10Id)!;

    // B2b: tap-off info & editable warning threshold (default 15 m).
    expect(tapOffCableWarnM(p)).toBe(DEFAULT_TAP_OFF_CABLE_WARN_M);
    const info = boardTapOffInfo(p, l10Board)!;
    expect(info.sourceBoardId).toBe('MDB-1');
    expect(info.riser.name).toBe('G+10 Main Busbar Riser');
    expect(info.floor).toBe('Level 10');
    expect(info.cableText).toBe('4C 70 mm² · 8 m');
    expect(info.longCableWarning).toBeUndefined();
    const pLong: Project = { ...p, feeders: p.feeders.map((f) => (f.id === inc.id ? { ...f, lengthM: 22 } : f)) };
    expect(boardTapOffInfo(pLong, l10Board)!.longCableWarning).toContain('22 m');
    expect(boardTapOffInfo({ ...pLong, tapOffCableWarnM: 25 }, l10Board)!.longCableWarning).toBeUndefined();
    expect(boardTapOffInfo(q, l10Board)).toBeUndefined();

    // B2a: VD tooltip splits upstream / busway / own cable.
    const row = vdRow(p, inc);
    const tip = vdDropTooltip(p, row)!;
    expect(tip).toContain('MDB-1 (upstream)');
    expect(tip).toContain('busway (G+10 Main Busbar Riser, Level 10)');
    expect(tip).toContain('own cable');
    expect(vdFormula(p, row)).toContain('busway');

    // B2c: SLD annotations and board sheet fault levels already include the busway.
    const smWith = boardSummary(p, l10Board), smWithout = boardSummary(q, l10Board);
    expect(smWith.faultKA).toBeLessThan(smWithout.faultKA - 5);
    const annWith = buildAnnotations(p, evaluateProject(p));
    const annWithout = buildAnnotations(q, evaluateProject(q));
    expect(annWith.boards[l10Id].faultKA!).toBeCloseTo(smWith.faultKA, 6);
    expect(annWithout.boards[l10Id].faultKA!).toBeCloseTo(smWithout.faultKA, 6);
    const sheetWith = boardSheetSvg(p, l10Board, evaluateProject(p)).svg;
    const sheetWithout = boardSheetSvg(q, l10Board, evaluateProject(q)).svg;
    expect(sheetWith).toContain(`Isc ${levelKaText(smWith.faultKA)} kA`);
    expect(sheetWithout).toContain(`Isc ${levelKaText(smWithout.faultKA)} kA`);
  });
});
