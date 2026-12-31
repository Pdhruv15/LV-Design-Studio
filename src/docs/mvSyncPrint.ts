import { syncPanel, syncPanelsOf, type SyncPanelResult } from '../calc/mvSyncPanel';
import { revisionStamp } from '../model/revisions';
import type { MvSyncPanel, Project } from '../types';
import { escapeHtmlAttr as esc } from '../util/escape';
import { fmtDate, fmtFixed as fmt, fmtUpTo } from '../util/format';
import { buildMvSyncSheet, DEFAULT_CONTROL_SUPPLY, DEFAULT_SHARING, DEFAULT_SYNC_WINDOW, type MvSyncSheet } from './mvSyncSheet';
import { pageFrameCss } from './printDoc';
import { PRINT } from './printStyles';

/** The printed MV synchronising panel schedule (black and white, A3 landscape): its own sheet, and a section of the
 * MV design report. The rows are the grid's own, so the print and the screen agree. */

const HEADS: [string, 'c' | 'n' | ''][] = [['Panel', 'c'], ['Description', ''], ['Connected to', ''], ['Rated kVA', 'n'], ['Demand kVA', 'n'], ['Current A', 'n'],
  ['Breaker A / kA', 'c'], ['CT ratio', 'c'], ['VT ratio', 'c'], ['Cable and length', ''], ['Relay functions', ''], ['Remarks', '']];
const RELAY_NAMES: Record<string, string> = {
  '25': 'synchronising check', '27/59': 'under and over voltage', '81': 'frequency', '32R': 'reverse power', '40': 'loss of excitation',
  '46': 'unbalanced current', '50/51': 'overcurrent', '51N': 'earth fault', '50N/51N': 'earth fault'
};
const OPERATION: Record<NonNullable<MvSyncPanel['operation']>, string> = {
  island: 'Island', 'short-parallel': 'Island, short parallel on return', continuous: 'Continuous parallel'
};

const dash = (v: string | number | undefined) => (v === undefined || v === '' ? '—' : String(v));
const td = (v: string, i: number) => `<td${HEADS[i][1] ? ` class="${HEADS[i][1]}"` : ''}>${esc(v)}</td>`;

/** Every stored or suggested panel of the project with its calculation and grid rows. */
export function syncPrintPanels(project: Project): { result: SyncPanelResult; sheet: MvSyncSheet }[] {
  return syncPanelsOf(project).map((panel) => {
    const result = syncPanel(project, panel);
    return { result, sheet: buildMvSyncSheet(project, result) };
  });
}

