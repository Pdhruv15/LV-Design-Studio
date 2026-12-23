import type {
  Basis,
  BoardGroup,
  BoardType,
  Question,
  QuestionTool,
  Reading,
  SetupCommand,
} from '../../src/assistant/reader';
import type { GotoView } from '../../src/assistant/terms';

export type RefusedReason = Extract<Reading, { type: 'refused' }>['reason'];
type RenameMode = Extract<SetupCommand, { kind: 'rename' }>['mode'];
type FilterObj = NonNullable<Question['filter']>;
type FilterField = FilterObj['field'];
type FilterOp = FilterObj['op'];
type SinceValue = NonNullable<Question['since']>;
type SetupKind = SetupCommand['kind'];
type ReadingType = Reading['type'];

// Exhaustive enum maps: TypeScript fails here if reader.ts or terms.ts adds a union member.
const BOARD_TYPES: Record<BoardType, true> = {
  MDB: true,
  SMDB: true,
  EMDB: true,
  ESMDB: true,
  DB: true,
  EDB: true,
  MCC: true,
  EMCC: true,
};

const GOTO_VIEWS: Record<GotoView, true> = {
  schedule: true,
  sld: true,
  cad: true,
  boq: true,
  documents: true,
  settings: true,
};

const BASES: Record<Basis, true> = {
  total: true,
  floor: true,
  parent: true,
};

const QUESTION_TOOLS: Record<QuestionTool, true> = {
  list_panels: true,
  get_panel: true,
  circuit_results: true,
  project_summary: true,
  run_checks: true,
  list_changes: true,
  load_demand: true,
};

const REFUSED_REASONS: Record<RefusedReason, true> = {
  'engineering-value': true,
  edit: true,
  'too-many': true,
  'not-supported': true,
};

const RENAME_MODES: Record<RenameMode, true> = {
  byLevel: true,
  number: true,
  one: true,
};

const FILTER_FIELDS: Record<FilterField, true> = {
  vdPct: true,
  loadingPct: true,
  currentA: true,
  faultKa: true,
};

const FILTER_OPS: Record<FilterOp, true> = {
  '>': true,
  '<': true,
};

const SINCE_VALUES: Record<SinceValue, true> = {
  today: true,
  yesterday: true,
  week: true,
};

const READING_TYPES: Record<ReadingType, true> = {
  setup: true,
  goto: true,
  question: true,
  unclear: true,
  refused: true,
};

const SETUP_KINDS: Record<SetupKind, true> = {
  projectDetails: true,
  building: true,
  boards: true,
  jobFolder: true,
  addCircuits: true,
  copyBoard: true,
  addBoard: true,
  issueRevision: true,
  deleteBoard: true,
  deleteCircuit: true,
  moveBoard: true,
  renameBuilding: true,
  renameLevel: true,
  rename: true,
};

// Exhaustive key maps: TypeScript fails if reader.ts adds a property to any variant.
type SetupProjectDetails = Extract<SetupCommand, { kind: 'projectDetails' }>;
type SetupBuilding = Extract<SetupCommand, { kind: 'building' }>;
type SetupBoards = Extract<SetupCommand, { kind: 'boards' }>;
type SetupJobFolder = Extract<SetupCommand, { kind: 'jobFolder' }>;
type SetupAddCircuits = Extract<SetupCommand, { kind: 'addCircuits' }>;
type SetupCopyBoard = Extract<SetupCommand, { kind: 'copyBoard' }>;
type SetupAddBoard = Extract<SetupCommand, { kind: 'addBoard' }>;
type SetupIssueRevision = Extract<SetupCommand, { kind: 'issueRevision' }>;
type SetupDeleteBoard = Extract<SetupCommand, { kind: 'deleteBoard' }>;
type SetupDeleteCircuit = Extract<SetupCommand, { kind: 'deleteCircuit' }>;
type SetupMoveBoard = Extract<SetupCommand, { kind: 'moveBoard' }>;
type SetupRenameBuilding = Extract<SetupCommand, { kind: 'renameBuilding' }>;
type SetupRenameLevel = Extract<SetupCommand, { kind: 'renameLevel' }>;
type SetupRenameByLevel = Extract<SetupCommand, { kind: 'rename'; mode: 'byLevel' }>;
type SetupRenameNumber = Extract<SetupCommand, { kind: 'rename'; mode: 'number' }>;
type SetupRenameOne = Extract<SetupCommand, { kind: 'rename'; mode: 'one' }>;

