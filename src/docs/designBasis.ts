import { calculatedSourceText, type Status } from '../calc/electrical';
import { generatorLead } from '../model/generatorSets';
import { systemSummary } from '../calc/summary';
import { boardVoltageV } from '../calc/boardVoltage';
import { sizeGeneratorByBoards, sizeTransformers, txGenPlanOf } from '../calc/txGen';
import { summarize } from '../calc/loadGroups';
import { assess, COOL_SYSTEMS, DHW_SYSTEMS, isCooled, LA_LOCATIONS, rowArea, rowPct, type LoadAssessment } from '../calc/loadAssessment';
import { OPTIONAL_SCOPE, SCOPE_ITEMS } from '../model/brief';
import { referenceSourceOf, type RefKey } from '../model/designReference';
import { STUDY_DEFAULTS, settingsOf, type Project, type StudyReportKind } from '../types';
import { fmtDate } from '../util/format';
import { esc, fig } from './report';
import { NOT_DEFINED } from './reportFrame';
import { mvNetworkText } from '../calc/hvSupply';

/** Executive summary and design basis of the design report (sections 1–5):
 * report data built only from the project and the existing calculation
 * outputs (systemSummary, transformer / generator sizing, the study
 * sections' statuses). Nothing is calculated here that the calculation pages
 * don't already calculate, and nothing missing is filled in — an undefined
 * value is `undefined` and prints as "Not defined". */

// ---- Report data -------------------------------------------------------------

export interface Finding { status: Status | 'info'; text: string }
/** 'nc' = nothing installed to check against (NOT CHECKED). */
type CheckStatus = Status | 'nc';

export interface ExecutiveSummary {
  connectedKw: number;
  demandKw: number;
  demandKva: number;
  /** Maximum demand ÷ connected load (undefined with no connected load). */
  demandRatio?: number;
  powerFactor: number;
  currentA: number;
  transformers: { board: string; requiredKva: number; recommended?: string; installedKva?: number; loadingPct?: number; status: CheckStatus }[];
  generator?: { demandKva: number; requiredKva: number; governing: string; recommended?: string; installedKva?: number; status: CheckStatus };
  arrangement: string[];
  findings: Finding[];
}

export interface CriteriaRow { parameter: string; value?: string; source: string; flag?: string }

export interface DesignBasis {
  summary: ExecutiveSummary;
  scope: { included: string[]; excluded: string[]; boundaries: string[]; defined: boolean };
  system: { supply: string[]; transformers: string[]; distribution: string[]; emergency: string[]; ups: string[]; other: string[] };
  standards: { project: string[]; authority?: string; reference?: string; methods: { standard: string; used: string }[] };
  criteria: CriteriaRow[];
  /** Design → Load assessment, when added to the report. */
  loadAssessment?: LoadAssessmentBasis;
}

export interface LoadAssessmentBasis {
  typeLabel: string;
  gfaM2: number;
  floors: number;
  parkingM2: number;
  vaBand: [number, number];
  essentialPct: number;
  rows: { label: string; pct: number; areaM2: number; ltg: number; pwr: number; clg: number; dwelling: boolean }[];
  pctTotal: number;
  areaM2: number;
  /** Outdoor spaces: outside the GFA, not in the total. */
  outdoorM2: number;
  /** The rows' Cooling W/m² are the A/C's electrical load, not a cooling load. */
  acElectrical: boolean;
  services: { service: string; selection: string; kw: number }[];
  notSelected: string[];
  categories: { label: string; connectedKw: number; diversity?: number; demandKw?: number; generatorPct?: number }[];
  /** On group sheets: the groups (the area schedule and services above are then empty). */
  groups?: { letter: string; name: string; units: number; connectedKw: number; diversifiedKva: number; essentialKva: number }[];
  connectedKw: number;
  sumDemandKw: number;
  coincidence: number;
  sparePct: number;
  mdKw: number;
  pf: number;
  mdKva: number;
  vaPerM2: number;
  inBand: boolean;
  tx?: { count: number; kva: number; duty: number; redundancy: 'N' | 'N+1'; maxLoadingPct: number; maxTxKva: number; voltage: number; incomerA: number };
  generatorKw: number;
  generatorKvaRequired: number;
  genMargin: number;
  generator?: { count: number; kva: number };
}

