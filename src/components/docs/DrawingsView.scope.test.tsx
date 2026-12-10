// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import DrawingsView from './DrawingsView';
import { exportDrawingSet, exportEverythingZip, exportSheetsDxf } from './sheetRender';
import { sampleProject } from '../../data/sampleProject';
import type { DrawingSheet } from '../../model/drawingSet';
import type { Project } from '../../types';

vi.mock('./sheetRender', async (orig) => ({
  ...(await orig<typeof import('./sheetRender')>()),
  exportDrawingSet: vi.fn(async () => {}), exportSheetsDxf: vi.fn(async () => {}), exportEverythingZip: vi.fn(async () => {})
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sh = (id: string, number: string, title: string, kind: DrawingSheet['kind'], extra: Partial<DrawingSheet> = {}): DrawingSheet => ({ id, number, title, kind, boards: [], size: 'auto', ...extra });
const project: Project = {
  ...sampleProject,
  drawingSet: {
    prefix: 'E-SLD-', register: true,
    sheets: [sh('s1', 'E-SLD-001', 'SLD — MDB-1', 'system', { boards: ['MDB-1'] }), sh('e1', 'E-ERT-001', 'Earthing schematic', 'earthing'),
      sh('p1', 'E-LTG-001', 'Lighting layout — GF', 'plan', { plan: 'lighting' }), sh('p2', 'E-PWR-001', 'Power layout — GF', 'plan', { plan: 'power' })]
  }
};

describe('Drawings register by scope', () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => { vi.clearAllMocks(); host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });
  const draw = (scope: 'schematic' | 'plans', tab: 'sheets' | 'layout' = 'sheets') => act(() => root.render(<DrawingsView project={project} initialTab={tab} scope={scope} onChange={() => {}} onStatus={() => {}} onOpen={() => {}} />));
  const text = () => host.textContent ?? '';
  const button = (t: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim().startsWith(t))!;
  const options = () => [...host.querySelectorAll('select.chip option')].map((o) => o.textContent);

  it('schematic scope lists the non-plan sheets, counts them, and has no Plan layouts filter', () => {
    draw('schematic');
    expect(text()).toContain('Drawings — SLD sheets');
    expect(text()).toContain('Create, organize, revise and export your SLD drawing set.');
    expect(text()).toContain('E-SLD-001');
    expect(text()).toContain('E-ERT-001');
    expect(text()).not.toContain('E-LTG-001');
    expect(text()).not.toContain('E-PWR-001');
    expect(text()).toContain('Sheets (2)');
    expect(text()).toContain('2 of 2 sheets');
    expect(options()).not.toContain('Plan layouts');
  });

  it('plans scope lists the plan sheets only, counts them, filters plan types and has no SLD layout tab', () => {
    draw('plans');
    expect(text()).toContain('Drawings — plan sheets');
    expect(text()).toContain('Create, organize, revise and export the plan sheets: lighting, power, ELV and containment layouts.');
    for (const n of ['E-LTG-001', 'E-PWR-001']) expect(text()).toContain(n);
    for (const n of ['E-SLD-001', 'E-ERT-001']) expect(text()).not.toContain(n);
    expect(text()).toContain('Sheets (2)');
    expect(text()).toContain('2 of 2 sheets');
    expect(options()).toContain('Plan layouts');
    expect(options()).not.toContain('SLD sheets');
    expect(options()).not.toContain('Riser diagrams');
    expect(options()).not.toContain('Earthing schematic');
    expect(text()).not.toContain('Add blank sheet');
    const tabs = [...host.querySelectorAll('.dw-tabs [role="tab"]')].map((b) => b.textContent ?? '');
    expect(tabs.some((t) => t.startsWith('SLD layout'))).toBe(false);
    expect(tabs.some((t) => t.startsWith('Title block'))).toBe(true);
    expect(tabs.some((t) => t.startsWith('Issues'))).toBe(true);
  });

  it('a stored layout tab shows the sheets in plans scope', () => {
    draw('plans', 'layout');
    expect(text()).toContain('E-LTG-001');
    expect(text()).not.toContain('Make the sheets automatically');
  });

  it('plans scope with no plan sheets points to + New sheet and offers no SLD set creation', () => {
    act(() => root.render(<DrawingsView project={{ ...project, drawingSet: { ...project.drawingSet!, sheets: project.drawingSet!.sheets.slice(0, 2) } }} scope="plans" onChange={() => {}} onStatus={() => {}} onOpen={() => {}} />));
    expect(text()).toContain('No plan sheets yet');
    expect(text()).toContain('+ New sheet → Plans');
    expect(text()).not.toContain('Create your drawing sheets');
    expect(text()).not.toContain('Panels per sheet');
  });

  it('names the layout tab "SLD layout" in the schematic scope', () => {
    draw('schematic');
    const tabs = [...host.querySelectorAll('.dw-tabs [role="tab"]')].map((b) => b.textContent);
    expect(tabs.some((t) => t?.startsWith('SLD layout'))).toBe(true);
    expect(tabs).not.toContain('Layout');
  });

  it('exports only the own sheets of the scope: non-plan in schematic scope, plan in plans scope', async () => {
    draw('schematic');
    await act(async () => button('Export set (one PDF)').click());
    expect(vi.mocked(exportDrawingSet).mock.calls[0][5]).toEqual(['s1', 'e1']);
    act(() => button('More exports').click());
    await act(async () => button('DXF per sheet').click());
    expect(vi.mocked(exportSheetsDxf).mock.calls[0][4]).toEqual(['s1', 'e1']);
    act(() => button('More exports').click());
    await act(async () => button('Everything as ZIP').click());
    expect(vi.mocked(exportEverythingZip).mock.calls[0][1].sheets.map((s) => s.number)).toEqual(['E-SLD-001', 'E-ERT-001']);

    vi.clearAllMocks();
    draw('plans');
    await act(async () => button('Export set (one PDF)').click());
    expect(vi.mocked(exportDrawingSet).mock.calls[0][5]).toEqual(['p1', 'p2']);
    act(() => button('More exports').click());
    await act(async () => button('DXF per sheet').click());
    expect(vi.mocked(exportSheetsDxf).mock.calls[0][4]).toEqual(['p1', 'p2']);
    act(() => button('More exports').click());
    await act(async () => button('Everything as ZIP').click());
    expect(vi.mocked(exportEverythingZip).mock.calls[0][1].sheets.map((s) => s.number)).toEqual(['E-LTG-001', 'E-PWR-001']);
  });
});
