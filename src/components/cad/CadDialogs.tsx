import { useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { toolAlias } from './cadCommands';
import { EDIT_HELP, EDIT_TITLE, type EditSettings, type EditTool } from './SketchEditPanel';
import { isNumber } from './cadPrompt';
import { badName, cannotDelete, CAD_FONTS, DIM_ARROWS, DIM_TEXT_ALONG, DIM_TEXT_POS, DIM_UNITS, lookOf, newStyleName, STANDARD, type CadDimStyle, type CadFont, type CadMleaderStyle, type CadStyles, type CadTextStyle, type DimArrow, type DimTextAlong, type DimTextPos, type DimUnit } from '../../model/cadStyles';
import { arrowLines, dimOf } from '../../model/cadSketch';
import { mleaderNote, mleaderParts, newMleader } from '../../model/cadMleader';
import { noteBox, noteSegAt } from '../../model/cadMtext';
import { POINT_SHAPES, pointMark, type PointStyle } from '../../model/cadPoints';
import { DATA_TABLE_KINDS, TABLE_MAX, tableCount, type TableScope, type TableSource, type TableSpec } from '../../model/cadTable';
import { askedAttdefs, attdefsOf, attrValue, blockNameError, type CadBlockDef } from '../../model/cadBlocks';
import { cleanTag } from '../../model/cadAttributes';
import { EM_PER_CAP, TEXT_JUSTS, textWidth, type TextJust } from '../../model/cadText';
import { mergeImported, readDxfDimStyles } from '../../model/dxfDimStyles';
import { emptyPurgeSet, findUnused, PURGE_KINDS, purgeAll, purgeCountsOf, purgeSelected, purgeTotalOf, type PurgeKind, type PurgeResult, type PurgeSet } from '../../model/cadPurge';
import type { Project, SketchItem } from '../../types';
import { isButton, isEl, useOwnerWindow } from '../detached/ownerWindow';

/** Design CAD's compact settings dialogs: small, floating near the top-left of the drawing, moved by their title (each
 * remembers its place on this computer), a label and its value on one row, help behind "?". Enter applies and closes;
 * Esc closes with no change. */

type Pos = { left: number; top: number };
const POS = (id: string) => `lvds.cad.dlg.${id}`;
/** A place in the window: a dialog moved off it, or remembered from a larger window, comes back in view. */
const inView = (p: Pos, ow: Window): Pos => ({ left: Math.min(Math.max(0, p.left), Math.max(0, ow.innerWidth - 240)), top: Math.min(Math.max(0, p.top), Math.max(0, ow.innerHeight - 120)) });
const placeOf = (id: string, ow: Window): Pos => { try { const p = JSON.parse(localStorage.getItem(POS(id)) ?? 'null') as Pos | null; if (p && Number.isFinite(p.left) && Number.isFinite(p.top)) return inView(p, ow); } catch { /* not remembered */ } return { left: 12 + (ow.document.querySelector<HTMLElement>('.cad-work > .cad-dock.left')?.offsetWidth ?? 0), top: 12 }; };

/** The dialog's frame: title (dragged to move it), body rows, and ? / Cancel / OK. */
export function CadDialog({ id, title, alias, help, onOk, onClose, okLabel = 'OK', cancelLabel = 'Cancel', okDisabled, okTitle, wide, pages, form, cls, extra, onKeyDown, children }: {
  id: string; title: string; alias?: string; help?: string; onOk: () => void; onClose: () => void; okLabel?: string; cancelLabel?: string; okDisabled?: boolean; okTitle?: string;
  /** A wider dialog (Save As), and buttons before Cancel. */
  wide?: boolean; extra?: ReactNode; children: ReactNode;
  /** A page list on the left and the page on the right (Options, which sets its own width with `cls`): 480 px. */
  pages?: boolean;
  /** A form (Block definition): a narrow label column and the value across the rest, so a row can hold several
   * controls (a button, boxes, options) and grows to fit them. */
  form?: boolean;
  /** One more class, for a dialog's own layout (Dimension style: `dim`). */
  cls?: string;
  /** Called first with each key; a key it has used (`preventDefault`) is not handled further. */
  onKeyDown?: (e: React.KeyboardEvent) => void;
}) {
  const ow = useOwnerWindow();
  const [pos, setPos] = useState<Pos>(() => placeOf(id, ow));
  const [showHelp, setShowHelp] = useState(false);
  const drag = useRef<{ x: number; y: number; at: Pos; to: Pos } | null>(null);
  const keep = (p: Pos) => { try { localStorage.setItem(POS(id), JSON.stringify(p)); } catch { /* not remembered */ } };
  return (
    <div className={`cad-dlg${wide ? ' wide' : ''}${pages ? ' pages' : ''}${form ? ' form' : ''}${cls ? ` ${cls}` : ''}`} role="dialog" aria-label={title} style={pos}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
        else if (e.key === 'Enter' && !(isButton(e.target))) { e.preventDefault(); e.stopPropagation(); onOk(); }
      }}
      onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <div className="cad-dlg-t"
        onPointerDown={(e) => { if (isButton(e.target)) return; drag.current = { x: e.clientX, y: e.clientY, at: pos, to: pos }; e.currentTarget.setPointerCapture?.(e.pointerId); }}
        onPointerMove={(e) => { const d = drag.current; if (d) { d.to = inView({ left: d.at.left + e.clientX - d.x, top: d.at.top + e.clientY - d.y }, ow); setPos(d.to); } }}
        onPointerUp={() => { const d = drag.current; if (d) { drag.current = null; keep(d.to); } }}>
        <b>{title}</b>{alias && <span>{alias}</span>}<i className="sp" />
        <button type="button" aria-label="Close" onClick={onClose}>×</button>
      </div>
      <div className="cad-dlg-rows">{children}</div>
      {showHelp && help && <p className="cad-dlg-help">{help}</p>}
      <div className="cad-dlg-ft">
        {help && <button type="button" className="q" aria-label="Help" aria-pressed={showHelp} onClick={() => setShowHelp(!showHelp)}>?</button>}
        {extra}
        <button type="button" onClick={onClose}>{cancelLabel}</button>
        <button type="button" className="p" disabled={okDisabled} title={okTitle} onClick={onOk}>{okLabel}</button>
      </div>
    </div>
  );
}

/** A row: its label, and the value with its unit. `group`: a row of several controls (a button, boxes, options), named
 * by its label or by the words given: the controls take the width left of the label, wrap, and the row grows to fit
 * them. It is then not a label, since a click anywhere on a label presses the first control in it. */
export function Row({ label, unit, group, children }: { label: string; unit?: string; group?: boolean | string; children: ReactNode }) {
  const body = <><span>{label}</span><span className="cad-dlg-in">{children}{unit && <u>{unit}</u>}</span></>;
  if (!group) return <label className="cad-dlg-r">{body}</label>;
  const name = typeof group === 'string' ? group : label;
  return <div className="cad-dlg-r cad-dlg-g" role={name ? 'group' : undefined} aria-label={name || undefined}>{body}</div>;
}
/** A number box: the text stays as typed and each whole number (0 or more, or any when `signed`) is passed on as it is
 * typed; a part such as "-" or nothing is let be until the box is left. A value set elsewhere (the command line) shows
 * at once. */
export function Num({ label, value, onChange, unit, signed }: { label: string; value: string | number; onChange: (v: string) => void; unit?: string; signed?: boolean }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText((t) => (isNumber(t) && Number(t) === Number(value) ? t : String(value))), [value]);
  const ok = (t: string) => isNumber(t) && (signed || Number(t) >= 0);
  return (
    <Row label={label} unit={unit}>
      <input aria-label={label} inputMode="decimal" autoComplete="off" value={text}
        onChange={(e) => { const t = e.target.value; setText(t); if (ok(t)) onChange(t.trim()); }} onBlur={() => { if (!ok(text)) setText(String(value)); }} />
    </Row>
  );
}
/** A checkbox row; `lead` puts the box first and the label after it, on one line. */
export const Check = ({ label, value, onChange, disabled, lead }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean; lead?: boolean }) => lead
  ? <label className="cad-dlg-r cad-dlg-ck"><input aria-label={label} type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
  : <Row label={label}><input aria-label={label} type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></Row>;

/** The tools with a settings dialog in place of the side panel. */
export const DIALOG_TOOLS: EditTool[] = ['offset', 'fillet', 'chamfer', 'scale', 'mirror', 'array'];

/** Offset, Fillet / Chamfer, Scale, Mirror and Array: the command line's values themselves. A value changed here is
 * used at once (and shows in the prompt); one typed on the command line shows here. OK or Enter closes; Esc, Cancel or ×
 * put back what was changed here. */
