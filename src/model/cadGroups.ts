import type { Project, SketchItem } from '../types';

/** Design CAD → Object groups (GROUP, UNGROUP, PICKSTYLE): named collections of drawn objects (`SketchItem` ids) kept
 * per drawing file in `Project.cadGroups`. Each drawn object belongs to at most one group, every group has at least two
 * members, and groups left with fewer than two members are removed automatically. This module has no runtime dependency
 * on `cadSketch.ts`, so `withSketchItems` can prune groups on every sketch change. */

export interface CadGroup {
  name: string;
  members: string[];
}

export interface CadGroupTable {
  file: string;
  groups: CadGroup[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** All groups defined on `file` (case-insensitive). */
export const groupsOf = (p: Pick<Project, 'cadGroups'>, file: string): CadGroup[] =>
  p.cadGroups?.find((t) => same(t.file, file))?.groups ?? [];

/** The group a drawn object belongs to, if any. */
export const groupOfItem = (groups: readonly CadGroup[], id: string): CadGroup | undefined =>
  groups.find((g) => g.members.includes(id));

/** Next unused automatic group name (*A1, *A2, …). */
export function nextGroupName(groups: readonly CadGroup[]): string {
  const used = new Set(groups.map((g) => g.name.toUpperCase()));
  let n = 1;
  while (used.has(`*A${n}`)) n += 1;
  return `*A${n}`;
}

/** Removes missing ids, enforces at-most-one group per id, and drops any group left with fewer than two members. */
export function pruneGroups(groups: readonly CadGroup[], validIds: ReadonlySet<string>): CadGroup[] {
  const seen = new Set<string>();
  const out: CadGroup[] = [];
  for (const g of groups) {
    const members: string[] = [];
    for (const id of g.members) {
      if (!validIds.has(id) || seen.has(id)) continue;
      seen.add(id);
      members.push(id);
    }
    if (members.length >= 2) out.push({ name: g.name, members });
  }
  return out;
}

/** Replaces the groups of `file`, removing the file entry (and `cadGroups` itself) when empty. */
export function withGroups(p: Project, file: string, groups: CadGroup[]): Project {
  const clean = groups.filter((g) => g.members.length >= 2);
  const rest = (p.cadGroups ?? []).filter((t) => !same(t.file, file));
  const all: CadGroupTable[] = clean.length ? [...rest, { file, groups: clean }] : rest;
  const { cadGroups: _old, ...base } = p;
  return all.length ? { ...base, cadGroups: all } : base;
}

const sameGroups = (a: readonly CadGroup[], b: readonly CadGroup[]): boolean =>
  a.length === b.length && a.every((g, i) => g.name === b[i].name && g.members.length === b[i].members.length && g.members.every((id, j) => id === b[i].members[j]));

/** Prunes `file`'s groups against the surviving drawn items; returns `p` itself when nothing changes. */
export function pruneProjectGroups(p: Project, file: string, items: readonly Pick<SketchItem, 'id'>[]): Project {
  const cur = groupsOf(p, file);
  if (!cur.length) return p;
  const next = pruneGroups(cur, new Set(items.map((it) => it.id)));
  return sameGroups(cur, next) ? p : withGroups(p, file, next);
}

/** Groups at least two distinct drawn objects of `file` under a fresh automatic name (*A1, *A2, …). Each picked object
 * leaves any older group it belonged to; older groups left with fewer than two members are removed. */
export function groupItems(p: Project, file: string, memberIds: readonly string[]): { project: Project; group?: CadGroup; error?: string } {
  const valid = new Set((p.cadSketch?.find((s) => same(s.file, file))?.items ?? []).map((it) => it.id));
  const members: string[] = [];
  const picked = new Set<string>();
  for (const id of memberIds) {
    if (!valid.has(id) || picked.has(id)) continue;
    picked.add(id);
    members.push(id);
  }
  if (members.length < 2) return { project: p, error: 'GROUP  Select at least two drawn objects.' };
  const remaining: CadGroup[] = [];
  for (const g of groupsOf(p, file)) {
    const kept = g.members.filter((id) => valid.has(id) && !picked.has(id));
    if (kept.length >= 2) remaining.push({ name: g.name, members: kept });
  }
  const group: CadGroup = { name: nextGroupName(remaining), members };
  return { project: withGroups(p, file, [...remaining, group]), group };
}

/** Dissolves every group on `file` that contains at least one id in `memberIds`. */
export function ungroupItems(p: Project, file: string, memberIds: readonly string[]): { project: Project; removed: string[] } {
  const cur = groupsOf(p, file);
  if (!cur.length || !memberIds.length) return { project: p, removed: [] };
  const touched = new Set(memberIds);
  const kept: CadGroup[] = [];
  const removed: string[] = [];
  for (const g of cur) {
    if (g.members.some((id) => touched.has(id))) removed.push(g.name);
    else kept.push(g);
  }
  if (!removed.length) return { project: p, removed: [] };
  return { project: withGroups(p, file, kept), removed };
}

/** Expands `ids` to include every member of any touched group when `enabled` is true; deduplicates in order. */
export function expandSelection(ids: readonly string[], groups: readonly CadGroup[], enabled = true): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    out.push(id);
  };
  for (const id of ids) {
    if (!enabled || !groups.length) { add(id); continue; }
    const g = groupOfItem(groups, id);
    if (g) for (const m of g.members) add(m);
    else add(id);
  }
  return out;
}

