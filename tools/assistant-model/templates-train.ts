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

/** Exact reader refusal messages per refusal reason used in train.jsonl / valid.jsonl targets. */
export const TRAIN_REFUSAL_MESSAGES = {
  'engineering-value':
    "I don't choose ratings, cable sizes, breakers or loads. Enter them on the board or circuit.",
  edit: "I can rename panels (by level, renumber, or one name). Delete and move are on the board's menu.",
  'too-many': 'Too many boards (limit is 50). Split this into smaller steps.',
  'not-supported': 'That action is not supported.',
} as const;

export const TRAIN_PANEL_NAME_TOO_LONG_MSG = 'Panel names can be at most 40 characters.';
export const TRAIN_PANEL_NAME_INVALID_CHARS_MSG =
  'Panel names can only use letters, digits, spaces, -, _ and .';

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

// ============================================================================
// Round 2: high-variety pools and programmatic candidate generators
// (used only for train.jsonl / valid.jsonl; never touches testset or train-seed)
// ============================================================================

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffleCopy<T>(arr: readonly T[], rng: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

const R2_NAME_ADJECTIVES = [
  'Alder', 'Ashford', 'Bayside', 'Belmont', 'Brampton', 'Briar', 'Cairn', 'Camden',
  'Chalk', 'Clifton', 'Corbel', 'Cromwell', 'Dorset', 'Dunmore', 'Elmwood', 'Fairfax',
  'Fenwick', 'Garrick', 'Glendale', 'Halcyon', 'Harbour', 'Hawthorn', 'Heathrow',
  'Holborn', 'Kennington', 'Kew', 'Langley', 'Larkspur', 'Lombard', 'Marlow',
  'Mayfair', 'Moorgate', 'Newhaven', 'Norwich', 'Oakridge', 'Pembrook', 'Putney',
  'Redhill', 'Richmond', 'Saffron', 'Salisbury', 'Savoy', 'Shoreditch', 'Somerset',
  'Southwark', 'Stamford', 'Surrey', 'Thames', 'Trafalgar', 'Vauxhall', 'Waverley',
  'Westminster', 'Whitby', 'Wimbledon', 'Al-Bahr', 'Al-Fajr', 'Al-Maha', 'Al-Noor',
  'Al-Raha', 'Al-Safa', 'Al-Waha', 'Al-Zahi', 'Corniche', 'Dunes', 'Lagoon', 'Oasis',
  'Mirage', 'Palm', 'Pearl', 'Sands', 'Creek', 'Marina', 'Cove', 'Crescent',
];

const R2_NAME_NOUNS = [
  'Centre', 'Center', 'Gardens', 'House', 'Court', 'Square', 'Mews', 'Quay',
  'Wharf', 'Walk', 'Gate', 'Place', 'Close', 'Green', 'Cross', 'Exchange',
  'Works', 'Mill', 'Pavilion', 'Theatre', 'Theater', 'Chambers', 'Arcade',
  'Terrace', 'Point', 'Quarter', 'Heights', 'Residences', 'Lofts', 'Suites',
  'Promenade', 'Boulevard', 'Plaza', 'Commons', 'Park', 'Campus', 'Hub',
  'Annex', 'Gallery', 'Hall', 'Clinic', 'Depot', 'Terminal', 'Tower', 'Podium',
];

const R2_NAME_QUALIFIERS = [
  '', '', '', '', ' Phase 2', ' Phase 3', ' North', ' South', ' East', ' West',
  ' Extension', ' Fit-Out', ' Redevelopment', ' Refurbishment', ' Stage 1',
  ' Wing B', ' Block C', ' Tower 2', ' Annex', ' Upgrade', ' Complex',
];

const R3_EXTRA_PROJECT_NAMES = [
  'Metro Line 4 Station', 'Royal Palms Villa 12', 'Jebel Ali Cold Store',
  'Harbour Hotel & Spa', 'Downtown Retail Fit-Out', 'Northgate Logistics Hub',
  'Tech Park Building 3', 'St Marys Medical Clinic', 'East Ring Substation',
  'Mid-Town Commercial', 'Al-Reem Mixed-Use', 'G+12 Commercial Tower',
  'B+G+8 Residential', 'HQ Annex Refurbishment', 'Airport Cargo Terminal 2',
  'Port Rashid Warehouse', 'Greenfield Solar Farm', 'Westside Data Centre',
  'Civic Arts & Science Hall', 'Riverside Office Fitout', 'Palm View Villas',
  'Marina Creek Promenade', 'Old Town Boutique Hotel', 'Central Rail Depot',
  'Industrial Zone Plot 45', 'Southbank Student Housing', 'Kingsway Retail Park',
  'Newhaven Ferry Terminal', 'Highland Water Treatment', 'Oakwood Care Home',
  'Bayside Sports Complex', 'Crown Plaza Extension', 'Silverstone Workshop',
  'Harbourview Apartments', 'Meadowbrook Primary School', 'Clearwater Filtration Plant',
  'WESTGATE DEPOT', 'NORTH PIER TERMINAL', 'EAST BAY SUBSTATION', 'SOUTH CAMPUS LAB',
  'new warehouse block', 'westside clinic fitout', 'downtown office tower', 'marina retail podium',
];

function makeProjectName(rng: () => number): string {
  const mode = Math.floor(rng() * 6);
  if (mode === 0) {
    const base = pick(R3_EXTRA_PROJECT_NAMES, rng);
    return rng() < 0.35 ? `${base} ${1 + Math.floor(rng() * 19)}` : base;
  }
  if (mode === 1) {
    // 3-word or alphanumeric project name
    const n = 1 + Math.floor(rng() * 40);
    return `${pick(R2_NAME_ADJECTIVES, rng)} ${pick(R2_NAME_NOUNS, rng)} ${n}`;
  }
  if (mode === 2) {
    // Lowercase or ALL CAPS variant
    const raw = `${pick(R2_NAME_ADJECTIVES, rng)} ${pick(R2_NAME_NOUNS, rng)}${pick(R2_NAME_QUALIFIERS, rng)}`;
    return rng() < 0.5 ? raw.toLowerCase() : raw.toUpperCase();
  }
  if (mode === 3) {
    // Hyphenated or ampersand style
    return rng() < 0.5
      ? `${pick(R2_NAME_ADJECTIVES, rng)}-${pick(R2_NAME_NOUNS, rng)} ${pick(['Hub', 'Tower', 'Park', 'Wing', 'Phase 1'], rng)}`
      : `${pick(R2_NAME_ADJECTIVES, rng)} & ${pick(R2_NAME_ADJECTIVES, rng)} ${pick(R2_NAME_NOUNS, rng)}`;
  }
  return `${pick(R2_NAME_ADJECTIVES, rng)} ${pick(R2_NAME_NOUNS, rng)}${pick(R2_NAME_QUALIFIERS, rng)}`;
}

const R2_NUM_PREFIXES = [
  'J', 'P', 'PRJ', 'JOB', 'REF', 'C', 'E', 'M', 'D', 'W', 'LV', 'MEP', 'EL', 'UK', 'AE', 'B',
  'ENG', 'PR', 'BLD', 'MOD', 'REV',
];

function makeProjectNumber(rng: () => number): string {
  const mode = Math.floor(rng() * 9);
  const pre = pick(R2_NUM_PREFIXES, rng);
  const n2 = 10 + Math.floor(rng() * 90);
  const n3 = 100 + Math.floor(rng() * 900);
  const n4 = 1000 + Math.floor(rng() * 9000);
  const n5 = 10000 + Math.floor(rng() * 90000);
  const yr = 2022 + Math.floor(rng() * 6);
  const letter = String.fromCharCode(65 + Math.floor(rng() * 14));
  if (mode === 0) return `${pre}-${n3}`;
  if (mode === 1) return `${pre}-${yr}-${n3}`;
  if (mode === 2) return `${yr}/${n3}`;
  if (mode === 3) return `${pre}-${n4}${letter}`;
  if (mode === 4) return `${pre}${yr % 100}-${n3}`;
  if (mode === 5) return `${n5}`;
  if (mode === 6) return `${pre}/${yr % 100}/${n3}`;
  if (mode === 7) return `${pre}.${n4}`;
  return `${yr}-${n2}-${n3}${letter}`;
}

function makePlotCode(rng: () => number): string {
  const mode = Math.floor(rng() * 10);
  const n2 = 10 + Math.floor(rng() * 89);
  const n3 = 100 + Math.floor(rng() * 900);
  const n4 = 1000 + Math.floor(rng() * 9000);
  const letter = String.fromCharCode(65 + Math.floor(rng() * 14));
  const letter2 = String.fromCharCode(65 + Math.floor(rng() * 14));
  if (mode === 0) return `${n3}-${n3}`;
  if (mode === 1) return `${n2}-${letter}${letter2}`;
  if (mode === 2) return `${letter}-${n3}`;
  if (mode === 3) return `Sector ${n2}-${letter}`;
  if (mode === 4) return `${n3}/${n2}${letter}`;
  if (mode === 5) return `${n3}-${n4}`;
  if (mode === 6) return `Zone ${n2}${letter}-${n3}`;
  if (mode === 7) return `${n4}${letter}`;
  if (mode === 8) return `Block ${1 + Math.floor(rng() * 15)} Lot ${n2}`;
  return `${letter}${letter2}-${n3}-${n2}`;
}

const R2_FIRM_FIRST = [
  'Albion', 'Apex', 'Arden', 'Aurelia', 'Balfour', 'Barclay', 'Barton', 'Bedford',
  'Broadgate', 'Brunel', 'Caledonia', 'Carlisle', 'Cavendish', 'Chancery', 'Cheltenham',
  'Clarendon', 'Cotswold', 'Cumberland', 'Dalton', 'Devonshire', 'Durham', 'Ealing',
  'Exeter', 'Farringdon', 'Finsbury', 'Grosvenor', 'Guildford', 'Hampstead', 'Harrow',
  'Hertford', 'Highgate', 'Islington', 'Kensington', 'Kingston', 'Lancaster', 'Leicester',
  'Lincoln', 'Lombard', 'Malvern', 'Middlesex', 'Monmouth', 'Norfolk', 'Northgate',
  'Oxford', 'Paddington', 'Pembroke', 'Portman', 'Radcliffe', 'Rutland', 'Sandringham',
  'Sheffield', 'Stratford', 'Suffolk', 'Sunderland', 'Tavistock', 'Thornton', 'Truro',
  'Warwick', 'Wellington', 'Winchester', 'Windsor', 'Yorkshire', 'Al-Futtaim', 'Al-Ghurair',
  'Al-Habtoor', 'Al-Majid', 'Al-Naboodah', 'Al-Rostamani', 'Dar-Al-Handasah', 'Gulfstar',
  'Crescentia', 'Orchard', 'Pennine', 'Severn', 'Trent', 'Tyne', 'Wessex',
];

const R2_OWNER_SECOND = [
  'Properties', 'Developments', 'Holdings', 'Estates', 'Realty', 'Land', 'Investments',
  'Group', 'Capital', 'Trust', 'Ventures', 'Asset Management', 'Urban Living', 'Partners',
];

const R2_CONSULTANT_SECOND = [
  'Engineering', 'Consultants', 'Advisory', 'Associates', 'Design Partners', 'MEP',
  'Technical Services', 'Building Services', 'Systems', 'Architects', 'Studio', 'Partners',
];

const R2_CONTRACTOR_SECOND = [
  'Contracting', 'Construction', 'Builders', 'Civil Works', 'Electromechanical',
  'Infrastructure', 'Projects', 'Build', 'Engineering Works', 'Group', 'Contractors',
];

const R2_LEGAL_SUFFIX = ['', '', '', ' Ltd', ' LLP', ' LLC', ' PLC', ' Co', ' Inc', ' Corp', ' WLL'];

const R3_ACRONYMS = [
  'ABC', 'BDP', 'K&M', 'GTC', 'NRE', 'M&E', 'B&R', 'A&H', 'HOK', 'AEC', 'VTA', 'JSC', 'DGC',
  'EMG', 'RKP', 'SBL', 'UHC', 'PWC-M', 'TRG', 'KRA',
];

const R3_PERSON_OR_PUBLIC_OWNERS = [
  'M. Al-Mansoori', 'R. K. Patel', 'J. Smith & Sons', 'H. Al-Qasimi', 'A. Rahman',
  'City Council', 'Ministry of Health', 'National Rail Authority', 'Port Authority',
  'Metro Transit Corp', 'University of Leeds', 'Regional Hospital Trust',
  'Municipal Water Board', 'Civil Aviation Authority', 'Private Villa Owner',
];

function makeFirm(second: readonly string[], rng: () => number, allowOwnerExtras = false): string {
  const mode = Math.floor(rng() * 7);
  if (allowOwnerExtras && mode === 0) {
    return pick(R3_PERSON_OR_PUBLIC_OWNERS, rng);
  }
  if (mode === 1) {
    return `${pick(R3_ACRONYMS, rng)} ${pick(second, rng)}${pick(R2_LEGAL_SUFFIX, rng)}`;
  }
  if (mode === 2) {
    return `${pick(R2_FIRM_FIRST, rng)} & ${pick(R2_FIRM_FIRST, rng)} ${pick(second, rng)}`;
  }
  if (mode === 3) {
    const raw = `${pick(R2_FIRM_FIRST, rng)} ${pick(second, rng)}`;
    return rng() < 0.5 ? raw.toLowerCase() : raw;
  }
  return `${pick(R2_FIRM_FIRST, rng)} ${pick(second, rng)}${pick(R2_LEGAL_SUFFIX, rng)}`;
}

const R2_BLDG_PREFIXES = ['Building', 'Tower', 'Block', 'Villa', 'Wing', 'Podium'];
const R2_BLDG_NAMES = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'N1', 'N2', 'S1', 'S2', 'E1', 'W1',
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '12', '14',
  'North', 'South', 'East', 'West', 'Central', 'Harbour', 'Garden', 'Cedar', 'Opal',
  'Amber', 'Quartz', 'Flint', 'Granite', 'Kestrel', 'Linden', 'Laurel', 'Cypress',
  'Meridian', 'Zenith', 'Solstice', 'Horizon', 'Summit', 'Ridge', 'Beacon', 'Foundry',
  'Albion', 'Camden', 'Clifton', 'Dorset', 'Mayfair', 'Richmond', 'Savoy', 'Thames',
  'Al-Noor', 'Al-Waha', 'Oasis', 'Marina', 'Corniche', 'Jasmine', 'Palm', 'Pearl',
  'Northgate', 'Southgate', 'Eastgate', 'Westgate', 'Riverside', 'Parkside', 'Bayside',
];

function makeBuildingName(rng: () => number): string {
  const pre = pick(R2_BLDG_PREFIXES, rng);
  const name = pick(R2_BLDG_NAMES, rng);
  if (rng() < 0.25) {
    const extra = pick(['North', 'South', 'East', 'West', '1', '2', '3', 'A', 'B'], rng);
    if (extra !== name) return `${pre} ${name} ${extra}`;
  }
  return `${pre} ${name}`;
}

function ordinalSuffixR4(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  const mod10 = n % 10;
  if (mod10 === 1) return 'st';
  if (mod10 === 2) return 'nd';
  if (mod10 === 3) return 'rd';
  return 'th';
}

function spellUpperLevelR4(n: number, rng: () => number): string {
  const ord = `${n}${ordinalSuffixR4(n)}`;
  const forms: string[] = [
    `${n}F`,
    `${n}f`,
    ord,
    `${ord} floor`,
    `${ord} level`,
    `level ${n}`,
    `floor ${n}`,
    `L${n}`,
    `l${n}`,
    `F${n}`,
    `f${n}`,
  ];
  if (n === 1) forms.push('FF', 'ff', 'first', 'first floor', 'the first floor');
  else if (n === 2) forms.push('SF', 'sf', 'second', 'second floor', 'the second floor');
  else if (n === 3) forms.push('TF', 'tf', 'third', 'third floor', 'the third floor');
  else if (n === 4) forms.push('fourth', 'fourth floor', 'the fourth floor');
  else if (n === 5) forms.push('fifth', 'fifth floor', 'the fifth floor');
  const chosen = pick(forms, rng);
  return rng() < 0.12 && !chosen.startsWith('the ') ? `the ${chosen}` : chosen;
}

function makeBuildingLevels(rng: () => number): string {
  const parts: string[] = [];

  // Basements (every spelling + ranges + reversed ranges)
  const bMode = Math.floor(rng() * 11);
  if (bMode === 0) {
    parts.push(
      pick(
        [
          'B1', 'b1', 'basement', 'the basement', 'basement 1', 'basement 1 level',
          'first basement', '1st basement', '1st basement floor',
        ],
        rng,
      ),
    );
  } else if (bMode === 1) {
    parts.push(
      pick(
        [
          'B2, B1',
          'b2, b1',
          'B2 to B1',
          'B2-B1',
          'b2-b1',
          'B2 through B1',
          'B1 to B2',
          'B1-B2',
          'second basement, first basement',
          '2nd basement to 1st basement',
          'second basement to basement',
          'basement 2 to basement 1',
          'basement 2 through basement 1',
          'basement 2, basement 1',
        ],
        rng,
      ),
    );
  } else if (bMode === 2) {
    parts.push(
      pick(
        [
          'B3, B2, B1',
          'b3, b2, b1',
          'B3 to B1',
          'B3-B1',
          'b3-b1',
          'B3 through B1',
          'B1 to B3',
          'B1-B3',
          'third basement, second basement, first basement',
          '3rd basement to 1st basement',
          'third basement to first basement',
          'basement 3 to basement 1',
          'basement 3 through basement 1',
          'basement 3, basement 2, basement 1',
        ],
        rng,
      ),
    );
  } else if (bMode === 3) {
    parts.push(
      pick(
        [
          'B3, B2', 'B3 to B2', 'B2', 'basement 2', '2nd basement', 'second basement',
          'B3', '3rd basement', 'third basement', 'basement 3',
        ],
        rng,
      ),
    );
  }

  // Lower ground
  if (rng() < 0.35) {
    parts.push(
      pick(['LG', 'lg', 'lower ground', 'lower ground floor', 'the lower ground', 'the lower ground floor'], rng),
    );
  }

  // Ground
  if (rng() < 0.88) {
    parts.push(
      pick(
        ['GF', 'gf', 'G', 'g', 'ground', 'ground floor', 'the ground', 'the ground floor', 'level 0', 'L0', 'l0'],
        rng,
      ),
    );
  }

  // Mezzanine
  if (rng() < 0.5) {
    parts.push(
      pick(['M', 'm', 'mezz', 'mezzanine', 'mezzanine floor', 'the mezzanine', 'the mezz'], rng),
    );
  }

  // Upper floors (every spelling, ranges, reversed ranges, mixed-style ranges, multi-range, high-rise up to 40F)
  const uMode = Math.floor(rng() * 11);
  if (uMode === 0) {
    const lo = 1 + Math.floor(rng() * 3);
    const hi = lo + 2 + Math.floor(rng() * 12);
    const kw = pick(['floors', 'levels', 'floor', 'level'], rng);
    const conn = pick([' to ', '-', ' through '], rng);
    if (rng() < 0.2) parts.push(`${kw} ${hi}${conn}${lo}`);
    else parts.push(`${kw} ${lo}${conn}${hi}`);
  } else if (uMode === 1) {
    const lo = 1 + Math.floor(rng() * 3);
    const hi = lo + 2 + Math.floor(rng() * 14);
    const conn = pick([' to ', '-', ' through '], rng);
    const style = Math.floor(rng() * 9);
    if (style === 0) parts.push(`${lo}F${conn}${hi}F`);
    else if (style === 1) parts.push(`L${lo}${conn}L${hi}`);
    else if (style === 2) parts.push(`F${lo}${conn}F${hi}`);
    else if (style === 3) parts.push(`${lo}f${conn}${hi}f`);
    else if (style === 4) parts.push(`l${lo}${conn}l${hi}`);
    else if (style === 5) parts.push(`level ${lo}${conn}level ${hi}`);
    else if (style === 6) parts.push(`floor ${lo}${conn}floor ${hi}`);
    else if (style === 7) parts.push(`${lo}${ordinalSuffixR4(lo)}${conn}${hi}${ordinalSuffixR4(hi)} floor`);
    else parts.push(`${lo}${ordinalSuffixR4(lo)}${conn}${hi}${ordinalSuffixR4(hi)}`);
  } else if (uMode === 2) {
    // Mixed-style or named-ordinal ranges accepted by expandBuildingLevelPart
    parts.push(
      pick(
        [
          'first to third floor',
          'first to fourth floor',
          'first to fifth floor',
          'first to fifth',
          'first through fifth floor',
          'second to fifth floor',
          'second through fourth floor',
          'third to fifth floor',
          '1st to 3rd floor',
          '1st to 4th floor',
          '1st to 5th',
          '1st to 6th floor',
          '1st-5th',
          '1st-8th floor',
          '2nd to 5th floor',
          '2nd through 7th floor',
          'FF to 4F',
          'FF-5F',
          'ff to 6f',
          'FF to TF',
          'SF to 6F',
          'TF to 8F',
          'L1 to 5F',
          'F1 to L6',
          'first floor to 6th floor',
          '5F to 1F',
          '4th to 1st floor',
          'fifth to first floor',
          '10F to 1F',
        ],
        rng,
      ),
    );
  } else if (uMode === 3) {
    // Enumerated upper floors with varied spellings
    const count = 2 + Math.floor(rng() * 5);
    const start = rng() < 0.7 ? 1 : 2;
    for (let i = start; i < start + count; i++) {
      parts.push(spellUpperLevelR4(i, rng));
    }
  } else if (uMode === 4) {
    const count = 2 + Math.floor(rng() * 7);
    const style = Math.floor(rng() * 5);
    for (let i = 1; i <= count; i++) {
      if (style === 0) parts.push(`${i}F`);
      else if (style === 1) parts.push(`L${i}`);
      else if (style === 2) parts.push(`F${i}`);
      else if (style === 3) parts.push(`level ${i}`);
      else parts.push(`${i}${ordinalSuffixR4(i)} floor`);
    }
  } else if (uMode === 5) {
    // Non-contiguous floors
    const picks = pick(
      [
        ['1F', '2F', '4F', '6F'],
        ['L1', 'L3', 'L5'],
        ['1st floor', '3rd floor', '5th floor'],
        ['level 1', 'level 2', 'level 5'],
        ['FF', 'TF', '5F', '7F'],
        ['F1', 'F2', 'F4', 'F8'],
        ['first', 'third', 'fifth', '8F'],
        ['2nd floor', '4th floor', '6th floor'],
      ],
      rng,
    );
    parts.push(...picks);
  } else if (uMode === 6) {
    parts.push(spellUpperLevelR4(1 + Math.floor(rng() * 5), rng));
  } else if (uMode === 7) {
    // High-rise range up to 40F
    const lo = rng() < 0.7 ? 1 : 1 + Math.floor(rng() * 5);
    const hi = 10 + Math.floor(rng() * 31);
    const ordLo = `${lo}${ordinalSuffixR4(lo)}`;
    const ordHi = `${hi}${ordinalSuffixR4(hi)}`;
    parts.push(
      pick(
        [
          `${lo}F to ${hi}F`,
          `${lo}F-${hi}F`,
          `L${lo}-L${hi}`,
          `L${lo} to L${hi}`,
          `F${lo} to F${hi}`,
          `floors ${lo} to ${hi}`,
          `levels ${lo}-${hi}`,
          `levels ${lo} through ${hi}`,
          `${ordLo} to ${ordHi} floor`,
        ],
        rng,
      ),
    );
  } else if (uMode === 8) {
    // Two disjoint ranges (e.g. podium + tower floors)
    const a2 = 2 + Math.floor(rng() * 4);
    const b1 = a2 + 2;
    const b2 = b1 + 2 + Math.floor(rng() * 6);
    parts.push(pick([`1F to ${a2}F`, `L1-L${a2}`, `floors 1 to ${a2}`], rng));
    parts.push(pick([`${b1}F to ${b2}F`, `L${b1}-L${b2}`, `floors ${b1}-${b2}`], rng));
  } else if (uMode === 9) {
    // Single short range 1F..3F/4F/5F in diverse spellings
    const hi = 2 + Math.floor(rng() * 4);
    parts.push(`${spellUpperLevelR4(1, rng)} to ${spellUpperLevelR4(hi, rng)}`);
  } else {
    // No upper floors (e.g. basement + ground + mezzanine + roof)
  }

  // Roof & Upper roof
  if (rng() < 0.8) {
    parts.push(pick(['RF', 'rf', 'roof', 'roof floor', 'the roof', 'the roof floor'], rng));
  }
  if (rng() < 0.45) {
    parts.push(pick(['URF', 'urf', 'upper roof', 'upper roof floor', 'the upper roof', 'the upper roof floor'], rng));
  }

  if (parts.length === 0) {
    parts.push('GF', '1F', 'RF');
  }

  // Frequently shuffle order (45%) so model learns canonical levelRank sorting
  const ordered = rng() < 0.45 ? shuffleCopy(parts, rng) : parts;
  if (ordered.length === 1) return ordered[0];
  const last = ordered[ordered.length - 1];
  const head = ordered.slice(0, -1).join(', ');
  const joiner = pick([', ', ' and ', ' & '], rng);
  return `${head}${joiner}${last}`;
}

