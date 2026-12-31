import type { MvSyncCubicle, MvSyncCubicleType, MvSyncPanel, Project } from '../types';
import {
  SYNC_BREAKER_A,
  SYNC_BREAKER_KA,
  SYNC_CT_PRIMARY_A,
  suggestCubicles,
  syncPanelsOf,
  syncSets,
  type SyncCheck,
  type SyncCubicleRow,
  type SyncPanelResult,
  type SyncSectionCase,
  type SyncSet,
  type SyncSharingRow
} from '../calc/mvSyncPanel';
import { addCubicle, patchCubicle, patchSyncPanel } from '../model/mvSyncEdit';
import { fmtFixed as fmt, fmtUpTo } from '../util/format';
import { mvFormOf, type MvForm } from './mvSubstationSheet';
import { cellName, STYLE, type SheetEdit, type SheetModel } from './sheet';

/** MV side → Sync panel sheets: the main cubicle schedule, plus the read-only load sharing and bus section tables
 * and the editable settings table. Suggested values show muted; clearing a cell reverts to the suggestion. */

export const SYNC_STATUS = 16;
export const SYNC_CABLE_SIZES = [35, 50, 70, 95, 120, 150, 185, 240, 300, 400] as const;

export const DEFAULT_CONTROL_SUPPLY = '110 V DC';
export const DEFAULT_SHARING = 'Equal % of kW and kvar';
export const DEFAULT_SYNC_WINDOW = 'Voltage 5 %, frequency 0.1 Hz, angle 10°';

export const SYNC_TYPE_LABELS: Record<MvSyncCubicleType, string> = {
  generator: 'Generator incomer',
  outgoing: 'Outgoing',
  'bus-vt': 'Bus VT',
  'bus-section': 'Bus section',
  'bus-riser': 'Bus riser',
  spare: 'Spare'
};

export const EDITABLE_SYNC_TYPES: readonly MvSyncCubicleType[] = ['generator', 'outgoing', 'bus-vt', 'spare'];

export const SYNC_CHECK_LABELS: Record<NonNullable<MvSyncCubicle['syncCheck']>, string> = {
  'auto-dead-or-step': 'Auto, dead bus or in step',
  'auto-in-step': 'Auto, in step with the grid',
  manual: 'Manual, in step',
  none: '—'
};

export const OUTGOING_TARGETS = [
  'MV switchboard A',
  'MV switchboard B',
  'MV switchboard A + B',
  'Other load'
] as const;

const FIXED_TYPES: ReadonlySet<MvSyncCubicleType> = new Set(['bus-section', 'bus-riser']);
const COLS = 18;
const COL_TITLES = [
  'NO.', 'NAME', 'TYPE',
  'FROM / TO', 'RATED kVA', 'DEMAND kVA', 'CURRENT A',
  'BREAKER A', 'kA',
  'CT RATIO', 'VT RATIO',
  'CABLE', 'LENGTH m',
  'RELAY FUNCTIONS',
  'SYNC CHECK', 'INTERLOCK',
  'STATUS', 'REMARKS'
];
const COL_WIDTHS = [34, 164, 138, 160, 60, 64, 62, 64, 46, 66, 74, 132, 54, 230, 170, 110, 52, 112];
const LEFT_COLS = new Set([0, 1, 2, 3, 11, 13, 14, 15, 17]);

const BREAKER_A_CHOICES = [...SYNC_BREAKER_A.map(String), '—'];
const BREAKER_KA_CHOICES = [...SYNC_BREAKER_KA.map((v) => fmtUpTo(v, 1)), '—'];
const CT_CHOICES = [...SYNC_CT_PRIMARY_A.flatMap((p) => [`${p}/1`, `${p}/5`]), '—'];
const CABLE_CHOICES = [...SYNC_CABLE_SIZES.flatMap((s) => [`3C × ${s} mm² Cu`, `3C × ${s} mm² Al`]), '—'];
const TYPE_CHOICES = EDITABLE_SYNC_TYPES.map((t) => SYNC_TYPE_LABELS[t]);
const SYNC_CHECK_CHOICES = [
  SYNC_CHECK_LABELS['auto-dead-or-step'],
  SYNC_CHECK_LABELS['auto-in-step'],
  SYNC_CHECK_LABELS.manual,
  '—'
];

export type MvSyncRow =
  | { type: 'label'; section: 'A' | 'B' | 'bus' | 'main' }
  | { type: 'cubicle'; row: SyncCubicleRow; severity: 'ok' | 'warn' | 'bad' | 'none' }
  | { type: 'subtotal'; section: 'A' | 'B' }
  | { type: 'total' }
  | { type: 'blank' };

export interface MvSyncSheet extends SheetModel {
  panelId: string;
  section?: 'A' | 'B';
  lastSection: 'A' | 'B';
  vtRatio: string;
  rows: MvSyncRow[];
  form: MvForm;
}

