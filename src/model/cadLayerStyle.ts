import type { Project, SketchItem } from '../types';
import { colourCss, colourOut } from './cadColours';
import { customLinetypeOf, linPatternToDash, type CustomLinetype } from './cadLinetypes';

/** Design CAD → Layer manager and object properties: how each layer of a drawing shows (on, locked, colour, linetype,
 * lineweight), kept in the project per drawing file, and what a drawn object has of its own (ByLayer when blank). The
 * architect's layers can take another colour on screen or be locked; the app's drawn layers also a linetype and a
 * lineweight. Printing stays black-and-white. */

export type BuiltinLinetypeId = 'continuous' | 'dashed' | 'hidden' | 'center' | 'dot' | 'phantom' | 'dashdot';
/** A built-in linetype id, or the name of a loaded .lin linetype (Project.cadLinetypes). */
export type LinetypeId = BuiltinLinetypeId | (string & {});
/** Dash patterns in paper mm (dash, gap, …), at the linetype scale. */
export const LINETYPES: Record<BuiltinLinetypeId, { label: string; dash: number[] }> = {
  continuous: { label: 'Continuous', dash: [] },
  dashed: { label: 'Dashed', dash: [6, 3] },
  hidden: { label: 'Hidden', dash: [3, 1.5] },
  center: { label: 'Center', dash: [12, 3, 2, 3] },
  dot: { label: 'Dot', dash: [0.5, 2] },
  dashdot: { label: 'Dash dot', dash: [6, 2, 0.5, 2] },
  phantom: { label: 'Phantom', dash: [12, 2, 3, 2, 3, 2] }
};
export const LINETYPE_IDS = Object.keys(LINETYPES) as BuiltinLinetypeId[];
/** Lineweights (mm); 0 = Default. */
export const LINEWEIGHTS = [0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1];

/** Whether `lt` is one of the seven built-in linetype ids. */
export const isBuiltinLinetype = (lt: string | undefined): lt is BuiltinLinetypeId => !!lt && lt in LINETYPES;

/** Paper-mm dash array (unsigned alternating, even length) for a built-in or loaded linetype; empty for continuous. */
export function linetypeDash(lt: LinetypeId | undefined, loaded?: readonly CustomLinetype[]): number[] {
  if (!lt) return [];
  if (isBuiltinLinetype(lt)) return LINETYPES[lt].dash;
  const custom = customLinetypeOf(loaded, lt);
  return custom ? linPatternToDash(custom.pattern) : [];
}

/** Display label of a built-in or loaded linetype (or 'ByLayer' when absent). */
export function linetypeLabelOf(lt: LinetypeId | undefined, loaded?: readonly CustomLinetype[]): string {
  if (!lt) return 'ByLayer';
  if (isBuiltinLinetype(lt)) return LINETYPES[lt].label;
  return customLinetypeOf(loaded, lt)?.name ?? lt;
}

/** Dropdown options for linetypes: the built-ins first, then any loaded linetypes in order. */
export function linetypeOptions(loaded?: readonly CustomLinetype[]): { value: LinetypeId; label: string }[] {
  const base: { value: LinetypeId; label: string }[] = LINETYPE_IDS.map((id) => ({ value: id, label: LINETYPES[id].label }));
  if (!loaded?.length) return base;
  return [...base, ...loaded.map((lt) => ({ value: lt.name as LinetypeId, label: lt.name }))];
}

/** The app's linetype for a drawing's linetype name: exact built-in first, then an exact loaded linetype name (case
 * ignored), then the built-in family fallback ("2" / "X2" / ".5" variants). Undefined for ByLayer, ByBlock or unknown. */
export function linetypeIdOf(name: string, loaded?: readonly CustomLinetype[]): LinetypeId | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  const exact = trimmed.toLowerCase().replace(/[\s_-]/g, '').replace(/^centre$/, 'center');
  const directBuiltin = LINETYPE_IDS.find((id) => id === exact || LINETYPES[id].label.toLowerCase().replace(/\s/g, '') === exact);
  if (directBuiltin) return directBuiltin;
  const custom = customLinetypeOf(loaded, trimmed);
  if (custom) return custom.name;
  const n = trimmed.toLowerCase().replace(/[\s_-]/g, '').replace(/x?\d+(\.\d+)?$|x?\.\d+$/, '').replace(/^centre$/, 'center');
  return LINETYPE_IDS.find((id) => id === n || LINETYPES[id].label.toLowerCase().replace(/\s/g, '') === n);
}
/** The standard lineweight (mm) nearest a drawing's lineweight in hundredths of a mm; undefined for none or Default. */
export const lineweightOf = (hundredths: number | undefined): number | undefined =>
  hundredths && hundredths > 0 ? LINEWEIGHTS.slice(1).reduce((b, w) => (Math.abs(w - hundredths / 100) < Math.abs(b - hundredths / 100) ? w : b)) : undefined;

