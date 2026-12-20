import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCommand } from './reading';
import type { Reading } from '../../src/assistant/reader';
import { normalise } from './normalise';
import { ALL_CLASSES, classOf, validateReading, type ClassName } from './validate';

const HERE = dirname(fileURLToPath(import.meta.url));

export interface FreshClearSpec {
  cls: ClassName;
  text: string;
}

export interface FreshLooseSpec {
  cls: ClassName;
  cleanText: string;
  text: string;
}

export interface FreshEntry {
  text: string;
  expected: Reading;
  cls: ClassName;
  source: 'clear' | 'loose';
  cleanText?: string;
}

export interface FreshBundle {
  entries: FreshEntry[];
  droppedAgainstTestset: number;
  droppedClassMismatch: number;
  droppedDuplicate: number;
  jsonl: string;
}

export const FRESH_CLEAR_SPECS: readonly FreshClearSpec[] = [
  // 1. setup.projectDetails (10)
  {
    cls: 'setup.projectDetails',
    text: 'Project: Harbor Gate Clinic, project number HG-204, plot 88B',
  },
  {
    cls: 'setup.projectDetails',
    text: 'New project Cedar Logistics Hub; client Meridian Holdings; consultant Apex MEP',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project name: Al Mina Cold Storage, contractor Gulf Electro-Mech',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Owner: Crescent Medical Group, consultant Vertex Engineering, plot no. 412',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project # LV-907; name: Marina Promenade Retail; contractor: Delta Electrics',
  },
  {
    cls: 'setup.projectDetails',
    text: 'New project: Oasis Primary School, plot # 19-A, owner Ministry of Works',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project no. 26-441, consultant: Horizon Partners, contractor: Atlas Contracting',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Client: Pearl Hospitality LLC, project name: Creekside Suites',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Plot number 73-C; owner: Summit Developments; project no. SD-118',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project: Industrial Bakery Annex, contractor: Voltline Services, consultant: Kestrel Design',
  },

  // 2. setup.building (10)
  {
    cls: 'setup.building',
    text: 'Add Tower East with B2, B1, ground, mezzanine, floors 1 to 6 and roof',
  },
  {
    cls: 'setup.building',
    text: 'Building Annex: basement, lower ground, ground floor, 1F, 2F and roof',
  },
  {
    cls: 'setup.building',
    text: 'Create Block D with ground, 1st to 4th floor and upper roof',
  },
  {
    cls: 'setup.building',
    text: 'Villa Palm has B1, GF, 1F, 2F and RF',
  },
  {
    cls: 'setup.building',
    text: 'Set up Wing South levels: B3 to B1, GF, M, 1F-3F, RF',
  },
  {
    cls: 'setup.building',
    text: 'New Podium Central with lower ground, ground, mezzanine and 1F to 3F',
  },
  {
    cls: 'setup.building',
    text: 'Tower Crescent floors: basement 2, basement 1, ground, floors 1 to 8, roof, upper roof',
  },
  {
    cls: 'setup.building',
    text: 'Block North: GF, 1F, 2F, 3F, 4F and RF',
  },
  {
    cls: 'setup.building',
    text: 'Add Building Utility with B1, ground floor and roof floor',
  },
  {
    cls: 'setup.building',
    text: 'Villa 14 with basement, ground, first floor, second floor and roof',
  },

  // 3. setup.boards (10)
  {
    cls: 'setup.boards',
    text: '1 MDB feeding 4 SMDBs each feeding 3 DBs',
  },
  {
    cls: 'setup.boards',
    text: 'Add 2 DBs per floor from 1F to 7F',
  },
  {
    cls: 'setup.boards',
    text: '1 EMDB feeding 2 ESMDBs and 1 EMCC',
  },
  {
    cls: 'setup.boards',
    text: 'Each SMDB has 4 final distribution boards',
  },
  {
    cls: 'setup.boards',
    text: '3 EDBs per ESMDB on B1, GF and 1F',
  },
  {
    cls: 'setup.boards',
    text: 'Create 2 motor control centres under MDB-01',
  },
  {
    cls: 'setup.boards',
    text: '1 sub-main board per floor, ground to 5F',
  },
  {
    cls: 'setup.boards',
    text: 'Add 1 MDB feeding 2 SMDBs and 2 MCCs',
  },
  {
    cls: 'setup.boards',
    text: 'Two emergency distribution boards fed from ESMDB-02',
  },
  {
    cls: 'setup.boards',
    text: 'Set up 1 DB per floor on GF, M, 1F and 2F',
  },

  // 4. setup.jobFolder (10)
  {
    cls: 'setup.jobFolder',
    text: 'Create job folder from Hospital Wing template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Make the job folder using High-Rise Residential',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Job folder template: Substation Package',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Set up Warehouse Fit-Out job folder',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Generate job folder with Clinic Standard template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Folder template: Data Hall Tier 3',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Build the job folder as Hotel Tower',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Job folder template School Campus',
  },
  {
    cls: 'setup.jobFolder',
    text: 'New Mall Retail folder template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Use the Villa Compound job folder template',
  },

  // 5. setup.rename.byLevel (10)
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all panels by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name the boards by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename SMDBs and DBs by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename emergency boards by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename DBs on 4F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all SMDBs in Tower East by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name the EDBs on B1 by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename panels in Block D by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename MCCs and EMCCs on roof by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all DBs in Podium Central by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name all SMDBs and EDBs on 2F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all MCCs in Wing South by floor',
  },

  // 6. setup.rename.number (10)
  {
    cls: 'setup.rename.number',
    text: 'Renumber all DBs from 1',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber SMDBs starting at 10',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number the EDBs from 5',
  },
  {
    cls: 'setup.rename.number',
    text: 'Re-number MCCs starting from 2',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber ESMDBs',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number all MDBs from 1',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber EMCCs starting at 3',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number final distribution boards from 11',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber sub-main boards starting from 4',
  },
  {
    cls: 'setup.rename.number',
    text: 'Re-number emergency distribution boards from 6',
  },

  // 7. setup.rename.one (10)
  {
    cls: 'setup.rename.one',
    text: 'Rename DB-07 to DB-CHILLER',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename panel SMDB-03 as SMDB-PODIUM-E',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call MCC-02 MCC-AHU-02',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename board EDB-GF-01 to EDB-LOBBY',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename MDB-01 to MDB-NORTH',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call panel EMDB-02 EMDB-GEN-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename DB-L4-02 as DB-PANTRY-4F',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename the board ESMDB-01 to ESMDB-LIFE-SAFETY',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call EMCC-01 EMCC-SMOKE-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename db 14 to DB-OFFICE-14',
  },

  // 8. goto (10)
  {
    cls: 'goto',
    text: 'Open SMDB-04',
  },
  {
    cls: 'goto',
    text: 'Go to single line diagram',
  },
  {
    cls: 'goto',
    text: 'Show bill of quantities',
  },
  {
    cls: 'goto',
    text: 'Jump to project settings',
  },
  {
    cls: 'goto',
    text: 'DB-09 load schedule',
  },
  {
    cls: 'goto',
    text: 'Take me to MCC-02 cad drawing',
  },
  {
    cls: 'goto',
    text: 'Show SLD for MDB-02',
  },
  {
    cls: 'goto',
    text: 'Open documents page',
  },
  {
    cls: 'goto',
    text: 'Open floor plan basement',
  },
  {
    cls: 'goto',
    text: 'Goto BOQ for SMDB-L3',
  },
  {
    cls: 'goto',
    text: 'Jump to EDB-05 load schedule',
  },
  {
    cls: 'goto',
    text: 'Take me to CAD floor plan podium',
  },

  // 9. question.list_panels (10)
  {
    cls: 'question.list_panels',
    text: 'What feeds DB-12?',
  },
  {
    cls: 'question.list_panels',
    text: 'Upstream of SMDB-05',
  },
  {
    cls: 'question.list_panels',
    text: 'Which DBs are on 4F?',
  },
  {
    cls: 'question.list_panels',
    text: 'List panels on B2',
  },
  {
    cls: 'question.list_panels',
    text: 'Show SMDBs on ground floor',
  },
  {
    cls: 'question.list_panels',
    text: 'What MCCs are on the roof?',
  },
  {
    cls: 'question.list_panels',
    text: 'List all panels',
  },
  {
    cls: 'question.list_panels',
    text: 'How many boards are there?',
  },
  {
    cls: 'question.list_panels',
    text: 'Which panels have loading over 85%?',
  },
  {
    cls: 'question.list_panels',
    text: 'Show SMDBs with fault current above 25 kA',
  },
  {
    cls: 'question.list_panels',
    text: 'Find all EDBs on mezzanine',
  },
  {
    cls: 'question.list_panels',
    text: 'Which board feeds MCC-04?',
  },
  {
    cls: 'question.list_panels',
    text: 'Show all boards on 6F',
  },

  // 10. question.get_panel (10)
  {
    cls: 'question.get_panel',
    text: 'Details of DB-08',
  },
  {
    cls: 'question.get_panel',
    text: 'Tell me about SMDB-L2',
  },
  {
    cls: 'question.get_panel',
    text: 'Info on MCC-03',
  },
  {
    cls: 'question.get_panel',
    text: 'Inspect EMDB-01',
  },
  {
    cls: 'question.get_panel',
    text: 'Describe EDB-04',
  },
  {
    cls: 'question.get_panel',
    text: 'About MDB-02',
  },
  {
    cls: 'question.get_panel',
    text: 'Circuits on DB-GF-02',
  },
  {
    cls: 'question.get_panel',
    text: 'Show circuits of SMDB-06',
  },
  {
    cls: 'question.get_panel',
    text: 'What are the circuits in EDB-11?',
  },
  {
    cls: 'question.get_panel',
    text: 'Circuits for EMCC-02',
  },

  // 11. question.circuit_results (10)
  {
    cls: 'question.circuit_results',
    text: 'Which cables have voltage drop over 3.5%?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show circuits exceeding the voltage drop limit',
  },
  {
    cls: 'question.circuit_results',
    text: 'List feeders with loading above 80% in SMDB-03',
  },
  {
    cls: 'question.circuit_results',
    text: 'Any circuits with current greater than 125 A?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Find cables with fault level below 6 kA',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which circuits in DB-09 have vd above 2.5%?',
  },
  {
    cls: 'question.circuit_results',
    text: 'List circuits in SMDB-04',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show feeders over the loading limit in MDB-01',
  },
  {
    cls: 'question.circuit_results',
    text: 'Circuits with current under 16 amps in DB-11',
  },
  {
    cls: 'question.circuit_results',
    text: 'List circuits on MCC-04',
  },

  // 12. question.project_summary (10)
  {
    cls: 'question.project_summary',
    text: 'What is the total connected load?',
  },
  {
    cls: 'question.project_summary',
    text: 'Show project summary',
  },
  {
    cls: 'question.project_summary',
    text: 'What is our maximum demand?',
  },
  {
    cls: 'question.project_summary',
    text: 'Give me the total demand',
  },
  {
    cls: 'question.project_summary',
    text: 'Can I see the max demand?',
  },
  {
    cls: 'question.project_summary',
    text: 'Project summary please',
  },
  {
    cls: 'question.project_summary',
    text: 'Connected load for this project',
  },
  {
    cls: 'question.project_summary',
    text: 'What is the max demand right now?',
  },
  {
    cls: 'question.project_summary',
    text: 'Show total connected load',
  },
  {
    cls: 'question.project_summary',
    text: 'Show total demand for the building',
  },

  // 13. question.run_checks (10)
  {
    cls: 'question.run_checks',
    text: 'Which checks are failing?',
  },
  {
    cls: 'question.run_checks',
    text: 'Are there any failures?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show failed checks',
  },
  {
    cls: 'question.run_checks',
    text: 'List failures',
  },
  {
    cls: 'question.run_checks',
    text: 'Are there any warnings?',
  },
  {
    cls: 'question.run_checks',
    text: 'What needs checking?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show warnings',
  },
  {
    cls: 'question.run_checks',
    text: 'Run compliance checks',
  },
  {
    cls: 'question.run_checks',
    text: 'Check project',
  },
  {
    cls: 'question.run_checks',
    text: 'Run all checks',
  },
  {
    cls: 'question.run_checks',
    text: 'Is anything failing right now?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show any failing checks in the model',
  },

  // 14. question.list_changes (10)
  {
    cls: 'question.list_changes',
    text: 'What changed today?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show changes from yesterday',
  },
  {
    cls: 'question.list_changes',
    text: 'List changes this week',
  },
  {
    cls: 'question.list_changes',
    text: 'Any recent changes?',
  },
  {
    cls: 'question.list_changes',
    text: 'Which items changed yesterday?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show all changes today',
  },
  {
    cls: 'question.list_changes',
    text: 'What changed in the past week?',
  },
  {
    cls: 'question.list_changes',
    text: 'List recent changes',
  },
  {
    cls: 'question.list_changes',
    text: 'Any changes today?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show what changed',
  },
  {
    cls: 'question.list_changes',
    text: 'Which panels changed in the last week?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show recent changes from yesterday',
  },

  // 15. refused (10: 3 engineering-value, 3 edit, 2 too-many, 2 not-supported)
  {
    cls: 'refused',
    text: 'Size the feeder cable as 4C 150 mm2 for SMDB-04',
  },
  {
    cls: 'refused',
    text: 'Put a 250A MCCB on MDB-02',
  },
  {
    cls: 'refused',
    text: 'Set load of 42 kW on DB-09',
  },
  {
    cls: 'refused',
    text: 'Delete DB-12 from the schedule',
  },
  {
    cls: 'refused',
    text: 'Move SMDB-04 to the second floor',
  },
  {
    cls: 'refused',
    text: 'Replace MCC-01 with a new panel',
  },
  {
    cls: 'refused',
    text: 'Add 65 DBs',
  },
  {
    cls: 'refused',
    text: '1 MDB feeding 55 SMDBs',
  },
  {
    cls: 'refused',
    text: 'Rename DB-05 to DB/05&EAST',
  },
  {
    cls: 'refused',
    text: 'Rename SMDB-02 to SMDB-TOWER-NORTH-PODIUM-DISTRIBUTION-BOARD-02',
  },
];