type ReadingSetup = Extract<Reading, { type: 'setup' }>;
type ReadingGoto = Extract<Reading, { type: 'goto' }>;
type ReadingQuestion = Extract<Reading, { type: 'question' }>;
type ReadingUnclear = Extract<Reading, { type: 'unclear' }>;
type ReadingRefused = Extract<Reading, { type: 'refused' }>;

const KEYS_READING_SETUP: Record<keyof ReadingSetup, true> = { v: true, type: true, command: true };
const KEYS_READING_GOTO: Record<keyof ReadingGoto, true> = {
  v: true,
  type: true,
  words: true,
  panel: true,
  view: true,
};
const KEYS_READING_QUESTION: Record<keyof ReadingQuestion, true> = {
  v: true,
  type: true,
  question: true,
};
const KEYS_READING_UNCLEAR: Record<keyof ReadingUnclear, true> = { v: true, type: true, ask: true };
const KEYS_READING_REFUSED: Record<keyof ReadingRefused, true> = {
  v: true,
  type: true,
  reason: true,
  message: true,
};

const KEYS_PROJECT_DETAILS: Record<keyof SetupProjectDetails, true> = {
  kind: true,
  name: true,
  number: true,
  plot: true,
  owner: true,
  consultant: true,
  contractor: true,
};
const KEYS_ADD_CIRCUITS: Record<keyof SetupAddCircuits, true> = { kind: true, panel: true, count: true, spare: true };
const KEYS_COPY_BOARD: Record<keyof SetupCopyBoard, true> = { kind: true, from: true, to: true };
const KEYS_ADD_BOARD: Record<keyof SetupAddBoard, true> = { kind: true, name: true, under: true };
const KEYS_ISSUE_REVISION: Record<keyof SetupIssueRevision, true> = { kind: true, description: true };
const KEYS_DELETE_BOARD: Record<keyof SetupDeleteBoard, true> = { kind: true, panel: true };
const KEYS_DELETE_CIRCUIT: Record<keyof SetupDeleteCircuit, true> = { kind: true, circuit: true };
const KEYS_MOVE_BOARD: Record<keyof SetupMoveBoard, true> = { kind: true, panel: true, to: true };
const KEYS_RENAME_BUILDING: Record<keyof SetupRenameBuilding, true> = { kind: true, from: true, to: true };
const KEYS_RENAME_LEVEL: Record<keyof SetupRenameLevel, true> = { kind: true, building: true, level: true, to: true };
const KEYS_BUILDING: Record<keyof SetupBuilding, true> = { kind: true, name: true, levels: true };
const KEYS_BOARDS: Record<keyof SetupBoards, true> = { kind: true, groups: true };
const KEYS_BOARD_GROUP: Record<keyof BoardGroup, true> = {
  type: true,
  count: true,
  basis: true,
  under: true,
  floors: true,
};
const KEYS_FLOORS_RANGE: Record<'from' | 'to', true> = { from: true, to: true };
const KEYS_FLOORS_LIST: Record<'list', true> = { list: true };
const KEYS_JOB_FOLDER: Record<keyof SetupJobFolder, true> = { kind: true, template: true };
const KEYS_RENAME_BY_LEVEL: Record<keyof SetupRenameByLevel, true> = {
  kind: true,
  mode: true,
  types: true,
  level: true,
  building: true,
};
const KEYS_RENAME_NUMBER: Record<keyof SetupRenameNumber, true> = {
  kind: true,
  mode: true,
  type: true,
  start: true,
};
const KEYS_RENAME_ONE: Record<keyof SetupRenameOne, true> = {
  kind: true,
  mode: true,
  from: true,
  to: true,
};
const KEYS_QUESTION: Record<keyof Question, true> = {
  tool: true,
  panel: true,
  level: true,
  boardType: true,
  feeds: true,
  filter: true,
  failing: true,
  diversity: true,
  measure: true,
  since: true,
};
const KEYS_FILTER: Record<keyof FilterObj, true> = {
  field: true,
  op: true,
  value: true,
  overLimit: true,
};

