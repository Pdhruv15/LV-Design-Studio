// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FeederForm from './FeederForm';
import MotorStartingPanel from './MotorStartingPanel';
import { motorStartFigures } from '../calc/motorStarting';
import { applyDrop } from '../model/sldEdit';
import type { Board, Feeder, Project } from '../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const motor = (over: Partial<Feeder> = {}): Feeder => ({ id: 'P-1', boardId: 'MDB', name: 'Pump', loadType: 'motor', loadKw: 75, demandFactor: 1, powerFactor: 0.8, lengthM: 10, cableCsaMm2: 70, cores: 4, breakerRatingA: 200, breakerIcuKa: 36, ...over });
const mdb: Board = { id: 'MDB', name: 'M', sourceKva: 200, sourceImpedancePct: 6 };
const project = (feeders: Feeder[], over: Partial<Project> = {}): Project => ({ name: 'T', voltageV: 415, frequencyHz: 50, ambientC: 40, vdLimitPct: 4, updatedAt: '', purpose: 'motorStarting', boards: [mdb], feeders, ...over });
const pick = (el: HTMLSelectElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
const typeInto = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const labelled = <T extends HTMLElement>(text: string, tag: string) => [...host.querySelectorAll('label')].find((l) => l.textContent?.startsWith(text))!.querySelector<T>(tag)!;

describe('motor starting: the feeder form', () => {
  const mount = (p: Project, f: Feeder, onSave = vi.fn()) => {
    act(() => root.render(<FeederForm project={p} boardId="MDB" initial={f} onSave={onSave} onClose={() => {}} />));
    return onSave;
  };

  it('a motor starting study asks for the load, power factor, starter, start current and start power factor, with no breaker or demand factor', () => {
    const f = motor();
    mount(project([f]), f);
    const t = host.textContent!;
    for (const w of ['Connected load', 'Power factor', 'Motor starter', 'Start current (× Ir)', 'Start power factor']) expect(t, w).toContain(w);
    expect(t).not.toContain('Demand factor');
    expect(t).not.toContain('Generation source');
    expect([...host.querySelectorAll('[role="tab"]')].map((b) => b.textContent)).toEqual(['General & load', 'Cable']);
  });

  it('a full project does not show the start fields', () => {
    const f = motor();
    mount(project([f], { purpose: undefined }), f);
    expect(host.textContent).toContain('Motor starter');
    expect(host.textContent).not.toContain('Start current (× Ir)');
  });

  it('choosing a starter clears the suggested mark; other edits leave it', () => {
    const f = motor({ starter: 'SD', starterSuggested: true });
    const onSave = mount(project([f]), f);
    act(() => typeInto(labelled<HTMLInputElement>('Connected load', 'input'), '90'));
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(onSave.mock.calls[0][0]).toMatchObject({ loadKw: 90, starter: 'SD', starterSuggested: true });
    act(() => pick(labelled<HTMLSelectElement>('Motor starter', 'select'), 'SS'));
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    const saved = onSave.mock.calls[1][0] as Feeder;
    expect(saved.starter).toBe('SS');
    expect(saved.starterSuggested).toBeUndefined();
  });

  it('typing a start current and a start power factor saves them', () => {
    const f = motor();
    const onSave = mount(project([f]), f);
    act(() => typeInto(labelled<HTMLInputElement>('Start current (× Ir)', 'input'), '4.5'));
    act(() => typeInto(labelled<HTMLInputElement>('Start power factor', 'input'), '0.25'));
    act(() => host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    expect(onSave.mock.calls[0][0]).toMatchObject({ startMultiple: 4.5, startPf: 0.25 });
  });
});

describe('motor starting: dropping a starter on a motor', () => {
  it('clears the suggested mark', () => {
    const f = motor({ starter: 'SD', starterSuggested: true });
    const r = applyDrop(project([f]), { kind: 'starter', starter: 'SS' }, { type: 'feeder', feederId: 'P-1' });
    const after = r.project.feeders.find((x) => x.id === 'P-1')!;
    expect(after.starter).toBe('SS');
    expect(after.starterSuggested).toBeUndefined();
  });
});

describe('motor starting: the inspector of a motor', () => {
  const mount = (f: Feeder, onChange = vi.fn()) => {
    const p = project([f]);
    act(() => root.render(<MotorStartingPanel project={p} feeder={f} figures={motorStartFigures(p)} onChange={onChange} />));
    return onChange;
  };

  it('shows the start current, the dips on the grid and the suggested starter for a motor that fails', () => {
    mount(motor());
    const t = host.textContent!;
    expect(t).toContain('P-1: motor starting');
    expect(t).toMatch(/Start current\d+ A \(6 × \d+ A\), power factor 0\.3/);
    expect(t).toMatch(/On Gridbusbar [\d.]+ % · terminals [\d.]+ % ✕/);
    expect(t).toMatch(/SuggestedStar-delta → [\d.]+ % at the terminals ✓/);
  });

  it('a motor that starts shows no suggestion', () => {
    mount(motor({ starter: 'VFD' }));
    expect(host.textContent).toMatch(/✓/);
    expect(host.textContent).not.toContain('Suggested');
  });

  it('changing the starter clears the mark; the start current and power factor are typed', () => {
    const onChange = mount(motor({ starter: 'SD', starterSuggested: true }));
    act(() => pick(labelled<HTMLSelectElement>('Starter', 'select'), 'SS'));
    expect(onChange).toHaveBeenLastCalledWith({ starter: 'SS', starterSuggested: undefined });
    act(() => typeInto(labelled<HTMLInputElement>('Start current (× Ir)', 'input'), '4'));
    expect(onChange).toHaveBeenLastCalledWith({ startMultiple: 4 });
    act(() => typeInto(labelled<HTMLInputElement>('Start power factor', 'input'), '0.2'));
    expect(onChange).toHaveBeenLastCalledWith({ startPf: 0.2 });
  });
});
