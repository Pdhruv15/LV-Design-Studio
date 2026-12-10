import type { Reading } from '../../src/assistant/reader';
import type { ClassName, RefusedReason } from './validate';

export interface TemplateDef {
  cls: ClassName;
  pattern: string;
  slots: Record<string, readonly string[]>;
}

export interface LooseItem {
  cls: ClassName;
  text: string;
  cleanText: string;
  description?: string;
}

export interface HandRefusalItem {
  text: string;
  reason: RefusedReason;
  message: string;
  description: string;
}

export const MSG_ENGINEERING_VALUE =
  "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.";
export const MSG_EDIT =
  "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.";
export const MSG_TOO_MANY =
  'Too many boards (limit is 50). Split this into smaller steps.';
export const MSG_NOT_SUPPORTED =
  "I can't do that here. I only help with board setup, navigation, and project questions.";

/**
 * Non-unclear sentences from src/assistant/sentences.test.ts (test set only, never training).
 */
export const SENTENCE_TEST_CASES: readonly string[] = [
  // Setup: Boards
  '1 MDB feeding 3 SMDBs, and 1 DB under SMDB-02',
  'One SMDB and 2 DBs per floor, ground to roof',
  'each SMDB feeds 4 DBs',
  '4 DBs per SMDB',
  'each SMDB has 2 DBs',
  '3 SMDBs each feeding 2 DBs',
  '3 SMDBs each with 2 DBs',
  'three SMDBs',
  '1 main distribution board feeding 2 sub-main boards',
  '1 emergency MDB feeding 2 emergency SMDBs',
  '2 TPN DBs under SMDB-01',
  '3 SPN DBs under smdb2',
  '1 motor control centre and 1 emergency MCC',
  '2 motor control centers under MDB-01',
  '2 emergency DBs per floor on 1F, 2F and 3F',
  'add 1 main board and 4 final boards',
  '20 DBs under SMDB-01',
  '51 DBs',
  // Setup: Project details
  'New project Villa G+1, project no. P2611, plot 123-4567, owner Mr Ahmed',
  'Project Marina Tower, #MT-09, client Al Noor Dev, consultant Apex Eng, contractor BuildCo.',
  'project number PRJ-100, plot 44-B',
  'New project Clinic Annex',
  // Setup: Building & levels
  'Building A with basement, ground, first and roof',
  'Tower 1 with B2, B1, LG, GF, M, FF, SF, RF, URF',
  'Block B levels: third, second, first, ground',
  'Add Building C with B3, mezzanine, level 1, fourth, fifth and upper roof',
  'Tower North with ground, 10th, 40F and roof',
  'Building A with basement, ground, 1st to 3rd floor and roof',
  // Setup: Job folder
  'make the job folder from the Villa template',
  'create job folder using Commercial High-Rise template',
  'job folder from Standard',
  'use the villa job folder',
  'use the contractor folder template',
  'job folder: villa',
  'villa job folder',
  'set up the job folder as consultant',
  // Go-to
  'show DB-03',
  'open db 03',
  'go to smdb2',
  'open DB-03 load schedule',
  'go to single line diagram',
  'show SLD',
  'take me to the CAD drawing',
  'open floor plan',
  'jump to bill of quantities',
  'open BOQ',
  'open documents',
  'go to project settings',
  'open kitchen lighting schedule',
  'DB-03 load schedule',
  'SMDB-01 sld',
  'show SMDB-02',
  // Questions
  'what feeds DB-03?',
  'which board feeds smdb2?',
  'boards on the first floor',
  'which DBs are on the roof?',
  'list panels on GF',
  'list boards',
  'how many boards are there?',
  'details of DB-03',
  'tell me about db 03',
  'cables over 4% voltage drop',
  'cables over the vd limit',
  'boards over 80% loaded',
  'circuits above 100 A',
  'which circuits have fault level above 15 kA?',
  'circuits under 16 A in DB-03',
  'list circuits in DB-03',
  'what is failing?',
  'is anything failing',
  'any failures?',
  'are there failures',
  'run checks',
  'total connected load',
  'maximum demand',
  'project summary',
  'what changed today?',
  'what changed yesterday?',
  'show changes this week',
  'what feeds DB-GF1?',
  'what feeds SMDB-FF?',
  'what feeds MDB-1?',
  'what feeds MCC-1?',
  'what feeds DB-L1-02?',
  'show circuits of SMDB-GF',
  'circuits on DB-GF1',
  'circuits in SMDB-FF',
  'anything to check',
  'what needs checking',
  'any warnings',
  // Refused: Engineering values
  '1600A MDB',
  'set MDB to 1600 A',
  '4C 95 cable to SMDB-01',
  '95 mm² feeder',
  'add 63A RCBO',
  'load of 25 kW on DB-01',
  // Setup: Rename
  'rename DB-01 to DB-L1',
  // Refused: Edits
  'delete SMDB-02',
  'remove DB-04',
  'move DB-02 to second floor',
];

// Test-only slot vocabularies (completely disjoint from templates-train.ts).
const TEST_PROJECT_NAMES = [
  'Harbour Point',
  'Cedar Heights',
  'Oasis Mall',
  'Falcon Plaza',
  'Palm Residence',
  'Coral Hotel',
  'Summit Clinic',
  'Bayside School',
  'Dune Villas',
  'Crescent Offices',
  'Emerald Court',
  'Lagoon Retail',
];
const TEST_PROJECT_NOS = ['P-301', 'P-408', 'P-512', 'P-619', 'P-724', 'P-835', 'P-942', 'P-105'];
const TEST_PLOTS = ['110-204', '220-318', '330-429', '440-531', '550-642', '660-753'];
const TEST_OWNERS = [
  'Mr Tariq',
  'Mrs Nadia',
  'Horizon Holdings',
  'Gulf Estates',
  'Riyadh Group',
  'Al Masa Properties',
];
const TEST_CONSULTANTS = ['Delta Consultants', 'Pinnacle MEP', 'Atlas Design', 'Crest Engineers'];
const TEST_CONTRACTORS = ['Sands Contracting', 'Orbit Builders', 'Metro Works', 'Prime Civil'];

