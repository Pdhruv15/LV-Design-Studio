import { STUDY_DEFAULTS, settingsOf, type Board, type GridSource, type MvRelay, type Project, type RelayCurve, type Rmu } from '../types';
import { onMvSide } from '../diagram/mvArrangement';
import { boardVoltageV } from './boardVoltage';
import { faultWithUnits, impedanceToBoard, sourceAssumed } from './electrical';
import { gridFaultKa, rmuRecord, rmuSource } from './hvSupply';
import { meshGap, meshGridOf } from './mvMeshLevels';
import { minFaultAtBoardKa } from './minFault';
import { mvBusCases, type MvCheck } from './mvChecks';
import { scBoardFault, scNeedsSolver } from './scFromSld';
import { transformerPrimaryKv } from './transformerVoltage';

/** MV protection relay / fuse curve evaluation and grading checks (G1–G7) per RMU-fed transformer chain. */

const SQRT3 = Math.sqrt(3);

const pos = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const nonNeg = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const finitePos = (v: number | undefined): number | undefined => (pos(v) && v < 1e6 ? v : undefined);

const fmtA = (v: number): string => Math.round(v).toLocaleString('en-US');
const fmtKa = (v: number): string => v.toFixed(2);
const fmtS = (v: number): string => (Number.isFinite(v) ? String(+v.toFixed(2)) : '∞');
const fmtNum = (v: number): string => String(+v.toFixed(2));

type GradingSettings = Pick<typeof STUDY_DEFAULTS, 'gradingMarginRelayS' | 'gradingMarginFuseS' | 'inrushMultiple' | 'inrushTimeS'>;

/** The grading margins and transformer inrush settings; a blank or invalid one takes its default. */
export function gradingSettings(project: Project): GradingSettings {
  const s = settingsOf(project);
  const valid = (k: keyof GradingSettings): number => (pos(s[k]) ? s[k] : STUDY_DEFAULTS[k]);
  return {
    gradingMarginRelayS: valid('gradingMarginRelayS'),
    gradingMarginFuseS: valid('gradingMarginFuseS'),
    inrushMultiple: valid('inrushMultiple'),
    inrushTimeS: valid('inrushTimeS')
  };
}

/** IEC 60255-151 IDMT curve constants: t = TMS × k / ((I / Is)^α − 1). */
const CURVE_COEFFS: Record<Exclude<RelayCurve, 'DT'>, { k: number; alpha: number }> = {
  SI: { k: 0.14, alpha: 0.02 },
  VI: { k: 13.5, alpha: 1 },
  EI: { k: 80, alpha: 2 },
  LTI: { k: 120, alpha: 1 }
};

function idmtTimeS(
  curve: RelayCurve | undefined,
  pickupA: number | undefined,
  tms: number | undefined,
  currentA: number
): number | undefined {
  if (!pos(pickupA) || !pos(currentA)) return undefined;
  if (currentA <= pickupA) return undefined;
  const c: RelayCurve = curve ?? 'SI';
  if (c === 'DT') return nonNeg(tms) ? tms : undefined;
  if (!pos(tms)) return undefined;
  const { k, alpha } = CURVE_COEFFS[c];
  const denom = Math.pow(currentA / pickupA, alpha) - 1;
  return denom > 0 ? (tms * k) / denom : undefined;
}

/** Phase overcurrent relay operate time (s) per IEC 60255-151, with optional definite-time high-set stage.
 * Returns undefined when no stage operates (including I ≤ 1.0 × Is). */
export function relayTimeS(r: MvRelay, currentA: number): number | undefined {
  if (!pos(currentA)) return undefined;
  let t = idmtTimeS(r.curve, r.pickupA, r.tms, currentA);
  if (pos(r.highSetA) && currentA >= r.highSetA) {
    const delay = nonNeg(r.highSetDelayS) ? r.highSetDelayS : 0.05;
    t = t === undefined ? delay : Math.min(t, delay);
  }
  return t;
}

