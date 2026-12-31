import type { Project, SketchItem } from '../types';
import type { AttDisp } from './cadBlocks';
import { clampTransparency, styleOf, withLayerStyle, layerStylesOf, type LayerStyle, type LinetypeId, type ObjectProps, type VpLayerOverride } from './cadLayerStyle';
import { refsOf, withRefLayer } from './cadRefs';
import { sketchOf, withSketchItems } from './cadSketch';
import { planOfLevel } from './cadPlans';

/** Design CAD → Layer palette: what is kept per drawing file besides the layer styles (src/model/cadLayerStyle.ts) —
 * the current layer, the drawn layers added that hold nothing yet, the layer states saved under a name, the layers
 * Isolate turned off (Unisolate turns them back on), and the architect's layers turned on or off in the app (`archOn`,
 * by name, over the drawing's own setting). Keeping On in the project makes every change one undo step, and a layer
 * turned off stays off when the drawing opens again; the drawing itself is never changed. Absent = as before:
 * LV-SKETCH current, no states, the architect's layers as the drawing has them. The architect's layers are never
 * renamed or deleted. */

export interface LayerSnap { on: boolean; freeze?: boolean; lock?: boolean; print?: boolean; color?: string; lt?: LinetypeId; lw?: number; transparency?: number; description?: string; newVpFreeze?: boolean }
export interface LayerStateSet { name: string; description?: string; layers: Record<string, LayerSnap>; vpFrozen?: string[]; vpOverrides?: Record<string, VpLayerOverride> }
/** Which layer properties to restore when applying a saved layer state. */
export interface LayerRestoreMask { on: boolean; freeze: boolean; lock: boolean; print: boolean; color: boolean; lt: boolean; lw: boolean; transparency: boolean; vpOverrides: boolean }
export const ALL_RESTORE_MASK: LayerRestoreMask = { on: true, freeze: true, lock: true, print: true, color: true, lt: true, lw: true, transparency: true, vpOverrides: false };
/** Custom property or group filter saved per drawing file in the Layer Manager. */
export type LayerFilterDef =
  | { id: string; kind: 'property'; name: string; namePattern?: string; group?: LayerGroup; on?: boolean; freeze?: boolean; lock?: boolean; print?: boolean; hasTransparency?: boolean; hasVpOverride?: boolean }
  | { id: string; kind: 'group'; name: string; layers: string[] };
/** `props`: the colour, linetype and lineweight new objects take (absent = ByLayer). `dimLayer`: the layer new
 * dimensions go on (DIMLAYER; '.' the current layer; absent = LV-ANNO, src/model/cadDimTools.ts); `mlLayer` the same for
 * new multileaders (MLEADERLAYER, src/model/cadMleader.ts). `ordDatum`: the datum point ordinate dimensions measure from,
 * in drawing units (absent = 0,0). `ltScale`: positive linetype scale factor for drawn objects on this file (absent = 1).
 * `base`: drawing insertion base point (BASE / $INSBASE) in drawing units (absent = file's $INSBASE or 0,0).
 * `attDisp`: block attribute visibility setting for this drawing view (ATTDISP; absent = 'normal'). */
export interface CadLayerFile { current?: string; layers?: string[]; states?: LayerStateSet[]; iso?: string[]; isoMode?: 'off' | 'lockFade'; archOn?: Record<string, boolean>; filters?: LayerFilterDef[]; props?: ObjectProps; dimLayer?: string; mlLayer?: string; ordDatum?: [number, number]; ltScale?: number; base?: [number, number]; attDisp?: AttDisp }

/** Where a row of the palette comes from: a drawn layer, one of the architect's, or a reference's (NAME|LAYER). */
export type LayerGroup = 'drawn' | 'arch' | 'ref';
/** `drawingOn`: for the architect's layers, On as the drawing has it (a change back to it drops the app's own setting). */
export interface LayerRef { name: string; group: LayerGroup; ref?: string; layer?: string; drawingOn?: boolean }
/** A change from the palette; a key present with `undefined` (colour, linetype, lineweight, transparency, description) goes back to default. */
export interface LayerPatch { on?: boolean; freeze?: boolean; lock?: boolean; print?: boolean; color?: string; lt?: LinetypeId; lw?: number; transparency?: number; description?: string; newVpFreeze?: boolean }

