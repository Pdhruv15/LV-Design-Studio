import type { Project } from '../types';
import type { Status } from '../calc/electrical';
import { mvMesh } from '../calc/mvMesh';
import { mvLinksOf, intakeOfEnd } from '../model/mvMesh';
import { rmuRecord } from '../calc/hvSupply';
import { mainBoards } from '../model/transformers';
import { boardTotals } from '../calc/summary';
import { mvCableData } from '../calc/mvRing';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { UNCONFIRMED } from './mvMeshSheet';
import type { Table } from './studyReport';

/** The design report's block on the MV mesh: the link schedule and the mesh RMUs. */
export function mvMeshReport(project: Project): { method: string[]; tables: Table[]; statuses: Status[] } | undefined {
  const mesh = mvMesh(project);
  if (!mesh) return undefined;
  const show = (v: number | undefined, d: number) => (v === undefined ? '—' : fmt(v, d));
  const endName = (end: string) => intakeOfEnd(end)?.gridId ?? (end || '—');
  const on = new Set(mesh.rmus.map((r) => r.name));
  const totals = mainBoards(project).filter((b) => on.has(b.rmu?.trim() ?? '') && !b.supply).map((b) => boardTotals(project, b.id));
  const atPf = totals.length && totals.every((t) => Math.abs(t.demandKw / Math.hypot(t.demandKw, t.demandKvar) - 0.9) < 0.005);
  const kv = (project.gridSources ?? [])[0]?.kv ?? 11;
  const mark = mesh.unconfirmed ? ` — ${UNCONFIRMED}` : '';
  const links = mvLinksOf(project).map((l, i) => {
    const r = mesh.links[i];
    const size = l.csaMm2 ? mvCableData({ csaMm2: l.csaMm2, metal: l.metal ?? 'cu' }) : undefined;
    const res = l.rOhmPerKm ?? size?.r, x = l.xOhmPerKm ?? size?.x;
    return [
      l.name, `${endName(l.from)} – ${endName(l.to)}`, l.lengthM === undefined ? '—' : l.lengthM.toLocaleString('en-US', { maximumFractionDigits: 1 }),
      l.csaMm2 ? `${l.csaMm2} ${l.metal === 'al' ? 'Al' : 'Cu'}` : '—', res && x ? `${res.toFixed(4)} / ${x.toFixed(3)}` : '—', l.ratedA === undefined ? '—' : fmtUpTo(l.ratedA, 1),
      l.openEnd ? `N/O at ${endName(l.openEnd === 'from' ? l.from : l.to)}` : 'Closed', show(r.normalA, 1), show(r.worstA, 1), r.when ?? '—', show(r.pct, 1)
    ];
  });
  const rmus = mesh.rmus.map((r) => [
    r.name, rmuRecord(project, r.name)?.config?.trim().toUpperCase() ?? '—', show(r.vNormal, 2), show(r.vWorst, 2), r.vWhen ?? '—', show(r.maxKa, 2),
    r.ratedKa ? fmtUpTo(r.ratedKa, 1) : '—', show(r.minKa, 2), r.status.severity === 'ok' ? 'OK' : r.status.text
  ]);
  const severities = [...mesh.links.map((l) => l.status.severity), ...mesh.rmus.map((r) => r.status.severity), ...mesh.messages.map((m) => (m.level === 'error' ? 'bad' : m.level === 'warn' ? 'warn' : 'note'))];
  return {
    method: [
      `MV link schedule${mark}: Mesh, ${fmtUpTo(kv, 1)} kV · loads: board maximum demand${atPf ? ' at power factor 0.9' : ''} · each intake behind its fault level, no-load voltage 100 % · worst of one link out, one intake supply out or one intake busbar out.`,
      ...mesh.messages.filter((m) => m.level !== 'note').map((m) => `${m.text}.`)
    ],
    tables: [
      { title: `MV LINK SCHEDULE${mark}`, headers: ['Link', 'From – to', 'Length m', 'Cable mm²', 'R / X Ω/km', 'Rated A', 'State', 'Normal A', 'Worst A', 'When', '% of rated'], rows: links },
      { title: `MESH RMUs: VOLTAGE AND FAULT LEVEL${mark}`, headers: ['RMU', 'Config', 'V % normal', 'V % worst', 'When', 'Max fault kA', 'Rated kA', 'Min fault kA', 'Status'], rows: rmus }
    ],
    statuses: severities.flatMap((s): Status[] => (s === 'ok' || s === 'bad' || s === 'warn' ? [s] : []))
  };
}
