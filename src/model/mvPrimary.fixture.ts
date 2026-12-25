import { newProject, type Board, type MvLoop, type Project, type Rmu } from '../types';

/** The mockup's made-up network (docs/mockups/mv-primary-selective-mockup): five RMUs on two radial feeders from one
 * 11 kV supply, RMU-01 to 04 with the other feeder as alternate; Feeder B arrives from the far end. */
export const KVA = [1000, 1600, 1250, 1000, 630];
const NORMAL = ['A', 'A', 'B', 'B', 'A'];
const ALT = ['B', 'B', 'A', 'A', undefined];

export function primaryProject(patch: { reverse?: boolean; alternates?: boolean } = {}): Project {
  const { reverse = true, alternates = true } = patch;
  const boards: Board[] = KVA.map((kva, i) => ({ id: `MDB-0${i + 1}`, name: `MDB-0${i + 1}`, kind: 'MDB', substation: `SS-0${i + 1}`, rmu: `RMU-0${i + 1}`, sourceKva: kva, sourceImpedancePct: 6 }));
  const rmus: Rmu[] = KVA.map((_, i) => ({ name: `RMU-0${i + 1}`, config: i === 4 ? 'RT' : 'RRT', loopId: NORMAL[i], ratedKv: 12, ikKa: 25, ...(alternates && ALT[i] ? { altLoopId: ALT[i] } : {}) }));
  const feeder = (id: string, first: number, r: boolean): MvLoop => ({
    id, name: `Feeder ${id}`, networkType: 'radial', feedKind: 'grid', sourceId: 'G1', cable: '3C × 240 mm² Cu XLPE 11 kV', ratedA: 400, lengthM: 2500,
    sections: [{ from: '', to: `RMU-0${first}`, lengthM: id === 'A' ? 900 : 1300 }], ...(r ? { reverse: true } : {})
  });
  return {
    ...newProject('PS'), voltageV: 400, gridSources: [{ id: 'G1', name: 'Primary substation', kv: 11, faultKa: 20, xr: 10 }],
    boards, rmus, mvLoops: [feeder('A', 1, false), feeder('B', reverse ? 4 : 1, reverse)]
  };
}
