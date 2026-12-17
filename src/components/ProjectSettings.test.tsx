// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectSettings from './ProjectSettings';
import { newProject } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
beforeEach(() => { root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('Project settings: project number', () => {
  it('shows the number, limits it to 40 characters and saves it with the project', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={{ ...newProject('Villa'), info: { projectNo: 'P1', owner: 'Client' } }} onSave={onSave} onClose={() => {}} />));
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Submission forms'))!.click(); });
    const input = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Project number'))!.querySelector('input')!;
    expect(input.value).toBe('P1');
    expect(input.maxLength).toBe(40);
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'P2611'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0].info).toMatchObject({ projectNo: 'P2611', owner: 'Client' });
  });
});

describe('Project settings: motor starting limits', () => {
  const field = (text: string) => [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith(text))!.querySelector('input')!;
  const type = (input: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });

  it('sits next to the voltage drop limit, shows the defaults as placeholders and saves what is typed; blank goes back to the default', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={newProject('Pump house')} onSave={onSave} onClose={() => {}} />));
    const labels = [...document.querySelectorAll('label')].map((l) => l.textContent ?? '');
    const at = labels.findIndex((t) => t.startsWith('Voltage drop limit, source to load'));
    expect(labels[at + 1]).toMatch(/^Motor starting dip limit, motor terminals/);
    expect(labels[at + 2]).toMatch(/^Motor starting dip limit, busbar/);
    expect(field('Motor starting dip limit, motor terminals').placeholder).toBe('15');
    expect(field('Motor starting dip limit, busbar').placeholder).toBe('10');
    type(field('Motor starting dip limit, motor terminals'), '12');
    type(field('Motor starting dip limit, busbar'), '6');
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0]).toMatchObject({ motorStartTerminalLimitPct: 12, motorStartBusbarLimitPct: 6 });
    type(field('Motor starting dip limit, busbar'), '');
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[1][0].motorStartBusbarLimitPct).toBeUndefined();
  });
});

describe('Project settings: transformer size list', () => {
  it('shows the project list (DEWA by default) and saves the choice as the Tx & Gen list', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={newProject('Tower')} onSave={onSave} onClose={() => {}} />));
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Sizing targets'))!.click(); });
    const sel = [...document.querySelectorAll('label')].find((l) => l.textContent?.startsWith('Transformer size list'))!.querySelector('select')!;
    expect(sel.value).toBe('dewa');
    act(() => { sel.value = 'market'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|OK|Apply)/.test(b.textContent ?? ''))!.click(); });
    expect(onSave.mock.calls[0][0].txGen).toMatchObject({ sizeList: 'market' });
  });
});
