// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoadScheduleView from './LoadScheduleView';
import type { RibbonActions } from '../Ribbon';
import type { Board, Project } from '../../types';
import { EMPTY_DATABASE } from '../../database/database';
import { sampleProject } from '../../data/sampleProject';
import { addCircuit, updateCircuit } from '../../model/schedule';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout: the widths the row measures are set here (chips 60 px, "+ n more" 80 px, Filter bar 100 px + 60 per tag).
let avail = 10000;
const observers = new Set<() => void>();
class FakeObserver { constructor(private cb: () => void) {} observe() { observers.add(this.cb); } disconnect() { observers.delete(this.cb); } unobserve() {} }
const widthOf = (el: HTMLElement) => el.classList.contains('ls-more') ? 80 : el.classList.contains('ls-fbar') ? 100 + 60 * el.querySelectorAll('.ls-ftag').length : el.classList.contains('chip') ? 60 : 0;
const levels = [{ id: 'g', name: 'Ground floor', kind: 'ground' as const, heightM: 4 }, { id: 'f1', name: 'First floor', kind: 'other' as const, heightM: 3.5 }, { id: 'f2', name: 'Second floor', kind: 'other' as const, heightM: 3.5 }];
let seq = 0;
/** The sample plus DB-1 … DB-30 (added in reverse, so the supply order differs from the number order): 1–10 ground, 11–20 first, 21–30 second floor. */
const manyDbs = (): Project => {
  const boards: Board[] = Array.from({ length: 30 }, (_, i) => 30 - i).map((n) => ({
    id: `DB-${n}`, name: `Board ${n}`, kind: 'DB' as const, upstreamId: n % 2 ? 'SMDB-GF' : 'SMDB-FF', level: { building: 'A', level: n <= 10 ? 'g' : n <= 20 ? 'f1' : 'f2' }
  }));
  return { ...sampleProject, id: `filter-test-${++seq}`, boards: [...sampleProject.boards, ...boards], building: { buildings: [{ id: 'A', name: 'Tower A', levels }], rooms: [] } };
};

