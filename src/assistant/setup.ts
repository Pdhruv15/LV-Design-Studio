import type { Board, LevelKind, Project, ProjectInfo } from '../types';
import {
  planBatchHierarchy,
  type BatchHierarchyPlan,
  type BatchHierarchySpec,
  type PanelDraftEdits,
} from '../model/hierarchyBuilder';
import { findFloor, floorList, type Floor } from '../model/levels';
import { addBuilding, addLevel, type NewLevel } from '../model/buildingEdit';
import { addCircuit } from '../model/schedule';
import { addSpareWay } from '../model/spareWays';
import { pasteBoard } from '../model/copyBoard';
import { addPanel, panelKindOf } from '../model/addPanel';
import { boardAndDescendants, deleteBoard } from '../model/edit';
import { removeDanglingReferences } from '../model/integrity';
import { moveBlocked, moveBoard } from '../model/moveBoard';
import { deleteCircuit } from '../model/schedule';
import { issueRevision, nextRevisionId } from '../model/revisions';
import { BUILT_IN_TEMPLATES } from '../model/folderTemplateBuiltins';
import {
  proposeNumbers,
  renameByLevel,
  renamePanels,
  renameProblems,
} from '../model/renamePanels';
import { roleOf } from '../model/emergency';
import type { BoardGroup, SetupCommand } from './reader';
import { levelRank, normalizeBoardTag, parseLevel, type BoardType } from './terms';

export type SetupPreview =
  | {
      kind: 'boards';
      spec: BatchHierarchySpec;
      edits: PanelDraftEdits;
      plan: BatchHierarchyPlan;
      summary: string;
    }
  | {
      kind: 'building';
      next: Project;
      added: { building: string; levels: string[] };
      summary: string;
    }
  | { kind: 'details'; next: Project; changed: string[]; summary: string }
  /** Adds to the open project and nothing else: circuits or spare ways, a copied board, a board under a parent, a revision. */
  | { kind: 'edit'; next: Project; summary: string }
  /** A change to what is already there (delete, move, rename a building or level): asked twice. `confirm` is the
   * second question in plain words, `verb` the label of its button. The step is one entry in the app's history. */
  | { kind: 'change'; next: Project; summary: string; confirm: string; verb: string }
  | { kind: 'jobFolder'; templateId: string; templateName: string; summary: string }
  | {
      kind: 'rename';
      pairs: { from: string; to: string; level?: string }[];
      problems: string[];
      skipped: number;
      summary: string;
      next?: Project;
    }
  | { kind: 'ask'; ask: string }
  | { kind: 'refused'; message: string };

export interface SetupOptions {
  maxBoards?: number;
  templates?: readonly { id: string; name: string }[];
}

const DEFAULT_MAX_BOARDS = 50;
const MAX_RENAME_PAIRS = 200;
const SUPPORTED_BOARD_TYPES = new Set<BoardType>(['MDB', 'SMDB', 'DB']);
const ALL_BOARD_TYPES = new Set<string>([
  'MDB',
  'SMDB',
  'EMDB',
  'ESMDB',
  'DB',
  'EDB',
  'MCC',
  'EMCC',
]);

function ordinalSuffix(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  const mod10 = n % 10;
  if (mod10 === 1) return 'st';
  if (mod10 === 2) return 'nd';
  if (mod10 === 3) return 'rd';
  return 'th';
}

function formatOrList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} or ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

function isSpecificBoardTag(ref: string | undefined): ref is string {
  return Boolean(ref) && !ALL_BOARD_TYPES.has(ref as string);
}

function summarizeBoardIds(ids: string[]): string {
  const tokens: string[] = [];
  let i = 0;
  while (i < ids.length) {
    const m = /^(.*)-(\d+)$/.exec(ids[i]);
    if (m) {
      const stem = m[1];
      let end = i;
      let prevNum = Number(m[2]);
      while (end + 1 < ids.length) {
        const nextM = /^(.*)-(\d+)$/.exec(ids[end + 1]);
        if (nextM && nextM[1] === stem && Number(nextM[2]) === prevNum + 1) {
          prevNum = Number(nextM[2]);
          end++;
        } else {
          break;
        }
      }
      if (end - i >= 2) {
        tokens.push(`${ids[i]} to ${ids[end]}`);
        i = end + 1;
        continue;
      }
    }
    tokens.push(ids[i]);
    i++;
  }
  return tokens.join(', ');
}

