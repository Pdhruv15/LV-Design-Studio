// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import TxKvaPicker from './TxKvaPicker';
import { txKvaPatch } from '../model/transformers';
import { typicalImpedancePct } from '../calc/sizeLists';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, got: (number | undefined)[];
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); got = []; });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ''; });

describe('TxKvaPicker', () => {
  it('offers the size list and Other…, and a typed rating after Other…', () => {
    act(() => root.render(<TxKvaPicker value={1000} sizes={[500, 1000, 1500]} onChange={(k) => got.push(k)} />));
    const sel = host.querySelector('select')!;
    expect([...sel.options].map((o) => o.value)).toEqual(['', '500', '1000', '1500', 'other']);
    act(() => { sel.value = '1500'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(got).toEqual([1500]);
    act(() => { sel.value = 'other'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(host.querySelector('input[type="number"]')).not.toBeNull();
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'List')!.click());
    expect(host.querySelector('select')).not.toBeNull();
  });
});

describe('txKvaPatch', () => {
  it('moves a typical impedance to the new size and keeps a typed one', () => {
    expect(txKvaPatch({ sourceKva: 1000, sourceImpedancePct: typicalImpedancePct(1000) }, 2000)).toEqual({ sourceKva: 2000, sourceImpedancePct: typicalImpedancePct(2000) });
    expect(txKvaPatch({}, 2000)).toEqual({ sourceKva: 2000, sourceImpedancePct: typicalImpedancePct(2000) });
    expect(txKvaPatch({ sourceKva: 1000, sourceImpedancePct: 6.25 }, 2000)).toEqual({ sourceKva: 2000, sourceImpedancePct: 6.25 });
    expect(txKvaPatch({ sourceKva: 1000, sourceImpedancePct: 5 }, undefined)).toEqual({ sourceKva: undefined, sourceImpedancePct: 5 });
  });
});
