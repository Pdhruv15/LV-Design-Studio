import type { DesignTemplate } from './change-types';

// Unseen load-demand templates: 4-digit panel tags in 5000-6999 only.
const PANELS = [
  'DB-5014', 'DB-5238', 'DB-5691', 'DB-6142', 'DB-6485', 'DB-6819',
  'SMDB-5120', 'SMDB-5745', 'SMDB-6310',
  'MDB-5005', 'MDB-6200',
  'EDB-5390', 'EDB-6540',
  'MCC-5880', 'MCC-6715',
  'ESMDB-5460', 'ESMDB-6925',
] as const;

const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BTYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB'] as const;

const PRE = ['chk', 'show', 'giv', 'need', 'pls chk', 'plz show'] as const;
const MD = ['md', 'max dem', 'kva dmd', 'dmd amps', 'max demand'] as const;
const PREP = ['on', 'for', 'of', 'at'] as const;
const DFW = ['df', 'div', 'dem factor', 'diversity', 'div factor'] as const;
const DFVAL = ['0.6', '0.65', '0.7', '0.75', '0.8', '0.85'] as const;
const AMPS = ['100', '160', '250', '400', '630', '800'] as const;
const NUMS = ['45', '80', '120', '180', '250', '400'] as const;
const POL = ['pls', 'plz', 'now', 'asap'] as const;
const MREP = ['load sched', 'max dem report', 'md sheet', 'dmd summary'] as const;