export function floorsForLevels(
  project: Project,
  buildingId: string,
  sel: { from: string; to: string } | { list: string[] },
): Floor[] | { ask: string } {
  const building = project.building?.buildings.find((b) => b.id === buildingId);
  const buildingName = building?.name ?? buildingId;
  const floors = floorList(project.building).filter((f) => f.buildingId === buildingId);

  const matchFloor = (code: string): Floor | undefined =>
    floors.find((f) => parseLevel(f.tag) === code || parseLevel(f.name) === code);

  if ('from' in sel) {
    const fromFloor = matchFloor(sel.from);
    if (!fromFloor) {
      return { ask: `${buildingName} has no level ${sel.from}.` };
    }
    const toFloor = matchFloor(sel.to);
    if (!toFloor) {
      return { ask: `${buildingName} has no level ${sel.to}.` };
    }
    const lo = Math.min(fromFloor.order, toFloor.order);
    const hi = Math.max(fromFloor.order, toFloor.order);
    return floors
      .filter((f) => f.order >= lo && f.order <= hi)
      .sort((a, b) => a.order - b.order);
  }

  const matched: Floor[] = [];
  const seen = new Set<string>();
  for (const code of sel.list) {
    const f = matchFloor(code);
    if (!f) {
      return { ask: `${buildingName} has no level ${code}.` };
    }
    if (!seen.has(f.key)) {
      seen.add(f.key);
      matched.push(f);
    }
  }
  return matched;
}

