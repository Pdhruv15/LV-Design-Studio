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
