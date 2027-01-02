import { runningKw } from '../../calc/circuitDuty';
import { ChevronDown, ChevronRight, Link2 } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import type { Project, StudySettings } from '../../types';
import { isEssential, settingsOf } from '../../calc/sizing';
import { boardsInSupplyOrder, loadTypeOf } from '../../calc/summary';
import { MOTOR_START_DIP_LIMIT_PCT, starterInfo, starterOf } from '../../calc/motor';
import { applyTransformer, defaultTxBoards, keepTxGenSettings, sizeGeneratorByBoards, sizeTransformers, txGenLink, txGenPlanOf, txGenSizeList, type TxGenLinkRow, type TxGenPlan, type TxRow } from '../../calc/txGen';
import { transformerLoad } from '../../calc/spacePlan';
import { txSizeChoices } from '../../calc/sizeLists';
import { subtree } from '../../calc/pfc';
import { buildSection, buildStudyReportHtml, scopeOf, setupOf } from '../../docs/studyReport';
import { buildStudyWorkbook } from '../../docs/studyWorkbook';
import { workbookBytes } from '../../docs/formWorkbook';
import { safeFileName, saveBinary, savePdf } from '../../util/files';
import { generatorBoards, setGenerator } from '../../model/generatorSets';
import { NumberSetting, Page } from '../ui';
import { SourcesTable } from './SourcesTable';
import { CouplerPositionsTable } from './CouplerPositionsTable';
import { ExistingChecksCard } from './ExistingChecks';
import { GeneratorConceptTable, SupplyConceptTable } from '../docs/SupplyConcept';
import { txt } from '../../util/format';


/** Transformer per main board and the standby generator from whole boards:
 * no circuit lists unless you ask for them. */
const LINK_LABEL: Record<TxGenLinkRow['key'], string> = { growth: 'Future growth / spare', loading: 'Max transformer loading', sizes: 'Transformer sizes', generator: 'Generator margin / max loading' };