/** The app's own layers: they keep their names (the schedules and Save DXF find objects by them). */
export const APP_LAYERS = ['LV-SKETCH', 'LV-ANNO', 'LV-HATCH', 'E-TRAY', 'E-CABLE'];
export const DEFAULT_LAYER = 'LV-SKETCH';
const isApp = (name: string) => APP_LAYERS.some((a) => same(a, name));
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const keyOf = (file: string) => file.trim().toLowerCase();

export const layerFileOf = (p: Project, file: string | undefined): CadLayerFile => (file ? p.cadLayerFile?.[keyOf(file)] ?? {} : {});
/** Which of the architect's layers show (1) or not (0), in the drawing's order: as turned on or off in the app, else as
 * the drawing has them. Frozen layers are left to the caller (they stay hidden whatever On says). */
export function archOnOf(p: Project, file: string | undefined, layers: { name: string; on: boolean }[]): Uint8Array {
  const set = layerFileOf(p, file).archOn;
  if (!set || !Object.keys(set).length) return Uint8Array.from(layers.map((l) => (l.on ? 1 : 0)));
  const byName = new Map(Object.entries(set).map(([k, v]) => [k.toLowerCase(), v]));
  return Uint8Array.from(layers.map((l) => ((byName.get(l.name.toLowerCase()) ?? l.on) ? 1 : 0)));
}
/** The project with the drawing's layer record changed (blank fields drop out; an empty record is removed). */
export function withLayerFile(p: Project, file: string, patch: Partial<CadLayerFile>): Project {
  const all = { ...(p.cadLayerFile ?? {}) };
  const next = Object.fromEntries(Object.entries({ ...(all[keyOf(file)] ?? {}), ...patch })
    .filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length))) as CadLayerFile;
  if (Object.keys(next).length) all[keyOf(file)] = next; else delete all[keyOf(file)];
  const { cadLayerFile: _old, ...rest } = p;
  return Object.keys(all).length ? { ...rest, cadLayerFile: all } : rest;
}

