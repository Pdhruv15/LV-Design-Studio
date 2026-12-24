import { colourLabel, indexColour, parseColour } from '../../model/cadColours';
import { LINETYPE_IDS, LINETYPES, LINEWEIGHTS, linetypeLabelOf, type LinetypeId } from '../../model/cadLayerStyle';
import { customLinetypeOf, type CustomLinetype } from '../../model/cadLinetypes';

/** Pure helpers for Design CAD's typed object-property and linetype-scale commands:
 * COLOR (COL, COLOUR), LINETYPE (LT, LTYPE), LWEIGHT (LW, LINEWEIGHT), and LTSCALE (LTS). */

export type PropAsk = 'color' | 'linetype' | 'lweight' | 'ltscale';

const STANDARD_COLOUR_NAMES: Readonly<Record<string, string>> = {
  red: indexColour(1),
  yellow: indexColour(2),
  green: indexColour(3),
  cyan: indexColour(4),
  blue: indexColour(5),
  magenta: indexColour(6),
  white: indexColour(7),
  black: indexColour(7),
  'white/black': indexColour(7),
  'white / black': indexColour(7),
  grey: indexColour(8),
  gray: indexColour(8),
  'light grey': indexColour(9),
  'light gray': indexColour(9),
  lightgrey: indexColour(9),
  lightgray: indexColour(9),
  'dark grey': '#48484a',
  'dark gray': '#48484a',
  darkgrey: '#48484a',
  darkgray: '#48484a'
};

/** Positive standard lineweights offered by the app (mm). */
export const VALID_LINEWEIGHTS = LINEWEIGHTS.filter((w) => w > 0);

const isByLayer = (raw: string): boolean => {
  const t = raw.trim().toLowerCase().replace(/\s+/g, '');
  return t === 'bylayer' || t === 'bl';
};

// ---- COLOR (COL, COLOUR)

export function colorPrompt(current: string | undefined): string {
  return `COLOR  Enter colour (1-255, name, or R,G,B) or [ByLayer] <${colourLabel(current)}>:`;
}

export function parseColorInput(raw: string): { ok: true; color: string | undefined } | { ok: false } {
  const t = raw.trim();
  if (!t) return { ok: false };
  if (isByLayer(t)) return { ok: true, color: undefined };
  const norm = t.toLowerCase().replace(/\s+/g, ' ');
  if (norm in STANDARD_COLOUR_NAMES) return { ok: true, color: STANDARD_COLOUR_NAMES[norm] };
  // Accept explicit #hex, numeric index 1-255 (with optional "colour"/"color" prefix), or R,G,B.
  // Plain 3- or 6-letter words without '#' (e.g. "bad") are rejected rather than treated as hex.
  const stripped = norm.replace(/^colou?r\s*/, '');
  const allowed = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(stripped)
    || /^\d{1,3}$/.test(stripped)
    || /^(?:rgb\s*)?\(?\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)?$/.test(stripped);
  if (!allowed) return { ok: false };
  const parsed = parseColour(t);
  return parsed ? { ok: true, color: parsed } : { ok: false };
}

// ---- LINETYPE (LT, LTYPE)

export function linetypeLabel(lt: LinetypeId | undefined, loaded?: readonly CustomLinetype[]): string {
  return linetypeLabelOf(lt, loaded);
}

export function linetypePrompt(current: LinetypeId | undefined, loaded?: readonly CustomLinetype[]): string {
  return `LINETYPE  Enter linetype name (? to list) or [ByLayer] <${linetypeLabel(current, loaded)}>:`;
}

export function linetypeListText(loaded?: readonly CustomLinetype[]): string {
  const names = [...LINETYPE_IDS.map((id) => LINETYPES[id].label), ...(loaded ?? []).map((lt) => lt.name)];
  return `LINETYPE  Available linetypes: ByLayer, ${names.join(', ')}.`;
}

export function parseLinetypeInput(raw: string, loaded?: readonly CustomLinetype[]): { kind: 'list' } | { kind: 'load' } | { kind: 'set'; lt: LinetypeId | undefined } | { kind: 'invalid' } {
  const t = raw.trim();
  if (!t) return { kind: 'invalid' };
  if (t === '?') return { kind: 'list' };
  const low = t.toLowerCase();
  if (low === 'l' || low === 'load') return { kind: 'load' };
  if (isByLayer(t)) return { kind: 'set', lt: undefined };
  const norm = low.replace(/[\s_-]+/g, '').replace(/^centre$/, 'center');
  const hit = LINETYPE_IDS.find((id) => id === norm || LINETYPES[id].label.toLowerCase().replace(/\s+/g, '') === norm);
  if (hit) return { kind: 'set', lt: hit };
  const custom = customLinetypeOf(loaded, t);
  return custom ? { kind: 'set', lt: custom.name } : { kind: 'invalid' };
}

// ---- LWEIGHT (LW, LINEWEIGHT)

export function lineweightLabel(lw: number | undefined): string {
  return lw === undefined ? 'ByLayer' : `${lw.toFixed(2)} mm`;
}

export function lineweightPrompt(current: number | undefined): string {
  return `LWEIGHT  Enter lineweight in mm or [ByLayer] <${lineweightLabel(current)}>:`;
}

/** Snaps a positive mm width to the nearest standard lineweight in the app's list. */
export function snapLineweight(mm: number): number {
  return VALID_LINEWEIGHTS.reduce((best, w) => (Math.abs(w - mm) < Math.abs(best - mm) ? w : best));
}

export function parseLineweightInput(raw: string): { ok: true; lw: number | undefined; snapped?: boolean } | { ok: false } {
  const t = raw.trim();
  if (!t) return { ok: false };
  if (isByLayer(t)) return { ok: true, lw: undefined };
  const cleaned = t.replace(/\s*mm$/i, '').replace(',', '.').trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return { ok: false };
  const mm = Number(cleaned);
  if (!Number.isFinite(mm) || mm <= 0) return { ok: false };
  const lw = snapLineweight(mm);
  return { ok: true, lw, snapped: Math.abs(lw - mm) > 1e-9 };
}

// ---- LTSCALE (LTS)

export function formatLtScale(scale: number): string {
  return String(+scale.toFixed(6));
}

export function ltScalePrompt(current: number): string {
  return `LTSCALE  Enter new linetype scale factor <${formatLtScale(current)}>:`;
}

export function parseLtScaleInput(raw: string): number | undefined {
  const cleaned = raw.trim().replace(',', '.');
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
