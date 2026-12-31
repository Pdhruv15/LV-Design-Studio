// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sampleProject } from '../../data/sampleProject';
import { assess, DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../../calc/loadAssessment';
import { rowFigures, type LaGroup } from '../../calc/loadGroups';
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

/** Round figures for hand checks: no coincidence, no spare, generator margin 1. */
const plain = (more: LaGroup['types'] = []): LoadAssessment => ({
  ...base(), supply: { ...base().supply, voltage: 400, coincidence: 1, sparePct: 0, genMargin: 1 },
  groups: [
    { id: 'f', name: 'Flats', kind: 'units', pf: 0.8, uf: 0.5, df: 1, types: [{ id: 'f1', label: '2-bed', qty: 2, rows: [{ id: 'p1', label: 'Load', kw: 10, essentialPct: 50 }] }, ...more] },
    { id: 'p', name: 'Pumps', kind: 'services', pf: 1, uf: 1, df: 1, types: [{ id: 'p1t', label: 'Services', qty: 1, rows: [{ id: 'p2', label: 'Pump', kw: 30, essentialPct: 100 }] }] }
  ]
});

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
  it('locks the names, quantities, kW and demand factors of the Equipment group, and leaves the rest to the user', async () => {
    const eq: LaGroup = { id: 'bi-equipment', name: 'Equipment', kind: 'units', from: 'building', pf: 0.85, uf: 1, df: 1, types: [{ id: 'bi-W', label: 'Warehouse 1', qty: 2, rows: [{ id: 'bi-r1', label: 'Loading dock', kw: 24, uf: 0.6 }] }] };
    const open = vi.fn(), start: LoadAssessment = { ...base(), groups: [...groups(), eq] };
    const buttons = () => [...host.querySelectorAll('button')].map((b) => b.textContent);
    await act(async () => { root = createRoot(host); root.render(<LoadGroupsSheet a={start} r={assess(start)} onChange={(x) => { latest = x; }} onOpenRooms={open} onExportGroup={vi.fn()} />); });
    await click(tab('Equipment'));
    expect(host.textContent).toContain('From Building: Rooms tab');
    expect(host.textContent).toContain('per room');
    expect(host.textContent).toContain('Warehouse 1 × 2');
    for (const gone of ['Add item', 'Reset overrides', 'Copy group', '+ Add type', 'Remove type']) expect(buttons()).not.toContain(gone);
    for (const there of ['Export Excel', 'Remove group']) expect(buttons()).toContain(there);
    // 24 kW ÷ 0.85 = 28.24 kVA, × 0.6 = 16.94 kVA; two buildings 33.88 kVA.
    expect(host.textContent).toContain('28.24');
    expect(host.textContent).toContain('33.88');
    const row = host.querySelectorAll('.lg-items tbody tr')[1];
    expect(row.querySelectorAll('input.bi-num')).toHaveLength(2); // power factor and diversity factor
    await type(row.querySelectorAll('input.bi-num')[0] as HTMLInputElement, '0.9');
    expect(latest.groups![2].types[0].rows[0]).toEqual({ id: 'bi-r1', label: 'Loading dock', kw: 24, uf: 0.6, pf: 0.9 });
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Open Rooms')!);
    expect(open).toHaveBeenCalledOnce();
  });

  it('adds a villa from a template in place of the starting group, and the switch puts 0.8 on every item and takes it off again', async () => {
    const chip = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === name)!;
    const sub = () => host.querySelector('.lg-res')!.querySelectorAll('td.v')[1].textContent; // demand kW of one unit
    const factors = () => latest.groups![0].types[0].rows.map((r) => rowFigures(r, latest.groups![0]).uf);
    await show(withGroups(newAssessment(DEFAULT_TYPES[1], { gfaM2: 300, floors: 2, parkingM2: 0 })));
    await click(chip('+ Add from template'));
    await click(chip('3 bedrooms'));
    expect(host.querySelector('.lg-gv')!.textContent).toBe('One unit50.7532.15');
    expect((host.querySelector('select[aria-label="Add to"]') as HTMLSelectElement).value).toBe('replace');
    expect(host.querySelector('.lg-hint')!.textContent).toContain('set it to 1 for a single home');
    await click(chip('Add to assessment'));
    expect(latest.groups!.map((g) => g.name)).toEqual(['Villas']);
    expect(sub()).toBe('32.15');
    const own = factors();
    await click(chip('0.8 for all'));
    expect(sub()).toBe('40.60');
    // Description, area, density, then the power factor and the demand factor of the first item.
    await type(host.querySelectorAll('.lg-table tbody tr')[1].querySelectorAll('input.bi-num')[3] as HTMLInputElement, '0.5');
    expect(factors()).toEqual([0.5, ...Array(14).fill(0.8)]);
    await click(chip('Individual'));
    expect(factors()).toEqual(own);
    expect(sub()).toBe('32.15');
  });

  it('opens on the Summary with one line per group, the sum and the maximum demand', async () => {
    await show(base());
    const text = host.textContent!;
    expect(text).toContain('Villas');
    expect(text).toContain('Common services');
    expect(text).toContain('Sum of groups');
    expect(text).toContain('Maximum demand (sum × diversity × (1 + spare))');
    expect(text).toContain('Standby generator required');
    expect(host.querySelectorAll('.lg-sum tbody tr').length).toBe(3); // two groups and the sum
    expect(host.querySelectorAll('.lg-res tbody tr').length).toBe(12); // the project maximum demand, apart from the groups
  });

  it('the short table has the columns of the approved layout, with hand-checkable figures', async () => {
    await show(plain());
    expect([...host.querySelectorAll('.lg-sum th')].map((c) => c.textContent)).toEqual(['Group', 'Description', 'Qty', 'Per unit connected kW', 'Per unit diversified kVA', 'Total connected kW', 'Total diversified kVA', 'Total diversified kW', 'Essential %', 'Essential kVA', 'Essential kW', 'Share of MD', 'Remarks']);
    const rows = [...host.querySelectorAll('.lg-sum tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((c) => c.textContent));
    // Flats: 2 × 10 kW at PF 0.8, demand 0.5 → 6.25 kVA and 5 kW each; half of it on the generator.
    // Pumps: one 30 kW at PF 1, demand and diversity 1, all on the generator.
    expect(rows[0].slice(0, 12)).toEqual(['A', 'Flats', '2', '10.00', '6.25', '20', '13', '10', '50 %', '6', '5', '29 %']);
    expect(rows[1].slice(0, 12)).toEqual(['B', 'Pumps', '1', '30.00', '30.00', '30', '30', '30', '100 %', '30', '30', '71 %']);
    expect(rows[2].slice(0, 9)).toEqual(['Sum of groups', '50', '43', '40', '85 %', '36', '35', '100 %', '']);
  });

  it('lists the project maximum demand in order; typing the spare moves the spare rows', async () => {
    await show(plain());
    const rows = () => [...host.querySelectorAll('.lg-res tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((c) => (c.querySelector('input') as HTMLInputElement | null)?.value ?? c.textContent));
    expect(rows()).toEqual([
      ['Sum of groups, diversified', '43', 'kVA'],
      ['Diversity factor (between groups)', '1', ''],
      ['Spare / future growth', '0', '%'],
      ['Spare load', '0', 'kVA'],
      ['Spare load', '0', 'kW'],
      ['Maximum demand (sum × diversity × (1 + spare))', '43', 'kVA'],
      ['Maximum demand (each item at its own power factor)', '40', 'kW'],
      ['Overall power factor', '0.94', ''],
      ['Rated current at 400 V, three-phase', '61', 'A'],
      ['Essential load, all groups', '36', 'kVA'],
      ['Essential load, all groups', '35', 'kW'],
      ['Standby generator required (essential load × margin 1.00, in kVA and kW; without spare and diversity between groups)', '44', 'kVA'] // 35 kW ÷ 0.8
    ]);
    await type(host.querySelectorAll('.lg-res input.bi-num')[1] as HTMLInputElement, '20');
    expect(rows().slice(3, 7).map((c) => c[1])).toEqual(['9', '8', '51', '48']); // 20 % of 42.5 kVA and 40 kW
    expect(rows()[11][1]).toBe('44'); // the generator takes no spare
  });

  it('a group sheet gives the essential load and the group total in kW too, and names the unit types', async () => {
    await show(plain([{ id: 'f2', label: '3-bed', qty: 1, rows: [{ id: 'p3', label: 'Load', kw: 16 }] }]));
    await click(tab('Flats'));
    expect([...host.querySelectorAll('.lg-res tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['Sub total — A · one 2-bed', '6.25', 'kVA'],
      ['Same, in kW (each item at its own power factor)', '5.00', 'kW'],
      ['Essential load on the standby generator', '3.13', 'kVA'],
      ['Essential load, in kW', '2.50', 'kW'],
      ['Group total — A · 3 units (2 × 2-bed, 1 × 3-bed)', '22.50', 'kVA'],
      ['Same, in kW', '18.00', 'kW'],
      ['Essential load of the group', '6.25', 'kVA'],
      ['Essential load of the group, in kW', '5.00', 'kW']
    ]);
    await click([...host.querySelectorAll('.bi-actions .chip')].find((c) => c.textContent === 'Essential load')!);
    expect(host.querySelector('.lg-res')!.textContent).not.toContain('Essential');
    expect(host.querySelector('.lg-res')!.textContent).toContain('Same, in kW18.00');
  });

  it('a remark typed on the Summary is kept on its group', async () => {
    await show(base());
    await type(host.querySelector('.lg-sum textarea') as unknown as HTMLInputElement, 'Same factors for all villas');
    expect(latest.groups![0].remarks).toBe('Same factors for all villas');
  });

  it('offers Export Excel on a group sheet only when it is given, with the group and its letter', async () => {
    const button = () => [...host.querySelectorAll('.bi-actions .chip')].find((c) => c.textContent === 'Export Excel');
    await show(base());
    await click(tab('Common services'));
    expect(button()).toBeUndefined();
    act(() => root.unmount());
    const onExport = vi.fn();
    const a = base();
    await act(async () => { root = createRoot(host); root.render(<LoadGroupsSheet a={a} r={assess(a)} onChange={() => {}} onExportGroup={onExport} />); });
    await click(tab('Common services'));
    await click(button()!);
    expect(onExport).toHaveBeenCalledWith(a.groups![1], 'B');
  });

  it('shows diversity used twice with the result of each choice, and takes the choice', async () => {
    await show(base()); // 0.85 on the villas and 0.9 on the services, 0.9 between groups
    const warning = () => host.querySelector('.la-flag.warn');
    expect(warning()!.textContent).toContain('Diversity is used twice. A · Villas has 0.85');
    const now = assess(latest).mdKva;
    await click(host.querySelector('[aria-label="Use the project factor only"]')!);
    expect(assess(latest).mdKva).toBeGreaterThan(now);
    expect(latest.supply.coincidence).toBe(base().supply.coincidence);
    expect(latest.groups![0].df).toBe(1);
    expect(warning()).toBeNull();
  });

  it('keeps both with a reason, and points to the choice from the load sheet', async () => {
    await show(base());
    await click(tab('Villas'));
    expect(host.textContent).toContain('used twice');
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Choose on Summary')!);
    window.prompt = () => 'Between villas, then between groups';
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Keep both…')!);
    expect(host.querySelector('.la-flag.warn')).toBeNull();
    expect(host.textContent).toContain('both kept: Between villas, then between groups');
    await click([...host.querySelectorAll('button')].find((b) => b.textContent === 'Choose again')!);
    expect(host.querySelector('.la-flag.warn')).toBeTruthy();
  });

  it('the site coincidence and spare are typed on the Summary and move the site maximum demand', async () => {
    await show(base());
    const before = assess(latest).mdKva;
    const nums = [...host.querySelectorAll('.lg-res input.bi-num')] as HTMLInputElement[];
    expect(nums).toHaveLength(2); // coincidence, spare
    await type(nums[0], '0.5');
    expect(latest.supply.coincidence).toBe(0.5);
    expect(assess(latest).mdKva).toBeLessThan(before);
    await type([...host.querySelectorAll('.lg-res input.bi-num')][1] as HTMLInputElement, '20');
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

  it('shows the three steps as tabs; the result strip is on the third tab only', async () => {
    const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 9000, floors: 6 }));
    await view(project(a), vi.fn());
    const tabs = () => [...host.querySelectorAll('[role=tab]')].filter((t) => t.closest('.la-tabs'));
    expect(tabs().map((t) => t.textContent)).toEqual(['1Building type', '2Load groups', '3Maximum demand & supply']);
    expect(host.textContent).toContain('Building type sets the space mix');
    expect(host.textContent).not.toContain('Diversity factor (between groups)');
    for (const [i, text] of [[1, 'Diversity factor (between groups)'], [2, 'Supply settings']] as const) {
      await act(async () => { (tabs()[i] as HTMLElement).click(); });
      expect(host.textContent).toContain(text);
      expect(host.textContent!.includes('Maximum demand kVA')).toBe(i === 2);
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

describe('Load groups: substations', () => {
  const site = (): LoadAssessment => {
    const p = plain();
    return { ...p, supply: { ...p.supply, maxLoadingPct: 100, sizeList: 'market' }, txStage: { duty: 2 } };
  };
  const field = (label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement & HTMLSelectElement;
  const pick = async (el: HTMLSelectElement, value: string) => { await act(async () => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }); };

  it('chooses the number of substations, names them and splits a group', async () => {
    await show(site());
    await click(tab('Substations'));
    expect(host.textContent).toContain('2 × ');
    await pick(field('Use 2 substations'), 'use');
    expect(latest.ssStage?.count).toBe(2);
    expect(latest.supply.redundancy).toBe('N+1');
    await type(field('Name of SS-2'), 'Podium');
    expect(latest.ssStage?.names).toEqual(['', 'Podium']);
    expect(host.textContent).toContain('SS-2 Podium %');
    await type(field('Flats share of SS-1 %'), '70');
    expect(latest.ssStage?.split).toEqual({ f: [70, 30] }); // the other share follows
    await pick(field('Basis of the split of Pumps'), 'all:1');
    expect(latest.ssStage?.split?.p).toEqual([0, 100]);
    await pick(field('Basis of the split of Flats'), 'duty');
    expect(latest.ssStage?.split?.f).toBeUndefined();
  });
  it('splits a services group by item, never a units group', async () => {
    await show({ ...site(), ssStage: { count: 2 } });
    await click(tab('Substations'));
    expect(field('Split Flats by item')).toBeNull();
    await click(field('Split Pumps by item'));
    expect(latest.ssStage?.byItem).toEqual(['p']);
    expect(field('Pump share of SS-1 %').value).toBe('50');
  });
  it('says what is missing when there is no load', async () => {
    await show({ ...site(), groups: [{ ...plain().groups![0], types: [{ id: 'x', label: 'x', qty: 1, rows: [] }] }] });
    await click(tab('Substations'));
    expect(host.textContent).toContain('No transformer to spread yet');
  });
});
