// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';

/** The real App: the Panels list stands beside the pages that work on a board, not beside the specification and the spreadsheets. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));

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
const list = () => host.querySelector('aside.tree');
const row = (id: string) => [...host.querySelectorAll('aside.tree .tree-id')].find((x) => x.textContent === id)?.closest<HTMLElement>('.tree-row');
const go = (view: Parameters<ComponentProps<typeof Ribbon>['a']['onView']>[0]) => act(async () => ribbon!.a.onView(view));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView ??= () => {};
  host = document.createElement('div');
  document.body.append(host);
  localStorage.clear();
  ribbon = null;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('hides the Panels list on the specification and the spreadsheets, and brings it back with the same board', async () => {
  await act(async () => { root = createRoot(host); root.render(<App />); });
  await until('the sample button', () => !!button('sample'));
  await act(async () => button('sample')!.click());
  await until('the ribbon', () => !!ribbon);
  await go('load-schedule');
  await until('the Panels list', () => !!row('DB-GF'));
  await act(async () => row('DB-GF')!.click());
  const picked = row('DB-GF')!.className;
  expect(picked).not.toBe(row('DB-FF')!.className);

  await go('specification');
  await until('the specification', () => !!host.querySelector('main')?.textContent?.includes('Specification'));
  expect(list()).toBeNull();
  await go('sheets');
  await until('the spreadsheets', () => !!host.querySelector('main')?.textContent?.includes('Sheets'));
  expect(list()).toBeNull();

  await go('load-schedule');
  await until('the Panels list again', () => !!row('DB-GF'));
  expect(row('DB-GF')!.className).toBe(picked);
});
