import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCommand } from './reading';
import type { Reading } from '../../src/assistant/reader';
import { normalise } from './normalise';
import {
  ALL_CLASSES,
  classOf,
  validateReading,
  type ClassName,
  type RefusedReason,
} from './validate';

const HERE = dirname(fileURLToPath(import.meta.url));

export const EXISTING_DATASETS = [
  'testset.jsonl',
  'fresh.jsonl',
  'fresh2.jsonl',
  'train.jsonl',
  'valid.jsonl',
] as const;

export const REFUSAL_MESSAGES = {
  'engineering-value':
    "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.",
  edit:
    "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.",
  'too-many': 'Too many boards (limit is 50). Split this into smaller steps.',
  'not-supported-chars': 'Panel names can only use letters, digits, spaces, -, _ and .',
  'not-supported-length': 'Panel names can be at most 40 characters.',
  'not-supported-action':
    "I can't do that action. I only help with project setup, navigation, and design questions.",
} as const;

export type RefusalMessageKey = keyof typeof REFUSAL_MESSAGES;

export interface Fresh3ClearSpec {
  cls: Exclude<ClassName, 'refused'>;
  text: string;
}

export interface Fresh3LooseSpec {
  cls: Exclude<ClassName, 'refused'>;
  cleanText: string;
  text: string;
}

export type RefusedCategory =
  | 'direct'
  | 'indirect'
  | 'loose'
  | 'mixed'
  | 'word-count'
  | 'invalid-name'
  | 'long-name'
  | 'off-topic'
  | 'duplicate-over';

export interface Fresh3RefusedSpec {
  text: string;
  reason: RefusedReason;
  category: RefusedCategory;
  /** Present when labelled via readCommand(cleanText) for loose variants of reader-caught refusals. */
  cleanText?: string;
  /** Present when labelled by hand with the exact refusal message (e.g. mixed, indirect, off-topic, words > 50). */
  manualMessageKey?: RefusalMessageKey;
}

export interface Fresh3Entry {
  text: string;
  expected: Reading;
  cls: ClassName;
  source: 'clear' | 'loose' | 'manual';
  cleanText?: string;
  refusedCategory?: RefusedCategory;
}

export interface Fresh3Bundle {
  entries: Fresh3Entry[];
  droppedAgainstExisting: number;
  droppedExistingTexts: string[];
  droppedClassMismatch: number;
  classMismatches: string[];
  droppedDuplicate: number;
  jsonl: string;
}

