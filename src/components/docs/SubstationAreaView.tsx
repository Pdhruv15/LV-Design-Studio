import { X } from 'lucide-react';
import { ask } from '../ConfirmDialog';
import { Fragment, useState } from 'react';
import type { DmRoomKey, DmSubstationRoom, Project, RoomSize } from '../../types';
import { DM_TITLE, DM_TYPES, dmType, keepSubstations, substationLink, substationsFromProject, type DmSubstationType } from '../../calc/dmSubstation';
import { confirmSizes, keepEntries, SIZE_FROM, standardRooms, substationRooms, substationsFromAssessment, withRoomSize, withStandardSize, type SizedRoom } from '../../calc/roomSizes';
import { buildDmFormHtml } from '../../docs/dmForm';
import { safeFileName, savePdf } from '../../util/files';
import { CheckedNum, Page } from '../ui';
import { txt } from '../../util/format';

const m = (v: number) => txt.size(v);
/** A room is 0.5 to 200 m long or wide. */
const ROOM = { min: 0.5, max: 200 };
/** The cell of a length or width below the standard. */
const SMALL = { boxShadow: 'inset 0 0 0 2px var(--warn)' };

/** A length or width typed in its cell. */
const Metres = ({ value, label, onSet }: { value: number; label: string; onSet: (v: number) => void }) =>
  <CheckedNum value={value} shown={m(value)} label={label} rule={ROOM} onSet={(v) => onSet(Math.round(v * 100) / 100)} />;

