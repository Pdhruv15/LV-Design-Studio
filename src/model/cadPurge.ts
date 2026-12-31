import type { Project, SketchItem } from '../types';
import { blockDefsOf, type CadBlockDef } from './cadBlocks';
import { APP_LAYERS, currentLayerOf, layerFileOf, matchesFilter, withoutLayer } from './cadLayerState';
import { layerStylesOf } from './cadLayerStyle';
import { withLinetypes } from './cadLinetypes';
import { planOfLevel } from './cadPlans';
import { sketchOf } from './cadSketch';
import { dimStylesOf, dimStylesToStore, mleaderStylesOf, mleaderStylesToStore, STANDARD, textStylesOf, textStylesToStore } from './cadStyles';

/** Design CAD → Purge (PU, PURGE, -PURGE; S16 of the 2D gap plan): finds and removes unused user block definitions,
 * empty drawn layers, and unused text, dimension and multileader styles. Never offers Layer 0, the current layer, the
 * app's own layers, layers with objects or references in blocks/states/viewports, architect layers, or Standard/current
 * styles. Pure functions returning a new Project (one undo step). */

export type PurgeKind = 'blocks' | 'layers' | 'textStyles' | 'dimStyles' | 'mleaderStyles' | 'linetypes';

export const PURGE_KINDS: readonly { id: PurgeKind; label: string; singular: string; plural: string }[] = [
  { id: 'blocks', label: 'Blocks', singular: 'block', plural: 'blocks' },
  { id: 'layers', label: 'Layers', singular: 'layer', plural: 'layers' },
  { id: 'textStyles', label: 'Text styles', singular: 'text style', plural: 'text styles' },
  { id: 'dimStyles', label: 'Dimension styles', singular: 'dimension style', plural: 'dimension styles' },
  { id: 'mleaderStyles', label: 'Multileader styles', singular: 'multileader style', plural: 'multileader styles' },
  { id: 'linetypes', label: 'Linetypes', singular: 'linetype', plural: 'linetypes' }
];

export type PurgeSet = Record<PurgeKind, string[]>;
export type PurgeCounts = Record<PurgeKind, number>;

