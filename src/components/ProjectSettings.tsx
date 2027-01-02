import { DEFAULT_SINGLE_PHASE_LIMIT_A } from '../calc/singlePhaseLimit';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { builtUpAreaOf } from '../calc/building';
import { txGenPlanOf, txGenSizeList } from '../calc/txGen';
import { txSizeChoices, type TxSizeList } from '../calc/sizeLists';
import { POINT_TEMPLATES, pointTemplateOf, STUDY_DEFAULTS, type Project, type ProjectInfo, type StudySettings } from '../types';
import { Modal } from './ui';
import { loadReferences, settingSource, type RefKey } from '../model/designReference';
import { RuleRows, newRule } from './docs/RuleRows';
import { ruleIssues } from '../model/designRules';
import { fmtDate } from '../util/format';
import { DEFAULT_BASE_MVA } from '../calc/perUnit';
import { motorsRun } from '../calc/electrical';
import { LV_VOLTAGES_V } from '../calc/transformerVoltage';
import { canTurnIntoFull, isStudyProject, SEVERAL_VOLTAGES_NOTE } from '../model/shortCircuitMode';
import TurnIntoFullDialog from './TurnIntoFullDialog';

type SettingsTab = 'general' | 'cables' | 'faults' | 'sizing' | 'forms' | 'schedule';
const SETTINGS_TABS: [SettingsTab, string][] = [['general', 'General'], ['cables', 'Cables'], ['faults', 'Faults & motors'], ['sizing', 'Sizing'], ['forms', 'Forms'], ['schedule', 'Load schedule']];
const WIRES = [1.5, 2.5, 4, 6, 10];
const ELCB_MA = [10, 30, 100, 300];

/** A tick box with a short name and one line of help under it. */
function Tick({ checked, onChange, title, name, children }: { checked: boolean; onChange: (on: boolean) => void; title?: string; name: string; children: ReactNode }) {
  return (
    <label className="settings-tick" title={title}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span><b>{name}</b>{children}</span>
    </label>
  );
}

/** Project-wide design basis: system voltage, frequency, ambient, voltage
 * drop limit, and the sizing targets used by the studies. */
