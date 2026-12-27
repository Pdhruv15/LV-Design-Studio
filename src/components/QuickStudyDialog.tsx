import { useState } from 'react';
import { Modal } from './ui';
import type { ProjectMeta } from '../model/projectStore';
import { QUICK_STUDIES, QUICK_VOLTAGES, type QuickStart, type QuickStudyId, type QuickStudySpec } from '../model/quickStudy';

const NAME: Record<QuickStudyId, string> = { shortCircuit: 'Short circuit study', voltageDrop: 'Voltage drop study', motorStarting: 'Motor starting study' };
const slugOf = (s: string) => s.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

const STARTS: { id: QuickStart; title: string; note: string }[] = [
  { id: 'grid', title: 'Grid, transformer and main board', note: 'Source 11 kV · RMU · TX-1 · MDB-1. The usual substation study.' },
  { id: 'lvSupply', title: 'LV supply and main board', note: 'LV supply (Source) with its declared fault level, then MDB-1.' },
  { id: 'copy', title: 'Copy the network of a project', note: 'Takes sources, transformers, boards and cables of an open or saved project; nothing else.' }
];

/** Quick study on Projects home: one dialog in place of the New project wizard (study, name, voltage, where it is saved, where the network starts). */
export default function QuickStudyDialog({ initial = 'shortCircuit', projects, openName, folder, desktop, onCreate, onCancel }: {
  /** The study chosen when the dialog opens. */
  initial?: QuickStudyId;
  /** Saved projects a network can be copied from. */
  projects: ProjectMeta[];
  /** The project open now (listed first as a copy source), when there is one. */
  openName?: string;
  folder: string;
  desktop: boolean;
  onCreate: (spec: QuickStudySpec) => void;
  onCancel: () => void;
}) {
  const [study, setStudy] = useState<QuickStudyId>(initial);
  const [name, setName] = useState(NAME[initial]);
  const [voltageV, setVoltageV] = useState(415);
  const [start, setStart] = useState<QuickStart>('grid');
  const [faultKa, setFaultKa] = useState('25');
  const [copyFrom, setCopyFrom] = useState(openName ? '' : projects[0]?.file ?? '');
  const sources = projects.filter((m) => !m.archivedAt);
  const noSource = start === 'copy' && !openName && !sources.length;
  const kaOk = Number(faultKa) > 0;
  const sc = study === 'shortCircuit'; // the declared fault level matters to a short circuit study only
  const ok = !!name.trim() && !noSource && (start !== 'lvSupply' || !sc || kaOk);
  const where = desktop ? `${folder || 'the projects folder'} / ${slugOf(name) || 'Untitled'}.lvds` : 'This browser (use Download file to keep a copy)';
  return (
    <Modal onClose={onCancel} style={{ maxWidth: 600 }} onSubmit={(e) => { e.preventDefault(); if (ok) onCreate({ ...(sc ? {} : { study }), name: name.trim(), voltageV, start, ...(start === 'lvSupply' && sc ? { faultKa: Number(faultKa) } : {}), ...(start === 'copy' ? { copyFrom } : {}) }); }}>
      <h3>New quick study</h3>
      <div className="form-kv">
        <label>Study<span className="seg" role="radiogroup" aria-label="Study">
          {QUICK_STUDIES.map((s) => {
            const on = s.ready && s.id === study;
            return <button key={s.id} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} disabled={!s.ready} title={s.ready ? undefined : 'Not built yet'}
              onClick={() => { if (!s.ready || s.id === study) return; if (name === NAME[study]) setName(NAME[s.id]); setStudy(s.id); }}>{s.label}</button>;
          })}
        </span></label>
        <label>Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>LV voltage<select value={voltageV} onChange={(e) => setVoltageV(Number(e.target.value))}>{QUICK_VOLTAGES.map((v) => <option key={v} value={v}>{v} V</option>)}</select></label>
        <label>Save in<input readOnly value={where} /></label>
      </div>
      <fieldset className="relays">
        <legend>Start the network from</legend>
        {STARTS.map((s) => (
          <label key={s.id} className="row"><input type="radio" name="quick-start" aria-label={s.title} checked={start === s.id} onChange={() => setStart(s.id)} /><span><b>{s.title}</b><br /><span className="m">{s.note}</span></span></label>
        ))}
      </fieldset>
      {start === 'lvSupply' && sc && <label>Declared fault level of the LV supply (kA)<input type="number" min={0} step="any" value={faultKa} onChange={(e) => setFaultKa(e.target.value)} /></label>}
      {start === 'copy' && (
        <label>Project to copy from
          <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
            {openName && <option value="">{openName} (open now)</option>}
            {sources.map((m) => <option key={m.file} value={m.file}>{m.name}</option>)}
          </select>
        </label>
      )}
      <p className="m">No client, scope, deliverables or folder template. Add them later in Project settings.</p>
      <div className="modal-actions"><span className="sp" /><button type="button" className="chip" onClick={onCancel}>Cancel</button><button type="submit" className="chip primary" disabled={!ok}>Create and draw</button></div>
    </Modal>
  );
}
