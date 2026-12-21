// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sampleProject } from '../../data/sampleProject';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../../calc/loadAssessment';
import type { LaGroup } from '../../calc/loadGroups';
import type { Project } from '../../types';
import LoadAssessmentView from './LoadAssessmentView';
import { LoadGroupsSheet } from './LoadGroupsSheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); });
afterEach(() => { act(() => root?.unmount()); host.remove(); localStorage.clear(); });

const groups = (): LaGroup[] => [
  { id: 'g1', name: 'Villas', kind: 'units', pf: 0.9, uf: 0.6, df: 0.85, types: [
    { id: 't1', label: '3-bed', qty: 4, rows: [{ id: 'r1', label: 'Lighting', area: 100, density: 15, uf: 0.9 }, { id: 'r2', label: 'HVAC', kw: 6, pf: 0.8 }] },
    { id: 't2', label: '2-bed', qty: 2, rows: [{ id: 'r3', label: 'Lighting', area: 80, density: 15 }] }] },
  { id: 'g2', name: 'Common services', kind: 'services', pf: 0.85, uf: 0.8, df: 0.9, types: [{ id: 't3', label: 'Services', qty: 1, rows: [{ id: 'r4', label: 'Fire pump', kw: 75, df: 1, uf: 1, essentialPct: 100 }] }] }
];
const base = (): LoadAssessment => ({ ...withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 8000, floors: 5 })), groups: groups() });

let latest: LoadAssessment;
function Harness({ start }: { start: LoadAssessment }) {
  const [a, setA] = useState(start);
  latest = a;
  return <LoadGroupsSheet a={a} r={assess(a)} onChange={setA} />;
}
const show = async (a: LoadAssessment) => { await act(async () => { root = createRoot(host); root.render(<Harness start={a} />); }); };
const tab = (name: string) => [...document.querySelectorAll('.lg-tab')].find((t) => t.textContent?.includes(name)) as HTMLElement;
const click = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const type = async (input: HTMLInputElement, value: string) => { await act(async () => { input.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); input.blur(); input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };

const rows = () => [...host.querySelectorAll('.lg-grid tbody tr')];
const headers = () => [...host.querySelectorAll('.lg-grid thead th')].map((t) => t.textContent);
const setSelect = async (el: HTMLSelectElement, v: string) => { await act(async () => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }); };
const dbl = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }); };
const inputOf = (tr: Element, col: number) => tr.querySelectorAll('td')[col].querySelector('input,select') as HTMLInputElement;

