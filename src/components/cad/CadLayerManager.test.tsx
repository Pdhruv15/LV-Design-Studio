// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LayerPalette, layerRows, type LayerRow } from './CadLayerManager';
import type { CadView } from '../../engines/cad/cadEngine';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const view = { file: 'GF.dwg', info: { layers: [{ name: 'A-WALL', count: 120 }, { name: 'A-DOOR', count: 8 }] } } as unknown as CadView;
const q = (sel: string) => document.querySelector(sel) as HTMLElement;
const btn = (label: string) => q(`[aria-label="${label}"]`) as HTMLButtonElement;
const status = () => q('[aria-label="Layer palette"] [role="status"]').textContent;
const name = (n: string) => [...document.querySelectorAll<HTMLElement>('.cad-lp-name')].find((td) => td.textContent === n)!;
const names = () => [...document.querySelectorAll('.cad-lp-name')].map((td) => td.textContent);
const type = (el: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); });
const click = (el: HTMLElement, init: MouseEventInit = {}) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init })); });
const key = (el: HTMLElement, k: string) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

function render(rows: LayerRow[], over: Partial<Parameters<typeof LayerPalette>[0]> = {}) {
  const props = {
    file: 'GF.dwg', rows, current: 'LV-SKETCH', states: [], isolated: false,
    onApply: vi.fn(), onNew: vi.fn(() => 'Layer1'), onRename: vi.fn((): string | undefined => undefined), onDelete: vi.fn(), onCurrent: vi.fn(),
    onIsolate: vi.fn(), onUnisolate: vi.fn(), onSaveState: vi.fn(), onRestoreState: vi.fn(), onDeleteState: vi.fn(), onClose: vi.fn(), ...over
  };
  act(() => root.render(<LayerPalette {...props} />));
  return props;
}
const rowsOf = (styles = {}, added: string[] = []) => layerRows({ view, layersOn: Uint8Array.from([1, 0]), sketch: [{ id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[0, 0], [1, 0]] }], styles, added });

