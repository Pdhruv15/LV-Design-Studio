// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectsDashboard from './ProjectsDashboard';
import { RELEASES } from '../model/whatsNew';
import { launchList } from '../model/projectList';
import type { ProjectMeta } from '../model/projectStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const meta = (file: string, name: string, more: Partial<ProjectMeta> = {}): ProjectMeta => ({ file, name, updatedAt: Date.now(), ...more });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text || b.getAttribute('aria-label') === text)!;
const names = () => [...document.querySelectorAll('.project-row b')].map((b) => b.textContent);
const LIST = [meta('a.lvds', 'Villa', { plotNo: '27', updatedAt: 1000 }), meta('b.lvds', 'Tower', { status: 'submitted', updatedAt: 3000 }), meta('c.lvds', 'School', { updatedAt: 2000 }), meta('d.lvds', 'Old job', { archivedAt: '2026-01-01', updatedAt: 9000 })];

type Props = Parameters<typeof ProjectsDashboard>[0];
function mount(over: Partial<Props> = {}) {
  const spy = Object.fromEntries(['onOpen', 'onNew', 'onQuickStudy', 'onDuplicate', 'onDelete', 'onStatus', 'onChooseFolder', 'onPick', 'onContinue', 'onSample', 'onCalcs', 'onCad', 'onDatabase', 'onHelp', 'onReleases', 'onDropFile', 'onCompare', 'onDetails', 'onArchive', 'onRestore', 'onEmptyTrash'].map((k) => [k, vi.fn()])) as unknown as Props;
  const props = { ...spy, list: LIST, recent: ['c.lvds'], currentName: 'x', dirty: false, folder: 'P', desktop: true, trash: [], ...over };
  act(() => root.render(<ProjectsDashboard {...props} />));
  return props;
}

describe('launchList', () => {
  it('puts pinned first, then recently opened, then latest saved, each once', () => {
    expect(launchList(LIST.slice(0, 3), ['c.lvds', 'gone.lvds'], ['a.lvds', 'gone.lvds']).map((m) => m.file)).toEqual(['a.lvds', 'c.lvds', 'b.lvds']);
  });
  it('stops at the limit but never drops a pinned project', () => {
    expect(launchList(LIST, [], ['a.lvds', 'b.lvds'], 1).map((m) => m.file)).toEqual(['a.lvds', 'b.lvds']);
  });
});

describe('Start screen', () => {
  it('lists recent projects without archived ones, and opens one', () => {
    const p = mount();
    expect(names()).toEqual(['School', 'Tower', 'Villa']);
    act(() => document.querySelector<HTMLButtonElement>('.project-open')!.click());
    expect(p.onOpen).toHaveBeenCalledWith('c.lvds');
  });

  it('pins a project to the top and remembers it', () => {
    mount();
    act(() => button('Pin Villa').click());
    expect(names()[0]).toBe('Villa');
    act(() => root.unmount());
    root = createRoot(host);
    mount();
    expect(names()[0]).toBe('Villa');
    act(() => button('Unpin Villa').click());
    expect(names()[0]).toBe('School');
  });

  it('searches every active project; cards are remembered', () => {
    mount();
    act(() => button('Search projects').click());
    const input = document.querySelector<HTMLInputElement>('.launch-find')!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '27'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(names()).toEqual(['Villa']);
    act(() => button('Show as cards').click());
    expect(document.querySelector('.launch-recent ul')!.className).toBe('as-cards');
    expect(localStorage.getItem('lvds.home.layout')).toBe('cards');
  });

  it('Continue opens the latest project, or goes back to the open one', () => {
    const p = mount();
    act(() => document.querySelector<HTMLButtonElement>('.launch-continue')!.click());
    expect(p.onOpen).toHaveBeenCalledWith('c.lvds');
    const open = mount({ currentName: 'Tower', currentFile: 'b.lvds', dirty: true });
    expect(document.querySelector('.launch-continue')!.textContent).toContain('Continue Tower');
    expect(document.querySelector('.launch-continue')!.textContent).toContain('unsaved changes');
    act(() => document.querySelector<HTMLButtonElement>('.launch-continue')!.click());
    expect(open.onContinue).toHaveBeenCalled();
  });

  it('Continue offers the latest saved project when none was opened here', () => {
    const p = mount({ recent: [] });
    act(() => document.querySelector<HTMLButtonElement>('.launch-continue')!.click());
    expect(p.onOpen).toHaveBeenCalledWith('b.lvds');
  });

  it('has nothing to continue with no projects', () => {
    mount({ list: [], recent: [] });
    expect(document.querySelector<HTMLButtonElement>('.launch-continue')!.disabled).toBe(true);
    expect(document.body.textContent).toContain('No saved projects yet');
  });

  it('every start button does its own thing', () => {
    const p = mount();
    for (const [label, fn] of [['New project', p.onNew], ['Open project…', p.onPick], ['Explore sample', p.onSample], ['Quick calcs', p.onCalcs], ['Design CAD', p.onCad], ['Database', p.onDatabase], ['Help', p.onHelp], ['Projects folder…', p.onChooseFolder]] as const) {
      act(() => button(label).click());
      expect(fn, label).toHaveBeenCalledTimes(1);
    }
  });

  it('takes a dropped file, and leaves other drags alone', () => {
    const p = mount();
    const drop = (types: string[], files: File[]) => {
      const e = new Event('drop', { bubbles: true, cancelable: true });
      Object.assign(e, { dataTransfer: { types, files } });
      act(() => { document.querySelector('.launch')!.dispatchEvent(e); });
      return e;
    };
    expect(drop(['text/plain'], []).defaultPrevented).toBe(false);
    const f = new File(['x'], 'plan.dxf');
    expect(drop(['Files'], [f]).defaultPrevented).toBe(true);
    expect(p.onDropFile).toHaveBeenCalledWith(f);
  });

  it('shows the newest release from the app itself; community links open outside', async () => {
    mount();
    await vi.waitFor(async () => { await act(async () => {}); expect(document.body.textContent).toContain(`What’s new in ${RELEASES[0].version}`); }, { timeout: 4000 });
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.launch-links a')];
    expect(links).toHaveLength(2);
    for (const a of links) { expect(a.href).toMatch(/^https:/); expect(a.target).toBe('_blank'); }
  });

  it('All projects opens the full table and comes back', () => {
    mount();
    act(() => button('All projects (3)').click());
    expect(document.querySelector('.projects-table')).toBeTruthy();
    act(() => button(' Start screen').click());
    expect(document.querySelector('.launch')).toBeTruthy();
  });
});