function previewBoards(
  project: Project,
  groups: BoardGroup[],
  maxBoards: number,
): SetupPreview {
  if (!groups.length) {
    return { kind: 'ask', ask: 'Specify at least one board to add, e.g. 1 MDB feeding 3 SMDBs.' };
  }

  for (const g of groups) {
    if (!SUPPORTED_BOARD_TYPES.has(g.type)) {
      return { kind: 'ask', ask: `${g.type} boards are added from the board form for now.` };
    }
  }

  const mdbGroups = groups.filter((g) => g.type === 'MDB');
  const smdbGroups = groups.filter((g) => g.type === 'SMDB');
  const dbGroups = groups.filter((g) => g.type === 'DB');

  // Resolve main boards (mdbs)
  let mdbs: BatchHierarchySpec['mdbs'];
  if (mdbGroups.length > 0) {
    const totalMdb = mdbGroups.reduce((sum, g) => sum + g.count, 0);
    mdbs = { create: totalMdb };
  } else {
    const mainBoards = project.boards.filter((b) => !b.upstreamId);
    if (mainBoards.length === 0) {
      return {
        kind: 'ask',
        ask: 'Which main board feeds these? Add an MDB first, e.g. 1 MDB feeding 3 SMDBs.',
      };
    }
    if (mainBoards.length === 1) {
      mdbs = { existing: [mainBoards[0].id] };
    } else {
      const underMain = groups
        .map((g) => g.under)
        .filter(isSpecificBoardTag)
        .map((tag) =>
          mainBoards.find((b) => b.id.toLowerCase() === tag.toLowerCase()),
        )
        .find((b): b is NonNullable<typeof b> => Boolean(b));

      if (underMain) {
        mdbs = { existing: [underMain.id] };
      } else {
        const listed = mainBoards.slice(0, 5).map((b) => b.id);
        return { kind: 'ask', ask: `Which main board: ${formatOrList(listed)}?` };
      }
    }
  }

  // Resolve mode, building, and floors
  const floorSel = groups.find((g) => g.floors)?.floors;
  const needsFloors = Boolean(floorSel) || groups.some((g) => g.basis === 'floor');

  let mode: BatchHierarchySpec['mode'] = 'quantity';
  let buildingId: string | undefined;
  let floorKeys: string[] | undefined;

  if (needsFloors) {
    const buildings = project.building?.buildings ?? [];
    if (buildings.length === 0) {
      return {
        kind: 'ask',
        ask: 'Add the building and its levels first, e.g. Building A with ground, first and roof.',
      };
    }
    if (buildings.length > 1) {
      const names = buildings.map((b) => b.name);
      return { kind: 'ask', ask: `Which building: ${formatOrList(names)}?` };
    }
    const onlyBuilding = buildings[0];
    buildingId = onlyBuilding.id;
    mode = 'floors';

    if (floorSel) {
      const resolved = floorsForLevels(project, buildingId, floorSel);
      if (!Array.isArray(resolved)) {
        return { kind: 'ask', ask: resolved.ask };
      }
      floorKeys = resolved.map((f) => f.key);
    } else {
      const allForBuilding = floorList(project.building).filter(
        (f) => f.buildingId === buildingId,
      );
      if (allForBuilding.length === 0) {
        return {
          kind: 'ask',
          ask: 'Add the building and its levels first, e.g. Building A with ground, first and roof.',
        };
      }
      floorKeys = allForBuilding.map((f) => f.key);
    }
  }

  const smdbGroup = smdbGroups[0];
  const dbGroup = dbGroups[0];

  const smdbSpec = smdbGroup
    ? {
        count: smdbGroups.reduce((sum, g) => sum + g.count, 0),
        basis: smdbGroup.basis,
      }
    : { count: 0, basis: 'total' as const };

  const dbSpec = dbGroup
    ? {
        count: dbGroups.reduce((sum, g) => sum + g.count, 0),
        basis: dbGroup.basis,
      }
    : { count: 0, basis: 'total' as const };

  const spec: BatchHierarchySpec = {
    mode,
    ...(buildingId ? { buildingId } : {}),
    ...(floorKeys ? { floors: floorKeys } : {}),
    mdbs,
    smdb: smdbSpec,
    db: dbSpec,
    incomers: true,
  };

  let edits: PanelDraftEdits = {};
  let plan = planBatchHierarchy(project, spec, edits);

  if (!plan.ok) {
    const firstBad = plan.checks.find((c) => c.level === 'bad');
    return { kind: 'ask', ask: firstBad?.text ?? 'Cannot plan these boards.' };
  }

  // Apply explicit `under` board tag overrides (e.g. "1 DB under SMDB-02")
  const explicitUnderTargets = groups.filter(
    (g) => (g.type === 'DB' || g.type === 'SMDB') && isSpecificBoardTag(g.under),
  );

  if (explicitUnderTargets.length > 0) {
    const nextEdits: PanelDraftEdits = {};
    for (const g of explicitUnderTargets) {
      const tag = g.under!;
      const draftMatch = plan.draft.find(
        (d) => d.board.id.toLowerCase() === tag.toLowerCase(),
      );
      const existingMatch = project.boards.find(
        (b) => b.id.toLowerCase() === tag.toLowerCase(),
      );

      if (!draftMatch && !existingMatch) {
        return {
          kind: 'ask',
          ask: `There is no ${tag}. Which board feeds the ${g.type}s?`,
        };
      }

      const parentKey = draftMatch ? draftMatch.key : existingMatch!.id;
      for (const d of plan.draft) {
        if (d.board.kind === g.type) {
          nextEdits[d.key] = { ...nextEdits[d.key], parentKey };
        }
      }
    }
    edits = nextEdits;
    plan = planBatchHierarchy(project, spec, edits);
    if (!plan.ok) {
      const firstBad = plan.checks.find((c) => c.level === 'bad');
      return { kind: 'ask', ask: firstBad?.text ?? 'Cannot plan these boards.' };
    }
  }

  if (plan.boards.length > maxBoards) {
    return {
      kind: 'refused',
      message: `That makes ${plan.boards.length} boards; the limit is ${maxBoards} per command.`,
    };
  }

  const count = plan.boards.length;
  const noun = count === 1 ? 'board' : 'boards';
  const idsText = summarizeBoardIds(plan.boards.map((b) => b.id));
  const summary = `Create ${count} ${noun}: ${idsText}.`;

  return { kind: 'boards', spec, edits, plan, summary };
}

function levelSpecFromCode(code: string): NewLevel | null {
  switch (code) {
    case 'B1':
      return { name: 'Basement 1', kind: 'basement' };
    case 'B2':
      return { name: 'Basement 2', kind: 'basement' };
    case 'B3':
      return { name: 'Basement 3', kind: 'basement' };
    case 'LG':
      return { name: 'Lower ground', kind: 'basement' };
    case 'GF':
      return { name: 'Ground floor', kind: 'ground' };
    case 'M':
      return { name: 'Mezzanine', kind: 'other' };
    case 'RF':
      return { name: 'Roof', kind: 'roof' };
    case 'URF':
      return { name: 'Upper roof', kind: 'roof' };
    default: {
      const m = /^(\d+)F$/.exec(code);
      if (m) {
        const n = Number(m[1]);
        const kind: LevelKind = 'typical';
        return { name: `${n}${ordinalSuffix(n)} floor`, kind };
      }
      return null;
    }
  }
}

