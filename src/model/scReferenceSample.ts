import { newProject, type Project } from '../types';
import { applyStartLevel } from './startLevel';
import { applyDrop } from './sldEdit';
import { renamePanels } from './renamePanels';
import { addInlineTx, setLevelVoltage } from '../calc/scFromSld';

/** The reference drawing of the short circuit study proposal (docs/notes/Future development/UI UX proposals - 2026-12-02 -
 * Short circuit only project.md), as test data. Made with the app's own functions, with fixed ids and dates.
 *
 *   Source 11 kV, 500 MVA -> RMU-1 (F1) -> TX-1 1000 kVA 11/0.415 kV 5 % -> MDB-1 415 V (F2), GEN-1 800 kVA X"d 15 % X'd 25 %
 *   in parallel -> 4C 240 mm2 Cu/XLPE, 50 m -> SMDB-1 415 V (F3) -> TX-2 250 kVA 0.415/0.69 kV 4 % -> MCC-1 690 V (F4);
 *   SMDB-1 -> TX-3 100 kVA 0.415/0.208 kV 4 % -> DB-IT 208 V. */
export const SC_SAMPLE_FILE = 'Short circuit reference drawing.lvds';
export const SC_SAMPLE_DATE = '2026-12-04T00:00:00.000Z';

export function scReferenceSample(): Project {
  const start = applyStartLevel({ ...newProject('Short circuit reference drawing') }, { level: 'shortCircuit' });
  let p: Project = {
    ...start,
    gridSources: [{ id: 'GRID-1', name: 'Source', kv: 11, faultMva: 500 }],
    boards: start.boards.map((b) => ({ ...b, name: 'MDB-1', vectorGroup: 'Dyn11', sourceKva: 1000, sourceImpedancePct: 5, standby: { kva: 800, parallel: true, xdPct: 15, xdTransientPct: 25 } }))
  };
  const below = (parent: string, name: string): string => {
    const r = applyDrop(p, { kind: 'board', board: 'SMDB' }, { type: 'bus', boardId: parent });
    const id = r.select!.id;
    p = renamePanels(r.project, [{ from: id, to: name }]);
    p = { ...p, boards: p.boards.map((b) => (b.id === name ? { ...b, name } : b)) };
    return name;
  };
  const cable = (board: string, csaMm2: number, lengthM: number) => { p = { ...p, feeders: p.feeders.map((f) => (f.feedsBoardId === board ? { ...f, cableCsaMm2: csaMm2, lengthM } : f)) }; };
  const inline = (board: string, kva: number, secondaryV: number) => {
    const incomer = p.feeders.find((f) => f.feedsBoardId === board)!;
    p = addInlineTx(p, incomer.id)!;
    p = { ...p, feeders: p.feeders.map((f) => (f.id === incomer.id ? { ...f, inlineTx: { sourceKva: kva, sourceImpedancePct: 4, vectorGroup: 'Dyn11' } } : f)) };
    p = setLevelVoltage(p, board, secondaryV);
  };
  below('MDB-1', 'SMDB-1'); cable('SMDB-1', 240, 50);
  below('SMDB-1', 'MCC-1'); cable('MCC-1', 240, 0); inline('MCC-1', 250, 690);
  below('SMDB-1', 'DB-IT'); cable('DB-IT', 240, 0); inline('DB-IT', 100, 208);
  p = { ...p, faultPoints: [{ id: 'F1', rmuName: 'RMU-1' }, { id: 'F2', boardId: 'MDB-1' }, { id: 'F3', boardId: 'SMDB-1' }, { id: 'F4', boardId: 'MCC-1' }] };
  const map = new Map<string, string>();
  const stable = (old: string, kind: string): string => { const k = `${kind}:${old}`; if (!map.has(k)) map.set(k, `sc-reference-${kind}-${map.size + 1}`); return map.get(k)!; };
  const { pointTemplate: _t, ...rest } = p; // the new-project template id names an authority
  return {
    ...rest, id: 'sc-reference', createdAt: SC_SAMPLE_DATE, updatedAt: SC_SAMPLE_DATE,
    boards: p.boards.map((b) => ({ ...b, uid: stable(b.uid ?? b.id, 'board') })),
    feeders: p.feeders.map((f) => ({ ...f, uid: stable(f.uid ?? f.id, 'circuit') }))
  };
}
