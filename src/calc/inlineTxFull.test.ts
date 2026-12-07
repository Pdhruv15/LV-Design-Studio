import { describe, expect, it } from 'vitest';
import { sampleProject } from '../data/sampleProject';
import { startSamples } from '../model/startSamples';
import { scReferenceSample } from '../model/scReferenceSample';
import type { Board, Feeder, Project } from '../types';
import { boardVoltageV } from './boardVoltage';
import { earthLoopPath, opensEarthLoop } from './earthing';
import { cableImpedance, designCurrentA, faultCurrentKA, impedanceToBoard, transformerImpedance, upstreamVoltageDropPct } from './electrical';
import { minFaultAtBoardKa, minImpedanceToBoard } from './minFault';
import { scBoardFault } from './scFromSld';

const r2 = (n: number) => Math.round(n * 100) / 100;

describe('a full project and the same drawing as a short circuit study', () => {
  const study = scReferenceSample();
  const full: Project = (({ purpose: _p, ...rest }) => rest)(study);
  it('give the same Ik″ at every board, within 0.5 %', () => {
    expect(full.feeders.filter((f) => f.inlineTx).length).toBeGreaterThan(1);
    for (const b of full.boards) {
      const mine = faultCurrentKA(impedanceToBoard(full, b.id), boardVoltageV(full, b.id));
      const solver = scBoardFault(study, b.id)!.ikMaxKa;
      expect(Math.abs(mine - solver) / solver, `${b.id}: ${mine} against ${solver}`).toBeLessThan(0.005);
    }
  });
});

describe('a project with no in-line transformer', () => {
  it('has the same earth loop, minimum fault and drops as with the field absent', () => {
    for (const p of [sampleProject, ...startSamples().map((s) => s.project)]) {
      expect(p.feeders.some((f) => f.inlineTx)).toBe(false);
      for (const b of p.boards) {
        expect(earthLoopPath(p, b.id).z).toEqual(earthLoopPath(JSON.parse(JSON.stringify(p)), b.id).z);
        expect(minFaultAtBoardKa(p, b.id)).toBe(minFaultAtBoardKa(JSON.parse(JSON.stringify(p)), b.id));
      }
    }
  });
});

