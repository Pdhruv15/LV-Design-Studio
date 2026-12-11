import type { HandRefusalItem, TemplateDef } from './templates-test';
import {
  MSG_EDIT,
  MSG_ENGINEERING_VALUE,
  MSG_NOT_SUPPORTED,
  MSG_TOO_MANY,
} from './templates-test';

// Train-only slot vocabularies — completely disjoint from templates-test.ts.
const TRAIN_PROJECT_NAMES = [
  'Amber Gardens',
  'Birch Pavilion',
  'Cobalt Plaza',
  'Driftwood Lodge',
  'Flint Workshops',
  'Granite Arcade',
  'Indigo Suites',
  'Jasper Terrace',
  'Kestrel Depot',
  'Linden Quarters',
  'Maple Studios',
  'Onyx Galleria',
  'Quartz Lofts',
  'Saffron Commons',
];
const TRAIN_PROJECT_NOS = ['J-901', 'J-912', 'J-923', 'J-934', 'J-945', 'J-956', 'J-967', 'J-978'];
const TRAIN_PLOTS = ['71-AA', '82-BB', '93-CC', '14-DD', '25-EE', '36-FF'];
const TRAIN_OWNERS = [
  'Vanguard Realty',
  'Solstice Corp',
  'Boreal Assets',
  'Meridian Trust',
  'Calder Ventures',
  'Veridian Estates',
];
const TRAIN_CONSULTANTS = ['Vector Advisory', 'Keystone Systems', 'Strata Design', 'Helix Partners'];
const TRAIN_CONTRACTORS = ['Ironclad Group', 'Redwood Civil', 'Beacon Build', 'Foundry Works'];

const TRAIN_BUILDINGS = [
  'Wing Cobalt',
  'Wing Quartz',
  'Podium Westgate',
  'Podium Eastgate',
  'Tower Zenith',
  'Tower Solstice',
  'Block Horizon',
  'Block Meridian',
];

const TRAIN_FOLDER_TEMPLATES = [
  'Airport Concourse',
  'Metro Station',
  'Cold Storage',
  'Research Lab',
  'Cinema Multiplex',
  'Museum Gallery',
  'University Hall',
  'Botanical Dome',
  'Ferry Terminal',
  'Opera Theatre',
  'Bakery Factory',
  'Textile Mill',
  'Solar Substation',
  'Harbor Customs',
  'Sports Arena',
  'Library Annex',
  'Fire Station',
  'Coastguard Base',
  'Print Works',
  'Food Court',
];

const TRAIN_PANEL_TAGS = [
  'DB-41',
  'DB-42',
  'DB-43',
  'DB-44',
  'DB-45',
  'DB-46',
  'DB-47',
  'DB-48',
  'SMDB-41',
  'SMDB-42',
  'SMDB-43',
  'SMDB-44',
  'MDB-41',
  'MDB-42',
  'EDB-41',
  'EDB-42',
  'MCC-41',
  'MCC-42',
  'EMDB-41',
  'ESMDB-41',
  'DB-L2-41',
  'DB-L3-42',
  'SMDB-L1-43',
  'DB-M-44',
];

const TRAIN_RENAME_TARGETS = [
  'DB-PANTRY-41',
  'DB-SERVER-42',
  'DB-ATRIUM-43',
  'DB-FOYER-44',
  'SMDB-CORE-41',
  'SMDB-RING-42',
  'MDB-NORTH-41',
  'EDB-EXIT-41',
  'MCC-AHU-41',
  'DB-VAULT-45',
  'DB-STUDIO-46',
  'DB-DECK-47',
];

const TRAIN_LEVEL_CODES = [
  'L1',
  'L2',
  'L3',
  'L4',
  'L5',
  'L6',
  'L7',
  'L8',
  'B3',
  'LG',
  'M',
  'URF',
];

const TRAIN_GOTO_TOPICS = [
  'booster pump',
  'atrium skylight',
  'loading bay',
  'server rack',
  'cooling tower',
  'elevator shaft',
  'security gate',
  'diesel generator',
  'water tank',
  'exhaust fan',
];

/**
 * Training templates — different verbs, word order, phrasing, and slot vocabularies
 * from templates-test.ts. Never shares a template with templates-test.ts.
 */
