import { busductZ } from './busduct';
import { C_MAX, C_MV, GENERATOR_XD_SUBTRANSIENT_PCT, GENERATOR_XR, peakFactor, generatorKg, inverterShares, inverterZ, localSources, mvBusSources, mvInverterMultiple, mvMachineImpedance, standbyXdPct, MOTOR_LOCKED_ROTOR_MULTIPLE, cableImpedance, cableSizeText, DEFAULT_GRID_XR, DEFAULT_TRANSFORMER_XR, faultWithUnits, gridFaultMva, gridImpedance, gridSourceOf, impedanceToBoard, runsOf, supplySourceLevel, transformerZ, type Impedance } from './electrical';
import { mvRatedKva, mvSourceIsMachine } from './mvSources';
import { boardVoltageV } from './boardVoltage';
import { transformerPrimaryKv } from './transformerVoltage';
import { feederFamily } from './cableFamily';
import { lvSupplied, supplyIncomerFeeder, supplyXr, type Board, type Feeder, type Project } from '../types';

// Per-unit (p.u.) view of the short-circuit calculation. The app works the fault levels in ohms referred to the
// LV side (src/calc/electrical.ts); here the same impedances are expressed on a common base power and the base
// voltage of each level, as a hand calculation lays them out. The currents are the same by construction:
// Ik″ = c · I_base ÷ Z(p.u.) equals c · U ÷ (√3 · Z(Ω)).

const SQRT3 = Math.sqrt(3);
export const DEFAULT_BASE_MVA = 100;
export const baseMvaOf = (project: Pick<Project, 'baseMva'>): number => (project.baseMva && project.baseMva > 0 ? project.baseMva : DEFAULT_BASE_MVA);

export interface PuBase { mva: number; kv: number; /** Base current, kA. */ ika: number; /** Base impedance, Ω. */ zOhm: number }
export const puBase = (mva: number, kv: number): PuBase => ({ mva, kv, ika: mva / (SQRT3 * kv), zOhm: (kv * kv) / mva });
/** The base at the project's LV level. */
export const lvBase = (project: Pick<Project, 'voltageV' | 'baseMva'>): PuBase => puBase(baseMvaOf(project), project.voltageV / 1000);
/** The base at a board's voltage (its own, else the project's). */
export const lvBaseAt = (project: Pick<Project, 'voltageV' | 'baseMva' | 'boards'>, boardId: string): PuBase => puBase(baseMvaOf(project), boardVoltageV(project, boardId) / 1000);

export interface PuValue { r: number; x: number; z: number }
export const toPu = (z: Impedance, base: PuBase): PuValue => ({ r: z.r / base.zOhm, x: z.x / base.zOhm, z: Math.hypot(z.r, z.x) / base.zOhm });

// Peak factor κ (IEC 60909-0 eq. 55), kept with the ohm method in electrical.ts.
export { peakFactor };

/** One element of the impedance diagram. `baseKv`: the voltage level(s) it sits on. */
export interface PuElement { element: string; data: string; baseKv: string; pu: PuValue; how: string }

const n = (v: number, d = 2): string => String(+v.toFixed(d));

/** Every element of the network's impedance diagram in per unit on the project's base: grid sources, transformers,
 * sources of first boards on an LV supply with their incoming cables, and the cables between boards.
 * `boardIds`: only the elements feeding these boards (default all). */