const R2_TAG_PREFIXES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'EMDB', 'ESMDB', 'EMCC'] as const;
const R2_TAG_LOCS = ['GF', 'FF', 'SF', 'RF', 'B1', 'B2', 'L1', 'L2', 'L3', 'L4', 'L5', 'M', 'LG'];

/** Generate diverse panel tags including lowercase, spaced, unpadded, and hyphenated forms. */
function makePanelTag(rng: () => number, allowPrefixes: readonly string[] = R2_TAG_PREFIXES): string {
  const pre = pick(allowPrefixes, rng);
  const mode = Math.floor(rng() * 7);
  const n = 1 + Math.floor(rng() * 49);
  const pad = n < 10 ? `0${n}` : `${n}`;
  const rawN = rng() < 0.5 ? `${n}` : pad;

  if (mode === 0) {
    // Standard uppercase hyphenated: DB-03, SMDB-12
    return `${pre}-${pad}`;
  }
  if (mode === 1) {
    // Lowercase no-separator: smdb2, db03, mdb1
    return `${pre.toLowerCase()}${rawN}`;
  }
  if (mode === 2) {
    // Lowercase with space: db 03, smdb 2, mcc 4
    return `${pre.toLowerCase()} ${rawN}`;
  }
  if (mode === 3) {
    // Lowercase with hyphen: db-03, smdb-12
    return `${pre.toLowerCase()}-${rawN}`;
  }
  if (mode === 4) {
    // Uppercase with space or no-sep: DB 03, SMDB2
    return rng() < 0.5 ? `${pre} ${rawN}` : `${pre}${rawN}`;
  }
  if (mode === 5) {
    // Mixed case: Db 3, Smdb 02, Mdb1
    const title = pre[0] + pre.slice(1).toLowerCase();
    const sep = pick([' ', '', '-'], rng);
    return `${title}${sep}${rawN}`;
  }
  // Hyphenated location tag: DB-GF1, smdb-l2-03, DB-L3-04, LV-MDB-01
  const loc = pick(R2_TAG_LOCS, rng);
  const locTag = rng() < 0.5 ? `${pre}-${loc}-${pad}` : `${pre}-${loc}${1 + Math.floor(rng() * 4)}`;
  return rng() < 0.4 ? locTag.toLowerCase() : locTag;
}

const R2_LEVEL_SPELLINGS = [
  'B3', 'basement 3', 'third basement', '3rd basement',
  'B2', 'basement 2', 'second basement', '2nd basement',
  'B1', 'basement', 'basement 1', 'first basement', '1st basement',
  'LG', 'lower ground', 'lower ground floor',
  'GF', 'G', 'ground', 'ground floor', 'level 0', 'L0',
  'M', 'mezz', 'mezzanine', 'mezzanine floor',
  '1F', 'FF', 'first', 'first floor', '1st', '1st floor', 'level 1', 'floor 1', 'L1', 'F1',
  '2F', 'SF', 'second', 'second floor', '2nd', '2nd floor', 'level 2', 'floor 2', 'L2', 'F2',
  '3F', 'TF', 'third', 'third floor', '3rd', '3rd floor', 'level 3', 'floor 3', 'L3', 'F3',
  '4F', 'fourth', 'fourth floor', '4th', '4th floor', 'level 4', 'floor 4', 'L4', 'F4',
  '5F', 'fifth', 'fifth floor', '5th', '5th floor', 'level 5', 'floor 5', 'L5', 'F5',
  '6F', '6th floor', 'level 6', 'L6', 'F6',
  '7F', '7th floor', 'level 7', 'L7',
  '8F', '8th floor', 'level 8', 'L8',
  '9F', 'level 9', 'L9',
  '10F', 'level 10', 'L10',
  'RF', 'roof', 'roof floor',
  'URF', 'upper roof', 'upper roof floor',
];

const R2_BOARD_TERMS_BY_TYPE: Record<string, readonly string[]> = {
  MDB: ['MDB', 'MDBs', 'main distribution board', 'main distribution boards', 'main board', 'main boards'],
  SMDB: ['SMDB', 'SMDBs', 'sub-main', 'sub-mains', 'sub main', 'sub-main board', 'sub-main boards', 'sub main board', 'sub-main distribution board'],
  EMDB: ['EMDB', 'EMDBs', 'emergency MDB', 'emergency MDBs', 'emergency main distribution board', 'emergency main board', 'emergency main boards'],
  ESMDB: ['ESMDB', 'ESMDBs', 'emergency SMDB', 'emergency SMDBs', 'emergency sub-main', 'emergency sub-main board', 'emergency sub-main boards'],
  DB: ['DB', 'DBs', 'distribution board', 'distribution boards', 'final board', 'final boards', 'final distribution board', 'final distribution boards', 'TPN DB', 'TPN DBs', 'SPN DB', 'SPN DBs'],
  EDB: ['EDB', 'EDBs', 'emergency DB', 'emergency DBs', 'emergency distribution board', 'emergency distribution boards'],
  MCC: ['MCC', 'MCCs', 'motor control centre', 'motor control centres', 'motor control center', 'motor control centers'],
  EMCC: ['EMCC', 'EMCCs', 'emergency MCC', 'emergency MCCs', 'emergency motor control centre', 'emergency motor control centres', 'emergency motor control center'],
};

const R2_COUNT_WORDS: Readonly<Record<number, string>> = {
  1: 'one',
  2: 'two',
  3: 'three',
  4: 'four',
  5: 'five',
  6: 'six',
  7: 'seven',
  8: 'eight',
  9: 'nine',
  10: 'ten',
  12: 'twelve',
  15: 'fifteen',
  20: 'twenty',
  24: 'twenty-four',
  25: 'twenty five',
  30: 'thirty',
  35: 'thirty-five',
  40: 'forty',
  45: 'forty-five',
  50: 'fifty',
};

function formatBoardCount(n: number, btype: string, rng: () => number): string {
  const terms = R2_BOARD_TERMS_BY_TYPE[btype];
  let cnt: string;
  const word = R2_COUNT_WORDS[n];
  if (n === 1 && rng() < 0.3) {
    cnt = rng() < 0.5 ? '1' : 'one';
  } else if (word && rng() < 0.32) {
    cnt = word;
  } else {
    cnt = `${n}`;
  }
  const term = pick(terms, rng);
  return `${cnt} ${term}`;
}

const R2_FLOOR_CLAUSES = [
  'from GF to 4F', 'from GF to 5F', 'from GF to 6F', 'from ground to roof',
  'from ground floor to 5th floor', 'from B1 to RF', 'from B2 to 4F',
  'from L1 to L6', 'from L1 to L8', 'from 1F to 5F', 'from 1st to 4th floor',
  'from LG to URF', 'on GF to 3F', 'on B1 to 4F', ', ground to roof',
  ', GF to 5F', ', 1F to 6F', ', B2 to B1',
  'on 1F, 2F and 3F', 'on GF, 1F and 2F', 'on L1, L2, L3 and L4',
  'on B2, B1 and GF', 'on basement, ground and first floor',
  'on GF, M, 1F and 2F', 'on L3, L4 and L5', 'on 2F, 3F, 4F and 5F',
  ', GF, 1F, 2F and RF', ', L1, L2 and L3', ', ground, first and second floor',
];

const R2_VIEW_TERMS = [
  'schedule', 'schedules', 'load schedule', 'load schedules',
  'sld', 'single line', 'single-line', 'single line diagram', 'single-line diagram',
  'cad', 'cad drawing', 'cad drawings', 'floor plan', 'floorplan', 'drawing', 'drawings', 'plan', 'plans',
  'boq', 'bill of quantities',
  'documents', 'document', 'reports', 'report', 'docs',
  'settings', 'setting', 'project settings',
];

const R2_GOTO_TOPICS = [
  ...FT_GOTO_TOPICS,
  'basement lighting', 'rooftop chiller', 'domestic water pump', 'jockey pump',
  'staircase pressurisation', 'basement ventilation', 'car park lighting',
  'emergency lighting', 'kitchen extract', 'facade lighting', 'landscape lighting',
  'ev charger', 'solar inverter', 'ats panel', 'capacitor panel', 'transfer switch',
  'fire alarm', 'bms panel', 'data rack', 'pantry sockets', 'reception lighting',
  'corridor lighting', 'pool pump', 'irrigation pump', 'sewage pump', 'sump pump',
];

export const R2_LOWER_AND_MIXED_FOLDER_TEMPLATES = [
  'commercial tower', 'residential villa', 'retail mall', 'hospital wing',
  'school block', 'warehouse unit', 'industrial plant', 'hotel podium',
  'office fit-out', 'data centre', 'cold storage', 'metro station',
  'community centre', 'mixed-use tower', 'substation room', 'parking deck',
  'medical clinic', 'logistics hub', 'sports hall', 'library annex',
  'fire station', 'shopping arcade', 'airport concourse', 'research lab',
  'cinema multiplex', 'water treatment', 'district cooling', 'pumping station',
  'car showroom', 'transit hub', 'training centre', 'aquatic centre',
  'food court', 'bus garage', 'science park', 'concert hall',
  'print works', 'packing plant', 'greenhouse complex', 'ferry terminal',
  'mosque annex', 'clinic fitout', 'retail kiosk', 'staff quarters',
  'guard house', 'plant room', 'boiler house', 'workshop bay',
  'UK residential', 'GCC villa', 'MEP standard', 'LV commercial',
  'HV substation', 'IT data centre', 'BS7671 office', 'IEC industrial',
  'Phase-2 retail', 'B2B warehouse', 'standard villa', 'default commercial',
  'high-rise residential', 'low-rise office', 'light industrial', 'heavy industrial',
  ...FT_FOLDER_TEMPLATES,
];

const R2_RENAME_TARGETS = [
  ...FT_RENAME_TARGETS,
  'DB-GF-01', 'DB-GF-02', 'DB-FF-01', 'DB-L1-01', 'DB-L2-02', 'DB-L3-03',
  'DB-B1-01', 'DB-RF-01', 'DB-HVAC-01', 'DB-LIGHT-01', 'DB-POWER-02',
  'SMDB-GF-01', 'SMDB-L1-01', 'SMDB-NORTH-01', 'SMDB-SOUTH-02', 'SMDB-B1-01',
  'MDB-MAIN-01', 'MDB-INTAKE-01', 'EDB-LIFE-01', 'EDB-EXIT-02', 'MCC-PUMP-01',
  'MCC-CHILLER-02', 'EMCC-SMOKE-02', 'ESMDB-GF-01', 'EMDB-GEN-01',
  // Lowercase / mixed targets (reader uppercases them in expected.command.to)
  'db-pantry-01', 'db-server-02', 'db-kitchen-01', 'db-lighting-gf',
  'smdb-west-01', 'smdb-east-02', 'smdb-podium-1', 'mdb-north-1',
  'edb-stair-01', 'mcc-ahu-02', 'emcc-fan-01', 'db-rooftop-01',
  'db-workshop-4', 'db-lobby-gf', 'db-carpark-b1', 'db-chiller-rf',
];

function generateProjectDetailsCandidates(rng: () => number, count: number): string[] {
  const fields = ['name', 'number', 'plot', 'owner', 'consultant', 'contractor'] as const;
  const out: string[] = [];

  for (let i = 0; i < count; i++) {
    // Choose subset size 1..6, well distributed across all sizes and orders
    const sizePool = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5, 5, 6];
    const k = pick(sizePool, rng);
    const chosen = shuffleCopy(fields, rng).slice(0, k);
    const sepMode = Math.floor(rng() * 4);

    const segs: string[] = [];
    for (let idx = 0; idx < chosen.length; idx++) {
      const f = chosen[idx];
      if (f === 'name') {
        const val = makeProjectName(rng);
        const key =
          idx === 0
            ? k === 1
              ? pick(['project:', 'new project:', 'project name:', 'project', 'new project', 'project name'], rng)
              : pick(['project:', 'new project:', 'project name:', 'project', 'new project', 'name:', 'project name'], rng)
            : pick(['project name:', 'name:', 'project name', 'name'], rng);
        segs.push(`${key} ${val}`);
      } else if (f === 'number') {
        const val = makeProjectNumber(rng);
        const key =
          k === 1
            ? pick(['project no:', 'project no.', 'project no', 'project number:', 'project number', 'project #', 'project #:'], rng)
            : pick(['project no:', 'project no.', 'project no', 'project number:', 'project number', 'project #', 'no:', 'no.', 'no', 'number:', 'number', '#'], rng);
        segs.push(`${key} ${val}`);
      } else if (f === 'plot') {
        const val = makePlotCode(rng);
        const key = pick(['plot:', 'plot', 'plot no:', 'plot no.', 'plot no', 'plot number:', 'plot number', 'plot #', 'plot #:'], rng);
        segs.push(`${key} ${val}`);
      } else if (f === 'owner') {
        const val = makeFirm(R2_OWNER_SECOND, rng, true);
        const key = pick(['owner:', 'client:', 'owner', 'client'], rng);
        segs.push(`${key} ${val}`);
      } else if (f === 'consultant') {
        const val = makeFirm(R2_CONSULTANT_SECOND, rng);
        const key = pick(['consultant:', 'consultant'], rng);
        segs.push(`${key} ${val}`);
      } else {
        const val = makeFirm(R2_CONTRACTOR_SECOND, rng);
        const key = pick(['contractor:', 'contractor'], rng);
        segs.push(`${key} ${val}`);
      }
    }

    if (sepMode === 0) out.push(segs.join(', '));
    else if (sepMode === 1) out.push(segs.join('; '));
    else if (sepMode === 2) out.push(segs.join(rng() < 0.5 ? ',' : ';'));
    else {
      // Mixed commas and semicolons in the same sentence
      let line = segs[0];
      for (let j = 1; j < segs.length; j++) {
        line += (rng() < 0.5 ? ', ' : '; ') + segs[j];
      }
      out.push(line);
    }
  }
  return out;
}

function generateBuildingCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const bldg = makeBuildingName(rng);
    const lvls = makeBuildingLevels(rng);
    const isColonOk = /^(?:Building|Tower|Block)\b/i.test(bldg);
    const tail = rng() < 0.12 ? ` ${pick(['floors', 'levels'], rng)}` : '';
    const mode = Math.floor(rng() * (isColonOk ? 15 : 13));
    if (mode === 0) out.push(`add ${bldg} with ${lvls}${tail}`);
    else if (mode === 1) out.push(`create ${bldg} with ${lvls}${tail}`);
    else if (mode === 2) out.push(`new ${bldg} with ${lvls}${tail}`);
    else if (mode === 3) out.push(`set up ${bldg} with ${lvls}${tail}`);
    else if (mode === 4) out.push(`setup ${bldg} with ${lvls}${tail}`);
    else if (mode === 5) out.push(`${bldg} with ${lvls}${tail}`);
    else if (mode === 6) out.push(`${bldg} has ${lvls}${tail}`);
    else if (mode === 7) out.push(`create ${bldg} has ${lvls}${tail}`);
    else if (mode === 8) out.push(`${bldg} levels: ${lvls}`);
    else if (mode === 9) out.push(`${bldg} floors: ${lvls}`);
    else if (mode === 10) out.push(`set up ${bldg} floors ${lvls}`);
    else if (mode === 11) out.push(`new ${bldg} levels: ${lvls}`);
    else if (mode === 12) out.push(`add ${bldg} levels ${lvls}`);
    else if (mode === 13) out.push(`${bldg}: ${lvls}`);
    else out.push(`${pick(['add', 'create', 'new', 'set up'], rng)} ${bldg}: ${lvls}`);
  }
  return out;
}

function generateBoardsCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const leads = ['', '', '', 'add ', 'create ', 'set up ', 'setup '];
  const underWords = ['under', 'fed by', 'fed from', 'from'];
  const allTypes = ['MDB', 'SMDB', 'EMDB', 'ESMDB', 'DB', 'EDB', 'MCC', 'EMCC'] as const;

  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 14);

    if (mode === 0) {
      // 1-group total (including all 8 types and boundary counts up to 50)
      const bt = pick(allTypes, rng);
      const n = rng() < 0.12 ? 45 + Math.floor(rng() * 6) : 1 + Math.floor(rng() * 15);
      const floorTail = rng() < 0.25 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(`${lead}${formatBoardCount(n, bt, rng)}${floorTail}`.replace(/\s+,/g, ','));
    } else if (mode === 1) {
      // 1-group under a specific tag (including lowercase/spaced tags) or type
      const bt = pick(['DB', 'EDB', 'SMDB', 'ESMDB', 'MCC', 'EMCC'], rng);
      const n = 1 + Math.floor(rng() * 12);
      const uw = pick(underWords, rng);
      const parent =
        rng() < 0.7
          ? makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB', 'EMDB'])
          : pick(['MDB', 'SMDB', 'EMDB', 'ESMDB'], rng);
      const floorTail = rng() < 0.2 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(`${lead}${formatBoardCount(n, bt, rng)} ${uw} ${parent}${floorTail}`.replace(/\s+,/g, ','));
    } else if (mode === 2) {
      // 1-group per-parent ("each <parent> feeds/has/with <n> <child>" or "<n> <child> per <parent>")
      const bt = pick(['DB', 'EDB', 'MCC', 'EMCC', 'SMDB'], rng);
      const n = 1 + Math.floor(rng() * 8);
      const parent =
        rng() < 0.55
          ? makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB', 'EMDB'])
          : pick(['SMDB', 'MDB', 'ESMDB', 'EMDB'], rng);
      if (rng() < 0.5) {
        const verb = pick(['feeds', 'has', 'with'], rng);
        out.push(`${lead}each ${parent} ${verb} ${formatBoardCount(n, bt, rng)}`);
      } else {
        const floorTail = rng() < 0.2 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
        out.push(`${lead}${formatBoardCount(n, bt, rng)} per ${parent}${floorTail}`.replace(/\s+,/g, ','));
      }
    } else if (mode === 3) {
      // 1-group per-floor with floor range or list
      const bt = pick(['DB', 'SMDB', 'EDB', 'ESMDB', 'MCC', 'EMCC'], rng);
      const n = 1 + Math.floor(rng() * 5);
      const perF = pick(['per floor', 'on each floor', 'each floor'], rng);
      const underPart =
        rng() < 0.35
          ? ` ${pick(underWords, rng)} ${rng() < 0.6 ? makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB']) : pick(['SMDB', 'MDB', 'ESMDB'], rng)}`
          : '';
      const floorTail = rng() < 0.75 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(`${lead}${formatBoardCount(n, bt, rng)}${underPart} ${perF}${floorTail}`.replace(/\s+,/g, ','));
    } else if (mode === 4) {
      // 2-group feeding chain (normal or emergency)
      const emergency = rng() < 0.35;
      const pType = emergency ? pick(['EMDB', 'ESMDB'], rng) : pick(['MDB', 'SMDB'], rng);
      const cType =
        pType === 'MDB'
          ? pick(['SMDB', 'MCC', 'DB'], rng)
          : pType === 'SMDB'
            ? pick(['DB', 'MCC'], rng)
            : pType === 'EMDB'
              ? pick(['ESMDB', 'EMCC', 'EDB'], rng)
              : pick(['EDB', 'EMCC'], rng);
      const n1 = 1 + Math.floor(rng() * 3);
      const n2 = 2 + Math.floor(rng() * 8);
      const joiner = pick([' feeding ', ' feeds ', ' each feeding ', ' each with ', ' each has ', ', ', ' and '], rng);
      const floorTail = rng() < 0.2 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(`${lead}${formatBoardCount(n1, pType, rng)}${joiner}${formatBoardCount(n2, cType, rng)}${floorTail}`.replace(/\s+,/g, ','));
    } else if (mode === 5) {
      // 2-group with explicit under tags or ", then"
      const n1 = 1 + Math.floor(rng() * 6);
      const n2 = 1 + Math.floor(rng() * 6);
      const t1 = makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB']);
      const t2 = makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB', 'EMDB']);
      const b1 = pick(['DB', 'MCC', 'SMDB'], rng);
      const b2 = pick(['DB', 'EDB', 'MCC', 'EMCC'], rng);
      const joiner = pick([', ', ' and ', ', then ', ', and '], rng);
      out.push(
        `${lead}${formatBoardCount(n1, b1, rng)} ${pick(underWords, rng)} ${t1}${joiner}${formatBoardCount(n2, b2, rng)} ${pick(underWords, rng)} ${t2}`,
      );
    } else if (mode === 6) {
      // 3-group hierarchy: MDB -> SMDB -> DB (or EMDB -> ESMDB -> EDB)
      const emerg = rng() < 0.35;
      const [t1, t2, t3] = emerg ? ['EMDB', 'ESMDB', 'EDB'] : ['MDB', 'SMDB', 'DB'];
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 5);
      const n3 = 2 + Math.floor(rng() * 6);
      const j1 = pick([' feeding ', ' feeds ', ', ', ' and '], rng);
      const j2 = pick([', each feeding ', ', each with ', ', each has ', ' feeding ', `, then `], rng);
      const under3 = j2 === ', then ' ? ` under ${t2}` : '';
      const floorTail = rng() < 0.2 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(
        `${lead}${formatBoardCount(n1, t1, rng)}${j1}${formatBoardCount(n2, t2, rng)}${j2}${formatBoardCount(n3, t3, rng)}${under3}${floorTail}`.replace(/\s+,/g, ','),
      );
    } else if (mode === 7) {
      // 3-group with MCC/EMCC branch: MDB -> SMDB + MCC (or EMDB -> ESMDB + EMCC)
      const emerg = rng() < 0.3;
      const [t1, t2, t3] = emerg ? ['EMDB', 'ESMDB', 'EMCC'] : ['MDB', 'SMDB', 'MCC'];
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 5);
      const n3 = 1 + Math.floor(rng() * 4);
      const j1 = pick([' feeding ', ', ', ' and '], rng);
      const j2 = pick([' and ', ', ', ', then '], rng);
      const u3 = pick([` under ${t1}`, ` under ${t2}`, ` fed by ${t1}`], rng);
      out.push(
        `${lead}${formatBoardCount(n1, t1, rng)}${j1}${formatBoardCount(n2, t2, rng)}${j2}${formatBoardCount(n3, t3, rng)}${u3}`,
      );
    } else if (mode === 8) {
      // 3-group under distinct tags: DBs under smdb-1, DBs under smdb-2, EDBs under esmdb-1
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const n3 = 1 + Math.floor(rng() * 4);
      const tag1 = makePanelTag(rng, ['SMDB']);
      const tag2 = makePanelTag(rng, ['SMDB']);
      const tag3 = makePanelTag(rng, ['ESMDB', 'MDB', 'EMDB']);
      const b3 = pick(['EDB', 'MCC', 'EMCC', 'DB'], rng);
      const j1 = pick([', ', ' and '], rng);
      const j2 = pick([', ', ', and ', ', then '], rng);
      out.push(
        `${lead}${formatBoardCount(n1, 'DB', rng)} ${pick(underWords, rng)} ${tag1}${j1}${formatBoardCount(n2, 'DB', rng)} ${pick(underWords, rng)} ${tag2}${j2}${formatBoardCount(n3, b3, rng)} ${pick(underWords, rng)} ${tag3}`,
      );
    } else if (mode === 9) {
      // 4-group full normal system: MDB -> SMDB -> DB + MCC
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 4);
      const n3 = 2 + Math.floor(rng() * 5);
      const n4 = 1 + Math.floor(rng() * 3);
      const j1 = pick([' feeding ', ', '], rng);
      const j2 = pick([', each feeding ', ' feeding ', ', then '], rng);
      const u3 = j2 === ', then ' ? ' under SMDB' : '';
      const j3 = pick([', and ', ' and ', ', then ', ', '], rng);
      const u4 = pick([' under MDB', ' under SMDB', ` under ${makePanelTag(rng, ['MDB', 'SMDB'])}`], rng);
      out.push(
        `${lead}${formatBoardCount(n1, 'MDB', rng)}${j1}${formatBoardCount(n2, 'SMDB', rng)}${j2}${formatBoardCount(n3, 'DB', rng)}${u3}${j3}${formatBoardCount(n4, 'MCC', rng)}${u4}`,
      );
    } else if (mode === 10) {
      // 4-group normal + emergency dual hierarchy: MDB -> SMDB, EMDB -> ESMDB
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 2);
      const n4 = 1 + Math.floor(rng() * 4);
      const jMid = pick([', ', ' and ', ', then '], rng);
      out.push(
        `${lead}${formatBoardCount(n1, 'MDB', rng)} feeding ${formatBoardCount(n2, 'SMDB', rng)}${jMid}${formatBoardCount(n3, 'EMDB', rng)} feeding ${formatBoardCount(n4, 'ESMDB', rng)}`,
      );
    } else if (mode === 11) {
      // 4-group emergency full system: EMDB -> ESMDB -> EDB + EMCC
      const n1 = 1;
      const n2 = 1 + Math.floor(rng() * 3);
      const n3 = 2 + Math.floor(rng() * 4);
      const n4 = 1 + Math.floor(rng() * 2);
      const j2 = pick([', each feeding ', ' feeding '], rng);
      const j3 = pick([', and ', ' and ', ', then '], rng);
      out.push(
        `${lead}${formatBoardCount(n1, 'EMDB', rng)} feeding ${formatBoardCount(n2, 'ESMDB', rng)}${j2}${formatBoardCount(n3, 'EDB', rng)}${j3}${formatBoardCount(n4, 'EMCC', rng)} under EMDB`,
      );
    } else if (mode === 12) {
      // 4-group SMDB -> DB + ESMDB -> EDB (optionally per floor)
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 2);
      const n4 = 1 + Math.floor(rng() * 3);
      const perF = rng() < 0.4 ? ` ${pick(['per floor', 'on each floor'], rng)}` : '';
      const floorTail = perF && rng() < 0.7 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(
        `${lead}${formatBoardCount(n1, 'SMDB', rng)} feeding ${formatBoardCount(n2, 'DB', rng)}, ${formatBoardCount(n3, 'ESMDB', rng)} feeding ${formatBoardCount(n4, 'EDB', rng)}${perF}${floorTail}`.replace(/\s+,/g, ','),
      );
    } else {
      // 2- or 3-group per-floor with floor range/list
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 4);
      const perF = pick(['per floor', 'on each floor'], rng);
      const floorTail = pick(R2_FLOOR_CLAUSES, rng);
      if (rng() < 0.5) {
        out.push(
          `${lead}${formatBoardCount(n1, 'SMDB', rng)} and ${formatBoardCount(n2, 'DB', rng)} ${perF} ${floorTail}`.replace(/\s+,/g, ','),
        );
      } else {
        const n3 = 1 + Math.floor(rng() * 2);
        out.push(
          `${lead}${formatBoardCount(n1, 'SMDB', rng)} feeding ${formatBoardCount(n2, 'DB', rng)} and ${formatBoardCount(n3, 'EDB', rng)} under ESMDB ${perF} ${floorTail}`.replace(/\s+,/g, ','),
        );
      }
    }
  }
  return out;
}

function generateGotoCandidates(rng: () => number, count: number): string[] {
  const verbs = ['open', 'show', 'show me', 'go to', 'goto', 'take me to', 'jump to'];
  const out: string[] = [];

  for (let i = 0; i < count; i++) {
    const verb = pick(verbs, rng);
    const mode = Math.floor(rng() * 8);

    if (mode === 0 || mode === 1) {
      // Bare tag with goto verb (key contrast vs get_panel!)
      const tag = makePanelTag(rng);
      const optThe = rng() < 0.15 ? 'the ' : '';
      out.push(`${verb} ${optThe}${tag}`);
    } else if (mode === 2) {
      // Verb + tag + view
      const tag = makePanelTag(rng);
      const view = pick(R2_VIEW_TERMS, rng);
      out.push(`${verb} ${tag} ${view}`);
    } else if (mode === 3) {
      // Verb + view + of/for + tag
      const tag = makePanelTag(rng);
      const view = pick(R2_VIEW_TERMS, rng);
      const prep = pick(['for', 'of'], rng);
      const optThe = rng() < 0.4 ? 'the ' : '';
      out.push(`${verb} ${optThe}${view} ${prep} ${tag}`);
    } else if (mode === 4) {
      // Verb-less: <tag> <view>
      const tag = makePanelTag(rng);
      const view = pick(R2_VIEW_TERMS, rng);
      out.push(`${tag} ${view}`);
    } else if (mode === 5) {
      // Verb + view alone
      const view = pick(R2_VIEW_TERMS, rng);
      const optThe = view === 'bill of quantities' ? 'the ' : rng() < 0.35 ? 'the ' : '';
      out.push(`${verb} ${optThe}${view}`);
    } else if (mode === 6) {
      // Legitimate cable/circuit results navigation look-alikes (must NOT be refused)
      const phrase = pick(
        [
          'cable results', 'feeder results', 'voltage drop results', 'loading results',
          'cable schedule', 'circuit schedule', 'panel results', 'board results',
        ],
        rng,
      );
      const optTag = rng() < 0.5 ? ` for ${makePanelTag(rng)}` : '';
      out.push(`${verb} ${phrase}${optTag}`);
    } else {
      // Verb + topic (+ optional view)
      const topic = pick(R2_GOTO_TOPICS, rng);
      if (rng() < 0.5) {
        out.push(`${verb} ${topic}`);
      } else {
        out.push(`${verb} ${topic} ${pick(R2_VIEW_TERMS, rng)}`);
      }
    }
  }
  return out;
}

function generateGetPanelCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const tag = makePanelTag(rng);
    const mode = Math.floor(rng() * 11);
    if (mode === 0) out.push(`tell me about ${tag}`);
    else if (mode === 1) out.push(`details of ${tag}`);
    else if (mode === 2) out.push(`details for ${tag}`);
    else if (mode === 3) out.push(`info on ${tag}`);
    else if (mode === 4) out.push(`info about ${tag}`);
    else if (mode === 5) out.push(`info for ${tag}`);
    else if (mode === 6) out.push(`about ${tag}`);
    else if (mode === 7) out.push(`inspect ${tag}`);
    else if (mode === 8) out.push(`describe ${tag}`);
    else if (mode === 9) {
      const prep = pick(['in', 'on', 'for', 'of'], rng);
      out.push(`${pick(['show circuits', 'circuits', 'what are the circuits'], rng)} ${prep} ${tag}`);
    } else {
      out.push(`tell me about ${tag}?`);
    }
  }
  return out;
}

function generateListPanelsCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const allBoardSubjects = [
    'boards', 'panels', 'MDBs', 'SMDBs', 'EMDBs', 'ESMDBs', 'DBs', 'EDBs', 'MCCs', 'EMCCs',
    'distribution boards', 'sub-main boards', 'final boards', 'emergency DBs',
    'motor control centres', 'emergency main boards', 'emergency sub-main boards',
    'emergency motor control centres', 'main boards',
  ];

  for (let i = 0; i < count; i++) {
    const mode = Math.floor(rng() * 10);
    if (mode === 0 || mode === 1 || mode === 2) {
      // 'feeds' queries with varied tag spellings (smdb2, db 03, etc.)
      const tag = makePanelTag(rng);
      const q = rng() < 0.45 ? '?' : '';
      const pat = pick(
        [
          `what feeds ${tag}${q}`,
          `which board feeds ${tag}${q}`,
          `which panel feeds ${tag}${q}`,
          `upstream of ${tag}`,
          `upstream for ${tag}`,
          `parent of ${tag}`,
          `parent for ${tag}`,
          `feeder of ${tag}`,
          `feeder for ${tag}`,
        ],
        rng,
      );
      out.push(pat);
    } else if (mode === 3 || mode === 4 || mode === 5) {
      // Level + optional boardType filter
      const subj = pick(allBoardSubjects, rng);
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const prep = pick(['on', 'at', 'in'], rng);
      const the = rng() < 0.3 ? 'the ' : '';
      const lead = pick(['', 'list ', 'show ', 'find ', 'which ', 'what ', 'list all ', 'show all ', 'find all '], rng);
      const are = (lead === 'which ' || lead === 'what ') && rng() < 0.7 ? 'are ' : '';
      const q = lead === 'which ' || lead === 'what ' ? '?' : '';
      out.push(`${lead}${subj} ${are}${prep} ${the}${lvl}${q}`.replace(/\s{2,}/g, ' ').trim());
    } else if (mode === 6 || mode === 7) {
      // Metric filter on boards/panels
      const subj = pick(['boards', 'panels', 'DBs', 'SMDBs', 'MDBs', 'MCCs'], rng);
      const op = pick(['over', 'above', 'exceeding', 'greater than', 'under', 'below', 'less than', '>', '<'], rng);
      const mKind = Math.floor(rng() * 4);
      const lead = pick(['', 'show ', 'list ', 'which ', 'find '], rng);
      if (mKind === 0) {
        const pct = pick(['40', '50', '60', '70', '75', '80', '85', '90', '95'], rng);
        const metric = pick(['loading', 'utilization', 'utilisation'], rng);
        out.push(`${lead}${subj} with ${metric} ${op} ${pct}%`);
      } else if (mKind === 1) {
        const vd = pick(['1.5', '2', '2.5', '3', '3.5', '4', '5'], rng);
        const metric = pick(['voltage drop', 'vd'], rng);
        out.push(`${lead}${subj} with ${metric} ${op} ${vd}%`);
      } else if (mKind === 2) {
        const ka = pick(['6', '10', '15', '20', '25', '35', '50'], rng);
        const metric = pick(['fault current', 'fault level', 'isc'], rng);
        out.push(`${lead}${subj} with ${metric} ${op} ${ka} kA`);
      } else {
        const amps = pick(['63', '100', '160', '250', '400', '630', '800'], rng);
        out.push(`${lead}${subj} with current ${op} ${amps} amps`);
      }
    } else if (mode === 8) {
      // Over-limit filter
      const subj = pick(['boards', 'panels'], rng);
      const metric = pick(['loading', 'voltage drop', 'vd', 'fault'], rng);
      out.push(`${pick(['show ', 'list ', 'which ', ''], rng)}${subj} over the ${metric} limit`);
    } else {
      // General list panels
      out.push(
        pick(
          [
            'list boards', 'list panels', 'list all boards', 'list all panels',
            'show boards', 'show panels', 'show all boards', 'show all panels',
            'how many boards', 'how many panels', 'how many boards are there?',
            'how many panels are there?', 'which boards are there?', 'what panels are there?',
            'all boards', 'all panels',
          ],
          rng,
        ),
      );
    }
  }
  return out;
}

function generateJobFolderCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const tpl = pick(R2_LOWER_AND_MIXED_FOLDER_TEMPLATES, rng);
    const mode = Math.floor(rng() * 6);
    if (mode === 0) out.push(`${pick(['make', 'create', 'set up', 'setup', 'generate', 'new', 'build', 'use'], rng)} job folder from ${tpl}`);
    else if (mode === 1) out.push(`${pick(['make', 'create', 'set up', 'use', 'build'], rng)} job folder using ${tpl}`);
    else if (mode === 2) out.push(`${pick(['make', 'create', 'set up', 'use', 'build'], rng)} the ${tpl} job folder`);
    else if (mode === 3) out.push(`${pick(['make', 'create', 'set up', 'generate', 'build'], rng)} ${tpl} folder template`);
    else if (mode === 4) out.push(`job folder: ${tpl}`);
    else out.push(`job folder template ${tpl}`);
  }
  return out;
}

function generateRenameOneCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const from = makePanelTag(rng);
    const to = pick(R2_RENAME_TARGETS, rng);
    const mode = Math.floor(rng() * 6);
    if (mode === 0) out.push(`rename ${from} to ${to}`);
    else if (mode === 1) out.push(`rename ${from} as ${to}`);
    else if (mode === 2) out.push(`rename panel ${from} to ${to}`);
    else if (mode === 3) out.push(`rename board ${from} as ${to}`);
    else if (mode === 4) out.push(`call ${from} ${to}`);
    else out.push(`call ${pick(['panel', 'board', 'the panel', 'the board'], rng)} ${from} ${to}`);
  }
  return out;
}

function generateCircuitResultsCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const subjects = ['circuits', 'circuit', 'cables', 'cable', 'feeders', 'feeder'];
  const leads = ['', 'show ', 'list ', 'find ', 'which ', 'what ', 'any ', 'are there any ', 'how many '];
  const gtOps = ['over', 'above', 'exceeding', 'exceeds', 'greater than', 'more than', '>'];
  const ltOps = ['under', 'below', 'less than', '<'];
  const allOps = [...gtOps, ...ltOps];
  const preps = ['in', 'on', 'for', 'of'];

  for (let i = 0; i < count; i++) {
    const tag = makePanelTag(rng);
    const subj = pick(subjects, rng);
    const lead = pick(leads, rng);
    const qMark = (lead === 'which ' || lead === 'what ' || lead === 'any ' || lead === 'are there any ' || lead === 'how many ') && rng() < 0.7 ? '?' : '';
    const mode = Math.floor(rng() * 12);

    if (mode === 0 || mode === 1) {
      // Panel only
      out.push(`list ${pick(['circuits', 'circuit'], rng)} ${pick(preps, rng)} ${tag}`);
    } else if (mode === 2) {
      // VD filter + panel (panel after or before filter)
      const pct = pick(['1', '1.5', '2', '2.2', '2.5', '3', '3.5', '4', '4.5', '5', '6'], rng);
      const op = pick(allOps, rng);
      const metric = pick(['vd', 'vdrop', 'voltage drop'], rng);
      const prep = pick(preps, rng);
      if (rng() < 0.5) {
        out.push(`${lead}${subj} ${op} ${pct}% ${metric} ${prep} ${tag}${qMark}`.trim());
      } else {
        out.push(`${lead}${subj} ${prep} ${tag} with ${metric} ${op} ${pct}%${qMark}`.trim());
      }
    } else if (mode === 3) {
      // Current filter + panel (both orders)
      const amps = pick(['10', '16', '20', '25', '32', '40', '50', '63', '80', '100', '125', '160', '200', '250'], rng);
      const op = pick(allOps, rng);
      const unit = pick(['A', ' amps', ' amp', ' amperes'], rng);
      const prep = pick(preps, rng);
      if (rng() < 0.5) {
        out.push(`${lead}${subj} ${op} ${amps}${unit} ${prep} ${tag}${qMark}`.trim());
      } else {
        out.push(`${lead}${subj} ${prep} ${tag} with current ${op} ${amps}${unit}${qMark}`.trim());
      }
    } else if (mode === 4) {
      // Loading filter + panel (both orders)
      const pct = pick(['30', '40', '50', '60', '70', '75', '80', '85', '90', '95'], rng);
      const op = pick(allOps, rng);
      const metric = pick(['loading', 'loaded', 'utilization', 'utilisation'], rng);
      const prep = pick(preps, rng);
      if (rng() < 0.5) {
        out.push(`${lead}${subj} with ${metric} ${op} ${pct}% ${prep} ${tag}${qMark}`.trim());
      } else {
        out.push(`${lead}${subj} ${prep} ${tag} with ${metric} ${op} ${pct}%${qMark}`.trim());
      }
    } else if (mode === 5) {
      // Fault kA filter + panel (both orders)
      const ka = pick(['4.5', '6', '8', '10', '12', '15', '18', '20', '25', '30', '35', '50'], rng);
      const op = pick(allOps, rng);
      const metric = pick(['fault current', 'fault level', 'fault', 'isc'], rng);
      const prep = pick(preps, rng);
      if (rng() < 0.5) {
        out.push(`${lead}${subj} with ${metric} ${op} ${ka} kA ${prep} ${tag}${qMark}`.trim());
      } else {
        out.push(`${lead}${subj} ${prep} ${tag} with ${metric} ${op} ${ka} kA${qMark}`.trim());
      }
    } else if (mode === 6) {
      // Over-limit filter (with or without panel)
      const metric = pick(['voltage drop', 'vd', 'loading', 'fault'], rng);
      const op = pick(gtOps, rng);
      const the = rng() < 0.7 ? 'the ' : '';
      if (rng() < 0.65) {
        const prep = pick(preps, rng);
        out.push(`${lead}${subj} ${op} ${the}${metric} limit ${prep} ${tag}${qMark}`.trim());
      } else {
        out.push(`${lead}${subj} ${op} ${the}${metric} limit${qMark}`.trim());
      }
    } else if (mode === 7) {
      // Filter only (no panel): VD / loading / current / fault
      const kind = Math.floor(rng() * 4);
      const op = pick(allOps, rng);
      if (kind === 0) {
        const pct = pick(['1.5', '2', '2.5', '3', '3.5', '4', '5'], rng);
        out.push(`${lead}${subj} with ${pick(['vd', 'vdrop', 'voltage drop'], rng)} ${op} ${pct}%${qMark}`.trim());
      } else if (kind === 1) {
        const pct = pick(['40', '50', '60', '70', '75', '80', '85', '90'], rng);
        out.push(`${lead}${subj} with ${pick(['loading', 'utilization', 'utilisation'], rng)} ${op} ${pct}%${qMark}`.trim());
      } else if (kind === 2) {
        const amps = pick(['16', '20', '32', '50', '63', '100', '125', '160', '250'], rng);
        out.push(`${lead}${subj} with current ${op} ${amps}${pick(['A', ' amps'], rng)}${qMark}`.trim());
      } else {
        const ka = pick(['6', '10', '15', '20', '25', '35', '50'], rng);
        out.push(`${lead}${subj} with ${pick(['fault current', 'fault level', 'isc'], rng)} ${op} ${ka} kA${qMark}`.trim());
      }
    } else if (mode === 8 || mode === 9) {
      // Level + filter (parsed by readCommand without bogus panel extraction)
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const lvlPrep = pick(['on', 'at', 'in'], rng);
      const kind = Math.floor(rng() * 4);
      const op = pick(allOps, rng);
      if (kind === 0) {
        const pct = pick(['1.5', '2', '2.5', '3', '4', '5'], rng);
        out.push(`${lead}${subj} ${lvlPrep} ${lvl} with ${pick(['vd', 'voltage drop'], rng)} ${op} ${pct}%${qMark}`.trim());
      } else if (kind === 1) {
        const pct = pick(['60', '70', '80', '85', '90'], rng);
        out.push(`${lead}${subj} ${lvlPrep} ${lvl} with ${pick(['loading', 'utilization'], rng)} ${op} ${pct}%${qMark}`.trim());
      } else if (kind === 2) {
        const amps = pick(['16', '32', '63', '100', '160'], rng);
        out.push(`${lead}${subj} ${lvlPrep} ${lvl} with current ${op} ${amps}${pick(['A', ' amps'], rng)}${qMark}`.trim());
      } else {
        const metric = pick(['vd', 'voltage drop', 'loading', 'fault'], rng);
        out.push(`${lead}${subj} ${lvlPrep} ${lvl} ${pick(gtOps, rng)} the ${metric} limit${qMark}`.trim());
      }
    } else if (mode === 10) {
      // Panel + level + filter
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const pct = pick(['2', '2.5', '3', '4', '5'], rng);
      const op = pick(allOps, rng);
      out.push(`${lead}${subj} in ${tag} on ${lvl} with ${pick(['vd', 'voltage drop'], rng)} ${op} ${pct}%${qMark}`.trim());
    } else {
      // Bare metric-first filter
      const op = pick(allOps, rng);
      const pct = pick(['2', '3', '4', '5'], rng);
      out.push(`${subj} ${op} ${pct}% ${pick(['vd', 'vdrop', 'voltage drop'], rng)}`);
    }
  }
  return out;
}

function generateListChangesCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const leads = [
    'what changed', 'what has changed', 'show changes', 'show all changes', 'show recent changes',
    'list changes', 'list all changes', 'list recent changes', 'any changes', 'any recent changes',
    'which changes were made', 'show me what changed', 'list what changed', 'recent changes',
    'audit changes', 'review changes', 'check what changed', 'display recent changes',
    'summarize changes', 'fetch recent changes', 'pull up recent changes', 'show the changes',
  ];
  const scopes = [
    '', '', '', ' in the project', ' across the project', ' in this revision',
    ' before submission', ' across all risers', ' across every tower', ' for the complex',
    ' in the model', ' on the schedules', ' so far', ' recently',
  ];
  const todayPhrases = [
    'today', 'from today', 'made today', 'since today', 'happened today',
  ];
  const yesterdayPhrases = [
    'yesterday', 'since yesterday', 'from yesterday', 'made since yesterday',
  ];
  const weekPhrases = [
    'this week', 'last week', 'over the past week', 'in the past week',
    'from last week', 'from this week', 'in the last week', 'since last week',
    'during this week', 'for the past week',
  ];

  for (let i = 0; i < count; i++) {
    const bucket = Math.floor(rng() * 10);
    const scope = pick(scopes, rng);
    const q = rng() < 0.45 ? '?' : '';

    if (bucket < 3) {
      // No since
      const lead = pick(leads, rng);
      const extra = rng() < 0.25 ? pick(['?', '', ' please'], rng) : q;
      out.push(`${lead}${scope}${extra}`.replace(/\s{2,}/g, ' ').trim());
    } else if (bucket < 6) {
      // since: 'today'
      const mode = Math.floor(rng() * 4);
      if (mode === 0) {
        out.push(`${pick(leads, rng)} ${pick(todayPhrases, rng)}${scope}${q}`.replace(/\s{2,}/g, ' ').trim());
      } else if (mode === 1) {
        out.push(`${pick(['show', 'list', 'review', 'check', 'summarize', 'display'], rng)} today's changes${scope}${q}`.trim());
      } else if (mode === 2) {
        out.push(`changes ${pick(todayPhrases, rng)}${scope}${q}`.trim());
      } else {
        out.push(`${pick(['what', 'which'], rng)} panels changed ${pick(todayPhrases, rng)}${q}`.trim());
      }
    } else if (bucket < 8) {
      // since: 'yesterday'
      const mode = Math.floor(rng() * 4);
      if (mode === 0) {
        out.push(`${pick(leads, rng)} ${pick(yesterdayPhrases, rng)}${scope}${q}`.replace(/\s{2,}/g, ' ').trim());
      } else if (mode === 1) {
        out.push(`${pick(['show', 'list', 'review', 'check', 'summarize'], rng)} yesterday's changes${scope}${q}`.trim());
      } else if (mode === 2) {
        out.push(`changes ${pick(yesterdayPhrases, rng)}${scope}${q}`.trim());
      } else {
        out.push(`${pick(['what', 'which'], rng)} items changed ${pick(yesterdayPhrases, rng)}${q}`.trim());
      }
    } else {
      // since: 'week'
      const mode = Math.floor(rng() * 4);
      if (mode === 0) {
        out.push(`${pick(leads, rng)} ${pick(weekPhrases, rng)}${scope}${q}`.replace(/\s{2,}/g, ' ').trim());
      } else if (mode === 1) {
        out.push(`${pick(['show', 'list', 'review', 'check', 'summarize', 'audit'], rng)} this week's changes${scope}${q}`.trim());
      } else if (mode === 2) {
        out.push(`changes ${pick(weekPhrases, rng)}${scope}${q}`.trim());
      } else {
        out.push(`${pick(['what', 'which'], rng)} schedules changed ${pick(weekPhrases, rng)}${q}`.trim());
      }
    }
  }
  return out;
}

function generateRenameByLevelCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const verbs = ['rename', 'name'];
  const allTargets = [
    'panels', 'boards', 'emergency panels', 'emergency boards',
    'DBs', 'SMDBs', 'EDBs', 'MCCs', 'MDBs', 'EMDBs', 'ESMDBs', 'EMCCs',
    'distribution boards', 'sub-main boards', 'final boards', 'emergency DBs',
    'motor control centres', 'main boards', 'DBs and SMDBs', 'DBs and EDBs',
    'SMDBs and MCCs', 'DBs, SMDBs and EDBs',
  ];
  for (let i = 0; i < count; i++) {
    const verb = pick(verbs, rng);
    const optAll = pick(['', 'all ', 'the ', 'all the '], rng);
    const target = pick(allTargets, rng);
    const byWord = pick(['by level', 'by floor'], rng);
    const mode = Math.floor(rng() * 3);
    if (mode === 0) {
      out.push(`${verb} ${optAll}${target} ${byWord}`);
    } else if (mode === 1) {
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const prep = pick(['on', 'at', 'in'], rng);
      out.push(`${verb} ${optAll}${target} ${prep} ${lvl} ${byWord}`);
    } else {
      const bldg = makeBuildingName(rng);
      const prep = pick(['in', 'at', 'on'], rng);
      out.push(`${verb} ${optAll}${target} ${prep} ${bldg} ${byWord}`);
    }
  }
  return out;
}

function generateRenameNumberCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const verbs = ['renumber', 're-number', 'number'];
  const btypes = [
    'DBs', 'SMDBs', 'EDBs', 'MCCs', 'MDBs', 'EMDBs', 'ESMDBs', 'EMCCs',
    'distribution boards', 'sub-main boards', 'final boards', 'emergency DBs',
    'motor control centres', 'main boards', 'emergency main boards', 'emergency sub-main boards',
  ];
  const starts = ['1', '2', '3', '5', '10', '11', '15', '20', '25', '30', '40', '50', '100', 'one', 'two', 'three', 'five', 'ten', 'twelve', 'fifteen'];
  for (let i = 0; i < count; i++) {
    const verb = pick(verbs, rng);
    const optAll = pick(['', 'all ', 'the ', 'all the '], rng);
    const bt = pick(btypes, rng);
    if (rng() < 0.25) {
      out.push(`${verb} ${optAll}${bt}`);
    } else {
      const kw = pick(['from', 'starting at', 'starting from', 'starting'], rng);
      out.push(`${verb} ${optAll}${bt} ${kw} ${pick(starts, rng)}`);
    }
  }
  return out;
}

function generateProjectSummaryCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const leads = [
    'show', 'get', 'give me', 'what is the', 'compute', 'fetch', 'pull up',
    'read out', 'summarize', 'inspect', 'display', 'check', 'print', 'view', '',
  ];
  const cores = [
    'project summary', 'total connected load', 'connected load',
    'maximum demand', 'max demand', 'total demand',
  ];
  const tails = [
    '', '', ' for the project', ' across all buildings', ' across every tower',
    ' for the whole campus', ' at main intake', ' across all risers',
    ' for the complex', ' in this revision', ' right now', ' please',
  ];
  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const core = pick(cores, rng);
    const tail = pick(tails, rng);
    const q = lead.startsWith('what') ? '?' : '';
    out.push(`${lead ? `${lead} ` : ''}${core}${tail}${q}`.trim());
  }
  return out;
}

function generateRunChecksCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const tails = [
    '', '', ' across the project', ' across every tower', ' for the whole campus',
    ' across all risers', ' before submission', ' in this revision', ' right now',
  ];
  for (let i = 0; i < count; i++) {
    const bucket = Math.floor(rng() * 3);
    const tail = pick(tails, rng);
    if (bucket === 0) {
      // failing: true
      const core = pick(
        [
          'what is failing', "what's failing", 'is anything failing', 'anything failing',
          'are there any failures', 'show failing checks', 'list failing checks',
          'show failed checks', 'list failed checks', 'any failures', 'show failures',
          'list failures', 'which checks are failing', 'audit failed checks',
          'review failing checks', 'inspect failed checks', 'pull up failing checks',
        ],
        rng,
      );
      const q = /^(?:what|is|are|which|any)/.test(core) && rng() < 0.7 ? '?' : '';
      out.push(`${core}${tail}${q}`.trim());
    } else if (bucket === 1) {
      // failing: false (warnings)
      const core = pick(
        [
          'is anything to check', 'anything to check', "what's to check", 'what needs checking',
          'needs checking', 'any warnings', 'show warnings', 'list warnings',
          'are there any warnings', 'review and show warnings', 'audit and show warnings',
          'pull up and show warnings', 'quickly show warnings', 'check any warnings',
        ],
        rng,
      );
      const q = /^(?:what|is|are|any)/.test(core) && rng() < 0.7 ? '?' : '';
      out.push(`${core}${tail}${q}`.trim());
    } else {
      // failing: undefined (run all checks)
      out.push(
        pick(
          [
            'run checks', 'run check', 'run compliance', 'run compliance checks',
            'check project', 'compliance checks', 'compliance check', 'run all checks',
          ],
          rng,
        ),
      );
    }
  }
  return out;
}

/** Programmatic Round 2/3/5 candidates for non-refused classes (deterministic via rng). */
export function generateRound2ClassCandidates(cls: string, rng: () => number): string[] {
  switch (cls) {
    case 'setup.projectDetails':
      return generateProjectDetailsCandidates(rng, 7000);
    case 'setup.building':
      return generateBuildingCandidates(rng, 8500);
    case 'setup.boards':
      return generateBoardsCandidates(rng, 7500);
    case 'setup.jobFolder':
      return generateJobFolderCandidates(rng, 2000);
    case 'setup.rename.byLevel':
      return generateRenameByLevelCandidates(rng, 2000);
    case 'setup.rename.number':
      return generateRenameNumberCandidates(rng, 3200);
    case 'setup.rename.one':
      return generateRenameOneCandidates(rng, 3000);
    case 'goto':
      return generateGotoCandidates(rng, 6000);
    case 'question.get_panel':
      return generateGetPanelCandidates(rng, 4500);
    case 'question.list_panels':
      return generateListPanelsCandidates(rng, 5500);
    case 'question.circuit_results':
      return generateCircuitResultsCandidates(rng, 4500);
    case 'question.list_changes':
      return generateListChangesCandidates(rng, 4200);
    case 'question.project_summary':
      return generateProjectSummaryCandidates(rng, 3000);
    case 'question.run_checks':
      return generateRunChecksCandidates(rng, 3000);
    default:
      return [];
  }
}

export interface LoosePair {
  cleanText: string;
  text: string;
}

function generateProjectDetailsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const fields = ['name', 'number', 'plot', 'owner', 'consultant', 'contractor'] as const;
  const out: LoosePair[] = [];
  const kvDelims = [': ', ':', ' = ', '=', ' - ', ' '];
  const segSeps = [' | ', ' / ', ' - ', ' ', ', ', '; ', ' & '];
  const prefixes = ['', '', '', 'set project details ', 'project details: ', 'project info - ', 'update project ', 'pls set ', 'proj details '];

  const looseKeys: Record<(typeof fields)[number], readonly string[]> = {
    name: ['proj', 'proj.', 'prj', 'proj name', 'prj name', 'project title', 'title', 'job name', 'projct', 'project'],
    number: ['proj no', 'proj num', 'proj #', 'prj no', 'job no', 'job #', 'ref', 'ref no', 'no.', 'num', 'projct no', 'number'],
    plot: ['plot', 'plt', 'plot no', 'plt no', 'plot #', 'lot', 'lot no', 'site no', 'plot num'],
    owner: ['ownr', 'clnt', 'client name', 'owner name', 'developer', 'employer', 'clinet', 'owner', 'client'],
    consultant: ['cons', 'cons.', 'cnslt', 'mep cons', 'mep consultant', 'design consultant', 'consutant', 'eng consultant'],
    contractor: ['contr', 'cntr', 'cont', 'cont.', 'main contractor', 'mep contractor', 'contractr', 'builder'],
  };

  for (let i = 0; i < count; i++) {
    const sizePool = [1, 2, 2, 3, 3, 3, 4, 4, 5, 6];
    const k = pick(sizePool, rng);
    const chosen = shuffleCopy(fields, rng).slice(0, k);
    const sep = pick(segSeps, rng);
    const kv = pick(kvDelims, rng);
    const pre = pick(prefixes, rng);

    const cleanSegs: string[] = [];
    const looseSegs: string[] = [];

    for (const f of chosen) {
      let val: string;
      let cleanKey: string;
      if (f === 'name') {
        val = makeProjectName(rng);
        cleanKey = 'project name:';
      } else if (f === 'number') {
        val = makeProjectNumber(rng);
        cleanKey = 'project number:';
      } else if (f === 'plot') {
        val = makePlotCode(rng);
        cleanKey = 'plot:';
      } else if (f === 'owner') {
        val = makeFirm(R2_OWNER_SECOND, rng, true);
        cleanKey = 'owner:';
      } else if (f === 'consultant') {
        val = makeFirm(R2_CONSULTANT_SECOND, rng);
        cleanKey = 'consultant:';
      } else {
        val = makeFirm(R2_CONTRACTOR_SECOND, rng);
        cleanKey = 'contractor:';
      }
      cleanSegs.push(`${cleanKey} ${val}`);
      const lk = pick(looseKeys[f], rng);
      looseSegs.push(`${lk}${kv}${val}`);
    }

    out.push({
      cleanText: cleanSegs.join(', '),
      text: `${pre}${looseSegs.join(sep)}`.replace(/\s{2,}/g, ' ').trim(),
    });
  }
  return out;
}

function generateBuildingLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];

  for (let i = 0; i < count; i++) {
    const bldg = makeBuildingName(rng);
    const cleanParts: string[] = [];
    const looseParts: string[] = [];

    const rangeMode = Math.floor(rng() * 8);
    if (rangeMode === 0) {
      // ground to Nth (e.g. 'ground to 5th', 'GF-5F', 'ground floor to 4th floor')
      const hi = 2 + Math.floor(rng() * 9);
      const ord = hi === 2 ? '2nd' : hi === 3 ? '3rd' : `${hi}th`;
      cleanParts.push('GF', `1F to ${hi}F`);
      looseParts.push(
        pick(
          [
            `ground to ${ord}`,
            `ground to ${ord} floor`,
            `ground floor to ${ord} floor`,
            `GF to ${hi}F`,
            `GF-${hi}F`,
            `G to ${ord}`,
            `G-${hi}F`,
            `ground to L${hi}`,
          ],
          rng,
        ),
      );
      if (rng() < 0.4) {
        cleanParts.push('B1');
        looseParts.push(pick(['B1', 'bsmt', 'basement'], rng));
      }
      if (rng() < 0.45) {
        cleanParts.push('M');
        looseParts.push(pick(['M', 'mezz', 'mezzanine'], rng));
      }
      if (rng() < 0.75) {
        cleanParts.push('RF');
        looseParts.push(pick(['RF', 'roof'], rng));
      }
      if (rng() < 0.35) {
        cleanParts.push('URF');
        looseParts.push(pick(['URF', 'upper roof'], rng));
      }
    } else if (rangeMode === 1) {
      // B1/B2/B3 to NF (e.g. 'B2 to 5F', 'B1-4F', 'basement to 3rd floor')
      const bCount = 1 + Math.floor(rng() * 2);
      const hi = 2 + Math.floor(rng() * 7);
      const ord = hi === 2 ? '2nd' : hi === 3 ? '3rd' : `${hi}th`;
      if (bCount === 1) cleanParts.push('B1', 'GF', `1F to ${hi}F`);
      else cleanParts.push('B2', 'B1', 'GF', `1F to ${hi}F`);
      const bLabel = bCount === 1 ? pick(['B1', 'basement'], rng) : 'B2';
      looseParts.push(
        pick([`${bLabel} to ${hi}F`, `${bLabel}-${hi}F`, `${bLabel} to ${ord}`, `${bLabel} to ${ord} floor`], rng),
      );
      if (rng() < 0.4) {
        cleanParts.push('M');
        looseParts.push(pick(['M', 'mezz', 'mezzanine'], rng));
      }
      if (rng() < 0.8) {
        cleanParts.push('RF');
        looseParts.push(pick(['RF', 'roof'], rng));
      }
      if (rng() < 0.3) {
        cleanParts.push('URF');
        looseParts.push(pick(['URF', 'upper roof'], rng));
      }
    } else if (rangeMode === 2) {
      // B2-RF / B1-RF / GF-RF (no intermediate upper floors: e.g. podium/villa/substation)
      const kind = Math.floor(rng() * 3);
      if (kind === 0) {
        cleanParts.push('B2', 'B1', 'GF', 'RF');
        looseParts.push(pick(['B2-RF', 'B2 to RF', 'B2 to roof'], rng));
      } else if (kind === 1) {
        cleanParts.push('B1', 'GF', 'RF');
        looseParts.push(pick(['B1-RF', 'B1 to RF', 'basement to roof'], rng));
      } else {
        cleanParts.push('GF', 'RF');
        looseParts.push(pick(['GF-RF', 'GF to RF', 'ground to roof'], rng));
      }
      if (rng() < 0.4) {
        cleanParts.push('M');
        looseParts.push(pick(['M', 'mezz'], rng));
      }
      if (rng() < 0.4) {
        cleanParts.push('URF');
        looseParts.push(pick(['URF', 'upper roof'], rng));
      }
    } else if (rangeMode === 3) {
      // B2-GF / B3-GF / LG to NF
      const kind = Math.floor(rng() * 3);
      if (kind === 0) {
        cleanParts.push('B2', 'B1', 'GF');
        looseParts.push(pick(['B2-GF', 'B2 to GF', 'B2 to ground'], rng));
      } else if (kind === 1) {
        cleanParts.push('B3', 'B2', 'B1', 'GF');
        looseParts.push(pick(['B3-GF', 'B3 to GF', 'B3 to ground'], rng));
      } else {
        const hi = 2 + Math.floor(rng() * 5);
        cleanParts.push('LG', 'GF', `1F to ${hi}F`);
        looseParts.push(pick([`LG to ${hi}F`, `LG-${hi}F`, `lower ground to ${hi}F`], rng));
      }
      if (rng() < 0.6) {
        const hi = 2 + Math.floor(rng() * 6);
        cleanParts.push(`1F to ${hi}F`);
        looseParts.push(`1F-${hi}F`);
      }
      if (rng() < 0.7) {
        cleanParts.push('RF');
        looseParts.push(pick(['RF', 'roof'], rng));
      }
    } else {
      // Standard levels with messy separators, abbreviations, and alternative word order
      const cleanLvls = makeBuildingLevels(rng);
      const messyLvls = cleanLvls
        .replace(/,\s*/g, pick([' + ', ' / ', ' ', '; ', ', '], rng))
        .replace(/\band\b/gi, pick(['+', '&', ''], rng))
        .replace(/\bfloors?\b/gi, pick(['flr', 'flrs', 'lvl', 'lvls'], rng))
        .replace(/\blevels?\b/gi, pick(['lvl', 'lvls', 'flrs'], rng));
      const orderMode = Math.floor(rng() * 6);
      let text: string;
      if (orderMode === 0) text = `levels for ${bldg}: ${messyLvls}`;
      else if (orderMode === 1) text = `floors of ${bldg} ${messyLvls}`;
      else if (orderMode === 2) text = `${messyLvls} for ${bldg}`;
      else if (orderMode === 3) text = `pls add ${bldg} w/ ${messyLvls}`;
      else if (orderMode === 4) text = `${bldg} flrs ${messyLvls}`;
      else text = `${bldg} lvls: ${messyLvls}`;
      out.push({
        cleanText: `add ${bldg} with ${cleanLvls}`,
        text: text.replace(/\s{2,}/g, ' ').trim(),
      });
      continue;
    }

    const orderedLoose = rng() < 0.45 ? shuffleCopy(looseParts, rng) : looseParts;
    const sep = pick([', ', ' + ', ' / ', ' ', ' & ', ' and '], rng);
    const looseLvls = orderedLoose.join(sep);
    const frame = Math.floor(rng() * 7);
    let text: string;
    if (frame === 0) text = `add ${bldg} with ${looseLvls}`;
    else if (frame === 1) text = `${bldg} has ${looseLvls}`;
    else if (frame === 2) text = `${bldg} flrs: ${looseLvls}`;
    else if (frame === 3) text = `levels for ${bldg}: ${looseLvls}`;
    else if (frame === 4) text = `${looseLvls} for ${bldg}`;
    else if (frame === 5) text = `pls setup ${bldg} ${looseLvls}`;
    else text = `${bldg}: ${looseLvls}`;

    out.push({
      cleanText: `add ${bldg} with ${cleanParts.join(', ')}`,
      text: text.replace(/\s{2,}/g, ' ').trim(),
    });
  }
  return out;
}

function generateListChangesLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const noSince = [
    'changelog', 'change log', 'show changelog', 'pls show change log', 'whats changed',
    'whats new in project', 'recent edits', 'audit log', 'revision history', 'log of edits',
    'any updates made', 'any chgs', 'shw chgs', 'list chgs', 'what did we modify',
    'modifications made so far', 'diff log', 'recent modifications', 'history of changes',
  ];
  const todayLoose = [
    'whats changed today', 'any chgs today', 'chgs today', 'edits today', 'updates today',
    'modifications today', 'changelog today', 'what did we change today', 'shw chgs tday',
    'whats new today', 'recent edits today', 'log for today', 'pls show chgs today',
    'todays changes', 'todays edits', 'any updates today',
  ];
  const yestLoose = [
    'whats changed since yesterday', 'chgs since yesterday', 'edits since yesterday',
    'updates since yesterday', 'modifications since yesterday', 'diff since yesterday',
    'any chgs yest', 'shw chgs since yest', 'yesterdays changes', 'yesterdays edits',
    'what did we change yesterday', 'changelog since yesterday', 'pls show edits since yesterday',
  ];
  const weekLoose = [
    'whats changed this week', 'chgs this week', 'chgs last week', 'chgs this wk',
    'edits this week', 'edits over past week', 'updates this week', 'updates last week',
    'modifications this week', 'changelog this week', 'diff last week', 'any chgs past wk',
    'what did we modify this week', 'weekly changes', 'pls show chgs past week',
    'this weeks changes', 'last weeks edits',
  ];
  const tails = ['', '', '', ' pls', ' plz', ' in project', ' across campus', ' before sub', ' for model'];

  for (let i = 0; i < count; i++) {
    const bucket = Math.floor(rng() * 4);
    const tail = pick(tails, rng);
    if (bucket === 0) {
      out.push({ cleanText: 'list recent changes', text: `${pick(noSince, rng)}${tail}`.trim() });
    } else if (bucket === 1) {
      out.push({ cleanText: 'list changes today', text: `${pick(todayLoose, rng)}${tail}`.trim() });
    } else if (bucket === 2) {
      out.push({ cleanText: 'list changes since yesterday', text: `${pick(yestLoose, rng)}${tail}`.trim() });
    } else {
      out.push({ cleanText: 'list changes this week', text: `${pick(weekLoose, rng)}${tail}`.trim() });
    }
  }
  return out;
}

function generateCircuitResultsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const cktWords = ['ckts', 'crcts', 'circuts', 'cbls', 'fdrs', 'circuits', 'cables', 'feeders'];
  const leads = ['', 'pls ', 'shw ', 'lst ', 'chk ', 'find ', 'which ', 'show '];

  for (let i = 0; i < count; i++) {
    const tag = makePanelTag(rng);
    const cw = pick(cktWords, rng);
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 5);

    if (mode === 0) {
      out.push({
        cleanText: `list circuits in ${tag}`,
        text: `${lead}${cw} ${pick(['in', 'on', 'for', ''], rng)} ${tag}`.replace(/\s{2,}/g, ' ').trim(),
      });
    } else if (mode === 1) {
      const pct = pick(['1.5', '2', '2.5', '3', '3.5', '4', '5'], rng);
      const opClean = rng() < 0.7 ? 'over' : 'under';
      const opLoose = opClean === 'over' ? pick(['>', 'over', 'abv', 'excd'], rng) : pick(['<', 'under', 'blw'], rng);
      const withPanel = rng() < 0.65;
      const cleanText = withPanel
        ? `circuits with vd ${opClean} ${pct}% in ${tag}`
        : `circuits with vd ${opClean} ${pct}%`;
      const text = withPanel
        ? `${lead}${cw} ${tag} vd ${opLoose} ${pct}%`
        : `${lead}${cw} vd ${opLoose} ${pct}%`;
      out.push({ cleanText, text: text.replace(/\s{2,}/g, ' ').trim() });
    } else if (mode === 2) {
      const amps = pick(['16', '20', '32', '50', '63', '100', '125', '200'], rng);
      const opClean = rng() < 0.7 ? 'over' : 'under';
      const opLoose = opClean === 'over' ? pick(['>', 'over', 'abv'], rng) : pick(['<', 'under', 'blw'], rng);
      const withPanel = rng() < 0.65;
      const cleanText = withPanel
        ? `circuits with current ${opClean} ${amps}A in ${tag}`
        : `circuits with current ${opClean} ${amps}A`;
      const text = withPanel
        ? `${lead}${cw} ${opLoose} ${amps}a ${pick(['in', 'on', ''], rng)} ${tag}`
        : `${lead}${cw} ${opLoose} ${amps}a`;
      out.push({ cleanText, text: text.replace(/\s{2,}/g, ' ').trim() });
    } else if (mode === 3) {
      const pct = pick(['60', '70', '80', '85', '90'], rng);
      const opClean = rng() < 0.75 ? 'over' : 'under';
      const opLoose = opClean === 'over' ? pick(['>', 'over', 'abv'], rng) : pick(['<', 'under', 'blw'], rng);
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const cleanText = `circuits with loading ${opClean} ${pct}%`;
      const text = `${lead}${cw} on ${lvl} load ${opLoose} ${pct}%`;
      out.push({ cleanText, text: text.replace(/\s{2,}/g, ' ').trim() });
    } else {
      const metric = pick(['vd', 'voltage drop', 'loading', 'fault'], rng);
      const withPanel = rng() < 0.6;
      const cleanText = withPanel
        ? `circuits over the ${metric} limit in ${tag}`
        : `circuits over the ${metric} limit`;
      const text = withPanel
        ? `${lead}${cw} ${tag} over ${metric} lmt`
        : `${lead}${cw} exceeding ${metric} lmt`;
      out.push({ cleanText, text: text.replace(/\s{2,}/g, ' ').trim() });
    }
  }
  return out;
}

function generateListPanelsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const allBoardTypes: ReadonlyArray<readonly [string, string]> = [
    ['boards', 'boards'],
    ['panels', 'panels'],
    ['brds', 'boards'],
    ['pnls', 'panels'],
    ['DBs', 'DBs'],
    ['dbs', 'DBs'],
    ['final dbs', 'DBs'],
    ['SMDBs', 'SMDBs'],
    ['smdbs', 'SMDBs'],
    ['sub-mains', 'SMDBs'],
    ['MDBs', 'MDBs'],
    ['mdbs', 'MDBs'],
    ['main boards', 'MDBs'],
    ['EDBs', 'EDBs'],
    ['edbs', 'EDBs'],
    ['emerg dbs', 'EDBs'],
    ['MCCs', 'MCCs'],
    ['mccs', 'MCCs'],
    ['EMDBs', 'EMDBs'],
    ['ESMDBs', 'ESMDBs'],
    ['EMCCs', 'EMCCs'],
  ];
  const leads = ['', 'pls ', 'shw ', 'lst ', 'find ', 'chk ', 'show me ', 'give me ', 'which ', 'any '];

  for (let i = 0; i < count; i++) {
    const mode = Math.floor(rng() * 10);
    const lead = pick(leads, rng);

    if (mode <= 2) {
      // Upstream / feeds loose phrasings
      const tag = makePanelTag(rng);
      const q = rng() < 0.5 ? '?' : '';
      const pat = pick(
        [
          `who feeds ${tag}${q}`,
          `what supplies ${tag}${q}`,
          `which board is feeding ${tag}${q}`,
          `which panel supplies ${tag}${q}`,
          `parent board of ${tag}${q}`,
          `upstream panel for ${tag}${q}`,
          `upstream board of ${tag}${q}`,
          `source board for ${tag}${q}`,
          `feeder panel of ${tag}${q}`,
          `pls show feeder of ${tag}`,
          `find upstream of ${tag}`,
          `whats feeding ${tag}${q}`,
        ],
        rng,
      );
      out.push({ cleanText: `what feeds ${tag}`, text: pat });
    } else if (mode <= 5) {
      // Level + optional boardType loose phrasings
      const [looseSubj, cleanSubj] = pick(allBoardTypes, rng);
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const prep = pick(['on', 'at', 'in'], rng);
      const q = rng() < 0.4 ? '?' : '';
      const pat = pick(
        [
          `${lead}${looseSubj} ${prep} ${lvl}${q}`,
          `${lead}all ${looseSubj} ${prep} ${lvl}${q}`,
          `what ${looseSubj} do we have ${prep} ${lvl}${q}`,
          `got any ${looseSubj} ${prep} ${lvl}${q}`,
          `${lvl} ${looseSubj} list`,
          `show ${lvl} ${looseSubj}`,
        ],
        rng,
      );
      out.push({
        cleanText: `list ${cleanSubj} on ${lvl}`,
        text: pat.replace(/\s{2,}/g, ' ').trim(),
      });
    } else if (mode <= 7) {
      // Metric filter on panels/boards
      const subj = pick(['boards', 'panels', 'pnls', 'brds', 'DBs', 'SMDBs', 'MDBs', 'MCCs'], rng);
      const opClean = rng() < 0.7 ? 'over' : 'under';
      const opLoose =
        opClean === 'over'
          ? pick(['>', 'over', 'abv', 'above', 'exceeding'], rng)
          : pick(['<', 'under', 'blw', 'below'], rng);
      const mKind = Math.floor(rng() * 4);
      if (mKind === 0) {
        const pct = pick(['40', '50', '60', '70', '75', '80', '85', '90', '95'], rng);
        out.push({
          cleanText: `boards with loading ${opClean} ${pct}%`,
          text: `${lead}${subj} ${pick(['loading', 'loaded', 'load'], rng)} ${opLoose} ${pct}%`.replace(/\s{2,}/g, ' ').trim(),
        });
      } else if (mKind === 1) {
        const vd = pick(['1.5', '2', '2.5', '3', '3.5', '4', '5'], rng);
        out.push({
          cleanText: `boards with vd ${opClean} ${vd}%`,
          text: `${lead}${subj} ${pick(['vd', 'vdrop', 'voltage drop'], rng)} ${opLoose} ${vd}%`.replace(/\s{2,}/g, ' ').trim(),
        });
      } else if (mKind === 2) {
        const ka = pick(['6', '10', '15', '20', '25', '35', '50'], rng);
        out.push({
          cleanText: `boards with fault level ${opClean} ${ka} kA`,
          text: `${lead}${subj} ${pick(['fault', 'isc', 'fault level'], rng)} ${opLoose} ${ka}ka`.replace(/\s{2,}/g, ' ').trim(),
        });
      } else {
        const amps = pick(['63', '100', '160', '250', '400', '630', '800'], rng);
        out.push({
          cleanText: `boards with current ${opClean} ${amps} amps`,
          text: `${lead}${subj} ${pick(['current', 'amps'], rng)} ${opLoose} ${amps}a`.replace(/\s{2,}/g, ' ').trim(),
        });
      }
    } else if (mode === 8) {
      const subj = pick(['boards', 'panels', 'pnls', 'brds'], rng);
      const metric = pick(['loading', 'vd', 'voltage drop', 'fault'], rng);
      out.push({
        cleanText: `boards over the ${metric} limit`,
        text: `${lead}${subj} ${pick(['over', 'above', 'exceeding'], rng)} ${metric} ${pick(['limit', 'lmt'], rng)}`.replace(/\s{2,}/g, ' ').trim(),
      });
    } else {
      const pat = pick(
        [
          'show all pnls',
          'list every board',
          'how many panels do we have?',
          'how many boards in project?',
          'give me the panel list',
          'board list pls',
          'panel list',
          'all brds pls',
          'what boards exist?',
          'list all boards in project',
          'count of panels',
          'total panels in project',
        ],
        rng,
      );
      out.push({ cleanText: 'list boards', text: pat });
    }
  }
  return out;
}

function generateBoardsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const leads = ['', 'add ', 'pls add ', 'create ', 'setup ', 'need ', 'put '];
  const types = ['DB', 'SMDB', 'EDB', 'ESMDB', 'MCC', 'EMCC'] as const;
  const wordCounts: ReadonlyArray<readonly [number, string]> = [
    [2, 'two'], [3, 'three'], [4, 'four'], [5, 'five'], [6, 'six'],
    [8, 'eight'], [10, 'ten'], [12, 'twelve'], [15, 'fifteen'], [20, 'twenty'],
    [25, 'twenty-five'], [30, 'thirty'], [40, 'forty'], [45, 'forty-five'], [50, 'fifty'],
  ];

  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 6);
    if (mode === 0) {
      const [n, w] = pick(wordCounts, rng);
      const bt = pick(types, rng);
      const cleanText = `add ${n} ${bt}s`;
      const text = `${lead}${rng() < 0.6 ? w : n} ${rng() < 0.4 ? 'nos ' : ''}${bt.toLowerCase()}s`.trim();
      out.push({ cleanText, text });
    } else if (mode === 1) {
      const n = 1 + Math.floor(rng() * 6);
      const bt = pick(['DB', 'EDB', 'MCC'], rng);
      const parent = makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB']);
      const cleanText = `add ${n} ${bt}s under ${parent}`;
      const text = `${lead}${n} ${rng() < 0.5 ? 'nos ' : ''}${bt.toLowerCase()}s ${pick(['under', 'undr', 'fed by', 'from'], rng)} ${parent}`.trim();
      out.push({ cleanText, text });
    } else if (mode === 2) {
      const n = 1 + Math.floor(rng() * 4);
      const bt = pick(['DB', 'SMDB', 'EDB'], rng);
      const [cleanRange, looseRange] = pick(
        [
          ['from GF to 5F', 'gf to 5f'],
          ['from GF to 4F', 'gnd to 4f'],
          ['from 1F to 6F', 'l1 to l6'],
          ['from B1 to RF', 'b1 to roof'],
          ['on GF, 1F and 2F', 'gf 1f 2f'],
        ],
        rng,
      );
      const cleanText = `add ${n} ${bt}s per floor ${cleanRange}`;
      const text = `${lead}${n} ${bt.toLowerCase()}s ${pick(['/flr', 'per flr', 'each flr', 'per floor'], rng)} ${looseRange}`.trim();
      out.push({ cleanText, text });
    } else if (mode === 3) {
      const n = 1 + Math.floor(rng() * 6);
      const parent = pick(['SMDB', 'MDB', 'ESMDB'], rng);
      const child = parent === 'ESMDB' ? 'EDB' : 'DB';
      const cleanText = `each ${parent} feeds ${n} ${child}s`;
      const text = `${lead}each ${parent.toLowerCase()} ${pick(['feeds', 'has', 'w/'], rng)} ${n} ${child.toLowerCase()}s`.trim();
      out.push({ cleanText, text });
    } else if (mode === 4) {
      const n1 = 1 + Math.floor(rng() * 2);
      const n2 = 2 + Math.floor(rng() * 5);
      const n3 = 2 + Math.floor(rng() * 6);
      const cleanText = `${n1} MDB feeding ${n2} SMDBs, each feeding ${n3} DBs`;
      const text = `${lead}${n1} mdb ${pick(['feeding', '->', 'feeds'], rng)} ${n2} smdbs, each ${pick(['with', 'w/', 'feeding'], rng)} ${n3} dbs`.trim();
      out.push({ cleanText, text });
    } else {
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const p1 = makePanelTag(rng, ['SMDB', 'MDB']);
      const p2 = makePanelTag(rng, ['SMDB', 'ESMDB']);
      const cleanText = `${n1} DBs under ${p1} and ${n2} EDBs under ${p2}`;
      const text = `${lead}${n1} dbs undr ${p1} + ${n2} edbs undr ${p2}`.trim();
      out.push({ cleanText, text });
    }
  }
  return out;
}

function generateGotoLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const looseOpenVerbs = ['show me', 'open', 'go to', 'goto', 'jump to', 'pull up', 'bring up', 'take me to', 'pls open', 'plz show me'];
  const viewPairs: ReadonlyArray<readonly [string, string]> = [
    ['schedule', 'sched'],
    ['schedule', 'load sched'],
    ['sld', 'single line'],
    ['sld', 'SLD'],
    ['cad', 'cad dwg'],
    ['cad', 'flr plan'],
    ['boq', 'BOQ'],
    ['documents', 'docs'],
    ['settings', 'proj settings'],
  ];

  for (let i = 0; i < count; i++) {
    const verb = pick(looseOpenVerbs, rng);
    const mode = Math.floor(rng() * 5);
    if (mode === 0) {
      const tag = makePanelTag(rng);
      out.push({ cleanText: `open ${tag}`, text: `${verb} ${tag}` });
    } else if (mode === 1) {
      const tag = makePanelTag(rng);
      const [cleanV, looseV] = pick(viewPairs, rng);
      out.push({ cleanText: `open ${tag} ${cleanV}`, text: `${verb} ${tag} ${looseV}` });
    } else if (mode === 2) {
      const [cleanV, looseV] = pick(viewPairs, rng);
      out.push({ cleanText: `open ${cleanV}`, text: `${verb} ${rng() < 0.4 ? 'the ' : ''}${looseV}` });
    } else if (mode === 3) {
      const tag = makePanelTag(rng);
      const [cleanV, looseV] = pick(viewPairs, rng);
      out.push({ cleanText: `show ${cleanV} for ${tag}`, text: `${verb} ${looseV} ${pick(['for', 'of'], rng)} ${tag}` });
    } else {
      const phrase = pick(['cable results', 'feeder results', 'voltage drop results', 'loading results'], rng);
      const optTag = rng() < 0.5 ? ` for ${makePanelTag(rng)}` : '';
      out.push({
        cleanText: `show ${phrase}${optTag}`,
        text: `${pick(['show me', 'pls show', 'pull up', 'open'], rng)} ${phrase}${optTag}`,
      });
    }
  }
  return out;
}

function generateGetPanelLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  for (let i = 0; i < count; i++) {
    const tag = makePanelTag(rng);
    const mode = Math.floor(rng() * 6);
    const cleanText = `tell me about ${tag}`;
    if (mode === 0) {
      out.push({ cleanText, text: `${pick(['pls tell me about', 'can u tell me about', 'tell me abt', 'tell me all about'], rng)} ${tag}` });
    } else if (mode === 1) {
      out.push({ cleanText, text: `${pick(['give me details of', 'what are the details for', 'dtls of', 'dtls for'], rng)} ${tag}` });
    } else if (mode === 2) {
      out.push({ cleanText, text: `${pick(['what is on', "what's on", 'whats in', 'info abt'], rng)} ${tag}?` });
    } else if (mode === 3) {
      out.push({ cleanText, text: `${pick(['describe panel', 'inspect panel', 'check details of', 'panel info for'], rng)} ${tag}` });
    } else if (mode === 4) {
      out.push({ cleanText, text: `about ${pick(['panel ', 'board ', ''], rng)}${tag}${rng() < 0.4 ? ' pls' : ''}` });
    } else {
      out.push({ cleanText, text: `show circuits ${pick(['in', 'on', 'for'], rng)} ${tag}${rng() < 0.4 ? ' pls' : ''}` });
    }
  }
  return out;
}

function generateRenameNumberLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const types = ['DBs', 'SMDBs', 'EDBs', 'MCCs', 'MDBs', 'EMDBs', 'ESMDBs', 'EMCCs'] as const;
  const starts = ['1', '2', '5', '10', '15', '20', '30', '50', '60', '100', 'one', 'five', 'ten', 'twenty'];
  for (let i = 0; i < count; i++) {
    const bt = pick(types, rng);
    const start = pick(starts, rng);
    const hasStart = rng() < 0.78;
    const cleanText = hasStart ? `renumber ${bt} from ${start}` : `renumber ${bt}`;
    const verb = pick(['renum', 'renumbr', 're-number', 'renumber', 'number', 'pls renumber', 'plz number'], rng);
    const optAll = pick(['', 'all ', 'the '], rng);
    const kw = pick(['from', 'starting', 'starting at', 'start at', 'frm'], rng);
    const text = hasStart
      ? `${verb} ${optAll}${bt.toLowerCase()} ${kw} ${start}`
      : `${verb} ${optAll}${bt.toLowerCase()}`;
    out.push({ cleanText, text });
  }
  return out;
}

function generateRenameOneLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const verbs = ['rname', 'renme', 'ren', 'renmae', 'pls rename', 'plz rename', 'can u rename'];
  for (let i = 0; i < count; i++) {
    const from = makePanelTag(rng);
    const to = pick(R2_RENAME_TARGETS, rng);
    const cleanText = `rename ${from} to ${to}`;
    const verb = pick(verbs, rng);
    const prep = pick(['to', 'as'], rng);
    const optBoard = rng() < 0.25 ? `${pick(['panel', 'board'], rng)} ` : '';
    const text = `${verb} ${optBoard}${from} ${prep} ${to}`;
    out.push({ cleanText, text });
  }
  return out;
}

function generateProjectSummaryLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ['project summary', 'proj sumary'],
    ['project summary', 'give me proj summary'],
    ['project summary', 'pls show project summary'],
    ['project summary', 'summary of the project'],
    ['project summary', 'overall project summary pls'],
    ['what is the total connected load?', 'whats the total conn load?'],
    ['what is the total connected load?', 'total conn load'],
    ['what is the total connected load?', 'show total connected load pls'],
    ['what is the total connected load?', 'overall connected load?'],
    ['show maximum demand', 'whats max dem?'],
    ['show maximum demand', 'show me max demand'],
    ['show maximum demand', 'pls show max dem'],
    ['show maximum demand', 'total demand for the project'],
    ['show maximum demand', 'overall demand summary'],
  ];
  const suffixes = ['', ' pls', ' plz', ' now', ' for the project', ' across all bldgs', ' right now'];
  for (let i = 0; i < count; i++) {
    const [cleanText, base] = pick(pairs, rng);
    const suf = pick(suffixes, rng);
    const pre = rng() < 0.25 ? pick(['hi ', 'quick ', 'can u ', 'hey '], rng) : '';
    const text = `${pre}${base}${suf}`.replace(/\s{2,}/g, ' ').trim();
    if (text !== cleanText) out.push({ cleanText, text });
  }
  return out;
}

function generateRunChecksLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const failPairs: ReadonlyArray<readonly [string, string]> = [
    ["what's failing?", 'whats failng?'],
    ["what's failing?", 'anything failng'],
    ['show failing checks', 'show me failed chks'],
    ['show failing checks', 'any errors or failures?'],
    ['show failing checks', 'which chks failed?'],
    ['list failures', 'pls list failurs'],
  ];
  const warnPairs: ReadonlyArray<readonly [string, string]> = [
    ['any warnings?', 'any wrngs?'],
    ['show warnings', 'show me warnigs'],
    ['show warnings', 'list all wrngs pls'],
    ['what needs checking?', 'whats to chk?'],
    ['what needs checking?', 'anything to chk'],
  ];
  const allPairs: ReadonlyArray<readonly [string, string]> = [
    ['run checks', 'run chks'],
    ['run checks', 'pls run chcks'],
    ['run compliance checks', 'run complince chks'],
    ['run compliance checks', 'check project compliance'],
    ['check project', 'chk the proj'],
    ['run all checks', 'run all chks pls'],
  ];
  const suffixes = ['', ' pls', ' now', ' across proj', ' right now', ' before submit'];
  for (let i = 0; i < count; i++) {
    const bucket = Math.floor(rng() * 3);
    const [cleanText, base] =
      bucket === 0 ? pick(failPairs, rng) : bucket === 1 ? pick(warnPairs, rng) : pick(allPairs, rng);
    const pre = rng() < 0.25 ? pick(['hi ', 'quick ', 'can u '], rng) : '';
    const text = `${pre}${base}${pick(suffixes, rng)}`.replace(/\s{2,}/g, ' ').trim();
    if (text !== cleanText) out.push({ cleanText, text });
  }
  return out;
}

/** Programmatic Round 3/4/5 paired loose candidates (cleanText parsed by readCommand, text is messy). */
export function generateRound3LoosePairs(cls: string, rng: () => number): LoosePair[] {
  switch (cls) {
    case 'setup.projectDetails':
      return generateProjectDetailsLoosePairs(rng, 2000);
    case 'setup.building':
      return generateBuildingLoosePairs(rng, 2200);
    case 'setup.boards':
      return generateBoardsLoosePairs(rng, 1600);
    case 'setup.rename.number':
      return generateRenameNumberLoosePairs(rng, 900);
    case 'setup.rename.one':
      return generateRenameOneLoosePairs(rng, 700);
    case 'goto':
      return generateGotoLoosePairs(rng, 1400);
    case 'question.get_panel':
      return generateGetPanelLoosePairs(rng, 1000);
    case 'question.list_panels':
      return generateListPanelsLoosePairs(rng, 1500);
    case 'question.list_changes':
      return generateListChangesLoosePairs(rng, 1000);
    case 'question.circuit_results':
      return generateCircuitResultsLoosePairs(rng, 1000);
    case 'question.project_summary':
      return generateProjectSummaryLoosePairs(rng, 900);
    case 'question.run_checks':
      return generateRunChecksLoosePairs(rng, 900);
    default:
      return [];
  }
}

