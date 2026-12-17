// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Ribbon, { viewForTab, type RibbonActions, type RibbonTab } from './Ribbon';
import EquipmentPalette from './EquipmentPalette';
import ProjectSettings from './ProjectSettings';
import { applyStartLevel } from '../model/startLevel';
import { canTurnIntoFull, isShortCircuit, scViewOk, SC_VIEWS, turnIntoFull, voltageLevelsV } from '../model/shortCircuitMode';
import { newProject, type Board, type Project } from '../types';
import { sampleProject } from '../data/sampleProject';
import { setArmedItem } from '../diagram/dragItem';
import type { MainView } from '../views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const noop = () => {};
const actions = (over: Partial<RibbonActions> = {}): RibbonActions => ({
  view: 'dashboard', onView: noop, tool: 'select', onTool: noop, boardId: 'MDB-1', selectedFeederId: null, selection: { kind: 'board', id: 'MDB-1' },
  onAddFeeder: noop, onAddBoard: noop, onBoardProperties: noop, onEditSelected: noop, onDeleteSelected: noop, onExportDss: noop, onSettings: noop,
  onUndo: noop, onRedo: noop, canUndo: false, canRedo: false, onRun: noop, staleCount: 0,
  onNew: noop, onSave: noop, onSaveAs: noop, onAnonymizedSample: noop, onProfile: noop, onChooseFolder: noop, folderLabel: 'Folder: Projects',
  dirty: false, recent: [], onOpenRecent: noop, dbIssues: 0, inboxCount: 0,
  onBom: noop, hasPriceList: false, stage: 'detailed', nextStage: 'ifc', ifcIssued: false, onAdvanceStage: noop, route: 'from-ifc', onRoute: noop, onConceptReport: noop,
  ...over
});

let root: Root;
beforeEach(() => { localStorage.clear(); root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; setArmedItem(null); });

const showRibbon = (tab: RibbonTab, over?: Partial<RibbonActions>) => act(() => root.render(<Ribbon tab={tab} onTab={noop} a={actions(over)} />));
const tabNames = () => [...document.querySelectorAll('[role="tablist"][aria-label="Ribbon"] > [role="tab"]')].map((t) => t.textContent?.replace(/Now$/, ''));
const toolLabels = () => [...document.querySelectorAll('#ribbon-tools button')].map((b) => b.textContent ?? '').join('|');
const sc = (p: Project): Project => ({ ...p, purpose: 'shortCircuit' });
const FULL = ['Project', 'Load schedule', 'SLD', 'MV side', 'Design CAD', 'Sheets', 'Specification', 'Stages', 'Documents', 'BOM / Cost', 'Standards'];

describe('Short circuit study: ribbon', () => {
  it('a full project shows every tab, a short circuit study only Project, SLD and Short circuit', () => {
    showRibbon('home');
    expect(tabNames()).toEqual(FULL);
    showRibbon('home', { shortCircuit: true });
    expect(tabNames()).toEqual(['Project', 'SLD', 'Short circuit']);
  });

  it('the Short circuit tab holds the study reports and the report, and opens on the study reports', () => {
    showRibbon('reports', { shortCircuit: true, view: 'study-reports' });
    expect(toolLabels()).toContain('Study reports');
    expect(toolLabels()).toContain('Calc report');
    expect(toolLabels()).not.toContain('Cable schedule');
    expect(viewForTab('reports', 'dashboard', true)).toBe('study-reports');
    expect(viewForTab('reports', 'report', true)).toBe('report');
    expect(viewForTab('reports', 'dashboard')).toBe('cable-schedule');
  });

  it('the SLD tab loses the tools that open hidden pages, and keeps the fault point tool', () => {
    showRibbon('sld', { view: 'design' });
    for (const w of ['Schedule', 'Enclosure', 'Add load', 'Fault point']) expect(toolLabels(), w).toContain(w);
    showRibbon('sld', { view: 'design', shortCircuit: true });
    for (const w of ['Schedule', 'Enclosure', 'Add load']) expect(toolLabels(), w).not.toContain(w);
    expect(toolLabels()).toContain('Fault point');
  });

  it('a hidden page is never the one shown', () => {
    for (const v of SC_VIEWS) expect(scViewOk(v)).toBe(true);
    for (const v of ['load-schedule', 'cad', 'sheets', 'specification', 'boq', 'cable-schedule', 'database', 'revisions', 'building'] as MainView[]) expect(scViewOk(v), v).toBe(false);
  });
});

