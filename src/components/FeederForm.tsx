import { dutyOf, dutyPatch, type CircuitDuty } from '../calc/circuitDuty';
import TxKvaPicker from './TxKvaPicker';
import { txKvaPatch, txSizeOptions } from '../model/transformers';
import { STARTERS, starterInfo } from '../calc/motor';
import { DEFAULT_START_PF } from '../calc/motorStarting';
import { useState } from 'react';
import { BREAKER_TYPES, LOAD_TYPES, METER_TYPES, RCD_MA, type BreakerType, type Feeder, type LoadType, type MeterType, type Project } from '../types';
import { breakerTypeOf, defaultCpcMm2 } from '../calc/earthing';
import type { LibraryLoad } from '../database/database';
import { autoCableTypeOf, CABLE_TYPE_DEFS, cableTypeOf, needsFireRated } from '../model/cableTypes';
import { limitRule } from '../calc/authorityLimits';

/** Diagram icon for a library item, from its category or schedule column. */
function libraryLoadType(item: LibraryLoad): LoadType | undefined {
  const c = (item.category ?? '').toLowerCase();
  if (c === 'lighting' || item.column === 'ltg') return 'lighting';
  if (c === 'socket' || item.column === 's13' || item.column === 's15') return 'sockets';
  if (c === 'a/c' || c === 'fan' || item.column === 'sac' || item.column === 'wac') return 'hvac';
  if (c === 'motor' || c === 'pump' || item.column === 'pump') return 'motor';
  return item.category ? 'general' : undefined;
}
import { cables, INSTALL_METHODS, isBuried, methodOf, type InstallMethod } from '../calc/cableTable';
import { factorsText, REFERENCE_GROUND_C, REFERENCE_SOIL_KMW } from '../calc/installation';
import { designCurrentA, feederRating, incomerBasis, izEvaluator, selectCable, upstreamVoltageDropPct, vdEvaluator, voltageDropPct } from '../calc/electrical';
import { Modal } from './ui';
import { txt } from '../util/format';
import { boardVoltageV, newInlineTx } from '../calc/scFromSld';
import { feederVoltageV } from '../calc/boardVoltage';
import { DEFAULT_TRANSFORMER_XR, INVERTER_FAULT_MULTIPLE } from '../calc/electrical';
import { TAP_STEPS_PCT, VECTOR_GROUPS } from '../calc/transformerVoltage';

type FeederTab = 'general' | 'cable' | 'protection' | 'metering';
const FEEDER_TABS: [FeederTab, string][] = [['general', 'General & load'], ['cable', 'Cable'], ['protection', 'Protection'], ['metering', 'Metering']];

const emptyFeeder = (boardId: string): Feeder => ({
  id: '', boardId, name: '', loadKw: 10, demandFactor: 0.8, powerFactor: 0.85,
  lengthM: 20, cableCsaMm2: 16, cores: 4, breakerRatingA: 63, breakerIcuKa: 25
});

