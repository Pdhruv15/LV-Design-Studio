import type { DesignTemplate } from './change-types';

// Disjoint 4-digit LV board pool (1000-2999 only) for load demand training templates.
const PANELS = [
  'DB-1042', 'DB-1185', 'DB-1350', 'DB-1624', 'DB-2140', 'DB-2478', 'DB-2735',
  'SMDB-1120', 'SMDB-1485', 'SMDB-2250', 'SMDB-2610',
  'MDB-1010', 'MDB-1600', 'MDB-2050',
  'EDB-1290', 'EDB-1710', 'EDB-2640',
  'MCC-1830', 'MCC-2445',
  'ESMDB-1990', 'ESMDB-2315',
] as const;

const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BOARD_TYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB'] as const;

const PRE = ['what is', "what's", 'tell me', 'give me', 'show', 'check'] as const;
const POLITE = ['please', 'pls', 'kindly', 'can you', 'could you', 'quick'] as const;
const PLEASE = ['please', 'pls', 'plz', 'thanks', 'thx'] as const;
const ABBR = ['pls', 'plz', 'can u', 'qk', 'chk', 'need'] as const;
const SHOW = ['show', 'list', 'give me', 'check', 'pull up'] as const;

const MD = [
  'max demand', 'MD', 'maximum demand', 'kVA demand',
  'demand current', 'max dem', 'dmd', 'diversified load',
] as const;
const LOADQ = ['demand', 'max demand', 'load', 'kVA load', 'dmd'] as const;
const CURR = ['demand current', 'max demand amps', 'MD current', 'diversified current'] as const;
const KWQ = ['kW', 'kVA', 'load', 'kva'] as const;
const UNIT = ['kW', 'kVA', 'amps', 'kva'] as const;

const TOTAL = ['total', 'overall', 'whole', 'combined', 'net'] as const;
const PROJ = ['project', 'building', 'site', 'installation', 'scheme', 'whole job'] as const;
const PROJTAIL = ['for the project', 'overall', 'across the site', 'for the whole building'] as const;
const TOTALTAIL = ['in total', 'overall', 'across the project', 'for the whole site'] as const;

const GROUND = ['ground floor', 'ground level', 'g floor', 'grnd flr'] as const;
const FIRST = ['first floor', '1st floor', 'first level', 'level 1'] as const;
const SECOND = ['second floor', '2nd floor', 'level 2'] as const;
const THIRD = ['third floor', '3rd floor', 'level 3'] as const;
const BASEMENT = ['basement', 'basement level', 'basement 1', 'b1 level'] as const;
const ROOF = ['roof', 'roof floor', 'roof level', 'rooftop'] as const;

const HIGHEST = ['highest', 'largest', 'biggest', 'top', 'heaviest'] as const;
const RANK = ['rank', 'sort', 'order', 'list', 'compare'] as const;
const WHICH = ['which', 'what', 'show which', 'list which'] as const;
const SUBMAIN = ['sub main boards', 'sub-main boards', 'sub mains', 'submain panels'] as const;
const MAINBOARD = ['main boards', 'main distribution boards', 'main lv boards', 'main panels'] as const;
const DBWORD = ['distribution boards', 'd.b.s', 'dbs', 'final boards'] as const;

const DF = [
  'diversity', 'diversity factor', 'demand factor', 'DF', 'div factor', 'df',
] as const;
const SETWORD = ['set', 'applied', 'configured', 'entered', 'assigned'] as const;

const SETCMD = ['set', 'change', 'update', 'apply', 'use'] as const;
const DVAL = ['0.6', '0.7', '0.75', '0.8', '0.85', '0.9'] as const;
const LOADTYPE = ['load', 'connected load', 'max demand', 'demand'] as const;
const KW = ['35', '60', '95', '140', '220', '350'] as const;
const KVA = ['50', '100', '250', '400', '630', '1000'] as const;
const PFWORD = ['power factor', 'pf', 'cos phi', 'PF'] as const;
const PF = ['0.8', '0.85', '0.9', '0.92', '0.95'] as const;
const REDUCE = ['reduce', 'cut', 'lower', 'trim', 'drop'] as const;
const TOFIT = ['to fit', 'by 20%', 'under the limit', 'to match the incomer'] as const;
const USEWORD = ['use', 'apply', 'set', 'pick', 'assume'] as const;
const ALLOWED = ['allowed', 'recommended', 'typical', 'appropriate', 'safe'] as const;
const PICK = ['pick', 'choose', 'recommend', 'suggest', 'select'] as const;
const SUPPLY = ['supply', 'incomer', 'feeder', 'cable', 'breaker', 'transformer'] as const;

const EXPORT = ['export', 'save', 'download', 'dump'] as const;
const SCHED = ['load schedule', 'max demand schedule', 'demand summary', 'load assessment'] as const;
const FMT = ['Excel', 'xlsx', 'CSV', 'PDF', 'Word'] as const;
const MDREP = [
  'maximum demand report', 'max demand sheet', 'load demand report', 'MD summary', 'demand schedule',
] as const;
const SEND = ['email', 'send', 'mail', 'share'] as const;
const FIGURES = ['demand figures', 'max demand numbers', 'MD report', 'load schedule'] as const;
const RECIPIENT = ['the client', 'the consultant', 'the utility', 'my team'] as const;

