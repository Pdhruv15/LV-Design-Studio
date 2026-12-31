/** Design CAD drafting settings (DS / DSETTINGS): snap and grid, polar and object snap tracking, the snap modes, dynamic
 * input, selection, the cursor, and saving. Kept for the user on this computer (Preferences → app.cadDraft), not in the
 * project; anything missing or out of range uses the default. Pure: the canvas and the page read it. */

import { LAYOUT_PAPERS } from './drawingLayouts';

type Pt = [number, number];

/** Snap mode bits, as the engine has them (engines/cad-reader/src/doc.rs). */
export const OSNAP_BITS = { endpoint: 1, midpoint: 2, center: 4, intersection: 8, insertion: 16, node: 32, quadrant: 64, nearest: 128, perpendicular: 256 } as const;
export type OsnapMode = keyof typeof OSNAP_BITS;
/** The snap modes in the dialog's order, with their marker and name. */
export const OSNAP_MODES: { k: OsnapMode; mark: string; label: string }[] = [
  { k: 'endpoint', mark: '□', label: 'Endpoint' }, { k: 'midpoint', mark: '△', label: 'Midpoint' }, { k: 'center', mark: '○', label: 'Centre' },
  { k: 'quadrant', mark: '◇', label: 'Quadrant' }, { k: 'intersection', mark: '✕', label: 'Intersection' }, { k: 'node', mark: '⊙', label: 'Node' },
  { k: 'insertion', mark: '⊡', label: 'Insertion' }, { k: 'perpendicular', mark: '⊥', label: 'Perpendicular' }, { k: 'nearest', mark: '⧖', label: 'Nearest' }
];
const ALL_BITS = Object.values(OSNAP_BITS).reduce((a, b) => a | b, 0);
/** The modes on before this dialog existed: all but nearest and perpendicular. */
export const OSNAP_DEFAULT = ALL_BITS & ~(OSNAP_BITS.nearest | OSNAP_BITS.perpendicular);

/** Polar increment angles offered (degrees). */
export const POLAR_INCREMENTS = [5, 10, 15, 18, 22.5, 30, 45, 90] as const;
/** DWG / DXF versions Save As offers, newest first ('' = the drawing's own). DXF can also be R12. */
export const DWG_VERSIONS = ['2018', '2013', '2010', '2007', '2004', '2000'] as const;
export const DXF_VERSIONS = [...DWG_VERSIONS, 'R12'] as const;

export interface DraftSettings {
  /** Snap (F9) spacing in mm on the plan; 0 = the grid's step on screen (as before). */
  snapX: number;
  snapY: number;
  /** Grid (F7) spacing in mm; 0 = adapts to the zoom. */
  gridMm: number;
  /** A stronger grid line every this many. */
  gridMajor: number;
  /** Polar tracking increment (degrees) and extra angles. */
  polarInc: number;
  polarExtra: number[];
  /** Object snap tracking lines along every polar angle from an acquired point (else straight only: 0°, 90°…). */
  trackAllPolar: boolean;
  /** Snap modes (OSNAP_BITS). */
  osnap: number;
  /** Dynamic input: the length / angle boxes, the short prompt and its options list at the cursor. */
  dynBoxes: boolean;
  dynPrompt: boolean;
  dynOptions: boolean;
  /** A block with attributes inserted: its prompts asked in a dialog (else one by one on the command line). */
  attDialog: boolean;
  /** Selection: the selection window shaded, grips shown on what is picked, their size, and the pick box (px): drawn at the
   * cursor and the area a click picks in. Kept as `pickBoxPx` since it became the click area; the old `pickPx` (drawn
   * only, default 9) is not read, so everyone starts at the new default. */
  windowFill: boolean;
  grips: boolean;
  gripPx: number;
  pickBoxPx: number;
  /** The object under the pick box outlined before a click, and its kind and layer named once the cursor rests. */
  hoverMark: boolean;
  hoverTag: boolean;
  /** Cursor: crosshair length as % of the view (100 = across it), snap aperture, snap marker size (px), the snap name. */
  crossPct: number;
  aperturePx: number;
  markerPx: number;
  snapTip: boolean;
  /** The crosshair's colour (the drawing's ink, the accent or cyan), and the outline in the canvas colour under the
   * crosshair, pick box and snap marker. */
  crossColor: CrossColor;
  cursorOutline: boolean;
  /** How a picked drawn object looks (dashed over a halo, thicker, or dashed only), the colour of that look and of the
   * grips, and the most objects picked at once that still show grips. */
  pickLook: PickLook;
  selColor: SelColor;
  gripMax: number;
  /** Saving: the format Save As starts with (DWG unless chosen otherwise), and the previous copy kept as .bak when Save
   * writes over it. */
  saveFormat: 'own' | 'dwg' | 'dxf';
  keepBak: boolean;
  /** Mouse: a right-click in the drawing opens the menu or repeats the last command (as Space does; Shift + right-click then opens the menu), the wheel's zoom step in % per notch, and its direction reversed. */
  rightClick: RightClick;
  wheelPct: number;
  wheelReverse: boolean;
  /** A new layout starts with this paper (an id of LAYOUT_PAPERS), upright or across, and its Page setup opening as it is made. */
  layoutPaper: string;
  layoutPortrait: boolean;
  layoutSetupOpen: boolean;
  /** Layer Manager preferences (LAYSETTINGS), kept on this computer. */
  layerSettings?: LayerSettings;
}

