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
const type = async (input: HTMLInputElement, value: string) => { await act(async () => { input.focus(); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); input.blur(); input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };

describe('Load groups: summary and sheets', () => {
  it('opens on the Summary with one line per group, the sum and the maximum demand', async () => {
    await show(base());
    const text = host.textContent!;
    expect(text).toContain('Villas');
    expect(text).toContain('Common services');
    expect(text).toContain('All groups');
    expect(text).toContain('Site maximum demand');
    expect(text).toContain('Generator required');
    expect(host.querySelectorAll('.lg-table tbody tr').length).toBe(11); // two groups, the sum, eight site rows
  });

  it('the site coincidence and spare are typed on the Summary and move the site maximum demand', async () => {
    await show(base());
    const before = assess(latest).mdKva;
    const nums = [...host.querySelectorAll('.lg-table input.bi-num')] as HTMLInputElement[];
    expect(nums).toHaveLength(2); // coincidence, spare
    await type(nums[0], '0.5');
    expect(latest.supply.coincidence).toBe(0.5);
    expect(assess(latest).mdKva).toBeLessThan(before);
    await type([...host.querySelectorAll('.lg-table input.bi-num')][1] as HTMLInputElement, '20');
    expect(latest.supply.sparePct).toBe(20);
  });

  it('the Transformers tab lists six options; the Use column keeps the engineer\'s choice and the basis moves the options', async () => {
    await show(base());
    await click(tab('Transformers'));
    expect(host.textContent).toContain('Site maximum demand');
    const rows = () => host.querySelectorAll('.lg-table')[1].querySelectorAll('tbody tr');
    expect(rows()).toHaveLength(6);
    const use = host.querySelector('select[aria-label="Use option T1"]') as HTMLSelectElement;
    await act(async () => { use.value = 'use'; use.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(latest.txStage?.duty).toBe(1);
    expect(host.textContent).toContain('Chosen: 1 ×');
    const load = host.querySelector('.lg-table input.bi-num') as HTMLInputElement;
    await type(load, '50');
    expect(latest.supply.maxLoadingPct).toBe(50);
    const vec = host.querySelector('select[aria-label="Vector group"]') as HTMLSelectElement;
    await act(async () => { vec.value = 'Dyn1'; vec.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(latest.txStage?.vector).toBe('Dyn1');
  });

  it('shows a group sheet with its group values, its unit types and its items', async () => {
    await show(base());
    await click(tab('Villas'));
    expect(host.textContent).toContain('VILLAS — group values');
    expect([...host.querySelectorAll('.lg-types .chip')].map((c) => c.textContent)).toEqual(expect.arrayContaining(['3-bed × 4', '2-bed × 2']));
    expect(host.querySelectorAll('.lg-table tbody tr').length).toBe(3); // group values + two items of the 3-bed type
    expect(host.querySelectorAll('td.ovr').length).toBeGreaterThan(0);
    expect(host.querySelectorAll('td.inh').length).toBeGreaterThan(0);
    await click([...host.querySelectorAll('.lg-types .chip')].find((c) => c.textContent === '2-bed × 2')!);
    expect(host.querySelectorAll('.lg-table tbody tr').length).toBe(2);
  });

  it('hides and shows columns; hidden columns still count', async () => {
    const a = base();
    await show(a);
    await click(tab('Villas'));
    const before = assess(latest).mdKva;
    expect(host.querySelector('.lg-table thead')!.textContent).toContain('Power factor');
    await click([...host.querySelectorAll('.bi-actions .chip')].find((c) => c.textContent === 'Power factor')!);
    expect(host.querySelector('.lg-table thead')!.textContent).not.toContain('Power factor');
    expect(host.textContent).toContain('override');
    expect(latest.groupHide).toEqual(['pf']);
    expect(assess(latest).mdKva).toBe(before);
  });

  it('a change of the group power factor follows into items that do not override it; an override stays', async () => {
    await show(base());
    await click(tab('Villas'));
    const before = assess(latest).mdKva;
    const gv = host.querySelector('tr.lg-gv')!;
    const pf = gv.querySelectorAll('input.bi-num')[0] as HTMLInputElement;
    await type(pf, '0.8');
    expect(latest.groups![0].pf).toBe(0.8);
    expect(assess(latest).mdKva).toBeGreaterThan(before);
    expect(latest.groups![0].types[0].rows[1].pf).toBe(0.8); // the HVAC override is still its own
  });

  it('right-click on an override goes back to the group value', async () => {
    await show(base());
    await click(tab('Villas'));
    const ovr = host.querySelector('td.ovr')!;
    await act(async () => { ovr.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })); });
    const rows = latest.groups![0].types[0].rows;
    expect(rows[0].uf === undefined || rows[1].pf === undefined).toBe(true);
  });

  it('marks essential load per item and for the whole group', async () => {
    await show(base());
    await click(tab('Villas'));
    const gv = host.querySelector('tr.lg-gv input[type=checkbox]') as HTMLInputElement;
    await click(gv);
    expect(latest.groups![0].types.flatMap((t) => t.rows).every((r) => r.essentialPct === 100)).toBe(true);
    expect(assess(latest).generatorKvaRequired).toBeGreaterThan(0);
  });

  it('adds a group, a unit type and an item', async () => {
    await show(base());
    await click([...document.querySelectorAll('.lg-tab')].find((t) => t.textContent === '+ Add services group')!);
    expect(latest.groups!.length).toBe(3);
    expect(latest.groups![2].kind).toBe('services');
    await click(tab('Villas'));
    await click([...host.querySelectorAll('.lg-types .chip')].find((c) => c.textContent === '+ Add type')!);
    expect(latest.groups![0].types.length).toBe(3);
    await click([...host.querySelectorAll('.bi-actions .chip')].find((c) => c.textContent === 'Add item')!);
    expect(latest.groups![0].types[2].rows.length).toBe(3);
  });
});

describe('Load assessment page on group sheets', () => {
  const project = (a?: LoadAssessment): Project => ({ ...sampleProject, building: undefined, loadAssessment: a });
  const view = async (p: Project, onChange: (p: Project) => void) => { await act(async () => { root = createRoot(host); root.render(<LoadAssessmentView project={p} onChange={onChange} onStatus={() => {}} />); }); };

  it('shows the three steps as tabs; the result strip stays on every tab', async () => {
    const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 9000, floors: 6 }));
    await view(project(a), vi.fn());
    const tabs = () => [...host.querySelectorAll('[role=tab]')].filter((t) => t.closest('.la-tabs'));
    expect(tabs().map((t) => t.textContent)).toEqual(['1Building type', '2Load groups', '3Maximum demand & supply']);
    expect(host.textContent).toContain('Building type sets the space mix');
    expect(host.textContent).not.toContain('Site coincidence factor');
    for (const [i, text] of [[1, 'Site coincidence factor'], [2, 'Supply settings']] as const) {
      await act(async () => { (tabs()[i] as HTMLElement).click(); });
      expect(host.textContent).toContain(text);
      expect(host.textContent).toContain('Maximum demand kVA');
      expect(tabs()[i].getAttribute('aria-selected')).toBe('true');
    }
  });

  it('offers to switch an assessment that is not on group sheets; the figures carry over', async () => {
    const a = newAssessment(DEFAULT_TYPES[0], { gfaM2: 9000, floors: 6 });
    const onChange = vi.fn();
    await view(project(a), onChange);
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Switch to group sheets')!;
    expect(btn).toBeTruthy();
    await act(async () => { ([...document.querySelectorAll('[role=tab]')].find((t) => t.textContent?.includes('Load groups')) as HTMLElement | undefined)?.click(); });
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
