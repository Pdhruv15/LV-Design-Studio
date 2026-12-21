import type { FeederResult, Status } from '../calc/electrical';
import { cableSizeText, calculatedSourceText, resistanceFactor } from '../calc/electrical';
import { systemVoltageText } from '../calc/boardVoltage';
import { isMotor } from '../calc/motor';
import { motorStartVdLimit } from '../calc/voltageDrop';
import { breakerTypeOf } from '../calc/earthing';
import { REPORT_STATUS_TEXT, STATUS_TEXT } from '../calc/statusText';
import { boardRatedA, boardSummary } from '../calc/summary';
import { settingsOf, type Feeder } from '../types';
import type { CalcData, Cell, Scope, Section } from './studyReport';
import { groupBy } from '../util/sets';
import { fig } from './report';

/** Lean calculation section structuring: compact criteria strip, concise basis,
 * governing / summary tables in the main body, and full per-circuit listings
 * moved to per-study appendices at the end. No formula lives here. */

const S = (s: Status): Cell => ({ v: STATUS_TEXT[s], s });
const worst = (xs: Status[]): Status => (xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok');
const counts = (xs: Status[]) => `${xs.filter((x) => x === 'ok').length} / ${xs.filter((x) => x === 'warn').length} / ${xs.filter((x) => x === 'bad').length}`;

const sourceText = (data: CalcData, scope: Scope) => scope.roots.map((b) => {
  const m = data.project.boards.find((x) => x.id === b.id)!;
  return m.upstreamId ? `${m.id}: fed from ${m.upstreamId}` : m.sourceKva ? `${m.id}: transformer ${m.sourceKva} kVA, ${m.sourceImpedancePct ?? '—'} % Z` : m.supply?.fedBy === 'board' ? `${m.id}: fed from a board outside this project` : m.supply && calculatedSourceText(data.project, m) ? `${m.id}: ${calculatedSourceText(data.project, m)}` : m.supply ? `${m.id}: ${m.supply.fedFrom ?? 'authority'} supply${m.supply.faultKa ? `, ${m.supply.faultKa} kA` : ''}` : `${m.id}: supply not defined`;
}).join('; ');

/** A circuit's cable check: overload protection, ampacity, voltage drop and breaking capacity. */
export const cableStatus = (r: FeederResult): Status => worst([r.protectionStatus, r.ampacityStatus, r.vdStatus, r.icuStatus]);

/** Moves the named tables to the study's appendix. */
const toAppendix = (s: Section, titles: (string | undefined)[]) => s.tables.forEach((t) => { if (titles.some((x) => x && t.title?.startsWith(x))) t.appendix = true; });

/** Adds compact criteria and moves full per-circuit / detail tables to appendices. */
export function structureSection(s: Section, data: CalcData, scope: Scope): Section {
  const p = data.project;
  const byId = new Map(data.results.map((r) => [r.feeder.id, r]));
  const circuits = [...scope.incomers, ...scope.feeders];
  const res = (fs: Feeder[]) => fs.map((f) => byId.get(f.id)).filter((r): r is FeederResult => !!r);
  const byBoard = <T extends { feeder: Feeder }>(rs: T[]) => { const by = groupBy(rs, (r) => r.feeder.boardId); return (id: string) => by.get(id) ?? []; };

  switch (s.key) {
    case 'sc': {
      s.inputs = [['Supply', sourceText(data, scope)]];
      s.criteria = [['Voltage factors', 'c max = 1.05 (20 °C), c min = 0.95 (80 °C)'], ['Breaking capacity', 'Icu ≥ Ik″']];
      toAppendix(s, ['Breaker breaking capacity', 'Fault at the end of each cable', 'Phase-neutral fault', 'Impedance data in per unit', 'Fault at the busbars in per unit']);
      break;
    }
    case 'lf': {
      const rs = res([...circuits, ...scope.finals].filter((f) => !f.generation)), onBoard = byBoard(rs);
      const tempText = p.vdTempC !== undefined
        ? `${p.vdTempC} °C (R20 × ${resistanceFactor(p.vdTempC).toFixed(3)}, IEC 60228)`
        : 'Operating temperature (1.2 × R20, IEC 60228)';
      s.inputs = [['Supply', sourceText(data, scope)], ['System', `${systemVoltageText(p)}, ${p.frequencyHz} Hz`], ['Loads', 'Design loads × demand factors (load schedules and feeders)']];
      s.criteria = [
        ['Voltage drop limit (source to load)', `${p.vdLimitPct} %`],
        ['Conductor temperature', tempText],
        ...(rs.some((r) => isMotor(r.feeder)) ? [['Motor starting voltage drop limit', `${motorStartVdLimit()} % (source to motor)`] as [string, string]] : [])
      ];
      // The worst circuit on each board is always shown; on large projects (> 40 circuits) the full Feeders listing moves to the appendix.
      const large = rs.length > 40;
      s.verification = { title: 'Voltage drop — worst circuit on each board', ...(large ? { summaryOnly: true } : {}), headers: ['Board', 'Circuit', 'Calculated ΔV total (%)', 'Allowable (%)', 'Margin (%)', 'Status'],
        rows: scope.boards.flatMap((b) => {
          const here = onBoard(b.id);
          if (!here.length) return [];
          const w = here.reduce((a, r) => {
            const fa = Number.isFinite(a.vdTotalPct), fr = Number.isFinite(r.vdTotalPct);
            if (fa !== fr) return fr ? a : r;
            return r.vdTotalPct > a.vdTotalPct ? r : a;
          });
          const st: Cell = !Number.isFinite(w.vdTotalPct) ? { v: REPORT_STATUS_TEXT.data, s: 'data' } : S(worst(here.map((r) => r.vdStatus)));
          return [[b.id, w.feeder.id, fig.pct(w.vdTotalPct), p.vdLimitPct, fig.pct(p.vdLimitPct - w.vdTotalPct), st]];
        }) };
      if (large) toAppendix(s, ['Feeders']);
      break;
    }
    case 'cable': {
      const rs = res([...circuits, ...scope.finals]);
      const buried = rs.some((r) => r.rating.method === 'D1' || r.rating.method === 'D2');
      s.criteria = [
        ['Ambient', `${p.ambientC} °C`],
        ...(buried ? [['Ground (buried cables)', `${p.groundTempC ?? 20} °C, soil ${p.soilResistivityKmW ?? 2.5} K·m/W`] as [string, string]] : []),
        ['Criteria', `Ib ≤ In ≤ Iz (IEC 60364-4-43), ΔV ≤ ${p.vdLimitPct} %, Icu ≥ Ik″`]
      ];
      break;
    }
    case 'earth': {
      s.criteria = [
        ['Earthing', 'TN-S, c min = 0.95'],
        ['Disconnection', `0.4 s final / 5 s dist. (IEC 60364-4-41)${p.strictFinalDisconnection ? '; 0.4 s all finals ≤ 63 A' : ''}${p.sensitivityMargin && p.sensitivityMargin > 1 ? `; If ≥ ${p.sensitivityMargin} × Ia` : ''}`],
        ...(s.criteria ?? [])
      ];
      break;
    }
    case 'disc':
      s.criteria = [['Overload', 'In up ÷ In down ≥ 1.6'], ['Short-circuit', 'Fault < upstream magnetic threshold (confirm with manufacturer tables)']];
      break;
    case 'sizing': {
      const set = settingsOf(p);
      s.criteria = [['Future growth', `${set.futureGrowthPct} %`], ['Transformer loading', `≤ ${set.transformerMaxLoadingPct} %`], ['Generator loading', `≤ ${set.generatorMaxLoadingPct} %`]];
      const genLoads = s.tables.find((t) => t.title?.startsWith('Standby generator — loads'));
      if (genLoads && genLoads.rows.length > 5) genLoads.appendix = true;
      break;
    }
    case 'schedules':
      s.tables.forEach((t) => { t.appendix = true; });
      break;
  }
  return s;
}

/** Load assessment: connected load → demand → maximum demand, per board. */
export function loadSection(data: CalcData, scope: Scope, title: string): Section {
  const p = data.project, set = settingsOf(p);
  const sums = scope.boards.map((b) => boardSummary(p, b));
  const roots = sums.filter((s) => scope.roots.includes(s.board));
  const conn = roots.reduce((a, s) => a + s.connectedKw, 0), dem = roots.reduce((a, s) => a + s.demandKw, 0);
  return {
    key: 'load', title, statuses: [],
    criteria: [['Future growth', `${set.futureGrowthPct} %`], ['Transformer loading', `≤ ${set.transformerMaxLoadingPct} %`]],
    method: ['Demand = connected load × demand factor per load, summed up the network (kW and kvar separately); maximum demand kVA = √(kW² + kvar²).'],
    summary: [{ label: 'Connected load', value: `${fig.power(conn)} kW` }, { label: 'Maximum demand', value: `${fig.power(dem)} kW` }, { label: 'Demand ÷ connected', value: conn > 0 ? String(fig.ratio(dem / conn)) : '—' }],
    tables: [
      { title: 'Load at each board', headers: ['Board', 'Connected (kW)', 'Demand (kW)', 'Demand ÷ connected', 'Demand (kVA)', 'PF', 'Current (A)'],
        rows: sums.map((s) => [s.board.id, fig.power(s.connectedKw), fig.power(s.demandKw), s.connectedKw > 0 ? fig.ratio(s.demandKw / s.connectedKw) : '—', fig.power(s.demandKva), fig.ratio(s.powerFactor), fig.current(s.currentA)]) }
    ]
  };
}

/** LV distribution: the boards, their bus ratings and loading, and the major feeders between them. */
export function distributionSection(data: CalcData, scope: Scope, title: string): Section {
  const p = data.project;
  const byId = new Map(data.results.map((r) => [r.feeder.id, r]));
  const sums = scope.boards.map((b) => boardSummary(p, b));
  const major = [...scope.incomers, ...scope.feeders].filter((f) => f.feedsBoardId).map((f) => byId.get(f.id)).filter((r): r is FeederResult => !!r);
  const statuses = [...sums.map((s) => s.loadingStatus).filter((x): x is Status => !!x), ...major.map((r) => worst([r.protectionStatus, r.ampacityStatus]))];
  return {
    key: 'dist', title, statuses,
    criteria: [['Board loading', 'Demand ≤ busbar rating'], ['Feeders', 'Ib ≤ In ≤ Iz']],
    method: ['Board demand from the load flow; loading = demand current ÷ board rated current (when entered).'],
    summary: [{ label: 'Boards', value: String(sums.length) }, { label: 'Major feeders', value: String(major.length) }, ...(statuses.length ? [{ label: 'Checks', value: counts(statuses) + ' (pass / check / fail)', status: worst(statuses) }] : [])],
    tables: [
      { title: 'Distribution boards', headers: ['Board', 'Type', 'Fed from', 'Bus rating (A)', 'Demand (A)', 'Loading (%)', 'Ik″ (kA)'],
        rows: sums.map((s) => [s.board.id, s.board.kind ?? (s.board.upstreamId ? 'DB' : 'MDB'), s.board.upstreamId ?? 'Supply', boardRatedA(s.board) ?? 'Not defined', fig.current(s.currentA),
          s.loadingPct === undefined ? '—' : { v: String(fig.loading(s.loadingPct)), s: s.loadingStatus ?? 'ok' }, fig.fault(s.faultKA)]) },
      { title: 'Major feeders', headers: ['From', 'To', 'Breaker', 'Cable', 'Ib (A)', 'Iz (A)', 'Status'],
        rows: major.map((r) => [r.feeder.boardId, r.feeder.feedsBoardId!, `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`, cableSizeText(r.feeder), fig.current(r.breakerIb ?? r.ib), fig.current(r.ampacity), S(worst([r.protectionStatus, r.ampacityStatus]))]) }
    ]
  };
}
