import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { MvSource, Project, Rmu } from '../types';
import { removeRmu } from '../model/mvGrow';
import { removeMvSource } from '../model/hvSupply';
import {
  GEN_RULES, TX_RULES, applyGenDraft, applySubstationDraft, applyTxDraft, genDraftOf, removeTransformer, substationDraftOf, txDraftOf,
  type EditResult, type GenDraft, type SubstationDraft, type TxDraft
} from '../model/mvEdit';
import { saveRmu } from '../model/rmuEdit';
import { withAlternates } from '../model/mvPrimary';
import { deleteSubstation, rmuChoiceText, rmuChoices, substationNames, substationRows } from '../model/substations';
import { mainBoards, txSizeOptions, txTag } from '../model/transformers';
import { txUnits } from '../model/earthingPlan';
import { fmtFixed as fmt } from '../util/format';
import { duplicateMvSource, toggleMvSourceOff } from '../model/mvEdit';
import type { MvMenuItem } from './MvMenu';
import RmuEditForm from './RmuEditForm';
import { Modal, checkNumber, type NumRule } from './ui';

/** The edit windows of the MV side (proposal 2026-12-17): a labelled form each, Save (Ctrl/⌘ + Enter) applies every change
 * as one undo step, Cancel (Esc) changes nothing. */

/** Ctrl or ⌘ + Enter saves, from any field. */
export function useSaveShortcut() {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); el.requestSubmit(); } };
    el.addEventListener('keydown', on);
    return () => el.removeEventListener('keydown', on);
  }, []);
  return ref;
}

/** A number typed as text; blank is allowed unless `required`. */
export function numberOf(text: string, rule: NumRule, label: string, required = false): { value?: number; error?: string } {
  if (!text.trim()) return required ? { error: `${label}: enter a number` } : {};
  const r = checkNumber(text, rule);
  return r.error ? { error: `${label}: ${r.error.charAt(0).toLowerCase()}${r.error.slice(1)}` } : { value: r.value };
}
const show = (v?: number) => (v === undefined ? '' : String(v));

function Actions({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-actions">
      <span className="sp" />
      <button type="button" className="chip" onClick={onClose}>Cancel</button>
      <button type="submit" className="chip primary">Save</button>
    </div>
  );
}
const Problems = ({ list }: { list: string[] }) => <>{list.map((p) => <p key={p} className="bad" role="alert">{p}</p>)}</>;

// ---- Substation ----------------------------------------------------------------------------------------------------

export function EditSubstationDialog({ project, name, onSave, onClose }: { project: Project; name: string; onSave: (d: SubstationDraft) => string | undefined; onClose: () => void }) {
  const [draft, setDraft] = useState(() => substationDraftOf(project, name));
  const [problem, setProblem] = useState<string>();
  const form = useSaveShortcut();
  const row = substationRows(project).find((r) => r.name.trim().toLowerCase() === name.trim().toLowerCase());
  const loops = project.mvLoops ?? [];
  const boards = new Map(project.boards.map((b) => [b.id, b]));
  function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(onSave(draft));
  }
  return (
    <Modal onClose={onClose} onSubmit={submit} boxRef={form} className="modal" label={`Edit substation ${name}`}>
      <h3>Edit substation: {name}</h3>
      <p className="m">Changes apply on Save.</p>
      <div className="form-kv">
        <h4 className="kv-head">Substation</h4>
        <label>Name<input autoFocus value={draft.name} onChange={(e) => { setDraft({ ...draft, name: e.target.value }); setProblem(undefined); }} /></label>
        {loops.length > 0 && (
          <label>Loop<select value={draft.loopId ?? ''} onChange={(e) => setDraft({ ...draft, loopId: e.target.value || undefined })}>
            <option value="">None</option>{loops.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></label>
        )}
        <label>Room / building<input value={draft.building} onChange={(e) => setDraft({ ...draft, building: e.target.value })} /></label>
        <h4 className="kv-head">RMUs</h4>
        {row?.rmus.length ? row.rmus.map((m) => <div key={m.name} className="m" style={{ gridColumn: '1 / -1' }}>{[m.name, m.config].filter(Boolean).join(' · ')}</div>) : <div className="m" style={{ gridColumn: '1 / -1' }}>None</div>}
        <h4 className="kv-head">Transformers</h4>
        {row?.transformers.length
          ? row.transformers.map((id) => <div key={id} className="m" style={{ gridColumn: '1 / -1' }}>{[txTag(project, id) ?? id, boards.get(id)?.sourceKva ? `${fmt(boards.get(id)!.sourceKva!, 0)} kVA` : '—', id].join(' · ')}</div>)
          : <div className="m" style={{ gridColumn: '1 / -1' }}>None</div>}
      </div>
      {problem && <Problems list={[problem]} />}
      <Actions onClose={onClose} />
    </Modal>
  );
}