/** The layer new lines, polylines, rectangles, circles and arcs go on. */
export const currentLayerOf = (p: Project, file: string | undefined) => layerFileOf(p, file).current ?? DEFAULT_LAYER;
export const withCurrentLayer = (p: Project, file: string, name: string) => withLayerFile(p, file, { current: same(name, DEFAULT_LAYER) ? undefined : name });
/** The colour, linetype and lineweight new lines, polylines, rectangles, circles and arcs take (absent = ByLayer). */
export const newPropsOf = (p: Project, file: string | undefined): ObjectProps => layerFileOf(p, file).props ?? {};
/** New objects' colour, linetype, lineweight, transparency or linetype scale set; a key present with `undefined` goes back to ByLayer / 1. */
export function withNewProps(p: Project, file: string, patch: ObjectProps): Project {
  const clean: ObjectProps = { ...patch };
  if ('transparency' in clean) clean.transparency = clampTransparency(clean.transparency);
  if ('ltScale' in clean) {
    const s = clean.ltScale;
    clean.ltScale = s !== undefined && Number.isFinite(s) && s > 0 && Math.abs(s - 1) >= 1e-12 ? s : undefined;
  }
  const next = Object.fromEntries(Object.entries({ ...newPropsOf(p, file), ...clean }).filter(([, v]) => v !== undefined && v !== '')) as ObjectProps;
  return withLayerFile(p, file, { props: Object.keys(next).length ? next : undefined });
}
/** Default linetype scale factor for drawn objects (1 = dashes at 1:100 paper mm). */
export const DEFAULT_LTSCALE = 1;
/** Linetype scale factor for drawn objects on a drawing file (always positive; defaults to 1). */
export function ltScaleOf(p: Project, file: string | undefined): number {
  const v = layerFileOf(p, file).ltScale;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : DEFAULT_LTSCALE;
}
/** Sets the drawing file's linetype scale factor; 1 clears the stored override, non-positive values are ignored. */
export function withLtScale(p: Project, file: string, scale: number): Project {
  if (!Number.isFinite(scale) || scale <= 0) return p;
  return withLayerFile(p, file, { ltScale: Math.abs(scale - DEFAULT_LTSCALE) < 1e-12 ? undefined : scale });
}
/** Explicit project-stored drawing base point (BASE) for `file`, or undefined when none was set in the project. */
export function drawingBaseOverrideOf(p: Pick<Project, 'cadLayerFile'>, file: string | undefined): [number, number] | undefined {
  const b = file ? p.cadLayerFile?.[keyOf(file)]?.base : undefined;
  return Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) ? [b[0], b[1]] : undefined;
}
/** Effective drawing base point (BASE) for `file`: project override, else the drawing file's $INSBASE, else [0, 0]. */
export function drawingBaseOf(p: Pick<Project, 'cadLayerFile'>, file: string | undefined, fileBase?: readonly [number, number]): [number, number] {
  const own = drawingBaseOverrideOf(p, file);
  if (own) return own;
  if (fileBase && Number.isFinite(fileBase[0]) && Number.isFinite(fileBase[1])) return [fileBase[0], fileBase[1]];
  return [0, 0];
}
/** Sets the drawing base point (BASE) for `file`. Setting it back to `fileBase` (default [0, 0]) clears the override. */
export function withDrawingBase(p: Project, file: string, pt: readonly [number, number], fileBase?: readonly [number, number]): Project {
  if (!Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) return p;
  const fallback: [number, number] = fileBase && Number.isFinite(fileBase[0]) && Number.isFinite(fileBase[1]) ? [fileBase[0], fileBase[1]] : [0, 0];
  const matchesFallback = Math.abs(pt[0] - fallback[0]) < 1e-12 && Math.abs(pt[1] - fallback[1]) < 1e-12;
  return withLayerFile(p, file, { base: matchesFallback ? undefined : [pt[0], pt[1]] });
}
/** Block attribute display mode (ATTDISP) for a drawing file; defaults to 'normal'. */
export function attDispOf(p: Pick<Project, 'cadLayerFile'>, file: string | undefined): AttDisp {
  const v = file ? p.cadLayerFile?.[keyOf(file)]?.attDisp : undefined;
  return v === 'on' || v === 'off' ? v : 'normal';
}
/** Sets the block attribute display mode (ATTDISP) for `file`; 'normal' clears the stored override. */
export function withAttDisp(p: Project, file: string, mode: AttDisp): Project {
  return withLayerFile(p, file, { attDisp: mode === 'normal' ? undefined : mode });
}

/** The layers of the objects picked that a layer command changes: those not already as asked, and for Freeze not the
 * current layer (what is drawn on it would not show). `skipped` names a current layer left out. */
export function layersToChange<R extends LayerRef & LayerSnap>(rows: R[], names: string[], patch: Pick<LayerPatch, 'on' | 'freeze' | 'lock'>, current: string): { rows: R[]; skipped?: string } {
  const picked = rows.filter((r) => names.some((n) => same(n, r.name)));
  const skipped = patch.freeze ? picked.find((r) => same(r.name, current))?.name : undefined;
  const changes = (r: R) => ('on' in patch && r.on !== patch.on) || ('freeze' in patch && !!r.freeze !== patch.freeze) || ('lock' in patch && !!r.lock !== patch.lock);
  return { rows: picked.filter((r) => !(skipped && same(r.name, skipped)) && changes(r)), skipped };
}

/** A typed filter: * for any run of characters, ? for one; without either, the text anywhere in the name. Case ignored. */
export function matchesFilter(name: string, pattern: string): boolean {
  const f = pattern.trim();
  if (!f) return true;
  if (!/[*?]/.test(f)) return name.toLowerCase().includes(f.toLowerCase());
  const re = new RegExp(`^${f.split('').map((ch) => (ch === '*' ? '.*' : ch === '?' ? '.' : ch.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('')}$`, 'i');
  return re.test(name);
}

