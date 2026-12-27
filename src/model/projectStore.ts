import type { Project, ProjectStatus } from '../types';
import { currentRevision } from './revisions';
import type { FileStamp, SaveOutcome } from './saveSafety';
import { packRevisions, unpackRevisions } from './revisionStore';
import { withoutPlanLink } from './planLink';
import { webGet, webRemove, webSet } from './webStore';
import { fmtDate } from '../util/format';

/** Saving and opening projects: JSON files in the projects folder in the
 * desktop app; in a plain browser (web version, preview) this browser's own
 * storage. Plus the recovery copy of unsaved work and the recent list. */

export interface ProjectMeta {
  file: string;
  id?: string;
  /** Looks like a sync tool's conflicted copy of this file. */
  conflictOf?: string;
  name: string;
  updatedAt: number; // ms
  status?: ProjectStatus;
  owner?: string;
  consultant?: string;
  contractor?: string;
  plotNo?: string;
  area?: string;
  revision?: string;
  updatedBy?: string;
  boards?: number;
  createdAt?: string;
  archivedAt?: string;
  tags?: string[];
  /** A quick study: 'shortCircuit', 'voltageDrop' or 'motorStarting' (Recent shows a badge). */
  purpose?: 'shortCircuit' | 'voltageDrop' | 'motorStarting';
}

/** What the dashboard shows about a project (also written by the desktop
 * app's main process, which reads it from each file). */
export const metaOf = (file: string, p: Project, updatedAt = Date.parse(p.updatedAt) || 0): ProjectMeta => ({
  file,
  id: p.id,
  name: p.name,
  updatedAt,
  status: p.status,
  owner: p.info?.owner,
  consultant: p.info?.consultant,
  contractor: p.info?.contractor,
  plotNo: p.info?.plotNo,
  area: p.info?.area,
  revision: currentRevision(p)?.id,
  updatedBy: p.updatedBy,
  boards: p.boards?.length,
  createdAt: p.createdAt,
  archivedAt: p.archivedAt,
  tags: p.tags?.length ? p.tags : undefined,
  purpose: p.purpose
});

const bridge = () => (typeof window !== 'undefined' && window.lvds ? window.lvds : undefined);
/** The drawn work file code (model/planPackage), loaded the first time a project is saved or opened on the desktop. */
const plans = () => import('./planPackage');
export const inDesktop = () => !!bridge();

// ---- Browser storage (no desktop app) --------------------------------------

const INDEX = 'lvds.projects';
const fileKey = (file: string) => `lvds.project.${file}`;
const readIndex = (): ProjectMeta[] => {
  try { return JSON.parse(localStorage.getItem(INDEX) ?? '[]') as ProjectMeta[]; } catch { return []; }
};
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled';

export async function listProjects(): Promise<ProjectMeta[]> {
  const b = bridge();
  const list = b ? await b.projects.list() : readIndex();
  return [...list].sort((a, c) => c.updatedAt - a.updatedAt);
}

export async function loadProject(file: string): Promise<Project> {
  return (await loadProjectStamped(file)).project;
}

/** The project and what its file was when read (desktop), to notice later changes made by someone else. */
export async function loadProjectStamped(file: string): Promise<{ project: Project; stamp?: FileStamp | null }> {
  const b = bridge();
  if (b) {
    const r: { project: Project; stamp?: FileStamp | null; plan?: Uint8Array } = b.projects.read ? await b.projects.read(file) : { project: await b.projects.load(file) };
    const p = r.project as Project & { _restoredFromBackup?: boolean };
    if (p._restoredFromBackup) {
      delete p._restoredFromBackup;
      window.alert(`${file} was damaged (for example by a crash or a sync during saving). The last good version (${file}.bak) was opened instead — check it and save.`);
    }
    // Its drawn work, kept beside it in name.lvplan (model/planPackage), back in: revisions first, as they were split.
    return { project: await (await plans()).unpackPlan(unpackRevisions(p), r.plan), stamp: r.stamp };
  }
  const s = await webGet(fileKey(file));
  if (!s) throw new Error(`${file} is not in this browser`);
  return { project: unpackRevisions(JSON.parse(s) as Project) };
}

