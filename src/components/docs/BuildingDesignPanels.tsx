import { X } from 'lucide-react';
import { Modal } from '../ui';
import { useMemo, useState } from 'react';
import type { BuildingInfo, Project, ProjectBuilding } from '../../types';
import { buildingCount, surplusDbs } from '../../calc/building';
import { addServices, generateBuildingDbs, plannedDbs, servicesFromAssessment, type ServiceItem } from '../../calc/buildingDesign';
import { reconcileLumps } from '../../calc/loadAssessmentLumps';
import { txt } from '../../util/format';

const hasLumps = (p: Project) => !!p.loadAssessment && p.feeders.some((f) => f.fromRoom?.startsWith('la:') || f.fromRoom?.startsWith('sp:'));
const lumpNote = (changes: { label: string; fromKw: number; toKw: number }[]) => (changes.length ? `; the assessment's lump feeders were reduced: ${changes.map((c) => `${c.label} ${Math.round(c.fromKw)} to ${Math.round(c.toKw)} kW`).join(', ')}` : '');
/** Flats on one level: unit type and how many per floor. */
export function LevelUnitsDialog({ info, b, levelId, onSave, onClose }: { info: BuildingInfo; b: ProjectBuilding; levelId: string; onSave: (u: { unitTypeId: string; count: number }[]) => void; onClose: () => void }) {
  const l = b.levels.find((x) => x.id === levelId)!;
  const [rows, setRows] = useState(l.units ?? []);
  const units = info.unitTypes ?? [];
  return (
    <Modal onClose={onClose} className="modal" style={{ maxWidth: 460 }}>
      <h3>Flats on {l.name}{(l.count ?? 1) > 1 ? ` (each of ${l.count} floors)` : ''}</h3>
      {!units.length ? <p className="m">Add unit types first, on the Flats tab.</p> : (
        <>
          {rows.map((r, i) => (
            <div key={i} className="row" style={{ gap: 8, margin: '4px 0' }}>
              <select className="bi-sel" value={r.unitTypeId} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, unitTypeId: e.target.value } : x)))}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              ×<input className="bi-num" style={{ width: 54 }} inputMode="numeric" value={r.count} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, count: Math.max(0, Math.round(Number(e.target.value) || 0)) } : x)))} /> per floor
              <button className="icon-btn" onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label="Remove"><X size={14} aria-hidden /></button>
            </div>
          ))}
          <button className="chip" onClick={() => setRows([...rows, { unitTypeId: units[0].id, count: 4 }])}>+ Unit type</button>
        </>
      )}
      <div className="modal-actions"><span className="sp" /><button className="chip" onClick={onClose}>Cancel</button><button className="chip primary" onClick={() => onSave(rows.filter((r) => r.count > 0))}>Save</button></div>
    </Modal>
  );
}

/** Generate the DBs and load schedules from the rooms and flats. */
export function GenerateDialog({ project, b, onDone, onClose }: { project: Project; b: ProjectBuilding; onDone: (p: Project, msg: string) => void; onClose: () => void }) {
  const plan = useMemo(() => plannedDbs(project, b.id), [project, b.id]);
  const [src, setSrc] = useState(b.riser?.fromBoardId ?? project.boards.find((x) => !x.upstreamId)?.id ?? '');
  const existing = plan.filter((d) => project.boards.some((x) => x.id === d.id)).length;
  const flats = plan.filter((d) => d.unit).length;
  const qty = buildingCount(b), surplus = surplusDbs(project, b);
  const [reduce, setReduce] = useState(true);
  return (
    <Modal onClose={onClose} className="modal" style={{ maxWidth: 560 }}>
      <h3>Generate DBs and load schedules — {b.name}</h3>
      <p>From the rooms and flats: <b>{plan.length} DBs</b>{qty > 1 ? ` for ${qty} identical buildings` : ''} ({plan.length - flats} common, {flats} flats), each with lighting, socket, A/C, water heater and cooker circuits by the room type rules, phases balanced, incomer sized with its length from the riser{flats ? ' and a kWh meter per flat' : ''}.</p>
      {surplus.length > 0 && <p className="warn">{surplus.length} DBs of buildings no longer counted are still in the project ({surplus.slice(0, 3).join(', ')}{surplus.length > 3 ? '…' : ''}): delete them on the System diagram if you do not need them.</p>}
      {existing > 0 && <p className="warn">{existing} of these DBs already exist: their generated circuits are replaced; circuits you added yourself are kept.</p>}
      <label className="row" style={{ gap: 8 }}>Fed from
        <select className="bi-sel" value={src} onChange={(e) => setSrc(e.target.value)}>{project.boards.filter((x) => (x.kind ?? (x.upstreamId ? 'DB' : 'MDB')) !== 'DB').map((x) => <option key={x.id} value={x.id}>{x.id} — {x.name}</option>)}</select>
      </label>
      <p className="m">Rooms with a DB chosen in “Served by” are left on that DB. Watts per point are placeholders (lighting 40 W, 13A socket 200 W, water heater 1.5 kW, cooker 3 kW, A/C by the rule) — edit them on each load schedule.</p>
      <div className="bi-plan">{plan.slice(0, 40).map((d) => <span key={d.id} className={project.boards.some((x) => x.id === d.id) ? 'm' : ''}>{d.id}</span>)}{plan.length > 40 && <span className="m">+{plan.length - 40} more</span>}</div>
      {hasLumps(project) && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} /> Reduce the load assessment's lump feeders by the load of these DBs, so it is not counted twice</label>}
      <div className="modal-actions"><span className="sp" /><button className="chip" onClick={onClose}>Cancel</button>
        <button className="chip primary" disabled={!plan.length || !src} onClick={() => {
          const r = generateBuildingDbs({ ...project, building: { ...project.building!, buildings: project.building!.buildings.map((x) => (x.id === b.id ? { ...x, riser: { ...x.riser, fromBoardId: src } } : x)) } }, b.id, src);
          const rec = reduce && hasLumps(r.project) ? reconcileLumps(r.project, r.project.loadAssessment!) : undefined;
          onDone(rec?.project ?? r.project, `${r.dbs.length} DBs, ${r.circuits} circuits${r.replaced ? ` (${r.replaced} earlier generated circuits replaced)` : ''} — check the load schedules${lumpNote(rec?.changes ?? [])}`);
        }}>Generate {plan.length} DBs</button>
      </div>
    </Modal>
  );
}

