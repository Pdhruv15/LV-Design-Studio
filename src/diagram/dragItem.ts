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

/** The drop target under a screen point: the nearest element marked data-drop ("bus:<board>", "fd:<feeder>", "rmu:<name>", "tx:<board>" or "mvswb:<grid>"). */
export function dropTargetAt(x: number, y: number, doc: Document = document): { target: DropTarget; key: string } | undefined {
  const el = doc.elementFromPoint(x, y)?.closest('[data-drop]'); // `doc`: the document of the window the diagram is drawn in
  const key = el?.getAttribute('data-drop');
  if (!key) return undefined;
  const id = key.slice(key.indexOf(':') + 1);
  return { key, target: key.startsWith('bus:') ? { type: 'bus', boardId: id } : key.startsWith('rmu:') ? { type: 'rmu', name: id } : key.startsWith('tx:') ? { type: 'tx', boardId: id } : key.startsWith('mvswb:') ? { type: 'mvswb', gridId: id } : { type: 'feeder', feederId: id } };
}
