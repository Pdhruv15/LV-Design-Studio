import { useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Check, ExternalLink, Filter, Layers, Lightbulb, LightbulbOff, Lock, LockOpen, PanelLeft, Plus, Printer, RotateCcw, Settings, Snowflake, Sun, Trash2, X } from 'lucide-react';
import { drawnLayers, linetypeLabelOf, styleOf, type LayerStyle, type LinetypeId, type VpLayerOverride } from '../../model/cadLayerStyle';
import type { CustomLinetype } from '../../model/cadLinetypes';
import { deleteRefusal, matchesFilter, matchesLayerFilter, renameRefusal, type LayerFilterDef, type LayerPatch, type LayerRef, type LayerRestoreMask, type LayerSnap, type LayerStateSet } from '../../model/cadLayerState';
import { LAYER_SETTINGS_DEFAULT, type LayerSettings } from '../../model/cadDraft';
import { refLayerStyle } from '../../model/cadRefs';
import type { CadView } from '../../engines/cad/cadEngine';
import type { SketchItem } from '../../types';
import type { CadRefsState } from './CadRefs';
import { ColourPicker } from './ColourPicker';
import { LayerFilterDialog, LayerSettingsDialog, LayerStatesDialog, LinetypeDialog, LinetypePreviewSvg, LineweightDialog, TransparencyDialog } from './CadLayerDialogs';
import { isInput } from '../detached/ownerWindow';
import './cadLayerPalette.css';

/** Design CAD → Layer palette (LM), docked on the left of the drawing or detached in its own window: one table of the
 * app's drawn layers, the architect's and each reference's, grouped in a filter tree (with custom property/group
 * filters and invert filter), with icon toggles (current, on, freeze, lock, plot, new VP freeze, and in a layout
 * per-viewport freeze & overrides), colour, linetype, lineweight, transparency and description. Edit dialogs open as
 * movable pop-ups in the palette's own window. Printed sheets stay black-and-white with no transparency. */

/** In a layout: the active viewport, its VP freeze and per-viewport layer overrides. */
export interface ViewportLayers {
  name: string;
  scaleLabel?: string;
  frozen: (layer: string) => boolean;
  toggle: (layer: string) => void;
  toggleMany?: (layers: string[]) => void;
  overrideOf?: (layer: string) => VpLayerOverride;
  setOverride?: (layers: string[], patch: VpLayerOverride) => void;
  resetOverrides?: (layers?: string[]) => void;
  overrideCount?: number;
}

/** A row of the palette: where the layer comes from and how it is set. */
export interface LayerRow extends LayerRef, LayerSnap {
  key: string;
  on: boolean;
  freeze: boolean;
  lock: boolean;
  print: boolean;
  lt?: LinetypeId;
  lw?: number;
  transparency?: number;
  description?: string;
  newVpFreeze?: boolean;
  count: number;
}

/** The rows of a drawing: its drawn layers, the architect's, and the references' layers in use (NAME|LAYER). */
export function layerRows({ view, layersOn, sketch, styles, added = [], current, refs }: {
  view: CadView;
  layersOn: Uint8Array;
  sketch: SketchItem[];
  styles: Record<string, LayerStyle>;
  added?: string[];
  current?: string;
  refs?: CadRefsState['placed'];
}): LayerRow[] {
  const count = (name: string) => sketch.filter((it) => it.layer.toLowerCase() === name.toLowerCase()).length;
  // The current layer always has a row, also once its last object is erased.
  const drawn = drawnLayers(sketch, current ? [...added, current] : added).map((name): LayerRow => {
    const st = styleOf(styles, name);
    return {
      key: `drawn:${name}`, name, group: 'drawn',
      on: !st.hidden, freeze: !!st.freeze, lock: !!st.lock, print: !st.noPrint,
      color: st.color, lt: st.lt, lw: st.lw, transparency: st.transparency, description: st.description, newVpFreeze: !!st.newVpFreeze,
      count: count(name)
    };
  });
  const arch = view.info.layers.map((l, i): LayerRow => {
    const st = styleOf(styles, l.name);
    return {
      key: `arch:${l.name}`, name: l.name, group: 'arch', drawingOn: l.on,
      on: !!layersOn[i], freeze: !!st.freeze, lock: !!st.lock, print: !st.noPrint,
      color: st.color, lt: st.lt, lw: st.lw, transparency: st.transparency, description: st.description, newVpFreeze: !!st.newVpFreeze,
      count: l.count
    };
  });
  const ref = (refs ?? []).flatMap(({ ref: r, g }) => {
    const counts = new Map<number, number>();
    for (const l of g.segLayers) counts.set(l, (counts.get(l) ?? 0) + 1);
    return g.layers.flatMap((l, i): LayerRow[] => {
      if (!counts.get(i)) return [];
      const st = refLayerStyle(r, l.name), name = `${r.name}|${l.name}`;
      return [{
        key: `ref:${name}`, name, group: 'ref', ref: r.name, layer: l.name,
        on: !st.hidden, freeze: false, lock: false, print: !st.noPrint,
        color: st.color, lt: st.lt, lw: st.lw, transparency: st.transparency, description: st.description, newVpFreeze: !!st.newVpFreeze,
        count: counts.get(i)!
      }];
    });
  });
  return [...drawn, ...arch, ...ref];
}

