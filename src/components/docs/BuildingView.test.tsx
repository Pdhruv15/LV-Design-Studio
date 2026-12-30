// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { sampleProject } from '../../data/sampleProject';
import { ownBuildingTypes } from '../../calc/buildingTypes';
import type { BuildingInfo, Project } from '../../types';
import { ConfirmHost } from '../ConfirmDialog';
import BuildingView from './BuildingView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

let host: HTMLDivElement;
let root: Root;
let now: Project;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); });
afterEach(() => { act(() => root?.unmount()); host.remove(); localStorage.clear(); });

const text = () => document.body.textContent ?? '';
async function until(what: string, isTrue: () => boolean) {
  const giveUp = Date.now() + 20000;
  while (!isTrue()) {
    if (Date.now() > giveUp) throw new Error(`Still waiting for ${what}. On screen: ${text()}`);
    await act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
  }
}
const buttons = () => [...document.body.querySelectorAll<HTMLButtonElement>('button')];
const button = (label: string) => buttons().find((b) => b.textContent!.trim().replace(/^\d/, '') === label);
const click = async (label: string) => { await until(`the ${label} button`, () => !!button(label)); await act(async () => button(label)!.click()); };
const field = (label: string) => document.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${label}"]`)!;
const type = async (label: string, v: string) => {
  await until(`the ${label} field`, () => !!field(label));
  await act(async () => { const f = field(label) as HTMLInputElement; f.focus(); f.value = v; f.blur(); });
};
const choose = async (label: string, v: string) => { await until(`the ${label} list`, () => !!field(label)); await act(async () => { const f = field(label); f.value = v; f.dispatchEvent(new Event('change', { bubbles: true })); }); };

function Host({ start }: { start: BuildingInfo }) {
  const [p, setP] = useState<Project>({ ...sampleProject, building: start, loadAssessment: undefined });
  now = p;
  return <><BuildingView project={p} onChange={setP} onStatus={() => {}} /><ConfirmHost /></>;
}
const open = async (start: BuildingInfo) => { await act(async () => { root = createRoot(host); root.render(<Host start={start} />); }); };