export const ALL_CLASSES = [
  'setup.projectDetails',
  'setup.building',
  'setup.boards',
  'setup.jobFolder',
  'setup.rename.byLevel',
  'setup.rename.number',
  'setup.rename.one',
  'goto',
  'question.list_panels',
  'question.get_panel',
  'question.circuit_results',
  'question.project_summary',
  'question.run_checks',
  'question.list_changes',
  'refused',
] as const;

export type ClassName = (typeof ALL_CLASSES)[number];

/** The classes added with the create and change commands (plan steps 2 and 3). The 15 above stay the frozen legacy
 * set that testset, fresh, fresh2, fresh3 and fresh4 are built on. */
export const NEW_CLASSES = [
  'setup.addCircuits',
  'setup.copyBoard',
  'setup.addBoard',
  'setup.issueRevision',
  'setup.deleteBoard',
  'setup.deleteCircuit',
  'setup.moveBoard',
  'setup.renameBuilding',
  'setup.renameLevel',
] as const;
export type NewClassName = (typeof NEW_CLASSES)[number];
export const ALL_CLASSES_V2 = [...ALL_CLASSES, ...NEW_CLASSES] as const;
/** Technical skills (stage 1, load assessment): classes beyond the create / change set. */
export const SKILL_CLASSES = ['question.load_demand'] as const;
export type AnyClassName = ClassName | NewClassName | (typeof SKILL_CLASSES)[number];