/** `noPrint`: the layer shows on screen but stays off the sheets. `freeze`: hidden, not picked, left out of zoom extents
 * and the sheets (apart from Off, which only hides). `transparency`: 0–90 % (absent or 0 = opaque). `newVpFreeze`:
 * frozen automatically in new viewports. */
/** `color`: '' / absent, a named or true colour (#rrggbb) or an index colour ('idx:8'), see cadColours.ts. */
export interface LayerStyle { color?: string; lock?: boolean; hidden?: boolean; freeze?: boolean; noPrint?: boolean; lt?: LinetypeId; lw?: number; transparency?: number; description?: string; newVpFreeze?: boolean }
/** Per-viewport layer overrides: colour, linetype, lineweight, transparency (0–90 %) and viewport freeze. */
export interface VpLayerOverride { color?: string; lt?: LinetypeId; lw?: number; transparency?: number; freeze?: boolean }
/** Drawn-object overrides: absent = ByLayer (for `ltScale`, absent = 1). */
export interface ObjectProps { color?: string; lt?: LinetypeId; lw?: number; transparency?: number; ltScale?: number }

/** Clamps a transparency percentage to the integer range 0–90 (undefined when absent or not finite). */
export const clampTransparency = (v: number | undefined): number | undefined =>
  v === undefined || !Number.isFinite(v) ? undefined : Math.round(Math.max(0, Math.min(90, v)));
/** Screen alpha (0.1–1) for a transparency percentage (0–90; absent or 0 = 1, opaque). */
export const transparencyAlpha = (v: number | undefined): number => (100 - (clampTransparency(v) ?? 0)) / 100;

const keyOf = (file: string) => file.trim().toLowerCase();
/** The styles of a drawing's layers, by layer name (as written; matched without case). */
export function layerStylesOf(p: Project, file: string | undefined): Record<string, LayerStyle> {
  return file ? p.cadLayerStyle?.[keyOf(file)] ?? {} : {};
}
export const styleOf = (styles: Record<string, LayerStyle>, layer: string): LayerStyle => styles[layer] ?? Object.entries(styles).find(([k]) => k.toLowerCase() === layer.toLowerCase())?.[1] ?? {};

/** The project with a layer's style changed (blank fields drop out; an empty style is removed). */
export function withLayerStyle(p: Project, file: string, layer: string, patch: LayerStyle): Project {
  const all = { ...(p.cadLayerStyle ?? {}) }, mine = { ...(all[keyOf(file)] ?? {}) };
  const clean: LayerStyle = { ...patch };
  if ('transparency' in clean) {
    const t = clampTransparency(clean.transparency);
    clean.transparency = t && t > 0 ? t : undefined;
  }
  if ('description' in clean) {
    const d = clean.description?.trim();
    clean.description = d ? d : undefined;
  }
  const next = Object.fromEntries(Object.entries({ ...styleOf(mine, layer), ...clean }).filter(([, v]) => v !== undefined && v !== '' && v !== false)) as LayerStyle;
  for (const k of Object.keys(mine)) if (k.toLowerCase() === layer.toLowerCase()) delete mine[k];
  if (Object.keys(next).length) mine[layer] = next;
  if (Object.keys(mine).length) all[keyOf(file)] = mine; else delete all[keyOf(file)];
  const { cadLayerStyle: _old, ...rest } = p;
  return Object.keys(all).length ? { ...rest, cadLayerStyle: all } : rest;
}

