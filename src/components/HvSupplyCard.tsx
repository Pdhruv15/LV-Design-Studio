import { Fragment, useMemo, useState } from 'react';
import type { GridIntakeTx, GridSource, MvLoop, MvLoopFeedKind, MvRelay, MvSource, MvSourceKind, Project, RelayCurve, Rmu } from '../types';
import { RMU_CONFIGS } from '../types';
import { INVERTER_FAULT_MULTIPLE, MV_INVERTER_FAULT_MULTIPLE, gridFaultMva } from '../calc/electrical';
import { INTAKE_TX_KVA, typicalImpedancePct } from '../calc/sizeLists';
import { gridFaultKa, rmuWays } from '../calc/hvSupply';
import { mvSourceChecks, rmuChecks } from '../calc/mvChecks';
import { formatFusePoints, mvGradingChains, parseFusePoints, type MvGradingChain } from '../calc/mvGrading';
import { gradingChartSvg, mvGradingChart } from '../calc/mvGradingChart';
import { MV_FIELD_LABEL, applyMvProposals, mvChainHasRelay, suggestMvSettings } from '../calc/mvGradingSuggest';
import { sanitizeSvg } from '../util/sanitize';
import { mvFirmKva, mvGenerationKva, mvIslandFormed, mvIslandHolders, mvSourceGridId, mvSourcesOf, newStepUp } from '../calc/mvSources';
import { supplyNameSuggestion } from '../model/designReference';
import { RMU_IK_DURATIONS, RMU_INSULATIONS, RMU_NORMALLY_OPEN, RMU_OWNERS, RMU_RATED_KVS, RMU_TOFFS, addGridSource, newIntakeTx, addMvSource, MV_SOURCE_KINDS, setMvSourceKind, removeGridSource, removeMvSource, updateGridSource, updateMvSource, updateRmu } from '../model/hvSupply';
import { addMvLoop, assignRmuLoop, loopSummaries, removeMvLoop, setLoopNormallyOpen, updateMvLoop } from '../model/mvLoops';
import { mainBoards } from '../model/transformers';
import { ask } from './ConfirmDialog';
import MvMenu, { type MvMenuItem } from './MvMenu';
import { mvSourceMenu, useMvDialogs } from './MvEditDialogs';

const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
const shown = (v: number | undefined, d = 1) => (v === undefined ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d }));
const MV_KINDS = MV_SOURCE_KINDS;
const RELAY_CURVES: readonly { value: RelayCurve; label: string }[] = [
  { value: 'SI', label: 'Standard inverse' },
  { value: 'VI', label: 'Very inverse' },
  { value: 'EI', label: 'Extremely inverse' },
  { value: 'LTI', label: 'Long-time inverse' },
  { value: 'DT', label: 'Definite time' },
];
const MV_NEUTRALS: readonly { value: NonNullable<GridSource['mvNeutral']>; label: string }[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'resistance', label: 'Resistance' },
  { value: 'isolated', label: 'Isolated' },
];
function cleanRelay(next: MvRelay): MvRelay | undefined {
  const entries = Object.entries(next).filter(([, v]) => v !== undefined && v !== '' && !(typeof v === 'number' && Number.isNaN(v)));
  return entries.length ? (Object.fromEntries(entries) as MvRelay) : undefined;
}

/** MV side: the authority MV supply (its fault level sets the LV fault levels) and each RMU's details. `part` shows one
 * group of it: the grid supply and loops, the MV sources (generators on a sync panel, PV, BESS, wind) or the RMUs.
 * 'grid-details' and 'source-details' are what the MV side's Grid & generators grids do not edit: the grid sources'
 * relays, fault levels and intake transformers; the sources' grid link, grid-forming, kWh and minimum load, with the checks. */
