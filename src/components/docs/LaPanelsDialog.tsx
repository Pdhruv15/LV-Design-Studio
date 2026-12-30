import { Fragment, useMemo, useState } from 'react';
import type { Project } from '../../types';
import { addLaPanels, followAssessment, laLinkRows, laTypeRows, linkAgain, type LaAddResult, type LaLinkRow, type LaMainRow, type LaTypeSet } from '../../model/laLink';
import { laBoardsStep } from '../../model/laBoards';
import { CheckedNum, Modal } from '../ui';

const f1 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const diff = (v: number) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${f1(Math.abs(v))}`);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const STAGE = { none: 'Not on the SLD', concept: 'Concept', detailed: 'Detailed', gone: 'No longer in the assessment' };
const right = { textAlign: 'right' as const };

/** The MD of a panel in the assessment, on the SLD, and the difference. */
function Figures({ q, part }: { q: LaLinkRow; /** Not all its panels are on the SLD: no difference to show yet. */ part?: boolean }) {
  const d = q.sldKw === undefined || part ? undefined : q.sldKw - q.assessKw, off = d !== undefined && Math.abs(d) >= 0.05;
  return <><td style={right}>{f1(q.assessKw)}</td><td style={right}>{q.sldKw === undefined ? '–' : f1(q.sldKw)}</td><td style={right}>{d === undefined ? '–' : off ? <b>{diff(d)}</b> : diff(d)}</td></>;
}
const partly = (m: LaMainRow) => m.panels.some((q) => q.stage === 'none' && q.assessKw >= 0.05);
const over = (m: LaMainRow) => m.loadingPct !== undefined && m.loadingPct > m.limitPct + 0.05;
const loading = (m: LaMainRow) => (m.loadingPct === undefined ? m.tx : `${m.tx} at ${f1(m.loadingPct)} % (limit ${f1(m.limitPct)} %)`);

/** Load assessment and SLD side by side, for the panels tab. */
export function LaCompareTable({ project }: { project: Project }) {
  const rows = useMemo(() => project.loadAssessment && laLinkRows(project, project.loadAssessment), [project]);
  if (!rows?.some((m) => m.board)) return null;
  return (
    <table className="bi-table compact" aria-label="Load assessment and SLD">
      <thead><tr><th>Panel</th><th>Load</th><th style={right}>Assessment MD (kW)</th><th style={right}>SLD MD (kW)</th><th style={right}>Difference (kW)</th><th>Stage</th></tr></thead>
      <tbody>{rows.map((m) => (
        <Fragment key={m.id}>
          <tr className="on"><td><b>{m.board ?? m.id}</b></td><td>{m.name}</td><Figures q={m} part={partly(m)} /><td>{over(m) ? <span className="chip-lite warn">{loading(m)}</span> : loading(m)}</td></tr>
          {m.panels.map((q) => <tr key={q.id}><td>{q.board ?? q.id}</td><td>{q.load}</td><Figures q={q} /><td>{STAGE[q.stage]}</td></tr>)}
        </Fragment>
      ))}</tbody>
    </table>
  );
}

export function addedText(r: LaAddResult): string {
  return [r.panels.length ? `Added ${plural(r.panels.length, 'panel')} to the SLD` : '', r.dbs.length ? `${plural(r.dbs.length, 'DB')} made on ${r.detailed.join(', ')}` : ''].filter(Boolean).join('. ') + '. Check the cable lengths. Undo takes it back';
}

/** Add panels from load assessment: which panels go on the SLD, and each as one load or as DBs. */
export default function LaPanelsDialog({ project, onChange, onStatus, onClose }: { project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; onClose: () => void }) {
  const a = project.loadAssessment;
  const rows = useMemo(() => a && laLinkRows(project, a), [project, a]);
  const types = useMemo(() => (a ? laTypeRows(project, a) : []), [project, a]);
  const step = useMemo(() => a && laBoardsStep(project, a), [project, a]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [as, setAs] = useState<Record<string, 'load' | 'dbs'>>({});
  const [sets, setSets] = useState<Record<string, Partial<LaTypeSet>>>({});
  const panels = (rows ?? []).flatMap((m) => m.panels), free = panels.filter((q) => q.stage === 'none');
  const asOf = (q: LaLinkRow) => (q.units.length ? as[q.id] ?? 'load' : 'load');
  // What the button does: the new panels ticked, and concept panels turned into DBs.
  const picks = Object.fromEntries(panels.filter((q) => (q.stage === 'none' ? ticked.has(q.id) : q.stage === 'concept' && asOf(q) === 'dbs')).map((q) => [q.id, asOf(q)]));
  const count = new Map<string, number>();
  for (const q of panels) if (picks[q.id] === 'dbs') for (const u of q.units) count.set(u.key, (count.get(u.key) ?? 0) + Math.max(1, Math.round(u.units)));
  const setOf = (key: string): LaTypeSet => { const t = types.find((x) => x.key === key)!; return { prefix: t.prefix, lengthM: t.lengthM, circuits: true, ...sets[key] }; };
  const patch = (key: string, p: Partial<LaTypeSet>) => setSets({ ...sets, [key]: { ...sets[key], ...p } });
  const tick = (ids: string[], on: boolean) => { const n = new Set(ticked); for (const id of ids) if (on) n.add(id); else n.delete(id); setTicked(n); };
  const nDbs = [...count.values()].reduce((s, n) => s + n, 0), nNew = Object.keys(picks).filter((id) => free.some((q) => q.id === id)).length;
  const blank = [...count.keys()].some((k) => !setOf(k).prefix.trim());
  const shown = types.filter((t) => count.has(t.key) || t.lead || t.own.length);
  const planned = project.boards.some((b) => b.generated?.startsWith('sp:'));

  const apply = () => {
    if (!a) return;
    const r = addLaPanels(project, a, picks, Object.fromEntries([...count.keys()].map((k) => { const s = setOf(k); return [k, { ...s, prefix: s.prefix.trim() }]; })));
    if (!r) return;
    onChange(r.project);
    onStatus(addedText(r));
    onClose();
  };

  return (
    <Modal onClose={onClose} className="modal" style={{ width: 'min(1080px, 96vw)', maxWidth: 1080 }} label="Add panels from load assessment">
      <h3>Add panels from load assessment</h3>
      {!a || !rows ? <p className="m">No panels yet: in the load assessment, enter the load groups, then choose the transformers and the substations.</p> : (<>
        <p className="m" style={{ margin: 0 }}>Concept: one load that follows the assessment. Detailed: DBs that the assessment never changes; the difference is shown here.</p>
        {planned && <div className="la-flag warn">The supply was made from the space plan. Panels added here would be a second supply beside it.</div>}
        {step && !step.inStep && <div className="la-flag warn">Concept panels on the SLD differ from the assessment. <button type="button" className="chip" onClick={() => { onChange(followAssessment(project, a)); onStatus('Concept panels updated from the load assessment'); }}>Update concept panels</button></div>}
        <table className="bi-table compact">
          <thead><tr>
            <th><input type="checkbox" aria-label="All panels" disabled={!free.length} checked={free.length > 0 && free.every((q) => ticked.has(q.id))} onChange={(e) => tick(free.map((q) => q.id), e.target.checked)} /></th>
            <th>Panel</th><th>Load</th><th style={right}>Assessment MD (kW)</th><th style={right}>SLD MD (kW)</th><th style={right}>Difference (kW)</th><th>On the SLD as</th><th>Stage</th>
          </tr></thead>
          <tbody>{rows.map((m) => (
            <Fragment key={m.id}>
              <tr className="on"><td /><td><b>{m.board ?? m.id}</b></td><td>{m.name}</td><Figures q={m} part={partly(m)} /><td colSpan={2}>{over(m) ? <span className="chip-lite warn">{loading(m)}</span> : loading(m)}</td></tr>
              {m.panels.map((q) => (
                <tr key={q.id}>
                  <td><input type="checkbox" aria-label={`Add ${q.id}`} disabled={q.stage !== 'none'} checked={q.stage !== 'none' || ticked.has(q.id)} onChange={(e) => tick([q.id], e.target.checked)} /></td>
                  <td>{q.board ?? q.id}</td><td>{q.load}</td><Figures q={q} />
                  <td>{q.stage === 'detailed' ? 'DBs' : q.units.length && q.stage !== 'gone'
                    ? <select className="bi-sel" aria-label={`${q.id} as`} value={asOf(q)} onChange={(e) => { setAs({ ...as, [q.id]: e.target.value as 'load' | 'dbs' }); if (q.stage === 'none') tick([q.id], true); }}>
                      <option value="load">One load</option><option value="dbs">{plural(q.units.reduce((s, u) => s + Math.max(1, Math.round(u.units)), 0), 'DB')}</option>
                    </select> : 'Loads'}</td>
                  <td>{STAGE[q.stage]}</td>
                </tr>
              ))}
            </Fragment>
          ))}</tbody>
        </table>
        <div className="bi-actions" style={{ margin: 0 }}>
          <button type="button" className="chip" disabled={!panels.some((q) => q.units.length && q.stage !== 'detailed' && q.stage !== 'gone')} onClick={() => { const qs = panels.filter((q) => q.units.length && (q.stage === 'none' || q.stage === 'concept')); setAs({ ...as, ...Object.fromEntries(qs.map((q) => [q.id, 'dbs' as const])) }); tick(free.map((q) => q.id), true); }}>All panels as DBs</button>
        </div>
        {shown.length > 0 && (<>
          <b>Typical DB of each unit type</b>
          <table className="bi-table compact">
            <thead><tr><th>Unit type</th><th style={right}>New DBs</th><th>DB reference</th><th>Cable length (m)</th><th>Circuits in the typical DB</th><th>Typical DB</th></tr></thead>
            <tbody>{shown.map((t) => { const s = setOf(t.key), n = count.get(t.key) ?? 0; return (
              <tr key={t.key}>
                <td>{t.name}</td><td style={right}>{n || '–'}</td>
                <td>{n ? <><input className="bi-text" style={{ width: 110 }} aria-label={`DB reference of ${t.name}`} value={s.prefix} onChange={(e) => patch(t.key, { prefix: e.target.value })} /> <span className="m">and a number</span></> : '–'}</td>
                <td>{n ? <CheckedNum label={`Cable length of ${t.name}`} value={s.lengthM} rule={{ min: 1 }} onSet={(v) => patch(t.key, { lengthM: v })} /> : '–'}</td>
                <td>{t.lead ? 'From the typical DB' : (
                  <select className="bi-sel" aria-label={`Circuits of ${t.name}`} value={s.circuits ? 'rows' : 'none'} onChange={(e) => patch(t.key, { circuits: e.target.value === 'rows' })}>
                    <option value="rows">{plural(t.rows, 'circuit')} from the load sheet ({f1(t.kw)} kW)</option><option value="none">None: enter them later</option>
                  </select>)}</td>
                <td>{t.lead ? `${t.lead}, ${t.linked} linked` : 'The first DB'}{t.own.map((id) => <Fragment key={id}><br />{id} on its own <button type="button" className="chip" onClick={() => { onChange(linkAgain(project, id)); onStatus(`${id} follows ${t.lead} again`); }}>Link again</button></Fragment>)}</td>
              </tr>); })}</tbody>
          </table>
          <p className="m" style={{ margin: 0 }}>A change of the typical DB goes to all linked DBs. A linked DB that you change yourself stands on its own from then on. Cable lengths are each DB’s own.</p>
        </>)}
      </>)}
      <div className="modal-actions"><button type="button" className="chip" onClick={onClose}>Close</button>
        <button type="button" className="chip primary" disabled={!Object.keys(picks).length || blank} onClick={apply}>{nNew || !nDbs ? `Add ${plural(nNew, 'panel')}${nDbs ? ` with ${plural(nDbs, 'DB')}` : ''}` : `Replace the loads with ${plural(nDbs, 'DB')}`}</button></div>
    </Modal>
  );
}