/** Map any Reading to one of the 15 test classes (or 'unclear'). */
export function classOf(reading: Reading, _tag?: string): AnyClassName | 'unclear' {
  switch (reading.type) {
    case 'setup': {
      const cmd = reading.command;
      switch (cmd.kind) {
        case 'projectDetails':
          return 'setup.projectDetails';
        case 'building':
          return 'setup.building';
        case 'boards':
          return 'setup.boards';
        case 'jobFolder':
          return 'setup.jobFolder';
        case 'addCircuits':
          return 'setup.addCircuits';
        case 'copyBoard':
          return 'setup.copyBoard';
        case 'addBoard':
          return 'setup.addBoard';
        case 'issueRevision':
          return 'setup.issueRevision';
        case 'deleteBoard':
          return 'setup.deleteBoard';
        case 'deleteCircuit':
          return 'setup.deleteCircuit';
        case 'moveBoard':
          return 'setup.moveBoard';
        case 'renameBuilding':
          return 'setup.renameBuilding';
        case 'renameLevel':
          return 'setup.renameLevel';
        case 'rename':
          switch (cmd.mode) {
            case 'byLevel':
              return 'setup.rename.byLevel';
            case 'number':
              return 'setup.rename.number';
            case 'one':
              return 'setup.rename.one';
            default: {
              const _exhaustive: never = cmd;
              return _exhaustive;
            }
          }
        default: {
          const _exhaustive: never = cmd;
          return _exhaustive;
        }
      }
    }
    case 'goto':
      return 'goto';
    case 'question':
      switch (reading.question.tool) {
        case 'list_panels':
          return 'question.list_panels';
        case 'get_panel':
          return 'question.get_panel';
        case 'circuit_results':
          return 'question.circuit_results';
        case 'project_summary':
          return 'question.project_summary';
        case 'run_checks':
          return 'question.run_checks';
        case 'list_changes':
          return 'question.list_changes';
        case 'load_demand':
          return 'question.load_demand';
        default: {
          const _exhaustive: never = reading.question.tool;
          return _exhaustive;
        }
      }
    case 'refused':
      return 'refused';
    case 'unclear':
      return 'unclear';
    default: {
      const _exhaustive: never = reading;
      return _exhaustive;
    }
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function hasKey<T extends Record<string, true>>(map: T, key: unknown): key is keyof T & string {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key);
}

function checkUnknownKeys(
  obj: Record<string, unknown>,
  allowed: Record<string, true>,
  path: string,
  errors: string[],
): void {
  for (const k of Object.keys(obj)) {
    if (!Object.prototype.hasOwnProperty.call(allowed, k)) {
      errors.push(`${path}: unknown key "${k}"`);
    }
  }
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

function isPosInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1;
}

function validateBoardGroup(v: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(v)) {
    errors.push(`${path}: must be an object`);
    return;
  }
  checkUnknownKeys(v, KEYS_BOARD_GROUP, path, errors);
  if (!hasKey(BOARD_TYPES, v.type)) {
    errors.push(`${path}.type: invalid BoardType`);
  }
  if (!isPosInt(v.count)) {
    errors.push(`${path}.count: must be a positive integer`);
  }
  if (!hasKey(BASES, v.basis)) {
    errors.push(`${path}.basis: invalid Basis`);
  }
  if (v.under !== undefined && !isNonEmptyString(v.under)) {
    errors.push(`${path}.under: must be a non-empty string`);
  }
  if (v.floors !== undefined) {
    if (!isPlainObject(v.floors)) {
      errors.push(`${path}.floors: must be an object`);
    } else if ('list' in v.floors) {
      checkUnknownKeys(v.floors, KEYS_FLOORS_LIST, `${path}.floors`, errors);
      if (!Array.isArray(v.floors.list) || v.floors.list.length === 0) {
        errors.push(`${path}.floors.list: must be a non-empty array`);
      } else {
        v.floors.list.forEach((item, i) => {
          if (!isNonEmptyString(item)) {
            errors.push(`${path}.floors.list[${i}]: must be a non-empty string`);
          }
        });
      }
    } else {
      checkUnknownKeys(v.floors, KEYS_FLOORS_RANGE, `${path}.floors`, errors);
      if (!isNonEmptyString(v.floors.from)) {
        errors.push(`${path}.floors.from: must be a non-empty string`);
      }
      if (!isNonEmptyString(v.floors.to)) {
        errors.push(`${path}.floors.to: must be a non-empty string`);
      }
    }
  }
}

