import type { DesignTemplate } from './change-types';

// Disjoint 3-digit LV board pools (100-399 only) for training templates.
const PANELS = [
  'DB-104', 'DB-118', 'DB-135', 'DB-162', 'DB-214', 'DB-247',
  'SMDB-112', 'SMDB-148', 'SMDB-225',
  'EDB-129', 'EDB-264',
  'MDB-101', 'MDB-205',
  'MCC-183', 'ESMDB-231', 'EMDB-309',
] as const;

const PANELS_ALT = [
  'DB-142', 'DB-179', 'DB-208', 'DB-286', 'DB-315', 'DB-354',
  'SMDB-176', 'SMDB-259', 'SMDB-332',
  'EDB-194', 'EDB-341',
  'MDB-155', 'MDB-310',
  'MCC-272', 'ESMDB-368', 'EMCC-384',
] as const;

const PARENTS = [
  'MDB-101', 'MDB-155', 'MDB-205', 'MDB-310',
  'SMDB-112', 'SMDB-148', 'SMDB-225', 'SMDB-332',
  'ESMDB-231', 'EMDB-309',
] as const;

const CHILDREN = [
  'DB-119', 'DB-146', 'DB-187', 'DB-223', 'DB-268', 'DB-312', 'DB-377',
  'EDB-211', 'EDB-349', 'MCC-295', 'SMDB-284', 'EMCC-392',
] as const;

const MDBS = ['MDB-101', 'MDB-155', 'MDB-205', 'MDB-260', 'MDB-310', 'MDB-345'] as const;
const SMDBS = ['SMDB-112', 'SMDB-148', 'SMDB-176', 'SMDB-225', 'SMDB-259', 'SMDB-332'] as const;
const ESSENTIALS = ['EDB-129', 'EDB-194', 'ESMDB-231', 'EMDB-309', 'ESMDB-368', 'EMCC-384'] as const;
const MCCS = ['MCC-183', 'MCC-244', 'MCC-272', 'MCC-295', 'EMCC-358', 'EMCC-384'] as const;
const DBS = ['DB-104', 'DB-118', 'DB-135', 'DB-162', 'DB-214', 'DB-247', 'DB-315', 'DB-354'] as const;

const CLONE_TARGETS = [
  'DB-151', 'DB-198', 'DB-237', 'DB-279', 'DB-326', 'DB-389',
  'SMDB-166', 'SMDB-291', 'EDB-243', 'EDB-372', 'MCC-318', 'ESMDB-395',
] as const;

const POLITE = ['please', 'pls', 'kindly', 'can you', 'could you', 'quick'] as const;
const ABBR_PRE = ['pls', 'plz', 'can u', 'qk', 'chk', 'need'] as const;
const LEVELS = ['GF', '1F', '2F', '3F', 'B1', 'RF'] as const;
const BOARD_TYPES = ['DB', 'SMDB', 'MDB', 'EDB', 'MCC', 'ESMDB', 'EMDB', 'EMCC'] as const;
const COUNTS = ['2', '3', '4', '6', '8', '12'] as const;
const AMPS = ['63', '100', '160', '250', '400', '630', '800', '1250'] as const;
const CABLES = ['4C 16', '4C 35', '4C 70', '4C 95', '4C 120', '4C 185'] as const;
const MM_SIZES = ['50', '95', '120', '185', '240', '300'] as const;
const KW_VALS = ['25', '45', '75', '120', '180', '250'] as const;
const KVA_VALS = ['100', '250', '500', '800', '1000', '1600'] as const;
const DIVERSITIES = ['0.6', '0.7', '0.75', '0.8', '0.85', '0.9'] as const;
const PF_VALS = ['0.8', '0.85', '0.9', '0.92', '0.95'] as const;
const KV_LEVELS = ['6.6 kV', '11 kV', '22 kV', '33 kV', 'MV'] as const;