function previewBuilding(
  project: Project,
  name: string,
  levels: string[],
): SetupPreview {
  try {
    const trimmedName = name.trim();
    const existingBuildings = project.building?.buildings ?? [];
    const existing = existingBuildings.find(
      (b) => b.name.trim().toLowerCase() === trimmedName.toLowerCase(),
    );

    let working = project;
    let buildingRef: string;
    let buildingName: string;

    if (existing) {
      buildingRef = existing.id;
      buildingName = existing.name;
    } else {
      const addedB = addBuilding(working, { name: trimmedName });
      working = addedB.project;
      buildingRef = addedB.building.id;
      buildingName = addedB.building.name;
    }

    const sortedCodes = [...levels].sort((a, b) => levelRank(a) - levelRank(b));
    const addedLevelNames: string[] = [];
    let prevBasementId: string | undefined;

    for (const code of sortedCodes) {
      const spec = levelSpecFromCode(code);
      if (!spec) {
        return { kind: 'ask', ask: `Unknown level "${code}".` };
      }

      const currentBuilding = working.building?.buildings.find(
        (b) => b.id === buildingRef,
      );
      const alreadyHas = currentBuilding?.levels.find(
        (l) => l.name.trim().toLowerCase() === spec.name.toLowerCase(),
      );
      if (alreadyHas) {
        if (spec.kind === 'basement') {
          prevBasementId = alreadyHas.id;
        }
        continue;
      }

      const levelSpec: NewLevel =
        spec.kind === 'basement' && prevBasementId
          ? { ...spec, above: prevBasementId }
          : spec;

      const addedL = addLevel(working, buildingRef, levelSpec);
      working = addedL.project;
      addedLevelNames.push(addedL.level.name);
      if (spec.kind === 'basement') {
        prevBasementId = addedL.level.id;
      }
    }

    if (existing && addedLevelNames.length === 0) {
      return { kind: 'ask', ask: `${buildingName} already has those levels.` };
    }

    const summary = existing
      ? `Add ${addedLevelNames.length} ${addedLevelNames.length === 1 ? 'level' : 'levels'} to ${buildingName}: ${addedLevelNames.join(', ')}.`
      : addedLevelNames.length > 0
        ? `Add ${buildingName} with ${addedLevelNames.length} ${addedLevelNames.length === 1 ? 'level' : 'levels'}: ${addedLevelNames.join(', ')}.`
        : `Add ${buildingName}.`;

    return {
      kind: 'building',
      next: working,
      added: { building: buildingName, levels: addedLevelNames },
      summary,
    };
  } catch (err) {
    return {
      kind: 'ask',
      ask: err instanceof Error ? err.message : String(err),
    };
  }
}

function previewDetails(
  project: Project,
  command: Extract<SetupCommand, { kind: 'projectDetails' }>,
): SetupPreview {
  const changed: string[] = [];
  const setItems: string[] = [];
  const kept: string[] = [];

  let nextName = project.name;
  let nameChanged = false;
  const nextInfo: ProjectInfo = { ...(project.info ?? {}) };
  let infoChanged = false;

  if (command.name?.trim()) {
    const incoming = command.name.trim();
    const current = project.name?.trim() ?? '';
    if (!current) {
      nextName = incoming;
      nameChanged = true;
      changed.push('name');
      setItems.push(`project name ${incoming}`);
    } else if (current !== incoming) {
      kept.push(`project name (${current})`);
    }
  }

  const infoFields: Array<{
    cmdVal: string | undefined;
    infoKey: keyof Pick<
      ProjectInfo,
      'projectNo' | 'plotNo' | 'owner' | 'consultant' | 'contractor'
    >;
    label: string;
  }> = [
    { cmdVal: command.number, infoKey: 'projectNo', label: 'project number' },
    { cmdVal: command.plot, infoKey: 'plotNo', label: 'plot number' },
    { cmdVal: command.owner, infoKey: 'owner', label: 'owner' },
    { cmdVal: command.consultant, infoKey: 'consultant', label: 'consultant' },
    { cmdVal: command.contractor, infoKey: 'contractor', label: 'contractor' },
  ];

  for (const { cmdVal, infoKey, label } of infoFields) {
    const incoming = cmdVal?.trim();
    if (!incoming) continue;
    const current = nextInfo[infoKey]?.trim() ?? '';
    if (!current) {
      nextInfo[infoKey] = incoming;
      infoChanged = true;
      changed.push(infoKey);
      setItems.push(`${label} ${incoming}`);
    } else if (current !== incoming) {
      kept.push(`${label} (${current})`);
    }
  }

  if (changed.length === 0) {
    return { kind: 'ask', ask: 'Those details are already set.' };
  }

  const next: Project = {
    ...project,
    ...(nameChanged ? { name: nextName } : {}),
    ...(infoChanged ? { info: nextInfo } : {}),
  };

  const keptPart = kept.length > 0 ? ` (kept: ${kept.join(', ')})` : '';
  const summary = `Set project details: ${setItems.join(', ')}${keptPart}.`;

  return { kind: 'details', next, changed, summary };
}