function scheduleTable(sheet: MvSyncSheet, result: SyncPanelResult): string {
  const standby = new Set(result.sections.flatMap((s) => s.sets).filter((s) => s.standby).map((s) => `${s.sourceId}#${s.setNo}`));
  const body = sheet.rows.map((r, y) => {
    const l = sheet.data[y].map(String);
    if (r.type === 'blank') return '';
    if (r.type === 'label') return `<tr class="group"><td colspan="${HEADS.length}">${esc(l[0])}</td></tr>`;
    if (r.type === 'subtotal' || r.type === 'total') {
      return `<tr class="tot"><td colspan="3">${esc(l[0])}</td>${td(l[4], 3)}${td(l[5], 4)}${td(r.type === 'total' ? l[6] : '', 5)}<td colspan="6"></td></tr>`;
    }
    const c = r.row.cubicle;
    const remarks = [
      c.type === 'generator' && standby.has(`${c.sourceId}#${c.setNo ?? 1}`) ? 'Standby set' : '',
      c.type === 'bus-vt' && r.row.syncCheck === 'none' ? 'Bus reference' : '',
      c.type === 'bus-section' ? `Normally ${result.normal}` : '',
      c.interlock ? `Interlocked with ${c.interlock.replace(/^with /i, '')}` : '',
      c.remarks ?? ''
    ].filter(Boolean).join('. ');
    const breaker = l[7] === '—' && l[8] === '—' ? '—' : `${l[7]} / ${l[8]}`;
    const cable = l[11] === '—' ? '—' : [l[11], l[12] ? `${l[12]} m` : ''].filter(Boolean).join(', ');
    const cells = [l[0], l[1], l[3], l[4], l[5], l[6], breaker, l[9], l[10], cable, l[13], remarks];
    return `<tr>${cells.map(td).join('')}</tr>`;
  }).join('');
  return `<table class="sync"><thead><tr>${HEADS.map(([h, k]) => `<th${k ? ` class="${k}"` : ''}>${h}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`;
}

function notes(result: SyncPanelResult): string {
  const { panel, totals } = result;
  const line = (title: string, parts: (string | undefined)[]) => `<p><b>${title}:</b> ${esc(parts.filter(Boolean).join(' · '))}.</p>`;
  const sets = result.sections.flatMap((s) => s.sets);
  const running = result.sharing.find((s) => s.status === 'ok') ?? result.sharing[result.sharing.length - 1];
  const ratings = line('Ratings', [
    result.ratedKv ? `Rated voltage ${fmtUpTo(result.ratedKv, 1)} kV` : undefined,
    result.kv ? `System ${fmtUpTo(result.kv, 1)} kV` : undefined,
    `Busbar ${result.busbarA} A, ${result.sectionsCount === 2 ? 'two sections' : 'one section'}`,
    `Withstand ${fmtUpTo(result.withstandKa, 1)} kA ${fmtUpTo(result.withstandS, 1)} s`,
    result.busFaultKa === undefined ? 'Bus fault level not known' : `Bus fault ${result.busFaultKa.toFixed(1)} kA`,
    `Control supply ${panel.controlSupply || DEFAULT_CONTROL_SUPPLY}`
  ]);
  const operation = line('Operation', [
    OPERATION[result.operation],
    `Synchronising window: ${(panel.syncWindow || DEFAULT_SYNC_WINDOW).replace(/^./, (c) => c.toLowerCase())}`,
    result.sectionsCount === 2 ? `Bus section breaker normally ${result.normal}` : undefined
  ]);
  const order = (panel.startOrder ?? []).flatMap((k) => sets.find((s) => s.key === k)?.label ?? []);
  const sharing = line('Load sharing', [
    running && totals.demandKva > 0 ? `${running.running} set${running.running === 1 ? '' : 's'} running at ${running.loadingPct === undefined ? '—' : fmt(running.loadingPct, 1)} % of kW (${fmt(running.loadKw, 0)} kW demand against ${fmt(running.capacityKw, 0)} kW)` : undefined,
    `Demand ${fmt(totals.demandKva, 0)} kVA against ${fmt(totals.firmKva, 0)} kVA firm`,
    panel.sharing || DEFAULT_SHARING,
    `Start order ${(order.length ? order : sets.map((s) => s.label)).join(', ') || '—'}`,
    `Start the next set above ${fmtUpTo(panel.startNextPct ?? 90, 0)} % for ${fmtUpTo(panel.startNextS ?? 10, 0)} s`,
    `Stop a set when the rest stay below ${fmtUpTo(panel.stopSetPct ?? 75, 0)} %`
  ]);
  const used = [...new Set(result.rows.flatMap((r) => r.relays))];
  const key = used.filter((n) => RELAY_NAMES[n]).map((n) => `<b>${esc(n)}</b> ${RELAY_NAMES[n]}`).join(' · ');
  return `<div class="sync-notes">${ratings}${operation}${sharing}${panel.neutralEarthing ? line('Neutral earthing', [panel.neutralEarthing]) : ''}</div>`
    + (key ? `<div class="sync-notes"><p><b>Relay function key:</b> ${key}</p></div>` : '');
}

/** One panel: the project header block, the cubicle schedule and its notes. */
export function syncPanelPrint(project: Project, result: SyncPanelResult, sheet: MvSyncSheet): string {
  const f = sheet.form;
  const at = (label: string, v: string) => `<div><b>${label}:</b> ${esc(dash(v))}</div>`;
  return `<div class="sync-head"><div>${at('Project', f.project)}${at('Owner', f.owner)}${at('Consultant', f.consultant)}</div>
<div class="sync-title"><b>${esc(f.title)}</b><span>${esc(f.supplyLine)}</span></div>
<div>${at('Area', f.area)}${at('Rev', revisionStamp(project).replace(/^rev\.?\s*/i, ''))}${at('Plot no', f.plotNo)}</div></div>${scheduleTable(sheet, result)}${notes(result)}`;
}

/** Styles of the schedule; `.sync-page` is an A3 landscape page inside a document of another size. */
export const SYNC_PRINT_CSS = `@page sync { size: A3 landscape; }
.sync-page { page: sync; break-before: page; }
.sync-head { display: flex; justify-content: space-between; gap: 8mm; border-bottom: .8pt solid #000; padding-bottom: 2mm; margin-bottom: 3mm; }
.sync-title { text-align: center; display: flex; flex-direction: column; gap: 1mm; }
table.sync { width: 100%; border-collapse: collapse; font-size: 7.6pt; } table.sync thead { display: table-header-group; } table.sync tr { break-inside: avoid; }
table.sync th, table.sync td { border: .5pt solid #000; padding: .9mm 1.2mm; text-align: left; vertical-align: middle; }
table.sync .n { text-align: right; font-variant-numeric: tabular-nums; } table.sync .c { text-align: center; }
table.sync .group td, table.sync .tot td { font-weight: 700; }
.sync-notes { border: .5pt solid #000; padding: 1.5mm 2.5mm; margin-top: 3mm; break-inside: avoid; } .sync-notes p { margin: .8mm 0; }`;

/** The schedule on its own: one A3 landscape sheet per panel. */
export function mvSyncScheduleHtml(project: Project, today: Date = new Date()): string {
  const info = project.info ?? {}, meta = project.mvReport ?? {};
  const frame = pageFrameCss({ company: info.consultant, projectName: project.name, title: 'MV synchronising panel schedule', footer: [meta.docNo, fmtDate(today)].filter(Boolean).join(' · '), margin: '18mm 12mm 14mm 12mm' })
    .replace('size: A4;', 'size: A3 landscape;');
  const pages = syncPrintPanels(project).map(({ result, sheet }, i) => `<section${i ? ' style="break-before: page"' : ''}>${syncPanelPrint(project, result, sheet)}</section>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} – MV synchronising panel schedule</title><style>
${frame}
${SYNC_PRINT_CSS.replace(/^@page sync.*\n\.sync-page.*\n/, '')}
* { box-sizing: border-box; } body { font: 8.5pt/1.4 ${PRINT.font}; color: #000; margin: 0; }
</style></head><body>${pages || '<p>No synchronising panel.</p>'}</body></html>`;
}