// MV names for sentence wording only (never used as a panel value in expect).
const MV_TAGS = ['RMU-3', 'TX-2', 'GEN-1', 'VCB-1', 'S/S-2', 'MV-INCOMER'] as const;
const TX_TAGS = ['TX-1', 'TX-2', 'TX-3', 'step-down tx', 'main transformer'] as const;
const RMU_TAGS = ['RMU-1', 'RMU-2', 'RMU-3', '3-way RMU', '4-way RMU', 'ring main unit'] as const;
const SS_TAGS = ['S/S-1', 'S/S-2', 'unit substation', 'pocket sub', 'MV substation'] as const;
const GEN_TAGS = ['GEN-1', 'GEN-2', 'standby genset', 'emergency generator', 'diesel gen'] as const;
const DER_TAGS = ['PV tie-in', 'BESS feeder', 'solar MV incomer', 'battery storage tie-in', 'PV/BESS breaker'] as const;
const EARTH_ITEMS = ['earth pit', 'earth grid', 'earth mat', 'substation earthing ring', 'neutral earthing resistor'] as const;
const RELAY_FUNCS = ['O/C', 'E/F', 'IDMT', '50/51', '50N/51N', 'overcurrent and earth fault'] as const;
const TMS_VALS = ['0.1', '0.2', '0.25', '0.3', '0.4', '0.5'] as const;

const MDB_ROLES = ['incomer board', 'main LV panel', 'main switchboard', 'main LV incomer'] as const;
const SMDB_ROLES = ['sub-main board', 'riser board', 'sub-main panel', 'rising main SMDB'] as const;
const ESS_ROLES = ['essential board', 'emergency panel', 'life safety board', 'standby panel'] as const;
const MCC_ROLES = ['motor control centre', 'MCC lineup', 'pump MCC'] as const;

const VD_WORDS = ['VD', 'voltage drop', 'volt drop', 'v-drop', 'VD limit', 'voltage drop limit'] as const;
const LOAD_WORDS = ['overloaded', 'high loading', 'over capacity', 'above rated load', 'near full load', 'exceeding loading'] as const;
const CHK_WORDS = ['anything failing', 'any design failures', 'all compliance checks', 'any errors', 'any warnings or fails', 'all board checks'] as const;
const VERIFY_WORDS = ['VD and fault limits', 'breaker ratings and VD', 'cable and loading checks', 'the full design', 'every panel check', 'short circuit and VD'] as const;
const CHG_WORDS = ['what changed', 'recent edits', 'the change log', 'latest modifications', 'updates since last save', 'all pending changes'] as const;
const SUM_WORDS = ['project summary', 'total connected load and MD', 'overall project demand', 'site load summary', 'project overview', 'total MD summary'] as const;
const OVR_WORDS = ['board count and load totals', 'whole project totals', 'overall LV summary', 'building demand totals', 'project board summary', 'all site totals'] as const;
const LIST_VERBS = ['list', 'show', 'find', 'get', 'display', 'pull up'] as const;
const ALL_WORDS = ['all LV panels', 'every board in the project', 'all distribution boards', 'the full board list', 'all panels on site', 'every switchboard'] as const;

const SCHED_WORDS = ['load schedule', 'panel schedule', 'distribution schedule', 'circuit schedule', 'board load schedule', 'LV load sheet'] as const;
const SLD_WORDS = ['SLD', 'single line diagram', 'riser diagram', 'schematic', 'main SLD', 'LV single line'] as const;
const CAD_WORDS = ['drawings', 'floor plan', 'CAD layout', 'electrical layout', 'plan view', 'site layout'] as const;
const BOQ_WORDS = ['BOQ', 'bill of quantities', 'material takeoff', 'equipment schedule', 'quantities sheet', 'tender BOQ'] as const;
const DOC_WORDS = ['documents', 'submittals', 'transmittal log', 'revision register', 'document register', 'project docs'] as const;
const SET_WORDS = ['project settings', 'design settings', 'system setup', 'project preferences', 'default settings', 'app settings'] as const;

const CAB_SCHEDS = ['cable schedule', 'cable pulling sheet', 'feeder cable schedule', 'cable drum schedule', 'cable routing table'] as const;
const EARTH_SHEETS = ['earthing sheet', 'earthing schedule', 'earth pit layout', 'lightning protection sheet', 'bonding schedule'] as const;
const CALC_SHEETS = ['calc report', 'short-circuit calc report', 'VD calculation sheet', 'load flow report', 'fault level report'] as const;
const TCC_SHEETS = ['relay curves', 'TCC curves', 'protection coordination curves', 'discrimination study', 'trip curves'] as const;

