import { newGroup, rowFigures, type LaGroup, type LaGroupRow, type LaUnitType } from './loadGroups';

/** Load templates: ready unit types for the group sheets, one row per load type. A template is a basic
 * starting setup; once added it is an ordinary group that the user edits freely, and a later change to
 * a template never moves a project. Further building categories join LOAD_TEMPLATES the same way. */

export type LoadTypeCode = 'LTG' | 'EXL' | 'SKT' | 'AC' | 'WH' | 'CK' | 'APP' | 'MO' | 'CON';
interface TypeFactors { pf: number; uf: number }
/** Power factor and individual demand factor of each load type, by use of the building. */
const FACTORS: Record<'home', Record<LoadTypeCode, TypeFactors>> = {
  home: {
    LTG: { pf: 0.95, uf: 0.75 }, EXL: { pf: 0.95, uf: 1 }, SKT: { pf: 0.9, uf: 0.5 }, AC: { pf: 0.85, uf: 0.9 }, WH: { pf: 1, uf: 0.5 },
    CK: { pf: 0.95, uf: 0.5 }, APP: { pf: 0.95, uf: 0.5 }, MO: { pf: 0.85, uf: 0.5 }, CON: { pf: 0.9, uf: 1 }
  }
};

/** By area (m² × W/m²), or by number (quantity × kW each). */
export type TemplateRow = { type: LoadTypeCode; label: string } & ({ area: number; density: number } | { qty: number; kwEach: number });
export interface LoadTemplate {
  id: string;
  /** Heading in the list, and the name of the group it makes. */
  category: string;
  label: string;
  /** Typical built-up area, m². */
  size: [number, number];
  factors: keyof typeof FACTORS;
  /** Diversity factor between units, set on the group. */
  df: number;
  rows: TemplateRow[];
}

const area = (type: LoadTypeCode, label: string, m2: number, density: number): TemplateRow => ({ type, label, area: m2, density });
const each = (type: LoadTypeCode, label: string, qty: number, kwEach: number): TemplateRow => ({ type, label, qty, kwEach });
const bedrooms = (n: number) => (n === 0 ? 'Studio' : `${n} bedroom${n === 1 ? '' : 's'}`);

interface Home { beds: number; size: [number, number]; m2: number; ltg: number; skt: number; acM2: number; ac: number; baths: number; fans: number }
const villa = (h: Home & { garden: number; kitchenHeaters: number; fridges: number; dataKw: number; gate: boolean }): LoadTemplate => ({
  id: `VL-0${h.beds}`, category: 'Villas', label: bedrooms(h.beds), size: h.size, factors: 'home', df: 1,
  rows: [
    area('LTG', 'Lighting, indoor', h.m2, h.ltg), area('EXL', 'Garden and facade lighting', h.garden, 2), area('SKT', 'Socket-outlets', h.m2, h.skt),
    area('AC', 'Air conditioning, cooled rooms', h.acM2, h.ac), each('WH', 'Water heaters, bathrooms', h.baths, 3), each('WH', 'Water heater, kitchen', h.kitchenHeaters, 1.5),
    each('CK', 'Electric cooker', 1, 6), each('APP', 'Dishwasher', 1, 1.5), each('APP', 'Washing machine', 1, 1.5), each('APP', 'Dryer', 1, 1.5),
    each('APP', 'Fridge and freezer', h.fridges, 0.3), each('MO', 'Exhaust fans', h.fans, 0.04), each('MO', 'Water transfer and booster pumps', 1, 1.5),
    each('CON', 'Door entry, cameras, data', 1, h.dataKw), ...(h.gate ? [each('MO', 'Gate and garage door motors', 1, 0.75)] : [])
  ]
});
const flat = (h: Home & { cookerKw: number; kitchenHeater: boolean; dishwasher: boolean; dryer: boolean }): LoadTemplate => ({
  id: `AP-0${h.beds}`, category: 'Apartments', label: bedrooms(h.beds), size: h.size, factors: 'home', df: 0.9,
  rows: [
    area('LTG', 'Lighting', h.m2, h.ltg), area('SKT', 'Socket-outlets', h.m2, h.skt), area('AC', 'Air conditioning, cooled rooms', h.acM2, h.ac),
    each('WH', 'Water heaters, bathrooms', h.baths, 1.5), ...(h.kitchenHeater ? [each('WH', 'Water heater, kitchen', 1, 1.5)] : []),
    each('CK', 'Electric cooker', 1, h.cookerKw), each('APP', 'Washing machine', 1, 1.5), ...(h.dishwasher ? [each('APP', 'Dishwasher', 1, 1.5)] : []),
    ...(h.dryer ? [each('APP', 'Dryer', 1, 1.5)] : []), each('APP', 'Fridge', 1, 0.3), each('MO', 'Exhaust fans', h.fans, 0.04), each('CON', 'Door entry, data', 1, 0.2)
  ]
});

