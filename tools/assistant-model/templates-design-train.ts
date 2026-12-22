import type { DesignTemplate } from './change-types';

const PANELS = [
  'DB-12', 'DB-23', 'DB-31', 'DB-42',
  'SMDB-15', 'SMDB-21', 'SMDB-34',
  'EDB-19', 'EDB-33',
  'MDB-16', 'MCC-41', 'ESMDB-18',
] as const;

const PANELS_ALT = [
  'DB-14', 'DB-28', 'DB-36', 'DB-47',
  'SMDB-12', 'SMDB-29',
  'EDB-25', 'EDB-38',
  'MDB-22', 'MCC-32', 'ESMDB-45', 'EMDB-14',
] as const;

const PARENTS = [
  'MDB-10', 'MDB-16', 'MDB-22', 'MDB-30',
  'SMDB-15', 'SMDB-21', 'SMDB-34', 'ESMDB-18',
] as const;

const CHILDREN = [
  'DB-12', 'DB-17', 'DB-23', 'DB-31', 'DB-42', 'DB-47',
  'EDB-19', 'EDB-33', 'MCC-41', 'SMDB-24',
] as const;

const CIRCUITS = [
  'DB-12-C1', 'DB-12-C3', 'DB-14-C2', 'DB-23-C4',
  'DB-31-C6', 'DB-42-C7', 'SMDB-15-C2', 'SMDB-21-C5',
  'EDB-19-C1', 'EDB-33-C3', 'MDB-16-C4', 'MCC-41-C2',
] as const;

const BUILDINGS = ['Tower A', 'Tower B', 'Block 3', 'Villa 7', 'Wing North', 'Podium 2'] as const;
const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const PCTS = ['60', '70', '80', '90'] as const;
const COUNTS = ['2', '3', '4', '6', '8', '12'] as const;
const BOARD_TYPES = ['DB', 'SMDB', 'EDB', 'MDB', 'MCC', 'ESMDB'] as const;
const AMPS = ['32', '63', '100', '160', '250', '400'] as const;
const CABLES = ['4C 16', '4C 35', '4C 70', '4C 95', '4C 120', '4C 185'] as const;
const MM2 = ['16', '25', '50', '95', '120', '185'] as const;
const KW = ['15', '30', '45', '75', '120', '200'] as const;
const KVA = ['25', '50', '100', '150', '250', '400'] as const;
const POLITE = ['please', 'pls', 'kindly', 'can you', 'could you', 'quick'] as const;

