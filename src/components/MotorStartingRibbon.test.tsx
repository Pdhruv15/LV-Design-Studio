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
const ms = (over: Partial<NonNullable<RibbonActions['ms']>> = {}): NonNullable<RibbonActions['ms']> =>
  ({ onTab: true, dip: true, onDip: noop, on: 'grid', hasGenerator: true, onStartOn: noop, over: 0, onRun: noop, onSuggest: noop, onReport: noop, ...over });

let root: Root;
beforeEach(() => { localStorage.clear(); root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; setArmedItem(null); });

const showRibbon = (tab: RibbonTab, over?: Partial<RibbonActions>) => act(() => root.render(<Ribbon tab={tab} onTab={noop} a={actions(over)} />));
const tabNames = () => [...document.querySelectorAll('[role="tablist"][aria-label="Ribbon"] > [role="tab"]')].map((t) => t.textContent?.replace(/Now$/, ''));
const toolLabels = () => [...document.querySelectorAll('#ribbon-tools button')].map((b) => b.textContent ?? '').join('|');
const tool = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('#ribbon-tools button')].find((b) => b.textContent?.startsWith(label))!;
const captions = () => [...document.querySelectorAll('#ribbon-tools .ribbon-caption')].map((c) => c.textContent).filter((c) => c !== 'Other tools');

describe('Motor starting study: ribbon', () => {
  it('shows Project, SLD and Motor starting only; the Motor starting tab holds the study reports', () => {
    showRibbon('home', { motorStartingStudy: true });
    expect(tabNames()).toEqual(['Project', 'SLD', 'Motor starting']);
    showRibbon('reports', { motorStartingStudy: true, view: 'study-reports' });
    for (const w of ['Study reports', 'Calc report']) expect(toolLabels(), w).toContain(w);
    expect(toolLabels()).not.toContain('Cable schedule');
    expect(toolLabels()).not.toContain('Voltage drop');
    expect(viewForTab('reports', 'dashboard', true)).toBe('study-reports');
  });
});

describe('Motor starting tab: SLD ribbon groups', () => {
  it('a full project off the tab has none of them; on the tab it has Study layers and Study, in that order, after the others', () => {
    showRibbon('sld', { view: 'design' });
    expect(toolLabels()).not.toContain('Suggest starters');
    showRibbon('sld', { view: 'design', ms: ms() });
    const c = captions();
    expect(c.slice(-2)).toEqual(['Study layers', 'Study']);
    expect(c).not.toContain('Project');
    for (const w of ['Dip layer', 'Start on', 'Motor starting', 'Suggest starters', 'Report']) expect(toolLabels(), w).toContain(w);
    expect(toolLabels()).not.toContain('Turn into full project');
  });

  it('a motor starting study adds the Project group with Turn into full project after them', () => {
    const open = vi.fn();
    showRibbon('sld', { view: 'design', motorStartingStudy: true, ms: ms(), onTurnIntoFull: open });
    expect(captions().slice(-3)).toEqual(['Study layers', 'Study', 'Project']);
    act(() => tool('Turn into full project').click());
    expect(open).toHaveBeenCalledTimes(1);
    for (const w of ['Schedule', 'Enclosure', 'Add load']) expect(toolLabels(), w).not.toContain(w);
  });

  it('the buttons call their handlers; Start on names the source and needs a generator; the layer buttons are off away from the tab', () => {
    const h = { onDip: vi.fn(), onStartOn: vi.fn(), onRun: vi.fn(), onSuggest: vi.fn(), onReport: vi.fn() };
    showRibbon('sld', { view: 'design', ms: ms({ ...h, over: 2, on: 'generator' }) });
    expect(tool('Motor starting').textContent).toContain('2 fail');
    expect(tool('Start on').textContent).toContain('Generator only');
    for (const [label, fn] of [['Dip layer', h.onDip], ['Start on', h.onStartOn], ['Motor starting', h.onRun], ['Suggest starters', h.onSuggest], ['Report', h.onReport]] as const) {
      act(() => tool(label).click());
      expect(fn, label).toHaveBeenCalledTimes(1);
    }
    expect(tool('Dip layer').classList.contains('on')).toBe(true);
    showRibbon('sld', { view: 'design', ms: ms({ hasGenerator: false }) });
    expect(tool('Start on').disabled).toBe(true);
    expect(tool('Start on').textContent).toContain('Grid');
    showRibbon('sld', { view: 'design', ms: ms({ onTab: false }) });
    expect(tool('Dip layer').disabled).toBe(true);
    expect(tool('Start on').disabled).toBe(true);
    expect(tool('Suggest starters').disabled).toBe(false);
  });
});

describe('Motor starting study: equipment strip', () => {
  const cats = () => [...document.querySelectorAll<HTMLButtonElement>('.eq-cat')].map((b) => b.getAttribute('aria-label')!.replace(/ \(\d+\)$/, ''));
  const rows = (c: string) => { act(() => document.querySelector<HTMLButtonElement>(`.eq-cat[aria-label^="${c}"]`)!.click()); return [...document.querySelectorAll('.eq-rname')].map((t) => t.textContent); };

  it('lists the transformer, generator, boards, cable, motor and Other load; no other project lists Other load', () => {
    act(() => root.render(<EquipmentPalette onHint={noop} />));
    expect(rows('Loads')).not.toContain('Other load');
    act(() => root.render(<EquipmentPalette onHint={noop} voltageDrop />));
    expect(rows('Loads')).not.toContain('Other load');
    act(() => root.render(<EquipmentPalette onHint={noop} motorStarting />));
    expect(cats()).toContain('Supply');
    expect(cats()).toContain('Loads');
    expect(rows('Loads')).toEqual(expect.arrayContaining(['Motor / pump', 'Other load']));
    expect(rows('Loads')).not.toContain('Load point');
    expect(rows('Loads')).not.toContain('Solar PV');
    expect(rows('Supply')).toEqual(expect.arrayContaining(['Transformer']));
  });
});