// ---- Transformer ---------------------------------------------------------------------------------------------------

export function EditTransformerDialog({ project, id, onSave, onClose }: { project: Project; id: string; onSave: (d: TxDraft) => string | undefined; onClose: () => void }) {
  const was = txDraftOf(project, id)!;
  const [t, setT] = useState({ kva: show(was.kva || undefined), zPct: show(was.zPct), xr: show(was.xr), vector: was.vectorGroup, primaryKv: show(was.primaryKv), tapPct: show(was.tapPct), substation: was.substation, rmu: was.rmu });
  const [problems, setProblems] = useState<string[]>([]);
  const form = useSaveShortcut();
  const set = (patch: Partial<typeof t>) => { setT({ ...t, ...patch }); setProblems([]); };
  const units = txUnits(project);
  const choices = rmuChoices(project, id, units);
  const tag = txTag(project, id) ?? id;
  function submit(e: FormEvent) {
    e.preventDefault();
    const kva = numberOf(t.kva, TX_RULES.kva, 'Rating', true), z = numberOf(t.zPct, TX_RULES.zPct, 'Impedance'), xr = numberOf(t.xr, TX_RULES.xr, 'X/R');
    const kv = numberOf(t.primaryKv, TX_RULES.primaryKv, 'Primary kV'), tap = numberOf(t.tapPct, TX_RULES.tapPct, 'Tap');
    const errors = [kva, z, xr, kv, tap].flatMap((r) => (r.error ? [r.error] : []));
    if (errors.length) { setProblems(errors); return; }
    const p = onSave({ kva: kva.value!, zPct: z.value, xr: xr.value, vectorGroup: t.vector, primaryKv: kv.value, tapPct: tap.value, substation: t.substation.trim(), rmu: t.rmu });
    setProblems(p ? [p] : []);
  }
  return (
    <Modal onClose={onClose} onSubmit={submit} boxRef={form} className="modal" label={`Edit transformer ${tag}`}>
      <h3>Edit transformer: {tag} · {id}</h3>
      <p className="m">Changes apply on Save.</p>
      <div className="form-kv">
        <h4 className="kv-head">Rating</h4>
        <label>Rating kVA<input autoFocus inputMode="decimal" value={t.kva} aria-invalid={problems.some((p) => p.startsWith('Rating')) || undefined} onChange={(e) => set({ kva: e.target.value })} /></label>
        <label>Market size<select aria-label="Market size" value="" onChange={(e) => e.target.value && set({ kva: e.target.value })}>
          <option value="">Choose…</option>{txSizeOptions(project, was.kva || undefined).map((k) => <option key={k} value={k}>{k} kVA</option>)}
        </select></label>
        <h4 className="kv-head">Electrical</h4>
        <label>Impedance %<input inputMode="decimal" value={t.zPct} onChange={(e) => set({ zPct: e.target.value })} /></label>
        <label>X/R<input inputMode="decimal" value={t.xr} placeholder="5" onChange={(e) => set({ xr: e.target.value })} /></label>
        <label>Vector group<input value={t.vector} placeholder="Dyn11" onChange={(e) => set({ vector: e.target.value })} /></label>
        <label>Primary kV<input inputMode="decimal" value={t.primaryKv} placeholder="grid voltage" onChange={(e) => set({ primaryKv: e.target.value })} /></label>
        <label>Tap %<input inputMode="decimal" value={t.tapPct} placeholder="0" onChange={(e) => set({ tapPct: e.target.value })} /></label>
        <h4 className="kv-head">Place</h4>
        <label>Substation<input list="mv-edit-substations" value={t.substation} placeholder="—" onChange={(e) => set({ substation: e.target.value })} /></label>
        <datalist id="mv-edit-substations">{substationNames(project).map((n) => <option key={n} value={n} />)}</datalist>
        <label>RMU<select value={t.rmu} onChange={(e) => set({ rmu: e.target.value })}>
          <option value="">—</option>
          {choices.map((c) => <option key={c.name} value={c.name} disabled={c.full && !c.grow && !c.current}>{rmuChoiceText(c)}</option>)}
          <option value="+">New RMU (starts as RRT)</option>
        </select></label>
      </div>
      {problems.length > 0 && <Problems list={problems} />}
      <Actions onClose={onClose} />
    </Modal>
  );
}

