// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import MvSidePage from './MvSidePage';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });
const base: Project = {
  ...newProject('MV'), voltageV: 400,
  boards: [tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }), tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' })],
  feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 500, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }],
  rmus: [{ name: 'RMU-1', config: 'RRTT' }],
  mvSources: [{ id: 'MVS-1', name: 'Genset 1', kind: 'generator', kva: 2000, units: 3, nPlusOne: true, xdPct: 15 }],
};

describe('MV side page', () => {
  let host: HTMLDivElement, root: Root;
  const status = vi.fn();
  let last: Project = base;
  beforeEach(() => { status.mockReset(); last = base; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  function Harness() {
    const [project, setProject] = useState(base);
    const [rmu, setRmu] = useState<string>();
    const change = (p: Project) => { last = p; setProject(p); };
    return <MvSidePage project={project} onChange={change} onCreate={change} onStatus={status} rmu={rmu} onRmu={setRmu} />;
  }
  const draw = () => act(() => root.render(<Harness />));
  const card = (title: string) => [...host.querySelectorAll('section.card, aside.card')].find((s) => s.querySelector('h4')?.textContent === title)!;

  it('shows the substation schedule with a total row', () => {
    draw();
    const table = card('Substation schedule').querySelector('table')!;
    const row = [...table.querySelectorAll('tbody tr')][0].textContent!;
    expect(row).toContain('SS-1');
    expect(row).toContain('RMU-1 · RRTT');
    expect(row).toContain('2,000'); // installed
    expect(row).toContain('25.0 %'); // 500 of 2000 kVA
    expect(table.querySelector('tfoot')!.textContent).toContain('Total');
  });

  it('draws a card per generator and the sync panel', () => {
    draw();
    const gens = card('Generators and sync panel');
    expect(gens.querySelector('[aria-label="Genset 1"]')!.textContent).toContain('3 × 2,000 kVA (N+1)');
    expect(gens.querySelector('[aria-label="Sync panel"]')!.textContent).toContain('Firm (N−1)4,000 kVA');
  });

  it('keeps the grid supply, MV sources, transformers and substations on the page, and the RMUs in the side panel', () => {
    draw();
    for (const t of ['Grid supply', 'MV sources', 'Transformers', 'Add transformers', 'RMUs']) expect(card(t)).toBeTruthy();
    expect(card('Grid supply').querySelector('tr.mv-groups')!.textContent).toContain('Maximum fault level');
  });

  it('edits an RMU in the side panel with the Edit RMU form', () => {
    draw();
    const panel = card('RMUs');
    act(() => (panel.querySelector('button.link') as HTMLButtonElement).click());
    const form = panel.querySelector('form.mv-rmu-form') as HTMLFormElement;
    expect(form).toBeTruthy();
    const name = [...form.querySelectorAll('label')].find((l) => l.firstChild?.textContent?.trim() === 'Name')!.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'RMU-A');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(last.rmus?.map((r) => r.name)).toEqual(['RMU-A']);
    expect(last.boards.map((b) => b.rmu)).toEqual(['RMU-A', 'RMU-A']);
    expect(status).toHaveBeenCalledWith('Updated RMU RMU-1 → RMU-A (undo with ⌘Z)');
    // The renamed RMU stays open in the panel.
    expect(card('RMUs').querySelector('li.on')!.textContent).toContain('RMU-A');
  });
});
