import { useMemo, useState } from 'react';
import { RMU_CONFIGS, type Project, type Rmu } from '../types';
import { rmuWays } from '../calc/hvSupply';
import { usableAlternate } from '../calc/mvAlternate';
import { RMU_IK_DURATIONS, RMU_INSULATIONS, RMU_NORMALLY_OPEN, RMU_OWNERS, RMU_RATED_KVS, RMU_TOFFS } from '../model/hvSupply';
import { rmuInitialDraft } from '../model/rmuEdit';
import { rmuUsed, substationNames } from '../model/substations';
import { mainBoards } from '../model/transformers';
import { Modal } from './ui';

function parseOptionalPositive(text: string, label: string): { value?: number; error?: string } {
  const s = text.trim();
  if (s === '') return { value: undefined };
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return { error: `${label} must be more than 0` };
  return { value: n };
}

/** Edit dialog for an RMU opened from the system SLD (right-click → Edit RMU…, F2, or double-click) or the MV side's RMUs tab. */
export default function RmuEditForm({
  project,
  rmuName,
  onSave,
  onClose
}: {
  project: Project;
  rmuName: string;
  /** Returns a validation error message if saving was refused, otherwise undefined. */
  onSave: (draft: Rmu) => string | undefined;
  onClose: () => void;
}) {
  const initial = useMemo(() => rmuInitialDraft(project, rmuName), [project, rmuName]);
  const initialConfig = initial.config?.trim().toUpperCase() || undefined;
  const [draft, setDraft] = useState<Rmu>(() => ({ ...initial, ...(initialConfig ? { config: initialConfig } : {}) }));
  const [ratedAText, setRatedAText] = useState(initial.ratedA !== undefined ? String(initial.ratedA) : '');
  const [ikKaText, setIkKaText] = useState(initial.ikKa !== undefined ? String(initial.ikKa) : '');
  const [fuseAText, setFuseAText] = useState(initial.tOff === 'fuse' && initial.fuseA !== undefined ? String(initial.fuseA) : '');
  const [error, setError] = useState<string>();

  const used = useMemo(() => rmuUsed(project, rmuName), [project, rmuName]);
  const fedBoards = useMemo(
    () => mainBoards(project).filter((b) => b.rmu?.trim() === rmuName.trim()).map((b) => b.id),
    [project, rmuName]
  );
  const substations = useMemo(
    () => [...new Set([...substationNames(project), ...(draft.substation ? [draft.substation] : [])])],
    [project, draft.substation]
  );
  const loops = project.mvLoops ?? [];
  const configOptions = useMemo(
    () => [...new Set([...RMU_CONFIGS, ...(draft.config ? [draft.config] : [])])],
    [draft.config]
  );
  const canNop = (draft.config ? rmuWays(draft.config).ring : 2) >= 2;
  // An alternate feeder that counts, on what the form holds, sets the open switch.
  const byAlternate = !!draft.altLoopId && !!usableAlternate({ ...project, rmus: (project.rmus ?? []).map((r) => (r.name === rmuName.trim() ? { ...r, loopId: draft.loopId, altLoopId: draft.altLoopId, config: draft.config } : r)) }, rmuName);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) { setError('Enter a name for the RMU'); return; }
    const ratedA = parseOptionalPositive(ratedAText, 'Rated current');
    if (ratedA.error) { setError(ratedA.error); return; }
    const ikKa = parseOptionalPositive(ikKaText, 'Short-time rating');
    if (ikKa.error) { setError(ikKa.error); return; }
    const fuseA = draft.tOff === 'fuse' ? parseOptionalPositive(fuseAText, 'Fuse rating') : { value: undefined };
    if (fuseA.error) { setError(fuseA.error); return; }

    const problem = onSave({
      ...draft,
      name: draft.name.trim(),
      ratedA: ratedA.value,
      ikKa: ikKa.value,
      fuseA: draft.tOff === 'fuse' ? fuseA.value : undefined,
      normallyOpen: canNop ? draft.normallyOpen : undefined
    });
    if (problem) setError(problem);
  }

  return (
    <Modal onClose={onClose} onSubmit={submit}>
      <h3>Edit RMU: {rmuName}</h3>
      <p className="m">{fedBoards.length ? `Feeds ${fedBoards.join(', ')}.` : 'Feeds no transformer yet.'}</p>
      <div className="form-kv">
        <h4 className="kv-head">Arrangement</h4>
        <label>
          Name
          <input
            autoFocus
            value={draft.name}
            onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setError(undefined); }}
          />
        </label>
        <label>
          Configuration
          <select
            value={draft.config ?? ''}
            onChange={(e) => {
              const cfg = e.target.value || undefined;
              const nextCanNop = (cfg ? rmuWays(cfg).ring : 2) >= 2;
              setDraft({ ...draft, config: cfg, ...(!nextCanNop ? { normallyOpen: undefined } : {}) });
              setError(undefined);
            }}
          >
            <option value="">—</option>
            {configOptions.map((c) => {
              const few = rmuWays(c).tOff < used;
              return (
                <option key={c} value={c} disabled={few && c !== initialConfig}>
                  {few ? `${c} (too few tee-offs)` : c}
                </option>
              );
            })}
          </select>
        </label>
        <label>
          Substation
          <select
            value={draft.substation ?? ''}
            onChange={(e) => { setDraft({ ...draft, substation: e.target.value || undefined }); setError(undefined); }}
          >
            <option value="">—</option>
            {substations.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {loops.length > 0 && (
          <label>
            Loop
            <select
              value={draft.loopId ?? ''}
              onChange={(e) => { setDraft({ ...draft, loopId: e.target.value || undefined }); setError(undefined); }}
            >
              <option value="">—</option>
              {loops.map((lp) => <option key={lp.id} value={lp.id}>{lp.name}</option>)}
            </select>
          </label>
        )}
        {canNop && (
          <label>
            Normally open
            <select
              value={byAlternate ? '' : draft.normallyOpen ?? ''}
              disabled={byAlternate}
              title={byAlternate ? 'Set by the alternate feeder' : undefined}
              onChange={(e) => { setDraft({ ...draft, normallyOpen: (e.target.value || undefined) as Rmu['normallyOpen'] }); setError(undefined); }}
            >
              <option value="">—</option>
              {RMU_NORMALLY_OPEN.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        )}

        <h4 className="kv-head">Ratings &amp; protection</h4>
        <label>
          Rated voltage (kV)
          <select
            value={draft.ratedKv ?? ''}
            onChange={(e) => { setDraft({ ...draft, ratedKv: e.target.value ? Number(e.target.value) : undefined }); setError(undefined); }}
          >
            <option value="">—</option>
            {RMU_RATED_KVS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label>
          Rated current (A)
          <input
            inputMode="decimal"
            placeholder="e.g. 630"
            value={ratedAText}
            onChange={(e) => { setRatedAText(e.target.value); setError(undefined); }}
          />
        </label>
        <label>
          Short-time rating Ik (kA)
          <input
            inputMode="decimal"
            placeholder="e.g. 21"
            value={ikKaText}
            onChange={(e) => { setIkKaText(e.target.value); setError(undefined); }}
          />
        </label>
        <label>
          Short-time duration (s)
          <select
            value={draft.ikDurationS ?? ''}
            onChange={(e) => { setDraft({ ...draft, ikDurationS: e.target.value ? (Number(e.target.value) as 1 | 3) : undefined }); setError(undefined); }}
          >
            <option value="">—</option>
            {RMU_IK_DURATIONS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label>
          Insulation
          <select
            value={draft.insulation ?? ''}
            onChange={(e) => { setDraft({ ...draft, insulation: (e.target.value || undefined) as Rmu['insulation'] }); setError(undefined); }}
          >
            <option value="">—</option>
            {RMU_INSULATIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label>
          Tee-off protection
          <select
            value={draft.tOff ?? ''}
            onChange={(e) => {
              const next = (e.target.value || undefined) as Rmu['tOff'];
              setDraft({ ...draft, tOff: next, ...(next !== 'fuse' ? { fuseA: undefined } : {}) });
              if (next !== 'fuse') setFuseAText('');
              setError(undefined);
            }}
          >
            <option value="">—</option>
            {RMU_TOFFS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {draft.tOff === 'fuse' && (
          <label>
            Fuse rating (A)
            <input
              inputMode="decimal"
              placeholder="e.g. 100"
              value={fuseAText}
              onChange={(e) => { setFuseAText(e.target.value); setError(undefined); }}
            />
          </label>
        )}
        <label>
          Owner
          <select
            value={draft.owner ?? ''}
            onChange={(e) => { setDraft({ ...draft, owner: (e.target.value || undefined) as Rmu['owner'] }); setError(undefined); }}
          >
            <option value="">—</option>
            {RMU_OWNERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="modal-actions">
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save changes</button>
      </div>
    </Modal>
  );
}
