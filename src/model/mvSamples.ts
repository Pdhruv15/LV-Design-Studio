import { newProject, type Board, type BusTie, type Feeder, type GridSource, type LoadType, type MvLoop, type MvLoopSection, type MvLink, type Project, type Rmu } from '../types';
import { applyAllRecommendations } from '../calc/sizing';
import { applyStartLevel } from './startLevel';
import { fixed } from './startSamples';

/** The MV network samples in docs/samples/mv-networks, one project per network type, made with fixed ids and dates so the
 * files can be compared byte for byte (mvSamples.test.ts); `npm run samples` writes them again. Every figure is a typical
 * value to edit. */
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

const loop = (id: string, name: string, lengthM: number, networkType?: MvLoop['networkType']): MvLoop => ({ id, name, feedKind: 'grid', ...(networkType ? { networkType } : {}), sourceId: GRID, ratedA: CABLE_A, cable: CABLE, lengthM });

function network(tag: string, name: string, notes: string, x: { txs: Tx[]; rmus: Rmu[]; loops: MvLoop[]; ties?: BusTie[]; grids?: GridSource[]; links?: MvLink[]; feeders?: Feeder[] }): Project {
  const start = applyStartLevel(newProject(name), { level: 'ring' });
  const p = applyAllRecommendations({
    ...start, notes,
    gridSources: x.grids ?? [{ id: GRID, name: 'Primary substation', kv: 11, faultKa: 20, faultDurationS: 1, xr: 10 }],
    ...(x.links ? { mvLinks: x.links, mvLinksParallel: true } : {}),
    mvLoops: x.loops.length ? x.loops : undefined, rmus: x.rmus, substations: undefined,
    boards: x.txs.map(mainBoard), feeders: x.feeders ?? x.txs.flatMap(loadsOf),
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
    'Two radial feeders of five substations. A fault on a feeder cuts off every substation after it until it is repaired: there is no second supply.',
    { txs, rmus, loops: [loop('FEEDER-1', 'Feeder 1', 2500, 'radial'), loop('FEEDER-2', 'Feeder 2', 2500, 'radial')] });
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
    'Six substations with two transformers each, one on feeder A and one on feeder B, joined on the LV side by a normally open bus coupler. When a transformer or a feeder is lost the coupler closes and the other transformer carries both boards, so each is loaded to about half. One feeder carrying both is 323 A, 81 % of the 400 A cable; the app does not check it.',
    { txs, rmus, ties, loops: [loop('FEEDER-A', 'Feeder A', 3000, 'radial'), loop('FEEDER-B', 'Feeder B', 3000, 'radial')] });
}

/** 1 closed ring of 8 substations, every switch closed, with the cable between the RMUs entered: two sections of a smaller
 * size with their own rating, and two left blank to take an equal share of the ring's length. */
function closedRing(): Project {
  const txs: Tx[] = [], rmus: Rmu[] = [];
  for (let i = 1; i <= 8; i++) {
    const n = two(i);
    rmus.push(rmu(`RMU-${n}`, 'RING-1', 'RRT'));
    txs.push({ id: `MDB-${n}`, substation: `SS-${n}`, rmu: `RMU-${n}`, share: [1, 0.95, 1.05, 0.9][i % 4] });
  }
  const at = (i: number) => (i < 1 || i > 8 ? '' : `RMU-${two(i)}`);
  const sec = (i: number, lengthM: number, cable?: Pick<MvLoopSection, 'csaMm2' | 'metal' | 'ratedA'>): MvLoopSection => ({ from: at(i - 1), to: at(i), lengthM, ...cable });
  return network('sample-mv-closed-ring', 'MV sample 4 — Closed ring network',
    'One ring of eight substations with every switch closed, so both ends of the supply feed it at once. The current each way follows the cable between the RMUs (MV side → Grid & generators → RING SECTIONS). A closed ring needs ring breakers with directional or differential protection, which the app does not calculate. The rated currents of the sections are assumptions to replace.',
    { txs, rmus, loops: [{ ...loop('RING-1', 'Ring 1', 5000, 'closed-ring'), sections: [
      sec(1, 800), sec(2, 450), sec(4, 700, { csaMm2: 150, metal: 'cu', ratedA: 300 }), sec(5, 350), sec(7, 600), sec(8, 500, { csaMm2: 185, metal: 'cu', ratedA: 340 }), sec(9, 750)
    ] }] });
}

/** 6 substations on two radial feeders from one busbar, each RMU with the other feeder as its alternate. Feeder 2 arrives
 * from the far end (ORDER reverse). */