export interface PurgeOptions {
  /** Architect layer names of this drawing (never purgeable). */
  archLayers?: readonly string[];
  /** Block names currently protected (for example, open in the block editor). */
  protectedBlocks?: readonly string[];
  /** Repeat passes until nothing more becomes unused (nested blocks, and layers/styles only used inside them). */
  nested?: boolean;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const low = (s: string) => s.toLowerCase();
const MARKUP_LAYERS = ['E-MARKUP', 'E-MARKUP-BLUE', 'E-MARKUP-BLACK'];

export const emptyPurgeSet = (): PurgeSet => ({ blocks: [], layers: [], textStyles: [], dimStyles: [], mleaderStyles: [], linetypes: [] });

export const purgeCountsOf = (s: PurgeSet): PurgeCounts => ({
  blocks: s.blocks.length,
  layers: s.layers.length,
  textStyles: s.textStyles.length,
  dimStyles: s.dimStyles.length,
  mleaderStyles: s.mleaderStyles.length,
  linetypes: s.linetypes.length
});

export const purgeTotalOf = (c: PurgeCounts): number =>
  c.blocks + c.layers + c.textStyles + c.dimStyles + c.mleaderStyles + c.linetypes;

/** Every SketchItem across all drawings and all block definitions in the project (for project-wide styles). */
function allProjectItems(p: Project): SketchItem[] {
  const out: SketchItem[] = [];
  for (const s of p.cadSketch ?? []) for (const it of s.items) out.push(it);
  for (const t of p.cadBlockDefs ?? []) for (const d of t.defs) for (const it of d.items) out.push(it);
  return out;
}

/** One pass of directly unused items (blocks not inserted by the sketch or any other block; empty, unreferenced drawn
 * layers; non-Standard, non-current styles with no referencing objects). */
function unusedOnce(p: Project, file: string, opts: PurgeOptions = {}): PurgeSet {
  const sketch = sketchOf(p, file);
  const defs = blockDefsOf(p, file);
  const arch = new Set((opts.archLayers ?? []).map(low));
  const protBlocks = new Set((opts.protectedBlocks ?? []).map(low));

  // 1. Blocks: used if inserted directly on this drawing, protected, or inserted by another block definition.
  const usedBlocks = new Set<string>(protBlocks);
  for (const it of sketch) if (it.kind === 'insert' && it.block) usedBlocks.add(low(it.block));
  for (const d of defs) {
    for (const it of d.items) {
      if (it.kind === 'insert' && it.block && !same(it.block, d.name)) usedBlocks.add(low(it.block));
    }
  }
  const blocks = defs.filter((d) => !usedBlocks.has(low(d.name))).map((d) => d.name);

  // 2. Layers: drawn layers on this file with no objects, not protected, not in blocks, states, iso or viewport freezes.
  const lf = layerFileOf(p, file);
  const styles = layerStylesOf(p, file);
  const protectedLayers = new Set<string>([
    '0',
    ...APP_LAYERS.map(low),
    ...MARKUP_LAYERS.map(low),
    low(currentLayerOf(p, file)),
    ...arch
  ]);
  if (lf.dimLayer && lf.dimLayer !== '.') protectedLayers.add(low(lf.dimLayer));
  if (lf.mlLayer && lf.mlLayer !== '.') protectedLayers.add(low(lf.mlLayer));
  for (const it of sketch) protectedLayers.add(low(it.layer));
  for (const d of defs) for (const it of d.items) protectedLayers.add(low(it.layer));
  for (const st of lf.states ?? []) for (const k of Object.keys(st.layers)) protectedLayers.add(low(k));
  if (Array.isArray(lf.iso)) for (const l of lf.iso) protectedLayers.add(low(l));
  for (const m of p.cadLayers ?? []) protectedLayers.add(low(m.layer));
  for (const s of p.drawingSet?.sheets ?? []) {
    if (!s.viewports?.length) continue;
    const planFile = planOfLevel(p, { building: s.buildingId ?? '', level: s.levelId ?? '' })?.file ?? '';
    if (!same(planFile, file)) continue;
    for (const v of s.viewports) for (const l of v.frozen ?? []) protectedLayers.add(low(l));
  }
  const seenLayer = new Set<string>();
  const layers: string[] = [];
  for (const name of [...(lf.layers ?? []), ...Object.keys(styles)]) {
    const k = low(name);
    if (seenLayer.has(k) || protectedLayers.has(k)) continue;
    seenLayer.add(k);
    layers.push(name);
  }

  // 3. Project-wide styles: Standard and the current style are never purged; dim/mleader styles used on any drawing or
  // block stay protected.
  const allItems = allProjectItems(p);

  const ts = textStylesOf(p);
  const textStyles = ts.styles
    .filter((s) => !same(s.name, STANDARD) && !same(s.name, ts.current))
    .map((s) => s.name);

  const usedDim = new Set<string>([low(STANDARD), low(dimStylesOf(p).current)]);
  for (const it of allItems) if (it.dimStyle) usedDim.add(low(it.dimStyle));
  const dimStyles = dimStylesOf(p).styles
    .filter((s) => !usedDim.has(low(s.name)))
    .map((s) => s.name);

  const usedMl = new Set<string>([low(STANDARD), low(mleaderStylesOf(p).current)]);
  for (const it of allItems) if (it.ml?.style) usedMl.add(low(it.ml.style));
  const mleaderStyles = mleaderStylesOf(p).styles
    .filter((s) => !usedMl.has(low(s.name)))
    .map((s) => s.name);

  // Loaded linetypes: unused when not referenced by any sketch object, block def, layer style or new-object default.
  const usedLt = new Set<string>();
  for (const it of allItems) if (it.lt) usedLt.add(low(it.lt));
  for (const rec of Object.values(p.cadLayerStyle ?? {})) for (const st of Object.values(rec)) if (st.lt) usedLt.add(low(st.lt));
  for (const lf of Object.values(p.cadLayerFile ?? {})) if (lf.props?.lt) usedLt.add(low(lf.props.lt));
  const lts = (rec: Record<string, { lt?: string }> | undefined) => { for (const st of Object.values(rec ?? {})) if (st.lt) usedLt.add(low(st.lt)); };
  for (const refs of Object.values(p.cadRefs ?? {})) for (const r of refs) lts(r.layers);
  for (const lf of Object.values(p.cadLayerFile ?? {})) for (const s of lf.states ?? []) { lts(s.layers); lts(s.vpOverrides); }
  for (const s of p.drawingSet?.sheets ?? []) if (s.kind === 'plan') for (const v of s.viewports ?? []) lts(v.layerOverrides);
  for (const list of Object.values(p.cadLayouts ?? {})) for (const l of list) for (const v of l.viewports) lts(v.layerOverrides);
  const linetypes = (p.cadLinetypes ?? []).filter((lt) => !usedLt.has(low(lt.name))).map((lt) => lt.name);
  return { blocks, layers, textStyles, dimStyles, mleaderStyles, linetypes };
}

/** Removes the specified block definitions from `file` (dropping empty tables cleanly). */
function withoutBlocks(p: Project, file: string, names: ReadonlySet<string>): Project {
  if (!names.size || !p.cadBlockDefs?.length) return p;
  const next = p.cadBlockDefs
    .map((t) => (same(t.file, file) ? { ...t, defs: t.defs.filter((d: CadBlockDef) => !names.has(low(d.name))) } : t))
    .filter((t) => t.defs.length > 0);
  const { cadBlockDefs: _old, ...rest } = p;
  return next.length ? { ...rest, cadBlockDefs: next } : rest;
}

/** Removes one validated pass of items from `p`. */
function applyPass(p: Project, file: string, rm: PurgeSet): Project {
  let q = p;
  if (rm.blocks.length) q = withoutBlocks(q, file, new Set(rm.blocks.map(low)));
  for (const l of rm.layers) q = withoutLayer(q, file, l);
  if (rm.textStyles.length) {
    const drop = new Set(rm.textStyles.map(low));
    const ts = textStylesOf(q);
    const keep = textStylesToStore({ ...ts, styles: ts.styles.filter((s) => !drop.has(low(s.name))) });
    const { cadTextStyles: _t, ...rest } = q;
    q = keep ? { ...rest, cadTextStyles: keep } : rest;
  }
  if (rm.dimStyles.length) {
    const drop = new Set(rm.dimStyles.map(low));
    const ds = dimStylesOf(q);
    const keep = dimStylesToStore(q, { ...ds, styles: ds.styles.filter((s) => !drop.has(low(s.name))) });
    const { cadDimStyles: _d, ...rest } = q;
    q = keep ? { ...rest, cadDimStyles: keep } : rest;
  }
  if (rm.mleaderStyles.length) {
    const drop = new Set(rm.mleaderStyles.map(low));
    const ms = mleaderStylesOf(q);
    const keep = mleaderStylesToStore({ ...ms, styles: ms.styles.filter((s) => !drop.has(low(s.name))) });
    const { cadMleaderStyles: _m, ...rest } = q;
    q = keep ? { ...rest, cadMleaderStyles: keep } : rest;
  }
  if (rm.linetypes.length && q.cadLinetypes?.length) {
    const drop = new Set(rm.linetypes.map(low));
    q = withLinetypes(q, q.cadLinetypes.filter((lt) => !drop.has(low(lt.name))));
  }
  return q;
}

const appendUnique = (acc: PurgeSet, add: PurgeSet) => {
  for (const { id } of PURGE_KINDS) {
    const seen = new Set(acc[id].map(low));
    for (const n of add[id]) if (!seen.has(low(n))) { seen.add(low(n)); acc[id].push(n); }
  }
};

/** Unused items available to purge on `file`. With `nested: true`, simulates iterative passes so nested unused blocks
 * and any layers or styles used only inside them are included as well. */
export function findUnused(p: Project, file: string, opts: PurgeOptions = {}): PurgeSet {
  if (!opts.nested) return unusedOnce(p, file, opts);
  const acc = emptyPurgeSet();
  let cur = p;
  for (let i = 0; i < 32; i += 1) {
    const step = unusedOnce(cur, file, opts);
    if (!purgeTotalOf(purgeCountsOf(step))) break;
    appendUnique(acc, step);
    cur = applyPass(cur, file, step);
  }
  return acc;
}

export interface PurgeResult {
  project: Project;
  removed: PurgeSet;
  counts: PurgeCounts;
  total: number;
}

/** Removes the requested subset of unused items. Only items verified unused are removed; when `opts.nested` is true,
 * repeats passes over the requested set so dependent items checked together (e.g. a parent block and its child block or
 * layer) are all purged in one undo step. */
export function purgeSelected(p: Project, file: string, pick: Partial<PurgeSet>, opts: PurgeOptions = {}): PurgeResult {
  const want: Record<PurgeKind, Set<string>> = {
    blocks: new Set((pick.blocks ?? []).map(low)),
    layers: new Set((pick.layers ?? []).map(low)),
    textStyles: new Set((pick.textStyles ?? []).map(low)),
    dimStyles: new Set((pick.dimStyles ?? []).map(low)),
    mleaderStyles: new Set((pick.mleaderStyles ?? []).map(low)),
    linetypes: new Set((pick.linetypes ?? []).map(low))
  };
  const removed = emptyPurgeSet();
  let cur = p;
  const maxPasses = opts.nested ? 32 : 1;
  for (let i = 0; i < maxPasses; i += 1) {
    const avail = unusedOnce(cur, file, opts);
    const step = emptyPurgeSet();
    for (const { id } of PURGE_KINDS) {
      step[id] = avail[id].filter((n) => want[id].has(low(n)));
    }
    if (!purgeTotalOf(purgeCountsOf(step))) break;
    appendUnique(removed, step);
    cur = applyPass(cur, file, step);
  }
  const counts = purgeCountsOf(removed);
  return { project: cur, removed, counts, total: purgeTotalOf(counts) };
}

/** Purges all unused items (one pass when `nested` is false; repeats until nothing changes when `nested` is true). */
export function purgeAll(p: Project, file: string, opts: PurgeOptions = {}): PurgeResult {
  const removed = emptyPurgeSet();
  let cur = p;
  const maxPasses = opts.nested ? 32 : 1;
  for (let i = 0; i < maxPasses; i += 1) {
    const step = unusedOnce(cur, file, opts);
    if (!purgeTotalOf(purgeCountsOf(step))) break;
    appendUnique(removed, step);
    cur = applyPass(cur, file, step);
  }
  const counts = purgeCountsOf(removed);
  return { project: cur, removed, counts, total: purgeTotalOf(counts) };
}

/** Plain-language summary of what was removed: "3 blocks, 2 layers removed" or "Nothing to purge." */
export function purgeSummary(counts: PurgeCounts): string {
  const parts: string[] = [];
  for (const k of PURGE_KINDS) {
    const n = counts[k.id];
    if (n > 0) parts.push(`${n} ${n === 1 ? k.singular : k.plural}`);
  }
  return parts.length ? `${parts.join(', ')} removed` : 'Nothing to purge.';
}

/** Filters candidate names by a -PURGE wildcard pattern (default "*" matches everything). */
export function filterPurgeNames(names: readonly string[], pattern: string): string[] {
  const pat = pattern.trim() || '*';
  return names.filter((n) => matchesFilter(n, pat));
}

/** Parses the -PURGE category choice: Blocks, Layers, Text styles, Dim styles, Multileader styles, Linetypes, or All. */
export function parsePurgeKind(raw: string): PurgeKind | 'all' | undefined {
  const t = raw.trim().toLowerCase();
  if (!t || t === 'a' || t === 'all') return 'all';
  if (t === 'b' || t === 'bl' || t === 'block' || t === 'blocks') return 'blocks';
  if (t === 'la' || t === 'layer' || t === 'layers') return 'layers';
  if (t === 'st' || t === 't' || t === 'text' || t === 'text style' || t === 'text styles' || t === 'textstyles') return 'textStyles';
  if (t === 'd' || t === 'dim' || t === 'dim style' || t === 'dim styles' || t === 'dimension' || t === 'dimensions' || t === 'dimension styles') return 'dimStyles';
  if (t === 'm' || t === 'ml' || t === 'mleader' || t === 'mleaders' || t === 'multileader' || t === 'multileaders' || t === 'multileader styles') return 'mleaderStyles';
  if (t === 'lt' || t === 'linetype' || t === 'linetypes') return 'linetypes';
  return undefined;
}
