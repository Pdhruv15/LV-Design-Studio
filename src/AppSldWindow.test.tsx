// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';
import { dragTo } from './components/detached/dragTestHelpers';

/** The real App with an SLD tab in a window of its own (an iframe stands in for the window): the tab moves out, the
 * selection stays one, the notice shows when the tab is chosen here, and Put back returns it. Only the ribbon is replaced. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));

let host: HTMLDivElement;
let root: Root;
let other: Window & typeof globalThis;
const button = (label: string, within: ParentNode = host) => [...within.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes(label));
const tabs = (within: ParentNode = host) => [...within.querySelectorAll<HTMLButtonElement>('.sld-tabs [role="tab"]')];
const tab = (label: string, within: ParentNode = host) => tabs(within).find((b) => b.textContent?.startsWith(label))!;
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 20000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. On screen: ${host.textContent}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}
async function openSld() {
  await act(async () => { root = createRoot(host); root.render(<App />); });
  await until('the sample button', () => !!button('sample'));
  await act(async () => button('sample')!.click());
  await until('the ribbon', () => !!ribbon);
  await act(async () => ribbon!.a.onView('design'));
  await until('the diagram tabs', () => tabs().length === 7);
}
const moveOut = async (label: string) => {
  await act(async () => (host.querySelector(`.sld-tabs button[aria-label="Move ${label} to a new window"]`) as HTMLButtonElement).click());
  await until('the other window', () => !!other.document.querySelector('.dtw-root .sld-tabs'));
};

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} }); // the SLD canvas measures itself
  host = document.createElement('div');
  document.body.append(host);
  const f = document.createElement('iframe');
  document.body.append(f);
  other = f.contentWindow as Window & typeof globalThis;
  vi.spyOn(window, 'open').mockImplementation(() => other);
  vi.spyOn(window, 'focus').mockImplementation(() => {}); // jsdom has no focus()
  vi.spyOn(other, 'focus').mockImplementation(() => {});
  localStorage.clear();
  ribbon = null;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('An SLD tab in its own window', () => {
  it('a tab dragged out of the window opens its window at the release point; dragged back over the main row it returns; a drop elsewhere does nothing', async () => {
    await openSld();
    await act(async () => dragTo(tab('Riser'), [300, 20], [250, 20], [-500, 200]));
    await until('the other window', () => !!other.document.querySelector('.dtw-root .sld-tabs'));
    expect(window.open).toHaveBeenCalledWith('', 'lvds-detached-sld', 'width=1280,height=820,left=-540,top=180');
    expect(tabs(other.document).map((b) => b.textContent)).toEqual(['Riser']);
    expect(tab('Riser').querySelector('svg[aria-label="Open in its own window"]')).not.toBeNull();
    (host.querySelector('.sld-tabs') as HTMLElement).getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 30 }) as DOMRect;
    await act(async () => dragTo(tab('Riser', other.document), [300, 20], [300, 300]));
    expect(other.document.querySelector('.dtw-root')).not.toBeNull();
    await act(async () => dragTo(tab('Riser', other.document), [300, 20], [200, 100], [200, 15]));
    await until('the tab back', () => tab('Riser').getAttribute('aria-selected') === 'true');
    expect(other.document.querySelector('.dtw-root')).toBeNull();
    expect(tab('Riser').querySelector('svg')).toBeNull();
  });

  it('moves out with the button: the window holds that tab with the command bar and the equipment strip, this window keeps the rest', async () => {
    await openSld();
    expect(tab('System diagram').getAttribute('aria-selected')).toBe('true');
    await moveOut('System diagram');
    expect(window.open).toHaveBeenCalledWith('', 'lvds-detached-sld', expect.any(String));
    expect(other.document.title).toMatch(/^System diagram — .+ — LV Design Studio$/);
    expect(tabs(other.document).map((b) => b.textContent)).toEqual(['System diagram']);
    expect(other.document.querySelector('.dtw-dock')?.textContent).toBe('Put back in main window');
    expect(other.document.querySelector('.sld-bar')).not.toBeNull();
    expect(other.document.querySelector('aside.eq-strip')).not.toBeNull();
    expect(other.document.querySelector('.sysdiag > svg')).not.toBeNull();
    // This window: the four tabs stay, the one that is out has the mark, and the Board tab shows.
    expect(tabs().length).toBe(7);
    expect(tab('System diagram').querySelector('svg[aria-label="Open in its own window"]')).not.toBeNull();
    expect(tab('Board').querySelector('svg')).toBeNull();
    expect(tab('Board').getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('.sysdiag')).toBeNull();
  });

  it('keeps one selection: a board picked in the window is the board of the Board tab here', async () => {
    await openSld();
    await moveOut('System diagram');
    const before = tab('Board').textContent;
    const pick = other.document.querySelector('.sysdiag > svg g.bd[data-lv-id="board:SMDB-FF"]')!;
    expect(before).not.toBe('Board: SMDB-FF');
    await act(async () => { pick.dispatchEvent(new other.MouseEvent('click', { bubbles: true, cancelable: true })); });
    await until('the Board tab to follow', () => tab('Board').textContent === 'Board: SMDB-FF');
  });

  it('shows the notice when the tab that is out is chosen here; Show window brings it forward, Put back here returns it', async () => {
    await openSld();
    await moveOut('System diagram');
    const focus = vi.spyOn(other, 'focus');
    await act(async () => tab('System diagram').click());
    expect(focus).toHaveBeenCalled();
    const note = host.querySelector('.dtw-note')!;
    expect(note.querySelector('p')?.textContent).toBe('System diagram is open in its own window.');
    expect([...note.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Show window', 'Put back here']);
    focus.mockClear();
    await act(async () => button('Show window', note)!.click());
    expect(focus).toHaveBeenCalledTimes(1);
    await act(async () => button('Put back here', note)!.click());
    expect(host.querySelector('.dtw-note')).toBeNull();
    expect(other.document.querySelector('.dtw-root')).toBeNull();
    expect(tab('System diagram').getAttribute('aria-selected')).toBe('true');
    expect(tab('System diagram').querySelector('svg')).toBeNull();
    expect(host.querySelector('.sysdiag > svg')).not.toBeNull();
  });

  it('Put back in main window and closing the window both return the tab and select it', async () => {
    await openSld();
    await act(async () => tab('Riser').click());
    await moveOut('Riser');
    expect(tab('Riser').querySelector('svg[aria-label="Open in its own window"]')).not.toBeNull();
    expect(tab('System diagram').getAttribute('aria-selected')).toBe('true'); // this window moved off the tab that left
    await act(async () => (other.document.querySelector('.dtw-dock') as HTMLButtonElement).click());
    await until('the tab back', () => tab('Riser').getAttribute('aria-selected') === 'true');
    expect(tab('Riser').querySelector('svg')).toBeNull();
    // Out again, then the window is closed with its ×.
    await moveOut('Riser');
    await act(async () => { other.dispatchEvent(new other.Event('pagehide')); });
    await until('the tab back', () => tab('Riser').getAttribute('aria-selected') === 'true' && !host.querySelector('.dtw-note'));
  });

  it('keys in the window act as on the Design page: ? lists the shortcuts', async () => {
    await openSld();
    await moveOut('System diagram');
    expect(document.querySelector('.kbd-help')).toBeNull();
    await act(async () => { other.document.body.dispatchEvent(new other.KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true })); });
    await until('the shortcut list', () => !!document.querySelector('.kbd-help'));
  });

  it('another project closes the window without changing the page', async () => {
    await openSld();
    await moveOut('System diagram');
    await act(async () => ribbon!.a.onView('projects'));
    await until('the window closed', () => !other.document.querySelector('.dtw-root'));
  });
});
