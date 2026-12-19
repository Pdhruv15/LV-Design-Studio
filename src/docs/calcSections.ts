import type { FeederResult, Status } from '../calc/electrical';
import { factorsText } from '../calc/installation';
import { cableSizeText, calculatedSourceText, resistanceFactor } from '../calc/electrical';
import { systemVoltageText } from '../calc/boardVoltage';
import { isMotor } from '../calc/motor';
import { motorStartVdLimit } from '../calc/voltageDrop';
import { breakerTypeOf } from '../calc/earthing';
import { REPORT_STATUS_TEXT, STATUS_TEXT } from '../calc/statusText';
import { boardRatedA, boardSummary } from '../calc/summary';
import { sizeGeneratorByBoards, sizeTransformers, txGenPlanOf } from '../calc/txGen';
import { settingsOf, type Feeder } from '../types';
import type { CalcData, Cell, Scope, Section } from './studyReport';
import { groupBy } from '../util/sets';
import { fig } from '../util/format';

/** The standard layout of every calculation section of the design report:
 *   INPUT → DESIGN CRITERIA → METHOD → RESULT → SELECTION → VERIFICATION → STATUS
 * built only from existing calculation results (no formula lives here). The
 * main report keeps Requirement → Result → Selection → Verification; long
 * per-circuit tables are marked `appendix` and printed at the end. */

const S = (s: Status): Cell => ({ v: STATUS_TEXT[s], s });
const NC: Cell = { v: REPORT_STATUS_TEXT.nc, s: 'nc' };
const worst = (xs: Status[]): Status => (xs.includes('bad') ? 'bad' : xs.includes('warn') ? 'warn' : 'ok');
const counts = (xs: Status[]) => `${xs.filter((x) => x === 'ok').length} / ${xs.filter((x) => x === 'warn').length} / ${xs.filter((x) => x === 'bad').length}`;

const sourceText = (data: CalcData, scope: Scope) => scope.roots.map((b) => {
  const m = data.project.boards.find((x) => x.id === b.id)!;
  return m.upstreamId ? `${m.id}: fed from ${m.upstreamId}` : m.sourceKva ? `${m.id}: transformer ${m.sourceKva} kVA, ${m.sourceImpedancePct ?? '—'} % Z` : m.supply?.fedBy === 'board' ? `${m.id}: fed from a board outside this project` : m.supply && calculatedSourceText(data.project, m) ? `${m.id}: ${calculatedSourceText(data.project, m)}` : m.supply ? `${m.id}: ${m.supply.fedFrom ?? 'authority'} supply${m.supply.faultKa ? `, ${m.supply.faultKa} kA` : ''}` : `${m.id}: supply not defined`;
}).join('; ');

/** A circuit's cable check: overload protection, ampacity, voltage drop and breaking capacity. */
export const cableStatus = (r: FeederResult): Status => worst([r.protectionStatus, r.ampacityStatus, r.vdStatus, r.icuStatus]);

/** Moves the named tables to the appendix. */
const toAppendix = (s: Section, titles: (string | undefined)[]) => s.tables.forEach((t) => { if (titles.some((x) => x && t.title?.startsWith(x))) t.appendix = true; });

