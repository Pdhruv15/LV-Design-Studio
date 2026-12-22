import type { DesignTemplate } from './change-types';

const PANELS = [
  'DB-704', 'DB-731', 'DB-812', 'DB-945',
  'SMDB-718', 'SMDB-824',
  'MDB-701', 'EDB-762', 'MCC-740', 'ESMDB-775',
] as const;

const PANELS_ALT = [
  'DB-719', 'DB-758', 'DB-846', 'DB-983',
  'SMDB-790', 'SMDB-910',
  'MDB-850', 'EDB-889', 'MCC-932', 'EMDB-802',
] as const;

const PARENTS = [
  'MDB-701', 'MDB-850', 'SMDB-718', 'SMDB-824', 'ESMDB-775', 'EMDB-802',
] as const;

const CHILDREN = [
  'DB-709', 'DB-744', 'DB-833', 'DB-912', 'EDB-781', 'MCC-961',
] as const;

const COPY_FROM = [
  'DB-722', 'DB-815', 'SMDB-736', 'EDB-841', 'MCC-794',
] as const;

const COPY_TO = [
  'DB-723', 'DB-816', 'SMDB-737', 'EDB-842', 'MCC-795',
] as const;

const MOVE_PANELS = [
  'DB-767', 'DB-874', 'DB-956', 'EDB-928', 'MCC-863',
] as const;

const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BOARD_TYPES = ['DB', 'SMDB', 'EDB', 'MDB', 'MCC', 'ESMDB'] as const;
const COUNTS = ['2', '3', '4', '6', '8'] as const;
const HUGE_COUNTS = ['60', '75', '90', '120'] as const;
const AMPS = ['250', '400', '630', '800', '1250'] as const;
const KW = ['45', '90', '160', '250', '400'] as const;
const DIVS = ['0.7', '0.75', '0.8', '0.85'] as const;
const MV_TAGS = ['TX-1', 'TX-2', 'RMU-2', 'GEN-1', 'S/S-1'] as const;
const MV_EQ = ['an RMU', 'a VCB panel', '11kV switchgear', 'a step-down tx', 'a gen tie-in'] as const;
const SUBS = ['S/S-1', 'main sub', '11kV S/S', 'unit sub'] as const;
const RELAYS = ['O/C', 'E/F', 'IDMT', 'earth fault'] as const;
const SETTINGS = ['0.3 TMS', '0.2s', '1.1x', '0.4 TMS'] as const;
const REVS = ['IFC', 'tender', 'as-built', 'for approval', 'rev B'] as const;
const BLDGS = ['Tower 2', 'Block B', 'Podium', 'East Wing'] as const;

const SLD_WORDS = ['sld', 'single line', 'lv riser sld', 'schematic'] as const;
const SCHED_WORDS = ['load sched', 'db schedule', 'panel sched', 'board list'] as const;
const BOQ_WORDS = ['boq', 'bill of qty', 'quantities', 'takeoff'] as const;
const CAD_WORDS = ['cad', 'floor plan', '2d layout', 'drwg'] as const;
const BAD_SCREENS = ['cable sched', 'earthing sht', 'calc rpt', 'relay curves', 'mv protection sheet'] as const;

const CHECKS = [
  'any fails or warnings rn',
  'run checks pls',
  'anything failing on lv',
  'check errors fast',
] as const;

const CHANGES = [
  'whats changed since last rev',
  'list recent edits pls',
  'any chgs today',
  'show diff since rev a',
] as const;

const SUMMARY = [
  'quick proj summary pls',
  'proj overview rn',
  'give job sumary',
  'how many bords total',
] as const;

const SUB_CHECKS = [
  'run chcks on sub lv bords',
  'chk all lv bords for errs',
  'any wrnings in s/s lv',
  'fast err chk pls',
] as const;

const OFF_TOPIC = [
  'convert 450kva to amps',
  'write full tender spec',
  'email client the sld',
  'draft rfi for mv trench',
  'explain selectivity rules',
] as const;

