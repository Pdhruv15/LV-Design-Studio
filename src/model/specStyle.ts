import { pushLibrary } from '../database/librarySync';
import type { SpecDoc, SpecStyle } from './specDoc';

/** The standard look of a specification (what prints when no style is stored). */
export const STYLE_STANDARD = { font: 'Arial', textPt: 10.5, line: 1.5, headPt: 10.5 } as const;
export const SPEC_STYLE_KEY = 'lvds.specStyle';
export const FONTS = ['Arial', 'Calibri', 'Cambria', 'Georgia', 'Helvetica', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Verdana'] as const;

const FONT_RE = /^[A-Za-z0-9][A-Za-z0-9 -]{0,39}$/;
const clamp = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

/** Validates a raw style from a file or storage and drops values equal to the standard. Never throws. */
export function cleanStyle(raw: unknown): SpecStyle {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: SpecStyle = {};
  if (typeof r.font === 'string' && FONT_RE.test(r.font) && r.font !== STYLE_STANDARD.font) out.font = r.font;
  const textPt = clamp(r.textPt, 8, 14);
  if (textPt !== undefined && textPt !== STYLE_STANDARD.textPt) out.textPt = textPt;
  const line = clamp(r.line, 1, 2.5);
  if (line !== undefined && line !== STYLE_STANDARD.line) out.line = line;
  if (r.title === 'capitals-line') out.title = 'capitals-line';
  const headPt = clamp(r.headPt, 8, 16);
  if (headPt !== undefined && headPt !== STYLE_STANDARD.headPt) out.headPt = headPt;
  const noMm = clamp(r.noMm, 10, 30);
  if (noMm !== undefined) out.noMm = noMm;
  if (r.tableHead === 'grey') out.tableHead = 'grey';
  return out;
}

/** The size of the clause headings once a text or heading size is chosen: always the one the card shows, not one that
 * follows the text. None: neither is chosen, so PDF and Word keep their own. */
export const headingPt = (s: SpecStyle): number | undefined =>
  s.headPt ?? (s.textPt !== undefined ? STYLE_STANDARD.headPt : undefined);

/** The usable style of a specification; never throws on malformed input. */
export function specStyle(doc: Pick<SpecDoc, 'setup'> | null | undefined): SpecStyle {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return {};
  const setup = (doc as { setup?: unknown }).setup;
  if (!setup || typeof setup !== 'object' || Array.isArray(setup)) return {};
  return cleanStyle((setup as { style?: unknown }).style);
}

/** Replaces the document's style with the cleaned one, dropping empty `style` and empty `setup`. */
export function setStyle(doc: SpecDoc, style: SpecStyle | undefined): SpecDoc {
  const clean = cleanStyle(style);
  if (Object.keys(clean).length) return { ...doc, setup: { ...doc.setup, style: clean } };
  if (!doc.setup) return doc;
  const { style: _s, ...rest } = doc.setup;
  if (Object.values(rest).some((v) => v !== undefined)) return { ...doc, setup: rest };
  const { setup: _u, ...docRest } = doc;
  return docRest;
}

/** Patches the document's style, keeping it cleaned and free of empty objects. */
export const withStyle = (doc: SpecDoc, patch: Partial<SpecStyle>): SpecDoc =>
  setStyle(doc, { ...specStyle(doc), ...patch });

export function sameStyle(a: SpecStyle | undefined, b: SpecStyle | undefined): boolean {
  const x = cleanStyle(a), y = cleanStyle(b);
  return x.font === y.font && x.textPt === y.textPt && x.line === y.line && x.title === y.title
    && x.headPt === y.headPt && x.noMm === y.noMm && x.tableHead === y.tableHead;
}

/** Your saved office style on this computer (synced from Library.json); undefined when none is saved. */
export function loadOfficeStyle(): SpecStyle | undefined {
  try {
    const raw = localStorage.getItem(SPEC_STYLE_KEY);
    if (raw === null) return undefined;
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    return cleanStyle(v);
  } catch { return undefined; }
}

/** Saves the office style; false when storage did not take it. Saving an empty style is allowed. */
export function saveOfficeStyle(style: SpecStyle): boolean {
  try { localStorage.setItem(SPEC_STYLE_KEY, JSON.stringify(cleanStyle(style))); void pushLibrary(); return true; } catch { return false; }
}

let cachedFonts: string[] | undefined;
const PROBE = 'mmmmmmmmmmlliWQ@#1';

/** Fonts from FONTS installed on this computer, Arial always first; computed once. */
export function fontsHere(): string[] {
  if (cachedFonts) return cachedFonts;
  try {
    if (typeof document === 'undefined') return (cachedFonts = ['Arial']);
    const ctx = document.createElement('canvas').getContext?.('2d');
    if (!ctx) return (cachedFonts = ['Arial']);
    const measure = (font: string) => { ctx.font = font; return ctx.measureText(PROBE).width; };
    const mono = measure('72px monospace'), serif = measure('72px serif');
    const out: string[] = ['Arial'];
    for (const f of FONTS) {
      if (f === 'Arial') continue;
      if (measure(`72px "${f}", monospace`) !== mono || measure(`72px "${f}", serif`) !== serif) out.push(f);
    }
    return (cachedFonts = out);
  } catch {
    return (cachedFonts = ['Arial']);
  }
}
