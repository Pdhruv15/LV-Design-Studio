import type { MvLink, Project } from '../types';
import { meshIntakeGap, meshKvs } from '../calc/mvMeshLevels';
import { mvCableOf, mvCableText, mvCableData, MV_CABLE_SIZES } from '../calc/mvRing';
import { mvMesh, type MvMesh, type MeshSeverity } from '../calc/mvMesh';
import { rmuRecord, rmuWays } from '../calc/hvSupply';
import { mvSwitchgearCheck } from '../calc/mvChecks';
import { gridEnd, intakeOfEnd, mvLinksOf, updateMvLink } from '../model/mvMesh';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** The MV mesh as forms on the load schedule's grid: the links (MV side → Grid & generators, where their data is
 * typed), the RMUs on the mesh (RMUs tab) and its intakes. */

export const UNCONFIRMED = 'parallel running not confirmed';
const ENDS: { value?: MvLink['ends']; label: string }[] = [{ label: 'Breakers · differential' }, { value: 'directional', label: 'Breakers · directional' }, { value: 'switches', label: 'Load-break switches' }];
const NAME = 0, FROM = 1, TO = 2, LENGTH = 3, CABLE = 4, RATED = 5, R = 6, X = 7, END_KIND = 8, STATE = 9;
export const LINK_STATUS = 15;
export const MESH_RMU_STATUS = 9;
export const INTAKE_CHECK = 6;

export interface MvMeshSheet extends SheetModel {
  rows: { severity: MeshSeverity; name: string }[];
}

/** The MV LINKS block is there once a project has links, or an RMU with breaker cable ways to link. */
export const meshUsed = (project: Project) => mvLinksOf(project).length > 0 || (project.rmus ?? []).some((r) => !!r.config && !!rmuWays(r.config).breakers);

/** What FROM and TO offer, as [text shown, link end]: the intakes, then the RMUs on no loop. */
export function linkEndChoices(project: Project): [string, string][] {
  const intakes = (project.gridSources ?? []).flatMap((g): [string, string][] => (g.couplerOpen
    ? [[`${g.id} · bus A`, gridEnd(g.id)], [`${g.id} · bus B`, gridEnd(g.id, 'B')]]
    : [[g.name && g.name !== g.id ? `${g.id} ${g.name}` : g.id, gridEnd(g.id)]]));
  const loops = new Set((project.mvLoops ?? []).map((l) => l.id));
  const names = [...new Set([...(project.rmus ?? []).map((r) => r.name.trim()), ...project.boards.flatMap((b) => (!b.upstreamId && b.rmu?.trim() ? [b.rmu.trim()] : []))])];
  const free = names.filter((n) => { const r = rmuRecord(project, n); return !(r?.loopId && loops.has(r.loopId)) && !(r?.altLoopId && loops.has(r.altLoopId)); });
  return [...intakes, ...free.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((n): [string, string] => [n, n])];
}

const endText = (choices: [string, string][], end: string) => {
  if (!end) return '';
  const intake = intakeOfEnd(end);
  // With the coupler closed, a link entered on bus B shows as the intake.
  const hit = choices.find(([, v]) => v === end) ?? (intake && choices.find(([, v]) => v === gridEnd(intake.gridId)));
  return hit ? hit[0] : intake ? intake.gridId : end;
};
/** An end as results name it: the RMU, or the intake's id. */
const endName = (end: string) => { const i = intakeOfEnd(end); return i ? i.gridId : end; };
const openText = (l: MvLink, end: 'from' | 'to') => `N/O at ${endName(end === 'from' ? l.from : l.to) || end.toUpperCase()}`;

