import type { Feeder, StarterType } from '../types';
import { breakerTypeOf } from '../calc/earthing';
import { hasNoRcd, isRcbo } from '../calc/loadSchedule';
import { isMotor, starterInfo, starterOf } from '../calc/motor';

/** Boxed devices drawn on a feeder in the SLD: the motor starter and the earth leakage device. */
export interface SldDevices {
  starter?: string; // box label: DOL, S/D, SS, VFD
  starterType?: StarterType;
  elcb?: { label: string; ma?: number };
  extras: string[]; // UVR, TIMER — set from the load schedule remarks
}

const STARTER_WORDS: [RegExp, Feeder['starter']][] = [
  [/\bDOL\b/i, 'DOL'], [/\b(S\/D|STAR[- ]?DELTA|SD)\b/i, 'SD'], [/\b(SOFT[- ]?STARTER|SS)\b/i, 'SS'], [/\bVFD\b/i, 'VFD']
];

/**
 * What to box on a feeder. The feeder's own settings give the defaults (motor starter, earth leakage
 * rating); the load schedule remarks override them, e.g. "ELCB 30mA", "RCBO 100mA", "VFD", "S/D",
 * or "NO ELCB" / "NO STARTER" to suppress one; "UVR" and "TIMER" add those boxes.
 */
export function sldDevices(f: Feeder): SldDevices {
  const remarks = f.remarks ?? '';
  const out: SldDevices = { extras: [] };
  if (/\bUVR\b/i.test(remarks)) out.extras.push('UVR');
  if (/\bTIMER\b/i.test(remarks)) out.extras.push('TIMER');

  let starter = isMotor(f) ? starterOf(f) : undefined;
  if (/\bNO\s+STARTER\b/i.test(remarks)) starter = undefined;
  else for (const [re, s] of STARTER_WORDS) if (s && re.test(remarks)) { starter = s; break; }
  if (starter) { out.starter = starterInfo(starter).short; out.starterType = starter; }

  const m = remarks.match(/\b(ELCB|RCCB|RCBO|RCD|ELR)\b(?:\s*[-:@]?\s*(\d+(?:\.\d+)?)\s*mA)?/i);
  if (/\bNO\s+(ELCB|RCCB|RCBO|RCD)\b/i.test(remarks) || hasNoRcd(f)) return out;
  if (m) {
    const ma = m[2] ? Number(m[2]) : f.rcdMa;
    out.elcb = { label: m[1].toUpperCase() === 'ELR' ? 'ELR' : m[1].toUpperCase(), ma };
  } else if (isRcbo(f)) out.elcb = { label: f.rcboKind === 'addon' ? 'RCD' : 'RCBO', ma: f.rcdMa };
  else if (f.rcdMa) out.elcb = { label: 'ELCB', ma: f.rcdMa };
  return out;
}

export type SwitchKind = 'breaker' | 'acb' | 'isolator' | 'nonauto';

export const switchKindOf = (f: Feeder): SwitchKind =>
  f.device === 'ISOL' ? 'isolator' : f.device === 'ACB' || breakerTypeOf(f) === 'ACB' ? 'acb' : 'breaker';

export type SwitchSymbol = 'cb' | 'acb' | 'nonauto' | 'isolator' | 'rcbo';
const SWITCH_SYM: Record<SwitchKind, SwitchSymbol> = { breaker: 'cb', acb: 'acb', isolator: 'isolator', nonauto: 'nonauto' };

/** Symbol in a feeder's switching slot: an RCBO (breaker or switch-disconnector)
 * only when the earth leakage is written as RCBO; every other earth leakage
 * (ELCB, RCCB, RCD, ELR) is drawn as the ELCB unit under the breaker's text,
 * so the slot keeps the plain switch. An ACB keeps its own symbol. */
export function feederSwitchOf(f: Feeder): SwitchSymbol {
  const kind = switchKindOf(f);
  return sldDevices(f).elcb?.label === 'RCBO' && (kind === 'breaker' || kind === 'isolator') ? 'rcbo' : SWITCH_SYM[kind];
}

/** True when the feeder's switching symbol already shows its earth leakage protection (an RCBO). */
export const rcdInSwitch = (f: Feeder) => feederSwitchOf(f) === 'rcbo';

/** The earth leakage unit drawn under the breaker's text (core-balance CT on the cable, wired to a box with
 * its word, sensitivity above): every earth leakage but an RCBO in the switch. Words: ELCB, RCCB, RCD, ELR. */
export function elcbUnitOf(f: Feeder): { word: string; ma?: number } | undefined {
  const e = sldDevices(f).elcb;
  return e && !rcdInSwitch(f) ? { word: e.label === 'RCBO' ? 'ELCB' : e.label, ma: e.ma } : undefined;
}
