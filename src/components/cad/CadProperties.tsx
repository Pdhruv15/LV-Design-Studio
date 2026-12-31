import { useState, type ReactNode } from 'react';
import { ExternalLink, Filter, MousePointerClick, PanelLeft, X } from 'lucide-react';
import { clampTransparency, LINEWEIGHTS, linetypeOptions, styleOf, withProps, type LayerStyle, type LinetypeId, type ObjectProps } from '../../model/cadLayerStyle';
import type { CustomLinetype } from '../../model/cadLinetypes';
import { DIM_EXT_OPTS, DIM_PRECS, dimArrowRows, geometryRows, geomKind, hatchRows, kindChoices, kindLabel, parseTyped, sharedInsertAttrs, sharedValue, shownValue, textRows, withDimStyle, withHatchPattern, withInsertAttr, withMleaderStyle, withProp, type PropDef } from '../../model/cadProps';
import { TRAY_SERVICES, TRAY_WIDTHS } from '../../model/cadSketch';
import { TEXT_FRAMES, TEXT_JUSTS } from '../../model/cadText';
import { NOTE_ATTACHES } from '../../model/cadMtext';
import { DIM_ARROWS, STANDARD, type CadDimStyle, type CadMleaderStyle } from '../../model/cadStyles';
import { blockDefOf, type CadBlockDef } from '../../model/cadBlocks';
import { feederFor } from '../../model/cadAttributes';
import { HATCH_IDS, HATCH_PATTERNS, type CustomPattern } from '../../model/cadHatch';
import { CAD_UNITS } from '../../model/cadUnits';
import { standInHandle } from '../../model/cadTakeOver';
import { fittingCounts, type TrayFitting } from '../../model/cadTrayFittings';
import type { CadObject } from '../../engines/cad/cadEngine';
import type { Feeder, SketchItem } from '../../types';
import { ColourPicker } from './ColourPicker';
import { CadDeviceProperties, type DevicePropertiesProps } from './CadDeviceProperties';
import { LABEL, sketchEditsFor, type SketchEdit } from './SketchEditPanel';
import './cadProperties.css';

/** Design CAD → Properties palette (Ctrl/Cmd+1), docked on the right while a drawing is open: header selection bar
 * (kind filter, Quick Select, Select Objects), General (layer, colour, linetype, linetype scale,
 * lineweight, transparency, plot), Geometry, Text, Hatch, Lines & Arrows, Attributes and Misc of the drawn and
 * architect objects picked. With nothing picked: the defaults for new objects. Mixed values show "varies", apart
 * from ByLayer. Each change is one undo step. */

const VARIES = '__varies';
const CIRCUIT_TAGS = new Set(['CIRCUIT', 'CCT', 'CKT']);
const TRANSPARENCY_PRESETS = [0, 10, 20, 25, 30, 40, 45, 50, 60, 70, 75, 80, 90];
const ANNO_SCALES = [20, 25, 50, 75, 100, 125, 150, 200, 250, 500];
type Shown = number | string | undefined | 'varies';

const transparencyOpts = (extra?: number): number[] =>
  extra !== undefined && !TRANSPARENCY_PRESETS.includes(extra)
    ? [...TRANSPARENCY_PRESETS, extra].sort((a, b) => a - b)
    : TRANSPARENCY_PRESETS;

export interface CableInfo {
  id: string;
  label: string;
  lengthM?: number;
  verticalM?: number;
  trayRoute?: string;
  size?: string;
}

export interface ArchObjectInfo {
  obj: CadObject;
  layerName: string;
  layerColor?: string;
}