export interface SyncSharingSheet extends SheetModel {
  rows: SyncSharingRow[];
}

export interface SyncSectionSheet extends SheetModel {
  rows: SyncSectionCase[];
}

export type SyncSettingKey = 'startNext' | 'stopSet' | 'clearing' | 'sharing' | 'startOrder' | 'neutralEarthing' | 'syncWindow';

export interface SyncSettingsSheet extends SheetModel {
  keys: SyncSettingKey[];
}

const key = (s: string) => s.trim().toLowerCase();
const blank = (v: string) => v === '' || v === '—';
const decimal = (v: string) => (/^-?(\d+(\.\d*)?|\.\d+)$/.test(v) ? Number(v) : NaN);
const numOf = (v: string, unit?: RegExp) =>
  decimal((unit ? v.replace(unit, '') : v).trim().replace(/[−–]/g, '-').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
const setsWord = (n: number) => `${n} SET${n === 1 ? '' : 'S'}`;

/** VT ratio string for the panel's system voltage, e.g. "11/0.11". */
export const vtRatioOf = (kv: number | undefined): string => (kv ? `${fmtUpTo(kv, 2)}/0.11` : '11/0.11');

/** Generator set label as shown in the FROM / TO column and dropdown. */
export const syncSetLabel = (s: SyncSet): string => (s.stepUp ? `${s.label} (step-up)` : s.label);

/** Outgoing target text shown in the FROM / TO cell. */
function outgoingFromTo(row: SyncCubicleRow): string {
  const c = row.cubicle;
  if (c.toSection === 'A') return OUTGOING_TARGETS[0];
  if (c.toSection === 'B') return OUTGOING_TARGETS[1];
  if (c.toSection === 'both') return OUTGOING_TARGETS[2];
  return c.toName?.trim() ? row.connectedTo : OUTGOING_TARGETS[3];
}

function shortCheck(c: SyncCheck): string {
  const own: Record<string, string> = {
    'Duplicate set': 'duplicate set',
    'Generator set': 'set not found',
    'Breaker rating': 'breaker A low',
    'Fault rating': 'breaker kA low',
    'CT ratio': c.status === 'bad' ? 'CT ratio low' : 'CT margin low',
    'Cable fault withstand': 'cable too small',
    'Cable current rating': 'cable rating low'
  };
  return own[c.label] ?? c.label.toLowerCase();
}

function statusOf(row: SyncCubicleRow): { text: string; severity: 'ok' | 'warn' | 'bad' | 'none' } {
  const bad = row.checks.find((c) => c.status === 'bad');
  if (bad) return { text: shortCheck(bad), severity: 'bad' };
  const warn = row.checks.find((c) => c.status === 'warn');
  if (warn) return { text: shortCheck(warn), severity: 'warn' };
  if (row.cubicle.type === 'spare') return { text: '', severity: 'none' };
  return { text: '✓', severity: 'ok' };
}

function supplyLineOf(result: SyncPanelResult): string {
  const activeSets = result.sections.flatMap((s) => s.sets);
  const sameKva = activeSets.length > 0 && activeSets.every((s) => s.kva === activeSets[0].kva);
  const hasStandby = activeSets.some((s) => s.standby);
  const setsText = !activeSets.length
    ? ''
    : sameKva
      ? `${activeSets.length} × ${fmt(activeSets[0].kva, 0)} kVA${hasStandby ? ' (N+1)' : ''}`
      : `${setsWord(activeSets.length)} · ${fmt(result.totals.installedKva, 0)} kVA`;
  const fedSecs = new Set<string>();
  for (const r of result.rows) {
    if (r.cubicle.type !== 'outgoing' || !r.cubicle.toSection) continue;
    if (r.cubicle.toSection === 'both') { fedSecs.add('A'); fedSecs.add('B'); }
    else fedSecs.add(r.cubicle.toSection);
  }
  const feedsText = fedSecs.size ? `FEEDS MV SWITCHBOARD${result.sectionsCount === 2 ? ` (${[...fedSecs].sort().join(', ')})` : ''}` : '';
  return [
    result.panel.name.toUpperCase(),
    result.kv ? `${fmtUpTo(result.kv, 1)} kV` : '',
    setsText,
    `${result.sectionsCount} BUS SECTION${result.sectionsCount === 1 ? '' : 'S'}`,
    feedsText
  ].filter(Boolean).join(' · ');
}

/** A change of a cubicle's type, with the fields the new type does not have taken out. */
export function typeChange(type: MvSyncCubicleType): Partial<Omit<MvSyncCubicle, 'id'>> {
  const wired = type === 'generator' || type === 'outgoing';
  return {
    type,
    ...(type !== 'generator' ? { sourceId: undefined, setNo: undefined } : {}),
    ...(type !== 'outgoing' ? { toSection: undefined, toName: undefined, toKva: undefined, toDemandKva: undefined, toPf: undefined } : {}),
    ...(!wired ? { cableMm2: undefined, cableMetal: undefined, cableRatedA: undefined, lengthM: undefined, ctPrimaryA: undefined, ctSecondaryA: undefined } : {}),
    ...(type === 'bus-vt' ? { breakerA: undefined, breakerKa: undefined, syncCheck: undefined } : {})
  };
}

function hasChange<T extends object>(cur: T, patch: Partial<T>): boolean {
  for (const [k, v] of Object.entries(patch)) {
    const old = (cur as Record<string, unknown>)[k];
    if (Array.isArray(v) && Array.isArray(old)) {
      if (v.length !== old.length || v.some((x, i) => x !== old[i])) return true;
    } else if (old !== v) {
      return true;
    }
  }
  return false;
}

export function buildMvSyncSheet(project: Project, result: SyncPanelResult, opts?: { section?: 'A' | 'B' }): MvSyncSheet {
  const vtRatio = vtRatioOf(result.kv);
  const allSets = syncSets(project, result.panel.gridSourceId);
  const genChoices = [...allSets.map(syncSetLabel), '—'];
  const vtChoices = [vtRatio, '—'];
  const filterSec = result.sectionsCount === 2 ? opts?.section : undefined;
  const lastSection: 'A' | 'B' = filterSec ?? (result.sectionsCount === 2 ? 'B' : 'A');

  const rows: MvSyncRow[] = [];
  const data: (string | number)[][] = [];
  const merges: Record<string, [number, number]> = {};
  const styles: Record<string, string> = {};
  const line = () => Array<string | number>(COLS).fill('');
  const setStyle = (x: number, y: number, st: string) => { styles[cellName(x, y)] = st; };

  const pushLabel = (section: 'A' | 'B' | 'bus' | 'main', text: string) => {
    const l = line();
    l[0] = text;
    const y = rows.length;
    merges[cellName(0, y)] = [COLS, 1];
    for (let x = 0; x < COLS; x++) setStyle(x, y, STYLE.label);
    rows.push({ type: 'label', section });
    data.push(l);
  };

  const pushCubicle = (r: SyncCubicleRow) => {
    const c = r.cubicle;
    const isRiser = c.type === 'bus-riser';
    const isVt = c.type === 'bus-vt';
    const isFixed = FIXED_TYPES.has(c.type);
    const hasBreaker = c.type === 'generator' || c.type === 'outgoing' || c.type === 'bus-section' || c.type === 'spare';
    const hasCt = c.type === 'generator' || c.type === 'outgoing' || c.type === 'bus-section';
    const hasCable = c.type === 'generator' || c.type === 'outgoing';
    const st = statusOf(r);

    const l = line();
    l[0] = r.no;
    l[1] = r.name;
    l[2] = SYNC_TYPE_LABELS[c.type];
    l[3] = c.type === 'outgoing' ? outgoingFromTo(r) : r.connectedTo;
    l[4] = r.ratedKva !== undefined ? fmt(r.ratedKva, 0) : '—';
    l[5] = r.demandKva !== undefined ? fmt(r.demandKva, 0) : '—';
    l[6] = r.currentA !== undefined ? fmt(r.currentA, 1) : '—';
    l[7] = hasBreaker && r.breakerA !== undefined ? String(r.breakerA) : '—';
    l[8] = hasBreaker && r.breakerKa !== undefined ? fmtUpTo(r.breakerKa, 1) : '—';
    l[9] = hasCt && r.ctPrimaryA !== undefined && r.ctSecondaryA !== undefined ? `${r.ctPrimaryA}/${r.ctSecondaryA}` : '—';
    l[10] = isRiser ? '—' : r.vt ? vtRatio : '—';
    l[11] = hasCable && r.cableMm2 !== undefined && r.cableMetal ? `3C × ${r.cableMm2} mm² ${r.cableMetal === 'al' ? 'Al' : 'Cu'}` : '—';
    l[12] = hasCable ? (c.lengthM !== undefined ? fmtUpTo(c.lengthM, 1) : '') : '—';
    l[13] = isRiser ? '—' : r.relays.length ? r.relays.join(', ') : '—';
    l[14] = isRiser ? '—' : isVt ? 'Bus reference' : SYNC_CHECK_LABELS[r.syncCheck];
    l[15] = isRiser ? '—' : (c.interlock ?? '');
    l[16] = st.text;
    l[17] = c.remarks ?? '';

    const y = rows.length;
    for (const x of [0, 4, 5, 6, 16]) setStyle(x, y, STYLE.calc);
    if (isFixed) setStyle(2, y, STYLE.calc);
    if (c.type !== 'generator' && c.type !== 'outgoing') setStyle(3, y, STYLE.calc);
    if (!hasBreaker) { setStyle(7, y, STYLE.calc); setStyle(8, y, STYLE.calc); }
    else {
      if (r.suggested.has('breakerA')) setStyle(7, y, STYLE.muted);
      if (r.suggested.has('breakerKa')) setStyle(8, y, STYLE.muted);
    }
    if (!hasCt) setStyle(9, y, STYLE.calc);
    else if (r.suggested.has('ctPrimaryA') && r.suggested.has('ctSecondaryA')) setStyle(9, y, STYLE.muted);
    if (isRiser) setStyle(10, y, STYLE.calc);
    if (!hasCable) { setStyle(11, y, STYLE.calc); setStyle(12, y, STYLE.calc); }
    else if (r.suggested.has('cableMm2') && r.suggested.has('cableMetal')) setStyle(11, y, STYLE.muted);
    if (isRiser) { setStyle(13, y, STYLE.calc); setStyle(14, y, STYLE.calc); setStyle(15, y, STYLE.calc); }
    else if (isVt) setStyle(14, y, STYLE.calc);

    rows.push({ type: 'cubicle', row: r, severity: st.severity });
    data.push(l);
  };

  const pushSubtotal = (section: 'A' | 'B') => {
    const sum = result.sections.find((s) => s.section === section);
    const n = sum?.sets.length ?? 0;
    const l = line();
    l[0] = `SECTION ${section} · ${setsWord(n)}`;
    l[4] = fmt(sum?.ratedKva ?? 0, 0);
    l[5] = fmt(sum?.demandKva ?? 0, 0);
    const y = rows.length;
    merges[cellName(0, y)] = [4, 1];
    for (let x = 0; x < COLS; x++) setStyle(x, y, `${STYLE.calc};font-weight:700`);
    rows.push({ type: 'subtotal', section });
    data.push(l);
  };

  const pushTotal = () => {
    const totalSets = result.sections.reduce((n, s) => n + s.sets.length, 0);
    const l = line();
    l[0] = `WHOLE PANEL · ${setsWord(totalSets)} · ${fmt(result.totals.firmKva, 0)} kVA FIRM`;
    l[4] = fmt(result.totals.installedKva, 0);
    l[5] = fmt(result.totals.demandKva, 0);
    l[6] = result.totals.demandA !== undefined ? fmt(result.totals.demandA, 1) : '—';
    const y = rows.length;
    merges[cellName(0, y)] = [4, 1];
    for (let x = 0; x < COLS; x++) setStyle(x, y, `${STYLE.calc};font-weight:700`);
    rows.push({ type: 'total' });
    data.push(l);
  };

  const secHeader = (section: 'A' | 'B') => {
    const names = result.sections.find((s) => s.section === section)?.sets.map((s) => s.label).join(', ');
    return `SECTION ${section} — ${result.busbarA} A BUSBAR${names ? ` · ${names}` : ''}`;
  };

  if (result.sectionsCount === 1) {
    const names = result.sections[0]?.sets.map((s) => s.label).join(', ');
    pushLabel('main', `BUSBAR — ${result.busbarA} A${names ? ` · ${names}` : ''}`);
    result.rows.forEach(pushCubicle);
    pushTotal();
  } else {
    const rowsA = result.rows.filter((r) => r.cubicle.section === 'A' && !FIXED_TYPES.has(r.cubicle.type));
    const rowsBus = result.rows.filter((r) => FIXED_TYPES.has(r.cubicle.type));
    const rowsB = result.rows.filter((r) => r.cubicle.section === 'B' && !FIXED_TYPES.has(r.cubicle.type));
    if (!filterSec || filterSec === 'A') {
      pushLabel('A', secHeader('A'));
      rowsA.forEach(pushCubicle);
      pushSubtotal('A');
    }
    if (!filterSec && rowsBus.length) {
      pushLabel('bus', 'BUS SECTION A–B');
      rowsBus.forEach(pushCubicle);
    }
    if (!filterSec || filterSec === 'B') {
      pushLabel('B', secHeader('B'));
      rowsB.forEach(pushCubicle);
      pushSubtotal('B');
    }
    if (!filterSec) pushTotal();
  }

  rows.push({ type: 'blank' });
  data.push(line());

  const sources: Record<number, string[]> = {
    2: TYPE_CHOICES,
    3: [...OUTGOING_TARGETS],
    7: BREAKER_A_CHOICES,
    8: BREAKER_KA_CHOICES,
    9: CT_CHOICES,
    10: vtChoices,
    11: CABLE_CHOICES,
    14: SYNC_CHECK_CHOICES
  };

  const editable = (y: number, x: number): boolean => {
    const r = rows[y];
    if (!r || r.type === 'label' || r.type === 'subtotal' || r.type === 'total') return false;
    if (r.type === 'blank') return x === 1;
    const t = r.row.cubicle.type;
    if (t === 'bus-riser') return x === 1 || x === 17;
    if (x === 1 || x === 10 || x === 13 || x === 15 || x === 17) return true;
    if (x === 2) return !FIXED_TYPES.has(t);
    if (x === 3 || x === 11 || x === 12) return t === 'generator' || t === 'outgoing';
    if (x === 7 || x === 8) return t === 'generator' || t === 'outgoing' || t === 'bus-section' || t === 'spare';
    if (x === 9) return t === 'generator' || t === 'outgoing' || t === 'bus-section';
    if (x === 14) return t !== 'bus-vt';
    return false;
  };

  const choicesAt = (y: number, x: number): string[] | undefined => {
    if (x !== 3) return undefined;
    const r = rows[y];
    if (r?.type !== 'cubicle') return undefined;
    if (r.row.cubicle.type === 'generator') return genChoices;
    if (r.row.cubicle.type === 'outgoing') return [...OUTGOING_TARGETS];
    return undefined;
  };

  const form = mvFormOf(project, 'SCHEDULE OF MV SYNCHRONISING PANEL');
  form.supplyLine = supplyLineOf(result);

  return {
    panelId: result.panel.id,
    ...(filterSec ? { section: filterSec } : {}),
    lastSection,
    vtRatio,
    cols: COL_TITLES.map((title, x) => ({
      title,
      width: COL_WIDTHS[x],
      input: x !== 0 && x !== 4 && x !== 5 && x !== 6 && x !== 16,
      align: LEFT_COLS.has(x) ? 'left' : 'center',
      source: sources[x]
    })),
    data,
    merges,
    groups: [
      { title: 'PANEL', colspan: 3 },
      { title: 'CONNECTED TO', colspan: 4 },
      { title: 'CIRCUIT BREAKER', colspan: 2 },
      { title: 'INSTRUMENTS', colspan: 2 },
      { title: 'CABLE', colspan: 2 },
      { title: 'PROTECTION', colspan: 1 },
      { title: 'CONTROL', colspan: 2 },
      { title: '', colspan: 2 }
    ],
    styles,
    editable,
    choicesAt,
    freezeColumns: 2,
    shape: JSON.stringify([
      result.panel.id,
      filterSec ?? null,
      vtRatio,
      genChoices,
      rows.map((r) => (r.type === 'cubicle' ? `${r.row.cubicle.id}:${r.row.cubicle.type}` : r.type === 'label' ? `label:${r.section}` : r.type === 'subtotal' ? `sub:${r.section}` : r.type)),
      merges
    ]),
    rows,
    form
  };
}

/** Apply typed, picked or pasted edits to the synchronising panel schedule. Refused cells report the cell and value
 * without stopping other edits; clearing or "—" reverts to the suggested value, except VT "—" (false) and SYNC CHECK "—" ('none'). */
export function applyMvSyncEdits(
  project: Project,
  panelId: string,
  sheet: MvSyncSheet,
  edits: SheetEdit[]
): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;

  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const row = sheet.rows[e.y];
    const v = String(e.value ?? '').trim();

    if (row.type === 'blank') {
      if (!v) continue;
      const panel = syncPanelsOf(p).find((x) => x.id === panelId);
      if (!panel) continue;
      const before = new Set((panel.cubicles ?? suggestCubicles(p, panel)).map((c) => c.id));
      const added = addCubicle(p, panelId, 'spare', sheet.lastSection);
      const nextPanel = syncPanelsOf(added).find((x) => x.id === panelId);
      const created = nextPanel?.cubicles?.find((c) => !before.has(c.id));
      p = created ? patchCubicle(added, panelId, created.id, { name: v }) : added;
      messages.push(`Added spare ${v} (undo with ⌘Z)`);
      continue;
    }

    if (row.type !== 'cubicle') continue;
    const id = row.row.cubicle.id;
    const panel = syncPanelsOf(p).find((x) => x.id === panelId);
    if (!panel) continue;
    const cubicles = panel.cubicles ?? suggestCubicles(p, panel);
    const cur = cubicles.find((c) => c.id === id);
    if (!cur) continue;

    // Unchanged and not a muted suggestion being pinned: nothing to do.
    if (v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;

    const colTitle = sheet.cols[e.x].title;
    const where = `${row.row.no} ${colTitle}`;
    let patch: Partial<Omit<MvSyncCubicle, 'id'>> | undefined;

    switch (e.x) {
      case 1:
        patch = { name: blank(v) ? undefined : v };
        break;
      case 2: {
        const matched = EDITABLE_SYNC_TYPES.find((t) => key(SYNC_TYPE_LABELS[t]) === key(v) || key(t) === key(v));
        if (!matched) {
          rejected.push(`${where} "${v}": choose Generator incomer, Outgoing, Bus VT or Spare`);
          break;
        }
        patch = typeChange(matched);
        break;
      }
      case 3: {
        if (cur.type === 'generator') {
          if (blank(v)) { patch = { sourceId: undefined, setNo: undefined }; break; }
          const sets = syncSets(p, panel.gridSourceId);
          const found = sets.find((s) => key(syncSetLabel(s)) === key(v) || key(s.label) === key(v) || key(s.key) === key(v));
          if (!found) { rejected.push(`${where} "${v}": unknown generator set`); break; }
          patch = { sourceId: found.sourceId, setNo: found.setNo };
        } else if (cur.type === 'outgoing') {
          const kv = key(v);
          const grid = (p.gridSources ?? []).find((g) => g.id === panel.gridSourceId);
          const swb = key(grid?.name || 'MV switchboard');
          const clearOther = { toName: undefined, toKva: undefined, toDemandKva: undefined, toPf: undefined };
          if (kv === key(OUTGOING_TARGETS[0]) || kv === `${swb}, section a`) patch = { toSection: 'A', ...clearOther };
          else if (kv === key(OUTGOING_TARGETS[1]) || kv === `${swb}, section b`) patch = { toSection: 'B', ...clearOther };
          else if (kv === key(OUTGOING_TARGETS[2]) || kv === `${swb}, sections a & b`) patch = { toSection: 'both', ...clearOther };
          else if (kv === key(OUTGOING_TARGETS[3]) || blank(v)) patch = { toSection: undefined };
          else rejected.push(`${where} "${v}": choose an MV switchboard section or Other load`);
        }
        break;
      }
      case 7: {
        if (blank(v)) { patch = { breakerA: undefined }; break; }
        const n = numOf(v, /\s*A$/i);
        if (!Number.isFinite(n) || n <= 0) { rejected.push(`${where} "${v}": enter a rating above 0 A`); break; }
        patch = { breakerA: n };
        break;
      }
      case 8: {
        if (blank(v)) { patch = { breakerKa: undefined }; break; }
        const n = numOf(v, /\s*kA$/i);
        if (!Number.isFinite(n) || n <= 0) { rejected.push(`${where} "${v}": enter a breaking capacity above 0 kA`); break; }
        patch = { breakerKa: n };
        break;
      }
      case 9: {
        if (blank(v)) { patch = { ctPrimaryA: undefined, ctSecondaryA: undefined }; break; }
        const m = /^([^/]+)\/\s*([^/\s]+)\s*A?$/i.exec(v);
        const primary = m ? numOf(m[1]) : NaN;
        const secondary = m ? numOf(m[2]) : NaN;
        if (!m || !Number.isFinite(primary) || primary <= 0 || (secondary !== 1 && secondary !== 5)) {
          rejected.push(`${where} "${v}": enter a CT ratio such as 150/1 or 150/5`);
          break;
        }
        patch = { ctPrimaryA: primary, ctSecondaryA: secondary };
        break;
      }
      case 10: {
        if (v === '') { patch = { vt: undefined }; break; }
        if (v === '—' || /^(none|no|false)$/i.test(v)) { patch = { vt: false }; break; }
        if (key(v) === key(sheet.vtRatio) || /^(yes|true)$/i.test(v) || /^\d+(?:\.\d+)?\s*\/\s*0\.11$/i.test(v)) {
          patch = { vt: true };
          break;
        }
        rejected.push(`${where} "${v}": choose ${sheet.vtRatio} or —`);
        break;
      }
      case 11: {
        if (blank(v)) { patch = { cableMm2: undefined, cableMetal: undefined }; break; }
        const m = /^(?:3C\s*[×x]\s*)?([\d.,]+)\s*(?:mm²|mm2)?\s*(cu|al)$/i.exec(v);
        const mm2 = m ? numOf(m[1]) : NaN;
        const metal = m ? (m[2].toLowerCase() as 'cu' | 'al') : undefined;
        if (!m || !metal || !(SYNC_CABLE_SIZES as readonly number[]).includes(mm2)) {
          rejected.push(`${where} "${v}": choose a standard MV cable (35 to 400 mm² Cu or Al)`);
          break;
        }
        patch = { cableMm2: mm2, cableMetal: metal };
        break;
      }
      case 12: {
        if (blank(v)) { patch = { lengthM: undefined }; break; }
        const n = numOf(v, /\s*m$/i);
        if (!Number.isFinite(n) || n < 0) { rejected.push(`${where} "${v}": enter a length of 0 or more`); break; }
        patch = { lengthM: n };
        break;
      }
      case 13: {
        if (blank(v)) { patch = { relays: undefined }; break; }
        const list = v.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
        patch = { relays: list.length ? list : undefined };
        break;
      }
      case 14: {
        if (v === '') { patch = { syncCheck: undefined }; break; }
        if (v === '—' || key(v) === 'none') { patch = { syncCheck: 'none' }; break; }
        const found = (Object.entries(SYNC_CHECK_LABELS) as [NonNullable<MvSyncCubicle['syncCheck']>, string][])
          .find(([k, label]) => key(label) === key(v) || key(k) === key(v));
        if (!found) { rejected.push(`${where} "${v}": not a sync check option`); break; }
        patch = { syncCheck: found[0] };
        break;
      }
      case 15:
        patch = { interlock: blank(v) ? undefined : v };
        break;
      case 17:
        patch = { remarks: v === '' ? undefined : v };
        break;
      default:
        continue;
    }

    if (!patch || !hasChange(cur, patch)) continue;
    const next = patchCubicle(p, panelId, id, patch);
    if (next !== p) {
      p = next;
      messages.push(`Updated ${row.row.no} ${patch.name ?? row.row.name} (undo with ⌘Z)`);
    }
  }

  return { project: p, rejected, messages };
}