/** Whether a layer row matches a custom property or group filter. */
export function matchesLayerFilter(r: LayerRef & LayerSnap, filter: LayerFilterDef, hasVpOverride = false): boolean {
  if (filter.kind === 'group') return filter.layers.some((l) => same(l, r.name));
  if (filter.namePattern && !matchesFilter(r.name, filter.namePattern)) return false;
  if (filter.group !== undefined && r.group !== filter.group) return false;
  if (filter.on !== undefined && r.on !== filter.on) return false;
  if (filter.freeze !== undefined && !!r.freeze !== filter.freeze) return false;
  if (filter.lock !== undefined && !!r.lock !== filter.lock) return false;
  if (filter.print !== undefined && (r.print ?? true) !== filter.print) return false;
  if (filter.hasTransparency !== undefined && ((r.transparency ?? 0) > 0) !== filter.hasTransparency) return false;
  if (filter.hasVpOverride !== undefined && hasVpOverride !== filter.hasVpOverride) return false;
  return true;
}

/** Adds or replaces a custom filter on the drawing file. */
export function withLayerFilter(p: Project, file: string, filter: LayerFilterDef): Project {
  const list = (layerFileOf(p, file).filters ?? []).filter((f) => f.id !== filter.id);
  return withLayerFile(p, file, { filters: [...list, filter] });
}
/** Removes a custom filter from the drawing file. */
export function withoutLayerFilter(p: Project, file: string, id: string): Project {
  return withLayerFile(p, file, { filters: (layerFileOf(p, file).filters ?? []).filter((f) => f.id !== id) });
}

/** Layer names configured with `newVpFreeze: true` on this drawing file (drawn, architect, and reference layers). */
export function newVpFrozenLayers(p: Project, file: string | undefined): string[] {
  if (!file) return [];
  const out: string[] = [];
  for (const [name, st] of Object.entries(layerStylesOf(p, file))) if (st.newVpFreeze) out.push(name);
  for (const r of refsOf(p, file)) {
    for (const [layer, st] of Object.entries(r.layers ?? {})) if (st.newVpFreeze) out.push(`${r.name}|${layer}`);
  }
  return out;
}

/** The first free name Layer1, Layer2 … */
export function newLayerName(taken: string[]): string {
  for (let i = 1; ; i++) if (!taken.some((t) => same(t, `Layer${i}`))) return `Layer${i}`;
}
/** A new, empty drawn layer (kept so it lists before anything is drawn on it). */
export function withNewLayer(p: Project, file: string, name: string): Project {
  const f = layerFileOf(p, file);
  return withLayerFile(p, file, { layers: [...(f.layers ?? []), name] });
}

