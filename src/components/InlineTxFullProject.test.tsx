// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EquipmentPalette from './EquipmentPalette';
import FeederForm from './FeederForm';
import { scReferenceSample } from '../model/scReferenceSample';
import { canDrop } from '../model/sldEdit';
import { canTurnIntoFull, turnIntoFull } from '../model/shortCircuitMode';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const names = () => [...document.querySelectorAll('.eq-rname')].map((t) => t.textContent);

describe('the in-line transformer in a full project', () => {
  const study = scReferenceSample(), full = turnIntoFull(study);

  it('a study with in-line transformers and three voltage levels turns into a full project', () => {
    expect(canTurnIntoFull(study)).toBe(true);
    expect(full.purpose).toBeUndefined();
    expect(full.feeders.filter((f) => f.inlineTx)).toHaveLength(2);
  });

  it('the strip shows it under Cable, as in a short circuit study', () => {
    act(() => root.render(<EquipmentPalette onHint={() => {}} />));
    const cable = [...document.querySelectorAll<HTMLButtonElement>('.eq-cat')].find((b) => b.getAttribute('aria-label')!.startsWith('Cable'))!;
    click(cable);
    expect(names()).toContain('In-line transformer');
  });

  it('it can be dropped on a circuit that feeds a board, not on a load circuit', () => {
    expect(canDrop(full, { kind: 'inlineTx' }, { type: 'feeder', feederId: 'INC-MCC-1' })).toBe(true);
  });

  it('the circuit form holds the transformer block on the Cable tab and saves the board voltage', () => {
    const initial = full.feeders.find((f) => f.id === 'INC-MCC-1')!, save = vi.fn();
    act(() => root.render(<FeederForm project={full} boardId={initial.boardId} initial={initial} onSave={save} onClose={() => {}} />));
    const tab = [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'Cable')!;
    act(() => tab.click());
    expect(host.textContent).toContain('Transformer in line');
    expect(host.textContent).toContain('Secondary voltage (V)');
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1]).toEqual({ boardId: 'MCC-1', voltageV: 690 });
  });

  it('the Pk (kW) field of the in-line transformer is saved as sourcePkKw', () => {
    const initial = full.feeders.find((f) => f.id === 'INC-MCC-1')!, save = vi.fn();
    act(() => root.render(<FeederForm project={full} boardId={initial.boardId} initial={initial} onSave={save} onClose={() => {}} />));
    act(() => [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'Cable')!.click());
    const field = [...host.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Pk (kW)'))!.querySelector('input')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '7.5');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save.mock.calls[0][0].inlineTx.sourcePkKw).toBe(7.5);
  });
});
