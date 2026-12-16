import { useMemo, useState } from 'react';
import type { Project, Rmu } from '../types';
import { Page } from './ui';
import { substationSchedule, type SubstationScheduleRow } from '../calc/substationSchedule';
import { rmuChecks } from '../calc/hvSupply';
import { mvFirmKva, mvRatedKva, mvSourcesOf } from '../calc/mvSources';
import { saveRmu } from '../model/rmuEdit';
import { addMvSource } from '../model/hvSupply';
import { fmtFixed as fmt } from '../util/format';
import HvSupplyCard from './HvSupplyCard';
import RmuEditForm from './RmuEditForm';
import SubstationsCard from './SubstationsCard';
import TransformersTab from './TransformersTab';

const kva = (v?: number) => (v === undefined ? '—' : `${fmt(v, 0)}`);
const pctText = (v?: number) => (v === undefined ? '—' : `${fmt(v, 1)} %`);

/** MV side: everything above the LV main boards on one page, next to the SLD. The substation schedule, the grid supply,
 * generators and the sync panel, the transformers and the substations, with the RMUs in a side panel (the SLD's Edit RMU
 * form in place). The LV side stays on the SLD and the load schedule. */
export default function MvSidePage({ project, onChange, onCreate, onStatus, rmu, onRmu }: {
  project: Project;
  onChange: (p: Project) => void;
  onCreate: (next: Project, message: string) => void;
  onStatus: (m: string) => void;
  /** The RMU open in the side panel (kept by the app, so the SLD can open one here). */
  rmu?: string;
  onRmu: (name: string | undefined) => void;
}) {
  return (
    <Page title="MV side" intro="Substations, the MV supply, generators, transformers and RMUs. The LV side stays on the SLD and the load schedules.">
      <div className="mv-side">
        <div className="mv-main">
          <SubstationScheduleCard project={project} onRmu={onRmu} />
          <HvSupplyCard part="grid" project={project} onChange={onChange} />
          <GeneratorsRow project={project} onChange={onChange} />
          <HvSupplyCard part="sources" project={project} onChange={onChange} />
          <TransformersTab project={project} onChange={onChange} onCreate={onCreate} onStatus={onStatus} />
          <SubstationsCard project={project} onChange={onChange} onStatus={onStatus} />
        </div>
        <RmuPanel project={project} onChange={onChange} onStatus={onStatus} rmu={rmu} onRmu={onRmu} />
      </div>
    </Page>
  );
}

/** One row per substation with a total row, like the load schedule's total summary at substation level. */
export function SubstationScheduleCard({ project, onRmu }: { project: Project; onRmu: (name: string) => void }) {
  const s = useMemo(() => substationSchedule(project), [project]);
  const firstRmu = (r: SubstationScheduleRow) => r.rmus[0]?.split(' · ')[0];
  return (
    <section className="card">
      <h4>Substation schedule</h4>
      {!s.rows.length ? <p className="m">No transformers yet. Add them under Transformers below.</p> : (
        <div className="pp-table">
          <table className="bi-table compact mv-schedule">
            <thead><tr>
              <th>Substation</th><th>RMUs</th><th>Transformers</th><th>Installed kVA</th><th title="With the largest unit out">Firm (N−1) kVA</th>
              <th>Demand kW</th><th>Demand kVA</th><th>Loading</th><th title="Demand on the firm capacity">N−1 loading</th><th>MV current A</th>
            </tr></thead>
            <tbody>{s.rows.map((r) => (
              <tr key={r.name} className={r.named ? undefined : 'm'} onDoubleClick={() => { const m = firstRmu(r); if (m) onRmu(m); }}>
                <td>{r.name}</td>
                <td>{r.rmus.length ? r.rmus.map((m) => <button key={m} type="button" className="link" onClick={() => onRmu(m.split(' · ')[0])}>{m}</button>) : '—'}</td>
                <td>{r.transformers.map((t) => `${t.tag ?? t.boardId}${t.kva ? ` ${t.units > 1 ? `${t.units} × ` : ''}${t.kva}` : ''}`).join(', ') || '—'}</td>
                <td>{kva(r.installedKva)}</td>
                <td>{kva(r.firmKva)}</td>
                <td>{kva(r.demandKw)}</td>
                <td>{kva(r.demandKva)}</td>
                <td className={r.loadingPct === undefined ? 'm' : r.loadingPct > s.limitPct ? 'bad' : 'ok'}>{pctText(r.loadingPct)}</td>
                <td className={r.n1LoadingPct === undefined ? 'm' : r.n1LoadingPct > 100 ? 'warn' : 'ok'}>{pctText(r.n1LoadingPct)}</td>
                <td>{r.mvCurrentA === undefined ? '—' : fmt(r.mvCurrentA, 1)}</td>
              </tr>
            ))}</tbody>
            <tfoot><tr>
              <th>Total</th><th>{s.total.rmus}</th><th>{s.total.transformers}</th><th>{kva(s.total.installedKva)}</th><th></th>
              <th>{kva(s.total.demandKw)}</th><th>{kva(s.total.demandKva)}</th><th>{pctText(s.total.loadingPct)}</th><th></th>
              <th>{s.total.mvCurrentA === undefined ? '—' : fmt(s.total.mvCurrentA, 1)}</th>
            </tr></tfoot>
          </table>
        </div>
      )}
      <p className="m">Demand of the main boards below each substation (load schedules and SLD feeders). Loading limit {s.limitPct} % (Project settings); N−1 is the substation with its largest unit out.</p>
    </section>
  );
}

