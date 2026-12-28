import { useMemo, useState } from 'react';
import { meshLevelNote } from '../calc/mvMeshLevels';
import { faultPointResults, type FaultPointResult } from '../calc/faultPoints';
import { autoCases, casesOf, faultByCase, runningSources, type CaseFigures } from '../calc/runningCases';
import { scArrangementNote } from '../calc/scFromSld';
import { isShortCircuit } from '../model/shortCircuitMode';
import { txt } from '../util/format';
import { Modal } from './ui';
import type { Project, RunningCase } from '../types';

const pu3 = (v: number): string => (Number.isFinite(v) ? v.toFixed(3) : '—');

/** The cells of one fault point row, as text: the figures of the short circuit study's "Fault points" table
 * (src/docs/studyReport.ts), read live from the drawing. A mark with no result has the reason instead of figures. */
export function faultRowCells(r: FaultPointResult, fig?: CaseFigures): string[] {
  const place = `${r.point.name ? `${r.point.name}: ` : ''}${r.place}`;
  if (r.problem) return [r.point.id, place, `No result: ${r.problem}`];
  const ikMax = fig ? fig.ikMaxKa : r.ikKa, ikMin = fig ? fig.ikMinKa : r.ikMinKa;
  return [r.point.id, place, String(+r.kv.toFixed(3)), txt.fault(ikMax), ikMin !== undefined ? txt.fault(ikMin) : '—', txt.fault(r.ipKa), Number.isFinite(r.xr) ? r.xr.toFixed(1) : '—', pu3(r.pu.z), r.earthKa !== undefined ? txt.fault(r.earthKa) : '—', r.fedBy?.length ? r.fedBy.map((b) => `${b.label} ${b.ka.toFixed(1)}`).join(' · ') : '—'];
}

const HEADERS = ['Point', 'Place', 'kV', 'Ik″ 3-phase (kA)', 'Ik min (kA)', 'ip (kA)', 'X/R', 'Z (p.u.)', 'Line-earth, minimum (kA)', 'Fed by'];
const NUM = [2, 3, 4, 5, 6, 7, 8];

/** The running case editor: a name and a tick for each source that can run. */
function RunningCaseDialog({ project, edit, onSave, onDelete, onClose }: { project: Project; edit: RunningCase | null; onSave: (c: RunningCase) => void; onDelete?: () => void; onClose: () => void }) {
  const sources = useMemo(() => runningSources(project), [project]);
  const [name, setName] = useState(edit?.name ?? '');
  const [on, setOn] = useState<string[]>(edit?.sources ?? []);
  const toggle = (key: string) => setOn(on.includes(key) ? on.filter((k) => k !== key) : [...on, key]);
  const save = () => onSave({ id: edit?.id ?? '', name: name.trim() || 'Case', sources: sources.map((s) => s.key).filter((k) => on.includes(k)) });
  return (
    <Modal onClose={onClose} onSubmit={(e) => { e.preventDefault(); save(); }} label="Running case">
      <h3>{edit ? 'Running case' : 'Add running case'}</h3>
      <p className="m">Tick the sources that run in this case. The fault table takes Ik″ max from the strongest case and Ik min from the weakest.</p>
      <label>Name<input value={name} placeholder="e.g. Generator only (island)" autoFocus onChange={(e) => setName(e.target.value)} /></label>
      {sources.map((s) => <label key={s.key}><input type="checkbox" checked={on.includes(s.key)} onChange={() => toggle(s.key)} /> {s.label}</label>)}
      <div className="modal-actions">
        {onDelete && <button type="button" className="chip" onClick={onDelete}>Delete</button>}
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save</button>
      </div>
    </Modal>
  );
}

/** Fault table of a short circuit study project, under the SLD: one row per fault mark; a click on a row selects the
 * mark on the drawing. No Run button: it is computed from the drawing, as the labels are. In a short circuit study the
 * Ik″ max and Ik min cells come from the running cases (strongest and weakest) with the case's name, and a row of
 * chips edits the cases. */