export function puElements(project: Project, boardIds?: Set<string>): PuElement[] {
  const base = lvBase(project), lvKv = n(base.kv, 3);
  const inScope = (id: string) => !boardIds || boardIds.has(id);
  const out: PuElement[] = [];
  const grids = new Set<string>();
  const cableRow = (name: string, f: Feeder): PuElement => ({
    element: name, data: `${cableSizeText(f)}, ${n(f.lengthM)} m`, baseKv: lvKv,
    pu: toPu(busductZ(f, 'max') ?? cableImpedance(f.cableCsaMm2, f.lengthM, runsOf(f), feederFamily(project, f)), base), how: 'ohms ÷ base Z'
  });
  for (const b of project.boards) {
    if (b.upstreamId || !inScope(b.id)) continue;
    if (b.sourceKva && b.sourceImpedancePct) {
      const g = gridSourceOf(project, b), zq = g && !g.off ? gridImpedance(g, project.voltageV) : undefined;
      if (g && !grids.has(g.id)) {
        grids.add(g.id);
        if (zq) {
          out.push({ element: `Source ${g.name || g.id}`, data: `${n(g.kv)} kV, ${n(gridFaultMva(g)!)} MVA, X/R ${n(g.xr && g.xr > 0 ? g.xr : DEFAULT_GRID_XR)}`, baseKv: n(g.kv), pu: toPu(zq, base), how: `c (${C_MV}) × base MVA ÷ fault MVA` });
        }
        if (zq || g.off) {
          for (const s of mvBusSources(project, g)) {
            const kva = mvRatedKva(s);
            const step = s.stepUp && s.stepUp.kva > 0 && s.stepUp.zPct > 0 && s.stepUp.lvKv > 0 ? s.stepUp : undefined;
            const srcKv = step ? step.lvKv : g.kv;
            if (mvSourceIsMachine(s)) {
              const xd = s.xdPct && s.xdPct > 0 ? s.xdPct : GENERATOR_XD_SUBTRANSIENT_PCT;
              const xr = s.xr && s.xr > 0 ? s.xr : GENERATOR_XR;
              const ra = s.raPct && s.raPct > 0 ? s.raPct : undefined;
              const zGen = mvMachineImpedance({ ...s, stepUp: undefined }, srcKv, project.voltageV, 'max');
              out.push({ element: s.name || s.id, data: `${n(kva)} kVA, X″d ${n(xd)} %, KG ${n(generatorKg(xd, srcKv * 1000))}, ${ra ? `ra ${n(ra)} %` : `X/R ${n(xr)}`}`, baseKv: n(srcKv), pu: toPu(zGen, base), how: 'X″d × base MVA ÷ rated MVA' });
              if (step) {
                out.push({ element: `Step-up ${s.name || s.id}`, data: `${n(step.kva)} kVA, ${n(step.zPct)} %, X/R ${n(step.xr && step.xr > 0 ? step.xr : DEFAULT_TRANSFORMER_XR)}`, baseKv: `${n(g.kv)} / ${n(step.lvKv)}`, pu: toPu(transformerZ(step.kva, step.zPct, project.voltageV, step.xr && step.xr > 0 ? step.xr : undefined, undefined, 'max'), base), how: 'Z % × base MVA ÷ rated MVA' });
              }
            } else {
              const k = mvInverterMultiple(s), c = srcKv > 1 ? C_MV : C_MAX;
              out.push({ element: s.name || s.id, data: `${n(kva)} kVA, current source ${n(k)} × rated`, baseKv: n(srcKv), pu: toPu(inverterZ(kva, project.voltageV, k, c), base), how: 'current source (k × rated)' });
            }
          }
        }
      }
      out.push({
        element: `Transformer at ${b.id}`, data: `${n(b.sourceKva)} kVA, ${n(b.sourceImpedancePct)} %, ${b.sourcePkKw ? `Pk ${n(b.sourcePkKw)} kW` : `X/R ${n(b.sourceXr ?? DEFAULT_TRANSFORMER_XR)}`}`, baseKv: `${n(transformerPrimaryKv(project, b))} / ${lvKv}`,
        pu: toPu(transformerZ(b.sourceKva, b.sourceImpedancePct, project.voltageV, b.sourceXr, b.sourcePkKw, 'max'), base), how: 'Z % × base MVA ÷ rated MVA'
      });
    } else if (lvSupplied(b)) {
      const level = supplySourceLevel(project, b);
      const data = level.basis === 'given' ? `Ik″ ${n(level.ka)} kA, X/R ${n(supplyXr(b) ?? DEFAULT_TRANSFORMER_XR)}` : level.basis === 'calculated' ? level.text ?? 'source rating' : `no source data: ${n(level.ka)} kA assumed`;
      const how = level.basis === 'calculated' ? (level.z.x === 0 ? `c (${C_MAX}) × base current ÷ fault current` : 'X″d × base MVA ÷ rated MVA') : `c (${C_MAX}) × base current ÷ Ik″`;
      out.push({ element: `Source at ${b.id}`, data, baseKv: lvKv, pu: toPu(level.z, base), how });
      const incomer = supplyIncomerFeeder(b);
      if (incomer) out.push(cableRow(`Incoming cable of ${b.id}`, incomer));
    }
  }
  for (const f of project.feeders) if (f.feedsBoardId && inScope(f.feedsBoardId)) out.push(cableRow(`Cable ${f.boardId} → ${f.feedsBoardId}`, f));
  // Sources on the boards themselves: a generator in parallel with the supply, running motors (with their cables).
  for (const b of project.boards) {
    if (!inScope(b.id)) continue;
    for (const s of localSources(project, b)) {
      const motor = s.kind === 'motor', inverter = s.kind === 'wind';
      out.push({ element: s.label, data: `${n(s.kva)} kVA${motor ? `, ${MOTOR_LOCKED_ROTOR_MULTIPLE} × rated, with its cable` : inverter ? ', machine on its X″d, with its cable' : `, X″d ${n(standbyXdPct(b))} %, KG ${n(generatorKg(standbyXdPct(b), boardVoltageV(project, b.id)))}, ${b.standby?.raPct && b.standby.raPct > 0 ? `ra ${n(b.standby.raPct)} %` : 'X/R 10'}`}`, baseKv: lvKv, pu: toPu(s.z, base), how: motor ? 'base MVA ÷ (multiple × rated MVA), plus the cable' : inverter ? 'X″d × base MVA ÷ rated MVA, plus the cable' : 'X″d × base MVA ÷ rated MVA' });
    }
  }
  return out;
}

/** The fault at a board's busbar in per unit: the path impedance, its X/R, Ik″ = c · I_base ÷ Z and the peak ip = κ · √2 · Ik″. */
export interface PuFault { board: Board; kv: number; pu: PuValue; xr: number; ikKa: number; kappa: number; ipKa: number }
export function puFaultAt(project: Project, board: Board): PuFault {
  const base = lvBaseAt(project, board.id), z = impedanceToBoard(project, board.id), pu = toPu(z, base);
  const ikV = pu.z > 0 ? (C_MAX * base.ika) / pu.z : NaN, sum = inverterShares(project, board, z).reduce((a, x) => a + x.ka, 0); // the converter units (PV, battery, wind) add as current sources
  const kappa = peakFactor(pu.r, pu.x);
  return { board, kv: base.kv, pu, xr: pu.r > 0 ? pu.x / pu.r : Infinity, ikKa: ikV + sum, kappa, ipKa: kappa * Math.SQRT2 * ikV + Math.SQRT2 * sum };
}

/** The ohm method's Ik″ at the same busbar, for the identity check. */
export const ohmFaultKa = (project: Project, board: Board): number => faultWithUnits(project, board.id, impedanceToBoard(project, board.id)).ikKa;
