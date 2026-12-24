import { boardAndDescendants } from '../model/edit';
import { boardSummary } from '../calc/summary';
import type { CalcRun } from '../calc/runs';
import { boardLocation, findFloor } from '../model/levels';
import {
  circuitResultsOf,
  getPanelOf,
  listPanelsOf,
  projectSummaryOf,
  r,
  runChecksOf,
  type CircuitRow,
  type PanelRow,
} from '../model/projectQueries';
import type { Board, BoardKind, Project } from '../types';
import type { Question, Reading } from './reader';
import { LEVEL_TERMS, normalizeBoardTag, parseLevel, VIEW_TERMS, type BoardType, type GotoView } from './terms';

export interface AnswerRow {
  label: string;
  value?: string;
  go?: { panel?: string; circuit?: string; view?: GotoView };
}

export interface Answer {
  title: string;
  rows: AnswerRow[];
  more: number;
  note?: string;
}

export interface AnswerContext {
  resultsStale?: boolean;
  maxRows?: number;
}

export interface GoItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
}

const DEFAULT_MAX_ROWS = 50;
const STALE_NOTE = 'Results are older than the last change. Press Run (F5) for current figures.';

function fmt(n: number | undefined, unit: string): string | undefined {
  const rounded = r(n, 2);
  return rounded === undefined ? undefined : `${rounded} ${unit}`;
}

function makeAnswer(title: string, allRows: AnswerRow[], ctx?: AnswerContext): Answer {
  const note = ctx?.resultsStale ? STALE_NOTE : undefined;
  const maxRows = Math.max(0, ctx?.maxRows ?? DEFAULT_MAX_ROWS);
  const rows = allRows.slice(0, maxRows);
  const more = Math.max(0, allRows.length - maxRows);
  return note ? { note, title, rows, more } : { title, rows, more };
}

function findBoard(p: Project, tag: string): Board | undefined {
  const lower = tag.toLowerCase();
  const exact = p.boards.find((b) => b.id === tag) ?? p.boards.find((b) => b.id.toLowerCase() === lower);
  if (exact) return exact;
  const norm = normalizeBoardTag(tag);
  if (!norm) return undefined;
  return p.boards.find((b) => normalizeBoardTag(b.id) === norm);
}

function boardMatchesType(kind: BoardKind | undefined, boardType: BoardType): boolean {
  if (!kind) return false;
  if (boardType === 'MDB') return kind === 'MDB' || kind === 'LV-MDB';
  if (boardType === 'EMDB') return kind === 'EMDB' || kind === 'LV-EMDB';
  return kind === boardType;
}

function textMatchesLevel(text: string, levelCode: string): boolean {
  if (!text) return false;
  if (parseLevel(text) === levelCode) return true;
  const lower = text.toLowerCase();
  for (const [term, code] of Object.entries(LEVEL_TERMS)) {
    if (code !== levelCode || term.length < 2) continue;
    if (hasExactWord(lower, term)) return true;
  }
  return false;
}

function tagMatchesLevel(tag: string, levelCode: string): boolean {
  const parts = tag.split(/[-_\s]+/).filter(Boolean);
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    if (parseLevel(seg) === levelCode) return true;
    const m = /^([a-z]{2,4})\d+$/i.exec(seg);
    if (m && parseLevel(m[1]) === levelCode) return true;
  }
  return false;
}

function boardMatchesLevel(p: Project, board: Board, levelCode: string): boolean {
  const floor = findFloor(p.building, board.level);
  if (floor) {
    return parseLevel(floor.tag) === levelCode || parseLevel(floor.name) === levelCode;
  }
  const loc = boardLocation(p, board);
  if (loc && textMatchesLevel(loc, levelCode)) return true;
  return tagMatchesLevel(board.id, levelCode);
}

function compareMetric(val: number | undefined, op: '>' | '<', threshold: number | undefined): boolean {
  if (val === undefined || threshold === undefined) return false;
  return op === '>' ? val > threshold : val < threshold;
}

