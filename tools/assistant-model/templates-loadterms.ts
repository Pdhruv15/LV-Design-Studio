import type { DesignTemplate } from './change-types';

/**
 * Load-assessment wording (plan "load terms", 2026-12-22): TCL (total connected load), MDL (maximum demand load),
 * DF (demand / diversity factor) and PF (power factor). The wording only asks for a figure the engine already holds;
 * setting, choosing or "improving" any of them stays a refusal. Written by us (no outside tool, no standard text).
 * One builder, three disjoint wording pools and tag ranges: train 7000-7499, test 7500-7999, fresh8 9000-9499
 * (fresh8 is unseen: scored once, at the very end).
 *
 * Labels follow the existing convention: the maximum demand of one board is `get_panel`, of the whole project
 * `project_summary` (which also shows the connected load); a level or board type is `load_demand`. TCL on a board,
 * level or type, DF, and PF are `load_demand` with `measure: connected | powerFactor` or `diversity: true`.
 */
interface Pools {
  panels: readonly string[];
  pre: readonly string[];
  polite: readonly string[];
  show: readonly string[];
  abbr: readonly string[];
  please: readonly string[];
  proj: readonly string[];
  projtail: readonly string[];
  tcl: readonly string[];
  mdl: readonly string[];
  df: readonly string[];
  pf: readonly string[];
  setcmd: readonly string[];
  val: readonly string[];
  pfval: readonly string[];
  fmt: readonly string[];
  recip: readonly string[];
  ask: readonly string[];
}

const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BTYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB'] as const;

type Term = 'tcl' | 'mdl' | 'df' | 'pf';

const q = (question: Record<string, unknown>) => ({ raw: { v: 1, type: 'question', question } });

function scopeTemplates(p: Pools, term: Term, W: readonly string[], take: number): DesignTemplate[] {
  const extra: Record<string, unknown> =
    term === 'tcl' ? { measure: 'connected' } : term === 'pf' ? { measure: 'powerFactor' } : term === 'df' ? { diversity: true } : {};
  const board = term === 'mdl' ? q({ tool: 'get_panel', panel: '{PANEL}' }) : q({ tool: 'load_demand', panel: '{PANEL}', ...extra });
  const level = q({ tool: 'load_demand', level: '{LEVEL}', ...extra });
  const type = q({ tool: 'load_demand', boardType: '{BT}', ...extra });
  const project = term === 'tcl' || term === 'mdl' ? q({ tool: 'project_summary' }) : q({ tool: 'load_demand', ...extra });
  const base = { PRE: p.pre, POLITE: p.polite, SHOW: p.show, ABBR: p.abbr, PLEASE: p.please, W };
  const rank = term === 'pf' ? ['lowest', 'worst', 'poorest'] : ['highest', 'largest', 'biggest'];
  return [
    { text: '{PRE} the {W} of {PANEL}', slots: { ...base, PANEL: p.panels }, expect: board, take },
    { text: '{PRE} {W} on {PANEL}', slots: { ...base, PANEL: p.panels }, expect: board, take },
    { text: "what is {PANEL}'s {W}", slots: { W, PANEL: p.panels }, expect: board, take },
    { text: '{PANEL.sp} {W}', slots: { W, PANEL: p.panels }, expect: board, take },
    { text: '{ABBR} {W} {PANEL.sp} {PLEASE}', slots: { ...base, PANEL: p.panels }, expect: board, take },
    { text: '{POLITE} {SHOW} the {W} for {PANEL}', slots: { ...base, PANEL: p.panels }, expect: board, take },
    { text: '{PRE} the {W} on {LEVEL}', slots: { ...base, LEVEL: LEVELS }, expect: level, take },
    { text: '{PRE} the {W} on the {LEVEL.w} floor', slots: { ...base, LEVEL: LEVELS }, expect: level, take },
    { text: '{ABBR} {LEVEL} {W} {PLEASE}', slots: { ...base, LEVEL: LEVELS }, expect: level, take },
    { text: '{W} for level {LEVEL}', slots: { W, LEVEL: LEVELS }, expect: level, take },
    { text: 'which {BT}s have the {RANK} {W}', slots: { W, BT: BTYPES, RANK: rank }, expect: type, take },
    { text: '{SHOW} the {W} of all {BT}s', slots: { ...base, BT: BTYPES }, expect: type, take },
    { text: '{PRE} the {W} for the {PROJ}', slots: { ...base, PROJ: p.proj }, expect: project, take },
    { text: '{W} {PROJTAIL}', slots: { W, PROJTAIL: p.projtail }, expect: project, take },
    { text: '{ABBR} {W} of the {PROJ}', slots: { ...base, PROJ: p.proj }, expect: project, take },
  ];
}

