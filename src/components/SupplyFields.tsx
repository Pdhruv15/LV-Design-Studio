import { txSizeOptions } from '../model/transformers';
import { useId, useState } from 'react';
import { ask } from './ConfirmDialog';
import { INSTALL_METHODS, cables, type InstallMethod } from '../calc/cableTable';
import { DEFAULT_TRANSFORMER_XR, GENERATOR_XD_SUBTRANSIENT_PCT, GENERATOR_XD_TRANSIENT_DEFAULT_PCT, GENERATOR_XR, INVERTER_FAULT_MULTIPLE, assumedSourceFaultKa, gridSourceOf, levelKaText, supplySourceLevel } from '../calc/electrical';
import { supplyAllowedA } from '../calc/summary';
import { fmtFixed } from '../util/format';
import { supplyNameSuggestion } from '../model/designReference';
import { FED_FROM, fedFromOfBoard, hasSupplyValues, losesValues, setFedFrom, setIncomerValue, setRiseLimit, setSupplyValue, type FedFrom } from '../model/supplyEdit';
import { METER_TYPES, SOURCE_KINDS, SWITCH_DEVICES, type Board, type MeterType, type Project, type SourceKind, type SupplyIncomer, type SwitchDevice } from '../types';
import BoardFields from './BoardFields';

type Supply = NonNullable<Board['supply']>;

/** What a switch to `to` removes, in words, for the question asked first. */
function lostText(b: Board, to: FedFrom): string {
  const from = fedFromOfBoard(b);
  const parts: string[] = [];
  if (from === 'transformer' && (b.sourceKva || b.sourceImpedancePct !== undefined)) parts.push('the transformer rating and impedance');
  if (to === 'board' && b.supply?.meter) parts.push('the meter type');
  if (to === 'unset' && hasSupplyValues(b)) parts.push('the supply values typed for it');
  if (to === 'unset' && (b.rmu?.trim() || b.substation?.trim())) parts.push('the RMU and substation names');
  return parts.join(' and ');
}

/** The Supply fields of a first board: what feeds it, then the values that choice needs. Edits apply through
 * `onChange` as typed (the side panel) or into the dialog's draft. */
