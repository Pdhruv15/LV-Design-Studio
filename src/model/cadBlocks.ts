import type { Project, SketchItem } from '../types';

/** Design CAD → the drawing's own blocks (BLOCK, S9 of the 2D gap plan): a block definition is a name and the drawn
 * objects it is made of, kept relative to its base point; an insert (`kind: 'insert'`) places a block at pts[0],
 * turned by `rot` and scaled by `sc`. Blocks are kept per drawing, like the drawn objects (`cadBlockDefs`). This
 * module depends on nothing of the sketch model, so the sketch model can expand inserts through it. */

type Pt = [number, number];

/** Block attribute display mode (ATTDISP): Normal follows each attribute's invisible flag, ON shows all, OFF hides all. */
export type AttDisp = 'normal' | 'on' | 'off';

/** Whether an attribute with `invisible` is shown under `attDisp`. */
export const showAttribute = (invisible: boolean | undefined, attDisp: AttDisp = 'normal'): boolean =>
  attDisp === 'on' ? true : attDisp === 'off' ? false : !invisible;

/** A block: its name (unique in the drawing, case aside), the drawing's units when it was made (INSUNITS), a note about
 * it, its objects relative to the base point, and whether it may be exploded. */
export interface CadBlockDef { name: string; units?: number; description?: string; items: SketchItem[]; explodable?: boolean }
export interface CadBlockTable { file: string; defs: CadBlockDef[] }

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const blockDefsOf = (p: Pick<Project, 'cadBlockDefs'>, file: string): CadBlockDef[] => p.cadBlockDefs?.find((t) => same(t.file, file))?.defs ?? [];
export const blockDefOf = (defs: CadBlockDef[], name: string | undefined) => (name ? defs.find((d) => same(d.name, name)) : undefined);
/** The project with a block defined (or redefined: the inserts of that name then show the new objects). */
export function withBlockDef(p: Project, file: string, def: CadBlockDef): Project {
  const rest = (p.cadBlockDefs ?? []).filter((t) => !same(t.file, file));
  const defs = [...blockDefsOf(p, file).filter((d) => !same(d.name, def.name)), def];
  return { ...p, cadBlockDefs: [...rest, { file, defs }] };
}