export const LOAD_TEMPLATES: LoadTemplate[] = [
  villa({ beds: 1, size: [90, 130], m2: 109.25, ltg: 9.26, skt: 24.77, acM2: 98.25, ac: 64.43, garden: 60, baths: 1, kitchenHeaters: 1, fridges: 1, fans: 3, dataKw: 0.3, gate: false }),
  villa({ beds: 2, size: [130, 220], m2: 158.7, ltg: 8.76, skt: 22.39, acM2: 126.7, ac: 62.42, garden: 120, baths: 2, kitchenHeaters: 1, fridges: 1, fans: 4, dataKw: 0.3, gate: true }),
  villa({ beds: 3, size: [220, 350], m2: 307.05, ltg: 8.52, skt: 19.3, acM2: 228.05, ac: 63.24, garden: 200, baths: 4, kitchenHeaters: 1, fridges: 2, fans: 6, dataKw: 0.3, gate: true }),
  villa({ beds: 4, size: [350, 420], m2: 386.4, ltg: 8.54, skt: 19.49, acM2: 296.4, ac: 62.6, garden: 250, baths: 6, kitchenHeaters: 1, fridges: 2, fans: 8, dataKw: 0.5, gate: true }),
  villa({ beds: 5, size: [420, 500], m2: 454.25, ltg: 8.58, skt: 20.1, acM2: 353.25, ac: 62.36, garden: 300, baths: 7, kitchenHeaters: 2, fridges: 2, fans: 11, dataKw: 0.5, gate: true }),
  villa({ beds: 6, size: [500, 560], m2: 540.5, ltg: 8.27, skt: 19.17, acM2: 396.5, ac: 61.54, garden: 400, baths: 8, kitchenHeaters: 2, fridges: 2, fans: 12, dataKw: 0.5, gate: true }),
  villa({ beds: 7, size: [560, 650], m2: 573.85, ltg: 8.26, skt: 19.17, acM2: 422.85, ac: 61.24, garden: 500, baths: 9, kitchenHeaters: 2, fridges: 2, fans: 13, dataKw: 0.5, gate: true }),
  flat({ beds: 0, size: [40, 55], m2: 50.6, ltg: 8.73, skt: 24.47, acM2: 45.6, ac: 61.93, baths: 1, fans: 2, cookerKw: 3, kitchenHeater: false, dishwasher: false, dryer: false }),
  flat({ beds: 1, size: [60, 80], m2: 71.5, ltg: 9.38, skt: 24.65, acM2: 63.5, ac: 65.51, baths: 1, fans: 3, cookerKw: 3, kitchenHeater: true, dishwasher: false, dryer: false }),
  flat({ beds: 2, size: [80, 105], m2: 96.8, ltg: 9.08, skt: 23.54, acM2: 79.8, ac: 63.81, baths: 2, fans: 4, cookerKw: 3, kitchenHeater: true, dishwasher: true, dryer: false }),
  flat({ beds: 3, size: [115, 140], m2: 128.7, ltg: 8.89, skt: 22.64, acM2: 103.7, ac: 62.37, baths: 4, fans: 6, cookerKw: 6, kitchenHeater: true, dishwasher: true, dryer: true }),
  flat({ beds: 4, size: [150, 180], m2: 169.4, ltg: 8.9, skt: 22.36, acM2: 139.4, ac: 62.53, baths: 5, fans: 7, cookerKw: 6, kitchenHeater: true, dishwasher: true, dryer: true }),
  flat({ beds: 5, size: [170, 200], m2: 190.3, ltg: 8.84, skt: 22.08, acM2: 155.3, ac: 62.02, baths: 6, fans: 8, cookerKw: 6, kitchenHeater: true, dishwasher: true, dryer: true })
];

