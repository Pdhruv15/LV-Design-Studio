import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CadDialog, Check, Num, Row } from './CadDialogs';
import { clampTransparency, LINETYPE_IDS, LINETYPES, LINEWEIGHTS, linetypeDash, type LinetypeId } from '../../model/cadLayerStyle';
import { MAX_LIN_BYTES, type CustomLinetype } from '../../model/cadLinetypes';
import { ALL_RESTORE_MASK, exportLayerStateJson, parseLayerStateJson, type LayerFilterDef, type LayerGroup, type LayerRestoreMask, type LayerStateSet } from '../../model/cadLayerState';
import type { LayerSettings } from '../../model/cadDraft';
import { safeFileName, saveText } from '../../util/files';
import { useOwnerDocument } from '../detached/ownerWindow';
import './cadLayerPalette.css';

/** Movable pop-up dialogs for the Layer Manager (not detachable): each portals into the palette's own owner window so
 * it opens over whichever window the Layer Palette is in, and moves by dragging its title bar via CadDialog. */

function PortalDialog({ children }: { children: ReactNode }) {
  const doc = useOwnerDocument();
  return createPortal(children, doc.body);
}

/** Inline SVG dash preview for a linetype (used in both the Layer Manager table and the Select Linetype dialog). */
export function LinetypePreviewSvg({ lt, linetypes, width = 36, active = false }: {
  lt: LinetypeId | undefined;
  linetypes?: readonly CustomLinetype[];
  width?: number;
  active?: boolean;
}) {
  const raw = linetypeDash(lt, linetypes);
  const scale = width > 60 ? 1.5 : 0.9;
  const dash = raw.length ? raw.map((d) => +(Math.max(0.8, d * scale)).toFixed(1)).join(' ') : undefined;
  return (
    <svg width={width} height="10" viewBox={`0 0 ${width} 10`} aria-hidden="true" style={{ flex: 'none' }}>
      <line x1="0" y1="5" x2={width} y2="5" stroke={active ? 'var(--acc)' : 'currentColor'} strokeWidth={active ? 1.5 : 1.3} strokeDasharray={dash} />
    </svg>
  );
}

const BUILTIN_DESC: Record<string, string> = {
  continuous: 'Solid line',
  dashed: 'Dashed (6, -3 mm)',
  hidden: 'Hidden (3, -1.5 mm)',
  center: 'Centreline',
  dot: 'Dotted',
  dashdot: 'Dash dot',
  phantom: 'Phantom line'
};

/** Select Linetype dialog (LINETYPE): built-in and loaded .lin linetypes with SVG dash previews, Load (.lin)…,
 * Delete unused, and global LTSCALE. */
