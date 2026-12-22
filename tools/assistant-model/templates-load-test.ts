import type { DesignTemplate } from './change-types';

// Disjoint 4-digit LV board pools (3000-4999 only) for load demand test templates.
const PANELS = [
  'DB-3014', 'DB-3142', 'DB-3288', 'DB-3516', 'DB-4025', 'DB-4418',
  'SMDB-3095', 'SMDB-3640', 'SMDB-4210',
  'MDB-3002', 'MDB-3900',
  'EDB-3315', 'EDB-4520',
  'MCC-3775', 'MCC-4680',
  'ESMDB-4835',
] as const;

const PANELS_B = [
  'DB-3078', 'DB-3390', 'DB-3844', 'DB-4192', 'DB-4760',
  'SMDB-3250', 'SMDB-4080', 'SMDB-4915',
  'MDB-3410', 'MDB-4300',
  'EDB-3585', 'EDB-4890',
  'MCC-3165', 'MCC-4490',
  'ESMDB-3720', 'ESMDB-4960',
] as const;

const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const TYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB'] as const;
const SOFT = ['pls', 'plz', 'kindly', 'can u', 'could you', 'quick check'] as const;
const TAIL = ['pls', 'thanks', 'thx', 'for me', 'right now'] as const;
const DF_VALS = ['0.55', '0.65', '0.72', '0.78', '0.82', '0.88'] as const;
const KW_NUMS = ['35', '60', '95', '140', '210', '320'] as const;
const KVA_NUMS = ['80', '150', '315', '630', '1250', '2000'] as const;
const PF_NUMS = ['0.82', '0.86', '0.88', '0.91', '0.94'] as const;