export function FaultPointsTable({ project, selectedId, onSelect, onChange }: { project: Project; selectedId: string | null; onSelect: (id: string) => void; onChange?: (p: Project) => void }) {
  const sc = isShortCircuit(project);
  const note = useMemo(() => [scArrangementNote(project), meshLevelNote(project)].filter(Boolean).join(' · '), [project]);
  const rows = useMemo(() => faultPointResults(project), [project]);
  const figs = useMemo(() => (sc ? faultByCase(project) : {}), [project, sc]);
  const cases = useMemo(() => (sc ? casesOf(project) : []), [project, sc]);
  const [editing, setEditing] = useState<RunningCase | 'new' | null>(null);
  // The first edit copies the automatic cases into the project, so they become editable.
  const base = (): RunningCase[] => (project.runningCases?.length ? project.runningCases : autoCases(project));
  const store = (list: RunningCase[]) => { onChange?.({ ...project, runningCases: list.length ? list : undefined }); setEditing(null); };
  const save = (c: RunningCase) => {
    const list = base();
    if (c.id && list.some((x) => x.id === c.id)) return store(list.map((x) => (x.id === c.id ? c : x)));
    const used = new Set(list.map((x) => x.id));
    let n = list.length + 1;
    while (used.has(`case-${n}`)) n++;
    store([...list, { ...c, id: `case-${n}` }]);
  };
  const cell = (r: FaultPointResult, i: number, v: string) => {
    const fig = figs[r.point.id], name = i === 3 ? fig?.maxCase : i === 4 ? fig?.minCase : undefined;
    return <td key={i} className={NUM.includes(i) ? 'num' : undefined} title={name ? `Case: ${name}` : undefined}>{v}{name && <div className="m">{name}</div>}</td>;
  };
  return (
    <div className="tw">
      {sc && (
        <div className="seg" role="group" aria-label="Running cases">
          {cases.map((c) => <button key={c.id} type="button" title="Edit this running case" onClick={() => setEditing(c)}>{c.name}</button>)}
          <button type="button" title="Add a running case" onClick={() => setEditing('new')}>+ Add case</button>
        </div>
      )}
      <table>
        <thead>
          <tr>{HEADERS.map((h, i) => <th key={h} className={NUM.includes(i) ? 'num' : undefined}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {!rows.length && <tr><td colSpan={HEADERS.length} className="m">No fault points yet: use the Fault point tool on the SLD tab.</td></tr>}
          {rows.map((r) => {
            const c = faultRowCells(r, figs[r.point.id]);
            const island = figs[r.point.id]?.inverterOnlyCase;
            return [
              <tr key={r.point.id} className={selectedId === r.point.id ? 'sel' : ''} onClick={() => onSelect(r.point.id)}>
                <td>{c[0]}</td>
                <td>{c[1]}</td>
                {r.problem ? <td className="st warn" colSpan={HEADERS.length - 2}>{c[2]}</td> : c.slice(2).map((v, i) => cell(r, i + 2, v))}
              </tr>,
              island && <tr key={`${r.point.id}-island`} onClick={() => onSelect(r.point.id)}><td colSpan={HEADERS.length} className="m" title={`Case: ${island}`}>Inverter-only island: about k × Ir; protective devices may not disconnect in time. Use an electronic trip, an RCD, or a grid-forming battery with enough surge.</td></tr>
            ];
          })}
          {note && <tr><td colSpan={HEADERS.length} className="m">{note}</td></tr>}
        </tbody>
      </table>
      {editing && <RunningCaseDialog project={project} edit={editing === 'new' ? null : editing} onSave={save} onDelete={editing === 'new' ? undefined : () => store(base().filter((x) => x.id !== editing.id))} onClose={() => setEditing(null)} />}
    </div>
  );
}