/** Why a layer cannot be renamed, if it cannot. */
export function renameRefusal(r: LayerRef): string | undefined {
  if (r.group === 'arch') return 'The architect\'s layers keep their names.';
  if (r.group === 'ref') return 'A reference\'s layers keep their names.';
  if (isApp(r.name)) return `${r.name} is one of the app's own layers; it keeps its name.`;
  return undefined;
}
export const BAD_CHARS = /[<>/\\":;?*|,=`]/;
/** Why `LAYER N <name>` cannot add a layer with this name, if it cannot: the naming rules of Rename. `taken`: every layer name of the drawing. */
export function newLayerRefusal(name: string, taken: string[]): string | undefined {
  if (BAD_CHARS.test(name)) return 'LAYER  A layer name cannot have < > / \\ " : ; ? * | , = or `.';
  if (isApp(name) || taken.some((t) => same(t, name))) return `LAYER  ${name} already exists.`;
  return undefined;
}
/** A drawn layer renamed: the objects on it, its style, the current layer, the states, Isolate's set and the layouts'
 * viewport freezes follow. `taken`: every layer name of the drawing (the architect's and references' too). */
export function renameLayer(p: Project, file: string, from: string, to: string, taken: string[]): { project: Project } | { error: string } {
  const name = to.trim();
  const refused = renameRefusal({ name: from, group: 'drawn' });
  if (refused) return { error: refused };
  if (!name) return { error: 'A layer needs a name.' };
  if (BAD_CHARS.test(name)) return { error: 'A layer name cannot have < > / \\ " : ; ? * | , = or `.' };
  if (isApp(name) || taken.some((t) => same(t, name) && !same(t, from))) return { error: `There is already a layer ${name}.` };
  if (name === from) return { project: p };
  const ren = (l: string) => (same(l, from) ? name : l);
  let q = withSketchItems(p, file, sketchOf(p, file).map((it): SketchItem => (same(it.layer, from) ? { ...it, layer: name } : it)));
  const st = styleOf(layerStylesOf(q, file), from);
  if (Object.keys(st).length) q = withLayerStyle(withLayerStyle(q, file, from, { color: undefined, lock: undefined, hidden: undefined, noPrint: undefined, lt: undefined, lw: undefined, freeze: undefined, transparency: undefined, description: undefined, newVpFreeze: undefined }), file, name, st);
  const f = layerFileOf(q, file);
  const keys = <T>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [ren(k), v])) : undefined);
  q = withLayerFile(q, file, {
    current: f.current && ren(f.current),
    layers: f.layers?.map(ren),
    states: f.states?.map((s) => ({ ...s, layers: keys(s.layers)!, ...(s.vpFrozen ? { vpFrozen: s.vpFrozen.map(ren) } : {}), ...(s.vpOverrides ? { vpOverrides: keys(s.vpOverrides) } : {}) })),
    iso: Array.isArray(f.iso) ? f.iso.map(ren) : undefined,
    filters: f.filters?.map((fl) => (fl.kind === 'group' ? { ...fl, layers: fl.layers.map(ren) } : fl))
  });
  // The layouts of this plan: a layer frozen or overridden in one of their viewports follows the rename.
  const hasVpRef = (v: { frozen?: string[]; layerOverrides?: Record<string, unknown> }) =>
    v.frozen?.some((l) => same(l, from)) || (v.layerOverrides && Object.keys(v.layerOverrides).some((l) => same(l, from)));
  if (q.drawingSet?.sheets.some((s) => s.viewports?.some(hasVpRef))) {
    q = { ...q, drawingSet: { ...q.drawingSet, sheets: q.drawingSet.sheets.map((s) => {
      if (!s.viewports || !same(planOfLevel(q, { building: s.buildingId ?? '', level: s.levelId ?? '' })?.file ?? '', file)) return s;
      return { ...s, viewports: s.viewports.map((v) => ({ ...v, ...(v.frozen ? { frozen: v.frozen.map(ren) } : {}), ...(v.layerOverrides ? { layerOverrides: keys(v.layerOverrides) } : {}) })) };
    }) } };
  }
  const fk = keyOf(file), dwgL = q.cadLayouts?.[fk];
  if (dwgL?.some((l) => l.viewports.some(hasVpRef))) {
    q = { ...q, cadLayouts: { ...q.cadLayouts, [fk]: dwgL.map((l) => ({ ...l, viewports: l.viewports.map((v) => ({ ...v, ...(v.frozen ? { frozen: v.frozen.map(ren) } : {}), ...(v.layerOverrides ? { layerOverrides: keys(v.layerOverrides) } : {}) })) })) } };
  }
  return { project: q };
}

/** Why a layer cannot be deleted, if it cannot: only an empty drawn layer that is not current. */
export function deleteRefusal(r: LayerRef, objects: number, current: string): string | undefined {
  if (r.group !== 'drawn') return `${r.name}: ${r.group === 'arch' ? 'the architect\'s layers' : 'a reference\'s layers'} cannot be deleted.`;
  if (isApp(r.name)) return `${r.name} is one of the app's own layers.`;
  if (same(r.name, current)) return `${r.name} is the current layer; set another one current first.`;
  if (objects) return `${r.name} has ${objects} object${objects === 1 ? '' : 's'} on it; erase or move them first.`;
  return undefined;
}
export function withoutLayer(p: Project, file: string, name: string): Project {
  const f = layerFileOf(p, file);
  const q = withLayerStyle(p, file, name, { color: undefined, lock: undefined, hidden: undefined, noPrint: undefined, lt: undefined, lw: undefined, freeze: undefined, transparency: undefined, description: undefined, newVpFreeze: undefined });
  return withLayerFile(q, file, { layers: f.layers?.filter((l) => !same(l, name)), iso: Array.isArray(f.iso) ? f.iso.filter((l) => !same(l, name)) : undefined });
}

/** A change made on one or more rows at once. A reference's layers take On, Print, colour, linetype, lineweight,
 * transparency, description and new-viewport freeze; the architect's also take Freeze and Lock (their On kept in `archOn`). */