/** Expands picked drawn objects within `pickable` only (objects on locked, frozen or hidden layers stay unpicked). */
export function expandPickable(picked: readonly SketchItem[], pickable: readonly SketchItem[], groups: readonly CadGroup[], enabled = true): SketchItem[] {
  if (!picked.length) return [];
  const byId = new Map<string, SketchItem>();
  for (const it of pickable) byId.set(it.id, it);
  // Keep every item already in `picked`, and pull group-mates only from `pickable`.
  for (const it of picked) if (!byId.has(it.id)) byId.set(it.id, it);
  const pickableIds = new Set(pickable.map((it) => it.id));
  const pickedIds = new Set(picked.map((it) => it.id));
  const expanded = expandSelection(picked.map((it) => it.id), groups, enabled);
  const out: SketchItem[] = [];
  for (const id of expanded) {
    if (!pickedIds.has(id) && !pickableIds.has(id)) continue;
    const item = byId.get(id);
    if (item) out.push(item);
  }
  return out;
}

/** Toggles `clicked` (and its pickable group-mates when `enabled` is true) in or out of `current`. */
export function toggleGroupSelection(current: readonly SketchItem[], clicked: SketchItem, pickable: readonly SketchItem[], groups: readonly CadGroup[], enabled = true): SketchItem[] {
  const unit = expandPickable([clicked], pickable, groups, enabled);
  const unitIds = new Set(unit.map((it) => it.id));
  if (current.some((it) => it.id === clicked.id)) {
    return current.filter((it) => !unitIds.has(it.id));
  }
  const have = new Set(current.map((it) => it.id));
  return [...current, ...unit.filter((it) => !have.has(it.id))];
}

/** New groups for one copy operation (`sourceIds[i]` copied to `copiedIds[i]`): a copy of a whole group becomes a new
 * group of the copies; copying only part of a group leaves the copies ungrouped. */
export function groupsForCopies(sourceIds: readonly string[], copiedIds: readonly string[], existingGroups: readonly CadGroup[]): CadGroup[] {
  if (!existingGroups.length || sourceIds.length !== copiedIds.length) return [];
  const map = new Map<string, string>();
  for (let i = 0; i < sourceIds.length; i += 1) map.set(sourceIds[i], copiedIds[i]);
  const all = [...existingGroups];
  const added: CadGroup[] = [];
  for (const g of existingGroups) {
    if (g.members.length < 2) continue;
    if (!g.members.every((id) => map.has(id))) continue;
    const group: CadGroup = { name: nextGroupName(all), members: g.members.map((id) => map.get(id)!) };
    all.push(group);
    added.push(group);
  }
  return added;
}