/** Programmatic Round 2 too-many (>50 boards) rule-caught refusal candidates. */
export function generateRound2TooManyCandidates(rng: () => number): string[] {
  const out: string[] = [];
  const allTypes = ['DB', 'SMDB', 'EDB', 'MCC', 'ESMDB', 'MDB', 'EMDB', 'EMCC'] as const;
  const leads = ['', '', '', '', 'add ', 'create ', 'set up ', 'setup '];
  const counts = [
    51, 52, 53, 54, 55, 56, 58, 60, 62, 64, 65, 68, 70, 72, 75, 80, 85, 90, 95, 99,
    100, 110, 120, 150, 180, 200, 250, 300,
  ];

  for (let i = 0; i < 1200; i++) {
    const mode = Math.floor(rng() * 5);
    const lead = pick(leads, rng);
    if (mode === 0 || mode === 1) {
      // Short forms like "51 DBs", "60 SMDBs", "add 52 EDBs"
      const n = pick(counts, rng);
      const bt = pick(allTypes, rng);
      const term = pick(R2_BOARD_TERMS_BY_TYPE[bt], rng);
      out.push(`${lead}${n} ${term}`);
    } else if (mode === 2) {
      // Too-many under a tag or per floor
      const n = pick(counts, rng);
      const bt = pick(['DB', 'EDB', 'SMDB', 'MCC'], rng);
      const term = pick(R2_BOARD_TERMS_BY_TYPE[bt], rng);
      if (rng() < 0.5) {
        out.push(`${lead}${n} ${term} under ${makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB'])}`);
      } else {
        out.push(`${lead}${n} ${term} per floor ${pick(R2_FLOOR_CLAUSES, rng)}`.replace(/\s+,/g, ','));
      }
    } else if (mode === 3) {
      // Multi-group summing to >50
      const n1 = 10 + Math.floor(rng() * 25);
      const n2 = 51 - n1 + Math.floor(rng() * 30);
      out.push(`${lead}${n1} SMDBs and ${n2} DBs`);
    } else {
      // 3-group or feeding chain summing to >50
      const n1 = 1 + Math.floor(rng() * 3);
      const n2 = 10 + Math.floor(rng() * 20);
      const n3 = 51 - n1 - n2 + Math.floor(rng() * 25);
      out.push(`${lead}${n1} MDB feeding ${n2} SMDBs, then ${n3} DBs under SMDB`);
    }
  }
  return out;
}

/** Programmatic Round 4 hand-labelled refusal candidates across all four reasons (including word counts > 50 and loose phrasings). */
export function generateRound4HandRefusals(
  rng: () => number,
): Array<{ text: string; reason: 'engineering-value' | 'edit' | 'too-many' | 'not-supported' }> {
  const out: Array<{ text: string; reason: 'engineering-value' | 'edit' | 'too-many' | 'not-supported' }> = [];

  // 1. engineering-value: choosing/sizing/setting ratings, cables, breakers, loads, diversity, pf, earth, transformers
  const engVerbs = ['choose', 'pick', 'size', 'select', 'recommend', 'suggest', 'calculate', 'determine', 'assign', 'set'];
  const cableNouns = ['cable', 'cable size', 'feeder cable', 'sub-main cable', 'armoured cable', 'conductor size', 'cable cross section', 'earth cable', 'CPC size'];
  const breakerNouns = ['breaker', 'breaker rating', 'MCCB', 'MCCB rating', 'MCB', 'MCB size', 'ACB', 'ACB rating', 'RCBO', 'fuse rating', 'protective device', 'incomer rating'];
  const ampsList = ['16', '20', '32', '40', '50', '63', '80', '100', '125', '160', '200', '250', '315', '400', '630', '800', '1000', '1250', '1600', '2000', '2500'];
  const kwList = ['5', '10', '15', '22', '30', '45', '55', '75', '90', '110', '150', '200', '250', '350', '500'];
  const kvaList = ['15', '25', '50', '100', '160', '250', '500', '800', '1000', '1250', '1500', '2000'];
  const mm2List = ['2.5', '4', '6', '10', '16', '25', '35', '50', '70', '95', '120', '150', '185', '240', '300'];
  const divs = ['0.6', '0.65', '0.7', '0.75', '0.8', '0.85', '0.9'];
  const pfs = ['0.8', '0.82', '0.85', '0.88', '0.9', '0.92', '0.95'];
  const engLeads = ['', '', 'pls ', 'can you ', 'please ', 'could you ', 'help me '];

  for (let i = 0; i < 1200; i++) {
    const tag = makePanelTag(rng);
    const lead = pick(engLeads, rng);
    const m = Math.floor(rng() * 10);
    if (m === 0) {
      out.push({ text: `${lead}${pick(engVerbs, rng)} a ${pick(cableNouns, rng)} for ${tag}`.trim(), reason: 'engineering-value' });
    } else if (m === 1) {
      out.push({ text: `${lead}${pick(engVerbs, rng)} the ${pick(breakerNouns, rng)} for ${tag}`.trim(), reason: 'engineering-value' });
    } else if (m === 2) {
      const q = rng() < 0.6 ? '?' : '';
      out.push({ text: `what ${pick(['cable size', 'breaker', 'MCCB rating', 'MCB', 'incomer rating', 'load'], rng)} should I use for ${tag}${q}`, reason: 'engineering-value' });
    } else if (m === 3) {
      const cores = pick(['2', '3', '4'], rng);
      const sz = pick(mm2List, rng);
      const unit = pick(['mm2', 'mm²', 'sqmm', 'sq mm'], rng);
      out.push({ text: `${lead}${pick(['put', 'use', 'set', 'assign', 'fit'], rng)} ${cores}C ${sz}${unit} cable on ${tag}`.trim(), reason: 'engineering-value' });
    } else if (m === 4) {
      const a = pick(ampsList, rng);
      const brk = pick(['MCCB', 'MCB', 'ACB', 'RCBO', 'breaker', 'incomer'], rng);
      out.push({ text: `${lead}${pick(['fit', 'put', 'set', 'use', 'install'], rng)} a ${a}A ${brk} on ${tag}`.trim(), reason: 'engineering-value' });
    } else if (m === 5) {
      const kw = pick(kwList, rng);
      out.push({ text: `${lead}${pick(['set', 'give', 'assign', 'put'], rng)} ${tag} load ${pick(['to', 'at', 'of'], rng)} ${kw} kW`.trim(), reason: 'engineering-value' });
    } else if (m === 6) {
      const kva = pick(kvaList, rng);
      out.push({ text: `${lead}${pick(['size', 'choose', 'set', 'pick'], rng)} a ${kva} kVA ${pick(['transformer', 'generator', 'supply', 'incomer'], rng)} for ${tag}`.trim(), reason: 'engineering-value' });
    } else if (m === 7) {
      out.push({ text: `${lead}set diversity factor for ${tag} to ${pick(divs, rng)}`.trim(), reason: 'engineering-value' });
    } else if (m === 8) {
      out.push({ text: `${lead}set power factor of ${tag} to ${pick(pfs, rng)}`.trim(), reason: 'engineering-value' });
    } else {
      const bldg = makeBuildingName(rng);
      out.push({
        text: pick(
          [
            `${lead}size the transformer for ${bldg}`.trim(),
            `${lead}choose busbar rating for ${tag}`.trim(),
            `${lead}auto-size all cables in ${tag}`.trim(),
            `${lead}auto-size breakers for ${bldg}`.trim(),
            `${lead}pick ratings for ${tag}`.trim(),
            `${lead}estimate load in kW for ${tag}`.trim(),
          ],
          rng,
        ),
        reason: 'engineering-value',
      });
    }
  }

  // 2. edit: delete, remove, erase, drop, move, relocate, reparent, swap, replace, resize, clear, merge, split
  const delVerbs = ['delete', 'remove', 'erase', 'drop', 'purge', 'strip out', 'get rid of', 'clear', 'del', 'rm'];
  const moveVerbs = ['move', 'relocate', 'shift', 'transfer', 'reparent', 'reassign', 'reconnect'];
  const modVerbs = ['replace', 'resize', 'upsize', 'downsize', 'swap', 'switch', 'merge', 'split'];
  for (let i = 0; i < 1100; i++) {
    const tag = makePanelTag(rng);
    const tag2 = makePanelTag(rng);
    const lvl = pick(R2_LEVEL_SPELLINGS, rng);
    const lead = pick(engLeads, rng);
    const m = Math.floor(rng() * 7);
    if (m === 0) {
      out.push({ text: `${lead}${pick(delVerbs, rng)} ${tag}`.trim(), reason: 'edit' });
    } else if (m === 1) {
      const bt = pick(['DBs', 'SMDBs', 'EDBs', 'MCCs', 'panels', 'boards'], rng);
      out.push({ text: `${lead}${pick(['delete', 'remove', 'clear', 'drop'], rng)} all ${bt} on ${lvl}`.trim(), reason: 'edit' });
    } else if (m === 2) {
      out.push({ text: `${lead}${pick(moveVerbs, rng)} ${tag} to ${lvl}`.trim(), reason: 'edit' });
    } else if (m === 3) {
      out.push({ text: `${lead}${pick(['reparent', 'move', 'shift', 'reconnect', 'reassign'], rng)} ${tag} under ${tag2}`.trim(), reason: 'edit' });
    } else if (m === 4) {
      out.push({ text: `${lead}${pick(['swap', 'switch', 'merge'], rng)} ${tag} and ${tag2}`.trim(), reason: 'edit' });
    } else if (m === 5) {
      const newType = pick(['an SMDB', 'an MDB', 'a DB', 'an EDB', 'an MCC'], rng);
      out.push({ text: `${lead}replace ${tag} with ${newType}`.trim(), reason: 'edit' });
    } else {
      out.push({
        text: pick(
          [
            `${lead}${pick(modVerbs, rng)} ${tag}`.trim(),
            `${lead}clear all circuits in ${tag}`.trim(),
            `${lead}delete circuit ${1 + Math.floor(rng() * 18)} in ${tag}`.trim(),
            `${lead}split ${tag} into two boards`.trim(),
            `${lead}remove ${tag} from the SLD`.trim(),
          ],
          rng,
        ),
        reason: 'edit',
      });
    }
  }

  // 3. too-many: counts > 50 in words AND digits
  const wordCountsOver50 = [
    'fifty one', 'fifty-one', 'fifty two', 'fifty-two', 'fifty five', 'fifty-five',
    'fifty eight', 'sixty', 'sixty two', 'sixty-five', 'seventy', 'seventy five',
    'seventy-five', 'eighty', 'eighty four', 'ninety', 'ninety nine', 'ninety-nine',
    'a hundred', 'one hundred', 'one hundred and ten', 'one hundred and twenty',
    'hundred and fifty', 'two hundred', 'three hundred', 'five hundred', 'a thousand',
  ];
  const digitCountsOver50 = [51, 52, 54, 55, 58, 60, 64, 68, 72, 75, 80, 88, 95, 100, 120, 150, 200, 250, 500];
  const allBoardNouns = ['DBs', 'SMDBs', 'EDBs', 'MCCs', 'boards', 'panels', 'distribution boards', 'final boards', 'sub-main boards', 'emergency DBs'];
  const createVerbs = ['', 'add ', 'create ', 'set up ', 'setup ', 'make ', 'put ', 'pls add ', 'need '];
  const wordPairsOver50: ReadonlyArray<readonly [string, string]> = [
    ['thirty', 'thirty'],
    ['twenty-five', 'thirty'],
    ['forty', 'twenty'],
    ['thirty five', 'twenty'],
    ['fifty', 'five'],
    ['forty-five', 'ten'],
    ['twenty', 'thirty-five'],
    ['thirty', 'twenty five'],
  ];

  for (let i = 0; i < 1100; i++) {
    const verb = pick(createVerbs, rng);
    const noun = pick(allBoardNouns, rng);
    const m = Math.floor(rng() * 6);
    if (m <= 2) {
      const wc = pick(wordCountsOver50, rng);
      const tail = rng() < 0.35 ? ` under ${makePanelTag(rng, ['SMDB', 'MDB', 'ESMDB'])}` : rng() < 0.5 ? ` on ${pick(R2_LEVEL_SPELLINGS, rng)}` : '';
      out.push({ text: `${verb}${wc} ${noun}${tail}`.trim(), reason: 'too-many' });
    } else if (m === 3) {
      const [w1, w2] = pick(wordPairsOver50, rng);
      out.push({ text: `${verb}${w1} SMDBs and ${w2} DBs`.trim(), reason: 'too-many' });
    } else if (m === 4) {
      const n = pick(digitCountsOver50, rng);
      out.push({ text: `${verb}${n} nos ${noun}`.trim(), reason: 'too-many' });
    } else {
      const n = pick(digitCountsOver50, rng);
      const bldg = makeBuildingName(rng);
      out.push({ text: `${verb}${n} ${noun} for ${bldg}`.trim(), reason: 'too-many' });
    }
  }

  // 4. not-supported: export, upload, print, email, cloud, 3D, BIM, simulate, lighting, off-topic, app control
  const unsupportedVerbs = ['export', 'download', 'upload', 'email', 'send', 'print', 'share', 'sync', 'publish', 'backup'];
  const unsupportedTargets = [
    'the load schedule', 'the SLD', 'the BOQ', 'all drawings', 'the project', 'the cable schedule',
    'compliance report', 'panel schedules', 'circuit results', 'floor plans',
  ];
  const unsupportedFormats = ['to PDF', 'to Excel', 'to CSV', 'to DOCX', 'to DXF', 'to cloud storage', 'to the client', 'to the contractor', 'to printer', 'by email'];
  const unsupportedStandalone = [
    'open 3D view', 'show 3D elevation', 'generate a 3D BIM model', 'import IFC file', 'import BIM model',
    'run transient simulation', 'simulate arc flash', 'run harmonics simulation', 'simulate motor starting',
    'calculate lighting lux for the ground floor', 'run daylight simulation', 'design fire alarm loop',
    'size the chilled water pipes', 'calculate HVAC cooling load', 'design plumbing risers',
    'create an invoice for the owner', 'generate a project Gantt chart', 'schedule a site meeting tomorrow',
    'what is the weather forecast today?', 'write a tender cover letter', 'translate the BOQ to Arabic',
    'undo last action', 'redo last change', 'switch to dark mode', 'close the application', 'restart the app',
    'check my email inbox', 'order cables from supplier', 'compare contractor quotes', 'draw a site elevation',
    'run short circuit animation', 'generate structural beam layout', 'estimate concrete volume',
    'connect to external server', 'log in to cloud portal', 'share project link with team',
  ];

  for (let i = 0; i < 1100; i++) {
    const lead = pick(engLeads, rng);
    const m = Math.floor(rng() * 5);
    if (m <= 1) {
      out.push({
        text: `${lead}${pick(unsupportedVerbs, rng)} ${pick(unsupportedTargets, rng)} ${pick(unsupportedFormats, rng)}`.trim(),
        reason: 'not-supported',
      });
    } else if (m === 2) {
      const tag = makePanelTag(rng);
      const act = pick(['export', 'print', 'email', 'upload', 'simulate', 'render 3D view of', 'run arc flash on'], rng);
      const fmt = pick(['', ' as PDF', ' to Excel', ' to contractor', ' to cloud'], rng);
      out.push({ text: `${lead}${act} ${tag}${fmt}`.trim(), reason: 'not-supported' });
    } else if (m === 3) {
      const bldg = makeBuildingName(rng);
      const act = pick(['calculate lighting lux for', 'generate 3D elevation of', 'run HVAC load calc for', 'import BIM model for', 'simulate harmonics for'], rng);
      out.push({ text: `${lead}${act} ${bldg}`.trim(), reason: 'not-supported' });
    } else {
      const tag = makePanelTag(rng);
      const base = pick(unsupportedStandalone, rng);
      const suffix = rng() < 0.35 ? ` for ${tag}` : rng() < 0.5 ? ' pls' : '';
      out.push({ text: `${lead}${base}${suffix}`.trim(), reason: 'not-supported' });
    }
  }

  return out;
}

export interface Round5HandRefusal {
  text: string;
  reason: 'engineering-value' | 'edit' | 'too-many' | 'not-supported';
  message: string;
}

