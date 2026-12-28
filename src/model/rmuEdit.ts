import type { Project, Rmu } from '../types';
import { rmuRecord, rmuWays } from '../calc/hvSupply';
import { updateRmu } from './hvSupply';
import { assignRmuLoop, setLoopNormallyOpen } from './mvLoops';
import { dropRmuFromLinks, renameRmuInLinks } from './mvMesh';
import { rmuUsed } from './substations';
import { mainBoards, rmuNames } from './transformers';

/** Pure edits behind the SLD "Edit RMU…" dialog: initial draft, rename across all references, and validated save. */

const sortRmus = (list: Rmu[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

/** Whether an RMU exists in the project (a record in `project.rmus`, or named on any main board). */
export const rmuExists = (project: Project, name: string): boolean => {
  const key = name.trim();
  return !!key && (!!rmuRecord(project, key) || rmuNames(project).includes(key));
};

/** Initial draft for the RMU edit dialog: the existing record (or a fresh `{ name }` when none exists),
 * with its effective substation from its first fed main board if present, else the record. */
export function rmuInitialDraft(project: Project, name: string): Rmu {
  const key = name.trim();
  const rec = rmuRecord(project, key);
  const boardSs = mainBoards(project).find((b) => b.rmu?.trim() === key && b.substation?.trim())?.substation?.trim();
  const substation = boardSs ?? rec?.substation?.trim() ?? undefined;
  return { ...(rec ?? { name: key }), name: key, ...(substation ? { substation } : {}) };
}

/** Rename an RMU everywhere it is referenced: main boards (`Board.rmu`), MV fault points (`FaultPoint.rmuName`),
 * `project.rmus` (preserving `loopId` and ratings), and earthing pit keys. Refused on empty or clashing names. */
export function renameRmu(project: Project, from: string, to: string): { project: Project; problem?: string } {
  const oldName = from.trim();
  const nextName = to.trim();
  if (!nextName) return { project, problem: 'Enter a name for the RMU' };
  if (nextName === oldName) return { project };
  const existing = [...new Set([...rmuNames(project), ...(project.rmus ?? []).map((r) => r.name.trim())])];
  if (existing.some((n) => n !== oldName && n.toLowerCase() === nextName.toLowerCase())) {
    return { project, problem: `${nextName} is already an RMU` };
  }
  const earthKey = (k: string) =>
    k.startsWith('rmu:') && k.endsWith(`:${oldName}`) && !k.endsWith(`:@${oldName}`)
      ? `${k.slice(0, k.length - oldName.length)}${nextName}`
      : k;
  const rekey = <T,>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [earthKey(k), v])) : o);
  // Link ends left over from a removed RMU of the new name would come back with it.
  const links = renameRmuInLinks(dropRmuFromLinks(project, nextName), oldName, nextName);
  return {
    project: {
      ...links,
      boards: project.boards.map((b) => (b.rmu?.trim() === oldName ? { ...b, rmu: nextName } : b)),
      ...(project.faultPoints
        ? { faultPoints: project.faultPoints.map((fp) => (fp.rmuName?.trim() === oldName ? { ...fp, rmuName: nextName } : fp)) }
        : {}),
      ...(project.mvLoops?.some((l) => l.sections)
        ? { mvLoops: project.mvLoops.map((l) => (l.sections ? { ...l, sections: l.sections
            // Pairs left over from a removed RMU of the new name would come back with it.
            .filter((s) => s.from !== nextName && s.to !== nextName)
            .map((s) => ({ ...s, from: s.from === oldName ? nextName : s.from, to: s.to === oldName ? nextName : s.to }))
            .filter((s) => s.from !== s.to) } : l)) }
        : {}),
      ...(project.rmus
        ? { rmus: sortRmus(project.rmus.map((r) => (r.name.trim() === oldName ? { ...r, name: nextName } : r))) }
        : {}),
      ...(project.earthingPlan
        ? {
            earthingPlan: {
              ...project.earthingPlan,
              ...(project.earthingPlan.pits ? { pits: rekey(project.earthingPlan.pits) } : {}),
              ...(project.earthingPlan.unlinked ? { unlinked: project.earthingPlan.unlinked.map(earthKey) } : {})
            }
          }
        : {}),
      ...(project.earthPitIds ? { earthPitIds: rekey(project.earthPitIds) } : {})
    }
  };
}

const badPositive = (v: number | undefined): boolean => v !== undefined && (!Number.isFinite(v) || v <= 0);

/** Save edits from the RMU dialog as one pure project transition: validates name, tee-off count and positive ratings,
 * renames references if needed, syncs substation changes to fed main boards, updates the RMU record (creating it if
 * absent), aligns loop source and keeps a single normally open switch per loop. */
