import { rmuWays } from '../calc/hvSupply';
import { gradingChartSvg, mvGradingChart } from '../calc/mvGradingChart';
import { pageFrameCss } from './printDoc';
import { buildMvLinkSheet } from './mvMeshSheet';
import { SYNC_PRINT_CSS, syncPanelPrint, syncPrintPanels } from './mvSyncPrint';
import { centreFigures } from './figureColumns';
import { CELL_CSS, PRINT } from './printStyles';
import { mvSourcesOf } from '../calc/mvSources';
import { currentRevision } from '../model/revisions';
import type { Project } from '../types';
import { fmtDate } from '../util/format';
import { reportData, type ReportLoop, type ReportTx } from './mvReportData';

/** The MV network design report (black and white, A4), set as the other reports are: headings, figures, short codes and
 * verdicts centred (figures in line on their decimal points), text left. */

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const num = (v: number | undefined, d = 0) => (v === undefined || !Number.isFinite(v) ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const text = (v: unknown) => (v === undefined || v === '' ? '–' : String(v));

type Col = [string, ('n' | 'c')?];
interface Row { cells: unknown[]; total?: boolean }
const table = (cols: Col[], rows: (unknown[] | Row)[], name?: string) => {
  const cls = cols.map(([, k]) => (k ? ` class="${k}"` : ''));
  return `<table${name ? ` class="${name}"` : ''}><thead><tr>${cols.map(([h], i) => `<th${cls[i]}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => {
    const row = Array.isArray(r) ? { cells: r } : r;
    return `<tr${row.total ? ' class="tot"' : ''}>${row.cells.map((c, i) => `<td${cls[i]}>${esc(c)}</td>`).join('')}</tr>`;
  }).join('')}</tbody></table>`;
};

const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((a, x) => a + f(x), 0);
const demand = (txs: ReportTx[]) => Math.hypot(sum(txs, (t) => t.kw), sum(txs, (t) => t.kvar));
const loading = (txs: ReportTx[]) => { const kva = sum(txs, (t) => t.kva); return kva ? (demand(txs) / kva) * 100 : undefined; };

/** A loop as a simple schematic: the supply, the substations in cable order with their transformers, and the open point. */
function schematic(loop: ReportLoop): string {
  const n = loop.labels.length, radial = loop.summary.networkType === 'radial';
  const step = 70, width = Math.max(520, n * step + 120), mid = width / 2;
  const x = (i: number) => 60 + i * ((width - 120) / n) + (width - 120) / n / 2;
  const open = loop.openAfter;
  let s = `<svg viewBox="0 0 ${width} 192" width="100%" fill="none" stroke="#000"><rect x="${mid - 90}" y="4" width="180" height="28"/><text x="${mid}" y="22" text-anchor="middle" stroke="none" fill="#000" font-size="10">${esc(loop.summary.feedLabel)}</text>`;
  s += radial ? `<path d="M${mid} 32V54H40V130H${x(n - 1)}"/>` : `<path d="M${mid - 30} 32V54H40V130H${width - 40}V54H${mid + 30}V32"/>`;
  loop.labels.forEach((p, i) => {
    s += `<rect x="${x(i) - 30}" y="118" width="60" height="24" fill="#fff"/><text x="${x(i)}" y="133" text-anchor="middle" stroke="none" fill="#000" font-size="8.5">${esc(p.name)}</text>`;
    for (let k = 0; k < p.txs; k++) {
      const cx = x(i) + (k - (p.txs - 1) / 2) * 18;
      s += `<path d="M${cx} 142V155"/><circle cx="${cx}" cy="162" r="7"/><circle cx="${cx}" cy="170" r="7"/>`;
    }
  });
  if (open !== undefined) {
    const gap = open === 0 ? (40 + x(0) - 30) / 2 : open >= n ? (x(n - 1) + 30 + width - 40) / 2 : (x(open - 1) + x(open)) / 2;
    s += `<rect x="${gap - 4}" y="126" width="8" height="8" fill="#fff" stroke="none"/><text x="${gap}" y="108" text-anchor="middle" stroke="none" fill="#000" font-size="9">normally open</text>`;
  }
  return `${s}</svg>`;
}

export function mvDesignReportHtml(project: Project, today: Date = new Date()): string {
  const d = reportData(project);
  const info = project.info ?? {}, params = project.params ?? {}, meta = project.mvReport ?? {};
  const rev = currentRevision(project)?.id ?? meta.revision ?? '0';
  const status = meta.issueStatus ?? 'For review';
  const date = fmtDate(today);
  const dropLimit = meta.dropLimitPct ?? 3;
  const worstDrop = d.loops.flatMap((l) => l.maxDropPct ?? []);
  const worstPct = d.loops.flatMap((l) => l.maxPct ?? []);
  const faults = d.rmuChecks.flatMap((r) => r.faultKa ?? []);
  const grading = d.grading.flatMap((c) => c.checks.map((k) => ({ chain: c, ...k })));
  const belowGrade = grading.filter((k) => k.status === 'bad' || k.status === 'warn');
  const verdict = (ok: boolean) => (ok ? 'Pass' : 'Review');

  const sync = syncPrintPanels(project);
  const attention = [
    ...sync.flatMap(({ result }) => [
      ...(result.withstandCheck.status === 'bad' ? [`${result.panel.name}: ${result.withstandCheck.text}`] : []),
      ...result.rows.flatMap((r) => r.checks.filter((c) => c.status === 'bad' || c.status === 'warn').map((c) => `${result.panel.name} ${r.no} ${r.name}: ${c.text}`))
    ]),
    ...d.loops.flatMap((l) => l.summary.checks.filter((c) => c.status === 'bad' || c.status === 'warn').map((c) => `${l.name}: ${c.text}`)),
    ...d.loops.filter((l) => (l.maxDropPct ?? 0) > dropLimit).map((l) => `${l.name}: voltage drop ${num(l.maxDropPct, 1)} % is above ${num(dropLimit, 1)} %`),
    ...d.rmuChecks.flatMap((r) => r.checks.filter((c) => c.status === 'bad' || c.status === 'warn').map((c) => `${r.rmu}: ${c.label.toLowerCase()}: ${c.text}`)),
    ...d.switchboards.filter((s) => s.check.status === 'bad').map((s) => `${s.grid.name}: ${s.check.text}`),
    ...d.sourceChecks.flatMap((g) => g.checks.filter((c) => c.status === 'bad' || c.status === 'warn').map((c) => `${g.gridName}: ${c.text}`)),
    ...belowGrade.map((k) => `${k.chain.rmu.name}, ${k.chain.board.substation ?? k.chain.board.id}: ${k.label}: ${k.value} against ${k.limit}`),
    ...d.offLoop.filter(() => d.loops.length > 0).map((t) => `${t.tag} is not on a loop`)
  ];

  const sections: { title: string; html: string; page?: string }[] = [];
  const add = (title: string, html: string, page?: string) => sections.push({ title, html, page });

  add('Design summary', table(
    [['Loop'], ['S/S', 'n'], ['TX', 'n'], ['Installed kVA', 'n'], ['Demand kVA', 'n'], ['Current A', 'n'], ['Cable loading %', 'n'], ['Max VD %', 'n'], ['Status', 'c']],
    [
      ...d.loops.map((l) => [l.name, l.summary.substations.length, l.txs.length, num(sum(l.txs, (t) => t.kva)), num(demand(l.txs)), num(l.currentA), num(l.maxPct), num(l.maxDropPct, 2), l.status]),
      { cells: ['Network', sum(d.loops, (l) => l.summary.substations.length), d.txs.length, num(sum(d.txs, (t) => t.kva)), num(demand(d.txs)), '', '', '', ''], total: true }
    ]
  ) + '<p class="note">Demand is the transformer demands added together, with no further diversity. Cable loading is the worst case with one ring section out.</p>'
    + table([['Check'], ['Result', 'n'], ['Limit', 'n'], ['Status', 'c']], [
      ['Highest cable loading %', num(worstPct.length ? Math.max(...worstPct) : undefined), '100', worstPct.length ? verdict(Math.max(...worstPct) <= 100) : '–'],
      ['Highest voltage drop %', num(worstDrop.length ? Math.max(...worstDrop) : undefined, 2), num(dropLimit, 1), worstDrop.length ? verdict(Math.max(...worstDrop) <= dropLimit) : '–'],
      ['Highest fault level at an RMU, kA', num(faults.length ? Math.max(...faults) : undefined, 1), 'RMU rating', faults.length ? verdict(!d.rmuChecks.some((r) => r.checks.some((c) => c.label === 'Short-time rating' && c.status === 'bad'))) : '–'],
      ['Protection grading checks not met', grading.length ? belowGrade.length : '–', '0', grading.length ? verdict(!belowGrade.length) : '–']
    ])
    + `<h3>Items needing attention</h3>${attention.length ? `<ol>${attention.map((a) => `<li>${esc(a)}</li>`).join('')}</ol>` : '<p>None.</p>'}`);

  add('Supply and design basis', table([['Item'], ['Value']], [
    ...(project.gridSources ?? []).map((g) => [g.name, `${num(g.kv, g.kv % 1 ? 1 : 0)} kV${g.faultMva ? `, fault level ${num(g.faultMva)} MVA` : g.faultKa ? `, fault level ${num(g.faultKa, 1)} kA` : ', fault level not entered'}`]),
    ...d.loops.map((l) => [`${l.name} cable`, [...new Set(l.sections.map((s) => s.cable).filter(Boolean))].join(', ') || '–']),
    ['Transformer impedance', [...new Set(d.txs.map((t) => (t.z ? `${t.z} %` : undefined)).filter(Boolean))].join(', ') || '–'],
    ['Voltage drop limit', `${num(dropLimit, 1)} %`],
    ['Fault calculation', 'IEC 60909'], ['Relay curves', 'IEC 60255-151']
  ]));

  add('Load by substation', [...d.loops.map((l) => ({ name: l.name, txs: l.txs })), ...(d.offLoop.length ? [{ name: 'Not on a loop', txs: d.offLoop }] : [])].map((g) => {
    const rows: (unknown[] | Row)[] = [];
    for (const ss of [...new Set(g.txs.map((t) => t.substation))]) {
      const own = g.txs.filter((t) => t.substation === ss);
      own.forEach((t, i) => rows.push([i ? '' : text(ss), t.tag, num(t.kva), num(t.kvaDemand), num((t.kvaDemand / t.kva) * 100)]));
      if (ss && own.length > 1) rows.push({ cells: [`${ss} total`, `${own.length} no.`, num(sum(own, (t) => t.kva)), num(demand(own)), num(loading(own))], total: true });
    }
    rows.push({ cells: [`${g.name} total`, `${g.txs.length} no.`, num(sum(g.txs, (t) => t.kva)), num(demand(g.txs)), num(loading(g.txs))], total: true });
    return `<h3>${esc(g.name)}</h3>${table([['Substation'], ['TX', 'c'], ['kVA', 'n'], ['Demand kVA', 'n'], ['Loading %', 'n']], rows, 'load')}`;
  }).join('') + table([['Network total'], ['TX', 'c'], ['kVA', 'n'], ['Demand kVA', 'n'], ['Loading %', 'n']], [{ cells: ['All transformers', `${d.txs.length} no.`, num(sum(d.txs, (t) => t.kva)), num(demand(d.txs)), num(loading(d.txs))], total: true }], 'load'));

  add('Loops', d.loops.map((l) => `<div class="loop"><h3>${esc(l.name)}</h3>${schematic(l)}${l.sections.length ? table(
    [['Section'], ['Length m', 'n'], ['Normal A', 'n'], ['Worst A', 'n'], ['Loading %', 'n'], ['VD %', 'n']],
    l.sections.map((s) => [`${s.from} – ${s.to}`, num(s.lengthM), num(s.normalA), num(s.worstA), num(s.pct), num(s.dropPct, 2)])
  ) : '<p>No cable sections entered.</p>'}</div>`).join('') + '<p class="note">Voltage drop is in normal running, added from the supply to the far end of each section, at the loop’s power factor.</p>');

  if (d.rmus.length) add('Ring main units', table([['Loop'], ['RMU'], ['S/S'], ['Ways', 'c'], ['Rating A', 'n'], ['Short-time', 'c'], ['Tee-off']], d.rmus.map((r) => [
    r.loop, r.name, text(r.substation), text(r.record?.config), num(r.record?.ratedA), r.record?.ikKa ? `${r.record.ikKa} kA ${r.record.ikDurationS ?? 1} s` : '–',
    r.record?.config ? (rmuWays(r.record.config).breakers ? 'Circuit breaker' : 'Switch-fuse') : '–'
  ])));

  if (d.switchboards.length || d.rmuChecks.length) add('Fault levels and switchgear', table([['Location'], ['Fault kA', 'n'], ['Rating kA', 'n'], ['Status', 'c']], [
    ...d.switchboards.map((s) => [`${s.grid.name} switchboard`, num(s.check.worstIkKa, 1), num(s.check.ratedKa, 1), verdict(s.check.status === 'ok')]),
    ...d.rmuChecks.map((r) => {
      const c = r.checks.find((x) => x.label === 'Short-time rating');
      return [r.rmu, num(r.faultKa, 1), num(d.rmus.find((x) => x.name === r.rmu)?.record?.ikKa, 1), c ? verdict(c.status === 'ok') : '–'];
    })
  ]));

  // The same check with the same figures at several RMUs is one row naming them all.
  const same = new Map<string, { rmus: string[]; cells: string[] }>();
  for (const k of grading) {
    const device = k.device.split(`${k.chain.rmu.name} `).join('');
    const cells = [device, k.label, k.at, k.value, k.limit, verdict(k.status !== 'bad' && k.status !== 'warn')];
    const row = same.get(cells.join('|')) ?? { rmus: [], cells };
    if (!row.rmus.includes(k.chain.rmu.name)) row.rmus.push(k.chain.rmu.name);
    same.set(cells.join('|'), row);
  }
  if (grading.length) add('Protection grading', table([['RMU'], ['Device'], ['Check'], ['At'], ['Value', 'n'], ['Limit', 'n'], ['Status', 'c']],
    [...same.values()].map((r) => [d.rmus.length > 3 && r.rmus.length === d.rmus.length ? 'All RMUs' : r.rmus.join(', '), ...r.cells])));

  const sources = mvSourcesOf(project);
  if (sources.length) add('Generators and other MV sources', table([['Source'], ['Kind', 'c'], ['kVA each', 'n'], ['Units', 'n']], sources.map((s) => [s.name, s.kind.replace(/^./, (c) => c.toUpperCase()), num(s.kva), s.units ?? 1]))
    + d.sourceChecks.map((g) => `<h3>${esc(g.gridName)}</h3>${table([['Check'], ['Result'], ['Status', 'c']], g.checks.map((c) => [c.label, c.text, c.status === 'ok' ? 'Pass' : c.status === 'info' ? '–' : 'Review']))}`).join(''));

  if (sync.length) add('Generator synchronising panel', sync.map(({ result, sheet }) => syncPanelPrint(project, result, sheet)).join(''), 'sync-page');

  if (project.mvLinks?.length) {
    const sheet = buildMvLinkSheet(project);
    add('Mesh links', table(sheet.cols.map((c): Col => [c.title, c.align === 'left' ? undefined : 'n']), sheet.data.filter((r) => r.some((c) => c !== ''))));
  }

  add('Spare capacity', table([['Loop'], ['Cable rating A', 'n'], ['Current A', 'n'], ['Spare A', 'n'], ['Spare kVA', 'n']], d.loops.map((l) => {
    const rated = l.summary.ratedA ?? (l.sections.every((s) => s.ratedA) && l.sections.length ? Math.min(...l.sections.map((s) => s.ratedA!)) : undefined);
    const spare = rated !== undefined && l.currentA !== undefined ? rated - l.currentA : undefined;
    return [l.name, num(rated), num(l.currentA), num(spare), num(spare === undefined ? undefined : Math.sqrt(3) * l.summary.sourceKv * spare)];
  })));

  add('Transformer data', table([['TX', 'c'], ['Substation'], ['Ratio', 'c'], ['Vector group', 'c'], ['Impedance %', 'n'], ['kVA', 'n']], d.txs.map((t) => [t.tag, text(t.substation), t.ratio, t.vector, num(t.z, 1), num(t.kva)])));

  const cableM = new Map<string, number>();
  for (const s of d.loops.flatMap((l) => l.sections)) if (s.cable && s.lengthM) cableM.set(s.cable, (cableM.get(s.cable) ?? 0) + s.lengthM);
  add('Main quantities', table([['Item'], ['Unit', 'c'], ['Quantity', 'n']], [
    ...[...new Set(d.txs.map((t) => t.kva))].sort((a, b) => a - b).map((kva) => [`Transformers ${num(kva)} kVA`, 'no.', d.txs.filter((t) => t.kva === kva).length]),
    ...(d.rmus.length ? [['Ring main units', 'no.', d.rmus.length]] : []),
    ...[...cableM].map(([c, m]) => [`MV cable ${c} (route)`, 'm', num(m)])
  ]));

  add('Assumptions and exclusions', `<p>Demands are those held in the project on the date of this report. Cable lengths are design route lengths and exclude terminations and site allowances. Civil works, substation earthing and authority approvals are not covered by this report.</p>${meta.notes ? `<p>${esc(meta.notes)}</p>` : ''}`);

  const revisions = project.revisions ?? [];
  add('Revision history', table([['Rev', 'c'], ['Date', 'c'], ['Description'], ['By']], revisions.length
    ? revisions.map((r) => [r.id, fmtDate(r.date), r.description, r.by ?? ''])
    : [[rev, date, `Issued ${status.toLowerCase()}`, params.designedBy ?? '']]));

  const cables = new Map(d.loops.flatMap((l) => l.sections).filter((s) => s.cable).map((s) => [`${s.cable}|${s.r}|${s.x}|${s.ratedA}`, s]));
  const appendices: { title: string; html: string }[] = [];
  if (cables.size) appendices.push({ title: 'Cable data', html: table([['Cable'], ['R Ω/km (20 °C)', 'n'], ['X Ω/km', 'n'], ['Rating A', 'n']], [...cables.values()].map((s) => [s.cable, num(s.r, 3), num(s.x, 3), num(s.ratedA)])) });
  // Identical curves (only the names differ) are drawn once.
  const charts = new Map<string, { svg: string; title: string; rmus: string[] }>();
  for (const chain of d.grading) {
    const chart = mvGradingChart(project, chain);
    if (!chart.curves.length) continue;
    const svg = gradingChartSvg(chart);
    const key = svg.split(chain.rmu.name).join('').split(chain.board.id).join('');
    const found = charts.get(key) ?? { svg, title: chart.title, rmus: [] };
    if (!found.rmus.includes(chain.rmu.name)) found.rmus.push(chain.rmu.name);
    charts.set(key, found);
  }
  if (charts.size) appendices.push({ title: 'Grading curves', html: [...charts.values()].map((c) => `<figure><figcaption>${esc(c.rmus.length > 1 ? `Typical: ${c.title}. Applies to ${c.rmus.join(', ')}.` : c.title)}</figcaption>${c.svg}</figure>`).join('') });

  const letter = (i: number) => `Appendix ${String.fromCharCode(65 + i)}`;
  const detail: [string, string | undefined][] = [
    ['Project no.', info.projectNo], ['Client', info.owner], ['Consultant', info.consultant], ['Location', [info.plotNo, info.area].filter(Boolean).join(', ')],
    ['Document no.', meta.docNo], ['Status', status], ['Revision', `${rev} · ${date}`]
  ];
  const kvs = [...new Set(d.loops.map((l) => l.summary.sourceKv))];
  const cover = `<section class="cover"><h1>MV network design report</h1><p class="name">${esc(project.name)}</p><p>${kvs.length ? `${kvs.join(' / ')} kV · ` : ''}${d.loops.length} loop${d.loops.length === 1 ? '' : 's'} · ${d.txs.length} transformer${d.txs.length === 1 ? '' : 's'}</p>