export function EditDialog({ tool, settings: s, onPatch, onClose }: { tool: EditTool; settings: EditSettings; onPatch: (p: Partial<EditSettings>) => void; onClose: () => void }) {
  // For Esc: what each value was before it was changed here, and what it was changed to (a value set since on the
  // command line is the command line's, and stays).
  const was = useRef<Partial<EditSettings>>({}), mine = useRef<Partial<EditSettings>>({});
  for (const k of Object.keys(was.current) as (keyof EditSettings)[]) if (s[k] !== mine.current[k]) { delete was.current[k]; delete mine.current[k]; }
  const set = <K extends keyof EditSettings>(k: K) => (v: EditSettings[K]) => {
    if (!(k in was.current)) was.current = { ...was.current, [k]: s[k] };
    mine.current = { ...mine.current, [k]: v };
    onPatch({ [k]: v } as Partial<EditSettings>);
  };
  const n = (v: string, d: number) => (v.trim() !== '' && Number.isFinite(Number(v)) ? Math.max(1, Math.round(Number(v))) : d);
  return (
    <CadDialog id={tool === 'chamfer' ? 'fillet' : tool} title={EDIT_TITLE[tool]} alias={toolAlias(tool)} help={EDIT_HELP[tool]} onOk={onClose} onClose={() => { onPatch(was.current); onClose(); }}>
      {tool === 'offset' && <>
        <Num label="Distance" unit="m" value={s.offset} onChange={set('offset')} />
        <Check label="Through point" value={s.through} onChange={set('through')} />
        <Check label="Erase source" value={s.erase} onChange={set('erase')} />
        <Row label="Layer"><select aria-label="Layer" value={s.layer} onChange={(e) => set('layer')(e.target.value as EditSettings['layer'])}><option value="source">Source</option><option value="current">Current</option></select></Row>
      </>}
      {tool === 'fillet' && <Num label="Radius" unit="m" value={s.radius} onChange={set('radius')} />}
      {tool === 'chamfer' && <><Num label="First distance" unit="m" value={s.d1} onChange={set('d1')} /><Num label="Second distance" unit="m" value={s.d2} onChange={set('d2')} /></>}
      {(tool === 'fillet' || tool === 'chamfer') && <Row label="Trim"><select aria-label="Trim" value={s.trim ? 'yes' : 'no'} onChange={(e) => set('trim')(e.target.value === 'yes')}><option value="yes">Yes</option><option value="no">No</option></select></Row>}
      {tool === 'scale' && <Num label="Factor" unit="×" value={s.factor} onChange={set('factor')} />}
      {tool === 'mirror' && <Check label="Erase source" value={!s.keep} onChange={(v) => set('keep')(!v)} />}
      {tool === 'array' && <>
        <div className="cad-dlg-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={!s.polar} onClick={() => set('polar')(false)}>Rectangular</button>
          <button type="button" role="tab" aria-selected={s.polar} onClick={() => set('polar')(true)}>Polar</button>
        </div>
        {s.polar ? <>
          <Num label="Number" value={s.n} onChange={set('n')} />
          <Num label="Angle to fill" unit="°" signed value={s.angle} onChange={set('angle')} />
          <Check label="Rotate items" value={s.rotate} onChange={set('rotate')} />
        </> : <>
          <Num label="Rows" value={s.rows} onChange={set('rows')} />
          <Num label="Columns" value={s.cols} onChange={set('cols')} />
          <Num label="Row spacing" unit="m" signed value={s.dy} onChange={set('dy')} />
          <Num label="Column spacing" unit="m" signed value={s.dx} onChange={set('dx')} />
          <Check label="Associative (later)" value={false} disabled onChange={() => {}} />
        </>}
        <ArrayPreview polar={s.polar} rows={n(s.rows, 2)} cols={n(s.cols, 3)} count={n(s.n, 6)} angle={Number(s.angle) || 360} />
      </>}
    </CadDialog>
  );
}

/** A small picture of the array's count: the grid of rows × columns, or the items round the centre. */
function ArrayPreview({ polar, rows, cols, count, angle }: { polar: boolean; rows: number; cols: number; count: number; angle: number }) {
  const total = polar ? count : rows * cols;
  if (polar) {
    const full = Math.abs(Math.abs(angle) - 360) < 1e-9, k = Math.min(count, 24), step = ((angle * Math.PI) / 180) / (full ? k : Math.max(1, k - 1));
    return (
      <div className="cad-dlg-prev" aria-label={`${total} in all`}>
        <svg viewBox="-22 -22 44 44" width="44" height="44" aria-hidden="true">{Array.from({ length: k }, (_, i) => <rect key={i} x={16 * Math.cos(step * i) - 2.5} y={-16 * Math.sin(step * i) - 2.5} width="5" height="5" fill="none" stroke="currentColor" />)}</svg>
        <small>{total} in all</small>
      </div>
    );
  }
  const r = Math.min(rows, 6), c = Math.min(cols, 10);
  return (
    <div className="cad-dlg-prev" aria-label={`${total} in all`}>
      <span className="cad-dlg-grid" style={{ gridTemplateColumns: `repeat(${c}, 8px)` }}>{Array.from({ length: r * c }, (_, i) => <i key={i} />)}</span>
      <small>{rows} × {cols} = {total} in all</small>
    </div>
  );
}

/** The list of styles with New, Delete and Set current (and `more` buttons after them), and the selected style's fields. */
function StyleList<T extends { name: string }>({ draft, sel, onSel, onDraft, make, err, more }: {
  draft: CadStyles<T>; sel: string; onSel: (name: string) => void; onDraft: (d: CadStyles<T>) => void; make: (from: T, name: string) => T; err: (m: string | undefined) => void;
  more?: ReactNode;
}) {
  const one = draft.styles.find((x) => x.name === sel) ?? draft.styles[0];
  return (
    <>
      <div className="cad-dlg-list" role="listbox" aria-label="Styles">
        {draft.styles.map((x) => (
          <button key={x.name} type="button" role="option" aria-selected={x.name === one.name} onClick={() => { onSel(x.name); err(undefined); }}>
            <span>{x.name}</span>{x.name === draft.current && <small>current</small>}
          </button>
        ))}
      </div>
      <div className="cad-dlg-btns">
        <button type="button" onClick={() => { const name = newStyleName(draft.styles.map((x) => x.name)); onDraft({ ...draft, styles: [...draft.styles, make(one, name)] }); onSel(name); err(undefined); }}>New</button>
        <button type="button" onClick={() => { const why = cannotDelete(draft, one.name); err(why); if (!why) { onDraft({ ...draft, styles: draft.styles.filter((x) => x.name !== one.name) }); onSel(draft.current); } }}>Delete</button>
        <button type="button" disabled={one.name === draft.current} onClick={() => onDraft({ ...draft, current: one.name })}>Set current</button>
        {more}
      </div>
    </>
  );
}

/** Renames the selected style as it is typed (Standard keeps its name; names stay unique). */
function NameRow<T extends { name: string }>({ draft, sel, onRename, err }: { draft: CadStyles<T>; sel: string; onRename: (to: string) => void; err: (m: string | undefined) => void }) {
  const [v, setV] = useState(sel);
  useEffect(() => setV(sel), [sel]);
  return (
    <Row label="Name"><input aria-label="Style name" value={v} disabled={sel === STANDARD}
      onChange={(e) => { const to = e.target.value; setV(to); const why = badName(draft, sel, to); err(why); if (!why && to.trim() !== sel) onRename(to.trim()); }}
      onBlur={() => { if (badName(draft, sel, v)) { setV(sel); err(undefined); } }} /></Row>
  );
}
const renamed = <T extends { name: string }>(d: CadStyles<T>, from: string, to: string): CadStyles<T> =>
  ({ styles: d.styles.map((x) => (x.name === from ? { ...x, name: to } : x)), current: d.current === from ? to : d.current });

/** A style dialog's top: the styles and their buttons (and `more`) on the left; the selected one's name, its preview on
 * paper and a line under it on the right. The line names the part `mark` is, or else gives `note`. */
function StyleTop<T extends { name: string }>({ draft, sel, onSel, onDraft, err, more, preview, mark, note }: {
  draft: CadStyles<T>; sel: string; onSel: (name: string) => void; onDraft: (d: CadStyles<T>) => void; err: (m: string | undefined) => void;
  more?: ReactNode; preview: ReactNode; mark?: string; note?: string;
}) {
  return (
    <div className="cad-dlg-top">
      <div><StyleList draft={draft} sel={sel} onSel={onSel} onDraft={onDraft} make={(from, name) => ({ ...from, name })} err={err} more={more} /></div>
      <div>
        <NameRow draft={draft} sel={sel} onRename={(to) => { onDraft(renamed(draft, sel, to)); onSel(to); }} err={err} />
        {preview}
        {mark ? <p className="cad-dlg-cap on">{mark}</p> : note ? <p className="cad-dlg-cap" role="note">{note}</p> : <p className="cad-dlg-cap" />}
      </div>
    </div>
  );
}

/** The part of a style's preview that the value with the cursor, or else the row under the mouse, changes: `at` wraps a
 * row with its part, and the rows' container takes `body`. */
function useMarks<P extends string>() {
  const [hover, setHover] = useState<{ part: P; label: string }>();
  const [focus, setFocus] = useState<{ part: P; label: string }>();
  const of = (t: EventTarget | null) => {
    const el = isEl(t) ? t.closest('[data-part]') : null;
    return el ? { part: el.getAttribute('data-part') as P, label: el.querySelector('.cad-dlg-r > span')?.textContent ?? '' } : undefined;
  };
  return {
    mark: focus ?? hover,
    at: (part: P, row: ReactNode) => <div data-part={part}>{row}</div>,
    body: {
      onPointerOver: (e: PointerEvent) => { const m = of(e.target); setHover((h) => (h?.part === m?.part && h?.label === m?.label ? h : m)); },
      onPointerLeave: () => setHover(undefined),
      onFocus: (e: FocusEvent) => setFocus(of(e.target)),
      onBlur: () => setFocus(undefined)
    }
  };
}

