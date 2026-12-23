import { txSizesOf, type LaResult, type LoadAssessment } from './loadAssessment';
import { typicalImpedancePct } from './sizeLists';

/** One row of the transformer options table: n duty units, each the smallest listed size that carries the site
 * maximum demand at the maximum loading (stage 2 of the supply chain). Standby units come in stage 3. */
export interface TxOption {
  duty: number; neededKva: number; sizeKva?: number;
  installedKva?: number; capacityKva?: number; loading?: number; loadingOneOut?: number;
  ratedA?: number; zPct?: number; faultKa?: number;
  withinMax: boolean;
  result: 'no-size' | 'above-max' | 'suggested' | 'fits';
}
export interface TxStage {
  mdKva: number; loadingPct: number; maxKva: number; voltage: number;
  options: TxOption[];
  suggested?: number; // duty of the first option the rule accepts
  chosen?: number; // duty picked in the Use column, when it is still one of the options
}

export const TX_OPTIONS = 6;

export function txStage(a: LoadAssessment, r: LaResult): TxStage {
  const sup = a.supply;
  const sizes = txSizesOf(sup);
  const load = (sup.maxLoadingPct || 100) / 100;
  const maxKva = sup.maxTxKva || Infinity;
  const voltage = sup.voltage || 400;
  const md = r.mdKva;
  const options: TxOption[] = [];
  for (let n = 1; n <= TX_OPTIONS; n++) {
    const neededKva = md > 0 ? md / (n * load) : 0;
    const sizeKva = md > 0 ? sizes.find((z) => z >= neededKva) : undefined;
    if (sizeKva === undefined) { options.push({ duty: n, neededKva, withinMax: false, result: 'no-size' }); continue; }
    const ratedA = (sizeKva * 1000) / (Math.sqrt(3) * voltage), zPct = typicalImpedancePct(sizeKva);
    options.push({
      duty: n, neededKva, sizeKva, installedKva: n * sizeKva, capacityKva: n * sizeKva * load, loading: md / (n * sizeKva),
      loadingOneOut: n > 1 ? md / ((n - 1) * sizeKva) : undefined, ratedA, zPct, faultKa: ratedA / (zPct / 100) / 1000,
      withinMax: sizeKva <= maxKva, result: sizeKva <= maxKva ? 'fits' : 'above-max'
    });
  }
  const suggested = options.find((o) => o.sizeKva !== undefined && o.withinMax)?.duty;
  if (suggested !== undefined) options[suggested - 1].result = 'suggested';
  const picked = a.txStage?.duty;
  const chosen = picked !== undefined && options[picked - 1]?.sizeKva !== undefined ? picked : undefined;
  return { mdKva: md, loadingPct: sup.maxLoadingPct || 100, maxKva: sup.maxTxKva || 0, voltage, options, suggested, chosen };
}

const n0 = (v: number | undefined) => (v === undefined ? '—' : String(Math.round(v)));
const RESULT: Record<TxOption['result'], string> = { 'no-size': 'No size on the list', 'above-max': 'Above the maximum size', suggested: "Suggested by the app's rule", fits: 'Fits' };

/** The options table as tab-separated text, so it pastes into Excel. */
export function txStageTsv(x: TxStage, chosenLabel = 'Use'): string {
  const head = ['Option', 'Duty units', 'Size needed kVA', 'Size on list kVA', 'Installed kVA (duty)', `Capacity at ${Math.round(x.loadingPct)} % kVA`, 'Loading at max demand', 'Loading, one duty unit out', 'Rated current A', 'Impedance %', 'Fault level kA (one unit)', 'Result', chosenLabel];
  const rows = x.options.map((o) => [
    `T${o.duty}`, String(o.duty), n0(o.neededKva), n0(o.sizeKva), n0(o.installedKva), n0(o.capacityKva),
    o.loading === undefined ? '—' : `${Math.round(o.loading * 100)} %`, o.loadingOneOut === undefined ? '—' : `${Math.round(o.loadingOneOut * 100)} %`,
    n0(o.ratedA), o.zPct === undefined ? '—' : String(+o.zPct.toFixed(2)), o.faultKa === undefined ? '—' : String(+o.faultKa.toFixed(1)), RESULT[o.result], o.duty === x.chosen ? 'Use' : ''
  ]);
  return [head, ...rows].map((r) => r.join('\t')).join('\n');
}
