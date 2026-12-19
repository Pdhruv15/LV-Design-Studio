import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCommand } from './reading';
import type { Reading } from '../../src/assistant/reader';
import { normalise } from './normalise';
import { ALL_CLASSES, classOf, validateReading, type ClassName } from './validate';

const HERE = dirname(fileURLToPath(import.meta.url));

export const EXISTING_DATASETS = [
  'testset.jsonl',
  'fresh.jsonl',
  'train.jsonl',
  'valid.jsonl',
] as const;

export interface Fresh2ClearSpec {
  cls: ClassName;
  text: string;
}

export interface Fresh2LooseSpec {
  cls: ClassName;
  cleanText: string;
  text: string;
}

export interface Fresh2Entry {
  text: string;
  expected: Reading;
  cls: ClassName;
  source: 'clear' | 'loose';
  cleanText?: string;
}

export interface Fresh2Bundle {
  entries: Fresh2Entry[];
  droppedAgainstExisting: number;
  droppedExistingTexts: string[];
  droppedClassMismatch: number;
  classMismatches: string[];
  droppedDuplicate: number;
  jsonl: string;
}

export const FRESH2_CLEAR_SPECS: readonly Fresh2ClearSpec[] = [
  // 1. setup.projectDetails (10)
  {
    cls: 'setup.projectDetails',
    text: 'Project: Kestrel Marina Hotel, project number KM-308, plot 142-B',
  },
  {
    cls: 'setup.projectDetails',
    text: 'New project Banyan Civic Library; client Municipality Estates; consultant Oriole MEP',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project name: Dune Valley Polyclinic, contractor Redstone Electromechanical',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Owner: Saltmarsh Cold Storage Co, consultant Beacon Building Services, plot no. 517',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project # CF-619; name: Copperfield Data Hall; contractor: Spire Power Works',
  },
  {
    cls: 'setup.projectDetails',
    text: 'New project: Saffron Gate Residences, plot # 29-D, owner Albatross Properties',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project no. 27-814, consultant: Stratus Engineering Group, contractor: Ironbark Contracting',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Client: Osprey Aviation Authority, project name: Hangar Four Annex',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Plot number 84-F; owner: Tamarind Leisure Trust; project no. TL-405',
  },
  {
    cls: 'setup.projectDetails',
    text: 'Project: Lantern Wharf Offices, contractor: Gridline Technical, consultant: Rowan Associates',
  },

  // 2. setup.building (10)
  {
    cls: 'setup.building',
    text: 'Add Tower Falcon with B2, B1, ground, mezzanine, floors 1 to 9 and roof',
  },
  {
    cls: 'setup.building',
    text: 'Building Foundry: basement, lower ground, ground floor, 1F, 2F, 3F and roof',
  },
  {
    cls: 'setup.building',
    text: 'Create Block Amber with ground, 1st to 5th floor and upper roof',
  },
  {
    cls: 'setup.building',
    text: 'Villa Coral has B1, GF, 1F, 2F, 3F and RF',
  },
  {
    cls: 'setup.building',
    text: 'Set up Wing Cobalt levels: B3 to B1, GF, M, 1F-4F, RF',
  },
  {
    cls: 'setup.building',
    text: 'New Podium Terrace with lower ground, ground, mezzanine and 1F to 4F',
  },
  {
    cls: 'setup.building',
    text: 'Tower Sapphire floors: basement 2, basement 1, ground, floors 1 to 11, roof, upper roof',
  },
  {
    cls: 'setup.building',
    text: 'Block Cedar: GF, 1F, 2F, 3F, 4F, 5F and RF',
  },
  {
    cls: 'setup.building',
    text: 'Add Building Substation with B1, ground floor, 1F and roof floor',
  },
  {
    cls: 'setup.building',
    text: 'Villa Acacia with basement, ground, first floor, second floor and upper roof',
  },

  // 3. setup.boards (10)
  {
    cls: 'setup.boards',
    text: '1 MDB feeding 5 SMDBs each feeding 2 DBs',
  },
  {
    cls: 'setup.boards',
    text: 'Add 3 DBs per floor from 2F to 8F',
  },
  {
    cls: 'setup.boards',
    text: '1 EMDB feeding 3 ESMDBs and 2 EMCCs',
  },
  {
    cls: 'setup.boards',
    text: 'Each SMDB has 5 final distribution boards',
  },
  {
    cls: 'setup.boards',
    text: '2 EDBs per ESMDB on LG, GF and 2F',
  },
  {
    cls: 'setup.boards',
    text: 'Create 3 motor control centres under MDB-02',
  },
  {
    cls: 'setup.boards',
    text: '2 sub-main boards per floor, 1F to 6F',
  },
  {
    cls: 'setup.boards',
    text: 'Add 1 MDB feeding 3 SMDBs and 3 MCCs',
  },
  {
    cls: 'setup.boards',
    text: 'Four emergency distribution boards fed from ESMDB-03',
  },
  {
    cls: 'setup.boards',
    text: 'Add 2 DBs per floor on B2, B1 and RF',
  },

  // 4. setup.jobFolder (10)
  {
    cls: 'setup.jobFolder',
    text: 'Create job folder from Healthcare MEP',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Set up the job folder using Hospitality Tower template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Job folder template: Industrial Warehouse',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Use the Civic Infrastructure job folder',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Generate job folder with Airport Terminal',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Build the Retail Mall folder template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'New job folder as Campus Lab',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Folder template: District Cooling',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Make the Marine Berth job folder template',
  },
  {
    cls: 'setup.jobFolder',
    text: 'Setup job folder from Residential Compound',
  },

  // 5. setup.rename.byLevel (10)
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all boards on 4F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name all SMDBs in Tower Falcon by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename DBs and EDBs on 2F by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename emergency panels in Block Amber by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name MCCs on B2 by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename all panels in Wing Cobalt by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename ESMDBs on lower ground by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Name the MDBs and SMDBs in Podium Terrace by floor',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename EDBs on upper roof by level',
  },
  {
    cls: 'setup.rename.byLevel',
    text: 'Rename final distribution boards in Villa Coral by floor',
  },

  // 6. setup.rename.number (10)
  {
    cls: 'setup.rename.number',
    text: 'Renumber DBs starting at 11',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number the SMDBs from 7',
  },
  {
    cls: 'setup.rename.number',
    text: 'Re-number EDBs starting from 4',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber all MCCs from 8',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number EMDBs starting at 3',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber ESMDBs from 14',
  },
  {
    cls: 'setup.rename.number',
    text: 'Re-number EMCCs starting from 6',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number all MDBs from 4',
  },
  {
    cls: 'setup.rename.number',
    text: 'Renumber final distribution boards from 15',
  },
  {
    cls: 'setup.rename.number',
    text: 'Number sub-main distribution boards starting at 9',
  },

  // 7. setup.rename.one (10)
  {
    cls: 'setup.rename.one',
    text: 'Rename DB-12 to DB-LAUNDRY',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename SMDB-06 as SMDB-CHILLER',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call MCC-04 MCC-AHU-02',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename panel EDB-07 to EDB-STAIR-N',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call board MDB-03 MDB-WEST-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename DB-09 to DB-CAFE-GF',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename ESMDB-04 as ESMDB-LIFE-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Call EMCC-02 EMCC-SMOKE-01',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename board DB-15 to DB-GYM-3F',
  },
  {
    cls: 'setup.rename.one',
    text: 'Rename SMDB-11 to SMDB-PARKING-B2',
  },

  // 8. goto (10)
  {
    cls: 'goto',
    text: 'Open DB-23 load schedule',
  },
  {
    cls: 'goto',
    text: 'Go to SMDB-06 single line diagram',
  },
  {
    cls: 'goto',
    text: 'Jump to the floor plan for Wing Cobalt',
  },
  {
    cls: 'goto',
    text: 'Take me to bill of quantities',
  },
  {
    cls: 'goto',
    text: 'Show project settings for this job',
  },
  {
    cls: 'goto',
    text: 'Open MCC-04 schedule',
  },
  {
    cls: 'goto',
    text: 'EDB-07 single-line diagram',
  },
  {
    cls: 'goto',
    text: 'Go to documents for Tower Falcon',
  },
  {
    cls: 'goto',
    text: 'Show CAD drawings for Block Amber',
  },
  {
    cls: 'goto',
    text: 'Jump to ESMDB-04 load schedules',
  },

  // 9. question.list_panels (10)
  {
    cls: 'question.list_panels',
    text: 'What feeds DB-23?',
  },
  {
    cls: 'question.list_panels',
    text: 'Which board feeds EDB-07?',
  },
  {
    cls: 'question.list_panels',
    text: 'Upstream of SMDB-06',
  },
  {
    cls: 'question.list_panels',
    text: 'Which DBs are on 5F?',
  },
  {
    cls: 'question.list_panels',
    text: 'List panels on lower ground',
  },
  {
    cls: 'question.list_panels',
    text: 'Show SMDBs on mezzanine',
  },
  {
    cls: 'question.list_panels',
    text: 'Find EDBs on upper roof',
  },
  {
    cls: 'question.list_panels',
    text: 'Which SMDBs have loading above 78%?',
  },
  {
    cls: 'question.list_panels',
    text: 'Show boards with voltage drop over 3.5%',
  },
  {
    cls: 'question.list_panels',
    text: 'Parent of MCC-04',
  },

  // 10. question.get_panel (10)
  {
    cls: 'question.get_panel',
    text: 'Details of SMDB-06',
  },
  {
    cls: 'question.get_panel',
    text: 'Tell me about DB-14',
  },
  {
    cls: 'question.get_panel',
    text: 'Info on MCC-04',
  },
  {
    cls: 'question.get_panel',
    text: 'Inspect EMDB-02',
  },
  {
    cls: 'question.get_panel',
    text: 'Describe EDB-07',
  },
  {
    cls: 'question.get_panel',
    text: 'About MDB-03',
  },
  {
    cls: 'question.get_panel',
    text: 'Show circuits of DB-24',
  },
  {
    cls: 'question.get_panel',
    text: 'Circuits in SMDB-11',
  },
  {
    cls: 'question.get_panel',
    text: 'What are the circuits on ESMDB-04?',
  },
  {
    cls: 'question.get_panel',
    text: 'Details for EMCC-02',
  },

  // 11. question.circuit_results (10)
  {
    cls: 'question.circuit_results',
    text: 'List circuits in DB-12',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which cables have voltage drop over 3.2%?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show circuits exceeding the voltage drop limit in SMDB-06',
  },
  {
    cls: 'question.circuit_results',
    text: 'Feeders with loading above 82%',
  },
  {
    cls: 'question.circuit_results',
    text: 'Cables above 4.2% voltage drop in DB-14',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which circuits have current over 80A?',
  },
  {
    cls: 'question.circuit_results',
    text: 'Show feeders with fault level above 18 kA',
  },
  {
    cls: 'question.circuit_results',
    text: 'Circuits below 15% loading in DB-09',
  },
  {
    cls: 'question.circuit_results',
    text: 'Which cables are over the vd limit on MDB-03?',
  },
  {
    cls: 'question.circuit_results',
    text: 'List circuits for EDB-07',
  },

  // 12. question.project_summary (10)
  {
    cls: 'question.project_summary',
    text: 'What is our total connected load across the job?',
  },
  {
    cls: 'question.project_summary',
    text: 'Could you show the project summary right now?',
  },
  {
    cls: 'question.project_summary',
    text: 'Report the maximum demand for this building',
  },
  {
    cls: 'question.project_summary',
    text: 'What is the overall max demand figure?',
  },
  {
    cls: 'question.project_summary',
    text: 'Give me the total demand for the site',
  },
  {
    cls: 'question.project_summary',
    text: 'Please pull up the project summary',
  },
  {
    cls: 'question.project_summary',
    text: 'Tell me the connected load for the whole site',
  },
  {
    cls: 'question.project_summary',
    text: 'How high is our maximum demand right now?',
  },
  {
    cls: 'question.project_summary',
    text: 'Check the total connected load figure',
  },
  {
    cls: 'question.project_summary',
    text: 'Give me a quick project summary please',
  },

  // 13. question.run_checks (10)
  {
    cls: 'question.run_checks',
    text: 'Is anything failing across the design?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show any failed checks right now',
  },
  {
    cls: 'question.run_checks',
    text: 'Which checks are failing at the moment?',
  },
  {
    cls: 'question.run_checks',
    text: 'Are there any warnings left to review?',
  },
  {
    cls: 'question.run_checks',
    text: 'What needs checking across the whole building?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show failures right now please',
  },
  {
    cls: 'question.run_checks',
    text: 'List warnings for the current job',
  },
  {
    cls: 'question.run_checks',
    text: 'Are there any failures in this calculation?',
  },
  {
    cls: 'question.run_checks',
    text: 'Is anything to check on the boards today?',
  },
  {
    cls: 'question.run_checks',
    text: 'Show me failing checks on this job',
  },

  // 14. question.list_changes (10)
  {
    cls: 'question.list_changes',
    text: 'What changed on the job today?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show all changes recorded yesterday',
  },
  {
    cls: 'question.list_changes',
    text: 'List all changes made this week',
  },
  {
    cls: 'question.list_changes',
    text: 'Are there any changes from today?',
  },
  {
    cls: 'question.list_changes',
    text: 'Which panels changed yesterday afternoon?',
  },
  {
    cls: 'question.list_changes',
    text: 'Show recent changes over the past week',
  },
  {
    cls: 'question.list_changes',
    text: 'What has changed in this file?',
  },
  {
    cls: 'question.list_changes',
    text: 'List any recent changes on the project',
  },
  {
    cls: 'question.list_changes',
    text: 'Show me what changed last week',
  },
  {
    cls: 'question.list_changes',
    text: 'Which changes happened today?',
  },

  // 15. refused (10: 3 engineering-value, 3 edit, 2 too-many, 2 not-supported)
  {
    cls: 'refused',
    text: 'Size the feeder to SMDB-06 with 4C x 150 mm2 copper',
  },
  {
    cls: 'refused',
    text: 'Use a 400A MCCB on the incomer of MDB-03',
  },
  {
    cls: 'refused',
    text: 'Assign a load of 95 kVA to chiller circuit C4',
  },
  {
    cls: 'refused',
    text: 'Delete DB-14 from the third floor',
  },
  {
    cls: 'refused',
    text: 'Move SMDB-06 to the basement plant room',
  },
  {
    cls: 'refused',
    text: 'Replace MCC-04 with a larger switchboard',
  },
  {
    cls: 'refused',
    text: 'Add 64 DBs under SMDB-06',
  },
  {
    cls: 'refused',
    text: 'Create 58 SMDBs under MDB-03',
  },
  {
    cls: 'refused',
    text: 'Rename DB-14 to DB/14$WEST',
  },
  {
    cls: 'refused',
    text: 'Rename SMDB-08 to SMDB-EAST-PODIUM-MECHANICAL-PLANT-DISTRIBUTION-01',
  },
];

