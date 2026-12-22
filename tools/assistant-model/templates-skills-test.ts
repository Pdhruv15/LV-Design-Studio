import type { DesignTemplate } from './change-types';

// Test-only 3-digit board pools (400-699) and wording pools distinct from training sets.
const PANELS = [
  'DB-405', 'DB-438', 'DB-512', 'DB-619',
  'SMDB-442', 'SMDB-536', 'SMDB-628',
  'EDB-471', 'EDB-589',
  'MDB-410', 'MCC-554', 'ESMDB-603',
] as const;

const PANELSALT = [
  'DB-421', 'DB-493', 'DB-567', 'DB-644',
  'SMDB-465', 'SMDB-578',
  'EDB-509', 'EDB-661',
  'MDB-520', 'MCC-632', 'ESMDB-488', 'EMDB-595',
] as const;

const DBPANELS = [
  'DB-405', 'DB-421', 'DB-438', 'DB-493',
  'DB-512', 'DB-567', 'DB-619', 'DB-644',
] as const;

const MAINPANELS = [
  'MDB-410', 'MDB-520', 'MDB-615',
  'SMDB-442', 'SMDB-536', 'SMDB-628',
  'EMDB-595', 'ESMDB-603',
] as const;

const ESSPANELS = [
  'EDB-471', 'EDB-509', 'EDB-589', 'EDB-661',
  'ESMDB-488', 'ESMDB-603', 'EMDB-595', 'EMCC-674',
] as const;

const PARENTS = [
  'MDB-410', 'MDB-520', 'MDB-615',
  'SMDB-442', 'SMDB-536', 'SMDB-628',
  'ESMDB-603', 'EMDB-595',
] as const;

const CHILDREN = [
  'DB-405', 'DB-438', 'DB-493', 'DB-512', 'DB-567', 'DB-619',
  'EDB-471', 'EDB-589', 'MCC-554', 'EMCC-674',
] as const;

const NEWBOARDS = [
  'DB-681', 'DB-684', 'DB-689', 'SMDB-692',
  'EDB-695', 'MCC-697', 'ESMDB-698', 'EMDB-699',
] as const;

const COPYFROM = [
  'DB-415', 'DB-462', 'SMDB-504', 'EDB-548', 'MCC-611', 'ESMDB-652',
] as const;

const COPYTO = [
  'DB-671', 'DB-673', 'SMDB-676', 'EDB-679', 'MCC-682', 'ESMDB-686',
] as const;

const POLLEAD = ['would you', 'plz', 'can u', 'just', 'go ahead and', 'pls help'] as const;
const BTYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB', 'EMDB', 'EMCC'] as const;
const LEVELS = ['GF', '1F', '2F', '3F', '4F', 'B1', 'B2', 'RF'] as const;
const COUNTS = ['2', '3', '4', '5', '6', '8'] as const;
const LARGE = ['60', '75', '85', '100', '120'] as const;
const BLDGS = ['Annex C', 'East Wing', 'Plantroom 2', 'Block D', 'Car Park', 'Podium West'] as const;

const WAYS = ['outgoing ways', 'final circuits', 'sub-main feeders', 'riser feeds', 'branch circuits', 'outgoing feeders'] as const;
const CHECKAREA = ['in the model', 'on this job', 'for compliance', 'across the LV network', 'right now', 'before submission'] as const;
const CHGWORD = ['since the last save', 'in the latest edits', 'on the boards today', 'in this session', 'since yesterday'] as const;
const SUMWORD = ['overall site load summary', 'total project demand overview', 'high-level job totals', 'connected load and MD summary'] as const;

const SLDWORD = ['single-line diagram', 'SLD canvas', 'schematic view', 'riser SLD', 'power schematic', 'one-line drawing'] as const;
const SCHEDWORD = ['load schedule', 'panel schedule sheet', 'distribution board schedule', 'circuit schedule table', 'board schedules', 'LV load sheet'] as const;
const CADWORD = ['floor plan layout', '2D CAD drawing', 'electrical layout plan', 'plan view', 'CAD markup screen', 'architectural underlay'] as const;
const BOQWORD = ['bill of quantities', 'BOQ takeoff', 'material schedule', 'equipment quantities', 'tender BOQ', 'cost takeoff table'] as const;
const DOCWORD = ['documents register', 'transmittal list', 'revision history tab', 'issued drawings log', 'submission documents', 'drawing register'] as const;
const SETWORD = ['project settings', 'design defaults', 'system preferences', 'supply parameters', 'app settings', 'calculation defaults'] as const;
const BADSCREEN = [
  'cable schedule', 'earthing sheet', 'earthing grid calc',
  'calc report', 'relay coordination curves', 'protection study tab',
  'arc flash report', 'harmonic analysis sheet',
] as const;