<table class="kv">${detail.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v?.trim() || 'Not defined')}</td></tr>`).join('')}</table>
<table class="sign"><thead><tr><th></th><th>Prepared</th><th>Checked</th><th>Approved</th></tr></thead><tbody><tr><th>Name</th>${[params.designedBy, params.checkedBy, params.approvedBy].map((n) => `<td>${esc(n)}</td>`).join('')}</tr><tr><th>Signature</th><td></td><td></td><td></td></tr><tr><th>Date</th><td></td><td></td><td></td></tr></tbody></table></section>`;
  const contents = `<section class="page"><h2>Contents</h2><ul class="toc">${sections.map((s, i) => `<li>${i + 1}  ${esc(s.title)}</li>`).join('')}${appendices.map((a, i) => `<li>${letter(i)}  ${esc(a.title)}</li>`).join('')}</ul></section>`;

  const frame = pageFrameCss({ company: info.consultant, projectName: project.name, title: 'MV network design report', footer: [meta.docNo, `Rev ${rev}`, date].filter(Boolean).join(' · ') });
  return centreFigures(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(project.name)} – MV design report</title><style>
${frame}
${SYNC_PRINT_CSS}
@page cover { @top-left { content: none; } @top-right { content: none; } @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; } body { font: 8.5pt/1.4 ${PRINT.font}; color: #000; margin: 0; }
h1 { font-size: 22pt; margin: 40mm 0 3mm; } h2 { font-size: 11pt; margin: 6mm 0 3mm; border-bottom: .8pt solid #000; padding-bottom: 1mm; break-after: avoid; } h3 { font-size: 9pt; margin: 4mm 0 2mm; break-after: avoid; }
p { margin: 1.5mm 0; text-align: justify; } .note { font-size: 7.6pt; font-style: italic; }
.cover { page: cover; break-after: page; } .cover .name { font-size: 13pt; } .page { break-after: page; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0 3mm; font-size: 8pt; } thead { display: table-header-group; } tr { break-inside: avoid; }
th, td { border: .5pt solid #000; padding: 1mm 1.5mm; text-align: left; vertical-align: middle; }
.tot td { font-weight: 700; }
${CELL_CSS}
table.load { table-layout: fixed; } table.load th:first-child { width: 32%; }
.kv { margin-top: 12mm; } .kv th { width: 40mm; } .sign { margin-top: 10mm; } .sign td { height: 9mm; }
.toc { list-style: none; padding: 0; white-space: pre-wrap; } .toc li { padding: 1mm 0; border-bottom: .3pt dotted #000; }
.loop { break-inside: avoid-page; } svg { display: block; max-width: 100%; height: auto; margin: 2mm 0; } figure { margin: 0 0 5mm; break-inside: avoid; }
</style></head><body>${cover}${contents}${sections.map((s, i) => { const body = `<h2>${i + 1}  ${esc(s.title)}</h2>${s.html}`; return s.page ? `<div class="${s.page}">${body}</div>` : body; }).join('')}${appendices.map((a, i) => `<h2>${letter(i)}  ${esc(a.title)}</h2>${a.html}`).join('')}</body></html>`);
}
