import { proposalOutstanding } from '../../model/proposalStatus';
import { ProjectFolderCard } from '../ProjectFolder';
import { useMemo, useState } from 'react';
import { ArrowRight, ChartColumn, FileText, Folder, ListChecks, Pencil } from 'lucide-react';
import type { Project } from '../../types';
import type { CalcRun, StudyKey } from '../../calc/runs';
import { buildDashboard, lengthText, sizesText, type DashBar, type TodoItem } from '../../calc/dashboard';
import { buildDashboardHtml } from '../../docs/dashboardPdf';
import { safeFileName, savePdf } from '../../util/files';
import { splitTodo, stageChecklist } from '../../calc/projectReadiness';
import { nextStep } from '../../calc/nextStep';
import { ifcIssued, nextStage as nextDesignStage, prevStage as prevDesignStage, splitByStage, STAGE_INFO, stageOf, tenderRoute } from '../../model/designStage';
import { currentBrief, deliverableProgress, PARTY_LABEL, ROLE_LABEL, SCOPE_ITEMS, viewInScope } from '../../model/brief';

import { viewName, type MainView } from '../../views';
import { isOverdue, submissionCounts, submissionsOf, timeText } from '../../model/submissions';
import { fmtDate, fmtDateTime, fmtTime, txt } from '../../util/format';

const f0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 });
const f1 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });

function Tile({ label, value, sub, onClick, title }: { label: string; value: string; sub?: React.ReactNode; onClick?: () => void; title?: string }) {
  return (
    <button className={`dash-tile${onClick ? ' link' : ''}`} onClick={onClick} disabled={!onClick} title={title}>
      <span className="dash-label">{label}</span>
      <span className="dash-value">{value}</span>
      {sub && <span className="dash-sub">{sub}</span>}
    </button>
  );
}

/** Horizontal bars, one series: sorted, values labelled at the bar end. */
function Bars({ bars, unit = 'kW', empty }: { bars: DashBar[]; unit?: string; empty: string }) {
  if (!bars.length) return <p className="m">{empty}</p>;
  const max = Math.max(...bars.map((b) => b.kw));
  return (
    <div className="dash-bars" role="table">
      {bars.slice(0, 12).map((b) => (
        <div key={b.label} className="dash-bar" role="row" title={`${b.label}: ${f1(b.kw)} ${unit} (${f0(b.pct)} %)`}>
          <span className="dash-bar-label" role="cell">{b.label}</span>
          <span className="dash-bar-track" role="cell"><span className="dash-bar-fill" style={{ width: `${Math.max(1, (b.kw / max) * 100)}%` }} /></span>
          <span className="dash-bar-val" role="cell">{f0(b.kw)} <span className="m">{unit} · {f0(b.pct)} %</span></span>
        </div>
      ))}
      {bars.length > 12 && <p className="m">+ {bars.length - 12} more</p>}
    </div>
  );
}