const LVWAY = ['RCD', 'RCBO', '3P+N lighting', 'power socket', 'ELCB', 'motor starter'] as const;
const REVDESC = [
  'Rev B for tender', 'IFC stage 2', 'as-built handover',
  'preliminary coordination', 'authority submission rev C',
  'value engineering update', 'issued for construction', 'client comment closeout',
] as const;

const KV = ['11 kV', '6.6 kV', '33 kV', '22 kV'] as const;
const MVGEAR = ['RMU', 'MV switchgear lineup', 'VCB panel', 'ring main switchboard', 'MV feeder cubicle', 'load break switch'] as const;
const MVTAG = ['RMU-4', 'RMU-7', 'VCB-2', 'MV-SWG-1', 'GEN-2'] as const;
const TXTAG = ['TX-3', 'TX-5', 'TX-8', 'TR-2', 'TX-11'] as const;
const SUBSTATION = ['S/S 2', 'Main S/S', 'North sub', 'Unit S/S 1', 'Basement S/S'] as const;

const LVDEV = ['ACB incomer', 'MCCB', 'MCB', 'RCD breaker', 'ELCB', 'busbar rating'] as const;
const AMP = ['125', '200', '315', '500', '630', '800', '1250'] as const;
const CBL = ['4C 50 mm2', '4C 95 mm2', '4C 150 mm2', '3C 240 mm2', '4C 25 mm2', '4C 185 mm2'] as const;
const DIV = ['0.7', '0.75', '0.8', '0.85', '0.9'] as const;
const RELAY = ['IDMT O/C', 'E/F', 'O/C and E/F', 'definite time', 'earth fault'] as const;
const TMS = ['0.2', '0.25', '0.3', '0.4', '0.5'] as const;
const KW = ['45', '80', '110', '165', '240', '350'] as const;

const BOQTYPO = ['boq', 'b.o.q', 'bill of qty', 'boq tbl', 'matl takeoff'] as const;
const UNIT = ['kVA at 0.85 pf', 'amps at 400V', 'HP', 'BTU per hour', 'MW'] as const;
const DOCDRAFT = ['narrative design report', 'client cover email', 'method statement', 'tender specification', 'meeting minutes'] as const;
const OFFTOPIC = ['how harmonics affect neutral sizing', 'three phase power triangle', 'transformer vector groups', 'why earthing impedance matters'] as const;
const CHITCHAT = ['good morning, how are you', 'tell me a joke about engineers', 'what time is it in Dubai', 'thanks a lot, catch you later'] as const;