function panelFilterValue(row: PanelRow, field: 'loadingPct' | 'currentA' | 'faultKa'): { num: number | undefined; unit: string } {
  switch (field) {
    case 'loadingPct':
      return { num: row.loadingPct, unit: '%' };
    case 'currentA':
      return { num: row.currentA, unit: 'A' };
    case 'faultKa':
      return { num: row.faultKA, unit: 'kA' };
  }
}

function circuitFilterValue(row: CircuitRow, field: 'vdPct' | 'loadingPct' | 'currentA' | 'faultKa'): { num: number | undefined; unit: string } {
  switch (field) {
    case 'vdPct':
      return { num: row.vdTotalPct ?? row.vdPct, unit: '%' };
    case 'loadingPct':
      return { num: row.loadingPct, unit: '%' };
    case 'currentA':
      return { num: row.ibA, unit: 'A' };
    case 'faultKa':
      return { num: row.faultKA, unit: 'kA' };
  }
}

function statusText(status: string): string {
  if (status === 'bad') return 'Fail';
  if (status === 'warn') return 'Check';
  return 'OK';
}

function answerListPanels(p: Project, q: Question, ctx?: AnswerContext): Answer {
  if (q.filter?.field === 'vdPct') {
    return makeAnswer("I can't filter panels by voltage drop.", [], ctx);
  }

  const allPanels = listPanelsOf(p);
  const panelById = new Map<string, PanelRow>(allPanels.map((row) => [row.id, row]));
  const boardById = new Map<string, Board>(p.boards.map((b) => [b.id, b]));

  if (q.feeds) {
    const start = findBoard(p, q.feeds);
    if (!start) {
      return makeAnswer(`No panel ${q.feeds}.`, [], ctx);
    }
    const chain: AnswerRow[] = [];
    const visited = new Set<string>();
    let cur: Board | undefined = start;
    while (cur && !visited.has(cur.id)) {
      visited.add(cur.id);
      const row = panelById.get(cur.id);
      const label = cur.name ? `${cur.id} — ${cur.name}` : cur.id;
      const value = row?.fedFrom ? `Fed from ${row.fedFrom}` : 'Main source';
      chain.push({ label, value, go: { panel: cur.id } });
      cur = cur.upstreamId ? boardById.get(cur.upstreamId) : undefined;
    }
    return makeAnswer(`Supply chain for ${start.id}`, chain, ctx);
  }

  let filtered = allPanels;

  let source: Board | undefined;
  if (q.fedFrom) {
    source = findBoard(p, q.fedFrom);
    if (!source) return makeAnswer(`No panel ${q.fedFrom}.`, [], ctx);
    const from = source.id;
    const below = boardAndDescendants(p, from);
    filtered = filtered.filter((row) => row.id !== from && below.has(row.id));
  }

  if (q.level) {
    const targetLevel = q.level;
    filtered = filtered.filter((row) => {
      const b = boardById.get(row.id);
      return b ? boardMatchesLevel(p, b, targetLevel) : false;
    });
  }

  if (q.boardType) {
    const targetType = q.boardType;
    filtered = filtered.filter((row) => boardMatchesType(row.kind, targetType));
  }

  const metricFilter = q.filter;
  if (metricFilter && metricFilter.field !== 'vdPct') {
    const field = metricFilter.field;
    const threshold = metricFilter.overLimit && field === 'loadingPct' ? 100 : metricFilter.value;
    filtered = filtered.filter((row) => {
      const { num } = panelFilterValue(row, field);
      return compareMetric(num, metricFilter.op, threshold);
    });
  }

  const rows: AnswerRow[] = filtered.map((row) => {
    const label = row.name ? `${row.id} — ${row.name}` : row.id;
    let value: string | undefined;
    if (metricFilter && metricFilter.field !== 'vdPct') {
      const { num, unit } = panelFilterValue(row, metricFilter.field);
      value = fmt(num, unit);
    } else if (source) {
      value = row.fedFrom ? `Fed from ${row.fedFrom}` : undefined;
    } else {
      const parts = [fmt(row.currentA, 'A'), fmt(row.loadingPct, '%'), fmt(row.faultKA, 'kA')].filter(
        (x): x is string => Boolean(x),
      );
      value = parts.length ? parts.join(' · ') : undefined;
    }
    return { label, ...(value ? { value } : {}), go: { panel: row.id } };
  });

  const parts: string[] = [];
  if (q.boardType) parts.push(`${q.boardType} panels`);
  else parts.push('Panels');
  if (q.level) parts.push(`on ${q.level}`);
  if (source) parts.push(`fed from ${source.id}`);
  const title = `${parts.join(' ')} (${filtered.length})`;
  return makeAnswer(title, rows, ctx);
}