export function buildMvLinkSheet(project: Project, mesh: MvMesh | undefined = mvMesh(project)): MvMeshSheet {
  const choices = linkEndChoices(project);
  const rows: MvMeshSheet['rows'] = [], data: (string | number)[][] = [], styles: Record<string, string> = {};
  const show = (v: number | undefined, d = 1) => (v === undefined ? '—' : fmt(v, d));
  const links = mvLinksOf(project);
  links.forEach((l, i) => {
    const res = mesh?.links[i];
    const size = l.csaMm2 ? mvCableData({ csaMm2: l.csaMm2, metal: l.metal ?? 'cu' }) : undefined;
    data.push([
      l.name, endText(choices, l.from), endText(choices, l.to),
      l.lengthM === undefined ? '' : l.lengthM.toLocaleString('en-US', { maximumFractionDigits: 1 }),
      l.csaMm2 ? mvCableText({ csaMm2: l.csaMm2, metal: l.metal ?? 'cu' }) : '',
      l.ratedA === undefined ? '' : fmtUpTo(l.ratedA, 1),
      l.rOhmPerKm !== undefined ? fmtUpTo(l.rOhmPerKm, 4) : size ? size.r.toFixed(4) : '',
      l.xOhmPerKm !== undefined ? fmtUpTo(l.xOhmPerKm, 4) : size ? size.x.toFixed(3) : '',
      (ENDS.find((e) => e.value === l.ends) ?? ENDS[0]).label,
      l.openEnd ? openText(l, l.openEnd) : 'Closed',
      show(res?.normalA), res?.toward ?? '—', show(res?.worstA), res?.when ?? '—', show(res?.pct),
      res?.status.text ?? '—'
    ]);
    for (let x = STATE + 1; x <= LINK_STATUS; x++) styles[cellName(x, i)] = STYLE.calc;
    if (l.rOhmPerKm === undefined) styles[cellName(R, i)] = STYLE.muted;
    if (l.xOhmPerKm === undefined) styles[cellName(X, i)] = STYLE.muted;
    rows.push({ severity: res?.status.severity ?? 'none', name: l.name });
  });
  const titles = ['NAME', 'FROM', 'TO', 'LENGTH m', 'CABLE', 'RATED A', 'R Ω/km (20 °C)', 'X Ω/km (typical)', 'ENDS', 'STATE', 'CURRENT A', 'TOWARDS', 'WORST A', 'WHEN', '% OF RATED', 'STATUS'];
  const widths = [60, 190, 190, 90, 140, 80, 110, 120, 200, 120, 110, 110, 110, 160, 110, 200];
  const sources: Record<number, string[]> = {
    [FROM]: ['', ...choices.map(([t]) => t)], [TO]: ['', ...choices.map(([t]) => t)],
    [CABLE]: ['', ...(['cu', 'al'] as const).flatMap((metal) => MV_CABLE_SIZES.map((csaMm2) => mvCableText({ csaMm2, metal })))],
    [END_KIND]: ENDS.map((e) => e.label), [STATE]: ['Closed']
  };
  const mark = mesh?.unconfirmed ? ` · ${UNCONFIRMED}` : '';
  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: x <= STATE, align: x === LINK_STATUS || x === FROM || x === TO || x === NAME ? 'left' : 'center', ...(sources[x] ? { source: sources[x] } : {}) })),
    data,
    merges: {},
    groups: [{ title: 'LINK', colspan: 3 }, { title: 'CABLE', colspan: 5 }, { title: 'SWITCHING', colspan: 2 }, { title: `NORMAL${mark}`, colspan: 2 }, { title: `WORST OF ONE OUTAGE${mark}`, colspan: 3 }, { title: '', colspan: 1 }],
    styles,
    editable: (y, x) => y < links.length && x <= STATE,
    choicesAt: (y, x) => (x === STATE && links[y] ? ['Closed', openText(links[y], 'from'), openText(links[y], 'to')] : undefined),
    freezeColumns: 1,
    shape: JSON.stringify([links.length, choices]),
    rows
  };
}

const decimal = (v: string) => (/^(\d+(\.\d*)?|\.\d+)$/.test(v) ? Number(v) : NaN);

