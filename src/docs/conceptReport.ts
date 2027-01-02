import { centreFigures } from './figureColumns';
import type { Project } from '../types';
import { systemSummary } from '../calc/summary';
import { substationsFromProject } from '../calc/dmSubstation';
import { roomChecks, substationRooms, type SizeFrom } from '../calc/roomSizes';
import { revisionStamp } from '../model/revisions';
import { STAGE_INFO } from '../model/designStage';
import { laBandText, laGenText, laTxText, loadAssessmentBasis, type LoadAssessmentBasis } from './designBasis';
import { pageFrameCss } from './printDoc';
import { PRINT_BASE_CSS } from './printStyles';
import { CONCEPT_PANELS_CSS, conceptPanels, conceptPanelsBody, type ConceptPanels } from './conceptPanels';
import { esc, fig } from './report';
import { fmtDate } from '../util/format';

/** The concept design report: one A4 page, black and white, for the end of the concept stage — building, area
 * schedule, maximum demand, supply and the room areas the architect must reserve. Built only from figures the app
 * already calculates (load assessment, DM-D-013 areas); a figure that is not there prints as "to confirm". An assessment
 * on group sheets prints by substation, transformer and main panel instead, landscape (conceptPanels.ts). */

export interface ConceptRoom { name: string; transformers: number; kva?: number; substationM2?: number; rmuM2?: number; lvM2?: number; totalM2?: number; error?: string; sizeFrom: SizeFrom; checks: string[] }
export interface ConceptReport {
  project: { name: string; plot?: string; owner?: string; consultant?: string; company?: string; logo?: string; stamp: string; date: string; preparedBy?: string };
  la?: LoadAssessmentBasis;
  /** Without a load assessment: the load on the SLD as it stands. */
  designed?: { connectedKw: number; demandKw: number; demandKva: number; pf: number };
  rooms: ConceptRoom[];
  roomSource: 'project' | 'space plan' | 'SLD' | 'none';
  confirm: string[];
  /** An assessment on group sheets: the report by main panel. */
  panels?: ConceptPanels;
  /** The authority whose guide gives the room areas, when the project is set to it. */
  roomGuide?: string;
}

const n = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const TO_CONFIRM = 'to confirm';

export function conceptReport(p: Project, o: { preparedBy?: string; date?: string } = {}): ConceptReport {
  const la = p.loadAssessment ? loadAssessmentBasis(p.loadAssessment) : undefined;
  const sys = la ? undefined : systemSummary(p);
  const fromPlan = p.substations?.length ? undefined : substationsFromProject(p);
  const subs = p.substations?.length ? p.substations : fromPlan!.rooms;
  const rooms = subs.map((s): ConceptRoom => {
    const r = substationRooms(p, s);
    const area = (k: string) => r.rooms.find((x) => x.key === k)?.areaM2;
    return { name: s.name, transformers: s.transformers, kva: s.kva, substationM2: area('substation') ?? area('transformer'), rmuM2: area('rmu'), lvM2: area('lv'), totalM2: r.error ? undefined : r.totalAreaM2, error: r.error, sizeFrom: r.from, checks: roomChecks(s.name, r) };
  });
  const confirm: string[] = [];
  if (!la) confirm.push('No load assessment yet: the load shown is the load entered on the SLD.');
  else {
    confirm.push('Load densities and service factors are typical values — to verify against the authority’s figures and your own library.');
    if (!la.inBand) confirm.push(`Load density ${laBandText(la)}.`);
    if (Math.abs(la.pctTotal - 100) > 0.5) confirm.push(`The area schedule adds up to ${n(la.pctTotal, 1)} % of the GFA.`);
    if (la.notSelected.length) confirm.push(`Services not included: ${la.notSelected.join(', ')} — to confirm with the MEP consultant.`);
    if (la.generator || la.generatorKvaRequired > 0) confirm.push('Generator room size depends on the selected set.');
  }
  if (!rooms.length) confirm.push('No substation defined: room areas to confirm.');
  else if (!p.substations?.length) confirm.push(`Substation rooms taken from the ${fromPlan!.source}; confirm the substation type.`);
  confirm.push(...rooms.flatMap((x) => x.checks.map((t) => `${t}.`)));
  const info = p.info ?? {};
  return {
    project: { name: p.name, plot: info.plotNo, owner: info.owner, consultant: info.consultant, company: p.drawing?.company?.trim() || info.consultant?.trim() || undefined, logo: p.drawing?.logo, stamp: revisionStamp(p), date: o.date ?? new Date().toISOString().slice(0, 10), preparedBy: o.preparedBy?.trim() || undefined },
    la, designed: sys && { connectedKw: sys.connectedKw, demandKw: sys.demandKw, demandKva: sys.demandKva, pf: sys.powerFactor },
    rooms, roomSource: p.substations?.length ? 'project' : fromPlan!.source, confirm,
    panels: conceptPanels(p), roomGuide: /dubai/i.test(p.designReference?.name ?? '') ? 'Dubai Municipality' : undefined
  };
}