function answerGetPanel(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  const tag = q.panel ?? '';
  const board = findBoard(p, tag);
  if (!board) {
    return makeAnswer(`No panel ${tag}.`, [], ctx);
  }
  const detail = getPanelOf(p, run, board.id);
  const rows: AnswerRow[] = detail.circuits.map((c) => {
    const label = c.name ? `${c.id} — ${c.name}` : c.id;
    const parts = [statusText(c.status), fmt(c.ibA, 'A'), fmt(c.vdTotalPct ?? c.vdPct, '%')].filter(
      (x): x is string => Boolean(x),
    );
    return { label, value: parts.join(' · '), go: { panel: detail.id, circuit: c.id } };
  });
  const title = detail.name ? `${detail.id} — ${detail.name}` : detail.id;
  return makeAnswer(title, rows, ctx);
}

function answerCircuitResults(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  let panelId: string | undefined;
  if (q.panel) {
    const board = findBoard(p, q.panel);
    if (!board) {
      return makeAnswer(`No panel ${q.panel}.`, [], ctx);
    }
    panelId = board.id;
  }

  const all = circuitResultsOf(run, panelId, 'all', Math.max(run.results.length, 1)).circuits;
  const f = q.filter;
  const threshold = f
    ? f.overLimit && f.field === 'vdPct'
      ? p.vdLimitPct
      : f.overLimit && f.field === 'loadingPct'
        ? 100
        : f.value
    : undefined;

  const matched = f
    ? all.filter((c) => {
        const { num } = circuitFilterValue(c, f.field);
        return compareMetric(num, f.op, threshold);
      })
    : all;

  const rows: AnswerRow[] = matched.map((c) => {
    const label = c.name ? `${c.panel} · ${c.id} — ${c.name}` : `${c.panel} · ${c.id}`;
    let value: string | undefined;
    if (f) {
      const { num, unit } = circuitFilterValue(c, f.field);
      value = fmt(num, unit);
    } else {
      const parts = [statusText(c.status), fmt(c.ibA, 'A'), fmt(c.vdTotalPct ?? c.vdPct, '%')].filter(
        (x): x is string => Boolean(x),
      );
      value = parts.join(' · ');
    }
    return { label, ...(value ? { value } : {}), go: { panel: c.panel, circuit: c.id } };
  });

  const title = panelId
    ? `Circuits on ${panelId} (${matched.length})`
    : `Circuits (${matched.length})`;
  return makeAnswer(title, rows, ctx);
}

function answerRunChecks(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  const status = q.failing ? 'bad' : 'warn';
  const res = runChecksOf(p, run, status, Number.MAX_SAFE_INTEGER);

  if (q.failing && res.fail === 0) {
    return makeAnswer(
      'No failing checks',
      [{ label: 'To check', value: String(res.check) }],
      ctx,
    );
  }

  const rows: AnswerRow[] = [];

  for (const c of res.circuits) {
    rows.push({
      label: `${c.panel} · ${c.circuit} — ${c.issues.join('; ')}`,
      value: statusText(c.status),
      go: { panel: c.panel, circuit: c.circuit },
    });
  }

  for (const item of res.items) {
    if (item.panel || item.circuit) {
      rows.push({
        label: item.text,
        value: statusText(item.status),
        go: {
          ...(item.panel ? { panel: item.panel } : {}),
          ...(item.circuit ? { circuit: item.circuit } : {}),
        },
      });
    }
  }

  if (rows.length === 0) {
    for (const item of res.items) {
      rows.push({
        label: item.text,
        value: statusText(item.status),
      });
    }
  }

  const title = q.failing
    ? res.fail === 0
      ? 'No failing checks'
      : `${res.fail} failing check${res.fail === 1 ? '' : 's'}`
    : `${res.fail} failing, ${res.check} to check`;
  return makeAnswer(title, rows, ctx);
}