/** Read-only load sharing and starting table for a synchronising panel. */
export function buildSyncSharingSheet(result: SyncPanelResult): SyncSharingSheet {
  const titles = ['SETS RUNNING', 'CAPACITY kVA', 'CAPACITY kW', 'LOAD kVA', 'LOAD kW', 'LOADING', 'CHECK'];
  const widths = [96, 104, 104, 88, 88, 92, 260];
  const styles: Record<string, string> = {};
  const data = result.sharing.map((r, y) => {
    for (let x = 0; x < titles.length; x++) styles[cellName(x, y)] = STYLE.calc;
    return [
      String(r.running),
      fmt(r.capacityKva, 0),
      fmt(r.capacityKw, 0),
      fmt(r.loadKva, 0),
      fmt(r.loadKw, 0),
      r.loadingPct !== undefined ? `${fmt(r.loadingPct, 1)} %` : '—',
      r.text
    ];
  });
  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: false, align: x === 6 ? 'left' : 'center' })),
    data,
    merges: {},
    groups: [],
    styles,
    editable: () => false,
    shape: JSON.stringify(['sharing', result.panel.id, result.sharing.length]),
    rows: result.sharing
  };
}

/** Read-only bus sections comparison table; undefined when the panel has only one bus section. */
export function buildSyncSectionSheet(result: SyncPanelResult): SyncSectionSheet | undefined {
  if (result.sectionsCount < 2) return undefined;
  const titles = ['RUNNING', 'SETS', 'CAPACITY kW', 'LOAD kW', 'LOADING', 'ONE SET OUT', 'FAULT FROM THE SETS kA', 'CHECK'];
  const widths = [180, 96, 100, 88, 84, 96, 136, 260];
  const styles: Record<string, string> = {};
  const runningLabel = (bus: SyncSectionCase['bus']) =>
    bus === 'A + B' ? 'Closed: A + B together' : `Open: section ${bus} alone`;
  const data = result.sectionCases.map((c, y) => {
    for (let x = 0; x < titles.length; x++) styles[cellName(x, y)] = STYLE.calc;
    return [
      runningLabel(c.bus),
      c.sets.length ? c.sets.map((s) => s.label).join(', ') : '—',
      fmt(c.capacityKw, 0),
      fmt(c.loadKw, 0),
      c.loadingPct !== undefined ? `${fmt(c.loadingPct, 1)} %` : '—',
      c.oneOutPct !== undefined ? `${fmt(c.oneOutPct, 1)} %` : '—',
      c.setsFaultKa !== undefined ? fmt(c.setsFaultKa, 1) : '—',
      c.text
    ];
  });
  return {
    cols: titles.map((title, x) => ({ title, width: widths[x], input: false, align: x === 0 || x === 7 ? 'left' : 'center' })),
    data,
    merges: {},
    groups: [],
    styles,
    editable: () => false,
    shape: JSON.stringify(['sections', result.panel.id, result.sectionCases.length]),
    rows: result.sectionCases
  };
}