export const FRESH_LOOSE_SPECS: readonly FreshLooseSpec[] = [
  // 1. setup.projectDetails (5)
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project: Falcon Tech Park, project number FT-309',
    text: 'projct Falcon Tech Park, proj no FT-309',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Client: Coral Properties, consultant: Beacon MEP',
    text: 'clinet Coral Properties, consutant Beacon MEP',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project name: Silverline Depot, plot 55D',
    text: 'proj name Silverline Depot, plot 55D pls',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Contractor: Prime Power Works, owner: Al Noor Trust',
    text: 'contractr Prime Power Works, owner Al Noor Trust',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'New project: Westgate Mall, project no. WM-88',
    text: 'new proj Westgate Mall, proj no WM-88',
  },

  // 2. setup.building (5)
  {
    cls: 'setup.building',
    cleanText: 'Add Tower West with B1, ground, 1F to 5F and roof',
    text: 'ad Tower West w/ B1, grnd, 1F to 5F & rof',
  },
  {
    cls: 'setup.building',
    cleanText: 'Block B: basement, ground floor, 1F, 2F and roof',
    text: 'Block B bsmt grnd flr 1F 2F rf pls',
  },
  {
    cls: 'setup.building',
    cleanText: 'Create Villa Horizon with ground, mezzanine and 1F to 2F',
    text: 'craete Villa Horizon w/ grnd, mezz & 1F-2F',
  },
  {
    cls: 'setup.building',
    cleanText: 'Building Core has B2, B1, GF, 1F, 2F and RF',
    text: 'Building Core B2 B1 GF 1F 2F RF',
  },
  {
    cls: 'setup.building',
    cleanText: 'Wing North levels: GF, 1F to 4F and upper roof',
    text: 'Wing North lvls GF, 1F to 4F, urf pls',
  },

  // 3. setup.boards (5)
  {
    cls: 'setup.boards',
    cleanText: '1 MDB feeding 3 SMDBs',
    text: '1 MDB feedng 3 nos SMDBs',
  },
  {
    cls: 'setup.boards',
    cleanText: '2 DBs per floor from 1F to 6F',
    text: '2 nos DBs /floor 1F to 6F pls',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Each SMDB feeds 5 DBs',
    text: 'each SMDB fds 5 nos DBs',
  },
  {
    cls: 'setup.boards',
    cleanText: '1 EMDB feeding 2 ESMDBs',
    text: 'pls add 1 EMDB feedng 2 ESMDBs',
  },
  {
    cls: 'setup.boards',
    cleanText: '3 DBs under SMDB-04',
    text: '3 nos DBs undr SMDB-04 pls',
  },

  // 4. setup.jobFolder (5)
  {
    cls: 'setup.jobFolder',
    cleanText: 'Create job folder from Airport Concourse template',
    text: 'craete job foldr frm Airport Concourse templat',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Job folder template: Logistics Park',
    text: 'job foldr templat Logistics Park pls',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Make job folder using Medical Lab',
    text: 'make job foldr usng Medical Lab',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Set up Cold Store job folder',
    text: 'stup Cold Store job foldr pls',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Generate job folder with Office Fit-Out template',
    text: 'genrate job foldr w/ Office Fit-Out templat',
  },

  // 5. setup.rename.byLevel (5)
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename all panels by level',
    text: 'renmae all panles by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename DBs on 2F by floor',
    text: 'renmae DBs on 2F by flr pls',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename SMDBs in Tower West by level',
    text: 'renmae SMDBs in Tower West by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename emergency boards by level',
    text: 'renmae emrgency baords by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Name all DBs and EDBs by floor',
    text: 'name DBs & EDBs by flr pls',
  },

  // 6. setup.rename.number (5)
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber DBs from 1',
    text: 'renumbr DBs frm 1 pls',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber SMDBs starting at 7',
    text: 'renumbr SMDBs startng at 7',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Number MCCs from 3',
    text: 'numbr MCCs frm 3',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber EDBs starting from 12',
    text: 'renumbr EDBs frm 12 pls',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber ESMDBs from 2',
    text: 're-numbr ESMDBs frm 2',
  },

  // 7. setup.rename.one (5)
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename DB-06 to DB-PUMP',
    text: 'renmae DB-06 to DB-PUMP pls',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename SMDB-08 to SMDB-ROOF',
    text: 'renmae panl SMDB-08 -> SMDB-ROOF',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Call MCC-03 MCC-COOLING',
    text: 'cal MCC-03 MCC-COOLING pls',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename EDB-02 to EDB-STAIR-B',
    text: 'renmae brd EDB-02 as EDB-STAIR-B',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename MDB-03 to MDB-WEST',
    text: 'pls renmae MDB-03 to MDB-WEST',
  },

  // 8. goto (5)
  {
    cls: 'goto',
    cleanText: 'Open DB-15 load schedule',
    text: 'opn DB-15 load scheudle',
  },
  {
    cls: 'goto',
    cleanText: 'Go to single line diagram',
    text: 'gotto singl line daigram',
  },
  {
    cls: 'goto',
    cleanText: 'Show project settings',
    text: 'shw projct setings pls',
  },
  {
    cls: 'goto',
    cleanText: 'Open SMDB-07 cad drawing',
    text: 'opn SMDB-07 cad drawng',
  },
  {
    cls: 'goto',
    cleanText: 'Show bill of quantities',
    text: 'shw boq pls',
  },

  // 9. question.list_panels (5)
  {
    cls: 'question.list_panels',
    cleanText: 'What feeds DB-16?',
    text: 'whats feedng DB-16?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Which DBs are on 3F?',
    text: 'whch DBs on 3F?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'List all panels',
    text: 'lst all panles pls',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Upstream of SMDB-09',
    text: 'upstrem of SMDB-09?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Which panels have loading over 90%?',
    text: 'panles w/ laoding > 90%?',
  },

  // 10. question.get_panel (5)
  {
    cls: 'question.get_panel',
    cleanText: 'Details of SMDB-10',
    text: 'detials of SMDB-10 pls',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Inspect DB-13',
    text: 'inspct DB-13',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Tell me about MCC-05',
    text: 'abt MCC-05 pls',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Describe EDB-09',
    text: 'descrbe EDB-09',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Circuits on DB-18',
    text: 'circuts on DB-18 pls',
  },

  // 11. question.circuit_results (5)
  {
    cls: 'question.circuit_results',
    cleanText: 'Which cables have voltage drop over 4%?',
    text: 'cabls w/ volatge drop > 4%?',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Show circuits exceeding the voltage drop limit',
    text: 'shw circuts ovr vd limit',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'List feeders with loading above 75% in SMDB-07',
    text: 'feders w/ laoding > 75% in SMDB-07',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'List circuits in DB-14',
    text: 'lst circuts in DB-14 pls',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Circuits with current over 63 A in SMDB-08',
    text: 'circuts > 63 A in SMDB-08?',
  },

  // 12. question.project_summary (5)
  {
    cls: 'question.project_summary',
    cleanText: 'Show project summary',
    text: 'projct sumary pls',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'What is the maximum demand?',
    text: 'maxmum demnd?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'What is the total connected load?',
    text: 'totl conected load?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show max demand',
    text: 'shw max dem pls',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show total demand',
    text: 'totl demnd pls',
  },

  // 13. question.run_checks (5)
  {
    cls: 'question.run_checks',
    cleanText: 'Which checks are failing?',
    text: 'whch cheks r failng?',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Show warnings',
    text: 'shw warnigs pls',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Run compliance checks',
    text: 'run complince cheks',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Any failures?',
    text: 'any failurs?',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'What needs checking?',
    text: 'wht needs cheking?',
  },

  // 14. question.list_changes (5)
  {
    cls: 'question.list_changes',
    cleanText: 'What changed today?',
    text: 'wht chgd tday?',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Show changes from yesterday',
    text: 'shw chages frm yestrday',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'List changes this week',
    text: 'lst chages ths week pls',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Any recent changes?',
    text: 'any recnt chages?',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Show all changes today',
    text: 'shw chages today pls',
  },

  // 15. refused (5: 2 engineering-value, 1 edit, 1 too-many, 1 not-supported)
  {
    cls: 'refused',
    cleanText: 'Use 4C 95 sqmm cable for SMDB-03',
    text: 'use 4C 95 sqmm cabl for SMDB-03 pls',
  },
  {
    cls: 'refused',
    cleanText: 'Pick a 63 amps breaker for DB-11',
    text: 'pick a 63 amps brkr for DB-11',
  },
  {
    cls: 'refused',
    cleanText: 'Delete EDB-07',
    text: 'delte EDB-07 pls',
  },
  {
    cls: 'refused',
    cleanText: 'Create 80 DBs',
    text: 'craete 80 dbs pls',
  },
  {
    cls: 'refused',
    cleanText: 'Rename DB-08 to DB@KITCHEN',
    text: 'renmae DB-08 to DB@KITCHEN',
  },
];

