// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BoardFields from './BoardFields';
import FeederForm from './FeederForm';
import { scReferenceSample } from '../model/scReferenceSample';
import { applyTurnIntoFull } from '../model/turnIntoFull';
import type { Board } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const type = (el: HTMLInputElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const field = (label: string) => [...host.querySelectorAll('label')].find((l) => l.textContent?.startsWith(label))!.querySelector('input')!;

describe('typing a suggested breaker rating accepts it', () => {
  const p = applyTurnIntoFull(scReferenceSample(), true);

  it('a circuit: changing Icu or Icm clears the suggested marker', () => {
    const initial = p.feeders.find((f) => f.id === 'INC-SMDB-1')!, save = vi.fn();
    expect(initial.breakerSuggested).toBe(true);
    act(() => root.render(<FeederForm project={p} boardId={initial.boardId} initial={initial} onSave={save} onClose={() => {}} />));
    act(() => [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'Protection')!.click());
    type(field('Breaker Icm (kA)'), '95');
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save.mock.calls[0][0].breakerIcmKa).toBe(95);
    expect(save.mock.calls[0][0].breakerSuggested).toBeUndefined();
  });

  it('a circuit: other fields leave the marker', () => {
    const initial = p.feeders.find((f) => f.id === 'INC-SMDB-1')!, save = vi.fn();
    act(() => root.render(<FeederForm project={p} boardId={initial.boardId} initial={initial} onSave={save} onClose={() => {}} />));
    act(() => [...host.querySelectorAll<HTMLElement>('[role=tab]')].find((t) => t.textContent === 'Protection')!.click());
    type(field('Breaker rating (A)'), '630');
    act(() => (host.querySelector('form') as HTMLFormElement).requestSubmit());
    expect(save.mock.calls[0][0].breakerSuggested).toBe(true);
  });

  it('a board incomer: changing Icu clears the suggested marker', () => {
    let last: Board | undefined;
    const board: Board = { ...p.boards.find((b) => b.id === 'MDB-1')!, incomerDevice: 'MCCB', incomerBreaker: { icuKa: 36, icmKa: 76.3, suggested: true } };
    function Harness() {
      const [b, setB] = useState(board);
      return <BoardFields board={b} section="general" groups={['incomer']} onChange={(x) => { last = x; setB(x); }} />;
    }
    act(() => root.render(<Harness />));
    type(field('Incomer Icu (kA)'), '50');
    expect(last!.incomerBreaker).toMatchObject({ icuKa: 50, icmKa: 76.3 });
    expect(last!.incomerBreaker!.suggested).toBeUndefined();
  });
});