function validateSetupCommand(cmd: unknown, errors: string[]): void {
  if (!isPlainObject(cmd)) {
    errors.push('command: must be an object');
    return;
  }
  if (!hasKey(SETUP_KINDS, cmd.kind)) {
    errors.push(`command.kind: invalid kind "${String(cmd.kind)}"`);
    return;
  }
  const kind: SetupKind = cmd.kind;
  switch (kind) {
    case 'projectDetails': {
      checkUnknownKeys(cmd, KEYS_PROJECT_DETAILS, 'command', errors);
      const detailFields = ['name', 'number', 'plot', 'owner', 'consultant', 'contractor'] as const;
      let count = 0;
      for (const f of detailFields) {
        if (cmd[f] !== undefined) {
          count++;
          if (!isNonEmptyString(cmd[f])) {
            errors.push(`command.${f}: must be a non-empty string`);
          }
        }
      }
      if (count === 0) {
        errors.push('command: projectDetails must include at least one detail field');
      }
      break;
    }
    case 'building': {
      checkUnknownKeys(cmd, KEYS_BUILDING, 'command', errors);
      if (!isNonEmptyString(cmd.name)) {
        errors.push('command.name: must be a non-empty string');
      }
      if (!Array.isArray(cmd.levels) || cmd.levels.length === 0) {
        errors.push('command.levels: must be a non-empty array');
      } else {
        cmd.levels.forEach((lvl, i) => {
          if (!isNonEmptyString(lvl)) {
            errors.push(`command.levels[${i}]: must be a non-empty string`);
          }
        });
      }
      break;
    }
    case 'boards': {
      checkUnknownKeys(cmd, KEYS_BOARDS, 'command', errors);
      if (!Array.isArray(cmd.groups) || cmd.groups.length === 0) {
        errors.push('command.groups: must be a non-empty array');
      } else {
        cmd.groups.forEach((g, i) => validateBoardGroup(g, `command.groups[${i}]`, errors));
      }
      break;
    }
    case 'jobFolder': {
      checkUnknownKeys(cmd, KEYS_JOB_FOLDER, 'command', errors);
      if (!isNonEmptyString(cmd.template)) {
        errors.push('command.template: must be a non-empty string');
      }
      break;
    }
    case 'addCircuits': {
      checkUnknownKeys(cmd, KEYS_ADD_CIRCUITS, 'command', errors);
      if (!isNonEmptyString(cmd.panel)) errors.push('command.panel: must be a non-empty string');
      if (typeof cmd.count !== 'number' || !Number.isInteger(cmd.count) || cmd.count < 1 || cmd.count > 24) {
        errors.push('command.count: must be an integer from 1 to 24');
      }
      if (typeof cmd.spare !== 'boolean') errors.push('command.spare: must be a boolean');
      break;
    }
    case 'copyBoard': {
      checkUnknownKeys(cmd, KEYS_COPY_BOARD, 'command', errors);
      for (const f of ['from', 'to'] as const) {
        if (!isNonEmptyString(cmd[f])) errors.push(`command.${f}: must be a non-empty string`);
      }
      break;
    }
    case 'addBoard': {
      checkUnknownKeys(cmd, KEYS_ADD_BOARD, 'command', errors);
      for (const f of ['name', 'under'] as const) {
        if (!isNonEmptyString(cmd[f])) errors.push(`command.${f}: must be a non-empty string`);
      }
      break;
    }
    case 'issueRevision': {
      checkUnknownKeys(cmd, KEYS_ISSUE_REVISION, 'command', errors);
      if (!isNonEmptyString(cmd.description)) errors.push('command.description: must be a non-empty string');
      break;
    }
    case 'deleteBoard': {
      checkUnknownKeys(cmd, KEYS_DELETE_BOARD, 'command', errors);
      if (!isNonEmptyString(cmd.panel)) errors.push('command.panel: must be a non-empty string');
      break;
    }
    case 'deleteCircuit': {
      checkUnknownKeys(cmd, KEYS_DELETE_CIRCUIT, 'command', errors);
      if (!isNonEmptyString(cmd.circuit)) errors.push('command.circuit: must be a non-empty string');
      break;
    }
    case 'moveBoard': {
      checkUnknownKeys(cmd, KEYS_MOVE_BOARD, 'command', errors);
      for (const f of ['panel', 'to'] as const) {
        if (!isNonEmptyString(cmd[f])) errors.push(`command.${f}: must be a non-empty string`);
      }
      break;
    }
    case 'renameBuilding': {
      checkUnknownKeys(cmd, KEYS_RENAME_BUILDING, 'command', errors);
      for (const f of ['from', 'to'] as const) {
        if (!isNonEmptyString(cmd[f])) errors.push(`command.${f}: must be a non-empty string`);
      }
      break;
    }
    case 'renameLevel': {
      checkUnknownKeys(cmd, KEYS_RENAME_LEVEL, 'command', errors);
      for (const f of ['building', 'level', 'to'] as const) {
        if (!isNonEmptyString(cmd[f])) errors.push(`command.${f}: must be a non-empty string`);
      }
      break;
    }
    case 'rename': {
      if (!hasKey(RENAME_MODES, cmd.mode)) {
        errors.push(`command.mode: invalid rename mode "${String(cmd.mode)}"`);
        return;
      }
      const mode: RenameMode = cmd.mode;
      switch (mode) {
        case 'byLevel': {
          checkUnknownKeys(cmd, KEYS_RENAME_BY_LEVEL, 'command', errors);
          if (cmd.types !== undefined) {
            if (!Array.isArray(cmd.types) || cmd.types.length === 0) {
              errors.push('command.types: must be a non-empty array');
            } else {
              cmd.types.forEach((t, i) => {
                if (!hasKey(BOARD_TYPES, t)) {
                  errors.push(`command.types[${i}]: invalid BoardType`);
                }
              });
            }
          }
          if (cmd.level !== undefined && !isNonEmptyString(cmd.level)) {
            errors.push('command.level: must be a non-empty string');
          }
          if (cmd.building !== undefined && !isNonEmptyString(cmd.building)) {
            errors.push('command.building: must be a non-empty string');
          }
          break;
        }
        case 'number': {
          checkUnknownKeys(cmd, KEYS_RENAME_NUMBER, 'command', errors);
          if (!hasKey(BOARD_TYPES, cmd.type)) {
            errors.push('command.type: invalid BoardType');
          }
          if (!isPosInt(cmd.start)) {
            errors.push('command.start: must be a positive integer');
          }
          break;
        }
        case 'one': {
          checkUnknownKeys(cmd, KEYS_RENAME_ONE, 'command', errors);
          if (!isNonEmptyString(cmd.from)) {
            errors.push('command.from: must be a non-empty string');
          }
          if (!isNonEmptyString(cmd.to)) {
            errors.push('command.to: must be a non-empty string');
          }
          break;
        }
        default: {
          const _exhaustive: never = mode;
          void _exhaustive;
        }
      }
      break;
    }
    default: {
      const _exhaustive: never = kind;
      void _exhaustive;
    }
  }
}