const n = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Up to one decimal, no trailing zero (densities and factors as entered). */
const n1 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** Standards the app's calculation methods follow, per study (shown as the calculation basis, not as project requirements). */
const METHOD_STANDARDS: { standard: string; studies: StudyReportKind[]; used: string }[] = [
  { standard: 'IEC 60909-0', studies: ['sc'], used: 'Short-circuit currents (simplified: c factor; MV network from the grid fault level, else infinite)' },
  { standard: 'IEC 60364-5-52', studies: ['lf', 'cable'], used: 'Cable current-carrying capacity, derating and voltage drop' },
  { standard: 'IEC 60364-4-43', studies: ['cable'], used: 'Overload protection: Ib ≤ In ≤ Iz' },
  { standard: 'IEC 60364-4-41', studies: ['earth'], used: 'Automatic disconnection: earth fault loop impedance and disconnection times' },
  { standard: 'IEC 60364-5-54', studies: ['earth'], used: 'Protective conductor size (Table 54.2 / adiabatic)' },
  { standard: 'IEC 60898-1 / IEC 60947-2', studies: ['sc', 'cable', 'earth', 'disc'], used: 'Circuit-breaker characteristics and breaking capacity' },
  { standard: 'IEC 60831', studies: ['pfc'], used: 'Capacitor bank rating and switching device' },
  { standard: 'IEC 61439-6', studies: ['busbar'], used: 'Busbar trunking ratings' }
];