/** What a drawn object shows with: its own colour, linetype, lineweight, transparency and linetype scale, else its layer's. */
export function effective(it: SketchItem, styles: Record<string, LayerStyle>, loaded?: readonly CustomLinetype[]): { color?: string; dash: number[]; lw: number; hidden: boolean; lock: boolean; transparency: number; ltScale: number } {
  const l = styleOf(styles, it.layer);
  const lt = it.lt ?? l.lt ?? 'continuous';
  const transparency = clampTransparency(it.transparency ?? l.transparency) ?? 0;
  const ltScale = it.ltScale !== undefined && Number.isFinite(it.ltScale) && it.ltScale > 0 ? it.ltScale : 1;
  return { color: colourCss(it.color ?? l.color), dash: linetypeDash(lt, loaded), lw: it.lw ?? l.lw ?? 0, hidden: !!l.hidden || !!l.freeze, lock: !!l.lock, transparency, ltScale };
}

/** Objects with their own properties set (blank = ByLayer); `undefined` in the patch clears one. */
export function withProps(it: SketchItem, patch: ObjectProps & { layer?: string }): SketchItem {
  const out: SketchItem = { ...it, ...(patch.layer ? { layer: patch.layer } : {}) };
  for (const k of ['color', 'lt', 'lw', 'transparency', 'ltScale'] as const) {
    if (!(k in patch)) continue;
    const v = patch[k];
    if (k === 'lt') delete out.ltName;
    if (k === 'transparency') {
      const t = clampTransparency(v as number | undefined);
      if (t === undefined) delete out.transparency; else out.transparency = t;
      continue;
    }
    if (k === 'ltScale') {
      const s = v as number | undefined;
      if (s === undefined || !Number.isFinite(s) || s <= 0 || Math.abs(s - 1) < 1e-12) delete out.ltScale; else out.ltScale = s;
      continue;
    }
    if (v === undefined || v === '') delete out[k]; else (out as unknown as Record<string, unknown>)[k] = v;
  }
  return out;
}
/** Match properties: the target takes the source's layer, colour, linetype, lineweight, transparency and linetype scale.
 * A tray or cable route keeps its own layer (the schedules find them by it). */
export function matchedProps(from: SketchItem, to: SketchItem): SketchItem {
  const keepLayer = !!(to.tray || to.cable);
  const m = withProps(to, { ...(keepLayer ? {} : { layer: from.layer }), color: from.color, lt: from.lt, lw: from.lw, transparency: from.transparency, ltScale: from.ltScale });
  // A hatch to a hatch also takes the pattern, spacing and angle (not its origin, islands or boundary).
  if (from.hatch && to.hatch) { const { custom: _c, ...own } = to.hatch; return { ...m, hatch: { ...own, pattern: from.hatch.pattern, scale: from.hatch.scale, angle: from.hatch.angle, ...(from.hatch.custom ? { custom: from.hatch.custom } : {}) } }; }
  return m;
}

/** The layers a drawing's objects can go on: those of what is drawn here, then the app's usual ones, then the layers
 * added in the layer palette that hold nothing yet (src/model/cadLayerState.ts). */
export function drawnLayers(items: SketchItem[], added: string[] = []): string[] {
  const out = [...new Set([...items.map((it) => it.layer), 'LV-SKETCH', 'LV-ANNO', 'LV-HATCH'])];
  for (const l of added) if (!out.some((x) => x.toLowerCase() === l.toLowerCase())) out.push(l);
  return out;
}

/** Layer settings pseudo-shape for DXF/DWG export (`engines/cad-reader/src/doc.rs` `with_additions`). Uses layer `"0"`
 * so older WASM builds ignore it without creating a stray layer. Only properties explicitly set in the app are present. */
export interface LayerShapeOut {
  layer: '0';
  kind: 'layer';
  pts: [];
  name: string;
  color?: string;
  lt?: string;
  ltdash?: number[];
  lw?: number;
  on?: boolean;
  freeze?: boolean;
  lock?: boolean;
  plot?: boolean;
  transparency?: number;
  description?: string;
}

type LayerShapeIn = { layer: string; kind?: string; items?: readonly LayerShapeIn[]; atts?: readonly { layer: string }[] };
const PSEUDO_SHAPE_KINDS = new Set(['pointstyle', 'insbase', 'group', 'layer']);