const TIP = {
  cur: 'Current layer: new lines, polylines, rectangles, circles and arcs go on it (a tray, cable route, hatch or text keeps its own). Double-click to set.',
  on: 'On: shown and picked. Off hides a layer; it still counts for zoom extents.',
  freeze: 'Freeze: hidden, not picked, and left out of zoom extents and the plan sheets.',
  lock: 'Locked layers can be seen and snapped to, but not picked or edited.',
  colour: 'Colours are for the screen; sheets print black-and-white with the pens (Output → Pen tables).',
  print: 'Untick Print to keep a layer on screen but off the plan sheets.',
  transp: 'Screen transparency (0–90%). Printed PDF sheets stay solid black-and-white.',
  newVp: 'New VP Freeze: automatically freeze this layer in newly created viewports.',
  desc: 'Optional note describing what belongs on this layer (click to edit).',
  count: 'Objects on the layer (lines for the architect\'s and references\' layers).'
};

type Tree = 'all' | 'used' | 'vpov' | 'drawn' | 'arch' | `ref:${string}` | `flt:${string}`;

type ActiveDialog =
  | null
  | { kind: 'lt'; rows: LayerRow[]; vp: boolean }
  | { kind: 'lw'; rows: LayerRow[]; vp: boolean }
  | { kind: 'transp'; rows: LayerRow[]; vp: boolean }
  | { kind: 'states' }
  | { kind: 'settings' }
  | { kind: 'propFilter' };

