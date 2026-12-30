import { catalog } from '../database/catalog';

/** The lists transformer and generator sizes are picked from: one definition for Load
 * assessment, Space plan and Tx & Gen sizing, so the same name means the same sizes. */

export type TxSizeList = 'dewa' | 'market' | 'catalogue';

/** DEWA's distribution transformer sizes (11 / 0.415 kV). */
export const DEWA_TX_KVA = [500, 1000, 1500];

/** Market standard sizes: the preferred ratings distribution transformers are made in
 * (100 to 3,150 kVA), with 1,500 kVA, a usual size with the Gulf utilities. */
export const MARKET_TX_KVA = [100, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1500, 1600, 2000, 2500, 3150];

export const TX_SIZE_LISTS: { value: TxSizeList; label: string }[] = [
  { value: 'dewa', label: 'DEWA — 500, 1,000, 1,500 kVA' },
  { value: 'market', label: 'Market standard — 100 to 3,150 kVA' },
  { value: 'catalogue', label: 'My catalogue' }
];

/** The sizes in the Transformers catalogue, smallest first. */
export const catalogueTxKva = (): number[] => [...new Set(catalog().transformers.map((t) => t.kva).filter((x) => x > 0))].sort((a, b) => a - b);

/** Every size of a list. The catalogue list is the market standard sizes while the catalogue is empty. */
export function txSizeList(kind: TxSizeList): number[] {
  if (kind === 'dewa') return DEWA_TX_KVA;
  const cat = kind === 'catalogue' ? catalogueTxKva() : [];
  return cat.length ? cat : MARKET_TX_KVA;
}

/** Sizes where no list is chosen (spreadsheet TXSIZE, the Database template): the Transformers catalogue, else the market standard sizes. */
export const transformerSizes = (): number[] => txSizeList('catalogue');

/** Lowest usual short-circuit impedance (%) of a two-winding transformer of this rating, by rating band
 * (the method of IEC 60076-5): 4 up to 630 kVA, 5 up to 1,250, 6 up to 2,500, 7 up to 6,300, 8 up to 25,000,
 * 10 up to 40,000, 11 up to 63,000, then 12.5. */
export const minImpedancePct = (kva: number): number => (kva <= 630 ? 4 : kva <= 1250 ? 5 : kva <= 2500 ? 6 : kva <= 6300 ? 7 : kva <= 25000 ? 8 : kva <= 40000 ? 10 : kva <= 63000 ? 11 : 12.5);

/** Ratings (kVA) offered for an HV/MV or MV/MV intake transformer: the R10 preferred-number series from 3,150 kVA to
 * 100 MVA (the preferred ratings of IEC 60076-1). */
export const INTAKE_TX_KVA = [3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000, 25000, 31500, 40000, 50000, 63000, 80000, 100000];

/** Typical impedance of a new transformer: the catalogue's value, else minImpedancePct. Every place that adds a transformer uses it. */
export const typicalImpedancePct = (kva: number): number => catalog().transformers.find((t) => t.kva === kva)?.zPct ?? minImpedancePct(kva);

/** The lists to offer: the catalogue only when it has sizes, or when it is the one in use. */
export const txSizeChoices = (inUse?: TxSizeList) => TX_SIZE_LISTS.filter((l) => l.value !== 'catalogue' || inUse === 'catalogue' || catalogueTxKva().length > 0);

/** A list as a report names it: "next … size". */
export const txSizeListText = (kind: TxSizeList): string => (kind === 'dewa' ? 'DEWA standard size (500 / 1000 / 1500 kVA)' : kind === 'catalogue' ? 'size of the Transformers catalogue' : 'market standard size (100 to 3150 kVA)');

/** Standard generator set sizes. */
/** Rated PF of a standard generator set (typical 3-phase rating): rated kW = 0.8 × rated kVA. */
export const GENERATOR_RATED_PF = 0.8;
export const GENERATOR_KVA = [20, 30, 45, 60, 80, 100, 125, 150, 200, 250, 300, 350, 400, 500, 630, 750, 800, 1000, 1250, 1500, 2000, 2500];

/** Generator sizes to pick from: the Generators catalogue, else the standard sizes. */
export function generatorSizes(): number[] {
  const cat = [...new Set(catalog().generators.map((g) => g.kva).filter((x) => x > 0))].sort((a, b) => a - b);
  return cat.length ? cat : GENERATOR_KVA;
}
