import { groupByPanel, motorStartVdLimit, type VdRow } from '../calc/voltageDrop';
import { REPORT_STATUS_TEXT, STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import { cableLengthM, conductorText, resistanceFactor } from '../calc/electrical';
import { familyOfType } from '../calc/cableFamily';
import { systemVoltagesV, systemVoltageText } from '../calc/boardVoltage';
import { signedPct, vdCases } from '../calc/voltageRise';
import { ATTENTION_MAX, esc, fig, PLAIN_CSS, reportHead, tally } from './report';
import { statusSpan } from './printStyles';
import { destMarker } from './outline';
import { docFooter, printDoc } from './printDoc';
import type { Project } from '../types';
import type { RiserVd } from '../calc/busbar';
import { fmtFixed, fmtUpTo } from '../util/format';

export const VD_HEADERS = [
  'Ref', 'From panel', 'To', 'Type', 'Load (kW)', 'PF', 'Ib (A)', 'Phase', 'Cable / busduct', 'Length (m)',
  'mV/A/m', 'Vd (V)', 'Vd (%)', 'Upstream (%)', 'Total Vd (%)', 'Limit (%)', 'Motor start (%)', 'Result', 'Remarks'
];

const n = (v: number, d: number) => fmtFixed(v, d);
const isPureInlineTx = (f: VdRow['feeder']) => !!f.inlineTx && f.lengthM === 0;

export const cableText = (r: VdRow) => {
  const s = conductorText(r.feeder);
  if (r.feeder.busduct || isPureInlineTx(r.feeder)) return s;
  return familyOfType(r.feeder.cableType).conductor === 'al' ? `${s} (Al)` : s;
};

/** Motors: drop while starting against its own limit, e.g. "11.6 / 10 — exceeds". */
export const startText = (r: VdRow) => (r.startPct === undefined ? '' : !Number.isFinite(r.startPct) ? '—' : `${fig.pct(r.startPct)} / ${motorStartVdLimit()}${r.startPct > motorStartVdLimit() ? ' — exceeds' : ''}`);

/** One row of the table as text, in VD_HEADERS order. */
export function vdCells(r: VdRow): string[] {
  const pureTx = isPureInlineTx(r.feeder);
  return [
    r.feeder.id, r.from.id, r.toName, r.toType, String(fig.power(r.loadKw)), String(fig.ratio(r.pf)), String(fig.current(r.ib)), r.threePhase ? '3-ph' : '1-ph',
    cableText(r), pureTx ? '—' : fmtUpTo(cableLengthM(r.feeder.lengthM), 1), pureTx ? '—' : String(fig.mvAm(r.mvPerAm)), String(fig.fixed(r.vdV, 2)), String(fig.pct(r.vdPct)), String(fig.pct(r.upstreamPct)),
    String(fig.pct(r.totalPct)), n(r.limitPct, 1), startText(r), !Number.isFinite(r.totalPct) ? REPORT_STATUS_TEXT.data : STATUS_TEXT[r.status],
    [r.vdBasis && r.vdBasis.phase !== r.vdBasis.currentPhase ? `Vd on phase ${r.vdBasis.phase}: ${fig.current(r.vdBasis.a)} A at PF ${n(r.vdBasis.pf, 3)}${r.vdBasis.leading ? ' leading' : ''} (Ib on ${r.vdBasis.currentPhase})` : '', r.feeder.remarks ?? ''].filter(Boolean).join('; ')
  ];
}

/** The same row for a CSV: numbers without thousands separators, so a spreadsheet reads them as numbers. */
export const vdCsvCells = (r: VdRow) => vdCells(r).map((c, i) => (NUMERIC.has(VD_HEADERS[i]) ? c.replace(/,/g, '') : c));

export const scopeLabel = (project: Project, boardId: string) => {
  const b = project.boards.find((x) => x.id === boardId);
  return b ? `${b.id} – ${b.name}` : 'Entire system';
};

/** Columns the printed report leaves out: From panel (the section heading says it), Limit when
 * every cable has the same one (stated in the summary), Motor start and Remarks when empty. */
function printedColumns(rows: VdRow[], sameLimit = new Set(rows.map((r) => r.limitPct)).size <= 1): number[] {
  const cells = rows.map(vdCells);
  const col = (h: string) => VD_HEADERS.indexOf(h);
  const empty = (h: string) => cells.every((c) => !c[col(h)]);
  const drop = new Set([col('From panel'), ...(sameLimit ? [col('Limit (%)')] : []), ...(empty('Motor start (%)') ? [col('Motor start (%)')] : []), ...(empty('Remarks') ? [col('Remarks')] : [])]);
  return VD_HEADERS.map((_, i) => i).filter((i) => !drop.has(i));
}

const NUMERIC = new Set(['Load (kW)', 'PF', 'Ib (A)', 'Length (m)', 'mV/A/m', 'Vd (V)', 'Vd (%)', 'Upstream (%)', 'Total Vd (%)', 'Limit (%)']);

const cmpTotal = (a: number, b: number) => {
  const fa = Number.isFinite(a), fb = Number.isFinite(b);
  if (fa !== fb) return fa ? 1 : -1; // uncalculated / missing input first among failures
  return b - a;
};

/** Print-ready voltage drop report in the plain black-and-white style: document block,
 * results summary with the cables needing attention, design basis, then one table per
 * panel (cables fed from it) with source-to-end totals against the limit, and the risers. */
export function buildVdReportHtml(project: Project, rows: VdRow[], scope: string, risers: RiserVd[] = []): string {
  const loadRows = rows.filter((r) => !r.feeder.generation);
  const t = tally(loadRows.map((r) => r.status));
  const worst = loadRows.reduce<VdRow | undefined>((w, r) => (Number.isFinite(r.totalPct) && (!w || r.totalPct > w.totalPct) ? r : w), undefined);
  const limits = [...new Set(loadRows.map((r) => r.limitPct))].sort((a, b) => a - b);
  const limitText = limits.length > 1 ? `${n(limits[0], 1)}–${n(limits[limits.length - 1], 1)} % (per cable)` : `${n(limits[0] ?? project.vdLimitPct, 1)} % source to load`;
  const cls = (h: string) => (NUMERIC.has(h) || h === 'Motor start (%)' ? ' class="n"' : h === 'Phase' ? ' class="c"' : h === 'Remarks' ? ' class="rem"' : '');
  const panelIds = new Set(loadRows.map((r) => r.from.id));
  const rawCases = vdCases(project);
  const cases = rawCases && loadRows.length > 0 && (scope === 'Entire system' || rawCases.generation.some((id) => panelIds.has(project.feeders.find((f) => f.id === id)?.boardId ?? '')))
    ? rawCases
    : undefined;

  // Page 1: cables (and risers) that fail or need a look, uncalculated and worst first.
  type Attention = { st: 'warn' | 'bad'; cellSt: ReportStatus; ref: string; path: string; vd: string; up: string; total: number };
  const attention: Attention[] = [
    ...loadRows.filter((r) => r.status !== 'ok').map((r): Attention => ({
      st: r.status as 'warn' | 'bad',
      cellSt: !Number.isFinite(r.totalPct) ? 'data' : r.status,
      ref: r.feeder.id, path: `${r.from.id} → ${r.toName}`,
      vd: String(fig.pct(r.vdPct)), up: String(fig.pct(r.upstreamPct)), total: r.totalPct
    })),
    ...risers.filter((v) => v.status !== 'ok').map((v): Attention => ({
      st: v.status as 'warn' | 'bad',
      cellSt: v.status,
      ref: v.riser.name, path: `Busbar riser from ${v.riser.sourceBoardId ?? '—'}`,
      vd: '', up: String(fig.pct(v.upstreamPct)), total: v.noType ? NaN : v.exactTopPct
    })),
    ...(cases?.riseOk === false ? [{
      st: 'bad' as const, cellSt: 'bad' as const,
      ref: cases.rise.worstAt, path: 'Voltage rise (generation)',
      vd: '', up: '', total: cases.rise.worstPct
    }] : [])
  ].sort((a, b) => (a.st === b.st ? cmpTotal(a.total, b.total) : a.st === 'bad' ? -1 : 1));
  const shown = attention.slice(0, ATTENTION_MAX);
  const summary = `<div class="sum"><table class="grid">
    <thead><tr><th>Cables</th><th>Pass</th><th>Warning</th><th>Fail</th></tr></thead><tbody>
    <tr><td class="n">${loadRows.length}</td><td class="n">${t.ok}</td><td class="n">${t.warn}</td><td class="n bad">${t.bad}</td></tr>
    <tr><th colspan="2">Highest total</th><td colspan="2" class="n">${worst ? `${fig.pct(worst.totalPct)} % — ${esc(worst.from.id)} / ${esc(worst.feeder.id)}` : '—'}</td></tr>
    <tr><th colspan="2">Limit</th><td colspan="2" class="n">${esc(limitText)}</td></tr></tbody></table>
    <div class="box"><b>${attention.length ? `Needs attention (${attention.length})` : 'Nothing needs attention — every cable is within the limit'}</b>${shown.length ? `<table class="grid">
      <thead><tr><th>Cable</th><th>From → to</th><th>This cable (%)</th><th>Upstream (%)</th><th>Total (%)</th><th>Result</th></tr></thead><tbody>
      ${shown.map((a) => `<tr><td>${esc(a.ref)}</td><td>${esc(a.path)}</td><td class="n">${a.vd}</td><td class="n">${a.up}</td><td class="n">${Number.isFinite(a.total) ? String(fig.pct(a.total)) : 'Not calculated'}</td><td class="${a.cellSt} c">${statusSpan(REPORT_STATUS_TEXT[a.cellSt])}</td></tr>`).join('')}</tbody></table>` : ''}
    ${attention.length > ATTENTION_MAX ? `<p class="note">…and ${attention.length - ATTENTION_MAX} more — all ${attention.length} are listed under “Items needing attention” below.</p>` : ''}</div></div>`;
  // Every cable or riser that fails or needs a look, none left out.
  const allItems = attention.length > ATTENTION_MAX ? `<h2>Items needing attention (all ${attention.length})</h2><table class="grid"><thead>
      <tr><th>Cable</th><th>From → to</th><th class="n">This cable (%)</th><th class="n">Upstream (%)</th><th class="n">Total (%)</th><th>Result</th></tr></thead><tbody>
      ${attention.map((a) => `<tr><td>${esc(a.ref)}</td><td>${esc(a.path)}</td><td class="n">${a.vd}</td><td class="n">${a.up}</td><td class="n">${Number.isFinite(a.total) ? String(fig.pct(a.total)) : 'Not calculated'}</td><td class="${a.cellSt} c">${statusSpan(REPORT_STATUS_TEXT[a.cellSt])}</td></tr>`).join('')}</tbody></table>` : '';

  const sameLimit = new Set(loadRows.map((r) => r.limitPct)).size <= 1;
  const panels = groupByPanel(loadRows)
    .map(({ board, rows: rs }) => {
      const cols = printedColumns(rs, sameLimit);
      const head = `<tr>${cols.map((i) => `<th${cls(VD_HEADERS[i])}>${esc(VD_HEADERS[i])}</th>`).join('')}</tr>`;
      const lines = rs
        .map((r) => {
          const c = vdCells(r);
          const rowSt: ReportStatus = !Number.isFinite(r.totalPct) ? 'data' : r.status;
          return `<tr>${cols.map((i) => (VD_HEADERS[i] === 'Result' ? `<td class="${rowSt} c">${statusSpan(esc(c[i]))}</td>` : `<td${cls(VD_HEADERS[i])}>${esc(c[i])}</td>`)).join('')}</tr>`;
        })
        .join('');
      return `<h2 id="vd-${esc(board.id)}">${destMarker(`vd-${board.id}`, `${board.id} – ${board.name}`)}${esc(board.id)} – ${esc(board.name)}${board.kind ? ` (${esc(board.kind)})` : ''}</h2><table class="grid vd"><thead>${head}</thead><tbody>${lines}</tbody></table>`;
    })
    .join('');

  const multiV = systemVoltagesV(project).length > 1;
  const hasMotors = loadRows.some((r) => r.startPct !== undefined);
  const hasInlineTx = loadRows.some((r) => !!r.feeder.inlineTx);
  const hasBusduct = loadRows.some((r) => !!r.feeder.busduct);
  const hasAl = loadRows.some((r) => !r.feeder.busduct && !isPureInlineTx(r.feeder) && familyOfType(r.feeder.cableType).conductor === 'al');
  const riseHtml = cases ? (() => {
    const at = (id: string) => (id === cases.boardId ? '' : ` (${id})`);
    const dropSt: ReportStatus = cases.dropOk ? 'ok' : 'bad';
    const riseCell = cases.riseOk === undefined ? '<td class="c">—</td>' : `<td class="${cases.riseOk ? 'ok' : 'bad'} c">${STATUS_TEXT[cases.riseOk ? 'ok' : 'bad']}</td>`;
    const genRows = cases.generation
      .map((id) => project.feeders.find((f) => f.id === id))
      .filter((f): f is Project['feeders'][number] => !!f)
      .map((f) => `<tr><td>${esc(f.id)}</td><td>${esc(f.boardId)}</td><td>${esc(f.name || f.id)}</td><td class="n">${fig.power(f.loadKw)}</td><td>${esc(conductorText(f))}</td><td class="n">${fmtUpTo(cableLengthM(f.lengthM), 1)}</td><td class="n">${esc(signedPct(cases.terminalPct[f.id]))}</td></tr>`)
      .join('');
    return `<h2>Voltage rise (generation)</h2>
<p class="note">Generation circuits are excluded from load voltage-drop tables and checked for voltage rise at light load (${fmtUpTo(cases.rise.loadPct, 1)} % of full) with full export.</p>
<table class="grid"><thead><tr><th>Case</th><th>Loads</th><th>Generation</th><th class="n">${esc(cases.boardId)} (%)</th><th class="n">Worst (%)</th><th>Limit</th><th>Result</th></tr></thead><tbody>
  <tr><td>Drop</td><td>Full (demand factors)</td><td>Off</td><td class="n">${esc(signedPct(cases.drop.boardPct[cases.boardId] ?? 0))}</td><td>${esc(signedPct(cases.drop.worstPct))}${esc(at(cases.drop.worstAt))}</td><td>${esc(fmtUpTo(cases.dropLimitPct, 1))} % drop</td><td class="${dropSt} c">${REPORT_STATUS_TEXT[dropSt]}</td></tr>
  <tr><td>Rise</td><td>Light (${esc(fmtUpTo(cases.rise.loadPct, 1))} % of full)</td><td>Full export</td><td class="n">${esc(signedPct(cases.rise.boardPct[cases.boardId] ?? 0))}</td><td>${esc(signedPct(cases.rise.worstPct))}${esc(at(cases.rise.worstAt))}</td><td>${cases.riseLimitPct !== undefined ? `${esc(fmtUpTo(cases.riseLimitPct, 1))} % rise` : 'No limit set'}</td>${riseCell}</tr>
</tbody></table>${genRows ? `
<table class="grid"><thead><tr><th>Ref</th><th>From panel</th><th>Generation</th><th class="n">Export (kW)</th><th>Cable / busduct</th><th class="n">Length (m)</th><th class="n">Terminal rise (%)</th></tr></thead><tbody>${genRows}</tbody></table>` : ''}`;
  })() : '';

  const body = `${PLAIN_CSS}<style>table.vd td { white-space: nowrap; } table.vd th:nth-child(2) { width: 48mm; } table.vd td:nth-child(2), table.vd td.rem { white-space: normal; }</style>
${reportHead(project, 'Voltage drop calculation', project.vdReportDocNo, `Scope: ${scope}`)}

<h2>Results summary</h2>
${summary}
${allItems}

<h2>Design basis</h2>
<table class="grid"><tbody>
  <tr><th>System</th><td>${esc(systemVoltageText(project))}, 3-phase + N, ${project.frequencyHz} Hz · limit ${esc(limitText)}${hasMotors ? ` · motor starting limit ${motorStartVdLimit()} % source to motor` : ''}</td></tr>
  <tr><th>Method</th><td>Vd = mV/A/m × Ib × L ÷ 1000, with mV/A/m = k × (R·cos φ + X·sin φ); ${multiV ? "k = √3 for 3-phase (% of each board's line voltage), 2 for single-phase (% of phase voltage)" : `k = √3 for 3-phase (% of ${project.voltageV} V), 2 for single-phase (% of ${(project.voltageV / Math.sqrt(3)).toFixed(0)} V)`}. R at ${project.vdTempC === undefined ? 'operating temperature (1.2 × R20' : `${project.vdTempC} °C (R20 × ${resistanceFactor(project.vdTempC).toFixed(3)}`}, IEC 60228).${hasMotors ? ` Motor starting: upstream drop + cable drop × starting-current multiple (limit ${motorStartVdLimit()} %).` : ''}${hasInlineTx ? ' In-line transformers: regulation ε = (S ÷ Sn) · (uR·cos φ + uX·sin φ) less tap boost.' : ''}${hasBusduct ? ' Busducts: manufacturer R (× 1.2) and X per metre.' : ''}${hasAl ? ' Aluminium cables use aluminium conductor resistance.' : ''}${risers.length ? " Busbar risers: section-by-section drop from each section's diversified P and Q, plus upstream drop." : ''}</td></tr>
  <tr><th>Scope</th><td>Panel-to-panel and equipment cables. ${project.vdFinalCircuits ? "Each DB's worst final circuit is included (marked)." : 'Final circuits below each DB are not included;'} a DB's load is taken from its load schedule. Total Vd = drop from the source to the From panel + this cable.</td></tr>
</tbody></table>
${panels || '<p class="note">No cables selected.</p>'}
${riseHtml}
${risers.map((v) => `<h2>Busbar riser ${esc(v.riser.name)} — from ${esc(v.riser.sourceBoardId ?? '—')}</h2>
<p>Design current ${fig.current(v.designA)} A${v.noType ? '' : ` · z = ${fmtFixed(v.zOhmPerM * 1000, 3)} mΩ/m`} · concentrated length ${fmtFixed(v.concentratedM, 1)} m (full current) · distributed length ${fmtFixed(v.distributedM, 1)} m · upstream ${fig.pct(v.upstreamPct)} %<br>
${v.noType ? `<b class="bad">Not calculated — no busbar size in the data carries ${fig.current(v.designA)} A. ${STATUS_TEXT.bad}.</b>` : `Last tap-off${v.vdEndFloor ? ` (${esc(v.vdEndFloor)})` : ''}: floor by floor <b class="${v.status}">${fig.pct(v.exactTopPct)} %</b> · uniformly distributed load check ΔV = √3 · I · z · (Lc + Ld/2): ${fig.pct(v.uniformTopPct)} %`}</p>${v.noType ? '' : `
<table class="grid"><thead><tr><th>Section</th><th>Part</th><th class="n">Length (m)</th><th class="n">Current (A)</th><th class="n">Vd (%)</th><th class="n">Total at end (%)</th><th>Result</th></tr></thead><tbody>
${v.segments.map((g) => { const st = g.cumPct > v.limitPct ? 'bad' : g.cumPct > v.limitPct * 0.85 ? 'warn' : 'ok'; return `<tr><td>${esc(g.label)}</td><td>${g.kind}</td><td class="n">${fig.fixed(g.lengthM, 1)}</td><td class="n">${fig.current(g.currentA)}</td><td class="n">${fig.pct(g.vdPct)}</td><td class="n">${fig.pct(g.cumPct)}</td><td class="${st} c">${statusSpan(STATUS_TEXT[st])}</td></tr>`; }).join('')}
</tbody></table>`}`).join('')}`;

  return printDoc(project, { title: `${project.name} — voltage drop calculation`, headRight: 'Voltage drop calculation',
    footer: docFooter(project, { docNo: project.vdReportDocNo }), body, landscape: true });
}
