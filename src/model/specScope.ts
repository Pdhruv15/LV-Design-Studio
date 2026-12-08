import type { Project } from '../types';
import type { SpecClause, SpecDoc, SpecKind, SpecSection } from './specDoc';

/**
 * Project-aware specification scope: inspects what equipment exists in the project (transformers / RMUs,
 * standby generators, UPS systems, solar PV) and synchronises the specification's sections so equipment present
 * in the design has matching clauses with live {{fields}}, without ever deleting or overwriting custom wording.
 */

export interface ProjectScope {
  transformers: number;
  transformerKva: number;
  rmus: number;
  generators: number;
  generatorKva: number;
  ups: number;
  upsKva: number;
  solar: boolean;
  earthing: boolean;
  lightning: boolean;
}

export function detectProjectScope(p: Project): ProjectScope {
  let transformers = 0, transformerKva = 0, generators = 0, generatorKva = 0, ups = 0, upsKva = 0, solar = !!p.pv;
  for (const b of p.boards) {
    if ((b.sourceKva ?? 0) > 0) { transformers++; transformerKva += b.sourceKva!; }
    if (b.standby?.kva) { generators++; generatorKva += b.standby.kva; }
    else if (b.supply?.kind === 'generator') { generators++; generatorKva += b.supply.ratedKva ?? 0; }
    if (b.kind === 'UPS' || (b.upsKva ?? 0) > 0) { ups++; upsKva += b.upsKva ?? 0; }
    if (b.supply?.kind === 'pv') solar = true;
  }
  if (!ups && p.upsSystems?.length) ups = p.upsSystems.length;
  return {
    transformers,
    transformerKva,
    rmus: p.rmus?.length ?? 0,
    generators,
    generatorKva,
    ups,
    upsKva,
    solar,
    earthing: !!p.earthingPlan,
    lightning: !!p.lightning
  };
}

interface ScopeTemplate {
  key: string;
  title: string;
  match: RegExp;
  present: (s: ProjectScope) => boolean;
  lines: [SpecKind, string][];
}

const SCOPE_SECTIONS: ScopeTemplate[] = [
  {
    key: 'tx-mv',
    title: 'Transformers and MV switchgear',
    match: /transformer|mv switchgear|ring main/i,
    present: (s) => s.transformers > 0 || s.rmus > 0,
    lines: [
      ['heading', 'Scope'],
      ['clause', 'This section covers the supply, installation, testing and commissioning of the distribution transformers ({{main.transformer}}) and medium-voltage switchgear for {{project.name}}.'],
      ['heading', 'Ratings and performance'],
      ['clause', 'Transformers shall be suitable for continuous operation at {{project.ambient}} ambient temperature and shall supply the LV system at {{project.voltage}}, {{project.frequency}}.'],
      ['clause', 'Factory routine test certificates and site commissioning test records shall be submitted before energisation.']
    ]
  },
  {
    key: 'generator',
    title: 'Standby diesel generator',
    match: /generator|standby/i,
    present: (s) => s.generators > 0,
    lines: [
      ['heading', 'Scope'],
      ['clause', 'This section covers the standby diesel generator set rated {{gen.kva}} and its automatic changeover equipment for {{project.name}}.'],
      ['heading', 'Ratings and changeover'],
      ['clause', 'The generator shall deliver rated output at {{project.voltage}}, {{project.frequency}} at {{project.ambient}} site ambient temperature.'],
      ['clause', 'The automatic transfer switch (ATS) or interlocked changeover breakers shall prevent paralleling with the utility supply unless synchronising controls are specified.'],
      ['clause', 'Load bank testing at 25 %, 50 %, 75 % and 100 % rated load shall be witnessed and recorded prior to handover.']
    ]
  },
  {
    key: 'ups',
    title: 'Uninterruptible power supply (UPS)',
    match: /\bups\b|uninterruptible/i,
    present: (s) => s.ups > 0,
    lines: [
      ['heading', 'Scope'],
      ['clause', 'This section covers the uninterruptible power supply system rated {{ups.kva}}, batteries and bypass switchgear for {{project.name}}.'],
      ['heading', 'Performance and testing'],
      ['clause', 'The UPS shall provide continuous conditioned power at {{project.voltage}}, {{project.frequency}} with automatic static bypass and manual maintenance bypass.'],
      ['clause', 'Autonomy discharge testing at design load shall be carried out on site and test records submitted.']
    ]
  },
  {
    key: 'solar',
    title: 'Solar PV system',
    match: /solar|\bpv\b|photovoltaic/i,
    present: (s) => s.solar,
    lines: [
      ['heading', 'Scope'],
      ['clause', 'This section covers the grid-tied solar photovoltaic modules, inverters, DC/AC isolators and protection equipment for {{project.name}}.'],
      ['heading', 'Grid interface and protection'],
      ['clause', 'Inverters shall synchronise with the {{project.voltage}}, {{project.frequency}} supply and include anti-islanding protection complying with local utility regulations.'],
      ['clause', 'DC string insulation resistance, polarity, open-circuit voltage and inverter commissioning records shall be submitted before connection.']
    ]
  }
];

export interface SyncScopeResult {
  doc: SpecDoc;
  added: string[];
  enabled: string[];
  unchanged: boolean;
}

/** Synchronises specification sections with the equipment present in `p`: enables matching sections or appends
 * new project-linked sections for detected systems. Existing custom sections and wording are never deleted. */
export function syncSpecScope(doc: SpecDoc, p: Project): SyncScopeResult {
  const scope = detectProjectScope(p);
  const used = new Set(doc.sections.flatMap((s) => [s.id, ...s.clauses.map((c) => c.id)]));
  const nextId = (prefix: string) => {
    let i = used.size + 1;
    while (used.has(`${prefix}${i}`)) i++;
    used.add(`${prefix}${i}`);
    return `${prefix}${i}`;
  };

  let sections: SpecSection[] = [...doc.sections];
  const added: string[] = [], enabled: string[] = [];

  for (const tpl of SCOPE_SECTIONS) {
    if (!tpl.present(scope)) continue;
    const idx = sections.findIndex((s) => tpl.match.test(s.title));
    if (idx >= 0) {
      if (!sections[idx].included) {
        sections[idx] = { ...sections[idx], included: true };
        enabled.push(sections[idx].title);
      }
    } else {
      const clauses: SpecClause[] = tpl.lines.map(([kind, text]) => ({ id: nextId('C'), kind, text }));
      const sec: SpecSection = { id: nextId('S'), title: tpl.title, included: true, clauses };
      // Insert before any appendices so numbered sections stay grouped.
      const firstAppendix = sections.findIndex((s) => s.appendix);
      if (firstAppendix >= 0) sections.splice(firstAppendix, 0, sec);
      else sections.push(sec);
      added.push(tpl.title);
    }
  }

  const unchanged = added.length === 0 && enabled.length === 0;
  return { doc: unchanged ? doc : { ...doc, sections }, added, enabled, unchanged };
}