/** Earth-fault relay operate time (s) per IEC 60255-151, using `earthPickupA` / `earthCurve` / `earthTms`.
 * Falls back to `r.curve` (else 'SI') when `earthCurve` is omitted. */
export function relayEarthTimeS(r: MvRelay, currentA: number): number | undefined {
  return idmtTimeS(r.earthCurve ?? r.curve, r.earthPickupA, r.earthTms, currentA);
}

/** Sort valid positive fuse points by current ascending and drop duplicate currents. */
function validFusePoints(points?: { a: number; s: number }[]): { a: number; s: number }[] {
  if (!points?.length) return [];
  const sorted = points
    .filter((p) => pos(p.a) && pos(p.s))
    .sort((x, y) => x.a - y.a);
  const out: { a: number; s: number }[] = [];
  for (const p of sorted) {
    if (!out.length || p.a > out[out.length - 1].a) out.push(p);
  }
  return out;
}

/** Parse typed fuse curve points such as "200 : 10, 500 : 0.1". */
export function parseFusePoints(text: string): { a: number; s: number }[] | undefined {
  const pts: { a: number; s: number }[] = [];
  for (const part of text.split(/[,;]+/)) {
    const s = part.trim();
    if (!s) continue;
    const m = s.match(/^([0-9.eE+-]+)\s*[:=]\s*([0-9.eE+-]+)$/);
    if (!m) continue;
    const a = Number(m[1]);
    const t = Number(m[2]);
    if (pos(a) && pos(t)) pts.push({ a, s: t });
  }
  return pts.length ? pts : undefined;
}

/** Format typed fuse curve points for the text input, e.g. "200 : 10, 500 : 0.1". */
export function formatFusePoints(points?: { a: number; s: number }[]): string {
  return points?.length ? points.map((p) => `${p.a} : ${p.s}`).join(', ') : '';
}

/** MV fuse operating time (s).
 * With ≥ 2 typed manufacturer points, interpolates log-log and extrapolates along the end segments.
 * Otherwise uses a generic MV fuse approximation — NOT manufacturer data (confirm with published fuse
 * curves for final grading): t = 10 × (2.5 / m)^4 for m = I / In ≥ 2 (giving 10 s at 2.5 × In,
 * ~0.1 s at ~7.9 × In, ~0.01 s at ~14 × In), no operation (Infinity) below 2 × In, clamped to t ≥ 0.01 s. */
export function fuseTimeS(fuseA: number, currentA: number, points?: { a: number; s: number }[]): number {
  if (!pos(currentA)) return Infinity;
  const pts = validFusePoints(points);
  if (pts.length >= 2) {
    let i = 0;
    if (currentA >= pts[pts.length - 1].a) {
      i = pts.length - 2;
    } else if (currentA > pts[0].a) {
      while (i < pts.length - 2 && currentA > pts[i + 1].a) i++;
    }
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const frac = (Math.log(currentA) - Math.log(p0.a)) / (Math.log(p1.a) - Math.log(p0.a));
    const t = Math.exp(Math.log(p0.s) + frac * (Math.log(p1.s) - Math.log(p0.s)));
    return Math.max(0.01, t);
  }
  if (!pos(fuseA)) return Infinity;
  const m = currentA / fuseA;
  if (m < 2) return Infinity;
  return Math.max(0.01, 10 * Math.pow(2.5 / m, 4));
}

/** LV main breaker clearing time (s) at an LV fault current:
 * - instantaneous release (numeric `iiMultiple` and I ≥ Ii × Ir) → 0.02 s
 * - short-time release (`isdMultiple` and I ≥ Isd × Ir) → `tsdS` (default 0.1 s)
 * - otherwise undefined (long-time region; not graded).
 * Ir = board rating × (`protection.irSetting` ?? 1). */
