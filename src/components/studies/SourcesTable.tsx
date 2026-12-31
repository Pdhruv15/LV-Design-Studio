import { useMemo } from 'react';
import type { Project, SourceConnection } from '../../types';
import { linkGiven, linkText, sourceCableChoices, sourceItems, linkBuswayRatings, type SourceItem } from '../../calc/sourceLinks';
import { generatorCandidates, setGenerator, shareGenerator } from '../../model/generatorSets';
import { txt } from '../../util/format';

const LINK_TYPES: { value: NonNullable<SourceConnection['type']>; label: string }[] = [
  { value: 'busway', label: 'Busbar trunking' }, { value: 'cable', label: 'Cable' }, { value: 'fire-cable', label: 'Fire-rated cable' }
];

/** A number typed in a table cell, taken on Enter or on leaving it; blank = calculated. */
function Num({ value, placeholder, label, onSet }: { value?: number; placeholder?: string; label: string; onSet: (v: number | undefined) => void }) {
  return (
    <input key={value ?? ''} className="bi-num" style={{ width: 64 }} inputMode="decimal" defaultValue={value ?? ''} placeholder={placeholder} aria-label={label}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      onBlur={(e) => {
        const t = e.target.value.trim(), v = t === '' ? undefined : +t;
        if (v === value) return;
        if (v !== undefined && !(Number.isFinite(v) && v > 0)) { e.target.value = String(value ?? ''); return; }
        onSet(v);
      }} />
  );
}

/** The generators and transformers as items of their own: breaker, connection, length and the boards they feed. */
export function SourcesTable({ project, onChange, onStatus }: { project: Project; onChange: (p: Project) => void; onStatus?: (m: string) => void }) {
  const items = useMemo(() => sourceItems(project), [project]);
  if (!items.length) return null;

  const setLink = (s: SourceItem, patch: Partial<SourceConnection>) => {
    const next: SourceConnection = { ...s.given, ...patch };
    for (const k of Object.keys(next) as (keyof SourceConnection)[]) if (next[k] === undefined) delete next[k];
    const link = Object.keys(next).length ? next : undefined;
    onChange(s.kind === 'gen' ? setGenerator(project, s.board.id, { link })
      : { ...project, boards: project.boards.map((b) => { if (b.id !== s.board.id) return b; const { sourceLink: _old, ...rest } = b; return link ? { ...rest, sourceLink: link } : rest; }) });
  };

  const size = (s: SourceItem) => {
    if (s.type === 'busway') {
      const list = linkBuswayRatings(project).filter((a) => a >= (s.breakerA ?? 0) || a === s.given.buswayA);
      return (
        <select aria-label={`${s.tag} trunking rating`} value={s.given.buswayA ?? ''} onChange={(e) => setLink(s, { buswayA: e.target.value ? +e.target.value : undefined })}>
          <option value="">{s.calculated.buswayA ? `${s.calculated.buswayA} A (calculated)` : 'None fits'}</option>
          {list.map((a) => <option key={a} value={a}>{a} A</option>)}
        </select>
      );
    }
    const text = (c: { csaMm2: number; runs: number }) => linkText({ type: 'cable', cable: c });
    const key = (c: { csaMm2: number; runs: number }) => `${c.runs}x${c.csaMm2}`, own = s.given.cable;
    const list = s.breakerA ? sourceCableChoices(project, s.kva, s.voltageV, s.given.lengthM ?? 0, s.breakerA) : [];
    if (own && !list.some((c) => key(c) === key(own))) list.push(own);
    return (
      <select aria-label={`${s.tag} cable size`} value={own ? key(own) : ''}
        onChange={(e) => setLink(s, { cable: list.find((c) => key(c) === e.target.value) })}>
        <option value="">{s.calculated.cable ? `${text(s.calculated.cable)} (calculated)` : 'None fits'}</option>
        {list.map((c) => <option key={key(c)} value={key(c)}>{text(c)}</option>)}
      </select>
    );
  };

  return (
    <section className="card txg-card">
      <div className="txg-head"><h4>Sources and their connections</h4></div>
      <table className="txg-table">
        <thead><tr><th>Source</th><th>kVA</th><th>Rated current</th><th>Breaker</th><th>Link</th><th>Size</th><th>Length</th><th>Feeds</th></tr></thead>
        <tbody>
          {items.map((s) => {
            const others = s.kind === 'gen' ? generatorCandidates(project, s.board) : [];
            return (
              <tr key={`${s.kind}:${s.board.id}`}>
                <td><b>{s.tag}</b>{s.units > 1 && <span className="m"> × {s.units}</span>}</td>
                <td>{s.kva}</td>
                <td>{txt.current(s.ratedA)} A</td>
                <td>{s.kind === 'gen'
                  ? <><Num value={s.given.breakerA} placeholder={String(s.calculated.breakerA ?? '')} label={`${s.tag} breaker`} onSet={(v) => setLink(s, { breakerA: v })} /> A 4P</>
                  : <span title={`The incomer of ${s.board.id}: change it on the board`}>{s.breakerA ?? '—'} A 4P</span>}</td>
                <td><select aria-label={`${s.tag} link`} value={s.type} onChange={(e) => setLink(s, { type: e.target.value as SourceItem['type'], cable: undefined, buswayA: undefined })}>
                  {LINK_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select></td>
                <td>{size(s)}{s.problems.map((p) => <div key={p} className="warn">{p}</div>)}</td>
                <td><Num value={s.given.lengthM} label={`${s.tag} length`} onSet={(v) => setLink(s, { lengthM: v })} /> m</td>
                <td>
                  {s.board.id}
                  {others.map((b) => (
                    <label key={b.id} className="row">
                      <input type="checkbox" checked={s.feeds.includes(b.id)}
                        onChange={(e) => {
                          onChange(shareGenerator(project, s.board.id, b.id, e.target.checked));
                          onStatus?.(e.target.checked ? `${b.id} is on ${s.tag} (${s.kva} kVA), the generator at ${s.board.id}` : `${b.id} has a generator of its own again`);
                        }} /> {b.id}
                    </label>
                  ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="m">{items.some((s) => !linkGiven(s)) ? 'Type a length to draw a connection on the single line diagram and put it in the BOQ. ' : ''}Sizes left as calculated follow the rated current of the source, within 1 % voltage drop for a cable. The connection is not in the fault level or voltage drop of the boards.</p>
    </section>
  );
}
