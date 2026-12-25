import { REPORT_STATUS_TEXT, type ReportStatus } from '../calc/statusText';
import type { Project, ReportIssueStatus } from '../types';
import { currentRevision } from '../model/revisions';
import { projectNumber } from '../model/projectNumber';
import { esc, reportStatusOf } from './report';
import { docFooter, printDoc } from './printDoc';
import { NOTE_CSS, PRINT, statusSpan } from './printStyles';
import { reportDoc, revisionHistoryHtml, signOffHtml, valueOrMissing } from './reportFrame';
import type { Section } from './studyReport';
import pkg from '../../package.json';
import { displayVersion } from '../model/appVersion';
import { isRasterDataUrl } from '../util/escape';
import { fmtDate, fmtTime } from '../util/format';

/** Issue package: every document in a submission made from ONE frozen
 * calculation run, with a single-page cover holding identification, snapshot,
 * compact revision history, contents, concise open-items summary and sign-off. */

export const APP_VERSION: string = displayVersion(pkg.version);

/** Short fingerprint of the calculated project (FNV-1a, 32 bit): the same
 * inputs always give the same ID, any change gives a different one. */
export function snapshotId(project: Project): string {
  const s = JSON.stringify(project);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export interface Unresolved {
  study: string;
  item: string;
  check: string;
  value: string;
  status: Exclude<ReportStatus, 'ok'>;
  /** Board ID when the row belongs to a board, so repeated benign warnings can be grouped by board. */
  board?: string;
}

export interface GroupedWarning {
  study: string;
  board?: string;
  item: string;
  check: string;
  value: string;
  status: Exclude<ReportStatus, 'ok' | 'bad'>;
  count: number;
}

export interface GroupedUnresolved {
  /** Every FAIL item, listed individually (never grouped away). */
  fails: Unresolved[];
  /** Warnings and unverified items, grouped into one row per board when repeated on a board. */
  warnings: GroupedWarning[];
}

/** Everything not passing, as the reports state it: each table row's failing
 * or unverified cells (with the column it sits in), and each summary line that
 * isn't a pass (e.g. "Not verified — supply loop incomplete"). Fails first.
 * Board-level rollup summary tables (`summaryOnly`) are skipped when detail tables
 * exist, and identical items across main/appendix tables are deduplicated. */
export function unresolvedChecks(sections: Section[]): Unresolved[] {
  const out: Unresolved[] = [];
  const seen = new Set<string>();
  const push = (u: Unresolved) => {
    const key = `${u.study}\0${u.item}\0${u.check}\0${u.status}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(u);
  };
  for (const s of sections) {
    for (const m of s.summary) if (m.status && m.status !== 'ok' && !/^(Circuits|Boards|Pairs|Items|Breakers|Risers) checked$/i.test(m.label) && !/\d+ pass · \d+ (?:check|warning) · \d+ fail/.test(m.value)) push({ study: s.title, item: '—', check: m.label, value: m.value, status: m.status });
    const hasDetail = s.tables.some((t) => !t.summaryOnly && t.rows.length > 0);
    for (const t of s.tables) {
      if (t.summaryOnly && hasDetail) continue;
      // The overall result column repeats the cells before it; report the specific checks.
      const last = t.headers.length - 1;
      const overall = /^(result|status)$/i.test(t.headers[last] ?? '');
      const boardCol = t.headers.findIndex((h) => /^(board|from|main board)$/i.test(h));
      for (const row of t.rows) {
        const flagged = (c: (typeof row)[number]) => typeof c === 'object' && 's' in c && c.s !== 'ok';
        const bad = row.map((c, i) => ({ c, i })).filter(({ c, i }) => flagged(c) && !(overall && i === last));
        const shown = bad.length ? bad : overall && flagged(row[last]) ? [{ c: row[last], i: last }] : [];
        const text = (c: (typeof row)[number]) => String(typeof c === 'object' && 's' in c ? c.v : c);
        const board = boardCol >= 0 ? text(row[boardCol]) : undefined;
        for (const { c, i } of shown) {
          const cell = c as { v: string | number; s: Exclude<ReportStatus, 'ok'> };
          // Only the overall result is flagged: show the row's figures so the reader sees what to check.
          const check = bad.length ? t.headers[i] ?? '' : row.slice(1, last).map((x, k) => `${t.headers[k + 1]}: ${text(x)}`).join(' · ');
          push({ study: s.title, item: text(row[0]), check, value: String(cell.v), status: cell.s, ...(board ? { board } : {}) });
        }
      }
    }
  }
  const rank = (s: Exclude<ReportStatus, 'ok'>) => (s === 'bad' || s === 'data' ? 0 : 1);
  return out.sort((a, b) => rank(a.status) - rank(b.status));
}

/** Keeps every FAIL individually and groups repeated non-fail warnings by board (and study/status). */
export function groupUnresolved(items: Unresolved[]): GroupedUnresolved {
  const fails: Unresolved[] = [];
  const groups = new Map<string, Unresolved[]>();
  const standalone: Unresolved[] = [];
  for (const u of items) {
    if (u.status === 'bad') {
      fails.push(u);
      continue;
    }
    if (u.board) {
      const key = `${u.study}\0${u.board}\0${u.status}`;
      const list = groups.get(key);
      if (list) list.push(u);
      else groups.set(key, [u]);
    } else {
      standalone.push(u);
    }
  }
  const warnings: GroupedWarning[] = [];
  for (const list of groups.values()) {
    const first = list[0];
    const status = first.status as Exclude<ReportStatus, 'ok' | 'bad'>;
    if (list.length === 1) {
      warnings.push({ study: first.study, board: first.board, item: first.item, check: first.check, value: first.value, status, count: 1 });
      continue;
    }
    const partial = list.every((u) => /Short circuit:\s*Partial/i.test(u.check));
    if (partial) {
      const limits = [...new Set(list.map((u) => /Selectivity limit \(kA\):\s*([^\s·]+)/i.exec(u.check)?.[1]).filter(Boolean))];
      const limitNote = limits.length === 1 ? ` (limit ${limits[0]} kA)` : '';
      warnings.push({
        study: first.study, board: first.board, item: first.board!, status, count: list.length,
        check: `${list.length} pairs — partial selectivity${limitNote}`, value: REPORT_STATUS_TEXT[status]
      });
      continue;
    }
    const sameCheck = list.every((u) => u.check === first.check);
    warnings.push({
      study: first.study, board: first.board, item: first.board!, status, count: list.length,
      check: sameCheck ? `${list.length} circuits — ${first.check}` : `${list.length} items`, value: REPORT_STATUS_TEXT[status]
    });
  }
  for (const u of standalone) {
    warnings.push({ study: u.study, item: u.item, check: u.check, value: u.value, status: u.status as Exclude<ReportStatus, 'ok' | 'bad'>, count: 1 });
  }
  return { fails, warnings };
}

/** The calculation basis of each study, as the reports state it (no repeats). */
export function assumptions(sections: Section[]): { study: string; lines: string[] }[] {
  const seen = new Set<string>();
  return sections.map((s) => ({ study: s.title, lines: s.method.filter((l) => !seen.has(l) && seen.add(l)) })).filter((a) => a.lines.length);
}

export interface PackagePart { title: string; pages: number }
export interface PackageMeta { title: string; docNo?: string; projectNo?: string; preparedBy?: string; checkedBy?: string; approvedBy?: string; issueStatus?: ReportIssueStatus; calculatedAt: number; snapshot: string }

/** The footer stamp on every page of the package. */
export const packageStamp = (project: Project, m: PackageMeta) => {
  const rev = currentRevision(project);
  return `${project.name} · ${m.docNo ?? m.title} · ${rev ? `Rev ${rev.id}` : 'no revision'} · snapshot ${m.snapshot}`;
};

/** Single-page cover: identification, snapshot, compact revision history,
 * contents with page ranges, concise open-items summary (study tally plus
 * failures only) and prepared / checked / approved sign-off. */
export function packageCoverHtml(project: Project, m: PackageMeta, parts: PackagePart[], coverPages: number, sections: Section[]): string {
  const doc = reportDoc(project, {
    title: `${m.title} — issue package`,
    docNo: m.docNo,
    projectNo: m.projectNo || projectNumber(project) || undefined,
    preparedBy: m.preparedBy,
    checkedBy: m.checkedBy,
    approvedBy: m.approvedBy,
    issueStatus: m.issueStatus,
    date: m.calculatedAt
  });
  let page = coverPages + 1;
  const contents = parts.map((p) => { const from = page; page += p.pages; return { ...p, from, to: page - 1 }; });
  const open = unresolvedChecks(sections);
  const fails = open.filter((u) => u.status === 'bad');
  const other = open.length - fails.length;
  // Every FAIL and every DATA REQUIRED (a check that could not be made) is listed on the cover, one row each.
  const listed = open.filter((u) => u.status === 'bad' || u.status === 'data');
  const byStudy = new Map<string, { fails: number; warns: number }>();
  for (const u of open) {
    const cur = byStudy.get(u.study) ?? { fails: 0, warns: 0 };
    if (u.status === 'bad') cur.fails += 1;
    else cur.warns += 1;
    byStudy.set(u.study, cur);
  }
  const revText = doc.revision ? `${doc.revision}${doc.revisionDate ? ` (${doc.revisionDate})` : ''}` : undefined;
  const when = `${fmtDate(m.calculatedAt)}, ${fmtTime(m.calculatedAt)}`;
  const body = `<style>
  ${NOTE_CSS}
  .pkg-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6mm; border-top: ${PRINT.heavy} solid ${PRINT.rule}; padding-top: 3mm; margin-bottom: 2.5mm; }
  .pkg-head .kicker { color: ${PRINT.ink2}; margin: 0; font-size: 8pt; letter-spacing: .18em; text-transform: uppercase; }
  .pkg-head h1 { font-size: 16pt; margin: 1mm 0 0; line-height: 1.2; }
  .logo { max-height: 14mm; max-width: 55mm; flex: none; }
  h2 { font-size: 9pt; color: ${PRINT.ink}; border-bottom: ${PRINT.thin} solid ${PRINT.rule}; padding-bottom: 0.8mm; margin: 3.5mm 0 1.5mm; text-transform: uppercase; letter-spacing: .04em; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: ${PRINT.table}; }
  th, td { border: ${PRINT.thin} solid ${PRINT.rule}; padding: 0.9mm 1.6mm; text-align: left; vertical-align: middle; }
  thead th { background: ${PRINT.fill}; font-weight: 700; text-align: center; vertical-align: middle; white-space: normal; }
  .id-tbl th { background: ${PRINT.fill}; width: 16%; font-weight: 400; color: ${PRINT.ink2}; }
  .id-tbl td { width: 34%; }
  .revs th:first-child, .revs td:first-child { width: 10%; }
  .revs th:nth-child(2), .revs td:nth-child(2) { width: 16%; white-space: nowrap; }
  .revs th:last-child, .revs td:last-child { width: 20%; }
  .sign { margin-top: 0; }
  .sign th:first-child { width: 20%; background: ${PRINT.fill}; font-weight: 700; }
  .sign td { height: 14px; }
  .cover-rev-note { margin: 1mm 0; padding: 1.4mm 2.5mm; font-size: ${PRINT.table}; }
  td.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bad, .warn { color: ${PRINT.ink}; font-weight: 700; } .ok { color: ${PRINT.ink}; }
  .snap { font: 700 8.5pt monospace; letter-spacing: 0.5px; }
  .note { color: ${PRINT.ink2}; font-size: ${PRINT.small}; margin-top: 3mm; }
  tr { break-inside: avoid; }
  </style>
  <div class="pkg-head">
    <div><p class="kicker">${esc(doc.projectName)}</p><h1>${esc(doc.title)}</h1></div>
    ${isRasterDataUrl(doc.logo) ? `<img class="logo" src="${esc(doc.logo)}" alt="">` : ''}
  </div>
  <table class="id-tbl"><tbody>
    <tr><th>Project</th><td>${esc(doc.projectName)}</td><th>Document no.</th><td>${valueOrMissing(doc.docNo)}</td></tr>
    <tr><th>Client</th><td>${valueOrMissing(doc.client)}</td><th>Revision</th><td>${valueOrMissing(revText)}</td></tr>
    <tr><th>Consultant</th><td>${valueOrMissing(doc.consultant)}</td><th>Date</th><td>${esc(doc.date)}</td></tr>
    ${doc.location || doc.projectNo ? `<tr><th>Plot / area</th><td>${doc.location ? esc(doc.location) : '—'}</td><th>Project no.</th><td>${valueOrMissing(doc.projectNo)}</td></tr>` : ''}
    <tr><th>System</th><td>${project.voltageV} V, 3-phase + N, ${project.frequencyHz} Hz</td><th>Snapshot</th><td><span class="snap">${esc(m.snapshot)}</span> · ${esc(when)}</td></tr>
  </tbody></table>
  <h2>Revision history</h2>
  ${revisionHistoryHtml(doc)}
  <h2>Contents</h2>
  <table><thead><tr><th>#</th><th>Document</th><th class="num">Pages</th></tr></thead><tbody>
  <tr><td>—</td><td>This cover: identification, contents and open items</td><td class="num">1${coverPages > 1 ? `–${coverPages}` : ''}</td></tr>
  ${contents.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.title)}</td><td class="num">${c.from}${c.to > c.from ? `–${c.to}` : ''}</td></tr>`).join('')}
  </tbody></table>
  <h2>Unresolved checks</h2>
  ${open.length
    ? `<p><span class="${fails.length ? 'bad' : 'warn'}">${fails.length} fail${fails.length === 1 ? '' : 's'} · ${other} warning${other === 1 ? '' : 's'} / unverified</span> — summary by study (full warning detail is inside each study report).</p>
  <table><thead><tr><th>Study</th><th class="num">Fails</th><th class="num">Warnings / unverified</th></tr></thead><tbody>${[...byStudy.entries()].map(([study, c]) => `<tr><td>${esc(study)}</td><td class="num${c.fails ? ' bad' : ''}">${c.fails}</td><td class="num">${c.warns}</td></tr>`).join('')}</tbody></table>
  ${listed.length ? `<table><thead><tr><th>Study</th><th>Item</th><th>Check</th><th>Result</th></tr></thead><tbody>${listed.map((u) => `<tr><td>${esc(u.study)}</td><td>${esc(u.item)}</td><td>${esc(u.check)}</td><td class="bad">${reportStatusOf(u.value) ? statusSpan(esc(u.value)) : `${statusSpan(REPORT_STATUS_TEXT.bad)} — ${esc(u.value)}`}</td></tr>`).join('')}</tbody></table>` : ''}`
    : '<p class="ok">None — every check in the studies of this package passes.</p>'}
  <h2>Prepared, checked and approved</h2>
  ${signOffHtml(doc)}
  <p class="note">Every document in this package was produced from snapshot <b>${esc(m.snapshot)}</b>. The snapshot ID is printed at the foot of every page; a page with a different ID is not part of this issue.</p>`;
  return printDoc(project, { title: `${project.name} — issue package`, headRight: `${m.title} — issue package`, footer: docFooter(project, { docNo: m.docNo, date: new Date(m.calculatedAt) }), body });
}