const tower = (): BuildingInfo => ({
  buildings: [{ id: 'T', name: 'Tower A', levels: [
    { id: 'T-B', name: 'B1', kind: 'basement', heightM: 3.5 },
    { id: 'T-G', name: 'Ground', kind: 'ground', heightM: 4.5 },
    { id: 'T-R', name: 'Roof', kind: 'roof', heightM: 3 }
  ] }],
  rooms: [
    { id: 'r1', buildingId: 'T', levelId: 'T-G', name: 'Lobby', type: 'lobby', areaM2: 40 },
    { id: 'r2', buildingId: 'T', levelId: 'T-B', name: 'Store', type: 'store', areaM2: 25 }
  ]
});
const levelNames = () => [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Level name"]')].map((x) => x.value);

describe('Building information page', () => {
  it('shows the roof at the top and moves a level the way it is seen', async () => {
    await open(tower());
    expect(levelNames()).toEqual(['Roof', 'Ground', 'B1']);
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Move B1 up"]')!.click());
    expect(levelNames()).toEqual(['Roof', 'B1', 'Ground']);
    expect(now.building!.buildings[0].levels.map((l) => l.id)).toEqual(['T-G', 'T-B', 'T-R']); // kept bottom to top
  });

  it('asks for the area per floor when the GFA is missing and goes to the cell', async () => {
    await open(tower());
    const ask = buttons().find((b) => b.textContent === 'GFAEnter area per floor')!;
    await act(async () => ask.click());
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Gross area per floor of Roof');
    await type('Gross area per floor of Ground', '900');
    expect(text()).not.toContain('Enter area per floor');
  });

  it('opens the rooms of one level from the number under Rooms', async () => {
    await open(tower());
    await act(async () => buttons().filter((b) => b.title === 'Open the rooms of this level')[1].click());
    const names = [...document.querySelectorAll<HTMLInputElement>('input[aria-label="Room name"]')].map((x) => x.value);
    expect(names).toEqual(['Lobby']);
    await click('All levels (2)');
    expect(document.querySelectorAll('input[aria-label="Room name"]').length).toBe(2);
  });

  it('refuses a value that is not a number and shows the kept one again', async () => {
    await open(tower());
    await type('Floor height of Ground', 'abc');
    expect((field('Floor height of Ground') as HTMLInputElement).value).toBe('4.5');
    await type('Gross area per floor of Ground', '-5');
    expect(now.building!.buildings[0].levels[1].grossM2).toBeUndefined();
    await type('Floor height of Ground', '0');
    expect((field('Floor height of Ground') as HTMLInputElement).value).toBe('4.5');
    expect(now.building!.buildings[0].levels[1].heightM).toBe(4.5);
  });

  it('keeps the levels and rooms when the type of a building with rooms changes, and hides the parts it does not need', async () => {
    await open(tower());
    expect(!!button('Flats')).toBe(true);
    await choose('Building type', 'wh');
    const b = now.building!.buildings[0];
    expect([b.typeId, b.use]).toEqual(['wh', 'Warehouse']);
    expect(b.levels.map((l) => l.id)).toEqual(['T-B', 'T-G', 'T-R']);
    expect(now.building!.rooms.length).toBe(2);
    expect(text()).not.toContain('Riser fed from');
    expect(document.querySelectorAll('[role="tab"]').length).toBe(4);
  });

  it('gives a level a type of its own: room types first in the list, the Uses grid, and back again', async () => {
    await open(tower());
    expect(document.querySelector('[aria-label="Type of Ground"]')).toBeNull();
    await click('Type per level');
    expect(text()).not.toContain('worked out from the levels');
    await choose('Type of Ground', 'hosp');
    expect(now.building!.buildings[0].levels[1]).toMatchObject({ typeId: 'hosp', use: 'Hospital' });
    expect(now.building!.roomTypes!.some((t) => t.id === 'ward')).toBe(true); // its usual room types are added
    expect(text()).toContain('worked out from the levels');
    expect(button('Type per level')!.disabled).toBe(true);
    await act(async () => buttons().find((x) => x.textContent!.includes('Rooms') && x.getAttribute('role') === 'tab')!.click());
    expect([...field('Type of Lobby').querySelectorAll('optgroup')].map((g) => g.label)).toEqual(['Usual for Hospital', 'Other room types']);
    expect(document.querySelector('[aria-label="Equipment (kW) of Lobby"]')).not.toBeNull();
    await click('Ground (1)');
    await click('+ Room');
    expect(now.building!.rooms[now.building!.rooms.length - 1]).toMatchObject({ levelId: 'T-G', type: 'ward' });
    await click('Building and levels');
    await choose('Type of Ground', '');
    expect(now.building!.buildings[0].levels[1]).toEqual({ id: 'T-G', name: 'Ground', kind: 'ground', heightM: 4.5 });
    await click('Type per level');
    expect(document.querySelector('[aria-label="Type of Ground"]')).toBeNull();
  });

  it('opens on the Site tab with more than one building, multiplies by the quantity and opens a building', async () => {
    const t = tower();
    t.buildings[0].levels[1].grossM2 = 500;
    await open({ ...t, buildings: [t.buildings[0], { ...t.buildings[0], id: 'C', name: 'Clubhouse', levels: [{ id: 'C-G', name: 'Ground', kind: 'ground', heightM: 4, grossM2: 300 }] }] });
    expect(text()).toContain('Site total');
    await type('Quantity of Tower A', '3');
    expect(now.building!.buildings[0].count).toBe(3);
    expect([...document.querySelectorAll('.bi-total td')].map((x) => x.textContent).slice(0, 7)).toEqual(['Site total', '', '4', '', '', '', '1,800.00']);
    await type('Quantity of Tower A', '0');
    expect(now.building!.buildings[0].count).toBeUndefined();
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Open Clubhouse"]')!.click());
    expect((field('Building name') as HTMLInputElement).value).toBe('Clubhouse');
  });

  it('stays on the tab when the quantity of the only building is raised, and offers the Site tab', async () => {
    await open(tower());
    expect(!!button('Site3')).toBe(false);
    await type('Quantity', '3');
    expect(!!button('Site3')).toBe(true);
    expect(!!field('Building name')).toBe(true);
    expect(text()).toContain('one of 3');
  });

  it('adds equipment (kW) with its own demand factor to a room, only where the building shows equipment', async () => {
    const t = tower();
    const tab = (name: string) => act(async () => buttons().find((x) => new RegExp(`^\\d${name}\\d*$`).test(x.textContent!.trim()))!.click());
    const one = { ...t, buildings: [t.buildings[0]], rooms: t.rooms.filter((r) => r.buildingId === t.buildings[0].id) };
    await open(one);
    await tab('Rooms');
    expect(text()).not.toContain('Equipment (kW)');
    await tab('Building and levels');
    await act(async () => button('Equipment')!.click());
    await tab('Rooms');
    const name = one.rooms[0].name, before = now.building!.rooms[0];
    expect(field(`Equipment demand factor of ${name}`)).toBeFalsy(); // nothing to factor yet
    await type(`Equipment (kW) of ${name}`, '40');
    await type(`Equipment demand factor of ${name}`, '1.5'); // refused
    expect(now.building!.rooms[0]).toEqual({ ...before, equipmentKw: 40 });
    await type(`Equipment demand factor of ${name}`, '0.8');
    expect(now.building!.rooms[0]).toEqual({ ...before, equipmentKw: 40, equipmentDemand: 0.8 });
    await tab('Building and levels');
    expect(button('Equipment')!.disabled).toBe(true); // it holds data
    await tab('Rooms');
    await type(`Equipment (kW) of ${name}`, '');
    expect(now.building!.rooms[0].equipmentKw).toBeUndefined();
    expect(now.building!.rooms[0].equipmentDemand).toBeUndefined();
  });

  it('starts a new project with the levels of the type chosen', async () => {
    await open({ buildings: [], rooms: [] });
    await click('Single villa');
    expect(now.building!.buildings[0].typeId).toBe('villa');
    expect(now.building!.buildings[0].levels.length).toBeGreaterThan(1);
  });

  it('saves a new type with its own room type, lists it, and flags the value not set', async () => {
    await open(tower());
    await choose('Building type', '+new');
    await until('the window', () => text().includes('New building type'));
    await act(async () => { const f = document.querySelector<HTMLInputElement>('input[placeholder="e.g. Mosque"]')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(f, 'Mosque'); f.dispatchEvent(new Event('input', { bubbles: true })); });
    await click('+ New room type');
    await type('Room type', 'Prayer hall');
    await click('Save type');
    await until('the window to close', () => !text().includes('New building type'));
    const mosque = ownBuildingTypes()[0];
    expect(mosque.label).toBe('Mosque');
    expect(mosque.ownRooms).toEqual([expect.objectContaining({ id: 'prayer-hall', label: 'Prayer hall', wPerM2: 0 })]);
    expect(now.building!.buildings[0].use).toBe('Mosque');
    expect(now.building!.roomTypes!.some((t) => t.id === 'prayer-hall')).toBe(true);
    // Used in a room without a W/m²: said on Checks, not guessed.
    await click('Rooms2');
    await choose('Type of Lobby', 'prayer-hall');
    await click('Checks1 to check');
    expect(text()).toContain('No W/m² or demand factor yet for Prayer hall');
  });

  it('says on Checks when a room type is not on the list', async () => {
    const t = tower();
    await open({ ...t, rooms: [{ ...t.rooms[0], type: 'atrium' }] });
    await click('Checks1 to check');
    expect(text()).toContain('atrium (not on the list)');
  });

  it('refuses a new type with no name or a name on the list', async () => {
    await open(tower());
    await choose('Building type', '+new');
    await click('Save type');
    expect(text()).toContain('Name is required.');
  });
});