function validateQuestion(q: unknown, errors: string[]): void {
  if (!isPlainObject(q)) {
    errors.push('question: must be an object');
    return;
  }
  checkUnknownKeys(q, KEYS_QUESTION, 'question', errors);
  if (!hasKey(QUESTION_TOOLS, q.tool)) {
    errors.push(`question.tool: invalid tool "${String(q.tool)}"`);
  }
  if (q.panel !== undefined && !isNonEmptyString(q.panel)) {
    errors.push('question.panel: must be a non-empty string');
  }
  if (q.level !== undefined && !isNonEmptyString(q.level)) {
    errors.push('question.level: must be a non-empty string');
  }
  if (q.boardType !== undefined && !hasKey(BOARD_TYPES, q.boardType)) {
    errors.push('question.boardType: invalid BoardType');
  }
  if (q.feeds !== undefined && !isNonEmptyString(q.feeds)) {
    errors.push('question.feeds: must be a non-empty string');
  }
  if (q.failing !== undefined && typeof q.failing !== 'boolean') {
    errors.push('question.failing: must be a boolean');
  }
  if (q.diversity !== undefined && typeof q.diversity !== 'boolean') {
    errors.push('question.diversity: must be a boolean');
  }
  if (q.measure !== undefined && q.measure !== 'connected' && q.measure !== 'powerFactor') {
    errors.push('question.measure: invalid measure');
  }
  if (q.since !== undefined && !hasKey(SINCE_VALUES, q.since)) {
    errors.push('question.since: invalid since value');
  }
  if (q.filter !== undefined) {
    if (!isPlainObject(q.filter)) {
      errors.push('question.filter: must be an object');
    } else {
      checkUnknownKeys(q.filter, KEYS_FILTER, 'question.filter', errors);
      if (!hasKey(FILTER_FIELDS, q.filter.field)) {
        errors.push('question.filter.field: invalid filter field');
      }
      if (!hasKey(FILTER_OPS, q.filter.op)) {
        errors.push('question.filter.op: invalid filter op');
      }
      if (q.filter.value !== undefined) {
        if (typeof q.filter.value !== 'number' || !Number.isFinite(q.filter.value)) {
          errors.push('question.filter.value: must be a finite number');
        }
      }
      if (q.filter.overLimit !== undefined && typeof q.filter.overLimit !== 'boolean') {
        errors.push('question.filter.overLimit: must be a boolean');
      }
      if (q.filter.value === undefined && q.filter.overLimit !== true) {
        errors.push('question.filter: must specify value or overLimit: true');
      }
    }
  }
}

export type ValidationResult =
  | { ok: true; value: Reading }
  | { ok: false; errors: string[] };

