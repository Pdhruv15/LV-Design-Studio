import type { ChangeRefusal, ChangeTemplate } from './change-types';

/** Test templates for the create and change commands (disjoint from the training ones). Seed examples only. */
export const CHANGE_TEST_TEMPLATES: readonly ChangeTemplate[] = [
  {
    cls: 'setup.deleteBoard',
    text: 'remove the {PANEL} board',
    slots: { PANEL: ['DB-71', 'SMDB-72', 'EDB-73'] },
    loose: true,
  },
];

export const CHANGE_TEST_REFUSALS: readonly ChangeRefusal[] = [
  { text: 'remove {PANEL} and {OTHER}', slots: { PANEL: ['DB-71', 'DB-74'], OTHER: ['DB-75', 'DB-76'] } },
];