describe('a step-up in-line transformer on a feeder (hand-checked)', () => {
  // 415 V main board MDB-1 (as the demonstration project), a 500 kVA, 6 % step-up 415 / 690 V on a 50 m feeder (4C 95 mm2 Cu/XLPE)
  // to SUB, 690 V. The transformer is Dyn11 or Yyn0 by the case; X/R 5 (the default).
  const load: Feeder = { id: 'L-SUB', boardId: 'SUB', name: 'Load', loadKw: 200, demandFactor: 1, powerFactor: 0.85, lengthM: 20, cableCsaMm2: 70, cores: 4, breakerRatingA: 250, breakerIcuKa: 36 };
  const make = (vectorGroup: string): Project => ({
    ...sampleProject,
    faultPoints: undefined,
    boards: [...sampleProject.boards, { id: 'SUB', name: 'SUB', kind: 'SMDB', upstreamId: 'MDB-1', voltageV: 690 } as Board],
    feeders: [...sampleProject.feeders, { id: 'INC-SUB', boardId: 'MDB-1', name: 'To SUB', feedsBoardId: 'SUB', loadKw: 0, demandFactor: 1, powerFactor: 0.85, lengthM: 50, cableCsaMm2: 95, cores: 4, breakerRatingA: 400, breakerIcuKa: 36, inlineTx: { sourceKva: 500, sourceImpedancePct: 6, vectorGroup } }, load]
  });
  const dyn = make('Dyn11'), yyn = make('Yyn0');
  const k = 690 / 415;
  const zUp = impedanceToBoard(dyn, 'MDB-1');
  const zTx = transformerImpedance(500, 6, 690);
  const zCab = cableImpedance(95, 50, 1, undefined);

  // Hand figures (mΩ, rounded to 2 decimals), main board MDB-1 of the demonstration project: Z = 1.69 + j8.44 at 415 V.
  //   upstream referred to 690 V: × (690/415)² = 2.7646 → 4.67 + j23.34
  //   transformer: 690² × 6 % ÷ 500 kVA = 57.13, X/R 5 → 11.20 + j56.02
  //   cable 4C 95 mm², 50 m: 9.65 + j3.75
  //   Z at SUB = 25.52 + j83.12, |Z| = 86.95 mΩ → Ik″ = 1.05 × 690 ÷ (√3 × 86.95 mΩ) = 4.81 kA (minimum fault 4.32 kA)
  //   earth loop Ze at SUB: Dyn11 → transformer 11.20 + j56.02, the cable's loop, and 2/3 of the minimum impedance
  //                        above (MDB-1 minimum, referred): 49.12 + j75.33 → 89.93 mΩ (it was 46.00 + j59.77 → 75.43 without the source);
  //                        Yyn0 → plus the upstream loop referred (4.67 + j23.34): 50.67 + j83.12 → 97.34 mΩ
  //   voltage drop at SUB: 200 kW at PF 0.85 = 235.29 kVA on 500 kVA → ε = 0.47 × (1.18 × 0.85 + 5.88 × 0.53) = 1.93 %,
  //                        plus the cable 0.58 % (196.88 A at 690 V) and 0 % upstream (MDB-1 itself) = 2.51 %
  it('Ik″ at the board below: (upstream × (690/415)² + transformer + cable) at 690 V', () => {
    const z = impedanceToBoard(dyn, 'SUB');
    expect(z.r).toBeCloseTo(zUp.r * k * k + zTx.r + zCab.r, 9);
    expect(z.x).toBeCloseTo(zUp.x * k * k + zTx.x + zCab.x, 9);
    expect([r2(z.r * 1000), r2(z.x * 1000), r2(Math.hypot(z.r, z.x) * 1000)]).toEqual([25.52, 83.12, 86.95]);
    expect(r2(Math.hypot(zTx.r, zTx.x) * 1000)).toBe(57.13);
    expect(r2(faultCurrentKA(z, 690))).toBe(4.81);
    expect(r2(minFaultAtBoardKa(dyn, 'SUB')!)).toBe(4.32);
  });

  it('the cable behind the transformer carries the secondary current, at 690 V', () => {
    expect(r2(designCurrentA(dyn.feeders.find((x) => x.id === 'INC-SUB')!, dyn))).toBe(196.88);
  });

  it('delta (Dyn11) blocks only the zero sequence (2/3 of the source above); Yyn0 passes the loop through', () => {
    expect(opensEarthLoop('Dyn11') && opensEarthLoop('Dyn5') && opensEarthLoop('YNd11') && opensEarthLoop('Dzn0') && opensEarthLoop(undefined)).toBe(true);
    expect(opensEarthLoop('Yyn0') || opensEarthLoop('YNyn0') || opensEarthLoop('Yzn11')).toBe(false);
    const ze = earthLoopPath(dyn, 'SUB').z, zy = earthLoopPath(yyn, 'SUB').z, zMain = earthLoopPath(dyn, 'MDB-1').z;
    expect([r2(ze.r * 1000), r2(ze.x * 1000), r2(Math.hypot(ze.r, ze.x) * 1000)]).toEqual([49.12, 75.33, 89.93]);
    expect([r2(zy.r * 1000), r2(zy.x * 1000), r2(Math.hypot(zy.r, zy.x) * 1000)]).toEqual([50.67, 83.12, 97.34]);
    const zMin = minImpedanceToBoard(dyn, 'MDB-1').z;
    expect(zy.r - ze.r).toBeCloseTo((zMain.r - (2 / 3) * zMin.r) * k * k, 9);
    expect(zy.x - ze.x).toBeCloseTo((zMain.x - (2 / 3) * zMin.x) * k * k, 9);
  });

  it('without source data above the transformer, the loop stays transformer + cable', () => {
    const blank: Project = { ...dyn, boards: dyn.boards.map((b) => (b.id === 'MDB-1' ? { ...b, sourceKva: undefined, sourceImpedancePct: undefined, sourceFaultKa: undefined } : b)) };
    expect(minImpedanceToBoard(blank, 'MDB-1').missing).toBeTruthy();
    const z = earthLoopPath(blank, 'SUB').z, full = earthLoopPath(dyn, 'SUB').z, zMin = minImpedanceToBoard(dyn, 'MDB-1').z;
    expect(z.r).toBeCloseTo(full.r - (2 / 3) * zMin.r * k * k, 9);
    expect(z.x).toBeCloseTo(full.x - (2 / 3) * zMin.x * k * k, 9);
  });

  it('minimum fault goes through the transformer too', () => {
    const lower = minFaultAtBoardKa(dyn, 'SUB')!;
    expect(lower).toBeGreaterThan(0);
    expect(lower).toBeLessThan(faultCurrentKA(impedanceToBoard(dyn, 'SUB'), 690));
  });

  it('the drop at the board below restarts at the transformer: upstream + its regulation + the cable', () => {
    const f = dyn.feeders.find((x) => x.id === 'INC-SUB')!;
    const with0 = upstreamVoltageDropPct(dyn, 'SUB');
    const without = upstreamVoltageDropPct({ ...dyn, feeders: dyn.feeders.map((x) => (x.id === f.id ? { ...x, inlineTx: { ...x.inlineTx!, sourceKva: 5e6 } } : x)) }, 'SUB');
    // 200 kW at PF 0.85 on 500 kVA: ε = (S/Sn)(uR cosφ + uX sinφ) with uR = 6/√26 = 1.18 %, uX = 5.88 %.
    const s = 200 / 0.85, eps = (s / 500) * ((6 / Math.sqrt(26)) * 0.85 + ((6 * 5) / Math.sqrt(26)) * Math.sqrt(1 - 0.85 * 0.85));
    expect(with0 - without).toBeCloseTo(eps, 1);
    expect(r2(eps)).toBe(1.93);
    expect(r2(with0)).toBe(2.51);
  });
});