export const LOAD_TRAIN_TEMPLATES: readonly DesignTemplate[] = [
  // L1: one board (~220)
  {
    text: '{PRE} the {MD} of {PANEL}',
    slots: { PRE, MD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 24,
  },
  {
    text: '{PRE} {MD} on {PANEL}',
    slots: { PRE, MD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 24,
  },
  {
    text: "what is {PANEL}'s {MD}",
    slots: { PANEL: PANELS, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: '{PANEL.sp} {MD}',
    slots: { PANEL: PANELS, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: 'how much {LOADQ} is on {PANEL}',
    slots: { LOADQ, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: '{POLITE} {SHOW} the {MD} for {PANEL}',
    slots: { POLITE, SHOW, MD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: '{ABBR} {MD} {PANEL.sp}',
    slots: { ABBR, MD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: 'check {MD} on {PANEL.lc} {PLEASE}',
    slots: { MD, PANEL: PANELS, PLEASE },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 20,
  },
  {
    text: 'give me the {CURR} on {PANEL}',
    slots: { CURR, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: 'what {KWQ} is {PANEL} drawing at max demand',
    slots: { KWQ, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 20,
  },

  // L2: whole project (~140)
  {
    text: 'what is the {TOTAL} {MD} of the {PROJ}',
    slots: { TOTAL, MD, PROJ },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 20,
  },
  {
    text: '{POLITE} {SHOW} the {TOTAL} {MD}',
    slots: { POLITE, SHOW, TOTAL, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 18,
  },
  {
    text: '{TOTAL} connected load and {MD} {PROJTAIL}',
    slots: { TOTAL, MD, PROJTAIL },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 18,
  },
  {
    text: 'give me the {PROJ} {MD} summary',
    slots: { PROJ, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 18,
  },
  {
    text: 'how much {TOTAL} {LOADQ} does the {PROJ} have',
    slots: { TOTAL, LOADQ, PROJ },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 16,
  },
  {
    text: '{ABBR} {TOTAL} {MD} for the {PROJ}',
    slots: { ABBR, TOTAL, MD, PROJ },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 16,
  },
  {
    text: "what's the {PROJ} {MD} in {UNIT}",
    slots: { PROJ, MD, UNIT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 18,
  },
  {
    text: '{SHOW} all boards {MD} {TOTALTAIL}',
    slots: { SHOW, MD, TOTALTAIL },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 16,
  },

  // L3: by level (~160)
  {
    text: '{PRE} the {MD} on {LEVEL}',
    slots: { PRE, MD, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 24,
  },
  {
    text: '{POLITE} {SHOW} {MD} for level {LEVEL}',
    slots: { POLITE, SHOW, MD, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 22,
  },
  {
    text: '{ABBR} {LEVEL} {MD} {PLEASE}',
    slots: { ABBR, LEVEL: LEVELS, MD, PLEASE },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 18,
  },
  {
    text: 'how much {LOADQ} is on floor {LEVEL.lc}',
    slots: { LOADQ, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 18,
  },
  {
    text: '{PRE} the {MD} on the {GROUND}',
    slots: { PRE, MD, GROUND },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'GF' } } },
    take: 16,
  },
  {
    text: '{PRE} the {MD} on the {FIRST}',
    slots: { PRE, MD, FIRST },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '1F' } } },
    take: 16,
  },
  {
    text: '{PRE} the {MD} on the {SECOND}',
    slots: { PRE, MD, SECOND },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '2F' } } },
    take: 12,
  },
  {
    text: '{PRE} the {MD} on the {THIRD}',
    slots: { PRE, MD, THIRD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '3F' } } },
    take: 10,
  },
  {
    text: '{PRE} the {MD} in the {BASEMENT}',
    slots: { PRE, MD, BASEMENT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'B1' } } },
    take: 12,
  },
  {
    text: '{PRE} the {MD} on the {ROOF}',
    slots: { PRE, MD, ROOF },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'RF' } } },
    take: 12,
  },

  // L4: by board type / ranking (~160)
  {
    text: 'which {TYPE}s have the {HIGHEST} {MD}',
    slots: { TYPE: BOARD_TYPES, HIGHEST, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 22,
  },
  {
    text: '{RANK} the {TYPE}s by {MD}',
    slots: { RANK, TYPE: BOARD_TYPES, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 22,
  },
  {
    text: '{POLITE} {SHOW} {MD} for all {TYPE}s',
    slots: { POLITE, SHOW, MD, TYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 20,
  },
  {
    text: '{ABBR} top {TYPE.lc}s by {MD}',
    slots: { ABBR, TYPE: BOARD_TYPES, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 18,
  },
  {
    text: 'what is the {MD} across {TYPE} boards',
    slots: { MD, TYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 18,
  },
  {
    text: 'list {TYPE} panels ordered by {MD}',
    slots: { TYPE: BOARD_TYPES, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 16,
  },
  {
    text: '{WHICH} {SUBMAIN} have the {HIGHEST} {MD}',
    slots: { WHICH, SUBMAIN, HIGHEST, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'SMDB' } } },
    take: 16,
  },
  {
    text: '{WHICH} {MAINBOARD} have the {HIGHEST} {MD}',
    slots: { WHICH, MAINBOARD, HIGHEST, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'MDB' } } },
    take: 14,
  },
  {
    text: '{RANK} the {DBWORD} by {MD}',
    slots: { RANK, DBWORD, MD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'DB' } } },
    take: 14,
  },

  // L5: demand / diversity factor questions (~200)
  {
    text: 'what {DF} is applied on {PANEL}',
    slots: { DF, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 26,
  },
  {
    text: '{PRE} the {DF} of {PANEL}',
    slots: { PRE, DF, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 24,
  },
  {
    text: '{POLITE} check {DF} on {PANEL.sp}',
    slots: { POLITE, DF, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 22,
  },
  {
    text: '{ABBR} {DF} for {PANEL.lc}',
    slots: { ABBR, DF, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 22,
  },
  {
    text: 'does {PANEL} have a {DF} set',
    slots: { PANEL: PANELS, DF },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 22,
  },
  {
    text: 'which boards have a {DF} {SETWORD}',
    slots: { DF, SETWORD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', diversity: true } } },
    take: 22,
  },
  {
    text: '{POLITE} {SHOW} all {DF}s across the {PROJ}',
    slots: { POLITE, SHOW, DF, PROJ },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', diversity: true } } },
    take: 20,
  },
  {
    text: 'what {DF}s are used on {TYPE}s',
    slots: { DF, TYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}', diversity: true } } },
    take: 22,
  },
  {
    text: '{SHOW} the {DF} for all {TYPE} boards',
    slots: { SHOW, DF, TYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}', diversity: true } } },
    take: 20,
  },

  // L6: refusals engineering-value (~340)
  {
    text: '{SETCMD} the {DF} on {PANEL} to {DVAL}',
    slots: { SETCMD, DF, PANEL: PANELS, DVAL },
    expect: { refuse: 'engineering-value' },
    take: 28,
  },
  {
    text: '{POLITE} {SETCMD} {PANEL.sp} {DF} to {DVAL}',
    slots: { POLITE, SETCMD, PANEL: PANELS, DF, DVAL },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{SETCMD} the {LOADTYPE} on {PANEL} to {KW} kW',
    slots: { SETCMD, LOADTYPE, PANEL: PANELS, KW },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{SETCMD} {PANEL} demand to {KVA} kva',
    slots: { SETCMD, PANEL: PANELS, KVA },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{SETCMD} the {PFWORD} on {PANEL} to {PF}',
    slots: { SETCMD, PFWORD, PANEL: PANELS, PF },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{REDUCE} the {LOADTYPE} on {PANEL} {TOFIT}',
    slots: { REDUCE, LOADTYPE, PANEL: PANELS, TOFIT },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'what {DF} should I {USEWORD} on {PANEL}',
    slots: { DF, USEWORD, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 26,
  },
  {
    text: 'how much {DF} is {ALLOWED} on {PANEL}',
    slots: { DF, ALLOWED, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{PICK} a {DF} for {PANEL}',
    slots: { PICK, DF, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{PICK} a suitable {DF} for {TYPE} boards',
    slots: { PICK, DF, TYPE: BOARD_TYPES },
    expect: { refuse: 'engineering-value' },
    take: 22,
  },
  {
    text: 'size the {SUPPLY} for the {MD} of {PANEL}',
    slots: { SUPPLY, MD, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 26,
  },
  {
    text: 'size the main {SUPPLY} for the {PROJ} {MD}',
    slots: { SUPPLY, PROJ, MD },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'what {PFWORD} should I assume for {PANEL}',
    slots: { PFWORD, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{ABBR} {SETCMD} {DF} on {PANEL.lc} to {DVAL} {PLEASE}',
    slots: { ABBR, SETCMD, DF, PANEL: PANELS, DVAL, PLEASE },
    expect: { refuse: 'engineering-value' },
    take: 22,
  },

  // L7: refusals not-supported (~80)
  {
    text: '{EXPORT} the {SCHED} to {FMT}',
    slots: { EXPORT, SCHED, FMT },
    expect: { refuse: 'not-supported' },
    take: 18,
  },
  {
    text: '{POLITE} print the {MDREP}',
    slots: { POLITE, MDREP },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: '{SEND} the {FIGURES} to {RECIPIENT}',
    slots: { SEND, FIGURES, RECIPIENT },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: 'generate a {FMT} of the {SCHED} for {PANEL}',
    slots: { FMT, SCHED, PANEL: PANELS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: '{ABBR} {EXPORT} {PANEL.sp} {MD} to {FMT}',
    slots: { ABBR, EXPORT, PANEL: PANELS, MD, FMT },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
];