function primarySelective(): Project {
  const txs: Tx[] = [], rmus: Rmu[] = [];
  for (let i = 1; i <= 6; i++) {
    const n = two(i), own = i <= 3 ? 'FEEDER-1' : 'FEEDER-2';
    rmus.push(rmu(`RMU-${n}`, own, 'RRT', { altLoopId: own === 'FEEDER-1' ? 'FEEDER-2' : 'FEEDER-1' }));
    txs.push({ id: `MDB-${n}`, substation: `SS-${n}`, rmu: `RMU-${n}`, share: [1, 0.95, 1.05][i % 3] });
  }
  return network('sample-mv-primary-selective', 'MV sample 5 — Primary selective network',
    'Six substations on two radial feeders. Each RMU takes one feeder at a time, with the other as its alternate (interlocked). When a feeder is lost its substations change over, so the remaining feeder carries all six. Both cables of a feeder land on one switch terminal: check that with the RMU maker.',
    { txs, rmus, loops: [loop('FEEDER-1', 'Feeder 1', 3000, 'radial'), { ...loop('FEEDER-2', 'Feeder 2', 3000, 'radial'), reverse: true }] });
}

/** 7 substations on 12 cable links fed from two intakes, every link closed with breakers at both ends. One RMU is rated
 * below the fault level the mesh raises it to, and one intake's switchboard too, so both checks show. */
function mesh(): Project {
  // Each board's maximum demand, kVA, at power factor 0.9.
  const DEMAND = [850, 720, 900, 780, 950, 640, 810], WAYS = [2, 3, 3, 3, 4, 2, 3];
  const txs: Tx[] = [], rmus: Rmu[] = [], feeders: Feeder[] = [];
  DEMAND.forEach((kva, k) => {
    const n = two(k + 1), t: Tx = { id: `MDB-${n}`, substation: `SS-${n}`, rmu: `RMU-${n}`, share: 1 };
    txs.push(t);
    rmus.push({ name: t.rmu, config: `${'V'.repeat(WAYS[k])}T`, sourceId: 'IN-1', ratedKv: 12, ratedA: 630, ikKa: k === 2 ? 20 : 25, ikDurationS: 1, insulation: 'SF6', tOff: 'fuse', fuseA: 100 });
    const kw = (kva * 9) / 10;
    for (let i = 1; i <= 4; i++) feeders.push({
      id: `${t.id}-F${i}`, boardId: t.id, name: `Distribution panel ${i}`, loadKw: kw / 4, demandFactor: 1, powerFactor: 0.9, lengthM: 30 + 10 * i, cableCsaMm2: 240, cores: 4, breakerRatingA: 400, breakerIcuKa: 50, loadType: 'general'
    });
  });
  const RATED: Record<number, number> = { 240: 400, 185: 340, 150: 300 };
  const end = (e: number | string) => (typeof e === 'string' ? `grid:${e}` : `RMU-${two(e)}`);
  const link = (i: number, from: number | string, to: number | string, lengthM: number, csaMm2: number): MvLink =>
    ({ name: `L${two(i)}`, from: end(from), to: end(to), lengthM, csaMm2, metal: 'cu', ratedA: RATED[csaMm2] });
  const links = [
    link(1, 'IN-1', 1, 900, 240), link(2, 'IN-1', 3, 1400, 240), link(3, 1, 2, 350, 185), link(4, 2, 3, 400, 185),
    link(5, 2, 5, 900, 185), link(6, 3, 4, 500, 185), link(7, 4, 5, 450, 185), link(8, 4, 7, 800, 185),
    link(9, 5, 6, 400, 150), link(10, 6, 7, 350, 150), link(11, 5, 'IN-2', 1200, 240), link(12, 7, 'IN-2', 700, 240)
  ];
  const intake = (id: string, name: string, faultKa: number, faultKaMin: number, mvSwbKa: number): GridSource =>
    ({ id, name, kv: 11, faultKa, faultKaMin, faultDurationS: 1, xr: 10, mvSwbKa });
  return network('sample-mv-mesh', 'MV sample 6 — Mesh network',
    'Seven substations on twelve cable links fed from two intakes, every link closed with a breaker and line differential protection at both ends. The two intakes running in parallel is taken as confirmed by the network operator. RMU-03 (20 kA) and the South intake switchboard (20 kA) are below the mesh fault level on purpose. The rated currents of the cables are assumptions to replace.',
    { txs, rmus, loops: [], grids: [intake('IN-1', 'North intake', 16, 13, 31.5), intake('IN-2', 'South intake', 13.5, 11, 20)], links, feeders });
}

export const mvSamples = (): MvSample[] => [
  { file: '01-radial.lvds', project: radial() },
  { file: '02-open-ring.lvds', project: openRing() },
  { file: '03-secondary-selective.lvds', project: secondarySelective() },
  { file: '04-closed-ring.lvds', project: closedRing() },
  { file: '05-primary-selective.lvds', project: primarySelective() },
  { file: '06-mesh.lvds', project: mesh() }
];
