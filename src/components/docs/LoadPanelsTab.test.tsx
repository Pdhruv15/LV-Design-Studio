// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DEFAULT_TYPES, newAssessment, withGroups, type LoadAssessment } from '../../calc/loadAssessment';
import type { LaGroup } from '../../calc/loadGroups';
import { newProject, type Project } from '../../types';
import LoadAssessmentView from './LoadAssessmentView';
import SpacePlanView from './SpacePlanView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });
vi.mock('../ConfirmDialog', () => ({ ask: async () => true }));

let host: HTMLDivElement, root: Root, latest: Project, said = '';
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); });
afterEach(() => { act(() => root?.unmount()); host.remove(); localStorage.clear(); });

const group = (id: string, name: string, kind: LaGroup['kind'], rows: LaGroup['types'][0]['rows']): LaGroup => ({ id, name, kind, pf: 0.9, uf: 1, df: 1, types: [{ id: `${id}t`, label: 't', qty: 1, rows }] });
const site = (): LoadAssessment => {
  const a = withGroups(newAssessment(DEFAULT_TYPES[0], { gfaM2: 5000, floors: 3 }));
  return {
    ...a, txStage: { duty: 4 }, ssStage: { count: 2, names: ['North', ''] }, supply: { ...a.supply, pf: 0.9, coincidence: 0.9, sparePct: 10, maxLoadingPct: 80, voltage: 400, sizeList: 'market', txSizes: undefined, maxTxKva: 1000 },
    groups: [group('v', 'Villas', 'units', [{ id: 'a', label: 'Villa', kw: 1600 }]), group('f', 'Flats', 'units', [{ id: 'b', label: 'Flat', kw: 900 }]), group('s', 'Services', 'services', [{ id: 'c', label: 'Lifts', kw: 200, essentialPct: 50 }])]
  };
};
function Harness({ start }: { start: Project }) {
  const [p, setP] = useState(start);
  latest = p;
  return <LoadAssessmentView project={p} onChange={setP} onStatus={(m) => { said = m; }} />;
}
const click = async (el: Element) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const button = (t: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === t || b.getAttribute('aria-label') === t)!;
const field = <T extends HTMLElement>(l: string) => host.querySelector(`[aria-label="${l}"]`) as T;
const pick = async (l: string, v: string) => { await act(async () => { const s = field<HTMLSelectElement>(l); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }); };
const type = async (l: string, v: string) => { await act(async () => { const i = field<HTMLInputElement>(l); i.focus(); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.blur(); i.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); };
const refs = () => [...host.querySelectorAll('table')[0].querySelectorAll('tbody tr')].map((r) => r.children[0].textContent);
const open = async (p?: Partial<Project>) => {
  await act(async () => { root = createRoot(host); root.render(<Harness start={{ ...newProject('T'), boards: [], feeders: [], loadAssessment: site(), ...p }} />); });
  await click([...host.querySelectorAll('.lg-tab')].find((t) => t.textContent?.includes('Load groups'))!);
  await click(button('LV panels'));
};

const addAll = async () => { await click(button('Add panels to the SLD…')); await click(field('All panels')); await click([...host.ownerDocument.querySelectorAll('.modal .primary')][0]); };

describe('LV panels tab', () => {
  it('panels picked in the list go on the SLD as DBs, and a changed assessment leaves them', async () => {
    const a = site();
    a.groups![0].types[0] = { ...a.groups![0].types[0], qty: 16, rows: [{ id: 'a', label: 'Air conditioning', kw: 100 }] };
    await open({ loadAssessment: a });
    await click(button('Add panels to the SLD…'));
    await pick('LVP-1.1 as', 'dbs');
    await act(async () => { const i = field<HTMLInputElement>('DB reference of Villas'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, 'DB-V-'); i.dispatchEvent(new Event('input', { bubbles: true })); });
    await click([...host.querySelectorAll('.modal .primary')][0]);
    const dbs = latest.boards.filter((b) => b.kind === 'DB').map((b) => b.id);
    expect(dbs.slice(0, 2)).toEqual(['DB-V-01', 'DB-V-02']);
    expect(said).toContain(`${dbs.length} DBs made on LVP-1.1`);
    expect(field('Load assessment and SLD').textContent).toContain('Detailed');
    expect(button('Suggest again').disabled).toBe(true);
    const feeders = latest.feeders.filter((f) => dbs.includes(f.boardId));
    await type('Name of LVP-1.2', 'Other');
    expect(latest.feeders.filter((f) => dbs.includes(f.boardId))).toEqual(feeders);
  });
  it('opens and closes rows without changing the project, and the closed row keeps its totals', async () => {
    await open();
    const before = latest, all = refs();
    expect(all).toContain('TX-1S');
    await click(button('Close MDB-1A'));
    expect(refs()).not.toContain('LVP-1.1');
    expect(refs()).toContain('MDB-1A');
    await click(button('Substations'));
    // The first match is the tab: the Show button is the chip.
    await click(button('LV panels') ?? host);
    await click([...host.querySelectorAll('.lv-show button')][0]);
    expect(refs()).toEqual(['SS-1', 'SS-2', 'Σ']);
    expect(host.querySelectorAll('table')[1].querySelectorAll('tbody tr')).toHaveLength(3);
    await click([...host.querySelectorAll('.lv-show button')][1]);
    expect(refs()).toEqual(['SS-1', 'MDB-1A', 'MDB-1B', 'TX-1S', 'SS-2', 'MDB-2A', 'MDB-2B', 'TX-2S', 'Σ']);
    await click([...host.querySelectorAll('.lv-show button')][2]);
    expect(refs()).toEqual(all);
    expect(latest).toBe(before);
  });
  it('a panel, an incomer, parts and a name can be changed', async () => {
    await open();
    await pick('Incomer of LVP-1.1', '100');
    expect(field('Incomer of LVP-1.1').closest('td')!.className).toBe('ovr');
    await click(button('Close MDB-1A'));
    const row = [...host.querySelectorAll('tr')].find((r) => r.textContent!.startsWith('MDB-1A'))!;
    expect(row.querySelector('td.bad')!.textContent).toBe('LVP-1.1 over its incomer');
    await click(button('Open MDB-1A'));
    await pick('Incomer of LVP-1.1', '');
    expect(field('Incomer of LVP-1.1').closest('td')!.className).toBe('');
    await type('Name of LVP-1.1', 'Villas west');
    expect(latest.loadAssessment!.lvStage!.panels!.find((p) => p.id === 'LVP-1.1')!.name).toBe('Villas west');
    await pick('Panel for the essential part of line 3', '');
    expect(field('Panel for the essential part of line 3').closest('td')!.className).toBe('lv-open');
    expect(host.textContent).toContain('kVA not placed');
    await type('Parts of line 3', '2');
    expect(field('Panel for the normal part of line 3b')).toBeTruthy();
    await click(button('+ Add panel'));
    expect(latest.loadAssessment!.lvStage!.panels!.some((p) => p.name === 'New panel')).toBe(true);
    await click(button('Suggest again'));
    expect(latest.loadAssessment!.lvStage).toEqual({});
  });
  it('makes the boards, then the supply tab updates the same ones', async () => {
    await open();
    await addAll();
    expect(latest.boards.map((b) => b.id)).toContain('ESMDB-1');
    expect(latest.standbyTxs).toHaveLength(2);
    expect(said).toContain('panels to the SLD');
    expect(field('Load assessment and SLD').textContent).toContain('Concept');
    const n = latest.boards.length;
    await click([...host.querySelectorAll('.lg-tab')].find((t) => t.textContent?.includes('Maximum demand'))!);
    expect(host.textContent).not.toContain('out of step');
    await click(button('Add panels to the SLD…'));
    expect(button('Add 0 panels').disabled).toBe(true); // all of them are there
    expect(latest.boards).toHaveLength(n);
  });
  it('shows the substations and the standby units on the space plan', async () => {
    await open();
    await addAll();
    act(() => root.unmount());
    const spy = vi.fn();
    await act(async () => { root = createRoot(host); root.render(<SpacePlanView project={latest} onChange={spy} onStatus={(m) => { said = m; }} onCreated={() => {}} />); });
    const row = [...host.querySelectorAll('.plan-table tr')].find((r) => r.children[0].textContent === 'TX-1S')!;
    expect([...row.children].map((c) => c.textContent)).toEqual(expect.arrayContaining(['SS-1 North', 'Standby', '—']));
    await click(button('Create / Update supply'));
    expect(spy).not.toHaveBeenCalled();
    expect(said).toContain('LV panels');
  });
});