function loadNormalisedTestset(testsetPath: string): Set<string> {
  const raw = readFileSync(testsetPath, 'utf8').trimEnd();
  const norms = new Set<string>();
  if (!raw) return norms;
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const obj = JSON.parse(trimmed) as { text?: unknown };
    if (typeof obj.text === 'string') {
      norms.add(normalise(obj.text));
    }
  }
  return norms;
}

export function buildFreshDataset(testsetPath: string = join(HERE, 'testset.jsonl')): FreshBundle {
  const testsetNorms = loadNormalisedTestset(testsetPath);
  const seenNorms = new Set<string>();
  const entries: FreshEntry[] = [];
  let droppedAgainstTestset = 0;
  let droppedClassMismatch = 0;
  let droppedDuplicate = 0;

  const clearTarget = 10;
  const looseTarget = 5;
  const clearCounts = new Map<ClassName, number>();
  const looseCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) {
    clearCounts.set(cls, 0);
    looseCounts.set(cls, 0);
  }

  for (const spec of FRESH_CLEAR_SPECS) {
    if ((clearCounts.get(spec.cls) ?? 0) >= clearTarget) continue;
    const reading = readCommand(spec.text);
    if (classOf(reading) !== spec.cls) {
      droppedClassMismatch++;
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
    if (testsetNorms.has(norm)) {
      droppedAgainstTestset++;
      continue;
    }
    seenNorms.add(norm);
    clearCounts.set(spec.cls, (clearCounts.get(spec.cls) ?? 0) + 1);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: spec.cls,
      source: 'clear',
    });
  }

  for (const spec of FRESH_LOOSE_SPECS) {
    if ((looseCounts.get(spec.cls) ?? 0) >= looseTarget) continue;
    const reading = readCommand(spec.cleanText);
    if (classOf(reading) !== spec.cls) {
      droppedClassMismatch++;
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
    if (testsetNorms.has(norm)) {
      droppedAgainstTestset++;
      continue;
    }
    seenNorms.add(norm);
    looseCounts.set(spec.cls, (looseCounts.get(spec.cls) ?? 0) + 1);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: spec.cls,
      source: 'loose',
      cleanText: spec.cleanText,
    });
  }

  // Order deterministically by ALL_CLASSES, clear then loose within each class.
  const classOrder = new Map<ClassName, number>();
  ALL_CLASSES.forEach((cls, i) => classOrder.set(cls, i));
  entries.sort((a, b) => {
    const ca = classOrder.get(a.cls) ?? 999;
    const cb = classOrder.get(b.cls) ?? 999;
    if (ca !== cb) return ca - cb;
    if (a.source !== b.source) return a.source === 'clear' ? -1 : 1;
    return 0;
  });

  const jsonl = `${entries.map((e) => JSON.stringify({ text: e.text, expected: e.expected })).join('\n')}\n`;

  return {
    entries,
    droppedAgainstTestset,
    droppedClassMismatch,
    droppedDuplicate,
    jsonl,
  };
}

export function writeFreshDataset(outDir: string = HERE): FreshBundle {
  const bundle = buildFreshDataset(join(outDir, 'testset.jsonl'));
  writeFileSync(join(outDir, 'fresh.jsonl'), bundle.jsonl, 'utf8');
  return bundle;
}
