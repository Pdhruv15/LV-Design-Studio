// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';

/** The real App with the sample on an RMU in a substation: the LV, MV and Entire network tabs, and the study tabs beside them. */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));
const mode = vi.hoisted(() => ({ mv: true }));
vi.mock('./data/sampleProject', async (original) => {
  const real = await original<typeof import('./data/sampleProject')>();
  return { get sampleProject() { return mode.mv ? {
    ...real.sampleProject, rmus: [{ name: 'RMU-1', config: 'RRT' }],
    boards: real.sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, rmu: 'RMU-1', substation: 'SS-1' } : b))
  } : real.sampleProject; } };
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
const names = () => [...host.querySelectorAll('.sld-tabs [role="tab"]')].map((t) => t.textContent);
async function openSample() {
  await act(async () => { root = createRoot(host); root.render(<App />); });
  await until('the sample button', () => !!button('sample'));
  await act(async () => button('sample')!.click());
  await until('the ribbon', () => !!ribbon);
  await act(async () => ribbon!.a.onView('design'));
}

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

const on = () => host.querySelector('.sld-tabs [role="tab"][aria-selected="true"]')?.textContent;
const pick = async (label: string) => {
  await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('.sld-tabs [role="tab"]')].find((t) => t.textContent === label)!.click(); });
  await until(`the ${label} tab`, () => on() === label);
};
const has = (sel: string) => !!host.querySelector(`.sysdiag > svg ${sel}`);
const SUB = 'g.bd[data-lv-id="board:SMDB-FF"]';
const show = async (key: string) => { await act(async () => ribbon!.a.sld!.show!.onShow(key)); };
const open = async () => { await openSample(); await until('the diagram', () => has('g')); };

describe('SLD: LV, MV and Entire network tabs', () => {
  it('opens on LV with a tag for the MV feed; MV draws the ring and main boards; Entire network draws both', async () => {
    mode.mv = true;
    await open();
    expect(names().slice(0, 4)).toEqual(['LV', 'MV', 'Entire network', 'Board: MDB-1']);
    expect(on()).toBe('LV');
    expect(host.querySelector('.mv-from text')?.textContent).toBe('From RMU-1 · SS-1');
    expect([has('.mvRing-ring'), has(SUB)]).toEqual([false, true]);
    await pick('MV');
    expect([has('.mvRing-ring'), has(SUB), has('.mv-from')]).toEqual([true, false, false]);
    await pick('Entire network');
    expect([has('.mvRing-ring'), has(SUB), has('.mv-from')]).toEqual([true, true, false]);
  });

  it('the study tabs keep their circuits after the MV side was shown, and Short circuit keeps the ring', async () => {
    mode.mv = true;
    await open();
    await show('mv');
    expect(on()).toBe('MV');
    for (const t of ['Voltage drop', 'Motor starting', 'Short circuit']) {
      await pick(t);
      expect(host.querySelector('.sysdiag > svg')?.textContent, t).toContain('SMDB-FF');
    }
    expect(has('.mvRing-ring')).toBe(true);
  });

  it('a part shown on Entire network stays there; Show all on MV is the entire network; a sub-board picked on MV opens LV', async () => {
    mode.mv = true;
    await open();
    await pick('Entire network');
    await show('ss:SS-1');
    expect([on(), ribbon!.a.sld!.show!.shown]).toEqual(['Entire network', 'SS-1']);
    await pick('LV');
    expect(ribbon!.a.sld!.show!.shown).toBe('All');
    expect(ribbon!.a.sld!.show!.rows[0].label).toBe('All LV boards');
    await pick('MV');
    await show('all');
    expect(on()).toBe('Entire network');
    await pick('MV');
    await act(async () => { [...host.querySelectorAll<HTMLElement>('[data-doc-id="panel-tree"] *, .tree-body *')].find((e) => e.childElementCount === 0 && e.textContent === 'SMDB-FF')!.click(); });
    await until('LV', () => on() === 'LV');
  });

  it('links: the feed tag opens MV with its main board selected; double-click it there to open it on LV', async () => {
    mode.mv = true;
    await open();
    await act(async () => { host.querySelector('.mv-from.link')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await until('MV', () => on() === 'MV');
    const name = () => host.querySelector('.sysdiag > svg g.mv-name[data-lv-id="board:MDB-1"]');
    expect(name()!.classList.contains('sel')).toBe(true);
    await act(async () => { name()!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    await until('LV', () => on() === 'LV');
    expect(has('g.bd.sel[data-lv-id="board:MDB-1"]')).toBe(true);
    expect(host.querySelector('.modal')).toBeNull();
    // Enter on the tag does the same; the exported drawing has a plain tag.
    await act(async () => { host.querySelector('.mv-from.link')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await until('MV', () => on() === 'MV');
    await pick('LV');
    await act(async () => ribbon!.a.sld!.onExport());
    expect(host.querySelector('.mv-from')).not.toBeNull();
    expect(host.querySelector('.mv-from.link')).toBeNull();
  });

  it('a project with no MV side has no Entire network tab, and LV draws the source as before', async () => {
    mode.mv = false;
    await open();
    expect(names().slice(0, 3)).toEqual(['LV', 'MV', 'Board: MDB-1']);
    expect(has('.mv-from')).toBe(false);
    expect(host.querySelector('.sysdiag > svg')?.textContent).toContain('11 kV');
    await pick('MV');
    expect(has(SUB)).toBe(false);
    expect(has('g.mv-name')).toBe(true);
  });
});