export default function ProjectSettings({ project, onSave, onClose, onKeepCopy }: { project: Project; onSave: (p: Project) => void; onClose: () => void; onKeepCopy?: (study: Project) => Promise<void> }) {
  const [p, setP] = useState<Project>(project);
  const [turning, setTurning] = useState(false);
  const [tab, setTab] = useState<SettingsTab>('general');
  // Open on the project name, not on the first tab button (runs after Modal's own focus effect).
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { nameRef.current?.focus(); }, []);
  const study: Required<StudySettings> = { ...STUDY_DEFAULTS, ...p.studySettings };

  const set = <K extends keyof Project>(k: K, v: Project[K]) => setP((prev) => ({ ...prev, [k]: v }));
  const setStudy = (k: keyof StudySettings, v: number) => setP((prev) => ({ ...prev, studySettings: { ...prev.studySettings, [k]: v } }));
  const setInfo = <K extends keyof ProjectInfo>(k: K, v: ProjectInfo[K]) =>
    setP((prev) => ({ ...prev, info: { ...prev.info, [k]: v === '' ? undefined : v } }));
  const info = p.info ?? {};
  const [refs] = useState(loadReferences);
  /** "From ADDC (Abu Dhabi) v2 · 5.4.8", or "Project value · … has 4 mm²", under a field the design reference sets. */
  const source = (k: RefKey) => {
    const s = settingSource(p, k, refs);
    return s && <span className={`m ref-source${s.override ? ' warn' : ''}`}>{s.text}</span>;
  };
  const ownRules = (p.designRules ?? []).filter((r) => !r.from);
  const rulesIssues = ruleIssues(ownRules);
  const refRules = (p.designRules ?? []).filter((r) => r.from);
  const setOwnRules = (rows: typeof ownRules) => setP((prev) => {
    const rules = [...(prev.designRules ?? []).filter((r) => r.from), ...rows];
    return { ...prev, designRules: rules.length ? rules : undefined };
  });
  const num = (v: string, fallback: number) => (v === '' || Number.isNaN(+v) ? fallback : +v);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!p.name.trim()) { setTab('general'); return; }
    if (rulesIssues.length) { setTab('schedule'); return; }
    onSave(p);
  }

  return (
    <>
    <Modal className="modal project-settings" label="Project settings" onClose={onClose} onSubmit={submit}>
      <h3>Project settings</h3>
      <div className="tabs feeder-tabs" role="tablist">
        {SETTINGS_TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <div className="settings-body" role="tabpanel" aria-label={SETTINGS_TABS.find(([k]) => k === tab)![1]}>
      {tab === 'general' && (
        <>
          <label>Project name<input ref={nameRef} value={p.name} required onChange={(e) => set('name', e.target.value)} /></label>
          {p.origin && <p className="m">{p.origin.kind === 'duplicate' ? 'Duplicated' : 'Saved as a copy'} from {p.origin.copiedFromName ? <b>{p.origin.copiedFromName}</b> : 'another project'} on {fmtDate(p.origin.copiedAt)}.</p>}
          {isStudyProject(project) && (
            <p className="m">
              {isStudyProject(p)
                ? <><button type="button" className="chip" disabled={!canTurnIntoFull(p)} title="Show the hidden tabs, fields and strip items again; everything drawn stays" onClick={() => setTurning(true)}>Turn into a full project</button>{!canTurnIntoFull(p) && <> {SEVERAL_VOLTAGES_NOTE}</>}</>
                : 'Turned into a full project: Save settings to apply it.'}
            </p>
          )}
          <div className="settings-grid">
            <label>System voltage (V, phase-phase)
              <select value={p.voltageV} onChange={(e) => set('voltageV', +e.target.value)}>
                {[...new Set([380, 400, 415, 440, 480, ...LV_VOLTAGES_V, p.voltageV])].sort((x, y) => x - y).map((v) => <option key={v} value={v}>{v} V</option>)}
              </select>
            </label>
            <label>Frequency
              <select value={p.frequencyHz} onChange={(e) => set('frequencyHz', +e.target.value)}>
                <option value={50}>50 Hz</option>
                <option value={60}>60 Hz</option>
              </select>
            </label>
            <label>Per-unit base power (MVA)<input type="number" min="1" step="1" placeholder={String(DEFAULT_BASE_MVA)} value={p.baseMva ?? ''} onChange={(e) => set('baseMva', Number(e.target.value) > 0 ? Number(e.target.value) : undefined)} /></label>
          </div>
          <Tick checked={!!p.calc?.autoRun} onChange={(on) => set('calc', { ...p.calc, autoRun: on })} name="Auto-run calculations on every change">
            Off: use Run / F5. Load schedule and form totals are always live.
          </Tick>
          <div className="settings-basis m">
            <p>Calculations follow IEC 60364 and a simplified, preliminary IEC 60909-based fault-level method (c max = 1.05, cable R at 20 °C, infinite MV source). Not a full IEC 60909 study.</p>
            <p>{p.designReference
              ? <>Design reference: <b>{p.designReference.name}</b> version {p.designReference.version} (Standards → Design references).</>
              : 'Design reference: none applied. Set one in Standards → Design references.'}</p>
          </div>
        </>
      )}
      {tab === 'cables' && (
        <>
          <div className="settings-grid">
            <label title="Set it to your authority's requirement">Design ambient (°C)<input type="number" min="20" max="70" value={p.ambientC} onChange={(e) => set('ambientC', num(e.target.value, p.ambientC))} /></label>
            <label title="Buried cables (installation D1 / D2). Blank = IEC reference 20 °C, flagged in To do">Ground temperature (°C)<input type="number" step="1" min="10" max="50" placeholder="20 (IEC reference)" value={p.groundTempC ?? ''} onChange={(e) => set('groundTempC', e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label title="Buried cables (installation D1 / D2). Blank = IEC reference 2.5 K·m/W, flagged in To do">Soil resistivity (K·m/W)<input type="number" step="0.1" min="0.5" max="3" placeholder="2.5 (IEC reference)" value={p.soilResistivityKmW ?? ''} onChange={(e) => set('soilResistivityKmW', e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label title="From the source to the load. Set it to your authority's requirement">Voltage drop limit (%)<input type="number" step="0.5" min="1" max="10" value={p.vdLimitPct} onChange={(e) => set('vdLimitPct', num(e.target.value, p.vdLimitPct))} /></label>
            <label title="A board on a single-phase supply above this current gets a warning to consider three-phase. Set it to your authority's requirement">Single-phase limit (A)<input type="number" step="1" min="1" placeholder={String(DEFAULT_SINGLE_PHASE_LIMIT_A)} value={p.singlePhaseLimitA ?? ''} onChange={(e) => set('singlePhaseLimitA', e.target.value === '' ? undefined : num(e.target.value, p.singlePhaseLimitA ?? DEFAULT_SINGLE_PHASE_LIMIT_A))} /></label>
            <label className="wide">Conductor temperature for voltage drop
              <select value={p.vdTempC ?? ''} onChange={(e) => set('vdTempC', e.target.value === '' ? undefined : +e.target.value)}>
                <option value="">Standard (R20 × 1.2)</option><option value={20}>20 °C</option><option value={70}>70 °C — PVC</option><option value={90}>90 °C — XLPE</option>
                {p.vdTempC !== undefined && ![20, 70, 90].includes(p.vdTempC) && <option value={p.vdTempC}>{p.vdTempC} °C</option>}
              </select>
            </label>
          </div>
          <Tick checked={!!p.cableDataByType} onChange={(on) => set('cableDataByType', on || undefined)} name="Cable data by type"
            title="Calculate each cable with the data of its own type: copper or aluminium, XLPE or PVC, single-core or multicore">
            Uses each cable's own conductor, insulation and cores. Off: all copper / XLPE / multicore.
          </Tick>
          <Tick checked={!!p.strictCableData} onChange={(on) => set('strictCableData', on || undefined)} name="Final design: require manufacturer cable data">
            Every size needs a manufacturer and document in Cables.xlsx. Reference values fail.
          </Tick>
        </>
      )}
      {tab === 'faults' && (
        <>
          <div className="settings-grid">
            <label title="Earth fault check: instantaneous tripping needs If ≥ margin × Ia. Blank = no margin">Earth fault trip margin (If ÷ Ia)<input type="number" step="0.1" min="1" max="2" placeholder="1.2 usual (blank: none)" value={p.sensitivityMargin ?? ''} onChange={(e) => set('sensitivityMargin', e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label title="Motor starting study: the largest dip at a motor's terminals while it starts. Blank = 15 %">Motor dip limit, terminals (%)<input type="number" step="0.5" min="1" max="30" placeholder="15" value={p.motorStartTerminalLimitPct ?? ''} onChange={(e) => set('motorStartTerminalLimitPct', e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label title="Motor starting study: the largest dip at a busbar while a motor starts, what the other loads on it see. Blank = 10 %">Motor dip limit, busbar (%)<input type="number" step="0.5" min="1" max="30" placeholder="10" value={p.motorStartBusbarLimitPct ?? ''} onChange={(e) => set('motorStartBusbarLimitPct', e.target.value === '' ? undefined : +e.target.value)} /></label>
            <label>Grading margin, relays (s)<input type="number" step="0.05" min="0.1" max="2" value={study.gradingMarginRelayS} onChange={(e) => setStudy('gradingMarginRelayS', num(e.target.value, study.gradingMarginRelayS))} /></label>
            <label className="wide">Grading margin, fuse / LV breaker (s)<input type="number" step="0.05" min="0.1" max="2" value={study.gradingMarginFuseS} onChange={(e) => setStudy('gradingMarginFuseS', num(e.target.value, study.gradingMarginFuseS))} /></label>
            <label>Transformer inrush (× FLC)<input type="number" step="1" min="4" max="20" value={study.inrushMultiple} onChange={(e) => setStudy('inrushMultiple', num(e.target.value, study.inrushMultiple))} /></label>
            <label>Inrush time (s)<input type="number" step="0.01" min="0.01" max="1" value={study.inrushTimeS} onChange={(e) => setStudy('inrushTimeS', num(e.target.value, study.inrushTimeS))} /></label>
          </div>
          <Tick checked={motorsRun(p)} onChange={(on) => set('motorContribution', on || (p.purpose === 'shortCircuit' ? false : undefined))} name="Include running motors in fault levels">
            5 × rated current each, behind its cable. Motors on a variable speed drive are left out.
          </Tick>
        </>
      )}
      {tab === 'sizing' && (
        <>
          <div className="settings-grid">
            <label>Power factor target<input type="number" step="0.01" min="0.8" max="1" value={study.pfTarget} onChange={(e) => setStudy('pfTarget', num(e.target.value, study.pfTarget))} /></label>
            <label>Future load growth (%)<input type="number" min="0" max="100" value={study.futureGrowthPct} onChange={(e) => setStudy('futureGrowthPct', num(e.target.value, study.futureGrowthPct))} /></label>
            <label>Transformer max loading (%)<input type="number" min="10" max="100" value={study.transformerMaxLoadingPct} onChange={(e) => setStudy('transformerMaxLoadingPct', num(e.target.value, study.transformerMaxLoadingPct))} /></label>
            <label>Generator max loading (%)<input type="number" min="10" max="100" value={study.generatorMaxLoadingPct} onChange={(e) => setStudy('generatorMaxLoadingPct', num(e.target.value, study.generatorMaxLoadingPct))} /></label>
            <label className="wide" title="One list for the project: Tx &amp; Gen sizing and the MV side Transformers tab offer these sizes">Transformer size list
              <select value={txGenSizeList(txGenPlanOf(p))} onChange={(e) => { const sizeList = e.target.value as TxSizeList; setP((prev) => ({ ...prev, txGen: { ...prev.txGen, sizeList } })); }}>
                {txSizeChoices(txGenSizeList(txGenPlanOf(p))).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </label>
          </div>
          <Tick checked={!!p.panelDiversityInIb} onChange={(on) => set('panelDiversityInIb', on || undefined)} name="Use each panel's diversity factor for its incomer current"
            title="On: the demand the panel passes up (incomer current and the boards above) is reduced by it">
            Off: the factor sets the panel's MD form only.
          </Tick>
        </>
      )}
      {tab === 'forms' && (
          <div className="settings-grid">
            <label>Owner<input value={info.owner ?? ''} onChange={(e) => setInfo('owner', e.target.value)} /></label>
            <label>Consultant<input value={info.consultant ?? ''} onChange={(e) => setInfo('consultant', e.target.value)} /></label>
            <label title="Printed in the form footer">Consultant / contractor (footer)<input value={info.contractor ?? ''} onChange={(e) => setInfo('contractor', e.target.value)} /></label>
            <label>Project number<input value={info.projectNo ?? ''} maxLength={40} onChange={(e) => setInfo('projectNo', e.target.value)} /></label>
            <label>Plot no.<input value={info.plotNo ?? ''} onChange={(e) => setInfo('plotNo', e.target.value)} /></label>
            <label>Area<input value={info.area ?? ''} placeholder="e.g. VILLA, UAE" onChange={(e) => setInfo('area', e.target.value)} /></label>
            <label>Tel<input value={info.tel ?? ''} onChange={(e) => setInfo('tel', e.target.value)} /></label>
            <label>Fax<input value={info.fax ?? ''} onChange={(e) => setInfo('fax', e.target.value)} /></label>
            <label>Planned completion date<input value={info.plannedCompletion ?? ''} onChange={(e) => setInfo('plannedCompletion', e.target.value)} /></label>
            <label>Total built-up area (m²)<input inputMode="decimal" value={info.builtUpAreaM2 ?? ''} placeholder={builtUpAreaOf({ ...p, info: { ...info, builtUpAreaM2: undefined } })?.toString() ?? ''} title="Blank: from Building information" onChange={(e) => setInfo('builtUpAreaM2', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value)} /></label>
            <label className="wide">Demand factor for maximum demand<input inputMode="decimal" value={info.mdDemandFactor ?? ''} placeholder="0.80" onChange={(e) => setInfo('mdDemandFactor', e.target.value === '' || Number.isNaN(+e.target.value) ? undefined : +e.target.value)} /></label>
          </div>
      )}
      {tab === 'schedule' && (
        <>
          <label>Load schedule point columns
            <select value={pointTemplateOf(p).id} onChange={(e) => set('pointTemplate', e.target.value)}>
              {POINT_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="settings-grid four">
            <label>Lighting min wire (mm²)
              <select value={study.minWireLightingMm2} onChange={(e) => setStudy('minWireLightingMm2', +e.target.value)}>
                {WIRES.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
              {source('minWireLightingMm2')}
            </label>
            <label>Lighting ELCB (mA)
              <select value={study.elcbLightingMa} onChange={(e) => setStudy('elcbLightingMa', +e.target.value)}>
                {ELCB_MA.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              {source('elcbLightingMa')}
            </label>
            <label>Power min wire (mm²)
              <select value={study.minWirePowerMm2} onChange={(e) => setStudy('minWirePowerMm2', +e.target.value)}>
                {WIRES.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
              {source('minWirePowerMm2')}
            </label>
            <label>Power ELCB (mA)
              <select value={study.elcbPowerMa} onChange={(e) => setStudy('elcbPowerMa', +e.target.value)}>
                {ELCB_MA.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              {source('elcbPowerMa')}
            </label>
          </div>
          <div className="settings-rules">
            <div className="settings-rules-head">
              <h4>Design rules for this project</h4>
              <button type="button" className="chip" onClick={() => setOwnRules([...ownRules, newRule()])}>+ Add rule</button>
            </div>
            <RuleRows rows={ownRules} fixed={refRules} onChange={setOwnRules}
              empty="No rules: the four values above apply to every lighting and power circuit." />
            {rulesIssues.length > 0 && <ul className="warn">{rulesIssues.map((i) => <li key={i}>{i}</li>)}</ul>}
            <p className="m">The most specific row wins. A project row wins a tie.{refRules.length > 0 && ' Greyed rows come from the design reference and are replaced when another one is applied. Your rows stay.'}</p>
          </div>
        </>
      )}
      </div>
      <div className="modal-actions">
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save settings</button>
      </div>
    </Modal>
    {turning && <TurnIntoFullDialog project={p} onKeepCopy={onKeepCopy} onStay={() => setTurning(false)} onConfirm={(next) => { setP(next); setTurning(false); }} />}
    </>
  );
}