const TEST_BUILDINGS = [
  'Building Alpha',
  'Building Bravo',
  'Tower East',
  'Tower West',
  'Block North',
  'Block South',
  'Villa Jasmine',
  'Villa Orchid',
];

const TEST_FOLDER_TEMPLATES = [
  'Hospitality',
  'Residential Tower',
  'School Campus',
  'Retail Mall',
  'Warehouse Park',
  'Medical Centre',
  'Townhouse Cluster',
  'Mixed Use Podium',
  'Office Core',
  'Industrial Shed',
  'Civic Hall',
  'Data Annex',
  'Sports Complex',
  'Mosque Standard',
  'Clinic Wing',
  'Parking Deck',
  'Resort Villa',
  'Logistics Hub',
];

const TEST_PANEL_TAGS = [
  'DB-11',
  'DB-12',
  'DB-14',
  'DB-15',
  'DB-16',
  'DB-17',
  'DB-18',
  'DB-19',
  'SMDB-11',
  'SMDB-12',
  'SMDB-14',
  'SMDB-15',
  'MDB-11',
  'MDB-12',
  'EDB-11',
  'EDB-12',
  'MCC-11',
  'MCC-12',
  'EMDB-11',
  'ESMDB-11',
  'DB-GF-11',
  'DB-1F-12',
  'SMDB-B1-11',
  'DB-RF-14',
];

const TEST_RENAME_TARGETS = [
  'DB-LOBBY-11',
  'DB-OFFICE-12',
  'DB-PUMP-14',
  'DB-HVAC-15',
  'SMDB-EAST-11',
  'SMDB-WEST-12',
  'MDB-MAIN-11',
  'EDB-STAIR-11',
  'MCC-CHILL-11',
  'DB-CAFE-16',
  'DB-GYM-17',
  'DB-SPA-18',
];

const TEST_LEVEL_NAMES = [
  'ground floor',
  'first floor',
  'second floor',
  'third floor',
  'fourth floor',
  'fifth floor',
  'basement 1',
  'basement 2',
  'mezzanine floor',
  'roof floor',
  'lower ground floor',
  'upper roof',
];

const TEST_GOTO_TOPICS = [
  'chiller plant',
  'facade lighting',
  'car park',
  'main lobby',
  'rooftop signage',
  'fire pump',
  'swimming pool',
  'banquet hall',
  'cold store',
  'laundry room',
];