export default function HvSupplyCard({ project, onChange, onStatus, part }: { project: Project; onChange: (p: Project) => void; onStatus?: (m: string) => void; part?: 'grid' | 'sources' | 'rmus' | 'grid-details' | 'source-details' }) {
  const dialogs = useMvDialogs({ project, onChange, onStatus: onStatus ?? (() => undefined) });
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: MvMenuItem[] }>();
  const show = (x: 'grid' | 'sources' | 'rmus') => !part || part === x || (x === 'grid' && part === 'grid-details') || (x === 'sources' && part === 'source-details');
  const gridDetails = part === 'grid-details', sourceDetails = part === 'source-details';
  const grids = project.gridSources ?? [];
  const mvSources = mvSourcesOf(project);
  const loops = project.mvLoops ?? [];
  const txBoards = useMemo(() => mainBoards(project).filter((b) => b.sourceKva), [project]);
  const loopSums = useMemo(() => loopSummaries(project), [project]);
  // Operator suggestions: the design reference's authority, and the operators already typed on this project.
  const operators = [...new Set([supplyNameSuggestion(project), ...grids.map((x) => x.operator)].filter((o): o is string => !!o))];
  const checks = useMemo(() => rmuChecks(project), [project]);
  const mvChecks = useMemo(() => mvSourceChecks(project), [project]);
  const gradingChains = useMemo(() => mvGradingChains(project), [project]);
  const g = (s: GridSource, patch: Partial<GridSource>) => onChange(updateGridSource(project, s.id, patch));
  const gRelay = (s: GridSource, field: 'upstreamRelay' | 'incomerRelay', patch: Partial<MvRelay>) =>
    g(s, { [field]: cleanRelay({ ...s[field], ...patch }) });
  const l = (loop: MvLoop, patch: Partial<MvLoop>) => onChange(updateMvLoop(project, loop.id, patch));
  const m = (s: MvSource, patch: Partial<MvSource>) => onChange(updateMvSource(project, s.id, patch));
  const r = (name: string, patch: Partial<Rmu>) => onChange(updateRmu(project, name, patch));
  const rec = (name: string) => project.rmus?.find((x) => x.name === name);
  const rRelay = (name: string, patch: Partial<MvRelay>) =>
    r(name, { relay: cleanRelay({ ...rec(name)?.relay, ...patch }) });
  const suggest = async (ch: MvGradingChain) => {
    const { proposals, unmet } = suggestMvSettings(project, ch);
    const notes = unmet.map((u) => <div key={u} className="m">{u}</div>);
    if (!proposals.length) {
      await ask({ title: unmet.length ? 'No setting can meet every check' : 'The settings already meet the margins', message: notes.length ? <>{notes}</> : undefined, confirmLabel: 'Close', notice: true });
      return;
    }
    const ok = await ask({
      title: `Suggested settings for ${ch.rmu.name} → ${ch.board.id}`,
      message: <>{proposals.map((p) => <div key={`${p.device}-${p.field}`}>{p.device} · {MV_FIELD_LABEL[p.field]}: {p.from ?? '—'} → {p.to} ({p.why})</div>)}{notes}</>,
      confirmLabel: 'Apply'
    });
    if (ok) onChange(applyMvProposals(project, proposals));
  };
  const setKind = (s: MvSource, kind: MvSourceKind) => onChange(setMvSourceKind(project, s.id, kind));
  const setStepUp = (s: MvSource, field: 'kva' | 'zPct' | 'lvKv', v: number | undefined) => {
    if (v === undefined) {
      if (field === 'kva' || !s.stepUp) m(s, { stepUp: undefined });
      return;
    }
    const base = s.stepUp ?? newStepUp(s, project.voltageV);
    m(s, { stepUp: { ...base, [field]: v } });
  };
  // Typed values commit on blur, like the substation names.
  const numIn = (value: number | undefined, key: string, set: (v: number | undefined) => void, width = 60, placeholder = '—', ariaLabel?: string, allowZero = false) => (
    <input className="bi-num" style={{ width }} inputMode="decimal" aria-label={ariaLabel} defaultValue={value ?? ''} key={`${key}-${value ?? ''}`} placeholder={placeholder}
      onBlur={(e) => { const v = num(e.target.value); if (v !== value && (v === undefined || (Number.isFinite(v) && (allowZero ? v >= 0 : v > 0)))) set(v); }} />
  );
  const textIn = (value: string | undefined, key: string, set: (v: string | undefined) => void, width = 90, list?: string, placeholder = '—', ariaLabel?: string) => (
    <input className="bi-text" style={{ width }} list={list} aria-label={ariaLabel} defaultValue={value ?? ''} key={`${key}-${value ?? ''}`} placeholder={placeholder}
      onBlur={(e) => { const v = e.target.value.trim() || undefined; if (v !== value) set(v); }} />
  );
  const curveSel = (value: RelayCurve | undefined, set: (v: RelayCurve | undefined) => void, ariaLabel: string) => (
    <select aria-label={ariaLabel} value={value ?? ''} onChange={(e) => set((e.target.value || undefined) as RelayCurve | undefined)}>
      <option value="">—</option>
      {RELAY_CURVES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );

  const genKva = mvGenerationKva(project);
  const firmKva = mvSources.filter((s) => !s.off).reduce((sum, s) => sum + mvFirmKva(s), 0);
  const gridHasMv = (s: GridSource) => mvSources.some((x) => mvSourceGridId(project, x) === s.id);
  const anyGridHasMv = grids.some(gridHasMv);
  const anyRmuFuse = checks.some((c) => { const x = rec(c.rmu); return x?.tOff === 'fuse' || (x?.tOff === undefined && x?.fuseA !== undefined); });
  const anyRmuVcb = checks.some((c) => rec(c.rmu)?.tOff === 'vcb');
  const hasBattery = mvSources.some((s) => s.kind === 'battery');
  const hasGenset = mvSources.some((s) => s.kind === 'generator');
  const offGrids = grids.filter((x) => x.off);
  const islandNote = offGrids.map((og) => {
    const formed = mvIslandFormed(project, og.id);
    const msg = formed
      ? `Island held by: ${mvIslandHolders(project, og.id).map((s) => s.name || s.id).join(', ')}`
      : 'Island not formed: no genset, battery or grid-forming PV/wind in service.';
    return offGrids.length > 1 ? `${og.name}: ${msg}` : msg;
  }).join(' · ');

  return (
    <section className="card">
      <h4>{part === 'grid' ? 'Grid supply' : gridDetails ? 'Grid supply details' : part === 'sources' ? 'MV sources' : sourceDetails ? 'MV source details and checks' : part === 'rmus' ? 'RMUs' : 'MV supply and RMUs'}</h4>
      {show('grid') && <>
      <p className="m">The grid fault level from the authority sets the network impedance in front of each transformer. Without one the MV network is taken as infinite.</p>
      <div className="pp-table">
        <table className="bi-table compact">
          <thead>
            {(part === 'grid' || gridDetails) && <tr className="mv-groups"><th colSpan={3}>Source</th><th colSpan={2}>Maximum fault level</th><th colSpan={2}>Minimum fault level</th><th colSpan={3}>Short-time rating</th><th colSpan={2}>Upstream</th><th colSpan={anyGridHasMv ? 5 : 3}>Operation</th></tr>}
            <tr><th>Grid source</th><th>Operator</th><th>kV</th><th>Fault MVA</th><th>or kA</th><th>Min MVA</th><th>or kA</th><th>Duration s</th><th>X/R</th><th>Ik″ kA</th><th>Primary substation</th><th>Feeder</th><th title="Grid out of service: the island case">Off</th><th title="MV switchboard coupler open: section B separates">Coupler open</th>{anyGridHasMv && <><th title="Agreed export limit to the grid (kVA)">Export limit (kVA)</th><th title="MV switchboard rated short-time current (kA) and duration (s, default 1)">MV switchgear kA / s</th></>}<th></th></tr>
          </thead>
          <tbody>{grids.map((s) => {
            const hasMv = gridHasMv(s);
            const up = s.upstreamRelay;
            const inc = s.incomerRelay;
            return (
            <Fragment key={s.id}>
            <tr>
              <td>{textIn(s.name, `${s.id}-name`, (v) => g(s, { name: v ?? s.id }), 80)}</td>
              <td>{textIn(s.operator, `${s.id}-op`, (v) => g(s, { operator: v }), 130, 'grid-operators')}</td>
              <td>{numIn(s.kv, `${s.id}-kv`, (v) => v && g(s, { kv: v }), 50)}</td>
              <td>{numIn(s.faultMva, `${s.id}-mva`, (v) => g(s, { faultMva: v }))}</td>
              <td>{numIn(s.faultMva ? undefined : s.faultKa, `${s.id}-ka`, (v) => g(s, { faultKa: v, ...(v ? { faultMva: undefined } : {}) }), 50)}</td>
              <td title="Minimum fault level, for the minimum fault currents (blank = the maximum is used)">{numIn(s.faultMvaMin, `${s.id}-mvamin`, (v) => g(s, { faultMvaMin: v }))}</td>
              <td title="Minimum fault level, for the minimum fault currents (blank = the maximum is used)">{numIn(s.faultMvaMin ? undefined : s.faultKaMin, `${s.id}-kamin`, (v) => g(s, { faultKaMin: v, ...(v ? { faultMvaMin: undefined } : {}) }), 50)}</td>
              <td><select value={s.faultDurationS ?? ''} onChange={(e) => g(s, { faultDurationS: num(e.target.value) })}><option value="">—</option><option value={1}>1</option><option value={3}>3</option></select></td>
              <td>{numIn(s.xr, `${s.id}-xr`, (v) => g(s, { xr: v }), 45)}</td>
              <td title={gridFaultMva(s) ? `${shown(gridFaultMva(s))} MVA at ${shown(s.kv)} kV` : 'Enter the fault level (MVA or kA) from the authority'}>{shown(gridFaultKa(s))}</td>
              <td>{textIn(s.primarySubstation, `${s.id}-pss`, (v) => g(s, { primarySubstation: v }))}</td>
              <td>{textIn(s.feederRef, `${s.id}-fdr`, (v) => g(s, { feederRef: v }), 70)}</td>
              <td title="Grid out of service: the island case"><input type="checkbox" checked={!!s.off} onChange={(e) => g(s, { off: e.target.checked || undefined })} /></td>
              <td title="MV switchboard coupler open: section B separates"><input type="checkbox" checked={!!s.couplerOpen} onChange={(e) => g(s, { couplerOpen: e.target.checked || undefined })} /></td>
              {anyGridHasMv && <>
                <td>{hasMv ? numIn(s.exportLimitKva, `${s.id}-exp`, (v) => g(s, { exportLimitKva: v }), 55, '—', `${s.name} export limit (kVA)`, true) : '—'}</td>
                <td>{hasMv ? <>{numIn(s.mvSwbKa, `${s.id}-swbka`, (v) => g(s, { mvSwbKa: v }), 45, '—', `${s.name} MV switchgear kA`)} <span className="m">/</span> {numIn(s.mvSwbS, `${s.id}-swbs`, (v) => g(s, { mvSwbS: v }), 35, '1', `${s.name} MV switchgear s`)}</> : '—'}</td>
              </>}
              <td><button className="chip" onClick={() => onChange(removeGridSource(project, s.id))} title={`Remove ${s.name}`}>Remove</button></td>
            </tr>
            <tr>
              <td colSpan={anyGridHasMv ? 17 : 15}>
                <div className="row">
                  <span className="m">Upstream relay</span>
                  {curveSel(up?.curve, (v) => gRelay(s, 'upstreamRelay', { curve: v }), `${s.name} upstream curve`)}
                  <span className="m">I&gt;</span>{numIn(up?.pickupA, `${s.id}-uip`, (v) => gRelay(s, 'upstreamRelay', { pickupA: v }), 50, '—', `${s.name} upstream I> A`)}
                  <span className="m">TMS</span>{numIn(up?.tms, `${s.id}-utms`, (v) => gRelay(s, 'upstreamRelay', { tms: v }), 45, '—', `${s.name} upstream TMS`, up?.curve === 'DT')}
                  <span className="m">I&gt;&gt;</span>{numIn(up?.highSetA, `${s.id}-uihs`, (v) => gRelay(s, 'upstreamRelay', { highSetA: v }), 55, '—', `${s.name} upstream I>> A`)}
                  <span className="m">delay s</span>{numIn(up?.highSetDelayS, `${s.id}-uihsd`, (v) => gRelay(s, 'upstreamRelay', { highSetDelayS: v }), 45, '0.05', `${s.name} upstream delay s`, true)}
                  <span className="m">Ie&gt;</span>{numIn(up?.earthPickupA, `${s.id}-uie`, (v) => gRelay(s, 'upstreamRelay', { earthPickupA: v }), 50, '—', `${s.name} upstream Ie> A`)}
                  <span className="m">Ie TMS</span>{numIn(up?.earthTms, `${s.id}-uietms`, (v) => gRelay(s, 'upstreamRelay', { earthTms: v }), 45, '—', `${s.name} upstream Ie TMS`, (up?.earthCurve ?? up?.curve) === 'DT')}
                  <span className="m">MV earth fault A</span>{numIn(s.earthFaultA, `${s.id}-ef`, (v) => g(s, { earthFaultA: v }), 55, '—', `${s.name} MV earth fault A`)}
                  <span className="m">MV neutral</span>
                  <select aria-label={`${s.name} MV neutral`} value={s.mvNeutral ?? ''} onChange={(e) => g(s, { mvNeutral: (e.target.value || undefined) as GridSource['mvNeutral'] })}>
                    <option value="">—</option>
                    {MV_NEUTRALS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                {hasMv && (
                  <div className="row mt">
                    <span className="m">Incomer relay</span>
                    <span className="m">CT</span>{textIn(inc?.ctRatio, `${s.id}-ict`, (v) => gRelay(s, 'incomerRelay', { ctRatio: v }), 65, undefined, '400/5', `${s.name} incomer CT ratio`)}
                    {curveSel(inc?.curve, (v) => gRelay(s, 'incomerRelay', { curve: v }), `${s.name} incomer curve`)}
                    <span className="m">I&gt;</span>{numIn(inc?.pickupA, `${s.id}-iip`, (v) => gRelay(s, 'incomerRelay', { pickupA: v }), 50, '—', `${s.name} incomer I> A`)}
                    <span className="m">TMS</span>{numIn(inc?.tms, `${s.id}-itms`, (v) => gRelay(s, 'incomerRelay', { tms: v }), 45, '—', `${s.name} incomer TMS`, inc?.curve === 'DT')}
                    <span className="m">I&gt;&gt;</span>{numIn(inc?.highSetA, `${s.id}-iihs`, (v) => gRelay(s, 'incomerRelay', { highSetA: v }), 55, '—', `${s.name} incomer I>> A`)}
                    <span className="m">delay s</span>{numIn(inc?.highSetDelayS, `${s.id}-iihsd`, (v) => gRelay(s, 'incomerRelay', { highSetDelayS: v }), 45, '0.05', `${s.name} incomer delay s`, true)}
                    <span className="m">Ie&gt;</span>{numIn(inc?.earthPickupA, `${s.id}-iie`, (v) => gRelay(s, 'incomerRelay', { earthPickupA: v }), 50, '—', `${s.name} incomer Ie> A`)}
                    <span className="m">Ie TMS</span>{numIn(inc?.earthTms, `${s.id}-iietms`, (v) => gRelay(s, 'incomerRelay', { earthTms: v }), 45, '—', `${s.name} incomer Ie TMS`, (inc?.earthCurve ?? inc?.curve) === 'DT')}
                  </div>
                )}
              </td>
            </tr>
            </Fragment>
            );
          })}</tbody>
        </table>
      </div>
      {grids.length > 0 && <div className="pp-table">
        <table className="bi-table compact">
          <thead><tr><th>Grid source</th><th title="A transformer between the authority's fault level and this MV bus: the fault level above is then at its HV side">Intake transformer</th><th>HV kV</th><th>kVA</th><th>uk %</th><th>Units</th><th>X/R</th></tr></thead>
          <tbody>{grids.map((s) => {
            const t = s.intakeTx, it = (patch: Partial<GridIntakeTx>) => t && g(s, { intakeTx: { ...t, ...patch } });
            return (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td><select aria-label={`${s.name} intake transformer`} value={t?.role ?? ''} onChange={(e) => {
                  const role = e.target.value as GridIntakeTx['role'] | '';
                  g(s, { intakeTx: role ? (t ? { ...t, role } : newIntakeTx(project, s.id, role)) : undefined });
                }}><option value="">None</option><option value="hv-mv">HV/MV</option><option value="mv-mv">MV/MV</option></select></td>
                {t ? <>
                  <td>{numIn(t.hvKv, `${s.id}-ihv`, (v) => v && it({ hvKv: v }), 50)}</td>
                  <td><select aria-label={`${s.name} intake kVA`} value={t.kva} onChange={(e) => { const kva = Number(e.target.value); it({ kva, zPct: typicalImpedancePct(kva) }); }}>
                    {[...new Set([...INTAKE_TX_KVA, t.kva])].sort((a, b) => a - b).map((k) => <option key={k} value={k}>{k.toLocaleString('en-US')}</option>)}
                  </select></td>
                  <td>{numIn(t.zPct, `${s.id}-iz`, (v) => v && it({ zPct: v }), 45)}</td>
                  <td>{numIn(t.units, `${s.id}-iu`, (v) => it({ units: v && v > 1 ? Math.round(v) : undefined }), 40, '1')}</td>
                  <td>{numIn(t.xr, `${s.id}-ixr`, (v) => it({ xr: v }), 45, '20')}</td>
                </> : <td colSpan={5} className="m">Fault level entered at the MV bus</td>}
              </tr>
            );
          })}</tbody>
        </table>
      </div>}
      <datalist id="grid-operators">{operators.map((o) => <option key={o} value={o} />)}</datalist>
      {!gridDetails && <>
      <button className="chip" onClick={() => onChange(addGridSource(project))}>Add grid source</button>
      <button className="chip" onClick={() => onChange(addMvLoop(project).project)}>Add loop</button>
      </>}

      {!gridDetails && loops.length > 0 && <>
        <div className="pp-table">
          <table className="bi-table compact">
            <thead><tr><th>Loop</th><th>Name</th><th>Feed type</th><th>Source / Bus</th><th>kV</th><th>Cable</th><th>Rated A</th><th>Substations &amp; RMUs</th><th>N/O</th><th>N−1 Loading</th><th>Checks</th><th></th></tr></thead>
            <tbody>{loops.map((lp) => {
              const sum = loopSums.find((s) => s.loopId === lp.id);
              const fk: MvLoopFeedKind = lp.feedKind ?? (lp.mvSourceId ? 'mv-source' : lp.txBoardId ? 'transformer' : 'grid');
              return (
                <tr key={lp.id}>
                  <td>{lp.id}</td>
                  <td>{textIn(lp.name, `${lp.id}-name`, (v) => l(lp, { name: v ?? lp.id }), 110)}</td>
                  <td>
                    <select aria-label={`${lp.id} feed type`} value={fk} onChange={(e) => {
                      const next = e.target.value as MvLoopFeedKind;
                      l(lp, {
                        feedKind: next,
                        ...(next === 'mv-source' ? { sourceId: undefined, txBoardId: undefined, section: undefined } : {}),
                        ...(next === 'transformer' ? { sourceId: undefined, mvSourceId: undefined, section: undefined } : {}),
                        ...(next === 'grid' ? { mvSourceId: undefined, txBoardId: undefined, section: undefined } : {}),
                        ...(next === 'mv-switchboard' ? { mvSourceId: undefined, txBoardId: undefined, section: lp.section ?? 'A' } : {})
                      });
                    }}>
                      <option value="grid">Utility grid</option>
                      <option value="mv-switchboard">MV switchboard</option>
                      <option value="mv-source">MV source (Solar/DG/BESS)</option>
                      <option value="transformer">Transformer</option>
                    </select>
                  </td>
                  <td>
                    {fk === 'mv-source' ? (
                      <select aria-label={`${lp.id} source`} value={lp.mvSourceId ?? ''} onChange={(e) => l(lp, { mvSourceId: e.target.value || undefined })}>
                        <option value="">—</option>
                        {mvSources.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.kind})</option>)}
                      </select>
                    ) : fk === 'transformer' ? (
                      <select aria-label={`${lp.id} source`} value={lp.txBoardId ?? ''} onChange={(e) => l(lp, { txBoardId: e.target.value || undefined })}>
                        <option value="">—</option>
                        {txBoards.map((b) => <option key={b.id} value={b.id}>{b.id} ({b.sourceKva} kVA)</option>)}
                      </select>
                    ) : (
                      <>
                        {grids.length > 0 && (
                          <select aria-label={`${lp.id} source`} value={lp.sourceId ?? ''} onChange={(e) => l(lp, { sourceId: e.target.value || undefined })}>
                            <option value="">{grids[0].name}</option>
                            {grids.slice(1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        )}
                        {fk === 'mv-switchboard' && (
                          <select aria-label={`${lp.id} section`} value={lp.section ?? 'A'} onChange={(e) => l(lp, { section: e.target.value as 'A' | 'B' })}>
                            <option value="A">Bus A</option>
                            <option value="B">Bus B</option>
                          </select>
                        )}
                      </>
                    )}
                  </td>
                  <td>{numIn(lp.kv, `${lp.id}-kv`, (v) => l(lp, { kv: v }), 45)}</td>
                  <td>{textIn(lp.cable, `${lp.id}-cable`, (v) => l(lp, { cable: v }), 110)}</td>
                  <td>{numIn(lp.ratedA, `${lp.id}-a`, (v) => l(lp, { ratedA: v }), 50)}</td>
                  <td>{sum?.substations.length ? sum.substations.join(', ') : (sum?.rmus.length ? sum.rmus.join(', ') : <span className="m">None</span>)}</td>
                  <td>{sum?.normallyOpen.length ? sum.normallyOpen.map((n) => `${n.rmu} (${n.way})`).join(', ') : '—'}</td>
                  <td>{sum ? `${shown(sum.fullLoopCurrentA)} A${sum.loadingPct !== undefined ? ` (${shown(sum.loadingPct)} %)` : ''}` : '—'}</td>
                  <td>{sum?.checks.length ? sum.checks.map((k) => <div key={k.text} className={k.status}>{k.text}</div>) : <span className="m">—</span>}</td>
                  <td><button className="chip" onClick={() => onChange(removeMvLoop(project, lp.id))} title={`Remove ${lp.name}`}>Remove</button></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        <p className="m">Assign substations or RMUs to a loop to segregate rings by utility, MV switchboard bus, solar PV, generator sync, or transformer.</p>
      </>}

      </>}

      {show('sources') && <>
      {!part && <h5>MV sources</h5>}
      {sourceDetails && (grids.length > 1 || mvSources.some((x) => x.kind === 'pv' || x.kind === 'wind' || x.kind === 'battery' || x.kind === 'generator')) && (
        <div className="pp-table">
          <table className="bi-table compact">
            <thead><tr><th>Name</th>{grids.length > 1 && <th>Grid source</th>}<th title="PV or wind with grid-forming inverters: can hold the island alone, like a battery">Grid-forming</th>{hasBattery && <th title="Battery usable energy (kWh)">kWh</th>}{hasGenset && <th title="Genset minimum load in an island (%, default 30)">Min load %</th>}</tr></thead>
            <tbody>{mvSources.map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                {grids.length > 1 && <td><select aria-label={`${s.name} grid source`} value={s.gridSourceId ?? ''} onChange={(e) => m(s, { gridSourceId: e.target.value || undefined })}><option value="">{grids[0].name}</option>{grids.slice(1).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>}
                <td>{s.kind === 'pv' || s.kind === 'wind' ? <input type="checkbox" aria-label={`${s.name} grid-forming`} checked={!!s.gridForming} onChange={(e) => m(s, { gridForming: e.target.checked || undefined })} /> : '—'}</td>
                {hasBattery && <td>{s.kind === 'battery' ? numIn(s.kwh, `${s.id}-kwh`, (v) => m(s, { kwh: v }), 60, '—', `${s.name} kWh`) : ''}</td>}
                {hasGenset && <td>{s.kind === 'generator' ? numIn(s.minLoadPct, `${s.id}-minload`, (v) => m(s, { minLoadPct: v }), 45, '30', `${s.name} min load %`) : ''}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!sourceDetails && <>
      <div className="pp-table">
        <table className="bi-table compact">
          <thead><tr><th>Name</th><th>Kind</th>{grids.length > 1 && <th>Grid source</th>}<th>Section</th><th>kVA per set</th><th>Sets</th><th title="One set is standby: excluded from N−1 firm capacity, all sets run for max fault">N+1</th><th>X″d % / × In</th><th title="PV or wind with grid-forming inverters: can hold the island alone, like a battery">Grid-forming</th><th title="Step-up transformer kVA (blank = connected directly at MV)">Step-up kVA</th><th title="Step-up transformer impedance Z %">Z %</th><th title="Step-up transformer LV voltage (kV)">LV kV</th>{hasBattery && <th title="Battery usable energy (kWh)">kWh</th>}{hasGenset && <th title="Genset minimum load in an island (%, default 30)">Min load %</th>}<th title="Out of service: excluded from capacity and fault calculations">Off</th><th></th></tr></thead>
          <tbody>{mvSources.map((s) => (
            <tr key={s.id} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, title: s.name, items: mvSourceMenu(project, s.id, onChange, onStatus ?? (() => undefined), dialogs.open) }); }}
              onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('select,input,button')) dialogs.open({ kind: 'generator', id: s.id }); }}>
              <td>{textIn(s.name, `${s.id}-name`, (v) => m(s, { name: v ?? s.id }), 110)}</td>
              <td><select value={s.kind} onChange={(e) => setKind(s, e.target.value as MvSourceKind)}>{MV_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></td>
              {grids.length > 1 && <td><select value={s.gridSourceId ?? ''} onChange={(e) => m(s, { gridSourceId: e.target.value || undefined })}><option value="">{grids[0].name}</option>{grids.slice(1).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>}
              <td><select value={s.section ?? 'A'} onChange={(e) => m(s, { section: e.target.value === 'B' ? 'B' : undefined })}><option value="A">A</option><option value="B">B</option></select></td>
              <td>{numIn(s.kva, `${s.id}-kva`, (v) => v && m(s, { kva: v }), 60)}</td>
              <td>{numIn(s.units, `${s.id}-units`, (v) => m(s, { units: v ? Math.max(1, Math.round(v)) : undefined }), 42, '1')}</td>
              <td>{s.kind === 'generator' ? <input type="checkbox" checked={!!s.nPlusOne} onChange={(e) => m(s, { nPlusOne: e.target.checked || undefined })} /> : '—'}</td>
              <td>
                {s.kind === 'generator'
                  ? <>{numIn(s.xdPct, `${s.id}-xd`, (v) => m(s, { xdPct: v }), 50, '15')} <span className="m">%</span></>
                  : s.kind === 'pv' || s.kind === 'battery'
                    ? <>{numIn(s.faultMultiple, `${s.id}-fm`, (v) => m(s, { faultMultiple: v }), 50, String(MV_INVERTER_FAULT_MULTIPLE[s.kind]))} <span className="m">× In</span></>
                    : <>{numIn(s.xdPct ? undefined : s.faultMultiple, `${s.id}-fm`, (v) => m(s, { faultMultiple: v, ...(v ? { xdPct: undefined } : {}) }), 45, String(s.kind === 'wind' ? MV_INVERTER_FAULT_MULTIPLE.wind : INVERTER_FAULT_MULTIPLE))} <span className="m">× In / </span>{numIn(s.faultMultiple ? undefined : s.xdPct, `${s.id}-xd`, (v) => m(s, { xdPct: v, ...(v ? { faultMultiple: undefined } : {}) }), 45)} <span className="m">%</span></>}
              </td>
              <td>{s.kind === 'pv' || s.kind === 'wind' ? <input type="checkbox" checked={!!s.gridForming} onChange={(e) => m(s, { gridForming: e.target.checked || undefined })} /> : '—'}</td>
              <td>{numIn(s.stepUp?.kva, `${s.id}-sukva`, (v) => setStepUp(s, 'kva', v), 55)}</td>
              <td>{numIn(s.stepUp?.zPct, `${s.id}-suz`, (v) => setStepUp(s, 'zPct', v), 45)}</td>
              <td>{numIn(s.stepUp?.lvKv, `${s.id}-sulv`, (v) => setStepUp(s, 'lvKv', v), 45)}</td>
              {hasBattery && <td>{s.kind === 'battery' ? numIn(s.kwh, `${s.id}-kwh`, (v) => m(s, { kwh: v }), 60, '—', `${s.name} kWh`) : ''}</td>}
              {hasGenset && <td>{s.kind === 'generator' ? numIn(s.minLoadPct, `${s.id}-minload`, (v) => m(s, { minLoadPct: v }), 45, '30', `${s.name} min load %`) : ''}</td>}
              <td><input type="checkbox" checked={!!s.off} onChange={(e) => m(s, { off: e.target.checked || undefined })} /></td>
              <td><button className="chip" onClick={() => onChange(removeMvSource(project, s.id))} title={`Remove ${s.name}`}>Remove</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <select className="chip" aria-label="Add MV source" value="" onChange={(e) => { const k = e.target.value as MvSourceKind; if (k) onChange(addMvSource(project, k)); }}>
        <option value="">Add MV source…</option>
        {MV_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
      </select>
      </>}
      <p className="m">Generation {shown(genKva)} kVA · firm (N−1) {shown(firmKva)} kVA{islandNote && !sourceDetails ? ` · ${islandNote}` : ''}</p>
      {mvChecks.map((gc) => (
        <div key={gc.gridId} className="pp-table">
          <table className="bi-table compact">
            <thead><tr><th>{gc.gridName} · {Math.round(gc.demandKva).toLocaleString('en-US')} kVA demand</th><th>Checks</th></tr></thead>
            <tbody>{gc.checks.map((k) => (
              <tr key={k.label}>
                <td>{k.label}</td>
                <td><div className={k.status === 'info' ? 'm' : k.status}>{k.text}</div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
      </>}

      {show('rmus') && checks.length > 0 && <>
        <div className="pp-table">
          <table className="bi-table compact">
            <thead><tr><th>RMU</th><th>Ways</th>{loops.length > 0 && <th>Loop</th>}{grids.length > 1 && <th>Fed from</th>}<th>N/O</th><th>Rated kV</th><th>A</th><th>Ik kA</th><th>s</th><th>Insulation</th><th>T-off</th>{anyRmuFuse && <><th>Fuse A</th><th>Fuse points (A : s)</th></>}{anyRmuVcb && <><th>CT ratio</th><th>Curve</th><th>I&gt; A</th><th>TMS</th><th>I&gt;&gt; A</th><th>I&gt;&gt; delay s</th><th>Ie&gt; A</th><th>Ie TMS</th></>}<th>Owner</th><th>Checks</th></tr></thead>
            <tbody>{checks.map((c) => {
              const x = rec(c.rmu);
              const canNop = (x?.config ? rmuWays(x.config).ring : 2) >= 2;
              const isFuse = x?.tOff === 'fuse' || (x?.tOff === undefined && x?.fuseA !== undefined);
              const isVcb = x?.tOff === 'vcb';
              const rl = x?.relay;
              return (
                <tr key={c.rmu}>
                  <td title={c.transformers.length ? `Feeds ${c.transformers.join(', ')}` : 'Feeds no transformer'}>{c.rmu}</td>
                  <td><select value={x?.config ?? ''} onChange={(e) => r(c.rmu, { config: e.target.value || undefined })}><option value="">—</option>{[...new Set([...RMU_CONFIGS, ...(x?.config ? [x.config] : [])])].map((o) => <option key={o} value={o}>{o}</option>)}</select></td>
                  {loops.length > 0 && <td><select aria-label={`${c.rmu} loop`} value={x?.loopId ?? ''} onChange={(e) => onChange(assignRmuLoop(project, c.rmu, e.target.value || undefined))}><option value="">—</option>{loops.map((lp) => <option key={lp.id} value={lp.id}>{lp.name}</option>)}</select></td>}
                  {grids.length > 1 && <td><select value={x?.sourceId ?? ''} onChange={(e) => r(c.rmu, { sourceId: e.target.value || undefined })}><option value="">{grids[0].name}</option>{grids.slice(1).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>}
                  <td><select aria-label={`${c.rmu} normally open`} disabled={!canNop} value={canNop ? (x?.normallyOpen ?? '') : ''} onChange={(e) => onChange(setLoopNormallyOpen(project, x?.loopId, c.rmu, (e.target.value || undefined) as Rmu['normallyOpen']))}><option value="">—</option>{RMU_NORMALLY_OPEN.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                  <td><select value={x?.ratedKv ?? ''} onChange={(e) => r(c.rmu, { ratedKv: num(e.target.value) })}><option value="">—</option>{RMU_RATED_KVS.map((v) => <option key={v} value={v}>{v}</option>)}</select></td>
                  <td>{numIn(x?.ratedA, `${c.rmu}-a`, (v) => r(c.rmu, { ratedA: v }), 50)}</td>
                  <td>{numIn(x?.ikKa, `${c.rmu}-ik`, (v) => r(c.rmu, { ikKa: v }), 45)}</td>
                  <td><select value={x?.ikDurationS ?? ''} onChange={(e) => r(c.rmu, { ikDurationS: num(e.target.value) as 1 | 3 | undefined })}><option value="">—</option>{RMU_IK_DURATIONS.map((v) => <option key={v} value={v}>{v}</option>)}</select></td>
                  <td><select value={x?.insulation ?? ''} onChange={(e) => r(c.rmu, { insulation: (e.target.value || undefined) as Rmu['insulation'] })}><option value="">—</option>{RMU_INSULATIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                  <td><select aria-label={`${c.rmu} tee-off`} value={x?.tOff ?? ''} onChange={(e) => r(c.rmu, { tOff: (e.target.value || undefined) as Rmu['tOff'] })}><option value="">—</option>{RMU_TOFFS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                  {anyRmuFuse && <>
                    <td>{isFuse ? numIn(x?.fuseA, `${c.rmu}-fuse`, (v) => r(c.rmu, { fuseA: v }), 45, '—', `${c.rmu} fuse A`) : '—'}</td>
                    <td>{x?.tOff === 'fuse' ? textIn(formatFusePoints(x?.fusePoints) || undefined, `${c.rmu}-fpts`, (v) => r(c.rmu, { fusePoints: v ? parseFusePoints(v) : undefined }), 120, undefined, '200 : 10, 500 : 0.1', `${c.rmu} fuse points`) : '—'}</td>
                  </>}
                  {anyRmuVcb && (isVcb ? <>
                    <td>{textIn(rl?.ctRatio, `${c.rmu}-ct`, (v) => rRelay(c.rmu, { ctRatio: v }), 65, undefined, '100/5', `${c.rmu} CT ratio`)}</td>
                    <td>{curveSel(rl?.curve, (v) => rRelay(c.rmu, { curve: v }), `${c.rmu} curve`)}</td>
                    <td>{numIn(rl?.pickupA, `${c.rmu}-ip`, (v) => rRelay(c.rmu, { pickupA: v }), 50, '—', `${c.rmu} I> A`)}</td>
                    <td>{numIn(rl?.tms, `${c.rmu}-tms`, (v) => rRelay(c.rmu, { tms: v }), 45, '—', `${c.rmu} TMS`, rl?.curve === 'DT')}</td>
                    <td>{numIn(rl?.highSetA, `${c.rmu}-ihs`, (v) => rRelay(c.rmu, { highSetA: v }), 55, '—', `${c.rmu} I>> A`)}</td>
                    <td>{numIn(rl?.highSetDelayS, `${c.rmu}-ihsd`, (v) => rRelay(c.rmu, { highSetDelayS: v }), 45, '0.05', `${c.rmu} I>> delay s`, true)}</td>
                    <td>{numIn(rl?.earthPickupA, `${c.rmu}-ie`, (v) => rRelay(c.rmu, { earthPickupA: v }), 50, '—', `${c.rmu} Ie> A`)}</td>
                    <td>{numIn(rl?.earthTms, `${c.rmu}-ietms`, (v) => rRelay(c.rmu, { earthTms: v }), 45, '—', `${c.rmu} Ie TMS`, (rl?.earthCurve ?? rl?.curve) === 'DT')}</td>
                  </> : <><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td><td>—</td></>)}
                  <td><select value={x?.owner ?? ''} onChange={(e) => r(c.rmu, { owner: (e.target.value || undefined) as Rmu['owner'] })}><option value="">—</option>{RMU_OWNERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td>
                  <td>{c.checks.length ? c.checks.map((k) => <div key={k.label} className={k.status}>{k.text}</div>) : <span className="m">Enter ways and ratings to check</span>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        <p className="m">RMUs come from the RMU column above. Short-time ratings are compared at the supply's fault duration (same I²t).</p>
        {gradingChains.filter((ch) => ch.checks.length > 0).map((ch) => (
          <div key={`${ch.rmu.name}-${ch.board.id}`} className="pp-table">
            <table className="bi-table compact">
              <thead><tr><th>{ch.rmu.name} → {ch.board.id}</th><th>Checks</th></tr></thead>
              <tbody>{ch.checks.map((k) => (
                <tr key={k.label}>
                  <td>{k.label}</td>
                  <td><div className={k.status === 'info' ? 'm' : k.status}>{k.text}</div></td>
                </tr>
              ))}</tbody>
            </table>
            {(() => {
              const chart = mvGradingChart(project, ch);
              return chart.curves.length > 0 && <div className="pfcc-svg" dangerouslySetInnerHTML={{ __html: sanitizeSvg(gradingChartSvg(chart)) }} />;
            })()}
            {mvChainHasRelay(ch) && <button className="chip" onClick={() => void suggest(ch)}>Suggest settings…</button>}
          </div>
        ))}
      </>}
      {menu && <MvMenu x={menu.x} y={menu.y} title={menu.title} items={menu.items} onClose={() => setMenu(undefined)} />}
      {dialogs.node}
    </section>
  );
}
