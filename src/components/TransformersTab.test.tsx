// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import TransformersTab from './TransformersTab';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });

describe('MV side → Transformers tab', () => {
  let host: HTMLDivElement, root: Root;
  const change = vi.fn(), create = vi.fn(), status = vi.fn(), settings = vi.fn();
  beforeEach(() => {
    change.mockReset(); create.mockReset(); status.mockReset(); settings.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  const draw = (project: Project) => act(() => root.render(<TransformersTab project={project} onChange={change} onCreate={create} onStatus={status} onSettings={settings} />));
  const heading = (t: string) => [...host.querySelectorAll('h4')].find((h) => h.textContent === t);
  const p: Project = {
    ...newProject('TX'), voltageV: 400,
    boards: [tx('MDB-1', { sourceKva: 500 }), tx('MDB-2'), tx('MDB-3', { upstreamId: 'MDB-1' })],
    feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 600, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }]
  };

  it('puts the transformer grid first, then the two cards, with no transformer cards', () => {
    draw(p);
    expect(host.querySelector('article.mv-tx-card')).toBeNull();
    const grid = host.querySelector('.md-form table.gx')!;
    expect(grid.textContent).toContain('TX-1');
    expect(grid.textContent).toContain('TX-2');
    expect(grid.compareDocumentPosition(heading('Add transformers')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading('Add transformers')).toBeTruthy();
    expect(heading('Move panels to another transformer')).toBeTruthy();
    expect(heading('Transformers')).toBeUndefined();
  });

  it('shows the loading and size needed in the grid (120 % on 500 kVA needs 1000 kVA) and Size all applies it', () => {
    draw(p);
    const row = [...host.querySelectorAll('table.gx tbody tr')].find((r) => r.textContent!.includes('TX-1'))!;
    expect(row.textContent).toContain('120.0 %');
    // 600 kVA + 20 % growth at 80 % loading = 900 kVA: the next DEWA size is 1000 kVA.
    expect(row.textContent).toContain('1000');
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Size all transformers')!.click());
    expect((change.mock.calls[0][0] as Project).boards[0].sourceKva).toBe(1000);
  });

  it('passes Edit form details… through to the grid', () => {
    draw(p);
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Edit form details…')!.click());
    expect(settings).toHaveBeenCalledTimes(1);
  });

  it('Add transformers still creates the planned transformers', () => {
    draw(p);
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith('Create 2 transformers'))!.click());
    expect(create).toHaveBeenCalledTimes(1);
    expect((create.mock.calls[0][0] as Project).boards.length).toBeGreaterThan(p.boards.length);
  });

  it('Move panels moves a panel under another transformer', () => {
    draw(p);
    act(() => host.querySelector<HTMLInputElement>('.tx-move input[type="checkbox"]')!.click());
    act(() => {
      const sel = [...host.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent!.includes('MDB-2')))!;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(sel, 'MDB-2');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent!.startsWith('Move'))!.click());
    expect((change.mock.calls[0][0] as Project).boards.find((b) => b.id === 'MDB-3')!.upstreamId).toBe('MDB-2');
  });
});
