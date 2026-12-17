import type { Project } from '../types';
import type { EarthRiserBoard, EarthRiserLayout, RiserLane } from '../model/earthRiser';
import { cables, defaultCpcMm2 } from './cableTable';
import { evaluateEarthingAll, type EarthingResult } from './earthing';
import { runsOf } from './electrical';
import { busRiserOfBoard } from './busway';

/** IEC 60364-5-54 checks for the two shared earth riser conductors of a building:
 * the riser cable (bar to bar up the riser) and the LV room cable (LV room earth
 * bar to the riser). Per 543.1.4, a protective conductor common to several circuits
 * is sized for the most onerous circuit — max(Table 54.2, adiabatic). Panels on a busbar riser's tap-off are left out
 * (the busway's integral PE carries their faults and its Icw is checked), unless the riser is marked as having no
 * integral PE: those count by the adiabatic size only. */

export type EarthInsulation = 'pvc' | 'thermoset';

export const STANDARD_EARTH_SIZES = [16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630] as const;

export interface EarthRiserCheck {
  riserId: string;
  riserName: string;
  conductor: 'riser' | 'lvRoom' | 'layout';
  text: string;
  fittedMm2?: number;
  k: number;
  requiredMm2: number;
  suggestMm2: number;
  governing?: string;
  basis: 'table' | 'adiabatic';
  /** Panels left out because their busway's integral PE carries the fault. */
  buswayPanels?: number;
  status: 'ok' | 'warn' | 'bad';
  message: string;
}

const SIZE_RE = /(\d+(?:\.\d+)?)\s*mm/i;
// LSZH / LSOH alone may be thermoplastic (70 °C): only XLPE, EPR or a stated thermoset take the 250 °C limit (the PVC k is the safe side).
const THERMOSET_RE = /(xlpe|epr|thermoset)/i;

/** Parse conductor cross-section (mm²) and insulation family from a typed earth cable description. */
export function parseEarthCable(text: string): { mm2?: number; insulation: EarthInsulation } {
  const m = text.match(SIZE_RE);
  const n = m ? Number(m[1]) : NaN;
  const mm2 = Number.isFinite(n) && n > 0 ? n : undefined;
  const insulation: EarthInsulation = THERMOSET_RE.test(text) ? 'thermoset' : 'pvc';
  return { mm2, insulation };
}

/** Material factor k (IEC 60364-5-54 Annex A) for a separate insulated copper protective
 * conductor not bunched with cables: k = 226 × √ln((234.5 + θf) / (234.5 + θi)).
 * θf = 160 °C for PVC (140 °C when mm² > 300), 250 °C for thermoset (XLPE/EPR). */
export function kSeparateCpc(insulation: EarthInsulation, mm2?: number, ambientC = 30): number {
  const thetaI = Number.isFinite(ambientC) ? ambientC : 30;
  const thetaF = insulation === 'thermoset' ? 250 : mm2 !== undefined && mm2 > 300 ? 140 : 160;
  if (thetaI >= thetaF) return NaN;
  return 226 * Math.sqrt(Math.log((234.5 + thetaF) / (234.5 + thetaI)));
}

/** Minimum CPC size from IEC 60364-5-54 Table 54.2 for a line conductor total area (mm²).
 * Reuses defaultCpcMm2 within the cable table range; falls back to standard earth sizes
 * (or S/2 above 630 mm²) when parallel runs push S/2 past the 300 mm² cable table. */
export function table542Mm2(phaseMm2: number): number {
  if (!Number.isFinite(phaseMm2) || phaseMm2 <= 0) return 0;
  const table = cables();
  const maxCsa = table[table.length - 1]?.csaMm2 ?? 0;
  if (phaseMm2 <= 35 || phaseMm2 / 2 <= maxCsa) return defaultCpcMm2(phaseMm2);
  return STANDARD_EARTH_SIZES.find((s) => s >= phaseMm2 / 2) ?? phaseMm2 / 2;
}

/** Replace the first `<number> mm` in an earth cable description with `mm2`, or prefix `1C <mm2> mm² `. */
export function withEarthCableSize(text: string, mm2: number): string {
  if (SIZE_RE.test(text)) return text.replace(SIZE_RE, `${mm2} mm`);
  const trimmed = text.trim();
  return trimmed ? `1C ${mm2} mm² ${trimmed}` : `1C ${mm2} mm²`;
}

const suggestSize = (req: number): number =>
  req <= 0 ? 0 : STANDARD_EARTH_SIZES.find((s) => s >= req) ?? Math.ceil(req);

