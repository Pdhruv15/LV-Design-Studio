// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCalculations } from '../../calc/runs';
import { sampleProject } from '../../data/sampleProject';
import { newProject, type Project } from '../../types';
import ProjectDashboard from './ProjectDashboard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
const mount = () => { const host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); };
beforeEach(() => { localStorage.clear(); mount(); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const show = (project: Project, over: Partial<Parameters<typeof ProjectDashboard>[0]> = {}) => {
  const fns = { onGo: vi.fn(), onRun: vi.fn(), onStatus: vi.fn(), onOpen: vi.fn(), onIssueStage: vi.fn(), onStepBack: vi.fn() };
  act(() => root.render(<ProjectDashboard project={project} stale={[]} {...fns} {...over} />));
  return fns;
};
const text = () => document.body.textContent ?? '';
const button = (name: string) => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === name); if (!b) throw new Error(`no button ${name}`); return b; };
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
const fold = (title: string) => [...document.querySelectorAll('details')].find((d) => d.querySelector('summary b')?.textContent === title) as HTMLDetailsElement;
const toggle = (d: HTMLDetailsElement, open: boolean) => act(() => { d.open = open; d.dispatchEvent(new Event('toggle')); });

describe('Overview', () => {
  it('a project with loads: one next step, the figures and the charts', () => {
    const { onRun } = show(sampleProject);
    expect(document.querySelectorAll('.ov-next').length).toBe(1);
    expect(document.querySelectorAll('.chip.primary').length).toBe(1); // one accented button on the page
    click(button('Run calculations'));
    expect(onRun).toHaveBeenCalledTimes(1);
    for (const t of ['Maximum demand', 'Transformers', 'Generators', 'Panels', 'Total area', 'Load by type', 'Transformer loading', 'To do']) expect(text(), t).toContain(t);
    expect(document.querySelector('.ov-start')).toBeNull();
  });

  it('a new project: no figures, three ways to start', () => {
    const { onGo } = show(newProject('A'));
    expect(text()).not.toContain('Maximum demand');
    expect(text()).not.toContain('Load by type');
    for (const [name, view] of [['Load assessment', 'load-assessment'], ['Build hierarchy', 'panels'], ['Design CAD', 'cad']] as const) {
      click([...document.querySelectorAll('.ov-start button')].find((b) => b.textContent === name)!);
      expect(onGo).toHaveBeenLastCalledWith({ view });
    }
  });

  it('a study project offers no start page it hides', () => {
    show({ ...newProject('S'), purpose: 'shortCircuit' });
    expect(document.querySelector('.ov-start')).toBeNull();
    expect(button('Open SLD')).toBeTruthy();
  });

  it('each stage shows its own checklist, and the stage is issued or taken back from here', () => {
    const { onIssueStage, onStepBack } = show({ ...sampleProject, stage: { current: 'schematic' } }, { run: runCalculations(sampleProject) });
    const list = () => document.querySelector('.ov-stage .dash-stage-checks')!.textContent;
    expect(list()).toContain('Main boards entered');
    click([...document.querySelectorAll('.ov-step')].find((b) => b.textContent!.includes('Concept'))!);
    expect(list()).toContain('Load assessment');
    click(button('Issue schematic → Detailed design'));
    click(button('Back to concept'));
    expect(onIssueStage).toHaveBeenCalledTimes(1);
    expect(onStepBack).toHaveBeenCalledTimes(1);
  });

  it('the other sections are folded, and what was opened stays open next time', () => {
    show(sampleProject);
    for (const t of ['Scope and deliverables', 'Project folder', 'More figures']) expect(fold(t).open, t).toBe(false);
    toggle(fold('More figures'), true);
    act(() => root.unmount()); document.body.innerHTML = ''; mount();
    show(sampleProject);
    expect(fold('More figures').open).toBe(true);
    expect(fold('Project folder').open).toBe(false);
    for (const t of ['Studies', 'Connected load (TCL)', 'Power density', 'Capacitors', 'Cables']) expect(fold('More figures').textContent, t).toContain(t);
    toggle(fold('More figures'), false);
    expect(localStorage.getItem('lvds.overviewOpen')).toBe('[]');
  });
});