/** Applies typed, picked or pasted values to the links. A blank clears the value. */
export function applyMvLinkEdits(project: Project, sheet: MvMeshSheet, edits: SheetEdit[]): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [], messages: string[] = [];
  const choices = linkEndChoices(project);
  let p = project;
  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const link = mvLinksOf(p)[e.y];
    const v = String(e.value ?? '').trim();
    if (!link || v === String(sheet.data[e.y][e.x])) continue;
    const where = link.name || `link ${e.y + 1}`;
    const blank = v === '' || v === '—';
    let patch: Partial<MvLink>;
    if (e.x === NAME) {
      if (blank) { rejected.push(`link ${e.y + 1}: NAME may not be blank`); continue; }
      if (mvLinksOf(p).some((o, i) => i !== e.y && o.name.toLowerCase() === v.toLowerCase())) { rejected.push(`${v} is already a link`); continue; }
      patch = { name: v };
    } else if (e.x === FROM || e.x === TO) {
      const hit = choices.find(([t, value]) => t.toLowerCase() === v.toLowerCase() || value.toLowerCase() === v.toLowerCase());
      if (!blank && !hit) { rejected.push(`${where}: ${v} is not an intake or an RMU on no loop`); continue; }
      patch = e.x === FROM ? { from: hit?.[1] ?? '' } : { to: hit?.[1] ?? '' };
    } else if (e.x === CABLE) {
      const cable = blank ? undefined : mvCableOf(v);
      if (!blank && !cable) { rejected.push(`${where}: CABLE is 95 to 300 mm² Cu or Al`); continue; }
      // R and X typed over belong to the cable they were typed for, and so does its rating.
      const changed = !!link.csaMm2 && (cable?.csaMm2 !== link.csaMm2 || cable?.metal !== (link.metal ?? 'cu'));
      patch = { csaMm2: cable?.csaMm2, metal: cable?.metal, ...(changed ? { ratedA: undefined, rOhmPerKm: undefined, xOhmPerKm: undefined } : {}) };
    } else if (e.x === END_KIND) {
      const kind = ENDS.find((o) => o.label.toLowerCase() === v.toLowerCase());
      if (!kind) { rejected.push(`${where}: ENDS is ${ENDS.map((o) => o.label).join(', ')}`); continue; }
      patch = { ends: kind.value };
    } else if (e.x === STATE) {
      const openEnd = v.toLowerCase() === openText(link, 'from').toLowerCase() ? 'from' : v.toLowerCase() === openText(link, 'to').toLowerCase() ? 'to' : undefined;
      if (!openEnd && v.toLowerCase() !== 'closed') { rejected.push(`${where}: STATE is Closed, ${openText(link, 'from')} or ${openText(link, 'to')}`); continue; }
      patch = { openEnd };
    } else {
      const bare = v.replace(/\s*(m|A|Ω\/km)$/i, '');
      // R and X are under 1: their comma is a decimal comma, never a thousands separator.
      const n = blank ? undefined : decimal((e.x === R || e.x === X ? bare : bare.replace(/,(?=\d{3}\b)/g, '')).replace(',', '.'));
      if (n !== undefined && !(Number.isFinite(n) && n > 0)) { rejected.push(`${where}: ${sheet.cols[e.x].title} must be more than 0`); continue; }
      patch = e.x === LENGTH ? { lengthM: n } : e.x === RATED ? { ratedA: n } : e.x === R ? { rOhmPerKm: n } : { xOhmPerKm: n };
    }
    const next = updateMvLink(p, e.y, patch);
    if (next !== p) { p = next; messages.push(`Updated ${where} (undo with ⌘Z)`); }
  }
  return { project: p, rejected, messages };
}