function answerProjectSummary(p: Project, run: CalcRun, ctx?: AnswerContext): Answer {
  const s = projectSummaryOf(p, run);
  const demandParts = [fmt(s.demandKw, 'kW'), fmt(s.demandKva, 'kVA')].filter((x): x is string => Boolean(x));
  const rows: AnswerRow[] = [
    { label: 'Connected load', value: fmt(s.connectedKw, 'kW') },
    { label: 'Maximum demand', value: demandParts.join(' / ') || undefined },
    { label: 'Demand current', value: fmt(s.demandCurrentA, 'A') },
    { label: 'Panels', value: String(s.panels) },
    { label: 'Circuits', value: String(s.circuits) },
    { label: 'Checks', value: `${s.todo.fail} fail, ${s.todo.check} check` },
  ];
  return makeAnswer(s.name || 'Project summary', rows, ctx);
}

/** Connected load (kW) or power factor of one board, from the same figures the board summary shows. */
function answerLoadMeasure(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  const pf = q.measure === 'powerFactor';
  const show = (connectedKw: number | undefined, factor: number | undefined): string | undefined =>
    pf ? (factor === undefined ? undefined : String(r(factor, 2))) : fmt(connectedKw, 'kW');
  const name = pf ? 'Power factor' : 'Connected load';
  if (q.panel === undefined && q.level === undefined && q.boardType === undefined) {
    const s = projectSummaryOf(p, run);
    return makeAnswer(s.name || 'Project summary', [{ label: name, value: show(s.connectedKw, s.powerFactor) }], ctx);
  }
  if (q.panel !== undefined) {
    const board = findBoard(p, q.panel);
    if (!board) return makeAnswer(`No panel ${q.panel}.`, [], ctx);
    const s = boardSummary(p, board);
    return makeAnswer(board.name ? `${board.id} — ${board.name}` : board.id, [{ label: name, value: show(s.connectedKw, s.powerFactor) }], ctx);
  }
  let boards = p.boards;
  if (q.level) boards = boards.filter((b) => boardMatchesLevel(p, b, q.level!));
  if (q.boardType) boards = boards.filter((b) => boardMatchesType(b.kind, q.boardType!));
  const rows = boards
    .map((b) => ({ b, s: boardSummary(p, b) }))
    .sort((x, y) => (pf ? x.s.powerFactor - y.s.powerFactor : y.s.connectedKw - x.s.connectedKw))
    .map(({ b, s }) => ({ label: b.name ? `${b.id} — ${b.name}` : b.id, value: show(s.connectedKw, s.powerFactor), go: { panel: b.id } }));
  return makeAnswer(pf ? 'Power factor, lowest first' : 'Connected load, highest first', rows, ctx);
}

