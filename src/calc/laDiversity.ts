import { assess, type LoadAssessment } from './loadAssessment';
import { groupLetter, rowFigures, type LaGroup } from './loadGroups';

/** Diversity used twice: a factor below 1 on the items of a load sheet and again between the groups of the project.
 * Both can be right (between flats, then between groups), so the app only shows it and the engineer chooses. */

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const f2 = (v: number) => v.toFixed(2);

/** The diversity factors below 1 of a group's own load, smallest first; load on the generator only (factor 0) is not in the normal demand. */
export function sheetDiversity(g: LaGroup): number[] {
  const out = new Set<number>();
  for (const t of g.types) if (t.qty > 0) for (const r of t.rows) { const { df, kw } = rowFigures(r, g); if (kw > 0 && df > 0 && df < 1 && !near(df, 1)) out.add(+df.toFixed(4)); }
  return [...out].sort((x, y) => x - y);
}
/** One factor, or the range of several. */
export const factorText = (v: number[]): string => (v.length === 0 ? f2(1) : f2(v[0]) === f2(v[v.length - 1]) ? f2(v[0]) : `${f2(v[0])} to ${f2(v[v.length - 1])}`);

export interface DiversityChoice { sheets: string; project: string; mdKva: number }
export interface DiversityTwice {
  groups: { id: string; ref: string; name: string; factors: number[] }[];
  project: number;
  both: DiversityChoice; projectOnly: DiversityChoice; sheetsOnly: DiversityChoice;
  /** The reason the engineer kept both, while the factors are the ones it was given for. */
  kept?: string;
}

/** What a reason to keep both factors was given for. */
const signature = (project: number, groups: DiversityTwice['groups']) => [project, ...groups.map((g) => `${g.id}:${g.factors.join(',')}`)].join('|');

/** The factors in use, without the maximum demand of each choice. */
function used(a: LoadAssessment): Pick<DiversityTwice, 'groups' | 'project'> | undefined {
  const project = a.supply.coincidence || 1;
  const groups = (a.groups ?? []).map((g, i) => ({ id: g.id, ref: groupLetter(i), name: g.name, factors: sheetDiversity(g) })).filter((g) => g.factors.length);
  return project < 1 && groups.length ? { groups, project } : undefined;
}
const reason = (a: LoadAssessment, u: Pick<DiversityTwice, 'groups' | 'project'>) => (a.diversityKept?.for === signature(u.project, u.groups) ? a.diversityKept.reason : undefined);

/** Whether diversity is used twice, on which sheets, and why it was kept. */
export function diversityUse(a: LoadAssessment): (Pick<DiversityTwice, 'groups' | 'project' | 'kept'>) | undefined {
  const u = used(a);
  return u && { ...u, kept: reason(a, u) };
}

/** Diversity once, between the groups: the load sheets go to 1. Load on the generator only stays so. */
export function projectDiversityOnly(a: LoadAssessment): LoadAssessment {
  const { diversityKept: _k, ...rest } = a;
  return { ...rest, groups: a.groups?.map((g) => {
    if (!sheetDiversity(g).length) return g;
    const df = g.df > 0 ? 1 : g.df;
    return { ...g, df, types: g.types.map((t) => ({ ...t, rows: t.rows.map((row) => {
      if (!row.df) return row; // its group's factor, or the generator only
      const { df: _d, ...r } = row;
      return df === 1 ? r : { ...r, df: 1 };
    }) })) };
  }) };
}
/** Diversity once, on the load sheets: the factor between groups goes to 1. */
export function sheetDiversityOnly(a: LoadAssessment): LoadAssessment {
  const { diversityKept: _k, ...rest } = a;
  return { ...rest, supply: { ...a.supply, coincidence: 1 } };
}
/** Both factors, with the engineer's reason; it lapses when a factor changes. */
export function keepBothDiversities(a: LoadAssessment, why: string): LoadAssessment {
  const u = used(a);
  return u && why.trim() ? { ...a, diversityKept: { for: signature(u.project, u.groups), reason: why.trim() } } : a;
}

/** Diversity used twice, with the maximum demand of each way out; undefined when it is used once or not at all. */
export function diversityTwice(a: LoadAssessment): DiversityTwice | undefined {
  const u = used(a);
  if (!u) return undefined;
  const sheets = factorText(u.groups.flatMap((g) => g.factors).sort((x, y) => x - y)), project = f2(u.project);
  return {
    ...u, kept: reason(a, u),
    both: { sheets, project, mdKva: assess(a).mdKva },
    projectOnly: { sheets: f2(1), project, mdKva: assess(projectDiversityOnly(a)).mdKva },
    sheetsOnly: { sheets, project: f2(1), mdKva: assess(sheetDiversityOnly(a)).mdKva }
  };
}
