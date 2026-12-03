import type { Project } from '../types';

/** A short circuit study project (`purpose = 'shortCircuit'`): only the forms, to-do lines and warnings of a fault level
 * are shown. A hiding switch only: the calculations are the same as in a full project. */
export const isShortCircuitOnly = (project: Pick<Project, 'purpose'> | undefined | null): boolean => project?.purpose === 'shortCircuit';