export function lvBreakerTimeAtS(board: Board, lvCurrentA: number): number | undefined {
  const inc = board.incomerBreaker;
  const rating = board.ratedCurrentA ?? (!board.upstreamId ? board.supply?.ratingA : undefined);
  if (!inc || !pos(rating) || !pos(lvCurrentA)) return undefined;
  const ir = rating * (pos(board.protection?.irSetting) ? board.protection!.irSetting! : 1);
  if (typeof inc.iiMultiple === 'number' && pos(inc.iiMultiple) && lvCurrentA >= inc.iiMultiple * ir) {
    return 0.02;
  }
  if (pos(inc.isdMultiple) && lvCurrentA >= inc.isdMultiple * ir) {
    return nonNeg(inc.tsdS) ? inc.tsdS : 0.1;
  }
  return undefined;
}

export interface GradingBoardFaults {
  ikMaxKa?: number;
  ikMinKa?: number;
}

export interface MvGradingChain {
  board: Board;
  rmu: Rmu;
  grid?: GridSource;
  tx: {
    kva: number;
    flcMvA: number;
    lvKv: number;
    mvKv: number;
    vector: string;
  };
  faults: {
    lvMaxKaAtMv?: number;
    lvMinKaAtMv?: number;
    mvBusMaxKa?: number;
  };
  checks: MvGradingCheck[];
}

/** A grading check with the report columns: device(s), current it is checked at, value and limit. */
export interface MvGradingCheck extends MvCheck {
  device: string;
  at: string;
  value: string;
  limit: string;
}

function hasPhaseRelay(r: MvRelay | undefined): r is MvRelay {
  if (!r) return false;
  const hasIdmt = pos(r.pickupA) && ((r.curve === 'DT' && nonNeg(r.tms)) || pos(r.tms));
  return hasIdmt || pos(r.highSetA);
}

function hasEarthRelayTime(r: MvRelay | undefined): r is MvRelay {
  if (!r || !pos(r.earthPickupA)) return false;
  const curve = r.earthCurve ?? r.curve ?? 'SI';
  return curve === 'DT' ? nonNeg(r.earthTms) : pos(r.earthTms);
}

export function boardGridId(project: Project, board: Board): string | undefined {
  const rmu = board.rmu?.trim();
  return rmu ? rmuSource(project, rmu)?.id : project.gridSources?.[0]?.id;
}

function lvBusFaultsKa(
  project: Project,
  board: Board,
  results?: Partial<Record<string, GradingBoardFaults>>
): { lvMaxKa?: number; lvMinKa?: number } {
  const given = results?.[board.id];
  if (given && (pos(given.ikMaxKa) || pos(given.ikMinKa))) {
    return { lvMaxKa: finitePos(given.ikMaxKa), lvMinKa: finitePos(given.ikMinKa) };
  }
  if (scNeedsSolver(project)) {
    const r = scBoardFault(project, board.id);
    return { lvMaxKa: finitePos(r?.ikMaxKa), lvMinKa: finitePos(r?.ikMinKa) };
  }
  const assumed = sourceAssumed(project, board.id);
  const lvMaxKa = assumed ? undefined : finitePos(faultWithUnits(project, board.id, impedanceToBoard(project, board.id)).ikKa);
  const lvMinKa = assumed ? undefined : finitePos(minFaultAtBoardKa(project, board.id));
  return { lvMaxKa, lvMinKa };
}

function mvBusMaxKaOf(project: Project, grid: GridSource | undefined): number | undefined {
  if (!grid) return undefined;
  const cases = mvBusCases(project, grid);
  if (cases.length > 0) {
    return finitePos(Math.max(...cases.map((c) => c.ikMaxKa)));
  }
  return finitePos(gridFaultKa(grid));
}