/** Builds the report data. `studies` are the studies in this report; `statuses` their results (from the sections). */
export function buildDesignBasis(project: Project, studies: { key: StudyReportKind; title: string; statuses: Status[] }[]): DesignBasis {
  const sys = systemSummary(project);
  const plan = txGenPlanOf(project);
  const tx = sizeTransformers(project, plan);
  const gen = sizeGeneratorByBoards(project, plan);
  const mains = project.boards.filter((b) => !b.upstreamId);
  const kinds = (k: string) => project.boards.filter((b) => b.kind === k);

  // Executive summary
  const transformers = tx.map((r) => ({
    board: r.board.id, requiredKva: r.designKva,
    recommended: r.recommendedKva ? `${r.split > 1 ? `${r.split} × ` : r.n1 ? '2 × ' : ''}${r.recommendedKva} kVA${r.n1 ? ' (duty / standby)' : ''}` : undefined,
    installedKva: r.installedKva, loadingPct: r.loadingPct,
    status: (r.adequate === false || !r.recommendedKva ? 'bad' : r.installedKva ? 'ok' : 'nc') as CheckStatus
  }));
  const hasGen = gen.demandKw > 0 || !!gen.recommendedKva || !!gen.installedKva;
  const generator = hasGen ? {
    demandKva: gen.demandKva, requiredKva: Math.max(gen.runningDesignKva, gen.startDesignKva), governing: String(gen.governing),
    recommended: gen.recommendedKva ? `${gen.recommendedKva} kVA / ${fig.plain(gen.recommendedKw!)} kW` : undefined, installedKva: gen.installedKva,
    status: (gen.installedOk === false || !gen.recommendedKva ? 'bad' : gen.installedKva ? 'ok' : 'nc') as CheckStatus
  } : undefined;
  const arrangement = mains.map((m) => {
    const below = (id: string): string[] => project.boards.filter((b) => b.upstreamId === id).flatMap((b) => [b.id, ...below(b.id)]);
    const tree = below(m.id).map((id) => project.boards.find((b) => b.id === id)!);
    const count = (['LV-ACB', 'LV-MDB', 'SMDB', 'ESMDB', 'DB', 'EDB', 'MCC', 'EMCC', 'LV-EMDB', 'EMDB', 'FP', 'UPS'] as const).map((k) => [k, tree.filter((b) => b.kind === k).length] as const).filter(([, c]) => c);
    return `${m.id}${m.kind ? ` (${m.kind})` : ''} feeding ${tree.length ? `${tree.length} board(s)${count.length ? `: ${count.map(([k, c]) => `${c} ${k}`).join(', ')}` : ''}` : 'final circuits only'}`;
  });
  const findings: Finding[] = [];
  for (const s of studies) {
    const bad = s.statuses.filter((x) => x === 'bad').length, warn = s.statuses.filter((x) => x === 'warn').length;
    if (bad) findings.push({ status: 'bad', text: `${s.title}: ${bad} check(s) fail.` });
    else if (warn) findings.push({ status: 'warn', text: `${s.title}: ${warn} check(s) need review.` });
    else if (s.statuses.length) findings.push({ status: 'ok', text: `${s.title}: all ${s.statuses.length} checks pass.` });
  }
  for (const t of transformers) if (t.status === 'bad') findings.push({ status: 'bad', text: `Transformer for ${t.board}: ${t.recommended ? `installed ${t.installedKva ?? '—'} kVA is below the ${t.recommended} required` : 'demand is above the largest standard size'}.` });
  if (generator?.status === 'bad') findings.push({ status: 'bad', text: generator.recommended ? `Standby generator: installed ${generator.installedKva} kVA is below the ${generator.recommended} required.` : 'Standby generator: requirement is above the largest standard set.' });
  if (!mains.some((m) => m.sourceKva || m.supply)) findings.push({ status: 'warn', text: 'No incoming supply is defined (no transformer rating or authority supply on a main board).' });

  // Scope
  const brief = project.brief;
  const scope = brief?.scope.length
    ? {
      defined: true,
      included: SCOPE_ITEMS.filter((s) => brief.scope.includes(s.id)).map((s) => `${s.label} — ${s.hint}`),
      excluded: SCOPE_ITEMS.filter((s) => !brief.scope.includes(s.id) && !OPTIONAL_SCOPE.includes(s.id)).map((s) => s.label),
      boundaries: boundaries(project)
    }
    : { defined: false, included: [], excluded: [], boundaries: boundaries(project) };

  // System description
  const supply = mains.map((m) => m.supply && calculatedSourceText(project, m)
    ? `${m.id}: ${calculatedSourceText(project, m)}`
    : m.supply
    ? `${m.id}: supplied by ${m.supply.fedFrom ?? NOT_DEFINED}${m.supply.ratingA ? `, ${m.supply.ratingA} A ${m.supply.device ?? 'incomer'}` : ''}${m.supply.faultKa ? `, ${m.supply.faultKa} kA fault level` : ''}${m.supply.meter ? `, ${m.supply.meter} metering` : ''}`
    : m.sourceKva ? `${m.id}: from a dedicated transformer${m.rmu ? ` fed by RMU ${m.rmu}` : ''}${m.substation ? ` in substation ${m.substation}` : ''}` : `${m.id}: incoming supply ${NOT_DEFINED}`);
  const transformersText = mains.filter((m) => m.sourceKva).map((m) =>
    `${m.txRef ?? m.id}: ${m.sourceKva} kVA, ${m.sourceImpedancePct ?? NOT_DEFINED} % Z, ${m.vectorGroup ?? 'Dyn11 (app default)'}, ${boardVoltageV(project, m.id)} V secondary`);
  const distribution = [
    `${project.voltageV} V, 3-phase + N, ${project.frequencyHz} Hz, TN-S (the earthing arrangement the calculations assume).`,
    ...arrangement,
    ...(project.ties ?? []).map((t) => `Bus coupler ${t.id}: ${t.a} ↔ ${t.b}, ${t.ratingA} A, ${t.closed ? 'normally closed — transformers in parallel' : 'normally open'}.`),
    ...(project.standbyTxs ?? []).map((s) => `Standby transformer ${s.id}: ${s.sourceKva} kVA for ${s.boards.join(', ')}, ${s.boards.length} × ${s.ratingA} A breaker${s.boards.length > 1 ? 's' : ''}, normally open, interlocked with the section incomers.`)
  ];
  const emergency = [
    ...project.boards.filter((b) => b.standby).map((b) => `${b.id}: standby generator ${b.standby!.kva} kVA ${generatorLead(project, b) === b ? '' : `, the set of ${b.standby!.sharedWith},`} through ${b.standby!.changeover ?? 'ATS'}; everything on and below ${b.id} is essential load.`),
    ...kinds('EMDB').filter((b) => !b.standby).map((b) => `${b.id}: emergency board${b.upstreamId ? ` fed from ${b.upstreamId}` : ''}.`)
  ];
  const ups = [
    ...(project.upsSystems ?? []).map((u) => `${u.name}${u.boardId ? ` (board ${u.boardId})` : ''}: ${u.autonomyMin} min autonomy, ${u.dcVoltage} V DC.`),
    ...kinds('UPS').filter((b) => !(project.upsSystems ?? []).some((u) => u.boardId === b.id)).map((b) => `${b.id}: UPS output board${b.upsKva ? `, ${b.upsKva} kVA` : ''}.`)
  ];
  const other = project.pv ? ['Solar PV system (see the Solar PV page for the array and inverter).'] : [];

  // Codes and standards
  const keys = new Set(studies.map((s) => s.key));
  const standards = {
    project: (project.standards ?? []).map((s) => s.trim()).filter(Boolean),
    authority: brief?.authority?.trim() || undefined,
    reference: project.designReference ? `${project.designReference.name} (version ${project.designReference.version}, applied ${fmtDate(project.designReference.appliedAt)})` : undefined,
    methods: METHOD_STANDARDS.filter((m) => m.studies.some((k) => keys.has(k))).map(({ standard, used }) => ({ standard, used }))
  };

  // Design criteria
  const set = settingsOf(project), own = project.studySettings ?? {};
  const src = (k: RefKey, fallback: string) => referenceSourceOf(project, k) ?? fallback;
  const fromSettings = (k: keyof typeof STUDY_DEFAULTS, value: string, parameter: string): CriteriaRow =>
    own[k] === undefined ? { parameter, value, source: 'App default', flag: 'Not set for the project — app default used' } : { parameter, value, source: src(k, 'Study settings') };
  const criteria: CriteriaRow[] = [
    { parameter: 'System voltage (line-line)', value: `${project.voltageV} V`, source: src('voltageV', 'Project settings') },
    { parameter: 'Frequency', value: `${project.frequencyHz} Hz`, source: src('frequencyHz', 'Project settings') },
    { parameter: 'Earthing arrangement', value: 'TN-S', source: 'Calculation basis (fixed)' },
    { parameter: 'Design ambient temperature', value: `${project.ambientC} °C`, source: src('ambientC', 'Project settings') },
    { parameter: 'Voltage drop limit (source to load)', value: `${project.vdLimitPct} %`, source: src('vdLimitPct', 'Project settings') },
    project.vdTempC === undefined
      ? { parameter: 'Conductor temperature for voltage drop', value: '1.2 × R20', source: 'Calculation basis', flag: 'Not set for the project' }
      : { parameter: 'Conductor temperature for voltage drop', value: `${project.vdTempC} °C`, source: 'Project settings' },
    { parameter: 'Final circuit disconnection', value: project.strictFinalDisconnection ? '0.4 s for every final circuit ≤ 63 A (project rule)' : 'IEC 60364-4-41 Table 41.1', source: 'Project settings' },
    fromSettings('pfTarget', String(set.pfTarget), 'Power factor target'),
    fromSettings('futureGrowthPct', `${set.futureGrowthPct} %`, 'Future growth allowance (transformer)'),
    fromSettings('transformerMaxLoadingPct', `${set.transformerMaxLoadingPct} %`, 'Transformer maximum design loading'),
    fromSettings('generatorMaxLoadingPct', `${set.generatorMaxLoadingPct} %`, 'Generator maximum design loading'),
    project.info?.mdDemandFactor === undefined
      ? { parameter: 'Maximum demand factor (authority forms)', source: 'Project information', flag: NOT_DEFINED }
      : { parameter: 'Maximum demand factor (authority forms)', value: String(project.info.mdDemandFactor), source: src('mdDemandFactor', 'Project information') },
    sys.connectedKw > 0
      ? { parameter: 'Overall demand ÷ connected load', value: `${fig.ratio(sys.demandKw / sys.connectedKw)} (${fig.power(sys.demandKw)} ÷ ${fig.power(sys.connectedKw)} kW)`, source: 'Load assessment (calculated)' }
      : { parameter: 'Overall demand ÷ connected load', source: 'Load assessment (calculated)', flag: 'No connected load' }
  ];

  return {
    loadAssessment: project.loadAssessment?.inReport ? loadAssessmentBasis(project.loadAssessment) : undefined,
    summary: {
      connectedKw: sys.connectedKw, demandKw: sys.demandKw, demandKva: sys.demandKva, demandRatio: sys.connectedKw > 0 ? sys.demandKw / sys.connectedKw : undefined,
      powerFactor: sys.powerFactor, currentA: sys.currentA, transformers, generator, arrangement, findings
    },
    scope, system: { supply, transformers: transformersText, distribution, emergency, ups, other }, standards, criteria
  };
}

