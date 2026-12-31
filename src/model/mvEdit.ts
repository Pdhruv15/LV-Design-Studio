import type { MvSource, Project } from '../types';
import { rmuRecord } from '../calc/hvSupply';
import { updateMvSource, nextMvSourceId } from './hvSupply';
import { assignSubstationLoop } from './mvLoops';
import { withAlternates } from './mvPrimary';
import { renameSubstation, substationRows, txRmu, txSubstation, updateSubstation } from './substations';
import { mainBoards, setRmu, setSubstation, setTransformer, txTag } from './transformers';

/** Edit windows of the MV side (proposal 2026-12-17): each window keeps a draft and Save applies all of it in one project
 * (one undo step). The draft → project steps live here so they are checked without the screen. */

/** The ranges a typed number must be in (the windows show them with checkNumber; the model refuses the same values). */
export interface MvRule { min?: number; max?: number; minExclusive?: boolean; unit?: string }
export const TX_RULES = {
  kva: { min: 0, minExclusive: true, unit: 'kVA' },
  zPct: { min: 0.5, max: 20, unit: '%' },
  xr: { min: 0, minExclusive: true },
  tapPct: { min: -15, max: 15, unit: '%' },
  primaryKv: { min: 0, minExclusive: true, unit: 'kV' }
} satisfies Record<string, MvRule>;
export const GEN_RULES = {
  kva: { min: 0, minExclusive: true, unit: 'kVA' },
  units: { min: 1 },
  ratedPf: { min: 0.1, max: 1 },
  xdPct: { min: 0, max: 100, minExclusive: true, unit: '%' },
  xr: { min: 0, minExclusive: true },
  zPct: { min: 0, max: 30, minExclusive: true, unit: '%' },
  lvKv: { min: 0, minExclusive: true, unit: 'kV' }
} satisfies Record<string, MvRule>;

export const within = (v: number | undefined, r: MvRule): boolean =>
  v === undefined || (Number.isFinite(v) && (r.min === undefined || (r.minExclusive ? v > r.min : v >= r.min)) && (r.max === undefined || v <= r.max));
const clean = (s?: string) => s?.trim() || undefined;
const key = (s: string) => s.trim().toLowerCase();

export interface EditResult { project: Project; message: string; problem?: string }

// ---- Substation ----------------------------------------------------------------------------------------------------

export interface SubstationDraft { name: string; loopId?: string; building: string }

export function substationDraftOf(project: Project, name: string): SubstationDraft {
  const row = substationRows(project).find((r) => key(r.name) === key(name));
  const loopId = row?.rmus.map((m) => rmuRecord(project, m.name)?.loopId).find((l) => !!l && (project.mvLoops ?? []).some((x) => x.id === l));
  return { name: row?.name ?? name, loopId, building: row?.record?.building ?? '' };
}

/** Name, loop and room / building of a substation, in one project; a name another substation has is refused. */
export function applySubstationDraft(project: Project, from: string, draft: SubstationDraft): EditResult {
  const before = substationDraftOf(project, from);
  const to = draft.name.trim();
  if (!to) return { project, message: '', problem: 'Enter a name for the substation' };
  let p = project;
  const said: string[] = [];
  if (to !== before.name.trim()) {
    const r = renameSubstation(p, from, to);
    if (r.problem) return { project, message: '', problem: r.problem };
    p = r.project;
    said.push(`Renamed ${before.name} to ${to}`);
  }
  if ((draft.loopId ?? '') !== (before.loopId ?? '')) {
    p = assignSubstationLoop(p, to, draft.loopId || undefined);
    said.push(withAlternates(project, p, `${to} is on ${(project.mvLoops ?? []).find((l) => l.id === draft.loopId)?.name ?? 'no loop'}`));
  }
  if (draft.building.trim() !== before.building.trim()) {
    p = updateSubstation(p, to, { building: draft.building });
    said.push(`${to} room / building: ${draft.building.trim() || 'none'}`);
  }
  return { project: p, message: said.length ? `${said.join(' · ')} (undo with ⌘Z)` : '' };
}

// ---- Transformer ---------------------------------------------------------------------------------------------------

