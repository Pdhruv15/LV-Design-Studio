// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClassicGrid from './ClassicGrid';
import { STYLE, type SheetModel } from '../../docs/sheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const model: SheetModel = {
  cols: [{ title: 'A', width: 60, input: true }, { title: 'B', width: 60, input: true }],
  data: [['a1', 'b1'], ['a2', 'b2']], merges: {}, groups: [], styles: { A1: STYLE.input }, shape: 'x',
  editable: (_y, x) => x === 0
};
let root: Root;
const mount = (onCellOpen?: (y: number, x: number) => boolean) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() => root.render(<ClassicGrid model={model} onEdits={() => ({ changed: false, rejected: [] })} onStatus={() => {}} onCellOpen={onCellOpen} />));
};
const dbl = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('ClassicGrid double-click', () => {
  it('opens the row dialog as before when no onCellOpen is given', () => {
    mount();
    dbl(document.querySelector('[data-cell="0:0"]')!);
    expect(document.querySelector('[role="dialog"], .modal, dialog')).toBeTruthy();
  });

  it('asks onCellOpen with the cell first and keeps the dialog closed when it returns true', () => {
    const open = vi.fn(() => true);
    mount(open);
    dbl(document.querySelector('[data-cell="1:1"]')!);
    expect(open).toHaveBeenCalledWith(1, 1);
    dbl(document.querySelector('[data-cell="0:0"]')!);
    expect(open).toHaveBeenLastCalledWith(0, 0);
    expect(document.querySelector('[role="dialog"], .modal, dialog')).toBeNull();
  });

  it('falls back to the row dialog when onCellOpen returns false', () => {
    const open = vi.fn(() => false);
    mount(open);
    dbl(document.querySelector('[data-cell="0:0"]')!);
    expect(open).toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"], .modal, dialog')).toBeTruthy();
  });
});