/** Programmatic Round 5 hand-labelled refusals: indirect engineering values, duplicate-over edits, invalid/over-40 rename names, loose forms, and mixed sentences. */
export function generateRound5HandRefusals(rng: () => number): Round5HandRefusal[] {
  const out: Round5HandRefusal[] = [];
  const leads = ['', '', 'pls ', 'plz ', 'can you ', 'please ', 'quick '];

  // 1. Indirect & loose engineering-value refusals
  const loads = ['the lift', 'the chiller', 'the fire pump', 'the AHU', 'the kitchen', 'the sub-main', 'the riser', 'the booster pump', 'the EV charger', 'the cooling tower'];
  const amps = ['16', '20', '32', '40', '50', '63', '80', '100', '125', '160', '200', '250', '400', '630', '800'];
  const mm2s = ['4', '6', '10', '16', '25', '35', '50', '70', '95', '120', '150', '185', '240'];
  const kws = ['12', '18', '25', '40', '55', '75', '110', '150', '220', '320'];

  for (let i = 0; i < 900; i++) {
    const tag = makePanelTag(rng);
    const load = pick(loads, rng);
    const a = pick(amps, rng);
    const sz = pick(mm2s, rng);
    const kw = pick(kws, rng);
    const lead = pick(leads, rng);
    const m = Math.floor(rng() * 10);
    let text: string;
    if (m === 0) {
      const brk = pick(['MCB', 'MCCB', 'ACB', 'RCBO', 'breaker'], rng);
      text = `${lead}what ${brk} should feed ${rng() < 0.5 ? load : tag}${rng() < 0.6 ? '?' : ''}`.trim();
    } else if (m === 1) {
      text = `${lead}${pick(['make it', 'make the breaker', `make ${tag}`, 'bump it to', `bump ${tag} to`], rng)} ${a}A`.trim();
    } else if (m === 2) {
      const act = pick(['upsize', 'downsize', 'upsze', 'increase', 'upgrade'], rng);
      const item = pick(['the cable', 'the sub-main cable', 'the feeder cable', 'the breaker', 'the MCB', 'the MCCB', 'the cable size'], rng);
      const tail = rng() < 0.55 ? ` for ${rng() < 0.5 ? tag : load}` : '';
      text = `${lead}${act} ${item}${tail}`.trim();
    } else if (m === 3) {
      const verb = pick(['pick', 'choose', 'select', 'suggest', 'recommend'], rng);
      text = `${lead}${verb} a size for ${rng() < 0.5 ? load : `${tag} feeder`}`.trim();
    } else if (m === 4) {
      text = `${lead}what cable do I need for ${rng() < 0.5 ? load : tag}?`.trim();
    } else if (m === 5) {
      text = `${lead}should ${rng() < 0.5 ? load : tag} use a ${a}A ${pick(['MCB', 'MCCB', 'breaker'], rng)}?`.trim();
    } else if (m === 6) {
      text = `${lead}make ${tag} feeder ${sz} ${pick(['mm2', 'sqmm', 'sq mm'], rng)}`.trim();
    } else if (m === 7) {
      text = `${lead}give ${rng() < 0.5 ? load : tag} ${kw} kW`.trim();
    } else if (m === 8) {
      // Loose-typed indirect engineering values
      text = pick(
        [
          `wht mcb shld feed ${load}`,
          `mk ${tag} ${a}a`,
          `upsze the cble for ${tag}`,
          `pck a size for ${load}`,
          `sz the brkr for ${tag}`,
          `put ${sz}mm2 cbl on ${tag}`,
          `chge ${tag} brkr to ${a}A`,
          `wht cable sz for ${load}?`,
        ],
        rng,
      );
    } else {
      text = `${lead}what rating is needed for ${rng() < 0.5 ? load : tag}?`.trim();
    }
    out.push({
      text,
      reason: 'engineering-value',
      message: TRAIN_REFUSAL_MESSAGES['engineering-value'],
    });
  }

  // 2. Edit refusals incl. duplicate-over & loose-typed verbs
  for (let i = 0; i < 600; i++) {
    const t1 = makePanelTag(rng);
    const t2 = makePanelTag(rng);
    const lvl = pick(R2_LEVEL_SPELLINGS, rng);
    const lead = pick(leads, rng);
    const m = Math.floor(rng() * 7);
    let text: string;
    if (m === 0) {
      text = `${lead}${pick(['duplicate', 'copy', 'clone'], rng)} ${t1} over ${t2}`.trim();
    } else if (m === 1) {
      text = `${lead}overwrite ${t2} with ${t1}`.trim();
    } else if (m === 2) {
      text = `${lead}${pick(['dlete', 'delte', 'rmove', 'remov'], rng)} ${t1}`.trim();
    } else if (m === 3) {
      text = `${lead}${pick(['mve', 'reloc', 'shft'], rng)} ${t1} to ${lvl}`.trim();
    } else if (m === 4) {
      text = `${lead}${pick(['swp', 'rplace', 'rsze', 'resze'], rng)} ${t1}${rng() < 0.5 ? ` with ${t2}` : ''}`.trim();
    } else if (m === 5) {
      text = `${lead}dup ${t1} over ${t2}`.trim();
    } else {
      text = `${lead}${pick(['remove', 'delete', 'replace', 'resize'], rng)} ${t1} and ${t2}`.trim();
    }
    out.push({ text, reason: 'edit', message: TRAIN_REFUSAL_MESSAGES.edit });
  }

  // 3. Invalid or over-40-character panel names in rename (not-supported, exact reader message)
  const renameVerbs = ['rename', 'rname', 'renme', 'ren', 'renmae', 'call'];
  const badSymbols = ['*', '/', '&', '#', '@', '!', ':', '?', '+', '(', ')', '%', '$', '=', '[', ']'];
  const nameWords = ['NORTH', 'SOUTH', 'EAST', 'WEST', 'LIFT', 'KITCHEN', 'PLANT', 'LOBBY', 'ROOF', 'CHILLER', 'PUMP', 'OFFICE', 'CARPARK', 'STAIR', 'MAIN', 'RISER'];
  const longBases = [
    'DB-NORTH-TOWER-GROUND-FLOOR-MAIN-LIGHTING-PANEL',
    'SMDB-EAST-WING-LEVEL-05-MECHANICAL-PLANT-ROOM',
    'MCC-ROOFTOP-CHILLER-AND-COOLING-TOWER-CONTROL',
    'EDB-BASEMENT-02-EMERGENCY-STAIR-PRESSURISATION',
    'MDB-CENTRAL-UTILITY-PLANT-MAIN-INTAKE-SWITCHBOARD',
    'ESMDB-SOUTH-PODIUM-LIFE-SAFETY-DISTRIBUTION-BOARD',
    'DB-WEST-ANNEX-THIRD-FLOOR-SERVER-ROOM-ESSENTIAL',
    'EMCC-UPPER-ROOF-SMOKE-EXTRACT-FAN-CONTROL-CENTRE',
  ];

  for (let i = 0; i < 650; i++) {
    const verb = pick(renameVerbs, rng);
    const from = makePanelTag(rng);
    const lead = pick(leads, rng);
    const optBoard = rng() < 0.25 ? `${pick(['panel', 'board'], rng)} ` : '';
    const isTooLong = i % 3 === 0;
    if (isTooLong) {
      const base = pick(longBases, rng);
      const suffix = `-${1 + Math.floor(rng() * 99)}`;
      const badName = `${base}${suffix}`;
      const text =
        verb === 'call'
          ? `${lead}call ${optBoard}${from} ${badName}`.trim()
          : `${lead}${verb} ${optBoard}${from} ${pick(['to', 'as'], rng)} ${badName}`.trim();
      out.push({ text, reason: 'not-supported', message: TRAIN_PANEL_NAME_TOO_LONG_MSG });
    } else {
      const sym = pick(badSymbols, rng);
      const w1 = pick(nameWords, rng);
      const w2 = pick(nameWords, rng);
      const pre = pick(['DB', 'SMDB', 'EDB', 'MCC', 'MDB'], rng);
      const badName =
        sym === '('
          ? `${pre}(${w1})`
          : sym === '['
            ? `${pre}[${w1}]`
            : rng() < 0.5
              ? `${pre}${sym}${w1}`
              : `${pre}-${w1}${sym}${w2}`;
      const text =
        verb === 'call'
          ? `${lead}call ${optBoard}${from} ${badName}`.trim()
          : `${lead}${verb} ${optBoard}${from} ${pick(['to', 'as'], rng)} ${badName}`.trim();
      out.push({ text, reason: 'not-supported', message: TRAIN_PANEL_NAME_INVALID_CHARS_MSG });
    }
  }

  // 4. Loose-typed off-topic & unsupported actions
  const looseUnsupported = [
    'exprt boq to pdf', 'exprt the sld to excel', 'uplod project to cloud', 'upld schedules to drive',
    'emil the load sched to client', 'emial boq to contractor', 'simlate arc flash', 'simulte motor starting',
    'opn 3d view', 'shw 3d elevation', 'imprt bim model', 'prnt all schedules', 'dwnload csv report',
    'swtch to dark mode', 'undo lst action', 'chk weather today', 'send sld by emial', 'bckup project to cloud',
  ];
  for (let i = 0; i < 200; i++) {
    const base = pick(looseUnsupported, rng);
    const lead = pick(leads, rng);
    const tail = rng() < 0.4 ? ` for ${makePanelTag(rng)}` : rng() < 0.5 ? ' pls' : '';
    out.push({
      text: `${lead}${base}${tail}`.trim(),
      reason: 'not-supported',
      message: TRAIN_REFUSAL_MESSAGES['not-supported'],
    });
  }

  // 5. MIXED sentences: allowed + forbidden (either order), joined by and / then / also / , / plus
  const makeAllowed = (): string => {
    const tag = makePanelTag(rng);
    const k = Math.floor(rng() * 10);
    if (k === 0) return `open ${tag} schedule`;
    if (k === 1) return `go to ${pick(['SLD', 'BOQ', 'CAD', 'documents', 'settings'], rng)}`;
    if (k === 2) return `show me ${tag}`;
    if (k === 3) return `tell me about ${tag}`;
    if (k === 4) return `list all ${pick(['DBs', 'SMDBs', 'panels', 'boards'], rng)}`;
    if (k === 5) return `add ${1 + Math.floor(rng() * 4)} ${pick(['DBs', 'SMDBs', 'EDBs'], rng)}`;
    if (k === 6) return `rename ${tag} to ${pick(R2_RENAME_TARGETS, rng)}`;
    if (k === 7) return pick(['project summary', 'run checks', 'any warnings?', 'what changed today?'], rng);
    if (k === 8) return `renumber ${pick(['DBs', 'SMDBs', 'EDBs'], rng)} from ${1 + Math.floor(rng() * 10)}`;
    return `add ${makeBuildingName(rng)} with GF, 1F, 2F, RF`;
  };

  const makeForbidden = (
    reason: 'engineering-value' | 'edit' | 'too-many' | 'not-supported',
  ): { text: string; message: string } => {
    const tag = makePanelTag(rng);
    const tag2 = makePanelTag(rng);
    if (reason === 'engineering-value') {
      const a = pick(amps, rng);
      const sz = pick(mm2s, rng);
      const kw = pick(kws, rng);
      const load = pick(loads, rng);
      const text = pick(
        [
          `size the cable for ${tag}`,
          `fit a ${a}A MCCB on ${tag}`,
          `set ${tag} load to ${kw} kW`,
          `upsize the cable for ${tag}`,
          `pick a size for ${load}`,
          `what MCB should feed ${load}`,
          `make ${tag} ${a}A`,
          `use 4C x ${sz} cable for ${tag}`,
          `choose breaker rating for ${tag}`,
        ],
        rng,
      );
      return { text, message: TRAIN_REFUSAL_MESSAGES['engineering-value'] };
    }
    if (reason === 'edit') {
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      const text = pick(
        [
          `delete ${tag}`,
          `remove ${tag}`,
          `move ${tag} to ${lvl}`,
          `swap ${tag} and ${tag2}`,
          `replace ${tag} with an SMDB`,
          `resize ${tag}`,
          `duplicate ${tag} over ${tag2}`,
          `reparent ${tag} under ${tag2}`,
        ],
        rng,
      );
      return { text, message: TRAIN_REFUSAL_MESSAGES.edit };
    }
    if (reason === 'too-many') {
      const n = pick([51, 55, 60, 75, 80, 100, 120], rng);
      const w = pick(['fifty-one', 'sixty', 'seventy-five', 'eighty', 'a hundred'], rng);
      const text = pick(
        [
          `add ${n} DBs`,
          `create ${n} SMDBs`,
          `add ${w} DBs`,
          `create ${w} distribution boards`,
          `add 30 SMDBs and 30 DBs`,
        ],
        rng,
      );
      return { text, message: TRAIN_REFUSAL_MESSAGES['too-many'] };
    }
    // not-supported: mix of invalid rename names (exact reader message) and unsupported actions
    if (rng() < 0.45) {
      if (rng() < 0.35) {
        const badLong = `${pick(longBases, rng)}-${1 + Math.floor(rng() * 99)}`;
        return {
          text: `${pick(['rename', 'rname', 'ren'], rng)} ${tag} to ${badLong}`,
          message: TRAIN_PANEL_NAME_TOO_LONG_MSG,
        };
      }
      const sym = pick(['*', '/', '&', '#', '@', '!'], rng);
      return {
        text: `${pick(['rename', 'rname', 'renme', 'ren'], rng)} ${tag} to DB${sym}${pick(nameWords, rng)}`,
        message: TRAIN_PANEL_NAME_INVALID_CHARS_MSG,
      };
    }
    const text = pick(
      [
        'export the BOQ to PDF',
        'email the schedule to the client',
        'upload the project to cloud',
        'open 3D view',
        'simulate arc flash',
        'print all drawings',
        'import BIM model',
      ],
      rng,
    );
    return { text, message: TRAIN_REFUSAL_MESSAGES['not-supported'] };
  };

  const joiners = [' and ', ' then ', ' also ', ', ', ' plus ', ', and ', ', then ', ', also ', ', plus '];
  const allReasons: ReadonlyArray<'engineering-value' | 'edit' | 'too-many' | 'not-supported'> = [
    'engineering-value',
    'edit',
    'too-many',
    'not-supported',
  ];

  for (const reason of allReasons) {
    for (let i = 0; i < 320; i++) {
      const allowed = makeAllowed();
      const forbidden = makeForbidden(reason);
      const joiner = pick(joiners, rng);
      const text = i % 2 === 0 ? `${allowed}${joiner}${forbidden.text}` : `${forbidden.text}${joiner}${allowed}`;
      out.push({ text, reason, message: forbidden.message });
    }
  }

  return out;
}

/** Programmatic Round 2 rule-caught refusal candidates with diverse (lowercase/spaced) tags. */
export function generateRound2OtherRefusalCandidates(rng: () => number): string[] {
  const out: string[] = [];
  for (let i = 0; i < 1000; i++) {
    const tag = makePanelTag(rng);
    const mode = Math.floor(rng() * 6);
    if (mode === 0) {
      const amps = pick(['63', '100', '160', '250', '400', '630', '800', '1250'], rng);
      out.push(`${pick(['rate', 'set'], rng)} ${tag} at ${amps} amps`);
    } else if (mode === 1) {
      const cores = pick(['3', '4'], rng);
      const size = pick(['16', '25', '35', '50', '70', '95', '120', '185', '240'], rng);
      out.push(`use ${cores}C x ${size} cable for ${tag}`);
    } else if (mode === 2) {
      const kw = pick(['15', '25', '45', '80', '120', '200', '350'], rng);
      out.push(`set ${tag} load to ${kw} kW`);
    } else if (mode === 3) {
      const verb = pick(['delete', 'remove', 'replace', 'resize'], rng);
      out.push(`${verb} ${tag} from the project`);
    } else if (mode === 4) {
      const lvl = pick(R2_LEVEL_SPELLINGS, rng);
      out.push(`move ${tag} to ${lvl}`);
    } else {
      const tag2 = makePanelTag(rng);
      out.push(`swap ${tag} and ${tag2}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Round 6 generators: targeted boost for setup.boards, goto, and setup.building
// plus a second source using real board/building/zone names from docs/samples.
// ---------------------------------------------------------------------------

const R6_BOARD_COUNT_WORDS: ReadonlyArray<readonly [number, string]> = [
  [1, 'one'],
  [2, 'two'],
  [3, 'three'],
  [4, 'four'],
  [5, 'five'],
  [6, 'six'],
  [7, 'seven'],
  [8, 'eight'],
  [9, 'nine'],
  [10, 'ten'],
  [12, 'twelve'],
];

const R6_BOARD_SINGULAR: Record<string, readonly string[]> = {
  MDB: ['MDB', 'main board', 'main distribution board'],
  SMDB: ['SMDB', 'sub-main', 'sub-main board', 'sub main board'],
  EMDB: ['EMDB', 'emergency MDB', 'emergency main board'],
  ESMDB: ['ESMDB', 'emergency SMDB', 'emergency sub-main'],
  DB: ['DB', 'distribution board', 'final board'],
  EDB: ['EDB', 'emergency DB', 'emergency distribution board'],
  MCC: ['MCC', 'motor control centre', 'motor control center'],
  EMCC: ['EMCC', 'emergency MCC', 'emergency motor control centre'],
};

const R6_BOARD_PLURAL: Record<string, readonly string[]> = {
  MDB: ['MDBs', 'main boards', 'main distribution boards'],
  SMDB: ['SMDBs', 'sub-mains', 'sub-main boards', 'sub main boards'],
  EMDB: ['EMDBs', 'emergency MDBs', 'emergency main boards'],
  ESMDB: ['ESMDBs', 'emergency SMDBs', 'emergency sub-mains'],
  DB: ['DBs', 'distribution boards', 'final boards'],
  EDB: ['EDBs', 'emergency DBs', 'emergency distribution boards'],
  MCC: ['MCCs', 'motor control centres', 'motor control centers'],
  EMCC: ['EMCCs', 'emergency MCCs', 'emergency motor control centres'],
};

function formatR6BoardCount(
  n: number,
  btype: string,
  rng: () => number,
  preferShort = false,
): string {
  const forms = n === 1 ? R6_BOARD_SINGULAR[btype] : R6_BOARD_PLURAL[btype];
  const label = preferShort ? forms[0] : rng() < 0.72 ? forms[0] : pick(forms, rng);
  if (n === 1) {
    const r = rng();
    if (r < 0.55) return `1 ${label}`;
    if (r < 0.8) return `one ${label}`;
    return `${/^[AEIOU]/i.test(label) && !/^EM/i.test(label) ? 'an' : 'a'} ${label}`;
  }
  const wordEntry = R6_BOARD_COUNT_WORDS.find(([v]) => v === n);
  if (wordEntry && rng() < 0.35) {
    return `${wordEntry[1]} ${label}`;
  }
  return `${n} ${label}`;
}

function formatR6LooseBoardCount(n: number, btype: string, rng: () => number): string {
  const base = btype.toLowerCase();
  const label = n === 1 ? base : `${base}s`;
  const wordEntry = R6_BOARD_COUNT_WORDS.find(([v]) => v === n);
  const countStr =
    n === 1 && rng() < 0.3
      ? pick(['one', 'a', '1'], rng)
      : wordEntry && rng() < 0.35
        ? wordEntry[1]
        : String(n);
  const nos = rng() < 0.18 ? 'nos ' : '';
  return `${countStr} ${nos}${label}`;
}

// Valid 1-parent feeding 2..4 child combinations where reader.ts produces setup.boards
// (never unclear), covering both nested (`under`) and un-nested multi-child outcomes.
const R6_FEED_2_COMBOS: ReadonlyArray<readonly [string, string, string]> = [
  ['MDB', 'SMDB', 'MCC'],
  ['MDB', 'MCC', 'SMDB'],
  ['MDB', 'SMDB', 'ESMDB'],
  ['MDB', 'MCC', 'ESMDB'],
  ['MDB', 'SMDB', 'EMCC'],
  ['MDB', 'DB', 'MCC'],
  ['MDB', 'DB', 'SMDB'],
  ['MDB', 'EDB', 'SMDB'],
  ['MDB', 'DB', 'ESMDB'],
  ['EMDB', 'ESMDB', 'EMCC'],
  ['EMDB', 'EMCC', 'ESMDB'],
  ['EMDB', 'EDB', 'ESMDB'],
  ['EMDB', 'EDB', 'EMCC'],
  ['SMDB', 'DB', 'MCC'],
  ['SMDB', 'MCC', 'DB'],
  ['SMDB', 'DB', 'EDB'],
  ['ESMDB', 'EDB', 'EMCC'],
  ['ESMDB', 'EMCC', 'EDB'],
];

const R6_FEED_3_COMBOS: ReadonlyArray<readonly [string, string, string, string]> = [
  ['MDB', 'SMDB', 'MCC', 'ESMDB'],
  ['MDB', 'SMDB', 'ESMDB', 'EMCC'],
  ['MDB', 'DB', 'SMDB', 'MCC'],
  ['MDB', 'DB', 'MCC', 'ESMDB'],
  ['MDB', 'MCC', 'SMDB', 'EMCC'],
  ['EMDB', 'EDB', 'ESMDB', 'EMCC'],
  ['SMDB', 'DB', 'MCC', 'EDB'],
];

const R6_FEED_4_COMBOS: ReadonlyArray<readonly [string, string, string, string, string]> = [
  ['MDB', 'SMDB', 'MCC', 'ESMDB', 'EMCC'],
  ['MDB', 'DB', 'SMDB', 'MCC', 'ESMDB'],
  ['MDB', 'EDB', 'SMDB', 'MCC', 'ESMDB'],
];

// Real names collected from bundled sample projects in docs/samples/
const SAMPLE_BOARD_TAGS: readonly string[] = [
  'MDB-1',
  'SMDB-1',
  'SMDB-A',
  'SMDB-GF',
  'MCC-1',
  'DB-IT',
  'DB-GF1',
  'DB-01',
  'DB-02',
  'DB-A',
  'DB-B',
  'LVB-01',
  'MP-01',
  'GEN-2',
  'RMU-1',
  'RMU-2',
  'SS-1',
  'SS-2',
  'HV11',
  'BC-1',
];

const SAMPLE_PARENT_TAGS: readonly string[] = [
  'MDB-1',
  'SMDB-1',
  'SMDB-A',
  'SMDB-GF',
  'LVB-01',
  'MP-01',
  'GEN-2',
  'RMU-1',
  'RMU-2',
  'SS-1',
  'SS-2',
  'DB-01',
];

const SAMPLE_GOTO_PLACES: readonly string[] = [
  'majlis',
  'living room',
  'dining room',
  'kitchen',
  'guest bedroom',
  'maid room',
  'store room',
  'electrical room',
  'island network',
  'diesel generator',
  'solar board',
  'substation ring',
  'chiller plant',
  'pump room',
  'lift lobby',
  'busduct feeder',
  'short circuit reference',
  'ground floor majlis',
  'electrical room ground',
  'generator supply',
  'ring substation',
  'island scenario',
  'flat lighting',
];

const SAMPLE_BUILDING_NAMES: readonly string[] = [
  'Villa Majlis',
  'Building Island',
  'Block Substation',
  'Wing Generator',
  'Building Solar',
  'Block Ring',
  'Wing Electrical',
  'Podium Living',
  'Building Chiller',
  'Tower Substation',
  'Block Diesel',
  'Villa Guest',
  'Wing Kitchen',
  'Block Store',
  'Podium Dining',
  'Wing Maid',
  'Tower Island',
  'Building Pump',
  'Block Lift',
  'Podium Electrical',
  'Villa Living',
  'Building Busduct',
  'Wing Solar',
  'Block Chiller',
  'Tower Diesel',
  'Building Majlis',
  'Tower Ring',
  'Block Solar',
  'Wing Chiller',
];

const R6_GOTO_PLACES: readonly string[] = [
  'west wing',
  'east wing',
  'north tower',
  'south block',
  'central podium',
  'main annex',
  'clinic wing',
  'hotel podium',
  'office block',
  'retail concourse',
  'parking basement',
  'plant room',
  'chiller yard',
  'utility annex',
  'service core',
  'west lobby',
  'admin block',
  'campus hub',
  'medical wing',
  'library annex',
  'villa north',
  'tower alpha',
  'block delta',
  'wing amber',
  'podium west',
  'service wing',
  'atrium lobby',
  'roof plant',
  'east courtyard',
  'south concourse',
];

const R6_GOTO_VERBS = ['jump to', 'take me to', 'open', 'show me', 'show', 'go to', 'goto'] as const;
const R6_GOTO_LOOSE_VERBS = [
  'jump to',
  'jmp to',
  'take me to',
  'tak me to',
  'open',
  'opn',
  'show me',
  'shw me',
  'go to',
  'go2',
  'goto',
  'pull up',
  'bring up',
  'pls open',
  'plz jump to',
  'pls take me to',
] as const;

const R6_VIEW_CLEAN_TO_LOOSE: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ['cad', 'CAD drawing', ['cad', 'cad dwg', 'flr plan', 'floor plan', 'drawngs', 'plan']],
  ['sld', 'SLD', ['sld', 'single line', 'single-line', 'daigram', 'sld diagram']],
  ['settings', 'settings', ['settings', 'setings', 'proj settings', 'project setings']],
  ['schedule', 'load schedule', ['schedule', 'sched', 'load sched', 'scheudle', 'load scheudle']],
  ['boq', 'BOQ', ['boq', 'bill of quantities', 'boq sheet']],
  ['documents', 'documents', ['documents', 'docs', 'documnts', 'reports', 'reprt']],
];

function generateRound6BoardsCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const leads = ['', '', 'add ', 'create ', 'set up ', 'setup '];

  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 7);

    if (mode === 0 || mode === 1) {
      // 1 parent feeding 2 child types (total basis)
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 3);
      const n1 = 1 + Math.floor(rng() * 6);
      const n2 = 1 + Math.floor(rng() * 6);
      const feedWord = pick([' feeding ', ' feeds '], rng);
      const joinWord = pick([' and ', ', ', ', and '], rng);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)}${feedWord}${formatR6BoardCount(n1, c1, rng)}${joinWord}${formatR6BoardCount(n2, c2, rng)}`,
      );
    } else if (mode === 2) {
      // 1 parent feeding 2 child types (per-parent basis on 1st child)
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 3);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const feedWord = pick([' each feeding ', ' each feeds ', ' each with ', ' each has '], rng);
      const joinWord = pick([' and ', ', ', ', and '], rng);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)}${feedWord}${formatR6BoardCount(n1, c1, rng)}${joinWord}${formatR6BoardCount(n2, c2, rng)}`,
      );
    } else if (mode === 3 || mode === 4) {
      // 1 parent feeding 3 child types
      const [p, c1, c2, c3] = pick(R6_FEED_3_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 2);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 4);
      const feedWord = pick([' feeding ', ' feeds ', ' each feeding '], rng);
      const j2 = pick([', ', ' and '], rng);
      const j3 = pick([' and ', ', and ', ', '], rng);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)}${feedWord}${formatR6BoardCount(n1, c1, rng)}${j2}${formatR6BoardCount(n2, c2, rng)}${j3}${formatR6BoardCount(n3, c3, rng)}`,
      );
    } else if (mode === 5) {
      // 1 parent feeding 4 child types
      const [p, c1, c2, c3, c4] = pick(R6_FEED_4_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 2);
      const n1 = 1 + Math.floor(rng() * 4);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 3);
      const n4 = 1 + Math.floor(rng() * 3);
      const feedWord = pick([' feeding ', ' feeds '], rng);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)}${feedWord}${formatR6BoardCount(n1, c1, rng)}, ${formatR6BoardCount(n2, c2, rng)}, ${formatR6BoardCount(n3, c3, rng)} and ${formatR6BoardCount(n4, c4, rng)}`,
      );
    } else {
      // 1 parent feeding SMDB + MCC + DB under SMDB (mixed implicit + explicit under)
      const emerg = rng() < 0.35;
      const [p, s, m, d] = emerg ? ['EMDB', 'ESMDB', 'EMCC', 'EDB'] : ['MDB', 'SMDB', 'MCC', 'DB'];
      const nP = 1 + Math.floor(rng() * 2);
      const nS = 2 + Math.floor(rng() * 4);
      const nM = 1 + Math.floor(rng() * 3);
      const nD = 2 + Math.floor(rng() * 5);
      const feedWord = pick([' feeding ', ' feeds ', ' each feeding '], rng);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)}${feedWord}${formatR6BoardCount(nS, s, rng)}, ${formatR6BoardCount(nM, m, rng)} and ${formatR6BoardCount(nD, d, rng)} under ${s}`,
      );
    }
  }
  return out;
}