/** Common area services checklist: lifts, pumps, fans, lighting, EV… */
export function ServicesDialog({ project, b, onDone, onClose }: { project: Project; b: ProjectBuilding; onDone: (p: Project, msg: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<ServiceItem[]>(() => servicesFromAssessment(project, b.id));
  const [board, setBoard] = useState(b.riser?.fromBoardId ?? project.boards.find((x) => !x.upstreamId)?.id ?? '');
  const set = (id: string, patch: Partial<ServiceItem>) => setItems(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const total = items.reduce((s, x) => s + x.kw * x.qty, 0);
  const fromLa = items.some((x) => x.from);
  const [reduce, setReduce] = useState(true);
  return (
    <Modal onClose={onClose} className="modal" style={{ maxWidth: fromLa ? 780 : 640 }}>
      <h3>Common area services — {b.name}</h3>
      <p className="m">{fromLa ? 'Starting values from the load assessment where it has them, else typical values from the building (floors, car park area)' : 'Typical starting values from the building (floors, car park area)'} — placeholders, set your own kW.{buildingCount(b) > 1 ? ` This building stands for ${buildingCount(b)} identical ones: enter the quantity for all of them.` : ''} Each unit becomes a feeder; standby units are left out of the TCL duty; life-safety loads are marked essential.</p>
      <table className="bi-table">
        <thead><tr><th>Service</th><th>Qty</th><th>kW each</th><th>Standby</th><th>Essential</th>{fromLa && <th>From the load assessment</th>}</tr></thead>
        <tbody>
          {items.map((x) => (
            <tr key={x.id} className={x.qty ? '' : 'm'}>
              <td>{x.label}</td>
              <td><input className="bi-num" style={{ width: 48 }} inputMode="numeric" value={x.qty} onChange={(e) => set(x.id, { qty: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></td>
              <td><input className="bi-num" style={{ width: 60 }} inputMode="decimal" value={x.kw} onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) set(x.id, { kw: v }); }} /></td>
              <td><input className="bi-num" style={{ width: 40 }} inputMode="numeric" value={x.standby ?? 0} onChange={(e) => set(x.id, { standby: Math.max(0, Math.round(Number(e.target.value) || 0)) || undefined })} /></td>
              <td><input type="checkbox" checked={!!x.essential} onChange={(e) => set(x.id, { essential: e.target.checked || undefined })} /></td>
              {fromLa && <td className="m">{x.from ?? ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {hasLumps(project) && <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={reduce} onChange={(e) => setReduce(e.target.checked)} /> Reduce the load assessment's lump feeders by these services, so the load is not counted twice</label>}
      <div className="modal-actions">
        <label className="row" style={{ gap: 6 }}>On board <select className="bi-sel" value={board} onChange={(e) => setBoard(e.target.value)}>{project.boards.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}</select></label>
        <span className="m">{txt.power(total)} kW in {items.reduce((s, x) => s + x.qty, 0)} feeders</span>
        <span className="sp" /><button className="chip" onClick={onClose}>Cancel</button>
        <button className="chip primary" disabled={!board || !items.some((x) => x.qty)} onClick={() => {
          const r = addServices(project, board, items.filter((x) => x.qty > 0));
          const rec = reduce && hasLumps(r.project) ? reconcileLumps(r.project, r.project.loadAssessment!) : undefined;
          onDone(rec?.project ?? r.project, `Added ${r.added} service feeders on ${board}${lumpNote(rec?.changes ?? [])}`);
        }}>Add to {board}</button>
      </div>
    </Modal>
  );
}