export function LinetypeDialog({ title = 'Select linetype', value, allowClear, clearLabel = 'Use layer', linetypes = [], ltScale, onLtScale, onLoadLin, onDeleteUnusedLin, unusedLinCount = 0, onOk, onClose }: {
  title?: string;
  value: LinetypeId | undefined;
  allowClear?: boolean;
  clearLabel?: string;
  linetypes?: readonly CustomLinetype[];
  ltScale?: number;
  onLtScale?: (scale: number) => void;
  onLoadLin?: (name: string, text: string, size?: number) => void;
  onDeleteUnusedLin?: () => void;
  unusedLinCount?: number;
  onOk: (lt: LinetypeId | undefined) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<LinetypeId | undefined>(value ?? (allowClear ? undefined : 'continuous'));
  const [scaleText, setScaleText] = useState(ltScale !== undefined ? String(ltScale) : '1');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const items: { id: LinetypeId | undefined; label: string; desc: string }[] = [
    ...(allowClear ? [{ id: undefined, label: clearLabel, desc: 'Inherit from layer' }] : []),
    ...LINETYPE_IDS.map((id) => ({ id: id as LinetypeId, label: LINETYPES[id].label, desc: BUILTIN_DESC[id] ?? '' })),
    ...linetypes.map((lt) => ({ id: lt.name as LinetypeId, label: lt.name, desc: lt.description || 'Loaded from .lin' }))
  ];

  const commit = () => {
    if (onLtScale) {
      const n = Number(scaleText.replace(',', '.'));
      if (Number.isFinite(n) && n > 0 && ltScale !== undefined && Math.abs(n - ltScale) > 1e-12) onLtScale(n);
    }
    onOk(picked === 'continuous' && !allowClear ? undefined : picked);
  };

  return (
    <PortalDialog>
      <CadDialog id="layer-linetype" title={title} alias="LINETYPE" wide cls="cad-lp-dlg" onOk={commit} onClose={onClose}
        help="Pick a linetype for the selected layer(s), or load custom dash patterns from a .lin file. Global scale (LTSCALE) scales all dashed linetypes on this drawing.">
        <div className="cad-lpd-list">
          <table className="cad-lpd-tbl" aria-label="Linetypes">
            <thead><tr><th style={{ width: 120 }}>Linetype</th><th style={{ width: 140 }}>Appearance</th><th>Description</th></tr></thead>
            <tbody>
              {items.map((it) => {
                const on = picked === it.id;
                return (
                  <tr key={it.id ?? '__clear__'} className={on ? 'on' : undefined} aria-selected={on} onClick={() => setPicked(it.id)} onDoubleClick={() => { setPicked(it.id); onOk(it.id === 'continuous' && !allowClear ? undefined : it.id); }}>
                    <td>{it.label}</td>
                    <td><LinetypePreviewSvg lt={it.id ?? 'continuous'} linetypes={linetypes} width={120} active={on} /></td>
                    <td className="m">{it.desc}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="cad-lpd-bar">
          <span className="cad-lpd-btns">
            {onLoadLin && <>
              <button type="button" onClick={() => fileRef.current?.click()}>Load (.lin)…</button>
              <input ref={fileRef} type="file" accept=".lin" hidden aria-label="Load linetype file" onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                if (f.size > MAX_LIN_BYTES) { setMsg(`${f.name} is larger than 2 MB.`); return; }
                onLoadLin(f.name, await f.text(), f.size);
                setMsg(`Loaded ${f.name}`);
              }} />
            </>}
            {onDeleteUnusedLin && (
              <button type="button" disabled={unusedLinCount === 0} onClick={() => { onDeleteUnusedLin(); setMsg('Unused linetypes removed.'); }}>Delete unused</button>
            )}
          </span>
          {onLtScale && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
              <span className="m">Global scale (LTSCALE)</span>
              <input aria-label="Global linetype scale" style={{ width: 64 }} inputMode="decimal" value={scaleText} onChange={(e) => setScaleText(e.target.value)} />
            </label>
          )}
        </div>
        {msg && <p className="cad-dlg-help" role="status">{msg}</p>}
      </CadDialog>
    </PortalDialog>
  );
}

/** Lineweight dialog (LWEIGHT): stroke-width SVG preview bars and screen LWT display toggle. */
export function LineweightDialog({ title = 'Lineweight', value, allowClear, clearLabel = 'Use layer', showLineweights, onToggleLwt, onOk, onClose }: {
  title?: string;
  value: number | undefined;
  allowClear?: boolean;
  clearLabel?: string;
  showLineweights?: boolean;
  onToggleLwt?: (on: boolean) => void;
  onOk: (lw: number | undefined) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<number | undefined>(value ?? (allowClear ? undefined : 0));
  const [lwt, setLwt] = useState(showLineweights ?? true);

  const items: { val: number | undefined; label: string; px: number }[] = [
    ...(allowClear ? [{ val: undefined, label: clearLabel, px: 1 }] : []),
    ...LINEWEIGHTS.map((w) => ({ val: w, label: w ? `${w.toFixed(2)} mm` : 'Default', px: w ? Math.max(1, Math.min(6, w * 7)) : 1 }))
  ];

  const commit = () => {
    if (onToggleLwt && showLineweights !== undefined && lwt !== showLineweights) onToggleLwt(lwt);
    onOk(picked === 0 && !allowClear ? undefined : picked);
  };

  return (
    <PortalDialog>
      <CadDialog id="layer-lineweight" title={title} alias="LWEIGHT" cls="cad-lp-dlg" onOk={commit} onClose={onClose}
        help="Pick a lineweight in millimetres (Default uses the page setup's pen width). Printed plan sheets remain black-and-white.">
        <div className="cad-lpd-list">
          <table className="cad-lpd-tbl" aria-label="Lineweights">
            <thead><tr><th style={{ width: 100 }}>Weight</th><th>Preview</th></tr></thead>
            <tbody>
              {items.map((it) => {
                const on = picked === it.val;
                return (
                  <tr key={it.val === undefined ? '__clear__' : String(it.val)} className={on ? 'on' : undefined} aria-selected={on} onClick={() => setPicked(it.val)} onDoubleClick={() => { setPicked(it.val); onOk(it.val === 0 && !allowClear ? undefined : it.val); }}>
                    <td className="cad-lp-mono">{it.label}</td>
                    <td>
                      <svg width="200" height="12" viewBox="0 0 200 12" aria-hidden="true">
                        <line x1="0" y1="6" x2="200" y2="6" stroke={on ? 'var(--acc)' : 'currentColor'} strokeWidth={it.px} />
                      </svg>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {onToggleLwt && <Check lead label="Display lineweight on screen (LWT)" value={lwt} onChange={setLwt} />}
      </CadDialog>
    </PortalDialog>
  );
}

const TRANSP_PRESETS = [0, 25, 40, 60, 80];

/** Layer Transparency dialog (TRANSPARENCY): 0–90% numeric + slider + quick presets + live screen preview. */
export function TransparencyDialog({ title = 'Layer transparency', targetLabel, value, allowClear, onOk, onClose }: {
  title?: string;
  targetLabel: string;
  value: number | undefined;
  allowClear?: boolean;
  onOk: (pct: number | undefined) => void;
  onClose: () => void;
}) {
  const [pct, setPct] = useState<number>(clampTransparency(value) ?? 0);
  const alpha = (100 - pct) / 100;

  return (
    <PortalDialog>
      <CadDialog id="layer-transparency" title={title} alias="TRANSPARENCY" cls="cad-lp-dlg"
        onOk={() => onOk(pct > 0 ? pct : undefined)} onClose={onClose}
        extra={allowClear ? <button type="button" onClick={() => onOk(undefined)}>Clear override</button> : undefined}
        help="Screen transparency (0% opaque to 90% faded). Saved to DWG/DXF; printed PDF sheets stay solid black-and-white.">
        <Row label="Layer"><span style={{ fontWeight: 600 }}>{targetLabel}</span></Row>
        <Num label="Transparency value (0–90)" unit="%" value={pct} onChange={(v) => { const n = Number(v); if (Number.isFinite(n)) setPct(clampTransparency(n) ?? 0); }} />
        <div className="cad-lpd-slider">
          <span className="m cad-lp-mono">0%</span>
          <input type="range" aria-label="Transparency slider" min={0} max={90} step={5} value={pct} onChange={(e) => setPct(clampTransparency(Number(e.target.value)) ?? 0)} />
          <span className="m cad-lp-mono">90%</span>
        </div>
        <Row label="Quick presets" group>
          <span className="cad-lpd-presets">
            {TRANSP_PRESETS.map((p) => (
              <button key={p} type="button" className={pct === p ? 'on' : undefined} onClick={() => setPct(p)}>{p}%</button>
            ))}
          </span>
        </Row>
        <div className="cad-lpd-prev">
          <span className="m">Screen preview ({pct}% transparent)</span>
          <svg width="160" height="24" viewBox="0 0 160 24" aria-hidden="true">
            <rect x="0" y="0" width="160" height="24" fill="var(--bg)" />
            <path d="M0 12H160M40 0V24M80 0V24M120 0V24" stroke="var(--line)" strokeWidth="0.8" />
            <line x1="8" y1="7" x2="72" y2="7" stroke="var(--tx)" strokeWidth="2.5" />
            <line x1="88" y1="7" x2="152" y2="7" stroke="var(--tx)" strokeOpacity={alpha} strokeWidth="2.5" />
            <rect x="8" y="13" width="64" height="7" fill="var(--sel)" />
            <rect x="88" y="13" width="64" height="7" fill="var(--sel)" fillOpacity={alpha} />
          </svg>
        </div>
      </CadDialog>
    </PortalDialog>
  );
}

const MASK_ITEMS: { k: keyof LayerRestoreMask; label: string }[] = [
  { k: 'on', label: 'On / Off' },
  { k: 'freeze', label: 'Freeze / Thaw' },
  { k: 'lock', label: 'Lock / Unlock' },
  { k: 'print', label: 'Plot' },
  { k: 'color', label: 'Colour' },
  { k: 'lt', label: 'Linetype' },
  { k: 'lw', label: 'Lineweight' },
  { k: 'transparency', label: 'Transparency' },
  { k: 'vpOverrides', label: 'VP overrides' }
];

/** Layer States Manager dialog (LAYERSTATE): list with descriptions, New, Update, Rename, Delete, Import, Export,
 * 3×3 restore property mask, and Restore. */
export function LayerStatesDialog({ states, hasViewport, onSave, onUpdate, onRename, onDelete, onRestore, onImport, onClose }: {
  states: LayerStateSet[];
  hasViewport?: boolean;
  onSave: (name: string, description?: string) => void;
  onUpdate: (name: string) => void;
  onRename: (from: string, to: string, description?: string) => void;
  onDelete: (name: string) => void;
  onRestore: (name: string, mask: LayerRestoreMask) => void;
  onImport: (state: LayerStateSet) => void;
  onClose: () => void;
}) {
  const [sel, setSel] = useState<string>(states[0]?.name ?? '');
  const [mask, setMask] = useState<LayerRestoreMask>({ ...ALL_RESTORE_MASK, vpOverrides: !!hasViewport });
  const [mode, setMode] = useState<'none' | 'new' | 'rename'>('none');
  const [nameIn, setNameIn] = useState('');
  const [descIn, setDescIn] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const active = states.find((s) => s.name === sel) ?? states[0];

  const startNew = () => { setMode('new'); setNameIn(''); setDescIn(''); setMsg(''); };
  const startRename = () => {
    if (!active) return;
    setMode('rename'); setNameIn(active.name); setDescIn(active.description ?? ''); setMsg('');
  };
  const submitInline = () => {
    const n = nameIn.trim();
    if (!n) { setMsg('Enter a name for the layer state.'); return; }
    if (mode === 'new') {
      onSave(n, descIn.trim() || undefined);
      setSel(n);
      setMsg(`Layer state "${n}" saved.`);
    } else if (mode === 'rename' && active) {
      onRename(active.name, n, descIn.trim() || undefined);
      setSel(n);
      setMsg(`Layer state renamed to "${n}".`);
    }
    setMode('none');
  };

  const doExport = () => {
    if (!active) return;
    void saveText(`${safeFileName(active.name)}.layerstate.json`, exportLayerStateJson(active), 'Layer state', 'json', { output: 'layerState' }).then((m) => { if (m) setMsg(m); });
  };

  const doImport = async (f: File) => {
    const parsed = parseLayerStateJson(await f.text());
    if ('error' in parsed) { setMsg(parsed.error); return; }
    onImport(parsed.state);
    setSel(parsed.state.name);
    setMsg(`Imported "${parsed.state.name}".`);
  };

  return (
    <PortalDialog>
      <CadDialog id="layer-states" title="Layer states manager" alias="LAYERSTATE" wide cls="cad-lp-dlg"
        okLabel="Restore" cancelLabel="Close" okDisabled={!active}
        onOk={() => { if (active) { onRestore(active.name, mask); onClose(); } }}
        onClose={onClose}
        help="Save named snapshots of layer visibility, lock, plot, colour, linetype, lineweight and transparency. Tick only the properties you want restored.">
        {mode !== 'none' && (
          <div className="cad-lpd-inline">
            <input autoFocus aria-label="Layer state name" placeholder="State name…" value={nameIn} onChange={(e) => setNameIn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submitInline(); } }} />
            <input aria-label="Layer state description" placeholder="Description (optional)" value={descIn} onChange={(e) => setDescIn(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submitInline(); } }} />
            <button type="button" onClick={submitInline}>{mode === 'new' ? 'Save' : 'Apply'}</button>
            <button type="button" onClick={() => setMode('none')}>Cancel</button>
          </div>
        )}
        <div className="cad-lpd-states-grid">
          <div className="cad-lpd-list" style={{ marginBottom: 0 }}>
            <table className="cad-lpd-tbl" aria-label="Saved layer states">
              <thead><tr><th style={{ width: 140 }}>Layer state</th><th>Description</th></tr></thead>
              <tbody>
                {states.map((s) => {
                  const on = active?.name === s.name;
                  return (
                    <tr key={s.name} className={on ? 'on' : undefined} aria-selected={on} onClick={() => setSel(s.name)} onDoubleClick={() => { onRestore(s.name, mask); onClose(); }}>
                      <td>{s.name}</td>
                      <td className="m">{s.description ?? ''}</td>
                    </tr>
                  );
                })}
                {!states.length && <tr><td colSpan={2} className="m">No layer states saved yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="cad-lpd-stack">
            <button type="button" onClick={startNew}>New…</button>
            <button type="button" disabled={!active} onClick={() => { if (active) { onUpdate(active.name); setMsg(`Updated "${active.name}".`); } }}>Update</button>
            <button type="button" disabled={!active} onClick={startRename}>Rename</button>
            <button type="button" disabled={!active} onClick={() => { if (active) { onDelete(active.name); setMsg(`Deleted "${active.name}".`); } }}>Delete</button>
            <button type="button" onClick={() => fileRef.current?.click()}>Import…</button>
            <button type="button" disabled={!active} onClick={doExport}>Export…</button>
            <input ref={fileRef} type="file" accept=".json" hidden aria-label="Import layer state file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
          </div>
        </div>
        <div className="cad-lpd-mask-h">Layer properties to restore:</div>
        <div className="cad-lpd-mask" role="group" aria-label="Layer properties to restore">
          {MASK_ITEMS.map(({ k, label }) => (
            <label key={k}>
              <input type="checkbox" checked={mask[k]} disabled={k === 'vpOverrides' && !hasViewport} onChange={(e) => setMask({ ...mask, [k]: e.target.checked })} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {msg && <p className="cad-dlg-help" role="status">{msg}</p>}
      </CadDialog>
    </PortalDialog>
  );
}

/** Layer Settings dialog (LAYSETTINGS): Isolate mode & fade, locked layer fade, VP override tint. */
export function LayerSettingsDialog({ settings, onOk, onClose }: {
  settings: LayerSettings;
  onOk: (next: LayerSettings) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState<LayerSettings>({ ...settings });
  return (
    <PortalDialog>
      <CadDialog id="layer-settings" title="Layer settings" alias="LAYSETTINGS" cls="cad-lp-dlg"
        onOk={() => onOk(d)} onClose={onClose}
        help="Computer preferences for Layer Isolate, locked layer fading and Layer Manager display.">
        <div className="cad-lpd-sec">Isolate layer settings (LAYISO)</div>
        <div className="cad-lpd-radios" role="radiogroup" aria-label="Isolate mode">
          <label><input type="radio" name="cad-iso-mode" checked={d.isoMode === 'off'} onChange={() => setD({ ...d, isoMode: 'off' })} /><span>Turn other layers Off</span></label>
          <label><input type="radio" name="cad-iso-mode" checked={d.isoMode === 'lockFade'} onChange={() => setD({ ...d, isoMode: 'lockFade' })} /><span>Lock and fade other layers</span></label>
        </div>
        <div className="cad-lpd-sec">Display</div>
        <Num label="Locked layer fading" unit="%" value={d.lockFadePct} onChange={(v) => setD({ ...d, lockFadePct: clampTransparency(Number(v)) ?? d.lockFadePct })} />
        <Check lead label="Tint per-viewport override cells in Layer Manager" value={d.vpOverrideTint} onChange={(v) => setD({ ...d, vpOverrideTint: v })} />
      </CadDialog>
    </PortalDialog>
  );
}

/** Custom Property Filter dialog for the Layer Manager filter tree. */
export function LayerFilterDialog({ onOk, onClose }: {
  onOk: (filter: LayerFilterDef) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState('');
  const [group, setGroup] = useState<'' | LayerGroup>('');
  const [onVal, setOnVal] = useState<'any' | 'on' | 'off'>('any');
  const [freezeVal, setFreezeVal] = useState<'any' | 'frozen' | 'thawed'>('any');
  const [lockVal, setLockVal] = useState<'any' | 'locked' | 'unlocked'>('any');
  const [printVal, setPrintVal] = useState<'any' | 'plot' | 'noplot'>('any');
  const [transpVal, setTranspVal] = useState<'any' | 'yes' | 'no'>('any');

  const commit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onOk({
      id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'property',
      name: trimmed,
      ...(pattern.trim() ? { namePattern: pattern.trim() } : {}),
      ...(group ? { group } : {}),
      ...(onVal !== 'any' ? { on: onVal === 'on' } : {}),
      ...(freezeVal !== 'any' ? { freeze: freezeVal === 'frozen' } : {}),
      ...(lockVal !== 'any' ? { lock: lockVal === 'locked' } : {}),
      ...(printVal !== 'any' ? { print: printVal === 'plot' } : {}),
      ...(transpVal !== 'any' ? { hasTransparency: transpVal === 'yes' } : {})
    });
  };

  return (
    <PortalDialog>
      <CadDialog id="layer-prop-filter" title="Layer property filter" alias="FILTER" cls="cad-lp-dlg"
        okDisabled={!name.trim()} onOk={commit} onClose={onClose}
        help="Show only layers matching all chosen criteria. Leave any row as Any to ignore it.">
        <Row label="Filter name"><input autoFocus aria-label="Filter name" placeholder="e.g. Electrical active" value={name} onChange={(e) => setName(e.target.value)} /></Row>
        <Row label="Name pattern"><input aria-label="Name pattern" placeholder="e.g. E-* or *WALL*" value={pattern} onChange={(e) => setPattern(e.target.value)} /></Row>
        <Row label="Source">
          <select aria-label="Source group" value={group} onChange={(e) => setGroup(e.target.value as '' | LayerGroup)}>
            <option value="">Any</option>
            <option value="drawn">Drawn in the app</option>
            <option value="arch">Architect's drawing</option>
            <option value="ref">Reference</option>
          </select>
        </Row>
        <Row label="On / Off">
          <select aria-label="On filter" value={onVal} onChange={(e) => setOnVal(e.target.value as 'any' | 'on' | 'off')}>
            <option value="any">Any</option><option value="on">On</option><option value="off">Off</option>
          </select>
        </Row>
        <Row label="Freeze">
          <select aria-label="Freeze filter" value={freezeVal} onChange={(e) => setFreezeVal(e.target.value as 'any' | 'frozen' | 'thawed')}>
            <option value="any">Any</option><option value="thawed">Thawed</option><option value="frozen">Frozen</option>
          </select>
        </Row>
        <Row label="Lock">
          <select aria-label="Lock filter" value={lockVal} onChange={(e) => setLockVal(e.target.value as 'any' | 'locked' | 'unlocked')}>
            <option value="any">Any</option><option value="unlocked">Unlocked</option><option value="locked">Locked</option>
          </select>
        </Row>
        <Row label="Plot">
          <select aria-label="Plot filter" value={printVal} onChange={(e) => setPrintVal(e.target.value as 'any' | 'plot' | 'noplot')}>
            <option value="any">Any</option><option value="plot">Plot</option><option value="noplot">No plot</option>
          </select>
        </Row>
        <Row label="Transparency">
          <select aria-label="Transparency filter" value={transpVal} onChange={(e) => setTranspVal(e.target.value as 'any' | 'yes' | 'no')}>
            <option value="any">Any</option><option value="yes">Transparent (&gt; 0%)</option><option value="no">Opaque (0%)</option>
          </select>
        </Row>
      </CadDialog>
    </PortalDialog>
  );
}