// ---- Generator and other MV sources --------------------------------------------------------------------------------

const KIND_LABEL: Record<MvSource['kind'], string> = { generator: 'Genset', pv: 'PV', wind: 'Wind', battery: 'BESS', other: 'Other' };

export function EditGeneratorDialog({ project, source, onSave, onClose }: { project: Project; source: MvSource; onSave: (d: GenDraft) => string | undefined; onClose: () => void }) {
  const was = genDraftOf(source);
  const rotating = source.kind === 'generator';
  const [g, setG] = useState({
    name: was.name, kva: show(was.kva), units: show(was.units), nPlusOne: was.nPlusOne, ratedPf: show(was.ratedPf), xd: show(was.xdPct), xdT: show(was.xdTransientPct), xr: show(was.xr),
    section: was.section, off: was.off, step: !!was.stepUp, suKva: show(was.stepUp?.kva), suZ: show(was.stepUp?.zPct), suXr: show(was.stepUp?.xr), suKv: show(was.stepUp?.lvKv)
  });
  const [problems, setProblems] = useState<string[]>([]);
  const form = useSaveShortcut();
  const set = (patch: Partial<typeof g>) => { setG({ ...g, ...patch }); setProblems([]); };
  function submit(e: FormEvent) {
    e.preventDefault();
    const kva = numberOf(g.kva, GEN_RULES.kva, 'Rating', true), units = numberOf(g.units, GEN_RULES.units, 'Sets', true);
    const ratedPf = rotating ? numberOf(g.ratedPf, GEN_RULES.ratedPf, 'Rated power factor') : {};
    const xd = rotating ? numberOf(g.xd, GEN_RULES.xdPct, 'X″d') : {}, xdT = rotating ? numberOf(g.xdT, GEN_RULES.xdPct, 'X′d') : {}, xr = rotating ? numberOf(g.xr, GEN_RULES.xr, 'X/R') : {};
    const su = g.step ? [numberOf(g.suKva, GEN_RULES.kva, 'Step-up kVA', true), numberOf(g.suZ, GEN_RULES.zPct, 'Step-up Z', true), numberOf(g.suXr, GEN_RULES.xr, 'Step-up X/R'), numberOf(g.suKv, GEN_RULES.lvKv, 'Step-up LV kV', true)] : [];
    const errors = [kva, units, ratedPf, xd, xdT, xr, ...su].flatMap((r) => (r.error ? [r.error] : []));
    if (errors.length) { setProblems(errors); return; }
    const p = onSave({
      name: g.name, kva: kva.value!, units: units.value!, nPlusOne: g.nPlusOne, ratedPf: ratedPf.value, xdPct: xd.value, xdTransientPct: xdT.value, xr: xr.value, section: g.section, off: g.off,
      ...(g.step ? { stepUp: { kva: su[0].value!, zPct: su[1].value!, ...(su[2].value ? { xr: su[2].value } : {}), lvKv: su[3].value! } } : {})
    });
    setProblems(p ? [p] : []);
  }
  const startStep = (on: boolean) => set(on
    ? { step: true, suKva: g.suKva || g.kva, suZ: g.suZ || '6', suKv: g.suKv || String(+(project.voltageV / 1000).toFixed(3)) }
    : { step: false });
  return (
    <Modal onClose={onClose} onSubmit={submit} boxRef={form} className="modal" label={`Edit ${rotating ? 'generator' : 'MV source'} ${source.name}`}>
      <h3>Edit {rotating ? 'generator' : 'MV source'}: {source.name}</h3>
      <p className="m">Changes apply on Save.</p>
      <div className="form-kv">
        <h4 className="kv-head">Source</h4>
        <label>Name<input autoFocus value={g.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Kind<output>{KIND_LABEL[source.kind]}</output></label>
        <label>kVA per set<input inputMode="decimal" value={g.kva} onChange={(e) => set({ kva: e.target.value })} /></label>
        <label>Sets<input inputMode="numeric" value={g.units} onChange={(e) => set({ units: e.target.value })} /></label>
        {rotating && <label>N+1 standby<input type="checkbox" checked={g.nPlusOne} onChange={(e) => set({ nPlusOne: e.target.checked })} /></label>}
        {rotating && <label>Rated power factor<input inputMode="decimal" value={g.ratedPf} placeholder="0.8" onChange={(e) => set({ ratedPf: e.target.value })} /></label>}
        <label>Bus section<select value={g.section} onChange={(e) => set({ section: e.target.value === 'B' ? 'B' : 'A' })}><option value="A">A</option><option value="B">B</option></select></label>
        <label>Out of service<input type="checkbox" checked={g.off} onChange={(e) => set({ off: e.target.checked })} /></label>
        {rotating && <>
          <h4 className="kv-head">Reactance</h4>
          <label>X″d %<input inputMode="decimal" value={g.xd} placeholder="15" onChange={(e) => set({ xd: e.target.value })} /></label>
          <label>X′d %<input inputMode="decimal" value={g.xdT} placeholder="—" onChange={(e) => set({ xdT: e.target.value })} /></label>
          <label>X/R<input inputMode="decimal" value={g.xr} placeholder="—" onChange={(e) => set({ xr: e.target.value })} /></label>
        </>}
        <h4 className="kv-head">Step-up transformer</h4>
        <label>Step-up transformer<input type="checkbox" checked={g.step} onChange={(e) => startStep(e.target.checked)} /></label>
        {g.step && <>
          <label>kVA<input inputMode="decimal" value={g.suKva} onChange={(e) => set({ suKva: e.target.value })} /></label>
          <label>Z %<input inputMode="decimal" value={g.suZ} onChange={(e) => set({ suZ: e.target.value })} /></label>
          <label>X/R<input inputMode="decimal" value={g.suXr} placeholder="—" onChange={(e) => set({ suXr: e.target.value })} /></label>
          <label>LV kV<input inputMode="decimal" value={g.suKv} onChange={(e) => set({ suKv: e.target.value })} /></label>
        </>}
      </div>
      {problems.length > 0 && <Problems list={problems} />}
      <Actions onClose={onClose} />
    </Modal>
  );
}

// ---- Confirm -------------------------------------------------------------------------------------------------------

export function MvConfirm({ title, message, confirmLabel, onConfirm, onClose }: { title: string; message?: ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal onClose={onClose} role="alertdialog" className="modal confirm-dialog" label={title}>
      <h3>{title}</h3>
      {message && <div className="confirm-msg">{message}</div>}
      <div className="modal-actions">
        <button type="button" className="chip" autoFocus onClick={onClose}>Cancel</button>
        <button type="button" className="chip bad-btn" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}

/** The right-click menu of a generator card or an MV source row. */
export function mvSourceMenu(project: Project, id: string, onChange: (p: Project) => void, onStatus: (m: string) => void, open: (d: { kind: 'generator' | 'delete-gen'; id: string }) => void): MvMenuItem[] {
  const src = (project.mvSources ?? []).find((x) => x.id === id);
  const apply = (r: { project: Project; message: string }) => { if (r.project !== project) onChange(r.project); if (r.message) onStatus(r.message); };
  return [
    { label: 'Edit generator…', onClick: () => open({ kind: 'generator', id }) },
    { label: 'Duplicate', onClick: () => apply(duplicateMvSource(project, id)) },
    { label: src?.off ? 'In service' : 'Out of service', onClick: () => apply(toggleMvSourceOff(project, id)) },
    'separator',
    { label: 'Delete generator…', danger: true, onClick: () => open({ kind: 'delete-gen', id }) }
  ];
}

// ---- One place that opens them -------------------------------------------------------------------------------------

export type MvDlg =
  | { kind: 'substation'; name: string }
  | { kind: 'transformer'; id: string }
  | { kind: 'rmu'; name: string }
  | { kind: 'generator'; id: string }
  | { kind: 'remove-tx'; id: string }
  | { kind: 'delete-rmu'; name: string }
  | { kind: 'delete-gen'; id: string }
  | { kind: 'delete-ss'; name: string };

/** The window a menu or a double-click asked for, and what saving it does: one `onChange` and one status line. */
export function useMvDialogs({ project, onChange, onStatus, onRmuRenamed, onClose }: { project: Project; onChange: (p: Project) => void; onStatus: (m: string) => void; onRmuRenamed?: (name: string) => void; onClose?: () => void }) {
  const [dlg, setDlg] = useState<MvDlg>();
  const close = () => { setDlg(undefined); onClose?.(); };
  function commit(r: EditResult): string | undefined {
    if (r.problem) return r.problem;
    if (r.project !== project) onChange(r.project);
    if (r.message) onStatus(r.message);
    close();
    return undefined;
  }
  let node: ReactNode = null;
  if (dlg?.kind === 'substation') node = <EditSubstationDialog project={project} name={dlg.name} onClose={close} onSave={(d) => commit(applySubstationDraft(project, dlg.name, d))} />;
  else if (dlg?.kind === 'transformer' && txDraftOf(project, dlg.id)) node = <EditTransformerDialog project={project} id={dlg.id} onClose={close} onSave={(d) => commit(applyTxDraft(project, dlg.id, d))} />;
  else if (dlg?.kind === 'rmu') {
    const from = dlg.name;
    node = <RmuEditForm project={project} rmuName={from} onClose={close} onSave={(draft: Rmu) => {
      const r = saveRmu(project, from, draft);
      if (r.problem) return r.problem;
      if (r.project !== project) {
        onChange(r.project);
        onStatus(withAlternates(project, r.project, r.name !== from ? `Updated RMU ${from} → ${r.name} (undo with ⌘Z)` : `Updated ${r.name} (undo with ⌘Z)`));
        if (r.name !== from) onRmuRenamed?.(r.name);
      }
      close();
      return undefined;
    }} />;
  } else if (dlg?.kind === 'generator') {
    const s = (project.mvSources ?? []).find((x) => x.id === dlg.id);
    if (s) node = <EditGeneratorDialog project={project} source={s} onClose={close} onSave={(d) => commit(applyGenDraft(project, dlg.id, d))} />;
  } else if (dlg?.kind === 'remove-tx') {
    const b = mainBoards(project).find((x) => x.id === dlg.id);
    if (b) node = <MvConfirm title={`Remove ${txTag(project, b.id) ?? 'the transformer'} from ${b.id}?`} message="The board and its load schedule stay." confirmLabel="Remove transformer" onClose={close} onConfirm={() => commit(removeTransformer(project, dlg.id))} />;
  } else if (dlg?.kind === 'delete-rmu') {
    node = <MvConfirm title={`Delete ${dlg.name}?`} message="It feeds no transformer." confirmLabel="Delete RMU" onClose={close} onConfirm={() => { const r = removeRmu(project, dlg.name); commit({ project: r.project, message: r.message }); }} />;
  } else if (dlg?.kind === 'delete-ss') {
    node = <MvConfirm title={`Delete ${dlg.name}?`} message="It holds no RMU or transformer." confirmLabel="Delete substation" onClose={close} onConfirm={() => { const r = deleteSubstation(project, dlg.name); commit({ project: r.project, message: `Deleted ${dlg.name} (undo with ⌘Z)`, problem: r.problem }); }} />;
  } else if (dlg?.kind === 'delete-gen') {
    const s = (project.mvSources ?? []).find((x) => x.id === dlg.id);
    if (s) node = <MvConfirm title={`Delete ${s.name}?`} confirmLabel="Delete" onClose={close} onConfirm={() => commit({ project: removeMvSource(project, dlg.id), message: `Deleted ${s.name} (undo with ⌘Z)` })} />;
  }
  return { open: setDlg, node };
}
