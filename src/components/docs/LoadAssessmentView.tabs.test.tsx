// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sampleProject } from '../../data/sampleProject';
import { applyStandard, assess, DEFAULT_TYPES, laSpaces, newAssessment, withGroups, type LoadAssessment } from '../../calc/loadAssessment';
import type { Project } from '../../types';
import LoadAssessmentView from './LoadAssessmentView';

const saved = vi.hoisted(() => ({ saveBinary: vi.fn(async (name: string, _bytes: Uint8Array) => `Saved ${name}`) }));
vi.mock('../../util/files', async (orig) => ({ ...(await orig<typeof import('../../util/files')>()), saveBinary: saved.saveBinary }));
// The sheet itself is tested on its own; here only what the page does with its export button.
vi.mock('./LoadGroupsSheet', () => ({
  LoadGroupsSheet: ({ a, onExportGroup }: { a: LoadAssessment; onExportGroup?: (g: NonNullable<LoadAssessment['groups']>[number], letter: string) => void }) =>
    <button onClick={() => onExportGroup?.(a.groups![0], 'A')}>Export group</button>
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { localStorage.clear(); saved.saveBinary.mockClear(); host = document.createElement('div'); document.body.append(host); });
afterEach(() => { act(() => root?.unmount()); host.remove(); localStorage.clear(); });
const show = async (a: LoadAssessment, onStatus: (m: string) => void = () => {}, onChange: (p: Project) => void = () => {}) => {
  const project: Project = { ...sampleProject, name: 'Demo: Tower', building: undefined, loadAssessment: a };
  await act(async () => { root = createRoot(host); root.render(<LoadAssessmentView project={project} onChange={onChange} onStatus={onStatus} />); });
};
const text = () => document.body.textContent ?? '';
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 20000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. On screen: ${text()}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}
const tab = async (label: string) => { await act(async () => [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent?.endsWith(label))!.click()); };
const press = async (label: string) => { await act(async () => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label)!.click()); };
const a = newAssessment(DEFAULT_TYPES[0], {}, { types: [] });

describe('Load assessment: the three tabs', () => {
  it('shows the result strip only on Maximum demand & supply, under the tab bar', async () => {
    await show(a);
    const strip = () => document.querySelector('.la-kpis.strip');
    expect(strip()).toBeNull();
    await tab('Load groups');
    expect(strip()).toBeNull();
    await tab('Maximum demand & supply');
    expect(strip()?.textContent).toContain('Maximum demand kVA');
    expect(strip()?.previousElementSibling?.getAttribute('role')).toBe('tablist');
  });

  it('keeps the area schedule for an assessment saved without group sheets', async () => {
    await show(a);
    await tab('Load groups');
    expect(document.querySelector('.la-area')).not.toBeNull();
    expect(text()).toContain('Area schedule');
  });

  it('says on Building type which figures do not change the load of group sheets', async () => {
    const note = 'The load comes from the group sheets on tab 2.';
    await show(withGroups(a));
    expect(text()).toContain(note);
    act(() => root.unmount());
    await show(a);
    expect(text()).not.toContain(note);
  });

  it('leaves the load of group sheets alone when those figures change', () => {
    const g = withGroups(a), md = assess(g);
    const next = assess({ ...applyStandard(g, { name: 'Own', spaces: laSpaces().map((x) => ({ ...x, ltg: 99, pwr: 99, clg: 99 })) }), essentialPct: 5, floors: 3, parkingM2: 0 });
    expect([next.mdKva, next.mdKw, next.generatorKvaRequired]).toEqual([md.mdKva, md.mdKw, md.generatorKvaRequired]);
  });

  it('keeps the group sheets when another building type is picked', async () => {
    const g: LoadAssessment = { ...withGroups(a), groupHide: ['ess'] }, onChange = vi.fn(), onStatus = vi.fn(), next = DEFAULT_TYPES[1];
    await show(g, onStatus, onChange);
    const list = [...document.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === next.id))!;
    await act(async () => { list.value = next.id; list.dispatchEvent(new Event('change', { bubbles: true })); });
    await until('the change', () => onChange.mock.calls.length > 0);
    const made = (onChange.mock.calls[0][0] as Project).loadAssessment!;
    expect(made).toEqual({ ...g, typeId: next.id, typeLabel: next.label, vaBand: next.vaBand });
    expect(assess(made).mdKva).toBe(assess(g).mdKva);
    expect(onStatus).toHaveBeenCalledWith(`Building type is now “${next.label}”: the group sheets are unchanged`);
  });

  it('saves a load group as an Excel file named after the project and the group', async () => {
    const onStatus = vi.fn();
    await show(withGroups(a), onStatus);
    await tab('Load groups');
    await press('Export group');
    await until('the status', () => onStatus.mock.calls.length > 0);
    expect(saved.saveBinary.mock.calls[0][0]).toBe('Demo-Tower - load group A Project-loads.xlsx');
    expect(saved.saveBinary.mock.calls[0][1].length).toBeGreaterThan(0);
    expect(onStatus).toHaveBeenCalledWith('Saved Demo-Tower - load group A Project-loads.xlsx');
  });

  it('reports a failed save', async () => {
    saved.saveBinary.mockRejectedValueOnce(new Error('disk full'));
    const onStatus = vi.fn();
    await show(withGroups(a), onStatus);
    await tab('Load groups');
    await press('Export group');
    await until('the status', () => onStatus.mock.calls.length > 0);
    expect(onStatus).toHaveBeenCalledWith('Could not save the load group: disk full');
  });
});