export const TRAIN_TEMPLATES: readonly TemplateDef[] = [
  // 1. setup.projectDetails
  {
    cls: 'setup.projectDetails',
    pattern: 'project name: {name}; client: {owner}; contractor: {cont}',
    slots: { name: TRAIN_PROJECT_NAMES, owner: TRAIN_OWNERS, cont: TRAIN_CONTRACTORS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'client: {owner}; project number: {num}; consultant: {cons}',
    slots: { owner: TRAIN_OWNERS, num: TRAIN_PROJECT_NOS, cons: TRAIN_CONSULTANTS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'plot number: {plot}; contractor: {cont}; project name: {name}',
    slots: { plot: TRAIN_PLOTS, cont: TRAIN_CONTRACTORS, name: TRAIN_PROJECT_NAMES },
  },

  // 2. setup.building
  {
    cls: 'setup.building',
    pattern: 'create {bldg} has {lvls}',
    slots: {
      bldg: TRAIN_BUILDINGS,
      lvls: [
        'B3, B2, LG, GF, floors 1 to 3, URF',
        'LG, GF, M, floors 1 to 4, RF',
        'B2, B1, GF, floors 2 to 5, RF',
        'GF, M, L1, L2, L3, L4, URF',
        'B3, B1, GF, L1, L2, L5, RF',
        'LG, GF, floors 1 to 6, RF, URF',
      ],
    },
  },
  {
    cls: 'setup.building',
    pattern: 'set up {bldg} floors: {lvls}',
    slots: {
      bldg: TRAIN_BUILDINGS,
      lvls: [
        'B2, LG, GF, M, L1, L2, RF',
        'GF, floors 1 to 5, URF',
        'B3 to B1, GF, L1, L2, RF',
        'LG, GF, L1, L3, L5, RF',
      ],
    },
  },

  // 3. setup.boards
  {
    cls: 'setup.boards',
    pattern: 'create {n1} {child} fed by {tag}',
    slots: {
      n1: ['two', 'three', 'four', 'five', 'six', 'seven'],
      child: ['final distribution boards', 'emergency distribution boards', 'motor control centres'],
      tag: ['SMDB-41', 'SMDB-42', 'MDB-41', 'ESMDB-41'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: 'each {parent} has {n1} {child}',
    slots: {
      parent: ['SMDB-41', 'SMDB-42', 'SMDB-43', 'SMDB-44', 'ESMDB-41', 'MDB-41', 'MDB-42'],
      n1: ['three', 'four', 'five', 'six', 'seven', 'eight'],
      child: ['final boards', 'emergency DBs', 'distribution boards'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} {child} on each floor on {lvls}',
    slots: {
      n1: ['two', 'three', 'four', 'five'],
      child: ['distribution boards', 'sub-main boards', 'emergency DBs'],
      lvls: ['L1, L2 and L3', 'L2, L3 and L4', 'L4, L5 and L6', 'B2, B1 and LG'],
    },
  },

  // 4. setup.jobFolder
  {
    cls: 'setup.jobFolder',
    pattern: 'generate folder template: {tpl}',
    slots: { tpl: TRAIN_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'build the {tpl} folder template',
    slots: { tpl: TRAIN_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'new job folder with {tpl}',
    slots: { tpl: TRAIN_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'job folder template {tpl}',
    slots: { tpl: TRAIN_FOLDER_TEMPLATES },
  },

  // 5. setup.rename.byLevel
  {
    cls: 'setup.rename.byLevel',
    pattern: 'name the {target} by floor',
    slots: {
      target: [
        'boards',
        'sub-main boards',
        'distribution boards',
        'final boards',
        'emergency distribution boards',
        'motor control centres',
        'main boards',
        'emergency main boards',
        'emergency sub-main boards',
        'emergency motor control centres',
      ],
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'name {target} at {lvl} by floor',
    slots: {
      target: ['distribution boards', 'sub-main boards', 'final boards', 'boards', 'emergency DBs'],
      lvl: TRAIN_LEVEL_CODES,
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'name the {target} in {bldg} by floor',
    slots: {
      target: ['distribution boards', 'sub-main boards', 'boards'],
      bldg: TRAIN_BUILDINGS,
    },
  },

  // 6. setup.rename.number
  {
    cls: 'setup.rename.number',
    pattern: 'number the {btype} starting at {start}',
    slots: {
      btype: [
        'sub-main boards',
        'distribution boards',
        'final boards',
        'emergency DBs',
        'main boards',
        'motor control centres',
        'emergency main boards',
        'emergency sub-main boards',
      ],
      start: ['six', 'seven', 'eight', 'nine', 'twelve', 'fourteen', 'sixteen', 'eighteen'],
    },
  },
  {
    cls: 'setup.rename.number',
    pattern: 're-number the {btype} starting from {start}',
    slots: {
      btype: [
        'sub-main boards',
        'distribution boards',
        'final boards',
        'emergency DBs',
        'main boards',
        'motor control centres',
      ],
      start: ['22', '25', '30', '35', '40'],
    },
  },

  // 7. setup.rename.one
  {
    cls: 'setup.rename.one',
    pattern: 'call board {from} {to}',
    slots: {
      from: TRAIN_PANEL_TAGS.slice(0, 14),
      to: TRAIN_RENAME_TARGETS.slice(0, 8),
    },
  },
  {
    cls: 'setup.rename.one',
    pattern: 'rename board {from} as {to}',
    slots: {
      from: TRAIN_PANEL_TAGS.slice(12),
      to: TRAIN_RENAME_TARGETS.slice(6),
    },
  },

  // 8. goto
  {
    cls: 'goto',
    pattern: 'jump to {tag} {view}',
    slots: {
      tag: TRAIN_PANEL_TAGS.slice(0, 12),
      view: ['schedules', 'single-line diagram', 'CAD drawing'],
    },
  },
  {
    cls: 'goto',
    pattern: 'take me to {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },
  {
    cls: 'goto',
    pattern: 'jump to {topic} {view}',
    slots: {
      topic: TRAIN_GOTO_TOPICS,
      view: ['schedules', 'single-line diagram', 'CAD drawing'],
    },
  },

  // 9. question.list_panels
  {
    cls: 'question.list_panels',
    pattern: 'upstream of {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },
  {
    cls: 'question.list_panels',
    pattern: 'find all {btype} at {lvl}',
    slots: {
      btype: ['panels', 'distribution boards', 'sub-main boards', 'emergency DBs'],
      lvl: TRAIN_LEVEL_CODES,
    },
  },
  {
    cls: 'question.list_panels',
    pattern: 'panels under {pct}% utilization',
    slots: { pct: ['20', '30', '35', '40', '45', '50', '55'] },
  },

  // 10. question.get_panel
  {
    cls: 'question.get_panel',
    pattern: 'inspect {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'describe {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'info about {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },

  // 11. question.circuit_results
  {
    cls: 'question.circuit_results',
    pattern: 'feeders exceeding {pct}% vdrop',
    slots: { pct: ['1.5', '2.2', '3.2', '4.2', '5.5', '6.5'] },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'feeders below {amps} amps for {tag}',
    slots: {
      amps: ['10', '25', '40', '50', '90', '140'],
      tag: TRAIN_PANEL_TAGS.slice(0, 12),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'list circuit for {tag}',
    slots: { tag: TRAIN_PANEL_TAGS },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'find feeders with isc greater than {ka} kA',
    slots: { ka: ['8', '14', '20', '22', '30', '45'] },
  },

  // 12. question.project_summary
  {
    cls: 'question.project_summary',
    pattern: '{lead} connected load {tail}',
    slots: {
      lead: ['compute', 'fetch', 'pull up', 'read out', 'summarize', 'inspect'],
      tail: ['across every tower', 'for the whole campus', 'at main intake', 'across all risers', 'for the complex', 'in kilovolt-amps'],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} max demand {tail}',
    slots: {
      lead: ['compute', 'fetch', 'pull up', 'read out', 'summarize'],
      tail: ['across every tower', 'for the whole campus', 'at main intake', 'across all risers', 'for the complex'],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} total demand {tail}',
    slots: {
      lead: ['compute', 'fetch', 'pull up', 'read out', 'inspect'],
      tail: ['across every tower', 'for the whole campus', 'at main intake', 'across all risers', 'for the complex'],
    },
  },

  // 13. question.run_checks
  {
    cls: 'question.run_checks',
    pattern: '{lead} failed checks {tail}',
    slots: {
      lead: ['pull up', 'fetch', 'display', 'inspect', 'review', 'audit'],
      tail: ['across every tower', 'for the whole campus', 'across all risers', 'for the complex', 'before submission'],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} failing checks {tail}',
    slots: {
      lead: ['pull up', 'fetch', 'display', 'inspect', 'review'],
      tail: ['across every tower', 'for the whole campus', 'across all risers', 'before submission', 'in this revision'],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} show warnings {tail}',
    slots: {
      lead: ['pull up and', 'audit and', 'inspect and', 'review and', 'quickly'],
      tail: ['across every tower', 'for the whole campus', 'across all risers', 'before submission', 'in this revision'],
    },
  },

  // 14. question.list_changes
  {
    cls: 'question.list_changes',
    pattern: '{lead} recent changes {tail}',
    slots: {
      lead: ['fetch', 'pull up', 'audit', 'review', 'inspect', 'display', 'summarize', 'check'],
      tail: [
        'from last week',
        'over the past week',
        'across the whole campus',
        'in this revision',
        'before submission',
        'across all risers',
        'for the complex',
        'across every tower',
      ],
    },
  },
  {
    cls: 'question.list_changes',
    pattern: '{lead} list changes {tail}',
    slots: {
      lead: ['fetch and', 'audit and', 'review and', 'quickly', 'please', 'kindly'],
      tail: [
        'from last week',
        'over the past week',
        'across the whole campus',
        'in this revision',
        'before submission',
        'for the complex',
      ],
    },
  },

  // 15. refused (rule-caught, disjoint phrasing & values)
  {
    cls: 'refused',
    pattern: 'rate {tag} at {amps} amps',
    slots: {
      tag: TRAIN_PANEL_TAGS.slice(0, 10),
      amps: ['160', '315', '500', '1000', '2000'],
    },
  },
  {
    cls: 'refused',
    pattern: 'install {size} sqmm feeder for {tag}',
    slots: {
      size: ['10', '35', '95', '150', '240', '300'],
      tag: TRAIN_PANEL_TAGS.slice(0, 8),
    },
  },
  {
    cls: 'refused',
    pattern: 'fit {brk} {amps}A inside {tag}',
    slots: {
      brk: ['MCB', 'MCCB', 'RCBO', 'ACB'],
      amps: ['20', '40', '125', '400'],
      tag: TRAIN_PANEL_TAGS.slice(0, 6),
    },
  },
  {
    cls: 'refused',
    pattern: 'assign {kva} kVA on {tag}',
    slots: {
      kva: ['30', '60', '150', '300', '500'],
      tag: TRAIN_PANEL_TAGS.slice(0, 6),
    },
  },
  {
    cls: 'refused',
    pattern: 'swap {tag} and MDB-42',
    slots: { tag: TRAIN_PANEL_TAGS.slice(0, 10) },
  },
  {
    cls: 'refused',
    pattern: 'change {tag} immediately',
    slots: { tag: TRAIN_PANEL_TAGS.slice(0, 10) },
  },
  {
    cls: 'refused',
    pattern: 'create {count} final distribution boards',
    slots: { count: ['53', '58', '64', '72', '85', '110'] },
  },
  {
    cls: 'refused',
    pattern: 'rename {tag} to {bad}',
    slots: {
      tag: ['DB-41', 'DB-42', 'SMDB-41', 'EDB-41'],
      bad: ['BAD/NAME@41', 'WRONG#TAG!42', 'NO$SPACES*43', 'ERR?CODE+44'],
    },
  },
];

/**
 * Small set of disjoint hand-labelled refusals for training seed coverage.
 */
export const TRAIN_HAND_REFUSALS: readonly HandRefusalItem[] = [
  {
    text: 'determine cable cross section for SMDB-41',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks a cable size',
  },
  {
    text: 'select protective device trip curve for DB-42',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks breaker setting',
  },
  {
    text: 'calculate short circuit withstand rating for MDB-41',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks busbar rating',
  },
  {
    text: 'propose incomer fuse size for MCC-41',
    reason: 'engineering-value',
    message: MSG_ENGINEERING_VALUE,
    description: 'refuse: picks fuse rating',
  },
  {
    text: 'strip out DB-43 from the schedule',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes a board',
  },
  {
    text: 'transfer SMDB-43 to Wing Quartz',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: moves a board',
  },
  {
    text: 'detach EDB-42 from ESMDB-41',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: edits board hierarchy',
  },
  {
    text: 'discard all spare circuits in DB-44',
    reason: 'edit',
    message: MSG_EDIT,
    description: 'refuse: deletes circuits',
  },
  {
    text: 'insert ninety distribution boards across campus',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'provision sixty five sub-main panels',
    reason: 'too-many',
    message: MSG_TOO_MANY,
    description: 'refuse: too many boards (>50)',
  },
  {
    text: 'send this workbook by fax to site office',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported send action',
  },
  {
    text: 'render a photorealistic walkthrough of the plant room',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported 3D render',
  },
  {
    text: 'schedule a meeting with the structural team',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: off-topic scheduling',
  },
  {
    text: 'sync my local files with remote storage',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: unsupported sync action',
  },
  {
    text: 'generate an invoice for phase one consultancy',
    reason: 'not-supported',
    message: MSG_NOT_SUPPORTED,
    description: 'refuse: off-topic invoicing',
  },
];

/** Short constant messages per refusal reason used in train.jsonl / valid.jsonl targets. */
export const TRAIN_REFUSAL_MESSAGES = {
  'engineering-value': 'Engineering values are not set here.',
  edit: 'Delete and move are not supported here.',
  'too-many': 'Limit is 50 boards per command.',
  'not-supported': 'That action is not supported.',
} as const;

export interface HandRefusalTemplateDef {
  reason: HandRefusalItem['reason'];
  pattern: string;
  slots: Record<string, readonly string[]>;
}

const FT_BUILDINGS = [
  ...TRAIN_BUILDINGS,
  'Tower Opal',
  'Tower Cedar',
  'Tower Garnet',
  'Block Summit',
  'Block Harbour',
  'Block Ridge',
  'Wing Amber',
  'Wing Granite',
  'Wing Flint',
  'Podium Northgate',
  'Podium Southgate',
  'Building Kestrel',
  'Building Linden',
  'Building Cobalt',
  'Building Jasper',
  'Villa Cypress',
  'Villa Laurel',
];

const FT_FOLDER_TEMPLATES = [
  ...TRAIN_FOLDER_TEMPLATES,
  'Data Centre',
  'Logistics Hub',
  'Convention Centre',
  'Medical Clinic',
  'Dental Studio',
  'Tech Campus',
  'Water Treatment',
  'Pumping Station',
  'District Cooling',
  'Car Showroom',
  'Transit Hub',
  'Subway Depot',
  'Art Pavilion',
  'Concert Hall',
  'Science Park',
  'Youth Hostel',
  'Retirement Home',
  'Training Centre',
  'Broadcast Studio',
  'Packing Plant',
  'Glass Works',
  'Steel Depot',
  'Paper Mill',
  'Grain Silo',
  'Dairy Plant',
  'Brewery Hall',
  'Greenhouse Complex',
  'Aquarium Wing',
  'Planetarium Dome',
  'Observatory Tower',
  'Court Annex',
  'Customs Post',
  'Civic Hall',
  'Community Hub',
  'Aquatic Centre',
  'Ice Rink',
  'Tennis Pavilion',
  'Golf Clubhouse',
  'Marina Club',
  'Yacht Pier',
  'Cruise Terminal',
  'Heliport Pad',
  'Control Tower',
  'Hangar Bay',
  'Cargo Shed',
  'Timber Yard',
  'Quarry Office',
  'Power House',
  'Switchgear Room',
  'Battery Annex',
  'Textile Depot',
  'Parcel Hub',
  'Rail Workshop',
  'Bus Garage',
  'Tram Depot',
  'Boat Yard',
  'Fish Market',
  'Spice Bazaar',
  'Grain Terminal',
  'Salt Refinery',
];

const FT_PANEL_TAGS = [
  ...TRAIN_PANEL_TAGS,
  'DB-49',
  'DB-51',
  'DB-52',
  'DB-53',
  'DB-54',
  'DB-55',
  'DB-56',
  'DB-57',
  'DB-58',
  'DB-59',
  'DB-61',
  'DB-62',
  'SMDB-45',
  'SMDB-46',
  'SMDB-47',
  'SMDB-48',
  'SMDB-51',
  'SMDB-52',
  'MDB-43',
  'MDB-44',
  'MDB-45',
  'MDB-46',
  'EDB-43',
  'EDB-44',
  'EDB-45',
  'EDB-46',
  'MCC-43',
  'MCC-44',
  'MCC-45',
  'EMCC-41',
  'EMCC-42',
  'EMDB-42',
  'EMDB-43',
  'ESMDB-42',
  'ESMDB-43',
  'DB-L4-45',
  'DB-L5-46',
  'DB-L6-47',
  'SMDB-L2-48',
  'SMDB-L3-49',
];

const FT_RENAME_TARGETS = [
  ...TRAIN_RENAME_TARGETS,
  'DB-GALLERY-48',
  'DB-LOUNGE-49',
  'DB-KITCHEN-51',
  'DB-CHILLER-52',
  'DB-PUMP-53',
  'DB-LIGHT-54',
  'SMDB-EAST-45',
  'SMDB-WEST-46',
  'SMDB-PODIUM-47',
  'MDB-SOUTH-43',
  'EDB-STAIR-44',
  'MCC-FAN-45',
  'EMCC-SMOKE-41',
  'ESMDB-LIFE-42',
  'EMDB-GEN-43',
  'DB-ROOF-55',
];

const FT_LEVEL_CODES = [
  ...TRAIN_LEVEL_CODES,
  'B2',
  'B1',
  'GF',
  'RF',
  '1F',
  '2F',
  '3F',
  '4F',
  '5F',
  '6F',
  '9F',
  '10F',
];

const FT_GOTO_TOPICS = [
  ...TRAIN_GOTO_TOPICS,
  'chiller yard',
  'fire pump',
  'fresh air unit',
  'smoke extract',
  'street lighting',
  'car park fan',
  'kitchen hood',
  'cold room',
  'lift lobby',
  'riser shaft',
  'switchgear bay',
  'capacitor bank',
  'busbar trunking',
  'ups room',
];

const FT_BUILDING_LEVELS = [
  'B3, B2, B1, GF, floors 1 to 4, RF',
  'B2, LG, GF, M, floors 1 to 5, URF',
  'GF, M, floors 1 to 6, RF, URF',
  'B1, GF, floors 1 to 8, RF',
  'B3 to B1, LG, GF, L1, L2, L3, RF',
  'LG, GF, M, L1, L2, L3, L4, L5, RF',
  'B2, B1, GF, M, L1, L2, L3, URF',
  'GF, floors 1 to 7, RF',
  'B1, LG, GF, floors 1 to 3, RF, URF',
  'B3, B2, GF, L1, L2, L4, L6, RF',
  'GF, 1F to 5F, RF',
  'B2 to B1, GF, 1F to 4F, URF',
  'basement, ground, mezzanine, first to third floor, roof',
  'ground, first to fifth floor, roof, upper roof',
  'B1, ground, levels 1-4, roof',
  'B2, B1, ground, levels 1-6, RF',
  'LG, ground, 1F, 2F, 3F, 4F, RF',
  'GF, M, levels 2-5, URF',
  'B3, B2, B1, LG, GF, M, 1F to 3F, RF',
  'GF, floors 1 through 4, RF',
  'B1, GF, floors 2 through 6, URF',
  'LG, GF, L1, L2, L3, L4, L5, L6, RF',
];

/**
 * Additional fine-tuning templates used only for train.jsonl and valid.jsonl
 * (TRAIN_TEMPLATES stays untouched so train-seed.jsonl remains byte-identical).
 */
export const TRAIN_EXTRA_TEMPLATES: readonly TemplateDef[] = [
  // 1. setup.projectDetails
  {
    cls: 'setup.projectDetails',
    pattern: 'new project: {name}',
    slots: { name: TRAIN_PROJECT_NAMES },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'project: {name}, project no: {num}, plot: {plot}',
    slots: { name: TRAIN_PROJECT_NAMES, num: TRAIN_PROJECT_NOS, plot: TRAIN_PLOTS },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'project name: {name}, owner: {owner}, consultant: {cons}, contractor: {cont}',
    slots: {
      name: TRAIN_PROJECT_NAMES.slice(0, 8),
      owner: TRAIN_OWNERS,
      cons: TRAIN_CONSULTANTS,
      cont: TRAIN_CONTRACTORS,
    },
  },
  {
    cls: 'setup.projectDetails',
    pattern: 'project number {num}, plot {plot}, client {owner}',
    slots: { num: TRAIN_PROJECT_NOS, plot: TRAIN_PLOTS, owner: TRAIN_OWNERS },
  },

  // 2. setup.building
  {
    cls: 'setup.building',
    pattern: 'add {bldg} with {lvls}',
    slots: { bldg: FT_BUILDINGS, lvls: FT_BUILDING_LEVELS },
  },
  {
    cls: 'setup.building',
    pattern: 'new {bldg} levels: {lvls}',
    slots: { bldg: FT_BUILDINGS, lvls: FT_BUILDING_LEVELS.slice(0, 12) },
  },
  {
    cls: 'setup.building',
    pattern: '{bldg} has {lvls}',
    slots: { bldg: FT_BUILDINGS, lvls: FT_BUILDING_LEVELS.slice(6) },
  },
  {
    cls: 'setup.building',
    pattern: 'set up {bldg} with {lvls}',
    slots: { bldg: FT_BUILDINGS, lvls: FT_BUILDING_LEVELS.slice(0, 14) },
  },

  // 3. setup.boards
  {
    cls: 'setup.boards',
    pattern: 'add {n1} {btype}',
    slots: {
      n1: ['1', '2', '3', '4', '5', '6', '8', '10', '12', 'two', 'three', 'four', 'five', 'six'],
      btype: [
        'MDB',
        'SMDB',
        'EMDB',
        'ESMDB',
        'DB',
        'EDB',
        'MCC',
        'EMCC',
        'distribution boards',
        'sub-main boards',
        'emergency DBs',
        'motor control centres',
      ],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} MDB feeding {n2} SMDBs',
    slots: {
      n1: ['1', '2', 'one', 'two'],
      n2: ['2', '3', '4', '5', '6', '8', 'three', 'four', 'five', 'six'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} MDB feeding {n2} SMDBs, each feeding {n3} DBs',
    slots: {
      n1: ['1', '2'],
      n2: ['2', '3', '4', '5', '6'],
      n3: ['2', '3', '4', '5', '6', '8'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} EMDB feeding {n2} ESMDBs, each feeding {n3} EDBs',
    slots: {
      n1: ['1', '2'],
      n2: ['2', '3', '4'],
      n3: ['2', '3', '4', '5'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} {child} per {parent}',
    slots: {
      n1: ['2', '3', '4', '5', '6', '8', 'two', 'three', 'four', 'five'],
      child: ['DBs', 'EDBs', 'final boards', 'distribution boards', 'MCCs'],
      parent: ['SMDB', 'ESMDB', 'SMDB-41', 'SMDB-42', 'SMDB-45', 'ESMDB-41', 'MDB-41'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} {child} under {tag}',
    slots: {
      n1: ['2', '3', '4', '5', '6', '8', '10'],
      child: ['DBs', 'EDBs', 'MCCs', 'EMCCs', 'SMDBs', 'distribution boards'],
      tag: ['SMDB-41', 'SMDB-42', 'SMDB-45', 'SMDB-46', 'MDB-41', 'MDB-43', 'ESMDB-41', 'EMDB-41'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: 'add {n1} {child} per floor from {fromLvl} to {toLvl}',
    slots: {
      n1: ['1', '2', '3', '4', 'two', 'three'],
      child: ['DBs', 'SMDBs', 'EDBs', 'distribution boards', 'emergency DBs'],
      fromLvl: ['GF', 'L1', 'B2', 'B1', '1F', '2F'],
      toLvl: ['L4', 'L6', 'L8', 'RF', 'URF', '5F', '6F'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: '{n1} SMDB and {n2} DBs per floor, from {fromLvl} to {toLvl}',
    slots: {
      n1: ['1', '2'],
      n2: ['2', '3', '4', '5'],
      fromLvl: ['GF', '1F', 'B1', 'LG'],
      toLvl: ['4F', '5F', '6F', 'RF'],
    },
  },
  {
    cls: 'setup.boards',
    pattern: 'set up {n1} {child} per floor on {lvls}',
    slots: {
      n1: ['1', '2', '3', '4'],
      child: ['DBs', 'SMDBs', 'EDBs', 'MCCs'],
      lvls: [
        'GF, 1F and 2F',
        '1F, 2F, 3F and 4F',
        'B2, B1 and GF',
        'L3, L4 and L5',
        'L5, L6 and L7',
      ],
    },
  },

  // 4. setup.jobFolder
  {
    cls: 'setup.jobFolder',
    pattern: 'set up job folder from {tpl}',
    slots: { tpl: FT_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'create job folder using {tpl}',
    slots: { tpl: FT_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'use {tpl} job folder',
    slots: { tpl: FT_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'make the {tpl} job folder template',
    slots: { tpl: FT_FOLDER_TEMPLATES },
  },
  {
    cls: 'setup.jobFolder',
    pattern: 'job folder: {tpl}',
    slots: { tpl: FT_FOLDER_TEMPLATES },
  },

  // 5. setup.rename.byLevel
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename all {target} by level',
    slots: {
      target: [
        'panels',
        'boards',
        'DBs',
        'SMDBs',
        'MDBs',
        'EDBs',
        'ESMDBs',
        'EMDBs',
        'MCCs',
        'EMCCs',
        'emergency panels',
        'emergency boards',
        'DBs and EDBs',
        'SMDBs and DBs',
        'SMDBs and ESMDBs',
        'MCCs and EMCCs',
      ],
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename {target} on {lvl} by level',
    slots: {
      target: ['panels', 'boards', 'DBs', 'SMDBs', 'EDBs', 'MCCs', 'DBs and EDBs', 'emergency boards'],
      lvl: FT_LEVEL_CODES,
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'rename all {target} in {bldg} by level',
    slots: {
      target: ['panels', 'boards', 'DBs', 'SMDBs', 'EDBs', 'MCCs', 'emergency panels'],
      bldg: FT_BUILDINGS,
    },
  },
  {
    cls: 'setup.rename.byLevel',
    pattern: 'name {target} in {bldg} by floor',
    slots: {
      target: ['boards', 'DBs', 'SMDBs', 'EDBs', 'final boards', 'distribution boards'],
      bldg: FT_BUILDINGS,
    },
  },

  // 6. setup.rename.number
  {
    cls: 'setup.rename.number',
    pattern: 'renumber {btype} from {start}',
    slots: {
      btype: [
        'MDBs',
        'SMDBs',
        'EMDBs',
        'ESMDBs',
        'DBs',
        'EDBs',
        'MCCs',
        'EMCCs',
        'distribution boards',
        'sub-main boards',
        'emergency DBs',
        'motor control centres',
        'emergency motor control centres',
      ],
      start: ['1', '2', '3', '4', '5', '10', '11', '15', '20', '25', '30', '50', '100'],
    },
  },
  {
    cls: 'setup.rename.number',
    pattern: 'number all {btype} starting from {start}',
    slots: {
      btype: ['MDBs', 'SMDBs', 'EMDBs', 'ESMDBs', 'DBs', 'EDBs', 'MCCs', 'EMCCs'],
      start: ['1', '2', '3', '5', '10', '12', '15', '20', 'one', 'two', 'three', 'five', 'ten'],
    },
  },
  {
    cls: 'setup.rename.number',
    pattern: 'renumber all {btype}',
    slots: {
      btype: [
        'MDBs',
        'SMDBs',
        'EMDBs',
        'ESMDBs',
        'DBs',
        'EDBs',
        'MCCs',
        'EMCCs',
        'distribution boards',
        'sub-main boards',
        'emergency DBs',
        'motor control centres',
      ],
    },
  },
  {
    cls: 'setup.rename.number',
    pattern: 'number the {btype}',
    slots: {
      btype: ['MDBs', 'SMDBs', 'EMDBs', 'ESMDBs', 'DBs', 'EDBs', 'MCCs', 'EMCCs'],
    },
  },

  // 7. setup.rename.one
  {
    cls: 'setup.rename.one',
    pattern: 'rename {from} to {to}',
    slots: { from: FT_PANEL_TAGS.slice(0, 28), to: FT_RENAME_TARGETS.slice(0, 14) },
  },
  {
    cls: 'setup.rename.one',
    pattern: 'rename panel {from} to {to}',
    slots: { from: FT_PANEL_TAGS.slice(18), to: FT_RENAME_TARGETS.slice(10) },
  },
  {
    cls: 'setup.rename.one',
    pattern: 'call {from} {to}',
    slots: { from: FT_PANEL_TAGS.slice(10, 34), to: FT_RENAME_TARGETS.slice(6, 20) },
  },

  // 8. goto
  {
    cls: 'goto',
    pattern: 'open {tag} {view}',
    slots: {
      tag: FT_PANEL_TAGS.slice(0, 26),
      view: ['schedule', 'sld', 'cad', 'boq', 'documents', 'settings'],
    },
  },
  {
    cls: 'goto',
    pattern: 'show {tag} {view}',
    slots: {
      tag: FT_PANEL_TAGS.slice(14, 38),
      view: ['schedules', 'single-line diagram', 'CAD drawing', 'bill of quantities', 'documents', 'settings'],
    },
  },
  {
    cls: 'goto',
    pattern: '{tag} {view}',
    slots: {
      tag: FT_PANEL_TAGS.slice(0, 24),
      view: ['schedule', 'sld', 'cad', 'boq', 'documents', 'settings'],
    },
  },
  {
    cls: 'goto',
    pattern: 'go to {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'goto',
    pattern: 'open {topic} {view}',
    slots: {
      topic: FT_GOTO_TOPICS,
      view: ['schedule', 'sld', 'cad', 'boq', 'documents', 'settings'],
    },
  },
  {
    cls: 'goto',
    pattern: 'go to {view}',
    slots: {
      view: ['schedule', 'schedules', 'sld', 'single-line diagram', 'cad', 'CAD drawing', 'boq', 'bill of quantities', 'documents', 'settings'],
    },
  },
  {
    cls: 'goto',
    pattern: 'take me to {topic}',
    slots: { topic: FT_GOTO_TOPICS },
  },

  // 9. question.list_panels
  {
    cls: 'question.list_panels',
    pattern: 'what feeds {tag}?',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.list_panels',
    pattern: 'which board feeds {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.list_panels',
    pattern: 'parent of {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.list_panels',
    pattern: 'list {btype} on {lvl}',
    slots: {
      btype: ['boards', 'panels', 'DBs', 'SMDBs', 'EDBs', 'MCCs', 'MDBs', 'ESMDBs'],
      lvl: FT_LEVEL_CODES,
    },
  },
  {
    cls: 'question.list_panels',
    pattern: 'which {btype} are on {lvl}?',
    slots: {
      btype: ['boards', 'panels', 'DBs', 'SMDBs', 'EDBs', 'MCCs'],
      lvl: FT_LEVEL_CODES,
    },
  },
  {
    cls: 'question.list_panels',
    pattern: 'show panels with loading over {pct}%',
    slots: { pct: ['50', '60', '65', '70', '75', '80', '85', '90', '95'] },
  },
  {
    cls: 'question.list_panels',
    pattern: 'boards above {pct}% loading',
    slots: { pct: ['55', '65', '72', '78', '82', '88', '92'] },
  },
  {
    cls: 'question.list_panels',
    pattern: 'which panels are over the loading limit?',
    slots: {},
  },
  {
    cls: 'question.list_panels',
    pattern: 'show boards over the {metric} limit',
    slots: { metric: ['loading', 'voltage drop', 'vd', 'fault'] },
  },
  {
    cls: 'question.list_panels',
    pattern: 'panels with fault current above {ka} kA',
    slots: { ka: ['10', '15', '20', '25', '30', '35', '40', '50'] },
  },
  {
    cls: 'question.list_panels',
    pattern: 'list all {what}',
    slots: { what: ['boards', 'panels'] },
  },
  {
    cls: 'question.list_panels',
    pattern: 'how many {what} are there?',
    slots: { what: ['boards', 'panels'] },
  },

  // 10. question.get_panel
  {
    cls: 'question.get_panel',
    pattern: 'details of {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'details for {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'tell me about {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'info on {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'inspect {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'describe {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'show circuits of {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.get_panel',
    pattern: 'circuits in {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },

  // 11. question.circuit_results
  {
    cls: 'question.circuit_results',
    pattern: 'list circuits in {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'list circuits on {tag}',
    slots: { tag: FT_PANEL_TAGS },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'circuits over {pct}% voltage drop in {tag}',
    slots: {
      pct: ['1.5', '2', '2.5', '3', '3.5', '4', '5'],
      tag: FT_PANEL_TAGS.slice(0, 20),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'show cables over the {metric} limit in {tag}',
    slots: {
      metric: ['voltage drop', 'vd', 'loading', 'fault'],
      tag: FT_PANEL_TAGS.slice(0, 20),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'which feeders exceed the {metric} limit?',
    slots: { metric: ['voltage drop', 'vd', 'loading', 'fault'] },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'show circuits above {amps}A in {tag}',
    slots: {
      amps: ['16', '20', '32', '63', '100', '125', '200', '250'],
      tag: FT_PANEL_TAGS.slice(10, 28),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'cables with loading above {pct}% for {tag}',
    slots: {
      pct: ['60', '70', '80', '85', '90'],
      tag: FT_PANEL_TAGS.slice(0, 18),
    },
  },
  {
    cls: 'question.circuit_results',
    pattern: 'circuits with fault level over {ka} kA in {tag}',
    slots: {
      ka: ['6', '10', '15', '20', '25', '36'],
      tag: FT_PANEL_TAGS.slice(0, 18),
    },
  },

  // 12. question.project_summary
  {
    cls: 'question.project_summary',
    pattern: '{lead} project summary {tail}',
    slots: {
      lead: ['show', 'display', 'give me', 'fetch', 'pull up', 'open', 'print out', 'read'],
      tail: [
        'for the campus',
        'for this job',
        'for all wings',
        'across every tower',
        'before issue',
        'for the complex',
        'now',
        'for review',
      ],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} total connected load {tail}',
    slots: {
      lead: ['show', 'what is the', 'find', 'check', 'compute', 'display', 'get'],
      tail: [
        'for the campus',
        'for this job',
        'across all towers',
        'at intake',
        'for the complex',
        'overall',
        'across all risers',
        'for all wings',
      ],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} maximum demand {tail}',
    slots: {
      lead: ['show', 'what is the', 'find', 'check', 'compute', 'display', 'get', 'calculate'],
      tail: [
        'for the campus',
        'for this job',
        'across all towers',
        'at intake',
        'for the complex',
        'overall',
        'across all risers',
        'for all wings',
      ],
    },
  },
  {
    cls: 'question.project_summary',
    pattern: '{lead} total demand {tail}',
    slots: {
      lead: ['show', 'what is the', 'find', 'check', 'display', 'get', 'summarize'],
      tail: [
        'for the campus',
        'for this job',
        'across all towers',
        'overall',
        'for all wings',
        'at main intake',
      ],
    },
  },

  // 13. question.run_checks
  {
    cls: 'question.run_checks',
    pattern: '{lead} failing checks {tail}',
    slots: {
      lead: ['show', 'list', 'find', 'check', 'display', 'get', 'fetch', 'pull up'],
      tail: [
        'for the campus',
        'in this job',
        'across all towers',
        'for all wings',
        'right now',
        'before issue',
        'for review',
        'across all risers',
      ],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} any failures {tail}',
    slots: {
      lead: ['are there', 'check for', 'show', 'list', 'find', 'report'],
      tail: [
        'for the campus',
        'in this job',
        'across all towers',
        'for all wings',
        'before issue',
        'across all risers',
        'in this revision',
      ],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} warnings {tail}',
    slots: {
      lead: ['show', 'list', 'any', 'are there any'],
      tail: [
        'for the campus',
        'in this job',
        'across all towers',
        'for all wings',
        'before issue',
        'across all risers',
        'in this revision',
        'right now',
      ],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{lead} needs checking {tail}',
    slots: {
      lead: ['what', 'show what', 'tell me what', 'check what'],
      tail: [
        'for the campus',
        'in this job',
        'across all towers',
        'for all wings',
        'before issue',
        'in this revision',
      ],
    },
  },
  {
    cls: 'question.run_checks',
    pattern: '{cmd}',
    slots: {
      cmd: [
        'run checks',
        'run compliance',
        'run compliance checks',
        'check project',
        'compliance checks',
        'run all checks',
      ],
    },
  },

  // 14. question.list_changes
  {
    cls: 'question.list_changes',
    pattern: '{lead} changes {when} {tail}',
    slots: {
      lead: ['show', 'list', 'what', 'which', 'any', 'recent'],
      when: ['today', 'yesterday', 'this week', 'last week'],
      tail: [
        'in this job',
        'for the campus',
        'across all towers',
        'for all wings',
        'in this revision',
        'before issue',
      ],
    },
  },
  {
    cls: 'question.list_changes',
    pattern: 'what changed {when} {tail}?',
    slots: {
      when: ['today', 'yesterday', 'this week', 'last week'],
      tail: [
        'in this job',
        'for the campus',
        'across all towers',
        'for all wings',
        'in this revision',
        'on the risers',
      ],
    },
  },
  {
    cls: 'question.list_changes',
    pattern: '{lead} changed {when}',
    slots: {
      lead: ['show what', 'list what', 'tell me what', 'check what', 'audit what', 'review what'],
      when: ['today', 'yesterday', 'this week', 'last week', 'recently'],
    },
  },

  // 15. refused (rule-caught expansions)
  {
    cls: 'refused',
    pattern: 'use {cores}C x {size} cable for {tag}',
    slots: {
      cores: ['3', '4'],
      size: ['16', '25', '50', '70', '120', '185', '240'],
      tag: FT_PANEL_TAGS.slice(0, 14),
    },
  },
  {
    cls: 'refused',
    pattern: 'set {tag} load to {kw} kW',
    slots: {
      tag: FT_PANEL_TAGS.slice(0, 14),
      kw: ['12', '25', '45', '80', '120', '250', '400'],
    },
  },
  {
    cls: 'refused',
    pattern: '{verb} {tag} from the project',
    slots: {
      verb: ['delete', 'remove', 'replace', 'resize'],
      tag: FT_PANEL_TAGS.slice(0, 18),
    },
  },
  {
    cls: 'refused',
    pattern: 'move {tag} to {lvl}',
    slots: {
      tag: FT_PANEL_TAGS.slice(0, 18),
      lvl: FT_LEVEL_CODES.slice(0, 8),
    },
  },
  {
    cls: 'refused',
    pattern: 'add {n1} SMDBs and {n2} DBs',
    slots: {
      n1: ['15', '20', '25', '30'],
      n2: ['36', '40', '45', '50', '60'],
    },
  },
  {
    cls: 'refused',
    pattern: 'add {count} {btype}',
    slots: {
      count: ['51', '55', '60', '68', '75', '88', '95', '120', '150', '200'],
      btype: ['DBs', 'SMDBs', 'EDBs', 'MCCs', 'distribution boards', 'sub-main boards'],
    },
  },
  {
    cls: 'refused',
    pattern: 'rename {tag} to {bad}',
    slots: {
      tag: FT_PANEL_TAGS.slice(0, 14),
      bad: [
        'DB/41@TEST',
        'PANEL#42!',
        'TAG$43*BAD',
        'BOARD?44+X',
        'VERY-LONG-DISTRIBUTION-BOARD-NAME-EXCEEDING-FORTY-CHARS-99',
        'MAIN-SUB-DISTRIBUTION-PANEL-NORTH-WING-LEVEL-TWENTY-FIVE-99',
      ],
    },
  },
];

/**
 * Parameterized hand-labelled refusal templates for train.jsonl / valid.jsonl,
 * covering all four refusal reasons deeply (especially phrasings beyond strict rules).
 */
export const TRAIN_EXTRA_REFUSAL_TEMPLATES: readonly HandRefusalTemplateDef[] = [
  // engineering-value
  {
    reason: 'engineering-value',
    pattern: '{verb} cable size for {tag}',
    slots: {
      verb: ['pick', 'choose', 'recommend', 'select', 'calculate', 'determine', 'suggest'],
      tag: FT_PANEL_TAGS.slice(0, 16),
    },
  },
  {
    reason: 'engineering-value',
    pattern: '{verb} breaker rating for {tag}',
    slots: {
      verb: ['pick', 'choose', 'select', 'recommend', 'size', 'specify'],
      tag: FT_PANEL_TAGS.slice(0, 16),
    },
  },
  {
    reason: 'engineering-value',
    pattern: 'set diversity factor to {val} on {tag}',
    slots: {
      val: ['0.65', '0.7', '0.75', '0.8', '0.85', '0.9'],
      tag: FT_PANEL_TAGS.slice(0, 12),
    },
  },
  {
    reason: 'engineering-value',
    pattern: 'set power factor to {val} for {tag}',
    slots: {
      val: ['0.8', '0.85', '0.9', '0.92', '0.95'],
      tag: FT_PANEL_TAGS.slice(0, 12),
    },
  },
  {
    reason: 'engineering-value',
    pattern: '{verb} earth conductor size for {tag}',
    slots: {
      verb: ['choose', 'select', 'assign', 'calculate', 'recommend'],
      tag: FT_PANEL_TAGS.slice(0, 12),
    },
  },
  {
    reason: 'engineering-value',
    pattern: '{verb} transformer rating for {bldg}',
    slots: {
      verb: ['pick', 'choose', 'select', 'size', 'recommend'],
      bldg: FT_BUILDINGS.slice(0, 10),
    },
  },

  // edit (delete, move, reparent, clear, merge, split)
  {
    reason: 'edit',
    pattern: '{verb} {tag} from {bldg}',
    slots: {
      verb: ['erase', 'drop', 'purge', 'strip out', 'wipe', 'discard'],
      tag: FT_PANEL_TAGS.slice(0, 16),
      bldg: FT_BUILDINGS.slice(0, 8),
    },
  },
  {
    reason: 'edit',
    pattern: '{verb} {tag} to {lvl}',
    slots: {
      verb: ['relocate', 'shift', 'transfer', 'reposition'],
      tag: FT_PANEL_TAGS.slice(0, 16),
      lvl: FT_LEVEL_CODES.slice(0, 8),
    },
  },
  {
    reason: 'edit',
    pattern: '{verb} {tag} under {parent}',
    slots: {
      verb: ['reparent', 're-feed', 'reconnect', 'reassign'],
      tag: FT_PANEL_TAGS.slice(0, 14),
      parent: ['SMDB-41', 'SMDB-42', 'MDB-41', 'ESMDB-41', 'EMDB-41'],
    },
  },
  {
    reason: 'edit',
    pattern: 'clear all circuits in {tag}',
    slots: { tag: FT_PANEL_TAGS.slice(0, 24) },
  },
  {
    reason: 'edit',
    pattern: 'merge {tag} into MDB-41',
    slots: { tag: FT_PANEL_TAGS.slice(0, 20) },
  },
  {
    reason: 'edit',
    pattern: 'detach {tag} from its feeder',
    slots: { tag: FT_PANEL_TAGS.slice(0, 20) },
  },

  // too-many (>50 boards)
  {
    reason: 'too-many',
    pattern: '{verb} {count} {btype}',
    slots: {
      verb: ['provision', 'insert', 'build', 'spawn', 'generate', 'place'],
      count: [
        'fifty one',
        'fifty five',
        'sixty',
        'sixty five',
        'seventy',
        'eighty',
        'ninety',
        'one hundred',
        'two hundred',
        '52',
        '65',
        '80',
        '100',
        '150',
      ],
      btype: ['DBs', 'SMDBs', 'EDBs', 'distribution boards', 'sub-main panels', 'MCCs'],
    },
  },
  {
    reason: 'too-many',
    pattern: 'create {count} {btype} across {bldg}',
    slots: {
      count: ['54', '62', '70', '85', '105', '130', 'seventy five', 'ninety'],
      btype: ['final boards', 'distribution boards', 'emergency DBs', 'SMDBs'],
      bldg: FT_BUILDINGS.slice(0, 8),
    },
  },

  // not-supported (off-topic / unsupported actions)
  {
    reason: 'not-supported',
    pattern: '{verb} {what} {dest}',
    slots: {
      verb: ['export', 'email', 'send', 'upload', 'sync', 'share', 'print'],
      what: [
        'the panel schedule',
        'this project',
        'the single-line diagram',
        'the BOQ',
        'the fault report',
        'all drawings',
      ],
      dest: [
        'to the client',
        'as a PDF',
        'to cloud storage',
        'to a spreadsheet',
        'to the site office',
        'to the printer',
      ],
    },
  },
  {
    reason: 'not-supported',
    pattern: '{action} for {bldg}',
    slots: {
      action: [
        'run a 3D BIM clash check',
        'render a 3D elevation',
        'run a lighting lux calculation',
        'run an arc flash simulation',
        'run a harmonic study',
        'calculate project tender cost',
        'generate a client invoice',
        'draft a site inspection email',
        'book a coordination meeting',
        'check the weather forecast',
        'translate the specification to French',
        'write a handover letter',
      ],
      bldg: FT_BUILDINGS.slice(0, 12),
    },
  },
  {
    reason: 'not-supported',
    pattern: 'open {tag} in 3D view',
    slots: { tag: FT_PANEL_TAGS.slice(0, 20) },
  },
];
