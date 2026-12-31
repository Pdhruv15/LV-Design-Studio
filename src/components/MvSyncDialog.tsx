import { useState, type FormEvent } from 'react';
import type { MvSyncCubicle, MvSyncCubicleType, Project } from '../types';
import {
  SYNC_BREAKER_A,
  SYNC_BREAKER_KA,
  SYNC_CT_PRIMARY_A,
  syncSets,
  type SyncCubicleRow,
  type SyncPanelResult
} from '../calc/mvSyncPanel';
import { moveToSection, patchCubicle } from '../model/mvSyncEdit';
import {
  EDITABLE_SYNC_TYPES,
  OUTGOING_TARGETS,
  SYNC_CABLE_SIZES,
  SYNC_CHECK_LABELS,
  SYNC_TYPE_LABELS,
  syncSetLabel,
  typeChange,
  vtRatioOf
} from '../docs/mvSyncSheet';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { numberOf, useSaveShortcut } from './MvEditDialogs';
import { Modal, type NumRule } from './ui';

/** Edit window for one cubicle of an MV synchronising panel. Suggested values appear as placeholders or
 * "(suggested)" options, never as typed values, so saving without changes returns the exact same Project object. */

const FIXED_TYPES: ReadonlySet<MvSyncCubicleType> = new Set(['bus-section', 'bus-riser']);

const RULES: Record<string, NumRule> = {
  kva: { min: 0, minExclusive: true, unit: 'kVA' },
  pf: { min: 0.1, max: 1 },
  amps: { min: 0, minExclusive: true, unit: 'A' },
  lengthM: { min: 0, unit: 'm' }
};

/** The protection functions offered as ticks; others typed in the grid's cell are listed after them. */
const RELAYS: [string, string][] = [
  ['25', 'synchronising check'], ['27/59', 'under and over voltage'], ['81', 'frequency'], ['32R', 'reverse power'], ['40', 'loss of excitation'],
  ['46', 'unbalanced current'], ['50/51', 'overcurrent'], ['51N', 'earth fault, time delayed'], ['50N/51N', 'earth fault']
];

const show = (v?: number) => (v === undefined ? '' : String(v));
const sameRelays = (a?: string[], b?: string[]) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