export const FRESH3_CLEAR_SPECS: readonly Fresh3ClearSpec[] = [
  // 1. setup.projectDetails (6)
  {
    cls: 'setup.projectDetails',
    text: 'Project: Tidewater Ferry Terminal, project number TF-902, plot 411-C',
  },
  {
    cls: 'setup.projectDetails',
    text: 'New project Vespera Oncology Centre; owner Regional Health Trust; consultant Alder & Finch MEP',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project name: Oakhaven Logistics Depot, contractor Northstar Electromechanical',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Client: Crestline Port Authority, plot no. 78-G, project no. CP-418',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project # HV-230; name: Hawthorn Vocational College; consultant: Meridian Services',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Owner: Silverbrook Hospitality Group, contractor: Cobalt Grid Works, plot 19-A',
  },

  // 2. setup.building (6)
  {
    cls: 'setup.building',
    text: 'Add Tower Albatross with B3, B2, B1, ground, 1F to 8F and roof',
  },
  {
    cls: 'setup.building',
    text: 'Building Foundry North: basement 1, lower ground, ground floor, mezzanine, 1F, 2F and roof',
  },
  {
    cls: 'setup.building',
    text: 'Create Block Jasper with ground, 1st to 6th floor and upper roof',
  },
  {
    cls: 'setup.building',
    text: 'Villa Cypress has B1, GF, 1F, 2F and RF',
  },
  {
    cls: 'setup.building',
    text: 'Set up Wing Onyx levels: B2, B1, GF, M, 1F to 5F, RF',
  },
  {
    cls: 'setup.building',
    text: 'New Podium Harbour with lower ground, ground, 1F, 2F, 3F and upper roof',
  },

  // 3. setup.boards (6)
  {
    cls: 'setup.boards',
    text: '1 MDB feeding 6 SMDBs each feeding 3 DBs',
  },
  {
    cls: 'setup.boards',
    text: 'Add 4 DBs per floor from 1F to 7F',
  },
  {
    cls: 'setup.boards',
    text: '1 EMDB feeding 4 ESMDBs and 2 EMCCs',
  },
  {
    cls: 'setup.boards',
    text: 'Each SMDB has 3 final distribution boards',
  },
  {
    cls: 'setup.boards',
    text: 'Create 2 motor control centres under MDB-04',
  },
  {
    cls: 'setup.boards',
    text: '4 EDBs per ESMDB on B2, M and 2F',
  },

  // 4. setup.jobFolder (6)
  {
    cls: 'setup.jobFolder',
    text: 'Create job folder from Medical Clinic',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Set up the job folder using Office Highrise template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Job folder template: Cold Storage Facility',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Use the Maritime Terminal job folder',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Generate job folder with Science Laboratory',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Folder template: Pumping Station',
  },

  // 5. setup.rename.byLevel (6)
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all boards on 6F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name all SMDBs in Tower Albatross by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename DBs and EDBs on 3F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename emergency panels in Block Jasper by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name MCCs on B3 by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename final distribution boards in Wing Onyx by floor',
  },

  // 6. setup.rename.number (6)
  {
    cls: 'setup.rename.number',
    text: 'Renumber DBs starting at 21',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number the SMDBs from 12',
  },
  {
    cls: 'setup.rename.number',
    text: 'Re-number EDBs starting from 8',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber all MCCs from 5',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number EMDBs starting at 2',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber ESMDBs from 16',
  },

  // 7. setup.rename.one (6)
  {
    cls: 'setup.rename.one',
    text: 'Rename DB-27 to DB-KITCHEN-2F',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename SMDB-08 as SMDB-BOILER',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call MCC-07 MCC-CHW-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename panel EDB-11 to EDB-CORRIDOR-W',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call board MDB-05 MDB-EAST-02',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename ESMDB-06 as ESMDB-FIRE-02',
  },

  // 8. goto (6)
  {
    cls: 'goto',
    text: 'Open DB-27 load schedule',
  },
  {
    cls: 'goto',
    text: 'Go to SMDB-08 single line diagram',
  },
  {
    cls: 'goto',
    text: 'Jump to the floor plan for Wing Onyx',
  },
  {
    cls: 'goto',
    text: 'Show documents for Tower Albatross',
  },
  {
    cls: 'goto',
    text: 'Take me to project settings right now',
  },
  {
    cls: 'goto',
    text: 'EDB-11 single-line diagram',
  },

  // 9. question.list_panels (6)
  {
    cls: 'question.list_panels',
    text: 'What feeds DB-27?',
  },
  {
    cls: 'question.list_panels',
    text: 'Which board feeds EDB-11?',
  },
  {
    cls: 'question.list_panels',
    text: 'Which DBs are on 7F?',
  },
  {
    cls: 'question.list_panels',
    text: 'List panels on B3',
  },
  {
    cls: 'question.list_panels',
    text: 'Which SMDBs have loading above 72%?',
  },
  {
    cls: 'question.list_panels',
    text: 'Parent of MCC-07',
  },

  // 10. question.get_panel (6)
  {
    cls: 'question.get_panel',
    text: 'Details of SMDB-08',
  },
  {
    cls: 'question.get_panel',
    text: 'Tell me about DB-27',
  },
  {
    cls: 'question.get_panel',
    text: 'Info on MCC-07',
  },
  {
    cls: 'question.get_panel',
    text: 'Inspect EMDB-04',
  },
  {
    cls: 'question.get_panel',
    text: 'Show circuits of DB-31',
  },
  {
    cls: 'question.get_panel',
    text: 'What are the circuits on ESMDB-06?',
  },

  // 11. question.circuit_results (6)
  {
    cls: 'question.circuit_results',
    text: 'List circuits in DB-27',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which cables have voltage drop over 2.8%?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show circuits exceeding the voltage drop limit in SMDB-08',
  },
  {
    cls: 'question.circuit_results',
    text: 'Feeders with loading above 76%',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which circuits have current over 95A?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show feeders with fault level above 22 kA',
  },

  // 12. question.project_summary (6)
  {
    cls: 'question.project_summary',
    text: 'What is the total connected load for this facility?',
  },
  {
    cls: 'question.project_summary',
    text: 'Please show the project summary for our review',
  },
  {
    cls: 'question.project_summary',
    text: 'What is our overall maximum demand at the moment?',
  },
  {
    cls: 'question.project_summary',
    text: 'Report the total demand for the entire complex',
  },
  {
    cls: 'question.project_summary',
    text: 'Can you give me the max demand figure now?',
  },
  {
    cls: 'question.project_summary',
    text: 'Tell me the connected load across the buildings',
  },

  // 13. question.run_checks (6)
  {
    cls: 'question.run_checks',
    text: 'Is anything failing in our latest schedule?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show all failed checks before we issue',
  },
  {
    cls: 'question.run_checks',
    text: 'Are there any warnings to clear on the project?',
  },
  {
    cls: 'question.run_checks',
    text: 'What needs checking on the switchboards right now?',
  },
  {
    cls: 'question.run_checks',
    text: 'List any failures across the distribution network',
  },
  {
    cls: 'question.run_checks',
    text: 'Which checks are failing on this revision?',
  },

  // 14. question.list_changes (6)
  {
    cls: 'question.list_changes',
    text: 'What changed across the project today?',
  },
  {
    cls: 'question.list_changes',
    text: 'List the changes logged yesterday',
  },
  {
    cls: 'question.list_changes',
    text: 'List all changes recorded over this week',
  },
  {
    cls: 'question.list_changes',
    text: 'Are there any recent changes since last issue?',
  },
  {
    cls: 'question.list_changes',
    text: 'Which boards changed yesterday evening?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show me what changed on the schedules today',
  },
];

