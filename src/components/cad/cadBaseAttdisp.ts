import type { AttDisp } from '../../model/cadBlocks';

/** Pure helpers for Design CAD's BASE (BA) and ATTDISP (AD) commands: prompt formatting and option parsing. */

type Pt = [number, number];

export function formatBaseCoord(n: number): string {
  const v = Object.is(n, -0) ? 0 : n;
  return String(+v.toFixed(6));
}

export function basePrompt(current: Pt): string {
  return `BASE  Enter base point <${formatBaseCoord(current[0])},${formatBaseCoord(current[1])}>:`;
}

export function attDispLabel(mode: AttDisp): 'Normal' | 'ON' | 'OFF' {
  if (mode === 'on') return 'ON';
  if (mode === 'off') return 'OFF';
  return 'Normal';
}

export function attDispPrompt(current: AttDisp): string {
  return `ATTDISP  Enter attribute visibility setting [Normal/ON/OFF] <${attDispLabel(current)}>:`;
}

export function parseAttDispInput(raw: string): AttDisp | undefined {
  const t = raw.trim().toUpperCase();
  if (t === 'N' || t === 'NORMAL') return 'normal';
  if (t === 'ON') return 'on';
  if (t === 'OF' || t === 'OFF') return 'off';
  return undefined;
}
