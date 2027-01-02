// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Ribbon, { type RibbonActions } from './Ribbon';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Mv = NonNullable<RibbonActions['mvSide']>;
const noop = () => {};
const ADD: Record<Mv['tab'], Mv['add']> = {
  subs: { label: 'Add substation', title: 'Add a substation', menu: [{ label: 'Substation', title: 's', kind: 'substation' }, { label: 'Transformer', title: 't', kind: 'transformer' }, { label: 'RMU', title: 'r', kind: 'rmu' }, { label: 'Loop', title: 'l', kind: 'loop' }] },
  tx: { label: 'Add transformer', title: 'Add a transformer' },
  rmus: { label: 'Add RMU', title: 'Add an RMU' },
  grid: { label: 'Add source', title: 'Add a source', menu: [{ label: 'Grid source', title: 'g', kind: 'grid' }, { label: 'Genset', title: 'g', kind: 'generator' }, { label: 'Loop', title: 'l', kind: 'loop' }] },
  sync: { label: 'Add panel', title: 'Add a cubicle', menu: [{ label: 'Generator panel', title: 'g', kind: 'generator' }, { label: 'Outgoing panel', title: 'o', kind: 'outgoing' }, { label: 'Bus VT panel', title: 'v', kind: 'bus-vt' }, { label: 'Spare', title: 's', kind: 'spare' }] }
};
const mvActions = (over: Partial<Mv> = {}): Mv => ({
  tab: 'subs', add: ADD[over.tab ?? 'subs'], row: undefined, onAdd: vi.fn(), onFillDown: vi.fn(), onEditRow: vi.fn(), onDeleteRow: vi.fn(), onCopy: vi.fn(), onPaste: vi.fn(), ...over
});
const actions = (over: Partial<RibbonActions> = {}): RibbonActions => ({
  view: 'mv-side', onView: noop, tool: 'select', onTool: noop, boardId: 'DB-GF1', selectedFeederId: null, selection: { kind: 'board', id: 'DB-GF1' },
  onAddFeeder: noop, onAddBoard: noop, onBoardProperties: noop, onEditSelected: noop, onDeleteSelected: noop, onExportDss: noop, onSettings: noop,
  onUndo: noop, onRedo: noop, canUndo: false, canRedo: false, onRun: noop, staleCount: 0,
  onNew: noop, onSave: noop, onSaveAs: noop, onAnonymizedSample: noop, onProfile: noop, onChooseFolder: noop, folderLabel: 'Folder: Projects',
  dirty: false, recent: [], onOpenRecent: noop, dbIssues: 0, inboxCount: 0,
  onBom: noop, hasPriceList: false, stage: 'detailed', nextStage: 'ifc', ifcIssued: false, onAdvanceStage: noop, route: 'from-ifc', onRoute: noop, onConceptReport: noop,
  ...over
});

let root: Root;
beforeEach(() => { localStorage.clear(); root = createRoot(document.body.appendChild(document.createElement('div'))); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; vi.restoreAllMocks(); });

/** The MV side tab with these MV actions (none: without them); returns the actions given. */
function show(mv: Partial<Mv> | null = {}, over: Partial<RibbonActions> = {}) {
  const s = mv ? mvActions(mv) : undefined;
  act(() => root.render(<Ribbon tab="mv" onTab={noop} a={actions({ mvSide: s, ...over })} />));
  return s!;
}
const click = (el: Element) => act(() => (el as HTMLElement).click());
const row = () => document.getElementById('ribbon-tools')!;
const onRow = () => [...row().children].filter((c) => c.matches('.ribbon-group[role="group"]')).map((g) => g.getAttribute('aria-label'));
const group = (caption: string) => document.querySelector(`.ribbon-group[role="group"][aria-label="${caption}"]`)!;
const names = (caption: string) => [...group(caption).querySelectorAll('button:not(.ribbon-split-arrow)')].map((b) => b.querySelector('span')!.textContent);
const tool = (name: string) => [...row().querySelectorAll<HTMLButtonElement>('.ribbon-group button:not(.ribbon-split-arrow)')].find((b) => b.querySelector('span')?.textContent === name)!;
const arrow = (name: string) => tool(name).closest('.ribbon-split')!.querySelector<HTMLButtonElement>('.ribbon-split-arrow')!;
const items = () => [...document.querySelectorAll<HTMLButtonElement>('.ribbon-split-menu button')];
const item = (label: string) => items().find((b) => b.textContent === label)!;