export function applyLayerPatch(p: Project, file: string, rows: LayerRef[], patch: LayerPatch): Project {
  let q = p;
  const has = (k: keyof LayerPatch) => k in patch;
  const archOn: Record<string, boolean | undefined> = {};
  for (const r of rows) {
    if (r.group === 'ref') {
      const s: Parameters<typeof withRefLayer>[4] = {};
      if (has('on')) s.hidden = !patch.on;
      if (has('print')) s.noPrint = !patch.print;
      if (has('color')) s.color = patch.color;
      if (has('lt')) s.lt = patch.lt;
      if (has('lw')) s.lw = patch.lw;
      if (has('transparency')) s.transparency = patch.transparency;
      if (has('description')) s.description = patch.description;
      if (has('newVpFreeze')) s.newVpFreeze = patch.newVpFreeze;
      if (Object.keys(s).length && r.ref) q = withRefLayer(q, file, r.ref, r.layer ?? r.name, s);
      continue;
    }
    const s: LayerStyle = {};
    if (has('on')) { if (r.group === 'arch') archOn[r.name] = r.drawingOn === !!patch.on ? undefined : !!patch.on; else s.hidden = !patch.on; }
    if (has('freeze')) s.freeze = patch.freeze;
    if (has('lock')) s.lock = patch.lock;
    if (has('color')) s.color = patch.color;
    if (has('print')) s.noPrint = !patch.print;
    if (has('lt')) s.lt = patch.lt;
    if (has('lw')) s.lw = patch.lw;
    if (has('transparency')) s.transparency = patch.transparency;
    if (has('description')) s.description = patch.description;
    if (has('newVpFreeze')) s.newVpFreeze = patch.newVpFreeze;
    if (Object.keys(s).length) q = withLayerStyle(q, file, r.name, s);
  }
  if (Object.keys(archOn).length) {
    const before = layerFileOf(q, file).archOn ?? {};
    const kept = Object.entries(before).filter(([k]) => !Object.keys(archOn).some((n) => same(n, k)));
    const set = [...kept, ...Object.entries(archOn).filter((e): e is [string, boolean] => e[1] !== undefined)];
    q = withLayerFile(q, file, { archOn: set.length ? Object.fromEntries(set) : undefined });
  }
  return q;
}

/** What a layer state keeps of each row: On, Freeze, Lock, Plot, colour, linetype, lineweight, transparency, description, newVpFreeze. */
export const snapshotOf = (rows: (LayerRef & LayerSnap)[]): Record<string, LayerSnap> =>
  Object.fromEntries(rows.map((r) => [r.name, {
    on: r.on,
    ...(r.freeze ? { freeze: true } : {}),
    ...(r.lock ? { lock: true } : {}),
    ...(r.print === false ? { print: false } : {}),
    ...(r.color ? { color: r.color } : {}),
    ...(r.lt ? { lt: r.lt } : {}),
    ...(r.lw ? { lw: r.lw } : {}),
    ...(r.transparency ? { transparency: r.transparency } : {}),
    ...(r.description ? { description: r.description } : {}),
    ...(r.newVpFreeze ? { newVpFreeze: true } : {})
  }]));
/** The rows put back as the snapshot has them (rows it does not name stay as they are). Only properties enabled in
 * `mask` (default: all) are restored. The current layer is never frozen (`kept` names it). */
export function restoreSnapshot(p: Project, file: string, rows: LayerRef[], snap: Record<string, LayerSnap>, mask?: Partial<LayerRestoreMask>): { project: Project; kept?: string } {
  let q = p, kept: string | undefined;
  const current = currentLayerOf(p, file);
  const m: LayerRestoreMask = { ...ALL_RESTORE_MASK, ...mask };
  const hasFull = Object.values(snap).some((s) => 'print' in s || 'lt' in s || 'lw' in s);
  for (const r of rows) {
    const s = snap[r.name] ?? Object.entries(snap).find(([k]) => same(k, r.name))?.[1];
    if (!s) continue;
    const patch: LayerPatch = {};
    if (m.on) patch.on = s.on;
    if (m.freeze) {
      const freeze = s.freeze && !(r.group === 'drawn' && same(r.name, current));
      if (s.freeze && !freeze) kept = r.name;
      patch.freeze = freeze;
    }
    if (m.lock) patch.lock = s.lock;
    if (m.color) patch.color = s.color;
    if (m.transparency) patch.transparency = s.transparency;
    if (m.print && (hasFull || 'print' in s)) patch.print = s.print !== false;
    if (m.lt && (hasFull || 'lt' in s)) patch.lt = s.lt;
    if (m.lw && (hasFull || 'lw' in s)) patch.lw = s.lw;
    if (Object.keys(patch).length) q = applyLayerPatch(q, file, [r], patch);
  }
  return { project: q, kept };
}