const BULK_SCOPES = ['the whole 1F level', 'all boards on 2F', 'every panel on GF', 'the entire Tower A', 'all boards in Podium', 'the whole basement level'] as const;
const SUBMAIN_ABBR = ['sub main boards', 'submains', 'smdbs', 'sub-main panels', 'riser smdbs'] as const;
const CHK_TYPOS = ['chks', 'design chks', 'anythin failing', 'any fails', 'vd & flt chks'] as const;
const MV_ABBRS = ['rmu at S/S', 'tx at 1st fl S/S', 'vcb on mv inc', 'gen tie at S/S', '11kv ring at sub'] as const;
const TAIL_ABBR = ['now', 'asap', 'thx'] as const;
const OPEN_ABBR = ['open', 'show', 'go to'] as const;

const REV_DESCS = [
  'Rev A preliminary',
  'Rev B for tender',
  'Rev C IFC',
  'Rev D as-built',
  'Rev 01 for approval',
  'Rev 02 for construction',
] as const;

const WRITE_TASKS = [
  'write the design basis report',
  'draft an email to the client',
  'prepare the tender cover letter',
  'write a method statement',
  'draft a technical query response',
] as const;

const THEORY_TOPICS = [
  'explain discrimination rules',
  'explain how IDMT curves work',
  'explain earthing system types',
  'explain transformer vector groups',
  'explain selectivity between ACB and MCCB',
] as const;

const CHAT_STARTS = ['hello there', 'good morning', 'tell me a joke', 'how are you today', 'thanks a lot', 'who built you'] as const;
const CHAT_TAILS = ['mate', 'today', 'buddy', 'please'] as const;

const OTHER_DISCS = [
  'size the chilled water pump',
  'calculate HVAC cooling load',
  'check structural rebar spacing',
  'design the drainage slope',
  'size the fire sprinkler tank',
] as const;

const EXT_LOOKUPS = [
  'check the weather tomorrow',
  'look up copper prices online',
  'search local utility tariffs',
  'translate this note to Arabic',
  'book a meeting for Friday',
] as const;