const OPEN_KEY = 'lvds.overviewOpen';
const openRows = (): string[] => { try { const x = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };

/** The sections behind the buttons under Project, and their icons. */
const SECTIONS = [['scope', 'Scope and deliverables', ListChecks], ['folder', 'Project folder', Folder], ['more', 'More figures', ChartColumn]] as const;

/** Findings, one row each: how serious, what, on which page, and the way there. */
function TodoRows({ items, onGo, children }: { items: TodoItem[]; onGo: (go: NonNullable<TodoItem['go']>) => void; children?: React.ReactNode }) {
  return (
    <ul className="dash-todo ov-todo">
      {items.map((t, k) => (
        <li key={k}>
          <span className={`dash-todo-mark ${t.status}`}>{t.status === 'bad' ? '✕ Fix' : '⚠ Check'}</span>
          <span className="ov-todo-text">{t.text}</span>
          {t.go && <span className="m">{viewName(t.go.view)}</span>}
          {t.go && <button className="linkish" onClick={() => onGo(t.go!)} aria-label={`Open: ${t.text}`}>Open</button>}
        </li>
      ))}
      {children}
    </ul>
  );
}

/** Ways to start a project that has no loads yet. */
const STARTS: { title: string; text: string; go: MainView; link: string }[] = [
  { title: 'Start from the area', text: 'Building type and floor area give the maximum demand, transformers and generator.', go: 'load-assessment', link: 'Load assessment' },
  { title: 'Start from the boards', text: 'You already know the boards: create them by count and draw the SLD.', go: 'panels', link: 'Build hierarchy' },
  { title: 'Start from a drawing', text: 'Open the architect’s DWG or DXF and mark the rooms.', go: 'cad', link: 'Design CAD' }
];

/** The project at a glance: the next step, the design stage, headline numbers, load breakdowns, transformer
 * loading and a to-do list; exports as a one-page PDF. */
export default function ProjectDashboard({ project, run, stale, saved = false, onOpen, onEditBrief, onChangeProject, onGo, onRun, onStatus, onIssueStage, onStepBack }: {
  project: Project;
  /** Back to the previous stage (a gate issued by mistake). */
  onStepBack?: () => void;
  /** The stage gate: issue this stage's package and move on. */
  onIssueStage?: () => void;
  saved?: boolean;
  onOpen?: (v: MainView | 'settings') => void;
  /** Open the scope / parties / deliverables editor. */
  onEditBrief?: () => void;
  /** Change the project (ticking a deliverable). */
  onChangeProject?: (p: Project) => void;
  run?: CalcRun;
  stale: StudyKey[];
  onGo: (go: NonNullable<TodoItem['go']>) => void;
  onRun: () => void;
  onStatus: (m: string) => void;
}) {
  const d = useMemo(() => buildDashboard(project, run, stale), [project, run, stale]);
  const [busy, setBusy] = useState(false);
  const i = d.info;
  const fails = d.studies.reduce((a, s) => a + s.fail, 0);
  const checks = d.studies.reduce((a, s) => a + s.check, 0);
  const passes = d.studies.reduce((a, s) => a + s.pass, 0);
  const cards = stageChecklist(project, d, run, stale, saved);
  const { counted: inScope, outside: todoOutside } = splitTodo(project, d.todo);
  const { counted: todoCounted, later: todoLater } = splitByStage(project, inScope);
  const brief = currentBrief(project);
  const progress = deliverableProgress(brief);
  const step = nextStep(project, cards, todoCounted, run, d.stale);
  const act = step && (step.act.kind === 'run' ? onRun : step.act.kind === 'issue' ? onIssueStage : () => { if (step.act.kind === 'open') onGo(step.act.go); });
  const noLoads = !project.feeders.length;
  const [shown, setShown] = useState<string>(); // the stage whose checklist is shown, when not the current one
  const card = cards.find((c) => c.stage === shown) ?? cards.find((c) => c.state === 'current') ?? cards[cards.length - 1];
  const [opened, setOpened] = useState(openRows); // sections opened stay open the next time, on this computer
  const toggle = (id: string) => {
    const now = opened.includes(id) ? opened.filter((x) => x !== id) : [...opened, id];
    setOpened(now);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(now)); } catch { /* not remembered */ }
  };
  const sections = SECTIONS.filter(([id]) => id !== 'more' || !noLoads);
  const tender = tenderRoute(project) === 'before-ifc' ? 'tender before IFC' : 'package used for tender';
  const toTodo = () => document.getElementById('dash-todo')?.scrollIntoView({ behavior: 'smooth' });
  const toFix = todoCounted.filter((t) => t.status === 'bad').length;

  async function exportPdf() {
    setBusy(true);
    try {
      const m = await savePdf(`${safeFileName(project.name)} - project summary.pdf`, buildDashboardHtml(project, d), { pageSize: 'A4', landscape: true, cssPages: true }, { output: 'projectSummary' });
      if (m) onStatus(m);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="launch ov">
      <section className="launch-pan ov-stage" aria-label="Design stage">
        <header><h2>Design stage</h2></header>
        <ol className="ov-steps">{cards.map((c, k) => (
          <li key={c.stage} className={c === card ? 'on' : undefined}>
            <button type="button" className={`ov-step ${c.state}`} aria-pressed={c === card} onClick={() => setShown(c.state === 'current' ? undefined : c.stage)} title={`${c.does}. Show its checklist`}>
              <i aria-hidden>{c.state === 'done' ? '✓' : k + 1}</i>
              <span>
                <b>{c.label}</b>
                <span className="m">{c.state === 'done' ? (c.gate ? `Issued as Rev ${c.gate.revisionId}` : 'Done') : c.state === 'current' ? `Current: ${c.checks.filter((x) => x.done).length} of ${c.checks.length} done` : 'Next'}{c.stage === 'ifc' ? ` · ${tender}` : ''}</span>
              </span>
            </button>
            {c === card && <div className="ov-current">
              {c.state !== 'current' && <p className="m">{c.does}.{c.gate ? ` Issued ${fmtDate(c.gate.date)}${c.gate.by ? ` · ${c.gate.by}` : ''}.` : ''}{c.state === 'next' ? ' Its checks are not counted yet.' : ''}</p>}
              <ul className="dash-stage-checks">{c.checks.map((x) => { const ok = c.state === 'done' || (c.state === 'current' && x.done); return (
                <li key={x.label} className={ok ? 'ok' : 'm'}><span>{ok ? '✓' : '○'}</span>
                  {onOpen ? <button className="linkish" onClick={() => x.go === 'dashboard' ? toTodo() : onOpen(x.go)}>{x.label}</button> : x.label}</li>
              ); })}</ul>
            </div>}
          </li>
        ))}</ol>
        <footer>
          {onIssueStage && !(stageOf(project) === 'ifc' && ifcIssued(project)) && (
            <button className="linkish" onClick={onIssueStage} title="Records a revision, makes it the baseline and moves to the next stage">
              {stageOf(project) === 'ifc' ? 'Issue IFC' : `Issue ${STAGE_INFO[stageOf(project)].label.toLowerCase()} → ${STAGE_INFO[nextDesignStage(project)!].label}`}
            </button>
          )}
          {onStepBack && (prevDesignStage(project) || ifcIssued(project)) && (
            <button className="linkish" onClick={onStepBack} title="Undo a stage issued by mistake: the revision stays in the history; only the stage goes back">
              {stageOf(project) === 'ifc' && ifcIssued(project) ? 'Reopen IFC' : `Back to ${STAGE_INFO[prevDesignStage(project)!].label.toLowerCase()}`}
            </button>
          )}
        </footer>
      </section>

      <section className="launch-mid" aria-label="Project">
        <div className="ov-title">
          <h1>{i.name}</h1>
          <div className="dash-meta m">
            <span className="dash-status">{i.status}</span>{i.revision && <span>{i.revision}</span>}
            {[['Plot', i.plot], ['Owner', i.owner], ['Consultant', i.consultant], ['Area', i.area], ['Engineer', i.engineer],
              ['Last saved', i.updatedAt ? `${fmtDateTime(i.updatedAt)}${i.updatedBy ? ` · ${i.updatedBy}` : ''}` : undefined]]
              .filter(([, v]) => v).map(([k, v]) => <span key={k}>{k}: {v}</span>)}
          </div>
        </div>
        {step && (
          <button className="launch-continue ov-next" onClick={act} disabled={!act} title={step.button}>
            <ArrowRight size={22} aria-hidden /><span><b>{step.title}</b><small>{step.why}</small></span>
          </button>
        )}

        {noLoads && !project.purpose && (
          <div className="ov-start">{STARTS.filter((x) => viewInScope(project, x.go)).map((x) => (
            <section key={x.go} className="card">
              <h4>{x.title}</h4>
              <p className="m">{x.text}</p>
              <button className="linkish" onClick={() => onGo({ view: x.go })}>{x.link}</button>
            </section>
          ))}</div>
        )}

        {!noLoads && <div className="dash-tiles key">
          <Tile label="Maximum demand" value={`${f0(d.demandKw)} kW`} sub={<>{f0(d.demandKva)} kVA · PF {d.pf.toFixed(2)}</>} />
          <Tile label="Total area" value={d.area ? `${f0(d.area.gfaM2)} m²` : '—'}
            sub={d.area ? <>{d.density ? `${f1(d.density.demand)} W/m² demand` : d.area.source === 'building' ? 'GFA' : d.area.source === 'forms' ? 'built-up area (forms)' : 'space plan areas'}{d.area.source === 'building' ? ` · ${d.area.floors} floors${d.area.buildings > 1 ? ` · ${d.area.buildings} buildings` : ''}` : ''}</> : 'Add it in Building information'}
            onClick={() => onGo({ view: 'building' })} />
          <Tile label="Transformers" value={d.transformers.length ? sizesText(d.transformers.map((t) => t.kva)) : 'None'}
            sub={d.transformers.length ? <>{txt.loading((d.demandKva / Math.max(1, d.transformerKva)) * 100)} % loaded · {d.substations} substation{d.substations > 1 ? 's' : ''}</> : 'Set on the main board'} onClick={() => onGo({ view: 'sizing' })} />
          <Tile label="Generators" value={d.generators.length ? sizesText(d.generators.map((g) => g.kva)) : 'None'}
            sub={d.generatorLoadingPct !== undefined ? <>{txt.loading(d.generatorLoadingPct)} % loaded</> : 'Standby: on a board with an ATS'} onClick={() => onGo({ view: 'sizing' })} />
          <Tile label="Panels" value={String(d.panels.total)} sub={d.panels.byKind.map((k) => `${k.n} ${k.label}`).join(' · ')} />
        </div>}

        <h2 id="dash-todo">To do{todoCounted.length ? `: ${toFix} to fix · ${todoCounted.length - toFix} to check` : ''}</h2>
        <section className="launch-pan ov-body" aria-labelledby="dash-todo">
          {!todoCounted.length ? <p className="ok">✓ Nothing outstanding{todoOutside.length ? ' in this project’s scope' : ''}.</p> : (
            <TodoRows items={todoCounted.slice(0, 14)} onGo={onGo}>{todoCounted.length > 14 && <li className="m">+ {todoCounted.length - 14} more</li>}</TodoRows>
          )}
          {todoLater.length > 0 && (
            <details className="dash-outside">
              <summary>For a later design stage ({todoLater.length}) <span className="m">— not counted at {STAGE_INFO[stageOf(project)].label}</span></summary>
              <TodoRows items={todoLater} onGo={onGo} />
            </details>
          )}
          {todoOutside.length > 0 && (
            <details className="dash-outside">
              <summary>Outside this project’s scope ({todoOutside.length}) <span className="m">— not counted in readiness</span></summary>
              <TodoRows items={todoOutside} onGo={onGo} />
            </details>
          )}
        </section>

        <h2>Project</h2>
        <div className="launch-acts">{sections.map(([id, title, Icon]) => (
          <button key={id} aria-expanded={opened.includes(id)} onClick={() => toggle(id)}><Icon size={18} aria-hidden />{title}</button>
        ))}</div>
        {opened.includes('scope') && <section className="launch-pan ov-body" aria-label="Scope and deliverables">
          <h3>Scope and deliverables{brief && <span className="m"> {ROLE_LABEL[brief.role].title.split(' — ')[0]}{progress.total ? ` · ${progress.done} of ${progress.total} delivered` : ''}</span>}</h3>
          {onEditBrief && <button className="chip ov-right" onClick={onEditBrief}>{brief ? 'Edit…' : 'Set scope and deliverables…'}</button>}
          {!brief
            ? <p className="m">No scope set: every part of the app counts towards readiness. Set the role, parties, scope and deliverables to track what this job needs.</p>
            : <>
              <p className="m">{[`Authority: ${brief.authority || '—'}`, ...brief.parties.filter(p => p.role !== 'authority' && p.name.trim()).map(p => `${PARTY_LABEL[p.role]}: ${p.name}`)].join(' · ')}</p>
              <p>{brief.scope.map(s => SCOPE_ITEMS.find(x => x.id === s)?.label).join(' · ') || <span className="m">No scope selected</span>}</p>
              {brief.deliverables.length > 0 && (
                <ul className="dash-deliverables">
                  {brief.deliverables.map(dv => (
                    <li key={dv.id}>
                      <label className="row"><input type="checkbox" checked={!!dv.done} disabled={!onChangeProject} onChange={e => onChangeProject?.({ ...project, brief: { ...brief, deliverables: brief.deliverables.map(x => x.id === dv.id ? { ...x, done: e.target.checked } : x) } })} /> <span className={dv.done ? 'm' : ''}>{dv.title}</span></label>
                      {dv.targetDate && <span className={`m${!dv.done && dv.targetDate < new Date().toISOString().slice(0, 10) ? ' late' : ''}`}> — due {fmtDate(dv.targetDate)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </>}
        </section>}
        {opened.includes('folder') && <section className="launch-pan ov-body" aria-label="Project folder">
          <ProjectFolderCard project={project} onChangeProject={onChangeProject} onStatus={onStatus} />
        </section>}
        {!noLoads && opened.includes('more') && <section className="launch-pan ov-body" aria-label="More figures">
          <div className="dash-tiles">
            <Tile label="Studies" value={run ? (d.stale.length ? 'Out of date' : fails ? `${fails} fail` : checks ? `${checks} to check` : 'All pass') : 'Not run'}
              sub={run ? <>{passes} pass · {checks} warning · {fails} fail{stale.length ? ' · out of date' : ''}</> : 'Press Run (F5)'} onClick={stale.length || !run ? onRun : () => onGo({ view: 'report' })} />
            <Tile label="Connected load (TCL)" value={`${f0(d.connectedKw)} kW`} sub={<>{d.byType.length} load types</>} onClick={() => onGo({ view: 'load-schedule' })} />
            <Tile label="Power density" value={d.density ? `${f1(d.density.connected)} W/m²` : '—'} sub={d.density ? <>connected · {f1(d.density.demand)} W/m² demand</> : 'Needs the area'} />
            <Tile label="Capacitors" value={d.capacitorKvar ? `${f0(d.capacitorKvar)} kvar` : 'None'} sub={<>PF {d.pf.toFixed(2)} with them</>} onClick={() => onGo({ view: 'pfc' })} />
            <Tile label="Cables" value={lengthText(d.cableM)} sub={<>{d.cableRuns} cables{d.extras.length ? ` · ${d.extras.join(' · ')}` : ''}</>} onClick={() => onGo({ view: 'cable-schedule' })} />
          </div>
          <h3>{d.perArea.title}</h3>
          <Bars bars={d.perArea.bars} empty="Add levels and rooms in Building information to see the load per level." />
        </section>}
      </section>

      <aside className="launch-side">
        <section className="launch-pan" aria-label="Status">
          <header><h2>Status</h2></header>
          <div className="launch-links">
            <span className={`dash-state ${saved ? 'ok' : 'warn'}`}>{saved ? '✓ Saved' : '● Not saved'}</span>
            {!noLoads && <span className={`dash-state ${!run || d.stale.length ? 'warn' : 'ok'}`}>{!run ? 'Calculations not run' : d.stale.length ? 'Results out of date' : `✓ Calculated ${fmtTime(run.at)}`}</span>}
            {onOpen && <button onClick={() => onOpen('settings')}><Pencil size={16} aria-hidden />Edit details</button>}
            <button disabled={busy} onClick={exportPdf}><FileText size={16} aria-hidden />1-page PDF summary</button>
          </div>
        </section>
        {!noLoads && <section className="launch-pan" aria-label="Load by type">
          <header><h2>Load by type</h2></header>
          <div className="ov-body"><Bars bars={d.byType} empty="No loads yet." /></div>
        </section>}
        {!noLoads && <section className="launch-pan" aria-label="Transformer loading">
          <header><h2>Transformer loading{d.transformers.length > 0 && <span className="m"> limit {d.transformers[0].limitPct} %</span>}</h2></header>
          <div className="ov-body">
            {!d.transformers.length && <p className="m">No transformer set on a main board.</p>}
            <div className="dash-meters">
              {d.transformers.map((t) => (
                <button key={t.boardId} className="dash-meter" onClick={() => onGo({ view: 'sizing' })} title={`${t.boardId}: ${txt.power(t.demandKva)} kVA of ${t.kva} kVA`}>
                  <span className="dash-bar-label">{t.boardId} <span className="m">{t.kva} kVA</span></span>
                  <span className="dash-meter-track">
                    <span className="dash-meter-fill" style={{ width: `${Math.min(100, t.loadingPct)}%` }} />
                    <span className="dash-meter-limit" style={{ left: `${t.limitPct}%` }} />
                  </span>
                  <span className="dash-bar-val">{txt.loading(t.loadingPct)} % {t.status !== 'ok' && <span className={t.status}>{t.status === 'bad' ? '✕ over' : '⚠ above limit'}</span>}</span>
                </button>
              ))}
            </div>
          </div>
        </section>}
        {(project.modifications?.length ?? 0) > 0 && (() => {
          const o = proposalOutstanding(project, run);
          return (
            <section className="launch-pan">
              <header><h2>Modifications <span className="m">({project.modifications!.length})</span></h2></header>
              <div className="ov-body">
              <p className="m">{o.counts.draft} draft · {o.counts.awaitingDecision} awaiting a decision · {o.counts.acceptedNotApplied} accepted, not applied{o.counts.conflicts ? ` · ${o.counts.conflicts} with changed values` : ''}{o.counts.needRerun ? ` · ${o.counts.needRerun} applied, studies to run again` : ''}</p>
              {o.pending.slice(0, 5).map((x) => <p key={x.id} className="m">• {x.text}</p>)}
              <button className="chip" onClick={() => onGo({ view: 'modifications' })}>Open modifications</button>
              </div>
            </section>
          );
        })()}
        {submissionsOf(project).length > 0 && (() => {
          const now = new Date().toISOString().slice(0, 10);
          const c = submissionCounts(project, now);
          const late = submissionsOf(project).filter((s) => isOverdue(project, s, now));
          return (
            <section className="launch-pan">
              <header><h2>Submissions <span className="m">({c.total})</span></h2></header>
              <div className="ov-body">
              <p className="m">{c.open} awaiting response{c.overdue ? <> · <b className="warn">{c.overdue} overdue</b></> : ''} · {c.approved + c.withComments} approved{c.resubmit ? ` · ${c.resubmit} to resubmit` : ''}{c.openComments ? ` · ${c.openComments} open comment${c.openComments > 1 ? 's' : ''}` : ''}</p>
              {late.slice(0, 5).map((s) => <p key={s.id} className="m">• {s.id} {s.title} — {s.to}, {timeText(project, s, now).toLowerCase()}</p>)}
              <button className="chip" onClick={() => onGo({ view: 'submissions' })}>Open submissions</button>
              </div>
            </section>
          );
        })()}
      </aside>
    </div>
  );
}
