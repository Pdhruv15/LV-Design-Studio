// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PvRiseCases } from './PvRiseCases';
import { signedPct, vdCases } from '../calc/voltageRise';
import { sampleProject } from '../data/sampleProject';
import { setRiseLimit } from '../model/supplyEdit';
import type { Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const show = (p: Project, over: Partial<Parameters<typeof PvRiseCases>[0]> = {}) =>
  act(() => root.render(<PvRiseCases project={p} onLightLoad={() => {}} onRiseLimit={() => {}} {...over} />));
const rows = () => [...host.querySelectorAll<HTMLTableRowElement>('tbody tr')];
const mains = (p: Project) => p.boards.find((b) => !b.upstreamId)!.id;

describe('PV rise cases table', () => {
  it('is not shown when no PV, battery or wind circuit is drawn', () => {
    show({ ...sampleProject, feeders: sampleProject.feeders.filter((f) => !f.generation) });
    expect(host.querySelector('table')).toBeNull();
  });

  it('shows the Drop and Rise rows with the figures of the cases; no limit set gives no tick or cross', () => {
    const p = sampleProject, c = vdCases(p)!;
    show(p);
    expect([...host.querySelectorAll('th')].map((h) => h.textContent)).toEqual(['Case', 'Loads', 'PV / battery', `${c.boardId} (%)`, 'Worst (%)', 'Limit', 'Result']);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].cells[0].textContent).toBe('Drop');
    expect(rows()[0].cells[3].textContent).toBe(signedPct(c.drop.boardPct[c.boardId]));
    expect(rows()[1].cells[0].textContent).toBe('Rise');
    expect(rows()[1].cells[3].textContent).toBe(signedPct(c.rise.boardPct[c.boardId]));
    expect(rows()[1].cells[4].textContent).toContain(signedPct(c.rise.worstPct));
    expect(rows()[1].cells[6].textContent).toBe('no limit set');
  });

  it('a rise limit below the worst rise gives a cross, above it a tick', () => {
    const base = { ...sampleProject, vdRiseLightLoadPct: 0 };
    const worst = vdCases(base)!.rise.worstPct;
    const limited = (v: number): Project => ({ ...base, boards: base.boards.map((b) => (b.id === mains(base) ? setRiseLimit(b, v) : b)) });
    show(limited(worst - 0.01));
    expect(rows()[1].cells[6].textContent).toBe('✕');
    show(limited(worst + 0.01));
    expect(rows()[1].cells[6].textContent).toBe('✓');
  });

  it('typing the light load and the rise limit calls back; a blank goes back to the default / no limit', () => {
    const onLightLoad = vi.fn(), onRiseLimit = vi.fn();
    show(sampleProject, { onLightLoad, onRiseLimit });
    const set = (label: string, v: string) => {
      const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
      act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
    };
    set('Light load (% of full)', '25');
    expect(onLightLoad).toHaveBeenLastCalledWith(25);
    set('Light load (% of full)', '0');
    expect(onLightLoad).toHaveBeenLastCalledWith(0);
    set('Rise limit (%)', '3');
    expect(onRiseLimit).toHaveBeenLastCalledWith(3);
  });
});