export default function FeederForm({
  project,
  boardId,
  initial,
  preset,
  library = [],
  onSave,
  onDelete,
  onClose
}: {
  project: Project;
  boardId: string;
  initial?: Feeder;
  /** Defaults for a new feeder, e.g. { loadType: 'motor' } from the ribbon. */
  preset?: Partial<Feeder>;
  /** Equipment from Loads.xlsx, offered as 'From library'. */
  library?: LibraryLoad[];
  /** `level`: a short circuit study's in-line transformer was edited: the voltage of the board below it, V (undefined = back to the board above's). */
  onSave: (f: Feeder, level?: { boardId: string; voltageV: number | undefined }) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<Feeder>(initial ?? { ...emptyFeeder(boardId), ...preset });
  const [suggestion, setSuggestion] = useState<string>('');
  const [tab, setTab] = useState<FeederTab>('general');
  // Short circuit study, an incomer to a board: a transformer in line; its secondary is the voltage of the board below.
  const [secondaryV, setSecondaryV] = useState<number | undefined>(() => (initial?.inlineTx && initial.feedsBoardId ? boardVoltageV(project, initial.feedsBoardId) : undefined));

  /** Fills the form from a library item (power, PF, DF, phases, load type). */
  function fromLibrary(name: string) {
    const item = library.find((l) => l.name === name);
    if (!item) return;
    setF((prev) => ({
      ...prev,
      name: prev.name || item.name,
      loadKw: item.watts / 1000,
      powerFactor: item.pf ?? prev.powerFactor,
      demandFactor: item.demandFactor ?? prev.demandFactor,
      cores: item.phases === 3 ? 4 : item.phases === 1 ? 2 : prev.cores,
      loadType: libraryLoadType(item) ?? prev.loadType,
      remarks: [item.manufacturer, item.model].filter(Boolean).join(' ') || prev.remarks
    }));
    setSuggestion(`Filled from library: ${item.name} — ${item.watts} W${item.pf ? `, PF ${item.pf}` : ''}${item.phases ? `, ${item.phases}-phase` : ''}. Check the cable and breaker with "Suggest cable size".`);
  }
  const numOrU = (v: string) => (v.trim() === '' || Number.isNaN(+v) ? undefined : +v);
  const isNew = !initial;
  const sc = project.purpose === 'shortCircuit'; // a short circuit study: only the cable and, for a motor, its kW and starter
  const vd = project.purpose === 'voltageDrop'; // a voltage drop study: the load, power factor and cable; no breaker
  const ms = project.purpose === 'motorStarting'; // a motor starting study: the load, power factor, starter and start current, and the cable; no breaker
  const study = sc || vd || ms;
  const tabs = study ? FEEDER_TABS.filter(([k]) => k === 'general' || k === 'cable') : FEEDER_TABS;

  function set<K extends keyof Feeder>(key: K, val: Feeder[K]) {
    // Typing a breaker's Icu or Icm accepts the suggested value: the "suggested" marker goes.
    // Typing a cable size accepts the size Suggest cable sizes filled in: its marker goes too; so does choosing a starter (Suggest starters).
    setF((prev) => ({ ...prev, [key]: val, ...(key === 'breakerIcuKa' || key === 'breakerIcmKa' ? { breakerSuggested: undefined } : {}), ...(key === 'cableCsaMm2' ? { cableSuggested: undefined } : {}), ...(key === 'starter' ? { starterSuggested: undefined } : {}) }));
  }

  function suggestCable() {
    const ib = designCurrentA(f, project);
    const upstream = upstreamVoltageDropPct(project, f.boardId);
    const budget = project.vdLimitPct - upstream;
    const size = selectCable(ib, f.lengthM, feederVoltageV(project, f), f.cores, f.powerFactor, project.ambientC, budget, f.breakerRatingA, project.vdTempC, vdEvaluator(f, project), izEvaluator(f, project), limitRule(project, f, f.breakerRatingA, ib));
    const budgetNote = upstream > 0 ? ` (${upstream.toFixed(2)}% already used upstream, ${budget.toFixed(2)}% left)` : '';
    if (size) {
      set('cableCsaMm2', size);
      setSuggestion(`Ib ≈ ${txt.current(ib)} A, In = ${f.breakerRatingA} A → ${size} mm² gives Iz ≥ In and meets the ${project.vdLimitPct}% total voltage-drop limit at ${f.lengthM} m${budgetNote}.`);
    } else {
      setSuggestion(`Ib ≈ ${txt.current(ib)} A, In = ${f.breakerRatingA} A — no cable up to 300 mm² gives Iz ≥ In within the voltage-drop budget${budgetNote}. Consider a shorter run, a smaller breaker, or a higher limit.`);
    }
  }

  // Live summary while editing: design current and source-to-load voltage drop.
  const calcP = { ...project, feeders: [...project.feeders.filter((x) => x.id !== (initial?.id ?? f.id)), f] };
  const ib = (() => { try { return designCurrentA(f, calcP); } catch { return 0; } })();
  const vdTotal = (() => { try { return voltageDropPct(f, calcP) + upstreamVoltageDropPct(calcP, f.boardId); } catch { return 0; } })();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.id.trim() || !f.name.trim()) { setTab('general'); return; }
    if (f.feedsBoardId && (f.inlineTx || initial?.inlineTx)) onSave(f, { boardId: f.feedsBoardId, voltageV: f.inlineTx ? secondaryV : undefined });
    else onSave(f);
  }

  return (
    <Modal onClose={onClose} onSubmit={submit}>
      <h3>{isNew ? 'Add feeder' : `Edit feeder: ${initial!.id}`}</h3>
      <div className="feeder-sum" aria-live="polite">
        {!sc && <span><b>{txt.current(ib)} A</b> design</span>}
        <span>{f.parallel && f.parallel > 1 ? `${f.parallel} × ` : ''}{f.cores}C × {f.cableCsaMm2} mm² · {f.lengthM} m</span>
        {!study && (<span>{f.breakerRatingA} A {breakerTypeOf(f) === 'MCCB' || breakerTypeOf(f) === 'ACB' ? breakerTypeOf(f) : `MCB ${breakerTypeOf(f)}`} · {f.breakerIcuKa} kA</span>)}
        {!sc && (<span className={vdTotal > project.vdLimitPct ? 'bad' : vdTotal > project.vdLimitPct * 0.85 ? 'warn' : 'ok'}>ΔV {vdTotal.toFixed(2)} % <span className="m">of {project.vdLimitPct} %</span></span>)}
        {!study && ib > f.breakerRatingA && <span className="bad">Ib above the breaker</span>}
      </div>
      <div className="tabs feeder-tabs" role="tablist">
        {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <div className="feeder-tab-body">
      {tab === 'general' && (
        <>
      {!study && library.length > 0 && !f.feedsBoardId && (
        <label className="row">
          From library
          <select value="" onChange={(e) => fromLibrary(e.target.value)} style={{ flex: 1 }}>
            <option value="">Choose equipment from Loads.xlsx…</option>
            {library.map((l) => <option key={l.name} value={l.name}>{l.name} — {l.watts} W{l.phases ? `, ${l.phases}-ph` : ''}</option>)}
          </select>
        </label>
      )}
      <div className="grid2">
        <label>Circuit ID<input value={f.id} disabled={!isNew} required onChange={(e) => set('id', e.target.value)} placeholder="e.g. DB-KITCHEN" /></label>
        <label>Name<input value={f.name} required onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kitchen distribution board" /></label>
        <label>Load type
          <select value={f.loadType ?? (f.generation ? 'pv' : 'general')} onChange={(e) => set('loadType', e.target.value as LoadType)}>
            {LOAD_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>
        {sc ? (f.loadType === 'motor' || f.loadType === 'fire-pump') && <label>Connected load (kW)<input type="number" step="0.1" value={f.loadKw} onChange={(e) => set('loadKw', +e.target.value)} /></label> : f.loadType === 'capacitor' ? (
          <>
            <label>Capacitor bank (kvar)<input inputMode="decimal" value={f.kvar ?? ''} onChange={(e) => set('kvar', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value)} /></label>
            <label>Steps
              <select value={f.capSteps ?? 0} onChange={(e) => set('capSteps', +e.target.value >= 1 ? +e.target.value : undefined)}
                title="Automatic banks (APFC relay) switch only the steps the load needs and never go leading in the calculations; a fixed capacitor is always on at its full kvar">
                <option value={0}>Fixed (always on, no relay)</option>
                {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{`${n} step${n > 1 ? 's' : ''}${f.kvar && n > 1 ? ` × ${+(f.kvar / n).toFixed(1)} kvar` : ''} (automatic)`}</option>)}
              </select>
            </label>
            <label>Detuning reactor
              <select value={f.detunedPct ?? ''} onChange={(e) => set('detunedPct', e.target.value ? +e.target.value : undefined)}>
                <option value="">None</option>
                <option value={5.67}>5.67 % (tuned to 210 Hz)</option>
                <option value={7}>7 % (tuned to 189 Hz)</option>
                <option value={14}>14 % (tuned to 134 Hz)</option>
              </select>
            </label>
          </>
        ) : (
          <label>Connected load (kW)<input type="number" step="0.1" value={f.loadKw} onChange={(e) => set('loadKw', +e.target.value)} /></label>
        )}
        {!study && <label>Demand factor<input type="number" step="0.01" min="0" max="1" value={f.demandFactor} onChange={(e) => set('demandFactor', +e.target.value)} /></label>}
        {(!study || vd || ms) && <>
        {f.feedsBoardId && project.boards.some((b) => b.id === f.feedsBoardId)
          ? <label title="An incomer's PF comes from the loads below it (P and Q per phase); the stored value is not used">Power factor<input value={`${incomerBasis(f, project).current.pf.toFixed(3)} (from the loads below)`} readOnly /></label>
          : <label>Power factor<input type="number" step="0.01" min="0" max="1" value={f.powerFactor} onChange={(e) => set('powerFactor', +e.target.value)} /></label>}
        </>}
        {(f.loadType === 'motor' || f.loadType === 'fire-pump') && (
          <label>Motor starter
            <select value={f.starter ?? 'DOL'} onChange={(e) => set('starter', e.target.value as Feeder['starter'])}>
              {STARTERS.map((s) => <option key={s.value} value={s.value} title={s.title}>{s.label} (≈ {s.multiple} × start)</option>)}
            </select>
          </label>
        )}
        {ms && (f.loadType === 'motor' || f.loadType === 'fire-pump') && <>
          <label title="Starting current as a multiple of the rated current. Blank: the starter's own multiple">Start current (× Ir)<input type="number" step="0.1" min="0.5" max="12" placeholder={String(starterInfo(f.starter ?? 'DOL').multiple)} value={f.startMultiple ?? ''} onChange={(e) => set('startMultiple', e.target.value === '' ? undefined : +e.target.value)} /></label>
          <label title="Power factor while the motor starts. Blank: 0.3">Start power factor<input type="number" step="0.05" min="0.1" max="1" placeholder={String(DEFAULT_START_PF)} value={f.startPf ?? ''} onChange={(e) => set('startPf', e.target.value === '' ? undefined : +e.target.value)} /></label>
        </>}
      </div>
      {f.generation && (
        <div className="grid2">
          <label>Kind
            <select aria-label="Kind" value={f.genKind ?? 'pv'} onChange={(e) => set('genKind', e.target.value === 'pv' ? undefined : (e.target.value as Feeder['genKind']))}>
              <option value="pv">Solar PV</option>
              <option value="battery">Battery (BESS)</option>
              <option value="wind">Wind turbine</option>
            </select>
          </label>
          <label>Inverter rating (kVA)<input type="number" aria-label="Inverter rating (kVA)" step="1" min="0" placeholder="load kW ÷ PF" value={f.inverterKva ?? ''} onChange={(e) => set('inverterKva', numOrU(e.target.value))} /></label>
          <label title="Allowed 1.0 to 1.5 (IEC 60909-0 converter unit)">Fault current (× rated)<input type="number" aria-label="Fault current (× rated)" step="0.1" min="1" max="1.5" placeholder={String(INVERTER_FAULT_MULTIPLE)} value={f.faultMultiple ?? ''} onChange={(e) => set('faultMultiple', numOrU(e.target.value))} /></label>
          {f.genKind === 'battery' && <>
            <label>Surge (× rated)<input type="number" aria-label="Surge (× rated)" step="0.1" min="0" placeholder="as fault current" value={f.surgeMultiple ?? ''} onChange={(e) => set('surgeMultiple', numOrU(e.target.value))} /></label>
            <label>Surge time (s)<input type="number" aria-label="Surge time (s)" step="0.1" min="0" value={f.surgeS ?? ''} onChange={(e) => set('surgeS', numOrU(e.target.value))} /></label>
            <label className="row"><input type="checkbox" checked={!!f.gridForming} onChange={(e) => set('gridForming', e.target.checked || undefined)} /> Grid-forming</label>
          </>}
          {f.genKind === 'wind' && <label>X″d (%)<input type="number" aria-label="X″d (%)" step="0.5" min="0" placeholder="full converter" value={f.xdPct ?? ''} onChange={(e) => set('xdPct', numOrU(e.target.value))} /></label>}
        </div>
      )}
        {!study && <>
      <label className="row"><input type="checkbox" checked={!!f.generation} onChange={(e) => set('generation', e.target.checked)} /> Generation source (PV / generator)</label>
      <label className="row" title="Already installed: its breaker and cable are checked against the new load, drawn dashed and tagged EXISTING, and left out of the BOQ"><input type="checkbox" checked={!!f.existing} onChange={(e) => set('existing', e.target.checked || undefined)} /> Existing (already installed)</label>
      <label className="row"><input type="checkbox" checked={f.essential ?? (!!f.fireOnly || f.loadType === 'fire-pump')} onChange={(e) => set('essential', e.target.checked)} /> Essential load (supplied by the standby generator)</label>
      {!f.feedsBoardId && !f.generation && !f.kvar && (
        <label title="A standby unit and a load that runs only in a fire are not in the normal demand. A fire load counts in full on the generator. The cable and breaker are always sized for the full current.">Runs
          <select value={dutyOf(f)} onChange={(e) => { const d = e.target.value as CircuitDuty; setF((prev) => ({ ...prev, ...dutyPatch(d) })); }}>
            <option value="always">Always</option>
            <option value="standby">Standby unit</option>
            <option value="fire">Only in a fire</option>
          </select>
        </label>
      )}
        </>}

        </>
      )}
      {tab === 'cable' && (
        <>
      {!study && f.sizingPending && <p className="warn">Placeholder from Build hierarchy — cable and breaker not sized yet. <button type="button" className="chip" onClick={() => set('sizingPending', undefined)}>Mark as sized</button></p>}
      <div className="grid2">
        <label>Cable length (m)<input type="number" step="1" value={f.lengthM} onChange={(e) => { set('lengthM', +e.target.value); set('lengthToCheck', undefined); }} /></label>
        <label>Cores
          <select value={f.cores} onChange={(e) => set('cores', +e.target.value as 2 | 3 | 4)}>
            <option value={2}>2 (single-phase)</option>
            <option value={3}>3</option>
            <option value={4}>4 (3-phase)</option>
          </select>
        </label>
        <label className="row"><input type="checkbox" checked={!!f.busduct} onChange={(e) => set('busduct', e.target.checked ? { rMohmPerM: 0, xMohmPerM: 0 } : undefined)} /> Busduct</label>
        {f.busduct ? (() => {
          const bd = f.busduct;
          const setBd = (patch: Partial<NonNullable<Feeder['busduct']>>) => setF((prev) => ({ ...prev, busduct: { rMohmPerM: 0, xMohmPerM: 0, ...prev.busduct, ...patch } }));
          const numBd = (key: 'rMohmPerM' | 'xMohmPerM' | 'peMohmPerM' | 'ratingA', step: number, optional = false, placeholder = '') => (
            <input type="number" step={step} min="0" placeholder={placeholder} value={bd[key] ?? ''} onChange={(e) => setBd({ [key]: e.target.value === '' ? (optional ? undefined : 0) : +e.target.value })} />
          );
          return (
            <>
              <label>R at 20 °C (mΩ/m){numBd('rMohmPerM', 0.001)}</label>
              <label>X (mΩ/m){numBd('xMohmPerM', 0.001)}</label>
              <label>PE R (mΩ/m){numBd('peMohmPerM', 0.001, true, 'as phase R')}</label>
              <label>Rating (A){numBd('ratingA', 50, true)}</label>
            </>
          );
        })() : (
          <>
        <label>Cable size (mm²)
          <select value={f.cableCsaMm2} onChange={(e) => set('cableCsaMm2', +e.target.value)}>
            {cables().map((c) => (
              <option key={c.csaMm2} value={c.csaMm2}>{c.csaMm2} mm²</option>
            ))}
          </select>
        </label>
        <label>Runs in parallel
          <select value={f.parallel ?? 1} onChange={(e) => set('parallel', +e.target.value > 1 ? +e.target.value : undefined)}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? 'Single cable' : `${n} cables in parallel`}</option>)}
          </select>
        </label>
          </>
        )}
        {!study && <label>Installation
          <select value={methodOf(f)} onChange={(e) => set('installMethod', e.target.value === 'E' ? undefined : e.target.value as InstallMethod)}>
            {INSTALL_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          {(() => {
            const r = feederRating(project, f);
            const ground = isBuried(r.method) ? `Ground ${project.groundTempC ?? REFERENCE_GROUND_C} °C · soil ${project.soilResistivityKmW ?? REFERENCE_SOIL_KMW} K·m/W (Project settings). ` : '';
            return r.missing
              ? <small className="warn">{ground}DATA REQUIRED — {r.missing}</small>
              : <small>{ground}{f.busduct ? `Iz = busduct rating = ${txt.current(r.iz)} A` : <>Iz = {r.baseA} A × {factorsText(r)}{r.runs > 1 ? ` × ${r.runs} runs` : ''} = {txt.current(r.iz)} A</>}</small>;
          })()}
        </label>}
        {!study && !f.busduct && <label title="Loaded cables of other circuits laid against this one. They lower its rating; its own parallel runs are counted already.">Other cables touching this one
          <input type="number" step="1" min="0" placeholder="none" value={f.touchingCables ?? ''} onChange={(e) => { const n = numOrU(e.target.value); set('touchingCables', n !== undefined && n >= 1 ? Math.round(n) : undefined); }} />
          {(() => {
            const g = feederRating(project, f).factors.find((x) => x.label.startsWith('grouping'));
            return g && <small>Grouping factor used {g.value.toFixed(2)}{g.label === 'grouping on the tray route' ? ', from its tray route' : ''}</small>;
          })()}
        </label>}
        <label>Cable type
          <select value={f.cableType ?? ''} onChange={(e) => set('cableType', e.target.value || undefined)}>
            <option value="">Auto — {autoCableTypeOf(project, f).label}</option>
            {CABLE_TYPE_DEFS.filter((d) => d.value !== 'XLPE/SWA/PVC').map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
          {!study && needsFireRated(project, f) && !cableTypeOf(project, f).fireRated && <small className="warn">Life safety circuit — fire-rated cable expected</small>}
        </label>
        {!study && <label>Protective conductor (mm²)
          <select value={f.cpcMm2 ?? ''} onChange={(e) => set('cpcMm2', e.target.value === '' ? undefined : +e.target.value)}>
            <option value="">Auto — {defaultCpcMm2(f.cableCsaMm2)} mm² (IEC 60364-5-54)</option>
            {cables().filter((c) => c.csaMm2 <= f.cableCsaMm2).map((c) => (
              <option key={c.csaMm2} value={c.csaMm2}>{c.csaMm2} mm²</option>
            ))}
          </select>
        </label>}
      </div>
      {f.feedsBoardId && (
        <>
      <label className="row"><input type="checkbox" checked={!!f.inlineTx} onChange={(e) => {
        if (e.target.checked) { set('inlineTx', newInlineTx()); setSecondaryV((v) => v ?? (Math.abs(boardVoltageV(project, f.boardId) - 400) < 1 ? 415 : 400)); } else set('inlineTx', undefined);
      }} /> Transformer in line (the board below has its own voltage)</label>
      {f.inlineTx && (() => {
        const tx = f.inlineTx, up = boardVoltageV(project, f.boardId) / 1000;
        const setTx = (patch: Partial<NonNullable<Feeder['inlineTx']>>) => setF((prev) => ({ ...prev, inlineTx: { ...prev.inlineTx, ...patch } }));
        const numTx = (key: 'sourceKva' | 'sourceImpedancePct' | 'sourceXr' | 'sourcePkKw', step: number, placeholder = '') => (
          <input type="number" step={step} min="0" placeholder={placeholder} value={tx[key] ?? ''} onChange={(e) => setTx({ [key]: e.target.value === '' ? undefined : +e.target.value })} />
        );
        return (
          <div className="grid2">
            <label>Transformer (kVA)<TxKvaPicker value={tx.sourceKva} sizes={txSizeOptions(project, tx.sourceKva)} onChange={(kva) => setTx(txKvaPatch(tx, kva))} /></label>
            <label>Impedance Z (%){numTx('sourceImpedancePct', 0.1)}</label>
            <label>X/R ratio{numTx('sourceXr', 0.5, String(DEFAULT_TRANSFORMER_XR))}</label>
            <label>Pk (kW){numTx('sourcePkKw', 0.1, 'from X/R')}</label>
            <label>Vector group
              <input value={tx.vectorGroup ?? ''} placeholder="Dyn11" list="inline-vector-groups" onChange={(e) => setTx({ vectorGroup: e.target.value.trim() || undefined })} />
              <datalist id="inline-vector-groups">{VECTOR_GROUPS.map((g) => <option key={g} value={g} />)}</datalist>
            </label>
            <label>Primary voltage (kV)<input type="number" step="0.001" min="0" placeholder={`${up} (board above)`} value={tx.sourcePrimaryKv ?? ''} onChange={(e) => setTx({ sourcePrimaryKv: e.target.value === '' ? undefined : +e.target.value })} /></label>
            <label>Secondary voltage (V), the board below<input type="number" step="1" min="0" value={secondaryV ?? ''} onChange={(e) => setSecondaryV(e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label>Tap
              <select value={tx.sourceTapPct ?? 0} onChange={(e) => setTx({ sourceTapPct: +e.target.value === 0 ? undefined : +e.target.value })}>
                {TAP_STEPS_PCT.map((t) => <option key={t} value={t}>{t === 0 ? '0 % (principal)' : `${t > 0 ? '+' : '−'}${Math.abs(t)} %`}</option>)}
              </select>
            </label>
          </div>
        );
      })()}
        </>
      )}
      {!study && <div className="suggest-row">
        <button type="button" className="chip" onClick={suggestCable}>Suggest cable size</button>
        {suggestion && <span className="m">{suggestion}</span>}
      </div>}

        </>
      )}
      {tab === 'protection' && (
        <>
      <div className="grid2">
        <label>Breaker rating (A)<input type="number" step="1" value={f.breakerRatingA} onChange={(e) => set('breakerRatingA', +e.target.value)} /></label>
        <label>Breaker Icu (kA)<input type="number" step="0.5" value={f.breakerIcuKa} onChange={(e) => set('breakerIcuKa', +e.target.value)} /></label>
        <label>Breaker Icm (kA)<input type="number" step="0.5" min="0" value={f.breakerIcmKa ?? ''} onChange={(e) => set('breakerIcmKa', e.target.value === '' ? undefined : +e.target.value)} /></label>
        <label>Breaker type
          <select value={breakerTypeOf(f)} onChange={(e) => set('breakerType', e.target.value as BreakerType)}>
            {BREAKER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
        </label>
        {(breakerTypeOf(f) === 'MCCB' || breakerTypeOf(f) === 'ACB') && (
          <label>Instantaneous Im (× In)<input type="number" step="0.5" min="1" value={f.breakerImMultiple ?? 10} onChange={(e) => set('breakerImMultiple', +e.target.value)} /></label>
        )}
        <label>Clearing time (s)<input type="number" step="0.01" min="0" value={f.breakerClearingS ?? ''} onChange={(e) => set('breakerClearingS', e.target.value === '' ? undefined : +e.target.value)} /></label>
        <label>Let-through I²t (A²s)<input type="number" step="1000" min="0" value={f.breakerI2tA2s ?? ''} onChange={(e) => set('breakerI2tA2s', e.target.value === '' ? undefined : +e.target.value)} /></label>
        {!f.feedsBoardId && <label>Circuit supplies
          <select value={f.circuitPurpose ?? ''} onChange={(e) => set('circuitPurpose', (e.target.value || undefined) as Feeder['circuitPurpose'])} title="Sets the earth-fault disconnection time: socket-outlet circuits ≤ 63 A and fixed-equipment-only circuits ≤ 32 A need 0.4 s, others 5 s (IEC 60364-4-41, TN 230 V)">
            <option value="">Not set (treated as sockets)</option>
            <option value="sockets">Socket-outlets</option>
            <option value="fixed">Fixed equipment only</option>
          </select>
        </label>}
        <label>Earth leakage (RCD / ELCB)
          <select value={f.rcdMa ?? ''} onChange={(e) => set('rcdMa', e.target.value ? +e.target.value : undefined)} title="Used in the earth fault check: the RCD trips at 5 × IΔn">
            <option value="">None</option>
            {RCD_MA.map((m) => <option key={m} value={m}>{m} mA</option>)}
          </select>
        </label>
      </div>
      {!f.feedsBoardId && <label className="row"><input type="checkbox" checked={!!f.localIsolator} onChange={(e) => set('localIsolator', e.target.checked || undefined)} /> Local isolator at the equipment</label>}
        </>
      )}
      {tab === 'metering' && (
        <div className="grid2">
        <label>kWh meter
          <select value={f.kwhMeter ?? ''} onChange={(e) => set('kwhMeter', (e.target.value || undefined) as MeterType | undefined)}>
            <option value="">None</option>
            {METER_TYPES.map((m) => <option key={m} value={m}>{m === 'CT' ? 'CT-operated' : `${m} direct`}</option>)}
          </select>
        </label>
        </div>
      )}
      </div>

      <div className="modal-actions">
        {onDelete && <button type="button" className="chip bad-btn" onClick={onDelete}>Delete feeder</button>}
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">{isNew ? 'Add feeder' : 'Save changes'}</button>
      </div>
    </Modal>
  );
}