/** The numbers of a transformer window; blank (undefined) clears an optional one. */
export interface TxDraft {
  kva: number;
  zPct?: number;
  xr?: number;
  vectorGroup: string;
  primaryKv?: number;
  tapPct?: number;
  substation: string;
  rmu: string;
}

export function txDraftOf(project: Project, id: string): TxDraft | undefined {
  const b = project.boards.find((x) => x.id === id);
  if (!b) return undefined;
  return { kva: b.sourceKva ?? 0, zPct: b.sourceImpedancePct, xr: b.sourceXr, vectorGroup: b.vectorGroup ?? '', primaryKv: b.sourcePrimaryKv, tapPct: b.sourceTapPct, substation: b.substation?.trim() ?? '', rmu: b.rmu?.trim() ?? '' };
}

/** Every field of a transformer window in one project. A new kVA resets the impedance to the typical one, so the typed
 * impedance goes on after it. An RMU that is full, or a number out of range, refuses the whole save. */
export function applyTxDraft(project: Project, id: string, draft: TxDraft): EditResult {
  const was = txDraftOf(project, id);
  if (!was) return { project, message: '', problem: `No board ${id}` };
  const bad = (m: string): EditResult => ({ project, message: '', problem: m });
  if (!within(draft.kva, TX_RULES.kva) || !draft.kva) return bad('Rating must be more than 0 kVA');
  if (!within(draft.zPct, TX_RULES.zPct)) return bad('Impedance must be 0.5 to 20 %');
  if (!within(draft.xr, TX_RULES.xr)) return bad('X/R must be more than 0');
  if (!within(draft.tapPct, TX_RULES.tapPct)) return bad('Tap must be −15 to 15 %');
  if (!within(draft.primaryKv, TX_RULES.primaryKv)) return bad('Primary voltage must be more than 0 kV');
  const tag = txTag(project, id) ?? id;
  let p = project;
  const said: string[] = [];
  if (draft.kva !== was.kva) { p = setTransformer(p, id, draft.kva); said.push(`${tag} is ${draft.kva} kVA`); }
  const rmuChanged = draft.rmu !== was.rmu;
  if (rmuChanged) {
    const r = txRmu(p, id, draft.rmu);
    if (r.project === p && r.message) return bad(r.message);
    p = r.project;
    if (r.message) said.push(r.message);
  }
  if (draft.substation !== was.substation) {
    if (rmuChanged) p = setSubstation(p, id, draft.substation);
    else { const r = txSubstation(p, id, draft.substation); p = r.project; if (r.message) said.push(r.message); }
  }
  const fields = { sourceImpedancePct: draft.zPct, sourceXr: draft.xr, vectorGroup: clean(draft.vectorGroup), sourcePrimaryKv: draft.primaryKv, sourceTapPct: draft.tapPct || undefined };
  const now = p.boards.find((x) => x.id === id)!;
  const changed = (Object.keys(fields) as (keyof typeof fields)[]).some((k) => now[k] !== fields[k]);
  if (changed) {
    p = { ...p, boards: p.boards.map((b) => {
      if (b.id !== id) return b;
      const next = { ...b };
      for (const k of Object.keys(fields) as (keyof typeof fields)[]) { if (fields[k] === undefined) delete next[k]; else (next as Record<string, unknown>)[k] = fields[k]; }
      return next;
    }) };
    if (!said.length) said.push(`${tag} updated`);
  }
  return { project: p, message: said.length ? `${said.join(' · ')} (undo with ⌘Z)` : '' };
}

/** Take the transformer off a main board and off its RMU; the board and its load schedule stay. */
export function removeTransformer(project: Project, id: string): EditResult {
  if (!mainBoards(project).some((b) => b.id === id)) return { project, message: '', problem: `No main board ${id}` };
  const tag = txTag(project, id) ?? id;
  return { project: setRmu(setTransformer(project, id, undefined), id, undefined), message: `Removed ${tag} from ${id}; the board and its load schedule stay (undo with ⌘Z)` };
}

// ---- Generator and other MV sources --------------------------------------------------------------------------------

export interface GenDraft {
  name: string;
  kva: number;
  units: number;
  nPlusOne: boolean;
  ratedPf?: number;
  xdPct?: number;
  xdTransientPct?: number;
  xr?: number;
  section: 'A' | 'B';
  off: boolean;
  /** Step-up transformer; absent = connected directly at MV. */
  stepUp?: { kva: number; zPct: number; xr?: number; lvKv: number };
}

