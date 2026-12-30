import { faultWithUnits, impedanceToBoard } from '../calc/electrical';
import { buildLvDemand, type MvSupplyPackage } from '../exchange/mvBridge';
import type { Project } from '../types';
import { Modal } from './ui';

/** Import MV supply: each transformer's LV fault level now and with the file, before anything changes. With no
 * `onUse` it shows the file already in use. */
export default function MvSupplyDialog({ project, pkg, onUse, onClose }: { project: Project; pkg: MvSupplyPackage; onUse?: () => void; onClose: () => void }) {
  const without: Project = { ...project, mvSupply: undefined }, withFile: Project = { ...project, mvSupply: pkg };
  const ka = (p: Project, id: string) => faultWithUnits(p, id, impedanceToBoard(p, id)).ikKa;
  const rows = buildLvDemand(project).transformers.map((t) => {
    const own = pkg.transformers.find((x) => x.boardId === t.boardId);
    const supply = own && pkg.supplies.find((s) => s.id === own.supplyId);
    // While choosing, "now" is what the project calculates today; on show, it is the MV side without the file.
    return { ...t, supply: supply?.name, before: ka(onUse ? project : without, t.boardId), after: ka(withFile, t.boardId) };
  });
  const matched = rows.some((r) => r.supply !== undefined);
  return (
    <Modal onClose={onClose} style={{ maxWidth: 860 }}>
      <h3>{onUse ? 'Import MV supply' : 'Imported MV supply'}</h3>
      <p className="m">From “{pkg.projectName}” · exported {new Date(pkg.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      <div style={{ maxHeight: '50vh', overflow: 'auto' }}>
        <table className="compact">
          <thead><tr><th>Transformer</th><th>Main board</th><th>Supply in the file</th><th className="num">{onUse ? 'LV fault now (kA)' : 'MV side (kA)'}</th><th className="num">With the file (kA)</th><th className="num">Change (kA)</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.boardId}>
                <td>{r.tag ? `${r.tag} · ` : ''}{r.kva} kVA</td>
                <td>{r.boardId}</td>
                <td>{r.supply ?? <span style={{ color: 'var(--warn)' }}>Not in the file: keeps its present supply</span>}</td>
                <td className="num">{r.before.toFixed(2)}</td>
                <td className="num">{r.after.toFixed(2)}</td>
                <td className="num">{(r.after - r.before).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!matched && <p role="alert" style={{ color: 'var(--warn)' }}>No main board here matches a transformer in this file. Export the LV demand from this project, import it in MV Design Studio and export the supply from there.</p>}
      <p className="m">The file is kept with this project and used in place of the MV side for calculations. Your MV side entries are not changed or deleted.</p>
      {pkg.notCovered.length > 0 && <p className="m">Not carried by the file: {pkg.notCovered.join(' ')}</p>}
      <div className="modal-actions">
        <button className="chip" onClick={onClose}>{onUse ? 'Cancel' : 'Close'}</button>
        {onUse && <button className="chip primary" disabled={!matched} onClick={onUse}>Use in calculations</button>}
      </div>
    </Modal>
  );
}
