import { newProject, type Board, type BusTie, type Feeder, type LoadType, type MvLoop, type Project, type Rmu } from '../types';
import { applyAllRecommendations } from '../calc/sizing';
import { applyStartLevel } from './startLevel';
import { fixed } from './startSamples';

/** The MV network samples in docs/samples/mv-networks, one project per network type, made with fixed ids and dates so the
 * files can be compared byte for byte (mvSamples.test.ts); `npm run samples` writes them again. Every figure is a typical
 * value to edit. Closed ring, primary selective and mesh are not here: the app cannot calculate them yet
 * (docs/notes/Future development/MV network types - what the app needs - 2026-12-24.md). */
export interface MvSample { file: string; project: Project }

const TX_KVA = 1000, CABLE_A = 400, CABLE = '3C × 240 mm² Cu XLPE 11 kV';

/** The grouped loads of a main board: name, type, kW connected, demand factor, power factor, cable length (m). */
type Load = [name: string, type: LoadType, kw: number, df: number, pf: number, lengthM: number];
const LOADS: Load[] = [
  ['Air conditioning panel', 'hvac', 260, 0.8, 0.85, 40],
  ['Lighting and power panel 1', 'general', 200, 0.7, 0.92, 45],
  ['Lighting and power panel 2', 'general', 200, 0.7, 0.92, 60],
  ['Pumps panel', 'motor', 60, 0.7, 0.85, 35],
  ['Outdoor lighting and services panel', 'general', 50, 0.8, 0.92, 70]
];
const two = (n: number) => String(n).padStart(2, '0');
const GRID = 'GRID-1';

/** A transformer with its main board: `share` scales the grouped loads. */
interface Tx { id: string; substation: string; rmu: string; share: number }

const mainBoard = (t: Tx): Board => ({
  id: t.id, name: `Main board ${t.id.slice(4)}`, kind: 'MDB', substation: t.substation, rmu: t.rmu, sourceKva: TX_KVA, sourceImpedancePct: 6, vectorGroup: 'Dyn11',
  ratedCurrentA: 1600, busbarMaterial: 'copper', location: `${t.substation}, LV room`, ipRating: 'IP42'
});

const loadsOf = (t: Tx): Feeder[] => LOADS.map(([name, loadType, kw, demandFactor, powerFactor, lengthM], i) => ({
  id: `${t.id}-F${i + 1}`, boardId: t.id, name, loadKw: Math.round(kw * t.share), demandFactor, powerFactor, lengthM, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50, loadType
}));

const rmu = (name: string, loopId: string, config: string, patch: Partial<Rmu> = {}): Rmu => ({
  name, config, sourceId: GRID, loopId, ratedKv: 12, ratedA: 630, ikKa: 25, ikDurationS: 1, insulation: 'SF6', tOff: 'fuse', fuseA: 100, ...patch
});

const loop = (id: string, name: string, lengthM: number): MvLoop => ({ id, name, feedKind: 'grid', sourceId: GRID, ratedA: CABLE_A, cable: CABLE, lengthM });

function network(tag: string, name: string, notes: string, x: { txs: Tx[]; rmus: Rmu[]; loops: MvLoop[]; ties?: BusTie[] }): Project {
  const start = applyStartLevel(newProject(name), { level: 'ring' });
  const p = applyAllRecommendations({
    ...start, notes,
    gridSources: [{ id: GRID, name: 'Primary substation', kv: 11, faultKa: 20, faultDurationS: 1, xr: 10 }],
    mvLoops: x.loops, rmus: x.rmus, substations: undefined,
    boards: x.txs.map(mainBoard), feeders: x.txs.flatMap(loadsOf),
    ...(x.ties ? { ties: x.ties } : {}),
    faultPoints: [{ id: 'F1', rmuName: x.rmus[0].name }, { id: 'F2', boardId: x.txs[0].id }]
  }, 'optimise');
  // The remark the sizing adds is dropped: a sample names no authority.
  return fixed({ ...p, feeders: p.feeders.map(({ remarks: _r, ...f }) => f) }, tag);
}