const readOnly = (cols: { title: string; width: number; left?: boolean }[], data: (string | number)[][]) => {
  const styles: Record<string, string> = {};
  data.forEach((row, y) => row.forEach((_, x) => { styles[cellName(x, y)] = STYLE.calc; }));
  return { cols: cols.map((c) => ({ title: c.title, width: c.width, input: false, align: c.left ? 'left' as const : 'center' as const })), data, merges: {}, styles, editable: () => false, shape: JSON.stringify([data.length, cols.length]) };
};

/** The RMUs on the mesh, in name order. */
export function buildMeshRmuSheet(project: Project, mesh: MvMesh | undefined = mvMesh(project)): MvMeshSheet | undefined {
  if (!mesh?.rmus.length) return undefined;
  const show = (v: number | undefined) => (v === undefined ? '—' : fmt(v, 2));
  const data = mesh.rmus.map((r) => [r.name, rmuRecord(project, r.name)?.config?.trim().toUpperCase() ?? '', show(r.vNormal), show(r.vWorst), r.vWhen ?? '—', show(r.maxKa), r.ratedKa ? fmtUpTo(r.ratedKa, 1) : '—', show(r.minKa), r.minWhen ?? '—', r.status.text]);
  const kvs = meshKvs(project);
  const mark = mesh.unconfirmed ? ` · ${UNCONFIRMED}` : '';
  return {
    ...readOnly([{ title: 'NAME', width: 130, left: true }, { title: 'CONFIG', width: 90 }, { title: 'NORMAL', width: 90 }, { title: 'WORST', width: 90 }, { title: 'WHEN', width: 150 }, { title: 'MAX', width: 90 }, { title: 'RATED', width: 80 }, { title: 'MIN', width: 90 }, { title: 'WHEN', width: 150 }, { title: 'STATUS', width: 200, left: true }], data),
    groups: [{ title: 'MESH RMU', colspan: 2 }, { title: `VOLTAGE % of ${kvs.length > 1 ? 'nominal' : `${fmtUpTo(kvs[0], 1)} kV`}${mark}`, colspan: 3 }, { title: `FAULT kA${mark}`, colspan: 4 }, { title: '', colspan: 1 }],
    rows: mesh.rmus.map((r) => ({ name: r.name, severity: r.status.severity }))
  };
}

/** The mesh's intakes: the MV switchgear check on the mesh level. */
export function buildMeshIntakeSheet(project: Project, mesh: MvMesh | undefined = mvMesh(project)): MvMeshSheet | undefined {
  if (!mesh?.intakes.length) return undefined;
  const show = (v: number | undefined) => (v === undefined ? '—' : fmt(v, 2));
  const checks = mesh.intakes.map((i) => {
    const g = (project.gridSources ?? []).find((x) => x.id === i.gridId);
    return g && i.maxKa ? mvSwitchgearCheck(project, g) : undefined;
  });
  const data = mesh.intakes.map((i, k) => [i.label, show(i.ownKa), show(i.maxKa), show(i.minKa), i.ratedKa ? fmtUpTo(i.ratedKa, 1) : '—', show(i.vPct), checks[k]?.text ?? (i.ratedKa ? `— not checked: ${meshIntakeGap(project, i.gridId) ?? 'no fault level'}` : '—')]);
  const mark = mesh.unconfirmed ? ` · ${UNCONFIRMED}` : '';
  return {
    ...readOnly([{ title: 'NAME', width: 160, left: true }, { title: 'ITS OWN kA', width: 100 }, { title: 'MAX kA', width: 100 }, { title: 'MIN kA', width: 100 }, { title: 'RATED kA (entered)', width: 150 }, { title: 'BUSBAR V %', width: 100 }, { title: "CHECK (today's MV switchgear check, on the mesh level)", width: 520, left: true }], data),
    groups: [{ title: 'MV INTAKE', colspan: 2 }, { title: `WITH THE MESH${mark}`, colspan: 2 }, { title: 'SWITCHBOARD', colspan: 3 }],
    rows: mesh.intakes.map((i, k) => ({ name: i.name, severity: checks[k]?.status ?? 'none' }))
  };
}