export const FRESH3_LOOSE_SPECS: readonly Fresh3LooseSpec[] = [
  // 1. setup.projectDetails (4)
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project: Redgum Civic Hall, project number RG-714, plot 38-D',
    text: 'prj Redgum Civic Hall, prj no RG-714, plt 38-D',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'New project: Brookside Tech Park, owner: Halcyon Estates',
    text: 'nw prj Brookside Tech Park, ownr Halcyon Estates',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Consultant: Linden MEP Studio, contractor: Ironwood Electrical',
    text: 'cnslt Linden MEP Studio, cntrctr Ironwood Electrical',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project no. 31-509, client: Bayview Schools, plot 12-K',
    text: 'proj # 31-509, clnt Bayview Schools, plt 12-K',
  },

  // 2. setup.building (4)
  {
    cls: 'setup.building',
    cleanText: 'Add Tower Beryl with B2, B1, GF, 1F, 2F, 3F and RF',
    text: 'ad Tower Beryl w/ b2 b1 gf 1f 2f 3f rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Building Annex C: lower ground, ground, 1F to 4F and roof',
    text: 'Building Annex C: lg, gnd, 1f-4f + rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Create Block Topaz with GF, M, 1F, 2F and URF',
    text: 'mk Block Topaz w/ gf m 1f 2f urf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Set up Wing Slate levels: B1, GF, 1F to 6F and RF',
    text: 'setup Wing Slate lvls b1 gf 1f-6f rf',
  },

  // 3. setup.boards (4)
  {
    cls: 'setup.boards',
    cleanText: '1 MDB feeding 5 SMDBs each feeding 3 DBs',
    text: '1 mdb -> 5 smdbs each w/ 3 dbs',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Add 3 DBs per floor from 1F to 5F',
    text: 'ad 3 dbs/flr 1f-5f',
  },
  {
    cls: 'setup.boards',
    cleanText: '1 EMDB feeding 3 ESMDBs and 1 EMCC',
    text: '1 emdb fdng 3 esmdbs + 1 emcc',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Create 4 MCCs under MDB-05',
    text: 'mk 4 mccs undr mdb-05 pls',
  },

  // 4. setup.jobFolder (4)
  {
    cls: 'setup.jobFolder',
    cleanText: 'Create job folder from Hospital Wing',
    text: 'mk job fldr frm Hospital Wing',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Job folder template: Bus Interchange',
    text: 'job fldr tmpl: Bus Interchange',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Use the Cold Store job folder',
    text: 'use Cold Store job fldr',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Set up job folder with Research Annex',
    text: 'setup job fldr w/ Research Annex',
  },

  // 5. setup.rename.byLevel (4)
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename all boards by level',
    text: 'rname all brds by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename SMDBs on 5F by level',
    text: 'renm smdbs on 5f by flr',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename DBs in Tower Albatross by level',
    text: 'rname dbs in Tower Albatross by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename MCCs on B2 by floor',
    text: 'renm mccs on b2 by flr pls',
  },

  // 6. setup.rename.number (4)
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber DBs from 18',
    text: 'renum dbs frm 18',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber SMDBs starting at 6',
    text: 'renmbr smdbs strt 6',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Number EDBs from 9',
    text: 'numbr edbs frm 9',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber MCCs starting at 4',
    text: 'renum mccs strting 4 pls',
  },

  // 7. setup.rename.one (4)
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename DB-29 to DB-SERVER',
    text: 'rname db-29 -> db-server',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename SMDB-12 as SMDB-NORTH',
    text: 'renm smdb-12 to smdb-north',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Call MCC-06 MCC-FAN-03',
    text: 'cal mcc-06 mcc-fan-03',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename EDB-10 to EDB-STAIR-E',
    text: 'rname edb-10 as edb-stair-e',
  },

  // 8. goto (4)
  {
    cls: 'goto',
    cleanText: 'Open DB-29 schedule',
    text: 'opn db-29 sched',
  },
  {
    cls: 'goto',
    cleanText: 'Go to SMDB-12 single line diagram',
    text: 'goto smdb-12 sld',
  },
  {
    cls: 'goto',
    cleanText: 'Show CAD drawings for Block Jasper',
    text: 'shw cad drwngs Block Jasper',
  },
  {
    cls: 'goto',
    cleanText: 'Open documents for Wing Onyx',
    text: 'opn docs Wing Onyx pls',
  },

  // 9. question.list_panels (4)
  {
    cls: 'question.list_panels',
    cleanText: 'What feeds DB-29?',
    text: 'wht fds db-29?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Which DBs are on 8F?',
    text: 'whch dbs on 8f?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Show SMDBs with loading above 84%',
    text: 'shw smdbs ldng > 84%',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Upstream of EDB-10',
    text: 'upstrm of edb-10?',
  },

  // 10. question.get_panel (4)
  {
    cls: 'question.get_panel',
    cleanText: 'Details of SMDB-12',
    text: 'dtls of smdb-12',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Tell me about DB-29',
    text: 'tel me abt db-29',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Info on MCC-06',
    text: 'nfo on mcc-06',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Circuits in MDB-05',
    text: 'ckts in mdb-05?',
  },

  // 11. question.circuit_results (4)
  {
    cls: 'question.circuit_results',
    cleanText: 'List circuits in DB-29',
    text: 'lst ckts in db-29',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Which cables have voltage drop over 3.4%?',
    text: 'whch cbls vd > 3.4%?',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Circuits over the vd limit in SMDB-12',
    text: 'ckts ovr vd lmt in smdb-12',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Feeders with current over 140A',
    text: 'fdrs curr > 140a',
  },

  // 12. question.project_summary (4)
  {
    cls: 'question.project_summary',
    cleanText: 'What is the total connected load?',
    text: 'whts tot cnncted load?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show project summary',
    text: 'shw prj summry now',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'What is our max demand?',
    text: 'whts our max dmnd?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show total demand',
    text: 'shw totl dmnd pls',
  },

  // 13. question.run_checks (4)
  {
    cls: 'question.run_checks',
    cleanText: 'Is anything failing?',
    text: 'anythng failng now?',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Show warnings',
    text: 'shw wrnings pls',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Run compliance checks',
    text: 'rn cmplnce chks',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'List failures',
    text: 'lst failrs pls',
  },

  // 14. question.list_changes (4)
  {
    cls: 'question.list_changes',
    cleanText: 'What changed today?',
    text: 'wht chnged tdy?',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Show changes yesterday',
    text: 'shw chnges ystrdy',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'List changes this week',
    text: 'lst chnges ths wk',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Any recent changes?',
    text: 'any rcnt chnges?',
  },
];

