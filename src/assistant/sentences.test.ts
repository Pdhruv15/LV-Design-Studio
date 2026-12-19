import { describe, expect, it } from 'vitest';
import { readCommand, type Reading } from './reader';

const MSG_ENG =
  "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.";
const MSG_EDIT =
  "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.";
const MSG_HELP =
  'I can set up boards, levels, project details and the job folder, or find boards, schedules and results. Try: 1 MDB feeding 3 SMDBs.';

const CASES: [string, Reading][] = [
  // --- Setup: Boards ---
  [
    '1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'MDB', count: 1, basis: 'total' },
          { type: 'SMDB', count: 3, basis: 'total', under: 'MDB' },
          { type: 'DB', count: 1, basis: 'total', under: 'SMDB-02' },
        ],
      },
    },
  ],
  [
    'One SMDB and 2 DBs per floor, ground to roof',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'SMDB', count: 1, basis: 'floor', floors: { from: 'GF', to: 'RF' } },
          { type: 'DB', count: 2, basis: 'floor', under: 'SMDB', floors: { from: 'GF', to: 'RF' } },
        ],
      },
    },
  ],
  [
    'each SMDB feeds 4 DBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 4, basis: 'parent', under: 'SMDB' }],
      },
    },
  ],
  [
    '4 DBs per SMDB',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 4, basis: 'parent', under: 'SMDB' }],
      },
    },
  ],
  [
    'each SMDB has 2 DBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 2, basis: 'parent', under: 'SMDB' }],
      },
    },
  ],
  [
    '3 SMDBs each feeding 2 DBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'SMDB', count: 3, basis: 'total' },
          { type: 'DB', count: 2, basis: 'parent', under: 'SMDB' },
        ],
      },
    },
  ],
  [
    '3 SMDBs each with 2 DBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'SMDB', count: 3, basis: 'total' },
          { type: 'DB', count: 2, basis: 'parent', under: 'SMDB' },
        ],
      },
    },
  ],
  [
    'three SMDBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'SMDB', count: 3, basis: 'total' }],
      },
    },
  ],
  [
    '1 main distribution board feeding 2 sub-main boards',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'MDB', count: 1, basis: 'total' },
          { type: 'SMDB', count: 2, basis: 'total', under: 'MDB' },
        ],
      },
    },
  ],
  [
    '1 emergency MDB feeding 2 emergency SMDBs',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'EMDB', count: 1, basis: 'total' },
          { type: 'ESMDB', count: 2, basis: 'total', under: 'EMDB' },
        ],
      },
    },
  ],
  [
    '2 TPN DBs under SMDB-01',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 2, basis: 'total', under: 'SMDB-01' }],
      },
    },
  ],
  [
    '3 SPN DBs under smdb2',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 3, basis: 'total', under: 'SMDB-02' }],
      },
    },
  ],
  [
    '1 motor control centre and 1 emergency MCC',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'MCC', count: 1, basis: 'total' },
          { type: 'EMCC', count: 1, basis: 'total' },
        ],
      },
    },
  ],
  [
    '2 motor control centers under MDB-01',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'MCC', count: 2, basis: 'total', under: 'MDB-01' }],
      },
    },
  ],
  [
    '2 emergency DBs per floor on 1F, 2F and 3F',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'EDB', count: 2, basis: 'floor', floors: { list: ['1F', '2F', '3F'] } },
        ],
      },
    },
  ],
  [
    'add 1 main board and 4 final boards',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [
          { type: 'MDB', count: 1, basis: 'total' },
          { type: 'DB', count: 4, basis: 'total', under: 'MDB' },
        ],
      },
    },
  ],
  [
    '1 MDB, 2 SMDBs and 4 DBs',
    { v: 1, type: 'unclear', ask: 'Which board feeds the DBs?' },
  ],
  [
    '20 DBs under SMDB-01',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'boards',
        groups: [{ type: 'DB', count: 20, basis: 'total', under: 'SMDB-01' }],
      },
    },
  ],
  [
    '51 DBs',
    {
      v: 1,
      type: 'refused',
      reason: 'too-many',
      message: 'Too many boards (limit is 50). Split this into smaller steps.',
    },
  ],

  // --- Setup: Project details ---
  [
    'New project Villa G+1, project no. P2611, plot 123-4567, owner Mr Ahmed',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'projectDetails',
        name: 'Villa G+1',
        number: 'P2611',
        plot: '123-4567',
        owner: 'Mr Ahmed',
      },
    },
  ],
  [
    'Project Marina Tower, #MT-09, client Al Noor Dev, consultant Apex Eng, contractor BuildCo.',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'projectDetails',
        name: 'Marina Tower',
        number: 'MT-09',
        owner: 'Al Noor Dev',
        consultant: 'Apex Eng',
        contractor: 'BuildCo',
      },
    },
  ],
  [
    'project number PRJ-100, plot 44-B',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'projectDetails',
        number: 'PRJ-100',
        plot: '44-B',
      },
    },
  ],
  [
    'New project Clinic Annex',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'projectDetails',
        name: 'Clinic Annex',
      },
    },
  ],

  // --- Setup: Building & levels ---
  [
    'Building A with basement, ground, first and roof',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Building A',
        levels: ['B1', 'GF', '1F', 'RF'],
      },
    },
  ],
  [
    'Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Tower 1',
        levels: ['B2', 'B1', 'LG', 'GF', 'M', '1F', '2F', 'RF', 'URF'],
      },
    },
  ],
  [
    'Block B levels: third, second, first, ground',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Block B',
        levels: ['GF', '1F', '2F', '3F'],
      },
    },
  ],
  [
    'Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Building C',
        levels: ['B3', 'M', '1F', '4F', '5F', 'URF'],
      },
    },
  ],
  [
    'Tower North with ground, 10th, 40F and roof',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Tower North',
        levels: ['GF', '10F', '40F', 'RF'],
      },
    },
  ],

  // --- Setup: Job folder ---
  [
    'make the job folder from the Villa template',
    {
      v: 1,
      type: 'setup',
      command: { kind: 'jobFolder', template: 'Villa' },
    },
  ],
  [
    'create job folder using Commercial High-Rise template',
    {
      v: 1,
      type: 'setup',
      command: { kind: 'jobFolder', template: 'Commercial High-Rise' },
    },
  ],
  [
    'job folder from Standard',
    {
      v: 1,
      type: 'setup',
      command: { kind: 'jobFolder', template: 'Standard' },
    },
  ],

  // --- Go-to ---
  [
    'show DB-03',
    { v: 1, type: 'goto', panel: 'DB-03', words: [] },
  ],
  [
    'open db 03',
    { v: 1, type: 'goto', panel: 'DB-03', words: [] },
  ],
  [
    'go to smdb2',
    { v: 1, type: 'goto', panel: 'SMDB-02', words: [] },
  ],
  [
    'open DB-03 load schedule',
    { v: 1, type: 'goto', panel: 'DB-03', view: 'schedule', words: [] },
  ],
  [
    'go to single line diagram',
    { v: 1, type: 'goto', view: 'sld', words: [] },
  ],
  [
    'show SLD',
    { v: 1, type: 'goto', view: 'sld', words: [] },
  ],
  [
    'take me to the CAD drawing',
    { v: 1, type: 'goto', view: 'cad', words: [] },
  ],
  [
    'open floor plan',
    { v: 1, type: 'goto', view: 'cad', words: [] },
  ],
  [
    'jump to bill of quantities',
    { v: 1, type: 'goto', view: 'boq', words: [] },
  ],
  [
    'open BOQ',
    { v: 1, type: 'goto', view: 'boq', words: [] },
  ],
  [
    'open documents',
    { v: 1, type: 'goto', view: 'documents', words: [] },
  ],
  [
    'go to project settings',
    { v: 1, type: 'goto', view: 'settings', words: [] },
  ],
  [
    'open kitchen lighting schedule',
    { v: 1, type: 'goto', view: 'schedule', words: ['kitchen', 'lighting'] },
  ],
  [
    'DB-03 load schedule',
    { v: 1, type: 'goto', panel: 'DB-03', view: 'schedule', words: [] },
  ],
  [
    'SMDB-01 sld',
    { v: 1, type: 'goto', panel: 'SMDB-01', view: 'sld', words: [] },
  ],

  // --- Questions ---
  [
    'what feeds DB-03?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'DB-03' } },
  ],
  [
    'which board feeds smdb2?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'SMDB-02' } },
  ],
  [
    'boards on the first floor',
    { v: 1, type: 'question', question: { tool: 'list_panels', level: '1F' } },
  ],
  [
    'which DBs are on the roof?',
    { v: 1, type: 'question', question: { tool: 'list_panels', level: 'RF', boardType: 'DB' } },
  ],
  [
    'list panels on GF',
    { v: 1, type: 'question', question: { tool: 'list_panels', level: 'GF' } },
  ],
  [
    'list boards',
    { v: 1, type: 'question', question: { tool: 'list_panels' } },
  ],
  [
    'how many boards are there?',
    { v: 1, type: 'question', question: { tool: 'list_panels' } },
  ],
  [
    'details of DB-03',
    { v: 1, type: 'question', question: { tool: 'get_panel', panel: 'DB-03' } },
  ],
  [
    'tell me about db 03',
    { v: 1, type: 'question', question: { tool: 'get_panel', panel: 'DB-03' } },
  ],
  [
    'cables over 4% voltage drop',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        filter: { field: 'vdPct', op: '>', value: 4 },
      },
    },
  ],
  [
    'cables over the vd limit',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        filter: { field: 'vdPct', op: '>', overLimit: true },
      },
    },
  ],
  [
    'boards over 80% loaded',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'list_panels',
        filter: { field: 'loadingPct', op: '>', value: 80 },
      },
    },
  ],
  [
    'circuits above 100 A',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        filter: { field: 'currentA', op: '>', value: 100 },
      },
    },
  ],
  [
    'which circuits have fault level above 15 kA?',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        filter: { field: 'faultKa', op: '>', value: 15 },
      },
    },
  ],
  [
    'circuits under 16 A in DB-03',
    {
      v: 1,
      type: 'question',
      question: {
        tool: 'circuit_results',
        panel: 'DB-03',
        filter: { field: 'currentA', op: '<', value: 16 },
      },
    },
  ],
  [
    'list circuits in DB-03',
    {
      v: 1,
      type: 'question',
      question: { tool: 'circuit_results', panel: 'DB-03' },
    },
  ],
  [
    'what is failing?',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } },
  ],
  [
    'is anything failing',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } },
  ],
  [
    'any failures?',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } },
  ],
  [
    'are there failures',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: true } },
  ],
  [
    'run checks',
    { v: 1, type: 'question', question: { tool: 'run_checks' } },
  ],
  [
    'total connected load',
    { v: 1, type: 'question', question: { tool: 'project_summary' } },
  ],
  [
    'maximum demand',
    { v: 1, type: 'question', question: { tool: 'project_summary' } },
  ],
  [
    'project summary',
    { v: 1, type: 'question', question: { tool: 'project_summary' } },
  ],
  [
    'what changed today?',
    { v: 1, type: 'question', question: { tool: 'list_changes', since: 'today' } },
  ],
  [
    'what changed yesterday?',
    { v: 1, type: 'question', question: { tool: 'list_changes', since: 'yesterday' } },
  ],
  [
    'show changes this week',
    { v: 1, type: 'question', question: { tool: 'list_changes', since: 'week' } },
  ],
  [
    'what feeds DB-GF1?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'DB-GF1' } },
  ],
  [
    'what feeds SMDB-FF?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'SMDB-FF' } },
  ],
  [
    'what feeds MDB-1?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'MDB-1' } },
  ],
  [
    'what feeds MCC-1?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'MCC-1' } },
  ],
  [
    'what feeds DB-L1-02?',
    { v: 1, type: 'question', question: { tool: 'list_panels', feeds: 'DB-L1-02' } },
  ],
  [
    'show circuits of SMDB-GF',
    { v: 1, type: 'question', question: { tool: 'get_panel', panel: 'SMDB-GF' } },
  ],
  [
    'circuits on DB-GF1',
    { v: 1, type: 'question', question: { tool: 'get_panel', panel: 'DB-GF1' } },
  ],
  [
    'circuits in SMDB-FF',
    { v: 1, type: 'question', question: { tool: 'get_panel', panel: 'SMDB-FF' } },
  ],
  [
    'show SMDB-02',
    { v: 1, type: 'goto', panel: 'SMDB-02', words: [] },
  ],
  [
    'anything to check',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } },
  ],
  [
    'what needs checking',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } },
  ],
  [
    'any warnings',
    { v: 1, type: 'question', question: { tool: 'run_checks', failing: false } },
  ],

  // --- Refused: Engineering values ---
  [
    '1600A MDB',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],
  [
    'set MDB to 1600 A',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],
  [
    '4C 95 cable to SMDB-01',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],
  [
    '95 mm² feeder',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],
  [
    'add 63A RCBO',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],
  [
    'load of 25 kW on DB-01',
    { v: 1, type: 'refused', reason: 'engineering-value', message: MSG_ENG },
  ],

  // --- Setup: Rename ---
  [
    'rename DB-01 to DB-L1',
    {
      v: 1,
      type: 'setup',
      command: { kind: 'rename', mode: 'one', from: 'DB-01', to: 'DB-L1' },
    },
  ],

  // --- Refused: Edits ---
  [
    'delete SMDB-02 and SMDB-03',
    { v: 1, type: 'refused', reason: 'edit', message: MSG_EDIT },
  ],
  [
    'remove DB-04 and DB-05',
    { v: 1, type: 'refused', reason: 'edit', message: MSG_EDIT },
  ],
  [
    'move DB-02 to second floor',
    { v: 1, type: 'refused', reason: 'edit', message: MSG_EDIT },
  ],

  // --- Unclear ---
  [
    '',
    { v: 1, type: 'unclear', ask: MSG_HELP },
  ],
  [
    'something completely unrelated',
    { v: 1, type: 'unclear', ask: MSG_HELP },
  ],

  // --- Setup: Building ranges & job folder phrasings ---
  [
    'Building A with basement, ground, 1st to 3rd floor and roof',
    {
      v: 1,
      type: 'setup',
      command: {
        kind: 'building',
        name: 'Building A',
        levels: ['B1', 'GF', '1F', '2F', '3F', 'RF'],
      },
    },
  ],
  [
    'use the villa job folder',
    { v: 1, type: 'setup', command: { kind: 'jobFolder', template: 'villa' } },
  ],
  [
    'use the contractor folder template',
    { v: 1, type: 'setup', command: { kind: 'jobFolder', template: 'contractor' } },
  ],
  [
    'job folder: villa',
    { v: 1, type: 'setup', command: { kind: 'jobFolder', template: 'villa' } },
  ],
  [
    'villa job folder',
    { v: 1, type: 'setup', command: { kind: 'jobFolder', template: 'villa' } },
  ],
  [
    'set up the job folder as consultant',
    { v: 1, type: 'setup', command: { kind: 'jobFolder', template: 'consultant' } },
  ],
];

describe('sentences regression table', () => {
  it('has at least 60 regression cases', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(60);
  });

  it.each(CASES)('%s', (input, expected) => {
    const actual = readCommand(input);
    expect(actual).toEqual(expected);
    expect(actual.v).toBe(1);
    expect(JSON.parse(JSON.stringify(actual))).toEqual(actual);
  });
});
