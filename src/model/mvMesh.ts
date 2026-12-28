import type { MvLink, Project } from '../types';
import { MV_CABLE_SIZES } from '../calc/mvRing';

/** The links of an MV mesh: reading them safely from a file, and editing them. The calculation is src/calc/mvMesh.ts. */

/** `grid:<id>` or `grid:<id>:B`: a link's end on an intake. Any other text is an RMU's name. */
export const gridEnd = (id: string, section: 'A' | 'B' = 'A') => `grid:${id}${section === 'B' ? ':B' : ''}`;
export function intakeOfEnd(end: string): { gridId: string; section: 'A' | 'B' } | undefined {
  if (!end.startsWith('grid:')) return undefined;
  const id = end.slice(5);
  return id.endsWith(':B') ? { gridId: id.slice(0, -2), section: 'B' } : { gridId: id, section: 'A' };
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : '');
const positive = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

/** One stored link as the app reads it: unknown values are left out. */
function readLink(x: unknown): MvLink | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const l = x as Record<string, unknown>;
  const csa = typeof l.csaMm2 === 'number' && MV_CABLE_SIZES.includes(l.csaMm2) ? l.csaMm2 : undefined;
  const out: MvLink = { name: text(l.name), from: text(l.from), to: text(l.to) };
  const lengthM = positive(l.lengthM), ratedA = positive(l.ratedA), r = positive(l.rOhmPerKm), xx = positive(l.xOhmPerKm);
  if (lengthM) out.lengthM = lengthM;
  if (csa) out.csaMm2 = csa;
  if (l.metal === 'cu' || l.metal === 'al') out.metal = l.metal;
  if (ratedA) out.ratedA = ratedA;
  if (r) out.rOhmPerKm = r;
  if (xx) out.xOhmPerKm = xx;
  if (l.ends === 'directional' || l.ends === 'switches') out.ends = l.ends;
  if (l.openEnd === 'from' || l.openEnd === 'to') out.openEnd = l.openEnd;
  return out;
}

/** More links than any project has: a file with more is read up to here. */
export const MAX_LINKS = 500;
export const mvLinksOver = (project: Pick<Project, 'mvLinks'>): boolean => Array.isArray(project.mvLinks) && project.mvLinks.length > MAX_LINKS;

const read = new WeakMap<object, MvLink[]>();
const NONE: MvLink[] = [];

/** The project's links, safe to use whatever the file holds. */
export function mvLinksOf(project: Pick<Project, 'mvLinks'>): MvLink[] {
  const raw = project.mvLinks as unknown;
  if (!Array.isArray(raw) || !raw.length) return NONE;
  let out = read.get(raw);
  if (!out) read.set(raw, (out = raw.slice(0, MAX_LINKS).flatMap((x) => readLink(x) ?? [])));
  return out;
}

/** The project with these links; the fields are left off when there are none. */
function withLinks(project: Project, links: MvLink[]): Project {
  const { mvLinks: _l, ...rest } = project;
  return links.length ? { ...project, mvLinks: links } : rest;
}

export function nextLinkName(project: Project): string {
  const used = new Set(mvLinksOf(project).map((l) => l.name.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = `L${String(n).padStart(2, '0')}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

export function addMvLink(project: Project, patch: Partial<MvLink> = {}): { project: Project; link: MvLink } {
  const link: MvLink = { name: nextLinkName(project), from: '', to: '', ...patch };
  return { project: withLinks(project, [...mvLinksOf(project), link]), link };
}

/** Change one link; a field patched to undefined is dropped. */
export function updateMvLink(project: Project, index: number, patch: Partial<MvLink>): Project {
  const links = mvLinksOf(project);
  if (!links[index]) return project;
  const next = Object.fromEntries(Object.entries({ ...links[index], ...patch }).filter(([, v]) => v !== undefined)) as unknown as MvLink;
  return JSON.stringify(next) === JSON.stringify(links[index]) ? project : withLinks(project, links.map((l, i) => (i === index ? next : l)));
}

export const removeMvLink = (project: Project, index: number): Project => withLinks(project, mvLinksOf(project).filter((_, i) => i !== index));

export function setMvLinksParallel(project: Project, on: boolean): Project {
  const { mvLinksParallel: _p, ...rest } = project;
  return on ? { ...project, mvLinksParallel: true } : rest;
}

const changeEnds = (project: Project, end: (e: string) => string): Project =>
  mvLinksOf(project).length ? withLinks(project, mvLinksOf(project).map((l) => ({ ...l, from: end(l.from), to: end(l.to) }))) : project;

/** The links that end on an RMU follow its new name. */
export const renameRmuInLinks = (project: Project, from: string, to: string): Project => changeEnds(project, (e) => (e === from ? to : e));
/** A removed RMU's links keep their data with that end to be picked again. */
export const dropRmuFromLinks = (project: Project, name: string): Project => changeEnds(project, (e) => (e === name ? '' : e));
export const dropGridFromLinks = (project: Project, gridId: string): Project => changeEnds(project, (e) => (intakeOfEnd(e)?.gridId === gridId ? '' : e));