export const FRESH2_LOOSE_SPECS: readonly Fresh2LooseSpec[] = [
  // 1. setup.projectDetails (5)
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project: Juniper Research Park, project number JR-512, plot 63B',
    text: 'proj Juniper Research Park, proj no JR-512, plt 63B',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'New project: Pelagic Freight Hub, owner: Harborline Logistics',
    text: 'nw proj Pelagic Freight Hub, ownr Harborline Logistics',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Consultant: Finch MEP Partners, contractor: Solis Electrical',
    text: 'cnsltnt Finch MEP Partners, cntrctr Solis Electrical',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project name: Maple Grove School, plot no. 91-E',
    text: 'prj name Maple Grove School, plot# 91-E',
  },
  {
    cls: 'setup.projectDetails',
    cleanText: 'Project no. 28-304, client: Verbena Healthcare, contractor: Cairn Power',
    text: 'proj # 28-304, clnt Verbena Healthcare, contrctr Cairn Power',
  },

  // 2. setup.building (5)
  {
    cls: 'setup.building',
    cleanText: 'Add Tower Quartz with B1, GF, 1F, 2F, 3F and RF',
    text: 'ad Tower Quartz w/ b1 gf 1f 2f 3f rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Building Annex B: ground, mezzanine, 1F to 4F and roof',
    text: 'Building Annex B: gnd, mezz, 1f-4f & rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Create Block Garnet with B2, B1, GF, 1F, 2F and RF',
    text: 'mk Block Garnet w/ b2 b1 gf 1f 2f rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Villa Olive has GF, 1F, 2F and roof',
    text: 'Villa Olive hs gf 1f 2f + rf',
  },
  {
    cls: 'setup.building',
    cleanText: 'Set up Wing Ivory levels: LG, GF, 1F to 5F and URF',
    text: 'setup Wing Ivory lvls lg gf 1f-5f urf',
  },

  // 3. setup.boards (5)
  {
    cls: 'setup.boards',
    cleanText: '1 MDB feeding 4 SMDBs each feeding 2 DBs',
    text: '1 mdb -> 4 smdbs each w/ 2 dbs',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Add 2 DBs per floor from 1F to 6F',
    text: 'ad 2 dbs/flr 1f-6f',
  },
  {
    cls: 'setup.boards',
    cleanText: '1 EMDB feeding 2 ESMDBs and 2 EMCCs',
    text: '1 emdb fedng 2 esmdbs + 2 emccs',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Create 2 MCCs under MDB-03',
    text: 'add 2 mccs undr mdb-03 pls',
  },
  {
    cls: 'setup.boards',
    cleanText: 'Add 3 EDBs per floor on GF, 1F and 2F',
    text: 'ad 3 edbs/flr on gf 1f & 2f',
  },

  // 4. setup.jobFolder (5)
  {
    cls: 'setup.jobFolder',
    cleanText: 'Create job folder from Clinic Standard',
    text: 'mk job fldr frm Clinic Standard',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Job folder template: Transit Depot',
    text: 'job fldr tmpl: Transit Depot',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Use the Cold Chain job folder',
    text: 'use Cold Chain job fldr pls',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Set up job folder with Data Campus',
    text: 'setup job foldr w/ Data Campus',
  },
  {
    cls: 'setup.jobFolder',
    cleanText: 'Generate job folder using Civic Hall',
    text: 'gen job fldr usng Civic Hall',
  },

  // 5. setup.rename.byLevel (5)
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename all panels by level',
    text: 'rname all pnls by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename SMDBs on 3F by level',
    text: 'renm smdbs on 3f by flr',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename DBs in Tower Falcon by level',
    text: 'rname dbs in Tower Falcon by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename emergency boards by level',
    text: 'rname emrgncy brds by lvl',
  },
  {
    cls: 'setup.rename.byLevel',
    cleanText: 'Rename MCCs on B1 by floor',
    text: 'renm mccs on b1 by flr',
  },

  // 6. setup.rename.number (5)
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber DBs from 12',
    text: 'renum dbs frm 12',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber SMDBs starting at 4',
    text: 'renmbr smdbs strt 4',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Number EDBs from 6',
    text: 'numbr edbs frm 6',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber MCCs from 3',
    text: 'renum mccs frm 3 pls',
  },
  {
    cls: 'setup.rename.number',
    cleanText: 'Renumber ESMDBs starting at 2',
    text: 'renum esmdbs strting 2',
  },

  // 7. setup.rename.one (5)
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename DB-16 to DB-PANTRY',
    text: 'rname db-16 -> db-pantry',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename SMDB-09 as SMDB-ROOF-W',
    text: 'renm smdb-09 to smdb-roof-w',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Call MCC-05 MCC-PUMP-02',
    text: 'cal mcc-05 mcc-pump-02',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename EDB-08 to EDB-LOBBY-GF',
    text: 'rname edb-08 as edb-lobby-gf',
  },
  {
    cls: 'setup.rename.one',
    cleanText: 'Rename MDB-04 to MDB-NORTH-01',
    text: 'renm mdb-04 -> mdb-north-01',
  },

  // 8. goto (5)
  {
    cls: 'goto',
    cleanText: 'Open DB-16 schedule',
    text: 'opn db-16 sched',
  },
  {
    cls: 'goto',
    cleanText: 'Go to SMDB-09 single line diagram',
    text: 'goto smdb-09 sld pls',
  },
  {
    cls: 'goto',
    cleanText: 'Show CAD drawings',
    text: 'shw cad drwngs',
  },
  {
    cls: 'goto',
    cleanText: 'Open project settings',
    text: 'opn prjct settngs pls',
  },
  {
    cls: 'goto',
    cleanText: 'Jump to BOQ',
    text: 'jmp to boq pls',
  },

  // 9. question.list_panels (5)
  {
    cls: 'question.list_panels',
    cleanText: 'What feeds DB-16?',
    text: 'wht fds db-16?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Which DBs are on 6F?',
    text: 'whch dbs on 6f?',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'List panels on B2',
    text: 'lst pnls on b2',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Show SMDBs with loading above 85%',
    text: 'shw smdbs loadng > 85%',
  },
  {
    cls: 'question.list_panels',
    cleanText: 'Upstream of EDB-08',
    text: 'upstrm of edb-08?',
  },

  // 10. question.get_panel (5)
  {
    cls: 'question.get_panel',
    cleanText: 'Details of SMDB-09',
    text: 'dtls of smdb-09',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Tell me about DB-16',
    text: 'tel me abt db-16',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Info on MCC-05',
    text: 'nfo on mcc-05 pls',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Inspect EDB-08',
    text: 'inspct edb-08',
  },
  {
    cls: 'question.get_panel',
    cleanText: 'Circuits in MDB-04',
    text: 'ckts in mdb-04?',
  },

  // 11. question.circuit_results (5)
  {
    cls: 'question.circuit_results',
    cleanText: 'List circuits in DB-16',
    text: 'lst ckts in db-16',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Which cables have voltage drop over 3.8%?',
    text: 'whch cbls vd > 3.8%?',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Circuits over the vd limit in SMDB-09',
    text: 'ckts ovr vd lmt in smdb-09',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Feeders with current over 125A',
    text: 'fdrs currnt > 125a',
  },
  {
    cls: 'question.circuit_results',
    cleanText: 'Cables with loading above 88% in DB-12',
    text: 'cbls loadng > 88% in db-12',
  },

  // 12. question.project_summary (5)
  {
    cls: 'question.project_summary',
    cleanText: 'What is the total connected load?',
    text: 'whts tot conncted ld?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show project summary',
    text: 'shw proj summry pls',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'What is our max demand?',
    text: 'whts our mx dmnd?',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Show total demand',
    text: 'shw tot dmnd now',
  },
  {
    cls: 'question.project_summary',
    cleanText: 'Project summary',
    text: 'prj summry pls',
  },

  // 13. question.run_checks (5)
  {
    cls: 'question.run_checks',
    cleanText: 'Is anything failing?',
    text: 'anythng failng rite now?',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Show warnings',
    text: 'shw warnngs pls',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'Run compliance checks',
    text: 'rn complnce chks',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'List failures',
    text: 'lst failurs now',
  },
  {
    cls: 'question.run_checks',
    cleanText: 'What needs checking?',
    text: 'wht nds chcking?',
  },

  // 14. question.list_changes (5)
  {
    cls: 'question.list_changes',
    cleanText: 'What changed today?',
    text: 'wht chngd tdy?',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Show changes yesterday',
    text: 'shw chngs ystrday',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'List changes this week',
    text: 'lst chngs ths wk',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'Any recent changes?',
    text: 'any rcnt chngs pls?',
  },
  {
    cls: 'question.list_changes',
    cleanText: 'What changed this week?',
    text: 'wht chngd ths wk?',
  },

  // 15. refused (5: engineering-value, edit, 2x too-many in words, not-supported)
  {
    cls: 'refused',
    cleanText: 'Use a 250A MCCB on DB-16',
    text: 'put 250a mccb on db-16 pls',
  },
  {
    cls: 'refused',
    cleanText: 'Delete EDB-08 from RF',
    text: 'delte edb-08 frm rf',
  },
  {
    cls: 'refused',
    cleanText: 'Add 65 DBs',
    text: 'add sixty five dbs for the east wing',
  },
  {
    cls: 'refused',
    cleanText: 'Create 80 SMDBs',
    text: 'make eighty smdbs in total',
  },
  {
    cls: 'refused',
    cleanText: 'Rename DB-19 to DB*19/WEST',
    text: 'rname db-19 to db*19/west',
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

export function buildFresh2Dataset(
  existingPaths: readonly string[] = EXISTING_DATASETS.map((f) => join(HERE, f)),
): Fresh2Bundle {
  const existingNorms = loadNormalisedFromJsonlFiles(existingPaths);
  const seenNorms = new Set<string>();
  const entries: Fresh2Entry[] = [];
  let droppedAgainstExisting = 0;
  const droppedExistingTexts: string[] = [];
  let droppedClassMismatch = 0;
  const classMismatches: string[] = [];
  let droppedDuplicate = 0;

  const clearTarget = 10;
  const looseTarget = 5;
  const clearCounts = new Map<ClassName, number>();
  const looseCounts = new Map<ClassName, number>();
  for (const cls of ALL_CLASSES) {
    clearCounts.set(cls, 0);
    looseCounts.set(cls, 0);
  }

  for (const spec of FRESH2_CLEAR_SPECS) {
    if ((clearCounts.get(spec.cls) ?? 0) >= clearTarget) continue;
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
    clearCounts.set(spec.cls, (clearCounts.get(spec.cls) ?? 0) + 1);
    entries.push({
      text: spec.text,
      expected: reading,
      cls: spec.cls,
      source: 'clear',
    });
  }

  for (const spec of FRESH2_LOOSE_SPECS) {
    if ((looseCounts.get(spec.cls) ?? 0) >= looseTarget) continue;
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
    droppedAgainstExisting,
    droppedExistingTexts,
    droppedClassMismatch,
    classMismatches,
    droppedDuplicate,
    jsonl,
  };
}

export function writeFresh2Dataset(outDir: string = HERE): Fresh2Bundle {
  const bundle = buildFresh2Dataset(EXISTING_DATASETS.map((f) => join(outDir, f)));
  writeFileSync(join(outDir, 'fresh2.jsonl'), bundle.jsonl, 'utf8');
  return bundle;
}