/** Generator sets on the MV side, one card each, and the sync panel they run on together. */
function GeneratorsRow({ project, onChange }: { project: Project; onChange: (p: Project) => void }) {
  const gens = mvSourcesOf(project).filter((s) => s.kind === 'generator');
  const running = gens.filter((g) => !g.off);
  const sets = running.reduce((n, g) => n + (g.units ?? 1), 0);
  return (
    <section className="card">
      <h4>Generators and sync panel</h4>
      {!gens.length ? (
        <p className="m">No generators on the MV side. <button type="button" className="chip" onClick={() => onChange(addMvSource(project, 'generator'))}>Add genset</button></p>
      ) : (
        <div className="mv-tx-cards">
          {gens.map((g) => (
            <article key={g.id} className="mv-tx-card" aria-label={g.name}>
              <header><b>{g.name}</b> <span className="m">· section {g.section ?? 'A'}{g.off ? ' · out of service' : ''}</span></header>
              <dl className="mv-tx-stats">
                <dt>Sets</dt><dd>{g.units ?? 1} × {kva(g.kva)} kVA{g.nPlusOne ? ' (N+1)' : ''}</dd>
                <dt>Rated</dt><dd>{kva(mvRatedKva(g))} kVA</dd>
                <dt>Firm</dt><dd>{kva(mvFirmKva(g))} kVA</dd>
                <dt>X″d</dt><dd>{g.xdPct ?? 15} %</dd>
              </dl>
            </article>
          ))}
          <article className="mv-tx-card" aria-label="Sync panel">
            <header><b>Sync panel</b> <span className="m">· {running.length} source{running.length === 1 ? '' : 's'} in service</span></header>
            <dl className="mv-tx-stats">
              <dt>Sets</dt><dd>{sets}</dd>
              <dt>Rated</dt><dd>{kva(running.reduce((t, g) => t + mvRatedKva(g), 0))} kVA</dd>
              <dt>Firm (N−1)</dt><dd>{kva(running.reduce((t, g) => t + mvFirmKva(g), 0))} kVA</dd>
            </dl>
          </article>
        </div>
      )}
      <p className="m">Edit the sets, X″d, N+1 and step-up transformers in MV sources below.</p>
    </section>
  );
}

/** Every RMU with its checks; the chosen one opens the Edit RMU form in place. */
function RmuPanel({ project, onChange, onStatus, rmu, onRmu }: {
  project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; rmu?: string; onRmu: (name: string | undefined) => void;
}) {
  const checks = useMemo(() => rmuChecks(project), [project]);
  const names = useMemo(() => [...new Set([...checks.map((c) => c.rmu), ...(project.rmus ?? []).map((r) => r.name)])], [checks, project.rmus]);
  const [error, setError] = useState<string>();
  const open = rmu && names.includes(rmu) ? rmu : undefined;
  function save(from: string, draft: Rmu): string | undefined {
    const r = saveRmu(project, from, draft);
    if (r.problem) { setError(r.problem); return r.problem; }
    setError(undefined);
    if (r.project !== project) {
      onChange(r.project);
      onStatus(r.name !== from ? `Updated RMU ${from} → ${r.name} (undo with ⌘Z)` : `Updated ${r.name} (undo with ⌘Z)`);
      if (r.name !== from) onRmu(r.name);
    }
    return undefined;
  }
  return (
    <aside className="card mv-aside" aria-label="RMUs">
      <h4>RMUs</h4>
      {!names.length && <p className="m">No RMUs yet. Choose New RMU on a transformer card.</p>}
      <ul className="mv-rmu-list">{names.map((n) => {
        const c = checks.find((x) => x.rmu === n);
        const rec = project.rmus?.find((x) => x.name === n);
        const worst = c?.checks.some((k) => k.status === 'bad') ? 'bad' : c?.checks.some((k) => k.status === 'warn') ? 'warn' : c?.checks.length ? 'ok' : 'm';
        return (
          <li key={n} className={n === open ? 'on' : undefined}>
            <button type="button" className="link" aria-pressed={n === open} onClick={() => onRmu(n === open ? undefined : n)}>{n}</button>
            <span className="m"> {rec?.config ?? ''}{c?.transformers.length ? ` → ${c.transformers.join(', ')}` : ''}</span>
            <span className={worst}> {worst === 'bad' ? '✕' : worst === 'warn' ? '!' : worst === 'ok' ? '✓' : ''}</span>
          </li>
        );
      })}</ul>
      {open && <>
        <RmuEditForm key={open} inline project={project} rmuName={open} onSave={(d) => save(open, d)} onClose={() => onRmu(undefined)} />
        {checks.find((x) => x.rmu === open)?.checks.map((k) => <div key={k.label} className={k.status}>{k.text}</div>)}
      </>}
      {error && !open && <p className="bad" role="alert">{error}</p>}
    </aside>
  );
}