const kv = (rows: [string, string][]) => `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;

/** Without a load assessment: the transformers already on the SLD (or set on the Substation area page), with their
 * loading at the SLD's maximum demand, so the supply agrees with the room areas below it. */
function sldTransformers(r: ConceptReport): string | undefined {
  const tx = r.rooms.filter((x) => x.transformers > 0 && x.kva);
  if (!tx.length) return undefined;
  const totalKva = tx.reduce((a, x) => a + x.transformers * x.kva!, 0);
  const groups = new Map<number, number>();
  for (const x of tx) groups.set(x.kva!, (groups.get(x.kva!) ?? 0) + x.transformers);
  const text = [...groups].map(([kva, count]) => `${count} × ${fig.plain(kva)} kVA`).join(' + ');
  const src = r.roomSource === 'project' ? 'Substation area' : r.roomSource;
  const loading = r.designed && r.designed.demandKva > 0 ? `, loaded to ${fig.loading((r.designed.demandKva / totalKva) * 100)} % at ${fig.power(r.designed.demandKva)} kVA maximum demand` : '';
  return kv([['Transformers', `${esc(text)} (from ${esc(src)})${loading}`], ['Standby generator', `<span class="missing">${TO_CONFIRM}</span>`]]);
}

/** Landscape: the report by main panel. */
export const conceptReportLandscape = (p: Project): boolean => !!p.loadAssessment?.groups?.length;

export function conceptReportHtml(r: ConceptReport): string {
  const la = r.la, pj = r.project;
  const building = la
    ? kv([['Building type', esc(la.typeLabel)], ['GFA above ground', `${n(la.gfaM2)} m²`], ['Floors above ground', n(la.floors)], ['Basement car park', la.parkingM2 ? `${n(la.parkingM2)} m²` : 'None']])
    : `<p class="missing">Building type and GFA ${TO_CONFIRM} — no load assessment.</p>`;
  const areas = la?.groups ? `<table><thead><tr><th>Group</th><th class="n">Units</th><th class="n">Connected (kW)</th><th class="n">Diversified (kVA)</th><th class="n">Essential (kVA)</th></tr></thead><tbody>${la.groups.map((g) =>
    `<tr><td>${esc(g.letter)} · ${esc(g.name)}</td><td class="n">${n(g.units)}</td><td class="n">${fig.power(g.connectedKw)}</td><td class="n">${fig.power(g.diversifiedKva)}</td><td class="n">${fig.power(g.essentialKva)}</td></tr>`).join('')}</tbody></table>`
    : la ? `<table><thead><tr><th>Space</th><th class="n">% of GFA</th><th class="n">Area (m²)</th><th class="n">Lighting (W/m²)</th><th class="n">Small power (W/m²)</th><th class="n">${la.acElectrical ? 'A/C, electrical (W/m²)' : 'Cooling, thermal (W/m²)'}</th></tr></thead><tbody>${la.rows.map((x) =>
    `<tr><td>${esc(x.label)}</td><td class="n">${fig.fixed(x.pct, 1)}</td><td class="n">${fig.size(x.areaM2)}</td><td class="n">${fig.fixed(x.ltg, 1)}</td><td class="n">${fig.fixed(x.pwr, 1)}</td><td class="n">${fig.fixed(x.clg, 0)}</td></tr>`).join('')}
    <tr class="total"><td>${la.outdoorM2 ? 'Total without outdoor spaces' : 'Total'}</td><td class="n">${fig.fixed(la.pctTotal, 1)}</td><td class="n">${fig.size(la.areaM2)}</td><td colspan="3"></td></tr></tbody></table>`
    : `<p class="missing">Area schedule ${TO_CONFIRM}.</p>`;
  const demand = la ? `<table><thead><tr><th>Category</th><th class="n">Connected (kW)</th><th class="n">Diversity</th><th class="n">Demand (kW)</th></tr></thead><tbody>${la.categories.map((c) =>
    `<tr><td>${esc(c.label)}</td><td class="n">${fig.power(c.connectedKw)}</td><td class="n">${c.diversity === undefined ? '—' : fig.ratio(c.diversity)}</td><td class="n">${c.demandKw === undefined ? '—' : fig.power(c.demandKw)}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td class="n">${fig.power(la.connectedKw)}</td><td></td><td class="n">${fig.power(la.sumDemandKw)}</td></tr></tbody></table>
    ${kv([['Maximum demand', `<b>${fig.power(la.mdKw)} kW · ${fig.power(la.mdKva)} kVA</b> (diversity factor ${fig.ratio(la.coincidence)}${la.sparePct ? `, ${fig.loading(la.sparePct)} % future spare` : ''}, PF ${fig.ratio(la.pf)})`], ['Load density', esc(laBandText(la))], ['Essential (generator) demand', `${fig.power(la.generatorKw)} kW`]])}`
    : r.designed ? kv([['Connected load (SLD)', `${fig.power(r.designed.connectedKw)} kW`], ['Maximum demand (SLD)', `<b>${fig.power(r.designed.demandKw)} kW · ${fig.power(r.designed.demandKva)} kVA</b> (PF ${fig.ratio(r.designed.pf)})`]]) : '';
  const supply = la ? kv([
    ['Transformers', la.tx ? `${esc(laTxText(la.tx))}, each loaded to ${fig.loading(la.tx.maxLoadingPct)} % or less, ${n(la.tx.voltage)} V` : `<span class="missing">${la.mdKva > 0 ? 'No size fits — check the sizes and maximum loading' : TO_CONFIRM}</span>`],
    ...(la.tx ? [['LV incomer per transformer', `${fig.current(la.tx.incomerA)} A`] as [string, string]] : []),
    ['Standby generator', `${esc(laGenText(la))}${la.generatorKvaRequired > 0 ? ` (${fig.power(la.generatorKvaRequired)} kVA required)` : ''}`]
  ]) : sldTransformers(r) ?? `<p class="missing">Transformers and generator ${TO_CONFIRM} — size them from the load assessment.</p>`;
  const RMU = r.rooms.some((x) => x.rmuM2 !== undefined);
  const own = r.rooms.filter((x) => x.sizeFrom !== 'guide' && !x.error).map((x) => x.name);
  const rooms = r.rooms.length ? `<table class="rooms"><colgroup><col style="width:16%"><col style="width:22%"><col style="width:28%">${RMU ? '<col style="width:16%">' : ''}<col style="width:18%"><col style="width:16%"></colgroup><thead><tr><th>Substation</th><th class="n">Transformers</th><th class="n">Substation / transformer room (m²)</th>${RMU ? '<th class="n">RMU room (m²)</th>' : ''}<th class="n">LV room (m²)</th><th class="n">Total (m²)</th></tr></thead><tbody>${r.rooms.map((x) =>
    `<tr><td class="nw">${esc(x.name)}</td><td class="n">${x.transformers}${x.kva ? ` × ${fig.plain(x.kva)} kVA` : ''}</td>${x.error ? `<td colspan="${RMU ? 4 : 3}">${esc(x.error)}</td>` : `<td class="n">${x.substationM2 === undefined ? '—' : `${x.sizeFrom === 'guide' ? 'min. ' : ''}${fig.size(x.substationM2)}`}</td>${RMU ? `<td class="n">${x.rmuM2 === undefined ? '—' : `${x.sizeFrom === 'guide' ? 'min. ' : ''}${fig.size(x.rmuM2)}`}</td>` : ''}<td class="n">${x.lvM2 === undefined ? '—' : `${x.sizeFrom === 'guide' ? 'min. ' : ''}${fig.size(x.lvM2)}`}</td><td class="n">${x.totalM2 === undefined ? '—' : fig.size(x.totalM2)}</td>`}</tr>`).join('')}</tbody></table>
    <p class="note">Minimum areas${r.roomGuide ? ` to the ${r.roomGuide} guide` : ' for the substation type and number of transformers'}${own.length ? `, except the project’s own sizes of ${esc(own.join(', '))}` : ''}. Generator room and electrical risers: ${TO_CONFIRM}.</p>`
    : `<p class="missing">Substation and LV room areas ${TO_CONFIRM}.</p>`;
  const frameCss = pageFrameCss({ landscape: !!r.panels, company: pj.company, logo: pj.logo, projectName: pj.name, title: 'Concept design report', footer: [pj.stamp, fmtDate(pj.date)].filter(Boolean).join(' · '), margin: '18mm 12mm 14mm 12mm' });
  return centreFigures(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(pj.name)} — concept design report</title><style>
${frameCss}
${PRINT_BASE_CSS}
${r.panels ? CONCEPT_PANELS_CSS : ''}
.hd { display: flex; justify-content: space-between; gap: 6mm; border: 1.2pt solid #000; padding: 2mm 3mm; margin-bottom: 2mm; }
.hd .rt { text-align: right; white-space: nowrap; } .hd h1 { font-size: 14pt; }
h2 { margin-top: 10px; }
.r { text-align: right; }
table.kv th { width: 34%; }
table.rooms { table-layout: fixed; }
.ft { border-top: 1.2pt solid #000; margin-top: 4mm; padding-top: 1.5mm; display: flex; justify-content: space-between; color: #444; font-size: 7.5pt; }
</style></head><body>
<div class="hd"><div><h1>Concept design report — electrical</h1><div>${esc(pj.name)}${pj.plot ? `, plot ${esc(pj.plot)}` : ''}${pj.owner ? ` · Owner: ${esc(pj.owner)}` : ''}${pj.consultant ? ` · Consultant: ${esc(pj.consultant)}` : ''}</div></div>
<div class="rt"><b>${esc(STAGE_INFO.concept.sheetStatus)}</b><br>${esc(pj.stamp)}<br>Printed ${esc(fmtDate(pj.date))}${pj.preparedBy ? `<br>Prepared by: ${esc(pj.preparedBy)}` : ''}</div></div>
${r.panels ? conceptPanelsBody(r.panels) : `<h2>1. Building</h2>${building}
<h2>2. ${la?.groups ? 'Load groups' : 'Area schedule and load densities'}</h2>${areas}
<h2>3. Maximum demand</h2>${demand}
<h2>4. Supply</h2>${supply}
<h2>5. Space requirements</h2>${rooms}
<h2>6. Assumptions and items to confirm</h2><ul>${r.confirm.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>`}
<div class="ft"><span>Concept estimates — refined at schematic and detailed design. Engineering review is required.</span><span>${esc(pj.stamp)}</span></div>
</body></html>`);
}

export const buildConceptReportHtml = (p: Project, o: { preparedBy?: string; date?: string } = {}) => conceptReportHtml(conceptReport(p, o));