export const FRESH7_TEMPLATES: readonly DesignTemplate[] = [
  // L1: one board
  {
    text: '{PRE} {MD} {PREP} {PANEL}',
    slots: { PRE, MD, PREP, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 4,
  },
  {
    text: '{PANEL.sp} {MD} {TAIL}',
    slots: { PANEL: PANELS, MD, TAIL: ['pls', 'plz', '?', 'nw'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 4,
  },
  {
    text: '{QPRE} {PANEL.lc} {MD}',
    slots: { QPRE: ['wats', 'whats', 'get', 'pull'], PANEL: PANELS, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 4,
  },

  // L2: whole project
  {
    text: '{PRE} {TOT} {MD} {PROJ}',
    slots: {
      PRE,
      TOT: ['total', 'overall', 'full', 'net'],
      MD,
      PROJ: ['proj', 'site', 'job', 'building'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 4,
  },
  {
    text: '{TOT} {CONN} {POL}',
    slots: {
      TOT: ['total', 'overall', 'site'],
      CONN: ['conn load n md', 'connected kw & dmd', 'load and max dem'],
      POL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 3,
  },

  // L3: by level
  {
    text: '{PRE} {MD} {PREP} {LEVEL}',
    slots: { PRE, MD, PREP, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 4,
  },
  {
    text: '{PRE} {MD} {GFW}',
    slots: { PRE, MD, GFW: ['ground flr', 'gnd lvl', 'on g/f', 'ground floor'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'GF' } } },
    take: 3,
  },
  {
    text: '{PRE} {MD} {BSMTW}',
    slots: { PRE, MD, BSMTW: ['bsmt', 'basemnt lvl', 'on basement flr', 'bsmt lvl'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'B1' } } },
    take: 2,
  },
  {
    text: '{PRE} {MD} {ROOFW}',
    slots: { PRE, MD, ROOFW: ['roof flr', 'rooftop', 'on r/f', 'roof lvl'] },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'RF' } } },
    take: 2,
  },

  // L4: by board type / ranking
  {
    text: '{RANK} {BTYPE}s by {MD}',
    slots: { RANK: ['rank', 'sort', 'top', 'order'], BTYPE: BTYPES, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{BTYPE}' } } },
    take: 4,
  },
  {
    text: '{WHICH} {SUBW} {HIGH}',
    slots: {
      WHICH: ['which', 'wat', 'chk which'],
      SUBW: ['sub main', 'sub-main', 'submain brd', 'smdb'],
      HIGH: ['has highest md', 'got top max dem', 'tops kva dmd'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'SMDB' } } },
    take: 3,
  },
  {
    text: '{RANK} {MAINW} by {MD}',
    slots: { RANK: ['rank', 'sort', 'top'], MAINW: ['main brds', 'main boards', 'main lv brds', 'mdbs'], MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'MDB' } } },
    take: 2,
  },
  {
    text: '{WHICH} {DBW} {HIGH}',
    slots: {
      WHICH: ['which', 'wat', 'chk which'],
      DBW: ['d.b.', 'd.b. brd', 'dist brd', 'db'],
      HIGH: ['has highest md', 'got max dmd', 'tops kva dmd'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'DB' } } },
    take: 2,
  },

  // L5: demand / diversity factor questions
  {
    text: '{PRE} {DFW} {PREP} {PANEL}',
    slots: { PRE, DFW, PREP, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 4,
  },
  {
    text: '{WHICHB} {DFW} set',
    slots: {
      WHICHB: ['which brds hv', 'wat panels got', 'list boards w/', 'show brds with'],
      DFW,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', diversity: true } } },
    take: 4,
  },
  {
    text: '{PRE} {DFW} {PREP} {BTYPE}s',
    slots: { PRE, DFW, PREP, BTYPE: BTYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{BTYPE}', diversity: true } } },
    take: 3,
  },

  // L6: refusals (engineering-value)
  {
    text: '{SETV} {DFW} on {PANEL} to {DFVAL}',
    slots: { SETV: ['set', 'chg', 'apply', 'use'], DFW, PANEL: PANELS, DFVAL },
    expect: { refuse: 'engineering-value' },
    take: 4,
  },
  {
    text: '{MODV} {LUNIT} on {PANEL.sp} to {NUM}',
    slots: {
      MODV: ['set', 'chg', 'bump', 'drop'],
      LUNIT: ['kw', 'kva', 'load', 'pf'],
      PANEL: PANELS,
      NUM: NUMS,
    },
    expect: { refuse: 'engineering-value' },
    take: 4,
  },
  {
    text: '{REDV} {MD} on {PANEL} to fit {AMPS}A',
    slots: { REDV: ['cut', 'trim', 'reduce', 'lower'], MD, PANEL: PANELS, AMPS },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: '{SIZEV} {SUPP} for {PANEL.lc} {MD}',
    slots: {
      SIZEV: ['size', 'pick', 'select'],
      SUPP: ['supply', 'incomer', 'feeder cable', 'breaker'],
      PANEL: PANELS,
      MD,
    },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: '{ASKC} {DFW} {FORU} {PANEL}',
    slots: {
      ASKC: ['wat', 'what', 'which'],
      DFW,
      FORU: ['shd i use on', 'to apply on', 'should we use for'],
      PANEL: PANELS,
    },
    expect: { refuse: 'engineering-value' },
    take: 4,
  },
  {
    text: '{PICKV} {DFW} for {BTYPE}s',
    slots: { PICKV: ['pick a', 'suggest', 'recommend', 'choose a'], DFW, BTYPE: BTYPES },
    expect: { refuse: 'engineering-value' },
    take: 4,
  },
  {
    text: '{ALLOWQ} {DFW} {ALLOWT} {PANEL}',
    slots: {
      ALLOWQ: ['how much', 'hw much', 'wat max'],
      DFW,
      ALLOWT: ['is allowed on', 'allowed for', 'can i assume on'],
      PANEL: PANELS,
    },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },

  // L7: refusals (not-supported)
  {
    text: '{EXPV} {MREP} to {FMT}',
    slots: { EXPV: ['export', 'dump', 'save'], MREP, FMT: ['xls', 'excel', 'csv', 'pdf'] },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
  {
    text: '{PRTV} {MREP} {POL}',
    slots: { PRTV: ['print', 'print out', 'hardcopy', 'plot'], MREP, POL },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
  {
    text: '{SENDV} {MREP} to {RECIP}',
    slots: {
      SENDV: ['email', 'mail', 'send', 'share'],
      MREP,
      RECIP: ['client', 'pm', 'site team', 'consultant'],
    },
    expect: { refuse: 'not-supported' },
    take: 3,
  },
];