function gradingPairCheck(
  label: string,
  upName: string,
  downName: string,
  tUp: number | undefined,
  tDown: number | undefined,
  margin: number,
  faultKa: number,
  askOperator: boolean,
  device: string
): MvGradingCheck {
  const suffix = askOperator ? ' — ask the network operator' : '';
  const cols = { device, at: `${fmtKa(faultKa)} kA`, limit: `≥ ${fmtS(margin)} s` };
  const downFinite = tDown !== undefined && Number.isFinite(tDown);
  const upFinite = tUp !== undefined && Number.isFinite(tUp);
  if (upFinite && downFinite) {
    const diff = tUp - tDown;
    const ok = diff >= margin - 1e-9;
    return {
      label,
      ...cols,
      value: `${fmtS(tUp)} − ${fmtS(tDown)} = ${fmtS(diff)} s${ok ? '' : suffix}`,
      status: ok ? 'ok' : 'bad',
      text: `${upName} ${fmtS(tUp)} s − ${downName} ${fmtS(tDown)} s = ${fmtS(diff)} s (${ok ? '≥' : '<'} ${fmtS(margin)} s) at ${fmtKa(faultKa)} kA${ok ? '' : suffix}`
    };
  }
  if (upFinite && !downFinite) {
    return {
      label,
      ...cols,
      value: `${fmtS(tUp)} s · ${downName} no trip${suffix}`,
      status: 'bad',
      text: `${upName} ${fmtS(tUp)} s, ${downName} no trip at ${fmtKa(faultKa)} kA${suffix}`
    };
  }
  return {
    label,
    ...cols,
    value: `${upName} no trip${suffix}`,
    status: 'bad',
    text: `${upName} no trip at ${fmtKa(faultKa)} kA${suffix}`
  };
}

/** MV grading chains and checks (G1–G7), one chain per main board on the MV side with an RMU and transformer.
 * Only checks whose devices and data are present are returned. */