const smaller = (x: SizedRoom) => [
  ...(x.lengthM < x.standard.lengthM ? [`length ${m(x.lengthM)} m is less than the standard ${m(x.standard.lengthM)} m`] : []),
  ...(x.widthM < x.standard.widthM ? [`width ${m(x.widthM)} m is less than the standard ${m(x.standard.widthM)} m`] : [])
].join(', ');
let seq = 0;
const newId = () => `ss-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Dubai Municipality DM-D-013: minimum area of the substation (transformer
 * room), RMU room and LV room for each substation of the project, by type
 * and number of transformers, with the form's notes — in English — and the
 * form as a PDF. */
export default function SubstationAreaView({ project, onChange, onStatus }: {
  project: Project;
  onChange: (p: Project, step?: boolean) => void;
  onStatus: (m: string) => void;
}) {
  const list = project.substations ?? [];
  const set = (next: DmSubstationRoom[], step = false) => onChange({ ...project, substations: next }, step);
  const patch = (id: string, p: Partial<DmSubstationRoom>, step = false) => set(list.map((s) => (s.id === id ? { ...s, ...p } : s)), step);
  const [busy, setBusy] = useState(false);
  const results = list.map((s) => ({ s, r: substationRooms(project, s) }));
  const link = substationLink(project);
  const total = results.reduce((a, x) => a + x.r.totalAreaM2, 0);

  async function fill() {
    const { rooms, source } = substationsFromProject(project);
    if (!rooms.length) return onStatus('No transformers in the space plan or on the SLD yet — add substations by hand');
    if (list.length && !(await ask(`Replace the ${list.length} substation${list.length === 1 ? '' : 's'} here with ${rooms.length} from the ${source}? A substation of the same name keeps its type and room sizes.`))) return;
    set(keepEntries(list, rooms), true);
    onStatus(`${rooms.length} substation${rooms.length === 1 ? '' : 's'} from the ${source} (one per RMU)`);
  }
  async function fillAssessment() {
    const rooms = substationsFromAssessment(project);
    if (!rooms.length) return onStatus('No substations in the load assessment yet — choose the transformers and substations there first');
    if (list.length && !(await ask(`Replace the ${list.length} substation${list.length === 1 ? '' : 's'} here with ${rooms.length} from the load assessment? A substation of the same name keeps its type and room sizes.`))) return;
    set(keepEntries(list, rooms), true);
    onStatus(`${rooms.length} substation${rooms.length === 1 ? '' : 's'} from the load assessment`);
  }
  const setSize = (s: DmSubstationRoom, key: DmRoomKey, size: Partial<RoomSize> | undefined) => set(list.map((x) => (x.id === s.id ? withRoomSize(project, s, key, size) : x)), true);
  function add() {
    let n = list.length + 1;
    while (list.some((s) => s.name === `SS-${n}`)) n++;
    set([...list, { id: newId(), name: `SS-${n}`, type: 'conventional', transformers: 1 }], true);
  }
  async function exportPdf(which: DmSubstationRoom[]) {
    setBusy(true);
    try {
      const msg = await savePdf(`${safeFileName(project.name)} - DM-D-013 substation areas${which.length === 1 ? ` ${safeFileName(which[0].name)}` : ''}.pdf`, buildDmFormHtml(project, which), { pageSize: 'A4', landscape: false, cssPages: true }, { output: 'dmSubstationForm', project });
      if (msg) onStatus(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page
      title="Substation & LV room areas (DM-D-013)"
      intro={`${DM_TITLE} — Dubai Municipality form, in English. Choose the substation type and the number of transformers; the form gives the minimum length × width of each room and the conditions that apply. One substation per RMU. Type another length or width where the project needs it: the report uses it, and the form keeps the guide sizes.`}
      actions={
        <>
          <button className="chip" onClick={fillAssessment} title="The substations of the load assessment, with their transformers">Fill from load assessment</button>
          <button className="chip" onClick={fill} title="One substation per RMU, from the space plan (or the SLD's transformers)">Fill from project</button>
          <button className="chip" onClick={add}>+ Substation</button>
          <button className="chip primary" disabled={busy || !list.length} onClick={() => exportPdf(list)}>{busy ? 'Exporting…' : 'Export DM form (PDF)'}</button>
        </>
      }
    >
      {link.notice && (
        <div className="la-flag warn">The {link.source === 'space plan' ? 'space plan' : 'SLD'} now gives {link.now}. The substations below were filled before that change. <button className="chip" onClick={fill}>Update from the {link.source === 'space plan' ? 'plan' : 'SLD'}…</button> <button className="chip" onClick={() => onChange(keepSubstations(project))}>Keep mine</button></div>
      )}

      {list.length > 0 && (
        <div className="plan-cards">
          <div><span>Substations</span><b>{list.length}</b></div>
          <div><span>Transformers</span><b>{list.reduce((a, s) => a + s.transformers, 0)}</b></div>
          <div><span>{results.every((x) => x.r.from === 'guide') ? 'Total minimum area' : 'Total area'}</span><b>{m(total)} m²</b><small>all rooms</small></div>
          <div><span>Problems</span><b className={results.some((x) => x.r.error) ? 'bad' : 'ok'}>{results.filter((x) => x.r.error).length || 'None'}</b></div>
        </div>
      )}

      {results.map(({ s, r }) => (
        <section key={s.id} className="dm-card">
          <div className="dm-head">
            <label>Substation<input key={`n-${s.name}`} defaultValue={s.name} onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.name && patch(s.id, { name: e.target.value.trim() }, true)} /></label>
            <label>Type
              <select value={s.type} onChange={(e) => patch(s.id, { type: e.target.value as DmSubstationType }, true)}>
                {DM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}{t.maxTransformers < 15 ? ` (max ${t.maxTransformers})` : ''}</option>)}
              </select>
            </label>
            <label>Transformers
              <select value={s.transformers} onChange={(e) => patch(s.id, { transformers: +e.target.value }, true)}>
                {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => <option key={n} value={n} disabled={n > dmType(s.type).maxTransformers}>{n}</option>)}
              </select>
            </label>
            <label>kVA each<input key={`k-${s.kva ?? ''}`} inputMode="numeric" defaultValue={s.kva ?? ''} placeholder="—" style={{ width: 70 }} onBlur={(e) => { const v = e.target.value.trim() ? +e.target.value : undefined; if (v !== s.kva && (v === undefined || v > 0)) patch(s.id, { kva: v }); }} /></label>
            <label>Building / location<input key={`b-${s.building ?? ''}`} defaultValue={s.building ?? ''} onBlur={(e) => e.target.value !== (s.building ?? '') && patch(s.id, { building: e.target.value || undefined })} /></label>
            <span className="sp" />
            <button className="chip" disabled={busy} onClick={() => exportPdf([s])}>PDF</button>
            <button className="icon-btn" title={`Remove ${s.name}`} onClick={async () => (await ask(`Remove ${s.name}?`)) && set(list.filter((x) => x.id !== s.id), true)} aria-label={`Remove ${s.name}`}><X size={14} aria-hidden /></button>
          </div>

          {r.error ? <p className="bad dm-err">{r.error}</p> : (
            <table className="lg-table lg-cells dm-rooms">
              <thead><tr><th className="l">Room</th><th>Length (m)</th><th>Width (m)</th><th>Height (m)</th><th>Area (m²)</th><th>Standard (m)</th><th className="l">Size from</th><th aria-label="Reset" /></tr></thead>
              <tbody>
                {r.rooms.map((x) => (
                  <tr key={x.key}>
                    <td className="l"><b>{x.label}</b> <span style={{ color: 'var(--mut)', fontSize: 12 }}>{x.widthNote}</span></td>
                    <td style={x.lengthM < x.standard.lengthM ? SMALL : undefined}><Metres value={x.lengthM} label={`${s.name} ${x.label} length`} onSet={(lengthM) => setSize(s, x.key, { lengthM })} /></td>
                    <td style={x.widthM < x.standard.widthM ? SMALL : undefined}><Metres value={x.widthM} label={`${s.name} ${x.label} width`} onSet={(widthM) => setSize(s, x.key, { widthM })} /></td>
                    <td className="c">{x.heightM ? m(x.heightM) : '—'}</td><td className="c"><b>{m(x.areaM2)}</b></td>
                    <td className="c">{m(x.standard.lengthM)} × {m(x.standard.widthM)}</td>
                    <td className="l c">{x.from === 'project' ? <b>{SIZE_FROM.project}</b> : SIZE_FROM[x.from]}</td>
                    <td className="c">{x.from === 'project' && <button className="linkish" onClick={() => setSize(s, x.key, undefined)} title="Back to the standard size">Reset</button>}</td>
                  </tr>
                ))}
                {r.rooms.length > 1 && <tr className="dm-total"><td className="l">Total</td><td /><td /><td /><td><b>{m(r.totalAreaM2)}</b></td><td /><td /><td /></tr>}
              </tbody>
            </table>
          )}
          {r.rooms.filter((x) => x.small).map((x) => <div key={x.key} className="la-flag warn">{x.label}: {smaller(x)}. The size is kept; agree it with the authority.</div>)}
          {r.rooms.some((x) => x.stale) && <div className="la-flag warn">The type or the number of transformers changed after the room sizes were typed: check them. <button className="chip" onClick={() => set(list.map((x) => (x.id === s.id ? confirmSizes(s) : x)), true)}>Sizes are right</button></div>}

          <details className="dm-notes">
            <summary>Notes and conditions ({r.notes.length}) · remarks</summary>
            <ol>{r.notes.map((n) => <li key={n}>{n}</li>)}</ol>
            <label className="dm-remarks">Consultant / contractor remarks (printed on the form)
              <textarea key={`r-${s.remarks ?? ''}`} defaultValue={s.remarks ?? ''} rows={3} onBlur={(e) => e.target.value !== (s.remarks ?? '') && patch(s.id, { remarks: e.target.value || undefined })} />
            </label>
          </details>
        </section>
      ))}

      {!list.length && (
        <div className="tray-empty">
          <p className="m">No substations yet. <b>Fill from project</b> makes one per RMU from the space plan or the SLD, or add one by hand.</p>
          <button className="chip primary" onClick={fill}>Fill from project</button> <button className="chip" onClick={fillAssessment}>Fill from load assessment</button> <button className="chip" onClick={add}>+ Substation</button>
        </div>
      )}

      <details className="dm-table">
        <summary>Standard sizes (all types, 1–15 transformers)</summary>
        <StandardTable project={project} onChange={onChange} />
      </details>
    </Page>
  );
}

/** The standard sizes of the project: the guide's until a length or width is typed. */
function StandardTable({ project, onChange }: { project: Project; onChange: (p: Project, step?: boolean) => void }) {
  const [type, setType] = useState<DmSubstationType>('conventional');
  const rows = Array.from({ length: dmType(type).maxTransformers }, (_, i) => ({ now: standardRooms(project, type, i + 1), guide: standardRooms({}, type, i + 1) }));
  const heads = rows[0].now.rooms;
  const put = (n: number, key: DmRoomKey, size: Partial<RoomSize>) => onChange(withStandardSize(project, type, n, key, size), true);
  const guideText = (x: (typeof rows)[number]) => x.guide.rooms.filter((g) => x.now.changed.includes(g.key)).map((g) => `${g.label} ${m(g.lengthM)} × ${m(g.widthM)}`).join(', ');
  async function resetAll() {
    if (!(await ask('Put the standard sizes of every substation type back to the guide sizes?'))) return;
    const { roomStandards: _r, ...rest } = project;
    onChange(rest, true);
  }
  return (
    <>
      <div className="bi-actions" style={{ margin: '6px 0' }}>
        {DM_TYPES.map((t) => <button key={t.value} className={`chip${t.value === type ? ' primary' : ''}`} onClick={() => setType(t.value)}>{t.label}</button>)}
        <span className="sp" />
        <button className="chip" disabled={!project.roomStandards} onClick={resetAll}>Reset all to the guide sizes</button>
      </div>
      <p className="lg-hint">Sizes changed here apply to every substation of this project, except a room with its own size. The authority form keeps the guide sizes.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="lg-table lg-cells dm-rooms">
          <thead>
            <tr><th rowSpan={2}>Transformers</th>{heads.map((h) => <th key={h.key} colSpan={3}>{h.label}</th>)}<th rowSpan={2} className="l">Status</th></tr>
            <tr>{heads.map((h) => <Fragment key={h.key}><th>Length (m)</th><th>Width (m)</th><th>Area (m²)</th></Fragment>)}</tr>
          </thead>
          <tbody>
            {rows.map((x) => { const n = x.now.transformers; return (
              <tr key={n}>
                <td className="c"><b>{n}</b></td>
                {x.now.rooms.map((r) => <Fragment key={r.key}>
                  <td><Metres value={r.lengthM} label={`Standard ${r.label} length, ${n} transformers`} onSet={(lengthM) => put(n, r.key, { lengthM })} /></td>
                  <td><Metres value={r.widthM} label={`Standard ${r.label} width, ${n} transformers`} onSet={(widthM) => put(n, r.key, { widthM })} /></td>
                  <td className="c">{m(r.areaM2)}</td>
                </Fragment>)}
                <td className="l c">{x.now.changed.length ? <><b>Changed</b>, guide {guideText(x)} <button className="linkish" onClick={() => onChange(withStandardSize(project, type, n), true)}>Reset</button></> : 'Guide size'}</td>
              </tr>
            ); })}
          </tbody>
        </table>
      </div>
    </>
  );
}