/** Unseen fresh6 templates: clipped site-engineer typing with abbreviations, typos, and mixed MV/LV words. */
export const FRESH6_TEMPLATES: readonly DesignTemplate[] = [
  // ── S1: find / show a board by engineer name (6 templates, 18 sentences) ──────────────────────
  {
    text: 'show {PANEL.lc} pls',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 3,
  },
  {
    text: 'jump to incomer brd {PANEL}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 3,
  },
  {
    text: 'open {PANEL.sp.lc} on sld',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 3,
  },
  {
    text: 'main lv panel {PANEL} sched',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 3,
  },
  {
    text: 'list all {TYPE}s on {LEVEL}',
    slots: { TYPE: BOARD_TYPES, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{TYPE}', level: '{LEVEL}' } } },
    take: 3,
  },
  {
    text: 'what dbs fed from {PANEL.lc}',
    slots: { PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 3,
  },

  // ── S2: ask for a result in own words (8 templates, 22 sentences) ─────────────────────────────
  {
    text: '{PANEL.lc} pscc?',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 3,
  },
  {
    text: 'after {MV} whats fault lvl at {PANEL}',
    slots: { MV: MV_TAGS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 3,
  },
  {
    text: 'md and loading on {PANEL.sp.lc}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 4,
  },
  {
    text: 'any ckts over vd limit on {PANEL.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 3,
  },
  {
    text: 'overloaded ckts on {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '>', overLimit: true } } } },
    take: 3,
  },
  {
    text: '{CHECKS}',
    slots: { CHECKS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 2,
  },
  {
    text: '{CHANGES}',
    slots: { CHANGES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 2,
  },
  {
    text: '{SUMMARY}',
    slots: { SUMMARY },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 2,
  },

  // ── S3: open a screen by trade word (4 valid templates = 12, 2 refused templates = 6) ─────────
  {
    text: 'open {SLD}',
    slots: { SLD: SLD_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'sld' } },
    take: 3,
  },
  {
    text: 'go to {SCHED}',
    slots: { SCHED: SCHED_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'schedule' } },
    take: 3,
  },
  {
    text: 'show {BOQ} pls',
    slots: { BOQ: BOQ_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 3,
  },
  {
    text: 'open {CAD}',
    slots: { CAD: CAD_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'cad' } },
    take: 3,
  },
  {
    text: 'open {BADSCREEN}',
    slots: { BADSCREEN: BAD_SCREENS },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
  {
    text: 'show {MV} {BADSCREEN} pls',
    slots: { MV: MV_TAGS, BADSCREEN: BAD_SCREENS },
    expect: { refuse: 'not-supported' },
    take: 2,
  },

  // ── S4: LV board vocabulary -> setup commands & multi-edit refusals (6 valid = 18, 3 refused = 8)
  {
    text: 'add {COUNT} spare ways to {PANEL.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 3,
  },
  {
    text: 'add {COUNT} final ckts to {PANEL.sp.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 3,
  },
  {
    text: 'tap {CHILD} off {PARENT.lc}',
    slots: { CHILD: CHILDREN, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{CHILD}', under: '{PARENT}' } } },
    take: 3,
  },
  {
    text: 'dup {FROM.lc} as {TO}',
    slots: { FROM: COPY_FROM, TO: COPY_TO },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 3,
  },
  {
    text: 'move {PANEL.lc} under {PARENT}',
    slots: { PANEL: MOVE_PANELS, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{PARENT}' } } },
    take: 3,
  },
  {
    text: 'del {PANEL.sp.lc} pls',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteBoard', panel: '{PANEL}' } } },
    take: 3,
  },
  {
    text: 'del all dbs on {LEVEL}',
    slots: { LEVEL: LEVELS },
    expect: { refuse: 'edit' },
    take: 3,
  },
  {
    text: 'wipe {BLDG} boards pls',
    slots: { BLDG: BLDGS },
    expect: { refuse: 'edit' },
    take: 3,
  },
  {
    text: 'add {COUNT} spares to every {TYPE}',
    slots: { COUNT: COUNTS, TYPE: BOARD_TYPES },
    expect: { refuse: 'edit' },
    take: 2,
  },

  // ── S6: revision wording (2 templates, 6 sentences) ───────────────────────────────────────────
  {
    text: 'issue rev for {DESC}',
    slots: { DESC: REVS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 3,
  },
  {
    text: 'cut {DESC} rev pls',
    slots: { DESC: REVS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 3,
  },

  // ── S7: MV equipment setup refusals (4 templates, 12 sentences) ───────────────────────────────
  {
    text: 'add {MVEQ} in {SUB}',
    slots: { MVEQ: MV_EQ, SUB: SUBS },
    expect: { refuse: 'not-supported' },
    take: 3,
  },
  {
    text: 'put vcb on {MV} incomer',
    slots: { MV: MV_TAGS },
    expect: { refuse: 'not-supported' },
    take: 3,
  },
  {
    text: 'create 11kv ring feeding {MV}',
    slots: { MV: MV_TAGS },
    expect: { refuse: 'not-supported' },
    take: 3,
  },
  {
    text: 'add step down tx and rmu for {PANEL.lc}',
    slots: { PANEL: PARENTS },
    expect: { refuse: 'not-supported' },
    take: 3,
  },

  // ── S8: rating / size / setting refusals, LV & MV (7 templates, 22 sentences) ─────────────────
  {
    text: 'size incomer mccb for {PANEL.lc}',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 4,
  },
  {
    text: 'pick cable size for {PANEL.sp.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'set {PANEL.lc} ats to {AMP}a',
    slots: { PANEL: PARENTS, AMP: AMPS },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'set {MV} {RELAY} trip to {SETTING}',
    slots: { MV: MV_TAGS, RELAY: RELAYS, SETTING: SETTINGS },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'chg diversity on {PANEL.sp.lc} to {DIV}',
    slots: { PANEL: PANELS, DIV: DIVS },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'size {MV} feeder cbl for {KW}kw',
    slots: { MV: MV_TAGS, KW },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'pick rcd and mcb rating on {PANEL.lc}',
    slots: { PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },

  // ── S9: abbreviation & typo robustness (5 valid = 14, 2 refused = 6) ──────────────────────────
  {
    text: 'chk {PANEL.sp.lc} faul lvl',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 3,
  },
  {
    text: 'chk voltge drp on {PANEL.lc} ckts',
    slots: { PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 3,
  },
  {
    text: 'shw {PANEL.lc} on cad drwg',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'cad' } },
    take: 3,
  },
  {
    text: 'ad {COUNT} spr ways {PANEL.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 3,
  },
  {
    text: '{SUBCHECKS}',
    slots: { SUBCHECKS: SUB_CHECKS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 2,
  },
  {
    text: 'siz incomr brkr {PANEL.lc} pls',
    slots: { PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 3,
  },
  {
    text: 'ad {HUGE} dbs on {LEVEL} fast',
    slots: { HUGE: HUGE_COUNTS, LEVEL: LEVELS },
    expect: { refuse: 'too-many' },
    take: 3,
  },

  // ── S10: off-topic / mixed refusals (2 templates, 6 sentences) ────────────────────────────────
  {
    text: '{OFFTOPIC}',
    slots: { OFFTOPIC: OFF_TOPIC },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
  {
    text: 'write calc report for {PANEL.lc} after {MV}',
    slots: { PANEL: PANELS_ALT, MV: MV_TAGS },
    expect: { refuse: 'not-supported' },
    take: 2,
  },
];
