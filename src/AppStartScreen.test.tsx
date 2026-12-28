// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';

/** The real App: what a file dropped on the start screen does. */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let host: HTMLDivElement;
let root: Root;
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 20000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. On screen: ${document.body.textContent}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}
const drop = (f: File) => act(async () => {
  const e = new Event('drop', { bubbles: true, cancelable: true });
  Object.assign(e, { dataTransfer: { types: ['Files'], files: [f] } });
  host.querySelector('.launch:not(.ov)')!.dispatchEvent(e);
});
const file = (name: string, text: string) => Object.assign(new File([text], name), { text: async () => text });

beforeEach(async () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView ??= () => {};
  localStorage.clear();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<App />));
  await until('the start screen', () => !!host.querySelector('.launch:not(.ov)'));
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals(); });

describe('a file dropped on the start screen', () => {
  it('opens a project', async () => {
    await drop(file('job.lvds', JSON.stringify({ name: 'Dropped job', voltageV: 415, frequencyHz: 50, ambientC: 45, vdLimitPct: 4, boards: [], feeders: [] })));
    await until('the project', () => !host.querySelector('.launch:not(.ov)') && !!host.querySelector('.crumb')?.textContent?.includes('Dropped job'));
  });
  it('says so when the file is something else, and stays', async () => {
    await drop(file('photo.png', 'x'));
    await until('the message', () => !!host.querySelector('.saved')?.textContent?.includes('photo.png was not opened'));
    expect(host.querySelector('.launch:not(.ov)')).toBeTruthy();
  });
  it('Design CAD starts a blank project, never the start-up sample', async () => {
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Design CAD')!.click());
    await until('the blank project', () => !!host.querySelector('.crumb')?.textContent?.includes('Untitled project'));
  });
});
