// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PropertiesPalette } from './CadProperties';
import type { CadBlockDef } from '../../model/cadBlocks';
import type { SketchItem } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

const q = (sel: string) => document.querySelector(sel) as HTMLElement;
const el = (label: string) => q(`[aria-label="${label}"]`);
const status = () => q('[aria-label="Properties palette"] [role="status"]').textContent;
const rowText = () => [...document.querySelectorAll('.cad-pp-row')].map((r) => `${r.querySelector('.k')!.textContent}=${(r.querySelector('select') as HTMLSelectElement | null)?.selectedOptions[0]?.textContent ?? r.querySelector('.v')!.textContent}`);
const type = (input: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
const select = (sel: HTMLSelectElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(sel, v); sel.dispatchEvent(new Event('change', { bubbles: true })); });
const key = (t: HTMLElement, k: string, shiftKey = false) => act(() => { t.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true })); });

const a: SketchItem = { id: 'S1', kind: 'line', layer: 'LV-SKETCH', pts: [[4000, 1000], [7000, 1000]], lt: 'dashed' };
const b: SketchItem = { id: 'S2', kind: 'line', layer: 'LV-SKETCH', pts: [[4000, 2000], [7000, 2000]] };
const t: SketchItem = { id: 'X1', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'DB-1', h: 250, rot: 0 };

function render(items: SketchItem[], over: Partial<Parameters<typeof PropertiesPalette>[0]> = {}) {
  const props = {
    items, devices: 0, layers: ['LV-SKETCH', 'LV-ANNO', 'LV-HATCH'], styles: { 'LV-ANNO': { noPrint: true } },
    current: 'LV-SKETCH', textMm: 2.5, k: 0.001,
    onItems: vi.fn(), onCurrent: vi.fn(), onTextMm: vi.fn(), onClose: vi.fn(), ...over
  };
  act(() => root.render(<PropertiesPalette {...props} />));
  return props;
}

