// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';

/** A full project (no study purpose) is unchanged: no fault table, no fault labels or ip on its drawing, even with a
 * stored "faults" drawer choice and fault marks. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));
vi.mock('./data/villaSample', async () => {
  const real = await import('./data/sampleProject');
  const main = real.sampleProject.boards.find((b) => !b.upstreamId)!;
  return { villaSample: { ...real.sampleProject, faultPoints: [{ id: 'F1', boardId: main.id }] } };
});

let host: HTMLDivElement;
let root: Root;
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 20000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. On screen: ${host.textContent}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView ??= () => {};
  host = document.createElement('div');
  document.body.append(host);
  localStorage.clear();
  localStorage.setItem('lvds.resTab', 'faults');
  ribbon = null;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('full project: no fault table', () => {
  it('has no Fault points tab, no table, and no Ik″ / ip text beside the marks', async () => {
    await act(async () => { root = createRoot(host); root.render(<App />); });
    await until('the sample button', () => !!button('sample'));
    await act(async () => button('sample')!.click());
    await until('the ribbon', () => !!ribbon);
    await act(async () => ribbon!.a.onView('design'));
    await until('the results tabs', () => !!button('System summary'));
    expect(button('Fault points')).toBeUndefined();
    expect(host.querySelector('.res-drawer.open')).toBeNull();
    expect(host.querySelector('g.fault-mark')).not.toBeNull();
    expect(host.querySelector('g.fault-mark text.res')).toBeNull();
    expect([...host.querySelectorAll('text.res')].some((t) => /^ip /.test(t.textContent ?? ''))).toBe(false);
  });
});