/** The file now (desktop); null when it is gone, undefined when it cannot be checked. */
export async function statProject(file: string): Promise<FileStamp | null | undefined> {
  const b = bridge();
  if (!b?.projects.stat) return undefined;
  try { return await b.projects.stat(file); } catch { return undefined; }
}

/** Saves to file (a new file named after the project when undefined). With `expected` (what the file was when
 * opened or last saved), a file someone else changed since is a conflict and is not overwritten, unless `force`. */
export async function saveProjectFile(file: string | undefined, p: Project, opts: { expected?: FileStamp | null; force?: boolean } = {}): Promise<SaveOutcome> {
  const b = bridge();
  if (b) {
    // The drawn work goes to name.lvplan beside it (model/planPackage); a new file never links to another one's.
    // In the file, revisions keep each distinct piece once (model/revisionStore).
    const { project: rest, bytes } = await (await plans()).packPlan(file ? p : withoutPlanLink(p));
    const r = await b.projects.save(file, packRevisions(rest), opts.expected ?? undefined, opts.force, bytes);
    return r.conflict ? { conflict: true, file: r.file, disk: r.disk } : { file: r.file, stamp: r.stamp };
  }
  const f = file ?? `${slug(p.name)}-${(p.id ?? String(Date.now())).replace(/[^a-z0-9]/gi, '').slice(0, 8)}.json`;
  await webSet(fileKey(f), JSON.stringify(packRevisions(p))); // throws when the browser cannot store it
  localStorage.setItem(INDEX, JSON.stringify([metaOf(f, p, Date.now()), ...readIndex().filter((m) => m.file !== f)]));
  return { file: f };
}

/** The project as saved to a file, without the drawn work (that stays in name.lvplan): what the live link sends
 * `lvds mcp` for the open project (src/model/liveLink.ts). Nothing is written. */
export async function projectSnapshot(p: Project): Promise<Project> {
  const { project: rest } = await (await plans()).packPlan(p);
  return packRevisions(rest);
}

/** Delete moves the project to the trash (kept 30 days; Restore brings it back). */
export async function deleteProjectFile(file: string): Promise<void> {
  const b = bridge();
  if (b) { await b.projects.delete(file); return; }
  const text = await webGet(fileKey(file));
  if (text) {
    const p = (() => { try { return JSON.parse(text) as Project; } catch { return undefined; } })();
    await writeTrash([{ trashFile: `${Date.now()}__${file}`, file, name: p?.name ?? file, id: p?.id, deletedAt: Date.now(), daysLeft: TRASH_DAYS, text }, ...(await readTrash())]);
  }
  await webRemove(fileKey(file));
  localStorage.setItem(INDEX, JSON.stringify(readIndex().filter((m) => m.file !== file)));
}

// ---- Trash ---------------------------------------------------------------------

export const TRASH_DAYS = 30;
export interface TrashedProject { trashFile: string; file: string; name: string; id?: string; deletedAt: number; daysLeft: number }
type WebTrashed = TrashedProject & { text: string };
const TRASH = 'lvds.trash';
const readTrash = async (): Promise<WebTrashed[]> => {
  try {
    const now = Date.now();
    return (JSON.parse((await webGet(TRASH)) ?? '[]') as WebTrashed[])
      .filter((t) => now - t.deletedAt < TRASH_DAYS * 86400000)
      .map((t) => ({ ...t, daysLeft: Math.max(0, Math.ceil(TRASH_DAYS - (now - t.deletedAt) / 86400000)) }));
  } catch { return []; }
};
const writeTrash = (list: WebTrashed[]) => webSet(TRASH, JSON.stringify(list));

export async function listTrash(): Promise<TrashedProject[]> {
  const b = bridge();
  if (b) return b.projects.trashList ? b.projects.trashList() : [];
  return (await readTrash()).map(({ text: _t, ...t }) => t);
}

