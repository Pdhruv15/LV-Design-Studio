import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Columns3, Rows3 } from 'lucide-react';
import { setCell, tableSize } from '../../model/specBlocks';
import type { SpecTable } from '../../model/specDoc';
import {
  addCol, addRow, canMerge, cleanTable, deleteCol, deleteRow, expandArea, formatCells, hasMergeIn, mergeCells, resizeCol, splitCells, tableGrid, TABLE_MAX_COLS, TABLE_MAX_ROWS,
  type CellArea, type GridCell
} from '../../model/specTable';

/**
 * Typed specification table: shown view (with spans, widths, alignment, bold, note row and search marks) and inline
 * editor (rectangular cell selection, cell formatting, merge/split, note row, and column width drag handles).
 */

export const TABLE_EDIT_CSS = `
.spx-tb-wrap { position: relative; }
.spx-tb.spx-tb-fix { table-layout: fixed; }
.spx-tb.spx-tb-fix th, .spx-tb.spx-tb-fix td { overflow-wrap: anywhere; }
.spx-tb td.spx-tb-sel, .spx-tb th.spx-tb-sel { background: color-mix(in srgb, var(--acc) 14%, transparent); outline: 1px solid color-mix(in srgb, var(--acc) 55%, transparent); outline-offset: -1px; }
.spx-tb-edge { position: absolute; top: 0; bottom: 0; width: 8px; transform: translateX(-50%); cursor: col-resize; z-index: 2; touch-action: none; }
.spx-tb-edge:hover::after, .spx-tb-edge:focus-visible::after, .spx-tb-edge.drag::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; width: 2px; transform: translateX(-50%); background: var(--acc); }
.spx-tb-edge:focus-visible { outline: 2px solid var(--acc); outline-offset: -1px; }
.spx-blk-tools button.spx-tb-ic { width: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
.spx-tb-tools button[aria-pressed="true"] { background: color-mix(in srgb, var(--acc) 14%, transparent); border-color: var(--acc); }
`;

export interface SpecTableHit { start: number; end: number; cur: boolean }
export interface SpecTableEditProps {
  table: SpecTable;
  label: string;
  editing: boolean;
  hitsFor?: (cellPos: [number, number]) => SpecTableHit[];
  renderHits?: (text: string, hits: SpecTableHit[], keyPrefix: string) => ReactNode;
  onChange: (next: SpecTable) => void;
  onStatus?: (msg: string) => void;
}

type Sel = { anchor: [number, number]; focus: [number, number] };

const round1 = (v: number): number => Math.round(v * 10) / 10;

function equalWidths(nc: number): number[] {
  if (nc <= 0) return [];
  const w = round1(100 / nc);
  const out = Array.from({ length: nc }, () => w);
  out[nc - 1] = round1(100 - w * (nc - 1));
  return out;
}

/** Measures column widths from single-column cells in the DOM, falling back to equal shares where unmeasurable. */
function measureWidths(tbl: HTMLTableElement | null, nc: number): number[] {
  if (!tbl || nc <= 0) return equalWidths(nc);
  const px = Array<number>(nc).fill(0);
  for (const el of tbl.querySelectorAll<HTMLTableCellElement>('th[data-c], td[data-c]')) {
    if (el.colSpan !== 1) continue;
    const c = Number(el.dataset.c);
    if (c >= 0 && c < nc && px[c] === 0) {
      const w = el.getBoundingClientRect().width;
      if (w > 0) px[c] = w;
    }
  }
  if (px.every((w) => w > 0)) {
    const total = px.reduce((a, b) => a + b, 0);
    const out = px.map((w) => Math.max(0.1, round1((w / total) * 100)));
    out[nc - 1] = round1(100 - out.slice(0, -1).reduce((a, b) => a + b, 0));
    return out;
  }
  return equalWidths(nc);
}

const inArea = (cell: GridCell, a: CellArea): boolean =>
  cell.r <= a.r1 && cell.r + cell.rs - 1 >= a.r0 && cell.c <= a.c1 && cell.c + cell.cs - 1 >= a.c0;

