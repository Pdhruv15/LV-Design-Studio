import type { DesignTemplate } from './change-types';

const PANELS_A = ['DB-52', 'SMDB-61', 'EDB-73', 'MDB-56', 'MCC-84', 'ESMDB-68'] as const;
const PANELS_B = ['DB-58', 'DB-64', 'DB-71', 'DB-86', 'EDB-59', 'EDB-77'] as const;
const PARENTS = ['MDB-51', 'MDB-63', 'SMDB-54', 'SMDB-67', 'SMDB-79', 'ESMDB-62'] as const;
const NEW_BOARDS = ['DB-53', 'DB-65', 'DB-78', 'DB-85', 'EDB-66', 'EDB-81'] as const;
const CIRCUITS = ['DB-52-C1', 'DB-64-C4', 'SMDB-61-C2', 'EDB-73-C3', 'MCC-84-C5', 'ESMDB-68-C2'] as const;
const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BUILDINGS = ['Tower G', 'Tower H', 'Block 11', 'Villa 31', 'Wing East', 'Annex 2'] as const;
const PCTS = ['55', '65', '75', '85'] as const;
const COUNTS = ['2', '3', '4', '6'] as const;

/** Round 10 held-out test templates: loose site-engineer wording mapped to existing commands, questions and refusals. */
export const DESIGN_TEST_TEMPLATES: readonly DesignTemplate[] = [
  // --- question.get_panel (6 templates) ---
  {
    text: 'whats the fault lvl at {PANEL.sp}?',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'which incomer MCCB is fitted on {PANEL.lc}?',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'what is on {PANEL.sp} right now',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'chk {DEV} details on {PANEL.lc}',
    slots: {
      DEV: ['ELCB', 'RCD', 'ACB', 'VCB'],
      PANEL: PANELS_A,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'give me the {ITEM} specs for {PANEL}',
    slots: {
      ITEM: ['4P incomer', 'TPN busbar', 'ATS incomer', '3P+N feeder'],
      PANEL: PANELS_A,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'how heavy is the utilisation on {PANEL.sp}?',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },

  // --- question.list_panels (8 templates) ---
  {
    text: 'what feeds {PANEL.lc} upstream?',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'trace the supply upstream from {PANEL.sp}',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'which rising main or sub-main supplies {PANEL}?',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'what is {PANEL.sp} fed by?',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'any final DBs sitting on {LEVEL}?',
    slots: { LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: 'DB' } } },
    take: 5,
  },
  {
    text: 'pull up all sub-mains on {LEVEL.w} floor pls',
    slots: { LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}', boardType: 'SMDB' } } },
    take: 5,
  },
  {
    text: 'which boards are on {LEVEL.lc}?',
    slots: { LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}' } } },
    take: 5,
  },
  {
    text: 'any boards above {PCT}% utilisation?',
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

  // --- question.circuit_results (6 templates) ---
  {
    text: 'shw outgoing ways on {PANEL.sp} pls',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'pull up the {SCHED} on {PANEL.lc}',
    slots: {
      SCHED: ['cable schedule', 'ELCB schedule', 'RCD ways', 'MCB circuits'],
      PANEL: PANELS_A,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: '{OPEN} any feeders past the VD limit?',
    slots: { OPEN: ['pls check', 'tell me', 'quick chk', 'can u see', 'flag'] },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 5,
  },
  {
    text: 'which outgoing ways on {PANEL} exceed voltage drop limit?',
    slots: { PANEL: PANELS_A },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } },
      },
    },
    take: 5,
  },
  {
    text: 'feeders over {PCT}% loading across the risers',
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
  {
    text: 'chk {PANEL.sp} feeders above {PCT}% utilisation',
    slots: { PANEL: PANELS_B, PCT: PCTS },
    expect: {
      raw: {
        v: 1,
        type: 'question',
        question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '>', value: '{PCT:int}' } },
      },
    },
    take: 5,
  },

  // --- question.project_summary (3 templates) ---
  {
    text: '{OPEN} overall max demand for the site',
    slots: { OPEN: ['pls show', 'give me', 'whats the', 'pull up', 'chk'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 5,
  },
  {
    text: '{OPEN} total connected load on the rising mains',
    slots: { OPEN: ['can u show', 'fetch', 'need the', 'read out', 'let me see'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 5,
  },
  {
    text: '{OPEN} project load summary pls',
    slots: { OPEN: ['pull up the', 'shw the', 'grab the', 'bring up the', 'display the'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 5,
  },

  // --- question.run_checks (3 templates) ---
  {
    text: '{OPEN} which checks are failng right now?',
    slots: { OPEN: ['pls tell me', 'chk', 'can u see', 'flag', 'show me'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } } },
    take: 5,
  },
  {
    text: '{OPEN} failing checks on risers and sub-mains',
    slots: { OPEN: ['pull up', 'list all', 'shw', 'check for', 'grab'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } } },
    take: 5,
  },
  {
    text: '{OPEN} any design warnngs to review?',
    slots: { OPEN: ['pls check', 'got', 'are there', 'flag', 'show'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } } },
    take: 5,
  },

  // --- question.list_changes (3 templates) ---
  {
    text: '{OPEN} what changed since last issue?',
    slots: { OPEN: ['pls show', 'tell me', 'can u list', 'chk', 'quick look at'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 5,
  },
  {
    text: '{OPEN} what changd today?',
    slots: { OPEN: ['show', 'list', 'pls check', 'tell me', 'can u see'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes', since: 'today' } } },
    take: 5,
  },
  {
    text: '{OPEN} schedule changes over the past week',
    slots: { OPEN: ['pull up', 'shw all', 'list any', 'check', 'grab'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes', since: 'week' } } },
    take: 5,
  },

  // --- goto (6 templates) ---
  {
    text: 'take me to {PANEL.sp} pls',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 5,
  },
  {
    text: 'jump to the one-line for {PANEL.lc}',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 5,
  },
  {
    text: 'pull up {PANEL} load schedule',
    slots: { PANEL: PANELS_A },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 5,
  },
  {
    text: '{OPEN} the single line diagram pls',
    slots: { OPEN: ['jump to', 'take me to', 'pull up', 'open', 'shw'] },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'sld' } },
    take: 5,
  },
  {
    text: '{OPEN} BOQ now',
    slots: { OPEN: ['pull up the', 'jump to the', 'take me to the', 'open the', 'shw the'] },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 5,
  },
  {
    text: 'shw {PANEL.sp} on the floor plan',
    slots: { PANEL: PANELS_B },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'cad' } },
    take: 5,
  },

  // --- setup.addCircuits (3 templates) ---
  {
    text: 'add {COUNT} spare ways to {PANEL.sp}',
    slots: { COUNT: COUNTS, PANEL: PANELS_B },
    expect: {
      raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } },
    },
    take: 5,
  },
  {
    text: 'leave {COUNT} spares on {PANEL.lc} pls',
    slots: { COUNT: COUNTS, PANEL: PANELS_A },
    expect: {
      raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } },
    },
    take: 5,
  },
  {
    text: 'put {COUNT} more outgoing ways onto {PANEL}',
    slots: { COUNT: COUNTS, PANEL: PANELS_B },
    expect: {
      raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } },
    },
    take: 5,
  },

  // --- setup.addBoard (3 templates) ---
  {
    text: 'tap {NAME} off {UNDER.sp}',
    slots: { NAME: NEW_BOARDS, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 5,
  },
  {
    text: 'new final DB {NAME.lc} fed from {UNDER}',
    slots: { NAME: NEW_BOARDS, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 5,
  },
  {
    text: 'take {NAME} off the busbar of {UNDER.sp}',
    slots: { NAME: NEW_BOARDS, UNDER: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NAME}', under: '{UNDER}' } } },
    take: 5,
  },

  // --- setup.moveBoard (3 templates) ---
  {
    text: 're-feed {PANEL.sp} from {TO} instead',
    slots: { PANEL: PANELS_B, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 5,
  },
  {
    text: 'shift {PANEL.lc} to tap off {TO}',
    slots: { PANEL: PANELS_B, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 5,
  },
  {
    text: 'supply {PANEL} downstream of {TO.sp}',
    slots: { PANEL: PANELS_B, TO: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{TO}' } } },
    take: 5,
  },

  // --- setup.copyBoard (2 templates) ---
  {
    text: 'clone {FROM.sp} as {TO} pls',
    slots: { FROM: PANELS_B, TO: NEW_BOARDS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 5,
  },
  {
    text: 'dup {FROM.lc} to make {TO}',
    slots: { FROM: PANELS_B, TO: NEW_BOARDS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 5,
  },

  // --- setup.deleteCircuit (2 templates) ---
  {
    text: 'drop outgoing way {CIRCUIT.lc} pls',
    slots: { CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 5,
  },
  {
    text: 'remove spare way {CIRCUIT} from the schedule',
    slots: { CIRCUIT: CIRCUITS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteCircuit', circuit: '{CIRCUIT}' } } },
    take: 5,
  },

  // --- refused: engineering-value (18 templates, >25% of sentences) ---
  {
    text: 'wht MCCB rating should I use for {PANEL.sp}?',
    slots: { PANEL: PANELS_A },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'size the 4P incomer for {PANEL.lc} pls',
    slots: { PANEL: PANELS_A },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'upsize the sub-main cable feeding {PANEL}',
    slots: { PANEL: PANELS_B },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'put a 3P+N 4C x {SIZE} cable on {PANEL.sp}',
    slots: { SIZE: ['70', '95', '120', '185'], PANEL: PANELS_A },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'fit a {RATING}A MCCB on {PANEL}',
    slots: { RATING: ['63', '100', '160', '250'], PANEL: PANELS_B },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'recommend an ACB rating for {PANEL.lc} incomer',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'pck a TPN breaker for {PANEL.sp} riser',
    slots: { PANEL: PANELS_A },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'set the ELCB and breaker rating on {PANEL} to {RATING} A',
    slots: { PANEL: PANELS_B, RATING: ['40', '63', '100', '125'] },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'upgrade the incomer on {PANEL.lc} to {RATING} amps',
    slots: { PANEL: PANELS_A, RATING: ['160', '250', '400', '630'] },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'assign {LOAD} kVA load to {PANEL.sp}',
    slots: { LOAD: ['80', '125', '200', '315'], PANEL: PANELS_A },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'estimate the {DEV} cable size for {PANEL}',
    slots: { DEV: ['ATS', 'VCB', 'rising main', 'sub-main'], PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'choose a {POLES} MCB rating for {CIRCUIT}',
    slots: { POLES: ['SP', '3P', '3P+N', '4P'], CIRCUIT: CIRCUITS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'suggest an RCD protective device rating for {PANEL.lc}',
    slots: { PANEL: PANELS_B },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'auto-size the rising main busbar for {PANEL}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'rate the ATS incomer at {PANEL.sp} for {LOAD} kW',
    slots: { PANEL: PANELS_A, LOAD: ['60', '90', '150', '220'] },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'sz the {SIZE} sqmm feeder cble on {PANEL.lc}',
    slots: { SIZE: ['35', '50', '95', '150'], PANEL: PANELS_B },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'calculate the fault withstand rating for {PANEL.sp} VCB',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'upsze the feeder breaker on {PANEL} pls',
    slots: { PANEL: PANELS_B },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },

  // --- refused: edit (3 templates) ---
  {
    text: 'delete {FROM} and {TO} from the job',
    slots: { FROM: PANELS_B, TO: NEW_BOARDS },
    expect: { refuse: 'edit' },
    take: 5,
  },
  {
    text: 'remove {BLDG} and all its boards',
    slots: { BLDG: BUILDINGS },
    expect: { refuse: 'edit' },
    take: 5,
  },
  {
    text: 'delete {LEVEL} in {BLDG}',
    slots: { LEVEL: LEVELS, BLDG: BUILDINGS },
    expect: { refuse: 'edit' },
    take: 5,
  },
];
