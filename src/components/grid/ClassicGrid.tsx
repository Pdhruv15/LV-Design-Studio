import { useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { cellName, STYLE, type SheetEdit, type SheetModel } from '../../docs/sheet';
import { cellKey } from './excelGrid';
import { useExcelGrid, type GridCommands } from './useExcelGrid';
import RowEditDialog from './RowEditDialog';

/** Cell look from the model's style: input, calculated, label row, muted. */
function cellClass(style: string | undefined): string {
  if (!style) return '';
  if (style.startsWith(STYLE.label)) return 'gx-label';
  if (style.startsWith(STYLE.muted)) return 'gx-muted';
  if (style.startsWith(STYLE.calc)) return 'gx-calc';
  return '';
}

/** What buttons outside the grid can do: the grid's key commands, and opening a row's edit dialog. */
export interface ClassicGridHandle {
  cmds: GridCommands;
  /** Opens the edit dialog for this row; false when the row has no editable cell. */
  edit: (y: number) => boolean;
}

/** A form (SheetModel) drawn as the app's own Classic table, with
 * Excel-style keys, paste, selection, copy and fill down (useExcelGrid).
 * Typing commits on Enter / leaving the cell; onEdits validates and applies,
 * returning messages for values that don't fit. */
export default function ClassicGrid({ model, onEdits, onStatus, children, className, rowAction, renderCell, onActive, handle, onCellOpen, marked }: {
  model: SheetModel;
  onEdits: (edits: SheetEdit[]) => { changed: boolean; rejected: string[] };
  onStatus: (m: string) => void;
  children?: ReactNode;
  className?: string;
  /** Optional control at the end of each row (e.g. delete), outside the sheet's cells. */
  rowAction?: (y: number) => ReactNode;
  /** Optional custom content for a non-editable cell (return undefined to render plain text). */
  renderCell?: (y: number, x: number, value: string) => ReactNode | undefined;
  /** Told the row of the active cell whenever it changes (null: none). */
  onActive?: (y: number | null) => void;
  /** Filled with the grid's commands and its row editor, for the ribbon. */
  handle?: MutableRefObject<ClassicGridHandle | null>;
  /** Asked first on a row's double-click, with the cell's row and column; true = handled, the edit dialog stays closed. */
  onCellOpen?: (y: number, x: number) => boolean;
  /** A cell shown selected while the focus is elsewhere: the row another grid belongs to. */
  marked?: { y: number; x: number };
}) {
  const root = useRef<HTMLDivElement>(null);
  const apply = (edits: SheetEdit[]) => {
    if (!edits.length) return;
    const { rejected } = onEdits(edits);
    if (rejected.length) onStatus(`Not applied — ${rejected.slice(0, 3).join('; ')}${rejected.length > 3 ? ` (+${rejected.length - 3} more)` : ''}`);
  };
  const cmds = useExcelGrid(root, apply, onActive && ((p) => onActive(p?.y ?? null)));
  // After every render: a selection made in the grid clears the class.
  useLayoutEffect(() => {
    const td = marked && root.current?.querySelector(`[data-cell="${cellKey(marked.y, marked.x)}"]`)?.closest('td');
    if (!td || td.classList.contains('gx-sel')) return;
    td.classList.add('gx-sel');
    // Taken off again before the next render, so a mark that moves leaves nothing behind.
    return () => td.classList.remove('gx-sel');
  });
  // Row open in the double-click edit dialog, and the column to focus.
  const [editing, setEditing] = useState<{ y: number; x?: number } | null>(null);
  const editable = (y: number) => !!model.data[y]?.some((_, x) => model.editable(y, x));
  if (handle) handle.current = { cmds, edit: (y) => { if (!editable(y)) return false; setEditing({ y }); return true; } };
  const openEdit = (e: React.MouseEvent, y: number) => {
    const el = e.target as HTMLElement;
    const key = (el.closest<HTMLElement>('[data-cell]') ?? el.closest('td')?.querySelector<HTMLElement>('[data-cell]'))?.dataset.cell;
    if (key && onCellOpen?.(y, +key.split(':')[1])) return;
    if (!editable(y)) return;
    setEditing({ y, x: key ? +key.split(':')[1] : undefined });
  };

  // Merged cells: the top-left cell spans, the others are skipped.
  const covered = new Set<string>();
  const span = new Map<string, [number, number]>();
  for (const [name, [cols, rows]] of Object.entries(model.merges)) {
    const m = name.match(/^([A-Z]+)(\d+)$/);
    if (!m) continue;
    const x0 = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    const y0 = Number(m[2]) - 1;
    span.set(cellKey(y0, x0), [cols, rows]);
    for (let y = y0; y < y0 + rows; y++) for (let x = x0; x < x0 + cols; x++) if (y !== y0 || x !== x0) covered.add(cellKey(y, x));
  }

  return (
    <div className={`gx-wrap ${className ?? ''}`} ref={root}>
      <table className="gx">
        <thead>
          {model.groups.some((g) => g.title) && (
            <tr>{model.groups.map((g, i) => <th key={i} colSpan={g.colspan} className={g.title ? 'gx-group' : 'gx-blank'}>{g.title}</th>)}{rowAction && <th className="gx-blank" />}</tr>
          )}
          <tr>{model.cols.map((c, i) => <th key={i} style={{ minWidth: c.width }}>{c.title}</th>)}{rowAction && <th className="gx-act" />}</tr>
        </thead>
        <tbody>
          {model.data.map((row, y) => (
            <tr key={y} onDoubleClick={(e) => openEdit(e, y)}>
              {row.map((v, x) => {
                const k = cellKey(y, x);
                if (covered.has(k)) return null;
                const [cs, rs] = span.get(k) ?? [1, 1];
                const col = model.cols[x];
                const cls = `${cellClass(model.styles[cellName(x, y)])} ${col.align === 'left' ? 'l' : ''}`.trim();
                const value = v === undefined || v === null ? '' : String(v);
                if (!model.editable(y, x)) {
                  const custom = renderCell?.(y, x, value);
                  return <td key={x} colSpan={cs} rowSpan={rs} className={cls} data-cell={k}>{custom !== undefined ? custom : value}</td>;
                }
                return (
                  <td key={x} colSpan={cs} rowSpan={rs} className={`gx-in ${cls}`}>
                    {col.source ? (
                      <select data-cell={k} value={value} onChange={(e) => apply([{ y, x, value: e.target.value }])}>
                        {!(model.choicesAt?.(y, x) ?? col.source).includes(value) && <option value={value}>{value}</option>}
                        {(model.choicesAt?.(y, x) ?? col.source).map((o) => <option key={o} value={o}>{o || '—'}</option>)}
                      </select>
                    ) : (
                      <input
                        key={value}
                        data-cell={k}
                        defaultValue={value}
                        inputMode={typeof v === 'number' ? 'decimal' : undefined}
                        onBlur={(e) => { if (e.target.value !== value) apply([{ y, x, value: e.target.value }]); }}
                        onKeyDown={(e) => { if (e.key === 'Escape') (e.target as HTMLInputElement).value = value; }}
                      />
                    )}
                  </td>
                );
              })}
              {rowAction && <td className="gx-act">{rowAction(y)}</td>}
            </tr>
          ))}
        </tbody>
        {model.totals && (
          <tfoot>
            <tr>{model.totals.map((t, i) => {
              const cs = model.totalSpans?.[i] ?? 1;
              return cs ? <td key={i} colSpan={cs} className={model.totalSpans && model.cols[i].align === 'left' ? `l${cs > 1 && i ? ' m' : ''}` : undefined}>{t}</td> : null;
            })}{rowAction && <td />}</tr>
          </tfoot>
        )}
      </table>
      {children}
      {editing && model.data[editing.y] && (
        <RowEditDialog model={model} y={editing.y} focusX={editing.x} hidden={(y, x) => covered.has(cellKey(y, x))}
          onSave={(edits) => { apply(edits); setEditing(null); }} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