function previewJobFolder(
  templateQuery: string,
  templates: readonly { id: string; name: string }[],
): SetupPreview {
  const q = templateQuery.trim().toLowerCase();
  const names = templates.map((t) => t.name);

  if (!q || templates.length === 0) {
    return {
      kind: 'ask',
      ask: `Which folder template: ${formatOrList(names)}?`,
    };
  }

  const exact = templates.filter(
    (t) => t.id.toLowerCase() === q || t.name.toLowerCase() === q,
  );
  if (exact.length === 1) {
    const m = exact[0];
    return {
      kind: 'jobFolder',
      templateId: m.id,
      templateName: m.name,
      summary: `Set up job folder using the ${m.name} template.`,
    };
  }

  const qWords = q.split(/[^a-z0-9]+/).filter(Boolean);
  const wordMatches = templates.filter((t) => {
    const nameWords = t.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const idWords = t.id.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const allWords = new Set([...nameWords, ...idWords]);
    return qWords.length > 0 && qWords.every((w) => allWords.has(w));
  });

  if (wordMatches.length === 1) {
    const m = wordMatches[0];
    return {
      kind: 'jobFolder',
      templateId: m.id,
      templateName: m.name,
      summary: `Set up job folder using the ${m.name} template.`,
    };
  }

  if (wordMatches.length > 1) {
    return {
      kind: 'ask',
      ask: `Which folder template: ${formatOrList(wordMatches.map((t) => t.name))}?`,
    };
  }

  return {
    kind: 'ask',
    ask: `No matching folder template. Available: ${names.join(', ')}.`,
  };
}

function matchesBoardTypes(project: Project, board: Board, types: BoardType[]): boolean {
  const role = roleOf(project, board);
  return types.some(
    (t) =>
      role === t ||
      (t === 'MDB' && role === 'LV-MDB') ||
      (t === 'EMDB' && role === 'LV-EMDB'),
  );
}

function findCloseBoardIds(project: Project, target: string): string[] {
  const lower = target.toLowerCase();
  const dashIdx = lower.indexOf('-');
  const prefix = dashIdx > 0 ? lower.slice(0, dashIdx + 1) : '';
  const digits = lower.replace(/\D+/g, '');
  const scored: { id: string; score: number }[] = [];
  for (const b of project.boards) {
    const idLower = b.id.toLowerCase();
    let score = 0;
    if (prefix && idLower.startsWith(prefix)) score += 2;
    if (digits && idLower.includes(digits)) score += 2;
    if (idLower.includes(lower) || lower.includes(idLower)) score += 1;
    if (score > 0) scored.push({ id: b.id, score });
  }
  scored.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, 5).map((s) => s.id);
}