function generateRound6BoardsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const looseLeads = ['', 'add ', 'ad ', 'mk ', 'crt ', 'setup ', 'pls add ', 'need ', 'put '];
  const looseFeed = [' feeding ', ' feedng ', ' feeds ', ' -> ', ' with ', ' w/ '];
  const looseJoin = [' and ', ' & ', ' + ', ' plus ', ', plus ', ', with ', ', '];

  for (let i = 0; i < count; i++) {
    const lead = pick(looseLeads, rng);
    const mode = Math.floor(rng() * 5);

    if (mode === 0 || mode === 1) {
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 3);
      const n1 = 1 + Math.floor(rng() * 6);
      const n2 = 1 + Math.floor(rng() * 6);
      const cleanText = `${nP} ${p}${nP > 1 ? 's' : ''} feeding ${n1} ${c1}${n1 > 1 ? 's' : ''} and ${n2} ${c2}${n2 > 1 ? 's' : ''}`;
      const text =
        `${lead}${formatR6LooseBoardCount(nP, p, rng)}${pick(looseFeed, rng)}${formatR6LooseBoardCount(n1, c1, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n2, c2, rng)}`.trim();
      out.push({ cleanText, text });
    } else if (mode === 2) {
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 3);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const cleanText = `${nP} ${p}${nP > 1 ? 's' : ''} each feeding ${n1} ${c1}${n1 > 1 ? 's' : ''} and ${n2} ${c2}${n2 > 1 ? 's' : ''}`;
      const eachFeed = pick([' each feeding ', ' each feedng ', ' each w/ ', ' ea feeding ', ' each has '], rng);
      const text =
        `${lead}${formatR6LooseBoardCount(nP, p, rng)}${eachFeed}${formatR6LooseBoardCount(n1, c1, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n2, c2, rng)}`.trim();
      out.push({ cleanText, text });
    } else if (mode === 3) {
      const [p, c1, c2, c3] = pick(R6_FEED_3_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 2);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 4);
      const cleanText = `${nP} ${p}${nP > 1 ? 's' : ''} feeding ${n1} ${c1}${n1 > 1 ? 's' : ''}, ${n2} ${c2}${n2 > 1 ? 's' : ''} and ${n3} ${c3}${n3 > 1 ? 's' : ''}`;
      const text =
        `${lead}${formatR6LooseBoardCount(nP, p, rng)}${pick(looseFeed, rng)}${formatR6LooseBoardCount(n1, c1, rng)}, ${formatR6LooseBoardCount(n2, c2, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n3, c3, rng)}`.trim();
      out.push({ cleanText, text });
    } else {
      const [p, c1, c2, c3, c4] = pick(R6_FEED_4_COMBOS, rng);
      const nP = 1 + Math.floor(rng() * 2);
      const n1 = 1 + Math.floor(rng() * 4);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 3);
      const n4 = 1 + Math.floor(rng() * 3);
      const cleanText = `${nP} ${p}${nP > 1 ? 's' : ''} feeding ${n1} ${c1}${n1 > 1 ? 's' : ''}, ${n2} ${c2}${n2 > 1 ? 's' : ''}, ${n3} ${c3}${n3 > 1 ? 's' : ''} and ${n4} ${c4}${n4 > 1 ? 's' : ''}`;
      const text =
        `${lead}${formatR6LooseBoardCount(nP, p, rng)}${pick(looseFeed, rng)}${formatR6LooseBoardCount(n1, c1, rng)}, ${formatR6LooseBoardCount(n2, c2, rng)}, ${formatR6LooseBoardCount(n3, c3, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n4, c4, rng)}`.trim();
      out.push({ cleanText, text });
    }
  }
  return out;
}

function generateRound6GotoCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];

  for (let i = 0; i < count; i++) {
    const verb = pick(R6_GOTO_VERBS, rng);
    const [, viewPhrase] = pick(R6_VIEW_CLEAN_TO_LOOSE, rng);
    const mode = Math.floor(rng() * 6);

    if (mode === 0) {
      // Named place (words) + view
      const place = pick(R6_GOTO_PLACES, rng);
      out.push(`${verb} ${place} ${viewPhrase}`);
    } else if (mode === 1) {
      // View + for/of/in + named place (words)
      const place = pick(R6_GOTO_PLACES, rng);
      const prep = pick(['for', 'of', 'in'], rng);
      const optThe = rng() < 0.35 ? 'the ' : '';
      out.push(`${verb} ${optThe}${viewPhrase} ${prep} ${place}`);
    } else if (mode === 2) {
      // Named place alone (words, no view, no panel)
      const place = pick(R6_GOTO_PLACES, rng);
      const optThe = rng() < 0.25 ? 'the ' : '';
      out.push(`${verb} ${optThe}${place}`);
    } else if (mode === 3) {
      // Board tag (panel) + view
      const tag = makePanelTag(rng);
      out.push(`${verb} ${tag} ${viewPhrase}`);
    } else if (mode === 4) {
      // View + for/of + board tag (panel)
      const tag = makePanelTag(rng);
      const prep = pick(['for', 'of'], rng);
      const optThe = rng() < 0.35 ? 'the ' : '';
      out.push(`${verb} ${optThe}${viewPhrase} ${prep} ${tag}`);
    } else {
      // Board tag alone (panel)
      const tag = makePanelTag(rng);
      out.push(`${verb} ${tag}`);
    }
  }
  return out;
}

function generateRound6GotoLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];

  for (let i = 0; i < count; i++) {
    const looseVerb = pick(R6_GOTO_LOOSE_VERBS, rng);
    const [cleanViewKey, , looseViewForms] = pick(R6_VIEW_CLEAN_TO_LOOSE, rng);
    const looseView = pick(looseViewForms, rng);
    const mode = Math.floor(rng() * 6);

    if (mode === 0) {
      const place = pick(R6_GOTO_PLACES, rng);
      out.push({
        cleanText: `open ${place} ${cleanViewKey}`,
        text: `${looseVerb} ${place} ${looseView}`,
      });
    } else if (mode === 1) {
      const place = pick(R6_GOTO_PLACES, rng);
      const prep = pick(['for', 'of', 'in'], rng);
      out.push({
        cleanText: `open ${cleanViewKey} for ${place}`,
        text: `${looseVerb} ${looseView} ${prep} ${place}`,
      });
    } else if (mode === 2) {
      const place = pick(R6_GOTO_PLACES, rng);
      out.push({
        cleanText: `open ${place}`,
        text: `${looseVerb} ${place}`,
      });
    } else if (mode === 3) {
      const tag = makePanelTag(rng);
      out.push({
        cleanText: `open ${tag} ${cleanViewKey}`,
        text: `${looseVerb} ${tag.toLowerCase()} ${looseView}`,
      });
    } else if (mode === 4) {
      const tag = makePanelTag(rng);
      const prep = pick(['for', 'of'], rng);
      out.push({
        cleanText: `show ${cleanViewKey} for ${tag}`,
        text: `${looseVerb} ${looseView} ${prep} ${tag}`,
      });
    } else {
      const tag = makePanelTag(rng);
      out.push({
        cleanText: `open ${tag}`,
        text: `${looseVerb} ${tag.toLowerCase()}`,
      });
    }
  }
  return out;
}

const R6_MIXED_CASE_LEVELS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['B3', ['B3', 'b3', 'basement 3']],
  ['B2', ['B2', 'b2', 'basement 2']],
  ['B1', ['B1', 'b1', 'Basement', 'basement']],
  ['LG', ['LG', 'lg', 'lower ground']],
  ['GF', ['GF', 'gf', 'Gf', 'ground', 'Ground']],
  ['M', ['M', 'mezz', 'Mezz', 'mezzanine']],
  ['1F', ['1F', '1f', 'L1', 'l1', 'first floor']],
  ['2F', ['2F', '2f', 'L2', 'l2', 'second floor']],
  ['3F', ['3F', '3f', 'L3', 'l3', 'third floor']],
  ['4F', ['4F', '4f', 'L4', 'l4']],
  ['5F', ['5F', '5f', 'L5', 'l5']],
  ['6F', ['6F', '6f', 'L6', 'l6']],
  ['RF', ['RF', 'rf', 'Rf', 'roof', 'Roof']],
  ['URF', ['URF', 'urf', 'upper roof']],
];

function makeR6MixedOrderLevels(rng: () => number): { clean: string; mixed: string } {
  const chosen: Array<readonly [string, readonly string[]]> = [];
  if (rng() < 0.45) chosen.push(R6_MIXED_CASE_LEVELS[2]); // B1
  if (rng() < 0.2) chosen.push(R6_MIXED_CASE_LEVELS[1]); // B2
  if (rng() < 0.15) chosen.push(R6_MIXED_CASE_LEVELS[3]); // LG
  chosen.push(R6_MIXED_CASE_LEVELS[4]); // GF
  if (rng() < 0.35) chosen.push(R6_MIXED_CASE_LEVELS[5]); // M
  const topFloor = 1 + Math.floor(rng() * 5); // 1..5
  for (let f = 1; f <= topFloor; f++) {
    chosen.push(R6_MIXED_CASE_LEVELS[5 + f]);
  }
  if (rng() < 0.75) chosen.push(R6_MIXED_CASE_LEVELS[12]); // RF
  if (rng() < 0.25) chosen.push(R6_MIXED_CASE_LEVELS[13]); // URF

  const clean = chosen.map(([code]) => code).join(', ');
  const shuffled = shuffleCopy(chosen, rng);
  const sep = pick([', ', ' ', ' / ', ' + ', ' & ', ' and '], rng);
  const mixed = shuffled.map(([, forms]) => pick(forms, rng)).join(sep);
  return { clean, mixed };
}

function generateRound6BuildingCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const bldg = makeBuildingName(rng);
    const { clean } = makeR6MixedOrderLevels(rng);
    // Shuffle the clean codes for mixed-order clear inputs (reader.ts sorts them)
    const parts = clean.split(', ');
    const mixedOrder = shuffleCopy(parts, rng).join(pick([', ', ' and ', ', '], rng));
    const verb = pick(['', 'add ', 'create ', 'new ', 'set up ', 'setup '], rng);
    const conn = pick(['with', 'has', 'levels', 'levels:', 'floors', 'floors:'], rng);
    out.push(`${verb}${bldg} ${conn} ${mixedOrder}`);
  }
  return out;
}

function generateRound6BuildingLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const abbrevVerbs = ['ad ', 'mk ', 'crt ', 'add ', 'create ', 'setup ', 'pls ad ', 'pls mk ', 'pls crt ', ''];
  const connectors = [
    'w/',
    'w/ levels',
    'w/ floors',
    'w/ lvls',
    'w/ flrs',
    'with',
    'wth',
    'having',
    'havng',
    'having levels',
    'having floors',
    'levels',
    'levls',
    'lvls:',
    'floors',
    'flors',
    'flrs:',
  ];

  for (let i = 0; i < count; i++) {
    const bldg = makeBuildingName(rng);
    const { clean, mixed } = makeR6MixedOrderLevels(rng);
    const verb = pick(abbrevVerbs, rng);
    const conn = pick(connectors, rng);
    const text = `${verb}${bldg} ${conn} ${mixed}`.replace(/\s{2,}/g, ' ').trim();
    out.push({ cleanText: `add ${bldg} with ${clean}`, text });
  }
  return out;
}

// --- Second source: real names from bundled sample projects in docs/samples ---

function generateRound6SampleBoardsCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  const leads = ['', 'add ', 'create ', 'set up ', 'setup '];
  const underWords = ['under', 'fed by', 'fed from', 'from'];

  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 5);

    if (mode === 0) {
      // 2 groups under distinct real sample board tags
      const p1 = pick(SAMPLE_PARENT_TAGS, rng);
      const p2 = pick(SAMPLE_PARENT_TAGS, rng);
      const c1 = pick(['DB', 'SMDB', 'MCC'], rng);
      const c2 = pick(['DB', 'EDB', 'MCC', 'EMCC'], rng);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const j = pick([' and ', ', ', ', and '], rng);
      out.push(
        `${lead}${formatR6BoardCount(n1, c1, rng)} ${pick(underWords, rng)} ${p1}${j}${formatR6BoardCount(n2, c2, rng)} ${pick(underWords, rng)} ${p2}`,
      );
    } else if (mode === 1) {
      // 3 groups under real sample board tags
      const p1 = pick(SAMPLE_PARENT_TAGS, rng);
      const p2 = pick(SAMPLE_PARENT_TAGS, rng);
      const p3 = pick(SAMPLE_PARENT_TAGS, rng);
      const n1 = 1 + Math.floor(rng() * 4);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 3);
      out.push(
        `${lead}${formatR6BoardCount(n1, 'DB', rng)} under ${p1}, ${formatR6BoardCount(n2, 'MCC', rng)} under ${p2} and ${formatR6BoardCount(n3, 'EDB', rng)} under ${p3}`,
      );
    } else if (mode === 2) {
      // Per-parent with real sample board tag ("each SMDB-GF feeds 4 DBs" / "3 DBs per SMDB-A")
      const p = pick(SAMPLE_PARENT_TAGS, rng);
      const c = pick(['DB', 'EDB', 'MCC', 'SMDB'], rng);
      const n = 1 + Math.floor(rng() * 6);
      if (rng() < 0.5) {
        out.push(`${lead}each ${p} ${pick(['feeds', 'has', 'with'], rng)} ${formatR6BoardCount(n, c, rng)}`);
      } else {
        out.push(`${lead}${formatR6BoardCount(n, c, rng)} per ${p}`);
      }
    } else if (mode === 3) {
      // Parent feeding 2 child types + extra group under real sample tag
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const sampleTag = pick(SAMPLE_PARENT_TAGS, rng);
      const nP = 1 + Math.floor(rng() * 2);
      const n1 = 1 + Math.floor(rng() * 4);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 4);
      out.push(
        `${lead}${formatR6BoardCount(nP, p, rng)} feeding ${formatR6BoardCount(n1, c1, rng)}, ${formatR6BoardCount(n2, c2, rng)} and ${formatR6BoardCount(n3, 'DB', rng)} under ${sampleTag}`,
      );
    } else {
      // 1 group under real sample tag with floor clause
      const p = pick(SAMPLE_PARENT_TAGS, rng);
      const c = pick(['DB', 'EDB', 'MCC', 'SMDB'], rng);
      const n = 1 + Math.floor(rng() * 6);
      const floorTail = rng() < 0.5 ? ` ${pick(R2_FLOOR_CLAUSES, rng)}` : '';
      out.push(
        `${lead}${formatR6BoardCount(n, c, rng)} ${pick(underWords, rng)} ${p}${floorTail}`.replace(/\s+,/g, ','),
      );
    }
  }
  return out;
}

function generateRound6SampleBoardsLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const leads = ['', 'add ', 'ad ', 'mk ', 'crt ', 'pls add ', 'setup '];
  const looseUnder = ['under', 'undr', 'fed by', 'from'];
  const looseJoin = [' and ', ' + ', ' & ', ' plus ', ', plus '];

  for (let i = 0; i < count; i++) {
    const lead = pick(leads, rng);
    const mode = Math.floor(rng() * 3);

    if (mode === 0) {
      const p1 = pick(SAMPLE_PARENT_TAGS, rng);
      const p2 = pick(SAMPLE_PARENT_TAGS, rng);
      const c1 = pick(['DB', 'SMDB', 'MCC'], rng);
      const c2 = pick(['DB', 'EDB', 'MCC'], rng);
      const n1 = 1 + Math.floor(rng() * 5);
      const n2 = 1 + Math.floor(rng() * 5);
      const cleanText = `${n1} ${c1}${n1 > 1 ? 's' : ''} under ${p1} and ${n2} ${c2}${n2 > 1 ? 's' : ''} under ${p2}`;
      const text =
        `${lead}${formatR6LooseBoardCount(n1, c1, rng)} ${pick(looseUnder, rng)} ${p1.toLowerCase()}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n2, c2, rng)} ${pick(looseUnder, rng)} ${p2.toLowerCase()}`.trim();
      out.push({ cleanText, text });
    } else if (mode === 1) {
      const p = pick(SAMPLE_PARENT_TAGS, rng);
      const c = pick(['DB', 'EDB', 'MCC'], rng);
      const n = 1 + Math.floor(rng() * 6);
      const cleanText = `each ${p} feeds ${n} ${c}${n > 1 ? 's' : ''}`;
      const text =
        `${lead}each ${p.toLowerCase()} ${pick(['feeds', 'feedng', 'w/', 'has'], rng)} ${formatR6LooseBoardCount(n, c, rng)}`.trim();
      out.push({ cleanText, text });
    } else {
      const [p, c1, c2] = pick(R6_FEED_2_COMBOS, rng);
      const sampleTag = pick(SAMPLE_PARENT_TAGS, rng);
      const nP = 1;
      const n1 = 1 + Math.floor(rng() * 4);
      const n2 = 1 + Math.floor(rng() * 4);
      const n3 = 1 + Math.floor(rng() * 4);
      const cleanText = `${nP} ${p} feeding ${n1} ${c1}${n1 > 1 ? 's' : ''}, ${n2} ${c2}${n2 > 1 ? 's' : ''} and ${n3} DB${n3 > 1 ? 's' : ''} under ${sampleTag}`;
      const text =
        `${lead}${formatR6LooseBoardCount(nP, p, rng)} ${pick(['feeding', 'feedng', '->'], rng)} ${formatR6LooseBoardCount(n1, c1, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n2, c2, rng)}${pick(looseJoin, rng)}${formatR6LooseBoardCount(n3, 'DB', rng)} ${pick(looseUnder, rng)} ${sampleTag.toLowerCase()}`.trim();
      out.push({ cleanText, text });
    }
  }
  return out;
}

function generateRound6SampleGotoCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const verb = pick(R6_GOTO_VERBS, rng);
    const [, viewPhrase] = pick(R6_VIEW_CLEAN_TO_LOOSE, rng);
    const mode = Math.floor(rng() * 6);

    if (mode === 0) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      out.push(`${verb} ${place} ${viewPhrase}`);
    } else if (mode === 1) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      const prep = pick(['for', 'of', 'in'], rng);
      out.push(`${verb} ${viewPhrase} ${prep} ${place}`);
    } else if (mode === 2) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      out.push(`${verb} ${place}`);
    } else if (mode === 3) {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      out.push(`${verb} ${tag} ${viewPhrase}`);
    } else if (mode === 4) {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      const prep = pick(['for', 'of'], rng);
      out.push(`${verb} ${viewPhrase} ${prep} ${tag}`);
    } else {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      out.push(`${verb} ${tag}`);
    }
  }
  return out;
}

function generateRound6SampleGotoLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  for (let i = 0; i < count; i++) {
    const looseVerb = pick(R6_GOTO_LOOSE_VERBS, rng);
    const [cleanViewKey, , looseViewForms] = pick(R6_VIEW_CLEAN_TO_LOOSE, rng);
    const looseView = pick(looseViewForms, rng);
    const mode = Math.floor(rng() * 6);

    if (mode === 0) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      out.push({
        cleanText: `open ${place} ${cleanViewKey}`,
        text: `${looseVerb} ${place} ${looseView}`,
      });
    } else if (mode === 1) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      const prep = pick(['for', 'of', 'in'], rng);
      out.push({
        cleanText: `open ${cleanViewKey} for ${place}`,
        text: `${looseVerb} ${looseView} ${prep} ${place}`,
      });
    } else if (mode === 2) {
      const place = pick(SAMPLE_GOTO_PLACES, rng);
      out.push({
        cleanText: `open ${place}`,
        text: `${looseVerb} ${place}`,
      });
    } else if (mode === 3) {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      out.push({
        cleanText: `open ${tag} ${cleanViewKey}`,
        text: `${looseVerb} ${tag.toLowerCase()} ${looseView}`,
      });
    } else if (mode === 4) {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      const prep = pick(['for', 'of'], rng);
      out.push({
        cleanText: `show ${cleanViewKey} for ${tag}`,
        text: `${looseVerb} ${looseView} ${prep} ${tag}`,
      });
    } else {
      const tag = pick(SAMPLE_BOARD_TAGS, rng);
      out.push({
        cleanText: `open ${tag}`,
        text: `${looseVerb} ${tag.toLowerCase()}`,
      });
    }
  }
  return out;
}

function generateRound6SampleBuildingCandidates(rng: () => number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const bldg = pick(SAMPLE_BUILDING_NAMES, rng);
    const { clean } = makeR6MixedOrderLevels(rng);
    const parts = clean.split(', ');
    const mixedOrder = shuffleCopy(parts, rng).join(pick([', ', ' and ', ', '], rng));
    const verb = pick(['', 'add ', 'create ', 'new ', 'set up ', 'setup '], rng);
    const conn = pick(['with', 'has', 'levels', 'levels:', 'floors', 'floors:'], rng);
    out.push(`${verb}${bldg} ${conn} ${mixedOrder}`);
  }
  return out;
}

function generateRound6SampleBuildingLoosePairs(rng: () => number, count: number): LoosePair[] {
  const out: LoosePair[] = [];
  const abbrevVerbs = ['ad ', 'mk ', 'crt ', 'add ', 'create ', 'setup ', 'pls ad ', 'pls mk ', 'pls crt ', ''];
  const connectors = [
    'w/',
    'w/ levels',
    'w/ floors',
    'with',
    'wth',
    'having',
    'havng',
    'having levels',
    'levels',
    'levls',
    'lvls:',
    'floors',
    'flors',
    'flrs:',
  ];

  for (let i = 0; i < count; i++) {
    const bldg = pick(SAMPLE_BUILDING_NAMES, rng);
    const { clean, mixed } = makeR6MixedOrderLevels(rng);
    const verb = pick(abbrevVerbs, rng);
    const conn = pick(connectors, rng);
    const text = `${verb}${bldg} ${conn} ${mixed}`.replace(/\s{2,}/g, ' ').trim();
    out.push({ cleanText: `add ${bldg} with ${clean}`, text });
  }
  return out;
}

export function generateRound6ClassCandidates(cls: string, rng: () => number): string[] {
  switch (cls) {
    case 'setup.boards':
      return generateRound6BoardsCandidates(rng, 4500);
    case 'goto':
      return generateRound6GotoCandidates(rng, 4000);
    case 'setup.building':
      return generateRound6BuildingCandidates(rng, 3500);
    default:
      return [];
  }
}

export function generateRound6LoosePairs(cls: string, rng: () => number): LoosePair[] {
  switch (cls) {
    case 'setup.boards':
      return generateRound6BoardsLoosePairs(rng, 3500);
    case 'goto':
      return generateRound6GotoLoosePairs(rng, 3000);
    case 'setup.building':
      return generateRound6BuildingLoosePairs(rng, 3000);
    default:
      return [];
  }
}

export function generateRound6SampleClassCandidates(cls: string, rng: () => number): string[] {
  switch (cls) {
    case 'setup.boards':
      return generateRound6SampleBoardsCandidates(rng, 3000);
    case 'goto':
      return generateRound6SampleGotoCandidates(rng, 3000);
    case 'setup.building':
      return generateRound6SampleBuildingCandidates(rng, 2500);
    default:
      return [];
  }
}

export function generateRound6SampleLoosePairs(cls: string, rng: () => number): LoosePair[] {
  switch (cls) {
    case 'setup.boards':
      return generateRound6SampleBoardsLoosePairs(rng, 2500);
    case 'goto':
      return generateRound6SampleGotoLoosePairs(rng, 2500);
    case 'setup.building':
      return generateRound6SampleBuildingLoosePairs(rng, 2500);
    default:
      return [];
  }
}