export function PropertiesPalette({
  items, devices, devicePanel, layers, styles, current, newProps = {}, linetypes, textMm, k,
  onItems, onCurrent, onNewProps, onTextMm, onClose, onDetach, onDock, bare, titleBlock, blocks = [],
  onQuickSelect, onSelectObjects, onEdit,
  annoScale = 100, onAnnoScale, drawingUnits, drawingFormat, linkedLevel, fileName,
  textStyles, dimStyles, dimStyleCurrent, onDimStyleCurrent, mleaderStyles, patterns,
  trayRoutes, fittings, cables, onFeederVertical, feeders, onRefreshTable, archObject, onAction
}: {
  items: SketchItem[];
  /** Devices picked with them (count when `devicePanel` is not passed). */
  devices: number;
  /** Placed devices selected: edited inline inside the palette via CadDeviceProperties. */
  devicePanel?: DevicePropertiesProps;
  layers: string[];
  styles: Record<string, LayerStyle>;
  current: string;
  /** The colour, linetype, lineweight, transparency and linetype scale new objects take (absent = ByLayer / 1). */
  newProps?: ObjectProps;
  /** Loaded .lin linetypes of the project, listed after the built-ins. */
  linetypes?: CustomLinetype[];
  /** Annotation text height on paper (mm), for new text. */
  textMm: number;
  /** Metres per drawing unit. */
  k: number;
  onItems: (next: SketchItem[], what: string) => void;
  onCurrent: (layer: string) => void;
  /** New objects' general properties set (a key with `undefined`: back to ByLayer / 1). */
  onNewProps?: (patch: ObjectProps) => void;
  onTextMm: (mm: number) => void;
  onClose?: () => void;
  /** Opens the properties palette in its own window (when docked). */
  onDetach?: () => void;
  /** Docks the properties palette back into the CAD window (when in its own window). */
  onDock?: () => void;
  /** Inside the properties dock, which has the title and the fold button: no header of its own. */
  bare?: boolean;
  /** The drawing's own blocks: inserts' attributes and metadata are read from here. */
  blocks?: CadBlockDef[];
  /** A title block drawing (src/model/titleBlockCad.ts): its fields to place with a click, and Save as template. */
  titleBlock?: { name: string; fields: string[]; onField: (field: string) => void; onSave: () => void };
  /** Several drawn objects picked: the edits of the whole selection (Join, Mirror, Scale, Array…). */
  onEdit?: (e: SketchEdit) => void;
  /** Opens Quick Select (QSELECT). */
  onQuickSelect?: () => void;
  /** Starts interactive object selection. */
  onSelectObjects?: () => void;
  /** Annotation scale denominator (e.g. 100 for 1 : 100). */
  annoScale?: number;
  onAnnoScale?: (scale: number) => void;
  /** Drawing metadata shown when nothing is selected. */
  drawingUnits?: string;
  drawingFormat?: string;
  linkedLevel?: string;
  fileName?: string;
  /** Project text, dimension and multileader styles, and custom hatch patterns. */
  textStyles?: string[];
  dimStyles?: CadDimStyle[];
  dimStyleCurrent?: string;
  onDimStyleCurrent?: (name: string) => void;
  mleaderStyles?: CadMleaderStyle[];
  patterns?: CustomPattern[];
  /** Project tray routes and calculated fittings on the plan. */
  trayRoutes?: { id: string; name: string; from?: string; to?: string }[];
  fittings?: TrayFitting[];
  /** Project cables / feeders for cable route assignment and summary. */
  cables?: CableInfo[];
  onFeederVertical?: (feederId: string, verticalM: number) => void;
  /** Project feeders for live CIRCUIT/CCT/CKT attribute matching on block inserts. */
  feeders?: Pick<Feeder, 'id' | 'name'>[];
  /** Refreshes project-data tables (TABLEUPDATE). */
  onRefreshTable?: () => void;
  /** Read-only architect object from the opened drawing (when it has no editable stand-in). */
  archObject?: ArchObjectInfo;
  /** Quick object actions (Move, Copy, Rotate, Erase). */
  onAction?: (action: 'move' | 'copy' | 'rotate' | 'erase') => void;
}) {
  const [kind, setKind] = useState('');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const [vtx, setVtx] = useState(0);
  const [edit, setEdit] = useState<{ key: string; draft: string } | null>(null);
  const [note, setNote] = useState('');
  // The kind chosen, while the picked objects still have it (a polyline closed becomes a closed polyline): else All.
  const shownKind = kind && items.some((it) => kindLabel(it) === kind) ? kind : '';
  const sel = shownKind ? items.filter((it) => kindLabel(it) === shownKind) : items;
  const choices = kindChoices(items);
  const kinds = new Set(sel.map(geomKind));
  const gk = kinds.size === 1 ? [...kinds][0] : undefined;
  const one = sel.length === 1 ? sel[0] : undefined;
  const blankTable = gk === 'dtable' && sel.every((it) => it.dtable?.kind === 'blank');
  const geom = gk ? geometryRows(gk, sel).filter((d) => (one || (d.key !== 'vx' && d.key !== 'vy' && d.key !== 'bulge')) && !(blankTable && (d.key === 'tscope' || d.key === 'theading'))) : [];
  const text = blankTable && sel.every((it) => it.kind === 'text') ? textRows('text') : gk ? textRows(gk) : [];
  const dimArrows = gk ? dimArrowRows(gk) : [];
  const hatch = sel.length > 0 && sel.every((it) => it.hatch) ? hatchRows() : [];
  const insertAttrs = gk === 'insert' ? sharedInsertAttrs(sel, blocks) : [];
  const vi = one ? Math.min(vtx, one.pts.length - 1) : 0;
  const unitsPerMm = (annoScale / 1000) / k;

  const shared = <K extends 'layer' | 'color' | 'lt' | 'lw'>(key: K) => {
    const v = new Set(sel.map((it) => it[key]));
    return v.size === 1 ? { v: [...v][0] } : 'varies' as const;
  };
  const sharedTransp = (): { v: number | undefined } | 'varies' => {
    const vals = sel.map((it) => clampTransparency(it.transparency));
    return vals.every((x) => x === vals[0]) ? { v: vals[0] } : 'varies';
  };
  const sharedLtScale = (): { v: number } | 'varies' => {
    const vals = sel.map((it) => (it.ltScale !== undefined && Number.isFinite(it.ltScale) && it.ltScale > 0 ? it.ltScale : 1));
    return vals.every((x) => Math.abs(x - vals[0]) < 1e-9) ? { v: vals[0] } : 'varies';
  };

  const general = (patch: ObjectProps & { layer?: string }, what: string) => { setNote(''); onItems(sel.map((it) => withProps(it, patch)), what); };

  const setValue = (def: PropDef, typed: string) => {
    const value = parseTyped(def, typed);
    if (value === undefined) { setNote(`${def.label}: type a number.`); return false; }
    const next = sel.map((it) => {
      if (def.key === 'hpattern') return withHatchPattern(it, String(value), patterns);
      if (def.key === 'dstyle' && dimStyles?.length) {
        const st = dimStyles.find((s) => s.name === String(value));
        if (st) return withDimStyle(it, st, unitsPerMm);
      }
      if (def.key === 'mlstyle' && mleaderStyles?.length) {
        const st = mleaderStyles.find((s) => s.name === String(value));
        if (st) return withMleaderStyle(it, st, unitsPerMm);
      }
      return withProp(it, def.key, value, k, vi);
    });
    const ok = next.filter((x): x is SketchItem => !!x);
    if (!ok.length) { setNote(`${def.label}: ${typed} does not fit ${sel.length === 1 ? 'this object' : 'these objects'}.`); return false; }
    setNote(ok.length < sel.length ? `${def.label} set on ${ok.length} of ${sel.length}; the others do not take it.` : '');
    onItems(ok, `${sel.length === 1 ? kindLabel(sel[0]) : `${ok.length} objects`}: ${def.label.toLowerCase()} ${shownValue(def, value) || 'cleared'}`);
    return true;
  };

  // Click a value to edit it; Tab goes to the next row that takes a typed value.
  const typed = [...geom, ...hatch, ...text, ...dimArrows].filter((d) => !d.ro && !SELECTS.has(d.key));
  const start = (def: PropDef, v: Shown) => setEdit({ key: def.key, draft: v === 'varies' || v === undefined ? '' : typeof v === 'number' ? v.toFixed(def.unit === 'deg' ? 1 : 2) : v });
  const commit = (def: PropDef, move = 0) => {
    if (!edit) return;
    const v = sharedValue(sel, def.key, k, vi);
    const was = v === 'varies' || v === undefined ? '' : typeof v === 'number' ? v.toFixed(def.unit === 'deg' ? 1 : 2) : v;
    if (edit.draft !== was && !setValue(def, edit.draft)) return;
    const i = typed.findIndex((d) => d.key === def.key), nx = move ? typed[i + move] : undefined;
    if (nx) start(nx, sharedValue(sel, nx.key, k, vi)); else setEdit(null);
  };

  const row = (label: string, value: ReactNode, title?: string) => (
    <div className="cad-pp-row" key={label}><span className="k" title={title}>{label}</span><span className="v">{value}</span></div>
  );
  const varies = <i className="cad-pp-vr">varies</i>;

  const selectOptsFor = (def: PropDef, v: Shown): [string, string][] => {
    if (def.key === 'width') return [...new Set([...TRAY_WIDTHS.map(String), ...(typeof v === 'string' && v !== 'varies' ? [v] : [])])].map((w) => [w, `${w} mm`]);
    if (def.key === 'service') return [['', 'None'], ...[...new Set([...TRAY_SERVICES, ...(typeof v === 'string' && v && v !== 'varies' ? [v] : [])])].map((s): [string, string] => [s, s])];
    if (def.key === 'troute') {
      const list: [string, string][] = [['', 'Not assigned'], ...(trayRoutes ?? []).map((r): [string, string] => [r.name, r.from || r.to ? `${r.name} · ${r.from ?? ''} → ${r.to ?? ''}` : r.name])];
      if (typeof v === 'string' && v && v !== 'varies' && !list.some(([id]) => id === v)) list.push([v, v]);
      return list;
    }
    if (def.key === 'cfeeder') {
      const list: [string, string][] = (cables ?? []).map((c) => [c.id, c.label]);
      if (typeof v === 'string' && v && v !== 'varies' && !list.some(([id]) => id === v)) list.push([v, `${v} (missing)`]);
      return list.length ? list : [['', 'None']];
    }
    if (def.key === 'just') return TEXT_JUSTS.map((j) => [j.id, j.label]);
    if (def.key === 'tstyle') return [...new Set([STANDARD, ...(textStyles ?? []), ...(typeof v === 'string' && v !== 'varies' ? [v] : [])])].map((s) => [s, s]);
    if (def.key === 'dstyle') return [...new Set([STANDARD, ...(dimStyles ?? []).map((s) => s.name), ...(typeof v === 'string' && v !== 'varies' ? [v] : [])])].map((s) => [s, s]);
    if (def.key === 'mlstyle') return [...new Set([STANDARD, ...(mleaderStyles ?? []).map((s) => s.name), ...(typeof v === 'string' && v !== 'varies' ? [v] : [])])].map((s) => [s, s]);
    if (def.key === 'dprec') return DIM_PRECS.map((p) => [p, p]);
    if (def.key === 'dext') return DIM_EXT_OPTS.map((o) => [o, o]);
    if (def.key === 'attach') return NOTE_ATTACHES.map((j) => [j.id, j.label]);
    if (def.key === 'mlarrow' || def.key === 'darrow') return DIM_ARROWS.map((a) => [a.id, a.label]);
    if (def.key === 'frame') return TEXT_FRAMES.map((f) => [f.id, f.label]);
    if (def.key === 'htype') return [['Pattern', 'Pattern'], ['Solid', 'Solid']];
    if (def.key === 'hpattern') {
      const list: [string, string][] = [
        ...HATCH_IDS.map((id): [string, string] => [id.toUpperCase(), HATCH_PATTERNS[id].label]),
        ...(patterns ?? []).map((p): [string, string] => [p.name, p.label ? `${p.name} (${p.label})` : p.name])
      ];
      if (typeof v === 'string' && v && v !== 'varies' && !list.some(([id]) => id.toLowerCase() === v.toLowerCase())) list.push([v, v]);
      return list;
    }
    if (def.key === 'tscope') return [['All levels', 'All levels'], ['This level', 'This level']];
    return [['Yes', 'Yes'], ['No', 'No']];
  };

  const valueRow = (def: PropDef) => {
    const v = sharedValue(sel, def.key, k, vi);
    if (SELECTS.has(def.key)) {
      const opts = selectOptsFor(def, v);
      const valStr = v === 'varies' ? VARIES : String(v ?? '');
      const matchedOpt = opts.find(([id]) => id === valStr || (def.key === 'hpattern' && id.toLowerCase() === valStr.toLowerCase()))?.[0] ?? valStr;
      return row(def.label, (
        <select aria-label={def.label} value={v === 'varies' ? VARIES : matchedOpt} onChange={(e) => { if (e.target.value !== VARIES) setValue(def, e.target.value); }}>
          {v === 'varies' && <option value={VARIES} disabled>varies</option>}
          {opts.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
        </select>
      ));
    }
    if (def.ro) return row(def.label, <span className="ro">{v === 'varies' ? varies : shownValue(def, v)}</span>);
    if (edit?.key === def.key) {
      return row(def.label, (
        <input autoFocus aria-label={def.label} className={def.text ? undefined : 'r'} value={edit.draft} onChange={(e) => setEdit({ key: def.key, draft: e.target.value })} onBlur={() => commit(def)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commit(def); }
            else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); setNote(''); }
            else if (e.key === 'Tab') { e.preventDefault(); commit(def, e.shiftKey ? -1 : 1); }
          }} />
      ));
    }
    return row(def.label, <button type="button" className={`cad-pp-val${def.text ? '' : ' r'}`} aria-label={def.label} onClick={() => start(def, v)}>{v === 'varies' ? varies : shownValue(def, v)}</button>);
  };

  const section = (id: string, title: string, body: ReactNode) => (
    <div key={id}>
      <button type="button" className="cad-pp-sec" aria-expanded={!fold[id]} onClick={() => setFold({ ...fold, [id]: !fold[id] })}>{fold[id] ? '▸' : '▾'} {title}</button>
      {!fold[id] && <div className="cad-pp-kv">{body}</div>}
    </div>
  );
  const byLayer = <span className="cad-pp-by">ByLayer</span>;
  const plots = () => {
    const p = new Set(sel.map((it) => !styleOf(styles, it.layer).noPrint));
    return p.size > 1 ? varies : <span className="cad-pp-by">{[...p][0] ? 'Yes' : 'No'} (layer)</span>;
  };

  const lay = shared('layer'), lt = shared('lt'), lw = shared('lw'), tr = sharedTransp(), lts = sharedLtScale();
  const trays = sel.some((it) => it.tray || it.cable);
  const ltOpts = linetypeOptions(linetypes);
  const ltWith = (v: LinetypeId | undefined) => (v && !ltOpts.some((o) => o.value === v) ? [...ltOpts, { value: v, label: v }] : ltOpts);
  const hasDevices = (devicePanel?.items.length ?? 0) > 0;
  const standInHandles = [...new Set(sel.map((it) => standInHandle(it.id)).filter((h): h is string => !!h))];
  const isStandIn = standInHandles.length > 0;
  const isMask = sel.length > 0 && sel.every((it) => it.kind === 'pline' && !!it.mask);

  // Tray fittings summary for selected tray run(s).
  const trayFittingsText = (() => {
    if (gk !== 'tray' || !fittings) return undefined;
    const ids = new Set(sel.map((it) => it.id));
    const mine = fittings.filter((f) => f.runs.some((id) => ids.has(id)));
    return mine.length ? fittingCounts(mine).map(([l, n]) => `${n} × ${l}`).join(', ') : 'None';
  })();

  // Feeder info for selected cable route(s) when they share one feeder.
  const sharedCableInfo = (() => {
    if (gk !== 'cable' || !cables) return undefined;
    const fids = new Set(sel.map((it) => it.cable?.feederId).filter(Boolean));
    if (fids.size !== 1) return undefined;
    return cables.find((c) => c.id === [...fids][0]);
  })();

  // Block metadata (explodable & units) when all selected inserts share one definition.
  const sharedBlockDef = (() => {
    if (gk !== 'insert') return undefined;
    const names = new Set(sel.map((it) => (it.block ?? '').toLowerCase()).filter(Boolean));
    if (names.size !== 1) return undefined;
    return blockDefOf(blocks, sel[0].block);
  })();

  const renderArchObject = (ao: ArchObjectInfo) => {
    const o = ao.obj;
    const attrs = Object.entries(o.attrs ?? {});
    return (
      <>
        <div className="cad-pp-banner info">From architect&apos;s file (read-only)</div>
        {section('general', 'General', <>
          {row('Layer', <span className="ro">{ao.layerColor && <i className="cad-pp-sw" style={{ background: ao.layerColor }} />}{ao.layerName}</span>)}
          {row('Source', <span className="ro">Opened drawing</span>)}
        </>)}
        {section('geometry', 'Geometry', <>
          {o.text !== undefined && row('Text', <span className="ro">{o.text}</span>)}
          {o.radius !== undefined && row('Radius', <span className="ro">{(o.radius * k).toFixed(2)} m</span>)}
          {o.length !== undefined && row(o.closed ? 'Perimeter' : 'Length', <span className="ro">{(o.length * k).toFixed(2)} m</span>)}
          {o.area !== undefined && row('Area', <span className="ro">{(o.area * k * k).toFixed(2)} m²</span>)}
          {o.vertices !== undefined && row('Vertices', <span className="ro">{o.vertices}</span>)}
          {o.vertices !== undefined && row('Closed', <span className="ro">{o.closed ? 'Yes' : 'No'}</span>)}
        </>)}
        {attrs.length > 0 && section('attrs', 'Attributes', attrs.map(([tag, val]) => row(tag, <span className="ro">{val || '—'}</span>)))}
        {section('misc', 'Misc', <>
          {o.block && row('Block', <span className="ro">{o.block}</span>)}
          {row('Handle', <span className="ro">{o.handle}</span>)}
          {fileName && row('Source file', <span className="ro">{fileName}</span>)}
        </>)}
        {onAction && (
          <div className="cad-pp-actions">
            <button type="button" className="chip" onClick={() => onAction('erase')}>Erase</button>
          </div>
        )}
      </>
    );
  };

  return (
    <section className="cad-ppal" aria-label="Properties palette">
      {!bare && (
        <div className="cad-lp-head">
          Properties<span className="sp" />
          {onDetach && <button type="button" aria-label="Open properties in a window" title="Open in a window" onClick={onDetach}><ExternalLink size={12} /></button>}
          {onDock && <button type="button" aria-label="Dock the properties palette" title="Dock back into Design CAD" onClick={onDock}><PanelLeft size={12} /></button>}
          <button type="button" aria-label="Close the properties palette" title="Show / hide (Ctrl/Cmd+1)" onClick={onClose}><X size={13} /></button>
        </div>
      )}
      <div className="cad-pp-selbar">
        {items.length > 0 ? (
          <select className="cad-pp-kind" aria-label="Objects shown" value={shownKind} onChange={(e) => { setKind(e.target.value); setEdit(null); setVtx(0); }}>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.label} ({c.n})</option>)}
          </select>
        ) : archObject ? (
          <div className="cad-pp-kind ro">Opened drawing · {archObject.obj.kind} (1)</div>
        ) : (
          <div className="cad-pp-kind ro">{hasDevices ? `Devices (${devicePanel!.items.length})` : 'No selection'}</div>
        )}
        {onQuickSelect && (
          <button type="button" className="cad-pp-tbtn" aria-label="Quick select" title="Quick select (QSELECT)" onClick={onQuickSelect}><Filter size={12} /></button>
        )}
        {onSelectObjects && (
          <button type="button" className="cad-pp-tbtn" aria-label="Select objects" title="Select objects" onClick={onSelectObjects}><MousePointerClick size={12} /></button>
        )}
      </div>
      {items.length > 1 && !shownKind && choices.length > 2 && (
        <div className="cad-pp-mix">
          {choices.slice(1).map((c) => (
            <button key={c.id} type="button" className="cad-pp-chip" onClick={() => { setKind(c.id); setEdit(null); setVtx(0); }}>{c.label} ({c.n})</button>
          ))}
        </div>
      )}
      <div className="cad-pp-body">
        {!items.length && archObject ? renderArchObject(archObject) : <>
          {!items.length && !hasDevices && titleBlock && section('titleblock', `Title block: ${titleBlock.name}`, <>
            <p className="m">Draw its lines and texts at 1 : 1 mm. Click a field, then where it goes: it prints the sheet&apos;s value and goes to DWG as an attribute.</p>
            <div className="ds-tools">{titleBlock.fields.map((f) => <button key={f} type="button" className="chip" onClick={() => titleBlock.onField(f)}>{f}</button>)}</div>
            <div className="ds-tools"><button type="button" className="chip primary" onClick={titleBlock.onSave}>Save as template</button></div>
          </>)}
          {!items.length && !hasDevices ? <>
            {section('general', 'General', <>
              {row('Layer', <select aria-label="Current layer" value={current} onChange={(e) => onCurrent(e.target.value)}>{layers.map((l) => <option key={l} value={l}>{l}</option>)}</select>, 'New lines, polylines, rectangles, circles and arcs go on the current layer.')}
              {onNewProps ? <>
                {row('Colour', <ColourPicker label="Colour of new objects" value={newProps.color} onChange={(c) => onNewProps({ color: c })} />, 'New lines, polylines, rectangles, circles and arcs take this colour (also on the ribbon: Properties).')}
                {row('Linetype', (
                  <select aria-label="Linetype of new objects" className={!newProps.lt ? 'by' : undefined} value={newProps.lt ?? ''} onChange={(e) => onNewProps({ lt: (e.target.value || undefined) as LinetypeId | undefined })}>
                    <option value="">ByLayer</option>{ltWith(newProps.lt).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                ))}
                {row('Linetype scale', edit?.key === 'newLtScale' ? (
                  <input autoFocus aria-label="Linetype scale of new objects" className="r" value={edit.draft} onChange={(e) => setEdit({ key: 'newLtScale', draft: e.target.value })}
                    onBlur={() => setEdit(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); }
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      const n = Number(edit.draft.trim().replace(',', '.'));
                      if (Number.isFinite(n) && n > 0) { onNewProps({ ltScale: Math.abs(n - 1) < 1e-12 ? undefined : n }); setEdit(null); setNote(''); }
                      else setNote('Linetype scale: type a positive number, e.g. 1.00.');
                    }} />
                ) : <button type="button" className="cad-pp-val r" aria-label="Linetype scale of new objects" onClick={() => setEdit({ key: 'newLtScale', draft: (newProps.ltScale ?? 1).toFixed(2) })}>{(newProps.ltScale ?? 1).toFixed(2)}</button>)}
                {row('Lineweight', (
                  <select aria-label="Lineweight of new objects" className={newProps.lw === undefined ? 'by' : undefined} value={newProps.lw ?? ''} onChange={(e) => onNewProps({ lw: e.target.value === '' ? undefined : Number(e.target.value) })}>
                    <option value="">ByLayer</option>{LINEWEIGHTS.filter(Boolean).map((w) => <option key={w} value={w}>{w.toFixed(2)} mm</option>)}
                  </select>
                ))}
                {row('Transparency', (
                  <select aria-label="Transparency of new objects" className={newProps.transparency === undefined ? 'by' : undefined} value={newProps.transparency ?? ''} onChange={(e) => onNewProps({ transparency: e.target.value === '' ? undefined : Number(e.target.value) })}>
                    <option value="">ByLayer</option>{transparencyOpts(clampTransparency(newProps.transparency)).map((p) => <option key={p} value={p}>{p}%</option>)}
                  </select>
                ))}
              </> : <>
                {row('Colour', byLayer, 'New objects take their layer\'s colour, linetype, lineweight and transparency.')}
                {row('Linetype', byLayer)}
                {row('Linetype scale', <span className="ro">1.00</span>)}
                {row('Lineweight', byLayer)}
                {row('Transparency', byLayer)}
              </>}
              {row('Plot', <span className="cad-pp-by">{styleOf(styles, current).noPrint ? 'No' : 'Yes'} (layer)</span>)}
              {row('Text height', edit?.key === 'textMm' ? (
                <input autoFocus aria-label="Text height" className="r" value={edit.draft} onChange={(e) => setEdit({ key: 'textMm', draft: e.target.value })}
                  onBlur={() => setEdit(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); }
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const n = Number(edit.draft.replace(/\s*mm$/i, '').replace(',', '.'));
                    if (n > 0) { onTextMm(n); setEdit(null); setNote(''); } else setNote('Text height: type a height in mm, e.g. 2.5.');
                  }} />
              ) : <button type="button" className="cad-pp-val r" aria-label="Text height" onClick={() => setEdit({ key: 'textMm', draft: String(textMm) })}>{textMm} mm</button>, 'Paper height of new text, at the annotation scale.')}
              {onAnnoScale && row('Annotation scale', (
                <select aria-label="Annotation scale" value={annoScale} onChange={(e) => onAnnoScale(Number(e.target.value))}>
                  {[...new Set([...ANNO_SCALES, annoScale])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>1 : {s}</option>)}
                </select>
              ))}
              {dimStyleCurrent && onDimStyleCurrent && dimStyles && row('Dim style', (
                <select aria-label="Current dim style" value={dimStyleCurrent} onChange={(e) => onDimStyleCurrent(e.target.value)}>
                  {dimStyles.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                </select>
              ))}
              {devices > 0 && row('Devices', `${devices} picked`, 'Devices are edited in the panel below.')}
            </>)}
            {(drawingUnits || drawingFormat || linkedLevel) && section('misc', 'Misc (drawing)', <>
              {drawingUnits && row('Drawing units', <span className="ro">{drawingUnits}</span>)}
              {drawingFormat && row('Format', <span className="ro">{drawingFormat}</span>)}
              {linkedLevel && row('Linked level', <span className="ro">{linkedLevel}</span>)}
            </>)}
          </> : items.length > 0 ? <>
            {isStandIn && <div className="cad-pp-banner info">From architect&apos;s file — editing takes over as drawn object</div>}
            {section('general', 'General', <>
              {row('Layer', (
                <select aria-label="Object layer" value={lay === 'varies' ? VARIES : lay.v} disabled={trays} title={trays ? 'Trays and cable routes stay on their own layers' : undefined} onChange={(e) => { if (e.target.value !== VARIES) general({ layer: e.target.value }, `Layer ${e.target.value}`); }}>
                  {lay === 'varies' && <option value={VARIES} disabled>varies</option>}
                  {[...new Set([...layers, ...(lay !== 'varies' ? [lay.v] : [])])].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              ))}
              {row('Colour', <ColourPicker label="Object colour" value={shared('color') === 'varies' ? undefined : (shared('color') as { v?: string }).v} varies={shared('color') === 'varies'} onChange={(c) => general({ color: c }, 'Colour changed')} />)}
              {row('Linetype', (
                <select aria-label="Object linetype" className={lt !== 'varies' && !lt.v ? 'by' : undefined} value={lt === 'varies' ? VARIES : lt.v ?? ''} onChange={(e) => { if (e.target.value !== VARIES) general({ lt: (e.target.value || undefined) as LinetypeId | undefined }, 'Linetype changed'); }}>
                  {lt === 'varies' && <option value={VARIES} disabled>varies</option>}
                  <option value="">ByLayer</option>{ltWith(lt === 'varies' ? undefined : lt.v).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ))}
              {row('Linetype scale', edit?.key === 'ltScale' ? (
                <input autoFocus aria-label="Object linetype scale" className="r" value={edit.draft} onChange={(e) => setEdit({ key: 'ltScale', draft: e.target.value })}
                  onBlur={() => setEdit(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); setNote(''); }
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const n = Number(edit.draft.trim().replace(',', '.'));
                    if (Number.isFinite(n) && n > 0) { general({ ltScale: n }, `Linetype scale ${n.toFixed(2)}`); setEdit(null); }
                    else setNote('Linetype scale: type a positive number, e.g. 1.00.');
                  }} />
              ) : (
                <button type="button" className="cad-pp-val r" aria-label="Object linetype scale" onClick={() => setEdit({ key: 'ltScale', draft: lts === 'varies' ? '' : lts.v.toFixed(2) })}>
                  {lts === 'varies' ? varies : lts.v.toFixed(2)}
                </button>
              ))}
              {row('Lineweight', (
                <select aria-label="Object lineweight" className={lw !== 'varies' && lw.v === undefined ? 'by' : undefined} value={lw === 'varies' ? VARIES : lw.v ?? ''} onChange={(e) => { if (e.target.value !== VARIES) general({ lw: e.target.value === '' ? undefined : Number(e.target.value) }, 'Lineweight changed'); }}>
                  {lw === 'varies' && <option value={VARIES} disabled>varies</option>}
                  <option value="">ByLayer</option>{LINEWEIGHTS.filter(Boolean).map((w) => <option key={w} value={w}>{w.toFixed(2)} mm</option>)}
                </select>
              ))}
              {row('Transparency', (
                <select aria-label="Object transparency" className={tr !== 'varies' && tr.v === undefined ? 'by' : undefined} value={tr === 'varies' ? VARIES : tr.v ?? ''} onChange={(e) => { if (e.target.value !== VARIES) general({ transparency: e.target.value === '' ? undefined : Number(e.target.value) }, 'Transparency changed'); }}>
                  {tr === 'varies' && <option value={VARIES} disabled>varies</option>}
                  <option value="">ByLayer</option>{transparencyOpts(tr === 'varies' ? undefined : tr.v).map((p) => <option key={p} value={p}>{p}%</option>)}
                </select>
              ))}
              {row('Plot', plots(), 'Plot is set per layer, in the layer palette (LM).')}
            </>)}
            {geom.length > 0 && section(gk === 'dtable' ? 'table' : 'geometry', gk === 'dtable' ? 'Table' : 'Geometry', <>
              {one && (gk === 'pline' || gk === 'tray' || gk === 'cable' || gk === 'cloud' || gk === 'leader') && row('Vertex', (
                <span className="cad-pp-vtx">
                  <button type="button" aria-label="Previous vertex" disabled={vi === 0} onClick={() => { setEdit(null); setVtx(vi - 1); }}>◀</button>
                  <span>{vi + 1} of {one.pts.length}</span>
                  <button type="button" aria-label="Next vertex" disabled={vi >= one.pts.length - 1} onClick={() => { setEdit(null); setVtx(vi + 1); }}>▶</button>
                </span>
              ))}
              {geom.map(valueRow)}
              {trayFittingsText !== undefined && row('Fittings', <span className="ro">{trayFittingsText}</span>)}
              {sharedCableInfo && <>
                {sharedCableInfo.lengthM !== undefined && row('Cable length', <span className="ro">{sharedCableInfo.lengthM} m</span>)}
                {sharedCableInfo.verticalM !== undefined && row('Vertical allowance', onFeederVertical ? (
                  edit?.key === 'cvert' ? (
                    <input autoFocus aria-label="Vertical allowance" className="r" value={edit.draft} onChange={(e) => setEdit({ key: 'cvert', draft: e.target.value })}
                      onBlur={() => setEdit(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); }
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        const n = Number(edit.draft.trim().replace(/\s*m$/i, '').replace(',', '.'));
                        if (Number.isFinite(n) && n >= 0) { onFeederVertical(sharedCableInfo.id, n); setEdit(null); setNote(''); }
                        else setNote('Vertical allowance: type a non-negative number in metres.');
                      }} />
                  ) : <button type="button" className="cad-pp-val r" aria-label="Vertical allowance" onClick={() => setEdit({ key: 'cvert', draft: sharedCableInfo.verticalM!.toFixed(1) })}>{sharedCableInfo.verticalM.toFixed(1)} m</button>
                ) : <span className="ro">{sharedCableInfo.verticalM.toFixed(1)} m</span>)}
                {sharedCableInfo.trayRoute && row('Tray route', <span className="ro">{sharedCableInfo.trayRoute}</span>)}
                {sharedCableInfo.size && row('Cable size', <span className="ro">{sharedCableInfo.size}</span>)}
              </>}
              {gk === 'dtable' && !blankTable && onRefreshTable && (
                <div className="cad-pp-actions">
                  <button type="button" className="chip" onClick={onRefreshTable}>Refresh now</button>
                </div>
              )}
            </>)}
            {hatch.length > 0 && section('hatch', 'Hatch', hatch.map(valueRow))}
            {text.length > 0 && section('text', gk === 'dim' || gk === 'dimang' ? 'Text & Measurement' : 'Text', text.map(valueRow))}
            {dimArrows.length > 0 && section('arrows', 'Lines & Arrows', dimArrows.map(valueRow))}
            {insertAttrs.length > 0 && section('attrs', 'Attributes', insertAttrs.map((att) => {
              const label = att.constant ? `${att.tag} (constant)` : att.tag;
              if (att.constant) return row(label, <span className="ro">{att.value === 'varies' ? varies : att.value || '—'}</span>, att.prompt);
              const matched = feeders && CIRCUIT_TAGS.has(att.tag.toUpperCase()) && att.value !== 'varies' ? feederFor(att.value, feeders) : undefined;
              return row(label, edit?.key === `att:${att.tag}` ? (
                <input autoFocus aria-label={att.tag} value={edit.draft} onChange={(e) => setEdit({ key: `att:${att.tag}`, draft: e.target.value })} onBlur={() => setEdit(null)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setEdit(null); }
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (att.value === 'varies' || edit.draft !== att.value) {
                      onItems(withInsertAttr(sel, blocks, att.tag, edit.draft), `${sel.length === 1 ? 'Block' : `${sel.length} blocks`}: ${att.tag} "${edit.draft}"`);
                    }
                    setEdit(null);
                  }} />
              ) : (
                <span className="cad-pp-attv">
                  <button type="button" className="cad-pp-val" aria-label={att.tag} onClick={() => setEdit({ key: `att:${att.tag}`, draft: att.value === 'varies' ? '' : att.value })}>
                    {att.value === 'varies' ? varies : att.value || '—'}
                  </button>
                  {matched && <span className="cad-pp-pill" title={`Matched circuit ${matched}`}>Matched</span>}
                </span>
              ), att.prompt);
            }))}
            {(isStandIn || sharedBlockDef || isMask) && section('misc', 'Misc', <>
              {isMask && row('Wipeout', <span className="ro">Yes</span>)}
              {sharedBlockDef && row('Explodable / Units', <span className="ro">{`${sharedBlockDef.explodable !== false ? 'Yes' : 'No'} · ${CAD_UNITS.find((u) => u.code === sharedBlockDef.units)?.id ?? 'unitless'}`}</span>)}
              {isStandIn && row('Handle', <span className="ro">{standInHandles.length === 1 ? standInHandles[0] : varies}</span>)}
              {isStandIn && fileName && row('Source file', <span className="ro">{fileName}</span>)}
            </>)}
            {!gk && sel.length > 0 && <div className="cad-pp-note m">Pick one kind above for its geometry.</div>}
            {onEdit && <>
              <div className="cad-pp-note"><b>{items.length + devices} objects selected</b></div>
              {devices > 0 && <div className="cad-pp-kv">{row('Devices', String(devices))}</div>}
              <div className="cad-pp-actions">
                {sketchEditsFor(items, devices).filter((e) => e !== 'filter' && e !== 'width').map((e) => <button key={e} type="button" className="chip" onClick={() => onEdit(e)}>{LABEL[e]}</button>)}
              </div>
            </>}
            {!onEdit && onAction && sel.length > 0 && (
              <div className="cad-pp-actions">
                <button type="button" className="chip" onClick={() => onAction('move')}>Move</button>
                <button type="button" className="chip" onClick={() => onAction('copy')}>Copy</button>
                <button type="button" className="chip" onClick={() => onAction('rotate')}>Rotate</button>
                <button type="button" className="chip" onClick={() => onAction('erase')}>Erase</button>
              </div>
            )}
          </> : null}
        </>}
        {hasDevices && devicePanel && <CadDeviceProperties {...devicePanel} onNote={setNote} />}
      </div>
      <div className="cad-lp-foot" role="status">
        <span>{note || 'Enter applies · Esc puts it back · Tab next'}</span>
        <span className="cad-pp-foot-r">2D</span>
      </div>
    </section>
  );
}

const SELECTS = new Set([
  'width', 'service', 'troute', 'cfeeder', 'closed', 'cloudRev',
  'just', 'tstyle', 'frame', 'mask', 'attach',
  'htype', 'hpattern', 'hassoc',
  'mlstyle', 'mlarrow', 'mlframe',
  'dstyle', 'dprec', 'darrow', 'dext',
  'attInv', 'attConst', 'attPreset', 'attLock',
  'tscope'
]);
