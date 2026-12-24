// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';
import type { CadView } from './engines/cad/cadEngine';
import { dragTo } from './components/detached/dragTestHelpers';

/** The real App with a Design CAD drawing in a window of its own (an iframe stands in for the window): the tab moves
 * out as the same drawing (nothing is read again or closed), the window joins more tabs, and moving back or closing the
 * window returns them. Only the ribbon is replaced. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60000 });
class Stub { moveTo() {} lineTo() {} closePath() {} observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { Path2D: Stub, ResizeObserver: Stub });
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];

// Every drawing the engine reads is kept, with its close watched.
const read: CadView[] = [];
vi.mock('./engines/cad/cadEngine', async (original) => {
  const real = await original<typeof import('./engines/cad/cadEngine')>();
  const keep = async (p: Promise<CadView | null>) => { const v = await p; if (v) { vi.spyOn(v, 'close'); read.push(v); } return v; };
  return {
    ...real,
    openDrawing: (...a: Parameters<typeof real.openDrawing>) => keep(real.openDrawing(...a)),
    sampleDrawing: (...a: Parameters<typeof real.sampleDrawing>) => keep(real.sampleDrawing(...a)),
    chooseDrawing: (...a: Parameters<typeof real.chooseDrawing>) => keep(real.chooseDrawing(...a))
  };
});

let ribbon: ComponentProps<typeof Ribbon> | null = null;
let planRibbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { if (props.only === 'cad') planRibbon = props; else ribbon = props; return null; }
}));

const root0 = path.resolve(__dirname, '..');
const bytes = (rel: string) => new Uint8Array(readFileSync(path.join(root0, rel)));
let host: HTMLDivElement;
let root: Root;
let other: Window & typeof globalThis;
let opened = 0;
const button = (label: string, within: ParentNode = host) => [...within.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(label));
const tabs = (within: ParentNode = host) => [...within.querySelectorAll<HTMLElement>('.cad-tab-name')].map((b) => b.textContent!.replace(/^.*· /, '').replace('●', ''));
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 30000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. Main tabs: ${tabs()}; window tabs: ${tabs(other.document)}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}
async function openCad(count = 2) {
  await act(async () => { root = createRoot(host); root.render(<App />); });
  await until('the sample button', () => !!button('sample'));
  await act(async () => button('sample')!.click());
  await until('the ribbon', () => !!ribbon);
  await act(async () => ribbon!.a.onView('cad'));
  await until('the sample drawing', () => tabs().length === 1);
  for (let i = 1; i < count; i += 1) {
    await act(async () => ribbon!.a.cad!.onOpen());
    await until(`drawing ${i + 1}`, () => tabs().length === i + 1);
  }
}
const menuOf = (file: string, within: Document = document) => {
  const tab = [...within.querySelectorAll<HTMLElement>('.cad-tab')].find((t) => t.textContent!.includes(file))!;
  act(() => { tab.dispatchEvent(new within.defaultView!.MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 })); });
  return within.querySelector('.cad-tab-menu')!;
};
const rows = (menu: Element) => [...menu.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent);
const moveOut = async (file: string) => {
  const row = button('Move to new window', menuOf(file)) as HTMLButtonElement;
  await act(async () => row.click());
  await until('the drawing in the other window', () => tabs(other.document).includes(file));
};

beforeEach(() => {
  read.length = 0; opened = 0; ribbon = null; planRibbon = null;
  (window as { lvds?: unknown }).lvds = { cadFile: {
    engine: async () => bytes('electron/cad/lvds_cad_reader_bg.wasm'),
    sampleBytes: async (name: string) => ({ file: name, bytes: bytes(`electron/samples/${name}`) }),
    openBytes: async () => { opened += 1; return { file: `plan${opened}.dwg`, path: `/plans/plan${opened}.dwg`, bytes: bytes('tests/fixtures/cad/plan-2018.dwg') }; }
  } };
  host = document.createElement('div');
  document.body.append(host);
  const f = document.createElement('iframe');
  document.body.append(f);
  other = f.contentWindow as Window & typeof globalThis;
  vi.spyOn(window, 'open').mockImplementation(() => other);
  vi.spyOn(window, 'focus').mockImplementation(() => {}); // jsdom has no focus()
  vi.spyOn(other, 'focus').mockImplementation(() => {});
  localStorage.clear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  delete (window as { lvds?: unknown }).lvds;
  vi.restoreAllMocks();
});

describe('A drawing in its own window', () => {
  it('a tab dragged out of the window moves as the same drawing, opening the window at the release point; dragged back over the main row it returns; a drop elsewhere does nothing', async () => {
    await openCad();
    const readBefore = read.length;
    const tabBtn = (file: string, within: Document = document) => [...within.querySelectorAll<HTMLElement>('.cad-tab-name')].find((b) => b.textContent!.includes(file))!;
    await act(async () => dragTo(tabBtn('plan1.dwg'), [300, 20], [250, 20], [-500, 200]));
    await until('the drawing in the other window', () => tabs(other.document).includes('plan1.dwg'));
    expect(window.open).toHaveBeenCalledWith('', 'lvds-detached-cadplan', 'width=1280,height=820,left=-540,top=180');
    expect(tabs()).toEqual(['villa-ground-floor.dxf']);
    expect(read.length).toBe(readBefore);
    for (const v of read) expect(v.close).not.toHaveBeenCalled();
    // Dropped inside the window's own area, away from the main row: nothing happens.
    (document.querySelector('.cad-tabs') as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 30 }) as DOMRect;
    await act(async () => dragTo(tabBtn('plan1.dwg', other.document), [300, 20], [300, 300]));
    expect(tabs(other.document)).toEqual(['plan1.dwg']);
    // Dropped over the main window's tab row: back.
    await act(async () => dragTo(tabBtn('plan1.dwg', other.document), [300, 20], [200, 100], [200, 15]));
    await until('the tab back', () => tabs().includes('plan1.dwg'));
    expect(tabs()).toEqual(['villa-ground-floor.dxf', 'plan1.dwg']);
    await until('the window closed', () => !other.document.querySelector('.dtw-root'));
    for (const v of read) expect(v.close).not.toHaveBeenCalled();
  });

  it('a tab dragged out while the window is open joins it, and a short drag is only a click', async () => {
    await openCad(3);
    await moveOut('plan1.dwg');
    const open = (window.open as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    const t = [...document.querySelectorAll<HTMLElement>('.cad-tab-name')].find((b) => b.textContent!.includes('plan2.dwg'))!;
    await act(async () => dragTo(t, [300, 20], [303, 22]));
    expect(tabs()).toEqual(['villa-ground-floor.dxf', 'plan2.dwg']);
    await act(async () => dragTo(t, [300, 20], [-500, 200]));
    await until('the second tab', () => tabs(other.document).length === 2);
    expect((window.open as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(open);
  });

  it('moves out from the tab menu as the same drawing: its window has the CAD ribbon and the tab, this window keeps the others, nothing is read again or closed', async () => {
    await openCad();
    expect(tabs()).toEqual(['villa-ground-floor.dxf', 'plan1.dwg']);
    const menu = menuOf('plan1.dwg');
    expect(rows(menu)).toEqual(['Move to new window', 'Move Design CAD to new window', 'Close', 'Close others', 'Close all']);
    const readBefore = read.length;
    await act(async () => (button('Move to new window', menu) as HTMLButtonElement).click());
    await until('the drawing in the other window', () => tabs(other.document).length === 1);
    expect(window.open).toHaveBeenCalledWith('', 'lvds-detached-cadplan', expect.any(String));
    expect(other.document.title).toMatch(/^plan1\.dwg — .+ — LV Design Studio$/);
    expect(tabs(other.document)).toEqual(['plan1.dwg']);
    expect(tabs()).toEqual(['villa-ground-floor.dxf']);
    expect(planRibbon).not.toBeNull();
    expect(other.document.querySelector('canvas')).not.toBeNull();
    expect(read.length).toBe(readBefore); // no drawing was read again
    for (const v of read) expect(v.close).not.toHaveBeenCalled();
    // The tab menu of the window offers the way back, not the way out.
    expect(rows(menuOf('plan1.dwg', other.document))).toEqual(['Move to main window', 'Close', 'Close others', 'Close all']);
  });

  it('a second tab moved while the window is open joins it, and the window holds the one chosen last', async () => {
    await openCad(3);
    await moveOut('plan1.dwg');
    const open = (window.open as unknown as { mock: { calls: unknown[] } }).mock.calls.length;
    const row = button('Move to new window', menuOf('plan2.dwg')) as HTMLButtonElement;
    await act(async () => row.click());
    await until('the second tab', () => tabs(other.document).length === 2);
    expect((window.open as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(open);
    expect(tabs(other.document)).toEqual(['plan1.dwg', 'plan2.dwg']);
    expect(tabs()).toEqual(['villa-ground-floor.dxf']);
    expect(other.document.title).toMatch(/^plan2\.dwg — /);
  });

  it('Move to main window returns the tab; with the last one gone the window closes', async () => {
    await openCad();
    await moveOut('plan1.dwg');
    const back = button('Move to main window', menuOf('plan1.dwg', other.document)) as HTMLButtonElement;
    await act(async () => back.click());
    await until('the window closed', () => !other.document.querySelector('.dtw-root'));
    expect(tabs()).toEqual(['villa-ground-floor.dxf', 'plan1.dwg']);
    expect(document.querySelector('.cad-tab.on')?.textContent).toContain('plan1.dwg');
    for (const v of read) expect(v.close).not.toHaveBeenCalled();
  });

  it('closing the window gives its drawings back to this window, shown as they were', async () => {
    await openCad(3);
    await moveOut('plan1.dwg');
    const row = button('Move to new window', menuOf('plan2.dwg')) as HTMLButtonElement;
    await act(async () => row.click());
    await until('the second tab', () => tabs(other.document).length === 2);
    await act(async () => { other.dispatchEvent(new other.Event('pagehide')); });
    await until('the tabs back', () => tabs().length === 3);
    expect(tabs()).toEqual(['villa-ground-floor.dxf', 'plan1.dwg', 'plan2.dwg']);
    expect(document.querySelector('.cad-tab.on')?.textContent).toContain('plan2.dwg');
    for (const v of read) expect(v.close).not.toHaveBeenCalled();
  });

  it('closing its last drawing closes the window', async () => {
    await openCad();
    await moveOut('plan1.dwg');
    await act(async () => (other.document.querySelector('.cad-tab-x') as HTMLButtonElement).click());
    await until('the window closed', () => !other.document.querySelector('.dtw-root'));
    expect(tabs()).toEqual(['villa-ground-floor.dxf']);
  });

  it('keys in the window act as on the Design CAD page: ? lists the shortcuts', async () => {
    await openCad();
    await moveOut('plan1.dwg');
    expect(document.querySelector('.kbd-help')).toBeNull();
    await act(async () => { other.document.body.dispatchEvent(new other.KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true })); });
    await until('the shortcut list', () => !!document.querySelector('.kbd-help'));
  });

  it('the ribbon of the window acts on its own drawing, and this window\'s ribbon on the main one', async () => {
    await openCad();
    await moveOut('plan1.dwg');
    await until('the window ribbon', () => !!planRibbon?.a.cad?.hasDrawing);
    await act(async () => planRibbon!.a.cad!.onTool('line'));
    await until('its tool', () => planRibbon!.a.cad!.tool === 'line');
    expect(ribbon!.a.cad!.tool).toBe('none');
    await act(async () => ribbon!.a.cad!.onTool('rect'));
    await until('the main tool', () => ribbon!.a.cad!.tool === 'rect');
    expect(planRibbon!.a.cad!.tool).toBe('line');
  });

  it('showing the projects list closes the window and returns the drawings', async () => {
    await openCad();
    await moveOut('plan1.dwg');
    await act(async () => ribbon!.a.onView('projects'));
    await until('the window closed', () => !other.document.querySelector('.dtw-root'));
  });
});