describe('Layer palette', () => {
  it('one table: drawn layers, then the architect\'s, with their state; the help is in the column tooltips', () => {
    render(rowsOf({ 'LV-ANNO': { noPrint: true, freeze: true } }));
    expect(names()).toEqual(['LV-SKETCH', 'LV-ANNO', 'LV-HATCH', 'A-WALL', 'A-DOOR']);
    expect([...document.querySelectorAll('.cad-lp-grp')].map((g) => g.textContent)).toEqual(['Drawn in the app', 'Architect\'s drawing']);
    expect([btn('LV-SKETCH prints').getAttribute('aria-pressed'), btn('LV-ANNO prints').getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(btn('LV-ANNO frozen').getAttribute('aria-pressed')).toBe('true');
    expect(btn('A-DOOR on').getAttribute('aria-pressed')).toBe('false');
    expect(btn('A-WALL prints').getAttribute('aria-pressed')).toBe('true');
    expect(q('th[title^="Untick Print to keep a layer on screen but off the plan sheets."]').textContent).toBe('Pr');
    expect(q('[aria-label="LV-SKETCH is current"]')).not.toBeNull();
    expect(status()).toBe('Current layer: LV-SKETCH · 5 layers');
  });

  it('a toggle on a selected row goes to every row selected (shift and ctrl/cmd add rows)', () => {
    const p = render(rowsOf());
    click(name('LV-ANNO'));
    click(name('A-WALL'), { shiftKey: true });
    expect(status()).toContain('3 selected');
    act(() => { btn('LV-HATCH locked').click(); });
    expect(p.onApply).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'LV-ANNO' }), expect.objectContaining({ name: 'LV-HATCH' }), expect.objectContaining({ name: 'A-WALL' })], { lock: true });
    click(name('LV-SKETCH'), { metaKey: true });
    act(() => { btn('LV-ANNO frozen').click(); }); // the current layer is left out of a freeze
    expect(vi.mocked(p.onApply).mock.calls[1][0].map((r: LayerRow) => r.name)).toEqual(['LV-ANNO', 'LV-HATCH', 'A-WALL']);
    expect(status()).toContain('LV-SKETCH is the current layer; it cannot be frozen.');
    // A row not selected: the change is its own, and it becomes the selection.
    act(() => { btn('A-DOOR on').click(); });
    expect(p.onApply).toHaveBeenLastCalledWith([expect.objectContaining({ name: 'A-DOOR' })], { on: true });
    expect(status()).toBe('Current layer: LV-SKETCH · 5 layers');
  });

  it('renames by double-click or F2, not the app\'s or the architect\'s layers; deletes only an empty layer not current', () => {
    const p = render(rowsOf({}, ['E-LIGHT']));
    act(() => { name('LV-ANNO').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(status()).toContain('LV-ANNO is one of the app\'s own layers; it keeps its name.');
    click(name('A-WALL'));
    key(name('A-WALL'), 'F2');
    expect(status()).toContain('The architect\'s layers keep their names.');
    click(name('E-LIGHT'));
    key(name('E-LIGHT'), 'F2');
    const input = q('[aria-label="Layer name"]') as HTMLInputElement;
    type(input, 'E-LIGHT-SW');
    key(input, 'Enter');
    expect(p.onRename).toHaveBeenCalledWith('E-LIGHT', 'E-LIGHT-SW');
    expect(document.querySelector('[aria-label="Layer name"]')).toBeNull();
    // Delete: an app layer says why not; an empty layer goes.
    click(name('LV-SKETCH'));
    act(() => { btn('Delete layer').click(); });
    expect(status()).toContain('LV-SKETCH is one of the app\'s own layers.');
    expect(p.onDelete).not.toHaveBeenCalled();
    click(name('E-LIGHT'));
    key(name('E-LIGHT'), 'Delete');
    expect(p.onDelete).toHaveBeenCalledWith([expect.objectContaining({ name: 'E-LIGHT' })]);
  });

  it('a rename refused keeps the edit open and says why', () => {
    render(rowsOf({}, ['E-LIGHT']), { onRename: vi.fn(() => 'There is already a layer A-WALL.') });
    act(() => { name('E-LIGHT').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    const input = q('[aria-label="Layer name"]') as HTMLInputElement;
    type(input, 'A-WALL');
    key(input, 'Enter');
    expect(status()).toContain('There is already a layer A-WALL.');
    key(q('[aria-label="Layer name"]'), 'Escape');
    expect(names()).toContain('E-LIGHT');
  });

  it('filters by the tree and a typed pattern; New layer starts its rename; set current', () => {
    const p = render(rowsOf({}, ['E-LIGHT']));
    const filter = q('[aria-label="Filter layers"]') as HTMLInputElement;
    type(filter, 'A-*');
    expect(names()).toEqual(['A-WALL', 'A-DOOR']);
    expect(status()).toBe('Current layer: LV-SKETCH · 6 layers · 2 shown by filter');
    type(filter, '');
    act(() => { [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Layer filters"] button')].find((b) => b.textContent?.startsWith('In use'))!.click(); });
    expect(names()).toEqual(['LV-SKETCH', 'A-WALL', 'A-DOOR']);
    act(() => { [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Layer filters"] button')].find((b) => b.textContent?.startsWith('All'))!.click(); });
    act(() => { name('E-LIGHT').previousElementSibling!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(p.onCurrent).toHaveBeenCalledWith('E-LIGHT');
    click(name('A-WALL'));
    act(() => { btn('Set current').click(); });
    expect(status()).toContain('A-WALL is the architect\'s: new objects go on the app\'s drawn layers.');
    act(() => { btn('New layer').click(); });
    expect(p.onNew).toHaveBeenCalled();
  });

  it('layer states manager dialog: restore with mask, save new state, update and rename', () => {
    const onUpdateState = vi.fn(), onRenameState = vi.fn();
    const p = render(rowsOf(), { states: [{ name: 'Lighting check', description: 'Check', layers: {} }], onUpdateState, onRenameState });
    const openBtn = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Layer states'))!;
    act(() => { openBtn.click(); });
    const dlg = document.querySelector('[aria-label="Layer states manager"]') as HTMLElement;
    expect(dlg).not.toBeNull();
    // Click Update
    act(() => { [...dlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Update')!.click(); });
    expect(onUpdateState).toHaveBeenCalledWith('Lighting check');
    // Click New… and save a new state
    act(() => { [...dlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'New…')!.click(); });
    type(q('[aria-label="Layer state name"]') as HTMLInputElement, 'Tray only');
    act(() => { [...dlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Save')!.click(); });
    expect(p.onSaveState).toHaveBeenCalledWith('Tray only', undefined);
    // Click Restore
    act(() => { [...dlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Restore')!.click(); });
    expect(p.onRestoreState).toHaveBeenCalledWith('Lighting check', expect.objectContaining({ on: true, color: true }));
  });

  it('supports invert filter, transparency/linetype/lineweight/settings dialogs, and layout VP overrides', () => {
    const setOverride = vi.fn(), resetOverrides = vi.fn(), onLayerSettings = vi.fn();
    const p = render(rowsOf({ 'LV-SKETCH': { transparency: 30, description: 'Main sketch', newVpFreeze: true } }), {
      onLayerSettings,
      viewport: {
        name: 'Viewport 1',
        scaleLabel: '1:100',
        frozen: (l) => l === 'LV-ANNO',
        toggle: vi.fn(),
        overrideOf: (l) => (l === 'A-WALL' ? { color: 'idx:8', transparency: 60 } : {}),
        setOverride,
        resetOverrides,
        overrideCount: 2
      }
    });
    // Invert filter toggles the filtered set
    const filter = q('[aria-label="Filter layers"]') as HTMLInputElement;
    type(filter, 'A-*');
    expect(names()).toEqual(['A-WALL', 'A-DOOR']);
    act(() => { (q('[aria-label="Invert filter"]') as HTMLInputElement).click(); });
    expect(names()).toEqual(['LV-SKETCH', 'LV-ANNO', 'LV-HATCH']);
    act(() => { (q('[aria-label="Invert filter"]') as HTMLInputElement).click(); });
    type(filter, '');

    // Tinted VP override cells & Reset VP overrides button
    expect(document.querySelectorAll('td.vp-ov').length).toBeGreaterThanOrEqual(3);
    const resetBtn = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Reset VP overrides'))!;
    act(() => { resetBtn.click(); });
    expect(resetOverrides).toHaveBeenCalled();

    // Transparency dialog opens as a movable pop-up and applies VP transparency
    act(() => { btn('A-WALL VP transparency').click(); });
    const tDlg = document.querySelector('[aria-label="VP transparency"]') as HTMLElement;
    expect(tDlg).not.toBeNull();
    act(() => { [...tDlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '40%')!.click(); });
    act(() => { [...tDlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'OK')!.click(); });
    expect(setOverride).toHaveBeenCalledWith(['A-WALL'], { transparency: 40 });

    // Layer settings dialog opens and saves
    act(() => { btn('Layer settings').click(); });
    const sDlg = document.querySelector('[role="dialog"][aria-label="Layer settings"]') as HTMLElement;
    expect(sDlg).not.toBeNull();
    act(() => { [...sDlg.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'OK')!.click(); });
    expect(onLayerSettings).toHaveBeenCalled();
    expect(p.onApply).not.toHaveBeenCalled();
  });

  it('shows detach, dock and resize grip controls when callbacks are provided', () => {
    const onDetach = vi.fn(), onResizeStart = vi.fn();
    render(rowsOf(), { onDetach, onResizeStart });
    act(() => { btn('Open layers in a window').click(); });
    expect(onDetach).toHaveBeenCalledTimes(1);
    const grip = q('[aria-label="Layer palette width"]');
    expect(grip.className).toContain('cad-dock-grip');
    const onDock = vi.fn();
    render(rowsOf(), { onDock });
    act(() => { btn('Dock the layer palette').click(); });
    expect(onDock).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[aria-label="Layer palette width"]')).toBeNull();
  });
});
