import type { DropTarget, PaletteItem } from '../model/sldEdit';

/** The library item being dragged. Browsers hide drag data until the drop,
 * but the diagram needs it while hovering to show where it can go. */
let current: PaletteItem | null = null;

export const setDragItem = (item: PaletteItem | null) => {
  current = item;
};
export const getDragItem = () => current;

/** The library item armed by a click: the next click on the diagram places it. */
let armed: PaletteItem | null = null;
const listeners = new Set<() => void>();

export const setArmedItem = (item: PaletteItem | null) => {
  if (item === armed) return;
  armed = item;
  listeners.forEach((l) => l());
};
export const getArmedItem = () => armed;
export const subscribeArmedItem = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

/** Parse a `data-drop` attribute ("bus:<board>", "fd:<feeder>", "rmu:<name>", "tx:<board>", or "mvswb:<gridId>"). */
export function parseDropKey(key: string): DropTarget {
  const id = key.slice(key.indexOf(':') + 1);
  if (key.startsWith('bus:')) return { type: 'bus', boardId: id };
  if (key.startsWith('rmu:')) return { type: 'rmu', name: id };
  if (key.startsWith('tx:')) return { type: 'tx', boardId: id };
  if (key.startsWith('mvswb:')) return { type: 'mvswb', ...(id ? { gridId: id } : {}) };
  return { type: 'feeder', feederId: id };
}

/** The drop target under a screen point: the nearest element marked data-drop. */
export function dropTargetAt(x: number, y: number, doc: Document = document): { target: DropTarget; key: string } | undefined {
  const el = doc.elementFromPoint(x, y)?.closest('[data-drop]'); // `doc`: the document of the window the diagram is drawn in
  const key = el?.getAttribute('data-drop');
  if (!key) return undefined;
  return { key, target: parseDropKey(key) };
}