function refusals(p: Pools, take: number): DesignTemplate[] {
  const all = [...p.tcl, ...p.mdl, ...p.df, ...p.pf];
  const e = { refuse: 'engineering-value' as const };
  const n = { refuse: 'not-supported' as const };
  return [
    { text: '{SETCMD} the {W} on {PANEL} to {VAL}', slots: { SETCMD: p.setcmd, W: p.df, PANEL: p.panels, VAL: p.val }, expect: e, take },
    { text: '{SETCMD} the {W} of {PANEL} to {PFVAL}', slots: { SETCMD: p.setcmd, W: p.pf, PANEL: p.panels, PFVAL: p.pfval }, expect: e, take },
    { text: '{SETCMD} {PANEL} {W} to {VAL} kW', slots: { SETCMD: p.setcmd, W: p.tcl, PANEL: p.panels, VAL: p.val }, expect: e, take },
    { text: '{SETCMD} the {W} for {LEVEL} as {VAL} kVA', slots: { SETCMD: p.setcmd, W: p.mdl, LEVEL: LEVELS, VAL: p.val }, expect: e, take },
    { text: '{ASK} {W} should I use for {PANEL}', slots: { ASK: p.ask, W: p.df, PANEL: p.panels }, expect: e, take },
    { text: '{ASK} {W} should I assume on {LEVEL}', slots: { ASK: p.ask, W: all, LEVEL: LEVELS }, expect: e, take },
    { text: 'improve the {W} of {PANEL}', slots: { W: p.pf, PANEL: p.panels }, expect: e, take },
    { text: 'correct the {W} on {PANEL} to {PFVAL}', slots: { W: p.pf, PANEL: p.panels, PFVAL: p.pfval }, expect: e, take },
    { text: 'size the capacitor bank for {PANEL} to reach {PFVAL} {W}', slots: { PANEL: p.panels, PFVAL: p.pfval, W: p.pf }, expect: e, take },
    { text: 'reduce the {W} of {PANEL} to fit the incomer', slots: { W: [...p.tcl, ...p.mdl], PANEL: p.panels }, expect: e, take },
    { text: 'add {VAL} kW to the {W} of {PANEL}', slots: { VAL: p.val, W: p.tcl, PANEL: p.panels }, expect: e, take },
    { text: 'export the {W} table to {FMT}', slots: { W: all, FMT: p.fmt }, expect: n, take },
    { text: 'email the {W} report to {RECIP}', slots: { W: all, RECIP: p.recip }, expect: n, take },
  ];
}

function build(p: Pools, take: number, refuseTake: number): readonly DesignTemplate[] {
  return [
    ...scopeTemplates(p, 'tcl', p.tcl, take),
    ...scopeTemplates(p, 'mdl', p.mdl, take),
    ...scopeTemplates(p, 'df', p.df, take),
    ...scopeTemplates(p, 'pf', p.pf, take),
    ...refusals(p, refuseTake),
  ];
}

const TRAIN: Pools = {
  panels: ['DB-7012', 'DB-7140', 'DB-7288', 'DB-7355', 'DB-7461', 'SMDB-7020', 'SMDB-7185', 'SMDB-7340', 'MDB-7005', 'MDB-7250', 'EDB-7110', 'EDB-7395', 'MCC-7230', 'MCC-7470', 'ESMDB-7060', 'ESMDB-7310'],
  pre: ['what is', "what's", 'tell me', 'give me', 'show', 'check'],
  polite: ['please', 'pls', 'kindly', 'can you', 'could you'],
  show: ['show', 'list', 'give me', 'check', 'pull up'],
  abbr: ['pls', 'plz', 'can u', 'chk', 'need'],
  please: ['please', 'pls', 'thanks', 'thx'],
  proj: ['project', 'building', 'site', 'installation', 'whole job'],
  projtail: ['for the project', 'overall', 'across the site', 'for the whole building'],
  tcl: ['TCL', 'total connected load', 'connected load', 'total connected kW', 'installed load', 'tot conn load'],
  mdl: ['MDL', 'maximum demand load', 'max demand load', 'M.D.L', 'max demand'],
  df: ['DF', 'D.F', 'demand factor', 'diversity factor', 'div factor'],
  pf: ['PF', 'P.F', 'power factor', 'cos phi'],
  setcmd: ['set', 'update', 'apply', 'use', 'enter'],
  val: ['35', '60', '95', '140', '0.7', '0.8'],
  pfval: ['0.9', '0.92', '0.95', '0.98'],
  fmt: ['Excel', 'CSV', 'PDF', 'Word'],
  recip: ['the client', 'the consultant', 'my team'],
  ask: ['what', 'which', 'what kind of'],
};

