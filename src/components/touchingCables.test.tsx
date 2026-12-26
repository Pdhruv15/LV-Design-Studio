// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import FeederForm from './FeederForm';
import { fingerprint } from '../calc/runs';
import { sampleProject } from '../data/sampleProject';
import type { Feeder } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement, root: Root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const lab = { ...sampleProject.feeders.find((f) => f.id === 'FF-LAB')!, installMethod: undefined, trayRoute: undefined, parallel: undefined };
const type = (el: HTMLInputElement, v: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});

it('the circuit form takes the number of touching cables and shows the grouping factor used', () => {
  const save = vi.fn<(f: Feeder) => void>();
  act(() => root.render(<FeederForm project={sampleProject} boardId={lab.boardId} initial={lab} onSave={save} onClose={() => {}} />));
  act(() => [...document.querySelectorAll<HTMLButtonElement>('button[role="tab"]')].find((b) => b.textContent === 'Cable')!.click());
  const field = [...document.querySelectorAll('label')].find((l) => l.firstChild?.textContent === 'Other cables touching this one')!;
  const input = field.querySelector('input')!;
  expect(field.textContent).toContain('Grouping factor used 1.00');
  type(input, '1');
  expect(field.textContent).toContain('Grouping factor used 0.88');
  act(() => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(save.mock.calls[0][0].touchingCables).toBe(1);
  type(input, '0');
  act(() => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(save.mock.calls[1][0].touchingCables).toBeUndefined();
});

it('a new number of touching cables or installation method makes the last checks out of date', () => {
  const withLab = (o: Partial<Feeder>) => ({ ...sampleProject, feeders: sampleProject.feeders.map((f) => (f.id === lab.id ? { ...f, ...o } : f)) });
  const now = fingerprint(sampleProject, 'checks');
  expect(fingerprint(withLab({ touchingCables: 2 }), 'checks')).not.toBe(now);
  expect(fingerprint(withLab({ installMethod: 'C' }), 'checks')).not.toBe(now);
});
