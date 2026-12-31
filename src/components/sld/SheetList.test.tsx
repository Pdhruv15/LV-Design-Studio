// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SheetList } from './SheetWorkspace';
import { sampleProject } from '../../data/sampleProject';
import { panelScheduleBoards } from '../../docs/panelSchedule';
import { missingSchedules } from '../../model/scheduleSet';
import type { Project } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const villa: Project = {
  ...sampleProject, drawingSet: undefined, cadSketch: undefined, cadPlans: undefined,
  building: { buildings: [{ id: 'V', name: 'Villa', levels: [{ id: 'GF', name: 'Ground floor', kind: 'ground', heightM: 4 }] }], rooms: [] }
};
const withTray: Project = {
  ...villa, cadPlans: [{ building: 'V', level: 'GF', file: 'GF.dwg', units: 4 }],
  cadSketch: [{ file: 'GF.dwg', items: [{ id: 'S1', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [5000, 0]], tray: { widthMm: 300 } }] }]
};

let root: Root;
const onActive = vi.fn(), onChange = vi.fn(), onStatus = vi.fn();
beforeEach(() => { root = createRoot(document.body.appendChild(document.createElement('div'))); vi.clearAllMocks(); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const button = (text: string) => [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
const open = (project: Project, scope: 'schematic' | 'plans' = 'plans') => {
  act(() => root.render(<SheetList project={project} active={null} selectedBoardId={null} scope={scope} onActive={onActive} onChange={onChange} onStatus={onStatus} />));
  act(() => button('+ New sheet')!.click());
};

describe('+ New sheet → headings', () => {
  it('groups the SLD entries as SLD, Riser and Earthing, Split with the SLDs', () => {
    open(villa, 'schematic');
    const items = [...document.querySelectorAll('.st-menu-down > *')].map((e) => (e.classList.contains('st-menu-h') ? `# ${e.textContent}` : e.textContent?.trim() ?? ''));
    const heads = items.filter((t) => t.startsWith('# '));
    expect(heads).toEqual(['# SLD', ...(villa.building?.buildings?.length ? ['# Riser'] : []), '# Earthing']);
    const at = (t: string) => items.findIndex((x) => x.startsWith(t));
    expect(at('Split all panels')).toBeGreaterThan(at('# SLD'));
    expect(at('Split all panels')).toBeLessThan(at('# Earthing'));
  });
});

describe('+ New sheet → Missing load schedules', () => {
  it('adds the substation, every main, sub-main and emergency board and the DBs, and nothing the next time', () => {
    open(villa, 'schematic');
    act(() => button('Missing load schedules')!.click());
    const next = onChange.mock.calls[0][0] as Project, sheets = next.drawingSet!.sheets;
    expect(sheets.filter((s) => s.kind === 'schedule').map((s) => s.boards[0])).toEqual([undefined, ...panelScheduleBoards(villa).map((b) => b.id)]);
    expect(missingSchedules(next, next.drawingSet!)).toEqual({ substation: false, panels: [], dbs: [], boards: [] });
    expect(sheets.filter((s) => s.kind === 'schedule').slice(0, 2)).toMatchObject([{ number: 'E-SCH-001', title: 'Substation load schedule' }, { number: 'E-SCH-002', title: 'Load schedule — MDB-1' }]);
    onChange.mockClear();
    open(next, 'schematic');
    act(() => button('Missing load schedules')!.click());
    expect(onChange).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenLastCalledWith('Every load schedule is already in the set');
  });
});

describe('+ New sheet → Plans', () => {
  it('offers the four layouts in order', () => {
    open(villa);
    const names = [...document.querySelectorAll('.st-menu-down button')].map((b) => b.textContent?.trim()).filter((t) => t?.endsWith('layouts — all levels'));
    expect(names).toEqual(['Lighting layouts — all levels', 'Power layouts — all levels', 'ELV layouts — all levels', 'Containment layouts — all levels']);
  });

  it('adds a containment sheet for a level with a tray drawn, and opens it', () => {
    open(withTray);
    act(() => button('Containment layouts — all levels')!.click());
    const added = (onChange.mock.calls[0][0] as Project).drawingSet!.sheets;
    expect(added.map((s) => [s.number, s.title])).toEqual([['E-CNT-001', 'Ground floor · Containment layout']]);
    expect(onActive).toHaveBeenCalledWith(added[0].id);
    expect(onStatus).toHaveBeenCalledWith('1 containment layout sheet(s) added');
  });

  it('says so when nothing is drawn', () => {
    open(villa);
    act(() => button('Containment layouts — all levels')!.click());
    expect(onChange).not.toHaveBeenCalled();
    expect(onStatus).toHaveBeenCalledWith('Nothing placed for the containment layout yet (Design CAD → Cables and boards)');
  });
});

describe('SheetList scope', () => {
  const sh = (id: string, number: string, title: string, kind: 'system' | 'earthing' | 'plan', extra = {}) => ({ id, number, title, kind, boards: [] as string[], size: 'auto' as const, ...extra });
  const mixed: Project = { ...villa, drawingSet: { prefix: 'E-SLD-', register: true, sheets: [sh('s1', 'E-SLD-001', 'SLD — MDB-1', 'system'), sh('e1', 'E-ERT-001', 'Earthing schematic', 'earthing'), sh('p1', 'E-LTG-001', 'Lighting layout — GF', 'plan', { plan: 'lighting' })] } };
  const noPlans: Project = { ...mixed, drawingSet: { ...mixed.drawingSet!, sheets: mixed.drawingSet!.sheets.slice(0, 2) } };
  const render = (project: Project, scope: 'schematic' | 'plans', onOpenCad = vi.fn()) => {
    act(() => root.render(<SheetList project={project} active={null} selectedBoardId={null} scope={scope} onOpenCad={onOpenCad} onActive={onActive} onChange={onChange} onStatus={onStatus} />));
    return onOpenCad;
  };
  const text = () => document.body.textContent ?? '';

  it('schematic scope hides the plan sheets and the Plans group, and counts the rest', () => {
    render(mixed, 'schematic');
    expect(text()).toContain('2 schematic sheets');
    expect(text()).toContain('E-SLD-001');
    expect(text()).toContain('E-ERT-001');
    expect(text()).not.toContain('E-LTG-001');
    expect(document.querySelector('section[aria-label="Plans"]')).toBeNull();
  });

  it('shows the plan-sheets line at the foot, its link opens Design CAD; none without plan sheets', () => {
    const onOpenCad = render(mixed, 'schematic');
    expect(text()).toContain('1 plan sheet —');
    act(() => button('open in Design CAD → Sheets')!.click());
    expect(onOpenCad).toHaveBeenCalledTimes(1);
    render(noPlans, 'schematic');
    expect(text()).not.toContain('plan sheet');
  });

  it('the + New sheet menu has no Plans in schematic scope, and only Plans in plans scope', () => {
    render(mixed, 'schematic');
    act(() => button('+ New sheet')!.click());
    const heads = () => [...document.querySelectorAll('.st-menu-h')].map((e) => e.textContent);
    expect(heads()).not.toContain('Plans');
    expect(document.body.textContent).not.toContain('Lighting layouts');
    render(mixed, 'plans');
    expect(heads()).toEqual(['Plans']);
    expect(document.body.textContent).not.toContain('Riser diagram');
    expect(document.body.textContent).toContain('Lighting layouts — all levels');
  });

  it('plans scope lists the plan sheets only, counts them, and links the SLD sheets to SLD → Sheets', () => {
    const onOpenSld = vi.fn();
    act(() => root.render(<SheetList project={mixed} active={null} selectedBoardId={null} scope="plans" onOpenSld={onOpenSld} onActive={onActive} onChange={onChange} onStatus={onStatus} />));
    expect(text()).toContain('1 plan sheets');
    expect(text()).toContain('E-LTG-001');
    expect(text()).not.toContain('E-SLD-001');
    expect(text()).not.toContain('E-ERT-001');
    expect(text()).toContain('2 SLD sheets —');
    act(() => button('open in SLD → Sheets')!.click());
    expect(onOpenSld).toHaveBeenCalledTimes(1);
    act(() => root.render(<SheetList project={{ ...mixed, drawingSet: { ...mixed.drawingSet!, sheets: [mixed.drawingSet!.sheets[2]] } }} active={null} selectedBoardId={null} scope="plans" onActive={onActive} onChange={onChange} onStatus={onStatus} />));
    expect(text()).not.toContain('SLD sheet');
  });
});
