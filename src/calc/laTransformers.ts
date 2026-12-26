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