function answerLoadDemand(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  if (q.measure) return answerLoadMeasure(p, run, q, ctx);
  const scoped = q.panel !== undefined || q.level !== undefined || q.boardType !== undefined;
  if (!scoped) {
    if (q.diversity) {
      const rows = p.boards
        .filter((b) => b.mdDemandFactor !== undefined)
        .map((b) => ({ label: b.name ? `${b.id} — ${b.name}` : b.id, value: String(b.mdDemandFactor), go: { panel: b.id } }));
      return makeAnswer('Demand factors set on boards', rows, ctx);
    }
    return answerProjectSummary(p, run, ctx);
  }
  if (q.panel !== undefined) {
    const board = findBoard(p, q.panel);
    if (!board) return makeAnswer(`No panel ${q.panel}.`, [], ctx);
    const d = getPanelOf(p, run, board.id);
    const df = board.mdDemandFactor === undefined ? 'not set' : String(board.mdDemandFactor);
    const rows: AnswerRow[] = q.diversity
      ? [
          { label: 'Board demand factor', value: df },
          ...p.feeders
            .filter((f) => f.boardId === board.id && f.demandFactor !== 1)
            .map((f) => ({ label: f.name ? `${f.id} — ${f.name}` : f.id, value: String(f.demandFactor) })),
        ]
      : [
          { label: 'Maximum demand', value: [fmt(d.demandKw, 'kW'), fmt(d.demandKva, 'kVA')].filter(Boolean).join(' / ') || undefined },
          { label: 'Demand current', value: fmt(d.currentA, 'A') },
          { label: 'Board demand factor', value: df },
        ];
    return makeAnswer(d.name ? `${d.id} — ${d.name}` : d.id, rows, ctx);
  }
  const boardById = new Map<string, Board>(p.boards.map((b) => [b.id, b]));
  let panels = listPanelsOf(p);
  const level = q.level;
  const type = q.boardType;
  if (level) panels = panels.filter((row) => { const b = boardById.get(row.id); return b ? boardMatchesLevel(p, b, level) : false; });
  if (type) panels = panels.filter((row) => boardMatchesType(row.kind, type));
  panels = [...panels].sort((a, b) => (b.demandKva ?? b.demandKw ?? 0) - (a.demandKva ?? a.demandKw ?? 0));
  const rows: AnswerRow[] = panels.map((row) => {
    const b = boardById.get(row.id);
    const value = q.diversity
      ? b?.mdDemandFactor === undefined ? 'not set' : String(b.mdDemandFactor)
      : [fmt(row.demandKw, 'kW'), fmt(row.demandKva, 'kVA')].filter(Boolean).join(' / ') || undefined;
    return { label: row.name ? `${row.id} — ${row.name}` : row.id, value, go: { panel: row.id } };
  });
  return makeAnswer(q.diversity ? 'Demand factors' : 'Maximum demand, highest first', rows, ctx);
}