/** Editable panel settings table (SETTING / VALUE). Suggested defaults show muted. */
export function buildSyncSettingsSheet(result: SyncPanelResult): SyncSettingsSheet {
  const p = result.panel;
  const orderedSets = result.sharing.length
    ? result.sharing[result.sharing.length - 1].sets
    : result.sections.flatMap((s) => s.sets);

  const items: { k: SyncSettingKey; label: string; value: string; muted: boolean }[] = [
    {
      k: 'startNext',
      label: 'Start the next set above',
      value: `${fmtUpTo(p.startNextPct ?? 90, 1)} % for ${fmtUpTo(p.startNextS ?? 10, 1)} s`,
      muted: p.startNextPct === undefined && p.startNextS === undefined
    },
    {
      k: 'stopSet',
      label: 'Stop a set when the rest stay below',
      value: `${fmtUpTo(p.stopSetPct ?? 75, 1)} %`,
      muted: p.stopSetPct === undefined
    },
    {
      k: 'clearing',
      label: 'Fault clearing time',
      value: `${fmtUpTo(result.clearingS, 2)} s`,
      muted: p.clearingS === undefined
    },
    {
      k: 'sharing',
      label: 'Sharing',
      value: p.sharing || DEFAULT_SHARING,
      muted: !p.sharing
    },
    {
      k: 'startOrder',
      label: 'Start order',
      value: orderedSets.length ? orderedSets.map((s) => s.label).join(', ') : '—',
      muted: !p.startOrder?.length
    },
    {
      k: 'neutralEarthing',
      label: 'Neutral earthing',
      value: p.neutralEarthing || '—',
      muted: !p.neutralEarthing
    },
    {
      k: 'syncWindow',
      label: 'Sync window',
      value: p.syncWindow || DEFAULT_SYNC_WINDOW,
      muted: !p.syncWindow
    }
  ];

  const styles: Record<string, string> = {};
  const data = items.map((it, y) => {
    styles[cellName(0, y)] = STYLE.calc;
    if (it.muted) styles[cellName(1, y)] = STYLE.muted;
    return [it.label, it.value];
  });

  return {
    cols: [
      { title: 'SETTING', width: 260, input: false, align: 'left' },
      { title: 'VALUE', width: 320, input: true, align: 'left' }
    ],
    data,
    merges: {},
    groups: [],
    styles,
    editable: (y, x) => x === 1 && y >= 0 && y < items.length,
    shape: JSON.stringify(['settings', result.panel.id]),
    keys: items.map((it) => it.k)
  };
}