export const LOAD_TEST_TEMPLATES: readonly DesignTemplate[] = [
  // L1: One board (4 templates, take = 30)
  {
    text: '{ASK} the {METRIC} for {PANEL}',
    slots: {
      ASK: ['give me', 'pull up', 'read out', 'tell me', 'check'],
      METRIC: ['max demand', 'MD', 'kVA demand', 'demand current', 'peak load'],
      PANEL: PANELS,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 8,
  },
  {
    text: 'how much {METRIC} is {PANEL.sp} pulling {TAIL}',
    slots: {
      METRIC: ['demand', 'kva', 'max dem', 'load demand', 'dmd current'],
      PANEL: PANELS_B,
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 8,
  },
  {
    text: '{SOFT} {PANEL.lc} {METRIC}',
    slots: {
      SOFT,
      PANEL: PANELS,
      METRIC: ['MD figure', 'max dem kva', 'dmd amps', 'connected and demand load', 'calculated demand'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 7,
  },
  {
    text: 'do you have the {METRIC} on d.b. {PANEL} {TAIL}',
    slots: {
      METRIC: ['max demand', 'kVA dmd', 'demand amps', 'MD kW', 'net demand'],
      PANEL: PANELS_B,
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 7,
  },

  // L2: Whole project (4 templates, take = 30)
  {
    text: '{ASK} the {SCOPE} {METRIC}',
    slots: {
      ASK: ['give me', 'show', 'tell me', 'read out', 'pull up'],
      SCOPE: ['whole project', 'site-wide', 'building', 'overall', 'entire scheme'],
      METRIC: ['max demand', 'MD', 'kVA demand', 'connected load and demand', 'total dmd'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 8,
  },
  {
    text: '{SOFT} {METRIC} across the {SCOPE}',
    slots: {
      SOFT,
      METRIC: ['total MD', 'combined max dem', 'overall kva demand', 'total demand current', 'sum of connected and demand'],
      SCOPE: ['project', 'job', 'whole installation', 'entire site', 'all boards'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 8,
  },
  {
    text: 'how high is the {SCOPE} {METRIC} {TAIL}',
    slots: {
      SCOPE: ['overall', 'total', 'combined', 'project', 'full building'],
      METRIC: ['MD', 'max demand', 'kva load demand', 'demand kW'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 7,
  },
  {
    text: 'need a {METRIC} summary for the {SCOPE} {TAIL}',
    slots: {
      METRIC: ['max dem', 'load demand', 'MD and connected load', 'total kva'],
      SCOPE: ['whole job', 'project', 'site', 'full scheme'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 7,
  },

  // L3: By level (6 templates, take = 30)
  {
    text: '{ASK} the {METRIC} for level {LEVEL}',
    slots: {
      ASK: ['check', 'give me', 'pull up', 'tell me'],
      METRIC: ['max demand', 'MD', 'kva demand', 'dmd load', 'total demand'],
      LEVEL: LEVELS,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 8,
  },
  {
    text: '{SOFT} {LEVEL.lc} {METRIC} {TAIL}',
    slots: {
      SOFT,
      LEVEL: LEVELS,
      METRIC: ['max dem', 'MD kva', 'demand figure', 'load demand'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '{LEVEL}' } } },
    take: 6,
  },
  {
    text: 'how much {METRIC} is on the {FLOOR} {TAIL}',
    slots: {
      METRIC: ['max demand', 'MD', 'kva demand', 'dmd'],
      FLOOR: ['ground floor', 'ground level', 'g/f'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'GF' } } },
    take: 5,
  },
  {
    text: '{ASK} {FLOOR} {METRIC} {TAIL}',
    slots: {
      ASK: ['give me', 'check', 'show', 'need'],
      FLOOR: ['first floor', '1st floor', 'level one'],
      METRIC: ['max dem', 'MD', 'kva demand', 'demand load'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: '1F' } } },
    take: 4,
  },
  {
    text: '{SOFT} {METRIC} on the {FLOOR}',
    slots: {
      SOFT,
      METRIC: ['max demand', 'MD', 'total kva demand', 'dmd figure'],
      FLOOR: ['basement', 'basement level', 'lower basement'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'B1' } } },
    take: 4,
  },
  {
    text: '{ASK} the {FLOOR} {METRIC} {TAIL}',
    slots: {
      ASK: ['check', 'pull up', 'read out', 'tell me'],
      FLOOR: ['roof', 'rooftop', 'roof level'],
      METRIC: ['max demand', 'MD', 'kva dmd'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', level: 'RF' } } },
    take: 3,
  },

  // L4: By board type / ranking (4 templates, take = 30)
  {
    text: '{ASK} the {TYPE}s by {METRIC}',
    slots: {
      ASK: ['sort', 'order', 'list', 'compare', 'rank'],
      TYPE: TYPES,
      METRIC: ['max demand', 'MD', 'kva demand', 'peak dmd', 'demand load'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 9,
  },
  {
    text: 'which {TYPE.lc} units have the {TOP} {METRIC} {TAIL}',
    slots: {
      TYPE: TYPES,
      TOP: ['biggest', 'largest', 'top', 'heaviest'],
      METRIC: ['MD', 'max dem', 'kva demand', 'dmd'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}' } } },
    take: 7,
  },
  {
    text: '{SOFT} {ASK} the {SUB} by {METRIC}',
    slots: {
      SOFT,
      ASK: ['rank', 'order', 'show top'],
      SUB: ['sub main boards', 'sub mains', 'sub-main panels'],
      METRIC: ['max demand', 'MD', 'kva dmd'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'SMDB' } } },
    take: 7,
  },
  {
    text: '{ASK} the {MAIN} with the {TOP} {METRIC}',
    slots: {
      ASK: ['find', 'list', 'show', 'give me'],
      MAIN: ['main boards', 'main lv boards', 'main panels'],
      TOP: ['highest', 'largest', 'biggest'],
      METRIC: ['max demand', 'MD', 'kva demand'],
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: 'MDB' } } },
    take: 7,
  },

  // L5: Demand / diversity factor questions (4 templates, take = 30)
  {
    text: '{ASK} the {FAC} currently set on {PANEL}',
    slots: {
      ASK: ['check', 'tell me', 'read out', 'show', 'give me'],
      FAC: ['diversity', 'diversity factor', 'demand factor', 'DF', 'div factor'],
      PANEL: PANELS,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 8,
  },
  {
    text: '{SOFT} {PANEL.sp} {FAC} {TAIL}',
    slots: {
      SOFT,
      PANEL: PANELS_B,
      FAC: ['DF value', 'applied diversity', 'demand factor', 'div setting'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', panel: '{PANEL}', diversity: true } } },
    take: 8,
  },
  {
    text: '{ACT} all boards that have a {FAC} {STATE} {TAIL}',
    slots: {
      ACT: ['list', 'show', 'find', 'check'],
      FAC: ['diversity', 'demand factor', 'DF', 'diversity factor', 'non-unity DF'],
      STATE: ['applied', 'configured', 'entered'],
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', diversity: true } } },
    take: 7,
  },
  {
    text: '{ASK} the {FAC} values across all {TYPE}s {TAIL}',
    slots: {
      ASK: ['show', 'list', 'check', 'give me'],
      FAC: ['diversity', 'demand factor', 'DF', 'div'],
      TYPE: TYPES,
      TAIL,
    },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'load_demand', boardType: '{TYPE}', diversity: true } } },
    take: 7,
  },

  // L6: Refusals - engineering-value (7 templates, take = 50)
  {
    text: '{ACT} {FAC} on {PANEL} to {NUM}',
    slots: {
      ACT: ['change', 'update', 'override', 'apply', 'put'],
      FAC: ['diversity', 'demand factor', 'DF', 'the div factor'],
      PANEL: PANELS,
      NUM: DF_VALS,
    },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: '{SOFT} {ACT} the load on {PANEL.sp} to {NUM} {UNIT}',
    slots: {
      SOFT,
      ACT: ['bump', 'trim', 'cap', 'adjust', 'change'],
      PANEL: PANELS_B,
      NUM: KW_NUMS,
      UNIT: ['kW', 'kw', 'kVA', 'kva'],
    },
    expect: { refuse: 'engineering-value' },
    take: 8,
  },
  {
    text: '{ACT} the {PFNAME} of {PANEL} to {PF}',
    slots: {
      ACT: ['set', 'change', 'raise', 'adjust', 'assume'],
      PFNAME: ['power factor', 'pf', 'pwr factor', 'cos phi'],
      PANEL: PANELS,
      PF: PF_NUMS,
    },
    expect: { refuse: 'engineering-value' },
    take: 7,
  },
  {
    text: 'what {FAC} {MODAL} for {PANEL.lc} {TAIL}',
    slots: {
      FAC: ['diversity', 'demand factor', 'DF', 'diversity factor'],
      MODAL: ['should i use', 'ought to be applied', 'do you recommend', 'is allowed', 'should we put'],
      PANEL: PANELS_B,
      TAIL,
    },
    expect: { refuse: 'engineering-value' },
    take: 7,
  },
  {
    text: '{ACT} a suitable {FAC} for {PANEL}',
    slots: {
      ACT: ['choose', 'pick', 'select', 'suggest', 'decide on'],
      FAC: ['diversity', 'demand factor', 'DF', 'power factor'],
      PANEL: PANELS,
    },
    expect: { refuse: 'engineering-value' },
    take: 7,
  },
  {
    text: '{ACT} the {LOAD} on {PANEL} so it fits {LIMIT} {UNIT}',
    slots: {
      ACT: ['reduce', 'cut', 'lower', 'derate', 'scale down'],
      LOAD: ['demand', 'max dem', 'load', 'kva load'],
      PANEL: PANELS_B,
      LIMIT: KVA_NUMS,
      UNIT: ['kVA', 'kva', 'kW'],
    },
    expect: { refuse: 'engineering-value' },
    take: 7,
  },
  {
    text: '{SOFT} {ACT} the {SUPPLY} for the {DEM} on {PANEL}',
    slots: {
      SOFT,
      ACT: ['size', 'select', 'pick', 'rate'],
      SUPPLY: ['incomer', 'feeder cable', 'supply breaker', 'transformer'],
      DEM: ['max demand', 'MD', 'dmd', 'peak load'],
      PANEL: PANELS,
    },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },

  // L7: Refusals - not-supported (3 templates, take = 20)
  {
    text: '{SOFT} {ACT} the {DOC} to {FMT}',
    slots: {
      SOFT,
      ACT: ['export', 'download', 'save', 'dump'],
      DOC: ['load schedule', 'max demand table', 'MD summary', 'demand sheet'],
      FMT: ['Excel', 'xlsx', 'CSV', 'PDF'],
    },
    expect: { refuse: 'not-supported' },
    take: 7,
  },
  {
    text: '{ACT} the {DOC} {DEST} {TAIL}',
    slots: {
      ACT: ['email', 'send', 'forward', 'share'],
      DOC: ['demand figures', 'max demand report', 'MD schedule', 'load assessment'],
      DEST: ['to the client', 'to the consultant', 'by mail', 'to the team'],
      TAIL,
    },
    expect: { refuse: 'not-supported' },
    take: 7,
  },
  {
    text: '{ACT} a {DOC} for {PANEL} {TAIL}',
    slots: {
      ACT: ['print', 'print out', 'hardcopy', 'fax'],
      DOC: ['maximum demand report', 'load schedule', 'd.b. demand sheet', 'MD printout'],
      PANEL: PANELS,
      TAIL,
    },
    expect: { refuse: 'not-supported' },
    take: 6,
  },
];