/** Layer states: saved under a name (the same name replaces it), updated, renamed, restored, deleted, imported/exported. */
export function withSavedState(p: Project, file: string, name: string, rows: (LayerRef & LayerSnap)[], opts?: { description?: string; vpFrozen?: string[]; vpOverrides?: Record<string, VpLayerOverride> }): Project {
  const existing = (layerFileOf(p, file).states ?? []).find((s) => same(s.name, name));
  const list = (layerFileOf(p, file).states ?? []).filter((s) => !same(s.name, name));
  const desc = opts?.description !== undefined ? opts.description.trim() || undefined : existing?.description;
  const next: LayerStateSet = {
    name: name.trim(),
    ...(desc ? { description: desc } : {}),
    layers: snapshotOf(rows),
    ...(opts?.vpFrozen?.length ? { vpFrozen: [...opts.vpFrozen] } : {}),
    ...(opts?.vpOverrides && Object.keys(opts.vpOverrides).length ? { vpOverrides: opts.vpOverrides } : {})
  };
  return withLayerFile(p, file, { states: [...list, next] });
}
export function updateState(p: Project, file: string, name: string, rows: (LayerRef & LayerSnap)[], opts?: { vpFrozen?: string[]; vpOverrides?: Record<string, VpLayerOverride> }): Project {
  const existing = (layerFileOf(p, file).states ?? []).find((s) => same(s.name, name));
  if (!existing) return p;
  return withLayerFile(p, file, {
    states: (layerFileOf(p, file).states ?? []).map((s) => {
      if (!same(s.name, name)) return s;
      const { vpFrozen: _f, vpOverrides: _o, ...rest } = s;
      return {
        ...rest,
        layers: snapshotOf(rows),
        ...(opts?.vpFrozen?.length ? { vpFrozen: [...opts.vpFrozen] } : {}),
        ...(opts?.vpOverrides && Object.keys(opts.vpOverrides).length ? { vpOverrides: opts.vpOverrides } : {})
      };
    })
  });
}
export function renameState(p: Project, file: string, from: string, to: string, description?: string): Project {
  const trimmed = to.trim();
  if (!trimmed) return p;
  const states = layerFileOf(p, file).states ?? [];
  if (states.some((s) => !same(s.name, from) && same(s.name, trimmed))) return p;
  return withLayerFile(p, file, {
    states: states.map((s) => {
      if (!same(s.name, from)) return s;
      const desc = description !== undefined ? description.trim() || undefined : s.description;
      const { description: _d, ...rest } = s;
      return { ...rest, name: trimmed, ...(desc ? { description: desc } : {}) };
    })
  });
}
export function restoreState(p: Project, file: string, name: string, rows: LayerRef[], mask?: Partial<LayerRestoreMask>): { project: Project; kept?: string; vpFrozen?: string[]; vpOverrides?: Record<string, VpLayerOverride> } | undefined {
  const s = layerFileOf(p, file).states?.find((x) => same(x.name, name));
  if (!s) return undefined;
  const r = restoreSnapshot(p, file, rows, s.layers, mask);
  return { ...r, ...(mask?.vpOverrides ? { vpFrozen: s.vpFrozen ?? [], vpOverrides: s.vpOverrides ?? {} } : {}) };
}
export const withoutState = (p: Project, file: string, name: string) => withLayerFile(p, file, { states: layerFileOf(p, file).states?.filter((s) => !same(s.name, name)) });