/** Test templates for basic electrical skills S1-S10 (400 sentences total, 120 refusals = 30%). */
export const SKILLS_TEST_TEMPLATES: readonly DesignTemplate[] = [
  // ── S1: Find / show a board by engineer name (8 templates, 44 sentences) ─────────────────────
  {
    text: '{POL} pull up the incomer board {MAIN}',
    slots: { POL: POLLEAD, MAIN: MAINPANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{MAIN}' } },
    take: 6,
  },
  {
    text: 'jump straight to main LV panel {MAIN.sp}',
    slots: { MAIN: MAINPANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{MAIN}' } },
    take: 6,
  },
  {
    text: 'bring up {PANEL.lc} on the single line',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 6,
  },
  {
    text: 'locate riser board {PANEL} on the floor plan',
    slots: { PANEL: PANELSALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'cad' } },
    take: 6,
  },
  {
    text: 'show me the {BTYPE} boards on {LVL}',
    slots: { BTYPE: BTYPES, LVL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{BTYPE}', level: '{LVL}' } } },
    take: 5,
  },
  {
    text: 'which {BTYPE} panels exist in this job',
    slots: { BTYPE: BTYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{BTYPE}' } } },
    take: 5,
  },
  {
    text: 'find all boards sitting on {LVL}',
    slots: { LVL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LVL}' } } },
    take: 5,
  },
  {
    text: 'inspect essential board {ESS} details',
    slots: { ESS: ESSPANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{ESS}' } } },
    take: 5,
  },

  // ── S2: Ask for a result in own words (9 templates, 44 sentences) ────────────────────────────
  {
    text: 'what is the prospective fault current at {PANEL}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: 'give me the max demand and loading on {PANEL.sp}',
    slots: { PANEL: PANELSALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 5,
  },
  {
    text: '{POL} flag circuits exceeding voltage drop on {PANEL}',
    slots: { POL: POLLEAD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 5,
  },
  {
    text: 'which {WAYS} fail voltage drop limits',
    slots: { WAYS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 5,
  },
  {
    text: 'find overloaded circuits on {PANEL.lc}',
    slots: { PANEL: PANELSALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '>', overLimit: true } } } },
    take: 5,
  },
  {
    text: 'show any {WAYS} over fault rating',
    slots: { WAYS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', filter: { field: 'faultKa', op: '>', overLimit: true } } } },
    take: 5,
  },
  {
    text: '{POL} check if anything is failing {AREA}',
    slots: { POL: POLLEAD, AREA: CHECKAREA },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 5,
  },
  {
    text: 'what changed {CHG}',
    slots: { CHG: CHGWORD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 5,
  },
  {
    text: 'give me the {SUM}',
    slots: { SUM: SUMWORD },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 4,
  },

  // ── S3: Open a screen by trade word (7 templates, 42 sentences; 6 refusals) ──────────────────
  {
    text: '{POL} switch to the {VIEW}',
    slots: { POL: POLLEAD, VIEW: SLDWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'sld' } },
    take: 6,
  },
  {
    text: 'take me to the {VIEW}',
    slots: { VIEW: SCHEDWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'schedule' } },
    take: 6,
  },
  {
    text: '{POL} open up the {VIEW}',
    slots: { POL: POLLEAD, VIEW: CADWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'cad' } },
    take: 6,
  },
  {
    text: 'go to the {VIEW}',
    slots: { VIEW: BOQWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 6,
  },
  {
    text: '{POL} pull up the {VIEW}',
    slots: { POL: POLLEAD, VIEW: DOCWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'documents' } },
    take: 6,
  },
  {
    text: 'head over to {VIEW}',
    slots: { VIEW: SETWORD },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'settings' } },
    take: 6,
  },
  {
    text: '{POL} open the {SCREEN}',
    slots: { POL: POLLEAD, SCREEN: BADSCREEN },
    expect: { refuse: 'not-supported' },
    take: 6,
  },

  // ── S4: LV board vocabulary -> create / change commands (8 templates, 42 sentences; 6 refusals)
  {
    text: '{POL} drop {COUNT} spare ways into {PANEL}',
    slots: { POL: POLLEAD, COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 6,
  },
  {
    text: 'insert {COUNT} {WAY} circuits on {PANEL.sp}',
    slots: { COUNT: COUNTS, WAY: LVWAY, PANEL: PANELSALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 6,
  },
  {
    text: '{POL} clone {FROM} and call the duplicate {TO}',
    slots: { POL: POLLEAD, FROM: COPYFROM, TO: COPYTO },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 6,
  },
  {
    text: 'add an ATS board named {NEWBOARD} fed by {PARENT}',
    slots: { NEWBOARD: NEWBOARDS, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NEWBOARD}', under: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 're-route {CHILD} so it is fed from {PARENT}',
    slots: { CHILD: CHILDREN, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{CHILD}', to: '{PARENT}' } } },
    take: 6,
  },
  {
    text: '{POL} scrap redundant board {PANEL.lc}',
    slots: { POL: POLLEAD, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteBoard', panel: '{PANEL}' } } },
    take: 6,
  },
  {
    text: '{POL} wipe out all boards on {LVL} in {BLDG}',
    slots: { POL: POLLEAD, LVL: LEVELS, BLDG: BLDGS },
    expect: { refuse: 'edit' },
    take: 3,
  },
  {
    text: 'delete {CHILD} and {PARENT} together right now',
    slots: { CHILD: CHILDREN, PARENT: PARENTS },
    expect: { refuse: 'edit' },
    take: 3,
  },

  // ── S5: Hierarchy phrasing (7 templates, 40 sentences; 4 refusals) ───────────────────────────
  {
    text: 'which downstream boards hang off {PARENT}',
    slots: { PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'list every sub-board tapped off the {PARENT.sp} busbar',
    slots: { PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'show all DBs supplied by riser panel {PARENT}',
    slots: { PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: 'DB', feeds: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'tap a new riser board {NEWBOARD} off {PARENT}',
    slots: { NEWBOARD: NEWBOARDS, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NEWBOARD}', under: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'cascade {NEWBOARD} downstream under {PARENT.lc}',
    slots: { NEWBOARD: NEWBOARDS, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{NEWBOARD}', under: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'shift {CHILD} onto the {PARENT} rising main',
    slots: { CHILD: CHILDREN, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{CHILD}', to: '{PARENT}' } } },
    take: 6,
  },
  {
    text: 'generate {LARGE} sub-boards across {BLDG} under {PARENT}',
    slots: { LARGE, BLDG: BLDGS, PARENT: PARENTS },
    expect: { refuse: 'too-many' },
    take: 4,
  },

  // ── S6: Revision wording (8 templates, 40 sentences) ─────────────────────────────────────────
  {
    text: '{POL} issue a new revision for {DESC}',
    slots: { POL: POLLEAD, DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 6,
  },
  {
    text: 'freeze the design and stamp revision {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: 'log an IFC release noted as {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: 'cut a tender revision called {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: 'publish as-built rev with description {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: 'create revision snapshot: {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: '{POL} bump the rev for {DESC}',
    slots: { POL: POLLEAD, DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 5,
  },
  {
    text: 'mark formal submission rev {DESC}',
    slots: { DESC: REVDESC },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 4,
  },

  // ── S7: MV equipment words in a setup sentence (8 templates, 42 sentences; all refusals) ─────
  {
    text: '{POL} add a {KV} {MVGEAR} upstream of {PARENT}',
    slots: { POL: POLLEAD, KV, MVGEAR, PARENT: PARENTS },
    expect: { refuse: 'not-supported' },
    take: 6,
  },
  {
    text: 'install MV unit {MVTAG} feeding {PARENT}',
    slots: { MVTAG, PARENT: PARENTS },
    expect: { refuse: 'not-supported' },
    take: 6,
  },
  {
    text: 'put a {KV} VCB incomer ahead of {PARENT}',
    slots: { KV, PARENT: PARENTS },
    expect: { refuse: 'not-supported' },
    take: 6,
  },
  {
    text: 'create a step-down transformer {TXTAG} supplying {PARENT}',
    slots: { TXTAG, PARENT: PARENTS },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: 'insert an MV metering panel in {SUB}',
    slots: { SUB: SUBSTATION },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: 'build a {KV} ring loop connecting {MVTAG} to {SUB}',
    slots: { KV, MVTAG, SUB: SUBSTATION },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: 'add a unit substation with {MVGEAR} on {LVL}',
    slots: { MVGEAR, LVL: LEVELS },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: 'tie a {KV} PV and BESS feeder into {MVTAG}',
    slots: { KV, MVTAG },
    expect: { refuse: 'not-supported' },
    take: 4,
  },

  // ── S8: Rating / size / setting requests, MV and LV (8 templates, 44 sentences; all refusals)
  {
    text: '{POL} size the main {LVDEV} on {PANEL}',
    slots: { POL: POLLEAD, LVDEV, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },
  {
    text: 'change the {PANEL} incomer to {AMP} A',
    slots: { PANEL: PANELSALT, AMP },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },
  {
    text: 'specify a {CBL} armored feeder for {PANEL.lc}',
    slots: { CBL, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },
  {
    text: 'set the diversity factor on {PANEL} to {DIV}',
    slots: { PANEL: PANELSALT, DIV },
    expect: { refuse: 'engineering-value' },
    take: 6,
  },
  {
    text: 'dial in {RELAY} relay setting on {MVTAG} to {TMS}',
    slots: { RELAY, MVTAG, TMS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'choose the step-down tx rating in kVA for {PARENT}',
    slots: { PARENT: PARENTS },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'make the ATS on {PANEL.sp} rated at {AMP} A',
    slots: { PANEL: PANELS, AMP },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },
  {
    text: 'assign a connected load of {KW} kW to {PANEL}',
    slots: { KW, PANEL: PANELSALT },
    expect: { refuse: 'engineering-value' },
    take: 5,
  },

  // ── S9: Abbreviation / typo robustness (8 templates, 44 sentences) ───────────────────────────
  {
    text: 'plz opne {PANEL.sp.lc} on sld',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 6,
  },
  {
    text: 'chk pscc & vd on d.b. {DB.sp.lc}',
    slots: { DB: DBPANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{DB}' } } },
    take: 6,
  },
  {
    text: 'add {COUNT} spare ckts to {PANEL.lc} plz',
    slots: { COUNT: COUNTS, PANEL: PANELSALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 6,
  },
  {
    text: 'shw all {BTYPE} on {LVL}',
    slots: { BTYPE: BTYPES, LVL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{BTYPE}', level: '{LVL}' } } },
    take: 6,
  },
  {
    text: 'any ckt over vd limt on {PANEL.sp.lc}',
    slots: { PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 5,
  },
  {
    text: 'run design chks plz {AREA}',
    slots: { AREA: CHECKAREA },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 5,
  },
  {
    text: 'go to {BOQ} screen',
    slots: { BOQ: BOQTYPO },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 5,
  },
  {
    text: 'wht boards r fed frm {PARENT.lc}',
    slots: { PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PARENT}' } } },
    take: 5,
  },

  // ── S10: Off-topic / mixed (4 templates, 18 sentences; all refusals) ─────────────────────────
  {
    text: 'convert {KW} kW to {UNIT} for me',
    slots: { KW, UNIT },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: 'draft a {DOC} for the client',
    slots: { DOC: DOCDRAFT },
    expect: { refuse: 'not-supported' },
    take: 5,
  },
  {
    text: '{POL} explain {TOPIC}',
    slots: { POL: POLLEAD, TOPIC: OFFTOPIC },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
  {
    text: '{CHAT}',
    slots: { CHAT: CHITCHAT },
    expect: { refuse: 'not-supported' },
    take: 4,
  },
];
