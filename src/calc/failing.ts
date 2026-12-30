import type { Project } from '../types';
import { evaluateProject } from './electrical';

const cache = new WeakMap<Project, ReadonlySet<string>>();
/** The circuits of the current design that fail a check, worked out once per state of the project. */
export function failingFeeders(p: Project): ReadonlySet<string> {
  let s = cache.get(p);
  if (!s) cache.set(p, (s = new Set(evaluateProject(p).filter((r) => r.status === 'bad').map((r) => r.feeder.id))));
  return s;
}