export function TransformerGeneratorStudy({ project, onChange, onStatus, onOpen }: { project: Project; onChange: (p: Project) => void; onStatus?: (m: string) => void; onOpen?: (view: 'load-assessment' | 'space-planning' | 'panels', emergencyKva?: number) => void }) {
  const s = settingsOf(project);
  const setS = (k: keyof StudySettings, v: number) => onChange({ ...project, studySettings: { ...project.studySettings, [k]: v } });
  const plan = useMemo(() => txGenPlanOf(project), [project]);
  const setPlan = (patch: Partial<TxGenPlan>) => onChange({ ...project, txGen: { ...project.txGen, ...patch } });
  const tx = useMemo(() => sizeTransformers(project, plan), [project, plan]);
  const gen = useMemo(() => sizeGeneratorByBoards(project, plan), [project, plan]);
  const boards = useMemo(() => boardsInSupplyOrder(project), [project]);
  const mains = boards.filter((b) => !b.upstreamId);
  const link = useMemo(() => txGenLink(project), [project]);
  const spacePlan = project.spacePlan?.transformers.length ? project.spacePlan : undefined;
  const cols = spacePlan ? 1 : 0;
  const [open, setOpen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const depth = (id: string) => { let d = 0, b = project.boards.find((x) => x.id === id); while (b?.upstreamId && d < 20) { d++; b = project.boards.find((x) => x.id === b!.upstreamId); } return d; };
  const sets = generatorBoards(project);

  const txDefault = defaultTxBoards(project).map((b) => b.id);
  const txTicked = (id: string) => (plan.txBoards.length ? plan.txBoards : txDefault).includes(id);
  const tickTx = (id: string, on: boolean) => {
    const cur = plan.txBoards.length ? plan.txBoards : txDefault;
    const next = on ? [...cur, id] : cur.filter((x) => x !== id);
    setPlan({ txBoards: next.length === txDefault.length && txDefault.every((x) => next.includes(x)) ? [] : next });
  };
  const setGenBoard = (id: string, pct: number | undefined) => {
    const g = { ...plan.genBoards };
    if (pct === undefined) delete g[id]; else g[id] = pct;
    setPlan({ genBoards: g });
  };

  function apply(r: TxRow) {
    onChange(applyTransformer(project, r));
    onStatus?.(`${r.board.id}: transformer set to ${r.recommendedKva} kVA, ${r.checks!.impedancePct} % — run the calculations (F5) for the new fault levels`);
  }
  function applyGen() {
    if (sets.length !== 1 || !gen.recommendedKva) return;
    const b = sets[0];
    onChange(setGenerator(project, b.id, { kva: gen.recommendedKva }));
    onStatus?.(`${b.id}: standby generator set to ${gen.recommendedKva} kVA`);
  }

  async function exportSheet(kind: 'pdf' | 'xlsx') {
    setBusy(true);
    try {
      const scope = scopeOf(project, { boards: plan.txBoards, downstream: true });
      const section = buildSection('sizing', { project, results: [], earthing: [], selectivity: [] }, scope);
      const setup = setupOf(project);
      const meta = { title: section.title, docNo: setup.docNo, preparedBy: setup.preparedBy, checkedBy: setup.checkedBy };
      const name = safeFileName(`${project.name} - Transformer and generator sizing`);
      const m = kind === 'pdf'
        ? await savePdf(`${name}.pdf`, buildStudyReportHtml(project, scope, [section], meta), { cssPages: true }, { output: 'txGenReport', project })
        : await saveBinary(`${name}.xlsx`, await workbookBytes(buildStudyWorkbook(project, scope, [section], meta)), 'Excel workbook', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', { output: 'txGenReport', project });
      if (m) onStatus?.(m);
    } finally {
      setBusy(false);
    }
  }

  const candidates = project.feeders.filter((f) => !f.feedsBoardId && !f.generation && !f.kvar);
  const counted = gen.picks.filter((x) => !x.within && x.pct > 0);
  // Boards below a board on the generator are in it already.
  const inside = new Map<string, string>();
  for (const x of counted) for (const id of subtree(project, x.board.id)) if (id !== x.board.id && !inside.has(id)) inside.set(id, x.board.id);

  return (
    <Page
      title="Transformer and generator sizing"
      intro="Sized at board level: a transformer for each main board, and the generator from the boards it supplies. The circuits below them are summed, not listed."
      actions={<>
        <button className="chip" disabled={busy} onClick={() => exportSheet('pdf')}>PDF sheet</button>
        <button className="chip" disabled={busy} onClick={() => exportSheet('xlsx')}>Excel</button>
      </>}
    >
      {link && (
        <section className="card la-link">
          <div className="la-link-head">
            <b>Load assessment and space plan</b><Link2 size={14} aria-hidden /><b>this study</b>
            {link.notice ? <span className="chip-lite warn">The settings differ</span> : !link.differs ? <span className="chip-lite ok">Same settings</span> : <span className="chip-lite">Your own settings are kept</span>}
          </div>
          <table className="bi-table la-table">
            <thead><tr><th>Setting</th><th>Load assessment</th><th>Space plan</th><th>This study (project design settings)</th><th /></tr></thead>
            <tbody>
              {link.rows.map((r) => (
                <tr key={r.key}><td>{LINK_LABEL[r.key]}</td><td>{r.assessment}</td><td>{r.plan}</td><td><b>{r.study}</b></td><td>{r.differs ? <span className="chip-lite warn">differs</span> : <span className="chip-lite ok">same</span>}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="bi-actions">
            {link.notice && <button className="chip" onClick={() => { onChange(keepTxGenSettings(project)); onStatus?.('Your settings are kept — the notice returns when the load assessment or the space plan changes'); }}>Keep my settings</button>}
            {onOpen && <button className="chip" onClick={() => onOpen('load-assessment')}>Open load assessment</button>}
            {onOpen && <button className="chip" onClick={() => onOpen('space-planning')}>Open space plan</button>}
            <span className="m">Shown for information: the concept figures and the design figures may differ on purpose. Nothing is changed for you.</span>
          </div>
        </section>
      )}
      <ExistingChecksCard project={project} />
      <SupplyConceptTable project={project} withStudy heading={<h3 className="section-title flush">Transformers: concept to design <span className="m">— the load assessment, the space plan, the network and this study side by side</span></h3>} />
      <section className="card txg-card">
        <div className="txg-head">
          <h4>Transformers</h4>
          <div className="settings">
            <NumberSetting label="Future growth" value={s.futureGrowthPct} suffix="%" onChange={(v) => setS('futureGrowthPct', v)} />
            <NumberSetting label="Max loading" value={s.transformerMaxLoadingPct} min={10} max={100} suffix="%" onChange={(v) => setS('transformerMaxLoadingPct', v)} />
            <label className="txg-sel">Sizes
              <select value={txGenSizeList(plan)} onChange={(e) => setPlan({ sizeList: e.target.value as TxGenPlan['sizeList'] })}>
                {txSizeChoices(txGenSizeList(plan)).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </label>
            <label className="row"><input type="checkbox" checked={plan.includePfc} onChange={(e) => setPlan({ includePfc: e.target.checked })} /> After PF correction</label>
            {(project.ties ?? []).length > 0 && <NumberSetting label="Outage loading" value={plan.emergencyLoadingPct} min={80} max={150} suffix="%" onChange={(v) => setPlan({ emergencyLoadingPct: v })} />}
          </div>
        </div>
        {mains.length > 1 && (
          <div className="txg-pick">
            <span className="m">Size:</span>
            {mains.map((b) => (
              <label key={b.id} className="row"><input type="checkbox" checked={txTicked(b.id)} onChange={(e) => tickTx(b.id, e.target.checked)} /> {b.id}</label>
            ))}
          </div>
        )}
        <table className="txg-table">
          <thead>
            <tr><th>Main board</th><th>Demand</th><th>Design</th><th>Recommended</th>{spacePlan && <th>In the plan</th>}<th>Installed</th><th>FLC · main breaker</th><th>LV fault · lowest Icu</th><th>Regulation</th><th>Busbar</th><th>Duty / standby</th><th /></tr>
          </thead>
          <tbody>
            {tx.map((r) => {
              const c = r.checks;
              const isOpen = open.includes(r.board.id);
              const same = r.installedKva === r.recommendedKva && (!c || r.board.sourceImpedancePct === c.impedancePct);
              return (
                <Fragment key={r.board.id}>
                  <tr>
                    <td>
                      <button className="linkish txg-toggle" onClick={() => setOpen(isOpen ? open.filter((x) => x !== r.board.id) : [...open, r.board.id])} title="What the demand is made of" aria-label="What the demand is made of" aria-expanded={isOpen}>{isOpen ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}</button>
                      <b>{r.board.id}</b>
                    </td>
                    <td>{txt.power(r.demandKva)} kVA<div className="m">PF {r.pf.toFixed(2)}{r.pfcKvar ? ` · −${txt.plain(r.pfcKvar, 1)} kvar PFC` : ''}</div></td>
                    <td>{txt.power(r.designKva)} kVA</td>
                    <td><b>{r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : r.n1 ? '2 × ' : ''}${r.recommendedKva} kVA` : '—'}</b>{r.split > 1 && <div className="warn">Above the largest size — split into {r.split} boards</div>}</td>
                    {spacePlan && <td>{(() => { const t = r.board.generated?.startsWith('sp:tx:') ? spacePlan.transformers.find((x) => x.id === r.board.generated!.slice(6)) : undefined; return t ? `${t.kva.toLocaleString('en-US')} kVA · ${Math.round(transformerLoad(spacePlan, t).loadingPct)} %` : '—'; })()}</td>}
                    <td className={r.adequate === false ? 'bad' : ''}>{r.installedKva ? <>{r.installedKva} kVA<div className="m">{txt.loading(r.loadingPct!)} % loaded{r.adequate === false ? ' — too small' : ''}</div></> : 'Not set'}</td>
                    <td>{c ? <>{txt.current(c.flcA)} A<div className="m">{c.acbA ? `${c.acbA >= 800 ? 'ACB' : 'MCCB'} ${c.acbA} A` : 'No listed breaker fits'}</div></> : '—'}</td>
                    <td className={c?.icuOk === false ? 'bad' : ''}>{c ? <>{txt.fault(c.faultKa)} kA<div className="m">{c.impedancePct} % · lowest Icu {c.minIcuKa ?? '—'} kA</div></> : '—'}</td>
                    <td>{c ? `${txt.pct(c.regulationPct)} %` : '—'}</td>
                    <td className={c?.busbarOk === false ? 'bad' : ''}>{c?.busbarA ? `${c.busbarA} A` : '—'}</td>
                    <td><input type="checkbox" title="Two transformers, each for the whole load" checked={r.n1} onChange={(e) => setPlan({ n1: e.target.checked ? [...plan.n1, r.board.id] : plan.n1.filter((x) => x !== r.board.id) })} /></td>
                    <td>{r.recommendedKva && r.split === 1 && (same ? <span className="ok">On the SLD</span> : <button className="chip" onClick={() => apply(r)} title="Set this transformer (kVA, typical impedance) on the SLD">Apply to SLD</button>)}</td>
                  </tr>
                  {r.outage && (
                    <tr className="sub"><td /><td colSpan={10 + cols} className={r.outage.ok ? 'm' : 'warn'}>
                      Bus coupler: with the {r.outage.with} transformer out, this one carries {txt.power(r.outage.kva)} kVA{r.outage.pctOfRecommended !== undefined ? ` = ${txt.loading(r.outage.pctOfRecommended)} % of ${r.recommendedKva} kVA` : ''}{r.outage.ok ? ' — OK' : ` — above ${plan.emergencyLoadingPct} %; shed load on outage or go a size up`}
                    </td></tr>
                  )}
                  {r.standby && (
                    <tr className="sub"><td /><td colSpan={10 + cols} className={r.standby.ok ? 'm' : 'warn'}>
                      Standby transformer: with this transformer out, {r.standby.id} carries {txt.power(r.standby.demandKva)} kVA = {txt.loading(r.standby.pct)} % of {r.standby.kva} kVA{r.standby.ok ? ' — OK' : ' — above its rating; shed load on outage or go a size up'}
                    </td></tr>
                  )}
                  {r.fire && (
                    <tr className="sub"><td /><td colSpan={10 + cols} className={r.fire.ok ? 'm' : 'warn'}>
                      In a fire: {txt.power(r.fire.fireKw)} kW of fire loads on top of the normal demand, {txt.power(r.fire.kva)} kVA{r.fire.pct !== undefined ? ` = ${txt.loading(r.fire.pct)} % of ${r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : ''}${r.recommendedKva}` : r.installedKva} kVA` : ''}{r.fire.ok ? ' — OK' : ' — above the rating; shed other load in a fire or go a size up'}
                    </td></tr>
                  )}
                  {isOpen && r.breakdown.map((x) => (
                    <tr key={x.id} className="sub"><td style={{ paddingLeft: 30 }}>{x.id === r.board.id ? <span className="m">{x.label}</span> : <>{x.id} <span className="m">{x.label}</span></>}</td><td>{txt.power(x.kva)} kVA</td><td colSpan={9 + cols} /></tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {tx.some((r) => r.checks?.icuOk === false) && <p className="bad">A breaker on the MDB is rated below the LV fault level — raise its breaking capacity.</p>}
      </section>

      <GeneratorConceptTable project={project} heading={<h3 className="section-title flush">Generator: concept to design <span className="m">— the load assessment, this study and the network side by side</span></h3>} />
      <section className="card txg-card">
        <div className="txg-head">
          <h4>Standby generator</h4>
          <div className="settings">
            <NumberSetting label="Max loading" value={s.generatorMaxLoadingPct} min={10} max={100} suffix="%" onChange={(v) => setS('generatorMaxLoadingPct', v)} />
          </div>
        </div>
        <div className="txg-gen">
          <div>
            <b>Boards on the generator</b>
            <p className="m">Tick whole boards; set a share for a board that’s only partly essential. EMDBs and boards with an ATS are on it already. Circuits marked essential (fire pumps) are added.</p>
            <div className="txg-boards">
              {boards.map((b) => {
                const pick = gen.picks.find((x) => x.board.id === b.id);
                const on = !!pick && pick.pct > 0;
                const within = inside.get(b.id);
                return (
                  <div key={b.id} className="txg-board" style={{ paddingLeft: depth(b.id) * 14 }}>
                    <label className="row">
                      <input type="checkbox" checked={on || !!within} disabled={!!within}
                        onChange={(e) => setGenBoard(b.id, e.target.checked ? 100 : pick?.auto ? 0 : undefined)} />
                      {b.id} <span className="m">{b.kind}</span>
                    </label>
                    {pick?.auto && on && <span className="tag">{pick.auto === 'emdb' ? 'EMDB' : 'ATS'}</span>}
                    {on && !within && (
                      <span className="txg-pct"><input inputMode="numeric" value={pick!.pct} onChange={(e) => { const v = Math.round(+e.target.value); if (v >= 0 && v <= 100) setGenBoard(b.id, v); }} /> %
                        <span className="m"> {txt.power(pick!.kw)} kW</span></span>
                    )}
                    {within && <span className="m">in {within}</span>}
                  </div>
                );
              })}
            </div>
            {gen.circuits.length > 0 && (
              <p className="m">Also on it: {gen.circuits.map((f) => `${f.id} (${f.name}, ${txt.power(runningKw(f))} kW)`).join(', ')}</p>
            )}
          </div>
          <dl className="kv">
            <dt>Running demand</dt><dd>{txt.power(gen.demandKw)} kW · {txt.power(gen.demandKva)} kVA</dd>
            <dt>For the running load</dt>
            <dd className={gen.governing === 'kW' ? 'warn' : ''}>
              kVA: {txt.power(gen.demandKva)} ÷ {(s.generatorMaxLoadingPct / 100).toFixed(2)} = {txt.power(gen.demandKva / (s.generatorMaxLoadingPct / 100))} kVA · kW: {txt.power(gen.demandKw)} ÷ (0.8 × {(s.generatorMaxLoadingPct / 100).toFixed(2)}) = {txt.power(gen.demandKw / (0.8 * s.generatorMaxLoadingPct / 100))} kVA
              <div className="m">{gen.governing === 'kW' ? 'The kW sets the size — the set’s rated kW (0.8 × kVA) must carry the running kW' : gen.governing === 'kVA' ? 'The kVA sets the size' : 'The motor start sets the size'}</div>
            </dd>
            {gen.motor && (
              <>
                <dt>Largest motor, started last</dt>
                <dd>{gen.motor.feeder.id} ({starterInfo(starterOf(gen.motor.feeder)).label.toLowerCase()}): {txt.power(gen.motor.startingKva)} kVA starting on top of {txt.power(gen.motor.baseKva)} kVA running</dd>
                <dt>For the motor start</dt>
                <dd className={gen.startDesignKva > gen.runningDesignKva ? 'warn' : ''}>{txt.power(gen.startDesignKva)} kVA so the dip stays ≤ {MOTOR_START_DIP_LIMIT_PCT} %{gen.startDesignKva > gen.runningDesignKva ? ' — this sets the size' : ''}</dd>
              </>
            )}
            <dt>Recommended</dt>
            <dd className={gen.noFit ? 'bad' : ''}><b>{gen.recommendedKva ? `${gen.recommendedKva} kVA / ${txt.plain(gen.recommendedKw!)} kW (rated at 0.8 PF)` : gen.noFit ? `No standard set fits — ${txt.power(Math.max(gen.runningDesignKva, gen.startDesignKva))} kVA needed (${gen.governing}); use sets in parallel or split the essential load` : 'Tick the boards on the generator'}</b>
              {gen.motor?.dipPct !== undefined && <div className="m">dip ≈ {txt.pct(gen.motor.dipPct)} % when {gen.motor.feeder.id} starts</div>}
            </dd>
            {gen.softStartKva && <><dt>With a soft starter</dt><dd className="ok">{gen.softStartKva} kVA would do — soft starter / star-delta on {gen.motor!.feeder.id} (still meets the running kVA and kW)</dd></>}
            {gen.flcA && <><dt>Full-load current · ATS</dt><dd>{txt.current(gen.flcA)} A · {gen.atsA} A ATS / breaker</dd></>}
            <dt>Installed</dt>
            <dd className={gen.installedOk === false ? 'bad' : ''}>
              {gen.installedKva ? `${gen.installedKva} kVA / ${txt.plain(gen.installedKva * 0.8)} kW${gen.installedOk === false ? ' — too small' : ''}` : 'None on the SLD'}
              {!gen.installedKva && gen.recommendedKva && onOpen && <button className="chip" style={{ marginLeft: 8 }} onClick={() => onOpen('panels', gen.recommendedKva)}>Add emergency boards with a {gen.recommendedKva} kVA set…</button>}
              {sets.length === 1 && gen.recommendedKva && gen.installedKva !== gen.recommendedKva && <button className="chip" style={{ marginLeft: 8 }} onClick={applyGen}>Set {gen.recommendedKva} kVA on {sets[0].id}</button>}
            </dd>
          </dl>
        </div>
        <details className="txg-adv">
          <summary>Advanced: pick individual circuits ({candidates.filter(isEssential).length} marked essential)</summary>
          <table>
            <thead><tr><th>Essential</th><th>Circuit</th><th>Board</th><th>Type</th><th>Demand (kW)</th><th>PF</th></tr></thead>
            <tbody>
              {candidates.map((f) => (
                <tr key={f.id} onClick={() => onChange({ ...project, feeders: project.feeders.map((x) => (x.id === f.id ? { ...x, essential: !isEssential(f) } : x)) })}>
                  <td><input type="checkbox" checked={isEssential(f)} readOnly aria-label={`${f.id} essential`} /></td>
                  <td>{f.id}</td><td>{f.boardId}</td><td>{loadTypeOf(f)}</td>
                  <td>{txt.power(runningKw(f))}</td><td>{f.powerFactor.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        {counted.length === 0 && gen.circuits.length === 0 && <p className="m">No boards or circuits on the generator yet.</p>}
      </section>
      <SourcesTable project={project} onChange={onChange} onStatus={onStatus} />
      <CouplerPositionsTable project={project} />
    </Page>
  );
}