export function LayerPalette({
  file, rows, current, states, isolated, viewport, linetypes, filters = [], ltScale, showLineweights,
  layerSettings = LAYER_SETTINGS_DEFAULT, unusedLinCount = 0,
  onApply, onNew, onNewVpFrozen, onRename, onDelete, onCurrent, onIsolate, onUnisolate,
  onSaveState, onUpdateState, onRenameState, onRestoreState, onDeleteState, onImportState,
  onSaveFilter, onDeleteFilter, onLoadLin, onDeleteUnusedLin, onLtScale, onToggleLwt, onLayerSettings,
  onClose, onDetach, onDock, onResizeStart, askStates, onStatesAsked
}: {
  file: string;
  rows: LayerRow[];
  current: string;
  states: LayerStateSet[];
  /** Isolate has turned layers off (Unisolate puts them back). */
  isolated: boolean;
  viewport?: ViewportLayers;
  /** Loaded .lin linetypes of the project, listed after the built-ins. */
  linetypes?: CustomLinetype[];
  /** Custom property and group filters saved for this drawing file. */
  filters?: LayerFilterDef[];
  /** Drawing-wide linetype scale (LTSCALE). */
  ltScale?: number;
  /** Display lineweights on screen (LWT). */
  showLineweights?: boolean;
  /** Layer Manager preferences (LAYSETTINGS). */
  layerSettings?: LayerSettings;
  /** Number of unused loaded .lin linetypes (for Delete unused). */
  unusedLinCount?: number;
  onApply: (rows: LayerRow[], patch: LayerPatch) => void;
  /** Adds an empty drawn layer; its name. */
  onNew: () => string;
  /** Adds an empty drawn layer frozen in new and existing viewports; its name. */
  onNewVpFrozen?: () => string;
  /** Renames a drawn layer; why not, if it could not. */
  onRename: (from: string, to: string) => string | undefined;
  onDelete: (rows: LayerRow[]) => void;
  onCurrent: (name: string) => void;
  onIsolate: (rows: LayerRow[]) => void;
  onUnisolate: () => void;
  onSaveState: (name: string, description?: string) => void;
  onUpdateState?: (name: string) => void;
  onRenameState?: (from: string, to: string, description?: string) => void;
  onRestoreState: (name: string, mask?: LayerRestoreMask) => void;
  onDeleteState: (name: string) => void;
  onImportState?: (state: LayerStateSet) => void;
  onSaveFilter?: (filter: LayerFilterDef) => void;
  onDeleteFilter?: (id: string) => void;
  onLoadLin?: (name: string, text: string, size?: number) => void;
  onDeleteUnusedLin?: () => void;
  onLtScale?: (scale: number) => void;
  onToggleLwt?: (on: boolean) => void;
  onLayerSettings?: (settings: LayerSettings) => void;
  onClose: () => void;
  /** Opens the layer palette in its own window (when docked). */
  onDetach?: () => void;
  /** Docks the layer palette back into the CAD window (when in its own window). */
  onDock?: () => void;
  /** Starts dragging the right edge to resize the docked palette. */
  onResizeStart?: (e: ReactPointerEvent) => void;
  /** LAYERSTATE was typed: open the Layer states manager dialog, then report it done. */
  askStates?: boolean;
  onStatesAsked?: () => void;
}) {
  const [sel, setSel] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [tree, setTree] = useState<Tree>('all');
  const [invertFilter, setInvertFilter] = useState(false);
  const [filter, setFilter] = useState('');
  const [edit, setEdit] = useState<{ key: string; name: string; value: string } | null>(null);
  const [descEdit, setDescEdit] = useState<{ key: string; row: LayerRow; value: string } | null>(null);
  const [groupPrompt, setGroupPrompt] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [dlg, setDlg] = useState<ActiveDialog>(null);

  useEffect(() => { if (askStates) { setDlg({ kind: 'states' }); onStatesAsked?.(); } }, [askStates, onStatesAsked]);
  useEffect(() => { if (!viewport && tree === 'vpov') setTree('all'); }, [viewport, tree]);

  const isCurrent = (r: LayerRow) => r.group === 'drawn' && r.name.toLowerCase() === current.toLowerCase();
  const vpOv = (r: LayerRow): VpLayerOverride => viewport?.overrideOf?.(r.name) ?? {};
  const rowHasVpOverride = (r: LayerRow): boolean => {
    if (!viewport) return false;
    if (viewport.frozen(r.name)) return true;
    const ov = vpOv(r);
    return !!(ov.color || ov.lt || ov.lw !== undefined || ov.transparency);
  };

  const inTree = (r: LayerRow, t: Tree): boolean => {
    if (t === 'all') return true;
    if (t === 'used') return r.count > 0 || isCurrent(r);
    if (t === 'vpov') return rowHasVpOverride(r);
    if (t.startsWith('ref:')) return r.group === 'ref' && r.ref === t.slice(4);
    if (t.startsWith('flt:')) {
      const f = filters.find((x) => x.id === t.slice(4));
      return f ? matchesLayerFilter(r, f, rowHasVpOverride(r)) : true;
    }
    return r.group === t;
  };

  const matches = (r: LayerRow) => inTree(r, tree) && matchesFilter(r.name, filter);
  const shown = rows.filter((r) => (invertFilter ? !matches(r) : matches(r)));
  const picked = rows.filter((r) => sel.includes(r.key));
  const refNames = [...new Set(rows.filter((r) => r.group === 'ref').map((r) => r.ref!))];
  const pick = (key: string) => { setSel([key]); setAnchor(key); };

  const targetRows = (r: LayerRow): LayerRow[] => {
    if (sel.includes(r.key)) return picked;
    pick(r.key);
    return [r];
  };

  /** A change on a row goes to all the rows selected when it is one of them, else to it alone (now selected). */
  const apply = (r: LayerRow, patch: LayerPatch) => {
    let list = targetRows(r);
    setNote('');
    if (patch.freeze) {
      const cur = list.find(isCurrent);
      if (cur) { setNote(`${cur.name} is the current layer; it cannot be frozen.`); list = list.filter((x) => x !== cur); }
    }
    if (list.length) onApply(list, patch);
  };

  const applyVpOverride = (list: LayerRow[], patch: VpLayerOverride) => {
    if (!viewport?.setOverride || !list.length) return;
    setNote('');
    viewport.setOverride(list.map((x) => x.name), patch);
  };

  const toggleVpFreeze = (r: LayerRow) => {
    if (!viewport) return;
    const list = targetRows(r);
    setNote('');
    if (viewport.toggleMany) viewport.toggleMany(list.map((x) => x.name));
    else for (const x of list) viewport.toggle(x.name);
  };

  const choose = (r: LayerRow, e: ReactMouseEvent) => {
    if (e.shiftKey && anchor) {
      const keys = shown.map((x) => x.key), a = keys.indexOf(anchor), b = keys.indexOf(r.key);
      if (a >= 0 && b >= 0) { setSel(keys.slice(Math.min(a, b), Math.max(a, b) + 1)); return; }
    }
    if (e.metaKey || e.ctrlKey) { setSel(sel.includes(r.key) ? sel.filter((k) => k !== r.key) : [...sel, r.key]); setAnchor(r.key); return; }
    pick(r.key);
  };

  const startRename = (r: LayerRow | undefined) => {
    if (!r) return;
    const why = renameRefusal(r);
    if (why) { setNote(why); return; }
    setNote(''); setEdit({ key: r.key, name: r.name, value: r.name });
  };
  const commitRename = () => {
    if (!edit) return;
    const to = edit.value.trim();
    if (to === edit.name) { setEdit(null); return; }
    const err = onRename(edit.name, to);
    if (err) { setNote(err); return; }
    pick(`drawn:${to}`); setEdit(null); setNote('');
  };
  const commitDesc = () => {
    if (!descEdit) return;
    const trimmed = descEdit.value.trim().slice(0, 255);
    if (trimmed !== (descEdit.row.description ?? '')) onApply([descEdit.row], { description: trimmed || undefined });
    setDescEdit(null);
  };
  const del = (list: LayerRow[]) => {
    if (!list.length) { setNote('Select the layers to delete first.'); return; }
    const why = list.map((r) => deleteRefusal(r, r.count, current)).find(Boolean);
    if (why) { setNote(why); return; }
    onDelete(list); setSel([]); setNote(`${list.length === 1 ? list[0].name : `${list.length} layers`} deleted.`);
  };
  const setCurrent = (r: LayerRow | undefined) => {
    if (!r) { setNote('Select a layer first.'); return; }
    if (r.group !== 'drawn') { setNote(`${r.name} is ${r.group === 'arch' ? 'the architect\'s' : 'a reference\'s'}: new objects go on the app's drawn layers.`); return; }
    if (r.freeze) { setNote(`${r.name} is frozen; thaw it to make it current.`); return; }
    setNote(''); onCurrent(r.name);
  };
  const keys = (e: ReactKeyboardEvent) => {
    if (isInput(e.target)) return;
    if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); startRename(picked[0]); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); del(picked); }
  };

  const icon = (r: LayerRow, label: string, on: boolean, a: ReactNode, b: ReactNode, patch: LayerPatch, cls = '') => (
    <button type="button" className={`cad-lp-ic${on ? ' on' : ''}${cls}`} aria-label={`${r.name} ${label}`} aria-pressed={on} onClick={() => apply(r, patch)}>{on ? a : b}</button>
  );
  const none = <span className="cad-lp-na">—</span>;
  const vpMode = !!viewport;
  const tint = layerSettings.vpOverrideTint !== false;
  const vpCount = viewport?.overrideCount ?? rows.filter(rowHasVpOverride).length;
  const cols = vpMode ? 14 : 13;
  const head = (label: string, title: string, cls?: string) => <th className={cls} title={title}>{label}</th>;

  const groupRows = (g: LayerRow[], title: string) => g.length ? [
    <tr key={`g:${title}`} className="cad-lp-grp"><td colSpan={cols}>{title}</td></tr>,
    ...g.map((r) => {
      const ov = vpOv(r);
      const vpFrz = viewport ? viewport.frozen(r.name) : false;
      const effColor = vpMode && ov.color ? ov.color : r.color;
      const effLt = vpMode && ov.lt ? ov.lt : r.lt;
      const effLw = vpMode && ov.lw !== undefined ? ov.lw : r.lw;
      const effTransp = vpMode && ov.transparency !== undefined ? ov.transparency : r.transparency;
      const rowCls = [sel.includes(r.key) ? 'sel' : '', !r.on || r.freeze ? 'dim' : ''].filter(Boolean).join(' ') || undefined;
      return (
        <tr key={r.key} className={rowCls} aria-selected={sel.includes(r.key)}>
          <td className="c" title={TIP.cur} onDoubleClick={() => setCurrent(r)}>{isCurrent(r) ? <Check size={12} className="cad-lp-cur" aria-label={`${r.name} is current`} /> : null}</td>
          <td className="cad-lp-name" onClick={(e) => choose(r, e)} onDoubleClick={() => startRename(r)}>
            {edit?.key === r.key ? (
              <input autoFocus aria-label="Layer name" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} onBlur={commitRename}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commitRename(); } else if (e.key === 'Escape') { e.preventDefault(); setEdit(null); setNote(''); } }} />
            ) : r.name}
          </td>
          <td className="c">{icon(r, 'on', r.on, <Lightbulb size={12} />, <LightbulbOff size={12} />, { on: !r.on }, ' bulb')}</td>
          <td className="c">{r.group === 'ref' ? none : icon(r, 'frozen', r.freeze, <Snowflake size={12} />, <Sun size={12} />, { freeze: !r.freeze })}</td>
          <td className="c">{r.group === 'ref' ? none : icon(r, 'locked', r.lock, <Lock size={12} />, <LockOpen size={12} />, { lock: !r.lock })}</td>
          <td className="c">{icon(r, 'prints', r.print, <Printer size={12} />, <Printer size={12} />, { print: !r.print })}</td>
          {vpMode && (
            <td className={`c${tint && vpFrz ? ' vp-ov' : ''}`}>
              <button type="button" className={`cad-lp-ic${vpFrz ? ' on' : ''}`} aria-label={`${r.name} in this viewport`} aria-pressed={!vpFrz} onClick={() => toggleVpFreeze(r)}>{vpFrz ? <Snowflake size={12} /> : <Sun size={12} />}</button>
            </td>
          )}
          {vpMode && (
            <td className="c">{icon(r, 'new viewport freeze', !!r.newVpFreeze, <Snowflake size={12} />, <Sun size={12} />, { newVpFreeze: !r.newVpFreeze })}</td>
          )}
          <td className={vpMode && tint && ov.color ? 'vp-ov' : undefined}>
            <ColourPicker
              label={vpMode ? `${r.name} VP colour` : `${r.name} colour`}
              value={effColor}
              blank={vpMode ? (r.color ? 'Layer colour' : 'ByLayer') : (r.group === 'drawn' ? 'ByLayer' : 'As drawn')}
              onChange={(c) => {
                if (vpMode) applyVpOverride(targetRows(r), { color: c });
                else apply(r, { color: c });
              }}
            />
          </td>
          <td className={vpMode && tint && ov.lt ? 'vp-ov' : undefined}>
            <button type="button" className="cad-lp-cell cad-lp-ltbtn" aria-label={vpMode ? `${r.name} VP linetype` : `${r.name} linetype`}
              onClick={() => setDlg({ kind: 'lt', rows: targetRows(r), vp: vpMode })}>
              <LinetypePreviewSvg lt={effLt ?? 'continuous'} linetypes={linetypes} width={28} />
              <span>{linetypeLabelOf(effLt ?? 'continuous', linetypes)}</span>
            </button>
          </td>
          <td className={`cad-lp-mono${vpMode && tint && ov.lw !== undefined ? ' vp-ov' : ''}`}>
            <button type="button" className="cad-lp-cell cad-lp-mono" aria-label={vpMode ? `${r.name} VP lineweight` : `${r.name} lineweight`}
              onClick={() => setDlg({ kind: 'lw', rows: targetRows(r), vp: vpMode })}>
              {effLw ? `${effLw.toFixed(2)} mm` : 'Default'}
            </button>
          </td>
          <td className={`cad-lp-mono${vpMode && tint && ov.transparency !== undefined ? ' vp-ov' : ''}`}>
            <button type="button" className="cad-lp-cell cad-lp-mono" aria-label={vpMode ? `${r.name} VP transparency` : `${r.name} transparency`}
              onClick={() => setDlg({ kind: 'transp', rows: targetRows(r), vp: vpMode })}>
              {`${effTransp ?? 0}%`}
            </button>
          </td>
          {!vpMode && (
            <td className="c">{icon(r, 'new viewport freeze', !!r.newVpFreeze, <Snowflake size={12} />, <Sun size={12} />, { newVpFreeze: !r.newVpFreeze })}</td>
          )}
          <td className="cad-lp-desc" title={r.description || TIP.desc} onClick={() => setDescEdit({ key: r.key, row: r, value: r.description ?? '' })}>
            {descEdit?.key === r.key ? (
              <input autoFocus aria-label={`${r.name} description`} maxLength={255} value={descEdit.value}
                onChange={(e) => setDescEdit({ ...descEdit, value: e.target.value })}
                onBlur={commitDesc}
                onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commitDesc(); } else if (e.key === 'Escape') { e.preventDefault(); setDescEdit(null); } }} />
            ) : (r.description || '')}
          </td>
          <td className="num">{r.count.toLocaleString('en-GB')}</td>
        </tr>
      );
    })
  ] : [];

  const treeItem = (t: Tree, label: string, count: number, depth = 0, onRemove?: () => void) => (
    <div key={t} className="cad-lp-tree-row">
      <button type="button" className={tree === t ? 'on' : undefined} style={{ paddingLeft: 6 + depth * 12 }} aria-pressed={tree === t} onClick={() => setTree(t)}>
        <span>{label}</span>
        <span className="cad-lp-cnt">{count}</span>
      </button>
      {onRemove && <button type="button" className="cad-lp-tree-del" aria-label={`Delete filter ${label}`} onClick={onRemove}><X size={10} /></button>}
    </div>
  );

  const newLayer = () => { const name = onNew(); pick(`drawn:${name}`); setEdit({ key: `drawn:${name}`, name, value: name }); setNote(''); };
  const newVpFrozenLayer = () => {
    const name = onNewVpFrozen ? onNewVpFrozen() : onNew();
    if (!onNewVpFrozen) onApply([{ key: `drawn:${name}`, name, group: 'drawn', on: true, freeze: false, lock: false, print: true, count: 0 }], { newVpFreeze: true });
    pick(`drawn:${name}`); setEdit({ key: `drawn:${name}`, name, value: name }); setNote('');
  };

  const resetVp = () => {
    if (!viewport?.resetOverrides) return;
    const pickedWithOv = picked.filter(rowHasVpOverride);
    if (pickedWithOv.length) {
      viewport.resetOverrides(pickedWithOv.map((r) => r.name));
      setNote(`Reset VP overrides on ${pickedWithOv.length} layer${pickedWithOv.length === 1 ? '' : 's'}.`);
    } else {
      viewport.resetOverrides();
      setNote('All VP overrides reset in this viewport.');
    }
  };

  const saveGroupFilter = () => {
    const name = (groupPrompt ?? '').trim();
    if (!name || !onSaveFilter) { setGroupPrompt(null); return; }
    const members = picked.length ? picked.map((r) => r.name) : shown.map((r) => r.name);
    const flt: LayerFilterDef = { id: `gf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, kind: 'group', name, layers: members };
    onSaveFilter(flt);
    setTree(`flt:${flt.id}`);
    setGroupPrompt(null);
    setNote(`Group filter "${name}" saved (${members.length} layer${members.length === 1 ? '' : 's'}).`);
  };

  return (
    <section className="cad-lpal" aria-label="Layer palette" tabIndex={-1} onKeyDown={keys}>
      <div className="cad-lp-head">
        <span>Layers — {file}</span>
        {viewport && <span className="cad-lp-badge">{viewport.name}{viewport.scaleLabel ? ` · ${viewport.scaleLabel}` : ''}{vpCount ? ` · ${vpCount} VP override${vpCount === 1 ? '' : 's'} active` : ''}</span>}
        <span className="sp" />
        {onDetach && <button type="button" aria-label="Open layers in a window" title="Open in a window" onClick={onDetach}><ExternalLink size={12} /></button>}
        {onDock && <button type="button" aria-label="Dock the layer palette" title="Dock back into Design CAD" onClick={onDock}><PanelLeft size={12} /></button>}
        <button type="button" aria-label="Close the layer palette" title="Close (LM)" onClick={onClose}><X size={13} /></button>
      </div>
      <div className="cad-lp-tb">
        <button type="button" className="cad-lp-btn" title="New layer" aria-label="New layer" onClick={newLayer}><Plus size={14} /></button>
        <button type="button" className="cad-lp-btn" title="New layer frozen in all viewports" aria-label="New VP frozen layer" onClick={newVpFrozenLayer}><Snowflake size={12} /></button>
        <button type="button" className="cad-lp-btn" title="Delete layer (empty only)" aria-label="Delete layer" onClick={() => del(picked)}><Trash2 size={14} /></button>
        <button type="button" className="cad-lp-btn" title="Set current (CLAYER)" aria-label="Set current" onClick={() => setCurrent(picked[0])}><Check size={14} /></button>
        <span className="cad-lp-sep" />
        <button type="button" className="cad-lp-btn" title="Isolate (LAYISO)" onClick={() => { if (!picked.length) setNote('Select the layers to keep on first.'); else { setNote(''); onIsolate(picked); } }}>Iso</button>
        <button type="button" className="cad-lp-btn" title="Unisolate (LAYUNISO)" disabled={!isolated} onClick={onUnisolate}>Uniso</button>
        <span className="cad-lp-sep" />
        <button type="button" className="cad-lp-btn" title="Layer states manager (LAYERSTATE)" onClick={() => setDlg({ kind: 'states' })}><Layers size={12} /> Layer states</button>
        <button type="button" className="cad-lp-btn" title="Layer settings (LAYSETTINGS)" aria-label="Layer settings" onClick={() => setDlg({ kind: 'settings' })}><Settings size={12} /></button>
        {vpMode && <>
          <span className="cad-lp-sep" />
          <button type="button" className="cad-lp-btn vp" disabled={vpCount === 0} title="Reset VP overrides in this viewport" onClick={resetVp}><RotateCcw size={12} /> Reset VP overrides</button>
        </>}
        <input className="cad-lp-filter" aria-label="Filter layers" placeholder="Filter layers…" title="Part of a name, or a pattern with * and ?" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      </div>
      <div className="cad-lp-body">
        <div className="cad-lp-tree" role="group" aria-label="Layer filters">
          {treeItem('all', 'All', rows.length)}
          {treeItem('used', 'In use', rows.filter((r) => inTree(r, 'used')).length, 1)}
          {vpMode && treeItem('vpov', 'Viewport Overrides', vpCount, 1)}
          {treeItem('drawn', 'Drawn in the app', rows.filter((r) => r.group === 'drawn').length, 1)}
          {treeItem('arch', 'Architect\'s', rows.filter((r) => r.group === 'arch').length, 1)}
          {refNames.map((n) => treeItem(`ref:${n}`, `Ref: ${n}`, rows.filter((r) => r.group === 'ref' && r.ref === n).length, 1))}
          {(onSaveFilter || filters.length > 0) && (
            <>
              <div className="cad-lp-tree-sec">
                <span>Filters</span>
                {onSaveFilter && (
                  <span className="cad-lp-tree-acts">
                    <button type="button" title="New property filter" aria-label="New property filter" onClick={() => setDlg({ kind: 'propFilter' })}><Filter size={10} /></button>
                    <button type="button" title="New group filter from selection" aria-label="New group filter" onClick={() => setGroupPrompt('')}>+Grp</button>
                  </span>
                )}
              </div>
              {groupPrompt !== null && (
                <div style={{ padding: '2px 6px 4px', display: 'flex', gap: 3 }}>
                  <input autoFocus aria-label="Group filter name" placeholder="Group name…" style={{ width: '100%', minWidth: 0, fontSize: 11 }} value={groupPrompt}
                    onChange={(e) => setGroupPrompt(e.target.value)}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); saveGroupFilter(); } else if (e.key === 'Escape') setGroupPrompt(null); }} />
                  <button type="button" style={{ fontSize: 10 }} onClick={saveGroupFilter}>Add</button>
                </div>
              )}
              {filters.map((f) => treeItem(
                `flt:${f.id}`,
                f.name,
                rows.filter((r) => matchesLayerFilter(r, f, rowHasVpOverride(r))).length,
                0,
                onDeleteFilter ? () => { onDeleteFilter(f.id); if (tree === `flt:${f.id}`) setTree('all'); } : undefined
              ))}
            </>
          )}
          {filter.trim() && <div className="cad-lp-tf">Filter: {filter.trim()}</div>}
          <label className="cad-lp-tree-foot">
            <input type="checkbox" aria-label="Invert filter" checked={invertFilter} onChange={(e) => setInvertFilter(e.target.checked)} />
            <span>Invert filter</span>
          </label>
        </div>
        <div className="cad-lp-grid">
          <table aria-label="Layers">
            <colgroup>
              <col style={{ width: 22 }} />
              <col style={{ width: 136 }} />
              <col style={{ width: 24 }} />
              <col style={{ width: 24 }} />
              <col style={{ width: 24 }} />
              <col style={{ width: 24 }} />
              {vpMode && <col style={{ width: 30 }} />}
              {vpMode && <col style={{ width: 34 }} />}
              <col style={{ width: 92 }} />
              <col style={{ width: 102 }} />
              <col style={{ width: 64 }} />
              <col style={{ width: 52 }} />
              {!vpMode && <col style={{ width: 36 }} />}
              <col style={{ minWidth: 110 }} />
              <col style={{ width: 42 }} />
            </colgroup>
            <thead><tr>
              {head('', TIP.cur)}
              <th>Name</th>
              {head('On', TIP.on, 'c')}
              {head('Fr', TIP.freeze, 'c')}
              {head('Lk', TIP.lock, 'c')}
              {head('Pr', TIP.print, 'c')}
              {vpMode && head('VP Frz', `Frozen in ${viewport.name} only.`, 'c vp-h')}
              {vpMode && head('New VP', TIP.newVp, 'c vp-h')}
              {head(vpMode ? 'VP Colour' : 'Colour', TIP.colour, vpMode ? 'vp-h' : undefined)}
              {head(vpMode ? 'VP Linetype' : 'Linetype', 'Linetype (click to choose or load .lin)', vpMode ? 'vp-h' : undefined)}
              {head(vpMode ? 'VP Weight' : 'Weight', 'Lineweight in mm (click to choose)', vpMode ? 'vp-h' : undefined)}
              {head(vpMode ? 'VP Transp.' : 'Transp.', TIP.transp, vpMode ? 'vp-h' : undefined)}
              {!vpMode && head('New VP', TIP.newVp, 'c')}
              {head('Description', TIP.desc)}
              {head('#', TIP.count, 'num')}
            </tr></thead>
            <tbody>
              {groupRows(shown.filter((r) => r.group === 'drawn'), 'Drawn in the app')}
              {groupRows(shown.filter((r) => r.group === 'arch'), 'Architect\'s drawing')}
              {refNames.flatMap((n) => groupRows(shown.filter((r) => r.group === 'ref' && r.ref === n), `Reference ${n}`))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="cad-lp-foot" role="status">
        <span>Current layer: {current} · {rows.length} layers{shown.length !== rows.length ? ` · ${shown.length} shown by filter` : ''}{picked.length > 1 ? ` · ${picked.length} selected` : ''}</span>
        {note && <span className="cad-lp-note">{note}</span>}
      </div>
      {onResizeStart && <span className="cad-dock-grip left" role="separator" aria-orientation="vertical" aria-label="Layer palette width" onPointerDown={onResizeStart} />}

      {dlg?.kind === 'lt' && (
        <LinetypeDialog
          title={dlg.vp ? 'VP linetype' : 'Select linetype'}
          value={dlg.vp ? vpOv(dlg.rows[0]).lt : dlg.rows[0].lt}
          allowClear={dlg.vp}
          linetypes={linetypes}
          ltScale={dlg.vp ? undefined : ltScale}
          onLtScale={dlg.vp ? undefined : onLtScale}
          onLoadLin={onLoadLin}
          onDeleteUnusedLin={onDeleteUnusedLin}
          unusedLinCount={unusedLinCount}
          onOk={(lt) => {
            if (dlg.vp) applyVpOverride(dlg.rows, { lt });
            else onApply(dlg.rows, { lt });
            setDlg(null);
          }}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === 'lw' && (
        <LineweightDialog
          title={dlg.vp ? 'VP lineweight' : 'Lineweight'}
          value={dlg.vp ? vpOv(dlg.rows[0]).lw : dlg.rows[0].lw}
          allowClear={dlg.vp}
          showLineweights={showLineweights}
          onToggleLwt={onToggleLwt}
          onOk={(lw) => {
            if (dlg.vp) applyVpOverride(dlg.rows, { lw });
            else onApply(dlg.rows, { lw });
            setDlg(null);
          }}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === 'transp' && (
        <TransparencyDialog
          title={dlg.vp ? 'VP transparency' : 'Layer transparency'}
          targetLabel={dlg.rows.length === 1 ? dlg.rows[0].name : `${dlg.rows.length} layers`}
          value={dlg.vp ? vpOv(dlg.rows[0]).transparency : dlg.rows[0].transparency}
          allowClear={dlg.vp}
          onOk={(transparency) => {
            if (dlg.vp) applyVpOverride(dlg.rows, { transparency });
            else onApply(dlg.rows, { transparency });
            setDlg(null);
          }}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === 'states' && (
        <LayerStatesDialog
          states={states}
          hasViewport={vpMode}
          onSave={(name, desc) => { onSaveState(name, desc); setNote(`Layer state ${name} saved.`); }}
          onUpdate={(name) => { if (onUpdateState) onUpdateState(name); else onSaveState(name); setNote(`Layer state ${name} updated.`); }}
          onRename={(from, to, desc) => { onRenameState?.(from, to, desc); setNote(`Layer state renamed to ${to}.`); }}
          onDelete={(name) => { onDeleteState(name); setNote(`Layer state ${name} deleted.`); }}
          onRestore={(name, mask) => { onRestoreState(name, mask); setNote(`Layer state ${name} restored.`); }}
          onImport={(state) => { onImportState?.(state); setNote(`Layer state ${state.name} imported.`); }}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === 'settings' && (
        <LayerSettingsDialog
          settings={layerSettings}
          onOk={(next) => { onLayerSettings?.(next); setDlg(null); setNote('Layer settings updated.'); }}
          onClose={() => setDlg(null)}
        />
      )}
      {dlg?.kind === 'propFilter' && (
        <LayerFilterDialog
          onOk={(flt) => { onSaveFilter?.(flt); setTree(`flt:${flt.id}`); setDlg(null); setNote(`Filter "${flt.name}" added.`); }}
          onClose={() => setDlg(null)}
        />
      )}
    </section>
  );
}