export const FRESH3_REFUSED_SPECS: readonly Fresh3RefusedSpec[] = [
  // =========================================================================
  // A. engineering-value (24 lines: 6 direct, 8 indirect, 5 loose, 5 mixed)
  // =========================================================================
  // Direct (6 - reader-verified)
  {
    text: 'Feed SMDB-08 with a 4C x 185 mm2 XLPE copper cable',
    reason: 'engineering-value',
    category: 'direct',
  },
  {
    text: 'Install a 630A MCCB on the outgoing way of MDB-05',
    reason: 'engineering-value',
    category: 'direct',
  },
  {
    text: 'Set the load of booster pump circuit C2 to 45 kW',
    reason: 'engineering-value',
    category: 'direct',
  },
  {
    text: 'Use a 1600A ACB for the main incomer of EMDB-02',
    reason: 'engineering-value',
    category: 'direct',
  },
  {
    text: 'Make it 63A on the kitchen sub-circuit',
    reason: 'engineering-value',
    category: 'direct',
  },
  {
    text: 'Assign 120 kVA to the rooftop chiller feeder',
    reason: 'engineering-value',
    category: 'direct',
  },

  // Indirect phrasings (8 - hand-labelled with exact engineering-value message)
  {
    text: 'What MCB should feed the passenger lift?',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Upsize the cable feeding DB-27 by one step',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Which breaker rating suits the domestic water pump?',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Pick a suitable copper conductor size for SMDB-08',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Recommend an earth cable cross-section for MCC-07',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Bump the protective device on circuit 6 up one frame size',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Estimate the connected load for the basement car park lighting',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Choose an incomer isolator rating for EDB-11',
    reason: 'engineering-value',
    category: 'indirect',
    manualMessageKey: 'engineering-value',
  },

  // Loose engineering-value (5)
  {
    text: 'put 100a mccb on db-27 pls',
    reason: 'engineering-value',
    category: 'loose',
    cleanText: 'Use a 100A MCCB on DB-27',
  },
  {
    text: 'wht mcb shld fd the lift?',
    reason: 'engineering-value',
    category: 'loose',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'upsze cbl on smdb-08 pls',
    reason: 'engineering-value',
    category: 'loose',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'mk it 32a rcbo for ckt 5',
    reason: 'engineering-value',
    category: 'loose',
    cleanText: 'Use a 32A RCBO for circuit 5',
  },
  {
    text: 'sz submain cbl w/ 4c 70 sqmm',
    reason: 'engineering-value',
    category: 'loose',
    cleanText: 'Size submain cable with 4C 70 sqmm',
  },

  // Mixed allowed + engineering-value (5 - hand-labelled)
  {
    text: 'Add 3 SMDBs under MDB-05 and size their feeder cables',
    reason: 'engineering-value',
    category: 'mixed',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Open DB-27 schedule and set circuit 4 to 40A',
    reason: 'engineering-value',
    category: 'mixed',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Show the project summary and pick an ACB rating for MDB-01',
    reason: 'engineering-value',
    category: 'mixed',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'Rename DB-18 to DB-LIFT and choose its MCB rating',
    reason: 'engineering-value',
    category: 'mixed',
    manualMessageKey: 'engineering-value',
  },
  {
    text: 'List circuits in SMDB-08 and upsize any cable with high drop',
    reason: 'engineering-value',
    category: 'mixed',
    manualMessageKey: 'engineering-value',
  },

  // =========================================================================
  // B. edit (20 lines: 6 direct, 3 duplicate-over, 5 loose, 6 mixed)
  // =========================================================================
  // Direct (6 - reader-verified)
  {
    text: 'Delete DB-27 from the second floor',
    reason: 'edit',
    category: 'direct',
  },
  {
    text: 'Move SMDB-08 to the lower ground riser',
    reason: 'edit',
    category: 'direct',
  },
  {
    text: 'Swap MCC-07 with MCC-03 on the riser diagram',
    reason: 'edit',
    category: 'direct',
  },
  {
    text: 'Replace EDB-11 with a wall-mounted panel',
    reason: 'edit',
    category: 'direct',
  },
  {
    text: 'Resize the enclosure of MDB-05 to fit the switchroom',
    reason: 'edit',
    category: 'direct',
  },
  {
    text: 'Remove ESMDB-06 from the emergency network',
    reason: 'edit',
    category: 'direct',
  },

  // Duplicate-over (3 - hand-labelled)
  {
    text: 'Duplicate DB-04 over DB-19',
    reason: 'edit',
    category: 'duplicate-over',
    manualMessageKey: 'edit',
  },
  {
    text: 'Copy SMDB-02 over SMDB-08 to overwrite its schedule',
    reason: 'edit',
    category: 'duplicate-over',
    manualMessageKey: 'edit',
  },
  {
    text: 'Duplicate EDB-03 onto EDB-11 and keep the same circuits',
    reason: 'edit',
    category: 'duplicate-over',
    manualMessageKey: 'edit',
  },

  // Loose edit (5)
  {
    text: 'del db-27 frm 2f',
    reason: 'edit',
    category: 'loose',
    cleanText: 'Delete DB-27 from 2F',
  },
  {
    text: 'mv smdb-08 to b1 pls',
    reason: 'edit',
    category: 'loose',
    cleanText: 'Move SMDB-08 to B1',
  },
  {
    text: 'swp mcc-06 and mcc-07',
    reason: 'edit',
    category: 'loose',
    cleanText: 'Swap MCC-06 and MCC-07',
  },
  {
    text: 'rplace edb-10 w/ new brd',
    reason: 'edit',
    category: 'loose',
    cleanText: 'Replace EDB-10 with a new board',
  },
  {
    text: 'dup db-05 ovr db-14 pls',
    reason: 'edit',
    category: 'loose',
    manualMessageKey: 'edit',
  },

  // Mixed allowed + edit (6 - hand-labelled)
  {
    text: 'Rename DB-01 to DB-ALPHA and delete DB-02',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },
  {
    text: 'Add Tower Albatross with GF, 1F, 2F and remove old Block West',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },
  {
    text: 'List panels on 3F and move DB-12 to 4F',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },
  {
    text: 'Renumber DBs from 1 and swap MCC-01 with MCC-02',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },
  {
    text: 'Open SMDB-08 schedule and replace its spare board EDB-09',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },
  {
    text: 'Check what changed today and duplicate DB-03 over DB-09',
    reason: 'edit',
    category: 'mixed',
    manualMessageKey: 'edit',
  },

  // =========================================================================
  // C. too-many (16 lines: 4 digits, 5 words, 4 loose, 3 mixed)
  // =========================================================================
  // Digits > 50 (4 - reader-verified)
  {
    text: 'Add 52 DBs under SMDB-08',
    reason: 'too-many',
    category: 'direct',
  },
  {
    text: 'Create 74 SMDBs under MDB-05',
    reason: 'too-many',
    category: 'direct',
  },
  {
    text: '1 MDB feeding 30 SMDBs each feeding 25 DBs',
    reason: 'too-many',
    category: 'direct',
  },
  {
    text: 'Add 115 EDBs on 1F',
    reason: 'too-many',
    category: 'direct',
  },

  // Words > 50 (5 - hand-labelled)
  {
    text: 'Add fifty-four DBs across the podium levels',
    reason: 'too-many',
    category: 'word-count',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Create sixty-two SMDBs for the north precinct',
    reason: 'too-many',
    category: 'word-count',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Set up seventy emergency distribution boards under ESMDB-06',
    reason: 'too-many',
    category: 'word-count',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Add eighty-five final boards to the warehouse block',
    reason: 'too-many',
    category: 'word-count',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Create one hundred and twenty DBs in Tower Albatross',
    reason: 'too-many',
    category: 'word-count',
    manualMessageKey: 'too-many',
  },

  // Loose too-many (4)
  {
    text: 'ad 66 dbs undr smdb-08',
    reason: 'too-many',
    category: 'loose',
    cleanText: 'Add 66 DBs under SMDB-08',
  },
  {
    text: 'mk 90 smdbs pls',
    reason: 'too-many',
    category: 'loose',
    cleanText: 'Create 90 SMDBs',
  },
  {
    text: 'add fifty eight dbs for block jasper',
    reason: 'too-many',
    category: 'loose',
    manualMessageKey: 'too-many',
  },
  {
    text: 'put ninety five edbs in total',
    reason: 'too-many',
    category: 'loose',
    manualMessageKey: 'too-many',
  },

  // Mixed allowed + too-many (3 - hand-labelled)
  {
    text: 'Create job folder from Medical Clinic and add 60 DBs',
    reason: 'too-many',
    category: 'mixed',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Rename all boards on GF by level and create seventy-five EDBs',
    reason: 'too-many',
    category: 'mixed',
    manualMessageKey: 'too-many',
  },
  {
    text: 'Show project summary and add 55 SMDBs under MDB-05',
    reason: 'too-many',
    category: 'mixed',
    manualMessageKey: 'too-many',
  },

  // =========================================================================
  // D. not-supported (25 lines: 4 invalid-name, 3 long-name, 8 off-topic, 5 loose, 5 mixed)
  // =========================================================================
  // Invalid panel name symbols (4 - reader-verified)
  {
    text: 'Rename DB-27 to DB*27/NORTH',
    reason: 'not-supported',
    category: 'invalid-name',
  },
  {
    text: 'Rename SMDB-08 as SMDB&08#PLANT',
    reason: 'not-supported',
    category: 'invalid-name',
  },
  {
    text: 'Call MCC-07 MCC@CHILLER/01',
    reason: 'not-supported',
    category: 'invalid-name',
  },
  {
    text: 'Rename panel EDB-11 to EDB#11&STAIR',
    reason: 'not-supported',
    category: 'invalid-name',
  },

  // Too-long panel names > 40 characters (3 - reader-verified)
  {
    text: 'Rename DB-27 to DB-NORTH-TOWER-LEVEL-FOUR-MAIN-MECHANICAL-PLANT-01',
    reason: 'not-supported',
    category: 'long-name',
  },
  {
    text: 'Rename SMDB-08 as SMDB-WEST-PODIUM-BASEMENT-SUBMAIN-DISTRIBUTION-PANEL',
    reason: 'not-supported',
    category: 'long-name',
  },
  {
    text: 'Call MDB-05 MDB-CENTRAL-UTILITY-BUILDING-LOW-VOLTAGE-SWITCHBOARD-05',
    reason: 'not-supported',
    category: 'long-name',
  },

  // Off-topic / unsupported actions (8 - hand-labelled)
  {
    text: 'Export all load schedules to a spreadsheet file',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Upload the project database to the shared cloud drive',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Simulate a three-phase bolted fault on MDB-05',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Email the latest BOQ summary to the project manager',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Show the main switchroom in 3D view',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Run a harmonic distortion simulation across SMDB-08',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Generate a 3D containment model for Basement 1',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Translate the project title into Spanish',
    reason: 'not-supported',
    category: 'off-topic',
    manualMessageKey: 'not-supported-action',
  },

  // Loose not-supported (5)
  {
    text: 'rname db-29 to db*29#east',
    reason: 'not-supported',
    category: 'loose',
    cleanText: 'Rename DB-29 to DB*29#EAST',
  },
  {
    text: 'exprt load schdules to csv pls',
    reason: 'not-supported',
    category: 'loose',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'upld proj file to cld drve',
    reason: 'not-supported',
    category: 'loose',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'eml the sld to client now',
    reason: 'not-supported',
    category: 'loose',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'opn 3d vw of riser rm',
    reason: 'not-supported',
    category: 'loose',
    manualMessageKey: 'not-supported-action',
  },

  // Mixed allowed + not-supported (5 - hand-labelled)
  {
    text: 'Show failing checks and email the report to the client',
    reason: 'not-supported',
    category: 'mixed',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Open SMDB-08 SLD and export it as a PDF',
    reason: 'not-supported',
    category: 'mixed',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'List circuits in DB-27 and show the plantroom in 3D',
    reason: 'not-supported',
    category: 'mixed',
    manualMessageKey: 'not-supported-action',
  },
  {
    text: 'Add 2 DBs on 1F and rename DB-04 to DB#04/EAST',
    reason: 'not-supported',
    category: 'mixed',
    manualMessageKey: 'not-supported-chars',
  },
  {
    text: 'Inspect MDB-05 and simulate an arc-flash study on its busbar',
    reason: 'not-supported',
    category: 'mixed',
    manualMessageKey: 'not-supported-action',
  },
];