/** Layer Manager settings (LAYSETTINGS), kept per computer in DraftSettings. */
export interface LayerSettings {
  isoMode: 'off' | 'lockFade';
  lockFadePct: number;
  vpOverrideTint: boolean;
}

export const LAYER_SETTINGS_DEFAULT: LayerSettings = {
  isoMode: 'off',
  lockFadePct: 45,
  vpOverrideTint: true
};

export function layerSettingsOf(d?: Pick<DraftSettings, 'layerSettings'>): LayerSettings {
  return { ...LAYER_SETTINGS_DEFAULT, ...(d?.layerSettings ?? {}) };
}

/** What a right-click in the drawing does. */
export type RightClick = 'menu' | 'repeat';
export const RIGHT_CLICKS: { k: RightClick; label: string }[] = [{ k: 'menu', label: 'Opens the menu' }, { k: 'repeat', label: 'Repeats the last command' }];

/** The crosshair's colours to choose from. */
export type CrossColor = 'ink' | 'accent' | 'cyan';
export const CROSS_COLORS: { k: CrossColor; label: string }[] = [{ k: 'ink', label: 'Drawing ink' }, { k: 'accent', label: 'Accent' }, { k: 'cyan', label: 'Cyan' }];

/** The ways a picked object is drawn, and the selection colours to choose from. */
export type PickLook = 'halo' | 'thick' | 'dash';
export const PICK_LOOKS: { k: PickLook; label: string }[] = [{ k: 'halo', label: 'Dashed + halo' }, { k: 'thick', label: 'Thicker, in the selection colour' }, { k: 'dash', label: 'Dashed only' }];
export type SelColor = 'blue' | 'accent' | 'cyan' | 'green';
export const SEL_COLORS: { k: SelColor; label: string }[] = [{ k: 'blue', label: 'Blue' }, { k: 'accent', label: 'Accent' }, { k: 'cyan', label: 'Cyan' }, { k: 'green', label: 'Green' }];

export const DRAFT_DEFAULTS: DraftSettings = {
  snapX: 0, snapY: 0, gridMm: 0, gridMajor: 5,
  polarInc: 45, polarExtra: [], trackAllPolar: false,
  osnap: OSNAP_DEFAULT,
  dynBoxes: true, dynPrompt: true, dynOptions: true, attDialog: false,
  windowFill: true, grips: true, gripPx: 8, pickBoxPx: 12, hoverMark: true, hoverTag: false,
  crossPct: 100, aperturePx: 10, markerPx: 7, snapTip: true, crossColor: 'ink', cursorOutline: true,
  pickLook: 'halo', selColor: 'blue', gripMax: 100,
  saveFormat: 'dwg', keepBak: true,
  rightClick: 'menu', wheelPct: 15, wheelReverse: false, layoutPaper: 'A3', layoutPortrait: false, layoutSetupOpen: false
};

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