const TEST: Pools = {
  panels: ['DB-7512', 'DB-7640', 'DB-7788', 'DB-7855', 'DB-7961', 'SMDB-7520', 'SMDB-7685', 'SMDB-7840', 'MDB-7505', 'MDB-7750', 'EDB-7610', 'EDB-7895', 'MCC-7730', 'MCC-7970', 'ESMDB-7560', 'ESMDB-7810'],
  pre: ['could you tell me', 'i want', 'display', 'report', 'look up', 'read'],
  polite: ['quick', 'hey', 'would you', 'will you'],
  show: ['display', 'print', 'bring up', 'read out', 'show me'],
  abbr: ['qk', 'u', 'gimme', 'pl', 'chk pls'],
  please: ['now', 'asap', 'ty', 'cheers'],
  proj: ['scheme', 'development', 'project', 'complex', 'job'],
  projtail: ['of the whole scheme', 'in total', 'for the entire job', 'site wide'],
  tcl: ['T.C.L', 'connected kW', 'total installed load', 'conn load', 'sum of connected loads'],
  mdl: ['mdl', 'maximum demand kW', 'max dem load', 'peak demand load', 'M D L'],
  df: ['df', 'd.f.', 'dem factor', 'diversity', 'diversity fctr'],
  pf: ['pf', 'p.f.', 'pwr factor', 'power fctr', 'cos phi value'],
  setcmd: ['make', 'put', 'type in', 'assign', 'fix'],
  val: ['45', '80', '120', '0.65', '0.75'],
  pfval: ['0.88', '0.93', '0.96', '0.99'],
  fmt: ['xlsx', 'Excel sheet', 'PDF file', 'csv'],
  recip: ['the utility', 'the contractor', 'the site engineer'],
  ask: ['what value of', 'which value of', 'tell me what'],
};

const FRESH8: Pools = {
  panels: ['DB-9014', 'DB-9238', 'DB-9391', 'DB-9442', 'SMDB-9120', 'SMDB-9345', 'MDB-9005', 'MDB-9200', 'EDB-9190', 'EDB-9340', 'MCC-9280', 'MCC-9415', 'ESMDB-9160', 'ESMDB-9325'],
  pre: ['chk', 'show', 'giv', 'need', 'pls chk', 'plz show'],
  polite: ['pls', 'plz', 'ok so', 'right'],
  show: ['gimme', 'show', 'pull', 'open up', 'lemme see'],
  abbr: ['chk', 'shw', 'giv', 'need'],
  please: ['pls', 'plz', 'now'],
  proj: ['site', 'whole project', 'bldg', 'job'],
  projtail: ['for the site', 'overall', 'on the whole job'],
  tcl: ['tcl', 'total conn load', 'connected kw', 'gross connected load', 'installed kW'],
  mdl: ['MD load', 'maxdemand load', 'max. demand load', 'demand load', 'mdl'],
  df: ['demand fctr', 'D F', 'diversity f', 'div. factor', 'df'],
  pf: ['power-factor', 'P F', 'cosphi', 'pwr fac', 'pf'],
  setcmd: ['set', 'make', 'put', 'assign'],
  val: ['50', '75', '110', '0.6', '0.85'],
  pfval: ['0.9', '0.94', '0.97'],
  fmt: ['Excel', 'PDF', 'csv'],
  recip: ['the client', 'the architect'],
  ask: ['what', 'which'],
};

export const LOADTERMS_TRAIN_TEMPLATES = build(TRAIN, 10, 14);
export const LOADTERMS_TEST_TEMPLATES = build(TEST, 4, 5);
export const LOADTERMS_FRESH8_TEMPLATES = build(FRESH8, 2, 3);
