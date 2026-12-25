import type { Feeder, Project } from '../types';
import { evaluateFeeder, runsOf, type FeederResult, type Status } from './electrical';
import { cables } from './cableTable';
import { breakerRatings, icuSteps } from './sizing';
import { fmtFixed } from '../util/format';

/** Quick fixes for a circuit that fails a check: the smallest change that
 * makes it pass, each checked with the same calculation before it's offered. */
export interface QuickFix { label: string; patch: Partial<Feeder>; after: FeederResult }

const rank = { ok: 0, warn: 1, bad: 2 } as const;

/** Overall status as a patch can change it: with an assumed fault level the breaking capacity stays "not verified"
 * whatever the patch, so it is left out. */
export function patchStatus(r: FeederResult): Status {
  if (!r.faultAssumed) return r.status;
  const rest: Status[] = [r.vdStatus, r.ampacityStatus, r.protectionStatus, r.loadingPct > 100 ? 'bad' : r.loadingPct > 85 ? 'warn' : 'ok', r.limits?.status ?? 'ok', r.motorTrip?.status ?? 'ok'];
  return rest.includes('bad') ? 'bad' : rest.includes('warn') ? 'warn' : 'ok';
}

/** A motor whose start can trip its breaker, in words. */
export const motorTripText = (m: { startA: number; noTripA: number }) => `Breaker can trip while the motor starts: start ${fmtFixed(m.startA, 0)} A, breaker sure to hold only below ${fmtFixed(m.noTripA, 0)} A`;

/** Why a circuit fails, in words. */
export function failReasons(project: Project, r: FeederResult): string[] {
  const f = r.feeder, out: string[] = [], ibB = r.breakerIb ?? r.ib, ratio = r.breakerRatio ?? 1;
  if (r.rating.missing) out.push(`Cable data required: ${r.rating.missing}`);
  else if (r.ampacityStatus === 'bad') out.push(`Cable too small: Iz ${fmtFixed(r.ampacity, 1)} A < Ib ${fmtFixed(r.ib, 1)} A`);
  if (ibB > f.breakerRatingA) out.push(`Breaker too small: Ib ${fmtFixed(ibB, 1)} A > In ${f.breakerRatingA} A`);
  else if (r.protectionStatus === 'bad' && !r.rating.missing) out.push(`Cable not protected: In ${ratio === 1 ? f.breakerRatingA : fmtFixed(f.breakerRatingA / ratio, 1)} A > Iz ${fmtFixed(r.ampacity, 1)} A`);
  if (r.vdStatus !== 'ok') out.push(`Voltage drop ${fmtFixed(r.vdTotalPct, 2)} % (limit ${project.vdLimitPct} %)`);
  if (r.icuStatus === 'bad') out.push(`Breaking capacity: Icu ${f.breakerIcuKa} kA < fault ${fmtFixed(r.breakerFaultKA, 2)} kA`);
  else if (r.faultAssumed) out.push('Breaking capacity not verified: source fault level assumed');
  if (r.limits?.status === 'bad') out.push(r.limits.message);
  if (r.motorTrip && r.motorTrip.status !== 'ok') out.push(motorTripText(r.motorTrip));
  return out;
}

export function quickFixes(project: Project, f: Feeder): QuickFix[] {
  const now = evaluateFeeder(project, f);
  if (patchStatus(now) === 'ok') return [];
  const out: QuickFix[] = [];
  const tryPatch = (label: string, patch: Partial<Feeder>) => {
    const after = evaluateFeeder(project, { ...f, ...patch });
    if (rank[patchStatus(after)] < rank[patchStatus(now)] && !out.some((x) => x.label === label)) out.push({ label, patch, after });
    return after;
  };
  // Breaker: the next rating at or above Ib (and its cable, if In then exceeds Iz).
  const ibB = now.breakerIb ?? now.ib, ratio = now.breakerRatio ?? 1;
  if (ibB > f.breakerRatingA) {
    const In = breakerRatings().find((a) => a >= ibB);
    if (In) {
      const a = tryPatch(`Breaker ${In} A`, { breakerRatingA: In });
      if (patchStatus(a) !== 'ok') {
        const c = cables().find((c) => c.csaMm2 > f.cableCsaMm2 && patchStatus(evaluateFeeder(project, { ...f, breakerRatingA: In, cableCsaMm2: c.csaMm2, cpcMm2: undefined })) === 'ok');
        if (c) tryPatch(`Breaker ${In} A + cable ${c.csaMm2} mm²`, { breakerRatingA: In, cableCsaMm2: c.csaMm2, cpcMm2: undefined });
      }
    }
  }
  // Breaker down: In between Ib and the cable's Iz (cable not protected), within the authority's limit for the cable.
  if (ibB <= f.breakerRatingA && (f.breakerRatingA / ratio > now.ampacity || now.limits?.status === 'bad')) {
    const In = [...breakerRatings()].reverse().find((a) => a >= ibB && a / ratio <= now.ampacity && a < f.breakerRatingA &&
      evaluateFeeder(project, { ...f, breakerRatingA: a }).limits?.status !== 'bad');
    if (In) tryPatch(`Breaker ${In} A`, { breakerRatingA: In });
  }
  // Motor start: the next breaker that holds the starting current, with the cable it needs.
  if (now.motorTrip && now.motorTrip.status !== 'ok') {
    const In = breakerRatings().find((a) => a > f.breakerRatingA && evaluateFeeder(project, { ...f, breakerRatingA: a }).motorTrip?.status === 'ok');
    if (In && patchStatus(tryPatch(`Breaker ${In} A`, { breakerRatingA: In })) !== 'ok') {
      const c = cables().find((c) => c.csaMm2 > f.cableCsaMm2 && patchStatus(evaluateFeeder(project, { ...f, breakerRatingA: In, cableCsaMm2: c.csaMm2, cpcMm2: undefined })) === 'ok');
      if (c) tryPatch(`Breaker ${In} A + cable ${c.csaMm2} mm²`, { breakerRatingA: In, cableCsaMm2: c.csaMm2, cpcMm2: undefined });
    }
  }
  // Cable: the smallest larger size that passes (current, protection, voltage drop).
  const bigger = cables().find((c) => c.csaMm2 > f.cableCsaMm2 && patchStatus(evaluateFeeder(project, { ...f, cableCsaMm2: c.csaMm2, cpcMm2: undefined })) === 'ok');
  if (bigger) tryPatch(`Cable ${bigger.csaMm2} mm²`, { cableCsaMm2: bigger.csaMm2, cpcMm2: undefined });
  // A parallel run (large cables, long runs).
  if (f.cableCsaMm2 >= 95 || now.vdStatus !== 'ok') tryPatch(`${runsOf(f) + 1} cables in parallel`, { parallel: runsOf(f) + 1 });
  // Breaking capacity: the next Icu at or above the fault level (never for an assumed fault level).
  if (now.icuStatus === 'bad') { const icu = icuSteps().find((k) => k >= now.breakerFaultKA); if (icu) tryPatch(`Breaker Icu ${icu} kA`, { breakerIcuKa: icu }); }
  return out.sort((a, b) => rank[patchStatus(a.after)] - rank[patchStatus(b.after)]).slice(0, 4);
}