/** The load assessment as report data: its inputs and the existing calculation (assess), nothing new. */
export function loadAssessmentBasis(a: LoadAssessment): LoadAssessmentBasis {
  const r = assess(a), s = a.services, f = a.factors, sup = a.supply;
  const grouped = !!a.groups?.length;
  // On group sheets every item has its own power factor: the one printed is the overall kW ÷ kVA.
  const pf = grouped && r.mdKva > 0 ? r.mdKw / r.mdKva : sup.pf > 0 && sup.pf <= 1 ? sup.pf : 0.9;
  const services: LoadAssessmentBasis['services'] = [];
  const notSelected: string[] = [];
  const add = (on: boolean, service: string, selection: string, kw: number) => (on ? services.push({ service, selection, kw }) : notSelected.push(service));
  if (!grouped) {
    add(s.cool !== 'none', 'Cooling', `${COOL_SYSTEMS.find((c) => c.value === s.cool)?.label ?? s.cool}, ${a.acBasis === 'electrical' ? 'A/C densities are the electrical load' : `${n(f.cool[s.cool] ?? 0, 2)} kW electrical per kW thermal`}`, r.services.cool);
    add(s.dhw !== 'none', 'Domestic hot water', `${DHW_SYSTEMS.find((c) => c.value === s.dhw)?.label ?? s.dhw}, ${n1(f.dhw[s.dhw] ?? 0)} W/m² of ${s.dhw === 'local' ? 'GFA' : 'dwelling areas'}`, r.services.dhw);
    add(s.cook === 'elec', 'Cooking', `Electric, ${n1(f.cook)} W/m² of dwelling areas`, r.services.cook);
    add(r.liftCount > 0, 'Lifts', `${r.liftCount} lift${r.liftCount === 1 ? '' : 's'}, ${s.lifts === 'auto' ? 'automatic from floors' : 'set count'}, ${n1(a.floors > 12 ? f.liftKwHigh : f.liftKw)} kW each`, r.services.lifts);
    add(s.evPct > 0 && r.services.ev > 0, 'EV charging', `${n1(s.evPct)} % of ${n(a.parkingM2 / Math.max(1, f.m2PerBay))} bays, ${n1(f.evKw)} kW per charger`, r.services.ev);
    add((s.itKw || 0) > 0, 'IT / server room', 'UPS-backed', r.services.it);
    add(s.pool, 'Swimming pool plant', 'Included', r.services.pool);
    add(s.kitchen, 'Commercial kitchen', `${n1(f.kitchen)} W/m² of GFA`, r.services.kitchen);
    add(s.laundry, 'Laundry', `${n1(f.laundry)} W/m² of GFA`, r.services.laundry);
    add(s.medical, 'Medical equipment', `${n1(f.medical)} W/m² of GFA`, r.services.medical);
    add(s.facade, 'Façade / feature lighting', `${n1(f.facadeKwPerFloor)} kW per floor`, r.services.facade);
    add(s.fire, 'Fire and life safety', `Fire pump, jockey pump${a.floors > 4 ? ', stair pressurisation' : ''} (generator only)`, r.services.fire);
  }
  if (!grouped) for (const c of a.custom) if (c.qty * c.kw > 0) services.push({ service: `${c.label || 'Custom load'} (custom)`, selection: `${n(c.qty)} × ${n1(c.kw)} kW, diversity ${n(c.diversity, 2)}, ${c.onGenerator ? 'on' : 'not on'} the generator`, kw: c.qty * c.kw });
  return {
    typeLabel: a.typeLabel, gfaM2: a.gfaM2, floors: a.floors, parkingM2: a.parkingM2, vaBand: a.vaBand, essentialPct: a.essentialPct,
    rows: grouped ? [] : a.rows.map((x) => ({ label: isCooled(x) ? x.label : `${x.label} (${LA_LOCATIONS.find((l) => l.value === x.location)!.label.toLowerCase()})`, pct: rowPct(a, x), areaM2: rowArea(a, x), ltg: x.ltg, pwr: x.pwr, clg: isCooled(x) ? x.clg : 0, dwelling: !!x.dwelling })),
    pctTotal: r.pctTotal, areaM2: r.areaM2, outdoorM2: r.outdoorM2, acElectrical: a.acBasis === 'electrical', services, notSelected,
    categories: r.categories.map((c) => ({
      label: c.key.startsWith('custom:') && !grouped ? `${c.label} (custom)` : c.label, connectedKw: c.connectedKw,
      diversity: c.diversity || undefined, demandKw: c.diversity ? c.demandKw : undefined, generatorPct: c.generatorShare > 0 ? c.generatorShare * 100 : undefined
    })),
    groups: grouped ? summarize(a.groups!).rows.map((g) => ({ letter: g.letter, name: g.group.name, units: g.units, connectedKw: g.totals.connectedKw, diversifiedKva: g.totals.diversifiedKva, essentialKva: g.totals.essentialKva })) : undefined,
    connectedKw: r.connectedKw, sumDemandKw: r.sumDemandKw, coincidence: sup.coincidence || 1, sparePct: sup.sparePct || 0, mdKw: r.mdKw, pf, mdKva: r.mdKva,
    vaPerM2: r.vaPerM2, inBand: r.inBand,
    tx: r.tx ? { ...r.tx, redundancy: sup.redundancy, maxLoadingPct: sup.maxLoadingPct, maxTxKva: sup.maxTxKva, voltage: sup.voltage || 400, incomerA: r.incomerA ?? 0 } : undefined,
    generatorKw: r.generatorKw, generatorKvaRequired: r.generatorKvaRequired, genMargin: sup.genMargin || 1,
    generator: r.generatorKva ? { count: r.generatorCount, kva: r.generatorKva } : undefined
  };
}