/** 2 radial feeders of 5 substations. The last unit has one ring switch (RT), so the feeder ends there. */
function radial(): Project {
  const txs: Tx[] = [], rmus: Rmu[] = [];
  for (let i = 1; i <= 10; i++) {
    const n = two(i);
    rmus.push(rmu(`RMU-${n}`, i <= 5 ? 'FEEDER-1' : 'FEEDER-2', i % 5 ? 'RRT' : 'RT'));
    txs.push({ id: `MDB-${n}`, substation: `SS-${n}`, rmu: `RMU-${n}`, share: [1, 1.1, 1.05, 0.95, 1][i % 5] });
  }
  return network('sample-mv-radial', 'MV sample 1 — Radial network',
    'Two radial feeders of five substations. A fault on a feeder cuts off every substation after it until it is repaired: there is no second supply. The app reports "No normally open point set" because it reads every feeder as a loop; a radial feeder has none, so the message can be ignored here.',
    { txs, rmus, loops: [loop('FEEDER-1', 'Feeder 1', 2500), loop('FEEDER-2', 'Feeder 2', 2500)] });
}

/** 2 rings of 8 substations and 10 transformers, open after the fourth. The third and sixth have two transformers on one RMU. */
function openRing(): Project {
  const txs: Tx[] = [], rmus: Rmu[] = [];
  for (let i = 1; i <= 16; i++) {
    const n = two(i), at = (i - 1) % 8 + 1, twin = at === 3 || at === 6;
    rmus.push(rmu(`RMU-${n}`, i <= 8 ? 'RING-1' : 'RING-2', twin ? 'RRTT' : 'RRT', at === 4 ? { normallyOpen: 'R2' } : {}));
    for (const s of twin ? ['A', 'B'] : ['']) txs.push({ id: `MDB-${n}${s}`, substation: `SS-${n}`, rmu: `RMU-${n}`, share: twin ? 0.9 : [0.95, 1][i % 2] });
  }
  return network('sample-mv-open-ring', 'MV sample 2 — Open ring network',
    'Two rings of eight substations, each with one normally open point near the middle (after the fourth substation). In normal use each half is fed from its own end. After a cable fault the faulty section is switched out, the open point is closed and one end carries the whole ring.',
    { txs, rmus, loops: [loop('RING-1', 'Ring 1', 5000), loop('RING-2', 'Ring 2', 5000)] });
}

/** 6 substations with two transformers each, one on feeder A and one on feeder B, and an LV bus coupler. */
function secondarySelective(): Project {
  const txs: Tx[] = [], rmus: Rmu[] = [], ties: BusTie[] = [];
  for (let i = 1; i <= 6; i++) for (const s of ['A', 'B']) {
    const n = `${two(i)}${s}`;
    rmus.push(rmu(`RMU-${n}`, `FEEDER-${s}`, i < 6 ? 'RRT' : 'RT', { substation: `SS-${two(i)}` }));
    txs.push({ id: `MDB-${n}`, substation: `SS-${two(i)}`, rmu: `RMU-${n}`, share: 0.8 });
  }
  for (let i = 1; i <= 6; i++) ties.push({ id: `BC-${two(i)}`, a: `MDB-${two(i)}A`, b: `MDB-${two(i)}B`, ratingA: 1600 });
  return network('sample-mv-secondary-selective', 'MV sample 3 — Secondary selective network',
    'Six substations with two transformers each, one on feeder A and one on feeder B, joined on the LV side by a normally open bus coupler. When a transformer or a feeder is lost the coupler closes and the other transformer carries both boards, so each is loaded to about half. The app reports "No normally open point set" on the two feeders: the open points of this network are the LV couplers, so the message can be ignored here.',
    { txs, rmus, ties, loops: [loop('FEEDER-A', 'Feeder A', 3000), loop('FEEDER-B', 'Feeder B', 3000)] });
}

export const mvSamples = (): MvSample[] => [
  { file: '01-radial.lvds', project: radial() },
  { file: '02-open-ring.lvds', project: openRing() },
  { file: '03-secondary-selective.lvds', project: secondarySelective() }
];