/** Adds new groups for one or more copy instances (e.g. COPY, MIRROR keep-originals, or each instance of ARRAY). */
export function withCopiedGroups(p: Project, file: string, pairs: readonly { sourceIds: readonly string[]; copiedIds: readonly string[] }[]): Project {
  const existing = groupsOf(p, file);
  if (!existing.length || !pairs.length) return p;
  const all = [...existing];
  let added = 0;
  for (const pair of pairs) {
    if (pair.sourceIds.length !== pair.copiedIds.length) continue;
    const map = new Map<string, string>();
    for (let i = 0; i < pair.sourceIds.length; i += 1) map.set(pair.sourceIds[i], pair.copiedIds[i]);
    for (const g of existing) {
      if (g.members.length < 2 || !g.members.every((id) => map.has(id))) continue;
      all.push({ name: nextGroupName(all), members: g.members.map((id) => map.get(id)!) });
      added += 1;
    }
  }
  return added ? withGroups(p, file, all) : p;
}

/** Restores group memberships captured before an ERASE once OOPS has put the sketch items back. Respects at-most-one
 * group per object: items that have since joined another group are not stolen. */
export function restoreGroupMemberships(p: Project, file: string, savedGroups: readonly CadGroup[], idMap: ReadonlyMap<string, string>): Project {
  if (!savedGroups.length) return p;
  const valid = new Set((p.cadSketch?.find((s) => same(s.file, file))?.items ?? []).map((it) => it.id));
  const next = groupsOf(p, file).map((g) => ({ name: g.name, members: [...g.members] }));
  const claimed = new Set(next.flatMap((g) => g.members));
  let changed = false;

  for (const saved of savedGroups) {
    const mapped = saved.members.map((id) => idMap.get(id) ?? id).filter((id) => valid.has(id));
    if (mapped.length < 2) continue;
    // If this group still exists (some members survived the erase), re-insert the restored ones in original order.
    const existing = next.find((g) => same(g.name, saved.name) && g.members.some((id) => mapped.includes(id)));
    if (existing) {
      const own = new Set(existing.members);
      const merged: string[] = [];
      for (const id of mapped) {
        if (own.has(id)) merged.push(id);
        else if (!claimed.has(id)) { merged.push(id); claimed.add(id); changed = true; }
      }
      for (const id of existing.members) if (!merged.includes(id)) merged.push(id);
      existing.members = merged;
      continue;
    }
    // Otherwise the group had been removed (< 2 survived): recreate it from all eligible members not claimed elsewhere.
    const eligible: string[] = [];
    for (const id of mapped) {
      if (!claimed.has(id) && !eligible.includes(id)) eligible.push(id);
    }
    if (eligible.length >= 2) {
      const nameTaken = next.some((g) => same(g.name, saved.name));
      next.push({ name: nameTaken ? nextGroupName(next) : saved.name, members: eligible });
      for (const id of eligible) claimed.add(id);
      changed = true;
    }
  }
  return changed ? withGroups(p, file, next) : p;
}

/** Pseudo-shapes for DXF/DWG export (`doc.rs` `with_additions`). Uses layer `"0"` so older WASM builds ignore it
 * cleanly without trying to create an empty layer. */
export const groupsOut = (groups: readonly CadGroup[]): { layer: '0'; kind: 'group'; pts: []; name: string; srcs: string[] }[] =>
  groups.filter((g) => g.members.length >= 2).map((g) => ({ layer: '0' as const, kind: 'group' as const, pts: [], name: g.name, srcs: [...g.members] }));

/** PICKSTYLE prompt and parser (session-only group selection switch: 0 off, 1 on). */
export const pickStylePrompt = (on: boolean): string => `PICKSTYLE  Group selection [0 (off)/1 (on)] <${on ? 1 : 0}>:`;

export function parsePickStyleInput(raw: string): boolean | undefined {
  const c = raw.trim().toUpperCase();
  if (c === '1' || c === 'ON' || c === 'YES' || c === 'TRUE') return true;
  if (c === '0' || c === 'OFF' || c === 'NO' || c === 'FALSE') return false;
  return undefined;
}
