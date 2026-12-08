// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Ribbon, { viewForTab, type RibbonActions, type RibbonTab } from './Ribbon';
import EquipmentPalette from './EquipmentPalette';
import { setArmedItem } from '../diagram/dragItem';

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
const vd = (over: Partial<NonNullable<RibbonActions['vd']>> = {}): NonNullable<RibbonActions['vd']> =>
  ({ onTab: true, du: true, onDu: noop, worst: true, onWorst: noop, over: 0, onRun: noop, onSuggest: noop, onReport: noop, ...over });

let root: Root;
beforeEach(() => { localStorage.clear(); root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; setArmedItem(null); });

const showRibbon = (tab: RibbonTab, over?: Partial<RibbonActions>) => act(() => root.render(<Ribbon tab={tab} onTab={noop} a={actions(over)} />));
const tabNames = () => [...document.querySelectorAll('[role="tablist"][aria-label="Ribbon"] > [role="tab"]')].map((t) => t.textContent?.replace(/Now$/, ''));
const toolLabels = () => [...document.querySelectorAll('#ribbon-tools button')].map((b) => b.textContent ?? '').join('|');
const tool = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#ribbon-tools button')].find((b) => b.textContent?.startsWith(label))!;
const captions = () => [...document.querySelectorAll('#ribbon-tools .ribbon-caption')].map((c) => c.textContent).filter((c) => c !== 'Other tools');

describe('Voltage drop study: ribbon', () => {
  it('shows Project, SLD and Voltage drop only; the Voltage drop tab holds the study page, the study reports and the report', () => {
    showRibbon('home', { voltageDropStudy: true });
    expect(tabNames()).toEqual(['Project', 'SLD', 'Voltage drop']);
    showRibbon('reports', { voltageDropStudy: true, view: 'voltage-drop' });
    for (const w of ['Voltage drop', 'Study reports', 'Calc report']) expect(toolLabels(), w).toContain(w);
    expect(toolLabels()).not.toContain('Cable schedule');
    expect(viewForTab('reports', 'dashboard', 'voltageDrop')).toBe('voltage-drop');
    expect(viewForTab('reports', 'report', 'voltageDrop')).toBe('report');
    expect(viewForTab('reports', 'dashboard', true)).toBe('study-reports'); // a short circuit study is as before
  });

  it('a short circuit study keeps its own tab name and no voltage drop groups', () => {
    showRibbon('home', { shortCircuit: true });
    expect(tabNames()).toEqual(['Project', 'SLD', 'Short circuit']);
    showRibbon('sld', { view: 'design', shortCircuit: true, onTurnIntoFull: noop });
    expect(captions()).toContain('Project');
    expect(captions()).not.toContain('Study');
    expect(toolLabels()).not.toContain('Suggest cable sizes');
  });
});

describe('Voltage drop tab: SLD ribbon groups', () => {
  it('a full project off the tab has none of them; on the tab it has Study layers and Study, in that order, after the others', () => {
    showRibbon('sld', { view: 'design' });
    expect(toolLabels()).not.toContain('Suggest cable sizes');
    showRibbon('sld', { view: 'design', vd: vd() });
    const c = captions();
    expect(c.slice(-2)).toEqual(['Study layers', 'Study']);
    expect(c).not.toContain('Project');
    for (const w of ['ΔU layer', 'Worst final circuit', 'Voltage drop', 'Suggest cable sizes', 'Report']) expect(toolLabels(), w).toContain(w);
    expect(toolLabels()).not.toContain('Turn into full project');
  });

  it('a voltage drop study adds the Project group with Turn into full project after them', () => {
    const open = vi.fn();
    showRibbon('sld', { view: 'design', voltageDropStudy: true, vd: vd(), onTurnIntoFull: open });
    expect(captions().slice(-3)).toEqual(['Study layers', 'Study', 'Project']);
    act(() => tool('Turn into full project').click());
    expect(open).toHaveBeenCalledTimes(1);
    for (const w of ['Schedule', 'Enclosure', 'Add load']) expect(toolLabels(), w).not.toContain(w);
  });

  it('the buttons call their handlers; the layer buttons show their state and are off away from the tab', () => {
    const h = { onDu: vi.fn(), onWorst: vi.fn(), onRun: vi.fn(), onSuggest: vi.fn(), onReport: vi.fn() };
    showRibbon('sld', { view: 'design', vd: vd({ ...h, du: true, worst: false, over: 3 }) });
    expect(tool('Voltage drop').textContent).toContain('3 over');
    for (const [label, fn] of [['ΔU layer', h.onDu], ['Worst final circuit', h.onWorst], ['Voltage drop', h.onRun], ['Suggest cable sizes', h.onSuggest], ['Report', h.onReport]] as const) {
      act(() => tool(label).click());
      expect(fn, label).toHaveBeenCalledTimes(1);
    }
    expect(tool('ΔU layer').classList.contains('on')).toBe(true);
    expect(tool('Worst final circuit').classList.contains('on')).toBe(false);
    showRibbon('sld', { view: 'design', vd: vd({ onTab: false, ...h }) });
    expect(tool('ΔU layer').disabled).toBe(true);
    expect(tool('Worst final circuit').disabled).toBe(true);
    expect(tool('Suggest cable sizes').disabled).toBe(false);
  });
});

describe('Voltage drop study: equipment strip', () => {
  const cats = () => [...document.querySelectorAll<HTMLButtonElement>('.eq-cat')].map((b) => b.getAttribute('aria-label')!.replace(/ \(\d+\)$/, ''));
  const rows = (c: string) => { act(() => document.querySelector<HTMLButtonElement>(`.eq-cat[aria-label^="${c}"]`)!.click()); return [...document.querySelectorAll('.eq-rname')].map((t) => t.textContent); };

  it('lists the transformer, boards, cable and load point; a full project does not list the load point', () => {
    act(() => root.render(<EquipmentPalette onHint={noop} />));
    expect(cats()).toContain('Loads');
    expect(rows('Loads')).not.toContain('Load point');
    act(() => root.render(<EquipmentPalette onHint={noop} voltageDrop />));
    expect(cats()).toEqual(['Supply', 'Boards', 'Cable', 'Loads']);
    expect(rows('Supply')).toEqual(['Transformer']);
    expect(rows('Boards')).toEqual(['MDB', 'SMDB', 'DB']);
    expect(rows('Loads')).toEqual(expect.arrayContaining(['Load point', 'Solar PV']));
    expect(rows('Loads')).not.toContain('Motor / pump');
  });
});
