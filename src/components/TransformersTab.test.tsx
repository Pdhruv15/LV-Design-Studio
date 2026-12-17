// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import TransformersTab from './TransformersTab';
import { newProject, type Board, type Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tx = (id: string, extra: Partial<Board> = {}): Board => ({ id, name: id, kind: 'MDB', sourceKva: 1000, sourceImpedancePct: 6, ...extra });

describe('MV side → Transformers → transformer cards', () => {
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
  const setValue = (el: HTMLInputElement, v: string) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v);
  };
  const blur = (el: HTMLInputElement, v: string) => act(() => { setValue(el, v); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
  const subInput = (row: number) => host.querySelector(`input[aria-label="MDB-${row + 1} substation"]`) as HTMLInputElement;

  it('detaches a shared RMU and moves a dedicated RMU when changing substation on a transformer card', () => {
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
    // Moving MDB-1 (shares RMU-1 with MDB-2) to SS-3 detaches it from RMU-1
    blur(subInput(0), 'SS-3');
    const afterShared = change.mock.calls[0][0] as Project;
    expect(afterShared.boards.find((b) => b.id === 'MDB-1')?.substation).toBe('SS-3');
    expect(afterShared.boards.find((b) => b.id === 'MDB-1')?.rmu).toBeUndefined();
    expect(afterShared.boards.find((b) => b.id === 'MDB-2')).toMatchObject({ substation: 'SS-1', rmu: 'RMU-1' });
    expect(status.mock.calls[0][0]).toContain('off RMU-1');

    // Moving MDB-3 (sole transformer on RMU-2) to SS-4 carries RMU-2's substation with it
    blur(subInput(2), 'SS-4');
    const afterOwn = change.mock.calls[1][0] as Project;
    expect(afterOwn.boards.find((b) => b.id === 'MDB-3')).toMatchObject({ substation: 'SS-4', rmu: 'RMU-2' });
    expect(afterOwn.rmus?.find((r) => r.name === 'RMU-2')?.substation).toBe('SS-4');
  });

  it('draws one card per transformer and offers the size needed', () => {
    const p: Project = {
      ...newProject('TX'), voltageV: 400,
      boards: [tx('MDB-1', { sourceKva: 500 })],
      feeders: [{ id: 'L1', boardId: 'MDB-1', name: 'Load', loadKw: 600, demandFactor: 1, powerFactor: 1, lengthM: 20, cableCsaMm2: 240, cores: 4, breakerRatingA: 1600, breakerIcuKa: 50, loadType: 'hvac' }]
    };
    draw(p);
    const cards = host.querySelectorAll('article.mv-tx-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('120.0 %');
    // 600 kVA + 20 % growth at 80 % loading = 900 kVA: the next DEWA size is 1000 kVA.
    const use = [...cards[0].querySelectorAll('button')].find((b) => b.textContent === 'Use 1000 kVA')!;
    act(() => use.click());
    expect((change.mock.calls[0][0] as Project).boards[0].sourceKva).toBe(1000);
  });
});