const fmtMm2 = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function checkConductor(
  project: Project,
  lane: RiserLane,
  conductor: 'riser' | 'lvRoom',
  text: string,
  panels: EarthRiserBoard[],
  byFeeder: Map<string, EarthingResult>,
  ambientC: number
): EarthRiserCheck | undefined {
  if (!panels.length) return undefined; // nothing earthed through this conductor (e.g. every panel on the LV room's floor)
  const label = conductor === 'riser' ? 'Riser cable' : 'LV room cable';
  const parsed = parseEarthCable(text);
  const k = kSeparateCpc(parsed.insulation, parsed.mm2, ambientC);

  let requiredMm2 = 0;
  let governing: string | undefined;
  let basis: 'table' | 'adiabatic' = 'table';
  let matched = 0;
  let buswayPanels = 0;

  for (const b of panels) {
    const bus = busRiserOfBoard(project, b.board);
    if (bus && !bus.noIntegralPe) { buswayPanels++; continue; }
    if (!b.feeder) continue;
    const r = byFeeder.get(b.feeder.id);
    if (!r) continue;
    // No integral PE: the earth riser cable is the panel's PE back to the source, sized by the adiabatic only (decision 2).
    const tab = !bus && b.feeder.cableCsaMm2 > 0 ? table542Mm2(b.feeder.cableCsaMm2 * runsOf(b.feeder)) : 0;
    const adiab = Number.isFinite(r.adiabaticWholeMm2) && Number.isFinite(k) && k > 0
      ? (r.adiabaticWholeMm2 * r.adiabaticK) / k
      : 0;
    const req = Math.max(tab, adiab);
    if (req <= 0) continue;
    matched++;
    if (req > requiredMm2) {
      requiredMm2 = req;
      governing = b.board.id;
      basis = adiab > tab ? 'adiabatic' : 'table';
    }
  }

  const suggestMm2 = suggestSize(requiredMm2);
  const base = {
    riserId: lane.id,
    riserName: lane.name,
    conductor,
    text,
    ...(parsed.mm2 !== undefined ? { fittedMm2: parsed.mm2 } : {}),
    k,
    requiredMm2,
    suggestMm2,
    ...(governing ? { governing } : {}),
    basis,
    ...(buswayPanels ? { buswayPanels } : {})
  };

  if (matched === 0 && buswayPanels === panels.length) {
    return { ...base, status: 'ok', message: `${label} ${lane.name}: every panel is on a busway with an integral PE — not sized from them` };
  }
  if (matched === 0) {
    return { ...base, status: 'warn', message: `${label} ${lane.name}: no panels with an earth fault result` };
  }
  const busNote = buswayPanels ? `; ${buswayPanels} on a busway with an integral PE left out` : '';
  const detail = `(${governing}, ${basis}, k ${Number.isFinite(k) ? k.toFixed(1) : '—'}${busNote})`;
  if (parsed.mm2 === undefined) {
    return {
      ...base,
      status: 'warn',
      message: `${label} ${lane.name}: cable size not readable — needs ${fmtMm2(requiredMm2)} mm² ${detail}, use ${suggestMm2} mm²`
    };
  }
  if (parsed.mm2 >= requiredMm2) {
    return {
      ...base,
      status: 'ok',
      message: `${label} ${lane.name}: ${parsed.mm2} mm² ≥ ${fmtMm2(requiredMm2)} mm² needed ${detail}`
    };
  }
  return {
    ...base,
    status: 'bad',
    message: `${label} ${lane.name}: ${parsed.mm2} mm² < ${fmtMm2(requiredMm2)} mm² needed ${detail} — use ${suggestMm2} mm²`
  };
}

const layoutWarn = (message: string): EarthRiserCheck => ({
  riserId: '',
  riserName: '',
  conductor: 'layout',
  text: '',
  k: 0,
  requiredMm2: 0,
  suggestMm2: 0,
  basis: 'table',
  status: 'warn',
  message
});

/** Check each riser's bar-to-bar cable and LV room cable against IEC 60364-5-54,
 * plus any layout warnings (panels without a level, on no riser, or on a non-serving riser). */
export function earthRiserChecks(
  project: Project,
  layout: EarthRiserLayout,
  results?: EarthingResult[]
): EarthRiserCheck[] {
  const out: EarthRiserCheck[] = [];

  if (!layout.empty) {
    const byFeeder = new Map((results ?? evaluateEarthingAll(project)).map((r) => [r.feeder.id, r]));
    for (const lane of layout.risers) {
      const served: EarthRiserBoard[] = [];
      const riserPanels: EarthRiserBoard[] = [];
      const lo = Math.max(0, lane.lo);
      const hi = Math.min(layout.floors.length - 1, lane.hi);
      for (let i = lo; i <= hi; i++) {
        const floor = layout.floors[i];
        const panels = floor.boards.filter((b) => !b.toBoard && b.riser === lane.id);
        served.push(...panels);
        if (floor.floor.key !== lane.lvFloor) riserPanels.push(...panels);
      }
      for (const c of [checkConductor(project, lane, 'riser', layout.tape, riserPanels, byFeeder, project.ambientC), checkConductor(project, lane, 'lvRoom', layout.lvRoomCable, served, byFeeder, project.ambientC)]) if (c) out.push(c);
    }
  }

  if (layout.notOnLevel.length) out.push(layoutWarn(`Not shown — no level in this building: ${layout.notOnLevel.join(', ')}`));
  if (layout.noRiser.length) out.push(layoutWarn(`Not shown — no riser serves their level: ${layout.noRiser.join(', ')}`));
  if (layout.wrongRiser.length) out.push(layoutWarn(`Chosen riser does not serve their level — earthed to the first riser that does: ${layout.wrongRiser.join(', ')}`));

  return out;
}