/** The templates whose category or name holds every word typed. */
export function findTemplates(text: string): LoadTemplate[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return LOAD_TEMPLATES.filter((t) => { const name = `${t.category} ${t.label}`.toLowerCase(); return words.every((w) => name.includes(w)); });
}

/** A template's rows as group sheet rows: every item has its load type's own power and demand factor. */
export function templateRows(t: LoadTemplate): LaGroupRow[] {
  return t.rows.map((r, i) => {
    const row = { id: `${t.id}-${i + 1}`, label: r.label, ...FACTORS[t.factors][r.type] };
    if ('area' in r) return { ...row, area: r.area, density: r.density };
    return { ...row, kw: +(r.qty * r.kwEach).toFixed(3), ...(r.qty > 1 ? { remarks: `${r.qty} × ${r.kwEach} kW` } : {}) };
  });
}

/** Where a template goes: a group of its own, a new unit type of a group, or in place of the starting group. */
export type TemplateTarget = { to: 'new' } | { to: 'group'; id: string } | { to: 'replace' };

/** The group an assessment starts with from its building type (`groupsFromAssessment`), while it is the only one. */
export const isStartingGroup = (groups: LaGroup[]): boolean => {
  const own = groups.filter((g) => g.from !== 'building'); // the Equipment group stays beside it
  return own.length === 1 && own[0].name === 'Project loads' && own[0].types.length === 1 && own[0].types[0].label === 'Project' && own[0].types[0].qty === 1;
};

/** The group values that apply to a template's rows at its target. */
export function targetGroup(groups: LaGroup[], t: LoadTemplate, target: TemplateTarget): LaGroup {
  const into = target.to === 'group' ? groups.find((g) => g.id === target.id) : undefined;
  if (into) return into;
  const kept = target.to === 'replace' ? groups.filter((g) => g.from === 'building') : groups;
  let name = t.category;
  for (let n = 2; kept.some((g) => g.name === name); n++) name = `${t.category} ${n}`;
  return { ...newGroup(groups), name, df: t.df, types: [] };
}

/** The groups with the template added; `skip` are the ids of the rows left out. */
export function addTemplate(groups: LaGroup[], t: LoadTemplate, target: TemplateTarget, qty = 1, skip: string[] = []): { groups: LaGroup[]; groupId: string; typeId: string } {
  const g = targetGroup(groups, t, target);
  const stamp = `${t.id.toLowerCase()}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
  let label = t.label;
  for (let n = 2; g.types.some((x) => x.label === label); n++) label = `${t.label} (${n})`;
  const type: LaUnitType = { id: `t-${stamp}`, label, qty, rows: templateRows(t).filter((r) => !skip.includes(r.id)).map((r, i) => ({ ...r, id: `r-${stamp}-${i + 1}` })) };
  const next = { ...g, types: [...g.types, type] };
  const out = target.to === 'replace' ? [next, ...groups.filter((x) => x.from === 'building')] : groups.some((x) => x.id === g.id) ? groups.map((x) => (x.id === g.id ? next : x)) : [...groups, next];
  return { groups: out, groupId: g.id, typeId: type.id };
}

/** Connected and demand kW of one unit, with the target group's values. */
export function templateTotals(rows: LaGroupRow[], g: LaGroup): { connectedKw: number; demandKw: number } {
  return rows.reduce((s, r) => { const f = rowFigures(r, g); return { connectedKw: s.connectedKw + f.kw, demandKw: s.demandKw + f.demandKw }; }, { connectedKw: 0, demandKw: 0 });
}