/** What a block name may not contain (as the drawing programs refuse them). */
export const BAD_NAME_CHARS = /[<>/\\":;?*|=`]/;
/** Why a name cannot be a block's: blank, too long, a forbidden character, or one of the architect's blocks (which the
 * app does not redefine). A name already defined here is allowed: the caller asks whether to redefine it. */
export function blockNameError(name: string, archNames: string[] = []): string | undefined {
  const t = name.trim();
  if (!t) return 'Type a name for the block.';
  if (t.length > 255) return 'A block name has at most 255 characters.';
  if (BAD_NAME_CHARS.test(t)) return 'A block name cannot contain < > / \\ " : ; ? * | = or `.';
  if (archNames.some((n) => same(n, t))) return `The drawing already has a block "${t}" of its own: choose another name.`;
  return undefined;
}
/** An attribute definition drawn as text: on the drawing it shows its tag (in a block, its value). */
export const attdefAsText = (it: SketchItem, value?: string): SketchItem => ({ ...it, kind: 'text', text: value ?? it.tag ?? '' });
/** The attribute definitions of a block, in the order they were drawn (the order of the prompts). */
export const attdefsOf = (def: CadBlockDef | undefined): SketchItem[] => (def?.items ?? []).filter((it) => it.kind === 'attdef' && !!it.tag);
/** Those asked for on insert: not constant, not preset. */
export const askedAttdefs = (def: CadBlockDef | undefined): SketchItem[] => attdefsOf(def).filter((it) => !it.att?.constant && !it.att?.preset);
/** An attribute's value on an insert: the one set, else the definition's default (a constant one is always its default). */
export const attrValue = (ins: Pick<SketchItem, 'attrs'>, ad: SketchItem): string => (ad.att?.constant ? ad.text ?? '' : ins.attrs?.[ad.tag ?? ''] ?? ad.text ?? '');
/** An attribute definition as this insert shows it: where the insert moved the attribute (`attrAt`) over the definition's
 * place, height, rotation, justification and invisible flag. */
export function attdefOnInsert(ins: Pick<SketchItem, 'attrAt'>, ad: SketchItem): SketchItem {
  const o = ins.attrAt?.[ad.tag ?? ''];
  if (!o) return ad;
  const out: SketchItem = { ...ad, pts: [[o.at[0], o.at[1]]] };
  if (o.h !== undefined) out.h = o.h;
  if (o.rot !== undefined) out.rot = o.rot;
  if (o.just !== undefined) out.just = o.just;
  if (o.invisible !== undefined) out.att = { ...ad.att, ...(o.invisible ? { invisible: true as const } : { invisible: undefined }) };
  return out;
}
/** The insert's words (its attribute values), for FIND and the Properties palette. */
export const insertPlainText = (ins: SketchItem, def: CadBlockDef | undefined) => attdefsOf(def).map((ad) => attrValue(ins, ad)).filter(Boolean).join('\n');
/** Whether an object can go into a block: trays and cable routes cannot (they belong to the schedules). */
export const blockable = (it: SketchItem) => !it.tray && !it.cable;

const rot = (p: Pt, a: number): Pt => { const s = Math.sin(a), k = Math.cos(a); return [p[0] * k - p[1] * s, p[0] * s + p[1] * k]; };
/** An object scaled by `k` about the origin, turned by `a` about it, then moved by `to` (its sizes scale, its angles
 * turn). */
export function placed(it: SketchItem, k: number, a: number, to: Pt): SketchItem {
  const map = (p: Pt): Pt => { const q = rot([p[0] * k, p[1] * k], a); return [q[0] + to[0], q[1] + to[1]]; };
  const out: SketchItem = { ...it, pts: it.pts.map(map) };
  if (it.r !== undefined) out.r = it.r * k;
  if (it.h !== undefined) out.h = it.h * k;
  if (it.w !== undefined) out.w = it.w * k;
  if (it.cloud !== undefined) out.cloud = it.cloud * k;
  if (it.ml) out.ml = { ...it.ml, size: it.ml.size * k, land: it.ml.land * k, gap: it.ml.gap * k };
  if (it.ax) out.ax = rot([it.ax[0] * k, it.ax[1] * k], a);
  if (it.kind === 'insert' && k !== 1) out.sc = (it.sc ?? 1) * k;
  if (it.look) out.look = Object.fromEntries(Object.entries(it.look).map(([key, v]) => [key, typeof v === 'number' && key !== 'decimals' ? v * k : v])) as typeof it.look;
  if (a) {
    if (it.kind === 'arc') { out.a0 = (it.a0 ?? 0) + a; out.a1 = (it.a1 ?? 0) + a; }
    if (it.kind === 'text' || it.kind === 'mtext' || it.kind === 'insert' || it.kind === 'attdef') out.rot = (it.rot ?? 0) + a;
    if (it.kind === 'dim' && it.dir !== undefined) out.dir = it.dir + a;
  }
  return out;
}

/** The inverse of `placed`: an object on the drawing back in the block's own units, about its base point (the insert
 * at `at`, scaled by `k`, turned by `a`). */
export const unplaced = (it: SketchItem, k: number, a: number, at: Pt): SketchItem => placed(placed(it, 1, 0, [-at[0], -at[1]]), 1 / k, -a, [0, 0]);

/** A block defined from drawn objects: the objects moved so that `base` is the origin, trays and cable routes left out. */
export function defineBlock(name: string, items: SketchItem[], base: Pt, more: Partial<Pick<CadBlockDef, 'units' | 'description' | 'explodable'>> = {}): CadBlockDef {
  return { name: name.trim(), items: items.filter(blockable).map((it) => placed(it, 1, 0, [-base[0], -base[1]])), explodable: true, ...more };
}

const MAX_DEPTH = 8;
/** The objects an insert shows, on the drawing: the block's objects scaled, turned and moved to the insertion point;
 * those on layer "0" take the insert's layer, those with no colour, linetype or lineweight of their own take the
 * insert's. Each carries the insert's id before its own (`S12:S3`), so picking one picks the insert. A block inside a
 * block is expanded in turn (eight deep at most); an insert of a block the drawing does not have shows nothing. */
export function expandInsert(it: SketchItem, defs: CadBlockDef[], depth = 0, attDisp: AttDisp = 'normal'): SketchItem[] {
  const def = blockDefOf(defs, it.block);
  if (!def || depth >= MAX_DEPTH) return [];
  const k = it.sc && it.sc > 0 ? it.sc : 1, a = it.rot ?? 0;
  return def.items.flatMap((item) => {
    // An attribute: its value as text where the definition sits (or where the insert moved it); visibility follows attDisp.
    const child0 = item.kind === 'attdef' ? attdefOnInsert(it, item) : item;
    if (child0.kind === 'attdef') { if (!showAttribute(child0.att?.invisible, attDisp)) return []; }
    const child = child0.kind === 'attdef' ? attdefAsText(child0, attrValue(it, item)) : child0;
    const own = placed(child, k, a, it.pts[0]);
    const styled: SketchItem = {
      ...own, id: `${it.id}:${child.id}`, layer: child.layer === '0' ? it.layer : child.layer,
      ...(own.color === undefined && it.color !== undefined ? { color: it.color } : {}), ...(own.lt === undefined && it.lt !== undefined ? { lt: it.lt } : {}), ...(own.lw === undefined && it.lw !== undefined ? { lw: it.lw } : {})
    };
    return styled.kind === 'insert' ? expandInsert(styled, defs, depth + 1, attDisp) : [styled];
  });
}
/** The attributes of an insert as placed on the drawing, invisible ones included: for the DXF's ATTRIB entities. */
export function attributePlacements(it: SketchItem, defs: CadBlockDef[]): { ad: SketchItem; value: string; at: SketchItem }[] {
  const def = blockDefOf(defs, it.block);
  if (!def) return [];
  const k = it.sc && it.sc > 0 ? it.sc : 1, a = it.rot ?? 0;
  return attdefsOf(def).map((ad0) => { const ad = attdefOnInsert(it, ad0); return { ad, value: attrValue(it, ad0), at: placed({ ...ad, layer: ad.layer === '0' ? it.layer : ad.layer }, k, a, it.pts[0]) }; });
}
/** The drawn objects with every insert replaced by what it shows (for the canvas and the sheets). */
export const expandAll = (items: SketchItem[], defs: CadBlockDef[], attDisp: AttDisp = 'normal'): SketchItem[] => (defs.length ? items.flatMap((it) => (it.kind === 'insert' ? expandInsert(it, defs, 0, attDisp) : [it])) : items);
/** EXPLODE: the insert's objects as drawn objects of their own (their ids dropped, so they are added anew). */
export function explodeInsert(it: SketchItem, defs: CadBlockDef[]): Omit<SketchItem, 'id'>[] {
  return expandInsert(it, defs).map(({ id: _id, ...rest }) => rest);
}
/** The names of the blocks used by inserts among the objects (for the DXF: a BLOCK record each). */
export const insertedNames = (items: SketchItem[]) => [...new Set(items.filter((it) => it.kind === 'insert' && it.block).map((it) => it.block!))];

/** Prompt for ATTSYNC's [Name] step, listing up to eight blocks of the drawing. */
export const attSyncNamePrompt = (defs: CadBlockDef[]): string =>
  `ATTSYNC  Block name${defs.length ? ` (${defs.slice(0, 8).map((d) => d.name).join(', ')}${defs.length > 8 ? ', …' : ''})` : ''}:`;

/** ATTSYNC for one insert: keep typed values of tags still in `def`, add new tags with their default, drop removed tags
 * and per-insert placement overrides (`attrAt`) so position, height, rotation, justification and visibility follow `def`.
 * Constant attributes always come from `def` and are not kept in `attrs`. */
export function syncInsertAttributes(ins: SketchItem, def: CadBlockDef): { item: SketchItem; changed: boolean } {
  const attdefs = attdefsOf(def);
  const old = ins.attrs ?? {};
  const byLow = new Map<string, string>();
  for (const [k, v] of Object.entries(old)) byLow.set(k.toLowerCase(), v);
  const nextAttrs: Record<string, string> = {};
  for (const ad of attdefs) {
    const tag = ad.tag!;
    if (ad.att?.constant || tag in nextAttrs) continue;
    const prev = Object.prototype.hasOwnProperty.call(old, tag) ? old[tag] : byLow.get(tag.toLowerCase());
    nextAttrs[tag] = prev !== undefined ? prev : ad.text ?? '';
  }
  const hasAttrs = Object.keys(nextAttrs).length > 0;
  const sameAttrs = (!hasAttrs && ins.attrs === undefined) || (
    hasAttrs && ins.attrs !== undefined
    && Object.keys(nextAttrs).length === Object.keys(ins.attrs).length
    && Object.entries(nextAttrs).every(([k, v]) => Object.prototype.hasOwnProperty.call(ins.attrs, k) && ins.attrs![k] === v)
  );
  if (sameAttrs && ins.attrAt === undefined) return { item: ins, changed: false };
  const { attrs: _a, attrAt: _at, ...rest } = ins;
  return { item: { ...rest, ...(hasAttrs ? { attrs: nextAttrs } : {}) } as SketchItem, changed: true };
}

export interface AttSyncResult {
  items: SketchItem[];
  def?: CadBlockDef;
  matched: number;
  updated: number;
  changed: boolean;
  message: string;
}

/** ATTSYNC: update every placed insert of `name` in `items` to the attribute definitions of its current definition in `defs`. */
export function syncBlockAttributes(items: SketchItem[], defs: CadBlockDef[], name: string): AttSyncResult {
  const want = name.trim();
  const def = blockDefOf(defs, want);
  if (!def) return { items, matched: 0, updated: 0, changed: false, message: `ATTSYNC  No block "${want}" in this drawing.` };
  let matched = 0, updated = 0;
  const next = items.map((it) => {
    if (it.kind !== 'insert' || !it.block || !same(it.block, def.name)) return it;
    matched += 1;
    const r = syncInsertAttributes(it, def);
    if (r.changed) updated += 1;
    return r.item;
  });
  if (!matched) return { items, def, matched: 0, updated: 0, changed: false, message: `ATTSYNC  No placed inserts of "${def.name}" in this drawing.` };
  if (!updated) {
    const msg = attdefsOf(def).length
      ? `ATTSYNC  ${matched} insert${matched === 1 ? '' : 's'} of "${def.name}" already in sync.`
      : `ATTSYNC  "${def.name}" has no attributes.`;
    return { items, def, matched, updated: 0, changed: false, message: msg };
  }
  return {
    items: next, def, matched, updated, changed: true,
    message: `ATTSYNC  "${def.name}": ${updated} insert${updated === 1 ? '' : 's'} updated`
  };
}

export interface SaveBlockAsResult {
  project: Project;
  def?: CadBlockDef;
  saved: boolean;
  message: string;
}

/** BSAVEAS: save the block editor's objects as a new block under `newName` in `host`, leaving `sourceName` unchanged.
 * Refuses invalid names, names already used in `host` (drawn or architect's) or in the editor, and self-inserts. */
export function saveBlockAs(
  p: Project,
  host: string,
  editorFile: string,
  sourceName: string,
  newName: string,
  items: readonly SketchItem[],
  archNames: string[] = []
): SaveBlockAsResult {
  const trimmed = newName.trim();
  const why = blockNameError(trimmed, archNames);
  if (why) return { project: p, saved: false, message: `BSAVEAS  ${why}` };
  const hostDefs = blockDefsOf(p, host);
  const src = blockDefOf(hostDefs, sourceName);
  if (!src) return { project: p, saved: false, message: 'BSAVEAS  Not a block editor drawing: open a block with BEDIT.' };
  if (blockDefOf(hostDefs, trimmed) || blockDefOf(blockDefsOf(p, editorFile), trimmed)) {
    return { project: p, saved: false, message: `BSAVEAS  A block named "${trimmed}" already exists: choose another name.` };
  }
  const nextItems = items.filter(blockable).map((it, i) => ({ ...it, id: `b${i + 1}` }));
  if (nextItems.some((it) => it.kind === 'insert' && it.block && same(it.block, trimmed))) {
    return { project: p, saved: false, message: `BSAVEAS  "${trimmed}" cannot hold an insert of itself: erase it first.` };
  }
  const def: CadBlockDef = { ...src, name: trimmed, items: nextItems };
  let project = withBlockDef(p, host, def);
  const added: string[] = [];
  for (const d of blockDefsOf(p, editorFile)) {
    if (!blockDefOf(blockDefsOf(project, host), d.name)) {
      project = withBlockDef(project, host, d);
      added.push(d.name);
    }
  }
  return {
    project,
    def,
    saved: true,
    message: `BSAVEAS  "${def.name}" saved in ${host}: ${nextItems.length} object${nextItems.length === 1 ? '' : 's'} ("${src.name}" unchanged)${added.length ? ` · block${added.length === 1 ? '' : 's'} ${added.map((x) => `"${x}"`).join(', ')} added to ${host}` : ''}`
  };
}