/** STYLE: the project's text styles. */
export function TextStyleDialog({ styles, annoMm, onSave, onClose }: { styles: CadStyles<CadTextStyle>; annoMm: number; onSave: (s: CadStyles<CadTextStyle>) => void; onClose: () => void }) {
  const [d, setD] = useState(styles);
  const [sel, setSel] = useState(styles.current);
  const [msg, setMsg] = useState<string>();
  const one = d.styles.find((x) => x.name === sel) ?? d.styles[0];
  const patch = (p: Partial<CadTextStyle>) => setD({ ...d, styles: d.styles.map((x) => (x.name === one.name ? { ...x, ...p } : x)) });
  const { mark, at, body } = useMarks<TextPart>();
  return (
    <CadDialog id="style" title="Text style" alias="STYLE" wide cls="styles" onOk={() => onSave(d)} onClose={onClose}
      help={`Text takes the current style. Height 0 asks each time (starting at ${annoMm} mm, the annotation text height). Fonts: those that print the same on the sheets and in Save DXF.`}>
      <StyleTop draft={d} sel={one.name} onSel={setSel} onDraft={setD} err={setMsg} preview={<TextPreview s={one} annoMm={annoMm} mark={mark?.part} />}
        mark={mark?.label} note={one.heightMm > 0 ? undefined : `Asked each time, from ${annoMm} mm`} />
      <div className="cad-dlg-body" {...body}>
        {at('text', <Row label="Font"><select aria-label="Font" value={one.font} onChange={(e) => patch({ font: e.target.value as CadFont })}>{CAD_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}</select></Row>)}
        {at('height', <Num label="Height" unit="mm" value={one.heightMm} onChange={(v) => patch({ heightMm: Number(v) })} />)}
      </div>
      {msg && <p className="cad-dlg-help" role="alert">{msg}</p>}
    </CadDialog>
  );
}