describe('Load groups: summary and sheets', () => {
  it('opens on the Summary grid with one line per group, the sum and the maximum demand', async () => {
    await show(base());
    const text = host.textContent!;
    expect(text).toContain('Villas');
    expect(text).toContain('Common services');
    expect(text).toContain('Sum of groups');
    expect(text).toContain('Maximum demand');
    expect(text).toContain('Standby generator required');
    expect(rows().length).toBe(2);
    expect(host.querySelector('table.gx')).toBeTruthy();
  });

  it('a group sheet is a grid: the group row, then one row per item of the unit type', async () => {
    await show(base());
    await click(tab('Villas'));
    expect([...host.querySelectorAll('.lg-types .chip')].map((c) => c.textContent)).toEqual(expect.arrayContaining(['3-bed × 4', '2-bed × 2']));
    expect(rows().length).toBe(3); // group values + two items
    expect(headers()).toContain('Power factor');
    expect(host.querySelectorAll('td.ovr').length).toBeGreaterThan(0);
    expect(host.querySelectorAll('td.inh').length).toBeGreaterThan(0);
    expect(host.querySelectorAll('td.gvv').length).toBeGreaterThan(0);
    await click([...host.querySelectorAll('.lg-types .chip')].find((c) => c.textContent === '2-bed × 2')!);
    expect(rows().length).toBe(2);
  });

  it('hides and shows columns; hidden columns still count', async () => {
    await show(base());
    await click(tab('Villas'));
    const before = assess(latest).mdKva;
    await click([...host.querySelectorAll('.bi-actions .chip')].find((c) => c.textContent === 'Power factor')!);
    expect(headers()).not.toContain('Power factor');
    expect(host.textContent).toContain('still apply');
    expect(latest.groupHide).toEqual(['pf']);
    expect(assess(latest).mdKva).toBe(before);
  });

  it('typing the group power factor in its row follows into items that do not override it', async () => {
    await show(base());
    await click(tab('Villas'));
    const before = assess(latest).mdKva;
    const pf = headers().indexOf('Power factor');
    const input = inputOf(rows()[0], pf);
    await type(input, '0.8');
    expect(latest.groups![0].pf).toBe(0.8);
    expect(assess(latest).mdKva).toBeGreaterThan(before);
    expect(latest.groups![0].types[0].rows[1].pf).toBe(0.8);
  });

  it('typing an item value overrides the group; clearing the cell goes back to the group value', async () => {
    await show(base());
    await click(tab('Villas'));
    const uf = headers().indexOf('Demand factor');
    await type(inputOf(rows()[2], uf), '0.5');
    expect(latest.groups![0].types[0].rows[1].uf).toBe(0.5);
    await type(inputOf(rows()[1], uf), '');
    expect(latest.groups![0].types[0].rows[0].uf).toBeUndefined();
  });

  it('refuses a power factor above 1 and says so', async () => {
    const status = vi.fn();
    await act(async () => { root = createRoot(host); root.render(<LoadGroupsSheet a={base()} r={assess(base())} onChange={() => {}} onStatus={status} />); });
    await click(tab('Villas'));
    await type(inputOf(rows()[0], headers().indexOf('Power factor')), '1.4');
    expect(status.mock.calls[0][0]).toContain('Power factor');
  });

  it('the unit and essential cells are drop-downs', async () => {
    await show(base());
    await click(tab('Villas'));
    const unit = inputOf(rows()[2], headers().indexOf('Unit')) as unknown as HTMLSelectElement;
    expect(unit.tagName).toBe('SELECT');
    await setSelect(unit, 'kW');
    expect(latest.groups![0].types[0].rows[1].density).toBeUndefined();
    expect(latest.groups![0].types[0].rows[1].kw).toBeGreaterThan(0);
    const ess = inputOf(rows()[1], headers().findIndex((h) => h?.startsWith('Essential load'))) as unknown as HTMLSelectElement;
    await setSelect(ess, '100 %');
    expect(latest.groups![0].types[0].rows[0].essentialPct).toBe(100);
    await setSelect(inputOf(rows()[0], headers().findIndex((h) => h?.startsWith('Essential load'))) as unknown as HTMLSelectElement, '100 %');
    expect(latest.groups![0].types[0].rows.every((r) => r.essentialPct === 100)).toBe(true);
  });

  it('double-click on an item opens a tabbed edit window; Save applies it together', async () => {
    await show(base());
    await click(tab('Villas'));
    await dbl(rows()[2].querySelectorAll('td')[1]);
    const tabs = [...document.querySelectorAll('.modal .lg-tab')].map((t) => t.textContent);
    expect(tabs).toEqual(['Item', 'Factors', 'Essential & remarks']);
    await click([...document.querySelectorAll('.modal .lg-tab')][1]);
    const own = [...document.querySelectorAll('.modal .ce-chk input[type=checkbox]')][1] as HTMLInputElement;
    await click(own);
    const demand = [...document.querySelectorAll('.modal .ce-fac input:not([type=checkbox])')][1] as HTMLInputElement;
    await type(demand, '0.55');
    await click(document.querySelector('.modal button[type=submit]')!);
    expect(latest.groups![0].types[0].rows[1].uf).toBe(0.55);
    expect(document.querySelector('.modal')).toBeNull();
  });

  it('double-click on the group row opens Group settings with Group, Factors and Unit types; the unit types are renamed and counted there', async () => {
    await show(base());
    await click(tab('Villas'));
    await dbl(rows()[0].querySelectorAll('td')[1]);
    expect([...document.querySelectorAll('.modal .lg-tab')].map((t) => t.textContent)).toEqual(['Group', 'Factors', 'Unit types']);
    await click([...document.querySelectorAll('.modal .lg-tab')][2]);
    const qty = [...document.querySelectorAll('.modal .ce-type input')][1] as HTMLInputElement;
    await type(qty, '7');
    await click(document.querySelector('.modal button[type=submit]')!);
    expect(latest.groups![0].types[0].qty).toBe(7);
  });

  it('adds a group, a unit type and an item', async () => {
    await show(base());
    await click([...document.querySelectorAll('.lg-tab')].find((t) => t.textContent === '+ Add services group')!);
    expect(latest.groups!.length).toBe(3);
    expect(latest.groups![2].kind).toBe('services');
    await click(tab('Villas'));
    await click([...host.querySelectorAll('.lg-types .chip')].find((c) => c.textContent === '+ Add type')!);
    expect(latest.groups![0].types.length).toBe(3);
    await click([...host.querySelectorAll('.lg-bar .chip')].find((c) => c.textContent === 'Add item')!);
    expect(latest.groups![0].types[2].rows.length).toBe(3);
  });
});

describe('Load assessment page on group sheets', () => {
  const project = (a?: LoadAssessment): Project => ({ ...sampleProject, building: undefined, loadAssessment: a });
  const view = async (p: Project, onChange: (p: Project) => void) => { await act(async () => { root = createRoot(host); root.render(<LoadAssessmentView project={p} onChange={onChange} onStatus={() => {}} />); }); };

  it('offers to switch an assessment that is not on group sheets; the figures carry over', async () => {
    const a = newAssessment(DEFAULT_TYPES[0], { gfaM2: 9000, floors: 6 });
    const onChange = vi.fn();
    await view(project(a), onChange);
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Switch to group sheets')!;
    expect(btn).toBeTruthy();
    expect(host.textContent).toContain('Area schedule');
    await click(btn);
    const next = (onChange.mock.calls[0][0] as Project).loadAssessment!;
    expect(next.groups?.length).toBe(1);
    expect(assess(next).mdKva).toBeCloseTo(assess(a).mdKva, 6);
  });

  it('on group sheets the area schedule and service cards give way to the groups', async () => {
    const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 9000, floors: 6 }));
    await view(project(a), () => {});
    expect(host.textContent).not.toContain('Area schedule');
    expect(host.textContent).not.toContain('Service requirements');
    expect(host.textContent).not.toContain('Switch to group sheets');
    expect(host.querySelector('.lg-tabs')).toBeTruthy();
    expect(host.textContent).toContain('Maximum demand');
  });
});