export function genDraftOf(s: MvSource): GenDraft {
  return { name: s.name, kva: s.kva, units: s.units ?? 1, nPlusOne: !!s.nPlusOne, ratedPf: s.ratedPf, xdPct: s.xdPct, xdTransientPct: s.xdTransientPct, xr: s.xr, section: s.section ?? 'A', off: !!s.off, ...(s.stepUp ? { stepUp: { ...s.stepUp } } : {}) };
}

/** Every field of a generator (or other MV source) window in one project. */
export function applyGenDraft(project: Project, id: string, draft: GenDraft): EditResult {
  const src = (project.mvSources ?? []).find((s) => s.id === id);
  if (!src) return { project, message: '', problem: `No MV source ${id}` };
  const bad = (m: string): EditResult => ({ project, message: '', problem: m });
  if (!draft.name.trim()) return bad('Enter a name');
  if (!within(draft.kva, GEN_RULES.kva) || !draft.kva) return bad('Rating must be more than 0 kVA');
  if (!within(draft.units, GEN_RULES.units) || !Number.isInteger(draft.units)) return bad('Sets must be a whole number, 1 or more');
  if (!within(draft.ratedPf, GEN_RULES.ratedPf)) return bad('Rated power factor must be 0.1 to 1');
  if (!within(draft.xdPct, GEN_RULES.xdPct) || !within(draft.xdTransientPct, GEN_RULES.xdPct)) return bad('Reactance must be more than 0 and up to 100 %');
  if (!within(draft.xr, GEN_RULES.xr)) return bad('X/R must be more than 0');
  const su = draft.stepUp;
  if (su && (!within(su.kva, GEN_RULES.kva) || !su.kva || !within(su.zPct, GEN_RULES.zPct) || !su.zPct || !within(su.xr, GEN_RULES.xr) || !within(su.lvKv, GEN_RULES.lvKv) || !su.lvKv)) return bad('Step-up transformer: enter kVA, Z % (up to 30) and LV kV above 0');
  const rotating = src.kind === 'generator';
  const patch: Partial<MvSource> = {
    name: draft.name.trim(), kva: draft.kva, units: draft.units > 1 ? draft.units : undefined, section: draft.section === 'B' ? 'B' : undefined,
    off: draft.off || undefined, stepUp: su ? { kva: su.kva, zPct: su.zPct, ...(su.xr ? { xr: su.xr } : {}), lvKv: su.lvKv } : undefined,
    ...(rotating ? { nPlusOne: draft.nPlusOne || undefined, ratedPf: draft.ratedPf, xdPct: draft.xdPct, xdTransientPct: draft.xdTransientPct, xr: draft.xr } : {})
  };
  const p = updateMvSource(project, id, patch);
  return { project: p, message: `Updated ${patch.name} (undo with ⌘Z)` };
}

/** A copy of an MV source with a new id and the name "<name> copy" (a number after it when that is taken). */
export function duplicateMvSource(project: Project, id: string): EditResult & { id?: string } {
  const src = (project.mvSources ?? []).find((s) => s.id === id);
  if (!src) return { project, message: '', problem: `No MV source ${id}` };
  const names = new Set((project.mvSources ?? []).map((s) => s.name));
  let name = `${src.name} copy`;
  for (let n = 2; names.has(name); n++) name = `${src.name} copy ${n}`;
  const copy: MvSource = { ...src, id: nextMvSourceId(project), name };
  const list = project.mvSources!;
  const at = list.findIndex((s) => s.id === id);
  return { project: { ...project, mvSources: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] }, id: copy.id, message: `Added ${name} (undo with ⌘Z)` };
}

/** Out of service / back in service. */
export function toggleMvSourceOff(project: Project, id: string): EditResult {
  const src = (project.mvSources ?? []).find((s) => s.id === id);
  if (!src) return { project, message: '', problem: `No MV source ${id}` };
  return { project: updateMvSource(project, id, { off: src.off ? undefined : true }), message: `${src.name} is ${src.off ? 'in' : 'out of'} service (undo with ⌘Z)` };
}
