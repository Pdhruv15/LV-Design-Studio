import type { SpecDoc, SpecSection } from './specDoc';

/** The groups the section list is shown in, so a long specification is found without scrolling the list. A group is
 * for finding a section only: it does not print, and it changes no section order or number. */
export const SPEC_GROUPS = [
  { id: 'general', name: 'General' },
  { id: 'supply', name: 'Supply and MV' },
  { id: 'lv', name: 'LV distribution' },
  { id: 'cables', name: 'Cables and containment' },
  { id: 'earthing', name: 'Earthing and lightning' },
  { id: 'lighting', name: 'Lighting' },
  { id: 'elv', name: 'ELV systems' },
  { id: 'testing', name: 'Testing and handover' },
  { id: 'other', name: 'Other sections' },
  { id: 'appendices', name: 'Appendices' }
] as const;
export type SpecGroupId = (typeof SPEC_GROUPS)[number]['id'];

// The first that matches decides, so a title with words of two groups goes to the more particular one
// ("Busbar trunking" is LV distribution, "Structured cabling" ELV, "General lighting" lighting).
const TITLES: [SpecGroupId, RegExp][] = [
  ['elv', /\b(elv|fire (alarm|detection)|cctv|access control|structured cabling|data network|telephone|public address|voice evacuation|intercom|security|bms|audio|nurse call)\b/i],
  ['earthing', /\b(earth(ing)?|bonding|lightning)\b/i],
  ['lighting', /\b(lighting|luminaires?)\b/i],
  ['supply', /\b(mv|rmus?|ring main|transformers?|generators?|changeover|ats|ups|uninterruptible|solar|pv|photovoltaic|power factor|capacitors?|batter(y|ies)|supply)\b/i],
  ['lv', /\b(switchboards?|switchgear|distribution|m?s?m?dbs?|motor control|mccs?|busbars?|busduct|panel ?boards?|panels|circuit breakers?|protective devices|protection devices|outlets?|sockets?|small power|wiring accessories)\b/i],
  ['cables', /\b(cables?|cabling|wiring|containment|trays?|trunking|conduits?)\b/i],
  ['testing', /\b(test(s|ing)?|commissioning|handover|as-built|maintenance|training)\b/i],
  ['general', /\b(general|scope|standards?|submi(ssions?|ttals?)|definitions|introduction|preliminar(y|ies)|design basis)\b/i]
];
const byTitle = (title: string): SpecGroupId | undefined => TITLES.find(([, re]) => re.test(title))?.[0];
const isGroup = (id: string | undefined): id is SpecGroupId => SPEC_GROUPS.some((g) => g.id === id);

/** The group of a section: an appendix is with the appendices; else what its title says; else the group it was added in. */
export const groupOf = (s: Pick<SpecSection, 'title' | 'appendix' | 'group'>): SpecGroupId =>
  s.appendix ? 'appendices' : byTitle(s.title) ?? (isGroup(s.group) ? s.group : 'other');

export interface SpecGroup { id: SpecGroupId; name: string; sections: SpecSection[]; included: number }
/** The groups that hold a section, each with its sections in the order of the document. */
export function specGroups(doc: SpecDoc): SpecGroup[] {
  return SPEC_GROUPS.map(({ id, name }) => {
    const sections = doc.sections.filter((s) => groupOf(s) === id);
    return { id, name, sections, included: sections.filter((s) => s.included).length };
  }).filter((g) => g.sections.length > 0);
}