/** Settings of the layers concerned by a Save / Save As or WBLOCK export, as `kind: 'layer'` pseudo-shapes. Collects
 * layers referenced by `shapes` (including block definitions and insert attributes) and `devices`, plus `drawingLayers`
 * (the opened drawing's layers for Save / Save As; omitted for WBLOCK). Emits only layers where the user explicitly set
 * at least one property in `cadLayerStyle` or `cadLayerFile.archOn`. */
export function layersOut(
  p: Pick<Project, 'cadLayerStyle' | 'cadLayerFile' | 'cadLinetypes'>,
  file: string | undefined,
  opts: {
    shapes?: readonly LayerShapeIn[];
    devices?: readonly { layer: string }[];
    drawingLayers?: readonly string[];
    metresPerUnit: number;
    ltScale?: number;
  }
): LayerShapeOut[] {
  if (!file) return [];
  const styles = layerStylesOf(p as Project, file);
  const archOn = p.cadLayerFile?.[keyOf(file)]?.archOn;
  if (!Object.keys(styles).length && (!archOn || !Object.keys(archOn).length)) return [];

  const unitsPerMm = 0.001 / opts.metresPerUnit;
  const kLt = opts.ltScale !== undefined && Number.isFinite(opts.ltScale) && opts.ltScale > 0 ? opts.ltScale : 1;
  const seen = new Set<string>();
  const names: string[] = [];
  const add = (name: string | undefined) => {
    const trimmed = name?.trim();
    if (!trimmed) return;
    const low = trimmed.toLowerCase();
    if (seen.has(low)) return;
    seen.add(low);
    names.push(trimmed);
  };

  for (const n of opts.drawingLayers ?? []) add(n);
  const visit = (list: readonly LayerShapeIn[] | undefined) => {
    for (const sh of list ?? []) {
      if (sh.kind === 'blockdef') { visit(sh.items); continue; }
      if (sh.kind && PSEUDO_SHAPE_KINDS.has(sh.kind)) continue;
      add(sh.layer);
      for (const a of sh.atts ?? []) add(a.layer);
    }
  };
  visit(opts.shapes);
  for (const d of opts.devices ?? []) add(d.layer);

  const archOnByLow = archOn ? new Map(Object.entries(archOn).map(([k, v]) => [k.toLowerCase(), v])) : undefined;
  const out: LayerShapeOut[] = [];
  for (const name of names) {
    const st = styleOf(styles, name);
    const archOnVal = archOnByLow?.get(name.toLowerCase());
    const color = colourOut(st.color);
    const custom = st.lt && !isBuiltinLinetype(st.lt) ? customLinetypeOf(p.cadLinetypes, st.lt) : undefined;
    const lt = custom ? custom.name : st.lt ? st.lt.toUpperCase() : undefined;
    const signedDash = custom
      ? custom.pattern
      : st.lt && isBuiltinLinetype(st.lt)
        ? LINETYPES[st.lt].dash.map((d, i) => (i % 2 ? -d : d))
        : [];
    const ltdash = signedDash.length ? signedDash.map((d) => d * 100 * unitsPerMm * kLt) : undefined;
    const lw = st.lw && st.lw > 0 ? Math.round(st.lw * 100) : undefined;
    const on = st.hidden ? false : archOnVal;
    const freeze = st.freeze ? true : undefined;
    const lock = st.lock ? true : undefined;
    const plot = st.noPrint ? false : undefined;
    const tr = clampTransparency(st.transparency);
    const transparency = tr && tr > 0 ? tr : undefined;
    const desc = st.description?.trim();
    const description = desc ? desc : undefined;
    if (color === undefined && lt === undefined && lw === undefined && on === undefined && freeze === undefined && lock === undefined && plot === undefined && transparency === undefined && description === undefined) continue;
    out.push({
      layer: '0',
      kind: 'layer',
      pts: [],
      name,
      ...(color !== undefined ? { color } : {}),
      ...(lt !== undefined ? { lt } : {}),
      ...(ltdash ? { ltdash } : {}),
      ...(lw !== undefined ? { lw } : {}),
      ...(on !== undefined ? { on } : {}),
      ...(freeze !== undefined ? { freeze } : {}),
      ...(lock !== undefined ? { lock } : {}),
      ...(plot !== undefined ? { plot } : {}),
      ...(transparency !== undefined ? { transparency } : {}),
      ...(description !== undefined ? { description } : {})
    });
  }
  return out;
}