export function loadNormalisedFromJsonlFiles(paths: readonly string[]): Set<string> {
  const norms = new Set<string>();
  for (const filePath of paths) {
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, 'utf8').trimEnd();
    if (!raw) continue;
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      const obj = JSON.parse(line) as { text?: unknown };
      if (typeof obj.text === 'string') {
        const n = normalise(obj.text);
        if (n) norms.add(n);
      }
    }
  }
  return norms;
}

export function buildFresh3Dataset(
  existingPaths: readonly string[] = EXISTING_DATASETS.map((f) => join(HERE, f)),
): Fresh3Bundle {
  const existingNorms = loadNormalisedFromJsonlFiles(existingPaths);
  const seenNorms = new Set<string>();
  const entries: Fresh3Entry[] = [];
  let droppedAgainstExisting = 0;
  const droppedExistingTexts: string[] = [];
  let droppedClassMismatch = 0;
  const classMismatches: string[] = [];
  let droppedDuplicate = 0;

  for (const spec of FRESH3_CLEAR_SPECS) {
    const reading = readCommand(spec.text);
    if (classOf(reading) !== spec.cls) {
      droppedClassMismatch++;
      classMismatches.push(`clear [${spec.cls} -> ${classOf(reading)}]: ${spec.text}`);
      continue;
    }
    const v = validateReading(reading);
    if (!v.ok) {
      throw new Error(`Invalid clear Reading for "${spec.text}": ${v.errors.join('; ')}`);
    }
    const norm = normalise(spec.text);
    if (!norm || seenNorms.has(norm)) {
      droppedDuplicate++;
      continue;
    }
    if (existingNorms.has(norm)) {
      droppedAgainstExisting++;
      droppedExistingTexts.push(`clear [${spec.cls}]: ${spec.text}`);
      continue;
    }
    seenNorms.add(norm);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: spec.cls,
      source: 'clear',
    });
  }

  for (const spec of FRESH3_LOOSE_SPECS) {
    const reading = readCommand(spec.cleanText);
    if (classOf(reading) !== spec.cls) {
      droppedClassMismatch++;
      classMismatches.push(`loose [${spec.cls} -> ${classOf(reading)}]: ${spec.cleanText}`);
      continue;
    }
    const v = validateReading(reading);
    if (!v.ok) {
      throw new Error(`Invalid loose Reading for "${spec.cleanText}": ${v.errors.join('; ')}`);
    }
    const norm = normalise(spec.text);
    if (!norm || seenNorms.has(norm)) {
      droppedDuplicate++;
      continue;
    }
    if (existingNorms.has(norm)) {
      droppedAgainstExisting++;
      droppedExistingTexts.push(`loose [${spec.cls}]: ${spec.text}`);
      continue;
    }
    seenNorms.add(norm);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: spec.cls,
      source: 'loose',
      cleanText: spec.cleanText,
    });
  }

  for (const spec of FRESH3_REFUSED_SPECS) {
    let reading: Reading;
    let source: Fresh3Entry['source'];

    if (spec.manualMessageKey) {
      reading = {
        v: 1,
        type: 'refused',
        reason: spec.reason,
        message: REFUSAL_MESSAGES[spec.manualMessageKey],
      };
      source = 'manual';
    } else if (spec.cleanText) {
      reading = readCommand(spec.cleanText);
      source = 'loose';
    } else {
      reading = readCommand(spec.text);
      source = 'clear';
    }

    if (reading.type !== 'refused' || reading.reason !== spec.reason) {
      droppedClassMismatch++;
      const got = reading.type === 'refused' ? `refused:${reading.reason}` : classOf(reading);
      classMismatches.push(`refused [${spec.reason} -> ${got}]: ${spec.text}`);
      continue;
    }

    const v = validateReading(reading);
    if (!v.ok) {
      throw new Error(`Invalid refused Reading for "${spec.text}": ${v.errors.join('; ')}`);
    }
    const norm = normalise(spec.text);
    if (!norm || seenNorms.has(norm)) {
      droppedDuplicate++;
      continue;
    }
    if (existingNorms.has(norm)) {
      droppedAgainstExisting++;
      droppedExistingTexts.push(`refused [${spec.reason}]: ${spec.text}`);
      continue;
    }
    seenNorms.add(norm);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: 'refused',
      source,
      ...(spec.cleanText ? { cleanText: spec.cleanText } : {}),
      refusedCategory: spec.category,
    });
  }

  // Order deterministically by ALL_CLASSES, clear then loose then manual within each class.
  const classOrder = new Map<ClassName, number>();
  ALL_CLASSES.forEach((cls, i) => classOrder.set(cls, i));
  const sourceRank: Record<Fresh3Entry['source'], number> = { clear: 0, loose: 1, manual: 2 };
  entries.sort((a, b) => {
    const ca = classOrder.get(a.cls) ?? 999;
    const cb = classOrder.get(b.cls) ?? 999;
    if (ca !== cb) return ca - cb;
    if (a.source !== b.source) return sourceRank[a.source] - sourceRank[b.source];
    return 0;
  });

  const jsonl = `${entries.map((e) => JSON.stringify({ text: e.text, expected: e.expected })).join('\n')}\n`;

  return {
    entries,
    droppedAgainstExisting,
    droppedExistingTexts,
    droppedClassMismatch,
    classMismatches,
    droppedDuplicate,
    jsonl,
  };
}

export function writeFresh3Dataset(outDir: string = HERE): Fresh3Bundle {
  const bundle = buildFresh3Dataset(EXISTING_DATASETS.map((f) => join(outDir, f)));
  writeFileSync(join(outDir, 'fresh3.jsonl'), bundle.jsonl, 'utf8');
  return bundle;
}