/** Adds the standard structure to a section built by studyReport.buildSection. */
export function structureSection(s: Section, data: CalcData, scope: Scope): Section {
  const p = data.project;
  const byId = new Map(data.results.map((r) => [r.feeder.id, r]));
  const circuits = [...scope.incomers, ...scope.feeders];
  const res = (fs: Feeder[]) => fs.map((f) => byId.get(f.id)).filter((r): r is FeederResult => !!r);
  const byBoard = <T extends { feeder: Feeder }>(rs: T[]) => { const by = groupBy(rs, (r) => r.feeder.boardId); return (id: string) => by.get(id) ?? []; };

  switch (s.key) {
    case 'sc': {
      const rs = res([...circuits, ...scope.finals]), onBoard = byBoard(rs);
      s.inputs = [['Supply', sourceText(data, scope)], ['System', `${systemVoltageText(p)}, ${p.frequencyHz} Hz`]];
      s.criteria = [['Voltage factor', 'c max = 1.05 (maximum fault, cable R at 20 °C)'], ['Breaking capacity', 'Breaker Icu ≥ prospective fault at its terminals (Ik″)']];
      // The governing breaker is the one with the smallest Icu ÷ Ik″: its own Icu, fault and margin are shown together.
      s.verification = { title: 'Breaking capacity at each busbar', headers: ['Location', 'Ik″ busbar (kA)', 'Governing circuit', 'Ik″ at breaker (kA)', 'Icu (kA)', 'Margin (kA)', 'Breakers pass / check / fail', 'Status'],
        rows: scope.boards.map((b) => {
          const here = onBoard(b.id), fk = boardSummary(p, b).faultKA;
          if (!here.length) return [b.id, fig.fault(fk), '—', '—', '—', '—', '—', '—'];
          const g = here.reduce((a, r) => (r.feeder.breakerIcuKa / r.breakerFaultKA < a.feeder.breakerIcuKa / a.breakerFaultKA ? r : a)), st = here.map((r) => r.icuStatus);
          return [b.id, fig.fault(fk), g.feeder.id, fig.fault(g.breakerFaultKA), g.feeder.breakerIcuKa, fig.fault(g.feeder.breakerIcuKa - g.breakerFaultKA), counts(st), g.faultAssumed ? NC : S(worst(st))];
        }) };
      toAppendix(s, ['Breaker breaking capacity', 'Fault at the end of each cable']);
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
      s.verification = { title: 'Voltage drop — worst circuit on each board', headers: ['Board', 'Circuit', 'Calculated ΔV total (%)', 'Allowable (%)', 'Margin (%)', 'Status'],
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
      toAppendix(s, ['Feeders']);
      break;
    }
    case 'cable': {
      const rs = res([...circuits, ...scope.finals]), onBoard = byBoard(rs);
      const buried = rs.some((r) => r.rating.method === 'D1' || r.rating.method === 'D2');
      s.inputs = [
        ['Cable', 'Cu / XLPE multicore, rated for each circuit\'s installation method (IEC 60364-5-52)'],
        ['Ambient temperature', `${p.ambientC} °C`],
        ...(buried ? [['Ground (buried cables)', `${p.groundTempC ?? 20} °C, soil ${p.soilResistivityKmW ?? 2.5} K·m/W${p.groundTempC === undefined || p.soilResistivityKmW === undefined ? ' (IEC reference where not set)' : ''}`] as [string, string]] : []),
        ['Grouping', 'From the cable tray route (method E), else the circuit\'s own parallel runs']
      ];
      s.criteria = [['Overload protection', 'Ib ≤ In ≤ Iz (IEC 60364-4-43)'], ['Voltage drop limit', `${p.vdLimitPct} %`], ['Breaking capacity', 'Icu ≥ Ik″ at the breaker']];
      // Major feeders: those supplying a board (the full list is in the appendix).
      s.cards = res(circuits.filter((f) => f.feedsBoardId)).map((r) => ({
        title: `Feeder: ${r.feeder.boardId} → ${r.feeder.feedsBoardId}`,
        rows: [
          ['Design current (Ib)', `${fig.current(r.breakerIb ?? r.ib)} A`], ['Protective device (In)', `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`],
          ['Selected cable', cableSizeText(r.feeder)], ['Installation', `${r.rating.method} · derating ${factorsText(r.rating)}`], ['Derated capacity (Iz)', r.rating.missing ? `DATA REQUIRED — ${r.rating.missing}` : `${fig.current(r.ampacity)} A`],
          ['Ib ≤ In ≤ Iz', S(r.protectionStatus)], ['Voltage drop (total)', `${fig.pct(r.vdTotalPct)} % (limit ${p.vdLimitPct} %)`],
          ['Breaking capacity check', r.faultAssumed ? NC : S(r.icuStatus)], ['Overall status', S(cableStatus(r))]
        ]
      }));
      s.verification = { title: 'Circuits on each board', headers: ['Board', 'Circuits', 'Pass / check / fail', 'Status'],
        rows: scope.boards.flatMap((b) => { const here = onBoard(b.id).map(cableStatus); return here.length ? [[b.id, here.length, counts(here), S(worst(here))]] : []; }) };
      toAppendix(s, ['Cables and breakers']);
      break;
    }
    case 'earth': {
      const want = new Set([...circuits, ...scope.finals].map((f) => f.id));
      const es = data.earthing.filter((e) => want.has(e.feeder.id)), onBoard = byBoard(es);
      s.inputs = [['Earthing arrangement', 'TN-S'], ['Supply loop (Ze)', 'From the source impedance to each board']];
      s.criteria = [['Disconnection time', `IEC 60364-4-41 Table 41.1: 0.4 s final circuits, 5 s distribution circuits${p.strictFinalDisconnection ? '; project rule: 0.4 s for every final circuit ≤ 63 A' : ''}`],
        ['Fault current', `Minimum, c = 0.95${p.sensitivityMargin && p.sensitivityMargin > 1 ? `; instantaneous trip when If ≥ ${p.sensitivityMargin} × Ia` : ''}`], ...(s.criteria ?? [])];
      s.verification = { title: 'Earth fault loop on each board', headers: ['Board', 'Circuits', 'Highest Zs ÷ max Zs', 'Pass / check / fail', 'Status'],
        rows: scope.boards.flatMap((b) => {
          const here = onBoard(b.id);
          if (!here.length) return [];
          const st = here.map((e) => e.status);
          return [[b.id, here.length, `${fig.loading(Math.max(...here.map((e) => e.zsOhm / e.maxZsOhm)) * 100)} %`, counts(st), S(worst(st))]];
        }) };
      toAppendix(s, ['Earth fault loop']);
      break;
    }
    case 'disc':
      s.criteria = [['Overload selectivity', 'In upstream ÷ In downstream ≥ 1.6'], ['Short-circuit selectivity', 'Fault at the downstream breaker below the upstream magnetic threshold']];
      break;
    case 'sizing': {
      const set = settingsOf(p), plan = txGenPlanOf(p);
      const tx = sizeTransformers(p, plan).filter((r) => scope.ids.has(r.board.id));
      const gen = sizeGeneratorByBoards(p, plan);
      s.criteria = [['Future growth', `${set.futureGrowthPct} %`], ['Transformer design loading', `≤ ${set.transformerMaxLoadingPct} %`], ['Generator design loading', `≤ ${set.generatorMaxLoadingPct} %`]];
      const rows: Cell[][] = tx.map((r) => [`Transformer ${r.board.id}`, fig.power(r.demandKva), fig.power(r.designKva), r.recommendedKva ? `${r.recommendedKva} kVA` : '—',
        r.installedKva ?? '—', r.loadingPct !== undefined ? `${fig.loading(r.loadingPct)} %` : '—', r.installedKva ? fig.power(r.installedKva - r.demandKva) : '—',
        r.adequate === false || !r.recommendedKva ? S('bad') : r.installedKva ? S('ok') : NC]);
      if (gen.demandKw > 0 || gen.recommendedKva) rows.push(['Standby generator', fig.power(gen.demandKva), fig.power(Math.max(gen.runningDesignKva, gen.startDesignKva)), gen.recommendedKva ? `${gen.recommendedKva} kVA` : '—',
        gen.installedKva ?? '—', gen.installedKva ? `${fig.loading((gen.demandKva / gen.installedKva) * 100)} %` : '—', gen.installedKva ? fig.power(gen.installedKva - gen.demandKva) : '—',
        gen.installedOk === false || !gen.recommendedKva ? S('bad') : gen.installedKva ? S('ok') : NC]);
      s.verification = { title: 'Capacity verification', headers: ['Equipment', 'Calculated demand (kVA)', 'Required capacity (kVA)', 'Selected', 'Installed (kVA)', 'Loading', 'Spare (kVA)', 'Status'], rows };
      toAppendix(s, ['Standby generator — loads']);
      break;
    }
    case 'schedules':
      s.tables.forEach((t) => { t.appendix = 'cable'; });
      break;
  }
  return s;
}

/** Load assessment: connected load → demand → maximum demand → design capacity, per board, from the load flow results. */
export function loadSection(data: CalcData, scope: Scope, title: string): Section {
  const p = data.project, set = settingsOf(p);
  const sums = scope.boards.map((b) => boardSummary(p, b));
  const tx = sizeTransformers(p, txGenPlanOf(p)).filter((r) => scope.ids.has(r.board.id));
  const roots = sums.filter((s) => scope.roots.includes(s.board));
  const conn = roots.reduce((a, s) => a + s.connectedKw, 0), dem = roots.reduce((a, s) => a + s.demandKw, 0);
  return {
    key: 'load', title, statuses: [],
    inputs: [['Loads', 'Connected loads on the feeders and DB load schedules'], ['Demand factors', 'Per load / circuit as entered']],
    criteria: [['Future growth allowance', `${set.futureGrowthPct} %${p.studySettings?.futureGrowthPct === undefined ? ' (app default)' : ''}`], ['Transformer design loading', `${set.transformerMaxLoadingPct} %`]],
    method: ['Demand = connected load × demand factor for each load, summed up the network (kW and kvar separately); maximum demand kVA = √(kW² + kvar²).',
      'Required capacity = maximum demand × (1 + growth) ÷ design loading, from the transformer sizing (no further diversity applied).'],
    summary: [{ label: 'Connected load', value: `${fig.power(conn)} kW` }, { label: 'Maximum demand', value: `${fig.power(dem)} kW` }, { label: 'Demand ÷ connected', value: conn > 0 ? String(fig.ratio(dem / conn)) : '—' }],
    tables: [
      { title: 'Load at each board', headers: ['Board', 'Connected (kW)', 'Demand (kW)', 'Demand ÷ connected', 'Demand (kVA)', 'PF', 'Current (A)'],
        rows: sums.map((s) => [s.board.id, fig.power(s.connectedKw), fig.power(s.demandKw), s.connectedKw > 0 ? fig.ratio(s.demandKw / s.connectedKw) : '—', fig.power(s.demandKva), fig.ratio(s.powerFactor), fig.current(s.currentA)]) },
      ...(tx.length ? [{ title: 'Design load of each main board', headers: ['Main board', 'Maximum demand (kVA)', 'Future growth', 'Required capacity (kVA)'],
        rows: tx.map((r) => [r.board.id, fig.power(r.demandKva), `${set.futureGrowthPct} %`, fig.power(r.designKva)]) }] : [])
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
    inputs: [['Supply', sourceText(data, scope)]],
    criteria: [['Board loading', 'Demand current ≤ busbar / main device rating'], ['Feeders', 'Ib ≤ In ≤ Iz']],
    method: ['Board demand from the load flow; loading = demand current ÷ the board\'s rated current (when entered).'],
    summary: [{ label: 'Boards', value: String(sums.length) }, { label: 'Major feeders', value: String(major.length) }, ...(statuses.length ? [{ label: 'Checks', value: counts(statuses) + ' (pass / check / fail)', status: worst(statuses) }] : [])],
    tables: [
      { title: 'Distribution boards', headers: ['Board', 'Type', 'Fed from', 'Bus rating (A)', 'Demand (A)', 'Loading', 'Ik″ (kA)'],
        rows: sums.map((s) => [s.board.id, s.board.kind ?? (s.board.upstreamId ? 'DB' : 'MDB'), s.board.upstreamId ?? 'Supply', boardRatedA(s.board) ?? 'Not defined', fig.current(s.currentA),
          s.loadingPct === undefined ? '—' : { v: `${fig.loading(s.loadingPct)} %`, s: s.loadingStatus ?? 'ok' }, fig.fault(s.faultKA)]) },
      { title: 'Major feeders', headers: ['From', 'To', 'Breaker', 'Cable', 'Ib (A)', 'Iz (A)', 'Status'],
        rows: major.map((r) => [r.feeder.boardId, r.feeder.feedsBoardId!, `${r.feeder.breakerRatingA} A ${breakerTypeOf(r.feeder)}`, cableSizeText(r.feeder), fig.current(r.breakerIb ?? r.ib), fig.current(r.ampacity), S(worst([r.protectionStatus, r.ampacityStatus]))]) }
    ]
  };
}
