import type { DtagShow, Project, SketchItem } from '../types';
import { connectedPhaseKw } from '../calc/panelDemand';
import { circuitWatts, circuitRef } from '../calc/loadSchedule';
import { ANNO, leaderItems } from './cadAnnotate';
import { circuitTag, placedOn, type PlacedItem } from './cadDevices';
import { deviceTypeName } from './cadLengthTools';
import type { LevelRef } from './levels';

/** Design CAD → linked device tags (DTAG): a drawn text that remembers the placed device it follows and what it shows
 * (`SketchItem.dtag`), so it can be brought up to date when the circuit, load, type or room changes. */

export const DTAG_SHOWS: { id: DtagShow; label: string }[] = [{ id: 'circuit', label: 'Circuit' }, { id: 'load', label: 'Load' }, { id: 'type', label: 'Type' }, { id: 'room', label: 'Room' }, { id: 'all', label: 'All' }];
export const parseShow = (s: string): DtagShow | undefined => {
  const t = s.trim().toUpperCase();
  return t ? DTAG_SHOWS.find((x) => x.label.toUpperCase().startsWith(t))?.id : undefined;
};
export type DtagPlaceMode = 'beside' | 'frame' | 'leader';
/** Devices and boards DTAG tags (not drawn objects). */
export const taggable = (items: readonly PlacedItem[]): PlacedItem[] => items.filter((d) => d.what === 'lv' || d.what === 'board' || d.what === 'acc' || d.what === 'elv');

const findItem = (p: Project, level: LevelRef, key: string, items?: readonly PlacedItem[]): PlacedItem | undefined => (items ?? placedOn(p, level)).find((d) => d.key === key);

/** What a device's tag reads for `show`; undefined when the device is gone. */
export function dtagText(p: Project, level: LevelRef, key: string, show: DtagShow, items?: readonly PlacedItem[]): string | undefined {
  const it = findItem(p, level, key, items);
  if (!it) return undefined;
  const room = it.room?.trim() || undefined;
  if (it.what === 'board') {
    const b = p.boards.find((x) => x.id === it.id);
    const kw = (() => { const k = connectedPhaseKw(p, it.id); return k.R + k.Y + k.B; })();
    const name = b?.name ? `${it.id} · ${b.name}` : it.id;
    if (show === 'type') return 'DB';
    if (show === 'room') return room ?? '—';
    if (show === 'load') return `${it.id} · ${kw.toFixed(1)} kW`;
    return name;
  }
  const typeName = it.what === 'elv' ? it.label : deviceTypeName(deviceKind(p, it) || it.label);
  const pt = it.what === 'lv' ? p.lvPoints?.find((d) => d.id === it.id) : it.what === 'acc' ? p.cadAccessories?.find((d) => d.id === it.id) : undefined;
  const f = pt?.feederId ? p.feeders.find((x) => x.id === pt.feederId) : undefined;
  const circuit = f ? circuitTag(f) : undefined;
  if (show === 'type') return typeName;
  if (show === 'room') return room ?? '—';
  if (show === 'circuit') return circuit ?? typeName;
  if (show === 'load') return f ? `${circuitRef(f) ?? f.id} · ${(circuitWatts(f, p.boards.find((b) => b.id === f.boardId)) / 1000).toFixed(1)} kW` : typeName;
  return [circuit, typeName, room].filter(Boolean).join(' · ');
}
const deviceKind = (p: Project, it: PlacedItem): string => (it.what === 'lv' ? p.lvPoints?.find((d) => d.id === it.id)?.type : it.what === 'acc' ? p.cadAccessories?.find((d) => d.id === it.id)?.type : undefined) ?? '';

/** A tag beside its device: the text right of the symbol, clear of it (`r`: the symbol's half-size, drawing units), its
 * capitals centred on the device; `frame` puts a box round it. `factor`: metres per drawing unit. */
export function dtagPlace(it: PlacedItem, text: string, mode: 'beside' | 'frame', h: number, factor: number, r = 0, show: DtagShow = 'circuit'): Omit<SketchItem, 'id'> {
  const x = it.x / factor, y = it.y / factor;
  return { kind: 'text', layer: ANNO, pts: [[x + r + 0.5 * h + (mode === 'frame' ? 0.3 * h : 0), y]], text, h, rot: 0, just: 'ML', ...(mode === 'frame' ? { frame: 'box' as const } : {}), dtag: { key: it.key, show } };
}
/** A tag on a leader: the line from the symbol's edge to `at` and the text; only the text carries the link. */
export function dtagLeader(it: PlacedItem, at: [number, number], text: string, h: number, factor: number, r = 0, show: DtagShow = 'circuit'): Omit<SketchItem, 'id'>[] {
  const c: [number, number] = [it.x / factor, it.y / factor], d = Math.hypot(at[0] - c[0], at[1] - c[1]);
  const from: [number, number] = d > r && d > 0 ? [c[0] + ((at[0] - c[0]) * r) / d, c[1] + ((at[1] - c[1]) * r) / d] : c;
  // The leader's arrow is at its first point: the symbol's edge.
  return leaderItems([from, at], text, h).map((x) => (x.kind === 'text' ? { ...x, dtag: { key: it.key, show } } : x));
}
/** Linked tags among drawn items. */
export const linkedTags = (items: readonly SketchItem[]): SketchItem[] => items.filter((x) => x.kind === 'text' && x.dtag);

/** The ids of tags out of date (their text differs from the device's now) and of tags whose device is gone. */
export function dtagState(p: Project, level: LevelRef, items: readonly SketchItem[], placed?: readonly PlacedItem[]): { stale: string[]; gone: string[] } {
  const stale: string[] = [], gone: string[] = [];
  const list = placed ?? placedOn(p, level);
  for (const it of linkedTags(items)) {
    const now = dtagText(p, level, it.dtag!.key, it.dtag!.show, list);
    if (now === undefined) gone.push(it.id); else if (now !== (it.text ?? '')) stale.push(it.id);
  }
  return { stale, gone };
}

/** The tags brought up to date: stale texts rewritten; a tag whose device is gone is kept as it is. `only`: just those ids. */
export function dtagUpdate(p: Project, level: LevelRef, items: readonly SketchItem[], placed?: readonly PlacedItem[], only?: ReadonlySet<string>): { items: SketchItem[]; updated: number; gone: number } {
  let updated = 0, gone = 0;
  const list = placed ?? placedOn(p, level);
  const out = items.map((it) => {
    if (it.kind !== 'text' || !it.dtag || (only && !only.has(it.id))) return it;
    const now = dtagText(p, level, it.dtag.key, it.dtag.show, list);
    if (now === undefined) { gone += 1; return it; }
    if (now === (it.text ?? '')) return it;
    updated += 1;
    return { ...it, text: now };
  });
  return { items: out, updated, gone };
}

/** A text edited by hand is plain text: its link is dropped when the words changed. */
export function unlinkIfEdited(before: SketchItem, after: SketchItem): SketchItem {
  if (!after.dtag || before.text === after.text) return after;
  const { dtag: _d, ...rest } = after;
  return rest;
}
/** The history line after an update: "4 tags updated · 1 tag's device was removed (kept, marked)" (parts that are zero left out). */
export function updateLine(updated: number, gone: number): string {
  const tags = (n: number) => `${n} tag${n === 1 ? '' : 's'}`;
  return [updated ? `${tags(updated)} updated` : '', gone ? `${gone === 1 ? "1 tag's device was" : `${gone} tags' devices were`} removed (kept, marked)` : ''].filter(Boolean).join(' · ');
}