/** The settings as kept, checked: anything missing, of the wrong kind or out of range is the default. */
export function draftSettings(v: unknown): DraftSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const d = DRAFT_DEFAULTS;
  const extra = Array.isArray(o.polarExtra) ? o.polarExtra.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 360).slice(0, 8) : d.polarExtra;
  return {
    snapX: num(o.snapX, 0, 1e6, d.snapX), snapY: num(o.snapY, 0, 1e6, d.snapY), gridMm: num(o.gridMm, 0, 1e6, d.gridMm), gridMajor: Math.round(num(o.gridMajor, 1, 100, d.gridMajor)),
    polarInc: num(o.polarInc, 1, 90, d.polarInc), polarExtra: extra, trackAllPolar: bool(o.trackAllPolar, d.trackAllPolar),
    osnap: typeof o.osnap === 'number' && Number.isInteger(o.osnap) ? o.osnap & ALL_BITS : d.osnap,
    dynBoxes: bool(o.dynBoxes, d.dynBoxes), dynPrompt: bool(o.dynPrompt, d.dynPrompt), dynOptions: bool(o.dynOptions, d.dynOptions), attDialog: bool(o.attDialog, d.attDialog),
    windowFill: bool(o.windowFill, d.windowFill), grips: bool(o.grips, d.grips), gripPx: Math.round(num(o.gripPx, 4, 20, d.gripPx)), pickBoxPx: Math.round(num(o.pickBoxPx, 3, 30, d.pickBoxPx)), hoverMark: bool(o.hoverMark, d.hoverMark), hoverTag: bool(o.hoverTag, d.hoverTag),
    crossPct: Math.round(num(o.crossPct, 1, 100, d.crossPct)), aperturePx: Math.round(num(o.aperturePx, 2, 40, d.aperturePx)), markerPx: Math.round(num(o.markerPx, 3, 20, d.markerPx)), snapTip: bool(o.snapTip, d.snapTip),
    crossColor: CROSS_COLORS.some((c) => c.k === o.crossColor) ? o.crossColor as CrossColor : d.crossColor, cursorOutline: bool(o.cursorOutline, d.cursorOutline),
    pickLook: PICK_LOOKS.some((c) => c.k === o.pickLook) ? o.pickLook as PickLook : d.pickLook, selColor: SEL_COLORS.some((c) => c.k === o.selColor) ? o.selColor as SelColor : d.selColor, gripMax: Math.round(num(o.gripMax, 1, 1000, d.gripMax)),
    saveFormat: o.saveFormat === 'own' || o.saveFormat === 'dwg' || o.saveFormat === 'dxf' ? o.saveFormat : d.saveFormat, keepBak: bool(o.keepBak, d.keepBak),
    rightClick: RIGHT_CLICKS.some((c) => c.k === o.rightClick) ? o.rightClick as RightClick : d.rightClick, wheelPct: Math.round(num(o.wheelPct, 5, 50, d.wheelPct)), wheelReverse: bool(o.wheelReverse, d.wheelReverse),
    layoutPaper: LAYOUT_PAPERS.some((p) => p.id === o.layoutPaper) ? o.layoutPaper as string : d.layoutPaper, layoutPortrait: bool(o.layoutPortrait, d.layoutPortrait), layoutSetupOpen: bool(o.layoutSetupOpen, d.layoutSetupOpen),
    ...(o.layerSettings && typeof o.layerSettings === 'object' ? {
      layerSettings: (() => {
        const ls = o.layerSettings as Record<string, unknown>, ld = LAYER_SETTINGS_DEFAULT;
        return {
          isoMode: ls.isoMode === 'lockFade' ? 'lockFade' as const : 'off' as const,
          lockFadePct: Math.round(num(ls.lockFadePct, 0, 90, ld.lockFadePct)),
          vpOverrideTint: bool(ls.vpOverrideTint, ld.vpOverrideTint)
        };
      })()
    } : {})
  };
}

/** How far from the cursor a click picks, in screen pixels: half the pick box. */
export const pickRadiusPx = (d: Pick<DraftSettings, 'pickBoxPx'>): number => d.pickBoxPx / 2;

/** What the canvas is waiting for, which sets the cursor's shape: `ready` (no command: crosshair and pick box),
 * `point` (crosshair only) or `objects` (pick box only). */
export type CursorMode = 'ready' | 'point' | 'objects';

/** Commands that pick an object at every click (never a point): the pick box stays after each cut or lengthening. */
const PICKING = new Set(['trim', 'extend']);
/** The cursor's shape from the tool running and its prompt (the command line's last line): a prompt that asks to
 * select ("MOVE  Select object, then specify base point:") wants objects; any other prompt in a command wants a point.
 * `placing`: something follows the cursor to its insertion point (a block, pasted objects, a grip being dragged). */