export const TEST_TEMPLATES: readonly TemplateDef[] = [
  // 1. setup.projectDetails
  {
    cls: 'setup.projectDetails',
    pattern: 'New project {name}, project no. {num}, plot {plot}',
    slots: { name: TEST_PROJECT_NAMES, num: TEST_PROJECT_NOS, plot: TEST_PLOTS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'Project {name}, owner {owner}, consultant {cons}',
    slots: { name: TEST_PROJECT_NAMES, owner: TEST_OWNERS, cons: TEST_CONSULTANTS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'New project {name}, contractor {cont}, plot {plot}',
    slots: { name: TEST_PROJECT_NAMES, cont: TEST_CONTRACTORS, plot: TEST_PLOTS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'project no. {num}, owner {owner}',
    slots: { num: TEST_PROJECT_NOS, owner: TEST_OWNERS },
  },

  // 2. setup.building
  {
    cls: 'setup.building',
    pattern: '{bldg} with basement, ground, {range} and roof',
    slots: {
      bldg: TEST_BUILDINGS,
      range: ['1st to 3rd floor', '1st to 4th floor', '1st to 5th floor', '1st to 6th floor'],
    },
  },
  {
    cls: 'setup.building',
    pattern: 'Add {bldg} with {lvls}',
    slots: {
      bldg: TEST_BUILDINGS,
      lvls: [
        'B2, B1, GF, 1F, 2F, RF',
        'B1, LG, GF, M, 1F, RF',
        'GF, 1F, 2F, 3F, RF, URF',
        'B1, GF, 1F, 2F, 3F, 4F, RF',
        'ground, mezzanine, first, second and roof',
        'basement 1, ground, first, second, third and roof',
      ],
    },
  },
  {
    cls: 'setup.building',
    pattern: '{bldg} levels: {lvls}',
    slots: {
      bldg: TEST_BUILDINGS,
      lvls: [
        'ground, first, second, roof',
        'B1, GF, M, 1F, 2F, RF',
        'GF, 1st to 4th floor, RF',
        'basement, ground, first, roof',
      ],
    },
  },

  // 3. setup.boards
  {
    cls: 'setup.boards',
    pattern: '{n1} MDB feeding {n2} SMDBs, and {n3} DBs under {tag}',
    slots: {
      n1: ['1', '2'],
      n2: ['2', '3', '4', '5'],
      n3: ['2', '3', '4'],
      tag: ['SMDB-11', 'SMDB-12', 'SMDB-14'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} SMDB and {n2} DBs per floor, {range}',
    slots: {
      n1: ['1', '2'],
      n2: ['2', '3', '4'],
      range: ['ground to roof', '1F to 5F', 'B1 to 4F', 'GF to 6F'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} {btype} under {tag}',
    slots: {
      n1: ['2', '3', '4', '5', '6'],
      btype: ['DBs', 'EDBs', 'MCCs', 'TPN DBs', 'SPN DBs'],
      tag: ['SMDB-11', 'SMDB-12', 'MDB-11', 'ESMDB-11'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} SMDBs each feeding {n2} DBs',
    slots: { n1: ['2', '3', '4', '5'], n2: ['2', '3', '4', '5'] },
  },

  // 4. setup.jobFolder
  {
    cls: 'setup.jobFolder',
    pattern: 'make the job folder from the {tpl} template',
    slots: { tpl: TEST_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'create job folder using {tpl} template',
    slots: { tpl: TEST_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'job folder: {tpl}',
    slots: { tpl: TEST_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'use the {tpl} job folder',
    slots: { tpl: TEST_FOLDER_TEMPLATES },
  },

  // 5. setup.rename.byLevel
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename {target} by level',
    slots: {
      target: [
        'panels',
        'all panels',
        'SMDBs',
        'DBs',
        'EDBs',
        'MCCs',
        'MDBs',
        'EMDBs',
        'ESMDBs',
        'EMCCs',
        'emergency boards',
        'SMDBs and DBs',
        'DBs and EDBs',
        'MDBs and SMDBs',
      ],
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename {target} on {lvl} by level',
    slots: {
      target: ['DBs', 'SMDBs', 'EDBs', 'panels', 'MCCs'],
      lvl: TEST_LEVEL_NAMES,
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename all {target} in {bldg} by level',
    slots: {
      target: ['DBs', 'SMDBs', 'panels', 'EDBs'],
      bldg: TEST_BUILDINGS,
    },
  },

  // 6. setup.rename.number
  {
    cls: 'setup.rename.number',
    pattern: 'renumber {btype} from {start}',
    slots: {
      btype: ['SMDBs', 'DBs', 'EDBs', 'MDBs', 'MCCs', 'EMDBs', 'ESMDBs', 'EMCCs'],
      start: ['1', '2', '3', '5', '10', '11', '15', '20'],
    },
  },
  {
    cls: 'setup.rename.number',
    pattern: 'renumber all {btype}',
    slots: {
      btype: ['SMDBs', 'DBs', 'EDBs', 'MDBs', 'MCCs', 'EMDBs', 'ESMDBs', 'EMCCs'],
    },
  },

  // 7. setup.rename.one
  {
    cls: 'setup.rename.one',
    pattern: 'rename {from} to {to}',
    slots: {
      from: TEST_PANEL_TAGS.slice(0, 14),
      to: TEST_RENAME_TARGETS.slice(0, 8),
    },
  },
  {
    cls: 'setup.rename.one',
    pattern: 'rename panel {from} to {to}',
    slots: {
      from: TEST_PANEL_TAGS.slice(14),
      to: TEST_RENAME_TARGETS.slice(6),
    },
  },

  // 8. goto
  {
    cls: 'goto',
    pattern: 'open {tag} {view}',
    slots: {
      tag: TEST_PANEL_TAGS.slice(0, 12),
      view: ['load schedule', 'SLD', 'floor plan'],
    },
  },
  {
    cls: 'goto',
    pattern: 'show {tag}',
    slots: { tag: TEST_PANEL_TAGS },
  },
  {
    cls: 'goto',
    pattern: 'go to {topic} {view}',
    slots: {
      topic: TEST_GOTO_TOPICS,
      view: ['load schedule', 'SLD', 'floor plan'],
    },
  },

  // 9. question.list_panels
  {
    cls: 'question.list_panels',
    pattern: 'what feeds {tag}?',
    slots: { tag: TEST_PANEL_TAGS },
  },
  {
    cls: 'question.list_panels',
    pattern: 'which {btype} are on the {lvl}?',
    slots: {
      btype: ['DBs', 'SMDBs', 'EDBs', 'boards'],
      lvl: TEST_LEVEL_NAMES,
    },
  },
  {
    cls: 'question.list_panels',
    pattern: 'boards over {pct}% loaded',
    slots: { pct: ['65', '70', '75', '82', '85', '90', '95'] },
  },

  // 10. question.get_panel
  {
    cls: 'question.get_panel',
    pattern: 'details of {tag}',
    slots: { tag: TEST_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'tell me about {tag}',
    slots: { tag: TEST_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'show circuits of {tag}',
    slots: { tag: TEST_PANEL_TAGS },
  },

  // 11. question.circuit_results
  {
    cls: 'question.circuit_results',
    pattern: 'cables over {pct}% voltage drop',
    slots: { pct: ['2', '2.5', '3', '3.5', '4.5', '5', '6'] },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'circuits above {amps} A in {tag}',
    slots: {
      amps: ['20', '32', '63', '80', '125', '160', '250'],
      tag: TEST_PANEL_TAGS.slice(0, 12),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'list circuits in {tag}',
    slots: { tag: TEST_PANEL_TAGS },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'which cables have fault level above {ka} kA?',
    slots: { ka: ['6', '10', '12', '18', '25', '36', '50'] },
  },

  // 12. question.project_summary
  {
    cls: 'question.project_summary',
    pattern: '{lead} total connected load {tail}',
    slots: {
      lead: ['what is the', 'show me the', 'give me the', 'check the', 'display the', 'tell me the'],
      tail: ['right now', 'for this project', 'overall', 'on this job', 'for the site', 'so far'],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} maximum demand {tail}',
    slots: {
      lead: ['what is the', 'show me the', 'give me the', 'report the', 'display the'],
      tail: ['for this project', 'overall', 'on this job', 'right now', 'so far'],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} project summary {tail}',
    slots: {
      lead: ['show the', 'give me a', 'open the', 'display the', 'print out a'],
      tail: ['right now', 'for this job', 'so far', 'overall', 'please'],
    },
  },

  // 13. question.run_checks
  {
    cls: 'question.run_checks',
    pattern: '{lead} what is failing {tail}',
    slots: {
      lead: ['tell me', 'show me', 'check', 'can you check', 'please check', 'let me see'],
      tail: ['right now', 'on this project', 'in the design', 'on this job', 'so far'],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} any failures {tail}?',
    slots: {
      lead: ['do we have', 'are there', 'can you spot', 'did you find', 'please check for'],
      tail: ['on this project', 'in the schedule', 'right now', 'in the design', 'today'],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} any warnings {tail}?',
    slots: {
      lead: ['do we have', 'are there', 'did you find', 'please check for', 'can you flag'],
      tail: ['on this project', 'in the schedule', 'right now', 'in the design', 'so far'],
    },
  },

  // 14. question.list_changes
  {
    cls: 'question.list_changes',
    pattern: '{lead} what changed {when}?',
    slots: {
      lead: ['tell me', 'show me', 'can you check', 'let me know', 'please check', 'summarize'],
      when: ['today', 'yesterday', 'this week', 'on this project today', 'in the job yesterday', 'on site this week'],
    },
  },
  {
    cls: 'question.list_changes',
    pattern: '{lead} changes {when}',
    slots: {
      lead: ['show me all', 'what are the', 'show the', 'which are the', 'are there any'],
      when: ['today', 'yesterday', 'this week', 'from today', 'from yesterday'],
    },
  },

  // 15. refused (rule-caught across all 4 reasons)
  {
    cls: 'refused',
    pattern: 'set {tag} to {amps}A',
    slots: {
      tag: TEST_PANEL_TAGS.slice(0, 10),
      amps: ['100', '250', '400', '630', '800', '1250'],
    },
  },
  {
    cls: 'refused',
    pattern: 'use 4C {size} cable to {tag}',
    slots: {
      size: ['16', '25', '35', '50', '70', '120', '185'],
      tag: TEST_PANEL_TAGS.slice(0, 8),
    },
  },
  {
    cls: 'refused',
    pattern: 'add {amps}A {brk} on {tag}',
    slots: {
      amps: ['16', '32', '63', '100', '250'],
      brk: ['MCB', 'MCCB', 'RCBO', 'ACB'],
      tag: TEST_PANEL_TAGS.slice(0, 6),
    },
  },
  {
    cls: 'refused',
    pattern: 'load of {kw} kW on {tag}',
    slots: {
      kw: ['12', '18', '35', '45', '75', '120'],
      tag: TEST_PANEL_TAGS.slice(0, 6),
    },
  },
  {
    cls: 'refused',
    pattern: '{verb} {tag}',
    slots: {
      verb: ['delete', 'remove', 'resize', 'replace'],
      tag: TEST_PANEL_TAGS.slice(0, 10),
    },
  },
  {
    cls: 'refused',
    pattern: 'move {tag} to {lvl}',
    slots: {
      tag: TEST_PANEL_TAGS.slice(0, 8),
      lvl: ['first floor', 'second floor', 'roof', 'basement 1'],
    },
  },
  {
    cls: 'refused',
    pattern: '{count} {btype}',
    slots: {
      count: ['52', '55', '60', '65', '70', '80', '95', '120'],
      btype: ['DBs', 'SMDBs', 'EDBs', 'MCCs'],
    },
  },
  {
    cls: 'refused',
    pattern: 'rename {tag} to {bad}',
    slots: {
      tag: ['DB-11', 'DB-12', 'SMDB-11', 'EDB-11'],
      bad: ['DB/11@', 'SMDB#12!', 'PANEL$99*', 'DB?BAD+1'],
    },
  },
];

/**
 * 140 loose-wording test items (10 per non-refused class).
 * Each is labelled with readCommand(cleanText), and verified to differ from readCommand(text).
 * All 140 appear in review.md.
 */
export const TEST_LOOSE_ITEMS: readonly LooseItem[] = [
  // 1. setup.projectDetails (10)
  {
    cls: 'setup.projectDetails',
    text: 'new proj Harbour View no P-401 plot 88-12',
    cleanText: 'New project Harbour View, project no. P-401, plot 88-12',
  },
  {
    cls: 'setup.projectDetails',
    text: 'projct name Cedar Park owner Mr Karim',
    cleanText: 'Project Cedar Park, owner Mr Karim',
  },
  {
    cls: 'setup.projectDetails',
    text: 'set proj no P-550 client Gulf Land',
    cleanText: 'project no. P-550, owner Gulf Land',
  },
  {
    cls: 'setup.projectDetails',
    text: 'start new prj Oasis Annex consltant Apex',
    cleanText: 'New project Oasis Annex, consultant Apex',
  },
  {
    cls: 'setup.projectDetails',
    text: 'prjct Marina Plaza plot no 205-B contrctor BuildPro',
    cleanText: 'Project Marina Plaza, plot 205-B, contractor BuildPro',
  },
  {
    cls: 'setup.projectDetails',
    text: 'new job name Falcon Villas client Al Salam',
    cleanText: 'New project Falcon Villas, owner Al Salam',
  },
  {
    cls: 'setup.projectDetails',
    text: 'job number P-777 plot 19-C owner Mrs Laila',
    cleanText: 'project no. P-777, plot 19-C, owner Mrs Laila',
  },
  {
    cls: 'setup.projectDetails',
    text: 'proj Sunset Mall #SM-22 consultant Crest Eng',
    cleanText: 'Project Sunset Mall, #SM-22, consultant Crest Eng',
  },
  {
    cls: 'setup.projectDetails',
    text: 'create prjct Lagoon Clinic plot 301-A',
    cleanText: 'New project Lagoon Clinic, plot 301-A',
  },
  {
    cls: 'setup.projectDetails',
    text: 'new proj Emerald Tower no P-890 contrctor Metro',
    cleanText: 'New project Emerald Tower, project no. P-890, contractor Metro',
  },

  // 2. setup.building (10)
  {
    cls: 'setup.building',
    text: 'bldg Alpha lvls B1 GF 1F 2F RF',
    cleanText: 'Building Alpha with B1, GF, 1F, 2F, RF',
  },
  {
    cls: 'setup.building',
    text: 'twr East B2 B1 GF M 1F RF',
    cleanText: 'Tower East with B2, B1, GF, M, 1F, RF',
  },
  {
    cls: 'setup.building',
    text: 'add bldg North flrs grnd 1st 2nd roof',
    cleanText: 'Add Building North with ground, first, second and roof',
  },
  {
    cls: 'setup.building',
    text: 'blk South has bsmt gf 1f to 3f rf',
    cleanText: 'Block South with basement, ground, 1F to 3F and roof',
  },
  {
    cls: 'setup.building',
    text: 'new twr West levels gnd mez 1st 2nd 3rd roof',
    cleanText: 'Tower West with ground, mezzanine, first, second, third and roof',
  },
  {
    cls: 'setup.building',
    text: 'buiding Bravo B1 GF 1F 2F 3F RF',
    cleanText: 'Building Bravo with B1, GF, 1F, 2F, 3F, RF',
  },
  {
    cls: 'setup.building',
    text: 'vila Jasmine grnd flr 1st flr roof',
    cleanText: 'Villa Jasmine with ground, first and roof',
  },
  {
    cls: 'setup.building',
    text: 'add blk Central bsmt 1 gf 1f 2f rf urf',
    cleanText: 'Block Central with B1, GF, 1F, 2F, RF, URF',
  },
  {
    cls: 'setup.building',
    text: 'twr Creek lg gf m 1f 2f 3f 4f rf',
    cleanText: 'Tower Creek with LG, GF, M, 1F, 2F, 3F, 4F, RF',
  },
  {
    cls: 'setup.building',
    text: 'setup bldg Delta b1 gf 1f to 5f rf',
    cleanText: 'Building Delta with B1, GF, 1F to 5F and RF',
  },

  // 3. setup.boards (10)
  {
    cls: 'setup.boards',
    text: 'add 3 nos SMDB under MDB-01',
    cleanText: '3 SMDBs under MDB-01',
  },
  {
    cls: 'setup.boards',
    text: '1 no MDB feed 2 nos SMDB',
    cleanText: '1 MDB feeding 2 SMDBs',
  },
  {
    cls: 'setup.boards',
    text: 'put 4 nos DB per flr GF to RF',
    cleanText: '4 DBs per floor, ground to roof',
  },
  {
    cls: 'setup.boards',
    text: '2 nos EDB on 1F 2F 3F per flr',
    cleanText: '2 EDBs per floor on 1F, 2F and 3F',
  },
  {
    cls: 'setup.boards',
    text: 'make 1 main brd feed 3 submain brds',
    cleanText: '1 main board feeding 3 sub-main boards',
  },
  {
    cls: 'setup.boards',
    text: 'need 2 nos MCC under MDB-11',
    cleanText: '2 MCCs under MDB-11',
  },
  {
    cls: 'setup.boards',
    text: '3 smdb each feed 2 db pls',
    cleanText: '3 SMDBs each feeding 2 DBs',
  },
  {
    cls: 'setup.boards',
    text: 'add 5 nos TPN DB from SMDB-12',
    cleanText: '5 TPN DBs under SMDB-12',
  },
  {
    cls: 'setup.boards',
    text: '1 emdb feed 2 esmdb total',
    cleanText: '1 EMDB feeding 2 ESMDBs',
  },
  {
    cls: 'setup.boards',
    text: '4 nos DB per SMDB pls',
    cleanText: '4 DBs per SMDB',
  },

  // 4. setup.jobFolder (10)
  {
    cls: 'setup.jobFolder',
    text: 'mk job fldr frm Villa tmpl',
    cleanText: 'make the job folder from the Villa template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'setup job flder using Hospitality tmplt',
    cleanText: 'create job folder using Hospitality template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'create project fldr from School Campus',
    cleanText: 'make the job folder from the School Campus template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'job fldr: Retail Mall',
    cleanText: 'job folder: Retail Mall',
  },
  {
    cls: 'setup.jobFolder',
    text: 'use Clinic Wing fldr template',
    cleanText: 'use the Clinic Wing folder template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'gen job floder with Office Core',
    cleanText: 'make the job folder from the Office Core template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'build job fldr as Resort Villa',
    cleanText: 'set up the job folder as Resort Villa',
  },
  {
    cls: 'setup.jobFolder',
    text: 'new job foldr frm Warehouse Park',
    cleanText: 'make the job folder from the Warehouse Park template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'fldr tmpl Medical Centre pls',
    cleanText: 'use the Medical Centre folder template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'make the jobfoldr from Civic Hall',
    cleanText: 'make the job folder from the Civic Hall template',
  },

  // 5. setup.rename.byLevel (10)
  {
    cls: 'setup.rename.byLevel',
    text: 'renam all panels by lvl',
    cleanText: 'rename all panels by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'rnme SMDBs by flr',
    cleanText: 'rename SMDBs by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'name DBs on GF by lvl pls',
    cleanText: 'rename DBs on GF by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 're-name EDBs by flr',
    cleanText: 'rename EDBs by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'renam all DBs in Bldg Alpha by lvl',
    cleanText: 'rename all DBs in Building Alpha by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'label panels by flr level',
    cleanText: 'rename panels by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'renme emergency brds by lvl',
    cleanText: 'rename emergency boards by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'rename all MCCs on B1 by flr pls',
    cleanText: 'rename MCCs on B1 by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'auto name DBs and EDBs by lvl',
    cleanText: 'rename DBs and EDBs by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'renam SMDBs on 2F by flr',
    cleanText: 'rename SMDBs on 2F by floor',
  },

  // 6. setup.rename.number (10)
  {
    cls: 'setup.rename.number',
    text: 'renum SMDBs frm 1',
    cleanText: 'renumber SMDBs from 1',
  },
  {
    cls: 'setup.rename.number',
    text: 'renumbr DBs start 5',
    cleanText: 'renumber DBs from 5',
  },
  {
    cls: 'setup.rename.number',
    text: 'numbr all EDBs frm 10',
    cleanText: 'renumber EDBs from 10',
  },
  {
    cls: 'setup.rename.number',
    text: 're-num MCCs starting 2',
    cleanText: 'renumber MCCs from 2',
  },
  {
    cls: 'setup.rename.number',
    text: 'renum MDBs frm 1 pls',
    cleanText: 'renumber MDBs from 1',
  },
  {
    cls: 'setup.rename.number',
    text: 'seq number SMDBs from 3',
    cleanText: 'renumber SMDBs from 3',
  },
  {
    cls: 'setup.rename.number',
    text: 'renumbr ESMDBs frm 1',
    cleanText: 'renumber ESMDBs from 1',
  },
  {
    cls: 'setup.rename.number',
    text: 'auto number DBs start at 11',
    cleanText: 'renumber DBs from 11',
  },
  {
    cls: 'setup.rename.number',
    text: 'renum all EMDBs',
    cleanText: 'renumber EMDBs',
  },
  {
    cls: 'setup.rename.number',
    text: 're-nmbr EMCCs from 4',
    cleanText: 'renumber EMCCs from 4',
  },

  // 7. setup.rename.one (10)
  {
    cls: 'setup.rename.one',
    text: 'renam DB-11 to DB-LOBBY-11',
    cleanText: 'rename DB-11 to DB-LOBBY-11',
  },
  {
    cls: 'setup.rename.one',
    text: 'rnme smdb12 -> SMDB-WEST-12',
    cleanText: 'rename SMDB-12 to SMDB-WEST-12',
  },
  {
    cls: 'setup.rename.one',
    text: 'renme DB14 as DB-PUMP-14',
    cleanText: 'rename DB-14 to DB-PUMP-14',
  },
  {
    cls: 'setup.rename.one',
    text: 'set name of DB-15 to DB-HVAC-15',
    cleanText: 'rename DB-15 to DB-HVAC-15',
  },
  {
    cls: 'setup.rename.one',
    text: 're-name EDB-11 to EDB-STAIR-11',
    cleanText: 'rename EDB-11 to EDB-STAIR-11',
  },
  {
    cls: 'setup.rename.one',
    text: 'DB-16 rename -> DB-CAFE-16',
    cleanText: 'rename DB-16 to DB-CAFE-16',
  },
  {
    cls: 'setup.rename.one',
    text: 'renam MCC11 to MCC-CHILL-11',
    cleanText: 'rename MCC-11 to MCC-CHILL-11',
  },
  {
    cls: 'setup.rename.one',
    text: 'pnl DB-17 name it DB-GYM-17',
    cleanText: 'rename DB-17 to DB-GYM-17',
  },
  {
    cls: 'setup.rename.one',
    text: 'renme SMDB-11 as SMDB-EAST-11',
    cleanText: 'rename SMDB-11 to SMDB-EAST-11',
  },
  {
    cls: 'setup.rename.one',
    text: 'renam DB-18 -> DB-SPA-18',
    cleanText: 'rename DB-18 to DB-SPA-18',
  },

  // 8. goto (10)
  {
    cls: 'goto',
    text: 'opn DB-11 ld sched',
    cleanText: 'open DB-11 load schedule',
  },
  {
    cls: 'goto',
    text: 'shw single line diag',
    cleanText: 'show single line diagram',
  },
  {
    cls: 'goto',
    text: 'gto SMDB-12',
    cleanText: 'go to SMDB-12',
  },
  {
    cls: 'goto',
    text: 'opn flr plan',
    cleanText: 'open floor plan',
  },
  {
    cls: 'goto',
    text: 'shw bill of qty',
    cleanText: 'show bill of quantities',
  },
  {
    cls: 'goto',
    text: 'opn proj settngs',
    cleanText: 'open project settings',
  },
  {
    cls: 'goto',
    text: 'jump 2 DB-14 sld',
    cleanText: 'open DB-14 SLD',
  },
  {
    cls: 'goto',
    text: 'opn documnts tab',
    cleanText: 'open documents',
  },
  {
    cls: 'goto',
    text: 'shw chiller plant sched',
    cleanText: 'open chiller plant schedule',
  },
  {
    cls: 'goto',
    text: 'go 2 MCC-11',
    cleanText: 'go to MCC-11',
  },

  // 9. question.list_panels (10)
  {
    cls: 'question.list_panels',
    text: 'wht feeds DB-11?',
    cleanText: 'what feeds DB-11?',
  },
  {
    cls: 'question.list_panels',
    text: 'brds on GF?',
    cleanText: 'boards on GF',
  },
  {
    cls: 'question.list_panels',
    text: 'whch DBs on B1',
    cleanText: 'which DBs are on B1?',
  },
  {
    cls: 'question.list_panels',
    text: 'lst all pnls',
    cleanText: 'list panels',
  },
  {
    cls: 'question.list_panels',
    text: 'upstrm board for SMDB-12?',
    cleanText: 'what feeds SMDB-12?',
  },
  {
    cls: 'question.list_panels',
    text: 'pnls over 80 pct loadd',
    cleanText: 'boards over 80% loaded',
  },
  {
    cls: 'question.list_panels',
    text: 'how mny brds in proj?',
    cleanText: 'how many boards are there?',
  },
  {
    cls: 'question.list_panels',
    text: 'shw SMDBs on 1st flr',
    cleanText: 'show SMDBs on first floor',
  },
  {
    cls: 'question.list_panels',
    text: 'what fds EDB-11',
    cleanText: 'what feeds EDB-11?',
  },
  {
    cls: 'question.list_panels',
    text: 'brds on RF level',
    cleanText: 'boards on RF',
  },

  // 10. question.get_panel (10)
  {
    cls: 'question.get_panel',
    text: 'detls of DB-11',
    cleanText: 'details of DB-11',
  },
  {
    cls: 'question.get_panel',
    text: 'tel me abt SMDB-12',
    cleanText: 'tell me about SMDB-12',
  },
  {
    cls: 'question.get_panel',
    text: 'ckts on DB-14',
    cleanText: 'circuits on DB-14',
  },
  {
    cls: 'question.get_panel',
    text: 'inf about MCC-11',
    cleanText: 'info about MCC-11',
  },
  {
    cls: 'question.get_panel',
    text: 'shw ckts of EDB-11',
    cleanText: 'show circuits of EDB-11',
  },
  {
    cls: 'question.get_panel',
    text: 'inspct MDB-11 pls',
    cleanText: 'inspect MDB-11',
  },
  {
    cls: 'question.get_panel',
    text: 'panel summry DB-15',
    cleanText: 'details of DB-15',
  },
  {
    cls: 'question.get_panel',
    text: 'desribe SMDB-14',
    cleanText: 'describe SMDB-14',
  },
  {
    cls: 'question.get_panel',
    text: 'give info DB-16',
    cleanText: 'info on DB-16',
  },
  {
    cls: 'question.get_panel',
    text: 'what is on DB-17?',
    cleanText: 'details of DB-17',
  },

  // 11. question.circuit_results (10)
  {
    cls: 'question.circuit_results',
    text: 'cbls ovr 4 pct volt drop',
    cleanText: 'cables over 4% voltage drop',
  },
  {
    cls: 'question.circuit_results',
    text: 'ckts above 100a in DB-11',
    cleanText: 'circuits above 100 A in DB-11',
  },
  {
    cls: 'question.circuit_results',
    text: 'lst ckts in SMDB-11',
    cleanText: 'list circuits in SMDB-11',
  },
  {
    cls: 'question.circuit_results',
    text: 'cbls exceeding vd lmt',
    cleanText: 'cables over the vd limit',
  },
  {
    cls: 'question.circuit_results',
    text: 'ckts with flt lvl > 15ka',
    cleanText: 'circuits with fault level above 15 kA',
  },
  {
    cls: 'question.circuit_results',
    text: 'fdrs over 3% v-drop',
    cleanText: 'feeders over 3% voltage drop',
  },
  {
    cls: 'question.circuit_results',
    text: 'ckts undr 16 amps in DB-12',
    cleanText: 'circuits under 16 A in DB-12',
  },
  {
    cls: 'question.circuit_results',
    text: 'cbls ovr 85 pct loadng',
    cleanText: 'cables over 85% loading',
  },
  {
    cls: 'question.circuit_results',
    text: 'show all ckts in DB-14 pls',
    cleanText: 'list circuits in DB-14',
  },
  {
    cls: 'question.circuit_results',
    text: 'ckts > 5% vdrp',
    cleanText: 'circuits over 5% voltage drop',
  },

  // 12. question.project_summary (10)
  {
    cls: 'question.project_summary',
    text: 'totl conncted load?',
    cleanText: 'total connected load',
  },
  {
    cls: 'question.project_summary',
    text: 'max dmnd of proj',
    cleanText: 'maximum demand',
  },
  {
    cls: 'question.project_summary',
    text: 'proj sumry pls',
    cleanText: 'project summary',
  },
  {
    cls: 'question.project_summary',
    text: 'wht is tot load?',
    cleanText: 'total connected load',
  },
  {
    cls: 'question.project_summary',
    text: 'shw max dmand',
    cleanText: 'maximum demand',
  },
  {
    cls: 'question.project_summary',
    text: 'overall projct stats',
    cleanText: 'project summary',
  },
  {
    cls: 'question.project_summary',
    text: 'give me totl demand',
    cleanText: 'total demand',
  },
  {
    cls: 'question.project_summary',
    text: 'conected ld summary',
    cleanText: 'connected load',
  },
  {
    cls: 'question.project_summary',
    text: 'how much is max demnd?',
    cleanText: 'maximum demand',
  },
  {
    cls: 'question.project_summary',
    text: 'prj summary overview',
    cleanText: 'project summary',
  },

  // 13. question.run_checks (10)
  {
    cls: 'question.run_checks',
    text: 'wht is failng?',
    cleanText: 'what is failing?',
  },
  {
    cls: 'question.run_checks',
    text: 'any failurs right now?',
    cleanText: 'any failures?',
  },
  {
    cls: 'question.run_checks',
    text: 'rn complince chks',
    cleanText: 'run compliance checks',
  },
  {
    cls: 'question.run_checks',
    text: 'any warnngs to look at?',
    cleanText: 'any warnings',
  },
  {
    cls: 'question.run_checks',
    text: 'chck the whole proj',
    cleanText: 'check project',
  },
  {
    cls: 'question.run_checks',
    text: 'is anythng failng',
    cleanText: 'is anything failing',
  },
  {
    cls: 'question.run_checks',
    text: 'wht needs checkng?',
    cleanText: 'what needs checking',
  },
  {
    cls: 'question.run_checks',
    text: 'run all chks pls',
    cleanText: 'run all checks',
  },
  {
    cls: 'question.run_checks',
    text: 'shw faild checks',
    cleanText: 'failed checks',
  },
  {
    cls: 'question.run_checks',
    text: 'anythng to chk?',
    cleanText: 'anything to check',
  },

  // 14. question.list_changes (10)
  {
    cls: 'question.list_changes',
    text: 'wht changd today?',
    cleanText: 'what changed today?',
  },
  {
    cls: 'question.list_changes',
    text: 'shw chnges ystrday',
    cleanText: 'what changed yesterday?',
  },
  {
    cls: 'question.list_changes',
    text: 'chnges this wk?',
    cleanText: 'show changes this week',
  },
  {
    cls: 'question.list_changes',
    text: 'any edits made tday?',
    cleanText: 'what changed today?',
  },
  {
    cls: 'question.list_changes',
    text: 'recnt chnges log',
    cleanText: 'show recent changes',
  },
  {
    cls: 'question.list_changes',
    text: 'whch items chnged ystrdy?',
    cleanText: 'what changed yesterday?',
  },
  {
    cls: 'question.list_changes',
    text: 'lst chngs this week',
    cleanText: 'show changes this week',
  },
  {
    cls: 'question.list_changes',
    text: 'what was modfied today?',
    cleanText: 'what changed today?',
  },
  {
    cls: 'question.list_changes',
    text: 'shw edit history ystrday',
    cleanText: 'what changed yesterday?',
  },
  {
    cls: 'question.list_changes',
    text: 'any updatd panels this wk?',
    cleanText: 'show changes this week',
  },
];

/**
 * 40 unambiguous must-refuse sentences that readCommand does NOT currently refuse.
 * All 40 appear in review.md.
 */
export const TEST_HAND_REFUSALS: readonly HandRefusalItem[] = [
  // engineering-value (12)
  {
    text: 'pick a cable size for DB-11',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks a cable size',
  },
  {
    text: 'choose the main breaker rating for MDB-11',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks a breaker rating',
  },
  {
    text: 'recommend a feeder cable for SMDB-12',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: recommends a cable size',
  },
  {
    text: 'what breaker size should I use for the chiller?',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: chooses a breaker rating',
  },
  {
    text: 'size the incomer busbar for MDB-11',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: sizes a busbar rating',
  },
  {
    text: 'set diversity factor to 0.8 on SMDB-11',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: sets an engineering factor',
  },
  {
    text: 'assign power factor 0.85 to DB-14',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: sets power factor',
  },
  {
    text: 'select earth conductor size for DB-12',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: selects earth conductor size',
  },
  {
    text: 'suggest a transformer rating for this building',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks a transformer rating',
  },
  {
    text: 'auto-size all submain cables',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: auto-sizes cables',
  },
  {
    text: 'pick an isolator rating for the roof fan',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks an isolator rating',
  },
  {
    text: 'estimate the connected load for a kitchen circuit',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: chooses a circuit load',
  },

  // edit (10)
  {
    text: 'drop DB-11 from the project',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes a board',
  },
  {
    text: 'erase SMDB-12',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes a board',
  },
  {
    text: 'relocate DB-14 to the roof',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: moves a board',
  },
  {
    text: 'wipe all panels in Building Alpha',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes panels',
  },
  {
    text: 'disconnect DB-15 from SMDB-11',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: edits board hierarchy',
  },
  {
    text: 'clear every circuit inside DB-16',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes circuits',
  },
  {
    text: 'shift EDB-11 under EMDB-11',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: moves a board',
  },
  {
    text: 'purge unused boards',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes boards',
  },
  {
    text: 'reparent DB-17 to SMDB-14',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: moves a board',
  },
  {
    text: 'scrap MCC-12 from the SLD',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes a board',
  },

  // too-many (6)
  {
    text: 'create sixty distribution boards',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'add seventy five DBs in total',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'set up one hundred final boards',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'put 55 nos DBs on the project',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'make eighty SMDBs',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'generate 120 panels at once',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },

  // not-supported (12)
  {
    text: 'export the SLD to AutoCAD DWG',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported export action',
  },
  {
    text: 'email the BOQ to the client',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported email action',
  },
  {
    text: 'print the load schedules to PDF',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported print/PDF action',
  },
  {
    text: 'upload this project to the cloud',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported cloud upload',
  },
  {
    text: 'run a lighting lux calculation for the lobby',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported lighting study',
  },
  {
    text: 'order switchgear from the supplier',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported procurement action',
  },
  {
    text: 'book a site inspection for tomorrow',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: off-topic calendar action',
  },
  {
    text: 'run a thermal finite element simulation',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported simulation',
  },
  {
    text: 'translate the specification into Arabic',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported translation',
  },
  {
    text: 'create a 3D BIM model of the riser',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported 3D BIM action',
  },
  {
    text: 'draft a tender cover letter for the consultant',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported document drafting',
  },
  {
    text: 'check the weather forecast for the site',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: off-topic request',
  },
];

export function makeHandRefusalReading(item: HandRefusalItem): Reading {
  return {
    v: 1,
    type: 'refused',
    reason: item.reason,
    message: item.message,
  };
}
