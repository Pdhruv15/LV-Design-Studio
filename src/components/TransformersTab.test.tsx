// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import TransformersTab from './TransformersTab';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });

describe('MV side → Transformers → grid and sections', () => {
  let host: HTMLDivElement, root: Root;
  const change = vi.fn(), create = vi.fn(), status = vi.fn();
  beforeEach(() => {
    change.mockReset(); create.mockReset(); status.mockReset();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

  const draw = (project: Project) => act(() => root.render(<TransformersTab project={project} onChange={change} onCreate={create} onStatus={status} />));
  const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
  const cell = (label: string) => host.querySelector(`[data-editable][aria-label="${label}"]`)!;
  /** Open the cell's popup list with F2 and choose the entry with this text. */
  const choose = (label: string, text: string) => {
    key(cell(label), 'F2');
    act(() => ([...host.querySelectorAll<HTMLElement>('[role="listbox"] li')].find((li) => li.textContent === text)!).click());
  };

  it('detaches a shared RMU and moves a dedicated RMU when changing the substation of a grid row', () => {
    const p: Project = {
      ...newProject('TX'), voltageV: 400, feeders: [],
      boards: [
        tx('MDB-1', { rmu: 'RMU-1', substation: 'SS-1' }),
        tx('MDB-2', { rmu: 'RMU-1', substation: 'SS-1' }),
        tx('MDB-3', { rmu: 'RMU-2', substation: 'SS-2' })
      ],
      rmus: [
        { name: 'RMU-1', config: 'RRTT', substation: 'SS-1' },
        { name: 'RMU-2', config: 'RRT', substation: 'SS-2' }
      ]
    };
    draw(p);
    // Moving MDB-1 (shares RMU-1 with MDB-2) to SS-2 detaches it from RMU-1
    choose('Substation, TX-1', 'SS-2');
    const afterShared = change.mock.calls[0][0] as Project;
    expect(afterShared.boards.find((b) => b.id === 'MDB-1')?.substation).toBe('SS-2');
    expect(afterShared.boards.find((b) => b.id === 'MDB-1')?.rmu).toBeUndefined();
    expect(afterShared.boards.find((b) => b.id === 'MDB-2')).toMatchObject({ substation: 'SS-1', rmu: 'RMU-1' });
    expect(status.mock.calls[0][0]).toContain('off RMU-1');

    // Moving MDB-3 (sole transformer on RMU-2) to SS-1 carries RMU-2's substation with it
    choose('Substation, TX-3', 'SS-1');
    const afterOwn = change.mock.calls[1][0] as Project;
    expect(afterOwn.boards.find((b) => b.id === 'MDB-3')).toMatchObject({ substation: 'SS-1', rmu: 'RMU-2' });
    expect(afterOwn.rmus?.find((r) => r.name === 'RMU-2')?.substation).toBe('SS-1');
  });

  it('draws one row per transformer, offers the size needed and keeps the Add and Move sections below', () => {
    const p: Project = {
      ...newProject('TX'), voltageV: 400,
      boards: [tx('MDB-1', { sourceKva: 500 })],
      feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 600, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }]
    };
    draw(p);
    const rows = host.querySelectorAll('table[aria-label="Transformers"] tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('120.0 %');
    expect([...host.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Transformers', 'Add transformers', 'Move panels to another transformer']);
    // 600 kVA + 20 % growth at 80 % loading = 900 kVA: the next DEWA size is 1000 kVA.
    act(() => (rows[0] as HTMLElement).click());
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Use size needed (selected)')!.click());
    expect((change.mock.calls[0][0] as Project).boards[0].sourceKva).toBe(1000);
  });
});