export function cursorModeOf(tool: string, prompt: string | undefined, placing = false): CursorMode {
  if (placing) return 'point';
  if (tool === 'none') return 'ready';
  return PICKING.has(tool) || (prompt && /\bSelect\b/.test(prompt)) ? 'objects' : 'point';
}

/** Parses typed extra polar angles ("60, 120"), keeping those between 0 and 360°. */
export const parseAngles = (s: string): number[] => s.split(/[,;\s]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0 && x < 360).slice(0, 8);

/** Every polar tracking angle (degrees, 0 ≤ a < 360): the multiples of the increment and the extra angles. */
export function polarAngles(inc: number, extra: number[] = []): number[] {
  const out = new Set<number>();
  for (let a = 0; a < 360 - 1e-9; a += inc) out.add(Math.round(a * 1e6) / 1e6);
  for (const e of extra) out.add(e % 360);
  return [...out].sort((a, b) => a - b);
}

/** Polar tracking from `from`: when the cursor is within `tolPx` of a ray at one of the angles, the point on that ray
 * (same distance along it) and the angle; else null. `pixel` is one screen pixel in drawing units. */
export function polarTrack(from: Pt, at: Pt, angles: number[], pixel: number, tolPx = 8): { at: Pt; angle: number } | null {
  const dx = at[0] - from[0], dy = at[1] - from[1];
  const len = Math.hypot(dx, dy);
  if (len < pixel * 4) return null;
  let best: { at: Pt; angle: number; off: number } | null = null;
  for (const a of angles) {
    const r = (a * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r);
    const along = dx * ux + dy * uy;
    if (along <= 0) continue;
    const off = Math.abs(-dx * uy + dy * ux);
    if (off <= tolPx * pixel && (!best || off < best.off)) best = { at: [from[0] + along * ux, from[1] + along * uy], angle: a, off };
  }
  return best && { at: best.at, angle: best.angle };
}

/** Object snap tracking: from points acquired (snap points the cursor rested on), the alignment lines (0° and 90°, or
 * every polar angle) the cursor is near. Near two lines from different points: where they cross. Returns the point and
 * the lines' starts, or null. */
export function otrack(acquired: Pt[], at: Pt, angles: number[], pixel: number, tolPx = 8): { at: Pt; from: Pt[] } | null {
  type Hit = { p: Pt; from: Pt; u: Pt; off: number };
  const hits: Hit[] = [];
  for (const q of acquired) {
    let best: Hit | null = null;
    for (const a of angles) {
      const r = (a * Math.PI) / 180, u: Pt = [Math.cos(r), Math.sin(r)];
      const dx = at[0] - q[0], dy = at[1] - q[1];
      const along = dx * u[0] + dy * u[1];
      if (along <= pixel * 4) continue;
      const off = Math.abs(-dx * u[1] + dy * u[0]);
      if (off <= tolPx * pixel && (!best || off < best.off)) best = { p: [q[0] + along * u[0], q[1] + along * u[1]], from: q, u, off };
    }
    if (best) hits.push(best);
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.off - b.off);
  const [h1, h2] = hits;
  if (h2) {
    const d = h1.u[0] * h2.u[1] - h1.u[1] * h2.u[0];
    if (Math.abs(d) > 1e-9) {
      const t = ((h2.from[0] - h1.from[0]) * h2.u[1] - (h2.from[1] - h1.from[1]) * h2.u[0]) / d;
      const p: Pt = [h1.from[0] + t * h1.u[0], h1.from[1] + t * h1.u[1]];
      if (Math.hypot(p[0] - at[0], p[1] - at[1]) <= tolPx * pixel * 1.5) return { at: p, from: [h1.from, h2.from] };
    }
  }
  return { at: h1.p, from: [h1.from] };
}

/** A point on the snap spacing (drawing units); a spacing of 0 leaves that coordinate as it is. */
export function snapToSpacing(at: Pt, sx: number, sy: number): Pt {
  return [sx > 0 ? Math.round(at[0] / sx) * sx : at[0], sy > 0 ? Math.round(at[1] / sy) * sy : at[1]];
}