export function saveRmu(project: Project, originalName: string, draft: Rmu): { project: Project; name: string; problem?: string } {
  const oldName = originalName.trim();
  const nextName = draft.name.trim();
  if (!nextName) return { project, name: oldName, problem: 'Enter a name for the RMU' };

  const prevRec = rmuRecord(project, oldName);
  const prevConfig = prevRec?.config?.trim().toUpperCase() || undefined;
  const config = draft.config?.trim().toUpperCase() || undefined;
  const used = rmuUsed(project, oldName);
  if (config && config !== prevConfig && rmuWays(config).tOff < used) {
    return { project, name: oldName, problem: `${config} has too few tee-offs for ${used} transformer${used === 1 ? '' : 's'}` };
  }
  if (badPositive(draft.ratedKv)) return { project, name: oldName, problem: 'Rated voltage must be more than 0' };
  if (badPositive(draft.ratedA)) return { project, name: oldName, problem: 'Rated current must be more than 0' };
  if (badPositive(draft.ikKa)) return { project, name: oldName, problem: 'Short-time rating must be more than 0' };
  const tOff = draft.tOff || undefined;
  const fuseA = tOff === 'fuse' ? draft.fuseA : undefined;
  if (badPositive(fuseA)) return { project, name: oldName, problem: 'Fuse rating must be more than 0' };

  let p = project;
  if (nextName !== oldName) {
    const renamed = renameRmu(project, oldName, nextName);
    if (renamed.problem) return { project, name: oldName, problem: renamed.problem };
    p = renamed.project;
  }

  const prevSubstation = rmuInitialDraft(project, oldName).substation;
  const substation = draft.substation?.trim() || undefined;
  const substationChanged = substation !== prevSubstation;
  if (substationChanged) {
    p = {
      ...p,
      boards: p.boards.map((b) => {
        if (b.upstreamId || b.rmu?.trim() !== nextName) return b;
        const { substation: _s, ...rest } = b;
        return substation ? { ...rest, substation } : rest;
      })
    };
  }

  const canNop = (config ? rmuWays(config).ring : 2) >= 2;
  const normallyOpen = canNop ? draft.normallyOpen || undefined : undefined;
  const rawLoopId = draft.loopId?.trim() || undefined;
  const loopId = rawLoopId && (p.mvLoops ?? []).some((l) => l.id === rawLoopId) ? rawLoopId : undefined;
  const recordSubstation = substationChanged ? substation : prevRec?.substation;

  p = updateRmu(p, nextName, {
    config,
    ratedKv: draft.ratedKv,
    ratedA: draft.ratedA,
    ikKa: draft.ikKa,
    ikDurationS: draft.ikDurationS,
    insulation: draft.insulation || undefined,
    tOff,
    fuseA,
    owner: draft.owner || undefined,
    substation: recordSubstation,
    // An RT unit has one incoming way: no alternate.
    ...(canNop ? {} : { altLoopId: undefined }),
    normallyOpen
  });

  // Through assignRmuLoop, so that choosing the alternate feeder as the normal one swaps the two.
  if (loopId !== (rmuRecord(p, nextName)?.loopId ?? undefined)) {
    p = assignRmuLoop(p, nextName, loopId);
  }
  if (normallyOpen) {
    p = setLoopNormallyOpen(p, loopId, nextName, normallyOpen);
  }
  // A spare RMU (feeding no board) stays in project.rmus even if every optional field was cleared.
  if (!p.boards.some((b) => b.rmu?.trim() === nextName) && !rmuRecord(p, nextName)) {
    p = { ...p, rmus: sortRmus([...(p.rmus ?? []), { name: nextName }]) };
  }

  return { project: p, name: nextName };
}

/** Same ratings for all RMUs: copies the ratings of `from` (kV, busbar A, kA · s, insulation, tee-off device and fuse) to every other RMU, as one undo step. */
export function sameRatingsForAllRmus(project: Project, from: string): { project: Project; message: string; problem?: string } {
  const src = rmuRecord(project, from);
  if (!src) return { project, message: '', problem: `${from} has no ratings to copy` };
  const names = [...new Set([...rmuNames(project), ...(project.rmus ?? []).map((r) => r.name)])].filter((n) => n !== from.trim());
  const patch = {
    ratedKv: src.ratedKv, ratedA: src.ratedA, ikKa: src.ikKa, ikDurationS: src.ikDurationS,
    insulation: src.insulation, tOff: src.tOff, fuseA: src.tOff === 'fuse' ? src.fuseA : undefined
  };
  let p = project;
  let n = 0;
  for (const name of names) {
    const next = updateRmu(p, name, patch);
    if (JSON.stringify(rmuRecord(next, name)) !== JSON.stringify(rmuRecord(p, name))) { n++; p = next; }
  }
  if (!n) return { project, message: `Every RMU already has the ratings of ${from}` };
  return { project: p, message: `Ratings of ${from} copied to ${n} RMU${n === 1 ? '' : 's'} (undo with ⌘Z)` };
}