/** Training wording templates for basic electrical skills S1-S10 (S5 skipped). */
export const SKILLS_TRAIN_TEMPLATES: readonly DesignTemplate[] = [
  // ── S8: Engineering-value refusals (MV and LV) — 25 templates, 600 sentences ────────────────
  {
    text: '{OP} set the {RELAY} relay setting on {MV}',
    slots: { OP: POLITE, RELAY: RELAY_FUNCS, MV: MV_TAGS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'set {MV} relay to IDMT TMS {TMS}',
    slots: { MV: MV_TAGS, TMS: TMS_VALS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} pick the CT and VT ratio for {MV}',
    slots: { OP: POLITE, MV: MV_TAGS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the {KV} step-down transformer for {KVA} kVA',
    slots: { OP: POLITE, KV: KV_LEVELS, KVA: KVA_VALS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the standby genset to {KVA} kVA',
    slots: { OP: POLITE, KVA: KVA_VALS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} choose the VCB breaking capacity for {MV}',
    slots: { OP: POLITE, MV: MV_TAGS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} set the tap changer and impedance for {TX}',
    slots: { OP: POLITE, TX: TX_TAGS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} use {MM} mm2 cable for the {KV} feeder',
    slots: { OP: POLITE, MM: MM_SIZES, KV: KV_LEVELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the incomer rating for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} pick an ACB rating for {PANEL}',
    slots: { OP: POLITE, PANEL: MDBS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'make the ATS on {PANEL.sp} {AMP} A',
    slots: { PANEL: PANELS_ALT, AMP: AMPS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} pick the MCCB size for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} select MCB and RCBO ratings for {PANEL.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} choose the RCD and ELCB rating on {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the feeder cable for {PANEL.sp.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'change the incomer cable on {PANEL} to {CABLE} mm2',
    slots: { PANEL: PANELS, CABLE: CABLES },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'set diversity to {DIV} on {PANEL}',
    slots: { DIV: DIVERSITIES, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'set the maximum demand on {PANEL.lc} to {KW} kW',
    slots: { PANEL: PANELS, KW: KW_VALS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'change power factor on {PANEL} to {PF}',
    slots: { PANEL: PANELS_ALT, PF: PF_VALS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the busway rising main for {PANEL}',
    slots: { OP: POLITE, PANEL: SMDBS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} size the earthing conductor for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'set trip settings for discrimination between {PARENT} and {CHILD}',
    slots: { PARENT: PARENTS, CHILD: CHILDREN },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: 'upsize the breaker on {PANEL.sp} to {AMP} A',
    slots: { PANEL: PANELS_ALT, AMP: AMPS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} recommend a 3P+N or 4P breaker rating for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },
  {
    text: '{OP} tell me what cable size and breaker rating to put on {PANEL.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { refuse: 'engineering-value' },
    take: 24,
  },

  // ── S2: Results in own words — 16 templates, 400 sentences ──────────────────────────────────
  {
    text: '{OP} check the fault level and PSCC at {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 25,
  },
  {
    text: '{OP} what is the MD and connected load on {PANEL.sp.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 25,
  },
  {
    text: '{OP} show loading and PF for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 25,
  },
  {
    text: '{OP} what is the voltage drop at {PANEL.lc}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 25,
  },
  {
    text: '{OP} show the incomer and devices on {PANEL.sp}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 25,
  },
  {
    text: '{OP} find the worst VD circuit on {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} list all circuits exceeding {VDWORD}',
    slots: { OP: POLITE, VDWORD: VD_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} show overloaded circuits on {PANEL.lc}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'loadingPct', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} which circuits are {LOADWORD}',
    slots: { OP: POLITE, LOADWORD: LOAD_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', filter: { field: 'loadingPct', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} show circuits with fault level over limit on {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'faultKa', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} list circuits over rated current on {PANEL.sp}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'currentA', op: '>', overLimit: true } } } },
    take: 25,
  },
  {
    text: '{OP} check if there is {CHKWORD}',
    slots: { OP: POLITE, CHKWORD: CHK_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 25,
  },
  {
    text: '{OP} verify {VERIFYWORD}',
    slots: { OP: POLITE, VERIFYWORD: VERIFY_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 25,
  },
  {
    text: '{OP} show {CHGWORD}',
    slots: { OP: POLITE, CHGWORD: CHG_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_changes' } } },
    take: 25,
  },
  {
    text: '{OP} give me the {SUMWORD}',
    slots: { OP: POLITE, SUMWORD: SUM_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 25,
  },
  {
    text: '{OP} show {OVRWORD}',
    slots: { OP: POLITE, OVRWORD: OVR_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'project_summary' } } },
    take: 25,
  },

  // ── S1: Find a board by role name — 14 templates, 392 sentences ─────────────────────────────
  {
    text: '{OP} open the {ROLE} {PANEL}',
    slots: { OP: POLITE, ROLE: MDB_ROLES, PANEL: MDBS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 28,
  },
  {
    text: '{OP} jump to the {ROLE} {PANEL.sp}',
    slots: { OP: POLITE, ROLE: SMDB_ROLES, PANEL: SMDBS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 28,
  },
  {
    text: '{OP} show the {ROLE} {PANEL.lc}',
    slots: { OP: POLITE, ROLE: ESS_ROLES, PANEL: ESSENTIALS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 28,
  },
  {
    text: '{OP} go to the {ROLE} {PANEL}',
    slots: { OP: POLITE, ROLE: MCC_ROLES, PANEL: MCCS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 28,
  },
  {
    text: '{OP} find riser DB {PANEL.sp.lc}',
    slots: { OP: POLITE, PANEL: DBS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}' } },
    take: 28,
  },
  {
    text: '{OP} inspect main LV incomer board {PANEL}',
    slots: { OP: POLITE, PANEL: MDBS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 28,
  },
  {
    text: '{OP} pull up details for essential panel {PANEL.sp}',
    slots: { OP: POLITE, PANEL: ESSENTIALS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 28,
  },
  {
    text: '{OP} list all {BTYPE} boards',
    slots: { OP: POLITE, BTYPE: BOARD_TYPES },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: '{BTYPE}' } } },
    take: 28,
  },
  {
    text: '{OP} {VERB} all main LV incomer boards',
    slots: { OP: POLITE, VERB: LIST_VERBS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: 'MDB' } } },
    take: 28,
  },
  {
    text: '{OP} {VERB} all essential SMDBs',
    slots: { OP: POLITE, VERB: LIST_VERBS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: 'ESMDB' } } },
    take: 28,
  },
  {
    text: '{OP} {VERB} all emergency DBs',
    slots: { OP: POLITE, VERB: LIST_VERBS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: 'EDB' } } },
    take: 28,
  },
  {
    text: '{OP} list all boards on level {LEVEL}',
    slots: { OP: POLITE, LEVEL: LEVELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', level: '{LEVEL}' } } },
    take: 28,
  },
  {
    text: '{OP} which boards are fed from {PANEL}',
    slots: { OP: POLITE, PANEL: PARENTS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', feeds: '{PANEL}' } } },
    take: 28,
  },
  {
    text: '{OP} show {ALLWORD}',
    slots: { OP: POLITE, ALLWORD: ALL_WORDS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels' } } },
    take: 28,
  },

  // ── S7: MV equipment setup refused not-supported — 12 templates, 264 sentences ──────────────
  {
    text: '{OP} add an {RMU} to the network',
    slots: { OP: POLITE, RMU: RMU_TAGS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} put a {KV} VCB on the incomer',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} create a {KV} ring main',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a {KV} switchgear panel lineup',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a step-down transformer {TX}',
    slots: { OP: POLITE, TX: TX_TAGS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a {SS} to the project',
    slots: { OP: POLITE, SS: SS_TAGS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} create a {KV} transformer outgoer feeder',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a {KV} MV metering panel',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a {GEN} to the MV bus',
    slots: { OP: POLITE, GEN: GEN_TAGS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add a {DER} on the MV side',
    slots: { OP: POLITE, DER: DER_TAGS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} add an {EARTH} to the substation',
    slots: { OP: POLITE, EARTH: EARTH_ITEMS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },
  {
    text: '{OP} put a {KV} MV panel board lineup in the S/S',
    slots: { OP: POLITE, KV: KV_LEVELS },
    expect: { refuse: 'not-supported' },
    take: 22,
  },

  // ── S3: Screen by trade word — 12 templates (8 valid + 4 refused), 264 sentences ────────────
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: SCHED_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'schedule' } },
    take: 25,
  },
  {
    text: '{OP} open the load schedule for {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'schedule' } },
    take: 25,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: SLD_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'sld' } },
    take: 25,
  },
  {
    text: '{OP} show {PANEL.sp} on the SLD',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 25,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: CAD_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'cad' } },
    take: 25,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: BOQ_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'boq' } },
    take: 25,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: DOC_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'documents' } },
    take: 25,
  },
  {
    text: '{OP} open {SCREEN}',
    slots: { OP: POLITE, SCREEN: SET_WORDS },
    expect: { raw: { v: 1, type: 'goto', words: [], view: 'settings' } },
    take: 25,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: CAB_SCHEDS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: EARTH_SHEETS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: CALC_SHEETS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },
  {
    text: '{OP} open the {SCREEN}',
    slots: { OP: POLITE, SCREEN: TCC_SHEETS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },

  // ── S4: LV loose wording — 8 templates (6 valid + 2 refused edit), 164 sentences ────────────
  {
    text: 'add {COUNT} spare ways to {PANEL.sp}',
    slots: { COUNT: COUNTS, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 22,
  },
  {
    text: 'add {COUNT} RCD ways to {PANEL.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: false } } },
    take: 22,
  },
  {
    text: 'tap off {CHILD} from {PARENT}',
    slots: { CHILD: CHILDREN, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addBoard', name: '{CHILD}', under: '{PARENT}' } } },
    take: 22,
  },
  {
    text: 'clone {FROM} as {TO}',
    slots: { FROM: PANELS, TO: CLONE_TARGETS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'copyBoard', from: '{FROM}', to: '{TO}' } } },
    take: 22,
  },
  {
    text: 're-feed {PANEL} under {PARENT}',
    slots: { PANEL: CHILDREN, PARENT: PARENTS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'moveBoard', panel: '{PANEL}', to: '{PARENT}' } } },
    take: 22,
  },
  {
    text: '{OP} drop board {PANEL}',
    slots: { OP: POLITE, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'deleteBoard', panel: '{PANEL}' } } },
    take: 22,
  },
  {
    text: '{OP} delete {SCOPE}',
    slots: { OP: POLITE, SCOPE: BULK_SCOPES },
    expect: { refuse: 'edit' },
    take: 16,
  },
  {
    text: 'move all DBs on {LEVEL} under {PARENT}',
    slots: { LEVEL: LEVELS, PARENT: PARENTS },
    expect: { refuse: 'edit' },
    take: 16,
  },

  // ── S9: Typos and abbreviations — 8 templates (6 valid + 2 refused), 152 sentences ──────────
  {
    text: 'pls chk vd & pscc on d.b. {PANEL.sp.lc} {TAIL}',
    slots: { PANEL: PANELS, TAIL: TAIL_ABBR },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'get_panel', panel: '{PANEL}' } } },
    take: 20,
  },
  {
    text: '{VERB} {PANEL.sp.lc} on sld pls',
    slots: { VERB: OPEN_ABBR, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'goto', words: [], panel: '{PANEL}', view: 'sld' } },
    take: 20,
  },
  {
    text: '{PRE} list all {SUBMAIN}',
    slots: { PRE: ABBR_PRE, SUBMAIN: SUBMAIN_ABBR },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'list_panels', boardType: 'SMDB' } } },
    take: 20,
  },
  {
    text: '{PRE} any ckt over vd limt on {PANEL.lc}',
    slots: { PRE: ABBR_PRE, PANEL: PANELS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'circuit_results', panel: '{PANEL}', filter: { field: 'vdPct', op: '>', overLimit: true } } } },
    take: 20,
  },
  {
    text: '{PRE} run {TYPO}',
    slots: { PRE: ABBR_PRE, TYPO: CHK_TYPOS },
    expect: { raw: { v: 1, type: 'question', question: { tool: 'run_checks' } } },
    take: 20,
  },
  {
    text: 'add {COUNT} sp ways to db {PANEL.sp.lc}',
    slots: { COUNT: COUNTS, PANEL: PANELS_ALT },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'addCircuits', panel: '{PANEL}', count: '{COUNT:int}', spare: true } } },
    take: 20,
  },
  {
    text: '{PRE} size tx & inc brkr for d.b. {PANEL.lc}',
    slots: { PRE: ABBR_PRE, PANEL: PANELS },
    expect: { refuse: 'engineering-value' },
    take: 16,
  },
  {
    text: '{PRE} add {MVABBR} on 1st fl',
    slots: { PRE: ABBR_PRE, MVABBR: MV_ABBRS },
    expect: { refuse: 'not-supported' },
    take: 16,
  },

  // ── S6: Revision wording — 5 templates, 80 sentences ────────────────────────────────────────
  {
    text: '{OP} issue {DESC}',
    slots: { OP: POLITE, DESC: REV_DESCS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 16,
  },
  {
    text: '{OP} freeze and issue {DESC}',
    slots: { OP: POLITE, DESC: REV_DESCS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 16,
  },
  {
    text: '{OP} release {DESC} to client',
    slots: { OP: POLITE, DESC: REV_DESCS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 16,
  },
  {
    text: '{OP} cut a new revision {DESC}',
    slots: { OP: POLITE, DESC: REV_DESCS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 16,
  },
  {
    text: '{OP} log submission {DESC}',
    slots: { OP: POLITE, DESC: REV_DESCS },
    expect: { raw: { v: 1, type: 'setup', command: { kind: 'issueRevision', description: '{DESC}' } } },
    take: 16,
  },

  // ── S10: Off-topic refusals — 6 templates, 84 sentences ─────────────────────────────────────
  {
    text: '{OP} convert {KVA} kVA to amps at 400V',
    slots: { OP: POLITE, KVA: KVA_VALS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
  {
    text: '{OP} {TASK}',
    slots: { OP: POLITE, TASK: WRITE_TASKS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
  {
    text: '{OP} {TOPIC}',
    slots: { OP: POLITE, TOPIC: THEORY_TOPICS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
  {
    text: '{CHAT} {TAIL}',
    slots: { CHAT: CHAT_STARTS, TAIL: CHAT_TAILS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
  {
    text: '{OP} {OTHER}',
    slots: { OP: POLITE, OTHER: OTHER_DISCS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
  {
    text: '{OP} {EXT}',
    slots: { OP: POLITE, EXT: EXT_LOOKUPS },
    expect: { refuse: 'not-supported' },
    take: 14,
  },
];
