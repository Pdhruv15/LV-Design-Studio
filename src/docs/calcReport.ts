import { evaluateProject, resistanceFactor, type Status } from '../calc/electrical';
import { systemVoltageText } from '../calc/boardVoltage';
import { evaluateEarthingAll } from '../calc/earthing';
import { evaluateSelectivity } from '../calc/protection';
import { cableDataNotice } from '../calc/cableTable';
import { CALC_DISCLAIMER, REPORT_STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import { settingsOf } from '../calc/sizing';
import { perProject, withNetwork } from '../calc/network/index';
import type { Project, StudyReportKind } from '../types';
import { DEFAULT_CABLE_TYPE } from '../types';
import { planAppendices, type Appendix } from './appendices';
import { buildCalcRecord, calcRecordHtml } from './calcRecord';
import { groupUnresolved, unresolvedChecks } from './issuePackage';
import { docFooter, printDoc } from './printDoc';
import { NOTE_CSS, PRINT, statusSpan } from './printStyles';
import { destMarker } from './outline';
import { esc, PLAIN_CSS, tally } from './report';
import { COVER_CSS, coverPageHtml, reportDoc } from './reportFrame';
import { buildSection, hasSectionContent, scopeOf, sectionBasisHtml, tableHtml, type CalcData, type Scope, type Section } from './studyReport';
import { mvNetworkText } from '../calc/hvSupply';
import { projectNumber } from '../model/projectNumber';

/** The standalone calculation report: a lean A4-landscape submission document with one
 * cover page, compliance summary with individual failures and board-grouped warnings,
 * concise design basis, lean engineering study sections, and full per-circuit listings
 * in titled appendices at the end under the running frame. */

/** The studies the calculation report carries, in order (Cable schedule is its own Export Centre PDF). */
export const CALC_REPORT_STUDIES: StudyReportKind[] = ['load', 'sizing', 'cable', 'lf', 'sc', 'earth', 'disc', 'pfc'];

const LABEL: Record<ReportStatus, string> = REPORT_STATUS_TEXT;
const worst = (xs: Status[]): Status => (xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok');
const counts = (xs: Status[]) => { const t = tally(xs); return `${t.ok} pass · ${t.warn} warning · ${t.bad} fail`; };

/** One calculation of the whole network: what the report prints and the pre-export check reads. Worked out once
 * for a project object (the report and its pre-export check ask for it one after the other), and again when the
 * project or the data behind the results (cables, breakers, catalogue) changes. */
export function calcReportData(project: Project): { data: CalcData; scope: Scope; sections: Section[] } {
  return perProject(project, 'calcReportData', () => {
    const { results, earthing, selectivity } = withNetwork(project, () => ({ results: evaluateProject(project), earthing: evaluateEarthingAll(project), selectivity: evaluateSelectivity(project) }));
    const data: CalcData = { project, results, earthing, selectivity };
    const scope = scopeOf(project, { boards: [], downstream: true });
    return { data, scope, sections: CALC_REPORT_STUDIES.map((k) => buildSection(k, data, scope)) };
  });
}

/** The sections of the calculation report, from one calculation of the whole network. */
export const calcReportSections = (project: Project): Section[] => calcReportData(project).sections;

/** One lean study section: heading, overall status, compact basis strip, main-body tables and appendix pointer. */
function sectionHtml(s: Section, no: number, app?: Appendix): string {
  const w = worst(s.statuses);
  const mainTables = s.tables.filter((t) => !t.appendix);
  return `
<section class="calc" id="calc-${no}">
<h2>${destMarker(`calc-${no}`, `${no}. ${s.title}`)}${no}. ${esc(s.title)}</h2>
${s.statuses.length ? `<p class="overall">Overall status: <span class="${w}">${statusSpan(LABEL[w])}</span> <span class="m">(${counts(s.statuses)})</span></p>` : ''}
${sectionBasisHtml(s)}
${mainTables.map(tableHtml).join('')}
${s.verification ? tableHtml({ ...s.verification, title: `Verification — ${s.verification.title}` }) : ''}
${app ? `<p class="caption">Full listing: <a href="#app-${app.letter}">Appendix ${app.letter} — ${esc(app.title)}</a>.</p>` : ''}
</section>`;
}

/** One titled appendix at the end of the calculation report, starting on a new page under the running frame. */
function appendixHtml(a: Appendix): string {
  const head = `<h2>${destMarker(`app-${a.letter}`, `Appendix ${a.letter} — ${a.title}`)}Appendix ${a.letter} — ${esc(a.title)}</h2>`;
  if (a.kind === 'record' && a.record) {
    return `<section class="calc appendix" id="app-${a.letter}">${calcRecordHtml(a.record, head)}</section>`;
  }
  return `<section class="calc appendix" id="app-${a.letter}">${head}${a.tables.map(({ table: t }) => tableHtml(t)).join('')}</section>`;
}

const CALC_CSS = `<style>
${NOTE_CSS}${COVER_CSS}
.appendix { break-before: page; }
#summary { margin-top: 0; }
.calc table { border-collapse: collapse; width: 100%; margin: 1mm 0 2.5mm; font-size: ${PRINT.table}; break-inside: auto; }
.calc th, .calc td { border: ${PRINT.thin} solid ${PRINT.rule}; padding: 1mm 1.5mm; text-align: left; vertical-align: middle; }
.calc thead { display: table-header-group; break-inside: avoid; } .calc thead th, .calc .kv th { background: ${PRINT.fill}; } .calc .kv th { width: 32%; font-weight: 400; }
.calc-record .meta { width: 100%; } .calc-record .meta th { width: 20%; background: none; font-weight: 400; color: ${PRINT.ink2}; }
.calc tr { break-inside: avoid; } .calc h2 { margin-top: 5mm; break-after: avoid; } .calc.appendix h2 { margin-top: 0; } .calc h3 { text-transform: none; font-size: 9pt; margin: 3mm 0 1mm; break-after: avoid; }
.calc h3 + table { break-before: avoid; }
.calc caption { break-after: avoid; }
.calc .overall { font-size: 9.5pt; margin: 0 0 1.5mm; }
.calc .basis-line { font-size: ${PRINT.small}; margin: 0 0 1mm; }
.calc .method-line { font-size: ${PRINT.small}; color: ${PRINT.ink2}; margin: 0 0 2mm; }
.calc .alert-line { font-size: ${PRINT.table}; margin: 0 0 1.5mm; }
.calc .caption { font-size: ${PRINT.small}; color: ${PRINT.ink2}; font-style: italic; margin: 0 0 2mm; }
.calc .caption a { color: inherit; text-decoration: none; }
.calc .end-note { border: ${PRINT.thin} solid ${PRINT.rule}; padding: 2mm 3mm; margin-top: 4mm; break-inside: avoid; }
.calc .end-note ul { margin: 1mm 0 1.5mm 4.5mm; font-size: ${PRINT.small}; color: ${PRINT.ink2}; }
.calc .end-note li { margin: 0 0 0.6mm; }
.attn-full { margin-top: 2mm; }
</style>`;

/** Self-contained, print-ready HTML calculation report (A4 landscape).
 *
 * calcOf: the project object whose calculation this report prints, when `project` is that project with only its
 * document data changed (the document number being typed). The sections — nearly all of the report on a large
 * network — are then taken from that object's calculation and not worked out and written again for every letter. */
export function buildReportHtml(project: Project, calcOf: Project = project): string {
  const sections = calcReportSections(calcOf).filter(hasSectionContent);
  const statuses = sections.flatMap((s) => s.statuses);
  const record = buildCalcRecord(project, { statuses, warningsAt: 'see the results summary' });
  const appendices = planAppendices(calcOf, sections, [], [], undefined, record);
  const appByKind = new Map(appendices.map((a) => [a.kind, a]));
  const sectionsHtml = perProject(calcOf, 'calcReportSectionsHtml', () => {
    const apps = planAppendices(calcOf, sections, [], [], undefined);
    const byKey = new Map(apps.map((a) => [a.kind, a]));
    return sections.map((s, i) => sectionHtml(s, i + 1, byKey.get(s.key))).join('');
  });
  const studyAppsHtml = perProject(calcOf, 'calcReportStudyAppsHtml', () =>
    appendices.filter((a) => a.kind !== 'record').map(appendixHtml).join('')
  );
  const recordApp = appByKind.get('record');
  const recordAppHtml = recordApp ? appendixHtml(recordApp) : '';

  const settings = settingsOf(project);
  // Summary table + Open Failures (every FAIL individually) and board-grouped warnings (no multi-page dump).
  const summary = perProject(calcOf, 'calcReportAttention', () => {
    const open = unresolvedChecks(sections);
    const { fails, warnings } = groupUnresolved(open);
    const warnTotal = open.length - fails.length;
    const rated = sections.filter((s) => s.statuses.length);
    const statusTable = `<table class="grid"><thead><tr><th>Study</th><th class="n">Pass</th><th class="n">Warning</th><th class="n">Fail</th></tr></thead><tbody>${rated.map((s) => {
      const t = tally(s.statuses);
      return `<tr><td>${esc(s.title)}</td><td class="n">${t.ok}</td><td class="n">${t.warn}</td><td class="n${t.bad ? ' bad' : ''}">${t.bad}</td></tr>`;
    }).join('')}</tbody></table>`;

    const failRows = fails.map((a) =>
      `<tr><td>${esc(a.item === '—' ? a.study : a.item)}</td><td><span class="bad">${statusSpan(LABEL.bad)}</span> — ${esc(a.study)}: ${esc(a.check)}${a.value && a.value !== LABEL.bad ? ` — ${esc(a.value)}` : ''}</td></tr>`
    );
    const warnRows = warnings.map((w) =>
      `<tr><td>${esc(w.item === '—' ? w.study : w.item)}</td><td><span class="${w.status}">${statusSpan(LABEL[w.status])}</span> — ${esc(w.study)}: ${esc(w.check)}${w.value && w.value !== LABEL[w.status] ? ` — ${esc(w.value)}` : ''}</td></tr>`
    );
    const allRows = [...failRows, ...warnRows];
    const heading = !open.length
      ? 'Nothing needs attention — every check passes'
      : fails.length && warnTotal
        ? `Needs attention (${fails.length} fail · ${warnTotal} warning${warnTotal === 1 ? '' : 's'}, grouped by board)`
        : fails.length
          ? `Needs attention (${fails.length} fail${fails.length === 1 ? '' : 's'})`
          : `Needs attention (${warnTotal} warning${warnTotal === 1 ? '' : 's'}, grouped by board)`;

    // When there are many individual FAILs, put the full list below the study table so it paginates cleanly.
    if (allRows.length > 10) {
      return `${statusTable}<div class="box attn-full"><b>${esc(heading)}</b><table class="grid"><thead><tr><th>Item / board</th><th>Finding</th></tr></thead><tbody>${allRows.join('')}</tbody></table></div>`;
    }
    return `<div class="sum">${statusTable}<div class="box"><b>${esc(heading)}</b>${allRows.length ? `<table>${allRows.join('')}</table>` : ''}</div></div>`;
  });

  const cableTypes = [...new Set(project.feeders.map((x) => x.cableType || DEFAULT_CABLE_TYPE))];
  const basis = [
    ['System', `${systemVoltageText(project)}, 3-phase + N, ${project.frequencyHz} Hz, TN-S`],
    ['Design ambient temperature', `${project.ambientC} °C`],
    ['Voltage drop limit (source to load)', `${project.vdLimitPct} %`],
    ['Cable', `Copper; ${cableTypes.join(', ')}; rated per IEC 60364-5-52 installation method`],
    ['Standards', 'IEC 60364-4-41, 4-43, 5-52, 5-54; IEC 60909-0 (simplified); IEC 60898 / 60947-2'],
    ['Sizing targets', `Transformer ≤ ${settings.transformerMaxLoadingPct} % (+${settings.futureGrowthPct} % growth); generator ≤ ${settings.generatorMaxLoadingPct} %; PF ≥ ${settings.pfTarget}`]
  ];
  const doc = reportDoc(project, {
    title: 'Calculation report',
    docNo: project.calcReportDocNo,
    projectNo: project.studyReport?.projectNo || projectNumber(project) || undefined,
    issueStatus: project.studyReport?.issueStatus
  });
  const cover = coverPageHtml(doc, [
    ['Scope', `Whole installation (${project.boards.length} boards)`],
    ['System', `${systemVoltageText(project)}, 3-phase + N, ${project.frequencyHz} Hz, TN-S`]
  ], `<p class="note">${esc(CALC_DISCLAIMER)} Results must be checked by a qualified engineer before use.${cableDataNotice(project) ? ` <b>${esc(cableDataNotice(project))}</b>` : ''}</p>`);

  const body = `${PLAIN_CSS}${CALC_CSS}
${cover}

<h2 id="summary">${destMarker('summary', 'Results summary')}Results summary</h2>${summary}

<h2 id="basis">${destMarker('basis', 'Design basis')}Design basis</h2><table class="grid"><thead><tr><th>Parameter</th><th>Value</th></tr></thead><tbody>${basis.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</tbody></table>

${sectionsHtml}

<section class="calc" id="assumptions">
<div class="end-note">
<h2>${destMarker('assumptions', `${sections.length + 1}. Assumptions and limitations`)}${sections.length + 1}. Assumptions and limitations</h2><ul>
  <li>${mvNetworkText(project) ? esc(`${mvNetworkText(project)}.`) : 'Upstream MV network treated as infinite.'} Fault levels follow simplified IEC 60909-0 (c<sub>max</sub> = 1.05 at 20 °C; c<sub>min</sub> = 0.95 at operating temp; K<sub>T</sub> not applied).</li>
  <li>Cable ratings per IEC 60364-5-52 installation method with ambient/ground and grouping derating; resistance at operating temp = 1.2 × R20${project.vdTempC === undefined ? '' : ` (VD at ${project.vdTempC} °C = R20 × ${resistanceFactor(project.vdTempC).toFixed(3)})`}.</li>
  <li>Selectivity is assessed from current thresholds only — confirm with the breaker manufacturer's selectivity tables.</li>
  <li>Busbar voltages are measured from the main board busbar and exclude ${project.feeders.some((f) => f.inlineTx) ? 'main transformer regulation (in-line transformer regulation is included on in-line transformer feeders and downstream busbars)' : 'transformer regulation'}.</li>
</ul>
<p class="note">${esc(CALC_DISCLAIMER)} Results must be checked by a qualified engineer before use.${cableDataNotice(project) ? ` <b>${esc(cableDataNotice(project))}</b>` : ''}</p>
</div>
</section>
${studyAppsHtml}
${recordAppHtml}
`;

  return printDoc(project, { title: `${project.name} — LV calculation report`, headRight: 'Calculation report',
    footer: docFooter(project, { docNo: project.calcReportDocNo }), body, landscape: true });
}