function boundaries(project: Project): string[] {
  const mains = project.boards.filter((b) => !b.upstreamId);
  return [
    `Starts at: ${mains.map((m) => (m.supply?.fedBy === 'board' ? `the incoming supply of ${m.id}, from a board outside this project` : m.supply ? `the incoming ${m.supply.fedFrom ?? 'authority'} supply of ${m.id}` : m.sourceKva ? `the LV terminals of the transformer feeding ${m.id}` : `${m.id} (supply ${NOT_DEFINED.toLowerCase()})`)).join('; ') || NOT_DEFINED}.`,
    mvNetworkText(project) ? `MV network upstream of the transformers: only its fault level (${mvNetworkText(project)}).` : 'MV network upstream of the transformers is outside the calculations (treated as an infinite source).',
    'Ends at: the final circuits on the DB load schedules and the loads connected to them.'
  ];
}

// ---- HTML -----------------------------------------------------------------------

const list = (xs: string[]) => `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

/** Compact 1-page Design basis section (combining System overview, Codes & standards, and
 * Design criteria, omitting unset fields cleanly), plus optional concept Load assessment. */
export function designBasisSections(b: DesignBasis): { title: string; html: string }[] {
  const sys = b.system;
  const overviewItems: [string, string][] = [
    ...(sys.supply.length ? [['Incoming supply', sys.supply.join('; ')] as [string, string]] : []),
    ...(sys.transformers.length ? [['Transformers', sys.transformers.join('; ')] as [string, string]] : []),
    ...(sys.distribution.length ? [['LV distribution', sys.distribution.join(' ')] as [string, string]] : []),
    ...(sys.emergency.length ? [['Emergency supply', sys.emergency.join('; ')] as [string, string]] : []),
    ...(sys.ups.length ? [['UPS', sys.ups.join('; ')] as [string, string]] : []),
    ...(sys.other.length ? [['Other systems', sys.other.join('; ')] as [string, string]] : [])
  ];
  const scopeHtml = b.scope.defined
    ? `<h3>Scope</h3><p><b>Included:</b> ${esc(b.scope.included.join('; '))}.${b.scope.excluded.length ? ` <b>Excluded:</b> ${esc(b.scope.excluded.join('; '))}.` : ''}</p>`
    : '';
  const st = b.standards;
  const stdMeta: [string, string][] = [
    ...(st.authority ? [['Approving authority', st.authority] as [string, string]] : []),
    ...(st.reference ? [['Design reference', st.reference] as [string, string]] : [])
  ];
  const definedCriteria = b.criteria.filter((c) => c.value);
  const basisHtml = `
  ${overviewItems.length ? `<h3>System overview</h3><table class="meta"><tbody>${overviewItems.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${scopeHtml}
  <h3>Codes and standards</h3>
  ${stdMeta.length ? `<table class="meta"><tbody>${stdMeta.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${st.project.length ? list(st.project) : ''}
  ${st.methods.length ? `<table><thead><tr><th>Standard</th><th>Used for</th></tr></thead><tbody>${st.methods.map((m) => `<tr><td>${esc(m.standard)}</td><td>${esc(m.used)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h3>Design criteria</h3>
  <table><thead><tr><th>Parameter</th><th>Design value</th><th>Source</th></tr></thead><tbody>${definedCriteria.map((c) =>
    `<tr><td>${esc(c.parameter)}</td><td>${esc(c.value!)}</td><td>${esc(c.source)}</td></tr>`).join('')}</tbody></table>`;

  const la = b.loadAssessment ? [{ title: 'Load assessment', html: loadAssessmentHtml(b.loadAssessment) }] : [];
  return [{ title: 'Design basis', html: basisHtml }, ...la];
}

/** Load assessment section: plain black and white like the rest of the report — the band check is told by its words and weight. */
export const laBandText = (l: LoadAssessmentBasis) => `${n(l.vaPerM2)} VA/m², ${l.inBand ? 'within the typical band' : 'OUTSIDE the typical band, check the area mix and services'}`;
export const laTxText = (t: NonNullable<LoadAssessmentBasis['tx']>) => `${t.count} × ${fig.plain(t.kva)} kVA (${t.duty} duty${t.count > t.duty ? ` + ${t.count - t.duty} standby` : ''}, ${t.redundancy})`;
/** How the kVA of the generator is found: by the kVA of the load, or by its kW at the set's own power factor when that needs more. */
export const laGenRequiredText = (l: LoadAssessmentBasis): string => `${fig.power(l.generatorKvaRequired)} kVA required = ${fig.power(l.generatorKw)} kW ÷ ${fig.ratio(l.generatorKvaRequired > 0 ? (l.generatorKw * l.genMargin) / l.generatorKvaRequired : l.pf)} pf × ${fig.ratio(l.genMargin)} margin`;
export const laGenText = (l: LoadAssessmentBasis) => (l.generator ? `${l.generator.count} × ${fig.plain(l.generator.kva)} kVA` : l.generatorKvaRequired > 0 ? 'Above the largest standard set' : 'Not required');

function legacyInputsHtml(l: LoadAssessmentBasis): string {
  return `
  <h3>Area schedule</h3>
  <table><thead><tr><th>Space</th><th class="n">% of GFA</th><th class="n">Area (m²)</th><th class="n">Lighting (W/m²)</th><th class="n">Small power (W/m²)</th><th class="n">${l.acElectrical ? 'A/C, electrical (W/m²)' : 'Cooling, thermal (W/m²)'}</th><th>Dwelling</th></tr></thead><tbody>${l.rows.map((x) =>
    `<tr><td>${esc(x.label)}</td><td class="n">${n(x.pct, 1)}</td><td class="n">${fig.size(x.areaM2)}</td><td class="n">${n1(x.ltg)}</td><td class="n">${n1(x.pwr)}</td><td class="n">${n(x.clg)}</td><td class="c">${x.dwelling ? 'Yes' : ''}</td></tr>`).join('')}
    <tr class="total"><td>${l.outdoorM2 ? 'Total without outdoor spaces' : 'Total'}</td><td class="n">${n(l.pctTotal, 1)}</td><td class="n">${fig.size(l.areaM2)}</td><td colspan="4"></td></tr></tbody></table>
  ${Math.abs(l.pctTotal - 100) > 0.5 ? `<p class="warning">The area schedule adds up to ${n(l.pctTotal, 1)} % of the GFA (${fig.size(l.areaM2)} of ${fig.size(l.gfaM2)} m²).</p>` : ''}
  <h3>Service requirements</h3>
  ${l.services.length ? `<table><thead><tr><th>Service</th><th>Selection</th><th class="n">Connected (kW)</th></tr></thead><tbody>${l.services.map((x) =>
    `<tr><td>${esc(x.service)}</td><td>${esc(x.selection)}</td><td class="n">${fig.power(x.kw)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No services selected.</p>'}
  ${l.notSelected.length ? `<p class="note">Not selected: ${esc(l.notSelected.join(', '))}.</p>` : ''}
  <p class="note">Booster and transfer pumps and the car park ventilation are always included, under pumps / ventilation below.</p>
  `;
}

/** On group sheets: one line per group, then the load categories below carry the items. */
function groupsHtml(gs: NonNullable<LoadAssessmentBasis['groups']>): string {
  return `<h3>Load groups</h3>
  <table><thead><tr><th></th><th>Group</th><th class="n">Units</th><th class="n">Connected (kW)</th><th class="n">Diversified (kVA)</th><th class="n">Essential (kVA)</th></tr></thead><tbody>${gs.map((g) =>
    `<tr><td>${esc(g.letter)}</td><td>${esc(g.name)}</td><td class="n">${n(g.units)}</td><td class="n">${fig.power(g.connectedKw)}</td><td class="n">${fig.power(g.diversifiedKva)}</td><td class="n">${fig.power(g.essentialKva)}</td></tr>`).join('')}</tbody></table>`;
}

function loadAssessmentHtml(l: LoadAssessmentBasis): string {
  const spare = l.sparePct ? ` × ${n(1 + l.sparePct / 100, 2)} future spare` : '';
  return `
  <p class="note">Early-stage maximum demand from the building type, its area schedule and the services it needs, before load schedules exist. It is not the designed load; the designed load is in the executive summary.</p>
  <h3>Building</h3>
  <table class="meta"><tbody>
    <tr><th>Building type</th><td>${esc(l.typeLabel)}</td></tr>
    <tr><th>Gross floor area above ground</th><td>${n(l.gfaM2)} m²</td></tr>
    <tr><th>Floors above ground</th><td>${n(l.floors)}</td></tr>
    <tr><th>Basement car park</th><td>${l.parkingM2 ? `${n(l.parkingM2)} m²` : 'None'}</td></tr>
    <tr><th>Typical maximum demand for this type</th><td>${n(l.vaBand[0])}–${n(l.vaBand[1])} VA/m² of GFA</td></tr>
    <tr><th>Share of HVAC and special services on the generator</th><td>${n(l.essentialPct)} %</td></tr>
  </tbody></table>
  ${l.groups ? groupsHtml(l.groups) : legacyInputsHtml(l)}
  <h3>Load categories and maximum demand</h3>
  <table><thead><tr><th>Category</th><th class="n">Connected (kW)</th><th class="n">Diversity</th><th class="n">Demand (kW)</th><th class="n">On generator (%)</th></tr></thead><tbody>${l.categories.map((c) =>
    `<tr><td>${esc(c.label)}</td><td class="n">${fig.power(c.connectedKw)}</td><td class="n">${fig.ratio(c.diversity)}</td><td class="n">${fig.power(c.demandKw)}</td><td class="n">${c.generatorPct === undefined ? '—' : fig.loading(c.generatorPct)}</td></tr>`).join('')}
    <tr class="total"><td>Sum of demands</td><td class="n">${fig.power(l.connectedKw)}</td><td></td><td class="n">${fig.power(l.sumDemandKw)}</td><td></td></tr>
    <tr><td colspan="3">× diversity between groups ${fig.ratio(l.coincidence)}${spare} = maximum demand</td><td class="n"><b>${fig.power(l.mdKw)} kW</b></td><td></td></tr>
    <tr><td colspan="3">÷ power factor ${fig.ratio(l.pf)}</td><td class="n"><b>${fig.power(l.mdKva)} kVA</b></td><td></td></tr></tbody></table>
  <h3>Supply</h3>
  ${(() => {
    const kpis: [string, string][] = [
      ['Maximum demand', `${fig.power(l.mdKw)} kW · ${fig.power(l.mdKva)} kVA`],
      ['VA/m² of GFA', `${n(l.vaPerM2)} VA/m²`],
      ...(l.tx ? [['Transformers', `${l.tx.count} × ${fig.plain(l.tx.kva)} kVA`] as [string, string]] : []),
      ['Standby generator', esc(laGenText(l))]
    ];
    return `<div class="grid grid${kpis.length}">${kpis.map(([k, v]) => `<div class="kpi"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;
  })()}
  <table><thead><tr><th>Item</th><th>Value</th><th>Basis</th></tr></thead><tbody>
    <tr><td>Load density</td><td${l.inBand ? '' : ' class="warn"'}>${esc(laBandText(l))}</td><td>${n(l.vaBand[0])}–${n(l.vaBand[1])} VA/m² for "${esc(l.typeLabel)}"</td></tr>
    ${l.tx ? `<tr><td>Transformers</td><td>${esc(laTxText(l.tx))}</td><td>Each loaded to ${n(l.tx.maxLoadingPct)} % or less, largest size ${fig.plain(l.tx.maxTxKva)} kVA, ${fig.plain(l.tx.voltage)} V</td></tr>
    <tr><td>LV incomer per transformer</td><td>${fig.current(l.tx.incomerA)} A</td><td>${fig.plain(l.tx.kva)} kVA at ${fig.plain(l.tx.voltage)} V</td></tr>`
    : `<tr><td>Transformers</td><td class="warn">${l.mdKva > 0 ? 'No size fits' : 'No demand'}</td><td>Check the transformer sizes, largest size and maximum loading</td></tr>`}
    <tr><td>Essential demand</td><td>${fig.power(l.generatorKw)} kW</td><td>Each category's demand × its share on the generator. Fire and life safety at full load.</td></tr>
    <tr><td>Standby generator</td><td${l.generator || !l.generatorKvaRequired ? '' : ' class="warn"'}>${esc(laGenText(l))}</td><td>${laGenRequiredText(l)}</td></tr>
  </tbody></table>
  <p class="warning">The built-in densities and factors are placeholders until you replace them with your own library. This assessment is a planning estimate. Check it against the load schedules as the design develops.</p>`;
}