export function SpecTableEdit({ table, label, editing, hitsFor, renderHits, onChange, onStatus }: SpecTableEditProps) {
  const ct = useMemo(() => cleanTable(table), [table]);
  const grid = useMemo(() => tableGrid(ct), [ct]);
  const [nr, nc] = tableSize(ct);
  const hasHeader = ct.header !== false;

  const [sel, setSel] = useState<Sel | null>(null);
  const [dragWidths, setDragWidths] = useState<number[] | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [measured, setMeasured] = useState<number[] | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const focusNoteNext = useRef(false);

  // Latest table and in-flight input text, so tool clicks never lose text being typed regardless of blur order.
  const latestRef = useRef(ct);
  latestRef.current = ct;
  const liveEdit = useRef<{ r: number; c: number; value: string } | null>(null);
  const liveNote = useRef<string | null>(null);

  const dragAnchor = useRef<[number, number] | null>(null);
  const draggingCells = useRef(false);
  const colDrag = useRef<{ i: number; startX: number; startWidths: number[]; tablePx: number; latest: number[]; el: HTMLDivElement; pointerId: number } | null>(null);

  useEffect(() => {
    if (!editing) {
      setSel(null);
      setDragWidths(null);
      setDragIdx(null);
      liveEdit.current = null;
      liveNote.current = null;
    }
  }, [editing]);

  useEffect(() => {
    if (focusNoteNext.current && noteRef.current) {
      focusNoteNext.current = false;
      noteRef.current.focus();
    }
  });

  useEffect(() => {
    if (!editing) return;
    const onUp = () => {
      dragAnchor.current = null;
      if (draggingCells.current) setTimeout(() => { draggingCells.current = false; }, 0);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, [editing]);

  useEffect(() => {
    if (dragIdx === null) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || !colDrag.current) return;
      e.preventDefault();
      const d = colDrag.current;
      colDrag.current = null;
      try { d.el.releasePointerCapture?.(d.pointerId); } catch { /* capture already ended */ }
      setDragWidths(null);
      setDragIdx(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dragIdx]);

  const withDraft = (): SpecTable => {
    let cur = latestRef.current;
    const active = document.activeElement;
    if (active instanceof HTMLInputElement && wrapRef.current?.contains(active)) {
      const cellAttr = active.dataset.cell;
      if (cellAttr) {
        const [r, c] = cellAttr.split(',').map(Number);
        if (cur.rows[r]?.[c] !== undefined && active.value !== cur.rows[r][c]) cur = setCell(cur, r, c, active.value);
      } else if (active.dataset.note && cur.note !== undefined && active.value !== cur.note) {
        cur = { ...cur, note: active.value };
      }
    }
    if (liveEdit.current) {
      const { r, c, value } = liveEdit.current;
      if (cur.rows[r]?.[c] !== undefined && value !== cur.rows[r][c]) cur = setCell(cur, r, c, value);
    }
    if (liveNote.current !== null && cur.note !== undefined && liveNote.current !== cur.note) {
      cur = { ...cur, note: liveNote.current };
    }
    return cur;
  };

  const commit = (next: SpecTable) => {
    latestRef.current = next;
    liveEdit.current = null;
    liveNote.current = null;
    onChange(next);
  };

  const area: CellArea | null = useMemo(() => {
    if (!editing || !sel || nr <= 0 || nc <= 0) return null;
    if (sel.anchor[0] >= nr || sel.anchor[1] >= nc || sel.focus[0] >= nr || sel.focus[1] >= nc) return null;
    return expandArea(ct, { r0: sel.anchor[0], c0: sel.anchor[1], r1: sel.focus[0], c1: sel.focus[1] });
  }, [editing, sel, ct, nr, nc]);

  const activeWidths = dragWidths ?? ct.widths;
  useLayoutEffect(() => {
    if (!editing || activeWidths || nc <= 1) { setMeasured(null); return; }
    setMeasured(measureWidths(tableRef.current, nc));
  }, [editing, activeWidths, nc, ct.rows, ct.merges]);
  const shownWidths = useMemo(() => activeWidths ?? measured ?? equalWidths(nc), [activeWidths, measured, nc]);

  // Alignment and bold state across the picked cells.
  const pickedCells = useMemo(() => {
    if (!area) return [];
    const out: GridCell[] = [];
    for (const row of grid) for (const cell of row) if (inArea(cell, area)) out.push(cell);
    return out;
  }, [grid, area]);

  const effAlign = (c: GridCell): 'left' | 'center' | 'right' => c.align ?? (hasHeader && c.r === 0 ? 'center' : 'left');
  const allAlign = pickedCells.length > 0 && pickedCells.every((c) => effAlign(c) === effAlign(pickedCells[0])) ? effAlign(pickedCells[0]) : undefined;
  const onlyHeader = !!area && hasHeader && area.r0 === 0 && area.r1 === 0;
  const bodyPicked = pickedCells.filter((c) => !(hasHeader && c.r === 0));
  const allBodyBold = bodyPicked.length > 0 && bodyPicked.every((c) => !!c.b);
  const boldPressed = !!area && (onlyHeader || allBodyBold);

  const mergeOk = !!area && canMerge(ct, area);
  const headerJoin = !!area && hasHeader && area.r0 === 0 && area.r1 > 0;
  const mergeTitle = !area ? 'Pick two or more cells: Shift+click or drag'
    : headerJoin ? 'The header row cannot be joined to the rows below'
    : !mergeOk ? 'Pick two or more cells: Shift+click or drag'
    : 'Merge cells';
  const splitOk = !!area && hasMergeIn(ct, area);
  const splitTitle = !area ? 'Click a merged cell first' : !splitOk ? 'No merged cells in the picked area' : 'Split merged cells';
  const noteOn = ct.note !== undefined;

  const onCellMouseDown = (cell: GridCell, e: MouseEvent) => {
    if (!editing || e.button !== 0) return;
    if (e.shiftKey && sel) {
      e.preventDefault();
      setSel({ anchor: sel.anchor, focus: [cell.r, cell.c] });
      return;
    }
    dragAnchor.current = [cell.r, cell.c];
    draggingCells.current = false;
    setSel({ anchor: [cell.r, cell.c], focus: [cell.r, cell.c] });
  };

  const onCellMouseEnter = (cell: GridCell, e: MouseEvent) => {
    if (!editing || !dragAnchor.current || (e.buttons & 1) === 0) return;
    const [ar, ac] = dragAnchor.current;
    if (cell.r !== ar || cell.c !== ac) {
      draggingCells.current = true;
      window.getSelection?.()?.removeAllRanges();
      setSel({ anchor: [ar, ac], focus: [cell.r, cell.c] });
    }
  };

  const onCellClick = (cell: GridCell, e: MouseEvent) => {
    if (!editing) return;
    if (e.shiftKey && sel) {
      setSel({ anchor: sel.anchor, focus: [cell.r, cell.c] });
      return;
    }
    if (draggingCells.current) return;
    setSel({ anchor: [cell.r, cell.c], focus: [cell.r, cell.c] });
  };

  const onCellKeyDown = (cell: GridCell, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.currentTarget.blur(); return; }
    if (e.altKey && e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const base = sel ?? { anchor: [cell.r, cell.c] as [number, number], focus: [cell.r, cell.c] as [number, number] };
      const dr = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      const dc = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const fr = Math.max(0, Math.min(nr - 1, base.focus[0] + dr));
      const fc = Math.max(0, Math.min(nc - 1, base.focus[1] + dc));
      setSel({ anchor: base.anchor, focus: [fr, fc] });
    }
  };

  const onEdgePointerDown = (i: number, e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    try { el.setPointerCapture?.(e.pointerId); } catch { /* jsdom */ }
    const startWidths = ct.widths ?? measureWidths(tableRef.current, nc);
    const tablePx = tableRef.current?.getBoundingClientRect().width || 600;
    colDrag.current = { i, startX: e.clientX, startWidths, tablePx, latest: startWidths, el, pointerId: e.pointerId };
    setDragIdx(i);
    setDragWidths(startWidths);
  };

  const onEdgePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = colDrag.current;
    if (!d) return;
    const deltaPct = ((e.clientX - d.startX) / d.tablePx) * 100;
    const next = resizeCol(d.startWidths, d.i, deltaPct);
    d.latest = next;
    setDragWidths(next);
  };

  const finishEdgeDrag = () => {
    const d = colDrag.current;
    if (!d) return;
    colDrag.current = null;
    try { d.el.releasePointerCapture?.(d.pointerId); } catch { /* already released */ }
    setDragWidths(null);
    setDragIdx(null);
    const changed = d.latest.some((w, idx) => w !== d.startWidths[idx]);
    if (changed) commit({ ...withDraft(), widths: d.latest });
  };

  const onEdgeKeyDown = (i: number, e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const baseW = ct.widths ?? measureWidths(tableRef.current, nc);
      const next = resizeCol(baseW, i, e.key === 'ArrowRight' ? 1 : -1);
      commit({ ...withDraft(), widths: next });
    }
  };

  const onEdgeDoubleClick = () => {
    colDrag.current = null;
    setDragWidths(null);
    setDragIdx(null);
    if (!ct.widths) return;
    const { widths: _w, ...rest } = withDraft();
    commit(rest);
  };

  const doDeleteRows = () => {
    if (!area || nr <= 1) return;
    let next = withDraft();
    for (let r = area.r1; r >= area.r0 && next.rows.length > 1; r--) next = deleteRow(next, r);
    commit(next);
    setSel(null);
  };

  const doDeleteCols = () => {
    if (!area || nc <= 1) return;
    let next = withDraft();
    for (let c = area.c1; c >= area.c0 && (next.rows[0]?.length ?? 0) > 1; c--) next = deleteCol(next, c);
    commit(next);
    setSel(null);
  };

  const doMerge = () => {
    if (!area) return;
    const base = withDraft();
    const next = mergeCells(base, area.r0, area.c0, area.r1, area.c1);
    if (next === base) return;
    commit(next);
    setSel({ anchor: [area.r0, area.c0], focus: [area.r0, area.c0] });
    onStatus?.('Cells merged');
  };

  const doSplit = () => {
    if (!area) return;
    const base = withDraft();
    const next = splitCells(base, area.r0, area.c0, area.r1, area.c1);
    if (next === base) return;
    commit(next);
    onStatus?.('Merged cells split');
  };

  const doNoteToggle = () => {
    const base = withDraft();
    if (base.note !== undefined) {
      const { note: _n, ...rest } = base;
      commit(rest);
    } else {
      focusNoteNext.current = true;
      commit({ ...base, note: '' });
    }
  };

  const cellStyle = (cell: GridCell, isHead: boolean): CSSProperties | undefined => {
    const s: CSSProperties = {};
    const align = cell.align ?? (isHead ? 'center' : undefined);
    if (align) s.textAlign = align;
    if (cell.b && !isHead) s.fontWeight = 700;
    if (cell.rs > 1 || cell.cs > 1) s.verticalAlign = 'middle';
    return Object.keys(s).length ? s : undefined;
  };

  const showNoteRow = editing ? ct.note !== undefined : !!ct.note?.trim();
  const noteHits = !editing && showNoteRow ? (hitsFor?.([nr, 0]) ?? []) : [];

  const areaText = !area
    ? ' · click a cell for row and column tools · drag a column edge to set its width'
    : area.r0 === area.r1 && area.c0 === area.c1
      ? ` · row ${area.r0 + 1}, column ${area.c0 + 1}`
      : ` · ${area.r0 === area.r1 ? `row ${area.r0 + 1}` : `rows ${area.r0 + 1}–${area.r1 + 1}`}, ${area.c0 === area.c1 ? `column ${area.c0 + 1}` : `columns ${area.c0 + 1}–${area.c1 + 1}`}`;

  let cumPct = 0;

  return (
    <div ref={wrapRef}>
      <div className="spx-tb-wrap">
        <table ref={tableRef} className={`spx-tb${activeWidths ? ' spx-tb-fix' : ''}`} aria-label={label}>
          {activeWidths && <colgroup>{activeWidths.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>}
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                {row.map((cell) => {
                  const isHead = hasHeader && r === 0;
                  const Tag = isHead ? 'th' : 'td';
                  const picked = !!area && inArea(cell, area);
                  const cellHits = editing ? [] : (hitsFor?.([cell.r, cell.c]) ?? []);
                  const style = cellStyle(cell, isHead);
                  const inputAlign = style?.textAlign;
                  return (
                    <Tag
                      key={cell.c}
                      data-r={cell.r}
                      data-c={cell.c}
                      rowSpan={cell.rs > 1 ? cell.rs : undefined}
                      colSpan={cell.cs > 1 ? cell.cs : undefined}
                      className={picked ? 'spx-tb-sel' : undefined}
                      style={style}
                      onMouseDown={(e) => onCellMouseDown(cell, e)}
                      onMouseEnter={(e) => onCellMouseEnter(cell, e)}
                      onClick={(e) => onCellClick(cell, e)}
                    >
                      {editing ? (
                        <input
                          key={`${cell.r}:${cell.c}:${cell.text}`}
                          data-cell={`${cell.r},${cell.c}`}
                          aria-label={`${label} row ${cell.r + 1} column ${cell.c + 1}`}
                          defaultValue={cell.text}
                          style={inputAlign ? { textAlign: inputAlign } : undefined}
                          onFocus={() => {
                            if (!sel || (sel.anchor[0] === sel.focus[0] && sel.anchor[1] === sel.focus[1] && (sel.focus[0] !== cell.r || sel.focus[1] !== cell.c))) {
                              setSel({ anchor: [cell.r, cell.c], focus: [cell.r, cell.c] });
                            }
                          }}
                          onChange={(e) => { liveEdit.current = { r: cell.r, c: cell.c, value: e.currentTarget.value }; }}
                          onBlur={(e) => {
                            const val = e.currentTarget.value;
                            liveEdit.current = null;
                            const cur = latestRef.current;
                            if (cur.rows[cell.r]?.[cell.c] !== undefined && val !== cur.rows[cell.r][cell.c]) {
                              commit(setCell(cur, cell.r, cell.c, val));
                            }
                          }}
                          onKeyDown={(e) => onCellKeyDown(cell, e)}
                        />
                      ) : cellHits.length && renderHits ? (
                        renderHits(cell.text, cellHits, `c${cell.r}_${cell.c}`)
                      ) : (
                        cell.text
                      )}
                    </Tag>
                  );
                })}
              </tr>
            ))}
            {showNoteRow && (
              <tr className="spx-tb-note">
                <td colSpan={nc > 1 ? nc : undefined}>
                  {editing ? (
                    <input
                      ref={noteRef}
                      key={`note:${ct.note}`}
                      data-note="1"
                      aria-label={`${label} note`}
                      defaultValue={ct.note ?? ''}
                      placeholder="Note: …"
                      onChange={(e) => { liveNote.current = e.currentTarget.value; }}
                      onBlur={(e) => {
                        const val = e.currentTarget.value;
                        liveNote.current = null;
                        const cur = latestRef.current;
                        if (cur.note !== undefined && val !== cur.note) commit({ ...cur, note: val });
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                    />
                  ) : noteHits.length && renderHits ? (
                    renderHits(ct.note!, noteHits, 'note')
                  ) : (
                    ct.note
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {editing && nc > 1 && shownWidths.slice(0, -1).map((w, i) => {
          cumPct = round1(cumPct + w);
          return (
            <div
              key={i}
              role="separator"
              aria-orientation="vertical"
              aria-label={`Width of column ${i + 1}`}
              aria-valuenow={round1(w)}
              aria-valuemin={3}
              aria-valuemax={97}
              tabIndex={0}
              className={`spx-tb-edge${dragIdx === i ? ' drag' : ''}`}
              style={{ left: `${cumPct}%` }}
              title="Drag to resize column; double-click to reset all column widths"
              onPointerDown={(e) => onEdgePointerDown(i, e)}
              onPointerMove={onEdgePointerMove}
              onPointerUp={finishEdgeDrag}
              onLostPointerCapture={finishEdgeDrag}
              onKeyDown={(e) => onEdgeKeyDown(i, e)}
              onDoubleClick={onEdgeDoubleClick}
            />
          );
        })}
      </div>
      {editing && (
        <div className="spx-blk-tools spx-tb-tools" aria-label="Table tools">
          <button type="button" disabled={nr >= TABLE_MAX_ROWS} title={nr >= TABLE_MAX_ROWS ? 'Maximum rows reached' : 'Add row'} onClick={() => commit(addRow(withDraft(), area?.r1))}><Rows3 size={13} aria-hidden /> Add row</button>
          <button type="button" disabled={nc >= TABLE_MAX_COLS} title={nc >= TABLE_MAX_COLS ? 'Maximum columns reached' : 'Add column'} onClick={() => commit(addCol(withDraft(), area?.c1))}><Columns3 size={13} aria-hidden /> Add column</button>
          <button type="button" disabled={!area || nr <= 1} title={!area ? 'Click a cell first' : nr <= 1 ? 'The last row stays' : 'Delete row'} onClick={doDeleteRows}>Delete row</button>
          <button type="button" disabled={!area || nc <= 1} title={!area ? 'Click a cell first' : nc <= 1 ? 'The last column stays' : 'Delete column'} onClick={doDeleteCols}>Delete column</button>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={hasHeader} onChange={(e) => commit(cleanTable({ ...withDraft(), header: e.target.checked }))} /> Header row</label>
          <button type="button" className="spx-tb-ic" aria-label="Align left" aria-pressed={allAlign === 'left'} disabled={!area} title={!area ? 'Click a cell first' : 'Align left'} onClick={() => area && commit(formatCells(withDraft(), area, { align: 'left' }))}><AlignLeft size={14} aria-hidden /></button>
          <button type="button" className="spx-tb-ic" aria-label="Align centre" aria-pressed={allAlign === 'center'} disabled={!area} title={!area ? 'Click a cell first' : 'Align centre'} onClick={() => area && commit(formatCells(withDraft(), area, { align: 'center' }))}><AlignCenter size={14} aria-hidden /></button>
          <button type="button" className="spx-tb-ic" aria-label="Align right" aria-pressed={allAlign === 'right'} disabled={!area} title={!area ? 'Click a cell first' : 'Align right'} onClick={() => area && commit(formatCells(withDraft(), area, { align: 'right' }))}><AlignRight size={14} aria-hidden /></button>
          <button type="button" className="spx-tb-ic" aria-label="Bold" aria-pressed={boldPressed} disabled={!area || onlyHeader} title={!area ? 'Click a cell first' : onlyHeader ? 'Header cells are always bold' : 'Bold'} onClick={() => area && !onlyHeader && commit(formatCells(withDraft(), area, { b: !allBodyBold }))}><Bold size={14} aria-hidden /></button>
          <button type="button" disabled={!mergeOk} title={mergeTitle} onClick={doMerge}>Merge cells</button>
          <button type="button" disabled={!splitOk} title={splitTitle} onClick={doSplit}>Split</button>
          <button type="button" aria-pressed={noteOn} title={noteOn ? 'Remove the note row' : 'Add a note row under the table'} onClick={doNoteToggle}>Note row</button>
          <span>{nr} × {nc}{areaText}</span>
        </div>
      )}
    </div>
  );
}
