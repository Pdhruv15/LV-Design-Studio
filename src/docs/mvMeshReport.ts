import type { Project } from '../types';
import { meshKvs } from '../calc/mvMeshLevels';
import type { Status } from '../calc/electrical';
import { mvMesh, type MvMesh } from '../calc/mvMesh';
import { rmuChecks, mvSwitchgearCheck } from '../calc/mvChecks';
import { meshGap, meshGridOf, meshIntakeGap } from '../calc/mvMeshLevels';
import { mvLinksOf, intakeOfEnd } from '../model/mvMesh';
import { rmuRecord } from '../calc/hvSupply';
import { mainBoards } from '../model/transformers';
import { boardTotals } from '../calc/summary';
import { mvCableData } from '../calc/mvRing';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { UNCONFIRMED } from './mvMeshSheet';
import type { Table } from './studyReport';

const rating = (mesh: MvMesh, name: string, project: Project) => {
  const r = mesh.rmus.find((x) => x.name === name)!;
  if (r.maxKa === undefined) return { v: `— ${meshGap(meshGridOf(project, name), 'max') ?? ''}`.trim(), s: 'warn' as const };
  if (!r.ratedKa) return '—';
  const check = rmuChecks(project).find((c) => c.rmu === name)?.checks.find((c) => c.label === 'Short-time rating');
  return check?.status === 'bad' ? { v: 'kA rating below the fault', s: 'bad' as const } : { v: 'PASS', s: 'ok' as const };
};

/** The short circuit report's table of the mesh RMUs: fault levels only, voltages and currents are in Load flow. */
export function mvMeshFaultReport(project: Project): { tables: Table[]; statuses: Status[] } | undefined {
  const mesh = mvMesh(project);
  if (!mesh) return undefined;
  const show = (v: number | undefined) => (v === undefined ? '—' : fmt(v, 2));
  const mark = mesh.unconfirmed ? ` — ${UNCONFIRMED}` : '';
  const results = mesh.rmus.map((r) => rating(mesh, r.name, project));
  const rows = mesh.rmus.map((r, i) => [r.name, show(r.maxKa), r.ratedKa ? fmtUpTo(r.ratedKa, 1) : '—', show(r.minKa), r.minWhen ?? '—', results[i]]);
  return {
    tables: [{ title: `MESH RMUs: FAULT LEVEL${mark}`, headers: ['RMU', 'Max fault kA', 'Rated kA', 'Min fault kA', 'When (minimum)', 'Result'], rows }, intakeTable(project, mesh, mark)],
    statuses: [...results.flatMap((c): Status[] => (typeof c === 'string' ? [] : [c.s])), ...intakeStatuses(project, mesh)]
  };
}

const intakeCheck = (project: Project, i: MvMesh['intakes'][number]) => {
  const g = (project.gridSources ?? []).find((x) => x.id === i.gridId);
  return g && i.maxKa ? mvSwitchgearCheck(project, g) : undefined;
};

const intakeStatuses = (project: Project, mesh: MvMesh): Status[] => mesh.intakes.flatMap((i): Status[] => { const c = intakeCheck(project, i); return c ? [c.status] : []; });

function intakeTable(project: Project, mesh: MvMesh, mark: string): Table {
  const show = (v: number | undefined) => (v === undefined ? '—' : fmt(v, 2));
  return {
    title: `MV INTAKE SWITCHBOARDS${mark}`, headers: ['Intake', 'Max fault kA', 'Min fault kA', 'Rated kA', 'Check', 'Result'],
    rows: mesh.intakes.map((i) => {
      const c = intakeCheck(project, i);
      return [i.label, show(i.maxKa), show(i.minKa), i.ratedKa ? fmtUpTo(i.ratedKa, 1) : '—',
        c?.text ?? (i.ratedKa ? `not checked: ${meshIntakeGap(project, i.gridId) ?? 'no fault level'}` : 'no rating entered'),
        c ? { v: c.status === 'ok' ? 'PASS' : 'FAIL', s: c.status } : '—'];
    })
  };
}

/** The design report's block on the MV mesh: the link schedule and the mesh RMUs. */
export function mvMeshReport(project: Project): { method: string[]; tables: Table[]; statuses: Status[] } | undefined {
  const mesh = mvMesh(project);
  if (!mesh) return undefined;
  const show = (v: number | undefined, d: number) => (v === undefined ? '—' : fmt(v, d));
  const endName = (end: string) => intakeOfEnd(end)?.gridId ?? (end || '—');
  const on = new Set(mesh.rmus.map((r) => r.name));
  const totals = mainBoards(project).filter((b) => on.has(b.rmu?.trim() ?? '') && !b.supply).map((b) => boardTotals(project, b.id));
  const atPf = totals.length && totals.every((t) => Math.abs(t.demandKw / Math.hypot(t.demandKw, t.demandKvar) - 0.9) < 0.005);
  const kvs = meshKvs(project);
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
    r.ratedKa ? fmtUpTo(r.ratedKa, 1) : '—', show(r.minKa, 2), r.status.severity === 'ok' ? 'PASS' : r.status.text
  ]);
  const severities = [...mesh.links.map((l) => l.status.severity), ...mesh.rmus.map((r) => r.status.severity), ...mesh.messages.map((m) => (m.level === 'error' ? 'bad' : m.level === 'warn' ? 'warn' : 'note'))];
  return {
    method: [
      `MV link schedule${mark}: Mesh, ${kvs.map((v) => fmtUpTo(v, 1)).join(' and ')} kV · MV cable R at 90 °C · loads: board maximum demand${atPf ? ' at power factor 0.9' : ''} · each intake behind its fault level, no-load voltage 100 % · worst of one link out, one intake supply out or one intake busbar out.`,
      ...mesh.messages.filter((m) => m.level !== 'note').map((m) => `${m.text}.`)
    ],
    tables: [
      { title: `MV LINK SCHEDULE${mark}`, headers: ['Link', 'From – to', 'Length m', 'Cable mm²', 'R / X Ω/km', 'Rated A', 'State', 'Normal A', 'Worst A', 'When', '% of rated'], rows: links },
      { title: `MESH RMUs: VOLTAGE AND FAULT LEVEL${mark}`, headers: ['RMU', 'Config', 'V % normal', 'V % worst', 'When', 'Max fault kA', 'Rated kA', 'Min fault kA', 'Status'], rows: rmus }
    ],
    statuses: severities.flatMap((s): Status[] => (s === 'ok' || s === 'bad' || s === 'warn' ? [s] : []))
  };
}