describe('Short circuit study: equipment strip', () => {
  const cats = () => [...document.querySelectorAll<HTMLButtonElement>('.eq-cat')].map((b) => b.getAttribute('aria-label')!.replace(/ \(\d+\)$/, ''));
  it('a full project keeps every category; a study lists the supply, board, cable and motor items only', () => {
    act(() => root.render(<EquipmentPalette onHint={noop} />));
    const full = cats();
    expect(full).toEqual(expect.arrayContaining(['Protection', 'Metering', 'Starters', 'Loads', 'Presets']));
    act(() => root.render(<EquipmentPalette onHint={noop} shortCircuit />));
    const names = cats();
    expect(names).toEqual(['Supply', 'Boards', 'Cable', 'Loads']);
    const rows = (c: string) => { act(() => document.querySelector<HTMLButtonElement>(`.eq-cat[aria-label^="${c}"]`)!.click()); return [...document.querySelectorAll('.eq-rname')].map((t) => t.textContent); };
    expect(rows('Supply')).toEqual(['Transformer', 'Generator + ATS']);
    expect(rows('Boards')).toEqual(['MDB', 'SMDB']);
    expect(rows('Loads')).toEqual(['Motor / pump', 'Solar PV', 'Battery (BESS)']);
  });
});

describe('Short circuit study: SLD ribbon Project group', () => {
  it('has one Turn into full project button, only in a study, that opens the dialog', () => {
    showRibbon('sld', { view: 'design' });
    expect(toolLabels()).not.toContain('Turn into full project');
    const open = vi.fn();
    showRibbon('sld', { view: 'design', shortCircuit: true, onTurnIntoFull: open });
    const b = [...document.querySelectorAll('#ribbon-tools button')].filter((x) => x.textContent === 'Turn into full project');
    expect(b).toHaveLength(1);
    expect([...document.querySelectorAll('#ribbon-tools .ribbon-caption')].map((c) => c.textContent)).toContain('Project');
    act(() => (b[0] as HTMLButtonElement).click());
    expect(open).toHaveBeenCalledTimes(1);
  });
});

describe('Short circuit study: Turn into a full project', () => {
  const study = () => applyStartLevel(newProject('SC'), { level: 'shortCircuit' });
  const button = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Turn into a full project');

  it('clears the purpose and keeps everything drawn', () => {
    const p = study(), full = turnIntoFull(p);
    expect(isShortCircuit(p)).toBe(true);
    expect(isShortCircuit(full)).toBe(false);
    expect('purpose' in full).toBe(false);
    expect(full.boards).toEqual(p.boards);
    expect(full.gridSources).toEqual(p.gridSources);
    expect(full.rmus).toEqual(p.rmus);
  });

  it('is allowed for one voltage level and for several (an in-line transformer too)', () => {
    const p = study();
    expect(voltageLevelsV(p)).toEqual([p.voltageV]);
    expect(canTurnIntoFull(p)).toBe(true);
    const two = { ...p, boards: [...p.boards, { ...p.boards[0], id: 'MCC-1', name: 'MCC-1', voltageV: 690 } as Board] };
    expect(voltageLevelsV(two)).toEqual([p.voltageV, 690]);
    expect(canTurnIntoFull(two)).toBe(true);
  });

  it('the settings button saves the project without its purpose', () => {
    const onSave = vi.fn();
    act(() => root.render(<ProjectSettings project={study()} onSave={onSave} onClose={noop} />));
    act(() => button()!.click());
    expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Stay a short circuit study')).toBe(true); // the preview first
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Turn into full project')!.click(); });
    expect(button()).toBeUndefined();
    act(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save settings')!.click(); });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].purpose).toBeUndefined();
    expect(onSave.mock.calls[0][0].boards).toHaveLength(1);
  });

  it('the settings button stays on when there are several voltage levels', () => {
    const p = study();
    const two = { ...p, boards: [...p.boards, { ...p.boards[0], id: 'MCC-1', name: 'MCC-1', voltageV: 690 } as Board] };
    act(() => root.render(<ProjectSettings project={two} onSave={noop} onClose={noop} />));
    expect(button()!.disabled).toBe(false);
    expect(document.body.textContent).not.toContain('more than one voltage level');
  });

  it('a full project has no such button', () => {
    act(() => root.render(<ProjectSettings project={sampleProject} onSave={noop} onClose={noop} />));
    expect(button()).toBeUndefined();
    expect(document.body.textContent).not.toContain('Turned into a full project');
    expect(isShortCircuit(sc(sampleProject))).toBe(true);
    expect(isShortCircuit(sampleProject)).toBe(false);
  });
});