/** Puts a deleted project back; resolves to the file it is now saved as. */
export async function restoreProject(trashFile: string): Promise<string> {
  const b = bridge();
  if (b) { if (!b.projects.restore) throw new Error('Restore needs the latest desktop app'); return b.projects.restore(trashFile); }
  const trash = await readTrash();
  const t = trash.find((x) => x.trashFile === trashFile);
  if (!t) throw new Error('That project is no longer in the trash');
  const taken = new Set(readIndex().map((m) => m.file));
  let file = t.file, n = 2;
  while (taken.has(file)) file = `${t.file.replace(/\.json$/i, '')}-${n++}.json`;
  const p = JSON.parse(t.text) as Project;
  await webSet(fileKey(file), t.text);
  localStorage.setItem(INDEX, JSON.stringify([metaOf(file, p, Date.now()), ...readIndex()]));
  await writeTrash(trash.filter((x) => x.trashFile !== trashFile));
  return file;
}

/** Deletes everything in the trash for good. */
export async function emptyTrash(): Promise<void> {
  const b = bridge();
  if (b) { await b.projects.emptyTrash?.(); return; }
  await webRemove(TRASH);
}

// ---- Recovery copy of unsaved work -----------------------------------------

export interface Recovery {
  projectId?: string; // one recovery copy per project (its id)
  file?: string; // the project's file, if it was ever saved
  at: number;
  project: Project;
  /** The project's file was saved again after this copy was made (desktop). */
  fileChangedSince?: boolean;
}

const RECOVERY = 'lvds.recovery'; // older: a single copy for whatever project autosaved last
const RECOVERY_IDS = 'lvds.recovery.ids';
const recoveryKey = (id: string) => `lvds.recovery.${id}`;
const recoveryId = (r: Recovery) => r.projectId ?? r.project.id;
const readIds = (): string[] => { try { return (JSON.parse(localStorage.getItem(RECOVERY_IDS) ?? '[]') as string[]).filter((x) => typeof x === 'string'); } catch { return []; } };

/** One recovery copy for each project (so one project's autosave never replaces another's): in the desktop
 * app files in the app's own folder (no size limit); else this browser's storage. */
export async function writeRecovery(r: Recovery): Promise<boolean> {
  try {
    const id = recoveryId(r);
    if (!id) return false;
    const b = bridge();
    const copy = { ...r, project: packRevisions(r.project), projectId: id };
    if (b?.recovery) await b.recovery.write(copy);
    else {
      localStorage.setItem(recoveryKey(id), JSON.stringify(copy));
      if (!readIds().includes(id)) localStorage.setItem(RECOVERY_IDS, JSON.stringify([...readIds(), id]));
    }
    lastCopy = { id, project: r.project };
    return true;
  } catch {
    return false;
  }
}

// The project of the recovery copy written last in this session. A project is only ever replaced, never changed
// in place, so the same object is the same content.
let lastCopy: { id: string; project: Project } | undefined;
/** Whether this project's recovery copy already holds exactly this state (written this session, not cleared since). */
export const recoveryIsCurrent = (p: Project): boolean => !!lastCopy && lastCopy.project === p && lastCopy.id === p.id;

export type CrashKept = 'kept' | 'waiting' | 'nothing' | 'failed';
/** After a crash: the unsaved work as a recovery copy, unless there is none, or a recovered copy of this project is still
 * waiting to be restored or discarded (it is never replaced unasked). */
export async function keepUnsavedWork(s: { project: Project; saved: unknown; currentFile?: string; recoveries: Recovery[] }): Promise<CrashKept> {
  if (s.project === s.saved) return 'nothing';
  if (s.recoveries.some((r) => r.projectId === s.project.id)) return 'waiting';
  return (await writeRecovery({ file: s.currentFile, at: Date.now(), project: s.project })) ? 'kept' : 'failed';
}

const valid = (r: Recovery | null | undefined): r is Recovery => !!r && !!r.project && Array.isArray(r.project.boards);
/** A recovery copy as the app uses it (revisions unpacked); a copy whose revisions cannot be read is left out. */
const unpacked = (r: Recovery): Recovery[] => { try { return [{ ...r, project: unpackRevisions(r.project) }]; } catch { return []; } };

