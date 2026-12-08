// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';
import { sampleProject } from './data/sampleProject';
import { motorStartFigures } from './calc/motorStarting';
import { msRowCells } from './components/MotorStartingTable';

/** The real App with a motor starting study: it opens on the Motor starting tab, with the dip table under the SLD (the sample with a 500 kVA generator on MDB-1, marked as a study). */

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
  return { get sampleProject() { return { ...real.sampleProject, boards: real.sampleProject.boards.map((b) => (b.id === 'MDB-1' ? { ...b, standby: { kva: 500, parallel: false } } : b)), ...(study.on ? { purpose: 'motorStarting' as const } : {}) }; } };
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
const TABS = ['System diagram', 'Board: MDB-1', 'Earthing', 'Riser', 'Short circuit', 'Voltage drop', 'Motor starting'];
const tabsWith = (selected: string | null) => TABS.map((t) => [t, String(t === selected)]);
async function openSample() {
  await act(async () => { root = createRoot(host); root.render(<App />); });
  await until('the sample button', () => !!button('sample'));
  await act(async () => button('sample')!.click());
  await until('the ribbon', () => !!ribbon);
  await act(async () => ribbon!.a.onView('design'));
}
const studyProject = () => ({ ...sampleProject, boards: sampleProject.boards, purpose: 'motorStarting' as const });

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

describe('motor starting study: the Motor starting tab', () => {
  it('opens on its tab among the seven; the table lists each motor on each source, worst first, and a row selects the motor and opens its inspector', async () => {
    study.on = true;
    await openSample();
    await until('the Motor starting tab', () => sldTabs().some(([, sel]) => sel === 'true'));
    expect(sldTabs()).toEqual(tabsWith('Motor starting'));
    expect(ribbon!.a.motorStartingStudy).toBe(true);
    expect(ribbon!.a.voltageDropStudy).toBe(false);
    expect(ribbon!.a.shortCircuit).toBe(false);
    expect(ribbon!.a.ms?.onTab).toBe(true);
    expect(ribbon!.a.ms?.hasGenerator).toBe(true);
    // No switchgear on the drawing.
    expect(host.textContent).not.toMatch(/\d+A TPN MC/);
    expect(host.querySelector('.res-drawer table')).toBeNull();
    await act(async () => [...host.querySelectorAll<HTMLButtonElement>('.rd-tabs button')].find((b) => b.textContent === 'Motor starting')!.click());
    const rows = () => [...host.querySelectorAll<HTMLTableRowElement>('.res-drawer tbody tr')];
    const fig = motorStartFigures(studyProject() as typeof sampleProject);
    expect(rows().map((tr) => [...tr.cells].map((c) => c.textContent))).toEqual(fig.rows.map(msRowCells));
    expect(fig.rows.some((r) => r.on === 'generator')).toBe(true);
    const dips = fig.rows.map((r) => r.terminalDipPct);
    expect(dips).toEqual([...dips].sort((a, b) => b - a));
    const id = rows()[0].cells[0].textContent!;
    await act(async () => rows()[0].click());
    expect(rows()[0].className).toBe('sel');
    await until('the motor inspector', () => host.textContent!.includes(`${id}: motor starting`));
    expect(ribbon!.a.view).toBe('design');
  });

  it('Start on switches the source; it is offered because a generator is drawn', async () => {
    study.on = true;
    await openSample();
    await until('the ribbon tools', () => !!ribbon?.a.ms);
    expect(ribbon!.a.ms!.on).toBe('grid');
    const radios = () => [...host.querySelectorAll<HTMLButtonElement>('[role="radiogroup"][aria-label="Start on"] button')];
    expect(radios().map((b) => b.textContent)).toEqual(['Grid', 'Generator only']);
    await act(async () => ribbon!.a.ms!.onStartOn());
    await until('the generator source', () => ribbon!.a.ms!.on === 'generator');
    expect(radios().map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true']);
    await act(async () => radios()[0].click());
    await until('the grid source', () => ribbon!.a.ms!.on === 'grid');
  });

  it('Suggest starters is one undo step and marks the starters; the ribbon counts the motors that fail', async () => {
    study.on = true;
    await openSample();
    await until('the ribbon tools', () => !!ribbon?.a.ms);
    const over = () => new Set(motorStartFigures(studyProject() as typeof sampleProject).rows.filter((r) => !r.ok).map((r) => r.feeder.id)).size;
    expect(ribbon!.a.ms!.over).toBe(over());
    expect(ribbon!.a.ms!.over).toBeGreaterThan(0);
    await act(async () => ribbon!.a.ms!.onSuggest());
    await until('fewer motors failing', () => ribbon!.a.ms!.over < over());
    expect(ribbon!.a.canUndo).toBe(true);
    await act(async () => ribbon!.a.onUndo());
    await until('the first state again', () => ribbon!.a.ms!.over === over());
  });
});

describe('full project: the Motor starting tab is one of the tabs and nothing else changes', () => {
  it('shows the seven SLD tabs, opens on System diagram, and the Motor starting tab has its ribbon groups', async () => {
    study.on = false;
    await openSample();
    await until('the tab row', () => sldTabs().length === 7);
    expect(sldTabs()).toEqual(tabsWith('System diagram'));
    expect(ribbon!.a.ms).toBeUndefined();
    expect(host.querySelector('.rd-tabs')!.textContent).not.toContain('Motor starting');
    await act(async () => [...host.querySelectorAll('[aria-label="Diagram"] [role="tab"]')].find((t) => t.textContent === 'Motor starting')!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await until('the Motor starting tab', () => sldTabs()[6][1] === 'true');
    expect(ribbon!.a.ms?.onTab).toBe(true);
    expect(ribbon!.a.motorStartingStudy).toBe(false);
    expect(host.querySelector('.rd-tabs')!.textContent).toContain('Motor starting');
  });
});