export function answerQuestion(p: Project, run: CalcRun, q: Question, ctx?: AnswerContext): Answer {
  switch (q.tool) {
    case 'list_panels':
      return answerListPanels(p, q, ctx);
    case 'get_panel':
      return answerGetPanel(p, run, q, ctx);
    case 'circuit_results':
      return answerCircuitResults(p, run, q, ctx);
    case 'run_checks':
      return answerRunChecks(p, run, q, ctx);
    case 'project_summary':
      return answerProjectSummary(p, run, ctx);
    case 'load_demand':
      return answerLoadDemand(p, run, q, ctx);
    case 'list_changes':
      return makeAnswer(
        'Changes are listed under Reports → Changes.',
        [{ label: 'Open Reports → Changes', go: { view: 'documents' } }],
        ctx,
      );
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasExactWord(text: string, term: string): boolean {
  if (!text || !term) return false;
  const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(term)}(?![a-z0-9])`, 'i');
  return re.test(text);
}

function itemMatchesTag(item: GoItem, tag: string): number {
  const label = item.label;
  const hint = item.hint ?? '';
  if (hasExactWord(label, tag)) return 0;
  if (hasExactWord(hint, tag)) return 1;
  // Also match unpadded tag (e.g. MDB-01 -> MDB-1)
  const unpadded = tag.replace(/-0+(\d)/, '-$1');
  if (unpadded !== tag) {
    if (hasExactWord(label, unpadded)) return 2;
    if (hasExactWord(hint, unpadded)) return 3;
  }
  return -1;
}

function viewPhrasesFor(view: GotoView): string[] {
  const phrases: string[] = [view];
  for (const [phrase, v] of VIEW_TERMS) {
    if (v === view && !phrases.includes(phrase)) phrases.push(phrase);
  }
  return phrases;
}

function itemMatchesView(item: GoItem, view: GotoView): number {
  const phrases = viewPhrasesFor(view);
  for (const phrase of phrases) {
    if (hasExactWord(item.label, phrase)) return 0;
  }
  for (const phrase of phrases) {
    if (hasExactWord(item.group, phrase)) return 1;
  }
  return -1;
}

function matchesAllWords(item: GoItem, words: string[]): { ok: boolean; score: number } {
  if (!words.length) return { ok: true, score: 0 };
  const label = item.label.toLowerCase();
  const all = `${label} ${(item.hint ?? '').toLowerCase()} ${item.group.toLowerCase()}`;
  if (!words.every((w) => all.includes(w))) return { ok: false, score: 99 };
  const score =
    (label.startsWith(words[0]) ? 0 : label.includes(words[0]) ? 1 : 2) +
    (words.every((w) => label.includes(w)) ? 0 : 1);
  return { ok: true, score };
}

function pickBest(scored: Array<{ item: GoItem; score: number }>): { pick: GoItem } | { choices: GoItem[] } | null {
  if (!scored.length) return null;
  let minScore = scored[0].score;
  for (const s of scored) {
    if (s.score < minScore) minScore = s.score;
  }
  const best = scored.filter((s) => s.score === minScore).map((s) => s.item);
  if (best.length === 1) return { pick: best[0] };
  return { choices: best.slice(0, 8) };
}

/** The page a view name means when nothing else is said: "open the load schedule" opens that page, not a list. */
const MAIN_PAGE: Partial<Record<GotoView, string>> = { schedule: 'p:load-schedule', sld: 'p:design' };

export function resolveGoto(
  reading: Extract<Reading, { type: 'goto' }>,
  items: GoItem[],
): { pick: GoItem } | { choices: GoItem[] } | { none: string } {
  const { panel, view, words } = reading;

  if (view && !panel && !words.length) {
    const page = items.find((i) => i.id === MAIN_PAGE[view]);
    if (page) return { pick: page };
  }

  // 1. Both panel and view specified: prefer items matching both
  if (panel && view) {
    const both: Array<{ item: GoItem; score: number }> = [];
    for (const item of items) {
      const t = itemMatchesTag(item, panel);
      const v = itemMatchesView(item, view);
      if (t >= 0 && v >= 0) {
        const w = matchesAllWords(item, words);
        if (w.ok) both.push({ item, score: t * 10 + v * 2 + w.score });
      }
    }
    const res = pickBest(both);
    if (res) return res;
  }

  // 2. Panel specified: prefer items whose label or hint contains that exact tag word
  if (panel) {
    const tagged: Array<{ item: GoItem; score: number }> = [];
    for (const item of items) {
      const t = itemMatchesTag(item, panel);
      if (t >= 0) {
        const w = matchesAllWords(item, words);
        if (w.ok) tagged.push({ item, score: t * 10 + w.score });
      }
    }
    const res = pickBest(tagged);
    if (res) return res;
  }

  // 3. View specified: prefer items whose label or group matches VIEW_TERMS for that view
  if (view) {
    const viewed: Array<{ item: GoItem; score: number }> = [];
    for (const item of items) {
      const v = itemMatchesView(item, view);
      if (v >= 0) {
        const w = matchesAllWords(item, words);
        if (w.ok) viewed.push({ item, score: v * 10 + w.score });
      }
    }
    const res = pickBest(viewed);
    if (res) return res;
  }

  // 4. Fallback: match every word of reading.words (like filterCommands)
  const fallbackWords =
    words.length > 0
      ? words
      : [panel?.toLowerCase(), view?.toLowerCase()].filter((x): x is string => Boolean(x));

  if (fallbackWords.length > 0) {
    const matched: Array<{ item: GoItem; score: number }> = [];
    for (const item of items) {
      const w = matchesAllWords(item, fallbackWords);
      if (w.ok) matched.push({ item, score: w.score });
    }
    const res = pickBest(matched);
    if (res) return res;
  }

  const target = [panel, view, ...words].filter(Boolean).join(' ') || 'that';
  return { none: `Nothing called ${target}. Try Search ⌘K.` };
}
