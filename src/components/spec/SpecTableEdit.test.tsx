// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SpecTable } from '../../model/specDoc';
import { SpecTableEdit, type SpecTableHit } from './SpecTableEdit';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root, host: HTMLDivElement, latest: SpecTable, saves: number;
const statuses: string[] = [];

function Harness({ initial, editing = true, hitsFor }: { initial: SpecTable; editing?: boolean; hitsFor?: (p: [number, number]) => SpecTableHit[] }) {
  const [tbl, setTbl] = useState(initial);
  return (
    <SpecTableEdit
      table={tbl}
      label="Table 1"
      editing={editing}
      hitsFor={hitsFor}
      renderHits={(text, hs, kp) => hs.map((h, i) => <mark key={`${kp}-${i}`} className="spx-hit">{text.slice(h.start, h.end)}</mark>)}
      onChange={(next) => { saves++; latest = next; setTbl(next); }}
      onStatus={(m) => statuses.push(m)}
    />
  );
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  saves = 0;
  statuses.length = 0;
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
});

const mount = (initial: SpecTable, editing = true, hitsFor?: (p: [number, number]) => SpecTableHit[]) => {
  latest = initial;
  act(() => root.render(<Harness initial={initial} editing={editing} hitsFor={hitsFor} />));
};
const cellEl = (r: number, c: number) => host.querySelector<HTMLTableCellElement>(`[data-r="${r}"][data-c="${c}"]`)!;
const inputOf = (r: number, c: number) => host.querySelector<HTMLInputElement>(`input[aria-label="Table 1 row ${r + 1} column ${c + 1}"]`)!;
const toolBtn = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('.spx-blk-tools button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === label)!;
const setInputVal = (el: HTMLInputElement, val: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, val);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('SpecTableEdit', () => {
  it('renders shown mode with colgroup, spans, alignment, bold, vertical-align middle, note row, and search highlights', () => {
    const t: SpecTable = {
      rows: [['H1', 'H2', 'H3'], ['Span', '', 'Right'], ['', '', 'Plain']],
      widths: [30, 30, 40],
      merges: [[1, 0, 2, 2]],
      cells: { '0,0': { align: 'left' }, '1,0': { align: 'center', b: true }, '1,2': { align: 'right' } },
      note: 'Copper busbars.'
    };
    mount(t, false, ([r, c]) => (r === 3 && c === 0 ? [{ start: 0, end: 6, cur: true }] : []));
    expect(host.querySelectorAll('colgroup col').length).toBe(3);
    expect(cellEl(1, 0).rowSpan).toBe(2);
    expect(cellEl(1, 0).colSpan).toBe(2);
    expect(cellEl(1, 0).style.verticalAlign).toBe('middle');
    expect(cellEl(1, 0).style.fontWeight).toBe('700');
    expect(cellEl(1, 2).style.textAlign).toBe('right');
    expect(host.querySelector('tr.spx-tb-note td')!.getAttribute('colspan')).toBe('3');
    expect(host.querySelector('tr.spx-tb-note mark.spx-hit')!.textContent).toBe('Copper');
    expect(host.querySelector('.spx-blk-tools')).toBeNull();
  });

  it('picks cells by Shift+click and Alt+Shift+arrow, merges, splits, aligns, bolds, and reports disabled reasons', () => {
    mount({ rows: [['H1', 'H2', 'H3'], ['A', 'B', 'C'], ['D', 'E', 'F']] });
    expect(host.querySelector('.spx-blk-tools')!.textContent).toContain('drag a column edge to set its width');
    expect(toolBtn('Merge cells').disabled).toBe(true);
    expect(toolBtn('Merge cells').title).toBe('Pick two or more cells: Shift+click or drag');

    // Picking a header cell disables Bold with reason
    act(() => cellEl(0, 0).click());
    expect(toolBtn('Bold').disabled).toBe(true);
    expect(toolBtn('Bold').title).toBe('Header cells are always bold');
    expect(toolBtn('Align centre').getAttribute('aria-pressed')).toBe('true');

    // Shift+click across header and body disables Merge with header rule reason
    act(() => { cellEl(1, 0).dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true })); });
    expect(toolBtn('Merge cells').disabled).toBe(true);
    expect(toolBtn('Merge cells').title).toBe('The header row cannot be joined to the rows below');

    // Pick body cell (1,0) and Shift+click (2,1) -> 2x2 selection, merge -> status message
    act(() => cellEl(1, 0).click());
    act(() => { cellEl(2, 1).dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true })); });
    expect(host.querySelectorAll('.spx-tb-sel').length).toBe(4);
    expect(toolBtn('Merge cells').disabled).toBe(false);
    act(() => toolBtn('Merge cells').click());
    expect(latest.merges).toEqual([[1, 0, 2, 2]]);
    expect(latest.rows[1][0]).toBe('A B D E');
    expect(statuses[statuses.length - 1]).toBe('Cells merged');
    expect(inputOf(1, 0).value).toBe('A B D E');

    // Align right and Bold on merged cell
    act(() => toolBtn('Align right').click());
    act(() => toolBtn('Bold').click());
    expect(latest.cells).toEqual({ '1,0': { align: 'right', b: true } });
    expect(toolBtn('Align right').getAttribute('aria-pressed')).toBe('true');
    expect(toolBtn('Bold').getAttribute('aria-pressed')).toBe('true');

    // Split merged cell
    act(() => toolBtn('Split').click());
    expect(latest.merges).toBeUndefined();
    expect(statuses[statuses.length - 1]).toBe('Merged cells split');

    // Alt+Shift+ArrowRight grows selection from (1,0) to (1,1)
    act(() => cellEl(1, 0).click());
    act(() => { inputOf(1, 0).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, shiftKey: true, bubbles: true })); });
    expect(host.querySelectorAll('.spx-tb-sel').length).toBe(2);
    expect(toolBtn('Merge cells').disabled).toBe(false);
  });

  it('keeps typed text when a tool button is clicked, including blur-before-click order', () => {
    mount({ rows: [['H1', 'H2'], ['Old', 'B']] });
    const box = inputOf(1, 0);
    act(() => {
      box.focus();
      setInputVal(box, 'Typed value');
      // Simulate real browser click order on Bold: mousedown -> blur/focusout on input -> click on button
      toolBtn('Bold').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      box.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      toolBtn('Bold').click();
    });
    expect(latest.rows[1][0]).toBe('Typed value');
    expect(latest.cells).toEqual({ '1,0': { b: true } });

    // Also when clicking Align right directly while input is still focused (no blur event)
    const box2 = inputOf(1, 1);
    act(() => {
      box2.focus();
      setInputVal(box2, 'Still kept');
      toolBtn('Align right').click();
    });
    expect(latest.rows[1][1]).toBe('Still kept');
    expect(latest.cells!['1,1']).toEqual({ align: 'right' });
  });

  it('toggles note row on (focusing the input) and off, and deletes multi-selected rows without deleting the last', () => {
    mount({ rows: [['H1', 'H2'], ['A', '1'], ['B', '2']] });
    act(() => toolBtn('Note row').click());
    expect(toolBtn('Note row').getAttribute('aria-pressed')).toBe('true');
    const noteIn = host.querySelector<HTMLInputElement>('input[aria-label="Table 1 note"]')!;
    expect(noteIn).not.toBeNull();
    expect(noteIn.placeholder).toBe('Note: …');
    expect(document.activeElement).toBe(noteIn);
    act(() => {
      setInputVal(noteIn, 'All ratings nominal.');
      noteIn.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    });
    expect(latest.note).toBe('All ratings nominal.');

    // Toggle note off removes it
    act(() => toolBtn('Note row').click());
    expect(latest.note).toBeUndefined();

    // Select all 3 rows and click Delete row: deletes rows 2 and 1, keeping the last row
    act(() => cellEl(0, 0).click());
    act(() => { cellEl(2, 0).dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true })); });
    act(() => toolBtn('Delete row').click());
    expect(latest.rows.length).toBe(1);
    expect(toolBtn('Delete row').disabled).toBe(true);
  });

  it('supports separator keyboard resize, pointer drag with one save on release, Escape cancel, double-click reset, and merged first row', () => {
    mount({ rows: [['Span', '', 'C'], ['1', '2', '3']], merges: [[0, 0, 1, 2]] });
    const seps = [...host.querySelectorAll<HTMLDivElement>('[role="separator"]')];
    // 3 columns -> 2 separators even though row 0 merges cols 0 and 1
    expect(seps.map((s) => s.getAttribute('aria-label'))).toEqual(['Width of column 1', 'Width of column 2']);
    expect(seps[0].getAttribute('aria-orientation')).toBe('vertical');
    expect(seps[0].tabIndex).toBe(0);

    // ArrowRight moves boundary by +1 %
    act(() => { seps[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
    expect(latest.widths).toEqual([34.3, 32.3, 33.4]);

    // Pointer drag: multiple moves update live preview, ONE save on release
    saves = 0;
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 200, bubbles: true })); });
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointermove', { clientX: 230, bubbles: true })); });
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointermove', { clientX: 260, bubbles: true })); });
    expect(saves).toBe(0); // live preview only, not saved yet
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointerup', { clientX: 260, bubbles: true })); });
    expect(saves).toBe(1);
    expect(latest.widths![0]).toBeGreaterThan(34.3);

    // Escape while dragging cancels with 0 saves
    const beforeEsc = latest.widths;
    saves = 0;
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 200, bubbles: true })); });
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointermove', { clientX: 260, bubbles: true })); });
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    act(() => { seps[0].dispatchEvent(new MouseEvent('pointerup', { clientX: 260, bubbles: true })); });
    expect(saves).toBe(0);
    expect(latest.widths).toEqual(beforeEsc);

    // Double-click resets widths
    act(() => { seps[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    expect(latest.widths).toBeUndefined();
  });
});