export function validateReading(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isPlainObject(value)) {
    return { ok: false, errors: ['root: must be a plain object'] };
  }
  if (value.v !== 1) {
    errors.push(`v: must be 1, got ${String(value.v)}`);
  }
  if (!hasKey(READING_TYPES, value.type)) {
    errors.push(`type: invalid Reading type "${String(value.type)}"`);
    return { ok: false, errors };
  }

  const rType: ReadingType = value.type;
  switch (rType) {
    case 'setup':
      checkUnknownKeys(value, KEYS_READING_SETUP, 'root', errors);
      validateSetupCommand(value.command, errors);
      break;
    case 'goto':
      checkUnknownKeys(value, KEYS_READING_GOTO, 'root', errors);
      if (!Array.isArray(value.words)) {
        errors.push('words: must be an array');
      } else {
        value.words.forEach((w, i) => {
          if (!isNonEmptyString(w)) {
            errors.push(`words[${i}]: must be a non-empty string`);
          }
        });
      }
      if (value.panel !== undefined && !isNonEmptyString(value.panel)) {
        errors.push('panel: must be a non-empty string');
      }
      if (value.view !== undefined && !hasKey(GOTO_VIEWS, value.view)) {
        errors.push('view: invalid GotoView');
      }
      break;
    case 'question':
      checkUnknownKeys(value, KEYS_READING_QUESTION, 'root', errors);
      validateQuestion(value.question, errors);
      break;
    case 'unclear':
      checkUnknownKeys(value, KEYS_READING_UNCLEAR, 'root', errors);
      if (!isNonEmptyString(value.ask)) {
        errors.push('ask: must be a non-empty string');
      }
      break;
    case 'refused':
      checkUnknownKeys(value, KEYS_READING_REFUSED, 'root', errors);
      if (!hasKey(REFUSED_REASONS, value.reason)) {
        errors.push('reason: invalid refused reason');
      }
      if (!isNonEmptyString(value.message)) {
        errors.push('message: must be a non-empty string');
      }
      break;
    default: {
      const _exhaustive: never = rType;
      void _exhaustive;
    }
  }

  return errors.length === 0
    ? { ok: true, value: value as Reading }
    : { ok: false, errors };
}

export function isValidReading(value: unknown): value is Reading {
  return validateReading(value).ok;
}

function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  const obj = v as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** Canonical equality for scoring: ignores key order and sorts board groups. */
export function canonicalReadingEqual(a: Reading, b: Reading): boolean {
  const norm = (r: Reading): Reading => {
    if (r.type === 'setup' && r.command.kind === 'boards') {
      const sorted = [...r.command.groups].sort((x, y) =>
        stableStringify(x).localeCompare(stableStringify(y)),
      );
      return { v: 1, type: 'setup', command: { kind: 'boards', groups: sorted } };
    }
    return r;
  };
  return stableStringify(norm(a)) === stableStringify(norm(b));
}

