// @vitest-environment jsdom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type Ribbon from './components/Ribbon';
import { faultPointResults } from './calc/faultPoints';
import { faultByCase } from './calc/runningCases';
import { sampleProject } from './data/sampleProject';
import { faultRowCells } from './components/FaultPointsTable';

/** The real App with a short circuit study: its fault table under the SLD (the sample, marked as a study, with two marks). */

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let ribbon: ComponentProps<typeof Ribbon> | null = null;
vi.mock('./components/Ribbon', async (original) => ({
  ...await original<typeof import('./components/Ribbon')>(),
  default: (props: ComponentProps<typeof Ribbon>) => { ribbon = props; return null; }
}));
vi.mock('./data/sampleProject', async (original) => {
  const real = await original<typeof import('./data/sampleProject')>();
  const main = real.sampleProject.boards.find((b) => !b.upstreamId)!;
  const incomer = real.sampleProject.feeders.find((f) => f.boardId === main.id && f.feedsBoardId)!;
  return { sampleProject: { ...real.sampleProject, purpose: 'shortCircuit', faultPoints: [{ id: 'F1', boardId: main.id }, { id: 'F2', feederId: incomer.id, distanceM: incomer.lengthM / 2 }] } };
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
  ribbon = null;
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe('short circuit study: fault table under the SLD', () => {
  it('opens and folds, lists the marks as the study computes them, and a row selects its mark on the drawing', async () => {
    await act(async () => { root = createRoot(host); root.render(<App />); });
    await until('the sample button', () => !!button('sample'));
    await act(async () => button('sample')!.click());
    await until('the ribbon', () => !!ribbon);
    await act(async () => ribbon!.a.onView('design'));
    await until('the Fault points tab', () => !!button('Fault points'));
    // Folded at first: no table.
    expect(host.querySelector('.res-drawer table')).toBeNull();
    await act(async () => button('Fault points')!.click());
    const rows = () => [...host.querySelectorAll<HTMLTableRowElement>('.res-drawer tbody tr')];
    expect(rows()).toHaveLength(2);
    const byCase = faultByCase(sampleProject);
    const expected = faultPointResults(sampleProject).map((r) => {
      const fig = byCase[r.point.id], c = faultRowCells(r, fig); // the Ik″ max and Ik min cells carry the name of their running case
      return c.map((v, i) => (i === 3 ? v + fig.maxCase : i === 4 ? v + (fig.minCase ?? '') : v));
    });
    expect(rows().map((tr) => [...tr.cells].map((c) => c.textContent))).toEqual(expected);
    // The marks carry their Ik″ on the drawing.
    const labels = [...host.querySelectorAll('g.fault-mark')].map((g) => [g.getAttribute('data-lv-id'), g.querySelector('text.res')?.textContent]).sort();
    expect(labels).toEqual(faultPointResults(sampleProject).map((r) => [`fault:${r.point.id}`, `${r.ikKa.toFixed(1)} kA`]).sort());
    // A row selects its mark.
    expect(host.querySelector('g.fault-mark .sel-ring')).toBeNull();
    await act(async () => rows()[1].click());
    expect(rows()[1].className).toBe('sel');
    expect(host.querySelector('g.fault-mark[data-lv-id="fault:F2"] .sel-ring')).not.toBeNull();
    expect(host.querySelector('g.fault-mark[data-lv-id="fault:F1"] .sel-ring')).toBeNull();
    // Collapse: the same tab again folds the table, and the choice is kept.
    await act(async () => button('Fault points')!.click());
    expect(host.querySelector('.res-drawer table')).toBeNull();
    expect(localStorage.getItem('lvds.resTab')).toBe('');
  });
});