describe('the MV side tab', () => {
  it('has four groups: MV side, Rows, Copy and undo, Output', () => {
    show();
    expect(onRow()).toEqual(['MV side', 'Rows', 'Copy and undo', 'Output']);
    expect(names('Output')).toEqual(['Design report', 'Sync schedule', 'Report details']);
    expect(names('MV side')).toEqual(['MV side', 'Tx & Gen sizing', 'Substation area']);
    expect(names('Rows')).toEqual(['Add substation', 'Fill down', 'Edit', 'Delete']);
    expect(names('Copy and undo')).toEqual(['Copy', 'Paste', 'Undo', 'Redo']);
    expect([...group('Rows').querySelectorAll('.ribbon-stack')].map((c) => c.children.length)).toEqual([1, 2]);
    expect([...group('Copy and undo').querySelectorAll('.ribbon-stack')].map((c) => c.children.length)).toEqual([2, 2]);
  });

  it('is greyed off the MV side page, with the page named', () => {
    show(null, { view: 'sizing' });
    for (const n of ['Add', 'Fill down', 'Edit', 'Delete', 'Copy', 'Paste']) { expect(tool(n).disabled, n).toBe(true); expect(tool(n).title, n).toBe('On the MV side page'); }
    expect(tool('Undo').title).toBe('Undo (⌘Z / Ctrl+Z)');
  });

  it('names the Add button for each tab, with its list', () => {
    for (const tab of ['subs', 'tx', 'rmus', 'grid', 'sync'] as const) {
      show({ tab });
      expect(names('Rows')[0], tab).toBe(ADD[tab].label);
      expect(tool(ADD[tab].label).title, tab).toBe(ADD[tab].title);
      expect(!!tool(ADD[tab].label).closest('.ribbon-split'), tab).toBe(!!ADD[tab].menu);
    }
  });

  it('adds: the button, then each item of the list with its kind', () => {
    let s = show({ tab: 'subs' });
    click(tool('Add substation'));
    expect(s.onAdd).toHaveBeenLastCalledWith();
    click(arrow('Add substation'));
    expect(items().map((b) => b.textContent)).toEqual(['Substation', 'Transformer', 'RMU', 'Loop']);
    click(item('RMU'));
    expect(s.onAdd).toHaveBeenLastCalledWith('rmu');
    s = show({ tab: 'grid' });
    click(arrow('Add source'));
    click(item('Genset'));
    expect(s.onAdd).toHaveBeenLastCalledWith('generator');
    s = show({ tab: 'tx' });
    click(tool('Add transformer'));
    expect(s.onAdd).toHaveBeenCalledTimes(1);
  });

  it('greys Edit and Delete without an active row, and says why', () => {
    show();
    for (const n of ['Edit', 'Delete']) { expect(tool(n).disabled, n).toBe(true); expect(tool(n).title, n).toBe('Click a row on the grid first'); }
    expect(tool('Fill down').disabled).toBe(false);
  });

  it('edits and deletes the active row, named in the tip', () => {
    const s = show({ row: 'TX-1 · MDB-1' });
    expect(tool('Edit').title).toBe('Edit TX-1 · MDB-1 (or double-click the row)');
    expect(tool('Delete').title).toBe('Delete TX-1 · MDB-1');
    click(tool('Edit'));
    expect(s.onEditRow).toHaveBeenCalledTimes(1);
    click(tool('Delete'));
    expect(s.onDeleteRow).toHaveBeenCalledTimes(1);
  });

  it('greys Delete with the reason the row gives, and Edit with its own', () => {
    const s = show({ tab: 'rmus', row: 'RMU-1', rowBlock: 'RMU-1 feeds MDB-1: it cannot be deleted' });
    expect(tool('Delete').disabled).toBe(true);
    expect(tool('Delete').title).toBe('RMU-1 feeds MDB-1: it cannot be deleted');
    expect(tool('Edit').disabled).toBe(false);
    click(tool('Delete'));
    expect(s.onDeleteRow).not.toHaveBeenCalled();
    show({ tab: 'grid', row: 'LOOP-1', editBlock: 'Edit this row in its cells' });
    expect(tool('Edit').disabled).toBe(true);
    expect(tool('Edit').title).toBe('Edit this row in its cells');
    expect(tool('Delete').disabled).toBe(false);
  });

  it('fills down, copies and pastes on the grid, and undoes and redoes', () => {
    const onUndo = vi.fn(), onRedo = vi.fn();
    const s = show({}, { canUndo: true, canRedo: true, onUndo, onRedo });
    click(tool('Fill down')); expect(s.onFillDown).toHaveBeenCalledTimes(1);
    click(tool('Copy')); expect(s.onCopy).toHaveBeenCalledTimes(1);
    click(tool('Paste')); expect(s.onPaste).toHaveBeenCalledTimes(1);
    click(tool('Undo')); expect(onUndo).toHaveBeenCalledTimes(1);
    click(tool('Redo')); expect(onRedo).toHaveBeenCalledTimes(1);
  });
});
