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

const meta = (file: string, name: string, purpose?: 'shortCircuit'): ProjectMeta => ({ file, name, updatedAt: Date.now(), purpose });
const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === text)!;
const radio = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;

describe('QuickStudyDialog', () => {
  const mount = (onCreate = vi.fn(), over: Partial<Parameters<typeof QuickStudyDialog>[0]> = {}) => {
    act(() => root.render(<QuickStudyDialog projects={[meta('a.lvds', 'Villa')]} folder="Projects" desktop onCreate={onCreate} onCancel={() => {}} {...over} />));
    return onCreate;
  };

  it('shows the mockup wording; only Short circuit can be chosen', () => {
    mount();
    const t = document.body.textContent!;
    for (const w of ['New quick study', 'Grid, transformer and main board', 'LV supply and main board', 'Copy the network of a project', 'Create and draw', 'No client, scope, deliverables or folder template.']) expect(t).toContain(w);
    expect(button('Short circuit').disabled).toBe(false);
    expect(button('Voltage drop').disabled).toBe(true);
    expect(button('Motor starting').disabled).toBe(true);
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

  it('copy with nothing to copy from cannot be created', () => {
    mount(vi.fn(), { projects: [] });
    act(() => radio('Copy the network of a project').click());
    expect(button('Create and draw').disabled).toBe(true);
  });
});

describe('Projects home', () => {
  const home = (list: ProjectMeta[]) => act(() => root.render(
    <ProjectsDashboard list={list} recent={list.map((m) => m.file)} currentName="x" dirty={false} folder="P" desktop onOpen={() => {}} onNew={() => {}} onQuickStudy={() => {}} onDuplicate={() => {}} onDelete={() => {}} onStatus={() => {}}
      onChooseFolder={() => {}} onPick={() => {}} onContinue={() => {}} onSample={() => {}} onCompare={() => {}} onDetails={() => {}} onArchive={() => {}} trash={[]} onRestore={() => {}} onEmptyTrash={() => {}} />
  ));

  it('has the Quick study button, which opens the dialog', () => {
    home([]);
    expect(document.body.textContent).toContain('One study, no project setup');
    act(() => button('Quick studyOne study, no project setup — draw').click());
    expect(document.body.textContent).toContain('New quick study');
  });

  it('the Short circuit study badge shows on study cards only', () => {
    home([meta('a.lvds', 'Villa'), meta('b.lvds', 'Substation B', 'shortCircuit')]);
    const cards = [...document.querySelectorAll('.project-card')];
    expect(cards).toHaveLength(2);
    const withBadge = cards.filter((c) => c.textContent!.includes('Short circuit study'));
    expect(withBadge).toHaveLength(1);
    expect(withBadge[0].textContent).toContain('Substation B');
  });
});