function previewRename(
  project: Project,
  command: Extract<SetupCommand, { kind: 'rename' }>,
): SetupPreview {
  let pairs: { from: string; to: string; level?: string }[] = [];
  let skipped = 0;

  if (command.mode === 'byLevel') {
    const typeMatched =
      command.types && command.types.length > 0
        ? project.boards.filter((b) => matchesBoardTypes(project, b, command.types!))
        : project.boards;

    let buildingId: string | undefined;
    if (command.building) {
      const targetName = command.building.trim().toLowerCase();
      const bldg = (project.building?.buildings ?? []).find(
        (b) => b.name.trim().toLowerCase() === targetName,
      );
      if (!bldg) {
        return { kind: 'ask', ask: `There is no building named ${command.building}.` };
      }
      buildingId = bldg.id;
    }

    if (command.level) {
      const floors = floorList(project.building).filter(
        (f) => !buildingId || f.buildingId === buildingId,
      );
      const hasLevel = floors.some(
        (f) => parseLevel(f.tag) === command.level || parseLevel(f.name) === command.level,
      );
      if (!hasLevel) {
        return { kind: 'ask', ask: `No level ${command.level} found.` };
      }
    }

    const eligible: Board[] = [];
    for (const b of typeMatched) {
      const f = findFloor(project.building, b.level);
      if (!f) {
        if (!command.level) skipped++;
        continue;
      }
      if (buildingId && f.buildingId !== buildingId) continue;
      if (
        command.level &&
        parseLevel(f.tag) !== command.level &&
        parseLevel(f.name) !== command.level
      ) {
        continue;
      }
      eligible.push(b);
    }

    const only = new Set(eligible.map((b) => b.id));
    pairs = renameByLevel(project, only);
  } else if (command.mode === 'number') {
    const { names } = proposeNumbers(project, command.type, 'incremental', command.start);
    const byId = new Map(project.boards.map((b) => [b.id, b]));
    for (const [from, to] of Object.entries(names)) {
      if (from === to) continue;
      const b = byId.get(from);
      const lvl = b ? findFloor(project.building, b.level)?.tag : undefined;
      pairs.push({ from, to, ...(lvl ? { level: lvl } : {}) });
    }
  } else {
    const lowerFrom = command.from.toLowerCase();
    const board =
      project.boards.find((b) => b.id.toLowerCase() === lowerFrom) ??
      project.boards.find((b) => normalizeBoardTag(b.id) === command.from);
    if (!board) {
      const close = findCloseBoardIds(project, command.from);
      if (close.length > 0) {
        return {
          kind: 'ask',
          ask: `No panel named ${command.from}. Did you mean ${formatOrList(close)}?`,
        };
      }
      return { kind: 'refused', message: `No panel named ${command.from}.` };
    }
    if (board.id !== command.to) {
      const lvl = findFloor(project.building, board.level)?.tag;
      pairs = [{ from: board.id, to: command.to, ...(lvl ? { level: lvl } : {}) }];
    }
  }

  if (pairs.length === 0) {
    if (skipped > 0) {
      return {
        kind: 'refused',
        message: `Nothing to rename: ${skipped} ${skipped === 1 ? 'panel has' : 'panels have'} no level and ${skipped === 1 ? 'keeps its name' : 'keep their names'}.`,
      };
    }
    return { kind: 'refused', message: 'Nothing to rename: the names already match.' };
  }

  if (pairs.length > MAX_RENAME_PAIRS) {
    return {
      kind: 'refused',
      message: `That renames ${pairs.length} panels; narrow it by type or level.`,
    };
  }

  const problems = renameProblems(project, pairs);
  const next = problems.length === 0 ? renamePanels(project, pairs) : undefined;
  const summary = `Rename ${pairs.length} ${pairs.length === 1 ? 'panel' : 'panels'}`;

  return {
    kind: 'rename',
    pairs,
    problems,
    skipped,
    summary,
    ...(next ? { next } : {}),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function boardOf(project: Project, id: string): Board | undefined {
  const want = id.trim().toUpperCase();
  return project.boards.find((b) => b.id.toUpperCase() === want);
}

function previewAddCircuits(project: Project, panel: string, count: number, spare: boolean): SetupPreview {
  const board = boardOf(project, panel);
  if (!board) return { kind: 'ask', ask: `${panel} is not in the project.` };
  let working = project;
  for (let i = 0; i < count; i++) {
    if (spare) {
      const r = addSpareWay(working, board.id, 'spare');
      if (r.project === working) return { kind: 'ask', ask: r.message };
      working = r.project;
    } else {
      working = addCircuit(working, board.id).project;
    }
  }
  const summary = spare
    ? `Add ${plural(count, 'spare way', 'spare ways')} to ${board.id}.`
    : `Add ${plural(count, 'blank circuit', 'blank circuits')} to ${board.id}. Load, cable and breaker are for you to set.`;
  return { kind: 'edit', next: working, summary };
}

function previewCopyBoard(project: Project, from: string, to: string): SetupPreview {
  const src = boardOf(project, from);
  if (!src) return { kind: 'ask', ask: `${from} is not in the project.` };
  if (!src.upstreamId) return { kind: 'ask', ask: `${src.id} has no board above it. Copy it from the board screen.` };
  const newId = to.trim().toUpperCase();
  if (boardOf(project, newId) || project.feeders.some((f) => f.id.toUpperCase() === newId)) {
    return { kind: 'ask', ask: `${newId} already exists in the project.` };
  }
  const res = pasteBoard(project, src.id, src.upstreamId, { idFind: src.id, idReplace: newId, nameFind: src.id, nameReplace: newId });
  const boards = res.project.boards.length - project.boards.length;
  const circuits = res.project.feeders.length - project.feeders.length;
  const below = boards > 1 ? ` with ${plural(boards - 1, 'board', 'boards')} below it` : '';
  return {
    kind: 'edit',
    next: res.project,
    summary: `Copy ${src.id} as ${res.rootId}${below} and ${plural(circuits, 'circuit', 'circuits')}, fed from ${src.upstreamId}.`,
  };
}

function previewAddBoard(project: Project, name: string, under: string): SetupPreview {
  const parent = boardOf(project, under);
  if (!parent) return { kind: 'ask', ask: `${under} is not in the project.` };
  const id = name.trim().toUpperCase();
  const kind = panelKindOf(id);
  if (!kind) return { kind: 'ask', ask: `${id} does not start with a board type such as MDB, SMDB or DB.` };
  const next = addPanel(project, id, kind, parent.id);
  return { kind: 'edit', next, summary: `Add ${id} under ${parent.id}. Its incomer is sized by the app; check it in the schedule.` };
}

function previewIssueRevision(project: Project, description: string): SetupPreview {
  const next = issueRevision(project, { description });
  return { kind: 'edit', next, summary: `Issue revision ${nextRevisionId(project)} "${description}". It keeps the project exactly as it is now.` };
}

function previewDeleteBoard(project: Project, panel: string): SetupPreview {
  const b = boardOf(project, panel);
  if (!b) return { kind: 'ask', ask: `${panel} is not in the project.` };
  const gone = boardAndDescendants(project, b.id);
  const circuits = project.feeders.filter((f) => gone.has(f.boardId) || (f.feedsBoardId !== undefined && gone.has(f.feedsBoardId))).length;
  const below = gone.size > 1 ? ` and ${plural(gone.size - 1, 'board', 'boards')} below it` : '';
  const what = `${b.id}${below} and ${plural(circuits, 'circuit', 'circuits')}`;
  return {
    kind: 'change',
    next: deleteBoard(project, b.id),
    summary: `Delete ${what}.`,
    confirm: `Delete ${what}? This can be undone.`,
    verb: gone.size > 1 ? `Delete ${plural(gone.size, 'board', 'boards')}` : `Delete ${b.id}`,
  };
}

function previewDeleteCircuit(project: Project, circuit: string): SetupPreview {
  const want = circuit.trim().toUpperCase();
  const f = project.feeders.find((x) => x.id.toUpperCase() === want);
  if (!f) return { kind: 'ask', ask: `No circuit ${circuit} in the project.` };
  if (f.feedsBoardId) return { kind: 'ask', ask: `${f.id} is the incomer of ${f.feedsBoardId}. Delete that board instead.` };
  const label = f.name ? `${f.id} "${f.name}"` : f.id;
  return {
    kind: 'change',
    next: removeDanglingReferences(deleteCircuit(project, f.id)),
    summary: `Delete circuit ${label} on ${f.boardId}.`,
    confirm: `Delete circuit ${label} on ${f.boardId}? This can be undone.`,
    verb: `Delete ${f.id}`,
  };
}

function previewMoveBoard(project: Project, panel: string, to: string): SetupPreview {
  const b = boardOf(project, panel);
  const t = boardOf(project, to);
  if (!b) return { kind: 'ask', ask: `${panel} is not in the project.` };
  if (!t) return { kind: 'ask', ask: `${to} is not in the project.` };
  const blocked = moveBlocked(project, b.id, t.id);
  if (blocked) return { kind: 'ask', ask: `${blocked}.` };
  const from = b.upstreamId ?? 'its own supply';
  return {
    kind: 'change',
    next: moveBoard(project, b.id, t.id),
    summary: `Move ${b.id} from ${from} to ${t.id}, with everything below it.`,
    confirm: `Move ${b.id} from ${from} to ${t.id}? Its incomer cable length is flagged to check. This can be undone.`,
    verb: `Move ${b.id}`,
  };
}

function buildingByName(project: Project, name: string) {
  const want = name.trim().toLowerCase();
  return (project.building?.buildings ?? []).find((x) => x.name.trim().toLowerCase() === want);
}

function previewRenameBuilding(project: Project, from: string, to: string): SetupPreview {
  const b = buildingByName(project, from);
  if (!b) return { kind: 'ask', ask: `There is no building called ${from}.` };
  if (buildingByName(project, to) && to.trim().toLowerCase() !== b.name.trim().toLowerCase()) return { kind: 'ask', ask: `A building called ${to} already exists.` };
  const name = to.trim();
  const buildings = (project.building?.buildings ?? []).map((x) => (x.id === b.id ? { ...x, name } : x));
  return {
    kind: 'change',
    next: { ...project, building: { ...project.building!, buildings } },
    summary: `Rename building ${b.name} to ${name}.`,
    confirm: `Rename building ${b.name} to ${name}? This can be undone.`,
    verb: `Rename ${b.name}`,
  };
}

function previewRenameLevel(project: Project, building: string, level: string, to: string): SetupPreview {
  const b = buildingByName(project, building);
  if (!b) return { kind: 'ask', ask: `There is no building called ${building}.` };
  const spec = levelSpecFromCode(level);
  const lv = spec && b.levels.find((l) => l.name.trim().toLowerCase() === spec.name.toLowerCase());
  if (!lv) return { kind: 'ask', ask: `${b.name} has no level ${level}.` };
  const name = to.trim();
  if (b.levels.some((l) => l.id !== lv.id && l.name.trim().toLowerCase() === name.toLowerCase())) return { kind: 'ask', ask: `${b.name} already has a level called ${name}.` };
  const buildings = (project.building?.buildings ?? []).map((x) => (x.id === b.id ? { ...x, levels: x.levels.map((l) => (l.id === lv.id ? { ...l, name } : l)) } : x));
  return {
    kind: 'change',
    next: { ...project, building: { ...project.building!, buildings } },
    summary: `Rename level ${lv.name} in ${b.name} to ${name}.`,
    confirm: `Rename level ${lv.name} in ${b.name} to ${name}? This can be undone.`,
    verb: `Rename ${lv.name}`,
  };
}

export function previewSetup(
  project: Project,
  command: SetupCommand,
  opts?: SetupOptions,
): SetupPreview {
  try {
    const maxBoards = opts?.maxBoards ?? DEFAULT_MAX_BOARDS;
    const templates = opts?.templates ?? BUILT_IN_TEMPLATES;

    switch (command.kind) {
      case 'boards':
        return previewBoards(project, command.groups, maxBoards);
      case 'building':
        return previewBuilding(project, command.name, command.levels);
      case 'projectDetails':
        return previewDetails(project, command);
      case 'jobFolder':
        return previewJobFolder(command.template, templates);
      case 'rename':
        return previewRename(project, command);
      case 'addCircuits':
        return previewAddCircuits(project, command.panel, command.count, command.spare);
      case 'copyBoard':
        return previewCopyBoard(project, command.from, command.to);
      case 'addBoard':
        return previewAddBoard(project, command.name, command.under);
      case 'issueRevision':
        return previewIssueRevision(project, command.description);
      case 'deleteBoard':
        return previewDeleteBoard(project, command.panel);
      case 'deleteCircuit':
        return previewDeleteCircuit(project, command.circuit);
      case 'moveBoard':
        return previewMoveBoard(project, command.panel, command.to);
      case 'renameBuilding':
        return previewRenameBuilding(project, command.from, command.to);
      case 'renameLevel':
        return previewRenameLevel(project, command.building, command.level, command.to);
      default:
        return { kind: 'ask', ask: 'Unsupported setup command.' };
    }
  } catch (err) {
    return {
      kind: 'ask',
      ask: err instanceof Error ? err.message : 'Could not preview setup.',
    };
  }
}