/** Exports a layer state as JSON text. */
export function exportLayerStateJson(state: LayerStateSet): string {
  return JSON.stringify({ format: 'lvds-layer-state', version: 1, state }, null, 2);
}
/** Parses an imported layer state JSON file. */
export function parseLayerStateJson(text: string): { state: LayerStateSet } | { error: string } {
  try {
    const raw = JSON.parse(text) as unknown;
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const s = obj && obj.state && typeof obj.state === 'object' ? (obj.state as Record<string, unknown>) : obj;
    if (!s || typeof s.name !== 'string' || !s.name.trim() || !s.layers || typeof s.layers !== 'object' || Array.isArray(s.layers)) {
      return { error: 'Not a valid layer state file.' };
    }
    const layers: Record<string, LayerSnap> = {};
    for (const [k, v] of Object.entries(s.layers as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const o = v as Record<string, unknown>;
      layers[k] = {
        on: o.on !== false,
        ...(o.freeze === true ? { freeze: true } : {}),
        ...(o.lock === true ? { lock: true } : {}),
        ...(o.print === false ? { print: false } : {}),
        ...(typeof o.color === 'string' && o.color ? { color: o.color } : {}),
        ...(typeof o.lt === 'string' && o.lt ? { lt: o.lt as LinetypeId } : {}),
        ...(typeof o.lw === 'number' && Number.isFinite(o.lw) && o.lw > 0 ? { lw: o.lw } : {}),
        ...(typeof o.transparency === 'number' && Number.isFinite(o.transparency) && o.transparency > 0 ? { transparency: clampTransparency(o.transparency) } : {})
      };
    }
    return {
      state: {
        name: s.name.trim(),
        ...(typeof s.description === 'string' && s.description.trim() ? { description: s.description.trim() } : {}),
        layers
      }
    };
  } catch {
    return { error: 'Could not read layer state JSON.' };
  }
}

/** Isolate: every layer but those kept turns off (or locks in 'lockFade' mode); the layers changed are kept for Unisolate. */
export function isolate(p: Project, file: string, rows: (LayerRef & LayerSnap)[], keep: string[], mode: 'off' | 'lockFade' = 'off') {
  const others = mode === 'lockFade'
    ? rows.filter((r) => !keep.some((k) => same(k, r.name)) && r.group !== 'ref' && !r.lock)
    : rows.filter((r) => !keep.some((k) => same(k, r.name)) && r.on);
  const before = isoOf(p, file);
  const q = applyLayerPatch(p, file, others, mode === 'lockFade' ? { lock: true } : { on: false });
  return {
    project: withLayerFile(q, file, {
      iso: [...before, ...others.map((r) => r.name).filter((n) => !before.some((b) => same(b, n)))],
      isoMode: mode === 'lockFade' ? 'lockFade' : undefined
    }),
    off: others.length
  };
}
/** Unisolate: the layers Isolate turned off (or locked) back as they were (undefined when nothing was isolated). */
export function unisolate(p: Project, file: string, rows: LayerRef[]): Project | undefined {
  const iso = isoOf(p, file);
  if (!iso.length) return undefined;
  const mode = layerFileOf(p, file).isoMode === 'lockFade' ? 'lockFade' : 'off';
  const back = rows.filter((r) => iso.some((n) => same(n, r.name)));
  return withLayerFile(applyLayerPatch(p, file, back, mode === 'lockFade' ? { lock: false } : { on: true }), file, { iso: undefined, isoMode: undefined });
}
/** The layers Isolate turned off (an older record that is not a list counts as none). */
const isoOf = (p: Project, file: string): string[] => { const v = layerFileOf(p, file).iso; return Array.isArray(v) ? v : []; };

/** Zoom extents without frozen layers: the box of the architect's lines on the layers kept, in drawing units (the
 * lines are relative to the origin). Undefined when none is kept. */
export function extentsOf(segs: ArrayLike<number>, segLayers: ArrayLike<number>, origin: [number, number], keep: (layer: number) => boolean): [number, number, number, number] | undefined {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < segLayers.length; i++) {
    if (!keep(segLayers[i])) continue;
    for (const k of [0, 2]) {
      const x = segs[i * 4 + k], y = segs[i * 4 + k + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x0 <= x1 ? [x0 + origin[0], y0 + origin[1], x1 + origin[0], y1 + origin[1]] : undefined;
}