let shown = 'DB-GF1';
let start: Project = sampleProject;
let visited: string[] = [];
let published: NonNullable<RibbonActions['schedule']> | undefined;
let root: Root;
function Harness() {
  const [on, setOn] = useState(shown);
  return <LoadScheduleView project={start} boardId={on} db={EMPTY_DATABASE} onBoard={(id) => { visited.push(id); setOn(id); }} onChange={() => {}} onStatus={() => {}} onSettings={() => {}} onSchedule={(s) => { published = s; }} />;
}
const mount = () => act(() => root.render(<Harness />));
const row = () => document.querySelector<HTMLElement>('.ls-panels')!;
/** The panel buttons on the row, in order. */
const chips = () => [...row().querySelectorAll<HTMLButtonElement>(':scope > button.chip')].map((b) => b.textContent!.replace(/\s*!$/, '').trim());
const byText = (sel: string, text: string | RegExp) => [...document.querySelectorAll<HTMLButtonElement>(sel)].find((b) => typeof text === 'string' ? b.textContent!.trim().startsWith(text) : text.test(b.textContent!))!;
const filterButton = () => byText('.ls-fbar .menu-btn > button', 'Filter');
const moreButton = () => document.querySelector<HTMLButtonElement>('.ls-more .menu-btn > button');
const tags = () => [...document.querySelectorAll('.ls-ftag')].map((t) => t.textContent!.trim());
const click = (el: Element) => act(() => { (el as HTMLElement).click(); });
const resize = (w: number) => { avail = w; act(() => observers.forEach((cb) => cb())); };
const type = (el: HTMLInputElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const key = (el: Element, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const search = () => document.querySelector<HTMLInputElement>('.ls-search input')!;
const listChips = () => [...document.querySelectorAll('.ls-grid .chip')].map((b) => b.textContent!.replace(/\s*!$/, '').trim());

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  avail = 10000; observers.clear(); visited = []; published = undefined; shown = 'DB-GF1'; start = manyDbs();
  vi.stubGlobal('ResizeObserver', FakeObserver);
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return widthOf(this); });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('ls-panels') ? avail : 0; });
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Load schedule panel row', () => {
  it('shows today\'s buttons in number order, with no Filter, while they all fit', () => {
    shown = 'DB-5';
    mount();
    expect(chips().slice(0, 4)).toEqual(['DB-1', 'DB-2', 'DB-3', 'DB-4']);
    expect(chips()).toHaveLength(31);
    expect(chips()[30]).toBe('DB-GF1');
    expect(document.querySelector('.ls-fbar')).toBeNull();
    expect(moreButton()).toBeNull();
  });

  it('shows the Filter button when the buttons do not fit, and goes back when the window is wide again', () => {
    avail = 600;
    mount();
    expect(filterButton()).toBeDefined();
    resize(10000);
    expect(document.querySelector('.ls-fbar')).toBeNull();
    resize(600);
    expect(filterButton()).toBeDefined();
  });

  it('opening a panel sets Floor to its floor, from the button, the select and the ribbon steps', () => {
    avail = 600; shown = 'DB-25';
    mount();
    expect(tags()).toEqual(['Floor Second floor']);
    expect(chips()).toEqual(['DB-21', 'DB-22', 'DB-23', 'DB-24', 'DB-25']); // as many as fit before "+ n more"
    expect(moreButton()!.textContent).toContain('+ 5 more');
    click(byText('.ls-panels > button.chip', 'DB-22'));
    expect(visited).toEqual(['DB-22']);
    act(() => published!.onBoardStep(-1)); // number order: DB-21
    expect(visited).toEqual(['DB-22', 'DB-21']);
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="DB"]')!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'DB-3'); select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(visited[visited.length - 1]).toBe('DB-3');
    expect(tags()).toEqual(['Floor Ground floor']);
  });

  it('filters by a floor chosen in the menu, shows it as a tag and removes it with ×', () => {
    avail = 5000; shown = 'DB-25'; // wide, so only the menu is under test: narrow it for the row
    mount();
    resize(600);
    click(filterButton());
    const floor = byText('.ls-fopt', 'First floor');
    expect(floor.textContent).toContain('10 · 10 !');
    click(floor);
    expect(tags()).toEqual(['Floor First floor']);
    expect(chips()[0]).toBe('DB-11');
    click(document.querySelector('.ls-ftag button')!);
    expect(tags()).toEqual([]);
    expect(chips()[0]).toBe('DB-1');
  });

  it('counts each choice within the other chosen filters and clears them all', () => {
    avail = 600; shown = 'DB-25';
    mount();
    click(filterButton());
    click(byText('.ls-fopt', 'SMDB-GF')); // second floor odd DBs
    expect(tags()).toEqual(['Floor Second floor', 'Fed from SMDB-GF']);
    expect(byText('.ls-fopt', 'SMDB-FF').textContent).toContain('5 · 5 !');
    expect(byText('.ls-fopt', 'First floor').textContent).toContain('5 · 5 !'); // First floor's own SMDB-GF panels
    expect(byText('.ls-fopt', 'Not filled').textContent).toContain('5');
    expect(document.body.textContent).not.toContain('New / existing'); // one value only
    click(byText('.ls-fmenu-foot button', 'Clear filters'));
    expect(tags()).toEqual([]);
  });

  it('keeps the filters of a tab while the project stays open', () => {
    avail = 600; shown = 'DB-25';
    mount();
    click(byText('.ls-fopt, .ls-fbar .menu-btn > button', 'Filter'));
    click(byText('.ls-fopt', 'SMDB-FF'));
    click(byText('[role=tab]', 'MCC'));
    expect(visited[visited.length - 1]).toBe('MCC-1');
    click(byText('[role=tab]', 'DB'));
    expect(tags()).toContain('Fed from SMDB-FF');
  });

  it('"+ n more" lists the filtered panels by floor; search, arrows, Enter and Esc work from the keyboard', () => {
    avail = 600; shown = 'DB-25';
    mount();
    click(moreButton()!);
    expect(document.activeElement).toBe(search());
    expect(listChips()).toHaveLength(10); // the row's Floor filter applies
    expect(document.querySelector('.ls-grp')!.textContent).toContain('Second floor');
    expect(document.querySelector('.ls-grp')!.textContent).toContain('10 panels · 10 not filled');
    type(search(), 'db-2');
    expect(listChips()).toEqual(['DB-21', 'DB-22', 'DB-23', 'DB-24', 'DB-25', 'DB-26', 'DB-27', 'DB-28', 'DB-29']);
    type(search(), '28');
    expect(listChips()).toEqual(['DB-28']);
    type(search(), 'board 2');
    key(search(), 'ArrowDown'); key(search(), 'ArrowDown');
    key(search(), 'Enter');
    expect(visited).toEqual(['DB-23']);
    expect(document.querySelector('.ls-list')).toBeNull();
    click(moreButton()!);
    expect(document.querySelector('.ls-list')).not.toBeNull();
    key(search(), 'Escape');
    expect(document.querySelector('.ls-list')).toBeNull();
    expect(visited).toEqual(['DB-23']);
  });

  it('searches rooms too', () => {
    const added = addCircuit(manyDbs(), 'DB-24');
    start = updateCircuit(added.project, added.id, { room: 'Pump room' });
    avail = 600; shown = 'DB-25';
    mount();
    click(moreButton()!);
    type(search(), 'pump');
    expect(listChips()).toEqual(['DB-24']);
  });

  it('keeps the supply ranking on the Emergency tab: row buttons and ribbon next', () => {
    const mk = (id: string, kind: Board['kind'], upstreamId: string): Board => ({ id, name: id, kind, upstreamId });
    start = { ...sampleProject, id: `filter-test-${++seq}`, boards: [...sampleProject.boards, mk('EMDB-2', 'EMDB', 'MDB-1'), mk('ESMDB-10', 'SMDB', 'EMDB-2'), mk('ESMDB-2', 'SMDB', 'EMDB-2'), mk('EDB-1', 'DB', 'ESMDB-2')] };
    shown = 'ESMDB-10';
    mount();
    expect(chips()).toEqual(['EMDB-2', 'ESMDB-2', 'ESMDB-10', 'EDB-1']);
    expect(published).toMatchObject({ prevBoard: 'ESMDB-2', nextBoard: 'EDB-1' });
    act(() => published!.onBoardStep(1));
    expect(visited).toEqual(['EDB-1']);
  });
});
