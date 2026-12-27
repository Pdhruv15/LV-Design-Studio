// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import QuickStudyDialog from './QuickStudyDialog';
import ProjectsDashboard from './ProjectsDashboard';
import type { ProjectMeta } from '../model/projectStore';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const meta = (file: string, name: string, purpose?: ProjectMeta['purpose']): ProjectMeta => ({ file, name, updatedAt: Date.now(), purpose });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const radio = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

describe('QuickStudyDialog', () => {
  const mount = (onCreate = vi.fn(), over: Partial<Parameters<typeof QuickStudyDialog>[0]> = {}) => {
    act(() => root.render(<QuickStudyDialog projects={[meta('a.lvds', 'Villa')]} folder="Projects" desktop onCreate={onCreate} onCancel={() => {}} {...over} />));
    return onCreate;
  };

  it('shows the mockup wording; the three studies can be chosen', () => {
    mount();
    const t = document.body.textContent!;
    for (const w of ['New quick study', 'Grid, transformer and main board', 'LV supply and main board', 'Copy the network of a project', 'Create and draw', 'No client, scope, deliverables or folder template.']) expect(t).toContain(w);
    expect(button('Short circuit').disabled).toBe(false);
    expect(button('Voltage drop').disabled).toBe(false);
    expect(button('Motor starting').disabled).toBe(false);
  });

  it('Create and draw sends the grid start with the name and voltage', () => {
    const onCreate = mount();
    act(() => button('Create and draw').click());
    expect(onCreate).toHaveBeenCalledWith({ name: 'Short circuit study', voltageV: 415, start: 'grid' });
  });

  it('LV supply asks for the fault level; copy asks for the project', () => {
    const onCreate = mount(vi.fn(), { openName: 'Open one' });
    act(() => radio('LV supply and main board').click());
    expect(document.body.textContent).toContain('Declared fault level');
    act(() => button('Create and draw').click());
    expect(onCreate).toHaveBeenLastCalledWith({ name: 'Short circuit study', voltageV: 415, start: 'lvSupply', faultKa: 25 });
    act(() => radio('Copy the network of a project').click());
    expect(document.body.textContent).toContain('Open one (open now)');
    act(() => button('Create and draw').click());
    expect(onCreate).toHaveBeenLastCalledWith({ name: 'Short circuit study', voltageV: 415, start: 'copy', copyFrom: '' });
  });

  it('choosing Voltage drop renames the study, hides the fault level and sends the study', () => {
    const onCreate = mount(vi.fn());
    act(() => button('Voltage drop').click());
    expect(button('Voltage drop').getAttribute('aria-checked')).toBe('true');
    expect(button('Short circuit').getAttribute('aria-checked')).toBe('false');
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('Voltage drop study');
    act(() => radio('LV supply and main board').click());
    expect(document.body.textContent).not.toContain('Declared fault level');
    act(() => button('Create and draw').click());
    expect(onCreate).toHaveBeenLastCalledWith({ study: 'voltageDrop', name: 'Voltage drop study', voltageV: 415, start: 'lvSupply' });
  });

  it('choosing Motor starting renames the study, hides the fault level and sends the study', () => {
    const onCreate = mount(vi.fn());
    act(() => button('Motor starting').click());
    expect(button('Motor starting').getAttribute('aria-checked')).toBe('true');
    expect(button('Voltage drop').getAttribute('aria-checked')).toBe('false');
    expect((document.querySelector('input') as HTMLInputElement).value).toBe('Motor starting study');
    act(() => radio('LV supply and main board').click());
    expect(document.body.textContent).not.toContain('Declared fault level');
    act(() => button('Create and draw').click());
    expect(onCreate).toHaveBeenLastCalledWith({ study: 'motorStarting', name: 'Motor starting study', voltageV: 415, start: 'lvSupply' });
  });

  it('copy with nothing to copy from cannot be created', () => {
    mount(vi.fn(), { projects: [] });
    act(() => radio('Copy the network of a project').click());
    expect(button('Create and draw').disabled).toBe(true);
  });
});

describe('Projects home', () => {
  const home = (list: ProjectMeta[]) => act(() => root.render(
    <ProjectsDashboard list={list} recent={list.map((m) => m.file)} currentName="x" dirty={false} folder="P" desktop onOpen={() => {}} onNew={() => {}} onQuickStudy={() => {}} onDuplicate={() => {}} onDelete={() => {}} onStatus={() => {}}
      onChooseFolder={() => {}} onPick={() => {}} onContinue={() => {}} onSample={() => {}} onCalcs={() => {}} onCad={() => {}} onDatabase={() => {}} onHelp={() => {}} onReleases={() => {}} onDropFile={() => {}} onCompare={() => {}} onDetails={() => {}} onArchive={() => {}} trash={[]} onRestore={() => {}} onEmptyTrash={() => {}} />
  ));

  it('each Quick study button opens the dialog on its study', () => {
    home([]);
    expect(document.body.textContent).toContain('Quick study, no project setup');
    act(() => button('Motor starting').click());
    expect(document.body.textContent).toContain('New quick study');
    expect(document.querySelector('[role=radio][aria-checked=true]')!.textContent).toBe('Motor starting');
    expect((document.querySelector('.modal input') as HTMLInputElement).value).toBe('Motor starting study');
  });

  it('the Short circuit study badge shows on study cards only', () => {
    home([meta('a.lvds', 'Villa'), meta('b.lvds', 'Substation B', 'shortCircuit')]);
    const cards = [...document.querySelectorAll('.project-row')];
    expect(cards).toHaveLength(2);
    const withBadge = cards.filter((c) => c.textContent!.includes('Short circuit study'));
    expect(withBadge).toHaveLength(1);
    expect(withBadge[0].textContent).toContain('Substation B');
  });

  it('the Voltage drop study badge shows on its cards', () => {
    home([meta('c.lvds', 'Feeder check', 'voltageDrop')]);
    expect(document.querySelector('.project-row')!.textContent).toContain('Voltage drop study');
    expect(document.querySelector('.project-row')!.textContent).not.toContain('Short circuit study');
  });

  it('the Motor starting study badge shows on its cards', () => {
    home([meta('d.lvds', 'Pump house', 'motorStarting')]);
    expect(document.querySelector('.project-row')!.textContent).toContain('Motor starting study');
    expect(document.querySelector('.project-row')!.textContent).not.toContain('Short circuit study');
  });
});