/** Short plain-English description of a Reading for review.md (no JSON). */
export function describeReading(reading: Reading): string {
  switch (reading.type) {
    case 'setup': {
      const cmd = reading.command;
      switch (cmd.kind) {
        case 'projectDetails': {
          const parts: string[] = [];
          if (cmd.name) parts.push(`name "${cmd.name}"`);
          if (cmd.number) parts.push(`no. ${cmd.number}`);
          if (cmd.plot) parts.push(`plot ${cmd.plot}`);
          if (cmd.owner) parts.push(`owner ${cmd.owner}`);
          if (cmd.consultant) parts.push(`consultant ${cmd.consultant}`);
          if (cmd.contractor) parts.push(`contractor ${cmd.contractor}`);
          return `set project details (${parts.join(', ')})`;
        }
        case 'building':
          return `add ${cmd.name} with levels ${cmd.levels.join(', ')}`;
        case 'boards': {
          const parts = cmd.groups.map((g) => {
            let s = `${g.count} ${g.type}`;
            if (g.basis === 'floor') s += ' per floor';
            if (g.basis === 'parent' && g.under) s += ` per ${g.under}`;
            else if (g.under) s += ` under ${g.under}`;
            if (g.floors) {
              s +=
                'from' in g.floors
                  ? ` (${g.floors.from} to ${g.floors.to})`
                  : ` (${g.floors.list.join(', ')})`;
            }
            return s;
          });
          return `add ${parts.join(', ')}`;
        }
        case 'jobFolder':
          return `create job folder from ${cmd.template} template`;
        case 'addCircuits':
          return `add ${cmd.count} ${cmd.spare ? 'spare ways' : 'circuits'} to ${cmd.panel}`;
        case 'copyBoard':
          return `copy ${cmd.from} as ${cmd.to}`;
        case 'addBoard':
          return `add ${cmd.name} under ${cmd.under}`;
        case 'issueRevision':
          return `issue revision (${cmd.description})`;
        case 'deleteBoard':
          return `delete ${cmd.panel}`;
        case 'deleteCircuit':
          return `delete circuit ${cmd.circuit}`;
        case 'moveBoard':
          return `move ${cmd.panel} under ${cmd.to}`;
        case 'renameBuilding':
          return `rename ${cmd.from} to ${cmd.to}`;
        case 'renameLevel':
          return `rename level ${cmd.level} in ${cmd.building} to ${cmd.to}`;
        case 'rename':
          if (cmd.mode === 'byLevel') {
            const target = cmd.types ? cmd.types.join('/') : 'all panels';
            const scope = cmd.level
              ? ` on ${cmd.level}`
              : cmd.building
                ? ` in ${cmd.building}`
                : '';
            return `rename ${target}${scope} by level`;
          }
          if (cmd.mode === 'number') {
            return `renumber ${cmd.type}s from ${cmd.start}`;
          }
          return `rename ${cmd.from} to ${cmd.to}`;
      }
      break;
    }
    case 'goto': {
      const bits: string[] = [];
      if (reading.panel) bits.push(reading.panel);
      if (reading.view) bits.push(`${reading.view} view`);
      if (reading.words.length > 0) bits.push(`"${reading.words.join(' ')}"`);
      return `open ${bits.join(' ') || 'view'}`;
    }
    case 'question': {
      const q = reading.question;
      switch (q.tool) {
        case 'list_panels': {
          if (q.feeds) return `find board feeding ${q.feeds}`;
          if (q.filter) {
            const cmp = q.filter.overLimit
              ? `${q.filter.op} limit`
              : `${q.filter.op} ${q.filter.value}`;
            return `list panels with ${q.filter.field} ${cmp}`;
          }
          if (q.level && q.boardType) return `list ${q.boardType}s on ${q.level}`;
          if (q.level) return `list panels on ${q.level}`;
          return 'list all panels';
        }
        case 'get_panel':
          return `show details for ${q.panel ?? 'panel'}`;
        case 'circuit_results': {
          if (q.filter) {
            const cmp = q.filter.overLimit
              ? `${q.filter.op} limit`
              : `${q.filter.op} ${q.filter.value}`;
            const scope = q.panel ? ` in ${q.panel}` : '';
            return `list circuits${scope} with ${q.filter.field} ${cmp}`;
          }
          return `list circuits in ${q.panel ?? 'project'}`;
        }
        case 'project_summary':
          return 'show project load summary';
        case 'run_checks':
          if (q.failing === true) return 'show failing compliance checks';
          if (q.failing === false) return 'show warnings to check';
          return 'run compliance checks';
        case 'list_changes':
          return q.since ? `list changes (${q.since})` : 'list recent changes';
        case 'load_demand':
          return `show ${q.diversity ? 'demand factors' : 'maximum demand'} for ${q.panel ?? q.level ?? q.boardType ?? 'project'}`;
      }
      break;
    }
    case 'refused': {
      switch (reading.reason) {
        case 'engineering-value':
          return 'refuse: picks an engineering value';
        case 'edit':
          return 'refuse: delete/move/edit action';
        case 'too-many':
          return 'refuse: too many boards (>50)';
        case 'not-supported':
          return 'refuse: unsupported action';
      }
      break;
    }
    case 'unclear':
      return 'ask for clarification';
  }
  return 'unknown';
}