export function mvGradingChains(
  project: Project,
  results?: Partial<Record<string, GradingBoardFaults>>
): MvGradingChain[] {
  const settings = gradingSettings(project);
  const mvMains = project.boards.filter((b) => onMvSide(b) && pos(b.sourceKva));

  // Total MV FLC per grid source (for G5 incomer relay pick-up check).
  const gridFlcSum = new Map<string, number>();
  for (const b of mvMains) {
    const gid = boardGridId(project, b);
    if (!gid) continue;
    const mvKv = transformerPrimaryKv(project, b);
    const flc = b.sourceKva! / (SQRT3 * mvKv);
    gridFlcSum.set(gid, (gridFlcSum.get(gid) ?? 0) + flc);
  }

  const chains: MvGradingChain[] = [];
  for (const board of mvMains) {
    const rmuName = board.rmu?.trim();
    if (!rmuName) continue;
    const rmu: Rmu = rmuRecord(project, rmuName) ?? { name: rmuName };
    const grid = rmuSource(project, rmuName);
    const kva = board.sourceKva!;
    const lvKv = boardVoltageV(project, board.id) / 1000;
    const mvKv = transformerPrimaryKv(project, board);
    const flcMvA = kva / (SQRT3 * mvKv);
    const vector = board.vectorGroup ?? 'Dyn11';

    const { lvMaxKa, lvMinKa } = lvBusFaultsKa(project, board, results);
    const lvMaxKaAtMv = lvMaxKa !== undefined ? lvMaxKa * (lvKv / mvKv) : undefined;
    const lvMinKaAtMv = lvMinKa !== undefined ? lvMinKa * (lvKv / mvKv) : undefined;
    // On a mesh the level at the RMU is the mesh's own.
    const mesh = meshGridOf(project, rmuName);
    const mvBusMaxKa = mesh ? finitePos(gridFaultKa(mesh)) : mvBusMaxKaOf(project, grid);

    const teeRelay = rmu.tOff === 'vcb' ? rmu.relay : undefined;
    const teeIsRelay = rmu.tOff === 'vcb' && hasPhaseRelay(teeRelay);
    const teeIsFuse = rmu.tOff === 'fuse' && (pos(rmu.fuseA) || validFusePoints(rmu.fusePoints).length >= 2);
    const teeKind: 'relay' | 'fuse' | undefined = teeIsRelay ? 'relay' : teeIsFuse ? 'fuse' : undefined;

    const teeTimeAt = (currentA: number): number => {
      if (teeKind === 'relay') return relayTimeS(teeRelay!, currentA) ?? Infinity;
      if (teeKind === 'fuse') return fuseTimeS(rmu.fuseA ?? 0, currentA, rmu.fusePoints);
      return Infinity;
    };

    const checks: MvGradingCheck[] = [];
    const teeDev = `${rmu.name} tee-off ${teeKind === 'fuse' ? 'fuse' : 'relay'}`;
    const incDev = 'MV incomer';
    const upDev = `${grid?.name ?? 'Grid'} upstream`;

    // G1 Transformer inrush (tee-off relay or fuse).
    if (teeKind && flcMvA > 0) {
      const iInrush = settings.inrushMultiple * flcMvA;
      const t = teeTimeAt(iInrush);
      const ok = t > settings.inrushTimeS;
      const timeStr = Number.isFinite(t) ? `${fmtS(t)} s` : 'no trip';
      checks.push({
        label: 'G1 Transformer inrush',
        device: teeDev,
        at: `${fmtA(iInrush)} A (${fmtNum(settings.inrushMultiple)} × FLC)`,
        value: timeStr,
        limit: `> ${fmtS(settings.inrushTimeS)} s`,
        status: ok ? 'ok' : 'bad',
        text: `${fmtA(iInrush)} A (${fmtNum(settings.inrushMultiple)} × FLC): ${timeStr} (${ok ? '>' : '≤'} ${fmtS(settings.inrushTimeS)} s)`
      });
    }

    // G2 Through-fault: tee-off time at LV max fault referred to MV ≤ 2 s.
    if (teeKind && lvMaxKaAtMv !== undefined) {
      const iFault = lvMaxKaAtMv * 1000;
      const t = teeTimeAt(iFault);
      const ok = Number.isFinite(t) && t <= 2 + 1e-9;
      const timeStr = Number.isFinite(t) ? `${fmtS(t)} s` : 'no trip';
      checks.push({
        label: 'G2 Through-fault',
        device: teeDev,
        at: `${fmtKa(lvMaxKaAtMv)} kA (LV terminals)`,
        value: timeStr,
        limit: '≤ 2 s',
        status: ok ? 'ok' : 'bad',
        text: `${fmtKa(lvMaxKaAtMv)} kA (${fmtA(iFault)} A): ${timeStr} (${ok ? '≤' : '>'} 2 s)`
      });
    }

    // G3 MV against LV main breaker (skip when LV breaker time is undefined).
    if (teeKind && lvMaxKa !== undefined && lvMaxKaAtMv !== undefined) {
      const tLv = lvBreakerTimeAtS(board, lvMaxKa * 1000);
      if (tLv !== undefined) {
        const tMv = teeTimeAt(lvMaxKaAtMv * 1000);
        const margin = settings.gradingMarginFuseS;
        const diff = Number.isFinite(tMv) ? tMv - tLv : Infinity;
        const ok = diff >= margin - 1e-9;
        checks.push({
          label: 'G3 MV against LV breaker',
          device: `${teeDev} / ${board.id} main breaker`,
          at: `${fmtKa(lvMaxKaAtMv)} kA`,
          value: Number.isFinite(tMv) ? `${fmtS(tMv)} − ${fmtS(tLv)} = ${fmtS(diff)} s` : `MV no trip · LV ${fmtS(tLv)} s`,
          limit: `≥ ${fmtS(margin)} s`,
          status: ok ? 'ok' : 'bad',
          text: Number.isFinite(tMv)
            ? `MV ${fmtS(tMv)} s − LV ${fmtS(tLv)} s = ${fmtS(diff)} s (${ok ? '≥' : '<'} ${fmtS(margin)} s) at ${fmtKa(lvMaxKaAtMv)} kA`
            : `MV no trip − LV ${fmtS(tLv)} s (≥ ${fmtS(margin)} s) at ${fmtKa(lvMaxKaAtMv)} kA`
        });
      }
    }

    // G4 Grading at mvBusMaxKa.
    const incRelay = grid?.incomerRelay;
    const hasInc = hasPhaseRelay(incRelay);
    const upRelay = grid?.upstreamRelay;
    const hasUp = hasPhaseRelay(upRelay);

    // On a mesh the current through these pairs depends on the path: they are not graded.
    const notGraded = (label: string, device: string) => checks.push({ label, device, at: '—', value: 'not graded on a mesh', limit: '—', status: 'warn', text: 'not graded on a mesh' });
    if (mesh) {
      if (hasInc && teeKind) notGraded('G4 Grading (incomer / tee-off)', `${incDev} / ${teeDev}`);
      if (hasUp && (hasInc || teeKind)) notGraded(hasInc ? 'G4 Grading (upstream / incomer)' : 'G4 Grading (upstream / tee-off)', `${upDev} / ${hasInc ? incDev : teeDev}`);
    } else if (mvBusMaxKa !== undefined) {
      const iMv = mvBusMaxKa * 1000;
      if (hasInc && teeKind) {
        const margin = teeKind === 'fuse' ? settings.gradingMarginFuseS : settings.gradingMarginRelayS;
        checks.push(gradingPairCheck(
          'G4 Grading (incomer / tee-off)',
          'Incomer',
          'tee-off',
          relayTimeS(incRelay!, iMv),
          teeTimeAt(iMv),
          margin,
          mvBusMaxKa,
          false,
          `${incDev} / ${teeDev}`
        ));
      }
      if (hasUp && (hasInc || teeKind)) {
        const useInc = hasInc;
        const margin = !useInc && teeKind === 'fuse' ? settings.gradingMarginFuseS : settings.gradingMarginRelayS;
        const tDown = useInc ? relayTimeS(incRelay!, iMv) : teeTimeAt(iMv);
        checks.push(gradingPairCheck(
          useInc ? 'G4 Grading (upstream / incomer)' : 'G4 Grading (upstream / tee-off)',
          'Upstream',
          useInc ? 'incomer' : 'tee-off',
          relayTimeS(upRelay!, iMv),
          tDown,
          margin,
          mvBusMaxKa,
          true,
          `${upDev} / ${useInc ? incDev : teeDev}`
        ));
      }
    }

    const gap = meshGap(mesh, 'min'), minGap = gap ? `; minimum fault not checked: ${gap}` : '';
    // G5 Pick-up (relays): pickupA ≥ 1.2 × FLC and lvMinKaAtMv × 1000 ≥ 1.5 × pickupA.
    if (rmu.tOff === 'vcb' && pos(teeRelay?.pickupA)) {
      const pickup = teeRelay!.pickupA!;
      const minPickup = 1.2 * flcMvA;
      const loadOk = pickup >= minPickup - 1e-9;
      if (lvMinKaAtMv !== undefined) {
        const minFaultA = lvMinKaAtMv * 1000;
        const sensOk = minFaultA >= 1.5 * pickup - 1e-9;
        const ok = loadOk && sensOk;
        checks.push({
          label: hasInc ? 'G5 Pick-up (tee-off)' : 'G5 Pick-up',
          device: teeDev,
          at: `I> ${fmtA(pickup)} A`,
          value: `${fmtNum(pickup / flcMvA)} × FLC · min fault ${fmtNum(minFaultA / pickup)} × I>`,
          limit: '≥ 1.2 × · ≥ 1.5 ×',
          status: ok ? 'ok' : 'bad',
          text: `I> ${fmtA(pickup)} A (${loadOk ? '≥' : '<'} ${fmtA(minPickup)} A [1.2 × FLC]), Ik min ${fmtA(minFaultA)} A (${sensOk ? '≥' : '<'} ${fmtA(1.5 * pickup)} A [1.5 × I>])`
        });
      } else {
        checks.push({
          label: hasInc ? 'G5 Pick-up (tee-off)' : 'G5 Pick-up',
          device: teeDev,
          at: `I> ${fmtA(pickup)} A`,
          value: `${fmtNum(pickup / flcMvA)} × FLC`,
          limit: '≥ 1.2 ×',
          status: !loadOk ? 'bad' : minGap ? 'warn' : 'ok',
          text: `I> ${fmtA(pickup)} A (${loadOk ? '≥' : '<'} ${fmtA(minPickup)} A [1.2 × FLC])${minGap}`
        });
      }
    }
    if (grid && pos(incRelay?.pickupA)) {
      const pickup = incRelay!.pickupA!;
      const sumFlc = gridFlcSum.get(grid.id) ?? flcMvA;
      const minPickup = 1.2 * sumFlc;
      const loadOk = pickup >= minPickup - 1e-9;
      if (lvMinKaAtMv !== undefined) {
        const minFaultA = lvMinKaAtMv * 1000;
        const sensOk = minFaultA >= 1.5 * pickup - 1e-9;
        const ok = loadOk && sensOk;
        checks.push({
          label: 'G5 Pick-up (incomer)',
          device: incDev,
          at: `I> ${fmtA(pickup)} A`,
          value: `${fmtNum(pickup / sumFlc)} × FLC · min fault ${fmtNum(minFaultA / pickup)} × I>`,
          limit: '≥ 1.2 × · ≥ 1.5 ×',
          status: ok ? 'ok' : 'bad',
          text: `I> ${fmtA(pickup)} A (${loadOk ? '≥' : '<'} ${fmtA(minPickup)} A [1.2 × FLC]), Ik min ${fmtA(minFaultA)} A (${sensOk ? '≥' : '<'} ${fmtA(1.5 * pickup)} A [1.5 × I>])`
        });
      } else {
        checks.push({
          label: 'G5 Pick-up (incomer)',
          device: incDev,
          at: `I> ${fmtA(pickup)} A`,
          value: `${fmtNum(pickup / sumFlc)} × FLC`,
          limit: '≥ 1.2 ×',
          status: !loadOk ? 'bad' : minGap ? 'warn' : 'ok',
          text: `I> ${fmtA(pickup)} A (${loadOk ? '≥' : '<'} ${fmtA(minPickup)} A [1.2 × FLC])${minGap}`
        });
      }
    }

    // G6 Fuse rating: 1.5 × FLC ≤ fuseA ≤ 2.5 × FLC → ok else warn.
    if (rmu.tOff === 'fuse' && pos(rmu.fuseA)) {
      const lo = 1.5 * flcMvA;
      const hi = 2.5 * flcMvA;
      const ok = rmu.fuseA >= lo - 1e-9 && rmu.fuseA <= hi + 1e-9;
      checks.push({
        label: 'G6 Fuse rating',
        device: teeDev,
        at: `FLC ${fmtNum(flcMvA)} A`,
        value: `${fmtA(rmu.fuseA)} A = ${fmtNum(rmu.fuseA / flcMvA)} × FLC`,
        limit: `${fmtA(lo)}–${fmtA(hi)} A`,
        status: ok ? 'ok' : 'warn',
        text: `${fmtA(rmu.fuseA)} A (${ok ? 'within' : 'outside'} ${fmtA(lo)}–${fmtA(hi)} A, 1.5–2.5 × FLC)`
      });
    }

    // G7 Earth fault: with earthFaultA and earthPickupA.
    // Note: Dyn transformers isolate LV earth faults from the MV side; no LV comparison is made.
    if (grid && pos(grid.earthFaultA)) {
      const efA = grid.earthFaultA;
      const maxPickup = 0.3 * efA;
      const isDyn = /^d/i.test(vector.trim());
      const dynNote = isDyn ? ' · Dyn: LV earth faults not seen on MV' : '';

      const teeEarth = rmu.tOff === 'vcb' && pos(teeRelay?.earthPickupA) ? teeRelay : undefined;
      const incEarth = pos(incRelay?.earthPickupA) ? incRelay : undefined;
      const upEarth = pos(upRelay?.earthPickupA) ? upRelay : undefined;

      if (teeEarth) {
        const ok = teeEarth.earthPickupA! <= maxPickup + 1e-9;
        checks.push({
          device: teeDev,
          at: `Ie> ${fmtA(teeEarth.earthPickupA!)} A`,
          value: `${fmtNum(100 * teeEarth.earthPickupA! / efA)} % of ${fmtA(efA)} A`,
          limit: '≤ 30 %',
          label: incEarth || upEarth ? 'G7 Earth fault pick-up (tee-off)' : 'G7 Earth fault pick-up',
          status: ok ? 'ok' : 'bad',
          text: `Ie> ${fmtA(teeEarth.earthPickupA!)} A (${ok ? '≤' : '>'} ${fmtA(maxPickup)} A, 30 % of ${fmtA(efA)} A)${dynNote}`
        });
      }
      if (incEarth) {
        const ok = incEarth.earthPickupA! <= maxPickup + 1e-9;
        checks.push({
          device: incDev,
          at: `Ie> ${fmtA(incEarth.earthPickupA!)} A`,
          value: `${fmtNum(100 * incEarth.earthPickupA! / efA)} % of ${fmtA(efA)} A`,
          limit: '≤ 30 %',
          label: 'G7 Earth fault pick-up (incomer)',
          status: ok ? 'ok' : 'bad',
          text: `Ie> ${fmtA(incEarth.earthPickupA!)} A (${ok ? '≤' : '>'} ${fmtA(maxPickup)} A, 30 % of ${fmtA(efA)} A)`
        });
      }
      if (upEarth) {
        const ok = upEarth.earthPickupA! <= maxPickup + 1e-9;
        checks.push({
          device: upDev,
          at: `Ie> ${fmtA(upEarth.earthPickupA!)} A`,
          value: `${fmtNum(100 * upEarth.earthPickupA! / efA)} % of ${fmtA(efA)} A`,
          limit: '≤ 30 %',
          label: 'G7 Earth fault pick-up (upstream)',
          status: ok ? 'ok' : 'bad',
          text: `Ie> ${fmtA(upEarth.earthPickupA!)} A (${ok ? '≤' : '>'} ${fmtA(maxPickup)} A, 30 % of ${fmtA(efA)} A)`
        });
      }

      const margin = settings.gradingMarginRelayS;
      const teeEarthTimed = hasEarthRelayTime(teeEarth);
      const incEarthTimed = hasEarthRelayTime(incEarth);
      const upEarthTimed = hasEarthRelayTime(upEarth);

      if (incEarthTimed && teeEarthTimed) {
        checks.push(gradingPairCheck(
          'G7 Earth grading (incomer / tee-off)',
          'Incomer',
          'tee-off',
          relayEarthTimeS(incEarth!, efA),
          relayEarthTimeS(teeEarth!, efA),
          margin,
          efA / 1000,
          false,
          `${incDev} / ${teeDev}`
        ));
      }
      if (upEarthTimed && (incEarthTimed || teeEarthTimed)) {
        const useInc = incEarthTimed;
        checks.push(gradingPairCheck(
          useInc ? 'G7 Earth grading (upstream / incomer)' : 'G7 Earth grading (upstream / tee-off)',
          'Upstream',
          useInc ? 'incomer' : 'tee-off',
          relayEarthTimeS(upEarth!, efA),
          relayEarthTimeS(useInc ? incEarth! : teeEarth!, efA),
          margin,
          efA / 1000,
          true,
          `${upDev} / ${useInc ? incDev : teeDev}`
        ));
      }
    }

    chains.push({
      board,
      rmu,
      grid,
      tx: { kva, flcMvA, lvKv, mvKv, vector },
      faults: { lvMaxKaAtMv, lvMinKaAtMv, mvBusMaxKa },
      checks
    });
  }

  return chains;
}