/** DIMSTYLE: the project's dimension styles. */
export function DimStyleDialog({ styles, asBefore, onSave, onClose }: {
  styles: CadStyles<CadDimStyle>;
  /** Standard not changed yet: it draws as before (sizes from each dimension's length) until it is. */
  asBefore: boolean;
  onSave: (s: CadStyles<CadDimStyle>) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(styles);
  const [sel, setSel] = useState(styles.current);
  const [tab, setTab] = useState<DimTab>('lines');
  const [msg, setMsg] = useState<string>();
  const [note, setNote] = useState<string>();
  const { mark, at, body } = useMarks<DimPart>();
  const fileRef = useRef<HTMLInputElement>(null);
  const one = d.styles.find((x) => x.name === sel) ?? d.styles[0];
  const patch = (p: Partial<CadDimStyle>) => setD({ ...d, styles: d.styles.map((x) => (x.name === one.name ? { ...x, ...p } : x)) });
  const mm = (k: keyof CadDimStyle, label: string) => <Num label={label} unit="mm" value={one[k] as number} onChange={(v) => patch({ [k]: Number(v) })} />;
  const check = (k: 'textFlat' | 'trimZeros' | 'comma', label: string) => <Check label={label} value={one[k]} onChange={(v) => patch({ [k]: v })} />;
  const arrows = (label: string, value: string, set: (v: string) => void, same?: boolean) => (
    <Row label={label}><ArrowSwatch kind={value === 'same' ? one.arrow : (value as DimArrow)} /><select aria-label={label} value={value} onChange={(e) => set(e.target.value)}>{same && <option value="same">As first</option>}{DIM_ARROWS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Row>
  );
  const hide = (k: 'hideExt1' | 'hideExt2', n: 1 | 2) => <label><input aria-label={`Hide extension line ${n}`} type="checkbox" checked={one[k]} onChange={(e) => patch({ [k]: e.target.checked })} />Line {n}</label>;
  const standardAsBefore = asBefore && one.name === STANDARD && JSON.stringify(one) === JSON.stringify(styles.styles.find((x) => x.name === STANDARD));
  const importFile = async (f: File) => {
    try {
      const got = readDxfDimStyles(await f.text());
      if (!got.styles.length) { setNote(undefined); setMsg(`${f.name} has no dimension styles.`); return; }
      const added = mergeImported(d.styles.map((x) => x.name), got.styles.map((x) => x.style), f.name);
      setD({ ...d, styles: [...d.styles, ...added] });
      const cur = got.current ? added[got.styles.findIndex((x) => x.style.name === got.current)] : undefined;
      setSel((cur ?? added[0]).name);
      const notes = got.styles.flatMap((x, i) => x.notes.map((n) => `${added[i].name}: ${n}`));
      setMsg(undefined);
      setNote(`Imported ${added.length} style${added.length === 1 ? '' : 's'} from ${f.name}: ${added.map((x) => x.name).join(', ')}.${notes.length ? ` ${notes.join('; ')}.` : ''} OK keeps them.`);
    } catch (e) { setNote(undefined); setMsg((e as Error).message); }
  };
  return (
    <CadDialog id="dimstyle" title="Dimension style" alias="DIMSTYLE" wide cls="styles dim" onOk={() => onSave(d)} onClose={onClose} help={DIM_HELP[tab] + (standardAsBefore ? ` ${AS_BEFORE}` : '')}>
      <StyleTop draft={d} sel={one.name} onSel={setSel} onDraft={setD} err={setMsg} preview={<DimPreview s={one} mark={mark?.part} />}
        mark={mark?.label} note={standardAsBefore ? 'Draws as before until changed' : undefined}
        more={<>
          <button type="button" onClick={() => fileRef.current?.click()}>Import DXF…</button>
          <input ref={fileRef} type="file" accept=".dxf" hidden aria-label="Import dimension styles" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
        </>} />
      <div className="cad-dlg-tabs" role="tablist" aria-label="Dimension style">
        {DIM_TABS.map((x) => <button key={x.k} type="button" role="tab" aria-selected={tab === x.k} onClick={() => setTab(x.k)}>{x.label}</button>)}
      </div>
      <div className="cad-dlg-body" {...body}>
        {tab === 'lines' && <>
          <div className="cad-dlg-sec">Arrows</div>
          {at('arrow', arrows('Arrow', one.arrow, (v) => patch({ arrow: v as DimArrow })))}
          {at('arrow2', arrows('Second arrow', one.arrow2, (v) => patch({ arrow2: v as CadDimStyle['arrow2'] }), true))}
          {at('arrow', mm('arrowMm', 'Arrow size'))}
          <div className="cad-dlg-sec">Extension lines</div>
          {at('off', mm('offsetMm', 'Offset from origin'))}
          {at('ext', mm('extendMm', 'Extend beyond dimension line'))}
          {at('extline', <Row label="Hide extension lines" group>{hide('hideExt1', 1)}{hide('hideExt2', 2)}</Row>)}
          <div className="cad-dlg-sec">Dimension line</div>
          {at('dle', mm('dleMm', 'Extend past extension lines'))}
        </>}
        {tab === 'text' && <>
          <div className="cad-dlg-sec">Text</div>
          {at('text', mm('textMm', 'Text height'))}
          {at('gap', mm('gapMm', 'Gap from line'))}
          <div className="cad-dlg-sec">Placement</div>
          {at('text', <Row label="Vertical"><select aria-label="Vertical" value={one.textPos} onChange={(e) => patch({ textPos: e.target.value as DimTextPos })}>{DIM_TEXT_POS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Row>)}
          {at('text', <Row label="Along the line"><select aria-label="Along the line" value={one.textAlong} onChange={(e) => patch({ textAlong: e.target.value as DimTextAlong })}>{DIM_TEXT_ALONG.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Row>)}
          {at('text', check('textFlat', 'Text always horizontal'))}
        </>}
        {tab === 'units' && <>
          <div className="cad-dlg-sec">Length</div>
          {at('text', <Row label="Unit"><select aria-label="Unit" value={one.unit} onChange={(e) => patch({ unit: e.target.value as DimUnit })}>{DIM_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></Row>)}
          {at('text', <Num label="Decimal places" value={one.decimals} onChange={(v) => patch({ decimals: Math.min(4, Math.round(Number(v))) })} />)}
          {at('text', <Num label="Round to (0 = off)" unit={one.unit} value={one.round} onChange={(v) => patch({ round: Number(v) })} />)}
          {at('text', <Num label="Measurement scale" unit="×" value={one.scale} onChange={(v) => { if (Number(v) > 0) patch({ scale: Number(v) }); }} />)}
          <div className="cad-dlg-sec">Written as</div>
          {at('text', check('trimZeros', 'Drop trailing zeros'))}
          {at('text', check('comma', 'Decimal comma'))}
          {at('text', <Row label="Prefix · suffix" group="Prefix and suffix">
            <input aria-label="Prefix" value={one.prefix} onChange={(e) => patch({ prefix: e.target.value })} />
            <input aria-label="Suffix" value={one.suffix} placeholder=" m" onChange={(e) => patch({ suffix: e.target.value })} />
          </Row>)}
        </>}
      </div>
      {note && <p className="cad-dlg-help" role="status">{note}</p>}
      {msg && <p className="cad-dlg-help" role="alert">{msg}</p>}
    </CadDialog>
  );
}

type DimTab = 'lines' | 'text' | 'units';
/** What a row changes in the preview: the arrowheads (the second end's only), the gap at the points measured, the
 * extension lines past the dimension line or whole, the dimension line past them, the text, or the gap under it. */
type DimPart = 'arrow' | 'arrow2' | 'off' | 'ext' | 'extline' | 'dle' | 'text' | 'gap';
const AS_BEFORE = 'Standard draws as before (sizes follow each dimension\'s length) until it is changed.';
const DIM_TABS: { k: DimTab; label: string }[] = [{ k: 'lines', label: 'Lines & arrows' }, { k: 'text', label: 'Text' }, { k: 'units', label: 'Units' }];
const DIM_HELP: Record<DimTab, string> = {
  lines: 'New dimensions take the current style; sizes are paper mm at the annotation scale. Dimensions drawn before keep their look. Import DXF reads the dimension styles of a drawing from another CAD program.',
  text: 'Outside: over the line on the side away from the points, as before. Above and below are as the text reads; centred breaks the line round it.',
  units: 'The length measured, in the unit, times the measurement scale; rounded to the step (in the unit) when set. Prefix and suffix are written before and after it.'
};

type MlTab = 'format' | 'structure' | 'content';
const ML_TABS: { k: MlTab; label: string }[] = [{ k: 'format', label: 'Leader format' }, { k: 'structure', label: 'Leader structure' }, { k: 'content', label: 'Content' }];
const ML_HELP: Record<MlTab, string> = {
  format: 'New multileaders take the current style; sizes are paper mm at the annotation scale. Multileaders drawn before keep their look.',
  structure: 'The landing is the short level line between where the leaders meet and the words (0 length: none).',
  content: 'Notes: the words are typed in the note editor. None: the leaders only. Text height 0 takes the annotation text height. A style with the circuit fill-in starts the words with the board and circuit of the device at the arrowhead.'
};

/** MLEADERSTYLE: the project's multileader styles. */
export function MleaderStyleDialog({ styles, annoMm, onSave, onClose }: {
  styles: CadStyles<CadMleaderStyle>;
  /** The annotation text height (paper mm), taken when a style's own is 0. */
  annoMm: number;
  onSave: (s: CadStyles<CadMleaderStyle>) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(styles);
  const [sel, setSel] = useState(styles.current);
  const [tab, setTab] = useState<MlTab>('format');
  const [msg, setMsg] = useState<string>();
  const one = d.styles.find((x) => x.name === sel) ?? d.styles[0];
  const patch = (p: Partial<CadMleaderStyle>) => setD({ ...d, styles: d.styles.map((x) => (x.name === one.name ? { ...x, ...p } : x)) });
  const mm = (k: 'arrowMm' | 'landingMm' | 'textMm' | 'gapMm', label: string) => <Num label={label} unit="mm" value={one[k]} onChange={(v) => patch({ [k]: Number(v) })} />;
  const { mark, at, body } = useMarks<MlPart>();
  return (
    <CadDialog id="mleaderstyle" title="Multileader style" alias="MLEADERSTYLE" wide cls="styles ml" onOk={() => onSave(d)} onClose={onClose} help={ML_HELP[tab]}>
      <StyleTop draft={d} sel={one.name} onSel={setSel} onDraft={setD} err={setMsg} preview={<MleaderPreview s={one} annoMm={annoMm} mark={mark?.part} />} mark={mark?.label} />
      <div className="cad-dlg-tabs" role="tablist" aria-label="Multileader style">
        {ML_TABS.map((x) => <button key={x.k} type="button" role="tab" aria-selected={tab === x.k} onClick={() => setTab(x.k)}>{x.label}</button>)}
      </div>
      <div className="cad-dlg-body" {...body}>
        {tab === 'format' && <>
          {at('arrow', <Row label="Arrowhead"><ArrowSwatch kind={one.arrow} /><select aria-label="Arrowhead" value={one.arrow} onChange={(e) => patch({ arrow: e.target.value as DimArrow })}>{DIM_ARROWS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select></Row>)}
          {at('arrow', mm('arrowMm', 'Arrow size'))}
        </>}
        {tab === 'structure' && <>
          {at('landing', <Check label="Landing" value={one.landing} onChange={(v) => patch({ landing: v })} />)}
          {at('landing', mm('landingMm', 'Landing length'))}
        </>}
        {tab === 'content' && <>
          {at('text', <Row label="Content"><select aria-label="Content" value={one.content} onChange={(e) => patch({ content: e.target.value as CadMleaderStyle['content'] })}><option value="note">Notes</option><option value="none">None</option></select></Row>)}
          {at('text', mm('textMm', 'Text height (0 = annotation height)'))}
          {at('gap', mm('gapMm', 'Gap'))}
          {at('frame', <Check label="Frame" value={one.frame} onChange={(v) => patch({ frame: v })} />)}
          {at('text', <Check lead label="Fill in the circuit of the device at the arrowhead" value={one.circuit} onChange={(v) => patch({ circuit: v })} />)}
        </>}
      </div>
      {msg && <p className="cad-dlg-help" role="alert">{msg}</p>}
    </CadDialog>
  );
}

/** What a row of the Multileader style dialog changes in the preview: the arrowheads, the landing, the words, the gap
 * before them, or the frame round them. */
type MlPart = 'arrow' | 'landing' | 'text' | 'gap' | 'frame';
/** What a row of the Text style dialog changes in the preview: the text, or its height (the capitals). */
type TextPart = 'text' | 'height';

/** A view of paper mm (svg y down) at 3 px a millimetre in the 186 × 102 preview, centred on the box given and zoomed
 * out when that is larger. */
const paperView = (x0: number, y0: number, x1: number, y1: number, pad = 3) => {
  const k = Math.max(1, (x1 - x0 + 2 * pad) / 62, (y1 - y0 + 2 * pad) / 34), w = 62 * k, h = 34 * k;
  return `${((x0 + x1 - w) / 2).toFixed(2)} ${((y0 + y1 - h) / 2).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`;
};

/** The selected style at paper size, black on white: two leaders to a landing and the words "L1-03", the part `mark`
 * changes in gold. Text size and colour are inline styles here and in the other previews, so the app's `svg text` rule
 * (11 px, the theme's text colour) does not replace them. */
function MleaderPreview({ s, annoMm, mark }: { s: CadMleaderStyle; annoMm: number; mark?: MlPart }) {
  const note = [{ runs: [{ s: 'L1-03' }] }];
  const it: SketchItem = { id: 'preview', ...newMleader([0, 0], [20, -8], s.content === 'note' ? note : undefined, s, 1, '', annoMm), pts: [[20, -8], [0, 0], [0, -16]] };
  const parts = mleaderParts(it), n = mleaderNote(it), P = (q: Pt) => `${q[0].toFixed(2)} ${(-q[1]).toFixed(2)}`;
  const path = (segs: [Pt, Pt][]) => segs.map(([a, c]) => `M${P(a)}L${P(c)}`).join('');
  const segs = [...parts.legs, ...(parts.landing ? [parts.landing] : []), ...parts.arrows];
  const b = n ? noteBox(n) : undefined;
  const words = b ? b.lines.flatMap((line) => line.segs.map((seg) => ({ key: `${line.y}-${seg.x}`, at: noteSegAt(b, line, seg), seg }))) : [];
  const frame = parts.frame ? `M${parts.frame.map(P).join('L')}Z` : '';
  // Where the words start, and where the landing (or the leaders) ends before them: the gap.
  const end = (parts.landing ?? [it.pts[0], it.pts[0]]).reduce((a, c) => (c[0] > a[0] ? c : a));
  const marked: [Pt, Pt][] = mark === 'arrow' ? parts.arrows : mark === 'landing' && parts.landing ? [parts.landing] : [];
  const pts = [...segs.flat(), ...(parts.frame ?? []), ...words.flatMap((w) => [w.at, [w.at[0] + textWidth(w.seg.s, w.seg.h), w.at[1] + w.seg.h] as Pt])];
  const view = paperView(Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => -q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => -q[1])));
  return (
    <div className="cad-dlg-prev" aria-label="Preview">
      <svg viewBox={view} width="186" height="102" aria-hidden="true" style={{ background: 'white' }}>
        <path d={path(segs) + frame} fill="none" stroke="black" strokeWidth="0.25" />
        {marked.length > 0 && <><path d={path(marked)} fill="none" stroke={MARK} strokeOpacity="0.2" strokeWidth="2" strokeLinecap="round" /><path d={path(marked)} fill="none" stroke={MARK} strokeWidth="0.5" /></>}
        {mark === 'frame' && frame && <path d={frame} fill="none" stroke={MARK} strokeWidth="0.5" />}
        {mark === 'gap' && words[0] && <path d={`M${P([end[0], words[0].at[1] + words[0].seg.h / 2])}L${P([words[0].at[0], words[0].at[1] + words[0].seg.h / 2])}`} stroke={MARK} strokeOpacity="0.35" strokeWidth={words[0].seg.h.toFixed(2)} />}
        {words.map((w) => <text key={w.key} x={w.at[0].toFixed(2)} y={(-w.at[1]).toFixed(2)} style={{ fontSize: +(w.seg.h * EM_PER_CAP).toFixed(2), fill: mark === 'text' ? MARK : 'black' }}>{w.seg.s}</text>)}
      </svg>
    </div>
  );
}

const TEXT_SAMPLE = 'AaBb 123';
/** The selected text style at paper size, black on white: a sample on its baseline and capital line (grey), with its
 * height marked at the left; the part `mark` changes in gold. Height 0 shows the annotation text height. */
function TextPreview({ s, annoMm, mark }: { s: CadTextStyle; annoMm: number; mark?: TextPart }) {
  const h = s.heightMm > 0 ? s.heightMm : annoMm, w = textWidth(TEXT_SAMPLE, h), t = Math.max(0.6, h * 0.2);
  const bar = `M-3 0V${-h}M${-3 - t} 0H${-3 + t}M${-3 - t} ${-h}H${-3 + t}`;
  return (
    <div className="cad-dlg-prev" aria-label={`Preview: ${TEXT_SAMPLE}, ${h} mm`}>
      <svg viewBox={paperView(-3 - t, -h, w + 1, h * 0.25)} width="186" height="102" aria-hidden="true" style={{ background: 'white' }}>
        <path d={`M-1 0H${(w + 1).toFixed(2)}M-1 ${-h}H${(w + 1).toFixed(2)}`} stroke={GUIDE} strokeWidth="0.15" />
        {mark === 'height' && <path d={bar} fill="none" stroke={MARK} strokeOpacity="0.2" strokeWidth="2" strokeLinecap="round" />}
        <path d={bar} fill="none" stroke={mark === 'height' ? MARK : 'black'} strokeWidth={mark === 'height' ? 0.5 : 0.25} />
        <text x="0" y="0" style={{ fontSize: +(h * EM_PER_CAP).toFixed(3), fill: mark === 'text' ? MARK : 'black', fontFamily: s.font }}>{TEXT_SAMPLE}</text>
      </svg>
    </div>
  );
}

type Pt = [number, number];
/** The light theme's gold (--acc): it reads on the previews' white paper in every theme. */
const MARK = '#875800';
/** The grey of what a preview draws behind the style: a room's walls, a text's baseline and capital line. */
const GUIDE = '#9a9a9a';
/** The preview's dimensions (paper mm): a room's corner, 3.20 m along its top wall with the line above it, and 1.80 m
 * up its left wall with the line to the left, its text reading from the right (the points measured, then where the
 * line runs). */
const PREVIEW_DIMS: [Pt, Pt, Pt][] = [[[0, 0], [32, 0], [16, 6]], [[0, -18], [0, 0], [-6, -9]]];

/** The selected style at paper size, black on white as on the sheets (the text's capitals at its height). The part of
 * it `mark` changes is drawn in gold over a faint band: worked out here from the points placed, the way
 * `dimensionLines` places them, as its lines come as one list. */
function DimPreview({ s, mark }: { s: CadDimStyle; mark?: DimPart }) {
  const h = s.textMm > 0 ? s.textMm : 2.5, look = lookOf(s, 1);
  const P = (q: Pt) => `${q[0].toFixed(2)} ${(-q[1]).toFixed(2)}`, path = (segs: [Pt, Pt][]) => segs.map(([a, b]) => `M${P(a)}L${P(b)}`).join('');
  const marked: [Pt, Pt][] = [], hidden: [Pt, Pt][] = [], bands: { a: Pt; b: Pt; w: number }[] = [];
  const dims = PREVIEW_DIMS.map((pts) => {
    const g = dimOf({ id: 'preview', kind: 'dim', layer: '', pts, look, h }, 0.1);
    const [p1, p2, at] = pts, len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const u: Pt = [(p2[0] - p1[0]) / len, (p2[1] - p1[1]) / len], n: Pt = [-u[1], u[0]];
    const off = (at[0] - p1[0]) * n[0] + (at[1] - p1[1]) * n[1], o: Pt = off < 0 ? [-n[0], -n[1]] : n; // o: from the points to the line
    const at2 = (q: Pt, a: number, b: number): Pt => [q[0] + u[0] * a + n[0] * b, q[1] + u[1] * a + n[1] * b];
    const go = (q: Pt, k: number): Pt => [q[0] + o[0] * k, q[1] + o[1] * k];
    const ends: [Pt, Pt][] = [[p1, at2(p1, 0, off)], [p2, at2(p2, 0, off)]], gap = Math.min(look.off, Math.abs(off));
    if (mark === 'arrow') marked.push(...arrowLines(look.arrow, ends[0][1], 1, look.size, at2));
    if (mark === 'arrow' || mark === 'arrow2') marked.push(...arrowLines(look.arrow2 ?? look.arrow, ends[1][1], -1, look.size, at2));
    ends.forEach(([p, q], i) => {
      if (mark === 'off') marked.push([p, go(p, gap)]);
      if (mark === 'ext') marked.push([q, go(q, look.ext)]);
      if (mark === 'extline') ((i === 0 ? s.hideExt1 : s.hideExt2) ? hidden : marked).push([go(p, gap), go(q, look.ext)]);
    });
    if (mark === 'dle' && s.dleMm > 0) marked.push([at2(ends[0][1], -s.dleMm, 0), ends[0][1]], [ends[1][1], at2(ends[0][1], len + s.dleMm, 0)]);
    if (mark === 'gap') {
      const along = (g.text[0] - ends[0][1][0]) * u[0] + (g.text[1] - ends[0][1][1]) * u[1];
      bands.push({ a: at2(ends[0][1], along, 0), b: g.text, w: textWidth(g.label, h) });
    }
    return g;
  });
  const halo = [...marked, ...hidden];
  return (
    <div className="cad-dlg-prev" aria-label={`Preview: ${dims[0].label}`}>
      <svg viewBox="-19.25 -13 62 34" width="186" height="102" aria-hidden="true" style={{ background: 'white' }}>
        <path d="M0 18V0H32V18" fill="none" stroke={GUIDE} strokeWidth="0.25" />
        {halo.length > 0 && <path d={path(halo)} fill="none" stroke={MARK} strokeOpacity="0.2" strokeWidth="2" strokeLinecap="round" />}
        {bands.map((b, i) => <path key={i} d={`M${P(b.a)}L${P(b.b)}`} stroke={MARK} strokeOpacity="0.35" strokeWidth={b.w.toFixed(2)} />)}
        <path d={dims.map((g) => path(g.lines)).join('')} fill="none" stroke="black" strokeWidth="0.25" />
        {marked.length > 0 && <path d={path(marked)} fill="none" stroke={MARK} strokeWidth="0.5" />}
        {hidden.length > 0 && <path d={path(hidden)} fill="none" stroke={MARK} strokeWidth="0.4" strokeDasharray="1 0.8" />}
        {dims.map((g, i) => {
          const x = g.text[0].toFixed(2), y = (-g.text[1]).toFixed(2);
          return <text key={i} x={x} y={y} style={{ fontSize: h * EM_PER_CAP, fill: mark === 'text' ? MARK : 'black' }} textAnchor="middle" transform={g.angle ? `rotate(${((-g.angle * 180) / Math.PI).toFixed(2)} ${x} ${y})` : undefined}>{g.label}</text>;
        })}
      </svg>
    </div>
  );
}

/** The arrow chosen, beside its list: a short dimension line ending at an extension line, black on white. */
function ArrowSwatch({ kind }: { kind: DimArrow }) {
  const at2 = (q: Pt, a: number, b: number): Pt => [q[0] + a, q[1] + b];
  const segs: [Pt, Pt][] = [[[15, 2], [15, 14]], [[2, 8], [15, 8]], ...arrowLines(kind, [15, 8], -1, 7, at2)];
  return (
    <svg className="cad-dlg-sw" viewBox="0 0 20 16" width="20" height="16" aria-hidden="true" style={{ background: 'white' }}>
      <path d={segs.map(([a, b]) => `M${a[0].toFixed(2)} ${a[1].toFixed(2)}L${b[0].toFixed(2)} ${b[1].toFixed(2)}`).join('')} fill="none" stroke="black" strokeWidth="0.75" />
    </svg>
  );
}

/** A point shape as a small picture for the Point style dialog. */
function PointGlyph({ mode }: { mode: number }) {
  const mk = pointMark(mode), r = 7, c = 10;
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
      {mk.lines.map(([a, b], i) => <line key={i} x1={c + a[0] * r} y1={c - a[1] * r} x2={c + b[0] * r} y2={c - b[1] * r} stroke="currentColor" strokeWidth="1.2" />)}
      {mk.circle && <circle cx={c} cy={c} r={r} fill="none" stroke="currentColor" strokeWidth="1.2" />}
      {mk.dot && <circle cx={c} cy={c} r="1.6" fill="currentColor" />}
    </svg>
  );
}

/** PTYPE: how drawn points are shown: one of twenty shapes, and a size relative to the screen or in drawing units
 * (S8 of the Design CAD 2D gap plan). */
export function PointStyleDialog({ style, onSave, onClose }: { style: PointStyle; onSave: (s: PointStyle) => void; onClose: () => void }) {
  const [d, setD] = useState(style);
  const [size, setSize] = useState(String(style.size));
  const ok = () => { const n = Number(size.replace(',', '.')); onSave({ ...d, size: n > 0 ? n : style.size }); };
  return (
    <CadDialog id="ptype" title="Point style" alias="PTYPE" onOk={ok} onClose={onClose}
      help="Every drawn point (POINT, DIVIDE, MEASURE) is shown and printed with this shape. Size relative to screen: a percentage of the view's height, so points keep their size as you zoom (2 mm across on the sheets). Size in absolute units: drawing units, so they scale with the plan. Saved to DXF / DWG as PDMODE and PDSIZE.">
      <div className="cad-ptype-grid" role="radiogroup" aria-label="Point shape">
        {POINT_SHAPES.map((s) => (
          <button key={s.id} type="button" role="radio" aria-checked={d.mode === s.id} aria-label={s.label} title={s.label} onClick={() => setD({ ...d, mode: s.id })}><PointGlyph mode={s.id} /></button>
        ))}
      </div>
      <Num label="Point size" value={size} onChange={setSize} unit={d.relative ? '%' : 'units'} />
      <Row label="Size" group>
        <label><input type="radio" name="cad-ptsize" aria-label="Size relative to screen" checked={d.relative} onChange={() => setD({ ...d, relative: true })} /> Relative to screen</label>
        <label><input type="radio" name="cad-ptsize" aria-label="Size in absolute units" checked={!d.relative} onChange={() => setD({ ...d, relative: false })} /> In absolute units</label>
      </Row>
    </CadDialog>
  );
}

/** TABLE (Annotate → Tables, v2.416): the rows, columns and heading of a table typed by hand; OK then asks for its top
 * left corner. Rows 1–100, columns 1–20. */
export function TableDialog({ spec, hasLevel, onOk, onClose }: { spec: TableSpec; hasLevel?: boolean; onOk: (s: TableSpec) => void; onClose: () => void }) {
  const [source, setSource] = useState<TableSource>(spec.source ?? 'blank');
  const [scope, setScope] = useState<TableScope>(spec.scope ?? 'all');
  const [rows, setRows] = useState(String(spec.rows));
  const [cols, setCols] = useState(String(spec.cols));
  const [heading, setHeading] = useState(spec.heading);
  const isData = source !== 'blank';
  const r = tableCount(rows, TABLE_MAX.rows), c = tableCount(cols, TABLE_MAX.cols);
  const canOk = isData || (!!r && !!c);
  const ok = () => {
    if (!canOk) return;
    onOk({ source, scope, rows: r ?? spec.rows, cols: c ?? spec.cols, heading });
  };
  const changeSource = (next: TableSource) => {
    setSource(next);
    if (next === 'blank') {
      if (DATA_TABLE_KINDS.some((k) => k.heading === heading) || !heading.trim()) setHeading('Table');
    } else {
      const meta = DATA_TABLE_KINDS.find((k) => k.id === next)!;
      if (!heading.trim() || heading === 'Table' || DATA_TABLE_KINDS.some((k) => k.heading === heading)) setHeading(meta.heading);
    }
  };
  return (
    <CadDialog id="table" title="Table" alias="TABLE" onOk={ok} onClose={onClose} okDisabled={!canOk} okTitle={!canOk ? `Rows 1 to ${TABLE_MAX.rows}, columns 1 to ${TABLE_MAX.cols}` : undefined}
      help="A table drawn as lines and texts on LV-ANNO, at the annotation text height. Choose Blank (typed) for a manual grid, or a project-data schedule (refreshed anytime with TABLEUPDATE). After OK, click its top left corner.">
      <Row label="Source">
        <select aria-label="Source" value={source} onChange={(e) => changeSource(e.target.value as TableSource)}>
          <option value="blank">Blank (typed)</option>
          {DATA_TABLE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </Row>
      <Row label="Heading"><input aria-label="Heading" autoComplete="off" value={heading} onChange={(e) => setHeading(e.target.value)} /></Row>
      {isData ? (
        hasLevel && source !== 'trays' && (
          <Row label="Scope">
            <select aria-label="Scope" value={scope} onChange={(e) => setScope(e.target.value as TableScope)}>
              <option value="all">Whole project</option>
              <option value="level">This level</option>
            </select>
          </Row>
        )
      ) : (
        <>
          <Num label="Rows" value={rows} onChange={setRows} />
          <Num label="Columns" value={cols} onChange={setCols} />
        </>
      )}
    </CadDialog>
  );
}

/** What the Block definition dialog holds while it is open (S9 of the Design CAD 2D gap plan): the name, the base
 * point (drawing units), the ids of the drawn objects, what becomes of them, and a description. `picking` is set while
 * the dialog steps aside for a point or objects to be picked on the drawing; `redefine` while it asks about a name
 * already defined. */
export interface BlockDraft { name: string; base: [number, number] | null; ids: string[]; mode: 'retain' | 'convert' | 'delete'; description: string; picking?: 'base' | 'objects'; redefine?: boolean }

const BLOCK_HELP = 'A block is a named group of drawn objects you can insert again (Insert comes with the next step). The base point is where it is held when inserted. Convert to block replaces the objects with one insert; Retain leaves them as they are; Delete takes them away. The name cannot contain < > / \\ " : ; ? * | = or `.';
/** BLOCK: a block defined from drawn objects: Name (the drawing's blocks listed to redefine one), Base point (Pick point,
 * X, Y in metres), Objects (Select objects, the count, Retain / Convert to block / Delete), Description, the drawing's
 * units, OK · Cancel. Redefining asks first. */
export function BlockDialog({ draft, names, archNames, units, k, onDraft, onPick, onOk, onClose }: {
  draft: BlockDraft;
  /** The drawing's own blocks (one can be redefined) and the architect's (which cannot). */
  names: string[];
  archNames: string[];
  /** The drawing's unit, as shown. */
  units: string;
  /** Metres per drawing unit. */
  k: number;
  onDraft: (d: BlockDraft) => void;
  onPick: (what: 'base' | 'objects') => void;
  onOk: () => void;
  onClose: () => void;
}) {
  const nameErr = blockNameError(draft.name, archNames);
  const exists = !nameErr && names.some((n) => n.toLowerCase() === draft.name.trim().toLowerCase());
  const [xy, setXy] = useState<[string, string]>([draft.base ? (draft.base[0] * k).toFixed(3) : '', draft.base ? (draft.base[1] * k).toFixed(3) : '']);
  useEffect(() => { setXy([draft.base ? (draft.base[0] * k).toFixed(3) : '', draft.base ? (draft.base[1] * k).toFixed(3) : '']); }, [draft.base, k]);
  const coord = (i: 0 | 1, v: string) => {
    const next: [string, string] = i === 0 ? [v, xy[1]] : [xy[0], v];
    setXy(next);
    const x = Number(next[0].replace(',', '.')), y = Number(next[1].replace(',', '.'));
    if (Number.isFinite(x) && Number.isFinite(y) && next[0].trim() && next[1].trim()) onDraft({ ...draft, base: [x / k, y / k] });
  };
  const ok = () => { if (nameErr || !draft.base || !draft.ids.length) return; if (exists && !draft.redefine) onDraft({ ...draft, redefine: true }); else onOk(); };
  const why = nameErr ?? (!draft.base ? 'Pick or type the base point.' : !draft.ids.length ? 'Select the objects.' : undefined);
  return (
    <CadDialog id="block" title="Block definition" alias="BLOCK" onOk={ok} onClose={onClose} form
      help={BLOCK_HELP}>
      <Row label="Name">
        <input aria-label="Block name" list="cad-block-names" value={draft.name} autoFocus onChange={(e) => onDraft({ ...draft, name: e.target.value, redefine: false })} />
        <datalist id="cad-block-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </Row>
      <Row label="Base point" group>
        <button type="button" className="chip" onClick={() => onPick('base')}>Pick point</button>
        <u>X</u><input aria-label="Base X" className="r" value={xy[0]} onChange={(e) => coord(0, e.target.value)} />
        <u>Y</u><input aria-label="Base Y" className="r" value={xy[1]} onChange={(e) => coord(1, e.target.value)} />
        <u>m</u>
      </Row>
      <Row label="Objects" group>
        <button type="button" className="chip" onClick={() => onPick('objects')}>Select objects</button>
        <span className="m" aria-label="Objects selected">{draft.ids.length} selected</span>
      </Row>
      <Row label="" group="What becomes of the objects">
        {([['retain', 'Retain'], ['convert', 'Convert to block'], ['delete', 'Delete']] as const).map(([id, label]) => (
          <label key={id}><input type="radio" name="cad-block-mode" aria-label={label} checked={draft.mode === id} onChange={() => onDraft({ ...draft, mode: id })} /> {label}</label>
        ))}
      </Row>
      <Row label="Description"><input aria-label="Block description" value={draft.description} onChange={(e) => onDraft({ ...draft, description: e.target.value })} /></Row>
      <Row label="Units"><span className="m">{units}</span></Row>
      {draft.redefine && exists ? (
        <p className="cad-dlg-help" role="alert">Block "{draft.name.trim()}" exists. Redefine it?
          <button type="button" className="chip" onClick={onOk}>Yes</button>
          <button type="button" className="chip" onClick={() => onDraft({ ...draft, redefine: false })}>No</button>
        </p>
      ) : why ? <p className="cad-dlg-help" role="status">{why}</p> : null}
    </CadDialog>
  );
}

/** What the Attribute definition dialog holds (ATTDEF, S11 of the Design CAD 2D gap plan): the modes, tag, prompt
 * and default, the text's justification, style, height (mm on paper) and rotation, and the insertion point (drawing
 * units; `picking` while the dialog steps aside for a click on the plan). */
export interface AttDraft {
  modes: { invisible: boolean; constant: boolean; verify: boolean; preset: boolean; lock: boolean; mlines: boolean };
  tag: string; prompt: string; def: string;
  just: TextJust; style: string; heightMm: number; rot: number;
  at: [number, number] | null; picking?: boolean;
}
export const ATT_DRAFT: AttDraft = { modes: { invisible: false, constant: false, verify: false, preset: false, lock: false, mlines: false }, tag: '', prompt: '', def: '', just: 'L', style: 'Standard', heightMm: 2.5, rot: 0, at: null };

/** ATTDEF: an attribute definition for a block: Mode · Attribute (Tag, Prompt, Default) · Text (Justify, Text style,
 * Height, Rotation) · Insertion point (Pick on plan, X · Y) · OK · Cancel. */
export function AttDefDialog({ draft, styles, k, onDraft, onPick, onOk, onClose }: {
  draft: AttDraft;
  /** The project's text styles' names. */
  styles: string[];
  /** Metres per drawing unit. */
  k: number;
  onDraft: (d: AttDraft) => void;
  onPick: () => void;
  onOk: () => void;
  onClose: () => void;
}) {
  const [xy, setXy] = useState<[string, string]>([draft.at ? (draft.at[0] * k).toFixed(3) : '', draft.at ? (draft.at[1] * k).toFixed(3) : '']);
  useEffect(() => { setXy([draft.at ? (draft.at[0] * k).toFixed(3) : '', draft.at ? (draft.at[1] * k).toFixed(3) : '']); }, [draft.at, k]);
  const coord = (i: 0 | 1, v: string) => {
    const next: [string, string] = i === 0 ? [v, xy[1]] : [xy[0], v];
    setXy(next);
    const x = Number(next[0].replace(',', '.')), y = Number(next[1].replace(',', '.'));
    if (Number.isFinite(x) && Number.isFinite(y) && next[0].trim() && next[1].trim()) onDraft({ ...draft, at: [x / k, y / k] });
  };
  const mode = (key: keyof AttDraft['modes'], label: string) => <Check key={key} label={label} value={draft.modes[key]} onChange={(v) => onDraft({ ...draft, modes: { ...draft.modes, [key]: v } })} />;
  const why = !cleanTag(draft.tag) ? 'Type a tag (letters, digits, no spaces).' : !draft.at ? 'Pick or type the insertion point.' : !(draft.heightMm > 0) ? 'The height must be above 0.' : undefined;
  return (
    <CadDialog id="attdef" title="Attribute definition" alias="ATTDEF" onOk={() => { if (!why) onOk(); }} onClose={onClose}
      help="An attribute is a tag drawn as text in a block: when the block is inserted, its value is asked (the prompt, with the default) and shown in place of the tag. Invisible: not drawn. Constant: never asked, the default always. Preset: not asked, the default taken. Lock position keeps its place. Make the block with BLOCK, the attribute among its objects.">
      <div className="cad-dlg-sec">Mode</div>
      {mode('invisible', 'Invisible')}{mode('constant', 'Constant')}{mode('verify', 'Verify')}{mode('preset', 'Preset')}{mode('lock', 'Lock position')}{mode('mlines', 'Multiple lines')}
      <div className="cad-dlg-sec">Attribute</div>
      <Row label="Tag"><input aria-label="Tag" value={draft.tag} autoFocus onChange={(e) => onDraft({ ...draft, tag: e.target.value })} onBlur={() => onDraft({ ...draft, tag: cleanTag(draft.tag) })} /></Row>
      <Row label="Prompt"><input aria-label="Prompt" value={draft.prompt} onChange={(e) => onDraft({ ...draft, prompt: e.target.value })} /></Row>
      <Row label="Default"><input aria-label="Default" value={draft.def} onChange={(e) => onDraft({ ...draft, def: e.target.value })} /></Row>
      <div className="cad-dlg-sec">Text</div>
      <Row label="Justify"><select aria-label="Justify" value={draft.just} onChange={(e) => onDraft({ ...draft, just: e.target.value as TextJust })}>{TEXT_JUSTS.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select></Row>
      <Row label="Text style"><select aria-label="Text style" value={draft.style} onChange={(e) => onDraft({ ...draft, style: e.target.value })}>{styles.map((s) => <option key={s} value={s}>{s}</option>)}</select></Row>
      <Num label="Height" unit="mm" value={draft.heightMm} onChange={(v) => onDraft({ ...draft, heightMm: Number(v) })} />
      <Num label="Rotation" unit="°" value={draft.rot} onChange={(v) => onDraft({ ...draft, rot: Number(v) || 0 })} signed />
      <div className="cad-dlg-sec">Insertion point</div>
      <Row label="" group><button type="button" className="chip" onClick={onPick}>Pick on plan</button></Row>
      <Row label="" group="Insertion point">
        <u>X</u><input aria-label="Insertion X" className="r" value={xy[0]} onChange={(e) => coord(0, e.target.value)} />
        <u>Y</u><input aria-label="Insertion Y" className="r" value={xy[1]} onChange={(e) => coord(1, e.target.value)} />
        <u>m</u>
      </Row>
      {why && <p className="cad-dlg-help" role="status">{why}</p>}
    </CadDialog>
  );
}

type AttTab = 'values' | 'text' | 'props';
/** EATTEDIT (a double-click on a block with attributes): the block's name; Attribute (Tag · Prompt · Value, the value
 * typed), Text options (style, height, justify of the attribute picked, in its block's definition) and Properties
 * (the insert's layer and colour); OK · Cancel · Apply. */
export function AttEditDialog({ insert, def, k, layers, onApply, onClose }: {
  insert: SketchItem;
  def: CadBlockDef;
  k: number;
  layers: string[];
  /** The insert (its values, layer, colour) and the block's definition as edited; the dialog stays open when `keep`. */
  onApply: (ins: SketchItem, def: CadBlockDef, keep: boolean) => void;
  onClose: () => void;
}) {
  const [ins, setIns] = useState(insert);
  const [d, setD] = useState(def);
  const [tab, setTab] = useState<AttTab>('values');
  const ads = attdefsOf(d);
  const [sel, setSel] = useState(ads[0]?.tag ?? '');
  const one = ads.find((a) => a.tag === sel) ?? ads[0];
  const setValue = (tag: string, v: string) => setIns({ ...ins, attrs: { ...ins.attrs, [tag]: v } });
  const patchAd = (p: Partial<SketchItem>) => one && setD({ ...d, items: d.items.map((it) => (it.id === one.id ? { ...it, ...p } : it)) });
  return (
    <CadDialog id="attedit" title="Edit attributes" alias="EATTEDIT" onOk={() => onApply(ins, d, false)} onClose={onClose} wide
      extra={<button type="button" className="chip" onClick={() => onApply(ins, d, true)}>Apply</button>}
      help="The values of this block's attributes: click a value and type. Text options change the attribute's text in the block's definition, so every insert of the block follows. Properties set the insert's layer and colour. Apply keeps the dialog open.">
      <Row label="Block"><b>{d.name}</b></Row>
      <div className="cad-dlg-tabs" role="tablist">
        {([['values', 'Attribute'], ['text', 'Text options'], ['props', 'Properties']] as [AttTab, string][]).map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      {tab === 'values' && (
        <table className="cad-att-table" aria-label="Attributes">
          <thead><tr><th>Tag</th><th>Prompt</th><th>Value</th></tr></thead>
          <tbody>
            {ads.map((a) => (
              <tr key={a.id} aria-selected={a.tag === one?.tag} onClick={() => setSel(a.tag ?? '')}>
                <td>{a.tag}</td><td>{a.prompt}</td>
                <td>{a.att?.constant ? <span className="m" title="Constant: its default always">{a.text}</span>
                  : <input aria-label={`Value of ${a.tag}`} value={attrValue(ins, a)} onChange={(e) => setValue(a.tag ?? '', e.target.value)} />}</td>
              </tr>
            ))}
            {!ads.length && <tr><td colSpan={3} className="m">This block has no attributes.</td></tr>}
          </tbody>
        </table>
      )}
      {tab === 'text' && one && <>
        <Row label="Attribute"><select aria-label="Attribute" value={one.tag} onChange={(e) => setSel(e.target.value)}>{ads.map((a) => <option key={a.id} value={a.tag}>{a.tag}</option>)}</select></Row>
        <Row label="Text style"><span className="m">Standard</span></Row>
        <Num label="Height" unit="m" value={Math.round((one.h ?? 0) * k * 1000) / 1000} onChange={(v) => { const n = Number(v); if (n > 0) patchAd({ h: n / k }); }} />
        <Row label="Justify"><select aria-label="Attribute justify" value={one.just ?? 'L'} onChange={(e) => patchAd({ just: e.target.value === 'L' ? undefined : e.target.value as TextJust })}>{TEXT_JUSTS.map((j) => <option key={j.id} value={j.id}>{j.label}</option>)}</select></Row>
      </>}
      {tab === 'props' && <>
        <Row label="Layer"><select aria-label="Block layer" value={ins.layer} onChange={(e) => setIns({ ...ins, layer: e.target.value })}>{[...new Set([...layers, ins.layer])].map((l) => <option key={l} value={l}>{l}</option>)}</select></Row>
        <Row label="Colour"><input aria-label="Block colour" value={ins.color ?? ''} placeholder="ByLayer" onChange={(e) => { const { color: _c, ...rest } = ins; setIns(e.target.value.trim() ? { ...ins, color: e.target.value.trim() } : rest); }} /></Row>
      </>}
    </CadDialog>
  );
}

/** The prompts of a block with attributes, asked together when Options has "Attribute prompts in a dialog". */
export function AttPromptDialog({ def, values, onOk, onClose }: { def: CadBlockDef; values: Record<string, string>; onOk: (values: Record<string, string>) => void; onClose: () => void }) {
  const [v, setV] = useState(values);
  const asked = askedAttdefs(def);
  return (
    <CadDialog id="attprompt" title={`Insert ${def.name}`} alias="INSERT" onOk={() => onOk(v)} onClose={onClose} help="The block's attributes, each with its default; Enter keeps them.">
      {asked.map((a, i) => <Row key={a.id} label={a.prompt || a.tag || ''}><input aria-label={a.tag} autoFocus={i === 0} value={v[a.tag ?? ''] ?? a.text ?? ''} onChange={(e) => setV({ ...v, [a.tag ?? '']: e.target.value })} /></Row>)}
    </CadDialog>
  );
}

/** PU / PURGE (S16): tree of unused blocks, layers, text/dim/multileader styles and linetypes with counts, checkboxes,
 * "Confirm each item" and "Purge nested items", and Purge checked / Purge all / Close. One undo step on apply. */
export function PurgeDialog({ project, file, archLayers, protectedBlocks, onPurge, onClose }: {
  project: Project;
  file: string;
  archLayers: readonly string[];
  protectedBlocks?: readonly string[];
  onPurge: (res: PurgeResult) => void;
  onClose: () => void;
}) {
  const [nested, setNested] = useState(true);
  const [confirmEach, setConfirmEach] = useState(false);
  const unused = findUnused(project, file, { archLayers, protectedBlocks, nested });
  const counts = purgeCountsOf(unused);
  const total = purgeTotalOf(counts);
  const [open, setOpen] = useState<Record<PurgeKind, boolean>>(() => ({
    blocks: unused.blocks.length > 0,
    layers: unused.layers.length > 0,
    textStyles: unused.textStyles.length > 0,
    dimStyles: unused.dimStyles.length > 0,
    mleaderStyles: unused.mleaderStyles.length > 0,
    linetypes: unused.linetypes.length > 0
  }));
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const keyOf = (k: PurgeKind, n: string) => `${k}:${n.toLowerCase()}`;
  const isChecked = (k: PurgeKind, n: string) => !!checked[keyOf(k, n)];
  const toggleOne = (k: PurgeKind, n: string) => setChecked((c) => ({ ...c, [keyOf(k, n)]: !c[keyOf(k, n)] }));
  const toggleGroup = (k: PurgeKind) => {
    const names = unused[k];
    const allOn = names.length > 0 && names.every((n) => isChecked(k, n));
    setChecked((c) => {
      const next = { ...c };
      for (const n of names) next[keyOf(k, n)] = !allOn;
      return next;
    });
  };
  const checkedSet = (): PurgeSet => {
    const out = emptyPurgeSet();
    for (const { id } of PURGE_KINDS) out[id] = unused[id].filter((n) => isChecked(id, n));
    return out;
  };
  const checkedCount = PURGE_KINDS.reduce((s, { id }) => s + unused[id].filter((n) => isChecked(id, n)).length, 0);

  // When "Confirm each item" is ticked, step through each candidate inline before applying one undo step.
  const [queue, setQueue] = useState<{ items: { kind: PurgeKind; name: string }[]; idx: number; accepted: PurgeSet; allMode: boolean } | null>(null);
  const runApply = (pick: PurgeSet, allMode: boolean) => {
    const opts = { archLayers, protectedBlocks, nested };
    const res = allMode ? purgeAll(project, file, opts) : purgeSelected(project, file, pick, opts);
    onPurge(res);
  };
  const startPurge = (allMode: boolean) => {
    const target = allMode ? unused : checkedSet();
    const list = PURGE_KINDS.flatMap(({ id }) => target[id].map((name) => ({ kind: id, name })));
    if (!list.length) return;
    if (!confirmEach) { runApply(target, allMode); return; }
    setQueue({ items: list, idx: 0, accepted: emptyPurgeSet(), allMode });
  };
  const answerConfirm = (mode: 'yes' | 'no' | 'all') => {
    if (!queue) return;
    const acc = structuredClone(queue.accepted);
    if (mode === 'all') {
      for (let i = queue.idx; i < queue.items.length; i += 1) {
        const it = queue.items[i];
        acc[it.kind].push(it.name);
      }
      setQueue(null);
      if (purgeTotalOf(purgeCountsOf(acc))) runApply(acc, false);
      return;
    }
    if (mode === 'yes') {
      const it = queue.items[queue.idx];
      acc[it.kind].push(it.name);
    }
    if (queue.idx + 1 < queue.items.length) {
      setQueue({ ...queue, idx: queue.idx + 1, accepted: acc });
    } else {
      setQueue(null);
      if (purgeTotalOf(purgeCountsOf(acc))) runApply(acc, false);
    }
  };
  const curConfirm = queue ? queue.items[queue.idx] : null;
  const curKindLabel = curConfirm ? PURGE_KINDS.find((k) => k.id === curConfirm.kind)?.singular ?? 'item' : '';

  return (
    <CadDialog id="purge" title="Purge" alias="PU" wide
      okLabel="Purge checked" cancelLabel="Close" okDisabled={checkedCount === 0 || !!queue}
      onOk={() => startPurge(false)} onClose={onClose}
      extra={<button type="button" disabled={total === 0 || !!queue} onClick={() => startPurge(true)}>Purge all</button>}
      help="Removes unused user blocks, empty drawn layers and unused styles from this drawing. Layer 0, the current layer, app layers, architect layers and Standard styles are never offered.">
      <div className="cad-dlg-list" role="tree" aria-label="Unused items" style={{ maxHeight: 180 }}>
        {PURGE_KINDS.map((k) => {
          const names = unused[k.id];
          const isOpen = !!open[k.id];
          const allOn = names.length > 0 && names.every((n) => isChecked(k.id, n));
          return (
            <div key={k.id} role="treeitem" aria-expanded={names.length ? isOpen : undefined}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '2px 6px' }}>
                <button type="button" aria-label={`Toggle ${k.label}`} disabled={!names.length}
                  style={{ width: 14, padding: 0, justifyContent: 'center', height: 16 }}
                  onClick={() => setOpen((o) => ({ ...o, [k.id]: !o[k.id] }))}>
                  {names.length ? (isOpen ? '▾' : '▸') : '·'}
                </button>
                <input type="checkbox" aria-label={`Select all ${k.label}`} disabled={!names.length}
                  checked={allOn} onChange={() => toggleGroup(k.id)} />
                <span style={{ flex: 1 }}>{k.label}</span>
                <small>{names.length}</small>
              </div>
              {isOpen && names.map((name) => (
                <label key={name} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '1px 6px 1px 28px', cursor: 'pointer' }}>
                  <input type="checkbox" aria-label={`${k.label}: ${name}`} checked={isChecked(k.id, name)} onChange={() => toggleOne(k.id, name)} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
          );
        })}
      </div>
      {total === 0 && <p className="cad-dlg-help" role="status">Nothing unused to purge.</p>}
      <Check lead label="Confirm each item" value={confirmEach} onChange={setConfirmEach} disabled={!!queue} />
      <Check lead label="Purge nested items" value={nested} onChange={setNested} disabled={!!queue} />
      {curConfirm && (
        <div className="cad-dlg-help" role="status">
          <div>Purge {curKindLabel} &quot;{curConfirm.name}&quot;? ({queue!.idx + 1} of {queue!.items.length})</div>
          <div className="cad-dlg-btns" style={{ padding: '4px 0 0' }}>
            <button type="button" onClick={() => answerConfirm('yes')}>Yes</button>
            <button type="button" onClick={() => answerConfirm('all')}>Yes to all</button>
            <button type="button" onClick={() => answerConfirm('no')}>No</button>
            <button type="button" onClick={() => setQueue(null)}>Cancel</button>
          </div>
        </div>
      )}
    </CadDialog>
  );
}