export default function MvSyncDialog({
  project,
  panelId,
  result,
  row,
  onSave,
  onClose
}: {
  project: Project;
  panelId: string;
  result: SyncPanelResult;
  row: SyncCubicleRow;
  onSave: (next: Project, message: string) => void;
  onClose: () => void;
}) {
  const c = row.cubicle;
  const sets = syncSets(project, result.panel.gridSourceId);
  const vtRatio = vtRatioOf(result.kv);
  const initSetKey = c.sourceId ? `${c.sourceId}#${c.setNo ?? 1}` : '';

  const [d, setD] = useState({
    name: c.name ?? '',
    type: c.type,
    section: c.section,
    setKey: initSetKey,
    toMode: (c.toSection ?? 'other') as 'A' | 'B' | 'both' | 'other',
    toName: c.toName ?? '',
    toKva: show(c.toKva),
    toDemandKva: show(c.toDemandKva),
    toPf: show(c.toPf),
    breakerA: show(c.breakerA),
    breakerKa: show(c.breakerKa),
    ctPrimaryA: show(c.ctPrimaryA),
    ctSecondaryA: c.ctSecondaryA !== undefined ? String(c.ctSecondaryA) : '',
    vt: c.vt === undefined ? '' : c.vt ? 'yes' : 'no',
    cableMm2: show(c.cableMm2),
    cableMetal: c.cableMetal ?? '',
    cableRatedA: show(c.cableRatedA),
    lengthM: show(c.lengthM),
    relays: c.relays,
    syncCheck: c.syncCheck ?? '',
    interlock: c.interlock ?? '',
    remarks: c.remarks ?? ''
  });
  const type = d.type;
  // Suggestions are worked out for the saved type.
  const same = type === c.type;
  const isRiser = type === 'bus-riser';
  const isFixed = FIXED_TYPES.has(type);
  const hasBreaker = type === 'generator' || type === 'outgoing' || type === 'bus-section' || type === 'spare';
  const hasCt = type === 'generator' || type === 'outgoing' || type === 'bus-section';
  const hasCable = type === 'generator' || type === 'outgoing';
  const hasVt = !isRiser;
  const hasRelays = !isRiser;
  const hasSyncCheck = !isRiser && type !== 'bus-vt';
  const hasInterlock = !isRiser;
  const [problems, setProblems] = useState<string[]>([]);
  const form = useSaveShortcut();
  const set = (patch: Partial<typeof d>) => { setD((prev) => ({ ...prev, ...patch })); setProblems([]); };

  function submit(e: FormEvent) {
    e.preventDefault();
    const toKva = type === 'outgoing' && d.toMode === 'other' ? numberOf(d.toKva, RULES.kva, 'Rated kVA') : {};
    const toDemandKva = type === 'outgoing' && d.toMode === 'other' ? numberOf(d.toDemandKva, RULES.kva, 'Demand kVA') : {};
    const toPf = type === 'outgoing' && d.toMode === 'other' ? numberOf(d.toPf, RULES.pf, 'Power factor') : {};
    const cableRatedA = hasCable ? numberOf(d.cableRatedA, RULES.amps, 'Cable current rating') : {};
    const lengthM = hasCable ? numberOf(d.lengthM, RULES.lengthM, 'Length') : {};
    const errors = [toKva, toDemandKva, toPf, cableRatedA, lengthM].flatMap((r) => (r.error ? [r.error] : []));
    if (errors.length) { setProblems(errors); return; }

    type CubiclePatch = Partial<Omit<MvSyncCubicle, 'id'>>;
    const patch: CubiclePatch = same ? {} : typeChange(type);
    const put = <K extends keyof CubiclePatch>(k: K, val: CubiclePatch[K]) => {
      if (k === 'relays') {
        if (!sameRelays(c.relays, val as string[] | undefined)) patch.relays = val as string[] | undefined;
      } else if (c[k] !== val) {
        patch[k] = val;
      }
    };

    put('name', d.name.trim() || undefined);

    if (type === 'generator' && d.setKey !== initSetKey) {
      if (!d.setKey) {
        put('sourceId', undefined);
        put('setNo', undefined);
      } else {
        const found = sets.find((s) => s.key === d.setKey);
        if (found) {
          put('sourceId', found.sourceId);
          put('setNo', found.setNo);
        }
      }
    }

    if (type === 'outgoing') {
      if (d.toMode === 'other') {
        put('toSection', undefined);
        put('toName', d.toName.trim() || undefined);
        put('toKva', toKva.value);
        put('toDemandKva', toDemandKva.value);
        put('toPf', toPf.value);
      } else {
        put('toSection', d.toMode);
        put('toName', undefined);
        put('toKva', undefined);
        put('toDemandKva', undefined);
        put('toPf', undefined);
      }
    }

    if (hasBreaker) {
      put('breakerA', d.breakerA ? Number(d.breakerA) : undefined);
      put('breakerKa', d.breakerKa ? Number(d.breakerKa) : undefined);
    }

    if (hasCt) {
      put('ctPrimaryA', d.ctPrimaryA ? Number(d.ctPrimaryA) : undefined);
      put('ctSecondaryA', d.ctSecondaryA === '1' ? 1 : d.ctSecondaryA === '5' ? 5 : undefined);
    }

    if (hasVt) {
      put('vt', d.vt === '' ? undefined : d.vt === 'yes');
    }

    if (hasCable) {
      put('cableMm2', d.cableMm2 ? Number(d.cableMm2) : undefined);
      put('cableMetal', d.cableMetal === 'cu' || d.cableMetal === 'al' ? d.cableMetal : undefined);
      put('cableRatedA', cableRatedA.value);
      put('lengthM', lengthM.value);
    }

    if (hasRelays) put('relays', d.relays);

    if (hasSyncCheck) {
      put('syncCheck', d.syncCheck ? (d.syncCheck as NonNullable<MvSyncCubicle['syncCheck']>) : undefined);
    }

    if (hasInterlock) {
      const trimmed = d.interlock.trim();
      put('interlock', !trimmed || trimmed === '—' ? undefined : trimmed);
    }

    put('remarks', d.remarks.trim() || undefined);

    const sectionChanged = !isFixed && result.sectionsCount === 2 && d.section !== c.section;
    const hasFieldChange = Object.keys(patch).length > 0;
    if (!sectionChanged && !hasFieldChange) {
      onClose();
      return;
    }

    let next = project;
    if (sectionChanged) next = moveToSection(next, panelId, c.id, d.section);
    if (hasFieldChange) next = patchCubicle(next, panelId, c.id, patch);
    onSave(next, `Updated ${row.no} ${patch.name ?? row.name} (undo with ⌘Z)`);
  }

  const ticked = d.relays ?? (same && !c.relays ? row.relays : []);
  const relayOptions: [string, string][] = [...RELAYS, ...ticked.filter((x) => !RELAYS.some(([code]) => code === x)).map((x): [string, string] => [x, ''])];
  const toggleRelay = (code: string) => set({ relays: ticked.includes(code) ? ticked.filter((x) => x !== code) : relayOptions.map(([x]) => x).filter((x) => x === code || ticked.includes(x)) });

  const breakerAOpts = c.breakerA !== undefined && !(SYNC_BREAKER_A as readonly number[]).includes(c.breakerA)
    ? [c.breakerA, ...SYNC_BREAKER_A]
    : [...SYNC_BREAKER_A];
  const breakerKaOpts = c.breakerKa !== undefined && !(SYNC_BREAKER_KA as readonly number[]).includes(c.breakerKa)
    ? [c.breakerKa, ...SYNC_BREAKER_KA]
    : [...SYNC_BREAKER_KA];
  const ctPrimaryOpts = c.ctPrimaryA !== undefined && !(SYNC_CT_PRIMARY_A as readonly number[]).includes(c.ctPrimaryA)
    ? [c.ctPrimaryA, ...SYNC_CT_PRIMARY_A]
    : [...SYNC_CT_PRIMARY_A];
  const cableOpts = c.cableMm2 !== undefined && !(SYNC_CABLE_SIZES as readonly number[]).includes(c.cableMm2)
    ? [c.cableMm2, ...SYNC_CABLE_SIZES]
    : [...SYNC_CABLE_SIZES];

  return (
    <Modal onClose={onClose} onSubmit={submit} boxRef={form} className="modal row-edit" label={`Edit panel ${row.no}: ${row.name}`}>
      <h3>Edit panel {row.no}: {row.name}</h3>
      <p className="m">Changes apply on Save.</p>
      <div className="ce-grid">
        <h4 className="kv-head">Panel</h4>
        <label className="ce-ro">No.<output>{row.no}</output></label>
        <label>
          Name
          <input autoFocus value={d.name} placeholder={row.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        {isFixed ? <label className="ce-ro">Type<output>{SYNC_TYPE_LABELS[type]}</output></label> : (
          <label>
            Type
            <select value={type} onChange={(e) => set({ type: e.target.value as MvSyncCubicleType })}>
              {EDITABLE_SYNC_TYPES.map((t) => <option key={t} value={t}>{SYNC_TYPE_LABELS[t]}</option>)}
            </select>
          </label>
        )}
        {!isFixed && result.sectionsCount === 2 && (
          <label>
            Section
            <select value={d.section} onChange={(e) => set({ section: e.target.value === 'B' ? 'B' : 'A' })}>
              <option value="A">A</option>
              <option value="B">B</option>
            </select>
          </label>
        )}

        {type === 'generator' && (
          <label>
            Set
            <select value={d.setKey} onChange={(e) => set({ setKey: e.target.value })}>
              <option value="">—</option>
              {d.setKey && !sets.some((s) => s.key === d.setKey) && <option value={d.setKey}>{c.sourceId}</option>}
              {sets.map((s) => <option key={s.key} value={s.key}>{syncSetLabel(s)}</option>)}
            </select>
          </label>
        )}

        {type === 'outgoing' && (
          <>
            <label>
              To
              <select value={d.toMode} onChange={(e) => set({ toMode: e.target.value as 'A' | 'B' | 'both' | 'other' })}>
                <option value="A">{OUTGOING_TARGETS[0]}</option>
                <option value="B">{OUTGOING_TARGETS[1]}</option>
                <option value="both">{OUTGOING_TARGETS[2]}</option>
                <option value="other">{OUTGOING_TARGETS[3]}</option>
              </select>
            </label>
            {d.toMode === 'other' && (
              <>
                <label>
                  Load name
                  <input value={d.toName} placeholder="—" onChange={(e) => set({ toName: e.target.value })} />
                </label>
                <label>
                  Rated kVA
                  <input inputMode="decimal" value={d.toKva} placeholder="—" onChange={(e) => set({ toKva: e.target.value })} />
                </label>
                <label>
                  Demand kVA
                  <input inputMode="decimal" value={d.toDemandKva} placeholder="—" onChange={(e) => set({ toDemandKva: e.target.value })} />
                </label>
                <label>
                  Power factor
                  <input inputMode="decimal" value={d.toPf} placeholder="0.9" onChange={(e) => set({ toPf: e.target.value })} />
                </label>
              </>
            )}
          </>
        )}

        {same && (type === 'generator' || type === 'outgoing') && <>
          {!(type === 'outgoing' && d.toMode === 'other') && <>
            <label className="ce-ro">Rated kVA<output>{row.ratedKva !== undefined ? fmt(row.ratedKva, 0) : '—'}</output></label>
            <label className="ce-ro">Demand kVA<output>{row.demandKva !== undefined ? fmt(row.demandKva, 0) : '—'}</output></label>
          </>}
          <label className="ce-ro">Current A<output>{row.currentA !== undefined ? fmt(row.currentA, 1) : '—'}</output></label>
        </>}
        <label className="ce-wide">
          Remarks
          <input value={d.remarks} placeholder="—" onChange={(e) => set({ remarks: e.target.value })} />
        </label>

        {hasBreaker && (
          <>
            <h4 className="kv-head">{hasCable ? 'Breaker and cable' : 'Circuit breaker'}</h4>
            <label>
              Breaker A
              <select value={d.breakerA} onChange={(e) => set({ breakerA: e.target.value })}>
                <option value="">{same && d.breakerA === '' && row.breakerA !== undefined ? `${row.breakerA} A (suggested)` : 'Suggested'}</option>
                {breakerAOpts.map((a) => <option key={a} value={String(a)}>{a} A</option>)}
              </select>
            </label>
            <label>
              Breaking capacity kA
              <select value={d.breakerKa} onChange={(e) => set({ breakerKa: e.target.value })}>
                <option value="">{same && d.breakerKa === '' && row.breakerKa !== undefined ? `${fmtUpTo(row.breakerKa, 1)} kA (suggested)` : 'Suggested'}</option>
                {breakerKaOpts.map((ka) => <option key={ka} value={String(ka)}>{fmtUpTo(ka, 1)} kA</option>)}
              </select>
            </label>
          </>
        )}

        {(hasCt || hasVt) && (
          <>
            {!hasBreaker && <h4 className="kv-head">Instruments</h4>}
            {hasCt && (
              <>
                <label>
                  CT primary
                  <select value={d.ctPrimaryA} onChange={(e) => set({ ctPrimaryA: e.target.value })}>
                    <option value="">{same && d.ctPrimaryA === '' && row.ctPrimaryA !== undefined ? `${row.ctPrimaryA} A (suggested)` : 'Suggested'}</option>
                    {ctPrimaryOpts.map((a) => <option key={a} value={String(a)}>{a} A</option>)}
                  </select>
                </label>
                <label>
                  CT secondary
                  <select value={d.ctSecondaryA} onChange={(e) => set({ ctSecondaryA: e.target.value })}>
                    <option value="">{same && d.ctSecondaryA === '' && row.ctSecondaryA !== undefined ? `${row.ctSecondaryA} A (suggested)` : 'Suggested'}</option>
                    <option value="1">1 A</option>
                    <option value="5">5 A</option>
                  </select>
                </label>
              </>
            )}
            {hasVt && (
              <label>
                VT
                <select value={d.vt} onChange={(e) => set({ vt: e.target.value })}>
                  <option value="">{same && d.vt === '' ? `${row.vt ? vtRatio : '—'} (suggested)` : 'Suggested'}</option>
                  <option value="yes">{vtRatio}</option>
                  <option value="no">—</option>
                </select>
              </label>
            )}
          </>
        )}

        {hasCable && (
          <>
            <label>
              Cable size
              <select value={d.cableMm2} onChange={(e) => set({ cableMm2: e.target.value })}>
                <option value="">{same && d.cableMm2 === '' && row.cableMm2 !== undefined ? `${row.cableMm2} mm² (suggested)` : 'Suggested'}</option>
                {cableOpts.map((s) => <option key={s} value={String(s)}>{s} mm²</option>)}
              </select>
            </label>
            <label>
              Cable metal
              <select value={d.cableMetal} onChange={(e) => set({ cableMetal: e.target.value })}>
                <option value="">{same && d.cableMetal === '' && row.cableMetal ? `${row.cableMetal === 'al' ? 'Al' : 'Cu'} (suggested)` : 'Suggested'}</option>
                <option value="cu">Cu</option>
                <option value="al">Al</option>
              </select>
            </label>
            <label>
              Cable current rating A
              <input inputMode="decimal" value={d.cableRatedA} placeholder="From the maker" title="From the cable maker's data, after derating" onChange={(e) => set({ cableRatedA: e.target.value })} />
            </label>
            <label>
              Length m
              <input inputMode="decimal" value={d.lengthM} placeholder="—" onChange={(e) => set({ lengthM: e.target.value })} />
            </label>
          </>
        )}

        {(hasRelays || hasSyncCheck || hasInterlock) && (
          <>
            <h4 className="kv-head">Protection and control</h4>
            {hasRelays && (
              <div className="ce-wide" role="group" aria-label="Relay functions" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', alignItems: 'center' }}>
                <span className="m">Relay functions{d.relays === undefined ? ' (suggested)' : ''}</span>
                {relayOptions.map(([code, text]) => (
                  <label key={code} className="row">
                    <input type="checkbox" checked={ticked.includes(code)} onChange={() => toggleRelay(code)} />
                    <span><b>{code}</b> {text}</span>
                  </label>
                ))}
                {d.relays !== undefined && <button type="button" className="chip" onClick={() => set({ relays: undefined })}>Suggested</button>}
              </div>
            )}
            {hasSyncCheck && (
              <label>
                Sync check
                <select value={d.syncCheck} onChange={(e) => set({ syncCheck: e.target.value })}>
                  <option value="">{same && d.syncCheck === '' ? `${SYNC_CHECK_LABELS[row.syncCheck]} (suggested)` : 'Suggested'}</option>
                  <option value="auto-dead-or-step">{SYNC_CHECK_LABELS['auto-dead-or-step']}</option>
                  <option value="auto-in-step">{SYNC_CHECK_LABELS['auto-in-step']}</option>
                  <option value="manual">{SYNC_CHECK_LABELS.manual}</option>
                  <option value="none">—</option>
                </select>
              </label>
            )}
            {hasInterlock && (
              <label>
                Interlock
                <input value={d.interlock} placeholder="—" onChange={(e) => set({ interlock: e.target.value })} />
              </label>
            )}
          </>
        )}
      </div>

      {same && row.checks.length > 0 && (
        <div>
          {row.checks.map((ck, i) => (
            <p key={i} className={ck.status === 'info' ? 'm' : ck.status} style={{ margin: '2px 0' }}>
              <b>{ck.label}:</b> {ck.text}
            </p>
          ))}
        </div>
      )}

      {problems.map((p) => <p key={p} className="bad" role="alert">{p}</p>)}

      <div className="modal-actions">
        <span className="sp" />
        <button type="button" className="chip" onClick={onClose}>Cancel</button>
        <button type="submit" className="chip primary">Save</button>
      </div>
    </Modal>
  );
}
