// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';
import { sampleProject } from './data/sampleProject';
import { vdTableRows, voltageDropFigures } from './calc/voltageDrop';
import { vdRowCells } from './components/VoltageDropTable';

/** The real App with a voltage drop study: it opens on the Voltage drop tab, with the drop table under the SLD (the sample, marked as a study, limit 1.5 %). */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));
const study = vi.hoisted(() => ({ on: true }));
vi.mock('./data/sampleProject', async (original) => {
  const real = await original<typeof import('./data/sampleProject')>();
  return { get sampleProject() { return { ...real.sampleProject, vdLimitPct: 1.5, ...(study.on ? { purpose: 'voltageDrop' as const } : {}) }; } };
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
const sldTabs = () => [...host.querySelectorAll('[aria-label="Diagram"] [role="tab"]')].map((t) => [t.textContent, t.getAttribute('aria-selected')]);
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

describe('voltage drop study: the Voltage drop tab', () => {
  it('opens on its tab among the seven; the drop table lists the worst path first and a row selects the cable', async () => {
    study.on = true;
    await openSample();
    await until('the Voltage drop tab', () => sldTabs().some(([, sel]) => sel === 'true'));
    expect(sldTabs()).toEqual([['System diagram', 'false'], ['Board: MDB-1', 'false'], ['Earthing', 'false'], ['Riser', 'false'], ['Short circuit', 'false'], ['Voltage drop', 'true'], ['Motor starting', 'false']]);
    expect(ribbon!.a.voltageDropStudy).toBe(true);
    expect(ribbon!.a.shortCircuit).toBe(false);
    expect(ribbon!.a.vd?.onTab).toBe(true);
    // No switchgear on the drawing.
    expect(host.textContent).not.toMatch(/\d+A TPN MC/);
    // Folded at first: the Voltage drop tab under the drawing opens the table.
    expect(host.querySelector('.res-drawer table')).toBeNull();
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.rd-tabs button')].find((b) => b.textContent === 'Voltage drop')!.click());
    const rows = () => [...host.querySelectorAll<HTMLTableRowElement>('.res-drawer .tw:first-child tbody tr')];
    const fig = voltageDropFigures({ ...sampleProject, purpose: 'voltageDrop' });
    expect(rows().map((tr) => [...tr.cells].map((c) => c.textContent))).toEqual(vdTableRows(fig).map(vdRowCells));
    expect(rows().length).toBeGreaterThan(3);
    const worst = vdTableRows(fig)[0];
    expect(rows()[0].cells[0].textContent).toBe(worst.feeder.id);
    await act(async () => rows()[1].click());
    expect(rows()[1].className).toBe('sel');
    // Its settings, hidden pages and tabs are those of a study: no Load schedule page.
    expect(ribbon!.a.view).toBe('design');
  });

  it('the PV rise cases sit under the table: the light load and the rise limit are typed there, saved, and undone in one step each', async () => {
    study.on = true;
    await openSample();
    await until('the ribbon tools', () => !!ribbon?.a.vd);
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.rd-tabs button')].find((b) => b.textContent === 'Voltage drop')!.click());
    const input = (label: string) => host.querySelector<HTMLInputElement>(`.res-drawer input[aria-label="${label}"]`)!;
    const type = async (label: string, v: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(label), v); input(label).dispatchEvent(new Event('input', { bubbles: true })); });
    expect(host.querySelector('.res-drawer [aria-label="PV rise cases"]')).not.toBeNull();
    expect(input('Light load (% of full)').value).toBe('');
    const rise = () => host.querySelector('.res-drawer [aria-label="PV rise cases"] tbody tr:nth-child(2)')!.textContent!;
    expect(rise()).toContain('no limit set');
    const before = rise();
    await type('Light load (% of full)', '0');
    await until('0 % light load', () => input('Light load (% of full)').value === '0');
    await type('Rise limit (%)', '0.01');
    await until('a limit', () => input('Rise limit (%)').value === '0.01');
    expect(rise()).toContain('✕');
    await act(async () => ribbon!.a.onUndo());
    await until('the limit undone', () => input('Rise limit (%)').value === '');
    await act(async () => ribbon!.a.onUndo());
    await until('the light load undone', () => input('Light load (% of full)').value === '');
    expect(rise()).toBe(before);
  });

  it('Suggest cable sizes is one undo step and marks the sizes; the ribbon button reports what was left', async () => {
    study.on = true;
    await openSample();
    await until('the ribbon tools', () => !!ribbon?.a.vd);
    const over = () => vdTableRows(voltageDropFigures({ ...sampleProject, purpose: 'voltageDrop' })).filter((r) => r.totalPct > r.limitPct).length;
    expect(ribbon!.a.vd!.over).toBe(over());
    expect(ribbon!.a.vd!.over).toBeGreaterThan(0);
    await act(async () => ribbon!.a.vd!.onSuggest());
    await until('fewer cables over the limit', () => ribbon!.a.vd!.over < over());
    expect(ribbon!.a.canUndo).toBe(true);
    await act(async () => ribbon!.a.onUndo());
    await until('the first state again', () => ribbon!.a.vd!.over === over());
  });
});

describe('full project: the Voltage drop tab is one of the tabs and nothing else changes', () => {
  it('shows the seven SLD tabs, opens on System diagram, and the Voltage drop tab has its ribbon groups', async () => {
    study.on = false;
    await openSample();
    await until('the tab row', () => sldTabs().length === 7);
    expect(sldTabs()).toEqual([['System diagram', 'true'], ['Board: MDB-1', 'false'], ['Earthing', 'false'], ['Riser', 'false'], ['Short circuit', 'false'], ['Voltage drop', 'false'], ['Motor starting', 'false']]);
    expect(ribbon!.a.vd).toBeUndefined();
    expect(host.querySelector('.rd-tabs')!.textContent).not.toContain('Voltage drop');
    await act(async () => [...host.querySelectorAll('[aria-label="Diagram"] [role="tab"]')].find((t) => t.textContent === 'Voltage drop')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await until('the Voltage drop tab', () => sldTabs()[5][1] === 'true');
    expect(ribbon!.a.vd?.onTab).toBe(true);
    expect(ribbon!.a.voltageDropStudy).toBe(false);
    expect(host.querySelector('.rd-tabs')!.textContent).toContain('Voltage drop');
  });
});