export default function SupplyFields({ project, board, onChange, shortCircuit }: { project: Project; board: Board; onChange: (b: Board) => void; /** Short circuit study: only the fault data and the cable size and length. */ shortCircuit?: boolean }) {
  // Holds the transformer fields while the rating is blank (cleared to retype it), so they are not unmounted.
  const [held, setHeld] = useState<string>();
  const dataMode = fedFromOfBoard(board);
  const mode: FedFrom = dataMode !== 'transformer' && held === board.id && !board.sourceKva ? 'transformer' : dataMode;
  const s: Supply = board.supply ?? {};
  const inc = s.incomer;
  const suggestion = supplyNameSuggestion(project);
  const listId = useId();
  const numOrU = (v: string) => (v.trim() === '' || Number.isNaN(+v) ? undefined : +v);

  async function pick(to: FedFrom) {
    if (to === mode) return;
    setHeld(undefined);
    if (losesValues(board, to)) {
      const label = FED_FROM.find((f) => f.value === to)!.label;
      if (!(await ask(`Change the supply of ${board.id} to "${label}"? This removes ${lostText(board, to)}.`))) return;
    }
    onChange(setFedFrom(project, board, to));
  }
  const num = (label: string, key: 'faultKa' | 'xr' | 'ratedKva' | 'xdPct' | 'raPct' | 'xdTransientPct' | 'sustainedMultiple' | 'faultMultiple' | 'faultKaMin' | 'vdUsedPct' | 'zeOhm' | 'allowedA' | 'ratingA' | 'irSetting', step: number, placeholder = '') => (
    <label>{label}
      <input type="number" aria-label={label} step={step} min="0" placeholder={placeholder} value={s[key] ?? ''} onChange={(e) => onChange(setSupplyValue(board, key, numOrU(e.target.value)))} />
    </label>
  );
  const riseLimit = (
    <label title="Voltage rise allowed when PV, a battery or wind exports at full output (Voltage drop tab). Blank = no limit set">Voltage rise limit (%)
      <input type="number" aria-label="Voltage rise limit (%)" step="0.5" min="0" placeholder="no limit set" value={board.riseLimitPct ?? ''} onChange={(e) => onChange(setRiseLimit(board, numOrU(e.target.value)))} />
    </label>
  );
  const text = (label: string, key: 'fedFrom' | 'ref', placeholder: string, list?: string) => (
    <label>{label}
      <input aria-label={label} list={list} placeholder={placeholder} value={s[key] ?? ''} onChange={(e) => onChange(setSupplyValue(board, key, e.target.value || undefined))} />
    </label>
  );
  const incNum = (label: string, key: 'lengthM' | 'parallel', step: number, placeholder = '') => (
    <label>{label}
      <input type="number" aria-label={label} step={step} min="0" placeholder={placeholder} value={inc?.[key] || ''} onChange={(e) => onChange(setIncomerValue(board, key, numOrU(e.target.value)))} />
    </label>
  );
  const withCurrent = (v?: number) => [...new Set([...cables().map((c) => c.csaMm2), ...(v ? [v] : [])])].sort((a, b) => a - b);
  const sizes = withCurrent(inc?.cableCsaMm2);
  const cpcSizes = withCurrent(inc?.cpcMm2);

  const level = supplySourceLevel(project, board);
  const kind = s.kind ?? 'utility';
  const allowedFromRating = !(s.allowedA! > 0) ? supplyAllowedA(project, board) : undefined;
  const machine = kind === 'generator' || kind === 'wind', inverter = kind === 'pv' || kind === 'battery' || kind === 'wind';

  // Rows of the one grid the source / feeding board rows start, so every group's fields line up.
  const shared = (
    <>
        <h4 className="kv-head">Given values</h4>
        {num('Fault level Ik″ (kA)', 'faultKa', 0.1, `${levelKaText(level.ka)} ${level.basis === 'calculated' ? 'calculated' : 'assumed'}`)}
        {num('X/R', 'xr', 0.5, level.basis === 'calculated' ? (level.z.x === 0 ? 'not used' : String(GENERATOR_XR)) : String(DEFAULT_TRANSFORMER_XR))}
        {num('Minimum Ik (kA)', 'faultKaMin', 0.1, 'not given')}
        {!shortCircuit && <>{num('Drop already used (%)', 'vdUsedPct', 0.1, '0')}
        {riseLimit}
        {num('Earth loop Ze (Ω)', 'zeOhm', 0.01, 'estimated from Ik')}
        {num('Allowed load (A)', 'allowedA', 1, allowedFromRating !== undefined ? `${fmtFixed(allowedFromRating, 1)} from the rating` : 'not given')}
        <h4 className="kv-head">Upstream device</h4>
        <label>Device
          <select aria-label="Device" value={s.device ?? ''} onChange={(e) => onChange(setSupplyValue(board, 'device', (e.target.value || undefined) as SwitchDevice | undefined))}>
            <option value="">—</option>
            {SWITCH_DEVICES.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        {num('Rating (A)', 'ratingA', 1)}
        {num('Setting Ir (× In)', 'irSetting', 0.05, '1')}
        {mode === 'source' && (
          <label>Meter
            <select aria-label="Meter" value={s.meter ?? ''} onChange={(e) => onChange(setSupplyValue(board, 'meter', (e.target.value || undefined) as MeterType | undefined))}>
              <option value="">—</option>
              {METER_TYPES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        )}</>}
        <h4 className="kv-head">Incoming cable</h4>
        <label>Size (mm²)
          <select aria-label="Size (mm²)" value={inc?.cableCsaMm2 || ''} onChange={(e) => onChange(setIncomerValue(board, 'cableCsaMm2', numOrU(e.target.value)))}>
            <option value="">—</option>
            {sizes.map((c) => <option key={c} value={c}>{c} mm²</option>)}
          </select>
        </label>
        {incNum('Length (m)', 'lengthM', 1)}
        {incNum('Runs in parallel', 'parallel', 1, '1')}
        <label>Cores
          <select aria-label="Cores" value={inc?.cores ?? ''} onChange={(e) => onChange(setIncomerValue(board, 'cores', (e.target.value ? +e.target.value : undefined) as SupplyIncomer['cores']))}>
            <option value="">4 (default)</option>
            <option value="3">3</option>
            <option value="4">4</option>
          </select>
        </label>
        {!shortCircuit && <>
        <label>Protective conductor (mm²)
          <select aria-label="Protective conductor (mm²)" value={inc?.cpcMm2 ?? ''} onChange={(e) => onChange(setIncomerValue(board, 'cpcMm2', numOrU(e.target.value)))}>
            <option value="">by the standard</option>
            {cpcSizes.map((c) => <option key={c} value={c}>{c} mm²</option>)}
          </select>
        </label>
        <label>Installation
          <select aria-label="Installation" value={inc?.installMethod ?? ''} onChange={(e) => onChange(setIncomerValue(board, 'installMethod', (e.target.value || undefined) as InstallMethod | undefined))}>
            <option value="">E (default)</option>
            {INSTALL_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        </>}
    </>
  );
  const cableHint = <p className="m">Checked like a feeder: current, voltage drop and fault level at the board.</p>;

  return (
    <>
      <div className="form-kv">
        <fieldset className="relays">
          <legend>Fed from</legend>
          {FED_FROM.map((f) => (
            <label key={f.value} className="row">
              <input type="radio" name={`fed-from-${board.id}`} aria-label={f.label} checked={mode === f.value} onChange={() => void pick(f.value)} /> {f.label}
            </label>
          ))}
        </fieldset>
      </div>
      {mode === 'transformer' && (
        <>
          <div className="form-kv"><h4 className="kv-head">Transformer</h4></div>
          {!board.sourceKva && <p className="m warn">No transformer rating yet — enter it below.</p>}
          <BoardFields board={board} onChange={(nb) => { if (!nb.sourceKva) setHeld(nb.id); onChange(nb); }} section="source" sourceKv={gridSourceOf(project, board)?.kv} txSizes={txSizeOptions(project, board.sourceKva)} />
          {!shortCircuit && board.sourceKva ? <div className="form-kv">{riseLimit}</div> : null}
        </>
      )}
      {mode === 'source' && (
        <>
          <div className="form-kv">
            <h4 className="kv-head">Source</h4>
            <label>Kind
              <select aria-label="Kind" value={s.kind ?? 'utility'} onChange={(e) => onChange(setSupplyValue(board, 'kind', e.target.value === 'utility' ? undefined : (e.target.value as SourceKind)))}>
                {SOURCE_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </label>
            {(machine || inverter) && num('Rating (kVA)', 'ratedKva', 1, 'not given')}
            {machine && num('X″d (%)', 'xdPct', 0.5, String(GENERATOR_XD_SUBTRANSIENT_PCT))}
            {machine && num('Ra (%)', 'raPct', 0.1, 'from X/R')}
            {machine && num('X′d (%)', 'xdTransientPct', 0.5, String(GENERATOR_XD_TRANSIENT_DEFAULT_PCT))}
            {machine && num('Sustained fault (× rated)', 'sustainedMultiple', 0.1, 'from X′d')}
            {inverter && num('Fault current (× rated)', 'faultMultiple', 0.1, String(INVERTER_FAULT_MULTIPLE))}
            {text('Name', 'fedFrom', 'Source', suggestion ? listId : undefined)}
            {text('Reference', 'ref', 'drawing or letter')}
            {shared}
          </div>
          {suggestion && <datalist id={listId}><option value={suggestion} /></datalist>}
          {kind === 'wind' && <p className="m">Type the fault current multiple for an inverter-coupled turbine; leave it blank for a generator.</p>}
          {cableHint}
        </>
      )}
      {mode === 'board' && (
        <>
          <div className="form-kv">
            <h4 className="kv-head">Feeding board</h4>
            {text('Feeding board', 'fedFrom', 'e.g. SMDB-3F')}
            {text('Reference', 'ref', 'drawing or letter')}
            {shared}
          </div>
          {cableHint}
        </>
      )}
      {mode === 'unset' && <p className="m">Nothing is entered for the supply. The calculations assume a source of {assumedSourceFaultKa(project).toFixed(1)} kA and mark the checks that depend on it as not verified.</p>}
    </>
  );
}
