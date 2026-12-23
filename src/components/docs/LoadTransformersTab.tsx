import { useState } from 'react';
import { CheckedNum } from '../ui';
import { laSizeList, txSizesOf, type LaResult, type LaSupply, type LaTxStage, type LoadAssessment } from '../../calc/loadAssessment';
import { txStage, txStageTsv, type TxOption } from '../../calc/laTransformers';
import { txSizeChoices, type TxSizeList } from '../../calc/sizeLists';

const f0 = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 0 }));
const f1 = (v: number | undefined) => (v === undefined ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const pct = (v: number | undefined) => (v === undefined ? '—' : `${Math.round(v * 100)} %`);
const RESULT: Record<TxOption['result'], string> = { 'no-size': 'No size on the list', 'above-max': 'Above the largest size allowed', suggested: "Suggested by the app's rule", fits: 'Fits' };

/** Stage 2 of the supply chain: transformer selection from the site maximum demand. A Basis table (settings as
 * rows) and an options table (1 … 6 duty units, each the smallest listed size that carries the load); the Use
 * column is the engineer's choice, which stage 3 (substations) starts from. */
export function LoadTransformersTab({ a, r, onChange }: { a: LoadAssessment; r: LaResult; onChange: (a: LoadAssessment) => void }) {
  const x = txStage(a, r);
  const sup = a.supply, st = a.txStage ?? {};
  const [copied, setCopied] = useState(false);
  const setSup = (p: Partial<LaSupply>) => onChange({ ...a, supply: { ...sup, ...p } });
  const setStage = (p: Partial<LaTxStage>) => onChange({ ...a, txStage: { ...st, ...p } });
  const copy = () => { void navigator.clipboard?.writeText(txStageTsv(x)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined); };
  const list = laSizeList(sup);
  const maxChoices = [...new Set([...txSizesOf(sup), sup.maxTxKva])].sort((p, q) => p - q);
  const sizeText = (() => { const l = txSizesOf(sup); return l.length ? `${f0(l[0])} – ${f0(l[l.length - 1])} kVA` : 'no sizes'; })();
  const basis = (label: string, cell: React.ReactNode, note = '') => <tr><td className="l">{label}</td><td className="l">{cell}</td><td className="l" colSpan={2}>{note}</td></tr>;
  const chosen = x.chosen !== undefined ? x.options[x.chosen - 1] : undefined;
  return (
    <div>
      <div style={{ marginBottom: 6 }}><button className="chip" onClick={copy} title="Copies the options table as tab-separated text: paste it into Excel">{copied ? 'Copied' : 'Copy as Excel'}</button></div>
      <table className="lg-table" style={{ maxWidth: 760 }}>
        <thead><tr><th>Setting</th><th>Value</th><th colSpan={2}>Note</th></tr></thead>
        <tbody>
          {basis('Site maximum demand', <b>{f0(x.mdKva)} kVA</b>, 'from the site load summary')}
          {basis('Maximum loading of a transformer', <CheckedNum value={sup.maxLoadingPct} shown={String(sup.maxLoadingPct)} width={58} rule={{ min: 1, max: 100 }} onSet={(v) => setSup({ maxLoadingPct: v })} />, '% · duty units are loaded to this at the maximum demand')}
          {basis('Largest transformer size', <select className="bi-sel" aria-label="Largest transformer kVA" value={sup.maxTxKva} onChange={(e) => setSup({ maxTxKva: +e.target.value })}>{maxChoices.map((z) => <option key={z} value={z}>{f0(z)} kVA</option>)}</select>, 'the largest size the utility or the room allows')}
          {basis('Size list', <select className="bi-sel" aria-label="Transformer sizes" value={sup.txSizes?.length ? 'typed' : list} onChange={(e) => setSup(e.target.value === 'typed' ? { txSizes: [...txSizesOf(sup)] } : { txSizes: undefined, sizeList: e.target.value as TxSizeList })}>
            {txSizeChoices(list).map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}<option value="typed">A list I type</option></select>, sizeText)}
          {basis('Secondary voltage', <CheckedNum value={sup.voltage} shown={String(sup.voltage)} width={58} rule={{ min: 1, minExclusive: true }} onSet={(v) => setSup({ voltage: v })} />, 'V line to line')}
          {basis('Vector group', <select className="bi-sel" aria-label="Vector group" value={st.vector ?? 'Dyn11'} onChange={(e) => setStage({ vector: e.target.value as LaTxStage['vector'] })}><option value="Dyn11">Dyn11</option><option value="Dyn1">Dyn1</option></select>)}
          {basis('Type', <select className="bi-sel" aria-label="Insulation" value={st.insulation ?? 'cast resin'} onChange={(e) => setStage({ insulation: e.target.value as LaTxStage['insulation'] })}><option value="cast resin">Cast resin</option><option value="oil">Oil</option></select>)}
          {basis('Impedance', 'Catalogue value', 'the Transformers catalogue when it has the size, else the typical value for the size')}
        </tbody>
      </table>
      <div style={{ overflowX: 'auto', marginTop: 10 }}>
        <table className="lg-table">
          <thead><tr><th>Option</th><th>Duty units</th><th>Size needed kVA</th><th>Size on list kVA</th><th>Installed kVA (duty)</th><th>Capacity at {f0(x.loadingPct)} % kVA</th><th>Loading at max demand</th><th>Loading, one duty unit out</th><th>Rated current A</th><th>Impedance %</th><th>Fault level kA (one unit)</th><th>Result</th><th>Use</th></tr></thead>
          <tbody>
            {x.options.map((o) => (
              <tr key={o.duty} className={o.duty === x.chosen ? 'lg-gv' : undefined}>
                <td>T{o.duty}</td><td className="c">{o.duty}</td><td className="c">{f0(o.neededKva)}</td>
                <td className="c">{f0(o.sizeKva)}</td><td className="c">{f0(o.installedKva)}</td><td className="c">{f0(o.capacityKva)}</td>
                <td className="c">{pct(o.loading)}</td><td className={o.loadingOneOut !== undefined && o.loadingOneOut > 1 ? 'c ovr' : 'c'}>{pct(o.loadingOneOut)}</td>
                <td className="c">{f0(o.ratedA)}</td><td className="c">{o.zPct === undefined ? '—' : String(+o.zPct.toFixed(2))}</td><td className="c">{f1(o.faultKa)}</td>
                <td className="l">{RESULT[o.result]}</td>
                <td>{o.sizeKva === undefined ? '' : <select className="bi-sel" aria-label={`Use option T${o.duty}`} value={o.duty === x.chosen ? 'use' : ''} onChange={(e) => setStage({ duty: e.target.value === 'use' ? o.duty : undefined })}><option value="" /><option value="use">● Use</option></select>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="lg-hint">{chosen
        ? `Chosen: ${chosen.duty} × ${f0(chosen.sizeKva)} kVA duty units, each ${pct(chosen.loading)} loaded at the maximum demand. Standby units are added in the next stage.`
        : x.suggested !== undefined ? `The rule suggests ${x.suggested} × ${f0(x.options[x.suggested - 1].sizeKva)} kVA. Pick the row to use in the Use column.` : 'No option fits: raise the largest size or the size list, or check the site load.'}</p>
    </div>
  );
}
