// Where a detached window (Design CAD, an SLD tab) opened last time, kept on this computer (not in the project file).
// Pure helpers: the storage is passed in so they can be tested without a browser.

export type DetachedKind = 'cad' | 'cadplan' | 'sld' | 'cadlayers' | 'cadprops';

/** Screen position and size of a window, in whole pixels: the outer size in the desktop app, the inner size on the web
 * (each reads window.open's width and height that way, so a reopened window keeps its size). */
export interface WindowPlace { x: number; y: number; w: number; h: number }

const KEY = 'lvds.detachedPlaces';
const KINDS: DetachedKind[] = ['cad', 'cadplan', 'sld', 'cadlayers', 'cadprops'];
const DEFAULT_SIZE: Record<DetachedKind, [number, number]> = {
  cad: [1280, 820],
  cadplan: [1280, 820],
  sld: [1280, 820],
  cadlayers: [640, 560],
  cadprops: [320, 620]
};
const MIN_SIDE = 200;

const sane = (p: unknown): p is WindowPlace => {
  if (!p || typeof p !== 'object') return false;
  const { x, y, w, h } = p as Record<string, unknown>;
  return [x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n)) && (w as number) >= MIN_SIDE && (h as number) >= MIN_SIDE;
};

function readAll(storage: Pick<Storage, 'getItem'>): Partial<Record<DetachedKind, WindowPlace>> {
  try {
    const raw = JSON.parse(storage.getItem(KEY) ?? '{}');
    const out: Partial<Record<DetachedKind, WindowPlace>> = {};
    if (raw && typeof raw === 'object') for (const k of KINDS) if (sane(raw[k])) out[k] = { x: raw[k].x, y: raw[k].y, w: raw[k].w, h: raw[k].h };
    return out;
  } catch { return {}; }
}

/** The saved place of a kind of window; undefined when none, or the saved data is bad or partial. */
export function loadPlace(kind: DetachedKind, storage: Pick<Storage, 'getItem'> = localStorage): WindowPlace | undefined {
  return readAll(storage)[kind];
}

/** Saves the place of a kind (the other kind keeps its own). A place that makes no sense, or a full or blocked storage, is ignored. */
export function savePlace(kind: DetachedKind, place: WindowPlace, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): void {
  const p = { x: Math.round(place.x), y: Math.round(place.y), w: Math.round(place.w), h: Math.round(place.h) };
  if (!sane(p)) return;
  try { storage.setItem(KEY, JSON.stringify({ ...readAll(storage), [kind]: p })); } catch { /* storage full or blocked: the place is just not remembered */ }
}

/** The window.open features string: the saved place if any, else 1280 x 820 just below and right of the opener. `at`
 * (a tab dragged out) puts the top-left there instead; the remembered size is kept. */
export function featuresFor(kind: DetachedKind, opener: Pick<Window, 'screenX' | 'screenY'> = window, storage?: Pick<Storage, 'getItem'>, at?: { x: number; y: number }): string {
  const p = loadPlace(kind, storage);
  const [dw, dh] = DEFAULT_SIZE[kind];
  const x = at ? Math.round(at.x) : p ? p.x : opener.screenX + 40, y = at ? Math.round(at.y) : p ? p.y : opener.screenY + 40;
  return `width=${p ? p.w : dw},height=${p ? p.h : dh},left=${x},top=${y}`;
}

const isDesktop = () => typeof window !== 'undefined' && !!(window as unknown as { lvds?: unknown }).lvds;

/** The place of window `w` now, or undefined while it is closed or has no size yet. The desktop app opens a window at
 * its outer size, a browser at its inner size, so that is the size kept. */
export function placeOf(w: Window, desktop: boolean = isDesktop()): WindowPlace | undefined {
  try {
    const width = desktop ? w.outerWidth : w.innerWidth, height = desktop ? w.outerHeight : w.innerHeight;
    if (w.closed || !(width > 0) || !(height > 0)) return undefined;
    return { x: w.screenX, y: w.screenY, w: width, h: height };
  } catch { return undefined; }
}

/** The status line when the browser or app refuses the new window; on the web the fix is in the browser's pop-up setting. */
export function windowRefusedMessage(desktop: boolean = isDesktop()): string {
  return desktop ? 'The new window did not open.' : 'The new window did not open. Allow pop-ups for this site in the browser, then try again.';
}
