import { useState } from 'react';
import { CheckedNum } from '../ui';
import { laStandbyPolicy, withSsStage, type LaResult, type LaSsStage, type LoadAssessment } from '../../calc/loadAssessment';
import { basisLabel, SS_RESULT, ssStage, ssStageTsv, type SsLine } from '../../calc/laSubstations';

const f0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });
const f1 = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pct = (v: number) => `${Math.round(v * 100)} %`;
const STANDBY: { value: NonNullable<LaSsStage['standby']>; label: string }[] = [
  { value: 'substation', label: 'One per substation' }, { value: 'site', label: 'One for the site' }, { value: 'none', label: 'None' }
];

/** Stage 3 of the supply chain: the duty transformers of stage 2 spread over substations (Basis and options
 * tables, the Use column is the engineer's choice), then each group's share per substation. */
export function LoadSubstationsTab({ a, r, onChange }: { a: LoadAssessment; r: LaResult; onChange: (a: LoadAssessment) => void }) {
  const x = ssStage(a, r);
  const st = a.ssStage ?? {};
  const [copied, setCopied] = useState(false);
  const set = (p: Partial<LaSsStage>) => onChange(withSsStage(a, p));
  const copy = () => { void navigator.clipboard?.writeText(ssStageTsv(x)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined); };
  const basis = (label: string, cell: React.ReactNode, note = '') => <tr><td className="l">{label}</td><td className="l">{cell}</td><td className="l" colSpan={2} style={{ whiteSpace: 'normal' }}>{note}</td></tr>;
  if (!x.tx) return <p className="lg-hint">No transformer to spread yet: enter the load, then pick an option on the Transformers tab.</p>;

  const n = x.rooms.length;
  /** Whole kVA in the narrow columns of four or more substations, so no figure is cut off. */
  const fk = n > 3 ? f0 : f1;
  const setSplit = (key: string, v: 'equal' | number[] | undefined) => {
    const next = { ...st.split };
    if (v === undefined) delete next[key]; else next[key] = v;
    set({ split: next });
  };
  /** With two substations the other share follows, so the row stays at 100 %. */
  const typeShare = (l: SsLine, i: number, v: number) => setSplit(l.key, l.pct.map((p, k) => (k === i ? v : n === 2 ? 100 - v : +p.toFixed(2))));
  const pickBasis = (l: SsLine, v: string) => setSplit(l.key, v === 'duty' ? undefined : v === 'equal' ? 'equal' : l.pct.map((_, k) => (`all:${k}` === v ? 100 : 0)));
  const toggleItems = (id: string) => { const on = st.byItem ?? []; set({ byItem: on.includes(id) ? on.filter((y) => y !== id) : [...on, id] }); };
  const setRemark = (key: string, v: string) => set({ remarks: { ...st.remarks, [key]: v } });
  const setName = (i: number, v: string) => set({ names: Array.from({ length: Math.max(n, st.names?.length ?? 0) }, (_, k) => (k === i ? v.trim() : st.names?.[k] ?? '')) });
  /** The names stay out of the narrow columns of four or more substations: the Basis table lists them. */
  const head = (i: number) => `${x.rooms[i].ref}${x.rooms[i].name && n < 4 ? ` ${x.rooms[i].name}` : ''}`;
  const foot = (label: string, v: (i: number) => React.ReactNode, note: string) => (
    <tr><td className="l" colSpan={4 + n}>{label}</td>{x.rooms.map((s, i) => <td key={s.ref} className="c">{v(i)}</td>)}<td className="l" colSpan={n + 2}>{note}</td></tr>
  );

  return (
    <div>
      <div style={{ marginBottom: 6 }}><button className="chip" onClick={copy} title="Copies the options and the split as tab-separated text: paste it into Excel">{copied ? 'Copied' : 'Copy as Excel'}</button></div>
      <table className="lg-table lg-cells" style={{ maxWidth: 760 }}>
        <thead><tr><th>Setting</th><th style={{ width: 230 }}>Value</th><th colSpan={2}>Note</th></tr></thead>
        <tbody>
          {basis('Transformers', <b>{x.tx.duty} × {f0(x.tx.kva)} kVA duty</b>, x.tx.picked ? 'chosen on the Transformers tab' : "the app's rule: none is chosen on the Transformers tab yet")}
          {basis('Standby policy', <select className="bi-sel" aria-label="Standby policy" value={laStandbyPolicy(a)} onChange={(e) => set({ standby: e.target.value as LaSsStage['standby'] })}>{STANDBY.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>, 'standby transformers beside the duty units')}
          {basis('Maximum transformers in one room', <CheckedNum value={x.maxPerRoom} shown={String(x.maxPerRoom)} width={58} label="Maximum transformers in one room" rule={{ min: 1, max: 20 }} onSet={(v) => set({ maxPerRoom: Math.round(v) })} />, 'duty and standby; a placeholder, change it as the room allows')}
          {basis('LV board short-circuit rating (kA)', <CheckedNum value={x.boardKa} shown={String(x.boardKa)} width={58} label="LV board short-circuit rating kA" rule={{ min: 1, max: 300 }} onSet={(v) => set({ boardKa: v })} />, 'the busbar that the duty units feed in parallel through the coupler')}
          {x.rooms.map((s, i) => <tr key={s.ref}><td className="l">Name of {s.ref}</td><td className="l"><input className="bi-text" aria-label={`Name of ${s.ref}`} defaultValue={s.name} key={s.name} onBlur={(e) => e.target.value !== s.name && setName(i, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></td><td className="l" colSpan={2} /></tr>)}
        </tbody>
      </table>
      <div style={{ overflowX: 'auto', marginTop: 10 }}>
        <table className="lg-table lg-cells">
          <thead><tr><th>Substations</th><th>Duty units per substation</th><th>Standby units</th><th>Total units</th><th>Units in the biggest room</th><th>Room limit</th><th>LV bus fault level kA</th><th>Board rating</th><th>Installed kVA</th><th>Result</th><th style={{ minWidth: 100 }}>Use</th></tr></thead>
          <tbody>
            {x.options.map((o) => (
              <tr key={o.count} className={o.count === x.chosen ? 'lg-gv' : undefined}>
                <td>{o.count}</td><td className="c">{o.duty.join(' + ')}</td><td className="c">{o.standby}</td><td className="c">{o.totalUnits}</td><td className="c">{o.biggestRoom}</td>
                <td className={`c ${o.roomOk ? 'ok' : 'bad'}`}>{o.roomOk ? 'ok' : `over ${x.maxPerRoom}`}</td>
                <td className="c">{f1(o.faultKa)}</td><td className={`c ${o.faultOk ? 'ok' : 'bad'}`}>{o.faultOk ? 'ok' : `over ${+x.boardKa.toFixed(1)}`}</td>
                <td className="c">{f0(o.installedKva)}</td><td className="l">{SS_RESULT[o.result]}</td>
                <td><select className="bi-sel" aria-label={`Use ${o.count} substations`} value={o.count === x.chosen ? 'use' : ''} onChange={(e) => set({ count: e.target.value === 'use' ? o.count : undefined })}><option value="" /><option value="use">● Use</option></select></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="lg-hint">{x.chosen
        ? `Chosen: ${x.chosen} substation${x.chosen === 1 ? '' : 's'}. The fault level is the duty units of the biggest room in parallel, with an unlimited MV supply.`
        : x.suggested ? `The split below uses the suggested ${x.suggested} substation${x.suggested === 1 ? '' : 's'}. Pick the row to use in the Use column.`
          : 'No option passes both limits: pick a row anyway in the Use column, change the limits, or choose more or smaller transformers.'}</p>
      {n > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table className="lg-table lg-sum lg-cells" style={n > 4 ? { minWidth: 560 + n * 156 } : undefined}>
            <colgroup><col style={{ width: 38 }} /><col style={{ width: n > 3 ? 150 : 170 }} /><col /><col span={n} /><col style={{ width: 54 }} /><col span={2 * n} /><col style={{ width: 138 }} /><col style={{ width: n > 3 ? 90 : 130 }} /></colgroup>
            <thead><tr><th>Ref</th><th>Group</th><th>{n > 3 ? 'Div. kVA' : 'Diversified kVA'}</th>{x.rooms.map((s, i) => <th key={s.ref}>{head(i)} %</th>)}<th>Check</th>{x.rooms.map((s) => <th key={s.ref}>{s.ref} kVA</th>)}{x.rooms.map((s) => <th key={s.ref}>{s.ref} {n > 3 ? <abbr title="Essential">ess.</abbr> : 'essential'} kVA</th>)}<th>Basis of the split</th><th>Remarks</th></tr></thead>
            <tbody>
              {x.lines.map((l) => (
                <tr key={l.key}>
                  <td>{l.ref}</td>
                  <td className="l">{l.name}{!l.item && l.kind === 'services' && n > 1 && <label className="m" title="Give each item of this group its own share"> <input type="checkbox" aria-label={`Split ${l.name} by item`} checked={l.byItem} onChange={() => toggleItems(l.groupId)} /> by item</label>}</td>
                  <td className="c">{fk(l.diversifiedKva)}</td>
                  {l.pct.map((p, i) => <td key={i} className={l.byItem || n === 1 ? 'c' : undefined}>{l.byItem ? '' : n === 1 ? '100' : <CheckedNum value={p} shown={String(+p.toFixed(2))} label={`${l.name} share of SS-${i + 1} %`} rule={{ min: 0, max: 100 }} onSet={(v) => typeShare(l, i, v)} />}</td>)}
                  <td className={`c ${l.ok ? 'ok' : 'warn'}`}>{l.byItem ? '' : l.ok ? '✓' : `${+l.sumPct.toFixed(1)} %`}</td>
                  {l.kva.map((v, i) => <td key={i} className="c">{fk(v)}</td>)}
                  {l.essential.map((v, i) => <td key={i} className="c">{fk(v)}</td>)}
                  <td>{l.byItem ? 'By item' : n === 1 ? '' : <select className="bi-sel" style={{ width: '100%' }} aria-label={`Basis of the split of ${l.name}`} value={l.basis} onChange={(e) => pickBasis(l, e.target.value)}>
                    <option value="duty">{basisLabel('duty')}</option><option value="equal">{basisLabel('equal')}</option>
                    {x.rooms.map((s, i) => <option key={s.ref} value={`all:${i}`}>{basisLabel(`all:${i}`)}</option>)}
                    {l.basis === 'typed' && <option value="typed">{basisLabel('typed')}</option>}</select>}</td>
                  <td><input className="bi-text" aria-label={`Remarks on ${l.name}`} defaultValue={l.remarks} key={l.remarks} onBlur={(e) => e.target.value !== l.remarks && setRemark(l.key, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} /></td>
                </tr>
              ))}
              <tr className="lg-gv"><td>Σ</td><td className="l">Per substation</td><td>{fk(x.diversifiedKva)}</td><td colSpan={n} /><td className={x.allOk ? 'ok' : 'warn'}>{x.allOk ? '✓' : 'check'}</td>{x.rooms.map((s) => <td key={s.ref}>{fk(s.diversifiedKva)}</td>)}{x.rooms.map((s) => <td key={s.ref}>{fk(s.essentialKva)}</td>)}<td colSpan={2} /></tr>
              {foot('Maximum demand after coincidence and spare (kVA)', (i) => <b>{fk(x.rooms[i].mdKva)}</b>, x.allOk ? `adds up to the site maximum demand ${f1(x.mdKva)} kVA` : 'does not add up to the site: a row above is not 100 %')}
              {foot(`Capacity of the duty units at ${+x.loadingPct.toFixed(1)} % (kVA)`, (i) => f0(x.rooms[i].capacityKva), `duty units × ${f0(x.tx.kva)} kVA × ${+x.loadingPct.toFixed(1)} %`)}
              {foot('Loading of the allowed capacity', (i) => { const v = x.rooms[i].loading; return <span className={v > 1.0005 ? 'bad' : v >= 0.95 ? 'warn' : undefined}>{pct(v)}</span>; }, 'amber from 95 %, red above 100 %')}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