describe('Properties palette', () => {
  it('nothing picked: header tools and defaults for new objects', () => {
    const onQuickSelect = vi.fn(), onSelectObjects = vi.fn();
    const p = render([], { onQuickSelect, onSelectObjects });
    expect(rowText()).toEqual([
      'Layer=LV-SKETCH', 'Colour=ByLayer', 'Linetype=ByLayer', 'Linetype scale=1.00',
      'Lineweight=ByLayer', 'Transparency=ByLayer', 'Plot=Yes (layer)', 'Text height=2.5 mm'
    ]);
    act(() => { (el('Quick select') as HTMLButtonElement).click(); });
    act(() => { (el('Select objects') as HTMLButtonElement).click(); });
    expect(onQuickSelect).toHaveBeenCalledTimes(1);
    expect(onSelectObjects).toHaveBeenCalledTimes(1);

    select(el('Current layer') as HTMLSelectElement, 'LV-ANNO');
    expect(p.onCurrent).toHaveBeenCalledWith('LV-ANNO');
    act(() => { (el('Text height') as HTMLButtonElement).click(); });
    type(el('Text height') as HTMLInputElement, '3,5');
    key(el('Text height'), 'Enter');
    expect(p.onTextMm).toHaveBeenCalledWith(3.5);
  });

  it('two lines: shared values, varies, transparency, linetype scale and geometry in metres and degrees', () => {
    const p = render([a, b]);
    expect(rowText()).toEqual([
      'Layer=LV-SKETCH', 'Colour=ByLayer', 'Linetype=varies', 'Linetype scale=1.00',
      'Lineweight=ByLayer', 'Transparency=ByLayer', 'Plot=Yes (layer)',
      'Start X=4.00', 'Start Y=varies', 'End X=7.00', 'End Y=varies',
      'Delta X=3.00 m', 'Delta Y=0.00 m', 'Length=3.00 m', 'Angle=0.0°'
    ]);
    expect(q('.cad-pp-vr').textContent).toBe('varies');
    expect([...document.querySelectorAll('.cad-pp-sec')].map((s) => s.textContent)).toEqual(['▾ General', '▾ Geometry']);

    select(el('Object transparency') as HTMLSelectElement, '40');
    expect(p.onItems).toHaveBeenCalledTimes(1);
    expect(vi.mocked(p.onItems).mock.calls[0][0].map((it: SketchItem) => it.transparency)).toEqual([40, 40]);

    act(() => { (el('Object linetype scale') as HTMLButtonElement).click(); });
    type(el('Object linetype scale') as HTMLInputElement, '1.5');
    key(el('Object linetype scale'), 'Enter');
    expect(vi.mocked(p.onItems).mock.calls[1][0].map((it: SketchItem) => it.ltScale)).toEqual([1.5, 1.5]);
  });

  it('click a value: Enter applies to all, Esc puts it back, Tab goes to the next row', () => {
    const p = render([a, b]);
    act(() => { (el('End X') as HTMLButtonElement).click(); });
    const input = el('End X') as HTMLInputElement;
    expect(input.value).toBe('7.00');
    type(input, '7.5');
    key(input, 'Enter');
    expect(p.onItems).toHaveBeenCalledTimes(1);
    expect(vi.mocked(p.onItems).mock.calls[0][0].map((it: SketchItem) => it.pts[1])).toEqual([[7500, 1000], [7500, 2000]]);
    expect(vi.mocked(p.onItems).mock.calls[0][1]).toBe('2 objects: end x 7.50');
    act(() => { (el('Start X') as HTMLButtonElement).click(); });
    type(el('Start X') as HTMLInputElement, '99');
    key(el('Start X'), 'Escape');
    expect(p.onItems).toHaveBeenCalledTimes(1);
    expect((el('Start X') as HTMLButtonElement).tagName).toBe('BUTTON');
    act(() => { (el('Start X') as HTMLButtonElement).click(); });
    key(el('Start X'), 'Tab');
    expect(document.activeElement).toBe(el('Start Y'));
    expect((el('Start Y') as HTMLInputElement).value).toBe('');
    type(el('Start Y') as HTMLInputElement, 'x');
    key(el('Start Y'), 'Enter');
    expect(status()).toContain('Start Y: type a number.');
  });

  it('the kind drop-down limits the palette to one kind; text has its own section; folding', () => {
    const p = render([a, b, t]);
    expect([...document.querySelectorAll('[aria-label="Objects shown"] option')].map((o) => o.textContent)).toEqual(['All (3)', 'Line (2)', 'Text (1)']);
    expect(document.body.textContent).toContain('Pick one kind above for its geometry.');
    select(el('Objects shown') as HTMLSelectElement, 'Text');
    expect(rowText().slice(7)).toEqual([
      'Position X=0.00', 'Position Y=0.00',
      'Contents=DB-1', 'Style=Standard', 'Height=0.25', 'Rotation=0.0°', 'Justify=Left', 'Frame=None', 'Background mask=No'
    ]);
    expect(rowText()[6]).toBe('Plot=No (layer)');
    act(() => { [...document.querySelectorAll<HTMLButtonElement>('.cad-pp-sec')].find((s) => s.textContent === '▾ General')!.click(); });
    expect(rowText()[0]).toBe('Position X=0.00');
    act(() => { (el('Rotation') as HTMLButtonElement).click(); });
    type(el('Rotation') as HTMLInputElement, '90');
    key(el('Rotation'), 'Enter');
    expect(vi.mocked(p.onItems).mock.calls[0][0]).toEqual([{ ...t, rot: Math.PI / 2 }]);
  });

  it('a kind chosen that the objects no longer have (a polyline closed) goes back to All', () => {
    const pl = (id: string): SketchItem => ({ id, kind: 'pline', layer: 'LV-SKETCH', pts: [[0, 0], [1000, 0], [1000, 1000]] });
    const open = [pl('P1'), pl('P2')];
    render([...open, t]);
    const kinds = () => [...document.querySelectorAll<HTMLOptionElement>('[aria-label="Objects shown"] option')].map((o) => o.textContent);
    const plineKind = kinds().find((k) => k!.endsWith('(2)'))!.replace(/ \(2\)$/, '');
    select(el('Objects shown') as HTMLSelectElement, plineKind);
    expect((el('Objects shown') as HTMLSelectElement).value).toBe(plineKind);
    render([...open.map((x) => ({ ...x, closed: true })), t]);
    expect((el('Objects shown') as HTMLSelectElement).value).toBe('');
    expect(document.body.textContent).toContain('Pick one kind above for its geometry.');
  });

  it('a tray shows width, service, route and fittings; a cable route shows feeder and vertical allowance', () => {
    const tray: SketchItem = { id: 'T1', kind: 'pline', layer: 'E-TRAY', pts: [[0, 0], [6000, 0], [6000, 3000]], tray: { widthMm: 300, route: 'TR-1' } };
    const p = render([tray], {
      trayRoutes: [{ id: 'r1', name: 'TR-1', from: 'MDB', to: 'DB-1' }, { id: 'r2', name: 'TR-2' }],
      fittings: [{ kind: 'bend', at: [6000, 0], sizes: [300], angle: 90, routes: ['TR-1'], runs: ['T1'] }]
    });
    expect(rowText().slice(7)).toEqual([
      'Vertex=◀1 of 3▶', 'Width=300 mm', 'Service=None', 'Route=TR-1 · MDB → DB-1',
      'X=0.00', 'Y=0.00', 'Length=9.00 m', 'Fittings=1 × Bend 90° 300'
    ]);
    expect((el('Object layer') as HTMLSelectElement).disabled).toBe(true);
    act(() => { (el('Next vertex') as HTMLButtonElement).click(); });
    act(() => { (el('Next vertex') as HTMLButtonElement).click(); });
    expect(rowText().slice(11, 13)).toEqual(['X=6.00', 'Y=3.00']);
    act(() => { (el('Y') as HTMLButtonElement).click(); });
    type(el('Y') as HTMLInputElement, '4');
    key(el('Y'), 'Enter');
    expect(vi.mocked(p.onItems).mock.calls[0][0]).toEqual([{ ...tray, pts: [[0, 0], [6000, 0], [6000, 4000]] }]);
    select(el('Width') as HTMLSelectElement, '450');
    expect(vi.mocked(p.onItems).mock.calls[1][0][0].tray).toEqual({ widthMm: 450, route: 'TR-1' });
    select(el('Route') as HTMLSelectElement, 'TR-2');
    expect(vi.mocked(p.onItems).mock.calls[2][0][0].tray).toEqual({ widthMm: 300, route: 'TR-2' });

    const onFeederVertical = vi.fn();
    const cable: SketchItem = { id: 'C1', kind: 'pline', layer: 'E-CABLE', pts: [[0, 0], [5000, 0]], cable: { feederId: 'F1' } };
    render([cable], {
      cables: [{ id: 'F1', label: 'DB-1 / R1', lengthM: 18, verticalM: 6, trayRoute: 'TR-1', size: '3C × 2.5 mm²' }],
      onFeederVertical
    });
    expect(rowText().slice(7)).toContain('Cable length=18 m');
    expect(rowText().slice(7)).toContain('Cable size=3C × 2.5 mm²');
    act(() => { (el('Vertical allowance') as HTMLButtonElement).click(); });
    type(el('Vertical allowance') as HTMLInputElement, '8.5');
    key(el('Vertical allowance'), 'Enter');
    expect(onFeederVertical).toHaveBeenCalledWith('F1', 8.5);
  });

  it('a revision cloud exposes arc length and reverse', () => {
    const cloud: SketchItem = { id: 'C1', kind: 'pline', layer: 'LV-ANNO', pts: [[0, 0], [4000, 0], [4000, 2000], [0, 2000]], closed: true, cloud: 500 };
    const p = render([cloud]);
    expect(rowText().slice(7)).toEqual(['Vertex=◀1 of 4▶', 'X=0.00', 'Y=0.00', 'Outline length=12.00 m', 'Arc length=0.50 m', 'Reverse=No']);
    act(() => { (el('Arc length') as HTMLButtonElement).click(); });
    type(el('Arc length') as HTMLInputElement, '0.75');
    key(el('Arc length'), 'Enter');
    expect(vi.mocked(p.onItems).mock.calls[0]).toEqual([[{ ...cloud, cloud: 750 }], 'Revision cloud: arc length 0.75 m']);
  });

  it('an angular dimension is measured in degrees, a radius one in metres, with Lines & Arrows', () => {
    render([{ id: 'an', kind: 'dim', dimKind: 'angular', layer: 'LV-ANNO', pts: [[0, 0], [1000, 0], [0, 1000], [500, 500]], h: 250 }]);
    expect(rowText().slice(7)).toEqual([
      'Measured=90.0°', 'Text override=', 'Dim style=Standard', 'Text height=0.25', 'Text rotation=0.0°', 'Precision=0.00',
      'Arrowhead=Tick', 'Arrow size=0.20', 'Ext line 1 / 2=On / On'
    ]);
    expect(document.body.textContent).toContain('Angular dimension');
    render([{ id: 'ra', kind: 'dim', dimKind: 'radius', layer: 'LV-ANNO', pts: [[0, 0], [500, 0], [200, 0]], h: 250 }]);
    expect(rowText()[7]).toBe('Measured=0.50 m');
    expect(document.body.textContent).toContain('Radius dimension');
  });

  it('multiple block inserts share attributes with varies, matched circuit badge and one undo step', () => {
    const blocks: CadBlockDef[] = [{
      name: 'FIX-LED', units: 4, explodable: true,
      items: [
        { id: 'a1', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'TAG', text: 'L1' },
        { id: 'a2', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'CCT', text: 'R1' },
        { id: 'a3', kind: 'attdef', layer: '0', pts: [[0, 0]], tag: 'TYPE', text: 'LED 36W', att: { constant: true } }
      ]
    }];
    const i1: SketchItem = { id: 'I1', kind: 'insert', layer: 'LV-SKETCH', pts: [[1000, 2000]], block: 'FIX-LED', sc: 1, rot: 0, attrs: { TAG: 'L1-01', CCT: 'F1' } };
    const i2: SketchItem = { id: 'I2', kind: 'insert', layer: 'LV-SKETCH', pts: [[3000, 2000]], block: 'FIX-LED', sc: 1, rot: 0, attrs: { TAG: 'L1-02', CCT: 'F1' } };
    const p = render([i1, i2], { blocks, feeders: [{ id: 'F1', name: 'R1' }] });
    expect(document.body.textContent).toContain('Matched');
    expect(rowText()).toContain('TYPE (constant)=LED 36W');
    expect(rowText()).toContain('Explodable / Units=Yes · mm');

    act(() => { (el('TAG') as HTMLButtonElement).click(); });
    type(el('TAG') as HTMLInputElement, 'L1-ALL');
    key(el('TAG'), 'Enter');
    expect(p.onItems).toHaveBeenCalledTimes(1);
    expect(vi.mocked(p.onItems).mock.calls[0][0].map((it: SketchItem) => it.attrs?.TAG)).toEqual(['L1-ALL', 'L1-ALL']);
  });

  it('shows architect stand-in banner + handle, and read-only architect object details', () => {
    const standIn: SketchItem = { id: 'dw:3A4F:0', kind: 'line', layer: 'A-WALL', pts: [[0, 0], [5000, 0]] };
    render([standIn], { fileName: 'Level-02.dwg' });
    expect(document.body.textContent).toContain("From architect's file");
    expect(rowText()).toContain('Handle=3A4F');
    expect(rowText()).toContain('Source file=Level-02.dwg');

    const onAction = vi.fn();
    render([], {
      fileName: 'Level-02.dwg',
      archObject: {
        obj: { id: 1, kind: 'INSERT', layer: 0, handle: '9B1C', block: 'DOOR-900', attrs: { MARK: 'D04' }, closed: false, seg_start: 0, seg_end: 4 },
        layerName: 'A-DOOR',
        layerColor: '#808080'
      },
      onAction
    });
    expect(document.body.textContent).toContain('Opened drawing · INSERT (1)');
    expect(rowText()).toContain('Handle=9B1C');
    expect(rowText()).toContain('MARK=D04');
    act(() => { (q('.cad-pp-actions button') as HTMLButtonElement).click(); });
    expect(onAction).toHaveBeenCalledWith('erase');
  });

  it('shows detach and dock buttons when callbacks are provided', () => {
    const onDetach = vi.fn();
    render([], { onDetach });
    act(() => { (el('Open properties in a window') as HTMLButtonElement).click(); });
    expect(onDetach).toHaveBeenCalledTimes(1);
    const onDock = vi.fn();
    render([], { onDock });
    act(() => { (el('Dock the properties palette') as HTMLButtonElement).click(); });
    expect(onDock).toHaveBeenCalledTimes(1);
  });

  it('a cell of a table typed by hand: the Table section without scope or refresh, and its words', () => {
    render([{ id: 'S9', kind: 'text', layer: 'LV-ANNO', pts: [[0, 0]], text: 'typed', h: 250, dtable: { id: 'DT1', kind: 'blank', at: [0, 0], h: 250 } }], { onRefreshTable: vi.fn() });
    expect(rowText()).toContain('Source=Blank table');
    expect(rowText()).toContain('Contents=typed');
    expect(rowText().some((t) => t.startsWith('Scope='))).toBe(false);
    expect(document.body.textContent).not.toContain('Refresh now');
  });
});