/** Every recovery copy, newest first. */
export async function readRecoveries(): Promise<Recovery[]> {
  try {
    const b = bridge();
    if (b?.recovery) {
      const all = b.recovery.readAll ? await b.recovery.readAll() : [await b.recovery.read()];
      return all.filter(valid).flatMap(unpacked).sort((x, y) => y.at - x.at);
    }
    const legacy = JSON.parse(localStorage.getItem(RECOVERY) ?? 'null') as Recovery | null;
    if (valid(legacy)) { await writeRecovery({ ...legacy, projectId: legacy.project.id ?? 'legacy-single' }); localStorage.removeItem(RECOVERY); }
    return readIds().map((id) => { try { return JSON.parse(localStorage.getItem(recoveryKey(id)) ?? 'null') as Recovery | null; } catch { return null; } }).filter(valid).flatMap(unpacked).sort((x, y) => y.at - x.at);
  } catch {
    return [];
  }
}

/** Forgets one project's recovery copy (after it is saved, restored or discarded). */
export async function clearRecovery(projectId: string | undefined): Promise<void> {
  if (!projectId) return;
  if (lastCopy?.id === projectId) lastCopy = undefined;
  try {
    const b = bridge();
    if (b?.recovery) await b.recovery.clear(projectId);
    localStorage.removeItem(recoveryKey(projectId));
    localStorage.setItem(RECOVERY_IDS, JSON.stringify(readIds().filter((x) => x !== projectId)));
  } catch { /* nothing to clear */ }
}

// ---- Recently opened ---------------------------------------------------------

const RECENT = 'lvds.recent';
export function recentFiles(): string[] {
  try { return (JSON.parse(localStorage.getItem(RECENT) ?? '[]') as string[]).filter((f) => typeof f === 'string'); } catch { return []; }
}
export function touchRecent(file: string, remove = false): string[] {
  const list = [...(remove ? [] : [file]), ...recentFiles().filter((f) => f !== file)].slice(0, 8);
  try { localStorage.setItem(RECENT, JSON.stringify(list)); } catch { /* preference only */ }
  return list;
}

/** Projects pinned to the top of the start screen's recent list, in the order pinned (this computer only). */
const PINNED = 'lvds.pinned';
export function pinnedFiles(): string[] {
  try { return (JSON.parse(localStorage.getItem(PINNED) ?? '[]') as string[]).filter((f) => typeof f === 'string'); } catch { return []; }
}
export function togglePinned(file: string): string[] {
  const now = pinnedFiles();
  const list = now.includes(file) ? now.filter((f) => f !== file) : [...now, file];
  try { localStorage.setItem(PINNED, JSON.stringify(list)); } catch { /* preference only */ }
  return list;
}

/** "5 min ago", "yesterday", "12 Sep 2026". */
export function whenText(ms: number, now = Date.now()): string {
  const min = Math.round((now - ms) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24 && new Date(ms).getDate() === new Date(now).getDate()) return `${h} h ago`;
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return fmtDate(ms);
}

/** Open project… (desktop): a file picker. Returns a file in the projects
 * folder, or the content of a project from elsewhere; null when cancelled
 * or in the browser (where projects are only the list). */
export async function pickProject(): Promise<{ file?: string; data?: Project; from?: string } | null> {
  const b = bridge();
  if (!b) return null;
  return picked(await b.projects.pick());
}

/** The next project opened from Finder / Explorer (a .lvds double-clicked), as pickProject answers; null when there is none. */
export async function takePendingProject(): Promise<{ file?: string; data?: Project; from?: string } | null> {
  const take = bridge()?.projects.takePending;
  return take ? picked(await take()) : null;
}

/** A project from outside the projects folder as the app uses it: revisions unpacked, and its drawn work back in. */
async function picked(r: { file?: string; data?: unknown; from?: string; plan?: Uint8Array } | null): Promise<{ file?: string; data?: Project; from?: string } | null> {
  if (!r?.data) return r as { file?: string; from?: string } | null;
  return { file: r.file, from: r.from, data: await (await plans()).unpackPlan(unpackRevisions(r.data as Project), r.plan) };
}