/** Round 10 training wording that maps site-engineer phrasing onto existing commands, questions and refusals. */
export const DESIGN_TRAIN_TEMPLATES: readonly DesignTemplate[] = [
  // ── question.get_panel (14 templates) ────────────────────────────────────────────────────────
  {
    text: 'what is the fault level at {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'which breaker is on {PANEL.sp}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'what is on {PANEL.lc} right now',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: '{OP} show the incomer details for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'check the MCCB and incomer on {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'what is the loading and fault level on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'show {DEV} details on {PANEL}',
    slots: { DEV: ['RCD', 'ELCB', 'MCCB', 'MCB', 'ACB', 'ATS', 'VCB'], PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'what outgoing ways are on {PANEL.sp}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'how many spare ways are left on {PANEL.lc}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'pull up {PANEL} panel summary and utilisation',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'what is the VD and loading at {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'check faul level on {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 10,
  },
  {
    text: 'which 3P+N or TPN ways are on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 10,
  },
  {
    text: 'give me the supply and breaker info for {PANEL.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 10,
  },

  // ── question.list_panels (16 templates: feeds, level, boardType, filter, all) ────────────────
  {
    text: 'what is fed from {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 8,
  },
  {
    text: 'what is fed by {PANEL.sp.lc}',
    slots: { PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 8,
  },
  {
    text: 'what feeds {PANEL.lc} upstream',
    slots: { PANEL: CHILDREN },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 10,
  },
  {
    text: 'show the supply chain upstream of {PANEL.sp}',
    slots: { PANEL: CHILDREN },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 10,
  },
  {
    text: 'which rising main or feeder supplies {PANEL}',
    slots: { PANEL: CHILDREN },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 10,
  },
  {
    text: 'show downstream boards fed from {PANEL.lc}',
    slots: { PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 8,
  },
  {
    text: 'what is tapped off the busbar of {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 8,
  },
  {
    text: '{OP} list all {TYPE} boards in the project',
    slots: { OP: POLITE, TYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{TYPE}' } } },
    take: 12,
  },
  {
    text: 'show every sub-main board on {LEVEL}',
    slots: { LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: 'SMDB' } } },
    take: 6,
  },
  {
    text: '{OP} list all final DBs on {LEVEL.w} floor',
    slots: { OP: POLITE, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: 'DB' } } },
    take: 12,
  },
  {
    text: 'which {TYPE} panels are on {LEVEL}',
    slots: { TYPE: BOARD_TYPES, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: '{TYPE}' } } },
    take: 12,
  },
  {
    text: 'what boards are on {LEVEL.w} floor',
    slots: { LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}' } } },
    take: 6,
  },
  {
    text: '{OP} shwo all distribution boards on {LEVEL}',
    slots: { OP: POLITE, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: 'DB' } } },
    take: 10,
  },
  {
    text: 'list panels with utilisation over {PCT}%',
    slots: { PCT: PCTS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'list_panels', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 4,
  },
  {
    text: '{OP} show boards above {PCT}% loading',
    slots: { OP: POLITE, PCT: PCTS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'list_panels', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 12,
  },
  {
    text: '{OP} list all {NOUN} in the riser and plant room',
    slots: { OP: POLITE, NOUN: ['boards', 'panels', 'distribution boards', 'switchboards'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels' } } },
    take: 10,
  },

  // ── question.circuit_results (14 templates: panel, vdPct, loadingPct) ────────────────────────
  {
    text: 'show all outgoing ways on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'list every feeder and final circuit on {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'show the {DEV} circuit schedule for {PANEL}',
    slots: { DEV: ['ELCB', 'RCD', 'MCB', 'MCCB', 'TPN', 'SP'], PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: '{OP} list circuits and spare ways in {PANEL.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: 'show 3P and 4P outgoing circuits on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 12,
  },
  {
    text: '{OP} show {SUBJ} over the VD limit',
    slots: { OP: POLITE, SUBJ: ['feeders', 'cables', 'circuits', 'sub-mains'] },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 10,
  },
  {
    text: 'which {SUBJ} exceed the voltage drop limit',
    slots: { SUBJ: ['cables', 'feeders', 'circuits', 'sub-main cables', 'rising mains', 'final circuits'] },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 6,
  },
  {
    text: 'list circuits on {PANEL} over the voltage drop limit',
    slots: { PANEL: PANELS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 12,
  },
  {
    text: 'show cables on {PANEL.sp} exceeding VD limit',
    slots: { PANEL: PANELS_ALT },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 10,
  },
  {
    text: 'which {SUBJ} are above {PCT}% loading',
    slots: { SUBJ: ['circuits', 'feeders', 'cables', 'outgoing ways'], PCT: PCTS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 12,
  },
  {
    text: '{OP} list circuits over {PCT}% utilisation on {PANEL}',
    slots: { OP: POLITE, PCT: PCTS, PANEL: PANELS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 12,
  },
  {
    text: 'show feeders below {PCT}% loading on {PANEL.lc}',
    slots: { PCT: PCTS, PANEL: PANELS_ALT },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '<', value: '{PCT:int}' } },
      },
    },
    take: 12,
  },
  {
    text: 'check volatge drop failures on {PANEL.sp.lc}',
    slots: { PANEL: PANELS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 10,
  },
  {
    text: 'which ckts have utilisaton over {PCT}%',
    slots: { PCT: PCTS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 4,
  },

  // ── question.project_summary (6 templates) ───────────────────────────────────────────────────
  {
    text: '{OP} show the total connected load for {SCOPE}',
    slots: { OP: POLITE, SCOPE: ['the project', 'the whole site', 'all risers', 'the intake'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 10,
  },
  {
    text: 'what is the max demand across {SCOPE}',
    slots: { SCOPE: ['all MDBs', 'the main intake', 'every rising main', 'the whole building', 'the site'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 5,
  },
  {
    text: 'pull up project summary for {BLDG}',
    slots: { BLDG: BUILDINGS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 6,
  },
  {
    text: '{OP} give me total demand and board count for {SCOPE}',
    slots: { OP: POLITE, SCOPE: ['the job', 'the whole project', 'all panels', 'this scheme'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 10,
  },
  {
    text: 'what is the overall loading summary at {SCOPE}',
    slots: { SCOPE: ['main incomer', 'the LV switchroom', 'the intake', 'project level'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 4,
  },
  {
    text: 'shwo total connected load and max demand {TAIL}',
    slots: { TAIL: ['pls', 'now', 'for this job', 'for the project'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 4,
  },

  // ── question.run_checks (6 templates) ────────────────────────────────────────────────────────
  {
    text: '{OP} show all failing checks {TAIL}',
    slots: { OP: POLITE, TAIL: ['right now', 'for this job', 'on the risers', 'across all boards'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } } },
    take: 10,
  },
  {
    text: 'what is failing {TAIL}',
    slots: { TAIL: ['on the design checks', 'right now', 'in this project', 'across the DBs', 'on VD or fault level'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } } },
    take: 5,
  },
  {
    text: 'any failing chekcs {TAIL}',
    slots: { TAIL: ['before issue', 'on the feeders', 'in the schedule', 'right now'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } } },
    take: 4,
  },
  {
    text: '{OP} show warnings and items to check {TAIL}',
    slots: { OP: POLITE, TAIL: ['for this project', 'across all panels', 'before submission', 'right now'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } } },
    take: 10,
  },
  {
    text: 'what needs checking {TAIL}',
    slots: { TAIL: ['on the sub-mains', 'in the project', 'before tender', 'on the risers'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } } },
    take: 4,
  },
  {
    text: '{OP} run compliance checks {TAIL}',
    slots: { OP: POLITE, TAIL: ['on the project', 'across all boards', 'now', 'before issue'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 10,
  },

  // ── question.list_changes (5 templates) ──────────────────────────────────────────────────────
  {
    text: '{OP} show what changed {SCOPE}',
    slots: { OP: POLITE, SCOPE: ['in this project', 'on the schedules', 'in the last rev', 'recently'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 10,
  },
  {
    text: 'what changed today {TAIL}',
    slots: { TAIL: ['on the boards', 'in the load schedule', 'on the risers', 'in the project'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes', since: 'today' } } },
    take: 4,
  },
  {
    text: '{OP} list changes from yesterday {TAIL}',
    slots: { OP: POLITE, TAIL: ['on the project', 'in the schedules', 'on the SLD', 'for review'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes', since: 'yesterday' } } },
    take: 10,
  },
  {
    text: '{OP} show what changed this week {TAIL}',
    slots: { OP: POLITE, TAIL: ['across the panels', 'on the cable schedule', 'in this job', 'before issue'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes', since: 'week' } } },
    take: 10,
  },
  {
    text: 'any chgs {TAIL}',
    slots: { TAIL: ['in the project', 'on the boards', 'since last save', 'on the SLD'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 4,
  },

  // ── goto (14 templates: panel only, panel + view, view only) ─────────────────────────────────
  {
    text: 'take me to {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 12,
  },
  {
    text: 'jump to {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 12,
  },
  {
    text: 'pull up {PANEL.lc} board',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 12,
  },
  {
    text: '{OP} pull up the load schedule for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 12,
  },
  {
    text: 'jump to {PANEL.sp} cable schedule',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 12,
  },
  {
    text: 'take me to {PANEL} SLD',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 12,
  },
  {
    text: 'pull up the one-line for {PANEL.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 12,
  },
  {
    text: 'show single line for {PANEL.sp}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 12,
  },
  {
    text: 'pul up {PANEL} scedule',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 10,
  },
  {
    text: '{OP} open the {TERM}',
    slots: { OP: POLITE, TERM: ['SLD', 'one-line', 'single line', 'single line diagram'] },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'sld' } },
    take: 12,
  },
  {
    text: '{OP} jump to the {TERM}',
    slots: { OP: POLITE, TERM: ['BOQ', 'bill of quantities', 'boq sheet', 'project BOQ'] },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 12,
  },
  {
    text: '{OP} take me to the {TERM}',
    slots: { OP: POLITE, TERM: ['load schedule', 'cable schedule', 'panel schedule', 'schedules'] },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'schedule' } },
    take: 12,
  },
  {
    text: 'pull up the {TERM} for {PANEL}',
    slots: { TERM: ['BOQ', 'bill of quantities', 'boq view', 'quantities'], PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'boq' } },
    take: 10,
  },
  {
    text: 'show {PANEL.lc} on the floor plan',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'cad' } },
    take: 10,
  },

  // ── setup.addCircuits (8 templates: spare ways & outgoing ways) ──────────────────────────────
  {
    text: 'add {COUNT} spare ways to {PANEL}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 12,
  },
  {
    text: '{OP} put {COUNT} spare outgoing ways on {PANEL.sp}',
    slots: { OP: POLITE, COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 12,
  },
  {
    text: 'leave {COUNT} spares on {PANEL.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 12,
  },
  {
    text: 'add {COUNT} spaer ways in {PANEL.sp.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 10,
  },
  {
    text: 'add {COUNT} outgoing ways to {PANEL}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 12,
  },
  {
    text: '{OP} add {COUNT} new feeders on {PANEL.lc}',
    slots: { OP: POLITE, COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 12,
  },
  {
    text: 'create {COUNT} final circuits in {PANEL.sp}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 10,
  },
  {
    text: 'add {COUNT} blank ways on {PANEL}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 10,
  },

  // ── setup.addBoard (7 templates: tap off, take off, off the busbar, feed from) ───────────────
  {
    text: 'tap {NAME} off {UNDER}',
    slots: { NAME: CHILDREN, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 12,
  },
  {
    text: 'take {NAME.sp} off the busbar of {UNDER}',
    slots: { NAME: CHILDREN, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 12,
  },
  {
    text: 'add {NAME} fed from {UNDER.lc}',
    slots: { NAME: CHILDREN, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 12,
  },
  {
    text: 'add final DB {NAME} fed by {UNDER.sp}',
    slots: { NAME: ['DB-12', 'DB-17', 'DB-23', 'DB-31', 'DB-42', 'DB-47'], UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 12,
  },
  {
    text: '{OP} add sub-main {NAME} off {UNDER}',
    slots: { OP: POLITE, NAME: ['SMDB-12', 'SMDB-24', 'SMDB-29', 'SMDB-44'], UNDER: ['MDB-10', 'MDB-16', 'MDB-22', 'MDB-30'] },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 12,
  },
  {
    text: 'new board {NAME.lc} off the busbar on {UNDER.lc}',
    slots: { NAME: CHILDREN, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 10,
  },
  {
    text: 'create {NAME} taking supply from {UNDER}',
    slots: { NAME: CHILDREN, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 10,
  },

  // ── setup.moveBoard (6 templates: tap off, feed from, re-feed) ───────────────────────────────
  {
    text: 'feed {PANEL} from {TO} instead',
    slots: { PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 12,
  },
  {
    text: 're-feed {PANEL.sp} off {TO}',
    slots: { PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 12,
  },
  {
    text: 'move {PANEL.lc} feeder to {TO.lc}',
    slots: { PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 12,
  },
  {
    text: '{OP} shift {PANEL} supply onto {TO}',
    slots: { OP: POLITE, PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 12,
  },
  {
    text: 'tap {PANEL} off the busbar of {TO} instead',
    slots: { PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 10,
  },
  {
    text: 'put {PANEL.sp.lc} under {TO} riser',
    slots: { PANEL: CHILDREN, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 10,
  },

  // ── setup.copyBoard (4 templates) ────────────────────────────────────────────────────────────
  {
    text: 'copy {FROM} board as {TO}',
    slots: { FROM: PANELS, TO: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 10,
  },
  {
    text: '{OP} duplicate {FROM.sp} into {TO.sp}',
    slots: { OP: POLITE, FROM: PANELS, TO: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 10,
  },
  {
    text: 'clone final DB {FROM.lc} to {TO.lc}',
    slots: { FROM: ['DB-12', 'DB-23', 'DB-31', 'DB-42'], TO: ['DB-14', 'DB-28', 'DB-36', 'DB-47'] },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 10,
  },
  {
    text: 'make a copy of {FROM} panel called {TO}',
    slots: { FROM: PANELS_ALT, TO: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 10,
  },

  // ── setup.deleteCircuit (4 templates) ────────────────────────────────────────────────────────
  {
    text: 'delete outgoing way {CIRCUIT}',
    slots: { CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 10,
  },
  {
    text: '{OP} remove circuit {CIRCUIT.lc}',
    slots: { OP: POLITE, CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 10,
  },
  {
    text: 'delete spare way {CIRCUIT}',
    slots: { CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 10,
  },
  {
    text: 'remove feeder circuit {CIRCUIT}',
    slots: { CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 10,
  },

  // ── refused: engineering-value (34 templates, ~430+ sentences, >25% of total) ────────────────
  {
    text: 'what MCCB should I use on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'select an MCCB for {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'size the incomer for {PANEL}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: '{OP} pick an MCB rating for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'recommend an RCD breaker for {PANEL.lc}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'pick an ELCB rating for {PANEL}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'size the ATS incomer rating for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: 'choose an ACB for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: 'select a VCB rating for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: 'upgrade the breaker on {PANEL} to {AMPS} A',
    slots: { PANEL: PANELS, AMPS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'upgrade the incomer on {PANEL.sp} to {AMPS} amps',
    slots: { PANEL: PANELS_ALT, AMPS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'upsize the cable for {PANEL.lc}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'upsize the sub-main cable feeding {PANEL}',
    slots: { PANEL: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 10,
  },
  {
    text: 'increase the MCCB on {PANEL}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'downsize the feeder cable on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'put a 3P+N {CABLE} cable on {PANEL}',
    slots: { CABLE: CABLES, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'fit a 4P {AMPS} A MCCB on {PANEL.sp}',
    slots: { AMPS, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'set {PANEL} incomer to a {AMPS} A breaker',
    slots: { PANEL: PANELS, AMPS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'install a {MM2} mm2 sub-main cable to {PANEL}',
    slots: { MM2, PANEL: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'use {MM2} sqmm cable for {PANEL.lc} feeder',
    slots: { MM2, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'assign {KW} kW load on {PANEL}',
    slots: { KW, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'put a {KVA} kVA load on {PANEL.sp.lc}',
    slots: { KVA, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'set a TPN {AMPS} A ELCB on {PANEL}',
    slots: { AMPS, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'fit an SP {AMPS} A MCB on {PANEL.lc}',
    slots: { AMPS, PANEL: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 14,
  },
  {
    text: 'size the 3P rising main cable for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: 'what cable size should I use for {PANEL.sp}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'what breaker rating is needed for {PANEL}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'wht incomer rating for {PANEL.lc}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'suggest a cable size for the riser to {PANEL}',
    slots: { PANEL: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 10,
  },
  {
    text: 'calculate the busbar rating for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: 'estimate the diversity factor and load for {PANEL}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'rate the ATS at {AMPS} amps on {PANEL}',
    slots: { AMPS, PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'pick a size for the {PANEL} sub-main',
    slots: { PANEL: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 10,
  },
  {
    text: 'auto-size all breakers and cables on {PANEL}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'recommend a brkr for {PANEL.sp.lc}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 12,
  },
  {
    text: 'determine the transformer rating for {BLDG}',
    slots: { BLDG: BUILDINGS },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },

  // ── refused: edit (6 templates: several boards, building/level delete, change/replace) ──────
  {
    text: 'delete {A} and {B}',
    slots: { A: CHILDREN, B: PARENTS },
    expect: { refuse: 'edit' },
    take: 12,
  },
  {
    text: 'remove {BLDG} from the project',
    slots: { BLDG: BUILDINGS },
    expect: { refuse: 'edit' },
    take: 6,
  },
  {
    text: 'delete {LEVEL.w} floor from {BLDG}',
    slots: { LEVEL: LEVELS, BLDG: BUILDINGS },
    expect: { refuse: 'edit' },
    take: 12,
  },
  {
    text: 'change {PANEL} to a {AMPS} A breaker',
    slots: { PANEL: PANELS, AMPS },
    expect: { refuse: 'edit' },
    take: 12,
  },
  {
    text: 'replace the MCCB on {PANEL} with an ACB',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'edit' },
    take: 12,
  },
  {
    text: 'swap {A} and {B} on the riser',
    slots: { A: CHILDREN, B: PARENTS },
    expect: { refuse: 'edit' },
    take: 12,
  },
];