/** Apply edits to the synchronising panel's Settings grid. */
export function applySyncSettingsEdits(
  project: Project,
  panelId: string,
  sheet: SyncSettingsSheet,
  edits: SheetEdit[]
): { project: Project; rejected: string[]; messages: string[] } {
  const rejected: string[] = [];
  const messages: string[] = [];
  let p = project;

  for (const e of edits) {
    if (!sheet.editable(e.y, e.x)) continue;
    const settingKey = sheet.keys[e.y];
    const label = String(sheet.data[e.y][0]);
    const v = String(e.value ?? '').trim();
    const cur = syncPanelsOf(p).find((x) => x.id === panelId);
    if (!cur) continue;
    if (v === String(sheet.data[e.y][e.x]) && sheet.styles[cellName(e.x, e.y)] !== STYLE.muted) continue;

    let patch: Partial<Omit<MvSyncPanel, 'id'>> | undefined;
    switch (settingKey) {
      case 'startNext': {
        if (blank(v)) { patch = { startNextPct: undefined, startNextS: undefined }; break; }
        const both = /^(.+?)\s*%?\s+for\s+(.+?)\s*s?$/i.exec(v);
        if (both) {
          const pct = numOf(both[1], /\s*%$/);
          const sec = numOf(both[2], /\s*s$/i);
          if (!Number.isFinite(pct) || pct <= 0 || pct > 100 || !Number.isFinite(sec) || sec < 0) {
            rejected.push(`${label} "${v}": enter a percentage (1 to 100) and non-negative time in s`);
            break;
          }
          patch = { startNextPct: pct, startNextS: sec };
        } else {
          const pct = numOf(v, /\s*%$/);
          if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
            rejected.push(`${label} "${v}": enter e.g. 90 % for 10 s`);
            break;
          }
          patch = { startNextPct: pct };
        }
        break;
      }
      case 'stopSet': {
        if (blank(v)) { patch = { stopSetPct: undefined }; break; }
        const pct = numOf(v, /\s*%$/);
        if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
          rejected.push(`${label} "${v}": enter a percentage from 1 to 100`);
          break;
        }
        patch = { stopSetPct: pct };
        break;
      }
      case 'clearing': {
        if (blank(v)) { patch = { clearingS: undefined }; break; }
        const sec = numOf(v, /\s*s$/i);
        if (!Number.isFinite(sec) || sec <= 0) {
          rejected.push(`${label} "${v}": enter a clearing time above 0 s`);
          break;
        }
        patch = { clearingS: sec };
        break;
      }
      case 'sharing':
        patch = { sharing: blank(v) ? undefined : v };
        break;
      case 'startOrder': {
        if (blank(v)) { patch = { startOrder: undefined }; break; }
        const tokens = v.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
        if (!tokens.length) { patch = { startOrder: undefined }; break; }
        const sets = syncSets(p, cur.gridSourceId);
        const keys: string[] = [];
        const seen = new Set<string>();
        let err: string | undefined;
        for (const tok of tokens) {
          const found = sets.find((s) => key(s.label) === key(tok) || key(s.key) === key(tok));
          if (!found) { err = `${label} "${v}": unknown set "${tok}"`; break; }
          if (seen.has(found.key)) { err = `${label} "${v}": "${tok}" is repeated`; break; }
          seen.add(found.key);
          keys.push(found.key);
        }
        if (err) { rejected.push(err); break; }
        patch = { startOrder: keys };
        break;
      }
      case 'neutralEarthing':
        patch = { neutralEarthing: blank(v) ? undefined : v };
        break;
      case 'syncWindow':
        patch = { syncWindow: blank(v) ? undefined : v };
        break;
    }

    if (!patch || !hasChange(cur, patch)) continue;
    const next = patchSyncPanel(p, panelId, patch);
    if (next !== p) {
      p = next;
      messages.push(`Updated ${label.toLowerCase()} (undo with ⌘Z)`);
    }
  }

  return { project: p, rejected, messages };
}
